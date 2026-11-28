import type {
  CertificateInfo,
  ChangeEntry,
  ChangeSummary,
  DnsRecord,
  ExternalService,
  HttpSummary,
  InfrastructureNode,
  ScanDetail,
  Technology
} from '@shared/types'

function keyOf(entry: { type: string; name: string; value: string }): string {
  return `${entry.type}|${entry.name}|${entry.value}`
}

interface SectionInput {
  section: ChangeEntry['section']
  items: Map<string, string>
}

function mapOfDns(records: DnsRecord[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const record of records) {
    map.set(
      keyOf(record),
      `${record.type} ${record.name} → ${record.value}${
        record.priority !== null ? ` (priorité ${record.priority})` : ''
      }`
    )
  }
  return map
}

function mapOfTechnologies(records: Technology[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const record of records) {
    map.set(record.signatureId, `${record.name}${record.version ? ` ${record.version}` : ''}`)
  }
  return map
}

function mapOfServices(records: ExternalService[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const record of records) map.set(record.domain, record.name)
  return map
}

function mapOfCertificates(records: CertificateInfo[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const record of records) {
    const key = `${record.host}:${record.port}`
    const validTo = record.validTo ? new Date(record.validTo).toISOString().slice(0, 10) : 'inconnue'
    map.set(
      key,
      `${record.issuer ?? 'émetteur inconnu'} · expire le ${validTo} · ${
        record.fingerprintSha256?.slice(0, 16) ?? 'empreinte inconnue'
      }`
    )
  }
  return map
}

function mapOfInfrastructure(records: InfrastructureNode[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const record of records) {
    map.set(
      record.ip,
      `AS${record.asn ?? '?'} ${record.provider ?? record.org ?? 'organisation inconnue'} (${
        record.country ?? 'pays inconnu'
      })`
    )
  }
  return map
}

const HEADER_KEYS = [
  'server',
  'strict-transport-security',
  'content-security-policy',
  'x-frame-options',
  'x-content-type-options',
  'referrer-policy',
  'permissions-policy'
]

function mapOfHeaders(http: HttpSummary | null): Map<string, string> {
  const map = new Map<string, string>()
  if (!http) return map
  for (const header of http.headers) {
    const name = header.name.toLowerCase()
    if (HEADER_KEYS.includes(name)) map.set(name, `${name}: ${header.value.slice(0, 200)}`)
  }
  return map
}

function mapOfIps(detail: ScanDetail): Map<string, string> {
  const map = new Map<string, string>()
  for (const ip of detail.identity?.ipv4 ?? []) map.set(`v4:${ip}`, ip)
  for (const ip of detail.identity?.ipv6 ?? []) map.set(`v6:${ip}`, ip)
  return map
}

export function compareScans(current: ScanDetail, previous: ScanDetail): ChangeSummary {
  const sections: SectionInput[] = [
    { section: 'ip', items: mapOfIps(current) },
    { section: 'dns', items: mapOfDns(current.dns) },
    { section: 'certificate', items: mapOfCertificates(current.certificates) },
    { section: 'technology', items: mapOfTechnologies(current.technologies) },
    { section: 'service', items: mapOfServices(current.services) },
    { section: 'header', items: mapOfHeaders(current.http) },
    { section: 'infrastructure', items: mapOfInfrastructure(current.infrastructure) }
  ]
  const previousSections: SectionInput[] = [
    { section: 'ip', items: mapOfIps(previous) },
    { section: 'dns', items: mapOfDns(previous.dns) },
    { section: 'certificate', items: mapOfCertificates(previous.certificates) },
    { section: 'technology', items: mapOfTechnologies(previous.technologies) },
    { section: 'service', items: mapOfServices(previous.services) },
    { section: 'header', items: mapOfHeaders(previous.http) },
    { section: 'infrastructure', items: mapOfInfrastructure(previous.infrastructure) }
  ]

  const entries: ChangeEntry[] = []
  for (const [index, section] of sections.entries()) {
    const before = previousSections[index].items
    const after = section.items
    for (const [key, value] of after) {
      if (!before.has(key)) {
        entries.push({ section: section.section, key, label: value, before: null, after: value, kind: 'added' })
        continue
      }
      const oldValue = before.get(key) ?? ''
      if (oldValue !== value) {
        entries.push({
          section: section.section,
          key,
          label: value,
          before: oldValue,
          after: value,
          kind: 'changed'
        })
      }
    }
    for (const [key, value] of before) {
      if (!after.has(key)) {
        entries.push({ section: section.section, key, label: value, before: value, after: null, kind: 'removed' })
      }
    }
  }

  const limited = entries.slice(0, 200)
  const totals = {
    added: limited.filter((entry) => entry.kind === 'added').length,
    removed: limited.filter((entry) => entry.kind === 'removed').length,
    changed: limited.filter((entry) => entry.kind === 'changed').length
  }
  return {
    previousScanId: previous.id,
    previousAt: previous.finishedAt ?? previous.startedAt,
    currentAt: current.finishedAt ?? current.startedAt,
    totals,
    entries: limited
  }
}
