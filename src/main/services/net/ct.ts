/**
 * Certificate Transparency via crt.sh : noms d'hôtes publiquement journalisés.
 * Aucun balayage de sous-domaines n'est effectué : seuls les noms déjà présents
 * dans les journaux CT sont pris en compte.
 */

import type { SourceReport } from '@shared/types'
import type { HttpClient } from './http'
import { runConnector } from './result'
import { RateLimiter } from './ratelimit'
import { TtlCache } from './cache'

interface CrtEntry {
  common_name?: string
  name_value?: string
  not_before?: string
  entry_timestamp?: string
}

export interface CtName {
  name: string
  firstSeenAt: number | null
}

function cleanName(raw: string): string | null {
  const value = raw.trim().toLowerCase().replace(/^\*\./, '').replace(/\.$/, '')
  if (!value || value.includes(' ') || value.length > 253) return null
  if (!/^[a-z0-9.-]+$/.test(value)) return null
  if (value.startsWith('.') || value.includes('..')) return null
  return value
}

export function parseCtEntries(entries: unknown, rootDomain: string, limit = 400): CtName[] {
  if (!Array.isArray(entries)) return []
  const found = new Map<string, CtName>()
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue
    const record = entry as CrtEntry
    const names = `${record.common_name ?? ''}\n${record.name_value ?? ''}`.split(/\r?\n/)
    const seenAt = record.entry_timestamp ? Date.parse(record.entry_timestamp) : Number.NaN
    for (const raw of names) {
      const name = cleanName(raw)
      if (!name) continue
      if (name !== rootDomain && !name.endsWith(`.${rootDomain}`)) continue
      const existing = found.get(name)
      if (existing) {
        if (Number.isFinite(seenAt) && (existing.firstSeenAt === null || seenAt < existing.firstSeenAt)) {
          existing.firstSeenAt = seenAt
        }
        continue
      }
      found.set(name, { name, firstSeenAt: Number.isFinite(seenAt) ? seenAt : null })
      if (found.size >= limit) break
    }
    if (found.size >= limit) break
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export class CertificateTransparencyService {
  private readonly http: HttpClient
  private readonly cache: TtlCache
  private readonly limiter: RateLimiter

  constructor(options: { http: HttpClient; cache: TtlCache }) {
    this.http = options.http
    this.cache = options.cache
    this.limiter = new RateLimiter({ minIntervalMs: 2000, maxConcurrent: 1 })
  }

  async lookup(rootDomain: string, timeoutMs = 20_000): Promise<{ names: CtName[]; report: SourceReport }> {
    const meta = { id: 'crt-sh' as const, label: 'crt.sh — Certificate Transparency', docsUrl: 'https://crt.sh/' }
    const url = `https://crt.sh/?q=${encodeURIComponent(`%.${rootDomain}`)}&output=json`
    const output = await runConnector(meta, async () => {
      const cached = this.cache.get<{ names: CtName[]; url: string }>(`ct:${rootDomain}`)
      if (cached) return { data: cached.value.names, url: cached.value.url, cached: true }
      const response = await this.limiter.run('crt.sh', () =>
        this.http.fetch(url, {
          timeoutMs,
          maxBytes: 4 * 1024 * 1024,
          accept: 'application/json',
          followRedirects: 2
        })
      )
      if (response.status >= 400) {
        throw new Error(`crt.sh a répondu ${response.status}`)
      }
      if (response.truncated) {
        throw new Error('Réponse crt.sh tronquée : résultats ignorés plutôt que partiels')
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(response.body)
      } catch {
        throw new Error('Réponse crt.sh non JSON (service probablement saturé)')
      }
      const names = parseCtEntries(parsed, rootDomain)
      this.cache.set(`ct:${rootDomain}`, { names, url: response.url }, 12 * 3600 * 1000)
      return { data: names, url: response.url, note: names.length === 0 ? 'Aucun nom journalisé trouvé' : null }
    })
    return { names: output.data ?? [], report: output.report }
  }
}
