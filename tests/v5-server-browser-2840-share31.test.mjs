// #3376 공유 창의 모양과 글을 디자인 11판에 맞추고, 공개 단추 셋과 속마음이 새지 않는지 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device, saveTree } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { installStubs, serverState, openShare } from './helpers/v5-server-2840-share.mjs';

const SIZES = [1366, 390];
const MEMO = '나만보는속마음글';
const boot = async (t, extra = {}) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: extra.width || 1366 });
  const key = await saveTree(dev, { name: '공유 시험 트리', ...extra });
  await dev.go('/v51/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 30000 });
  await installStubs(dev.p);
  return { server, dev, key, p: dev.p };
};

test('#3376 공유 창: 단추 글과 간격이 디자인 11판과 같다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  for (const width of SIZES) {
    const { dev, p } = await boot(t, { width });
    await openShare(p);
    assert.deepEqual(await p.locator('#shareActs button span').allInnerTexts(), ['링크 복사', '카카오톡', '엑스', '텔레그램', '페이스북', '스레드', '라인', '이메일'], width + ': 보내는 곳');
    assert.deepEqual(await p.locator('#shareMore > button').evaluateAll((l) => l.filter((e) => e.getClientRects().length).map((e) => e.innerText.trim())), ['블로그에 붙이기', '이미지로 저장'], width + ': 아래 줄');
    assert.deepEqual(await p.locator('#shareBare button').allInnerTexts(), ['영상만', '속마음도 함께'], width + ': 속마음 고르개');
    const look = await p.evaluate(() => { const m = getComputedStyle(document.getElementById('shareMemo')), b = getComputedStyle(document.querySelector('#shareBare button')); return [m.gap, b.lineHeight]; });
    assert.deepEqual(look, ['10px', '18.9px'], width + ': 11판의 간격과 줄 높이');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});

test('#3376 공개 단추 셋: 처음에는 나만 보기이고, 고르기 전에는 공개되지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const { server, dev, key, p } = await boot(t);
  assert.equal(await p.locator('#treeOpen').innerText(), '나만 보기', '처음은 나만 보기');
  await p.locator('#treeOpen').click();
  await p.waitForFunction(() => document.getElementById('treeRanges').matches(':popover-open'));
  assert.deepEqual(await p.locator('#treeRanges button').allInnerTexts(), ['나만 보기', '링크로만 공유', '모두에게 공개'], '공개 단추 셋');
  assert.equal(await p.locator('#treeRanges [data-range=private]').getAttribute('aria-pressed'), 'true', '처음 고른 것은 나만 보기');
  assert.equal(await p.locator('#treeRangeHint').innerText(), '주소를 아는 사람은 누구나 볼 수 있어요');
  await p.keyboard.press('Escape');
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 }, '처음에는 나만 보기');
  // 공유 창을 열고 링크를 만들어도, 사람이 [모두에게 공개]를 고르기 전에는 둘러보기에 나오지 않는다
  await openShare(p);
  assert.deepEqual(await serverState(p, key), { visibility: 'private', active: 0 }, '창을 여는 것만으로는 링크도 공개도 없다');
  await p.locator('#share [data-share=link]').click();
  await p.waitForFunction(() => /\/t\//.test(window.__copy), null, { timeout: 20000 });
  assert.equal((await p.request.get(server.origin + '/api/trees/' + key + '/discover').then((r) => r.json())).discover, false, '링크만으로는 둘러보기에 안 보인다');
  assert.equal(await p.locator('#treeOpen').innerText(), '링크로만 공유', '링크만 생겼다');
  // 사람이 고르면 그때 공개된다
  await p.keyboard.press('Escape');
  await p.locator('#treeOpen').click();
  await p.waitForFunction(() => document.getElementById('treeRanges').matches(':popover-open'));
  await p.locator('#treeRanges [data-range=public]').click();
  // 처음 공개할 때는 11판처럼 한 번 묻는다: 그 창에서 [공개하기]를 눌러야 공개된다
  await p.locator('dialog.tbAsk').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('dialog.tbAsk > b').innerText(), '모두에게 공개할까요?');
  assert.equal(await p.locator('dialog.tbAsk').innerText().then((t) => t.includes('속마음은 나만 봐요.')), true, '속마음은 따로라고 알린다');
  await p.locator('dialog.tbAsk .yes', { hasText: '공개하기' }).click();
  await p.waitForFunction(() => document.getElementById('treeOpen').innerText === '모두에게 공개', null, { timeout: 15000 });
  await p.waitForFunction(async (k) => (await fetch('/api/trees/' + k + '/discover').then((r) => r.json())).discover === true, key, { timeout: 15000 });
  assert.deepEqual(await serverState(p, key), { visibility: 'public', active: 1 });
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});

test('#3376 나만 보는 속마음은 공유한 화면에 나오지 않는다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  for (const width of SIZES) {
    const { dev, p } = await boot(t, { width, memo: MEMO });
    assert.ok(await p.evaluate(() => TreePage.tree.moments.some((m) => m.memo)), width + ': 트리에는 속마음이 있다');
    await openShare(p);
    assert.equal(await p.locator('#shareBare [value=bare]').getAttribute('aria-pressed'), 'true', width + ': 처음은 속마음 빼기');
    assert.equal(await p.locator('#shareBare [value=memo]').getAttribute('aria-pressed'), 'false');
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => /\/t\/[\w-]+/.test(window.__copy), null, { timeout: 20000 });
    const id = /\/t\/([\w-]+)/.exec(await p.evaluate(() => window.__copy))[1];
    const got = await p.evaluate(async (id) => { const a = await fetch('/api/public/shares/' + id).then((r) => r.text()), b = await fetch('/t/' + id).then((r) => r.text()); return [a, b]; }, id);
    assert.equal(got[0].includes(MEMO), false, width + ': 공유 자료에 속마음이 없다');
    assert.equal(got[1].includes(MEMO), false, width + ': 받은 화면에도 속마음이 없다');
    assert.ok(got[0].includes('공유 시험 트리') || got[1].includes('공유 시험 트리'), width + ': 트리는 그대로 간다');
    assert.deepEqual(dev.errors, []);
    await dev.ctx.close();
  }
});
