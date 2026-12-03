import { defineStore } from 'pinia'

export const useAppStore = defineStore('app', {
  state: () => ({
    platform: window.api?.platform ?? 'unknown',
    health: null as unknown,
    healthLoading: false,
    healthError: ''
  }),
  actions: {
    async checkHealth(): Promise<void> {
      this.healthLoading = true
      this.healthError = ''
      try {
        this.health = await window.api.coreHealth()
      } catch (err) {
        this.healthError = err instanceof Error ? err.message : String(err)
        this.health = null
      } finally {
        this.healthLoading = false
      }
    }
  }
})
