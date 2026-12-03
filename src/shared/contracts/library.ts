export interface LibraryMeta {
  libraryId: string
  formatVersion: number
  createdAt: string
  title?: string
}

export interface LibraryCounts {
  documents: number
  tags: number
  collections: number
}

export interface LibraryInfo {
  path: string
  meta: LibraryMeta
  counts: LibraryCounts
  schemaVersion: number
}

export interface LibraryStatus {
  open: boolean
  info: LibraryInfo | null
}
