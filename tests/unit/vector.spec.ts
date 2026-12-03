import { describe, expect, it } from 'vitest'
import { embeddingFingerprint } from '../../src/core/infrastructure/search/vector'

describe('embeddingFingerprint', () => {
  it('不同模型生成不同指纹，避免混用向量', () => {
    const a = embeddingFingerprint({ kind: 'fake', model: 'a', baseUrl: '' }, 8, 'cosine', 'v1')
    const b = embeddingFingerprint({ kind: 'fake', model: 'b', baseUrl: '' }, 8, 'cosine', 'v1')
    expect(a).not.toBe(b)
  })

  it('相同参数生成稳定指纹', () => {
    const a = embeddingFingerprint({ kind: 'fake', model: 'a', baseUrl: '' }, 8, 'cosine', 'v1')
    const b = embeddingFingerprint({ kind: 'fake', model: 'a', baseUrl: '' }, 8, 'cosine', 'v1')
    expect(a).toBe(b)
  })
})
