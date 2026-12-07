import type Database from 'better-sqlite3'
import { createEmbeddingProvider, type EmbeddingConfig, type EmbeddingProvider } from '../infrastructure/ai/embedding'
import {
  countEmbeddings,
  createProfile,
  createVectorTable,
  embeddingFingerprint,
  findProfileByFingerprint,
  getActiveProfile,
  getProfile,
  setActiveProfile,
  setProfileState,
  upsertEmbedding,
  type EmbeddingProfileRow
} from '../infrastructure/search/vector'

const BATCH_SIZE = 16
const CHUNKER_VERSION = 'v1'

export class EmbeddingIndexService {
  constructor(private readonly dbProvider: () => Database.Database) {}

  private get db(): Database.Database {
    return this.dbProvider()
  }

  /** 确保配置对应的 profile 已就绪并设为 active；模型切换会新建独立向量表，不影响旧索引。 */
  async ensureActive(
    config: EmbeddingConfig,
    signal?: AbortSignal
  ): Promise<{ profileId: string; state: string; built: boolean }> {
    const db = this.db
    const provider = createEmbeddingProvider(config)
    const probe = await provider.embed(['probe'], signal ?? new AbortController().signal)
    const dimensions = config.dimensions ?? probe[0].length
    const metric = 'cosine'
    const fingerprint = embeddingFingerprint(config, dimensions, metric, CHUNKER_VERSION)

    const existing = findProfileByFingerprint(db, fingerprint)


    const profile = existing ?? createProfile(db, {
      provider: config.kind,
      model: config.model,
      fingerprint,
      dimensions,
      metric,
      config
    })
    createVectorTable(db, profile.vector_table, dimensions, metric)

    try {
      await this.build(profile, provider, signal)
      setProfileState(db, profile.id, 'ready')
      setActiveProfile(db, profile.id)
      return { profileId: profile.id, state: 'ready', built: true }
    } catch (err) {
      if (profile.state !== 'ready') setProfileState(db, profile.id, 'failed')
      throw err
    }
  }

  indexStatus(): { activeProfileId: string | null; profiles: EmbeddingProfileRow[] } {
    const db = this.db
    const active = getActiveProfile(db)
    const profiles = db.prepare('SELECT * FROM embedding_profiles ORDER BY created_at DESC').all() as EmbeddingProfileRow[]
    return { activeProfileId: active?.id ?? null, profiles }
  }

  private async build(profile: EmbeddingProfileRow, provider: EmbeddingProvider, signal?: AbortSignal): Promise<void> {
    const db = this.db
    const chunks = db
      .prepare(
        `SELECT c.id AS chunkId, c.content AS text
         FROM chunks c
         JOIN document_versions v ON v.id = c.version_id
         JOIN documents d ON d.id = v.document_id
         WHERE v.id = d.current_version_id AND d.deleted_at IS NULL`
      )
      .all() as { chunkId: number; text: string }[]

    const currentIds = new Set(chunks.map((chunk) => chunk.chunkId))
    const existingIds = new Set((db.prepare(`SELECT chunk_id AS id FROM ${profile.vector_table}`).all() as { id: number }[]).map((row) => row.id))
    const pending = chunks.filter((chunk) => !existingIds.has(chunk.chunkId))
    const staged: { id: number; vector: number[] }[] = []
    for (let offset = 0; offset < pending.length; offset += BATCH_SIZE) {
      if (signal?.aborted) throw new Error('索引构建已取消')
      const batch = pending.slice(offset, offset + BATCH_SIZE)
      const vectors = await provider.embed(batch.map((chunk) => chunk.text), signal ?? new AbortController().signal)
      if (vectors.length !== batch.length || vectors.some((v) => v.length !== profile.dimensions || v.some((n) => !Number.isFinite(n)))) {
        throw new Error('向量响应数量、维度或数值不正确')
      }
      batch.forEach((chunk, i) => staged.push({ id: chunk.chunkId, vector: vectors[i] }))
    }
    if (signal?.aborted) throw new Error('索引构建已取消')
    const latest = db.prepare(`SELECT c.id FROM chunks c JOIN document_versions v ON v.id = c.version_id JOIN documents d ON d.id = v.document_id WHERE v.id = d.current_version_id AND d.deleted_at IS NULL`).all() as { id: number }[]
    if (latest.length !== currentIds.size || latest.some((row) => !currentIds.has(row.id))) {
      throw new Error('文档在构建期间发生变化，请重试更新索引')
    }
    db.transaction(() => {
      for (const id of existingIds) {
        if (!currentIds.has(id)) {
          db.prepare(`DELETE FROM ${profile.vector_table} WHERE chunk_id = ?`).run(BigInt(id))
          db.prepare('DELETE FROM chunk_embeddings WHERE profile_id = ? AND chunk_id = ?').run(profile.id, id)
        }
      }
      for (const row of staged) {
        upsertEmbedding(db, profile.vector_table, row.id, row.vector)
        db.prepare("INSERT OR REPLACE INTO chunk_embeddings(profile_id, chunk_id, state) VALUES (?, ?, 'ready')").run(profile.id, row.id)
      }
      if (countEmbeddings(db, profile.vector_table) !== chunks.length) throw new Error('向量索引数量不一致')
    })()

  }
}
