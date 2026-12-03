import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrations } from './migrations/001_init'
import { openDatabase } from './db'
import { buildFtsQuery } from '../search/fts'
import { tokenize } from '../search/tokenizer'

export interface DbSelfTestReport {
  pragmas: { journalMode: string; foreignKeys: number }
  migrationsApplied: number
  fts: { insertCount: number; query: string; hits: number; titles: string[] }
  vec: { loaded: boolean; dims: number; inserted: number; knn: { id: number; distance: number }[] }
  restart: { ftsHits: number; vecRows: number }
}

const SAMPLE_DOCS = [
  { id: 1, title: 'Vue 路由', body: 'VueRouter 的 beforeEach 拦截导航。' },
  { id: 2, title: 'React 副作用', body: 'useEffect 在渲染后执行。' },
  { id: 3, title: '数据库事务', body: '数据库事务保证一致性。' },
  { id: 4, title: '中文分词检索', body: '中文分词配合全文检索定位段落。' },
  { id: 5, title: '错误码', body: 'MongoDB 唯一索引冲突返回 E11000。' }
]

function float32Blob(values: number[]): Buffer {
  return Buffer.from(new Float32Array(values).buffer)
}

/** 在临时库上执行迁移 + FTS5 + sqlite-vec 写入/检索/重启验证，随后清理临时目录。 */
export function runDatabaseSelfTest(): DbSelfTestReport {
  const dir = mkdtempSync(join(tmpdir(), 'devknowledge-db-poc-'))
  const dbPath = join(dir, 'poc.sqlite')

  let db = openDatabase(dbPath)
  try {
    const pragmas = {
      journalMode: String(db.pragma('journal_mode', { simple: true })),
      foreignKeys: Number(db.pragma('foreign_keys', { simple: true }))
    }

    for (const m of migrations) db.exec(m.sql)

    const insFts = db.prepare(
      'INSERT INTO chunk_fts(rowid, title_tokens, heading_tokens, body_tokens) VALUES (?, ?, ?, ?)'
    )
    for (const d of SAMPLE_DOCS) {
      insFts.run(d.id, tokenize(d.title).join(' '), '', tokenize(d.body).join(' '))
    }

    const query = '中文 检索'
    const q = buildFtsQuery(tokenize(query))
    const hitRows = db
      .prepare('SELECT rowid, title_tokens FROM chunk_fts WHERE chunk_fts MATCH ?')
      .all(q) as { rowid: number; title_tokens: string }[]

    db.exec(
      'CREATE VIRTUAL TABLE IF NOT EXISTS vec_self_test USING vec0(' +
        'chunk_id INTEGER PRIMARY KEY, embedding FLOAT[8] distance_metric=cosine)'
    )
    const insVec = db.prepare('INSERT INTO vec_self_test(chunk_id, embedding) VALUES (?, ?)')
    const vectors = [
      [1, [1, 0, 0, 0, 0, 0, 0, 0]],
      [2, [0, 1, 0, 0, 0, 0, 0, 0]],
      [3, [0, 0, 1, 0, 0, 0, 0, 0]]
    ] as const
    for (const [id, v] of vectors) insVec.run(BigInt(id), float32Blob([...v]))

    const knn = db
      .prepare(
        'SELECT chunk_id AS id, distance FROM vec_self_test WHERE embedding MATCH ? ORDER BY distance LIMIT 2'
      )
      .all(float32Blob([1, 0, 0, 0, 0, 0, 0, 0])) as { id: number; distance: number }[]

    db.close()
    db = openDatabase(dbPath)
    const ftsHits = db
      .prepare('SELECT COUNT(*) AS c FROM chunk_fts WHERE chunk_fts MATCH ?')
      .get(q) as { c: number }
    const vecRows = db.prepare('SELECT COUNT(*) AS c FROM vec_self_test').get() as { c: number }
    db.close()

    return {
      pragmas,
      migrationsApplied: migrations.length,
      fts: {
        insertCount: SAMPLE_DOCS.length,
        query,
        hits: hitRows.length,
        titles: hitRows.map((r) => r.title_tokens)
      },
      vec: { loaded: true, dims: 8, inserted: vectors.length, knn },
      restart: { ftsHits: ftsHits.c, vecRows: vecRows.c }
    }
  } finally {
    try {
      db.close()
    } catch {
      // 已关闭则忽略
    }
    rmSync(dir, { recursive: true, force: true })
  }
}
