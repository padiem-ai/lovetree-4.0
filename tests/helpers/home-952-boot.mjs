// #952 첫 화면 시험 공용 준비: 브라우저·서버·가짜 작업공간·첫 화면 부팅(boot952)을 한곳에 둔다.
// v41-home-screen-952.test.mjs와 v41-home-screen-952-moments.test.mjs가 함께 쓴다.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './screen-audit.mjs';
import { createTree, addMoment } from '../../public/v41/domain.mjs';

const REQUIRE952 = process.env.LT_HOME_952_REQUIRE === '1';
let chromium952 = null;
let skip952 = false;
try {
  ({ chromium: chromium952 } = await import('playwright'));
  if (!existsSync(chromium952.executablePath())) skip952 = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip952 = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE952 && !existsSync(new URL('../../dist/v41/home.html', import.meta.url))) skip952 = '빌드 결과가 없어 실행 시험을 건너뜀';

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });

function tree952({ subject, count, youtube = false }) {
  const input = i => ({ subject, title: '시험 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록', url: youtube && i % 2 === 0 ? 'https://www.youtube.com/watch?v=abc123DEF4' + i : '' });
  const clock = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  return t;
}

// 안쪽 문서가 새로 떠서 부팅 표식(__boot952)이 없어질 때까지 기다린다(전: 250ms씩 쉬며 40번 — 같은 10초 한도, #1961).
const bootMarkerGone952 = (page, timeout = 10000) => page.waitForFunction(() => {
  try { return (document.querySelector('#view')?.contentWindow?.__boot952 ?? null) === null; } catch { return false; }
}, null, { timeout }).then(() => true, () => false);
// #2817: clock을 주면 페이지를 열기 전에 Playwright 가짜 시계를 설치한다(우리 타이머가 실제로 흐르는 시간을 기다리지 않게).
// 값은 page.clock.install의 { time } 이나 true(지금 시각). 설치 뒤에도 시계는 실제 시간처럼 흐르고, fastForward로만 앞당긴다.
async function boot952(browser, { width = 1440, height = width === 390 ? 844 : 900, member = false, motion = 'reduce', initStorage = {}, initStorageOnce = false, routes = {}, thumb = THUMB, waitUntil = 'load', initScript = null, port = Number(process.env.LT_TEST_PORT) || 0, touch = false, server: sharedServer = null, lang = '', clock = null } = {}) {
  const ownsServer = !sharedServer;
  const server = sharedServer || await serve({}, { port });
  const base = `http://127.0.0.1:${server.address().port}`;
  // #1923의 54번: 아래 어디서든 던지면 부른 쪽은 반환값을 못 받아 닫을 수 없다 — 여기서 맥락·서버를 닫고 다시 던진다.
  let ctx;
  try {
  // 서비스 워커 요청에는 프레임이 없어, 시험이 끝난 뒤 늦게 도착하면 unhandledRejection으로 잡을 실패시킨다(#2146).
  // 이 화면은 서비스 워커를 쓰지 않으므로 막는다.
  ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: motion, hasTouch: touch, isMobile: touch, serviceWorkers: 'block' });
  await ctx.addInitScript(({entries,once}) => {
    // #1696: 초기 캐시 한 번만 심는 경우, iframe 재적재가 오래된 값을 다시 쓰지 않는다.
    try { if(once&&localStorage.getItem('lt1696.initial-seeded')==='1') return; } catch {}
    for (const [k, v] of Object.entries(entries)) { try { localStorage.setItem(k, v); } catch {} }
    if(once)try{localStorage.setItem('lt1696.initial-seeded','1')}catch{}
  }, {entries:initStorage,once:initStorageOnce});
  if (initScript) await ctx.addInitScript(initScript);
  const trees = [tree952({ subject: '좋아하는 순간들', count: 8, youtube: true }), tree952({ subject: '여름', count: 3 })];
  const workspace = { revision: 1, state: { version: 1, trees, prefs: { displayName: '화면검사 시험계정' } }, subject: 'visual-audit-fake', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' || u.hostname === 'audit.invalid' ? thumb(route, u) : route.abort();
    for (const [pattern, handler] of Object.entries(routes)) {
      if (new RegExp(pattern).test(u.pathname + u.search)) return handler(route, u);
    }
    if (u.pathname === '/api/workspace' && member) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error?.message || error)));
  if (clock) await page.clock.install(clock === true ? {} : { time: clock });
  await page.goto(`${base}/v41/${member ? '?account=1' : ''}${lang ? (member ? '&' : '?') + 'lang=' + lang : ''}#home`, { waitUntil });
  if (member) {
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  }
  await page.frameLocator('#view').locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
  // 셸은 두 장(#view·#view-next)을 교대한다(#428) — 숨은 장이 about:blank로 비워질 때까지 기다려
  // 교체가 끝난 뒤 보이는 장(#view)에 붙은 프레임을 골라야 한다.
  await page.waitForFunction(() => {
    const f = document.getElementById('view-next');
    try { return !f || f.contentWindow.location.href === 'about:blank'; } catch { return false; }
  }, null, { timeout: 15000 }).catch(() => {});
  const handle = await page.evaluateHandle(() => document.getElementById('view'));
  const frame = await handle.asElement().contentFrame();
  assert.ok(frame, '첫 화면 프레임을 찾았다: ' + page.frames().map(f => f.url()).join(' | '));
  return { server, ctx, page, frame, base, ownsServer, errors };
  } catch (error) {
    await ctx?.close().catch(() => {});
    if (ownsServer) await new Promise(resolve => server.close(resolve));
    throw error;
  }
}

async function close952({ server, ctx, ownsServer = true }) {
  await ctx.close();
  if (ownsServer) await new Promise(r => server.close(r));
}

// #1887 순간 목록 열기 — 휴대폰 목록 시험(분할한 두 파일 모두)이 쓴다.
export async function openList1887(h) {
  const frame = h.frame;
  await frame.evaluate(() => {
    const trigger = document.getElementById('orbit').shadowRoot.querySelector('[data-do=moments],[data-do=index]');
    trigger.focus();
    trigger.click();
  });
  await frame.locator('dialog[open] .index-list').waitFor({ state: 'visible', timeout: 8000 });
  await h.page.waitForTimeout(250);
  return frame;
}

export { REQUIRE952, skip952, chromium952, THUMB, tree952, bootMarkerGone952, boot952, close952 };
