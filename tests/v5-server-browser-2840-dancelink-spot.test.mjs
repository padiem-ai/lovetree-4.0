// 다가가기의 [따라 하기](#3376): 이름을 가린 공연에서 돌아온 뒤 새로 고쳐도, 뒤로 갔다 와도 그 공연의 그 자리다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { at, list, opts, start, until, visitor } from './helpers/v51-vip.mjs';
import { both, DATA, UP, UPS, follow, keyOf, leave, members, open, opened, seated, sec, sitAt, where } from './helpers/v51-dancelink.mjs';

both('#3376 이름을 가린 공연에서 돌아온 뒤 새로 고쳐도 같은 자리이고 이름은 가린 채다', async (browser, origin, size) => {
  const { p, errors } = await open(browser, origin, size), names = members(DATA[UP]).map((s) => s.자리);
  await sitAt(p, UP, UPS, true); await at(p, 90); const was = await where(p); await follow(p); const u = new URL(p.url());
  await opened(p); await leave(p); await seated(p);
  const hidden = async () => { const said = await p.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll('#seat [aria-label], #seat [title], #seat .seatc, #map *, #sbs *')].map((e) => [e.getAttribute('aria-label'), e.title, e.textContent].join(' '))].join('\n')); assert.deepEqual(names.filter((n) => said.includes(n)), []); assert.equal(await p.evaluate(() => document.body.classList.contains('blind')), true); };
  for (let n = 1; n <= 2; n += 1) { await p.reload(); await seated(p); assert.deepEqual([await where(p), await sec(p)], [was, 90], n + '번째 새로 고침'); await hidden(); }
  // 다른 자리로 옮겨 앉고 새로 고쳐도 그 자리다
  const next = await p.evaluate(() => vip.seats().find((s) => s.id !== vip.s.at).id); await p.evaluate((id) => vip.go(id), next); await until(p, (id) => vip.s.at === id && !vip.s.busy && vip.p.getVideoData().video_id === vip.seats().find((s) => s.id === id).v, next); await p.waitForTimeout(1500); await p.reload(); await seated(p); assert.equal((await where(p)).at, next); await hidden();
  assert.deepEqual([...u.searchParams.keys()], ['from', 'v', 't', 'b'], '어느 자리인지 주소에 적지 않는다');
  // 가린 공연을 새 탭에서 열었다 돌아가면 어느 자리였는지 알리지 않고 목록으로
  const q = await p.context().newPage(); await q.goto(u.href); await opened(q); await leave(q); await list(q); assert.equal(await q.evaluate(() => vip.s.state), 'tickets'); assert.deepEqual(errors, []);
});

const TWO = 'XVGi-iDfFNY', BOTH = DATA.map((m, i) => [m, i]).filter(([m]) => !m.종류 && members(m).some((s) => s.id === TWO));
test('#3376 앞의 다른 공연에서 연 따라 하기로 뒤로 갔다 와도, 이름이 같은 공연에서도 연 그 자리다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin), seen = [];
  for (const [m, i] of BOTH.slice(0, 2)) { await p.goto(origin + '/v51/vip/?list=1'); await list(p); await sitAt(p, i, 'f' + members(m).findIndex((s) => s.id === TWO)); await at(p, 61); seen.push(await where(p)); await follow(p); await opened(p); }
  await p.goBack(); await seated(p); assert.deepEqual(await where(p), seen[1]);
  while (new URL(p.url()).pathname !== '/v51/dance/') { await p.goBack(); await p.waitForTimeout(800); } await opened(p); await p.goBack(); await seated(p); assert.deepEqual(await where(p), seen[0]);
  const same = DATA.map((m, i) => [m, i]).filter(([m], _, all) => !m.종류 && all.filter(([n]) => keyOf(n) === keyOf(m)).length > 1); assert.equal(same.length >= 2, true);
  for (const [, i] of same) { await p.goto(origin + '/v51/vip/?list=1'); await list(p); await sitAt(p, i, 'f0'); const was = await where(p); await follow(p); await opened(p); await leave(p); await seated(p); assert.deepEqual(await where(p), was); }
  assert.deepEqual(errors, []);
});
