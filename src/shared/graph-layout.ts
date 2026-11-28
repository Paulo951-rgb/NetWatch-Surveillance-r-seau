import type { GraphData, GraphEdge, GraphNode, NodeCategory } from './types'

export interface Point {
  x: number
  y: number
  r: number
}

export interface LaidOutEdge {
  edge: GraphEdge
  from: Point
  to: Point
}

export interface GraphLayout {
  positions: Map<string, Point>
  edges: LaidOutEdge[]
  width: number
  height: number
}

const RING_ORDER: NodeCategory[] = [
  'subdomain',
  'ip',
  'asn',
  'dns-provider',
  'hosting',
  'cdn',
  'certificate',
  'service',
  'technology',
  'domain'
]

const NODE_RADIUS: Record<NodeCategory, number> = {
  domain: 22,
  subdomain: 9,
  ip: 11,
  asn: 10,
  'dns-provider': 10,
  hosting: 10,
  cdn: 10,
  certificate: 9,
  service: 9,
  technology: 9
}

/**
 * Disposition radiale déterministe : le domaine au centre, puis des anneaux
 * par catégorie. Aucune simulation aléatoire, donc la carte est stable entre
 * deux rendus et exportable à l'identique en PDF.
 */
export function layoutGraph(graph: GraphData, width: number, height: number): GraphLayout {
  const positions = new Map<string, Point>()
  const nodes = graph.nodes
  const primary =
    nodes.find((node) => node.category === 'domain' && node.source === 'local') ??
    nodes.find((node) => node.category === 'domain') ??
    nodes[0]
  if (!primary) return { positions, edges: [], width, height }

  const centerX = width / 2
  const centerY = height / 2
  positions.set(primary.id, { x: centerX, y: centerY, r: NODE_RADIUS.domain })

  const groups = new Map<NodeCategory, GraphNode[]>()
  for (const node of nodes) {
    if (node.id === primary.id) continue
    const list = groups.get(node.category) ?? []
    list.push(node)
    groups.set(node.category, list)
  }

  const minSide = Math.min(width, height)
  const baseRadius = minSide * 0.16
  const step = minSide * 0.085
  let ringIndex = 0

  for (const category of RING_ORDER) {
    const list = groups.get(category)
    if (!list || list.length === 0) continue
    ringIndex++
    const ringRadius = Math.max(baseRadius + (ringIndex - 1) * step, (list.length * 44) / (Math.PI * 2))
    list
      .sort((a, b) => a.label.localeCompare(b.label))
      .forEach((node, index) => {
        // Décale chaque anneau pour éviter que les catégories à un seul nœud
        // ne s'empilent verticalement et ne superposent leurs libellés.
        const phase = (ringIndex - 1) * (Math.PI / 7)
        const angle = (index / list.length) * Math.PI * 2 - Math.PI / 2 + phase
        positions.set(node.id, {
          x: centerX + Math.cos(angle) * ringRadius,
          y: centerY + Math.sin(angle) * ringRadius,
          r: NODE_RADIUS[category] ?? 9
        })
      })
  }

  // Ajuste l'échelle pour que tous les anneaux et libellés restent dans le cadre.
  let extentX = 0
  let extentY = 0
  for (const point of positions.values()) {
    extentX = Math.max(extentX, Math.abs(point.x - centerX) + point.r + 34)
    extentY = Math.max(extentY, Math.abs(point.y - centerY) + point.r + 22)
  }
  const padding = 20
  const scale = Math.min(1, (width / 2 - padding) / extentX, (height / 2 - padding) / extentY)
  if (scale < 1 && Number.isFinite(scale)) {
    for (const [id, point] of positions) {
      positions.set(id, {
        x: centerX + (point.x - centerX) * scale,
        y: centerY + (point.y - centerY) * scale,
        r: Math.max(5, point.r * scale)
      })
    }
  }

  const edges: LaidOutEdge[] = []
  for (const edge of graph.edges) {
    const from = positions.get(edge.source)
    const to = positions.get(edge.target)
    if (from && to) edges.push({ edge, from, to })
  }

  return { positions, edges, width, height }
}
