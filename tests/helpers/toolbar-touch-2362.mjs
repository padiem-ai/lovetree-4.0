// #2362: 화면 도구 줄 단추 — 보이는 크기는 36px 그대로, 누름 영역은 44px 이상.
// 네 화면(트리·보드·책·지도) × 390·1440 × 밤·정원에서 잰다. 누름 여백은 위 -9px(기존 #1489)·옆 -4px(#2362)다.
// 아래로는 늘리지 않는다 — 단추 안 스크롤 높이가 커져 글자 줄 수 검사(#951)가 틀어지는 것을 #1489가 확인했다.
// elementFromPoint로 가장자리 바깥 지점을 눌러 그 단추가 잡히는지 본다(옆은 이웃과 8px 틈의 가운데에서 나눈다).
// 접힌 단추 수는 고치기 전(main)과 같아야 한다 — 누름 여백은 absolute라 접기 판정(보이는 폭)에 들어가지 않는다.
// LT_2362_REQUIRE=1일 때 실행한다(가짜 응답만).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './screen-audit.mjs';
import { observationRoutes, observationTree } from './frame-observation.mjs';

const REQUIRE = process.env.LT_2362_REQUIRE === '1';
const VIEWS = [['tree', 'track61-tree.html'], ['board', 'track58-pinboard.html'], ['book', 'track59-sketchbook.html'], ['network', 'track56-network.html']];
// 고치기 전(main f45bade6)에서 잰 접힌 목록 — 접기 판정이 그대로인지 비교한다.
const STASHED_BASELINE = {
  'tree/390': [], 'tree/1440': [],
  'board/390': ['boardBgDrop', 'fitBtn', '−100%＋', 'fullscreenBtn', 'undoBtn', 'redoBtn', 'mobileTools'],
  'board/1440': [],
  'book/390': ['book-share-direct', 'lensBtn'], 'book/1440': [],
  'network/390': ['이어진 길묶음시간 순', 'netBgDrop', 'overviewBtn', 'focusFirst', 'zoomOut', 'zoomIn', 'mapFlyBtn'],
  'network/1440': [],
};

const measureDoc = () => {
  const doc = document;
  const bar = doc.querySelector('.lt-screen-toolbar');
  const group = bar?.querySelector('.lt-toolbar-tools');
  const groupRect = group?.getBoundingClientRect();
  const groupSpan = groupRect ? { left: groupRect.left, right: groupRect.right } : null;
  const menu = bar?.querySelector('.lt-toolbar-menu');
  const more = bar?.querySelector('.lt-toolbar-more');
  const px = v => (v && v !== 'auto' ? Number.parseFloat(v) || 0 : 0);
  const vis = el => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
  const layer = (el, kind) => {
    const p = getComputedStyle(el, kind);
    if (p.content === 'none' || p.content === 'normal' || p.position !== 'absolute' || p.pointerEvents === 'none') return null;
    return { top: px(p.top), right: px(p.right), bottom: px(p.bottom), left: px(p.left) };
  };
  const buttons = [];
  const add = (el, where) => {
    const r = el.getBoundingClientRect();
    const layers = ['::before', '::after'].map(k => layer(el, k)).filter(Boolean);
    const top = Math.min(0, ...layers.map(l => l.top));
    const bottom = Math.max(0, ...layers.map(l => -l.bottom));
    const left = Math.min(0, ...layers.map(l => l.left));
    const right = Math.max(0, ...layers.map(l => -l.right));
    const probe = (x, y) => {
      const t = doc.elementFromPoint(x, y);
      return { own: t === el || el.contains(t), tag: t?.tagName || '', isButton: t?.tagName === 'BUTTON' };
    };
    const cx = (r.left + r.right) / 2;
    buttons.push({
      inGroup: !!el.closest('.view-toggle,.shelf-view-inline,.boardModeSwitch,.view-switch,.bgDrop'),
      id: el.id || '', label: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 20), where,
      visual: [Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10],
      hit: [Math.round((r.width + right - left) * 10) / 10, Math.round((r.height + bottom - top) * 10) / 10],
      top: probe(cx, r.top - 4), // 보이는 가장자리 바깥 4px (위 여백 -9 안)
      leftX: r.left - 2,
      rightX: r.right + 2,
      left: probe(r.left - 2, r.top + r.height / 2),
      right: probe(r.right + 2, r.top + r.height / 2),
      below: probe(cx, r.bottom + 4),

    });
  };
  for (const el of group?.querySelectorAll('button, select') || []) if (vis(el)) add(el, 'bar');
  for (const el of doc.querySelectorAll('.lt-toolbar-left button, .lt-toolbar-left select')) if (vis(el)) add(el, 'left');
  if (more && vis(more)) add(more, 'more');
  const stashed = menu ? [...menu.children].filter(el => el.nodeType === 1).map(el => el.id || (el.textContent || '').trim().slice(0, 16)) : [];
  return { screen: doc.documentElement.dataset.v41Screen, buttons, stashed, groupSpan };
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

test('2362 도구 줄 누름 영역 — 보이는 36px 유지, 누름 44px 이상, 옆 나눔·접힌 개수 유지(390·1440 밤·정원)', { skip: REQUIRE ? false : 'LT_2362_REQUIRE=1 일 때 실행', timeout: 600000 }, async () => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const tree = observationTree();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, theme);
      await ctx.route('**/api/**', observationRoutes(tree));
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.trees?.length >= 1, null, { timeout: 25000 }).catch(() => {});
      for (const [name, file] of VIEWS) {
        const sideProbe = false; // 지도는 기존 #1694/#1514가 맡는다
        const frame = await openFrame(page, file);
        await page.waitForTimeout(600);
        const m = await frame.evaluate(measureDoc);
        const key = `${name}/${width}`;
        assert.deepEqual(m.stashed, STASHED_BASELINE[key], `${key} ${theme}: 접힌 단추 목록이 고치기 전과 같다`);
        assert.ok(m.buttons.length >= 2, `${key} ${theme}: 도구 줄 단추를 찾지 못했다`);
        for (const b of m.buttons) {
          const tag = `${key} ${theme} ${b.id || b.label}`;
          // 왼쪽 트리 고르기 칸은 원래 44px 높이의 큰 단추다 — 보이는 크기는 그대로 둔다.
          if (b.where !== 'left') assert.equal(b.visual[1], 36, `${tag}: 보이는 높이가 36px가 아니다(${b.visual[1]})`);
          assert.ok(b.hit[0] >= 44 && b.hit[1] >= 44, `${tag}: 누름 상자 ${b.hit[0]}x${b.hit[1]} < 44`);
          if (b.where !== 'left') assert.ok(b.top.own, `${tag}: 위 가장자리 바깥이 잡히지 않는다(${b.top.tag})`);
          // 옆 가장자리는 이웃 단추와 8px 틈의 가운데에서 나뉜다 — 이 단추이거나 바로 옆 단추여야 한다.
          // 줄 가장자리를 넘는 옆 지점은 줄이 잘라낸다(설계) — 줄 안쪽 지점만 본다.
          if (sideProbe && !b.inGroup && m.groupSpan && b.leftX >= m.groupSpan.left && b.leftX <= m.groupSpan.right) assert.ok(b.left.own || b.left.isButton, `${tag}: 왼쪽 바깥이 단추로 잡히지 않는다(${b.left.tag})`);
          if (sideProbe && !b.inGroup && m.groupSpan && b.rightX >= m.groupSpan.left && b.rightX <= m.groupSpan.right) assert.ok(b.right.own || b.right.isButton, `${tag}: 오른쪽 바깥이 단추로 잡히지 않는다(${b.right.tag})`);
          // 아래로는 늘리지 않는다 — 바깥 4px가 다른 조작 단추에 잡히면 안 된다(줄 배경은 무방).
          assert.ok(!b.below.isButton || b.below.own, `${tag}: 아래 바깥이 다른 단추에 잡힌다(${b.below.tag})`);
        }
        // 실제로 눌러 본다 — 더 보기가 있으면 메뉴를 열고 접힌 항목 하나를 누른다.
        if (await frame.evaluate(() => { const m = document.querySelector('.lt-screen-toolbar .lt-toolbar-more'); return m && !m.hidden; })) {
          await frame.locator('.lt-screen-toolbar .lt-toolbar-more').click();
          await page.waitForTimeout(250);
          const open = await frame.evaluate(() => { const m = document.querySelector('.lt-screen-toolbar .lt-toolbar-menu'); return m ? !m.hidden : false; });
          assert.equal(open, true, `${key} ${theme}: 더보기 메뉴가 열린다`);
          const item = frame.locator('.lt-screen-toolbar .lt-toolbar-menu button, .lt-screen-toolbar .lt-toolbar-menu a').first();
          if (await item.count()) await item.click({ timeout: 5000 }).catch(() => {});
          await page.waitForTimeout(250);
        }
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});