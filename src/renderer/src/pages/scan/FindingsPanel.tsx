import type { ChangeSummary, Finding } from '@shared/types'
import type { ReactNode } from 'react'
import { useI18n } from '../../i18n'
import { Badge, Card, CardHead, ConfidenceBadge, EmptyState, SeverityBadge } from '../../components/ui'
import { IconAlert, IconCheck, IconInfo } from '../../components/Icons'

export function FindingCard({ finding, expanded = false }: { finding: Finding; expanded?: boolean }): ReactNode {
  const { t } = useI18n()
  return (
    <details className={`finding-card ${finding.severity}`} open={expanded}>
      <summary>
        <SeverityBadge severity={finding.severity} />
        <span className="finding-title">{finding.title}</span>
        <span className="finding-category tiny muted">{finding.category}</span>
      </summary>
      <div className="finding-body">
        <p>{finding.description}</p>
        <p className="muted small">{finding.explanation}</p>
        <div className="finding-meta">
          <span>
            <span className="tiny muted">{t('common.confidence')} :</span> <ConfidenceBadge confidence={finding.confidence} />
          </span>
          <code className="rule-id">{finding.ruleId}</code>
        </div>
        <div className="finding-block">
          <div className="tiny muted uppercase">{t('common.recommendation')}</div>
          <p>{finding.recommendation}</p>
        </div>
        {finding.evidence.length > 0 ? (
          <div className="finding-block">
            <div className="tiny muted uppercase">{t('common.evidence')}</div>
            <ul className="evidence-list">
              {finding.evidence.map((entry, index) => (
                <li key={`${entry.source}-${index}`}>
                  <code>{entry.source}</code> {entry.detail}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="finding-block limit">
          <div className="tiny muted uppercase">{t('common.limitations')}</div>
          <p>{finding.limitations}</p>
        </div>
      </div>
    </details>
  )
}

export function FindingsPanel({
  findings,
  title,
  empty
}: {
  findings: Finding[]
  title?: ReactNode
  empty?: ReactNode
}): ReactNode {
  const { t } = useI18n()
  if (findings.length === 0) {
    return (
      <Card>
        <CardHead title={title ?? t('results.findings')} />
        <EmptyState compact icon={<IconCheck size={22} />} title={empty ?? t('results.noFindings')} />
        <p className="tiny muted" style={{ textAlign: 'center' }}>
          {t('about.disclaimer')}
        </p>
      </Card>
    )
  }
  return (
    <Card>
      <CardHead
        title={title ?? t('results.findings')}
        actions={<Badge tone="neutral">{findings.length}</Badge>}
      />
      <div className="findings-list">
        {findings.map((finding, index) => (
          <FindingCard key={`${finding.ruleId}-${index}`} finding={finding} expanded={index === 0} />
        ))}
      </div>
    </Card>
  )
}

const CHANGE_TONE: Record<string, 'ok' | 'warn' | 'info'> = {
  added: 'ok',
  removed: 'warn',
  changed: 'info'
}

export function ChangesPanel({ changes }: { changes: ChangeSummary | null }): ReactNode {
  const { t } = useI18n()
  if (!changes) return null
  return (
    <Card>
      <CardHead
        title={t('results.changes')}
        subtitle={`${changes.totals.added} ajout(s) · ${changes.totals.removed} retrait(s) · ${changes.totals.changed} modification(s)`}
      />
      {changes.entries.length === 0 ? (
        <div className="row gap-sm center muted small">
          <IconInfo size={15} /> {t('compare.noChanges')}
        </div>
      ) : (
        <ul className="change-list">
          {changes.entries.slice(0, 24).map((entry, index) => (
            <li key={`${entry.section}-${entry.key}-${index}`}>
              <Badge tone={CHANGE_TONE[entry.kind]}>{t(`change.${entry.kind}`)}</Badge>
              <span className="change-section">{t(`compare.section.${entry.section}`)}</span>
              <span className="change-value">
                {entry.before ? <span className="before">{entry.before}</span> : null}
                {entry.before && entry.after ? <span className="arrow">→</span> : null}
                {entry.after ? <span className="after">{entry.after}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="tiny muted">{t('compare.note')}</p>
    </Card>
  )
}

export function AlertsBanner({ severity, title }: { severity: 'warn' | 'danger'; title: string }): ReactNode {
  return (
    <div className={`alert ${severity}`}>
      <IconAlert size={17} />
      <div>
        <strong>{title}</strong>
      </div>
    </div>
  )
}
