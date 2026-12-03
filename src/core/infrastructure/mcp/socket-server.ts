import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { mcpRuntimeDir, mcpSocketPath, mcpTokenPath } from '../../../shared/runtime'

export type McpHandler = (payload: unknown) => Promise<unknown>

/** Core 本地 socket 服务：MCP bridge 通过随机会话凭证连接，不直接抢占 SQLite。 */
export class McpSocketServer {
  private server: Server | null = null
  private token = ''
  private handlers: Record<string, McpHandler> = {}

  setHandlers(handlers: Record<string, McpHandler>): void {
    this.handlers = handlers
  }

  start(): void {
    const dir = mcpRuntimeDir()
    mkdirSync(dir, { recursive: true })
    this.token = randomBytes(24).toString('hex')
    writeFileSync(mcpTokenPath(), this.token, { mode: 0o600 })
    const socketPath = mcpSocketPath()
    if (existsSync(socketPath)) {
      try {
        unlinkSync(socketPath)
      } catch {
        // 忽略
      }
    }
    this.server = createServer((socket) => this.handleConnection(socket))
    this.server.listen(socketPath)
  }

  stop(): void {
    this.server?.close()
    this.server = null
    for (const path of [mcpSocketPath(), mcpTokenPath()]) {
      try {
        unlinkSync(path)
      } catch {
        // 忽略
      }
    }
  }

  private handleConnection(socket: Socket): void {
    let buffer = ''
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      let index = buffer.indexOf('\n')
      while (index >= 0) {
        const line = buffer.slice(0, index).trim()
        buffer = buffer.slice(index + 1)
        if (line) void this.dispatch(socket, line)
        index = buffer.indexOf('\n')
      }
    })
  }

  private async dispatch(socket: Socket, line: string): Promise<void> {
    let request: { id?: unknown; token?: string; method?: string; payload?: unknown }
    try {
      request = JSON.parse(line) as typeof request
    } catch {
      socket.write(JSON.stringify({ id: null, error: { message: 'bad json' } }) + '\n')
      return
    }
    if (request.token !== this.token) {
      socket.write(JSON.stringify({ id: request.id, error: { message: '未授权：会话凭证无效' } }) + '\n')
      return
    }
    const handler = this.handlers[request.method ?? '']
    if (!handler) {
      socket.write(JSON.stringify({ id: request.id, error: { message: `未知方法：${request.method ?? ''}` } }) + '\n')
      return
    }
    try {
      const result = await handler(request.payload ?? {})
      socket.write(JSON.stringify({ id: request.id, result }) + '\n')
    } catch (err) {
      socket.write(
        JSON.stringify({ id: request.id, error: { message: err instanceof Error ? err.message : String(err) } }) + '\n'
      )
    }
  }
}
