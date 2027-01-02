// #2840 (2 연결) 러브트리 5 화면 시험 — 셸·홈 주제.
// 공통 준비(서버·화면 열기·공용 도움 함수)는 tests/helpers/v5-server-2840.mjs 에 있다.
// 원래 tests/v5-server-browser-2840.test.mjs 한 파일이던 시험을 CI 파일 시간 초과를 막기 위해 주제별로 옮겼다(시험 내용·기대값은 그대로).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, ROOT, SITE, VIDEO, REQUIRE, page, nick, device, LANGS5, hangulLeft, langPage, MOMENTS, saveTree, openTree, tightOn, PLAY7, arcade, playMe, skipTour, arcadeAudit, noThaiFont, F_MOMENTS, fOpenTree, fGuest, heroGuest, heroHead, V4, shapeAudit, V15, shapeAudit15, cupAudit, auditHitOwners, launchV5BrowserWithYouTubeFake, bookmarkFile, span, bringAudit, bringPage, Down } from './helpers/v5-server-2840.mjs';
import { validateState } from '../public/v41/domain.mjs';
import { chromium, skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { press51 } from './helpers/v5-server-2840-tree.mjs';
import { oldHome } from './helpers/v51-mine.mjs';
Down.show = true;      // 이 파일은 화면에서 내린 단추의 기능을 본다(코드는 그대로 있다)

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
    await p.locator('#spMore').click();
    const head = await p.evaluate(() => { const b = document.getElementById('bringGo').getBoundingClientRect(), s = document.getElementById('space'); return [b.height >= 44, b.left < 0 || b.right > innerWidth, s.scrollWidth > s.clientWidth + 1]; });
    assert.deepEqual(head, [true, false, false], lang + ' ' + turn);
    await p.locator('#bringGo').click(); await step('파일 고르기');
    await p.locator('#bring input[type=file]').setInputFiles({ name: 'x.html', mimeType: 'text/html', buffer: Buffer.from('no') });
    await p.locator('#bring .brWhy:not([hidden])').waitFor(); await step('읽지 못한 파일');
    const far = (a, b) => span(a, b).map((i) => i * 18 + turn + 1);   // 날짜가 여러 해에 걸치고, 말마다 다른 영상
    await p.locator('#bring input[type=file]').setInputFiles(bookmarkFile('chrome', [[['가장 좋아하는 무대 모음 이름이 아주 긴 폴더'], ...far(0, 11)], [['나'], ...far(12, 56)]]));
    await p.locator('#bring .brYears').waitFor(); await step('좋아한 해');
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brList').waitFor(); await step('고르기');
    for (let i = 0; i < 3; i += 1) await p.locator('#bring .brChk[aria-pressed=false]').first().click();      // 한 번에 하나: 누를 때마다 바뀌어, 45개 묶음이 남는다
    await p.locator('#bring .brOpen').first().click(); await step('펼침');
    await p.locator('#bring .brGo').click();
    for (let i = 0; i < 2; i += 1) { await p.locator('#bring .brWays button').nth(i).click(); await step('방법 ' + i); }
    assert.equal(await p.locator('#bring .brPer button').count() > 1, true, lang + ' 나눠 담기 칸이 있다');
    await p.locator('#bring .brPer button').first().click();      // 30개씩 나눠 담기: 트리가 둘이라 다 담았어요 화면이 남는다(트리 하나면 그 트리로 바로 간다)
    if (lang === 'th' || lang === 'ja') { cut = true; await p.locator('#bring .brGo').click(); await p.locator('#bring .brFacts').waitFor({ timeout: 30000 }); await step('멈춤'); cut = false; }
    await p.locator('#bring .brGo').click(); await p.locator('#bring .brDone').waitFor({ timeout: 30000 }); await step('다 담음');
  }
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);   // 일부러 끊은 저장 요청의 기록만 뺀다
});

// #3135 처음 온 사람처럼 눌러 보며 걸린 곳(이 짧은 파일에 둔다).
test('#3135 처음 온 사람: 유튜브가 아닌 글 · 빈 내 영상 · 공유가 트리를 공개로 바꿈 · 쓰던 날짜 메모지 · 판 단추(390·1366)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const width of [390, 1366]) {
    const as = width === 390 ? 'subject-a' : 'subject-b';
    const dev = await device(browser, server.origin, { width, as }), { p } = dev;
    await dev.go('/v51/');
    await p.waitForFunction(() => document.documentElement.classList.contains('up') && !!Store.nick, null, { timeout: 20000 });
    // 트리가 없는 홈: 맨 위의 칸에 바로 담는 단추가 있다.
    await oldHome(p); assert.deepEqual(await p.locator('#startCard button').allTextContents(), ['+ 담기'], width + ': 담기 칸');
    await p.locator('#startCard .yes').click();
    // 다른 사이트 주소: 치는 중에도 까닭을 말하고 Enter 뒤에도 같다(12판). 맞는 주소로 바꾸면 사라진다.
    const why = () => p.evaluate(() => (document.getElementById('videoError').checkVisibility() ? document.getElementById('videoWhy').textContent : ''));
    await p.locator('#address').fill('https://example.com/abc');
    assert.match(await why(), /유튜브와 틱톡 영상을 담을 수 있어요/, width + ': 치는 동안');
    await p.locator('#address').press('Enter');
    assert.match(await why(), /유튜브와 틱톡 영상을 담을 수 있어요/, width + ': Enter 뒤에도 알린다');
    await p.locator('#address').fill('https://youtu.be/' + VIDEO);
    assert.equal(await why(), '', width + ': 맞는 주소');
    await p.locator('#tap:not([disabled])').waitFor({ timeout: 8000 });
    await p.locator('#close').click();
    // #3135: 공유 창을 여는 것만으로는 공개로 바꾸지도 링크를 만들지도 않는다. 누르기 전에 공개된다는 것을 알린다.
    const key = await saveTree(dev, { skin: 'calendar', name: '공유 시험' });
    await dev.go('/v51/tree?t=' + encodeURIComponent(key));
    await p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
    assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('#homeTop .logo>a')).visibility), 'visible', width + ': 말풍선이 없는 화면은 글자 로고를 감추지 않는다');
    assert.equal(await p.locator('#treeOpen').textContent(), '나만 보기');
    const shareState = () => p.evaluate(async (k) => ({
      open: document.getElementById('treeOpen').textContent,
      pressed: document.getElementById('treeOpen').getAttribute('aria-pressed'),
      visibility: (await (await fetch('/api/trees/' + encodeURIComponent(k) + '/visibility')).json()).visibility,
      shares: ((await (await fetch('/api/shares')).json()).shares || []).filter((s) => s.treeId === k && s.status === 'active').length
    }), key);
    await p.locator('#treeSend').click();
    await p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy') && document.getElementById('sharePic').src.startsWith('data:'), null, { timeout: 20000 });
    assert.match(await p.locator('#shareOpenNote').innerText(), /링크로만 공유해요. 주소를 아는 사람은 누구나 볼 수 있어요/);
    await p.locator('#share [data-shut]').click();
    await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 8000 });
    assert.deepEqual(await shareState(), { open: '나만 보기', pressed: 'false', visibility: 'private', shares: 0 }, width + ': 창만 열고 닫으면 여전히 나만 보기이고 링크가 없다');
    await p.locator('#treeSend').click();
    await p.waitForFunction(() => document.getElementById('share').open && !document.getElementById('share').classList.contains('busy'), null, { timeout: 20000 });
    await p.locator('#share [data-share=link]').click();
    await p.waitForFunction(() => !!Share.shareId, null, { timeout: 10000 });
    await p.locator('#share [data-shut]').click();
    await p.waitForFunction(() => !document.getElementById('share').open, null, { timeout: 8000 });
    assert.deepEqual(await shareState(), { open: '링크로만 공유', pressed: 'true', visibility: 'public', shares: 1 }, width + ': [링크 복사]를 누르면 공개로 바뀌고 링크가 생긴다');
    // 날짜 메모지: 쓰는 동안 [메모지 붙이기]를 다시 눌러 쓰던 글을 잃지 않는다.
    await press51(p, '#seeBig');
    // 휴대폰의 달력(디자인 11판)은 빈 날을 눌러야 그날의 메모지 칸이 열린다
    if (width === 390) { await p.waitForFunction(() => document.getElementById('treeShape').lime?.el.classList.contains('ph11'), null, { timeout: 10000 }); await p.evaluate(() => document.getElementById('treeShape').lime.el.querySelector('.cmGrid button.cd:not(.has):not([tabindex])').click()); }
    await p.locator('#treeShape .dmAdd').click();
    if (width === 390) {
      await p.locator('#treeShape .dmInput').fill('처음 담은 날');
      assert.equal(await p.locator('#treeShape .dmAdd').isVisible(), false, width + ': 쓰는 동안 붙이기 단추는 없다');
      await p.locator('#treeShape .dmSave').click();
      await p.locator('#treeShape .dayMemo .stk p', { hasText: '처음 담은 날' }).waitFor({ timeout: 8000 });
    } else {      // 넓은 화면(확정 디자인): 메모지 위에 바로 쓴다. 단추는 그대로 있고, 다시 누르면 쓰던 글이 그대로 붙는다(쓰는 칸이 초점을 잃으며 저장된다)
      await p.keyboard.type('처음 담은 날');
      await p.locator('#treeShape .dmAdd').click();
      await p.locator('#treeShape .stk p', { hasText: '처음 담은 날' }).waitFor({ timeout: 8000 });
      // 여기서 Esc 를 누르지 않는다: 쓰는 칸은 이미 닫혀 있어 Esc 가 전체 보기를 닫고, 아래의 단추 확인이 그 닫힘과 앞뒤를 다투게 된다.
      assert.equal(await p.locator('#treeShape .stk.on').count(), 0, width + ': 쓰는 칸은 닫혀 있다');
      await p.waitForFunction(() => Object.values(TreePage.tree.looks?.dayNotes || {}).flat().some((x) => x.t === '처음 담은 날'), null, { timeout: 8000 });
      assert.equal(await p.evaluate(() => document.getElementById('treePage').classList.contains('bigStage')), true, width + ': 전체 보기 그대로다');
    }
    assert.equal(await p.locator('#treeShape .dmAdd').isVisible(), true, width + ': 저장하면 다시 보인다');
    assert.deepEqual(dev.errors, [], width + ': 화면 오류 0');
    await dev.ctx.close();
  }
});

test('#3135 탈퇴 대기 중에 다시 로그인하면 되살리는 창이 바로 열린다(390·1366, /v51/ 과 /v5/)', { skip: REQUIRE ? false : skip, timeout: 150000 }, async (t) => {
  const server = await startV5Server({ root: SITE });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [width, next] of [[390, '%2Fv51%2F'], [1366, '%2Fv51%2F'], [390, '%2Fv5%2F'], [1366, '%2Fv5%2F']]) {
    const { ctx, p, errors, go } = await page(browser, server.origin, { width });
    const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
    let pending = true, restored = 0;
    // 운영 서버(account-guard.js)처럼: 대기 중에는 계정 보기와 되살리기 말고는 모두 403 이다.
    await ctx.route((url) => url.pathname.startsWith('/api/'), (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/api/account/restore') { restored++; pending = false; return route.fulfill(json(200, { ok: true, restored: true })); }
      if (!pending || path.startsWith('/api/public/')) return route.continue();
      if (path === '/api/account') return route.fulfill(json(200, { ok: true, confirmKind: 'email', email: 'tester-a@example.test', deleted: false, pendingDeletion: true }));
      return route.fulfill(json(403, { error: { code: 'account_delete_pending', message: '탈퇴 대기 중이에요.' } }));
    });
    await go('/auth/login?next=' + next);
    await p.locator('#myWithdraw[open] #wdRestore').waitFor({ timeout: 15000 });
    assert.equal(new URL(p.url()).pathname, '/v51/', width + ' ' + next + ': 5.1 의 되살리기 화면으로 보낸다');
    assert.match(await p.locator('#myWithdraw').innerText(), /\[되살리기\]를 누르면 기록을 그대로 다시 쓸 수 있어요/);
    assert.equal(restored, 0, width + ': 누르기 전에는 되살리지 않는다');
    await p.locator('#wdRestore').click();
    await p.waitForFunction(() => document.getElementById('myWithdraw').innerText.includes('다시 돌아왔어요'), null, { timeout: 8000 });
    await p.locator('#wdDoneOk').click();
    await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a' && !document.getElementById('myWithdraw')?.open, null, { timeout: 15000 });
    assert.equal(restored, 1);
    assert.deepEqual(errors, [], width + ': 화면 오류 0');
    await ctx.close();
  }
});
