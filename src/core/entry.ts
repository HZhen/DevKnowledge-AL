import { runDatabaseSelfTest } from './infrastructure/database/self-test'
import { DocumentService } from './application/document-service'
import { EmbeddingIndexService } from './application/embedding-index-service'
import { ImportService } from './application/import-service'
import { SearchService } from './application/search-service'
import { LibraryError } from './infrastructure/library/errors'
import { LibraryService } from './infrastructure/library/service'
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
    case 'import.files':
      reply(req, true, await importService.importFiles((payload.paths as string[]) ?? []))
      break
    case 'task.list':
      reply(req, true, importService.listJobs())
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
      reply(req, true, await searchService.search(payload as never))
      break
    case 'search.indexStatus':
      reply(req, true, searchService.indexStatus())
      break
    case 'embedding.configure': {
      const config = payload as { kind: string; baseUrl: string; model: string }
      new LibraryMetaRepository(libraryService.database()).set('embedding_config', JSON.stringify(config))
      reply(req, true, { ok: true })
      break
    }
    case 'embedding.build':
      reply(req, true, await embeddingIndex.ensureActive(payload as never))
      break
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
