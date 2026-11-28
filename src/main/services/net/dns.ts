/**
 * Résolution DNS via DNS over HTTPS (Cloudflare puis Google en secours).
 * Les réponses sont normalisées et leur provenance conservée. Aucune requête
 * DNS classique n'est émise : tout passe par HTTPS, ce qui évite les fuites
 * vers le résolveur local et reste compatible avec les réseaux filtrés.
 */

import type { DnsRecord, DnsRecordType, ProviderGuess, SourceId, SourceReport } from '@shared/types'
import { assessIp } from '@shared/ipcheck'
import { TtlCache } from './cache'
import { RateLimiter } from './ratelimit'
import { HttpError } from './types'
import type { HttpClient } from './http'
import type { Logger } from '../../logger'

export const DNS_TYPE_CODE: Record<DnsRecordType, number> = {
  A: 1,
  NS: 2,
  CNAME: 5,
  SOA: 6,
  MX: 15,
  TXT: 16,
  AAAA: 28,
  SRV: 33,
  DS: 43,
  DNSKEY: 48,
  CAA: 257
}

interface DohAnswer {
  name?: string
  type?: number
  TTL?: number
  data?: string
}

export interface DohResponse {
  Status?: number
  Answer?: DohAnswer[]
  AD?: boolean
}

interface DohProvider {
  id: SourceId
  label: string
  url: (name: string, type: DnsRecordType) => string
  docsUrl: string
}

const PROVIDERS: DohProvider[] = [
  {
    id: 'doh-cloudflare',
    label: 'Cloudflare DNS over HTTPS',
    url: (name, type) =>
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    docsUrl: 'https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/'
  },
  {
    id: 'doh-google',
    label: 'Google Public DNS',
    url: (name, type) => `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
    docsUrl: 'https://developers.google.com/speed/public-dns/docs/doh'
  }
]

const NAME_BY_CODE = new Map(
  Object.entries(DNS_TYPE_CODE).map(([name, code]) => [code, name as DnsRecordType])
)

export function unquoteTxt(data: string): string {
  const parts: string[] = []
  const regex = /"((?:[^"\\]|\\.)*)"/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(data)) !== null) {
    parts.push(match[1].replace(/\\(.)/g, '$1'))
  }
  if (parts.length > 0) return parts.join('')
  return data.trim()
}

export function parseMx(data: string): { priority: number | null; host: string } {
  const match = /^\s*(\d+)\s+(.+?)\s*$/.exec(data)
  if (!match) return { priority: null, host: data.trim().replace(/\.$/, '') }
  return { priority: Number(match[1]), host: match[2].replace(/\.$/, '') }
}

/** Transforme une réponse DoH en enregistrements normalisés. */
export function parseDohAnswer(
  type: DnsRecordType,
  queryName: string,
  response: DohResponse,
  source: SourceId
): DnsRecord[] {
  const answers = response.Answer ?? []
  const records: DnsRecord[] = []
  for (const answer of answers) {
    if (typeof answer.data !== 'string') continue
    const answerType = answer.type !== undefined ? NAME_BY_CODE.get(answer.type) : null
    // Un CNAME est conservé même si l'on interrogeait un autre type : la chaîne
    // de résolution fait partie de l'information publique utile.
    const effective = answerType ?? type
    const name = (answer.name ?? queryName).replace(/\.$/, '').toLowerCase()
    const ttl = typeof answer.TTL === 'number' ? answer.TTL : null

    if (effective === 'MX') {
      const mx = parseMx(answer.data)
      if (!mx.host) continue
      records.push({ type: 'MX', name, value: mx.host, ttl, priority: mx.priority, source, detail: null })
      continue
    }
    if (effective === 'TXT') {
      const text = unquoteTxt(answer.data)
      if (!text) continue
      records.push({ type: 'TXT', name, value: text, ttl, priority: null, source, detail: null })
      continue
    }
    if (effective === 'A' || effective === 'AAAA') {
      const value = answer.data.trim()
      const assessment = assessIp(value)
      if (assessment.family === null) continue
      records.push({
        type: effective,
        name,
        value,
        ttl,
        priority: null,
        source,
        detail: assessment.public ? null : `Adresse non publique (${assessment.reason}) — jamais contactée`
      })
      continue
    }
    if (effective === 'SOA') {
      const parts = answer.data.trim().split(/\s+/)
      if (parts.length >= 7) {
        const [primary, email, serial, refresh, retry, expire, minimum] = parts
        records.push({
          type: 'SOA',
          name,
          value: primary.replace(/\.$/, ''),
          ttl,
          priority: null,
          source,
          detail: `contact ${email.replace(/\.$/, '')} · série ${serial} · rafraîchissement ${refresh} s · nouvel essai ${retry} s · expiration ${expire} s · minimum ${minimum} s`
        })
        continue
      }
    }
    if (effective === 'SRV') {
      const parts = answer.data.trim().split(/\s+/)
      if (parts.length === 4) {
        records.push({
          type: 'SRV',
          name,
          value: `${parts[2].replace(/\.$/, '')}:${parts[3]}`,
          ttl,
          priority: Number(parts[0]),
          source,
          detail: `poids ${parts[1]}`
        })
        continue
      }
    }
    const value = answer.data.trim().replace(/\.$/, '')
    if (!value) continue
    records.push({ type: effective, name, value, ttl, priority: null, source, detail: null })
  }
  return records
}

const DNS_PROVIDER_PATTERNS: { pattern: RegExp; name: string }[] = [
  { pattern: /\.ns\.cloudflare\.com$|\.cloudflare\.com$/i, name: 'Cloudflare' },
  { pattern: /\.awsdns-\d+\.(com|net|org|co\.uk)$/i, name: 'Amazon Route 53' },
  { pattern: /\.azure-dns\.(com|net|org)$/i, name: 'Azure DNS' },
  { pattern: /\.googledomains\.com$|\.google\.com$/i, name: 'Google Cloud DNS' },
  { pattern: /\.ovh\.(net|com)$|\.ovh\.net$/i, name: 'OVHcloud' },
  { pattern: /\.gandi\.net$/i, name: 'Gandi' },
  { pattern: /\.ui-dns\.(com|de|org)$/i, name: 'IONOS' },
  { pattern: /\.hostinger\.(com|ind\.in)$|\.dns-parking\.com$/i, name: 'Hostinger' },
  { pattern: /\.registrar-servers\.com$/i, name: 'Namecheap' },
  { pattern: /\.digitalocean\.com$/i, name: 'DigitalOcean' },
  { pattern: /\.hetzner\.(com|de)$|\.your-server\.de$/i, name: 'Hetzner' },
  { pattern: /\.domaincontrol\.com$/i, name: 'GoDaddy' },
  { pattern: /\.dnsimple\.com$/i, name: 'DNSimple' },
  { pattern: /\.akamai\.net$|\.akamaiedge\.net$/i, name: 'Akamai' },
  { pattern: /\.fastly\.net$/i, name: 'Fastly' },
  { pattern: /\.nsone\.net$/i, name: 'NS1' },
  { pattern: /\.ultradns\.(com|net)$/i, name: 'UltraDNS' },
  { pattern: /\.dnspod\.net$/i, name: 'DNSPod' },
  { pattern: /\.alidns\.com$/i, name: 'Alibaba Cloud DNS' },
  { pattern: /\.infomaniak\.(ch|com)$/i, name: 'Infomaniak' },
  { pattern: /\.o2switch\.(net|fr)$/i, name: 'o2switch' },
  { pattern: /\.planethoster\.(net|com)$/i, name: 'PlanetHoster' }
]

const MX_PROVIDER_PATTERNS: { pattern: RegExp; name: string }[] = [
  { pattern: /\.google\.com$|\.googlemail\.com$|\.gmail-smtp-in\.l\.google\.com$/i, name: 'Google Workspace' },
  { pattern: /\.outlook\.com$|\.protection\.outlook\.com$|\.mail\.protection\.outlook\.com$/i, name: 'Microsoft 365' },
  { pattern: /\.protonmail\.ch$|\.proton\.me$/i, name: 'Proton Mail' },
  { pattern: /\.ovh\.net$/i, name: 'OVHcloud' },
  { pattern: /\.zoho\.(com|eu)$/i, name: 'Zoho Mail' },
  { pattern: /\.messagingengine\.com$/i, name: 'Fastmail' },
  { pattern: /\.mail\.ionos\.(com|de)$|\.kundenserver\.de$/i, name: 'IONOS' },
  { pattern: /\.secureserver\.net$/i, name: 'GoDaddy Email' },
  { pattern: /\.yandex\.net$|\.yandex\.ru$/i, name: 'Yandex Mail' },
  { pattern: /\.mail\.ru$/i, name: 'Mail.ru' },
  { pattern: /\.improvmx\.com$/i, name: 'ImprovMX' },
  { pattern: /\.mx\.cloudflare\.net$/i, name: 'Cloudflare Email Routing' },
  { pattern: /\.pphosted\.com$/i, name: 'Proofpoint' },
  { pattern: /\.mimecast\.com$/i, name: 'Mimecast' },
  { pattern: /\.barracudanetworks\.com$/i, name: 'Barracuda' }
]

export function guessDnsProvider(nameserver: string): string | null {
  const host = nameserver.toLowerCase()
  for (const entry of DNS_PROVIDER_PATTERNS) {
    if (entry.pattern.test(host)) return entry.name
  }
  return null
}

export function guessMxProvider(mxHost: string): string | null {
  const host = mxHost.toLowerCase()
  for (const entry of MX_PROVIDER_PATTERNS) {
    if (entry.pattern.test(host)) return entry.name
  }
  return null
}

export function providerGuesses(
  kind: 'dns' | 'hosting',
  names: { value: string; source: SourceId }[]
): ProviderGuess[] {
  const guesses = new Map<string, ProviderGuess>()
  for (const entry of names) {
    const name = kind === 'dns' ? guessDnsProvider(entry.value) : guessMxProvider(entry.value)
    if (!name) continue
    const existing = guesses.get(name)
    if (existing) {
      existing.evidence.push({ source: entry.source, detail: entry.value })
      continue
    }
    guesses.set(name, {
      name,
      kind,
      confidence: 'medium',
      evidence: [{ source: entry.source, detail: entry.value }]
    })
  }
  return [...guesses.values()]
}

export interface DnsQueryOutput {
  records: DnsRecord[]
  reports: SourceReport[]
  dnssec: boolean | null
}

export interface DnsQueryOptions {
  types: DnsRecordType[]
  timeoutMs?: number
}

export class DnsService {
  private readonly http: HttpClient
  private readonly cache: TtlCache
  private readonly logger: Logger
  private readonly limiter: RateLimiter

  constructor(options: { http: HttpClient; cache: TtlCache; logger: Logger }) {
    this.http = options.http
    this.cache = options.cache
    this.logger = options.logger
    this.limiter = new RateLimiter({ minIntervalMs: 120, maxConcurrent: 4 })
  }

  private async queryType(
    name: string,
    type: DnsRecordType,
    timeoutMs: number
  ): Promise<{ records: DnsRecord[]; source: SourceId; url: string; cached: boolean; dnssec: boolean | null }> {
    const cacheKey = `dns:${type}:${name}`
    const cached = this.cache.get<{
      records: DnsRecord[]
      source: SourceId
      url: string
      dnssec: boolean | null
    }>(cacheKey)
    if (cached) return { ...cached.value, cached: true }

    let lastError: Error | null = null
    for (const provider of PROVIDERS) {
      const url = provider.url(name, type)
      try {
        const response = await this.limiter.run(new URL(url).hostname, () =>
          this.http.fetchJson<DohResponse>(url, {
            timeoutMs,
            maxBytes: 256 * 1024,
            accept: 'application/dns-json',
            followRedirects: 0
          })
        )
        if (typeof response.data.Status === 'number' && response.data.Status !== 0) {
          // 3 = NXDOMAIN : absence légitime, pas une panne.
          if (response.data.Status === 3) {
            const empty = { records: [] as DnsRecord[], source: provider.id, url, dnssec: null }
            this.cache.set(cacheKey, empty, 300_000)
            return { ...empty, cached: false }
          }
          throw new HttpError('parse', `Réponse DNS status ${response.data.Status}`, url)
        }
        const records = parseDohAnswer(type, name, response.data, provider.id)
        const ttl = Math.min(
          Math.max(...records.map((record) => record.ttl ?? 300), 0) || 300,
          3600
        )
        const value = {
          records,
          source: provider.id,
          url,
          dnssec: typeof response.data.AD === 'boolean' ? response.data.AD : null
        }
        this.cache.set(cacheKey, value, ttl * 1000)
        return { ...value, cached: false }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error))
        this.logger.warn(`DNS ${type} ${name} indisponible via ${provider.id}`, lastError.message)
      }
    }
    throw lastError ?? new HttpError('dns-failure', 'Tous les résolveurs DoH ont échoué', name)
  }

  async query(name: string, options: DnsQueryOptions): Promise<DnsQueryOutput> {
    const timeoutMs = options.timeoutMs ?? 8000
    const records: DnsRecord[] = []
    const usage = new Map<
      SourceId,
      { ok: number; failed: number; url: string | null; errors: string[]; cached: boolean }
    >()
    let dnssec: boolean | null = null

    const results = await Promise.allSettled(
      options.types.map((type) => this.queryType(name, type, timeoutMs))
    )

    for (const [index, result] of results.entries()) {
      const type = options.types[index]
      if (result.status === 'fulfilled') {
        records.push(...result.value.records)
        const current = usage.get(result.value.source) ?? {
          ok: 0,
          failed: 0,
          url: result.value.url,
          errors: [],
          cached: result.value.cached
        }
        current.ok++
        current.cached = current.cached && result.value.cached
        usage.set(result.value.source, current)
        if (dnssec === null && typeof result.value.dnssec === 'boolean') dnssec = result.value.dnssec
      } else {
        const reason = result.reason instanceof Error ? result.reason.message : String(result.reason)
        const current = usage.get('doh-cloudflare') ?? {
          ok: 0,
          failed: 0,
          url: null,
          errors: [],
          cached: false
        }
        current.failed++
        current.errors.push(`${type}: ${reason}`)
        usage.set('doh-cloudflare', current)
        this.logger.warn(`Requête DNS ${type} ${name} échouée`, reason)
      }
    }

    const reports: SourceReport[] = PROVIDERS.map((provider) => {
      const current = usage.get(provider.id)
      if (!current) {
        return {
          id: provider.id,
          label: provider.label,
          state: 'disabled' as const,
          url: provider.docsUrl,
          fetchedAt: Date.now(),
          durationMs: 0,
          attempts: 0,
          cached: false,
          error: null,
          note: 'Non utilisé pour cette analyse (secours disponible).'
        }
      }
      const ok = current.ok > 0
      return {
        id: provider.id,
        label: provider.label,
        state: ok ? ('ok' as const) : ('error' as const),
        url: current.url ?? provider.docsUrl,
        fetchedAt: Date.now(),
        durationMs: 0,
        attempts: current.ok + current.failed,
        cached: current.cached,
        error: ok ? null : current.errors.join(' ; ').slice(0, 220) || 'Échec de la requête',
        note: current.failed > 0 && ok ? `${current.failed} type(s) indisponible(s)` : null
      }
    })

    return { records: dedupeRecords(records), reports, dnssec }
  }

  /** Vérifie la résolution d'un nom via DoH (sous-domaines découverts). */
  async resolves(name: string, timeoutMs = 5000): Promise<boolean> {
    try {
      const output = await this.query(name, { types: ['A', 'AAAA'], timeoutMs })
      return output.records.some(
        (record) => (record.type === 'A' || record.type === 'AAAA') && record.detail === null
      )
    } catch {
      return false
    }
  }
}

export function dedupeRecords(records: DnsRecord[]): DnsRecord[] {
  const seen = new Set<string>()
  const unique: DnsRecord[] = []
  for (const record of records) {
    const key = `${record.type}|${record.name}|${record.value}|${record.priority ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(record)
  }
  return unique.sort(
    (a, b) =>
      a.type.localeCompare(b.type) || a.name.localeCompare(b.name) || a.value.localeCompare(b.value)
  )
}

export function findTxtByPrefix(records: DnsRecord[], prefix: string): string | null {
  const found = records.find(
    (record) => record.type === 'TXT' && record.value.toUpperCase().startsWith(prefix.toUpperCase())
  )
  return found?.value ?? null
}

export function parseDmarcPolicy(value: string | null): string | null {
  if (!value) return null
  const match = /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(value)
  return match ? match[1].toLowerCase() : null
}

export function parseSpfMechanisms(value: string | null): string[] {
  if (!value) return []
  return value.split(/\s+/).slice(1).filter(Boolean)
}

export { PROVIDERS as DOH_PROVIDERS }
