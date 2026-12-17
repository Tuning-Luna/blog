<script setup lang="ts">
import type { IconName } from '../types'

/**
 * 内联 SVG 图标集 —— 从 design-system/components/Icon.tsx（React）按 DOM 契约
 * 移植为 Vue。品牌/强调图标为填充式，其余为 1.75px 描边 Lucide 风格。
 * 新增图标 = 往 FILLED/STROKE 映射表加 path；同一名字不得同时存在于两表。
 */

const props = withDefaults(
  defineProps<{ name: IconName; size?: number }>(),
  { size: 20 },
)

const FILLED: Partial<Record<IconName, string>> = {
  github:
    'M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.34.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.16 1.18a11 11 0 0 1 5.76 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.59.23 2.76.11 3.05.73.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.38-5.25 5.67.41.35.77 1.05.77 2.12 0 1.53-.01 2.76-.01 3.14 0 .3.2.67.8.55A11.52 11.52 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z',
}

const STROKE: Partial<Record<IconName, string>> = {
  external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  arrowLeft: 'M19 12H5M12 5l-7 7 7 7',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42',
  moon: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z',
  monitor: 'M2 4h20v12H2zM8 21h8M12 16v5',
  clock: 'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22ZM12 6v6l4 2',
  calendar: 'M3 4h18v4H3zM3 8h18v12H3zM8 2v4M16 2v4',
  search: 'M11 3a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM21 21l-4.35-4.35',
  chevronUp: 'm18 15-6-6-6 6',
}
</script>

<template>
  <svg
    :width="props.size"
    :height="props.size"
    viewBox="0 0 24 24"
    :fill="FILLED[props.name] ? 'currentColor' : 'none'"
    :stroke="FILLED[props.name] ? 'none' : 'currentColor'"
    stroke-width="1.75"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="FILLED[props.name] || STROKE[props.name]" />
  </svg>
</template>
