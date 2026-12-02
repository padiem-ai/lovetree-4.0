import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
// PORT를 주지 않으면 OS가 빈 포트를 준다(막힌 포트 구간이 있는 PC에서도 열린다). 열린 주소는 아래 한 줄에 적는다.
const port = Number(process.env.PORT || 0);
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.woff2': 'font/woff2', '.md': 'text/markdown; charset=utf-8'
};

const server = createServer(async (request, response) => {
  const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  const target = normalize(join(root, pathname));
  if (!target.startsWith(root)) { response.writeHead(403).end('Forbidden'); return; }
  const file = pathname.endsWith('/') ? join(target, 'index.html') : target;
  try {
    const body = await readFile(file);
    response.writeHead(200, {
      'Content-Type': types[extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }).end(body);
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});
server.listen(port, '127.0.0.1', () => {
  console.log(`LoveTree reference preview: http://127.0.0.1:${server.address().port}/reference/compare/`);
});
