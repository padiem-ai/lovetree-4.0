// 휴대폰에서 순간을 넘기다 손가락을 잠깐 멈췄다 떼어도 한 번에 하나씩만 넘어간다.
// 전에는 멈춘 사이에 다음 순간으로 바뀌고, 손을 떼면 남은 움직임이 또 하나를 넘기거나 다음 손짓을 거꾸로 밀었다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

const ready = (p) => p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
const moment = (n) => ({ momentKey: 'hold31-' + String(n).padStart(8, '0'), id: 'holdvid' + String(n).padStart(4, '0'), start: 10, hit: 14, end: 40, whole: false, out: false, note: '한마디 ' + n, memo: '', shape: '', vertical: n % 2 === 0, videoTitle: '무대 영상 ' + n });

test('손가락을 멈췄다 떼어도 순간은 하나씩만 넘어간다', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE, realFeed: true }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const member = async (as) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }), p = await ctx.newPage();
    await p.goto(server.origin + '/auth/login?next=%2Fv51%2F&as=' + as, { waitUntil: 'load' }); await ready(p); return p;
  };
  const b = await member('subject-b');
  const key = await b.evaluate(async (moments) => (await account.save({ name: '공개 나무', skin: 'mind', moments })).key, Array.from({ length: 8 }, (_, i) => moment(i + 1)));
  await server.publish({ subjectId: 'subject-b', treeId: key, shareId: 'shareB' + 'B'.repeat(20) }); await b.context().close();

  const p = await member('subject-a'), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(server.origin + '/v51/reel', { waitUntil: 'load' }); await ready(p);
  await p.waitForFunction(() => typeof Reel === 'object' && !!Reel.now, null, { timeout: 20000 }); await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p), box = await p.locator('#rlRoll').boundingBox(), at = () => p.evaluate(() => Reel.list.indexOf(Reel.now));
  const touch = (type, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: box.x + box.width / 2, y }] });
  const swipe = async (d, hold) => {
    const from = box.y + box.height * (d > 0 ? .85 : .15), far = -d * box.height * .65;
    await touch('touchStart', from); for (let i = 1; i <= 8; i++) { await touch('touchMove', from + far * i / 8); await p.waitForTimeout(12); }
    if (hold) await p.waitForTimeout(hold);
    const held = await at(); await touch('touchEnd'); await p.waitForTimeout(1500); return [held, await at()];
  };
  for (const hold of [250, 600]) for (const d of [1, 1, 1, -1, -1, -1]) {
    const was = await at(), [held, now] = await swipe(d, hold);
    assert.equal(held, was, hold + 'ms 멈춘 동안에는 넘어가지 않는다'); assert.equal(now, was + d, hold + 'ms 멈췄다 떼면 하나만 넘어간다');
    const seen = await p.evaluate(() => [Reel.now.m.id, window.__yt.players.find((x) => !x.destroyed && document.getElementById('rlSlot').contains(x.iframe))?.video]);
    assert.equal(seen[1], seen[0], '틀린 영상이 나오지 않는다');
  }
  assert.deepEqual(errors, []);
});
