/**
 * Moteur de détection technologique.
 *
 * Chaque signature décrit des motifs observables (en-tête, HTML, ressource,
 * cookie, métadonnée, URL). Une technologie n'est retenue que si un motif
 * correspond réellement. La version n'est renseignée que lorsqu'elle est
 * explicitement présente dans la réponse ; elle n'est jamais devinée.
 */

import type { Confidence, EvidenceItem, TechCategory, TechMethod, Technology } from '@shared/types'
import type { HtmlSignals } from './http-analysis'

export interface TechSignature {
  id: string
  name: string
  category: TechCategory
  description: string
  /** Motifs testés sur la valeur d'un en-tête (insensible à la casse). */
  headers?: { header: string; pattern: string }[]
  /** Motifs testés sur le HTML brut. */
  html?: string[]
  /** Motifs testés sur chaque URL de script. */
  script?: string[]
  /** Motifs testés sur les noms de cookies. */
  cookie?: string[]
  /** Motifs testés sur les métadonnées et le générateur. */
  meta?: string[]
  /** Motifs testés sur l'URL analysée. */
  url?: string[]
  /** Motif de version : groupe 1 = version. Testé sur tous les signaux. */
  version?: string
  confidence?: Confidence
}

export interface TechSignals {
  headers: Record<string, string>
  html: string
  signals: HtmlSignals
  cookies: string[]
  url: string
}

export interface CompiledSignature extends TechSignature {
  compiledHeaders: { header: string; regex: RegExp }[]
  compiledHtml: RegExp[]
  compiledScript: RegExp[]
  compiledCookie: RegExp[]
  compiledMeta: RegExp[]
  compiledUrl: RegExp[]
  compiledVersion: RegExp | null
}

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export function compileSignature(signature: TechSignature): CompiledSignature {
  const compileAll = (patterns: string[] | undefined): RegExp[] =>
    (patterns ?? [])
      .map((pattern) => {
        try {
          return new RegExp(pattern, 'i')
        } catch {
          return null
        }
      })
      .filter((regex): regex is RegExp => regex !== null)

  return {
    ...signature,
    compiledHeaders: (signature.headers ?? [])
      .map((entry) => {
        try {
          return { header: entry.header.toLowerCase(), regex: new RegExp(entry.pattern, 'i') }
        } catch {
          return null
        }
      })
      .filter((entry): entry is { header: string; regex: RegExp } => entry !== null),
    compiledHtml: compileAll(signature.html),
    compiledScript: compileAll(signature.script),
    compiledCookie: compileAll(signature.cookie),
    compiledMeta: compileAll(signature.meta),
    compiledUrl: compileAll(signature.url),
    compiledVersion: (() => {
      if (!signature.version) return null
      try {
        return new RegExp(signature.version, 'i')
      } catch {
        return null
      }
    })()
  }
}

export function compileSignatures(signatures: TechSignature[]): CompiledSignature[] {
  return signatures.map(compileSignature)
}

const CONFIDENCE_ORDER: Confidence[] = ['low', 'medium', 'high']

function raiseConfidence(base: Confidence, matches: number): Confidence {
  if (matches >= 2) {
    const index = CONFIDENCE_ORDER.indexOf(base)
    return CONFIDENCE_ORDER[Math.min(CONFIDENCE_ORDER.length - 1, index + 1)]
  }
  return base
}

function snippet(value: string, max = 140): string {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

function evidenceDetail(_method: TechMethod, detail: string): string {
  return snippet(detail)
}

/** Détecte les technologies correspondant aux signaux d'une page. */
export function detectTechnologies(
  signals: TechSignals,
  signatures: CompiledSignature[]
): Technology[] {
  const technologies: Technology[] = []
  const headerEntries = Object.entries(signals.headers)

  for (const signature of signatures) {
    const evidence: EvidenceItem[] = []
    const methods = new Set<TechMethod>()

    for (const entry of signature.compiledHeaders) {
      const value = signals.headers[entry.header]
      if (typeof value === 'string' && entry.regex.test(value)) {
        methods.add('header')
        evidence.push({
          source: 'http',
          detail: evidenceDetail('header', `En-tête ${entry.header}: ${value}`)
        })
      }
    }

    for (const regex of signature.compiledHtml) {
      if (regex.test(signals.html)) {
        methods.add('html')
        evidence.push({ source: 'http', detail: evidenceDetail('html', `HTML : motif /${regex.source}/`) })
      }
    }

    for (const regex of signature.compiledScript) {
      const found = signals.signals.scriptUrls.find((url) => regex.test(url))
      if (found) {
        methods.add('script')
        evidence.push({ source: 'http', detail: evidenceDetail('script', `Ressource : ${found}`) })
      }
    }

    for (const regex of signature.compiledCookie) {
      const found = signals.cookies.find((name) => regex.test(name))
      if (found) {
        methods.add('cookie')
        evidence.push({ source: 'http', detail: evidenceDetail('cookie', `Cookie : ${found}`) })
      }
    }

    const metaText = [signals.signals.generator ?? '', ...Object.entries(signals.signals.meta).map(([key, value]) => `${key}=${value}`)].join('\n')
    for (const regex of signature.compiledMeta) {
      if (regex.test(metaText)) {
        methods.add('meta')
        evidence.push({ source: 'http', detail: evidenceDetail('meta', `Métadonnée : ${snippet(metaText, 200)}`) })
      }
    }

    for (const regex of signature.compiledUrl) {
      if (regex.test(signals.url)) {
        methods.add('url')
        evidence.push({ source: 'http', detail: evidenceDetail('url', `URL : ${signals.url}`) })
      }
    }

    if (methods.size === 0) continue

    let version: string | null = null
    if (signature.compiledVersion) {
      const haystack = [
        ...headerEntries.map(([name, value]) => `${name}: ${value}`),
        signals.signals.generator ?? '',
        signals.html,
        signals.signals.scriptUrls.join('\n')
      ].join('\n')
      const match = signature.compiledVersion.exec(haystack)
      if (match && match[1] && match[1].length <= 24) version = match[1]
    }

    const firstMethod = [...methods][0]
    technologies.push({
      signatureId: signature.id,
      name: signature.name,
      category: signature.category,
      version,
      versionConfidence: version ? 'high' : null,
      confidence: raiseConfidence(signature.confidence ?? 'medium', methods.size),
      method: firstMethod,
      evidence: evidence.slice(0, 4),
      description: signature.description
    })
  }

  return technologies.sort(
    (a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name)
  )
}

/** Catégories utilisées dans l'interface, dans l'ordre d'affichage. */
export const TECH_CATEGORY_ORDER: TechCategory[] = [
  'framework-frontend',
  'framework-backend',
  'cms',
  'javascript',
  'ecommerce',
  'web-server',
  'cdn',
  'hosting',
  'security',
  'analytics',
  'tag-manager',
  'advertising',
  'payment',
  'monitoring',
  'font',
  'chat',
  'other'
]

export { escapeRegex }
