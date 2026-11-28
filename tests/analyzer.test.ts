import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { CertificateInfo, DnsRecord, DnsRecordType, SourceReport } from '@shared/types'
import { AnalysisError, AnalyzerService } from '../src/main/analysis/analyzer'
import { openDatabase, type SqliteDatabase } from '../src/main/data/database'
import { ScanRepository } from '../src/main/data/repositories/scans'
import { SettingsStore } from '../src/main/settings/store'
import { Logger } from '../src/main/logger'
import type { DnsService } from '../src/main/services/net/dns'
import type { RdapService } from '../src/main/services/net/rdap'
import type { AsnService } from '../src/main/services/net/asn'
import type { CertificateTransparencyService } from '../src/main/services/net/ct'
import type { TlsService } from '../src/main/services/net/tls'
import type { HttpClient } from '../src/main/services/net/http'
import { makeCertificate, makeDns } from './factories'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const HTML = `<!doctype html><html><head>
<title>Example — accueil</title>
<meta name="description" content="Page d’exemple">
<meta name="generator" content="WordPress 6.4.2">
<script src="https://www.googletagmanager.com/gtag/js?id=G-TEST"></script>
<script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
</head><body>
<iframe src="https://www.youtube.com/embed/abc"></iframe>
<form action="https://formspree.io/f/xyz"></form>
</body></html>`

interface State {
  ip: string
  certFingerprint: string
  tlsFails: boolean
  ctFails: boolean
  delayDns: boolean
}

const state: State = {
  ip: '93.184.216.34',
  certFingerprint: 'AAA',
  tlsFails: false,
  ctFails: false,
  delayDns: false
}

let db: SqliteDatabase
let scans: ScanRepository
let analyzer: AnalyzerService
let events: { channel: string; payload: unknown }[]
let clock: number
let releaseDns: (() => void) | null = null
let delayedOnce = false

function report(id: SourceReport['id'], stateValue: SourceReport['state'] = 'ok'): SourceReport {
  return {
    id,
    label: id,
    state: stateValue,
    url: null,
    fetchedAt: clock,
    durationMs: 10,
    attempts: 1,
    cached: false,
    error: stateValue === 'error' ? 'indisponible' : null,
    note: null
  }
}

function dnsRecords(): DnsRecord[] {
  return [
    makeDns({ type: 'A', value: state.ip, name: 'www.example.com' }),
    makeDns({ type: 'MX', value: 'mail.example.com', name: 'example.com', priority: 10 }),
    makeDns({ type: 'NS', value: 'ada.ns.cloudflare.com', name: 'example.com' }),
    makeDns({ type: 'TXT', value: 'v=spf1 include:_spf.example.com -all', name: 'example.com' }),
    makeDns({ type: 'TXT', value: 'v=DMARC1; p=reject', name: '_dmarc.example.com' }),
    makeDns({ type: 'CAA', value: '0 issue "letsencrypt.org"', name: 'example.com' }),
    makeDns({ type: 'SOA', value: 'ada.ns.cloudflare.com. hostmaster.example.com. 1 7200 3600 1209600 300', name: 'example.com' })
  ]
}

function fakeHttp(): HttpClient {
  return {
    resolvePublic: async () => [{ address: '93.184.216.34', family: 4 as const }],
    fetch: async (url: string) => {
      if (url.startsWith('http://')) {
        return {
          requestedUrl: 'http://www.example.com/',
          url: 'http://www.example.com/',
          status: 301,
          statusText: 'Moved Permanently',
          headers: { location: 'https://www.example.com/' },
          setCookies: [],
          body: '',
          bytes: 0,
          truncated: false,
          redirects: [],
          elapsedMs: 3
        }
      }
      return {
        requestedUrl: url,
        url: 'https://www.example.com/',
        status: 200,
        statusText: 'OK',
        headers: {
          'content-type': 'text/html; charset=utf-8',
          server: 'nginx/1.25.3',
          'strict-transport-security': 'max-age=31536000; includeSubDomains',
          'content-security-policy': "default-src 'self' https:; object-src 'none'; base-uri 'self'",
          'x-content-type-options': 'nosniff',
          'x-frame-options': 'SAMEORIGIN',
          'referrer-policy': 'strict-origin-when-cross-origin',
          'permissions-policy': 'camera=(), microphone=()'
        },
        setCookies: ['session=abc; Path=/; Secure'],
        body: HTML,
        bytes: HTML.length,
        truncated: false,
        redirects: [],
        elapsedMs: 12
      }
    }
  } as unknown as HttpClient
}

function fakeDns(): DnsService {
  return {
    query: async (name: string, options: { types: DnsRecordType[] }) => {
      if (state.delayDns && !delayedOnce) {
        delayedOnce = true
        await new Promise<void>((resolve) => {
          releaseDns = resolve
        })
      }
      const records = dnsRecords().filter(
        (record) => record.name === name.toLowerCase() && options.types.includes(record.type)
      )
      return { records, reports: [report('doh-cloudflare'), report('doh-google', 'disabled')], dnssec: true }
    },
    resolves: async () => true
  } as unknown as DnsService
}

function fakeRdap(): RdapService {
  return {
    lookupDomain: async () => ({
      info: {
        registrar: 'Example Registrar',
        createdAt: Date.parse('2010-01-01T00:00:00Z'),
        updatedAt: null,
        expiresAt: Date.parse('2030-01-01T00:00:00Z'),
        statuses: ['clientTransferProhibited'],
        dnssec: true,
        handle: '1',
        source: 'rdap-domain' as const,
        sourceUrl: 'https://rdap.example/domain/example.com'
      },
      report: report('rdap-domain')
    }),
    lookupIp: async () => ({
      info: {
        name: 'EDGECAST',
        handle: 'NET',
        country: 'US',
        prefix: '93.184.216.0/24',
        registry: 'ARIN',
        organisation: 'Edgecast Inc.'
      },
      report: report('rdap-ip')
    })
  } as unknown as RdapService
}

function fakeAsn(): AsnService {
  return {
    lookup: async () => ({
      info: {
        asn: 15133,
        asnName: 'EDGECAST',
        org: 'AS15133 Edgecast Inc.',
        country: 'US',
        city: null,
        anycast: null,
        sourceUrl: 'https://ipinfo.io/93.184.216.34/json'
      },
      report: report('ipinfo')
    })
  } as unknown as AsnService
}

function fakeCt(): CertificateTransparencyService {
  return {
    lookup: async () => {
      if (state.ctFails) throw new Error('crt.sh indisponible')
      return {
        names: [
          { name: 'www.example.com', firstSeenAt: Date.parse('2024-01-01T00:00:00Z') },
          { name: 'mail.example.com', firstSeenAt: null }
        ],
        report: report('crt-sh')
      }
    }
  } as unknown as CertificateTransparencyService
}

function fakeTls(): TlsService {
  return {
    probe: async (host: string, port: number) => {
      if (state.tlsFails) throw new Error('TLS indisponible')
      const certificate: CertificateInfo = makeCertificate({
        host,
        port,
        fingerprintSha256: state.certFingerprint,
        validTo: clock + 200 * 86_400_000,
        daysRemaining: 200
      })
      return { certificate, report: report('tls') }
    }
  } as unknown as TlsService
}

beforeEach(() => {
  state.ip = '93.184.216.34'
  state.certFingerprint = 'AAA'
  state.tlsFails = false
  state.ctFails = false
  state.delayDns = false
  releaseDns = null
  delayedOnce = false
  clock = Date.parse('2024-11-01T10:00:00Z')
  events = []
  db = openDatabase(':memory:')
  scans = new ScanRepository(db)
  const settings = new SettingsStore(db)
  settings.update({ analysis: { collectSubdomains: true, resolveIpRdap: true, collectReverseDns: false } })
  analyzer = new AnalyzerService({
    http: fakeHttp(),
    dns: fakeDns(),
    rdap: fakeRdap(),
    asn: fakeAsn(),
    ct: fakeCt(),
    tls: fakeTls(),
    scans,
    settings: () => settings.get(),
    logger: new Logger(join(tmpdir(), 'internetdna-test.log')),
    now: () => clock,
    emit: (channel, payload) => events.push({ channel, payload })
  })
})

afterEach(() => {
  db.close()
})

describe('analyse complète sans réseau', () => {
  it('collecte, corrèle, score et persiste une analyse', async () => {
    const detail = await analyzer.analyze('https://www.example.com/')
    expect(detail.status).toBe('complete')
    expect(detail.domain).toBe('www.example.com')
    expect(detail.rootDomain).toBe('example.com')
    expect(detail.httpStatus).toBe(200)
    expect(detail.http?.scheme).toBe('https')
    expect(detail.sources.find((source) => source.id === 'http-https')?.state).toBe('ok')
    expect(detail.dns.length).toBeGreaterThanOrEqual(7)
    expect(detail.certificates).toHaveLength(1)
    expect(detail.technologies.map((technology) => technology.signatureId)).toEqual(expect.arrayContaining(['nginx', 'wordpress', 'jquery']))
    expect(detail.services.some((service) => service.domain.includes('youtube'))).toBe(true)
    expect(detail.infrastructure[0]).toMatchObject({ ip: '93.184.216.34', asn: 15133, country: 'US' })
    expect(detail.identity?.subdomains.map((entry) => entry.name)).toEqual(expect.arrayContaining(['www.example.com', 'mail.example.com']))
    expect(detail.counts.technologies).toBeGreaterThan(0)
    expect(detail.counts.dnsRecords).toBe(detail.dns.length)
    expect(detail.sources.some((source) => source.id === 'crt-sh' && source.state === 'ok')).toBe(true)
    expect(detail.graph.nodes.length).toBeGreaterThan(5)
    expect(detail.scores).not.toBeNull()
    expect(detail.score).not.toBeNull()
    expect(detail.score).toBeGreaterThan(0)

    const persisted = scans.get(detail.id)
    expect(persisted).not.toBeNull()
    expect(persisted?.technologies.length).toBe(detail.technologies.length)
    expect(persisted?.identity?.registration?.registrar).toBe('Example Registrar')
    expect(scans.counts().scans).toBe(1)
  })

  it('diffuse une progression réelle jusqu’à 100 %', async () => {
    await analyzer.analyze('example.com')
    const progress = events.filter((event) => event.channel === 'live:analysis-progress').map((event) => event.payload as { phase: string; percent: number; completed: number })
    expect(progress.length).toBeGreaterThanOrEqual(9)
    expect(progress[0].phase).toBe('prepare')
    expect(progress.at(-1)?.phase).toBe('persist')
    expect(progress.at(-1)?.percent).toBe(100)
    for (let index = 1; index < progress.length; index++) {
      expect(progress[index].percent).toBeGreaterThanOrEqual(progress[index - 1].percent)
    }
    expect(events.some((event) => event.channel === 'live:analysis-done')).toBe(true)
    expect(analyzer.lastProgress?.percent).toBe(100)
    expect(analyzer.isRunning).toBe(false)
  })

  it('compare automatiquement avec l’analyse précédente', async () => {
    const first = await analyzer.analyze('https://www.example.com/')
    expect(first.changes).toBeNull()

    state.ip = '198.51.100.9'
    state.certFingerprint = 'BBB'
    clock += 86_400_000
    const second = await analyzer.analyze('https://www.example.com/')

    expect(second.changes).not.toBeNull()
    expect(second.changes?.previousScanId).toBe(first.id)
    expect(second.changes?.entries.some((entry) => entry.section === 'ip' && entry.after === '198.51.100.9')).toBe(true)
    expect(second.changes?.entries.some((entry) => entry.section === 'certificate')).toBe(true)
    expect(second.findings.some((finding) => finding.ruleId === 'change.infrastructure')).toBe(true)
    expect(scans.get(second.id)?.changes?.previousScanId).toBe(first.id)
  })

  it('reste partielle lorsqu’une source échoue, sans inventer de certificat', async () => {
    state.tlsFails = true
    const detail = await analyzer.analyze('https://www.example.com/')
    expect(detail.status).toBe('partial')
    expect(detail.certificates).toEqual([])
    expect(detail.counts.certificates).toBe(0)
    expect(detail.sources.find((source) => source.id === 'tls')?.state).toBe('error')
    expect(detail.sourceFailures).toBeGreaterThan(0)
    expect(detail.score).not.toBeNull()
    expect(detail.http).not.toBeNull()
  })

  it('signale une collecte CT indisponible sans fabriquer de sous-domaines', async () => {
    state.ctFails = true
    const detail = await analyzer.analyze('https://www.example.com/')
    expect(detail.sources.find((source) => source.id === 'crt-sh')?.state).toBe('error')
    expect(detail.identity?.subdomains.some((entry) => entry.name === 'mail.example.com')).toBe(false)
    expect(detail.status).toBe('partial')
  })

  it('refuse une analyse concurrente', async () => {
    state.delayDns = true
    const first = analyzer.analyze('https://www.example.com/')
    await Promise.resolve()
    expect(analyzer.isRunning).toBe(true)
    await expect(analyzer.analyze('https://other.example.com/')).rejects.toMatchObject({ code: 'busy' })
    while (!releaseDns) await new Promise((resolve) => setTimeout(resolve, 5))
    releaseDns()
    const detail = await first
    expect(detail.status).not.toBeNull()
    expect(analyzer.isRunning).toBe(false)
  })

  it('refuse une cible locale sans créer d’analyse', async () => {
    await expect(analyzer.analyze('http://localhost:8080/')).rejects.toBeInstanceOf(AnalysisError)
    expect(scans.counts().scans).toBe(0)
    expect(analyzer.isRunning).toBe(false)
  })
})

describe('fusion des rapports de sources', () => {
  it('agrège les états, durées et erreurs', async () => {
    const { mergeReports } = await import('../src/main/analysis/analyzer')
    const merged = mergeReports([
      { ...report('doh-cloudflare'), state: 'ok', durationMs: 100, attempts: 1, cached: true },
      { ...report('doh-cloudflare'), state: 'error', durationMs: 50, attempts: 2, error: 'timeout' },
      { ...report('crt-sh'), state: 'disabled', durationMs: 0, attempts: 0 },
      { ...report('crt-sh'), state: 'disabled', durationMs: 0, attempts: 0 }
    ])
    const dns = merged.find((entry) => entry.id === 'doh-cloudflare')
    expect(dns).toMatchObject({ state: 'ok', durationMs: 150, attempts: 3, cached: false })
    expect(dns?.error).toContain('timeout')
    expect(merged.find((entry) => entry.id === 'crt-sh')?.state).toBe('disabled')
  })
})
