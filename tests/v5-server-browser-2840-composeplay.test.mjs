// #3379 3: 담기 창의 [바로 재생] 켜고 끄기. 처음은 켜짐이고, 고른 것은 기기에 남으며,
// 꺼 두면 유튜브와 틱톡 모두 불러와 멈춰 있고 누르면 재생한다. [이 부분만] · [영상 전체]는 재생하지 않아도 된다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, VIDEO, device } from './helpers/v5-server-2840.mjs';
import { launchBrowser, skip } from './helpers/v5-server-2840-browser.mjs';
import { TT, ttUrl, installTikTokFake } from './helpers/tiktok-fake-791.mjs';

const SKIP = (timeout) => ({ skip: REQUIRE ? false : skip, timeout });
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const THUMB = 'https://p16-sign.tiktokcdn-us.com/';
const until = (p, fn, arg = null, timeout = 12000) => p.waitForFunction(fn, arg, { timeout });
const paste = async (p, url) => { await p.locator('#address').fill(url); await p.locator('#address').press('Enter'); };

// [바로 재생]을 켜고 끄는 단추는 디자인 11판에 없어 화면에서 뺐다. 켜고 끄는 코드는 남겨 두었으므로, 단추를 놓고 창을 처음 열어 전과 같이 본다.
const withSwitch = (p) => p.evaluate(() => { if (document.getElementById('autoPlay51')) return; const b = document.createElement('button'); b.id = 'autoPlay51'; b.type = 'button'; b.setAttribute('role', 'switch'); b.textContent = '바로 재생'; document.getElementById('urlBox').after(b); });
async function open(t, width = 1366) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const d = await device(browser, server.origin, { width });
  await d.go('/v51/space');
  await until(d.p, () => document.documentElement.classList.contains('up') && typeof Composer === 'object' && !!Store.nick);
  assert.equal(await d.p.locator('#autoPlay51').count(), 0, '화면에는 단추가 없다'); await withSwitch(d.p);
  await d.p.evaluate(() => Composer.open());
  await d.p.locator('#composer:not([hidden]) #address').waitFor();
  return { server, browser, d, p: d.p };
}

test('#3379 담기의 바로 재생: 처음은 켜짐, 끄면 기기에 남고, 꺼 두면 유튜브는 멈춰 있다가 누르면 재생하며 이 부분만 · 영상 전체를 고를 수 있다', SKIP(90000), async (t) => {
  const { d, p } = await open(t, 1366);
  const sw = p.locator('#autoPlay51');
  assert.equal(await sw.isVisible(), true, '바로 재생 켜고 끄기가 주소 칸 가까이에 보인다');
  assert.equal((await sw.innerText()).trim(), '바로 재생');
  assert.equal(await sw.getAttribute('role'), 'switch');
  assert.equal(await sw.getAttribute('aria-checked'), 'true', '처음 값은 바로 재생');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.composePlay')), null, '켠 채로 두면 따로 적지 않는다');

  // 처음 값: 주소를 넣으면 바로 재생한다
  await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO);
  await until(p, () => decks[0].ready && decks[0].state === 1 && decks[0].time > 0.15);
  // 끄면 지금 보던 영상도 멈추고, 기기에 적는다
  await sw.click();
  assert.equal(await sw.getAttribute('aria-checked'), 'false');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.composePlay')), '0', '끈 것을 이 기기에 기억한다');
  await until(p, () => decks[0].state !== 1);
  const still = await p.evaluate(() => ({ t: decks[0].time, ready: decks[0].ready }));
  await p.waitForTimeout(350);
  assert.equal(await p.evaluate(() => decks[0].time), still.t, '끈 뒤에는 시간이 흐르지 않는다');

  // 창을 닫았다 다시 열어도 끈 값이 남는다
  await p.evaluate(() => Composer.shut());
  await p.evaluate(() => Composer.open());
  await p.locator('#composer:not([hidden]) #autoPlay51').waitFor();
  assert.equal(await p.locator('#autoPlay51').getAttribute('aria-checked'), 'false', '다시 열어도 끈 채로');

  // 꺼 두면 불러오되 멈춰 있고, 누르면 재생한다
  await paste(p, 'https://www.youtube.com/watch?v=' + VIDEO);
  await until(p, () => decks[0].ready && !!document.querySelector('#screen iframe'));
  await p.waitForTimeout(350);
  const parked = await p.evaluate(() => ({ state: decks[0].state, t: decks[0].time, iframe: !!document.querySelector('#screen iframe') }));
  assert.equal(parked.iframe, true, '영상은 불러온다');
  assert.notEqual(parked.state, 1, '재생하지 않고 멈춰 있다');
  assert.ok(parked.t < 0.05, '처음 자리에 멈춰 있다: ' + parked.t);
  // [이 부분만] · [영상 전체]는 재생하지 않아도 고를 수 있다
  await until(p, () => !document.getElementById('tap').disabled && !document.getElementById('whole').disabled);
  const beforePick = await p.evaluate(() => decks[0].state);
  await p.locator('#tap').click();
  await p.locator('#cut').waitFor();
  assert.equal(await p.evaluate(() => decks[0].state), beforePick, '이 부분만을 눌러도 영상은 재생하지 않는다');
  assert.equal(await p.evaluate(() => draft.duration > 0 && draft.end > draft.start), true);
  await p.locator('#undo').click();
  await until(p, () => document.getElementById('detail').hidden);
  await p.locator('#whole').click();
  await until(p, () => !document.getElementById('detail').hidden);
  assert.equal(await p.evaluate(() => draft.whole === true && draft.end === draft.duration), true, '영상 전체를 고를 수 있다');
  assert.equal(await p.evaluate(() => decks[0].state), beforePick, '영상 전체를 눌러도 재생하지 않는다');
  await p.locator('#undo').click();
  await until(p, () => document.getElementById('detail').hidden);
  // 우리 재생 단추를 누르면 재생한다
  await p.evaluate(() => document.getElementById('composePlay').click());
  await until(p, () => decks[0].state === 1 && decks[0].time > 0.15);
  assert.equal(await p.locator('#autoPlay51').getAttribute('aria-checked'), 'false', '재생해도 바로 재생 설정은 그대로 꺼짐');

  // 다시 켜면 다음 영상부터 바로 재생한다
  await p.locator('#autoPlay51').click();
  assert.equal(await p.locator('#autoPlay51').getAttribute('aria-checked'), 'true');
  assert.equal(await p.evaluate(() => localStorage.getItem('lt72.composePlay')), '1');
  assert.deepEqual(d.errors, []);
});

test('#3379 담기의 바로 재생: 꺼 두면 틱톡도 불러와 멈춰 있고 누르면 재생한다', SKIP(90000), async (t) => {
  const { d, p } = await open(t, 390);
  await installTikTokFake(d.ctx, PNG);
  await d.ctx.route('**/api/tiktok/oembed?**', (route) => {
    const url = new URL(route.request().url()).searchParams.get('url');
    const id = /video\/(\d{19})/.exec(url)?.[1];
    if (!id) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":{"code":"tiktok_not_found"}}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, title: '틱톡 무대 ' + Number(id.slice(-4)), authorName: 'artist', thumbnailUrl: THUMB + id + '.jpg', canonicalUrl: ttUrl(id) }) });
  });
  await p.locator('#autoPlay51').click();
  assert.equal(await p.locator('#autoPlay51').getAttribute('aria-checked'), 'false');
  await paste(p, ttUrl(TT(1)));
  await until(p, (id) => !!document.querySelector('#screen iframe') && decks[0].el.querySelector('iframe')?.src.includes(id), TT(1));
  // 재생기 준비와 시작 위치(0초)가 정해질 때까지 기다린 뒤에도 멈춰 있어야 한다
  await until(p, () => decks[0].duration > 0);
  await p.waitForTimeout(450);
  const parked = await p.evaluate(() => ({ state: decks[0].state, t: decks[0].time }));
  assert.notEqual(parked.state, 1, '틱톡도 재생하지 않고 멈춰 있다');
  assert.ok(parked.t < 0.05, '틱톡도 처음 자리에 멈춰 있다: ' + parked.t);
  await until(p, () => !document.getElementById('tap').disabled && !document.getElementById('whole').disabled);
  // 누르면 재생한다
  await p.evaluate(() => document.getElementById('composePlay').click());
  await until(p, () => decks[0].state === 1);
  await until(p, () => decks[0].time > 0.15);
  assert.equal(await p.evaluate(() => decks[0].state), 1, '누르면 틱톡이 재생한다');
  assert.deepEqual(d.errors, []);
});
