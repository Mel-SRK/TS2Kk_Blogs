# TS2Kk Blog

TS2Kk 的中文技术博客，记录二进制安全、逆向工程、Linux 底层原理与工具开发，也收录参加 CTF 时写下的完整题解。

[在线阅读](https://mel-srk.github.io/TS2Kk_Blogs/) · [文章归档](https://mel-srk.github.io/TS2Kk_Blogs/posts/) · [关于作者](https://mel-srk.github.io/TS2Kk_Blogs/about/) · [RSS 订阅](https://mel-srk.github.io/TS2Kk_Blogs/rss.xml) · [Sitemap](https://mel-srk.github.io/TS2Kk_Blogs/sitemap.xml)

[![TS2Kk Blog 首页，钴蓝色石雕、刊头、专题网格与快速检索入口](docs/screenshots/home.webp)](https://mel-srk.github.io/TS2Kk_Blogs/)

## 精选入口

- [神舟2026 epitaph Writeup](https://mel-srk.github.io/TS2Kk_Blogs/posts/ctf-reverse-shen-zhou2026-epitaph/) — 字节码虚拟机逆向分析、Unicorn 对拍与 Z3 Tseitin CNF 约束求解实录。
- [SDB 调试器开发笔记](https://mel-srk.github.io/TS2Kk_Blogs/posts/sdb-debugger/) — 从 `ptrace` 与 `INT3` 讲起，用 C 实现一个 x86_64 Linux 调试器。

## 设计与交互特性

- **钴蓝刊物视觉系统（REV.03）**：以深炭底色、细密工程网格、钴蓝斜切几何体（`#293DC9`）与大卫石雕构成统一识别语言；支持页面间 View Transitions 钴蓝折纸形变转场与微视差深度响应，完整遵循 `prefers-reduced-motion` 系统偏好。
- **全局命令面板（`Ctrl+K` / `⌘K`）**：任意页面按下 `Ctrl+K`（macOS `⌘K`）或点击顶栏「检索」即可呼出零依赖静态命令面板，基于构建期生成的 `search-index.json` 支持跨标题、摘要、标签与章节标题的实时多词检索、关键词高亮、键盘导航、随机漫步一篇与正文阅读字体切换。
- **首页专题脉络**：展示 `0x01`–`0x04` 专题计数网格、精选主推卡片、最近文章列表，以及「Linux 底层与二进制工具开发」「神舟 2026 · 赣网杯全方向复盘」两组精选专题脉络；作者名片支持一键复制邮箱。
- **文章归档与即时检索**：按年份分组并显示实时篇数，支持分类（带钴蓝滑动指示块）、主题标签、行内 `#tag` 快捷过滤、时间正/倒序切换与关键词 `<mark>` 高亮，所有筛选与排序状态同步至 URL，可直接分享链接；归档页内按 `Ctrl+/`（macOS `⌘+/`）可快速聚焦搜索框。
- **深度技术阅读体验**：
  - 顶部阅读进度条与侧边联动目录（窄屏自动折叠长目录），支持在正文顶部一键切换 **衬线体（Noto Serif）/ 无衬线体（Geist + 系统黑体）** 并本地记忆。
  - 代码块自动增强为带语言标识、行数统计、**行号**、**自动换行（`WRAP`）** 与一键复制反馈的精装代码框。
  - 支持 Obsidian Callout 引用块、全宽自适应横向滚动表格、章节锚点链接复制、WIP 未完成提示条以及带图片说明的 `<dialog>` 灯箱放大预览。
- **静态 SEO 与工程化**：构建期自动生成兼容子路径的 `sitemap.xml`、`rss.xml`、`search-index.json` 以及 `WebSite` / `BlogPosting` JSON-LD 结构化数据，并通过零错误、零警告的 Astro & TypeScript 静态校验。

## 界面预览

| 文章归档 | 正文阅读与代码块 |
| --- | --- |
| [![文章归档选中技术分类和 Linux 标签后的结果](docs/screenshots/archive.webp)](docs/screenshots/archive.webp) | [![SDB 调试器开发笔记的侧边目录、字号字体切换与带行号和换行控制的代码块](docs/screenshots/article.webp)](docs/screenshots/article.webp) |

| 全局命令面板（`Ctrl+K` / `⌘K`） | 关于作者与站点数据概览 |
| --- | --- |
| [![全局命令面板展示文章索引与快捷命令](docs/screenshots/command-palette.webp)](docs/screenshots/command-palette.webp) | [![关于页的站点数据概览、可跳转研究方向卡片和工具链](docs/screenshots/about.webp)](docs/screenshots/about.webp) |

<details>
<summary>移动端首页与正文</summary>

<p>
  <img src="docs/screenshots/mobile.webp" width="300" alt="移动端首页的钴蓝色石雕、快速检索入口与专题网格">
  <img src="docs/screenshots/mobile-article.webp" width="300" alt="移动端 SDB 调试器开发笔记，单行操作栏与默认折叠目录">
</p>

</details>

截图采集自 2026-11-30 的 `REV.03` 构建版本（GitHub Pages 子路径构建预览）。

## 本地运行

项目使用 [Astro](https://astro.build/) 将 Markdown 编译为纯静态站点，建议使用与部署工作流一致的 **Node.js 24**。

```sh
git clone https://github.com/Mel-SRK/TS2Kk_Blogs.git
cd TS2Kk_Blogs
npm ci
npm run dev
```

默认可在浏览器访问 `http://localhost:4321/`。提交前建议依次运行类型检查与构建预览：

```sh
npm run check
npm run build
npm run preview
```

## 写文章

在 [`src/content/posts/`](src/content/posts/) 新建 Markdown 文件。文件名会成为文章 URL 的一部分，例如 `linux-notes.md` 会生成 `/posts/linux-notes/`。

```markdown
---
title: Linux 调试笔记
description: 记录这次排查的现象、判断和结果。
pubDate: '2026-11-30'
category: 技术
tags: [Linux, 调试]
---

## 问题背景

在这里开始写正文。
```

- `title`、`description`、`pubDate` 和 `category` 为必填字段；包含 `待写` 标签的文章会自动展示 `WIP` 标记与状态提示。
- 更换首页精选时，给新文章添加 `featured: true` 并移除旧文章的精选标记。
- 分享封面可通过 `cover` 指定，有效值见 [`src/content.config.ts`](src/content.config.ts)；站点名、头像路径和作者信息位于 [`src/lib/site.ts`](src/lib/site.ts)。

## 发布到 GitHub Pages

推送到 `main` 分支后，[部署工作流](.github/workflows/deploy.yml) 会自动安装依赖、执行 `npm run check` 与 `npm run build`（自动注入 Pages 实际子路径），并将 `dist/` 发布到 GitHub Pages；也可以在 [Actions](https://github.com/Mel-SRK/TS2Kk_Blogs/actions/workflows/deploy.yml) 手动触发。

如果要在自己的仓库部署，请前往 **Settings → Pages → Build and deployment**，将 **Source** 设为 **GitHub Actions**。需要在本地完整验证 GitHub Pages 项目子路径时，可运行：

```sh
SITE_URL=https://mel-srk.github.io/TS2Kk_Blogs/ npm run build
SITE_URL=https://mel-srk.github.io/TS2Kk_Blogs/ npm run preview
```
