import { mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { Migration } from './001_init'

export class MigrationError extends Error {
  readonly code = 'MIGRATION_FAILED'
  readonly backupPath: string

  constructor(message: string, backupPath: string) {
    super(message)
    this.name = 'MigrationError'
    this.backupPath = backupPath
  }
}

export class MigrationRunner {
  constructor(
    private readonly db: Database.Database,
    private readonly migrations: Migration[]
  ) {
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)'
    )
  }

  currentVersion(): number {
    const row = this.db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get() as {
      v: number | null
    }
    return row.v ?? 0
  }

  pending(): Migration[] {
    const current = this.currentVersion()
    return this.migrations.filter((m) => m.version > current).sort((a, b) => a.version - b.version)
  }

  /**
   * 迁移前用 SQLite backup API 生成一致快照；任一步失败即从快照恢复并抛出，
   * 不直接复制正在写入的 sqlite 文件（避免遗漏 WAL）。
   */
  async apply(backupsDir: string): Promise<{ applied: number; backupPath?: string }> {
    const pending = this.pending()
    if (pending.length === 0) return { applied: 0 }

    mkdirSync(backupsDir, { recursive: true })
    const backupPath = join(backupsDir, `pre-migration-${pending[0].version}-${Date.now()}.sqlite`)
    await this.db.backup(backupPath)

    for (const migration of pending) {
      try {
        this.db.exec(migration.sql)
        this.db
          .prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)')
          .run(migration.version, new Date().toISOString())
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        await this.restore(backupPath)
        throw new MigrationError(`迁移 v${migration.version}（${migration.name}）失败：${message}`, backupPath)
      }
    }

    return { applied: pending.length, backupPath }
  }

  private async restore(backupPath: string): Promise<void> {
    const dbPath = this.db.name
    this.db.close()
    for (const p of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
      rmSync(p, { force: true })
    }
    const source = new Database(backupPath, { readonly: true })
    try {
      await source.backup(dbPath)
    } finally {
      source.close()
    }
  }
}
