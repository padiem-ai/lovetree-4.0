// 속마음의 모양 지키기(#3376): 두 기기가 서로 다른 순간의 모양을 바꾸면 누가 언제 보내든 둘 다 남고, 다시 열면 그대로 보인다.
// 꾸미기(looks)를 통째로 보내면 옛 값을 든 기기가 다른 기기의 모양을 지운다. 고른 칸만 보내므로 그 차례들에서도 둘 다 남는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEART, SKY, id, keepWorld, opts, rest } from './helpers/v51-lookkeep.mjs';

for (const width of [1366, 390]) test('#3376 ' + width + ': 다른 기기가 고른 순간의 모양을 옛 값으로 덮지 않는다', opts(), async (t) => {
  const { a, b, looks, stored, open, kind, shape, pick, seen, fresh, both } = await keepWorld(t, width);
  // 1. 거의 같은 때: 두 기기가 모두 서로의 것이 없는 서버 값을 읽고 나서 보낸다
  let key = await fresh(); await shape(a, 'letter'); await shape(b, 'tv'); a.lag = b.lag = 300; await Promise.all([kind(a, 'sky'), kind(b, 'heart')]); await both(key, '거의 같은 때');
  // 2. A 가 고른 것을 모르는 B 가 고르고 곧바로 떠난다. B 의 것도 떠나는 길에 서버에 닿는다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await pick(b, HEART); await b.p.goto('about:blank'); await both(key, 'B 가 고르고 곧 떠남');
  // 3. B 가 서버를 읽지 못한다. 고른 칸만 보내므로 읽지 못해도 A 의 것을 덮지 않고, B 의 것도 다시 열지 않고 서버에 간다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); b.cut = true; await pick(b, HEART); await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, 'B 가 서버를 못 읽어도 둘 다');
  b.cut = false; await both(key, 'B 가 서버를 못 읽음');
  // 4. B 가 모양이 아닌 다른 꾸미기를 바꾼다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await b.p.evaluate(() => TreePage.look({ feelNames: { star: '반짝' } })); for (let i = 0; i < 60 && !(await looks(key)).feelNames; i += 1) await rest(100);
  assert.deepEqual([(await looks(key)).feelNames, (await looks(key)).mv], [{ star: '반짝' }, { [id(0)]: SKY }], width + ' 다른 꾸미기를 바꿔도 모양이 남는다');
  await open(a, key, 0); await seen(a, SKY, '다른 꾸미기를 바꾼 뒤');
  assert.deepEqual([...a.errors, ...b.errors], []);
});
