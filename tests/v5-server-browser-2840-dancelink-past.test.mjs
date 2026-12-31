// 다가가기의 [따라 하기](#3376): 뒤로 여러 번 가도, 이름이 같은 공연이 있어도 연 그 공연의 그 자리다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { at, list, opts, start, visitor } from './helpers/v51-vip.mjs';
import { DATA, follow, keyOf, leave, members, opened, seated, sitAt, where } from './helpers/v51-dancelink.mjs';

const TWO = 'XVGi-iDfFNY', BOTH = DATA.map((m, i) => [m, i]).filter(([m]) => !m.종류 && members(m).some((s) => s.id === TWO));
test('#3376 앞의 다른 공연에서 연 따라 하기로 뒤로 갔다 와도 연 그 자리다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin), seen = [];
  for (const [m, i] of BOTH.slice(0, 2)) { await p.goto(origin + '/v51/vip/?list=1'); await list(p); await sitAt(p, i, 'f' + members(m).findIndex((s) => s.id === TWO)); await at(p, 61); seen.push(await where(p)); await follow(p); await opened(p); }
  await p.goBack(); await seated(p); assert.deepEqual(await where(p), seen[1]);
  while (new URL(p.url()).pathname !== '/v51/dance/') { await p.goBack(); await p.waitForTimeout(800); } await opened(p); await p.goBack(); await seated(p); assert.deepEqual(await where(p), seen[0]);
  assert.deepEqual(errors, []);
});

test('#3376 이름과 날이 같은 공연이 둘이어도 연 그 공연으로 돌아온다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin);
  const same = DATA.map((m, i) => [m, i]).filter(([m], _, all) => !m.종류 && all.filter(([n]) => keyOf(n) === keyOf(m)).length > 1); assert.equal(same.length >= 2, true);
  for (const [, i] of same) { await p.goto(origin + '/v51/vip/?list=1'); await list(p); await sitAt(p, i, 'f0'); const was = await where(p); await follow(p); await opened(p); await leave(p); await seated(p); assert.deepEqual(await where(p), was); }
  assert.deepEqual(errors, []);
});
