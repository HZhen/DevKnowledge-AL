import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export interface TaskItemRow {
  id: string
  job_id: string
  item_key: string
  stage: string
  state: string
  attempts: number
  next_attempt_at: string | null
  error_code: string | null
  error_message: string | null
}

export interface HandlerResult {
  state: 'succeeded' | 'failed'
  errorCode?: string
  errorMessage?: string
  retryable?: boolean
}

export type ItemHandler = (
  item: TaskItemRow,
  payload: unknown,
  signal: AbortSignal
) => Promise<HandlerResult>

const MAX_ATTEMPTS = 3
const RETRY_DELAY_MS = 1500

export class TaskQueue {
  private readonly controllers = new Map<string, AbortController>()
  private readonly timers = new Map<string, NodeJS.Timeout>()

  constructor(
    dbProvider: () => Database.Database,
    private readonly handlers: Record<string, ItemHandler>
  ) {
    this.dbProvider = dbProvider
  }

  private readonly dbProvider: () => Database.Database

  private get db(): Database.Database {
    return this.dbProvider()
  }

  async submit(kind: string, keys: string[], payload: unknown): Promise<string> {
    const jobId = randomUUID()
    const now = new Date().toISOString()
    this.db
      .prepare('INSERT INTO jobs (id, kind, state, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(jobId, kind, 'queued', JSON.stringify(payload), now, now)
    const insertItem = this.db.prepare(
      'INSERT INTO job_items (id, job_id, item_key, stage, state) VALUES (?, ?, ?, ?, ?)'
    )
    for (const key of keys) {
      insertItem.run(randomUUID(), jobId, key, 'pending', 'queued')
    }
    setImmediate(() => {
      void this.process(jobId, payload)
    })
    return jobId
  }

  list(): { jobs: unknown[]; items: TaskItemRow[] } {
    const jobs = this.db.prepare('SELECT * FROM jobs ORDER BY created_at DESC LIMIT 100').all()
    const items = this.db
      .prepare('SELECT * FROM job_items ORDER BY rowid DESC LIMIT 500')
      .all() as TaskItemRow[]
    return { jobs, items }
  }

  cancel(jobId: string): void {
    this.controllers.get(jobId)?.abort()
    this.db.prepare('UPDATE jobs SET state = ?, updated_at = ? WHERE id = ?').run(
      'cancelled',
      new Date().toISOString(),
      jobId
    )
    this.db.prepare("UPDATE job_items SET state = 'cancelled' WHERE job_id = ? AND state IN ('queued','running')").run(jobId)
  }

  retry(jobId: string): void {
    const job = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId) as { kind: string } | undefined
    if (!job) return
    this.db.prepare('UPDATE job_items SET state = ?, error_code = NULL, error_message = NULL WHERE job_id = ? AND state = ?').run(
      'queued',
      jobId,
      'failed'
    )
    this.db.prepare('UPDATE jobs SET state = ?, updated_at = ? WHERE id = ?').run(
      'queued',
      new Date().toISOString(),
      jobId
    )
    const payload = JSON.parse(
      (this.db.prepare('SELECT payload_json FROM jobs WHERE id = ?').get(jobId) as { payload_json: string }).payload_json
    )
    void this.process(jobId, payload)
  }

  private async process(jobId: string, payload: unknown): Promise<void> {
    this.db.prepare('UPDATE jobs SET state = ?, updated_at = ? WHERE id = ?').run(
      'running',
      new Date().toISOString(),
      jobId
    )
    const controller = new AbortController()
    this.controllers.set(jobId, controller)

    const kind = (this.db.prepare('SELECT kind FROM jobs WHERE id = ?').get(jobId) as { kind: string }).kind
    const handler = this.handlers[kind]
    const items = this.db
      .prepare("SELECT * FROM job_items WHERE job_id = ? AND state IN ('queued','running') ORDER BY rowid")
      .all(jobId) as TaskItemRow[]

    let pendingRetry = false
    for (const item of items) {
      if (controller.signal.aborted) break
      this.setItemState(item.id, 'running')
      this.db.prepare('UPDATE job_items SET attempts = attempts + 1 WHERE id = ?').run(item.id)
      try {
        const result = await handler(item, payload, controller.signal)
        if (result.state === 'succeeded') {
          this.setItemState(item.id, 'succeeded')
        } else {
          this.setItemState(item.id, 'failed', result.errorCode, result.errorMessage)
          const attempts = (this.db.prepare('SELECT attempts FROM job_items WHERE id = ?').get(item.id) as { attempts: number }).attempts
          if (result.retryable && attempts < MAX_ATTEMPTS) {
            pendingRetry = true
            this.scheduleRetry(jobId, item.id)
          }
        }
      } catch (err) {
        this.setItemState(item.id, 'failed', 'INTERNAL', err instanceof Error ? err.message : String(err))
      }
      if (controller.signal.aborted) {
        this.setItemState(item.id, 'cancelled')
        break
      }
    }

    if (pendingRetry) return
    this.finalize(jobId)
  }

  private scheduleRetry(jobId: string, itemId: string): void {
    const timer = setTimeout(() => {
      this.db.prepare("UPDATE job_items SET state = 'queued', next_attempt_at = NULL WHERE id = ?").run(itemId)
      const payload = JSON.parse(
        (this.db.prepare('SELECT payload_json FROM jobs WHERE id = ?').get(jobId) as { payload_json: string }).payload_json
      )
      void this.process(jobId, payload)
    }, RETRY_DELAY_MS)
    this.timers.set(itemId, timer)
  }

  private finalize(jobId: string): void {
    const job = this.db.prepare('SELECT state FROM jobs WHERE id = ?').get(jobId) as { state: string }
    if (job.state === 'cancelled') return
    const counts = this.db
      .prepare("SELECT state, COUNT(*) AS c FROM job_items WHERE job_id = ? GROUP BY state")
      .all(jobId) as { state: string; c: number }[]
    const byState = new Map(counts.map((row) => [row.state, row.c]))
    const succeeded = byState.get('succeeded') ?? 0
    const failed = byState.get('failed') ?? 0
    const total = counts.reduce((sum, row) => sum + row.c, 0)
    let state: string
    if (failed === 0 && succeeded === total) state = 'succeeded'
    else if (succeeded > 0) state = 'partial'
    else state = 'failed'
    this.db.prepare('UPDATE jobs SET state = ?, updated_at = ? WHERE id = ?').run(state, new Date().toISOString(), jobId)
  }

  private setItemState(id: string, state: string, errorCode?: string, errorMessage?: string): void {
    this.db
      .prepare('UPDATE job_items SET state = ?, error_code = ?, error_message = ? WHERE id = ?')
      .run(state, errorCode ?? null, errorMessage ?? null, id)
  }
}
