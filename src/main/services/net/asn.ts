/**
 * Attribution ASN et organisation via ipinfo.io (offre sans clé, quotas publics).
 * La provenance et l'absence éventuelle de donnée sont explicites. En cas
 * d'indisponibilité, RDAP fournit le nom du réseau et le pays, mais pas l'ASN.
 */

import type { SourceReport } from '@shared/types'
import type { HttpClient } from './http'
import { runConnector } from './result'
import { RateLimiter } from './ratelimit'
import { TtlCache } from './cache'
import { parseAsnOrg } from './rdap'
import type { Logger } from '../../logger'

export interface IpAsnInfo {
  asn: number | null
  asnName: string | null
  org: string | null
  country: string | null
  city: string | null
  anycast: boolean | null
  sourceUrl: string
}

interface IpinfoResponse {
  ip?: string
  city?: string
  country?: string
  org?: string
  anycast?: boolean
}

export function parseIpinfo(response: IpinfoResponse, sourceUrl: string): IpAsnInfo {
  const parsed = parseAsnOrg(response.org)
  return {
    asn: parsed?.asn ?? null,
    asnName: parsed?.name ?? response.org ?? null,
    org: response.org ?? null,
    country: typeof response.country === 'string' ? response.country : null,
    city: typeof response.city === 'string' ? response.city : null,
    anycast: typeof response.anycast === 'boolean' ? response.anycast : null,
    sourceUrl
  }
}

export class AsnService {
  private readonly http: HttpClient
  private readonly cache: TtlCache
  private readonly logger: Logger
  private readonly limiter: RateLimiter

  constructor(options: { http: HttpClient; cache: TtlCache; logger: Logger }) {
    this.http = options.http
    this.cache = options.cache
    this.logger = options.logger
    this.limiter = new RateLimiter({ minIntervalMs: 1100, maxConcurrent: 1 })
  }

  async lookup(ip: string, timeoutMs = 8000): Promise<{ info: IpAsnInfo | null; report: SourceReport }> {
    const meta = { id: 'ipinfo' as const, label: 'ipinfo.io — ASN et organisation', docsUrl: 'https://ipinfo.io/developers' }
    const url = `https://ipinfo.io/${encodeURIComponent(ip)}/json`
    const output = await runConnector(meta, async () => {
      const cached = this.cache.get<{ info: IpAsnInfo; url: string }>(`asn:${ip}`)
      if (cached) return { data: cached.value.info, url: cached.value.url, cached: true }
      try {
        const response = await this.limiter.run('ipinfo.io', () =>
          this.http.fetchJson<IpinfoResponse>(url, {
            timeoutMs,
            maxBytes: 64 * 1024,
            accept: 'application/json',
            followRedirects: 0
          })
        )
        const info = parseIpinfo(response.data, response.url)
        this.cache.set(`asn:${ip}`, { info, url: response.url }, 24 * 3600 * 1000)
        return { data: info, url: response.url }
      } catch (error) {
        this.logger.warn(`ASN indisponible pour ${ip}`, error)
        throw error
      }
    })
    return { info: output.data, report: output.report }
  }
}
