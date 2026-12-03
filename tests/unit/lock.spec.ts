import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LibraryLock } from '../../src/core/infrastructure/library/lock'

describe('LibraryLock', () => {
  it('同一进程内第二个锁实例应拒绝', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dk-lock-'))
    try {
      const first = new LibraryLock(dir)
      first.acquire()
      const second = new LibraryLock(dir)
      expect(() => second.acquire()).toThrow(/已被其他实例打开/)
      first.release()
      second.acquire()
      second.release()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('崩溃遗留锁（死 PID）可回收', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dk-lock-'))
    try {
      writeFileSync(
        join(dir, '.devknowledge.lock'),
        JSON.stringify({ pid: 999999, token: 'stale', createdAt: 'x' })
      )
      const lock = new LibraryLock(dir)
      lock.acquire()
      lock.release()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
