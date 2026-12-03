import type Database from 'better-sqlite3'
import { createEmbeddingProvider, type EmbeddingConfig } from '../infrastructure/ai/embedding'
import { buildFtsQuery } from '../infrastructure/search/fts'
import { rrfFuse } from '../infrastructure/search/rrf'
import { tokenize } from '../infrastructure/search/tokenizer'
import { getActiveProfile, knn, type EmbeddingProfileRow } from '../infrastructure/search/vector'
import { EmbeddingIndexService } from './embedding-index-service'

export interface SearchInput {
  query: string
  mode: 'keyword' | 'vector' | 'hybrid'
  limit?: number
  collectionId?: string
  tagId?: string
  embedding?: EmbeddingConfig
  vectorDistanceThreshold?: number
}

export interface SearchHit {
  chunkId: number
  documentId: string
  versionId: string
  title: string
  headingPath: string
  content: string
  snippet: string
  sourceUri: string
  score: number
}

export interface SearchResult {
  hits: SearchHit[]
  degraded: boolean
  mode: SearchInput['mode']
}

export class SearchService {
  private readonly embeddingIndex: EmbeddingIndexService

  constructor(private readonly dbProvider: () => Database.Database) {
    this.embeddingIndex = new EmbeddingIndexService(dbProvider)
  }

  async search(input: SearchInput): Promise<SearchResult> {
    const db = this.dbProvider()
    const limit = input.limit ?? 12
    const keywordIds = this.keywordHits(db, input)

    let vectorIds: number[] = []
    let degraded = false
    if (input.mode !== 'keyword') {
      if (input.embedding) {
        try {
          await this.embeddingIndex.ensureActive(input.embedding)
        } catch {
          degraded = true
        }
      }
      const active = getActiveProfile(db)
      if (active && !degraded) {
        try {
          vectorIds = await this.vectorHits(db, active, input)
        } catch {
          degraded = true
        }
      } else {
        degraded = true
      }
    }

    let mergedIds: number[]
    if (input.mode === 'hybrid') {
      mergedIds = rrfFuse(keywordIds, vectorIds).map((item) => item.id)
    } else if (input.mode === 'vector') {
      mergedIds = vectorIds
    } else {
      mergedIds = keywordIds
    }

    const hits = mergedIds
      .map((chunkId) => this.resolveHit(db, chunkId, input))
      .filter((hit): hit is SearchHit => hit !== null)
      .slice(0, limit)

    return { hits, degraded: input.mode !== 'keyword' && degraded, mode: input.mode }
  }

  indexStatus(): { activeProfileId: string | null; profiles: EmbeddingProfileRow[] } {
    return this.embeddingIndex.indexStatus()
  }

  private keywordHits(db: Database.Database, input: SearchInput): number[] {
    const query = buildFtsQuery(tokenize(input.query))
    const filterSql = this.filterSql(input)
    const rows = db
      .prepare(
        `SELECT c.id AS chunkId
         FROM chunk_fts f
         JOIN chunks c ON c.id = f.rowid
         JOIN document_versions v ON v.id = c.version_id
         JOIN documents d ON d.id = v.document_id
         WHERE chunk_fts MATCH ? AND v.id = d.current_version_id AND d.deleted_at IS NULL ${filterSql}
         ORDER BY bm25(chunk_fts) LIMIT 40`
      )
      .all(query, ...this.filterParams(input)) as { chunkId: number }[]
    return rows.map((row) => row.chunkId)
  }

  private async vectorHits(
    db: Database.Database,
    profile: EmbeddingProfileRow,
    input: SearchInput
  ): Promise<number[]> {
    const stored = JSON.parse(profile.config_json) as EmbeddingConfig
    const provider = createEmbeddingProvider({ ...stored, apiKey: input.embedding?.apiKey ?? stored.apiKey })
    const vector = (await provider.embed([input.query], new AbortController().signal))[0]
    const rows = knn(db, profile.vector_table, vector, 200)
    const threshold = input.vectorDistanceThreshold ?? 0.7
    const nearby = rows.filter((row) => row.distance <= threshold)
    const filterSql = this.filterSql(input)
    const filterParams = this.filterParams(input)
    const allowed = new Set<number>()
    const stmt = db.prepare(
      `SELECT c.id AS chunkId
       FROM chunks c
       JOIN document_versions v ON v.id = c.version_id
       JOIN documents d ON d.id = v.document_id
       WHERE c.id = ? AND v.id = d.current_version_id AND d.deleted_at IS NULL ${filterSql}`
    )
    for (const row of nearby) {
      const match = stmt.get(row.chunkId, ...filterParams)
      if (match) allowed.add(row.chunkId)
    }
    return nearby.map((row) => row.chunkId).filter((id) => allowed.has(id))
  }

  private resolveHit(db: Database.Database, chunkId: number, input: SearchInput): SearchHit | null {
    const filterSql = this.filterSql(input)
    const row = db
      .prepare(
        `SELECT c.id AS chunkId, c.heading_path AS headingPath, c.content AS content,
                d.id AS documentId, v.id AS versionId, d.title AS title, d.source_uri AS sourceUri
         FROM chunks c
         JOIN document_versions v ON v.id = c.version_id
         JOIN documents d ON d.id = v.document_id
         WHERE c.id = ? AND v.id = d.current_version_id AND d.deleted_at IS NULL ${filterSql}`
      )
      .get(chunkId, ...this.filterParams(input)) as SearchHit & { content: string } | undefined
    if (!row) return null
    return {
      chunkId: row.chunkId,
      documentId: row.documentId,
      versionId: row.versionId,
      title: row.title,
      headingPath: row.headingPath,
      content: row.content,
      snippet: row.content.slice(0, 300),
      sourceUri: row.sourceUri,
      score: 0
    }
  }

  private filterSql(input: SearchInput): string {
    const conditions: string[] = []
    if (input.collectionId) {
      conditions.push('d.id IN (SELECT document_id FROM collection_documents WHERE collection_id = ?)')
    }
    if (input.tagId) {
      conditions.push('d.id IN (SELECT document_id FROM document_tags WHERE tag_id = ?)')
    }
    return conditions.length ? `AND ${conditions.join(' AND ')}` : ''
  }

  private filterParams(input: SearchInput): string[] {
    const params: string[] = []
    if (input.collectionId) params.push(input.collectionId)
    if (input.tagId) params.push(input.tagId)
    return params
  }
}
