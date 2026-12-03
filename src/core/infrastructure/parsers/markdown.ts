export function markdownToMarkdown(text: string, fallbackTitle = 'Markdown 文档'): { markdown: string; title: string } {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  const firstHeading = normalized.match(/^#{1,6}\s+(.+)$/m)?.[1]
  const firstLine = normalized.split('\n').find((line) => line.trim().length > 0)
  const title = (firstHeading ?? firstLine ?? fallbackTitle).trim()
  return { markdown: normalized, title }
}
