export interface Chunk {
  headingPath: string
  content: string
  startChar: number
  endChar: number
}

function estimateTokens(text: string): number {
  const cjk = (text.match(/[\u3400-\u9fff]/g) ?? []).length
  return Math.max(1, Math.ceil((text.length - cjk) / 4 + cjk))
}

/** 按标题/段落分块，保留代码块；超过目标长度时按段落合并并带重叠。 */
export function chunkMarkdown(
  markdown: string,
  options: { maxChars?: number; overlapChars?: number } = {}
): Chunk[] {
  const maxChars = options.maxChars ?? 1500
  const overlapChars = options.overlapChars ?? 200

  const codeBlocks: string[] = []
  const protectedMd = markdown.replace(/```[^\n]*\n[\s\S]*?```/g, (match) => {
    codeBlocks.push(match)
    return `\n\n@@CODEBLOCK${codeBlocks.length - 1}@@\n\n`
  })

  const paragraphs = protectedMd
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => p.replace(/@@CODEBLOCK(\d+)@@/g, (_, i: string) => codeBlocks[Number(i)] ?? ''))

  const chunks: Chunk[] = []
  let buffer = ''
  let headingPath = ''
  let offset = 0

  for (const paragraph of paragraphs) {
    const headingMatch = paragraph.match(/^#{1,6}\s+(.+)$/m)
    if (headingMatch) headingPath = headingMatch[1].trim()

    if (buffer && buffer.length + paragraph.length + 1 > maxChars) {
      chunks.push({ headingPath, content: buffer.trimEnd(), startChar: offset, endChar: offset + buffer.length })
      const overlap = buffer.slice(-overlapChars)
      offset += buffer.length - overlap.length
      buffer = overlap.replace(/^\S+\s*/, '') + '\n\n' + paragraph
      continue
    }
    buffer += (buffer ? '\n\n' : '') + paragraph
  }

  if (buffer.trim()) {
    chunks.push({ headingPath, content: buffer.trimEnd(), startChar: offset, endChar: offset + buffer.length })
  }

  return chunks
}

export function tokenCount(text: string): number {
  return estimateTokens(text)
}
