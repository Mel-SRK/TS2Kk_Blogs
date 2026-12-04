import type { APIRoute, GetStaticPaths } from 'astro';
import { renderPostOgPng } from '../../lib/og';
import { formatDate, formatWordCount, getDisplayTags, getPosts, readingMinutes, wordCount } from '../../lib/posts';

export const getStaticPaths = (async () => {
  const posts = await getPosts();
  return posts.map((post) => ({
    params: { id: post.id },
    props: { post },
  }));
}) satisfies GetStaticPaths;

export const GET: APIRoute = async ({ props }) => {
  const { post } = props;
  const { title, description, pubDate, category, tags } = post.data;
  const meta = `${formatDate(pubDate)} · 约 ${formatWordCount(wordCount(post.body))} 字 · ${readingMinutes(post.body)} 分钟阅读`;
  const png = await renderPostOgPng({ title, description, category, tags: getDisplayTags(tags, 3), meta });

  return new Response(png, {
    headers: { 'Content-Type': 'image/png' },
  });
};
