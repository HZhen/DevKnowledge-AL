import { z } from 'zod'
export const modelConfigSchema = z.object({
  kind: z.enum(['ollama', 'openai']),
  baseUrl: z.string().trim().url().refine((value) => ['http:', 'https:'].includes(new URL(value).protocol), '服务地址必须是 HTTP 或 HTTPS'),
  model: z.string().trim().min(1, '请填写模型名'),
  apiKey: z.string().optional()
})
