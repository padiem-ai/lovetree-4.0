// 북마크 가져오기의 한국어 글이 디자인 11판과 같은지: 고르는 화면의 제목 · 속마음 단추 · 담을 곳 단추(#3376).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, bringPage, giveFile, bookmarkFile, span, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
Down.show = true;

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 북마크 글 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 북마크 글 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));

for (const width of [1366, 390]) test('북마크 가져오기 ' + width + ': 고르는 화면의 글이 11판과 같다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width });
  await giveFile(p, bookmarkFile('chrome', [[['251103 웃음'], ...span(1, 8)], [['무대'], ...span(20, 25)]]));
  await p.locator('#bring .brList .brItem').first().waitFor();
  assert.equal((await p.locator('#bring .brTop h3').textContent()).trim(), '무엇을 옮겨 올까요?', '제목');
  assert.equal((await p.locator('#bring .brWords').textContent()).trim(), '폴더 이름을 그날의 속마음으로 남기기', '속마음 단추');
  for (let i = 0; i < 2; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click();
  assert.equal((await p.locator('#bring .brGo').textContent()).trim(), '14개 담을 곳 고르기', '담을 곳 단추');
  assert.deepEqual(errors, []);
});
