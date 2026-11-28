import type { Settings } from '@shared/types'
import type { SqliteDatabase } from '../data/database'

const KEY = 'settings'

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  language: 'fr',
  theme: 'dark',
  analysis: {
    timeoutMs: 12_000,
    maxBodyBytes: 2 * 1024 * 1024,
    followRedirects: 4,
    collectSubdomains: true,
    resolveIpRdap: true,
    collectReverseDns: true
  },
  monitoring: {
    enabled: true,
    defaultIntervalHours: 24,
    notifyOnChanges: true,
    notifyOnSeverity: 'high'
  },
  privacy: {
    storeRawHeaders: false
  },
  startup: {
    minimizeToTray: false
  }
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.round(parsed)))
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

/** Normalise une valeur inconnue (IPC, fichier) vers des réglages valides. */
export function sanitizeSettings(input: unknown): Settings {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const analysis = (raw.analysis ?? {}) as Record<string, unknown>
  const monitoring = (raw.monitoring ?? {}) as Record<string, unknown>
  const privacy = (raw.privacy ?? {}) as Record<string, unknown>
  const startup = (raw.startup ?? {}) as Record<string, unknown>
  const severity = monitoring.notifyOnSeverity
  return {
    version: 1,
    language: raw.language === 'en' ? 'en' : 'fr',
    theme: raw.theme === 'light' ? 'light' : 'dark',
    analysis: {
      timeoutMs: clamp(analysis.timeoutMs, 3000, 45_000, DEFAULT_SETTINGS.analysis.timeoutMs),
      maxBodyBytes: clamp(analysis.maxBodyBytes, 64 * 1024, 8 * 1024 * 1024, DEFAULT_SETTINGS.analysis.maxBodyBytes),
      followRedirects: clamp(analysis.followRedirects, 0, 5, DEFAULT_SETTINGS.analysis.followRedirects),
      collectSubdomains: bool(analysis.collectSubdomains, DEFAULT_SETTINGS.analysis.collectSubdomains),
      resolveIpRdap: bool(analysis.resolveIpRdap, DEFAULT_SETTINGS.analysis.resolveIpRdap),
      collectReverseDns: bool(analysis.collectReverseDns, DEFAULT_SETTINGS.analysis.collectReverseDns)
    },
    monitoring: {
      enabled: bool(monitoring.enabled, DEFAULT_SETTINGS.monitoring.enabled),
      defaultIntervalHours: clamp(monitoring.defaultIntervalHours, 1, 168, DEFAULT_SETTINGS.monitoring.defaultIntervalHours),
      notifyOnChanges: bool(monitoring.notifyOnChanges, DEFAULT_SETTINGS.monitoring.notifyOnChanges),
      notifyOnSeverity:
        severity === 'info' || severity === 'low' || severity === 'medium' || severity === 'high'
          ? severity
          : DEFAULT_SETTINGS.monitoring.notifyOnSeverity
    },
    privacy: {
      storeRawHeaders: bool(privacy.storeRawHeaders, DEFAULT_SETTINGS.privacy.storeRawHeaders)
    },
    startup: {
      minimizeToTray: bool(startup.minimizeToTray, DEFAULT_SETTINGS.startup.minimizeToTray)
    }
  }
}

/** Réglages persistés dans la table `settings`, avec notifications de changement. */
export class SettingsStore {
  private current: Settings
  private readonly listeners: ((settings: Settings) => void)[] = []

  constructor(private readonly db: SqliteDatabase) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(KEY) as { value: string } | undefined
    let parsed: unknown = null
    if (row) {
      try {
        parsed = JSON.parse(row.value)
      } catch {
        parsed = null
      }
    }
    this.current = sanitizeSettings(parsed)
  }

  get(): Settings {
    return this.current
  }

  update(patch: unknown): Settings {
    const merged = deepMerge(this.current, patch)
    this.current = sanitizeSettings(merged)
    this.db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(KEY, JSON.stringify(this.current))
    for (const listener of this.listeners) listener(this.current)
    return this.current
  }

  reset(): Settings {
    this.current = sanitizeSettings(DEFAULT_SETTINGS)
    this.db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      )
      .run(KEY, JSON.stringify(this.current))
    for (const listener of this.listeners) listener(this.current)
    return this.current
  }

  onChange(listener: (settings: Settings) => void): () => void {
    this.listeners.push(listener)
    return () => {
      const index = this.listeners.indexOf(listener)
      if (index >= 0) this.listeners.splice(index, 1)
    }
  }
}

function deepMerge(base: unknown, patch: unknown): unknown {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return patch ?? base
  if (!base || typeof base !== 'object' || Array.isArray(base)) return patch
  const result: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    if (value === undefined) continue
    result[key] = deepMerge((base as Record<string, unknown>)[key], value)
  }
  return result
}
