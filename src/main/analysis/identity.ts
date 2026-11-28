import type {
  AsnInfo,
  DnsRecord,
  DomainIdentity,
  InfrastructureNode,
  NameserverInfo,
  ProviderGuess,
  RegistrationInfo,
  SubdomainEntry
} from '@shared/types'
import type { Target } from '@shared/target'
import { providerGuesses } from '../services/net/dns'

export interface ResolvedSubdomain {
  name: string
  firstSeenAt: number | null
  source: 'crt-sh' | 'http'
  resolved: boolean
}

export interface IdentityInput {
  target: Target
  registration: RegistrationInfo | null
  dns: DnsRecord[]
  nameserverIps: Map<string, string[]>
  ctSubdomains: ResolvedSubdomain[]
  observedHosts: string[]
  infrastructure: InfrastructureNode[]
}

function textRecords(dns: DnsRecord[], type: DnsRecord['type']): string[] {
  return dns
    .filter((record) => record.type === type)
    .map((record) => record.value)
    .filter((value, index, all) => all.indexOf(value) === index)
}

export function buildIdentity(input: IdentityInput): DomainIdentity {
  const { target, dns, infrastructure } = input
  const nsHosts = textRecords(dns, 'NS')
  const mxHosts = textRecords(dns, 'MX')

  const nameservers: NameserverInfo[] = nsHosts.map((host) => ({
    host,
    ips: input.nameserverIps.get(host.toLowerCase()) ?? [],
    provider: providerGuesses('dns', [{ value: host, source: 'doh-cloudflare' }])[0]?.name ?? null
  }))

  const dnsProviders: ProviderGuess[] = providerGuesses(
    'dns',
    nsHosts.map((value) => ({ value, source: 'doh-cloudflare' as const }))
  )
  const mxProviders: ProviderGuess[] = providerGuesses(
    'hosting',
    mxHosts.map((value) => ({ value, source: 'doh-cloudflare' as const }))
  )

  const hostingProviders: ProviderGuess[] = []
  for (const node of infrastructure) {
    if (!node.provider) continue
    const existing = hostingProviders.find((provider) => provider.name === node.provider)
    if (existing) {
      if (!existing.evidence.some((entry) => entry.detail === node.ip)) {
        existing.evidence.push({ source: node.source, detail: `${node.ip}${node.asn ? ` (AS${node.asn})` : ''}` })
      }
      continue
    }
    hostingProviders.push({
      name: node.provider,
      kind: node.providerKind,
      confidence: node.confidence,
      evidence: [{ source: node.source, detail: `${node.ip}${node.asn ? ` (AS${node.asn})` : ''}` }]
    })
  }

  const asns: AsnInfo[] = []
  for (const node of infrastructure) {
    if (node.asn === null) continue
    if (asns.some((entry) => entry.asn === node.asn)) continue
    asns.push({
      asn: node.asn,
      name: node.asnName,
      description: node.org,
      country: node.country,
      source: 'ipinfo'
    })
  }

  const publicIps = (type: 'A' | 'AAAA'): string[] =>
    dns
      .filter((record) => record.type === type && record.detail === null)
      .map((record) => record.value)
      .filter((value, index, all) => all.indexOf(value) === index)

  const subdomains = new Map<string, SubdomainEntry>()
  for (const entry of input.ctSubdomains) {
    subdomains.set(entry.name, {
      name: entry.name,
      source: entry.source === 'crt-sh' ? 'crt-sh' : 'http',
      firstSeenAt: entry.firstSeenAt,
      resolved: entry.resolved
    })
  }
  for (const host of input.observedHosts) {
    const name = host.toLowerCase()
    if (name === target.rootDomain) continue
    if (!name.endsWith(`.${target.rootDomain}`)) continue
    const existing = subdomains.get(name)
    if (existing) {
      if (!existing.resolved) existing.resolved = true
      continue
    }
    subdomains.set(name, { name, source: 'http', firstSeenAt: null, resolved: true })
  }
  if (target.host !== target.rootDomain && !subdomains.has(target.host)) {
    subdomains.set(target.host, { name: target.host, source: 'http', firstSeenAt: null, resolved: true })
  }

  const origin = infrastructure.find((node) => node.role === 'origin') ?? infrastructure[0]

  return {
    domain: target.host,
    rootDomain: target.rootDomain,
    subdomains: [...subdomains.values()].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 400),
    registration: input.registration,
    nameservers,
    dnsProviders,
    hostingProviders,
    asns,
    ipv4: publicIps('A'),
    ipv6: publicIps('AAAA'),
    country: origin?.country ?? null,
    mxProviders
  }
}
