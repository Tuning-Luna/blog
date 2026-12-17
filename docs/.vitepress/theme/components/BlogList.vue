<script setup lang="ts">
/**
 * 博客列表页 —— 遵循 VitePress 官方 createContentLoader 模式（guide/data-loading）。
 *
 * 由 Layout.vue 的 `layout: blog` 分支直接渲染（见 docs/posts/index.md），
 * 因此**不套 .container / .vp-doc**：列表页要用满宽度做「内容 + 右侧粘性分类栏」两列。
 *
 * 过滤状态存在 URL query 里，可分享、可直接刷新恢复：
 *   - cat 一级分类（文件夹推导，见 data/categories.ts），由右侧栏 / 移动端折叠面板 / 卡片芯片触发；
 *   - sub 二级分类（如 software 下的 windows / android），只有分类面板能触发；
 *   - tag 是 frontmatter 的细粒度标签，只能点卡片上的标签触发。
 *   选一级分类时 sub 置空，即「看该分类下的全部」。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { useData, useRouter, withBase } from 'vitepress'
import {
  CATEGORIES,
  categoryOf,
  subcategoryOf,
  type Category,
  type CategoryFacet,
} from '../../data/categories'
import { data as posts } from '../../data/posts.data'
import { formatDate } from '../utils/format'
import BlogCategoryFilter from './BlogCategoryFilter.vue'
import M3IconButton from './M3IconButton.vue'

/** 桌面每页 8 篇；窄屏（<720px）每页 6 篇，减少单列长滚动 */
const DEFAULT_PER_PAGE = 8
const MOBILE_PER_PAGE = 6

type SortOrder = 'new' | 'old'

const { frontmatter } = useData()
const router = useRouter()

/* 分类落地页（/posts/<分类>/）在 frontmatter 里声明预设分类。
   它必须是 ref 的**初始值**，才能参与 SSR —— 否则静态 HTML 仍是一份未筛选的完整列表，
   落地页对搜索引擎就毫无意义（客户端筛选是 hydration 之后才发生的）。 */
const presetCategory = computed(
  () => (frontmatter.value.presetCategory as string | undefined) ?? null,
)
const presetSubcategory = computed(
  () => (frontmatter.value.presetSubcategory as string | undefined) ?? null,
)

const activeCategory = ref<string | null>(presetCategory.value)
const activeSubcategory = ref<string | null>(presetSubcategory.value)
const activeTag = ref<string | null>(null)
const sort = ref<SortOrder>('new')
const page = ref(1)
const perPage = ref(DEFAULT_PER_PAGE)

/* ---------- URL query 同步 ---------- */

/**
 * 把地址栏里的查询串套用到筛选状态上；参数缺省时回退到落地页预设
 * （分类来自 frontmatter，见 docs/posts/<分类>/index.md）。
 *
 * 不能只在 onMounted 里读一次：SPA 导航不会重建 BlogList，
 * 例如在 /posts/?cat=tools 点顶栏「Blog」回到 /posts/ 时路径相同、
 * 只有查询串被清空 —— 不重新解析的话筛选会一直停在「工具」。
 */
function applyLocation() {
  if (typeof window === 'undefined') return
  const q = new URLSearchParams(window.location.search)
  const cat = q.get('cat')
  const sub = q.get('sub')
  const tag = q.get('tag')
  // cat / sub 只要有一个出现就整体以查询串为准（不混入落地页预设的二级），
  // 否则回退到当前落地页的预设分类。
  if (cat !== null || sub !== null) {
    activeCategory.value = cat
    activeSubcategory.value = sub
  } else {
    activeCategory.value = presetCategory.value
    activeSubcategory.value = presetSubcategory.value
  }
  activeTag.value = tag
  sort.value = q.get('sort') === 'old' ? 'old' : 'new'
  const p = Number(q.get('page'))
  page.value = Number.isInteger(p) && p > 0 ? p : 1
}

function syncQuery() {
  if (typeof window === 'undefined') return
  const q = new URLSearchParams()
  if (activeCategory.value) q.set('cat', activeCategory.value)
  if (activeSubcategory.value) q.set('sub', activeSubcategory.value)
  if (activeTag.value) q.set('tag', activeTag.value)
  if (sort.value === 'old') q.set('sort', 'old')
  if (page.value > 1) q.set('page', String(page.value))
  const s = q.toString()
  // 用当前 pathname（已含部署 base）而不是写死 /posts/：
  // 在分类落地页上筛选时不会跳回列表根路径。
  const path = window.location.pathname
  // 保留 history.state：VitePress 在 history.state 里存 scrollPosition，
  // 前进/后退的 popstate 处理依赖它（state 为 null 会直接跳过恢复）。
  window.history.replaceState(window.history.state, '', s ? `${path}?${s}` : path)
}

let restoreRouteHook: (() => void) | null = null
let mq: MediaQueryList | null = null

function syncPerPage() {
  const next = mq?.matches ? MOBILE_PER_PAGE : DEFAULT_PER_PAGE
  if (next === perPage.value) return
  perPage.value = next
  page.value = 1
}

onMounted(() => {
  applyLocation()

  // 窄屏每页 6 篇：用 matchMedia 监听而不是只在挂载时判断，旋屏/改窗口也能跟上
  if ('matchMedia' in window) {
    mq = window.matchMedia('(max-width: 719px)')
    syncPerPage()
    mq.addEventListener('change', syncPerPage)
  }

  // SPA 导航不会重新挂载组件，但 VitePress 每次路由变化（点击链接、前进后退、
  // router.go）都会调用 onAfterRouteChange —— 借此重新对齐筛选与地址栏。
  // 先保存原钩子，卸载时还原，避免覆盖其他消费者。
  const previous = router.onAfterRouteChange
  const handler = async (to: string) => {
    await previous?.(to)
    applyLocation()
  }
  router.onAfterRouteChange = handler
  restoreRouteHook = () => {
    if (router.onAfterRouteChange === handler) router.onAfterRouteChange = previous
  }
})

onBeforeUnmount(() => {
  restoreRouteHook?.()
  mq?.removeEventListener('change', syncPerPage)
})

watch([activeCategory, activeSubcategory, activeTag, sort, page], syncQuery)

/* ---------- 数据 ---------- */

const isFiltered = computed(
  () => !!(activeCategory.value || activeSubcategory.value || activeTag.value),
)

/* 状态条上显示中文分类名（两级用 / 连接）；URL 里被改成未知 slug 时退回显示 slug 本身。 */
const activeCategoryLabel = computed(() => {
  const parent = categoryOf(activeCategory.value)
  if (!parent) return ''
  const child = subcategoryOf(activeCategory.value, activeSubcategory.value)
  return child ? `${parent.label} / ${child.label}` : parent.label
})

/* 落地页的预设分类（二级页会带上 sub）。列表页为 null。 */
const presetPath = computed(() => {
  const cat = categoryOf(presetCategory.value)
  if (!cat) return null
  return { cat, sub: subcategoryOf(presetCategory.value, presetSubcategory.value) }
})

/* 标题取**预设**分类而非实时筛选值 —— 否则在落地页上换个筛选 h1 就跳一下。 */
const pageTitle = computed(
  () => presetPath.value?.sub?.label ?? presetPath.value?.cat.label ?? '博客',
)

/* eyebrow：二级落地页显示它所属的一级名，一眼看出层级；其余不显示。 */
const pageEyebrow = computed(() =>
  presetPath.value?.sub ? presetPath.value.cat.label : '',
)

/* 分类筛选项：只列出真正有文章的类别（所以哪天某个分类清空了就不会出现）。
   一级计数含其下所有子文件夹；顺序取 CATEGORIES 的登记顺序；
   存在但未登记的文件夹按名称追加在后，展示名回退为 slug。 */
const categoryFacets = computed<CategoryFacet[]>(() => {
  const totals = new Map<string, number>()
  const subTotals = new Map<string, number>()
  for (const p of posts) {
    const parent = p.category?.slug
    if (!parent) continue
    totals.set(parent, (totals.get(parent) ?? 0) + 1)
    const child = p.subcategory?.slug
    if (child) {
      const key = `${parent}/${child}`
      subTotals.set(key, (subTotals.get(key) ?? 0) + 1)
    }
  }

  // 逐字段构造而不是展开 Category：注册表只有两级，
  // 展开会把 Category.children（Category[]）带进来，与 CategoryFacet.children 不兼容。
  const build = (c: Category): CategoryFacet => {
    const facet: CategoryFacet = {
      slug: c.slug,
      label: c.label,
      count: totals.get(c.slug) ?? 0,
    }
    const children = c.children
      ?.map((child) => ({
        slug: child.slug,
        label: child.label,
        count: subTotals.get(`${c.slug}/${child.slug}`) ?? 0,
      }))
      .filter((child) => child.count > 0)
    if (children?.length) facet.children = children
    return facet
  }

  const registered = CATEGORIES.filter((c) => totals.has(c.slug)).map(build)
  const unregistered = [...totals.keys()]
    .filter((slug) => !CATEGORIES.some((c) => c.slug === slug))
    .sort()
    .map((slug) => ({ slug, label: slug, count: totals.get(slug)! }))
  return [...registered, ...unregistered]
})

const filtered = computed(() => {
  const list = posts.filter(
    (p) =>
      (!activeCategory.value || p.category?.slug === activeCategory.value) &&
      (!activeSubcategory.value ||
        p.subcategory?.slug === activeSubcategory.value) &&
      (!activeTag.value || p.tags.includes(activeTag.value)),
  )
  // posts 本身按日期倒序；切换「最早」时显式按日期升序重排，同日期仍按 url 兜底
  if (sort.value === 'old') {
    return [...list].sort(
      (a, b) =>
        +new Date(a.date) - +new Date(b.date) || a.url.localeCompare(b.url),
    )
  }
  return list
})

const pageCount = computed(() =>
  Math.max(1, Math.ceil(filtered.value.length / perPage.value)),
)

const paginated = computed(() =>
  filtered.value.slice(
    (page.value - 1) * perPage.value,
    page.value * perPage.value,
  ),
)

watchEffect(() => {
  if (page.value > pageCount.value) page.value = pageCount.value
})

/* ---------- 交互 ---------- */

/**
 * 回到顶部。不写 behavior —— 交给 `html { scroll-behavior: smooth }`（vendor/base.css），
 * 它在 prefers-reduced-motion 分支里已被全局折叠为 auto，无需自己判断。
 */
function scrollToTop() {
  if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
}

/**
 * 点分类：payload 为 { cat: null } 表示「全部」。
 * 再点一次当前选项则取消回到全部；点一级分类会把二级清空（即看该一级下的全部）。
 */
function selectCategory(payload: { cat: string | null; sub: string | null }) {
  const isSame =
    activeCategory.value === payload.cat &&
    activeSubcategory.value === payload.sub
  activeCategory.value = isSame ? null : payload.cat
  activeSubcategory.value = isSame ? null : payload.sub
  page.value = 1
  scrollToTop()
}

function filterTag(name: string) {
  activeTag.value = activeTag.value === name ? null : name
  page.value = 1
  scrollToTop()
}

function clearFilters() {
  activeCategory.value = null
  activeSubcategory.value = null
  activeTag.value = null
  page.value = 1
  scrollToTop()
}

function setSort(next: SortOrder) {
  if (sort.value === next) return
  sort.value = next
  page.value = 1
  scrollToTop()
}

function setPage(n: number) {
  page.value = n
  scrollToTop()
}
</script>

<template>
  <main class="site-main blog-list">
    <div class="blog-list__container">
      <div class="blog-list__layout">
        <div class="blog-list__content">
          <!-- 标题 -->
          <header class="blog-list__header">
            <span v-if="pageEyebrow" class="blog-list__eyebrow">{{ pageEyebrow }}</span>
            <h1 class="blog-list__title">{{ pageTitle }}</h1>
          </header>

          <!-- 窄屏：分类面板折叠在顶部（≥1200px 由右侧粘性栏接管，见 .blog-list__rail） -->
          <details class="blog-filter-mobile">
            <summary class="blog-filter-mobile__summary">分类</summary>
            <BlogCategoryFilter
              :facets="categoryFacets"
              :cat="activeCategory"
              :sub="activeSubcategory"
              :total="posts.length"
              @select="selectCategory"
            />
          </details>

          <!-- 工具栏：文章数 / 筛选状态 + 排序（始终显示） -->
          <div class="blog-list__filterbar">
            <span class="blog-list__filterbar-text" role="status">
              <template v-if="isFiltered">
                <template v-if="activeCategory">分类：{{ activeCategoryLabel }}</template>
                <template v-if="activeCategory && activeTag"> · </template>
                <template v-if="activeTag">标签：{{ activeTag }}</template>
                ·
              </template>
              共 {{ filtered.length }} 篇
            </span>
            <div class="blog-list__tools">
              <button v-if="isFiltered" type="button" class="blog-list__clear" @click="clearFilters">
                清除筛选
              </button>
              <div class="blog-list__sort" role="group" aria-label="排序方式">
                <button
                  type="button"
                  class="blog-list__sort-btn"
                  :class="{ 'is-active': sort === 'new' }"
                  :aria-pressed="sort === 'new'"
                  @click="setSort('new')"
                >
                  最新
                </button>
                <button
                  type="button"
                  class="blog-list__sort-btn"
                  :class="{ 'is-active': sort === 'old' }"
                  :aria-pressed="sort === 'old'"
                  @click="setSort('old')"
                >
                  最早
                </button>
              </div>
            </div>
          </div>

          <!-- 文章列表：自适应多列平面卡片（有封面显示 16:9 缩略图） -->
          <ul v-if="paginated.length" class="blog-list__items">
            <li v-for="p in paginated" :key="p.url">
              <article class="blog-list__item">
                <a
                  v-if="p.cover"
                  class="blog-list__cover"
                  :href="withBase(p.url)"
                  tabindex="-1"
                  aria-hidden="true"
                >
                  <img
                    :src="withBase(p.cover)"
                    :alt="p.title"
                    loading="lazy"
                    width="640"
                    height="360"
                  />
                </a>
                <div class="blog-list__item-body">
                  <div class="blog-list__item-meta">
                    <time :datetime="p.date" class="blog-list__date">
                      {{ formatDate(p.date) }}
                    </time>
                    <span aria-hidden="true">·</span>
                    <span>{{ p.readingTime }} 分钟</span>
                  </div>
                  <a :href="withBase(p.url)" class="blog-list__item-title">{{ p.title }}</a>
                  <p v-if="p.description" class="blog-list__item-desc">
                    {{ p.description }}
                  </p>
                  <div v-if="p.category || p.tags.length" class="blog-list__tags">
                    <button
                      v-if="p.category"
                      type="button"
                      class="blog-list__link blog-list__link--category"
                      :class="{ 'is-active': activeCategory === p.category.slug }"
                      @click="selectCategory({ cat: p.category.slug, sub: null })"
                    >
                      {{ p.category.label }}
                    </button>
                    <button
                      v-for="t in p.tags"
                      :key="t"
                      type="button"
                      class="blog-list__link"
                      :class="{ 'is-active': activeTag === t }"
                      @click="filterTag(t)"
                    >
                      #{{ t }}
                    </button>
                  </div>
                </div>
              </article>
            </li>
          </ul>
          <p v-else class="blog-list__empty">没有匹配的文章。</p>

          <!-- 分页 -->
          <nav v-if="pageCount > 1" class="blog-list__pagination" aria-label="文章分页">
            <button
              type="button"
              class="blog-list__page-btn"
              :disabled="page === 1"
              @click="setPage(page - 1)"
            >
              上一页
            </button>
            <span class="blog-list__page-info">{{ page }} / {{ pageCount }}</span>
            <button
              type="button"
              class="blog-list__page-btn"
              :disabled="page === pageCount"
              @click="setPage(page + 1)"
            >
              下一页
            </button>
          </nav>
        </div>

        <!-- 宽屏：粘性分类栏 -->
        <aside class="blog-list__rail" aria-label="分类筛选">
          <nav class="blog-list__rail-panel">
            <span class="blog-list__rail-eyebrow">分类</span>
            <BlogCategoryFilter
              :facets="categoryFacets"
              :cat="activeCategory"
              :sub="activeSubcategory"
              :total="posts.length"
              @select="selectCategory"
            />
          </nav>
        </aside>
      </div>
    </div>

    <!-- 列表页没有右侧目录栏，回到顶部按钮常驻右下角 -->
    <M3IconButton
      icon="chevronUp"
      label="回到顶部"
      class="blog-list__to-top"
      @click="scrollToTop"
    />
  </main>
</template>
