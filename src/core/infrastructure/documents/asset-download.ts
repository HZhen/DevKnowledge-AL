import { JSDOM } from 'jsdom'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from './hash'
import { assertPublicUrl, type CollectOptions } from '../collectors/policy'

const ALLOWED_IMAGE: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp'
}

const MAX_IMAGE_BYTES = 20 * 1024 * 1024

export interface DownloadedAsset {
  hash: string
  relativePath: string
  mime: string
  byteSize: number
  originalUrl: string
}

/** 下载页面图片附件（仅批准 MIME），按内容 hash 去重存储到 assets/。 */
export async function downloadImages(
  html: string,
  baseUrl: string,
  assetsDir: string,
  options: CollectOptions
): Promise<{ rewrites: { from: string; to: string }[]; assets: DownloadedAsset[] }> {
  const dom = new JSDOM(html, { url: baseUrl })
  const sources = new Set<string>()
  for (const img of dom.window.document.querySelectorAll('img[src]')) {
    try {
      sources.add(new URL(img.getAttribute('src') as string, baseUrl).toString())
    } catch {
      // 忽略非法 src
    }
  }

  const rewrites: { from: string; to: string }[] = []
  const assets: DownloadedAsset[] = []
  for (const source of sources) {
    try {
      const url = await assertPublicUrl(source, options)
      const response = await fetch(url.toString(), { redirect: 'follow' })
      if (!response.ok) continue
      const mime = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
      const ext = ALLOWED_IMAGE[mime]
      if (!ext) continue
      const buffer = Buffer.from(await response.arrayBuffer())
      if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) continue
      const hash = sha256(buffer)
      const relativePath = `${hash}${ext}`
      writeFileSync(join(assetsDir, relativePath), buffer)
      assets.push({ hash, relativePath: `assets/${relativePath}`, mime, byteSize: buffer.length, originalUrl: source })
      rewrites.push({ from: source, to: `../../../assets/${relativePath}` })
    } catch {
      continue
    }
  }
  return { rewrites, assets }
}

export function applyRewrites(markdown: string, rewrites: { from: string; to: string }[]): string {
  let out = markdown
  for (const rewrite of rewrites) {
    out = out.split(rewrite.from).join(rewrite.to)
  }
  return out
}
