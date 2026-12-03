import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { EmbeddingConfig } from '../ai/embedding'
import { sha256 } from '../documents/hash'

export interface EmbeddingProfileRow {
  id: string
  provider: string
  model: string
  fingerprint: string
  dimensions: number
  metric: string
  config_json: string
  state: string
  vector_table: string
  created_at: string
}

export function embeddingFingerprint(
  config: EmbeddingConfig,
  dimensions: number,
  metric: string,
  chunkerVersion: string
): string {
  return sha256(
    JSON.stringify({
      kind: config.kind,
      baseUrl: config.baseUrl,
      model: config.model,
      dimensions,
      metric,
      chunkerVersion,
      normalization: 'unit-l2'
    })
  )
}

export function float32Blob(values: number[]): Buffer {
  return Buffer.from(new Float32Array(values).buffer)
}

function tableName(profileId: string): string {
  return `vec_${profileId.replace(/-/g, '')}`
}

export function createVectorTable(db: Database.Database, table: string, dimensions: number, metric: string): void {
  db.exec(
    `CREATE VIRTUAL TABLE IF NOT EXISTS ${table} USING vec0(chunk_id INTEGER PRIMARY KEY, embedding FLOAT[${dimensions}] distance_metric=${metric})`
  )
}

export function findProfileByFingerprint(db: Database.Database, fingerprint: string): EmbeddingProfileRow | undefined {
  return db.prepare('SELECT * FROM embedding_profiles WHERE fingerprint = ?').get(fingerprint) as
    | EmbeddingProfileRow
    | undefined
}

export function getProfile(db: Database.Database, id: string): EmbeddingProfileRow | undefined {
  return db.prepare('SELECT * FROM embedding_profiles WHERE id = ?').get(id) as EmbeddingProfileRow | undefined
}

export function createProfile(
  db: Database.Database,
  input: {
    provider: string
    model: string
    fingerprint: string
    dimensions: number
    metric: string
    config: EmbeddingConfig
  }
): EmbeddingProfileRow {
  const id = randomUUID()
  db.prepare(
    `INSERT INTO embedding_profiles (id, provider, model, fingerprint, dimensions, metric, config_json, state, vector_table, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'building', ?, ?)`
  ).run(
    id,
    input.provider,
    input.model,
    input.fingerprint,
    input.dimensions,
    input.metric,
    JSON.stringify({ ...input.config, apiKey: undefined }),
    tableName(id),
    new Date().toISOString()
  )
  return getProfile(db, id) as EmbeddingProfileRow
}

export function setProfileState(db: Database.Database, id: string, state: string): void {
  db.prepare('UPDATE embedding_profiles SET state = ? WHERE id = ?').run(state, id)
}

export function upsertEmbedding(db: Database.Database, table: string, chunkId: number, vector: number[]): void {
  db.prepare(`INSERT OR REPLACE INTO ${table}(chunk_id, embedding) VALUES (?, ?)`).run(
    BigInt(chunkId),
    float32Blob(vector)
  )
}

export function knn(
  db: Database.Database,
  table: string,
  vector: number[],
  limit: number
): { chunkId: number; distance: number }[] {
  const rows = db
    .prepare(`SELECT chunk_id AS chunkId, distance FROM ${table} WHERE embedding MATCH ? ORDER BY distance LIMIT ?`)
    .all(float32Blob(vector), limit) as { chunkId: number; distance: number }[]
  return rows
}

export function countEmbeddings(db: Database.Database, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c
}

export function getActiveProfile(db: Database.Database): EmbeddingProfileRow | null {
  const row = db.prepare("SELECT value FROM library_meta WHERE key = 'active_embedding_profile'").get() as
    | { value: string }
    | undefined
  if (!row) return null
  return getProfile(db, row.value) ?? null
}

export function setActiveProfile(db: Database.Database, profileId: string): void {
  db.prepare(
    "INSERT INTO library_meta (key, value) VALUES ('active_embedding_profile', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  ).run(profileId)
}
