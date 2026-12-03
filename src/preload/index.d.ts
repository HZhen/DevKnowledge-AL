export interface DevKnowledgeApi {
  coreHealth(): Promise<unknown>
  appVersion(): Promise<string>
  platform: string
  chooseLibraryDirectory(): Promise<string | null>
  library: {
    create(path: string, title?: string): Promise<unknown>
    open(path: string): Promise<unknown>
    close(): Promise<unknown>
    info(): Promise<unknown>
    backup(): Promise<unknown>
    recent(): Promise<string[]>
    addRecent(path: string): Promise<string[]>
  }
  credential: {
    availability(): Promise<'encrypted' | 'session-only'>
    has(key: string): Promise<boolean>
    set(key: string, value: string): Promise<void>
    get(key: string): Promise<string | null>
    delete(key: string): Promise<void>
  }
  theme: {
    get(): Promise<'light' | 'dark' | 'system'>
    set(theme: 'light' | 'dark' | 'system'): Promise<'light' | 'dark' | 'system'>
  }
}

declare global {
  interface Window {
    api: DevKnowledgeApi
  }
}

export {}
