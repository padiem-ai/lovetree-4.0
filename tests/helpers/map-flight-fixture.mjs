import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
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

// 영상 썸네일 답은 빈 보라 칸이 아니라 실제 그림이어야 한다 — 알약 썸네일 후보가 그려지는 것을 확인한다.
function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  return Buffer.concat([len, body, crc]);
}
function crc32(buf) {
  let table = crc32.table || (crc32.table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  }));
  let crc = 0xffffffff;
  for (const b of buf) crc = table[(crc ^ b) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const thumbImage = (() => {
  const w = 64, h = 64;
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8비트 RGB
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const row = y * (w * 3 + 1);
    raw[row] = 0; // 필터 없음
    for (let x = 0; x < w; x++) {
      const p = row + 1 + x * 3;
      // 위/아래 두 띠 색 — 빈 바탕 자리에 대한 눈 확인이 가능하다.
      if (y < h / 2) { raw[p] = 0x2f; raw[p + 1] = 0x8f; raw[p + 2] = 0xc4; }
      else { raw[p] = 0xf2; raw[p + 1] = 0xc5; raw[p + 2] = 0x6d; }
    }
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
})();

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
      if (url.pathname === '/api/youtube/oembed') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '시험 영상', author_name: '시험 채널' }) });
      }
      if (url.origin === new URL(server.url).origin) return route.continue();
      if (url.hostname === 'i.ytimg.com') {
        return route.fulfill({
          status: 200, headers: { 'Access-Control-Allow-Origin': '*' },
          ...(thumbnail || { contentType: 'image/png', body: thumbImage })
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

// #2240 갈림길 트리: 첫 순간(m1)에서 두 갈래가 나뉜다. 배열 순서와 날짜 순서가 다르고(m2가 먼저 적혔지만 m3이 먼저 남긴 순간),
// m4↔m5 관련 연결이 가로지른다. 이어짐 순서의 정답은 forkOrder다.
export const forkOrder = ['m1', 'm3', 'm5', 'm6', 'm2', 'm4'];
const forkSpec = [
  ['m1', null, '2026-01-01', '첫 순간, 길이 갈라지는 곳'],
  ['m2', 'm1', '2026-01-09', '늦게 남긴 갈래의 시작'],
  ['m3', 'm1', '2026-01-03', '먼저 남긴 갈래의 시작'],
  ['m4', 'm2', '2026-01-10', '늦은 갈래의 끝'],
  ['m5', 'm3', '2026-01-04', '먼저 갈래의 첫 잎'],
  ['m6', 'm3', '2026-01-05', '먼저 갈래의 둘째 잎']
];
export function forkTree() {
  const moments = forkSpec.map(([id, parentId, date, title], i) => ({
    id, title, date, emotion: '설렘', note: notes[i % notes.length], parentId,
    url: 'https://www.youtube.com/watch?v=' + (i === 0 ? videoId : 'padiem' + String(i + 1).padStart(5, '0'))
  }));
  const edges = [
    ...moments.filter(m => m.parentId).map(m => ({ from: m.parentId, to: m.id, kind: 'parent' })),
    { from: 'm4', to: 'm5', kind: 'related' }
  ];
  return { id: 'flight-fork-test', title: '갈림길이 있는 트리', subject: '공연', moments, edges };
}

// #2240 60순간 트리(이동 한 번에 막히는 시간 측정용): 둘씩 갈라지는 이진 트리, 날짜는 담은 순서대로.
export function sixtyTree(count = 60) {
  const moments = Array.from({ length: count }, (_, i) => ({
    id: 'n' + i, title: '순간 ' + (i + 1), date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    emotion: '설렘', note: notes[i % notes.length], parentId: i ? 'n' + Math.floor((i - 1) / 2) : null,
    url: 'https://www.youtube.com/watch?v=padiem' + String(i + 1).padStart(5, '0')
  }));
  const edges = moments.filter(m => m.parentId).map(m => ({ from: m.parentId, to: m.id, kind: 'parent' }));
  return { id: 'flight-sixty-test', title: '예순 순간', subject: '공연', moments, edges };
}
