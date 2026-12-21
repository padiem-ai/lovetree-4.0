import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { assistWorkspace } from './helpers/assist-panel.mjs';

// 도우미 판 바깥 틀: 붙이기 비켜서기(1440 둘러보기 4칸→3칸)·좁은 화면 아래 판·폭 조절·붙일 쪽·떠 있기·기억.
// 화면 전용 시험은 LT_2501_REQUIRE=1(CI 화면 잡, 형제 도우미 시험과 같은 단계)에서 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_2501_REQUIRE === '1';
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
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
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

async function clickDockButton(page, needle) {
  await page.evaluate((needle) => {
    const btn = [...document.querySelectorAll('.lt-assist-dockbar button')].find(b => b.textContent.includes(needle));
    if (!btn) throw new Error('dock button not found: ' + needle);
    btn.click();
  }, needle);
  await page.waitForTimeout(250);
}
const panelRect = (page) => page.locator('#stage > .lt-assist-panel').evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
});

test('도우미 판: 폭 끌기·키보드 조절과 최소/최대(300~560)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  const { server, ctx, page, base } = await openShell(browser, { width: 1440 });
  try {
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(page);
    assert.equal(Math.round((await panelRect(page)).width), 400, '기본 폭 400');
    const handle = page.locator('.lt-assist-resize');
    await handle.waitFor({ timeout: 10000 });
    assert.equal(await handle.getAttribute('role'), 'separator', '손잡이에 separator 역할');
    assert.ok(await handle.getAttribute('aria-label'), '손잡이에 접근성 이름');
    const box = await handle.boundingBox();
    // 손잡이 가운데(=판 왼쪽 끝)에서 80 왼쪽으로 끈다.
    await page.mouse.move(box.x + box.width / 2, box.y + 120);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 - 80, box.y + 120, { steps: 8 });
    await page.mouse.up();
    assert.equal(Math.round((await panelRect(page)).width), 480, '왼쪽으로 80 끌면 폭 480');
    await handle.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(Math.round((await panelRect(page)).width), 464, '오른쪽 화살표는 오른쪽 붙임에서 폭을 좁힌다');
    await page.keyboard.press('End');
    assert.equal(Math.round((await panelRect(page)).width), 560, '최대 560');
    await page.keyboard.press('ArrowLeft');
    assert.equal(Math.round((await panelRect(page)).width), 560, '최대에서는 더 커지지 않는다');
    await page.keyboard.press('Home');
    assert.equal(Math.round((await panelRect(page)).width), 300, '최소 300');
    await page.keyboard.press('ArrowRight');
    assert.equal(Math.round((await panelRect(page)).width), 300, '최소에서는 줄지 않는다');
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});

test('도우미 판: 왼쪽 붙이기 시 본문이 오른쪽으로 비켜선다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  const { server, ctx, page, base } = await openShell(browser, { width: 1440 });
  try {
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(page);
    await clickDockButton(page, '왼쪽에 붙이기');
    const probe = await page.evaluate(() => {
      const panel = document.querySelector('#stage > .lt-assist-panel').getBoundingClientRect();
      const dialog = document.querySelector('#community-panel').getBoundingClientRect();
      const cards = [...document.querySelectorAll('#community-list .community-card')];
      return { panelLeft: panel.left, panelRight: panel.right, dialogLeft: dialog.left, minCardLeft: Math.min(...cards.map(c => c.getBoundingClientRect().left)) };
    });
    assert.ok(Math.abs(probe.panelLeft) <= 1, '판이 왼쪽 끝에 붙는다');
    assert.ok(probe.dialogLeft >= probe.panelRight - 1, `둘러보기 창(${probe.dialogLeft})이 판 오른쪽 끝(${probe.panelRight})부터 시작한다`);
    assert.ok(probe.minCardLeft >= probe.panelRight - 1, '첫 칸도 판에 가리지 않는다');
    await clickDockButton(page, '오른쪽에 붙이기');
    const back = await panelRect(page);
    assert.ok(Math.abs(back.right - 1440) <= 1, '오른쪽으로 되돌리면 오른쪽 끝에 붙는다');
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});

test('도우미 판: 떠 있기에서 옮기기·크기 조절·화면 밖 가둠, 본문은 비켜서지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  const { server, ctx, page, base } = await openShell(browser, { width: 1440 });
  try {
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(page);
    await clickDockButton(page, '떠 있기');
    const floatState = await page.evaluate(() => {
      const panel = document.querySelector('#stage > .lt-assist-panel');
      return { isFloat: panel.hasAttribute('data-float'), pos: getComputedStyle(panel).position, bodyFloat: document.body.classList.contains('lt-assist-floating') };
    });
    assert.equal(floatState.isFloat, true, '떠 있기 상태');
    assert.equal(floatState.pos, 'fixed', '떠 있는 판은 fixed');
    assert.equal(floatState.bodyFloat, true, '본문 비켜서기 해제 표시');
    const before = await panelRect(page);
    // 머리(줄) 끌기: 왼쪽·아래로 이동
    const grip = page.locator('.lt-assist-dock-grip');
    const gbox = await grip.boundingBox();
    await page.mouse.move(gbox.x + 20, gbox.y + gbox.height / 2);
    await page.mouse.down();
    await page.mouse.move(gbox.x - 180, gbox.y - 40, { steps: 8 });
    await page.mouse.up();
    const moved = await panelRect(page);
    assert.ok(moved.left < before.left - 100, `머리를 끌면 왼쪽으로 옮겨진다 (${before.left} → ${moved.left})`);
    // 모서리 끌기: 키우기
    const corner = page.locator('.lt-assist-corner');
    const cbox = await corner.boundingBox();
    await page.mouse.move(cbox.x + 10, cbox.y + 10);
    await page.mouse.down();
    await page.mouse.move(cbox.x + 90, cbox.y + 50, { steps: 8 });
    await page.mouse.up();
    const grown = await panelRect(page);
    assert.ok(grown.width > moved.width + 40 && grown.height >= moved.height, `모서리를 끌면 커진다 (${moved.width}x${moved.height} → ${grown.width}x${grown.height})`);
    // 화면 오른쪽 밖으로 끌어 가둠 확인
    const g2 = await grip.boundingBox();
    await page.mouse.move(g2.x + 20, g2.y + g2.height / 2);
    await page.mouse.down();
    await page.mouse.move(2000, g2.y, { steps: 10 });
    await page.mouse.up();
    const clamped = await panelRect(page);
    assert.ok(clamped.right <= 1441 && clamped.left >= 0, `화면 밖에 나가지 않는다 (left ${clamped.left}, right ${clamped.right})`);
    await page.evaluate(() => {
      const btn = [...document.querySelectorAll('.lt-assist-dockbar button')].find(b => b.textContent.trim() === '붙이기');
      if (!btn) throw new Error('dock-back button not found');
      btn.click();
    });
    await page.waitForTimeout(250);
    const docked = await page.evaluate(() => document.querySelector('#stage > .lt-assist-panel').hasAttribute('data-float'));
    assert.equal(docked, false, '붙이기로 돌아오면 떠 있기 속성이 빠진다');
  } finally {
    await ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});

test('도우미 판: 마지막 모양(폭·쪽·떠 있기 위치)을 기억해 다시 열고, 저장 실패 시 기본값으로 동작한다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const browser = await chromium.launch({ headless: true });
  const { server, ctx, page, base } = await openShell(browser, { width: 1440 });
  try {
    await page.goto(`${base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(page);
    const handle = page.locator('.lt-assist-resize');
    await handle.waitFor({ timeout: 10000 });
    await handle.focus();
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await clickDockButton(page, '왼쪽에 붙이기');
    await clickDockButton(page, '떠 있기');
    const before = await panelRect(page);
    await page.click('#assist-toggle'); // 닫기
    await page.waitForTimeout(300);
    await page.click('#assist-toggle'); // 다시 열기
    await page.locator('#stage > .lt-assist-panel:not([hidden])').waitFor({ timeout: 10000 });
    await page.waitForTimeout(300);
    const reopened = await panelRect(page);
    assert.ok(Math.abs(reopened.width - before.width) <= 2 && Math.abs(reopened.left - before.left) <= 2, `다시 열면 같은 자리·크기 (${before.left},${before.width} → ${reopened.left},${reopened.width})`);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(page);
    const afterReload = await panelRect(page);
    const isFloat = await page.evaluate(() => document.querySelector('#stage > .lt-assist-panel').hasAttribute('data-float'));
    assert.equal(isFloat, true, '새로고침 뒤에도 떠 있기 모양을 연다');
    assert.ok(Math.abs(afterReload.width - before.width) <= 2, '새로고침 뒤에도 같은 폭');
  } finally {
    await ctx.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
  // 저장 실패: 기본값으로 열린다
  const broken = await openShell(browser, {
    width: 1440,
    init: () => {
      const orig = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) { if (k === 'lt41.assistLayout') throw new Error('quota'); return orig.call(this, k, v); };
    },
  });
  try {
    await broken.page.goto(`${broken.base}/v41/?account=1#explore`, { waitUntil: 'load', timeout: 60000 });
    await broken.page.waitForSelector('#community-panel[open] #community-list .community-card', { timeout: 20000 });
    await openPanel(broken.page);
    assert.equal(Math.round((await panelRect(broken.page)).width), 400, '저장 실패에도 기본 폭 400으로 열린다');
  } finally {
    await broken.ctx.close().catch(() => {});
    await browser.close().catch(() => {});
    await new Promise((r) => broken.server.close(r));
  }
});
