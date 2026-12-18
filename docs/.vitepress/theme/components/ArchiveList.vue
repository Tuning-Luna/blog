<script setup lang="ts">
/**
 * 归档页（/archive）：按年份分组的全部文章列表。
 * 与 BlogList 一样通过 defineAsyncComponent 懒加载，posts.data 不会进入主题 chunk。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data as posts } from '../../data/posts.data'
import { formatDate } from '../utils/format'

const groups = computed(() => {
  const map = new Map<string, typeof posts>()
  for (const p of posts) {
    const year = formatDate(p.date).slice(0, 4)
    if (!map.has(year)) map.set(year, [])
    map.get(year)!.push(p)
  }
  return [...map.entries()].map(([year, items]) => ({ year, items }))
})
</script>

<template>
  <main class="site-main page-list">
    <div class="container">
      <header class="page-header">
        <h1 class="page-title">归档</h1>
        <p class="page-desc">共 {{ posts.length }} 篇文章，按年份排列</p>
      </header>

      <section v-for="g in groups" :key="g.year" class="archive-year">
        <h2 class="archive-year__title">{{ g.year }}</h2>
        <ul class="archive-list">
          <li v-for="p in g.items" :key="p.url" class="archive-list__item">
            <time class="archive-list__date" :datetime="p.date">
              {{ formatDate(p.date).slice(5) }}
            </time>
            <a class="archive-list__title" :href="withBase(p.url)">{{ p.title }}</a>
            <span v-if="p.category" class="archive-list__cat">{{ p.category.label }}</span>
          </li>
        </ul>
      </section>
    </div>
  </main>
</template>
