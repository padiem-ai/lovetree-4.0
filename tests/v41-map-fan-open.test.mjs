import { listenOnSafePort } from './helpers/safe-port.mjs';
// #583 부채꼴 나무·'이 순간 열기' — 지도 화면 실브라우저 시험.
// 평평한 트리(첫 순간 하나에 25개가 이어진 모양, 대표 트리와 같다)에서 그물 보기가 묶음 칸으로
// 쪼개지 않고 한 고리에 펼쳐 겹침 0인지, 주소 약속(?open=<순간> — 셸이 #my/network?moment=…로
// 열 때 붙인다)으로 열면 그 순간이 고른 상태로 화면 가운데에 오는지 잰다.
// 크롬이 없는 곳에서는 건너뛰고, LT_MAP_FAN_REQUIRE=1(미리보기 검사)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flat26, flatN, chain10, mixed3x4, lt41Stub } from './helpers/map-shapes.mjs';
import { testBackNavigation } from './helpers/history-assert.mjs';
import { createTree, EMOTIONS, validateState } from '../public/v41/domain.mjs';
import { ownerSelectionRoute } from '../public/v41/selection-location.mjs';

const ROOT = path.resolve(process.env.LT_MAP_FAN_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_MAP_FAN_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 지도 부채꼴 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 지도 부채꼴 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
async function serve() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return server;
}
// 지도 한 장을 셸 없이 직접 연다(셸이 LT41로 넘기는 문맥을 같은 모양으로 심는다).
async function openMap(browser, base, { width, query = '' }) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 852 : 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  await ctx.addInitScript(({ stub }) => {
    try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.boardTheme', 'night'); } catch {}
    window.LT41 = stub;
  }, { stub: lt41Stub(flat26(), 'm01') });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/views/track56-network.html${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}
// 화면에 실제로 그린 점·이름표를 읽어 겹침·잘림을 잰다(단언은 화면 기준 — 배치 함수의 자기 평가가 아니다).
async function measure(page) {
  return page.evaluate(() => {
    const lt = window.__lt, box = lt.box(), dots = lt.dots(), labels = lt.labels();
    let dotOverlaps = 0;
    for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) {
      if (Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y) < dots[i].r + dots[j].r + 1) dotOverlaps++;
    }
    let labelOverlaps = 0, labelClipped = 0, labelOnDot = 0;
    for (let i = 0; i < labels.length; i++) {
      const a = labels[i].rect;
      if (a.l < box.x - 2 || a.r > box.x + box.w + 2 || a.t < box.y - 2 || a.b > box.y + box.h + 2) labelClipped++;
      if (dots.some(d => { const cx = Math.max(a.l, Math.min(d.x, a.r)), cy = Math.max(a.t, Math.min(d.y, a.b)); return Math.hypot(d.x - cx, d.y - cy) < d.r + 1; })) labelOnDot++;
      for (let j = i + 1; j < labels.length; j++) {
        const b = labels[j].rect;
        if (a.l < b.r + 2 && a.r > b.l - 2 && a.t < b.b + 2 && a.b > b.t - 2) labelOverlaps++;
      }
    }
    const outside = dots.filter(d => d.x < box.x || d.x > box.x + box.w || d.y < box.y || d.y > box.y + box.h).length;
    return { dots: dots.length, labels: labels.length, dotOverlaps, labelOverlaps, labelClipped, labelOnDot, outside, scale: lt.state.scale };
  });
}

test('#1825 순간 300개 작업공간에서 지도 전환의 첫 그림이 3초 안에 뜬다', { skip: REQUIRE ? false : skip, timeout: 60_000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const stamp = '2026-06-01T00:00:00.000Z';
  const titles = flat26().moments.map(moment => moment.title);
  const idOf = index => 'dense-moment-' + index;
  const count = 300;
  const moments = Array.from({ length: count }, (_, i) => ({
    id: idOf(i),
    parentId: i ? idOf(Math.floor((i - 1) / 4)) : null,
    links: [idOf((i + 7) % count), idOf((i + count - 7) % count)],
    title: titles[i % titles.length] + '에서 다시 보고 싶은 장면 ' + (i + 1),
    note: '그날의 무대와 이어 기억하고 싶은 장면을 남긴다.',
    relation: i ? '같은 노래를 다르게 부른 날' : '',
    emotion: EMOTIONS[i % EMOTIONS.length],
    date: new Date(Date.UTC(2021, 0, i + 1)).toISOString().slice(0, 10),
    url: 'https://www.youtube.com/watch?v=' + String(i).padStart(11, 'a'),
    startSeconds: i + 30,
    endSeconds: i + 60,
    createdAt: stamp,
  }));
  const state = validateState({
    version: 1,
    trees: [{ id: 'dense-tree', title: '공연의 기억', subject: '시험 공연', moments, createdAt: stamp, updatedAt: stamp }],
  });
  const subject = 'map-perf-test';
  const route = view => ownerSelectionRoute({ view, treeId: state.trees[0].id, momentId: moments[0].id });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const mode of ['network', 'tag', 'time']) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
      try {
        await context.addInitScript(view => localStorage.setItem('lt41.network.view', view), mode);
        await context.route('**/*', request => {
          const { origin, pathname } = new URL(request.request().url());
          if (origin !== base) return request.abort();
          if (pathname === '/api/workspace') return request.fulfill({ json: { revision: 1, savedAt: stamp, writeSubjectBound: true, state, subject } });
          if (pathname === '/api/account') return request.fulfill({ json: { ok: true, subject } });
          if (pathname.startsWith('/api/')) return request.fulfill({ json: { ok: true, items: [], shares: [] } });
          return request.continue();
        });
        const page = await context.newPage();
        await page.goto(base + '/v41/' + route('shelf'), { waitUntil: 'commit' });
        const shelf = await page.waitForFunction(() => performance.getEntriesByName('lt41-view-ready').at(-1)?.detail.view === 'shelf');
        await shelf.dispose();
        const start = await page.evaluate(hash => {
          const time = performance.now();
          setTimeout(() => { location.hash = hash; }, 0);
          return time;
        }, route('network'));
        const ready = await page.waitForFunction(({ start, count, mode }) => {
          const mark = performance.getEntriesByName('lt41-view-ready').at(-1);
          const frame = document.querySelector('#view:not([hidden])');
          return mark?.detail.view === 'network' && mark.startTime > start &&
            frame?.contentDocument?.body?.dataset.ltView === mode &&
            frame.contentWindow?.LTDEMO?.moments.length === count && mark.startTime - start;
        }, { start, count, mode }, { timeout: 30_000 });
        const ms = await ready.jsonValue();
        await ready.dispose();
        assert.ok(ms <= 3_000, '순간 300개 지도 ' + mode + ' 첫 그림 ' + Math.round(ms) + 'ms (상한 3000ms)');
      } finally {
        await context.close();
      }
    }
  } finally {
    try { await browser?.close(); }
    finally { await new Promise(resolve => server.close(resolve)); }
  }
});

test('평평한 26순간: 그물 보기가 한 고리(부채꼴)로 펼쳐 노드·이름표 겹침 0, 처음 보기는 화면에 맞게', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`CI에서는 지도 부채꼴 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const { ctx, page, errors } = await openMap(browser, base, { width });
      try {
        assert.deepEqual(errors, [], `페이지 오류 없이 떠야 한다(${width})`);
        const lt = await page.evaluate(() => ({ fan: window.__lt.fan(), mode: window.__lt.state.mode, selected: window.__lt.state.selected?.id || null }));
        assert.equal(lt.fan, true, `한 순간에 25개가 이어진 나무는 부채꼴 배치여야 한다(${width})`);
        assert.equal(lt.mode, 'OVERVIEW', `처음 보기는 전체 보기다(${width})`);
        const m = await measure(page);
        assert.equal(m.dots, 26, `순간 26개가 모두 그려져야 한다(${width})`);
        assert.equal(m.dotOverlaps, 0, `노드 겹침 0(${width})`);
        assert.equal(m.labelOverlaps, 0, `이름표 겹침 0(${width})`);
        assert.equal(m.labelClipped, 0, `이름표 잘림 0(${width})`);
        assert.equal(m.labelOnDot, 0, `이름표가 점 위에 겹치지 않는다(${width})`);
        assert.equal(m.outside, 0, `처음 보기에서 모든 순간이 화면 안이다(${width})`);
        assert.equal(m.scale, 1, `처음 보기는 화면에 맞게(배율 1)(${width})`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test("'이 순간 열기': ?open=<순간>으로 열면 그 순간이 고른 상태로 화면 가운데, 없으면 예전대로 전체 보기", { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`CI에서는 지도 부채꼴 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, errors } = await openMap(browser, base, { width: 1440, query: '?open=m13' });
    try {
      assert.deepEqual(errors, [], '페이지 오류 없이 떠야 한다');
      const st = await page.evaluate(() => ({
        selected: window.__lt.state.selected?.id || null,
        mode: window.__lt.state.mode,
        detailOpen: document.getElementById('detail').classList.contains('open'),
        box: window.__lt.box(),
        dot: window.__lt.dots().find(d => d.id === 'm13') || null
      }));
      assert.equal(st.selected, 'm13', '주소가 가리킨 순간이 고른 상태여야 한다');
      assert.equal(st.mode, 'MOMENT_FOCUS', '고른 순간에 맞춘 모드여야 한다');
      assert.equal(st.detailOpen, true, '고른 순간의 상세 판이 열려야 한다');
      assert.ok(st.dot, '고른 순간이 화면에 그려져야 한다');
      const cx = st.box.x + st.box.w / 2, cy = st.box.y + st.box.h / 2;
      assert.ok(Math.abs(st.dot.x - cx) <= 30 && Math.abs(st.dot.y - cy) <= 30, `고른 순간이 화면 가운데여야 한다 — 점 (${Math.round(st.dot.x)},${Math.round(st.dot.y)}) / 상자 가운데 (${Math.round(cx)},${Math.round(cy)})`);
    } finally { await ctx.close(); }
    // ?open=이 없으면 예전대로: 전체 보기(배율 1)로 뜨고 상세는 닫혀 있다.
    const plain = await openMap(browser, base, { width: 1440 });
    try {
      const st = await plain.page.evaluate(() => ({
        mode: window.__lt.state.mode, scale: window.__lt.state.scale,
        detailOpen: document.getElementById('detail').classList.contains('open'),
        selected: window.__lt.state.selected?.id || null
      }));
      assert.equal(st.mode, 'OVERVIEW', '그냥 열면 전체 보기다');
      assert.equal(st.scale, 1, '그냥 열면 화면에 맞게(배율 1)이다');
      assert.equal(st.detailOpen, false, '그냥 열면 상세 판은 닫혀 있다');
      assert.equal(st.selected, 'm01', '셸이 고른 순간(첫 순간)은 선택으로 남는다(예전 동작)');
    } finally { await plain.ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

// #952: 예전에 소스 글자(파일 문자열)를 보던 단정을 화면 결과로 바꾼 시험.
// ① 첫 로드에 안내가 흐려지지 않음 · ③ 연결 이유 툴팁(있는 이유/빈 이유) · 낭독기 속성 ·
// 눌린 보기 단추(계산된 색) · 오른쪽 진행 막대 숨김 · 키보드 이동·Enter 로 상세 판.
test('#366 지도 화면 결과: 안내 불투명·연결 이유 툴팁·눌린 보기 단추·진행 막대 숨김·키보드 이동', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 지도 부채꼴 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, errors } = await openMap(browser, base, { width: 1440 });
    try {
      assert.deepEqual(errors, [], '페이지 오류 없이 떠야 한다');

      // ① 첫 로드에 맨 위 한 줄 안내가 흐려지지 않는다(자동 맞춤이 안내를 덮지 않는다).
      const hero = await page.evaluate(() => {
        const el = document.querySelector('.hero');
        return { opacity: Number(getComputedStyle(el).opacity), dim: el.classList.contains('dim') };
      });
      assert.equal(hero.dim, false, '첫 로드에 안내가 흐려지지 않는다(dim 없음)');
      assert.ok(hero.opacity >= 0.9, `안내 불투명도 ${hero.opacity} ≥ 0.9`);

      // ③ 이유가 있는 순간에 올리면 그 이유가 뜨고, 이유가 비면 뜨지 않는다.
      const targets = await page.evaluate(() => {
        const lt = window.__lt;
        const reasonOf = (id) => {
          const e = lt.edges.find((x) => x.b === id && String(x.reason || '').trim());
          return e ? String(e.reason).trim() : '';
        };
        const dots = lt.dots();
        const withReason = dots.find((d) => d.id !== 'm01' && reasonOf(d.id));
        const without = dots.find((d) => !reasonOf(d.id));
        return {
          withReason: withReason ? { x: withReason.x, y: withReason.y, text: reasonOf(withReason.id) } : null,
          without: without ? { x: without.x, y: without.y } : null
        };
      });
      assert.ok(targets.withReason && targets.without, '이유가 있는 순간과 없는 순간이 모두 그려져 있다');
      const tip = () => page.evaluate(() => {
        const el = document.getElementById('edgeTip');
        return { text: (el.textContent || '').trim(), show: el.classList.contains('show') };
      });
      await page.mouse.move(targets.withReason.x, targets.withReason.y);
      await page.waitForTimeout(300);
      const shown = await tip();
      assert.equal(shown.show, true, '이유가 있는 순간에 올리면 툴팁이 뜬다');
      assert.equal(shown.text, targets.withReason.text, `툴팁이 그 연결 이유를 보여 준다 (${shown.text})`);
      await page.mouse.move(targets.without.x, targets.without.y);
      await page.waitForTimeout(300);
      assert.equal((await tip()).show, false, '이유가 비면 툴팁을 띄우지 않는다');

      // 낭독기: 툴팁은 상태 알림으로 읽히고(aria-hidden 아님), 캔버스가 초점·설명을 갖는다.
      const a11y = await page.evaluate(() => {
        const el = document.getElementById('edgeTip'), canvas = document.getElementById('stage');
        return {
          role: el.getAttribute('role'), live: el.getAttribute('aria-live'), hidden: el.getAttribute('aria-hidden'),
          described: canvas.getAttribute('aria-describedby'), tab: canvas.getAttribute('tabindex')
        };
      });
      assert.equal(a11y.role, 'status', '툴팁은 상태 알림');
      assert.equal(a11y.live, 'polite', '낭독기가 읽는다');
      assert.equal(a11y.hidden, null, 'aria-hidden 으로 숨기지 않는다');
      assert.deepEqual(String(a11y.described || '').split(/\s+/).filter(Boolean)[0], 'mapKbHint', '캔버스가 키보드 안내와 이어져 있다(내 트리에서는 옮기기 안내가 뒤에 붙는다)');
      assert.equal(a11y.tab, '0', '캔버스가 키보드 초점을 받는다');

      // 지금 고른 보기 단추는 색으로 구분되고, 오른쪽 진행 막대(빈 띠)는 보이지 않는다.
      const chrome = await page.evaluate(() => {
        const on = document.getElementById('viewNet'), off = document.getElementById('viewConc');
        return {
          pressed: on.getAttribute('aria-pressed'),
          onBg: getComputedStyle(on).backgroundColor, offBg: getComputedStyle(off).backgroundColor, onBorder: getComputedStyle(on).borderTopColor, offBorder: getComputedStyle(off).borderTopColor, onWidth: getComputedStyle(on).borderTopWidth, onInk: getComputedStyle(on).color,
          rail: getComputedStyle(document.querySelector('.progress-rail')).display
        };
      });
      assert.equal(chrome.pressed, 'true', '그물 보기가 눌린 상태');
      assert.equal(chrome.onBg, chrome.offBg, "보기 선택은 채움 없이 표시");
      assert.equal(chrome.onWidth, "1px");
      assert.equal(chrome.onBorder, chrome.onInk);
      assert.notEqual(chrome.onBorder, chrome.offBorder, "선택 테두리 구분");
      assert.equal(chrome.rail, 'none', '오른쪽 진행 막대는 숨긴다');

      // 누름(탭)으로 바로 고르면 그 이유를 고정(pinned)으로 띄운다 — 손을 떼고 조금 지나도 남는다.
      await page.mouse.move(targets.withReason.x, targets.withReason.y);
      await page.mouse.down();
      await page.mouse.up();
      await page.waitForTimeout(400);
      const pinned = await tip();
      assert.equal(pinned.show, true, '누름(탭)으로 고른 순간의 이유가 뜬다');
      assert.equal(pinned.text, targets.withReason.text);
      await page.waitForTimeout(3400);
      assert.equal((await tip()).show, false, '고정된 이유는 잠시 뒤 스스로 사라진다(3.2초)');

      // 키보드: 방향키로 고른 순간이 옮겨 가고, 길이 밝혀지고, Enter 로 상세 판이 열리고, Escape 로 닫는다.
      const before = await page.evaluate(() => window.__lt.state.selected?.id || null);
      await page.locator('#stage').focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
      const afterKey = await page.evaluate(() => ({ id: window.__lt.state.selected?.id || null, mode: window.__lt.state.mode }));
      assert.notEqual(afterKey.id, before, `방향키로 고른 순간이 옮겨 간다 (${before} → ${afterKey.id})`);
      assert.equal(afterKey.mode, 'MOMENT_FOCUS', '방향키로 고르면 그 순간에 맞춘다');
      assert.ok(await page.evaluate(() => window.__lt.state.pathEdges.size > 0), '방향키로 고른 순간까지 지나온 길이 밝혀진다');
      // 키보드로 초점을 받으면 테두리가 보인다(:focus-visible 규칙이 살아 있다).
      const ring = await page.evaluate(() => {
        const c = document.getElementById('stage');
        const cs = getComputedStyle(c);
        return { visible: c.matches(':focus-visible'), style: cs.outlineStyle, width: parseFloat(cs.outlineWidth) || 0 };
      });
      assert.equal(ring.visible, true, '키보드 초점이면 :focus-visible 이 맞는다');
      assert.equal(ring.style, 'solid', '초점 테두리가 보인다');
      assert.ok(ring.width >= 1, `초점 테두리 두께 ${ring.width}px`);
      // Home·End 는 처음/마지막 순간으로 간다.
      await page.keyboard.press('End');
      await page.waitForTimeout(250);
      const end = await page.evaluate(() => window.__lt.state.selected?.id || null);
      await page.keyboard.press('Home');
      await page.waitForTimeout(250);
      const home = await page.evaluate(() => window.__lt.state.selected?.id || null);
      assert.equal(home, 'm01', 'Home 은 첫 순간으로');
      assert.notEqual(end, home, 'End 는 마지막 순간으로');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.getElementById('detail').classList.contains('open')), true, 'Enter 로 상세 판이 열린다');
      // #951 ⑤: Esc는 먼저 열린 상세 판을 닫는다(초점은 누른 순간으로). 판이 닫힌 뒤의 Esc가 선택을 푼다.
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.getElementById('detail').classList.contains('open')), false, 'Escape 로 상세 판이 닫힌다');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      const afterEsc = await page.evaluate(() => ({
        id: window.__lt.state.selected?.id || null,
        mode: window.__lt.state.mode,
        tip: document.getElementById('edgeTip').classList.contains('show')
      }));
      assert.equal(afterEsc.id, null, 'Escape 로 고른 순간을 놓는다');
      assert.equal(afterEsc.mode, 'OVERVIEW', 'Escape 뒤에는 전체 보기');
      assert.equal(afterEsc.tip, false, 'Escape 로 툴팁도 닫힌다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); server.close(); }
});

test('#1378 지도 영상: 상세와 크게 보기 390·1440 × 밤·정원', {skip: REQUIRE ? false : skip, timeout: 180000}, async () => {
  if(skip) assert.fail(skip);
  const {inspectYoutubeIframe,countYoutubeAutoplay}=await import('./helpers/youtube-embed-audit.mjs');
  const shape=flat26(), url='https://youtu.be/dQw4w9WgXcQ';
  shape.moments[0].url=url;
  const server=await serve(), base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [390,1440]) for(const theme of ['night','garden']){
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
      const stub=lt41Stub(shape,'m01');delete stub.tree.demoData;stub.source='server';stub.writable=true;stub.owned=true;
      await ctx.addInitScript(({stub,theme})=>{
        localStorage.setItem('lt41.theme',theme);
        localStorage.setItem('lt41.boardTheme',theme==='garden'?'paper':'night');
        window.LT41=stub;
      },{stub,theme});
      await ctx.route('**/track56-network.html*',async r=>{const response=await r.fetch();await r.fulfill({response,body:(await response.text()).replace('<body>','<body data-member="in" data-record-source="server">')});});
      await ctx.route('**/i.ytimg.com/**',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#92829f"/></svg>'}));
      await ctx.route('**/www.youtube-nocookie.com/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<title>YouTube</title>'}));
      await ctx.route('**/api/youtube/oembed*',r=>r.fulfill({status:200,contentType:'application/json',body:'{"title":"영상"}'}));
      const page=await ctx.newPage();
      try{
        await page.goto(base+'/v41/views/track56-network.html?open=m01',{waitUntil:'load'});
        await page.waitForSelector('#detail.open',{timeout:20000});
        await page.waitForFunction(()=>!!document.querySelector('#detailPlayer .lt-media'),null,{timeout:10000});
        const capture=process.env.LT_MAP_YT_CAPTURE_DIR;
        if(capture){const fs=await import('node:fs');fs.mkdirSync(capture,{recursive:true});await page.screenshot({path:path.join(capture,'before-'+width+'-'+theme+'.png')});}
        const detail=page.locator('#detailPlayer'), play=detail.locator('.lt-media-toolbar button[data-lt-play]');
        assert.equal(await play.count(),1,'상세 썸네일 아래 재생 단추');
        const placement=await detail.evaluate(el=>{
          const poster=el.querySelector('.lt-yt-preview'),button=el.querySelector('.lt-media-toolbar button[data-lt-play]');
          if(!poster||!button)return null;
          const a=poster.getBoundingClientRect(),b=button.getBoundingClientRect();
          const expand=el.querySelector('button[data-lt-expand]'),c=expand?.getBoundingClientRect();
          return {overlays:poster.querySelectorAll('button,a,[role="button"]').length,
            text:poster.innerText.trim(),below:b.top>=a.bottom-.5,width:b.width,height:b.height,
            name:button.getAttribute('aria-label'),overlap:c?Math.max(0,Math.min(b.right,c.right)-Math.max(b.left,c.left))*Math.max(0,Math.min(b.bottom,c.bottom)-Math.max(b.top,c.top)):0};
        });
        assert.ok(placement,width+'/'+theme+': 위치 측정');
        assert.equal(placement.overlays,0,width+'/'+theme+': 썸네일 위 버튼 0');
        assert.equal(placement.text,'',width+'/'+theme+': 썸네일 위 글자 0');
        assert.equal(placement.below,true,width+'/'+theme+': 재생 단추가 썸네일 아래');
        assert.ok(placement.width>=44&&placement.height>=44,width+'/'+theme+': 누름 영역 44px');
        assert.equal(placement.name,'바로 재생',width+'/'+theme+': 화면 읽기 이름 유지');
        assert.equal(placement.overlap,0,width+'/'+theme+': 크게 보기와 겹침 0');
        assert.equal(await detail.locator('iframe').count(),0,'상세 초기 iframe 0');
        await play.focus();await play.press('Enter');
        await page.waitForSelector('#ltViewer.open',{timeout:8000});
        assert.equal(await detail.locator('iframe').count(),0,'상세 iframe 0');
        await page.waitForSelector('#viewerMedia iframe.lt-yt-frame',{timeout:10000});
        const iframe=page.locator('#viewerMedia iframe.lt-yt-frame');
        await iframe.scrollIntoViewIfNeeded();
        const m=await inspectYoutubeIframe(iframe);
        console.log('MAP_PLAYER',JSON.stringify({width,theme,w:m.width,h:m.height,blocked:m.blocked}));
        assert.equal(m.minimum200,true,width+'/'+theme+': 크기 '+m.width+'×'+m.height);
        assert.equal(m.blocked,0,width+'/'+theme+': 9지점 가림 '+m.blockers.join(','));
        assert.ok(await countYoutubeAutoplay(page)<=1,'자동재생 최대 1');
        if(capture)await page.screenshot({path:path.join(capture,'after-'+width+'-'+theme+'.png')});
        if(width===390)await page.locator('#closeViewer').click();
        else await page.keyboard.press('Escape');
        assert.equal(await page.locator('#ltViewer.open').count(),0,'창 닫힘');
        assert.equal(await page.locator('#viewerMedia iframe').count(),0,'닫은 뒤 iframe 0');
      }finally{await ctx.close();}
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
});

test('#1378 지도 영상: 임베드 차단 시 iframe 제거와 원본 링크', {skip: REQUIRE ? false : skip, timeout: 90000}, async () => {
  if(skip) assert.fail(skip);
  const shape=flat26(), url='https://youtu.be/dQw4w9WgXcQ';
  shape.moments[0].url=url;
  const server=await serve(),base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},reducedMotion:'reduce'});
  try{
    const stub=lt41Stub(shape,'m01');delete stub.tree.demoData;stub.source='server';stub.writable=true;
    await ctx.addInitScript(s=>{localStorage.setItem('lt41.theme','garden');localStorage.setItem('lt41.boardTheme','paper');window.LT41=s;},stub);
    await ctx.route('**/track56-network.html*',async r=>{const response=await r.fetch();await r.fulfill({response,body:(await response.text()).replace('<body>','<body data-member="in" data-record-source="server">')});});
    await ctx.route('**/i.ytimg.com/**',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"/>'}));
    await ctx.route('**/api/youtube/oembed*',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"youtube_embed_forbidden"}'}));
    await ctx.route('**/www.youtube-nocookie.com/**',r=>r.fulfill({status:200,contentType:'text/html',body:'<title>Video</title>'}));
    const page=await ctx.newPage();
    await page.goto(base+'/v41/views/track56-network.html?open=m01',{waitUntil:'load'});
    await page.waitForSelector('#detailPlayer [data-lt-play]',{timeout:20000});
    await page.locator('#detailPlayer [data-lt-play]').click({force:true});
    await page.waitForSelector('#viewerMedia .lt-media-noembed-link',{timeout:10000});
    assert.equal(await page.locator('#viewerMedia iframe').count(),0,'차단 뒤 iframe 제거');
    assert.equal(await page.locator('#viewerMedia .lt-media-noembed-link[href*="youtube.com"]').count(),1,'원본 링크 1개');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#viewerMedia iframe').count(),0,'닫은 뒤 iframe 0');
    assert.equal(await page.locator('#ltViewer.open').count(),0,'Esc로 닫힘');
  }finally{await ctx.close();await browser.close();await new Promise(r=>server.close(r));}
});

// #1298: 지도 영상 크게 보기 — 뒤로 가기 한 번으로 닫히고 상세 판은 그대로 남는다.
test('#1298 지도 영상 크게 보기 뒤로 가기: 창 닫힘·iframe 0·상세 판 유지(390·1440)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const tree = createTree({ subject: '시험', title: '시험 순간', date: '2026-11-20', emotion: '설렘', note: '', url: 'https://youtu.be/dQw4w9WgXcQ' }, '2026-11-20T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'no-preference' });
      try {
        await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/account**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"email":"measure@example.invalid","subject":"시험계정"}' }));
        await ctx.route('**/api/workspace**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }));
        await ctx.route('**/i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="1200" height="900" fill="#92829f"/></svg>' }));
        await ctx.route('**/www.youtube-nocookie.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>YouTube</title>' }));
        await ctx.route('**/api/youtube/oembed*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"title":"영상"}' }));
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
        await page.evaluate(() => document.querySelector('[data-view="track56-network.html"]').click());
        await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); try { return !!f && /track56-network/.test(f.contentWindow.location.href); } catch { return false; } }, null, { timeout: 20000 });
        const frame = await (await page.$('#view:not([hidden])')).contentFrame();
        await frame.waitForFunction(() => !!window.__lt?.selectMoment, null, { timeout: 20000 });
        await frame.evaluate(() => window.__lt.selectMoment(window.__lt.nodes.find(n => n.kind === 'moment'), true));
        await frame.waitForSelector('#detail.open', { timeout: 10000 });
        await frame.waitForFunction(() => !!document.querySelector('#detailPlayer .lt-media .lt-media-body'), null, { timeout: 10000 });
        await page.waitForTimeout(600);
        await testBackNavigation(page, { frame, recorded: true, panels: ['#ltViewer.open'], settleMs: 400, timeoutMs: 10000, action: async () => {
          await frame.evaluate(() => document.querySelector('#detailPlayer [data-lt-play]').click());
          await frame.waitForSelector('#ltViewer.open', { timeout: 8000 });
        } });
        const after = await frame.evaluate(() => ({ open: document.getElementById('ltViewer').classList.contains('open'), iframes: document.querySelectorAll('#viewerMedia iframe').length, detail: document.getElementById('detail').classList.contains('open') }));
        assert.equal(after.open, false, '뒤로 가기로 크게 보기가 닫힌다');
        assert.equal(after.iframes, 0, '뒤로 가기 뒤 iframe 0');
        assert.equal(after.detail, true, '상세 판은 그대로 열려 있다');
        console.log('MAP_BACK', width, JSON.stringify(after));
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});


// #1921 지도 코드 리뷰 7·8·53 — 묶음 단추·가지 끝 이어진 순간·두 손가락 확대·썸네일 60장 뒤.
// 지도 한 장을 셸 없이 연다(모양·폭·테마·터치를 고른다). 영상 썸네일 주소는 같은 작은 그림으로 답한다.
const PNG1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
async function openShape(browser, base, { shape, width, height = width === 390 ? 844 : 900, theme, query = '', touch = false, plate = '' }) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', hasTouch: touch });
  await ctx.route('**://i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: PNG1 }));
  await ctx.addInitScript(({ stub, theme, plate }) => {
    // plate 'none': 저장한 판 값이 없는 상태(기본값은 앱 테마를 따른다 — #853).
    try { localStorage.setItem('lt41.theme', theme); if (plate === 'none') localStorage.removeItem('lt41.boardTheme'); else localStorage.setItem('lt41.boardTheme', theme); localStorage.removeItem('lt41.network.view'); } catch {}
    window.LT41 = stub;
  }, { stub: lt41Stub(shape, 'm01'), theme, plate });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/views/track56-network.html${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, errors };
}
// 순간이 적은 사슬(첫 n개만) — 지도가 묶음 칸 없이 한 판에 모아 그리는(compact) 모양.
function chainOf(n) {
  const s = chain10(), keep = new Set(s.demo.slice(0, n).map(m => m.id));
  return { name: `chain${n}`, demo: s.demo.slice(0, n), moments: s.moments.slice(0, n), edges: s.edges.filter(e => keep.has(e.from) && keep.has(e.to)) };
}
// 영상 주소가 있는 순간 n개(셋씩 갈라지는 나무) — 썸네일 후보가 순간마다 하나씩 있다.
function videoTree(n) {
  const id = i => `v${String(i + 1).padStart(3, '0')}`;
  const demo = [], moments = [], edges = [];
  for (let i = 0; i < n; i++) {
    const url = `https://www.youtube.com/watch?v=${('k' + String(i).padStart(10, '0'))}`;
    const date = `2026.${String(1 + (i % 12)).padStart(2, '0')}.${String(1 + (i % 27)).padStart(2, '0')}`;
    const parentId = i ? id(Math.floor((i - 1) / 3)) : null;
    demo.push({ id: id(i), title: `영상 순간 ${i + 1}`, date, emotion: EMOTIONS[i % EMOTIONS.length], memo: '', first: i === 0, url });
    moments.push({ id: id(i), title: `영상 순간 ${i + 1}`, date, emotion: EMOTIONS[i % EMOTIONS.length], note: '', url, parentId });
    if (i) edges.push({ kind: 'parent', from: parentId, to: id(i), reason: '이어서 찾아봄' });
  }
  return { name: `video${n}`, demo, moments, edges };
}
const inBoxCount = page => page.evaluate(() => {
  const b = window.__lt.box(), d = window.__lt.dots();
  return { inside: d.filter(p => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h).length, total: d.length };
});
const COMBOS = [[390, 'night'], [390, 'garden'], [1440, 'night'], [1440, 'garden']];

test('#1921 7: 지도 아래 묶음 단추를 누르면 그 묶음의 순간이 화면 안에 보인다(빈 화면 0)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of COMBOS) for (const shape of [chainOf(4), flat26(), chain10()]) {
      const { ctx, page, errors } = await openShape(browser, base, { shape, width, theme });
      try {
        const chips = await page.locator('#mobileRibbon button[data-i]').count();
        assert.ok(chips >= 1, `${shape.name} ${width} ${theme}: 묶음 단추가 있다`);
        // 묶음 칸 없이 한 판에 모은 지도(chain4)·한 고리로 펼친 부채꼴(flat26)·묶음 칸 지도(chain10) 모두
        // 묶음 단추를 누르면 그 묶음의 순간이 모두 지도 상자 안에 보인다.
        for (let i = 0; i < chips; i++) {
          await page.evaluate(k => document.querySelectorAll('#mobileRibbon button[data-i]')[k].click(), i);
          await page.waitForTimeout(250);
          const c = await inBoxCount(page);
          const m = await page.evaluate(() => {
            const lt = window.__lt, b = lt.box(), want = new Set(lt.nodes.filter(n => n.kind === 'moment' && n.cluster === lt.state.mobileCluster).map(n => n.id));
            const shown = lt.dots().filter(d => want.has(d.id));
            return { want: want.size, shown: shown.length, inside: shown.filter(p => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h).length };
          });
          assert.ok(c.inside > 0, `${shape.name} ${width} ${theme}: ${i + 1}묶음을 누른 뒤 화면 안 점 ${c.inside}/${c.total}`);
          assert.ok(m.want > 0 && m.shown > 0 && m.inside === m.shown, `${shape.name} ${width} ${theme}: ${i + 1}묶음 순간 ${m.want}개 중 그린 ${m.shown}개, 상자 안 ${m.inside}개`);
        }
        console.log('MAP_1921_CLUSTER', shape.name, width, theme, 'chips', chips);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#1921 8: 가지 끝 순간 상세의 이어진 순간은 앞 순간이고 자기 자신이 아니다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of COMBOS) for (const [shape, open, want] of [[chain10(), 'm10', ['m09']], [chain10(), 'm05', ['m06']], [mixed3x4(), 'm13', ['m12']]]) {
      const { ctx, page, errors } = await openShape(browser, base, { shape, width, theme, query: `?open=${open}` });
      try {
        await page.waitForSelector('#detail.open', { timeout: 10000 });
        const ids = await page.evaluate(() => [...document.querySelectorAll('#dConn .connCard')].map(b => b.dataset.id));
        assert.ok(!ids.includes(open), `${shape.name} ${open} ${width} ${theme}: 이어진 순간에 자기 자신(${ids.join(',')})`);
        assert.deepEqual(ids, want, `${shape.name} ${open} ${width} ${theme}: 이어진 순간`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#1921 53: 지도는 두 손가락으로 벌리면 커지고 오므리면 작아진다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of COMBOS) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: chain10(), width, theme, touch: true });
      try {
        const cdp = await ctx.newCDPSession(page);
        const b = await page.evaluate(() => window.__lt.box());
        const cx = Math.round(b.x + b.w / 2), cy = Math.round(b.y + b.h / 2);
        const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
        const pinch = async (from, to) => {
          await touch('touchStart', [[cx - from, cy], [cx + from, cy]]);
          for (let k = 1; k <= 8; k++) { const d = from + (to - from) * k / 8; await touch('touchMove', [[cx - d, cy], [cx + d, cy]]); }
          await touch('touchEnd', []);
          await page.waitForTimeout(200);
          return page.evaluate(() => window.__lt.state.scale);
        };
        const s0 = await page.evaluate(() => window.__lt.state.scale);
        const s1 = await pinch(30, 90);
        assert.ok(s1 > s0 * 1.5, `${width} ${theme}: 벌린 뒤 배율 ${s0} → ${s1}`);
        const s2 = await pinch(90, 45);
        assert.ok(s2 < s1 * 0.8, `${width} ${theme}: 오므린 뒤 배율 ${s1} → ${s2}`);
        // 두 손가락 확대는 누르기가 아니다 — 확대 뒤 상세 판이 열리지 않는다.
        assert.equal(await page.locator('#detail.open').count(), 0, `${width} ${theme}: 두 손가락 확대가 순간을 골랐다`);
        console.log('MAP_1921_PINCH', width, theme, s0, s1, s2);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#1921 53: 썸네일을 60장 읽은 뒤에도 새로 고른 순간에 썸네일이 붙는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of COMBOS) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: videoTree(90), width, theme });
      try {
        // 화면에 한 번에 그리는 썸네일은 60장을 넘지 않는다(그대로 지키는 약속).
        await page.waitForTimeout(800);
        const first = await page.evaluate(() => window.__lt.dots().filter(d => d.thumb).length);
        assert.ok(first <= 60, `${width} ${theme}: 한 번에 썸네일 ${first}장(60장 이하)`);
        // 썸네일을 60장 넘게 부른 뒤(배율을 바꿔 가며 지도 곳곳을 본다), 아직 썸네일이 없던 순간을 골라 가운데에 둔다.
        await page.evaluate(async () => {
          const lt = window.__lt, ms = lt.nodes.filter(n => n.kind === 'moment');
          for (let i = 0; i < ms.length; i += 6) { lt.selectMoment(ms[i], true); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); }
        });
        await page.waitForTimeout(400);
        const target = await page.evaluate(() => {
          const shown = new Map(window.__lt.dots().map(d => [d.id, d.thumb]));
          return window.__lt.nodes.filter(n => n.kind === 'moment' && shown.get(n.id) !== true).map(n => n.id).pop();
        });
        assert.ok(target, `${width} ${theme}: 썸네일이 없는 순간을 찾지 못했다`);
        await page.evaluate(id => window.__lt.selectMoment(window.__lt.nodes.find(n => n.id === id), true), target);
        const ok = await page.waitForFunction(id => window.__lt.dots().find(d => d.id === id)?.thumb === true, target, { timeout: 6000 }).then(() => true, () => false);
        const now = await page.evaluate(() => window.__lt.dots().filter(d => d.thumb).length);
        console.log('MAP_1921_THUMB', width, theme, 'first', first, 'target', target, ok, 'now', now);
        assert.ok(ok, `${width} ${theme}: 새로 고른 ${target}에 썸네일이 붙지 않았다`);
        assert.ok(now <= 60, `${width} ${theme}: 한 번에 썸네일 ${now}장(60장 이하)`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

// ── #2241 지도 정리(처음 모든 점 보임·위 도구 줄 단추·밤 바탕·한 줄 이름표·빈 안내 판) · #2121 마지막 순간 · #1655 −/＋·60순간 점 여유 ──
// 값은 눈이 아니라 화면에 그려진 점·이름표 좌표와 실제 단추 사각형으로 잰다(__lt가 그 좌표를 그대로 내준다).
const snapMap = page => page.evaluate(() => {
  const lt = window.__lt, box = lt.box(), vw = innerWidth, vh = innerHeight, dots = lt.dots(), labels = lt.labels();
  const order = [...window.LTDEMO.moments].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
  const lastId = order[order.length - 1]?.id;
  const card = document.getElementById('tagEmpty');
  const cardRect = card && !card.hidden && getComputedStyle(card).display !== 'none' ? card.getBoundingClientRect() : null;
  const c = document.getElementById('stage'), px = c.getContext('2d').getImageData(6, c.height - 6, 1, 1).data;
  return {
    view: lt.state.view, scale: lt.state.scale, box, vw, vh, lastId, first: lt.FIRST.id,
    dots: dots.map(d => ({ id: d.id, x: d.x, y: d.y, r: d.r })),
    labels: labels.map(l => ({ id: l.id, text: l.text, l: l.rect.l, r: l.rect.r, t: l.rect.t, b: l.rect.b })),
    card: cardRect ? { l: cardRect.left, r: cardRect.right, t: cardRect.top, b: cardRect.bottom } : null,
    lum: Math.round(0.2126 * px[0] + 0.7152 * px[1] + 0.0722 * px[2])
  };
});
const insideBox = (d, box, pad = 0) => d.x - pad >= box.x - 0.5 && d.x + pad <= box.x + box.w + 0.5 && d.y - pad >= box.y - 0.5 && d.y + pad <= box.y + box.h + 0.5;
const minDotGap = dots => {
  let gap = Infinity;
  for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) gap = Math.min(gap, Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y) - dots[i].r - dots[j].r);
  return gap;
};
const overlapPairs = labels => {
  let n = 0;
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
    const a = labels[i], b = labels[j];
    if (a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1) n++;
  }
  return n;
};
// 한 줄(같은 높이)에 놓인 점들을 잇는 선 위에 이름표가 얹히면 센다.
const labelsOnAxis = (labels, dots) => {
  const rows = new Map();
  for (const d of dots) { const k = Math.round(d.y / 3); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(d); }
  let n = 0;
  for (const row of rows.values()) {
    if (row.length < 2) continue;
    const y = row.reduce((s, d) => s + d.y, 0) / row.length, x0 = Math.min(...row.map(d => d.x)), x1 = Math.max(...row.map(d => d.x));
    for (const l of labels) if (l.l < x1 && l.r > x0 && l.t < y + 2 && l.b > y - 2) n++;
  }
  return n;
};
const clickById = (page, id) => page.evaluate(i => document.getElementById(i)?.click(), id);

// 대표 확인(12-06): 처음 열 때는 모든 점이 먼저 보여야 한다 — '순간 30개 넘으면 1.5배로 열기'·'점 사이 36px 배율로 열기'는 뺐다.
// 예전 기대값 시험(처음 배율 ≥1.35·화면 밖 점 허용)은 이 기준으로 바꾼다: 기준 변경이며 약화가 아니다(확대는 손님이 −/＋로 한다).
// #2546(12-11 개정, 대표 확인): 휴대폰도 같다 — 첫 맞춤은 배율 1로 모든 점을 영역 안에 맞추고, 44px 간격은 점을 누르거나 잇기를 켤 때 확대가 맡는다.
test('#2241 1·#1655 2: 처음 열 때 모든 점이 판 안에 온전하다(이어진 길·묶음·시간 순 × 순간 12·60 × 390·1440), 점 사이 여유 2px 이상, 크기를 바꿔도', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme, n] of [[390, 'night', 12], [390, 'night', 60], [1440, 'night', 12], [1440, 'night', 60], [390, 'garden', 60], [1440, 'garden', 60]]) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: flatN(n), width, theme });
      try {
        for (const [view, button] of [['network', null], ['tag', 'viewConc'], ['time', 'viewGraph']]) {
          if (button) { await clickById(page, button); await page.waitForTimeout(350); }
          const s = await snapMap(page), tag = `${width} ${theme} 순간 ${n} ${view}`;
          assert.equal(s.view, view, `${tag}: 보기`);
          assert.equal(s.scale, 1, `${tag}: 처음 배율은 맞춤(1)`);
          assert.equal(s.dots.length, n, `${tag}: 점 ${n}개가 모두 그려진다`);
          const out = s.dots.filter(d => !insideBox(d, s.box, d.r));
          assert.equal(out.length, 0, `${tag}: 점이 판 밖으로 나가지 않는다(${out.length}개 밖)`);
          assert.ok(minDotGap(s.dots) >= 2, `${tag}: 점 사이 여유 ≥2px (${minDotGap(s.dots).toFixed(1)})`);
          assert.equal(overlapPairs(s.labels), 0, `${tag}: 이름표끼리 겹침 0`);
        }
        if (n === 60 && theme === 'night') {
          await clickById(page, 'viewNet');
          await page.setViewportSize({ width: width === 390 ? 360 : 1200, height: width === 390 ? 780 : 800 });
          await page.waitForTimeout(500);
          const s = await snapMap(page);
          assert.equal(s.scale, 1, `${width} 순간 60: 크기를 바꾼 뒤에도 맞춤`);
          assert.equal(s.dots.filter(d => !insideBox(d, s.box, d.r)).length, 0, `${width} 순간 60: 크기를 바꾼 뒤에도 모든 점이 판 안`);
        }
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

// 작은 그물형(순간 3)도 처음엔 맞춤 그대로다 — 확대 시안에서 '상자를 채우게 키우기'를 넣었다가 대표 확인으로 뺐다(오른쪽 요약 판 #2165와 겹침).
test('#2241 1: 작은 그물형(순간 3·≤8)도 처음엔 맞춤 그대로, 화면 크기를 바꿔도 맞춤', { skip: REQUIRE ? false : skip, timeout: 60000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: flatN(3), width, theme: 'night' });
      try {
        const s = await snapMap(page);
        assert.equal(s.scale, 1, width + ' 순간 3: 처음 배율은 맞춤(1)');
        assert.equal(s.dots.length, 3, width + ' 순간 3: 점 3개가 모두 그려진다');
        assert.equal(s.dots.filter(d => !insideBox(d, s.box, d.r)).length, 0, width + ' 순간 3: 모든 점이 판 안');
        assert.equal(s.labels.length, 3, width + ' 순간 3: 이름표 3개가 모두 붙는다');
        if (width === 1440) {
          await page.setViewportSize({ width: 1200, height: 800 });
          await page.waitForTimeout(400);
          const r = await snapMap(page);
          assert.equal(r.scale, 1, '크기를 바꾼 뒤에도 맞춤');
          assert.equal(r.dots.filter(d => !insideBox(d, r.box, d.r)).length, 0, '크기를 바꾼 뒤에도 모든 점이 판 안');
        }
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2241 4·5·#2121: 시간 순·묶음(태그 없음) 보기에서 이름표가 줄 위에 얹히거나 겹치지 않고, 빈 안내 판은 점 줄 위에 앉으며, 마지막 순간이 판 안에 온전하다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'night'], [2560, 1216, 'night'], [1440, 900, 'garden']]) {
      for (const shape of [flatN(12, { longLast: true }), flatN(60, { longLast: true })]) {
        const { ctx, page, errors } = await openShape(browser, base, { shape, width, height, theme, plate: 'none' });
        try {
          for (const [view, button] of [['time', 'viewGraph'], ['tag', 'viewConc']]) {
            await clickById(page, button);
            await page.waitForTimeout(350);
            for (const state of ['처음 모습', '⤢ 맞춤']) {
              if (state === '⤢ 맞춤') { await clickById(page, 'overviewBtn'); await page.waitForTimeout(250); }
              const s = await snapMap(page), tag = `${width}×${height} ${theme} ${shape.name} ${view} ${state}`;
              assert.equal(s.view, view, `${tag}: 보기 전환`);
              assert.equal(overlapPairs(s.labels), 0, `${tag}: 이름표끼리 겹침 0`);
              assert.equal(labelsOnAxis(s.labels, s.dots), 0, `${tag}: 이름표가 점을 잇는 줄 위에 얹히지 않는다`);
              assert.equal(s.labels.filter(l => l.l < -0.5 || l.r > s.vw + 0.5 || l.t < 0 || l.b > s.vh).length, 0, `${tag}: 이름표가 화면 밖으로 잘리지 않는다`);
              if (view === 'tag') {
                assert.ok(s.card, `${tag}: 태그 없음 안내 판이 보인다`);
                assert.ok(s.card.l >= 0 && s.card.r <= s.vw && s.card.t >= 0 && s.card.b <= s.vh, `${tag}: 안내 판이 화면 안`);
                // #2290 후속: 폰 폭 60개에서도 안내 판이 점·이름표를 덮지 않는다(자리 검사가 이름표도 본다).
                const hit = s.dots.filter(d => d.x + d.r > s.card.l && d.x - d.r < s.card.r && d.y + d.r > s.card.t && d.y - d.r < s.card.b);
                assert.equal(hit.length, 0, `${tag}: 안내 판이 순간 점을 덮지 않는다(${hit.length}개)`);
                const cover = s.labels.filter(l => l.l < s.card.r && l.r > s.card.l && l.t < s.card.b && l.b > s.card.t);
                assert.equal(cover.length, 0, `${tag}: 안내 판이 이름표를 덮지 않는다(${cover.map(l => l.text).join(' / ')})`);
                const lineY = Math.min(...s.dots.map(d => d.y));
                if (!(width === 390 && shape.moments.length > 12)) assert.ok(s.card.b <= lineY - 24, `${tag}: 안내 판 아래 끝(${Math.round(s.card.b)})이 점 줄(${Math.round(lineY)}) 위에 있다`);
              }
              // #2121: 처음 모습도 맞춤 그대로다 — 점 줄 전체(좁으면 timeLayout이 줄을 꺾는다)와 마지막 순간이 판 안에 온전하다.
              assert.equal(s.scale, 1, `${tag}: 배율 1(처음엔 맞춤)`);
              const last = s.dots.find(d => d.id === s.lastId);
              assert.ok(last && insideBox(last, s.box, last.r + 2), `${tag}: 마지막 순간 점이 판 안에 온전하다`);
              assert.equal(s.dots.filter(d => !insideBox(d, s.box, d.r)).length, 0, `${tag}: 모든 점이 판 안에 온전하다 (${s.dots.length}개)`);
              // 긴 제목의 마지막 이름표는 좁은 폭(390)에서 이웃 이름표와 자리를 다투면 빠질 수 있다 — 넓은 화면에서는 붙는다.
              if (view === 'time' && width >= 700 && shape.moments.length <= 12) assert.ok(s.labels.some(l => l.id === s.lastId), `${tag}: 순간 12개면 마지막 순간 이름표도 붙는다`);
            }
          }
        } finally { await ctx.close(); }
        assert.deepEqual(errors, []);
      }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2290 후속: 1440 정원·밤 60 그물에서 이름표가 점에서 8px 이내이고 선에서 6px 이상 떨어지며 대표 이름표가 붙는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['garden', 'night']) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: flatN(60), width: 1440, theme });
      try {
        const m = await page.evaluate(() => {
          const lt = window.__lt, dots = lt.dots(), labels = lt.labels(), segs = lt.edgeSegments();
          const byId = new Map(dots.map(d => [d.id, d]));
          const ptRect = (r, x, y) => Math.hypot(x - Math.max(r.l, Math.min(x, r.r)), y - Math.max(r.t, Math.min(y, r.b)));
          const ptSeg = (px, py, a, b) => {
            const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2));
            return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
          };
          const crosses = (r, e) => {
            const pad = e.pad ?? 3;
            let lo = 0, hi = 1;
            const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
            for (const [start, delta, min, max] of [[e.a.x, dx, r.l - pad, r.r + pad], [e.a.y, dy, r.t - pad, r.b + pad]]) {
              if (!delta) { if (start < min || start > max) return false; continue; }
              const t1 = (min - start) / delta, t2 = (max - start) / delta;
              lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2));
              if (lo > hi) return false;
            }
            return true;
          };
          const bad = [];
          const textOf = {};
          for (const l of labels) {
            textOf[l.id] = l.text;
            // #2546 PC: 뿌리 이름표는 뿌리 점 위·아래 바로 옆에 붙이는 자리라 점거리 8px·선거리 측정에서 뿌리만 뺀다(바탕 알약이 선을 가린다).
            if (l.id === lt.FIRST.id) continue;
            const d = byId.get(l.id);
            if (!d) continue;
            const r = l.rect;
            const dist = ptRect(r, d.x, d.y) - d.r;
            let minSeg = Infinity;
            for (const e of segs) {
              const sd = crosses(r, e) ? 0 : Math.min(ptRect(r, e.a.x, e.a.y), ptRect(r, e.b.x, e.b.y),
                ptSeg(r.l, r.t, e.a, e.b), ptSeg(r.r, r.t, e.a, e.b), ptSeg(r.l, r.b, e.a, e.b), ptSeg(r.r, r.b, e.a, e.b));
              if (sd < minSeg) minSeg = sd;
            }
            if (dist > 8.5 || minSeg < 6) bad.push(`${l.id}(${l.text}) 점거리 ${dist.toFixed(1)} 선거리 ${minSeg.toFixed(1)}`);
          }
          return { bad, textOf, scale: lt.state.scale };
        });
        const tag = `1440 ${theme} 순간 60 그물`;
        assert.equal(m.scale, 1, `${tag}: 맞춤 상태`);
        assert.deepEqual(m.bad, [], `${tag}: 이름표가 점에서 떨어지거나 선에 걸리지 않는다: ${m.bad.join(' / ')}`);
        assert.equal(m.textOf.m47, '순간 47 이름이 조금 긴 제목', `${tag}: 대표 순간 47 이름표가 전체로 붙는다`);
        assert.equal(m.textOf.m17, '콘서트 전날 메모', `${tag}: 대표 순간 17 이름표가 전체로 붙는다`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2290 후속: 390 셸 묶음 60에서 안내 띠·안내 판·+ 단추가 서로, 그리고 점과 겹치지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const stamp = '2026-06-01T00:00:00.000Z';
    const moments = flatN(60).moments.map((m, i) => ({
      id: m.id, parentId: m.parentId, links: [], title: m.title, note: m.note || '',
      relation: i ? '이어서 찾아봄' : '', emotion: m.emotion,
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      url: '', startSeconds: i * 10, endSeconds: i * 10 + 30, createdAt: stamp
    }));
    const shellState = validateState({ version: 1, trees: [{ id: 'repro-tree', title: '공연의 기억', subject: '시험 공연', moments, createdAt: stamp, updatedAt: stamp }] });
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', locale: 'ko-KR', serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.boardTheme', 'night'); } catch {} });
    await ctx.route('**/*', request => {
      const { origin, pathname } = new URL(request.request().url());
      if (origin !== base) return request.abort();
      if (pathname === '/api/workspace') return request.fulfill({ json: { revision: 1, savedAt: stamp, writeSubjectBound: true, state: shellState, subject: 'repro' } });
      if (pathname === '/api/account') return request.fulfill({ json: { ok: true, subject: 'repro' } });
      if (pathname.startsWith('/api/')) return request.fulfill({ json: { ok: true, items: [], shares: [] } });
      return request.continue();
    });
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e.message || e)));
    try {
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
      await page.evaluate(() => document.querySelector('[data-view="track56-network.html"]')?.click());
      await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); try { return !!f && /track56-network/.test(f.contentWindow.location.href); } catch { return false; } }, null, { timeout: 20000 });
      const frameEl = await page.$('#view:not([hidden])');
      const frame = await frameEl.contentFrame();
      await frame.waitForFunction(() => !!window.__lt?.dots?.().length, null, { timeout: 20000 });
      await frame.evaluate(() => document.getElementById('viewConc')?.click());
      await frame.waitForTimeout(500);
      const m = await page.evaluate(() => {
        const f = document.querySelector('#view:not([hidden])');
        const fr = f.getBoundingClientRect(), cs = getComputedStyle(f);
        const ox = fr.left + f.clientLeft + parseFloat(cs.paddingLeft), oy = fr.top + f.clientTop + parseFloat(cs.paddingTop);
        const fw = f.contentWindow, lt = fw.__lt;
        const dots = lt.dots().map(d => ({ id: d.id, x: ox + d.x, y: oy + d.y, r: d.r }));
        const rectOf = el => {
          if (!el) return null;
          const r = el.getBoundingClientRect(), s = getComputedStyle(el);
          return s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0 || r.width === 0
            ? null : { l: ox + r.left, t: oy + r.top, r: ox + r.right, b: oy + r.bottom };
        };
        const fabEl = document.getElementById('mobile-add');
        const fabR = fabEl ? fabEl.getBoundingClientRect() : null;
        const fab = fabR && fabR.width > 0 && getComputedStyle(fabEl).display !== 'none' ? { l: fabR.left, t: fabR.top, r: fabR.right, b: fabR.bottom } : null;
        const toast = rectOf(fw.document.getElementById('toast'));
        const panel = rectOf(fw.document.getElementById('tagEmpty'));
        const overlap = (a, b) => !!(a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t);
        const dotHit = rect => rect ? dots.filter(d => d.x + d.r > rect.l && d.x - d.r < rect.r && d.y + d.r > rect.t && d.y - d.r < rect.b).map(d => d.id) : [];
        return {
          view: lt.state.view, fab, toast, panel,
          toastPanel: overlap(toast, panel), fabPanel: overlap(fab, panel),
          fabDots: dotHit(fab), toastDots: dotHit(toast), panelDots: dotHit(panel)
        };
      });
      assert.equal(m.view, 'tag', '묶음 보기 상태');
      assert.ok(m.panel, '안내 판이 보인다');
      assert.ok(m.fab, '+ 단추가 보인다');
      assert.equal(m.toastPanel, false, '안내 띠가 안내 판과 겹치지 않는다');
      assert.equal(m.fabPanel, false, '+ 단추가 안내 판과 겹치지 않는다');
      assert.deepEqual(m.fabDots, [], `+ 단추가 점을 덮지 않는다(${m.fabDots.join(',')})`);
      assert.deepEqual(m.toastDots, [], `안내 띠가 점을 덮지 않는다(${m.toastDots.join(',')})`);
      assert.deepEqual(m.panelDots, [], `안내 판이 점을 덮지 않는다(${m.panelDots.join(',')})`);
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2290 후속: 좁은 화면에서도 아래 줄 첫 단추는 보이고 …만 남지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    // 긴 묶음 이름: 첫 단추가 더보기 폭까지 합하면 넘치지만 단추 하나로는 들어가는 너비(200px)에서 잰다.
    const shape = flatN(60);
    for (const m of [...shape.moments, ...shape.demo]) m.emotion = '아주긴묶음입니다';
    const { ctx, page, errors } = await openShape(browser, base, { shape, width: 200, height: 844, theme: 'night' });
    try {
      const m = await page.evaluate(() => {
        const rib = document.getElementById('mobileRibbon');
        const chips = [...document.querySelectorAll('#mobileRibbon > button[data-i]')].map(b => b.textContent);
        const more = document.querySelector('#mobileRibbon .ribbon-more');
        return {
          ribbonHidden: rib?.hidden, chips,
          moreHidden: more?.hidden,
          firstWidth: rib?.querySelector('button[data-i]')?.offsetWidth || 0
        };
      });
      assert.ok(m.chips.length >= 1, `아래 줄에 보이는 단추가 최소 하나 있다(${JSON.stringify(m)})`);
      assert.equal(m.ribbonHidden, false, '아래 줄이 숨겨지지 않는다');
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2290 후속: 844×390 셸 지도에서 배경 단추와 넘침 단추가 구분되고, 390에서도 확대가 된다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const stamp = '2026-06-01T00:00:00.000Z';
    const shape = flatN(60);
    const moments = shape.moments.map((m, i) => ({
      id: m.id, parentId: m.parentId, links: [], title: m.title, note: m.note || '',
      relation: i ? '이어서 찾아봄' : '', emotion: m.emotion,
      date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
      url: '', startSeconds: i * 10, endSeconds: i * 10 + 30, createdAt: stamp
    }));
    const shellState = validateState({ version: 1, trees: [{ id: 'repro-tree', title: '공연의 기억', subject: '시험 공연', moments, createdAt: stamp, updatedAt: stamp }] });
    async function openShellMap(width, height) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR', serviceWorkers: 'block' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.boardTheme', 'night'); } catch {} });
      await ctx.route('**/*', request => {
        const { origin, pathname } = new URL(request.request().url());
        if (origin !== base) return request.abort();
        if (pathname === '/api/workspace') return request.fulfill({ json: { revision: 1, savedAt: stamp, writeSubjectBound: true, state: shellState, subject: 'repro' } });
        if (pathname === '/api/account') return request.fulfill({ json: { ok: true, subject: 'repro' } });
        if (pathname.startsWith('/api/')) return request.fulfill({ json: { ok: true, items: [], shares: [] } });
        return request.continue();
      });
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', e => errors.push(String(e.message || e)));
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
      await page.evaluate(() => document.querySelector('[data-view="track56-network.html"]')?.click());
      await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); try { return !!f && /track56-network/.test(f.contentWindow.location.href); } catch { return false; } }, null, { timeout: 20000 });
      const frame = await (await page.$('#view:not([hidden])')).contentFrame();
      await frame.waitForFunction(() => !!window.__lt?.dots?.().length, null, { timeout: 20000 });
      await frame.waitForTimeout(400);
      return { ctx, page, frame, errors };
    }
    {
      const { ctx, frame, errors } = await openShellMap(844, 390);
      try {
        const m = await frame.evaluate(() => {
          const vis = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
          const bg = document.getElementById('netBgBtn'), more = document.querySelector('.lt-toolbar-more');
          return { bgText: bg?.textContent.trim(), bgVisible: vis(bg), moreText: more?.textContent.trim(), moreVisible: vis(more) };
        });
        assert.equal(m.bgText, '배경', '배경 메뉴 단추는 글자로 구분된다');
        assert.equal(m.moreText, '…', '넘침 단추는 …이다');
        assert.equal(m.moreVisible, true, '넘침 단추가 보인다');
        // 두 단추가 나란히 보일 때는 배경 단추 글자가 …와 구분되고, 배경 단추가 메뉴에 접혔으면 …는 하나만 보인다.
        assert.ok(!(m.bgVisible && m.moreVisible && (m.bgText === '⋯' || m.bgText === '…')), '… 두 개가 나란히 보이지 않는다');
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
    {
      const { ctx, frame, errors } = await openShellMap(390, 844);
      try {
        // 작은 화면 확대 확인: 확대 단추는 … 메뉴에 있어도 눌러 배율을 키울 수 있다(트리 확대 단추와 같은 동작).
        const m = await frame.evaluate(() => {
          const lt = window.__lt, before = lt.state.scale;
          const zoomIn = document.getElementById('zoomIn');
          const inMenu = !!zoomIn?.closest('.lt-toolbar-menu');
          if (inMenu) document.querySelector('.lt-toolbar-more')?.click();
          return { before, inMenu };
        });
        await frame.evaluate(() => document.getElementById('zoomIn')?.click());
        const after = await frame.evaluate(() => window.__lt.state.scale);
        assert.ok(after > m.before, `390에서 확대가 배율을 키운다(${m.before} → ${after})`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2290 후속: ⛶ 전체 화면 단추가 트리처럼 동작한다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, errors } = await openShape(browser, base, { shape: flatN(60), width: 1440, theme: 'garden' });
    try {
      const btn = page.locator('#fullscreenBtn');
      assert.match(await btn.getAttribute('aria-label') || '', /^전체 화면 —/, '처음에는 전체 화면 안내다');
      await btn.click();
      await page.waitForFunction(() => document.fullscreenElement === document.documentElement, null, { timeout: 5000 });
      assert.equal(await btn.getAttribute('aria-pressed'), 'true', '전체 화면에서 눌린 상태다');
      assert.match(await btn.getAttribute('aria-label') || '', /창으로/, '전체 화면에서는 창으로 안내다');
      await btn.click();
      await page.waitForFunction(() => document.fullscreenElement == null, null, { timeout: 5000 });
      assert.equal(await btn.getAttribute('aria-pressed'), 'false', '창으로 돌아오면 눌리지 않은 상태다');
      assert.deepEqual(errors, []);
    } finally {
      await page.evaluate(() => { if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); }).catch(() => {});
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

test('#2241 2·3·#1655 1: 첫 순간 보기·−·＋가 ⤢ 옆 위 도구 줄에 있고(화면 안·누름 44px·옛 아래 줄·숨은 판 없음), 밤 바탕은 테마를 따른다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']]) {
      const { ctx, page, errors } = await openShape(browser, base, { shape: flatN(12), width, theme, plate: 'none' });
      const tag = `${width} ${theme}`;
      try {
        const ids = ['overviewBtn', 'focusFirst', 'zoomOut', 'zoomIn'];
        const gone = await page.evaluate(() => ({
          controls: !!document.querySelector('.controls'), reset: !!document.getElementById('resetFocus'),
          ribbon: [...document.querySelectorAll('#mobileRibbon button')].map(b => b.textContent.trim()).filter(t => ['첫 순간 보기', '−', '＋', '전체 맞춤'].includes(t)),
          ribbonShown: (() => { const r = document.getElementById('mobileRibbon'); return !!r && r.getClientRects().length > 0; })(),
          ribbonButtons: [...document.querySelectorAll('#mobileRibbon button')].filter(b => !b.hidden && b.getClientRects().length > 0).length
        }));
        assert.equal(gone.controls, false, `${tag}: 숨은 탐색 판(.controls)이 없다`);
        assert.equal(gone.reset, false, `${tag}: 숨은 '전체 맞춤'(#resetFocus)이 없다`);
        assert.deepEqual(gone.ribbon, [], `${tag}: 아래 묶음 줄에 첫 순간·−·＋·전체 맞춤 중복이 없다`);
        assert.equal(gone.ribbonShown, gone.ribbonButtons > 0, `${tag}: 아래 줄은 보이는 단추가 있을 때만 판이 남는다(빈 판 0)`);
        const inMenu = await page.evaluate(ids => ids.filter(id => document.getElementById(id)?.closest('.lt-toolbar-menu')), ids);
        if (inMenu.length) { await page.locator('.lt-screen-toolbar .lt-toolbar-more').click(); await page.waitForTimeout(150); }
        const m = await page.evaluate(ids => {
          const out = {};
          for (const id of ids) {
            const el = document.getElementById(id), r = el.getBoundingClientRect();
            const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const hit = y => { const t = document.elementFromPoint(cx, y); return !!t && (t === el || el.contains(t)); };
            let up = 0, down = 0;
            while (up < 14 && hit(r.top - up - 1)) up++;
            while (down < 14 && hit(r.bottom + down)) down++;
            out[id] = { l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height, hitH: r.height + up + down, centerHit: hit(cy), row: !!el.closest('.lt-screen-toolbar .lt-toolbar-tools'), menu: !!el.closest('.lt-toolbar-menu'), disabled: el.disabled, aria: el.getAttribute('aria-label') };
          }
          const play = document.getElementById('mapPlayBtn').getBoundingClientRect();
          return { out, playLeft: play.left, vw: innerWidth, vh: innerHeight, bar: document.querySelector('.lt-screen-toolbar').getBoundingClientRect().toJSON() };
        }, ids);
        for (const id of ids) {
          const b = m.out[id];
          assert.ok(b.row || b.menu, `${tag}: ${id}가 위 도구 줄(또는 그 … 메뉴)에 있다`);
          assert.ok(b.l >= -0.5 && b.r <= m.vw + 0.5 && b.t >= 0 && b.b <= m.vh, `${tag}: ${id}가 화면 안 (${Math.round(b.l)},${Math.round(b.t)}~${Math.round(b.r)},${Math.round(b.b)})`);
          assert.ok(b.hitH >= 44 && b.w >= 44, `${tag}: ${id} 누름 영역 ${Math.round(b.w)}×${Math.round(b.hitH)}가 44px 이상`);
          assert.equal(b.centerHit, true, `${tag}: ${id} 가운데를 누르면 그 단추가 눌린다`);
          assert.equal(b.disabled, false, `${tag}: ${id}가 눌릴 수 있다`);
        }
        if (!inMenu.length) {
          const xs = ids.map(id => m.out[id].l);
          assert.deepEqual([...xs].sort((a, b) => a - b), xs, `${tag}: 순서 ⤢ · 첫 순간 보기 · − · ＋`);
          assert.ok(ids.every(id => Math.abs(m.out[id].t - m.out.overviewBtn.t) <= 1), `${tag}: 같은 줄`);
          assert.ok(m.out.zoomIn.r <= m.playLeft, `${tag}: ＋가 이어 보기 왼쪽`);
        }
        // 동작: ＋는 키우고 −는 줄이며 첫 순간 보기는 첫 순간을 고른다.
        const s0 = await page.evaluate(() => window.__lt.state.scale);
        await clickById(page, 'zoomIn');
        const s1 = await page.evaluate(() => window.__lt.state.scale);
        assert.ok(s1 > s0 * 1.1, `${tag}: ＋가 키운다(${s0}→${s1})`);
        await clickById(page, 'zoomOut');
        assert.ok(Math.abs((await page.evaluate(() => window.__lt.state.scale)) - s0) < 0.01, `${tag}: −가 되돌린다`);
        await clickById(page, 'focusFirst');
        assert.equal(await page.evaluate(() => window.__lt.state.selected?.id), await page.evaluate(() => window.__lt.FIRST.id), `${tag}: 첫 순간 보기가 첫 순간을 고른다`);
        // 밤 바탕: 저장한 판 값이 없으면 앱 테마를 따른다.
        await page.evaluate(() => window.__lt.overview(false));
        await page.waitForTimeout(300); // 다음 그림이 칠해진 뒤에 바탕 픽셀을 읽는다
        const bg = (await snapMap(page)).lum;
        if (theme === 'night') assert.ok(bg < 60, `${tag}: 밤 바탕이 어둡다(밝기 ${bg})`);
        else assert.ok(bg > 200, `${tag}: 정원 바탕이 밝다(밝기 ${bg})`);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});

// #2888: 로그인한 내 트리를 390 셸 지도로 처음 열 때, 아래 띠·중심 보정에 ＋ 단추 자리(216px)를 겹쳐 더해
// 지도 상자 높이가 70px로 주저앉았다 — 7순간은 가운데 61×78px에 뭉치고 40순간은 점 반지름 1~3.5·이름표 0이 됐다.
// 이제 ＋ 자리까지 포함해 가장 큰 값만큼만 비우므로 점들이 남은 영역을 채우고 서로 44px 이상 떨어져 눌린다.
test('#2888 390 셸 지도 첫 맞춤: ＋ 단추 자리를 겹쳐 빼지 않아 점이 남은 영역을 채우고 44px 이상 떨어져 누를 수 있다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(), base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const stamp = '2026-06-01T00:00:00.000Z';
    async function open(width, n) {
      const shape = flatN(n);
      const moments = shape.moments.map((m, i) => ({
        id: m.id, parentId: m.parentId, links: [], title: m.title, note: m.note || '',
        relation: i ? '이어서 찾아봄' : '', emotion: m.emotion,
        date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
        url: '', startSeconds: i * 10, endSeconds: i * 10 + 30, createdAt: stamp
      }));
      const shellState = validateState({ version: 1, trees: [{ id: 'repro-tree', title: '공연의 기억', subject: '시험 공연', moments, createdAt: stamp, updatedAt: stamp }] });
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', locale: 'ko-KR', serviceWorkers: 'block' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.boardTheme', 'night'); } catch {} });
      await ctx.route('**/*', request => {
        const { origin, pathname } = new URL(request.request().url());
        if (origin !== base) return request.abort();
        if (pathname === '/api/workspace') return request.fulfill({ json: { revision: 1, savedAt: stamp, writeSubjectBound: true, state: shellState, subject: 'repro' } });
        if (pathname === '/api/account') return request.fulfill({ json: { ok: true, subject: 'repro' } });
        if (pathname.startsWith('/api/')) return request.fulfill({ json: { ok: true, items: [], shares: [] } });
        return request.continue();
      });
      const page = await ctx.newPage(), errors = [];
      page.on('pageerror', e => errors.push(String(e.message || e)));
      await page.goto(base + '/v41/?account=1#home', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
      await page.evaluate(() => document.querySelector('[data-view="track56-network.html"]')?.click());
      await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); try { return !!f && /track56-network/.test(f.contentWindow.location.href); } catch { return false; } }, null, { timeout: 20000 });
      const frame = await (await page.$('#view:not([hidden])')).contentFrame();
      await frame.waitForFunction(() => !!window.__lt?.dots?.().length, null, { timeout: 20000 });
      await frame.waitForTimeout(700);
      const m = await page.evaluate(() => {
        const f = document.querySelector('#view:not([hidden])');
        const fr = f.getBoundingClientRect(), cs = getComputedStyle(f);
        const oy = fr.top + f.clientTop + parseFloat(cs.paddingTop);
        const fw = f.contentWindow, lt = fw.__lt;
        const box = lt.box(), dots = lt.dots(), labels = lt.labels();
        const fabEl = document.getElementById('mobile-add');
        const fab = fabEl ? fabEl.getBoundingClientRect() : null;
        const fabTop = fab && fab.width > 0 && getComputedStyle(fabEl).display !== 'none' ? fab.top - oy : null;
        const xs = dots.map(d => d.x), ys = dots.map(d => d.y);
        let minCenter = Infinity;
        for (let i = 0; i < dots.length; i++) for (let j = i + 1; j < dots.length; j++) minCenter = Math.min(minCenter, Math.hypot(dots[i].x - dots[j].x, dots[i].y - dots[j].y));
        let labelOverlaps = 0;
        for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) {
          const a = labels[i].rect, b = labels[j].rect;
          if (a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1) labelOverlaps++;
        }
        return {
          fabTop, box, n: dots.length, labels: labels.length, labelOverlaps,
          outside: dots.filter(d => d.x - d.r < box.x - 0.5 || d.x + d.r > box.x + box.w + 0.5 || d.y - d.r < box.y - 0.5 || d.y + d.r > box.y + box.h + 0.5).length,
          span: [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)],
          minCenter, minR: Math.min(...dots.map(d => d.r)), dotBottom: Math.max(...dots.map(d => d.y + d.r))
        };
      });
      await ctx.close();
      return { m, errors };
    }
    const seven = await open(390, 7);
    assert.deepEqual(seven.errors, []);
    assert.ok(seven.m.box.h >= 200, `390 순간 7: 지도 상자 높이 ${seven.m.box.h} ≥ 200`);
    assert.ok(seven.m.span[1] / seven.m.box.h >= 0.7, `390 순간 7: 점 높이 범위가 상자의 70% 이상 (${(seven.m.span[1] / seven.m.box.h * 100).toFixed(0)}%)`);
    assert.ok(seven.m.span[0] >= 120, `390 순간 7: 점 가로 범위 ${seven.m.span[0].toFixed(0)}px ≥ 120`);
    assert.ok(seven.m.minR >= 5, `390 순간 7: 점 반지름 ${seven.m.minR} ≥ 5`);
    assert.ok(seven.m.minCenter >= 44, `390 순간 7: 점 중심끼리 ${seven.m.minCenter.toFixed(0)}px ≥ 44`);
    assert.equal(seven.m.outside, 0, '390 순간 7: 점이 모두 상자 안');
    assert.ok(seven.m.fabTop != null, '390: ＋ 단추가 보인다');
    assert.ok(seven.m.dotBottom <= seven.m.fabTop - 4, `390 순간 7: 점이 ＋ 단추 위 (${seven.m.dotBottom.toFixed(0)} ≤ ${seven.m.fabTop.toFixed(0)}-4)`);
    assert.ok(seven.m.labels >= 4, `390 순간 7: 이름표 ${seven.m.labels}개 ≥ 4`);
    assert.equal(seven.m.labelOverlaps, 0, '390 순간 7: 이름표 겹침 0');

    const many = await open(390, 40);
    assert.deepEqual(many.errors, []);
    assert.ok(many.m.box.h >= 200, `390 순간 40: 지도 상자 높이 ${many.m.box.h} ≥ 200`);
    assert.ok(many.m.span[1] / many.m.box.h >= 0.6, `390 순간 40: 점 높이 범위가 상자의 60% 이상 (${(many.m.span[1] / many.m.box.h * 100).toFixed(0)}%)`);
    assert.ok(many.m.minR >= 4, `390 순간 40: 점 반지름 ${many.m.minR} ≥ 4`);
    assert.equal(many.m.outside, 0, '390 순간 40: 점이 모두 상자 안');
    assert.ok(many.m.dotBottom <= many.m.fabTop - 4, '390 순간 40: 점이 ＋ 단추 위');
    assert.ok(many.m.labels >= 2, `390 순간 40: 이름표 ${many.m.labels}개`);

    const wide = await open(1280, 7);
    assert.deepEqual(wide.errors, []);
    assert.ok(wide.m.box.w >= 900 && wide.m.box.h >= 560, `1280 순간 7: 상자 ${wide.m.box.w}×${wide.m.box.h} 그대로`);
    assert.ok(wide.m.span[0] / wide.m.box.w >= 0.7 && wide.m.span[1] / wide.m.box.h >= 0.7, '1280 순간 7: 점이 상자의 70% 이상');
    assert.equal(wide.m.labels, 7, '1280 순간 7: 이름표 7개 그대로');
  } finally { await browser.close(); await new Promise(r => server.close(r)); }
});
