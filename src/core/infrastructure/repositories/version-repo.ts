import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface VersionRow {
  id: string
  document_id: string
  content_hash: string
  original_path: string
  markdown_path: string
  parser_version: string
  fetched_at: string
  etag: string | null
  last_modified: string | null
}

export class VersionRepository {
  constructor(private readonly db: Database.Database) {}

  create(input: {
    id?: string
    documentId: string
    contentHash: string
    originalPath: string
    markdownPath: string
    parserVersion: string
    fetchedAt: string
    etag?: string
    lastModified?: string
  }): VersionRow {
    const id = input.id ?? randomUUID()
    this.db
      .prepare(
        `INSERT INTO document_versions (id, document_id, content_hash, original_path, markdown_path, parser_version, fetched_at, etag, last_modified)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.documentId,
        input.contentHash,
        input.originalPath,
        input.markdownPath,
        input.parserVersion,
        input.fetchedAt,
        input.etag ?? null,
        input.lastModified ?? null
      )
    return this.get(id) as VersionRow
  }

  get(id: string): VersionRow | undefined {
    return this.db.prepare('SELECT * FROM document_versions WHERE id = ?').get(id) as VersionRow | undefined
  }

  findByDocumentAndHash(documentId: string, contentHash: string): VersionRow | undefined {
    return this.db
      .prepare('SELECT * FROM document_versions WHERE document_id = ? AND content_hash = ?')
      .get(documentId, contentHash) as VersionRow | undefined
  }

  listByDocument(documentId: string): VersionRow[] {
    return this.db
      .prepare('SELECT * FROM document_versions WHERE document_id = ? ORDER BY fetched_at DESC')
      .all(documentId) as VersionRow[]
  }
}
