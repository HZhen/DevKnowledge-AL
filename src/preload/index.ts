import { contextBridge, ipcRenderer } from 'electron'

const api = {
  coreHealth: (): Promise<unknown> => ipcRenderer.invoke('core:health'),
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  platform: process.platform,
  chooseLibraryDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:choose-library-directory'),
  chooseFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:choose-files'),
  library: {
    create: (path: string, title?: string): Promise<unknown> =>
      ipcRenderer.invoke('core:library.create', { path, title }),
    open: (path: string): Promise<unknown> => ipcRenderer.invoke('core:library.open', { path }),
    close: (): Promise<unknown> => ipcRenderer.invoke('core:library.close'),
    info: (): Promise<unknown> => ipcRenderer.invoke('core:library.info'),
    backup: (): Promise<unknown> => ipcRenderer.invoke('core:library.backup'),
    recent: (): Promise<string[]> => ipcRenderer.invoke('config:recent-libraries'),
    addRecent: (path: string): Promise<string[]> =>
      ipcRenderer.invoke('config:add-recent-library', path)
  },
  backup: {
    list: (): Promise<unknown> => ipcRenderer.invoke('core:backup.list'),
    create: (): Promise<unknown> => ipcRenderer.invoke('core:backup.create'),
    restore: (backupId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:backup.restore', { backupId })
  },
  maintenance: {
    migrate: (targetPath: string): Promise<unknown> =>
      ipcRenderer.invoke('core:library.migrate', { targetPath }),
    audit: (): Promise<unknown> => ipcRenderer.invoke('core:library.audit')
  },
  credential: {
    availability: (): Promise<'encrypted' | 'session-only'> =>
      ipcRenderer.invoke('credential:availability'),
    has: (key: string): Promise<boolean> => ipcRenderer.invoke('credential:has', key),
    set: (key: string, value: string): Promise<void> =>
      ipcRenderer.invoke('credential:set', key, value),
    get: (key: string): Promise<string | null> => ipcRenderer.invoke('credential:get', key),
    delete: (key: string): Promise<void> => ipcRenderer.invoke('credential:delete', key)
  },
  document: {
    restore: (documentId: string): Promise<unknown> => ipcRenderer.invoke('core:document.restore', { documentId }),
    export: (documentId: string, versionId?: string): Promise<{ canceled: boolean }> => ipcRenderer.invoke('core:document.export', { documentId, versionId }),
    list: (options: Record<string, unknown> = {}): Promise<unknown> =>
      ipcRenderer.invoke('core:document.list', options),
    read: (documentId: string, versionId?: string): Promise<unknown> =>
      ipcRenderer.invoke('core:document.read', { documentId, versionId }),
    favorite: (documentId: string, favorite: boolean): Promise<unknown> =>
      ipcRenderer.invoke('core:document.favorite', { documentId, favorite }),
    delete: (documentId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:document.delete', { documentId }),
    addTag: (documentId: string, name: string): Promise<unknown> =>
      ipcRenderer.invoke('core:document.addTag', { documentId, name }),
    removeTag: (documentId: string, tagId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:document.removeTag', { documentId, tagId })
  },
  tag: {
    list: (): Promise<unknown> => ipcRenderer.invoke('core:tag.list')
  },
  collection: {
    list: (): Promise<unknown> => ipcRenderer.invoke('core:collection.list'),
    add: (name: string): Promise<unknown> => ipcRenderer.invoke('core:collection.add', { name }),
    addDocument: (collectionId: string, documentId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:collection.addDocument', { collectionId, documentId }),
    removeDocument: (collectionId: string, documentId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:collection.removeDocument', { collectionId, documentId })
  },
  import: {
    markdown: (title: string, markdown: string, documentId?: string): Promise<unknown> =>
      ipcRenderer.invoke('core:import.markdown', { title, markdown, documentId }),
    urls: (urls: string[], options: Record<string, unknown> = {}): Promise<string> =>
      ipcRenderer.invoke('core:import.urls', { urls, options }),
    files: (paths: string[]): Promise<unknown> => ipcRenderer.invoke('core:import.files', { paths })
  },
  task: {
    list: (): Promise<unknown> => ipcRenderer.invoke('core:task.list'),
    cancel: (jobId: string): Promise<unknown> => ipcRenderer.invoke('core:task.cancel', { jobId }),
    retry: (jobId: string): Promise<unknown> => ipcRenderer.invoke('core:task.retry', { jobId })
  },
  search: {
    search: (query: string, options: Record<string, unknown> = {}): Promise<unknown> =>
      ipcRenderer.invoke('core:search.search', { query, ...options }),
    indexStatus: (): Promise<unknown> => ipcRenderer.invoke('core:search.indexStatus')
  },
  embedding: {
    configure: (config: { kind: string; baseUrl: string; model: string }): Promise<unknown> =>
      ipcRenderer.invoke('core:embedding.configure', config),
    build: (config: { kind: string; baseUrl: string; model: string }): Promise<unknown> =>
      ipcRenderer.invoke('core:embedding.build', config)
  },
  chat: {
    ask: (query: string, options: Record<string, unknown> = {}): Promise<unknown> =>
      ipcRenderer.invoke('core:chat.ask', { query, ...options }),
    cancel: (streamId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:chat.cancel', { streamId }),
    conversations: (): Promise<unknown> => ipcRenderer.invoke('core:chat.conversations'),
    messages: (conversationId: string): Promise<unknown> =>
      ipcRenderer.invoke('core:chat.messages', { conversationId }),
    onEvent: (callback: (data: unknown) => void): (() => void) => {
      const listener = (_event: Electron.IpcRendererEvent, data: unknown): void => callback(data)
      ipcRenderer.on('chat:event', listener)
      return () => ipcRenderer.removeListener('chat:event', listener)
    },
    configure: (config: { kind: string; baseUrl: string; model: string }): Promise<unknown> =>
      ipcRenderer.invoke('core:chat.configure', config)
  },
  ai: {
    test: (target: string, config: Record<string, unknown>): Promise<unknown> => ipcRenderer.invoke('core:ai.test', { target, config }),
    config: (): Promise<unknown> => ipcRenderer.invoke('core:ai.config')
  },
  theme: {
    get: (): Promise<'light' | 'dark' | 'system'> => ipcRenderer.invoke('config:get-theme'),
    set: (theme: 'light' | 'dark' | 'system'): Promise<'light' | 'dark' | 'system'> =>
      ipcRenderer.invoke('config:set-theme', theme)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type DevKnowledgeApi = typeof api
