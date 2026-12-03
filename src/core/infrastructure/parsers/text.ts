export function textToMarkdown(text: string, fallbackTitle = '文本文件'): { markdown: string; title: string } {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  const title = normalized.split('\n').find((line) => line.trim().length > 0)?.trim() || fallbackTitle
  return { markdown: normalized, title }
}
