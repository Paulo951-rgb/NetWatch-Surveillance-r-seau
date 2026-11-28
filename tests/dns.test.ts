import { describe, expect, it } from 'vitest'
import {
  dedupeRecords,
  findTxtByPrefix,
  guessDnsProvider,
  guessMxProvider,
  parseDmarcPolicy,
  parseDohAnswer,
  parseMx,
  parseSpfMechanisms,
  providerGuesses,
  unquoteTxt,
  type DohResponse
} from '../src/main/services/net/dns'

describe('analyse des réponses DoH', () => {
  it('normalise une réponse A et marque une adresse privée', () => {
    const response: DohResponse = {
      Status: 0,
      Answer: [
        { name: 'www.example.com.', type: 1, TTL: 300, data: '93.184.216.34' },
        { name: 'www.example.com.', type: 1, TTL: 300, data: '10.0.0.4' }
      ]
    }
    const records = parseDohAnswer('A', 'www.example.com', response, 'doh-cloudflare')
    expect(records).toHaveLength(2)
    expect(records[0]).toMatchObject({ type: 'A', name: 'www.example.com', value: '93.184.216.34', ttl: 300 })
    expect(records[0].detail).toBeNull()
    expect(records[1].detail).toContain('non publique')
  })

  it('conserve un CNAME croisé dans une réponse A', () => {
    const response: DohResponse = {
      Answer: [
        { name: 'shop.example.com.', type: 5, TTL: 60, data: 'stores.example.net.' },
        { name: 'stores.example.net.', type: 1, TTL: 60, data: '203.0.114.8' }
      ]
    }
    const records = parseDohAnswer('A', 'shop.example.com', response, 'doh-google')
    expect(records.map((record) => record.type)).toEqual(['CNAME', 'A'])
    expect(records[0].value).toBe('stores.example.net')
  })

  it('décode un TXT segmenté et échappé', () => {
    const response: DohResponse = {
      Answer: [{ name: '_dmarc.example.com.', type: 16, data: '"v=DMARC1; p=reject; " "rua=mailto:dmarc@example.com"' }]
    }
    const records = parseDohAnswer('TXT', '_dmarc.example.com', response, 'doh-cloudflare')
    expect(records[0].value).toBe('v=DMARC1; p=reject; rua=mailto:dmarc@example.com')
  })

  it('extrait la priorité MX', () => {
    expect(parseMx('10 mail.example.com.')).toEqual({ priority: 10, host: 'mail.example.com' })
    expect(parseMx('mail.example.com')).toEqual({ priority: null, host: 'mail.example.com' })
  })

  it('normalise NS, CAA et SOA', () => {
    const ns = parseDohAnswer(
      'NS',
      'example.com',
      { Answer: [{ name: 'example.com.', type: 2, TTL: 3600, data: 'ns1.cloudflare.com.' }] },
      'doh-google'
    )
    expect(ns[0]).toMatchObject({ type: 'NS', value: 'ns1.cloudflare.com' })

    const caa = parseDohAnswer(
      'CAA',
      'example.com',
      { Answer: [{ name: 'example.com.', type: 257, TTL: 300, data: '0 issue "letsencrypt.org"' }] },
      'doh-google'
    )
    expect(caa).toHaveLength(1)
    expect(caa[0].type).toBe('CAA')
    expect(caa[0].value).toContain('letsencrypt.org')

    const soa = parseDohAnswer(
      'SOA',
      'example.com',
      {
        Answer: [
          {
            name: 'example.com.',
            type: 6,
            TTL: 900,
            data: 'ns1.example.com. hostmaster.example.com. 2024010101 7200 3600 1209600 300'
          }
        ]
      },
      'doh-google'
    )
    expect(soa).toHaveLength(1)
    expect(soa[0].type).toBe('SOA')
  })

  it('ignore les réponses sans données', () => {
    const records = parseDohAnswer('A', 'example.com', { Status: 3 }, 'doh-google')
    expect(records).toEqual([])
  })
})

describe('txt', () => {
  it('concatène les segments et dé-échappe', () => {
    expect(unquoteTxt('"v=spf1 " "include:_spf.example.com ~all"')).toBe('v=spf1 include:_spf.example.com ~all')
    expect(unquoteTxt('v=spf1 -all')).toBe('v=spf1 -all')
  })

  it('trouve un préfixe et lit la politique DMARC', () => {
    const records = parseDohAnswer(
      'TXT',
      '_dmarc.example.com',
      { Answer: [{ type: 16, data: '"v=DMARC1; p=quarantine; pct=100"' }] },
      'doh-google'
    )
    expect(findTxtByPrefix(records, 'v=dmarc1')).toContain('quarantine')
    expect(parseDmarcPolicy(findTxtByPrefix(records, 'v=DMARC1'))).toBe('quarantine')
    expect(parseDmarcPolicy(null)).toBeNull()
    expect(parseDmarcPolicy('v=DMARC1; rua=mailto:a@b.c')).toBeNull()
  })

  it('liste les mécanismes SPF', () => {
    expect(parseSpfMechanisms('v=spf1 include:_spf.example.com ip4:203.0.114.0/24 -all')).toEqual([
      'include:_spf.example.com',
      'ip4:203.0.114.0/24',
      '-all'
    ])
    expect(parseSpfMechanisms(null)).toEqual([])
  })
})

describe('déduplication et fournisseurs', () => {
  it('déduplique et trie', () => {
    const records = [
      { type: 'A' as const, name: 'b.example.com', value: '2.2.2.2', ttl: 60, priority: null, source: 'doh-google' as const, detail: null },
      { type: 'A' as const, name: 'a.example.com', value: '1.1.1.1', ttl: 60, priority: null, source: 'doh-google' as const, detail: null },
      { type: 'A' as const, name: 'b.example.com', value: '2.2.2.2', ttl: 60, priority: null, source: 'doh-cloudflare' as const, detail: null }
    ]
    const unique = dedupeRecords(records)
    expect(unique).toHaveLength(2)
    expect(unique[0].name).toBe('a.example.com')
  })

  it('reconnaît Cloudflare, Route 53 et Google Workspace', () => {
    expect(guessDnsProvider('ada.ns.cloudflare.com')).toBe('Cloudflare')
    expect(guessDnsProvider('ns-123.awsdns-45.org')).toBe('Amazon Route 53')
    expect(guessDnsProvider('ns1.example.com')).toBeNull()
    expect(guessMxProvider('aspmx.l.google.com')).toBe('Google Workspace')
    expect(guessMxProvider('mail.example.com')).toBeNull()
  })

  it('regroupe les preuves par fournisseur', () => {
    const guesses = providerGuesses('dns', [
      { value: 'ada.ns.cloudflare.com', source: 'doh-google' },
      { value: 'bob.ns.cloudflare.com', source: 'doh-cloudflare' }
    ])
    expect(guesses).toHaveLength(1)
    expect(guesses[0]).toMatchObject({ name: 'Cloudflare', kind: 'dns', confidence: 'medium' })
    expect(guesses[0].evidence).toHaveLength(2)
  })
})
