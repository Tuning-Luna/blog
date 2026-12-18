<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import type { Post } from '../../data/posts-core'
import { profile } from '../../data/profile'
import BlogCard from './BlogCard.vue'
import M3Button from './M3Button.vue'

const { frontmatter, site } = useData()

/* 最新文章由 config.ts 的 transformPageData 按页注入（HOME_LATEST_COUNT），
   这里只负责渲染 —— 于是首页也不必 import 整份文章索引。 */
const latest = computed<Post[]>(() => frontmatter.value.latestPosts ?? [])
</script>

<template>
  <main class="site-main home-page">
    <!-- Hero：纯排版、无卡片无装饰，头像 + 名字 + 一句话定位 + 入口 -->
    <section class="home-hero">
      <div class="container home-hero__inner">
        <img
          class="home-hero__avatar"
          :src="profile.avatarUrl"
          :alt="`${profile.name} 的头像`"
          width="72"
          height="72"
          loading="lazy"
        />
        <div class="home-hero__text">
          <h1 class="home-hero__name">{{ profile.name }}</h1>
          <p class="home-hero__tagline">{{ site.description }}</p>
          <div class="home-hero__actions">
            <M3Button :href="withBase('/posts/')">查看博客</M3Button>
            <M3Button :href="profile.siteUrl" variant="tonal">个人主页</M3Button>
            <M3Button :href="profile.githubUrl" variant="tonal">GitHub</M3Button>
          </div>
        </div>
      </div>
    </section>

    <!-- 最新文章：无分区标题，直接接在 Hero 下方 -->
    <section v-if="latest.length" class="home-section home-latest">
      <div class="container">
        <div class="home-latest__grid">
          <BlogCard v-for="p in latest" :key="p.url" :post="p" />
        </div>
      </div>
    </section>
  </main>
</template>
