import { useState, type ReactNode } from 'react'
import type { MonitoringEntry } from '@shared/types'
import { normalizeTarget } from '@shared/target'
import type { Route } from '../components/layout'
import { useI18n } from '../i18n'
import { useAsync } from '../hooks/useAsync'
import { useSettings } from '../hooks/useSettings'
import { useToast } from '../hooks/useToast'
import {
  Badge,
  Card,
  EmptyState,
  Modal,
  Note,
  PageHeader,
  ScoreRing,
  SettingRow,
  Skeleton,
  Switch
} from '../components/ui'
import { IconPlay, IconPlus, IconShield, IconTrash } from '../components/Icons'
import { formatDateTime } from '../lib/format'
import { cleanError } from '../lib/errors'

const INTERVALS = [6, 12, 24, 48, 72, 168]

export default function Monitoring({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t } = useI18n()
  const toast = useToast()
  const { settings, update } = useSettings()
  const { data: entries, loading, reload } = useAsync(() => window.internetdna.listMonitoring(), [])
  const [open, setOpen] = useState(false)
  const [domain, setDomain] = useState('')
  const [interval, setInterval] = useState(settings?.monitoring.defaultIntervalHours ?? 24)
  const [notify, setNotify] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<number | null>(null)
  const [pendingRemove, setPendingRemove] = useState<MonitoringEntry | null>(null)

  const add = async (): Promise<void> => {
    setError(null)
    const check = normalizeTarget(domain)
    if (!check.ok) {
      setError(t(`targetError.${check.code}`))
      return
    }
    try {
      await window.internetdna.addMonitoring({ domain: check.target.host, intervalHours: interval, notify })
      toast.push('success', t('monitoring.added'))
      setOpen(false)
      setDomain('')
      void reload()
    } catch (cause) {
      setError(cleanError(cause))
    }
  }

  const patch = async (
    entry: MonitoringEntry,
    changes: Partial<{ enabled: boolean; intervalHours: number; notify: boolean }>
  ): Promise<void> => {
    try {
      await window.internetdna.updateMonitoring({ id: entry.id, ...changes })
      void reload()
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  const runNow = async (entry: MonitoringEntry): Promise<void> => {
    setBusy(entry.id)
    try {
      const detail = await window.internetdna.runMonitoring(entry.id)
      onNavigate({ name: 'scan', id: detail.id, tab: 'overview' })
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setBusy(null)
      void reload()
    }
  }

  const remove = async (): Promise<void> => {
    if (!pendingRemove) return
    try {
      await window.internetdna.removeMonitoring(pendingRemove.id)
      toast.push('success', t('monitoring.removed'))
      setPendingRemove(null)
      void reload()
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  return (
    <div className="page">
      <PageHeader
        title={t('monitoring.title')}
        subtitle={t('monitoring.subtitle')}
        actions={
          <button className="btn primary" onClick={() => setOpen(true)}>
            <IconPlus size={16} /> {t('monitoring.add')}
          </button>
        }
      />

      <Card>
        <SettingRow label={t('monitoring.globalEnabled')} description={t('monitoring.globalEnabledDesc')}>
          <Switch
            checked={settings?.monitoring.enabled ?? false}
            onChange={(value) =>
              void update({ monitoring: { enabled: value } }).then(() => toast.push('success', t('settings.saved')))
            }
          />
        </SettingRow>
        <SettingRow label={t('settings.notifySeverity')} description={t('settings.notifyChanges')}>
          <select
            className="input sm"
            value={settings?.monitoring.notifyOnSeverity ?? 'high'}
            onChange={(event) =>
              void update({ monitoring: { notifyOnSeverity: event.target.value } }).then(() =>
                toast.push('success', t('settings.saved'))
              )
            }
          >
            <option value="info">{t('severity.info')}</option>
            <option value="low">{t('severity.low')}</option>
            <option value="medium">{t('severity.medium')}</option>
            <option value="high">{t('severity.high')}</option>
          </select>
        </SettingRow>
      </Card>

      {loading ? (
        <div className="stack">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} height={72} />
          ))}
        </div>
      ) : !entries || entries.length === 0 ? (
        <EmptyState
          icon={<IconShield size={28} />}
          title={t('monitoring.emptyTitle')}
          description={t('monitoring.emptyDesc')}
          action={
            <button className="btn primary" onClick={() => setOpen(true)}>
              <IconPlus size={16} /> {t('monitoring.add')}
            </button>
          }
        />
      ) : (
        <Card>
          <div className="monitoring-head">
            <span className="tiny muted">{t('monitoring.count', { count: entries.length })}</span>
            <span className="spacer" />
            <span className="tiny muted">{t('monitoring.note')}</span>
          </div>
          <div className="monitoring-list">
            {entries.map((entry) => (
              <div key={entry.id} className={`monitoring-row${entry.enabled ? '' : ' disabled'}`}>
                <div className="monitoring-main">
                  <div className="row gap-sm center">
                    <span className={`dot-ok ${entry.enabled ? '' : 'off'}`} />
                    <button className="monitoring-domain" onClick={() => entry.lastScanId && onNavigate({ name: 'scan', id: entry.lastScanId, tab: 'overview' })}>
                      {entry.domain}
                    </button>
                    {entry.lastStatus ? (
                      <Badge tone={entry.lastStatus === 'complete' ? 'ok' : entry.lastStatus === 'partial' ? 'warn' : 'danger'}>
                        {t(`scanStatus.${entry.lastStatus}`)}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="tiny muted">
                    {t('monitoring.lastRun')} : {entry.lastRunAt ? formatDateTime(entry.lastRunAt) : t('common.never')} ·{' '}
                    {t('monitoring.nextRun')} : {entry.enabled && entry.nextRunAt ? formatDateTime(entry.nextRunAt) : '—'}
                  </div>
                </div>

                <div className="monitoring-score">
                  {entry.lastScore !== null ? <ScoreRing value={entry.lastScore} size={40} /> : <span className="muted small">—</span>}
                </div>

                <div className="monitoring-controls">
                  <select
                    className="input xs"
                    value={entry.intervalHours}
                    onChange={(event) => void patch(entry, { intervalHours: Number(event.target.value) })}
                    aria-label={t('monitoring.interval')}
                  >
                    {INTERVALS.map((value) => (
                      <option key={value} value={value}>{value} h</option>
                    ))}
                  </select>
                  <Switch checked={entry.notify} onChange={(value) => void patch(entry, { notify: value })} />
                  <Switch checked={entry.enabled} onChange={(value) => void patch(entry, { enabled: value })} />
                  <button className="btn icon sm ghost" onClick={() => void runNow(entry)} disabled={busy === entry.id} title={t('monitoring.runNow')}>
                    {busy === entry.id ? <span className="spinner xs" /> : <IconPlay size={14} />}
                  </button>
                  <button className="btn icon sm ghost danger" onClick={() => setPendingRemove(entry)} title={t('monitoring.remove')}>
                    <IconTrash size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
          <Note>{t('monitoring.note')}</Note>
        </Card>
      )}

      {open ? (
        <Modal
          title={t('monitoring.addTitle')}
          onClose={() => setOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</button>
              <button className="btn primary" onClick={() => void add()}>{t('common.add')}</button>
            </>
          }
        >
          <label className="field">
            <span className="field-label">{t('monitoring.domainLabel')}</span>
            <input
              className="input"
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              placeholder="exemple.fr"
              autoFocus
            />
          </label>
          <label className="field">
            <span className="field-label">{t('monitoring.interval')}</span>
            <select className="input" value={interval} onChange={(event) => setInterval(Number(event.target.value))}>
              {INTERVALS.map((value) => (
                <option key={value} value={value}>{t('monitoring.intervalLabel', { hours: value })}</option>
              ))}
            </select>
          </label>
          <div style={{ marginTop: 8 }}>
            <Switch checked={notify} onChange={setNotify} label={t('monitoring.notify')} />
          </div>
          {error ? <div className="form-error">{error}</div> : null}
          <Note>{t('monitoring.note')}</Note>
        </Modal>
      ) : null}

      {pendingRemove ? (
        <Modal
          title={t('monitoring.remove')}
          onClose={() => setPendingRemove(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setPendingRemove(null)}>{t('common.cancel')}</button>
              <button className="btn danger" onClick={() => void remove()}>{t('common.delete')}</button>
            </>
          }
        >
          <p>{t('common.confirmDelete')}</p>
          <p className="small muted">{pendingRemove.domain}</p>
        </Modal>
      ) : null}
    </div>
  )
}
