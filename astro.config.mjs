import { defineConfig } from 'astro/config';

const site = process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined;

export default defineConfig({
  site: site?.href,
  base: site?.pathname === '/' ? undefined : site?.pathname,
  trailingSlash: 'always',
  // 悬停、聚焦或触摸链接时预取目标页；兼容转场播放动效期间页面已在缓存中，动效结束即可显示。
  prefetch: { prefetchAll: true, defaultStrategy: 'hover' },
  devToolbar: { enabled: false },
  markdown: {
    shikiConfig: { theme: 'github-dark-dimmed' },
  },
});
