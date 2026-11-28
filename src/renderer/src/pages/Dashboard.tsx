import { type ReactNode } from 'react'
import type { Route } from '../components/layout'
import { useAsync } from '../hooks/useAsync'
import { useI18n, type TranslationKey } from '../i18n'
import {
  Badge,
  Card,
  CardHead,
  EmptyState,
  PageHeader,
  ScoreRing,
  SeverityBadge,
  Skeleton,
  StatCard
} from '../components/ui'
import { Donut, BarList, Timeline } from '../components/charts'
import {
  IconAlert,
  IconCertificate,
  IconExternal,
  IconGlobe,
  IconLayers,
  IconPlus,
  IconRadar,
  IconRefresh,
  IconShield
} from '../components/Icons'
import { formatDateTime, formatNumber } from '../lib/format'

const SEVERITY_COLORS: Record<string, string> = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#38bdf8',
  info: '#64748b'
}

export default function Dashboard({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t, locale } = useI18n()
  const { data, loading, error, reload } = useAsync(() => window.internetdna.getDashboard(), [])

  const startExample = (domain: string): void => {
    sessionStorage.setItem('internetdna.prefill', domain)
    onNavigate({ name: 'new' })
  }

  if (loading) {
    return (
      <div className="page">
        <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />
        <div className="grid stats-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} height={92} />
          ))}
        </div>
        <Skeleton height={280} />
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="page">
        <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />
        <EmptyState
          icon={<IconAlert size={26} />}
          title={t('error.loadFailed')}
          description={error ?? undefined}
          action={
            <button className="btn" onClick={() => void reload()}>
              {t('common.retry')}
            </button>
          }
        />
      </div>
    )
  }

  if (data.totals.scans === 0) {
    return (
      <div className="page">
        <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} />
        <Card className="hero">
          <div className="hero-glow" />
          <div className="hero-content">
            <span className="eyebrow">{t('app.tagline')}</span>
            <h2>{t('dashboard.emptyTitle')}</h2>
            <p>{t('dashboard.emptyDesc')}</p>
            <div className="row gap-sm wrap">
              <button className="btn primary" onClick={() => onNavigate({ name: 'new' })}>
                <IconPlus size={16} /> {t('new.analyze')}
              </button>
              {['example.com', 'https://github.com', 'https://www.cloudflare.com'].map((domain) => (
                <button key={domain} className="chip" onClick={() => startExample(domain)}>
                  {domain}
                </button>
              ))}
            </div>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="orb orb-1" />
            <div className="orb orb-2" />
            <div className="orb orb-3" />
            <div className="hero-ring">
              <IconGlobe size={46} />
            </div>
          </div>
        </Card>
        <div className="grid stats-grid">
          <StatCard label={t('dashboard.totalDomains')} value="0" icon={<IconGlobe size={18} />} />
          <StatCard label={t('dashboard.totalTechnologies')} value="0" icon={<IconLayers size={18} />} tone="violet" />
          <StatCard label={t('dashboard.totalCertificates')} value="0" icon={<IconCertificate size={18} />} tone="ok" />
          <StatCard label={t('dashboard.totalServices')} value="0" icon={<IconExternal size={18} />} tone="warn" />
        </div>
        <div className="grid dashboard-main">
          <Card>
            <CardHead
              title={t('dashboard.recentScans')}
              actions={
                <button className="btn sm ghost" onClick={() => onNavigate({ name: 'history' })}>
                  {t('common.view')}
                </button>
              }
            />
            <EmptyState
              compact
              icon={<IconRadar size={20} />}
              title={t('history.emptyTitle')}
              description={t('history.emptyDesc')}
              action={
                <button className="btn sm primary" onClick={() => onNavigate({ name: 'new' })}>
                  <IconPlus size={14} /> {t('new.analyze')}
                </button>
              }
            />
          </Card>
          <Card>
            <CardHead title={t('dashboard.monitored')} actions={<Badge tone="violet">0</Badge>} />
            <EmptyState
              compact
              icon={<IconShield size={20} />}
              title={t('dashboard.noMonitored')}
              description={t('monitoring.emptyDesc')}
              action={
                <button className="btn sm" onClick={() => onNavigate({ name: 'monitoring' })}>
                  {t('monitoring.add')}
                </button>
              }
            />
          </Card>
        </div>
        <div className="grid dashboard-secondary">
          <Card>
            <CardHead title={t('dashboard.recentFindings')} />
            <p className="muted small">{t('dashboard.noFindings')}</p>
          </Card>
          <Card>
            <CardHead title={t('dashboard.topTechnologies')} />
            <BarList data={[]} empty={t('dashboard.noTechnologies')} />
          </Card>
        </div>
        <Card>
          <CardHead title={t('dashboard.activity')} />
          <p className="muted small">{t('dashboard.noActivity')}</p>
        </Card>
      </div>
    )
  }

  const severitySlices = (['high', 'medium', 'low', 'info'] as const).map((severity) => ({
    label: t(`severity.${severity}` as TranslationKey),
    value: data.severityCounts[severity],
    color: SEVERITY_COLORS[severity]
  }))

  return (
    <div className="page">
      <PageHeader
        title={t('dashboard.title')}
        subtitle={t('dashboard.subtitle')}
        actions={
          <>
            <button className="btn ghost" onClick={() => void reload()}>
              <IconRefresh size={15} /> {t('common.refresh')}
            </button>
            <button className="btn primary" onClick={() => onNavigate({ name: 'new' })}>
              <IconPlus size={16} /> {t('nav.new')}
            </button>
          </>
        }
      />

      <div className="grid stats-grid">
        <StatCard label={t('dashboard.totalDomains')} value={formatNumber(data.totals.domains, locale)} icon={<IconGlobe size={18} />} />
        <StatCard label={t('dashboard.totalScans')} value={formatNumber(data.totals.scans, locale)} icon={<IconRadar size={18} />} tone="violet" />
        <StatCard label={t('dashboard.totalTechnologies')} value={formatNumber(data.totals.technologies, locale)} icon={<IconLayers size={18} />} />
        <StatCard label={t('dashboard.totalCertificates')} value={formatNumber(data.totals.certificates, locale)} icon={<IconCertificate size={18} />} tone="ok" />
        <StatCard label={t('dashboard.totalServices')} value={formatNumber(data.totals.externalServices, locale)} icon={<IconExternal size={18} />} tone="warn" />
        <StatCard label={t('dashboard.totalFindings')} value={formatNumber(data.totals.findings, locale)} icon={<IconAlert size={18} />} tone="danger" />
      </div>

      <div className="grid dashboard-main">
        <Card>
          <CardHead
            title={t('dashboard.recentScans')}
            actions={
              <button className="btn sm ghost" onClick={() => onNavigate({ name: 'history' })}>
                {t('common.view')}
              </button>
            }
          />
          <div className="scan-list">
            {data.recentScans.map((scan) => (
              <button
                key={scan.id}
                className="scan-row"
                onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })}
              >
                {scan.score !== null ? (
                  <ScoreRing value={scan.score} size={48} />
                ) : (
                  <span className="score-na">—</span>
                )}
                <span className="scan-row-main">
                  <span className="scan-domain">{scan.domain}</span>
                  <span className="scan-meta">
                    {formatDateTime(scan.startedAt, locale)} · {scan.counts.technologies} tech · {scan.counts.findings} constat(s)
                  </span>
                </span>
                <span className="scan-row-side">
                  <Badge tone={scan.status === 'complete' ? 'ok' : scan.status === 'partial' ? 'warn' : scan.status === 'failed' ? 'danger' : 'info'}>
                    {t(`scanStatus.${scan.status}`)}
                  </Badge>
                </span>
              </button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHead title={t('dashboard.severityOverview')} subtitle={`${data.totals.findings} constat(s)`} />
          <div className="row gap-md wrap center">
            <Donut slices={severitySlices} />
            <div className="legend">
              {severitySlices.map((slice) => (
                <div key={slice.label} className="legend-item">
                  <span className="legend-dot" style={{ background: slice.color }} />
                  <span>{slice.label}</span>
                  <strong>{slice.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div className="grid dashboard-secondary">
        <Card>
          <CardHead title={t('dashboard.recentFindings')} />
          {data.recentFindings.length === 0 ? (
            <p className="muted small">{t('dashboard.noFindings')}</p>
          ) : (
            <div className="finding-mini-list">
              {data.recentFindings.slice(0, 5).map((finding) => (
                <button
                  key={`${finding.scanId}-${finding.ruleId}-${finding.title}`}
                  className="finding-mini"
                  onClick={() => onNavigate({ name: 'scan', id: finding.scanId, tab: 'overview' })}
                >
                  <div className="row gap-sm center">
                    <SeverityBadge severity={finding.severity} />
                    <span className="finding-mini-title">{finding.title}</span>
                  </div>
                  <span className="tiny muted">{finding.domain} · {formatDateTime(finding.scanAt, locale)}</span>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHead title={t('dashboard.topTechnologies')} />
          <BarList
            data={data.topTechnologies.map((entry, index) => ({
              label: entry.name,
              value: entry.count,
              color: index % 2 === 0 ? 'var(--accent)' : 'var(--violet)'
            }))}
            empty={t('dashboard.noTechnologies')}
          />
        </Card>

        <Card>
          <CardHead title={t('dashboard.monitored')} actions={<Badge tone="violet">{data.monitored.length}</Badge>} />
          {data.monitored.length === 0 ? (
            <EmptyState
              compact
              icon={<IconShield size={20} />}
              title={t('dashboard.noMonitored')}
              description={t('monitoring.emptyDesc')}
              action={
                <button className="btn sm" onClick={() => onNavigate({ name: 'monitoring' })}>
                  {t('monitoring.add')}
                </button>
              }
            />
          ) : (
            <div className="monitored-list">
              {data.monitored.slice(0, 6).map((entry) => (
                <div key={entry.id} className="monitored-row">
                  <span className="dot-ok" style={{ background: entry.enabled ? 'var(--ok)' : 'var(--muted)' }} />
                  <span className="monitored-domain">{entry.domain}</span>
                  <span className="tiny muted">
                    {entry.lastScore !== null ? `${entry.lastScore}/100` : t('common.never')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHead title={t('dashboard.activity')} />
        {data.activity.length === 0 ? (
          <p className="muted small">{t('dashboard.noActivity')}</p>
        ) : (
          <Timeline
            items={data.activity.map((item) => ({
              id: item.id,
              at: item.at,
              title: `${item.domain} — ${item.title}`,
              detail: item.detail,
              tone: item.severity === 'high' ? 'danger' : item.severity === 'medium' ? 'warn' : '',
              onClick: item.scanId ? () => onNavigate({ name: 'scan', id: item.scanId as number, tab: 'overview' }) : undefined
            }))}
          />
        )}
      </Card>
    </div>
  )
}
