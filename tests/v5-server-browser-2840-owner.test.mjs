// 러브트리 5.1: 기기에 두는 값의 주인과 다시 심기, 나가기(store.js · app.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';

const opt = { skip: REQUIRE ? false : skip, timeout: 60000 };
const A = 'subject-a', B = 'subject-b', NOW = { terms: '2026-12-01', privacy: '2026-12-02' };
const key = (n) => 'ownerK' + String(n).padStart(5, '0');
const cell = (n, memo = '') => ({ id: 'dQw4w9WgXcQ', momentKey: key(n), start: 0, hit: 0, end: 60, whole: true, out: false, note: '', memo, shape: '', vertical: false, videoTitle: '영상 ' + n });
const draft = (...moments) => ({ name: '내 트리', skin: '', moments, looks: {}, loose: [] });

async function start(t, more = {}) {
  const server = await startV5Server({ root: SITE, people: [], ...more }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); localStorage.setItem('lt72.how.all', '1'); } catch {} });
  const errors = [], tab = async () => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(8000); return p; };
  const go = async (p, path = '/v51/') => { await p.goto(server.origin + path); await p.waitForFunction(() => document.documentElement.classList.contains('up') || !!document.querySelector('#agree[open]')); };
  const login = (p, as = A) => go(p, '/auth/login?as=' + as + '&next=' + encodeURIComponent('/v51/'));
  // 로그인하지 않은 화면에서 담은 순간을 둔다(담기 창이 부르는 길 그대로).
  const save = (p, d) => p.evaluate((d) => Store.setDraft(d), d);
  // 로그인 화면으로 떠났다 돌아온다.
  const enter = async (p, as = A) => { await p.evaluate(() => sessionStorage.setItem('lt5.next', '/v51/')); await login(p, as); };
  const memos = async (as) => ((await server.workspace(as))?.doc?.trees || []).flatMap((x) => x.moments.map((m) => m.id)).sort();
  const device = (p) => p.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  const until = async (work, want) => { for (let i = 0; i < 60; i++) { if (JSON.stringify(await work()) === JSON.stringify(want)) return; await new Promise((r) => setTimeout(r, 100)); } assert.deepEqual(await work(), want); };
  return { server, ctx, tab, go, login, save, enter, memos, device, until, errors, p: await tab() };
}
const outRow = (p) => p.locator('.mnLi', { hasText: '나가기' });
const logout = async (p) => { await p.locator('#homeTop #meGo').tap(); await outRow(p).tap(); };
const nick = (p) => p.evaluate(() => Store.nick);
const cutSave = (p) => p.route('**/api/workspace', (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue()));

test('담은 순간은 처음 로그인한 회원의 것이고, 동의 창을 닫아도 다시 열어 동의하면 심긴다', opt, async (t) => {
  const x = await start(t, { agreement: { ...NOW } }), { p } = x;
  await x.go(p); await x.save(p, draft(cell(1, '첫 메모'))); await x.enter(p);
  await p.locator('#agree .agX').tap(); await p.waitForFunction(() => document.documentElement.classList.contains('up'));
  assert.deepEqual(await x.memos(A), []); assert.match(await x.device(p), /첫 메모/); assert.ok(!(await p.evaluate(() => localStorage.getItem('lt72.drafts'))).includes(A), '계정 값을 그대로 두지 않는다');
  await x.go(p); assert.equal(await p.locator('#agree[open]').count(), 0, '열 때마다 묻지 않는다'); assert.deepEqual(await x.memos(A), []);
  await p.evaluate(() => { void Agree.ask(); }); await p.locator('.agPick', { hasText: '만 14세 이상' }).tap(); await p.locator('#agAll').check(); await p.locator('#agGo').tap();
  await x.until(() => x.memos(A), [key(1)]); await p.waitForFunction(() => !localStorage.getItem('lt72.drafts'));
  assert.equal(await p.evaluate(() => Store.trees[0].moments[0].memo), '첫 메모'); assert.deepEqual(x.errors, []);
});

test('저장이 끊기면 기기에 남고, 연결이 돌아오면 한 번만 심긴다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.go(p); await x.save(p, draft(cell(1, '가'), cell(2, '나'))); await cutSave(p); await x.enter(p);
  assert.deepEqual(await x.memos(A), []); assert.match(await x.device(p), /lt72\.drafts/);
  const q = await x.tab(); await cutSave(q); await x.go(q); await p.unroute('**/api/workspace'); await q.unroute('**/api/workspace');
  await Promise.all([p, q].map((w) => w.evaluate(() => { dispatchEvent(new Event('online')); })));
  await x.until(() => x.memos(A), [key(1), key(2)]); await p.waitForFunction(() => !localStorage.getItem('lt72.drafts'));
  assert.equal((await x.server.workspace(A)).doc.trees.length, 1, '두 탭이 함께 심어도 트리는 하나다');
  // 서버에는 저장됐지만 답을 받지 못한 뒤에도 또 심지 않고, 못 간 메모는 채운다.
  await x.p.evaluate((d) => Store.setDraft(d), draft(cell(3, '다')));
  let lost = true; await p.route('**/api/workspace', async (r) => { if (r.request().method() !== 'PATCH' || !lost) return r.continue(); lost = false; await r.fetch(); return r.abort(); });
  await x.go(p); await p.waitForTimeout(600); await x.go(p);
  await p.waitForFunction(() => !localStorage.getItem('lt72.drafts')); assert.deepEqual(await x.memos(A), [key(1), key(2), key(3)]);
  assert.deepEqual(await p.evaluate(() => Store.trees.flatMap((t) => t.moments.map((m) => m.memo)).sort()), ['가', '나', '다']); assert.deepEqual(x.errors, []);
});

test('나가기: 남은 것이 없으면 바로 나가고, 있으면 묻고, 나가면 이 기기에서 삭제한다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.login(p); await logout(p); await p.waitForFunction(() => !Store.nick); assert.equal(await p.locator('#ask[open]').count(), 0);
  await x.save(p, draft(cell(1, '남은 메모'), cell(2))); await cutSave(p); await x.enter(p); assert.equal(await nick(p), 'tester_a');
  await logout(p); await p.locator('#ask[open]').waitFor();
  assert.equal(await p.locator('#askText').innerText(), '아직 저장하지 못한 순간이 2개 있어요. 나가면 이 기기에서 삭제돼요.'); assert.equal(await p.locator('#askNo').innerText(), '머무르기'); assert.equal(await p.locator('#askYes').innerText(), '나가기');
  await p.locator('#askNo').tap(); assert.equal(await nick(p), 'tester_a'); assert.match(await x.device(p), /남은 메모/);
  await outRow(p).tap(); await p.locator('#ask[open]').waitFor(); await p.locator('#askYes').tap(); await p.waitForFunction(() => !Store.nick);
  assert.doesNotMatch(await x.device(p), /남은 메모/); await p.unroute('**/api/workspace');
  await x.enter(p, B); assert.equal(await nick(p), 'tester_b'); assert.deepEqual(await x.memos(B), []);
  // 심을 수 있으면 묻지 않고 심은 뒤 나간다.
  await p.evaluate((d) => Store.setDraft(d), draft(cell(4, '나'))); await logout(p); await p.waitForFunction(() => !Store.nick); assert.deepEqual(await x.memos(B), [key(4)]); assert.deepEqual(x.errors, []);
});

test('로그인이 풀리거나 다른 탭에서 나가도 다른 회원에게는 심지도 보이지도 않는다', opt, async (t) => {
  const x = await start(t), { p } = x;
  await x.go(p); await x.save(p, draft(cell(1, '가의 메모'))); await cutSave(p); await x.enter(p);
  await p.evaluate(() => { Store.setResult({ name: '가의 놀이', skin: 'play', moments: Store.draft().moments, looks: {}, loose: [], play: { id: 'laugh', result: '끝' } }); storeLocal('newOpen', '1'); storeLocal('rooms', '["room-a"]'); sessionStorage.setItem('lt72.make51', '{"id":"cup","st":{"title":"가의 판"}}'); });
  await p.unroute('**/api/workspace'); await x.ctx.clearCookies(); await x.go(p);      // 로그인 만료
  assert.deepEqual(await p.evaluate(() => [Store.nick, Store.draft(), Store.result(), readLocal('newOpen'), readLocal('rooms'), sessionStorage.getItem('lt72.make51')]), ['', null, null, null, null, null]);
  await x.save(p, draft(cell(2, '손님 메모'))); await x.enter(p, B); await x.until(() => x.memos(B), [key(2)]);
  assert.deepEqual(await p.evaluate(() => [Store.draft(), Store.result(), Store.unplanted().length, readLocal('newOpen')]), [null, null, 0, null]);
  assert.deepEqual(await x.memos(A), []);
  await x.ctx.clearCookies(); await x.go(p); await x.login(p); await x.until(() => x.memos(A), [key(1)]);      // 주인이 돌아오면 심긴다
  assert.deepEqual(await x.memos(B), [key(2)]); assert.deepEqual(x.errors, []);
});

test('주인 표시가 없는 옛 값은 로그인한 채로는 심지 않고, 손님 화면을 지나 로그인하면 심는다', opt, async (t) => {
  const x = await start(t), { p } = x, old = (d) => p.evaluate((d) => localStorage.setItem('lt72.draft', JSON.stringify(d)), d);
  await x.login(p); await old(draft(cell(1, '옛 메모'))); await x.go(p); await p.waitForTimeout(500);
  assert.deepEqual(await x.memos(A), []); assert.equal(await p.evaluate(() => Store.draft()), null);
  await x.ctx.clearCookies(); await x.go(p); await x.enter(p); await x.until(() => x.memos(A), [key(1)]);
  await x.ctx.clearCookies(); await x.go(p); await old(draft(cell(2, '손님 때 옛 메모'))); await x.go(p); await x.enter(p, B); await x.until(() => x.memos(B), [key(2)]); assert.deepEqual(x.errors, []);
});
