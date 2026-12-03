import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

function redact(input: unknown): unknown {
  if (typeof input !== 'string') return input
  return input.replace(
    /((?:api[_-]?key|token|secret|password|authorization)\s*[:=]\s*)([^\s,;]+)/gi,
    '$1<redacted>'
  )
}

/** 轮转由外部决定，当前只保证脱敏、不记录完整正文与密钥。 */
export class LibraryLogger {
  private readonly file: string

  constructor(dir: string) {
    mkdirSync(join(dir, 'logs'), { recursive: true })
    this.file = join(dir, 'logs', 'app.log')
  }

  info(message: string, extra?: Record<string, unknown>): void {
    this.write('info', message, extra)
  }

  error(message: string, extra?: Record<string, unknown>): void {
    this.write('error', message, extra)
  }

  private write(level: 'info' | 'error', message: string, extra?: Record<string, unknown>): void {
    const line = JSON.stringify({ ts: new Date().toISOString(), level, message, extra: redact(extra) })
    try {
      appendFileSync(this.file, line + '\n', 'utf8')
    } catch {
      // 日志失败不影响主流程
    }
  }
}
