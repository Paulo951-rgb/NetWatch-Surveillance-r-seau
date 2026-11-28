/**
 * Modèle de données partagé entre le processus principal et l'interface.
 * Toute valeur absente d'une source est représentée par `null` : aucune donnée
 * n'est inventée pour combler un manque d'information.
 */

export type Severity = 'info' | 'low' | 'medium' | 'high'
export type Confidence = 'high' | 'medium' | 'low'
export type ScanTrigger = 'manual' | 'scheduled'
export type ScanStatus = 'running' | 'complete' | 'partial' | 'failed'

export type SourceId =
  | 'doh-cloudflare'
  | 'doh-google'
  | 'rdap-domain'
  | 'rdap-ip'
  | 'crt-sh'
  | 'ipinfo'
  | 'tls'
  | 'http'
  | 'http-https'
  | 'dns-reverse'
  | 'local'

export type SourceState = 'ok' | 'unavailable' | 'disabled' | 'error'

export interface SourceReport {
  id: SourceId
  label: string
  state: SourceState
  url: string | null
  fetchedAt: number
  durationMs: number
  attempts: number
  cached: boolean
  error: string | null
  note: string | null
}

export interface EvidenceItem {
  source: SourceId
  detail: string
  url?: string | null
}

export interface SubdomainEntry {
  name: string
  source: SourceId
  firstSeenAt: number | null
  resolved: boolean
}

export interface RegistrationInfo {
  registrar: string | null
  createdAt: number | null
  updatedAt: number | null
  expiresAt: number | null
  statuses: string[]
  dnssec: boolean | null
  handle: string | null
  source: SourceId
  sourceUrl: string | null
}

export interface AsnInfo {
  asn: number
  name: string | null
  description: string | null
  country: string | null
  source: SourceId
}

export interface ProviderGuess {
  name: string
  kind: 'dns' | 'hosting' | 'cdn' | 'cloud' | 'unknown'
  confidence: Confidence
  evidence: EvidenceItem[]
}

export interface NameserverInfo {
  host: string
  ips: string[]
  provider: string | null
}

export interface DomainIdentity {
  domain: string
  rootDomain: string
  subdomains: SubdomainEntry[]
  registration: RegistrationInfo | null
  nameservers: NameserverInfo[]
  dnsProviders: ProviderGuess[]
  hostingProviders: ProviderGuess[]
  asns: AsnInfo[]
  ipv4: string[]
  ipv6: string[]
  country: string | null
  mxProviders: ProviderGuess[]
}

export type TechCategory =
  | 'framework-frontend'
  | 'framework-backend'
  | 'cms'
  | 'javascript'
  | 'web-server'
  | 'cdn'
  | 'security'
  | 'analytics'
  | 'tag-manager'
  | 'payment'
  | 'advertising'
  | 'monitoring'
  | 'font'
  | 'chat'
  | 'ecommerce'
  | 'social'
  | 'video'
  | 'support'
  | 'hosting'
  | 'other'

export type TechMethod = 'header' | 'html' | 'script' | 'cookie' | 'meta' | 'url' | 'dns' | 'certificate'

export interface Technology {
  signatureId: string
  name: string
  category: TechCategory
  version: string | null
  versionConfidence: Confidence | null
  confidence: Confidence
  method: TechMethod
  evidence: EvidenceItem[]
  description: string | null
}

export type DnsRecordType =
  | 'A'
  | 'AAAA'
  | 'CNAME'
  | 'MX'
  | 'NS'
  | 'TXT'
  | 'CAA'
  | 'SOA'
  | 'SRV'
  | 'DS'
  | 'DNSKEY'

export interface DnsRecord {
  type: DnsRecordType
  name: string
  value: string
  ttl: number | null
  priority: number | null
  source: SourceId
  detail: string | null
}

export type TlsState = 'valid' | 'expiring' | 'expired' | 'untrusted' | 'error' | 'unknown'

export interface ChainCertificate {
  subject: string
  issuer: string
  validFrom: number | null
  validTo: number | null
  fingerprintSha256: string | null
}

export interface CertificateInfo {
  host: string
  port: number
  state: TlsState
  subject: string | null
  issuer: string | null
  issuerOrg: string | null
  serialNumber: string | null
  validFrom: number | null
  validTo: number | null
  daysRemaining: number | null
  altNames: string[]
  keyType: string | null
  keyBits: number | null
  signatureAlgorithm: string | null
  fingerprintSha256: string | null
  fingerprintSha1: string | null
  chain: ChainCertificate[]
  protocol: string | null
  cipher: string | null
  selfSigned: boolean
  errors: string[]
  source: SourceId
}

export interface SecurityHeader {
  name: string
  present: boolean
  value: string | null
  recommendation: string
}

export interface HttpRedirect {
  from: string
  to: string
  status: number
}

export interface HttpSummary {
  requestedUrl: string
  finalUrl: string | null
  scheme: 'http' | 'https' | null
  status: number | null
  statusText: string | null
  redirected: boolean
  redirects: HttpRedirect[]
  headers: { name: string; value: string }[]
  cookies: string[]
  contentType: string | null
  contentLength: number | null
  bodyBytes: number
  truncated: boolean
  elapsedMs: number
  error: string | null
  securityHeaders: SecurityHeader[]
  title: string | null
  metaDescription: string | null
  generator: string | null
  scriptUrls: string[]
  linkUrls: string[]
  iframeUrls: string[]
  formActions: string[]
}

export interface InfrastructureNode {
  ip: string
  version: 4 | 6
  asn: number | null
  asnName: string | null
  org: string | null
  country: string | null
  prefix: string | null
  registry: string | null
  reverseDns: string | null
  provider: string | null
  providerKind: 'hosting' | 'cdn' | 'cloud' | 'unknown'
  role: 'origin' | 'cdn-edge' | 'intermediate' | 'estimated'
  confidence: Confidence
  source: SourceId
  notes: string | null
}

export type ServiceCategory =
  | 'analytics'
  | 'tag-manager'
  | 'advertising'
  | 'payment'
  | 'video'
  | 'chat'
  | 'support'
  | 'fonts'
  | 'cdn'
  | 'monitoring'
  | 'social'
  | 'email'
  | 'ecommerce'
  | 'other'

export type ServiceMethod = 'script' | 'iframe' | 'preconnect' | 'form' | 'resource' | 'header' | 'dns'

export interface ExternalService {
  name: string
  domain: string
  category: ServiceCategory
  resource: string
  method: ServiceMethod
  confidence: Confidence
  evidence: EvidenceItem[]
}

export type NodeCategory =
  | 'domain'
  | 'subdomain'
  | 'ip'
  | 'asn'
  | 'dns-provider'
  | 'hosting'
  | 'cdn'
  | 'service'
  | 'technology'
  | 'certificate'

export interface GraphNode {
  id: string
  label: string
  category: NodeCategory
  description: string
  source: SourceId | 'derived'
  confidence: Confidence
  detail: string | null
}

export type RelationKind =
  | 'resolves-to'
  | 'uses-dns'
  | 'hosted-by'
  | 'loads-from'
  | 'uses-technology'
  | 'presents-certificate'
  | 'delegates-to'
  | 'announces'
  | 'belongs-to'

export interface GraphEdge {
  id: string
  source: string
  target: string
  relation: RelationKind
  label: string
  confidence: Confidence
  evidence: EvidenceItem[]
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export type FindingCategory =
  | 'tls'
  | 'dns'
  | 'headers'
  | 'http'
  | 'technology'
  | 'infrastructure'
  | 'change'

export interface Finding {
  ruleId: string
  category: FindingCategory
  severity: Severity
  title: string
  description: string
  explanation: string
  evidence: EvidenceItem[]
  recommendation: string
  limitations: string
  confidence: Confidence
}

export type ScoreKey =
  | 'infrastructure'
  | 'configuration'
  | 'technology'
  | 'certificate'
  | 'completeness'

export interface ScoreCriterion {
  id: string
  label: string
  met: boolean | null
  detail: string | null
}

export interface ScoreDimension {
  key: ScoreKey
  value: number | null
  weight: number
  criteria: ScoreCriterion[]
  explanation: string
}

export interface ScoreReport {
  overall: number | null
  band: 'excellent' | 'good' | 'fair' | 'poor' | 'unknown'
  dimensions: ScoreDimension[]
  coverage: number
  explanation: string
  computedAt: number
}

export type ChangeSection =
  | 'ip'
  | 'dns'
  | 'certificate'
  | 'technology'
  | 'service'
  | 'header'
  | 'infrastructure'

export type ChangeKind = 'added' | 'removed' | 'changed'

export interface ChangeEntry {
  section: ChangeSection
  key: string
  label: string
  before: string | null
  after: string | null
  kind: ChangeKind
}

export interface ChangeSummary {
  previousScanId: number
  previousAt: number
  currentAt: number
  totals: Record<ChangeKind, number>
  entries: ChangeEntry[]
}

export interface ScanCounts {
  technologies: number
  dnsRecords: number
  certificates: number
  externalServices: number
  subdomains: number
  findings: number
  ips: number
  relationships: number
}

export interface ScanSummary {
  id: number
  domain: string
  rootDomain: string
  requestedUrl: string
  startedAt: number
  finishedAt: number | null
  status: ScanStatus
  trigger: ScanTrigger
  durationMs: number
  score: number | null
  counts: ScanCounts
  httpStatus: number | null
  finalUrl: string | null
  error: string | null
  sourceFailures: number
  sourceTotal: number
}

export interface ScanDetail extends ScanSummary {
  identity: DomainIdentity | null
  technologies: Technology[]
  dns: DnsRecord[]
  certificates: CertificateInfo[]
  infrastructure: InfrastructureNode[]
  services: ExternalService[]
  relationships: Relationship[]
  findings: Finding[]
  scores: ScoreReport | null
  http: HttpSummary | null
  sources: SourceReport[]
  graph: GraphData
  changes: ChangeSummary | null
}

export interface Relationship {
  fromId: string
  toId: string
  relation: RelationKind
  source: SourceId | 'derived'
  confidence: Confidence
}

export interface MonitoringEntry {
  id: number
  domain: string
  rootDomain: string
  enabled: boolean
  intervalHours: number
  createdAt: number
  lastRunAt: number | null
  nextRunAt: number | null
  lastScanId: number | null
  lastScore: number | null
  lastStatus: ScanStatus | null
  notify: boolean
}

export interface MonitoringInput {
  domain: string
  intervalHours: number
  notify: boolean
}

export interface AnalysisProgress {
  domain: string
  phase: 'prepare' | 'dns' | 'registration' | 'tls' | 'http' | 'subdomains' | 'infrastructure' | 'analysis' | 'persist' | 'done'
  completed: number
  total: number
  percent: number
  detail: string
  startedAt: number
}

export interface DashboardTotals {
  domains: number
  scans: number
  technologies: number
  certificates: number
  externalServices: number
  findings: number
  changes: number
  monitored: number
}

export interface ActivityItem {
  id: string
  kind: 'scan' | 'change' | 'finding' | 'monitoring'
  at: number
  domain: string
  title: string
  detail: string
  severity: Severity | null
  scanId: number | null
}

export interface DashboardSnapshot {
  totals: DashboardTotals
  recentScans: ScanSummary[]
  recentFindings: (Finding & { domain: string; scanId: number; scanAt: number })[]
  monitored: MonitoringEntry[]
  activity: ActivityItem[]
  severityCounts: Record<Severity, number>
  topTechnologies: { name: string; count: number }[]
}

export interface AppInfo {
  name: string
  version: string
  electron: string
  node: string
  chrome: string
  platform: string
  arch: string
  dataDir: string
  databasePath: string
  logPath: string
  schemaVersion: number
  startedAt: number
}

export interface DatabaseIntegrity {
  ok: boolean
  messages: string[]
  sizeBytes: number
  pageCount: number
  schemaVersion: number
}

export interface BackupResult {
  path: string
  bytes: number
}

export interface RestoreResult {
  restored: boolean
  path: string
  message: string
}

export interface ExportRequest {
  scanId: number
  format: 'json' | 'csv' | 'pdf'
  includeEvidence: boolean
}

export interface ComparisonExportRequest {
  scanId: number
  format: 'json' | 'pdf'
}

export interface ExportResult {
  path: string
  format: 'json' | 'csv' | 'pdf'
  bytes: number
  cancelled: boolean
}

export interface ScanComparison {
  current: ScanDetail
  previous: ScanDetail | null
  changes: ChangeSummary | null
}

export interface Settings {
  version: number
  language: 'fr' | 'en'
  theme: 'dark' | 'light'
  analysis: {
    timeoutMs: number
    maxBodyBytes: number
    followRedirects: number
    collectSubdomains: boolean
    resolveIpRdap: boolean
    collectReverseDns: boolean
  }
  monitoring: {
    enabled: boolean
    defaultIntervalHours: number
    notifyOnChanges: boolean
    notifyOnSeverity: Severity
  }
  privacy: {
    storeRawHeaders: boolean
  }
  startup: {
    minimizeToTray: boolean
  }
}

export interface ScanListQuery {
  domain?: string
  status?: ScanStatus | 'all'
  sort?: 'recent' | 'oldest' | 'score'
  limit?: number
  offset?: number
}

export interface ScanListPage {
  items: ScanSummary[]
  total: number
}

export interface DomainSummary {
  domain: string
  rootDomain: string
  scanCount: number
  lastScanAt: number
  lastScore: number | null
  technologies: number
  findings: number
  monitored: boolean
}
