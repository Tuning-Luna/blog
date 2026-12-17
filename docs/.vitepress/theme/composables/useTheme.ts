import { ref } from 'vue'

export type ThemeMode = 'system' | 'light' | 'dark'

/** 与 config.ts head 中的 pre-paint 脚本必须一致。 */
export const STORAGE_KEY = 'tuningluna-blog-theme'

const DEFAULT_MODE: ThemeMode = 'dark'

/**
 * 模块级共享状态：主题是全站唯一的，多个组件同时调用 useTheme() 时必须看到
 * 同一个 mode（之前每次调用都新建 ref 与监听，第二个消费者会与第一个失步）。
 */
const mode = ref<ThemeMode>(DEFAULT_MODE)
let initialized = false

function getInitialMode(): ThemeMode {
  let stored: string | null = null
  try {
    stored = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    // localStorage 不可用（隐私模式等）——使用默认值。
  }
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  return DEFAULT_MODE
}

/** 把当前模式写到 <html data-theme> 与 <meta name="theme-color">。 */
function applyMode(next: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (next === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', next)
  }
  // background token 解析为当前生效主题的值，浏览器 chrome 色直接读取。
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) {
    const bg = getComputedStyle(root)
      .getPropertyValue('--md-sys-color-background')
      .trim()
    meta.setAttribute('content', bg || '#ffffff')
  }
}

function setMode(next: ThemeMode) {
  mode.value = next
  applyMode(next)
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // 存储不可用——本次选择不持久化即可。
  }
}

/** 只在浏览器里执行一次：读取持久化模式、同步 DOM，并监听系统主题变化。 */
function ensureInit() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  mode.value = getInitialMode()
  applyMode(mode.value)
  if ('matchMedia' in window) {
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    mql.addEventListener('change', () => {
      if (mode.value === 'system') applyMode('system')
    })
  }
}

/**
 * 三态主题（system → light → dark），design-system 的 data-theme 机制。
 * SSR 期间 window/document 不存在：初始模式取默认 dark，首帧主题由 config head
 * 中的内联 pre-paint 脚本处理，客户端挂载后由 ensureInit 接管。
 */
export function useTheme() {
  ensureInit()
  const cycle = () => {
    setMode(mode.value === 'system' ? 'light' : mode.value === 'light' ? 'dark' : 'system')
  }
  return { mode, cycle }
}
