import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { LibraryMeta } from '../../../shared/contracts/library'
import { LibraryError } from './errors'

export const LIBRARY_FILENAME = 'library.json'
export const FORMAT_VERSION = 1
export const LIBRARY_DIRS = ['content', 'assets', 'staging', 'backups', 'logs'] as const

export function libraryFile(dir: string): string {
  return join(dir, LIBRARY_FILENAME)
}

export function isLibraryDir(dir: string): boolean {
  return existsSync(libraryFile(dir))
}

export function ensureLibraryStructure(dir: string): void {
  for (const sub of LIBRARY_DIRS) mkdirSync(join(dir, sub), { recursive: true })
}

export function createLibraryMeta(title?: string): LibraryMeta {
  const meta: LibraryMeta = {
    libraryId: randomUUID(),
    formatVersion: FORMAT_VERSION,
    createdAt: new Date().toISOString()
  }
  if (title) meta.title = title
  return meta
}

export function writeLibraryMeta(dir: string, meta: LibraryMeta): void {
  writeFileSync(libraryFile(dir), JSON.stringify(meta, null, 2) + '\n', 'utf8')
}

export function readLibraryMeta(dir: string): LibraryMeta {
  const file = libraryFile(dir)
  if (!existsSync(file)) {
    throw new LibraryError('LIBRARY_NOT_FOUND', `目录不是知识库（缺少 ${LIBRARY_FILENAME}）：${dir}`)
  }
  let raw: string
  try {
    raw = readFileSync(file, 'utf8')
  } catch (err) {
    throw new LibraryError('PERMISSION_DENIED', `无法读取 ${file}：${err instanceof Error ? err.message : err}`)
  }
  let meta: LibraryMeta
  try {
    meta = JSON.parse(raw) as LibraryMeta
  } catch {
    throw new LibraryError('INVALID_LIBRARY', `${LIBRARY_FILENAME} 不是合法 JSON：${file}`)
  }
  if (!meta.libraryId || typeof meta.formatVersion !== 'number') {
    throw new LibraryError('INVALID_LIBRARY', `${LIBRARY_FILENAME} 缺少 libraryId 或 formatVersion`)
  }
  if (meta.formatVersion > FORMAT_VERSION) {
    throw new LibraryError('INVALID_LIBRARY', `知识库格式版本 ${meta.formatVersion} 高于当前支持版本 ${FORMAT_VERSION}`)
  }
  return meta
}
