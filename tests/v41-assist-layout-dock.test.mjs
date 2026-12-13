import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { assistWorkspace } from './helpers/assist-panel.mjs';

// 도우미 판 바깥 틀: 붙이기 비켜서기(1440 둘러보기 4칸→3칸)·좁은 화면 아래 판·폭 조절·붙일 쪽·떠 있기·기억.
// 화면 전용 시험은 LT_ASSIST_LAYOUT_REQUIRE=1(CI 화면 잡)에서 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_ASSIST_LAYOUT_REQUIRE === '1';
let skip = false;
try {
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 건너뜀';
}
const json = (body, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const CARD = (i) => ({
  shareId: 'share' + String(i).padStart(20, '0'), title: '공개 트리 ' + (i + 1), subject: '바다와 달',
  summary: '짧은 설명 ' + (i + 1), momentCount: 3 + i, createdAt: '2026-11-2' + i + 'T09:30:00.000Z',
  publicDisplayName: '공개자' + (i + 1), owner: { handle: 'owner' + (i + 1) },
  cover: { emotion: '설렘', title: '첫 순간', type: 'photo', url: '' }, emotions: ['설렘'],
  saveCount: 0, stats: { hearts: 4, favorites: 1, hearted: false, favored: false, comments: 6, reactions: { heart: 4 }, mine: [] },
});

async function openShell(browser, { width, height = 900, init } = {}) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  if (init) await ctx.addInitScript(init);
  await ctx.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname.endsWith('.ytimg.com') || url.hostname === 'www.youtube.com') return route.abort();
    if (url.origin !== base) return route.abort();
    const method = route.request().method();
    if (url.pathname === '/api/workspace' && method === 'PUT') {
      const body = route.request().postDataJSON();
      return route.fulfill(json({ revision: 99, subject: 'trial-subject', writeSubjectBound: true, savedAt: '2026-01-07T00:00:00.000Z', state: body.state || body.document }));
    }
    if (url.pathname === '/api/workspace') return route.fulfill(json(assistWorkspace()));
    if (url.pathname === '/api/account') return route.fulfill(json({ ok: true, subject: 'trial-subject', email: 'member@example.test' }));
    if (url.pathname === '/api/ai-assist/status') return route.fulfill(json({ ok: true, enabled: true, findEnabled: false, reviewEnabled: false }));
    if (url.pathname.startsWith('/api/ai-assist/')) return route.fulfill(json({ error: { code: 'assist_off' } }, 503));
    if (url.pathname === '/api/community/shares') return route.fulfill(json({ ok: true, items: Array.from({ length: 8 }, (_, i) => CARD(i)), totalVisible: 8, nextCursor: '', groups: [], groupsAll: [] }));
    if (url.pathname === '/api/community/regions') return route.fulfill(json({ ok: true, countries: [], totalTrees: 8 }));
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) return route.fulfill(json({ ok: true, items: [] }));
    return route.continue();
  });
  const page = await ctx.newPage();
  return { server, ctx, page, base };
}

const firstRowCount = (page) => page.evaluate(() => {
  const cards = [...document.querySelectorAll('#community-list .community-card')];
  if (!cards.length) return 0;
  const top = cards[0].getBoundingClientRect().top;
  return cards.filter(card => Math.abs(card.getBoundingClientRect().top - top) < 4).length;
});

async function openPanel(page) {
  await page.click('#assist-toggle');
  await page.locator('#stage > .lt-assist-panel:not([hidden])').waitFor({ timeout: 20000 });
}

test('도우미 판: 1440 둘러보기에서 열면 본문이 비켜서 4칸→3칸이 되고 마지막 칸이 판에 가리지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  const { server, ctx, page, base } = await openShell(browser, { width: 1440 });
  try {
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    assert.equal(await firstRowCount(page), 4, '판 닫힘: 첫 줄 4칸');
    await openPanel(page);
    await page.waitForTimeout(400);
    const probe = await page.evaluate(() => {
      const panel = document.querySelector('#stage > .lt-assist-panel').getBoundingClientRect();
      const cards = [...document.querySelectorAll('#community-list .community-card')];
      const top = cards[0].getBoundingClientRect().top;
      const row = cards.filter(card => Math.abs(card.getBoundingClientRect().top - top) < 4);
      return {
        panelLeft: panel.left, panelWidth: panel.width,
        rowCount: row.length,
        maxCardRight: Math.max(...row.map(card => card.getBoundingClientRect().right)),
        dialogRight: document.querySelector('#community-panel').getBoundingClientRect().right,
      };
    });
    assert.equal(probe.rowCount, 3, '판 열림: 첫 줄 3칸으로 다시 선다');
    assert.ok(probe.maxCardRight <= probe.panelLeft + 1, `마지막 칸(${probe.maxCardRight})이 판 왼쪽 끝(${probe.panelLeft})을 넘지 않는다`);
    assert.ok(probe.dialogRight <= probe.panelLeft + 1, '둘러보기 창 오른쪽 끝도 판에 가리지 않는다');
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});

test('도우미 판: 1000px 아래에서는 아래에서 올라오는 판으로 바뀌고 390은 기존 동작을 유지한다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  for (const [width, height] of [[1000, 800], [390, 844]]) {
    const { server, ctx, page, base } = await openShell(browser, { width, height });
    try {
      await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
      await openPanel(page);
      await page.waitForTimeout(300);
      const rect = await page.locator('#stage > .lt-assist-panel').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height, bottom: r.bottom };
      });
      assert.ok(Math.abs(rect.bottom - height) <= 2, `${width}px: 판이 화면 아래에 붙는다 (${rect.bottom} vs ${height})`);
      assert.ok(rect.top > height * 0.35, `${width}px: 판이 아래쪽에서 올라온다 (top ${rect.top})`);
      assert.ok(rect.width >= width - 2, `${width}px: 판이 가로로 꽉 찬다 (${rect.width})`);
    } finally {
      await ctx.close().catch(() => {});
      await new Promise((r) => server.close(r));
    }
  }
  await browser.close().catch(() => {});
});
