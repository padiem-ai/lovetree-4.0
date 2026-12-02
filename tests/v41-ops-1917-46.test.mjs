// #1917 46번 — 운영센터 화면: 시험 계정 안내, 실패한 답글·상태 바꾸기 알림, 다음 쪽 이어 읽기.
// 가짜 응답(route)으로만 움직인다. 운영 주소에는 닿지 않는다. 브라우저는 한 번에 하나, 창 없이 띄우고 끝나면 닫는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_1917_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #1917 46번 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #1917 46번 화면 시험을 건너뜀'; }
const skipFor = skip && !REQUIRE ? skip : false;
const json = (status, body) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const POST = { id: 'o1', kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: '고장 의견', body: '본문입니다', createdAt: '2026-11-18T09:00:00Z', subjectId: null, replies: [], persona: null, memo: '' };
const ROW = (id, title, createdAt) => ({ id, kind: 'opinion', category: 'bug', status: 'received', replyCount: 0, issueNumber: '', displayTitle: title, createdAt });

test('#1917 46 3번: 답글·상태 바꾸기가 실패하면 쉬운 말로 알리고, 쓴 내용은 그대로 두어 다시 누를 수 있다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/feedback/o1', r => r.request().method() === 'GET'
      ? r.fulfill(json(200, { ok: true, feedback: POST }))
      : r.fulfill(json(500, { error: { code: 'internal', message: '서버 오류' } })));
    await context.route(u => u.pathname === '/api/admin/feedback/o1/reply', r => r.fulfill(json(500, { error: { code: 'internal', message: '서버 오류' } })));
    const page = await context.newPage();
    await page.goto(base + '/admin.html#feedback/o1', { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-reply-form]', { timeout: 20000 });
    await page.fill('[data-reply-form] textarea[name=body]', '답글 시험');
    await page.click('[data-reply-form] button[type=submit]');
    await page.waitForFunction(() => (document.querySelector('.lt-reply-form ~ .lt-status')?.textContent || '').includes('다시'), null, { timeout: 10000 });
    const replyLine = await page.locator('.lt-reply-form ~ .lt-status').innerText();
    assert.match(replyLine, /답글을 남기지 못했어요/, '답글 실패가 보인다: ' + replyLine);
    assert.match(replyLine, /다시 눌러 주세요/);
    assert.equal(await page.inputValue('[data-reply-form] textarea[name=body]'), '답글 시험', '쓴 내용이 남는다');
    await page.click('[data-set-status="reviewing"]');
    await page.waitForFunction(() => (document.querySelector('[data-save-status]')?.textContent || '').includes('다시'), null, { timeout: 10000 });
    assert.match(await page.locator('[data-save-status]').innerText(), /상태를 바꾸지 못했어요/);
    assert.equal(await page.isEnabled('[data-reply-form] button[type=submit]'), true, '다시 누를 수 있다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('#1917 46 1번: 시험 계정(tester)은 운영센터 목록을 읽지 않고 관리자만 쓸 수 있다는 안내를 본다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let listCalls = 0;
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: false, role: 'tester' })));
    await context.route(u => u.pathname === '/api/admin/feedback', r => { listCalls += 1; return r.fulfill(json(403, { error: { code: 'admin_forbidden', message: '관리자만 볼 수 있어요.' } })); });
    const page = await context.newPage();
    await page.goto(base + '/admin.html#board', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('운영센터는 관리자 계정만 볼 수 있어요'), null, { timeout: 20000 });
    await page.waitForTimeout(500);
    assert.equal(listCalls, 0, '관리자가 아니면 고객 글 목록을 읽지 않는다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test('#1917 46 2번: 고객 글 목록은 다음 쪽까지 이어서 받아 뒤쪽 글도 보인다', { skip: skipFor, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const cursors = [];
    await context.route(u => u.pathname === '/api/admin/session', r => r.fulfill(json(200, { ok: true, authenticated: true, admin: true })));
    await context.route(u => u.pathname === '/api/admin/feedback', r => {
      const before = new URL(r.request().url()).searchParams.get('before') || '';
      cursors.push(before);
      if (!before) return r.fulfill(json(200, { ok: true, feedback: [ROW('n1', '새 글 시험', '2026-11-18T09:00:00Z')], nextCursor: 'CURSOR-1' }));
      return r.fulfill(json(200, { ok: true, feedback: [ROW('o9', '오래된 글 시험', '2026-11-01T09:00:00Z')], nextCursor: null }));
    });
    const page = await context.newPage();
    await page.goto(base + '/admin.html#board', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.body.innerText.includes('오래된 글 시험'), null, { timeout: 20000 });
    assert.deepEqual(cursors, ['', 'CURSOR-1'], '첫 쪽 다음에 다음 쪽 자리로 한 번 더 받는다');
    await context.close();
  } finally {
    await browser.close();
    server.close();
  }
});
