// 휴대폰(390×844)의 티켓북 따라 하기: 연습 칸에만 적고, 말풍선이 잘리지 않으며, 연습 티켓은 밖으로 나가지 않는다.
//   LT_LEARN_TICKET_SHOTS 에 폴더를 주면 본 화면을 그림으로 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor } from './helpers/v51-vip.mjs';
import { A, CHOICE, NOTE, OLD, TRY, bubble, guided, holdOut, kept, learn, noteAt, openBook, pressAll, settle, shut, swapSay, tryBox, untouched, walk, watch } from './helpers/v51-learn-ticket.mjs';

const SHOTS = process.env.LT_LEARN_TICKET_SHOTS || '';
const shot = async (p, name) => {
  if (SHOTS) await p.screenshot({ path: SHOTS + '/' + name + '.png' });
};
// 말풍선이 화면 안에 다 보이고, 글이 말풍선 밖으로 넘치지 않는다
const fits = (p) => p.evaluate(() => {
  const box = document.querySelector('#learn .lnSay'), r = box.getBoundingClientRect(), words = document.createRange();
  words.selectNodeContents(box.querySelector('b'));
  const w = words.getBoundingClientRect();
  return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, whole: w.left >= r.left && w.top >= r.top && w.right <= r.right && w.bottom <= r.bottom };
});
const FITS = { inside: true, whole: true };

test('휴대폰에서도 티켓북 따라 하기는 연습 칸에만 적고, 연습이라는 말이 잘리지 않으며, 연습 티켓은 밖으로 나가지 않는다', opts(200000), async (t) => {
  const { browser, origin } = await start(t), key = await guided(browser, origin);
  const v = await visitor(browser, origin, { ...A, width: 390, height: 844 }), { p } = v, log = await watch(v), out = await holdOut(v);
  await noteAt(p, origin, key, OLD);
  const before = await kept(p);
  await learn(p, origin, log);
  await walk(p, 0);
  await p.waitForTimeout(700);
  assert.equal(await bubble(p), NOTE);
  assert.deepEqual(await fits(p), FITS, '글 적기 말풍선');
  await shot(p, 'note');
  assert.equal((await walk(p, 2)).typed, true);
  const box = await tryBox(p);
  assert.deepEqual([box.count, box.text, box.feel !== ''], [1, TRY, true], '연습 칸에 적었다');
  await p.waitForTimeout(700);
  assert.equal(await bubble(p), CHOICE);
  assert.deepEqual(await fits(p), FITS, '공개 선택 말풍선');
  await shot(p, 'choice');
  await walk(p, 10);
  await swapSay(p);
  const pic = await p.locator('.tkSh img').boundingBox();
  assert.ok(pic.x >= 0 && pic.y >= 0 && pic.x + pic.width <= 390 && pic.y + pic.height <= 844 && pic.width > 200, '티켓 그림이 화면 안에 보인다 ' + JSON.stringify(pic));
  const told = await pressAll(p);
  await settle(p);
  assert.deepEqual(out, [], '연습 티켓은 공유 · 저장 · 복사를 부르지 않는다');
  assert.deepEqual(told.filter((x) => !x.includes('연습')), []);
  await shot(p, 'ticket');
  await walk(p);
  await settle(p);
  const after = await kept(p);
  assert.ok(after.tickets.includes(key), '안내가 내 글이 있는 공연을 골랐다');
  assert.deepEqual([after.memos, after.account], [before.memos, before.account], '내 글 · 느낌 · 때가 그대로다');
  untouched(log, before.account);
  assert.equal(await (await openBook(p, origin, key)).locator('.syMe textarea').inputValue(), OLD);
  await shot(p, 'after');
  await shut(v);
});
