import { JSDOM } from 'jsdom'
import { Readability } from '@mozilla/readability'
import TurndownService from 'turndown'

export function htmlToMarkdown(html: string, url: string): { markdown: string; title: string } {
  const dom = new JSDOM(html, { url })
  const document = dom.window.document

  let article: { content?: string | null; title?: string | null } | null = null
  try {
    const languageClasses = new Set<string>()
    for (const code of document.querySelectorAll('pre code[class]')) {
      for (const cls of code.classList) {
        if (/^language-/.test(cls)) languageClasses.add(cls)
      }
    }
    article = new Readability(document.cloneNode(true) as Document, {
      classesToPreserve: [...languageClasses]
    }).parse()
  } catch {
    article = null
  }

  const contentHtml = article?.content || document.body?.innerHTML || ''
  const title = (article?.title || document.title || url).trim()

  const turndown = new TurndownService({ codeBlockStyle: 'fenced', headingStyle: 'atx', bulletListMarker: '-' })
  const markdown = turndown.turndown(contentHtml).trim()

  return { markdown, title }
}
