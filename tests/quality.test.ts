import { describe, expect, it } from 'vitest'
import { evaluateFindings } from '../src/main/analysis/findings'
import { computeScore } from '../src/main/analysis/scoring'
import { makeCertificate, makeDns, makeHttp, makeIdentity, makeInfra, makeScan, makeSources, makeTarget, makeTechnology } from './factories'

const NOW = Date.parse('2024-11-15T12:00:00Z')
const target = makeTarget()

function baseInput(overrides: Record<string, unknown> = {}) {
  return {
    target,
    identity: makeIdentity(),
    dns: [
      makeDns({ type: 'A', value: '93.184.216.34', name: 'www.example.com' }),
      makeDns({ type: 'MX', value: 'mail.example.com', name: 'example.com', priority: 10 }),
      makeDns({ type: 'NS', value: 'ns1.example.com', name: 'example.com' }),
      makeDns({ type: 'TXT', value: 'v=spf1 include:_spf.example.com -all', name: 'example.com' }),
      makeDns({ type: 'TXT', value: 'v=DMARC1; p=reject; rua=mailto:dmarc@example.com', name: '_dmarc.example.com' }),
      makeDns({ type: 'CAA', value: '0 issue "letsencrypt.org"', name: 'example.com' }),
      makeDns({ type: 'SOA', value: 'ns1.example.com. hostmaster.example.com. 2024010101 7200 3600 1209600 300', name: 'example.com' })
    ],
    certificate: makeCertificate({ validTo: NOW + 200 * 86_400_000, daysRemaining: 200 }),
    http: makeHttp(),
    httpsEnforced: true,
    technologies: [makeTechnology()],
    infrastructure: [makeInfra()],
    changes: null,
    now: NOW,
    ...overrides
  }
}

function ruleIds(findings: ReturnType<typeof evaluateFindings>): string[] {
  return findings.map((finding) => finding.ruleId)
}

describe('moteur de constats', () => {
  it('ne produit aucun constat sur une configuration complète et saine', () => {
    expect(evaluateFindings(baseInput() as never)).toEqual([])
  })

  it('signale un certificat expiré', () => {
    const findings = evaluateFindings(
      baseInput({
        certificate: makeCertificate({ state: 'expired', validTo: NOW - 86_400_000, daysRemaining: -1, errors: ['Certificat expiré'] })
      }) as never
    )
    expect(ruleIds(findings)).toContain('tls.certificate.expired')
  })

  it('signale un certificat proche de l’expiration', () => {
    const findings = evaluateFindings(
      baseInput({ certificate: makeCertificate({ state: 'expiring', validTo: NOW + 10 * 86_400_000, daysRemaining: 10 }) }) as never
    )
    expect(ruleIds(findings)).toContain('tls.certificate.expiring')
  })

  it('signale une incohérence de nom d’hôte', () => {
    const findings = evaluateFindings(
      baseInput({ certificate: makeCertificate({ errors: ['Nom d’hôte absent du certificat : example.org'] }) }) as never
    )
    expect(ruleIds(findings)).toContain('tls.certificate.hostname-mismatch')
  })

  it('signale une clé faible et un protocole obsolète', () => {
    const findings = evaluateFindings(
      baseInput({ certificate: makeCertificate({ keyType: 'RSA', keyBits: 1024, protocol: 'TLSv1.1' }) }) as never
    )
    expect(ruleIds(findings)).toEqual(expect.arrayContaining(['tls.key.weak', 'tls.protocol.legacy']))
  })

  it('signale l’absence de DMARC et un mode surveillé', () => {
    const input = baseInput()
    const withoutDmarc = evaluateFindings({
      ...input,
      dns: (input.dns as ReturnType<typeof makeDns>[]).filter((record) => record.name !== '_dmarc.example.com')
    } as never)
    expect(ruleIds(withoutDmarc)).toContain('dns.dmarc.missing')

    const moniteur = evaluateFindings({
      ...input,
      dns: (input.dns as ReturnType<typeof makeDns>[]).map((record) =>
        record.name === '_dmarc.example.com' ? { ...record, value: 'v=DMARC1; p=none' } : record
      )
    } as never)
    expect(ruleIds(moniteur)).toContain('dns.dmarc.monitor-only')
  })

  it('signale l’absence de SPF', () => {
    const input = baseInput()
    const findings = evaluateFindings({
      ...input,
      dns: (input.dns as ReturnType<typeof makeDns>[]).filter((record) => !record.value.startsWith('v=spf1'))
    } as never)
    expect(ruleIds(findings)).toContain('dns.spf.missing')
  })

  it('signale les en-têtes de sécurité manquants', () => {
    const insecure = makeHttp({
      headers: [{ name: 'server', value: 'nginx' }],
      securityHeaders: [
        { name: 'strict-transport-security', present: false, value: null, recommendation: '' },
        { name: 'content-security-policy', present: false, value: null, recommendation: '' },
        { name: 'x-content-type-options', present: false, value: null, recommendation: '' },
        { name: 'x-frame-options', present: false, value: null, recommendation: '' },
        { name: 'referrer-policy', present: false, value: null, recommendation: '' },
        { name: 'permissions-policy', present: false, value: null, recommendation: '' }
      ]
    })
    const findings = evaluateFindings(baseInput({ http: insecure }) as never)
    expect(ruleIds(findings)).toEqual(
      expect.arrayContaining([
        'headers.hsts.missing',
        'headers.csp.missing',
        'headers.nosniff.missing',
        'headers.frame-protection.missing',
        'headers.referrer-policy.missing',
        'headers.permissions-policy.missing'
      ])
    )
  })

  it('signale HTTP non forcé vers HTTPS', () => {
    const findings = evaluateFindings(baseInput({ httpsEnforced: false }) as never)
    expect(ruleIds(findings)).toContain('http.https.not-enforced')
  })

  it('signale une version serveur divulguée et une adresse DNS non publique', () => {
    const findings = evaluateFindings(
      baseInput({
        http: makeHttp({
          headers: makeHttp().headers.map((header) =>
            header.name === 'server' ? { name: 'server', value: 'Apache/2.4.1' } : header
          )
        }),
        dns: [
          ...(baseInput().dns as ReturnType<typeof makeDns>[]),
          makeDns({ type: 'A', value: '10.0.0.5', name: 'internal.example.com', detail: 'Adresse non publique (adresse privée)' })
        ]
      }) as never
    )
    expect(ruleIds(findings)).toEqual(expect.arrayContaining(['headers.version-disclosure', 'dns.private-address']))
  })

  it('ne confond pas un changement avec une compromission', () => {
    const findings = evaluateFindings(
      baseInput({
        changes: {
          previousScanId: 1,
          comparedAt: NOW,
          totals: { added: 1, removed: 0, changed: 0 },
          entries: [{ section: 'ip', kind: 'added', key: 'ip', before: null, after: '198.51.100.4', detail: null }]
        }
      }) as never
    )
    const change = findings.find((finding) => finding.ruleId === 'change.infrastructure')
    expect(change?.severity).toBe('info')
    expect(change?.limitations).toContain('ne permet pas de conclure')
  })
})

function scoreInput(overrides: Record<string, unknown> = {}) {
  const dns = baseInput().dns as ReturnType<typeof makeDns>[]
  return {
    identity: makeIdentity(),
    dns,
    certificate: makeCertificate({ validTo: NOW + 200 * 86_400_000, daysRemaining: 200 }),
    http: makeHttp(),
    httpsEnforced: true,
    technologies: [makeTechnology(), makeTechnology({ signatureId: 'wordpress', name: 'WordPress', category: 'cms' })],
    services: [],
    infrastructure: [makeInfra()],
    sources: makeSources(),
    dmarcRecords: dns.filter((record) => record.name === '_dmarc.example.com'),
    now: NOW,
    ...overrides
  }
}

describe('InternetDNA Score', () => {
  it('calcule un score élevé sur des données complètes', () => {
    const report = computeScore(scoreInput() as never)
    expect(report.overall).not.toBeNull()
    expect(report.overall).toBeGreaterThanOrEqual(80)
    expect(report.coverage).toBe(100)
    expect(report.dimensions).toHaveLength(5)
    for (const dimension of report.dimensions) {
      expect(dimension.value).not.toBeNull()
      expect(dimension.explanation.length).toBeGreaterThan(10)
    }
    expect(report.band).toMatch(/excellent|good/)
  })

  it('ne fabrique pas de score sans données exploitables', () => {
    const report = computeScore(
      scoreInput({
        identity: null,
        dns: [],
        certificate: null,
        http: null,
        httpsEnforced: null,
        technologies: [],
        services: [],
        infrastructure: [],
        sources: [],
        dmarcRecords: []
      }) as never
    )
    expect(report.overall).toBeNull()
    expect(report.band).toBe('unknown')
    expect(report.dimensions.every((dimension) => dimension.value === null)).toBe(true)
  })

  it('pénalise un certificat expirant et l’absence de DMARC', () => {
    const healthy = computeScore(scoreInput() as never)
    const degraded = computeScore(
      scoreInput({
        certificate: makeCertificate({ state: 'expiring', daysRemaining: 10, validTo: NOW + 10 * 86_400_000 }),
        dmarcRecords: []
      }) as never
    )
    const certDimension = (report: typeof healthy): number =>
      report.dimensions.find((dimension) => dimension.key === 'certificate')?.value ?? 0
    const configDimension = (report: typeof healthy): number =>
      report.dimensions.find((dimension) => dimension.key === 'configuration')?.value ?? 0
    expect(certDimension(degraded)).toBeLessThan(certDimension(healthy))
    expect(configDimension(degraded)).toBeLessThan(configDimension(healthy))
  })

  it('diminue la complétude lorsque des sources échouent', () => {
    const healthy = computeScore(scoreInput() as never)
    const partial = computeScore(
      scoreInput({
        sources: makeSources([{ id: 'http', state: 'error', error: 'timeout' }, { id: 'crt-sh', state: 'error', error: '429' }])
      }) as never
    )
    const completeness = (report: typeof healthy): number =>
      report.dimensions.find((dimension) => dimension.key === 'completeness')?.value ?? 0
    expect(completeness(partial)).toBeLessThan(completeness(healthy))
    expect(partial.coverage).toBeLessThan(100)
  })

  it('le rapport de scan expose les dimensions attendues', () => {
    const scan = makeScan()
    expect(scan.counts.technologies).toBe(1)
    expect(scan.sources.length).toBeGreaterThan(0)
  })
})
