/** Classification des adresses en hébergeur, CDN, cloud ; jamais de localisation physique affirmée. */

import { promises as dnsPromises } from 'node:dns'
import type { Confidence, InfrastructureNode, SourceId } from '@shared/types'
import type { IpAsnInfo } from '../services/net/asn'
import type { IpNetworkInfo } from '../services/net/rdap'
import { assessIp } from '@shared/ipcheck'

export type ProviderKind = 'hosting' | 'cdn' | 'cloud' | 'unknown'

interface ProviderRule {
  pattern: RegExp
  name: string
  kind: ProviderKind
}

const PROVIDER_RULES: ProviderRule[] = [
  { pattern: /cloudflare/i, name: 'Cloudflare', kind: 'cdn' },
  { pattern: /akamai|linode/i, name: 'Akamai', kind: 'cdn' },
  { pattern: /fastly/i, name: 'Fastly', kind: 'cdn' },
  { pattern: /amazon|aws|cloudfront/i, name: 'Amazon Web Services', kind: 'cloud' },
  { pattern: /google|gcp/i, name: 'Google Cloud', kind: 'cloud' },
  { pattern: /microsoft|azure/i, name: 'Microsoft Azure', kind: 'cloud' },
  { pattern: /oracle/i, name: 'Oracle Cloud', kind: 'cloud' },
  { pattern: /alibaba|aliyun/i, name: 'Alibaba Cloud', kind: 'cloud' },
  { pattern: /tencent/i, name: 'Tencent Cloud', kind: 'cloud' },
  { pattern: /ovh/i, name: 'OVHcloud', kind: 'hosting' },
  { pattern: /hetzner/i, name: 'Hetzner', kind: 'hosting' },
  { pattern: /digitalocean/i, name: 'DigitalOcean', kind: 'hosting' },
  { pattern: /scaleway/i, name: 'Scaleway', kind: 'hosting' },
  { pattern: /leaseweb/i, name: 'Leaseweb', kind: 'hosting' },
  { pattern: /contabo/i, name: 'Contabo', kind: 'hosting' },
  { pattern: /hostinger/i, name: 'Hostinger', kind: 'hosting' },
  { pattern: /godaddy|wild west domains/i, name: 'GoDaddy', kind: 'hosting' },
  { pattern: /ionos|1&1/i, name: 'IONOS', kind: 'hosting' },
  { pattern: /vultr|choopa/i, name: 'Vultr', kind: 'hosting' },
  { pattern: /gcore/i, name: 'Gcore', kind: 'cdn' },
  { pattern: /bunny|bunnycdn/i, name: 'Bunny.net', kind: 'cdn' },
  { pattern: /imperva|incapsula/i, name: 'Imperva', kind: 'cdn' },
  { pattern: /sucuri/i, name: 'Sucuri', kind: 'cdn' },
  { pattern: /stackpath/i, name: 'StackPath', kind: 'cdn' },
  { pattern: /automattic|wordpress\.com/i, name: 'Automattic', kind: 'hosting' },
  { pattern: /shopify/i, name: 'Shopify', kind: 'hosting' },
  { pattern: /vercel/i, name: 'Vercel', kind: 'cdn' },
  { pattern: /netlify/i, name: 'Netlify', kind: 'cdn' },
  { pattern: /github/i, name: 'GitHub', kind: 'hosting' },
  { pattern: /infomaniak/i, name: 'Infomaniak', kind: 'hosting' },
  { pattern: /o2switch/i, name: 'o2switch', kind: 'hosting' },
  { pattern: /planethoster/i, name: 'PlanetHoster', kind: 'hosting' },
  { pattern: /online\.net|scaleway/i, name: 'Scaleway', kind: 'hosting' },
  { pattern: /combell/i, name: 'Combell', kind: 'hosting' },
  { pattern: /gandi/i, name: 'Gandi', kind: 'hosting' },
  { pattern: /heroku/i, name: 'Heroku', kind: 'cloud' },
  { pattern: /netcup/i, name: 'Netcup', kind: 'hosting' },
  { pattern: /strato/i, name: 'STRATO', kind: 'hosting' },
  { pattern: /all-inkl/i, name: 'All-Inkl', kind: 'hosting' },
  { pattern: /united internet/i, name: 'United Internet', kind: 'hosting' }
]

export function classifyProvider(...values: (string | null | undefined)[]): { name: string; kind: ProviderKind } | null {
  const haystack = values.filter(Boolean).join(' ')
  if (!haystack) return null
  for (const rule of PROVIDER_RULES) {
    if (rule.pattern.test(haystack)) return { name: rule.name, kind: rule.kind }
  }
  return null
}

/** Recherche DNS inverse bornée ; une adresse non publique n'est jamais interrogée. */
export async function reverseDns(ip: string, timeoutMs = 3000): Promise<string | null> {
  if (!assessIp(ip).public) return null
  try {
    const names = await Promise.race([
      dnsPromises.reverse(ip),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), timeoutMs))
    ])
    return names.length > 0 ? names[0].replace(/\.$/, '') : null
  } catch {
    return null
  }
}

export interface InfrastructureInput {
  ip: string
  asn: IpAsnInfo | null
  network: IpNetworkInfo | null
  reverseDns: string | null
  /** L'adresse provient-elle d'une réponse DNS de la page analysée ? */
  fromDns: boolean
  source: SourceId
}

const ROLE_TEXT: Record<InfrastructureNode['role'], string> = {
  origin: 'Adresse servant la page ; peut être un proxy ou un répartiteur.',
  'cdn-edge': 'Adresse de périphérie d’un CDN ; le serveur d’origine n’est pas exposé.',
  intermediate: 'Adresse intermédiaire observée dans la chaîne.',
  estimated: 'Rôle estimé, non confirmé par une source.'
}

export function buildInfrastructureNode(input: InfrastructureInput): InfrastructureNode {
  const provider = classifyProvider(input.asn?.org, input.asn?.asnName, input.network?.organisation, input.network?.name)
  const kind = provider?.kind ?? 'unknown'
  const role: InfrastructureNode['role'] = kind === 'cdn' ? 'cdn-edge' : input.fromDns ? 'origin' : 'estimated'
  const confidence: Confidence = kind === 'cdn' ? 'high' : provider ? 'medium' : 'low'
  const assessment = assessIp(input.ip)
  const notes = [
    ROLE_TEXT[role],
    input.asn?.anycast ? 'Adresse anycast signalée par la source.' : null,
    !assessment.public ? `Adresse non publique (${assessment.reason}) : jamais contactée.` : null,
    'La localisation exacte d’un serveur ne peut pas être déduite d’une adresse IP ; le pays est celui du réseau déclaré.'
  ]
    .filter(Boolean)
    .join(' ')

  return {
    ip: input.ip,
    version: assessment.family === 6 ? 6 : 4,
    asn: input.asn?.asn ?? null,
    asnName: input.asn?.asnName ?? null,
    org: input.network?.organisation ?? input.asn?.org ?? null,
    country: input.network?.country ?? input.asn?.country ?? null,
    prefix: input.network?.prefix ?? null,
    registry: input.network?.registry ?? null,
    reverseDns: input.reverseDns,
    provider: provider?.name ?? null,
    providerKind: kind,
    role,
    confidence,
    source: input.source,
    notes
  }
}
