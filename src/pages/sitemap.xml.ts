import type { APIRoute } from 'astro';
import { getPosts } from '../lib/posts';
import { pathTo } from '../lib/site';

const xmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

function escapeXml(value: string) {
  return value.replace(/[&<>"']/gu, (char) => xmlEntities[char] ?? char);
}

export const GET: APIRoute = async ({ site, url }) => {
  const origin = site ?? url;
  const posts = await getPosts();
  const latestIso = posts[0]?.data.pubDate.toISOString().slice(0, 10);

  const staticRoutes = [
    { path: pathTo(), lastmod: latestIso, priority: '1.0' },
    { path: pathTo('posts/'), lastmod: latestIso, priority: '0.9' },
    { path: pathTo('about/'), lastmod: latestIso, priority: '0.7' },
  ];

  const postRoutes = posts.map((post) => ({
    path: pathTo(`posts/${encodeURIComponent(post.id)}/`),
    lastmod: post.data.pubDate.toISOString().slice(0, 10),
    priority: post.data.featured ? '0.9' : '0.8',
  }));

  const entries = [...staticRoutes, ...postRoutes].map(({ path, lastmod, priority }) => {
    const loc = escapeXml(new URL(path, origin).href);
    return `  <url>
    <loc>${loc}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}
    <priority>${priority}</priority>
  </url>`;
  });

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('\n')}
</urlset>
`;

  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
