import { describe, expect, it } from 'vitest'
import { rrfFuse } from '../../src/core/infrastructure/search/rrf'

describe('rrfFuse', () => {
  it('两个分支的同一文档分数叠加并排在前', () => {
    const fused = rrfFuse([1, 2, 3], [2, 3, 4])
    expect(fused[0].id).toBe(2)
  })

  it('限制返回数量', () => {
    const fused = rrfFuse([1, 2, 3, 4, 5], [6, 7, 8], 60, 4)
    expect(fused.length).toBe(4)
  })
})
