<script setup lang="ts">
import { profile } from '../../data/profile'

const year = new Date().getFullYear()
</script>

<template>
  <footer class="site-footer">
    <div class="container site-footer__inner">
      <p class="site-footer__copy">© {{ year }} {{ profile.name }}</p>
    </div>
  </footer>
</template>
