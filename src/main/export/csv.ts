import type { ScanDetail } from '@shared/types'

function cell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (/[;"\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function line(values: unknown[]): string {
  return values.map(cell).join(';')
}

function date(value: number | null): string {
  return value === null ? '' : new Date(value).toISOString()
}

/** Export CSV multi-sections, compatible tableur (séparateur point-virgule). */
export function buildCsv(detail: ScanDetail, includeEvidence: boolean): string {
  const rows: string[] = []
  rows.push(line(['# InternetDNA — rapport d’analyse']))
  rows.push(line(['Domaine', detail.domain]))
  rows.push(line(['URL analysée', detail.requestedUrl]))
  rows.push(line(['Analyse', date(detail.startedAt)]))
  rows.push(line(['Score', detail.score ?? 'non calculable']))
  rows.push(line(['Statut', detail.status]))

  rows.push('', line(['# Identité du domaine']))
  rows.push(line(['Champ', 'Valeur']))
  rows.push(line(['Domaine racine', detail.identity?.rootDomain ?? detail.rootDomain]))
  rows.push(line(['Registrar', detail.identity?.registration?.registrar ?? '']))
  rows.push(line(['Création', date(detail.identity?.registration?.createdAt ?? null)]))
  rows.push(line(['Expiration', date(detail.identity?.registration?.expiresAt ?? null)]))
  rows.push(line(['DNSSEC', detail.identity?.registration?.dnssec === null || detail.identity?.registration?.dnssec === undefined ? '' : detail.identity.registration.dnssec ? 'oui' : 'non']))
  rows.push(line(['IPv4', (detail.identity?.ipv4 ?? []).join(', ')]))
  rows.push(line(['IPv6', (detail.identity?.ipv6 ?? []).join(', ')]))
  rows.push(line(['ASN', (detail.identity?.asns ?? []).map((entry) => `AS${entry.asn}${entry.name ? ` ${entry.name}` : ''}`).join(', ')]))
  rows.push(line(['Pays du réseau', detail.identity?.country ?? '']))

  rows.push('', line(['# Enregistrements DNS']))
  rows.push(line(['Type', 'Nom', 'Valeur', 'TTL', 'Priorité', 'Source', 'Remarque']))
  for (const record of detail.dns) {
    rows.push(line([record.type, record.name, record.value, record.ttl ?? '', record.priority ?? '', record.source, record.detail ?? '']))
  }

  rows.push('', line(['# Technologies']))
  rows.push(line(['Nom', 'Catégorie', 'Version', 'Confiance', 'Méthode', ...(includeEvidence ? ['Preuve'] : [])]))
  for (const technology of detail.technologies) {
    rows.push(line([
      technology.name,
      technology.category,
      technology.version ?? '',
      technology.confidence,
      technology.method,
      ...(includeEvidence ? [technology.evidence.map((entry) => entry.detail).join(' | ')] : [])
    ]))
  }

  rows.push('', line(['# Certificats']))
  rows.push(line(['Hôte', 'Port', 'État', 'Émetteur', 'Sujet', 'Début', 'Fin', 'Jours restants', 'Clé', 'TLS']))
  for (const certificate of detail.certificates) {
    rows.push(line([
      certificate.host,
      certificate.port,
      certificate.state,
      certificate.issuer ?? '',
      certificate.subject ?? '',
      date(certificate.validFrom),
      date(certificate.validTo),
      certificate.daysRemaining ?? '',
      `${certificate.keyType ?? ''} ${certificate.keyBits ?? ''}`.trim(),
      certificate.protocol ?? ''
    ]))
  }

  rows.push('', line(['# Infrastructure']))
  rows.push(line(['Adresse', 'ASN', 'Organisation', 'Hébergeur', 'Rôle', 'Pays', 'Préfixe', 'DNS inverse', 'Confiance']))
  for (const node of detail.infrastructure) {
    rows.push(line([
      node.ip,
      node.asn ? `AS${node.asn}` : '',
      node.org ?? node.asnName ?? '',
      node.provider ?? '',
      node.role,
      node.country ?? '',
      node.prefix ?? '',
      node.reverseDns ?? '',
      node.confidence
    ]))
  }

  rows.push('', line(['# Services externes']))
  rows.push(line(['Nom', 'Domaine', 'Catégorie', 'Méthode', 'Confiance', 'Ressource']))
  for (const service of detail.services) {
    rows.push(line([service.name, service.domain, service.category, service.method, service.confidence, service.resource]))
  }

  rows.push('', line(['# Constats']))
  rows.push(line(['Gravité', 'Règle', 'Titre', 'Description', 'Recommandation', 'Limites', ...(includeEvidence ? ['Preuve'] : [])]))
  for (const finding of detail.findings) {
    rows.push(line([
      finding.severity,
      finding.ruleId,
      finding.title,
      finding.description,
      finding.recommendation,
      finding.limitations,
      ...(includeEvidence ? [finding.evidence.map((entry) => entry.detail).join(' | ')] : [])
    ]))
  }

  if (detail.changes) {
    rows.push('', line(['# Changements depuis l’analyse précédente']))
    rows.push(line(['Section', 'Type', 'Avant', 'Après']))
    for (const change of detail.changes.entries) {
      rows.push(line([change.section, change.kind, change.before ?? '', change.after ?? '']))
    }
  }

  rows.push('', line(['# Sources']))
  rows.push(line(['Source', 'État', 'URL', 'Durée (ms)', 'Récupéré le', 'Erreur']))
  for (const source of detail.sources) {
    rows.push(line([source.label, source.state, source.url ?? '', source.durationMs, date(source.fetchedAt), source.error ?? '']))
  }

  return `${rows.join('\n')}\n`
}
