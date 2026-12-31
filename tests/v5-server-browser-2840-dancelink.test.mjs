// 다가가기의 [따라 하기](#3376): 보던 영상의 그 초부터 배우기를 열고, 끝내면 같은 공연 · 같은 자리 · 그만둔 초로 돌아온다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { at, list, opts, sit, start, until, visitor } from './helpers/v51-vip.mjs';

const DATA = JSON.parse(readFileSync(new URL('../public/v51/vip/data.json', import.meta.url), 'utf8')).무대;
const where = (p) => p.evaluate(() => ({ show: vip.show.key, at: vip.s.at, v: vip.seats().find((s) => s.id === vip.s.at)?.v, names: vip.seats().map((s) => s.id + s.name).join() }));
const seated = (p) => until(p, () => window.vip?.s.state === 'seat' && !vip.s.busy && vip.s.ready);
const follow = async (p) => { await p.locator('#more').click(); await p.locator('#dance9').click(); await p.waitForURL(/\/v51\/dance\//); };
const learning = (p) => p.locator('#lkGo').waitFor({ timeout: 40000 });
const leave = async (p) => { if (await p.locator('#lkX').isVisible()) await p.locator('#lkX').click(); if (await p.evaluate(() => document.body.classList.contains('quiet9'))) await p.locator('#cv').click({ position: { x: 60, y: 200 } }); /* 휴대폰에서는 잠시 뒤 단추가 숨는다 */ await p.locator('#out').click(); await p.waitForURL(/\/v51\/vip\//); };
const back = async (p, was, song) => { await seated(p); assert.deepEqual(await where(p), was); const now = await p.evaluate(() => vip.s.song); assert.ok(Math.abs(now - song) < 1.5, '그만둔 초 ' + song + ' → ' + now); };
const models = (p) => { const got = []; p.on('request', (r) => { if (r.url().includes('/_pose1/')) got.push(r.url()); }); return got; };

test('#3376 [따라 하기]는 보던 영상의 그 초부터 열고, 이전 · 뒤로 가기 · 새로 고침 어느 쪽이든 보던 자리로 돌아온다', opts(170000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin), got = models(p);
  await sit(p); await at(p, 61); const was = await where(p), song = await p.evaluate(() => vip.s.song);
  await follow(p); const u = new URL(p.url()); assert.deepEqual([u.searchParams.get('from'), u.searchParams.get('v'), u.searchParams.get('t')], ['vip', was.v, '61']);
  assert.equal(await p.evaluate(() => document.body.classList.contains('linking') && getComputedStyle(document.querySelector('header')).display === 'none'), true, '파일을 받는 동안에도 여는 중이라고 말한다');
  await learning(p); assert.deepEqual(await p.evaluate(() => { const y = window.__yt.at(-1); return [y.id, y.t]; }), [was.v, 61]);
  const box = await p.evaluate(() => { const a = document.getElementById('ytBox').getBoundingClientRect(), hit = new Set(); for (let x = 1; x < 20; x += 1) for (let y = 1; y < 20; y += 1) { const e = document.elementFromPoint(a.left + a.width * x / 20, a.top + a.height * y / 20); if (e && !e.closest('#ytBox')) hit.add(e.id || e.tagName); } return { hit: [...hit], ok: a.width >= 200 && a.height >= 200 }; });
  assert.deepEqual(box, { hit: [], ok: true }); await p.waitForTimeout(1800); assert.deepEqual(got, [], '[배우기 시작]을 누르기 전에는 모델을 받지 않는다');
  await leave(p); await back(p, was, song);
  await follow(p); await learning(p); await p.goBack(); await back(p, was, song);      // 목록에서 들어와 주소에 list=1 이 남아 있어도
  await follow(p); await learning(p); await p.reload(); await learning(p); await leave(p); await back(p, was, song);
  // 돌아온 뒤에 뒤로를 눌러도 따라 하기로 가지 않는다
  await p.goBack(); await until(p, () => window.vip?.s.state === 'hall' && !vip.s.busy); await p.goBack(); await until(p, () => window.vip?.s.state === 'tickets'); await p.goBack(); await list(p); assert.equal(new URL(p.url()).pathname, '/v51/vip/');
  assert.deepEqual(errors, []);
});

test('#3376 이름을 가리고 보던 공연에서도 같은 번호의 같은 자리로 돌아온다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin);
  await p.locator('#doors [data-k=love]').click(); await p.locator('#tkList .tk:visible').first().click(); await seated(p);
  await p.locator('#seatRow .seatc').nth(2).click(); await until(p, () => !vip.s.busy && vip.s.ps === 1 && vip.p.getVideoData().video_id === vip.seats().find((s) => s.id === vip.s.at).v); await p.waitForTimeout(1500); await at(p, 90); const was = await where(p), song = await p.evaluate(() => vip.s.song); assert.match(was.names, /번/);
  await follow(p); await learning(p); await leave(p); await back(p, was, song);
  await follow(p); await learning(p); await p.goBack(); await back(p, was, song); assert.deepEqual(errors, []);
});

test('#3376 주소를 직접 열면 우리 공연 목록의 영상만 열고, 끝내면 그 영상의 자리로 간다. 경기에는 단추가 없다', opts(150000), async (t) => {
  const { browser, origin } = await start(t), { p, errors } = await visitor(browser, origin), one = DATA.find((m) => !m.종류).자리들[1], game = DATA.find((m) => m.종류 && m.자리들[0].id);
  await p.goto(origin + '/v51/dance/?from=vip&v=abcdefghijk&t=5'); await until(p, () => document.getElementById('say').textContent === '이 영상을 열 수 없어요'); assert.equal(await p.locator('#ytBox iframe').count(), 0); await p.locator('#out').click(); await list(p); assert.equal(await p.evaluate(() => vip.s.state), 'tickets');
  await p.goto(origin + '/v51/dance/?from=vip&v=' + one.id + '&t=99999'); await learning(p); assert.deepEqual(await p.evaluate(() => { const y = window.__yt.at(-1); return [y.id, y.t]; }), [one.id, 0], '영상보다 긴 초는 처음부터');
  await leave(p); await seated(p); assert.equal((await where(p)).v, one.id);
  await p.goto(origin + '/v51/vip/?v=' + game.자리들[0].id); await seated(p); assert.equal(await p.locator('#dance9').evaluate((b) => b.hidden), true); assert.deepEqual(errors, []);
});

test('#3376 휴대폰에서는 까닭을 말하고, 모델을 받지 않으며, 보던 자리로 돌아온다', opts(120000), async (t) => {
  const { browser, origin } = await start(t), { ctx, p, errors } = await visitor(browser, origin, { width: 390, height: 844 }), got = models(p); await ctx.addInitScript(() => { navigator.mediaDevices.getDisplayMedia = undefined; });
  await sit(p); await at(p, 40); const was = await where(p), song = await p.evaluate(() => vip.s.song); await follow(p);
  await until(p, () => document.getElementById('say').textContent === '링크로 배우기는 컴퓨터에서 돼요. 폰에서는 내 영상을 넣어 주세요'); assert.equal(await p.locator('#say').isVisible(), true); await p.waitForTimeout(1500); assert.deepEqual(got, []);
  await leave(p); await back(p, was, song); assert.deepEqual(errors, []);
});
