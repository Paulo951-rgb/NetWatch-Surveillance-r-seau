import { BrowserWindow, app } from 'electron'
import { randomUUID } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Rend un document HTML en PDF via Chromium, dans une fenêtre invisible,
 * sans JavaScript et sans accès réseau (CSP `default-src 'none'`).
 * Le fichier HTML temporaire est supprimé dans tous les cas.
 */
export async function renderPdf(html: string, outputPath: string): Promise<number> {
  const tempPath = join(app.getPath('temp'), `internetdna-report-${randomUUID()}.html`)
  writeFileSync(tempPath, html, 'utf8')
  const window = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      webSecurity: true
    }
  })
  try {
    await window.loadFile(tempPath)
    const pdf = await window.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true,
      margins: { top: 0.6, bottom: 0.6, left: 0.55, right: 0.55 }
    })
    writeFileSync(outputPath, pdf)
    return pdf.byteLength
  } finally {
    if (!window.isDestroyed()) window.destroy()
    try {
      unlinkSync(tempPath)
    } catch {
      // fichier temporaire déjà absent
    }
  }
}
