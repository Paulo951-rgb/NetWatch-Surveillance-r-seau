/**
 * Détection des services tiers référencés par la page.
 *
 * Un service est signalé seulement si la page contient une référence réelle
 * (script, cadre, feuille de style, préconnexion, formulaire) ou si un en-tête
 * HTTP le révèle. Une simple mention textuelle ne suffit pas.
 */

import type { Confidence, ExternalService, HttpSummary, ServiceMethod } from '@shared/types'
import type { Target } from '@shared/target'
import { matchServiceHost } from './service-catalog'

export interface ExternalResource {
  host: string
  url: string
  method: ServiceMethod
}

function isExternalHost(host: string, target: Target): boolean {
  const lower = host.toLowerCase()
  return !(lower === target.host || lower === target.rootDomain || lower.endsWith(`.${target.rootDomain}`))
}

function addResource(list: ExternalResource[], rawUrl: string, method: ServiceMethod, target: Target): void {
  if (!rawUrl || rawUrl.startsWith('#') || rawUrl.startsWith('mailto:') || rawUrl.startsWith('tel:') || rawUrl.startsWith('javascript:')) return
  let url: URL
  try {
    url = new URL(rawUrl, `https://${target.host}/`)
  } catch {
    return
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return
  if (!isExternalHost(url.hostname, target)) return
  list.push({ host: url.hostname.toLowerCase(), url: rawUrl.slice(0, 500), method })
}

/** Extrait les références externes réellement présentes dans la page. */
export function extractExternalResources(summary: HttpSummary, target: Target): ExternalResource[] {
  const resources: ExternalResource[] = []
  for (const script of summary.scriptUrls) addResource(resources, script, 'script', target)
  for (const frame of summary.iframeUrls) addResource(resources, frame, 'iframe', target)
  for (const form of summary.formActions) addResource(resources, form, 'form', target)
  for (const link of summary.linkUrls) addResource(resources, link, 'resource', target)

  const seen = new Set<string>()
  return resources.filter((resource) => {
    const key = `${resource.host}|${resource.method}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }).slice(0, 120)
}

const HEADER_SERVICES: { header: string; name: string; domain: string; category: ExternalService['category'] }[] = [
  { header: 'cf-ray', name: 'Cloudflare', domain: 'cloudflare.com', category: 'cdn' },
  { header: 'x-akamai-transformed', name: 'Akamai', domain: 'akamai.com', category: 'cdn' },
  { header: 'x-amz-cf-id', name: 'Amazon CloudFront', domain: 'cloudfront.net', category: 'cdn' },
  { header: 'x-fastly-request-id', name: 'Fastly', domain: 'fastly.com', category: 'cdn' },
  { header: 'x-vercel-id', name: 'Vercel', domain: 'vercel.com', category: 'cdn' },
  { header: 'x-nf-request-id', name: 'Netlify', domain: 'netlify.com', category: 'cdn' },
  { header: 'x-azure-ref', name: 'Azure Front Door', domain: 'azure.com', category: 'cdn' },
  { header: 'x-sucuri-id', name: 'Sucuri', domain: 'sucuri.net', category: 'other' },
  { header: 'x-powered-by', name: 'Serveur applicatif', domain: 'local', category: 'other' }
]

const METHOD_CONFIDENCE: Record<ServiceMethod, Confidence> = {
  script: 'high',
  iframe: 'high',
  header: 'high',
  resource: 'medium',
  preconnect: 'medium',
  form: 'low',
  dns: 'medium'
}

export function detectExternalServices(summary: HttpSummary | null, target: Target): ExternalService[] {
  if (!summary) return []
  const services = new Map<string, ExternalService>()

  const merge = (service: ExternalService): void => {
    const key = `${service.name}|${service.domain}`
    const existing = services.get(key)
    if (!existing) {
      services.set(key, service)
      return
    }
    const rank: Record<Confidence, number> = { high: 3, medium: 2, low: 1 }
    if (rank[service.confidence] > rank[existing.confidence]) existing.confidence = service.confidence
    for (const evidence of service.evidence) {
      if (!existing.evidence.some((entry) => entry.detail === evidence.detail)) existing.evidence.push(evidence)
    }
    existing.evidence = existing.evidence.slice(0, 4)
  }

  for (const resource of extractExternalResources(summary, target)) {
    const match = matchServiceHost(resource.host)
    merge({
      name: match?.name ?? resource.host,
      domain: match?.domain ?? resource.host,
      category: match?.category ?? 'other',
      resource: resource.url,
      method: resource.method,
      confidence: METHOD_CONFIDENCE[resource.method],
      evidence: [{ source: 'http', detail: `${resource.method} : ${resource.url}` }]
    })
  }

  const headerMap = new Map(summary.headers.map((header) => [header.name.toLowerCase(), header.value]))
  for (const entry of HEADER_SERVICES) {
    const value = headerMap.get(entry.header)
    if (!value) continue
    if (entry.header === 'x-powered-by' && /express|php|asp\.net/i.test(value)) {
      // Les frameworks serveur sont déjà décrits par le module technologique.
      continue
    }
    merge({
      name: entry.name,
      domain: entry.domain,
      category: entry.category,
      resource: `${entry.header}: ${value.slice(0, 120)}`,
      method: 'header',
      confidence: 'high',
      evidence: [{ source: 'http', detail: `En-tête ${entry.header}: ${value.slice(0, 120)}` }]
    })
  }

  return [...services.values()].sort(
    (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
  )
}
