// #3376 유튜브 재생기 안에서 사람이 바꾼 소리(켬/끔·크기)가 다음 영상으로 이어지는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { REQUIRE, startV5Server, SITE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';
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
// 보이는 앞 칸(#rlSlot · #seeSlot)의 재생기만 고른다. 뒤 칸은 다음 영상을 미리 준비하는 것이라 사람이 만질 수 없다
const VIS = '(v) => !v.destroyed && v.iframe && v.iframe.closest("#rlSlot,#seeSlot")';
const top = (p) => p.evaluate((vis) => { const x = window.__yt.players.find(eval(vis)); return x ? { muted: !!x.__muted, vol: x.__vol, id: x.video } : null; }, VIS);
const human = (p, v) => p.evaluate(({ v, vis }) => { const x = window.__yt.players.find(eval(vis)); if (!x) throw new Error('보이는 재생기가 없다'); if (v.on !== undefined) x.__muted = !v.on; if (v.vol !== undefined) x.__vol = v.vol; }, { v, vis: VIS });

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


const soundOn = async (p) => p.evaluate(() => { const b = document.getElementById('rl_sound'); return b.getAttribute('aria-label') === (typeof T === 'function' ? T('mute') : '소리 끄기'); });
const ready = async (p) => { await p.waitForFunction(() => window.__yt?.players?.some((x) => !x.destroyed), null, { timeout: 15000 }); await spy(p); await p.waitForTimeout(1600); };

test('#3376 순간: 켠 소리로 열 번 넘겨도 사람이 건드리지 않았으면 소리가 꺼지지 않는다', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel', T1);
  await ready(p);
  // 소리를 켠다(사람이 우리 단추로)
  if (!await soundOn(p)) { await p.locator('#rl_sound').click(); await p.waitForTimeout(300); }
  for (let i = 0; i < 10; i++) { await p.evaluate(() => document.getElementById('rlDown').click()); await p.waitForTimeout(1500); }
  await p.waitForTimeout(400);
  assert.equal((await top(p)).muted, false, '끝에 앞 칸이 켜진 채다');
  assert.equal(await soundOn(p), true, '우리 소리 단추도 켜짐이다');
  assert.deepEqual(a.errors, []);
});

test('#3376 순간: 유튜브 막대를 끌어 40으로 바꾸면 되돌리지 않고 기억하며 다음 영상도 40이다', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel', T1);
  await ready(p);
  await human(p, { on: true }); await p.waitForTimeout(300);
  for (const v of [100, 90, 70, 40]) { await human(p, { vol: v }); await p.waitForTimeout(150); }
  await p.waitForTimeout(1000);
  assert.equal((await top(p)).vol, 40, '재생기 크기가 40 그대로다(되돌리지 않는다)');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.vol')), '40', '저장된 크기가 40이다');
  await toMoment(p, T2); await p.waitForTimeout(1200);
  assert.equal((await top(p)).vol, 40, '다음 영상도 40이다');
  assert.deepEqual(a.errors, []);
});

test('#3376 순간: 저절로 재생이 막혀 소리 없이 시작한 뒤 유튜브 단추로 켜면 다음 영상도 켜진 채다', opts, async (t) => {
  const { a } = await reelWorld(t, chromium, { width: 390 });
  const { p } = a;
  await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1'));
  await openReel(a, '/v51/reel', T1);
  await p.waitForFunction(() => window.__yt?.players?.some((x) => !x.destroyed), null, { timeout: 15000 });
  await spy(p);
  await p.evaluate(() => {
    const P = window.YT.Player.prototype, play = P.playVideo;
    window.__blocked = 0;
    P.playVideo = function () { if (!this.__blockOnce) { this.__blockOnce = true; window.__blocked += 1; const ev = this.opts?.events; return ev?.onAutoplayBlocked?.({ target: this }); } return play.call(this); };
  });
  await toMoment(p, T2); await p.waitForTimeout(600);
  await p.waitForFunction(() => window.__blocked > 0 || (window.__yt.players.at(-1)?.__muted === true), null, { timeout: 10000 }).catch(() => {});
  await p.waitForTimeout(1600);
  await human(p, { on: true }); await p.waitForTimeout(800);
  await toMoment(p, T1); await p.waitForTimeout(1200);
  assert.equal((await top(p)).muted, false, '사람이 켠 소리가 다음 영상에도 이어진다');
  assert.deepEqual(a.errors, []);
});


// 트리 화면(1366): 소리를 끄면 [다음]으로 넘겨도, 저절로 이어져도 꺼진 채다
const treeOpen = async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await p.evaluate(async () => (await account.save({ name: '소리 시험', skin: 'mind', moments: [
    { momentKey: 'sndm-0001', id: 'vid00000001', start: 2, hit: 3, end: 40, whole: false, out: false, note: '첫', memo: '', shape: '', vertical: false, videoTitle: '첫 영상' },
    { momentKey: 'sndm-0002', id: 'vid00000002', start: 2, hit: 3, end: 40, whole: false, out: false, note: '둘', memo: '', shape: '', vertical: false, videoTitle: '둘 영상' }] })).key);
  await dev.go('/v51/tree?t=' + key);
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!TreePage.tree, null, { timeout: 20000 });
  await tapPlay(p);
  await p.waitForFunction(() => TreePage.playing, null, { timeout: 10000 });
  await p.waitForFunction(() => window.__yt?.players?.some((x) => !x.destroyed), null, { timeout: 15000 });
  await spy(p); await p.waitForTimeout(1600);
  return { p, dev };
};

test('#3376 트리: 유튜브 단추로 끄면 [다음]으로 넘겨도 저절로 이어져도 꺼진 채다', opts, async (t) => {
  const { p } = await treeOpen(t);
  await human(p, { on: true }); await p.waitForTimeout(300);
  await human(p, { on: false }); await p.waitForTimeout(700);
  await p.evaluate(() => document.getElementById('seeNext').click());
  await p.waitForTimeout(1400);
  assert.equal((await top(p)).muted, true, '[다음]으로 넘겨도 꺼진 채다');
  // 저절로 이어지기: 지금 영상이 끝났다고 알린다
  await p.evaluate(() => { const x = window.__yt.players.find((v) => !v.destroyed && v.iframe && v.iframe.closest('#seeSlot')); x._set ? x._set(0) : null; });
  await p.waitForTimeout(1400);
  assert.equal((await top(p)).muted, true, '저절로 이어져도 꺼진 채다');
});

test('#3376 트리: 꺼 둔 채 크기만 60으로 바꿔도 소리가 저절로 켜지지 않는다', opts, async (t) => {
  const { p } = await treeOpen(t);
  await human(p, { on: false }); await p.waitForTimeout(700);
  await human(p, { vol: 60 }); await p.waitForTimeout(1200);
  assert.equal((await top(p)).muted, true, '소리가 저절로 켜지지 않는다');
});
