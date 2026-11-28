/**
 * Récupération et analyse de la page publique : en-têtes, métadonnées,
 * ressources chargées. Aucune ressource distante n'est exécutée ni téléchargée
 * en dehors du document HTML principal.
 */

import type { HttpSummary, SecurityHeader, SourceReport } from '@shared/types'
import type { HttpClient } from '../services/net/http'
import { runConnector } from '../services/net/result'
import type { Target } from '@shared/target'

export interface HtmlSignals {
  title: string | null
  description: string | null
  generator: string | null
  scriptUrls: string[]
  linkUrls: string[]
  iframeUrls: string[]
  formActions: string[]
  meta: Record<string, string>
}

const META_TAG = /<meta\b[^>]*>/gi
const ATTR = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g

function parseAttributes(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {}
  let match: RegExpExecArray | null
  ATTR.lastIndex = 0
  while ((match = ATTR.exec(tag)) !== null) {
    attributes[match[1].toLowerCase()] = match[2] ?? match[3] ?? match[4] ?? ''
  }
  return attributes
}

export function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
}

function collectUrls(html: string, tagName: string, attribute: string): string[] {
  const urls: string[] = []
  const regex = new RegExp(`<${tagName}\\b[^>]*>`, 'gi')
  let match: RegExpExecArray | null
  while ((match = regex.exec(html)) !== null) {
    const attributes = parseAttributes(match[0])
    const value = attributes[attribute]
    if (value && !value.startsWith('data:') && !value.startsWith('javascript:')) {
      urls.push(decodeEntities(value).trim())
    }
  }
  return [...new Set(urls)]
}

/** Extrait les signaux utiles du HTML sans exécuter de script. */
export function extractHtmlSignals(html: string): HtmlSignals {
  const limited = html.slice(0, 2 * 1024 * 1024)
  const titleMatch = /<title[^>]*>([\s\S]{0,300}?)<\/title>/i.exec(limited)
  const meta: Record<string, string> = {}

  META_TAG.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = META_TAG.exec(limited)) !== null) {
    const attributes = parseAttributes(match[0])
    const key = (attributes.name ?? attributes.property ?? '').toLowerCase()
    if (key && attributes.content !== undefined) meta[key] = decodeEntities(attributes.content).slice(0, 500)
  }

  return {
    title: titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, ' ').trim().slice(0, 300) : null,
    description: meta['description'] ?? meta['og:description'] ?? null,
    generator: meta['generator'] ?? null,
    scriptUrls: collectUrls(limited, 'script', 'src'),
    linkUrls: collectUrls(limited, 'link', 'href'),
    iframeUrls: collectUrls(limited, 'iframe', 'src'),
    formActions: collectUrls(limited, 'form', 'action'),
    meta
  }
}

const SECURITY_HEADERS: { name: string; recommendation: string }[] = [
  { name: 'strict-transport-security', recommendation: 'Forcer HTTPS avec HSTS (max-age ≥ 15552000, includeSubDomains).' },
  { name: 'content-security-policy', recommendation: 'Définir une CSP limitant les sources de scripts et de cadres.' },
  { name: 'x-content-type-options', recommendation: 'Ajouter « X-Content-Type-Options: nosniff ».' },
  { name: 'x-frame-options', recommendation: 'Interdire l’inclusion en cadre (X-Frame-Options ou CSP frame-ancestors).' },
  { name: 'referrer-policy', recommendation: 'Limiter les fuites de référent (par ex. strict-origin-when-cross-origin).' },
  { name: 'permissions-policy', recommendation: 'Restreindre les API navigateur inutiles (caméra, micro, géolocalisation).' },
  { name: 'cross-origin-opener-policy', recommendation: 'Isoler le contexte de navigation (same-origin).' }
]

export function buildSecurityHeaders(headers: Record<string, string>): SecurityHeader[] {
  return SECURITY_HEADERS.map((entry) => {
    const value = headers[entry.name] ?? null
    return { name: entry.name, present: value !== null && value.trim() !== '', value, recommendation: entry.recommendation }
  })
}

export function cookieNames(setCookies: string[]): string[] {
  return [
    ...new Set(
      setCookies
        .map((cookie) => cookie.split(';')[0]?.split('=')[0]?.trim())
        .filter((name): name is string => Boolean(name))
    )
  ].slice(0, 30)
}

export interface HttpAnalysis {
  summary: HttpSummary
  html: string
  signals: HtmlSignals
  report: SourceReport
  /** Le site en HTTP redirige-t-il vers HTTPS ? */
  httpsEnforced: boolean | null
  httpCheckReport: SourceReport | null
}

export interface HttpAnalysisOptions {
  target: Target
  http: HttpClient
  timeoutMs: number
  maxBodyBytes: number
  followRedirects: number
  storeRawHeaders: boolean
}

function summaryFrom(
  response: Awaited<ReturnType<HttpClient['fetch']>>,
  keepRawHeaders: boolean
): HttpSummary {
  const signals = response.headers['content-type']?.includes('text/html') ?? false
  const summary: HttpSummary = {
    requestedUrl: response.requestedUrl,
    finalUrl: response.url,
    scheme: response.url.startsWith('https:') ? 'https' : 'http',
    status: response.status,
    statusText: response.statusText,
    redirected: response.redirects.length > 0,
    redirects: response.redirects,
    headers: keepRawHeaders
      ? Object.entries(response.headers).map(([name, value]) => ({ name, value }))
      : Object.entries(response.headers)
          .filter(([name]) => !['set-cookie', 'cookie'].includes(name))
          .map(([name, value]) => ({ name, value })),
    cookies: cookieNames(response.setCookies),
    contentType: response.headers['content-type'] ?? null,
    contentLength: response.headers['content-length'] ? Number(response.headers['content-length']) : null,
    bodyBytes: response.bytes,
    truncated: response.truncated,
    elapsedMs: response.elapsedMs,
    error: null,
    securityHeaders: buildSecurityHeaders(response.headers),
    title: null,
    metaDescription: null,
    generator: null,
    scriptUrls: [],
    linkUrls: [],
    iframeUrls: [],
    formActions: []
  }
  if (signals) {
    const html = response.body
    const extracted = extractHtmlSignals(html)
    summary.title = extracted.title
    summary.metaDescription = extracted.description
    summary.generator = extracted.generator
    summary.scriptUrls = extracted.scriptUrls.slice(0, 200)
    summary.linkUrls = extracted.linkUrls.slice(0, 200)
    summary.iframeUrls = extracted.iframeUrls.slice(0, 100)
    summary.formActions = extracted.formActions.slice(0, 50)
  }
  return summary
}

export async function analyzeHttp(options: HttpAnalysisOptions): Promise<HttpAnalysis> {
  const { target, http } = options
  const meta = { id: 'http' as const, label: 'Document HTML et en-têtes HTTP', docsUrl: null }
  let html = ''
  let signals = extractHtmlSignals('')

  const output = await runConnector(meta, async () => {
    const response = await http.fetch(target.url, {
      timeoutMs: options.timeoutMs,
      maxBytes: options.maxBodyBytes,
      followRedirects: options.followRedirects,
      accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5'
    })
    if (!response.headers['content-type']?.includes('text/html')) {
      throw new Error(`Réponse non HTML (${response.headers['content-type'] ?? 'type inconnu'})`)
    }
    const extracted = extractHtmlSignals(response.body)
    html = response.body
    signals = extracted
    return {
      data: summaryFrom(response, options.storeRawHeaders),
      url: response.url,
      note: response.truncated ? 'Réponse tronquée à la limite configurée' : null
    }
  })

  let summary = output.data
  if (!summary) {
    summary = {
      requestedUrl: target.url,
      finalUrl: null,
      scheme: null,
      status: null,
      statusText: null,
      redirected: false,
      redirects: [],
      headers: [],
      cookies: [],
      contentType: null,
      contentLength: null,
      bodyBytes: 0,
      truncated: false,
      elapsedMs: output.report.durationMs,
      error: output.report.error ?? 'Document inaccessible',
      securityHeaders: buildSecurityHeaders({}),
      title: null,
      metaDescription: null,
      generator: null,
      scriptUrls: [],
      linkUrls: [],
      iframeUrls: [],
      formActions: []
    }
  }

  // Vérifie si la version HTTP simple redirige vers HTTPS (une seule requête HEAD).
  let httpsEnforced: boolean | null = null
  let httpCheckReport: SourceReport | null = null
  if (target.scheme === 'https') {
    const check = await runConnector(
      { id: 'http-https' as const, label: 'Contrôle HTTP → HTTPS', docsUrl: null },
      async () => {
        const response = await http.fetch(`http://${target.host}/`, {
          method: 'HEAD',
          timeoutMs: Math.min(options.timeoutMs, 8000),
          maxBytes: 16 * 1024,
          followRedirects: 0
        })
        const location = response.headers['location'] ?? ''
        const targetHost = new URL(response.requestedUrl).hostname
        const redirectsToHttps = response.status >= 300 && response.status < 400 && location.startsWith('https://')
        const redirectsToSameSite = !redirectsToHttps
          ? false
          : (() => {
              try {
                return new URL(location, response.requestedUrl).hostname === targetHost
              } catch {
                return false
              }
            })()
        return {
          data: { redirectsToHttps, redirectsToSameSite, status: response.status },
          url: response.url,
          note: redirectsToHttps ? 'Redirection vers HTTPS observée' : 'Pas de redirection vers HTTPS'
        }
      }
    )
    httpsEnforced = check.data ? check.data.redirectsToHttps && check.data.redirectsToSameSite : null
    httpCheckReport = check.report
  }

  return { summary, html, signals, report: output.report, httpsEnforced, httpCheckReport }
}
