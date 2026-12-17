<script setup lang="ts">
import type { Post } from '../../data/posts-core'
import { withBase } from 'vitepress'
import { formatDate } from '../utils/format'

defineProps<{ post: Post; featured?: boolean }>()

/** 标签仍走列表页的就地筛选（没有标签落地页）。 */
const tagHref = (tag: string) => `/posts/?tag=${encodeURIComponent(tag)}`
</script>

<template>
  <article class="blog-card" :class="{ 'blog-card--featured': featured }">
    <a
      v-if="post.cover"
      class="blog-card__cover"
      :href="withBase(post.url)"
      tabindex="-1"
      aria-hidden="true"
    >
      <img
        :src="withBase(post.cover)"
        :alt="post.title"
        loading="lazy"
        width="720"
        height="405"
      />
    </a>

    <div class="blog-card__body">
      <div class="blog-card__meta">
        <time :datetime="post.date">{{ formatDate(post.date) }}</time>
        <span aria-hidden="true">·</span>
        <span>{{ post.readingTime }} 分钟</span>
      </div>

      <h3 class="blog-card__title">
        <a :href="withBase(post.url)">{{ post.title }}</a>
      </h3>

      <p v-if="post.description" class="blog-card__desc">{{ post.description }}</p>

      <div class="blog-card__chips">
        <a
          v-if="post.category"
          class="blog-card__cat"
          :href="withBase(`/posts/${post.category.slug}/`)"
        >
          {{ post.category.label }}
        </a>
        <a
          v-for="t in post.tags"
          :key="t"
          class="blog-card__tag"
          :href="withBase(tagHref(t))"
        >
          #{{ t }}
        </a>
      </div>
    </div>
  </article>
</template>
