import { describe, expect, it } from 'vitest'
import { SEARCH_FIELDS, SEARCH_STORE_FIELDS, tokenizeCJK } from '../search-core'

describe('tokenizeCJK', () => {
  it('把连续汉字切成相邻二元组', () => {
    expect(tokenizeCJK('安全回滚已推送的提交')).toEqual([
      '安全',
      '全回',
      '回滚',
      '滚已',
      '已推',
      '推送',
      '送的',
      '的提',
      '提交',
    ])
  })

  it('单字片段保留原样，英文片段整段保留（不改大小写）', () => {
    expect(tokenizeCJK('用 CSS 实现玻璃拟态')).toEqual([
      '用',
      'CSS',
      '实现',
      '现玻',
      '玻璃',
      '璃拟',
      '拟态',
    ])
  })

  it('汉字与非汉字紧挨着时也能正确切分', () => {
    expect(tokenizeCJK('用Vue实现')).toEqual(['用', 'Vue', '实现'])
  })

  it('英文与数字按空白/标点切分', () => {
    expect(tokenizeCJK('VitePress 7')).toEqual(['VitePress', '7'])
    expect(tokenizeCJK('Hello, world!')).toEqual(['Hello', 'world'])
  })

  it('数字与汉字混排', () => {
    expect(tokenizeCJK('2026年08月')).toEqual(['2026', '年', '08', '月'])
  })

  it('空串与纯标点返回空数组', () => {
    expect(tokenizeCJK('')).toEqual([])
    expect(tokenizeCJK('，。！？')).toEqual([])
  })

  it('字段配置包含摘要所需的 text', () => {
    expect(SEARCH_FIELDS).toContain('text')
    expect(SEARCH_STORE_FIELDS).toContain('text')
  })
})
