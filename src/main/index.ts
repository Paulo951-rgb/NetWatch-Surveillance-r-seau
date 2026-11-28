import {
  app,
  BrowserWindow,
  Menu,
  nativeImage,
  Notification,
  powerMonitor,
  session,
  shell,
  Tray
} from 'electron'
import { join } from 'node:path'
import { existsSync, writeFileSync } from 'node:fs'
import { LIVE_CHANNELS } from '@shared/ipc'
import { buildPaths, createAppContext, type AppContext } from './context'
import { registerIpcHandlers } from './ipc'
import { Scheduler } from './scheduler'
import { hardenSession } from './security'

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let context: AppContext | null = null
let scheduler: Scheduler | null = null
let quitting = false
const startHidden = process.argv.includes('--hidden')

const APP_ID = 'com.internetdna.app'

app.setName('InternetDNA')

function resourcePath(file: string): string {
  const candidates = app.isPackaged
    ? [process.resourcesPath, join(app.getAppPath(), 'resources')]
    : [join(app.getAppPath(), 'resources'), join(process.cwd(), 'resources'), join(__dirname, '..', '..', 'resources')]
  for (const dir of candidates) {
    const candidate = join(dir, file)
    if (existsSync(candidate)) return candidate
  }
  return join(candidates[0], file)
}

function emit(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send(channel, payload)
  }
}

function notify(title: string, body: string): void {
  try {
    if (!Notification.isSupported()) return
    new Notification({ title, body, icon: resourcePath('icon.png'), silent: false }).show()
  } catch {
    // les notifications système sont optionnelles
  }
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1040,
    minHeight: 660,
    show: false,
    frame: false,
    backgroundColor: '#070c11',
    icon: resourcePath('icon.png'),
    title: 'InternetDNA',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  })

  window.on('ready-to-show', () => {
    if (startHidden) return
    window.show()
  })

  window.on('maximize', () => window.webContents.send(LIVE_CHANNELS.windowMaximized, true))
  window.on('unmaximize', () => window.webContents.send(LIVE_CHANNELS.windowMaximized, false))

  window.on('close', (event) => {
    const settings = context?.settings.get()
    if (!quitting && settings?.startup.minimizeToTray) {
      event.preventDefault()
      window.hide()
    }
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })

  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })

  window.webContents.on('render-process-gone', (_event, details) => {
    context?.logger.error('Le processus de rendu s’est arrêté', details)
  })

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) void window.loadURL(rendererUrl)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  return window
}

/**
 * Capture automatisée de l'interface (documentation, contrôles visuels) :
 * INTERNETDNA_CAPTURE=/chemin.png INTERNETDNA_CAPTURE_ROUTES="/dashboard" npm start
 */
function setupCapture(window: BrowserWindow): void {
  const target = process.env.INTERNETDNA_CAPTURE
  if (!target) return
  const multi = process.env.INTERNETDNA_CAPTURE_ROUTES
  const routes = multi
    ? multi.split(',').map((entry) => entry.trim()).filter(Boolean)
    : [process.env.INTERNETDNA_CAPTURE_ROUTE ?? '']
  const delay = Number(process.env.INTERNETDNA_CAPTURE_DELAY ?? 5000)
  const width = Number(process.env.INTERNETDNA_CAPTURE_WIDTH ?? 0)
  const height = Number(process.env.INTERNETDNA_CAPTURE_HEIGHT ?? 0)
  const scroll = Number(process.env.INTERNETDNA_CAPTURE_SCROLL ?? 0)
  if (width > 0 && height > 0) window.setContentSize(width, height)
  setTimeout(() => {
    void (async () => {
      try {
        for (const route of routes) {
          if (route) window.webContents.send(LIVE_CHANNELS.navigate, route)
          await new Promise((resolve) => setTimeout(resolve, route ? 1600 : 0))
          if (scroll > 0) {
            await window.webContents.executeJavaScript(
              `document.querySelector('.content')?.scrollTo({ top: ${scroll}, behavior: 'instant' })`
            )
            await new Promise((resolve) => setTimeout(resolve, 400))
          }
          const image = await window.webContents.capturePage()
          const suffix = route ? `-${route.replace(/\//g, '')}` : ''
          const file = routes.length > 1 ? target.replace(/\.png$/, `${suffix}.png`) : target
          writeFileSync(file, image.toPNG())
          context?.logger.info(`Capture d’interface enregistrée : ${file}`)
        }
      } catch (error) {
        context?.logger.warn('Capture d’interface impossible', error)
      } finally {
        quitting = true
        app.quit()
      }
    })()
  }, delay)
}

function showWindow(): void {
  if (!mainWindow) {
    mainWindow = createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function buildTray(): void {
  if (process.platform === 'linux' && !process.env.DISPLAY) return
  try {
    const image = nativeImage.createFromPath(resourcePath('tray.png'))
    if (image.isEmpty()) return
    tray = new Tray(image.resize({ width: 20, height: 20 }))
    tray.setToolTip('InternetDNA — analyse d’identité numérique')
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Ouvrir InternetDNA', click: () => showWindow() },
        {
          label: 'Nouvelle analyse',
          click: () => {
            showWindow()
            mainWindow?.webContents.send(LIVE_CHANNELS.navigate, '/new')
          }
        },
        {
          label: 'Surveillance',
          click: () => {
            showWindow()
            mainWindow?.webContents.send(LIVE_CHANNELS.navigate, '/monitoring')
          }
        },
        { type: 'separator' },
        {
          label: 'Quitter',
          click: () => {
            quitting = true
            app.quit()
          }
        }
      ])
    )
    tray.on('click', () => showWindow())
  } catch (error) {
    context?.logger.warn('Zone de notification indisponible', error)
    tray = null
  }
}

function bootstrap(): void {
  app.setAppUserModelId(APP_ID)
  const paths = buildPaths(app.getPath('userData'))
  context = createAppContext({ paths, emit, notify })
  scheduler = new Scheduler({ ctx: context })
  registerIpcHandlers(context, () => mainWindow, scheduler)

  mainWindow = createWindow()
  setupCapture(mainWindow)
  buildTray()

  if (context.settings.get().monitoring.enabled) scheduler.start()

  context.settings.onChange((settings) => {
    if (settings.monitoring.enabled) scheduler?.start()
    else scheduler?.stop()
    if (settings.startup.minimizeToTray && !tray) buildTray()
    if (!settings.startup.minimizeToTray && tray) {
      tray.destroy()
      tray = null
    }
  })

  powerMonitor.on('resume', () => {
    context?.logger.info('Reprise après veille : vérification des surveillances')
    void scheduler?.tick()
  })

  app.on('second-instance', () => showWindow())
  app.on('activate', () => showWindow())

  app.on('before-quit', () => {
    quitting = true
    scheduler?.stop()
    context?.close()
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  process.on('uncaughtException', (error) => context?.logger.error('Exception non gérée', error))
  process.on('unhandledRejection', (reason) => context?.logger.error('Promesse rejetée non gérée', reason))

  app.whenReady().then(() => {
    try {
      hardenSession(session.defaultSession, process.env['ELECTRON_RENDERER_URL'])
      bootstrap()
    } catch (error) {
      context?.logger.error('Démarrage impossible', error)
      app.quit()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      const minimizeToTray = context?.settings.get().startup.minimizeToTray
      if (!minimizeToTray) {
        quitting = true
        app.quit()
      }
    }
  })
}
