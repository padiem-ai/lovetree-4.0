import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';

/* #2078 5·6번: 넓은 화면(계정 단추가 보이는 폭)에서는 ☰ 를 두지 않고 ☰ 에만 있던 첫 화면·공지를
   계정 메뉴로 합친다. 좁은 화면(390)의 ☰ 는 그대로 둔다. 계정 설정의 운영 칸은 관리자에게만 보인다.
   LT_SHELL_2078_REQUIRE=1 일 때 실행(화면 잡 — 건너뜀=실패). */

const REQUIRE = process.env.LT_SHELL_2078_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 실행 시험을 건너뜀';

const visibleMenu = (page) => page.evaluate(() => {
  const pop = document.getElementById('account-popover');
  return [...pop.querySelectorAll('[role=menuitem]')]
    .filter((el) => el.getClientRects().length && !el.hidden)
    .map((el) => el.textContent.trim());
});

const shows = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  return !!el && !el.hidden && el.getClientRects().length > 0;
}, selector);

async function checkMenuBackground(page, theme) {
  assert.equal(await page.locator('html').getAttribute('data-lt-theme') ?? 'night', theme);
  const paint = await page.locator('#account-popover').evaluate(menu => {
    const style = getComputedStyle(menu);
    const pixel = document.createElement('canvas').getContext('2d');
    pixel.fillStyle = style.backgroundColor;
    pixel.fillRect(0, 0, 1, 1);
    return { blur: style.backdropFilter, alpha: pixel.getImageData(0, 0, 1, 1).data[3] };
  });
  assert.deepEqual(paint, { blur: 'none', alpha: 255 }, '계정 메뉴는 흐림 없이 단색 바탕을 쓴다');
}

test('넓은 화면: ☰ 가 없고 첫 화면·공지가 계정 메뉴에 한 번씩, 로그아웃이 마지막', { skip: skip || undefined }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const { ctx, page } = await openShellState(browser, base, { kind: 'member', brandFit: 'right', width: 1440, theme: 'night' });
    try {
      assert.equal(await shows(page, '#mobile-more'), false, '1440: ☰ 는 보이지 않는다');
      await page.click('#account-avatar');
      await page.waitForFunction(() => !document.getElementById('account-popover').hidden, null, { timeout: 5000 });
      await checkMenuBackground(page, 'night');
      const items = await visibleMenu(page);
      for (const label of ['첫 화면', '공지', '설정', '로그아웃']) {
        assert.equal(items.filter((text) => text === label).length, 1, `${label} 항목은 계정 메뉴에 한 번만 있다`);
      }
      assert.equal(items.at(-1), '로그아웃', '로그아웃은 언제나 마지막이다(#2083)');
      assert.equal(items.includes('시험 보기 꺼짐 · 켜기'), true, '시험 보기는 계정 메뉴에 그대로 있다');
      assert.ok(items.indexOf('시험 보기 꺼짐 · 켜기') > items.indexOf('이용약관'), '시험 보기는 약관 뒤 별도 묶음이다(#2078 7, #2083)');

      // 바깥 누름·Esc 로 닫히고 초점은 계정 단추로 돌아온다.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('account-popover').hidden, null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'account-avatar', 'Esc 로 닫으면 초점이 계정 단추로 돌아온다');
      await page.click('#account-avatar');
      await page.waitForFunction(() => !document.getElementById('account-popover').hidden, null, { timeout: 5000 });
      await page.mouse.click(8, 700);
      await page.waitForFunction(() => document.getElementById('account-popover').hidden, null, { timeout: 5000 });
    } finally {
      await ctx.close();
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

test('계정 메뉴의 운영센터 칸은 관리자에게만 로그아웃 바로 위에 보인다', { skip: skip || undefined }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [admin, expected] of [[true, true], [false, false]]) {
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', width: 1920, theme: 'garden', account: { admin } });
      try {
        await page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 20000 });
        await page.waitForTimeout(500);
        await page.click('#account-avatar');
        await page.waitForFunction(() => !document.getElementById('account-popover').hidden, null, { timeout: 5000 });
        await checkMenuBackground(page, 'garden');
        assert.equal(await shows(page, '#account-ops'), expected, `관리자=${admin}: 운영센터 칸 노출=${expected}`);
        if (expected) {
          const order = await page.evaluate(() => {
            const visible = [...document.querySelectorAll('#account-popover [role=menuitem]')].filter((el) => el.getClientRects().length && !el.hidden);
            const at = (id) => visible.indexOf(document.getElementById(id));
            return { ops: at('account-ops'), logout: at('account-logout'), total: visible.length };
          });
          assert.equal(order.ops, order.logout - 1, '운영센터는 로그아웃 바로 위에 있다');
          assert.equal(await page.evaluate(() => document.getElementById('account-ops').getAttribute('href')), '/admin.html', '운영센터 입구는 /admin.html 이다');
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

test('390: ☰ 는 그대로 보이고 계정 메뉴에는 첫 화면·공지를 더하지 않는다', { skip: skip || undefined }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const { ctx, page } = await openShellState(browser, base, { kind: 'member', brandFit: 'right', width: 390, height: 844, theme: 'night', touch: true });
    try {
      assert.equal(await shows(page, '#mobile-more'), true, '390: ☰ 더보기 단추는 보인다');
      assert.equal(await page.evaluate(() => [...document.querySelectorAll('.lt-wide-only')].every((el) => !el.getClientRects().length)), true, '390: 계정 메뉴 전용 첫 화면·공지는 숨김뿐이다');
      await page.click('#mobile-more');
      await page.waitForFunction(() => !document.getElementById('header-overflow').hidden, null, { timeout: 5000 });
      const fold = await page.evaluate(() => [...document.querySelectorAll('#header-overflow [role=menuitem]')].map((b) => b.textContent.trim()));
      assert.equal(fold.filter((text) => text === '공지').length, 1, '390 ☰ 메뉴에 공지가 한 번 있다');
      assert.equal(fold.at(-1), '로그아웃', '390 ☰ 메뉴도 로그아웃이 마지막이다(#2083)');
    } finally {
      await ctx.close();
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});
