export type HttpErrorCode =
  | 'invalid-url'
  | 'blocked-target'
  | 'dns-failure'
  | 'timeout'
  | 'too-large'
  | 'redirect-limit'
  | 'http-status'
  | 'tls'
  | 'network'
  | 'parse'

export class HttpError extends Error {
  readonly code: HttpErrorCode
  readonly status: number | null
  readonly url: string

  constructor(code: HttpErrorCode, message: string, url: string, status: number | null = null) {
    super(message)
    this.name = 'HttpError'
    this.code = code
    this.status = status
    this.url = url
  }
}

export interface ResolvedAddress {
  address: string
  family: 4 | 6
}

export type Resolver = (host: string) => Promise<ResolvedAddress[]>

export interface RequestOptions {
  method?: 'GET' | 'HEAD'
  accept?: string
  timeoutMs?: number
  maxBytes?: number
  headers?: Record<string, string>
  /** Nombre de redirections suivies ; chaque destination est revalidée. */
  followRedirects?: number
}

export interface HttpResponseData {
  requestedUrl: string
  url: string
  status: number
  statusText: string
  headers: Record<string, string>
  setCookies: string[]
  body: string
  bytes: number
  truncated: boolean
  redirects: { from: string; to: string; status: number }[]
  elapsedMs: number
}
