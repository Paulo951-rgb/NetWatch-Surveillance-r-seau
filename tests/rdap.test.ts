import { describe, expect, it } from 'vitest'
import {
  parseAsnOrg,
  parseRdapDate,
  parseRdapDomain,
  parseRdapIp,
  registryFromUrl
} from '../src/main/services/net/rdap'
import { parseIpinfo } from '../src/main/services/net/asn'

const domainResponse = {
  ldhName: 'example.com',
  handle: '2336799_DOMAIN_COM-VRSN',
  status: ['client transfer prohibited', 'client delete prohibited'],
  events: [
    { eventAction: 'registration', eventDate: '1995-08-14T04:00:00Z' },
    { eventAction: 'expiration', eventDate: '2030-08-13T04:00:00Z' },
    { eventAction: 'last changed', eventDate: '2024-08-14T07:01:38Z' }
  ],
  entities: [
    {
      roles: ['registrar'],
      handle: '376',
      vcardArray: ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', 'RESERVED-Internet Assigned Numbers Authority']]]
    }
  ],
  secureDNS: { delegationSigned: true }
}

describe('RDAP domaine', () => {
  it('extrait le registrar, les dates, les statuts et DNSSEC', () => {
    const info = parseRdapDomain(domainResponse, 'https://rdap.verisign.com/com/v1/domain/example.com')
    expect(info).not.toBeNull()
    expect(info?.registrar).toBe('RESERVED-Internet Assigned Numbers Authority')
    expect(info?.createdAt).toBe(Date.parse('1995-08-14T04:00:00Z'))
    expect(info?.expiresAt).toBe(Date.parse('2030-08-13T04:00:00Z'))
    expect(info?.statuses).toContain('client transfer prohibited')
    expect(info?.dnssec).toBe(true)
    expect(info?.source).toBe('rdap-domain')
    expect(info?.sourceUrl).toContain('rdap.verisign.com')
  })

  it('renvoie null sans information exploitable', () => {
    expect(parseRdapDomain({}, 'https://rdap.example')).toBeNull()
  })

  it('ignore une date invalide', () => {
    expect(parseRdapDate('pas une date')).toBeNull()
    expect(parseRdapDate(undefined)).toBeNull()
  })
})

describe('RDAP adresse', () => {
  it('extrait préfixe, pays, organisation et registre', () => {
    const info = parseRdapIp(
      {
        handle: 'NET-93-184-216-0-1',
        name: 'EDGECAST-NETWORK',
        country: 'US',
        cidr0_cidrs: [{ v4prefix: '93.184.216.0', length: 24 }],
        entities: [
          {
            roles: ['registrant'],
            vcardArray: ['vcard', [['fn', {}, 'text', 'Edgecast Inc.']]]
          }
        ]
      },
      'https://rdap.arin.net/registry/ip/93.184.216.34'
    )
    expect(info).toMatchObject({
      name: 'EDGECAST-NETWORK',
      country: 'US',
      prefix: '93.184.216.0/24',
      registry: 'ARIN',
      organisation: 'Edgecast Inc.'
    })
  })

  it('identifie les cinq registres', () => {
    expect(registryFromUrl('https://rdap.db.ripe.net/ip/1.1.1.1')).toBe('RIPE NCC')
    expect(registryFromUrl('https://rdap.apnic.net/ip/1.1.1.1')).toBe('APNIC')
    expect(registryFromUrl('https://rdap.lacnic.net/rdap/ip/1.1.1.1')).toBe('LACNIC')
    expect(registryFromUrl('https://rdap.afrinic.net/rdap/ip/1.1.1.1')).toBe('AFRINIC')
    expect(registryFromUrl('https://example.com')).toBeNull()
  })
})

describe('ASN', () => {
  it('lit le format ipinfo', () => {
    const info = parseIpinfo(
      { ip: '104.16.132.229', city: 'San Francisco', country: 'US', org: 'AS13335 Cloudflare, Inc.', anycast: true },
      'https://ipinfo.io/104.16.132.229/json'
    )
    expect(info).toMatchObject({
      asn: 13335,
      asnName: 'Cloudflare, Inc.',
      org: 'AS13335 Cloudflare, Inc.',
      country: 'US',
      city: 'San Francisco',
      anycast: true
    })
  })

  it('analyse la forme « AS… nom »', () => {
    expect(parseAsnOrg('AS15169 Google LLC')).toMatchObject({ asn: 15169, name: 'Google LLC' })
    expect(parseAsnOrg('Google LLC')).toBeNull()
    expect(parseAsnOrg(null)).toBeNull()
  })
})
