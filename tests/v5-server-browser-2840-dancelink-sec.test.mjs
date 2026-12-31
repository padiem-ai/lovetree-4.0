// 다가가기의 [따라 하기](#3376): 틀지 않고 다시 가도 초를 잃지 않고, 주소에 실린 초는 영상 길이를 넘지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { at, opts, start, until, visitor } from './helpers/v51-vip.mjs';
import { both, DATA, UP, UPS, follow, leave, members, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

test('#3376 돌아와서 틀지 않고 다시 가도 그만둔 초를 잃지 않는다', opts(100000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin, { respectCue: true });
  await ctx.addInitScript(() => { const now = YT.Player.prototype.getCurrentTime; YT.Player.prototype.getCurrentTime = function () { return this.state === 5 || this.state === -1 ? 0 : now.call(this); }; });      // 유튜브는 틀기 전에 0 을 말한다
  await sitAt(p, UP, UPS); await at(p, 90); const was = await where(p);
  for (let n = 1; n <= 3; n += 1) { await follow(p); assert.equal(new URL(p.url()).searchParams.get('t'), '90', n + '번째'); await opened(p); await leave(p); await seated(p); assert.deepEqual(await where(p), was); }
  await p.evaluate(() => vip.p.playVideo()); assert.equal(await sec(p), 90); assert.deepEqual(errors, []);
});

both('#3376 주소의 초를 영상보다 길게 바꾸면 처음부터 열고, 돌아오면 보던 자리와 초다', async (browser, origin, size) => {
  const { p, errors } = await visitor(browser, origin, { width: size[0], height: size[1] }), long = members(DATA[UP])[+UPS.slice(1)].길이초;
  await sitAt(p, UP, UPS); await at(p, 61); const was = await where(p); await follow(p); await opened(p); const url = new URL(p.url()), first = () => p.evaluate(() => { const y = window.__yt.at(-1); return [y.id, y.opts.playerVars.start || 0, y.t]; });
  for (const [t9, want] of [['99999', 0], [String(long), 0], ['-5', 0], ['30', 30], ['61', 61]]) { url.searchParams.set('t', t9); await p.goto(url.href); await opened(p); assert.deepEqual(await first(), [was.v, want, want], t9); }
  await leave(p); await seated(p); assert.deepEqual([await where(p), await sec(p)], [was, 61]);
  // 돌아가는 주소의 초도, 직접 붙인 링크의 초도 마찬가지다
  await p.goto(origin + '/v51/vip/?v=' + was.v + '&t=99999&stage=' + encodeURIComponent(was.show) + '&seat=' + was.at); await seated(p); assert.deepEqual([await where(p), await sec(p)], [was, 0]);
  await p.goto(origin + '/v51/dance/'); await until(p, () => document.body.classList.contains('on9')); if (await p.evaluate(() => document.body.classList.contains('quiet9'))) await p.locator('#cv').click({ position: { x: 60, y: 200 } }); await p.evaluate(() => document.getElementById('pick').click()); await p.locator('#addL').fill('https://youtu.be/abcdefghijk?t=99999'); await p.locator('#addGo').click(); await opened(p);
  await until(p, () => window.__yt.at(-1).id === 'abcdefghijk' && window.__yt.at(-1).t === 0); assert.deepEqual(errors, []);
});
