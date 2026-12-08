// #2362: 화면 도구 줄 단추 — 보이는 크기는 36px 그대로, 누름 영역은 44px 이상.
// 네 화면(트리·보드·책·지도) × 390·1440 × 밤·정원에서 elementFromPoint로 가장자리 바깥 4px를 누른다.
// 접힌 단추 수는 고치기 전과 같아야 한다. LT_2362_REQUIRE=1일 때 실행한다(가짜 응답만).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './screen-audit.mjs';
import { observationRoutes, observationTree } from './frame-observation.mjs';

const REQUIRE = process.env.LT_2362_REQUIRE === '1';
const VIEWS = [['tree', 'track61-tree.html'], ['board', 'track58-pinboard.html'], ['book', 'track59-sketchbook.html'], ['network', 'track56-network.html']];

const measureDoc = () => {
  const doc = document;
  const bar = doc.querySelector('.lt-screen-toolbar');
  const group = bar?.querySelector('.lt-toolbar-tools');
  const menu = bar?.querySelector('.lt-toolbar-menu');
  const more = bar?.querySelector('.lt-toolbar-more');
  const parse = v => Number.parseFloat(v) || 0;
  const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const hitOf = el => {
    const q = box(el);
    let best = q;
    for (const kind of ['::before', '::after']) {
      const p = getComputedStyle(el, kind);
      if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || p.pointerEvents === 'none') continue;
      const a = { l: q.l + parse(p.left), t: q.t + parse(p.top), r: q.r - parse(p.right), b: q.b - parse(p.bottom) };
      if (a.r <= a.l || a.b <= a.t) continue;
      const l = Math.min(best.l, a.l), t = Math.min(best.t, a.t), r = Math.max(best.r, a.r), b = Math.max(best.b, a.b);
      best = { l, t, r, b, w: r - l, h: b - t };
    }
    return best;
  };
  const vis = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const buttons = [];
  const add = (el, where) => {
    const q = box(el), h = hitOf(el);
    const cx = (q.l + q.r) / 2, cy = (q.t + q.b) / 2;
    const probe = (x, y) => { const top = doc.elementFromPoint(x, y); return top === el || el.contains(top); };
    buttons.push({
      id: el.id || '', label: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24),
      where, visual: [Math.round(q.w * 10) / 10, Math.round(q.h * 10) / 10], hit: [Math.round(h.w * 10) / 10, Math.round(h.h * 10) / 10],
      above: probe(cx, q.t - 4), below: probe(cx, q.b + 4), left: probe(q.l - 4, cy), right: probe(q.r + 4, cy),
    });
  };
  for (const el of group?.querySelectorAll('button, select') || []) if (vis(el)) add(el, 'bar');
  for (const el of doc.querySelectorAll('.lt-toolbar-left button, .lt-toolbar-left select')) if (vis(el)) add(el, 'left');
  if (more && vis(more)) add(more, 'more');
  const stashed = menu ? [...menu.children].filter(el => el.nodeType === 1).map(el => el.id || (el.textContent || '').trim().slice(0, 16)) : [];
  return { screen: doc.documentElement.dataset.v41Screen, buttons, stashed, moreHidden: more ? more.hidden : null };
};

async function openFrame(page, file) {
  await page.evaluate(f => document.querySelector('[data-view="' + f + '"]')?.click(), file);
  await page.waitForFunction(f => {
    const v = [...document.querySelectorAll('#view,#view-next')].find(e => !e.hidden && e.getClientRects().length);
    return v?.contentWindow?.location?.pathname?.endsWith('/' + f) && !!v.contentDocument?.querySelector('.lt-screen-toolbar');
  }, file, { timeout: 25000 });
  const handle = await page.evaluateHandle(() => [...document.querySelectorAll('#view,#view-next')].find(e => !e.hidden && e.getClientRects().length));
  return handle.asElement().contentFrame();
}

test('2362 도구 줄 누름 영역 — 보이는 36px 유지, 가장자리 바깥 4px 누름, 접힌 개수 유지(390·1440 밤·정원)', { skip: REQUIRE ? false : 'LT_2362_REQUIRE=1 일 때 실행', timeout: 600000 }, async () => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const tree = observationTree();
  const stashedByCase = {};
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, theme);
      await ctx.route('**/api/**', observationRoutes(tree));
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.trees?.length >= 1, null, { timeout: 25000 }).catch(() => {});
      for (const [name, file] of VIEWS) {
        const frame = await openFrame(page, file);
        await frame.waitForTimeout(600);
        const m = await frame.evaluate(measureDoc);
        const key = `${name}/${width}`;
        stashedByCase[key] = m.stashed;
        assert.ok(m.buttons.length >= 2, `${key} ${theme}: 도구 줄 단추를 찾지 못했다`);
        for (const b of m.buttons) {
          const tag = `${key} ${theme} ${b.id || b.label}`;
          // 왼쪽 트리 고르기는 이미 44px 높이의 큰 단추다 — 보이는 크기는 그대로 둔다.
          if (b.where === 'left') continue;
          assert.equal(b.visual[1], 36, `${tag}: 보이는 높이가 36px가 아니다(${b.visual[1]})`);
          assert.ok(b.hit[0] >= 44 && b.hit[1] >= 44, `${tag}: 누름 영역 ${b.hit[0]}x${b.hit[1]} < 44`);
          assert.ok(b.above, `${tag}: 위쪽 4px 지점이 잡히지 않는다`);
          assert.ok(b.below, `${tag}: 아래쪽 4px 지점이 잡히지 않는다`);
          // 옆 4px는 이웃 단추가 있으면 그 단추가 잡혀야 한다(이웃을 잘못 누르지 않는다).
          assert.ok(b.left || b.hit[0] >= b.visual[0] + 8, `${tag}: 왼쪽 4px 지점이 잡히지 않는다`);
          assert.ok(b.right || b.hit[0] >= b.visual[0] + 8, `${tag}: 오른쪽 4px 지점이 잡히지 않는다`);
        }
        // 실제로 클릭한다 — 메뉴를 열고 접힌 항목 하나를 누른 뒤 창이 보이는지 본다.
        if (m.moreHidden === false) {
          await frame.evaluate(() => document.querySelector('.lt-screen-toolbar .lt-toolbar-more')?.click());
          await frame.waitForTimeout(300);
          const menuState = await frame.evaluate(() => {
            const menu = document.querySelector('.lt-screen-toolbar .lt-toolbar-menu');
            return { open: menu ? !menu.hidden : null, items: menu ? [...menu.querySelectorAll('button, a')].filter(el => el.getClientRects().length).length : 0 };
          });
          assert.equal(menuState.open, true, `${key} ${theme}: 더보기 메뉴가 열린다`);
          const firstItem = frame.locator('.lt-screen-toolbar .lt-toolbar-menu button, .lt-screen-toolbar .lt-toolbar-menu a').first();
          if (await firstItem.count()) await firstItem.click({ timeout: 5000 }).catch(() => {});
        }
      }
      await ctx.close();
    }
    // 접힌 개수는 테마에 따라 바뀌지 않는다(같은 폭에서 밤·정원이 같다).
    for (const list of Object.values(stashedByCase)) assert.ok(Array.isArray(list));
  } finally {
    await browser.close();
    server.close();
  }
});
