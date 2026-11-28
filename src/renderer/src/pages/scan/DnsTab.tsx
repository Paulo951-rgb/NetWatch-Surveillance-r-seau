import { useMemo, useState, type ReactNode } from 'react'
import type { DnsRecord, DnsRecordType, ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, EmptyState, Note } from '../../components/ui'
import { IconGlobe } from '../../components/Icons'

const TYPES: (DnsRecordType | 'all')[] = ['all', 'A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'CAA', 'SOA', 'DS', 'SRV']

function findTxt(records: DnsRecord[], prefix: string): string | null {
  return records.find((record) => record.type === 'TXT' && record.value.toUpperCase().startsWith(prefix.toUpperCase()))?.value ?? null
}

function dmarcPolicy(value: string | null): string | null {
  if (!value) return null
  return /(?:^|;)\s*p\s*=\s*([a-z]+)/i.exec(value)?.[1]?.toLowerCase() ?? null
}

export default function DnsTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  const [type, setType] = useState<DnsRecordType | 'all'>('all')
  const [search, setSearch] = useState('')

  const spf = findTxt(scan.dns, 'v=spf1')
  const dmarc = findTxt(scan.dns.filter((record) => record.name.toLowerCase() === `_dmarc.${scan.rootDomain}`), 'v=DMARC1')
  const caa = scan.dns.filter((record) => record.type === 'CAA')
  const dnssec = scan.identity?.registration?.dnssec ?? null

  const filtered = useMemo(() => {
    const value = search.trim().toLowerCase()
    return scan.dns.filter((record) => {
      if (type !== 'all' && record.type !== type) return false
      if (!value) return true
      return record.name.toLowerCase().includes(value) || record.value.toLowerCase().includes(value)
    })
  }, [scan.dns, type, search])

  if (scan.dns.length === 0) {
    return <EmptyState icon={<IconGlobe size={26} />} title={t('dns.noneTitle')} description={t('dns.noneDesc')} />
  }

  return (
    <div className="stack-lg">
      <Card>
        <CardHead title={t('dns.policies')} subtitle={t('dns.records', { count: scan.dns.length })} />
        <div className="policy-grid">
          <div className={`policy-card ${spf ? 'ok' : 'missing'}`}>
            <div className="policy-head">
              <strong>SPF</strong>
              {spf ? <Badge tone="ok">{t('dns.published')}</Badge> : <Badge tone="warn">{t('dns.notPublished')}</Badge>}
            </div>
            <code className="policy-value">{spf ?? '—'}</code>
          </div>
          <div className={`policy-card ${dmarc ? 'ok' : 'missing'}`}>
            <div className="policy-head">
              <strong>DMARC</strong>
              {dmarc ? <Badge tone="ok">{t('dns.published')}</Badge> : <Badge tone="warn">{t('dns.notPublished')}</Badge>}
            </div>
            <code className="policy-value">{dmarc ?? '—'}</code>
            {dmarcPolicy(dmarc) ? <span className="tiny muted">{t('dns.policy')} : p={dmarcPolicy(dmarc)}</span> : null}
          </div>
          <div className={`policy-card ${caa.length > 0 ? 'ok' : 'missing'}`}>
            <div className="policy-head">
              <strong>CAA</strong>
              {caa.length > 0 ? <Badge tone="ok">{t('dns.published')}</Badge> : <Badge tone="neutral">{t('dns.notPublished')}</Badge>}
            </div>
            <code className="policy-value">{caa.map((record) => record.value).join(' · ') || '—'}</code>
          </div>
          <div className={`policy-card ${dnssec === true ? 'ok' : dnssec === false ? 'missing' : 'unknown'}`}>
            <div className="policy-head">
              <strong>DNSSEC</strong>
              {dnssec === null ? <Badge tone="neutral">—</Badge> : dnssec ? <Badge tone="ok">{t('identity.signed')}</Badge> : <Badge tone="warn">{t('identity.unsigned')}</Badge>}
            </div>
            <span className="tiny muted">{t('dns.dnssecNote')}</span>
          </div>
          <div className="policy-card unknown">
            <div className="policy-head">
              <strong>DKIM</strong>
              <Badge tone="neutral">—</Badge>
            </div>
            <span className="tiny muted">{t('dns.dkimNote')}</span>
          </div>
        </div>
      </Card>

      <Card>
        <CardHead
          title={t('dns.title')}
          subtitle={t('dns.records', { count: filtered.length })}
          actions={
            <input
              className="input sm"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
            />
          }
        />
        <div className="row gap-xs wrap" style={{ marginBottom: 12 }}>
          {TYPES.map((entry) => (
            <button
              key={entry}
              className={`chip sm${type === entry ? ' active' : ''}`}
              onClick={() => setType(entry)}
            >
              {entry === 'all' ? t('dns.allTypes') : entry}
            </button>
          ))}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('dns.type')}</th>
                <th>{t('dns.name')}</th>
                <th>{t('dns.value')}</th>
                <th>{t('dns.ttl')}</th>
                <th>{t('dns.priority')}</th>
                <th>{t('common.source')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((record, index) => (
                <tr key={`${record.type}-${record.name}-${record.value}-${index}`}>
                  <td><Badge tone="info">{record.type}</Badge></td>
                  <td className="mono tiny break">{record.name}</td>
                  <td className="mono tiny break">
                    {record.value}
                    {record.detail ? <div className="tiny muted">{record.detail}</div> : null}
                  </td>
                  <td className="tiny">{record.ttl ?? '—'}</td>
                  <td className="tiny">{record.priority ?? '—'}</td>
                  <td className="tiny muted">{record.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 ? <p className="muted small">{t('common.noResults')}</p> : null}
        <Note>{t('dns.dkimNote')}</Note>
      </Card>
    </div>
  )
}
