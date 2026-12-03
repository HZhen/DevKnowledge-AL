import type Database from 'better-sqlite3'

export class AssetRepository {
  constructor(private readonly db: Database.Database) {}

  upsert(hash: string, relativePath: string, mime: string, byteSize: number): void {
    this.db
      .prepare(
        'INSERT INTO assets (hash, relative_path, mime, byte_size) VALUES (?, ?, ?, ?) ON CONFLICT(hash) DO NOTHING'
      )
      .run(hash, relativePath, mime, byteSize)
  }

  link(versionId: string, assetHash: string, originalUrl: string): void {
    this.db
      .prepare(
        'INSERT OR IGNORE INTO version_assets (version_id, asset_hash, original_url) VALUES (?, ?, ?)'
      )
      .run(versionId, assetHash, originalUrl)
  }
}
