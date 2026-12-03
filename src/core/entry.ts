import { runDatabaseSelfTest } from './infrastructure/database/self-test'
import { LibraryError } from './infrastructure/library/errors'
import { LibraryService } from './infrastructure/library/service'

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
