#!/usr/bin/env node
/**
 * 内容检查脚本（npm run check:content，CI 在 build 之前跑）。
 *
 * 检查那些「构建不会报错、但线上会出问题」的写作错误：
 *   1. frontmatter 缺 title / date / description / tags，或 date 不是合法的 YYYY-MM-DD
 *   2. 正文里手写 `# 标题`（会与 PostLayout 的 h1 重复）
 *   3. Markdown 图片引用了 docs/public 下不存在的文件（线上 404）
 *   4. 同一篇内重复标签；全站标签仅大小写不同（筛选区分大小写，等于两个标签）
 *   5. cover 必须是 docs/public 下存在的绝对路径；featured 必须是布尔值
 *   6. 警告：未被任何文章引用的孤儿图片、未在 categories.ts 登记的文件夹、一次性标签
 *
 * 不依赖任何第三方库，直接 `node scripts/check-content.mjs` 即可。
 * 标签仍是自由文本（见 WRITING.md），这里只查大小写冲突，不强制白名单。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const POSTS_DIR = path.join(ROOT, 'docs/posts')
const PUBLIC_DIR = path.join(ROOT, 'docs/public')
const CATEGORIES_FILE = path.join(ROOT, 'docs/.vitepress/data/categories.ts')

const errors = []
const warnings = []
const err = (file, msg) => errors.push(`${file}: ${msg}`)
const warn = (file, msg) => warnings.push(`${file}: ${msg}`)
const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/')

function walk(dir, filter) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name)
    const stat = fs.statSync(p)
    if (stat.isDirectory()) out.push(...walk(p, filter))
    else if (!filter || filter(p)) out.push(p)
  }
  return out
}

/** 极简 YAML 子集解析：只取顶层 key，支持内联数组与块状列表（够用于本仓库 frontmatter）。 */
function parseFrontmatter(text) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!m) return null
  const data = {}
  const lines = m[1].split(/\r?\n/)
  let listKey = null
  for (const line of lines) {
    const kv = line.match(/^([A-Za-z_][\w-]*):[ \t]*(.*)$/)
    if (kv) {
      listKey = null
      const [, key, rawValue] = kv
      const value = rawValue.trim()
      if (value === '') {
        listKey = key
        data[key] = []
      } else if (value.startsWith('[') && value.endsWith(']')) {
        data[key] = value
          .slice(1, -1)
          .split(',')
          .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean)
      } else {
        data[key] = value.replace(/^['"]|['"]$/g, '')
      }
      continue
    }
    const li = line.match(/^[ \t]+-[ \t]+(.*)$/)
    if (li && listKey) {
      const item = li[1].trim().replace(/^['"]|['"]$/g, '')
      if (item) data[listKey].push(item)
    }
  }
  return { data, body: text.slice(m[0].length) }
}

/** 去掉 HTML 注释与代码围栏，避免把示例/占位注释误判成正文字内容。 */
function stripNonContent(md) {
  return md
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '')
}

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/* ---------- 1. 分类注册表（只取 slug 集合，用于提示未登记文件夹） ---------- */
const registeredSlugs = new Set()
if (fs.existsSync(CATEGORIES_FILE)) {
  const src = fs.readFileSync(CATEGORIES_FILE, 'utf8')
  for (const m of src.matchAll(/slug:\s*'([^']+)'/g)) registeredSlugs.add(m[1])
}

/* ---------- 2. 扫描文章 ---------- */
const mdFiles = walk(path.join(ROOT, 'docs'), (p) => p.endsWith('.md'))
const postFiles = walk(POSTS_DIR, (p) => p.endsWith('.md') && path.basename(p) !== 'index.md')
const tagVariants = new Map() // lower → Set(原始写法)
const tagCounts = new Map()
const referencedImages = new Set()

for (const file of postFiles) {
  const shown = rel(file)
  const text = fs.readFileSync(file, 'utf8')
  const fm = parseFrontmatter(text)
  if (!fm) {
    err(shown, '缺少 frontmatter')
    continue
  }
  const { data, body } = fm

  // 必填字段
  for (const key of ['title', 'date', 'description']) {
    if (!data[key]) err(shown, `frontmatter 缺少 ${key}`)
  }
  if (data.date && !isValidDate(String(data.date))) {
    err(shown, `date 不是合法的 YYYY-MM-DD：${JSON.stringify(data.date)}`)
  }
  if (!Array.isArray(data.tags) || data.tags.length === 0) {
    err(shown, 'frontmatter 缺少 tags（至少一个）')
  }

  // 标签：篇内重复 + 全站大小写冲突 + 统计
  if (Array.isArray(data.tags)) {
    const seen = new Set()
    for (const t of data.tags) {
      if (!t || /^#/.test(t) || t !== t.trim()) {
        err(shown, `标签写法不规范：${JSON.stringify(t)}（不要带 # 或首尾空格）`)
        continue
      }
      if (seen.has(t)) err(shown, `标签重复：${t}`)
      seen.add(t)
      const key = t.toLowerCase()
      if (!tagVariants.has(key)) tagVariants.set(key, new Set())
      tagVariants.get(key).add(t)
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)
    }
  }

  // cover / featured（均为可选字段，写错会静默失效）
  if (data.cover !== undefined) {
    const cover = String(data.cover)
    if (!cover.startsWith('/')) {
      err(shown, `cover 应以 / 开头（docs/public 下的绝对路径）：${cover}`)
    } else if (!fs.existsSync(path.join(PUBLIC_DIR, decodeURIComponent(cover.slice(1))))) {
      err(shown, `cover 图片不存在：${cover}`)
    }
  }
  if (data.featured !== undefined && !/^(true|false)$/.test(String(data.featured))) {
    err(shown, `featured 只能是 true 或 false：${JSON.stringify(data.featured)}`)
  }

  // 分类文件夹是否登记
  const segs = shown.split('/') // docs/posts/<一级>/[<二级>/]<file>.md
  const parent = segs[2]
  const child = segs.length >= 5 ? segs[3] : null
  if (parent && registeredSlugs.size && !registeredSlugs.has(parent)) {
    warn(shown, `分类文件夹 "${parent}" 未在 categories.ts 登记（展示名会回退为英文 slug）`)
  }
  if (child && registeredSlugs.size && !registeredSlugs.has(child)) {
    warn(shown, `二级文件夹 "${child}" 未在 categories.ts 登记（展示名会回退为英文 slug）`)
  }

  // 正文检查（剥离注释与代码块）
  const content = stripNonContent(body)
  if (/^# /m.test(content)) {
    err(shown, '正文里手写了 `# 标题`（文章页 h1 由 frontmatter.title 渲染，会重复）')
  }

  // 图片引用
  for (const m of content.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^"']*["'])?\s*\)/g)) {
    const src = m[1]
    if (/^(https?:|data:)/i.test(src)) continue
    if (!src.startsWith('/')) {
      err(shown, `图片路径应以 / 开头（docs/public 下的绝对路径）：${src}`)
      continue
    }
    referencedImages.add(src)
    const target = path.join(PUBLIC_DIR, decodeURIComponent(src.slice(1)))
    if (!fs.existsSync(target)) err(shown, `图片不存在：${src}`)
  }
}

// 全站标签大小写冲突
for (const [lower, variants] of tagVariants) {
  if (variants.size > 1) {
    errors.push(
      `标签大小写冲突（筛选区分大小写，会变成多个标签）：${[...variants].join(' / ')}（lower: ${lower}）`,
    )
  }
}

/* ---------- 3. 孤儿图片（仅警告） ---------- */
// 除了 Markdown，主题组件 / 配置里也会引用 public 下的资源（背景图、favicon 等），一并纳入。
const refSources = [
  ...mdFiles,
  ...walk(path.join(ROOT, 'docs/.vitepress/theme'), (p) => /\.(vue|ts|css)$/.test(p)),
  path.join(ROOT, 'docs/.vitepress/config.ts'),
]
const allText = refSources
  .filter((f) => fs.existsSync(f))
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n')
const publicImages = walk(PUBLIC_DIR, (p) => /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(p))
for (const img of publicImages) {
  const urlPath = '/' + rel(img).replace(/^docs\/public\//, '')
  // 配置里的 favicon 等用 `${base}favicon.svg` 拼接，不带前导斜杠，两种都算引用。
  if (!allText.includes(urlPath) && !allText.includes(urlPath.slice(1))) {
    warn(rel(img), '孤儿图片：没有任何 Markdown 引用它')
  }
}

/* ---------- 4. 汇总输出 ---------- */
const oneOff = [...tagCounts.entries()].filter(([, n]) => n === 1).map(([t]) => t)

console.log(`内容检查：${postFiles.length} 篇文章，${publicImages.length} 张图片`)
for (const w of warnings) console.log(`  ⚠ ${w}`)
if (oneOff.length) {
  console.log(`  ℹ 一次性标签 ${oneOff.length} 个：${oneOff.join('、')}`)
}
if (errors.length) {
  console.error(`\n✗ 发现 ${errors.length} 个错误：`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log(`\n✓ 通过（${warnings.length} 条警告）`)
