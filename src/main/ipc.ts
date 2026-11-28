import { app, BrowserWindow, dialog, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
import { statSync } from 'node:fs'
import { join } from 'node:path'
import { IPC, type DataStats } from '@shared/ipc'
import type { ComparisonExportRequest, ExportRequest, MonitoringInput, ScanComparison } from '@shared/types'
import { validateHostInput } from '@shared/target'
import { SCHEMA_VERSION, backupDatabase, integrityCheck, openDatabase, replaceDatabaseFile } from './data/database'
import { AnalysisError } from './analysis/analyzer'
import { compareScans } from './analysis/diff'
import { checkSender } from './security'
import { asBool, asEnum, asInt, asString } from './validation'
import type { AppContext } from './context'
import type { Scheduler } from './scheduler'

function requireId(value: unknown): number {
  const id = asInt(value, 1, Number.MAX_SAFE_INTEGER, 0)
  if (id <= 0) throw new Error('Identifiant invalide.')
  return id
}

function safeFileName(input: string): string {
  return input.replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 80)
}

export function registerIpcHandlers(
  context: AppContext,
  getWindow: () => BrowserWindow | null,
  scheduler: Scheduler
): void {
  const handle = (channel: string, task: (payload: unknown, event: IpcMainInvokeEvent) => unknown): void => {
    ipcMain.handle(channel, async (event, payload) => {
      const senderFrame = event.senderFrame
      const verdict = checkSender(
        {
          url: senderFrame?.url ?? '',
          isMainFrame: senderFrame ? senderFrame.parent === null : false,
          webContentsId: event.sender.id
        },
        {
          expectedWebContentsId: getWindow()?.webContents.id ?? null,
          devServerUrl: process.env['ELECTRON_RENDERER_URL']
        }
      )
      if (!verdict.ok) {
        context.logger.warn(`IPC refusé (${channel}) : ${verdict.reason}`)
        throw new Error('Origine non autorisée.')
      }
      return task(payload, event)
    })
  }

  handle(IPC.appInfo, () => ({
    name: 'InternetDNA',
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
    platform: process.platform,
    arch: process.arch,
    dataDir: context.paths.dataDir,
    databasePath: context.paths.databasePath,
    logPath: context.paths.logPath,
    schemaVersion: SCHEMA_VERSION,
    startedAt: context.startedAt
  }))

  handle(IPC.appOpenLogs, async () => {
    await shell.openPath(context.paths.logPath)
  })
  handle(IPC.appOpenData, async () => {
    await shell.openPath(context.paths.dataDir)
  })
  handle(IPC.appIntegrity, () => {
    const report = integrityCheck(context.db)
    return {
      ...report,
      sizeBytes: report.sizeBytes || statSync(context.paths.databasePath).size,
      schemaVersion: SCHEMA_VERSION
    }
  })
  handle(IPC.appBackup, async () => {
    const result = await dialog.showSaveDialog({
      title: 'Sauvegarder la base InternetDNA',
      defaultPath: join(context.paths.dataDir, `internetdna-backup-${new Date().toISOString().slice(0, 10)}.db`),
      filters: [{ name: 'Base SQLite', extensions: ['db'] }]
    })
    if (result.canceled || !result.filePath) throw new Error('Sauvegarde annulée.')
    const bytes = await backupDatabase(context.db, result.filePath)
    return { path: result.filePath, bytes }
  })
  handle(IPC.appRestore, async () => {
    const result = await dialog.showOpenDialog({
      title: 'Restaurer une base InternetDNA',
      properties: ['openFile'],
      filters: [{ name: 'Base SQLite', extensions: ['db'] }]
    })
    if (result.canceled || result.filePaths.length === 0) {
      return { restored: false, path: '', message: 'Restauration annulée.' }
    }
    const source = result.filePaths[0]
    let valid = false
    try {
      const probe = openDatabase(source, { readonly: true, recoverCorrupt: false })
      valid = integrityCheck(probe).ok
      probe.close()
    } catch {
      valid = false
    }
    if (!valid) throw new Error('Fichier de sauvegarde invalide ou corrompu.')
    context.close()
    replaceDatabaseFile(source, context.paths.databasePath)
    setTimeout(() => {
      app.relaunch()
      app.exit(0)
    }, 300)
    return { restored: true, path: source, message: 'Base restaurée. Redémarrage en cours.' }
  })

  handle(IPC.windowMinimize, () => getWindow()?.minimize())
  handle(IPC.windowToggleMaximize, () => {
    const window = getWindow()
    if (!window) return false
    if (window.isMaximized()) window.unmaximize()
    else window.maximize()
    return window.isMaximized()
  })
  handle(IPC.windowClose, () => getWindow()?.close())
  handle(IPC.windowIsMaximized, () => getWindow()?.isMaximized() ?? false)

  handle(IPC.settingsGet, () => context.settings.get())
  handle(IPC.settingsUpdate, (payload) => context.settings.update(payload))
  handle(IPC.settingsReset, () => context.settings.reset())

  handle(IPC.analysisStart, async (payload) => {
    const input = asString(payload, 2048)
    if (!input) throw new Error('Saisissez un domaine ou une URL.')
    try {
      return await context.analyzer.analyze(input, 'manual')
    } catch (error) {
      if (error instanceof AnalysisError) throw new Error(error.message)
      throw error
    }
  })
  handle(IPC.analysisStatus, () => context.analyzer.lastProgress)

  handle(IPC.scansList, (payload) => {
    const query = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
    return context.scans.list({
      domain: asString(query.domain, 200) || undefined,
      status: asEnum(query.status, ['running', 'complete', 'partial', 'failed', 'all'] as const, 'all'),
      sort: asEnum(query.sort, ['recent', 'oldest', 'score'] as const, 'recent'),
      limit: asInt(query.limit, 1, 200, 25),
      offset: asInt(query.offset, 0, 1_000_000, 0)
    })
  })
  handle(IPC.scansGet, (payload) => context.scans.get(requireId(payload)))
  handle(IPC.scansDelete, (payload) => context.scans.remove(requireId(payload)))
  handle(IPC.scansClear, () => {
    context.scans.clear()
    return true
  })
  handle(IPC.compare, (payload): ScanComparison | null => {
    const current = context.scans.get(requireId(payload))
    if (!current) return null
    const previous = context.scans.previous(current.domain, current.startedAt)
    return {
      current,
      previous,
      changes: current.changes ?? (previous ? compareScans(current, previous) : null)
    }
  })
  handle(IPC.dashboard, () => context.scans.dashboard(context.monitoring.list()))
  handle(IPC.domainsList, () => context.scans.domains())

  handle(IPC.monitoringList, () => context.monitoring.list())
  handle(IPC.monitoringAdd, (payload) => {
    const raw = (payload && typeof payload === 'object' ? payload : {}) as Partial<MonitoringInput>
    const validation = validateHostInput(typeof raw.domain === 'string' ? raw.domain : '')
    if (!validation.ok) throw new Error('Domaine invalide ou non autorisé.')
    const intervalHours = asInt(
      raw.intervalHours,
      1,
      168,
      context.settings.get().monitoring.defaultIntervalHours
    )
    return context.monitoring.add(
      {
        domain: validation.host,
        intervalHours,
        notify: asBool(raw.notify, true)
      },
      Date.now(),
      validation.rootDomain
    )
  })
  handle(IPC.monitoringUpdate, (payload) => {
    const raw = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
    const id = requireId(raw.id)
    const patch: { enabled?: boolean; intervalHours?: number; notify?: boolean } = {}
    if (typeof raw.enabled === 'boolean') patch.enabled = raw.enabled
    if (raw.intervalHours !== undefined) patch.intervalHours = asInt(raw.intervalHours, 1, 168, 24)
    if (typeof raw.notify === 'boolean') patch.notify = raw.notify
    const entry = context.monitoring.update(id, patch)
    if (!entry) throw new Error('Surveillance introuvable.')
    return entry
  })
  handle(IPC.monitoringRemove, (payload) => context.monitoring.remove(requireId(payload)))
  handle(IPC.monitoringRun, async (payload) => {
    const id = requireId(payload)
    const entry = context.monitoring.get(id)
    if (!entry) throw new Error('Surveillance introuvable.')
    if (context.analyzer.isRunning || scheduler.isBusy) {
      throw new Error('Une analyse est déjà en cours.')
    }
    await scheduler.runEntry(entry)
    const updated = context.monitoring.get(id)
    const detail = updated?.lastScanId ? context.scans.get(updated.lastScanId) : null
    if (!detail) throw new Error('Analyse indisponible.')
    return detail
  })

  handle(IPC.exportScan, async (payload) => {
    const raw = (payload && typeof payload === 'object' ? payload : {}) as Partial<ExportRequest>
    const scanId = requireId(raw.scanId)
    const format = asEnum(raw.format, ['json', 'csv', 'pdf'] as const, 'json')
    const includeEvidence = asBool(raw.includeEvidence, true)
    const detail = context.exporter.detail(scanId)
    const fileName = `internetdna-${safeFileName(detail.domain)}-${new Date(detail.startedAt)
      .toISOString()
      .slice(0, 10)}.${format}`
    const filters =
      format === 'pdf'
        ? [{ name: 'Document PDF', extensions: ['pdf'] }]
        : format === 'csv'
          ? [{ name: 'Tableur CSV', extensions: ['csv'] }]
          : [{ name: 'Données JSON', extensions: ['json'] }]
    const result = await dialog.showSaveDialog({
      title: 'Exporter le rapport InternetDNA',
      defaultPath: join(app.getPath('documents'), fileName),
      filters
    })
    if (result.canceled || !result.filePath) {
      return { path: '', format, bytes: 0, cancelled: true }
    }
    return context.exporter.export(scanId, format, includeEvidence, result.filePath)
  })

  handle(IPC.exportComparison, async (payload) => {
    const raw = (payload && typeof payload === 'object' ? payload : {}) as Partial<ComparisonExportRequest>
    const scanId = requireId(raw.scanId)
    const format = asEnum(raw.format, ['json', 'pdf'] as const, 'pdf')
    const detail = context.exporter.detail(scanId)
    const previous = context.scans.previous(detail.domain, detail.startedAt)
    if (!previous) throw new Error('Aucune analyse antérieure comparable pour ce domaine.')
    const fileName = `internetdna-comparaison-${safeFileName(detail.domain)}-${new Date(detail.startedAt)
      .toISOString()
      .slice(0, 10)}.${format}`
    const result = await dialog.showSaveDialog({
      title: 'Exporter le rapport comparatif InternetDNA',
      defaultPath: join(app.getPath('documents'), fileName),
      filters:
        format === 'pdf'
          ? [{ name: 'Document PDF', extensions: ['pdf'] }]
          : [{ name: 'Données JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) {
      return { path: '', format, bytes: 0, cancelled: true }
    }
    return context.exporter.exportComparison(scanId, format, result.filePath)
  })

  handle(IPC.dataStats, (): DataStats => {
    const scalar = (sql: string): number =>
      Number((context.db.prepare(sql).get() as { total: number }).total)
    const oldest = context.db.prepare('SELECT MIN(started_at) AS value FROM scans').get() as {
      value: number | null
    }
    let size = 0
    try {
      size = statSync(context.paths.databasePath).size
    } catch {
      size = 0
    }
    return {
      domains: scalar('SELECT COUNT(*) AS total FROM domains'),
      scans: scalar('SELECT COUNT(*) AS total FROM scans'),
      technologies: scalar('SELECT COUNT(*) AS total FROM technologies'),
      certificates: scalar('SELECT COUNT(*) AS total FROM certificates'),
      findings: scalar('SELECT COUNT(*) AS total FROM findings'),
      relationalRows:
        scalar('SELECT COUNT(*) AS total FROM dns_records') +
        scalar('SELECT COUNT(*) AS total FROM external_services') +
        scalar('SELECT COUNT(*) AS total FROM relationships'),
      databaseSizeBytes: size,
      databasePath: context.paths.databasePath,
      oldestScanAt: oldest.value
    }
  })
  handle(IPC.dataReset, () => {
    context.scans.clear()
    return true
  })
}
