import { closeAll, closeServer } from './helpers/close-all.mjs';
import { overlayFixture, testFullOverlays, bookOverlays } from './helpers/full-overlay.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
// #519: 읽기 전용(예시) 책에서 닫힌 창(opacity 0)의 입력칸이 Tab 초점을 받던 문제.
// 실제 책 프레임에서 닫힌 창이 inert인지, Tab 18번 동안 그 안으로 초점이 들어가지 않는지,
// 링크 창을 열면 다시 초점이 들어가고 닫으면 inert로 돌아오는지 확인한다.
// 크롬이 없는 곳에서는 건너뛰고, LT_BOOK_FOCUS_REQUIRE=1(미리보기 검사)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const ROOT = path.resolve(process.env.LT_BOOK_FOCUS_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_BOOK_FOCUS_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 초점 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 초점 시험을 건너뜀';
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

// #722: 책의 '링크 순간 추가' 창(#linkModal)은 지웠다 — 닫힌 채 시작하는 창은 다섯이다.
const CLOSED = '.archive-panel,.detail,.viewer,.branch-modal,.overview';

test('#519 책의 닫힌 창은 초점을 받지 않고, 열면 받고 닫으면 다시 빠진다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1024, height: 768 } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
      let frame = null;
      for (let i = 0; i < 80 && !frame; i++) {
        frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
        if (!frame) await page.waitForTimeout(250);
      }
      assert.ok(frame, `${theme}: 책 프레임이 열리지 않음`);
      await page.waitForTimeout(1500);

      const closed = await frame.evaluate((sel) => [...document.querySelectorAll(sel)].map((el) => ({ id: el.id, inert: el.inert, open: el.classList.contains('open') })), CLOSED);
      assert.equal(closed.length, 4, `${theme}: 닫힌 창 4개를 찾지 못함(#1758 합침 후 목차·이어진 순간은 하나의 창이다)`);
      for (const item of closed) {
        assert.equal(item.open, false, `${theme}: ${item.id}가 열린 채로 시작함`);
        assert.equal(item.inert, true, `${theme}: 닫힌 ${item.id}에 inert가 없음`);
      }

      const seen = [];
      for (let i = 0; i < 18; i++) {
        await page.keyboard.press('Tab');
        seen.push(await frame.evaluate(() => {
          const a = document.activeElement;
          return a ? { tag: a.tagName, id: a.id, hiddenWindow: !!a.closest('.viewer[inert],.branch-modal[inert],.overview[inert],.detail[inert],.archive-panel[inert]') } : null;
        }));
      }
      assert.deepEqual(seen.filter((x) => x?.hiddenWindow), [], `${theme}: 닫힌 창 안으로 Tab 초점이 들어감`);

      assert.equal(errors.length, 0, `${theme}: 페이지 오류 ${errors.join(' | ')}`);
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #1712: 책의 상세 판(#detailSide)·크게 보기 창(#viewer)·재생 창(#playback)이 열리면
// 공용 창 초점 규칙(view-a11y.mjs의 DIALOGS)으로 초점이 창 안 첫 단추에 놓이고,
// Tab·Shift+Tab 은 창 안에서만 돌고, 닫으면 연 곳(카드·이어 보기 단추)으로 돌아온다.
// 회원 기록(가짜 /api/workspace)으로 책을 열어 실제 사용 경로를 검사한다.
test('#1712 책의 열린 창에서 Tab·Shift+Tab 이 창 밖으로 나가지 않고, 닫으면 연 곳으로 돌아온다 (390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-rare-ac-2049'] });
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      let tree = createTree({ subject: '초점 점검', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
      tree.title = '초점 책';
      for (let j = 1; j < 5; j++) tree = addMoment(tree, { subject: '초점 점검', title: `두 번째 ${j}`, date: '2026-11-26', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, tree.moments[0].id, `2026-11-26T00:00:0${j}Z`);
      // 재생기·표지는 바깥망 없이 판정한다(재생 창이 열리는 것까지가 이 시험의 범위).
      await ctx.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>' }));
      await ctx.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: 'v0000000001', title: '영상', authorName: '채널', thumbnailUrl: '' }) }));
      await ctx.route('**/api/**', (r) => {
        if (/\/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme } }, subject: 'focus-1712', writeSubjectBound: true }) });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await page.goto(`${base}/v41/?account=1#my/book`, { waitUntil: 'load' });
      let frame = null;
      for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => /track59-sketchbook/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
      assert.ok(frame, `${width}·${theme}: 책 프레임이 열리지 않음`);
      await page.waitForTimeout(1800);

      const focusAt = async () => {
        const inFrame = await frame.evaluate((ids) => {
          const a = document.activeElement;
          if (!a || a === document.body) return 'frame-body';
          const win = ids.find((id) => a.closest('#' + id));
          return (win ? win + ':' : 'frame-out:') + (a.id || a.tagName);
        }, ['detailSide', 'viewer', 'playback', 'detail']);
        if (inFrame !== 'frame-body') return inFrame;
        const top = await page.evaluate(() => { const a = document.activeElement; return a && a !== document.body ? 'top:' + (a.id || a.tagName) : 'body'; });
        return top;
      };
      const walk = async (winId, key) => {
        const trail = [];
        for (let i = 1; i <= 20; i++) {
          await page.keyboard.press(key);
          await page.waitForTimeout(60);
          trail.push({ i, at: await focusAt() });
        }
        return trail;
      };
      const firstOut = (trail, winId, label, key) => {
        const out = trail.filter((t) => !String(t.at).startsWith(winId + ':'));
        assert.deepEqual(out, [], `${width}·${theme}: ${label}에서 ${out[0] ? out[0].i : '?'}번째 ${key} 뒤 초점이 창 밖(${out[0] ? out[0].at : '?'})으로 나감 — 걸음 ${JSON.stringify(out.slice(0, 3))}`);
      };

      // ── 상세 판(#detailSide): 오른쪽 페이지가 빈 자리(1440 첫 쪽)는 책 내용이므로, 다음 쪽의 카드를 눌러 창으로 연다.
      if (width === 1440) {
        const label0 = await frame.evaluate(() => document.getElementById('pageLabel').textContent);
        await frame.evaluate(() => document.getElementById('nextBtn').click());
        await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, label0, { timeout: 5000 });
        await page.waitForTimeout(150);
      }
      const openerId = await frame.evaluate(() => { const c = document.querySelector('.moment[data-moment]'); return c ? c.dataset.moment : null; });
      assert.ok(openerId, `${width}·${theme}: 상세를 열 카드가 없음`);
      // 앱의 상세 진입 함수로 연다(사용 경로가 도달하는 같은 함수 — 카드 탭은 읽기 동작이라 상세를 열지 않는다).
      await frame.evaluate((id) => __TRACK59__.showDetail(id), openerId);
      await frame.waitForFunction(() => { const p = document.getElementById('detailSide'); return p && !p.hidden && p.getClientRects().length > 0; }, null, { timeout: 6000 });
      // 초점은 공용 규칙(view-a11y)이 관찰 뒤 0ms 타이머로 옮긴다 — 고정 대기 대신 초점 조건 자체를 기다린다.
      try {
        await frame.waitForFunction(() => !!document.activeElement?.closest?.('#detailSide'), null, { timeout: 8000 });
      } catch { assert.fail(`${width}·${theme}: 상세 판이 열리면 창 안 첫 단추(닫기)로 초점이 가야 함(지금: ${await focusAt()})`); }
      firstOut(await walk('detailSide', 'Tab'), 'detailSide', '상세 판', 'Tab');
      firstOut(await walk('detailSide', 'Shift+Tab'), 'detailSide', '상세 판', 'Shift+Tab');
      await page.keyboard.press('Escape');
      await frame.waitForFunction(() => document.getElementById('detailSide').hidden, null, { timeout: 5000 });
      await frame.waitForFunction(id => document.activeElement?.dataset?.moment === id, openerId, { timeout: 2000 });
      const backCard = await frame.evaluate(() => { const a = document.activeElement; return a && a.dataset ? a.dataset.moment || null : null; });
      assert.equal(backCard, openerId, `${width}·${theme}: 상세 판을 닫으면 누른 카드로 초점이 돌아와야 함(지금: ${backCard})`);

      // ── 크게 보기 창(#viewer): 상세 판 안의 '순간 열기'로 연다.
      await frame.evaluate((id) => __TRACK59__.showDetail(id), openerId);
      await frame.waitForFunction(() => !document.getElementById('detailSide').hidden, null, { timeout: 6000 });
      const viewerBtn = await frame.evaluate(() => { const b = document.querySelector('#detailSide [data-detail-viewer]'); if (!b) return null; b.click(); return true; });
      assert.ok(viewerBtn, `${width}·${theme}: 상세 판 안에서 크게 보기 단추를 찾지 못함`);
      await frame.waitForFunction(() => document.getElementById('viewer').classList.contains('open'), null, { timeout: 6000 });
      await page.waitForTimeout(250);
      firstOut(await walk('viewer', 'Tab'), 'viewer', '크게 보기 창', 'Tab');
      firstOut(await walk('viewer', 'Shift+Tab'), 'viewer', '크게 보기 창', 'Shift+Tab');
      await frame.evaluate(() => document.getElementById('viewerClose').click());
      await frame.waitForFunction(() => !document.getElementById('viewer').classList.contains('open'), null, { timeout: 5000 });
      try {
        await frame.waitForFunction(() => !!document.activeElement?.closest?.('#detailSide'), null, { timeout: 8000 });
      } catch { assert.fail(`${width}·${theme}: 크게 보기 창을 닫으면 열던 단추(상세 판 안)로 초점이 돌아와야 함(지금: ${await focusAt()})`); }

      // ── 재생 창(#playback): '이어 보기' 단추(화면 도구 줄로 옮겨진 노드)로 열고 Esc로 닫는다.
      const playClicked = await frame.evaluate(() => { const b = document.getElementById('playAllBtn'); if (b && !b.hidden) { b.click(); return true; } return false; });
      assert.ok(playClicked, `${width}·${theme}: 이어 보기 단추를 찾지 못함`);
      await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
      await page.waitForTimeout(250);
      firstOut(await walk('playback', 'Tab'), 'playback', '재생 창', 'Tab');
      firstOut(await walk('playback', 'Shift+Tab'), 'playback', '재생 창', 'Shift+Tab');
      // Tab 검사에서는 외부 YouTube iframe에도 초점이 들어간다. 그 문서에는 부모 책의 Escape 처리기가 없으므로,
      // Esc 닫기 계약은 책 문서의 실제 닫기 단추에 초점이 옮겨진 상태에서 확인한다.
      await frame.locator('#pbCloseBottom').focus();
      await frame.waitForFunction(() => document.activeElement?.id === 'pbCloseBottom', null, { timeout: 5000 });
      await page.keyboard.press('Escape');
      await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
      const playBackOk = (v) => v === 'top:playAllBtn' || v === 'frame-out:playAllBtn' || String(v).startsWith('frame-out:');
      let playBack = await focusAt();
      const playDeadline = Date.now() + 8000;
      while (!playBackOk(playBack) && Date.now() < playDeadline) {
        await page.waitForTimeout(100);
        playBack = await focusAt();
      }
      assert.ok(playBackOk(playBack), `${width}·${theme}: 재생 창을 닫으면 이어 보기 단추로 초점이 돌아와야 함(지금: ${playBack})`);

      assert.deepEqual(errors, [], `${width}·${theme}: 화면 오류 ${errors.join(' | ')}`);
      await ctx.close();
    }
  } finally {
    await closeAll(()=>browser?.close(),()=>closeServer(server));
  }
});

test('#2049 책 상세 닫기 뒤 늦게 다시 그려도 같은 카드에 초점이 남는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(String(skip));
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  const failures = [], measurements = [];
  const repeats = Number(process.env.LT_RARE_AC_REPEAT || 1);
  try {
    browser = await chromium.launch({ headless: true, args: ['--lt-rare-ac-2049'] });
    for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(t => { localStorage.setItem('lt41.theme', t); }, theme);
        let tree = createTree({ subject: '초점', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
        tree = addMoment(tree, { subject: '초점', title: '다음 장', date: '2026-11-26', emotion: '설렘', note: '시험', url: 'https://www.youtube.com/watch?v=v0000000002' }, tree.moments[0].id, '2026-11-26T00:00:00Z');
        await ctx.route('**/*', r => {
          const u = new URL(r.request().url());
          if (u.hostname === 'i.ytimg.com') return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>'});
          if (u.origin !== base) return r.abort();
          if (u.pathname === '/api/workspace') return r.fulfill({json:{revision:1,state:{version:1,trees:[tree],prefs:{theme}},subject:'focus-fixture',writeSubjectBound:true}});
          if (u.pathname.startsWith('/api/')) return r.fulfill({json:{ok:true,items:[]}});
          return r.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#my/book', {waitUntil:'load'});
        await page.waitForFunction(() => { const w=document.getElementById('view')?.contentWindow; return w?.__BOOK_USABILITY__ && w.document.querySelector('.moment[data-moment]') && w.document.querySelector('#detailSide').hidden; }, null, {timeout:20000});
        const frame = await (await page.locator('#view').elementHandle()).contentFrame();
        const id = await frame.locator('.moment[data-moment]').first().getAttribute('data-moment');
        for (let i = 0; i < repeats; i++) {
          await frame.evaluate(id => __TRACK59__.showDetail(id), id);
          await frame.waitForFunction(() => !document.querySelector('#detailSide').hidden && document.querySelector('#detailSide').contains(document.activeElement), null, {timeout:6000});
          await page.keyboard.press('Escape');
          await frame.waitForFunction(() => document.querySelector('#detailSide').hidden, null, {timeout:5000});
          await frame.waitForFunction(id => document.activeElement?.dataset?.moment === id, id, {timeout:2000});
          const probe = await frame.evaluate(id => {
            const old = document.activeElement;
            const rect = el => {const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(x=>Math.round(x*100)/100)};
            const before=rect(old);
            dispatchEvent(new Event('lt41-tagline-ready'));
            const card=[...document.querySelectorAll('.moment[data-moment]')].find(el=>el.dataset.moment===id);
            return {replaced:!old.isConnected,before,after:rect(card),focus:document.activeElement?.dataset?.moment===id,active:document.activeElement?.tagName};
          }, id);
          measurements.push({theme,i,...probe});
          if (!probe.replaced || !probe.focus || JSON.stringify(probe.before)!==JSON.stringify(probe.after)) failures.push({theme,i,...probe});
        }
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(()=>browser?.close(),()=>closeServer(server)); }
  console.log('RARE_A '+JSON.stringify({total:measurements.length,fail:failures.length,first:measurements[0],last:measurements.at(-1),examples:failures.slice(0,2)}));
  assert.deepEqual(failures, []);
});

// #1712 후속: 재생 창의 재생기 영역(#pbPlayer)과 상세 판의 원본 링크(A)에 초점이 가면
// 책 단추와 같은 초점 테두리(book.css의 button:focus-visible 규칙 — 2px solid)가 보여야 한다.
// 고치기 전: 재생기는 outline 스타일 none(보이지 않음), 링크는 1px auto(단추의 2px보다 약함).
test('#1712 후속 재생기 영역과 상세 판의 원본 링크도 단추와 같은 초점 테두리를 쓴다 (390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      let tree = createTree({ subject: '초점 점검', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
      tree.title = '초점 책';
      for (let j = 1; j < 5; j++) tree = addMoment(tree, { subject: '초점 점검', title: `두 번째 ${j}`, date: '2026-11-26', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, tree.moments[0].id, `2026-11-26T00:00:0${j}Z`);
      await ctx.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>' }));
      // #1925: 이 시험만 실제 유튜브 응답 시간에 기대고 있었다 — 유튜브를 막거나 4초 늦추면 '재생기 영역으로 Tab이 가지 못함'으로 반드시 실패한다
      // (CI에서 흔들린 원인). 아래 #1785 시험처럼 재생기를 시험용 대역으로 바꿔 바깥 네트워크에 기대지 않게 한다. 초점·테두리 판정은 그대로다.
      await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PLAYER_STUB }));
      await ctx.route('https://www.youtube.com/embed/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PLAYER_FRAME }));
      await ctx.route('**/api/**', (r) => {
        if (/\/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme } }, subject: 'focus-1712', writeSubjectBound: true }) });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await page.goto(`${base}/v41/?account=1#my/book`, { waitUntil: 'load' });
      let frame = null;
      for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => /track59-sketchbook/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
      assert.ok(frame, `${width}·${theme}: 책 프레임이 열리지 않음`);
      await page.waitForTimeout(1800);
      const outlineOf = async () => frame.evaluate(() => {
        const a = document.activeElement;
        if (!a || a === document.body) return { active: 'body' };
        const cs = getComputedStyle(a);
        const win = a.closest('#detailSide') ? 'detailSide' : a.closest('#playback') ? 'playback' : '';
        return { active: a.id || a.tagName, win, style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor };
      });
      // 단추 기준값: 상세 판 안의 단추(닫기)에 Tab으로 초점을 준 뒤 재고, 그 값을 기준으로 맞춘다.
      const openerId = await frame.evaluate(() => document.querySelector('.moment[data-moment]')?.dataset.moment || null);
      assert.ok(openerId, `${width}·${theme}: 카드가 없음`);
      await frame.evaluate((id) => __TRACK59__.showDetail(id), openerId);
      await frame.waitForFunction(() => document.getElementById('detailSide') && !document.getElementById('detailSide').hidden, null, { timeout: 6000 });
      await page.waitForTimeout(200);
      let cur = await outlineOf();
      assert.equal(cur.active, 'BUTTON', `${width}·${theme}: 상세 판이 열리면 닫기 단추에 초점이 있어야 함(지금: ${cur.active})`);
      const buttonOutline = { width: cur.width, color: cur.color };
      assert.equal(buttonOutline.width, '2px', `${width}·${theme}: 단추 초점 두께 기준은 2px(지금: ${buttonOutline.width})`);
      // 상세 판 안의 원본 링크(A)로 Tab을 옮겨 재고, 단추와 같은 두께·색인지 검사한다.
      let link = null;
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(80);
        cur = await outlineOf();
        if (cur.win === 'detailSide' && cur.active === 'A') { link = cur; break; }
        if (cur.win !== 'detailSide') break;
      }
      assert.ok(link, `${width}·${theme}: 상세 판 안의 원본 링크로 Tab이 가지 못함`);
      assert.notEqual(link.style, 'none', `${width}·${theme}: 원본 링크 초점 테두리 스타일이 none임`);
      assert.equal(link.width, buttonOutline.width, `${width}·${theme}: 원본 링크 초점 두께가 단추와 다름(링크 ${link.width} vs 단추 ${buttonOutline.width})`);
      assert.equal(link.color, buttonOutline.color, `${width}·${theme}: 원본 링크 초점 색이 단추와 다름(링크 ${link.color} vs 단추 ${buttonOutline.color})`);
      await page.keyboard.press('Escape');
      await frame.waitForFunction(() => document.getElementById('detailSide').hidden, null, { timeout: 5000 });
      await page.waitForTimeout(150);

      // 재생 창의 재생기 영역(#pbPlayer): Tab으로 초점을 옮겨 재고, 단추와 같은 두께·색인지 검사한다.
      const playClicked = await frame.evaluate(() => { const b = document.getElementById('playAllBtn'); if (b && !b.hidden) { b.click(); return true; } return false; });
      assert.ok(playClicked, `${width}·${theme}: 이어 보기 단추를 찾지 못함`);
      await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
      await page.waitForTimeout(400);
      let player = null;
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(200);
        cur = await outlineOf();
        if (cur.active === 'pbPlayer' && cur.win === 'playback') {
          // 재생기는 바깥 iframe이라 초점이 가도 자기 테두리 유사 클래스가 맞지 않는다 —
          // 재생 창이 무대(.playback-stage)에 표시를 붙이므로 무대 테두리를 검사한다.
          await page.waitForTimeout(400);
          player = await frame.evaluate(() => { const s = document.querySelector('.playback-stage'); const cs = getComputedStyle(s); return { active: 'pbPlayer', win: 'playback', style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor, marked: s.classList.contains('player-focus') }; });
          break;
        }
        if (cur.win !== 'playback') break;
      }
      assert.ok(player, `${width}·${theme}: 재생기 영역으로 Tab이 가지 못함`);
      assert.equal(player.marked, true, `${width}·${theme}: 재생기에 초점이 있으면 무대에 표시가 붙어야 함`);
      assert.notEqual(player.style, 'none', `${width}·${theme}: 재생기 영역 초점 테두리 스타일이 none임(보이지 않음)`);
      assert.equal(player.width, buttonOutline.width, `${width}·${theme}: 재생기 영역 초점 두께가 단추와 다름(재생기 ${player.width} vs 단추 ${buttonOutline.width})`);
      assert.equal(player.color, buttonOutline.color, `${width}·${theme}: 재생기 영역 초점 색이 단추와 다름(재생기 ${player.color} vs 단추 ${buttonOutline.color})`);
      assert.deepEqual(errors, [], `${width}·${theme}: 화면 오류 ${errors.join(' | ')}`);
      await ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #1712 후속: 재생 창 열고 닫기를 반복해도 재생기 초점 표시가 쌓이지 않는다(1440·밤).
// 감시는 overlay 위임 리스너 한 벌(모듈 초기화 때 한 번)이므로, 반복해도 표시가 정확히
// 켜졌다 꺼져야 하고 닫힌 뒤에는 표시가 남지 않는다.
test('#1712 후속: 재생 창 열고 닫기를 반복해도 재생기 초점 표시가 쌓이지 않는다 (1440·밤)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, 'night');
    let tree = createTree({ subject: '초점 점검', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
    tree.title = '초점 책';
    for (let j = 1; j < 5; j++) tree = addMoment(tree, { subject: '초점 점검', title: `두 번째 ${j}`, date: '2026-11-26', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, tree.moments[0].id, `2026-11-26T00:00:0${j}Z`);
    await ctx.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>' }));
    await ctx.route('**/api/**', (r) => {
      if (/\/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme: 'night' } }, subject: 'focus-1712', writeSubjectBound: true }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await page.goto(`${base}/v41/?account=1#my/book`, { waitUntil: 'load' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => /track59-sketchbook/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
    assert.ok(frame, '책 프레임이 열리지 않음');
    await page.waitForTimeout(1800);
    const stageMarked = () => frame.evaluate(() => { const s = document.querySelector('.playback-stage'); return { marked: s ? s.classList.contains('player-focus') : null, open: !!document.getElementById('playback')?.classList.contains('open') }; });
    for (const cycle of [1, 2]) {
      const clicked = await frame.evaluate(() => { const b = document.getElementById('playAllBtn'); if (b && !b.hidden) { b.click(); return true; } return false; });
      assert.ok(clicked, `반복 ${cycle}: 이어 보기 단추를 찾지 못함`);
      await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
      await page.waitForTimeout(400);
      let st = await stageMarked();
      assert.equal(st.marked, false, `반복 ${cycle}: 재생기에 초점을 주기 전에 표시가 켜져 있으면 안 됨`);
      let player = false;
      for (let i = 0; i < 14; i++) {
        await page.keyboard.press('Tab');
        await page.waitForTimeout(200);
        if (await frame.evaluate(() => document.activeElement && document.activeElement.id === 'pbPlayer')) { player = true; break; }
        if (!(await frame.evaluate(() => !!document.activeElement.closest('#playback')))) break;
      }
      assert.ok(player, `반복 ${cycle}: 재생기 영역으로 Tab이 가지 못함`);
      await page.waitForTimeout(300);
      st = await stageMarked();
      assert.equal(st.marked, true, `반복 ${cycle}: 재생기에 초점이 있으면 표시가 켜져야 함`);
      await frame.evaluate(() => document.getElementById('pbClose').click());
      await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
      await page.waitForTimeout(200);
      st = await stageMarked();
      assert.equal(st.marked, false, `반복 ${cycle}: 닫은 뒤에도 표시가 남아 있음`);
    }
    // 닫지 않고 이어 보기를 다시 불러도(조기 반환) 닫으면 표시가 정리된다.
    await frame.evaluate(() => { const b = document.getElementById('playAllBtn'); if (b && !b.hidden) b.click(); });
    await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
    await frame.evaluate(() => { if (typeof __TRACK59__?.openPlayback === 'function') void __TRACK59__.openPlayback(); });
    await page.waitForTimeout(300);
    await frame.evaluate(() => document.getElementById('pbClose').click());
    await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
    await page.waitForTimeout(200);
    assert.equal((await stageMarked()).marked, false, '이어 보기를 닫기 없이 다시 불러 닫은 뒤에도 표시가 남아 있음');
    assert.deepEqual(errors, [], `화면 오류 ${errors.join(' | ')}`);
    await ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#1365 book 전체 덮개 초점과 닫기', { skip: REQUIRE ? false : skip, timeout: 300000 }, async t => {
  if (skip) assert.fail(skip);
  await testFullOverlays(t, await overlayFixture(t, chromium, 'book'), bookOverlays);
});

test('#1757 순간 목차는 바깥 클릭·Esc로 닫히고 초점이 연 단추로 돌아간다 (#1760 확대 글자)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const tag = `${width}x${height}/${theme}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height } });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
      let frame = null;
      for (let i = 0; i < 80 && !frame; i++) {
        frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
        if (!frame) await page.waitForTimeout(200);
      }
      assert.ok(frame, `${tag}: 책 프레임이 열리지 않음`);
      await page.waitForTimeout(1200);
      const lens = await frame.evaluate(() => {
        const b = document.getElementById('lensBtn');
        const bar = document.querySelector('.lt-screen-toolbar');
        return { text: (b.innerText || '').trim(), aria: b.getAttribute('aria-label'), overflow: bar.scrollWidth - bar.clientWidth };
      });
      assert.ok(lens.text.includes('확대') && lens.aria.includes('확대'), `${tag}: 확대 단추에 기능 글자와 읽기 이름 ${JSON.stringify(lens)}`);
      assert.equal(lens.overflow, 0, `${tag}: 도구 줄 가로 넘침 0`);
      const open = await frame.evaluate(() => {
        const b = document.getElementById('bookDisplayList');
        b.focus(); b.click();
        const p = document.getElementById('archivePanel');
        const bar = document.querySelector('.lt-screen-toolbar');
        return { isOpen: p.classList.contains('open'), bg: getComputedStyle(p).backgroundColor, pz: +getComputedStyle(p).zIndex, tz: +getComputedStyle(bar).zIndex, panel: (() => { const r = p.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) }; })() };
      });
      assert.equal(open.isOpen, true, `${tag}: 목차가 열림`);
      assert.ok(open.pz > open.tz, `${tag}: 목차가 도구 줄 위`);
      assert.equal(open.bg, 'rgba(16, 11, 14, 0.72)', `${tag}: 합친 목차 창은 가득 채운 어두운 막으로 뒤 단추가 가려짐 ${open.bg}`);
      const viewBox = await page.locator('#view').boundingBox();
      await page.mouse.click((viewBox?.x ?? 0) + 8, (viewBox?.y ?? 0) + 8);
      await page.waitForTimeout(250);
      let state = await frame.evaluate(() => ({ open: document.getElementById('archivePanel').classList.contains('open'), active: document.activeElement && document.activeElement.id }));
      assert.equal(state.open, false, `${tag}: 바깥 클릭으로 닫힘`);
      assert.equal(state.active, 'bookDisplayList', `${tag}: 바깥 클릭 뒤 초점이 연 단추로 복귀`);
      await frame.evaluate(() => { const b = document.getElementById('bookDisplayList'); b.focus(); b.click(); document.getElementById('singleViewBtn').focus(); });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
      state = await frame.evaluate(() => ({ open: document.getElementById('archivePanel').classList.contains('open'), active: document.activeElement && document.activeElement.id }));
      assert.equal(state.open, false, `${tag}: 초점이 판 밖에 있어도 Esc로 닫힘`);
      assert.equal(state.active, 'bookDisplayList', `${tag}: Esc 뒤 초점이 연 단추로 복귀`);
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// #1785: 재생 창의 재생기(다른 출처 iframe)에 초점이 있으면 Esc를 책 문서가 받지 못한다.
// 재생기 안에서 Tab으로 나오면 닫기 단추에 초점이 가고, Enter로 닫으면 연 단추(이어 보기)로 돌아와야 한다.
// 재생기는 바깥망 없이 시험용 다른 출처 iframe으로 바꿔 쓴다(YouTube 스크립트·임베드 주소를 가로채 대신 준다).
const PLAYER_STUB = `(function () {
  function Player(host, options) {
    var self = this;
    var frame = document.createElement('iframe');
    frame.id = host.id;
    frame.title = '시험용 재생기';
    frame.src = 'https://www.youtube.com/embed/stub-video';
    host.replaceWith(frame);
    this._frame = frame;
    setTimeout(function () { if (options && options.events && options.events.onReady) options.events.onReady({ target: self }); }, 30);
  }
  Player.prototype.playVideo = function () {};
  Player.prototype.pauseVideo = function () {};
  Player.prototype.seekTo = function () {};
  Player.prototype.loadVideoById = function () {};
  Player.prototype.getCurrentTime = function () { return 0; };
  Player.prototype.getDuration = function () { return 60; };
  Player.prototype.getPlayerState = function () { return 2; };
  Player.prototype.getIframe = function () { return this._frame; };
  Player.prototype.destroy = function () { if (this._frame) this._frame.remove(); };
  window.YT = { Player: Player };
  if (typeof window.onYouTubeIframeAPIReady === 'function') window.onYouTubeIframeAPIReady();
})();`;
const PLAYER_FRAME = '<!doctype html><html lang="ko"><body style="margin:0;background:#000"><button type="button" id="stubInner">시험 재생기 안 단추</button><button type="button" id="stubInner2">시험 재생기 안 단추 둘</button></body></html>';

test('#1785 재생 창의 재생기 안에서 Tab으로 나오면 닫기 단추로 가고, Enter로 닫으면 연 단추로 돌아온다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 초점 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    let tree = createTree({ subject: '재생 초점', title: '첫 장', date: '2026-11-25', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, '2026-11-25T00:00:00Z');
    tree.title = '재생 초점 책';
    for (let j = 1; j < 3; j++) tree = addMoment(tree, { subject: '재생 초점', title: `두 번째 ${j}`, date: '2026-11-26', emotion: '설렘', note: '시험 기록', url: 'https://www.youtube.com/watch?v=v0000000001' }, tree.moments[0].id, `2026-11-26T00:00:0${j}Z`);
    await ctx.route('**/i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"></svg>' }));
    await ctx.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: 'v0000000001', title: '영상', authorName: '채널', thumbnailUrl: '' }) }));
    await ctx.route('https://www.youtube.com/iframe_api', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PLAYER_STUB }));
    await ctx.route('https://www.youtube.com/embed/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: PLAYER_FRAME }));
    await ctx.route('**/api/**', (r) => {
      if (/\/api\/workspace/.test(r.request().url())) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme: 'night' } }, subject: 'focus-1785', writeSubjectBound: true }) });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message || e)));
    await page.goto(`${base}/v41/?account=1#my/book`, { waitUntil: 'load' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find((f) => /track59-sketchbook/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
    assert.ok(frame, '책 프레임이 열리지 않음');
    await page.waitForTimeout(1800);
    // 키보드로 이어 보기 단추에 초점을 두고 Enter로 연다(창을 닫으면 이 단추로 돌아와야 한다).
    const hasOpener = await frame.evaluate(() => { const b = document.getElementById('playAllBtn'); return !!b && !b.hidden; });
    assert.ok(hasOpener, '이어 보기 단추를 찾지 못함');
    await frame.locator('#playAllBtn').focus();
    await page.keyboard.press('Enter');
    await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
    await frame.waitForFunction(() => document.getElementById('pbPlayer')?.tagName === 'IFRAME', null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const activeId = () => frame.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName) : ''; });

    // 1) Tab으로 재생기(iframe) 안까지 간다.
    let reached = false;
    for (let i = 0; i < 30 && !reached; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(80); reached = (await activeId()) === 'pbPlayer'; }
    assert.ok(reached, '창 안의 Tab 순서로 재생기(iframe)까지 초점이 간다');

    // 2) 재생기 안에서 Tab을 한 번 더 누르면 창 안의 닫기 단추에 초점이 와야 한다.
    // 재생기 안의 Tab 순서는 재생기 내부에 달렸으니 밖으로 처음 나가는 자리를 본다.
    const trail = [];
    let leftTo = null;
    for (let i = 0; i < 12 && leftTo === null; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(120); const id = await activeId(); trail.push(id); if (id !== 'pbPlayer') leftTo = id; }
    assert.equal(leftTo, 'pbCloseBottom', '재생기 밖으로 처음 나간 초점은 닫기 단추(pbCloseBottom)여야 한다 — 걸음: ' + trail.join(' > '));
    const closeBox = await frame.evaluate(() => { const b = document.getElementById('pbCloseBottom'); const r = b.getBoundingClientRect(); return { w: r.width, h: r.height, name: b.textContent.trim() }; });
    assert.ok(closeBox.w >= 44 && closeBox.h >= 44, '닫기 단추는 44×44 이상이다: ' + JSON.stringify(closeBox));
    assert.match(closeBox.name, /닫기 \(Esc\)/, '닫기 단추 글자에 Esc 안내가 있다');

    // 3) Enter로 닫으면 창이 닫히고, 초점은 이어 보기 단추로 돌아온다.
    await page.keyboard.press('Enter');
    await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
    await page.waitForTimeout(150);
    assert.equal(await activeId(), 'playAllBtn', '닫은 뒤 초점은 연 단추(이어 보기)에 있다');

    // 4) 다시 열고 재생기에서 나온 뒤 Esc로도 닫힌다(닫기 단추에 초점이 있으면 Esc가 책 문서에서 닫는다).
    await page.keyboard.press('Enter');
    await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 8000 });
    await frame.waitForFunction(() => document.getElementById('pbPlayer')?.tagName === 'IFRAME', null, { timeout: 15000 });
    await page.waitForTimeout(300);
    let inside = false;
    for (let i = 0; i < 30 && !inside; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(80); inside = (await activeId()) === 'pbPlayer'; }
    assert.ok(inside, '두 번째 열기에서도 Tab으로 재생기까지 간다');
    let back = null;
    for (let i = 0; i < 12 && back === null; i++) { await page.keyboard.press('Tab'); await page.waitForTimeout(120); const id = await activeId(); if (id !== 'pbPlayer') back = id; }
    assert.equal(back, 'pbCloseBottom', '두 번째 열기에서도 재생기 밖으로 나가면 닫기 단추다');
    await page.keyboard.press('Escape');
    await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 5000 });
    assert.deepEqual(errors, [], `화면 오류 ${errors.join(' | ')}`);
    await ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#1924 순간 3000개 책에서 모든 장을 넘기고 두 목차는 보이는 줄만 그린다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async () => {
  if (skip) assert.fail(skip);
  const count = 3000;
  const date = '2026-11-30', keptAt = date + 'T00:00:00Z';
  const video = 'https://www.youtube.com/watch?v=b0000000001';
  const tree = createTree({ subject: '책 시험', title: '첫 순간', date, emotion: '설렘', note: '기억', url: video }, keptAt);
  const seed = tree.moments[0];
  const ids = Array.from({ length: count }, (_, i) => 'book-moment-' + (i + 1));
  tree.moments = ids.map((id, i) => ({
    ...seed, id, title: '순간 ' + (i + 1), parentId: ids[i - 1] ?? null, url: i % 30 === 0 ? video : '',
    relation: i % 3 === 1 ? '이 순간을 오래 기억하고 싶어서 앞 장에 담았던 마음과 다시 이어 보았다.' : ''
  }));
  const workspace = JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme: 'night' } },
    subject: 'book-many-fixture', writeSubjectBound: true });
  const thumbnail = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser, ctx;
  try {
    browser = await chromium.launch({ headless: true });
    ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/png', body: thumbnail });
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/workspace') return route.fulfill({ contentType: 'application/json', body: workspace });
      if (url.pathname === '/api/account') return route.fulfill({ json: { ok: true, subject: 'book-many-fixture' } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [], shares: [] } });
      return route.continue();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base + '/v41/?account=1#my/book?tree=' + tree.id + '&moment=' + ids[0]);
    const waitForMoment = momentId => page.waitForFunction(id => {
      const iframe = document.querySelector('#view:not([hidden])');
      return iframe?.contentWindow?.__BOOK_USABILITY__ &&
        iframe.contentDocument.querySelector('#mobileContent .moment')?.dataset.moment === id;
    }, momentId);
    await waitForMoment(ids[0]);
    const bookFrame = () => page.frames().find(f => f.url().includes('track59-sketchbook'));
    let frame = bookFrame();
    const pageMoments = () => frame.locator('#mobileContent .moment[data-moment]');
    assert.equal(await pageMoments().count(), 1, '처음에는 지금 읽는 순간 하나만 그린다');
    assert.equal(await pageMoments().first().getAttribute('data-moment'), ids[0]);

    const walked = await frame.evaluate(async count => {
      const next = document.getElementById('nextBtn');
      const shown = () => document.querySelector('#mobileContent .moment[data-moment]')?.dataset.moment;
      const visited = [shown()];
      while (!next.disabled && visited.length <= count) {
        next.click();
        visited.push(shown());
        if (visited.length % 50 === 0) await new Promise(done => setTimeout(done, 0));
      }
      return visited;
    }, count);
    assert.deepEqual(walked.slice(0, 2), ids.slice(0, 2), '다음 장에 새 순간이 바로 그려진다');
    assert.deepEqual(walked, ids, '끝 장까지 순서대로 모든 순간을 읽는다');
    assert.equal(await frame.locator('#pageLabel').textContent(), '3000 / 3000');

    await page.waitForFunction(id => location.hash.includes('moment=' + id), ids.at(-1));
    await page.reload();
    await waitForMoment(ids.at(-1));
    frame = bookFrame();
    await frame.locator('#bookDisplayList').evaluate(button => button.click());
    const flow = frame.locator('#overviewFlow');
    const rows = flow.locator('.journey-item');
    assert.ok(await rows.count() < 25, '이어진 순서는 처음에 25줄 미만만 그린다');
    assert.match(await frame.locator('#journeySummary').textContent(), /^3000단계/);
    await frame.waitForFunction(() => document.activeElement.id === 'archiveClose');
    await rows.first().focus();
    await flow.evaluate(list => { list.scrollTop = list.scrollHeight; });
    await flow.locator('[data-focus="' + ids.at(-1) + '"]').waitFor();
    assert.ok(await rows.count() < 25, '끝으로 스크롤해도 열린 줄 수는 일정하다');
    await frame.evaluate(() => new Promise(done => setTimeout(done, 150)));
    assert.equal(await frame.evaluate(() => document.activeElement.dataset.focus), ids[0], '스크롤 뒤에도 그 줄의 초점이 남는다');
    await page.keyboard.press('Tab');
    assert.equal(await frame.evaluate(() => document.activeElement.dataset.focus), ids[1], '탭은 아직 그리지 않은 다음 줄에 닿는다');
    await frame.waitForFunction(() => document.querySelector('#overviewFlow .journey-thumb img')?.naturalWidth > 0);

    await frame.locator('#tocSpreadBtn').click();
    const spreads = frame.locator('#tocSpreads');
    assert.ok(await spreads.locator('.journey-item').count() < 25, '장별 전체도 보이는 줄만 그린다');
    assert.equal(await flow.locator('.journey-item').count(), 0, '닫힌 보기는 줄을 비운다');
    assert.equal(await frame.locator('#journeySummary').textContent(), '3000개 · 1500장');
    await spreads.evaluate(list => { list.scrollTop = list.scrollHeight; });
    await spreads.locator('[data-focus="' + ids.at(-1) + '"]').click();
    await frame.locator('#archivePanel:not(.open)').waitFor({ state: 'hidden' });
    assert.equal(await pageMoments().first().getAttribute('data-moment'), ids.at(-1), '목차 끝 순간을 골라 그 장에 닿는다');
    assert.deepEqual(errors, []);
  } finally {
    await closeAll(() => ctx?.close(), () => browser?.close(), () => closeServer(server));
  }
});
