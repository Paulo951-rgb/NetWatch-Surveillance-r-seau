import { useEffect, useState, type ReactNode } from 'react'
import type { ScanStatus, ScanSummary } from '@shared/types'
import type { Route } from '../components/layout'
import { useI18n } from '../i18n'
import { useAsync } from '../hooks/useAsync'
import { useToast } from '../hooks/useToast'
import {
  Badge,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  ScoreRing,
  Segmented,
  Skeleton
} from '../components/ui'
import { IconClock, IconExternal, IconPlus, IconRefresh, IconTrash, IconX } from '../components/Icons'
import { formatDateTime, formatMs } from '../lib/format'
import { cleanError } from '../lib/errors'

const PAGE_SIZE = 20

export default function History({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t } = useI18n()
  const toast = useToast()
  const [search, setSearch] = useState('')
  const [domain, setDomain] = useState('')
  const [status, setStatus] = useState<ScanStatus | 'all'>('all')
  const [sort, setSort] = useState<'recent' | 'oldest' | 'score'>('recent')
  const [offset, setOffset] = useState(0)
  const [pendingDelete, setPendingDelete] = useState<ScanSummary | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDomain(search.trim())
      setOffset(0)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  const { data, loading, error, reload } = useAsync(
    () => window.internetdna.listScans({ domain: domain || undefined, status, sort, limit: PAGE_SIZE, offset }),
    [domain, status, sort, offset]
  )

  const remove = async (): Promise<void> => {
    if (!pendingDelete) return
    try {
      await window.internetdna.deleteScan(pendingDelete.id)
      toast.push('success', t('common.saved'))
      setPendingDelete(null)
      void reload()
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  const total = data?.total ?? 0
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1

  return (
    <div className="page">
      <PageHeader
        title={t('history.title')}
        subtitle={t('history.subtitle')}
        actions={
          <>
            <button className="btn ghost sm" onClick={() => void reload()}>
              <IconRefresh size={14} />
            </button>
            <button className="btn primary sm" onClick={() => onNavigate({ name: 'new' })}>
              <IconPlus size={15} /> {t('nav.new')}
            </button>
          </>
        }
      />

      <Card>
        <div className="toolbar">
          <div className="toolbar-search">
            <input
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('history.search')}
              aria-label={t('history.search')}
            />
            {search ? (
              <button className="input-clear" onClick={() => setSearch('')} aria-label={t('common.reset')}>
                <IconX size={14} />
              </button>
            ) : null}
          </div>
          <Segmented
            value={status}
            onChange={(next) => {
              setStatus(next)
              setOffset(0)
            }}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'complete', label: t('scanStatus.complete') },
              { value: 'partial', label: t('scanStatus.partial') },
              { value: 'failed', label: t('scanStatus.failed') }
            ]}
          />
          <select
            className="input sm"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value as typeof sort)
              setOffset(0)
            }}
            aria-label={t('common.filter')}
          >
            <option value="recent">{t('history.sortRecent')}</option>
            <option value="oldest">{t('history.sortOldest')}</option>
            <option value="score">{t('history.sortScore')}</option>
          </select>
          <div className="spacer" />
          <span className="tiny muted">{t('history.total', { count: total })}</span>
        </div>

        {loading ? (
          <div className="stack">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} height={54} />
            ))}
          </div>
        ) : error ? (
          <EmptyState
            icon={<IconRefresh size={22} />}
            title={t('error.loadFailed')}
            description={error}
            action={<button className="btn" onClick={() => void reload()}>{t('common.retry')}</button>}
          />
        ) : !data || data.items.length === 0 ? (
          <EmptyState
            icon={<IconClock size={26} />}
            title={t('history.emptyTitle')}
            description={t('history.emptyDesc')}
            action={
              <button className="btn primary" onClick={() => onNavigate({ name: 'new' })}>
                <IconPlus size={16} /> {t('new.analyze')}
              </button>
            }
          />
        ) : (
          <div className="table-wrap">
            <table className="table history-table">
              <thead>
                <tr>
                  <th>{t('common.domain')}</th>
                  <th>{t('common.date')}</th>
                  <th>{t('common.status')}</th>
                  <th>{t('history.scoreColumn')}</th>
                  <th>{t('history.techColumn')}</th>
                  <th>{t('results.findings')}</th>
                  <th>{t('results.duration')}</th>
                  <th>{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((scan) => (
                  <tr key={scan.id} className="clickable" onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })}>
                    <td>
                      <div className="mono small">{scan.domain}</div>
                      <div className="tiny muted">{scan.trigger === 'scheduled' ? t('trigger.scheduled') : t('trigger.manual')}</div>
                    </td>
                    <td className="tiny muted">{formatDateTime(scan.startedAt)}</td>
                    <td>
                      <Badge tone={scan.status === 'complete' ? 'ok' : scan.status === 'partial' ? 'warn' : scan.status === 'failed' ? 'danger' : 'info'}>
                        {t(`scanStatus.${scan.status}`)}
                      </Badge>
                    </td>
                    <td>
                      {scan.score !== null ? <ScoreRing value={scan.score} size={38} /> : <span className="muted">—</span>}
                    </td>
                    <td className="tiny">{scan.counts.technologies}</td>
                    <td className="tiny">{scan.counts.findings}</td>
                    <td className="tiny muted">{formatMs(scan.durationMs)}</td>
                    <td>
                      <div className="row gap-xs" onClick={(event) => event.stopPropagation()}>
                        <button className="btn icon sm ghost" title={t('history.view')} onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })}>
                          <IconExternal size={14} />
                        </button>
                        <button className="btn icon sm ghost" title={t('history.compare')} onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'compare' })}>
                          <IconRefresh size={14} />
                        </button>
                        <button className="btn icon sm ghost danger" title={t('history.delete')} onClick={() => setPendingDelete(scan)}>
                          <IconTrash size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE_SIZE ? (
          <div className="pagination">
            <button className="btn sm ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
              {t('common.previous')}
            </button>
            <span className="tiny muted">{t('common.page')} {currentPage} {t('common.of')} {pageCount}</span>
            <button
              className="btn sm ghost"
              disabled={offset + PAGE_SIZE >= total}
              onClick={() => setOffset(offset + PAGE_SIZE)}
            >
              {t('common.next')}
            </button>
          </div>
        ) : null}
      </Card>

      {pendingDelete ? (
        <Modal
          title={t('history.delete')}
          onClose={() => setPendingDelete(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setPendingDelete(null)}>
                {t('common.cancel')}
              </button>
              <button className="btn danger" onClick={() => void remove()}>
                {t('common.delete')}
              </button>
            </>
          }
        >
          <p>{t('common.confirmDelete')}</p>
          <p className="small muted">{pendingDelete.domain} · {formatDateTime(pendingDelete.startedAt)}</p>
        </Modal>
      ) : null}
    </div>
  )
}
