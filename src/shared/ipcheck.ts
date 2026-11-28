/**
 * Classification des adresses IP. InternetDNA ne contacte que des adresses
 * publiquement routables : toute adresse privée, réservée, de documentation,
 * de bouclage ou de liaison locale est refusée (protection SSRF).
 */

import { ipv4ToInt, isValidIPv4 } from './iputil'

export type IpFamily = 4 | 6

export interface IpAssessment {
  public: boolean
  family: IpFamily | null
  reason: string | null
}

const V4_BLOCKED: { cidr: string; reason: string }[] = [
  { cidr: '0.0.0.0/8', reason: 'réseau « ce réseau »' },
  { cidr: '10.0.0.0/8', reason: 'adresse privée' },
  { cidr: '100.64.0.0/10', reason: 'espace de traduction d’adresses' },
  { cidr: '127.0.0.0/8', reason: 'bouclage local' },
  { cidr: '169.254.0.0/16', reason: 'adresse de liaison locale' },
  { cidr: '172.16.0.0/12', reason: 'adresse privée' },
  { cidr: '192.0.0.0/24', reason: 'protocoles spéciaux' },
  { cidr: '192.0.2.0/24', reason: 'documentation' },
  { cidr: '192.168.0.0/16', reason: 'adresse privée' },
  { cidr: '198.18.0.0/15', reason: 'banc d’essai' },
  { cidr: '198.51.100.0/24', reason: 'documentation' },
  { cidr: '203.0.113.0/24', reason: 'documentation' },
  { cidr: '224.0.0.0/4', reason: 'multicast' },
  { cidr: '240.0.0.0/4', reason: 'adresse réservée' }
]

function inV4Cidr(ipInt: number, network: string, prefix: number): boolean {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  return (ipInt & mask) >>> 0 === (ipv4ToInt(network) & mask) >>> 0
}

export function parseIPv6(input: string): bigint | null {
  const raw = input.trim()
  if (!raw || /[^0-9a-fA-F:.]/.test(raw)) return null
  if ((raw.match(/::/g) ?? []).length > 1) return null

  let head = raw
  let tail = ''
  const lastColon = raw.lastIndexOf(':')
  const maybeV4 = raw.slice(lastColon + 1)
  if (maybeV4.includes('.')) {
    if (!isValidIPv4(maybeV4)) return null
    const n = ipv4ToInt(maybeV4)
    tail = `${((n >>> 16) & 0xffff).toString(16)}:${(n & 0xffff).toString(16)}`
    head = raw.slice(0, lastColon + 1) + tail
  }

  const hasGap = head.includes('::')
  const [leftRaw, rightRaw] = hasGap ? head.split('::') : [head, null]
  const left = leftRaw ? leftRaw.split(':') : []
  const right = rightRaw === null ? [] : rightRaw ? rightRaw.split(':') : []
  const groups = [...left, ...right]
  const clean = groups.filter((group) => group.length > 0)
  if (clean.some((group) => !/^[0-9a-fA-F]{1,4}$/.test(group))) return null
  const missing = 8 - clean.length
  if (hasGap ? missing < 1 : missing !== 0) return null

  const expanded = [...left.filter(Boolean)]
  for (let i = 0; i < missing; i++) expanded.push('0')
  expanded.push(...right.filter(Boolean))

  let value = 0n
  for (const group of expanded) value = (value << 16n) + BigInt(parseInt(group, 16))
  return value
}

function inV6Range(value: bigint, network: bigint, prefix: number): boolean {
  const shift = BigInt(128 - prefix)
  return value >> shift === network >> shift
}

const V6_BLOCKED: { network: bigint; prefix: number; reason: string }[] = [
  { network: 0n, prefix: 128, reason: 'adresse non spécifiée' },
  { network: 1n, prefix: 128, reason: 'bouclage local' },
  { network: parseIPv6('64:ff9b::') ?? 0n, prefix: 96, reason: 'traduction NAT64' },
  { network: parseIPv6('100::') ?? 0n, prefix: 64, reason: 'adresse de rejet' },
  { network: parseIPv6('2001:db8::') ?? 0n, prefix: 32, reason: 'documentation' },
  { network: parseIPv6('2001::') ?? 0n, prefix: 32, reason: 'infrastructure Teredo' },
  { network: parseIPv6('fc00::') ?? 0n, prefix: 7, reason: 'adresse locale unique' },
  { network: parseIPv6('fe80::') ?? 0n, prefix: 10, reason: 'liaison locale' },
  { network: parseIPv6('ff00::') ?? 0n, prefix: 8, reason: 'multicast' }
]

/** Évalue une adresse IP et explique le refus éventuel. */
export function assessIp(input: string): IpAssessment {
  const ip = input.trim()
  if (isValidIPv4(ip)) {
    const value = ipv4ToInt(ip)
    for (const block of V4_BLOCKED) {
      const [network, prefixText] = block.cidr.split('/')
      if (inV4Cidr(value, network, Number(prefixText))) {
        return { public: false, family: 4, reason: block.reason }
      }
    }
    return { public: true, family: 4, reason: null }
  }
  const v6 = parseIPv6(ip)
  if (v6 === null) return { public: false, family: null, reason: 'adresse IP invalide' }
  // Adresses IPv4 projetées (::ffff:a.b.c.d) : on applique les règles IPv4.
  if (inV6Range(v6, parseIPv6('::ffff:0:0') ?? 0n, 96)) {
    const v4 = [(v6 >> 24n) & 0xffn, (v6 >> 16n) & 0xffn, (v6 >> 8n) & 0xffn, v6 & 0xffn]
    const mapped = v4.map((part) => Number(part)).join('.')
    const inner = assessIp(mapped)
    return inner.public ? { public: true, family: 6, reason: null } : { ...inner, family: 6 }
  }
  for (const block of V6_BLOCKED) {
    if (inV6Range(v6, block.network, block.prefix)) {
      return { public: false, family: 6, reason: block.reason }
    }
  }
  return { public: true, family: 6, reason: null }
}

export function isPublicIp(input: string): boolean {
  return assessIp(input).public
}

export function ipFamily(input: string): IpFamily | null {
  return assessIp(input).family
}

const IPV6_LITERAL = /^[0-9a-fA-F:.]*:[0-9a-fA-F:.]*$/

export function looksLikeIpLiteral(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '')
  return isValidIPv4(bare) || IPV6_LITERAL.test(bare)
}
