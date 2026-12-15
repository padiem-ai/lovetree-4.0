// #2608 영어 화면 잇기 남은 곳 — 영어(?lang=en)로 열었을 때 사용자 자료 밖에 한글(가-힣)이 남지 않는지 본다.
// 화면마다 390×740·1440×900 두 크기로 열어 보이는 글자와 접근 이름(aria-label·title·placeholder·alt)을 모은다.
// 사용자 자료는 시험에서 모두 로마자로 둔다 — 남는 한글이 있으면 화면 글이 옮겨지지 않은 것이다.
// 화면 글은 public/v41/i18n/ko.mjs·en.mjs 사전에 모은다(#790 방침). 엔진은 tests/helpers/screen-audit.mjs의 serve를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_I18N_EN_2608_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 영어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 영어 화면 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

const STAMP = '2026-11-20T09:00:00.000Z';
const HANGUL = /[\uAC00-\uD7A3]/;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// 사용자 자료 — 트리 이름·순간 제목·메모·꼬리표 값은 모두 로마자다(감정 이름은 사용자가 고른 말이라 joy로 둔다).
const tree = () => ({
  id: 'tree-a', title: 'Spring Day', subject: 'Notes', createdAt: STAMP, updatedAt: STAMP, createdOrder: 1,
  moments: [
    { id: 'm1', title: 'First moment', note: 'a note', date: '2026-11-20', emotion: 'joy', parentId: null, type: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', createdAt: STAMP, createdOrder: 1, keywords: ['노래:Spring Day'] },
    { id: 'm2', title: 'Second moment', note: 'another note', date: '2026-11-21', emotion: 'joy', parentId: 'm1', type: 'memo', url: '', createdAt: STAMP, createdOrder: 2, keywords: [] },
    { id: 'm3', title: 'Third moment', note: '', date: '2026-11-22', emotion: 'joy', parentId: 'm1', type: 'memo', url: '', createdAt: STAMP, createdOrder: 3, keywords: ['singer:bts'] }
  ]
});
const workspace = (trees) => ({ revision: 1, state: { version: 1, trees, prefs: { theme: 'night' } }, subject: 'tester', writeSubjectBound: true, savedAt: STAMP });

// 한 문서 안에서 보이는 한글을 모은다(그림자 DOM 포함, 화면 밖·숨은 것은 뺀다).
const HANGUL_FN = () => {
  const out = [];
  const seen = new Set();
  const visible = (el) => {
    if (!el) return false;
    try { if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) return false; } catch { /* 무시 */ }
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const push = (kind, el, text) => {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value || !/[\uAC00-\uD7A3]/.test(value)) return;
    const key = kind + '|' + value;
    if (seen.has(key)) return;
    seen.add(key);
    let path = el.tagName.toLowerCase();
    if (el.id) path += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) path += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    out.push(`${kind} ${path} :: ${value.slice(0, 120)}`);
  };
  const walk = (root) => {
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = it.nextNode())) {
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
      if (!visible(el)) continue;
      push('text', el, node.nodeValue);
    }
    for (const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
      if (!visible(el)) continue;
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = el.getAttribute(attr);
        if (value) push(attr, el, value);
      }
    }
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  return out;
};

async function collect(page) {
  const rows = await page.evaluate(HANGUL_FN);
  const out = rows.map((row) => 'shell ' + row);
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const name = frame.url().split('/').pop().split('?')[0];
      for (const row of await frame.evaluate(HANGUL_FN)) out.push(name + ' ' + row);
    } catch { /* 닫히는 프레임 */ }
  }
  return out;
}

function routes(ws) {
  return (route, base) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => route.abort());
    if (!u.pathname.startsWith('/api/')) return route.continue();
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: ws });
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, subject: ws.subject } });
    if (u.pathname === '/api/account/handle') return route.fulfill({ status: 200, json: { ok: true, handle: 'tester' } });
    return route.fulfill({ status: 200, json: { ok: true, items: [] } });
  };
}

async function open(browser, base, hash, { width, ws }) {
  const height = width === 390 ? 740 : 900;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', 'night'); });
  await ctx.route('**/*', (route) => routes(ws)(route, base));
  const page = await ctx.newPage();
  await page.goto(`${base}/v41/?lang=en&account=1${hash}`, { waitUntil: 'load', timeout: 40000 });
  await page.waitForTimeout(2500);
  return { ctx, page };
}

test('#2608 영어 화면에 한글이 남지 않는다 — 책·서재 (390·1440)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const expectClean = async (page, label) => {
    const rows = await collect(page);
    for (const row of rows) failures.push(`${label}: ${row}`);
  };
  try {
    for (const width of [390, 1440]) {
      const withTree = workspace([tree()]);
      // 책 — 첫 펼침면, 순간 상세(꼬리표 줄), 목차
      {
        const { ctx, page } = await open(browser, base, '#my/book', { width, ws: withTree });
        await expectClean(page, `책 ${width} 기본`);
        const frame = page.frames().find((f) => f.url().includes('track59'));
        assert.ok(frame, `책 ${width}: 책 프레임이 있다`);
        await frame.locator('.moment-title-button').first().click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(1200);
        await expectClean(page, `책 ${width} 순간 상세`);
        await frame.evaluate(() => { window.__TRACK59__?.openArchive?.(); }).catch(() => {});
        await page.waitForTimeout(900);
        await expectClean(page, `책 ${width} 목차`);
        await ctx.close();
      }
      // 책 — 빈 트리
      {
        const { ctx, page } = await open(browser, base, '#my/book', { width, ws: workspace([{ ...tree(), moments: [] }]) });
        await expectClean(page, `책 ${width} 빈 트리`);
        await ctx.close();
      }
      // 서재 — 트리가 있는 기본 화면과 트리가 0개인 빈 화면
      {
        const { ctx, page } = await open(browser, base, '#my/shelf', { width, ws: withTree });
        await expectClean(page, `서재 ${width} 기본`);
        await ctx.close();
      }
      {
        const { ctx, page } = await open(browser, base, '#my/shelf', { width, ws: workspace([]) });
        await expectClean(page, `서재 ${width} 빈 화면`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});
