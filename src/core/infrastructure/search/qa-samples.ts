import { buildFtsQuery } from './fts'
import { tokenize } from './tokenizer'

export interface QaSample {
  id: number
  title: string
  body: string
  query: string
  expectHit: boolean
}

/** 20+ 手工问答样例：中英混合、代码标识符、错误码与路径原词。 */
export const qaSamples: QaSample[] = [
  { id: 1, title: 'Vue 路由守卫', body: 'VueRouter 的 beforeEach 可以拦截导航。', query: 'VueRouter', expectHit: true },
  { id: 2, title: 'React 副作用', body: 'useEffect 在组件渲染后执行副作用。', query: 'useEffect', expectHit: true },
  { id: 3, title: 'HTTP 响应头', body: 'HTTPResponse 包含状态码与响应头。', query: 'HTTPResponse', expectHit: true },
  { id: 4, title: 'MongoDB 重复键', body: '写入时出现 E11000 表示唯一索引冲突。', query: 'E11000', expectHit: true },
  { id: 5, title: '用户接口路径', body: '获取用户列表的接口是 /api/v1/users。', query: '/api/v1/users', expectHit: true },
  { id: 6, title: '数据库事务', body: '数据库事务保证原子性、一致性、隔离性与持久性。', query: '事务', expectHit: true },
  { id: 7, title: '向量检索', body: '向量检索通过余弦距离计算相似度。', query: '余弦距离', expectHit: true },
  { id: 8, title: '全文索引', body: 'SQLite 的 FTS5 提供全文索引能力。', query: 'FTS5', expectHit: true },
  { id: 9, title: '中文分词', body: '中文分词把连续文本切分成词语。', query: '中文分词', expectHit: true },
  { id: 10, title: '代码分块', body: '分块时优先保留完整代码块。', query: '代码块', expectHit: true },
  { id: 11, title: '离线阅读', body: '断网后仍然可以离线阅读已采集文档。', query: '离线阅读', expectHit: true },
  { id: 12, title: 'Playwright 浏览器', body: 'Playwright Chromium 用于渲染 JavaScript 页面。', query: 'Playwright', expectHit: true },
  { id: 13, title: '上下文检索', body: 'RAG 先从知识库检索相关上下文。', query: 'RAG', expectHit: true },
  { id: 14, title: '证据引用', body: '回答必须附带可定位的引用，不能编造来源。', query: '引用', expectHit: true },
  { id: 15, title: 'TypeScript 类型', body: 'TypeScript 提供静态类型检查。', query: 'TypeScript', expectHit: true },
  { id: 16, title: '并发控制', body: '每站并发为 1，HTTP 并发为 3。', query: '并发', expectHit: true },
  { id: 17, title: '内容去重', body: '内容去重使用规范化内容 hash。', query: '去重', expectHit: true },
  { id: 18, title: '缓存策略', body: '向量缓存键为 profile fingerprint 加 chunk hash。', query: 'fingerprint', expectHit: true },
  { id: 19, title: '错误重试', body: '429 与暂时性 5xx 按指数退避加抖动重试。', query: '指数退避', expectHit: true },
  { id: 20, title: '凭证加密', body: '凭证由系统加密存储，不能明文回退。', query: '凭证加密', expectHit: true },
  { id: 21, title: '负例：不存在的术语', body: '本段落只包含普通文字。', query: '量子引力波', expectHit: false },
  { id: 22, title: '负例：不存在的接口', body: '本段落只包含普通文字。', query: 'thisFunctionDoesNotExist', expectHit: false }
]

export interface QaEvalResult {
  total: number
  passed: number
  failed: number
  accuracy: number
  details: { id: number; query: string; expectHit: boolean; hit: boolean; ok: boolean }[]
}

/**
 * 在内存库中构建 chunk_fts 并把样例索引后，逐条查询验证命中。
 * 仅由 Electron PoC 调用（依赖 Electron ABI 编译的 better-sqlite3）。
 */
export function runQaEval(open: () => import('better-sqlite3').Database): QaEvalResult {
  const db = open()
  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS chunk_fts USING fts5(
        title_tokens, heading_tokens, body_tokens, tokenize = 'unicode61'
      );
    `)
    const ins = db.prepare(
      'INSERT INTO chunk_fts(rowid, title_tokens, heading_tokens, body_tokens) VALUES (?, ?, ?, ?)'
    )
    for (const s of qaSamples) {
      ins.run(s.id, tokenize(s.title).join(' '), '', tokenize(s.body).join(' '))
    }

    const search = db.prepare('SELECT rowid FROM chunk_fts WHERE chunk_fts MATCH ?')
    const details = qaSamples.map((s) => {
      const rows = search.all(buildFtsQuery(tokenize(s.query))) as { rowid: number }[]
      const hit = s.expectHit ? rows.some((r) => r.rowid === s.id) : rows.length > 0
      return { id: s.id, query: s.query, expectHit: s.expectHit, hit, ok: hit === s.expectHit }
    })
    const passed = details.filter((d) => d.ok).length
    return {
      total: qaSamples.length,
      passed,
      failed: qaSamples.length - passed,
      accuracy: passed / qaSamples.length,
      details
    }
  } finally {
    db.close()
  }
}
