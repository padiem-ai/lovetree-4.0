// #3376 이어 보다 안 나오는 영상에서 멈춰 있지 않기: 14초 규칙과 막힌 영상 1.2초.
// 시계는 화면 안에서만 앞으로 밀고, 재생기는 대역을 쓴다(실제로 14초를 기다리지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';
Down.show = true;

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });

const open = async (t) => { const server = await startV5Server({ root: SITE }), browser = await launchBrowser(); t.after(async () => { await browser.close(); await server.close(); }); return { server, browser }; };
const MS = (n) => Array.from({ length: n }, (_, i) => ({ momentKey: 'slow-moment-' + String(i + 1).padStart(4, '0'), id: VIDEO, start: 2 + i * 4, hit: 3 + i * 4, end: 40, whole: false, out: false, note: '순간 ' + (i + 1), memo: '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1) }));
const save = (p, ms) => p.evaluate(async (ms) => (await account.save({ name: '느린 시험', skin: 'mind', moments: ms })).key, ms);
const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Guide51 && (!/\/(tree|result)$/.test(location.pathname) || !!TreePage.tree), null, { timeout: 20000 }); };
const until = (p, fn, arg = null) => p.waitForFunction(fn, arg, { timeout: 8000 });

// 1) 화면의 시계를 앞으로 민다
const skewOn = (p) => p.evaluate(() => { const was = performance.now.bind(performance); window.__skew = 0; performance.now = () => was() + window.__skew; });
const ahead = (p, ms) => p.evaluate((ms) => { window.__skew += ms; }, ms);
// 2) 켜 두면 영상이 나오지 않는다. YT.Player가 생긴 뒤에 부른다
const deadOn = (p) => p.evaluate(() => { const P = YT.Player.prototype; window.__dead = true; for (const k of ['playVideo', 'loadVideoById']) { const was = P[k]; P[k] = function (...a) { if (window.__dead) return; return was.apply(this, a); }; } });
const deadOff = (p) => p.evaluate(() => { window.__dead = false; });
// 지금 보고 있는 순간 번호
const at = (p) => p.evaluate(() => (typeof TreePage === 'object' && TreePage.tree ? TreePage.at : -1));
// 이어 보기 켜고 끄기
const autoOn = (p, on) => p.evaluate((on) => { try { localStorage.setItem('lt72.auto', on ? '1' : '0'); } catch {} }, on);

// 이어 보기(auto) 상태에서 첫 순간을 틀고, 1.8초 뒤부터 시계를 민다(처음 1.5초에 한 번 다시 싣는 코드가 있다)
async function watch(dev, key, { dead = true } = {}) {
  const p = dev.p;
  await up(dev, '/v51/tree?t=' + key);
  await p.waitForFunction(() => !!window.YT && typeof makePlayer === 'function');
  await skewOn(p);
  await tapPlay(p); await until(p, () => TreePage.playing); await p.waitForTimeout(1800);
  if (dead) await deadOn(p);
  return p;
}
// 11초를 밀고 잠깐 기다린 뒤 4초를 더 민다(한 번에 밀면 넘어가지 않는다)
async function push14(p) { await ahead(p, 11000); await p.waitForTimeout(400); await ahead(p, 4000); await p.waitForTimeout(400); }

test('#3376 안 나오는 영상: 저절로 이어진 영상만 14초 뒤 다음으로 가고, 사람이 고른 영상은 그대로다', SKIP(120000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, MS(3));
  await up(dev, '/v51/'); await autoOn(p, true);
  // 첫 순간은 정상으로 튼다. 그다음 안 나오게 하고, 끝나게 해서 다음 순간으로 넘긴다
  const q = await watch(dev, key, { dead: false });
  await deadOn(q);
  await q.evaluate(() => { const x = window.__yt.players.filter((v) => !v.destroyed)[0]; if (x) x._set(0); });
  await q.waitForFunction(() => TreePage.at === 1, null, { timeout: 15000 });
  assert.deepEqual(await q.evaluate(() => window.__skew), 0, '아직 시계를 밀지 않았다');
  await q.waitForTimeout(1800);      // 다시 싣는 1.5초를 지나 보낸다
  await ahead(q, 11000); await q.waitForTimeout(400);
  assert.equal(await at(q), 1, '13초(11초를 민 때)에는 아직 그 자리');
  await ahead(q, 4000); await q.waitForTimeout(600);
  await q.waitForFunction(() => TreePage.at === 2, null, { timeout: 8000 }).catch(() => {});
  assert.equal(await at(q), 2, '14초가 지나면 다음 순간으로 간다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 사람이 직접 고른 영상은 안 나와도 그대로 있다', SKIP(120000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, MS(3)); await up(dev, '/v51/'); await autoOn(p, true);
  const q = await watch(dev, key);      // 사람이 누른 재생
  await push14(q);
  assert.equal(await at(q), 0, '직접 고른 영상은 넘어가지 않는다');
  assert.deepEqual(dev.errors, []);
});
