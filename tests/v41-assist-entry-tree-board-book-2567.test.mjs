// #2567: 트리·보드·책 도구 줄 AI 입구 — 자리(390 넘침 0), type별 첫 말·빠른 부탁·함께 보낼 내용,
// 트리 '태그 없는 순간 채워 줘' → 제안 카드 → 한 번에 저장(가짜 창구 답).
// LT_2567_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, tidyReply, askReply } from './helpers/assist-panel.mjs';

const REQUIRE = process.env.LT_2567_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2567_REQUIRE=1 일 때 실행';

async function withBrowser(t, run) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}

// 도구 줄 넘침과 입구 자리(줄 안 또는 ⋯ 메뉴 안)를 잰다.
async function toolbarState(frame) {
  return frame.evaluate(() => {
    const bar = document.querySelector('.lt-screen-toolbar');
    const group = bar?.querySelector('.lt-toolbar-tools');
    const inTools = !!group?.querySelector('.lt-assist-entry');
    const inMenu = !!bar?.querySelector('.lt-toolbar-menu .lt-assist-entry');
    const barRect = bar?.getBoundingClientRect();
    const beyond = group ? [...group.querySelectorAll(':scope > button')].filter((el) => !el.hidden && el.getClientRects().length && el.getBoundingClientRect().right > barRect.right + 1).length : -1;
    return {
      hasBar: !!bar, inTools, inMenu,
      text: bar?.querySelector('.lt-assist-entry')?.textContent || '',
      clipped: group ? Math.max(0, group.scrollWidth - group.clientWidth) : -1,
      beyond,
    };
  });
}

async function clickEntry(frame) {
  const state = await toolbarState(frame);
  assert.ok(state.inTools || state.inMenu, '입구가 도구 줄이나 ⋯ 메뉴에 있다 ' + JSON.stringify(state));
  if (!state.inTools) await frame.locator('.lt-toolbar-more').click();
  const entry = frame.locator('.lt-assist-entry');
  await entry.waitFor({ state: 'visible', timeout: 8000 });
  await entry.click();
}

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
  return vis;
}

const contextText = (page) => page.evaluate(() => document.querySelector('#assist-panel .lt-assist-context')?.textContent || '');

const SCREENS = [
  {
    view: 'track61-tree.html', type: 'tree', label: '트리',
    greeting: '이 트리를 같이 정리해 볼까요? 태그가 빈 순간을 채우거나 소개글을 써 드릴게요.',
    context: '트리: 도우미 시험 트리 · 순간 8개 · 태그 없는 순간 5개',
    prepare: async () => {},
  },
  {
    view: 'track58-pinboard.html', type: 'board', label: '보드',
    greeting: '보드를 어떻게 꾸미고 싶으세요?',
    context: '선택한 순간: 무대 2 — 첫 소절이 시작되던 순간',
    prepare: async (frame) => {
      await frame.waitForFunction(() => !!window.LT58Board?.selection?.selectMoment, null, { timeout: 10000 });
      await frame.evaluate(() => window.LT58Board.selection.selectMoment('m2', true));
    },
  },
  {
    view: 'track59-sketchbook.html', type: 'book', label: '책',
    greeting: '책 첫 장 글이나 장 이름을 같이 써 볼까요?',
    context: '지금 장: 무대 1 — 첫 소절이 시작되던 순간',
    prepare: async () => {},
  },
];

test('#2567 입구: 트리·보드·책 도구 줄에 붙어 판을 열고 첫 말·문맥·빠른 부탁을 맞게 담는다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const screen of SCREENS) {
      for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'night']]) {
        const l = screen.label + ' ' + width + ' ' + theme;
        const run = await openAssist(browser, base, { width, height, theme, touch: width < 600, view: screen.view, answers: { ask: askReply('네, 맡겨 주세요.') } });
        try {
          const { page, frame, record } = run;
          const problems = [];
          page.on('pageerror', (error) => problems.push(error.message));
          await frame.waitForFunction(() => document.querySelector('.lt-screen-toolbar .lt-assist-entry'), null, { timeout: 10000 });
          const state = await toolbarState(frame);
          assert.ok(state.hasBar && (state.inTools || state.inMenu), l + ' 입구 자리 ' + JSON.stringify(state));
          // 줄 밖 넘침은 0이다. scrollWidth 차이 3~4px는 입구가 없던 원본 줄에도 같은 값이라 기준에 넣지 않는다.
          assert.ok(state.clipped <= 4, l + ' 도구 줄 잘림이 원본 수준을 넘지 않는다 ' + JSON.stringify(state));
          assert.equal(state.beyond, 0, l + ' 줄 밖으로 나간 단추 없음 ' + JSON.stringify(state));
          assert.ok(state.text.includes('✦') && state.text.includes('AI에게 부탁하기'), l + ' 입구 글자: ' + JSON.stringify(state.text));
          if (width >= 700) assert.ok(state.inTools, l + ' 넓은 화면에서는 줄에 바로 보인다');
          await screen.prepare(frame);
          await clickEntry(frame);
          await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
          assert.equal((await page.locator('#assist-panel [data-kind=greeting] > p').innerText()).trim(), screen.greeting, l + ' 첫 말');
          // #2688: 빠른 답 단추 줄은 트리 입구의 첫 말 아래에만 붙는다.
          assert.equal(await page.locator('#assist-panel [data-kind=greeting] [data-quick-feature]').count() > 0, screen.type === 'tree', l + ' 빠른 답 줄');
          assert.ok((await contextText(page)).includes(screen.context), l + ' 함께 보낼 내용: ' + (await contextText(page)));
          await assertContextVisible(page, l);
          if (screen.type === 'tree') {
            assert.deepEqual(await page.locator('#assist-panel button[data-feature]').allTextContents(), ['태그 없는 순간 채워 줘', '트리 소개글 써 줘', '이 트리 점검해 줘', '추가할 만한 영상 찾아 줘'], l + ' 트리 기능 부탁 넷');
            assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), ['가지 나누기 제안'], l + ' 트리 질문 부탁');
          } else if (screen.type === 'board') {
            assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), ['순간 순서 추천', '보드 제목 지어 줘', '공유할 한 줄 써 줘'], l + ' 보드 빠른 부탁');
            assert.equal(await page.locator('#assist-panel button[data-feature]').count(), 0, l + ' 트리 제안 단추는 숨긴다');
            await page.locator('#assist-panel button[data-assist-question]').first().click();
            await page.getByText('네, 맡겨 주세요.').waitFor({ timeout: 8000 });
            assert.equal(record.assistCalls.length, 1, l + ' 빠른 부탁 한 번');
            assert.equal(record.assistCalls[0].body.question, '순간 순서 추천', l + ' 빠른 부탁 문구');
            assert.deepEqual(record.assistCalls[0].body.item, { type: 'board', id: 'board', title: '보드', text: '트리: 도우미 시험 트리 · 선택한 순간: 무대 2 — 첫 소절이 시작되던 순간' }, l + ' 질문에 보드 문맥이 함께 간다');
          } else {
            assert.deepEqual(await page.locator('#assist-panel button[data-assist-question]').allTextContents(), ['첫 장 글 써 줘', '장 이름 지어 줘', '이 순간 소개 써 줘'], l + ' 책 빠른 부탁');
            assert.equal(await page.locator('#assist-panel button[data-feature]').count(), 0, l + ' 트리 제안 단추는 숨긴다');
            await page.locator('#assist-panel button[data-assist-question]').first().click();
            await page.getByText('네, 맡겨 주세요.').waitFor({ timeout: 8000 });
            assert.equal(record.assistCalls.length, 1, l + ' 빠른 부탁 한 번');
            assert.equal(record.assistCalls[0].body.question, '첫 장 글 써 줘', l + ' 빠른 부탁 문구');
            assert.deepEqual(record.assistCalls[0].body.item, { type: 'book', id: 'book', title: '책', text: '트리: 도우미 시험 트리 · 지금 장: 무대 1 — 첫 소절이 시작되던 순간' }, l + ' 질문에 책 문맥이 함께 간다');
          }
          assert.deepEqual(problems, [], l + ' 화면 오류 없음');
        } finally { await run.context.close(); }
      }
    }
  });
});

test('#2567 트리: 태그 없는 순간 채워 줘 → 제안 카드 → 한 번에 저장이 이어진다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { width: 1440, height: 900, theme: 'night', answers: { 'tree-tidy': tidyReply(['m4', 'm5']) } });
    try {
      const { page, frame, record } = run;
      await frame.waitForFunction(() => document.querySelector('.lt-screen-toolbar .lt-assist-entry'), null, { timeout: 10000 });
      await clickEntry(frame);
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const tidy = page.locator('#assist-panel button[data-feature="tree_tidy"]');
      assert.equal((await tidy.innerText()).trim(), '태그 없는 순간 채워 줘', '트리 빠른 부탁 첫째');
      await tidy.click();
      await page.locator('.lt-a2ui-choicepicker').first().waitFor({ timeout: 10000 });
      assert.deepEqual(record.assistCalls.map((c) => [c.lane, c.body]), [['tree-tidy', { tree_id: 't1' }]], '가짜 창구에 tree_id만 보낸다');
      assert.equal(await page.locator('.lt-a2ui-option').count(), 4, '순간 2개 × 태그 2개 카드');
      const save = page.locator('.lt-a2ui-button[data-variant=primary]');
      assert.equal(await save.isEnabled(), true, '처음에는 모두 체크돼 저장할 수 있다');
      await save.click();
      await page.waitForFunction(() => document.querySelector('#assist-panel .lt-assist-log')?.textContent.includes('2개 순간에 태그를 저장했어요'), null, { timeout: 10000 });
      // 저장 PUT이 문서에 반영될 때까지 기다린다(안내 문구보다 늦게 도착할 수 있다).
      const savedMoments = () => Object.fromEntries(record.workspace.state.trees[0].moments.map((m) => [m.id, m.keywords || []]));
      for (let i = 0; i < 40 && !(savedMoments().m4 || []).includes('노래:에이'); i += 1) await page.waitForTimeout(200);
      const moments = savedMoments();
      assert.deepEqual(moments.m4, ['노래:에이', '무대:가요제'], '제안 태그가 저장됐다');
      assert.deepEqual(moments.m5, ['노래:에이', '무대:가요제'], '제안 태그가 저장됐다');
      assert.deepEqual(moments.m6, [], '카드에 없는 순간은 그대로');
      assert.deepEqual(moments.m1, ['가수:에이'], '이미 있던 태그는 그대로');
    } finally { await run.context.close(); }
  });
});

// 운영 자료·외부 창구 없이 화면과 저장 경로를 통과한다. 질문으로 링크를 보내지 않는다.
function completion(name, args) {
  const done = { status: 'ok', profile_version: 'lovetree.assist.v1', tools_supported: true,
    next_action: { mode: 'tree_tidy', scope: 'tree' }, tool_call: { name, arguments: args } };
  return `event: delta\ndata: {"delta":"이렇게 할까요?"}\n\nevent: complete\ndata: ${JSON.stringify(done)}\n\n`;
}

async function assertReadable(button) {
  await button.hover();
  const ratio = await button.evaluate(el => {
    function luminance(color) {
      const channels = color.match(/[\d.]+/g).slice(0, 3).map(value => Number(value) / 255)
        .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      return channels.reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
    }
    const style = getComputedStyle(el);
    const fg = luminance(style.color), bg = luminance(style.backgroundColor);
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
  });
  assert.ok(ratio >= 4.5, `마우스를 올린 확인 단추 대비 ${ratio}`);
}

async function askTool(page, text) {
  await page.locator('#assist-panel textarea[maxlength="500"][enterkeyhint="send"]').fill(text);
  await page.locator('#assist-panel .lt-assist-send').click();
}

test('도구 카드: 1440·390 밤·정원에서 링크 입력은 로컬만, 취소와 공개 이중 확인, 되돌리기', { skip: SKIP, timeout: 140000 }, async t => {
  await withBrowser(t, async (browser, base) => {
    for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
      const run = await openAssist(browser, base, { width, height: width === 390 ? 844 : 900, theme });
      const { page, record } = run;
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        const original = structuredClone(record.workspace.state.trees[0].moments);
        const shared = theme === 'garden';
        const sent = [];
        await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true,
          trees: shared ? [{ treeId: 't1', shareId: 'public-test-000000000001' }] : [] } }));
        await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { enabled: true, screenContextEnabled: true, toolExecutionEnabled: true } }));
        await page.route('**/api/ai-assist/ask', route => {
          sent.push(route.request().postDataJSON());
          return route.fulfill({ contentType: 'text/event-stream', headers: { 'x-lt-assist-tools': '1' },
            body: completion('add_moment', { target: 'current_tree' }) });
        });
        await page.locator('#assist-toggle').click();
        await askTool(page, '링크로 새 순간을 담고 싶어');
        await page.getByText('이렇게 할까요?', { exact: true }).waitFor({ timeout: 7000 });
        assert.ok(sent[0].tool_names?.includes('add_moment'), '첫 질문의 도구 선언');
        assert.ok(sent[0].tool_names.length <= 32);
        if (!shared) assert.equal(sent[0].screen_context.items.length, 0);
        const card = page.locator('#assist-panel [data-tool="add_moment"]');
        await card.waitFor({ timeout: 5000 });
        assert.equal(await page.locator('[data-next-action]').count(), 0);
        assert.equal(record.puts.length, 0);
        await card.locator('[data-step="cancel"]').click();
        assert.equal(record.puts.length, 0);
        await askTool(page, '링크를 직접 넣어서 담을게');
        const url = 'https://example.test/spring';
        await card.locator('input[type=url]').fill(url, { timeout: 5000 });
        await card.locator('[data-step="preview"]').click();
        const confirm = card.locator('[data-step="confirm"]');
        await confirm.waitFor({ timeout: 5000 });
        await assertReadable(confirm);
        await confirm.scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-lt-theme')),
          theme === 'garden' ? 'garden' : null, '실제 테마');
        const geometry = await card.evaluate(el => {
          const button = el.querySelector('[data-step="confirm"]');
          const r = button.getBoundingClientRect();
          return { fits: el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth,
            hit: button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)), height: r.height };
        });
        assert.ok(geometry.fits && geometry.hit && geometry.height >= 44, JSON.stringify({ width, theme, geometry }));
        assert.equal(record.puts.length, 0);
        await confirm.click();
        if (shared) {
          const publish = card.locator('[data-step="publish"]');
          await publish.waitFor({ timeout: 5000 });
          assert.equal(record.puts.length, 0);
          await assertReadable(publish);
          await publish.click();
        }
        const undo = page.locator('#undo-feedback:not([hidden]) button');
        await undo.waitFor({ timeout: 8000 });
        const saved = () => record.workspace.state.trees[0].moments;
        assert.equal(saved().length, original.length + 1);
        assert.ok(saved().some(moment => moment.url === url));
        const restored = page.waitForResponse(res => res.url().endsWith('/api/workspace') && res.request().method() === 'PUT', { timeout: 8000 });
        await undo.click();
        await restored;
        assert.deepEqual(saved().map(m => [m.id, m.title, m.parentId, m.note]), original.map(m => [m.id, m.title, m.parentId, m.note]));
        assert.equal(sent.length, 2);
        assert.equal(JSON.stringify(sent).includes(url), false);
        assert.deepEqual(errors, []);
      } finally { await run.context.close(); }
    }
  });
});
