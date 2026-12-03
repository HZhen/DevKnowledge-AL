import { assertPublicUrl, isAllowedContentType, type CollectOptions } from './policy'
import { LibraryError } from '../library/errors'

export interface CollectResult {
  html: string
  finalUrl: string
  contentType: string
  etag?: string
  lastModified?: string
  status: number
}

const DEFAULT_MAX_BYTES = 10 * 1024 * 1024
const DEFAULT_TIMEOUT_MS = 30_000

export async function collectHttp(rawUrl: string, options: CollectOptions = {}): Promise<CollectResult> {
  const url = await assertPublicUrl(rawUrl, options)
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onAbort = (): void => controller.abort()
  options.signal?.addEventListener('abort', onAbort)

  try {
    const response = await fetch(url.toString(), {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'DevKnowledgeAI/0.1 (local knowledge base)' }
    })

    await assertPublicUrl(response.url || url.toString(), options)
    if (!response.ok) {
      throw new LibraryError('NOT_FOUND', `HTTP ${response.status}：${response.url}`, response.status >= 500)
    }
    const contentType = response.headers.get('content-type') ?? 'text/html'
    if (!isAllowedContentType(contentType, 'html')) {
      throw new LibraryError('INVALID_REQUEST', `不支持的内容类型：${contentType}`)
    }
    const length = Number(response.headers.get('content-length') ?? '0')
    if (length > maxBytes) {
      throw new LibraryError('INVALID_REQUEST', `响应过大：${length} 字节（上限 ${maxBytes}）`)
    }

    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.length > maxBytes) {
      throw new LibraryError('INVALID_REQUEST', `响应过大：${buffer.length} 字节（上限 ${maxBytes}）`)
    }

    return {
      html: buffer.toString('utf8'),
      finalUrl: response.url,
      contentType,
      etag: response.headers.get('etag') ?? undefined,
      lastModified: response.headers.get('last-modified') ?? undefined,
      status: response.status
    }
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', onAbort)
  }
}
