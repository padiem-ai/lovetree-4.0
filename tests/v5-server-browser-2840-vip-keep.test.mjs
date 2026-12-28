// 다가가기에서 담은 것이 정말 내 것이 되는가(#3376): 내 트리 · 손님 초안 · 저장 실패의 말 · 두 기기의 티켓 · 나가기와 회원 바뀜 · 안내
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, sit, at, pick, said, until, trees, wallet, local, list } from './helpers/v51-vip.mjs';

const VIP = /· VIP$/, vipTrees = async (server, who) => (await trees(server, who)).filter((t) => VIP.test(t.title || t.subject || t.name || ''));

test('#3376 다가가기: 회원이 담은 순간이 서버의 내 트리에 있고, 같은 장면은 두 번 담기지 않으며, 한 줄도 그 순간에 적힌다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), { p, errors } = await visitor(browser, origin, { as: 'subject-a' });
  await sit(p); await at(p, 40); await pick(p); await said(p, '내 트리에 담았어');
  let mine = await vipTrees(server); assert.equal(mine.length, 1, '공연마다 트리 한 그루'); assert.equal(mine[0].moments.length, 1);
  const v = await p.evaluate(() => vip.seats().find((s) => s.id === vip.s.at).v); assert.ok(JSON.stringify(mine[0].moments[0]).includes(v), '앉은 자리의 영상이 담겼다');
  await p.locator('#line').fill('여기서 심장이 멎었다'); await p.locator('#lGo').click(); await said(p, '한 줄도 내 트리에 적었어'); assert.ok(JSON.stringify((await vipTrees(server))[0].moments[0]).includes('여기서 심장이 멎었다'));
  assert.equal(await p.locator('#msg a').getAttribute('href'), '/v51/tree?t=' + encodeURIComponent(mine[0].id));
  await p.waitForTimeout(750); await at(p, 40.6); await pick(p); await said(p, '이미 담은 장면이야'); assert.equal((await vipTrees(server))[0].moments.length, 1, '같은 장면은 하나');
  assert.equal(JSON.parse(await local(p, 'vip1633.moments')).length, 1, '체험의 순간도 하나');
  await p.waitForTimeout(750); await at(p, 90); await pick(p); await said(p, '내 트리에 담았어'); mine = await vipTrees(server); assert.deepEqual([mine.length, mine[0].moments.length], [1, 2], '다른 장면은 같은 트리에 이어 담긴다');
  assert.deepEqual(errors, []);
});

test('#3376 다가가기: 손님이 담은 것은 5.1 의 초안에 있고, 로그인하면 내 트리에 심긴다. 첫 화면은 저장 코드를 받지 않는다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin), loaded = () => p.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /server-api|store\.js|keep11/.test(n)));
  await sit(p); assert.deepEqual(await loaded(), [], '담기 전에는 저장 코드를 받지 않는다');
  await at(p, 30); await pick(p); await said(p, '맡아 뒀어'); await p.locator('#line').fill('손님의 한 줄'); await p.locator('#lGo').click(); await p.locator('#line').fill('러비'); await p.locator('#lGo').click(); await said(p, '한 줄도 맡아 뒀어');
  const draft = JSON.parse(await local(p, 'lt72.draft')); assert.deepEqual([draft.guest, draft.moments.length, draft.moments[0].note], [true, 1, '손님의 한 줄']);
  await p.waitForTimeout(750); await pick(p); await said(p, '이미 담은 장면이야'); assert.equal(JSON.parse(await local(p, 'lt72.draft')).moments.length, 1);
  const q = await ctx.newPage(); await q.goto(origin + '/auth/login?next=%2Fv51%2F', { waitUntil: 'load' }); await until(q, () => typeof Store === 'object' && Store.nick === 'tester_a' && Store.trees.some((t) => t.moments.some((m) => m.note === '손님의 한 줄')));
  assert.equal((await vipTrees(server))[0].moments.length, 1); assert.equal(await local(q, 'lt72.draft'), null, '초안은 심긴 뒤 비워진다'); assert.deepEqual(errors, []);
});

test('#3376 다가가기: 저장이 안 되면 담겼다고 말하지 않고, 다시 누르면 하나만 담긴다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t), { p, errors } = await visitor(browser, origin, { as: 'subject-a' }); let down = true;
  await p.route('**/api/workspace', (r) => (down && r.request().method() === 'PATCH' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable"}}' }) : r.continue()));
  await sit(p); await at(p, 50); await pick(p); await said(p, '지금은 내 트리에 못 담았어'); assert.equal(await p.locator('#msg a').count(), 0, '[트리 보기]가 없다'); assert.equal((await vipTrees(server)).length, 0);
  // 공연을 나와 심기: 못 심으면 심겼다고 말하지 않고 단추가 남는다
  await p.evaluate(() => document.getElementById('up').click()); await until(p, () => vip.s.state === 'hall' && !vip.s.busy); await p.locator('#out').click(); await until(p, () => vip.s.state === 'exit' && !vip.s.busy);
  const seen = p.locator('#exNote').getByRole('button', { name: /^내가 본 자리만 1$/ }); await p.locator('#plant').click(); await seen.click(); await until(p, () => /못 심었어/.test(document.getElementById('exS').textContent)); assert.equal(await p.locator('#plant').isVisible(), true);
  down = false; await until(p, () => !vip.s.busy); await p.locator('#plant').click(); await seen.click(); await until(p, () => /나무 한 그루가 됐어/.test(document.getElementById('exS').textContent)); const mine = await vipTrees(server); assert.deepEqual([mine.length, mine[0].moments.length], [1, 1]);
  assert.deepEqual(errors, []);
});

test('#3376 다가가기: 서버가 누구인지 답하지 못하면 손님으로 여겨 담았다고 하지 않는다', opts(90000), async (t) => {
  const { browser, origin } = await start(t), { p } = await visitor(browser, origin, { as: 'subject-a' }); await sit(p);
  await p.route('**/api/**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"server_busy"}}' })); await at(p, 20); await pick(p); await said(p, '못 담았어'); assert.equal(await local(p, 'lt72.draft'), null);
});

test('#3376 다가가기: 한 기기에서 끊은 티켓과 남긴 순간이 다른 기기에도 있고, 붙인 자리도 따라온다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), A = await visitor(browser, origin, { as: 'subject-a' }), B = await visitor(browser, origin, { as: 'subject-a', width: 390, height: 844 });
  assert.equal(await wallet(B.p), 0); await sit(A.p); await at(A.p, 60); await pick(A.p); await said(A.p, '내 트리에 담았어'); assert.equal(await wallet(A.p), 1);
  const key = await A.p.evaluate(() => vip.show.key); await A.p.evaluate((k) => { const s = JSON.parse(localStorage.getItem('vip1633.seats') || '{}'); s[k] = { e0: { v: 'abcdefghijk', name: '내 자리' } }; localStorage.setItem('vip1633.seats', JSON.stringify(s)); return VipKeep.soon(true); }, key);
  await B.open(); await until(B.p, () => document.querySelector('.walGo')?.textContent.includes('1') && !document.querySelector('.walGo').hidden);
  assert.deepEqual(JSON.parse(await local(B.p, 'vip1633.stubs')), JSON.parse(await local(A.p, 'vip1633.stubs')), '티켓이 같다'); assert.equal(JSON.parse(await local(B.p, 'vip1633.moments')).length, 1);
  await B.p.locator('#tkList .tk:visible').first().click(); await until(B.p, () => vip.s.state === 'hall' && !vip.s.busy); assert.equal(await B.p.locator('.tkHold').count(), 0, '다녀온 공연은 다시 끊지 않는다'); assert.ok(await B.p.evaluate(() => vip.seats().some((s) => s.v === 'abcdefghijk')), '붙인 자리가 있다');
  assert.deepEqual([...A.errors, ...B.errors], []);
});

test('#3376 다가가기: 다른 탭에서 나가면 바로 비우고, 다음 회원과 손님에게 앞 회원의 티켓 · 순간 · 이름이 보이지 않는다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, login } = await visitor(browser, origin, { as: 'subject-a' }); await sit(p); await at(p, 60); await pick(p); await said(p, '내 트리에 담았어'); await p.locator('#line').fill('가의 한마디'); await p.locator('#lGo').click(); await said(p, '한 줄도');
  const q = await ctx.newPage(); await q.goto(origin + '/v51/', { waitUntil: 'load' }); await until(q, () => typeof Store === 'object' && Store.nick === 'tester_a');
  // 다른 탭이 비운 바로 뒤에 이 화면이 본 시간을 한 번 더 적어도 남지 않는다
  await p.evaluate(() => { let once = false; addEventListener('storage', () => { if (once || localStorage.getItem('vip1633.owner')) return; once = true; localStorage.setItem('vip1633.stays', JSON.stringify({ late: { n: 1, s: 2 } })); }, true);
    // 화면이 다 치우고 새로 열리기 바로 앞에 적혀도 마찬가지다
    addEventListener('pagehide', () => localStorage.setItem('vip1633.stays', JSON.stringify({ last: { n: 1, s: 2 } }))); });
  await q.evaluate(() => Store.leave());
  await p.waitForURL(/\/v51\/vip\/\?list=1$/, { timeout: 20000 }); await list(p); assert.equal(await wallet(p), 0);
  const left = (r) => r.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => /^vip1633\.(stubs|moments|seats|records|trees|memos|talk|stays|off|tall|me|visited|cuts|view|away)/.test(k) && !/^(\{\}|\[\]|null)$/.test(localStorage.getItem(k) || sessionStorage.getItem(k) || 'null')).filter((k) => /가의 한마디|tester_a|"n":|songAt/.test((localStorage.getItem(k) || '') + (sessionStorage.getItem(k) || ''))));
  assert.deepEqual(await left(p), [], '이 기기에 남은 것이 없다'); assert.equal(await p.evaluate(() => document.querySelectorAll('iframe').length), 0, '재생기가 남지 않는다');
  await login('subject-b'); await list(p); assert.equal(await wallet(p), 0); assert.equal(await p.locator('#mySeats').isVisible(), false); await sit(p); assert.equal(await p.evaluate(async () => (await VipMember.me()).name), 'tester_b');
  await login('subject-a'); await list(p); await until(p, () => !document.querySelector('.walGo').hidden); assert.equal(await wallet(p), 1, '돌아온 회원의 티켓은 계정에서 다시 온다');
});

test('#3376 다가가기: 로그인이 풀리면 손님에게 보이지 않게 치워 두고, 같은 회원이 돌아오면 되돌린다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, open, login } = await visitor(browser, origin, { as: 'subject-a' }); await sit(p); await at(p, 60); await pick(p); await said(p, '내 트리에 담았어'); await p.locator('#line').fill('남겨 둔 말'); await p.locator('#lGo').click(); await said(p, '한 줄도');
  await until(p, () => !!localStorage.getItem('lt72.keep11.owner')); await ctx.clearCookies(); await open(); assert.deepEqual([await wallet(p), await local(p, 'vip1633.talk')], [0, null]);
  await login('subject-a'); await list(p); await until(p, () => !document.querySelector('.walGo').hidden); assert.ok((await local(p, 'vip1633.talk')).includes('남겨 둔 말'));
});

test('#3376 다가가기: [안내]가 열리고, 그동안 재생기는 비켜 쉬며, 뒤로 가기는 안내만 닫는다', opts(120000), async (t) => {
  const { browser, origin } = await start(t);
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { p, errors } = await visitor(browser, origin, { width, height }); // 티켓 목록의 [안내]는 배우기, 자리의 [안내]는 글 안내다
    await p.locator('.helpB:visible').first().click(); await p.locator('#learn').waitFor(); assert.equal(await p.locator('.g11').count(), 0); await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('#learn'));
    await sit(p); await at(p, 33); await p.locator('#more').click(); await p.locator('#seat .helpB').click(); await p.locator('.g11').waitFor(); assert.equal(await p.locator('.g11 details').count(), 9);
    const small = await p.locator('.g11 :is(button,summary)').evaluateAll((l) => l.map((e) => e.getBoundingClientRect()).filter((r) => r.height < 43.5 || r.width < 43.5).length); assert.equal(small, 0, '누름 칸 44px'); assert.ok(await p.evaluate(() => document.querySelector('.g11>div').scrollWidth <= document.querySelector('.g11>div').clientWidth + 1));
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('.g11') && !history.state?.guide);
    await at(p, 33); if (!await p.locator('#seat .helpB').isVisible()) await p.locator('#more').click(); await p.locator('#seat .helpB').click(); await p.locator('.g11').waitFor(); assert.deepEqual(await p.evaluate(() => [vip.p.getPlayerState(), getComputedStyle(document.querySelector('#screen iframe')).visibility]), [2, 'hidden']);
    await p.goBack(); await until(p, () => !document.querySelector('.g11')); await until(p, () => vip.s.ps === 1); assert.deepEqual(await p.evaluate(() => [vip.s.state, Math.round(vip.p.getCurrentTime()), getComputedStyle(document.querySelector('#screen iframe')).visibility]), ['seat', 33, 'visible']);
    assert.ok(await p.evaluate(() => { const r = document.querySelector('#screen').getBoundingClientRect(); return r.width >= 200 && r.height >= 200; })); assert.deepEqual(errors, []); await p.context().close();
  }
});

test('#3376 다가가기: 약관을 묻는 창이 뜨는 동안 재생기는 비켜 쉬고, 닫으면 담기지 않으며, 동의하면 그대로 담긴다', opts(120000), async (t) => {
  const { server, browser, origin } = await start(t, { people: [], agreement: { terms: '2026-12-01', privacy: '2026-12-02' } });
  for (const width of [1366, 390]) {
    const { p, errors } = await visitor(browser, origin, { as: width === 390 ? 'subject-b' : 'subject-a', width, height: 844 }), who = width === 390 ? 'subject-b' : 'subject-a', box = p.locator('#agree[open]');
    await sit(p); await at(p, 40); await pick(p); await box.waitFor(); await until(p, () => getComputedStyle(document.querySelector('#screen iframe')).visibility === 'hidden');
    assert.ok(await box.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && [...e.querySelectorAll('button,a')].every((b) => { const r = b.getBoundingClientRect(); return r.height >= 43.5 && r.width >= 43.5; }))); assert.ok(!/ag_/.test(await box.innerText()), '글이 열쇠로 나오지 않는다');
    await box.locator('.agX').click(); await said(p, '못 담았어'); assert.equal((await vipTrees(server, who)).length, 0); await until(p, () => vip.s.ps === 1);
    await p.waitForTimeout(750); await pick(p); await box.waitFor(); await box.locator('.agPick').first().click(); await box.locator('#agAll').check(); await box.locator('#agGo').click(); await said(p, '내 트리에 담았어'); assert.equal((await vipTrees(server, who))[0].moments.length, 1); assert.deepEqual(errors, []); await p.context().close();
  }
});
