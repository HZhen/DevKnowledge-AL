import { contextBridge, ipcRenderer } from 'electron'

const api = {
  coreHealth: (): Promise<unknown> => ipcRenderer.invoke('core:health'),
  appVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
  platform: process.platform
}

contextBridge.exposeInMainWorld('api', api)

export type DevKnowledgeApi = typeof api
