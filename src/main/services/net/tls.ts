/**
 * Analyse du certificat X.509 présenté par un service HTTPS.
 *
 * Une seule poignée de main TLS est effectuée, sans renvoyer d'identifiants et
 * sans vérifier la validité côté client : cela permet de décrire un certificat
 * expiré ou mal délivré au lieu de masquer l'information. Aucune tentative de
 * protocole obsolète n'est provoquée (pas de scan de chiffrement).
 */

import { connect as tlsConnect, type DetailedPeerCertificate, type TLSSocket } from 'node:tls'
import { X509Certificate } from 'node:crypto'
import type { CertificateInfo, ChainCertificate, SourceReport, TlsState } from '@shared/types'
import type { HttpClient } from './http'
import { HttpError } from './types'
import { runConnector } from './result'

export interface TlsProbeOptions {
  host: string
  port: number
  http: HttpClient
  timeoutMs?: number
  now?: number
}

const CURVE_BITS: Record<string, number> = {
  prime256v1: 256,
  secp384r1: 384,
  secp521r1: 521,
  secp256k1: 256,
  'x25519': 255,
  'ed25519': 256
}

function parseDate(value: string | Date | undefined): number | null {
  if (!value) return null
  const date = value instanceof Date ? value : new Date(value)
  const time = date.getTime()
  return Number.isFinite(time) ? time : null
}

export function parseAltNames(subjectAltName: string | undefined): string[] {
  if (!subjectAltName) return []
  const names: string[] = []
  for (const part of subjectAltName.split(',')) {
    const match = /^\s*DNS:(.+?)\s*$/i.exec(part)
    if (match) names.push(match[1].toLowerCase())
  }
  return [...new Set(names)]
}

function keyDetails(cert: X509Certificate): { type: string | null; bits: number | null } {
  const key = cert.publicKey
  const type = key.asymmetricKeyType ?? null
  const details = key.asymmetricKeyDetails ?? {}
  if (typeof details.modulusLength === 'number') return { type, bits: details.modulusLength }
  const curve = details.namedCurve
  if (curve && CURVE_BITS[curve]) return { type: `${type ?? 'ec'} (${curve})`, bits: CURVE_BITS[curve] }
  return { type, bits: null }
}

function cnOf(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? ''
  return value ?? ''
}

function chainOf(peer: DetailedPeerCertificate, limit = 8): ChainCertificate[] {
  const chain: ChainCertificate[] = []
  const seen = new Set<string>()
  let current: DetailedPeerCertificate | undefined = peer
  while (current && chain.length < limit) {
    const fingerprint = current.fingerprint256 ?? current.fingerprint
    if (!fingerprint || seen.has(fingerprint)) break
    seen.add(fingerprint)
    chain.push({
      subject: cnOf(current.subject?.CN),
      issuer: cnOf(current.issuer?.CN),
      validFrom: parseDate(current.valid_from),
      validTo: parseDate(current.valid_to),
      fingerprintSha256: current.fingerprint256 ?? null
    })
    current = current.issuerCertificate as DetailedPeerCertificate | undefined
    if (current && current.fingerprint256 === fingerprint) break
  }
  return chain
}

function stateOf(validTo: number | null, authorized: boolean | null, now: number): { state: TlsState; days: number | null } {
  const days = validTo === null ? null : Math.floor((validTo - now) / 86_400_000)
  if (validTo !== null && validTo < now) return { state: 'expired', days }
  if (authorized === false) return { state: 'untrusted', days }
  if (days !== null && days <= 30) return { state: 'expiring', days }
  return { state: 'valid', days }
}

function handshake(address: string, options: TlsProbeOptions, timeoutMs: number): Promise<{
  socket: TLSSocket
  peer: DetailedPeerCertificate
}> {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (error: Error | null, value?: { socket: TLSSocket; peer: DetailedPeerCertificate }): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      if (error) reject(error)
      else if (value) resolve(value)
    }
    const socket = tlsConnect({
      host: address,
      port: options.port,
      servername: options.host,
      rejectUnauthorized: false,
      ALPNProtocols: ['http/1.1'],
      timeout: timeoutMs
    })
    const timer = setTimeout(() => {
      socket.destroy()
      finish(new Error(`Délai TLS dépassé (${timeoutMs} ms)`))
    }, timeoutMs)
    socket.once('secureConnect', () => {
      try {
        const peer = socket.getPeerCertificate(true)
        if (!peer || !peer.raw) {
          socket.destroy()
          finish(new Error('Aucun certificat présenté'))
          return
        }
        finish(null, { socket, peer })
      } catch (error) {
        socket.destroy()
        finish(error instanceof Error ? error : new Error(String(error)))
      }
    })
    socket.once('timeout', () => {
      socket.destroy()
      finish(new Error('Délai dépassé pendant la poignée de main TLS'))
    })
    socket.once('error', (error) => finish(error))
  })
}

/** Réalise la poignée de main et construit la description complète du certificat. */
export async function probeCertificate(options: TlsProbeOptions): Promise<CertificateInfo> {
  const timeoutMs = Math.min(options.timeoutMs ?? 10_000, 20_000)
  const now = options.now ?? Date.now()
  const addresses = await options.http.resolvePublic(options.host)
  let lastError: Error | null = null

  for (const entry of addresses.slice(0, 3)) {
    let socket: TLSSocket | null = null
    try {
      const handshakeResult = await handshake(entry.address, options, timeoutMs)
      socket = handshakeResult.socket
      const peer = handshakeResult.peer
      const cert = new X509Certificate(peer.raw)
      const validFrom = parseDate(cert.validFromDate ?? cert.validFrom)
      const validTo = parseDate(cert.validToDate ?? cert.validTo)
      const key = keyDetails(cert)
      const authorized = socket.authorized
      // checkHost renvoie le nom correspondant lorsqu'il est couvert, undefined sinon.
      const hostnameMatch = (() => {
        try {
          return cert.checkHost(options.host, { subject: 'default', wildcards: true }) ?? null
        } catch {
          return null
        }
      })()
      const errors: string[] = []
      if (!authorized && socket.authorizationError) errors.push(String(socket.authorizationError))
      if (!hostnameMatch) errors.push(`Nom d’hôte absent du certificat : ${options.host}`)
      if (validTo !== null && validTo < now) errors.push('Certificat expiré')
      const { state, days } = stateOf(validTo, authorized, now)
      const issuerCn = cert.issuer.split('\n').find((line) => line.startsWith('CN='))?.slice(3) ?? cert.issuer
      const issuerOrg = cert.issuer.split('\n').find((line) => line.startsWith('O='))?.slice(2) ?? null
      const cipher = socket.getCipher()

      return {
        host: options.host,
        port: options.port,
        state,
        subject: cert.subject,
        issuer: issuerCn,
        issuerOrg,
        serialNumber: cert.serialNumber ?? null,
        validFrom,
        validTo,
        daysRemaining: days,
        altNames: parseAltNames(cert.subjectAltName),
        keyType: key.type,
        keyBits: key.bits,
        signatureAlgorithm: cert.signatureAlgorithm ?? null,
        fingerprintSha256: cert.fingerprint256 ?? null,
        fingerprintSha1: cert.fingerprint ?? null,
        chain: chainOf(peer),
        protocol: socket.getProtocol() ?? null,
        cipher: cipher ? `${cipher.name} (${cipher.standardName})` : null,
        selfSigned: cert.subject === cert.issuer,
        errors,
        source: 'tls'
      }
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
    } finally {
      socket?.destroy()
    }
  }

  throw new HttpError('tls', lastError?.message ?? 'Poignée de main TLS impossible', `${options.host}:${options.port}`)
}

export class TlsService {
  private readonly http: HttpClient

  constructor(options: { http: HttpClient }) {
    this.http = options.http
  }

  async probe(host: string, port: number, timeoutMs = 10_000): Promise<{ certificate: CertificateInfo | null; report: SourceReport }> {
    const output = await runConnector(
      { id: 'tls', label: 'Certificat TLS du service', docsUrl: 'https://www.rfc-editor.org/rfc/rfc8446' },
      async () => {
        const certificate = await probeCertificate({ host, port, http: this.http, timeoutMs })
        return { data: certificate, url: `https://${host}:${port}/`, note: certificate.errors.length > 0 ? certificate.errors.join(' ; ') : null }
      }
    )
    return { certificate: output.data, report: output.report }
  }
}
