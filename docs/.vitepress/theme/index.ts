import type { Theme } from 'vitepress'
import Layout from './Layout.vue'
import './styles/index.css'

// 不做全局组件注册：M3 组件都在各自的 .vue 里显式 import —— 依赖关系可见，
// 也不会把组件及其依赖拖进「每个页面都会加载」的主题 chunk。
// 现有 M3 组件：M3Button / M3IconButton / M3Icon（Card / Section 直接用 vendor 里的
// m3-card / m3-section 类名，无需组件包装）。
// BlogList 同样不在此注册：它由 Layout.vue 的 layout: blog 分支渲染。
export default {
  Layout,
} satisfies Theme
