// 속마음의 모양 지키기(#3376): 늦게 닿은 저장, 일부러 되돌린 값, 며칠 뒤에 다시 연 기기.
// 서로 다른 칸은 어떤 차례로 얼마나 늦게 닿아도 둘 다 남고, 같은 칸은 나중에 고른 것이 남는다. 지난번에 못 보냈거나 닿았는지 모르는 옛 값은 그사이 바뀐 칸을 덮지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NIGHT, HEART, NEWS, SKY, id, keepWorld, opts, rest } from './helpers/v51-lookkeep.mjs';

const DAYS = 3 * 86400000;
for (const width of [1366, 390]) test('#3376 ' + width + ': 늦게 닿은 저장이 먼저 닿은 칸을 없애지 않고, 옛 값이 뒤에 고른 것을 덮지 않는다', opts(150000), async (t) => {
  const { a, b, gate, looks, stored, show, open, kind, shape, pick, seen, fresh, later } = await keepWorld(t, width);
  // 1. 늦게 닿은 저장: B 가 보낸 것이 3초 늦게 서버에 닿는다. 그사이 닿은 A 의 것이 그대로다(다시 열지 않는다)
  let key = await fresh(); await gate(b, true); await shape(a, 'letter'); await shape(b, 'tv'); await rest(1200); b.late = 3000; await Promise.all([kind(a, 'sky'), kind(b, 'heart')]);
  await stored(key, { [id(0)]: SKY }, 'A 가 먼저 닿음'); await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, '늦게 닿은 뒤'); await rest(2500);
  assert.deepEqual((await looks(key)).mv, { [id(0)]: SKY, [id(1)]: HEART }, width + ' 늦게 닿은 저장이 A 의 것을 없애지 않는다'); await gate(b, false);
  // 2. 일부러 되돌린 값: A 가 하늘을 하트로 바꾸고 곧 떠난다(떠나는 길에 닿는다). B 가 하늘로 되돌린다. 며칠 뒤 A 를 다시 열어도 하늘이다
  key = await fresh(0); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await open(b, key, 0); await seen(b, SKY, 'B 가 읽음');
  await pick(a, HEART); await a.p.goto('about:blank'); await stored(key, { [id(0)]: HEART }, '떠나는 길에 닿음');
  await open(b, key, 0); await pick(b, SKY); await stored(key, { [id(0)]: SKY }, 'B 가 되돌림'); later(DAYS);
  await open(a, key, 0); await seen(a, SKY, '되돌린 뒤 A 를 다시 열면'); await rest(2500);
  assert.deepEqual((await looks(key)).mv, { [id(0)]: SKY }, width + ' 떠나며 보낸 옛 값이 되돌린 값을 덮지 않는다');
  // 3. 며칠 뒤에 다시 연 기기: A 가 끊긴 채 첫 순간과 셋째 순간을 고르고 닫는다. 그 뒤 B 가 첫 순간과 둘째 순간을 고른다
  key = await fresh(0); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await open(b, key, 0);
  await a.ctx.setOffline(true); await pick(a, HEART); await show(a, 2); await pick(a, NEWS); await rest(600); await a.p.goto('about:blank').catch(() => {});
  assert.deepEqual((await looks(key)).mv, { [id(0)]: SKY }, width + ' 끊긴 기기의 것은 아직 서버에 없다');
  await pick(b, NIGHT); await show(b, 1); await pick(b, HEART); await stored(key, { [id(0)]: NIGHT, [id(1)]: HEART }, 'B 가 뒤에 고름'); later(DAYS);
  await a.ctx.setOffline(false); await open(a, key, 0);
  await stored(key, { [id(0)]: NIGHT, [id(1)]: HEART, [id(2)]: NEWS }, '며칠 뒤 A 를 열면: 같은 칸은 뒤에 고른 B 의 것, 다른 칸은 둘 다'); await seen(a, NIGHT, 'A 의 화면도 뒤에 고른 것'); await rest(2500);
  assert.deepEqual((await looks(key)).mv, { [id(0)]: NIGHT, [id(1)]: HEART, [id(2)]: NEWS }, width + ' 며칠 뒤에도 그대로다');
  assert.deepEqual([...a.errors, ...b.errors], []);
});
