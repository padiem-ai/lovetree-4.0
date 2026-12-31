// 휴대폰 트리 화면의 회전 카드를 디자인 11판과 맞춘다(#3376, 11판 limone/views/index.js 의 휴대폰 갈래).
//   카드의 발치가 느낌 · 속마음 · 댓글 띠이고, 카드는 위아래로 굴린다. 넘기는 단추와 가는 줄은 없다.
//   남의 트리에서는 주인이 공개한 속마음만 띠에 나온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pocketSave, pocketOpen, until, opts, start, phone, one, near } from './helpers/v51-pocket.mjs';
import { finger, MOMENTS31, guestPhone, reopen, memoOpen } from './helpers/v51-phone31.mjs';

// 정면 카드와 띠를 판(#seeTree) 기준으로 잰다
const card = (p) => p.evaluate(() => {
  const e = document.getElementById('treeShape').lime.el, o = document.getElementById('seeTree').getBoundingClientRect(), f = e.querySelector('.page.front');
  const r = (n) => { if (!n) return null; const q = n.getBoundingClientRect(); return [q.left - o.left, q.top - o.top, q.width, q.height].map(Math.round); }, seen = (n) => !!n && getComputedStyle(n).display !== 'none';
  return { at: TreePage.at, front: r(f), band: r(f?.querySelector('.ixBand')), up: !!f?.querySelector('.ixBand.up'), memo: f?.querySelector('.ixMemo span')?.textContent ?? null, memoBox: r(f?.querySelector('.ixMemo')), none: !!f?.querySelector('.ixMemo.none'), feel: f?.querySelector('.ixFeel')?.textContent ?? null,
    feed: !!f?.querySelector('[data-feed]'), say: f?.querySelector('.ixSay')?.textContent ?? null, sayBox: r(f?.querySelector('.ixSay')), words: !!f?.querySelector('.words'), turns: seen(e.querySelector('.turns')), line: seen(e.querySelector('.line')), slip: [...e.querySelectorAll('.page>.slip')].some(seen),
    tilt: [...e.querySelectorAll('.page:not(.front)')].filter((x) => /rotateX/.test(x.style.transform)).length, text: e.textContent, mode: ['pkInn', 'pocket'].filter((k) => document.getElementById('treePage').classList.contains(k)).join() };
});
const filmOn = (p) => until(p, () => { const f = document.querySelector('#pkCard iframe'); return TreePage.playing && !!f && f.checkVisibility({ visibilityProperty: true }) && f.getBoundingClientRect().width >= 200; });
const top = (p) => p.evaluate(() => { const o = document.getElementById('seeTree').getBoundingClientRect(); return [o.left, o.top]; });

test('#3376 휴대폰 회전 카드: 발치가 느낌 · 속마음 · 댓글 띠이고 위아래로 굴리며, 낮은 단추도 44px 로 눌린다', opts(110000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev, swipe = await finger(dev);
  await dev.go('/v51/'); const key = await pocketSave(p, MOMENTS31('card'), 'index'); await pocketOpen(dev, key);
  await p.evaluate(() => TalkWay.set('chat')); await until(p, () => !!document.getElementById('treeShape').lime.el.querySelector('.page.front .ixBand [data-feed]'));
  // 내 트리, 속마음 있음, 댓글 켬: 띠 200 = 속마음 + 댓글 자리. 영상 칸은 폭을 채운다(370 × 208)
  let c = await card(p);
  near(c.front.slice(2), [370, 408], 1, '카드 크기'); near(c.band.slice(2), [370, 200], 1, '띠 크기'); assert.equal(c.band[1] - c.front[1], 208, '영상 칸의 높이');
  assert.deepEqual([c.memo, c.none, c.feel, c.feed, c.say, c.words], ['여기서 처음 빠졌다', false, '설렘', true, null, false], '띠에 느낌 · 속마음 · 댓글 자리');
  assert.deepEqual([c.turns, c.line, c.slip], [false, false, false], '넘기는 단추 · 가는 줄 · 쪽지는 없다');
  assert.ok(c.tilt > 0, '뒤의 카드는 위아래로 누워 있다');
  // 댓글을 끄면 띠가 132 로 줄고, 켜면 돌아온다
  await p.evaluate(() => TalkWay.set('off')); await until(p, () => !document.getElementById('treeShape').lime.el.querySelector('.page.front [data-feed]'));
  c = await card(p); near(c.band.slice(2), [370, 132], 1, '댓글을 끈 띠'); assert.equal(c.feed, false);
  await p.evaluate(() => TalkWay.set('chat')); await until(p, () => !!document.getElementById('treeShape').lime.el.querySelector('.page.front [data-feed]')); c = await card(p); near(c.band.slice(2), [370, 200], 1, '다시 켠 띠');
  // 보는 중에 위로 밀면 다음 카드가 굴러 오고 이어서 나온다. 재생기는 200 × 200 이상이고 위에 아무것도 없다
  if (!await p.evaluate(() => TreePage.playing)) await p.locator('#pkBar [data-k=go]').click();
  await filmOn(p); await one(p, '첫 카드');
  // 띠 아래로 보이는 다음 카드를 잡고 민다(영상 위는 재생기가, 댓글 자리는 댓글이 받는다)
  await p.evaluate(() => { const c = document.getElementById('treeShape').lime.el.querySelector('.canvas'); window.__ev = []; for (const k of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) c.addEventListener(k, (e) => window.__ev.push(k.slice(7) + ':' + e.pointerType + ':' + Math.round(e.clientY) + ':' + (e.target.className || e.target.tagName)), true); });
  const [x0, y0] = await top(p), low = y0 + c.front[1] + c.front[3] + 40; await swipe({ x: x0 + 195, y: low }, { x: x0 + 195, y: low - 190 });
  await until(p, () => TreePage.at === 1).catch(async () => assert.fail('굴러 넘어가지 않았다 ' + JSON.stringify(await p.evaluate(() => ({ ev: window.__ev, at: TreePage.at, playing: TreePage.playing }))))); await p.waitForTimeout(950);
  c = await card(p); assert.deepEqual([c.memo, c.none, c.say], ['왜 멈췄어? 한 줄 남겨 봐', true, null], '속마음이 없는 내 순간은 쓰라고 권한다');
  await filmOn(p).catch(() => assert.fail('굴려 넘긴 순간이 이어서 나오지 않는다')); await one(p, '굴린 뒤');
  // 세로 영상: 띠가 낮아 단추가 44px 보다 낮게 보인다. 그 위아래 모자란 만큼도 눌린다
  await p.evaluate(() => TreePage.show(TreePage.tree.moments[2].momentKey)); await until(p, () => TreePage.at === 2 && !!document.getElementById('treeShape').lime.el.querySelector('.page.front .ixBand.up')); await p.waitForTimeout(950);
  c = await card(p); assert.ok(c.up && c.memoBox[3] < 44, '세로 영상의 속마음 단추는 낮다 ' + JSON.stringify(c.memoBox));
  await p.mouse.click(x0 + c.memoBox[0] + c.memoBox[2] / 2, y0 + c.memoBox[1] - 3);
  await until(p, () => document.getElementById('treePage').classList.contains('pocket'));
  await p.goBack(); await until(p, () => document.getElementById('treePage').classList.contains('pkInn'));
  assert.equal(await p.evaluate(() => TreePage.at), 2, '돌아오면 보던 카드다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 휴대폰 회전 카드: 남의 트리에서는 주인이 공개한 속마음만 띠에 나온다', opts(110000), async (t) => {
  const { server, browser } = await start(t), a = await phone(browser, server);
  await a.go('/v51/'); const key = await pocketSave(a.p, MOMENTS31('cardopen'), 'index', '남에게 보이는 카드');
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  // 공개 전: 서버가 속마음을 주지 않는다. 띠에도, 카드 어디에도 글이 없다
  const b = await guestPhone(browser, server, shareId); await b.p.evaluate(() => TalkWay.set('chat')); await b.p.waitForTimeout(400);
  let c = await card(b.p);
  assert.equal(await b.p.evaluate(() => TreePage.tree.mine), false, '남의 트리');
  assert.deepEqual([c.memo, c.memoBox, c.say], [null, null, '첫 댓글을 남겨 봐'], '속마음 자리가 없다');
  assert.equal(c.text.includes('여기서 처음 빠졌다'), false, '비공개 속마음은 카드 어디에도 없다');
  near(c.band.slice(2), [370, 66], 1, '속마음도 댓글도 없는 띠');
  // 주인이 공개하면 그 글만 보인다. 속마음이 없는 순간에는 쓰라는 말이 없다
  assert.equal(await memoOpen(a.p, key, true), true, '속마음 공개가 서버에 남았다');
  await reopen(b, shareId); await b.p.waitForTimeout(400); c = await card(b.p);
  assert.deepEqual([c.memo, c.none], ['여기서 처음 빠졌다', false], '공개한 속마음');
  await b.p.evaluate(() => TreePage.show(TreePage.tree.moments[1].momentKey)); await until(b.p, () => TreePage.at === 1); await b.p.waitForTimeout(950);
  c = await card(b.p); assert.deepEqual([c.memo, c.none], [null, false], '남의 빈 순간에는 속마음 단추가 없다');
  // 다시 닫으면 사라진다
  assert.equal(await memoOpen(a.p, key, false), false, '속마음 공개를 껐다');
  await reopen(b, shareId); await b.p.waitForTimeout(400); c = await card(b.p);
  assert.equal(c.memo, null); assert.equal(c.text.includes('여기서 처음 빠졌다'), false, '닫은 뒤에는 다시 없다');
  assert.deepEqual([...a.errors, ...b.errors], []);
});
