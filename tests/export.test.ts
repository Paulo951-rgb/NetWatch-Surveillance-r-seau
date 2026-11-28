import { describe, expect, it } from 'vitest'
import type { Finding } from '@shared/types'
import { buildCsv } from '../src/main/export/csv'
import { buildComparisonHtml, buildReportHtml, escapeHtml } from '../src/main/export/report-html'
import { buildGraph } from '../src/main/analysis/graph'
import { makeCertificate, makeIdentity, makeInfra, makeScan, makeTarget, makeTechnology } from './factories'

const finding: Finding = {
  ruleId: 'tls.certificate.expiring',
  category: 'tls',
  severity: 'medium',
  title: 'Certificat proche de l’expiration',
  description: 'Le certificat expire dans 10 jours.',
  explanation: 'Un renouvellement doit être planifié.',
  evidence: [{ source: 'tls', detail: 'expire le 2024-11-25' }],
  recommendation: 'Renouveler le certificat avant expiration.',
  limitations: 'Constat établi à partir d’une observation publique.',
  confidence: 'high'
}

describe('export CSV', () => {
  it('produit toutes les sections attendues', () => {
    const csv = buildCsv(makeScan({ findings: [finding] }), true)
    expect(csv).toContain('# InternetDNA — rapport d’analyse')
    expect(csv).toContain('# Identité du domaine')
    expect(csv).toContain('# Enregistrements DNS')
    expect(csv).toContain('# Technologies')
    expect(csv).toContain('# Certificats')
    expect(csv).toContain('# Infrastructure')
    expect(csv).toContain('# Services externes')
    expect(csv).toContain('# Constats')
    expect(csv).toContain('# Sources')
    expect(csv).toContain('tls.certificate.expiring')
  })

  it('échappe les séparateurs et les guillemets', () => {
    const csv = buildCsv(
      makeScan({ technologies: [makeTechnology({ name: 'Foo;Bar "quoted"' })] }),
      false
    )
    expect(csv).toContain('"Foo;Bar ""quoted"""')
  })

  it('omet les preuves lorsque l’option est désactivée', () => {
    const withEvidence = buildCsv(makeScan({ findings: [finding] }), true)
    const without = buildCsv(makeScan({ findings: [finding] }), false)
    expect(withEvidence).toContain('expire le 2024-11-25')
    expect(without).not.toContain('expire le 2024-11-25')
    expect(without).toContain('Renouveler le certificat')
  })
})

describe('rapport PDF (HTML)', () => {
  it('contient la couverture et les douze sections', () => {
    const html = buildReportHtml(makeScan({ findings: [finding] }), { includeEvidence: true, generatedAt: Date.now() })
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('class="cover"')
    expect(html).toContain('Internet<span class="accent">DNA</span>')
    for (const title of [
      'Identité du domaine',
      'Résumé de l’analyse',
      'Technologies',
      'Infrastructure et hébergement',
      'DNS',
      'SSL / TLS',
      'Services externes',
      'Carte des relations',
      'Anomalies et constats',
      'Recommandations',
      'Sources et dates de collecte'
    ]) {
      expect(html).toContain(title)
    }
    expect(html).toContain('tls.certificate.expiring')
    expect(html).toContain('Renouveler le certificat')
  })

  it('produit un rapport comparatif daté et échappé', () => {
    const changes = {
      previousScanId: 1,
      previousAt: 1_700_000_000_000,
      currentAt: 1_700_086_400_000,
      totals: { added: 1, removed: 0, changed: 1 },
      entries: [
        { section: 'ip' as const, key: 'ipv4', label: 'Adresse IPv4', before: '192.0.2.1', after: '198.51.100.7', kind: 'changed' as const },
        { section: 'technology' as const, key: 'x', label: '<script>alert(1)</script>', before: null, after: 'nginx', kind: 'added' as const }
      ]
    }
    const html = buildComparisonHtml(makeScan({ id: 2 }), makeScan({ id: 1 }), changes, {
      generatedAt: 1_700_100_000_000
    })
    expect(html).toContain('Rapport comparatif')
    expect(html).toContain('Adresses IP')
    expect(html).toContain('192.0.2.1')
    expect(html).toContain('198.51.100.7')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
  })

  it('intègre la carte des relations en SVG', () => {
    const graph = buildGraph({
      target: makeTarget(),
      identity: makeIdentity(),
      technologies: [makeTechnology()],
      services: [],
      certificates: [makeCertificate()],
      infrastructure: [makeInfra()]
    }).graph
    const html = buildReportHtml(makeScan({ graph }), { includeEvidence: false, generatedAt: Date.now() })
    expect(html).toContain('<svg xmlns="http://www.w3.org/2000/svg"')
    expect(html).toContain('domaine')
  })

  it('échappe le contenu non fiable', () => {
    expect(escapeHtml('<script>alert("x")</script>')).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;')
    const html = buildReportHtml(makeScan({ domain: 'evil.example', http: null }), {
      includeEvidence: false,
      generatedAt: Date.now()
    })
    expect(html).not.toContain('<script>alert')
    expect(html).toContain('<meta http-equiv="Content-Security-Policy"')
  })

  it('n’inclut pas les preuves si elles ne sont pas demandées', () => {
    const html = buildReportHtml(makeScan({ findings: [finding] }), { includeEvidence: false, generatedAt: Date.now() })
    expect(html).not.toContain('expire le 2024-11-25')
  })

  it('gère une analyse sans graphique ni constat', () => {
    const html = buildReportHtml(makeScan({ findings: [], graph: { nodes: [], edges: [] } }), {
      includeEvidence: true,
      generatedAt: Date.now()
    })
    expect(html).toContain('Aucune relation vérifiée à représenter.')
    expect(html).toContain('Aucun constat n’a été établi')
    expect(html).toContain('Aucune recommandation')
  })
})
