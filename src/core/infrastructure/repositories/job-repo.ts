import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface JobRow {
  id: string
  kind: string
  state: string
  payload_json: string
  created_at: string
  updated_at: string
}

export class JobRepository {
  constructor(private readonly db: Database.Database) {}

  create(kind: string, payload: unknown): JobRow {
    const id = randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare(
        'INSERT INTO jobs (id, kind, state, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, kind, 'queued', JSON.stringify(payload), now, now)
    return this.get(id) as JobRow
  }

  get(id: string): JobRow | undefined {
    return this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) as JobRow | undefined
  }

  updateState(id: string, state: string): void {
    this.db.prepare('UPDATE jobs SET state = ?, updated_at = ? WHERE id = ?').run(
      state,
      new Date().toISOString(),
      id
    )
  }
}
