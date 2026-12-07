import { modelConfigSchema } from './infrastructure/ai/config'
import { createEmbeddingProvider } from './infrastructure/ai/embedding'
import { createChatProvider } from './infrastructure/ai/chat'
import { randomUUID } from 'node:crypto'
import { runDatabaseSelfTest } from './infrastructure/database/self-test'
import { ChatService } from './application/chat-service'
import { BackupService } from './application/backup-service'
import { DocumentService } from './application/document-service'
import { EmbeddingIndexService } from './application/embedding-index-service'
import { ImportService } from './application/import-service'
import { SearchService } from './application/search-service'
import { LibraryError } from './infrastructure/library/errors'
import { LibraryService } from './infrastructure/library/service'
import { McpSocketServer } from './infrastructure/mcp/socket-server'
import { LibraryMetaRepository } from './infrastructure/repositories/library-meta-repo'

interface CoreRequest {
  requestId: string
  method: string
  payload?: unknown
}

interface ParentPort {
  on(event: 'message', listener: (event: { data: unknown }) => void): void
  postMessage(message: unknown): void
}

const parentPort = (process as unknown as { parentPort?: ParentPort }).parentPort
const libraryService = new LibraryService()
const importService = new ImportService(libraryService)
const documentService = new DocumentService(libraryService)
const embeddingIndex = new EmbeddingIndexService(() => libraryService.database())
const searchService = new SearchService(() => libraryService.database())
const chatService = new ChatService(() => libraryService.database())
const backupService = new BackupService(libraryService)
const chatStreams = new Map<string, AbortController>()
const mcpServer = new McpSocketServer()

function requireOpenLibrary(): void {
  if (!libraryService.status().open) {
    throw new LibraryError('LIBRARY_NOT_OPEN', '桌面应用未运行或知识库未打开，请先启动 DevKnowledge AI 并打开知识库')
  }
}

mcpServer.setHandlers({
  search_knowledge: async (payload) => {
    requireOpenLibrary()
    const input = payload as { query: string; mode?: 'keyword' | 'vector' | 'hybrid'; limit?: number; collectionId?: string }
    const result = await searchService.search({
      query: input.query,
      mode: input.mode ?? 'hybrid',
      limit: input.limit ?? 10,
      collectionId: input.collectionId
    })
    return {
      hits: result.hits.slice(0, 10).map((hit) => ({
        title: hit.title,
        snippet: hit.snippet.slice(0, 200),
        score: hit.score,
        documentId: hit.documentId,
        versionId: hit.versionId,
        chunkId: hit.chunkId,
        sourceUri: hit.sourceUri
      }))
    }
  },
  read_document: async (payload) => {
    requireOpenLibrary()
    const input = payload as { documentId: string; versionId?: string; offset?: number; limit?: number }
    const doc = documentService.read(input.documentId, input.versionId)
    const offset = input.offset ?? 0
    const limit = input.limit ?? 4000
    return {
      documentId: input.documentId,
      versionId: doc.versionId,
      title: doc.title,
      sourceUri: doc.sourceUri,
      text: doc.markdown.slice(offset, offset + limit)
    }
  },
  get_chunks: async (payload) => {
    requireOpenLibrary()
    const input = payload as { chunkIds: number[] }
    const ids = (input.chunkIds ?? []).slice(0, 20)
    const db = libraryService.database()
    const stmt = db.prepare(
      `SELECT c.id AS chunkId, c.heading_path AS headingPath, c.content AS content,
              v.id AS versionId, d.id AS documentId, d.title AS title
       FROM chunks c
       JOIN document_versions v ON v.id = c.version_id
       JOIN documents d ON d.id = v.document_id
       WHERE c.id = ?`
    )
    return ids
      .map((id) => stmt.get(Number(id)))
      .filter(Boolean)
      .map((row) => ({ ...(row as object), content: (row as { content: string }).content.slice(0, 2000) }))
  },
  list_collections: async () => {
    requireOpenLibrary()
    return documentService.listCollections()
  }
})
mcpServer.start()

function reply(req: CoreRequest, ok: boolean, body: unknown): void {
  parentPort?.postMessage(
    ok
      ? { requestId: req.requestId, ok: true, data: body }
      : { requestId: req.requestId, ok: false, error: body }
  )
}

function toErrorBody(err: unknown): unknown {
  if (err instanceof LibraryError) {
    return { code: err.code, message: err.message, retryable: err.retryable }
  }
  return {
    code: 'INTERNAL',
    message: err instanceof Error ? err.message : String(err),
    retryable: false
  }
}

async function handle(req: CoreRequest): Promise<void> {
  const payload = (req.payload ?? {}) as Record<string, unknown>
  switch (req.method) {
    case 'health':
      reply(req, true, { status: 'ok', report: runDatabaseSelfTest() })
      break
    case 'library.create':
      reply(req, true, await libraryService.create(String(payload.path), payload.options as { title?: string } | undefined))
      break
    case 'library.open':
      reply(req, true, await libraryService.open(String(payload.path)))
      break
    case 'library.close':
      libraryService.close()
      reply(req, true, { closed: true })
      break
    case 'library.info':
      reply(req, true, libraryService.status())
      break
    case 'library.backup':
      reply(req, true, await libraryService.backup())
      break
    case 'backup.list':
      reply(req, true, backupService.list())
      break
    case 'backup.create':
      reply(req, true, await backupService.create())
      break
    case 'backup.restore':
      await backupService.restore(String(payload.backupId))
      reply(req, true, { ok: true })
      break
    case 'library.migrate':
      reply(req, true, await libraryService.migrateTo(String(payload.targetPath)))
      break
    case 'library.audit':
      reply(req, true, libraryService.audit())
      break
    case 'import.urls':
      reply(
        req,
        true,
        await importService.importUrls(
          (payload.urls as string[]) ?? [],
          (payload.options ?? {}) as { mode?: 'auto' | 'http' | 'browser' }
        )
      )
      break
    case 'import.markdown':
      reply(req, true, importService.createMarkdown(req.payload))
      break
    case 'import.files':
      reply(req, true, await importService.importFiles((payload.paths as string[]) ?? []))
      break
    case 'task.list':
      if (!libraryService.status().open) {
        reply(req, true, { jobs: [], items: [] })
      } else {
        reply(req, true, importService.listJobs())
      }
      break
    case 'task.cancel':
      importService.cancelJob(String(payload.jobId))
      reply(req, true, { cancelled: true })
      break
    case 'task.retry':
      importService.retryJob(String(payload.jobId))
      reply(req, true, { queued: true })
      break
    case 'document.list':
      reply(req, true, documentService.list(payload as Record<string, unknown>))
      break
    case 'document.read':
      reply(req, true, documentService.read(String(payload.documentId), payload.versionId as string | undefined))
      break
    case 'document.restore':
      documentService.restore(String(payload.documentId))
      reply(req, true, { ok: true })
      break
    case 'document.export':
      reply(req, true, documentService.exportMarkdown(String(payload.documentId), payload.versionId as string | undefined))
      break
    case 'document.favorite':
      documentService.favorite(String(payload.documentId), Boolean(payload.favorite))
      reply(req, true, { ok: true })
      break
    case 'document.delete':
      documentService.delete(String(payload.documentId))
      reply(req, true, { ok: true })
      break
    case 'document.addTag':
      documentService.addTag(String(payload.documentId), String(payload.name))
      reply(req, true, { ok: true })
      break
    case 'document.removeTag':
      documentService.removeTag(String(payload.documentId), String(payload.tagId))
      reply(req, true, { ok: true })
      break
    case 'tag.list':
      reply(req, true, documentService.listTags())
      break
    case 'collection.list':
      reply(req, true, documentService.listCollections())
      break
    case 'collection.add':
      reply(req, true, documentService.addCollection(String(payload.name)))
      break
    case 'collection.addDocument':
      documentService.addToCollection(String(payload.collectionId), String(payload.documentId))
      reply(req, true, { ok: true })
      break
    case 'collection.removeDocument':
      documentService.removeFromCollection(String(payload.collectionId), String(payload.documentId))
      reply(req, true, { ok: true })
      break
    case 'search.search':
      if (!libraryService.status().open) {
        reply(req, true, { hits: [], degraded: false, mode: (payload as { mode?: string }).mode ?? 'keyword' })
      } else {
        reply(req, true, await searchService.search(payload as never))
      }
      break
    case 'search.indexStatus':
      reply(req, true, libraryService.status().open ? searchService.indexStatus() : { activeProfileId: null, profiles: [] })
      break
    case 'ai.test': {
      const config = modelConfigSchema.parse(payload.config)
      const signal = AbortSignal.timeout(15000)
      if (payload.target === 'embedding') {
        const vectors = await createEmbeddingProvider(config).embed(['连接测试'], signal)
        if (vectors.length !== 1 || !vectors[0].length || vectors[0].some((n) => !Number.isFinite(n))) throw new Error('向量响应无效')
      } else {
        let received = false
        for await (const event of createChatProvider(config).stream([{ role: 'user', content: '请回复 OK' }], signal)) {
          if (event.type === 'error') throw new Error(event.message)
          if ((event.type === 'delta' || event.type === 'done') && event.text) received = true
        }
        if (!received) throw new Error('模型没有返回文本')
      }
      reply(req, true, { ok: true })
      break
    }
    case 'embedding.configure': {
      const { apiKey: _key, ...config } = modelConfigSchema.parse(payload)
      new LibraryMetaRepository(libraryService.database()).set('embedding_config', JSON.stringify(config))
      reply(req, true, { ok: true })
      break
    }
    case 'embedding.build':
      reply(req, true, await embeddingIndex.ensureActive(payload as never))
      break
    case 'chat.conversations':
      reply(req, true, libraryService.status().open ? chatService.listConversations() : [])
      break
    case 'chat.messages':
      reply(req, true, libraryService.status().open ? chatService.listMessages(String(payload.conversationId)) : [])
      break
    case 'chat.configure': {
      const { apiKey: _key, ...config } = modelConfigSchema.parse(payload)
      new LibraryMetaRepository(libraryService.database()).set('chat_config', JSON.stringify(config))
      reply(req, true, { ok: true })
      break
    }
    case 'ai.config': {
      if (!libraryService.status().open) {
        reply(req, true, { chat: null, embedding: null })
      } else {
        const meta = new LibraryMetaRepository(libraryService.database())
        const read = (key: string): unknown => {
          const raw = meta.get(key)
          return raw ? JSON.parse(raw) : null
        }
        reply(req, true, { chat: read('chat_config'), embedding: read('embedding_config') })
      }
      break
    }
    case 'chat.cancel': {
      const streamId = String(payload.streamId)
      chatStreams.get(streamId)?.abort()
      chatStreams.delete(streamId)
      reply(req, true, { cancelled: true })
      break
    }
    case 'chat.ask': {
      const streamId = randomUUID()
      const controller = new AbortController()
      chatStreams.set(streamId, controller)
      reply(req, true, { streamId })
      void (async () => {
        try {
          for await (const event of chatService.ask({
            conversationId: payload.conversationId as string | undefined,
            query: String(payload.query),
            chat: payload.chat as never,
            embedding: payload.embedding as never,
            topK: payload.topK as number | undefined,
            signal: controller.signal
          })) {
            parentPort?.postMessage({ type: 'chat.event', streamId, event })
          }
        } catch (err) {
          parentPort?.postMessage({
            type: 'chat.event',
            streamId,
            event: { type: 'error', message: err instanceof Error ? err.message : String(err) }
          })
        } finally {
          chatStreams.delete(streamId)
        }
      })()
      break
    }
    default:
      reply(req, false, {
        code: 'INVALID_REQUEST',
        message: `unknown method: ${req.method}`,
        retryable: false
      })
  }
}

if (!parentPort) {
  throw new Error('core entry must run inside an Electron utilityProcess')
}

parentPort.on('message', (event) => {
  const req = (event.data ?? event) as CoreRequest
  void handle(req).catch((err: unknown) => reply(req, false, toErrorBody(err)))
})
