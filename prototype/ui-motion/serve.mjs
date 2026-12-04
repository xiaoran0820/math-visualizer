// 动效原型的本地服务：只读地提供原型页面、App 的作图引擎（public/lib）、内置示例和两份前端库。
// 不改 public/ 里的任何文件，也不经过 App 的 server.js（不连模型）。
// 用法（在 math-visualizer 目录下）：node prototype/ui-motion/serve.mjs   然后打开 http://127.0.0.1:4317/
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url))); // math-visualizer/
const PORT = Number(process.env.PORT) || 4317;
const HOST = '127.0.0.1';

// 只开放这几处（都是只读）；其余一律 404
const ALLOW = [
  'prototype/ui-motion/',
  'public/lib/',
  'public/examples.js',
  'public/styles.css',
  'node_modules/katex/dist/',
  'node_modules/jsxgraph/distrib/',
];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.md': 'text/plain; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  let path;
  try {
    path = decodeURIComponent(new URL(req.url, `http://${HOST}`).pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (path === '/' || path === '/prototype/ui-motion') {
    res.writeHead(302, { Location: '/prototype/ui-motion/' }).end();
    return;
  }
  if (path.endsWith('/')) path += 'index.html';
  const rel = normalize(path).replace(/^[/\\]+/, '');
  const file = resolve(ROOT, rel);
  const inside = file.startsWith(ROOT + sep) && ALLOW.some((p) => rel.split(sep).join('/').startsWith(p));
  if (!inside) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
    return;
  }
  try {
    const st = await stat(file);
    if (!st.isFile()) throw new Error('not a file');
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`动效原型：http://${HOST}:${PORT}/  （根目录 ${join(ROOT)}，只读）`);
});
