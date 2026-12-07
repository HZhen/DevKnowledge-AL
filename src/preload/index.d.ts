export interface DevKnowledgeApi {
  coreHealth(): Promise<unknown>
  appVersion(): Promise<string>
  platform: string
  chooseLibraryDirectory(): Promise<string | null>
  chooseFiles(): Promise<string[]>
  library: {
    create(path: string, title?: string): Promise<unknown>
    open(path: string): Promise<unknown>
    close(): Promise<unknown>
    info(): Promise<unknown>
    backup(): Promise<unknown>
    recent(): Promise<string[]>
    addRecent(path: string): Promise<string[]>
  }
  backup: {
    list(): Promise<unknown>
    create(): Promise<unknown>
    restore(backupId: string): Promise<unknown>
  }
  maintenance: {
    migrate(targetPath: string): Promise<unknown>
    audit(): Promise<unknown>
  }
  credential: {
    availability(): Promise<'encrypted' | 'session-only'>
    has(key: string): Promise<boolean>
    set(key: string, value: string): Promise<void>
    get(key: string): Promise<string | null>
    delete(key: string): Promise<void>
  }
  document: {
    restore(documentId: string): Promise<unknown>
    export(documentId: string, versionId?: string): Promise<{ canceled: boolean }>
    list(options?: Record<string, unknown>): Promise<unknown>
    read(documentId: string, versionId?: string): Promise<unknown>
    favorite(documentId: string, favorite: boolean): Promise<unknown>
    delete(documentId: string): Promise<unknown>
    addTag(documentId: string, name: string): Promise<unknown>
    removeTag(documentId: string, tagId: string): Promise<unknown>
  }
  tag: {
    list(): Promise<unknown>
  }
  collection: {
    list(): Promise<unknown>
    add(name: string): Promise<unknown>
    addDocument(collectionId: string, documentId: string): Promise<unknown>
    removeDocument(collectionId: string, documentId: string): Promise<unknown>
  }
  import: {
    markdown(title: string, markdown: string, documentId?: string): Promise<unknown>
    urls(urls: string[], options?: Record<string, unknown>): Promise<string>
    files(paths: string[]): Promise<unknown>
  }
  task: {
    list(): Promise<unknown>
    cancel(jobId: string): Promise<unknown>
    retry(jobId: string): Promise<unknown>
  }
  search: {
    search(query: string, options?: Record<string, unknown>): Promise<unknown>
    indexStatus(): Promise<unknown>
  }
  embedding: {
    configure(config: { kind: string; baseUrl: string; model: string }): Promise<unknown>
    build(config: { kind: string; baseUrl: string; model: string }): Promise<unknown>
  }
  chat: {
    ask(query: string, options?: Record<string, unknown>): Promise<unknown>
    cancel(streamId: string): Promise<unknown>
    conversations(): Promise<unknown>
    messages(conversationId: string): Promise<unknown>
    onEvent(callback: (data: unknown) => void): () => void
    configure(config: { kind: string; baseUrl: string; model: string }): Promise<unknown>
  }
  ai: {
    test(target: string, config: Record<string, unknown>): Promise<unknown>
    config(): Promise<unknown>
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
