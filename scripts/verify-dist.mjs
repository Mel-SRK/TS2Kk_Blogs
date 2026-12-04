import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, resolve } from 'node:path';

const distDir = resolve('dist');
const postsDir = resolve('src/content/posts');
const siteUrl = process.env.SITE_URL ? new URL(process.env.SITE_URL) : undefined;
const basePath = siteUrl ? siteUrl.pathname.replace(/\/$/, '') : '';

const errors = [];
const assert = (cond, msg) => {
  if (!cond) errors.push(msg);
};

function walkHtml(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) results.push(...walkHtml(full));
    else if (entry.endsWith('.html')) results.push(full);
  }
  return results;
}

function collectIds(html) {
  const ids = new Set();
  for (const m of html.matchAll(/\sid=(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)) {
    ids.add(m[1] ?? m[2] ?? m[3]);
  }
  return ids;
}

function stripBase(pathname) {
  if (!basePath) return pathname;
  if (pathname === basePath) return '/';
  if (pathname.startsWith(`${basePath}/`)) return pathname.slice(basePath.length);
  return null;
}

function resolveDistTarget(fromFile, rawRef) {
  const ref = rawRef.split('#')[0].split('?')[0];
  if (!ref) return fromFile;

  let relPath;
  if (ref.startsWith('/')) {
    const stripped = stripBase(ref);
    if (stripped === null) return null;
    relPath = stripped.replace(/^\/+/, '');
  } else {
    const relFrom = fromFile.slice(distDir.length + 1);
    const dir = posix.dirname(relFrom);
    relPath = posix.normalize(posix.join(dir === '.' ? '' : dir, ref));
  }

  const candidate = join(distDir, relPath);
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  const asIndex = join(candidate, 'index.html');
  if (existsSync(asIndex) && statSync(asIndex).isFile()) return asIndex;
  return null;
}

// 1. Expected core outputs & post pages/OG cards
const postFiles = readdirSync(postsDir).filter((f) => f.endsWith('.md'));
const postIds = postFiles.map((f) => f.replace(/\.md$/, ''));

for (const core of ['index.html', '404.html', 'about/index.html', 'posts/index.html', 'rss.xml', 'sitemap.xml', 'search-index.json', 'og/site.png']) {
  assert(existsSync(join(distDir, core)), `Missing core output: ${core}`);
}
for (const id of postIds) {
  assert(existsSync(join(distDir, 'posts', id, 'index.html')), `Missing post HTML: posts/${id}/index.html`);
  assert(existsSync(join(distDir, 'og', `${id}.png`)), `Missing post OG card: og/${id}.png`);
}

// 2. HTML link, asset, anchor, SEO, and interactive hook checks
const htmlFiles = walkHtml(distDir);
const idCache = new Map();
const getHtmlIds = (file) => {
  if (!idCache.has(file)) idCache.set(file, collectIds(readFileSync(file, 'utf8')));
  return idCache.get(file);
};

let checkedRefs = 0;
for (const file of htmlFiles) {
  const html = readFileSync(file, 'utf8');
  const relFile = file.slice(distDir.length + 1);

  assert(!html.includes('以 Astro 静默构建'), `Unexpected footer colophon in ${relFile}`);
  assert(!html.includes('>站点地图<'), `Unexpected footer sitemap link in ${relFile}`);
  assert(!/<calleefunc/i.test(html), `Unescaped <CalleeFunc> tag in ${relFile}`);

  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/gi)) {
    const raw = m[1].replace(/&amp;/g, '&');
    if (/^(https?:|mailto:|tel:|data:|javascript:|blob:)/i.test(raw)) continue;

    checkedRefs += 1;
    if (raw.startsWith('#')) {
      const targetId = decodeURIComponent(raw.slice(1));
      assert(getHtmlIds(file).has(targetId), `Broken same-page anchor #${targetId} in ${relFile}`);
      continue;
    }

    const targetFile = resolveDistTarget(file, raw);
    assert(targetFile !== null, `Broken internal ref "${raw}" in ${relFile}`);

    const hashIdx = raw.indexOf('#');
    if (targetFile && hashIdx !== -1 && targetFile.endsWith('.html')) {
      const targetId = decodeURIComponent(raw.slice(hashIdx + 1));
      if (targetId) {
        assert(getHtmlIds(targetFile).has(targetId), `Broken cross-page anchor "${raw}" in ${relFile}`);
      }
    }
  }

  if (siteUrl && relFile !== '404.html') {
    const ogMatch = html.match(/<meta property="og:image" content="([^"]+)"/i);
    assert(Boolean(ogMatch), `Missing og:image in ${relFile}`);
    if (ogMatch) {
      const ogPath = new URL(ogMatch[1]).pathname;
      const resolved = resolveDistTarget(file, ogPath);
      assert(resolved !== null, `og:image target missing in dist for ${relFile}: ${ogMatch[1]}`);
    }
    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    assert(Boolean(ldMatch), `Missing JSON-LD in ${relFile}`);
    if (ldMatch) {
      try {
        JSON.parse(ldMatch[1]);
      } catch (err) {
        assert(false, `Invalid JSON-LD in ${relFile}: ${err.message}`);
      }
    }
  }
}

// 3. Archive & Command Palette interactive hooks
const archiveHtml = readFileSync(join(distDir, 'posts/index.html'), 'utf8');
assert(archiveHtml.includes('data-archive-empty'), 'Archive page missing [data-archive-empty] hook');
assert(archiveHtml.includes('data-cmd-empty'), 'Missing command palette [data-cmd-empty] hook');
assert(archiveHtml.includes('data-post'), 'Archive page missing [data-post] items');

// 4. RSS, Sitemap, and Search Index checks
const rss = readFileSync(join(distDir, 'rss.xml'), 'utf8');
const rssItems = [...rss.matchAll(/<item>/g)].length;
assert(rssItems === postIds.length, `RSS item count (${rssItems}) !== post count (${postIds.length})`);
for (const m of rss.matchAll(/<link>(https?:\/\/[^<]+)<\/link>/g)) {
  const pathname = new URL(m[1]).pathname;
  assert(resolveDistTarget(join(distDir, 'index.html'), pathname) !== null, `Broken RSS link: ${m[1]}`);
}

const sitemap = readFileSync(join(distDir, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
assert(locs.length === postIds.length + 3, `Sitemap URL count (${locs.length}) !== expected (${postIds.length + 3})`);
for (const loc of locs) {
  const pathname = new URL(loc).pathname;
  assert(resolveDistTarget(join(distDir, 'index.html'), pathname) !== null, `Broken sitemap loc: ${loc}`);
}

const searchIndex = JSON.parse(readFileSync(join(distDir, 'search-index.json'), 'utf8'));
assert(Array.isArray(searchIndex) && searchIndex.length === postIds.length, `search-index.json count mismatch`);
for (const item of searchIndex) {
  assert(typeof item.title === 'string' && item.title.length > 0, `Invalid search item title`);
  assert(Array.isArray(item.tags), `Invalid search item tags for ${item.id}`);
  assert(resolveDistTarget(join(distDir, 'index.html'), item.url) !== null, `Broken search-index url: ${item.url}`);
}

if (errors.length > 0) {
  console.error(`Verification failed with ${errors.length} error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log(`Verified ${htmlFiles.length} HTML pages, ${checkedRefs} internal refs/anchors, ${rssItems} RSS items, ${locs.length} sitemap URLs, and ${searchIndex.length} search entries.`);
