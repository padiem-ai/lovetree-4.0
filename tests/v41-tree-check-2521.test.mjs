// #2521 앞부분: 도우미 판 '이 트리 점검해 줘' — 규칙 검사 결과 카드와 각 고칠 단추가 기존 길을 여는지,
// 다 괜찮으면 '정리가 잘 되어 있어요' 한 줄이 나오는지.
// LT_TREE_CHECK_2521_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {openAssist, assistWorkspace, tidyReply} from './helpers/assist-panel.mjs';

const REQUIRE = process.env.LT_TREE_CHECK_2521_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_TREE_CHECK_2521_REQUIRE=1 일 때 실행';

// 태그 없는 순간 11개, m2 아래로 긴 가지(13개), m2·m3 같은 영상 같은 구간 중복.
function messyWorkspace() {
  const patch = {};
  for (let i = 3; i <= 14; i++) patch['m' + i] = {parentId: 'm' + (i - 1)};
  patch.m2 = {parentId: 'm1', url: 'https://www.youtube.com/watch?v=vidA0000001', startSeconds: 30, endSeconds: 40};
  patch.m3 = {parentId: 'm2', url: 'https://www.youtube.com/watch?v=vidA0000001', startSeconds: 32, endSeconds: 44};
  return assistWorkspace({untagged: 11, tagged: 3, patch});
}

async function openTree(run) {
  const {page, frame} = run;
  await frame.waitForFunction(() => document.querySelector('.lt-screen-toolbar .lt-assist-entry'), null, {timeout: 15000});
  const inTools = await frame.evaluate(() => !!document.querySelector('.lt-screen-toolbar .lt-toolbar-tools .lt-assist-entry'));
  if (!inTools) await frame.locator('.lt-toolbar-more').click();
  await frame.locator('.lt-assist-entry').click();
  await page.waitForSelector('#assist-panel[open], #assist-panel:not([hidden])', {timeout: 15000});
  const check = page.locator('#assist-panel button[data-feature="tree_check"]');
  await check.waitFor({state: 'visible', timeout: 15000});
  return check;
}

async function openCheckedCards(run) {
  const check = await openTree(run);
  await check.click();
  await run.page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('태그가 없는 순간'), null, {timeout: 20000});
}

test('#2521 점검 카드: 태그 없음·긴 가지·중복이 차례로 나오고 단추가 기존 길을 연다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {
    workspace: messyWorkspace(),
    answers: {'tree-tidy': tidyReply(['m4'])}
  });
  try {
    const {page} = run;
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    const check = await openTree(run);
    await check.click();
    // 결과 카드가 차례로 나온다: 태그 없음 → 긴 가지 → 같은 구간 중복.
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('태그가 없는 순간'), null, {timeout: 20000});
    const logText = await page.evaluate(() => document.querySelector('#assist-panel .lt-assist-log')?.innerText || '');
    assert.match(logText, /너무 긴 가지/, '긴 가지 카드가 있다: ' + logText.slice(0, 300));
    assert.match(logText, /같은 구간/, '같은 구간 중복 카드가 있다: ' + logText.slice(0, 300));
    // '태그 채워 줘' 단추 → 기존 tree_tidy 길(가짜 창구 답 카드까지).
    await page.locator('#assist-panel button', {hasText: '태그 채워 줘'}).first().click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('한 번에 저장'), null, {timeout: 30000});
    // '가지 나누기 제안' 단추 → 기존 정리 판이 그 가지 순간으로 열린다.
    await page.locator('#assist-panel button', {hasText: '가지 나누기 제안'}).first().click();
    await page.waitForFunction(() => !!document.querySelector('#cleanup-panel')?.open, null, {timeout: 20000});
    await page.evaluate(() => document.querySelector('#cleanup-panel')?.close?.());
    // '열어 보기' 단추 → 중복 순간이 트리 화면에서 열린다.
    await page.locator('#assist-panel button', {hasText: '열어 보기'}).first().click();
    await page.waitForFunction(() => window.LT41?.momentId === 'm2' || document.querySelector('#view')?.contentWindow?.LT41?.momentId === 'm2', null, {timeout: 20000});
    assert.deepEqual(problems, []);
  } finally {
    await run.context.close();
  }
});

test('#2521 점검 카드: 다 괜찮으면 정리가 잘 되어 있어요 한 줄이 나온다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {workspace: assistWorkspace({untagged: 0, tagged: 8})});
  try {
    const {page} = run;
    const check = await openTree(run);
    await check.click();
    await page.waitForFunction(() => (document.querySelector('#assist-panel .lt-assist-log')?.innerText || '').includes('정리가 잘 되어 있어요'), null, {timeout: 20000});
    const logText = await page.evaluate(() => document.querySelector('#assist-panel .lt-assist-log')?.innerText || '');
    assert.equal((logText.match(/태그 채워 줘/g) || []).length, 0, '고칠 단추가 없어야 한다: ' + logText.slice(0, 300));
  } finally {
    await run.context.close();
  }
});

test('#2521 점검 카드 단추 셋: 1440·390 밤·정원에서 같은 44px 이상 테두리 단추다', {skip: SKIP, timeout: 300000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
    const run = await openAssist(browser, base, {width, height: width === 390 ? 844 : 900, theme, touch: width === 390, workspace: messyWorkspace()});
    try {
      await openCheckedCards(run);
      const styles = await run.page.locator('#assist-panel [data-component-id^="check_btn_"]:not([data-component-id^="check_btn_label_"])').evaluateAll((buttons) => buttons.map((button) => {
        const css = getComputedStyle(button);
        return {
          text: button.textContent.trim(), variant: button.dataset.variant || 'outline',
          height: button.getBoundingClientRect().height,
          borderStyle: css.borderTopStyle, borderWidth: parseFloat(css.borderTopWidth),
          borderRadius: css.borderRadius, background: css.backgroundColor, color: css.color
        };
      }));
      const label = width + ' ' + theme;
      assert.deepEqual(styles.map((style) => style.text), ['태그 채워 줘', '가지 나누기 제안', '열어 보기'], label + ' 단추 셋');
      for (const style of styles) {
        assert.equal(style.variant, 'outline', label + ' ' + style.text + ' 보조 단추');
        assert.equal(style.borderStyle, 'solid', label + ' ' + style.text + ' 테두리 선');
        assert.ok(style.borderWidth >= 1, label + ' ' + style.text + ' 테두리 1px 이상: ' + JSON.stringify(style));
        assert.ok(style.height >= 44, label + ' ' + style.text + ' 높이 44px 이상: ' + JSON.stringify(style));
      }
      for (const style of styles.slice(1)) {
        assert.equal(style.height, styles[0].height, label + ' 셋의 높이가 같다');
        assert.equal(style.borderWidth, styles[0].borderWidth, label + ' 셋의 테두리가 같다');
        assert.equal(style.borderRadius, styles[0].borderRadius, label + ' 셋의 모서리가 같다');
        assert.equal(style.background, styles[0].background, label + ' 셋의 바탕이 같다');
        assert.equal(style.color, styles[0].color, label + ' 셋의 글자색이 같다');
      }
    } finally {
      await run.context.close();
    }
  }
});

test('#2521 390 ⋯ 메뉴: AI 부탁 항목 선택 후 닫힘', {skip: SKIP, timeout: 120000}, async (t) => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  t.after(async () => { await browser.close(); server.close(); });
  const run = await openAssist(browser, base, {width: 390, height: 844, touch: true});
  try {
    const {page, frame} = run;
    await frame.waitForFunction(() => document.querySelector('.lt-toolbar-menu .lt-assist-entry'), null, {timeout: 15000});
    await frame.locator('.lt-toolbar-more').click();
    assert.equal(await frame.locator('.lt-toolbar-menu').evaluate((menu) => menu.hidden), false, '⋯ 메뉴가 열린다');
    assert.deepEqual((await frame.locator('.lt-toolbar-menu > button').allTextContents()).map((text) => text.trim()), ['공유', '✦AI에게 부탁하기'], '공유·AI 부탁 항목');
    await frame.locator('.lt-toolbar-menu .lt-assist-entry').click();
    await page.waitForSelector('#assist-panel[open], #assist-panel:not([hidden])', {timeout: 15000});
    assert.equal(await frame.locator('.lt-toolbar-menu').evaluate((menu) => menu.hidden), true, '도우미 판 뒤의 ⋯ 메뉴가 닫힌다');
  } finally {
    await run.context.close();
  }
});
