import { useMemo, useState, type ReactNode } from 'react'
import type { ScanDetail, TechCategory } from '@shared/types'
import { useI18n, type TranslationKey } from '../../i18n'
import { Badge, Card, CardHead, ConfidenceBadge, EmptyState } from '../../components/ui'
import { Donut } from '../../components/charts'
import { IconLayers } from '../../components/Icons'

const CATEGORY_ORDER: TechCategory[] = [
  'framework-frontend',
  'framework-backend',
  'cms',
  'javascript',
  'ecommerce',
  'web-server',
  'cdn',
  'hosting',
  'security',
  'analytics',
  'tag-manager',
  'advertising',
  'payment',
  'monitoring',
  'font',
  'chat',
  'social',
  'video',
  'support',
  'other'
]

const CATEGORY_LABEL: Record<TechCategory, TranslationKey> = {
  'framework-frontend': 'tech.cat.framework-frontend',
  'framework-backend': 'tech.cat.framework-backend',
  cms: 'tech.cat.cms',
  javascript: 'tech.cat.javascript',
  ecommerce: 'tech.cat.ecommerce',
  'web-server': 'tech.cat.web-server',
  cdn: 'tech.cat.cdn',
  hosting: 'tech.cat.hosting',
  security: 'tech.cat.security',
  analytics: 'tech.cat.analytics',
  'tag-manager': 'tech.cat.tag-manager',
  advertising: 'tech.cat.advertising',
  payment: 'tech.cat.payment',
  monitoring: 'tech.cat.monitoring',
  font: 'tech.cat.font',
  chat: 'tech.cat.chat',
  social: 'tech.cat.social',
  video: 'tech.cat.video',
  support: 'tech.cat.support',
  other: 'tech.cat.other'
}

const CATEGORY_COLORS: Record<TechCategory, string> = {
  'framework-frontend': '#38bdf8',
  'framework-backend': '#a78bfa',
  cms: '#22d3ee',
  javascript: '#facc15',
  ecommerce: '#34d399',
  'web-server': '#818cf8',
  cdn: '#c084fc',
  hosting: '#fbbf24',
  security: '#fb7185',
  analytics: '#2dd4bf',
  'tag-manager': '#c084fc',
  advertising: '#f87171',
  payment: '#4ade80',
  monitoring: '#94a3b8',
  font: '#8b5cf6',
  chat: '#60a5fa',
  social: '#f97316',
  video: '#ef4444',
  support: '#14b8a6',
  other: '#64748b'
}

export default function TechnologiesTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  const [category, setCategory] = useState<TechCategory | 'all'>('all')

  const groups = useMemo(() => {
    const map = new Map<TechCategory, ScanDetail['technologies']>()
    for (const technology of scan.technologies) {
      const list = map.get(technology.category) ?? []
      list.push(technology)
      map.set(technology.category, list)
    }
    return [...map.entries()].sort((a, b) => CATEGORY_ORDER.indexOf(a[0]) - CATEGORY_ORDER.indexOf(b[0]))
  }, [scan.technologies])

  if (scan.technologies.length === 0) {
    return <EmptyState icon={<IconLayers size={26} />} title={t('tech.noneTitle')} description={t('tech.noneDesc')} />
  }

  const visibleGroups = category === 'all' ? groups : groups.filter(([key]) => key === category)
  const slices = groups.map(([key, list]) => ({
    label: t(CATEGORY_LABEL[key]),
    value: list.length,
    color: CATEGORY_COLORS[key]
  }))

  return (
    <div className="stack-lg">
      <Card>
        <CardHead
          title={t('tech.title')}
          subtitle={t('tech.detected', { count: scan.technologies.length })}
          actions={<Badge tone="violet">{scan.technologies.length}</Badge>}
        />
        <div className="row gap-lg wrap">
          <Donut slices={slices} size={150} thickness={16} />
          <div className="category-chips">
            <button className={`chip${category === 'all' ? ' active' : ''}`} onClick={() => setCategory('all')}>
              {t('common.all')}
            </button>
            {groups.map(([key, list]) => (
              <button
                key={key}
                className={`chip${category === key ? ' active' : ''}`}
                onClick={() => setCategory(key)}
              >
                <span className="chip-dot" style={{ background: CATEGORY_COLORS[key] }} />
                {t(CATEGORY_LABEL[key])} <span className="chip-count">{list.length}</span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      {visibleGroups.map(([key, list]) => (
        <Card key={key}>
          <CardHead title={t(CATEGORY_LABEL[key])} subtitle={`${list.length}`} />
          <div className="tech-grid">
            {list.map((technology) => (
              <details key={technology.signatureId} className="tech-card">
                <summary>
                  <span className="tech-dot" style={{ background: CATEGORY_COLORS[key] }} />
                  <span className="tech-name">{technology.name}</span>
                  {technology.version ? (
                    <span className="tech-version">v{technology.version}</span>
                  ) : (
                    <span className="tiny muted">{t('tech.unknownVersion')}</span>
                  )}
                  <ConfidenceBadge confidence={technology.confidence} />
                </summary>
                <div className="tech-body">
                  {technology.description ? <p className="small">{technology.description}</p> : null}
                  <div className="row gap-xs wrap">
                    <Badge tone="neutral">{t(`tech.method${technology.method.charAt(0).toUpperCase()}${technology.method.slice(1)}` as TranslationKey)}</Badge>
                    {technology.versionConfidence ? <ConfidenceBadge confidence={technology.versionConfidence} /> : null}
                  </div>
                  <div className="tiny muted uppercase" style={{ marginTop: 8 }}>{t('tech.evidence')}</div>
                  <ul className="evidence-list">
                    {technology.evidence.map((entry, index) => (
                      <li key={`${entry.source}-${index}`}>
                        <code>{entry.source}</code> {entry.detail}
                      </li>
                    ))}
                  </ul>
                </div>
              </details>
            ))}
          </div>
        </Card>
      ))}
    </div>
  )
}
