// #2567 화면 입구 부품(assist-entry.mjs): 설정 위쪽 단추가 지금 칸 문맥을 담아 도우미 판을 열고, 손님은 로그인 안내를 받는다.
// LT_2567_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 도우미 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, askReply } from './helpers/assist-panel.mjs';
import { openHeaderSettings } from './helpers/shell-states.mjs';

const REQUIRE = process.env.LT_2567_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2567_REQUIRE=1 일 때 실행';
const COMBOS = [[1440, 900, 'night'], [1440, 900, 'garden'], [390, 844, 'night'], [390, 844, 'garden']];

async function withBrowser(t, run) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}

async function openSettings(page) {
  await openHeaderSettings(page, { menuTimeout: 8000 });
  await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 8000 });
  await page.locator('#account-settings .lt-assist-entry').waitFor({ state: 'visible', timeout: 8000 });
}

// 접힌 <details> 안 문맥 글은 보이게 읽어야 나온다 — textContent로 그대로 읽는다.
const contextText = (page) => page.evaluate(() => document.querySelector('#assist-panel .lt-assist-context')?.textContent || '');

// 첫 말 말풍선 윗부분과 함께 보낼 내용 줄이 대화 칸 밖에 잘리지 않는지 잰다(넘침 1px까지 허용).
async function assertContextVisible(page, label) {
  const vis = await page.evaluate(() => {
    const panel = document.getElementById('assist-panel');
    const summary = panel?.querySelector('.lt-assist-context summary');
    const suggest = panel?.querySelector('.lt-assist-suggest');
    const log = panel?.querySelector('.lt-assist-log');
    const greeting = panel?.querySelector('[data-kind="greeting"]');
    if (!summary || !suggest || !log || !greeting) return null;
    return {
      overSuggest: Math.round(summary.getBoundingClientRect().bottom - suggest.getBoundingClientRect().top),
      overLog: Math.round(summary.getBoundingClientRect().bottom - log.getBoundingClientRect().bottom),
      greetTopGap: Math.round(greeting.getBoundingClientRect().top - log.getBoundingClientRect().top),
    };
  });
  assert.ok(vis && vis.overSuggest <= 1 && vis.overLog <= 1, label + ' 함께 보낼 내용 줄이 다 보인다 ' + JSON.stringify(vis));
  assert.ok(vis.greetTopGap >= -1, label + ' 첫 말 말풍선이 위에서 안 잘린다 ' + JSON.stringify(vis));
}

test('#2567 입구: 설정 단추(44px·✦+부탁하기)가 창을 닫지 않고 지금 칸 문맥(사용법)을 담아 판을 연다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, theme] of COMBOS) {
      const l = width + ' ' + theme;
      const run = await openAssist(browser, base, { width, height, theme, touch: width < 600, answers: { ask: askReply('순간은 더하기 단추로 담아요.') } });
      try {
        const { page, record } = run;
        const problems = [];
        page.on('pageerror', (error) => problems.push(error.message));
        await openSettings(page);
        const entry = page.locator('#account-settings .lt-assist-entry');
        const text = await entry.innerText();
        assert.ok(text.includes('✦') && text.includes('AI에게 부탁하기'), l + ' 단추 글자: ' + JSON.stringify(text));
        const box = await entry.boundingBox();
        assert.ok(box && box.height >= 44, l + ' 누름 영역 높이 44px 이상: ' + JSON.stringify(box));
        const closeBox = await page.locator('#account-settings .panel-heading [data-close="account-settings"]').boundingBox();
        const gapToClose = closeBox ? Math.round(closeBox.x - (box.x + box.width)) : null;
        assert.ok(box && closeBox && gapToClose >= -1 && gapToClose <= 20, l + ' 입구가 닫기 단추 바로 왼쪽에 붙는다 ' + JSON.stringify({ box, closeBox, gapToClose }));
        await entry.click();
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        assert.equal(await page.locator('#account-settings').evaluate(d => d.open), true, l + ' 설정 창이 그대로 남는다');
        assert.equal(await page.locator('#assist-panel').evaluate(el => el.parentElement?.id), 'account-settings', l + ' 판이 설정 창 안에 붙는다');
        const docked = await page.evaluate(() => {
          const p = document.getElementById('assist-panel').getBoundingClientRect();
          const d = document.getElementById('account-settings').getBoundingClientRect();
          const hit = document.elementFromPoint(p.left + p.width / 2, p.top + 40);
          const close = document.querySelector('#account-settings .panel-heading [data-close="account-settings"]').getBoundingClientRect();
          const closeHit = document.elementFromPoint(close.left + close.width / 2, close.top + close.height / 2);
          return { px: p.left, dx: d.right, ph: p.height, pb: p.bottom, vh: innerHeight, panelHit: !!hit?.closest?.('#assist-panel'), closeHit: !!closeHit?.closest?.('#account-settings [data-close="account-settings"]') };
        });
        if (width >= 781) {
          assert.ok(docked.px >= docked.dx - 1, l + ' 설정 창이 왼쪽으로 비켜서고 판이 오른쪽에 나란히 ' + JSON.stringify(docked));
          assert.equal(docked.closeHit, true, l + ' 설정 닫기 단추가 가리지 않는다');
        } else {
          assert.ok(docked.ph <= height / 2 + 1 && docked.pb <= docked.vh + 1, l + ' 390 판이 아래 절반 이하 ' + JSON.stringify(docked));
          assert.equal(docked.closeHit, true, l + ' 390 설정 닫기 단추가 판 위에 있다');
        }
        const summary = await page.locator('#assist-panel .lt-assist-context summary').innerText();
        assert.ok(summary.includes('사용법'), l + ' 함께 보낼 내용 제목 사용법: ' + summary);
        assert.ok((await contextText(page)).includes('지금 보고 있는 설정 칸: 화면'), l + ' 기본 탭 문맥');
        await assertContextVisible(page, l);
        assert.deepEqual(record.assistCalls, [], l + ' 누르기 전에는 창구에 요청이 가지 않는다');
        // 사용법(help) 판: 첫 말은 사용법용이고 트리 제안 단추 대신 사용법 빠른 부탁 셋이 온다.
        assert.equal((await page.locator('#assist-panel [data-kind=greeting]').innerText()).trim(), '어떤 걸 하고 싶으세요? 사용법을 알려 드릴게요.', l + ' 사용법 첫 말');
        assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), ['순간 담는 법', '트리 나누는 법', '공유하는 법'], l + ' 사용법 빠른 부탁 셋');
        assert.equal(await page.locator('#assist-panel button[data-feature]').count(), 0, l + ' 트리 제안 단추는 숨긴다');
        await page.locator('#assist-panel button[data-assist-question]').first().click();
        await page.getByText('순간은 더하기 단추로 담아요.').waitFor({ timeout: 8000 });
        assert.equal(record.assistCalls.length, 1, l + ' 빠른 부탁을 한 번 보낸다');
        assert.equal(record.assistCalls[0].body.question, '순간 담는 법', l + ' 빠른 부탁 문구가 질문이다');
        assert.deepEqual(record.assistCalls[0].body.item, { type: 'help', id: 'settings', title: '사용법', text: '지금 보고 있는 설정 칸: 화면' }, l + ' 빠른 부탁에도 설정 문맥이 함께 간다');
        await page.locator('#assist-panel .lt-assist-close').click();
        await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
        assert.equal(await page.locator('#account-settings').evaluate(d => d.open), true, l + ' 도우미를 닫으면 설정 창이 그대로 남는다');
        await page.locator('#settings-tab-profile').click();
        await page.locator('#account-settings .lt-assist-entry').click();
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        assert.ok((await contextText(page)).includes('지금 보고 있는 설정 칸: 프로필'), l + ' 탭을 바꾸면 문맥도 바뀐다');
        await assertContextVisible(page, l);
        assert.deepEqual(problems, [], l + ' 화면 오류 없음');
      } finally { await run.context.close(); }
    }
  });
});

test('#2567 손님: 부품 단추를 눌러도 판은 열리지 않고 로그인 안내만 뜬다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    let calls = 0;
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname.startsWith('/api/ai-assist')) calls++;
      if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"unauthenticated"}}' });
      return route.continue();
    });
    const page = await context.newPage();
    try {
      await page.goto(base + '/v41/', { waitUntil: 'load' });
      await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready');
      const made = await page.evaluate(async () => {
        const host = document.createElement('div');
        host.id = 'lt2567-guest-host';
        document.body.append(host);
        const { attachAssistEntry } = await import('/v41/assist-entry.mjs');
        const button = attachAssistEntry(host, {
          screen: 'settings',
          makeContent: () => ({ type: 'help', id: 'settings', title: '사용법', text: '지금 보고 있는 설정 칸: 화면' }),
        });
        return { text: button.textContent, height: button.getBoundingClientRect().height };
      });
      assert.ok(made.text.includes('✦') && made.text.includes('AI에게 부탁하기'), '부품 단추 글자: ' + JSON.stringify(made.text));
      assert.ok(made.height >= 44, '부품 단추 높이 44px 이상: ' + made.height);
      await page.locator('#lt2567-guest-host .lt-assist-entry').click();
      await page.locator('.lt-login-action').waitFor({ timeout: 8000 });
      assert.equal(await page.locator('#assist-panel').count(), 0, '손님에게는 판이 열리지 않는다');
      assert.equal(calls, 0, '도우미 창구 요청이 가지 않는다');
    } finally { await context.close(); }
  });
});

test('#2567 390 영어: 두 줄 첫 말(help·translate) 윗부분이 안 잘리고 프로그램 포커스에는 제목 테두리가 없다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', touch: true });
    const { page } = run;
    try {
      await page.goto(base + '/v41/?account=1&lang=en', { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.tree?.id === 't1', null, { timeout: 20000 });
      await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
      await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.location.pathname.endsWith('/track61-tree.html'), null, { timeout: 20000 });
      const longText = 'Hello there my friend. ' + 'A long memory stays with us. '.repeat(8);
      for (const [name, content, greeting] of [
        ['help', { type: 'help', id: 'settings', title: 'How to use', text: 'Settings section you are viewing: Screen' }, 'What would you like to do? I can explain how to use Lovetree.'],
        ['translate', { type: 'translate', id: 'cmt1', title: 'Translation', text: longText }, 'Which language or tone would you like for this text?'],
      ]) {
        await page.evaluate((c) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: c } })), content);
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        assert.equal((await page.locator('#assist-panel [data-kind=greeting]').innerText()).trim(), greeting, name + ' 영어 첫 말');
        await assertContextVisible(page, '390 en ' + name);
        const outline = await page.evaluate(() => {
          const title = document.querySelector('#assist-panel .lt-assist-head h2');
          const cs = getComputedStyle(title);
          return { style: cs.outlineStyle, width: cs.outlineWidth, focused: document.activeElement === title };
        });
        assert.equal(outline.focused, true, name + ' 열면 초점은 판 제목에 있다');
        assert.equal(outline.style, 'none', name + ' 프로그램 포커스에는 제목 테두리가 없다 ' + JSON.stringify(outline));
        await page.locator('#assist-panel .lt-assist-close').click();
        await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
      }
    } finally { await run.context.close(); }
  });
});

test('#2567 제목 테두리: 판을 처음 키보드로 열어도 테두리가 있다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', touch: true });
    const { page } = run;
    try {
      await openSettings(page);
      await page.locator('#account-settings .lt-assist-entry').focus();
      await page.keyboard.press('Enter');
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const outline = await page.evaluate(() => {
        const title = document.querySelector('#assist-panel .lt-assist-head h2');
        const cs = getComputedStyle(title);
        return { style: cs.outlineStyle, width: cs.outlineWidth, focused: document.activeElement === title };
      });
      assert.equal(outline.focused, true, '처음 키보드로 열면 초점은 판 제목에 있다');
      assert.equal(outline.style, 'solid', '처음 키보드로 열면 제목 테두리가 있다 ' + JSON.stringify(outline));
      assert.equal(outline.width, '2px', '처음 키보드 테두리 너비 2px ' + JSON.stringify(outline));
    } finally { await run.context.close(); }
  });
});

test('#2567 제목 테두리: 마우스 열기에는 없고 키보드 열기에는 있다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', touch: true });
    const { page } = run;
    const outlineOf = () => page.evaluate(() => {
      const title = document.querySelector('#assist-panel .lt-assist-head h2');
      const cs = getComputedStyle(title);
      return { style: cs.outlineStyle, width: cs.outlineWidth, focused: document.activeElement === title };
    });
    try {
      await openSettings(page);
      await page.locator('#account-settings .lt-assist-entry').click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const mouse = await outlineOf();
      assert.equal(mouse.focused, true, '마우스로 열어도 초점은 판 제목에 있다');
      assert.equal(mouse.style, 'none', '마우스로 열면 제목 테두리가 없다 ' + JSON.stringify(mouse));
      await page.locator('#assist-panel .lt-assist-close').click();
      await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
      assert.equal(await page.locator('#account-settings').evaluate(d => d.open), true, '도우미를 닫으면 설정 창이 그대로 남는다');
      await page.locator('#account-settings .lt-assist-entry').focus();
      await page.keyboard.press('Enter');
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const keyboard = await outlineOf();
      assert.equal(keyboard.focused, true, '키보드로 열면 초점은 판 제목에 있다');
      assert.equal(keyboard.style, 'solid', '키보드로 열면 제목 테두리가 있다 ' + JSON.stringify(keyboard));
      assert.equal(keyboard.width, '2px', '키보드 테두리 너비 2px ' + JSON.stringify(keyboard));
    } finally { await run.context.close(); }
  });
});

async function openWritePanel(page) {
  await page.evaluate(() => document.getElementById('write-menu')?.click());
  await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 8000 });
  await page.locator('#write-panel .lt-assist-entry').waitFor({ state: 'visible', timeout: 8000 });
}

test('#2567 쉬운 추가: 입구 단추가 제목 줄 오른쪽에 붙고 순간 추가 창을 그대로 둔 채 문맥을 담아 판을 연다', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, theme, lang] of [[1440, 900, 'night', 'ko'], [390, 844, 'night', 'ko'], [390, 844, 'night', 'en']]) {
      const l = width + ' ' + theme + ' ' + lang;
      const run = await openAssist(browser, base, { width, height, theme, touch: width < 600 });
      try {
        const { page, record } = run;
        const problems = [];
        page.on('pageerror', (error) => problems.push(error.message));
        if (lang === 'en') {
          await page.goto(base + '/v41/?account=1&lang=en', { waitUntil: 'load' });
          await page.waitForFunction(() => window.LT41?.tree?.id === 't1', null, { timeout: 20000 });
          await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
          await page.waitForFunction(() => document.querySelector('#view')?.contentWindow?.location.pathname.endsWith('/track61-tree.html'), null, { timeout: 20000 });
        }
        await openWritePanel(page);
        const entry = page.locator('#write-panel .lt-assist-entry');
        const box = await entry.boundingBox();
        const closeBox = await page.locator('#write-panel .panel-heading [data-close="write-panel"]').boundingBox();
        const gapToClose = closeBox && box ? Math.round(closeBox.x - (box.x + box.width)) : null;
        assert.ok(box && closeBox && gapToClose >= -1 && gapToClose <= 20, l + ' 입구가 닫기 단추 바로 왼쪽에 붙는다 ' + JSON.stringify({ box, closeBox, gapToClose }));
        assert.ok(box.height >= 44, l + ' 누름 영역 높이 44px 이상: ' + JSON.stringify(box));
        await page.fill('#quick-url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        await entry.click();
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        assert.equal(await page.locator('#write-panel').evaluate(d => d.open), true, l + ' 순간 추가 창이 그대로 남는다');
        assert.equal(await page.locator('#assist-panel').evaluate(el => el.parentElement?.id), 'write-panel', l + ' 판이 순간 추가 창 안에 붙는다');
        assert.equal(await page.locator('#quick-url').inputValue(), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', l + ' 적던 주소가 남는다');
        const docked = await page.evaluate(() => {
          const p = document.getElementById('assist-panel').getBoundingClientRect();
          const d = document.getElementById('write-panel').getBoundingClientRect();
          const hit = document.elementFromPoint(p.left + p.width / 2, p.top + 40);
          const close = document.querySelector('#write-panel .panel-heading [data-close="write-panel"]').getBoundingClientRect();
          const closeHit = document.elementFromPoint(close.left + close.width / 2, close.top + close.height / 2);
          const submit = document.getElementById('quick-submit').getBoundingClientRect();
          const submitHit = document.elementFromPoint(submit.left + submit.width / 2, submit.top + submit.height / 2);
          return { px: p.left, dx: d.right, ph: p.height, pb: p.bottom, vh: innerHeight, ptop: p.top, panelHit: !!hit?.closest?.('#assist-panel'), closeHit: !!closeHit?.closest?.('#write-panel [data-close="write-panel"]'), submit: { bottom: submit.bottom, hit: !!submitHit?.closest?.('#quick-submit') } };
        });
        if (width >= 781) {
          assert.ok(docked.px >= docked.dx - 1, l + ' 순간 추가 창이 왼쪽으로 비켜서고 판이 오른쪽에 나란히 ' + JSON.stringify(docked));
          assert.equal(docked.closeHit, true, l + ' 순간 추가 닫기 단추가 가리지 않는다');
        } else {
          assert.ok(docked.ph <= height / 2 + 1 && docked.pb <= docked.vh + 1, l + ' 390 판이 아래 절반 이하 ' + JSON.stringify(docked));
          assert.equal(docked.closeHit, true, l + ' 390 순간 추가 닫기 단추가 판 위에 있다');
        }
        assert.equal((await page.locator('#assist-panel [data-kind=greeting]').innerText()).trim(), lang === 'ko' ? '어떤 영상을 담고 싶으세요? 가수·노래·무대를 말해 주시면 찾아 드릴게요.' : 'What video would you like to add? Tell me the singer, song, or stage and I will find it for you.', l + ' quickadd 첫 말');
        assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), lang === 'ko' ? ['무대 영상 찾아 줘', '어느 트리에 담을까?', '제목·메모 같이 쓰기'] : ['Find a stage video', 'Which tree should I add it to?', 'Write a title and memo together'], l + ' quickadd 빠른 부탁 셋');
        assert.equal(await page.locator('#assist-panel button[data-feature]').count(), 0, l + ' 트리 제안 단추는 숨긴다');
        const ctx = await contextText(page);
        assert.ok(ctx.includes((lang === 'ko' ? '주소: ' : 'URL: ') + 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'), l + ' 문맥에 지금 주소: ' + ctx);
        assert.ok(ctx.includes('도우미 시험 트리'), l + ' 문맥에 내 트리 이름: ' + ctx);
        assert.deepEqual(record.assistCalls, [], l + ' 누르기 전에는 창구에 요청이 가지 않는다');
        await assertContextVisible(page, l);
        assert.deepEqual(problems, [], l + ' 화면 오류 없음');
      } finally { await run.context.close(); }
    }
  });
});

test('#2567 쉬운 추가 첫 초점: 주소 칸에서 시작하고 입구는 키보드로 갈 때만 테두리가 있다', { skip: SKIP, timeout: 120000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', touch: false });
    const { page } = run;
    try {
      await page.locator('#write-menu').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 8000 });
      const first = await page.evaluate(() => ({
        id: document.activeElement?.id || '',
        entryOutline: getComputedStyle(document.querySelector('#write-panel .lt-assist-entry')).outlineStyle,
      }));
      assert.equal(first.id, 'quick-url', '마우스·터치로 열 때 첫 초점은 주소 칸이다 ' + JSON.stringify(first));
      assert.equal(first.entryOutline, 'none', '열자마자 입구 단추에 테두리가 없다 ' + JSON.stringify(first));
      for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+Tab');
      const keyboard = await page.evaluate(() => {
        const entry = document.querySelector('#write-panel .lt-assist-entry');
        const style = getComputedStyle(entry);
        return { focused: document.activeElement === entry, outline: style.outlineStyle, width: style.outlineWidth };
      });
      assert.equal(keyboard.focused, true, 'Shift+Tab 세 번으로 제목 줄 입구에 닿는다 ' + JSON.stringify(keyboard));
      assert.equal(keyboard.outline, 'solid', '키보드로 간 입구에 테두리가 있다 ' + JSON.stringify(keyboard));
      assert.equal(keyboard.width, '2px', '키보드 테두리 너비 2px ' + JSON.stringify(keyboard));
    } finally { await run.context.close(); }
  });
});

test('#2567 쉬운 추가 찾기: 낱말을 보내면 후보가 나오고 고르면 주소 칸에 들어간다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 390, height: 844, theme: 'night', touch: true });
    const { page, record, context } = run;
    let searchCalls = 0;
    await context.route('**/api/youtube/search*', async (route) => {
      searchCalls++;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [
        { videoId: 'abcdefghijk', title: '시험 무대 영상 하나', channelTitle: '시험 채널', durationSeconds: 213, thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg' },
        { videoId: 'bcdefghijkl', title: '시험 무대 영상 둘', channelTitle: '다른 채널', durationSeconds: 65, thumbnailUrl: '' },
        { videoId: 'cdefghijklm', title: 'Broken thumbnail', channelTitle: '세번째 채널', durationSeconds: 42, thumbnailUrl: 'https://i.ytimg.com/vi/cdefghijklm/hqdefault.jpg' },
      ] }) });
    });
    await context.route('**i.ytimg.com**', async (route) => {
      const broken = new URL(route.request().url()).pathname.includes('/vi/cdefghijklm/');
      if (broken) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });
      await route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });
    });
    try {
      await openWritePanel(page);
      await page.locator('#write-panel .lt-assist-entry').click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      await page.locator('#assist-panel button[data-assist-stage]').click();
      assert.ok(await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), '무대 영상 찾아 줘는 글 칸에 초점을 준다');
      assert.equal(searchCalls, 0, '초점만으로는 검색이 가지 않는다');
      assert.deepEqual(record.assistCalls, [], '초점만으로는 AI 질문도 가지 않는다');
      await page.locator('#assist-panel .lt-assist-compose textarea').fill('아이유 무대');
      await page.keyboard.press('Enter');
      const first = page.locator('#assist-panel button[data-quickadd-url="https://www.youtube.com/watch?v=abcdefghijk"]');
      await first.waitFor({ timeout: 10000 });
      assert.equal(searchCalls, 1, '영상 검색 길로 한 번 찾는다');
      assert.deepEqual(record.assistCalls, [], '영상 찾기는 AI 창구로 가지 않는다');
      assert.deepEqual(await page.locator('#assist-panel button[data-quickadd-url]').evaluateAll((els) => els.map((el) => el.dataset.quickaddUrl)), ['https://www.youtube.com/watch?v=abcdefghijk', 'https://www.youtube.com/watch?v=bcdefghijkl', 'https://www.youtube.com/watch?v=cdefghijklm'], '후보 카드 셋');
      assert.ok((await first.innerText()).includes('시험 무대 영상 하나'), '후보 카드에 제목이 보인다');
      await page.locator('#assist-panel button[data-quickadd-url="https://www.youtube.com/watch?v=cdefghijklm"]').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => {
        const image = document.querySelector('#assist-panel button[data-quickadd-url] img');
        const fallbacks = document.querySelectorAll('#assist-panel .lt-assist-candidate-thumb-fallback');
        return image?.naturalWidth > 0 && fallbacks.length === 2;
      }, null, { timeout: 8000 });
      const layout = await page.locator('#assist-panel button[data-quickadd-url]').evaluateAll((cards) => cards.map((card) => {
        const art = card.querySelector('.lt-assist-candidate-thumb');
        const meta = card.querySelector('.lt-assist-candidate-meta');
        const image = card.querySelector('img');
        const ar = art.getBoundingClientRect(); const mr = meta.getBoundingClientRect();
        return {
          tag: art.tagName,
          text: art.textContent,
          naturalWidth: image?.naturalWidth || 0,
          width: Math.round(ar.width), height: Math.round(ar.height),
          metaX: Math.round(mr.x), gap: Math.round(mr.x - ar.right),
        };
      }));
      for (const [index, card] of layout.entries()) {
        assert.equal(card.width, 72, '후보 ' + (index + 1) + ' 그림 폭 72px ' + JSON.stringify(layout));
        assert.equal(card.height, 41, '후보 ' + (index + 1) + ' 그림 높이 41px ' + JSON.stringify(layout));
        assert.equal(card.metaX, layout[0].metaX, '후보 ' + (index + 1) + ' 글자 줄 시작이 같다 ' + JSON.stringify(layout));
        assert.equal(card.gap, 10, '후보 ' + (index + 1) + ' 그림과 글자 간격 10px ' + JSON.stringify(layout));
      }
      assert.equal(layout[0].tag, 'IMG', '썸네일이 있으면 지금처럼 이미지로 그린다');
      assert.ok(layout[0].naturalWidth > 0, '썸네일이 실제로 그려졌다');
      assert.deepEqual(layout.slice(1).map((card) => [card.tag, card.text]), [['SPAN', '▶'], ['SPAN', '▶']], '썸네일 없음과 불러오기 실패 모두 ▶ 대신 그림이다');
      const overflow = await page.evaluate(() => {
        const log = document.querySelector('#assist-panel .lt-assist-log');
        const card = document.querySelector('#assist-panel button[data-quickadd-url]');
        const lr = log.getBoundingClientRect(); const cr = card.getBoundingClientRect();
        return { right: Math.round(cr.right - lr.right), left: Math.round(lr.left - cr.left), scrollW: log.scrollWidth - log.clientWidth };
      });
      assert.ok(overflow.right <= 1 && overflow.left <= 1 && overflow.scrollW <= 1, '후보 카드가 대화 칸에서 넘치지 않는다 ' + JSON.stringify(overflow));
      await first.click();
      await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
      await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 8000 });
      assert.equal(await page.locator('#quick-url').inputValue(), 'https://www.youtube.com/watch?v=abcdefghijk', '고른 후보 주소가 주소 칸에 들어간다');
    } finally { await run.context.close(); }
  });
});

// A: 창(모달) 안 입구는 열린 창을 그대로 둔 채 도우미 판을 옆(1280)/아래(390)에 붙인다.
// 도우미를 닫으면 원래 창과 입력값이 그대로 돌아오고, 원래 창을 닫으면 판도 함께 닫힌다.
test('#2567 창 안 입구: 순간 추가·설정·공유 한 줄·스카우트·번역이 창을 닫지 않고 옆/아래 판을 붙인다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      const touch = width < 600;
      const l = width + ' ';
      const run = await openAssist(browser, base, { width, height, theme: 'night', touch });
      const { page, context } = run;
      const problems = [];
      page.on('pageerror', (error) => { if (!/Access is denied for this document/.test(error.message)) problems.push(error.message); });
      const panelShown = () => page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const panelHidden = () => page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
      const closePanel = async () => { await page.locator('#assist-panel .lt-assist-close').click(); await panelHidden(); };
      const dockState = (dialogId) => page.evaluate((dialogId) => {
        const p = document.getElementById('assist-panel');
        const panel = p.getBoundingClientRect();
        const dialog = document.getElementById(dialogId).getBoundingClientRect();
        const hit = document.elementFromPoint(panel.left + panel.width / 2, panel.top + 40);
        return { parent: p.parentElement?.id, px: panel.left, pright: panel.right, pbottom: panel.bottom, ph: panel.height, dx: dialog.right, vw: innerWidth, vh: innerHeight, panelHit: !!hit?.closest?.('#assist-panel'), mini: document.querySelectorAll('#assist-mini').length };
      }, dialogId);
      const assertDock = async (dialogId, label) => {
        const d = await dockState(dialogId);
        assert.equal(d.parent, dialogId, label + ' 판이 창 안에 붙는다 ' + JSON.stringify(d));
        assert.equal(d.panelHit, true, label + ' 판을 누를 수 있다');
        assert.equal(d.mini, 0, label + ' 작은 창 없음');
        if (width >= 781) assert.ok(d.px >= d.dx - 1 && d.pright >= d.vw - 2, label + ' 1280 창이 왼쪽으로 비켜서고 판이 오른쪽 ' + JSON.stringify(d));
        else assert.ok(d.ph <= height / 2 + 1 && Math.abs(d.pbottom - d.vh) <= 2, label + ' 390 판이 아래 절반 이하 ' + JSON.stringify(d));
      };
      const assertReachable = async (selector, label) => {
        const el = page.locator(selector).first();
        await el.scrollIntoViewIfNeeded();
        await page.waitForTimeout(80);
        const ok = await el.evaluate((e) => {
          const r = e.getBoundingClientRect();
          const p = document.getElementById('assist-panel').getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { hit: hit === e || e.contains(hit), above: innerWidth >= 781 ? r.right <= p.left + 1 || r.left >= p.right - 1 : r.bottom <= p.top + 1 };
        });
        assert.equal(ok.hit, true, label + ' 단추를 누를 수 있다');
        assert.equal(ok.above, true, label + ' 단추가 판에 가리지 않는다');
      };
      const gotoRoute = async (route, file, mark = '') => {
        await page.goto(base + '/v41/?account=1' + (mark ? '&c=' + mark : '') + '#' + route, { waitUntil: 'load' });
        await page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 20000 });
        await page.waitForFunction((file) => { const v = document.getElementById('view'); return v?.contentDocument?.readyState === 'complete' && v?.contentWindow?.location?.pathname.endsWith('/' + file); }, file, { timeout: 20000 });
        await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready', null, { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(200);
      };
      const openWrite = async () => {
        await page.evaluate(() => document.getElementById('write-menu')?.click());
        await page.locator('#write-panel[open]').waitFor({ timeout: 8000 });
      };
      const closeDialogViaButton = async (dialogId) => {
        await page.locator(`#${dialogId} [data-close="${dialogId}"]`).first().click();
        if (await page.locator('#lt-close-confirm[open]').isVisible().catch(() => false)) await page.locator('#lt-close-confirm-yes').click();
        await page.locator(`#${dialogId}`).waitFor({ state: 'hidden', timeout: 8000 });
        await panelHidden();
      };
      try {
        // 1) 순간 추가: 쉬운 추가·찾아서 추가·자세한 추가
        await gotoRoute('home', 'home.html', 'quick');
        await openWrite();
        await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        await page.locator('#write-panel .lt-assist-entry').click();
        await panelShown();
        await assertDock('write-panel', l + '순간 추가(쉬운)');
        assert.equal(await page.locator('#quick-url').inputValue(), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', l + ' 쉬운 추가 주소 유지');
        await assertReachable('#write-panel [data-close="write-panel"]', l + ' 쉬운 추가 닫기');
        await assertReachable('#quick-submit', l + ' 쉬운 추가 담기');
        await closePanel();
        assert.equal(await page.locator('#write-panel').evaluate(d => d.open), true, l + ' 도우미 닫으면 순간 추가 창 유지');
        assert.equal(await page.locator('#quick-url').inputValue(), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', l + ' 도우미 닫아도 주소 유지');
        await page.locator('#write-tab-find').click();
        await page.locator('#quick-search-input').fill('적어 둔 검색어');
        await page.locator('#write-panel .lt-assist-entry').click();
        await panelShown();
        await assertDock('write-panel', l + '순간 추가(찾아서)');
        assert.equal(await page.locator('#quick-search-input').inputValue(), '적어 둔 검색어', l + ' 찾아서 검색어 유지');
        await closePanel();
        assert.equal(await page.locator('#quick-search-input').inputValue(), '적어 둔 검색어', l + ' 찾아서 닫아도 검색어 유지');
        await page.locator('#write-tab-detailed').click();
        await page.locator('#moment-form input[name="title"]').fill('적어 둔 제목');
        await page.locator('#moment-form textarea[name="note"]').fill('적어 둔 메모');
        await page.locator('#write-panel .lt-assist-entry').click();
        await panelShown();
        await assertDock('write-panel', l + '순간 추가(자세한)');
        assert.equal(await page.locator('#moment-form input[name="title"]').inputValue(), '적어 둔 제목', l + ' 자세한 제목 유지');
        assert.equal(await page.locator('#moment-form textarea[name="note"]').inputValue(), '적어 둔 메모', l + ' 자세한 메모 유지');
        await assertReachable('#write-panel [data-close="write-panel"]', l + ' 자세한 추가 닫기');
        await assertReachable('#moment-form .button-row .primary, #moment-form button.primary', l + ' 자세한 추가 저장');
        await closeDialogViaButton('write-panel');
        assert.equal(await page.locator('#assist-panel').isHidden(), true, l + ' 순간 추가 창을 닫으면 판도 닫힌다');

        // 2) 설정: 기본 탭·프로필 탭
        await openSettings(page);
        await page.locator('#account-settings .lt-assist-entry').click();
        await panelShown();
        await assertDock('account-settings', l + '설정(기본)');
        await assertReachable('#account-settings [data-close="account-settings"]', l + ' 설정 닫기');
        await closePanel();
        assert.equal(await page.locator('#account-settings').evaluate(d => d.open), true, l + ' 도우미 닫으면 설정 창 유지');
        await page.locator('#settings-tab-profile').click();
        await page.locator('#account-settings .lt-assist-entry').click();
        await panelShown();
        await assertDock('account-settings', l + '설정(프로필)');
        assert.ok((await contextText(page)).includes('프로필'), l + ' 프로필 탭 문맥');
        await assertReachable('#account-settings [data-close="account-settings"]', l + ' 프로필 설정 닫기');
        await closeDialogViaButton('account-settings');
        assert.equal(await page.locator('#assist-panel').isHidden(), true, l + ' 설정 창을 닫으면 판도 닫힌다');

        // 3) 공유 한 줄 ✦ — 작은 창 대신 같은 판
        await gotoRoute('my/tree', 'track61-tree.html', 'share');
        await page.locator('#share-menu').evaluate((b) => b.click());
        await page.locator('#share-panel[open]').waitFor({ timeout: 8000 });
        await page.locator('#share-line').fill('적어 둔 공유 한 줄');
        await page.locator('#share-line-ai').click();
        await panelShown();
        await assertDock('share-panel', l + '공유 한 줄');
        assert.equal(await page.locator('#share-line').inputValue(), '적어 둔 공유 한 줄', l + ' 공유 한 줄 유지');
        await assertReachable('#share-panel [data-close="share-panel"]', l + ' 공유 닫기');
        await closePanel();
        assert.equal(await page.locator('#share-panel').evaluate(d => d.open), true, l + ' 도우미 닫으면 공유 창 유지');
        assert.equal(await page.locator('#share-line').inputValue(), '적어 둔 공유 한 줄', l + ' 도우미 닫아도 공유 한 줄 유지');
        await page.locator('#share-line-ai').click();
        await panelShown();
        await closeDialogViaButton('share-panel');
        assert.equal(await page.locator('#assist-panel').isHidden(), true, l + ' 공유 창을 닫으면 판도 닫힌다');

        // 4) 스카우트 AI 도우미에게 묻기 — 인라인 대신 판, 다시 누르면 닫힘
        await gotoRoute('home', 'home.html', 'scout');
        await openWrite();
        await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
        await page.locator('#quick-scout:not([disabled])').waitFor({ timeout: 8000 });
        await page.locator('#quick-scout').click();
        await page.locator('#scout-panel[open]').waitFor({ timeout: 8000 });
        await page.locator('#assist-box:not([hidden])').waitFor({ timeout: 8000 });
        await page.locator('#scout-note').fill('적어 둔 스카우트 메모');
        await page.locator('#assist-open').click();
        await panelShown();
        await assertDock('scout-panel', l + '스카우트');
        assert.equal(await page.locator('#assist-chat').evaluate(el => !el.hidden), false, l + ' 인라인 대화를 펼치지 않는다');
        assert.equal(await page.locator('#scout-note').inputValue(), '적어 둔 스카우트 메모', l + ' 스카우트 메모 유지');
        await assertReachable('#scout-panel [data-close="scout-panel"]', l + ' 스카우트 닫기');
        await assertReachable('#scout-save', l + ' 스카우트 저장');
        await page.locator('#assist-open').click();
        await panelHidden();
        assert.equal(await page.locator('#scout-panel').evaluate(d => d.open), true, l + ' 다시 누르면 판만 닫힌다');
        assert.equal(await page.locator('#scout-note').inputValue(), '적어 둔 스카우트 메모', l + ' 닫아도 스카우트 메모 유지');
        await page.locator('#assist-open').click();
        await panelShown();
        await page.locator('#scout-cancel').click();
        await page.locator('#scout-panel').waitFor({ state: 'hidden', timeout: 8000 });
        await panelHidden();

        // 5) 번역 목록 AI에게 부탁하기 — 둘러보기를 닫지 않고 주소도 #home으로 가지 않는다
        await context.route('**/api/public/moments*', (route) => route.fulfill({ json: { items: [{ id: 'moment-m001', videoId: 'dQw4w9WgXcQ', shareId: 'public-test-000000000001', owner: { handle: 'owner1' }, treeTitle: '공개 시험 트리', title: 'Spring Concert Memories', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', thumbnail: '', note: '메모', emotion: '설렘', date: '2026-11-20', keywords: ['가수:에이'], aiTester: false, startSeconds: null, endSeconds: null }], total: 1, groups: [] } }));
        await context.route('**/api/text-translations/status', (route) => route.fulfill({ json: { ok: true, enabled: true } }));
        await page.goto(base + '/v41/?account=1&c=translate#explore/moments', { waitUntil: 'load' });
        await page.locator('#community-panel[open]').waitFor({ timeout: 10000 });
        await page.locator('#community-moments-panel').waitFor({ timeout: 10000 });
        const revealInfo = async () => {
          if (!(await page.locator('#community-moments-panel .lt-translate-picker').isVisible().catch(() => false))) {
            const info = page.locator('#community-moments-panel .moments-info-button, #community-panel .moments-info-button').first();
            if (await info.isVisible().catch(() => false)) await info.click();
          }
          await page.locator('#community-moments-panel .lt-translate-picker').waitFor({ state: 'visible', timeout: 12000 });
        };
        const openTranslateAssist = async () => {
          await page.locator('#community-moments-panel .lt-translate-picker').click();
          await page.locator('#community-moments-panel .lt-translate-menu:not([hidden]) .lt-translate-custom-trigger').click();
          await panelShown();
        };
        await revealInfo();
        await openTranslateAssist();
        assert.equal(await page.locator('#community-panel').evaluate(d => d.open), true, l + ' 번역 입구 뒤 둘러보기 창 유지');
        assert.equal(await page.evaluate(() => location.hash), '#explore/moments', l + ' 번역 입구 뒤 주소 유지');
        await assertDock('community-panel', l + '번역');
        await closePanel();
        assert.equal(await page.locator('#community-panel').evaluate(d => d.open), true, l + ' 도우미 닫으면 둘러보기 유지');
        assert.equal(await page.evaluate(() => location.hash), '#explore/moments', l + ' 닫아도 주소 유지');
        await revealInfo();
        await openTranslateAssist();
        await page.evaluate(() => document.getElementById('community-panel').close());
        await page.locator('#community-panel').waitFor({ state: 'hidden', timeout: 8000 });
        await panelHidden();
        assert.equal(await page.locator('#assist-panel').isHidden(), true, l + ' 둘러보기 창을 닫으면 판도 닫힌다');
        assert.deepEqual(problems, [], l + ' 화면 오류 없음');
      } finally { await run.context.close(); }
    }
  });
});
