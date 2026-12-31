// 속마음의 모양 지키기(#3376): 두 기기가 서로 다른 순간의 모양을 바꾸면 누가 언제 보내든 둘 다 남고, 다시 열면 그대로 보인다.
// 서버는 꾸미기(looks)를 통째로 바꾸므로, 옛 값을 든 기기가 통째로 보내면 다른 기기가 고른 모양이 사라진다. 그 차례를 하나씩 만들어 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './helpers/v5-server-2840.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다', opts = { skip: REQUIRE ? false : skip, timeout: 115000 };
const id = (i) => 'keep-moment-' + String(i).padStart(4, '0'), SKY = ['letter', 'sky'], HEART = ['tv', 'heart'];
const moments = () => Array.from({ length: 3 }, (_, i) => ({ momentKey: id(i), id: 'keepvideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 40, note: '장면 ' + i, memo: '모양 메모 ' + i, whole: false, out: false, shape: '', vertical: false, videoTitle: '영상 ' + i }));
const is = (a, b) => JSON.stringify(a) === JSON.stringify(b), rest = (ms) => new Promise((r) => setTimeout(r, ms));

for (const width of [1366, 390]) test('#3376 ' + width + ': 다른 기기가 고른 순간의 모양을 옛 값으로 덮지 않는다', opts, async (t) => {
  let ahead = 0;      // 요청 한도에 걸리지 않게 경우마다 서버의 시계를 앞으로 돌린다
  const server = await startV5Server({ root: SITE, now: () => new Date(Date.now() + ahead) }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  const box = width === 390 ? '#pkNote' : '#letter', a = await device(browser, server.origin, { width }), b = await device(browser, server.origin, { width });
  // 서버를 읽는 답만 늦추거나(lag) 끊는다(cut). 보내는 것은 그대로 둔다
  for (const d of [a, b]) { d.lag = 0; d.cut = false; await d.p.route('**/api/v5/tree-extras?treeId=**', async (r) => { if (d.cut) return r.fulfill({ status: 503, json: { error: { code: 'unavailable' } } }); if (d.lag) await rest(d.lag); await r.continue().catch(() => {}); }); }
  const looks = async (key) => (await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.looks || {};
  const stored = async (key, want, why) => { const end = Date.now() + 8000; let mv; do { mv = (await looks(key)).mv || {}; if (Object.entries(want).every(([k, v]) => is(mv[k], v))) return; await rest(100); } while (Date.now() < end); assert.deepEqual(mv, want, width + ' ' + why); };
  const memo = async ({ p }) => { if (width === 390 && !await p.locator(box).isVisible()) await p.locator('#pkBar [data-k=memo]').click(); await p.locator(box + ' .mkShapes button').first().waitFor({ timeout: 15000 }); };
  const open = async (d, key, at) => {
    await d.go('/v51/tree?t=' + encodeURIComponent(key)); await d.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    if (width === 390) await d.p.locator('#pkBar [data-k=memo]').waitFor(); if (at) { await d.p.evaluate((k) => TreePage.show(k), id(at)); await d.p.waitForFunction((at) => TreePage.at === at, at, { timeout: 5000 }); } await memo(d);
  };
  const kind = (d, k) => d.p.locator(box + ' .rmKinds [data-pick="kind:' + k + '"]').click();
  const shape = async (d, v) => { await d.p.locator(box + ' .mkShapes [data-pick="shape:' + v + '"]').click(); if (!await d.p.locator(box + ' .rmKinds').isVisible()) await d.p.locator(box + ' .mkShapes [data-pick="shape:' + v + '"]').click(); await d.p.locator(box + ' .rmKinds').waitFor(); };
  const pick = async (d, [v, k]) => { await shape(d, v); await kind(d, k); };
  const seen = async (d, [v, k], why) => { const n = d.p.locator(box + '[data-view=' + v + '][data-' + (v === 'tv' ? 'tv' : 'paper') + '=' + k + ']'); await n.waitFor({ timeout: 8000 }).catch(async () => assert.fail(width + ' ' + why + ': ' + JSON.stringify(await d.p.evaluate((box) => ({ box: { ...document.querySelector(box)?.dataset }, looks: TreePage.tree?.looks }), box)))); };
  const fresh = async () => { ahead += 61000; a.lag = b.lag = 0; if (!a.p.url().includes('/v51/')) await a.go('/v51/'); const key = await a.p.evaluate(async (moments) => (await account.save({ name: '모양 트리', skin: 'mind', moments })).key, moments()); await open(a, key, 0); await open(b, key, 1); return key; };
  const both = async (key, why) => { await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, why + ': 서버에 둘 다'); await open(a, key, 0); await seen(a, SKY, why + ': A 에 다시 열면'); await open(b, key, 1); await seen(b, HEART, why + ': B 에 다시 열면'); await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, why + ': 다시 연 뒤에도'); };

  // 1. 거의 같은 때: 두 기기가 모두 서로의 것이 없는 서버 값을 읽고 나서 보낸다
  let key = await fresh(); await shape(a, 'letter'); await shape(b, 'tv'); a.lag = b.lag = 300; await Promise.all([kind(a, 'sky'), kind(b, 'heart')]); await both(key, '거의 같은 때');
  // 2. A 가 고른 것을 모르는 B 가 고르고 곧바로 떠난다. B 의 것도 떠나는 길에 서버에 닿는다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await pick(b, HEART); await b.p.goto('about:blank'); await both(key, 'B 가 고르고 곧 떠남');
  // 3. B 가 서버를 읽지 못한다. 옛 값으로 덮지 않고, B 가 고른 것은 다시 열 때 보인 뒤 서버에 간다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); b.cut = true; await pick(b, HEART); await rest(1200); assert.deepEqual((await looks(key)).mv, { [id(0)]: SKY }, width + ' 서버를 못 읽은 기기가 덮지 않는다');
  await open(b, key, 1); await seen(b, HEART, '서버를 못 읽어도 고른 기기에는 남는다'); b.cut = false; await both(key, 'B 가 서버를 못 읽음(다시 열지 않아도 이어 보낸다)');
  // 4. B 가 모양이 아닌 다른 꾸미기를 바꾼다
  key = await fresh(); await pick(a, SKY); await stored(key, { [id(0)]: SKY }, 'A 가 고름'); await b.p.evaluate(() => TreePage.look({ feelNames: { star: '반짝' } })); for (let i = 0; i < 60 && !(await looks(key)).feelNames; i += 1) await rest(100);
  assert.deepEqual([(await looks(key)).feelNames, (await looks(key)).mv], [{ star: '반짝' }, { [id(0)]: SKY }], width + ' 다른 꾸미기를 바꿔도 모양이 남는다');
  await open(a, key, 0); await seen(a, SKY, '다른 꾸미기를 바꾼 뒤');
  assert.deepEqual([...a.errors, ...b.errors], []);
});
