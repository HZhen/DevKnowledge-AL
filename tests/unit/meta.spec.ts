import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createLibraryMeta,
  ensureLibraryStructure,
  FORMAT_VERSION,
  readLibraryMeta,
  writeLibraryMeta
} from '../../src/core/infrastructure/library/meta'

describe('library meta', () => {
  it('创建后能读回并生成目录结构', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dk-meta-'))
    try {
      ensureLibraryStructure(dir)
      const meta = createLibraryMeta('测试库')
      writeLibraryMeta(dir, meta)
      const read = readLibraryMeta(dir)
      expect(read.libraryId).toBe(meta.libraryId)
      expect(read.formatVersion).toBe(FORMAT_VERSION)
      expect(read.title).toBe('测试库')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('格式版本高于当前支持版本时抛错', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dk-meta-'))
    try {
      writeLibraryMeta(dir, { libraryId: 'x', formatVersion: FORMAT_VERSION + 1, createdAt: 'x' })
      expect(() => readLibraryMeta(dir)).toThrow(/高于当前支持版本/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
