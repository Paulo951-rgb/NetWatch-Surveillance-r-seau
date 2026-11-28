import type { ReactNode } from 'react'
import type { ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, ConfidenceBadge, CopyButton, EmptyState, InfoRow, Note } from '../../components/ui'
import { IconServer } from '../../components/Icons'

export default function InfrastructureTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  if (scan.infrastructure.length === 0) {
    return <EmptyState icon={<IconServer size={26} />} title={t('infra.noneTitle')} description={t('infra.noneDesc')} />
  }
  const providers = scan.identity?.hostingProviders ?? []
  return (
    <div className="stack-lg">
      {providers.length > 0 ? (
        <Card>
          <CardHead title={t('infra.providers')} subtitle={t('infra.subtitle')} />
          <div className="provider-chips">
            {providers.map((provider) => (
              <span key={provider.name} className="provider-chip">
                <IconServer size={13} />
                {provider.name}
                <Badge tone={provider.kind === 'cdn' ? 'violet' : 'info'}>{provider.kind}</Badge>
                <ConfidenceBadge confidence={provider.confidence} />
              </span>
            ))}
          </div>
        </Card>
      ) : null}

      <div className="grid two-col">
        {scan.infrastructure.map((node) => (
          <Card key={node.ip}>
            <CardHead
              title={<span className="mono">{node.ip}</span>}
              subtitle={`${node.version === 6 ? 'IPv6' : 'IPv4'} · ${node.registry ?? '—'}`}
              actions={
                <>
                  <Badge tone={node.role === 'cdn-edge' ? 'violet' : node.role === 'origin' ? 'info' : 'neutral'}>
                    {t(node.role === 'cdn-edge' ? 'infra.roleCdn' : node.role === 'origin' ? 'infra.roleOrigin' : node.role === 'intermediate' ? 'infra.roleIntermediate' : 'infra.roleEstimated')}
                  </Badge>
                  <CopyButton value={node.ip} label={t('common.copy')} />
                </>
              }
            />
            <div className="info-grid">
              <InfoRow label={t('infra.asn')} value={node.asn ? `AS${node.asn}` : '—'} />
              <InfoRow label={t('infra.org')} value={node.org ?? node.asnName ?? '—'} />
              <InfoRow label={t('infra.provider')} value={node.provider ?? '—'} />
              <InfoRow label={t('infra.country')} value={node.country ?? '—'} />
              <InfoRow label={t('infra.prefix')} value={<span className="mono small">{node.prefix ?? '—'}</span>} />
              <InfoRow label={t('infra.reverse')} value={<span className="mono small">{node.reverseDns ?? '—'}</span>} />
              <InfoRow label={t('common.confidence')} value={<ConfidenceBadge confidence={node.confidence} />} />
              <InfoRow label={t('common.source')} value={node.source} />
            </div>
            {node.notes ? <p className="tiny muted">{node.notes}</p> : null}
          </Card>
        ))}
      </div>
      <Note>{t('infra.locationNote')} {t('infra.reliability')}</Note>
    </div>
  )
}
