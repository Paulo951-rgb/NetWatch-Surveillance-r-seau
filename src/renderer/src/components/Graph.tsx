import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from 'react'
import type { GraphData, NodeCategory } from '@shared/types'
import { layoutGraph } from '@shared/graph-layout'
import { useI18n } from '../i18n'

export const NODE_COLORS: Record<NodeCategory, string> = {
  domain: '#38bdf8',
  subdomain: '#7dd3fc',
  ip: '#a78bfa',
  asn: '#c4b5fd',
  'dns-provider': '#34d399',
  hosting: '#fbbf24',
  cdn: '#c084fc',
  certificate: '#22d3ee',
  service: '#f472b6',
  technology: '#94a3b8'
}

const CATEGORY_ORDER: NodeCategory[] = [
  'domain',
  'subdomain',
  'ip',
  'asn',
  'dns-provider',
  'hosting',
  'cdn',
  'certificate',
  'service',
  'technology'
]

const VIEW_WIDTH = 1000
const VIEW_HEIGHT = 620

interface GraphProps {
  data: GraphData
  onSelect?: (nodeId: string | null) => void
  selectedId?: string | null
  height?: number
}

/** Carte SVG interactive : zoom, déplacement, filtrage, sélection, export. */
export function GraphView({ data, onSelect, selectedId = null, height = 560 }: GraphProps): ReactNode {
  const { t } = useI18n()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [hidden, setHidden] = useState<Set<NodeCategory>>(new Set())
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [query, setQuery] = useState('')
  const [internalSelected, setInternalSelected] = useState<string | null>(null)
  const dragState = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 })

  const selected = selectedId ?? internalSelected

  const visible = useMemo(() => {
    const nodes = data.nodes.filter((node) => !hidden.has(node.category))
    const ids = new Set(nodes.map((node) => node.id))
    return {
      nodes,
      edges: data.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
    }
  }, [data, hidden])

  const layout = useMemo(() => layoutGraph(visible, VIEW_WIDTH, VIEW_HEIGHT), [visible])
  const lowerQuery = query.trim().toLowerCase()
  const matches = (label: string): boolean => lowerQuery.length > 0 && label.toLowerCase().includes(lowerQuery)

  const counts = useMemo(() => {
    const map = new Map<NodeCategory, number>()
    for (const node of data.nodes) map.set(node.category, (map.get(node.category) ?? 0) + 1)
    return map
  }, [data])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const handler = (event: WheelEvent): void => {
      event.preventDefault()
      setZoom((current) => Math.min(4, Math.max(0.35, current * (event.deltaY < 0 ? 1.12 : 0.89))))
    }
    element.addEventListener('wheel', handler, { passive: false })
    return () => element.removeEventListener('wheel', handler)
  }, [])

  const select = (id: string | null): void => {
    setInternalSelected(id)
    onSelect?.(id)
  }

  const startDrag = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (event.button !== 0) return
    dragState.current = { active: true, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!dragState.current.active) return
    const dx = event.clientX - dragState.current.x
    const dy = event.clientY - dragState.current.y
    dragState.current = { active: true, x: event.clientX, y: event.clientY }
    setPan((current) => ({ x: current.x + dx, y: current.y + dy }))
  }

  const endDrag = (): void => {
    dragState.current.active = false
  }

  const resetView = (): void => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  const toggleCategory = (category: NodeCategory): void => {
    setHidden((current) => {
      const next = new Set(current)
      if (next.has(category)) next.delete(category)
      else next.add(category)
      return next
    })
  }

  const download = (blob: Blob, extension: string): void => {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `internetdna-carte.${extension}`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  const exportSvg = (): void => {
    const svg = svgRef.current
    if (!svg) return
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(VIEW_WIDTH))
    clone.setAttribute('height', String(VIEW_HEIGHT))
    const group = clone.querySelector('g[data-graph-root]')
    group?.setAttribute('transform', '')
    download(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }), 'svg')
  }

  const exportPng = (): void => {
    const svg = svgRef.current
    if (!svg) return
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(VIEW_WIDTH))
    clone.setAttribute('height', String(VIEW_HEIGHT))
    clone.querySelector('g[data-graph-root]')?.setAttribute('transform', '')
    const svgText = new XMLSerializer().serializeToString(clone)
    const image = new Image()
    image.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = VIEW_WIDTH * 2
      canvas.height = VIEW_HEIGHT * 2
      const context = canvas.getContext('2d')
      if (!context) return
      context.fillStyle = '#070c15'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      canvas.toBlob((blob) => {
        if (blob) download(blob, 'png')
      }, 'image/png')
    }
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`
  }

  const selectedNode = data.nodes.find((node) => node.id === selected) ?? null
  const selectedEdges = selected
    ? data.edges.filter((edge) => edge.source === selected || edge.target === selected)
    : []
  const nodeLabel = (id: string): string => data.nodes.find((node) => node.id === id)?.label ?? id

  return (
    <div className="graph-shell">
      <div className="graph-toolbar">
        <input
          className="input sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('map.searchNode')}
          aria-label={t('map.searchNode')}
        />
        <div className="btn-group">
          <button className="btn icon sm ghost" onClick={() => setZoom((z) => Math.min(4, z * 1.2))} title={t('map.zoomIn')} aria-label={t('map.zoomIn')}>
            +
          </button>
          <button className="btn icon sm ghost" onClick={() => setZoom((z) => Math.max(0.35, z / 1.2))} title={t('map.zoomOut')} aria-label={t('map.zoomOut')}>
            −
          </button>
          <button className="btn sm ghost" onClick={resetView}>
            {t('map.resetView')}
          </button>
        </div>
        <div className="spacer" />
        <button className="btn sm ghost" onClick={exportSvg}>
          SVG
        </button>
        <button className="btn sm ghost" onClick={exportPng}>
          PNG
        </button>
      </div>

      <div className="graph-body">
        <div className="graph-canvas" ref={containerRef} style={{ height }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
            width="100%"
            height="100%"
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerLeave={endDrag}
            onPointerCancel={endDrag}
            className={dragState.current.active ? 'dragging' : ''}
            role="img"
            aria-label={t('map.title')}
          >
            <g data-graph-root transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
              {layout.edges.map(({ edge, from, to }) => (
                <line
                  key={edge.id}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  className={`graph-edge${selected && (edge.source === selected || edge.target === selected) ? ' active' : ''}`}
                />
              ))}
              {visible.nodes.map((node) => {
                const point = layout.positions.get(node.id)
                if (!point) return null
                const dim = lowerQuery.length > 0 && !matches(node.label)
                const label = node.label.length > 28 ? `${node.label.slice(0, 26)}…` : node.label
                return (
                  <g
                    key={node.id}
                    className={`graph-node${selected === node.id ? ' selected' : ''}${dim ? ' dim' : ''}`}
                    transform={`translate(${point.x} ${point.y})`}
                    onClick={(event) => {
                      event.stopPropagation()
                      select(node.id === selected ? null : node.id)
                    }}
                  >
                    <circle r={point.r} fill={NODE_COLORS[node.category]} />
                    <circle r={point.r + 4} className="graph-node-halo" />
                    <text
                      y={point.y < VIEW_HEIGHT / 2 - 30 ? -point.r - 8 : point.r + 13}
                      textAnchor="middle"
                      className="graph-node-label"
                    >
                      {label}
                    </text>
                  </g>
                )
              })}
            </g>
          </svg>
          <div className="graph-hint tiny muted">{t('map.hint')}</div>
        </div>

        <aside className="graph-side">
          <div className="graph-filters">
            <div className="tiny muted uppercase">{t('map.categories')}</div>
            {CATEGORY_ORDER.filter((category) => (counts.get(category) ?? 0) > 0).map((category) => (
              <button
                key={category}
                className={`filter-chip${hidden.has(category) ? ' off' : ''}`}
                onClick={() => toggleCategory(category)}
                aria-pressed={!hidden.has(category)}
              >
                <span className="chip-dot" style={{ background: NODE_COLORS[category] }} />
                {t(`map.category.${category}`)}
                <span className="chip-count">{counts.get(category)}</span>
              </button>
            ))}
          </div>

          {selectedNode ? (
            <div className="graph-detail">
              <div className="graph-detail-head">
                <span className="chip-dot" style={{ background: NODE_COLORS[selectedNode.category] }} />
                <strong>{selectedNode.label}</strong>
              </div>
              <div className="tiny muted">{t(`map.category.${selectedNode.category}`)}</div>
              <p>{selectedNode.description}</p>
              <div className="info-row">
                <span className="info-label">{t('common.source')}</span>
                <span className="info-value">{selectedNode.source}</span>
              </div>
              <div className="info-row">
                <span className="info-label">{t('common.confidence')}</span>
                <span className="info-value">{t(`confidence.${selectedNode.confidence}`)}</span>
              </div>
              {selectedNode.detail ? <div className="graph-detail-detail">{selectedNode.detail}</div> : null}
              <div className="tiny muted uppercase" style={{ marginTop: 10 }}>{t('map.relations')}</div>
              <ul className="graph-relation-list">
                {selectedEdges.slice(0, 12).map((edge) => (
                  <li key={edge.id}>
                    <span className="tiny muted">{edge.label}</span>{' '}
                    {nodeLabel(edge.source === selected ? edge.target : edge.source)}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="graph-detail placeholder">
              <p className="small muted">{t('map.noSelection')}</p>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
