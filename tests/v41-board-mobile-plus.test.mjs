import test from 'node:test';
import assert from 'node:assert/strict';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../src/domain.js';

// #1919 2: 360×800 휴대폰 보드 — 떠 있는 ＋(#mobile-add)가 카드의 뒤로·앞으로 단추 위에 올라오지 않는다.
// 판 스크롤 칸은 ＋ 자리(아래 띠)에서 끝나므로 스크롤 어느 자리에서도 겹침 0이다(되돌리면 실패).
const REQUIRE = process.env.LT_BOARD_PLUS_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 휴대폰 보드 ＋ 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 휴대폰 보드 ＋ 시험을 건너뜀'; }
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="1280"><rect width="720" height="1280" fill="#897d94"/></svg>';

function makeTree(n) {
  const input = i => ({ subject: '모아둔 순간', title: '세로 영상 시험 ' + String(i + 1).padStart(2, '0') + ' — 기록 화면', note: '', emotion: '설렘', date: '2026-11-' + String(i % 28 + 1).padStart(2, '0'), url: 'https://www.youtube.com/shorts/' + String(10000000000 + i) });
  const time = i => new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString();
  let t = createTree(input(0), time(0));
  for (let i = 1; i < n; i++) t = addMoment(t, input(i), t.moments[0].id, time(i));
  t.id = 'plus-fixture-' + n;
  t.moments = t.moments.map((m, i) => ({ ...m, id: 'fixture-' + i, parentId: i ? 'fixture-0' : null, mediaMetadata: { source: 'youtube', vertical: true }, keywords: [] }));
  t.edges = t.moments.slice(1).map((m, i) => ({ id: 'edge-' + i, kind: 'parent', from: 'fixture-0', to: m.id, reason: '' }));
  return t;
}

test('#1919 360×800 밤: 떠 있는 ＋가 보드 카드 단추를 어느 스크롤 자리에서도 가리지 않는다(겹침 0)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const errors = [];
  try {
    const tree = makeTree(5);
    const state = { version: 1, trees: [tree], prefs: { theme: 'night' } };
    const context = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce', locale: 'ko-KR' });
    try {
      await context.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} });
      await context.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/svg+xml', body: SVG });
        if (u.origin !== base) return route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: { revision: 1, state, subject: 'fixture-account', writeSubjectBound: true, savedAt: '2026-11-28T00:00:00Z' } });
        if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 200, json: { ok: true, items: [], groups: [], shares: [], assets: [], visibility: 'public', discover: false } });
        return route.continue();
      });
      const page = await context.newPage();
      page.on('pageerror', e => errors.push(String(e.message || e)));
      await page.goto(base + '/v41/?account=1#my/board?tree=' + encodeURIComponent(tree.id), { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.writable === true, null, { timeout: 20000 });
      await page.waitForFunction(() => {
        const f = document.getElementById('view'); const d = f?.contentDocument;
        return !!f && !f.hidden && d?.documentElement?.dataset.v41Screen === 'board' && d.querySelectorAll('#cardLayer .card[data-id]').length === 5;
      }, null, { timeout: 25000 });
      await page.waitForTimeout(1200);
      const frame = await (await page.locator('#view').elementHandle()).contentFrame();
      const fr = await page.locator('#view').boundingBox();
      const plus = await page.evaluate(() => {
        const b = document.getElementById('mobile-add');
        if (!b || getComputedStyle(b).display === 'none') return null;
        const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom };
      });
      assert.ok(plus, '＋ 단추가 보인다(쓰기 가능한 내 기록)');
      const P = { l: plus.l - fr.x, t: plus.t - fr.y, r: plus.r - fr.x, b: plus.b - fr.y };
      const meta = await frame.evaluate(() => {
        const vp = document.getElementById('viewport');
        return { max: vp.scrollHeight - vp.clientHeight, boardScroll: vp.classList.contains('board-scroll') };
      });
      assert.ok(meta.boardScroll, '휴대폰은 보드 세로 스크롤 판이다');
      assert.ok(meta.max > 0, '카드가 화면보다 길어 스크롤된다');
      let worst = { area: 0 }, buttons = 0, steps = 0;
      for (let y = 0; y <= meta.max + 6; y += 6) {
        const m = await frame.evaluate(({ P, y }) => {
          const vp = document.getElementById('viewport');
          vp.scrollTop = y;
          const V = vp.getBoundingClientRect();
          const view = { l: V.left, t: V.top, r: V.right, b: V.bottom };
          const inter = (...rs) => Math.max(0, Math.min(...rs.map(r => r.r)) - Math.max(...rs.map(r => r.l))) * Math.max(0, Math.min(...rs.map(r => r.b)) - Math.max(...rs.map(r => r.t)));
          let best = { area: 0, label: '' }, count = 0;
          for (const el of document.querySelectorAll('#cardLayer .card[data-id] button, #cardLayer .card[data-id] a')) {
            if (!el.getClientRects().length) continue;
            count++;
            const b = el.getBoundingClientRect();
            const a = inter({ l: b.left, t: b.top, r: b.right, b: b.bottom }, view, P);
            if (a > best.area) best = { area: Math.round(a), label: el.closest('.card').dataset.id + ' ' + (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 30) };
          }
          return { ...best, count, at: vp.scrollTop };
        }, { P, y });
        buttons = Math.max(buttons, m.count);
        steps++;
        if (m.area > worst.area) worst = m;
      }
      assert.ok(buttons > 0, '카드 단추를 찾았다');
      assert.ok(steps > 20, '스크롤 전 구간을 훑었다');
      assert.equal(worst.area, 0, '＋와 겹치는 카드 단추가 없다 — 최악: ' + worst.label + ' (스크롤 ' + worst.at + 'px, 넓이 ' + worst.area + ')');
      assert.deepEqual(errors, [], '페이지 오류가 없다');
    } finally { await context.close(); }
  } finally { await browser.close(); server.close(); }
});
