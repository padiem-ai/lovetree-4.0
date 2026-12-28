// #3376 순간의 [이거 뭐야]: 모아 둔 설명으로만 답하고, 누를 때만 받으며, 재생기를 덮지 않는다. 재생기는 가짜이고 바깥으로 나가지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { REQUIRE } from './helpers/v5-server-2840.mjs';
import { reelWorld, openReel, THEIRS } from './helpers/v51-reel11.mjs';

let chromium, skip = false;
try { ({ chromium } = await import('playwright')); if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀'; } catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 150000 }, [T1] = THEIRS.map((m) => m.momentKey);
const KNOW = Object.assign({}, ...Array.from({ length: 64 }, (_, i) => JSON.parse(readFileSync(new URL('../public/v51/know/v' + i + '.json', import.meta.url), 'utf8'))));
const [ID, SAID] = Object.entries(KNOW).find(([, x]) => x.w?.length === 1 && x.w[0][1] === '' && /뮤직비디오예요/.test(x.s || ''));
const film = (p, sel) => p.evaluate((sel) => { const f = document.getElementById('rlSlot').getBoundingClientRect(), r = document.querySelector(sel).getBoundingClientRect(); return { small: f.width < 200 || f.height < 200, over: Math.min(r.right, f.right) - Math.max(r.left, f.left) > 1 && Math.min(r.bottom, f.bottom) - Math.max(r.top, f.top) > 1 }; }, sel);

test('#3376 순간의 [이거 뭐야]: 옆 단추에 있고(좁은 휴대폰은 보는 범위의 맨 위), 설명은 누를 때 받으며, 재생기를 덮지 않는다', opts, async (t) => {
  const w = await reelWorld(t, chromium);
  for (const [width, height] of [[1366, 900], [390, 844], [360, 640]]) {
    const a = await w.device({ width, height }), { p } = a, got = []; p.on('request', (r) => { const u = new URL(r.url()); if (/\/v51\/(know\/|(_[0-9a-f]{8}\.)?know\.)/.test(u.pathname) || /wikipedia|\/api\/(know|hooks)/.test(r.url())) got.push(u.pathname); });
    await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1')); await openReel(a, '/v51/reel?memo=1', T1); assert.deepEqual(got, [], width + ': 누르기 전에는 받지 않는다');
    // 모아 둔 설명이 있는 영상으로 바꾸어 묻는다
    await p.evaluate((id) => { Reel.now.m.id = id; }, ID);
    const ask = async () => { if (width > 383) { const r = await p.locator('#rlAsk').boundingBox(); assert.ok(r.width >= 44 && r.height >= 44, width + ': 누름 칸 ' + JSON.stringify(r)); await p.locator('#rlAsk').click(); return; } assert.equal(await p.locator('#rlAsk').isVisible(), false); await p.locator('#rlRange').click(); await p.locator('#rlPanel .rows button', { hasText: '이거 뭐야? 누구야?' }).click(); };
    await ask(); await p.locator('#rlPanel .knSay p').first().waitFor(); assert.equal(await p.locator('#rlPanel h3').innerText(), '이거 뭐야? 누구야?'); const words = await p.locator('#rlPanel .knSay').first().innerText(); assert.ok(words.includes(SAID.s.split('. ')[0].slice(0, 12)), words);
    await p.waitForFunction(() => document.getElementById('rlPanel').getAnimations().length === 0); assert.deepEqual(await film(p, '#rlPanel'), { small: false, over: false }, width + ': 재생기');
    assert.equal(await p.locator('#rlAsk').getAttribute('aria-expanded'), 'true');
    assert.ok(got.length >= 3 && got.every((u) => u.startsWith('/v51/')), got.join()); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    // 설명이 없는 영상에는 없다고 말한다
    await p.locator('#rlPanel header .plain').click(); await p.evaluate(() => { Reel.now.m.id = 'zzzzzzzzzz0'; }); await ask(); await p.locator('#rlPanel .knSay p', { hasText: '아직 없어요' }).first().waitFor(); assert.deepEqual(a.errors, []); await a.ctx.close();
  }
});

test('#3376 순간의 [이거 뭐야]: 모아 둔 글이 한국어뿐이라 다른 말에서는 보이지 않고, 못 받으면 말해 주고 다시 누르면 열린다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1')); await openReel(a, '/v51/reel?memo=1', T1);
  let broken = true; await a.ctx.route('**/v51/{,_*.}know.css', (r) => (broken ? r.abort() : r.fallback())); // 배포 복구가 이미 한 번 다시 연 뒤로 친다(해시 이름으로 돌 때만 다시 연다). 그래도 못 받으면 말한다
  await p.evaluate(() => sessionStorage.setItem('lt51.hashRecovery|' + (document.querySelector('meta[name="lt51-asset-rev"]')?.content || ''), '1')); await p.locator('#rlAsk').click(); await p.getByText('지금은 불러오지 못했어요').first().waitFor(); assert.equal(await p.locator('#rlPanel').isVisible(), false); broken = false; await p.locator('#rlAsk').click(); await p.locator('#rlPanel .knSay p').first().waitFor();
  await a.ctx.addInitScript(() => localStorage.setItem('lt72.lang', 'en')); await openReel(a, '/v51/reel?memo=1', T1); assert.equal(await p.locator('#rlAsk').isVisible(), false); assert.deepEqual(a.errors, []);
});

test('#3376 순간의 옆 단추: 아홉이 되어도 넓은 화면의 높이마다 모두 머리줄과 아래 끝 사이에서 눌린다', opts, async (t) => {
  const w = await reelWorld(t, chromium), { a } = w, { p } = a; await p.evaluate(() => localStorage.setItem('lt72.rlHint', '1')); await openReel(a, '/v51/reel?memo=1', T1);
  for (const [width, height] of [[1366, 900], [1366, 768], [1280, 720], [1024, 768], [1024, 620]]) for (const tall of [false, true]) {
    await p.setViewportSize({ width, height }); await p.evaluate((tall) => { document.getElementById('rlCard').classList.toggle('tall', tall); for (const id of ['rlFull', 'rlAsk']) document.getElementById(id).hidden = false; dispatchEvent(new Event('resize')); }, tall); await p.waitForTimeout(400);
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#rlActs>*')].filter((b) => b.checkVisibility() && b.offsetWidth > 5).filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44 || [.05, .5, .95].some((y) => !b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * y))); }).map((b) => b.id)), [], width + '×' + height + (tall ? ' 세로' : ' 가로'));
  }
});
