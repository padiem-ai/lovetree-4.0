import { closeAll, closeServer } from './helpers/close-all.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
// #536: 넓은 화면에서 판이 오른쪽에만 차는 문제 + 머리줄 [종이|밤] 단추의 실행형 시험.
// - 넓은 화면(2560) × 순간 1~3개: 판(.surface)이 화면 폭을 채운다(좌우 빈 공간이 한쪽으로 쏠리지 않는다).
// - 모아둔 순간 같은 별 모양(한 뿌리 + 자식 N) 트리: 카드가 판 폭을 고르게 쓴다(한 기둥이 아니다).
// - 기억한 자리(저장된 보기): 판 규칙(덮거나 가운데)을 거친다 — 판이 화면보다 좁으면 가운데에 선다.
// - 머리줄 [종이|밤]: 고급 기능을 켜지 않아도 보이고, 누르면 판·저장값·설정이 같은 값(lt41.boardTheme)으로 바뀐다.
// - 자기 기록(쓰기 가능)에는 '읽기 전용' 표시가 붙지 않는다(예시에는 붙는다 — #531 유지).
// - 390에서 머리줄이 넘치지 않는다(단순·고급 × 쓰기 가능·예시).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(process.env.LT_BOARD_WIDE_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_BOARD_WIDE_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  const { existsSync } = await import('node:fs');
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 보드 넓은 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 보드 넓은 화면 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

// 쓰기 가능(내 기록) 보드 호스트: 셸 없이 LT41(서버·쓰기 가능)을 넘긴다(#520 시험과 같은 방식).
const hostHTML = (tree) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>보드 호스트</title></head><body>
<script>window.LT41={source:'server',writable:true,momentId:${JSON.stringify(tree.moments[0].id)},prefs:{},tree:${JSON.stringify(tree)}};</script>
<iframe src="/v41/views/track58-pinboard.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

const chainTree = (n) => {
  const moments = Array.from({ length: n }, (_, i) => ({
    id: 'm' + (i + 1), title: '순간 ' + (i + 1), date: '2026-01-0' + ((i % 9) + 1), emotion: '설렘', note: '메모',
    parentId: i ? 'm' + i : null, relation: i ? '이어서' : '', url: '', x: null, y: null, rot: 0, color: 'rose', keywords: []
  }));
  const edges = [];
  for (let i = 2; i <= n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 'm' + (i - 1), to: 'm' + i, reason: '이어서' });
  return { id: 't' + n, title: '사슬 ' + n, moments, edges };
};
// 모아둔 순간과 같은 만들기 경로(빠른 추가): 전부 한 뿌리의 자식(별 모양), 자리 저장 없음.
const starTree = (n) => {
  const moments = Array.from({ length: n }, (_, i) => ({
    id: 's' + i, title: '모은 순간 ' + (i + 1), date: '2026-01-01', emotion: '설렘', note: '메모',
    parentId: i ? 's0' : null, relation: '', url: i ? 'https://youtu.be/dQw4w9WgXcQ' : '', x: null, y: null, rot: 0, color: 'violet', keywords: []
  }));
  const edges = [];
  for (let i = 1; i < n; i++) edges.push({ id: 'e' + i, kind: 'parent', from: 's0', to: 's' + i, reason: '' });
  return { id: 'star' + n, title: '모아둔 ' + n, moments, edges };
};

function serve(extra = {}) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (extra[clean]) { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(extra[clean]); return; }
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
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

async function openHost(browser, url, { width, height, savedView } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  if (savedView) {
    await context.addInitScript((v) => { try { localStorage.setItem('lt41.boardView', JSON.stringify(v)); } catch {} }, savedView);
  }
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '보드 프레임이 열린다');
  await frame.waitForSelector('.surface', { timeout: 20000 });
  await frame.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length > 0, null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  return { context, page, frame };
}

const geometry = (frame) => frame.evaluate(() => {
  const vw = document.querySelector('#viewport').clientWidth;
  const s = document.querySelector('.surface').getBoundingClientRect();
  const cards = [...document.querySelectorAll('#cardLayer .card')].map((c) => c.getBoundingClientRect());
  const left = cards.length ? Math.min(...cards.map((r) => r.left)) : 0;
  const right = cards.length ? Math.max(...cards.map((r) => r.right)) : 0;
  let overlap = 0;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) {
    const ox = Math.min(cards[i].right, cards[j].right) - Math.max(cards[i].left, cards[j].left);
    const oy = Math.min(cards[i].bottom, cards[j].bottom) - Math.max(cards[i].top, cards[j].top);
    if (ox > 2 && oy > 2) overlap++;
  }
  return {
    vw, zoom: document.getElementById('zoomLabel').textContent,
    surface: { left: Math.round(s.left), right: Math.round(s.right), width: Math.round(s.width) },
    cover: (Math.min(s.right, vw) - Math.max(s.left, 0)) / vw,
    bundleWidth: Math.round(right - left), overlap
  };
});

test('#536 넓은 화면 × 순간 1~3개: 판이 화면 폭을 채우고 한쪽으로 쏠리지 않는다(1440·1920·2560)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const trees = [chainTree(1), chainTree(2), chainTree(3)];
  const server = await serve(Object.fromEntries(trees.map((t) => ['/__host-' + t.id + '.html', hostHTML(t)])));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [w, h] of [[1440, 900], [1920, 1080], [2560, 1080]]) {
      for (const tree of trees) {
        const { context, frame } = await openHost(browser, `${base}/__host-${tree.id}.html`, { width: w, height: h });
        const g = await geometry(frame);
        assert.ok(g.cover >= 0.85, `${w} ${tree.title}: 판이 화면 폭의 85% 이상 (${(g.cover * 100).toFixed(1)}%) — 전: 2560에서 66%`);
        assert.ok(g.surface.left <= g.vw * 0.15, `${w} ${tree.title}: 판 왼쪽 빈 공간은 화면의 15% 이하 (${g.surface.left}px) — 전: 2560에서 863px(34%)`);
        await context.close();
      }
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#536 순간 40개 사슬의 처음 보기는 넓은 화면에서도 판을 채운다(지금과 같다)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(40);
  const server = await serve({ '/__host-40.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [w, h] of [[1440, 900], [2560, 1080]]) {
      const { context, frame } = await openHost(browser, `${base}/__host-40.html`, { width: w, height: h });
      const g = await geometry(frame);
      // #582 바둑판: 칸 수가 화면 폭을 따르므로(1440 4칸·2560 8칸) 넓은 화면에서 판 덮음 비율도 화면 폭을 따른다.
      const minCover = w >= 2560 ? 0.75 : 0.9;
      assert.ok(g.cover >= minCover, `${w}: 순간 40개 판 덮음 ${(g.cover * 100).toFixed(1)}% ≥ ${minCover * 100}%`);
      assert.equal(g.zoom, '80%', `${w}: 읽을 수 있는 0.8배 처음 보기 유지`);
      await context.close();
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#536 별 모양 트리(모아둔 순간 26): 카드가 판 폭을 고르게 쓰고 겹치지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-star.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, frame } = await openHost(browser, `${base}/__host-star.html`, { width: 1440, height: 900 });
    const g = await geometry(frame);
    assert.equal(g.overlap, 0, '겹친 카드 쌍 0');
    // 전: 한 기둥(카드 묶음 폭 ≈ 카드 한 장 + 옆 열 = 화면의 ~31%). 후: 열로 펼쳐 묶음 폭 700px 이상.
    assert.ok(g.bundleWidth >= 700, `카드 묶음 폭 ${g.bundleWidth}px ≥ 700px (전: 449px 기둥)`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#536 기억한 자리도 판 규칙을 거친다: 판이 화면보다 좁으면 가운데에 선다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = starTree(26);
  const server = await serve({ '/__host-star.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    // 사용자가 0.38배로 줄여 왼쪽을 보고 있던 자리(보고서의 재현 상태)를 기억해 둔 것으로 흉내.
    const saved = { [tree.id]: { cx: 500, cy: 2000, z: 0.38, t: 1 } };
    const { context, frame } = await openHost(browser, `${base}/__host-star.html`, { width: 2000, height: 1100, savedView: saved });
    const g = await geometry(frame);
    assert.equal(g.zoom, '38%', '기억한 배율을 그대로 연다(#490·#492 유지)');
    const centerLeft = Math.round((g.vw - g.surface.width) / 2);
    assert.ok(Math.abs(g.surface.left - centerLeft) <= 4, `판이 화면 가운데에 선다 (left ${g.surface.left} ≈ ${centerLeft}) — 전: 저장값 그대로라 한쪽으로 쏠림`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#536 머리줄 배경 드롭: 고급을 켜지 않아도 보이고, 한 벌이며, 누르면 판·저장값이 바뀐다(#891)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(3);
  const server = await serve({ '/__host-3.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, page, frame } = await openHost(browser, `${base}/__host-3.html`, { width: 1440, height: 900 });
    const state = await frame.evaluate(() => {
      const header = document.querySelector('header');
      const drop = document.getElementById('boardBgDrop');
      return {
        inHeader: !!drop && header.contains(drop),
        inToolbar: !!drop && !!document.querySelector('.lt-screen-toolbar')?.contains(drop),
        toolbarSwitch: !!document.querySelector('.toolbar #boardBgDrop'),
        visible: drop && getComputedStyle(drop).display !== 'none' && drop.getBoundingClientRect().width > 0,
        checked: document.querySelector('#boardBgMenu [data-bg="auto"]')?.getAttribute('aria-checked')
      };
    });
    assert.ok(state.inHeader || state.inToolbar, '배경 드롭은 머리줄 또는 공통 도구 줄에 있다');
    assert.equal(state.toolbarSwitch, false, '도구 줄에는 두 벌째가 없다');
    assert.equal(state.visible, true, '고급을 켜지 않아도 보인다');
    assert.equal(state.checked, 'true', '처음에는 테마 따라가기(기본)가 눌려 있다');
    await frame.locator('#boardBgBtn').click();
    await frame.locator('#boardBgMenu [data-bg="night"]').click();
    await page.waitForTimeout(400);
    const after = await frame.evaluate(() => ({
      plate: document.documentElement.getAttribute('data-lt-board-theme'),
      stored: localStorage.getItem('lt41.boardTheme'),
      checkedNight: document.querySelector('#boardBgMenu [data-bg="night"]')?.getAttribute('aria-checked')
    }));
    assert.equal(after.plate, 'night', '누르면 열린 보드 판이 바로 밤이 된다');
    assert.equal(after.stored, 'night', '설정과 같은 값(lt41.boardTheme)을 쓴다');
    assert.equal(after.checkedNight, 'true', '눌린 쪽이 표시된다');
    await frame.locator('#boardBgBtn').click();
    await frame.locator('#boardBgMenu [data-bg="paper"]').click();
    await page.waitForTimeout(300);
    assert.equal(await frame.evaluate(() => localStorage.getItem('lt41.boardTheme')), 'paper', '종이로 되돌린다');
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#536 표시·390 머리줄: 자기 기록에는 읽기 전용 표시가 없고, 예시에는 있으며, 390에서 머리줄이 넘치지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = chainTree(3);
  const server = await serve({ '/__host-3.html': hostHTML(tree) });
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    // 자기 기록(쓰기 가능): '읽기 전용' 표시 없음 + 390 단순·고급에서 머리줄 넘침 0
    for (const [w, h, mobile] of [[1440, 900, false], [390, 852, true]]) {
      for (const advanced of [false, true]) {
        const { context, frame } = await openHost(browser, `${base}/__host-3.html`, { width: w, height: h });
        if (advanced) await frame.evaluate(() => document.body.classList.add('lt-advanced'));
        await page_stable(frame);
        const m = await frame.evaluate(() => {
          const header = document.querySelector('header');
          const badge = document.getElementById('themeBadge');
          const picker = document.querySelector('.lt-moment-picker');
          let overlap = null;
          if (picker && badge) {
            const b = badge.getBoundingClientRect(), p = picker.getBoundingClientRect();
            overlap = Math.max(0, Math.round(Math.min(b.right, p.right) - Math.max(b.left, p.left))) * Math.max(0, Math.round(Math.min(b.bottom, p.bottom) - Math.max(b.top, p.top)));
          }
          return { badge: badge?.textContent.trim(), overflow: header.scrollWidth - header.clientWidth, overlap, switchVisible: getComputedStyle(document.getElementById('boardBgBtn')).display !== 'none' };
        });
        assert.ok(!m.badge.includes('읽기 전용'), `${w} ${advanced ? '고급' : '단순'}: 자기 기록에 '읽기 전용' 표시가 없다 (${m.badge})`);
        assert.equal(m.overflow, 0, `${w} ${advanced ? '고급' : '단순'}: 머리줄 넘침 0`);
        assert.equal(m.switchVisible, true, `${w} ${advanced ? '고급' : '단순'}: 머리줄 배경 드롭이 보인다`);
        if (mobile) assert.equal(m.overlap, 0, '390: 읽기 전용 표시·선택 줄 겹침 0 유지(#521)');
        await context.close();
      }
    }
    // 예시(읽기 전용): '읽기 전용' 표시 유지(#531·#521 계약)
    const context = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto(`${base}/v41/#board`, { waitUntil: 'load' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) {
      frame = page.frames().find((f) => f !== page.mainFrame() && /views\/track58-pinboard/.test(f.url()));
      if (!frame) await page.waitForTimeout(250);
    }
    assert.ok(frame, '예시 보드 프레임이 열린다');
    await frame.waitForSelector('.surface', { timeout: 20000 });
    await frame.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length > 0, null, { timeout: 20000 });
    await page.waitForTimeout(1000);
    const badge = await frame.evaluate(() => document.getElementById('themeBadge')?.textContent.trim());
    assert.ok(badge.includes('읽기 전용'), `예시 보드에는 '읽기 전용' 표시가 유지된다 (${badge})`);
    await context.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

async function page_stable(frame) {
  await frame.waitForTimeout(600);
}

test('#972 cinema button stays outside cards and mobile selection is opaque', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve({ '/__host-40.html': hostHTML(chainTree(40)) });
  const browser = await chromium.launch({ headless: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [width, height] of [[390, 844], [1440, 900], [2560, 1440]]) {
      const { context, frame } = await openHost(browser, `${base}/__host-40.html`, { width, height });
      try {
        await frame.evaluate(() => selectMoment('m1', true));
        await frame.waitForSelector('#detail.open');
        await page_stable(frame);
        const geometry = await frame.evaluate(() => {
          const rect = (selector) => document.querySelector(selector).getBoundingClientRect();
          const button = rect('#cinemaBtn'), viewport = rect('#viewport'), actions = rect('#detailActions');
          const overlap = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
            Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          return { cardViewport: overlap(button, viewport), actions: overlap(button, actions),
            buttonHeight: button.height, picker: getComputedStyle(document.querySelector('.lt-moment-picker')).backgroundColor };
        });
        assert.ok(geometry.buttonHeight > 0, `${width}: cinema button visible`);
        assert.equal(geometry.cardViewport, 0, `${width}: cinema button outside clipped card viewport`);
        assert.equal(geometry.actions, 0, `${width}: cinema button outside detail actions`);
        if (width === 390) {
          assert.match(geometry.picker, /^rgb\(/, 'mobile dark picker background is opaque');
          const garden = await frame.evaluate(() => {
            document.documentElement.setAttribute('data-lt-theme', 'garden');
            return getComputedStyle(document.querySelector('.lt-moment-picker')).backgroundColor;
          });
          assert.match(garden, /^rgb\(/, 'mobile garden picker background is opaque');
        }
      } finally { await context.close(); }
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

test('#1359 넓은 보드와 지도, 최근 순간 및 휴대폰 회귀', {skip: REQUIRE ? false : skip, timeout: 300000}, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless:true});
  async function open(screen, width, height, theme, n, baseline = false) {
    const page = await browser.newPage({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',deviceScaleFactor:1});
    await page.route('**/*', route => {
      const url = route.request().url();
      if (!url.startsWith(base)) return route.abort();
      if (baseline && /wide-info-panel\.(js|css)$/.test(url)) return route.fulfill({status:200,contentType:url.endsWith('.js')?'text/javascript':'text/css',body:''});
      return route.continue();
    });
    // 같은 데이터의 모바일 전후를 같은 애니메이션 시각에서 비교한다.
    if (width === 390) await page.addInitScript(() => {
      Object.defineProperty(performance, 'now', { configurable: true, value: () => 1000 });
    });
    await page.addInitScript(({tree,theme}) => {
      localStorage.setItem('lt41.theme',theme);
      window.LT41={tree,source:'example',writable:false,momentId:tree.moments[0].id,prefs:{titleDisplay:'both'}};
    },{tree:chainTree(n),theme});
    await page.goto(base + '/v41/views/track' + (screen==='board'?'58-pinboard':'56-network') + '.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(screen => screen==='board' ? document.querySelectorAll('#cardLayer .card').length>0 : !!window.__lt, screen);
    // 지도 도구 줄은 모듈에서 장착되므로 초기 화면 이동 중에 전후를 비교하지 않는다.
    if (screen === 'network') await page.waitForSelector('.lt-screen-toolbar', { state: 'attached' });
    await page.evaluate(() => document.fonts.ready);
    return page;
  }
  try {
    for(const screen of ['board','network']) for(const [width,height] of [[1280,800],[1440,900],[1920,1080]]) for(const theme of ['night','garden']) for(const n of [5,40,54]) {
      const page = await open(screen,width,height,theme,n);
      try {
        const g = await page.evaluate(n => {
          const app=document.querySelector('.app'), surface=document.querySelector('.surface');
          const style=el=>getComputedStyle(el);
          return {overflow:document.documentElement.scrollWidth-innerWidth, panel:!!document.querySelector('.lt1359-info'),cols:window.LT58Model?.gridColumns(innerWidth,n),
            appBg:style(app).backgroundColor, surfaceBg:surface?style(surface).backgroundColor:null,
            appImage:style(app).backgroundImage,surfaceImage:surface?style(surface).backgroundImage:null};
        },n);
        assert.equal(g.overflow,0);
        assert.equal(g.panel,n===5);
        if(screen==='board') {
          const geometry=await page.evaluate(() => {
            const cards=[...document.querySelectorAll('#cardLayer .card')];
            const rects=cards.map(c=>c.getBoundingClientRect());
            return {count:rects.length,min:Math.min(...rects.map(r=>r.left)),max:Math.max(...rects.map(r=>r.right)),
              cols:new Set(cards.map(card=>card.offsetLeft)).size,
              // #2238: 판(#viewport)은 화면 전체 폭, 카드 자리는 상세 자리를 뺀 폭(#boardControls와 같은 오른쪽 끝)이다.
              viewWidth:document.querySelector('#boardControls').getBoundingClientRect().width};
          });
          assert.equal(geometry.count,n);
          assert.ok(geometry.min>=0,screen+' '+width+' '+theme+' '+n+' 왼쪽 카드 잘림: '+JSON.stringify(geometry));
          assert.ok(geometry.max<=geometry.viewWidth,screen+' '+width+' '+theme+' '+n+' 오른쪽 카드 잘림: '+JSON.stringify(geometry));
          if(n===54){
            // #2238(대표 결정 12-06 23:06): 상세가 닫힌 보드는 판 전체 폭을 쓴다 — 1280·4, 1440·5, 1920·7열.
            assert.equal(geometry.cols,width===1280?4:width===1440?5:7);
            assert.ok(Math.abs(geometry.min-(geometry.viewWidth-geometry.max))<=60,'보드 칸의 좌우 여백 대칭: '+JSON.stringify(geometry));
          }
        }
        if(screen==='board' && n===54){
          assert.equal(g.cols,width===1280?4:width===1440?5:7);
          assert.equal(g.appBg,g.surfaceBg);
          assert.equal(g.appImage,'none');assert.equal(g.surfaceImage,'none');
        }
        if(n===5){
          const button=page.locator('.lt1359-info button').first();
          assert.equal(await page.locator('.lt1359-info button').count(),3);
          const box=await button.boundingBox();assert.ok(box.width>=44&&box.height>=44);
          const id=await button.getAttribute('data-moment-id');
          if(theme==='garden'){await button.focus();await button.press('Enter');}else await button.click();
          // 상세 제목에는 메모 유형을 표시할 수 있으므로 선택된 순간 ID와 열린 상태를 함께 검사한다.
          await page.waitForFunction(({screen,id}) =>
            document.querySelector('#detail')?.classList.contains('open') &&
            (screen==='board'
              ? document.querySelector('#cardLayer .card.selected')?.dataset.id===id
              : window.__lt?.state?.selected?.id===id),
            {screen,id}
          );
        }
      } finally {await page.close();}
    }
    for(const screen of ['board','network']) {
      const page=await open(screen,1440,900,'night',54);
      try {
        const measure=()=>page.evaluate(screen => {
          if(screen==='board') {
            const cards=[...document.querySelectorAll('#cardLayer .card')];
            const rects=cards.map(card=>card.getBoundingClientRect());
            return {cols:new Set(cards.map(card=>card.offsetLeft)).size,
              viewWidth:document.querySelector('#boardControls').getBoundingClientRect().width,
              min:Math.min(...rects.map(c=>c.left)),max:Math.max(...rects.map(c=>c.right))};
          }
          return {width:innerWidth,box:window.__lt?.box()};
        },screen);
        const first=await measure();
        await page.setViewportSize({width:1920,height:1080});
        await page.waitForFunction(() => innerWidth===1920);
        await page.evaluate(() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const second=await measure();
        if(screen==='board') {
          // 닫힌 보드의 카드 자리는 판 전체 폭 — 1440에서 5열, 1920에서 7열.
          assert.equal(first.cols,5);
          assert.equal(second.cols,7);
          assert.ok(second.min>=0&&second.max<=second.viewWidth,'크기 변경 뒤 카드 가로 잘림 없음');
        } else {
          assert.ok(second.box.w>first.box.w,'지도 1920 배치 영역 확대');
        }
      } finally {await page.close();}
    }
    const settleMobile = async page => {
      await page.evaluate(() => {
        // 기존 시간 변화 장식은 비교 캡처에서만 멈춘다. 제품 CSS는 변경하지 않는다.
        for (const animation of document.getAnimations()) {
          animation.pause();
          try { animation.currentTime = 0; } catch {}
        }
        const glow = document.querySelector('.spaceGlow');
        if (glow) glow.style.visibility = 'hidden';
        if (window.__lt?.state) window.__lt.state.revealStart = 0;
        window.__lt?.resize?.();
      });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const mobileAppearance = async page => page.evaluate(() => [...document.querySelectorAll('body, .app, .boardFrame, #viewport, #world, .surface, #cardLayer, .card, #stage, .topbar, .lt-screen-toolbar, .hero, .detail, button')].map(el => {
      const r=el.getBoundingClientRect(),s=getComputedStyle(el);
      return [el.tagName,el.id,el.className?.baseVal || el.className,
        r.x,r.y,r.width,r.height,s.display,s.visibility,s.color,s.backgroundColor,s.backgroundImage,
        s.fontFamily,s.fontSize,s.borderColor,s.padding,s.margin,s.transform];
    }));
    for(const screen of ['board','network']) for(const theme of ['night','garden']) for(const n of [5,54]){
      const page=await open(screen,390,844,theme,n,true);
      try{
        await settleMobile(page);
        const appearanceBefore=await mobileAppearance(page);
        const a=await page.screenshot({animations:'disabled'});
        await page.unroute('**/*');
        await page.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
        // 같은 화면에 신규 CSS·JS만 주입해 390 배치·스타일 변경 0을 판정한다.
        await page.addStyleTag({ url: base + '/v41/wide-info-panel.css' });
        await page.addScriptTag({ url: base + '/v41/wide-info-panel.js' });
        assert.equal(await page.locator('.lt1359-info').count(),0);
        await settleMobile(page);
        const appearanceAfter=await mobileAppearance(page);
        assert.deepEqual(appearanceAfter, appearanceBefore, screen+' '+theme+' '+n+' 휴대폰 화면 구성·스타일 변경');
      }finally{await page.close();}
    }
  } finally {await browser.close();server.close();}
});

test('#1430 wide garden summary panel is visible with readable text', {skip: REQUIRE ? false : skip, timeout: 180000}, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless:true});
  const rgb = value => {
    const match = String(value).match(/rgba?\(([^)]+)\)/);
    return match ? match[1].split(/[,\s]+/).map(Number) : null;
  };
  const lum = values => values.slice(0,3).map(v => {
    const x = v / 255;
    return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  }).reduce((acc,v,i) => acc + v * [.2126,.7152,.0722][i],0);
  const ratio = (a,b) => (Math.max(lum(a),lum(b)) + .05) / (Math.min(lum(a),lum(b)) + .05);
  try {
    for (const width of [1440,1920,2560]) for (const theme of ['night','garden']) {
      const context = await browser.newContext({ locale: 'ko-KR',viewport:{width,height:1080},reducedMotion:'reduce'});
      try {
        await context.addInitScript(({tree,theme}) => {
          localStorage.setItem('lt41.theme',theme);
          globalThis.LT41={tree,source:'example',writable:false,momentId:tree.moments[0].id,prefs:{}};
        },{tree:chainTree(5),theme});
        const page = await context.newPage();
        await page.goto(base + '/v41/views/track58-pinboard.html',{waitUntil:'load'});
        await page.waitForSelector('.lt1359-info h2',{state:'visible'});
        const m = await page.evaluate(() => {
          const panel=document.querySelector('.lt1359-info');
          const computed=element=>getComputedStyle(element);
          const style=computed(panel);
          const heading=panel.querySelector('h2');
          const button=panel.querySelector('button');
          const next=panel.querySelector('.lt1359-next');
          const marker=document.createElement('div');
          marker.style.background='var(--lt-role-bg)';
          panel.append(marker);
          const surrounding=computed(marker).backgroundColor;
          marker.remove();
          return {theme:document.documentElement.dataset.ltTheme,
            count:document.querySelectorAll('.lt1359-info').length,
            visible:style.visibility==='visible' && style.display!=='none',
            panel:style.backgroundColor,border:style.borderColor,surrounding,
            heading:computed(heading).color,body:computed(panel.querySelector('p')).color,
            next:computed(next).color,button:computed(button).color,
            buttonBg:computed(button).backgroundColor};
        });
        assert.equal(m.count,1);
        assert.ok(m.visible,width+' '+theme+' visible summary');
        const bg=rgb(m.panel),buttonBg=rgb(m.buttonBg);
        for(const key of ['heading','body','next']) {
          assert.ok(ratio(rgb(m[key]),bg)>=4.5,width+' '+theme+' '+key+' contrast '+ratio(rgb(m[key]),bg));
        }
        const btnBg=buttonBg[3]===0?bg:buttonBg;
        assert.ok(ratio(rgb(m.button),btnBg)>=4.5,width+' '+theme+' button contrast '+ratio(rgb(m.button),btnBg));
        if(theme==='garden') {
          assert.ok(ratio(bg,rgb(m.surrounding))>=2,width+' garden panel distinct from board');
          assert.ok(ratio(bg,rgb(m.border))>=2,width+' garden border distinct from panel');
        }
      }finally{await context.close();}
    }
  }finally{await browser.close();server.close();}
});

// #1919 1: 1440×900 밤 — '내 트리 한눈에' 판(.lt1359-info)이 보드 카드를 덮지 않는다(보이는 부분의 겹침 넓이 0).
// 판은 그대로 두고, 카드가 놓이는 보이는 칸을 판 왼쪽까지로 줄인다(board.js boardSafeArea).
test('#1919 1440×900 밤: 내 트리 한눈에 판이 보드 카드를 덮지 않는다(겹침 0)', {skip: REQUIRE ? false : skip, timeout: 180000}, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless:true});
  try {
    const page = await browser.newPage({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce',deviceScaleFactor:1});
    try {
      await page.route('**/*', route => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
      await page.addInitScript(({tree}) => {
        localStorage.setItem('lt41.theme','night');
        localStorage.setItem('lt41.boardTheme','night');
        window.LT41={tree,source:'example',writable:false,momentId:tree.moments[0].id,prefs:{titleDisplay:'both'}};
      }, {tree: chainTree(5)});
      await page.goto(base + '/v41/views/track58-pinboard.html', {waitUntil:'domcontentloaded'});
      await page.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length === 5 && !!document.querySelector('.lt1359-info'), null, {timeout: 20000});
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(1200);
      const geo = await page.evaluate(() => {
        const box = el => { const b = el.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom}; };
        const area = (a, b, c) => Math.max(0, Math.min(a.r, b.r, c.r) - Math.max(a.l, b.l, c.l)) * Math.max(0, Math.min(a.b, b.b, c.b) - Math.max(a.t, b.t, c.t));
        const panel = document.querySelector('.lt1359-info');
        const view = box(document.getElementById('viewport'));
        const cards = [...document.querySelectorAll('#cardLayer .card')].map(c => ({id: c.dataset.id, area: Math.round(area(box(panel), box(c), view))}));
        return {shown: getComputedStyle(panel).display !== 'none', cards, overlaps: cards.filter(c => c.area > 0)};
      });
      assert.ok(geo.shown, '넓은 화면에서 내 트리 한눈에 판이 보인다');
      assert.equal(geo.cards.length, 5, '카드 5장이 모두 그려졌다');
      assert.deepEqual(geo.overlaps, [], '판과 겹치는 보드 카드가 없다(겹침 넓이 0)');
    } finally { await page.close(); }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

// #1919 1(기억한 자리): 기억한 보기로 열어도 카드가 '내 트리 한눈에' 판 밑에 들지 않는다. 저장된 보기 값은 그대로다.
for (const appTheme of ['night', 'garden']) {
  test(`#1919 1440×900 ${appTheme}: 기억한 자리로 열어도 판 밑에 든 카드를 보이는 칸으로 옮긴다(저장값은 그대로)`, {skip: REQUIRE ? false : skip, timeout: 180000}, async () => {
    if (skip) assert.fail(String(skip));
    const tree = chainTree(5);
    const saved = {cx: 768, cy: 450, z: 1, t: 1};
    const server = await serve();
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({headless: true});
    try {
      const page = await browser.newPage({ locale: 'ko-KR',viewport: {width: 1440, height: 900}, reducedMotion: 'reduce', deviceScaleFactor: 1});
      try {
        await page.route('**/*', route => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
        await page.addInitScript(({tree, theme, saved}) => {
          localStorage.setItem('lt41.theme', theme);
          localStorage.setItem('lt41.boardTheme', 'night');
          localStorage.setItem('lt41.boardView', JSON.stringify({[tree.id]: saved}));
          window.LT41 = {tree, source: 'server', writable: true, momentId: tree.moments[0].id, prefs: {titleDisplay: 'both'}};
        }, {tree, theme: appTheme, saved});
        await page.goto(base + '/v41/views/track58-pinboard.html', {waitUntil: 'domcontentloaded'});
        await page.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length === 5 && !!document.querySelector('.lt1359-info'), null, {timeout: 20000});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);
        const geo = await page.evaluate(() => {
          const box = el => { const b = el.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom}; };
          const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          const panel = box(document.querySelector('.lt1359-info'));
          const cards = [...document.querySelectorAll('#cardLayer .card')].map(c => ({id: c.dataset.id, area: Math.round(area(panel, box(c))), l: Math.round(box(c).l), r: Math.round(box(c).r)}));
          return {panelL: Math.round(panel.l), cards, stored: localStorage.getItem('lt41.boardView')};
        });
        assert.equal(geo.cards.length, 5, '카드 5장이 모두 그려졌다');
        assert.deepEqual(geo.cards.filter(c => c.area > 0), [], `기억한 자리로 열어도 판(내 트리 한눈에, 왼쪽 끝 ${geo.panelL}px)과 겹치는 카드가 없다`);
        assert.equal(geo.stored, JSON.stringify({[tree.id]: saved}), '저장된 보기 값은 사용자가 다시 옮기기 전까지 바뀌지 않는다');
      } finally { await page.close(); }
    } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
  });
}

// #1919 1(2차): 저장된 보기로 열어도 모든 카드가 보이는 칸 안에 있다(패널 밑·화면 밖으로 가지 않는다). 저장된 보기 값은 그대로다.
for (const appTheme of ['night', 'garden']) {
  test(`#1919 1440×900 ${appTheme}: 저장된 보기로 열어도 모든 카드가 보이는 칸 안에 있다`, {skip: REQUIRE ? false : skip, timeout: 180000}, async () => {
    if (skip) assert.fail(String(skip));
    const tree = chainTree(5);
    const saved = {cx: 768, cy: 450, z: 1, t: 1};
    const server = await serve();
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({headless: true});
    try {
      const page = await browser.newPage({ locale: 'ko-KR',viewport: {width: 1440, height: 900}, reducedMotion: 'reduce', deviceScaleFactor: 1});
      try {
        await page.route('**/*', route => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
        await page.addInitScript(({tree, theme, saved}) => {
          localStorage.setItem('lt41.theme', theme);
          localStorage.setItem('lt41.boardTheme', 'night');
          localStorage.setItem('lt41.boardView', JSON.stringify({[tree.id]: saved}));
          window.LT41 = {tree, source: 'server', writable: true, momentId: tree.moments[0].id, prefs: {titleDisplay: 'both'}};
        }, {tree, theme: appTheme, saved});
        await page.goto(base + '/v41/views/track58-pinboard.html', {waitUntil: 'domcontentloaded'});
        await page.waitForFunction(() => document.querySelectorAll('#cardLayer .card').length === 5 && !!document.querySelector('.lt1359-info'), null, {timeout: 20000});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(1200);
        const geo = await page.evaluate(() => {
          const box = el => { const b = el.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom}; };
          const panel = box(document.querySelector('.lt1359-info'));
          const cards = [...document.querySelectorAll('#cardLayer .card[data-id]')].map(c => { const b = box(c); return {id: c.dataset.id, l: Math.round(b.l), t: Math.round(b.t), r: Math.round(b.r), b: Math.round(b.b)}; });
          return {panelL: Math.round(panel.l), vw: innerWidth, vh: innerHeight, cards, stored: localStorage.getItem('lt41.boardView')};
        });
        assert.equal(geo.cards.length, 5, '카드 5장이 모두 그려졌다');
        const outside = geo.cards.filter(c => c.l < 0 || c.t < 0 || c.r > geo.vw || c.b > geo.vh || c.r > geo.panelL);
        assert.deepEqual(outside, [], `저장된 보기로 열면 카드가 화면 밖이나 판(왼쪽 끝 ${geo.panelL}px) 밑에 있다`);
        assert.equal(geo.stored, JSON.stringify({[tree.id]: saved}), '저장된 보기 값은 사용자가 다시 옮기기 전까지 바뀌지 않는다');
      } finally { await page.close(); }
    } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
  });
}

// #2535 D9: 예비 프레임(#view-next)은 숨은 채 불러와 너비가 0이다. 그때 너비를 한 번 보고 끝내면
// 방문 보드·지도에 요약 판이 영영 안 붙는다 — 늦게 보여도 판이 붙고, 제목은 남의 트리 기준이다.
test('#2535 D9: 숨은 프레임에서 늦게 열린 방문 보드에도 요약 판이 붙는다(1440·390 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(String(skip));
  const tree = chainTree(3);
  const server = await serve({ '/__hidden-host.html': '<!doctype html><html><body style="margin:0"><iframe id="f" src="/v41/views/track58-pinboard.html" style="display:none;position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>' });
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden']]) {
      const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await context.addInitScript(({ tree, theme }) => {
        try { localStorage.setItem('lt41.theme', theme); } catch {}
        window.LT41 = { tree, source: 'server', writable: false, momentId: tree.moments[0].id, prefs: {} };
      }, { tree, theme });
      const page = await context.newPage();
      await page.goto(base + '/__hidden-host.html', { waitUntil: 'load' });
      await page.waitForTimeout(1800);
      await page.evaluate(() => { document.getElementById('f').style.display = 'block'; });
      if (width >= 1200) {
        await page.waitForFunction(() => document.querySelector('#f')?.contentDocument?.querySelector('.lt1359-info h2')?.textContent === '이 트리 한눈에', null, { timeout: 15000 });
      } else {
        await page.waitForTimeout(1500);
        const panel = await page.evaluate(() => !!document.querySelector('#f')?.contentDocument?.querySelector('.lt1359-info'));
        assert.equal(panel, false, '390에서는 요약 판을 그리지 않는다(설계대로)');
      }
      await context.close();
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});
