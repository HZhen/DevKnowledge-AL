import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface CollectionRow {
  id: string
  name: string
}

export class CollectionRepository {
  constructor(private readonly db: Database.Database) {}

  list(): CollectionRow[] {
    return this.db.prepare('SELECT id, name FROM collections ORDER BY name').all() as CollectionRow[]
  }

  create(name: string): CollectionRow {
    const id = randomUUID()
    this.db.prepare('INSERT INTO collections (id, name) VALUES (?, ?)').run(id, name)
    return { id, name }
  }

  listForDocument(documentId: string): CollectionRow[] {
    return this.db
      .prepare(
        'SELECT c.id, c.name FROM collections c JOIN collection_documents cd ON cd.collection_id = c.id WHERE cd.document_id = ? ORDER BY c.name'
      )
      .all(documentId) as CollectionRow[]
  }

  addDocument(collectionId: string, documentId: string): void {
    this.db
      .prepare('INSERT OR IGNORE INTO collection_documents (collection_id, document_id) VALUES (?, ?)')
      .run(collectionId, documentId)
  }

  removeDocument(collectionId: string, documentId: string): void {
    this.db
      .prepare('DELETE FROM collection_documents WHERE collection_id = ? AND document_id = ?')
      .run(collectionId, documentId)
  }
}
