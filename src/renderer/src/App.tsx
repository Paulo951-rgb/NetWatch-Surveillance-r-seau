import { useEffect, useState, type ReactNode } from 'react'
import { I18nProvider, useI18n } from './i18n'
import { SettingsProvider, useSettings } from './hooks/useSettings'
import { ToastProvider, useToast } from './hooks/useToast'
import { Sidebar, TitleBar, TopBar, parseRoute, type Route } from './components/layout'
import { IconFingerprint } from './components/Icons'
import Dashboard from './pages/Dashboard'
import NewAnalysis from './pages/NewAnalysis'
import ScanView from './pages/ScanView'
import MapPage from './pages/MapPage'
import History from './pages/History'
import Monitoring from './pages/Monitoring'
import Reports from './pages/Reports'
import Settings from './pages/Settings'
import About from './pages/About'

function Splash(): ReactNode {
  return (
    <div className="splash">
      <div className="splash-mark">
        <IconFingerprint size={40} />
      </div>
      <div className="splash-name">
        Internet<span>DNA</span>
      </div>
      <span className="spinner" />
    </div>
  )
}

function Shell(): ReactNode {
  const [route, setRoute] = useState<Route>({ name: 'dashboard' })
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('internetdna.sidebar') === 'collapsed')
  const { t } = useI18n()

  useEffect(() => window.internetdna.onNavigate((path) => setRoute(parseRoute(path))), [])

  const navigate = (next: Route): void => {
    setRoute(next)
    const content = document.querySelector('.content')
    content?.scrollTo({ top: 0 })
  }

  const toggleSidebar = (): void =>
    setCollapsed((current) => {
      localStorage.setItem('internetdna.sidebar', current ? 'expanded' : 'collapsed')
      return !current
    })

  return (
    <div className={`app${collapsed ? ' sidebar-collapsed' : ''}`}>
      <TitleBar />
      <div className="app-body">
        <Sidebar route={route} onNavigate={navigate} collapsed={collapsed} onToggleCollapsed={toggleSidebar} />
        <div className="main-area">
          <TopBar route={route} onNavigate={navigate} />
          <main className="content" aria-label={t('app.name')}>
            {route.name === 'dashboard' ? <Dashboard onNavigate={navigate} /> : null}
            {route.name === 'new' ? <NewAnalysis onNavigate={navigate} /> : null}
            {route.name === 'scan' ? <ScanView scanId={route.id} tab={route.tab} onNavigate={navigate} /> : null}
            {route.name === 'map' ? <MapPage onNavigate={navigate} /> : null}
            {route.name === 'history' ? <History onNavigate={navigate} /> : null}
            {route.name === 'monitoring' ? <Monitoring onNavigate={navigate} /> : null}
            {route.name === 'reports' ? <Reports onNavigate={navigate} /> : null}
            {route.name === 'settings' ? <Settings /> : null}
            {route.name === 'about' ? <About /> : null}
          </main>
        </div>
      </div>
    </div>
  )
}

function Notifications(): ReactNode {
  const toast = useToast()
  const { t } = useI18n()
  useEffect(
    () =>
      window.internetdna.onAnalysisDone((summary) => {
        if (summary.status === 'failed') {
          toast.push('error', t('notifications.analysisFailed', { domain: summary.domain }))
        } else {
          toast.push('success', t('notifications.analysisDone', { domain: summary.domain }))
        }
      }),
    [toast, t]
  )
  return null
}

function AppInner(): ReactNode {
  const { settings, loading } = useSettings()
  const toast = useToast()
  useEffect(() => {
    if (settings?.theme) document.documentElement.dataset.theme = settings.theme
  }, [settings?.theme])
  return (
    <I18nProvider language={settings?.language ?? 'fr'}>
      <Notifications />
      {loading || !settings ? (
        <Splash />
      ) : (
        <Shell />
      )}
      <span className="hidden" aria-hidden="true">
        {toast ? '' : ''}
      </span>
    </I18nProvider>
  )
}

export default function App(): ReactNode {
  return (
    <SettingsProvider>
      <ToastProvider>
        <AppInner />
      </ToastProvider>
    </SettingsProvider>
  )
}
