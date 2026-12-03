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
}
