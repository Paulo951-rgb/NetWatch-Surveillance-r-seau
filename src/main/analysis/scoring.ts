/**
 * INTERNETDNA SCORE — visibilité et complétude des informations observables.
 * Ce score ne mesure pas la sécurité absolue du site : chaque dimension est
 * calculée à partir de critères observés, et une dimension sans donnée reste
 * explicitement indéterminée plutôt que complétée arbitrairement.
 */

import type {
  CertificateInfo,
  DnsRecord,
  DomainIdentity,
  ExternalService,
  HttpSummary,
  InfrastructureNode,
  ScoreCriterion,
  ScoreDimension,
  ScoreKey,
  ScoreReport,
  SourceReport,
  Technology
} from '@shared/types'
import { findTxtByPrefix, parseDmarcPolicy } from '../services/net/dns'

export interface ScoreInput {
  identity: DomainIdentity | null
  dns: DnsRecord[]
  certificate: CertificateInfo | null
  http: HttpSummary | null
  httpsEnforced: boolean | null
  technologies: Technology[]
  services: ExternalService[]
  infrastructure: InfrastructureNode[]
  sources: SourceReport[]
  dmarcRecords: DnsRecord[]
  now: number
}

const WEIGHTS: Record<ScoreKey, number> = {
  infrastructure: 0.2,
  configuration: 0.25,
  technology: 0.15,
  certificate: 0.25,
  completeness: 0.15
}

const LABEL: Record<ScoreKey, string> = {
  infrastructure: 'Visibilité de l’infrastructure',
  configuration: 'Qualité des configurations publiques',
  technology: 'Visibilité technologique',
  certificate: 'Qualité des certificats',
  completeness: 'Complétude des données'
}

function criterion(
  id: string,
  label: string,
  met: boolean | null,
  detail: string | null
): ScoreCriterion {
  return { id, label, met, detail }
}

function dimension(key: ScoreKey, criteria: ScoreCriterion[], explanation: string): ScoreDimension {
  const applicable = criteria.filter((entry) => entry.met !== null)
  const met = applicable.filter((entry) => entry.met === true).length
  const value = applicable.length === 0 ? null : Math.round((met / applicable.length) * 100)
  return {
    key,
    value,
    weight: WEIGHTS[key],
    criteria,
    explanation:
      applicable.length === 0
        ? 'Aucun critère évaluable : les sources nécessaires n’ont pas répondu.'
        : `${met}/${applicable.length} critères satisfaits. ${explanation}`
  }
}

function header(http: HttpSummary | null, name: string): string | null {
  return http?.headers.find((entry) => entry.name.toLowerCase() === name)?.value ?? null
}

export function computeScore(input: ScoreInput): ScoreReport {
  const hasDns = input.dns.length > 0
  const cert = input.certificate
  const http = input.http

  const infrastructure = dimension(
    'infrastructure',
    [
      criterion('resolves', 'Résolution A/AAAA disponible', hasDns ? (input.identity?.ipv4.length ?? 0) + (input.identity?.ipv6.length ?? 0) > 0 : null, input.identity ? `${input.identity.ipv4.length} IPv4, ${input.identity.ipv6.length} IPv6` : null),
      criterion('asn', 'Système autonome identifié', input.infrastructure.length === 0 ? null : input.infrastructure.some((node) => node.asn !== null), input.infrastructure.map((node) => (node.asn ? `AS${node.asn}` : 'ASN inconnu')).join(', ') || null),
      criterion('org', 'Organisation réseau identifiée', input.infrastructure.length === 0 ? null : input.infrastructure.some((node) => Boolean(node.org || node.asnName)), input.infrastructure[0]?.org ?? null),
      criterion('country', 'Pays du réseau identifié', input.infrastructure.length === 0 ? null : input.infrastructure.some((node) => Boolean(node.country)), input.infrastructure[0]?.country ?? null),
      criterion('provider', 'Hébergeur ou CDN nommé', input.infrastructure.length === 0 ? null : input.infrastructure.some((node) => Boolean(node.provider)), input.infrastructure.find((node) => node.provider)?.provider ?? null),
      criterion('nameservers', 'Serveurs de noms publiés', hasDns ? (input.identity?.nameservers.length ?? 0) > 0 : null, `${input.identity?.nameservers.length ?? 0} NS`)
    ],
    'La visibilité de l’infrastructure reflète la quantité d’informations publiques identifiables, pas la robustesse de l’hébergement.'
  )

  const dmarc = findTxtByPrefix(input.dmarcRecords, 'v=DMARC1')
  const spf = findTxtByPrefix(input.dns, 'v=spf1')
  const configuration = dimension(
    'configuration',
    [
      criterion('https', 'HTTPS utilisé pour la page', http ? http.scheme === 'https' : null, http?.scheme ?? null),
      criterion('https-enforced', 'HTTP redirigé vers HTTPS', input.httpsEnforced, input.httpsEnforced === null ? null : input.httpsEnforced ? 'redirection observée' : 'aucune redirection'),
      criterion('hsts', 'HSTS activé', http ? Boolean(header(http, 'strict-transport-security')) : null, header(http, 'strict-transport-security')),
      criterion('csp', 'CSP définie', http ? Boolean(header(http, 'content-security-policy')) : null, header(http, 'content-security-policy')?.slice(0, 120) ?? null),
      criterion('nosniff', 'X-Content-Type-Options défini', http ? Boolean(header(http, 'x-content-type-options')) : null, header(http, 'x-content-type-options')),
      criterion('frame', 'Inclusion en cadre restreinte', http ? Boolean(header(http, 'x-frame-options')) || Boolean(header(http, 'content-security-policy')?.toLowerCase().includes('frame-ancestors')) : null, header(http, 'x-frame-options')),
      criterion('spf', 'SPF publié', hasDns ? Boolean(spf) : null, spf?.slice(0, 120) ?? null),
      criterion('dmarc', 'DMARC publié', hasDns ? Boolean(dmarc) : null, dmarc ? `p=${parseDmarcPolicy(dmarc) ?? '?'}` : null),
      criterion('caa', 'CAA publié', hasDns ? input.dns.some((record) => record.type === 'CAA') : null, null),
      criterion('dnssec', 'DNSSEC signé', input.identity?.registration?.dnssec ?? null, null)
    ],
    'Ces critères sont des bonnes pratiques observables ; leur absence n’implique pas une faille exploitable.'
  )

  const technology = dimension(
    'technology',
    [
      criterion('html', 'Document HTML accessible', http ? http.status !== null && http.status < 400 : null, http?.status ? `HTTP ${http.status}` : null),
      criterion('server', 'Serveur web identifié', http ? input.technologies.some((tech) => tech.category === 'web-server' || tech.category === 'framework-backend') : null, input.technologies.find((tech) => tech.category === 'web-server')?.name ?? null),
      criterion('frontend', 'Framework frontend identifié', http ? input.technologies.some((tech) => tech.category === 'framework-frontend') : null, input.technologies.find((tech) => tech.category === 'framework-frontend')?.name ?? null),
      criterion('cms', 'CMS identifié', http ? input.technologies.some((tech) => tech.category === 'cms') : null, input.technologies.find((tech) => tech.category === 'cms')?.name ?? null),
      criterion('volume', 'Au moins trois technologies identifiées', http ? input.technologies.length >= 3 : null, `${input.technologies.length} technologies`),
      criterion('edge', 'CDN ou protection identifié', input.infrastructure.length === 0 ? null : input.infrastructure.some((node) => node.providerKind === 'cdn'), input.infrastructure.find((node) => node.providerKind === 'cdn')?.provider ?? null),
      criterion('services', 'Services tiers recensés', http ? input.services.length > 0 : null, `${input.services.length} services`)
    ],
    'La visibilité technologique dépend de ce que le site expose publiquement.'
  )

  const certificate = dimension(
    'certificate',
    [
      criterion('present', 'Certificat présenté', cert ? true : null, cert ? `${cert.protocol ?? '?'} · ${cert.issuer ?? '?'}` : null),
      criterion('validity', 'Certificat non expiré', cert?.validTo ? cert.validTo > input.now : null, cert?.validTo ? `expire le ${new Date(cert.validTo).toISOString().slice(0, 10)}` : null),
      criterion('renewal', 'Plus de 30 jours de validité', cert?.daysRemaining !== null && cert?.daysRemaining !== undefined ? cert.daysRemaining > 30 : null, cert?.daysRemaining !== null && cert?.daysRemaining !== undefined ? `${cert.daysRemaining} jours` : null),
      criterion('trust', 'Chaîne de confiance validée', cert ? cert.state !== 'untrusted' && !cert.selfSigned : null, cert?.errors[0] ?? null),
      criterion('hostname', 'Nom d’hôte couvert', cert ? !cert.errors.some((error) => error.startsWith('Nom d’hôte')) : null, null),
      criterion('protocol', 'TLS 1.2 ou supérieur', cert?.protocol ? !/TLSv1(?:\.1)?$/i.test(cert.protocol) : null, cert?.protocol ?? null),
      criterion('key', 'Clé d’au moins 2048 bits (RSA)', cert?.keyBits !== null && cert?.keyBits !== undefined ? cert.keyBits >= 2048 || !/rsa/i.test(cert.keyType ?? '') : null, cert?.keyBits !== null && cert?.keyBits !== undefined ? `${cert.keyType ?? '?'} ${cert.keyBits} bits` : null)
    ],
    'La qualité du certificat est vérifiable directement ; elle ne préjuge pas de la sécurité applicative.'
  )

  const reports = input.sources.filter((report) => report.state !== 'disabled')
  const okSources = reports.filter((report) => report.state === 'ok').length
  const coverage = reports.length === 0 ? 0 : Math.round((okSources / reports.length) * 100)
  const completeness = dimension(
    'completeness',
    [
      criterion('dns', 'DNS interrogé avec succès', input.sources.some((report) => report.id.startsWith('doh-') && report.state === 'ok') ? true : input.sources.some((report) => report.id.startsWith('doh-')) ? false : null, null),
      criterion('rdap', 'Enregistrement RDAP récupéré', input.identity?.registration ? true : input.sources.some((report) => report.id === 'rdap-domain') ? false : null, input.identity?.registration?.registrar ?? null),
      criterion('tls', 'Analyse TLS réussie', cert ? true : input.sources.some((report) => report.id === 'tls') ? false : null, null),
      criterion('http', 'Analyse HTTP réussie', http?.status !== null && http?.status !== undefined ? true : input.sources.some((report) => report.id === 'http') ? false : null, http?.status ? `HTTP ${http.status}` : null),
      criterion('asn', 'ASN résolu pour toutes les adresses', input.infrastructure.length === 0 ? null : input.infrastructure.every((node) => node.asn !== null), `${input.infrastructure.filter((node) => node.asn !== null).length}/${input.infrastructure.length}`),
      criterion('ct', 'Journal CT consulté', input.sources.some((report) => report.id === 'crt-sh' && report.state === 'ok') ? true : input.sources.some((report) => report.id === 'crt-sh') ? false : null, null)
    ],
    `Couverture des sources : ${coverage} % (${okSources}/${reports.length} connecteurs disponibles).`
  )

  const dimensions = [infrastructure, configuration, technology, certificate, completeness]
  const scored = dimensions.filter((entry) => entry.value !== null)
  const weightSum = scored.reduce((sum, entry) => sum + entry.weight, 0)
  const overall =
    scored.length < 2 || weightSum === 0
      ? null
      : Math.round(scored.reduce((sum, entry) => sum + (entry.value ?? 0) * entry.weight, 0) / weightSum)
  const band: ScoreReport['band'] =
    overall === null ? 'unknown' : overall >= 85 ? 'excellent' : overall >= 65 ? 'good' : overall >= 40 ? 'fair' : 'poor'

  return {
    overall,
    band,
    dimensions,
    coverage,
    explanation:
      overall === null
        ? 'Score non calculable : trop peu de sources ont fourni des données exploitables.'
        : `InternetDNA Score ${overall}/100 — indice de visibilité et de complétude (${LABEL.infrastructure.toLowerCase()}, configurations publiques, technologies, certificats, couverture des sources). Il ne mesure pas la sécurité absolue du site.`,
    computedAt: input.now
  }
}
