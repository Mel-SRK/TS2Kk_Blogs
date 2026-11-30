import type { APIRoute } from 'astro';
import { formatDate, getDisplayTags, getPosts, isWipPost, readingMinutes } from '../lib/posts';
import { pathTo } from '../lib/site';

export const GET: APIRoute = async () => {
  const posts = await getPosts();
  const payload = posts.map((post) => {
    const headings = (post.body ?? '')
      .split(/\r?\n/u)
      .map((line) => /^#{2,3}\s+(.+?)\s*#*$/u.exec(line)?.[1]?.trim())
      .filter((heading): heading is string => Boolean(heading))
      .slice(0, 12);

    return {
      id: post.id,
      url: pathTo(`posts/${encodeURIComponent(post.id)}/`),
      title: post.data.title,
      description: post.data.description,
      category: post.data.category,
      tags: post.data.tags,
      displayTags: getDisplayTags(post.data.tags, 3),
      date: formatDate(post.data.pubDate),
      minutes: readingMinutes(post.body),
      wip: isWipPost(post),
      headings,
    };
  });

  return new Response(JSON.stringify(payload), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
