// 속마음의 모양 지키기(#3376): 기기 저장 공간이 찬 경우, 0.35초 안에 떠난 경우, 칸만 바꾸기를 모르는 옛 서버.
// 고른 것은 고르자마자 적어 두고 떠나는 길에 보낸다. 적어 둘 자리가 없어도 서버로 가고, 정말 저장하지 못하면 알린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HEART, NEWS, SKY, id, keepWorld, opts, rest } from './helpers/v51-lookkeep.mjs';

for (const width of [1366, 390]) test('#3376 ' + width + ': 저장 공간이 차도, 0.35초 안에 떠나도 고른 것이 남고, 옛 서버에도 전처럼 저장한다', opts(150000), async (t) => {
  const { a, b, gate, looks, stored, show, open, kind, shape, pick, fresh, both, full } = await keepWorld(t, width);
  const until = async (key, ok, why) => { let now; for (let i = 0; i < 80; i += 1) { now = await looks(key); if (ok(now)) return; await rest(100); } assert.fail(width + ' ' + why + ': ' + JSON.stringify(now)); };
  // 1. 저장 공간이 찼다: 잇달아 고른 것이 모두 서버로 가고, 고르고 곧바로 떠나도 간다
  let key = await fresh(); await full(a); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, '저장 공간이 차도 서버로'); await show(a, 1); await pick(a, HEART); await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, '같은 트리에서 또 고른 것도');
  await show(a, 2); await shape(a, 'tv'); await kind(a, 'news'); await a.p.goto('about:blank'); await stored(key, { [id(0)]: SKY, [id(1)]: HEART, [id(2)]: NEWS }, '저장 공간이 찬 채 곧바로 떠나도');
  // 저장하지 못하면 알리고, 화면이 열려 있는 동안 다시 보낸다
  key = await fresh(); await gate(a, true); await full(a); await shape(a, 'letter'); await rest(1200); a.refuse = 503; await kind(a, 'sky');
  await a.p.locator('#toast', { hasText: '다시 시도해 주세요' }).waitFor({ timeout: 5000 }); assert.deepEqual((await looks(key)).mv[id(0)], ['letter', ''], width + ' 거절된 것은 아직 서버에 없다'); a.refuse = 0;
  await stored(key, { [id(0)]: SKY }, '거절이 풀리면 다시 보낸다', 12000); await gate(a, false);
  // 2. 0.35초 안에 떠난다: 느낌 이름을 바꾸고 곧바로 새로 고친다. 보는 차례를 바꾸고 곧바로 다른 곳으로 간다
  key = await fresh(); await a.p.evaluate(() => TreePage.look({ feelNames: { star: '반짝' } })); await a.p.reload(); await until(key, (l) => JSON.stringify(l.feelNames) === '{"star":"반짝"}', '느낌 이름을 바꾸고 곧 새로 고침');
  await open(a, key, 0); await a.p.evaluate(() => TreePage.look({ seeOrder: 'day' })); await a.p.goto('about:blank'); await until(key, (l) => l.seeOrder === 'day' && JSON.stringify(l.feelNames) === '{"star":"반짝"}', '보는 차례를 바꾸고 곧 떠남');
  // 끊긴 채 고르고 곧 떠나면 이 기기에 남았다가 다시 열 때 간다
  await open(a, key, 0); await a.ctx.setOffline(true); await a.p.evaluate(() => TreePage.look({ feelNames: { star: '별' } })); await a.p.goto('about:blank').catch(() => {}); await rest(500);
  assert.deepEqual((await looks(key)).feelNames, { star: '반짝' }); await a.ctx.setOffline(false); await open(a, key, 0); await until(key, (l) => JSON.stringify(l.feelNames) === '{"star":"별"}' && l.seeOrder === 'day', '끊긴 채 떠난 것은 다시 열 때');
  // 3. 칸만 바꾸기를 모르는 옛 서버: 거절하면 전처럼 서버 값을 읽어 그 위에 얹어 보낸다. 고른 것을 잃지 않는다
  key = await fresh(); await gate(a, true); await gate(b, true); a.old = b.old = true; await pick(a, SKY); await stored(key, { [id(0)]: SKY }, '옛 서버에 A'); await pick(b, HEART); await both(key, '옛 서버');
  assert.equal(a.oldHits >= 1 && b.oldHits >= 1, true, width + ' 옛 서버가 거절한 적이 있다'); await gate(a, false); await gate(b, false);
  assert.deepEqual([...a.errors, ...b.errors], []);
});
