import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface DocumentRow {
  id: string
  source_kind: 'url' | 'file'
  source_uri: string
  canonical_uri: string | null
  dedupe_key: string
  title: string
  current_version_id: string | null
  favorite: number
  deleted_at: string | null
  created_at: string
  updated_at: string
}

export class DocumentRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: {
    id?: string
    sourceKind: 'url' | 'file'
    sourceUri: string
    canonicalUri?: string
    dedupeKey: string
    title: string
  }): DocumentRow {
    const id = input.id ?? randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare(
        `INSERT INTO documents (id, source_kind, source_uri, canonical_uri, dedupe_key, title, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(id, input.sourceKind, input.sourceUri, input.canonicalUri ?? null, input.dedupeKey, input.title, now, now)
    return this.get(id) as DocumentRow
  }

  get(id: string): DocumentRow | undefined {
    return this.db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as DocumentRow | undefined
  }

  findByDedupeKey(key: string): DocumentRow | undefined {
    return this.db.prepare('SELECT * FROM documents WHERE dedupe_key = ?').get(key) as DocumentRow | undefined
  }

  list(options: {
    deletedOnly?: boolean
    query?: string
    favoriteOnly?: boolean
    tagId?: string
    collectionId?: string
    limit?: number
    offset?: number
  } = {}): DocumentRow[] {
    const where: string[] = [options.deletedOnly ? 'd.deleted_at IS NOT NULL' : 'd.deleted_at IS NULL']
    const params: unknown[] = []
    if (options.query) {
      where.push('d.title LIKE ?')
      params.push(`%${options.query}%`)
    }
    if (options.favoriteOnly) where.push('d.favorite = 1')
    if (options.tagId) {
      where.push('d.id IN (SELECT document_id FROM document_tags WHERE tag_id = ?)')
      params.push(options.tagId)
    }
    if (options.collectionId) {
      where.push('d.id IN (SELECT document_id FROM collection_documents WHERE collection_id = ?)')
      params.push(options.collectionId)
    }
    const limit = options.limit ?? 200
    const offset = options.offset ?? 0
    return this.db
      .prepare(
        `SELECT d.* FROM documents d WHERE ${where.join(' AND ')} ORDER BY d.updated_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as DocumentRow[]
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS c FROM documents WHERE deleted_at IS NULL').get() as { c: number }).c
  }

  setCurrentVersion(id: string, versionId: string): void {
    this.db
      .prepare('UPDATE documents SET current_version_id = ?, updated_at = ? WHERE id = ?')
      .run(versionId, new Date().toISOString(), id)
  }

  setFavorite(id: string, favorite: boolean): void {
    this.db
      .prepare('UPDATE documents SET favorite = ?, updated_at = ? WHERE id = ?')
      .run(favorite ? 1 : 0, new Date().toISOString(), id)
  }

  softDelete(id: string): void {
    this.db.prepare('UPDATE documents SET deleted_at = ?, updated_at = ? WHERE id = ?').run(
      new Date().toISOString(),
      new Date().toISOString(),
      id
    )
  }
}
