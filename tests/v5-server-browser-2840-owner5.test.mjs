// 러브트리 5: 기기에 두는 값의 주인과 다시 심기, 나가기. 규칙은 5.1 과 한 벌이다(public/v51/keep.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 60000 };
const A = 'subject-a', B = 'subject-b', key = (n) => 'ownerF' + String(n).padStart(5, '0');
const cell = (n, memo = '') => ({ id: 'dQw4w9WgXcQ', momentKey: key(n), start: 0, hit: 0, end: 60, whole: true, out: false, note: '', memo, shape: '', vertical: false, videoTitle: '영상 ' + n });
const draft = (...moments) => ({ name: '내 트리', skin: 'mind', moments, looks: {}, loose: [] });
const CHOICES = { 'lt41.myArtists': '["가의 가수"]', 'lt41.momentArtist': '{"artist":"가의 가수"}', 'lt41.quickAddTarget': 'fixed', 'lt41.quickAddTreeId': 'tree-a',
  'lt41.momentScope': '{"scope":"mine","shareId":""}', 'lt41.lastAddPlace': 'tree-a', 'lt41.lastAddPlaceOrigin': 'tree-b', 'lt41.detailedAddTreeId': 'tree-c' };

async function start(t) {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.how.all', '1'); } catch {} });
  const errors = [], tab = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(8000); return p; };
  const go = async (p, path = '/v5/') => { await p.goto(server.origin + path); await p.waitForFunction(() => document.documentElement.classList.contains('up') || location.pathname === '/v5/tree'); };      // 로그인하며 심으면 그 트리로 간다
  const login = (p, as = A) => go(p, '/auth/login?as=' + as + '&next=' + encodeURIComponent('/v5/'));
  const save = (p, d) => p.evaluate((d) => Store.setDraft(d), d);      // 담기 창이 부르는 길 그대로
  const enter = async (p, as = A) => { await p.evaluate(() => sessionStorage.setItem('lt5.next', '/v5/')); await login(p, as); };
  const memos = async (as) => ((await server.workspace(as))?.doc?.trees || []).flatMap((x) => x.moments.map((m) => m.id)).sort();
  const device = (p) => p.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  const until = async (work, want) => { for (let i = 0; i < 60; i++) { if (JSON.stringify(await work()) === JSON.stringify(want)) return; await new Promise((r) => setTimeout(r, 100)); } assert.deepEqual(await work(), want); };
  return { server, ctx, tab, go, login, save, enter, memos, device, until, errors, p: await tab() };
}
const logout = async (p) => { await p.locator('#meGo').tap(); await p.locator('#quickOutGo').tap(); };
const nick = (p) => p.evaluate(() => Store.nick);
const cutSave = (p) => p.route('**/api/workspace', (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue()));

test('5: 담은 순간은 처음 로그인한 회원에게 심기고, 저장이 끊겼으면 연결이 돌아올 때 한 번만 심긴다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.go(p); await x.save(p, draft(cell(1, '가'))); await x.enter(p); await x.until(() => x.memos(A), [key(1)]);
  await cutSave(p); await x.save(p, draft(cell(2, '나'))); await x.go(p);
  assert.match(await x.device(p), /lt72\.drafts/); assert.doesNotMatch(await p.evaluate(() => localStorage.getItem('lt72.drafts')), /subject-a/, '계정 값을 그대로 두지 않는다');
  const q = await x.tab(); await cutSave(q); await x.go(q); await p.unroute('**/api/workspace'); await q.unroute('**/api/workspace');
  await Promise.all([p, q].map((w) => w.evaluate(() => { dispatchEvent(new Event('online')); })));
  await x.until(() => x.memos(A), [key(1), key(2)]); await p.waitForFunction(() => !localStorage.getItem('lt72.drafts'));
  assert.equal((await x.server.workspace(A)).doc.trees.length, 1); assert.deepEqual(x.errors, []);
});

test('5: 나가기 전에 남은 순간을 알리고, 나가면 이 기기에서 삭제해 다음 회원에게 가지 않는다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.login(p); await p.evaluate((all) => { for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v); }, CHOICES);
  await logout(p); await p.waitForFunction(() => !Store.nick); assert.equal(await p.locator('#ask[open]').count(), 0, '남은 것이 없으면 묻지 않는다');
  assert.deepEqual(await p.evaluate((ks) => ks.filter((k) => localStorage.getItem(k) !== null), Object.keys(CHOICES)), [], '4.1 이 적어 둔 선택도 비운다');
  await x.save(p, draft(cell(1, '남은 메모'), cell(2))); await cutSave(p); await x.enter(p); assert.equal(await nick(p), 'tester_a');
  await logout(p); await p.locator('#ask[open]').waitFor();
  assert.equal(await p.locator('#askText').innerText(), '아직 저장하지 못한 순간이 2개 있어요. 나가면 이 기기에서 삭제돼요.');
  await p.locator('#askNo').tap(); assert.equal(await nick(p), 'tester_a'); assert.match(await x.device(p), /남은 메모/);
  await logout(p); await p.locator('#ask[open]').waitFor(); await p.locator('#askYes').tap(); await p.waitForFunction(() => !Store.nick);
  assert.doesNotMatch(await x.device(p), /남은 메모/); await p.unroute('**/api/workspace');
  await x.enter(p, B); assert.equal(await nick(p), 'tester_b'); assert.deepEqual(await x.memos(B), []); assert.deepEqual(x.errors, []);
});

test('5: 로그인이 풀린 뒤 다른 회원에게는 심지도 보이지도 않고, 5.1 에서 담은 것도 같은 주인으로 다룬다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.go(p); await x.save(p, draft(cell(1, '가의 메모'))); await cutSave(p); await x.enter(p);
  await p.evaluate(() => { Store.setResult({ name: '가의 놀이', skin: 'play', moments: Store.draft().moments, looks: {}, loose: [], play: { id: 'laugh', result: '끝' } }); storeLocal('rooms', '["room-a"]'); });
  await p.unroute('**/api/workspace'); await x.ctx.clearCookies(); await x.go(p);
  const seen = () => p.evaluate(() => [Store.draft(), Store.result(), Store.unplanted().length, readLocal('rooms')]);
  assert.deepEqual(await seen(), [null, null, 0, null]);
  await x.enter(p, B); await p.waitForTimeout(500); assert.deepEqual(await seen(), [null, null, 0, null]); assert.deepEqual(await x.memos(B), []);
  await x.go(p, '/v51/'); await p.waitForTimeout(500); assert.deepEqual(await x.memos(B), []);
  await x.ctx.clearCookies(); await x.go(p); await x.login(p); await x.until(() => x.memos(A), [key(1)]);
  assert.deepEqual(await x.memos(B), []); assert.deepEqual(x.errors, []);
});

test('4.1: 로그아웃하면 관심 아티스트와 마지막 아티스트, 늘 열릴 트리, 마지막 보기 범위와 담은 자리가 다음 회원에게 남지 않는다', opt, async (t) => {
  const x = await start(t), { p } = x, left = () => p.evaluate((ks) => ks.filter((k) => localStorage.getItem(k) !== null), Object.keys(CHOICES));
  await p.goto(x.server.origin + '/auth/login?as=' + A + '&next=' + encodeURIComponent('/v41/?account=1'));
  await p.waitForFunction(() => localStorage.getItem('lovetree.v41.login-subject') === 'subject-a' && typeof document.getElementById('logout')?.onclick === 'function');
  await p.evaluate((all) => { for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v); }, CHOICES);
  await p.reload(); await p.waitForFunction(() => typeof document.getElementById('logout')?.onclick === 'function'); assert.equal((await left()).length, Object.keys(CHOICES).length, '로그인해 있는 동안에는 남아 있다');
  await p.waitForFunction(() => localStorage.getItem('lovetree.v41.login-subject') === 'subject-a');
  // 처음 연 설정을 저장하는 동안에는 4.1 이 로그아웃을 받지 않는다. 나가질 때까지 다시 누른다.
  const out = () => p.waitForURL((u) => u.pathname === '/v41/' && !u.search, { timeout: 1500 }).then(() => true, () => false);
  let gone = false; for (let i = 0; i < 6 && !gone; i++) { await p.evaluate(() => document.getElementById('logout').click()); gone = await out(); }
  assert.ok(gone, '로그아웃된다'); assert.deepEqual(await left(), []);
});
