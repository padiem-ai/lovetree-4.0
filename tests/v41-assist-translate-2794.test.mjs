// #2794 도우미 B(번역): 화면 이름(translate)·원문·어디서 왔는지(kind)·그 항목 별칭을 화면 문맥으로 싣는다.
// LT_2794_REQUIRE=1 일 때 실행한다(CI 화면 잡 — 건너뜀=실패). 창구는 helpers/assist-panel.mjs 가짜 답으로 대신한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openAssist, askReply } from './helpers/assist-panel.mjs';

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

const shape = (context) => context && ({
  screen: context.screen, view: context.view || '', selected_id: context.selected_id || '',
  items: context.items.map((item) => [item.type, item.title])
});

async function contextRoutes(page, publicTrees) {
  await page.route('**/api/ai-assist/status', (route) => route.fulfill({ json: { enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: false } }));
  await page.route('**/api/community/me/public-trees', (route) => route.fulfill({ json: { ok: true, trees: publicTrees } }));
}

async function openTranslate(page, content) {
  await page.evaluate((payload) => window.dispatchEvent(new CustomEvent('lt41-assist-open', { detail: { initialContent: payload } })), content);
  await page.locator('#assist-panel:not([hidden])').waitFor({ timeout: 10000 });
}

async function ask(page, text, record) {
  const before = record.assistCalls.length;
  await page.locator('#assist-panel .lt-assist-compose textarea').fill(text);
  await page.locator('#assist-panel .lt-assist-send').click();
  for (let i = 0; i < 120 && record.assistCalls.length === before; i++) await page.waitForTimeout(100);
  assert.ok(record.assistCalls.length > before, '질문이 전송됐다: ' + text);
  await page.getByText(REPLY, { exact: true }).last().waitFor({ timeout: 10000 });
  await page.waitForTimeout(150);
}

const closeAssist = async (page) => {
  if (await page.locator('#assist-panel').isHidden()) return;
  await page.locator('#assist-panel .lt-assist-close').click();
  await page.locator('#assist-panel').waitFor({ state: 'hidden', timeout: 8000 });
};

test('#2794 번역 문맥: 화면 이름·원문·어디서 왔는지(kind)·그 항목 별칭을 싣는다', { skip: SKIP, timeout: 300000 }, async (t) => {
  await withBrowser(t, async (browser, base) => {
    const CASES = [
      { kind: 'moment_title', id: 'm1', text: 'Spring Concert Memories', items: [['moment', 'Spring Concert Memories']] },
      { kind: 'tree_title', id: 't1', text: '공개 시험 트리', items: [['tree', '공개 시험 트리']] },
      { kind: 'comment', id: 'c1', text: '정말 좋았어요', items: [] }
    ];
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const run = await openAssist(browser, base, { width, height, touch: width < 600, answers: { ask: askReply(REPLY) } });
      try {
        const { page, record } = run;
        await contextRoutes(page, [{ treeId: 't1', shareId: SHARE }]);
        for (const item of CASES) {
          const label = width + ' ' + item.kind;
          await closeAssist(page);
          await openTranslate(page, { type: 'translate', id: item.id, title: '번역', text: item.text, kind: item.kind, shareId: SHARE });
          await ask(page, '번역해 줘', record);
          const body = record.assistCalls.at(-1).body;
          assert.ok(body.screen_context, label + ' 화면 문맥이 실린다 ' + JSON.stringify(Object.keys(body)));
          assert.equal(body.screen_context.screen, 'translate', label + ' 화면 이름 translate');
          assert.equal(body.screen_context.view, item.kind, label + ' 어디서 왔는지 view');
          assert.deepEqual(shape(body.screen_context).items, item.items, label + ' 항목 ' + JSON.stringify(shape(body.screen_context)));
          assert.equal(body.item.type, 'translate', label + ' item type');
          assert.equal(body.item.text, item.text, label + ' 원문 그대로');
          assert.equal(body.item.title, '번역', label + ' item 제목은 고정 문구');
          assert.ok(!/public-test/.test(body.item.id), label + ' item id에 공개 식별자를 쓰지 않는다');
        }
        // 비공개 항목(공개 목록에 없음)은 항목에서 빠지고 원문만 간다
        await closeAssist(page);
        await page.unroute('**/api/community/me/public-trees');
        await contextRoutes(page, []);
        await openTranslate(page, { type: 'translate', id: 'm1', title: '번역', text: 'Spring Concert Memories', kind: 'moment_title', shareId: SHARE });
        await ask(page, '번역해 줘', record);
        const privateBody = record.assistCalls.at(-1).body;
        assert.equal(privateBody.screen_context.items.length, 0, width + ' 비공개 항목은 문맥에서 빠진다');
        assert.equal(privateBody.item.text, 'Spring Concert Memories', width + ' 원문은 그대로 간다');
        // 긴 원문은 2000자에서 자른다
        await closeAssist(page);
        await openTranslate(page, { type: 'translate', id: 'c1', title: '번역', text: '가'.repeat(2400), kind: 'comment', shareId: SHARE });
        await ask(page, '번역해 줘', record);
        const longBody = record.assistCalls.at(-1).body;
        assert.equal(longBody.item.text.length, 2000, width + ' 원문은 2000자까지');
      } finally { await run.context.close(); }
    }
  });
});
