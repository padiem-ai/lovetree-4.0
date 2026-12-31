// 속마음의 모양 지키기(#3376) 화면 시험이 함께 쓰는 도움 함수: 한 회원의 두 기기와, 그 기기의 요청을 늦추거나 끊는 문.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { REQUIRE, SITE, device, launchV5BrowserWithYouTubeFake, startV5Server } from './v5-server-2840.mjs';

const skip = existsSync(chromium.executablePath()) ? false : 'Chromium 이 없어 건너뜁니다';
export const opts = (timeout = 115000) => ({ skip: REQUIRE ? false : skip, timeout });
export const id = (i) => 'keep-moment-' + String(i).padStart(4, '0'), SKY = ['letter', 'sky'], HEART = ['tv', 'heart'], NIGHT = ['letter', 'night'], NEWS = ['tv', 'news'];
export const rest = (ms) => new Promise((r) => setTimeout(r, ms));
const moments = () => Array.from({ length: 3 }, (_, i) => ({ momentKey: id(i), id: 'keepvideo' + String(i).padStart(2, '0'), start: 10, hit: 14, end: 40, note: '장면 ' + i, memo: '모양 메모 ' + i, whole: false, out: false, shape: '', vertical: false, videoTitle: '영상 ' + i }));
const is = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export async function keepWorld(t, width) {
  let ahead = 0;      // 요청 한도에 걸리지 않게 경우마다 서버의 시계를 앞으로 돌린다
  const server = await startV5Server({ root: SITE, now: () => new Date(Date.now() + ahead) }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true, args: ['--mute-audio'] }));
  t.after(async () => { await browser.close(); await server.close(); });
  const box = width === 390 ? '#pkNote' : '#letter', a = await device(browser, server.origin, { width }), b = await device(browser, server.origin, { width });
  // 서버를 읽는 답만 늦추거나(lag) 끊는다(cut). 보내는 것은 그대로 둔다
  for (const d of [a, b]) { d.lag = 0; d.cut = false; await d.ctx.route('**/api/v5/tree-extras?treeId=**', async (r) => { if (d.cut) return r.fulfill({ status: 503, json: { error: { code: 'unavailable' } } }); if (d.lag) await rest(d.lag); await r.continue().catch(() => {}); }); }
  // 보내는 것을 늦추거나(late) 거절하거나(refuse), 칸만 바꾸기를 모르는 옛 서버처럼 답한다(old). 떠나며 보내는 것을 볼 때는 걸지 않는다
  const gate = async (d, on) => {
    await d.ctx.unroute('**/api/v5/tree-extras'); d.late = 0; d.refuse = 0; d.old = false; d.oldHits = 0; if (!on) return;
    await d.ctx.route('**/api/v5/tree-extras', async (r) => {
      if (r.request().method() !== 'PUT') return r.continue().catch(() => {});
      if (d.refuse) return r.fulfill({ status: d.refuse, json: { error: { code: 'test_failure' } } });
      if (d.old && (r.request().postData() || '').includes('"lookCells"')) { d.oldHits += 1; return r.fulfill({ status: 400, json: { error: { code: 'invalid_extras' } } }); }
      if (d.late) await rest(d.late); await r.continue().catch(() => {});
    });
  };
  const looks = async (key) => (await server.extrasRepo.get({ productId: 'lovetree', subjectId: 'subject-a', treeId: key }))?.looks || {};
  // 서버에 그 순간들의 모양이 남을 때까지 기다린다. 남지 않으면 그때 서버에 있던 것을 알린다
  const stored = async (key, want, why, ms = 8000) => { const end = Date.now() + ms; let mv; do { mv = (await looks(key)).mv || {}; if (Object.entries(want).every(([k, v]) => is(mv[k], v))) return; await rest(100); } while (Date.now() < end); assert.deepEqual(mv, want, width + ' ' + why); };
  const memo = async ({ p }) => { if (width === 390 && !await p.locator(box).isVisible()) await p.locator('#pkBar [data-k=memo]').click(); await p.locator(box + ' .mkShapes button').first().waitFor({ timeout: 15000 }); };
  // 그 순간으로 가서 속마음 칸을 편다(다시 읽지 않는다)
  const show = async (d, at) => { await d.p.evaluate((k) => TreePage.show(k), id(at)); await d.p.waitForFunction((at) => TreePage.at === at, at, { timeout: 5000 }); await memo(d); };
  const open = async (d, key, at) => {
    await d.go('/v51/tree?t=' + encodeURIComponent(key)); await d.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    if (width === 390) await d.p.locator('#pkBar [data-k=memo]').waitFor(); if (at) await show(d, at); else await memo(d);
  };
  const kind = (d, k) => d.p.locator(box + ' .rmKinds [data-pick="kind:' + k + '"]').click();
  // 종류가 펴져 있으면 넓은 화면에서는 모양 줄을 덮는다. 그때는 덮인 단추를 바로 누른다
  const shape = async (d, v) => { const b = d.p.locator(box + ' .mkShapes [data-pick="shape:' + v + '"]'), kinds = d.p.locator(box + ' .rmKinds'), press = async () => { if (await kinds.isVisible()) await b.evaluate((n) => n.click()); else await b.click(); }; await press(); if (!await kinds.isVisible()) await press(); await kinds.waitFor(); };
  const pick = async (d, [v, k]) => { await shape(d, v); await kind(d, k); };
  const seen = async (d, [v, k], why) => { const n = d.p.locator(box + '[data-view=' + v + '][data-' + (v === 'tv' ? 'tv' : 'paper') + '=' + k + ']'); await n.waitFor({ timeout: 8000 }).catch(async () => assert.fail(width + ' ' + why + ': ' + JSON.stringify(await d.p.evaluate((box) => ({ box: { ...document.querySelector(box)?.dataset }, looks: TreePage.tree?.looks }), box)))); };
  // 새 트리를 심고 A 는 첫 순간, B 는 atB 번째 순간을 연다
  const fresh = async (atB = 1) => { ahead += 61000; a.lag = b.lag = 0; a.cut = b.cut = false; await a.ctx.setOffline(false); await b.ctx.setOffline(false); if (!a.p.url().includes('/v51/')) await a.go('/v51/'); const key = await a.p.evaluate(async (moments) => (await account.save({ name: '모양 트리', skin: 'mind', moments })).key, moments()); await open(a, key, 0); await open(b, key, atB); return key; };
  const both = async (key, why) => { await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, why + ': 서버에 둘 다'); await open(a, key, 0); await seen(a, SKY, why + ': A 에 다시 열면'); await open(b, key, 1); await seen(b, HEART, why + ': B 에 다시 열면'); await stored(key, { [id(0)]: SKY, [id(1)]: HEART }, why + ': 다시 연 뒤에도'); };
  // 기기의 저장 공간이 찼다: 꾸미기를 적어 두는 칸을 쓰지 못한다(새로 고치면 풀린다)
  const full = (d) => d.p.evaluate(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('lt5.extra.')) throw new DOMException('full', 'QuotaExceededError'); return set.call(this, k, v); }; });
  return { server, width, box, a, b, gate, looks, stored, show, open, kind, shape, pick, seen, fresh, both, full, later: (ms) => { ahead += ms; } };
}
