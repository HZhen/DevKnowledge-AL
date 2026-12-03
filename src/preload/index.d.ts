export interface DevKnowledgeApi {
  coreHealth(): Promise<unknown>
  appVersion(): Promise<string>
  platform: string
}

declare global {
  interface Window {
    api: DevKnowledgeApi
  }
}

export {}
