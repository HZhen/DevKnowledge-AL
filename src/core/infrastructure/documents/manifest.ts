import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

export interface VersionManifest {
  contentHash: string
  sourceUri: string
  parserVersion: string
  fetchedAt: string
  format: string
}

export function writeVersionManifest(dir: string, manifest: VersionManifest): void {
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
}
