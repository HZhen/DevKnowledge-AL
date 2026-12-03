import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface TagRow {
  id: string
  name: string
}

export class TagRepository {
  constructor(private readonly db: Database.Database) {}

  list(): TagRow[] {
    return this.db.prepare('SELECT id, name FROM tags ORDER BY name').all() as TagRow[]
  }

  create(name: string): TagRow {
    const normalized = name.trim()
    const existing = this.db.prepare('SELECT id, name FROM tags WHERE name = ?').get(normalized) as TagRow | undefined
    if (existing) return existing
    const id = randomUUID()
    this.db.prepare('INSERT INTO tags (id, name) VALUES (?, ?)').run(id, normalized)
    return { id, name: normalized }
  }

  listForDocument(documentId: string): TagRow[] {
    return this.db
      .prepare(
        'SELECT t.id, t.name FROM tags t JOIN document_tags dt ON dt.tag_id = t.id WHERE dt.document_id = ? ORDER BY t.name'
      )
      .all(documentId) as TagRow[]
  }

  addToDocument(documentId: string, tagName: string): void {
    const tag = this.create(tagName)
    this.db
      .prepare('INSERT OR IGNORE INTO document_tags (document_id, tag_id) VALUES (?, ?)')
      .run(documentId, tag.id)
  }

  removeFromDocument(documentId: string, tagId: string): void {
    this.db.prepare('DELETE FROM document_tags WHERE document_id = ? AND tag_id = ?').run(documentId, tagId)
  }
}
