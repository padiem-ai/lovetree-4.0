import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState } from './helpers/shell-states.mjs';

const REQUIRED = process.env.LT_MOMENT_ADD_2248_REQUIRE === '1';
const NEW_TITLE_URL = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';

// #2248: 담은 직후 책 '목록' 보기에 새 순간이 새로고침 없이 보여야 한다.
// 판정은 저장 알림을 책 화면이 처리한 직후의 목록 상태로 한다(시간 대기 없이 같은 알림 처리 순간에 읽는다).
test('#2248 순간 담기 직후 새로고침 없이 책 목록에 새 순간이 보인다', { skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, tree } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 1440, height: 900 });
    const doc = { version: 1, trees: [tree], prefs: {} };
    let revision = 1;
    await ctx.route('**/api/workspace**', async route => {
      const req = route.request();
      if (req.method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state: doc, subject: 'shell-states-member', writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' }) });
      }
      const body = JSON.parse(req.postData() || '{}');
      if (body.state) { doc.trees = body.state.trees; doc.prefs = body.state.prefs; }
      revision += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state: doc, subject: 'shell-states-member', writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' }) });
    });

    // 책 화면 안에서 저장 알림이 처리된 바로 그 순간의 '최근 본' 목록을 기록한다(book.js 처리 뒤에 실행되는 리스너).
    await page.waitForFunction(() => typeof document.getElementById('view')?.contentWindow?.__TRACK59__?.getState === 'function', null, { timeout: 15000 });
    await page.evaluate(() => {
      const view = document.getElementById('view').contentWindow;
      view.__afterSave = undefined;
      view.addEventListener('message', e => {
        if (view.__afterSave === undefined && e.data?.type === view.LT41_MSG?.momentsSaved) {
          view.__afterSave = view.__TRACK59__.getState().recent.slice();
        }
      });
    });

    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 10000 });
    await page.fill('#quick-url', NEW_TITLE_URL);
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 10000 });
    await page.click('#quick-submit');
    await page.waitForFunction(() => window.LT41?.trees?.[0]?.moments?.length === 5, null, { timeout: 15000 });
    await page.waitForFunction(() => document.getElementById('view').contentWindow.__afterSave !== undefined, null, { timeout: 15000 });

    const newId = await page.evaluate(() => window.LT41.trees[0].moments.at(-1).id);
    const newTitle = await page.evaluate(() => window.LT41.trees[0].moments.at(-1).title);
    const afterSave = await page.evaluate(() => document.getElementById('view').contentWindow.__afterSave);
    assert.ok(newTitle, '저장된 새 순간 제목이 있어야 합니다.');
    assert.ok(afterSave.includes(newId), '담은 알림을 처리한 직후 최근 본 목록에 새 순간이 올라가 있어야 합니다.');

    // 새로고침 없이 책의 목록 보기를 열면 새 순간 제목이 보인다.
    await page.evaluate(() => document.getElementById('view').contentDocument.getElementById('bookDisplayList').click());
    await page.waitForFunction(title => (document.getElementById('view').contentDocument.getElementById('recentList')?.textContent || '').includes(title), newTitle, { timeout: 10000 });
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
