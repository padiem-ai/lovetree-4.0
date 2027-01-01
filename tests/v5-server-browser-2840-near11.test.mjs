// #3376 따라 하기 칸의 글과 단추를 디자인 11판에 맞춘다: 제목 · 설명 그대로, 단추 둘(춤추러 가기 · 안무 담기), 누르면 가는 곳.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor } from './helpers/v51-vip.mjs';
import { readFileSync } from 'node:fs';

const WORDS = readFileSync(new URL('../public/v51/limone/near-words.js', import.meta.url), 'utf8');
const play = async (p, origin) => {
  await p.goto(origin + '/v51/play?c=cam', { waitUntil: 'load' });
  await p.locator('.nrTabs button').nth(2).click();
  await p.locator('.nrStage').waitFor();
  await p.evaluate(() => localStorage.setItem('lt72.nearBot0', '1'));
  await p.waitForTimeout(300);
};

test('#3376 따라 하기: 11판의 제목과 설명이 그대로 나온다', opts(120000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const [width, height] of [[1366, 900], [390, 844]]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width, height });
    await play(p, origin);
    assert.equal(await p.locator('.nrFoot .nrName b').innerText(), '최애의 춤을, 링크 하나로 내 곁에', width + ' 제목');
    assert.equal(await p.locator('.nrFoot .nrName span').innerText(), '마음이 움직였던 그 춤, 붙여넣으면 이제 같이 출 수 있어요', width + ' 설명');
    assert.deepEqual(await p.locator('.nrFoot .nrAct button').allInnerTexts(), ['춤추러 가기', '안무 담기'], width + ' 단추 차례');
    assert.equal(await p.locator('.nrStage').getAttribute('aria-label'), '춤추러 들어가기');
    assert.match(WORDS, /danceAdd:'안무 담기'/);
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});

test('#3376 따라 하기: 단추를 누르면 11판과 같은 곳으로 간다', opts(120000), async (t) => {
  const { browser, origin } = await start(t, { noTables: true });
  for (const [nth, path] of [[0, '/v51/dance/'], [1, '/v51/dance/?add=1']]) {
    const { ctx, p, errors } = await visitor(browser, origin, { width: 1366, height: 900 });
    await play(p, origin);
    await p.locator('.nrFoot .nrAct button').nth(nth).click();
    await p.waitForURL((u) => u.pathname + u.search === path, { waitUntil: 'commit', timeout: 30000 });
    assert.equal(await p.evaluate(() => sessionStorage.getItem('lt72.vipFrom')), '/v51/play?c=cam');
    assert.deepEqual(errors, []);
    await ctx.close();
  }
});
