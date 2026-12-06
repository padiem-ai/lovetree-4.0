import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listenOnSafePort } from './safe-port.mjs';

const mapUrl = '/v41/views/track56-network.html';
const rootDefault = fileURLToPath(new URL('../../public', import.meta.url));
const mime = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

export async function serveFlightMap(root = rootDefault) {
  const server = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(root, '.' + pathname);
      const relative = path.relative(root, file);
      if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('시험 자료 경로');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  const port = await listenOnSafePort(server, '127.0.0.1', { port: 0 });
  return {
    url: 'http://127.0.0.1:' + port + mapUrl,
    close: () => new Promise(resolve => server.close(resolve))
  };
}

export const videoId = 'padiem00001';

const titles = ['첫 공연의 불빛', '곡이 끝나고 나눈 인사', '다시 만난 날'];
const notes = ['첫 소절이 시작되던 순간을 기억하고 싶어요.', '끝나고도 한참 여운이 남았어요.', '함께 기다린 시간까지 기억해요.'];
export function flightTree({ linked = true, count = 3 } = {}) {
  const dateOrder = [3, 1, 2];
  const moments = Array.from({ length: count }, (_, i) => ({
    id: 'm' + (i + 1),
    title: titles[i] || '공연을 기억하는 순간 ' + (i + 1),
    date: new Date(Date.UTC(2026, 0, i < 3 ? dateOrder[i] : i + 1)).toISOString().slice(0, 10),
    emotion: '설렘',
    note: notes[i % notes.length],
    url: 'https://www.youtube.com/watch?v=' + (i === 0 ? videoId : 'padiem' + String(i + 1).padStart(5, '0')),
    parentId: i && linked ? (i === 2 ? 'm1' : 'm' + i) : null
  }));
  const edges = moments.filter(m => m.parentId).map(m => ({ from: m.parentId, to: m.id, kind: 'parent' }));
  return { id: 'flight-test', title: '공연을 기억하는 순간', subject: '공연', moments, edges };
}

export async function openFlightMap(browser, server, {
  tree = flightTree(), width = 1440, height = width === 390 ? 844 : 900, theme = 'night',
  reducedMotion = 'no-preference', hasTouch = false, thumbnail, beforeOpen
} = {}) {
  const context = await browser.newContext({ viewport: { width, height }, locale: 'ko-KR', reducedMotion, hasTouch });
  try {
    const requests = [];
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(server.url).origin) return route.continue();
      if (url.hostname === 'i.ytimg.com') {
        const fallback = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="100%" height="100%" fill="#37315e"/></svg>';
        return route.fulfill({
          status: 200, headers: { 'Access-Control-Allow-Origin': '*' },
          ...(thumbnail || { contentType: 'image/svg+xml', body: fallback })
        });
      }
      if (url.hostname === 'www.youtube-nocookie.com' && url.pathname.startsWith('/embed/')) {
        requests.push(url);
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>시험 영상</title>' });
      }
      return route.fulfill({ status: 404 });
    });
    await context.addInitScript(({ tree, theme }) => {
      localStorage.setItem('lt41.theme', theme);
      window.LT41 = { source: 'server', writable: true, owned: true, tree, trees: [tree] };
    }, { tree, theme });
    if (beforeOpen) await context.addInitScript(beforeOpen);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(server.url);
    await page.waitForFunction(() => window.__lt?.dots().length > 0 && !!document.querySelector('.lt-screen-toolbar'));
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    return { context, page, requests, errors };
  } catch (error) {
    await context.close();
    throw error;
  }
}

export async function revealFlyButton(page) {
  const button = page.locator('#mapFlyBtn');
  if (await button.count() === 1 && !await button.isVisible()) {
    await page.locator('.lt-toolbar-more').click();
  }
  return button;
}
