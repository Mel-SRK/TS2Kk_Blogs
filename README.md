# TS2Kk Blog

TS2Kk 的中文技术博客，记录二进制安全、逆向工程、Linux 底层原理与工具开发，也收录参加 CTF 时写下的题解。

[在线阅读](https://mel-srk.github.io/TS2Kk_Blogs/) · [文章归档](https://mel-srk.github.io/TS2Kk_Blogs/posts/) · [关于作者](https://mel-srk.github.io/TS2Kk_Blogs/about/) · [RSS 订阅](https://mel-srk.github.io/TS2Kk_Blogs/rss.xml) · [Sitemap](https://mel-srk.github.io/TS2Kk_Blogs/sitemap.xml)

[![TS2Kk Blog 首页，哑光炭黑纸面、克莱因钴蓝大卫石雕与刊物排版](docs/screenshots/home.webp)](https://mel-srk.github.io/TS2Kk_Blogs/)

## 精选文章

- [沙箱机制详解（Linux）](https://mel-srk.github.io/TS2Kk_Blogs/posts/linux-sandbox-seccomp/) — 系统梳理 Linux 沙箱栈（seccomp BPF、capabilities、namespaces、Landlock 与 LSM）的原理、绕过边界与审计实测。
- [神舟2026 epitaph Writeup](https://mel-srk.github.io/TS2Kk_Blogs/posts/ctf-reverse-shen-zhou2026-epitaph/) — 字节码虚拟机逆向分析、Unicorn 对拍与 Z3 约束求解记录。
- [SDB 调试器开发笔记](https://mel-srk.github.io/TS2Kk_Blogs/posts/sdb-debugger/) — 从 `ptrace` 与软件断点讲起，用 C 实现一个 x86_64 Linux 调试器。

## 站点设计

- **克制典雅的刊物排版**：以哑光深炭纸面、克莱因钴蓝大卫石雕、细线网格分割与宋体中文标题构成安静的阅读氛围；页面切换延续 View Transitions 钴蓝折纸形变转场，遵循 `prefers-reduced-motion` 系统设置。
- **全站检索（`Ctrl+K` / `⌘K`）**：任意页面按 `Ctrl+K`（macOS `⌘K`）或点击顶栏「检索」即可打开静态检索框，支持跨标题、摘要、标签与章节标题的实时多词匹配、关键词高亮、键盘导航、随机阅读一篇与正文字体切换。
- **首页与专题辑录**：呈现精选文章、近期更新、四大专题索引以及「系统与底层原理」「神舟 2026 题解辑」双栏专题目录，方便按脉络阅读。
- **文章归档**：按年份分组，支持分类（带钴蓝滑动指示块）、主题标签、行内 `#tag` 快捷过滤、时间正/倒序切换与关键词高亮，筛选状态自动同步至 URL，可直接分享链接；归档页内按 `Ctrl+/`（macOS `⌘+/`）可快速聚焦搜索框。
- **深度阅读体验**：
  - 顶部阅读进度条与侧边滚动联动目录（窄屏长目录默认折叠），支持一键在**衬线体 / 无衬线体**之间切换并记住偏好。
  - 代码块自动增强为带语言、行数、行号、自动换行与一键复制的静默代码框；宽表格自适应横向滚动；支持 Obsidian Callout、章节链接复制与带图注的图片灯箱预览。
- **静态索引与 SEO**：构建期自动生成兼容子路径的 `sitemap.xml`、`rss.xml`、`search-index.json` 以及 `WebSite` / `BlogPosting` 结构化数据。

## 页面预览

| 文章归档 | 正文阅读 |
| --- | --- |
| [![文章归档选中技术分类和 Linux 标签后的结果](docs/screenshots/archive.webp)](docs/screenshots/archive.webp) | [![SDB 调试器开发笔记的宋体刊头、侧边目录与带行号和换行控制的代码块](docs/screenshots/article.webp)](docs/screenshots/article.webp) |

| 全站检索（`Ctrl+K` / `⌘K`） | 关于作者 |
| --- | --- |
| [![全站检索面板展示近期文章与快捷导航](docs/screenshots/command-palette.webp)](docs/screenshots/command-palette.webp) | [![关于页的个人简介、细线分割研究方向与常用工具](docs/screenshots/about.webp)](docs/screenshots/about.webp) |

<details>
<summary>移动端首页与正文</summary>

<p>
  <img src="docs/screenshots/mobile.webp" width="300" alt="移动端首页的钴蓝色石雕、专题索引与作者简介">
  <img src="docs/screenshots/mobile-article.webp" width="300" alt="移动端 SDB 调试器开发笔记，默认折叠目录">
</p>

</details>

截图采集自 2026-11-30 的 GitHub Pages 子路径构建预览。

## 本地运行

项目使用 [Astro](https://astro.build/) 将 Markdown 编译为纯静态页面，建议使用与部署工作流一致的 **Node.js 24**。

```sh
git clone https://github.com/Mel-SRK/TS2Kk_Blogs.git
cd TS2Kk_Blogs
npm ci
npm run dev
```

默认可在浏览器访问 `http://localhost:4321/`。提交前可依次执行类型检查与静态构建预览：

```sh
npm run check
npm run build
npm run preview
```

## 写文章

在 [`src/content/posts/`](src/content/posts/) 新建 Markdown 文件。文件名会成为网址的一部分，例如 `linux-notes.md` 会生成 `/posts/linux-notes/`。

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

- `title`、`description`、`pubDate` 和 `category` 为必填字段；包含 `待写` 标签的文章会自动标示草稿状态。
- 更换首页精选时，给新文章加上 `featured: true`，再去掉旧文章的精选标记。
- 分享封面可通过 `cover` 指定，有效值见 [`src/content.config.ts`](src/content.config.ts)；站点名、头像路径和作者信息位于 [`src/lib/site.ts`](src/lib/site.ts)。

## 发布到 GitHub Pages

推送到 `main` 分支后，[部署工作流](.github/workflows/deploy.yml) 会自动安装依赖、运行 `npm run check` 与 `npm run build`（自动注入 Pages 子路径），并将 `dist/` 发布到 GitHub Pages；也可以在 [Actions](https://github.com/Mel-SRK/TS2Kk_Blogs/actions/workflows/deploy.yml) 手动触发。

在自己的仓库部署时，前往 **Settings → Pages → Build and deployment**，将 **Source** 设为 **GitHub Actions**。需要在本地检查 GitHub Pages 项目子路径时，可运行：

```sh
SITE_URL=https://mel-srk.github.io/TS2Kk_Blogs/ npm run build
SITE_URL=https://mel-srk.github.io/TS2Kk_Blogs/ npm run preview
```
