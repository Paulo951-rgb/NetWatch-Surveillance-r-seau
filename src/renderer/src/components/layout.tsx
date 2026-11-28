import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { ScanSummary } from '@shared/types'
import { useI18n, type TranslationKey } from '../i18n'
import { useSettings } from '../hooks/useSettings'
import {
  IconArrowLeft,
  IconBook,
  IconClock,
  IconDashboard,
  IconFile,
  IconFingerprint,
  IconGraph,
  IconMaximize,
  IconMenu,
  IconMinimize,
  IconMoon,
  IconPlus,
  IconRestore,
  IconSearch,
  IconSettings,
  IconShield,
  IconSun,
  IconTarget,
  IconX
} from './Icons'

export type ScanTab =
  | 'overview'
  | 'identity'
  | 'technologies'
  | 'dns'
  | 'infrastructure'
  | 'tls'
  | 'services'
  | 'sources'
  | 'map'
  | 'compare'

export type Route =
  | { name: 'dashboard' }
  | { name: 'new' }
  | { name: 'history' }
  | { name: 'map' }
  | { name: 'monitoring' }
  | { name: 'reports' }
  | { name: 'settings' }
  | { name: 'about' }
  | { name: 'scan'; id: number; tab: ScanTab }

const SCAN_TABS: ScanTab[] = [
  'overview',
  'identity',
  'technologies',
  'dns',
  'infrastructure',
  'tls',
  'services',
  'sources',
  'map',
  'compare'
]

export function parseRoute(path: string): Route {
  const segments = path.replace(/^\//, '').split('?')[0].split('/').filter(Boolean)
  if (segments.length === 0) return { name: 'dashboard' }
  const [head, second, third] = segments
  if (head === 'new') return { name: 'new' }
  if (head === 'history') return { name: 'history' }
  if (head === 'map' || head === 'cartography') return { name: 'map' }
  if (head === 'monitoring') return { name: 'monitoring' }
  if (head === 'reports') return { name: 'reports' }
  if (head === 'settings') return { name: 'settings' }
  if (head === 'about') return { name: 'about' }
  if (head === 'scan' && second) {
    const id = Number(second)
    if (!Number.isInteger(id) || id <= 0) return { name: 'dashboard' }
    const tab = (SCAN_TABS as string[]).includes(third ?? '') ? (third as ScanTab) : 'overview'
    return { name: 'scan', id, tab }
  }
  return { name: 'dashboard' }
}

export function routePath(route: Route): string {
  if (route.name === 'scan') return `/scan/${route.id}/${route.tab}`
  return `/${route.name}`
}

function navKey(route: Route): string {
  if (route.name === 'scan') {
    if (route.tab === 'map') return 'map'
    if (route.tab === 'compare') return 'history'
    return 'history'
  }
  return route.name
}

export function TitleBar(): ReactNode {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    void window.internetdna.isWindowMaximized().then(setMaximized)
    return window.internetdna.onWindowMaximized(setMaximized)
  }, [])
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <span className="brand-mark">
          <IconFingerprint size={17} />
        </span>
        <span className="brand-name">
          Internet<span>DNA</span>
        </span>
        <span className="brand-tag tiny">v1.0</span>
      </div>
      <div className="titlebar-controls">
        <button className="titlebar-button" onClick={() => void window.internetdna.minimizeWindow()} aria-label="Réduire">
          <IconMinimize size={15} />
        </button>
        <button
          className="titlebar-button"
          onClick={() => void window.internetdna.toggleMaximizeWindow().then(setMaximized)}
          aria-label={maximized ? 'Restaurer' : 'Agrandir'}
        >
          {maximized ? <IconRestore size={14} /> : <IconMaximize size={13} />}
        </button>
        <button
          className="titlebar-button danger"
          onClick={() => void window.internetdna.closeWindow()}
          aria-label="Fermer"
        >
          <IconX size={15} />
        </button>
      </div>
    </header>
  )
}

const NAV_MAIN: { route: Route; key: TranslationKey; icon: (props: { size?: number }) => ReactNode }[] = [
  { route: { name: 'dashboard' }, key: 'nav.dashboard', icon: IconDashboard },
  { route: { name: 'new' }, key: 'nav.new', icon: IconPlus },
  { route: { name: 'history' }, key: 'nav.history', icon: IconClock },
  { route: { name: 'map' }, key: 'nav.map', icon: IconGraph }
]
const NAV_TOOLS: { route: Route; key: TranslationKey; icon: (props: { size?: number }) => ReactNode }[] = [
  { route: { name: 'monitoring' }, key: 'nav.monitoring', icon: IconShield },
  { route: { name: 'reports' }, key: 'nav.reports', icon: IconFile }
]
const NAV_SYSTEM: { route: Route; key: TranslationKey; icon: (props: { size?: number }) => ReactNode }[] = [
  { route: { name: 'settings' }, key: 'nav.settings', icon: IconSettings },
  { route: { name: 'about' }, key: 'nav.about', icon: IconBook }
]

export function Sidebar({
  route,
  onNavigate,
  collapsed,
  onToggleCollapsed
}: {
  route: Route
  onNavigate: (route: Route) => void
  collapsed: boolean
  onToggleCollapsed: () => void
}): ReactNode {
  const { t } = useI18n()
  const { settings } = useSettings()
  const active = navKey(route)

  const item = (entry: (typeof NAV_MAIN)[number]): ReactNode => {
    const Icon = entry.icon
    const isActive = active === entry.route.name
    return (
      <button
        key={entry.route.name}
        className={`nav-item${isActive ? ' active' : ''}`}
        onClick={() => onNavigate(entry.route)}
        aria-current={isActive ? 'page' : undefined}
        title={t(entry.key)}
      >
        <span className="nav-icon">
          <Icon size={18} />
        </span>
        <span className="nav-label">{t(entry.key)}</span>
      </button>
    )
  }

  return (
    <nav className={`sidebar${collapsed ? ' collapsed' : ''}`} aria-label="Navigation principale">
      <div className="sidebar-section">
        <div className="sidebar-title">{t('nav.sectionMain')}</div>
        {NAV_MAIN.map(item)}
      </div>
      <div className="sidebar-section">
        <div className="sidebar-title">{t('nav.sectionTools')}</div>
        {NAV_TOOLS.map(item)}
      </div>
      <div className="sidebar-section">
        <div className="sidebar-title">{t('nav.sectionSystem')}</div>
        {NAV_SYSTEM.map(item)}
      </div>
      <div className="sidebar-footer">
        <button className="nav-item subtle" onClick={onToggleCollapsed} title={t('common.filter')}>
          <span className="nav-icon">
            <IconMenu size={17} />
          </span>
          <span className="nav-label">•••</span>
        </button>
        <div className="sidebar-note">
          <IconTarget size={13} />
          <span>{t('app.footer')}</span>
        </div>
        {settings?.theme === 'dark' ? <span className="hidden" aria-hidden="true"><IconMoon size={1} /></span> : <span className="hidden" aria-hidden="true"><IconSun size={1} /></span>}
      </div>
    </nav>
  )
}

export function TopBar({
  route,
  onNavigate
}: {
  route: Route
  onNavigate: (route: Route) => void
}): ReactNode {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<ScanSummary[]>([])
  const [open, setOpen] = useState(false)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const closeTimer = useRef<number | null>(null)

  useEffect(() => {
    const handler = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  useEffect(() => {
    if (!focused) return
    const value = query.trim()
    if (value.length < 2) {
      setResults([])
      return
    }
    const timer = window.setTimeout(() => {
      void window.internetdna
        .listScans({ domain: value, limit: 6 })
        .then((page) => {
          setResults(page.items.filter((scan) => scan.status !== 'running'))
          setOpen(true)
        })
        .catch(() => setResults([]))
    }, 220)
    return () => window.clearTimeout(timer)
  }, [query, focused])

  const go = (scan: ScanSummary): void => {
    setQuery('')
    setResults([])
    setOpen(false)
    onNavigate({ name: 'scan', id: scan.id, tab: 'overview' })
  }

  return (
    <div className="topbar">
      <div className="topbar-context">
        {route.name === 'scan' ? (
          <button className="btn ghost sm" onClick={() => onNavigate({ name: 'history' })}>
            <IconArrowLeft size={14} /> {t('nav.history')}
          </button>
        ) : (
          <span className="topbar-page">
            {t(`nav.${route.name}` as TranslationKey)}
          </span>
        )}
      </div>
      <div className="global-search">
        <span className="search-icon">
          <IconSearch size={15} />
        </span>
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onFocus={() => {
            setFocused(true)
            if (results.length > 0) setOpen(true)
          }}
          onBlur={() => {
            closeTimer.current = window.setTimeout(() => {
              setFocused(false)
              setOpen(false)
            }, 180)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results.length > 0) go(results[0])
            if (event.key === 'Escape') setOpen(false)
          }}
          placeholder={t('nav.searchPlaceholder')}
          aria-label={t('nav.searchPlaceholder')}
        />
        <kbd>Ctrl K</kbd>
        {open && focused ? (
          <div className="search-results">
            {results.length === 0 ? (
              <div className="search-empty">{t('nav.searchEmpty')}</div>
            ) : (
              results.map((scan) => (
                <button
                  key={scan.id}
                  className="search-result"
                  onMouseDown={() => {
                    if (closeTimer.current) window.clearTimeout(closeTimer.current)
                  }}
                  onClick={() => go(scan)}
                >
                  <span className="search-domain">{scan.domain}</span>
                  <span className="search-meta">
                    {new Date(scan.startedAt).toLocaleDateString('fr-FR')}
                    {scan.score !== null ? ` · ${scan.score}/100` : ''}
                  </span>
                </button>
              ))
            )}
            <button className="search-more" onClick={() => onNavigate({ name: 'history' })}>
              {t('nav.searchMore')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}
