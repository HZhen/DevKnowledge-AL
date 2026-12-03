import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LibraryError } from '../infrastructure/library/errors'
import type { LibraryService } from '../infrastructure/library/service'

export interface BackupMeta {
  id: string
  createdAt: string
  path: string
}

export class BackupService {
  constructor(private readonly library: LibraryService) {}

  list(): BackupMeta[] {
    const dir = this.library.currentDir
    if (!dir) return []
    const backupsDir = join(dir, 'backups')
    if (!existsSync(backupsDir)) return []
    return readdirSync(backupsDir)
      .map((entry) => join(backupsDir, entry))
      .filter((path) => existsSync(join(path, 'backup-manifest.json')))
      .map((path) => {
        const manifest = JSON.parse(readFileSync(join(path, 'backup-manifest.json'), 'utf8')) as {
          id: string
          createdAt: string
        }
        return { id: manifest.id, createdAt: manifest.createdAt, path }
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  }

  /** 一致备份：先 SQLite backup API 快照，再复制不可变文件与元数据；不含凭证。 */
  async create(): Promise<string> {
    const dir = this.requireDir()
    const id = `backup-${Date.now()}`
    const dest = join(dir, 'backups', id)
    mkdirSync(dest, { recursive: true })
    await this.library.database().backup(join(dest, 'knowledge.sqlite'))
    cpSync(join(dir, 'library.json'), join(dest, 'library.json'))
    for (const sub of ['content', 'assets']) {
      const from = join(dir, sub)
      if (existsSync(from)) cpSync(from, join(dest, sub), { recursive: true })
    }
    writeFileSync(
      join(dest, 'backup-manifest.json'),
      JSON.stringify({ id, createdAt: new Date().toISOString(), version: 1 }, null, 2) + '\n',
      'utf8'
    )
    return dest
  }

  /** 恢复：关闭连接→替换库目录内容→重开并触发回收。 */
  async restore(backupId: string): Promise<void> {
    const dir = this.requireDir()
    const src = join(dir, 'backups', backupId)
    if (!existsSync(join(src, 'backup-manifest.json'))) {
      throw new LibraryError('NOT_FOUND', `备份不存在：${backupId}`)
    }
    this.library.close()

    cpSync(join(src, 'library.json'), join(dir, 'library.json'))
    for (const sub of ['content', 'assets']) {
      rmSync(join(dir, sub), { recursive: true, force: true })
      if (existsSync(join(src, sub))) cpSync(join(src, sub), join(dir, sub), { recursive: true })
    }
    for (const file of ['knowledge.sqlite', 'knowledge.sqlite-wal', 'knowledge.sqlite-shm']) {
      rmSync(join(dir, file), { force: true })
    }
    cpSync(join(src, 'knowledge.sqlite'), join(dir, 'knowledge.sqlite'))
    await this.library.open(dir)
  }

  private requireDir(): string {
    const dir = this.library.currentDir
    if (!dir) throw new LibraryError('LIBRARY_NOT_OPEN', '尚未打开知识库')
    return dir
  }
}
