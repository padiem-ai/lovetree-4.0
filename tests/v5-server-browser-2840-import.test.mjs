// #2840 (2 연결) 러브트리 5 화면 시험 — 셸·홈 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, noThaiFont, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, auditHitOwners, launchV5BrowserWithYouTubeFake, bookmarkFile, span, bringAudit, bringPage } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';

// #3094: 여섯 말 × 세 너비에서 북마크의 모든 단계(놀이 파일이 길어져 이 짧은 파일에 둔다).
for (const width of [360, 390, 1366]) test('#3094 5.1 북마크 가져오기 ' + width + ': 여섯 말 모든 단계에서 칸이 화면 안에 있고 단추 글이 잘리지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, ctx, errors, go } = await bringPage(browser, server, { width });
  let cut = false;
  await ctx.route('**/api/workspace', (route) => route.request().method() === 'PATCH' && cut ? route.abort() : route.continue());
  for (const [turn, lang] of [...LANGS5, ...(width === 360 ? ['th'] : [])].entries()) {
    if (turn === 6) await noThaiFont(p);   // 마지막 한 번은 태국어 글꼴이 없는 기기로 본다
    const step = async (where) => assert.deepEqual([...await bringAudit(p), ...await p.evaluate(() => [...document.querySelectorAll('#bring button')].filter((b) => b.getClientRects().length && (b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 2)).map((b) => 'clip ' + b.className + ' ' + b.textContent.slice(0, 20)))], [], width + ' ' + lang + ' ' + turn + ' ' + where);
    await go('/v51/space?lang=' + lang);
    await p.waitForFunction((l) => Store.nick && Lang.now === l && !document.getElementById('space').hidden, lang);
    const head = await p.evaluate(() => { const b = document.getElementById('bringGo').getBoundingClientRect(), s = document.getElementById('space'); return [b.height >= 44, b.left < 0 || b.right > innerWidth, s.scrollWidth > s.clientWidth + 1]; });
    assert.deepEqual(head, [true, false, false], lang + ' ' + turn);
    await p.locator('#bringGo').click(); await step('파일 고르기');
    await p.locator('#bring input[type=file]').setInputFiles({ name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('no') });
    await p.locator('#bring .brWhy:not([hidden])').waitFor(); await step('읽지 못한 파일');
    const far = (a, b) => span(a, b).map((i) => i * 18 + turn + 1);   // 날짜가 여러 해에 걸치고, 말마다 다른 영상
    await p.locator('#bring input[type=file]').setInputFiles(bookmarkFile('chrome', [[['가장 좋아하는 무대 모음 이름이 아주 긴 폴더'], ...far(0, 11)], [['나'], ...far(12, 56)]]));
    await p.locator('#bring .brYears').waitFor(); await step('좋아한 해');
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brList').waitFor(); await step('고르기');
    for (let i = 0; i < 2; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click();
    await p.locator('#bring .brOpen').first().click(); await step('펼침');
    await p.locator('#bring .brGo').click();
    for (let i = 0; i < 3; i += 1) { await p.locator('#bring .brWays button').nth(i).click(); await step('방법 ' + i); }
    assert.equal(await p.locator('#bring .brPer button').count() > 1, true, lang + ' 나눠 담기 칸이 있다');
    await p.locator('#bring .brWays button').first().click();
    if (lang === 'th' || lang === 'ja') { cut = true; await p.locator('#bring .brGo').click(); await p.locator('#bring .brFacts').waitFor({ timeout: 30000 }); await step('멈춤'); cut = false; }
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brDone').waitFor({ timeout: 30000 }); await step('다 담음');
  }
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);   // 일부러 끊은 저장 요청의 기록만 뺀다
});
