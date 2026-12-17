import { describe, expect, it } from 'vitest'
import { formatDate } from '../format'

describe('formatDate', () => {
  it('按 UTC 取年月日，不受运行环境时区影响', () => {
    expect(formatDate('2026-08-22T00:00:00.000Z')).toBe('2026-08-22')
    expect(formatDate('2026-01-01T00:00:00.000Z')).toBe('2026-01-01')
  })

  it('非法日期返回空串而不是 NaN-NaN-NaN', () => {
    expect(formatDate('')).toBe('')
    expect(formatDate('not-a-date')).toBe('')
  })
})
