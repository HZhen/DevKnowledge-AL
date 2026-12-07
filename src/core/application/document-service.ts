import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LibraryService } from '../infrastructure/library/service'
import { LibraryError } from '../infrastructure/library/errors'
import { CollectionRepository } from '../infrastructure/repositories/collection-repo'
import { DocumentRepository } from '../infrastructure/repositories/document-repo'
import { TagRepository } from '../infrastructure/repositories/tag-repo'
import { VersionRepository } from '../infrastructure/repositories/version-repo'

export interface DocumentView {
  id: string
  title: string
  sourceKind: 'url' | 'file'
  sourceUri: string
  favorite: boolean
  currentVersionId: string | null
  versions: { id: string; contentHash: string; fetchedAt: string }[]
  tags: { id: string; name: string }[]
  collections: { id: string; name: string }[]
}

export class DocumentService {
  constructor(private readonly library: LibraryService) {}

  list(options: {
    deletedOnly?: boolean
    query?: string
    favoriteOnly?: boolean
    tagId?: string
    collectionId?: string
  } = {}): DocumentView[] {
    if (!this.library.status().open) return []
    const db = this.library.database()
    const documentRepo = new DocumentRepository(db)
    const tagRepo = new TagRepository(db)
    const collectionRepo = new CollectionRepository(db)
    return documentRepo.list(options).map((row) => ({
      id: row.id,
      title: row.title,
      sourceKind: row.source_kind,
      sourceUri: row.source_uri,
      favorite: row.favorite === 1,
      currentVersionId: row.current_version_id,
      versions: new VersionRepository(db).listByDocument(row.id).map((v) => ({
        id: v.id,
        contentHash: v.content_hash,
        fetchedAt: v.fetched_at
      })),
      tags: tagRepo.listForDocument(row.id),
      collections: collectionRepo.listForDocument(row.id)
    }))
  }

  read(documentId: string, versionId?: string): { markdown: string; title: string; sourceUri: string; versionId: string } {
    const db = this.library.database()
    const document = new DocumentRepository(db).get(documentId)
    if (!document) throw new LibraryError('NOT_FOUND', `文档不存在：${documentId}`)
    const version = versionId
      ? new VersionRepository(db).get(versionId)
      : document.current_version_id
        ? new VersionRepository(db).get(document.current_version_id)
        : undefined
    if (!version || version.document_id !== documentId) throw new LibraryError('NOT_FOUND', '文档版本不存在')

    const root = this.library.currentDir
    if (!root) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    if (!version.markdown_path.startsWith('content/')) {
      throw new LibraryError('CORRUPTED', `非法相对路径：${version.markdown_path}`)
    }
    const absolutePath = join(root, version.markdown_path)
    if (!absolutePath.startsWith(root)) {
      throw new LibraryError('CORRUPTED', '文档路径越界')
    }
    const markdown = readFileSync(absolutePath, 'utf8')
      .replace(/\.\.\/\.\.\/\.\.\/assets\//g, `file://${root.replace(/\/$/, '')}/assets/`)
    return { markdown, title: document.title, sourceUri: document.source_uri, versionId: version.id }
  }

  restore(documentId: string): void {
    const db = this.library.database()
    const document = new DocumentRepository(db).get(documentId)
    if (!document) throw new LibraryError('NOT_FOUND', '文档不存在')
    db.prepare('UPDATE documents SET deleted_at = NULL, updated_at = ? WHERE id = ?').run(new Date().toISOString(), documentId)
  }

  exportMarkdown(documentId: string, versionId?: string): { title: string; markdown: string } {
    const view = this.read(documentId, versionId)
    // Markdown 正文导出；附件保持本地引用，不复制附件。
    return { title: view.title, markdown: view.markdown }
  }

  favorite(documentId: string, favorite: boolean): void {
    new DocumentRepository(this.library.database()).setFavorite(documentId, favorite)
  }

  delete(documentId: string): void {
    new DocumentRepository(this.library.database()).softDelete(documentId)
  }

  addTag(documentId: string, name: string): void {
    new TagRepository(this.library.database()).addToDocument(documentId, name)
  }

  removeTag(documentId: string, tagId: string): void {
    new TagRepository(this.library.database()).removeFromDocument(documentId, tagId)
  }

  listTags(): { id: string; name: string }[] {
    if (!this.library.status().open) return []
    return new TagRepository(this.library.database()).list()
  }

  addCollection(name: string): { id: string; name: string } {
    return new CollectionRepository(this.library.database()).create(name)
  }

  listCollections(): { id: string; name: string }[] {
    if (!this.library.status().open) return []
    return new CollectionRepository(this.library.database()).list()
  }

  addToCollection(collectionId: string, documentId: string): void {
    new CollectionRepository(this.library.database()).addDocument(collectionId, documentId)
  }

  removeFromCollection(collectionId: string, documentId: string): void {
    new CollectionRepository(this.library.database()).removeDocument(collectionId, documentId)
  }
}
