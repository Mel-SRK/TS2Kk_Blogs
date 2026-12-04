import type { APIRoute } from 'astro';
import { renderSiteOgPng } from '../../lib/og';
import { formatWordCount, getPosts, getSiteStats } from '../../lib/posts';
import { siteName, siteProfile } from '../../lib/site';

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const stats = getSiteStats(posts);
  const summary = `${stats.total} 篇文章 · ${stats.techCount} 篇技术笔记 · ${stats.writeupCount} 篇 CTF 题解 · 约 ${formatWordCount(stats.totalWords)} 字`;
  const png = await renderSiteOgPng({
    title: siteName,
    bio: siteProfile.bio,
    summary,
  });

  return new Response(png, {
    headers: { 'Content-Type': 'image/png' },
  });
};
