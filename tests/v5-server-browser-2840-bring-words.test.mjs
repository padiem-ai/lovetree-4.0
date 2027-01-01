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
  assert.equal((await p.locator('#bring .brTop p').textContent()).trim(), '사람이나 주제 하나를 골라요. 몇백 개여도 통째로 담겨요', '부제');
  assert.equal((await p.locator('#bring .brOnly').textContent()).trim(), '한 번에 하나씩 옮겨요. 다 옮기면 다음 것을 고르면 돼요', '안내 줄');
  const chk = (n) => p.locator('#bring .brItem', { has: p.locator('.brTxt b', { hasText: n }) }).locator('.brChk');
  await chk('웃음').click(); await chk('무대').click();
  assert.equal(await p.locator('#bring .brChk[aria-pressed=true]').count(), 1, '한 번에 하나만');
  assert.equal(await chk('무대').getAttribute('aria-pressed'), 'true', '나중에 고른 것');
  await p.getByText('하나만 담을 수 있어서 ‘무대’로 바꿨어요').waitFor();
  assert.equal((await p.locator('#bring .brGo').textContent()).trim(), '6개 담을 곳 고르기', '담을 곳 단추');
  // 펼친 묶음의 사진을 눌러도 먼저 고른 것은 풀린다
  await p.locator('#bring .brOpen', { hasText: '웃음' }).click();
  await p.locator('#bring .brTiles button, #bring .brRow > button').first().click();
  assert.equal(await chk('무대').getAttribute('aria-pressed'), 'false');
  assert.equal(await chk('웃음').getAttribute('aria-pressed'), 'mixed');
  assert.deepEqual(errors, []);
});
