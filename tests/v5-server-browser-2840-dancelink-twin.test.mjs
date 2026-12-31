// 다가가기의 [따라 하기](#3376): 같은 영상이 여러 공연에 있어도 원래 공연의 그 자리로 돌아간다.
import assert from 'node:assert/strict';
import { at } from './helpers/v51-vip.mjs';
import { both, DATA, follow, keyOf, leave, members, open, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

const TWO = 'XVGi-iDfFNY', BOTH = DATA.map((m, i) => [m, i]).filter(([m]) => !m.종류 && members(m).some((s) => s.id === TWO));
both('#3376 같은 영상이 여러 공연에 있어도 새 탭에서 원래 공연의 그 자리로 돌아간다', async (browser, origin, size) => {
  assert.equal(BOTH.length >= 2, true);
  for (const [m, i] of BOTH.slice(0, 2)) {
    const { ctx, p, errors } = await open(browser, origin, size), seat = 'f' + members(m).findIndex((s) => s.id === TWO); await sitAt(p, i, seat); await at(p, 61); const was = await where(p); assert.equal(was.show, keyOf(m)); await follow(p); const url = p.url(); await p.close();
    const q = await ctx.newPage(); q.on('pageerror', (e) => errors.push(String(e))); await q.goto(url); await opened(q); await leave(q); await seated(q); assert.deepEqual([await where(q), await sec(q)], [was, 61]); await q.reload(); await seated(q); assert.deepEqual(await where(q), was); assert.deepEqual(errors, []); await ctx.close();
  }
});
