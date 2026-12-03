import type Database from 'better-sqlite3'
import type { Chunk } from '../documents/chunker'
import { tokenCount } from '../documents/chunker'
import { tokenize } from '../search/tokenizer'

export class ChunkRepository {
  constructor(private readonly db: Database.Database) {}

  insertForVersion(versionId: string, chunks: Chunk[], chunkerVersion: string): void {
    const insertChunk = this.db.prepare(
      `INSERT INTO chunks (version_id, ordinal, heading_path, content, content_hash, start_char, end_char, token_count, chunker_version)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    const insertFts = this.db.prepare(
      'INSERT INTO chunk_fts(rowid, title_tokens, heading_tokens, body_tokens) VALUES (?, ?, ?, ?)'
    )
    chunks.forEach((chunk, index) => {
      const info = insertChunk.run(
        versionId,
        index,
        chunk.headingPath,
        chunk.content,
        '',
        chunk.startChar,
        chunk.endChar,
        tokenCount(chunk.content),
        chunkerVersion
      )
      const id = Number(info.lastInsertRowid)
      insertFts.run(id, '', tokenize(chunk.headingPath).join(' '), tokenize(chunk.content).join(' '))
    })
  }

  /** 只索引当前版本：删除该文档旧版本的 FTS 行。 */
  removeFtsForOldVersions(documentId: string, currentVersionId: string): void {
    this.db
      .prepare(
        `DELETE FROM chunk_fts WHERE rowid IN (
           SELECT c.id FROM chunks c
           JOIN document_versions v ON v.id = c.version_id
           WHERE v.document_id = ? AND c.version_id != ?
         )`
      )
      .run(documentId, currentVersionId)
  }
}
