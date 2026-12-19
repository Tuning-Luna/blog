#!/usr/bin/env node
/**
 * 给文章加图片的一条命令工具（npm run img）。
 *
 * 把「截图 → 转 WebP → 按 -N 续号 → 放进 docs/public 镜像目录 → 写 Markdown」
 * 这几步合成一条命令，避免手工命名/路径写错（写错就是线上 404 或孤儿图片）。
 *
 * 用法：
 *   npm run img -- <文章.md> <图片...> [--alt <文字>]... [--insert]
 *   npm run img -- <文章.md> --clipboard [--alt <文字>] [--insert]
 *
 * 选项：
 *   --alt <文字>     图注/alt（PostLayout 把 alt 当 figcaption，空 alt 不显示图注）。
 *                    可重复，按顺序对应每张图；只给一个时所有图片共用。
 *   --insert         生成后把 Markdown 图片语法追加到文章末尾（默认只打印片段）
 *   --clipboard      读取 Windows 剪贴板里的图片（截图后直接跑，无需先存文件）
 *   --quality <n>    WebP 质量，默认 80（WRITING.md 实测平衡点）
 *   --max-width <px> 超过该宽度时等比缩小（默认保持原始像素尺寸）
 *   -h, --help       显示帮助
 *
 * 不依赖第三方库；转码依赖 ffmpeg（可用 FFMPEG_PATH 指定路径）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif', '.tif', '.tiff', '.avif'])

const rel = (p) => path.relative(ROOT, p).replace(/\\/g, '/')
const kb = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`
const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** 解析命令行参数（npm run 会吞掉 `--`，剩下的就是本函数的 argv）。 */
export function parseArgs(argv) {
  const opts = { alt: [], insert: false, clipboard: false, quality: 80, maxWidth: 0, help: false }
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--') continue
    if (arg === '-h' || arg === '--help') {
      opts.help = true
    } else if (arg === '--insert') {
      opts.insert = true
    } else if (arg === '--clipboard') {
      opts.clipboard = true
    } else if (arg === '--alt') {
      const value = argv[++i]
      if (value === undefined) throw new Error('--alt 需要一个参数')
      opts.alt.push(value)
    } else if (arg === '--quality') {
      const value = Number(argv[++i])
      if (!Number.isInteger(value) || value < 1 || value > 100) throw new Error('--quality 需要 1–100 的整数')
      opts.quality = value
    } else if (arg === '--max-width') {
      const value = Number(argv[++i])
      if (!Number.isInteger(value) || value <= 0) throw new Error('--max-width 需要正整数')
      opts.maxWidth = value
    } else if (arg.startsWith('-')) {
      throw new Error(`未知选项：${arg}`)
    } else {
      positional.push(arg)
    }
  }
  return { opts, positional }
}

/**
 * 由文章绝对路径推导图片落点：
 * docs/posts/<路径>/<文件名>.md → docs/public/<路径>/<文件名>-N.webp，URL 为 /<路径>/<文件名>-N.webp
 */
export function resolveArticleTarget(articleAbs, root = ROOT) {
  const postsDir = path.join(root, 'docs', 'posts')
  const publicRoot = path.join(root, 'docs', 'public')
  if (!/\.md$/i.test(articleAbs)) throw new Error(`文章必须是 .md 文件：${articleAbs}`)
  const relPath = path.relative(postsDir, articleAbs).replace(/\\/g, '/')
  if (!relPath || relPath.startsWith('..') || path.isAbsolute(relPath)) {
    throw new Error('文章必须位于 docs/posts/ 下（分类由文件夹决定）')
  }
  if (path.posix.basename(relPath).toLowerCase() === 'index.md') {
    throw new Error('index.md 是列表/分类落地页，不是文章')
  }
  const dir = path.posix.dirname(relPath) // '.' 表示直接放在 posts 根下
  const base = path.posix.basename(relPath, '.md')
  const hasDir = dir !== '.'
  const publicDir = hasDir ? path.join(publicRoot, ...dir.split('/')) : publicRoot
  const urlDir = hasDir ? `/${dir}/` : '/'
  return { relPath, dir, base, publicDir, urlDir }
}

/** 目标目录里 `<base>-N.webp` 的最大编号 + 1（没有则从 1 开始）。 */
export function nextImageIndex(publicDir, base) {
  if (!fs.existsSync(publicDir)) return 1
  const re = new RegExp(`^${escapeRegExp(base)}-(\\d+)\\.webp$`, 'i')
  let max = 0
  for (const name of fs.readdirSync(publicDir)) {
    const m = name.match(re)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return max + 1
}

/** 生成 Markdown 图片语法；alt 里的换行压成空格、`]` 转义。 */
export function buildMarkdown(alt, url) {
  const clean = String(alt ?? '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\]/g, '\\]')
    .trim()
  return `![${clean}](${url})`
}

function ffmpegBin() {
  return process.env.FFMPEG_PATH || 'ffmpeg'
}

function assertFfmpeg() {
  const r = spawnSync(ffmpegBin(), ['-version'], { stdio: 'ignore' })
  if (r.error || r.status !== 0) {
    throw new Error(
      `找不到 ffmpeg（可用 FFMPEG_PATH 指定可执行文件）。也可以先把图片转成 WebP 再传入（已是 .webp 且未指定 --max-width 时不会调用 ffmpeg）。`,
    )
  }
}

/** 转成 WebP（q80 + compression_level 6，与 WRITING.md 一致）；已是 webp 且不缩放时直接复制。 */
function convertToWebp(src, dest, { quality, maxWidth }) {
  const ext = path.extname(src).toLowerCase()
  if (ext === '.webp' && !maxWidth) {
    fs.copyFileSync(src, dest)
    return
  }
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', src]
  if (maxWidth) args.push('-vf', `scale='min(${maxWidth},iw)':-2`)
  if (ext === '.gif') args.push('-loop', '0')
  args.push('-c:v', 'libwebp', '-quality', String(quality), '-compression_level', '6', dest)
  const r = spawnSync(ffmpegBin(), args, { encoding: 'utf8' })
  if (r.error) throw new Error(`调用 ffmpeg 失败：${r.error.message}`)
  if (r.status !== 0) throw new Error(`ffmpeg 转码失败（${path.basename(src)}）：${(r.stderr || '').trim()}`)
  if (!fs.existsSync(dest)) throw new Error(`ffmpeg 没有产出文件：${dest}`)
}

/** 把剪贴板里的图片存成临时 PNG（目前只实现 Windows，用户环境即 Windows）。 */
function grabClipboardImage() {
  if (process.platform !== 'win32') {
    throw new Error('--clipboard 目前只支持 Windows；其他平台请先把截图保存成文件再传入')
  }
  const tmp = path.join(os.tmpdir(), `tuningluna-clipboard-${Date.now()}.png`)
  const ps = [
    'Add-Type -AssemblyName System.Windows.Forms',
    'Add-Type -AssemblyName System.Drawing',
    '$img = [System.Windows.Forms.Clipboard]::GetImage()',
    'if ($null -eq $img) { exit 3 }',
    `$img.Save('${tmp.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png)`,
    '$img.Dispose()',
  ].join('; ')
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-Command', ps], {
    encoding: 'utf8',
  })
  if (r.error) throw new Error(`调用 PowerShell 读取剪贴板失败：${r.error.message}`)
  if (r.status === 3) throw new Error('剪贴板里没有图片（先截图，或把图片文件复制到剪贴板）')
  if (r.status !== 0 || !fs.existsSync(tmp)) {
    throw new Error(`读取剪贴板图片失败：${(r.stderr || '').trim() || `exit ${r.status}`}`)
  }
  return tmp
}

function appendToArticle(articleAbs, snippets) {
  const text = fs.readFileSync(articleAbs, 'utf8')
  const sep = text.endsWith('\n\n') ? '' : text.endsWith('\n') ? '\n' : '\n\n'
  fs.writeFileSync(articleAbs, `${text}${sep}${snippets.join('\n\n')}\n`, 'utf8')
}

function printHelp() {
  console.log(`用法：
  npm run img -- <文章.md> <图片...> [选项]
  npm run img -- <文章.md> --clipboard [选项]

示例：
  npm run img -- docs/posts/software/windows/bitwarden.md ~/Desktop/shot.png --alt "主界面"
  npm run img -- docs/posts/software/windows/bitwarden.md --clipboard --alt "主界面" --insert
  npm run img -- docs/posts/frontend/vitepress.md a.png b.png --max-width 1600 --insert

选项：
  --alt <文字>      图注/alt，可重复按顺序对应；只给一个时所有图片共用（不传则不显示图注）
  --insert          生成后把 Markdown 追加到文章末尾（默认只打印片段，自己贴到需要的位置）
  --clipboard       直接读取 Windows 剪贴板里的截图（可与文件一起传，排在文件之后）
  --quality <n>     WebP 质量 1–100，默认 80
  --max-width <px>  超过该宽度时等比缩小（默认保持原始像素尺寸）
  -h, --help        显示本帮助

规则：docs/posts/<路径>/<文件名>.md → docs/public/<路径>/<文件名>-N.webp，
N 自动接着目录里已有的最大编号；生成后请跑 npm run check:content 确认没有 404。`)
}

function main() {
  const { opts, positional } = parseArgs(process.argv.slice(2))
  if (opts.help) {
    printHelp()
    return
  }
  if (positional.length === 0) {
    printHelp()
    process.exitCode = 1
    return
  }

  const [articleArg, ...imageArgs] = positional
  if (!opts.clipboard && imageArgs.length === 0) {
    throw new Error('没有要添加的图片：传入图片文件，或用 --clipboard 读取剪贴板（--help 看用法）')
  }
  const articleAbs = path.resolve(process.cwd(), articleArg)
  if (!fs.existsSync(articleAbs)) throw new Error(`文章不存在：${articleArg}`)
  const target = resolveArticleTarget(articleAbs)

  const sources = imageArgs.map((p) => path.resolve(process.cwd(), p))
  for (const src of sources) {
    if (!fs.existsSync(src)) throw new Error(`图片不存在：${src}`)
    if (!IMAGE_EXTS.has(path.extname(src).toLowerCase())) {
      throw new Error(`不支持的图片格式：${src}（支持 ${[...IMAGE_EXTS].join(' ')}）`)
    }
  }

  const tempFiles = []
  try {
    if (opts.clipboard) {
      const clip = grabClipboardImage()
      tempFiles.push(clip)
      sources.push(clip)
    }
    if (opts.alt.length > 1 && opts.alt.length !== sources.length) {
      throw new Error(`--alt 给了 ${opts.alt.length} 个，但图片有 ${sources.length} 张：要么只给一个共用，要么每张各给一个`)
    }
    if (sources.some((s) => path.extname(s).toLowerCase() !== '.webp' || opts.maxWidth > 0)) assertFfmpeg()

    fs.mkdirSync(target.publicDir, { recursive: true })
    let index = nextImageIndex(target.publicDir, target.base)
    const snippets = []
    const lines = []

    for (let i = 0; i < sources.length; i++) {
      const src = sources[i]
      const name = `${target.base}-${index++}.webp`
      const dest = path.join(target.publicDir, name)
      if (fs.existsSync(dest)) throw new Error(`目标文件已存在，拒绝覆盖：${rel(dest)}`)
      convertToWebp(src, dest, opts)
      const url = `${target.urlDir}${name}`
      const alt = opts.alt[i] ?? opts.alt[0] ?? ''
      snippets.push(buildMarkdown(alt, url))
      lines.push(`  ${rel(dest)}  ${kb(fs.statSync(src).size)} → ${kb(fs.statSync(dest).size)}`)
    }

    if (opts.insert) appendToArticle(articleAbs, snippets)

    console.log(`✓ ${sources.length} 张图片已生成（文章：${rel(articleAbs)}）`)
    console.log(lines.join('\n'))
    console.log('\nMarkdown：')
    console.log(snippets.join('\n'))
    if (opts.insert) {
      console.log(`\n已追加到文章末尾：${rel(articleAbs)}`)
    } else {
      console.log('\n把上面的片段贴到文章需要的位置即可（加 --insert 可直接追加到文末）。')
    }
    if (!opts.alt.length) {
      console.log('提示：没有传 --alt，图片不会有图注；需要图注/无障碍说明时加 --alt "说明"。')
    }
    console.log('完成后跑 npm run check:content 确认图片路径没有 404。')
  } finally {
    for (const f of tempFiles) {
      try {
        fs.unlinkSync(f)
      } catch {
        /* 临时文件清理失败不影响结果 */
      }
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  try {
    main()
  } catch (err) {
    console.error(`✗ ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 1
  }
}
