import { homedir } from 'node:os'
import { join } from 'node:path'

export function mcpRuntimeDir(): string {
  if (process.platform === 'win32') {
    return join(process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), 'devknowledge-ai', 'runtime')
  }
  return join(homedir(), '.devknowledge-ai', 'runtime')
}

export function mcpSocketPath(): string {
  return join(mcpRuntimeDir(), 'devknowledge.sock')
}

export function mcpTokenPath(): string {
  return join(mcpRuntimeDir(), 'devknowledge.token')
}
