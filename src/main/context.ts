import { join } from 'node:path'
import type { Settings } from '@shared/types'
import { openDatabase, type SqliteDatabase } from './data/database'
import { ScanRepository } from './data/repositories/scans'
import { MonitoringRepository } from './data/repositories/monitoring'
import { SettingsStore } from './settings/store'
import { Logger } from './logger'
import { HttpClient } from './services/net/http'
import { TtlCache } from './services/net/cache'
import { DnsService } from './services/net/dns'
import { RdapService } from './services/net/rdap'
import { AsnService } from './services/net/asn'
import { CertificateTransparencyService } from './services/net/ct'
import { TlsService } from './services/net/tls'
import { AnalyzerService } from './analysis/analyzer'
import { ExportService } from './export/service'

export interface AppPaths {
  dataDir: string
  databasePath: string
  logPath: string
}

export interface AppContextOptions {
  paths: AppPaths
  emit: (channel: string, payload: unknown) => void
  notify?: (title: string, body: string) => void
  now?: () => number
}

export interface AppContext {
  paths: AppPaths
  logger: Logger
  db: SqliteDatabase
  settings: SettingsStore
  scans: ScanRepository
  monitoring: MonitoringRepository
  analyzer: AnalyzerService
  exporter: ExportService
  startedAt: number
  emit: (channel: string, payload: unknown) => void
  notify: (title: string, body: string) => void
  close(): void
}

export function buildPaths(dataDir: string): AppPaths {
  return {
    dataDir,
    databasePath: join(dataDir, 'internetdna.db'),
    logPath: join(dataDir, 'logs', 'internetdna.log')
  }
}

export function createAppContext(options: AppContextOptions): AppContext {
  const now = options.now ?? Date.now
  const logger = new Logger(options.paths.logPath)
  logger.info('Démarrage d’InternetDNA', { dataDir: options.paths.dataDir })

  const db = openDatabase(options.paths.databasePath)
  const settings = new SettingsStore(db)
  const scans = new ScanRepository(db)
  const monitoring = new MonitoringRepository(db)
  const cache = new TtlCache(400)
  const currentSettings = (): Settings => settings.get()

  const http = new HttpClient({
    timeoutMs: currentSettings().analysis.timeoutMs,
    maxBodyBytes: currentSettings().analysis.maxBodyBytes,
    maxRedirects: currentSettings().analysis.followRedirects
  })
  const dns = new DnsService({ http, cache, logger })
  const rdap = new RdapService({ http, cache, logger })
  const asn = new AsnService({ http, cache, logger })
  const ct = new CertificateTransparencyService({ http, cache })
  const tls = new TlsService({ http })

  const analyzer = new AnalyzerService({
    http,
    dns,
    rdap,
    asn,
    ct,
    tls,
    scans,
    settings: currentSettings,
    logger,
    now,
    emit: options.emit
  })

  const exporter = new ExportService({ scans, now })

  settings.onChange((value) => options.emit('live:settings', value))

  return {
    paths: options.paths,
    logger,
    db,
    settings,
    scans,
    monitoring,
    analyzer,
    exporter,
    startedAt: now(),
    emit: options.emit,
    notify: options.notify ?? (() => undefined),
    close: () => {
      try {
        db.close()
      } catch {
        // base déjà fermée
      }
    }
  }
}
