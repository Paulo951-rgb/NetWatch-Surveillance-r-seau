import { describe, expect, it } from 'vitest'
import { normalizeTarget, rootDomainOf, validateHostInput } from '@shared/target'

describe('normalizeTarget', () => {
  it('accepte un domaine nu et ajoute HTTPS', () => {
    const result = normalizeTarget('example.com')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.target.host).toBe('example.com')
      expect(result.target.url).toBe('https://example.com/')
      expect(result.target.scheme).toBe('https')
      expect(result.target.port).toBe(443)
    }
  })

  it('conserve le chemin, retire les paramètres et le fragment', () => {
    const result = normalizeTarget('https://Example.COM/path/page?token=secret#frag')
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.target.host).toBe('example.com')
      expect(result.target.url).toBe('https://example.com/path/page')
    }
  })

  it('accepte un port explicitement autorisé', () => {
    const result = normalizeTarget('http://example.com:8080/app')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.target.url).toBe('http://example.com:8080/app')
  })

  it.each([
    ['', 'empty'],
    ['ftp://example.com', 'scheme'],
    ['https://user:pass@example.com', 'credentials'],
    ['http://127.0.0.1', 'ip-literal'],
    ['https://192.168.1.1', 'ip-literal'],
    ['https://[::1]', 'ip-literal'],
    ['http://localhost', 'local-host'],
    ['http://app.localhost', 'local-host'],
    ['http://printer.local', 'reserved-tld'],
    ['http://site.internal', 'reserved-tld'],
    ['https://example.com:22', 'port'],
    ['https://example.com:3000', 'port'],
    ['http://myhost', 'single-label'],
    ['https://exa mple.com', 'invalid'],
    ['https://-bad.example.com', 'invalid']
  ])('refuse %s (%s)', (input, code) => {
    const result = normalizeTarget(input)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe(code)
  })

  it('refuse les URL trop longues', () => {
    const result = normalizeTarget(`https://${'a'.repeat(3000)}.com`)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.code).toBe('too-long')
  })

  it('normalise un domaine international en punycode', () => {
    const result = normalizeTarget('https://münich.de')
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.target.host).toBe('xn--mnich-kva.de')
  })
})

describe('rootDomainOf', () => {
  it.each([
    ['example.com', 'example.com'],
    ['www.example.com', 'example.com'],
    ['api.shop.example.co.uk', 'example.co.uk'],
    ['a.b.example.fr', 'example.fr'],
    ['example.com.au', 'example.com.au']
  ])('%s → %s', (host, expected) => {
    expect(rootDomainOf(host)).toBe(expected)
  })
})

describe('validateHostInput', () => {
  it('renvoie l’hôte et le domaine racine', () => {
    expect(validateHostInput('https://www.example.com/x')).toEqual({
      ok: true,
      host: 'www.example.com',
      rootDomain: 'example.com'
    })
  })

  it('refuse une IP', () => {
    const result = validateHostInput('8.8.8.8')
    expect(result.ok).toBe(false)
  })
})
