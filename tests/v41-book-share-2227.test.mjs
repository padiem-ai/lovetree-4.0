import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';

// #2227: 책 화면 '공유' 단추 글자 가운데 맞춤 + 2장 보기 고른 쪽 표시 색(테마 변수).
// 헤드리스 실제 브라우저에서 390·1440 밤 화면을 재고, 값은 수치로 판정한다.
const tree0 = createTree({subject: '시험', title: '가짜 트리', emotion: '설렘', date: '2026-12-01', url: '', note: ''}, '2026-12-01T00:00:00Z');
const tree = addMoment(tree0,
  {subject: "시험", title: "둘째", emotion: "설렘", date: "2026-12-02", url: "", note: ""}, tree0.moments[0].id);
const workspace = {revision: 1, state: {version: 1, trees: [tree], prefs: {}}, subject: 'm-2227', writeSubjectBound: true, savedAt: '2026-12-01T00:00:00Z'};

async function measure(browser, base, width) {
  const context = await browser.newContext({viewport: {width, height: width === 390 ? 844 : 900}, colorScheme: 'dark', reducedMotion: 'reduce'});
  try {
    await context.addInitScript(v => { try { localStorage.setItem('lt41.theme', v); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, 'night');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/workspace') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(workspace)});
      if (url.pathname === '/api/account') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, email: 'm@example.invalid', subject: workspace.subject})});
      if (url.pathname === '/api/shares') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({shares: [], nextCursor: null})});
      if (url.pathname.startsWith('/api/')) return route.fulfill({status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}'});
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(base + '/v41/?account=1#book', {waitUntil: 'load', timeout: 20000});
    await page.waitForTimeout(1500);
    return await page.frameLocator('#view').locator('body').evaluate(() => {
      const el = document.getElementById('book-share-direct');
      const box = n => { const b = n.getBoundingClientRect(); return {left: b.left, right: b.right, cy: b.top + b.height / 2, h: b.height}; };
      const range = document.createRange(); range.selectNodeContents(el);
      const text = range.getBoundingClientRect();
      const sibs = [...el.parentElement.children].filter(b => b !== el && b.offsetParent).map(box);
      const cs = getComputedStyle(el);
      return {share: box(el), textCy: text.top + text.height / 2, textCx: text.left + text.width / 2,
        padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight), sibs};
    });
  } finally { await context.close(); }
}

test('2227: 공유 단추 글자는 단추 가운데(좌우 2px 이내, 옆 단추와 세로 1px 이내)', async () => {
  const server = await serve({}, {port: 0});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const width of [1440, 390]) {
      const r = await measure(browser, base, width);
      assert.ok(r.share.h >= 44, `${width}: 누름 영역 44px 이상 (${r.share.h})`);
      assert.ok(Math.abs(r.textCx - (r.share.left + r.share.right) / 2) <= 2, `${width}: 글자 가로 중심 차이 2px 이하`);
      assert.ok(Math.abs(r.padL - r.padR) <= 2, `${width}: 좌우 여백 차이 2px 이하`);
      assert.ok(Math.abs(r.textCy - r.share.cy) <= 1, `${width}: 글자 세로 중심 ±1px (${r.textCy} / ${r.share.cy})`);
      for (const s of r.sibs) assert.ok(Math.abs(r.textCy - s.cy) <= 1, `${width}: 옆 단추 세로 중심과 ±1px`);
    }
  } finally { await browser.close(); server.close(); }
});
