import { probeBrowser } from '../core/infrastructure/collectors/browser'
import { openDatabase } from '../core/infrastructure/database/db'
import { runDatabaseSelfTest } from '../core/infrastructure/database/self-test'
import { qaSamples, runQaEval } from '../core/infrastructure/search/qa-samples'
import { tokenize } from '../core/infrastructure/search/tokenizer'

function runDbPoc(): unknown {
  const report = runDatabaseSelfTest()
  const ok =
    report.migrationsApplied > 0 &&
    report.fts.hits > 0 &&
    report.vec.knn.length > 0 &&
    report.restart.ftsHits > 0 &&
    report.restart.vecRows > 0
  return { module: 'db', ok, report }
}

function runTokenizerPoc(): unknown {
  const texts = ['中文分词与全文检索', 'VueRouter beforeEach', 'useEffect', 'E11000 唯一索引冲突', '/api/v1/users']
  const tokenized = texts.map((text) => ({ text, tokens: tokenize(text) }))
  const qa = runQaEval(() => openDatabase(':memory:'))
  return { module: 'tokenizer', ok: qa.passed === qa.total, tokenized, qa, sampleCount: qaSamples.length }
}

async function runBrowserPoc(): Promise<unknown> {
  const result = await probeBrowser()
  return { module: 'browser', ok: result.ok, result }
}

export async function runPoc(mode: string): Promise<unknown> {
  if (mode === 'db') return runDbPoc()
  if (mode === 'tokenizer') return runTokenizerPoc()
  if (mode === 'browser') return runBrowserPoc()
  if (mode === 'all') {
    return {
      db: runDbPoc(),
      tokenizer: runTokenizerPoc(),
      browser: await runBrowserPoc()
    }
  }
  throw new Error(`unknown poc mode: ${mode}`)
}
