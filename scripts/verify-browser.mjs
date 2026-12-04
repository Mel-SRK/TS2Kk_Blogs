import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const distDir = resolve('dist');
const basePath = process.env.BASE_PATH ? process.env.BASE_PATH.replace(/\/$/, '') : '';
const chromeBin = ['chromium', 'google-chrome', 'chromium-browser'].find(
  (bin) => spawnSync('which', [bin], { stdio: 'ignore' }).status === 0,
);

if (!chromeBin) {
  console.error('No Chromium/Chrome binary found on PATH');
  process.exit(1);
}

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

const server = createServer((req, res) => {
  const reqPath = new URL(req.url, 'http://127.0.0.1').pathname;
  const rel = basePath && reqPath.startsWith(basePath) ? reqPath.slice(basePath.length) || '/' : reqPath;
  let filePath = join(distDir, rel.replace(/^\/+/, ''));
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, 'index.html');
  }
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': mimeTypes[extname(filePath)] ?? 'application/octet-stream' });
  res.end(readFileSync(filePath));
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();
const origin = `http://127.0.0.1:${port}${basePath}`;

const profileDir = mkdtempSync(join(tmpdir(), 'ts2kk-verify-'));
const debugPort = 9345;
const chrome = spawn(
  chromeBin,
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${debugPort}`,
    '--window-size=1280,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
try {
  let targets;
  for (let i = 0; i < 30; i += 1) {
    try {
      targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      if (targets.length > 0) break;
    } catch {}
    await sleep(200);
  }
  const pageTarget = targets?.find((t) => t.type === 'page');
  if (!pageTarget) throw new Error('Failed to connect to headless Chromium CDP');

  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((r, j) => {
    ws.addEventListener('open', r);
    ws.addEventListener('error', j);
  });

  let nextId = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const send = async (method, params = {}) => {
    const id = ++nextId;
    const res = await new Promise((r) => {
      pending.set(id, r);
      ws.send(JSON.stringify({ id, method, params }));
    });
    if (res.error) throw new Error(`${method}: ${res.error.message}`);
    return res.result;
  };
  const evalJs = async (expression) => {
    const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text ?? 'Eval error');
    return res.result.value;
  };
  const goto = async (path) => {
    await send('Page.navigate', { url: `${origin}${path}` });
    await sleep(700);
  };

  await send('Page.enable');

  // 1. Exact tag filter: ?tag=C should match exact tag "C" only (not substrings like "CTF" / "Reverse")
  const searchIndex = JSON.parse(readFileSync(join(distDir, 'search-index.json'), 'utf8'));
  const expectedTagC = searchIndex.filter((p) => p.tags.some((t) => t.trim().toLowerCase() === 'c')).length;
  await goto('/posts/?tag=C');
  const exactCount = await evalJs(`document.querySelectorAll('[data-post]:not([hidden])').length`);
  if (exactCount !== expectedTagC) throw new Error(`Expected ${expectedTagC} entries for ?tag=C, got ${exactCount}`);

  // 2. Free-text query: ?q=C should match broader set
  await goto('/posts/?q=C');
  const searchCount = await evalJs(`document.querySelectorAll('[data-post]:not([hidden])').length`);
  if (searchCount <= exactCount) throw new Error(`Expected > ${exactCount} entries for ?q=C, got ${searchCount}`);

  // 3. Empty search state
  await goto('/posts/?q=__no_such_post_xyz__');
  const archiveEmptyVisible = await evalJs(`!document.querySelector('[data-archive-empty]').hidden`);
  if (!archiveEmptyVisible) throw new Error('Archive empty state was not shown for zero matches');

  // 4. Command palette open, search match & empty state
  await evalJs(`document.querySelector('[data-open-command]').click()`);
  await sleep(300);
  const cmdCount = await evalJs(`
    (() => {
      const input = document.querySelector('[data-cmd-input]');
      input.value = 'epitaph';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise((r) => setTimeout(() => r(document.querySelectorAll('[data-cmd-list] > *').length), 250));
    })()
  `);
  if (cmdCount < 1) throw new Error(`Expected command palette matches for "epitaph", got ${cmdCount}`);

  const cmdEmptyVisible = await evalJs(`
    (() => {
      const input = document.querySelector('[data-cmd-input]');
      input.value = '__no_such_post_xyz__';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return new Promise((r) => setTimeout(() => r(!document.querySelector('[data-cmd-empty]').hidden), 250));
    })()
  `);
  if (!cmdEmptyVisible) throw new Error('Command palette empty state was not shown');

  // 5. Article TOC jump
  await goto('/posts/sdb-debugger/');
  const tocJumpOk = await evalJs(`
    (() => {
      const links = Array.from(document.querySelectorAll('.article-contents [data-contents-list] a[href^="#"]'));
      const link = links[Math.min(3, links.length - 1)];
      if (!link) return false;
      const rawHash = link.getAttribute('href');
      const id = decodeURIComponent(rawHash.slice(1));
      const target = document.getElementById(id);
      if (!target) return false;
      link.click();
      return decodeURIComponent(location.hash) === decodeURIComponent(rawHash) && window.scrollY > 0;
    })()
  `);
  if (!tocJumpOk) throw new Error('Article TOC anchor jump failed');

  console.log(`Browser regression passed (exact tag=C: ${exactCount}, search q=C: ${searchCount}, command palette + empty state + TOC jump OK).`);
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  rmSync(profileDir, { recursive: true, force: true });
}
