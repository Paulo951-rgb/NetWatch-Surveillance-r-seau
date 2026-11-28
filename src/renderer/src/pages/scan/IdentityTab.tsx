import { useMemo, useState, type ReactNode } from 'react'
import type { ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, ConfidenceBadge, CopyButton, EmptyState, InfoRow, Note } from '../../components/ui'
import { IconGlobe, IconServer } from '../../components/Icons'
import { formatDate } from '../../lib/format'

export default function IdentityTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  const [filter, setFilter] = useState('')
  const identity = scan.identity

  const subdomains = useMemo(() => {
    const list = identity?.subdomains ?? []
    const value = filter.trim().toLowerCase()
    return value ? list.filter((entry) => entry.name.includes(value)) : list
  }, [identity, filter])

  if (!identity) {
    return <EmptyState icon={<IconGlobe size={26} />} title={t('common.empty')} description={t('identity.noRegistration')} />
  }

  const registration = identity.registration

  return (
    <div className="stack-lg">
      <div className="grid two-col">
        <Card>
          <CardHead title={t('identity.registration')} subtitle={registration?.sourceUrl ?? undefined} />
          {registration ? (
            <>
              <div className="info-grid">
                <InfoRow label={t('identity.registrar')} value={registration.registrar ?? '—'} />
                <InfoRow label={t('identity.created')} value={formatDate(registration.createdAt)} />
                <InfoRow label={t('identity.expires')} value={formatDate(registration.expiresAt)} />
                <InfoRow label={t('identity.updated')} value={formatDate(registration.updatedAt)} />
                <InfoRow label={t('identity.dnssec')} value={
                  registration.dnssec === null ? '—' : registration.dnssec ? <Badge tone="ok">{t('identity.signed')}</Badge> : <Badge tone="warn">{t('identity.unsigned')}</Badge>
                } />
                <InfoRow label={t('common.source')} value={registration.source} />
              </div>
              {registration.statuses.length > 0 ? (
                <div className="status-chips">
                  {registration.statuses.map((status) => (
                    <code key={status} className="cookie-chip">{status}</code>
                  ))}
                </div>
              ) : null}
            </>
          ) : (
            <p className="muted small">{t('identity.noRegistration')}</p>
          )}
          <Note>{t('dns.dnssecNote')}</Note>
        </Card>

        <Card>
          <CardHead title={t('identity.ipv4')} subtitle={`${identity.ipv4.length} IPv4 · ${identity.ipv6.length} IPv6`} />
          <div className="ip-list">
            {identity.ipv4.map((ip) => (
              <div key={ip} className="ip-row">
                <span className="mono">{ip}</span>
                <CopyButton value={ip} label={t('common.copy')} />
              </div>
            ))}
            {identity.ipv6.map((ip) => (
              <div key={ip} className="ip-row">
                <span className="mono small">{ip}</span>
                <CopyButton value={ip} label={t('common.copy')} />
              </div>
            ))}
            {identity.ipv4.length === 0 && identity.ipv6.length === 0 ? <p className="muted small">—</p> : null}
          </div>
          <div className="info-row">
            <span className="info-label">{t('identity.country')}</span>
            <span className="info-value">{identity.country ?? '—'}</span>
          </div>
          <div className="provider-chips">
            {(identity.hostingProviders ?? []).map((provider) => (
              <span key={provider.name} className="provider-chip">
                <IconServer size={13} />
                {provider.name}
                <ConfidenceBadge confidence={provider.confidence} />
              </span>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid two-col">
        <Card>
          <CardHead title={t('identity.nameservers')} subtitle={`${identity.nameservers.length}`} />
          {identity.nameservers.length === 0 ? (
            <p className="muted small">{t('identity.noNameservers')}</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>{t('dns.name')}</th>
                  <th>{t('identity.provider')}</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {identity.nameservers.map((server) => (
                  <tr key={server.host}>
                    <td className="mono small">{server.host}</td>
                    <td>{server.provider ?? '—'}</td>
                    <td className="mono tiny">{server.ips.join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <CardHead title={t('identity.dnsProviders')} />
          <div className="provider-list">
            {identity.dnsProviders.length === 0 ? (
              <p className="muted small">—</p>
            ) : (
              identity.dnsProviders.map((provider) => (
                <div key={provider.name} className="provider-line">
                  <strong>{provider.name}</strong>
                  <span className="tiny muted">{provider.evidence.map((entry) => entry.detail).join(', ')}</span>
                </div>
              ))
            )}
          </div>
          <div className="divider" />
          <CardHead title={t('identity.mxProviders')} />
          <div className="provider-list">
            {identity.mxProviders.length === 0 ? (
              <p className="muted small">{t('dns.notPublished')}</p>
            ) : (
              identity.mxProviders.map((provider) => (
                <div key={provider.name} className="provider-line">
                  <strong>{provider.name}</strong>
                  <span className="tiny muted">{provider.evidence.map((entry) => entry.detail).join(', ')}</span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <Card>
        <CardHead
          title={t('identity.subdomains')}
          subtitle={`${identity.subdomains.length}`}
          actions={
            <input
              className="input sm"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
            />
          }
        />
        <Note>{t('identity.subdomainHint')}</Note>
        {subdomains.length === 0 ? (
          <p className="muted small">{t('identity.noSubdomains')}</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t('dns.name')}</th>
                <th>{t('common.source')}</th>
                <th>{t('identity.resolved')}</th>
                <th>{t('identity.firstSeen')}</th>
              </tr>
            </thead>
            <tbody>
              {subdomains.slice(0, 250).map((entry) => (
                <tr key={entry.name}>
                  <td className="mono small">{entry.name}</td>
                  <td>{entry.source === 'crt-sh' ? t('identity.sourceCt') : t('identity.sourceObserved')}</td>
                  <td>{entry.resolved ? <Badge tone="ok">{t('identity.resolved')}</Badge> : <Badge tone="neutral">{t('identity.unresolved')}</Badge>}</td>
                  <td className="tiny muted">{formatDate(entry.firstSeenAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
