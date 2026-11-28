import type { ReactNode } from 'react'
import type { Route } from '../../components/layout'
import type { ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, InfoRow, MiniBar, Note, ScoreRing, SourceBadge } from '../../components/ui'
import { IconCertificate, IconExternal, IconLayers, IconServer } from '../../components/Icons'
import { formatDateTime, formatMs } from '../../lib/format'
import { AlertsBanner, ChangesPanel, FindingsPanel } from './FindingsPanel'

export default function OverviewTab({
  scan,
  onNavigate
}: {
  scan: ScanDetail
  onNavigate: (route: Route) => void
}): ReactNode {
  const { t, locale } = useI18n()
  const scores = scan.scores
  const http = scan.http
  const okSources = scan.sources.filter((source) => source.state === 'ok').length

  return (
    <div className="stack-lg">
      {scan.status === 'partial' ? (
        <AlertsBanner severity="warn" title={t('results.partialWarning', { count: scan.sourceFailures })} />
      ) : null}
      {scan.status === 'failed' ? (
        <AlertsBanner severity="danger" title={`${t('results.failedTitle')} — ${t('results.failedHint')}`} />
      ) : null}

      <div className="grid overview-top">
        <Card className="score-card">
          <CardHead title={t('common.score')} subtitle={scores?.band && scores.band !== 'unknown' ? scores.band : undefined} />
          <div className="score-block">
            <ScoreRing value={scan.score} label={`/ 100`} />
            <div className="score-side">
              {scores ? (
                <>
                  <p className="small muted">{scores.explanation}</p>
                  <div className="score-coverage">
                    <span className="tiny muted">{t('results.coverage')}</span>
                    <strong>{scores.coverage} %</strong>
                  </div>
                  <MiniBar value={scores.coverage} tone="violet" />
                </>
              ) : (
                <>
                  <p className="small muted">{t('results.scoreUnavailableHint')}</p>
                  <Badge tone="neutral">{t('results.scoreUnavailable')}</Badge>
                </>
              )}
            </div>
          </div>
          {scores ? (
            <div className="dimension-list">
              {scores.dimensions.map((dimension) => (
                <div key={dimension.key} className="dimension-row">
                  <span className={`tiny ${dimension.value === null ? 'muted' : ''}`}>
                    {t(`results.dimension.${dimension.key}`)}
                  </span>
                  <span className="dimension-value">{dimension.value === null ? '—' : `${dimension.value}`}</span>
                  <MiniBar value={dimension.value} tone={dimension.value === null ? 'neutral' : dimension.value >= 65 ? 'ok' : dimension.value >= 40 ? 'warn' : 'danger'} />
                </div>
              ))}
            </div>
          ) : null}
          <p className="tiny muted">{t('about.scoreText')}</p>
        </Card>

        <Card>
          <CardHead title={t('results.tabOverview')} subtitle={formatDateTime(scan.startedAt, locale)} />
          <div className="info-grid">
            <InfoRow label={t('results.analyzedUrl')} value={<span className="mono small break">{scan.requestedUrl}</span>} />
            <InfoRow label={t('common.domain')} value={<span className="mono">{scan.domain}</span>} />
            <InfoRow label={t('identity.rootDomain')} value={<span className="mono">{scan.rootDomain}</span>} />
            <InfoRow label={t('results.duration')} value={formatMs(scan.durationMs)} />
            <InfoRow label={t('common.status')} value={<Badge tone={scan.status === 'complete' ? 'ok' : scan.status === 'partial' ? 'warn' : 'danger'}>{t(`scanStatus.${scan.status}`)}</Badge>} />
            <InfoRow label={t('results.sourcesOk')} value={`${okSources}/${scan.sourceTotal}`} />
            <InfoRow label={t('results.analyzedUrl')} value={http?.finalUrl ?? '—'} />
            <InfoRow label={t('results.httpSummary')} value={http?.status ? `HTTP ${http.status} ${http.statusText ?? ''}` : '—'} />
            <InfoRow label={t('results.title_present')} value={http?.title ?? '—'} />
            <InfoRow label={t('results.generator')} value={http?.generator ?? '—'} />
          </div>
          <div className="count-chips">
            <button className="count-chip" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'technologies' })}>
              <IconLayers size={15} /> {scan.counts.technologies}
            </button>
            <button className="count-chip" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'infrastructure' })}>
              <IconServer size={15} /> {scan.counts.ips}
            </button>
            <button className="count-chip" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'tls' })}>
              <IconCertificate size={15} /> {scan.counts.certificates}
            </button>
            <button className="count-chip" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'services' })}>
              <IconExternal size={15} /> {scan.counts.externalServices}
            </button>
          </div>
        </Card>
      </div>

      <FindingsPanel findings={scan.findings} />

      <div className="grid two-col">
        <Card>
          <CardHead
            title={t('results.securityHeaders')}
            subtitle={http?.scheme ? `HTTPS · ${http.scheme}` : undefined}
          />
          <div className="header-audit">
            {(http?.securityHeaders ?? []).map((header) => (
              <div key={header.name} className="header-row">
                <span className={`header-dot ${header.present ? 'ok' : 'missing'}`} />
                <span className="mono small">{header.name}</span>
                <span className="header-state">
                  {header.present ? <Badge tone="ok">{t('results.present')}</Badge> : <Badge tone="warn">{t('results.absent')}</Badge>}
                </span>
              </div>
            ))}
          </div>
          {http?.cookies && http.cookies.length > 0 ? (
            <div className="cookies">
              <div className="tiny muted uppercase">{t('results.cookies')}</div>
              <div className="row gap-xs wrap">
                {http.cookies.map((cookie) => (
                  <code key={cookie} className="cookie-chip">{cookie}</code>
                ))}
              </div>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHead title={t('sources.title')} subtitle={t('sources.subtitle')} />
          <div className="source-mini-list">
            {scan.sources.map((source) => (
              <div key={source.id} className="source-mini">
                <SourceBadge state={source.state} />
                <span className="source-mini-label">{source.label}</span>
                <span className="tiny muted">{formatMs(source.durationMs)}</span>
              </div>
            ))}
          </div>
          {scan.changes ? <Note>{t('results.changes')} : {scan.changes.totals.added + scan.changes.totals.removed + scan.changes.totals.changed}</Note> : null}
        </Card>
      </div>

      <ChangesPanel changes={scan.changes} />
    </div>
  )
}
