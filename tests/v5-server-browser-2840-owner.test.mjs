// 러브트리 5.1: 기기에 두는 값의 주인과 다시 심기, 나가기(store.js · app.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { tapTalk } from './helpers/v5-server-2840-tree.mjs';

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
  // 대문 표시와 이전 초안 전송은 별개다. 첫 저장의 응답을 잃은 뒤에만 다시 열어 복구를 검증한다.
  const failed = p.waitForEvent('requestfailed', (r) => r.method() === 'PATCH' && new URL(r.url()).pathname === '/api/workspace');
  await x.go(p);
  await failed;
  assert.equal(lost, false, '기대값: 첫 저장의 응답이 끊겼다');
  assert.deepEqual(await x.memos(A), [key(1), key(2), key(3)], '기대값: 다시 열기 전에 서버에 저장됐다');
  assert.ok(await p.evaluate(() => !!localStorage.getItem('lt72.drafts')), '기대값: 응답을 받지 못한 초안은 기기에 남는다');
  await x.go(p);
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

test('#3281 다른 탭에서 나가거나 회원이 바뀌면 앞 회원의 내용을 지우고 저장하지 않으며, 쓰던 글은 같은 회원이 돌아오면 되돌린다', { ...opt, timeout: 120000 }, async (t) => {
  const x = await start(t), { p } = x;
  const moment = (n) => ({ id: VIDEO, momentKey: 'tapWrite' + String(n).padStart(5, '0'), start: 0, hit: 0, end: 60, whole: true, out: false, note: '메모 ' + n, memo: '', shape: '', vertical: false, videoTitle: '영상 ' + n });
  await x.login(p);
  const key = await p.evaluate(async (m) => (await account.save({ name: '탭이 지킬 트리', skin: 'mind', moments: [m] })).key, moment(1));
  await x.go(p, '/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key, key, { timeout: 15000 });
  await tapTalk(p); await p.locator('#sayText').fill('가의 쓰던 댓글');
  await p.evaluate(() => { Ask51.open('big'); });
  await p.locator('#askInput').fill('가의 쓰던 질문');
  // 다른 탭에서 나간다.
  const outTab = await x.tab(); await x.go(outTab, '/v51/'); await outTab.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await outTab.evaluate(() => Store.leave()); await outTab.close();
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.getElementById('treePage').hidden, null, { timeout: 8000 });
  const gone = await p.evaluate(() => ({ say: document.getElementById('sayText').value, askOn: Ask51.on, ask: document.getElementById('askInput').value, tree: TreePage.tree, visible: document.body.innerText.includes('탭이 지킬 트리'), away: /가의 쓰던 댓글|가의 쓰던 질문/.test(JSON.stringify({ ...sessionStorage })) }));
  assert.deepEqual([gone.say, gone.askOn, gone.ask, gone.tree, gone.visible, gone.away], ['', false, '', null, false, true], '나가면 화면과 입력 칸을 비우고 쓰던 글은 주인 몫으로 치워 둔다');
  // 같은 회원이 돌아오면 쓰던 글과 화면이 되돌아온다.
  const back = await x.tab(); await x.login(back); await back.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key && document.getElementById('sayText').value === '가의 쓰던 댓글' && document.getElementById('askInput').value === '가의 쓰던 질문', key, { timeout: 15000 });
  assert.equal(await p.evaluate(() => Ask51.on), true, '쓰던 질문 창도 되돌아온다');
  // 같은 기기에서 다른 회원으로 바뀌면 앞 회원의 내용은 남지 않는다.
  await back.evaluate(() => Store.leave()); await back.close();
  const other = await x.tab(); await x.login(other, B); await other.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 15000 });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_b', null, { timeout: 15000 });
  assert.equal(await p.evaluate(() => [document.body.innerText.includes('탭이 지킬 트리'), document.getElementById('sayText').value, JSON.stringify({ ...localStorage }).includes('가의 쓰던 댓글'), JSON.stringify({ ...sessionStorage }).includes('가의 쓰던 댓글')].join('|')), 'false||false|false', '다른 회원에게는 앞 회원의 트리와 쓰던 글이 없다');
  await other.close(); assert.deepEqual(x.errors, []);
});

test('#3281 다른 탭에서 나간 뒤 열어 둔 5 쪽도 앞 회원의 내용을 더 보여 주지 않고 쓰던 글을 되돌린다', { ...opt, timeout: 120000 }, async (t) => {
  const x = await start(t), { p } = x;
  await x.go(p, '/auth/login?as=' + A + '&next=' + encodeURIComponent('/v5/'));
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  const key = await p.evaluate(async (id) => (await account.save({ name: '다섯 탭이 지킬 트리', skin: 'mind', moments: [{ momentKey: 'tapWrite50001', id, start: 0, hit: 0, end: 60, whole: true, out: false, note: '한 줄', memo: '', shape: '', vertical: false, videoTitle: '영상' }] })).key, VIDEO);
  await x.go(p, '/v5/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key, key, { timeout: 15000 });
  await p.locator('#sayText').fill('다섯의 쓰던 댓글');
  const outTab = await x.tab(); await x.go(outTab, '/v5/'); await outTab.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await outTab.evaluate(() => Store.leave()); await outTab.close();
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.getElementById('treePage').hidden, null, { timeout: 8000 });
  assert.equal(await p.evaluate(() => [document.getElementById('sayText').value, document.body.innerText.includes('다섯 탭이 지킬 트리'), JSON.stringify({ ...sessionStorage }).includes('다섯의 쓰던 댓글')].join('|')), '|false|true');
  const back = await x.tab(); await x.go(back, '/auth/login?as=' + A + '&next=' + encodeURIComponent('/v5/')); await back.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 15000 });
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key && document.getElementById('sayText').value === '다섯의 쓰던 댓글', key, { timeout: 15000 });
  await back.close(); assert.deepEqual(x.errors, []);
});

test('#3281 회원 확인이 401(다시 받기 성공) · 503 · 연결 끊김일 때 창으로 돌아와도 보던 트리와 쓰던 글이 그대로이고, 알 수 없는 동안 숨긴 것은 연결이 돌아오면 되돌아온다', { ...opt, timeout: 120000 }, async (t) => {
  const x = await start(t), { p } = x;
  await x.login(p);
  const key = await p.evaluate(async (id) => (await account.save({ name: '확인 중에도 남는 트리', skin: 'mind', moments: [{ momentKey: 'whoCheck00001', id, start: 0, hit: 0, end: 60, whole: true, out: false, note: '한 줄', memo: '', shape: '', vertical: false, videoTitle: '영상' }] })).key, VIDEO);
  await x.go(p, '/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key, key, { timeout: 15000 });
  await tapTalk(p); await p.locator('#sayText').fill('확인 중에도 쓰던 댓글');
  const state = () => p.evaluate(() => ({ nick: Store.nick, tree: TreePage.tree?.key || null, say: document.getElementById('sayText').value, hidden: document.getElementById('treePage').hidden, away: JSON.stringify({ ...sessionStorage }).includes('확인 중에도 쓰던 댓글') }));
  const want = { nick: 'tester_a', tree: key, say: '확인 중에도 쓰던 댓글', hidden: false, away: false };
  const focus = () => p.evaluate(() => { dispatchEvent(new Event('focus')); });
  // 1) 접속 열쇠가 끝난 401 이면 한 번 새로 받아 다시 묻고, 회원이 그대로면 화면을 건드리지 않는다
  let seen = 0;
  await p.route('**/api/subject', (r) => { seen += 1; return seen === 1 ? r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"unauthenticated"}}' }) : r.continue(); });
  await focus(); await p.waitForTimeout(600);
  assert.ok(seen >= 2, '401 이면 다시 받은 뒤 다시 묻는다: ' + seen);
  assert.deepEqual(await state(), want, '401 뒤 다시 받기 성공: 보던 트리와 쓰던 글이 그대로다');
  await p.unroute('**/api/subject');
  // 2) 서버 오류(503)에는 아무것도 바꾸지 않는다
  await p.route('**/api/subject', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable"}}' }));
  await focus(); await p.waitForTimeout(500);
  assert.deepEqual(await state(), want, '503 에는 보던 트리와 쓰던 글이 그대로다');
  await p.unroute('**/api/subject');
  // 3) 연결이 끊겨도 아무것도 바꾸지 않는다
  await p.route('**/api/subject', (r) => r.abort());
  await focus(); await p.waitForTimeout(500);
  assert.deepEqual(await state(), want, '연결 끊김에도 보던 트리와 쓰던 글이 그대로다');
  await p.unroute('**/api/subject');
  // 4) 다른 탭이 알려 온 때 답을 알 수 없으면 앞 회원의 것은 가리고, 연결이 돌아오면 저절로 되돌아온다
  let down = true;
  await p.route('**/api/subject', (r) => (down ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable"}}' }) : r.continue()));
  await p.evaluate(() => { dispatchEvent(new StorageEvent('storage', { key: 'lt51.left', storageArea: localStorage })); });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === '' && document.getElementById('treePage').hidden, null, { timeout: 8000 });
  assert.deepEqual(await p.evaluate(() => ({ say: document.getElementById('sayText').value, away: JSON.stringify({ ...sessionStorage }).includes('확인 중에도 쓰던 댓글'), visible: document.body.innerText.includes('확인 중에도 남는 트리') })), { say: '', away: true, visible: false }, '알 수 없으면 앞 회원의 화면을 가리고 쓰던 글은 치워 둔다');
  down = false;
  await p.waitForFunction((key) => typeof Store === 'object' && Store.nick === 'tester_a' && TreePage.tree?.key === key && document.getElementById('sayText').value === '확인 중에도 쓰던 댓글', key, { timeout: 10000 });
  assert.deepEqual(await state(), want, '연결이 돌아오면 저절로 되돌아온다');
  assert.deepEqual(x.errors, []);
});

test('#3281 자료를 받는 동안 회원 확인이 같은 회원을 바뀐 것으로 보지 않아 보던 트리와 쓰던 글이 그대로다', { ...opt, timeout: 120000 }, async (t) => {
  const x = await start(t), { p } = x;
  await x.login(p);
  const key = await p.evaluate(async (id) => (await account.save({ name: '자료를 받는 동안 남는 트리', skin: 'mind', moments: [{ momentKey: 'loadWho000001', id, start: 0, hit: 0, end: 60, whole: true, out: false, note: '한 줄', memo: '', shape: '', vertical: false, videoTitle: '영상' }] })).key, VIDEO);
  await x.go(p, '/v51/tree?t=' + encodeURIComponent(key));
  await p.waitForFunction((key) => typeof TreePage === 'object' && TreePage.tree?.key === key, key, { timeout: 15000 });
  await tapTalk(p); await p.locator('#sayText').fill('자료를 받는 동안 쓰던 댓글');
  await p.route('**/api/workspace**', async (r) => { await new Promise((ok) => setTimeout(ok, 1000)); return r.continue(); });
  await p.evaluate(() => { ServerApi.resetSession(); Store.load(); setTimeout(() => dispatchEvent(new Event('focus')), 60); setTimeout(() => document.dispatchEvent(new Event('visibilitychange')), 120); });
  const state = () => p.evaluate(() => ({ nick: Store.nick, tree: TreePage.tree?.key || null, hidden: document.getElementById('treePage').hidden, say: document.getElementById('sayText')?.value || '' }));
  await p.waitForTimeout(350);
  assert.deepEqual(await state(), { nick: 'tester_a', tree: key, hidden: false, say: '자료를 받는 동안 쓰던 댓글' }, '자료를 받는 동안 화면을 비우지 않는다');
  await p.waitForTimeout(1600);
  assert.deepEqual(await state(), { nick: 'tester_a', tree: key, hidden: false, say: '자료를 받는 동안 쓰던 댓글' }, '자료를 다 받은 뒤에도 그대로다');
  assert.deepEqual(x.errors, []);
});
