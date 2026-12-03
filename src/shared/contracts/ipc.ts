import { z } from 'zod'

export const IPC_REQUEST = z.object({
  requestId: z.string().min(1),
  method: z.string().min(1),
  payload: z.unknown()
})
export type IpcRequest = z.infer<typeof IPC_REQUEST>

export const IPC_ERROR = z.object({
  code: z.string(),
  message: z.string(),
  retryable: z.boolean()
})
export type IpcError = z.infer<typeof IPC_ERROR>

export const IPC_OK = z.object({ ok: z.literal(true), data: z.unknown() })
export const IPC_FAIL = z.object({ ok: z.literal(false), error: IPC_ERROR })
export const IPC_RESPONSE = z.discriminatedUnion('ok', [IPC_OK, IPC_FAIL])
export type IpcResponse = z.infer<typeof IPC_RESPONSE>
