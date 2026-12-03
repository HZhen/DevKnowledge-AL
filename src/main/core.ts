import { utilityProcess, type UtilityProcess } from 'electron'
import { join } from 'node:path'

let child: UtilityProcess | null = null

interface Pending {
  resolve: (value: unknown) => void
  reject: (err: Error) => void
  timer: NodeJS.Timeout
}

const pending = new Map<string, Pending>()
let eventRelay: ((data: unknown) => void) | null = null

export function setCoreEventRelay(relay: (data: unknown) => void): void {
  eventRelay = relay
}

function ensureCore(): UtilityProcess {
  if (child) return child

  const process_ = utilityProcess.fork(join(__dirname, 'core.js'), [], {
    serviceName: 'devknowledge-core'
  })

  process_.on('message', (msg: unknown) => {
    const m = (msg ?? {}) as {
      type?: string
      requestId?: string
      ok?: boolean
      data?: unknown
      error?: { code: string; message: string }
    }
    if (m.type === 'chat.event') {
      eventRelay?.(m)
      return
    }
    const requestId = m.requestId ?? ''
    const p = pending.get(requestId)
    if (!p) return
    pending.delete(requestId)
    clearTimeout(p.timer)
    if (m.ok) p.resolve(m.data)
    else p.reject(new Error(`${m.error?.code ?? 'UNKNOWN'}: ${m.error?.message ?? 'core error'}`))
  })

  process_.on('exit', () => {
    child = null
    for (const p of pending.values()) {
      clearTimeout(p.timer)
      p.reject(new Error('core process exited unexpectedly'))
    }
    pending.clear()
  })

  child = process_
  return child
}

export function requestCore(method: string, payload: unknown = {}, timeoutMs = 30000): Promise<unknown> {
  const core = ensureCore()
  const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(requestId)
      reject(new Error(`core request timeout: ${method}`))
    }, timeoutMs)
    pending.set(requestId, { resolve, reject, timer })
    core.postMessage({ requestId, method, payload })
  })
}
