import { useState, type ReactNode } from 'react'
import type { DatabaseIntegrity } from '@shared/types'
import type { DataStats } from '@shared/ipc'
import { useI18n } from '../i18n'
import { useSettings } from '../hooks/useSettings'
import { useAsync } from '../hooks/useAsync'
import { useToast } from '../hooks/useToast'
import {
  Badge,
  Card,
  CardHead,
  CopyButton,
  Modal,
  Note,
  PageHeader,
  Segmented,
  SettingRow,
  Skeleton,
  Switch
} from '../components/ui'
import { IconDatabase, IconFolder, IconRefresh, IconShield } from '../components/Icons'
import { formatBytes, formatDateTime } from '../lib/format'
import { cleanError } from '../lib/errors'

export default function Settings(): ReactNode {
  const { t } = useI18n()
  const toast = useToast()
  const { settings, update, reset } = useSettings()
  const { data: stats, loading: statsLoading, reload: reloadStats } = useAsync<DataStats>(
    () => window.internetdna.getDataStats(),
    []
  )
  const [integrity, setIntegrity] = useState<DatabaseIntegrity | null>(null)
  const [checking, setChecking] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)

  if (!settings) return <Skeleton height={400} />

  const save = async (patch: Record<string, unknown>): Promise<void> => {
    try {
      await update(patch)
      toast.push('success', t('settings.saved'))
    } catch (cause) {
      toast.push('error', t('settings.savedError'), cleanError(cause))
    }
  }

  const check = async (): Promise<void> => {
    setChecking(true)
    try {
      const result = await window.internetdna.checkDatabase()
      setIntegrity(result)
      toast.push(result.ok ? 'success' : 'error', result.ok ? t('settings.integrityOk') : t('settings.integrityError', { message: result.messages.join('; ') }))
    } catch (cause) {
      toast.push('error', cleanError(cause))
    } finally {
      setChecking(false)
    }
  }

  const backup = async (): Promise<void> => {
    try {
      const result = await window.internetdna.backupDatabase()
      toast.push('success', t('reports.success', { path: result.path }))
      void reloadStats()
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  const restore = async (): Promise<void> => {
    try {
      const result = await window.internetdna.restoreDatabase()
      if (result.restored) toast.push('success', result.message)
      else toast.push('info', result.message)
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  const wipe = async (): Promise<void> => {
    try {
      await window.internetdna.resetData()
      setResetOpen(false)
      toast.push('success', t('settings.resetDone'))
      void reloadStats()
    } catch (cause) {
      toast.push('error', cleanError(cause))
    }
  }

  return (
    <div className="page">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />

      <div className="grid two-col">
        <Card>
          <CardHead title={t('settings.language')} subtitle={t('settings.languageDesc')} />
          <SettingRow label={t('settings.language')}>
            <Segmented
              value={settings.language}
              onChange={(value) => void save({ language: value })}
              options={[
                { value: 'fr', label: 'Français' },
                { value: 'en', label: 'English' }
              ]}
            />
          </SettingRow>
          <SettingRow label={t('settings.theme')}>
            <Segmented
              value={settings.theme}
              onChange={(value) => void save({ theme: value })}
              options={[
                { value: 'dark', label: t('settings.themeDark') },
                { value: 'light', label: t('settings.themeLight') }
              ]}
            />
          </SettingRow>
          <SettingRow label={t('settings.minimizeToTray')}>
            <Switch
              checked={settings.startup.minimizeToTray}
              onChange={(value) => void save({ startup: { minimizeToTray: value } })}
            />
          </SettingRow>
        </Card>

        <Card>
          <CardHead title={t('settings.monitoringSection')} subtitle={t('monitoring.note')} />
          <SettingRow label={t('settings.monitoringEnabled')} description={t('settings.monitoringEnabledDesc')}>
            <Switch checked={settings.monitoring.enabled} onChange={(value) => void save({ monitoring: { enabled: value } })} />
          </SettingRow>
          <SettingRow label={t('settings.defaultInterval')}>
            <select
              className="input sm"
              value={settings.monitoring.defaultIntervalHours}
              onChange={(event) => void save({ monitoring: { defaultIntervalHours: Number(event.target.value) } })}
            >
              {[6, 12, 24, 48, 72, 168].map((hours) => (
                <option key={hours} value={hours}>{t('monitoring.intervalLabel', { hours })}</option>
              ))}
            </select>
          </SettingRow>
          <SettingRow label={t('settings.notifyChanges')}>
            <Switch
              checked={settings.monitoring.notifyOnChanges}
              onChange={(value) => void save({ monitoring: { notifyOnChanges: value } })}
            />
          </SettingRow>
          <SettingRow label={t('settings.notifySeverity')}>
            <select
              className="input sm"
              value={settings.monitoring.notifyOnSeverity}
              onChange={(event) => void save({ monitoring: { notifyOnSeverity: event.target.value } })}
            >
              <option value="info">{t('severity.info')}</option>
              <option value="low">{t('severity.low')}</option>
              <option value="medium">{t('severity.medium')}</option>
              <option value="high">{t('severity.high')}</option>
            </select>
          </SettingRow>
        </Card>
      </div>

      <Card>
        <CardHead title={t('settings.analysis')} />

        <SettingRow label={t('settings.timeout')} description={t('settings.timeoutDesc')}>
          <select
            className="input sm"
            value={settings.analysis.timeoutMs}
            onChange={(event) => void save({ analysis: { timeoutMs: Number(event.target.value) } })}
          >
            {[5000, 8000, 12000, 20000, 30000].map((value) => (
              <option key={value} value={value}>{value / 1000} s</option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('settings.maxBody')}>
          <select
            className="input sm"
            value={settings.analysis.maxBodyBytes}
            onChange={(event) => void save({ analysis: { maxBodyBytes: Number(event.target.value) } })}
          >
            {[512 * 1024, 1024 * 1024, 2 * 1024 * 1024, 4 * 1024 * 1024, 8 * 1024 * 1024].map((value) => (
              <option key={value} value={value}>{formatBytes(value)}</option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('settings.redirects')}>
          <select
            className="input sm"
            value={settings.analysis.followRedirects}
            onChange={(event) => void save({ analysis: { followRedirects: Number(event.target.value) } })}
          >
            {[0, 1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </SettingRow>
        <SettingRow label={t('settings.subdomains')} description={t('settings.subdomainsDesc')}>
          <Switch
            checked={settings.analysis.collectSubdomains}
            onChange={(value) => void save({ analysis: { collectSubdomains: value } })}
          />
        </SettingRow>
        <SettingRow label={t('settings.ipRdap')} description={t('infra.reliability')}>
          <Switch
            checked={settings.analysis.resolveIpRdap}
            onChange={(value) => void save({ analysis: { resolveIpRdap: value } })}
          />
        </SettingRow>
        <SettingRow label={t('settings.reverseDns')} description={t('settings.reverseDnsDesc')}>
          <Switch
            checked={settings.analysis.collectReverseDns}
            onChange={(value) => void save({ analysis: { collectReverseDns: value } })}
          />
        </SettingRow>
        <SettingRow label={t('settings.storeHeaders')} description={t('settings.storeHeadersDesc')}>
          <Switch
            checked={settings.privacy.storeRawHeaders}
            onChange={(value) => void save({ privacy: { storeRawHeaders: value } })}
          />
        </SettingRow>
      </Card>

      <Card>
        <CardHead
          title={t('settings.data')}
          subtitle={stats ? `${formatBytes(stats.databaseSizeBytes)} · ${stats.scans} ${t('history.scans').toLowerCase()}` : undefined}
          actions={
            <>
              <button className="btn icon sm ghost" onClick={() => void reloadStats()} title={t('common.refresh')}>
                <IconRefresh size={14} />
              </button>
              <button className="btn icon sm ghost" onClick={() => void window.internetdna.openLogs()} title={t('settings.openLogs')}>
                <IconFolder size={14} />
              </button>
            </>
          }
        />
        {statsLoading || !stats ? (
          <Skeleton height={80} />
        ) : (
          <>
            <div className="info-row">
              <span className="info-label">{t('settings.databasePath')}</span>
              <span className="info-value row gap-sm center">
                <span className="mono tiny break">{stats.databasePath}</span>
                <CopyButton value={stats.databasePath} label={t('common.copy')} />
              </span>
            </div>
            <div className="data-grid">
              <div><span className="tiny muted">{t('dashboard.totalDomains')}</span><strong>{stats.domains}</strong></div>
              <div><span className="tiny muted">{t('dashboard.totalScans')}</span><strong>{stats.scans}</strong></div>
              <div><span className="tiny muted">{t('dashboard.totalTechnologies')}</span><strong>{stats.technologies}</strong></div>
              <div><span className="tiny muted">{t('dashboard.totalCertificates')}</span><strong>{stats.certificates}</strong></div>
              <div><span className="tiny muted">{t('dashboard.totalFindings')}</span><strong>{stats.findings}</strong></div>
              <div><span className="tiny muted">{t('settings.databaseSize')}</span><strong>{formatBytes(stats.databaseSizeBytes)}</strong></div>
            </div>
            {stats.oldestScanAt ? (
              <p className="tiny muted">{t('common.date')} : {formatDateTime(stats.oldestScanAt)}</p>
            ) : null}
          </>
        )}

        <div className="row gap-sm wrap" style={{ marginTop: 14 }}>
          <button className="btn sm" onClick={() => void check()} disabled={checking}>
            <IconShield size={14} /> {checking ? t('common.loading') : t('settings.checkIntegrity')}
          </button>
          <button className="btn sm" onClick={() => void backup()}>
            <IconDatabase size={14} /> {t('settings.backup')}
          </button>
          <button className="btn sm" onClick={() => void restore()}>
            <IconRefresh size={14} /> {t('settings.restore')}
          </button>
          <button className="btn sm" onClick={() => void window.internetdna.openDataFolder()}>
            <IconFolder size={14} /> {t('settings.openData')}
          </button>
          <div className="spacer" />
          <button className="btn sm danger" onClick={() => setResetOpen(true)}>
            {t('settings.resetData')}
          </button>
        </div>

        {integrity ? (
          <div className={`alert ${integrity.ok ? 'ok' : 'danger'}`} style={{ marginTop: 12 }}>
            <IconShield size={16} />
            <div>
              <strong>{integrity.ok ? t('settings.integrityOk') : t('settings.integrityError', { message: integrity.messages.join('; ') })}</strong>
              <p className="tiny muted">
                {formatBytes(integrity.sizeBytes)} · {integrity.pageCount} pages · schéma v{integrity.schemaVersion}
              </p>
            </div>
          </div>
        ) : null}

        <Note>{t('about.dataText')}</Note>
      </Card>

      <div className="row gap-sm">
        <button className="btn ghost sm" onClick={() => void reset().then(() => toast.push('success', t('settings.saved')))}>
          {t('common.reset')}
        </button>
        <Badge tone="neutral">InternetDNA v1.0</Badge>
      </div>

      {resetOpen ? (
        <Modal
          title={t('settings.resetData')}
          onClose={() => setResetOpen(false)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setResetOpen(false)}>{t('common.cancel')}</button>
              <button className="btn danger" onClick={() => void wipe()}>{t('common.confirm')}</button>
            </>
          }
        >
          <p>{t('settings.resetWarning')}</p>
        </Modal>
      ) : null}
    </div>
  )
}
