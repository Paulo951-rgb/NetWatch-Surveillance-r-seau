import type { ReactNode } from 'react'

export interface Slice {
  label: string
  value: number
  color: string
}

/** Anneau proportionnel en SVG pur, sans dépendance externe. */
export function Donut({
  slices,
  size = 168,
  thickness = 18,
  centerLabel,
  centerValue
}: {
  slices: Slice[]
  size?: number
  thickness?: number
  centerLabel?: ReactNode
  centerValue?: ReactNode
}): ReactNode {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0)
  const radius = size / 2 - thickness / 2 - 2
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return (
    <div className="donut" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--border)" strokeWidth={thickness} />
        {total > 0
          ? slices.map((slice) => {
              const length = (slice.value / total) * circumference
              const dash = `${Math.max(0, length - 2)} ${circumference - Math.max(0, length - 2)}`
              const element = (
                <circle
                  key={slice.label}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={-offset}
                  strokeLinecap="butt"
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
              )
              offset += length
              return element
            })
          : null}
      </svg>
      <div className="donut-center">
        <strong>{centerValue ?? total}</strong>
        {centerLabel ? <span>{centerLabel}</span> : null}
      </div>
    </div>
  )
}

export function BarList({
  data,
  empty
}: {
  data: { label: string; value: number; color?: string; hint?: string }[]
  empty?: ReactNode
}): ReactNode {
  const max = Math.max(1, ...data.map((entry) => entry.value))
  if (data.length === 0) return <div className="muted small">{empty ?? '—'}</div>
  return (
    <div className="bar-list">
      {data.map((entry) => (
        <div className="bar-row" key={entry.label}>
          <div className="bar-head">
            <span className="bar-label" title={entry.label}>{entry.label}</span>
            <span className="bar-value">{entry.value}{entry.hint ? <em>{entry.hint}</em> : null}</span>
          </div>
          <div className="bar-track">
            <span
              style={{ width: `${(entry.value / max) * 100}%`, background: entry.color ?? 'var(--accent)' }}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export function Timeline({
  items
}: {
  items: { id: string; at: number; title: string; detail?: string; tone?: string; onClick?: () => void }[]
}): ReactNode {
  if (items.length === 0) return <div className="muted small">—</div>
  return (
    <ol className="timeline">
      {items.map((item) => (
        <li key={item.id} className={item.onClick ? 'clickable' : ''} onClick={item.onClick}>
          <span className={`timeline-dot ${item.tone ?? ''}`} />
          <div className="timeline-body">
            <div className="timeline-head">
              <strong>{item.title}</strong>
              <time>{new Date(item.at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
            </div>
            {item.detail ? <div className="timeline-detail">{item.detail}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}
