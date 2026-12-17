# vendor/ — 从 design-system 复制的 CSS（自包含实现）

本目录是 **MD3 × Glassmorphism 设计系统**中本博客实际用到的 CSS 的**复制副本**，让博客仓库自包含、不依赖外层 `design-system/` 目录（该目录为参考，不随本仓库提交）。

来源：`design-system/`（2026-08-16 从 Tuning-Luna.github.io 提取的资源包），复制日期 2026-08-22。

## 包含

- `tokens.css`（含 `@import './colors.css'`）、`colors.css`、`base.css`、`site-background.css`、`utilities.css`
- `components/`：Button / Card / IconButton / Section / AppBar（Chip / Stat 无消费方，未复制）

## 规范文档

完整的设计系统使用规范见仓库根目录的 [`DESIGN.md`](../../../../DESIGN.md)（原 `design-system/AGENT-GUIDE.md`），
速查表见 [`design/tokens-reference.md`](../../../../design/tokens-reference.md) 与
[`design/components.md`](../../../../design/components.md)。

## 同步方法

若上层 `design-system/` 更新，按需重新复制同名文件覆盖即可：

```sh
cp design-system/theme/tokens.css docs/.vitepress/theme/vendor/
cp design-system/components/Button.css docs/.vitepress/theme/vendor/components/
```

## 约束（与 design-system 一致）

- 颜色/字号/圆角/间距/阴影/时长一律 `var(--md-*)`，NEVER 手改 `colors.css`（生成物）。
- 玻璃用标准配方（color-mix + backdrop-filter + glass-highlight），主题双通道（data-theme + prefers-color-scheme）。
- 站点层叠样式写在 `docs/.vitepress/theme/styles/`，不要改 `vendor/` 里的副本。
