import { describe, expect, it } from 'vitest'
import { compileSignature, compileSignatures, detectTechnologies } from '../src/main/analysis/technologies'
import { detectExternalServices, extractExternalResources } from '../src/main/analysis/services'
import { ALL_SIGNATURES } from '../src/main/analysis/signatures'
import type { HtmlSignals } from '../src/main/analysis/http-analysis'
import { makeHttp, makeTarget } from './factories'

const signatures = compileSignatures(ALL_SIGNATURES)

function signals(overrides: Partial<{ headers: Record<string, string>; html: string; signals: HtmlSignals; cookies: string[]; url: string }> = {}) {
  return {
    headers: {},
    html: '<html></html>',
    signals: {
      title: null,
      description: null,
      generator: null,
      scriptUrls: [],
      linkUrls: [],
      iframeUrls: [],
      formActions: [],
      meta: {}
    },
    cookies: [],
    url: 'https://www.example.com/',
    ...overrides
  }
}

describe('détection technologique', () => {
  it('détecte Nginx et sa version depuis l’en-tête', () => {
    const result = detectTechnologies(signals({ headers: { server: 'nginx/1.25.3' } }), signatures)
    const nginx = result.find((technology) => technology.signatureId === 'nginx')
    expect(nginx).toBeDefined()
    expect(nginx).toMatchObject({ category: 'web-server', version: '1.25.3', method: 'header', confidence: 'high' })
    expect(nginx?.evidence[0].detail).toContain('server: nginx/1.25.3')
  })

  it('ne devine jamais une version absente', () => {
    const result = detectTechnologies(signals({ headers: { server: 'nginx' } }), signatures)
    const nginx = result.find((technology) => technology.signatureId === 'nginx')
    expect(nginx?.version).toBeNull()
  })

  it('détecte un CMS via le générateur déclaré', () => {
    const result = detectTechnologies(
      signals({
        html: '<meta name="generator" content="WordPress 6.4.2">',
        signals: { ...signals().signals, generator: 'WordPress 6.4.2' }
      }),
      signatures
    )
    const wordpress = result.find((technology) => technology.name === 'WordPress')
    expect(wordpress).toMatchObject({ category: 'cms', version: '6.4.2', method: 'meta' })
  })

  it('détecte une bibliothèque via une ressource', () => {
    const result = detectTechnologies(
      signals({
        signals: {
          ...signals().signals,
          scriptUrls: ['https://code.jquery.com/jquery-3.7.1.min.js']
        }
      }),
      signatures
    )
    expect(result.some((technology) => technology.name === 'jQuery')).toBe(true)
  })

  it('ne détecte rien sans preuve', () => {
    expect(detectTechnologies(signals(), signatures)).toEqual([])
  })

  it('ignore une signature dont l’expression est invalide', () => {
    const compiled = compileSignature({
      id: 'broken',
      name: 'Cassé',
      category: 'other',
      description: '',
      html: ['([a-z']
    })
    expect(compiled.compiledHtml).toEqual([])
    expect(() => detectTechnologies(signals({ html: '([a-z' }), [compiled])).not.toThrow()
  })

  it('respecte la casse des en-têtes normalisés', () => {
    const result = detectTechnologies(signals({ headers: { 'x-powered-by': 'PHP/8.2.1' } }), signatures)
    expect(result.some((technology) => technology.name.includes('PHP'))).toBe(true)
  })
})

describe('services externes', () => {
  const target = makeTarget()
  const summary = makeHttp({
    scriptUrls: [
      'https://www.googletagmanager.com/gtag/js?id=G-XXXX',
      'https://www.googletagmanager.com/gtag/js?id=G-YYYY',
      'https://www.example.com/local.js'
    ],
    iframeUrls: ['https://www.youtube.com/embed/abc'],
    formActions: ['https://formspree.io/f/xyz'],
    linkUrls: ['https://fonts.googleapis.com/css2?family=Inter']
  })

  it('extrait seulement les domaines externes et déduplique', () => {
    const resources = extractExternalResources(summary, target)
    expect(resources.map((resource) => resource.host)).toEqual(
      expect.arrayContaining(['www.googletagmanager.com', 'www.youtube.com', 'formspree.io', 'fonts.googleapis.com'])
    )
    expect(resources.filter((resource) => resource.host === 'www.googletagmanager.com')).toHaveLength(1)
    expect(resources.some((resource) => resource.host.endsWith('example.com'))).toBe(false)
  })

  it('associe les services du catalogue avec leur méthode', () => {
    const services = detectExternalServices(summary, target)
    const youtube = services.find((service) => service.name === 'YouTube')
    expect(youtube).toMatchObject({ category: 'video', confidence: 'high', method: 'iframe' })
    const fonts = services.find((service) => service.domain.includes('fonts.googleapis.com'))
    expect(fonts).toBeDefined()
    const form = services.find((service) => service.domain.includes('formspree'))
    expect(form?.confidence).toBe('low')
  })

  it('détecte un CDN à partir d’un en-tête', () => {
    const services = detectExternalServices(makeHttp({ headers: [...makeHttp().headers, { name: 'cf-ray', value: '7f00' }] }), target)
    expect(services.some((service) => service.name === 'Cloudflare' && service.method === 'header')).toBe(true)
  })

  it('renvoie une liste vide sans document', () => {
    expect(detectExternalServices(null, target)).toEqual([])
  })

  it('ignore les URL non HTTP et les formulaires relatifs', () => {
    const resources = extractExternalResources(
      makeHttp({ scriptUrls: ['javascript:void(0)', '#', 'mailto:a@b.c', '/local.js'], formActions: ['/submit'] }),
      target
    )
    expect(resources).toEqual([])
  })
})
