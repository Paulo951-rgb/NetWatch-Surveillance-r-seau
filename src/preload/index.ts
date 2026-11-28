import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IPC, LIVE_CHANNELS, type InternetDnaApi } from '@shared/ipc'

const invoke = <T>(channel: string, payload?: unknown): Promise<T> =>
  ipcRenderer.invoke(channel, payload) as Promise<T>

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => callback(payload)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: InternetDnaApi = {
  getAppInfo: () => invoke(IPC.appInfo),
  openLogs: () => invoke(IPC.appOpenLogs),
  openDataFolder: () => invoke(IPC.appOpenData),
  checkDatabase: () => invoke(IPC.appIntegrity),
  backupDatabase: () => invoke(IPC.appBackup),
  restoreDatabase: () => invoke(IPC.appRestore),
  minimizeWindow: () => invoke(IPC.windowMinimize),
  toggleMaximizeWindow: () => invoke(IPC.windowToggleMaximize),
  closeWindow: () => invoke(IPC.windowClose),
  isWindowMaximized: () => invoke(IPC.windowIsMaximized),

  getSettings: () => invoke(IPC.settingsGet),
  updateSettings: (patch) => invoke(IPC.settingsUpdate, patch),
  resetSettings: () => invoke(IPC.settingsReset),

  startAnalysis: (input) => invoke(IPC.analysisStart, input),
  getAnalysisStatus: () => invoke(IPC.analysisStatus),

  listScans: (query) => invoke(IPC.scansList, query),
  getScan: (id) => invoke(IPC.scansGet, id),
  deleteScan: (id) => invoke(IPC.scansDelete, id),
  clearScans: () => invoke(IPC.scansClear),
  getComparison: (scanId) => invoke(IPC.compare, scanId),
  getDashboard: () => invoke(IPC.dashboard),
  listDomains: () => invoke(IPC.domainsList),

  listMonitoring: () => invoke(IPC.monitoringList),
  addMonitoring: (input) => invoke(IPC.monitoringAdd, input),
  updateMonitoring: (patch) => invoke(IPC.monitoringUpdate, patch),
  removeMonitoring: (id) => invoke(IPC.monitoringRemove, id),
  runMonitoring: (id) => invoke(IPC.monitoringRun, id),

  exportScan: (request) => invoke(IPC.exportScan, request),
  exportComparison: (request) => invoke(IPC.exportComparison, request),
  getDataStats: () => invoke(IPC.dataStats),
  resetData: () => invoke(IPC.dataReset),

  onProgress: (callback) => subscribe(LIVE_CHANNELS.progress, callback),
  onAnalysisDone: (callback) => subscribe(LIVE_CHANNELS.done, callback),
  onSettings: (callback) => subscribe(LIVE_CHANNELS.settings, callback),
  onNavigate: (callback) => subscribe(LIVE_CHANNELS.navigate, callback),
  onWindowMaximized: (callback) => subscribe(LIVE_CHANNELS.windowMaximized, callback)
}

contextBridge.exposeInMainWorld('internetdna', api)
