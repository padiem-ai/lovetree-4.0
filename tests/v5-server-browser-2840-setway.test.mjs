// #3376 나의 공간의 [⋯]를 내린 뒤의 길(설정의 [안전]) · 폴더 안의 트리 · 쓸 때 받는 이야기책과 재생목록 담기(later.js)
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #3376 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #3376 화면 시험을 건너뜀'; }
const SKIP = { skip: REQUIRE ? false : skip, timeout: 120000 };
const begin = async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  return { server, browser };
};
const space = async (dev) => { await dev.go('/v51/space'); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 }); await dev.p.locator('#spMe').waitFor(); };
const trees = (p, names) => p.evaluate(async ([V, names]) => { for (const name of names) await account.save({ name, skin: 'mind', moments: [1, 2].map((i) => ({ momentKey: newKey(), id: V, start: i, hit: i + 1, end: i + 4, whole: false, out: false, note: name + i, memo: '', shape: '', vertical: false, videoTitle: '영상' })) }); await Store.load(); }, [VIDEO, names]);
// 길면 장으로 나뉘므로 그 줄이 있는 장까지 넘긴다
const safe = async (p) => { await p.evaluate(() => Mine.open('set9')); await p.locator('#mine[open] .mnMore').first().waitFor(); };
const row = (p, text) => p.locator('#mine .mnLi', { hasText: text });
const press = async (p, text) => { const r = row(p, text); await r.waitFor({ state: 'attached' }); for (let i = 0; i < 6 && !await r.isVisible(); i++) await p.locator('#mine .mnFoot .mnNext').click(); await r.click({ timeout: 5000 }); };

test('#3376 설정의 [안전]: 보낸 이야기책은 늘 있고, 내 재생목록은 만들어 둔 회원에게만 나오며, 둘 다 있던 창을 연다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev; await space(dev); await trees(p, ['첫 트리']); await space(dev);
    assert.equal(await p.locator('#spMore').isVisible(), false, '나의 공간의 [⋯]는 화면에 없다');
    await safe(p); await row(p, '보낸 이야기책').waitFor({ state: 'attached' }); await p.waitForTimeout(500); assert.equal(await row(p, '내 재생목록').count(), 0, width + ': 만들어 둔 것이 없으면 줄도 없다');
    await press(p, '보낸 이야기책'); await p.locator('#storyMake[open]').waitFor({ timeout: 15000 }); assert.equal(await p.locator('#smTitle').innerText(), '보낸 이야기책'); await p.keyboard.press('Escape');
    await p.evaluate(async () => { const { create } = await import('/v51/playlist-model.mjs'); await account.changePlaylists(create({ id: 'list-way-1', name: '밤에 보는 것', moments: [Store.trees[0].moments[0].momentKey] })); });
    await safe(p); await press(p, '내 재생목록'); await p.locator('#plBox[open] .plRow').waitFor({ timeout: 15000 }); assert.equal(await p.locator('#plBox .plRow .sbName').innerText(), '밤에 보는 것'); await p.keyboard.press('Escape');
    const words = await (await safe(p), p.locator('#mine .mnMore .mnLi').allTextContents()); assert.equal(words.filter((x) => /보낸 이야기책|내 재생목록|최근 삭제/.test(x)).length, 3, '한 번씩만 있다');
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 폴더를 만들어 둔 회원: [⋯]가 없어도 폴더 줄이 있고, 폴더 안의 트리는 [전체]에도 폴더에도 나온다', SKIP, async (t) => {
  const { server, browser } = await begin(t);
  for (const width of [1366, 390]) {
    const dev = await device(browser, server.origin, { width, as: width === 390 ? 'subject-b' : 'subject-a' }), { p } = dev; await space(dev); await trees(p, ['가', '나', '다']);
    await p.evaluate(() => localStorage.setItem('lt72.folders.' + (ServerApi.subject() || Store.nick), JSON.stringify([{ id: 'f1', name: '모아 둔 것', keys: Store.trees.filter((t) => t.name !== '나').map((t) => t.key) }]))); await space(dev);
    const names = () => p.locator('#plots .plot[data-key] > strong').allTextContents().then((x) => x.sort());
    assert.deepEqual(await p.locator('.spFolders button').allTextContents(), ['전체', '모아 둔 것']); assert.deepEqual(await names(), ['가', '나', '다'], width + ': 처음에는 모두 보인다');
    await p.locator('.spFolders button').nth(1).click(); assert.deepEqual(await names(), ['가', '다']); assert.equal(await p.locator('.spActs .line').first().isVisible(), true, '트리를 넣고 빼는 단추');
    await p.locator('.spFolders button').first().click(); assert.deepEqual(await names(), ['가', '나', '다']);
    assert.deepEqual(dev.errors, []); await dev.ctx.close();
  }
});

test('#3376 쓸 때 받기: 화면이 서기 전에는 받지 않고, 못 받으면 알린 뒤 다시 누르면 열리며, 받는 사이에 떠나면 열리지 않는다', SKIP, async (t) => {
  const { server, browser } = await begin(t), dev = await device(browser, server.origin, { width: 1366 }), { p } = dev; await space(dev); await trees(p, ['첫 트리', '둘째 트리']);
  const got = [], late = /\/v51\/(?:_[0-9a-f]{8}\.)?(storybook|playlist-import)\.js$/; let block = true, hold = null; await p.goto('about:blank');      // 앞 화면이 미리 받던 것은 세지 않는다
  await p.route(late, async (r) => { const upNow = await p.evaluate(() => document.documentElement.classList.contains('up')).catch(() => false); got.push(upNow); if (hold) await hold; return block ? r.abort() : r.fallback(); });
  await space(dev); await p.waitForTimeout(2500); assert.ok(got.length >= 2 && got.every(Boolean), '화면이 선 뒤에만 받는다 ' + got);
  // 미리 받기에 실패했어도 누르면 다시 받는다
  await p.evaluate(() => Storybook.weave()); await p.locator('#toast', { hasText: /다시/ }).waitFor({ timeout: 8000 }); assert.equal(await p.locator('#storyRead').count(), 0);
  block = false; let free; hold = new Promise((ok) => { free = ok; });
  await p.evaluate(() => { void Storybook.weave(); LT.go('/trees'); }); await p.waitForFunction(() => location.pathname === '/v51/trees'); free(); hold = null; await p.waitForTimeout(1500); assert.equal(await p.locator('#storyRead[open], #storyMake[open]').count(), 0, '받는 사이에 떠났으면 열리지 않는다');
  // 받는 사이에 같은 화면이 다시 그려져도(회원 확인 · 새 소식) 누른 것은 열린다
  hold = new Promise((ok) => { free = ok; }); await space(dev); await p.evaluate(() => { void Storybook.sent(); Storybook.drop(); }); free(); hold = null; await p.locator('#storyMake[open]').waitFor({ timeout: 15000 }); assert.equal(await p.locator('#smTitle').innerText(), '보낸 이야기책'); await p.keyboard.press('Escape');
  await p.evaluate(() => void Storybook.weave()); await p.locator('#storyRead[open] .st-cover').waitFor({ timeout: 15000 }); await p.keyboard.press('Escape');
  await p.evaluate(() => document.getElementById('listGo').click()); await p.locator('#playlistImport[open] #pliUrl').waitFor({ timeout: 15000 });
});
