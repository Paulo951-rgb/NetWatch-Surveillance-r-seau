import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Settings } from '@shared/types'

interface SettingsApi {
  settings: Settings | null
  loading: boolean
  error: string | null
  update: (patch: Record<string, unknown>) => Promise<void>
  reset: () => Promise<void>
  refresh: () => Promise<void>
}

const SettingsContext = createContext<SettingsApi>({
  settings: null,
  loading: true,
  error: null,
  update: async () => undefined,
  reset: async () => undefined,
  refresh: async () => undefined
})

export function SettingsProvider({ children }: { children: ReactNode }): ReactNode {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      setSettings(await window.internetdna.getSettings())
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Erreur inconnue')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
    return window.internetdna.onSettings((next) => setSettings(next))
  }, [refresh])

  useEffect(() => {
    if (!settings) return
    document.documentElement.dataset.theme = settings.theme
    document.documentElement.lang = settings.language
  }, [settings])

  const update = useCallback(async (patch: Record<string, unknown>) => {
    setSettings(await window.internetdna.updateSettings(patch))
  }, [])

  const reset = useCallback(async () => {
    setSettings(await window.internetdna.resetSettings())
  }, [])

  const value = useMemo(
    () => ({ settings, loading, error, update, reset, refresh }),
    [settings, loading, error, update, reset, refresh]
  )
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsApi {
  return useContext(SettingsContext)
}
