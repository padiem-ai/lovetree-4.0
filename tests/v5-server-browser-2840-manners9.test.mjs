// #3376 거친 말·전화번호·광고 거르기(12판 manners9): 걸리면 까닭을 돌려주고, 평범한 글은 통과하며, 규칙을 못 불러와도 통과한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { REQUIRE, startV5Server, SITE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { open51 } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try { ({ chromium } = await import('playwright')); if (!existsSync(chromium.executablePath())) skip = 'Chromium 없음'; } catch { skip = 'playwright 없음'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 120000 };

test('#3376 거친 말 거르기: 걸리는 말은 까닭을 주고, 평범한 글은 통과하며, 규칙을 못 불러와도 통과한다', opts, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/');
  const why = (text) => p.evaluate(async (text) => { const m = await import('/v51/manners9.js'); return m.why(text); }, text);
  // 거친 말 · 전화번호 · 광고
  assert.notEqual(await why('시발 진짜 웃기다'), '', '거친 말');
  assert.notEqual(await why('010-1234-5678 로 연락 줘'), '', '전화번호');
  assert.notEqual(await why('여기 광고 문의 www.example.com 들어와'), '', '광고');
  // 평범한 글 열 개
  const plain = ['봄날', '2026년 12월 31일 무대', '오후 8시 30분 시작', '조회수 1234만 회', '에이티즈 여상', '블랙핑크 로제', '시발점이 되는 노래', '전화번호부에 없는 이름', '최고의 무대였어', '내일 또 볼게요'];
  for (const s of plain) assert.equal(await why(s), '', '평범한 글: ' + s);
  // 규칙을 못 불러와도 통과한다
  await p.route('**/v51/manners.json', (r) => r.abort());
  await p.evaluate(async () => { const m = await import('/v51/manners9.js?' + Date.now()); window.__gate = await m.gate('comment', { text: '시발 진짜' }); });
  assert.equal(await p.evaluate(() => window.__gate), true, '규칙을 못 불러오면 거르지 않는다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376 댓글·댓글 고치기·트리 이름이 실제로 막히고, 까닭 알림이 하나만 나며, 고쳐 보내면 저장된다', opts, async (t) => {
  const { reelWorld, openReel, THEIRS } = await import('./helpers/v51-reel11.mjs');
  const w = await reelWorld(t, chromium, { width: 1366 }), { p } = w.a;
  await openReel(w.a, '/v51/reel', THEIRS[0].momentKey);
  await p.waitForFunction(() => !!Reel.now, null, { timeout: 20000 });
  const out = await p.evaluate(async () => {
    window.__post = 0; window.__toasts = [];
    const f = window.fetch; window.fetch = function (u, o) { if (/\/comments/.test(String(u)) && (o?.method || 'GET') !== 'GET') window.__post += 1; return f.apply(this, arguments); };
    const was = LT.toast; LT.toast = function (m) { window.__toasts.push(String(m)); return was.apply(this, arguments); };
    const x = Reel.now, key = x.t.key, mk = x.m.momentKey;
    const bad = await account.comment(key, mk, '시발 진짜 웃기다').then(() => 'saved', (e) => 'blocked:' + (e?.manners ? 'manners' : e?.message));
    await new Promise((r) => setTimeout(r, 250));
    const after1 = { post: window.__post, toasts: window.__toasts.length };
    const good = await account.comment(key, mk, '오늘 무대 정말 좋았다').then((r) => 'saved:' + !!r?.id, (e) => 'err:' + e?.message);
    return { bad, after1, good, post: window.__post, toasts: window.__toasts, key, mk };
  });
  assert.equal(out.bad.startsWith('blocked'), true, '거친 말은 막힌다: ' + out.bad);
  assert.equal(out.after1.post, 0, '막힌 댓글은 서버로 가지 않는다');
  assert.equal(out.after1.toasts, 1, '까닭 알림이 하나만 나온다');
  assert.equal(out.good.startsWith('saved:true'), true, '고쳐 보내면 저장된다: ' + out.good);
  assert.deepEqual(w.a.errors, []);
  await w.a.ctx.close();
});

test('#3376 댓글 고치기·별명이 막히고, 고쳐 보내면 저장된다', opts, async (t) => {
  const { reelWorld, openReel, THEIRS } = await import('./helpers/v51-reel11.mjs');
  const w = await reelWorld(t, chromium, { width: 1366 }), { p } = w.a;
  await openReel(w.a, '/v51/reel', THEIRS[0].momentKey);
  await p.waitForFunction(() => !!Reel.now, null, { timeout: 20000 });
  const out = await p.evaluate(async () => {
    window.__post = 0; window.__toasts = [];
    const f = window.fetch; window.fetch = function (u, o) { if (/(\/comments\/|account\/handle)/.test(String(u)) && (o?.method || 'GET') !== 'GET') window.__post += 1; return f.apply(this, arguments); };
    const was = LT.toast; LT.toast = function (m) { window.__toasts.push(String(m)); return was.apply(this, arguments); };
    const x = Reel.now, key = x.t.key, mk = x.m.momentKey;
    const first = await account.comment(key, mk, '처음 글').then((r) => r, () => null);
    window.__post = 0; window.__toasts = [];
    const editBad = first?.id ? await account.editComment(key, mk, first.id, '시발 진짜').then(() => 'saved', (e) => 'blocked:' + !!e?.manners) : 'no-id';
    await new Promise((r) => setTimeout(r, 250));
    const afterBad = { post: window.__post, toasts: window.__toasts.length };
    const editGood = first?.id ? await account.editComment(key, mk, first.id, '고쳐 쓴 글').then((r) => 'saved:' + (r?.text === '고쳐 쓴 글'), (e) => 'err:' + e?.message) : 'no-id';
    window.__post = 0; window.__toasts = [];
    const nickBad = await account.setHandle('시발별명').then(() => 'saved', (e) => 'blocked:' + !!e?.manners);
    await new Promise((r) => setTimeout(r, 250));
    const afterNick = { post: window.__post, toasts: window.__toasts.length };
    return { editBad, afterBad, editGood, nickBad, afterNick };
  });
  assert.equal(out.editBad, 'blocked:true', '댓글 고치기도 막힌다');
  assert.deepEqual(out.afterBad, { post: 0, toasts: 1 }, '고치기가 막히면 요청 0건, 알림 1개');
  assert.equal(out.editGood, 'saved:true', '고쳐 보내면 저장된다');
  assert.equal(out.nickBad, 'blocked:true', '별명도 막힌다');
  assert.deepEqual(out.afterNick, { post: 0, toasts: 1 }, '별명이 막히면 요청 0건, 알림 1개');
  assert.deepEqual(w.a.errors, []);
  await w.a.ctx.close();
});


test('#3376 트리 이름: 거친 말이면 저장하지 않고 적은 이름을 칸에 남기며, 고쳐 적으면 저장된다', opts, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const posts = [];
  p.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url())) posts.push(r.method() + ' ' + new URL(r.url()).pathname); });
  await dev.go('/v51/');
  const key = await p.evaluate(async () => (await account.save({ name: '이름 시험', skin: 'mind', moments: [{ momentKey: 'nm-0001', id: 'vid00000001', start: 2, hit: 3, end: 40, whole: false, out: false, note: '첫', memo: '', shape: '', vertical: false, videoTitle: '첫 영상' }] })).key);
  await open51(dev, key);
  await p.locator('#nameGo').click(); await p.locator('#nameEdit').waitFor({ state: 'visible' });
  posts.length = 0;
  await p.locator('#nameEdit').fill('시발 트리 이름');
  await p.locator('#nameEdit').press('Enter'); await p.locator('#nameEdit').press('Enter');
  await p.waitForTimeout(900);
  const bad = await p.evaluate(() => ({ open: !document.getElementById('nameEdit').hidden, value: document.getElementById('nameEdit').value, name: document.getElementById('treeName').textContent.trim() }));
  assert.deepEqual(posts, [], '걸리면 서버로 보내지 않는다');
  assert.equal(bad.open, true, '이름 칸이 열려 있다');
  assert.equal(bad.value, '시발 트리 이름', '적은 이름이 그대로 남는다');
  assert.equal(bad.name, '이름 시험', '트리 이름은 그대로다');
  // 평범한 이름으로 고쳐 적으면 저장된다
  await p.locator('#nameEdit').fill('고친 트리 이름');
  await p.locator('#nameEdit').press('Enter');
  await p.waitForFunction(() => document.getElementById('nameEdit').hidden, null, { timeout: 15000 });
  await p.waitForFunction(() => document.getElementById('treeName').textContent.trim() === '고친 트리 이름', null, { timeout: 15000 });
  assert.ok(posts.some((x) => /workspace|tree/.test(x)) || posts.length > 0, '고쳐 적으면 서버로 보낸다: ' + posts.join(','));
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
