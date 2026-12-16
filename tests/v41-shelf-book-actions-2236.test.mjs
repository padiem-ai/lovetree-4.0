// #2233 · #2236: 서재의 '책 열기 선택'은 설정 창에만 있고, 책 아래 단추는 '공유·⋯' 한 쌍으로 같은 자리에 있다.
// ⋯ 메뉴는 이름·표지 바꾸기 / 꼬리표 정리 / 순간 정리(N) 셋뿐(공유 없음)이고, 서재 판 안에서 열린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_SHELF_2236_REQUIRE === '1';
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

async function openShelf(browser, base, { width, height, theme = 'night', stats = null, newsCounts = null, publicTreeIds = null, shelfView = null }) {
  const { ctx, page } = await openShellState(browser, base, {
    kind: 'member', screen: 'shelf', width, height, theme,
    tree: trees[0], extraTrees: trees.slice(1), prefs: { displayName: '시험 계정', boardTheme: theme === 'garden' ? 'paper' : 'night', ...(shelfView ? { shelfView } : {}) }, stats, newsCounts, publicTreeIds
  });
  const frame = page.frames().find(f => /track32-bookshelf/.test(f.url()));
  assert.ok(frame, '서재 프레임이 열린다');
  await frame.waitForSelector('#shelfRail [data-book-index]', { timeout: 20000 });
  await page.waitForTimeout(900); // 책장 그리기·글꼴 적용 뒤에 잰다
  return { ctx, page, frame };
}

test('#2233 서재에는 책 열기 선택 칸이 없고 설정 창에만 있다', { timeout: 120000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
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

test('#2236 책 아래 공유·⋯ 한 쌍은 두 보기(회전·선반)·두 폭에서 실제로 그려진다', { timeout: 240000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const checkView = async (page, frame, width, view) => {
    // 보기 전환은 사용자와 같은 길(도구 줄 단추)로 한다.
    await frame.locator(`[data-shelf-view="${view}"]`).first().click();
    await frame.waitForFunction((v) => document.querySelector('.shelf-viewport')?.dataset.shelfView === v, view, { timeout: 10000 });
    await page.waitForTimeout(700);
    const geo = await frame.evaluate(() => {
      const viewport = document.querySelector('.shelf-viewport');
      const vp = viewport.getBoundingClientRect();
      const cards = [...document.querySelectorAll('.book-card')];
      const out = [];
      for (const card of cards) {
        const pair = card.querySelector('.book-actions');
        if (!pair) continue;
        const cs = getComputedStyle(pair);
        if (cs.display === 'none' || cs.visibility === 'hidden') { out.push({ shown: false, center: card.classList.contains('is-center') }); continue; }
        const r = pair.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hit = document.elementFromPoint(cx, cy);
        const inPair = !!hit && pair.contains(hit);
        const cover = card.querySelector('.book-cover'), meta = card.querySelector('.book-card-meta');
        const overlap = (o) => { if (!o) return 0; const b = o.getBoundingClientRect(); return Math.max(0, Math.min(r.right, b.right) - Math.max(r.left, b.left)) * Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top)); };
        const cr = card.getBoundingClientRect();
        out.push({
          shown: true, center: card.classList.contains('is-center'),
          cx: Math.round(cx * 10) / 10, cardCx: Math.round((cr.left + cr.width / 2) * 10) / 10,
          visible: inPair, withinViewport: r.top >= vp.top - 0.5 && r.bottom <= vp.bottom + 0.5,
          overMeta: overlap(meta), overCover: overlap(cover),
          h: Math.round(r.height), w: Math.round(r.width)
        });
      }
      // 빈 자리 칸(점선 상자)은 어떤 책·반사와도 겹치지 않는다.
      const slot = document.querySelector('.shelf-empty-slot');
      let slotOverlap = null;
      if (slot) {
        const sr = slot.getBoundingClientRect();
        slotOverlap = 0;
        for (const card of cards) for (const part of [card.querySelector('.book-cover'), card.querySelector('.book-reflect')]) {
          if (!part) continue;
          const b = part.getBoundingClientRect();
          slotOverlap += Math.max(0, Math.min(sr.right, b.right) - Math.max(sr.left, b.left)) * Math.max(0, Math.min(sr.bottom, b.bottom) - Math.max(sr.top, b.top));
        }
      }
      return { view: viewport.dataset.shelfView, out, slotOverlap };
    });
    assert.equal(geo.view, view, `${width}: 보기가 ${view}다`);
    const shown = geo.out.filter(o => o.shown);
    if (view === 'carousel') {
      assert.equal(shown.length, 1, `${width}: 회전 보기에서는 가운데 책 하나에만 쌍이 보인다(${JSON.stringify(geo.out)})`);
      assert.equal(shown[0].center, true, `${width}: 보이는 쌍은 고른 책(가운데 책)이다`);
    } else {
      assert.equal(shown.length, 3, `${width}: 선반 보기에서는 책마다 쌍이 보인다(${JSON.stringify(geo.out)})`);
    }
    for (const o of shown) {
      assert.equal(o.visible, true, `${width}: 쌍이 실제로 그려진다(화면 맞대기가 단추를 가리킨다) ${JSON.stringify(o)}`);
      assert.equal(o.withinViewport, true, `${width}: 쌍이 책장 영역 안에 그려진다 ${JSON.stringify(o)}`);
      assert.ok(Math.abs(o.cx - o.cardCx) <= 1, `${width}: 쌍의 가운데 x(${o.cx})가 책 가운데 x(${o.cardCx})와 같다`);
      assert.ok(o.h >= 44 && o.w >= 44, `${width}: 누름 영역 44px 이상 (${o.w}×${o.h})`);
      assert.equal(o.overMeta, 0, `${width}: 쌍이 제목·날짜 줄을 덮지 않는다`);
      assert.equal(o.overCover, 0, `${width}: 쌍이 표지를 덮지 않는다`);
    }
    if (geo.slotOverlap !== null) assert.equal(geo.slotOverlap, 0, `${width}: 빈 자리 칸이 책·반사와 겹치지 않는다(${geo.slotOverlap})`);
  };
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { ctx, page, frame } = await openShelf(browser, base, { width, height, theme: 'night' });
      try {
        await checkView(page, frame, width, 'carousel');
        // 올려도 공유 단추가 책 안에서 같은 자리다(회전 보기 기준).
        const before = await frame.evaluate(() => {
          const card = document.querySelector('.book-card.is-center');
          const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          return { card: box(card), share: box(card.querySelector('.book-actions')) };
        });
        await frame.locator('.book-card.is-center .book-manage').hover();
        await page.waitForTimeout(350);
        const after = await frame.evaluate(() => {
          const card = document.querySelector('.book-card.is-center');
          const box = el => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          return { card: box(card), share: box(card.querySelector('.book-actions')) };
        });
        const rel = b => ({ dl: b.share.l - b.card.l, dt: b.share.t - b.card.t, dr: b.share.r - b.card.r, db: b.share.b - b.card.b, dw: b.share.w, dh: b.share.h });
        const beforeRel = rel(before), afterRel = rel(after);
        for (const k of Object.keys(beforeRel)) assert.ok(Math.abs(beforeRel[k] - afterRel[k]) <= 0.5, `${width}: 올린 뒤에도 책 아래 쌍의 책 상대 ${k}가 그대로다(${beforeRel[k]} → ${afterRel[k]})`);
        await checkView(page, frame, width, 'shelf');
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2711 ⋯ 메뉴 맨 위에 공유하기가 있고 서재 판 안에서 열리며 Esc로 닫힌다', { timeout: 120000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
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
        assert.deepEqual(menu.items, ['공유하기', '이름·표지 바꾸기', '태그 정리', '순간 정리(5)'], `${width}: 메뉴 맨 위에 공유하기가 있다`);
        assert.equal(menu.items[0], '공유하기', `${width}: 공유 항목 이름은 늘 공유하기다`);
        assert.ok(menu.r.left >= menu.panel.left - 0.5 && menu.r.right <= menu.panel.right + 0.5 && menu.r.top >= menu.panel.top - 0.5 && menu.r.bottom <= menu.panel.bottom + 0.5, `${width}: 메뉴가 서재 판 안에 있다 (${JSON.stringify(menu.r)} vs ${JSON.stringify(menu.panel)})`);
        assert.equal(menu.recentOverlap, 0, `${width}: 메뉴가 최근 순간 칸을 덮지 않는다`);
        await frame.locator('#bookManageMenu').press('Escape');
        assert.equal(await frame.locator('#bookManageMenu').count(), 0, `${width}: Esc로 닫힌다`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2711 공개 트리 제목 옆에만 지구 아이콘이 있고 책 아래 공유 단추는 없다', { timeout: 120000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night', stats: { totals: {} } });
    try {
      await frame.locator('.book-card [role="img"][aria-label="공개 트리"]').first().waitFor({ timeout: 10000 });
      assert.equal(await frame.locator('.book-share-direct').count(), 0, '책 아래 공유 단추는 없다');
      const globes = await frame.evaluate(() => [...document.querySelectorAll('.book-card')].map(card => {
        const g = card.querySelector('[role="img"][aria-label="공개 트리"]');
        return g ? { text: g.textContent.trim(), inTitle: !!g.closest('.book-card-meta-title, .cover-title, .book-title-open') || !!card.querySelector('.book-card-meta-title')?.contains(g) } : null;
      }));
      assert.equal(globes.filter(Boolean).length, 1, '공개 트리 하나에만 지구 아이콘이 있다');
      assert.equal(globes[0].text, '', '지구 아이콘에는 글자가 없다');
      assert.equal(globes[0].inTitle, true, '지구 아이콘이 제목 줄 안에 있다');
      assert.equal(globes[1], null, '비공개 트리에는 지구 아이콘이 없다');
      assert.equal(globes[2], null, '비공개 트리에는 지구 아이콘이 없다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

// #2266 결정 A(2711에서 공유 단추 자리만 새 반응 자리로): 회전 보기 가운데 책의 누름 영역은 표지(단추 하나)·새 반응 자리·⋯·글자 줄(따로 단추)이고, 순서는 표지 → 새 반응 자리 → ⋯ → 글자 줄이며, 서로 겹치지 않는다.
test('#2266 결정 A: 회전 보기 가운데 책의 누름 영역은 표지·새 반응 자리·⋯·글자 줄이고 서로 겹치지 않는다', { timeout: 240000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844], [360, 800]]) {
      const { ctx, page, frame } = await openShelf(browser, base, { width, height, theme: 'night' });
      try {
        await frame.locator('[data-shelf-view="carousel"]').first().click();
        await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'carousel', null, { timeout: 10000 });
        await page.waitForTimeout(700);
        const g = await frame.evaluate(() => {
          const card = document.querySelector('.book-card.is-center.is-try-cover');
          if (!card) return { missing: true };
          const rect = (el) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          const cover = card.querySelector('.book-cover');
          const open = card.querySelector('.book-cover-open');
          const share = card.querySelector('.book-new-reactions');
          const manage = card.querySelector('.book-manage');
          const title = card.querySelector('.book-title-open');
          if (!open || !share || !manage || !title) return { missing: true, parts: [!!open, !!share, !!manage, !!title] };
          const follows = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          const orderOk = follows(open, share) && follows(share, manage) && follows(manage, title);
          const keys = ['book-cover-open', 'book-manage', 'book-title-open'];
          const controls = [...card.querySelectorAll('button')].map(b => keys.find(k => b.classList.contains(k))).filter(Boolean);
          const parts = { open, share, manage, title };
          const overlaps = [];
          const names = Object.keys(parts);
          for (let i = 0; i < names.length; i += 1) for (let j = i + 1; j < names.length; j += 1) {
            const a = rect(parts[names[i]]), b = rect(parts[names[j]]);
            const area = Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
            if (area > 4) overlaps.push(`${names[i]}×${names[j]}=${Math.round(area)}`);
          }
          const o = rect(open);
          return {
            orderOk, controls, overlaps,
            coverMatch: open.contains(cover) && Math.abs(cover.offsetWidth - open.offsetWidth) <= 1 && Math.abs(cover.offsetHeight - open.offsetHeight) <= 1,
            titleOutsideCover: !open.contains(title) && !title.contains(open),
            titleText: title.textContent.trim().length > 0,
            sizes: { cover: [o.w, o.h], share: [rect(share).w, rect(share).h], manage: [rect(manage).w, rect(manage).h], title: [rect(title).w, rect(title).h] }
          };
        });
        assert.ok(!g.missing, `${width}: 가운데 책에 표지·새 반응 자리·⋯·글자 줄이 모두 있다 ${JSON.stringify(g.parts ?? {})}`);
        assert.deepEqual(g.controls, ['book-cover-open', 'book-manage', 'book-title-open'], `${width}: 누름 순서는 표지 → ⋯ → 글자 줄이다(새 반응 자리는 빈 자리)`);
        assert.equal(g.orderOk, true, `${width}: 문서 순서가 표지 → 새 반응 자리 → ⋯ → 글자 줄이다`);
        assert.equal(g.coverMatch, true, `${width}: 표지 누름 영역이 보이는 표지와 같다`);
        assert.equal(g.titleOutsideCover, true, `${width}: 글자 줄 단추는 표지 단추 밖에 따로 있다`);
        assert.equal(g.titleText, true, `${width}: 글자 줄 단추에 제목이 있다`);
        for (const [k, [w, h]] of Object.entries(g.sizes)) assert.ok(w >= 44 && h >= 44, `${width}: ${k} 누름 영역 44px 이상 (${w}×${h})`);
        assert.deepEqual(g.overlaps, [], `${width}: 누름 요소끼리 겹치지 않는다 (${g.overlaps.join(', ')})`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

// 서재에 들어와 다시 그릴 때 책 문구가 가운데 겹쳐 날아가지 않고 처음부터 자리에 있다(12-10 운영 확인).
test('서재: 다시 그려도 책 문구가 겹치지 않고 자리가 곧바로 정해진다', { timeout: 240000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // 다시 그리는 순간부터 700ms 동안 프레임 안에서 계속 재어 비행 중 겹침도 잡는다.
      const seen = await frame.evaluate(() => new Promise((done) => {
        const titles = () => [...document.querySelectorAll('#shelfRail .book-card-meta-title')].slice(0, 2).map((el) => {
          const r = el.getBoundingClientRect();
          return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
        });
        const rows = [];
        const t0 = performance.now();
        const lap = () => {
          const pair = titles();
          let overlap = false;
          if (pair.length === 2) {
            const [a, b] = pair;
            overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
          }
          rows.push({ ms: Math.round(performance.now() - t0), overlap, first: pair[0] || null });
          if (performance.now() - t0 < 700) requestAnimationFrame(lap);
          else done(rows);
        };
        document.querySelector('#searchInput')?.dispatchEvent(new Event('input', { bubbles: true }));
        requestAnimationFrame(lap);
      }));
      assert.ok(seen.length >= 5, '비행 구간을 여러 번 쟀다: ' + seen.length);
      assert.equal(seen.some((row) => row.overlap), false, '다시 그린 뒤 700ms 동안 문구가 겹치지 않는다: ' + JSON.stringify(seen.filter((row) => row.overlap).slice(0, 3)));
      const first = seen[0].first;
      const last = seen[seen.length - 1].first;
      assert.ok(first && last, '책 제목 자리가 보인다');
      assert.deepEqual(
        { x: last.x, y: last.y },
        { x: first.x, y: first.y },
        '처음 잰 자리와 700ms 뒤 자리가 같다 (첫 ' + JSON.stringify(first) + ' 마지막 ' + JSON.stringify(last) + ')'
      );
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

// 공유 단추를 누르기 직전에 Escape를 누르면, 아직 열리지 않은 공유 판이 뒤늦게 열리지 않는다.
// 스타일을 불러오는 동안의 Escape는 원래 사라져 판만 열렸고, 셸이 그 누름을 기억해 취소한다.
test('#261210 공유 단추를 누르기 직전 Escape면 공유 판이 열리지 않는다', { timeout: 180000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      await frame.locator('[data-shelf-view="carousel"]').first().click();
      await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'carousel', null, { timeout: 10000 });
      await page.waitForTimeout(700);
      const centerIdx = await frame.evaluate(() => {
        const cards = [...document.querySelectorAll('.book-card')];
        return cards.findIndex(c => c.classList.contains('is-center'));
      });
      assert.ok(centerIdx >= 0, '가운데 책이 있다');
      const openShareViaMenu = async () => {
        await frame.locator(`[data-book-index="${centerIdx}"] .book-manage`).first().click({ timeout: 10000 });
        await frame.locator('#bookManageMenu [data-share-tree]').click({ timeout: 10000 });
      };
      // ⋯ 메뉴를 연 뒤 공유하기를 누르기 직전 Escape(화면 문서에서 실제로 눌린 것으로 보낸다).
      await frame.locator(`[data-book-index="${centerIdx}"] .book-manage`).first().click({ timeout: 10000 });
      await frame.locator('#bookManageMenu').waitFor({ state: 'visible', timeout: 10000 });
      await frame.evaluate(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      });
      await frame.locator('#bookManageMenu [data-share-tree]').click({ timeout: 10000 });
      await page.waitForTimeout(1800);
      assert.equal(await page.evaluate(() => document.getElementById('share-panel')?.open === true), false, '직전 Escape가 있으면 공유 판이 열리지 않는다');
      // 기억이 지나간 뒤에는 평소처럼 열린다.
      await page.waitForTimeout(1200);
      await openShareViaMenu();
      await page.waitForFunction(() => document.getElementById('share-panel')?.open === true, null, { timeout: 15000 });
      assert.equal(await page.evaluate(() => document.getElementById('share-panel')?.open === true), true, '시간이 지나면 공유 판이 열린다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

test('#261210 회전 보기에서 옆 책을 누르면 가운데로만 오고 리더는 열리지 않으며 공유 쌍에 닿는다', { timeout: 180000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      await frame.locator('[data-shelf-view="carousel"]').first().click();
      await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'carousel', null, { timeout: 10000 });
      await page.waitForTimeout(700);
      const centerIdx = await frame.evaluate(() => {
        const cards = [...document.querySelectorAll('.book-card')];
        return cards.findIndex(c => c.classList.contains('is-center'));
      });
      const sideIdx = centerIdx === 0 ? 1 : 0;
      assert.ok(centerIdx >= 0 && sideIdx !== centerIdx, '옆 책이 있다');
      // 옆 책 표지를 실제로 누른다(사용자 길).
      await frame.locator(`[data-book-index="${sideIdx}"] .book-cover`).first().click({ timeout: 10000 });
      await page.waitForTimeout(1200);
      const after = await frame.evaluate((idx) => {
        const card = document.querySelector(`[data-book-index="${idx}"]`);
        return {
          centered: !!card?.classList.contains('is-center'),
          readerOpen: !!document.querySelector('.reader-screen.active'),
        };
      }, sideIdx);
      assert.equal(after.centered, true, '옆 책을 누르면 그 책이 가운데가 된다');
      assert.equal(after.readerOpen, false, '한 번 눌러서는 리더가 열리지 않는다(공유 쌍에 닿을 수 있다)');
      // 가운데가 된 책의 ⋯ 단추를 실제로 누를 수 있고, 메뉴 공유하기로 판이 열린다.
      const shareHit = await frame.evaluate((idx) => {
        const btn = document.querySelector(`[data-book-index="${idx}"] .book-manage`);
        if (!btn) return { btn: false };
        const r = btn.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { btn: true, hitOk: !!hit && btn.contains(hit), w: Math.round(r.width), h: Math.round(r.height) };
      }, sideIdx);
      assert.equal(shareHit.hitOk, true, `⋯ 단추 맞대기가 단추를 가리킨다 ${JSON.stringify(shareHit)}`);
      assert.ok(shareHit.h >= 44, `⋯ 단추 누름 높이 44px 이상 (${shareHit.h}px)`);
      // 가운데 책의 ⋯ 메뉴 공유하기로 판이 실제로 열린다.
      await frame.locator(`[data-book-index="${sideIdx}"] .book-manage`).first().click({ timeout: 10000 });
      await frame.locator('#bookManageMenu [data-share-tree]').click({ timeout: 10000 });
      await page.waitForFunction(() => {
        const panel = document.getElementById('share-panel');
        return !!panel && (panel.open === true || panel.style.display !== 'none');
      }, null, { timeout: 15000 });
      await page.locator('#share-panel [data-close="share-panel"]').click({ timeout: 10000 });
      await page.waitForFunction(() => {
        const panel = document.getElementById('share-panel');
        return !!panel && panel.open !== true;
      }, null, { timeout: 10000 });
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

test('#261210 회전 보기에서 가운데 책을 한 번 더 누르면 리더가 열린다', { timeout: 180000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, { width: 1440, height: 900, theme: 'night' });
    try {
      await frame.locator('[data-shelf-view="carousel"]').first().click();
      await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'carousel', null, { timeout: 10000 });
      await page.waitForTimeout(700);
      const centerIdx = await frame.evaluate(() => {
        const cards = [...document.querySelectorAll('.book-card')];
        return cards.findIndex(c => c.classList.contains('is-center'));
      });
      const sideIdx = centerIdx === 0 ? 1 : 0;
      assert.ok(centerIdx >= 0 && sideIdx !== centerIdx, '옆 책이 있다');
      await frame.locator(`[data-book-index="${sideIdx}"] .book-cover`).first().click({ timeout: 10000 });
      await page.waitForTimeout(1200);
      assert.equal(await frame.evaluate((idx) => !!document.querySelector(`[data-book-index="${idx}"]`)?.classList.contains('is-center'), sideIdx), true, '한 번 눌러서는 가운데로만 온다');
      assert.equal(await frame.evaluate(() => !!document.querySelector('.reader-screen.active')), false, '한 번 눌러서는 리더가 열리지 않는다');
      await frame.locator(`[data-book-index="${sideIdx}"] .book-cover`).first().click({ timeout: 10000 });
      await frame.waitForFunction(() => !!document.querySelector('.reader-screen.active'), null, { timeout: 10000 });
      assert.equal(await frame.evaluate(() => !!document.querySelector('.reader-screen.active')), true, '가운데 책을 다시 누르면 리더가 열린다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

test('#2711 새 반응 한 줄: 공개 트리만 ♥99+ 한 줄, 비공개는 빈 자리, 집계는 한 번만 묻는다', { timeout: 240000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      let { ctx, page, frame } = await openShelf(browser, base, {
        width, height, theme, stats: { totals: {} },
        newsCounts: { [trees[0].id]: { heart: 120, comment: 1, favorite: 2 } },
        shelfView: width > 520 ? 'shelf' : null
      });
      try {
        const countsRequests = [];
        page.on('request', request => { if (new URL(request.url()).pathname === '/api/community/my-news/tree-counts') countsRequests.push(request.method()); });
        const countsResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/community/my-news/tree-counts' && response.request().method() === 'POST', { timeout: 15000 });
        await page.reload({ waitUntil: 'load' });
        frame = page.frames().find(f => /track32-bookshelf/.test(f.url()));
        assert.ok(frame, `${width}: 새로고침 뒤 서재 프레임`);
        await frame.waitForSelector('#shelfRail [data-book-index]', { timeout: 20000 });
        await countsResponse;
        if (width > 520) {
          await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'shelf', null, { timeout: 10000 });
        }
        await frame.locator('.book-new-reactions[data-news-tree]').waitFor({ timeout: 15000 });
        const line = await frame.evaluate(() => {
          const btn = document.querySelector('.book-new-reactions[data-news-tree]');
          const r = btn.getBoundingClientRect();
          return { text: btn.textContent.trim(), h: r.height, w: r.width, scrollW: btn.scrollWidth, clientW: btn.clientWidth, tag: btn.tagName };
        });
        assert.equal(line.text, '♥99+ · 💬1 · ＋2', `${width}: 한 줄 요약(99+로 접는다)`);
        assert.equal(line.tag, 'BUTTON', `${width}: 새 반응은 누를 수 있는 단추다`);
        assert.ok(line.h >= 44 && line.h <= 48, `${width}: 누름 높이 44~48 (${line.h})`);
        assert.ok(line.scrollW <= line.clientW + 1, `${width}: 한 줄에서 잘리지 않는다 (${line.scrollW}/${line.clientW})`);
        const rows = await frame.evaluate(() => [...document.querySelectorAll('.book-card')].map(card => {
          const el = card.querySelector('.book-new-reactions');
          return el ? { tag: el.tagName, text: el.textContent.trim(), h: el.getBoundingClientRect().height } : null;
        }));
        assert.equal(rows.length, 3, `${width}: 책 셋 모두 자리가 있다`);
        assert.equal(rows[0].tag, 'BUTTON', `${width}: 공개 트리만 단추`);
        assert.deepEqual([rows[1].tag, rows[1].text], ['SPAN', ''], `${width}: 비공개 트리는 빈 자리`);
        assert.deepEqual([rows[2].tag, rows[2].text], ['SPAN', ''], `${width}: 비공개 트리는 빈 자리`);
        assert.ok(rows[0].h >= 44, `${width}: 가운데 책 자리는 높이가 유지된다 (${rows[0].h})`);
        if (width > 520) assert.ok(rows[1].h >= 44 && rows[2].h >= 44, `${width}: 빈 자리도 높이가 유지된다 (${rows[1].h}/${rows[2].h})`);
        assert.deepEqual(countsRequests, ['POST'], `${width}: 책마다 묻지 않고 집계 한 번만 요청한다`);
        // 새 집계가 도착해도 책 표지와 반응 단추의 초점은 그대로 둔다.
        await ctx.route('**/api/community/my-news/tree-counts', route => route.fulfill({ json: { trees: { [trees[0].id]: { heart: 4, comment: 1, favorite: 0 } } } }));
        await frame.evaluate(() => {
          const card=document.querySelector('.book-card');
          const button=card.querySelector('.book-new-reactions[data-news-tree]');
          button.focus();
          window.__newsBefore={card,cover:card.querySelector('.book-cover'),button};
          const now=Date.now;Date.now=()=>now()+3000;
          try{window.dispatchEvent(new Event('focus'));}finally{Date.now=now;}
        });
        await frame.waitForFunction(() => document.querySelector('.book-new-reactions[data-news-tree]')?.textContent.trim()==='♥4 · 💬1');
        assert.deepEqual(await frame.evaluate(() => {
          const card=document.querySelector('.book-card'),old=window.__newsBefore;
          return [card===old.card,card.querySelector('.book-cover')===old.cover,document.activeElement===old.button];
        }), [true,true,true], `${width}: 새 반응을 갱신해도 카드·표지·초점을 유지한다`);

        // 반응이 없어져 단추를 걷을 때는 같은 책의 ⋯로 초점을 넘긴다.
        await ctx.route('**/api/community/my-news/tree-counts', route => route.fulfill({ json: { trees: {} } }));
        const zeroFocus=await frame.evaluate(() => {
          const button=document.querySelector('.book-new-reactions[data-news-tree]');
          window.__zeroCard=button.closest('.book-card');
          button.focus();
          const before=document.activeElement===button;
          const now=Date.now;Date.now=()=>now()+60000;
          try{window.dispatchEvent(new Event('focus'));}finally{Date.now=now;}
          return before;
        });
        assert.equal(zeroFocus,true,`${width}: 갱신 전에 반응 단추에 초점이 있다`);
        await frame.waitForFunction(() => window.__zeroCard?.querySelector('.book-new-reactions')?.classList.contains('is-empty'));
        assert.equal(await frame.evaluate(() => document.activeElement===window.__zeroCard.querySelector('.book-manage')), true, `${width}: 반응이 없어지면 같은 책 메뉴에 초점을 둔다`);
        await ctx.route('**/api/community/my-news/tree-counts', route => route.fulfill({ json: { trees: { [trees[0].id]: { heart: 4, comment: 1, favorite: 0 } } } }));
        await frame.evaluate(() => {
          const now=Date.now;Date.now=()=>now()+120000;
          try{window.dispatchEvent(new Event('focus'));}finally{Date.now=now;}
        });
        await frame.locator('.book-new-reactions[data-news-tree]').first().waitFor();
        // 반응 줄을 누르면 그 트리 소식 거름이 열린다.
        await frame.locator('.book-new-reactions[data-news-tree]').first().click({ timeout: 10000 });
        await page.waitForFunction(() => document.getElementById('my-news-panel')?.open === true, null, { timeout: 15000 });
        assert.equal(await page.evaluate(() => document.getElementById('my-news-filter')?.hidden), false, `${width}: 그 트리 반응 거름 띠가 보인다`);
        await page.locator('#my-news-panel .close').click({ timeout: 10000 });

      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#2711 책을 열면 그 트리 새 반응만 0이 되고 다른 공개 트리는 남는다', { timeout: 240000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, frame } = await openShelf(browser, base, {
      width: 1440, height: 900, theme: 'night', stats: { totals: {} },
      publicTreeIds: [trees[0].id, trees[1].id],
      newsCounts: { [trees[0].id]: { heart: 3, comment: 0, favorite: 0 }, [trees[1].id]: { heart: 2, comment: 0, favorite: 0 } }
    });
    try {
      await frame.locator('[data-shelf-view="carousel"]').first().click();
      await frame.waitForFunction(() => document.querySelector('.shelf-viewport')?.dataset.shelfView === 'carousel', null, { timeout: 10000 });
      await page.waitForTimeout(700);
      // 가운데 책(첫 트리)을 연다.
      await frame.locator('.book-card.is-center .book-cover').first().click({ timeout: 10000 });
      await frame.waitForFunction(() => !!document.querySelector('.reader-screen.active'), null, { timeout: 10000 });
      await frame.locator('#backToShelf').click({ timeout: 10000 });
      await frame.waitForFunction((id) => !document.querySelector(`[data-book-index="0"] .book-new-reactions[data-news-tree="${id}"]`), trees[0].id, { timeout: 15000 });
      const rest = await frame.evaluate(() => [...document.querySelectorAll('.book-new-reactions[data-news-tree]')].map(b => b.textContent.trim()));
      assert.deepEqual(rest, ['♥2'], '연 트리만 0이 되고 다른 공개 트리의 새 반응은 남는다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});
