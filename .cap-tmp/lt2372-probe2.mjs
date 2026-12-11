// #2372 알림 진단: 스카우트 담기 뒤 토스트·기록 플래그 시간선을 찍는다.
import { chromium } from 'playwright';
import { serve } from '../tests/helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
function tree952({ subject, count }) {
  const input = i => ({ subject, title: '시험 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록', url: '' });
  const clock = i => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  return t;
}

const server = await serve({}, { port: 0 });
const base = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ headless: true });
try {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', userAgent: ANDROID_UA });
  await ctx.addInitScript(({ theme }) => {
    try {
      localStorage.setItem('lt41.theme', theme);
      localStorage.setItem('lt41.updatesSeen', '999.0.0');
      localStorage.setItem('lt41.tips.firstTree', '1');
    } catch {}
  }, { theme: 'night' });
  let workspace = { revision: 1, state: { version: 1, trees: [tree952({ subject: '한 개', count: 1 })], prefs: {} }, subject: 'guide-2372-fake', writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' };
  await ctx.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace' && route.request().method() !== 'GET') {
      try {
        const body = JSON.parse(route.request().postData() || '{}');
        console.log('PUTBODY keys=' + Object.keys(body || {}).join(',') + ' trees=' + (body?.state?.trees?.length ?? body?.trees?.length ?? '-'));
        if (body && body.state && Array.isArray(body.state.trees)) workspace = { ...workspace, revision: workspace.revision + 1, state: body.state };
        else workspace = { ...workspace, revision: workspace.revision + 1 };
      } catch (e) { console.log('PUT parse err ' + e.message); workspace = { ...workspace, revision: workspace.revision + 1 }; }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: workspace.revision, state: workspace.state, subject: workspace.subject, writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' }) });
    }
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: 'guide-2372-fake' }) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGEERROR ' + String(e.message || e).slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE-ERR ' + m.text().slice(0, 160)); });
  await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
  console.log('BOOTED');
  const card = page.frameLocator('#view').locator('#lt-first-tree-guide');
  await card.waitFor({ state: 'visible', timeout: 15000 });
  console.log('CARD ' + (await card.locator('.lt-first-tree-progress').textContent()));
  await card.locator('[data-act="easy"]').click();
  await page.waitForSelector('#write-panel[open]', { timeout: 15000 });
  await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=76');
  await page.waitForFunction(() => !document.getElementById('quick-scout')?.disabled, null, { timeout: 15000 });
  await page.locator('#quick-scout').click();
  await page.waitForSelector('#scout-panel[open]', { timeout: 15000 });
  await page.waitForTimeout(1500);
  const titleNow = await page.locator('#scout-title-input').inputValue().catch(() => '');
  console.log('TITLE-AUTO=' + JSON.stringify(titleNow));
  if (!titleNow.trim()) await page.locator('#scout-title-input').fill('시험 순간 2372');
  await page.locator('#scout-save').click();
  await page.waitForFunction(() => !document.getElementById('scout-panel')?.open, null, { timeout: 20000 });
  console.log('SAVED');
  for (let i = 0; i < 30; i++) {
    const st = await page.evaluate(() => {
      const el = document.getElementById('toast');
      return {
        hidden: el ? el.hidden : null,
        text: el ? (el.textContent || '').trim().slice(0, 90) : '',
        flag: localStorage.getItem('lt41.firstTreeGuide.createdNotifiedAt'),
      };
    });
    console.log('T+' + (i * 500) + 'ms ' + JSON.stringify(st));
    if (st.text.includes('첫 트리가 생겼어요')) break;
    await page.waitForTimeout(500);
  }
  await ctx.close();
} finally {
  await browser.close();
  await new Promise(r => server.close(r));
}
