import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron'
import { join } from 'node:path'
import { AppConfigStore, type ThemeSetting } from './config'
import { requestCore } from './core'
import { CredentialStore } from './credentials'
import { chooseLibraryDirectory } from './library-manager'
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

  const config = new AppConfigStore()
  const credentials = new CredentialStore()
  nativeTheme.themeSource = config.getTheme()

  ipcMain.handle('core:health', () => requestCore('health'))
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('app:platform', () => process.platform)

  ipcMain.handle('dialog:choose-library-directory', () => {
    const [win] = BrowserWindow.getAllWindows()
    return chooseLibraryDirectory(win ?? null)
  })

  ipcMain.handle('core:library.create', (_e, payload: { path: string; title?: string }) =>
    requestCore('library.create', payload)
  )
  ipcMain.handle('core:library.open', (_e, payload: { path: string }) =>
    requestCore('library.open', payload)
  )
  ipcMain.handle('core:library.close', () => requestCore('library.close'))
  ipcMain.handle('core:library.info', () => requestCore('library.info'))
  ipcMain.handle('core:library.backup', () => requestCore('library.backup'))

  ipcMain.handle('config:recent-libraries', () => config.getRecentLibraries())
  ipcMain.handle('config:add-recent-library', (_e, path: string) => config.addRecentLibrary(path))
  ipcMain.handle('config:get-theme', () => config.getTheme())
  ipcMain.handle('config:set-theme', (_e, theme: ThemeSetting) => {
    nativeTheme.themeSource = theme
    return config.setTheme(theme)
  })

  ipcMain.handle('credential:availability', () => credentials.availability())
  ipcMain.handle('credential:has', (_e, key: string) => credentials.has(key))
  ipcMain.handle('credential:set', (_e, key: string, value: string) => credentials.set(key, value))
  ipcMain.handle('credential:get', (_e, key: string) => credentials.get(key))
  ipcMain.handle('credential:delete', (_e, key: string) => credentials.delete(key))

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})
