import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { LibraryError } from '../library/errors'

export interface CollectOptions {
  allowPrivate?: boolean
  maxBytes?: number
  timeoutMs?: number
  signal?: AbortSignal
}

const TRACKING_PARAMS = /^(?:utm_|fbclid|gclid|mc_|yclid|igshid|spm$|from$)/i

export function normalizeUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new LibraryError('INVALID_REQUEST', `非法 URL：${raw}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new LibraryError('INVALID_REQUEST', `仅支持 HTTP/HTTPS 地址：${raw}`)
  }
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) url.searchParams.delete(key)
  }
  return url
}

function isPrivateIp(ip: string): boolean {
  if (ip === '::1' || ip === '::' || ip === '0.0.0.0' || ip === '127.0.0.1') return true
  if (ip.startsWith('127.') || ip.startsWith('10.') || ip.startsWith('192.168.')) return true
  if (ip.startsWith('169.254.')) return true
  if (ip.startsWith('172.')) {
    const second = Number.parseInt(ip.split('.')[1] ?? '', 10)
    if (second >= 16 && second <= 31) return true
  }
  const lower = ip.toLowerCase()
  if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) return true
  return false
}

/** 默认拒绝 loopback、私网、link-local、云元数据地址与 DNS 重绑定；allowPrivate 仅测试显式开启。 */
export async function assertPublicUrl(rawUrl: string, options: CollectOptions): Promise<URL> {
  const url = normalizeUrl(rawUrl)
  if (options.allowPrivate) return url

  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (hostname.toLowerCase() === 'metadata.google.internal' || hostname === '169.254.169.254') {
    throw new LibraryError('PERMISSION_DENIED', `拒绝访问云元数据地址：${hostname}`)
  }
  if (isIP(hostname) !== 0) {
    if (isPrivateIp(hostname)) {
      throw new LibraryError('PERMISSION_DENIED', `拒绝访问内网/回环地址：${hostname}`)
    }
    return url
  }

  let addresses: { address: string }[]
  try {
    addresses = await lookup(hostname, { all: true })
  } catch {
    throw new LibraryError('NOT_FOUND', `域名解析失败：${hostname}`)
  }
  if (addresses.length === 0) throw new LibraryError('NOT_FOUND', `域名无解析结果：${hostname}`)
  for (const record of addresses) {
    if (isPrivateIp(record.address)) {
      throw new LibraryError('PERMISSION_DENIED', `域名解析到内网/回环地址，拒绝访问：${hostname} -> ${record.address}`)
    }
  }
  return url
}

export function isAllowedContentType(contentType: string, kind: 'html' | 'any' = 'html'): boolean {
  const mime = contentType.split(';')[0].trim().toLowerCase()
  if (kind === 'html') return mime === 'text/html' || mime === 'application/xhtml+xml'
  return [
    'text/html',
    'application/xhtml+xml',
    'text/plain',
    'text/markdown',
    'application/pdf',
    'application/x-pdf'
  ].includes(mime)
}
