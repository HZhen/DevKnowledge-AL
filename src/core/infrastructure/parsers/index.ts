import { htmlToMarkdown } from './html'
import { markdownToMarkdown } from './markdown'
import { pdfToMarkdown } from './pdf'
import { textToMarkdown } from './text'
import { LibraryError } from '../library/errors'

export interface ParsedDocument {
  markdown: string
  title: string
  format: 'html' | 'markdown' | 'text' | 'pdf'
}

function extOf(filename?: string): string {
  if (!filename) return ''
  const base = filename.split(/[?#]/)[0]
  return base.includes('.') ? base.slice(base.lastIndexOf('.')).toLowerCase() : ''
}

export async function parseDocument(input: {
  data: Buffer
  filename?: string
  contentType?: string
  sourceUri: string
}): Promise<ParsedDocument> {
  const mime = (input.contentType ?? '').split(';')[0].trim().toLowerCase()
  const ext = extOf(input.filename)

  if (mime === 'application/pdf' || mime === 'application/x-pdf' || ext === '.pdf') {
    const result = await pdfToMarkdown(input.data)
    return { ...result, format: 'pdf' }
  }
  if (ext === '.md' || ext === '.markdown' || mime === 'text/markdown') {
    const result = markdownToMarkdown(input.data.toString('utf8'), input.filename)
    return { ...result, format: 'markdown' }
  }
  if (ext === '.txt' || mime === 'text/plain') {
    const result = textToMarkdown(input.data.toString('utf8'), input.filename)
    return { ...result, format: 'text' }
  }
  if (ext === '.html' || ext === '.htm' || mime === 'text/html' || mime === 'application/xhtml+xml') {
    const result = htmlToMarkdown(input.data.toString('utf8'), input.sourceUri)
    return { ...result, format: 'html' }
  }

  throw new LibraryError('INVALID_REQUEST', `不支持的文件类型：${input.filename ?? mime ?? '未知'}`)
}
