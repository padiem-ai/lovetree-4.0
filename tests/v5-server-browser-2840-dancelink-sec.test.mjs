// 다가가기의 [따라 하기](#3376): 돌아와서 틀지 않고 다시 가도 그만둔 초를 잃지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { at, opts, start, visitor } from './helpers/v51-vip.mjs';
import { UP, UPS, follow, leave, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

test('#3376 돌아와서 틀지 않고 다시 가도 그만둔 초를 잃지 않는다', opts(100000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin, { respectCue: true });
  await ctx.addInitScript(() => { const now = YT.Player.prototype.getCurrentTime; YT.Player.prototype.getCurrentTime = function () { return this.state === 5 || this.state === -1 ? 0 : now.call(this); }; });      // 유튜브는 틀기 전에 0 을 말한다
  await sitAt(p, UP, UPS); await at(p, 90); const was = await where(p);
  for (let n = 1; n <= 3; n += 1) { await follow(p); assert.equal(new URL(p.url()).searchParams.get('t'), '90', n + '번째'); await opened(p); await leave(p); await seated(p); assert.deepEqual(await where(p), was); }
  await p.evaluate(() => vip.p.playVideo()); assert.equal(await sec(p), 90); assert.deepEqual(errors, []);
});
