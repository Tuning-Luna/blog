<script setup lang="ts">
/**
 * 标签索引页（/tags）：列出全部标签及文章数，点击跳转列表页 ?tag= 筛选。
 * 懒加载（defineAsyncComponent），与 BlogList / ArchiveList 共用 posts.data。
 */
import { computed } from 'vue'
import { withBase } from 'vitepress'
import { data as posts } from '../../data/posts.data'

const tags = computed(() => {
  const counts = new Map<string, number>()
  for (const p of posts) {
    for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
})
</script>

<template>
  <main class="site-main page-list">
    <div class="container">
      <header class="page-header">
        <h1 class="page-title">标签</h1>
        <p class="page-desc">共 {{ tags.length }} 个标签</p>
      </header>

      <ul class="tag-cloud">
        <li v-for="t in tags" :key="t.name">
          <a
            class="tag-cloud__item"
            :href="withBase(`/posts/?tag=${encodeURIComponent(t.name)}`)"
          >
            <span>#{{ t.name }}</span>
            <span class="tag-cloud__count">{{ t.count }}</span>
          </a>
        </li>
      </ul>
    </div>
  </main>
</template>
