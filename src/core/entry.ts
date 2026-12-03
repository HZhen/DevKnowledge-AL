import { runDatabaseSelfTest } from './infrastructure/database/self-test'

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

function reply(req: CoreRequest, ok: boolean, body: unknown): void {
  parentPort?.postMessage(
    ok
      ? { requestId: req.requestId, ok: true, data: body }
      : { requestId: req.requestId, ok: false, error: body }
  )
}

function handle(req: CoreRequest): void {
  switch (req.method) {
    case 'health':
      reply(req, true, { status: 'ok', report: runDatabaseSelfTest() })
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
  try {
    handle(req)
  } catch (err) {
    reply(req, false, {
      code: 'INTERNAL',
      message: err instanceof Error ? err.message : String(err),
      retryable: false
    })
  }
})
