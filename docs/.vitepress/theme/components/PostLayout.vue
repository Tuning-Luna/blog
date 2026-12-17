<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Content, useData, withBase } from 'vitepress'
import type { PostNav } from '../../data/posts-core'
import { formatDate } from '../utils/format'
import M3Button from './M3Button.vue'
import M3Icon from './M3Icon.vue'
import M3IconButton from './M3IconButton.vue'
import PostToc from './PostToc.vue'

const { page, frontmatter } = useData()

const title = computed(() => frontmatter.value.title ?? page.value.title)
const description = computed(() => frontmatter.value.description ?? '')
const rawDate = computed(() =>
  frontmatter.value.date ? new Date(frontmatter.value.date).toISOString() : '',
)
const dateText = computed(() => formatDate(rawDate.value))
const tags = computed<string[]>(() => frontmatter.value.tags ?? [])
const lastUpdated = computed(() => {
  const ts = page.value.lastUpdated
  if (!ts) return ''
  return formatDate(new Date(ts).toISOString())
})

// 阅读时长 / 分类 / 前后篇 / 相关文章由 config.ts 的 transformPageData 按页注入到
// `frontmatter.blogNav`（见 data/posts-core.ts 的 navFor）。所以这里不必 import
// 整份文章索引 —— 那份数据也就不会被打进「每页都加载」的主题 chunk。
const nav = computed<PostNav | null>(() => frontmatter.value.blogNav ?? null)
const category = computed(() => nav.value?.category ?? null)
const subcategory = computed(() => nav.value?.subcategory ?? null)
const readingTime = computed(() => nav.value?.readingTime ?? 0)
const older = computed(() => nav.value?.older ?? null)
const newer = computed(() => nav.value?.newer ?? null)
const related = computed(() => nav.value?.related ?? [])

/* ---------- TOC 滚动高亮 ---------- */

const headers = computed(() => page.value.headers ?? [])
const activeId = ref('')
let observer: IntersectionObserver | null = null

function collectIds(nodes: typeof headers.value): string[] {
  const ids: string[] = []
  for (const h of nodes) {
    ids.push(h.slug)
    ids.push(...collectIds(h.children ?? []))
  }
  return ids
}

function setupObserver() {
  observer?.disconnect()
  activeId.value = ''
  if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return
  const ids = collectIds(headers.value)
  if (!ids.length) return
  observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) activeId.value = (e.target as HTMLElement).id
      }
    },
    { rootMargin: '-80px 0px -70% 0px', threshold: 0 },
  )
  for (const id of ids) {
    const el = document.getElementById(id)
    if (el) observer.observe(el)
  }
}

/* ---------- 正文增强：图注 / 点击放大 / 代码横向滚动提示 ---------- */

const contentRef = ref<HTMLElement | null>(null)
const lightbox = ref<{ src: string; alt: string } | null>(null)
const lightboxCloseRef = ref<HTMLButtonElement | null>(null)
let lastFocused: HTMLElement | null = null

/**
 * 把正文图片包成 <figure><figcaption>：
 * alt 同时是图注与无障碍名称（WRITING.md 要求写 alt），空 alt 只加放大能力。
 */
function wrapImages() {
  const root = contentRef.value
  if (!root) return
  root.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
    if (img.closest('figure')) return
    const alt = (img.getAttribute('alt') ?? '').trim()
    img.setAttribute('tabindex', '0')
    img.setAttribute('role', 'button')
    img.setAttribute('aria-label', alt ? `查看大图：${alt}` : '查看大图')
    if (!alt) return

    const figure = document.createElement('figure')
    const caption = document.createElement('figcaption')
    caption.textContent = alt
    const parent = img.parentElement
    if (parent && parent.tagName === 'P' && parent.children.length === 1 && !parent.textContent?.trim()) {
      parent.replaceWith(figure)
    } else {
      img.replaceWith(figure)
    }
    figure.append(img, caption)
  })
}

/** 横向可滚动的代码块加 is-scrollable 类，CSS 在右侧显示渐隐提示；滚到末尾即撤掉。 */
function markScrollableCode() {
  const root = contentRef.value
  if (!root) return
  root.querySelectorAll<HTMLElement>("div[class*='language-']").forEach((block) => {
    const pre = block.querySelector('pre')
    if (!pre) return
    const update = () => {
      const more = pre.scrollWidth > pre.clientWidth + 1 &&
        pre.scrollLeft + pre.clientWidth < pre.scrollWidth - 1
      block.classList.toggle('is-scrollable', more)
    }
    update()
    pre.addEventListener('scroll', update, { passive: true })
  })
}

function openLightbox(img: HTMLImageElement) {
  lastFocused = document.activeElement as HTMLElement | null
  lightbox.value = { src: img.currentSrc || img.src, alt: img.alt }
  document.body.style.overflow = 'hidden'
  nextTick(() => lightboxCloseRef.value?.focus())
}

function closeLightbox() {
  if (!lightbox.value) return
  lightbox.value = null
  document.body.style.overflow = ''
  lastFocused?.focus?.()
  lastFocused = null
}

function onContentClick(e: MouseEvent) {
  const t = e.target as HTMLElement
  if (t.tagName === 'IMG') openLightbox(t as HTMLImageElement)
}

function onContentKeydown(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== ' ') return
  const t = e.target as HTMLElement
  if (t.tagName === 'IMG') {
    e.preventDefault()
    openLightbox(t as HTMLImageElement)
  }
}

/* ---------- 阅读进度条 ---------- */

const progress = ref(0)
let ticking = false

function updateProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight
  progress.value = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0
  ticking = false
}

function onScroll() {
  if (ticking) return
  ticking = true
  requestAnimationFrame(updateProgress)
}

function afterContentChange() {
  setupObserver()
  wrapImages()
  markScrollableCode()
  updateProgress()
}

onMounted(() => {
  afterContentChange()
  window.addEventListener('scroll', onScroll, { passive: true })
})

// flush: 'post' —— 必须等新文章的 DOM 渲染完再找标题/图片节点。
// 默认的 pre 时机在客户端切换文章时 DOM 还是上一篇的，Observer 会绑到
// 即将被移除的旧元素上，TOC 高亮从此失效（首屏正常，所以容易漏测）。
watch(
  () => page.value.relativePath,
  () => {
    closeLightbox()
    afterContentChange()
  },
  { flush: 'post' },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('scroll', onScroll)
  if (typeof document !== 'undefined') document.body.style.overflow = ''
})

/* ---------- 回到顶部 ---------- */

/**
 * 不写 behavior —— 交给 `html { scroll-behavior: smooth }`（vendor/base.css），
 * 它在 prefers-reduced-motion 分支里已被全局折叠为 auto；写死 'smooth' 会绕过
 * 这条无障碍约定（与 BlogList 的处理保持一致）。
 */
function scrollToTop() {
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <main class="site-main post-layout">
    <!-- 阅读进度：固定在最顶部的一条 2px 主色线 -->
    <div class="post-progress" aria-hidden="true">
      <div class="post-progress__bar" :style="{ transform: `scaleX(${progress})` }" />
    </div>

    <!-- 正文列 -->
    <article class="post-layout__content">
      <!-- 目录（窄屏折叠）—— 必须在内容列**内部**。
           放在 .post-layout 下当兄弟节点会让它变成 flex item：它的 flex base size 由
           `width: 100%` 决定（= 容器整宽），而本列是 `flex: 1`（basis 0），负剩余空间
           按 basis 加权分配后几乎全压到本列上，<1200px 时正文被挤成一条竖条。
           与 BlogList 的 .blog-filter-mobile 保持一致（它就在内容列内部），
           见 blog.css 里「同一套双位置做法」那段注释。 -->
      <details v-if="headers.length" class="post-toc-mobile">
        <summary class="post-toc-mobile__summary">目录</summary>
        <PostToc :headers="headers" :active-id="activeId" />
      </details>

      <!-- 返回列表（M3 text button + 前导箭头图标） -->
      <M3Button :href="withBase('/posts/')" variant="text" class="post-back">
        <M3Icon name="arrowLeft" :size="18" />
        返回列表
      </M3Button>

      <header class="post-header">
        <!-- 分类芯片指向**分类落地页**（真实可爬取的地址），不是列表页的查询参数 -->
        <div v-if="category" class="post-header__categories">
          <a
            class="post-header__category"
            :href="withBase(`/posts/${category.slug}/`)"
          >
            {{ category.label }}
          </a>
          <a
            v-if="subcategory"
            class="post-header__category"
            :href="withBase(`/posts/${category.slug}/${subcategory.slug}/`)"
          >
            {{ subcategory.label }}
          </a>
        </div>

        <h1 class="post-header__title">{{ title }}</h1>

        <p v-if="description" class="post-header__desc">{{ description }}</p>

        <div class="post-header__meta">
          <span v-if="dateText" class="post-header__meta-item">
            <time :datetime="rawDate">{{ dateText }}</time>
          </span>
          <span v-if="dateText && readingTime" class="post-header__meta-sep" aria-hidden="true">·</span>
          <span v-if="readingTime" class="post-header__meta-item">
            {{ readingTime }} 分钟
          </span>
          <template v-if="lastUpdated">
            <span class="post-header__meta-sep" aria-hidden="true">·</span>
            <span class="post-header__meta-item">更新于 {{ lastUpdated }}</span>
          </template>
        </div>

        <div v-if="tags.length" class="post-header__tags">
          <a
            v-for="t in tags"
            :key="t"
            class="post-header__tag"
            :href="withBase(`/posts/?tag=${encodeURIComponent(t)}`)"
          >
            #{{ t }}
          </a>
        </div>
      </header>

      <div
        ref="contentRef"
        class="vp-doc"
        @click="onContentClick"
        @keydown="onContentKeydown"
      >
        <Content />
      </div>

      <!-- 相关文章（同标签 / 同分类，构建期算好注入 blogNav.related） -->
      <section v-if="related.length" class="post-related" aria-label="相关文章">
        <h2 class="post-related__title">相关文章</h2>
        <ul class="post-related__list">
          <li v-for="r in related" :key="r.url">
            <a :href="withBase(r.url)">{{ r.title }}</a>
          </li>
        </ul>
      </section>

      <!-- 前后篇 -->
      <nav v-if="older || newer" class="post-nav" aria-label="文章导航">
        <a v-if="older" :href="withBase(older.url)" class="post-nav__card">
          <span class="post-nav__label">上一篇</span>
          <span class="post-nav__title">{{ older.title }}</span>
        </a>
        <a v-if="newer" :href="withBase(newer.url)" class="post-nav__card post-nav__card--right">
          <span class="post-nav__label">下一篇</span>
          <span class="post-nav__title">{{ newer.title }}</span>
        </a>
      </nav>
    </article>

    <!-- 目录（桌面右侧栏）+ 回到顶部 -->
    <aside v-if="headers.length" class="post-toc" aria-label="目录">
      <nav class="post-toc__panel">
        <span class="post-toc__eyebrow">目录</span>
        <PostToc :headers="headers" :active-id="activeId" />
      </nav>

      <!-- 回到顶部：随侧栏吸顶，不随正文滚动 -->
      <M3Button variant="text" class="back-to-top" @click="scrollToTop">
        <M3Icon name="chevronUp" :size="18" /> 回到顶部
      </M3Button>
    </aside>

    <!-- 回到顶部：移动端右下角悬浮图标按钮 -->
    <M3IconButton
      icon="chevronUp"
      label="回到顶部"
      class="back-to-top--float"
      @click="scrollToTop"
    />

    <!-- 图片放大：点击正文图片打开，Esc / 点击遮罩 / 关闭按钮退出 -->
    <Teleport to="body">
      <div
        v-if="lightbox"
        class="post-lightbox"
        role="dialog"
        aria-modal="true"
        aria-label="查看图片"
        @click.self="closeLightbox"
        @keydown.esc="closeLightbox"
      >
        <button
          ref="lightboxCloseRef"
          type="button"
          class="post-lightbox__close"
          aria-label="关闭大图"
          @click="closeLightbox"
        >
          ×
        </button>
        <img class="post-lightbox__img" :src="lightbox.src" :alt="lightbox.alt" />
      </div>
    </Teleport>
  </main>
</template>
