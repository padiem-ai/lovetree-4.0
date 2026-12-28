// #3376 방송국 · 내 방송 · 다음 공연 투표 · 공연 요청 · 단짝의 수 · 추천 트리 즐겨찾기: 서버가 켜졌을 때와 꺼졌을 때, 손님과 회원, 차단한 사이.
//   서버는 운영과 같은 코드(메모리 저장소)이고 재생기는 가짜다. 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { opts, until, start, visitor, list, sit, local } from './helpers/v51-vip.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대, NEXT = JSON.parse(readFileSync(new URL('../public/v51/vip/next.json', import.meta.url), 'utf8'));
const SHOW = DATA.find((m) => !m.종류 && m.묶음 === '멤버' && m.누구 === '에이티즈' && m.자리들.length > 5), STAGE = SHOW.자리들[0].id;
const CUT = [0, 120, 300].map((t, i) => t + '~' + SHOW.자리들[i].id).join('.') + '.600', EDIT = '/v51/vip/edit/?cut=' + STAGE + '&c=' + CUT, ONAIR = '/v51/vip/onair/';
const P = 'lovetree';
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), shown = (p, sel) => p.locator(sel).filter({ visible: true }).count();
const cards = (p) => p.locator('#cast .card h3').allTextContents(), onair = async (p, origin) => { await p.goto(origin + ONAIR); await p.locator('#pals .card').first().waitFor(); };
const save = async (p, title, open) => { await p.locator('#title').waitFor(); await p.locator('#title').fill(title); await p.locator('#open').setChecked(open); await p.locator('#save').click(); };

test('#3376 표가 아직 없으면: 단추도 자리도 보이지 않고, 주소로 와도 공연 목록으로 돌아간다', opts(150000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const as of ['', 'subject-a']) {
    const { ctx, p, errors } = await visitor(browser, origin, { as });
    assert.equal(await p.locator('#doors button').count(), 3); for (const gone of ['#tkEdits', '#askB', '#askB2']) assert.equal(await shown(p, gone), 0, gone);
    for (const to of [ONAIR, EDIT, '/v51/vip/edit/']) { await p.goto(origin + to); await p.waitForURL('**/v51/vip/?list=1'); await list(p); }
    await sit(p); await p.locator('#more').click(); assert.equal(await shown(p, '#give'), 0);
    if (as) { await p.goto(origin + '/v51/trees'); await p.locator('#trBody .vCard').first().waitFor(); assert.equal(await p.evaluate(async () => (await import('/v51/shelf-star.js')).live()), false); assert.equal(await p.locator('#trBody .cover[data-k^="s"] .trStar').count(), 0); }
    assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 방송국: 회원이 내보낸 방송을 다른 회원이 보고 공감하며, 손님에게는 회원의 방송이 가지 않고, 차단한 사이에서는 보이지 않는다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), B = await visitor(browser, origin, { as: 'subject-b', width: 390, height: 844 }), G = await visitor(browser, origin);
  await A.p.goto(origin + EDIT); await save(A.p, '나만 볼 것', false); await A.p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor(); await A.p.goto(origin + EDIT); await save(A.p, '첫 방송', true); await A.p.waitForURL('**/onair/?id=ed.*'); await A.p.locator('#cast .card.new9').waitFor();
  assert.deepEqual(await cards(A.p), ['첫 방송'], '나만 보기로 둔 것은 방송국에 없다'); assert.equal(await A.p.locator('#cast .heart').count(), 0, '내 방송에는 공감 단추가 없다');
  await onair(B.p, origin); assert.deepEqual(await cards(B.p), ['첫 방송']); assert.equal(await B.p.locator('#cast .by').innerText(), 'tester_a PD'); const h = B.p.locator('#cast .heart'); await h.click(); await until(B.p, () => document.querySelector('#cast .heart').getAttribute('aria-pressed') === 'true'); assert.equal((await h.innerText()).trim(), '공감 1');
  assert.equal(await B.p.locator('#pals .heart').count(), 0, '캐릭터의 방송에는 공감을 붙이지 않는다'); assert.ok(await wide(B.p));
  await onair(G.p, origin); assert.deepEqual(await cards(G.p), []); assert.equal(await G.p.locator('#cast .none').count(), 1); assert.equal(await G.p.locator('#pals .card').count(), 9);
  // 방송을 열면 보던 순서로 시작할 수 있고, 돌아가는 곳은 방송국이다
  await B.p.locator('#cast .see').click(); await B.p.locator('#gift').waitFor(); await B.p.locator('#gift .gb9').click(); await B.p.waitForURL('**' + ONAIR); await B.p.locator('#pals .card').first().waitFor();
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' }); await onair(B.p, origin); assert.deepEqual(await cards(B.p), [], '차단한 사이'); await onair(A.p, origin); assert.deepEqual(await cards(A.p), ['첫 방송']);
  // 나의 공간의 [체험]에 둘 다 있다
  await A.p.goto(origin + '/v51/space'); const got = await A.p.evaluate(async () => (await (await import('/v51/nearlog.js')).data()).edits.map((x) => x.title)); assert.deepEqual(got.sort(), ['나만 볼 것', '첫 방송']);
  for (const v of [A, B, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 내 방송: 손님 것은 이 기기에만 있고, 들어오면 나만 보기로 계정에 옮겨지며, 고치고 거둘 수 있다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t);
  for (const width of [1366, 390]) {
    const { ctx, p, errors, login } = await visitor(browser, origin, { width, height: 844 }), title = '손님 방송 ' + width, sent = []; p.on('request', (r) => { if (r.method() !== 'GET') sent.push(r.url()); });
    await p.goto(origin + EDIT); await save(p, title, true); await until(p, () => /vip1633/.test(Object.keys(localStorage).join()) && !!localStorage.getItem('vip1633.edits')); assert.ok((await local(p, 'vip1633.edits')).includes(title)); assert.deepEqual(sent.filter((u) => u.includes('/edits')), []); assert.ok(await wide(p));
    await login('subject-a'); await list(p); await p.goto(origin + '/v51/vip/edit/'); await p.locator('.edB', { hasText: title }).waitFor(); await until(p, () => localStorage.getItem('vip1633.edits') === '[]');
    const row = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.find((x) => x.title === title); assert.equal(row.open, false, '남에게 보이는 일은 다시 누를 때만 한다');
    await p.locator('.edB', { hasText: title }).locator('.ed').click(); await p.waitForURL('**&e=ed.*'); await p.locator('#bar button').nth(1).click(); await p.locator('#one .row button').last().click(); await p.locator('#save').click(); await p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor();
    const now = (await server.editsRepo.mine({ productId: P, subjectId: 'subject-a', limit: 50 })).rows.filter((x) => x.title === title); assert.equal(now.length, 1, '고치면 새로 늘지 않는다'); assert.equal(now[0].cut.split('.').length, 3, '칸 하나를 뺐다');
    await p.goto(origin + '/v51/vip/edit/'); const x = p.locator('.edB', { hasText: title }).locator('.x'); await x.click(); await x.click(); await until(p, (title) => !document.getElementById('list').textContent.includes(title), title); assert.deepEqual(errors, []); await ctx.close();
  }
});

test('#3376 투표와 요청: 세 개까지 뽑고, 표 수는 보이지 않으며, 요청은 내 것만 보이고, 손님에게는 들어오라고 말한다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 }), G = await visitor(browser, origin), { p } = A;
  await onair(p, origin); const b = (i) => p.locator('#next button').nth(i), on = () => p.locator('#next button[aria-pressed="true"]').count();
  for (let i = 0; i < 3; i++) { await b(i).click(); await until(p, (n) => document.querySelectorAll('#next button[aria-pressed="true"]').length === n, i + 1); } await b(3).click(); await p.locator('#msg.on', { hasText: '세 개까지' }).waitFor(); assert.equal(await on(), 3); await b(0).click(); await until(p, () => document.querySelectorAll('#next button[aria-pressed="true"]').length === 2);
  assert.equal(await p.locator('#next button').count(), NEXT.length); assert.ok(!/\d+표|\d+명/.test(await p.locator('#next').innerText()));
  await p.locator('#askI').fill('봄 공연을 열어 주세요'); await p.locator('#askF .yes').click(); await p.locator('#asks', { hasText: '봄 공연을 열어 주세요' }).waitFor(); assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-a', limit: 9 })).rows?.length, 1);
  await onair(G.p, origin); await G.p.locator('#askI').fill('손님의 요청'); await G.p.locator('#askF .yes').click(); await G.p.locator('#msg.on', { hasText: '들어온' }).waitFor(); assert.equal(await G.p.locator('#asks .fanR').count(), 0); await G.p.locator('#next button').first().click(); assert.equal(await G.p.locator('#next button[aria-pressed="true"]').count(), 0);
  // 공연 목록에서도 같은 요청 창이 열린다
  await p.goto(origin + '/v51/vip/?list=1'); await list(p); await p.locator('#askB').click(); await p.locator('.ask9 input').fill('여름 공연'); await p.locator('.ask9 .big').click(); await p.locator('.ask9 h3', { hasText: '요청했어요' }).waitFor(); assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-a', limit: 9 })).rows?.length, 2);
  for (const v of [A, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});

test('#3376 추천 트리의 즐겨찾기: 다시 열어도 같은 트리에 남고, 목록의 차례를 뒤집어도 그 트리의 것이다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), { p } = A, sel = '#trBody .cover[data-k^="s"]';
  await p.goto(origin + '/v51/trees'); const card = p.locator(sel).filter({ has: p.locator('.trStar') }).first(); await card.waitFor(); const key = await card.getAttribute('data-k'), name = await card.locator('strong').innerText(); await card.locator('.trStar').click(); await until(p, (k) => document.querySelector('#trBody .cover[data-k="' + k + '"] .trStar').getAttribute('aria-pressed') === 'true', key);
  await p.reload(); await p.locator(sel).first().waitFor();
  const got = await p.evaluate(async () => { const F = await import('/v51/flow11.js'), S = await import('/v51/shelf-star.js'), a = await F.shelf(); SITE.trees.reverse(); const b = await F.shelf(); SITE.trees.reverse(); const own = (l) => Object.fromEntries(l.filter((t) => !t.crew).map((t) => [t.moments[0].momentKey, t.starKey])); return { on: a.filter((t) => S.has(t)).map((t) => t.name), keys: a.map((t) => t.starKey), a: own(a), b: own(b), moved: a.at(-1).key !== b.find((t) => t.starKey === a.at(-1).starKey).key }; });
  assert.deepEqual(got.on, [name]); assert.equal(new Set(got.keys).size, got.keys.length, '열쇠가 겹치지 않는다'); assert.ok(got.keys.every((k) => /^[A-Za-z0-9_-]{1,64}$/.test(k))); assert.deepEqual(got.a, got.b); assert.equal(got.moved, true, '번호는 바뀌었다');
  assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('#3376 단짝의 수: 다섯 명이 모이기 전에는 자리가 없고, 모이면 한 줄이며, 회원의 것만 적힌다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 }), { p } = A;
  const play = async () => { await p.goto(origin + '/v51/pal/'); for (let i = 0; i < 60 && !await p.locator('.end h1').count(); i++) { await p.locator('#pal button:visible').first().click(); await p.waitForTimeout(60); } await p.locator('.end h1').waitFor(); await p.waitForTimeout(600); };
  await play(); assert.equal(await p.locator('.end .cnt').count(), 0); const mine = await server.picksRepo.mine({ productId: P, subjectId: 'subject-a', kind: 'pal' }); assert.equal(mine.items.length, 1);
  for (let i = 0; i < 5; i++) await server.picksRepo.add({ productId: P, subjectId: 'more-' + i, kind: 'pal', item: 'heart', most: 1, only: true });
  await play(); assert.match(await p.locator('.end .cnt').innerText(), /^6명이 했고, 지금까지 제일 많이 고른 단짝은 로지 \([56]명\)$/); assert.deepEqual(A.errors, []); await A.ctx.close();
});

test('#3376 자리에서: 소리가 안 맞는 자리는 요청으로 가고, 내가 붙인 직캠은 확인 뒤에 모두의 자리가 되며, 기록이 없던 회원의 첫 저장도 이어진다', opts(150000), async (t) => {
  const { server, browser, origin } = await start(t, { needsRecord: true }), A = await visitor(browser, origin, { as: 'subject-b' }), { p } = A;
  await p.goto(origin + EDIT); await save(p, '첫 저장', false); await p.locator('#msg', { hasText: '나만 보게 저장했어요' }).waitFor();
  await p.goto(origin + '/v51/vip/?v=' + SHOW.자리들[1].id); await until(p, () => vip.s.state === 'seat' && vip.s.ready && !vip.s.busy); await p.locator('#more').click(); await p.locator('#tOff').click(); await until(p, async () => (await (await fetch('/api/v5/show-asks')).json()).asks?.length === 1);
  assert.equal((await server.asksRepo.mine({ productId: P, subjectId: 'subject-b', limit: 9 })).rows[0].kind, 'sync');
  const made = await p.evaluate(async (stage) => (await VipPost.call('POST', '/api/v5/fan-seats', { stage, video: 'fancam00001', title: '왼쪽 자리', song: '노래', gap: 1.5, own: true })), STAGE); assert.ok(made);
  const G = await visitor(browser, origin), seats = () => G.p.evaluate(async (stage) => { const l = await (await import('/v51/vip/cut9.js')).shows(); return l.find((x) => x.자리들[0].id === stage).자리들.filter((x) => x.id === 'fancam00001').map((x) => [x.자리, x.차이]); }, STAGE);
  await G.p.goto(origin + ONAIR); await G.p.locator('#pals .card').first().waitFor(); assert.deepEqual(await seats(), [], '확인 전에는 나만 안다');
  const row = (await server.seatsRepo.all({ productId: P, state: 'wait', limit: 9 })).rows[0]; await server.seatsRepo.judge({ productId: P, id: row.id, state: 'ok', at: new Date().toISOString() });
  await G.p.reload(); await G.p.locator('#pals .card').first().waitFor(); assert.deepEqual(await seats(), [['왼쪽 자리', 1.5]]);
  for (const v of [A, G]) { assert.deepEqual(v.errors, []); await v.ctx.close(); }
});
