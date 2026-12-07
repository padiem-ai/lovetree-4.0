// #2286 화면 간 시험: 서재가 열린 채 다른 곳(셸 글쓰기 판의 쉬운 추가)에서 순간을 담으면
// 서재 카드의 순간 수가 새로 고침 없이 늘어난다. 공용 저장소(LT41MomentStore)의 한 신호로
// 서재를 다시 만드는지 검사하고, 되돌리면 순간 저장 알림(momentsSaved)을 받지 못해 실패한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_SHARED_STATE_2286_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀(확장자 검사)';

function tree(n) {
  let t = createTree({ subject: '시험 가수', title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-12-07', url: '' }, '2026-12-07T00:00:00Z');
  for (let i = 1; i < 3; i++) t = addMoment(t, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-12-0' + i, url: '' }, t.moments[0].id, '2026-12-07T00:0' + i + ':00Z');
  return t;
}

test('#2286 서재가 열린 채 담은 순간이 새로 고침 없이 서재 카드에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const state = { version: 1, trees: [tree(1)], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.evaluate(() => { location.hash = '#my/shelf'; });
    await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'shelf'; }, null, { timeout: 20000 });
    const frame = () => page.frames().filter((f) => /track32-bookshelf/.test(f.url())).find((f) => { try { const el = f.frameElement?.(); return !!el && !el.hidden; } catch { return false; } });
    await frame().waitForSelector('.book-card', { timeout: 15000 });
    const metaText = () => frame().locator('.book-card .book-card-meta-date .meta-full').first().innerText();
    assert.match(await metaText(), /^3개/, '서재 카드가 처음에 순간 3개를 보인다(실제 값: ' + (await metaText().catch(() => '(없음)')) + ')');
    // 공용 저장소가 이 문서에 싣어 있는지 — 신호 한 벌의 앞 조건이다.
    assert.equal(await frame().evaluate(() => typeof globalThis.LT41MomentStore?.subscribe), 'function', '공용 저장소 모듈이 서재 문서에 싣어 진다');
    // 다른 화면(셸 글쓰기 판의 쉬운 추가)에서 순간을 담는다 — 서재 프레임은 그대로 둔다.
    await page.click('#write-menu');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 5000 });
    await page.fill('#quick-url', 'https://example.com/2286-added.jpg');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 5000 });
    await page.click('#quick-submit');
    // 새로 고침 없이 같은 프레임에서 카드가 3개로 바뀌는지 — 저장 알림(momentsSaved)이 한 신호로 온다.
    await page.waitForFunction(() => {
      const f = document.querySelector('#view:not([hidden])');
      const el = f?.contentDocument?.querySelector('.book-card .book-card-meta-date .meta-full');
      return !!el && el.textContent.startsWith('4개');
    }, null, { timeout: 15000 });
    assert.match(await metaText(), /^4개/, '담은 직후 서재 카드가 순간 4개를 보인다');
    // 프레임이 다시 열리지 않았는지(옛 길의 location.reload 대신 같은 문서에서 다시 그린다).
    const same = await page.evaluate(() => {
      const f = document.querySelector('#view:not([hidden])');
      return !!f && /track32-bookshelf/.test(f.contentWindow.location.href);
    });
    assert.equal(same, true, '서재 프레임이 새로 고침 없이 같은 문서로 남는다');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
