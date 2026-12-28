// #3376 나만 보는 공연 속마음을 내 계정에도 두기: 두 기기, 부딪힘, 공개와 섞이지 않기, 실패, 손님 · 로그아웃 · 회원 바뀜, 내 자료 내려받기, AI 에게 보내는 말.
//   서버는 운영과 같은 코드(메모리 저장소)이고 재생기와 AI 는 가짜다. 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { opts, until, start, visitor, list } from './helpers/v51-vip.mjs';
import { openHub, ask } from './helpers/v5-aihub-3184.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대;
const SHOW = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5);
const A = { as: 'subject-a' }, B = { as: 'subject-b' };
const box = (p) => p.locator('#says9 textarea'), text = (p) => box(p).inputValue(), two = (p) => p.locator('#says9 .syOpen button').evaluateAll((l) => l.map((b) => b.getAttribute('aria-pressed')).join());
const ME = 'true,false', ALL = 'false,true';
const memo = (p, kind) => p.evaluate((kind) => { const o = JSON.parse(localStorage.getItem('vip1633.memos') || '{}'); return Object.entries(o).filter(([k]) => k.startsWith(kind + '|')).map(([, v]) => v).join(); }, kind);
const sync = (p) => p.evaluate(() => VipMember.sync(true));
// 공연장에서 속마음 창을 연다. 계정과 맞춘 뒤에 본다
const say = async (p, origin) => {
  await p.goto(origin + '/v51/vip/?v=' + SHOW.자리들[1].id); await until(p, () => window.vip?.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#seat .vx').click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy);
  await sync(p); await p.locator('#hallSay').click(); await p.locator('#says9 .syOpen').waitFor(); await p.locator('#says9 h3').waitFor();
};
const wrote = async (p, words) => { await box(p).fill(words); await until(p, (w) => Object.values(JSON.parse(localStorage.getItem('vip1633.memos') || '{}')).includes(w), words); await sync(p); };
const mine = (p) => p.evaluate(async () => Object.values((await (await fetch('/api/v5/keep')).json()).data?.says || {}).map((x) => x.text).join());
const shut = async (...l) => { for (const v of l) { assert.deepEqual(v.errors, []); await v.ctx.close(); } };
const keyOf = (p) => p.evaluate(() => vip.show?.key || Object.keys(JSON.parse(localStorage.getItem('vip1633.memos') || '{}')).find((k) => k.startsWith('say|'))?.slice(4));

test('#3376 나만 보는 속마음: 다른 기기에서도 내게는 보이고, 삭제도 함께 가며, 다른 회원과 손님에게는 어디에도 없다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), one = await visitor(browser, origin, A), two2 = await visitor(browser, origin, { ...A, width: 390, height: 844 }), b = await visitor(browser, origin, B), g = await visitor(browser, origin, { width: 390, height: 844 }), sent = [];
  for (const v of [one, g]) v.p.on('request', (r) => { if (r.method() !== 'GET') sent.push([v === g ? '손님' : '회원', new URL(r.url()).pathname, r.postData() || '']); });
  await say(one.p, origin); assert.equal(await two(one.p), ME); await wrote(one.p, '나만 아는 말'); await one.p.locator('#says9 .syFs button').first().click(); await sync(one.p);
  assert.equal(await mine(one.p), '나만 아는 말'); assert.deepEqual(sent.filter((x) => x[2].includes('나만 아는 말')).map((x) => x[1]).filter((x) => x !== '/api/v5/keep'), [], '체험 기록 말고는 보내지 않는다');
  await say(two2.p, origin); assert.deepEqual([await text(two2.p), await two(two2.p), await memo(two2.p, 'feel')], ['나만 아는 말', ME, '설렘']);
  for (const v of [b, g]) { await say(v.p, origin); assert.equal(await text(v.p), ''); assert.ok(!(await v.p.locator('body').innerText()).includes('나만 아는 말')); }
  // 손님의 것은 이 기기에만 있다
  await box(g.p).fill('손님의 말'); await until(g.p, () => (localStorage.getItem('vip1633.memos') || '').includes('손님의 말')); await sync(g.p); assert.deepEqual(sent.filter((x) => x[0] === '손님' && x[2].includes('손님의 말')), []);
  // 한쪽에서 비우면 다른 기기에서도 사라진다
  await box(two2.p).fill(''); await two2.p.locator('#says9 .syFs button').first().click(); await until(two2.p, () => !Object.keys(JSON.parse(localStorage.getItem('vip1633.memos') || '{}')).some((k) => /^(say|feel)\|/.test(k))); await sync(two2.p); assert.equal(await mine(two2.p), ''); await say(one.p, origin); assert.equal(await text(one.p), '');
  assert.equal((await server.saysRepo.list({ productId: 'lovetree', showKey: await keyOf(one.p), viewerSubjectId: 'none', limit: 9 })).rows.length, 0); await shut(one, two2, b, g);
});

test('#3376 나만 보는 속마음이 부딪히면: 나중에 고친 것이 남고, 열어 둔 빈 칸이나 옛 글이 새 글을 덮지 않는다', opts(200000), async (t) => {
  const { browser, origin } = await start(t), one = await visitor(browser, origin, A), other = await visitor(browser, origin, A);
  // 두 기기가 같은 공연의 빈 칸을 열어 둔 채, 한쪽이 먼저 쓴다. 다른 쪽은 고치지 않고 칸을 벗어난다
  await say(one.p, origin); await say(other.p, origin); await box(other.p).focus(); await wrote(one.p, '먼저 쓴 말');
  await sync(other.p); await other.p.locator('#says9 .syX').focus(); await sync(other.p); assert.equal(await text(other.p), '먼저 쓴 말', '열린 칸도 새로 채운다'); assert.equal(await mine(one.p), '먼저 쓴 말', '빈 칸이 덮지 않는다');
  // 끊긴 채 고친 두 글: 나중 것
  for (const v of [one, other]) await v.p.route('**/api/v5/keep', (r) => r.abort());
  await wrote(other.p, '기기 둘의 말'); await one.p.waitForTimeout(30); await wrote(one.p, '나중에 고친 말'); await one.p.unroute('**/api/v5/keep'); await other.p.unroute('**/api/v5/keep');
  await sync(one.p); await sync(other.p); await sync(one.p); assert.deepEqual([await mine(one.p), await text(one.p), await text(other.p)], ['나중에 고친 말', '나중에 고친 말', '나중에 고친 말']);
  // 한쪽은 비우고 다른 쪽은 고쳤다: 글이 남는다
  for (const v of [one, other]) await v.p.route('**/api/v5/keep', (r) => r.abort());
  await wrote(other.p, '남아야 하는 말'); await box(one.p).fill(''); await until(one.p, () => !(localStorage.getItem('vip1633.memos') || '').includes('나중에')); await one.p.unroute('**/api/v5/keep'); await other.p.unroute('**/api/v5/keep');
  await sync(one.p); await sync(other.p); await sync(one.p); assert.deepEqual([await mine(one.p), await text(one.p)], ['남아야 하는 말', '남아야 하는 말']); await shut(one, other);
});

test('#3376 나만 보기와 모두에게 보이기가 섞이지 않는다: 돌리면 공개에서는 사라지고 계정에 나만 보기로 남으며, 실패해도 공개로 바뀌지 않는다', opts(240000), async (t) => {
  const { server, browser, origin } = await start(t), one = await visitor(browser, origin, A), other = await visitor(browser, origin, A), { p } = one; await say(p, origin); const key = await keyOf(p);
  const open = async () => (await server.saysRepo.list({ productId: 'lovetree', showKey: key, viewerSubjectId: 'none', limit: 9 })).rows.map((r) => r.text).join(), press = (q, n) => q.locator('#says9 .syOpen button').nth(n).click(), poll = async (want) => { for (let i = 0; i < 60 && await open() !== want; i += 1) await p.waitForTimeout(100); assert.equal(await open(), want); };
  await wrote(p, '같은 말'); assert.equal(await mine(p), '같은 말'); await press(p, 1); await poll('같은 말'); await until(p, () => document.querySelector('.sySt').textContent.includes('저장했어')); await sync(p); assert.equal(await mine(p), '', '모두에게 보이는 글은 나만 보는 자리에 두지 않는다');
  // 다른 기기에서 나만 보기로 돌린다
  await say(other.p, origin); assert.deepEqual([await text(other.p), await two(other.p)], ['같은 말', ALL]); await press(other.p, 0); await poll(''); await sync(other.p); assert.equal(await mine(other.p), '같은 말');
  await say(p, origin); assert.deepEqual([await text(p), await two(p)], ['같은 말', ME], '앞 기기도 나만 보기로 바뀐다'); assert.equal(await open(), '');
  // 내리기가 실패하면 아직 보인다고 알리고, 그 뒤에 고친 나만 보는 글은 공개로 가지 않는다
  await press(p, 1); await poll('같은 말'); await p.route('**/api/v5/show-says?**', (r) => (r.request().method() === 'DELETE' ? r.abort() : r.continue())); await until(p, () => document.querySelector('.sySt').textContent.includes('저장했어')); await press(p, 0); await until(p, () => document.querySelector('.sySt').textContent.includes('다시')); assert.equal(await two(p), ALL, '아직 보이는 것을 나만 본다고 하지 않는다');
  await p.route('**/api/v5/show-says', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue())); let hold; const held = new Promise((ok) => { hold = ok; }); await p.unroute('**/api/v5/show-says?**'); await p.route('**/api/v5/show-says?**', async (r) => { if (r.request().method() !== 'DELETE') return r.continue(); await held; return r.abort(); });
  await press(p, 0); await box(p).fill('돌린 뒤의 말'); await until(p, () => (localStorage.getItem('vip1633.memos') || '').includes('돌린 뒤의 말')); hold(); await until(p, () => document.querySelector('.sySt').textContent.includes('다시')); assert.equal(await two(p), ME); assert.equal(await open(), '같은 말');
  await p.unroute('**/api/v5/show-says?**'); await p.unroute('**/api/v5/show-says'); await sync(p); await say(p, origin); await poll(''); assert.deepEqual([await text(p), await two(p), await mine(p)], ['돌린 뒤의 말', ME, '돌린 뒤의 말'], '다음에 열 때 내린다');
  // 보이기를 못 보내고 기다리는 동안 다른 기기에서 나만 보게 고쳤다: 고친 글은 공개로 나가지 않는다
  await p.route('**/api/v5/show-says', (r) => (r.request().method() === 'PUT' ? r.abort() : r.continue())); await press(p, 1); await until(p, () => document.querySelector('.sySt').textContent.includes('아직은 나만')); await sync(p); assert.equal(await mine(p), '돌린 뒤의 말', '아직 못 보낸 것은 나만 보는 글이다');
  await say(other.p, origin); await wrote(other.p, '다른 기기의 비밀'); await p.unroute('**/api/v5/show-says'); await say(p, origin); await p.waitForTimeout(800); assert.deepEqual([await open(), await text(p), await two(p)], ['', '다른 기기의 비밀', ME]); await shut(one, other);
});

test('#3376 나만 보는 속마음의 주인: 처음 저장하는 회원, 로그아웃, 회원 바뀜, 계정이 답하지 않을 때', opts(240000), async (t) => {
  const { server, browser, origin } = await start(t, { needsRecord: true }), v = await visitor(browser, origin), { p } = v;
  // 손님일 때 쓴 것은 처음 로그인한 회원의 것이 되고, 기록이 없던 회원도 이어서 저장된다
  await say(p, origin); await box(p).fill('손님 때의 말'); await until(p, () => (localStorage.getItem('vip1633.memos') || '').includes('손님 때의 말')); await v.login('subject-a'); await list(p); await sync(p); assert.equal(await mine(p), '손님 때의 말'); assert.equal((await server.workspace('subject-a')).revision, 1);
  // 로그인이 풀리고 다른 회원이 들어왔다: 앞 회원의 것이 보이지도 올라가지도 않는다
  await v.login('subject-b'); await list(p); await say(p, origin); assert.equal(await text(p), ''); await wrote(p, '둘째 회원의 말'); assert.equal(await mine(p), '둘째 회원의 말');
  // 5.1 의 다른 화면에서 맞춰도 섞이지 않는다
  await p.goto(origin + '/auth/login?next=%2Fv51%2F'); await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a'); await p.evaluate(async () => { await (await import('/v51/keep11.js')).sync(true); }); assert.equal(await mine(p), '손님 때의 말');
  await v.login('subject-a'); await list(p); await say(p, origin); assert.deepEqual([await text(p), await mine(p)], ['손님 때의 말', '손님 때의 말']);
  // 계정이 답하지 않아도 이 기기에는 남고 다음에 간다. 티켓도 함께 막히지 않는다
  await p.route('**/api/v5/keep', (r) => (r.request().method() === 'PUT' && r.request().postData().includes('"says"') ? r.fulfill({ status: 400, json: { error: { code: 'invalid_keep', message: 'x' } } }) : r.continue())); await box(p).fill('아직 못 간 말'); await until(p, () => (localStorage.getItem('vip1633.memos') || '').includes('아직 못 간 말')); await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('vip1633.stubs') || '{}'); s['시험|무대|2026-12-01'] = { at: 5, last: 5, n: 1, m: 1 }; localStorage.setItem('vip1633.stubs', JSON.stringify(s)); }); await sync(p);
  const far = await p.evaluate(async () => (await (await fetch('/api/v5/keep')).json()).data); assert.ok(far.stubs['시험|무대|2026-12-01'], '티켓은 간다'); assert.equal(await mine(p), '손님 때의 말', '받지 않은 칸은 그대로다'); await p.unroute('**/api/v5/keep'); await sync(p); assert.equal(await mine(p), '아직 못 간 말');
  // 나가면 이 기기의 것은 삭제되고, 다시 들어오면 계정에서 온다
  await p.goto(origin + '/v51/'); await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a'); await p.evaluate(() => Store.leave()); await until(p, () => Store.nick === ''); const left = await p.evaluate(() => JSON.stringify({ ...localStorage })); for (const w of ['손님 때의 말', '아직 못 간 말']) assert.ok(!left.includes(w), '나간 기기에 남지 않는다'); await say(p, origin); assert.equal(await text(p), '');
  await v.login('subject-a'); await list(p); await say(p, origin); assert.equal(await text(p), '아직 못 간 말'); await shut(v);
});

test('#3376 나만 보는 속마음은 내 자료 내려받기에 들어가고, AI 에게 묻는 말에는 들어가지 않는다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), v = await visitor(browser, origin, A), { p } = v; server.assist.chunks = ['답']; await say(p, origin); await wrote(p, '파일에만 있는 말');
  const asked = []; p.on('request', (r) => { if (/ai-assist|assist|agent/.test(new URL(r.url()).pathname) && r.method() !== 'GET') asked.push(r.postData() || ''); });
  await p.goto(origin + '/v51/'); await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a'); p.on('dialog', (d) => void d.accept()); const file = p.waitForEvent('download'); await p.evaluate(() => MyData.exportRecords(null)); const got = JSON.parse(await readFile(await (await file).path(), 'utf8'));
  assert.deepEqual(got.showSays.map((x) => [x.text, x.feel, Number.isFinite(Date.parse(x.at))]), [['파일에만 있는 말', '', true]]); assert.ok(Array.isArray(got.trees));
  Object.assign(server.assist, { enabled: true, mode: 'ok', gap: 5 }); await p.goto(origin + '/v51/'); await until(p, () => typeof Store === 'object' && Store.nick === 'tester_a'); await openHub(p, 'big'); await p.waitForFunction(() => Ask51.engine); await ask(p, '없는이름봉봉 누구야?'); await ask(p, '이 장면이 왜 좋은지 설명해 줘'); assert.ok(server.assist.asked.length >= 1, 'AI 에게 실제로 물었다');
  assert.ok(!JSON.stringify([asked, server.assist.asked]).includes('파일에만 있는 말')); await shut(v);
});
