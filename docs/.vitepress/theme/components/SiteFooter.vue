<script setup lang="ts">
import { withBase } from 'vitepress'
import { profile } from '../../data/profile'

const year = new Date().getFullYear()
</script>

<template>
  <footer class="site-footer">
    <div class="container site-footer__inner">
      <p class="site-footer__copy">© {{ year }} {{ profile.name }}</p>
      <nav class="site-footer__links" aria-label="页脚导航">
        <a :href="withBase('/archive')">归档</a>
        <a :href="withBase('/tags')">标签</a>
        <a :href="withBase('/about')">关于</a>
        <a :href="withBase('/feed.xml')">RSS</a>
        <a :href="profile.githubUrl" target="_blank" rel="noreferrer noopener">GitHub</a>
      </nav>
    </div>
  </footer>
</template>
