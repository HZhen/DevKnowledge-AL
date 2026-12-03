import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** 凭证只存加密后内容；系统加密不可用时仅会话内保存，绝不回退明文落盘。 */
export class CredentialStore {
  private readonly file: string
  private readonly session = new Map<string, string>()
  private persisted: Record<string, string> = {}
  private loaded = false
  private ready: Promise<'encrypted' | 'session-only'> | null = null

  constructor() {
    this.file = join(app.getPath('userData'), 'credentials.json')
  }

  availability(): Promise<'encrypted' | 'session-only'> {
    return this.mode()
  }

  async has(key: string): Promise<boolean> {
    if ((await this.mode()) === 'encrypted') {
      this.loadPersisted()
      return key in this.persisted
    }
    return this.session.has(key)
  }

  async set(key: string, value: string): Promise<void> {
    if ((await this.mode()) === 'encrypted') {
      this.loadPersisted()
      this.persisted[key] = safeStorage.encryptString(value).toString('base64')
      this.savePersisted()
      return
    }
    this.session.set(key, value)
  }

  async get(key: string): Promise<string | null> {
    if ((await this.mode()) === 'encrypted') {
      this.loadPersisted()
      const encrypted = this.persisted[key]
      if (!encrypted) return null
      try {
        return safeStorage.decryptString(Buffer.from(encrypted, 'base64'))
      } catch {
        return null
      }
    }
    return this.session.get(key) ?? null
  }

  async delete(key: string): Promise<void> {
    if ((await this.mode()) === 'encrypted') {
      this.loadPersisted()
      delete this.persisted[key]
      this.savePersisted()
      return
    }
    this.session.delete(key)
  }

  private loadPersisted(): void {
    if (this.loaded) return
    this.loaded = true
    if (!existsSync(this.file)) return
    try {
      this.persisted = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, string>
    } catch {
      this.persisted = {}
    }
  }

  private mode(): Promise<'encrypted' | 'session-only'> {
    if (!this.ready) {
      this.ready = (async () => {
        const available =
          typeof safeStorage.isAsyncEncryptionAvailable === 'function'
            ? await safeStorage.isAsyncEncryptionAvailable()
            : safeStorage.isEncryptionAvailable()
        return available ? 'encrypted' : 'session-only'
      })()
    }
    return this.ready
  }

  private savePersisted(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.persisted), 'utf8')
    } catch {
      // 写失败不阻断，凭证仅在会话内可用
    }
  }
}
