import { describe, expect, it } from 'vitest'
import { splitIdentifier, tokenize } from '../../src/core/infrastructure/search/tokenizer'

describe('tokenizer', () => {
  it('拆分 camelCase 标识符', () => {
    expect(splitIdentifier('VueRouter')).toEqual(['vue', 'router'])
    expect(splitIdentifier('useEffect')).toEqual(['use', 'effect'])
  })

  it('保留标识符原词并追加拆分词', () => {
    const tokens = tokenize('VueRouter')
    expect(tokens).toContain('vuerouter')
    expect(tokens).toContain('vue')
    expect(tokens).toContain('router')
  })

  it('中文文本能切分出词语', () => {
    const tokens = tokenize('中文分词与全文检索')
    expect(tokens.length).toBeGreaterThan(0)
  })

  it('错误码按原词与子词输出', () => {
    const tokens = tokenize('E11000')
    expect(tokens).toContain('e11000')
  })
})
