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
// 휴대폰에서는 잠시 뒤 단추가 숨는다. 숨었으면 화면을 두드려 부르고, 그 자리에서 [이전]이 정말 눌리는 때에 누른다(느린 컴퓨터에서는 보고 누르는 사이에 다시 숨는다)
export const leave = async (p) => {
  if (await p.locator('#lkX').isVisible()) await p.locator('#lkX').click();
  for (let n = 1; ; n += 1) {
    if (await p.evaluate(() => document.body.classList.contains('quiet9'))) await p.locator('#cv').click({ position: { x: 60, y: 200 } });
    const hit = await p.evaluate(() => { const b = document.querySelector('header > #out.ch'), r = b.getBoundingClientRect(); if (document.body.classList.contains('quiet9') || document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) !== b) return false; setTimeout(() => b.click()); return true; });
    if (hit) break; if (n === 20) throw new Error('[이전]을 누를 수 없다'); await p.waitForTimeout(100);
  }
  await p.waitForURL(/\/v51\/vip\//);
};
export const UP = DATA.findIndex((m) => !m.종류 && members(m).some((s) => s.id === 'xzHpZNzoxl0')), UPS = 'f' + members(DATA[UP]).findIndex((s) => s.id === 'xzHpZNzoxl0');
// 두 화면 크기에서 차례로
export const both = (name, run) => { for (const size of SIZES) test(name + ' ' + size[0], opts(150000), async (t) => { const { browser, origin } = await start(t); await run(browser, origin, size); }); };
