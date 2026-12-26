// 5.1 방 주소(/v51/room): 열 수 없는 방이면 안내가 한 번 뜨고 그대로 있다. 닫으면 홈으로 가고, 같은 방 주소로 되돌아가 다시 여는 일이 없다.
// 전에는 회원이 코드 없이 열면 뒤로 가기와 다시 열기가 끝없이 되풀이됐다(검은 화면, 방 요청도 그때마다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }

const GONE = '방을 열 수 없어요';
let clock = null;

async function world(t, { fail = null } = {}) {
  clock = new Date();
  const state = { fail };
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' }, now: () => clock, fail: (path, method) => state.fail?.(path, method) || null });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  // who: '' 는 손님
  const open = async (who, width = 390) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, locale: 'ko-KR', reducedMotion: 'reduce' });
    if (who) await ctx.addCookies([{ name: 'lt5test', value: who, url: server.origin }]);
    await ctx.addInitScript(() => {
      localStorage.setItem('lt72.lang', 'ko');
      const taste = {}; for (const id of ['tester_a', 'tester_b', 'tester_c']) taste[id] = { asked: true };
      if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify(taste));
      // 이 문서에서 주소 기록을 움직인 횟수: 새 칸 · 뒤로 · 앞으로, 그리고 바뀐 주소
      const moves = window.__moves = { push: 0, back: 0, pop: 0, urls: [] };
      let at = location.href;
      const see = () => { if (location.href !== at) { at = location.href; moves.urls.push(location.pathname + location.search); } };
      for (const [name, key] of [['pushState', 'push'], ['back', 'back'], ['go', 'back'], ['replaceState', '']]) {
        const own = history[name]; history[name] = function (...given) { if (key) moves[key] += 1; const out = own.apply(this, given); see(); return out; };
      }
      addEventListener('popstate', () => { moves.pop += 1; see(); }, true);
    });
    const p = await ctx.newPage(), errors = [], asks = [];
    p.on('pageerror', (e) => errors.push(String(e)));
    p.on('request', (r) => { if (new URL(r.url()).pathname === '/api/v5/rooms') asks.push(r.method()); });
    const title = (text, label) => p.waitForFunction((text) => { const r = document.getElementById('arcade')?.shadowRoot; return !!r?.querySelector('#modal[open]') && r.querySelector('#dialogTitle')?.textContent === text; }, text, { timeout: 15000 })
      .catch(async (e) => { throw new Error(label + ' "' + text + '": ' + JSON.stringify(await look()) + ' ' + JSON.stringify(asks.length) + ' ' + e.message.split('\n')[0]); });
    const look = () => p.evaluate(() => { const r = document.getElementById('arcade')?.shadowRoot; return { path: location.pathname + location.search, on: Arcade.on, open: !!r?.querySelector('#modal[open]'), title: r?.querySelector('#dialogTitle')?.textContent || '', home: !!r?.querySelector('#roomHome'), login: !!r?.querySelector('#goLogin'), moves: window.__moves }; });
    const up = () => p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Arcade === 'object', null, { timeout: 20000 });
    // 그대로 있는가: 그 사이 주소 기록이 움직이거나 방을 다시 묻지 않는다
    const quiet = async (label, ms = 700) => {
      const before = await look(), n = asks.length; await p.waitForTimeout(ms); const after = await look();
      assert.deepEqual(after, before, label + ': 그대로 있다'); assert.equal(asks.length, n, label + ': 방을 다시 묻지 않는다'); return after;
    };
    const press = (sel) => p.locator('#arcade').locator(sel).click();
    // 닫으면 홈에 있고 다시 열리지 않는다
    const closed = async (label, path = '/v51/') => {
      await p.waitForFunction((path) => location.pathname === path && !Arcade.on, path, { timeout: 8000 }).catch(async () => { throw new Error(label + ' 닫은 뒤 ' + path + ': ' + JSON.stringify(await look())); });
      const at = await quiet(label + ' 닫은 뒤'); assert.deepEqual([at.on, at.path], [false, path], label + ': 닫힌 채 ' + path);
    };
    return { ctx, p, errors, asks, title, look, up, quiet, press, closed, go: (path) => p.goto(server.origin + path, { waitUntil: 'load' }) };
  };
  const ask = async (who, body) => {
    const res = await fetch(server.origin + '/api/v5/rooms', { method: 'POST', headers: { 'content-type': 'application/json', origin: server.origin, cookie: 'lt5test=' + who }, body: JSON.stringify(body) });
    const out = await res.json(); assert.ok(res.ok, JSON.stringify(out)); return out.room;
  };
  return { server, open, ask, state };
}

test('5.1 방 주소: 회원이 코드 없이 열면 3초 동안 주소가 바뀌지 않고 방 요청도 없으며, 안내와 [홈으로]가 눌린다. ✕ 와 Esc 로 닫아도 다시 열리지 않는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { open } = await world(t);
  const run = async (width, who, way) => {
    const what = width + ' ' + (who ? '회원' : '손님') + ' ' + way, d = await open(who, width);
    await d.go('/v51/room'); await d.p.waitForTimeout(3000);
    assert.deepEqual([d.asks.length, (await d.look()).moves], [0, { push: 0, back: 0, pop: 0, urls: [] }], what + ': 3초 동안 방 요청 0, 주소 바뀐 횟수 0');
    await d.title(GONE, what);
    const at = await d.quiet(what);
    assert.deepEqual([at.path, at.title, at.home, at.login], ['/v51/room', GONE, true, false], what + ': 안내와 [홈으로]');
    assert.ok(await d.p.locator('#arcade').locator('#roomHome').isVisible(), what + ': [홈으로]가 보인다');
    if (way === 'Escape') await d.p.keyboard.press('Escape'); else await d.press(way);
    await d.closed(what);
    assert.deepEqual([d.asks, d.errors], [[], []], what + ': 끝까지 방 요청 0 · 오류 0');
    await d.ctx.close();
  };
  for (const width of [390, 1366]) for (const way of ['#roomHome', '.exit', 'Escape']) await Promise.all(['subject-a', ''].map((who) => run(width, who, way)));
});

test('5.1 방 주소: 없는 코드 · 끝난 방 · 시간이 지난 방 · 가득 찬 방 · 서버 실패에서 회원과 손님 모두 한 번만 묻고 안내에 머문다. 닫으면 홈이고, 뒤로 갔다가 앞으로 와도 되풀이하지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async (t) => {
  const { open, ask, state } = await world(t);
  const closed = (await ask('subject-a', { action: 'create', game: 'duo' })).key; await ask('subject-a', { action: 'leave', key: closed });
  const full = (await ask('subject-a', { action: 'create', game: 'duo' })).key; await ask('subject-b', { action: 'join', key: full });
  const old = (await ask('subject-b', { action: 'create', game: 'duo' })).key;
  const missing = 'A'.repeat(24);
  const cases = [['없는 코드', missing, GONE, '로그인'], ['짧은 코드', 'nope', GONE, '로그인'], ['끝난 방', closed, '닫힌 방이에요', '닫힌 방이에요'], ['가득 찬 방', full, '방이 찼어요', '방이 찼어요'],
    ['서버 실패', missing, GONE, '로그인', () => ({ status: 503, code: 'v5_rooms_unavailable' })], ['시간이 지난 방', old, '방 시간이 끝났어요', '방 시간이 끝났어요', null, 25]];
  for (const [name, key, said, guestSaid, fail, hours] of cases) {
    if (hours) clock = new Date(Date.now() + hours * 3600e3);
    state.fail = fail ? (path) => path === '/api/v5/rooms' ? fail() : null : null;
    await Promise.all(['subject-c', ''].map(async (who) => {
      const what = name + ' ' + (who ? '회원' : '손님'), text = who ? said : guestSaid;
      // 새 탭에서 바로
      const d = await open(who); await d.go('/v51/room?k=' + key); await d.title(text, what); const once = d.asks.length;
      assert.ok(once >= 1 && once <= 2, what + ': 처음 물은 횟수 ' + once);
      await d.quiet(what); await d.press('.exit'); await d.closed(what);
      // 놀이 화면에서 온 뒤: 뒤로 → 앞으로
      await d.go('/v51/play'); await d.up(); await d.p.evaluate((k) => LT.go('/room?k=' + k), key); await d.title(text, what + ' 앱 안에서'); await d.quiet(what + ' 앱 안에서');
      await d.p.goBack(); await d.closed(what + ' 뒤로', '/v51/play');
      await d.p.goForward(); await d.title(text, what + ' 앞으로'); await d.quiet(what + ' 앞으로');
      await d.press('.exit'); await d.closed(what + ' 앞으로 온 뒤');
      assert.deepEqual(d.errors, [], what + ': 오류 0');
      await d.ctx.close();
    }));
  }
});

test('5.1 방 주소: 놀이에서 방을 만든 회원의 길은 그대로다. 방에 있다가 로그아웃되면 로그인 안내에 멈추고, 쓰기가 막힌 회원도 되풀이하지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { open, state } = await world(t);
  const inRoom = (d) => d.p.waitForFunction(() => /^\/v51\/room\?k=/.test(location.pathname + location.search) && !!document.getElementById('arcade')?.shadowRoot?.querySelector('#modal[open] #invite'), null, { timeout: 15000 });
  const a = await open('subject-a', 1366);
  await a.ctx.addInitScript(() => { for (const id of ['duo', 'duel', 'talk']) localStorage.setItem('lt72.guide.' + id, '1'); });
  await a.go('/v51/play'); await a.up(); await a.p.evaluate(() => Arcade.open('duo')); await inRoom(a);
  const key = new URL(a.p.url()).searchParams.get('k');
  await a.p.evaluate(() => { if (typeof Guide === 'object' && Guide.on) Guide.stop?.(); });
  const leave = async (d) => { await d.p.waitForTimeout(700); for (let i = 0; i < 3 && await d.p.evaluate(() => Arcade.on); i += 1) { await d.p.keyboard.press('Escape'); await d.p.waitForTimeout(400); } };
  await leave(a); await a.closed('만든 회원이 나가면', '/v51/play');
  await a.p.goForward(); await inRoom(a); assert.equal(new URL(a.p.url()).searchParams.get('k'), key, '앞으로 오면 그 방이다');
  await leave(a); await a.closed('다시 나가면', '/v51/play');
  // 방 주소로 바로 들어온 회원은 나가면 홈이다(전과 같다)
  await a.go('/v51/room?k=' + key); await inRoom(a); await leave(a); await a.closed('바로 들어온 방에서 나가면');
  // 다른 탭에서 로그아웃
  await a.go('/v51/room?k=' + key); await inRoom(a);
  await a.ctx.clearCookies(); await a.title('로그인', '방에 있다가 로그아웃'); await a.quiet('방에 있다가 로그아웃', 2500);
  await a.press('.exit'); await a.closed('로그아웃 안내'); assert.deepEqual(a.errors, [], '오류 0'); await a.ctx.close();
  // 쓰기가 막힌 회원
  state.fail = (path, method) => path === '/api/v5/rooms' && method === 'POST' ? { status: 403, code: 'member_write_restricted' } : null;
  const c = await open('subject-c'); await c.go('/v51/room?k=' + key); await c.p.waitForFunction(() => location.pathname === '/v51/' && !Arcade.on, null, { timeout: 15000 });
  await c.quiet('쓰기가 막힌 회원', 2000); assert.ok(c.asks.length <= 2, '쓰기가 막힌 회원의 방 요청 ' + c.asks.length); assert.deepEqual(c.errors, [], '오류 0'); await c.ctx.close();
});
