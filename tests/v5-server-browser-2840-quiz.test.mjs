// #3376 영상으로 대사 맞히기(/v51/quiz/): 말 바로 앞에서 멈추고 넷 중에 고르면 진짜 말이 나온다. 친구가 받은 링크로 바로 푼다. 유튜브는 대역이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { startV5Server, SITE, REQUIRE, page, auditHitOwners } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const OPT = { skip: REQUIRE ? false : skip, timeout: 150000 };
const rows = async () => JSON.parse(await readFile(new URL('../public/v51/quiz/mudo.json', import.meta.url), 'utf8'));
// 여덟 배 빠르게 가는 재생기. 멈추고 다시 트는 것만 안다
const player = () => {
  window.__films = [];
  window.YT = { Player: class {
    constructor(hole, o) { const d = document.createElement('iframe'); hole.replaceWith(d); this.v = o.videoId; this.t = o.playerVars.start; this.on = true; this.at = performance.now(); window.__films.push(this); setTimeout(() => o.events.onReady?.({ target: this }), 20); }
    getCurrentTime() { return this.t + (this.on ? (performance.now() - this.at) / 125 : 0); }
    getPlayerState() { return this.on ? 1 : 2; }
    getVideoData() { return { video_id: this.v }; }
    pauseVideo() { this.t = this.getCurrentTime(); this.on = false; }
    playVideo() { if (!this.on) { this.on = true; this.at = performance.now(); } }
    seekTo(s) { this.t = s; this.at = performance.now(); }
    loadVideoById(o) { this.v = o.videoId; this.t = o.startSeconds; this.on = true; this.at = performance.now(); }
    setVolume() {}
    destroy() {}
  } };
};
async function start(t) {
  const server = await startV5Server({ root: SITE, people: [] }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
}
async function open(browser, server, width) {
  const dev = await page(browser, server.origin, { width }), asked = [];
  await dev.p.addInitScript(player);
  dev.p.on('request', (r) => { const u = new URL(r.url()); if (/mudo\.json|\/api\//.test(u.pathname)) asked.push(r.method() + ' ' + u.pathname); });
  return { ...dev, asked };
}
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const stopped = (p, no) => until(p, (no) => document.querySelector('.top span')?.textContent.startsWith(no + ' /') && !!document.querySelector('.opts:not(.wait) button:not(:disabled)'), no);

test('#3376 대사 맞히기의 자료: 쓰는 칸만 있고, 보기 넷이 서로 다르고, 말 바로 앞에서 멈춘다', async () => {
  const list = await rows(), known = ['v', 's', 'p', 'e', 'w', 'b', 'a', 'x', 'c', 'g', 'q', 'lv'];
  assert.equal(list.length, 574);
  assert.deepEqual(list.filter((x) => Object.keys(x).some((k) => !known.includes(k))), [], '쓰지 않는 칸');
  assert.deepEqual(list.filter((x) => !/^[\w-]{11}$/.test(x.v) || !(x.s < x.p) || new Set([x.a, ...x.x]).size !== 4), []);
});

test('#3376 놀이 목록의 맨 앞 넷 → 고르기 → 무도학: 바로 시작하고, 말 앞에서 멈추고, 고르면 이어서 나온다(390·1366)', OPT, async (t) => {
  const { server, browser } = await start(t), list = await rows();
  for (const width of [390, 1366]) {
    const dev = await open(browser, server, width), { p, asked } = dev, tag = width + ': ';
    await dev.go('/v51/play'); await p.locator('#plBody .plCards').waitFor();
    assert.deepEqual(await p.locator('#plBody .plCards > * :is(strong, .plBlindT b)').allTextContents().then((l) => l.slice(0, 6)),
      ['첫눈에 반한 사람은?', '영상으로 대사 맞히기', '취향 월드컵', '러비톡', '이 말, 누구한테 끌려?', '뮤비 한 장면, 몇 초 만에?'], tag + '차례');
    assert.deepEqual(asked.filter((u) => /mudo/.test(u)), [], tag + '목록에서는 문제를 받지 않는다');
    await p.locator('[data-game=saymatch]').click(); await p.waitForURL('**/v51/quiz/'); await p.locator('.pack').first().waitFor();
    assert.deepEqual(await p.locator('.pack b').allTextContents(), ['무도학 시험', '이 말, 누가 했을까?'], tag + '고르기');
    await p.locator('.pack').first().click(); await p.waitForURL('**/v51/quiz/?p=mudo'); await p.locator('.tv iframe').waitFor();
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.opts button')].map((b) => b.disabled)), [true, true, true, true], tag + '멈추기 전에는 못 고른다');
    await stopped(p, 1);
    const at = await p.evaluate(() => { const y = window.__films.at(-1); return [y.v, y.getPlayerState(), y.getCurrentTime()]; });
    const texts = await p.locator('.opts button').allTextContents(), x = list.find((r) => r.v === at[0] && texts.includes(r.a));
    assert.deepEqual([at[1], at[2] >= x.p && at[2] < x.p + 1.5], [2, true], tag + '말 바로 앞에서 멈춘다');
    assert.deepEqual([...texts].sort(), [x.a, ...x.x].sort(), tag + '보기 넷');
    // 재생기 위에는 아무것도 없고, 누름 칸은 44 이상이다
    const over = () => p.evaluate(() => { const f = document.querySelector('.tv iframe'), r = f.getBoundingClientRect(); return [0.03, 0.5, 0.97].flatMap((a) => [0.03, 0.5, 0.97].map((b) => document.elementFromPoint(r.x + r.width * a, r.y + r.height * b))).filter((e) => e && e !== f).length; });
    assert.equal(await over(), 0, tag + '재생기 위');
    await p.locator('.opts button', { hasText: x.x[0] }).click();
    assert.deepEqual(await p.evaluate(() => [document.querySelector('.opts .yes').textContent, document.querySelector('.opts .no').textContent, window.__films.at(-1).getPlayerState()]), [x.a, x.x[0], 1], tag + '고르면 진짜 말이 나온다');
    const hit = await p.evaluate(auditHitOwners, { within: 'body' });
    assert.deepEqual([hit.small, hit.overflowX > 0], [[], false], tag + '누름 칸과 넘침');
    await p.evaluate(() => scrollTo(0, 1000)); assert.equal(await over(), 0, tag + '끝까지 내려도 재생기 위');
    // [고르기]: 첫 화면에 머문다. [이전]: 놀이 목록
    await p.evaluate(() => scrollTo(0, 0)); await p.locator('#popH button').click(); await p.locator('.home.hero9 .big').waitFor(); await p.waitForTimeout(300);
    assert.equal(await p.locator('.tv').count(), 0, tag + '고르러 온 때는 바로 시작하지 않는다');
    await p.locator('#out').click(); await p.waitForURL('**/v51/play');
    assert.deepEqual([dev.errors, asked.filter((u) => !/^GET /.test(u))], [[], []], tag + '오류와 쓰기 요청 0');
  }
});

test('#3376 대사 맞히기: 끝까지 풀고 보낸 링크를 친구가 바로 푼다. 주소의 값은 모양과 길이를 본다', OPT, async (t) => {
  const { server, browser } = await start(t), list = await rows(), me = await open(browser, server, 390), { p } = me;
  await p.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied = x; } } }));
  await p.addInitScript(() => { navigator.share = async (d) => { window.__copied = d.text + '\n' + d.url; }; });
  await me.go('/v51/quiz/?p=mudo');
  for (let no = 1; no <= 7; no += 1) { await stopped(p, no); await p.locator('.opts button').first().click(); await p.locator('.act .big').click(); }
  await p.locator('.end .score').waitFor();
  const hit = Number((await p.locator('.score').textContent()).split(' / ')[0]);
  await p.locator('.end .line').click(); await until(p, () => window.__copied);
  const url = new URL((await p.evaluate(() => window.__copied)).split('\n')[1]), ids = url.searchParams.get('q').split('.');
  assert.deepEqual([url.pathname, url.searchParams.get('p'), ids.length, Number(url.searchParams.get('s'))], ['/v51/quiz/', 'mudo', 7, hit]);
  const friend = await open(browser, server, 390), f = friend.p;
  await friend.go(url.pathname + url.search + '&n=' + encodeURIComponent('<b>친구</b>')); await f.locator('.dare').waitFor(); await f.waitForTimeout(300);
  assert.equal(await f.locator('.tv').count(), 0, '받은 판은 첫 화면부터');
  assert.equal(await f.locator('.dare').textContent(), '<b>친구</b>는 7문제 가운데 ' + hit + '개 맞혔대. 너는?', '이름은 글자로만');
  await f.locator('.big').click(); await stopped(f, 1);
  const first = list[parseInt(ids[0], 36)];
  assert.deepEqual((await f.locator('.opts button').allTextContents()).sort(), [first.a, ...first.x].sort(), '같은 문제');
  for (const q of ['q=0.1', 'q=0.0.0', 'q=zzz.zzy.zzx', 'q=' + Array.from({ length: 21 }, (_, i) => i.toString(36)).join('.'), 'q=0.1.2%3Cimg%3E', 'q=__proto__.a.b']) {
    await friend.go('/v51/quiz/?p=mudo&' + q); await f.locator('.home .big').waitFor();
    assert.deepEqual([await f.locator('.dare').count(), await f.locator('.big').textContent()], [0, '일곱 문제 시작'], q);
  }
  await friend.go('/v51/quiz/?p=mudo&q=0.1.2&s=99'); await f.locator('.dare').waitFor(); assert.match(await f.locator('.dare').textContent(), /3문제 가운데 3개/);
  assert.deepEqual([me.errors, friend.errors], [[], []]);
});
