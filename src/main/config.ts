import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export type ThemeSetting = 'light' | 'dark' | 'system'

export interface AppConfig {
  recentLibraries: string[]
  theme: ThemeSetting
}

const DEFAULT_CONFIG: AppConfig = { recentLibraries: [], theme: 'system' }

export class AppConfigStore {
  private readonly file: string
  private data: AppConfig

  constructor() {
    this.file = join(app.getPath('userData'), 'config.json')
    this.data = this.load()
  }

  getRecentLibraries(): string[] {
    return [...this.data.recentLibraries]
  }

  addRecentLibrary(path: string): string[] {
    this.data.recentLibraries = [path, ...this.data.recentLibraries.filter((p) => p !== path)].slice(0, 10)
    this.save()
    return this.getRecentLibraries()
  }

  getTheme(): ThemeSetting {
    return this.data.theme
  }

  setTheme(theme: ThemeSetting): ThemeSetting {
    this.data.theme = theme
    this.save()
    return theme
  }

  private load(): AppConfig {
    if (!existsSync(this.file)) return { ...DEFAULT_CONFIG }
    try {
      const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Partial<AppConfig>
      return {
        recentLibraries: Array.isArray(parsed.recentLibraries) ? parsed.recentLibraries : [],
        theme: parsed.theme ?? 'system'
      }
    } catch {
      return { ...DEFAULT_CONFIG }
    }
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8')
    } catch {
      // 配置写失败不阻断
    }
  }
}
