import { sha256 } from '../documents/hash'

export type EmbeddingKind = 'ollama' | 'openai' | 'fake'

export interface EmbeddingConfig {
  kind: EmbeddingKind
  baseUrl: string
  model: string
  apiKey?: string
  dimensions?: number
}

export interface EmbeddingProvider {
  kind: EmbeddingKind
  model: string
  embed(texts: string[], signal: AbortSignal): Promise<number[][]>
}

export class EmbeddingError extends Error {
  readonly code = 'EMBEDDING_UNAVAILABLE'
  readonly retryable = true
  constructor(message: string) {
    super(message)
    this.name = 'EmbeddingError'
  }
}

async function postJson(url: string, body: unknown, headers: Record<string, string>, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal
  })
  if (!response.ok) {
    throw new EmbeddingError(`Embedding 请求失败：HTTP ${response.status} ${response.statusText}`)
  }
  return response.json()
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function createEmbeddingProvider(config: EmbeddingConfig): EmbeddingProvider {
  switch (config.kind) {
    case 'ollama':
      return {
        kind: 'ollama',
        model: config.model,
        async embed(texts, signal) {
          const data = (await postJson(
            `${config.baseUrl.replace(/\/$/, '')}/api/embed`,
            { model: config.model, input: texts.map(normalize) },
            {},
            signal
          )) as { embeddings?: unknown }
          if (!Array.isArray(data.embeddings)) throw new EmbeddingError('Ollama 响应缺少 embeddings')
          return data.embeddings.map((item) => Array.from(item as number[]))
        }
      }
    case 'openai':
      return {
        kind: 'openai',
        model: config.model,
        async embed(texts, signal) {
          const data = (await postJson(
            `${config.baseUrl.replace(/\/$/, '')}/embeddings`,
            { model: config.model, input: texts.map(normalize) },
            config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {},
            signal
          )) as { data?: { embedding: unknown }[] }
          if (!Array.isArray(data.data)) throw new EmbeddingError('OpenAI 兼容响应缺少 data')
          return data.data.map((item) => Array.from(item.embedding as number[]))
        }
      }
    case 'fake':
      return {
        kind: 'fake',
        model: config.model,
        async embed(texts) {
          const dims = config.dimensions ?? 8
          return texts.map((text) => {
            const digest = sha256(normalize(text))
            const vector: number[] = []
            for (let i = 0; i < dims; i += 1) {
              const byte = Number.parseInt(digest.slice((i * 2) % digest.length, ((i * 2) % digest.length) + 2), 16)
              vector.push((byte / 255) * 2 - 1)
            }
            const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0)) || 1
            return vector.map((value) => value / norm)
          })
        }
      }
  }
}
