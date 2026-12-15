// #2567: 트리·보드·책 도구 줄 AI 입구 — 자리(390 넘침 0), type별 첫 말·빠른 부탁·함께 보낼 내용,
// 트리 '태그 없는 순간 채워 줘' → 제안 카드 → 한 번에 저장(가짜 창구 답).
// LT_2567_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { assistWorkspace, openAssist, tidyReply, askReply } from './helpers/assist-panel.mjs';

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

test('지도: 390×740과 1440×900에서 도우미 입구가 바로 보이고 같은 판을 연다', { skip: SKIP, timeout: 60000 }, async t => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[390, 740], [1440, 900]]) {
      const workspace = assistWorkspace({ patch: { m7: { date: '2026-02-01' }, m8: { date: '2026-02-07' } } });
      const { context, page, frame, record } = await openAssist(browser, base, { width, height, workspace, view: 'track56-network.html' });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      try {
        await frame.waitForFunction(() => window.__lt?.labels().length > 0);
        const entry = frame.locator('.lt-screen-toolbar .lt-assist-entry');
        assert.equal(await entry.count(), 1, `${width}: 입구 하나`);
        assert.ok(await entry.isVisible(), `${width}: 더보기 밖에 보인다`);
        const metrics = await entry.evaluate(el => {
          const r = el.getBoundingClientRect();
          const peers = [...el.closest('.lt-screen-toolbar').querySelectorAll('button')].filter(b => b !== el && b.getClientRects().length);
          const gaps = peers.map(b => b.getBoundingClientRect()).map(p => Math.max(r.left - p.right, p.left - r.right));
          const canvas = document.querySelector('#stage');
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          const values = new Uint32Array(pixels.buffer);
          // 도구 줄의 보이는 높이와 실제 누름 영역을 구분한다. 판이 가린 점도 빼고 잰다.
          const host = frameElement.getBoundingClientRect();
          const x0 = Math.ceil(r.left + r.width / 2 - 22);
          const y0 = Math.ceil(r.top + r.height / 2 - 22);
          const hits = (x, y) => parent.document.elementFromPoint(host.left + x, host.top + y) === frameElement &&
            el.contains(document.elementFromPoint(x, y));
          const columns = Array.from({ length: 44 }, (_, i) => x0 + i);
          let h = 0;
          while (h < 44 && columns.every(x => hits(x, y0 + h))) h++;
          return { w: r.width, h, visualHeight: r.height, fs: parseFloat(getComputedStyle(el).fontSize), gap: Math.min(...gaps),
            drawn: values.some(v => v !== values[0]), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
            overflow: document.documentElement.scrollWidth - innerWidth,
            hit: el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
        });
        assert.equal(metrics.visualHeight, 36, `${width}: 다른 도구 줄 단추와 같은 표시 높이`);
        assert.ok(metrics.w >= 44 && metrics.h >= 44 && metrics.fs >= 13 && metrics.gap >= 4, JSON.stringify(metrics));
        assert.ok(metrics.inside && metrics.hit && metrics.drawn && metrics.overflow === 0, JSON.stringify(metrics));
        await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { enabled: true, screenContextEnabled: true, toolExecutionEnabled: true } }));
        if (width === 1440) {
          for (const selector of ['#mapConnectBtn', '#mapFlyBtn']) {
            assert.ok(await frame.locator(selector).isVisible(), `${selector}: 입구를 붙여도 원래 단추를 접지 않는다`);
          }
          await frame.locator('#mobileRibbon button[data-i="1"]').click({ timeout: 5000 });
        }
        await assertReadable(entry);
        await entry.click();
        const panel = page.locator('#assist-panel');
        await panel.locator('textarea[enterkeyhint="send"]').waitFor({ state: 'visible', timeout: 5000 });
        assert.doesNotMatch(await panel.innerText(), /undefined|null|NaN/);
        const sent = [];
        let shared = true;
        await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true,
          trees: shared ? [{ treeId: 't1', shareId: 'public-test-000000000001' }] : [] } }));
        await page.route('**/api/ai-assist/ask', route => {
          sent.push(route.request().postDataJSON());
          return route.fulfill({ contentType: 'text/event-stream', body: askReply(`지도 답 ${sent.length}`).sse });
        });
        await askTool(page, '지도 설명해 줘');
        await panel.getByText('지도 답 1', { exact: true }).waitFor({ timeout: 5000 });
        const first = sent[0].screen_context;
        assert.equal(first.screen, 'map');
        assert.equal(first.items[0].title, workspace.state.trees[0].title);
        assert.equal(first.items[0].type, 'tree');
        assert.ok(sent[0].tool_names.length > 0 && sent[0].tool_names.length <= 32);
        assert.doesNotMatch(JSON.stringify(sent[0]), /첫 소절|처음 들은 목소리|momentId|createdAt|trial-subject/);
        if (width === 1440) {
          assert.deepEqual(first.items.map(c => [c.type, c.title, c.count]), [
            ['tree', '도우미 시험 트리', 8], ['section', '2026년 1월', 6], ['section', '2026년 2월', 2]
          ]);
          assert.equal(first.selected_id, first.items[2].id);
        } else {
          assert.equal(first.items.length, 1, '휴대폰의 판 밑에 가려진 묶음은 제외');
          assert.equal(first.items[0].count, undefined, '접힌 개수는 생략');
        }
        shared = false;
        await askTool(page, '이번에도 설명해 줘');
        await panel.getByText('지도 답 2', { exact: true }).waitFor({ timeout: 5000 });
        assert.deepEqual(sent[1].screen_context.items, []);
        assert.deepEqual(sent[1].screen_refs, []);
        assert.deepEqual(sent[1].history, []);
        assert.doesNotMatch(JSON.stringify(sent[1]), /도우미 시험 트리|2026년|첫 소절|public-test/);
        assert.equal(record.puts.length, 0);
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
  });
});

function mapTest(name, options, check) {
  test('지도 판독: ' + name, { skip: SKIP, timeout: 60000 }, t => withBrowser(t, async (browser, base) => {
    const run = await openAssist(browser, base, { view: 'track56-network.html', ...options });
    try {
      await run.frame.waitForFunction(() => window.__lt?.labels().length > 0);
      await check(run, base);
    } finally { await run.context.close(); }
  }));
}

const mapCards = page => page.evaluate(async () => {
  const { readScreen } = await import('/v41/assist/screen-reader.mjs');
  const { tree, source } = window.LT41;
  const ctx = { current: 'track56-network.html', source, owned: source === 'server', treeId: tree.id, treeOf: () => tree };
  return readScreen(ctx, null, document).cards;
});

// 셸의 보이는 범위만 바꾼다. iframe 크기와 판의 실제 resize 처리기는 그대로 둔다.
const mapViewport = (page, bounds = {}) => page.evaluate(bounds => {
  for (const key of ['offsetLeft', 'offsetTop', 'width', 'height']) {
    if (key in bounds) Object.defineProperty(visualViewport, key, { configurable: true, value: bounds[key] });
    else delete visualViewport[key];
  }
  visualViewport.dispatchEvent(new Event('resize'));
}, bounds);

mapTest('원본 또는 화면에 비공개 순간이 있으면 공개 트리 이름만 요청한다', {
  workspace: assistWorkspace({ patch: { m7: { keywords: ['무대:숨은공연'] }, m8: { keywords: ['무대:숨은공연'] } } }),
  answers: { ask: (_, record) => askReply('판독 답 ' + record.assistCalls.length) }
}, async ({ page, frame, record }) => {
  await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { enabled: true, screenContextEnabled: true } }));
  await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true,
    trees: [{ treeId: 't1', shareId: 'public-test-000000000001' }] } }));
  await frame.locator('#viewConc').click();
  await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
  await frame.locator('.legend-row').filter({ hasText: '숨은공연' }).waitFor({ state: 'visible' });
  for (const origin of ['tree', 'map']) {
    await frame.evaluate(origin => {
      const tagged = m => m.keywords?.includes('무대:숨은공연');
      for (const m of parent.LT41.tree.moments.filter(tagged)) m.visibility = origin === 'tree' ? 'private' : 'public';
      for (const m of window.LTDEMO.moments.filter(tagged)) m.private = origin === 'map';
    }, origin);
    await askTool(page, '묶음을 알려 줘');
    await page.getByText('판독 답 ' + (origin === 'tree' ? 1 : 2), { exact: true }).waitFor();
    const body = record.assistCalls.at(-1).body;
    assert.deepEqual(body.screen_context.items.map(c => [c.type, c.title, c.count]), [['tree', '도우미 시험 트리', undefined]], origin);
    assert.deepEqual(body.screen_refs.map(r => r.type), ['tree']);
    assert.doesNotMatch(JSON.stringify(body), /숨은공연|가수 에이/);
  }
});

mapTest('방문 문패의 이름·개수와 감상 안내의 인용 제목은 보일 때만 읽는다', {}, async ({ page, record }, base) => {
  const shareId = 'public-test-000000000001';
  const tree = { ...record.workspace.state.trees[0], id: shareId };
  await page.route('**/api/public/visits/' + shareId, route => route.fulfill({ json: { ok: true, tree,
    visit: { shareId, view: 'network', entryMomentId: 'm1', prefs: {} } } }));
  await page.goto(`${base}/v41/#visit/${shareId}/map`);
  await page.locator('#lt-visitor-caption .lt-plate-name').waitFor();
  await page.waitForFunction(() => document.getElementById('view')?.contentWindow?.__lt?.labels().length > 0);
  await page.frameLocator('#view').locator('.lt-toolbar-meta, #connection-tool').evaluateAll(nodes => {
    for (const node of nodes) node.style.visibility = 'hidden';
  });
  const titles = async () => (await mapCards(page)).filter(c => c.type === 'tree').map(c => [c.title, c.count]);
  assert.deepEqual(await titles(), [[tree.title, 8]]);
  const name = await page.locator('.lt-plate-name').boundingBox();
  const edge = name.x + name.width;
  await mapViewport(page, { offsetLeft: edge, width: page.viewportSize().width - edge });
  assert.deepEqual(await titles(), [], '왼쪽으로 벗어난 셸 문패는 제외한다');
  await mapViewport(page, { width: name.x });
  assert.deepEqual(await titles(), [], '문패와 오른쪽 경계만 닿으면 제외한다');
  await mapViewport(page, { width: name.x + 1 });
  assert.deepEqual((await titles()).map(([title]) => title), [tree.title], '문패 일부가 보이면 읽는다');
  await mapViewport(page);
  const count = page.locator('.lt-plate-details small');
  await count.evaluate(el => { el.style.width = '1px'; });
  assert.deepEqual(await titles(), [[tree.title, undefined]], '말줄임 뒤의 수는 제외한다');
  await count.evaluate(el => { Object.assign(el.style, { width: '', visibility: 'hidden' }); });
  assert.deepEqual(await titles(), [[tree.title, undefined]]);
  await page.locator('.lt-plate-name').evaluate(el => { el.style.opacity = '0'; });
  assert.deepEqual(await titles(), []);
  await page.locator('#lt-visitor-caption').evaluate((el, title) => {
    el.classList.remove('lt-visit-plate');
    el.firstElementChild.textContent = `공개 트리 '${title}' 감상 중`;
  }, tree.title);
  assert.deepEqual(await titles(), [[tree.title, undefined]]);
  await page.locator('#lt-visitor-caption > span').first().evaluate(el => { el.textContent = "공개 트리 '다른 트리' 감상 중"; });
  assert.deepEqual(await titles(), []);
});

mapTest('범례에서 빠진 개수와 연도를 축약한 단추의 원래 이름은 보내지 않는다', {
  workspace: assistWorkspace({ patch: { m7: { date: '2026-02-01' }, m8: { date: '2026-02-07' } } })
}, async ({ page, frame }) => {
  const row = frame.locator('.legend-row').first();
  const chip = frame.locator('#mobileRibbon button[data-i="0"]');
  assert.equal(await chip.innerText(), '1묶음 · 1월');
  assert.match(await chip.getAttribute('aria-label'), /2026년 1월 · 6개/);
  const january = async () => (await mapCards(page)).filter(c => c.group === 'c0').map(c => [c.title, c.count]);
  assert.deepEqual(await january(), [['2026년 1월', 6]]);
  await row.evaluate(el => { el.lastChild.textContent = '01 2026년 1월'; });
  assert.deepEqual(await january(), [['2026년 1월', undefined]]);
  await row.evaluate(el => { el.hidden = true; });
  assert.deepEqual(await january(), []);
});

mapTest('묶음 단추의 읽기 이름과 떠 있는 판 밑의 이름표는 제외한다', {
  init: () => localStorage.setItem('lt41.assistLayout', JSON.stringify({ mode: 'float', float: { x: 0, y: 0, w: 400, h: 320 } }))
}, async ({ page, frame }) => {
  await frame.locator('#viewConc').click();
  await frame.waitForFunction(() => window.__lt.labels().some(l => l.id === 't0' && l.text === '가수 에이'));
  const chip = frame.locator('#mobileRibbon button[data-i="0"]');
  assert.match(await chip.getAttribute('aria-label'), /가수 에이 · 3개/);
  const groups = async () => (await mapCards(page)).filter(c => c.type === 'section').map(c => [c.title, c.count]);
  assert.deepEqual(await groups(), [['가수 에이', undefined]], '읽기 이름에만 있는 개수는 빼 둔다');
  await chip.evaluate(el => { el.hidden = true; });
  assert.deepEqual(await groups(), [['가수 에이', undefined]], '범례와 단추 없이 캔버스 이름만 보인다');
  const bar = await frame.locator('.lt-screen-toolbar').boundingBox();
  await mapViewport(page, { height: bar.y + bar.height });
  assert.deepEqual(await groups(), [], '셸에서 도구 줄까지만 보이면 캔버스 이름표를 읽지 않는다');
  assert.ok((await mapCards(page)).some(c => c.type === 'tree'), '보이는 도구 줄의 트리 이름은 남긴다');
  await mapViewport(page);
  await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
  const panel = page.locator('#assist-panel[data-float]');
  await panel.waitFor();
  assert.equal((await mapCards(page)).some(c => c.type === 'tree'), false, '왼쪽 위 도구 줄을 가렸다');
  await panel.evaluate(el => {
    const view = document.getElementById('view');
    const { rect } = view.contentWindow.__lt.labels().find(l => l.id === 't0');
    const box = view.getBoundingClientRect();
    el.style.left = `${box.left + rect.l - 20}px`;
    el.style.top = `${box.top + rect.t - 20}px`;
  });
  assert.deepEqual(await groups(), [], '캔버스 이름표가 판 아래에 있다');
  await chip.evaluate(el => { el.hidden = false; });
  assert.deepEqual(await groups(), [['가수 에이', undefined]], '단추에는 이름만 보인다');
  await chip.evaluate(el => { el.textContent = '1묶음'; });
  assert.deepEqual(await groups(), [], '이름과 개수가 읽기 이름에만 있다');
});

mapTest('휴대폰 반쪽 판을 전체로 펼치면 가려진 지도 항목을 읽지 않는다', { width: 390, height: 740 }, async ({ page, frame }) => {
  await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
  await page.locator('#assist-panel[data-mode=half] .lt-assist-size').click();
  await page.locator('#assist-panel[data-mode=full]').waitFor();
  assert.deepEqual(await mapCards(page), []);
});

mapTest('휴대폰 전체 판에 자판이 뜨면 위로 밀린 제목과 자판 뒤의 묶음을 읽지 않는다', {
  width: 390, height: 740, touch: true
}, async ({ page, frame }) => {
  await frame.locator('#viewConc').evaluate(button => button.click());
  const chip = frame.locator('#mobileRibbon button[data-i="0"]');
  await chip.waitFor({ state: 'visible' });
  assert.deepEqual((await mapCards(page)).map(c => c.title), ['도우미 시험 트리', '가수 에이']);
  await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
  await page.locator('#assist-panel[data-mode=half] .lt-assist-size').click();
  const panel = page.locator('#assist-panel[data-mode=full]');
  await panel.locator('textarea[enterkeyhint="send"]').focus();
  await mapViewport(page, { offsetTop: 180, height: 300 });
  await page.locator('#assist-panel[data-keyboard]').waitFor();
  const cover = await panel.boundingBox();
  const name = await frame.locator('.lt-toolbar-tree-name').boundingBox();
  assert.ok(name.y + name.height <= cover.y && (await chip.boundingBox()).y >= cover.y + cover.height,
    '제목과 묶음 단추는 판 자체와 겹치지 않는다');
  assert.deepEqual(await mapCards(page), [], '실제로 보이는 영역은 판이 모두 덮는다');
});
