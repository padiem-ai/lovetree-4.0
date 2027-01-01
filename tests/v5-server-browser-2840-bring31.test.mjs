// bring31: 북마크 가져오기 창에서 크롬·엣지·파이어폭스·사파리 안내를 한 칸에 겹쳐 두고
// 고른 것만 보이게 했을 때, 네 단추를 바꿔 눌러도 창 높이와 아래 단추 자리가 1px도 움직이지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { startV5Server, SITE, REQUIRE, page, device, bringPage, bringAudit, bookmarkFile, bringId, span, launchV5BrowserWithYouTubeFake, Down } from './helpers/v5-server-2840.mjs';
Down.show = true;      // #bringGo 가 든 [⋯] 더 보기 단추를 켠다(기존 북마크 시험과 같다)

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 bring31 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 bring31 화면 시험을 건너뜀'; }
const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
const SIZES = [[1366, 900], [390, 844], [360, 640]];
const KEYS = [
  ['br_how1', 'br_how2', 'br_how3'],
  ['br_edge1', 'br_edge2', 'br_how3'],
  ['br_ff1', 'br_ff2', 'br_how3'],
  ['br_safari1', 'br_safari2', 'br_safari3']
];
const openBring = async (p) => {
  await p.evaluate(() => document.getElementById('spMore').focus());
  await p.keyboard.press('Enter');
  await p.locator('#bringGo').waitFor({ state: 'visible', timeout: 10000 });
  await p.locator('#bringGo').click();
  await p.locator('#bring :is(.brTabs,.brPhone)').first().waitFor({ timeout: 10000 });      // 휴대폰(손가락 기기)은 11판처럼 폰에서 되는 길만 보여 준다
  await p.evaluate(() => document.fonts.ready);
};
// 창 높이(#bring)와 아래 단추(.brMany) 자리, 안내 칸(.brGuide) 자리를 함께 잰다.
const geom = (p) => p.evaluate(() => {
  const box = document.getElementById('bring'), guide = box.querySelector('.brGuide'), many = box.querySelector('.brMany'), tabs = box.querySelector('.brTabs');
  const r = (e) => { const q = e.getBoundingClientRect(); return { top: +q.top.toFixed(2), height: +q.height.toFixed(2), bottom: +q.bottom.toFixed(2) }; };
  return { box: r(box), guide: r(guide), tabs: r(tabs), many: r(many) };
});
const frame = (p) => p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

test('bring31 네 브라우저 안내 한 칸: 1366x900·390x844·360x640 에서 네 단추를 차례로 눌러도 창 높이·아래 단추 자리 0px, 안 보이는 안내는 화면 읽기 도구에 0, 우리 번역 글 그대로', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  for (const [w, h] of SIZES) {
    const dev = await device(browser, server.origin, { width: w });
    await dev.p.setViewportSize({ width: w, height: h });
    const { p } = dev;
    p.on('console', (m) => { if (m.type() === 'error') dev.errors.push('console ' + m.text()); });
    await dev.go('/v51/space');
    await p.waitForFunction(() => Store.nick && !document.getElementById('space').hidden);
    await openBring(p);
    if (await p.locator('#bring .brPhone').count()) {
      assert.equal(await p.locator('#bring .brTabs').count(), 0, w + 'x' + h + ': 휴대폰에는 브라우저 안내 단추를 두지 않는다');
      assert.deepEqual(await bringAudit(p), [], w + 'x' + h + ': 휴대폰 화면 44px·넘침 0');
      assert.deepEqual(dev.errors, [], w + 'x' + h + ': 콘솔 오류 0');
      await dev.ctx.close(); continue;
    }
    const shots = [], lens = [];
    for (let i = 0; i < 4; i += 1) {
      await p.locator('#bring .brTabs button').nth(i).click();
      await frame(p);
      shots.push(await geom(p));
      // 고른 안내만 보이고, 나머지는 화면 읽기 도구(aria-hidden + visibility)에서도 사라진다.
      const a11y = await p.locator('#bring .brHows').getByRole('listitem').count();
      lens.push(await p.evaluate((a11y) => {
        const hows = [...document.querySelectorAll('#bring .brHows>.brHow')];
        return {
          n: hows.length,
          on: hows.map((o) => o.classList.contains('on')),
          hidden: hows.map((o) => o.getAttribute('aria-hidden')),
          vis: hows.map((o) => getComputedStyle(o).visibility),
          li: hows.map((o) => [...o.querySelectorAll('li')].map((n) => n.textContent)),
          pressed: [...document.querySelectorAll('#bring .brTabs button')].map((b) => b.getAttribute('aria-pressed')),
          text: document.querySelector('#bring .brHows').innerText, a11y
        };
      }, a11y));
    }
    // 첫 단추로 돌아와도 처음 자리와 같다.
    await p.locator('#bring .brTabs button').first().click();
    await frame(p);
    shots.push(await geom(p));
    for (const [name] of Object.entries(shots[0])) for (const key of ['top', 'height', 'bottom']) {
      const moved = shots.map((s) => s[name][key]), first = moved[0];
      assert.ok(moved.every((v) => v === first), w + 'x' + h + ' ' + name + '.' + key + ' 가 움직였다: ' + JSON.stringify(moved));
    }
    for (let i = 0; i < 4; i += 1) {
      const seen = lens[i];
      assert.equal(seen.n, 4, w + 'x' + h + ': 네 안내가 한 칸에 겹쳐 있다');
      assert.deepEqual(seen.on, [i === 0, i === 1, i === 2, i === 3], w + 'x' + h + ': 고른 것만 on');
      assert.deepEqual(seen.hidden, ['false', 'true', 'true', 'true'].map((v, k) => String(k !== i)), w + 'x' + h + ': 안 보이는 안내는 aria-hidden');
      assert.deepEqual(seen.vis, ['visible', 'hidden', 'hidden', 'hidden'].map((v, k) => (k === i ? 'visible' : 'hidden')), w + 'x' + h + ': 안 보이는 안내는 visibility:hidden');
      assert.deepEqual(seen.pressed, ['true', 'false', 'false', 'false'].map((v, k) => String(k === i)), w + 'x' + h + ': 누른 단추만 aria-pressed');
      const want = await p.evaluate((keys) => keys.map((k) => T(k)), KEYS[i]);
      assert.deepEqual(seen.li[i], want, w + 'x' + h + ': ' + i + '번 안내는 우리 번역 글 그대로');
      assert.equal(lens[i].a11y, 3, w + 'x' + h + ': 화면 읽기 도구에는 세 줄만 읽힌다');
      const text = seen.text;
      assert.equal(text.includes(want[0]), true, w + 'x' + h + ': 고른 안내가 읽힌다 ' + JSON.stringify({ text, want: want[0] }));
      for (let k = 0; k < 4; k += 1) if (k !== i) assert.equal(text.includes(await p.evaluate((key) => T(key), KEYS[k][0])), false, w + 'x' + h + ': 안 보이는 안내는.innerText에도 없다');
    }
    assert.deepEqual(await bringAudit(p), [], w + 'x' + h + ': 파일 고르기 44px·넘침 0');
    assert.deepEqual(dev.errors, [], w + 'x' + h + ': 콘솔 오류 0');
    await dev.ctx.close();
  }
});

test('bring31 길: 네 안내를 겹친 뒤에도 파일 고르기·여러 줄 붙여넣기·키보드 이동이 그대로 된다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width: 1366 });      // 브라우저 안내 네 단추는 컴퓨터 화면에만 있다(휴대폰은 11판처럼 다른 길을 보여 준다)
  await p.setViewportSize({ width: 1366, height: 900 });
  await openBring(p);
  // 키보드: 단추 사이를 Tab 으로 옮기고 Enter·Space 로 안내를 바꾼다. Tab 은 창 안에 머문다.
  await p.locator('#bring .brTabs button').nth(2).focus();
  await p.keyboard.press('Tab');
  assert.equal(await p.evaluate(() => document.activeElement?.textContent), '사파리', 'Tab 으로 다음 브라우저 단추로');
  await p.keyboard.press('Enter');
  assert.equal(await p.locator('#bring .brTabs button[aria-pressed=true]').textContent(), '사파리', 'Enter 로 안내를 바꾼다');
  assert.match(await p.locator('#bring .brHows .brHow.on').innerText(), /압축을 풀고/, '사파리 안내가 보인다');
  await p.keyboard.press('Space');
  assert.equal(await p.locator('#bring .brTabs button[aria-pressed=true]').count(), 1, 'Space 로도 한 개만 눌린다');
  for (let i = 0; i < 6; i += 1) {
    await p.keyboard.press('Tab');
    assert.equal(await p.evaluate(() => !!document.activeElement?.closest('#bring')), true, 'Tab ' + i + ' 은 창 안');
  }
  await p.keyboard.press('Escape');
  await p.waitForTimeout(120);
  assert.equal(await p.locator('#bring').evaluate((d) => d.open), false, 'Escape 로 닫는다');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'spMore', '닫으면 연 단추로 돌아온다');

  // 파일 고르기: 북마크 파일을 고르면 좋아한 해 → 목록으로 넘어간다.
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring .brTabs button').nth(3).click();
  await p.locator('#bring input[type=file]').setInputFiles(bookmarkFile('chrome', [[['무대 모음'], 1, 2, 3]]));
  await p.locator('#bring :is(.brYears,.brList)').first().waitFor({ timeout: 15000 });
  if (await p.locator('#bring .brYears').count()) await p.locator('#bring .brGo').click();
  await p.locator('#bring .brList').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#bring .brTxt b').first().textContent(), '무대 모음', '파일 고르기 그대로');

  // 여러 줄 붙여넣기: 두 줄 주소 + 같은 영상 + 못 읽는 줄.
  await p.locator('#bring header .round').last().click();
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring .brTabs button').nth(1).click();
  await p.locator('#bring .brMany').click();
  await p.locator('#bring .brPaste').waitFor();
  const pasted = [0, 1, 2, 0].map((i) => 'https://www.youtube.com/watch?v=' + bringId(i)).join('\n') + '\n그냥 메모';
  await p.locator('#bring .brPaste').fill(pasted);
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brList').waitFor({ timeout: 10000 });
  assert.equal((await p.locator('#bring .brInfo').textContent()).replace(/\s/g, ''), '3개선택한번에1,000개까지', '여러 줄 붙여넣기 그대로(중복 제외)');
  assert.equal(await p.locator('#bring .brLeft').textContent(), '읽지 못한 줄 1개', '못 읽은 줄 알림 그대로');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), [], '화면 오류 0');
  await p.context().close();
});

test('bring31 휴대폰 북마크 창: 재생목록 단추가 재생목록 창을 열고, 주소 여러 개 붙여넣기와 틀린 주소 안내가 되며, 1366 은 그대로다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const { p, errors } = await bringPage(browser, server, { width: 390 });
  await p.setViewportSize({ width: 390, height: 844 });
  await openBring(p);
  // 1) [유튜브 재생목록 통째로]는 우리 재생목록 가져오기 창을 연다(새로 만들지 않는다)
  await p.locator('#bring .brPhone>button').first().click();
  await p.locator('#playlistImport[open]').waitFor({ timeout: 10000 });
  assert.equal(await p.locator('#bring').evaluate((d) => d.open), false, '북마크 창은 닫힌다');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // 2) 주소 여러 개를 붙이면 같은 영상은 한 번만, 영상이 나온다
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring .brPhone>button').nth(1).click();
  await p.locator('#bring .brPaste').waitFor();
  await p.locator('#bring .brPaste').fill([0, 1, 2, 0].map((i) => 'https://www.youtube.com/watch?v=' + bringId(i)).join('\n') + '\n그냥 메모');
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brList').waitFor({ timeout: 15000 });
  assert.equal((await p.locator('#bring .brInfo').textContent()).replace(/\s/g, ''), '3개선택한번에1,000개까지', '같은 영상은 한 번만');
  // 3) 틀린 주소만 넣으면 안내 글을 보인다
  await p.locator('#bring header .round').last().click();      // ✕ 로 닫고 다시 연다
  await p.locator('#spMore').click(); await p.locator('#bringGo').click();
  await p.locator('#bring .brPhone>button').nth(1).click();
  await p.locator('#bring .brPaste').fill('그냥 메모\nhttps://example.com');
  await p.locator('#bring .brGo').click();
  await p.locator('#bring .brWhy:not([hidden])').waitFor({ timeout: 10000 });
  assert.match(await p.locator('#bring .brWhy:not([hidden])').first().textContent(), /유튜브 주소를 찾지 못했어요/, '틀린 주소만 있으면 안내');
  assert.deepEqual(await bringAudit(p), [], '390 붙여넣기: 44px·넘침 0');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), [], '화면 오류 0');
  await p.context().close();
  // 4) 1366 은 바뀌지 않는다: 브라우저 안내 네 단추와 붙여넣기 단추, 휴대폰 칸은 없다
  const wide = await bringPage(browser, server, { width: 1366 }); const q = wide.p;
  await openBring(q);
  assert.equal(await q.locator('#bring .brPhone').count(), 0, '1366 에는 휴대폰 칸이 없다');
  assert.deepEqual(await q.locator('#bring .brTabs button').allTextContents(), ['크롬', '엣지', '파이어폭스', '사파리']);
  assert.match(await q.locator('#bring .brMany').textContent(), /파일이 없으면 유튜브 주소 여러 줄 붙여넣기/);
  assert.equal(await q.locator('#bring .brHows>.brHow.on li').count(), 3, '방법 네 가지의 세 단계');
  assert.deepEqual(await bringAudit(q), [], '1366 파일 고르기: 44px·넘침 0');
  await wide.ctx.close();
});
