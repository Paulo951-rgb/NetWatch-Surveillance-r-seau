/**
 * RDAP : données d'enregistrement publiques des domaines et des réseaux IP.
 * `rdap.org` sert de point d'entrée (bootstrap) puis redirige vers le registre
 * compétent (Verisign, RIPE, ARIN, APNIC…). La provenance finale est conservée.
 */

import type { AsnInfo, RegistrationInfo, SourceReport } from '@shared/types'
import type { HttpClient } from './http'
import { runConnector } from './result'
import { RateLimiter } from './ratelimit'
import { TtlCache } from './cache'
import type { Logger } from '../../logger'

interface RdapEvent {
  eventAction?: string
  eventDate?: string
}

interface RdapEntity {
  handle?: string
  roles?: string[]
  vcardArray?: unknown[]
  publicIds?: { type?: string; identifier?: string }[]
}

export interface RdapDomainResponse {
  ldhName?: string
  handle?: string
  status?: string[]
  events?: RdapEvent[]
  entities?: RdapEntity[]
  secureDNS?: { delegationSigned?: boolean }
}

export interface RdapIpResponse {
  handle?: string
  name?: string
  startAddress?: string
  endAddress?: string
  country?: string
  type?: string
  cidr0_cidrs?: { v4prefix?: string; v6prefix?: string; length?: number }[]
  entities?: RdapEntity[]
  links?: { rel?: string; href?: string; value?: string }[]
}

export function parseRdapDate(value: string | undefined): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

function vcardValue(entity: RdapEntity, key: string): string | null {
  const vcard = entity.vcardArray
  if (!Array.isArray(vcard) || vcard.length < 2 || !Array.isArray(vcard[1])) return null
  for (const entry of vcard[1]) {
    if (!Array.isArray(entry)) continue
    if (entry[0] === key && typeof entry[3] === 'string' && entry[3].trim()) return entry[3].trim()
  }
  return null
}

function entityByRole(entities: RdapEntity[] | undefined, role: string): RdapEntity | null {
  if (!Array.isArray(entities)) return null
  return entities.find((entity) => Array.isArray(entity.roles) && entity.roles.includes(role)) ?? null
}

export function parseRdapDomain(response: RdapDomainResponse, sourceUrl: string): RegistrationInfo | null {
  if (!response || typeof response !== 'object') return null
  const events = Array.isArray(response.events) ? response.events : []
  const event = (name: string): number | null =>
    parseRdapDate(events.find((entry) => entry.eventAction === name)?.eventDate)

  const registrarEntity = entityByRole(response.entities, 'registrar')
  const registrar =
    (registrarEntity ? vcardValue(registrarEntity, 'fn') : null) ??
    (registrarEntity?.handle ? registrarEntity.handle : null)

  const info: RegistrationInfo = {
    registrar,
    createdAt: event('registration'),
    updatedAt: event('last changed') ?? event('last update of RDAP database'),
    expiresAt: event('expiration'),
    statuses: Array.isArray(response.status) ? response.status.filter((status) => typeof status === 'string') : [],
    dnssec: typeof response.secureDNS?.delegationSigned === 'boolean' ? response.secureDNS.delegationSigned : null,
    handle: typeof response.handle === 'string' ? response.handle : null,
    source: 'rdap-domain',
    sourceUrl
  }
  const empty =
    info.registrar === null &&
    info.createdAt === null &&
    info.expiresAt === null &&
    info.statuses.length === 0
  return empty ? null : info
}

export interface IpNetworkInfo {
  name: string | null
  handle: string | null
  country: string | null
  prefix: string | null
  registry: string | null
  organisation: string | null
}

export function registryFromUrl(url: string): string | null {
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase()
    } catch {
      return ''
    }
  })()
  if (host.includes('arin.net')) return 'ARIN'
  if (host.includes('ripe.net')) return 'RIPE NCC'
  if (host.includes('apnic.net')) return 'APNIC'
  if (host.includes('lacnic.net')) return 'LACNIC'
  if (host.includes('afrinic.net')) return 'AFRINIC'
  return null
}

export function parseRdapIp(response: RdapIpResponse, sourceUrl: string): IpNetworkInfo | null {
  if (!response || typeof response !== 'object') return null
  const cidr = Array.isArray(response.cidr0_cidrs) ? response.cidr0_cidrs[0] : undefined
  const prefixAddress = cidr?.v4prefix ?? cidr?.v6prefix ?? null
  const prefix = prefixAddress && typeof cidr?.length === 'number' ? `${prefixAddress}/${cidr.length}` : null
  const org =
    vcardValue(entityByRole(response.entities, 'registrant') ?? {}, 'fn') ??
    vcardValue(entityByRole(response.entities, 'administrative') ?? {}, 'fn')
  const info: IpNetworkInfo = {
    name: typeof response.name === 'string' ? response.name : null,
    handle: typeof response.handle === 'string' ? response.handle : null,
    country: typeof response.country === 'string' ? response.country : null,
    prefix,
    registry: registryFromUrl(sourceUrl),
    organisation: org
  }
  return info.name || info.handle || info.country ? info : null
}

export class RdapService {
  private readonly http: HttpClient
  private readonly cache: TtlCache
  private readonly logger: Logger
  private readonly limiter: RateLimiter

  constructor(options: { http: HttpClient; cache: TtlCache; logger: Logger }) {
    this.http = options.http
    this.cache = options.cache
    this.logger = options.logger
    this.limiter = new RateLimiter({ minIntervalMs: 400, maxConcurrent: 2 })
  }

  async lookupDomain(domain: string, timeoutMs = 10_000): Promise<{ info: RegistrationInfo | null; report: SourceReport }> {
    const meta = {
      id: 'rdap-domain' as const,
      label: 'RDAP — enregistrement du domaine',
      docsUrl: 'https://www.icann.org/rdap'
    }
    const url = `https://rdap.org/domain/${encodeURIComponent(domain)}`
    const output = await runConnector(meta, async () => {
      const cached = this.cache.get<{ info: RegistrationInfo | null; url: string }>(`rdap:domain:${domain}`)
      if (cached) return { data: cached.value.info, url: cached.value.url, cached: true }
      try {
        const response = await this.limiter.run('rdap.org', () =>
          this.http.fetchJson<RdapDomainResponse>(url, {
            timeoutMs,
            maxBytes: 512 * 1024,
            accept: 'application/rdap+json, application/json',
            followRedirects: 4
          })
        )
        const info = parseRdapDomain(response.data, response.url)
        this.cache.set(`rdap:domain:${domain}`, { info, url: response.url }, 6 * 3600 * 1000)
        return { data: info, url: response.url, note: info ? null : 'Aucune donnée d’enregistrement retournée' }
      } catch (error) {
        this.logger.warn(`RDAP domaine indisponible pour ${domain}`, error)
        throw error
      }
    })
    return { info: output.data, report: output.report }
  }

  async lookupIp(ip: string, timeoutMs = 8000): Promise<{ info: IpNetworkInfo | null; report: SourceReport }> {
    const meta = { id: 'rdap-ip' as const, label: 'RDAP — réseau IP', docsUrl: 'https://www.icann.org/rdap' }
    const url = `https://rdap.org/ip/${encodeURIComponent(ip)}`
    const output = await runConnector(meta, async () => {
      const cached = this.cache.get<{ info: IpNetworkInfo | null; url: string }>(`rdap:ip:${ip}`)
      if (cached) return { data: cached.value.info, url: cached.value.url, cached: true }
      const response = await this.limiter.run('rdap.org', () =>
        this.http.fetchJson<RdapIpResponse>(url, {
          timeoutMs,
          maxBytes: 512 * 1024,
          accept: 'application/rdap+json, application/json',
          followRedirects: 4
        })
      )
      const info = parseRdapIp(response.data, response.url)
      this.cache.set(`rdap:ip:${ip}`, { info, url: response.url }, 24 * 3600 * 1000)
      return { data: info, url: response.url }
    })
    return { info: output.data, report: output.report }
  }
}

/** Extrait un numéro d'AS et son nom depuis un champ `org` d'annuaire public. */
export function parseAsnOrg(org: string | null | undefined): AsnInfo | null {
  if (!org) return null
  const match = /^\s*AS(\d+)\s+(.+?)\s*$/i.exec(org)
  if (!match) return null
  return {
    asn: Number(match[1]),
    name: match[2],
    description: null,
    country: null,
    source: 'ipinfo'
  }
}
