import { contextBridge, ipcRenderer } from 'electron'

const api = {
  coreHealth: (): Promise<unknown> => ipcRenderer.invoke('core:health'),
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  platform: process.platform,
  chooseLibraryDirectory: (): Promise<string | null> =>
    ipcRenderer.invoke('dialog:choose-library-directory'),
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
  credential: {
    availability: (): Promise<'encrypted' | 'session-only'> =>
      ipcRenderer.invoke('credential:availability'),
    has: (key: string): Promise<boolean> => ipcRenderer.invoke('credential:has', key),
    set: (key: string, value: string): Promise<void> =>
      ipcRenderer.invoke('credential:set', key, value),
    get: (key: string): Promise<string | null> => ipcRenderer.invoke('credential:get', key),
    delete: (key: string): Promise<void> => ipcRenderer.invoke('credential:delete', key)
  },
  theme: {
    get: (): Promise<'light' | 'dark' | 'system'> => ipcRenderer.invoke('config:get-theme'),
    set: (theme: 'light' | 'dark' | 'system'): Promise<'light' | 'dark' | 'system'> =>
      ipcRenderer.invoke('config:set-theme', theme)
  }
}

contextBridge.exposeInMainWorld('api', api)

export type DevKnowledgeApi = typeof api
