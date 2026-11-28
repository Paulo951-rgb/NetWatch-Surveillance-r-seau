import type { TechSignature } from '../technologies'

/** Serveurs, plateformes backend, CDN et protections visibles. */
export const INFRASTRUCTURE_SIGNATURES: TechSignature[] = [
  {
    id: 'nginx',
    name: 'nginx',
    category: 'web-server',
    description: 'Serveur web et proxy inverse.',
    headers: [{ header: 'server', pattern: '^nginx(?:/([0-9.]+))?' }],
    version: 'nginx/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'apache',
    name: 'Apache HTTP Server',
    category: 'web-server',
    description: 'Serveur web.',
    headers: [{ header: 'server', pattern: '^Apache(?:/([0-9.]+))?' }],
    version: 'Apache/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'iis',
    name: 'Microsoft IIS',
    category: 'web-server',
    description: 'Serveur web Microsoft.',
    headers: [
      { header: 'server', pattern: 'Microsoft-IIS/([0-9.]+)' },
      { header: 'x-powered-by', pattern: '^ASP\\.NET$' }
    ],
    version: 'Microsoft-IIS/([0-9]+\\.[0-9]+)',
    confidence: 'high'
  },
  {
    id: 'litespeed',
    name: 'LiteSpeed',
    category: 'web-server',
    description: 'Serveur web LiteSpeed.',
    headers: [{ header: 'server', pattern: 'LiteSpeed' }],
    confidence: 'high'
  },
  {
    id: 'caddy',
    name: 'Caddy',
    category: 'web-server',
    description: 'Serveur web avec HTTPS automatique.',
    headers: [{ header: 'server', pattern: '^Caddy' }],
    confidence: 'medium'
  },
  {
    id: 'openresty',
    name: 'OpenResty',
    category: 'web-server',
    description: 'nginx avec modules Lua.',
    headers: [{ header: 'server', pattern: 'openresty/([0-9.]+)' }],
    version: 'openresty/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'envoy',
    name: 'Envoy',
    category: 'web-server',
    description: 'Proxy de service (souvent Istio).',
    headers: [{ header: 'server', pattern: '^envoy$' }],
    confidence: 'medium'
  },
  {
    id: 'php',
    name: 'PHP',
    category: 'framework-backend',
    description: 'Langage serveur.',
    headers: [{ header: 'x-powered-by', pattern: '^PHP/([0-9.]+)' }],
    cookie: ['^PHPSESSID$'],
    version: 'PHP/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'aspnet',
    name: 'ASP.NET',
    category: 'framework-backend',
    description: 'Framework serveur Microsoft.',
    headers: [
      { header: 'x-powered-by', pattern: '^ASP\\.NET$' },
      { header: 'x-aspnet-version', pattern: '([0-9.]+)' }
    ],
    cookie: ['^ASP\\.NET_SessionId$', '^\\.AspNetCore\\.'],
    version: 'x-aspnet-version:\\s*([0-9.]+)',
    confidence: 'high'
  },
  {
    id: 'express',
    name: 'Express',
    category: 'framework-backend',
    description: 'Framework Node.js.',
    headers: [{ header: 'x-powered-by', pattern: '^Express$' }],
    confidence: 'high'
  },
  {
    id: 'rails',
    name: 'Ruby on Rails',
    category: 'framework-backend',
    description: 'Framework Ruby.',
    headers: [
      { header: 'x-runtime', pattern: '^[0-9.]+$' },
      { header: 'x-powered-by', pattern: 'Phusion Passenger' }
    ],
    cookie: ['_rails', '_session_id'],
    confidence: 'medium'
  },
  {
    id: 'laravel',
    name: 'Laravel',
    category: 'framework-backend',
    description: 'Framework PHP.',
    cookie: ['^laravel_session$', '^XSRF-TOKEN$'],
    html: ['laravel'],
    confidence: 'medium'
  },
  {
    id: 'django',
    name: 'Django',
    category: 'framework-backend',
    description: 'Framework Python.',
    html: ['csrfmiddlewaretoken'],
    cookie: ['^csrftoken$'],
    confidence: 'medium'
  },
  {
    id: 'spring',
    name: 'Spring',
    category: 'framework-backend',
    description: 'Framework Java.',
    headers: [{ header: 'x-application-context', pattern: '.' }],
    cookie: ['^JSESSIONID$'],
    confidence: 'medium'
  },
  {
    id: 'werkzeug',
    name: 'Werkzeug / Flask',
    category: 'framework-backend',
    description: 'Stack Python.',
    headers: [{ header: 'server', pattern: 'Werkzeug/([0-9.]+)' }],
    version: 'Werkzeug/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'gunicorn',
    name: 'Gunicorn',
    category: 'framework-backend',
    description: 'Serveur applicatif Python.',
    headers: [{ header: 'server', pattern: 'gunicorn/([0-9.]+)' }],
    version: 'gunicorn/([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    category: 'cdn',
    description: 'CDN, proxy inverse et protection.',
    headers: [{ header: 'cf-ray', pattern: '.' }, { header: 'server', pattern: 'cloudflare' }],
    confidence: 'high'
  },
  {
    id: 'fastly',
    name: 'Fastly',
    category: 'cdn',
    description: 'CDN et edge computing.',
    headers: [
      { header: 'x-served-by', pattern: 'cache-' },
      { header: 'x-fastly-request-id', pattern: '.' },
      { header: 'via', pattern: 'varnish' }
    ],
    confidence: 'high'
  },
  {
    id: 'akamai',
    name: 'Akamai',
    category: 'cdn',
    description: 'CDN et protection.',
    headers: [
      { header: 'x-akamai-transformed', pattern: '.' },
      { header: 'server', pattern: 'AkamaiGHost' }
    ],
    confidence: 'high'
  },
  {
    id: 'cloudfront',
    name: 'Amazon CloudFront',
    category: 'cdn',
    description: 'CDN AWS.',
    headers: [{ header: 'x-amz-cf-id', pattern: '.' }, { header: 'via', pattern: 'cloudfront' }],
    confidence: 'high'
  },
  {
    id: 'azure-frontdoor',
    name: 'Azure Front Door',
    category: 'cdn',
    description: 'CDN et point d’entrée Azure.',
    headers: [{ header: 'x-azure-ref', pattern: '.' }],
    confidence: 'high'
  },
  {
    id: 'varnish',
    name: 'Varnish',
    category: 'web-server',
    description: 'Cache HTTP.',
    headers: [{ header: 'x-varnish', pattern: '.' }, { header: 'via', pattern: 'varnish' }],
    confidence: 'medium'
  },
  {
    id: 'vercel',
    name: 'Vercel',
    category: 'hosting',
    description: 'Plateforme d’hébergement front-end.',
    headers: [{ header: 'x-vercel-id', pattern: '.' }, { header: 'server', pattern: 'Vercel' }],
    confidence: 'high'
  },
  {
    id: 'netlify',
    name: 'Netlify',
    category: 'hosting',
    description: 'Plateforme d’hébergement front-end.',
    headers: [{ header: 'server', pattern: 'Netlify' }, { header: 'x-nf-request-id', pattern: '.' }],
    confidence: 'high'
  },
  {
    id: 'github-pages',
    name: 'GitHub Pages',
    category: 'hosting',
    description: 'Hébergement statique GitHub.',
    headers: [
      { header: 'server', pattern: 'GitHub\\.com' },
      { header: 'x-github-request-id', pattern: '.' }
    ],
    confidence: 'medium'
  },
  {
    id: 'recaptcha',
    name: 'Google reCAPTCHA',
    category: 'security',
    description: 'Protection anti-robot.',
    script: ['recaptcha/(?:api|enterprise)/', 'google\\.com/recaptcha'],
    html: ['g-recaptcha', 'grecaptcha'],
    confidence: 'high'
  },
  {
    id: 'hcaptcha',
    name: 'hCaptcha',
    category: 'security',
    description: 'Protection anti-robot.',
    script: ['hcaptcha\\.com/1/api\\.js'],
    html: ['h-captcha'],
    confidence: 'high'
  },
  {
    id: 'turnstile',
    name: 'Cloudflare Turnstile',
    category: 'security',
    description: 'Protection anti-robot.',
    script: ['challenges\\.cloudflare\\.com/turnstile'],
    html: ['cf-turnstile'],
    confidence: 'high'
  }
]
