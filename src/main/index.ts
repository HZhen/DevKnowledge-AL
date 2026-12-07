import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { AppConfigStore, type ThemeSetting } from './config'
import { requestCore, setCoreEventRelay } from './core'
import { CredentialStore } from './credentials'
import { chooseLibraryDirectory } from './library-manager'
import { runPoc } from './poc'

const isMac = process.platform === 'darwin'

function pocModeFromArgv(): string | undefined {
  const index = process.argv.findIndex((arg) => arg === '--poc')
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1]
  const equals = process.argv.find((arg) => arg.startsWith('--poc='))
  return equals?.slice('--poc='.length)
}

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
  const pocMode = process.env['DEVKNOWLEDGE_POC'] ?? pocModeFromArgv()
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
  ipcMain.handle('dialog:choose-files', async () => {
    const [win] = BrowserWindow.getAllWindows()
    const options: Electron.OpenDialogOptions = {
      title: '选择要导入的文件',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '支持的文档', extensions: ['md', 'markdown', 'txt', 'html', 'htm', 'pdf'] }
      ]
    }
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? [] : result.filePaths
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
  ipcMain.handle('core:backup.list', () => requestCore('backup.list'))
  ipcMain.handle('core:backup.create', () => requestCore('backup.create'))
  ipcMain.handle('core:backup.restore', (_e, payload: { backupId: string }) =>
    requestCore('backup.restore', payload)
  )
  ipcMain.handle('core:library.migrate', (_e, payload: { targetPath: string }) =>
    requestCore('library.migrate', payload)
  )
  ipcMain.handle('core:library.audit', () => requestCore('library.audit'))

  ipcMain.handle('core:import.urls', (_e, payload: { urls: string[]; options?: Record<string, unknown> }) =>
    requestCore('import.urls', payload)
  )
  ipcMain.handle('core:import.markdown', (_e, payload: unknown) =>
    requestCore('import.markdown', payload)
  )
  ipcMain.handle('core:import.files', (_e, payload: { paths: string[] }) =>
    requestCore('import.files', payload)
  )
  ipcMain.handle('core:task.list', () => requestCore('task.list'))
  ipcMain.handle('core:task.cancel', (_e, payload: { jobId: string }) => requestCore('task.cancel', payload))
  ipcMain.handle('core:task.retry', (_e, payload: { jobId: string }) => requestCore('task.retry', payload))

  ipcMain.handle('core:document.restore', (_e, payload: { documentId: string }) => requestCore('document.restore', payload))
  ipcMain.handle('core:document.export', async (_e, payload: { documentId: string; versionId?: string }) => {
    const doc = await requestCore('document.export', payload) as { title: string; markdown: string }
    const safeName = (doc.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100) || '文档').replace(/\.md$/i, '') + '.md'
    const result = await dialog.showSaveDialog({ title: '导出 Markdown 正文（不复制附件）', defaultPath: safeName, filters: [{ name: 'Markdown', extensions: ['md'] }] })
    if (result.canceled || !result.filePath) return { canceled: true }
    await writeFile(result.filePath, doc.markdown, 'utf8')
    return { canceled: false }
  })
  ipcMain.handle('core:document.list', (_e, options: Record<string, unknown>) =>
    requestCore('document.list', options)
  )
  ipcMain.handle('core:document.read', (_e, payload: { documentId: string; versionId?: string }) =>
    requestCore('document.read', payload)
  )
  ipcMain.handle('core:document.favorite', (_e, payload: { documentId: string; favorite: boolean }) =>
    requestCore('document.favorite', payload)
  )
  ipcMain.handle('core:document.delete', (_e, payload: { documentId: string }) =>
    requestCore('document.delete', payload)
  )
  ipcMain.handle('core:document.addTag', (_e, payload: { documentId: string; name: string }) =>
    requestCore('document.addTag', payload)
  )
  ipcMain.handle('core:document.removeTag', (_e, payload: { documentId: string; tagId: string }) =>
    requestCore('document.removeTag', payload)
  )
  ipcMain.handle('core:tag.list', () => requestCore('tag.list'))
  ipcMain.handle('core:collection.list', () => requestCore('collection.list'))
  ipcMain.handle('core:collection.add', (_e, payload: { name: string }) =>
    requestCore('collection.add', payload)
  )
  ipcMain.handle('core:collection.addDocument', (_e, payload: { collectionId: string; documentId: string }) =>
    requestCore('collection.addDocument', payload)
  )
  ipcMain.handle('core:collection.removeDocument', (_e, payload: { collectionId: string; documentId: string }) =>
    requestCore('collection.removeDocument', payload)
  )

  ipcMain.handle('core:search.indexStatus', () => requestCore('search.indexStatus'))
  ipcMain.handle(
    'core:search.search',
    async (_e, payload: { query: string; mode?: string; embedding?: Record<string, unknown> }) => {
      const apiKey = await credentials.get('embedding.apiKey')
      const saved = await requestCore('ai.config') as { embedding?: Record<string, unknown> }
      const selected = payload.embedding ?? saved.embedding
      const embedding = selected
        ? { ...selected, apiKey: apiKey ?? undefined }
        : undefined
      return requestCore('search.search', { ...payload, embedding })
    }
  )
  ipcMain.handle('core:embedding.configure', (_e, payload: { kind: string; baseUrl: string; model: string }) =>
    requestCore('embedding.configure', payload)
  )
  ipcMain.handle(
    'core:embedding.build',
    async (_e, payload: { kind: string; baseUrl: string; model: string }) => {
      const apiKey = await credentials.get('embedding.apiKey')
      return requestCore('embedding.build', { ...payload, apiKey: apiKey ?? undefined })
    }
  )

  ipcMain.handle('core:chat.conversations', () => requestCore('chat.conversations'))
  ipcMain.handle('core:chat.messages', (_e, payload: { conversationId: string }) =>
    requestCore('chat.messages', payload)
  )
  ipcMain.handle('core:chat.configure', (_e, payload: { kind: string; baseUrl: string; model: string }) =>
    requestCore('chat.configure', payload)
  )
  ipcMain.handle('core:ai.test', async (_e, payload: { target: string; config: Record<string, unknown> }) => {
    const key = await credentials.get(payload.target === 'embedding' ? 'embedding.apiKey' : 'chat.apiKey')
    return requestCore('ai.test', { ...payload, config: { ...payload.config, apiKey: payload.config.apiKey || key || undefined } })
  })
  ipcMain.handle('core:ai.config', () => requestCore('ai.config'))
  ipcMain.handle('core:chat.cancel', (_e, payload: { streamId: string }) =>
    requestCore('chat.cancel', payload)
  )
  ipcMain.handle(
    'core:chat.ask',
    async (_e, payload: { query: string; chat?: Record<string, unknown>; embedding?: Record<string, unknown> }) => {
      const chatKey = await credentials.get('chat.apiKey')
      const embeddingKey = await credentials.get('embedding.apiKey')
      const chat = payload.chat ? { ...payload.chat, apiKey: chatKey ?? undefined } : undefined
      const embedding = payload.embedding
        ? { ...payload.embedding, apiKey: embeddingKey ?? undefined }
        : undefined
      return requestCore('chat.ask', { ...payload, chat, embedding })
    }
  )

  setCoreEventRelay((data) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('chat:event', data)
    }
  })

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
