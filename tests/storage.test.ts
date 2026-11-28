import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Database as SqliteDatabase } from 'better-sqlite3'
import { integrityCheck, migrate, openDatabase } from '../src/main/data/database'
import { ScanRepository } from '../src/main/data/repositories/scans'
import { MonitoringRepository } from '../src/main/data/repositories/monitoring'
import { SettingsStore, sanitizeSettings } from '../src/main/settings/store'
import { makeDns, makeScan } from './factories'

let db: SqliteDatabase

beforeEach(() => {
  db = openDatabase(':memory:')
})
afterEach(() => {
  db.close()
})

const START = Date.parse('2024-11-01T10:00:00Z')

function createScan(scans: ScanRepository, startedAt = START, host = 'www.example.com'): number {
  return scans.create({
    host,
    rootDomain: 'example.com',
    requestedUrl: `https://${host}/`,
    trigger: 'manual',
    startedAt
  })
}

describe('base SQLite', () => {
  it('applique les migrations et crée toutes les tables', () => {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
    const names = tables.map((table) => table.name).sort()
    expect(names).toEqual(
      expect.arrayContaining([
        'domains',
        'scans',
        'technologies',
        'dns_records',
        'certificates',
        'infrastructure',
        'external_services',
        'relationships',
        'findings',
        'scan_changes',
        'monitoring',
        'scan_sources',
        'settings'
      ])
    )
  })

  it('est idempotente', () => {
    expect(() => migrate(db)).not.toThrow()
    expect(() => migrate(db)).not.toThrow()
  })

  it('contrôle l’intégrité', () => {
    const report = integrityCheck(db)
    expect(report.ok).toBe(true)
    expect(report.messages).toContain('ok')
    expect(report.pageCount).toBeGreaterThan(0)
  })
})

describe('dépôt des analyses', () => {
  it('enregistre une analyse complète et la relit à l’identique', () => {
    const scans = new ScanRepository(db)
    const id = createScan(scans)
    const detail = makeScan({
      id,
      dns: [makeDns({ type: 'A', value: '93.184.216.34', name: 'www.example.com' })],
      counts: { technologies: 1, dnsRecords: 1, certificates: 1, externalServices: 0, subdomains: 1, findings: 0, ips: 1, relationships: 0 }
    })
    scans.saveResults(detail)
    scans.finish({
      id,
      status: 'complete',
      finishedAt: START + 2000,
      durationMs: 2000,
      score: 82,
      httpStatus: 200,
      finalUrl: 'https://www.example.com/',
      httpsEnforced: true,
      error: null,
      sourceTotal: 7,
      sourceFailures: 0
    })
    const loaded = scans.get(id)
    expect(loaded).not.toBeNull()
    expect(loaded?.domain).toBe('www.example.com')
    expect(loaded?.score).toBe(82)
    expect(loaded?.technologies).toHaveLength(1)
    expect(loaded?.dns[0].value).toBe('93.184.216.34')
    expect(loaded?.certificates[0].issuer).toBe('R11')
    expect(loaded?.identity?.registration?.registrar).toBe('Example Registrar')
    expect(loaded?.sources.length).toBeGreaterThan(0)
  })

  it('liste, filtre et pagine', () => {
    const scans = new ScanRepository(db)
    createScan(scans, START)
    createScan(scans, START + 10_000, 'api.example.com')
    createScan(scans, START + 20_000, 'other.test')
    expect(scans.list({ limit: 2 }).total).toBe(3)
    expect(scans.list({ limit: 2 }).items).toHaveLength(2)
    expect(scans.list({ domain: 'example.com' }).total).toBe(2)
    expect(scans.list({ offset: 2, limit: 2 }).items).toHaveLength(1)
    expect(scans.list({ sort: 'oldest' }).items[0].domain).toBe('www.example.com')
  })

  it('retrouve l’analyse précédente du même hôte', () => {
    const scans = new ScanRepository(db)
    const first = createScan(scans, START)
    scans.saveResults(makeScan({ id: first }))
    scans.finish({ id: first, status: 'complete', finishedAt: START + 2000, durationMs: 2000, score: 80, httpStatus: 200, finalUrl: null, httpsEnforced: true, error: null, sourceTotal: 7, sourceFailures: 0 })
    const second = createScan(scans, START + 86_400_000)
    scans.saveResults(makeScan({ id: second, startedAt: START + 86_400_000 }))
    scans.finish({ id: second, status: 'complete', finishedAt: START + 86_402_000, durationMs: 2000, score: 81, httpStatus: 200, finalUrl: null, httpsEnforced: true, error: null, sourceTotal: 7, sourceFailures: 0 })
    const previous = scans.previous('www.example.com', START + 86_400_000)
    expect(previous?.id).toBe(first)
    expect(scans.latest('www.example.com')?.id).toBe(second)
  })

  it('met à jour les domaines et produit un tableau de bord', () => {
    const scans = new ScanRepository(db)
    const id = createScan(scans)
    const detail = makeScan({ id })
    scans.saveResults(detail)
    scans.finish({
      id,
      status: 'complete',
      finishedAt: START + 2000,
      durationMs: 2000,
      score: 82,
      httpStatus: 200,
      finalUrl: 'https://www.example.com/',
      httpsEnforced: true,
      error: null,
      sourceTotal: 7,
      sourceFailures: 0
    })
    const domains = scans.domains()
    expect(domains[0]).toMatchObject({ domain: 'www.example.com', scanCount: 1, lastScore: 82 })
    const dashboard = scans.dashboard([])
    expect(dashboard.totals.domains).toBe(1)
    expect(dashboard.totals.technologies).toBeGreaterThanOrEqual(1)
    expect(dashboard.recentScans[0].domain).toBe('www.example.com')
  })

  it('supprime une analyse et efface tout', () => {
    const scans = new ScanRepository(db)
    const first = createScan(scans)
    scans.saveResults(makeScan({ id: first }))
    expect(scans.remove(first)).toBe(true)
    expect(scans.get(first)).toBeNull()
    const second = createScan(scans)
    scans.finish({ id: second, status: 'complete', finishedAt: START + 2000, durationMs: 2000, score: 50, httpStatus: 200, finalUrl: null, httpsEnforced: true, error: null, sourceTotal: 7, sourceFailures: 0 })
    expect(scans.counts().scans).toBe(1)
    scans.clear()
    expect(scans.counts().scans).toBe(0)
    expect(scans.domains()).toEqual([])
  })
})

describe('surveillance', () => {
  it('ajoute, planifie et met à jour une surveillance', () => {
    const monitoring = new MonitoringRepository(db)
    const entry = monitoring.add({ domain: 'www.example.com', intervalHours: 24, notify: true }, START, 'example.com')
    expect(entry.enabled).toBe(true)
    expect(entry.nextRunAt).toBe(START)
    expect(monitoring.countEnabled()).toBe(1)
    expect(monitoring.due(START).map((item) => item.id)).toContain(entry.id)

    monitoring.markRun(entry.id, {
      lastRunAt: START,
      nextRunAt: START + 24 * 3_600_000,
      scanId: null,
      score: 70,
      status: 'partial'
    })
    const updated = monitoring.get(entry.id)
    expect(updated).toMatchObject({ lastScore: 70, lastStatus: 'partial', nextRunAt: START + 24 * 3_600_000 })
    expect(monitoring.due(START + 1000)).toEqual([])

    monitoring.update(entry.id, { enabled: false, intervalHours: 168, notify: false })
    expect(monitoring.due(START + 48 * 3_600_000)).toEqual([])
    expect(monitoring.forHost('www.example.com')?.intervalHours).toBe(168)
    expect(monitoring.remove(entry.id)).toBe(true)
    expect(monitoring.list()).toEqual([])
  })

  it('met à jour la surveillance existante au lieu de dupliquer le domaine', () => {
    const monitoring = new MonitoringRepository(db)
    monitoring.add({ domain: 'www.example.com', intervalHours: 24, notify: true }, START)
    const updated = monitoring.add({ domain: 'www.example.com', intervalHours: 12, notify: false }, START)
    expect(monitoring.list()).toHaveLength(1)
    expect(updated).toMatchObject({ intervalHours: 12, notify: false })
  })

  it('borne l’intervalle et ignore les champs inconnus', () => {
    const monitoring = new MonitoringRepository(db)
    const entry = monitoring.add({ domain: 'example.com', intervalHours: 0, notify: true }, START)
    expect(entry.intervalHours).toBeGreaterThanOrEqual(1)
    expect(monitoring.update(entry.id, { intervalHours: 9999 })?.intervalHours).toBe(168)
  })
})

describe('paramètres', () => {
  it('assainit les valeurs hors limites', () => {
    const settings = sanitizeSettings({
      analysis: { timeoutMs: 10, maxBodyBytes: 10, followRedirects: 500 },
      language: 'de',
      theme: 'neon',
      unknown: { key: true }
    })
    expect(settings.analysis.timeoutMs).toBeGreaterThanOrEqual(3000)
    expect(settings.analysis.maxBodyBytes).toBeGreaterThanOrEqual(64 * 1024)
    expect(settings.analysis.followRedirects).toBeLessThanOrEqual(10)
    expect(settings.language).toBe('fr')
    expect(settings.theme).toBe('dark')
    expect(settings).not.toHaveProperty('unknown')
  })

  it('fusionne les mises à jour et persiste', () => {
    const store = new SettingsStore(db)
    store.update({ analysis: { timeoutMs: 20_000 }, theme: 'light' })
    const reloaded = new SettingsStore(db)
    expect(reloaded.get().analysis.timeoutMs).toBe(20000)
    expect(reloaded.get().theme).toBe('light')
    expect(reloaded.get().analysis.maxBodyBytes).toBe(store.get().analysis.maxBodyBytes)
    reloaded.reset()
    expect(reloaded.get().analysis.timeoutMs).toBe(12000)
  })

  it('notifie les abonnés', () => {
    const store = new SettingsStore(db)
    const seen: string[] = []
    const unsubscribe = store.onChange((settings) => seen.push(settings.theme))
    store.update({ theme: 'light' })
    unsubscribe()
    store.update({ theme: 'dark' })
    expect(seen).toEqual(['light'])
  })
})
