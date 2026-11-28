import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AnalysisProgress, ScanSummary } from '@shared/types'
import { normalizeTarget } from '@shared/target'
import type { Route } from '../components/layout'
import { useI18n } from '../i18n'
import { useAsync, useInterval } from '../hooks/useAsync'
import { Card, CardHead, EmptyState, Note, PageHeader, ProgressBar } from '../components/ui'
import { IconAlert, IconCheck, IconPlay, IconSearch, IconTarget } from '../components/Icons'
import { formatDateTime } from '../lib/format'
import { cleanError } from '../lib/errors'

const PHASES: AnalysisProgress['phase'][] = [
  'prepare',
  'dns',
  'registration',
  'tls',
  'http',
  'subdomains',
  'infrastructure',
  'analysis',
  'persist'
]

const EXAMPLES = ['example.com', 'https://github.com', 'https://www.cloudflare.com', 'https://www.wikipedia.org']

export default function NewAnalysis({ onNavigate }: { onNavigate: (route: Route) => void }): ReactNode {
  const { t } = useI18n()
  const [input, setInput] = useState(() => sessionStorage.getItem('internetdna.prefill') ?? '')
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState<AnalysisProgress | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const inputRef = useRef<HTMLInputElement | null>(null)
  const { data: recent, reload } = useAsync(() => window.internetdna.listScans({ limit: 5 }), [])

  useEffect(() => {
    sessionStorage.removeItem('internetdna.prefill')
    inputRef.current?.focus()
  }, [])

  useEffect(() => window.internetdna.onProgress(setProgress), [])
  useInterval(() => setNow(Date.now()), running ? 500 : null)

  const validation = useMemo(() => (input.trim() ? normalizeTarget(input) : null), [input])
  const clientError =
    validation && !validation.ok ? t(`targetError.${validation.code}`) : null

  const start = async (): Promise<void> => {
    setError(null)
    const trimmed = input.trim()
    if (!trimmed) {
      setError(t('targetError.empty'))
      return
    }
    const check = normalizeTarget(trimmed)
    if (!check.ok) {
      setError(t(`targetError.${check.code}`))
      return
    }
    setRunning(true)
    setProgress(null)
    setStartedAt(Date.now())
    try {
      const detail = await window.internetdna.startAnalysis(trimmed)
      onNavigate({ name: 'scan', id: detail.id, tab: 'overview' })
    } catch (cause) {
      setError(cleanError(cause))
      void reload()
    } finally {
      setRunning(false)
      setProgress(null)
    }
  }

  const currentIndex = progress ? PHASES.indexOf(progress.phase) : -1
  const elapsed = startedAt ? Math.max(0, now - startedAt) : 0

  return (
    <div className="page">
      <PageHeader title={t('new.title')} subtitle={t('new.subtitle')} eyebrow={t('app.tagline')} />

      <Card className="analyze-card">
        <form
          className="analyze-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (!running) void start()
          }}
        >
          <div className="analyze-input-wrap">
            <span className="analyze-icon">
              <IconTarget size={20} />
            </span>
            <input
              ref={inputRef}
              className="analyze-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={t('new.placeholder')}
              aria-label={t('new.inputLabel')}
              disabled={running}
              spellCheck={false}
              autoComplete="off"
            />
            <button className="btn primary analyze-submit" type="submit" disabled={running || Boolean(clientError)}>
              {running ? <span className="spinner sm" /> : <IconPlay size={16} />}
              {running ? t('new.analyzing') : t('new.analyze')}
            </button>
          </div>
          {clientError && !running ? <div className="form-error">{clientError}</div> : null}
          {error ? (
            <div className="alert danger">
              <IconAlert size={16} />
              <div>
                <strong>{t('new.errorTitle')}</strong>
                <p>{error}</p>
              </div>
            </div>
          ) : null}
          <div className="row gap-sm wrap examples-row">
            <span className="tiny muted">{t('new.examples')} :</span>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                className="chip"
                onClick={() => setInput(example)}
                disabled={running}
              >
                {example}
              </button>
            ))}
          </div>
        </form>

        {running ? (
          <div className="progress-panel">
            <div className="progress-head">
              <div>
                <span className="eyebrow">{t('progress.stepOf', { current: progress?.completed ?? 0, total: progress?.total ?? 9 })}</span>
                <h3>{progress ? t(`progress.${progress.phase}`) : t('progress.prepare')}</h3>
                <p className="small muted">{progress?.detail ?? t('progress.wait')}</p>
              </div>
              <div className="progress-side">
                <strong>{progress?.percent ?? 0} %</strong>
                <span className="tiny muted">
                  {t('progress.elapsed')} {(elapsed / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s
                </span>
              </div>
            </div>
            <ProgressBar value={progress?.percent ?? 0} />
            <ol className="phase-list">
              {PHASES.map((phase, index) => {
                const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'pending'
                return (
                  <li key={phase} className={`phase ${state}`}>
                    <span className="phase-dot">
                      {state === 'done' ? <IconCheck size={12} /> : state === 'current' ? <span className="spinner xs" /> : index + 1}
                    </span>
                    <span>{t(`progress.${phase}`)}</span>
                  </li>
                )
              })}
            </ol>
            <Note>{t('new.estimated')}</Note>
          </div>
        ) : null}
      </Card>

      <div className="grid two-col">
        <Card>
          <CardHead title={t('new.recent')} />
          {!recent || recent.items.length === 0 ? (
            <EmptyState compact icon={<IconSearch size={20} />} title={t('new.noRecent')} />
          ) : (
            <div className="scan-list">
              {recent.items.map((scan: ScanSummary) => (
                <button
                  key={scan.id}
                  className="scan-row"
                  onClick={() => onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })}
                >
                  <span className="scan-row-main">
                    <span className="scan-domain">{scan.domain}</span>
                    <span className="scan-meta">
                      {formatDateTime(scan.startedAt)} · {t(`scanStatus.${scan.status}`)}
                    </span>
                  </span>
                  <span className="scan-score">{scan.score !== null ? `${scan.score}/100` : '—'}</span>
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHead title={t('about.passiveTitle')} />
          <div className="stack">
            <p className="small">{t('new.scopeNote')}</p>
            <Note>{t('new.limitNote')}</Note>
            <p className="tiny muted">{t('about.disclaimer')}</p>
          </div>
        </Card>
      </div>
    </div>
  )
}
