import { useState, type ReactNode } from 'react'
import type { ChangeSection, ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { useAsync } from '../../hooks/useAsync'
import { Badge, Card, CardHead, EmptyState, Skeleton } from '../../components/ui'
import { IconDownload, IconRefresh } from '../../components/Icons'
import { formatDateTime } from '../../lib/format'

const SECTION_ORDER: ChangeSection[] = ['ip', 'dns', 'certificate', 'infrastructure', 'technology', 'service', 'header']

function SummaryCard({ scan, title }: { scan: ScanDetail; title: string }): ReactNode {
  const { t } = useI18n()
  return (
    <Card>
      <CardHead title={title} subtitle={formatDateTime(scan.finishedAt ?? scan.startedAt)} />
      <div className="compare-summary">
        <div>
          <span className="tiny muted">{t('common.score')}</span>
          <strong>{scan.score !== null ? `${scan.score}/100` : '—'}</strong>
        </div>
        <div>
          <span className="tiny muted">{t('dashboard.totalTechnologies')}</span>
          <strong>{scan.counts.technologies}</strong>
        </div>
        <div>
          <span className="tiny muted">{t('identity.ipv4')}</span>
          <strong>{scan.counts.ips}</strong>
        </div>
        <div>
          <span className="tiny muted">{t('dashboard.totalServices')}</span>
          <strong>{scan.counts.externalServices}</strong>
        </div>
        <div>
          <span className="tiny muted">{t('results.findings')}</span>
          <strong>{scan.counts.findings}</strong>
        </div>
      </div>
    </Card>
  )
}

export default function CompareTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t } = useI18n()
  const { data, loading } = useAsync(() => window.internetdna.getComparison(scan.id), [scan.id])
  const [exporting, setExporting] = useState(false)
  const [exportMessage, setExportMessage] = useState<string | null>(null)

  const exportComparison = async (format: 'pdf' | 'json'): Promise<void> => {
    setExporting(true)
    setExportMessage(null)
    try {
      const result = await window.internetdna.exportComparison({ scanId: scan.id, format })
      if (!result.cancelled) setExportMessage(t('compare.exported'))
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : t('compare.exportError'))
    } finally {
      setExporting(false)
    }
  }

  if (loading) return <Skeleton height={240} />
  if (!data?.previous || !data.changes) {
    return (
      <EmptyState
        icon={<IconRefresh size={26} />}
        title={t('compare.noPrevious')}
        description={t('compare.noPreviousDesc')}
      />
    )
  }

  const groups = new Map<ChangeSection, typeof data.changes.entries>()
  for (const entry of data.changes.entries) {
    const list = groups.get(entry.section) ?? []
    list.push(entry)
    groups.set(entry.section, list)
  }

  return (
    <div className="stack-lg">
      <div className="grid two-col">
        <SummaryCard scan={data.previous} title={t('compare.previousAnalysis')} />
        <SummaryCard scan={data.current} title={t('compare.currentAnalysis')} />
      </div>

      <Card>
        <CardHead
          title={t('compare.title')}
          subtitle={`${t('compare.added')} ${data.changes.totals.added} · ${t('compare.removed')} ${data.changes.totals.removed} · ${t('compare.changed')} ${data.changes.totals.changed}`}
          actions={
            <>
              <button className="btn sm" disabled={exporting} onClick={() => void exportComparison('pdf')}>
                <IconDownload size={14} /> {t('compare.exportPdf')}
              </button>
              <button className="btn sm ghost" disabled={exporting} onClick={() => void exportComparison('json')}>
                {t('compare.exportJson')}
              </button>
            </>
          }
        />
        {data.changes.entries.length === 0 ? (
          <p className="muted small">{t('compare.noChanges')}</p>
        ) : (
          <div className="compare-groups">
            {SECTION_ORDER.filter((section) => groups.has(section)).map((section) => (
              <div key={section} className="compare-group">
                <div className="compare-group-title">
                  {t(`compare.section.${section}`)}
                  <Badge tone="neutral">{groups.get(section)?.length ?? 0}</Badge>
                </div>
                <ul className="change-list">
                  {(groups.get(section) ?? []).map((entry, index) => (
                    <li key={`${entry.key}-${index}`}>
                      <Badge tone={entry.kind === 'added' ? 'ok' : entry.kind === 'removed' ? 'warn' : 'info'}>
                        {t(`change.${entry.kind}`)}
                      </Badge>
                      <span className="change-value">
                        {entry.before ? <span className="before mono tiny">{entry.before}</span> : null}
                        {entry.before && entry.after ? <span className="arrow">→</span> : null}
                        {entry.after ? <span className="after mono tiny">{entry.after}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
        <p className="tiny muted">{t('compare.note')}</p>
        {exportMessage ? <p className="tiny muted">{exportMessage}</p> : null}
      </Card>
    </div>
  )
}
