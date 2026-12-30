// 티켓북 따라 하기를 끝까지 볼 때: 전에 쓴 글이 그대로이고, 안내는 연습하는 공연만 짚으며, 연습을 켜지 못하면 내 칸에 적지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, list } from './helpers/v51-vip.mjs';
import { A, FEEL, OLD, TRY, fresh, guided, kept, learn, isShow, noteAt, otherThan, settle, showOf, shut, sync, untouched, walk, watch, wipe } from './helpers/v51-learn-ticket.mjs';

test('티켓북 따라 하기를 끝까지 보아도 전에 쓴 글은 그대로이고, 안내는 연습하는 공연에서만 움직인다', opts(200000), async (t) => {
  const { browser, origin } = await start(t), key = await guided(browser, origin), far = otherThan(key);
  // 안내가 고르는 공연과 다른 공연에 글이 있다. 다른 공연의 글은 연습 글과 똑같은 말이다
  const v = await visitor(browser, origin, A), { p } = v, log = await watch(v);
  await noteAt(p, origin, far, TRY);
  await noteAt(p, origin, key, OLD);
  const before = await kept(p);
  assert.deepEqual([before.memos['say|' + far], before.memos['say|' + key], before.memos['feel|' + key]], [TRY, OLD, FEEL], '준비');
  await learn(p, origin, log);
  assert.equal((await walk(p)).typed, true, '안내가 글을 적어 보였다');
  await settle(p);
  const after = await kept(p);
  assert.ok(after.tickets.includes(key), '안내가 내 글이 있는 공연을 골랐다');
  assert.deepEqual(after.memos, before.memos, '내 글 보존: 이 기기의 글 · 느낌 · 때');
  assert.deepEqual(after.account, before.account, '내 글 보존: 계정의 글 · 느낌 · 때');
  untouched(log, before.account);
  await shut(v);

  // 다른 공연의 티켓이 티켓북 맨 위에 있고, 안내가 고르는 공연에는 연습 글과 똑같은 내 글이 있다
  const second = await fresh(t), u = await visitor(browser, second.origin, A), q = u.p, log2 = await watch(u);
  await noteAt(q, second.origin, far, OLD);
  await noteAt(q, second.origin, key, TRY);
  await q.evaluate((k) => {
    VTicket.note(k);
    const o = JSON.parse(localStorage.getItem('vip1633.stubs'));
    o[k].last += 3600000;
    localStorage.setItem('vip1633.stubs', JSON.stringify(o));
  }, far);
  const had = await kept(q);
  await learn(q, second.origin, log2);
  const { typed, seen } = await walk(q);
  assert.equal(typed, true);
  await settle(q);
  const left = await kept(q);
  assert.deepEqual(left.tickets.sort(), [far, key].sort(), '준비: 티켓북에 두 공연이 있다');
  assert.deepEqual([left.memos, left.account], [had.memos, had.account], '글 · 느낌 · 때가 그대로다');
  untouched(log2, had.account);
  const rows = seen.filter(([name]) => name.includes('.tkWal'));
  assert.deepEqual(['.wStub', 'textarea', '.syFs', '.syOpen', '.syFew', '.sayB', '.wSave'].filter((x) => !rows.some(([name]) => name.includes(x))), [], '티켓북의 걸음을 모두 보았다');
  assert.deepEqual(rows.filter(([, where]) => !isShow(key, where)), [], '티켓북에서는 연습하는 공연의 줄만 짚는다');
  const inside = seen.filter(([name]) => !name.includes('.tkWal'));
  assert.ok(inside.some(([name]) => name.includes('#says9')) && inside.some(([name]) => name.includes('.tkSh')), '모두의 속마음 창과 티켓 그림을 열었다');
  assert.deepEqual(inside.filter(([, where]) => !where.includes(showOf(key).이름)), [], '모두의 속마음 창과 티켓 그림도 같은 공연이다');
  await shut(u);

  // 연습을 켜지 못했다: 내 칸에 대신 적지 않고 그 걸음을 건너뛴다
  const third = await fresh(t), w = await visitor(browser, third.origin, A), r = w.p, log3 = await watch(w);
  await noteAt(r, third.origin, key, OLD);
  const was = await kept(r);
  await r.goto(third.origin + '/v51/vip/?list=1');
  await list(r);
  await sync(r);
  wipe(log3);
  await r.evaluate(async () => {
    await import('/v51/learn/learn.js');
    VTicket.rehearse = undefined;
    Learn51.start('ticket', 0, true);
  });
  const none = await walk(r);
  assert.deepEqual([none.typed, none.seen], [false, []], '어느 공연의 칸도 짚거나 적지 않는다');
  await settle(r);
  const now = await kept(r);
  assert.deepEqual([now.memos, now.account], [was.memos, was.account]);
  untouched(log3, was.account);
  await shut(w);
});
