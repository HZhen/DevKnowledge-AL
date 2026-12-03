/**
 * FTS5 存储的是应用侧分词后的 token（空格分隔），查询使用同一分词流程。
 * 每个 token 用双引号包裹，避免 - / ( ) 等被当成 FTS 查询语法。
 */
export function buildFtsQuery(tokens: string[]): string {
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"`).join(' ')
}
