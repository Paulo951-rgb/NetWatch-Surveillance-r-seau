/**
 * Client HTTP défensif.
 *
 * Toutes les destinations sont résolues puis vérifiées : seules les adresses
 * publiquement routables sont contactées. Le nom résolu est épinglé dans la
 * connexion (`lookup` personnalisé), ce qui neutralise le rebinding DNS entre
 * la validation et la connexion. Chaque redirection est revalidée de la même
 * façon. La taille, la durée et le nombre de sauts sont bornés.
 */

import { lookup as dnsLookup } from 'node:dns'
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib'
import { assessIp } from '@shared/ipcheck'
import {
  HttpError,
  type HttpResponseData,
  type RequestOptions,
  type ResolvedAddress,
  type Resolver
} from './types'

export interface HttpClientOptions {
  timeoutMs?: number
  maxBodyBytes?: number
  maxRedirects?: number
  userAgent?: string
  resolver?: Resolver
  now?: () => number
}

const MAX_HEADER_VALUE = 8192

/** Fonction `lookup` épinglant les adresses validées, compatible `all: true` (Node 22+). */
export function createPinnedLookup(addresses: ResolvedAddress[]): (
  hostname: string,
  options: { all?: boolean },
  callback: (...args: unknown[]) => void
) => void {
  const pinned = addresses[0]
  return (_hostname, lookupOptions, callback) => {
    if (lookupOptions?.all) {
      callback(
        null,
        addresses.map((entry) => ({ address: entry.address, family: entry.family }))
      )
      return
    }
    callback(null, pinned.address, pinned.family)
  }
}

function defaultResolver(host: string): Promise<ResolvedAddress[]> {
  return new Promise((resolve, reject) => {
    dnsLookup(host, { all: true, verbatim: true }, (error, addresses) => {
      if (error) {
        reject(new HttpError('dns-failure', `Résolution impossible : ${error.code ?? error.message}`, host))
        return
      }
      const list = (Array.isArray(addresses) ? addresses : []) as { address: string; family: number }[]
      resolve(
        list
          .filter((item) => item.family === 4 || item.family === 6)
          .map((item) => ({ address: item.address, family: item.family as 4 | 6 }))
      )
    })
  })
}

export function headerMap(rawHeaders: string[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (let index = 0; index + 1 < rawHeaders.length; index += 2) {
    const name = rawHeaders[index].toLowerCase()
    const value = rawHeaders[index + 1].slice(0, MAX_HEADER_VALUE)
    map[name] = map[name] ? `${map[name]}, ${value}` : value
  }
  return map
}

function decodeBody(buffer: Buffer, encoding: string | undefined): string {
  try {
    if (encoding === 'gzip') return gunzipSync(buffer, { maxOutputLength: 8 * 1024 * 1024 }).toString('utf8')
    if (encoding === 'deflate') return inflateSync(buffer, { maxOutputLength: 8 * 1024 * 1024 }).toString('utf8')
    if (encoding === 'br') return brotliDecompressSync(buffer, { maxOutputLength: 8 * 1024 * 1024 }).toString('utf8')
  } catch {
    return buffer.toString('utf8')
  }
  return buffer.toString('utf8')
}

interface RawResponse {
  status: number
  statusText: string
  headers: Record<string, string>
  setCookies: string[]
  body: string
  bytes: number
  truncated: boolean
  location: string | null
}

export class HttpClient {
  private readonly timeoutMs: number
  private readonly maxBodyBytes: number
  private readonly maxRedirects: number
  private readonly userAgent: string
  private readonly resolver: Resolver
  private readonly now: () => number

  constructor(options: HttpClientOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? 12_000
    this.maxBodyBytes = options.maxBodyBytes ?? 2 * 1024 * 1024
    this.maxRedirects = Math.min(6, Math.max(0, options.maxRedirects ?? 4))
    this.userAgent = options.userAgent ?? 'InternetDNA/1.0 (analyse défensive)'
    this.resolver = options.resolver ?? defaultResolver
    this.now = options.now ?? Date.now
  }

  private assertPublicHost(host: string): void {
    const direct = assessIp(host)
    if (direct.family !== null && !direct.public) {
      throw new HttpError('blocked-target', `Destination non publique (${direct.reason ?? 'refusée'})`, host)
    }
  }

  /** Résout et ne garde que les adresses publiques ; refuse si aucune ne l'est. */
  async resolvePublic(host: string): Promise<ResolvedAddress[]> {
    this.assertPublicHost(host)
    let addresses: ResolvedAddress[]
    try {
      addresses = await this.resolver(host)
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError('dns-failure', 'Résolution DNS impossible', host)
    }
    const safe = addresses.filter((entry) => assessIp(entry.address).public)
    if (safe.length === 0) {
      const reason = addresses.length === 0 ? 'aucune adresse' : assessIp(addresses[0].address).reason ?? 'adresse refusée'
      throw new HttpError('blocked-target', `Aucune adresse publique (${reason})`, host)
    }
    return safe
  }

  private requestOnce(url: URL, addresses: ResolvedAddress[], options: RequestOptions): Promise<RawResponse> {
    const isHttps = url.protocol === 'https:'
    const timeoutMs = Math.min(options.timeoutMs ?? this.timeoutMs, 60_000)
    const maxBytes = Math.min(options.maxBytes ?? this.maxBodyBytes, 8 * 1024 * 1024)
    const method = options.method ?? 'GET'

    return new Promise((resolve, reject) => {
      let settled = false
      const finish = (error: Error | null, value?: RawResponse): void => {
        if (settled) return
        settled = true
        if (error) reject(error)
        else if (value) resolve(value)
      }

      const request = (isHttps ? httpsRequest : httpRequest)(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || (isHttps ? 443 : 80),
          path: `${url.pathname}${url.search}`,
          method,
          headers: {
            host: url.host,
            'user-agent': this.userAgent,
            accept: options.accept ?? 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5',
            'accept-encoding': 'identity',
            'accept-language': 'fr-FR,fr;q=0.9,en;q=0.6',
            connection: 'close',
            ...options.headers
          },
          servername: isHttps ? url.hostname : undefined,
          rejectUnauthorized: true,
          agent: false,
          timeout: timeoutMs,
          maxHeaderSize: 32 * 1024,
          // Épingle l'adresse validée : le résolveur du système n'est pas réinterrogé.
          lookup: createPinnedLookup(addresses) as never
        },
        (response) => {
          const headers = headerMap(response.rawHeaders)
          const setCookies = ([] as string[]).concat(response.headers['set-cookie'] ?? [])
          const location = headers['location'] ?? null
          const status = response.statusCode ?? 0

          if (method === 'HEAD' || [301, 302, 303, 307, 308].includes(status)) {
            response.resume()
            finish(null, {
              status,
              statusText: response.statusMessage ?? '',
              headers,
              setCookies,
              body: '',
              bytes: 0,
              truncated: false,
              location
            })
            return
          }

          const chunks: Buffer[] = []
          let total = 0
          let truncated = false

          response.on('data', (chunk: Buffer) => {
            total += chunk.length
            if (total > maxBytes) {
              truncated = true
              chunks.push(chunk.subarray(0, Math.max(0, chunk.length - (total - maxBytes))))
              response.destroy()
              return
            }
            chunks.push(chunk)
          })
          response.on('end', () => {
            const raw = Buffer.concat(chunks)
            finish(null, {
              status,
              statusText: response.statusMessage ?? '',
              headers,
              setCookies,
              body: decodeBody(raw, headers['content-encoding']),
              bytes: total,
              truncated,
              location
            })
          })
          response.on('error', (error) => finish(new HttpError('network', error.message, url.toString())))
          response.on('aborted', () =>
            finish(null, {
              status,
              statusText: response.statusMessage ?? '',
              headers,
              setCookies,
              body: decodeBody(Buffer.concat(chunks), headers['content-encoding']),
              bytes: total,
              truncated: true,
              location
            })
          )
        }
      )

      request.on('timeout', () => {
        request.destroy()
        finish(new HttpError('timeout', `Délai dépassé (${timeoutMs} ms)`, url.toString()))
      })
      request.on('error', (error: NodeJS.ErrnoException) => {
        const certError =
          error.code?.startsWith('CERT') ||
          error.code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE' ||
          error.code === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
          error.code === 'ERR_TLS_CERT_ALTNAME_INVALID'
        const code = error.code === 'ETIMEDOUT' ? 'timeout' : certError ? 'tls' : 'network'
        finish(new HttpError(code, error.message, url.toString()))
      })
      request.end()
    })
  }

  async fetch(rawUrl: string, options: RequestOptions = {}): Promise<HttpResponseData> {
    const startedAt = this.now()
    let current: URL
    try {
      current = new URL(rawUrl)
    } catch {
      throw new HttpError('invalid-url', 'URL invalide', rawUrl)
    }
    if (current.protocol !== 'http:' && current.protocol !== 'https:') {
      throw new HttpError('invalid-url', 'Schéma non autorisé', rawUrl)
    }

    const redirects: { from: string; to: string; status: number }[] = []
    const limit = Math.min(options.followRedirects ?? this.maxRedirects, this.maxRedirects)

    for (let hop = 0; hop <= limit; hop++) {
      const addresses = await this.resolvePublic(current.hostname)
      const response = await this.requestOnce(current, addresses, options)
      if (response.location && [301, 302, 303, 307, 308].includes(response.status)) {
        if (hop === limit) throw new HttpError('redirect-limit', 'Trop de redirections', rawUrl)
        let next: URL
        try {
          next = new URL(response.location, current)
        } catch {
          throw new HttpError('invalid-url', 'Redirection invalide', current.toString())
        }
        if (next.protocol !== 'http:' && next.protocol !== 'https:') {
          throw new HttpError('blocked-target', 'Redirection vers un schéma non autorisé', next.toString())
        }
        if (next.username || next.password) {
          throw new HttpError('blocked-target', 'Redirection avec identifiants', next.toString())
        }
        redirects.push({ from: current.toString(), to: next.toString(), status: response.status })
        current = next
        continue
      }

      return {
        requestedUrl: rawUrl,
        url: current.toString(),
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
        setCookies: response.setCookies,
        body: response.body,
        bytes: response.bytes,
        truncated: response.truncated,
        redirects,
        elapsedMs: this.now() - startedAt
      }
    }
    throw new HttpError('redirect-limit', 'Trop de redirections', rawUrl)
  }

  async fetchText(url: string, options: RequestOptions & { expectStatus?: number[] } = {}): Promise<HttpResponseData> {
    const response = await this.fetch(url, options)
    const expected = options.expectStatus
    if (expected && expected.length > 0 && !expected.includes(response.status)) {
      throw new HttpError('http-status', `Statut HTTP ${response.status}`, response.url, response.status)
    }
    if (response.status >= 400) {
      throw new HttpError('http-status', `Statut HTTP ${response.status}`, response.url, response.status)
    }
    return response
  }

  async fetchJson<T>(url: string, options: RequestOptions = {}): Promise<{ data: T; url: string; status: number; bytes: number }> {
    const response = await this.fetchText(url, {
      ...options,
      accept: options.accept ?? 'application/json'
    })
    try {
      return { data: JSON.parse(response.body) as T, url: response.url, status: response.status, bytes: response.bytes }
    } catch {
      throw new HttpError('parse', 'Réponse JSON illisible', response.url)
    }
  }
}
