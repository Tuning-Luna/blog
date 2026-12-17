import type { ContentData } from 'vitepress'
import { describe, expect, it } from 'vitest'
import { navFor, transformPosts } from '../posts-core'

function page(
  url: string,
  frontmatter: Record<string, unknown>,
  src = '正文',
): ContentData {
  return { url, frontmatter, src } as unknown as ContentData
}

describe('transformPosts', () => {
  it('过滤 draft 与所有 index 页（含目录形式的落地页）', () => {
    const posts = transformPosts([
      page('/posts/frontend/real', { title: '真实文章', date: '2026-08-10' }),
      page('/posts/frontend/draft', {
        title: '草稿',
        date: '2026-08-11',
        draft: true,
      }),
      page('/posts/', { title: 'Blog', layout: 'blog' }),
      page('/posts/frontend/', { title: '前端', layout: 'blog' }),
      page('/posts/frontend/index', { title: '前端', layout: 'blog' }),
    ])
    expect(posts.map((p) => p.url)).toEqual(['/posts/frontend/real'])
  })

  it('从 url 推导一级 / 二级分类，未登记分类回退为 slug', () => {
    const posts = transformPosts([
      page('/posts/frontend/a', { title: 'A', date: '2026-08-10' }),
      page('/posts/software/windows/b', { title: 'B', date: '2026-08-11' }),
      page('/posts/unknown/c', { title: 'C', date: '2026-08-12' }),
    ])
    const byUrl = new Map(posts.map((p) => [p.url, p]))
    expect(byUrl.get('/posts/frontend/a')?.category).toEqual({
      slug: 'frontend',
      label: '前端',
    })
    expect(byUrl.get('/posts/software/windows/b')?.subcategory).toEqual({
      slug: 'windows',
      label: 'Windows',
    })
    expect(byUrl.get('/posts/unknown/c')?.category).toEqual({
      slug: 'unknown',
      label: 'unknown',
    })
  })

  it('按日期倒序，缺失日期排最后（epoch）', () => {
    const posts = transformPosts([
      page('/posts/frontend/old', { title: '旧', date: '2026-01-01' }),
      page('/posts/frontend/new', { title: '新', date: '2026-08-10' }),
      page('/posts/frontend/nodate', { title: '无日期' }),
    ])
    expect(posts.map((p) => p.url)).toEqual([
      '/posts/frontend/new',
      '/posts/frontend/old',
      '/posts/frontend/nodate',
    ])
    expect(posts[0].date).toBe('2026-08-10T00:00:00.000Z')
  })

  it('tags 不是数组时回退为空数组，阅读时长至少 1 分钟', () => {
    const [post] = transformPosts([
      page('/posts/frontend/a', { title: 'A', date: '2026-08-10', tags: 'Vue' }),
    ])
    expect(post.tags).toEqual([])
    expect(post.readingTime).toBeGreaterThanOrEqual(1)
  })

  it('非法日期抛出带 url 与原值的明确错误', () => {
    expect(() =>
      transformPosts([
        page('/posts/frontend/bad', { title: '坏日期', date: '2026-13-45' }),
      ]),
    ).toThrowError(
      /无法解析文章日期：\/posts\/frontend\/bad .*"2026-13-45"/,
    )
  })
})

describe('navFor', () => {
  const posts = transformPosts([
    page('/posts/frontend/newest', { title: '最新', date: '2026-08-12' }),
    page('/posts/frontend/middle', { title: '中间', date: '2026-08-11' }),
    page('/posts/frontend/oldest', { title: '最旧', date: '2026-08-10' }),
  ])

  it('中间一篇：older 是更旧的一篇，newer 是更新的一篇', () => {
    const nav = navFor(posts, '/posts/frontend/middle')
    expect(nav?.older?.url).toBe('/posts/frontend/oldest')
    expect(nav?.newer?.url).toBe('/posts/frontend/newest')
    expect(nav?.category?.label).toBe('前端')
  })

  it('首尾两篇的越界侧为 null；未收录的 url 返回 null', () => {
    expect(navFor(posts, '/posts/frontend/newest')?.newer).toBeNull()
    expect(navFor(posts, '/posts/frontend/oldest')?.older).toBeNull()
    expect(navFor(posts, '/posts/frontend/nope')).toBeNull()
  })
})
