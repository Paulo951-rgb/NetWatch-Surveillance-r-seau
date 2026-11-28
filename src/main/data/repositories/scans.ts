import type {
  ActivityItem,
  ChangeKind,
  ChangeSection,
  ChangeSummary,
  DashboardSnapshot,
  DashboardTotals,
  DomainSummary,
  Finding,
  ScanCounts,
  ScanDetail,
  ScanListPage,
  ScanListQuery,
  ScanSummary,
  ScanStatus,
  ScanTrigger,
  Severity,
  SourceReport
} from '@shared/types'
import type { SqliteDatabase } from '../database'

const SUMMARY_COLUMNS = `
  id, host, root_domain, requested_url, started_at, finished_at, status, trigger,
  duration_ms, score, http_status, final_url, error, source_total, source_failures,
  count_technologies, count_dns, count_certificates, count_services, count_subdomains,
  count_findings, count_ips, count_relationships
`

interface SummaryRow {
  id: number
  host: string
  root_domain: string
  requested_url: string
  started_at: number
  finished_at: number | null
  status: string
  trigger: string
  duration_ms: number
  score: number | null
  http_status: number | null
  final_url: string | null
  error: string | null
  source_total: number
  source_failures: number
  count_technologies: number
  count_dns: number
  count_certificates: number
  count_services: number
  count_subdomains: number
  count_findings: number
  count_ips: number
  count_relationships: number
}

function safeJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string' || value === '') return fallback
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export function countsFromRow(row: SummaryRow): ScanCounts {
  return {
    technologies: row.count_technologies,
    dnsRecords: row.count_dns,
    certificates: row.count_certificates,
    externalServices: row.count_services,
    subdomains: row.count_subdomains,
    findings: row.count_findings,
    ips: row.count_ips,
    relationships: row.count_relationships
  }
}

export function summaryFromRow(row: SummaryRow): ScanSummary {
  return {
    id: row.id,
    domain: row.host,
    rootDomain: row.root_domain,
    requestedUrl: row.requested_url,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    status: row.status as ScanStatus,
    trigger: row.trigger as ScanTrigger,
    durationMs: row.duration_ms,
    score: row.score,
    counts: countsFromRow(row),
    httpStatus: row.http_status,
    finalUrl: row.final_url,
    error: row.error,
    sourceFailures: row.source_failures,
    sourceTotal: row.source_total
  }
}

export interface CreateScanInput {
  host: string
  rootDomain: string
  requestedUrl: string
  trigger: ScanTrigger
  startedAt: number
}

export interface FinishScanInput {
  id: number
  status: ScanStatus
  finishedAt: number
  durationMs: number
  score: number | null
  httpStatus: number | null
  finalUrl: string | null
  httpsEnforced: boolean | null
  error: string | null
  sourceTotal: number
  sourceFailures: number
}

export class ScanRepository {
  constructor(private readonly db: SqliteDatabase) {}

  private upsertDomain(host: string, rootDomain: string, now: number): number {
    this.db
      .prepare(
        `INSERT INTO domains (host, root_domain, first_seen, last_seen, scan_count)
         VALUES (?, ?, ?, ?, 0)
         ON CONFLICT(host) DO UPDATE SET last_seen = excluded.last_seen, root_domain = excluded.root_domain`
      )
      .run(host, rootDomain, now, now)
    const row = this.db.prepare('SELECT id FROM domains WHERE host = ?').get(host) as { id: number }
    return row.id
  }

  create(input: CreateScanInput): number {
    const domainId = this.upsertDomain(input.host, input.rootDomain, input.startedAt)
    const result = this.db
      .prepare(
        `INSERT INTO scans (domain_id, host, root_domain, requested_url, started_at, status, trigger)
         VALUES (?, ?, ?, ?, ?, 'running', ?)`
      )
      .run(domainId, input.host, input.rootDomain, input.requestedUrl, input.startedAt, input.trigger)
    this.db.prepare('UPDATE domains SET scan_count = scan_count + 1 WHERE id = ?').run(domainId)
    return Number(result.lastInsertRowid)
  }

  finish(input: FinishScanInput): void {
    this.db
      .prepare(
        `UPDATE scans SET status = ?, finished_at = ?, duration_ms = ?, score = ?, http_status = ?,
         final_url = ?, https_enforced = ?, error = ?, source_total = ?, source_failures = ?
         WHERE id = ?`
      )
      .run(
        input.status,
        input.finishedAt,
        input.durationMs,
        input.score,
        input.httpStatus,
        input.finalUrl,
        input.httpsEnforced === null ? null : input.httpsEnforced ? 1 : 0,
        input.error,
        input.sourceTotal,
        input.sourceFailures,
        input.id
      )
  }

  /** Enregistre le détail complet d'une analyse dans une transaction unique. */
  saveResults(detail: ScanDetail): void {
    const identity = detail.identity
    const insertTechnology = this.db.prepare(
      `INSERT INTO technologies (scan_id, signature_id, name, category, version, version_confidence, confidence, method, description, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertDns = this.db.prepare(
      `INSERT INTO dns_records (scan_id, type, name, value, ttl, priority, source, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertCertificate = this.db.prepare(
      `INSERT INTO certificates (scan_id, host, port, state, subject, issuer, issuer_org, serial_number,
        valid_from, valid_to, days_remaining, alt_names_json, key_type, key_bits, signature_algorithm,
        fingerprint_sha256, fingerprint_sha1, protocol, cipher, self_signed, errors_json, chain_json, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertInfrastructure = this.db.prepare(
      `INSERT INTO infrastructure (scan_id, ip, version, asn, asn_name, org, country, prefix, registry,
        reverse_dns, provider, provider_kind, role, confidence, source, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertService = this.db.prepare(
      `INSERT INTO external_services (scan_id, name, domain, category, resource, method, confidence, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertRelationship = this.db.prepare(
      `INSERT OR IGNORE INTO relationships (scan_id, from_id, to_id, relation, source, confidence)
       VALUES (?, ?, ?, ?, ?, ?)`
    )
    const insertFinding = this.db.prepare(
      `INSERT INTO findings (scan_id, rule_id, category, severity, title, description, explanation,
        recommendation, limitations, confidence, evidence_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertSource = this.db.prepare(
      `INSERT OR REPLACE INTO scan_sources (scan_id, source_id, label, state, url, fetched_at, duration_ms, attempts, cached, error, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )

    const run = this.db.transaction(() => {
      this.db.prepare('DELETE FROM technologies WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM dns_records WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM certificates WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM infrastructure WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM external_services WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM relationships WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM findings WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM scan_sources WHERE scan_id = ?').run(detail.id)
      this.db.prepare('DELETE FROM scan_changes WHERE scan_id = ?').run(detail.id)

      for (const technology of detail.technologies) {
        insertTechnology.run(
          detail.id,
          technology.signatureId,
          technology.name,
          technology.category,
          technology.version,
          technology.versionConfidence,
          technology.confidence,
          technology.method,
          technology.description,
          JSON.stringify(technology.evidence)
        )
      }
      for (const record of detail.dns) {
        insertDns.run(detail.id, record.type, record.name, record.value, record.ttl, record.priority, record.source, record.detail)
      }
      for (const certificate of detail.certificates) {
        insertCertificate.run(
          detail.id,
          certificate.host,
          certificate.port,
          certificate.state,
          certificate.subject,
          certificate.issuer,
          certificate.issuerOrg,
          certificate.serialNumber,
          certificate.validFrom,
          certificate.validTo,
          certificate.daysRemaining,
          JSON.stringify(certificate.altNames),
          certificate.keyType,
          certificate.keyBits,
          certificate.signatureAlgorithm,
          certificate.fingerprintSha256,
          certificate.fingerprintSha1,
          certificate.protocol,
          certificate.cipher,
          certificate.selfSigned ? 1 : 0,
          JSON.stringify(certificate.errors),
          JSON.stringify(certificate.chain),
          certificate.source
        )
      }
      for (const node of detail.infrastructure) {
        insertInfrastructure.run(
          detail.id,
          node.ip,
          node.version,
          node.asn,
          node.asnName,
          node.org,
          node.country,
          node.prefix,
          node.registry,
          node.reverseDns,
          node.provider,
          node.providerKind,
          node.role,
          node.confidence,
          node.source,
          node.notes
        )
      }
      for (const service of detail.services) {
        insertService.run(
          detail.id,
          service.name,
          service.domain,
          service.category,
          service.resource,
          service.method,
          service.confidence,
          JSON.stringify(service.evidence)
        )
      }
      for (const relationship of detail.relationships) {
        insertRelationship.run(
          detail.id,
          relationship.fromId,
          relationship.toId,
          relationship.relation,
          relationship.source,
          relationship.confidence
        )
      }
      for (const finding of detail.findings) {
        insertFinding.run(
          detail.id,
          finding.ruleId,
          finding.category,
          finding.severity,
          finding.title,
          finding.description,
          finding.explanation,
          finding.recommendation,
          finding.limitations,
          finding.confidence,
          JSON.stringify(finding.evidence)
        )
      }
      for (const source of detail.sources) {
        insertSource.run(
          detail.id,
          source.id,
          source.label,
          source.state,
          source.url,
          source.fetchedAt,
          source.durationMs,
          source.attempts,
          source.cached ? 1 : 0,
          source.error,
          source.note
        )
      }
      if (detail.changes) {
        const insertChange = this.db.prepare(
          `INSERT INTO scan_changes (scan_id, previous_scan_id, section, change_key, label, before_value, after_value, kind)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        for (const entry of detail.changes.entries) {
          insertChange.run(
            detail.id,
            detail.changes.previousScanId,
            entry.section,
            entry.key,
            entry.label,
            entry.before,
            entry.after,
            entry.kind
          )
        }
      }

      this.db
        .prepare(
          `UPDATE scans SET identity_json = ?, http_json = ?, scores_json = ?, graph_json = ?,
           registrar = ?, registered_at = ?, expires_at = ?, dnssec = ?,
           count_technologies = ?, count_dns = ?, count_certificates = ?, count_services = ?,
           count_subdomains = ?, count_findings = ?, count_ips = ?, count_relationships = ?
           WHERE id = ?`
        )
        .run(
          identity ? JSON.stringify(identity) : null,
          detail.http ? JSON.stringify(detail.http) : null,
          detail.scores ? JSON.stringify(detail.scores) : null,
          JSON.stringify(detail.graph),
          identity?.registration?.registrar ?? null,
          identity?.registration?.createdAt ?? null,
          identity?.registration?.expiresAt ?? null,
          identity?.registration?.dnssec === null || identity?.registration?.dnssec === undefined ? null : identity.registration.dnssec ? 1 : 0,
          detail.technologies.length,
          detail.dns.length,
          detail.certificates.length,
          detail.services.length,
          identity?.subdomains.length ?? 0,
          detail.findings.length,
          detail.infrastructure.length,
          detail.relationships.length,
          detail.id
        )
    })
    run()
  }

  private summaryById(id: number): ScanSummary | null {
    const row = this.db.prepare(`SELECT ${SUMMARY_COLUMNS} FROM scans WHERE id = ?`).get(id) as SummaryRow | undefined
    return row ? summaryFromRow(row) : null
  }

  get(id: number): ScanDetail | null {
    const summary = this.summaryById(id)
    if (!summary) return null
    const row = this.db
      .prepare('SELECT identity_json, http_json, scores_json, graph_json FROM scans WHERE id = ?')
      .get(id) as {
      identity_json: string | null
      http_json: string | null
      scores_json: string | null
      graph_json: string | null
    }

    const technologies = (
      this.db
        .prepare(
          `SELECT signature_id, name, category, version, version_confidence, confidence, method, description, evidence_json
           FROM technologies WHERE scan_id = ? ORDER BY category, name`
        )
        .all(id) as {
        signature_id: string
        name: string
        category: string
        version: string | null
        version_confidence: string | null
        confidence: string
        method: string
        description: string | null
        evidence_json: string
      }[]
    ).map((entry) => ({
      signatureId: entry.signature_id,
      name: entry.name,
      category: entry.category as ScanDetail['technologies'][number]['category'],
      version: entry.version,
      versionConfidence: entry.version_confidence as ScanDetail['technologies'][number]['versionConfidence'],
      confidence: entry.confidence as ScanDetail['technologies'][number]['confidence'],
      method: entry.method as ScanDetail['technologies'][number]['method'],
      description: entry.description,
      evidence: safeJson(entry.evidence_json, [])
    }))

    const dns = (
      this.db
        .prepare(
          'SELECT type, name, value, ttl, priority, source, detail FROM dns_records WHERE scan_id = ? ORDER BY type, name, value'
        )
        .all(id) as {
        type: string
        name: string
        value: string
        ttl: number | null
        priority: number | null
        source: string
        detail: string | null
      }[]
    ).map((entry) => ({
      type: entry.type as ScanDetail['dns'][number]['type'],
      name: entry.name,
      value: entry.value,
      ttl: entry.ttl,
      priority: entry.priority,
      source: entry.source as ScanDetail['dns'][number]['source'],
      detail: entry.detail
    }))

    const certificates = (
      this.db.prepare('SELECT * FROM certificates WHERE scan_id = ?').all(id) as Record<string, unknown>[]
    ).map((entry) => ({
      host: String(entry.host),
      port: Number(entry.port),
      state: String(entry.state) as ScanDetail['certificates'][number]['state'],
      subject: (entry.subject as string | null) ?? null,
      issuer: (entry.issuer as string | null) ?? null,
      issuerOrg: (entry.issuer_org as string | null) ?? null,
      serialNumber: (entry.serial_number as string | null) ?? null,
      validFrom: (entry.valid_from as number | null) ?? null,
      validTo: (entry.valid_to as number | null) ?? null,
      daysRemaining: (entry.days_remaining as number | null) ?? null,
      altNames: safeJson(entry.alt_names_json, []),
      keyType: (entry.key_type as string | null) ?? null,
      keyBits: (entry.key_bits as number | null) ?? null,
      signatureAlgorithm: (entry.signature_algorithm as string | null) ?? null,
      fingerprintSha256: (entry.fingerprint_sha256 as string | null) ?? null,
      fingerprintSha1: (entry.fingerprint_sha1 as string | null) ?? null,
      chain: safeJson(entry.chain_json, []),
      protocol: (entry.protocol as string | null) ?? null,
      cipher: (entry.cipher as string | null) ?? null,
      selfSigned: Number(entry.self_signed) === 1,
      errors: safeJson(entry.errors_json, []),
      source: 'tls' as const
    }))

    const infrastructure = (
      this.db.prepare('SELECT * FROM infrastructure WHERE scan_id = ? ORDER BY ip').all(id) as Record<string, unknown>[]
    ).map((entry) => ({
      ip: String(entry.ip),
      version: Number(entry.version) === 6 ? (6 as const) : (4 as const),
      asn: (entry.asn as number | null) ?? null,
      asnName: (entry.asn_name as string | null) ?? null,
      org: (entry.org as string | null) ?? null,
      country: (entry.country as string | null) ?? null,
      prefix: (entry.prefix as string | null) ?? null,
      registry: (entry.registry as string | null) ?? null,
      reverseDns: (entry.reverse_dns as string | null) ?? null,
      provider: (entry.provider as string | null) ?? null,
      providerKind: String(entry.provider_kind) as ScanDetail['infrastructure'][number]['providerKind'],
      role: String(entry.role) as ScanDetail['infrastructure'][number]['role'],
      confidence: String(entry.confidence) as ScanDetail['infrastructure'][number]['confidence'],
      source: String(entry.source) as ScanDetail['infrastructure'][number]['source'],
      notes: (entry.notes as string | null) ?? null
    }))

    const services = (
      this.db.prepare('SELECT * FROM external_services WHERE scan_id = ? ORDER BY category, name').all(id) as Record<string, unknown>[]
    ).map((entry) => ({
      name: String(entry.name),
      domain: String(entry.domain),
      category: String(entry.category) as ScanDetail['services'][number]['category'],
      resource: String(entry.resource),
      method: String(entry.method) as ScanDetail['services'][number]['method'],
      confidence: String(entry.confidence) as ScanDetail['services'][number]['confidence'],
      evidence: safeJson(entry.evidence_json, [])
    }))

    const relationships = (
      this.db.prepare('SELECT from_id, to_id, relation, source, confidence FROM relationships WHERE scan_id = ?').all(id) as {
        from_id: string
        to_id: string
        relation: string
        source: string
        confidence: string
      }[]
    ).map((entry) => ({
      fromId: entry.from_id,
      toId: entry.to_id,
      relation: entry.relation as ScanDetail['relationships'][number]['relation'],
      source: entry.source as ScanDetail['relationships'][number]['source'],
      confidence: entry.confidence as ScanDetail['relationships'][number]['confidence']
    }))

    const findings = (
      this.db.prepare('SELECT * FROM findings WHERE scan_id = ?').all(id) as Record<string, unknown>[]
    ).map((entry) => ({
      ruleId: String(entry.rule_id),
      category: String(entry.category) as Finding['category'],
      severity: String(entry.severity) as Severity,
      title: String(entry.title),
      description: String(entry.description),
      explanation: String(entry.explanation),
      recommendation: String(entry.recommendation),
      limitations: String(entry.limitations),
      confidence: String(entry.confidence) as Finding['confidence'],
      evidence: safeJson(entry.evidence_json, [])
    }))

    const sources = (
      this.db.prepare('SELECT * FROM scan_sources WHERE scan_id = ?').all(id) as Record<string, unknown>[]
    ).map((entry) => ({
      id: String(entry.source_id) as SourceReport['id'],
      label: String(entry.label),
      state: String(entry.state) as SourceReport['state'],
      url: (entry.url as string | null) ?? null,
      fetchedAt: Number(entry.fetched_at),
      durationMs: Number(entry.duration_ms),
      attempts: Number(entry.attempts),
      cached: Number(entry.cached) === 1,
      error: (entry.error as string | null) ?? null,
      note: (entry.note as string | null) ?? null
    }))

    let changes: ChangeSummary | null = null
    const changeRows = this.db
      .prepare(
        `SELECT previous_scan_id, section, change_key, label, before_value, after_value, kind
         FROM scan_changes WHERE scan_id = ?`
      )
      .all(id) as {
      previous_scan_id: number
      section: string
      change_key: string
      label: string
      before_value: string | null
      after_value: string | null
      kind: string
    }[]
    if (changeRows.length > 0) {
      const entries = changeRows.map((entry) => ({
        section: entry.section as ChangeSection,
        key: entry.change_key,
        label: entry.label,
        before: entry.before_value,
        after: entry.after_value,
        kind: entry.kind as ChangeKind
      }))
      const previousAtRow = this.db
        .prepare('SELECT started_at FROM scans WHERE id = ?')
        .get(changeRows[0].previous_scan_id) as { started_at: number } | undefined
      changes = {
        previousScanId: changeRows[0].previous_scan_id,
        previousAt: previousAtRow?.started_at ?? 0,
        currentAt: summary.finishedAt ?? summary.startedAt,
        totals: {
          added: entries.filter((entry) => entry.kind === 'added').length,
          removed: entries.filter((entry) => entry.kind === 'removed').length,
          changed: entries.filter((entry) => entry.kind === 'changed').length
        },
        entries
      }
    }

    return {
      ...summary,
      identity: safeJson(row.identity_json, null),
      http: safeJson(row.http_json, null),
      scores: safeJson(row.scores_json, null),
      graph: safeJson(row.graph_json, { nodes: [], edges: [] }),
      technologies,
      dns,
      certificates,
      infrastructure,
      services,
      relationships,
      findings,
      sources,
      changes
    }
  }

  list(query: ScanListQuery = {}): ScanListPage {
    const conditions: string[] = []
    const params: unknown[] = []
    if (query.domain) {
      conditions.push('host LIKE ?')
      params.push(`%${query.domain.toLowerCase()}%`)
    }
    if (query.status && query.status !== 'all') {
      conditions.push('status = ?')
      params.push(query.status)
    }
    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : ''
    const limit = Math.min(Math.max(1, query.limit ?? 25), 200)
    const offset = Math.max(0, query.offset ?? 0)
    const order =
      query.sort === 'oldest'
        ? 'started_at ASC'
        : query.sort === 'score'
          ? 'score DESC NULLS LAST, started_at DESC'
          : 'started_at DESC'
    const rows = this.db
      .prepare(`SELECT ${SUMMARY_COLUMNS} FROM scans ${where} ORDER BY ${order} LIMIT ? OFFSET ?`)
      .all(...params, limit, offset) as SummaryRow[]
    const total = Number(
      (this.db.prepare(`SELECT COUNT(*) AS total FROM scans ${where}`).get(...params) as { total: number }).total
    )
    return { items: rows.map(summaryFromRow), total }
  }

  previous(host: string, beforeStartedAt: number): ScanDetail | null {
    const row = this.db
      .prepare(
        `SELECT id FROM scans WHERE host = ? AND started_at < ? AND status IN ('complete','partial')
         ORDER BY started_at DESC LIMIT 1`
      )
      .get(host, beforeStartedAt) as { id: number } | undefined
    return row ? this.get(row.id) : null
  }

  latest(host: string): ScanDetail | null {
    const row = this.db
      .prepare(
        `SELECT id FROM scans WHERE host = ? AND status IN ('complete','partial') ORDER BY started_at DESC LIMIT 1`
      )
      .get(host) as { id: number } | undefined
    return row ? this.get(row.id) : null
  }

  remove(id: number): boolean {
    const result = this.db.prepare('DELETE FROM scans WHERE id = ?').run(id)
    return result.changes > 0
  }

  clear(): void {
    this.db.prepare('DELETE FROM scans').run()
    this.db.prepare('DELETE FROM domains').run()
  }

  domains(): DomainSummary[] {
    const rows = this.db
      .prepare(
        `SELECT d.host, d.root_domain, d.scan_count, d.last_seen,
           (SELECT s.score FROM scans s WHERE s.domain_id = d.id ORDER BY s.started_at DESC LIMIT 1) AS last_score,
           (SELECT COUNT(*) FROM technologies t WHERE t.scan_id =
              (SELECT x.id FROM scans x WHERE x.domain_id = d.id ORDER BY x.started_at DESC LIMIT 1)) AS techs,
           (SELECT COUNT(*) FROM findings f WHERE f.scan_id =
              (SELECT x.id FROM scans x WHERE x.domain_id = d.id ORDER BY x.started_at DESC LIMIT 1)) AS findings,
           EXISTS (SELECT 1 FROM monitoring m WHERE m.domain_id = d.id) AS monitored
         FROM domains d ORDER BY d.last_seen DESC`
      )
      .all() as {
      host: string
      root_domain: string
      scan_count: number
      last_seen: number
      last_score: number | null
      techs: number
      findings: number
      monitored: number
    }[]
    return rows.map((row) => ({
      domain: row.host,
      rootDomain: row.root_domain,
      scanCount: row.scan_count,
      lastScanAt: row.last_seen,
      lastScore: row.last_score,
      technologies: row.techs,
      findings: row.findings,
      monitored: row.monitored === 1
    }))
  }

  dashboard(monitored: DashboardSnapshot['monitored']): DashboardSnapshot {
    const totalsRow = this.db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM domains) AS domains,
          (SELECT COUNT(*) FROM scans WHERE status IN ('complete','partial')) AS scans,
          (SELECT COUNT(DISTINCT name) FROM technologies) AS technologies,
          (SELECT COUNT(DISTINCT fingerprint_sha256) FROM certificates WHERE fingerprint_sha256 IS NOT NULL) AS certificates,
          (SELECT COUNT(DISTINCT domain) FROM external_services) AS services,
          (SELECT COUNT(*) FROM findings) AS findings,
          (SELECT COUNT(*) FROM scan_changes) AS changes,
          (SELECT COUNT(*) FROM monitoring WHERE enabled = 1) AS monitored`
      )
      .get() as {
      domains: number
      scans: number
      technologies: number
      certificates: number
      services: number
      findings: number
      changes: number
      monitored: number
    }
    const totals: DashboardTotals = {
      domains: totalsRow.domains,
      scans: totalsRow.scans,
      technologies: totalsRow.technologies,
      certificates: totalsRow.certificates,
      externalServices: totalsRow.services,
      findings: totalsRow.findings,
      changes: totalsRow.changes,
      monitored: totalsRow.monitored
    }

    const recentScans = this.list({ limit: 8 }).items
    const recentFindings = (
      this.db
        .prepare(
          `SELECT f.*, s.host, s.id AS scan_id, s.started_at
           FROM findings f JOIN scans s ON s.id = f.scan_id
           ORDER BY CASE f.severity WHEN 'high' THEN 0 WHEN 'medium' THEN 1 WHEN 'low' THEN 2 ELSE 3 END,
                    s.started_at DESC
           LIMIT 12`
        )
        .all() as Record<string, unknown>[]
    ).map((entry) => ({
      ruleId: String(entry.rule_id),
      category: String(entry.category) as Finding['category'],
      severity: String(entry.severity) as Severity,
      title: String(entry.title),
      description: String(entry.description),
      explanation: String(entry.explanation),
      recommendation: String(entry.recommendation),
      limitations: String(entry.limitations),
      confidence: String(entry.confidence) as Finding['confidence'],
      evidence: safeJson(entry.evidence_json, []),
      domain: String(entry.host),
      scanId: Number(entry.scan_id),
      scanAt: Number(entry.started_at)
    }))

    const severityRows = this.db
      .prepare('SELECT severity, COUNT(*) AS total FROM findings GROUP BY severity')
      .all() as { severity: string; total: number }[]
    const severityCounts: Record<Severity, number> = { info: 0, low: 0, medium: 0, high: 0 }
    for (const row of severityRows) {
      if (row.severity in severityCounts) severityCounts[row.severity as Severity] = row.total
    }
    const topTechnologies = (
      this.db
        .prepare('SELECT name, COUNT(*) AS total FROM technologies GROUP BY name ORDER BY total DESC, name LIMIT 8')
        .all() as { name: string; total: number }[]
    ).map((row) => ({ name: row.name, count: row.total }))
    const changeActivity = (
      this.db
        .prepare(
          `SELECT s.host, s.id, s.started_at, COUNT(c.id) AS total
           FROM scans s JOIN scan_changes c ON c.scan_id = s.id
           GROUP BY s.id ORDER BY s.started_at DESC LIMIT 5`
        )
        .all() as { host: string; id: number; started_at: number; total: number }[]
    ).map((row) => ({
      id: `changes-${row.id}`,
      kind: 'change' as const,
      at: row.started_at,
      domain: row.host,
      title: `${row.total} changement(s) détecté(s)`,
      detail: 'Comparaison avec l’analyse précédente',
      severity: null,
      scanId: row.id
    }))
    const activity: ActivityItem[] = [
      ...recentScans.map((scan) => ({
        id: `scan-${scan.id}`,
        kind: 'scan' as const,
        at: scan.startedAt,
        domain: scan.domain,
        title: scan.status === 'failed' ? 'Analyse échouée' : 'Analyse terminée',
        detail:
          scan.score !== null
            ? `Score ${scan.score}/100 · ${scan.counts.technologies} technologies`
            : 'Données insuffisantes pour un score',
        severity: null,
        scanId: scan.id
      })),
      ...changeActivity,
      ...recentFindings
        .filter((finding) => finding.severity === 'high' || finding.severity === 'medium')
        .slice(0, 5)
        .map((finding) => ({
          id: `finding-${finding.scanId}-${finding.ruleId}`,
          kind: 'finding' as const,
          at: finding.scanAt,
          domain: finding.domain,
          title: finding.title,
          detail: finding.description,
          severity: finding.severity,
          scanId: finding.scanId
        }))
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 16)

    return {
      totals,
      recentScans,
      recentFindings: recentFindings.slice(0, 8),
      monitored,
      activity,
      severityCounts,
      topTechnologies
    }
  }

  /** Résumé le plus récent pour un hôte (utilisé après une analyse). */
  latestSummaryForHost(host: string): ScanSummary | null {
    const row = this.db
      .prepare(`SELECT ${SUMMARY_COLUMNS} FROM scans WHERE host = ? ORDER BY started_at DESC LIMIT 1`)
      .get(host) as SummaryRow | undefined
    return row ? summaryFromRow(row) : null
  }

  counts(): DashboardTotals {
    return this.dashboard([]).totals
  }
}
