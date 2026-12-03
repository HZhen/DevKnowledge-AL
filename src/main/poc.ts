import { probeBrowser } from '../core/infrastructure/collectors/browser'
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../core/infrastructure/database/db'
import { migrations } from '../core/infrastructure/database/migrations/001_init'
import { MigrationRunner } from '../core/infrastructure/database/migrations/runner'
import { runDatabaseSelfTest } from '../core/infrastructure/database/self-test'
import { LibraryService } from '../core/infrastructure/library/service'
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

async function runM1Poc(): Promise<unknown> {
  const base = mkdtempSync(join(tmpdir(), 'devknowledge-m1-'))
  const results = {
    create: {} as { ok: boolean; formatVersion: number; schemaVersion: number },
    restart: {} as { value: string | null; schemaVersion: number },
    lock: {} as { code: string },
    staleRecovery: {} as { ok: boolean },
    readonly: {} as { rejected: boolean; code: string },
    migrationRestore: {} as { failed: boolean; schemaVersionAfterRestore: number; message: string }
  }
  try {
    const service = new LibraryService()

    // 1. 创建
    const libDir = join(base, 'lib')
    const created = await service.create(libDir, { title: 'M1 PoC' })
    results.create = {
      ok: Boolean(created.meta.libraryId),
      formatVersion: created.meta.formatVersion,
      schemaVersion: created.schemaVersion
    }

    // 2. 持久化 + 重启
    service.metaRepository().set('m1.key', 'm1.value')
    service.close()
    await service.open(libDir)
    results.restart = {
      value: service.metaRepository().get('m1.key'),
      schemaVersion: service.info().schemaVersion
    }

    // 3. 双实例锁
    const second = new LibraryService()
    let lockCode = ''
    try {
      await second.open(libDir)
    } catch (err) {
      lockCode = (err as { code?: string }).code ?? ''
    }
    results.lock = { code: lockCode }
    second.close()

    // 4. 崩溃遗留锁回收
    service.close()
    writeFileSync(
      join(libDir, '.devknowledge.lock'),
      JSON.stringify({ pid: 999999, token: 'stale', createdAt: '2000-01-01T00:00:00.000Z' })
    )
    await service.open(libDir)
    results.staleRecovery = { ok: service.isOpen }
    service.close()

    // 5. 只读目录
    const roDir = join(base, 'ro')
    await service.create(roDir)
    service.close()
    chmodSync(roDir, 0o555)
    let readonlyCode = ''
    try {
      await service.open(roDir)
    } catch (err) {
      readonlyCode = (err as { code?: string }).code ?? ''
    }
    chmodSync(roDir, 0o755)
    results.readonly = { rejected: readonlyCode === 'PERMISSION_DENIED', code: readonlyCode }

    // 6. 迁移失败快照恢复
    const mgDir = join(base, 'mg')
    await service.create(mgDir)
    service.close()
    const db = openDatabase(join(mgDir, 'knowledge.sqlite'))
    const badMigration = {
      version: 999,
      name: 'bad',
      sql: 'CREATE TABLE partially_created (id INTEGER); THIS IS NOT VALID SQL'
    }
    const runner = new MigrationRunner(db, [...migrations, badMigration])
    let migError = ''
    try {
      await runner.apply(join(mgDir, 'backups'))
    } catch (err) {
      migError = err instanceof Error ? err.message : String(err)
    }
    try {
      db.close()
    } catch {
      // 失败时 runner 已关闭
    }
    await service.open(mgDir)
    results.migrationRestore = {
      failed: migError.length > 0,
      schemaVersionAfterRestore: service.info().schemaVersion,
      message: migError.slice(0, 160)
    }
    service.close()

    const allOk =
      results.create.ok === true &&
      results.restart.value === 'm1.value' &&
      results.lock.code === 'LIBRARY_LOCKED' &&
      results.staleRecovery.ok === true &&
      results.readonly.rejected === true &&
      results.migrationRestore.failed === true &&
      results.migrationRestore.schemaVersionAfterRestore === 1

    return { module: 'm1', ok: allOk, results }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}

export async function runPoc(mode: string): Promise<unknown> {
  if (mode === 'db') return runDbPoc()
  if (mode === 'tokenizer') return runTokenizerPoc()
  if (mode === 'browser') return runBrowserPoc()
  if (mode === 'm1') return runM1Poc()
  if (mode === 'all') {
    return {
      db: runDbPoc(),
      tokenizer: runTokenizerPoc(),
      browser: await runBrowserPoc(),
      m1: await runM1Poc()
    }
  }
  throw new Error(`unknown poc mode: ${mode}`)
}
