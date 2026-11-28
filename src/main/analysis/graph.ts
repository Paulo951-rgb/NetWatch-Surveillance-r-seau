import type {
  CertificateInfo,
  DomainIdentity,
  ExternalService,
  GraphData,
  GraphEdge,
  GraphNode,
  InfrastructureNode,
  Relationship,
  RelationKind,
  Technology
} from '@shared/types'
import type { Target } from '@shared/target'

const RELATION_LABEL: Record<RelationKind, string> = {
  'resolves-to': 'résout vers',
  'uses-dns': 'utilise le DNS de',
  'hosted-by': 'hébergé chez',
  'loads-from': 'charge depuis',
  'uses-technology': 'utilise',
  'presents-certificate': 'présente le certificat',
  'delegates-to': 'délègue à',
  announces: 'annonce',
  'belongs-to': 'appartient à'
}

export interface GraphInput {
  target: Target
  identity: DomainIdentity
  technologies: Technology[]
  services: ExternalService[]
  certificates: CertificateInfo[]
  infrastructure: InfrastructureNode[]
}

interface Builder {
  nodes: Map<string, GraphNode>
  edges: Map<string, GraphEdge>
}

function node(builder: Builder, entry: GraphNode): string {
  if (!builder.nodes.has(entry.id)) builder.nodes.set(entry.id, entry)
  return entry.id
}

function edge(
  builder: Builder,
  source: string,
  target: string,
  relation: RelationKind,
  confidence: GraphEdge['confidence'] = 'medium'
): void {
  const id = `${source}|${target}|${relation}`
  if (builder.edges.has(id)) return
  builder.edges.set(id, {
    id,
    source,
    target,
    relation,
    label: RELATION_LABEL[relation],
    confidence,
    evidence: []
  })
}

/** Construit la carte des relations vérifiées (aucune arête sans donnée source). */
export function buildGraph(input: GraphInput): { graph: GraphData; relationships: Relationship[] } {
  const builder: Builder = { nodes: new Map(), edges: new Map() }
  const domainId = node(builder, {
    id: `domain:${input.target.host}`,
    label: input.target.host,
    category: 'domain',
    description: 'Domaine analysé.',
    source: 'local',
    confidence: 'high',
    detail: input.target.url
  })

  if (input.target.host !== input.target.rootDomain) {
    const rootId = node(builder, {
      id: `domain:${input.target.rootDomain}`,
      label: input.target.rootDomain,
      category: 'domain',
      description: 'Domaine racine estimé (suffixe public).',
      source: 'derived',
      confidence: 'medium',
      detail: null
    })
    edge(builder, domainId, rootId, 'belongs-to', 'medium')
  }

  for (const ip of input.infrastructure) {
    const ipId = node(builder, {
      id: `ip:${ip.ip}`,
      label: ip.ip,
      category: 'ip',
      description: ip.provider
        ? `Adresse ${ip.providerKind === 'cdn' ? 'de périphérie' : 'd’hébergement'} (${ip.provider}).`
        : 'Adresse IP publique.',
      source: ip.source,
      confidence: ip.confidence,
      detail: [ip.asn ? `AS${ip.asn}` : null, ip.country, ip.reverseDns].filter(Boolean).join(' · ') || null
    })
    edge(builder, domainId, ipId, 'resolves-to', 'high')

    if (ip.asn !== null) {
      const asnId = node(builder, {
        id: `asn:${ip.asn}`,
        label: `AS${ip.asn}${ip.asnName ? ` — ${ip.asnName}` : ''}`,
        category: 'asn',
        description: 'Système autonome annonçant l’adresse.',
        source: 'ipinfo',
        confidence: 'high',
        detail: ip.prefix
      })
      edge(builder, asnId, ipId, 'announces', 'high')
    }

    if (ip.provider) {
      const providerId = node(builder, {
        id: `provider:${ip.provider}`,
        label: ip.provider,
        category: ip.providerKind === 'cdn' ? 'cdn' : 'hosting',
        description: ip.providerKind === 'cdn' ? 'Réseau de diffusion de contenu.' : 'Fournisseur d’hébergement ou de cloud.',
        source: ip.source,
        confidence: ip.confidence,
        detail: null
      })
      edge(builder, domainId, providerId, 'hosted-by', ip.confidence)
    }
  }

  for (const provider of input.identity.dnsProviders) {
    const dnsId = node(builder, {
      id: `dns:${provider.name}`,
      label: provider.name,
      category: 'dns-provider',
      description: 'Fournisseur DNS autoritatif.',
      source: provider.evidence[0]?.source ?? 'derived',
      confidence: provider.confidence,
      detail: provider.evidence.map((entry) => entry.detail).join(' · ').slice(0, 300)
    })
    edge(builder, domainId, dnsId, 'uses-dns', provider.confidence)
  }

  for (const technology of input.technologies) {
    if (technology.category === 'cdn' || technology.category === 'hosting') continue
    const techId = node(builder, {
      id: `tech:${technology.signatureId}`,
      label: technology.version ? `${technology.name} ${technology.version}` : technology.name,
      category: 'technology',
      description: technology.description ?? 'Technologie détectée.',
      source: 'http',
      confidence: technology.confidence,
      detail: technology.evidence[0]?.detail ?? null
    })
    edge(builder, domainId, techId, 'uses-technology', technology.confidence)
  }

  for (const service of input.services) {
    const serviceId = node(builder, {
      id: `service:${service.domain}`,
      label: service.name,
      category: 'service',
      description: `Service tiers (${service.category}).`,
      source: 'http',
      confidence: service.confidence,
      detail: service.resource
    })
    edge(builder, domainId, serviceId, 'loads-from', service.confidence)
  }

  for (const certificate of input.certificates) {
    const certId = node(builder, {
      id: `cert:${certificate.fingerprintSha256 ?? `${certificate.host}:${certificate.port}`}`,
      label: `${certificate.issuer ?? 'Certificat'}${
        certificate.daysRemaining !== null ? ` · ${certificate.daysRemaining} j` : ''
      }`,
      category: 'certificate',
      description: 'Certificat X.509 présenté par le service.',
      source: 'tls',
      confidence: 'high',
      detail: certificate.subject
    })
    edge(builder, domainId, certId, 'presents-certificate', 'high')
  }

  for (const subdomain of input.identity.subdomains.slice(0, 150)) {
    const subId = node(builder, {
      id: `sub:${subdomain.name}`,
      label: subdomain.name,
      category: 'subdomain',
      description: 'Nom d’hôte public observé.',
      source: subdomain.source,
      confidence: subdomain.resolved ? 'high' : 'medium',
      detail: subdomain.firstSeenAt
        ? `Première observation CT : ${new Date(subdomain.firstSeenAt).toISOString().slice(0, 10)}`
        : null
    })
    edge(builder, subId, domainId, 'belongs-to', subdomain.resolved ? 'high' : 'medium')
  }

  const graph: GraphData = {
    nodes: [...builder.nodes.values()],
    edges: [...builder.edges.values()]
  }
  const relationships: Relationship[] = graph.edges.map((item) => ({
    fromId: item.source,
    toId: item.target,
    relation: item.relation,
    source: item.evidence[0]?.source ?? 'derived',
    confidence: item.confidence
  }))
  return { graph, relationships }
}
