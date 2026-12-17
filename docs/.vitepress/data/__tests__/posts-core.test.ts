import type { ContentData } from 'vitepress'
import { describe, expect, it } from 'vitest'
import {
  navFor,
  pickDiverse,
  relatedFor,
  transformPosts,
} from '../posts-core'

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

  it('封面：frontmatter.cover 优先，否则自动取正文第一张本地图', () => {
    const posts = transformPosts([
      page(
        '/posts/frontend/a',
        { title: 'A', date: '2026-08-10' },
        '正文\n\n![截图](/software/windows/a-1.webp)\n\n![第二张](/b.webp)',
      ),
      page(
        '/posts/frontend/b',
        { title: 'B', date: '2026-08-10', cover: 'covers/b.webp' },
        '![正文图](/a.webp)',
      ),
      page(
        '/posts/frontend/c',
        { title: 'C', date: '2026-08-10' },
        '<!-- 截图待补：![占位](/software/windows/x.webp) -->\n\n正文',
      ),
      page(
        '/posts/frontend/d',
        { title: 'D', date: '2026-08-10' },
        '```md\n![代码块里的不算](/x.webp)\n```\n\n![外链不收](https://example.com/x.png)',
      ),
    ])
    const byUrl = new Map(posts.map((p) => [p.url, p]))
    expect(byUrl.get('/posts/frontend/a')?.cover).toBe('/software/windows/a-1.webp')
    expect(byUrl.get('/posts/frontend/b')?.cover).toBe('/covers/b.webp')
    expect(byUrl.get('/posts/frontend/c')?.cover).toBeNull()
    expect(byUrl.get('/posts/frontend/d')?.cover).toBeNull()
  })

  it('featured 只认显式 true；同日期按 url 升序兜底', () => {
    const posts = transformPosts([
      page('/posts/frontend/z', { title: 'Z', date: '2026-08-10', featured: true }),
      page('/posts/frontend/a', { title: 'A', date: '2026-08-10' }),
      page('/posts/frontend/m', { title: 'M', date: '2026-08-10', featured: 'yes' }),
    ])
    expect(posts.map((p) => p.url)).toEqual([
      '/posts/frontend/a',
      '/posts/frontend/m',
      '/posts/frontend/z',
    ])
    expect(posts.find((p) => p.url === '/posts/frontend/z')?.featured).toBe(true)
    expect(posts.find((p) => p.url === '/posts/frontend/m')?.featured).toBe(false)
  })
})

describe('pickDiverse', () => {
  const mk = (url: string, date: string) =>
    transformPosts([page(url, { title: url, date })])[0]

  it('同一分类最多连续 2 篇，跳过后续同分类由其他分类补位', () => {
    const posts = [
      mk('/posts/software/windows/1', '2026-09-21'),
      mk('/posts/software/windows/2', '2026-09-21'),
      mk('/posts/software/windows/3', '2026-09-21'),
      mk('/posts/software/windows/4', '2026-09-20'),
      mk('/posts/frontend/a', '2026-09-19'),
      mk('/posts/backend/b', '2026-09-18'),
      mk('/posts/tools/c', '2026-09-17'),
      mk('/posts/interview/d', '2026-09-16'),
    ]
    expect(pickDiverse(posts, 6).map((p) => p.url)).toEqual([
      '/posts/software/windows/1',
      '/posts/software/windows/2',
      '/posts/frontend/a',
      '/posts/backend/b',
      '/posts/tools/c',
      '/posts/interview/d',
    ])
  })

  it('跨分类后允许再次连续 2 篇同分类；数量不足时原样返回', () => {
    const posts = [
      mk('/posts/frontend/a', '2026-09-05'),
      mk('/posts/backend/b', '2026-09-04'),
      mk('/posts/backend/c', '2026-09-03'),
      mk('/posts/backend/d', '2026-09-02'),
      mk('/posts/frontend/e', '2026-09-01'),
    ]
    expect(pickDiverse(posts, 5).map((p) => p.url)).toEqual([
      '/posts/frontend/a',
      '/posts/backend/b',
      '/posts/backend/c',
      '/posts/frontend/e',
    ])
  })
})

describe('relatedFor', () => {
  const posts = transformPosts([
    page('/posts/frontend/a', {
      title: 'A',
      date: '2026-08-10',
      tags: ['Vue', 'VitePress'],
    }),
    page('/posts/frontend/b', {
      title: 'B',
      date: '2026-08-11',
      tags: ['Vue'],
    }),
    page('/posts/frontend/c', {
      title: 'C',
      date: '2026-08-12',
      tags: ['CSS'],
    }),
    page('/posts/backend/d', {
      title: 'D',
      date: '2026-08-13',
      tags: ['VitePress'],
    }),
    page('/posts/essay/e', {
      title: 'E',
      date: '2026-08-14',
      tags: ['随笔'],
    }),
  ])

  it('共享标签权重更高，同分类兜底，无关联的文章不出现', () => {
    const related = relatedFor(posts, '/posts/frontend/a')
    expect(related.map((r) => r.url)).toEqual([
      '/posts/frontend/b', // 共享 Vue 标签 2 分 + 同分类 1 分 = 3
      '/posts/backend/d', // 共享 VitePress 标签 2 分
      '/posts/frontend/c', // 仅同分类 1 分
    ])
  })

  it('navFor 结果里带上 related；未知 url 返回 null', () => {
    expect(navFor(posts, '/posts/frontend/a')?.related).toHaveLength(3)
    expect(navFor(posts, '/posts/nope')).toBeNull()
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
