import { describe, expect, it } from 'vitest'
import { compareScans } from '../src/main/analysis/diff'
import { buildGraph } from '../src/main/analysis/graph'
import { layoutGraph } from '@shared/graph-layout'
import { makeCertificate, makeDns, makeHttp, makeIdentity, makeInfra, makeScan, makeTarget, makeTechnology } from './factories'

describe('comparaison entre analyses', () => {
  const previous = makeScan({
    id: 1,
    startedAt: Date.parse('2024-11-01T10:00:00Z'),
    dns: [
      makeDns({ type: 'A', value: '93.184.216.34', name: 'www.example.com' }),
      makeDns({ type: 'NS', value: 'ns1.example.com' })
    ],
    technologies: [makeTechnology({ signatureId: 'nginx', name: 'Nginx' })],
    certificates: [makeCertificate({ fingerprintSha256: 'OLD' })],
    http: makeHttp({ headers: [...makeHttp().headers.filter((header) => header.name !== 'server'), { name: 'server', value: 'nginx/1.0' }] }),
    services: []
  })

  const current = makeScan({
    id: 2,
    startedAt: Date.parse('2024-11-28T10:00:00Z'),
    identity: makeIdentity({ ipv4: ['198.51.100.9'] }),
    dns: [makeDns({ type: 'A', value: '198.51.100.9', name: 'www.example.com' })],
    technologies: [
      makeTechnology({ signatureId: 'nginx', name: 'Nginx' }),
      makeTechnology({ signatureId: 'wordpress', name: 'WordPress', category: 'cms' })
    ],
    certificates: [makeCertificate({ fingerprintSha256: 'NEW' })],
    http: makeHttp({ headers: [...makeHttp().headers.filter((header) => header.name !== 'server'), { name: 'server', value: 'nginx/1.27' }] }),
    infrastructure: [makeInfra({ asn: 13335, provider: 'Cloudflare' })],
    services: [
      {
        name: 'Google Analytics',
        domain: 'www.google-analytics.com',
        category: 'analytics',
        method: 'script',
        confidence: 'high',
        resource: 'https://www.google-analytics.com/analytics.js',
        evidence: [{ source: 'http', detail: 'script' }]
      }
    ]
  })

  it('détecte ajouts, retraits et modifications par section', () => {
    const changes = compareScans(current, previous)
    expect(changes.previousScanId).toBe(1)
    expect(changes.totals.added).toBeGreaterThan(0)
    expect(changes.totals.removed).toBeGreaterThan(0)
    expect(changes.totals.changed).toBeGreaterThan(0)

    const sections = changes.entries.map((entry) => entry.section)
    expect(sections).toEqual(expect.arrayContaining(['ip', 'dns', 'certificate', 'technology', 'service', 'header', 'infrastructure']))

    const service = changes.entries.find((entry) => entry.section === 'service')
    expect(service).toMatchObject({ kind: 'added', after: 'Google Analytics' })

    const tech = changes.entries.find((entry) => entry.section === 'technology')
    expect(tech).toMatchObject({ kind: 'added', after: 'WordPress' })

    const header = changes.entries.find((entry) => entry.section === 'header' && entry.key === 'server')
    expect(header).toMatchObject({ kind: 'changed', before: 'server: nginx/1.0', after: 'server: nginx/1.27' })
  })

  it('ne produit aucun changement entre deux instantanés identiques', () => {
    const changes = compareScans(current, current)
    expect(changes.entries).toEqual([])
    expect(changes.totals).toEqual({ added: 0, removed: 0, changed: 0 })
  })

  it('ignore les en-têtes non suivis', () => {
    const left = makeScan({ http: makeHttp({ headers: [...makeHttp().headers, { name: 'x-custom', value: 'a' }] }) })
    const right = makeScan({ http: makeHttp({ headers: [...makeHttp().headers, { name: 'x-custom', value: 'b' }] }) })
    expect(compareScans(left, right).entries).toEqual([])
  })
})

describe('carte des relations', () => {
  const target = makeTarget()
  const result = buildGraph({
    target,
    identity: makeIdentity(),
    technologies: [makeTechnology(), makeTechnology({ signatureId: 'wordpress', name: 'WordPress', category: 'cms' })],
    services: [
      {
        name: 'YouTube',
        domain: 'www.youtube.com',
        category: 'video',
        method: 'iframe',
        confidence: 'high',
        resource: 'https://www.youtube.com/embed/x',
        evidence: [{ source: 'http', detail: 'iframe' }]
      }
    ],
    certificates: [makeCertificate()],
    infrastructure: [makeInfra()]
  })

  it('crée les nœuds attendus avec source et confiance', () => {
    const ids = result.graph.nodes.map((node) => node.id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'domain:www.example.com',
        'domain:example.com',
        'ip:93.184.216.34',
        'asn:15133',
        'tech:nginx',
        'tech:wordpress',
        'service:www.youtube.com',
        'cert:AA:BB',
        'dns:Cloudflare'
      ])
    )
    expect(result.graph.nodes.every((node) => node.source.length > 0 && node.confidence.length > 0)).toBe(true)
    expect(result.graph.nodes.every((node) => node.description.length > 0)).toBe(true)
  })

  it('nomme chaque relation et ne crée pas d’arête orpheline', () => {
    const ids = new Set(result.graph.nodes.map((node) => node.id))
    expect(result.graph.edges.length).toBeGreaterThan(0)
    for (const edge of result.graph.edges) {
      expect(ids.has(edge.source)).toBe(true)
      expect(ids.has(edge.target)).toBe(true)
      expect(edge.label.length).toBeGreaterThan(0)
    }
    expect(result.relationships.length).toBe(result.graph.edges.length)
    expect(result.graph.edges.some((edge) => edge.relation === 'resolves-to')).toBe(true)
    expect(result.graph.edges.some((edge) => edge.relation === 'announces')).toBe(true)
  })

  it('ne relie un service que si la ressource existe', () => {
    const empty = buildGraph({
      target,
      identity: makeIdentity({ subdomains: [], nameservers: [], dnsProviders: [], hostingProviders: [], asns: [], ipv4: [], ipv6: [], country: null }),
      technologies: [],
      services: [],
      certificates: [],
      infrastructure: []
    })
    expect(empty.graph.edges.map((edge) => edge.relation)).toEqual(['belongs-to'])
    expect(empty.graph.nodes.map((node) => node.id)).toEqual(['domain:www.example.com', 'domain:example.com'])
  })

  it('produit une disposition déterministe et bornée', () => {
    const first = layoutGraph(result.graph, 1000, 620)
    const second = layoutGraph(result.graph, 1000, 620)
    expect(first.edges.length).toBe(result.graph.edges.length)
    for (const [id, point] of first.positions) {
      const other = second.positions.get(id)
      expect(other).toEqual(point)
      expect(point.x).toBeGreaterThanOrEqual(0)
      expect(point.x).toBeLessThanOrEqual(1000)
      expect(point.y).toBeGreaterThanOrEqual(0)
      expect(point.y).toBeLessThanOrEqual(620)
    }
  })

  it('gère une carte vide', () => {
    expect(layoutGraph({ nodes: [], edges: [] }, 800, 600)).toEqual({
      positions: new Map(),
      edges: [],
      width: 800,
      height: 600
    })
  })
})
