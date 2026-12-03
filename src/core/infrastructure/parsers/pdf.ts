import { LibraryError } from '../library/errors'

export class NeedsOcrError extends Error {
  readonly code = 'NEEDS_OCR'
  constructor() {
    super('PDF 无文本层，需要 OCR（V1 不支持）')
    this.name = 'NeedsOcrError'
  }
}

async function extractText(data: Buffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const document = await pdfjs.getDocument({
    data: new Uint8Array(data),
    useSystemFonts: true,
    disableFontFace: true
  }).promise

  const pages: string[] = []
  for (let i = 1; i <= document.numPages; i += 1) {
    const page = await document.getPage(i)
    const content = await page.getTextContent()
    const pageText = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join('\n')
    pages.push(pageText)
  }
  const proxy = document as unknown as { destroy?: () => Promise<void>; cleanup?: () => Promise<void> }
  try {
    if (typeof proxy.destroy === 'function') await proxy.destroy()
    else if (typeof proxy.cleanup === 'function') await proxy.cleanup()
  } catch {
    // 清理失败不影响文本提取结果
  }
  return pages.join('\n\n').trim()
}

export async function pdfToMarkdown(data: Buffer): Promise<{ markdown: string; title: string }> {
  let text: string
  try {
    text = await extractText(data)
  } catch (err) {
    throw new LibraryError('INVALID_REQUEST', `PDF 解析失败：${err instanceof Error ? err.message : err}`)
  }
  if (!text) throw new NeedsOcrError()
  const lines = text.split('\n').map((line) => line.replace(/\s+$/, ''))
  const title = lines.find((line) => line.trim().length > 0)?.trim() || 'PDF 文档'
  return { markdown: lines.join('\n'), title }
}
