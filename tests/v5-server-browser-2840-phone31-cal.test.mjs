// 휴대폰 트리 화면의 달력을 디자인 11판과 맞춘다(#3376, 11판 limone/views/calendar.js 의 휴대폰 갈래).
//   뜯는 종이 아래에 작은 달이 있고, [뜯기] · [붙이기] 는 종이 위에 있다. 자리가 모자라면 하나씩 보고 단추로 바꾼다.
//   속마음이 없는 남의 순간은 줄 자리에서 첫 댓글을 권하고, 남의 속마음은 주인이 공개한 것만 나온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pocketSave, pocketOpen, until, opts, start, phone, one, near } from './helpers/v51-pocket.mjs';
import { MOMENTS31, guestPhone, reopen, memoOpen, view11 } from './helpers/v51-phone31.mjs';

// 종이와 달을 판(#seeTree) 기준으로 잰다
const cal = (p) => p.evaluate(() => {
  const e = document.getElementById('treeShape').lime.el, o = document.getElementById('seeTree').getBoundingClientRect(), q = (s) => e.querySelector(s);
  const r = (n) => { if (!n || !n.getClientRects().length) return null; const b = n.getBoundingClientRect(); return [b.left - o.left, b.top - o.top, b.width, b.height].map(Math.round); }, hit = (n) => { if (!n) return null; const a = getComputedStyle(n, '::after'), b = n.getBoundingClientRect(), d = parseFloat(a.top) || 0; return a.content === 'none' ? b.height : b.height - d * 2; };
  const card = document.getElementById('pkCard');
  return { at: TreePage.at, cls: ['sized', 'nopaper', 'tall', 'padonly', 'monthonly', 'ph11'].filter((k) => e.classList.contains(k)).join(' '), pad: r(q('.pad')), month: r(q('.calMonth')), head: q('.leafday.top>b')?.textContent, lines: q('.leafday.top p.lines')?.textContent ?? null, none: q('.leafday.top .calNone')?.textContent ?? null,
    tear: q('.tear') ? { text: q('.tear').textContent, name: q('.tear').ariaLabel, inPad: q('.tear').parentNode === q('.pad'), box: r(q('.tear')), hit: hit(q('.tear')) } : null, untear: q('.untear') ? { text: q('.untear').textContent, inPad: q('.untear').parentNode === q('.pad'), hit: hit(q('.untear')) } : null,
    pile: q('.torn-pile b')?.textContent, dday: q('.dday')?.textContent || '', dayMemo: !!r(q('.dayMemo')), swap: r(q('.calSwap')) ? q('.calSwap').textContent : null, grid: r(q('.cmGrid')), img: r(q('.leafday.top .node img')), card: card && !card.hidden ? r(card) : null, text: e.textContent };
});

test('#3376 휴대폰 달력: 뜯는 종이 아래에 작은 달이 있고, [뜯기]는 종이 위에 있으며, 자리가 모자라면 하나씩 본다', opts(110000), async (t) => {
  const { server, browser } = await start(t), dev = await phone(browser, server), { p } = dev;
  await dev.go('/v51/'); const key = await pocketSave(p, MOMENTS31('cal'), 'calendar'); await pocketOpen(dev, key); await view11(p);
  let c = await cal(p);
  assert.equal(c.cls, 'sized nopaper tall ph11', '휴대폰 배치');
  near(c.pad.slice(2, 3), [344], 1, '종이의 폭'); near(c.month.slice(2, 3), [367], 1, '달의 폭'); assert.ok(c.month[1] > c.pad[1] + c.pad[3], '달은 종이 아래에 있다 ' + JSON.stringify([c.pad, c.month]));
  assert.deepEqual([c.head, c.lines, c.dayMemo, c.swap], ['사랑에 빠진 지 1일째', '여기서 처음 빠졌다', false, null], '첫 장');
  assert.ok(c.dday.includes('사랑에 빠진 지'), '달 위의 날 수 ' + c.dday);
  assert.deepEqual([c.tear.text, c.tear.name, c.tear.inPad], ['뜯기', '한 장 뜯기 ↗', true], '[뜯기]는 짧은 이름으로 종이 위에'); assert.ok(c.tear.hit >= 44, '[뜯기]의 누르는 자리 ' + c.tear.hit);
  // 뜯으면 다음 순간으로 가고 [붙이기]가 생긴다
  await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.tear').click());
  await until(p, () => TreePage.at === 1 && !!document.getElementById('treeShape').lime.el.querySelector('.untear')); await p.waitForTimeout(600);
  c = await cal(p); assert.deepEqual([c.head, c.pile, c.untear.text, c.untear.inPad], ['사랑에 빠진 지 2일째', '1', '붙이기', true], '뜯은 뒤'); assert.ok(c.untear.hit >= 44, '[붙이기]의 누르는 자리');
  // 사진을 누르면 그 자리에서 나온다. 재생기는 사진 테두리 안에 앉고(200 × 200 이상) 위에 아무것도 없다
  await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.leafday.top .node').click());
  await until(p, () => { const f = document.querySelector('#pkCard iframe'); return TreePage.playing && !!f && f.checkVisibility({ visibilityProperty: true }) && f.getBoundingClientRect().width >= 200; }); await p.waitForTimeout(500);
  await one(p, '달력의 사진 자리'); c = await cal(p); near(c.card, c.img, 1, '재생기는 사진 테두리 안');
  // 낮은 화면: 종이와 달이 함께 안 들어가면 하나씩 보고 단추로 바꾼다
  await p.setViewportSize({ width: 390, height: 640 }); await until(p, () => document.getElementById('treeShape').lime.el.classList.contains('padonly'));
  c = await cal(p); assert.deepEqual([c.swap, !!c.pad, !!c.grid], ['날짜 달력', true, false], '종이만');
  await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.calSwap').click()); await until(p, () => document.getElementById('treeShape').lime.el.classList.contains('monthonly'));
  c = await cal(p); assert.deepEqual([c.swap, !!c.pad, !!c.grid], ['뜯는 달력', false, true], '달만');
  assert.deepEqual(dev.errors, []);
});

test('#3376 휴대폰 달력: 속마음이 없는 남의 순간은 첫 댓글을 권하고, 남의 속마음은 주인이 공개한 것만 나온다', opts(110000), async (t) => {
  const { server, browser } = await start(t), a = await phone(browser, server);
  await a.go('/v51/'); const key = await pocketSave(a.p, MOMENTS31('calopen'), 'calendar', '남에게 보이는 달력');
  const { shareId } = await server.publish({ subjectId: 'subject-a', treeId: key });
  const b = await guestPhone(browser, server, shareId); await view11(b.p);
  let c = await cal(b.p);
  assert.equal(await b.p.evaluate(() => TreePage.tree.mine), false, '남의 트리');
  assert.deepEqual([c.lines, c.none], [null, '첫 댓글을 남겨 봐'], '비공개: 줄 자리에 속마음이 없다');
  assert.equal(c.text.includes('여기서 처음 빠졌다'), false, '비공개 속마음은 달력 어디에도 없다');
  assert.equal(await memoOpen(a.p, key, true), true, '속마음 공개가 서버에 남았다');
  await reopen(b, shareId); await view11(b.p); c = await cal(b.p);
  assert.deepEqual([c.lines, c.none], ['여기서 처음 빠졌다', null], '공개한 속마음');
  assert.equal(await b.p.evaluate(() => !!document.getElementById('treeShape').lime.el.querySelector('.leafday.top .lines.can')), false, '남의 속마음은 고치지 못한다');
  assert.equal(await memoOpen(a.p, key, false), false, '속마음 공개를 껐다');
  await reopen(b, shareId); await view11(b.p); c = await cal(b.p);
  assert.equal(c.lines, null); assert.equal(c.text.includes('여기서 처음 빠졌다'), false, '닫은 뒤에는 다시 없다');
  assert.deepEqual([...a.errors, ...b.errors], []);
});
