import type { ServiceCategory } from '@shared/types'

export interface ServiceCatalogEntry {
  name: string
  domain: string
  category: ServiceCategory
}

/**
 * Catalogue de domaines tiers connus. Sert uniquement à nommer un domaine
 * effectivement référencé par la page : aucune requête n'est faite vers ces
 * domaines et un domaine absent du catalogue reste affiché avec son nom d'hôte.
 */
export const SERVICE_CATALOG: ServiceCatalogEntry[] = [
  { name: 'Google Analytics', domain: 'google-analytics.com', category: 'analytics' },
  { name: 'Google Analytics', domain: 'analytics.google.com', category: 'analytics' },
  { name: 'Google Tag Manager', domain: 'googletagmanager.com', category: 'tag-manager' },
  { name: 'Google Ads', domain: 'googlesyndication.com', category: 'advertising' },
  { name: 'Google Ads', domain: 'doubleclick.net', category: 'advertising' },
  { name: 'Google Ads', domain: 'googleadservices.com', category: 'advertising' },
  { name: 'Google Fonts', domain: 'fonts.googleapis.com', category: 'fonts' },
  { name: 'Google Fonts', domain: 'fonts.gstatic.com', category: 'fonts' },
  { name: 'Google reCAPTCHA', domain: 'www.google.com', category: 'other' },
  { name: 'YouTube', domain: 'youtube.com', category: 'video' },
  { name: 'YouTube', domain: 'youtube-nocookie.com', category: 'video' },
  { name: 'YouTube', domain: 'ytimg.com', category: 'video' },
  { name: 'Meta / Facebook', domain: 'facebook.net', category: 'advertising' },
  { name: 'Meta / Facebook', domain: 'facebook.com', category: 'social' },
  { name: 'Instagram', domain: 'cdninstagram.com', category: 'social' },
  { name: 'LinkedIn', domain: 'licdn.com', category: 'advertising' },
  { name: 'LinkedIn', domain: 'linkedin.com', category: 'social' },
  { name: 'TikTok', domain: 'tiktok.com', category: 'advertising' },
  { name: 'Pinterest', domain: 'pinimg.com', category: 'social' },
  { name: 'X (Twitter)', domain: 'twimg.com', category: 'social' },
  { name: 'X (Twitter)', domain: 'twitter.com', category: 'social' },
  { name: 'Cloudflare', domain: 'cloudflare.com', category: 'cdn' },
  { name: 'Cloudflare', domain: 'cloudflareinsights.com', category: 'analytics' },
  { name: 'Cloudflare Turnstile', domain: 'challenges.cloudflare.com', category: 'other' },
  { name: 'jsDelivr', domain: 'jsdelivr.net', category: 'cdn' },
  { name: 'unpkg', domain: 'unpkg.com', category: 'cdn' },
  { name: 'cdnjs', domain: 'cdnjs.cloudflare.com', category: 'cdn' },
  { name: 'Bootstrap CDN', domain: 'bootstrapcdn.com', category: 'cdn' },
  { name: 'Amazon CloudFront', domain: 'cloudfront.net', category: 'cdn' },
  { name: 'Akamai', domain: 'akamaihd.net', category: 'cdn' },
  { name: 'Akamai', domain: 'akamaized.net', category: 'cdn' },
  { name: 'Fastly', domain: 'fastly.net', category: 'cdn' },
  { name: 'Vercel', domain: 'vercel.app', category: 'cdn' },
  { name: 'Netlify', domain: 'netlify.app', category: 'cdn' },
  { name: 'GitHub', domain: 'githubusercontent.com', category: 'cdn' },
  { name: 'GitHub', domain: 'github.com', category: 'other' },
  { name: 'Stripe', domain: 'stripe.com', category: 'payment' },
  { name: 'PayPal', domain: 'paypal.com', category: 'payment' },
  { name: 'PayPal', domain: 'paypalobjects.com', category: 'payment' },
  { name: 'Shopify', domain: 'shopify.com', category: 'ecommerce' },
  { name: 'Shopify', domain: 'shopifycdn.com', category: 'ecommerce' },
  { name: 'Wix', domain: 'wixstatic.com', category: 'ecommerce' },
  { name: 'Squarespace', domain: 'squarespace.com', category: 'ecommerce' },
  { name: 'Hotjar', domain: 'hotjar.com', category: 'analytics' },
  { name: 'Hotjar', domain: 'hotjar.io', category: 'analytics' },
  { name: 'Microsoft Clarity', domain: 'clarity.ms', category: 'analytics' },
  { name: 'Mixpanel', domain: 'mxpnl.com', category: 'analytics' },
  { name: 'Segment', domain: 'segment.com', category: 'analytics' },
  { name: 'Segment', domain: 'segment.io', category: 'analytics' },
  { name: 'Plausible', domain: 'plausible.io', category: 'analytics' },
  { name: 'Fathom', domain: 'usefathom.com', category: 'analytics' },
  { name: 'Matomo', domain: 'matomo.cloud', category: 'analytics' },
  { name: 'HubSpot', domain: 'hubspot.com', category: 'analytics' },
  { name: 'HubSpot', domain: 'hs-scripts.com', category: 'analytics' },
  { name: 'Mailchimp', domain: 'chimpstatic.com', category: 'analytics' },
  { name: 'Mailchimp', domain: 'list-manage.com', category: 'analytics' },
  { name: 'Intercom', domain: 'intercom.io', category: 'chat' },
  { name: 'Intercom', domain: 'intercomcdn.com', category: 'chat' },
  { name: 'Crisp', domain: 'crisp.chat', category: 'chat' },
  { name: 'tawk.to', domain: 'tawk.to', category: 'chat' },
  { name: 'Drift', domain: 'driftt.com', category: 'chat' },
  { name: 'Zendesk', domain: 'zendesk.com', category: 'support' },
  { name: 'Zendesk', domain: 'zdassets.com', category: 'support' },
  { name: 'Disqus', domain: 'disqus.com', category: 'social' },
  { name: 'Vimeo', domain: 'vimeo.com', category: 'video' },
  { name: 'Vimeo', domain: 'vimeocdn.com', category: 'video' },
  { name: 'Adobe Fonts', domain: 'typekit.net', category: 'fonts' },
  { name: 'Sentry', domain: 'sentry.io', category: 'monitoring' },
  { name: 'Sentry', domain: 'sentry-cdn.com', category: 'monitoring' },
  { name: 'New Relic', domain: 'newrelic.com', category: 'monitoring' },
  { name: 'New Relic', domain: 'nr-data.net', category: 'monitoring' },
  { name: 'Datadog', domain: 'datadoghq-browser-agent.com', category: 'monitoring' },
  { name: 'Algolia', domain: 'algolia.net', category: 'other' },
  { name: 'Algolia', domain: 'algolianet.com', category: 'other' },
  { name: 'Auth0', domain: 'auth0.com', category: 'other' },
  { name: 'OneSignal', domain: 'onesignal.com', category: 'other' },
  { name: 'Gravatar', domain: 'gravatar.com', category: 'other' },
  { name: 'hCaptcha', domain: 'hcaptcha.com', category: 'other' },
  { name: 'Microsoft', domain: 'microsoft.com', category: 'other' },
  { name: 'Microsoft', domain: 'office.com', category: 'other' },
  { name: 'Apple', domain: 'apple.com', category: 'other' },
  { name: 'Amazon', domain: 'amazonaws.com', category: 'cdn' },
  { name: 'Azure', domain: 'azureedge.net', category: 'cdn' },
  { name: 'Azure', domain: 'azure.com', category: 'other' }
]

/** Correspondance la plus spécifique (suffixe le plus long) pour un hôte. */
export function matchServiceHost(hostname: string): ServiceCatalogEntry | null {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  let best: ServiceCatalogEntry | null = null
  let bestLength = 0
  for (const entry of SERVICE_CATALOG) {
    if (host === entry.domain || host.endsWith(`.${entry.domain}`)) {
      if (entry.domain.length > bestLength) {
        best = entry
        bestLength = entry.domain.length
      }
    }
  }
  return best
}
