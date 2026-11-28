import type { TechSignature } from '../technologies'

/** Frameworks, CMS et bibliothèques visibles dans le document public. */
export const FRONTEND_SIGNATURES: TechSignature[] = [
  {
    id: 'nextjs',
    name: 'Next.js',
    category: 'framework-frontend',
    description: 'Framework React avec rendu serveur.',
    html: ['/_next/static/', '__NEXT_DATA__'],
    script: ['/_next/'],
    headers: [{ header: 'x-nextjs-cache', pattern: '.' }, { header: 'x-nextjs-prerender', pattern: '.' }],
    confidence: 'high'
  },
  {
    id: 'nuxt',
    name: 'Nuxt',
    category: 'framework-frontend',
    description: 'Framework Vue avec rendu serveur.',
    html: ['/_nuxt/', '__NUXT__'],
    script: ['/_nuxt/'],
    confidence: 'high'
  },
  {
    id: 'react',
    name: 'React',
    category: 'framework-frontend',
    description: 'Bibliothèque d’interface JavaScript.',
    html: ['data-reactroot'],
    script: ['react(?:-dom)?(?:\\.production|\\.development)?(?:\\.min)?\\.js'],
    confidence: 'medium'
  },
  {
    id: 'vue',
    name: 'Vue.js',
    category: 'framework-frontend',
    description: 'Framework JavaScript progressif.',
    html: ['data-v-[0-9a-f]{6,}', '__VUE__', 'vue\\.runtime'],
    script: ['vue(?:\\.runtime)?(?:\\.global)?(?:\\.prod)?(?:\\.min)?\\.js'],
    confidence: 'high'
  },
  {
    id: 'angular',
    name: 'Angular',
    category: 'framework-frontend',
    description: 'Framework TypeScript de Google.',
    html: ['ng-version="([0-9.]+)"', 'ng-app=', '_nghost'],
    script: ['(?:main|polyfills|runtime)\\.[0-9a-f]{8,}\\.js', 'angular(?:\\.min)?\\.js'],
    version: 'ng-version="([0-9.]+)"',
    confidence: 'high'
  },
  {
    id: 'sveltekit',
    name: 'SvelteKit',
    category: 'framework-frontend',
    description: 'Framework Svelte avec rendu serveur.',
    html: ['__sveltekit', 'svelte-[0-9a-z]{6,}', 'data-sveltekit'],
    confidence: 'high'
  },
  {
    id: 'astro',
    name: 'Astro',
    category: 'framework-frontend',
    description: 'Générateur de sites à îlots.',
    html: ['astro-island', 'data-astro-', '/_astro/'],
    confidence: 'high'
  },
  {
    id: 'gatsby',
    name: 'Gatsby',
    category: 'framework-frontend',
    description: 'Générateur de sites React.',
    html: ['___gatsby', 'gatsby-focus-wrapper'],
    confidence: 'high'
  },
  {
    id: 'ember',
    name: 'Ember.js',
    category: 'framework-frontend',
    description: 'Framework JavaScript conventionnel.',
    html: ['ember-view', 'ember-cli'],
    confidence: 'medium'
  },
  {
    id: 'jquery',
    name: 'jQuery',
    category: 'javascript',
    description: 'Bibliothèque JavaScript DOM.',
    script: ['jquery[-.]?([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)(?:\\.min)?\\.js'],
    version: 'jquery[-.]?([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'medium'
  },
  {
    id: 'bootstrap',
    name: 'Bootstrap',
    category: 'javascript',
    description: 'Framework CSS et composants.',
    script: ['bootstrap(?:\\.bundle)?(?:\\.min)?\\.js'],
    html: ['bootstrap(?:\\.min)?\\.css'],
    version: 'bootstrap[/-]([0-9]+\\.[0-9]+\\.[0-9]+)',
    confidence: 'medium'
  },
  {
    id: 'tailwind',
    name: 'Tailwind CSS',
    category: 'javascript',
    description: 'Framework CSS utilitaire.',
    html: ['tailwind(?:\\.min)?\\.css'],
    confidence: 'low'
  },
  {
    id: 'alpinejs',
    name: 'Alpine.js',
    category: 'javascript',
    description: 'Micro-framework réactif.',
    html: ['x-data=', 'x-init=', 'x-on:'],
    script: ['alpinejs'],
    confidence: 'high'
  },
  {
    id: 'htmx',
    name: 'htmx',
    category: 'javascript',
    description: 'Interactions HTML hypermédia.',
    html: ['hx-get=', 'hx-post=', 'hx-target='],
    script: ['htmx(?:\\.min)?\\.js'],
    confidence: 'high'
  },
  {
    id: 'stimulus',
    name: 'Stimulus',
    category: 'javascript',
    description: 'Contrôleurs JavaScript côté HTML.',
    html: ['data-controller=', 'data-action='],
    script: ['stimulus'],
    confidence: 'medium'
  },
  {
    id: 'lodash',
    name: 'Lodash',
    category: 'javascript',
    description: 'Utilitaires JavaScript.',
    script: ['lodash(?:\\.min)?\\.js'],
    confidence: 'medium'
  },
  {
    id: 'moment',
    name: 'Moment.js',
    category: 'javascript',
    description: 'Bibliothèque de dates.',
    script: ['moment(?:\\.min)?\\.js'],
    version: 'moment[/-]([0-9]+\\.[0-9]+\\.[0-9]+)',
    confidence: 'medium'
  },
  {
    id: 'leaflet',
    name: 'Leaflet',
    category: 'javascript',
    description: 'Bibliothèque de cartes interactives.',
    script: ['leaflet(?:\\.min)?\\.js'],
    html: ['leaflet-container'],
    confidence: 'medium'
  },
  {
    id: 'swiper',
    name: 'Swiper',
    category: 'javascript',
    description: 'Bibliothèque de carrousels.',
    script: ['swiper(?:\\.bundle)?(?:\\.min)?\\.js'],
    confidence: 'medium'
  },
  {
    id: 'wordpress',
    name: 'WordPress',
    category: 'cms',
    description: 'Système de gestion de contenu.',
    html: ['/wp-content/', '/wp-includes/'],
    meta: ['wordpress'],
    version: 'WordPress\\s*([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'drupal',
    name: 'Drupal',
    category: 'cms',
    description: 'Système de gestion de contenu.',
    html: ['Drupal.settings', '/sites/default/files/', 'drupalSettings'],
    headers: [{ header: 'x-generator', pattern: 'Drupal\\s*([0-9]+)?' }],
    meta: ['drupal'],
    version: 'Drupal\\s*([0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'joomla',
    name: 'Joomla',
    category: 'cms',
    description: 'Système de gestion de contenu.',
    html: ['/components/com_', '/media/jui/'],
    meta: ['joomla'],
    version: 'Joomla!?\\s*([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'typo3',
    name: 'TYPO3',
    category: 'cms',
    description: 'Système de gestion de contenu.',
    html: ['typo3temp/', 'typo3conf/'],
    confidence: 'high'
  },
  {
    id: 'prestashop',
    name: 'PrestaShop',
    category: 'ecommerce',
    description: 'Plateforme e-commerce.',
    html: ['prestashop', '/modules/ps_', 'var prestashop'],
    meta: ['prestashop'],
    version: 'PrestaShop\\s*([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'magento',
    name: 'Magento / Adobe Commerce',
    category: 'ecommerce',
    description: 'Plateforme e-commerce.',
    html: ['/static/version[0-9]+/frontend/', 'Magento_', 'mage/cookies'],
    cookie: ['^frontend$', '^adminhtml$'],
    confidence: 'high'
  },
  {
    id: 'shopify',
    name: 'Shopify',
    category: 'ecommerce',
    description: 'Plateforme e-commerce hébergée.',
    html: ['cdn\\.shopify\\.com', 'Shopify\\.theme', 'shopify-section'],
    script: ['shopify'],
    confidence: 'high'
  },
  {
    id: 'woocommerce',
    name: 'WooCommerce',
    category: 'ecommerce',
    description: 'Extension e-commerce WordPress.',
    html: ['woocommerce', 'wc-ajax'],
    confidence: 'medium'
  },
  {
    id: 'wix',
    name: 'Wix',
    category: 'cms',
    description: 'Plateforme de sites hébergée.',
    html: ['wixstatic\\.com', 'parastorage\\.com', 'wix-code'],
    confidence: 'high'
  },
  {
    id: 'squarespace',
    name: 'Squarespace',
    category: 'cms',
    description: 'Plateforme de sites hébergée.',
    html: ['static1\\.squarespace\\.com', 'squarespace-cdn'],
    confidence: 'high'
  },
  {
    id: 'webflow',
    name: 'Webflow',
    category: 'cms',
    description: 'Plateforme de sites hébergée.',
    html: ['webflow\\.js', 'data-wf-page', 'website-files\\.com'],
    confidence: 'high'
  },
  {
    id: 'ghost',
    name: 'Ghost',
    category: 'cms',
    description: 'CMS de publication.',
    html: ['ghost-url', '/assets/built/'],
    meta: ['ghost'],
    version: 'Ghost\\s*([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'medium'
  },
  {
    id: 'hugo',
    name: 'Hugo',
    category: 'cms',
    description: 'Générateur de site statique.',
    meta: ['hugo'],
    version: 'Hugo\\s*([0-9]+\\.[0-9]+(?:\\.[0-9]+)?)',
    confidence: 'high'
  },
  {
    id: 'jekyll',
    name: 'Jekyll',
    category: 'cms',
    description: 'Générateur de site statique.',
    meta: ['jekyll'],
    confidence: 'medium'
  },
  {
    id: 'docusaurus',
    name: 'Docusaurus',
    category: 'cms',
    description: 'Générateur de documentation.',
    html: ['docusaurus', '__docusaurus'],
    confidence: 'high'
  },
  {
    id: 'bitrix',
    name: '1C-Bitrix',
    category: 'cms',
    description: 'Système de gestion de contenu.',
    html: ['/bitrix/js/', '/bitrix/templates/'],
    cookie: ['^BITRIX_SM_'],
    confidence: 'high'
  },
  {
    id: 'discourse',
    name: 'Discourse',
    category: 'cms',
    description: 'Plateforme de forum.',
    html: ['discourse', 'data-discourse'],
    confidence: 'medium'
  }
]
