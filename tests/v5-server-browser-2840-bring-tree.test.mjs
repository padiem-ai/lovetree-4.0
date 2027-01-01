// 북마크 가져오기: 트리 하나에 다 담기면 그 트리로 바로 가고, 둘 이상이면 다 담았어요 화면에서 고른다(디자인 11판, #3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, bringPage, giveFile, bookmarkFile, span, serverTrees, bringToSpace, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
Down.show = true;

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 북마크 다 담은 뒤 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 북마크 다 담은 뒤 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

for (const width of [1366, 390]) test('북마크 가져오기 ' + width + ': 트리 하나에 다 담기면 그 트리로 바로 가고, 이어 담으면 새 영상 수를 알린다, 둘이면 다 담았어요', { skip: REQUIRE ? false : skip, timeout: 200000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width });
  // 새 폴더 하나: 담을 곳을 거쳐 그 트리로 바로 간다
  await giveFile(p, bookmarkFile('chrome', [[['251103 웃음'], ...span(1, 8)]]));
  await p.locator('#bring .brGo').click(); await p.locator('#bring .brNames input').waitFor(); await p.locator('#bring .brGo').click();
  await p.waitForURL(/\/v51\/tree\?t=/, { timeout: 30000 });
  assert.equal(await p.evaluate(() => document.getElementById('bring').open), false, '창은 닫혀 있다');
  const [tree] = await serverTrees(server);
  assert.ok(p.url().endsWith(tree.id), '만들어진 그 트리로 갔다');
  // 같은 폴더에 셋을 더해 다시 넣으면 이어 담고, 그 트리로 가서 몇 개를 담았는지 알린다
  await bringToSpace(p);
  await giveFile(p, bookmarkFile('chrome', [[['251103 웃음'], ...span(1, 11)]]));
  await p.locator('#bring .brGo').click();
  await p.waitForURL(/\/v51\/tree\?t=/, { timeout: 30000 });
  await p.waitForFunction(() => /새 영상 3개를 담았어요/.test(document.body.innerText), null, { timeout: 10000 });
  assert.deepEqual((await serverTrees(server)).map((x) => x.moments.length), [11]);
  // 나눠 담아 트리가 둘이면: 다 담았어요 화면에서 고른다(묶음은 한 번에 하나만 고른다)
  await bringToSpace(p);
  await giveFile(p, bookmarkFile('chrome', [[['무대'], ...span(20, 60)]]));
  await p.locator('#bring .brGo').click(); await p.locator('#bring .brList').waitFor();      // 날짜가 두 해에 걸쳐 좋아한 해 화면을 먼저 지난다
  await p.locator('#bring .brGo').click(); await p.locator('#bring .brWays button').nth(1).click(); await p.locator('#bring .brPer button').first().click();
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brDone').waitFor({ timeout: 30000 });
  assert.equal(await p.locator('#bring .brCard').count(), 2);
  assert.deepEqual(errors, []);
});
