// #3213 체험 기록을 두 기기에서 맞추는 화면 코드(public/v51/keep11.js)와 서버 길(/api/v5/keep)을 함께 본다.
// 두 기기가 번갈아 고치기 · 동시에 고치기(409) · 한쪽에서 삭제 · 응답이 끊긴 뒤 다시 보내기 · 손님에서 첫 로그인 · 나가면 비우기 ·
// 최근 본 것과 찾은 말은 올리지 않기 · 첫 화면이 이 파일을 받지 않기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const start = async t => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const load = async dev => {
  await dev.p.evaluate(async () => { window.__K = await import('/v51/keep11.js'); });
};
const putLocal = (dev, key, value) => dev.p.evaluate(([key, value]) => { localStorage.setItem(key, JSON.stringify(value)); }, [key, value]);
const getLocal = (dev, key) => dev.p.evaluate(key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }, key);
const sync = dev => dev.p.evaluate(async () => await window.__K.sync(true));
const serverKeep = dev => dev.p.evaluate(async () => await (await fetch('/api/v5/keep', { credentials: 'same-origin' })).json());

test('#3213 체험 기록: 두 기기가 번갈아 고치고, 한쪽에서 삭제하고, 409 의 지금 값을 합친다', opts, async t => {
  const { server, browser } = await start(t);
  const A = await device(browser, server.origin, { width: 1366 }), B = await device(browser, server.origin, { width: 1366 });
  try {
    // 첫 화면은 체험 기록 모듈을 받지 않는다(체험을 열 때 받는다).
    await A.go('/v51/');
    await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    const loaded = await A.p.evaluate(() => performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('keep11')));
    assert.deepEqual(loaded, [], '첫 화면은 keep11.js 를 받지 않는다');
    await load(A); await load(B);
    const stubs = { '노래|무대|2026-12-01': { at: 1000, last: 1000, n: 1, m: 1 } };
    await putLocal(A, 'vip1633.stubs', stubs);
    let res = await sync(A);
    assert.equal(res.synced, true, '첫 기기가 보낸다');
    let far = await serverKeep(A);
    assert.deepEqual(Object.keys(far.data).sort(), ['chars', 'dances', 'moments', 'says', 'seats', 'stubs', 'taste'], '서버에는 일곱 칸이 선다');
    assert.deepEqual(far.data.stubs, stubs);
    // 둘째 기기가 받아 간다.
    await sync(B);
    assert.deepEqual(await getLocal(B, 'vip1633.stubs'), stubs, '다른 기기에서도 보인다');
    // 번갈아 고친다(다른 칸·다른 열쇠).
    const moments = [{ at: 2000, id: 'dQw4w9WgXcQ', start: 3, hit: 4, end: 9, feel: '설렘', memo: '', line: '', seat: 'a1', songAt: 2 }];
    await putLocal(B, 'vip1633.moments', moments);
    await sync(B);
    await sync(A);
    assert.deepEqual(await getLocal(A, 'vip1633.moments'), moments, '둘째 기기에서 남긴 순간이 첫째 기기에 보인다');
    const twoStubs = { ...stubs, '다른|무대|2026-12-02': { at: 3000, last: 3000, n: 1, m: 2 } };
    await putLocal(A, 'vip1633.stubs', twoStubs);
    await sync(A);
    await sync(B);
    assert.deepEqual(await getLocal(B, 'vip1633.stubs'), twoStubs, '첫째 기기에서 더한 티켓이 둘째 기기에 보인다');
    // 한쪽에서 삭제하면 다른 쪽에도 되살아나지 않는다.
    const oneStub = { '다른|무대|2026-12-02': twoStubs['다른|무대|2026-12-02'] };
    await putLocal(B, 'vip1633.stubs', oneStub);
    await sync(B);
    await sync(A);
    assert.deepEqual(await getLocal(A, 'vip1633.stubs'), oneStub, '둘째 기기에서 삭제한 티켓은 첫째 기기에서도 사라진다');
    await sync(B);
    assert.deepEqual(await getLocal(B, 'vip1633.stubs'), oneStub, '삭제한 것이 되살아나지 않는다');
    // 동시에 고치기: 둘째 기기가 낡은 판(409)으로 보내도 첫째 기기의 새 값과 자기 값을 합친다.
    const stale = await B.p.evaluate(async () => await (await fetch('/api/v5/keep', { credentials: 'same-origin' })).json());
    const A3 = { ...oneStub, '셋째|무대|2026-12-03': { at: 4000, last: 4000, n: 1, m: 3 } };
    await putLocal(A, 'vip1633.stubs', A3);
    await sync(A);
    await putLocal(B, 'vip1633.stubs', { ...oneStub, '넷째|무대|2026-12-04': { at: 5000, last: 5000, n: 1, m: 4 } });
    const conflicted = await B.p.evaluate(async stale => {
      const original = window.fetch;
      let once = true;
      window.fetch = async (url, init) => {
        if (String(url) === '/api/v5/keep' && (!init || !init.method || init.method === 'GET') && once) {
          once = false;
          return new Response(JSON.stringify(stale), { status: 200, headers: { 'content-type': 'application/json' } });
        }
        return original(url, init);
      };
      try { return await window.__K.sync(true); } finally { window.fetch = original; }
    }, stale);
    assert.equal(conflicted.synced, true, '409 뒤 지금 값을 받아 다시 보낸다');
    far = await serverKeep(A);
    assert.deepEqual(Object.keys(far.data.stubs).sort(), ['넷째|무대|2026-12-04', '다른|무대|2026-12-02', '셋째|무대|2026-12-03'], '두 기기가 동시에 고친 다른 티켓을 모두 합친다');
    await sync(A); await sync(B);
    assert.deepEqual(Object.keys(await getLocal(A, 'vip1633.stubs')).sort(), ['넷째|무대|2026-12-04', '다른|무대|2026-12-02', '셋째|무대|2026-12-03']);
    assert.deepEqual(await getLocal(B, 'vip1633.stubs'), await getLocal(A, 'vip1633.stubs'));
    assert.deepEqual([...A.errors, ...B.errors], []);
  } finally { await A.ctx.close(); await B.ctx.close(); }
});

test('#3376 기록을 한 번도 저장하지 않은 회원: 체험 기록과 사람 모으기가 빈 기록을 먼저 만들고 이어서 저장된다', opts, async t => {
  const server = await startV5Server({ root: SITE, needsRecord: true }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  const revision = dev => dev.p.evaluate(async () => (await (await fetch('/api/workspace', { credentials: 'same-origin' })).json()).revision);
  const A = await device(browser, server.origin, { width: 1366 });
  try {
    await A.go('/v51/');
    await A.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    assert.equal(await revision(A), 0, '아직 저장한 기록이 없다');
    await load(A);
    const stubs = { '노래|무대|2026-12-01': { at: 1000, last: 1000, n: 1, m: 1 } };
    await putLocal(A, 'vip1633.stubs', stubs);
    assert.equal((await sync(A)).synced, true, '체험 기록이 이어서 저장된다');
    assert.deepEqual((await serverKeep(A)).data.stubs, stubs);
    assert.equal(await revision(A), 1, '빈 기록은 한 번만 만든다');
    // 기록 줄이 없는 다른 회원이 화면의 공통 저장 길로 사람을 모은다.
    const B = await device(browser, server.origin, { width: 1366, as: 'subject-b' });
    try {
      await B.go('/v51/');
      await B.p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 20000 });
      const people = await B.p.evaluate(async () => (await ServerApi.call('collect', { person: 'karina', on: true })).people);
      assert.deepEqual(people, ['karina'], '모으기가 이어서 저장된다');
      assert.equal(await revision(B), 1);
      assert.deepEqual(B.errors, []);
    } finally { await B.ctx.close(); }
    assert.deepEqual(A.errors, []);
  } finally { await A.ctx.close(); }
});

test('#3213 체험 기록: 응답이 끊겨도 기기에 두었다가 다시 보내고 같은 것이 두 번 생기지 않는다', opts, async t => {
  const { server, browser } = await start(t);
  const A = await device(browser, server.origin, { width: 1366 });
  try {
    await load(A);
    const moments = [{ at: 9000, id: 'dQw4w9WgXcQ', start: 1, hit: 2, end: 6, feel: '웃음', memo: '', line: '', seat: 'b1', songAt: 0.5 }];
    await putLocal(A, 'vip1633.moments', moments);
    let mode = 'abort';
    await A.p.route('**/api/v5/keep', async route => {
      if (route.request().method() !== 'PUT') return route.continue();
      if (mode === 'abort') return route.abort();
      // 서버는 처리했는데 응답만 끊기는 경우
      await route.fetch().catch(() => {});
      return route.abort();
    });
    const failed = await sync(A);
    assert.equal(failed.synced, false, '끊기면 기기에 남긴다');
    assert.deepEqual(await getLocal(A, 'vip1633.moments'), moments, '기기에 남아 있다');
    mode = 'lost';
    const lost = await sync(A);
    assert.equal(lost.synced, false, '응답이 끊겨 실패로 본다');
    assert.deepEqual(await getLocal(A, 'vip1633.moments'), moments, '재시도 전까지도 기기에 남아 있다');
    await A.p.unroute('**/api/v5/keep');
    const retried = await sync(A);
    assert.equal(retried.synced, true, '다시 보낸다');
    const far = await serverKeep(A);
    assert.equal(far.data.moments['9000'].id, 'dQw4w9WgXcQ');
    assert.equal(Object.keys(far.data.moments).length, 1, '같은 순간이 두 번 생기지 않는다');
    assert.deepEqual(await getLocal(A, 'vip1633.moments'), moments);
    assert.deepEqual(A.errors, []);
  } finally { await A.ctx.close(); }
});

test('#3213 체험 기록: 손님일 때 만든 것은 첫 로그인 회원의 것이 되고, 나가면 이 기기에서 비우며, 최근 본 것과 찾은 말은 올리지 않는다', opts, async t => {
  const { server, browser } = await start(t);
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', e => errors.push(String(e)));
  try {
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '', null, { timeout: 20000 });
    await p.evaluate(async () => { window.__K = await import('/v51/keep11.js'); });
    const guestStub = { '손님|무대|2026-12-05': { at: 6000, last: 6000, n: 1, m: 1 } };
    await p.evaluate(stub => localStorage.setItem('vip1633.stubs', JSON.stringify(stub)), guestStub);
    const guest = await p.evaluate(async () => await window.__K.sync(true));
    assert.equal(guest.guest, true, '손님은 서버로 보내지 않는다');
    assert.deepEqual(JSON.parse(await p.evaluate(() => localStorage.getItem('vip1633.stubs'))), guestStub, '손님의 값은 기기에 남는다');
    // 이 기기의 최근 본 것·찾은 말은 서버로 올리지 않는다.
    await p.evaluate(() => { localStorage.setItem('lt72.me.seen', JSON.stringify({ n: { 'p:레미': [1, 1] }, m: [['abc', 1]] })); localStorage.setItem('lt72.findWords', JSON.stringify(['찾은 말'])); });
    await p.goto(server.origin + '/auth/login?next=%2Fv5%2F', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.evaluate(async () => { window.__K = await import('/v51/keep11.js'); });
    const joined = await p.evaluate(async () => await window.__K.sync(true));
    assert.equal(joined.synced, true, '첫 로그인에 손님의 것이 회원의 것이 된다');
    const far = await p.evaluate(async () => await (await fetch('/api/v5/keep', { credentials: 'same-origin' })).json());
    assert.deepEqual(far.data.stubs, guestStub, '손님이 만든 티켓이 회원의 것이 된다');
    const text = JSON.stringify(far.data);
    assert.equal(text.includes('lt72.me.seen') || text.includes('findWords') || text.includes('찾은 말') || text.includes('p:레미'), false, '최근 본 것과 찾은 말은 서버에 없다');
    assert.ok(await p.evaluate(() => localStorage.getItem('lt72.me.seen') && localStorage.getItem('lt72.findWords')), '최근 본 것과 찾은 말은 기기에 그대로 있다');
    // 나가면 이 기기에서 비운다(/v51/ 은 public/v51/keep.js 의 주인 규칙이 도는 자리다).
    await p.goto(server.origin + '/v51/', { waitUntil: 'load' });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
    await p.evaluate(async () => { await Store.leave(); });
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '', null, { timeout: 10000 });
    const cleared = await p.evaluate(() => ({
      stubs: localStorage.getItem('vip1633.stubs'), moments: localStorage.getItem('vip1633.moments'),
      seats: localStorage.getItem('vip1633.seats'), chars: localStorage.getItem('lt72.dance.chars'),
      dances: localStorage.getItem('lt72.dance.list'), taste: localStorage.getItem('lt72.me.taste'),
      owner: localStorage.getItem('lt72.keep11.owner')
    }));
    assert.deepEqual(cleared, { stubs: null, moments: null, seats: null, chars: null, dances: null, taste: null, owner: null }, '나가면 기기에 남던 체험 기록을 비운다');
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});
