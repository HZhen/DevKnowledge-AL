import { defineStore } from 'pinia'

type Theme = 'light' | 'dark' | 'system'

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    theme: 'system' as Theme,
    credentialMode: 'session-only' as 'encrypted' | 'session-only'
  }),
  actions: {
    async init(): Promise<void> {
      this.theme = await window.api.theme.get()
      this.credentialMode = await window.api.credential.availability()
      this.applyTheme()
    },
    applyTheme(): void {
      const dark =
        this.theme === 'dark' ||
        (this.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      document.documentElement.classList.toggle('dark', dark)
    },
    async setTheme(theme: Theme): Promise<void> {
      this.theme = await window.api.theme.set(theme)
      this.applyTheme()
    }
  }
})
