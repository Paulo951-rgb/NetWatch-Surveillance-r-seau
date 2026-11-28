import { describe, expect, it } from 'vitest'
import { parseCtEntries } from '../src/main/services/net/ct'
import { parseAltNames } from '../src/main/services/net/tls'

describe('Certificate Transparency', () => {
  it('filtre le domaine, nettoie les jokers et déduplique', () => {
    const entries = [
      { common_name: 'www.example.com', name_value: 'www.example.com\n*.example.com', entry_timestamp: '2024-05-01T10:00:00Z' },
      { common_name: 'example.com', name_value: 'mail.example.com', entry_timestamp: '2024-01-01T10:00:00Z' },
      { common_name: 'evil.example.net', name_value: 'evil.example.net', entry_timestamp: '2024-01-01T10:00:00Z' },
      { common_name: 'www.example.com', name_value: 'www.example.com', entry_timestamp: '2023-12-01T10:00:00Z' }
    ]
    const names = parseCtEntries(entries, 'example.com')
    expect(names.map((entry) => entry.name)).toEqual(['example.com', 'mail.example.com', 'www.example.com'])
    expect(names.find((entry) => entry.name === 'www.example.com')?.firstSeenAt).toBe(
      Date.parse('2023-12-01T10:00:00Z')
    )
  })

  it('ignore les entrées invalides et respecte la limite', () => {
    const entries = [
      null,
      'texte',
      { common_name: 'pas un domaine', name_value: '' },
      ...Array.from({ length: 20 }, (_, index) => ({
        common_name: `h${index}.example.com`,
        name_value: `h${index}.example.com`
      }))
    ]
    const names = parseCtEntries(entries, 'example.com', 5)
    expect(names).toHaveLength(5)
  })

  it('rejette une racine absente du certificat', () => {
    expect(parseCtEntries([{ common_name: 'example.org', name_value: 'example.org' }], 'example.com')).toEqual([])
  })
})

describe('noms alternatifs TLS', () => {
  it('lit les entrées DNS et ignore les adresses IP', () => {
    expect(parseAltNames('DNS:example.com, DNS:*.example.com, IP Address:93.184.216.34')).toEqual([
      'example.com',
      '*.example.com'
    ])
  })

  it('gère une valeur absente ou vide', () => {
    expect(parseAltNames(undefined)).toEqual([])
    expect(parseAltNames('')).toEqual([])
  })
})
