// 다가가기의 [따라 하기](#3376): 공연 · 자리 · 영상이 서로 맞지 않는 주소는 목록이다.
import assert from 'node:assert/strict';
import { list } from './helpers/v51-vip.mjs';
import { both, DATA, keyOf, leave, members, open, opened } from './helpers/v51-dancelink.mjs';

const TWO = 'XVGi-iDfFNY', BOTH = DATA.map((m, i) => [m, i]).filter(([m]) => !m.종류 && members(m).some((s) => s.id === TWO));
both('#3376 공연 · 자리 · 영상이 서로 맞지 않는 주소는 목록으로 간다', async (browser, origin, size) => {
  const { ctx, p } = await open(browser, origin, size); await p.close();
  const other = keyOf(DATA.find((m) => !m.종류 && !m.자리들.some((s) => s.id === TWO))), set = (k, v) => { const u = new URL('/v51/dance/?from=vip&v=' + TWO + '&t=61&stage=' + encodeURIComponent(keyOf(BOTH[0][0])) + '&seat=f' + members(BOTH[0][0]).findIndex((s) => s.id === TWO), origin); if (v === null) u.searchParams.delete(k); else u.searchParams.set(k, v); return u; };
  const q = await ctx.newPage(), cards = async (why) => { await list(q); await q.waitForTimeout(400); assert.equal(await q.evaluate(() => vip.s.state), 'tickets', why); };
  // 배우기를 거쳐 돌아가는 길
  for (const u of [set('stage', other), set('stage', null)]) { await q.goto(u.href); await opened(q); await leave(q); await cards(u.search); }
  // 다가가기 주소를 바로 바꾼 것
  for (const u of [set('stage', other), set('stage', '없는 공연'), set('seat', 'f0'), set('seat', 'f99'), set('seat', '<b>'), set('seat', null)]) { await q.goto(origin + '/v51/vip/?v=' + TWO + '&t=61&stage=' + encodeURIComponent(u.searchParams.get('stage')) + '&seat=' + encodeURIComponent(u.searchParams.get('seat') || '')); await cards(u.search); }
  // 공연이나 자리 가운데 하나만 남은 것
  for (const one of ['seat', 'stage']) { const u = set('stage' === one ? 'seat' : 'stage', null); await q.goto(origin + '/v51/vip/?v=' + TWO + '&t=61&' + one + '=' + encodeURIComponent(u.searchParams.get(one))); await cards(one + '만 남음'); }
});
