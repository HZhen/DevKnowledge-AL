import { closeSync, openSync, readFileSync, unlinkSync, writeSync } from 'node:fs'
import { join } from 'node:path'

interface LockInfo {
  pid: number
  token: string
  createdAt: string
}

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/**
 * 库级单写入锁：独占创建锁文件。崩溃遗留的锁通过 PID 存活性判断后回收，
 * 不只依赖 Electron 的 UI 单实例锁。
 */
export class LibraryLock {
  private readonly path: string
  private readonly token: string
  private held = false

  constructor(dir: string) {
    this.path = join(dir, '.devknowledge.lock')
    this.token = `${process.pid}-${Date.now()}`
  }

  acquire(): void {
    try {
      const fd = openSync(this.path, 'wx')
      const info: LockInfo = { pid: process.pid, token: this.token, createdAt: new Date().toISOString() }
      writeSync(fd, JSON.stringify(info))
      closeSync(fd)
      this.held = true
      return
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      const stale = this.readInfo()
      if (stale && !isPidAlive(stale.pid)) {
        try {
          unlinkSync(this.path)
        } catch {
          // 另一实例可能刚接手，重新尝试
        }
        return this.acquire()
      }
      const owner = stale ?? { pid: -1, token: '', createdAt: '' }
      const message = `知识库已被其他实例打开（pid=${owner.pid}，创建于 ${owner.createdAt}）`
      const error = new Error(message) as Error & { code: string; owner: LockInfo }
      error.code = 'LIBRARY_LOCKED'
      error.owner = owner
      throw error
    }
  }

  release(): void {
    if (!this.held) return
    try {
      const info = this.readInfo()
      if (info && info.token === this.token) unlinkSync(this.path)
    } catch {
      // 忽略释放失败
    }
    this.held = false
  }

  private readInfo(): LockInfo | null {
    try {
      return JSON.parse(readFileSync(this.path, 'utf8')) as LockInfo
    } catch {
      return null
    }
  }
}
