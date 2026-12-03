import type { ErrorCode } from '../../../shared/errors'

export class LibraryError extends Error {
  readonly code: ErrorCode
  readonly retryable: boolean

  constructor(code: ErrorCode, message: string, retryable = false) {
    super(message)
    this.name = 'LibraryError'
    this.code = code
    this.retryable = retryable
  }
}
