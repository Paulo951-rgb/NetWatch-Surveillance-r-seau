import type {
  AnalysisProgress,
  AppInfo,
  BackupResult,
  DashboardSnapshot,
  DatabaseIntegrity,
  DomainSummary,
  ComparisonExportRequest,
  ExportRequest,
  ExportResult,
  MonitoringEntry,
  MonitoringInput,
  RestoreResult,
  ScanComparison,
  ScanDetail,
  ScanListPage,
  ScanListQuery,
  ScanSummary,
  Settings
} from './types'

export const IPC = {
  appInfo: 'app:info',
  appOpenLogs: 'app:open-logs',
  appOpenData: 'app:open-data',
  appIntegrity: 'app:integrity',
  appBackup: 'app:backup',
  appRestore: 'app:restore',
  windowMinimize: 'window:minimize',
  windowToggleMaximize: 'window:toggle-maximize',
  windowClose: 'window:close',
  windowIsMaximized: 'window:is-maximized',

  settingsGet: 'settings:get',
  settingsUpdate: 'settings:update',
  settingsReset: 'settings:reset',

  analysisStart: 'analysis:start',
  analysisStatus: 'analysis:status',

  scansList: 'scans:list',
  scansGet: 'scans:get',
  scansDelete: 'scans:delete',
  scansClear: 'scans:clear',
  compare: 'compare:get',
  dashboard: 'dashboard:get',
  domainsList: 'domains:list',

  monitoringList: 'monitoring:list',
  monitoringAdd: 'monitoring:add',
  monitoringUpdate: 'monitoring:update',
  monitoringRemove: 'monitoring:remove',
  monitoringRun: 'monitoring:run',

  exportScan: 'export:scan',
  exportComparison: 'export:comparison',
  dataStats: 'data:stats',
  dataReset: 'data:reset'
} as const

export type IpcChannel = (typeof IPC)[keyof typeof IPC]

export const LIVE_CHANNELS = {
  progress: 'live:analysis-progress',
  done: 'live:analysis-done',
  settings: 'live:settings',
  navigate: 'app:navigate',
  windowMaximized: 'window:maximized'
} as const

export interface DataStats {
  domains: number
  scans: number
  technologies: number
  certificates: number
  findings: number
  relationalRows: number
  databaseSizeBytes: number
  databasePath: string
  oldestScanAt: number | null
}

export interface InternetDnaApi {
  getAppInfo(): Promise<AppInfo>
  openLogs(): Promise<void>
  openDataFolder(): Promise<void>
  checkDatabase(): Promise<DatabaseIntegrity>
  backupDatabase(): Promise<BackupResult>
  restoreDatabase(): Promise<RestoreResult>
  minimizeWindow(): Promise<void>
  toggleMaximizeWindow(): Promise<boolean>
  closeWindow(): Promise<void>
  isWindowMaximized(): Promise<boolean>

  getSettings(): Promise<Settings>
  updateSettings(patch: unknown): Promise<Settings>
  resetSettings(): Promise<Settings>

  startAnalysis(input: string): Promise<ScanDetail>
  getAnalysisStatus(): Promise<AnalysisProgress | null>

  listScans(query?: ScanListQuery): Promise<ScanListPage>
  getScan(id: number): Promise<ScanDetail | null>
  deleteScan(id: number): Promise<boolean>
  clearScans(): Promise<boolean>
  getComparison(scanId: number): Promise<ScanComparison | null>
  getDashboard(): Promise<DashboardSnapshot>
  listDomains(): Promise<DomainSummary[]>

  listMonitoring(): Promise<MonitoringEntry[]>
  addMonitoring(input: MonitoringInput): Promise<MonitoringEntry>
  updateMonitoring(patch: {
    id: number
    enabled?: boolean
    intervalHours?: number
    notify?: boolean
  }): Promise<MonitoringEntry>
  removeMonitoring(id: number): Promise<boolean>
  runMonitoring(id: number): Promise<ScanDetail>

  exportScan(request: ExportRequest): Promise<ExportResult>
  exportComparison(request: ComparisonExportRequest): Promise<ExportResult>
  getDataStats(): Promise<DataStats>
  resetData(): Promise<boolean>

  onProgress(callback: (payload: AnalysisProgress) => void): () => void
  onAnalysisDone(callback: (payload: ScanSummary) => void): () => void
  onSettings(callback: (payload: Settings) => void): () => void
  onNavigate(callback: (path: string) => void): () => void
  onWindowMaximized(callback: (maximized: boolean) => void): () => void
}
