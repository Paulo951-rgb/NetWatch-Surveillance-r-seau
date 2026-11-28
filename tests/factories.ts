import type {
  CertificateInfo,
  DnsRecord,
  DomainIdentity,
  HttpSummary,
  InfrastructureNode,
  ScanDetail,
  SourceReport,
  Technology
} from '@shared/types'
import { normalizeTarget, type Target } from '@shared/target'

export function makeTarget(input = 'https://www.example.com/'): Target {
  const result = normalizeTarget(input)
  if (!result.ok) throw new Error(`Cible de test invalide : ${result.code}`)
  return result.target
}

export function makeDns(overrides: Partial<DnsRecord> & Pick<DnsRecord, 'type' | 'value'>): DnsRecord {
  return {
    name: 'example.com',
    ttl: 300,
    priority: null,
    source: 'doh-cloudflare',
    detail: null,
    ...overrides
  }
}

export function makeTechnology(overrides: Partial<Technology> = {}): Technology {
  return {
    signatureId: 'nginx',
    name: 'Nginx',
    category: 'web-server',
    version: null,
    versionConfidence: null,
    confidence: 'high',
    method: 'header',
    evidence: [{ source: 'http', detail: 'En-tête server: nginx' }],
    description: null,
    ...overrides
  }
}

export function makeCertificate(overrides: Partial<CertificateInfo> = {}): CertificateInfo {
  const now = Date.now()
  return {
    host: 'www.example.com',
    port: 443,
    state: 'valid',
    subject: 'CN=www.example.com',
    issuer: 'R11',
    issuerOrg: "Let's Encrypt",
    serialNumber: '00AB',
    validFrom: now - 30 * 86_400_000,
    validTo: now + 60 * 86_400_000,
    daysRemaining: 60,
    altNames: ['www.example.com', 'example.com'],
    keyType: 'RSA',
    keyBits: 2048,
    signatureAlgorithm: 'sha256WithRSAEncryption',
    fingerprintSha256: 'AA:BB',
    fingerprintSha1: 'CC:DD',
    chain: [{ subject: 'CN=R11', issuer: 'CN=ISRG Root X1', validFrom: now - 1000, validTo: now + 1000, fingerprintSha256: 'EE' }],
    protocol: 'TLSv1.3',
    cipher: 'TLS_AES_256_GCM_SHA384',
    selfSigned: false,
    errors: [],
    source: 'tls',
    ...overrides
  }
}

export function makeHttp(overrides: Partial<HttpSummary> = {}): HttpSummary {
  return {
    requestedUrl: 'https://www.example.com/',
    finalUrl: 'https://www.example.com/',
    scheme: 'https',
    status: 200,
    statusText: 'OK',
    redirected: false,
    redirects: [],
    headers: [
      { name: 'server', value: 'nginx' },
      { name: 'content-type', value: 'text/html; charset=utf-8' },
      { name: 'strict-transport-security', value: 'max-age=31536000; includeSubDomains' },
      { name: 'content-security-policy', value: "default-src 'self' https:; object-src 'none'; base-uri 'self'" },
      { name: 'x-content-type-options', value: 'nosniff' },
      { name: 'x-frame-options', value: 'SAMEORIGIN' },
      { name: 'referrer-policy', value: 'strict-origin-when-cross-origin' },
      { name: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=()' }
    ],
    cookies: ['session'],
    contentType: 'text/html',
    contentLength: 1200,
    bodyBytes: 1200,
    truncated: false,
    elapsedMs: 120,
    error: null,
    securityHeaders: [
      { name: 'strict-transport-security', present: true, value: 'max-age=31536000', recommendation: '' },
      { name: 'content-security-policy', present: true, value: "default-src 'self'", recommendation: '' },
      { name: 'x-content-type-options', present: true, value: 'nosniff', recommendation: '' },
      { name: 'x-frame-options', present: true, value: 'SAMEORIGIN', recommendation: '' },
      { name: 'referrer-policy', present: true, value: 'strict-origin-when-cross-origin', recommendation: '' },
      { name: 'permissions-policy', present: true, value: 'camera=()', recommendation: '' }
    ],
    title: 'Exemple',
    metaDescription: 'Page de test',
    generator: null,
    scriptUrls: [],
    linkUrls: [],
    iframeUrls: [],
    formActions: [],
    ...overrides
  }
}

export function makeInfra(overrides: Partial<InfrastructureNode> = {}): InfrastructureNode {
  return {
    ip: '93.184.216.34',
    version: 4,
    asn: 15133,
    asnName: 'EDGECAST',
    org: 'AS15133 Edgecast Inc.',
    country: 'US',
    prefix: '93.184.216.0/24',
    registry: 'ARIN',
    reverseDns: null,
    provider: 'Edgecast',
    providerKind: 'cdn',
    role: 'cdn-edge',
    confidence: 'medium',
    source: 'ipinfo',
    notes: null,
    ...overrides
  }
}

export function makeIdentity(overrides: Partial<DomainIdentity> = {}): DomainIdentity {
  return {
    domain: 'www.example.com',
    rootDomain: 'example.com',
    subdomains: [
      { name: 'www.example.com', source: 'crt-sh', resolved: true, firstSeenAt: Date.parse('2024-01-02T00:00:00Z') }
    ],
    registration: {
      registrar: 'Example Registrar',
      createdAt: Date.parse('2010-01-01T00:00:00Z'),
      updatedAt: null,
      expiresAt: Date.parse('2030-01-01T00:00:00Z'),
      statuses: ['clientTransferProhibited'],
      dnssec: true,
      handle: '123',
      source: 'rdap-domain',
      sourceUrl: 'https://rdap.example/domain/example.com'
    },
    nameservers: [{ host: 'ada.ns.cloudflare.com', provider: 'Cloudflare', ips: ['173.245.58.1'] }],
    dnsProviders: [{ name: 'Cloudflare', kind: 'dns', confidence: 'medium', evidence: [{ source: 'doh-google', detail: 'ada.ns.cloudflare.com' }] }],
    hostingProviders: [{ name: 'Cloudflare', kind: 'cdn', confidence: 'medium', evidence: [{ source: 'ipinfo', detail: 'AS13335' }] }],
    asns: [{ asn: 13335, name: 'Cloudflare, Inc.', description: null, country: 'US', source: 'ipinfo' }],
    ipv4: ['93.184.216.34'],
    ipv6: [],
    country: 'US',
    mxProviders: [],
    ...overrides
  }
}

export function makeSources(overrides: Partial<SourceReport>[] = []): SourceReport[] {
  const base: SourceReport[] = [
    {
      id: 'doh-cloudflare',
      label: 'Cloudflare DNS over HTTPS',
      state: 'ok',
      url: 'https://cloudflare-dns.com/dns-query',
      fetchedAt: Date.now(),
      durationMs: 90,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'rdap-domain',
      label: 'RDAP domaine',
      state: 'ok',
      url: 'https://rdap.example/domain/example.com',
      fetchedAt: Date.now(),
      durationMs: 120,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'tls',
      label: 'TLS',
      state: 'ok',
      url: null,
      fetchedAt: Date.now(),
      durationMs: 80,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'http',
      label: 'HTTP',
      state: 'ok',
      url: 'https://www.example.com/',
      fetchedAt: Date.now(),
      durationMs: 150,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'crt-sh',
      label: 'crt.sh',
      state: 'ok',
      url: 'https://crt.sh/',
      fetchedAt: Date.now(),
      durationMs: 300,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'ipinfo',
      label: 'ASN',
      state: 'ok',
      url: 'https://ipinfo.io/',
      fetchedAt: Date.now(),
      durationMs: 100,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    },
    {
      id: 'rdap-ip',
      label: 'RDAP IP',
      state: 'ok',
      url: 'https://rdap.arin.net/',
      fetchedAt: Date.now(),
      durationMs: 110,
      attempts: 1,
      cached: false,
      error: null,
      note: null
    }
  ]
  return base.map((report) => ({ ...report, ...(overrides.find((entry) => entry.id === report.id) ?? {}) }))
}

export function makeScan(overrides: Partial<ScanDetail> = {}): ScanDetail {
  const base: ScanDetail = {
    id: 1,
    domain: 'www.example.com',
    rootDomain: 'example.com',
    requestedUrl: 'https://www.example.com/',
    startedAt: Date.parse('2024-11-01T10:00:00Z'),
    finishedAt: Date.parse('2024-11-01T10:00:02Z'),
    status: 'complete',
    trigger: 'manual',
    durationMs: 2000,
    score: 82,
    counts: {
      technologies: 1,
      dnsRecords: 0,
      certificates: 1,
      externalServices: 0,
      subdomains: 1,
      findings: 0,
      ips: 1,
      relationships: 0
    },
    httpStatus: 200,
    finalUrl: 'https://www.example.com/',
    error: null,
    sourceFailures: 0,
    sourceTotal: 7,
    identity: makeIdentity(),
    technologies: [makeTechnology()],
    dns: [],
    certificates: [makeCertificate()],
    infrastructure: [makeInfra()],
    services: [],
    relationships: [],
    findings: [],
    scores: null,
    http: makeHttp(),
    sources: makeSources(),
    graph: { nodes: [], edges: [] },
    changes: null
  }
  return { ...base, ...overrides }
}
