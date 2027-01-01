// 다가가기의 [따라 하기](#3376): 공연 · 자리 · 영상이 서로 맞지 않는 주소는 목록이고, 주소에 실린 초는 영상 길이를 넘지 않는다.
import assert from 'node:assert/strict';
import { at, list, until, visitor } from './helpers/v51-vip.mjs';
import { both, DATA, UP, UPS, follow, keyOf, leave, members, open, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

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
