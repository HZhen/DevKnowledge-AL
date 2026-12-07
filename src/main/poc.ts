import { probeBrowser } from '../core/infrastructure/collectors/browser'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DocumentService } from '../core/application/document-service'
import { ChatService } from '../core/application/chat-service'
import { BackupService } from '../core/application/backup-service'
import { EmbeddingIndexService } from '../core/application/embedding-index-service'
import { ImportService } from '../core/application/import-service'
import { SearchService } from '../core/application/search-service'
import { openDatabase } from '../core/infrastructure/database/db'
import { migrations } from '../core/infrastructure/database/migrations/001_init'
import { MigrationRunner } from '../core/infrastructure/database/migrations/runner'
import { runDatabaseSelfTest } from '../core/infrastructure/database/self-test'
import { LibraryService } from '../core/infrastructure/library/service'
import { McpSocketServer } from '../core/infrastructure/mcp/socket-server'
import { qaSamples, runQaEval } from '../core/infrastructure/search/qa-samples'
import { tokenize } from '../core/infrastructure/search/tokenizer'

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
)

function buildPdf(objects: string[]): Buffer {
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'))
    body += obj + '\n'
  }
  const xrefStart = Buffer.byteLength(body, 'utf8')
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  return Buffer.from(body, 'utf8')
}

function emptyPagePdf(): Buffer {
  return buildPdf([
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >> endobj',
    '4 0 obj << /Length 0 >> stream\n\nendstream endobj'
  ])
}

function textPdf(): Buffer {
  const stream = 'BT /F1 24 Tf 72 720 Td (Hello PDF 123) Tj ET'
  return buildPdf([
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >> stream\n${stream}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj'
  ])
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function runDbPoc(): unknown {
  const report = runDatabaseSelfTest()
  const ok =
    report.migrationsApplied > 0 &&
    report.fts.hits > 0 &&
    report.vec.knn.length > 0 &&
    report.restart.ftsHits > 0 &&
    report.restart.vecRows > 0
  return { module: 'db', ok, report }
}

function runTokenizerPoc(): unknown {
  const texts = ['中文分词与全文检索', 'VueRouter beforeEach', 'useEffect', 'E11000 唯一索引冲突', '/api/v1/users']
  const tokenized = texts.map((text) => ({ text, tokens: tokenize(text) }))
  const qa = runQaEval(() => openDatabase(':memory:'))
  return { module: 'tokenizer', ok: qa.passed === qa.total, tokenized, qa, sampleCount: qaSamples.length }
}

async function runBrowserPoc(): Promise<unknown> {
  const result = await probeBrowser()
  return { module: 'browser', ok: result.ok, result }
}

async function runM1Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m1-'))
  const results = {
    create: {} as { ok: boolean; formatVersion: number; schemaVersion: number },
    restart: {} as { value: string | null; schemaVersion: number },
    lock: {} as { code: string },
    staleRecovery: {} as { ok: boolean },
    readonly: {} as { rejected: boolean; code: string },
    migrationRestore: {} as { failed: boolean; schemaVersionAfterRestore: number; message: string }
  }
  try {
    const service = new LibraryService()

    // 1. 创建
    const libDir = join(base, 'lib')
    const created = await service.create(libDir, { title: 'M1 PoC' })
    results.create = {
      ok: Boolean(created.meta.libraryId),
      formatVersion: created.meta.formatVersion,
      schemaVersion: created.schemaVersion
    }

    // 2. 持久化 + 重启
    service.metaRepository().set('m1.key', 'm1.value')
    service.close()
    await service.open(libDir)
    results.restart = {
      value: service.metaRepository().get('m1.key'),
      schemaVersion: service.info().schemaVersion
    }

    // 3. 双实例锁
    const second = new LibraryService()
    let lockCode = ''
    try {
      await second.open(libDir)
    } catch (err) {
      lockCode = (err as { code?: string }).code ?? ''
    }
    results.lock = { code: lockCode }
    second.close()

    // 4. 崩溃遗留锁回收
    service.close()
    writeFileSync(
      join(libDir, '.devknowledge.lock'),
      JSON.stringify({ pid: 999999, token: 'stale', createdAt: '2000-01-01T00:00:00.000Z' })
    )
    await service.open(libDir)
    results.staleRecovery = { ok: service.isOpen }
    service.close()

    // 5. 只读目录
    const roDir = join(base, 'ro')
    await service.create(roDir)
    service.close()
    chmodSync(roDir, 0o555)
    let readonlyCode = ''
    try {
      await service.open(roDir)
    } catch (err) {
      readonlyCode = (err as { code?: string }).code ?? ''
    }
    chmodSync(roDir, 0o755)
    results.readonly = { rejected: readonlyCode === 'PERMISSION_DENIED', code: readonlyCode }

    // 6. 迁移失败快照恢复
    const mgDir = join(base, 'mg')
    await service.create(mgDir)
    service.close()
    const db = openDatabase(join(mgDir, 'knowledge.sqlite'))
    const badMigration = {
      version: 999,
      name: 'bad',
      sql: 'CREATE TABLE partially_created (id INTEGER); THIS IS NOT VALID SQL'
    }
    const runner = new MigrationRunner(db, [...migrations, badMigration])
    let migError = ''
    try {
      await runner.apply(join(mgDir, 'backups'))
    } catch (err) {
      migError = err instanceof Error ? err.message : String(err)
    }
    try {
      db.close()
    } catch {
      // 失败时 runner 已关闭
    }
    await service.open(mgDir)
    results.migrationRestore = {
      failed: migError.length > 0,
      schemaVersionAfterRestore: service.info().schemaVersion,
      message: migError.slice(0, 160)
    }
    service.close()

    const allOk =
      results.create.ok === true &&
      results.restart.value === 'm1.value' &&
      results.lock.code === 'LIBRARY_LOCKED' &&
      results.staleRecovery.ok === true &&
      results.readonly.rejected === true &&
      results.migrationRestore.failed === true &&
      results.migrationRestore.schemaVersionAfterRestore === 1

    return { module: 'm1', ok: allOk, results }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

async function runM2Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m2-'))
  const results = {
    authored: {} as Record<string, boolean>,
    markdown: {} as { duplicateSecond: boolean; versionCount: number; codePreserved: boolean },
    txt: {} as { imported: boolean },
    http: {} as { jobState: string; codePreserved: boolean; assetLocal: boolean; sample: string },
    offline: {} as { ok: boolean },
    pdfNoText: {} as { rejected: boolean },
    pdfText: {} as { ok: boolean; hasText: boolean },
    retry: {} as { jobState: string; attempts: number },
    cancel: {} as { jobState: string }
  }
  let server: Server | null = null

  const waitForJob = async (importer: ImportService, jobId: string, timeoutMs = 20000): Promise<{ state: string }> => {
    const start = Date.now()
    while (Date.now() - start < timeoutMs) {
      const { jobs } = importer.listJobs()
      const job = (jobs as { id: string; state: string }[]).find((j) => j.id === jobId)
      if (job && ['succeeded', 'partial', 'failed', 'cancelled'].includes(job.state)) return job
      await sleep(100)
    }
    throw new Error('job 等待超时')
  }

  try {
    const library = new LibraryService()
    await library.create(join(base, 'lib'))
    const importer = new ImportService(library, { allowPrivate: true })
    const docs = new DocumentService(library)
    const fixtures = join(process.cwd(), 'tests', 'fixtures')

    const mdPath = join(fixtures, 'sample.md')
    const first = await importer.importFiles([mdPath])
    const second = await importer.importFiles([mdPath])
    const mdDoc = docs.list().find((d) => d.sourceUri === mdPath)
    results.markdown = {
      duplicateSecond: second[0].duplicate,
      versionCount: mdDoc?.versions.length ?? 0,
      codePreserved: mdDoc ? docs.read(mdDoc.id).markdown.includes('```js') : false
    }

    const authoredText = '# 手写笔记\n\nMarkdownAuthorProbe 本地正文\n\n```js\nconst count = 1\n```'
    const authored = importer.createMarkdown({ title: '手写标题', markdown: authoredText })
    const authoredRead = docs.read(authored.documentId)
    const authoredVersion = docs.list().find((d) => d.id === authored.documentId)
    let emptyRejected = false
    try { importer.createMarkdown({ title: '空正文', markdown: '  ' }) } catch { emptyRejected = true }
    const authoredSearch = await new SearchService(() => library.database()).search({ query: 'MarkdownAuthorProbe', mode: 'keyword' })
    results.authored = {
      contentPreserved: authoredRead.markdown === authoredText,
      titlePreserved: authoredRead.title === '手写标题',
      savedAsMarkdown: authoredVersion?.sourceKind === 'file',
      searchable: authoredSearch.hits.some((hit) => hit.documentId === authored.documentId),
      emptyRejected
    }

    const revised = importer.createMarkdown({ documentId: authored.documentId, title: '修改后的标题', markdown: authoredText + '\n新版正文' })
    const revisedRead = docs.read(authored.documentId)
    results.authored.editSaved = revisedRead.markdown.endsWith('新版正文') && revisedRead.title === '修改后的标题'
    results.authored.historyPreserved = docs.read(authored.documentId, authored.versionId).markdown === authoredText
    results.authored.twoVersions = docs.list().find((d) => d.id === authored.documentId)?.versions.length === 2
    importer.createMarkdown({ documentId: authored.documentId, title: '回到原文', markdown: authoredText })
    results.authored.restoreBody = docs.read(authored.documentId).versionId === authored.versionId
    results.authored.versionChanged = revised.versionId !== authored.versionId
    docs.favorite(authored.documentId, true)
    docs.addTag(authored.documentId, '恢复测试')
    docs.delete(authored.documentId)
    results.authored.inTrash = docs.list({ deletedOnly: true }).some((d) => d.id === authored.documentId) && !docs.list().some((d) => d.id === authored.documentId)
    docs.restore(authored.documentId)
    const restored = docs.list().find((d) => d.id === authored.documentId)
    results.authored.restored = !!restored?.favorite && restored.tags.some((t) => t.name === '恢复测试') && restored.versions.length === 2
    results.authored.exported = docs.exportMarkdown(authored.documentId).markdown === authoredText
    results.authored.exportHistory = docs.exportMarkdown(authored.documentId, revised.versionId).markdown.endsWith('新版正文')

    const txtPath = join(fixtures, 'sample.txt')
    await importer.importFiles([txtPath])
    results.txt = { imported: docs.list().some((d) => d.sourceUri === txtPath) }

    const htmlFixture = readFileSync(join(fixtures, 'sample.html'), 'utf8')
    server = createServer((req, res) => {
      if (req.url === '/sample.html') {
        res.writeHead(200, { 'content-type': 'text/html' })
        res.end(htmlFixture)
      } else if (req.url === '/img.png') {
        res.writeHead(200, { 'content-type': 'image/png' })
        res.end(PNG_1X1)
      } else if (req.url === '/500') {
        res.writeHead(500, { 'content-type': 'text/plain' })
        res.end('error')
      } else if (req.url === '/slow') {
        setTimeout(() => {
          res.writeHead(200, { 'content-type': 'text/html' })
          res.end('<html><body>slow</body></html>')
        }, 3000)
      } else {
        res.writeHead(404)
        res.end('not found')
      }
    })
    await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
    const port = (server.address() as { port: number }).port

    const jobId = await importer.importUrls([`http://127.0.0.1:${port}/sample.html`])
    const job = await waitForJob(importer, jobId)
    const urlDoc = docs.list().find((d) => d.sourceKind === 'url')
    const read = urlDoc ? docs.read(urlDoc.id) : { markdown: '' }
    const rawMd = urlDoc
      ? readFileSync(
          join(base, 'lib', 'content', urlDoc.id, urlDoc.currentVersionId ?? '', 'normalized.md'),
          'utf8'
        )
      : ''
    results.http = {
      jobState: job.state,
      codePreserved: rawMd.includes('```js') && rawMd.includes('const answer'),
      assetLocal: rawMd.includes('../../../assets/'),
      sample: rawMd.slice(0, 400)
    }

    library.close()
    await library.open(join(base, 'lib'))
    const docs2 = new DocumentService(library)
    const read2 = urlDoc ? docs2.read(urlDoc.id) : { markdown: '' }
    results.offline = { ok: read2.markdown.length > 0 && read2.markdown.includes('```js') }

    writeFileSync(join(base, 'empty.pdf'), emptyPagePdf())
    let needsOcr = false
    try {
      await importer.importFiles([join(base, 'empty.pdf')])
    } catch (err) {
      needsOcr = (err as { code?: string }).code === 'NEEDS_OCR'
    }
    results.pdfNoText = { rejected: needsOcr }

    writeFileSync(join(base, 'text.pdf'), textPdf())
    await importer.importFiles([join(base, 'text.pdf')])
    const pdfDoc = docs.list().find((d) => d.sourceUri === join(base, 'text.pdf'))
    results.pdfText = {
      ok: Boolean(pdfDoc),
      hasText: pdfDoc ? docs.read(pdfDoc.id).markdown.includes('Hello PDF 123') : false
    }

    const retryJobId = await importer.importUrls([`http://127.0.0.1:${port}/500`])
    const retryJob = await waitForJob(importer, retryJobId)
    const retryItem = (importer.listJobs().items as { job_id: string; attempts: number }[]).find(
      (i) => i.job_id === retryJobId
    )
    results.retry = { jobState: retryJob.state, attempts: retryItem?.attempts ?? 0 }

    const cancelJobId = await importer.importUrls([`http://127.0.0.1:${port}/slow`])
    await sleep(150)
    importer.cancelJob(cancelJobId)
    const cancelJob = await waitForJob(importer, cancelJobId)
    results.cancel = { jobState: cancelJob.state }

    const allOk =
      Object.values(results.authored).every((value) => value === true) &&
      results.markdown.duplicateSecond === true &&
      results.markdown.versionCount === 1 &&
      results.markdown.codePreserved === true &&
      results.txt.imported === true &&
      results.http.jobState === 'succeeded' &&
      results.http.codePreserved === true &&
      results.http.assetLocal === true &&
      results.offline.ok === true &&
      results.pdfNoText.rejected === true &&
      results.pdfText.ok === true &&
      results.pdfText.hasText === true &&
      results.retry.attempts === 3 &&
      results.cancel.jobState === 'cancelled'

    return { module: 'm2', ok: allOk, results }
  } finally {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()))
    rmSync(base, { recursive: true, force: true })
  }
}

async function runM3Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m3-'))
  const results = {
    keyword: {} as { ok: boolean },
    vector: {} as { ok: boolean; topDoc: string },
    hybrid: {} as { ok: boolean },
    filter: {} as { keyword: boolean; vector: boolean },
    modelSwitch: {} as { profiles: number; oldRetained: boolean; newActive: boolean },
    incremental: {} as { ok: boolean },
    fallback: {} as { degraded: boolean; hits: number }
  }
  try {
    const library = new LibraryService()
    await library.create(join(base, 'lib'))
    const importer = new ImportService(library)
    const docs = new DocumentService(library)

    const write = (name: string, content: string): string => {
      const path = join(base, name)
      writeFileSync(path, content, 'utf8')
      return path
    }

    const docA = write(
      'a.md',
      '# 向量数据库\n\n本文介绍向量检索与余弦相似度。\n\n```python\nimport sqlite_vec\n```\n'
    )
    const docB = write('b.md', '# 全文检索\n\nSQLite FTS5 提供中文分词全文检索。\n')
    const docC = write('c.md', '# 缓存\n\n向量缓存键为 fingerprint 与 chunk hash。\n')
    const importedA = (await importer.importFiles([docA]))[0]
    await importer.importFiles([docB])
    await importer.importFiles([docC])

    const search = new SearchService(() => library.database())
    const keyword = await search.search({ query: '中文分词', mode: 'keyword' })
    results.keyword = { ok: keyword.hits.length > 0 && keyword.hits.some((h) => h.title.includes('全文检索')) }

    const fake = { kind: 'fake' as const, model: 'test', baseUrl: '', dimensions: 8 }
    const exactChunk = (library.database().prepare('SELECT content FROM chunks WHERE version_id = ? ORDER BY ordinal LIMIT 1').get(importedA.versionId) as { content: string }).content
    const vector = await search.search({ query: exactChunk, mode: 'vector', embedding: fake })
    results.vector = { ok: vector.hits.length > 0, topDoc: vector.hits[0]?.title ?? '' }

    const hybrid = await search.search({ query: '检索', mode: 'hybrid', embedding: fake })
    results.hybrid = { ok: hybrid.hits.length > 0 }

    docs.addTag(importedA.documentId, '向量专题')
    const tag = docs.list().find((d) => d.id === importedA.documentId)?.tags[0]
    const filterKeyword = await search.search({ query: '向量', mode: 'keyword', tagId: tag?.id })
    const filterVector = await search.search({ query: exactChunk, mode: 'vector', embedding: fake, tagId: tag?.id })
    results.filter = {
      keyword: filterKeyword.hits.some((h) => h.documentId === importedA.documentId),
      vector: filterVector.hits.some((h) => h.documentId === importedA.documentId)
    }

    const index = new EmbeddingIndexService(() => library.database())
    await index.ensureActive(fake)
    const added = importer.createMarkdown({ title: '增量测试', markdown: '# 增量测试\n\nIncrementalProbe' })
    await index.ensureActive(fake)
    const firstRead = docs.read(added.documentId)
    importer.createMarkdown({ documentId: added.documentId, title: '修改', markdown: '# 修改\n\nIncrementalRevised' })
    await index.ensureActive(fake)
    const activeProfile = index.indexStatus().profiles.find((p) => p.id === index.indexStatus().activeProfileId)!
    const db = library.database()
    const missing = db.prepare(`SELECT COUNT(*) AS n FROM chunks c JOIN documents d ON d.current_version_id = c.version_id LEFT JOIN ${activeProfile.vector_table} vec ON vec.chunk_id = c.id WHERE d.deleted_at IS NULL AND vec.chunk_id IS NULL`).get() as { n: number }
    const stale = db.prepare(`SELECT COUNT(*) AS n FROM ${activeProfile.vector_table} vec JOIN chunks c ON c.id = vec.chunk_id WHERE c.version_id = ?`).get(firstRead.versionId) as { n: number }
    results.incremental = { ok: missing.n === 0 && stale.n === 0 }
    await index.ensureActive({ ...fake, model: 'test2' })
    const status = index.indexStatus()
    results.modelSwitch = {
      profiles: status.profiles.length,
      oldRetained: status.profiles.some((p) => p.model === 'test' && p.state === 'ready'),
      newActive:
        status.activeProfileId != null &&
        status.profiles.find((p) => p.id === status.activeProfileId)?.model === 'test2'
    }

    const broken = await search.search({
      query: '中文分词',
      mode: 'hybrid',
      embedding: { kind: 'openai', baseUrl: 'http://127.0.0.1:1', model: 'x' }
    })
    results.fallback = { degraded: broken.degraded, hits: broken.hits.length }

    const allOk =
      results.incremental.ok &&
      results.keyword.ok &&
      results.vector.ok &&
      results.hybrid.ok &&
      results.filter.keyword &&
      results.filter.vector &&
      results.modelSwitch.profiles >= 2 &&
      results.modelSwitch.oldRetained &&
      results.modelSwitch.newActive &&
      results.fallback.degraded &&
      results.fallback.hits > 0

    return { module: 'm3', ok: allOk, results }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

async function runM4Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m4-'))
  const results = {
    rag: {} as { start: boolean; delta: boolean; citations: number; citeInAnswer: boolean },
    noHit: {} as { insufficient: boolean; citations: number },
    persistence: {} as { conversations: number; messages: number; assistantCitation: boolean }
  }
  try {
    const library = new LibraryService()
    await library.create(join(base, 'lib'))
    const importer = new ImportService(library)
    const docPath = join(base, 'db.md')
    writeFileSync(docPath, '# 数据库\n\nSQLite 使用 B 树存储数据。\n', 'utf8')
    await importer.importFiles([docPath])

    const index = new EmbeddingIndexService(() => library.database())
    await index.ensureActive({ kind: 'fake', model: 'emb', baseUrl: '', dimensions: 8 })
    const embedding = { kind: 'fake' as const, model: 'emb', baseUrl: '', dimensions: 8 }
    const chat = { kind: 'fake' as const, model: 'chat', baseUrl: '' }
    const chatService = new ChatService(() => library.database())

    const events: unknown[] = []
    for await (const event of chatService.ask({
      query: 'SQLite 存储',
      chat,
      embedding,
      signal: new AbortController().signal
    })) {
      events.push(event)
    }
    const start = events.find((event) => (event as { type: string }).type === 'start') as {
      conversationId: string
    }
    const done = events.find((event) => (event as { type: string }).type === 'done') as {
      citations: unknown[]
      answer: string
    }
    const hasStart = Boolean(start)
    const delta = events.some((event) => (event as { type: string }).type === 'delta')
    results.rag = {
      start: hasStart,
      delta,
      citations: done.citations.length,
      citeInAnswer: done.answer.includes('[1]')
    }

    const events2: unknown[] = []
    for await (const event of chatService.ask({
      query: 'quantumxyz不存在',
      chat,
      embedding,
      signal: new AbortController().signal
    })) {
      events2.push(event)
    }
    const done2 = events2.find((event) => (event as { type: string }).type === 'done') as {
      insufficient: boolean
      citations: unknown[]
    }
    results.noHit = { insufficient: done2.insufficient, citations: done2.citations.length }

    const conversations = chatService.listConversations()
    const messages = start.conversationId ? chatService.listMessages(start.conversationId) : []
    results.persistence = {
      conversations: conversations.length,
      messages: messages.length,
      assistantCitation: messages.some((m) => m.role === 'assistant' && m.citations.length > 0)
    }

    const allOk =
      results.rag.start &&
      results.rag.delta &&
      results.rag.citations > 0 &&
      results.rag.citeInAnswer &&
      results.noHit.insufficient &&
      results.noHit.citations === 0 &&
      results.persistence.conversations >= 1 &&
      results.persistence.messages >= 2 &&
      results.persistence.assistantCitation

    return { module: 'm4', ok: allOk, results }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

async function runMcpPoc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-mcp-'))
  const results = { tools: 0, search: false, errorClear: false }
  let mcp: McpSocketServer | null = null
  let child: ReturnType<typeof spawn> | null = null
  try {
    const library = new LibraryService()
    await library.create(join(base, 'lib'))
    const importer = new ImportService(library)
    const docPath = join(base, 'mcp.md')
    writeFileSync(docPath, '# MCP 检索\n\n这是只读检索工具的内容。\n', 'utf8')
    await importer.importFiles([docPath])
    const search = new SearchService(() => library.database())
    const documents = new DocumentService(library)

    mcp = new McpSocketServer()
    mcp.setHandlers({
      search_knowledge: async (payload) => {
        const input = payload as { query: string; mode?: 'keyword' | 'vector' | 'hybrid'; limit?: number }
        const result = await search.search({ query: input.query, mode: input.mode ?? 'hybrid', limit: input.limit ?? 10 })
        return {
          hits: result.hits.slice(0, 10).map((hit) => ({
            title: hit.title,
            snippet: hit.snippet,
            documentId: hit.documentId,
            versionId: hit.versionId,
            chunkId: hit.chunkId,
            sourceUri: hit.sourceUri
          }))
        }
      },
      list_collections: async () => documents.listCollections()
    })
    mcp.start()

    child = spawn('./node_modules/.bin/tsx', ['src/mcp/bridge.ts'], {
      cwd: process.cwd(),
      stdio: ['pipe', 'pipe', 'pipe']
    })
    const pending = new Map<string, (message: unknown) => void>()
    let buffer = ''
    child.stdout?.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let index = buffer.indexOf('\n')
      while (index >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (line) {
          try {
            const message = JSON.parse(line) as { id?: number; result?: unknown }
            if (message.id != null) pending.get(String(message.id))?.(message)
          } catch {
            // 忽略
          }
        }
        index = buffer.indexOf('\n')
      }
    })
    const rpc = (method: string, params: unknown, id: number): Promise<unknown> =>
      new Promise((resolve) => {
        pending.set(String(id), resolve)
        child?.stdin?.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
      })

    await rpc(
      'initialize',
      { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'poc', version: '1' } },
      1
    )
    child.stdin?.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n')
    const list = (await rpc('tools/list', {}, 2)) as { result?: { tools?: unknown[] } }
    results.tools = list.result?.tools?.length ?? 0

    const call = (await rpc('tools/call', { name: 'search_knowledge', arguments: { query: '检索' } }, 3)) as {
      result?: { content?: { text?: string }[] }
    }
    const callText = call.result?.content?.[0]?.text ?? ''
    results.search = callText.includes('documentId')

    mcp.stop()
    mcp = null
    const call2 = (await rpc('tools/call', { name: 'search_knowledge', arguments: { query: 'x' } }, 4)) as {
      result?: { content?: { text?: string }[]; isError?: boolean }
    }
    const errorText = call2.result?.content?.[0]?.text ?? ''
    results.errorClear = call2.result?.isError === true && errorText.includes('桌面应用未运行')

    const ok = results.tools === 4 && results.search && results.errorClear
    return { module: 'mcp', ok, results }
  } finally {
    mcp?.stop()
    child?.kill()
    rmSync(base, { recursive: true, force: true })
  }
}

async function runM5Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m5-'))
  const results = {
    backupRestore: {} as { restored: boolean },
    migrate: {} as { pathChanged: boolean; countKept: boolean },
    audit: {} as { orphans: number },
    recall: {} as { keyword: number; hybrid: number }
  }
  try {
    const library = new LibraryService()
    await library.create(join(base, 'lib'))
    const importer = new ImportService(library)
    const documents = new DocumentService(library)
    const backupService = new BackupService(library)

    const seed = join(base, 'seed.md')
    writeFileSync(seed, '# 备份种子\n\n用于验证备份恢复。\n', 'utf8')
    await importer.importFiles([seed])

    const backupId = (await backupService.create()).split('/').pop() ?? ''
    documents.delete(documents.list()[0].id)
    const afterDelete = documents.list().length
    await backupService.restore(backupId)
    results.backupRestore = { restored: afterDelete === 0 && documents.list().length === 1 }

    const target = join(base, 'lib2')
    await library.migrateTo(target)
    const info = library.info()
    results.migrate = { pathChanged: info.path === target, countKept: info.counts.documents === 1 }

    const orphanDir = join(target, 'content', 'orphandoc', 'orphanver')
    mkdirSync(orphanDir, { recursive: true })
    writeFileSync(join(orphanDir, 'normalized.md'), 'orphan', 'utf8')
    const audit = library.audit()
    results.audit = { orphans: audit.orphanVersions.length }

    const search = new SearchService(() => library.database())
    const index = new EmbeddingIndexService(() => library.database())
    const qaDir = join(base, 'qa')
    mkdirSync(qaDir, { recursive: true })
    for (const sample of qaSamples) {
      const path = join(qaDir, `${sample.id}.md`)
      writeFileSync(path, `# ${sample.title}\n\n${sample.body}\n`, 'utf8')
      await importer.importFiles([path])
    }
    const positives = qaSamples.filter((sample) => sample.expectHit)
    const expectedIds = new Map<number, string>()
    for (const sample of positives) {
      const doc = documents.list().find((d) => d.sourceUri === join(qaDir, `${sample.id}.md`))
      if (doc) expectedIds.set(sample.id, doc.id)
    }

    const recallFor = async (mode: 'keyword' | 'hybrid'): Promise<number> => {
      let hits = 0
      for (const sample of positives) {
        const expectedId = expectedIds.get(sample.id)
        if (!expectedId) continue
        const result = await search.search({
          query: sample.query,
          mode,
          limit: 10,
          embedding: mode === 'hybrid' ? { kind: 'fake', model: 'emb', baseUrl: '', dimensions: 8 } : undefined
        })
        if (result.hits.some((hit) => hit.documentId === expectedId)) hits += 1
      }
      return hits / expectedIds.size
    }
    results.recall = {
      keyword: Number((await recallFor('keyword')).toFixed(2)),
      hybrid: Number((await recallFor('hybrid')).toFixed(2))
    }

    const ok =
      results.backupRestore.restored &&
      results.migrate.pathChanged &&
      results.migrate.countKept &&
      results.audit.orphans >= 1 &&
      results.recall.keyword > 0 &&
      results.recall.hybrid > 0
    return { module: 'm5', ok, results }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

export async function runPoc(mode: string): Promise<unknown> {
  if (mode === 'db') return runDbPoc()
  if (mode === 'tokenizer') return runTokenizerPoc()
  if (mode === 'browser') return runBrowserPoc()
  if (mode === 'm1') return runM1Poc()
  if (mode === 'm2') return runM2Poc()
  if (mode === 'm3') return runM3Poc()
  if (mode === 'm4') return runM4Poc()
  if (mode === 'mcp') return runMcpPoc()
  if (mode === 'm5') return runM5Poc()
  if (mode === 'all') {
    return {
      db: runDbPoc(),
      tokenizer: runTokenizerPoc(),
      browser: await runBrowserPoc(),
      m1: await runM1Poc(),
      m2: await runM2Poc(),
      m3: await runM3Poc(),
      m4: await runM4Poc(),
      mcp: await runMcpPoc(),
      m5: await runM5Poc()
    }
  }
  throw new Error(`unknown poc mode: ${mode}`)
}
