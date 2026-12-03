import { defineStore } from 'pinia'

export interface DocVersion {
  id: string
  contentHash: string
  fetchedAt: string
}

export interface DocItem {
  id: string
  title: string
  sourceKind: 'url' | 'file'
  sourceUri: string
  favorite: boolean
  currentVersionId: string | null
  versions: DocVersion[]
  tags: { id: string; name: string }[]
  collections: { id: string; name: string }[]
}

export interface TagItem {
  id: string
  name: string
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export const useDocumentsStore = defineStore('documents', {
  state: () => ({
    items: [] as DocItem[],
    tags: [] as TagItem[],
    collections: [] as TagItem[],
    query: '',
    favoriteOnly: false,
    loading: false,
    error: '',
    importText: ''
  }),
  actions: {
    async load(): Promise<void> {
      this.loading = true
      this.error = ''
      try {
        const options: Record<string, unknown> = {}
        if (this.query) options.query = this.query
        if (this.favoriteOnly) options.favoriteOnly = true
        this.items = (await window.api.document.list(options)) as DocItem[]
        this.tags = (await window.api.tag.list()) as TagItem[]
        this.collections = (await window.api.collection.list()) as TagItem[]
      } catch (err) {
        this.error = messageOf(err)
      } finally {
        this.loading = false
      }
    },
    async importUrls(text: string): Promise<void> {
      const urls = text
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
      if (urls.length === 0) return
      await window.api.import.urls(urls)
      this.importText = ''
      await this.load()
    },
    async importFiles(): Promise<void> {
      const paths = await window.api.chooseFiles()
      if (paths.length === 0) return
      await window.api.import.files(paths)
      await this.load()
    },
    async toggleFavorite(item: DocItem): Promise<void> {
      await window.api.document.favorite(item.id, !item.favorite)
      await this.load()
    },
    async remove(item: DocItem): Promise<void> {
      await window.api.document.delete(item.id)
      await this.load()
    },
    async addTag(item: DocItem, name: string): Promise<void> {
      await window.api.document.addTag(item.id, name)
      await this.load()
    },
    async removeTag(item: DocItem, tagId: string): Promise<void> {
      await window.api.document.removeTag(item.id, tagId)
      await this.load()
    },
    async addCollection(name: string): Promise<void> {
      await window.api.collection.add(name)
      await this.load()
    },
    async addToCollection(item: DocItem, collectionId: string): Promise<void> {
      await window.api.collection.addDocument(collectionId, item.id)
      await this.load()
    }
  }
})
