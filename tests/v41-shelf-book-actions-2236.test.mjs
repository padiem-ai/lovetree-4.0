// #2233 · #2236: 서재의 '책 열기 선택'은 설정 창에만 있고, 책 아래 단추는 '공유·⋯' 한 쌍으로 같은 자리에 있다.
// ⋯ 메뉴는 이름·표지 바꾸기 / 꼬리표 정리 / 순간 정리(N) 셋뿐(공유 없음)이고, 서재 판 안에서 열린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = '화면 시험용 브라우저가 없어 건너뜀';
} catch { skip = 'playwright 패키지가 없어 건너뜀'; }

function tree(name, subject, n) {
  const at = (i) => `2026-11-${String(i + 1).padStart(2, '0')}`;
  let t = createTree({ subject, title: name, date: at(0), emotion: '설렘', note: '서재 화면 확인용 첫 기록', url: '' }, at(0));
  for (let i = 1; i < n; i += 1) t = addMoment(t, { subject, title: `${subject} 순간 ${i + 1}`, date: at(i), emotion: '설렘', note: '서재 화면 확인용 기록', url: '' }, t.moments[0].id, at(i));
  return t;
}
const trees = [tree('음악 여행', '음악', 5), tree('가족 기록', '가족', 3), tree('여름 바다', '여행', 4)];

async function openShelf(browser, base, { width, height, theme = 'night', stats = null }) {
  const { ctx, page } = await openShellState(browser, base, {
    kind: 'member', screen: 'shelf', width, height, theme,
    tree: trees[0], extraTrees: trees.slice(1), prefs: { displayName: '시험 계정' }, stats
  });
  const frame = page.frames().find(f => /track32-bookshelf/.test(f.url()));
  assert.ok(frame, '서재 프레임이 열린다');
  await frame.waitForSelector('#shelfRail [data-book-index]', { timeout: 20000 });
  await page.waitForTimeout(900); // 책장 그리기·글꼴 적용 뒤에 잰다
  return { ctx, page, frame };
}

test('#2233 서재에는 책 열기 선택 칸이 없고 설정 창에만 있다', { skip: skip || undefined, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      assert.equal(await frame.locator('#shelf-open-choice').count(), 0, '서재에 책 열기 선택 칸이 없다');
      assert.equal(await frame.locator('[data-shelf-open-mode]').count(), 0, '서재에 미리보기·바로 펼치기 단추가 없다');
      // 설정 창의 같은 설정('서재에서 책 열 때')은 그대로 있다.
      await page.evaluate(() => document.getElementById('account-settings').showModal());
      await page.locator('#settings-tab-screen').click();
      await page.evaluate(() => { document.getElementById('account-settings-screen-more').open = true; });
      const row = page.locator('.settings-row', { has: page.locator('#settings-shelf-open-label') });
      assert.equal(await row.count(), 1, '설정 창에 서재에서 책 열 때 칸이 있다');
      assert.equal(await row.locator('[data-shelf-open-mode="preview"]').count(), 1, '설정 창에 미리보기가 있다');
      assert.equal(await row.locator('[data-shelf-open-mode="direct"]').count(), 1, '설정 창에 바로 펼치기가 있다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

test('#2236 책 아래 공유·⋯ 한 쌍은 두 폭에서 책 가운데에 고정이고, 올려도 자리가 그대로다', { skip: skip || undefined, timeout: 180000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { ctx, page, frame } = await openShelf(browser, base, { width, height, theme: 'night' });
      try {
        const geo = await frame.evaluate(() => {
          const card = document.querySelector('.book-card.is-center') || document.querySelector('.book-card');
          const pair = card.querySelector('.book-actions');
          const share = card.querySelector('.book-share-direct'), manage = card.querySelector('.book-manage');
          const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: r.left + r.width / 2, w: r.width, h: r.height }; };
          return { card: box(card), pair: box(pair), share: box(share), manage: box(manage), pairs: document.querySelectorAll('.book-actions').length };
        });
        assert.equal(geo.pairs, 3, `${width}: 책마다 한 쌍이 있다`);
        assert.ok(Math.abs(geo.pair.cx - geo.card.cx) <= 1, `${width}: 쌍의 가운데 x(${geo.pair.cx.toFixed(1)})가 책 가운데 x(${geo.card.cx.toFixed(1)})와 같다`);
        assert.equal(geo.share.l < geo.manage.l, true, `${width}: 공유가 왼쪽, ⋯가 오른쪽이다`);
        assert.ok(geo.share.h >= 44 && geo.manage.h >= 44 && geo.manage.w >= 44, `${width}: 누름 영역 44px 이상`);
        // 올리기 전·후 공유 단추가 책 안에서 같은 자리다(⋯ 가 흐려질 뿐 밀리지 않는다).
        // 책을 올리는 연출이 쌍 전체를 함께 옮기므로 책 상대 자리로 잰다.
        const rel = b => ({ dl: b.share.l - b.card.l, dt: b.share.t - b.card.t, dr: b.share.r - b.card.r, db: b.share.b - b.card.b, dw: b.share.w, dh: b.share.h });
        await frame.locator('.book-card.is-center .book-manage').hover();
        await page.waitForTimeout(350);
        const afterGeo = await frame.evaluate(() => {
          const card = document.querySelector('.book-card.is-center') || document.querySelector('.book-card');
          const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          return { card: box(card), share: box(card.querySelector('.book-share-direct')) };
        });
        const beforeRel = rel(geo), afterRel = rel(afterGeo);
        for (const k of Object.keys(beforeRel)) assert.ok(Math.abs(beforeRel[k] - afterRel[k]) <= 0.5, `${width}: 올린 뒤에도 공유 단추의 책 상대 ${k}가 그대로다(${beforeRel[k]} → ${afterRel[k]})`);
        // 대표 판정: 두 단추는 평소에도 분명히 보인다 — 불투명 1, 글자·바탕 대비 3:1 이상.
        const vis = await frame.evaluate(() => {
          const parse = (v) => v.startsWith('color(srgb') ? v.match(/[\d.]+/g).map(Number).slice(0, 3).map(n => Math.round(n * 255)) : v.match(/\d+/g).slice(0, 3).map(Number);
          const lum = (rgb) => { const a = rgb.map(n => { n /= 255; return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
          const ratio = (f, b) => { const l1 = lum(parse(f)), l2 = lum(parse(b)); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
          return [...document.querySelectorAll('.book-actions')].map(pair => {
            const manage = pair.querySelector('.book-manage'), share = pair.querySelector('.book-share-direct');
            const ms = getComputedStyle(manage), ss = getComputedStyle(share);
            return { op: ms.opacity, c: Math.round(ratio(ms.color, ms.backgroundColor) * 100) / 100, s: Math.round(ratio(ss.color, ss.backgroundColor) * 100) / 100 };
          });
        });
        for (const v of vis) {
          assert.equal(v.op, '1', `${width}: ⋯ 는 평소에도 불투명 1로 보인다(${v.op})`);
          assert.ok(v.c >= 3, `${width}: ⋯ 글자·바탕 대비 ${v.c}:1 (3:1 이상)`);
          assert.ok(v.s >= 3, `${width}: 공유 글자·바탕 대비 ${v.s}:1 (3:1 이상)`);
        }
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2236 ⋯ 메뉴는 세 항목(공유 없음)이고 서재 판 안에서 열리며 Esc로 닫힌다', { skip: skip || undefined, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { ctx, page, frame } = await openShelf(browser, base, { width, height, theme: 'garden' });
      try {
        await frame.locator('.book-card.is-center .book-manage').click();
        await frame.locator('#bookManageMenu').waitFor({ state: 'visible' });
        const menu = await frame.evaluate(() => {
          const m = document.getElementById('bookManageMenu');
          const items = [...m.querySelectorAll('[role="menuitem"]')].map(b => b.textContent.trim());
          const r = m.getBoundingClientRect();
          const panel = document.getElementById('shelfScreen').getBoundingClientRect();
          const recent = document.getElementById('shelfRecent');
          const rr = recent && !recent.hidden ? recent.getBoundingClientRect() : null;
          const ok = (v) => Number.isFinite(v) ? v : 0;
          const overlap = (a, b) => { if (!b || b.height <= 0) return 0; return ok(Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))); };
          return { items, r, panel, recentOverlap: overlap(r, rr) };
        });
        assert.deepEqual(menu.items, ['이름·표지 바꾸기', '꼬리표 정리', '순간 정리(5)'], `${width}: 메뉴 항목은 정확히 셋이다`);
        assert.ok(!menu.items.some(t => t.includes('공유')), `${width}: 메뉴에 공유가 없다`);
        assert.ok(menu.r.left >= menu.panel.left - 0.5 && menu.r.right <= menu.panel.right + 0.5 && menu.r.top >= menu.panel.top - 0.5 && menu.r.bottom <= menu.panel.bottom + 0.5, `${width}: 메뉴가 서재 판 안에 있다 (${JSON.stringify(menu.r)} vs ${JSON.stringify(menu.panel)})`);
        assert.equal(menu.recentOverlap, 0, `${width}: 메뉴가 최근 순간 칸을 덮지 않는다`);
        await frame.locator('#bookManageMenu').press('Escape');
        assert.equal(await frame.locator('#bookManageMenu').count(), 0, `${width}: Esc로 닫힌다`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2236 공유 중인 트리의 책은 공유 단추가 공유 중으로 보인다', { skip: skip || undefined, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night', stats: { totals: {} } });
    try {
      const labels = await frame.evaluate(() => [...document.querySelectorAll('.book-share-direct')].map(b => b.textContent.trim()));
      assert.deepEqual(labels, ['공유 중', '공유', '공유'], '첫 트리만 공유 중으로 보인다');
      assert.equal(await frame.locator('.book-share-direct.is-sharing').count(), 1, '공유 중 표시가 붙는다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});
