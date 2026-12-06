import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState } from './helpers/shell-states.mjs';

const NEW_TITLE_URL = 'https://www.youtube.com/watch?v=aaaaaaaaaaa';

// #2248: 담은 직후 책 '목록' 보기에 새 순간이 새로고침 없이 보여야 한다.
test('#2248 순간 담기 직후 새로고침 없이 책 목록에 새 순간이 보인다', { timeout: 120000 }, async () => {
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

    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 10000 });
    await page.fill('#quick-url', NEW_TITLE_URL);
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 10000 });
    await page.click('#quick-submit');
    await page.waitForFunction(() => window.LT41?.trees?.[0]?.moments?.length === 5, null, { timeout: 15000 });

    // 새로고침 없이 책의 목록 보기를 연다.
    await page.evaluate(() => document.getElementById('view').contentDocument.getElementById('bookDisplayList').click());
    await page.waitForTimeout(500);
    const newTitle = await page.evaluate(() => window.LT41.trees[0].moments.at(-1).title);
    const listText = await page.evaluate(() => document.getElementById('view').contentDocument.getElementById('recentList')?.textContent || '');
    assert.ok(newTitle, '저장된 새 순간 제목이 있어야 합니다.');
    assert.ok(listText.includes(newTitle), '담은 직후 책 목록에 새 순간이 보여야 합니다.');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
