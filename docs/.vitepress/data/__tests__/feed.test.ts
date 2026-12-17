import { describe, expect, it } from 'vitest'
import { buildFeed } from '../feed'
import type { Post } from '../posts-core'

const site = {
  url: 'https://example.com/blog',
  title: 'TuningLuna Blog',
  description: '描述 & 摘要',
}

const posts: Post[] = [
  {
    url: '/posts/frontend/newest',
    title: 'A & B <C>',
    date: '2026-08-12T00:00:00.000Z',
    description: '最新一篇',
    tags: [],
    category: { slug: 'frontend', label: '前端' },
    subcategory: null,
    readingTime: 3,
    featured: true,
    cover: null,
  },
  {
    url: '/posts/essay/older',
    title: '旧文章',
    date: '2026-08-10T00:00:00.000Z',
    description: '',
    tags: [],
    category: null,
    subcategory: null,
    readingTime: 1,
    featured: false,
    cover: null,
  },
]

describe('buildFeed', () => {
  const xml = buildFeed(posts, site)

  it('为每篇文章输出一个 item，并带上绝对链接与 guid', () => {
    expect(xml.match(/<item>/g)).toHaveLength(2)
    expect(xml).toContain(
      '<link>https://example.com/blog/posts/frontend/newest</link>',
    )
    expect(xml).toContain(
      '<guid isPermaLink="true">https://example.com/blog/posts/frontend/newest</guid>',
    )
  })

  it('XML 特殊字符在标题、描述与站点信息里都被转义', () => {
    expect(xml).toContain('<title>A &amp; B &lt;C&gt;</title>')
    expect(xml).toContain('<description>描述 &amp; 摘要</description>')
  })

  it('pubDate 为 RFC 822；有分类才输出 category；空描述不输出 description', () => {
    expect(xml).toContain(
      `<pubDate>${new Date('2026-08-12T00:00:00.000Z').toUTCString()}</pubDate>`,
    )
    expect(xml).toContain('<category>前端</category>')
    expect(xml.match(/<category>/g)).toHaveLength(1)
    expect(xml.match(/<description>最新一篇<\/description>/g)).toHaveLength(1)
  })

  it('lastBuildDate 取最新一篇的日期，并带 atom self 链接', () => {
    expect(xml).toContain(
      `<lastBuildDate>${new Date('2026-08-12T00:00:00.000Z').toUTCString()}</lastBuildDate>`,
    )
    expect(xml).toContain(
      '<atom:link href="https://example.com/blog/feed.xml" rel="self" type="application/rss+xml" />',
    )
  })
})
