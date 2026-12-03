import { defineStore } from 'pinia'

export interface LibraryInfoShape {
  path: string
  meta: { libraryId: string; formatVersion: number; createdAt: string; title?: string }
  counts: { documents: number; tags: number; collections: number }
  schemaVersion: number
}

interface LibraryStatusShape {
  open: boolean
  info: LibraryInfoShape | null
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export const useLibraryStore = defineStore('library', {
  state: () => ({
    info: null as LibraryInfoShape | null,
    recent: [] as string[],
    loading: false,
    error: ''
  }),
  getters: {
    isOpen: (state) => state.info !== null
  },
  actions: {
    async refresh(): Promise<void> {
      try {
        const status = (await window.api.library.info()) as LibraryStatusShape
        this.info = status.open ? status.info : null
        this.error = ''
      } catch (err) {
        this.info = null
        this.error = messageOf(err)
      }
    },
    async loadRecent(): Promise<void> {
      this.recent = await window.api.library.recent()
    },
    async open(path: string): Promise<void> {
      this.loading = true
      this.error = ''
      try {
        this.info = (await window.api.library.open(path)) as LibraryInfoShape
        await window.api.library.addRecent(path)
        await this.loadRecent()
      } catch (err) {
        this.error = messageOf(err)
        throw err
      } finally {
        this.loading = false
      }
    },
    async create(path: string): Promise<void> {
      this.loading = true
      this.error = ''
      try {
        this.info = (await window.api.library.create(path)) as LibraryInfoShape
        await window.api.library.addRecent(path)
        await this.loadRecent()
      } catch (err) {
        this.error = messageOf(err)
        throw err
      } finally {
        this.loading = false
      }
    },
    async chooseAndOpen(): Promise<void> {
      const dir = await window.api.chooseLibraryDirectory()
      if (dir) await this.open(dir)
    },
    async chooseAndCreate(): Promise<void> {
      const dir = await window.api.chooseLibraryDirectory()
      if (dir) await this.create(dir)
    },
    async close(): Promise<void> {
      await window.api.library.close()
      this.info = null
    },
    async backup(): Promise<string> {
      return (await window.api.library.backup()) as string
    }
  }
})
