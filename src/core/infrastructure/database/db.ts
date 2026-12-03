import Database from 'better-sqlite3'
import * as sqliteVec from 'sqlite-vec'

/**
 * 打开知识库数据库。只允许 Core 进程调用；所有写操作在此连接上统一排队。
 * 生产打包时 sqlite-vec 扩展位于 app.asar.unpacked，需把虚拟路径改写为解包路径。
 */
export function openDatabase(file: string): Database.Database {
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')

  try {
    sqliteVec.load(db)
  } catch (err) {
    const fallback = (sqliteVec as unknown as { getLoadablePath?: () => string }).getLoadablePath?.()
    if (!fallback) throw err
    const unpacked = fallback.replace(/[\\/]app\.asar([\\/])/, (_, sep) => `${sep}app.asar.unpacked${sep}`)
    db.loadExtension(unpacked)
  }

  return db
}
