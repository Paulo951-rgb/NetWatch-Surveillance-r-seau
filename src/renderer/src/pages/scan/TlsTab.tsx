import type { ReactNode } from 'react'
import type { ScanDetail, TlsState } from '@shared/types'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, CopyButton, EmptyState, InfoRow, Note, ProgressBar } from '../../components/ui'
import { IconCertificate } from '../../components/Icons'
import { formatDateTime } from '../../lib/format'

const STATE_TONE: Record<TlsState, 'ok' | 'warn' | 'danger' | 'neutral'> = {
  valid: 'ok',
  expiring: 'warn',
  expired: 'danger',
  untrusted: 'danger',
  error: 'danger',
  unknown: 'neutral'
}

export default function TlsTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  if (scan.certificates.length === 0) {
    return <EmptyState icon={<IconCertificate size={26} />} title={t('tls.noneTitle')} description={t('tls.noneDesc')} />
  }

  return (
    <div className="stack-lg">
      {scan.certificates.map((certificate) => {
        const validity = certificate.validFrom && certificate.validTo
          ? Math.max(0, Math.min(100, ((Date.now() - certificate.validFrom) / (certificate.validTo - certificate.validFrom)) * 100))
          : 0
        return (
          <div className="stack-lg" key={`${certificate.host}:${certificate.port}`}>
            <Card>
              <CardHead
                title={`${certificate.host}:${certificate.port}`}
                subtitle={t('tls.subtitle')}
                actions={
                  <>
                    <Badge tone={STATE_TONE[certificate.state]}>{t(`tls.state.${certificate.state}`)}</Badge>
                    {certificate.daysRemaining !== null ? <Badge tone={certificate.daysRemaining <= 30 ? 'warn' : 'neutral'}>{t('tls.days', { count: certificate.daysRemaining })}</Badge> : null}
                  </>
                }
              />
              <div className="info-grid">
                <InfoRow label={t('tls.issuer')} value={certificate.issuer ?? '—'} />
                <InfoRow label={t('tls.subject')} value={<span className="mono small break">{certificate.subject ?? '—'}</span>} />
                <InfoRow label={t('identity.created')} value={formatDateTime(certificate.validFrom)} />
                <InfoRow label={t('identity.expires')} value={formatDateTime(certificate.validTo)} />
                <InfoRow label={t('tls.key')} value={`${certificate.keyType ?? '—'} ${certificate.keyBits ?? ''}`} />
                <InfoRow label={t('tls.signature')} value={certificate.signatureAlgorithm ?? '—'} />
                <InfoRow label={t('tls.protocol')} value={certificate.protocol ?? '—'} />
                <InfoRow label={t('tls.cipher')} value={<span className="mono small break">{certificate.cipher ?? '—'}</span>} />
              </div>
              <div className="validity">
                <div className="row space-between tiny muted">
                  <span>{formatDateTime(certificate.validFrom)}</span>
                  <span>{formatDateTime(certificate.validTo)}</span>
                </div>
                <ProgressBar value={validity} thin />
              </div>
              <div className="row gap-sm center" style={{ marginTop: 10 }}>
                <span className="tiny muted">{t('tls.fingerprint')}</span>
                <code className="mono tiny break">{certificate.fingerprintSha256 ?? '—'}</code>
                {certificate.fingerprintSha256 ? <CopyButton value={certificate.fingerprintSha256} label={t('common.copy')} /> : null}
              </div>
              {certificate.altNames.length > 0 ? (
                <div className="altnames">
                  <div className="tiny muted uppercase">{t('tls.altNames')}</div>
                  <div className="row gap-xs wrap">
                    {certificate.altNames.map((name) => (
                      <code key={name} className="cookie-chip">{name}</code>
                    ))}
                  </div>
                </div>
              ) : null}
              {certificate.errors.length > 0 ? (
                <div className="alert warn" style={{ marginTop: 12 }}>
                  <IconCertificate size={16} />
                  <div>
                    <strong>{t('tls.errors')}</strong>
                    <ul className="evidence-list">
                      {certificate.errors.map((error) => (
                        <li key={error}>{error}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}
            </Card>

            <Card>
              <CardHead title={t('tls.chain')} subtitle={`${certificate.chain.length}`} />
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>{t('tls.subject')}</th>
                      <th>{t('tls.issuer')}</th>
                      <th>{t('identity.created')}</th>
                      <th>{t('identity.expires')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certificate.chain.map((link, index) => (
                      <tr key={`${link.fingerprintSha256 ?? index}`}>
                        <td className="small break">{link.subject || '—'}</td>
                        <td className="small break">{link.issuer || '—'}</td>
                        <td className="tiny">{formatDateTime(link.validFrom)}</td>
                        <td className="tiny">{formatDateTime(link.validTo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Note>{t('tls.limits')}</Note>
            </Card>
          </div>
        )
      })}
    </div>
  )
}
