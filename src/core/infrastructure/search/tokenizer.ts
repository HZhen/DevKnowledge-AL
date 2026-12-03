import { Segment, useDefault } from 'segmentit'

type SegmentItem = string | { w: string }
type Segmenter = ReturnType<typeof useDefault>

let seg: Segmenter | null = null

function getSeg(): Segmenter {
  if (!seg) seg = useDefault(new Segment())
  return seg
}

function toWords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  return raw
    .map((it): string => {
      if (typeof it === 'string') return it
      if (it && typeof it === 'object' && 'w' in it) return String((it as SegmentItem & { w: string }).w)
      return String(it)
    })
    .filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
}

function segmentChinese(text: string): string[] {
  try {
    return toWords(getSeg().doSegment(text, { simple: true }))
  } catch {
    try {
      return toWords(getSeg().doSegment(text))
    } catch {
      return text.length > 0 ? [text] : []
    }
  }
}

const CJK_RE = /[\u3400-\u9fff]+/g
const IDENT_RE = /[A-Za-z_][A-Za-z0-9_]*|[0-9]+(?:\.[0-9]+)*/g
const PATH_RE = /[A-Za-z0-9_]+(?:[/.-][A-Za-z0-9_]+)+/g

/** 把 camelCase / snake_case / 数字边界拆成子词，统一小写。 */
export function splitIdentifier(word: string): string[] {
  return word
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([A-Za-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((p) => p.toLowerCase())
}

/**
 * 文档与查询必须经过同一套分词：中文分词 + 英文小写 + 标识符拆分，
 * 并保留 VueRouter、useEffect、错误码、路径等原词。
 */
export function tokenize(text: string): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  const push = (t: string): void => {
    if (t && !seen.has(t)) {
      seen.add(t)
      out.push(t)
    }
  }

  for (const m of text.matchAll(CJK_RE)) {
    for (const w of segmentChinese(m[0])) push(w)
  }

  for (const m of text.matchAll(IDENT_RE)) {
    const word = m[0]
    push(word.toLowerCase())
    for (const p of splitIdentifier(word)) push(p)
  }

  for (const m of text.matchAll(PATH_RE)) {
    push(m[0].toLowerCase())
  }

  return out
}
