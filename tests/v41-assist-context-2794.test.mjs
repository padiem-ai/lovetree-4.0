// #2794 도우미 B: 순간 추가·번역 문맥 싣기, 390 판 높이(화면 절반 이하)·주요 단추 닿음, 화면 상태로 문맥 읽기.
// LT_2794_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { assistWorkspace, openAssist, askReply } from './helpers/assist-panel.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const REQUIRE = process.env.LT_2794_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2794_REQUIRE=1 일 때 실행';
const SHARE = 'public-test-000000000001';
const REPLY = '알겠어요 확인.';

async function withBrowser(t, run) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  return run(browser, base);
}

// 화면 문맥은 서버 스위치가 켜져 있고 공개 목록(별칭)을 읽을 때만 실린다 — 기존 시험과 같은 가짜 응답.
async function contextRoutes(page, { publicTrees = [{ treeId: 't1', shareId: SHARE }] } = {}) {
  await page.route('**/api/ai-assist/status', (route) => route.fulfill({ json: { enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: false } }));
  await page.route('**/api/community/me/public-trees', (route) => route.fulfill({ json: { ok: true, trees: publicTrees } }));
}

async function openEntry(page, frame) {
  const st = await frame.evaluate(() => ({
    inTools: !!document.querySelector('.lt-toolbar-tools .lt-assist-entry'),
    inMenu: !!document.querySelector('.lt-toolbar-menu .lt-assist-entry')
  }));
  assert.ok(st.inTools || st.inMenu, '도구 줄이나 ⋯ 메뉴에 입구가 있다 ' + JSON.stringify(st));
  if (!st.inTools) await frame.locator('.lt-toolbar-more').click();
  const entry = frame.locator('.lt-assist-entry').first();
  await entry.waitFor({ state: 'visible', timeout: 8000 });
  await entry.click();
  await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
}

async function ask(page, text, record = null) {
  const before = record ? record.assistCalls.length : 0;
  const input = page.locator('#assist-panel .lt-assist-compose textarea');
  await input.fill(text);
  await page.locator('#assist-panel .lt-assist-send').click();
  if (record) {
    for (let i = 0; i < 120 && record.assistCalls.length === before; i++) await page.waitForTimeout(100);
    assert.ok(record.assistCalls.length > before, '질문이 전송됐다: ' + text);
  }
  await page.getByText(REPLY, { exact: true }).last().waitFor({ timeout: 10000 });
  await page.waitForTimeout(150);
}

const shape = (context) => context && ({
  screen: context.screen, view: context.view || '', total: context.total, selected_id: context.selected_id || '',
  items: context.items.map((item) => [item.type, item.title])
});

const SCREENS = [
  { label: 'tree', view: 'track61-tree.html', prepare: async () => {} },
  { label: 'tree-detail', view: 'track61-tree.html', prepare: async (frame) => {
      await frame.locator('[data-kind="moment"][data-id]').first().click({ force: true });
      await frame.locator('#treeDetail:not([hidden])').waitFor({ state: 'visible', timeout: 8000 });
    } },
  { label: 'board-detail', view: 'track58-pinboard.html', prepare: async (frame) => {
      await frame.waitForFunction(() => !!window.LT58Board?.selection?.selectMoment, null, { timeout: 8000 });
      await frame.evaluate(() => window.LT58Board.selection.selectMoment('m2', true));
      await frame.locator('#detail.open').waitFor({ state: 'visible', timeout: 8000 });
    } },
  { label: 'book', view: 'track59-sketchbook.html', prepare: async () => {} }
];

test('#2794 화면 상태 문맥: 트리·순간 자세히·보드 상세·책이 1280과 390에서 같은 문맥을 싣는다', { skip: SKIP, timeout: 420000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const screen of SCREENS) {
      const seen = {};
      for (const [width, height] of [[1280, 900], [390, 844]]) {
        const run = await openAssist(browser, base, { width, height, touch: width < 600, view: screen.view, answers: { ask: askReply(REPLY) } });
        try {
          const { page, frame, record } = run;
          await contextRoutes(page);
          await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
          await screen.prepare(frame);
          await openEntry(page, frame);
          await ask(page, '이 화면 설명해 줘');
          const body = record.assistCalls[0]?.body || {};
          assert.ok(body.screen_context, screen.label + ' ' + width + ' 화면 문맥이 실린다 ' + JSON.stringify(Object.keys(body)));
          seen[width] = shape(body.screen_context);
        } finally { await run.context.close(); }
      }
      if (screen.label !== 'book') assert.deepEqual(seen[390], seen[1280], screen.label + ' 390 문맥이 1280과 같다');
      if (screen.label === 'tree') assert.ok(seen[390].items[0][0] === 'tree' && seen[390].items.length >= 2, 'tree 390 문맥: ' + JSON.stringify(seen[390]));
      if (screen.label === 'tree-detail' || screen.label === 'board-detail') {
        assert.equal(seen[390].screen, 'moment', screen.label + ' 390 screen=moment(트리·보드 아님) ' + JSON.stringify(seen[390]));
        assert.deepEqual(seen[390].items.map((item) => item[0]), ['moment'], screen.label + ' 390 항목은 순간 하나 ' + JSON.stringify(seen[390]));
      }
      if (screen.label === 'book') {
        assert.equal(seen[1280].total, 8, 'book 1280 전체 순간 수(시험 트리 8개) ' + JSON.stringify(seen[1280]));
        assert.equal(seen[1280].view, '1-2/8', 'book 1280 펼침면 두 순간 자리 ' + JSON.stringify(seen[1280]));
        assert.deepEqual(seen[1280].items.map((item) => item[0]), ['moment', 'moment'], 'book 1280 펼침면 두 순간 ' + JSON.stringify(seen[1280]));
        assert.equal(seen[390].total, 8, 'book 390 전체 순간 수(시험 트리 8개) ' + JSON.stringify(seen[390]));
        assert.equal(seen[390].view, '1/8', 'book 390 한 장 보이는 자리 ' + JSON.stringify(seen[390]));
        assert.deepEqual(seen[390].items.map((item) => item[0]), ['moment'], 'book 390 보이는 한 순간만 ' + JSON.stringify(seen[390]));
      }
    }
  });
});

test('#2831 보드·책 1280·390 문맥: total·view가 실리고 보이는 공개 카드만 items에 담긴다', { skip: SKIP, timeout: 360000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const cases = [
      { screen: 'board', view: 'track58-pinboard.html', width: 1280, height: 800 },
      { screen: 'board', view: 'track58-pinboard.html', width: 390, height: 844 },
      { screen: 'book', view: 'track59-sketchbook.html', width: 1280, height: 900 },
      { screen: 'book', view: 'track59-sketchbook.html', width: 390, height: 844 }
    ];
    for (const item of cases) {
      const workspace = assistWorkspace({ untagged: 9, tagged: 0 });
      workspace.state.trees[0].moments[8].visibility = 'private';
      const run = await openAssist(browser, base, { width: item.width, height: item.height, touch: item.width < 600, view: item.view, workspace, answers: { ask: askReply(REPLY) } });
      const tag = item.screen + ' ' + item.width;
      try {
        const { page, frame, record } = run;
        await contextRoutes(page);
        await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
        await openEntry(page, frame);
        await frame.waitForTimeout(500);
        await ask(page, '이 화면 설명해 줘');
        const body = record.assistCalls[0]?.body || {};
        const context = body.screen_context;
        assert.ok(context, tag + ' 화면 문맥이 실린다');
        assert.equal(context.screen, item.screen, tag + ' 화면 이름');
        assert.equal(context.total, 8, tag + ' 비공개 1개를 뺀 전체 순간 수 ' + JSON.stringify(context));
        assert.match(context.view || '', /^[1-9]\d{0,3}(?:-[1-9]\d{0,3})?\/8$/, tag + ' 현재 자리와 전체 수 ' + JSON.stringify(context));
        assert.equal(context.truncated, true, tag + ' 보이는 일부만 실려 잘림');
        assert.ok(context.items.length > 0 && context.items.length < context.total, tag + ' 보이는 카드만 ' + JSON.stringify(context));
        assert.ok(context.items.every(entry => entry.type === 'moment' && !/무대 9/.test(entry.title)), tag + ' 비공개 순간 제외 ' + JSON.stringify(context.items));
        assert.doesNotMatch(JSON.stringify(body), /무대 9|처음 들은 목소리 9/, tag + ' 비공개 순간의 제목·메모가 전송되지 않는다');
        if (item.screen === 'book' && item.width === 1280) {
          assert.equal(context.view, '1-2/8', tag + ' 두 장 펼침면 자리');
          assert.equal(context.items.length, 2, tag + ' 두 장 펼침면 두 순간');
        }
        if (item.screen === 'book' && item.width === 390) {
          assert.equal(context.view, '1/8', tag + ' 한 장 보이는 자리');
          assert.equal(context.items.length, 1, tag + ' 한 장 보이는 한 순간');
          assert.match(context.items[0].title, /^무대 1 /, tag + ' 첫 순간만');
        }
      } finally { await run.context.close(); }
    }
  });
});

test('#2831 보드·책: 공개 목록에 없는 비공개 트리는 items·total·view를 싣지 않는다', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const item of [{ screen: 'board', view: 'track58-pinboard.html' }, { screen: 'book', view: 'track59-sketchbook.html' }]) {
      const run = await openAssist(browser, base, { width: 390, height: 844, touch: true, view: item.view, answers: { ask: askReply(REPLY) } });
      try {
        const { page, frame, record } = run;
        await contextRoutes(page, { publicTrees: [] });
        await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
        await openEntry(page, frame);
        await frame.waitForTimeout(400);
        await ask(page, '이 화면 설명해 줘');
        const body = record.assistCalls[0]?.body || {};
        const context = body.screen_context;
        assert.equal(context.screen, item.screen, item.screen + ' 비공개 트리 화면 이름');
        assert.deepEqual(context.items, [], item.screen + ' 비공개 트리 항목 0');
        assert.equal(context.total, 0, item.screen + ' 비공개 트리 전체 수 0');
        assert.equal(context.view, undefined, item.screen + ' 비공개 트리 자리 없음');
        assert.doesNotMatch(JSON.stringify(body), /무대 |도우미 시험 트리|처음 들은 목소리/, item.screen + ' 비공개 트리 내용이 전송되지 않는다');
      } finally { await run.context.close(); }
    }
  });
});

test('#2794 남의 트리(공개 방문): 1280·390 모두 문맥 항목 0으로 같다', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const workspace = assistWorkspace();
      const run = await openAssist(browser, base, { width, height, touch: width < 600, view: 'track61-tree.html', workspace, answers: { ask: askReply(REPLY) } });
      try {
        const { page, record } = run;
        const tree = { ...workspace.state.trees[0], ownerHandle: 'keeper' };
        const visit = { ok: true, visit: { shareId: SHARE, view: 'tree', entryMomentId: 'm1', prefs: {} }, tree, shelf: [] };
        await page.route('**/api/public/visits/' + SHARE + '*', (route) => route.fulfill({ json: visit }));
        await page.route('**/api/public/shares/' + SHARE + '*', (route) => route.fulfill({ json: { ok: true, share: { id: SHARE, view: 'tree', entryMomentId: 'm1' }, tree } }));
        await contextRoutes(page);
        await page.evaluate((id) => { location.hash = '#share/' + id + '/tree'; }, SHARE);
        await page.waitForFunction(() => window.LT41?.source === 'share', null, { timeout: 15000 });
        await page.waitForTimeout(600);
        const frame = await (await page.$('#view')).contentFrame();
        await frame.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
        await openEntry(page, frame);
        await ask(page, '이 화면 설명해 줘');
        const body = record.assistCalls[0]?.body || {};
        assert.ok(body.screen_context, width + ' 남의 트리에도 문맥이 실린다');
        assert.equal(body.screen_context.screen, 'tree', width + ' 화면 이름 tree');
        assert.equal(body.screen_context.items.length, 0, width + ' 남의 트리는 항목 0 ' + JSON.stringify(body.screen_context));
      } finally { await run.context.close(); }
    }
  });
});

test('#2794 390 판: 처음 높이가 화면 절반 이하이고 첫 화면·책·순간 자세히·보드 상세의 주요 단추에 스크롤로 닿는다', { skip: SKIP, timeout: 360000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const CASES = [
      { label: '첫 화면 단추 줄', route: 'home', file: 'home.html',
        find: "document.getElementById('orbit').shadowRoot.querySelector('.center .actions button[data-do]')" },
      { label: '순간 자세히', view: 'track61-tree.html', detail: 'tree', find: "[document.querySelector('#openMoment'), document.querySelector('#treeDetailBoard'), document.querySelector('#treeDetailMap')]" },
      { label: '책', view: 'track59-sketchbook.html', find: "document.querySelector('#playAllBtn')" },
      { label: '보드 상세', view: 'track58-pinboard.html', detail: 'board', find: "[document.querySelector('#openMoment'), document.querySelector('#cinemaFromMoment')]" }
    ];
    for (const item of CASES) {
      const run = await openAssist(browser, base, { width: 390, height: 844, touch: true, view: item.view || 'track61-tree.html', answers: { ask: askReply(REPLY) } });
      try {
        const { page } = run;
        if (item.route) {
          await page.goto(base + '/v41/?account=1&c=' + item.route + '#' + item.route, { waitUntil: 'load' });
          await page.waitForFunction((file) => document.getElementById('view')?.contentWindow?.location?.pathname.endsWith('/' + file), item.file, { timeout: 20000 });
          await page.waitForTimeout(500);
          await page.locator('#assist-toggle').click();
          await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
        } else {
          const frame0 = await (await page.$('#view')).contentFrame();
          await frame0.waitForFunction(() => !!document.querySelector('.lt-toolbar-tools .lt-assist-entry') || !!document.querySelector('.lt-toolbar-more'), null, { timeout: 10000 });
          if (item.detail === 'tree') {
            await frame0.locator('[data-kind="moment"][data-id]').first().click({ force: true });
            await frame0.locator('#treeDetail:not([hidden])').waitFor({ state: 'visible', timeout: 8000 });
          }
          if (item.detail === 'board') {
            await frame0.waitForFunction(() => !!window.LT58Board?.selection?.selectMoment, null, { timeout: 8000 });
            await frame0.evaluate(() => window.LT58Board.selection.selectMoment('m2', true));
            await frame0.locator('#detail.open').waitFor({ state: 'visible', timeout: 8000 });
          }
          await openEntry(page, frame0);
        }
        const frame = await (await page.$('#view')).contentFrame();
        const box = await page.evaluate(() => {
          const panel = document.getElementById('assist-panel').getBoundingClientRect();
          return { top: panel.top, height: panel.height, bottom: panel.bottom, vh: innerHeight, mode: document.getElementById('assist-panel').dataset.mode };
        });
        assert.ok(box.height <= box.vh / 2 + 1, item.label + ' 390 판 높이가 화면 절반 이하 ' + JSON.stringify(box));
        assert.ok(Math.abs(box.bottom - box.vh) <= 2, item.label + ' 판이 화면 아래에 붙는다 ' + JSON.stringify(box));
        const inner = await frame.evaluate((src) => {
          const out = (0, eval)(src);
          return (Array.isArray(out) ? out : [out]).filter(Boolean).map((el) => {
            const r = el.getBoundingClientRect();
            return { tag: el.tagName, id: el.id || '', top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width };
          });
        }, item.find);
        assert.ok(inner.length > 0, item.label + ' 단추가 화면에 있다');
        for (const [index, button] of inner.entries()) {
          const label = item.label + ' ' + (button.id || '단추' + index);
          assert.ok(button.height >= 44 && button.width >= 44, label + ' 누를 수 있는 크기(44px 이상) ' + JSON.stringify(button));
          const info = await page.evaluate(({ top, bottom }) => {
            const stage = document.getElementById('stage'), view = document.getElementById('view'), panel = document.getElementById('assist-panel');
            const v = view.getBoundingClientRect(), p = panel.getBoundingClientRect();
            return { viewTop: v.top, viewLeft: v.left, panelTop: p.top, maxScroll: stage.scrollHeight - stage.clientHeight };
          }, button);
          const need = Math.max(0, Math.round(info.viewTop + button.bottom - (info.panelTop - 8)));
          assert.ok(need <= info.maxScroll + 2, label + ' 스크롤 여유가 있다 ' + JSON.stringify({ need, info }));
          if (need > 0) {
            await page.evaluate((d) => { document.getElementById('stage').scrollTop += d; }, need);
            await page.waitForTimeout(60);
          }
          const reached = await page.evaluate(({ top, bottom, left, right }) => {
            const stage = document.getElementById('stage'), view = document.getElementById('view'), panel = document.getElementById('assist-panel');
            const v = view.getBoundingClientRect(), p = panel.getBoundingClientRect();
            const shellTop = v.top + top, shellBottom = v.top + bottom, shellLeft = v.left + left, shellRight = v.left + right;
            const x = (shellLeft + shellRight) / 2, y = (shellTop + shellBottom) / 2;
            const hit = document.elementFromPoint(x, y);
            return { above: shellBottom <= p.top - 1, onScreen: shellTop >= -1, hitView: hit?.id === 'view', scrollTop: stage.scrollTop, mode: document.getElementById('assist-panel').dataset.mode };
          }, button);
          assert.equal(reached.above, true, label + ' 단추가 판 위로 올라온다 ' + JSON.stringify(reached));
          assert.equal(reached.onScreen, true, label + ' 단추가 화면 안에 있다 ' + JSON.stringify(reached));
          assert.equal(reached.hitView, true, label + ' 단추 자리를 누르면 화면이 잡힌다(판이 덮지 않는다) ' + JSON.stringify(reached));
        }
      } finally { await run.context.close(); }
    }
  });
});

const goto = async (page, base, route, file, mark) => {
  await page.goto(base + '/v41/?account=1&c=' + mark + '#' + route, { waitUntil: 'load' });
  await page.waitForFunction((name) => document.getElementById('view')?.contentWindow?.location?.pathname.endsWith('/' + name), file, { timeout: 20000 });
  await page.waitForTimeout(400);
};
const closeAssist = async (page) => { await page.locator('#assist-panel .lt-assist-close').click(); await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 }); };
const openWriteDialog = async (page) => {
  await page.evaluate(() => document.getElementById('write-menu')?.click());
  await page.locator('#write-panel[open]').waitFor({ timeout: 8000 });
};
const entryAsk = async (page, dialogId, text, record) => {
  await page.locator('#' + dialogId + ' .lt-assist-entry').click();
  await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
  await ask(page, text, record);
};

test('#2794 순간 추가 문맥: 탭·주소·제목·메모·시작·길이·이어짐·담을 곳을 창 상태에서 읽어 ask로 보낸다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
    const last = (record) => record.assistCalls.at(-1).body;
    // 1) 쉬운·찾아서·자세한 탭
    const run = await openAssist(browser, base, { width: 390, height: 844, touch: true, answers: { ask: askReply(REPLY) } });
    try {
      const { page, record } = run;
      await contextRoutes(page);
      await goto(page, base, 'home', 'home.html', 'quick');
      await openWriteDialog(page);
      await page.locator('#quick-url').fill(url);
      await entryAsk(page, 'write-panel', '어디에 담을까?', record);
      const easy = last(record);
      assert.equal(easy.screen_context.screen, 'quickadd', '쉬운 추가: 화면 이름 quickadd');
      assert.equal(easy.screen_context.view, 'easy', '쉬운 추가 탭');
      assert.deepEqual(shape(easy.screen_context).items, [['tree', '도우미 시험 트리']], '고른 담을 곳을 별칭으로 싣는다');
      assert.equal(easy.screen_context.selected_id, easy.screen_context.items[0].id, '담을 곳이 선택 항목');
      assert.equal(easy.screen_refs[0].shareId, SHARE, '참조는 공개 별칭');
      assert.equal(easy.item.type, 'quickadd', '다듬은 글은 item으로 간다');
      assert.equal(easy.item.id, easy.screen_context.selected_id, 'item id는 문맥의 별칭');
      assert.equal(easy.item.title, '쉬운 추가', 'item 제목은 고정 문구');
      assert.ok(easy.item.text.includes('주소: ' + url), '주소를 싣는다: ' + easy.item.text);
      assert.ok(!easy.item.text.includes('도우미 시험 트리'), '트리 이름은 item 글이 아니라 문맥 항목으로만 간다');
      await closeAssist(page);
      await page.locator('#write-tab-find').click();
      await entryAsk(page, 'write-panel', '찾아서 담을까?', record);
      assert.equal(last(record).screen_context.view, 'find', '찾아서 탭');
      await closeAssist(page);
      await page.locator('#write-tab-detailed').click();
      // 쉬운 추가 탭의 주소 칸은 숨었지만 상태값은 남아 있어 미리보기 제목이 이긴다 — 상태값을 비워 제목 칸 값을 읽게 한다.
      await page.evaluate(() => { const input = document.getElementById('quick-url'); input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.locator('#moment-form input[name="title"]').fill('적어 둔 제목');
      await page.locator('#moment-form textarea[name="note"]').fill('적어 둔 메모');
      // 시작·끝 칸은 영상 주소가 있어야 보인다 — 화면이 아니라 창의 상태값(시작 1:00, 끝 1:30)을 적어 둔 경우를 만든다.
      await page.evaluate(() => {
        const form = document.getElementById('moment-form');
        form.elements.startSeconds.value = '1:00';
        form.elements.endSeconds.value = '1:30';
        form.elements.startSeconds.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await entryAsk(page, 'write-panel', '자세히 담을까?', record);
      const detailed = last(record);
      assert.equal(detailed.screen_context.view, 'detailed', '자세한 탭');
      assert.match(detailed.item.text, /제목: 적어 둔 제목/, '제목: ' + detailed.item.text);
      assert.match(detailed.item.text, /메모: 적어 둔 메모/, '메모: ' + detailed.item.text);
      assert.match(detailed.item.text, /시작: 60초/, '시작: ' + detailed.item.text);
      assert.match(detailed.item.text, /길이: 30초/, '길이: ' + detailed.item.text);
      assert.match(detailed.item.text, /이어짐: 없음/, '이어짐 없음: ' + detailed.item.text);
      assert.ok(detailed.item.text.length <= 2000, '다듬은 글은 2000자 이하');
      await closeAssist(page);
    } finally { await run.context.close(); }

    // 2) 이어짐: 책의 '다음 순간 추가'(#2789 이어서 추가 길)로 열면 앞 순간을 별칭으로 잇는다.
    // #2789 이후 위 '순간 추가' 단추는 보드에서 고른 순간이 있어도 이어짐 없이 연다(위 1의 '이어짐: 없음').
    const bookRun = await openAssist(browser, base, { width: 1280, height: 900, view: 'track59-sketchbook.html', workspace: assistWorkspace({ untagged: 1, tagged: 0 }), answers: { ask: askReply(REPLY) } });
    try {
      const { page, frame, record } = bookRun;
      await contextRoutes(page);
      await frame.waitForFunction(() => !!document.querySelector('[data-next-moment]'), null, { timeout: 20000 });
      const next = frame.locator('[data-next-moment]').first();
      assert.equal(await next.getAttribute('data-next-moment'), 'm1', '이어서 추가 대상은 앞 순간 m1');
      await next.click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.locator('#quick-url').fill(url);
      await entryAsk(page, 'write-panel', '여기에 이어 담을까?', record);
      const body = last(record);
      assert.equal(body.screen_context.screen, 'quickadd');
      assert.deepEqual(shape(body.screen_context).items, [['tree', '도우미 시험 트리'], ['moment', '무대 1 — 첫 소절이 시작되던 순간']], '담을 곳과 이어질 순간 ' + JSON.stringify(shape(body.screen_context)));
      assert.match(body.item.text, /이어짐: 무대 1 — 첫 소절이 시작되던 순간/, '이어짐: ' + body.item.text);
    } finally { await bookRun.context.close(); }

    // 3) 비공개(공개 목록에 없는) 트리는 문맥에서 빠진다
    const hidden = await openAssist(browser, base, { width: 390, height: 844, touch: true, answers: { ask: askReply(REPLY) } });
    try {
      const { page, record } = hidden;
      await contextRoutes(page, { publicTrees: [] });
      await goto(page, base, 'home', 'home.html', 'hidden');
      await openWriteDialog(page);
      await page.locator('#quick-url').fill(url);
      await entryAsk(page, 'write-panel', '어디에 담을까?', record);
      const body = last(record);
      assert.equal(body.screen_context.screen, 'quickadd');
      assert.equal(body.screen_context.items.length, 0, '공개 목록에 없는 트리는 항목 0');
      assert.ok(!JSON.stringify(body).includes('도우미 시험 트리'), '트리 이름이 어디에도 실리지 않는다');
      assert.ok(body.item.text.includes('주소: ' + url), '내가 적은 글은 그대로 실린다');
    } finally { await hidden.context.close(); }
  });
});


test('#2832 지도 배치: 공개+소개 켬·끔 모두 옮겨 저장하고 비공개는 거절한다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const TREE = '11111111-1111-4111-8111-111111111111';
    const SHARE = 'public-test-000000000001';
    const workspace = assistWorkspace({ tree: { id: TREE }, patch: { m7: { date: '2019-02-01' }, m8: { date: '2019-02-07' } } });
    const answers = { 'tree-review': body => body.map?.check_only ? { status: 'ok', map_ready: true } : {
      status: 'ok', findings: [{ kind: 'scattered_moments', moment_ids: ['m3', 'm5'], branch_id: 'm2', reason: '같은 무대' }],
      proposals: [{ type: 'branch_move', moment_id: 'm3', branch_id: 'm2' }], considered: 8, remaining: 0 } };
    const { context, page, frame, record } = await openAssist(browser, base,
      { width: 1440, height: 900, workspace, treeId: TREE, view: 'track56-network.html', answers });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      let publicTrees = [{ treeId: TREE, shareId: SHARE }];
      await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true, trees: publicTrees } }));
      await page.route('**/api/ai-assist/status', route => route.fulfill({ json: {
        enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: true } }));
      await frame.waitForFunction(() => window.__lt?.labels().length > 0);
      const panel = page.locator('#assist-panel');
      const card = panel.locator('[data-tool="move_map_layout"]');
      // 저장이 서버까지 끝났는지: 가짜 서버가 그 저장(PUT)을 받은 뒤, 셸이 '확인 끝(synced)·저장 안 됨 없음'으로 돌아올 때까지.
      // '저장 안 됨' 글자만 보면 셸이 아직 저장을 시작하지 않은 순간에도 통과한다 — 그때 다음 질문을 보내면
      // 지도 도구는 저장 중(dirty·syncing)인 문서라 미리보기를 열지 않는다(#2838 CI 실패).
      const waitSaved = async (putsBefore, check, label) => {
        const deadline = Date.now() + 10000;
        while (!(record.puts.length > putsBefore && check(record.workspace.state.trees[0]))) {
          assert.ok(Date.now() < deadline, label + ' 저장 요청(PUT)이 오지 않았다');
          await new Promise(done => setTimeout(done, 20));
        }
        await page.waitForFunction(() => document.documentElement.dataset.ltMemberSynced === '1' &&
          !/저장 중|저장 안 됨|저장 대기/.test(document.getElementById('write-menu')?.textContent || ''), null, { timeout: 10000 });
      };
      const settle = () => frame.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        window.__lt?.resize?.();
      });
      const openPanel = async () => {
        if (!await panel.isVisible()) await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
        await panel.waitFor({ state: 'visible' });
        await settle();
      };
      const sendQuestion = async () => {
        const input = panel.locator('textarea[enterkeyhint="send"]');
        await input.fill('흩어진 무대들을 오른쪽에 모아 줘');
        await panel.locator('.lt-assist-send').click();
      };
      const moveAndUndo = async (expectedId, label) => {
        await openPanel();
        const putsBefore = record.puts.length;
        await sendQuestion();
        await card.locator('[data-step="preview"]').click({ timeout: 5000 });
        await card.locator('[data-step="confirm"]').waitFor({ timeout: 5000 });
        const sent = record.assistCalls.filter(call => call.body?.map && call.body.map.check_only === false).at(-1).body;
        assert.deepEqual(sent.map, { share_id: expectedId, check_only: false }, label + ' 지도 확인 요청');
        await card.locator('[data-step="confirm"]').click();
        const undo = page.locator('#undo-feedback:not([hidden]) button');
        await undo.waitFor({ timeout: 5000 });
        await panel.waitFor({ state: 'hidden', timeout: 5000 });
        await waitSaved(putsBefore, tree => !!tree.mapLayout, label + ' 자리');
        assert.deepEqual(Object.keys(record.workspace.state.trees[0].mapLayout?.views?.network?.points || {}).sort(), ['m3', 'm5'], label + ' 저장된 자리');
        const putsMoved = record.puts.length;
        await undo.click();
        await page.waitForFunction(() => !window.LT41?.tree?.mapLayout, null, { timeout: 5000 });
        await waitSaved(putsMoved, tree => !tree.mapLayout, label + ' 되돌리기');
        await page.waitForFunction(() => document.getElementById('undo-feedback')?.hidden === true, null, { timeout: 5000 });
      };
      // 공개+소개 켬: 살아 있는 공유 주소로 옮긴다.
      await moveAndUndo(SHARE, '공개+소개 켬');
      // 공개+소개 끔(공유 주소 없는 공개 트리): 트리 id로 옮긴다.
      publicTrees = [{ treeId: TREE, shareId: TREE }];
      await moveAndUndo(TREE, '공개+소개 끔');
      // 비공개: 지금처럼 거절하고 미리보기 카드도 부르지 않는다.
      publicTrees = [];
      await openPanel();
      const callsBefore = record.assistCalls.length;
      await sendQuestion();
      await panel.getByText('공개 상태인 내 지도에서만 자리를 옮길 수 있어요.', { exact: true }).last().waitFor({ timeout: 5000 });
      assert.equal(await card.count(), 0);
      assert.equal(record.assistCalls.length, callsBefore, '비공개는 지도 점검 요청을 보내지 않는다');
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  });
});

test('#2912 첫 화면 문맥·단추: 390 첫 화면 요청에 내 트리 목록(이름·순간 수·공개 여부)을 싣고 비공개 내용은 빼며 트리 고르기 단추가 트리 목록을 연다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const workspace = assistWorkspace({ untagged: 5, tagged: 3 });
    const secret = structuredClone(workspace.state.trees[0]);
    secret.id = 't2';
    secret.title = '비밀 정원';
    secret.moments = [{
      id: 's1', parentId: null, relation: '', title: '숨긴 순간 제목', date: '2026-01-01', emotion: '그리움',
      note: '비밀 메모 원문', type: 'memo', url: '', keywords: ['비밀:태그'], createdOrder: 1, links: [], createdAt: '2026-01-01T00:00:00.000Z'
    }];
    workspace.state.trees.push(secret);
    const run = await openAssist(browser, base, {
      width: 390, height: 844, touch: true, workspace, treeId: 't1',
      answers: { ask: askReply(REPLY) }
    });
    try {
      const { page, record } = run;
      await contextRoutes(page, { publicTrees: [{ treeId: 't1', shareId: SHARE }] });
      await goto(page, base, 'home', 'home.html', 'home2912');
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      await ask(page, '내 트리 공개로 되어 있어?', record);
      const body = record.assistCalls[0]?.body || {};
      const context = body.screen_context;
      assert.equal(context?.screen, 'home', '첫 화면 문맥이 실린다');
      assert.deepEqual(context.items.filter((item) => item.type === 'tree').map((item) => [item.title, item.count, item.public]), [
        ['도우미 시험 트리', 8, true], ['비밀 정원', 1, false]
      ], '내 트리 이름·순간 수·공개 여부 ' + JSON.stringify(context));
      assert.ok(context.items.some((item) => item.type === 'entry'), '첫 화면 메뉴 입구도 그대로 실린다');
      assert.doesNotMatch(JSON.stringify(body), /무대 |처음 들은 목소리|숨긴 순간|비밀 메모|비밀:태그/, '비공개 트리 내용은 요청 본문에 없다');
      const pick = page.locator('#assist-panel button[data-pick-tree]').last();
      await pick.waitFor({ timeout: 5000 });
      assert.equal(await pick.innerText(), ko['assist.pickTree'], '트리 고르기 단추 이름');
      await pick.click();
      await page.waitForFunction(() => document.getElementById('view')?.contentWindow?.location?.pathname?.includes('track32-bookshelf'), null, { timeout: 10000 });
    } finally { await run.context.close(); }
  });
});

test('#2932 첫 화면 추천 질문: 추천 글이 먼저 보이고 그 아래 순간 추가 단추가 판을 연다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const workspace = assistWorkspace({ untagged: 5, tagged: 3 });
    const rec = '아일릿의 다른 무대를 담아 보세요.';
    const run = await openAssist(browser, base, {
      width: 390, height: 844, touch: true, workspace, treeId: 't1',
      answers: { ask: askReply(rec) }
    });
    try {
      const { page, record } = run;
      await contextRoutes(page, { publicTrees: [{ treeId: 't1', shareId: SHARE }] });
      await goto(page, base, 'home', 'home.html', 'home2932b');
      await page.locator('#assist-toggle').click();
      await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
      const input = page.locator('#assist-panel .lt-assist-compose textarea');
      await input.fill('오늘 뭐 담으면 좋을까?');
      await page.locator('#assist-panel .lt-assist-send').click();
      await page.getByText(rec, { exact: true }).last().waitFor({ timeout: 10000 });
      const box = page.locator('#assist-panel .lt-assist-msg[data-role="assistant"]').filter({ hasText: rec }).last();
      const add = box.locator('button[data-open-write]');
      await add.waitFor({ timeout: 5000 });
      assert.equal(await add.innerText(), ko['assist.openWrite'], '순간 추가 단추 이름');
      const order = await box.evaluate((node) => {
        const text = node.querySelector('p');
        const button = node.querySelector('button[data-open-write]');
        return Boolean(text && button && (text.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING));
      });
      assert.equal(order, true, '추천 글이 먼저, 순간 추가 단추가 그 아래');
      await add.click();
      await page.locator('#write-panel[open]').waitFor({ timeout: 8000 });
    } finally { await run.context.close(); }
  });
});
