<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import { Content, useData } from 'vitepress'
import HomeLayout from './components/HomeLayout.vue'
import PostLayout from './components/PostLayout.vue'
import SiteFooter from './components/SiteFooter.vue'
import SiteHeader from './components/SiteHeader.vue'

// 列表/归档/标签页懒加载：它们是仅有的需要「整份文章索引」的组件，
// 同步 import 会把数据一起拖进「每页都加载」的主题 chunk。
// 拆成异步 chunk 后，只有访问对应页面才会下载。
const BlogList = defineAsyncComponent(() => import('./components/BlogList.vue'))
const ArchiveList = defineAsyncComponent(() => import('./components/ArchiveList.vue'))
const TagList = defineAsyncComponent(() => import('./components/TagList.vue'))

const { frontmatter, page } = useData()

// 页面布局优先级：
//   1. frontmatter.layout 显式指定（home → 个人主页；blog → 博客列表；post → 文章页）
//   2. 自动识别博客文章路径（posts/*.md）→ 文章页（无需写 layout: post）
//   3. 其余 → 通用文档页
// 列表页必须显式写 layout: blog，否则会被第 2 条判成文章页。
const layout = computed(() => {
  const fm = frontmatter.value.layout
  if (fm) return fm
  if (page.value.relativePath.startsWith('posts/')) return 'post'
  return 'doc'
})
</script>

<template>
  <!-- .site-bg 是 position:fixed 的纯 token 背景层（简约风格：不再加载照片），
       样式见 styles/layout.css；不参与 .site-shell 的 flex 布局，所以留在外面。 -->
  <div class="site-bg" aria-hidden="true" />
  <!-- .site-shell 撑满一屏，.site-main 用 flex:1 吃掉剩余高度：
       内容不足一屏时页脚也会贴住视口底部（详见 styles/layout.css）。
       .site-bg 是 position:fixed，不参与这个 flex 布局，所以留在 shell 外面。 -->
  <div class="site-shell">
    <SiteHeader />
    <HomeLayout v-if="layout === 'home'" />
    <BlogList v-else-if="layout === 'blog'" />
    <ArchiveList v-else-if="layout === 'archive'" />
    <TagList v-else-if="layout === 'tags'" />
    <PostLayout v-else-if="layout === 'post'" />
    <main v-else class="site-main doc-layout">
      <div class="container">
        <div class="vp-doc">
          <Content />
        </div>
      </div>
    </main>
    <SiteFooter />
  </div>
</template>
