import { describe, expect, it } from 'vitest'
import { buildFtsQuery } from '../../src/core/infrastructure/search/fts'

describe('buildFtsQuery', () => {
  it('用双引号包裹 token，避免特殊字符被当作查询语法', () => {
    expect(buildFtsQuery(['api v1', 'useeffect'])).toBe('"api v1" "useeffect"')
  })
})
