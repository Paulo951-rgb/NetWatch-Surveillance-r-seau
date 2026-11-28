/**
 * Normalisation et validation des cibles d'analyse.
 *
 * Règles : HTTP(S) uniquement, aucun identifiant dans l'URL, aucun littéral IP,
 * aucun nom local ou réservé, ports standards uniquement. La résolution DNS
 * puis la validation des adresses obtenues sont refaites côté processus principal
 * (voir `src/main/services/net/http.ts`) pour contrer le rebinding DNS.
 */

import { looksLikeIpLiteral } from './ipcheck'

export type TargetErrorCode =
  | 'empty'
  | 'invalid'
  | 'scheme'
  | 'credentials'
  | 'ip-literal'
  | 'local-host'
  | 'reserved-tld'
  | 'too-long'
  | 'port'
  | 'single-label'

export interface Target {
  input: string
  host: string
  url: string
  scheme: 'http' | 'https'
  port: number
  rootDomain: string
  path: string
}

export type TargetResult = { ok: true; target: Target } | { ok: false; code: TargetErrorCode }

export const ALLOWED_PORTS = [80, 443, 8080, 8443] as const

/** Suffixes publics multi-étiquettes les plus courants (liste volontairement compacte). */
const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'me.uk', 'ac.uk', 'gov.uk', 'net.uk', 'ltd.uk', 'plc.uk',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au', 'id.au',
  'co.nz', 'net.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp', 'gr.jp',
  'com.br', 'net.br', 'org.br', 'gov.br', 'edu.br',
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn',
  'com.hk', 'org.hk', 'net.hk', 'edu.hk', 'gov.hk',
  'com.tw', 'org.tw', 'net.tw', 'edu.tw', 'gov.tw',
  'co.kr', 'or.kr', 'ne.kr', 'go.kr', 'ac.kr',
  'co.in', 'net.in', 'org.in', 'gov.in', 'ac.in', 'firm.in',
  'co.za', 'org.za', 'net.za', 'gov.za', 'ac.za',
  'com.tr', 'net.tr', 'org.tr', 'gov.tr', 'edu.tr',
  'com.mx', 'org.mx', 'net.mx', 'gob.mx', 'edu.mx',
  'com.ar', 'net.ar', 'org.ar', 'gob.ar', 'edu.ar',
  'com.co', 'net.co', 'org.co', 'gov.co', 'edu.co',
  'com.pe', 'org.pe', 'net.pe', 'gob.pe', 'edu.pe',
  'com.sg', 'net.sg', 'org.sg', 'gov.sg', 'edu.sg',
  'com.my', 'net.my', 'org.my', 'gov.my', 'edu.my',
  'com.ph', 'net.ph', 'org.ph', 'gov.ph', 'edu.ph',
  'com.vn', 'net.vn', 'org.vn', 'gov.vn', 'edu.vn',
  'co.th', 'or.th', 'ac.th', 'go.th', 'in.th',
  'com.ua', 'net.ua', 'org.ua', 'gov.ua', 'edu.ua',
  'co.il', 'org.il', 'net.il', 'ac.il', 'gov.il',
  'com.sa', 'net.sa', 'org.sa', 'gov.sa', 'edu.sa',
  'com.eg', 'net.eg', 'org.eg', 'gov.eg', 'edu.eg',
  'co.ma', 'net.ma', 'org.ma', 'gov.ma', 'ac.ma',
  'com.ng', 'net.ng', 'org.ng', 'gov.ng', 'edu.ng',
  'co.ke', 'or.ke', 'ne.ke', 'go.ke', 'ac.ke',
  'com.pk', 'net.pk', 'org.pk', 'gov.pk', 'edu.pk',
  'com.bd', 'net.bd', 'org.bd', 'gov.bd', 'edu.bd',
  'com.np', 'net.np', 'org.np', 'gov.np', 'edu.np',
  'com.es', 'com.fr', 'com.de', 'com.it', 'com.pt',
  'co.at', 'or.at', 'ac.at', 'gv.at',
  'org.pl', 'com.pl', 'net.pl', 'gov.pl', 'edu.pl'
])

const RESERVED_TLDS = new Set([
  'local', 'localhost', 'internal', 'intranet', 'lan', 'home', 'corp', 'private',
  'test', 'invalid', 'example', 'onion', 'i2p', 'arpa', 'alt'
])

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function rootDomainOf(host: string): string {
  const labels = host.toLowerCase().split('.').filter(Boolean)
  if (labels.length <= 2) return labels.join('.')
  const lastTwo = labels.slice(-2).join('.')
  return MULTI_LABEL_SUFFIXES.has(lastTwo) ? labels.slice(-3).join('.') : lastTwo
}

export function normalizeTarget(rawInput: string): TargetResult {
  const input = typeof rawInput === 'string' ? rawInput.trim() : ''
  if (!input) return { ok: false, code: 'empty' }
  if (input.length > 2048) return { ok: false, code: 'too-long' }

  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(input) ? input : `https://${input}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return { ok: false, code: 'invalid' }
  }

  const scheme = url.protocol.replace(':', '').toLowerCase()
  if (scheme !== 'http' && scheme !== 'https') return { ok: false, code: 'scheme' }
  if (url.username || url.password) return { ok: false, code: 'credentials' }

  const host = url.hostname.toLowerCase().replace(/\.$/, '')
  if (!host) return { ok: false, code: 'invalid' }
  if (looksLikeIpLiteral(host)) return { ok: false, code: 'ip-literal' }
  if (host === 'localhost' || host.endsWith('.localhost')) return { ok: false, code: 'local-host' }

  const labels = host.split('.')
  if (labels.some((label) => !LABEL.test(label))) return { ok: false, code: 'invalid' }
  const tld = labels[labels.length - 1]
  if (RESERVED_TLDS.has(tld)) return { ok: false, code: 'reserved-tld' }
  if (labels.length < 2) return { ok: false, code: 'single-label' }
  if (host.length > 253) return { ok: false, code: 'too-long' }

  const defaultPort = scheme === 'https' ? 443 : 80
  const port = url.port ? Number(url.port) : defaultPort
  if (!Number.isInteger(port) || !(ALLOWED_PORTS as readonly number[]).includes(port)) {
    return { ok: false, code: 'port' }
  }

  // Les paramètres et le fragment sont retirés : aucune donnée de l'utilisateur
  // n'est renvoyée au serveur analysé, et l'identité analysée reste le domaine.
  const path = url.pathname && url.pathname !== '/' ? url.pathname : '/'
  const normalizedPort = port === defaultPort ? '' : `:${port}`

  return {
    ok: true,
    target: {
      input: rawInput.trim(),
      host,
      url: `${scheme}://${host}${normalizedPort}${path}`,
      scheme: scheme as 'http' | 'https',
      port,
      rootDomain: rootDomainOf(host),
      path
    }
  }
}

/** Hôte simple utilisé pour valider les entrées de surveillance. */
export function validateHostInput(rawInput: string): { ok: true; host: string; rootDomain: string } | { ok: false; code: TargetErrorCode } {
  const result = normalizeTarget(rawInput)
  if (!result.ok) return result
  return { ok: true, host: result.target.host, rootDomain: result.target.rootDomain }
}
