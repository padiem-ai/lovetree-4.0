// 다가가기의 [따라 하기](#3376): 다섯 번을 오가도 그만둔 초 · 같은 공연 · 같은 자리다.
import assert from 'node:assert/strict';
import { at } from './helpers/v51-vip.mjs';
import { both, SYNC, UP, UPS, follow, leave, open, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

for (const blind of [true, false]) both('#3376 다섯 번 오가도 그만둔 초 그대로다: ' + (blind ? '이름을 가린 공연' : '보통 공연'), async (browser, origin, size) => {
  assert.equal(SYNC.xzHpZNzoxl0.차이 % 1 !== 0, true, '노래와 어긋난 초에 소수가 있는 영상으로 본다');
  const { p, errors } = await open(browser, origin, size);
  await sitAt(p, UP, UPS, blind); const was = await where(p);
  for (const s of [90, 61.7]) { await at(p, s); for (let n = 1; n <= (s === 90 ? 5 : 1); n += 1) { await follow(p); assert.equal(new URL(p.url()).searchParams.get('t'), String(Math.floor(s))); await opened(p); if (n % 2) await leave(p); else await p.goBack(); await seated(p); assert.deepEqual([await where(p), await sec(p)], [was, s], n + '번째'); } }
  assert.deepEqual(errors, []);
});
