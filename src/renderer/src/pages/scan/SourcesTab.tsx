import type { ReactNode } from 'react'
import type { ScanDetail } from '@shared/types'
import { useI18n } from '../../i18n'
import { Card, CardHead, SourceBadge } from '../../components/ui'
import { formatDateTime, formatMs } from '../../lib/format'

export default function SourcesTab({ scan }: { scan: ScanDetail }): ReactNode {
  const { t, locale } = useI18n()
  return (
    <Card>
      <CardHead title={t('sources.title')} subtitle={`${scan.sources.length} · ${t('sources.subtitle')}`} />
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>{t('sources.connector')}</th>
              <th>{t('sources.state')}</th>
              <th>{t('sources.duration')}</th>
              <th>{t('sources.attempts')}</th>
              <th>{t('sources.cached')}</th>
              <th>{t('sources.fetchedAt')}</th>
              <th>{t('sources.note')}</th>
            </tr>
          </thead>
          <tbody>
            {scan.sources.map((source) => (
              <tr key={source.id}>
                <td>
                  <div className="small">{source.label}</div>
                  <div className="mono tiny muted break">{source.url ?? '—'}</div>
                </td>
                <td><SourceBadge state={source.state} /></td>
                <td className="tiny">{formatMs(source.durationMs)}</td>
                <td className="tiny">{source.attempts}</td>
                <td className="tiny">{source.cached ? t('common.yes') : t('common.no')}</td>
                <td className="tiny muted">{formatDateTime(source.fetchedAt, locale)}</td>
                <td className="tiny">
                  {source.error ? <span className="text-danger">{source.error}</span> : null}
                  {source.note ? <span className="muted">{source.note}</span> : null}
                  {!source.error && !source.note ? '—' : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="tiny muted">{t('results.failedHint')}</p>
    </Card>
  )
}
