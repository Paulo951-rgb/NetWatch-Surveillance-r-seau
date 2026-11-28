import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Confidence, Severity, SourceReport } from '@shared/types'
import { useI18n } from '../i18n'
import { IconInfo, IconX } from './Icons'

export type Tone = 'neutral' | 'ok' | 'warn' | 'danger' | 'info' | 'accent' | 'violet'

export function Card({
  children,
  className = '',
  hover = false
}: {
  children: ReactNode
  className?: string
  hover?: boolean
}): ReactNode {
  return <section className={`card${hover ? ' hover' : ''} ${className}`.trim()}>{children}</section>
}

export function CardHead({
  title,
  subtitle,
  actions
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
}): ReactNode {
  return (
    <div className="card-head">
      <div>
        <h3>{title}</h3>
        {subtitle ? <div className="sub">{subtitle}</div> : null}
      </div>
      {actions ? <div className="row gap-sm">{actions}</div> : null}
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  actions,
  eyebrow
}: {
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
}): ReactNode {
  return (
    <header className="page-header">
      <div>
        {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {actions ? <div className="row gap-sm wrap">{actions}</div> : null}
    </header>
  )
}

export function SectionTitle({
  title,
  hint,
  actions
}: {
  title: ReactNode
  hint?: ReactNode
  actions?: ReactNode
}): ReactNode {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        {hint ? <div className="hint">{hint}</div> : null}
      </div>
      {actions ? <div className="row gap-sm">{actions}</div> : null}
    </div>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }): ReactNode {
  return <span className={`badge ${tone}`}>{children}</span>
}

export function Dot({ tone = 'neutral' }: { tone?: Tone }): ReactNode {
  return <span className={`status-dot ${tone}`} />
}

export function SeverityBadge({ severity }: { severity: Severity }): ReactNode {
  const { t } = useI18n()
  const tone: Tone = severity === 'high' ? 'danger' : severity === 'medium' ? 'warn' : severity === 'low' ? 'info' : 'neutral'
  return <Badge tone={tone}>{t(`severity.${severity}`)}</Badge>
}

export function ConfidenceBadge({ confidence }: { confidence: Confidence }): ReactNode {
  const { t } = useI18n()
  const tone: Tone = confidence === 'high' ? 'ok' : confidence === 'medium' ? 'info' : 'neutral'
  return <Badge tone={tone}>{t(`confidence.${confidence}`)}</Badge>
}

export function SourceBadge({ state }: { state: SourceReport['state'] }): ReactNode {
  const { t } = useI18n()
  const tone: Tone = state === 'ok' ? 'ok' : state === 'disabled' ? 'neutral' : 'danger'
  return <Badge tone={tone}>{t(`sources.state.${state}`)}</Badge>
}

export function StatCard({
  label,
  value,
  icon,
  tone = 'accent',
  footer
}: {
  label: string
  value: ReactNode
  icon: ReactNode
  tone?: 'accent' | 'ok' | 'warn' | 'danger' | 'violet'
  footer?: ReactNode
}): ReactNode {
  return (
    <div className="card stat">
      <div className="stat-top">
        <span className="stat-label">{label}</span>
        <span className={`stat-icon ${tone}`}>{icon}</span>
      </div>
      <div className="stat-value">{value}</div>
      {footer ? <div className="stat-foot">{footer}</div> : null}
    </div>
  )
}

export function Switch({
  checked,
  onChange,
  label,
  disabled = false
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label?: ReactNode
  disabled?: boolean
}): ReactNode {
  return (
    <label className="switch" aria-disabled={disabled}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <span className="switch-track" />
      {label ? <span className="switch-label">{label}</span> : null}
    </label>
  )
}

export function SettingRow({
  label,
  description,
  children,
  wide = false
}: {
  label: ReactNode
  description?: ReactNode
  children: ReactNode
  wide?: boolean
}): ReactNode {
  return (
    <div className="setting-row">
      <div>
        <div className="label">{label}</div>
        {description ? <div className="desc">{description}</div> : null}
      </div>
      <div className={`control${wide ? ' wide' : ''}`}>{children}</div>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false
}: {
  icon: ReactNode
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  compact?: boolean
}): ReactNode {
  return (
    <div className={`empty${compact ? ' compact' : ''}`}>
      <div className="empty-icon">{icon}</div>
      <h4>{title}</h4>
      {description ? <p>{description}</p> : null}
      {action ? <div className="empty-action">{action}</div> : null}
    </div>
  )
}

export function ProgressBar({ value, thin = false }: { value: number; thin?: boolean }): ReactNode {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0))
  return (
    <div className={`progress${thin ? ' thin' : ''}`} role="progressbar" aria-valuenow={clamped}>
      <span style={{ width: `${clamped}%` }} />
    </div>
  )
}

export function Skeleton({ height = 16, width = '100%' }: { height?: number; width?: string | number }): ReactNode {
  return <div className="skeleton" style={{ height, width }} />
}

export function Modal({
  title,
  children,
  footer,
  onClose,
  wide = false
}: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  wide?: boolean
}): ReactNode {
  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="btn icon sm ghost" onClick={onClose} aria-label="Fermer">
            <IconX size={16} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </>
  )
}

export function Tabs<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: ReactNode; count?: number }[]
  onChange: (value: T) => void
}): ReactNode {
  return (
    <div className="tabs" role="tablist">
      {options.map((option) => (
        <button
          key={option.value}
          role="tab"
          aria-selected={value === option.value}
          className={`tab${value === option.value ? ' active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
          {option.count !== undefined ? <span className="tab-count">{option.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange
}: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
}): ReactNode {
  return (
    <div className="btn-group">
      {options.map((option) => (
        <button key={option.value} className={value === option.value ? 'active' : ''} onClick={() => onChange(option.value)} type="button">
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Field({
  label,
  hint,
  children,
  htmlFor
}: {
  label: ReactNode
  hint?: ReactNode
  children: ReactNode
  htmlFor?: string
}): ReactNode {
  return (
    <label className="field" htmlFor={htmlFor}>
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  )
}

export function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' }): ReactNode {
  return (
    <div className={`note ${tone}`}>
      <IconInfo size={15} />
      <div>{children}</div>
    </div>
  )
}

export function InfoRow({ label, value }: { label: ReactNode; value: ReactNode }): ReactNode {
  return (
    <div className="info-row">
      <span className="info-label">{label}</span>
      <span className="info-value">{value ?? '—'}</span>
    </div>
  )
}

export function CopyButton({ value, label }: { value: string; label: string }): ReactNode {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="btn icon sm ghost"
      title={label}
      aria-label={label}
      onClick={() => {
        void navigator.clipboard.writeText(value).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }}
    >
      <span className="tiny">{copied ? '✓' : '⧉'}</span>
    </button>
  )
}

export function ScoreRing({ value, size = 132, label }: { value: number | null; size?: number; label?: ReactNode }): ReactNode {
  const radius = size / 2 - 9
  const circumference = 2 * Math.PI * radius
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value))
  const tone = value === null ? 'neutral' : clamped >= 85 ? 'excellent' : clamped >= 65 ? 'good' : clamped >= 40 ? 'fair' : 'poor'
  return (
    <div className={`score-ring ${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} className="ring-track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className="ring-value"
          strokeDasharray={circumference}
          strokeDashoffset={circumference - (clamped / 100) * circumference}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-label">
        <strong>{value === null ? '—' : value}</strong>
        {label ? <span>{label}</span> : null}
      </div>
    </div>
  )
}

export function MiniBar({ value, tone = 'accent' }: { value: number | null; tone?: Tone }): ReactNode {
  return (
    <div className={`mini-bar ${tone}`}>
      <span style={{ width: `${Math.max(0, Math.min(100, value ?? 0))}%` }} />
    </div>
  )
}

export function useUniqueId(prefix: string): string {
  const id = useId()
  return `${prefix}-${id.replace(/:/g, '')}`
}

export function useElementWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setWidth(entry.contentRect.width)
    })
    observer.observe(element)
    setWidth(element.clientWidth)
    return () => observer.disconnect()
  }, [])
  return [ref, width]
}
