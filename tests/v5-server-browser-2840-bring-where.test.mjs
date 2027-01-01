// 북마크 가져오기: 새 폴더가 하나여도 담기 전에 "어떻게 담을까?"에서 트리 이름을 한 번 묻는다(디자인 11판, #3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, bringPage, giveFile, bookmarkFile, span, serverTrees, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
Down.show = true;

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 북마크 담을 곳 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 북마크 담을 곳 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

for (const width of [1366, 390]) test('북마크 가져오기 ' + width + ': 폴더 하나여도 담을 곳을 묻고, 적은 이름으로 트리가 만들어진다', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width });
  await giveFile(p, bookmarkFile('chrome', [[['251103 웃음'], ...span(1, 8)]]));
  await p.locator('#bring .brList .brItem').first().waitFor();
  assert.match((await p.locator('#bring .brGo').textContent()).trim(), /^8개 /);
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brNames input').waitFor();
  assert.equal(await p.locator('#bring .brWays').count(), 0, '방법이 하나뿐이면 고르는 줄이 없다');
  assert.equal((await p.locator('#bring .brTop h3').textContent()).trim(), '어떻게 담을까?');
  assert.equal(await p.locator('#bring .brNames input').inputValue(), '웃음');
  assert.equal((await p.locator('#bring .brGo').textContent()).trim(), '트리로 담기');
  assert.equal((await serverTrees(server)).length, 0, '이름을 묻기 전에는 아무것도 담기지 않는다');
  await p.locator('#bring .brNames input').fill('내 웃음 모음');
  await p.locator('#bring .brGo').click();
  await p.waitForURL(/\/tree\?t=/, { timeout: 30000 });      // 트리 하나에 다 담기면 그 트리로 바로 간다
  assert.deepEqual((await serverTrees(server)).map((x) => [x.title, x.moments.length]), [['내 웃음 모음', 8]]);
  assert.deepEqual(errors, []);
});
