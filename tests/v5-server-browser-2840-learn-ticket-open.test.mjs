// 티켓북 따라 하기와 모두에게 보이는 것: 이미 보인 글과 공개 범위, 다른 회원 글의 공감 · 신고, 안내 뒤의 보통 기능.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, until, start, visitor } from './helpers/v51-vip.mjs';
import { A, B, CHOICE, EMPTY, FEEL, NOTE, OLD, TRY, bubble, fresh, guided, holdOut, kept, learn, noteAt, openBook, pressAll, publicOf, quit, rowOf, settle, shut, swapSay, tryBox, untouched, walk, watch } from './helpers/v51-learn-ticket.mjs';

const ME = 'true,false', ALL = 'false,true', SAYS = '/api/v5/show-says';
const answer = (p, method, part = '') => p.waitForResponse((r) => r.request().method() === method && r.url().includes(SAYS) && r.url().includes(part));

test('티켓북 따라 하기는 모두에게 보인 글 · 공감 · 신고를 건드리지 않고, 안내 뒤의 보통 기능은 그대로 된다', opts(200000), async (t) => {
  const { server, browser, origin } = await start(t), key = await guided(browser, origin);
  // 같은 공연에 다른 회원의 글이 하나 있다
  const b = await visitor(browser, origin, B);
  await b.p.evaluate(([url, show]) => VipPost.call('PUT', url, { show, text: '다른 회원의 말', feel: '웃음' }), [SAYS, key]);
  await shut(b);
  const v = await visitor(browser, origin, A), { p } = v, log = await watch(v), out = await holdOut(v);
  await noteAt(p, origin, key, OLD, true);
  const before = await kept(p), open = await publicOf(server, key);
  assert.deepEqual([open.mine.text, open.mine.feel, open.rows.length, before.memos['open|' + key]], [OLD, FEEL, 1, '1'], '준비: 모두에게 보인 내 글과 다른 회원의 글');
  await learn(p, origin, log);
  await walk(p, -1);
  assert.deepEqual(await tryBox(p), EMPTY, '연습 칸은 내 글과 느낌을 이어받지 않는다');
  await walk(p, 0);
  const said = [await bubble(p)];
  assert.equal((await walk(p, 2)).typed, true);
  said.push(await bubble(p));
  const pair = p.locator('.tkWal .syTry .syOpen button'), state = () => pair.evaluateAll((l) => l.map((x) => x.getAttribute('aria-pressed')).join());
  assert.equal(await state(), ME, '연습은 나만 보기에서 시작한다');
  await pair.last().evaluate((x) => x.click());
  assert.equal(await state(), ALL, '고르는 모양은 바뀐다');
  await p.locator('.tkWal .syFew').getByText(TRY).waitFor();
  await pair.first().evaluate((x) => x.click());
  assert.equal(await state(), ME);
  await pair.last().evaluate((x) => x.click());
  // 연습 목록에서 다른 회원의 글에 공감하고 신고해 본다
  await walk(p, 5);
  const their = p.locator('#says9 .syOne:has(.syA)');
  assert.equal(await their.count(), 1);
  await their.locator('.syL').evaluate((x) => x.click());
  assert.equal(await their.locator('.syL').getAttribute('aria-pressed'), 'true', '공감은 연습 목록에서만 켜진다');
  await their.locator('.syR').evaluate((x) => x.click());
  assert.equal(await their.locator('.syW button').count(), 5);
  await their.locator('.syW button').last().evaluate((x) => x.click());
  assert.equal(await their.locator('.syW').count(), 0, '까닭을 고르면 닫히기만 한다');
  assert.equal(await their.getByText('다른 회원의 말').count(), 1, '신고했다고 하지 않는다');
  // 연습 티켓의 그림: 속마음을 넣고 빼는 것은 되고, 단추는 눌러도 밖으로 나가지 않는다
  await walk(p, 10);
  await swapSay(p);
  const told = await pressAll(p);
  await settle(p);
  assert.deepEqual(out, [], '연습 티켓은 공유 · 저장 · 복사를 부르지 않는다');
  assert.deepEqual(told.filter((x) => !x.includes('연습')), [], '눌렀을 때 연습이라고 말한다');
  assert.deepEqual(said, [NOTE, CHOICE], '남지 않고 공개되지 않는다고 말한다');
  await walk(p);
  await settle(p);
  const after = await kept(p);
  assert.deepEqual([after.memos, after.account], [before.memos, before.account], '글 · 느낌 · 때 · 공개 범위가 그대로다');
  assert.deepEqual(await publicOf(server, key), open, '내 공개 글과 다른 회원 글의 공감 수가 그대로다');
  untouched(log, before.account);
  // 보통 칸: 고치면 모두에게 보인 글도 바뀌고, 나만 보기로 돌리면 내려간다
  const one = await openBook(p, origin, key), two = one.locator('.syOpen button');
  await until(p, (words) => [...document.querySelectorAll('.tkWal textarea')].some((x) => x.value === words), OLD);
  assert.equal(await two.last().getAttribute('aria-pressed'), 'true');
  // 보통 티켓의 그림: 세 단추가 모두 이어져 있다
  await one.locator('.wSave').click();
  await swapSay(p);
  const real = await pressAll(p);
  assert.deepEqual(out, ['그림 복사', '저장', '링크 복사'], '보통 티켓은 복사와 저장을 부른다');
  assert.deepEqual(real.filter((x) => x.includes('연습')), []);
  await p.locator('.tkSh .syX').click();
  const put = answer(p, 'PUT');
  await one.locator('.syMe textarea').fill('고쳐 쓴 말');
  assert.equal((await put).status(), 200);
  assert.equal((await publicOf(server, key)).mine.text, '고쳐 쓴 말');
  const gone = answer(p, 'DELETE');
  await two.first().click();
  assert.equal((await gone).status(), 200);
  assert.equal((await publicOf(server, key)).mine, null);
  assert.equal((await kept(p)).memos['say|' + key], '고쳐 쓴 말', '내 글은 나만 보게 남는다');
  // 보통 목록: 연습에서 누른 것은 이어지지 않고, 공감과 신고는 서버로 간다
  await one.locator('.syFew .sayB').click();
  await their.waitFor();
  const listStep = await p.evaluate(async () => { const { LESSONS } = await import('/v51/learn/lessons.js'); return LESSONS.ticket.steps().findIndex((x) => x.q === '#says9 .syL9'); });
  await p.evaluate((i) => import('/v51/learn/learn.js').then(() => Learn51.start('ticket', i, false)), listStep);
  await until(p, () => document.querySelector('#learn .lnSpot')?.classList.contains('out') === false);
  const surrounds = await p.evaluate(() => { const target = document.querySelector('#says9 .syL9'), spot = document.querySelector('#learn .lnSpot'); if (!target || !spot) return null; const a = target.getBoundingClientRect(), b = spot.getBoundingClientRect(), left = Math.max(0, a.left), top = Math.max(0, a.top), right = Math.min(innerWidth - 6, a.right), bottom = Math.min(innerHeight - 6, a.bottom); return { ok: b.left <= left && b.top <= top && b.right >= right && b.bottom >= bottom, a: [left, top, right, bottom], b: [b.left, b.top, b.right, b.bottom] }; });
  assert.equal(surrounds?.ok, true, '따라 하기 목록 걸음의 표시가 감상 목록 전체를 두른다 ' + JSON.stringify(surrounds));
  assert.equal(await their.locator('.syL').getAttribute('aria-pressed'), 'false');
  const heart = answer(p, 'PUT', '/heart');
  await their.locator('.syL').click();
  assert.equal((await heart).status(), 200);
  assert.equal((await publicOf(server, key)).rows[0].hearts, 1);
  await their.locator('.syR').click();
  const report = answer(p, 'POST', '/reports');
  await their.locator('.syW button').last().click();
  assert.equal((await report).status(), 201);
  await shut(v);

  // 글이 없던 사람이 앱에서 안내를 켠다. 체험 화면은 새 문서로 열린다
  const second = await fresh(t), u = await visitor(browser, second.origin, A), q = u.p, log2 = await watch(u);
  await q.goto(second.origin + '/v51/');
  await until(q, () => typeof Store === 'object' && Store.nick === 'tester_a');
  await q.evaluate(async () => {
    await import('/v51/learn/learn.js');
    setTimeout(() => Learn51.start('ticket', 0, true), 0);
  });
  await q.waitForURL((url) => url.pathname === '/v51/vip/');
  assert.equal((await walk(q)).typed, true, '앱에서 넘어와도 연습 칸에 적어 보인다');
  await settle(q);
  const clean = await kept(q);
  assert.deepEqual([clean.memos, clean.account, clean.tickets, (await publicOf(second, key)).mine], [{}, {}, [key], null], '글은 어디에도 없고 티켓은 지금처럼 남는다');
  untouched(log2, {});
  // 바로 이어서 내 글을 쓰면 기기와 계정에 남는다
  const mine = await openBook(q, second.origin, key);
  await mine.locator('.syMe textarea').fill('안내 뒤에 쓴 내 말');
  await until(q, (k) => JSON.parse(localStorage.getItem('vip1633.memos') || '{}')['say|' + k] === '안내 뒤에 쓴 내 말', key);
  assert.equal((await kept(q)).account[key].text, '안내 뒤에 쓴 내 말');
  // 고쳐 쓰고 저장이 돌기 전에 같은 화면에서 안내를 켠다: 쓰던 글은 내 자리에 남고 연습은 다른 공연에서 한다
  await q.evaluate(() => import('/v51/learn/learn.js').then(() => 1));
  await mine.locator('.syMe textarea').fill('안내를 켜기 직전에 고친 말');
  await q.evaluate(() => Learn51.start('ticket', 0, true));
  await walk(q, -1);
  assert.deepEqual(await tryBox(q), EMPTY);
  assert.equal(await rowOf(q, key).evaluate((x) => x.classList.contains('wTry')), false, '내 글이 있는 줄은 연습 줄이 아니다');
  await quit(q);
  await settle(q);
  const last = await kept(q);
  assert.deepEqual([last.memos['say|' + key], last.account[key].text], ['안내를 켜기 직전에 고친 말', '안내를 켜기 직전에 고친 말']);
  await shut(u);
});
