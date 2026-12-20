// #2613 추천 칸 접기 → #2960 넓은 화면은 입력 중에도 추천을 그대로 두고, 좁은 화면·자판일 때만 한 줄 가로 스크롤 칩으로 줄인다.
// #2960 바닥 줄은 첫 화면 맨 아래에서만, 도우미 판이 열리면 숨긴다 · 떠 있던 '러브트리 5 미리 보기' 단추 제거(계정 메뉴에 같은 링크).
// #2961 진행 단계 줄(생각 원문 없음)·끝나면 '어떻게 답했나 보기'로 펼침, 새 트리 요청 → 이름·공개 여부 확인 카드 → 기존 저장 길로 만들기.
// LT_2613_REQUIRE=1 일 때 실행(CI 화면 잡).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, tidyReply, askReply } from './helpers/assist-panel.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const REQUIRE = process.env.LT_2613_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2613_REQUIRE=1 일 때 실행';

async function withBrowser(t, run) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}

const toggleOf = (page) => page.locator('#assist-panel .lt-assist-suggest-toggle');
const suggestOf = (page) => page.locator('#assist-panel .lt-assist-suggest');
const foldOf = (page) => page.locator('#assist-panel .lt-assist-suggest-fold');
const stripOf = (page) => page.locator('#assist-panel .lt-assist-suggest-open');

async function openTyped(page, content) {
  if (!content) {
    await page.locator('#assist-toggle').click();
  } else {
    await page.evaluate((c) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: c } })), content);
  }
  await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
}

const TYPES = [
  { label: '기본', content: null },
  { label: 'translate', content: { type: 'translate', id: 'c1', title: '번역', text: '오늘 무대에 오른 노래' } },
  { label: 'help', content: { type: 'help', id: 'settings', title: '사용법', text: '설정: 계정' } },
  { label: 'quickadd', content: { type: 'quickadd', id: 'quickadd', title: '쉬운 추가', text: '주소: https://youtu.be/x' } },
  { label: 'tree', content: { type: 'tree', id: 'tree', title: '트리', text: '트리: 도우미 시험 트리 · 순간 8개 · 태그 없는 순간 5개' } },
  { label: 'board', content: { type: 'board', id: 'board', title: '보드', text: '트리: 도우미 시험 트리 · 선택한 순간: 무대 2' } },
  { label: 'book', content: { type: 'book', id: 'book', title: '책', text: '트리: 도우미 시험 트리 · 지금 장: 무대 1' } },
];

async function assertWideOpen(page, label) {
  assert.equal(await suggestOf(page).isVisible(), true, label + ' 추천 칸 보임');
  assert.equal(await page.locator('#assist-panel').getAttribute('data-suggest-compact'), null, label + ' 넓은 화면(칩 아님)');
  assert.equal(await page.locator('#assist-panel .lt-assist-suggest-title').isVisible(), true, label + ' 제목 그대로');
  assert.equal(await foldOf(page).isVisible(), true, label + ' 머리 접기 단추 보임');
  assert.equal((await toggleOf(page).innerText()).trim(), '✦ 추천', label + ' 추천 단추 글자');
  assert.equal(await toggleOf(page).getAttribute('aria-expanded'), 'true', label + ' aria-expanded=true');
  assert.equal(await stripOf(page).isVisible(), false, label + ' 추천 펼치기 줄 없음');
}

async function assertCompactChips(page, label) {
  assert.equal(await page.locator('#assist-panel').getAttribute('data-suggest-compact'), '', label + ' 칩 모드');
  assert.equal(await suggestOf(page).isVisible(), true, label + ' 칩 줄이 보인다(완전히 접지 않음)');
  assert.equal(await stripOf(page).isVisible(), false, label + ' 완전히 접는 줄 없음');
  assert.equal(await toggleOf(page).isVisible(), false, label + ' 접기 단추 숨김');
  assert.equal(await page.locator('#assist-panel .lt-assist-suggest-head').isVisible(), false, label + ' 제목 줄 숨김');
  const layout = await page.evaluate(() => {
    const list = document.querySelector('#assist-panel .lt-assist-suggest-list');
    const buttons = [...list.querySelectorAll('.lt-assist-suggest-btn')].filter(el => el.getClientRects().length);
    const tops = buttons.map(el => Math.round(el.getBoundingClientRect().top));
    const cs = getComputedStyle(list);
    return { wrap: cs.flexWrap, overflowX: cs.overflowX, rows: new Set(tops).size, buttons: buttons.length, height: Math.round(document.querySelector('#assist-panel .lt-assist-suggest').getBoundingClientRect().height) };
  });
  assert.equal(layout.wrap, 'nowrap', label + ' 한 줄');
  assert.equal(layout.overflowX, 'auto', label + ' 가로 스크롤');
  assert.equal(layout.rows, 1, label + ' 칩 모두 한 줄 ' + JSON.stringify(layout));
  assert.ok(layout.buttons > 0 && layout.height <= 80, label + ' 칩 줄 높이 ' + JSON.stringify(layout));
}

async function toHome(page) {
  await page.locator('.brand').click();
  await page.waitForFunction(() => document.body.classList.contains('home-screen') &&
    !!document.getElementById('view')?.contentDocument?.getElementById('orbit')?.shadowRoot?.querySelector('.center .actions button[data-do]'), null, { timeout: 15000 });
}

test('#2960 넓은 화면(1440): 입력 중·질문 뒤에도 추천을 그대로 두고, 직접 접기만 접는다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const { label, content } of TYPES) {
      const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: { ask: askReply('네, 맡겨 주세요.'), 'tree-tidy': tidyReply(['m4']) } });
      try {
        const { page } = run;
        await openTyped(page, content);
        await assertWideOpen(page, label + ' 처음 열면');

        const input = page.locator('#assist-panel textarea');
        await input.click();
        await input.fill('이건 어때요?');
        await assertWideOpen(page, label + ' 입력 중');
        await input.focus();
        await page.keyboard.press('Enter');
        await page.locator('.lt-assist-log').getByText(/완료 · \d+초/).last().waitFor({ timeout: 10000 });
        await assertWideOpen(page, label + ' 질문 뒤');

        // 바깥(대화 칸)을 눌러도 넓은 화면에서는 접히지 않는다.
        await page.locator('.lt-assist-log').click();
        await assertWideOpen(page, label + ' 바깥누름 뒤');

        // 직접 접기 단추를 눌렀을 때만 접히고, 추천 펼치기·✦ 추천 단추로 다시 편다.
        await foldOf(page).click();
        assert.equal(await suggestOf(page).isVisible(), false, label + ' 직접 접기');
        assert.equal(await stripOf(page).innerText(), ko['assist.suggest.expand'], label + ' 추천 펼치기 줄');
        await stripOf(page).click();
        await assertWideOpen(page, label + ' 펼치기로 복귀');
        await toggleOf(page).click();
        assert.equal(await toggleOf(page).getAttribute('aria-expanded'), 'false', label + ' ✦ 추천으로 접힘');
        await toggleOf(page).click();
        await assertWideOpen(page, label + ' ✦ 추천으로 펼침');
      } finally { await run.context.close(); }
    }
  });
});

test('#2960 좁은 화면(390·768): 입력 중·질문 뒤에도 한 줄 가로 스크롤 칩으로 남는다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height, touch] of [[390, 844, true], [768, 900, false]]) {
      const run = await openAssist(browser, base, { width, height, theme: 'night', touch, answers: { ask: askReply('네, 맡겨 주세요.') } });
      try {
        const { page } = run;
        await openTyped(page, TYPES[4].content);
        await assertCompactChips(page, width + ' 처음 열면');
        const input = page.locator('#assist-panel textarea');
        await input.click();
        await input.fill('이건 어때요?');
        await assertCompactChips(page, width + ' 입력 중');
        await input.press('Enter');
        await page.locator('.lt-assist-log').getByText(/완료 · \d+초/).last().waitFor({ timeout: 10000 });
        await assertCompactChips(page, width + ' 질문 뒤');
      } finally { await run.context.close(); }
    }
  });
});

test('#2960 겹침 0: 1440·1377·1280·768·390 첫 화면에서 도우미 판이 열리면 바닥 줄은 숨고 떠 있는 5 단추가 없다', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[1440, 900], [1377, 900], [1280, 900], [768, 900], [390, 844]]) {
      const run = await openAssist(browser, base, { width, height, theme: 'night', touch: width < 600, answers: {} });
      try {
        const { page } = run;
        await toHome(page);
        const before = await page.evaluate(() => {
          const links = document.querySelector('.home-links');
          const cs = getComputedStyle(links), rect = links.getBoundingClientRect();
          return {
            visible: cs.display !== 'none' && cs.visibility !== 'hidden' && rect.width > 0 && rect.height > 0,
            homeV5: !!document.getElementById('home-v5'),
            accountV5: document.getElementById('account-v5')?.getAttribute('href') || '',
            accountV5Label: document.getElementById('account-v5')?.textContent?.trim() || ''
          };
        });
        if (width >= 1280) assert.equal(before.visible, true, width + ' 첫 화면 맨 아래 바닥 줄');
        assert.equal(before.homeV5, false, width + ' 떠 있던 러브트리 5 미리 보기 단추 없음');
        assert.equal(before.accountV5, '/v5/?lang=ko', width + ' 계정 메뉴에 지금 화면 언어를 붙인 /v5/ 링크');
        assert.ok(before.accountV5Label.length > 0, width + ' 계정 메뉴 링크 이름');

        await page.locator('#assist-toggle').click();
        await page.locator('#assist-panel:not([hidden])').waitFor();
        await page.waitForTimeout(250);
        const after = await page.evaluate(() => {
          const panel = document.getElementById('assist-panel');
          const pr = panel.getBoundingClientRect();
          const links = document.querySelector('.home-links');
          const lr = links.getBoundingClientRect(), ls = getComputedStyle(links);
          const items = [...document.querySelectorAll('.home-links > *')]
            .filter(el => el.getClientRects().length && getComputedStyle(el).display !== 'none')
            .map(el => el.getBoundingClientRect());
          const overlap = items.filter(r => r.left < pr.right && r.right > pr.left && r.top < pr.bottom && r.bottom > pr.top).length;
          const v5 = [...document.querySelectorAll('#home-v5, .home-v5-link')].filter(el => el.getClientRects().length && getComputedStyle(el).display !== 'none').length;
          const suggest = panel.querySelector('.lt-assist-suggest')?.getBoundingClientRect();
          const compose = panel.querySelector('.lt-assist-compose')?.getBoundingClientRect();
          const innerOverlap = suggest && compose ? Math.max(0, Math.round(suggest.bottom - compose.top)) : 0;
          const topLink = [...document.querySelectorAll('#account-popover a[role="menuitem"]')].find(a => a.id === 'account-v5');
          return {
            linksShown: ls.display !== 'none' && ls.visibility !== 'hidden' && lr.width > 0 && lr.height > 0,
            overlap, v5, innerOverlap,
            panelInView: pr.left >= -1 && pr.right <= innerWidth + 1 && pr.bottom <= innerHeight + 1,
            accountV5: !!topLink
          };
        });
        assert.equal(after.linksShown, false, width + ' 판이 열리면 바닥 줄 숨김');
        assert.equal(after.overlap, 0, width + ' 바닥 줄·판 겹침 0');
        assert.equal(after.v5, 0, width + ' 판 위에 떠 있는 5 미리 보기 0');
        assert.equal(after.innerOverlap, 0, width + ' 추천 칸·입력 칸 겹침 0');
        assert.equal(after.panelInView, true, width + ' 판이 화면 안에 든다');
        assert.equal(after.accountV5, true, width + ' 계정 메뉴에 5 미리 보기 링크 유지');

        // 판을 닫으면 넓은 첫 화면에서는 바닥 줄이 다시 보인다.
        await page.locator('#assist-panel .lt-assist-close').click();
        const closed = await page.evaluate(() => {
          const links = document.querySelector('.home-links'), cs = getComputedStyle(links), rect = links.getBoundingClientRect();
          return cs.display !== 'none' && rect.width > 0 && rect.height > 0;
        });
        if (width >= 1280) assert.equal(closed, true, width + ' 판을 닫으면 바닥 줄 복귀');
      } finally { await run.context.close(); }
    }
  });
});

test('#2961 진행 단계: 일반 창구 진행 이벤트를 짧은 줄로 그려 주고 끝나면 접어 어떻게 답했나 보기로 펼친다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 1440, height: 900, theme: 'night', answers: {},
      init: () => {
        window.__asks = [];
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = String(input?.url ?? input);
          if (!url.includes('/api/ai-assist/ask')) return originalFetch(input, init);
          let controller;
          const body = new ReadableStream({ start(c) { controller = c; } });
          window.__asks.push({ push: (s) => controller.enqueue(new TextEncoder().encode(s)), close: () => controller.close() });
          return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
        };
      }
    });
    try {
      const { page } = run;
      const push = (s) => page.evaluate((x) => window.__asks.at(-1).push(x), s);
      const pushProgress = (stage, extra = {}) => push('event: progress\ndata: ' + JSON.stringify({ stage, ...extra }) + '\n\n');
      const pushDelta = (text) => push('event: delta\ndata: ' + JSON.stringify({ delta: text }) + '\n\n');
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor();
      const input = page.locator('#assist-panel textarea');
      await input.fill('화면을 설명해 줘');
      await input.press('Enter');
      await page.waitForFunction(() => window.__asks.length === 1);
      const log = page.locator('#assist-panel .lt-assist-log');
      await log.getByText(new RegExp(ko['assist.steps.screen'] + ' · \\d+초')).waitFor();
      await pushProgress('accepted');
      await pushProgress('model_started');
      await log.getByText(new RegExp(ko['assist.steps.choose'] + ' · \\d+초')).waitFor();
      await pushProgress('tool_selected', { tool: 'edit_moment' });
      await log.getByText(new RegExp('순간 고치기 확인 중 · \\d+초')).waitFor();
      await pushDelta('받는 중인 답');
      await log.getByText(new RegExp(ko['assist.steps.writing'] + ' · \\d+초')).waitFor();
      const live = await page.locator('#assist-panel .lt-assist-steps .lt-assist-step').allInnerTexts();
      assert.ok(live.some(s => s.includes('화면을 살펴보는 중')), '화면 단계 줄 ' + JSON.stringify(live));
      assert.ok(live.some(s => s.includes('할 수 있는 일 고르는 중')), '고르는 단계 줄');
      assert.ok(live.some(s => s.includes('순간 고치기 확인 중')), '도구 확인 단계 줄');
      assert.ok(live.some(s => s.includes('답 쓰는 중')), '쓰는 단계 줄');
      assert.doesNotMatch(await log.innerText(), /edit_moment|reasoning|생각 원문/, '생각 원문·내부 도구 이름은 보이지 않는다');
      await push('event: complete\ndata: ' + JSON.stringify({ status: 'ok' }) + '\n\n');
      await page.evaluate(() => window.__asks.at(-1).close());
      await log.getByText('받는 중인 답').last().waitFor();
      assert.equal(await page.locator('#assist-panel .lt-assist-steps .lt-assist-step').count(), 0, '끝나면 실시간 단계 줄은 접힌다');
      const details = page.locator('#assist-panel .lt-assist-steps-done');
      await details.waitFor();
      assert.equal(await details.getAttribute('open'), null, '기본은 접힘');
      const summary = details.locator('summary');
      assert.match(await summary.innerText(), new RegExp(ko['assist.progress.done'].replace('{sec}', '\\d+').replace(' · ', ' · ')));
      assert.match(await summary.innerText(), new RegExp(ko['assist.steps.show']));
      await summary.click();
      assert.equal(await details.getAttribute('open'), '', '어떻게 답했나 보기로 펼침');
      const doneSteps = await details.locator('.lt-assist-step').allInnerTexts();
      for (const label of ['화면을 살펴보는 중', '할 수 있는 일 고르는 중', '순간 고치기 확인 중', '답 쓰는 중']) {
        assert.ok(doneSteps.some(s => s.includes(label)), '펼친 단계에 ' + label + ' ' + JSON.stringify(doneSteps));
      }
    } finally { await run.context.close(); }
  });
});

test('#2961 새 트리 요청: 첫 화면에서 확인 카드(이름·공개 여부) → 미리보기 → 기존 저장 길로 새 트리를 만들고 공개 설정', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: {} });
    try {
      const { page, record } = run;
      await toHome(page);
      await page.route('**/api/community/me/public-trees', r => r.fulfill({ json: { ok: true, trees: [] } }));
      await page.route('**/api/ai-assist/status', r => r.fulfill({ json: { ok: true, enabled: true, findEnabled: false, reviewEnabled: false, screenContextEnabled: true, toolExecutionEnabled: true } }));
      let asked = null;
      await page.route('**/api/ai-assist/ask', r => {
        asked = r.request().postDataJSON();
        const sse = 'event: progress\ndata: {"stage":"accepted"}\n\n' +
          'event: progress\ndata: {"stage":"model_started"}\n\n' +
          'event: progress\ndata: {"stage":"tool_selected","tool":"create_tree"}\n\n' +
          'event: complete\ndata: ' + JSON.stringify({ status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true, tool_call: { name: 'create_tree', arguments: {} } }) + '\n\n';
        return r.fulfill({ contentType: 'text/event-stream', headers: { 'x-lt-assist-tools': '1' }, body: sse });
      });
      let visibilityBody = null;
      await page.route('**/api/trees/*/visibility', r => { visibilityBody = r.request().postDataJSON(); return r.fulfill({ json: { ok: true, visibility: 'public' } }); });
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor();
      await page.waitForTimeout(250);
      const input = page.locator('#assist-panel textarea');
      await input.fill('트리 만들고 싶어');
      await input.press('Enter');
      const card = page.locator('#assist-panel .lt-assist-tool[data-tool="create_tree"]');
      await card.waitFor({ timeout: 10000 });
      assert.ok(asked?.tool_names?.includes('create_tree'), '첫 화면 문맥에도 create_tree 도구가 선언된다');
      assert.equal(asked?.screen_context?.screen, 'home', '첫 화면 문맥');
      assert.equal(await card.locator('button[data-open-first-journey]').isVisible(), true, '새 트리 만들기 판 열기 단추');
      assert.match(await card.innerText(), /트리 이름[\s\S]*공개[\s\S]*나만 보기|트리 이름[\s\S]*공개/, '이름·공개 여부를 묻는다');
      await card.locator('input[type=text]').fill('겨울 트리');
      await card.locator('input[type=checkbox]').check();
      const preview = card.locator('.lt-assist-tool-actions button[data-step="preview"]');
      assert.equal(await preview.innerText(), ko['assist.tool.preview']);
      await preview.click();
      await page.waitForFunction(() => /겨울 트리/.test(document.querySelector('#assist-panel .lt-assist-tool[data-tool="create_tree"] .lt-assist-tool-contents')?.textContent || ''));
      const summary = await card.locator('.lt-assist-tool-contents').innerText();
      assert.match(summary, /트리 이름: 겨울 트리/);
      assert.match(summary, /공개: 공개/, '공개 여부 미리보기');
      const confirm = card.locator('.lt-assist-tool-actions button[data-step="confirm"]');
      assert.equal(await confirm.innerText(), ko['assist.tool.confirm']);
      const putPromise = page.waitForRequest(req => req.url().endsWith('/api/workspace') && req.method() === 'PUT', { timeout: 10000 });
      await confirm.click();
      const put = await putPromise;
      const state = put.postDataJSON().state;
      const created = state.trees.find(tree => tree.title === '겨울 트리');
      assert.ok(created, '기존 workspace 저장 API로 새 트리가 저장된다 ' + JSON.stringify(state.trees.map(t => [t.title, t.moments?.length])));
      assert.deepEqual(created.moments, [], '이름·공개 여부만으로 만든 빈 트리(새 표 없음)');
      for (let i = 0; i < 50 && !visibilityBody; i += 1) await page.waitForTimeout(100);
      assert.deepEqual(visibilityBody, { visibility: 'public' }, '공개를 골랐으면 기존 공개 설정 길을 쓴다');
      await page.locator('#assist-panel .lt-assist-log').getByText(ko['assist.tree.created'].replace('{name}', '겨울 트리')).waitFor({ timeout: 10000 });
      assert.ok(record.puts.length >= 1, '가짜 서버가 저장을 받았다');
    } finally { await run.context.close(); }
  });
});

test('#3022 새 트리 요청(ja·es·pt·th): 모델 답에 tool_call이 없어도 질문 낱말로 확인 카드를 띄운다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const cases = [
      ['ja', '新しいツリーを作って', '新しいツリーを作成します。確認カードから名前と公開範囲を設定してください。'],
      ['es', 'Crea un árbol nuevo', 'Voy a crear un árbol nuevo.'],
      ['pt', 'Criar uma árvore nova', 'Vou criar uma árvore nova.'],
      ['th', 'สร้างต้นไม้ใหม่', 'จะสร้างต้นไม้ใหม่ให้ค่ะ']
    ];
    for (const [lang, question, answer] of cases) {
      const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: {} });
      try {
        const { page } = run;
        await toHome(page);
        await page.route('**/api/community/me/public-trees', r => r.fulfill({ json: { ok: true, trees: [] } }));
        await page.route('**/api/ai-assist/status', r => r.fulfill({ json: { ok: true, enabled: true, findEnabled: false, reviewEnabled: false, screenContextEnabled: true, toolExecutionEnabled: true } }));
        let asked = null;
        await page.route('**/api/ai-assist/ask', r => {
          asked = r.request().postDataJSON();
          const sse = 'event: progress\ndata: {"stage":"accepted"}\n\n' +
            'event: delta\ndata: ' + JSON.stringify({ delta: answer }) + '\n\n' +
            'event: complete\ndata: ' + JSON.stringify({ status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true, tool_call: null }) + '\n\n';
          return r.fulfill({ contentType: 'text/event-stream', headers: { 'x-lt-assist-tools': '1' }, body: sse });
        });
        await page.locator('#assist-toggle').click();
        await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        const input = page.locator('#assist-panel textarea');
        await input.fill(question);
        await input.press('Enter');
        const card = page.locator('#assist-panel .lt-assist-tool[data-tool="create_tree"]');
        await card.waitFor({ timeout: 10000 });
        assert.ok(asked?.tool_names?.includes('create_tree'), lang + ' 도구가 선언된다');
        assert.match(await card.innerText(), /트리 이름|名前|nombre|nome|ชื่อ/, lang + ' 확인 카드에 이름 칸');
        assert.equal(await page.locator('#assist-panel .lt-assist-tool[data-tool="create_tree"] input[type=text]').count(), 1, lang + ' 이름 입력 칸 하나');
      } finally { await run.context.close(); }
    }
  });
});

test('#2977 도우미 판 위 계정 메뉴: 오른쪽·왼쪽·떠 있기 × 1280·2560·390에서 메뉴 항목 elementFromPoint가 메뉴 자신', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[1280, 900], [2560, 1440], [390, 844]]) {
      for (const [mode, side] of [['dock', 'right'], ['dock', 'left'], ['float', 'right']]) {
        const tag = width + ' ' + mode + ' ' + side;
        const run = await openAssist(browser, base, { width, height, theme: 'night', touch: width < 600, answers: {} });
        try {
          const { page } = run;
          await page.locator('#assist-toggle').click();
          await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
          await page.evaluate(({ mode, side }) => {
            const buttons = document.querySelectorAll('#assist-panel .lt-assist-dockbar button');
            let layout = JSON.parse(localStorage.getItem('lt41.assistLayout') || '{"mode":"dock","side":"right","width":400,"float":null}');
            if (layout.side !== side) {
              buttons[0].click();
              layout = JSON.parse(localStorage.getItem('lt41.assistLayout') || '{"mode":"dock","side":"right","width":400,"float":null}');
            }
            if (layout.mode !== mode) buttons[1].click();
          }, { mode, side });
          await page.waitForTimeout(200);
          if (width === 390) {
            // 390은 아래 판이 화면을 덮는 전체 크기에서도 계정 메뉴가 위에 떠야 한다.
            const size = page.locator('#assist-panel .lt-assist-size');
            if (await size.isVisible() && await size.getAttribute('aria-pressed') === 'false') await size.click();
            await page.waitForTimeout(150);
          }
          const panel = await page.evaluate(() => {
            const el = document.getElementById('assist-panel');
            return { side: el.dataset.side, float: el.hasAttribute('data-float'), mode: el.dataset.mode };
          });
          if (width >= 1100) {
            assert.equal(panel.side, side, tag + ' 판을 붙일 쪽');
            assert.equal(panel.float, mode === 'float', tag + ' 떠 있기 모드');
          } else {
            assert.equal(panel.mode, 'full', tag + ' 390 판 전체 크기');
          }
          await page.locator('#account-avatar').click();
          await page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 5000 });
          const got = await page.evaluate(() => {
            const pop = document.getElementById('account-popover');
            const assist = document.getElementById('assist-panel');
            const pr = assist.getBoundingClientRect(), mr = pop.getBoundingClientRect();
            const overlap = Math.max(0, Math.min(pr.right, mr.right) - Math.max(pr.left, mr.left)) * Math.max(0, Math.min(pr.bottom, mr.bottom) - Math.max(pr.top, mr.top));
            const items = [...pop.querySelectorAll('[role="menuitem"], [role="switch"]')].filter(el => el.getClientRects().length && !el.hidden);
            const hits = [];
            for (const el of items) {
              el.scrollIntoView({ block: 'nearest' });
              const r = el.getBoundingClientRect();
              const at = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
              hits.push({ id: el.id || el.textContent.trim().slice(0, 16), ok: !!at && (at === el || el.contains(at)) });
            }
            return {
              portal: pop.parentElement === document.body,
              zPop: Number(getComputedStyle(pop).zIndex), zPanel: Number(getComputedStyle(assist).zIndex),
              overlap: Math.round(overlap), panelOverlap: overlap > 0,
              hits, v5: hits.find(hit => hit.id === 'account-v5')
            };
          });
          assert.equal(got.portal, true, tag + ' 계정 메뉴는 머리줄 밖 body 포털');
          assert.ok(got.zPop > got.zPanel, tag + ' 메뉴 쌓임 순서가 판보다 위 ' + got.zPop + ' > ' + got.zPanel);
          assert.deepEqual(got.hits.filter(hit => !hit.ok), [], tag + ' 모든 메뉴 항목 elementFromPoint가 메뉴 자신');
          assert.ok(got.v5 && got.v5.ok, tag + ' 러브트리 5 미리 보기(#account-v5)를 누를 수 있다');
        } finally { await run.context.close(); }
      }
    }
  });
});

test('#2977 진행 단계: 기다리는 동안 이벤트가 없어도 시간 기준으로 글이 2번 바뀌고 답 쓰기는 첫 글자 때만, 끝나면 접힘', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, {
      width: 1440, height: 900, theme: 'night', answers: {},
      init: () => {
        window.__asks = [];
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input, init) => {
          const url = String(input?.url ?? input);
          if (!url.includes('/api/ai-assist/ask')) return originalFetch(input, init);
          let controller;
          const body = new ReadableStream({ start(c) { controller = c; } });
          window.__asks.push({ push: (s) => controller.enqueue(new TextEncoder().encode(s)), close: () => controller.close() });
          return Promise.resolve(new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } }));
        };
      }
    });
    try {
      const { page } = run;
      const push = (text) => page.evaluate((x) => window.__asks.at(-1).push(x), text);
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor();
      const input = page.locator('#assist-panel textarea');
      await input.fill('화면을 설명해 줘');
      await input.press('Enter');
      await page.waitForFunction(() => window.__asks.length === 1);
      const log = page.locator('#assist-panel .lt-assist-log');
      const current = page.locator('#assist-panel .lt-assist-step-current');
      await current.filter({ hasText: ko['assist.steps.screen'] }).waitFor({ timeout: 5000 });
      await current.filter({ hasText: ko['assist.steps.choose'] }).waitFor({ timeout: 6000 });
      await current.filter({ hasText: ko['assist.steps.toolUnknown'] + ' 확인 중' }).waitFor({ timeout: 6000 });
      const live = await page.locator('#assist-panel .lt-assist-steps .lt-assist-step').allInnerTexts();
      assert.ok(live.some(text => text.includes('화면을 살펴보는 중')), '화면 단계 줄 ' + JSON.stringify(live));
      assert.ok(live.some(text => text.includes('할 수 있는 일 고르는 중')), '고르는 단계 줄 ' + JSON.stringify(live));
      assert.ok(live.some(text => text.includes('도구 확인 중')), '도구 확인 단계 줄 ' + JSON.stringify(live));
      assert.equal(live.some(text => text.includes('답 쓰는 중')), false, '첫 글자 전에는 답 쓰는 단계를 지어내지 않는다');

      await push('event: delta\ndata: ' + JSON.stringify({ delta: '첫 글자' }) + '\n\n');
      await current.filter({ hasText: ko['assist.steps.writing'] }).waitFor({ timeout: 5000 });
      await push('event: complete\ndata: ' + JSON.stringify({ status: 'ok' }) + '\n\n');
      await page.evaluate(() => window.__asks.at(-1).close());
      await log.getByText('첫 글자').last().waitFor({ timeout: 5000 });
      assert.equal(await page.locator('#assist-panel .lt-assist-steps .lt-assist-step').count(), 0, '끝나면 실시간 단계 줄은 사라진다');
      const details = page.locator('#assist-panel .lt-assist-steps-done');
      await details.waitFor({ timeout: 5000 });
      assert.equal(await details.getAttribute('open'), null, '완료 기록은 접힌 채로');
      await details.locator('summary').click();
      assert.equal(await details.getAttribute('open'), '', '어떻게 답했나 보기로 펼침');
      const done = await details.locator('.lt-assist-step').allInnerTexts();
      for (const label of ['화면을 살펴보는 중', '할 수 있는 일 고르는 중', '도구 확인 중', '답 쓰는 중']) {
        assert.ok(done.some(text => text.includes(label)), '펼친 기록에 ' + label + ' ' + JSON.stringify(done));
      }
    } finally { await run.context.close(); }
  });
});
