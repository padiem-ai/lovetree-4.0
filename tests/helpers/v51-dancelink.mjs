// 다가가기의 [따라 하기]를 오가는 화면 시험이 함께 쓰는 도움 함수(#3376)
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { opts, start, until, visitor } from './v51-vip.mjs';

export const DATA = JSON.parse(readFileSync(new URL('../../public/v51/vip/data.json', import.meta.url), 'utf8')).무대, SYNC = JSON.parse(readFileSync(new URL('../../public/v51/vip/sync.json', import.meta.url), 'utf8')).자리;
export const keyOf = (m) => m.이름 + '|' + m.곳 + '|' + m.날 + (m.팀 ? '|' + m.누구 : ''), members = (m) => m.자리들.filter((s) => s.자리 !== '전체'), SIZES = [[1366, 900], [390, 844]];
export const where = (p) => p.evaluate(() => ({ show: vip.show.key, first: vip.show.list[0].id, at: vip.s.at, v: vip.seats().find((s) => s.id === vip.s.at)?.v, names: vip.seats().map((s) => s.id + s.name).join() }));
export const seated = (p) => until(p, () => window.vip?.s.state === 'seat' && !vip.s.busy && vip.s.ready);
export const sec = (p) => p.evaluate(() => vip.p.getCurrentTime());
export const open = async (browser, origin, [width, height]) => { const o = await visitor(browser, origin, { width, height }); if (width < 700) await o.ctx.addInitScript(() => { navigator.mediaDevices.getDisplayMedia = undefined; }); return o; };
// 그 공연의 그 자리에 앉는다
export const sitAt = async (p, i, seat, blind) => {
  if (blind) await p.locator('#doors [data-k=love]').click();
  await p.evaluate((i) => document.querySelectorAll('#tkList .tk')[i].click(), i);
  if (!blind) { const tear = p.locator('.hFoot .btn.big'); if (await tear.count()) await tear.click(); await until(p, () => vip.s.state === 'hall' && !vip.s.busy); await p.evaluate((id) => document.querySelector('#sbs .sb[data-id="' + id + '"]').click(), seat); await seated(p); }
  else { await seated(p); if (await p.evaluate((id) => vip.s.at !== id, seat)) await p.evaluate((id) => vip.go(id), seat); }
  await until(p, (id) => vip.s.at === id && !vip.s.busy && vip.s.ps === 1 && vip.p.getVideoData().video_id === vip.seats().find((s) => s.id === id).v, seat); await p.waitForTimeout(1500);
};
export const follow = async (p) => { await p.locator('#more').click(); await p.locator('#dance9').click(); await p.waitForURL(/\/v51\/dance\//); };
export const opened = (p) => until(p, () => !document.getElementById('lkGo').hidden && !document.getElementById('lkBar').hidden || document.getElementById('say').textContent.startsWith('링크로 배우기는 컴퓨터에서'));
// 휴대폰에서는 잠시 뒤 단추가 숨는다. 숨었으면 화면을 두드려 부르고 누른다
export const leave = async (p) => {
  if (await p.locator('#lkX').isVisible()) await p.locator('#lkX').click();
  const back = () => new URL(p.url()).pathname === '/v51/vip/';
  for (let n = 1; !back(); n += 1) {
    if (await p.evaluate(() => document.body?.classList.contains('quiet9')).catch(() => false)) await p.locator('#cv').click({ position: { x: 60, y: 200 }, timeout: 2500 }).catch(() => {});
    try { await p.locator('header > #out.ch').click({ timeout: 2500 }); } catch (e) { if (n === 5 && !back()) throw e; }
    await p.waitForURL(/\/v51\/vip\//, { timeout: 5000, waitUntil: 'commit' }).catch((e) => { if (n === 5) throw e; });
  }
  await p.waitForURL(/\/v51\/vip\//);
};
export const UP = DATA.findIndex((m) => !m.종류 && members(m).some((s) => s.id === 'xzHpZNzoxl0')), UPS = 'f' + members(DATA[UP]).findIndex((s) => s.id === 'xzHpZNzoxl0');
// 두 화면 크기를 함께
export const both = (name, run) => test(name, opts(200000), async (t) => { const { browser, origin } = await start(t); await Promise.all(SIZES.map((size) => run(browser, origin, size))); });
