import { getCollection, type CollectionEntry } from 'astro:content';
import { pathTo } from './site';

const covers = {
  desk: { alt: '阳光下摊开的红色布面笔记本，旁边放着一支铅笔', position: 'center 53%', width: 1200, height: 900 },
  observatory: { alt: '星空下的射电望远镜，远处亮起一道粉紫色光束', position: 'center 58%', width: 1440, height: 810 },
  terminal: { alt: '暗紫色灯光下的复古电脑和机械键盘', position: 'center 55%', width: 700, height: 700 },
  notebook: { alt: '摊开的笔记本和一支钢笔', position: 'center 52%', width: 700, height: 700 },
  signal: { alt: '雪山间的通信塔亮着一盏粉色信标灯', position: 'center 46%', width: 700, height: 700 },
};

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

export async function getPosts() {
  const posts = await getCollection('posts');
  return posts.sort((a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id));
}

export function isWipPost(post: CollectionEntry<'posts'>) {
  return post.data.tags.includes('待写');
}

export function normalizeTag(tag: string) {
  return tag.normalize('NFKC').trim().toLowerCase();
}

const generalTags = new Set(['ctf', 'writeup', 'write-up', 'write-ups', '待写']);

export function getDisplayTags(tags: string[], limit = 3) {
  const specific = tags.filter((tag) => !generalTags.has(normalizeTag(tag)));
  const pool = specific.length > 0 ? specific : tags.filter((tag) => tag !== '待写');
  return pool.slice(0, limit);
}

export function getRelatedPosts(post: CollectionEntry<'posts'>, posts: CollectionEntry<'posts'>[]) {
  const tags = new Map(post.data.tags.map((tag) => [normalizeTag(tag), tag]));

  for (const tag of generalTags) tags.delete(tag);

  const curated = post.data.related;
  for (const id of curated) {
    if (!posts.some((entry) => entry.id === id)) {
      throw new Error(`文章 ${post.id} 的 related 指向不存在的文章：${id}`);
    }
  }

  return posts
    .filter((entry) => entry.id !== post.id && !isWipPost(entry))
    .map((entry) => {
      const entryTags = new Set(entry.data.tags.map(normalizeTag));
      const shared = [...tags].filter(([tag]) => entryTags.has(tag)).map(([, label]) => label);
      const sameCategory = post.data.category === entry.data.category && post.data.category !== 'Write-ups';
      const rank = curated.indexOf(entry.id);

      return {
        post: entry,
        topics: shared.length ? shared.slice(0, 2) : [entry.data.category],
        score: shared.length * 2 + Number(sameCategory),
        rank: rank === -1 ? Infinity : rank,
      };
    })
    .filter(({ score, rank }) => score > 0 || rank !== Infinity)
    .sort((a, b) => a.rank - b.rank || b.score - a.score)
    .slice(0, Math.max(3, curated.length))
    .map(({ post: entry, topics }) => ({ post: entry, topics }));
}

export function getCover(cover: CollectionEntry<'posts'>['data']['cover']) {
  return { src: pathTo(`images/${cover}.webp`), ...covers[cover] };
}

export function formatDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}.${month}.${day}`;
}

export function accessibleDate(date: Date) {
  return dateFormat.format(date);
}

export function wordCount(body = '') {
  const prose = body.replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[^\n]*/gm, '');
  const chinese = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = prose.match(/[a-z\d]+(?:['’-][a-z\d]+)*/gi)?.length ?? 0;
  return chinese + words;
}

export function formatWordCount(count: number) {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}k`;
  return String(count);
}

export function readingMinutes(body = '') {
  const prose = body.replace(/^[ \t]*```[^\n]*\n[\s\S]*?^[ \t]*```[^\n]*/gm, '');
  const chinese = prose.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = prose.match(/[a-z\d]+(?:['’-][a-z\d]+)*/gi)?.length ?? 0;
  return Math.max(1, Math.ceil(chinese / 350 + words / 220));
}

export function getSiteStats(posts: CollectionEntry<'posts'>[]) {
  const published = posts.filter((post) => !post.data.example);
  const techCount = published.filter((post) => post.data.category === '技术').length;
  const writeupCount = published.filter((post) => post.data.category === 'Write-ups').length;
  const uniqueTags = new Set(published.flatMap((post) => post.data.tags.map(normalizeTag)));
  const totalWords = published.reduce((sum, post) => sum + wordCount(post.body), 0);

  return {
    total: published.length,
    techCount,
    writeupCount,
    tagCount: uniqueTags.size,
    totalWords,
    latestDate: published[0]?.data.pubDate,
  };
}
