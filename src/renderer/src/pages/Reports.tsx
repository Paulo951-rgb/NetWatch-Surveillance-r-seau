import { useEffect, useState, type ReactNode } from 'react'
import type { ExportResult, ScanSummary } from '@shared/types'
import type { Route } from '../components/layout'
import { useI18n } from '../i18n'
import { useAsync } from '../hooks/useAsync'
import { useToast } from '../hooks/useToast'
import { Badge, Card, CardHead, CopyButton, EmptyState, Note, PageHeader, Segmented, Skeleton, Switch } from '../components/ui'
import { IconDownload, IconFile, IconPlus } from '../components/Icons'
import { formatBytes, formatDateTime } from '../lib/format'
import { cleanError } from '../lib/errors'

export default function Reports({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t } = useI18n()
  const toast = useToast()
  const { data: page, loading } = useAsync(() => window.internetdna.listScans({ limit: 100 }), [])
  const [scanId, setScanId] = useState<number | null>(null)
  const [format, setFormat] = useState<'pdf' | 'csv' | 'json'>('pdf')
  const [includeEvidence, setIncludeEvidence] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [exports, setExports] = useState<ExportResult[]>([])

  useEffect(() => {
    if (page && scanId === null && page.items.length > 0) setScanId(page.items[0].id)
  }, [page, scanId])

  const generate = async (): Promise<void> => {
    if (scanId === null) return
    setGenerating(true)
    try {
      const result = await window.internetdna.exportScan({ scanId, format, includeEvidence })
      if (result.cancelled) {
        toast.push('info', t('reports.cancelled'))
      } else {
        setExports((current) => [result, ...current].slice(0, 6))
        toast.push('success', t('reports.success', { path: result.path }))
      }
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setGenerating(false)
    }
  }

  if (loading) {
    return (
      <div className="page">
        <Skeleton height={80} />
        <Skeleton height={280} />
      </div>
    )
  }

  if (!page || page.items.length === 0) {
    return (
      <div className="page">
        <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')} />
        <EmptyState
          icon={<IconFile size={28} />}
          title={t('reports.emptyTitle')}
          description={t('reports.emptyDesc')}
          action={
            <button className="btn primary" onClick={() => onNavigate({ name: 'new' })}>
              <IconPlus size={16} /> {t('new.analyze')}
            </button>
          }
        />
      </div>
    )
  }

  const selected: ScanSummary | undefined = page.items.find((scan) => scan.id === scanId)

  return (
    <div className="page">
      <PageHeader title={t('reports.title')} subtitle={t('reports.subtitle')} />
      <div className="grid two-col">
        <Card>
          <CardHead title={t('reports.generate')} subtitle={t('reports.pdfNote')} />
          <label className="field">
            <span className="field-label">{t('reports.selectScan')}</span>
            <select className="input" value={scanId ?? ''} onChange={(event) => setScanId(Number(event.target.value))}>
              {page.items.map((scan) => (
                <option key={scan.id} value={scan.id}>
                  {scan.domain} · {formatDateTime(scan.startedAt)} · {scan.score !== null ? `${scan.score}/100` : '—'}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <span className="field-label">{t('reports.format')}</span>
            <Segmented
              value={format}
              onChange={setFormat}
              options={[
                { value: 'pdf', label: t('reports.formats.pdf') },
                { value: 'csv', label: t('reports.formats.csv') },
                { value: 'json', label: t('reports.formats.json') }
              ]}
            />
          </div>
          <div style={{ margin: '10px 0 14px' }}>
            <Switch checked={includeEvidence} onChange={setIncludeEvidence} label={t('reports.includeEvidence')} />
          </div>
          {selected ? (
            <div className="export-summary">
              <div className="row gap-sm center">
                <Badge tone="violet">{selected.domain}</Badge>
                <span className="tiny muted">{formatDateTime(selected.startedAt)}</span>
              </div>
              <div className="tiny muted">
                {selected.counts.technologies} technologies · {selected.counts.dnsRecords} DNS · {selected.counts.findings} constats
              </div>
            </div>
          ) : null}
          <button className="btn primary" onClick={() => void generate()} disabled={generating || scanId === null}>
            {generating ? <span className="spinner xs" /> : <IconDownload size={16} />}
            {generating ? t('reports.generating') : t('reports.generate')}
          </button>
          <Note>{t('about.disclaimer')}</Note>
        </Card>

        <Card>
          <CardHead title={t('reports.history')} actions={<Badge tone="neutral">{exports.length}</Badge>} />
          {exports.length === 0 ? (
            <p className="muted small">{t('reports.noHistory')}</p>
          ) : (
            <ul className="export-list">
              {exports.map((entry) => (
                <li key={`${entry.path}-${entry.bytes}`}>
                  <IconFile size={15} />
                  <div className="export-info">
                    <span className="mono tiny break">{entry.path}</span>
                    <span className="tiny muted">
                      {entry.format.toUpperCase()} · {formatBytes(entry.bytes)} · {t('reports.size')}
                    </span>
                  </div>
                  <CopyButton value={entry.path} label={t('common.copy')} />
                </li>
              ))}
            </ul>
          )}
          <div className="divider" />
          <div className="tiny muted">
            <p>{t('reports.pdfNote')}</p>
            <p>{t('reports.csvNote')}</p>
          </div>
        </Card>
      </div>
    </div>
  )
}
