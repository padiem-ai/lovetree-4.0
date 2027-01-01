// #3376 유튜브 재생기 안에서 사람이 바꾼 소리(켬/끔·크기)가 다음 영상으로 이어지는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { reelWorld, openReel, toMoment, THEIRS, MINE } from './helpers/v51-reel11.mjs';

let chromium, skip = false;
try { ({ chromium } = await import('playwright')); if (!existsSync(chromium.executablePath())) skip = 'Chromium 없음'; } catch { skip = 'playwright 없음'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const [T1, T2] = THEIRS.map((m) => m.momentKey);

// 대역 재생기에 소리 상태를 붙인다(시험 안에서만)
const spy = (p) => p.evaluate(() => {
  const P = window.YT.Player.prototype;
  P.mute = function () { this.__muted = true; }; P.unMute = function () { this.__muted = false; };
  P.setVolume = function (v) { this.__vol = v; }; P.isMuted = function () { return this.__muted === true; };
  P.getVolume = function () { return Number.isFinite(this.__vol) ? this.__vol : 100; };
  window.__lastMute = { mute: 0, unMute: 0 };
  const m0 = P.mute;
  P.mute = function () { window.__lastMute.mute++; m0.call(this); };
});
const top = (p) => p.evaluate(() => { const a = window.__yt.players.filter((x) => !x.destroyed); const x = a.at(-1); return x ? { muted: !!x.__muted, vol: x.__vol } : null; });
const human = (p, v) => p.evaluate((v) => { const a = window.__yt.players.filter((x) => !x.destroyed); const x = a.at(-1); if (v.on !== undefined) x.__muted = !v.on; if (v.vol !== undefined) x.__vol = v.vol; }, v);

test('#3376 순간: 유튜브 단추로 끄면 다음 영상도 꺼진 채이고, 다시 켜면 켜진 채다', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel', T1);
  await p.waitForFunction(() => window.__yt?.players?.length > 0, null, { timeout: 15000 });
  await spy(p);
  await p.waitForTimeout(2200);
  // ① 유튜브 단추로 소리를 켠 뒤 끈다
  await human(p, { on: true });
  await p.waitForTimeout(700);
  await toMoment(p, T2);
  await p.waitForTimeout(1200);
  assert.equal((await top(p)).muted, false, '켠 소리가 다음 영상에도 이어진다');
  await human(p, { on: false });
  await p.waitForTimeout(700);
  await toMoment(p, T1);
  await p.waitForTimeout(1200);
  assert.equal((await top(p)).muted, true, '끈 소리가 다음 영상에도 이어진다');
  assert.deepEqual(a.errors, []);
});
