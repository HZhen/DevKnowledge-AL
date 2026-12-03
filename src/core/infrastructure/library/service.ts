import { accessSync, cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { constants } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'
import type { LibraryInfo, LibraryStatus } from '../../../shared/contracts/library'
import { openDatabase } from '../database/db'
import { migrations } from '../database/migrations/001_init'
import { MigrationError, MigrationRunner } from '../database/migrations/runner'
import { LibraryError } from './errors'
import { LibraryLock } from './lock'
import { LibraryLogger } from './logger'
import {
  createLibraryMeta,
  ensureLibraryStructure,
  isLibraryDir,
  readLibraryMeta,
  writeLibraryMeta
} from './meta'
import { CollectionRepository } from '../repositories/collection-repo'
import { JobRepository } from '../repositories/job-repo'
import { LibraryMetaRepository } from '../repositories/library-meta-repo'

function count(db: Database.Database, table: 'documents' | 'tags' | 'collections'): number {
  return (db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c
}

/**
 * Core 进程内的唯一知识库服务：持有 SQLite 连接、库级锁、迁移与备份。
 * 文件系统与数据库写入都由本服务统一排队，Main 只负责目录选择与凭证。
 */
export class LibraryService {
  private db: Database.Database | null = null
  private lock: LibraryLock | null = null
  private dir: string | null = null
  private logger: LibraryLogger | null = null

  get isOpen(): boolean {
    return this.db !== null && this.dir !== null
  }

  get currentDir(): string | null {
    return this.dir
  }

  database(): Database.Database {
    if (!this.db) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    return this.db
  }

  async create(dir: string, options?: { title?: string }): Promise<LibraryInfo> {
    if (existsSync(dir) && isLibraryDir(dir)) {
      throw new LibraryError('LIBRARY_EXISTS', `目录已是知识库：${dir}`)
    }
    mkdirSync(dir, { recursive: true })
    ensureLibraryStructure(dir)
    writeLibraryMeta(dir, createLibraryMeta(options?.title))
    return this.open(dir)
  }

  async open(dir: string): Promise<LibraryInfo> {
    this.close()

    if (!existsSync(dir)) {
      throw new LibraryError('LIBRARY_NOT_FOUND', `目录不存在：${dir}`)
    }
    if (!isLibraryDir(dir)) {
      throw new LibraryError('INVALID_LIBRARY', `目录不是知识库（缺少 library.json）：${dir}`)
    }
    try {
      accessSync(dir, constants.R_OK | constants.W_OK)
    } catch (err) {
      throw new LibraryError(
        'PERMISSION_DENIED',
        `知识库目录不可读写（只读或权限不足）：${dir}（${err instanceof Error ? err.message : err}）`
      )
    }

    const lock = new LibraryLock(dir)
    try {
      lock.acquire()
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code === 'LIBRARY_LOCKED') {
        throw new LibraryError('LIBRARY_LOCKED', err instanceof Error ? err.message : String(err))
      }
      throw new LibraryError('PERMISSION_DENIED', `无法获取知识库写入锁：${err instanceof Error ? err.message : err}`)
    }

    this.lock = lock
    this.dir = dir
    this.logger = new LibraryLogger(dir)

    const dbPath = join(dir, 'knowledge.sqlite')
    const db = openDatabase(dbPath)
    this.db = db

    try {
      await new MigrationRunner(db, migrations).apply(join(dir, 'backups'))
    } catch (err) {
      this.db = openDatabase(dbPath)
      if (err instanceof MigrationError) {
        this.logger.error('migration failed and restored', { backupPath: err.backupPath })
        throw new LibraryError(
          'MIGRATION_FAILED',
          `${err.message}（已从快照恢复到迁移前状态，快照：${err.backupPath}）`
        )
      }
      throw err
    }

    this.logger.info('library opened', { dir })
    this.recoverOrphans(dir, db)
    return this.info()
  }

  /** 目录迁移：关闭连接→复制并校验→打开目标验证。原目录保留。 */
  async migrateTo(target: string): Promise<LibraryInfo> {
    const source = this.dir
    if (!source) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    if (existsSync(target) && readdirSync(target).length > 0) {
      throw new LibraryError('LIBRARY_EXISTS', `目标目录非空：${target}`)
    }
    const sourceMeta = readLibraryMeta(source)
    this.close()

    mkdirSync(target, { recursive: true })
    cpSync(join(source, 'library.json'), join(target, 'library.json'))
    for (const sub of ['content', 'assets']) {
      const from = join(source, sub)
      if (existsSync(from)) cpSync(from, join(target, sub), { recursive: true })
    }
    for (const file of ['knowledge.sqlite', 'knowledge.sqlite-wal', 'knowledge.sqlite-shm']) {
      const from = join(source, file)
      if (existsSync(from)) cpSync(from, join(target, file))
    }

    const targetMeta = readLibraryMeta(target)
    if (targetMeta.libraryId !== sourceMeta.libraryId) {
      throw new LibraryError('INVALID_LIBRARY', '迁移校验失败：目标库 ID 与源库不一致')
    }
    return this.open(target)
  }

  /** 审计并回收孤儿文件，返回清理报告。 */
  audit(): { orphanVersions: string[]; cleanedStaging: number } {
    if (!this.db || !this.dir) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    return this.recoverOrphans(this.dir, this.db)
  }

  /** 启动时回收崩溃遗留的孤儿文件与 staging 临时文件，缺失/未提交内容不伪装成功。 */
  private recoverOrphans(dir: string, db: Database.Database): { orphanVersions: string[]; cleanedStaging: number } {
    const orphanVersions: string[] = []
    const contentRoot = join(dir, 'content')
    if (existsSync(contentRoot)) {
      for (const docEntry of readdirSync(contentRoot, { withFileTypes: true })) {
        if (!docEntry.isDirectory()) continue
        const docDir = join(contentRoot, docEntry.name)
        for (const verEntry of readdirSync(docDir, { withFileTypes: true })) {
          if (!verEntry.isDirectory()) continue
          const exists = db.prepare('SELECT id FROM document_versions WHERE id = ?').get(verEntry.name)
          if (!exists) {
            rmSync(join(docDir, verEntry.name), { recursive: true, force: true })
            orphanVersions.push(`${docEntry.name}/${verEntry.name}`)
            this.logger?.info('recovered orphan version dir', { docId: docEntry.name, versionId: verEntry.name })
          }
        }
        const remaining = readdirSync(docDir)
        if (remaining.length === 0) rmSync(docDir, { recursive: true, force: true })
      }
    }

    const stagingRoot = join(dir, 'staging')
    let cleanedStaging = 0
    if (existsSync(stagingRoot)) {
      for (const entry of readdirSync(stagingRoot)) {
        rmSync(join(stagingRoot, entry), { recursive: true, force: true })
        cleanedStaging += 1
      }
    }
    return { orphanVersions, cleanedStaging }
  }

  close(): void {
    if (this.db) {
      try {
        this.db.close()
      } catch {
        // 已关闭
      }
    }
    this.lock?.release()
    this.db = null
    this.lock = null
    this.dir = null
    this.logger = null
  }

  info(): LibraryInfo {
    if (!this.db || !this.dir) {
      throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    }
    const meta = readLibraryMeta(this.dir)
    const schemaVersion = new MigrationRunner(this.db, migrations).currentVersion()
    return {
      path: this.dir,
      meta,
      counts: {
        documents: count(this.db, 'documents'),
        tags: count(this.db, 'tags'),
        collections: count(this.db, 'collections')
      },
      schemaVersion
    }
  }

  status(): LibraryStatus {
    if (!this.db || !this.dir) return { open: false, info: null }
    return { open: true, info: this.info() }
  }

  async backup(): Promise<string> {
    if (!this.db || !this.dir) {
      throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    }
    const dest = join(this.dir, 'backups', `backup-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`)
    await this.db.backup(dest)
    this.logger?.info('library backed up', { dest })
    return dest
  }

  metaRepository(): LibraryMetaRepository {
    return new LibraryMetaRepository(this.requireDb())
  }

  jobRepository(): JobRepository {
    return new JobRepository(this.requireDb())
  }

  collectionRepository(): CollectionRepository {
    return new CollectionRepository(this.requireDb())
  }

  private requireDb(): Database.Database {
    if (!this.db) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    return this.db
  }
}
