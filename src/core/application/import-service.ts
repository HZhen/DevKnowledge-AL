import { tokenize } from '../infrastructure/search/tokenizer'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import { collectBrowser } from '../infrastructure/collectors/browser'
import { collectHttp } from '../infrastructure/collectors/http'
import { applyRewrites, downloadImages, type DownloadedAsset } from '../infrastructure/documents/asset-download'
import { chunkMarkdown } from '../infrastructure/documents/chunker'
import { sha256 } from '../infrastructure/documents/hash'
import { writeVersionManifest } from '../infrastructure/documents/manifest'
import { LibraryError } from '../infrastructure/library/errors'
import type { LibraryService } from '../infrastructure/library/service'
import { parseDocument } from '../infrastructure/parsers'
import { AssetRepository } from '../infrastructure/repositories/asset-repo'
import { ChunkRepository } from '../infrastructure/repositories/chunk-repo'
import { DocumentRepository } from '../infrastructure/repositories/document-repo'
import { VersionRepository } from '../infrastructure/repositories/version-repo'
import { ItemHandler, TaskQueue, type TaskItemRow } from './task-queue'

const PARSER_VERSION = 'm2-1'
const CHUNKER_VERSION = 'v1'

export interface ImportOptions {
  allowPrivate?: boolean
}

interface PersistInput {
  sourceKind: 'url' | 'file'
  sourceUri: string
  canonicalUri?: string
  markdown: string
  title: string
  format: string
  originalData: Buffer
  originalExt: string
  etag?: string
  lastModified?: string
  assets?: DownloadedAsset[]
}

export interface ImportResult {
  documentId: string
  versionId: string
  created: boolean
  duplicate: boolean
}

export class ImportService {
  private readonly queue: TaskQueue
  private readonly allowPrivate: boolean

  constructor(
    private readonly library: LibraryService,
    options: ImportOptions = {}
  ) {
    this.allowPrivate = options.allowPrivate ?? false
    this.queue = new TaskQueue(() => library.database(), {
      url: (item, payload, signal) => this.handleUrlItem(item, payload, signal)
    })
  }

  importUrls(urls: string[], payload: { mode?: 'auto' | 'http' | 'browser' } = {}): Promise<string> {
    return this.queue.submit('url', urls, payload)
  }

  async importFiles(paths: string[]): Promise<ImportResult[]> {
    const results: ImportResult[] = []
    for (const path of paths) {
      results.push(await this.handleFile(path))
    }
    return results
  }

  createMarkdown(input: unknown): ImportResult {
    const parsed = z.object({
      documentId: z.string().uuid().optional(),
      title: z.string().trim().min(1, '请输入标题').max(200, '标题最多 200 字'),
      markdown: z.string().max(2_000_000, '正文过长').refine((text) => text.trim().length > 0, '请输入正文')
    }).safeParse(input)
    if (!parsed.success) {
      throw new LibraryError('INVALID_REQUEST', parsed.error.issues[0].message)
    }
    const { title, markdown, documentId } = parsed.data
    const existing = documentId ? new DocumentRepository(this.library.database()).get(documentId) : undefined
    if (documentId && (!existing || existing.deleted_at || !existing.source_uri.startsWith('local-markdown:'))) {
      throw new LibraryError('INVALID_REQUEST', '仅支持编辑在应用内新建的 Markdown 文档')
    }
    const result = this.persistDocument({
      sourceKind: 'file',
      sourceUri: existing?.source_uri ?? `local-markdown:${randomUUID()}/${encodeURIComponent(title.replace(/\.md$/i, ''))}.md`,
      title,
      markdown,
      format: 'markdown',
      originalData: Buffer.from(markdown, 'utf8'),
      originalExt: 'md'
    })
    this.library.database().prepare('UPDATE documents SET title = ?, updated_at = ? WHERE id = ?').run(title, new Date().toISOString(), result.documentId)
    return result
  }

  listJobs(): { jobs: unknown[]; items: TaskItemRow[] } {
    if (!this.library.status().open) return { jobs: [], items: [] }
    return this.queue.list()
  }

  cancelJob(jobId: string): void {
    this.queue.cancel(jobId)
  }

  retryJob(jobId: string): void {
    this.queue.retry(jobId)
  }

  private async handleUrlItem(
    item: TaskItemRow,
    payload: unknown,
    signal: AbortSignal
  ): Promise<{ state: 'succeeded' | 'failed'; errorCode?: string; errorMessage?: string; retryable?: boolean }> {
    const url = item.item_key
    const mode = (payload as { mode?: 'auto' | 'http' | 'browser' }).mode ?? 'auto'
    try {
      if (signal.aborted) return { state: 'failed', errorCode: 'INTERNAL', errorMessage: '已取消' }
      let html = ''
      let finalUrl = url
      let etag: string | undefined
      let lastModified: string | undefined

      const httpResult = await collectHttp(url, { allowPrivate: this.allowPrivate, signal })
      html = httpResult.html
      finalUrl = httpResult.finalUrl
      etag = httpResult.etag
      lastModified = httpResult.lastModified

      // 只在 HTTP 成功但正文为空 / 明显 JS 占位时回退浏览器；403/5xx 等错误不绕过。
      if (!html || html.trim().length < 100 || /<body[^>]*>\s*<\/body>/i.test(html)) {
        if (mode === 'auto' || mode === 'browser') {
          const rendered = await collectBrowser(url, { allowPrivate: this.allowPrivate, signal })
          html = rendered.html
          finalUrl = rendered.finalUrl
        } else {
          throw new LibraryError('INVALID_REQUEST', `正文为空：${url}`)
        }
      }

      const parsed = await parseDocument({ data: Buffer.from(html), contentType: 'text/html', sourceUri: finalUrl })
      const dir = this.library.currentDir
      if (!dir) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
      const { rewrites, assets } = await downloadImages(html, finalUrl, join(dir, 'assets'), {
        allowPrivate: this.allowPrivate
      })
      const markdown = applyRewrites(parsed.markdown, rewrites)

      await this.persistDocument({
        sourceKind: 'url',
        sourceUri: url,
        canonicalUri: finalUrl,
        markdown,
        title: parsed.title,
        format: parsed.format,
        originalData: Buffer.from(html, 'utf8'),
        originalExt: 'html',
        etag,
        lastModified,
        assets
      })
      return { state: 'succeeded' }
    } catch (err) {
      const libraryError = err instanceof LibraryError
      return {
        state: 'failed',
        errorCode: libraryError ? err.code : 'INTERNAL',
        errorMessage: err instanceof Error ? err.message : String(err),
        retryable: libraryError ? err.retryable : false
      }
    }
  }

  private async handleFile(path: string): Promise<ImportResult> {
    if (!existsSync(path)) throw new LibraryError('NOT_FOUND', `文件不存在：${path}`)
    const data = readFileSync(path)
    if (data.length === 0) throw new LibraryError('INVALID_REQUEST', `文件为空：${path}`)
    const parsed = await parseDocument({ data, filename: basename(path), sourceUri: path })
    const ext = extname(path).replace(/^\./, '') || 'bin'
    return this.persistDocument({
      sourceKind: 'file',
      sourceUri: path,
      markdown: parsed.markdown,
      title: parsed.title,
      format: parsed.format,
      originalData: data,
      originalExt: ext
    })
  }

  private persistDocument(input: PersistInput): ImportResult {
    const dir = this.library.currentDir
    if (!dir) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    const db = this.library.database()

    const contentHash = sha256(input.markdown)
    const documentRepo = new DocumentRepository(db)
    const versionRepo = new VersionRepository(db)

    const existingDoc = documentRepo.findByDedupeKey(input.sourceUri)
    if (existingDoc) {
      const existingVersion = versionRepo.findByDocumentAndHash(existingDoc.id, contentHash)
      if (existingVersion) {
        if (input.sourceUri.startsWith('local-markdown:')) {
          db.transaction(() => {
            documentRepo.setCurrentVersion(existingDoc.id, existingVersion.id)
            new ChunkRepository(db).removeFtsForOldVersions(existingDoc.id, existingVersion.id)
            db.prepare('DELETE FROM chunk_fts WHERE rowid IN (SELECT id FROM chunks WHERE version_id = ?)').run(existingVersion.id)
            const rows = db.prepare('SELECT id, heading_path, content FROM chunks WHERE version_id = ?').all(existingVersion.id) as { id: number; heading_path: string; content: string }[]
            for (const row of rows) db.prepare('INSERT INTO chunk_fts(rowid, title_tokens, heading_tokens, body_tokens) VALUES (?, ?, ?, ?)').run(row.id, tokenize(input.title).join(' '), tokenize(row.heading_path).join(' '), tokenize(row.content).join(' '))
          })()
        }
        return { documentId: existingDoc.id, versionId: existingVersion.id, created: false, duplicate: true }
      }
    }

    const documentId = existingDoc?.id ?? randomUUID()
    const versionId = randomUUID()
    const versionDirRel = `content/${documentId}/${versionId}`.split('/').join('/')
    const stagingDir = join(dir, 'staging', versionId)
    const finalDir = join(dir, versionDirRel)

    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(join(stagingDir, `original.${input.originalExt}`), input.originalData)
    writeFileSync(join(stagingDir, 'normalized.md'), input.markdown, 'utf8')
    const verifiedHash = sha256(readFileSync(join(stagingDir, 'normalized.md'), 'utf8'))
    if (verifiedHash !== contentHash) {
      throw new LibraryError('INTERNAL', 'staging 内容 hash 校验失败')
    }
    writeVersionManifest(stagingDir, {
      contentHash,
      sourceUri: input.sourceUri,
      parserVersion: PARSER_VERSION,
      fetchedAt: new Date().toISOString(),
      format: input.format
    })

    mkdirSync(join(dir, 'content', documentId), { recursive: true })
    renameSync(stagingDir, finalDir)

    const chunks = chunkMarkdown(input.markdown)
    const now = new Date().toISOString()
    const tx = db.transaction(() => {
      if (!existingDoc) {
        documentRepo.create({
          id: documentId,
          sourceKind: input.sourceKind,
          sourceUri: input.sourceUri,
          canonicalUri: input.canonicalUri,
          dedupeKey: input.sourceUri,
          title: input.title
        })
      }
      versionRepo.create({
        id: versionId,
        documentId,
        contentHash,
        originalPath: `${versionDirRel}/original.${input.originalExt}`,
        markdownPath: `${versionDirRel}/normalized.md`,
        parserVersion: PARSER_VERSION,
        fetchedAt: now,
        etag: input.etag,
        lastModified: input.lastModified
      })
      new ChunkRepository(db).insertForVersion(versionId, chunks, CHUNKER_VERSION)
      documentRepo.setCurrentVersion(documentId, versionId)
      new ChunkRepository(db).removeFtsForOldVersions(documentId, versionId)
      for (const asset of input.assets ?? []) {
        new AssetRepository(db).upsert(asset.hash, asset.relativePath, asset.mime, asset.byteSize)
        new AssetRepository(db).link(versionId, asset.hash, asset.originalUrl)
      }
    })
    tx()

    return { documentId, versionId, created: true, duplicate: false }
  }
}
