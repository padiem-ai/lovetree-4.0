// #3135 담기를 다시 눌러도 순간 번호와 표는 그대로다. 댓글·답글은 성공할 때까지 같은 키를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, VIDEO, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 담기 다시 보내기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 담기 다시 보내기 시험을 건너뜀'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 180000 };
const UNSURE = '저장됐는지 확인하지 못했어요';
const FAIL = /담지 못했어요|저장 실패|다시 시도해 주세요/;

test('#3135 담기를 다시 누르면 같은 순간 번호이고, 공개 트리의 댓글·답글은 성공할 때까지 같은 키다', opts, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1280 });
  const p = dev.p;
  await dev.go('/v51/');
  await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });
  await p.evaluate((id) => account.save({ name: '다시 담는 트리', skin: 'mind', moments: [{ momentKey: 'seedKey00001', id, start: 0, hit: 0, end: 5, whole: false, out: false, note: '먼저', memo: '', shape: '', vertical: false, videoTitle: '먼저' }] }).then(() => Store.load()), VIDEO);

  const writes = [];
  let watch = false, failWrites = 0;
  await dev.ctx.route('**/api/workspace', async (route) => {
    const req = route.request();
    if (!watch || req.method() !== 'PATCH') return route.fallback();
    const body = req.postDataJSON();
    writes.push({ key: body.clientKey, ids: (body.trees?.upsert || []).flatMap((row) => (row.moments || []).map((m) => m.id)) });
    if (failWrites > 0) {
      failWrites -= 1;
      await new Promise((r) => setTimeout(r, 600));
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    }
    return route.fallback();
  });
  const said = [];
  let failSaid = 0, pauseSaid = true;
  const waitSaid = async (n) => {
    const start = Date.now();
    while (said.length < n) {
      if (Date.now() - start > 15000) throw new Error('댓글 요청 ' + n + '이 안 옴. 지금 ' + said.length);
      await new Promise((r) => setTimeout(r, 50));
    }
    await new Promise((r) => setTimeout(r, 150));
  };
  await dev.ctx.route('**/api/community/**/comments', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.fallback();
    said.push({ key: req.headers()['idempotency-key'], body: req.postDataJSON() });
    if (failSaid > 0) {
      failSaid -= 1;
      if (pauseSaid) { pauseSaid = false; await new Promise((r) => setTimeout(r, 500)); }
      return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    }
    return route.fallback();
  });

  await p.locator('#menu [data-do=add]').click();
  await p.locator('#composer').waitFor({ state: 'visible' });
  await p.locator('#person').fill('다시 담는 트리');
  await p.locator('#address').fill('https://www.youtube.com/watch?v=' + VIDEO);
  await p.waitForFunction(() => !document.getElementById('tap').disabled, null, { timeout: 30000 });
  await p.locator('#tap').click();
  await p.locator('#detail').waitFor({ state: 'visible' });
  const feel = p.locator('#capFeel button').first();
  if (await feel.count()) await feel.click();
  await p.locator('#memo').fill('같은 줄');
  watch = true;
  failWrites = 1;
  const firstReq = p.waitForRequest((req) => req.method() === 'PATCH' && req.url().includes('/api/workspace'));
  await p.locator('#save').click();
  await firstReq;
  const during = await p.evaluate(() => document.getElementById('toast')?.textContent || '');
  assert.equal(FAIL.test(during), false, '기다리는 동안 실패라고 말하지 않는다: ' + during);
  await p.waitForFunction((text) => (document.getElementById('toast')?.textContent || '').includes(text), UNSURE, { timeout: 10000 });
  assert.equal(await p.locator('#memo').inputValue(), '같은 줄', '못 담아도 쓰던 글이 남는다');
  await p.locator('#save').click();
  await p.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('담겼어요'), null, { timeout: 20000 });
  await p.locator('#tap').click();
  await p.locator('#detail').waitFor({ state: 'visible' });
  await p.locator('#memo').fill('다른 줄');
  await p.locator('#save').click();
  await p.waitForFunction(() => document.getElementById('detail').hidden, null, { timeout: 20000 });
  assert.equal(writes.length, 3, '담기 요청 수');
  const fresh = (row) => row.ids.filter((id) => id !== 'seedKey00001');
  assert.equal(writes[0].key, writes[1].key, '다시 누른 담기는 같은 표');
  assert.deepEqual(fresh(writes[0]), fresh(writes[1]), '다시 누른 담기는 같은 순간 번호');
  assert.notEqual(writes[2].key, writes[0].key, '글을 바꾸면 새 표');
  assert.ok(fresh(writes[2]).some((id) => !fresh(writes[1]).includes(id)), '글을 바꾸면 새 순간 번호');
  const memos = await p.evaluate(() => Store.trees.find((t) => t.name === '다시 담는 트리').moments.map((m) => m.memo));
  assert.equal(memos.filter((m) => m === '같은 줄').length, 1, '같은 줄은 하나');
  assert.equal(memos.filter((m) => m === '다른 줄').length, 1, '바꾼 글은 하나 더');
  watch = false;

  const treeKey = await p.evaluate(() => Store.trees.find((t) => t.name === '다시 담는 트리').key);
  await server.publish({ subjectId: 'subject-a', treeId: treeKey, shareId: 'share' + 'R'.repeat(20) });
  await p.setViewportSize({ width: 390, height: 844 });
  await dev.go('/v51/tree?t=' + encodeURIComponent(treeKey));
  await p.waitForFunction((k) => document.documentElement.classList.contains('up') && typeof TreePage === 'object' && TreePage.tree?.key === k && !document.getElementById('treePage').hidden, treeKey, { timeout: 20000 });
  const say = p.locator('#sayText');
  if (!(await say.isVisible())) {
    const flow = p.locator('#see [data-strip=flow]:visible, #letter [data-strip=flow]:visible, #say [data-strip=flow]:visible').first();
    if (await flow.count()) await flow.click();
  }
  await say.waitFor({ state: 'visible', timeout: 10000 });
  await p.locator('#sayText').fill('같은 댓글');
  failSaid = 1;
  const sayReq = p.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/comments'));
  await p.locator('#say button.yes').click();
  await sayReq;
  const sayDuring = await p.evaluate(() => document.getElementById('toast')?.textContent || '');
  assert.equal(FAIL.test(sayDuring), false, '댓글을 기다리는 동안: ' + sayDuring);
  await p.waitForFunction((text) => (document.getElementById('toast')?.textContent || '').includes(text), UNSURE, { timeout: 10000 });
  assert.equal(await p.locator('#sayText').inputValue(), '같은 댓글');
  failSaid = 1;
  await p.locator('#say button.yes').click();
  await waitSaid(2);
  assert.equal(said[0].key, said[1].key, '같은 댓글을 다시 보내면 같은 키');
  assert.equal(said[0].body.parentId, undefined);
  await p.locator('#sayText').fill('다른 댓글');
  failSaid = 1;
  await p.locator('#say button.yes').click();
  await waitSaid(3);
  assert.notEqual(said[2].key, said[0].key, '댓글을 고치면 새 키');
  assert.equal(said[2].body.body, '다른 댓글');
  await p.locator('#say button.yes').click();
  await p.waitForFunction(() => (document.getElementById('seeTalk')?.textContent || '').includes('1'), null, { timeout: 20000 });
  await p.locator('#seeTalk').click();
  await p.locator('.talkReplyOpen').click();
  await p.locator('.talkReplyForm textarea').fill('같은 답');
  failSaid = 1;
  await p.locator('.talkReplyForm button.yes').click();
  await p.waitForFunction((text) => (document.querySelector('.talkReplyForm .talkErr')?.textContent || '').includes(text), UNSURE, { timeout: 10000 });
  assert.equal(await p.locator('.talkReplyForm textarea').inputValue(), '같은 답');
  failSaid = 1;
  await p.locator('.talkReplyForm button.yes').click();
  await waitSaid(6);
  assert.equal(said[4].key, said[5].key, '같은 답글을 다시 보내면 같은 키');
  assert.ok(said[4].body.parentId, '답글은 부모를 가리킨다');
  assert.notEqual(said[4].key, said[3].key, '답글 키는 댓글 키와 다르다');
  await p.locator('.talkReplyForm textarea').fill('다른 답');
  failSaid = 1;
  await p.locator('.talkReplyForm button.yes').click();
  await waitSaid(7);
  assert.notEqual(said[6].key, said[4].key, '답글을 고치면 새 키');
  assert.equal(said[6].body.body, '다른 답');
  assert.deepEqual(dev.errors, []);
});
