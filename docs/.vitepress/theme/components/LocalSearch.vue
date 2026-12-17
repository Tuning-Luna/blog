<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useData, useRouter } from 'vitepress'
// 只做类型引用：MiniSearch 的**运行时**改成 ensureIndex() 里的动态 import。
// 它是本组件唯一的重量级依赖（约 34KB，含 SearchableMap 与编辑距离自动机），
// 而本组件被 SiteHeader 静态 import、SiteHeader 又在每个布局里 —— 静态引入会把
// 这 34KB 塞进「每页都加载」的 theme chunk（实测占该 chunk 的 83%，而主题自身
// 代码只有 7KB）。搜索面板本来就是点开才用，让它跟着按需加载才对，
// 顺带也不会再拖慢首屏。`import type` 在编译后会被完全擦除，不进产物。
import type MiniSearch from 'minisearch'
import localSearchIndex from '@localSearchIndex'
import {
  SEARCH_FIELDS,
  SEARCH_STORE_FIELDS,
  tokenizeCJK,
} from '../../data/search-core'
import M3Icon from './M3Icon.vue'

/**
 * 基于 VitePress 官方本地搜索（themeConfig.search.provider: 'local'）的自定义 UI。
 * 索引由 VitePress 在构建期生成（@localSearchIndex 虚拟模块），用 MiniSearch 查询，
 * 站点保持纯静态、无后端。
 */

interface SearchDoc {
  /** 文档原始 id：即 path（可能带 #anchor） */
  id: string
  title: string
  titles: string[] | string
  text: string
}

const { localeIndex } = useData()
const router = useRouter()

const open = ref(false)
const query = ref('')
const loading = ref(false)
const activeIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const triggerRef = ref<HTMLButtonElement | null>(null)
const panelRef = ref<HTMLDivElement | null>(null)
const listRef = ref<HTMLUListElement | null>(null)
const miniSearch = shallowRef<MiniSearch<SearchDoc> | null>(null)

/* ---------- 索引懒加载 ---------- */

async function ensureIndex() {
  if (miniSearch.value) return
  loading.value = true
  try {
    const chunk = await localSearchIndex[localeIndex.value]?.()
    if (!chunk?.default) return
    // 与索引一起按需拉取（见文件头部关于为什么要动态 import 的说明）。
    const { default: MiniSearchCtor } = await import('minisearch')
    // ⚠️ `loadJSON` 的第一个参数是**JSON 字符串**，它内部会自己 JSON.parse
    //（`loadJS(JSON.parse(json), options)`）。这里再 parse 一次就会把对象喂进去，
    // 触发 `"[object Object]" is not valid JSON`，索引永远建不起来 —— 搜索框因此
    // 完全没结果。官方默认主题的 VPLocalSearchBox 也是直接传 chunk.default。
    miniSearch.value = MiniSearchCtor.loadJSON<SearchDoc>(chunk.default, {
      fields: [...SEARCH_FIELDS],
      storeFields: [...SEARCH_STORE_FIELDS],
      // ⚠️ 索引 JSON 里不含分词器，这里必须传入与构建期（config.ts）**同一份**，
      // 否则查询串与索引里的 token 对不上，搜索会静默地永远没有结果。
      tokenize: tokenizeCJK,
      searchOptions: {
        fuzzy: 0.2,
        prefix: true,
        boost: { title: 4, text: 2, titles: 1 },
      },
    })
  } finally {
    loading.value = false
  }
}

interface TextPart {
  text: string
  mark: boolean
}

function queryTerms(q: string): string[] {
  return [
    ...new Set(
      q
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((t) => t.toLowerCase()),
    ),
  ]
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 按命中词切分文本并标出命中片段（不区分大小写，长词优先避免被短词截断） */
function highlightParts(text: string, terms: string[]): TextPart[] {
  if (!text) return []
  const valid = terms.filter(Boolean).sort((a, b) => b.length - a.length)
  if (!valid.length) return [{ text, mark: false }]
  const re = new RegExp(`(${valid.map(escapeRegExp).join('|')})`, 'gi')
  const parts: TextPart[] = []
  let last = 0
  for (const m of text.matchAll(re)) {
    const i = m.index ?? 0
    if (i > last) parts.push({ text: text.slice(last, i), mark: false })
    parts.push({ text: m[0], mark: true })
    last = i + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), mark: false })
  return parts
}

/** 摘要：围绕首个命中词截取（命中点前留约 30 字），再高亮全部命中词 */
function snippetParts(text: string, terms: string[], max = 120): TextPart[] {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const lower = clean.toLowerCase()
  let idx = -1
  for (const t of terms) {
    const i = lower.indexOf(t)
    if (i !== -1 && (idx === -1 || i < idx)) idx = i
  }
  let start = 0
  if (idx > 40) start = Math.max(0, idx - 30)
  let slice = clean.slice(start, start + max)
  if (start > 0) slice = `…${slice}`
  if (start + max < clean.length) slice = `${slice}…`
  return highlightParts(slice, terms)
}

const results = computed(() => {
  const q = query.value.trim()
  if (!q || !miniSearch.value) return []
  // MiniSearch 运行时在结果里附带 storeFields（path/title/titles/text），
  // 但类型定义未包含，故经 unknown 断言。
  const found = miniSearch.value.search(q) as unknown as Array<
    SearchDoc & { score: number }
  >
  const terms = queryTerms(q)
  return found.slice(0, 16).map((r) => ({
    ...r,
    titleParts: highlightParts(r.title ?? '', terms),
    snippetParts: snippetParts(r.text, terms),
  }))
})

// 查询串变了，旧的选中下标就失效了：不重置的话，先按方向键移到第 8 条、
// 再改关键词把结果缩到 2 条时，Enter 会落空或选错。
watch(query, () => {
  activeIndex.value = 0
})

// 索引异步就绪 / 结果数量变化时把下标夹回合法范围。
watch(results, (list) => {
  if (activeIndex.value >= list.length) activeIndex.value = 0
})

/* ---------- 打开 / 关闭 ---------- */

function setScrollLock(locked: boolean) {
  if (typeof document === 'undefined') return
  document.body.style.overflow = locked ? 'hidden' : ''
}

function openSearch() {
  open.value = true
  activeIndex.value = 0
  setScrollLock(true)
  ensureIndex()
  nextTick(() => inputRef.value?.focus())
}

/** restoreFocus 为 false 时不归还焦点（跳转后由新页面接管，避免焦点闪回触发按钮）。 */
function close(restoreFocus = true) {
  if (!open.value) return
  open.value = false
  query.value = ''
  activeIndex.value = 0
  setScrollLock(false)
  if (restoreFocus) nextTick(() => triggerRef.value?.focus())
}

function go(id: string) {
  close(false)
  router.go(id)
}

/* ---------- 键盘导航 ---------- */

/** 把 Tab 焦点圈在面板内（焦点陷阱）。 */
function trapTab(e: KeyboardEvent) {
  const panel = panelRef.value
  if (!panel) return
  const focusable = panel.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled])',
  )
  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  if (!panel.contains(active)) {
    e.preventDefault()
    first.focus()
  } else if (e.shiftKey && active === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && active === last) {
    e.preventDefault()
    first.focus()
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && open.value) {
    e.preventDefault()
    close()
    return
  }
  if (!open.value) return
  if (e.key === 'Tab') {
    trapTab(e)
    return
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    activeIndex.value = Math.min(
      Math.max(results.value.length - 1, 0),
      activeIndex.value + 1,
    )
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    activeIndex.value = Math.max(0, activeIndex.value - 1)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const r = results.value[activeIndex.value]
    if (r) go(r.id)
  }
}

/** 全局快捷键：/ 打开搜索（输入态不拦截）。 */
function onGlobalKeydown(e: KeyboardEvent) {
  if (e.key === '/' && !open.value) {
    const target = e.target as HTMLElement | null
    const isTyping =
      target?.tagName === 'INPUT' ||
      target?.tagName === 'TEXTAREA' ||
      target?.isContentEditable
    if (!isTyping) {
      e.preventDefault()
      openSearch()
    }
  }
}

onMounted(() => window.addEventListener('keydown', onGlobalKeydown))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown)
  setScrollLock(false)
})
</script>

<template>
  <!-- 触发按钮 -->
  <button
    ref="triggerRef"
    type="button"
    class="m3-icon-button appbar-search-btn"
    aria-label="搜索（按 / 打开）"
    @click="openSearch"
  >
    <M3Icon name="search" :size="20" />
  </button>

  <Teleport to="body">
    <div
      v-if="open"
      class="local-search"
      role="dialog"
      aria-modal="true"
      aria-label="站内搜索"
      @keydown="onKeydown"
      @click.self="close()"
    >
      <div ref="panelRef" class="local-search__panel">
        <div class="local-search__input-wrap">
          <M3Icon name="search" :size="20" class="local-search__icon" />
          <input
            ref="inputRef"
            v-model="query"
            class="local-search__input"
            type="search"
            placeholder="搜索文章标题或内容…"
            aria-label="搜索关键词"
            autocomplete="off"
          />
          <button
            type="button"
            class="local-search__close"
            aria-label="关闭搜索"
            @click="close()"
          >
            <M3Icon name="chevronUp" :size="16" />
          </button>
        </div>

        <p v-if="loading" class="local-search__status">正在加载索引…</p>
        <p v-else-if="query.trim() && results.length === 0" class="local-search__status">
          没有找到与「{{ query }}」相关的结果
        </p>
        <p v-else-if="!query.trim()" class="local-search__status">
          输入关键词开始搜索
        </p>

        <ul v-else ref="listRef" class="local-search__results">
          <li v-for="(r, i) in results" :key="r.id">
            <a
              :href="r.id"
              class="local-search__result"
              :class="{ 'local-search__result--active': i === activeIndex }"
              @click.prevent="go(r.id)"
              @mouseenter="activeIndex = i"
            >
              <span class="local-search__title">
                <template v-for="(part, pi) in r.titleParts" :key="pi">
                  <mark v-if="part.mark" class="local-search__mark">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
              <span v-if="r.titles && r.titles.length" class="local-search__titles">
                {{ (Array.isArray(r.titles) ? r.titles : [r.titles]).join(' › ') }}
              </span>
              <span v-if="r.snippetParts.length" class="local-search__snippet">
                <template v-for="(part, pi) in r.snippetParts" :key="pi">
                  <mark v-if="part.mark" class="local-search__mark">{{ part.text }}</mark>
                  <template v-else>{{ part.text }}</template>
                </template>
              </span>
            </a>
          </li>
        </ul>
      </div>
    </div>
  </Teleport>
</template>
