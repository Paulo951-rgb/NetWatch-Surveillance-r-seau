/**
 * Orchestrateur d'analyse.
 *
 * Les connecteurs sont indépendants : l'échec de l'un n'interrompt pas les
 * autres. La progression reflète l'achèvement réel des étapes, jamais une
 * animation. Chaque résultat conserve sa source, sa date et son niveau de
 * confiance.
 */

import type {
  AnalysisProgress,
  CertificateInfo,
  DnsRecord,
  DnsRecordType,
  DomainIdentity,
  HttpSummary,
  InfrastructureNode,
  ScanDetail,
  ScanSummary,
  ScanTrigger,
  Settings,
  SourceReport
} from '@shared/types'
import { normalizeTarget, type Target, type TargetErrorCode } from '@shared/target'
import type { ScanRepository } from '../data/repositories/scans'
import type { Logger } from '../logger'
import type { HttpClient } from '../services/net/http'
import type { DnsService } from '../services/net/dns'
import type { RdapService } from '../services/net/rdap'
import type { AsnService } from '../services/net/asn'
import type { CertificateTransparencyService, CtName } from '../services/net/ct'
import type { TlsService } from '../services/net/tls'
import { analyzeHttp, type HtmlSignals } from './http-analysis'
import { detectTechnologies, compileSignatures } from './technologies'
import { ALL_SIGNATURES } from './signatures'
import { detectExternalServices } from './services'
import { buildInfrastructureNode, reverseDns } from './infrastructure'
import { buildIdentity, type ResolvedSubdomain } from './identity'
import { buildGraph } from './graph'
import { evaluateFindings } from './findings'
import { computeScore } from './scoring'
import { compareScans } from './diff'

const TOTAL_STEPS = 9
const COMPILED_SIGNATURES = compileSignatures(ALL_SIGNATURES)

const TARGET_ERROR_MESSAGE: Record<TargetErrorCode, string> = {
  empty: 'Saisissez un domaine ou une URL.',
  invalid: 'Domaine ou URL invalide.',
  scheme: 'Seuls HTTP et HTTPS sont autorisés.',
  credentials: 'Les URL contenant des identifiants sont refusées.',
  'ip-literal': 'Analysez un nom de domaine, pas une adresse IP.',
  'local-host': 'Les adresses locales sont refusées.',
  'reserved-tld': 'Ce domaine réservé ne peut pas être analysé.',
  'too-long': 'Adresse trop longue.',
  port: 'Port non autorisé (80, 443, 8080 ou 8443).',
  'single-label': 'Indiquez un nom de domaine complet (ex. exemple.fr).'
}

export class AnalysisError extends Error {
  readonly code: string

  constructor(code: string, message?: string) {
    super(message ?? code)
    this.name = 'AnalysisError'
    this.code = code
  }
}

export interface AnalyzerDeps {
  http: HttpClient
  dns: DnsService
  rdap: RdapService
  asn: AsnService
  ct: CertificateTransparencyService
  tls: TlsService
  scans: ScanRepository
  settings: () => Settings
  logger: Logger
  now?: () => number
  emit?: (channel: string, payload: unknown) => void
}

interface Collected {
  dns: DnsRecord[]
  reports: SourceReport[]
  dnssec: boolean | null
  registration: DomainIdentity['registration']
  certificate: CertificateInfo | null
  http: HttpSummary | null
  html: string
  signals: HtmlSignals
  httpsEnforced: boolean | null
  ctNames: CtName[]
  ctSubdomains: ResolvedSubdomain[]
  nameserverIps: Map<string, string[]>
  infrastructure: InfrastructureNode[]
  technologies: ScanDetail['technologies']
  services: ScanDetail['services']
  identity: DomainIdentity | null
}

export class AnalyzerService {
  private running = false
  lastProgress: AnalysisProgress | null = null
  private readonly now: () => number

  constructor(private readonly deps: AnalyzerDeps) {
    this.now = deps.now ?? Date.now
  }

  get isRunning(): boolean {
    return this.running
  }

  private progress(
    target: Target,
    startedAt: number,
    completed: number,
    phase: AnalysisProgress['phase'],
    detail: string
  ): void {
    const payload: AnalysisProgress = {
      domain: target.host,
      phase,
      completed,
      total: TOTAL_STEPS,
      percent: Math.round((completed / TOTAL_STEPS) * 100),
      detail,
      startedAt
    }
    this.lastProgress = payload
    this.deps.emit?.('live:analysis-progress', payload)
  }

  /** Valide une cible sans lancer d'analyse. */
  validate(input: string): Target {
    const normalized = normalizeTarget(input)
    if (!normalized.ok) {
      throw new AnalysisError(normalized.code, TARGET_ERROR_MESSAGE[normalized.code])
    }
    return normalized.target
  }

  async analyze(rawInput: string, trigger: ScanTrigger = 'manual'): Promise<ScanDetail> {
    const target = this.validate(rawInput)
    if (this.running) {
      throw new AnalysisError('busy', 'Une analyse est déjà en cours. Patientez ou annulez-la.')
    }
    this.running = true
    const startedAt = this.now()
    const settings = this.deps.settings()
    const scanId = this.deps.scans.create({
      host: target.host,
      rootDomain: target.rootDomain,
      requestedUrl: target.url,
      trigger,
      startedAt
    })
    let completed = 1
    this.progress(target, startedAt, completed, 'prepare', `Cible validée : ${target.host}`)

    try {
      const collected: Collected = {
        dns: [],
        reports: [],
        dnssec: null,
        registration: null,
        certificate: null,
        http: null,
        html: '',
        signals: { title: null, description: null, generator: null, scriptUrls: [], linkUrls: [], iframeUrls: [], formActions: [], meta: {} },
        httpsEnforced: null,
        ctNames: [],
        ctSubdomains: [],
        nameserverIps: new Map(),
        infrastructure: [],
        technologies: [],
        services: [],
        identity: null
      }

      // Phase DNS : hôte + domaine racine + politique DMARC.
      const hostTypes: DnsRecordType[] =
        target.host === target.rootDomain
          ? ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'CAA', 'SOA', 'DS']
          : ['A', 'AAAA', 'CNAME']
      const rootTypes: DnsRecordType[] =
        target.host === target.rootDomain ? [] : ['NS', 'MX', 'TXT', 'CAA', 'SOA', 'DS']
      const [hostDns, rootDns, dmarcDns] = await Promise.all([
        this.deps.dns.query(target.host, { types: hostTypes, timeoutMs: settings.analysis.timeoutMs }),
        rootTypes.length > 0
          ? this.deps.dns.query(target.rootDomain, { types: rootTypes, timeoutMs: settings.analysis.timeoutMs })
          : Promise.resolve({ records: [], reports: [], dnssec: null }),
        this.deps.dns.query(`_dmarc.${target.rootDomain}`, {
          types: ['TXT'],
          timeoutMs: settings.analysis.timeoutMs
        })
      ])
      collected.dns = [...hostDns.records, ...rootDns.records, ...dmarcDns.records]
      collected.reports.push(...hostDns.reports, ...rootDns.reports, ...dmarcDns.reports)
      collected.dnssec = rootDns.dnssec ?? hostDns.dnssec

      // Résolution des serveurs de noms (jusqu'à trois) pour la carte.
      const nsHosts = [...new Set(collected.dns.filter((record) => record.type === 'NS').map((record) => record.value))].slice(0, 3)
      await Promise.all(
        nsHosts.map(async (host) => {
          try {
            const result = await this.deps.dns.query(host, { types: ['A', 'AAAA'], timeoutMs: 4000 })
            collected.nameserverIps.set(
              host.toLowerCase(),
              result.records
                .filter((record) => record.type === 'A' || record.type === 'AAAA')
                .map((record) => record.value)
            )
          } catch {
            collected.nameserverIps.set(host.toLowerCase(), [])
          }
        })
      )
      completed++
      this.progress(target, startedAt, completed, 'dns', `${collected.dns.length} enregistrement(s) DNS collecté(s)`)

      // Connecteurs indépendants : RDAP, TLS, HTTP et Certificate Transparency.
      const registrationTask = this.deps.rdap
        .lookupDomain(target.rootDomain, settings.analysis.timeoutMs)
        .then((result) => {
          collected.registration = result.info
          collected.reports.push(result.report)
          completed++
          this.progress(target, startedAt, completed, 'registration', result.report.state === 'ok' ? 'Enregistrement du domaine récupéré' : 'Enregistrement indisponible')
        })
        .catch((error: unknown) => {
          collected.reports.push(errorReport('rdap-domain', 'RDAP — enregistrement du domaine', error))
          completed++
          this.progress(target, startedAt, completed, 'registration', 'Enregistrement indisponible')
        })

      const tlsTask = this.deps.tls
        .probe(target.host, target.port, settings.analysis.timeoutMs)
        .then((result) => {
          collected.certificate = result.certificate
          collected.reports.push(result.report)
          completed++
          this.progress(target, startedAt, completed, 'tls', result.certificate ? `Certificat ${result.certificate.state}` : 'Certificat indisponible')
        })
        .catch((error: unknown) => {
          collected.reports.push(errorReport('tls', 'Certificat TLS', error))
          completed++
          this.progress(target, startedAt, completed, 'tls', 'Certificat indisponible')
        })

      const httpTask = analyzeHttp({
        target,
        http: this.deps.http,
        timeoutMs: settings.analysis.timeoutMs,
        maxBodyBytes: settings.analysis.maxBodyBytes,
        followRedirects: settings.analysis.followRedirects,
        storeRawHeaders: settings.privacy.storeRawHeaders
      }).then((result) => {
        collected.http = result.summary
        collected.html = result.html
        collected.signals = result.signals
        collected.httpsEnforced = result.httpsEnforced
        collected.reports.push(result.report)
        if (result.httpCheckReport) collected.reports.push(result.httpCheckReport)
        completed++
        this.progress(target, startedAt, completed, 'http', result.summary.status !== null ? `HTTP ${result.summary.status}` : 'Document inaccessible')
      }).catch((error: unknown) => {
        collected.reports.push(errorReport('http', 'Document HTML et en-têtes HTTP', error))
        completed++
        this.progress(target, startedAt, completed, 'http', 'Document inaccessible')
      })

      const ctTask = settings.analysis.collectSubdomains
        ? this.deps.ct.lookup(target.rootDomain).then(async (result) => {
            collected.ctNames = result.names
            collected.reports.push(result.report)
            completed++
            this.progress(target, startedAt, completed, 'subdomains', `${result.names.length} nom(s) journalisé(s) trouvé(s)`)
            const candidates = result.names
              .filter((entry) => entry.name !== target.host)
              .sort((a, b) => priorityOf(b.name) - priorityOf(a.name) || a.name.localeCompare(b.name))
              .slice(0, 10)
            const verified = await Promise.all(
              candidates.map(async (entry) => ({
                name: entry.name,
                firstSeenAt: entry.firstSeenAt,
                source: 'crt-sh' as const,
                resolved: await this.deps.dns.resolves(entry.name, Math.min(4000, settings.analysis.timeoutMs))
              }))
            )
            collected.ctSubdomains = verified
          }).catch((error: unknown) => {
            collected.reports.push(errorReport('crt-sh', 'crt.sh — Certificate Transparency', error))
            completed++
            this.progress(target, startedAt, completed, 'subdomains', 'Collecte CT indisponible')
          })
        : Promise.resolve().then(() => {
            collected.reports.push({
              id: 'crt-sh',
              label: 'crt.sh — Certificate Transparency',
              state: 'disabled',
              url: 'https://crt.sh/',
              fetchedAt: this.now(),
              durationMs: 0,
              attempts: 0,
              cached: false,
              error: null,
              note: 'Désactivé dans les réglages (collecte des sous-domaines).'
            })
            completed++
            this.progress(target, startedAt, completed, 'subdomains', 'Collecte CT désactivée')
          })

      await Promise.all([registrationTask, tlsTask, httpTask, ctTask])

      // Phase infrastructure : ASN, réseau RDAP et DNS inverse par adresse publique.
      const publicIps = [
        ...new Set(
          collected.dns
            .filter((record) => (record.type === 'A' || record.type === 'AAAA') && record.detail === null)
            .map((record) => record.value)
        )
      ].slice(0, 4)

      collected.infrastructure = await Promise.all(
        publicIps.map(async (ip) => {
          const [asnResult, networkResult, reverse] = await Promise.all([
            this.deps.asn.lookup(ip),
            settings.analysis.resolveIpRdap
              ? this.deps.rdap.lookupIp(ip)
              : Promise.resolve({ info: null, report: disabledReport('rdap-ip', 'RDAP — réseau IP', 'Résolution RDAP des adresses désactivée.') }),
            settings.analysis.collectReverseDns ? reverseDns(ip, 3000) : Promise.resolve(null)
          ])
          collected.reports.push(asnResult.report, networkResult.report)
          return buildInfrastructureNode({
            ip,
            asn: asnResult.info,
            network: networkResult.info,
            reverseDns: reverse,
            fromDns: true,
            source: asnResult.info ? 'ipinfo' : 'local'
          })
        })
      )
      if (settings.analysis.collectReverseDns) {
        const resolvedCount = collected.infrastructure.filter((node) => node.reverseDns !== null).length
        collected.reports.push({
          id: 'dns-reverse',
          label: 'DNS inverse (résolveur local)',
          state: 'ok',
          url: null,
          fetchedAt: this.now(),
          durationMs: 0,
          attempts: collected.infrastructure.length,
          cached: false,
          error: null,
          note: `${resolvedCount}/${collected.infrastructure.length} nom(s) inverse(s) trouvé(s)`
        })
      } else {
        collected.reports.push(disabledReport('dns-reverse', 'DNS inverse', 'Recherche DNS inverse désactivée.'))
      }
      completed++
      this.progress(target, startedAt, completed, 'infrastructure', `${collected.infrastructure.length} adresse(s) qualifiée(s)`)

      // Phase analyse : technologies, services, identité, carte, constats, score.
      collected.technologies = collected.http
        ? detectTechnologies(
            {
              headers: Object.fromEntries(collected.http.headers.map((header) => [header.name.toLowerCase(), header.value])),
              html: collected.html,
              signals: collected.signals,
              cookies: collected.http.cookies,
              url: collected.http.finalUrl ?? target.url
            },
            COMPILED_SIGNATURES
          )
        : []
      collected.services = detectExternalServices(collected.http, target)

      const observedHosts = new Set<string>()
      for (const raw of [
        ...(collected.http?.scriptUrls ?? []),
        ...(collected.http?.linkUrls ?? []),
        ...(collected.http?.iframeUrls ?? []),
        ...(collected.http?.finalUrl ? [collected.http.finalUrl] : [])
      ]) {
        try {
          observedHosts.add(new URL(raw, `https://${target.host}/`).hostname.toLowerCase())
        } catch {
          // référence relative ou invalide : ignorée
        }
      }

      collected.identity = buildIdentity({
        target,
        registration: collected.registration,
        dns: collected.dns,
        nameserverIps: collected.nameserverIps,
        ctSubdomains: collected.ctSubdomains,
        observedHosts: [...observedHosts],
        infrastructure: collected.infrastructure
      })

      const graphResult = buildGraph({
        target,
        identity: collected.identity,
        technologies: collected.technologies,
        services: collected.services,
        certificates: collected.certificate ? [collected.certificate] : [],
        infrastructure: collected.infrastructure
      })

      const reports = mergeReports(collected.reports)
      const finishedAt = this.now()
      const base: ScanDetail = {
        id: scanId,
        domain: target.host,
        rootDomain: target.rootDomain,
        requestedUrl: target.url,
        startedAt,
        finishedAt,
        status: 'complete',
        trigger,
        durationMs: finishedAt - startedAt,
        score: null,
        counts: {
          technologies: collected.technologies.length,
          dnsRecords: collected.dns.length,
          certificates: collected.certificate ? 1 : 0,
          externalServices: collected.services.length,
          subdomains: collected.identity.subdomains.length,
          findings: 0,
          ips: collected.infrastructure.length,
          relationships: graphResult.relationships.length
        },
        httpStatus: collected.http?.status ?? null,
        finalUrl: collected.http?.finalUrl ?? null,
        error: null,
        sourceFailures: reports.filter((report) => report.state === 'error').length,
        sourceTotal: reports.filter((report) => report.state !== 'disabled').length,
        identity: collected.identity,
        technologies: collected.technologies,
        dns: collected.dns,
        certificates: collected.certificate ? [collected.certificate] : [],
        infrastructure: collected.infrastructure,
        services: collected.services,
        relationships: graphResult.relationships,
        findings: [],
        scores: null,
        http: collected.http,
        sources: reports,
        graph: graphResult.graph,
        changes: null
      }

      const previous = this.deps.scans.previous(target.host, startedAt)
      base.changes = previous ? compareScans(base, previous) : null
      base.findings = evaluateFindings({
        target,
        identity: collected.identity,
        dns: collected.dns,
        certificate: collected.certificate,
        http: collected.http,
        httpsEnforced: collected.httpsEnforced,
        technologies: collected.technologies,
        infrastructure: collected.infrastructure,
        changes: base.changes,
        now: finishedAt
      })
      base.counts.findings = base.findings.length
      base.scores = computeScore({
        identity: collected.identity,
        dns: collected.dns,
        certificate: collected.certificate,
        http: collected.http,
        httpsEnforced: collected.httpsEnforced,
        technologies: collected.technologies,
        services: collected.services,
        infrastructure: collected.infrastructure,
        sources: reports,
        dmarcRecords: collected.dns.filter(
          (record) => record.name.toLowerCase() === `_dmarc.${target.rootDomain}`
        ),
        now: finishedAt
      })
      base.score = base.scores.overall

      const usable = reports.filter((report) => report.state !== 'disabled')
      const okCount = usable.filter((report) => report.state === 'ok').length
      base.status = okCount === 0 ? 'failed' : base.sourceFailures > 0 ? 'partial' : 'complete'
      base.error =
        base.status === 'failed'
          ? 'Aucune source n’a fourni de données exploitables.'
          : null

      completed++
      this.progress(target, startedAt, completed, 'analysis', `${base.technologies.length} technologie(s), ${base.findings.length} constat(s)`)

      this.deps.scans.saveResults(base)
      this.deps.scans.finish({
        id: scanId,
        status: base.status,
        finishedAt,
        durationMs: base.durationMs,
        score: base.score,
        httpStatus: base.httpStatus,
        finalUrl: base.finalUrl,
        httpsEnforced: collected.httpsEnforced,
        error: base.error,
        sourceTotal: base.sourceTotal,
        sourceFailures: base.sourceFailures
      })
      completed++
      this.progress(target, startedAt, completed, 'persist', 'Analyse enregistrée')
      this.deps.logger.info(`Analyse terminée pour ${target.host}`, {
        scanId,
        score: base.score,
        status: base.status
      })
      return base
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      this.deps.logger.error(`Analyse interrompue pour ${target.host}`, message)
      const finishedAt = this.now()
      try {
        this.deps.scans.finish({
          id: scanId,
          status: 'failed',
          finishedAt,
          durationMs: finishedAt - startedAt,
          score: null,
          httpStatus: null,
          finalUrl: null,
          httpsEnforced: null,
          error: message.slice(0, 300),
          sourceTotal: 0,
          sourceFailures: 0
        })
      } catch (finishError) {
        this.deps.logger.error('Impossible de clore l’analyse', finishError)
      }
      const failed = this.deps.scans.get(scanId)
      if (failed) return failed
      if (error instanceof AnalysisError) throw error
      throw new AnalysisError('unexpected', `Analyse impossible : ${message.slice(0, 160)}`)
    } finally {
      this.running = false
      const summary = this.deps.scans.latestSummaryForHost(target.host)
      if (summary?.id === scanId) this.deps.emit?.('live:analysis-done', summary)
    }
  }

  /** Dernière analyse réussie, utilisée pour les comparaisons. */
  latestSummary(host: string): ScanSummary | null {
    return this.deps.scans.latestSummaryForHost(host)
  }
}

function priorityOf(name: string): number {
  const keywords = ['www', 'api', 'mail', 'smtp', 'imap', 'app', 'admin', 'dev', 'staging', 'blog', 'shop', 'cdn', 'static', 'docs', 'support', 'vpn']
  const label = name.split('.')[0]
  const index = keywords.indexOf(label)
  return index === -1 ? 0 : keywords.length - index
}

function errorReport(id: SourceReport['id'], label: string, error: unknown): SourceReport {
  return {
    id,
    label,
    state: 'error',
    url: null,
    fetchedAt: Date.now(),
    durationMs: 0,
    attempts: 1,
    cached: false,
    error: (error instanceof Error ? error.message : String(error)).slice(0, 220),
    note: null
  }
}

function disabledReport(id: SourceReport['id'], label: string, note: string): SourceReport {
  return {
    id,
    label,
    state: 'disabled',
    url: null,
    fetchedAt: Date.now(),
    durationMs: 0,
    attempts: 0,
    cached: false,
    error: null,
    note
  }
}

/** Regroupe les rapports d'une même source sollicitée plusieurs fois. */
export function mergeReports(reports: SourceReport[]): SourceReport[] {
  const merged = new Map<string, SourceReport>()
  for (const report of reports) {
    const existing = merged.get(report.id)
    if (!existing) {
      merged.set(report.id, { ...report })
      continue
    }
    const ok = existing.state === 'ok' || report.state === 'ok'
    const allDisabled = existing.state === 'disabled' && report.state === 'disabled'
    const state = ok ? 'ok' : allDisabled ? 'disabled' : 'error'
    const errors = [existing.error, report.error].filter((value): value is string => Boolean(value))
    merged.set(report.id, {
      ...existing,
      state,
      url: existing.url ?? report.url,
      fetchedAt: Math.max(existing.fetchedAt, report.fetchedAt),
      durationMs: existing.durationMs + report.durationMs,
      attempts: existing.attempts + report.attempts,
      cached: existing.cached && report.cached,
      error: errors.length > 0 ? errors.join(' ; ').slice(0, 220) : null,
      note: [existing.note, report.note].filter((value): value is string => Boolean(value)).join(' · ') || null
    })
  }
  return [...merged.values()]
}
