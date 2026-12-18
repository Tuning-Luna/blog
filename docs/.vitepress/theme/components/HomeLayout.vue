<script setup lang="ts">
import { computed } from 'vue'
import { useData, withBase } from 'vitepress'
import type { Post } from '../../data/posts-core'
import { CATEGORIES } from '../../data/categories'
import { profile } from '../../data/profile'
import BlogCard from './BlogCard.vue'
import M3Button from './M3Button.vue'

const { frontmatter, site } = useData()

const categories = CATEGORIES

/* 「精选 / 最新」由 config.ts 的 transformPageData 按页注入（FEATURED / HOME_LATEST_COUNT），
   这里只负责渲染 —— 于是首页也不必 import 整份文章索引。 */
const featured = computed<Post[]>(() => frontmatter.value.featuredPosts ?? [])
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
            <M3Button :href="profile.siteUrl" variant="text">个人主页</M3Button>
            <M3Button :href="profile.githubUrl" variant="text">GitHub</M3Button>
          </div>
          <nav class="home-hero__cats" aria-label="分类入口">
            <a
              v-for="c in categories"
              :key="c.slug"
              class="home-hero__cat"
              :href="withBase(`/posts/${c.slug}/`)"
            >
              {{ c.label }}
            </a>
          </nav>
        </div>
      </div>
    </section>

    <!-- 精选（frontmatter.featured: true，最多 3 篇） -->
    <section v-if="featured.length" class="home-section home-featured">
      <div class="container">
        <header class="home-section__header">
          <h2 class="home-section__title">精选</h2>
        </header>
        <div class="home-featured__grid">
          <BlogCard v-for="p in featured" :key="p.url" :post="p" featured />
        </div>
      </div>
    </section>

    <!-- 最新文章 -->
    <section class="home-section home-latest">
      <div class="container">
        <header class="home-section__header">
          <h2 class="home-section__title">最新文章</h2>
          <a class="home-section__more" :href="withBase('/posts/')">查看全部 →</a>
        </header>
        <div class="home-latest__grid">
          <BlogCard v-for="p in latest" :key="p.url" :post="p" />
        </div>
      </div>
    </section>
  </main>
</template>
