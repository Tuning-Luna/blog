import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildMarkdown, nextImageIndex, parseArgs, resolveArticleTarget } from '../add-image.mjs'

const tempDirs = []
function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-add-image-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe('parseArgs', () => {
  it('解析位置参数与选项', () => {
    const { opts, positional } = parseArgs([
      'docs/posts/tools/a.md',
      'shot.png',
      'b.jpg',
      '--alt',
      '主界面',
      '--alt',
      '设置页',
      '--insert',
      '--quality',
      '85',
      '--max-width',
      '1600',
    ])
    expect(positional).toEqual(['docs/posts/tools/a.md', 'shot.png', 'b.jpg'])
    expect(opts).toEqual({
      alt: ['主界面', '设置页'],
      insert: true,
      clipboard: false,
      quality: 85,
      maxWidth: 1600,
      help: false,
    })
  })

  it('默认值', () => {
    const { opts } = parseArgs(['docs/posts/tools/a.md', 'shot.png'])
    expect(opts).toMatchObject({ alt: [], insert: false, clipboard: false, quality: 80, maxWidth: 0 })
  })

  it('拒绝非法选项与参数', () => {
    expect(() => parseArgs(['a.md', '--nope'])).toThrow('未知选项')
    expect(() => parseArgs(['a.md', '--alt'])).toThrow('--alt 需要一个参数')
    expect(() => parseArgs(['a.md', '--quality', '0'])).toThrow('1–100')
    expect(() => parseArgs(['a.md', '--max-width', 'abc'])).toThrow('正整数')
  })
})

describe('resolveArticleTarget', () => {
  const root = path.join(os.tmpdir(), 'fake-blog')

  it('按文章路径镜像出 public 目录与 URL 前缀', () => {
    const target = resolveArticleTarget(path.join(root, 'docs/posts/software/windows/bitwarden.md'), root)
    expect(target.base).toBe('bitwarden')
    expect(target.publicDir).toBe(path.join(root, 'docs/public/software/windows'))
    expect(target.urlDir).toBe('/software/windows/')
  })

  it('直接放在 posts 根下的文章回退到 public 根目录', () => {
    const target = resolveArticleTarget(path.join(root, 'docs/posts/foo.md'), root)
    expect(target.publicDir).toBe(path.join(root, 'docs/public'))
    expect(target.urlDir).toBe('/')
  })

  it('拒绝 posts 之外的路径、非 md 文件与 index.md', () => {
    expect(() => resolveArticleTarget(path.join(root, 'docs/about.md'), root)).toThrow('docs/posts/')
    expect(() => resolveArticleTarget(path.join(root, 'docs/posts/tools/a.txt'), root)).toThrow('.md')
    expect(() => resolveArticleTarget(path.join(root, 'docs/posts/tools/index.md'), root)).toThrow('index.md')
  })
})

describe('nextImageIndex', () => {
  it('目录不存在时从 1 开始', () => {
    const dir = path.join(makeTempDir(), 'missing')
    expect(nextImageIndex(dir, 'bitwarden')).toBe(1)
  })

  it('接着已有最大编号续号，忽略别的文章与非法后缀', () => {
    const dir = makeTempDir()
    for (const name of ['bitwarden-1.webp', 'bitwarden-2.webp', 'bitwarden-7.webp', 'bitwarden-3.png', 'bitwarden.webp', 'other-99.webp']) {
      fs.writeFileSync(path.join(dir, name), '')
    }
    expect(nextImageIndex(dir, 'bitwarden')).toBe(8)
  })

  it('文章名含正则特殊字符也能匹配', () => {
    const dir = makeTempDir()
    fs.writeFileSync(path.join(dir, 'c++-2.webp'), '')
    expect(nextImageIndex(dir, 'c++')).toBe(3)
  })
})

describe('buildMarkdown', () => {
  it('生成带 alt 的 Markdown 图片语法', () => {
    expect(buildMarkdown('主界面', '/tools/a-1.webp')).toBe('![主界面](/tools/a-1.webp)')
  })

  it('空 alt 输出空方括号；压平换行并转义右方括号', () => {
    expect(buildMarkdown('', '/a.webp')).toBe('![](/a.webp)')
    expect(buildMarkdown('第一行\n第二行 [x]', '/a.webp')).toBe('![第一行 第二行 [x\\]](/a.webp)')
  })
})
