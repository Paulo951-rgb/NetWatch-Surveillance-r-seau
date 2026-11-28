import { describe, expect, it } from 'vitest'
import { assessIp, isPublicIp, looksLikeIpLiteral, parseIPv6 } from '@shared/ipcheck'

describe('assessIp IPv4', () => {
  it.each([
    '8.8.8.8',
    '104.20.23.154',
    '1.1.1.1',
    '203.0.114.1'
  ])('%s est publique', (ip) => {
    expect(isPublicIp(ip)).toBe(true)
  })

  it.each([
    ['10.1.2.3', 'adresse privée'],
    ['172.16.0.1', 'adresse privée'],
    ['192.168.1.1', 'adresse privée'],
    ['127.0.0.1', 'bouclage local'],
    ['169.254.10.1', 'adresse de liaison locale'],
    ['100.64.0.1', 'espace de traduction d’adresses'],
    ['192.0.2.1', 'documentation'],
    ['198.51.100.9', 'documentation'],
    ['203.0.113.9', 'documentation'],
    ['224.0.0.1', 'multicast'],
    ['240.0.0.1', 'adresse réservée'],
    ['0.0.0.0', 'réseau « ce réseau »']
  ])('%s est refusée (%s)', (ip, reason) => {
    const result = assessIp(ip)
    expect(result.public).toBe(false)
    expect(result.reason).toBe(reason)
  })
})

describe('assessIp IPv6', () => {
  it('reconnaît une adresse publique', () => {
    const result = assessIp('2606:4700:4700::1111')
    expect(result.public).toBe(true)
    expect(result.family).toBe(6)
  })

  it.each([
    '::1',
    '::',
    'fe80::1',
    'fc00::1',
    'fd12:3456::1',
    'ff02::1',
    '2001:db8::1'
  ])('%s est refusée', (ip) => {
    expect(assessIp(ip).public).toBe(false)
  })

  it('applique les règles IPv4 aux adresses projetées', () => {
    expect(assessIp('::ffff:127.0.0.1').public).toBe(false)
    expect(assessIp('::ffff:8.8.8.8').public).toBe(true)
  })

  it('refuse une IPv6 malformée', () => {
    expect(assessIp('2001:::1').public).toBe(false)
    expect(parseIPv6('not-an-ip')).toBeNull()
  })
})

describe('looksLikeIpLiteral', () => {
  it('détecte les littéraux', () => {
    expect(looksLikeIpLiteral('1.2.3.4')).toBe(true)
    expect(looksLikeIpLiteral('[::1]')).toBe(true)
    expect(looksLikeIpLiteral('example.com')).toBe(false)
  })
})
