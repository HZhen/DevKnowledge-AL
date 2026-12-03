import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { requestCore } from './core'
import { runPoc } from './poc'

const isMac = process.platform === 'darwin'

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'DevKnowledge AI',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false
    }
  })

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    if (!url.startsWith('file:')) event.preventDefault()
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

app.whenReady().then(async () => {
  const pocMode = process.env['DEVKNOWLEDGE_POC']
  if (pocMode) {
    try {
      const result = await runPoc(pocMode)
      process.stdout.write(`[POC-RESULT] ${JSON.stringify(result, null, 2)}\n`)
      app.exit(0)
    } catch (err) {
      process.stderr.write(`[POC-ERROR] ${err instanceof Error ? err.stack : String(err)}\n`)
      app.exit(1)
    }
    return
  }

  ipcMain.handle('core:health', () => requestCore('health'))
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('app:platform', () => process.platform)

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})
