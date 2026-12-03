import { existsSync, readFileSync } from 'node:fs'
import { connect } from 'node:net'
import { mcpSocketPath, mcpTokenPath } from '../shared/runtime'

export interface RuntimeInfo {
  socketPath: string
  token: string
}

export function readRuntimeInfo(): RuntimeInfo {
  if (!existsSync(mcpSocketPath()) || !existsSync(mcpTokenPath())) {
    throw new Error('桌面应用未运行或知识库未打开，请先启动 DevKnowledge AI 并打开知识库')
  }
  return {
    socketPath: mcpSocketPath(),
    token: readFileSync(mcpTokenPath(), 'utf8').trim()
  }
}

export const MCP_TOOL_DEFS = [
  {
    name: 'search_knowledge',
    description: '检索当前知识库，返回标题、命中片段、分数、documentId、versionId、chunkId、来源',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        mode: { type: 'string', enum: ['keyword', 'vector', 'hybrid'] },
        limit: { type: 'number' },
        collectionId: { type: 'string' }
      },
      required: ['query']
    }
  },
  {
    name: 'read_document',
    description: '读取文档的有界正文片段与元数据',
    inputSchema: {
      type: 'object',
      properties: {
        documentId: { type: 'string' },
        versionId: { type: 'string' },
        offset: { type: 'number' },
        limit: { type: 'number' }
      },
      required: ['documentId']
    }
  },
  {
    name: 'get_chunks',
    description: '按 chunkId 获取原文片段与定位（最多 20 个）',
    inputSchema: {
      type: 'object',
      properties: { chunkIds: { type: 'array', items: { type: 'number' } } },
      required: ['chunkIds']
    }
  },
  {
    name: 'list_collections',
    description: '列出集合 ID 与名称',
    inputSchema: { type: 'object', properties: {} }
  }
] as const

export function callCore(method: string, payload: unknown, info: RuntimeInfo): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = connect(info.socketPath)
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    let buffer = ''
    let settled = false
    const finish = (error?: Error, result?: unknown): void => {
      if (settled) return
      settled = true
      socket.end()
      if (error) reject(error)
      else resolve(result)
    }

    socket.on('connect', () => {
      socket.write(JSON.stringify({ id, token: info.token, method, payload }) + '\n')
    })
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      const index = buffer.indexOf('\n')
      if (index < 0) return
      const line = buffer.slice(0, index).trim()
      try {
        const message = JSON.parse(line) as { id?: string; result?: unknown; error?: { message: string } }
        if (message.id !== id) return
        if (message.error) finish(new Error(message.error.message))
        else finish(undefined, message.result)
      } catch {
        finish(new Error('响应解析失败'))
      }
    })
    socket.on('error', (err) => finish(new Error(`无法连接桌面应用：${err.message}`)))
    setTimeout(() => finish(new Error('请求超时')), 10000)
  })
}
