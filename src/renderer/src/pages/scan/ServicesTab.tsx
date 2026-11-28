import { useMemo, type ReactNode } from 'react'
import type { ScanDetail, ServiceCategory } from '@shared/types'
import { useI18n, type TranslationKey } from '../../i18n'
import { Badge, Card, CardHead, ConfidenceBadge, EmptyState, Note } from '../../components/ui'
import { IconExternal } from '../../components/Icons'

const SERVICE_LABEL: Record<ServiceCategory, TranslationKey> = {
  analytics: 'tech.cat.analytics',
  'tag-manager': 'tech.cat.tag-manager',
  advertising: 'tech.cat.advertising',
  payment: 'tech.cat.payment',
  video: 'tech.cat.video',
  chat: 'tech.cat.chat',
  support: 'tech.cat.support',
  fonts: 'tech.cat.font',
  cdn: 'tech.cat.cdn',
  monitoring: 'tech.cat.monitoring',
  social: 'tech.cat.social',
  email: 'tech.cat.other',
  ecommerce: 'tech.cat.ecommerce',
  other: 'tech.cat.other'
}

export default function ServicesTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  const groups = useMemo(() => {
    const map = new Map<ServiceCategory, ScanDetail['services']>()
    for (const service of scan.services) {
      const list = map.get(service.category) ?? []
      list.push(service)
      map.set(service.category, list)
    }
    return [...map.entries()]
  }, [scan.services])

  if (scan.services.length === 0) {
    return <EmptyState icon={<IconExternal size={26} />} title={t('services.noneTitle')} description={t('services.noneDesc')} />
  }

  return (
    <div className="stack-lg">
      <Card>
        <CardHead title={t('services.title')} subtitle={t('services.subtitle')} actions={<Badge tone="violet">{t('services.count', { count: scan.services.length })}</Badge>} />
        <div className="service-groups">
          {groups.map(([category, list]) => (
            <div key={category} className="service-group">
              <div className="service-group-title">{t(SERVICE_LABEL[category])}</div>
              <div className="service-grid">
                {list.map((service) => (
                  <div key={`${service.domain}-${service.method}`} className="service-card">
                    <div className="row gap-sm center">
                      <strong>{service.name}</strong>
                      <ConfidenceBadge confidence={service.confidence} />
                    </div>
                    <div className="mono tiny muted">{service.domain}</div>
                    <div className="service-resource mono tiny break">{service.resource}</div>
                    <div className="row gap-xs wrap">
                      <Badge tone="neutral">{service.method}</Badge>
                      <Badge tone="info">{t(SERVICE_LABEL[service.category])}</Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <Note>{t('services.note')}</Note>
      </Card>
    </div>
  )
}
