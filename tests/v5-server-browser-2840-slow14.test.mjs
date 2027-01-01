// #3376 이어 보다 안 나오는 영상에서 멈춰 있지 않기: 14초 규칙과 막힌 영상 1.2초.
// 시계는 화면 안에서만 앞으로 밀고, 재생기는 대역을 쓴다(실제로 14초를 기다리지 않는다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
import { tapPlay, press51 } from './helpers/v5-server-2840-tree.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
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

test('#3376 이어 보기를 끄면 다음 순간으로 저절로 가지 않는다', SKIP(120000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, MS(3)); await up(dev, '/v51/'); await autoOn(p, false);
  const q = await watch(dev, key, { dead: false });
  // 첫 영상이 끝나도 다음으로 가지 않는다
  await q.evaluate(() => { const x = window.__yt.players.filter((v) => !v.destroyed)[0]; if (x) x._set(0); });
  await q.waitForTimeout(2000);
  assert.equal(await at(q), 0, '이어 보기를 끄면 끝나도 다음으로 가지 않는다');
  // [다음]을 직접 눌러 안 나오는 영상으로 간 뒤 시계를 밀어도 그대로다
  await deadOn(q);
  await p.click('#seeNext'); await q.waitForFunction(() => TreePage.at === 1, null, { timeout: 8000 });
  await q.waitForTimeout(1800); await push14(q);
  assert.equal(await at(q), 1, '이어 보기를 끄면 안 나와도 그대로 있다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 모두 안 나오는 트리는 한 바퀴 안에서 멈춘다', SKIP(180000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, MS(3)); await up(dev, '/v51/'); await autoOn(p, true);
  const q = await watch(dev, key, { dead: false });
  await deadOn(q);
  // 첫 순간이 끝나 다음으로 넘어가게 한다
  await q.evaluate(() => { const x = window.__yt.players.filter((v) => !v.destroyed)[0]; if (x) x._set(0); });
  const seen = [];
  for (let i = 0; i < 6; i += 1) {
    await q.waitForTimeout(1800); await ahead(q, 11000); await q.waitForTimeout(400); await ahead(q, 4000); await q.waitForTimeout(600);
    seen.push(await at(q));
  }
  const last = seen[seen.length - 1];
  assert.deepEqual(seen.slice(-2), [last, last], '한 바퀴 안에서 멈추고 그 뒤로 바뀌지 않는다: ' + JSON.stringify(seen));
  assert.ok(seen.every((x) => x >= 0 && x < 3), '순간 번호 안에 머문다');
  assert.deepEqual(dev.errors, []);
});

test('#3376 사람이 멈춘 영상은 그대로 있고, 다시 이어 보면 14초 규칙이 돌아온다', SKIP(150000), async (t) => {
  const { server, browser } = await open(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  const key = await save(p, MS(3)); await up(dev, '/v51/'); await autoOn(p, true);
  const q = await watch(dev, key, { dead: false });
  await deadOn(q); await q.evaluate(() => { const x = window.__yt.players.filter((v) => !v.destroyed)[0]; if (x) x._set(0); });
  await q.waitForFunction(() => TreePage.at === 1, null, { timeout: 15000 });
  await q.waitForTimeout(1800);
  await q.evaluate(() => TreePage.rest());            // 재생 단추로 멈춘다
  await push14(q);
  assert.equal(await at(q), 1, '사람이 멈춘 영상은 넘어가지 않는다');
  await q.evaluate(() => TreePage.resume());          // 다시 이어 본다
  await q.waitForTimeout(1800); await push14(q);
  await q.waitForFunction(() => TreePage.at === 2, null, { timeout: 8000 }).catch(() => {});
  assert.equal(await at(q), 2, '다시 이어 보면 14초 뒤 다음으로 간다');
  assert.deepEqual(dev.errors, []);
});


// ---------- 틱톡: 누르기를 기다리는 영상은 안 나와도 넘기지 않는다 ----------
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const STAMP = '2026-12-01T00:00:00.000Z';
const brow = (id, url, more = {}) => ({ id, parentId: null, title: '영상 ' + id, note: '한마디 ' + id, emotion: '설렘', date: '2026-12-01', url, links: [], createdAt: STAMP, relation: '', ...more });
const tikRow = (id, n, start = 10, end = 13) => brow(id, ttUrl(TT(n)), { platform: 'tiktok', videoId: TT(n), startSeconds: start, endSeconds: end, mediaMetadata: { title: '틱톡 ' + id } });
const tubeRow = (id, start = 5, end = 25) => brow(id, 'https://www.youtube.com/watch?v=' + VIDEO, { startSeconds: start, endSeconds: end });
const chainOf = (rows) => rows.map((m, i) => ({ ...m, parentId: i ? rows[i - 1].id : null }));
const tikTree = (id, rows) => ({ id, subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: STAMP, updatedAt: STAMP, moments: chainOf(rows) });
const gateText = (p) => p.evaluate(() => { let g = null; (function w(r) { for (const e of r.querySelectorAll('*')) { if (e.classList?.contains('ttBox') && e.querySelector('.ttGo')) g = e; if (e.shadowRoot) w(e.shadowRoot); } })(document); return g && g.innerText.replace(/\s+/g, ' ').trim(); });

test('#3376 누르기를 기다리는 틱톡은 안 나와도 넘어가지 않는다', SKIP(150000), async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [tikTree('tik-slow-01', [tubeRow('yt-slow-0001'), tikRow('tk-slow-0001', 1), tubeRow('yt-slow-0002')])] }, expectedRevision: 0, clientKey: 'tik-slow', requestHash: 'tik-slow' });
  assert.equal(put.status, 'saved');
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await installTikTokFake(dev.ctx, PNG);
  await up(dev, '/v51/'); await autoOn(p, true);
  await up(dev, '/v51/tree?t=tik-slow-01');
  await p.waitForFunction(() => !!window.YT && typeof makePlayer === 'function');
  await skewOn(p);
  await tapPlay(p); await p.waitForFunction(() => TreePage.playing, null, { timeout: 8000 });
  await p.waitForTimeout(1800);
  // 첫 영상(유튜브)을 끝내 저절로 틱톡 순간으로 넘어간다
  await p.evaluate(() => { const x = window.__yt.players.filter((v) => !v.destroyed)[0]; if (x) x._set(0); });
  await p.waitForFunction(() => TreePage.at === 1, null, { timeout: 15000 });
  await p.waitForFunction(() => /누르면 틀어요/.test(document.body.innerText) || false, null, { timeout: 8000 }).catch(() => {});
  const g = await gateText(p);
  assert.match(String(g || ''), /틱톡.*누르면/, '틱톡은 누르기를 기다린다: ' + g);
  await p.waitForTimeout(1800); await ahead(p, 11000); await p.waitForTimeout(400); await ahead(p, 4000); await p.waitForTimeout(600);
  assert.equal(await at(p), 1, '누르기를 기다리는 틱톡은 15초를 밀어도 그대로');
  assert.deepEqual(dev.errors, []);
});
