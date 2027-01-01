// #3376 12판: 틱톡은 눌러야 나오므로, 이어 볼 때는 유튜브가 다 나온 뒤에 틱톡을 모아서 보인다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';
import { tapPlay } from './helpers/v5-server-2840-tree.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const STAMP = '2026-12-01T00:00:00.000Z';
const row = (id, url, more = {}) => ({ id, parentId: null, title: '영상 ' + id, note: '한마디 ' + id, emotion: '설렘', date: '2026-12-01', url, links: [], createdAt: STAMP, relation: '', ...more });
const tik = (id, n) => row(id, ttUrl(TT(n)), { platform: 'tiktok', videoId: TT(n), startSeconds: 10, endSeconds: 13, mediaMetadata: { title: '틱톡 ' + id } });
const tube = (id) => row(id, 'https://www.youtube.com/watch?v=' + VIDEO, { startSeconds: 5, endSeconds: 25 });
const chain = (rows) => rows.map((m, i) => ({ ...m, parentId: i ? rows[i - 1].id : null }));
const treeOf = (id, rows) => ({ id, subject: '틱톡', title: '틱톡 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: STAMP, updatedAt: STAMP, moments: chain(rows) });
const up = async (d, path) => { await d.go(path); await d.p.waitForFunction(() => document.documentElement.classList.contains('up') && (!/\/(tree|result)$/.test(location.pathname) || !!TreePage.tree), null, { timeout: 20000 }); };
const at = (p) => p.evaluate(() => TreePage.at);
// 지금 영상이 끝나게 해 저절로 다음으로 가게 한다(유튜브 대역은 _set(0), 틱톡은 그 자리에서 다음으로)
const endNow = async (p, kind) => p.evaluate((kind) => {
  if (kind === 'y') { const x = (window.__yt.players || []).filter((v) => !v.destroyed).pop(); if (x) x._set(0); }
  else { const b = document.querySelector('.ttGo:visible') || (document.getElementById('seeStill')?.getClientRects().length ? document.getElementById('seeStill') : null); if (b) b.click(); }
}, kind);
const kinds = [0, 1, 2, 3];      // 0 유튜브 · 1 틱톡 · 2 유튜브 · 3 틱톡

test('#3376 이어 보기는 유튜브를 먼저 다 보여 주고 틱톡을 뒤에 모은다', SKIP(180000), async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [treeOf('tik-auto-01', [tube('yt-auto-0001'), tik('tk-auto-0001', 1), tube('yt-auto-0002'), tik('tk-auto-0002', 2)])] }, expectedRevision: 0, clientKey: 'tik-auto', requestHash: 'tik-auto' });
  assert.equal(put.status, 'saved');
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await installTikTokFake(dev.ctx, PNG);
  await up(dev, '/v51/tree?t=tik-auto-01');
  await p.waitForFunction(() => !!window.YT);
  await p.evaluate(() => { window.__log = []; let was = -1; setInterval(() => { const n = typeof TreePage === 'object' ? TreePage.at : -1; if (n !== was) { was = n; window.__log.push([n, Math.round(performance.now())]); } }, 50); });
  await tapPlay(p); await p.waitForFunction(() => TreePage.playing, null, { timeout: 8000 });
  const seen = [await at(p)];
  // 유튜브 두 개를 끝내 틱톡으로 넘어가는 것까지 본다(틱톡은 대역이 끝을 알려 주지 않아 그 다음은 못 본다)
  for (let i = 0; i < 2; i += 1) {
    await endNow(p, 'y');
    await p.waitForFunction((n) => TreePage.at !== n, seen[seen.length - 1], { timeout: 12000 }).catch(() => {});
    await p.waitForTimeout(400);
    seen.push(await at(p));
  }
  const mine = await p.evaluate(() => fetch('/v51/tree.js').then((r) => r.text()).then((s) => s.includes('tkFlow')));
  console.log('진단 mine', mine, '번호기록', JSON.stringify(await p.evaluate(() => window.__log)));
  assert.deepEqual(seen, [0, 2, 1], '이어 보는 차례: 1번째 → 3번째(유튜브) → 2번째(틱톡): ' + JSON.stringify(seen));
  assert.deepEqual(dev.errors, []);
});

test('#3376 ‹ › 는 놓인 차례 그대로 간다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [treeOf('tik-btn-01', [tube('yt-btn-0001'), tik('tk-btn-0001', 1), tube('yt-btn-0002'), tik('tk-btn-0002', 2)])] }, expectedRevision: 0, clientKey: 'tik-btn', requestHash: 'tik-btn' });
  assert.equal(put.status, 'saved');
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await installTikTokFake(dev.ctx, PNG);
  await up(dev, '/v51/tree?t=tik-btn-01');
  const got = [await at(p)];
  for (let i = 0; i < 3; i += 1) { await p.click('#seeNext'); await p.waitForFunction((n) => TreePage.at !== n, got[got.length - 1], { timeout: 8000 }); got.push(await at(p)); }
  assert.deepEqual(got, [0, 1, 2, 3], '단추로는 놓인 차례');
  assert.deepEqual(dev.errors, []);
});

test('#3376 틱톡으로 넘어갈 때 한 번만 알린다', SKIP(120000), async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const put = await server.repo.commit({ productId: 'lovetree', subjectId: 'subject-a', doc: { version: 1, prefs: {}, trees: [treeOf('tik-say-01', [tube('yt-say-0001'), tube('yt-say-0002'), tik('tk-say-0001', 1), tik('tk-say-0002', 2)])] }, expectedRevision: 0, clientKey: 'tik-say', requestHash: 'tik-say' });
  assert.equal(put.status, 'saved');
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await p.addInitScript(() => { const t = () => { window.__toasts = (window.__toasts || 0) + 1; }; setInterval(t, 50); });
  await installTikTokFake(dev.ctx, PNG);
  await up(dev, '/v51/tree?t=tik-say-01');
  await p.evaluate(() => { window.__said = 0; const o = LT.toast; LT.toast = function (m, ...r) { if (/틱톡이에요/.test(String(m))) window.__said += 1; return o.call(this, m, ...r); }; });
  await p.waitForFunction(() => !!window.YT);
  await tapPlay(p); await p.waitForFunction(() => TreePage.playing, null, { timeout: 8000 });
  for (let i = 0; i < 3; i += 1) { await p.evaluate(() => { const x = (window.__yt.players || []).filter((v) => !v.destroyed).pop(); if (x) x._set(0); }); await p.waitForTimeout(1200); }
  assert.equal(await p.evaluate(() => window.__said), 1, '틱톡으로 처음 넘어갈 때 한 번만');
  assert.deepEqual(dev.errors, []);
});
