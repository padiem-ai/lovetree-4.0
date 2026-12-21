import './helpers/shelf-open-1631.mjs';
import {clickToolbarTreeChoice,treeChoiceExpanded,treeChoiceFocused} from './helpers/tree-picker-pr3.mjs';
// #970 동작 시험 — 서재·책장(#938 대표 결정)과 날짜 표시.
// 1) 서재: 책이 왼쪽부터 놓이고(첫 책이 책장 왼쪽 안쪽), 책장이 화면 세로 가운데에 있으며,
//    한 줄에 다 들어가면 화살표가 없고 넘칠 때만 좌우 화살표가 뜨며 누르면 한 칸씩 넘어간다. 390·1440.
//    (#972 서재 여백 수정이 들어와도 깨지지 않게 여백 수치는 고정하지 않는다 — 순서·가운데·화살표 동작만 잰다.)
// 2) 날짜 표시: 시계를 고정했을 때 오늘·어제·지난 날짜·다른 해가 기기 지역 날짜 규칙대로 나온다.
// 가짜 데이터는 정식 생성기(createTree/addMoment)로만 만든다. 운영 API·계정은 쓰지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve, auditPage, failuresOf } from './helpers/screen-audit.mjs';
import { SHELF_VIEW_NAMES } from '../public/v41/views/shelf/shelf-views.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { localDateOnly, localDaysBetween, relativeDayLabel } from '../public/v41/local-date.mjs';
import { formatDisplayDate } from '../public/v41/book-usability.mjs';

const REQUIRE = process.env.LT_970_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }

function books(count) {
  const list = [];
  for (let i = 0; i < count; i += 1) {
    let tree = createTree({ subject: `서재 책 ${i + 1}`, title: `서재 책 ${i + 1}`, note: '', emotion: '설렘', date: '2026-11-20', url: '' }, `2026-11-20T00:00:0${i}Z`);
    tree.moments[0].title = `첫 장면 ${i + 1}`;
    tree = addMoment(tree, { title: `둘째 장면 ${i + 1}`, note: '', emotion: '설렘', date: '2026-11-20', url: '' }, tree.moments[0].id, `2026-11-20T00:01:0${i}Z`);
    list.push(tree);
  }
  return list;
}

const WORKSPACE = (trees, view) => JSON.stringify({ revision: 1, state: { version: 1, trees, prefs: view ? { shelfView: view } : {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T09:00:00.000Z' });


// #1418: 36조합을 한 페이지에서 폭·보기·데이터만 바꿔 잰다(데이터 변경 때만 다시 연다).
async function withShelfSession(fn) {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  let trees = books(20), view = 'carousel', frame = null;
  const errors = [];
  try {
    await ctx.addInitScript((v) => { try { localStorage.setItem('lt41.shelfView', v); } catch {} }, view);
    await ctx.route('**://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', (route) => {
      if (route.request().method() === 'PUT') { route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"revision":2}' }); return; }
      route.fulfill({ status: 200, contentType: 'application/json', body: WORKSPACE(trees, view) });
    });
    const page = await ctx.newPage();
    page.on('pageerror', (error) => errors.push(String(error.message || error)));
    async function openShelf() {
      await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      // 무대 준비가 끝나기 전의 클릭은 '불러오는 중' 덮개에 가로챼진다.
      await page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 20000 });
      // #1413: 둘러보기 소개 질문 창은 순간 2→3개 저장 직후에만 뜬다. 떠 있을 때만 '아니요'를 누른다(보이지 않는
      // 단추를 누르려고 Playwright 기본 제한 30초를 기다리던 헛대기를 없앤다 — isVisible은 기다리지 않는다).
      // 서재 탭을 누른 뒤, 보이는 서재 프레임(iframe#view)이 책을 그릴 때까지 기다린다. 주소로 서재를 먼저 열고
      // 탭을 또 누르면 서재가 두 번 불려, 곧 비워질 이전 프레임을 붙잡는다(셸은 새 화면을 숨은 프레임에 불러 맞바꾼다).
      await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate(button => button.click());
      await page.waitForFunction(() => {
        const f = document.querySelector('iframe#view');
        return f && !f.hidden && f.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html') &&
          !!f.contentDocument?.querySelector('#shelfRail [data-book-index]');
      }, null, { timeout: 20000 });
      frame = null;
      for (let i = 0; i < 80 && !frame; i += 1) {
        frame = await (await page.locator('iframe#view').elementHandle()).contentFrame();
        if (!/track32-bookshelf/.test(frame?.url() || '')) frame = null;
        if (frame) break;
        await page.waitForTimeout(250);
      }
      assert.ok(frame, '서재 화면이 열리지 않음');
      await frame.waitForSelector('#shelfRail [data-book-index]', { timeout: 20000 });
      await page.waitForTimeout(600);
    }
    await openShelf();
    await fn({
      errors,
      getFrame: () => frame,
      geometry: () => geometry(frame),
      setData: async (count) => { trees = books(count); await openShelf(); },
      setViewport: async (width, height) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(600); },
      setTheme: async (name) => {
        await page.evaluate((theme) => window.LT41_THEME_REGISTRY.apply(document.documentElement, theme), name);
        await frame.evaluate((theme) => window.LT41_THEME_REGISTRY.apply(document.documentElement, theme), name);
      },
      setView: async (name) => { view = name; await frame.evaluate((n) => document.querySelector(`#shelf-view-inline [data-shelf-view="${n}"]`).click(), name); await frame.waitForTimeout(600); }
    });
  } finally {
    await browser.close();
    server.close();
  }
}

async function withShelf(trees, { width, height, view, discover = null }, fn) {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, colorScheme: 'dark', reducedMotion: 'reduce' });
  let prefs = view ? { shelfView: view } : {}; let resolveSave; const saved = new Promise((r) => { resolveSave = r; });
  if (view) await ctx.addInitScript((v) => { try { localStorage.setItem('lt41.shelfView', v); } catch {} }, view);
  try {
    await ctx.route('**://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') }));
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    // #2990: 서재의 소개 표시가 쓰는 트리별 discover 응답(기본은 번호 없음·소개 꺼짐).
    if (discover) await ctx.route('**/api/trees/*/discover*', (route) => {
      const treeId = decodeURIComponent(new URL(route.request().url()).pathname.split('/')[3] || '');
      const answer = discover[treeId] || { ok: true, treeId, discover: false, listed: false, pending: false };
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer) });
    });
    await ctx.route('**/api/workspace**', (route) => {
      if (route.request().method() === 'PUT') { try { const body = route.request().postDataJSON(); const next = body?.state?.prefs || body?.prefs; if (next) prefs = { ...prefs, ...next }; } catch {} route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"revision":2}' }); resolveSave?.(); return; }
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees, prefs }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T09:00:00.000Z' }) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(String(error.message || error)));
    await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    // #1413: 둘러보기 소개 질문 창은 순간 2→3개 저장 직후에만 뜬다. 떠 있을 때만 '아니요'를 누른다(보이지 않는
    // 단추를 누르려고 Playwright 기본 제한 30초를 기다리던 헛대기를 없앤다 — isVisible은 기다리지 않는다).
    // 서재는 트리 ▾의 '서재 전체 보기'로 연다(실제 입구).
    // #1367: the shelf tab itself is the entry; the header tree menu no longer exists.
    await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate(button => button.click());
    let frame = null;
    for (let i = 0; i < 80 && !frame; i += 1) {
      frame = page.frames().find((f) => /track32-bookshelf/.test(f.url()));
      if (frame) break;
      await page.waitForTimeout(250);
    }
    assert.ok(frame, '서재 화면이 열리지 않음');
    await frame.waitForSelector('#shelfRail [data-book-index]', { timeout: 20000 });
    await page.waitForTimeout(600); // 배치·ResizeObserver가 한 번 돌 시간
    await fn({ page, frame, errors, saved });
  } finally {
    await browser.close();
    server.close();
  }
}

async function geometry(frame) {
  return frame.evaluate(() => {
    const rail = document.querySelector('#shelfRail').getBoundingClientRect();
    const viewport = document.querySelector('#shelfViewport').getBoundingClientRect();
    const cards = [...document.querySelectorAll('#shelfRail [data-book-index]')]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { i: Number(el.dataset.bookIndex), left: r.left, right: r.right, cy: r.top + r.height / 2, center: el.classList.contains('is-center') };
      })
      .sort((a, b) => a.i - b.i);
    return {
      rail: { left: rail.left, right: rail.right, width: rail.width },
      viewport: { cy: viewport.top + viewport.height / 2, height: viewport.height },
      screen: { height: innerHeight },
      cards,
      prevHidden: document.querySelector('#shelfPrev').hidden,
      nextHidden: document.querySelector('#shelfNext').hidden,
    };
  });
}

test('서재 — 책이 왼쪽부터 놓이고 책장이 세로 가운데에 있다(1440, 다 들어감)', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(4), { width: 1440, height: 900, view: 'shelf' }, async ({ frame, errors }) => {
    const g = await geometry(frame);
    assert.equal(g.cards.length, 4, '책 4권이 그려진다');
    // 왼쪽부터: 번호 순서대로 오른쪽으로 가고, 서로 겹치지 않는다.
    for (let i = 1; i < g.cards.length; i += 1) {
      assert.ok(g.cards[i].left > g.cards[i - 1].left, `책 ${i + 1}이 책 ${i}보다 오른쪽: ${JSON.stringify(g.cards)}`);
      assert.ok(g.cards[i].left >= g.cards[i - 1].right - 2, `책 ${i + 1}이 앞 책을 덮지 않는다`);
    }
    // 첫 책은 책장 왼쪽 안쪽에 붙어 있다(가운데 정렬이 아니다).
    const firstGap = g.cards[0].left - g.rail.left;
    assert.ok(firstGap >= -4, `첫 책이 책장 밖으로 나가지 않는다: ${firstGap}`);
    assert.ok(firstGap <= g.rail.width * 0.15, `첫 책이 왼쪽에 붙어 있다(가운데 아님): ${firstGap} / ${g.rail.width}`);
    // 세로 가운데: 책장 중심이 화면 중심에서 화면 높이의 10% 안.
    const offCenter = Math.abs(g.viewport.cy - g.screen.height / 2);
    assert.ok(offCenter <= g.screen.height * 0.10, `책장이 세로 가운데: 중심차 ${Math.round(offCenter)}px (화면 ${g.screen.height}px)`);
    // 다 들어가면 화살표 0개.
    assert.equal(g.prevHidden, true, '다 들어가면 이전 화살표 없음');
    assert.equal(g.nextHidden, true, '다 들어가면 다음 화살표 없음');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

test('서재 — 390에서 넘칠 때만 화살표가 뜨고 누르면 한 칸 넘어간다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(4), { width: 390, height: 844, view: 'carousel' }, async ({ frame, errors }) => {
    const before = await geometry(frame);
    assert.equal(before.cards.length, 4, '책 4권');
    assert.equal(before.prevHidden, false, '넘치면 화살표가 뜬다(이전)');
    assert.equal(before.nextHidden, false, '넘치면 화살표가 뜬다(다음)');
    // 첫 책이 여전히 왼쪽 안쪽에서 시작한다.
    assert.ok(before.cards[0].left - before.rail.left <= before.rail.width * 0.2, '390에서도 첫 책이 왼쪽 안쪽');

    const centeredBefore = before.cards.find((c) => c.center)?.i;
    await frame.click('#shelfNext');
    await frame.waitForTimeout(500);
    const after = await geometry(frame);
    // 한 칸 넘어간다: 0번 책이 왼쪽으로 밀리고(또는 화면 밖으로), 위치가 실제로 바뀐다.
    const shift = before.cards[0].left - after.cards[0].left;
    assert.ok(shift > 20, `다음 화살표가 책장을 왼쪽으로 민다: ${Math.round(shift)}px`);
    // 회전 보기에서는 화살표가 가운데 책을 한 칸 옮긴다(#1366 기본 보기).
    assert.equal(after.cards.find((c) => c.center)?.i, centeredBefore + 1, '가운데 책이 한 칸 앞으로');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

// #1376 1단계: 보기 이름만 바꿔 같은 화면 수치 검사를 돌린다(기준·대기 시간은 그대로).
test('서재 — 보기 이름만 바꿔도 겹침·가로 넘침이 0이다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  for (const name of SHELF_VIEW_NAMES) {
    for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
      await withShelf(books(4), vp, async ({ page, frame, errors }) => {
        if (name !== 'shelf') {
          await frame.evaluate((n) => document.querySelector(`#shelf-view-inline [data-shelf-view="${n}"]`).click(), name);
          await frame.waitForTimeout(600);
          const applied = await frame.evaluate((n) => document.querySelector('#shelfViewport')?.dataset.shelfView === n, name);
          assert.equal(applied, true, `${name}: 고른 보기로 바뀐다`);
        }
        const audit = await auditPage(page, `서재 ${name}`);
        // 화살표는 원래 레일 가장자리 카드 위에 얹힌다(#889). 이 설계 겹침 두 쌍만 빼고
        // 나머지 겹침·가로 넘침·가려짐·검사오류가 0인지 보기 이름마다 같은 기준으로 잰다.
        const hits = failuresOf(audit, `${vp.width}`, 'dark').filter((r) =>
          ['검사오류', '가로넘침', '겹침', '가려짐'].includes(r.항목) && !/shelfPrev|shelfNext/.test(r.줄));
        if(hits.length) console.log('SHELF_META_GEOMETRY',JSON.stringify(await frame.evaluate(()=>[...document.querySelectorAll('#shelfRail .book-card')].map(c=>({id:c.dataset.bookIndex,cls:c.className,rects:[...c.querySelectorAll('.book-cover:not(.book-cover-reflection),.book-reflect,.book-card-meta,.book-card-meta-title,.book-card-meta-date,.meta-full,.meta-short')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {cls:e.className,text:e.textContent.slice(0,50),rect:[r.x,r.y,r.width,r.height],display:s.display,transform:s.transform,position:s.position,lineHeight:s.lineHeight,scroll:[e.scrollWidth,e.scrollHeight],client:[e.clientWidth,e.clientHeight]}})})))));
        assert.deepEqual(hits, [], `${name} ${vp.width}: 겹침·가로 넘침 0`);
        const g = await geometry(frame);
        assert.equal(g.cards.length, 4, `${name} ${vp.width}: 책 4권`);
        assert.ok(g.cards.every((c) => Number.isFinite(c.left) && Number.isFinite(c.cy)), `${name}: 모든 카드에 위치가 있다`);
        assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      });
    }
  }
});

test('날짜 표시 — 시계를 고정하면 오늘·어제·지난 날짜가 지역 날짜대로 나온다', () => {
  // 기기 지역 시각으로 만든 기준 시각(시간대와 무관하게 '지역 날짜'가 그대로 쓰인다).
  const now = new Date(2026, 10, 20, 10, 0, 0); // 2026-11-20 10:00 지역
  const rows = [
    ['2026-11-20', 0, '오늘'],
    ['2026-11-19', 1, '어제'],
    ['2026-11-13', 7, '7일 전'],
    ['2026-10-21', 30, '30일 전'],
  ];
  for (const [day, wantDays, wantLabel] of rows) {
    assert.equal(localDateOnly(new Date(`${day}T09:00:00`)), day, `지역 날짜 ${day}`);
    assert.equal(localDaysBetween(now, new Date(`${day}T09:00:00`)), wantDays, `${day} 일수`);
    assert.equal(relativeDayLabel(wantDays), wantLabel, `${day} 표시`);
  }
  // 미래(시계 차이)는 '오늘'로 눙친다.
  assert.equal(relativeDayLabel(localDaysBetween(now, new Date('2026-11-21T09:00:00'))), '오늘');
});

test('날짜 표시 — 해가 바뀌어도 지역 날짜대로 오늘·어제가 나온다', () => {
  // 1월 1일 새벽: 12월 31일 밤에 남긴 순간은 '어제'다(UTC 날짜로 세면 '오늘'이 된다).
  const newYear = new Date(2026, 0, 1, 0, 30, 0);
  assert.equal(localDaysBetween(newYear, new Date(2025, 11, 31, 23, 50, 0)), 1, '해 넘김 하루 차이');
  assert.equal(relativeDayLabel(1), '어제');
  assert.equal(localDaysBetween(newYear, new Date(2026, 0, 1, 0, 10, 0)), 0, '같은 날 새벽');
  assert.equal(relativeDayLabel(0), '오늘');
  // 다른 해의 기록은 그 해로 보인다.
  assert.equal(localDateOnly(new Date(2024, 11, 31, 23, 0, 0)), '2024-12-31', '다른 해 지역 날짜');
  assert.equal(relativeDayLabel(localDaysBetween(newYear, new Date(2024, 11, 31, 23, 0, 0))), '366일 전', '다른 해 일수');
  assert.equal(formatDisplayDate('2024-12-31'), '2024. 12. 31', '다른 해 화면 표기');
  assert.equal(formatDisplayDate('2026-11-20', 'long'), '11월 20일', '같은 해 긴 표기');
});

// #1366: 저장된 값이 없으면 회전 보기가 기본이다.
test('서재 — 저장값 없으면 회전 보기가 기본이다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(1), { width: 1440, height: 900 }, async ({ frame, errors }) => {
    const view = await frame.evaluate(() => document.querySelector('#shelfViewport')?.dataset.shelfView || '');
    assert.equal(view, 'carousel', '값 없음 → 회전');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

// #1366: 기본 보기는 회전이고, 첫 책(회전은 가운데 책)의 왼쪽 끝이 화면 안에 있다.
test('서재 — 390·844·1440 × 선반·회전 × 책 1·4·20권에서 왼쪽 잘림 0', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  for (const width of [390, 844, 1440]) for (const name of SHELF_VIEW_NAMES) for (const count of [1, 4, 20]) {
    await withShelf(books(count), { width, height: width === 390 ? 844 : 900 }, async ({ frame, errors }) => {
      await frame.evaluate((n) => document.querySelector(`#shelf-view-inline [data-shelf-view="${n}"]`).click(), name);
      await frame.waitForTimeout(600);
      const applied = await frame.evaluate((n) => document.querySelector('#shelfViewport')?.dataset.shelfView === n, name);
      assert.equal(applied, true, `${width} ${name}: 보기가 적용된다`);
      const g = await geometry(frame);
      const card = name === 'shelf' ? g.cards[0] : (g.cards.find((c) => c.center) || g.cards[0]);
      assert.ok(card, `${width} ${name} ${count}권: 카드가 있다`);
      assert.ok(card.left >= 0, `${width} ${name} ${count}권: 왼쪽 잘림 0 (왼쪽 끝 ${Math.round(card.left)}px)`);
      assert.deepEqual(errors, [], `${width} ${name} ${count}권: 페이지 오류 없음`);
    });
  }
});

// #1366 ⑧: 세로 휠은 레일에서만 한 칸, 가로 트랙패드와 레일 밖은 기본 스크롤에 맡긴다.
test('서재 — 회전 보기 휠은 레일에서만 한 칸, 연속 휠은 건너뛰지 않는다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(4), { width: 1440, height: 900, view: 'carousel' }, async ({ frame, errors }) => {
    const fire = (dy, dx, outside) => frame.evaluate(([dy, dx, outside]) => {
      const el = outside ? document.querySelector('.shelf-screen') : document.querySelector('#shelfRail');
      return !el.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaX: dx, bubbles: true, cancelable: true }));
    }, [dy, dx, outside]);
    const center = () => frame.evaluate(() => [...document.querySelectorAll('.book-card')].findIndex((c) => c.classList.contains('is-center')));
    const before = await center();
    assert.equal(await fire(120, 0, false), true, '세로 휠은 레일에서 넘김으로 소비된다');
    assert.equal(await center(), before + 1, '휠 한 번에 한 칸');
    for (let i = 0; i < 5; i += 1) await fire(120, 0, false);
    assert.equal(await center(), before + 1, '빠른 연속 휠은 건너뛰지 않는다');
    await frame.waitForTimeout(400);
    assert.equal(await fire(120, 0, false), true, '잠금 뒤에는 다시 한 칸');
    assert.equal(await center(), before + 2, '두 번째 휠도 한 칸');
    assert.equal(await fire(0, 120, false), false, '가로 트랙패드는 소비하지 않는다');
    assert.equal(await center(), before + 2, '가로 트랙패드는 넘기지 않는다');
    assert.equal(await fire(120, 0, true), false, '레일 밖 세로 휠은 소비하지 않는다');
    assert.equal(await center(), before + 2, '레일 밖 휠은 넘기지 않는다');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

// #1468: 회전 보기 밀기 — 판 폭 15%(최소 40px)부터 한 칸, 빠르게 튕기면 거리가 짧아도 한 칸. 휠 한 칸(#1438)은 그대로.
test('서재 — #1468 회전 보기 밀기: 390에서 60px로 한 칸·빠른 튕기기 한 칸·짧고 느린 밀기는 제자리, 1440 휠은 한 칸', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const center = (frame) => frame.evaluate(() => [...document.querySelectorAll('#shelfRail .book-card')].findIndex((c) => c.classList.contains('is-center')));
  await withShelf(books(6), { width: 390, height: 844, view: 'carousel' }, async ({ page, frame, errors }) => {
    // 진짜 포인터로 민다: stepPx만큼씩 옮기고 gap(ms)마다 다음 움직임 — gap이 크면 느린 밀기, 0이면 튕기기다.
    // #1468: 튕기기와 느린 밀기는 '놓기 직전 손가락 속도'로 갈린다. 움직임 사이 시간을 기계에 맡기면,
    // 기계가 느릴 때만 같은 동작이 문턱(0.4px/ms) 아래로 떨어져 '튕기기'가 아니게 된다(30px가 75ms를 넘기면 실패).
    // 그래서 입력에 시간을 직접 실어(CDP timestamp) 어느 기계에서나 같은 속도의 동작을 만든다. 거리·단언은 그대로다.
    const cdp = await page.context().newCDPSession(page);
    const drag = async (dx, { stepPx = 15, gap = 60, pause = 0 } = {}) => {
      const box = await frame.locator('#shelfRail .book-card.is-center').boundingBox();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const stepMs = gap || 8;
      const points = [];
      for (let moved = 0; Math.abs(moved) < Math.abs(dx);) {
        const rest = dx - moved, piece = Math.sign(rest) * Math.min(stepPx, Math.abs(rest));
        moved += piece;
        points.push(moved);
      }
      const t0 = Date.now();
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, timestamp: t0 / 1000 });
      for (let i = 0; i < points.length; i += 1) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + points[i], y, button: 'left', timestamp: (t0 + stepMs * (i + 1)) / 1000 });
      }
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y, button: 'left', clickCount: 1, timestamp: (t0 + stepMs * (points.length + 1) + pause) / 1000 });
      await page.waitForTimeout(300);
    };
    const start = await center(frame);
    await drag(-60);
    assert.equal(await center(frame), start + 1, '390: 60px 왼쪽 밀기 → 다음 책 한 칸');
    await drag(-30);
    assert.equal(await center(frame), start + 1, '390: 30px 천천히 밀기 → 제자리');
    await drag(-30, { stepPx: 30, gap: 0 });
    assert.equal(await center(frame), start + 2, '390: 30px 빠른 튕기기 → 다음 책 한 칸');
    await drag(-30, { stepPx: 30, gap: 0, pause: 260 });
    assert.equal(await center(frame), start + 2, '390: 30px 밀고 멈춘 뒤 놓기 → 제자리');
    await drag(60);
    assert.equal(await center(frame), start + 1, '390: 오른쪽 60px 밀기 → 앞 책 한 칸');
    await drag(-450, { stepPx: 50, gap: 40 });
    assert.equal(await center(frame), start + 3, '390: 450px 밀기 → 두 칸(간격 200px로 센다)');
    const stayed = await frame.evaluate(() => ({
      cards: document.querySelectorAll('#shelfRail .book-card').length,
      readerOpen: document.getElementById('readerScreen')?.classList.contains('active') === true
    }));
    assert.deepEqual(stayed, { cards: 6, readerOpen: false }, '밀기로 책을 열지 않고 책장에 그대로 있다');
    assert.deepEqual(errors, [], '390: 페이지 오류 없음');
  });
  await withShelf(books(6), { width: 1440, height: 900, view: 'carousel' }, async ({ page, frame, errors }) => {
    const box = await frame.locator('#shelfRail').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const start = await center(frame);
    await page.mouse.wheel(0, 120);
    assert.equal(await center(frame), start + 1, '1440: 휠 한 번에 한 칸(#1438 그대로)');
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, 120);
    await page.mouse.wheel(0, 120);
    assert.equal(await center(frame), start + 2, '1440: 빠른 연속 휠은 건너뛰지 않는다');
    assert.deepEqual(errors, [], '1440: 페이지 오류 없음');
  });
});

// #1366 ⑧: 움직임 줄이기에서 회전 카드 전환이 없다.
test('서재 — reduced-motion에서 회전 카드 전환이 없다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(4), { width: 1440, height: 900, view: 'carousel' }, async ({ frame, errors }) => {
    const duration = await frame.evaluate(() => getComputedStyle(document.querySelector('.book-card')).transitionDuration);
    assert.equal(duration, '0s', '회전 카드 전환 없음');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

// #1366 ⑥: 최근 순간 줄이 고른 트리를 따라가고, 순간이 없으면 숨는다.
test('서재 — 최근 순간 줄과 숫자, 순간 0개에서는 숨김', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  await withShelf(books(1), { width: 1440, height: 900 }, async ({ frame, errors }) => {
    const shown = await frame.evaluate(() => {
      const sec = document.querySelector('#shelfRecent');
      return { hidden: sec.hidden, count: sec.querySelectorAll('.shelf-recent-item').length, stats: document.querySelector('#shelfRecentStats').textContent.trim() };
    });
    assert.equal(shown.hidden, false, '최근 순간 영역이 보인다');
    assert.ok(shown.count > 0 && shown.count <= 6, '최근 순간은 최대 여섯 개');
    assert.match(shown.stats, /순간/, '순간 수와 마지막 추가가 적힌다');
    assert.deepEqual(errors, [], '페이지 오류 없음');
  });
});

// #1418: 병합된 선반·회전 화면을 한 세션에서 시험한다. 기준값과 기다림은 그대로다.
test('서재 — 책 수·폭·보기별 첫 카드 잘림 0', async (t) => {
  if (skip) { if (REQUIRE) assert.fail('화면 시험을 건너뛸 수 없습니다: '+skip); t.skip(skip); return; }
  await withShelfSession(async ({ errors, getFrame, geometry, setData, setViewport, setView }) => {
    for (const count of [1, 4, 20]) {
      await setData(count);
      for (const width of [390, 844, 1440]) {
        await setViewport(width, width === 390 ? 844 : 900);
        for (const name of SHELF_VIEW_NAMES) {
          await setView(name);
          const frame = getFrame();
          const applied = await frame.evaluate((n) => document.querySelector('#shelfViewport')?.dataset.shelfView === n, name);
          assert.equal(applied, true, `${width} ${name}: 보기가 적용된다`);
          const g = await geometry();
          const card = name === 'shelf' ? g.cards[0] : (g.cards.find((c) => c.center) || g.cards[0]);
          assert.ok(card, `${width} ${name} ${count}권: 카드가 있다`);
          assert.ok(card.left >= 0, `${width} ${name} ${count}권: 왼쪽 잘림 0 (왼쪽 끝 ${Math.round(card.left)}px)`);
          assert.deepEqual(errors, [], `${width} ${name} ${count}권: 페이지 오류 없음`);
        }
      }
    }
  });
});

// #1435 3: 설정 화면에서 고른 서재 기본 보기가 서재에 바로 반영되고 새로고침 뒤에도 남는다.
test('서재 — 설정에서 고른 기본 보기가 저장되고 다시 열려도 남는다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  for (const name of ['shelf', 'carousel']) {
    await withShelf(books(2), { width: 1440, height: 900 }, async ({ page, errors, saved }) => {
      await page.locator('#account-avatar').click();
      await page.locator('#account-open-settings').click();
      await page.waitForSelector('#account-settings[open]');
      await page.locator(`#settings-tab-screen`).click();
      await page.locator(`[data-settings-shelf-view="${name}"]`).click();
      assert.equal(await page.evaluate(() => localStorage.getItem('lt41.shelfView')), name, '기기 값에 저장된다');
      assert.equal(await page.evaluate(() => window.LT41?.prefs?.shelfView), name, '계정 값에 저장된다');
      await saved;
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.locator('#account-avatar').click();
      await page.locator('#account-open-settings').click();
      await page.waitForSelector('#account-settings[open]');
      const checked = await page.evaluate((v) => document.querySelector(`[data-settings-shelf-view="${v}"]`)?.getAttribute('aria-checked'), name);
      assert.equal(checked, 'true', '새로고침 뒤에도 선택이 남는다');
      assert.deepEqual(errors, [], '페이지 오류 없음');
    });
  }
});

// #1497 2·3·6번(서재 점검 #1454): 선반·회전 표지의 긴 제목은 표지 안에서 최대 3줄·잘린 글자 0, 이어 보기 띠에 같은 이름 두 번 0,
// '전체/공개만' 칩 누름 영역 44px. 첫 책은 아주 긴 이름이고 첫 순간 제목이 트리 이름과 같다(가짜 기록).
const LONG_NAME = '기억의 나무와 아주 길고 긴 서재 이름을 가진 테스트 트리 2026년 가을의 순간 모음';
function longBooks() {
  const list = books(20);
  let first = createTree({ subject: LONG_NAME, title: LONG_NAME, note: '', emotion: '설렘', date: '2026-11-20', url: '' }, '2026-11-20T00:00:00Z');
  first.moments[0].title = LONG_NAME;
  first = addMoment(first, { title: '두 번째 순간', note: '', emotion: '설렘', date: '2026-11-20', url: '' }, first.moments[0].id, '2026-11-20T00:01:00Z');
  list[0] = first;
  return list;
}
test('#1497 서재: 반사 아래 제목 한 줄·잘림 0, 이어 보기 같은 이름 한 번, 전체/공개만 누름 44px', { timeout: 300000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail('화면 시험을 건너뛸 수 없습니다: ' + skip); t.skip(skip); return; }
  const rows = [];
  for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const view of ['shelf', 'carousel']) {
    await withShelf(longBooks(), { width, height, view }, async ({ page, frame, errors }) => {
      for (const theme of ['night', 'garden']) {
        await page.evaluate((n) => window.LT41_THEME_REGISTRY.apply(document.documentElement, n), theme);
        await frame.evaluate((n) => window.LT41_THEME_REGISTRY.apply(document.documentElement, n), theme);
        await frame.waitForTimeout(300);
        const m = await frame.evaluate(() => {
          const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false;
          const titles = [...document.querySelectorAll('#shelfRail .book-card-meta-title')].filter(shown).filter((el) => { const r = el.getBoundingClientRect(); return r.right > 0 && r.left < innerWidth; }).map((el) => {
            const r = el.getBoundingClientRect();
            const range = document.createRange(); range.selectNodeContents(el);
            const lines = [];
            // 보이는 줄 = 줄 가운데가 제목 칸 안에 있는 줄(가려진 다음 줄은 글자 상자 위끝만 칸에 걸칠 수 있다).
            for (const q of range.getClientRects()) { if (q.height < 1 || (q.top + q.bottom) / 2 >= r.bottom) continue; if (!lines.some((l) => Math.abs(l.top - q.top) < 2)) lines.push({ top: q.top, bottom: q.bottom }); else { const l = lines.find((x) => Math.abs(x.top - q.top) < 2); l.bottom = Math.max(l.bottom, q.bottom); } }
            const reflect = el.closest('.book-card')?.querySelector('.book-reflect')?.getBoundingClientRect();
            return { text: el.textContent.trim().slice(0, 12), lines: lines.length, cut: Math.max(0, ...lines.map((l) => l.bottom - r.bottom)), nameRect:[r.x,r.y,r.width,r.height],reflectRect:reflect?[reflect.x,reflect.y,reflect.width,reflect.height]:null, below: !!reflect && r.top >= reflect.bottom - 0.5, full: !!el.closest('.book-card')?.querySelector('button[data-book-id]') && (el.closest('.book-card').querySelector('button[data-book-id]').getAttribute('aria-label') || el.closest('.book-card').querySelector('button[data-book-id]').textContent).includes(el.textContent.trim()), fits: el.offsetWidth<=el.closest('.book-card-meta').clientWidth+1 };
          });
          const tree = document.querySelector('#resumeTree'), moment = document.querySelector('#resumeMoment');
          // 누름 영역은 그 칩이 실제로 받는 점을 가로·세로 1px씩 짚어 잰다(보이는 크기가 아니라 누르는 범위).
          const chips = [...document.querySelectorAll('#shelf-filter-inline button')].filter(shown).map((b) => {
            const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const hits = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && (e === b || b.contains(e)); };
            let w = 0, h = 0;
            for (let x = Math.floor(r.left - 30); x <= r.right + 30; x++) if (hits(x, cy)) w++;
            for (let y = Math.floor(r.top - 30); y <= r.bottom + 30; y++) if (hits(cx, y)) h++;
            return { t: b.textContent.trim(), w, h, up: hits(cx, cy - 21), down: hits(cx, cy + 21) };
          });
          return { titles, tree: shown(tree) ? tree.textContent.trim() : '', moment: shown(moment) ? moment.textContent.trim() : '', chips };
        });
        rows.push({ width, view, theme, ...m, titles: m.titles.slice(0, 3) });
        assert.ok(m.titles.length>0,'보이는 책 이름이 있다');
        for (const ti of m.titles) {
          assert.equal(ti.lines, 1, `${width} ${view} ${theme} '${ti.text}': 표지 아래 제목은 한 줄(${ti.lines})`);
          assert.ok(ti.cut <= 0.5, `${width} ${view} ${theme} '${ti.text}': 마지막 줄 글자가 ${ti.cut.toFixed(1)}px 잘린다`);
          assert.ok(ti.below && ti.full && ti.fits, `${width} ${view} ${theme} '${ti.text}': 제목은 반사 아래 칸 안, 전체 이름은 읽기 이름에 있다: ${JSON.stringify(ti)}`);
        }
        assert.ok(m.tree, '이어 보기 띠가 보인다');
        assert.notEqual(m.moment.replace(/\s+/g, ''), m.tree.replace(/\s+/g, ''), `${width} ${view} ${theme}: 이어 보기 띠에 같은 이름이 두 번 나오지 않는다`);
        assert.equal(m.chips.length, 2, '전체·공개만 칩 둘');
        for (const c of m.chips) assert.ok(c.w >= 44 && c.h >= 44, `${width} ${view} ${theme} '${c.t}' 칩 누름 영역 44px(가로 ${c.w}, 세로 ${c.h})`);
      }
      assert.deepEqual(errors, [], '페이지 오류 없음');
    });
  }
  console.log('#1497 서재', JSON.stringify(rows));
});

// #1497 5번: 최근 순간 '크게 보기' 창이 열려 있는 동안 휴대폰 ＋ 단추·알림·새 소식 띠는 창 위에 뜨지 않는다(창이 맨 위).
test('#1497 서재: 최근 순간 크게 보기 위에 ＋ 단추·알림이 뜨지 않는다(390)', { timeout: 180000 }, async (t) => {
  if (skip) { if (REQUIRE) assert.fail('화면 시험을 건너뛸 수 없습니다: ' + skip); t.skip(skip); return; }
  for (const theme of ['night', 'garden']) {
    await withShelf(longBooks(), { width: 390, height: 844, view: 'carousel' }, async ({ page, frame, errors }) => {
      await page.evaluate((n) => window.LT41_THEME_REGISTRY.apply(document.documentElement, n), theme);
      const vis = (sel) => page.evaluate((s) => { const el = document.querySelector(s); return !!el && !el.hidden && el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden'; }, sel);
      assert.equal(await vis('#mobile-add'), true, theme + ': 창을 열기 전에는 ＋ 단추가 보인다');
      await frame.locator('.shelf-recent-item').first().click();
      await page.waitForFunction(() => document.body.classList.contains('lt-book-lightbox-open'), null, { timeout: 5000 });
      // 알림이 떠 있는 순간을 만든다(문구는 시험용).
      await page.evaluate(() => { const t = document.getElementById('toast'); t.textContent = '시험 알림'; t.hidden = false; const c = document.getElementById('updates-card'); if (c) c.hidden = false; });
      await page.waitForTimeout(200);
      const open = { fab: await vis('#mobile-add'), toast: await vis('#toast'), card: await vis('#updates-card') };
      assert.deepEqual(open, { fab: false, toast: false, card: false }, theme + ': 크게 보기가 열린 동안 ＋ 단추·알림·새 소식 띠가 보이지 않는다');
      await frame.locator('.lt-lightbox-close').first().click();
      await page.waitForFunction(() => !document.body.classList.contains('lt-book-lightbox-open'), null, { timeout: 5000 });
      assert.equal(await vis('#mobile-add'), true, theme + ': 창을 닫으면 ＋ 단추가 돌아온다');
      assert.deepEqual(errors, [], '페이지 오류 없음');
    });
  }
});

// #1839 1단계: 내 순간 찾기 화면 시험(서재 레인에서 함께 실행한다).
import { } from "./helpers/shelf-moment-search-1839.mjs";


// #2017 기본 표지: 서재 책 표지를 대표 순간의 영상 썸네일로, 아래에 같은 표지의 반사, 표지 고르기(⋯ → 표지 바꾸기).
// 켜짐에서 지키는 것: 썸네일이 늦게 와도 자리 이동(CLS) 0.01 이하, 표지 상자 안 글자·단추 요소 0개, 반사 때문에 생기는 그림 요청 0건(같은 주소는 한 번만),
// 갈색 막대 0개, 제목은 반사 아래 한 줄(두 번 나오지 않음), ⋯ '표지 바꾸기'로 고른 순간·장면이 트리 문서(coverMomentId·coverMode·coverScene)로 저장되고 표지가 바뀐다.
// 시험 보기 끔에서도 같은 기본 기능을 지킨다.
async function coverThumbRun(t, off) {
  if (skip) { if (REQUIRE) assert.fail('화면 시험을 건너뛸 수 없습니다: ' + skip); t.skip(skip); return; }
  const { mkdirSync } = await import('node:fs');
  const path = await import('node:path');
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const SHOTS = process.env.LT_2017_SHOTS || '';
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const at = '2026-12-01T00:00:00.000Z';
  const yt = (n) => 'https://www.youtube.com/watch?v=' + String(n).repeat(11).slice(0, 11);
  let video = createTree({ subject: '영상 표지 시험', title: '영상 표지 시험', note: '', emotion: '설렘', date: '2026-12-01', url: '' }, at);
  video = addMoment(video, { title: '첫 무대', note: '', emotion: '설렘', date: '2026-12-01', url: yt('A') }, video.moments[0].id, '2026-12-01T00:01:00.000Z');
  video = addMoment(video, { title: '둘째 무대', note: '', emotion: '벅참', date: '2026-12-02', url: yt('B') }, video.moments[1].id, '2026-12-01T00:02:00.000Z');
  const plain = createTree({ subject: '글만 있는 책', title: '글만 있는 책', note: '', emotion: '설렘', date: '2026-12-01', url: '' }, '2026-12-01T00:03:00.000Z');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const tag = (off ? '시험 보기 끔 ' : '기본 ') + width + '·' + theme;
      let state = { version: 1, trees: [video, plain], prefs: { theme, shelfView: 'shelf' } }, revision = 1;
      const writes = [], thumbs = [];
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(([theme, off]) => { try { localStorage.setItem('lt41.theme', theme); localStorage.setItem('lt41.shelfView', 'shelf'); localStorage.setItem('lt41.tips.firstTree', '1'); if (off && window === window.top && new URL(location.href).searchParams.get('try') === 'off') localStorage.setItem('lt41.try', '["cover-thumb"]'); } catch {} }, [theme, off]);
        // 화면 안 자리 이동을 모든 문서에서 모은다(입력 직후의 이동은 빼는 CLS 규칙 그대로).
        await ctx.addInitScript(() => {
          window.__cls = 0;
          try { new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch {}
        });
        // 썸네일은 0.6초 늦게 온다 — 색 표지가 먼저 보이고 그 자리에 바꿔 끼워지는지 본다.
        await ctx.route('**://i.ytimg.com/**', async (route) => { thumbs.push(new URL(route.request().url()).pathname); await new Promise((r) => setTimeout(r, 600)); await route.fulfill({ status: 200, contentType: 'image/png', body: png }).catch(() => {}); });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace**', (route) => {
          const method = route.request().method();
          if (method === 'PUT' || method === 'PATCH') {
            const body = route.request().postData() || '';
            writes.push(body);
            try { const posted = JSON.parse(body); if (posted?.state) state = posted.state; } catch {}
            revision += 1;
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, savedAt: at }) });
          }
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state, subject: '시험계정', writeSubjectBound: true, savedAt: at }) });
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (e) => errors.push(String(e.message || e)));
        await page.goto(origin + '/v41/?account=1' + (off ? '&try=off' : '') + '#my/shelf', { waitUntil: 'load' });
        await page.waitForFunction(() => {
          const f = document.querySelector('iframe#view');
          return f && !f.hidden && f.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html') && !!f.contentDocument?.querySelector('#shelfRail [data-book-index]');
        }, null, { timeout: 20000 });
        const frame = page.frames().find((f) => /track32-bookshelf/.test(f.url()));
        const cardOf = (id) => frame.locator('#shelfRail .book-card:has([data-book-id="' + id + '"])');
        await frame.evaluate(() => { window.__cls = 0; });
        await frame.waitForFunction(() => [...document.querySelectorAll('#shelfRail .book-cover-media')].every((img) => img.complete), null, { timeout: 15000 });
        await frame.waitForTimeout(700);
        const shape = await frame.evaluate(() => {
          const covers = [...document.querySelectorAll('#shelfRail .book-cover:not(.book-cover-reflection)')];
          const shown = (el) => !!el.getClientRects().length && getComputedStyle(el).display !== 'none' && getComputedStyle(el).opacity !== '0';
          return {
            flag: document.documentElement.hasAttribute('data-lt-try-cover-thumb'),
            covers: covers.length,
            videoCovers: document.querySelectorAll('#shelfRail .book-cover.is-video-cover:not(.book-cover-reflection)').length,
            reflections: document.querySelectorAll('#shelfRail .book-reflect').length,
            inCover: covers.reduce((n, c) => n + c.querySelectorAll('span,strong,b,p,h1,h2,h3,button,a,svg').length + (c.textContent.trim() ? 1 : 0), 0),
            coverTitles: document.querySelectorAll('#shelfRail .cover-title, #shelfRail .cover-name-band').length,
            bars: [...document.querySelectorAll('.shelf-base')].filter(shown).length + [...document.querySelectorAll('#shelfRail .book-card')].filter((c) => { const a = getComputedStyle(c, '::after'); return a.content !== 'none' && a.display !== 'none' && parseFloat(a.height) > 0; }).length,
            names: [...document.querySelectorAll('#shelfRail .book-card')].map((c) => [...c.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent.includes('영상 표지 시험')).length).filter(Boolean),
            cls: window.__cls
          };
        });
        assert.ok(shape.cls <= 0.01, tag + ' 자리 이동 ' + shape.cls.toFixed(4) + ' (0.01 이하)');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), null, tag + ' 시험 보기 저장값 없이 기본 표지');
        assert.deepEqual({ flag: shape.flag, covers: shape.covers, reflections: shape.reflections }, { flag: true, covers: 2, reflections: 2 }, tag + ' 표지마다 반사 하나');
        assert.equal(shape.inCover, 0, tag + ' 표지 상자 안 글자·단추 요소 0개');
        assert.equal(shape.coverTitles, 0, tag + ' 표지 위 제목·띠 0개');
        assert.equal(shape.bars, 0, tag + ' 갈색 막대 0개');
        assert.deepEqual(shape.names, [1], tag + ' 제목은 반사 아래 한 번만');
        const m = await cardOf(video.id).evaluate((card) => {
          const cover = card.querySelector('.book-cover:not(.book-cover-reflection)'), img = cover.querySelector('.book-cover-media'), mirror = card.querySelector('.book-reflect .book-cover-media'), reflect = card.querySelector('.book-reflect');
          const a = cover.getBoundingClientRect(), b = img.getBoundingClientRect(), r = reflect.getBoundingClientRect();
          return { src: img.getAttribute('src'), mirror: mirror?.getAttribute('src'), fit: getComputedStyle(img).objectFit, fills: Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1, ratio: r.height / a.height, below: r.top >= a.bottom - 1, meta: [card.querySelector('.book-card-meta-title').textContent.trim(), card.querySelector('.book-card-meta-date .meta-full').textContent.trim()], short: (() => { const d = card.querySelector('.book-card-meta-date'), s = d.querySelector('.meta-short'); return { shown: !!s.getClientRects().length, text: s.textContent.trim(), fits: d.scrollWidth <= d.clientWidth + 1, full: !!d.querySelector('.meta-full').getClientRects().length && d.querySelector('.meta-full').getBoundingClientRect().width > 2 }; })(), metaTop: card.querySelector('.book-card-meta').getBoundingClientRect().top, reflectBottom: r.bottom };
        });
        assert.match(m.src, /\/vi\/AAAAAAAAAAA\/mqdefault\.jpg$/, tag + ' 자동 표지는 첫 영상 순간의 작은 썸네일 — ' + m.src);
        assert.equal(m.mirror, m.src, tag + ' 반사는 같은 그림 주소');
        assert.equal(m.fit, 'cover', tag + ' 가운데를 잘라 채운다');
        assert.equal(m.fills, true, tag + ' 썸네일이 표지 틀을 꽉 채운다');
        assert.equal(m.below, true, tag + ' 반사는 표지 아래');
        const want = width === 390 ? 0.25 : 1 / 3;
        assert.ok(Math.abs(m.ratio - want) < 0.03, tag + ' 반사 높이 비율 ' + m.ratio.toFixed(3) + ' (기대 ' + want.toFixed(3) + ')');
        assert.ok(m.metaTop >= m.reflectBottom - 1, tag + ' 글자 줄은 반사 아래');
        assert.equal(m.meta[0], '영상 표지 시험', tag + ' 첫 줄은 제목');
        assert.match(m.meta[1], /^3개 순간 · .+ 추가$/, tag + ' 둘째 줄은 순간 수와 날짜 — ' + m.meta[1]);
        // 휴대폰(520px 이하)은 짧은 글로 바꿔 잘리지 않게, 넓은 화면은 긴 글 그대로.
        if (width <= 520) {
          assert.equal(m.short.shown, true, tag + ' 휴대폰은 짧은 글');
          assert.match(m.short.text, /^3개 · .+$/, tag + ' 짧은 글 — ' + m.short.text);
          assert.equal(m.short.full, false, tag + ' 휴대폰에서 긴 글은 보이지 않는다(화면 읽기용으로만 남음)');
        } else assert.equal(m.short.shown, false, tag + ' 넓은 화면은 긴 글');
        assert.equal(m.short.fits, true, tag + ' 둘째 줄이 칸 안에 들어간다(잘림 없음)');
        assert.equal(await cardOf(plain.id).locator('.book-cover-media').count(), 0, tag + ' 영상 없는 책은 색 표지(반사도 색)');
        const counts = thumbs.reduce((acc, p) => (acc[p] = (acc[p] || 0) + 1, acc), {});
        assert.ok(Object.values(counts).every((n) => n === 1), tag + ' 같은 그림은 한 번만 받는다(반사 때문에 생기는 요청 0건) ' + JSON.stringify(counts));
        const coverSrcs = await frame.evaluate(() => [...document.querySelectorAll('#shelfRail .book-cover-media')].map((img) => img.getAttribute('src')));
        assert.ok(coverSrcs.length > 0 && coverSrcs.every((src) => /\/(mqdefault|mq[123])\.jpg$/.test(src)), tag + ' 표지 썸네일은 작은 크기만 ' + JSON.stringify(coverSrcs));
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'shelf-after-' + width + '-' + theme + '.png') });
        /* #2236: ⋯ 메뉴가 '이름·표지 바꾸기' 한 줄로 합쳐졌다 — 트리 관리 창에서 이름과 표지를 함께 고른다.
        휴대폰의 길게 누르기와 같은 표시(show-manage)는 이제 쌍이 늘 보이므로 쓰지 않는다. */
        const manage = cardOf(video.id).locator('[data-manage-id]');
        await manage.waitFor({ state: 'visible', timeout: 5000 });
        await manage.click();
        await frame.locator('#bookManageMenu').waitFor({ state: 'visible', timeout: 5000 });
        await frame.locator('#bookManageMenu [data-manage-tree]').click();
        const dialog = page.locator('#tree-manager');
        await dialog.waitFor({ state: 'visible', timeout: 10000 });
        const second = video.moments[2].id;
        await dialog.locator('.cover-method-option:has(input[name="coverMode"][value="moment"])').click();
        await dialog.locator('#tree-cover').selectOption(second);
        await dialog.locator('button[type="submit"]').click();
        await page.waitForFunction((id) => window.LT41?.tree && window.LT41.trees.find((t) => t.coverMomentId === id && t.coverMode === 'moment'), second, { timeout: 10000 });
        for (let i = 0; i < 50 && !writes.some((w) => w.includes('"coverMode":"moment"')); i += 1) await page.waitForTimeout(200);
        assert.ok(writes.some((w) => w.includes('"coverMode":"moment"') && w.includes('"coverMomentId":"' + second + '"')), tag + ' 고른 순간 표지가 저장 요청에 실린다');
        /* 저장이 끝나면 창이 스스로 닫힌다 — 서재 표지가 고른 순간의 그림으로 다시 그려진다. */
        await dialog.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
        await frame.waitForFunction((id) => !!document.querySelector('#shelfRail .book-card:has([data-book-id="' + id + '"]) .book-cover-media'), video.id, { timeout: 10000 });
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음(표지 바꾼 뒤)');
        // 책 안 입구도 시험 보기와 무관하게 기본 기능이다.
        await page.goto(origin + '/v41/?account=1#my/book?tree=' + video.id + '&moment=' + video.moments[1].id, { waitUntil: 'load' });
        await page.waitForFunction(() => { const f = [...document.querySelectorAll('#view, #view-next')].find((x) => !x.hidden && x.getClientRects().length); try { return !!f?.contentDocument?.querySelector('.moment-meta'); } catch { return false; } }, null, { timeout: 20000 });
        const bookMore = await page.evaluate(() => { const f = [...document.querySelectorAll('#view, #view-next')].find((x) => !x.hidden && x.getClientRects().length); return f.contentDocument.querySelectorAll('[data-moment-more]').length; });
        assert.ok(bookMore >= 1, tag + ' 책 순간 ⋯ 입구가 있다');
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
}
test('#2017 기본 썸네일 표지·반사·색 표지·표지 고르기 저장(390·1440 × 밤·정원)', { timeout: 300000 }, (t) => coverThumbRun(t, false));
test('#2017 시험 보기 끔 이후에도 기본 표지와 표지 고르기가 유지된다(390·1440 × 밤·정원)', { timeout: 300000 }, (t) => coverThumbRun(t, true));

// #2990: 소개를 켜 두어도 순간이 모자라 아직 둘러보기에 못 오른 트리는 서재에 '아직 안 보임'을,
// 실제로 목록에 나온 트리는 '둘러보기에 보임'을 그린다. 아직 안 보임은 누르는 단추가 아니다.
test('#2990 서재 표시 — 소개를 켰지만 순간이 모자란 트리는 아직 안 보임이다', async (t) => {
  if (skip) { if (REQUIRE) assert.fail(`화면 시험을 건너뛸 수 없습니다: ${skip}`); t.skip(skip); return; }
  const trees = books(2);
  const [pendingTree, listedTree] = trees;
  const discover = {
    [pendingTree.id]: { ok: true, treeId: pendingTree.id, discover: true, listed: false, pending: true },
    [listedTree.id]: { ok: true, treeId: listedTree.id, discover: true, listed: true, pending: false }
  };
  for (const { width, height } of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await withShelf(trees, { width, height, view: 'shelf', discover }, async ({ page, frame, errors }) => {
      await frame.locator('#shelfRail[data-lt-discover-batch="done"]').waitFor({ timeout: 9000 }).catch(() => {});
      await frame.waitForTimeout(400);
      const marks = await frame.evaluate(() => {
        const visibleText = el => {
          const full = el.querySelector('.mark-full'), short = el.querySelector('.mark-short');
          const fullShown = full && getComputedStyle(full).display !== 'none';
          const shortShown = short && getComputedStyle(short).display !== 'none';
          return ((fullShown ? full.textContent : '') + (shortShown ? short.textContent : '') + (!fullShown && !shortShown ? el.textContent : '')).trim();
        };
        const overlaps = (a, b) => !!a && !!b && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
        return [...document.querySelectorAll('#shelfRail .book-card')].map(card => {
          const pending = card.querySelector('.book-discover-mark.is-pending, .book-discover-inline.is-pending');
          const shown = card.querySelector('.book-discover-mark:not(.is-pending), .book-discover-inline:not(.is-pending), .book-discover');
          const mark = pending || shown;
          const r = mark?.getBoundingClientRect(), c = card.getBoundingClientRect();
          const t = card.querySelector('.book-card-meta-title')?.getBoundingClientRect();
          return {
            title: card.querySelector('.book-card-meta-title')?.textContent || '',
            pending: !!pending, shown: !!shown, buttons: card.querySelectorAll('.book-discover').length,
            tag: mark?.tagName || '', text: mark ? visibleText(mark) : '', aria: mark?.getAttribute('aria-label') || '',
            visible: !!(r && r.width > 0 && r.height > 0 && r.left >= c.left - 1 && r.right <= c.right + 1 && r.top >= c.top - 1 && r.bottom <= c.bottom + 1),
            titleOverlap: overlaps(r, t),
            font: mark ? parseFloat(getComputedStyle(mark).fontSize) : 0
          };
        });
      });
      const pending = marks.find(m => m.pending), shown = marks.find(m => m.shown);
      assert.ok(pending, width + ': 아직 안 보임 표시가 있다');
      assert.ok(shown, width + ': 둘러보기에 보임 표시가 있다');
      assert.equal(marks.filter(m => m.pending).length, 1, width + ': 아직 안 보임은 한 권에만');
      assert.equal(marks.filter(m => m.shown).length, 1, width + ': 보임도 한 권에만');
      assert.ok(pending.title.includes(pendingTree.title), width + ': 아직 안 보임은 소개만 켠 트리에 붙는다: ' + pending.title);
      assert.ok(shown.title.includes(listedTree.title), width + ': 보임은 목록에 나온 트리에 붙는다: ' + shown.title);
      assert.equal(pending.tag, 'SPAN', width + ': 아직 안 보임은 누르는 단추가 아니다');
      assert.equal(pending.buttons, 0, width + ': 아직 안 보임에는 누르는 단추가 겹치지 않는다');
      assert.match(pending.text, /아직/, width + ': 보이는 글자: ' + pending.text);
      assert.ok(pending.aria.includes(pendingTree.title), width + ': 읽기 이름에 트리 이름: ' + pending.aria);
      assert.ok(pending.aria.includes('순간 2개부터'), width + ': 읽기 이름에 순간 최소 수: ' + pending.aria);
      assert.equal(pending.visible, true, width + ': 아직 안 보임 표시가 카드 안에 보인다');
      assert.equal(pending.titleOverlap, false, width + ': 아직 안 보임 표시가 제목과 겹치지 않는다');
      assert.ok(pending.font >= 13, width + ': 글자 13px 이상: ' + pending.font);
      assert.deepEqual(errors, [], `${width}: 페이지 오류 없음`);
    });
  }
});
