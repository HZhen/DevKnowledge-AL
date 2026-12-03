import { defineStore } from 'pinia'

export interface TaskItemShape {
  id: string
  job_id: string
  item_key: string
  state: string
  attempts: number
  error_message: string | null
}

export interface TaskJobShape {
  id: string
  kind: string
  state: string
  created_at: string
}

export const useTasksStore = defineStore('tasks', {
  state: () => ({
    jobs: [] as TaskJobShape[],
    items: [] as TaskItemShape[],
    loading: false
  }),
  actions: {
    async load(): Promise<void> {
      this.loading = true
      try {
        const data = (await window.api.task.list()) as { jobs: TaskJobShape[]; items: TaskItemShape[] }
        this.jobs = data.jobs
        this.items = data.items
      } finally {
        this.loading = false
      }
    },
    async cancel(jobId: string): Promise<void> {
      await window.api.task.cancel(jobId)
      await this.load()
    },
    async retry(jobId: string): Promise<void> {
      await window.api.task.retry(jobId)
      await this.load()
    }
  }
})
