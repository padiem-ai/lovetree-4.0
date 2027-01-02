// 5.1 에서 트리를 [나만 보기]로 바꿀 때 보낸 이야기책을 알리고 함께 닫는 것(처음에는 꺼짐).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, saveTree } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { serverState } from './helpers/v5-server-2840-share.mjs';

const BASE = '보낸 이야기책 2권은 따로 남아요. 받은 사람은 계속 볼 수 있어요.';
const ASK = '나만 보기로 바꾸면 지금까지 보낸 링크가 모두 닫혀요. 다시 공유하면 새 링크가 만들어져요.';
const MULTI = '여러 트리를 엮은 책을 닫으면 다른 트리의 순간도 함께 닫혀요.';
const POSTS = '따로 올린 놀이와 발견은 그대로 남아요.';

const post = (p, path, body) => p.evaluate(async ([path, body]) => {
  const r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
}, [path, body]);
const books = (p, key) => p.evaluate((k) => fetch('/api/v5/story-books?treeId=' + k).then((r) => r.json()).then((x) => x.books.length), key);

async function boot(t, { width = 1366, sent = 0, link = true, trees = 1 } = {}) {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width }), { p } = dev;
  const key = await saveTree(dev, { name: '닫기 시험 트리' });
  if (trees > 1) await saveTree(dev, { name: '둘째 트리' });
  for (let i = 0; i < sent; i += 1) assert.equal((await post(p, '/api/v5/story-books', { treeId: key })).status, 201);
  if (link) await server.publish({ treeId: key });
  const open = async () => {
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction((want) => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up') && document.getElementById('treeOpen').textContent !== want, link ? '나만 보기' : '', { timeout: 30000 });
  };
  const choosePrivate = async () => {
    // 휴대폰에서는 이 단추가 트리 메뉴 ⋯ 안의 줄에서 눌린다(그 줄도 이 단추를 누른다).
    await p.locator('#treeOpen').evaluate((b) => b.click());
    await p.locator('#treeRanges [data-range=private]').click();
    await p.waitForFunction(() => document.getElementById('ask').open, null, { timeout: 20000 });
  };
  const done = () => p.waitForFunction(() => document.getElementById('treeOpen').textContent === '나만 보기' && document.getElementById('treeOpen').getAttribute('aria-busy') === 'false', null, { timeout: 20000 });
  await open();
  return { server, dev, key, p, open, choosePrivate, done };
}

test('보낸 이야기책이 없으면 확인 창은 전과 같다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { dev, key, p, choosePrivate, done } = await boot(t);
  await choosePrivate();
  assert.equal(await p.locator('#askText').innerText(), ASK);
  assert.equal(await p.locator('#ask .askMore').count(), 0);
  await p.locator('#askYes').click();
  await done();
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
  assert.deepEqual(dev.errors, []);
});

test('보낸 이야기책: 처음에는 꺼져 있어 그대로 두고, 켜면 함께 닫는다(390·1366)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  for (const width of [390, 1366]) {
    for (const close of [false, true]) {
      const { dev, key, p, choosePrivate, done } = await boot(t, { width, sent: 2 });
      await choosePrivate();
      assert.deepEqual(await p.locator('#ask .askMore p').allInnerTexts(), [BASE]);
      const box = p.getByRole('checkbox', { name: '이야기책도 함께 닫기' });
      assert.equal(await box.isChecked(), false, '처음에는 꺼져 있다');
      const row = await p.locator('#ask .askMore label').boundingBox();
      assert.ok(row.height >= 44, width + ': 누름 칸 ' + row.height);
      if (process.env.LT_SHOT && close) await p.screenshot({ path: process.env.LT_SHOT + '/close-' + width + '.png' });
      if (close) await box.check();
      await p.locator('#askYes').click();
      await done();
      await p.waitForFunction(async ([k, n]) => (await fetch('/api/v5/story-books?treeId=' + k).then((r) => r.json())).books.length === n, [key, close ? 0 : 2], { timeout: 20000 });
      assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
      assert.deepEqual(dev.errors, []);
      await dev.ctx.close();
    }
  }
});

test('링크가 없어도 보낸 책이 있으면 알리고, 그만두면 아무것도 바꾸지 않는다 · 여러 트리와 공개 글 한 줄', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { dev, key, p, open, choosePrivate } = await boot(t, { sent: 2, trees: 2 });
  const moment = await p.evaluate(() => TreePage.tree.moments[0].momentKey);
  assert.equal((await post(p, '/api/v5/discoveries', { source: 'moment', treeId: key, momentId: moment, title: '따로 올린 글', visibility: 'public' })).status, 201);
  await open();
  await choosePrivate();
  assert.deepEqual(await p.locator('#ask .askMore p').allInnerTexts(), [BASE, MULTI, POSTS]);
  await p.getByRole('checkbox', { name: '이야기책도 함께 닫기' }).check();
  await p.locator('#askNo').click();
  assert.equal(await books(p, key), 2);
  assert.equal((await serverState(p, key)).active, 1, '링크도 그대로');
  assert.deepEqual(dev.errors, []);
});

test('일부를 못 닫으면 남은 권수를 말하고 [보낸 이야기책]으로 이끈다 · 나만 보기는 바뀐다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { dev, key, p, choosePrivate, done } = await boot(t, { sent: 2 });
  let failed = 0;
  await p.route('**/api/v5/story-books/*', (route) => route.request().method() === 'DELETE' && !failed++
    ? route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }) : route.fallback());
  await choosePrivate();
  await p.getByRole('checkbox', { name: '이야기책도 함께 닫기' }).check();
  await p.locator('#askYes').click();
  await done();
  await p.waitForFunction(() => document.getElementById('toast').textContent.startsWith('이야기책 1권을 닫지 못해 남아 있어요.'), null, { timeout: 20000 });
  assert.equal(await p.locator('#toast button').innerText(), '보낸 이야기책');
  assert.equal(await books(p, key), 1);
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
  assert.deepEqual(dev.errors, []);
});

test('책의 수를 못 읽으면 고르기 대신 [보낸 이야기책]으로 가는 길을 두고, 확인하면 나만 보기로 바뀐다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { dev, key, p, choosePrivate, done } = await boot(t, { sent: 1 });
  await p.route('**/api/v5/story-books?treeId=*', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }));
  await choosePrivate();
  assert.deepEqual(await p.locator('#ask .askMore p').allInnerTexts(), ['보낸 이야기책이 있다면 따로 남아요. 받은 사람은 계속 볼 수 있어요.']);
  assert.equal(await p.locator('#ask input[type=checkbox]').count(), 0);
  await p.locator('#ask .askMore button', { hasText: '보낸 이야기책' }).click();
  await p.waitForFunction(() => !document.getElementById('ask').open);
  await p.getByText('닫기 시험 트리').last().waitFor();
  assert.equal((await serverState(p, key)).active, 1, '길로 나가면 바꾸지 않는다');
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.getElementById('treeOpen').textContent !== '나만 보기', null, { timeout: 30000 });
  await choosePrivate();
  await p.locator('#askYes').click();
  await done();
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 });
  assert.deepEqual(dev.errors, []);
});
