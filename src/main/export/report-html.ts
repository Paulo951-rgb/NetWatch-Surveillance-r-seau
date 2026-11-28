/** Génère le document HTML imprimé en PDF (aucune ressource distante). */

import type { ChangeSummary, Finding, ScanDetail, Severity } from '@shared/types'
import { layoutGraph } from '@shared/graph-layout'

export interface ReportOptions {
  includeEvidence: boolean
  generatedAt: number
}

const SEVERITY_FR: Record<Severity, string> = {
  high: 'Élevée',
  medium: 'Moyenne',
  low: 'Faible',
  info: 'Information'
}

const SEVERITY_COLOR: Record<Severity, string> = {
  high: '#dc2626',
  medium: '#d97706',
  low: '#0284c7',
  info: '#64748b'
}

const CATEGORY_COLOR: Record<string, string> = {
  domain: '#38bdf8',
  subdomain: '#7dd3fc',
  ip: '#a78bfa',
  asn: '#c4b5fd',
  'dns-provider': '#34d399',
  hosting: '#fbbf24',
  cdn: '#f472b6',
  certificate: '#22d3ee',
  service: '#fb7185',
  technology: '#94a3b8'
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDate(value: number | null): string {
  return value === null ? '—' : new Date(value).toLocaleString('fr-FR')
}

function formatDay(value: number | null): string {
  return value === null ? '—' : new Date(value).toLocaleDateString('fr-FR')
}

function table(headers: string[], rows: unknown[][]): string {
  if (rows.length === 0) return '<p class="muted">Aucune donnée collectée.</p>'
  return `<table><thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead>
  <tbody>${rows
    .map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`
}

function section(number: number, title: string, body: string): string {
  return `<section class="section"><h2><span class="num">${number}</span>${escapeHtml(title)}</h2>${body}</section>`
}

function graphSvg(detail: ScanDetail): string {
  const graph = detail.graph
  if (graph.nodes.length === 0) return '<p class="muted">Aucune relation vérifiée à représenter.</p>'
  const width = 780
  const height = 470
  const layout = layoutGraph(graph, width, height)
  const edges = layout.edges
    .map(
      ({ from, to }) =>
        `<line x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}" stroke="#cbd5e1" stroke-width="1" />`
    )
    .join('')
  const nodes = graph.nodes
    .map((node) => {
      const point = layout.positions.get(node.id)
      if (!point) return ''
      const color = CATEGORY_COLOR[node.category] ?? '#94a3b8'
      const label = node.label.length > 26 ? `${node.label.slice(0, 24)}…` : node.label
      return `<g><circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${point.r}" fill="${color}" fill-opacity="0.9" stroke="#0f172a" stroke-width="1.5" />
      <text x="${point.x.toFixed(1)}" y="${(point.y + point.r + 11).toFixed(1)}" font-size="8.5" fill="#334155" text-anchor="middle">${escapeHtml(label)}</text></g>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="Carte des relations">${edges}${nodes}</svg>`
}

function findingBlock(finding: Finding, includeEvidence: boolean): string {
  const evidence = includeEvidence
    ? finding.evidence
        .map(
          (entry) =>
            `<li><code>${escapeHtml(entry.source)}</code> ${escapeHtml(entry.detail)}</li>`
        )
        .join('')
    : ''
  return `<article class="finding">
    <div class="finding-head"><span class="badge" style="background:${SEVERITY_COLOR[finding.severity]}">${SEVERITY_FR[finding.severity]}</span>
    <strong>${escapeHtml(finding.title)}</strong><span class="muted">${escapeHtml(finding.ruleId)}</span></div>
    <p>${escapeHtml(finding.description)}</p>
    <p class="muted">${escapeHtml(finding.explanation)}</p>
    ${evidence ? `<ul class="evidence">${evidence}</ul>` : ''}
    <p><strong>Recommandation :</strong> ${escapeHtml(finding.recommendation)}</p>
    <p class="limit"><strong>Limites :</strong> ${escapeHtml(finding.limitations)}</p>
  </article>`
}

const STYLE = `
  @page { size: A4; margin: 16mm 14mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; color: #0f172a; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  .cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; background: #070c15; color: #e9f0fb; margin: -16mm -14mm; padding: 20mm; }
  .cover h1 { font-size: 34pt; margin: 0 0 6mm; letter-spacing: -0.5pt; }
  .cover .accent { color: #22d3ee; }
  .cover p { color: #a9bad2; font-size: 12pt; }
  .cover .domain { font-size: 20pt; color: #ffffff; margin-top: 12mm; }
  .cover .score { margin-top: 16mm; font-size: 52pt; font-weight: 700; color: #22d3ee; }
  .cover .meta { margin-top: 24mm; font-size: 9pt; color: #8296b0; }
  h2 { font-size: 15pt; margin: 0 0 4mm; padding-bottom: 2mm; border-bottom: 1.5pt solid #0e7490; color: #0f172a; }
  h2 .num { display: inline-block; width: 7mm; height: 7mm; line-height: 7mm; text-align: center; background: #0e7490; color: white; border-radius: 2mm; font-size: 9pt; margin-right: 3mm; }
  h3 { font-size: 11.5pt; margin: 5mm 0 2mm; }
  section.section { page-break-inside: avoid; margin-bottom: 8mm; }
  table { width: 100%; border-collapse: collapse; margin: 3mm 0; font-size: 8.8pt; }
  th { background: #e2e8f0; text-align: left; padding: 1.6mm; border: 0.4pt solid #cbd5e1; }
  td { padding: 1.5mm; border: 0.4pt solid #dbe3ec; vertical-align: top; word-break: break-word; }
  .muted { color: #64748b; }
  .limit { color: #64748b; font-size: 8.5pt; }
  .badge { color: white; border-radius: 2mm; padding: 0.8mm 2mm; font-size: 7.5pt; margin-right: 2mm; }
  .finding { border: 0.5pt solid #dbe3ec; border-left: 2.5pt solid #0e7490; padding: 3mm; margin: 3mm 0; page-break-inside: avoid; }
  .finding p { margin: 1.5mm 0; }
  .evidence { margin: 1.5mm 0; padding-left: 5mm; font-size: 8.5pt; }
  .kpi { display: flex; gap: 4mm; margin: 4mm 0; }
  .kpi div { flex: 1; border: 0.5pt solid #dbe3ec; border-radius: 2mm; padding: 3mm; }
  .kpi b { display: block; font-size: 16pt; color: #0e7490; }
  .bar { background: #e2e8f0; height: 2.5mm; border-radius: 1mm; overflow: hidden; }
  .bar span { display: block; height: 100%; background: #0e7490; }
  .page-break { page-break-before: always; }
  .note { background: #f1f5f9; border-left: 2.5pt solid #64748b; padding: 3mm; font-size: 9pt; color: #334155; }
`

export function buildReportHtml(detail: ScanDetail, options: ReportOptions): string {
  const identity = detail.identity
  const scores = detail.scores
  const scoreText = detail.score === null ? 'Non calculable' : `${detail.score}/100`

  const cover = `<div class="cover">
    <h1>Internet<span class="accent">DNA</span></h1>
    <p>Carte d’identité numérique — rapport d’analyse</p>
    <div class="domain">${escapeHtml(detail.domain)}</div>
    <div class="score">${escapeHtml(scoreText)}</div>
    <div class="meta">Analyse du ${formatDate(detail.startedAt)} · ${detail.sources.length} source(s) · Rapport généré le ${formatDate(options.generatedAt)}<br/>
    Document défensif fondé sur des informations publiques. Aucune intrusion n’a été réalisée.</div>
  </div>`

  const scoreRows = (scores?.dimensions ?? []).map((dimension) => [
    dimension.key,
    dimension.value === null ? 'indéterminé' : `${dimension.value}/100`,
    dimension.explanation
  ])

  const summary = section(
    3,
    'Résumé de l’analyse',
    `<div class="kpi">
      <div><b>${detail.technologies.length}</b>technologies</div>
      <div><b>${detail.dns.length}</b>enregistrements DNS</div>
      <div><b>${detail.certificates.length}</b>certificat(s)</div>
      <div><b>${detail.services.length}</b>services tiers</div>
      <div><b>${detail.findings.length}</b>constats</div>
    </div>
    ${scores ? `<p><strong>InternetDNA Score : ${scores.overall ?? '—'}/100</strong> (${escapeHtml(scores.band)}) — couverture des sources ${scores.coverage} %.</p><p class="muted">${escapeHtml(scores.explanation)}</p>` : '<p class="muted">Score non calculable : données insuffisantes.</p>'}
    ${table(['Dimension', 'Valeur', 'Explication'], scoreRows)}
    <p class="note">Le score mesure la visibilité et la complétude des informations observables, pas la sécurité absolue du site.</p>`
  )

  const identityBody = `<table><tbody>
    <tr><th>Domaine analysé</th><td>${escapeHtml(detail.domain)}</td><th>Domaine racine</th><td>${escapeHtml(identity?.rootDomain ?? detail.rootDomain)}</td></tr>
    <tr><th>Registrar</th><td>${escapeHtml(identity?.registration?.registrar ?? '—')}</td><th>Création</th><td>${formatDay(identity?.registration?.createdAt ?? null)}</td></tr>
    <tr><th>Expiration</th><td>${formatDay(identity?.registration?.expiresAt ?? null)}</td><th>DNSSEC</th><td>${identity?.registration?.dnssec === null || identity?.registration?.dnssec === undefined ? '—' : identity.registration.dnssec ? 'signé' : 'non signé'}</td></tr>
    <tr><th>Adresses IPv4</th><td>${escapeHtml((identity?.ipv4 ?? []).join(', ') || '—')}</td><th>Adresses IPv6</th><td>${escapeHtml((identity?.ipv6 ?? []).join(', ') || '—')}</td></tr>
    <tr><th>ASN</th><td>${escapeHtml((identity?.asns ?? []).map((entry) => `AS${entry.asn}${entry.name ? ` ${entry.name}` : ''}`).join(', ') || '—')}</td><th>Pays du réseau</th><td>${escapeHtml(identity?.country ?? '—')}</td></tr>
    <tr><th>Serveurs de noms</th><td colspan="3">${escapeHtml((identity?.nameservers ?? []).map((entry) => entry.host).join(', ') || '—')}</td></tr>
  </tbody></table>
  <h3>Sous-domaines observés</h3>
  ${table(['Nom', 'Source', 'Résolu', 'Première observation'], (identity?.subdomains ?? []).slice(0, 40).map((entry) => [entry.name, entry.source, entry.resolved ? 'oui' : 'inconnu', formatDay(entry.firstSeenAt)]))}`

  const technologies = section(
    4,
    'Technologies',
    table(
      ['Nom', 'Catégorie', 'Version', 'Confiance', 'Méthode'],
      detail.technologies.map((technology) => [
        technology.name,
        technology.category,
        technology.version ?? '—',
        technology.confidence,
        technology.method
      ])
    ) +
      (options.includeEvidence
        ? `<h3>Preuves de détection</h3><ul class="evidence">${detail.technologies
            .flatMap((technology) => technology.evidence)
            .slice(0, 60)
            .map((entry) => `<li><code>${escapeHtml(entry.source)}</code> ${escapeHtml(entry.detail)}</li>`)
            .join('')}</ul>`
        : '')
  )

  const infrastructure = section(
    5,
    'Infrastructure et hébergement',
    table(
      ['Adresse', 'ASN', 'Organisation', 'Hébergeur', 'Rôle', 'Pays', 'Préfixe', 'DNS inverse', 'Confiance'],
      detail.infrastructure.map((node) => [
        node.ip,
        node.asn ? `AS${node.asn}${node.asnName ? ` ${node.asnName}` : ''}` : '—',
        node.org ?? '—',
        node.provider ?? '—',
        node.role,
        node.country ?? '—',
        node.prefix ?? '—',
        node.reverseDns ?? '—',
        node.confidence
      ])
    ) +
      '<p class="note">Les rôles sont estimés à partir des données publiques d’ASN. La localisation exacte d’un serveur ne peut pas être déduite d’une adresse IP.</p>'
  )

  const dns = section(
    6,
    'DNS',
    table(
      ['Type', 'Nom', 'Valeur', 'TTL', 'Priorité', 'Source'],
      detail.dns.map((record) => [
        record.type,
        record.name,
        record.value,
        record.ttl ?? '—',
        record.priority ?? '—',
        record.source
      ])
    ) +
      `<p class="note">DKIM n’est pas recherché : les sélecteurs ne sont pas publics. SPF et DMARC sont évalués à partir des enregistrements TXT réellement publiés.</p>`
  )

  const certificateBlocks = detail.certificates
    .map(
      (certificate) => `<h3>${escapeHtml(certificate.host)}:${certificate.port}</h3>
      <table><tbody>
        <tr><th>État</th><td>${escapeHtml(certificate.state)}</td><th>Autorité</th><td>${escapeHtml(certificate.issuer ?? '—')}</td></tr>
        <tr><th>Sujet</th><td>${escapeHtml(certificate.subject ?? '—')}</td><th>Numéro de série</th><td>${escapeHtml(certificate.serialNumber ?? '—')}</td></tr>
        <tr><th>Validité</th><td>${formatDate(certificate.validFrom)} → ${formatDate(certificate.validTo)}</td><th>Jours restants</th><td>${certificate.daysRemaining ?? '—'}</td></tr>
        <tr><th>Clé</th><td>${escapeHtml(certificate.keyType ?? '—')} ${certificate.keyBits ?? ''}</td><th>Signature</th><td>${escapeHtml(certificate.signatureAlgorithm ?? '—')}</td></tr>
        <tr><th>Protocole</th><td>${escapeHtml(certificate.protocol ?? '—')}</td><th>Chiffrement</th><td>${escapeHtml(certificate.cipher ?? '—')}</td></tr>
        <tr><th>Noms alternatifs</th><td colspan="3">${escapeHtml(certificate.altNames.join(', ') || '—')}</td></tr>
        <tr><th>Empreinte SHA-256</th><td colspan="3">${escapeHtml(certificate.fingerprintSha256 ?? '—')}</td></tr>
      </tbody></table>
      ${certificate.errors.length > 0 ? `<p class="muted">Observations : ${escapeHtml(certificate.errors.join(' ; '))}</p>` : ''}
      <h3>Chaîne de certification</h3>
      ${table(['Sujet', 'Émetteur', 'Du', 'Au'], certificate.chain.map((link) => [link.subject, link.issuer, formatDay(link.validFrom), formatDay(link.validTo)]))}`
    )
    .join('')

  const tls = section(
    7,
    'SSL / TLS',
    certificateBlocks || '<p class="muted">Aucun certificat n’a pu être récupéré.</p>'
  )

  const services = section(
    8,
    'Services externes',
    table(
      ['Service', 'Domaine', 'Catégorie', 'Méthode', 'Confiance', 'Ressource'],
      detail.services.map((service) => [
        service.name,
        service.domain,
        service.category,
        service.method,
        service.confidence,
        service.resource
      ])
    ) +
      '<p class="note">Une référence chargée par la page n’est pas une connexion réseau confirmée vers le service.</p>'
  )

  const graphSection = section(
    9,
    'Carte des relations',
    `${graphSvg(detail)}
    <p class="muted">${detail.graph.nodes.length} nœuds, ${detail.graph.edges.length} relations. Seules les relations adossées à une donnée collectée sont représentées.</p>`
  )

  const anomalies = section(
    10,
    'Anomalies et constats',
    detail.findings.length > 0
      ? detail.findings.map((finding) => findingBlock(finding, options.includeEvidence)).join('')
      : '<p class="muted">Aucun constat n’a été établi pour cette analyse.</p>' +
        '<p class="note">L’absence de constat ne garantit pas l’absence de problème : seules les règles implémentées et les données disponibles sont évaluées.</p>'
  )

  const recommendations = [...new Set(detail.findings.map((finding) => finding.recommendation))]
  const recommendationsSection = section(
    11,
    'Recommandations',
    recommendations.length > 0
      ? `<ol>${recommendations.map((recommendation) => `<li>${escapeHtml(recommendation)}</li>`).join('')}</ol>`
      : '<p class="muted">Aucune recommandation issue des règles actuelles.</p>'
  )

  const sources = section(
    12,
    'Sources et dates de collecte',
    table(
      ['Source', 'État', 'Récupéré le', 'Durée', 'URL', 'Erreur'],
      detail.sources.map((source) => [
        source.label,
        source.state,
        formatDate(source.fetchedAt),
        `${source.durationMs} ms`,
        source.url ?? '—',
        source.error ?? '—'
      ])
    ) +
      `<p class="note">Analyse réalisée le ${formatDate(detail.startedAt)} (${detail.durationMs} ms). Les données évoluent : un rapport décrit un instant précis et ne doit pas être considéré comme définitif.</p>`
  )

  const identitySection = section(2, 'Identité du domaine', identityBody)

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8" /><title>InternetDNA — ${escapeHtml(detail.domain)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
<style>${STYLE}</style></head>
<body>
${cover}
<div class="page-break"></div>
${identitySection}
${summary}
${technologies}
${infrastructure}
${dns}
${tls}
${services}
${graphSection}
${anomalies}
${recommendationsSection}
${sources}
</body></html>`
}

export { formatDate }

const CHANGE_LABEL: Record<string, string> = {
  ip: 'Adresses IP',
  dns: 'DNS',
  certificate: 'Certificat',
  technology: 'Technologies',
  service: 'Services externes',
  header: 'En-têtes HTTP',
  infrastructure: 'Infrastructure'
}

const CHANGE_KIND: Record<string, string> = {
  added: 'Ajouté',
  removed: 'Retiré',
  changed: 'Modifié'
}

export function buildComparisonHtml(
  current: ScanDetail,
  previous: ScanDetail,
  changes: ChangeSummary,
  options: { generatedAt: number }
): string {
  const cover = `<div class="cover">
    <h1>Internet<span class="accent">DNA</span></h1>
    <p>Rapport comparatif de deux analyses</p>
    <div class="domain">${escapeHtml(current.domain)}</div>
    <div class="meta">Analyse précédente : ${formatDate(changes.previousAt)} · analyse courante : ${formatDate(changes.currentAt)}<br/>
    Rapport généré le ${formatDate(options.generatedAt)}. Comparaison d’observations publiques, sans conclusion de compromission.</div>
  </div>`

  const compared = section(
    1,
    'Analyses comparées',
    table(
      ['Élément', 'Analyse précédente', 'Analyse courante'],
      [
        ['Date', formatDate(previous.startedAt), formatDate(current.startedAt)],
        ['URL', previous.requestedUrl, current.requestedUrl],
        ['Statut', previous.status, current.status],
        ['InternetDNA Score', previous.score === null ? 'non calculable' : `${previous.score}/100`, current.score === null ? 'non calculable' : `${current.score}/100`],
        ['Technologies', String(previous.technologies.length), String(current.technologies.length)],
        ['Enregistrements DNS', String(previous.dns.length), String(current.dns.length)],
        ['Certificats', String(previous.certificates.length), String(current.certificates.length)],
        ['Services externes', String(previous.services.length), String(current.services.length)],
        ['Constats', String(previous.findings.length), String(current.findings.length)]
      ]
    )
  )

  const totals = section(
    2,
    'Synthèse des changements',
    `<div class="kpi">
      <div><b>${changes.totals.added}</b>ajouts</div>
      <div><b>${changes.totals.removed}</b>retraits</div>
      <div><b>${changes.totals.changed}</b>modifications</div>
    </div>
    <p class="note">Un changement d’adresse, de certificat ou de fournisseur est une observation factuelle. Il ne prouve ni incident ni compromission.</p>`
  )

  const grouped = new Map<string, string[]>()
  for (const entry of changes.entries) {
    const label = `${escapeHtml(entry.label)} — <strong>${CHANGE_KIND[entry.kind]}</strong>`
    const before = entry.before === null ? '—' : escapeHtml(entry.before)
    const after = entry.after === null ? '—' : escapeHtml(entry.after)
    const row = `<tr><td>${label}</td><td><code>${escapeHtml(entry.key)}</code></td><td>${before}</td><td>${after}</td></tr>`
    const list = grouped.get(entry.section) ?? []
    list.push(row)
    grouped.set(entry.section, list)
  }

  const detailBody = grouped.size === 0
    ? '<p class="muted">Aucun changement détecté entre les deux analyses.</p>'
    : [...grouped.entries()]
        .map(
          ([key, rows]) => `<h3>${escapeHtml(CHANGE_LABEL[key] ?? key)}</h3>
          <table><thead><tr><th>Observation</th><th>Clé</th><th>Avant</th><th>Après</th></tr></thead><tbody>${rows.join('')}</tbody></table>`
        )
        .join('')

  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8" /><title>InternetDNA — comparaison ${escapeHtml(current.domain)}</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;" />
<style>${STYLE}</style></head>
<body>
${cover}
<div class="page-break"></div>
${compared}
${totals}
${section(3, 'Détail des changements', detailBody)}
${section(4, 'Limites', '<p class="limit">Cette comparaison porte uniquement sur les sources disponibles lors des deux analyses. Une source indisponible peut faire apparaître un faux changement. Vérifiez l’onglet Sources de chaque analyse avant toute conclusion.</p>')}
</body></html>`
}

