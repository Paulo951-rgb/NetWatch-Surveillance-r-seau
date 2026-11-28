import type { ReactNode } from 'react'
import { useI18n } from '../i18n'
import { useAsync } from '../hooks/useAsync'
import { Badge, Card, CardHead, CopyButton, InfoRow, PageHeader, Skeleton } from '../components/ui'
import { IconFingerprint, IconFolder, IconShield } from '../components/Icons'
import { formatDateTime } from '../lib/format'

export default function About(): ReactNode {
  const { t } = useI18n()
  const { data: info } = useAsync(() => window.internetdna.getAppInfo(), [])

  return (
    <div className="page">
      <PageHeader title={t('about.title')} subtitle={t('app.description')} />

      <Card className="about-hero">
        <div className="about-mark">
          <IconFingerprint size={42} />
        </div>
        <div className="about-head">
          <h2>
            Internet<span>DNA</span>
          </h2>
          <p>{t('about.mission')}</p>
          <div className="row gap-sm wrap">
            <Badge tone="violet">{t('app.tagline')}</Badge>
            <Badge tone="ok">{t('app.footer')}</Badge>
            {info ? <Badge tone="neutral">v{info.version}</Badge> : null}
          </div>
        </div>
      </Card>

      <div className="grid two-col">
        <Card>
          <CardHead title={t('about.passiveTitle')} />
          <p className="small">{t('about.passive')}</p>
        </Card>
        <Card>
          <CardHead title={t('about.sourcesTitle')} />
          <p className="small">{t('about.sourcesList')}</p>
        </Card>
        <Card>
          <CardHead title={t('about.limitsTitle')} />
          <p className="small">{t('about.limits')}</p>
        </Card>
        <Card>
          <CardHead title={t('about.scoreTitle')} />
          <p className="small">{t('about.scoreText')}</p>
        </Card>
      </div>

      <Card>
        <CardHead title={t('about.version')} subtitle={info ? `${info.name} ${info.version}` : undefined} />
        {!info ? (
          <Skeleton height={140} />
        ) : (
          <>
            <div className="info-grid">
              <InfoRow label="Electron" value={info.electron} />
              <InfoRow label="Node.js" value={info.node} />
              <InfoRow label="Chromium" value={info.chrome} />
              <InfoRow label="Plateforme" value={`${info.platform} ${info.arch}`} />
              <InfoRow label="Schéma SQLite" value={`v${info.schemaVersion}`} />
              <InfoRow label="Démarré le" value={formatDateTime(info.startedAt)} />
            </div>
            <div className="path-row">
              <span className="tiny muted">{t('settings.databasePath')}</span>
              <code className="mono tiny break">{info.databasePath}</code>
              <CopyButton value={info.databasePath} label={t('common.copy')} />
            </div>
            <div className="path-row">
              <span className="tiny muted">{t('settings.openLogs')}</span>
              <code className="mono tiny break">{info.logPath}</code>
              <CopyButton value={info.logPath} label={t('common.copy')} />
            </div>
          </>
        )}
      </Card>

      <Card>
        <CardHead title={t('about.dataTitle')} />
        <p className="small">{t('about.dataText')}</p>
        <div className="row gap-sm wrap">
          <button className="btn sm" onClick={() => void window.internetdna.openDataFolder()}>
            <IconFolder size={14} /> {t('settings.openData')}
          </button>
          <button className="btn sm" onClick={() => void window.internetdna.openLogs()}>
            <IconShield size={14} /> {t('settings.openLogs')}
          </button>
        </div>
        <p className="tiny muted">{t('about.disclaimer')}</p>
      </Card>
    </div>
  )
}
