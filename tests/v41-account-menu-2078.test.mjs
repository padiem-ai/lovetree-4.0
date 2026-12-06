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
      for (const label of ['첫 화면으로', '공지', '설정', '로그아웃']) {
        assert.equal(items.filter((text) => text === label).length, 1, `${label} 항목은 계정 메뉴에 한 번만 있다`);
      }
      assert.equal(items.at(-1), '로그아웃', '로그아웃은 언제나 마지막이다(#2083)');
      // #2229: 운영 묶음은 운영자에게만 — 일반 회원 메뉴에는 운영센터·시험 보기가 없다.
      assert.equal(items.some((text) => text.includes('시험 보기')), false, '일반 회원에게 시험 보기 줄이 없다');
      assert.equal(items.some((text) => text.includes('운영센터')), false, '일반 회원에게 운영센터 줄이 없다');
      assert.deepEqual(
        await page.evaluate(() => [...document.querySelectorAll('#account-popover .account-menu-group')].filter((el) => el.getClientRects().length).map((el) => el.textContent.trim())),
        ['내 활동', '알림·도움', '설정'],
        '묶음 제목 순서(#2229)'
      );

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
        assert.equal(await shows(page, '#account-try-toggle'), expected, `관리자=${admin}: 시험 보기 칸 노출=${expected}`);
        if (expected) {
          const order = await page.evaluate(() => {
            const visible = [...document.querySelectorAll('#account-popover [role=menuitem]')].filter((el) => el.getClientRects().length && !el.hidden);
            const at = (id) => visible.indexOf(document.getElementById(id));
            return {
              ops: at('account-ops'), trial: at('account-try-toggle'), terms: at('account-terms'), logout: at('account-logout'),
              heading: [...document.querySelectorAll('#account-popover .account-menu-group')].filter((el) => el.getClientRects().length).map((el) => el.textContent.trim()).join('|')
            };
          });
          // #2229: 운영 묶음(운영센터·시험 보기)은 설정 다음, 약관 줄 앞이며 로그아웃은 끝이다.
          assert.equal(order.heading, '내 활동|알림·도움|설정|운영', '운영자 메뉴 묶음 순서');
          assert.equal(order.ops + 1, order.trial, '운영센터 다음이 시험 보기다');
          assert.ok(order.trial < order.terms && order.terms < order.logout, '운영 묶음 뒤에 약관 줄, 끝에 로그아웃');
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

// #2229: 묶음 제목 순서·운영 숨김·한 줄 줄·왼쪽 시작점·화면 안(넘으면 메뉴 안 스크롤)을 숫자로 확인한다.
test('#2229 계정·☰ 메뉴: 묶음 순서, 운영 0, 한 줄, 왼쪽 시작점, 메뉴가 화면 안', { skip: skip || undefined }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const kind of ['member', 'guest']) {
        if (width === 1440 && kind === 'guest') continue; // 넓은 손님은 드롭다운이 없다(설계).
        const phone = width !== 1440;
        const { ctx, page } = await openShellState(browser, base, { kind, width, height, theme: 'night', touch: phone });
        try {
          if (phone) await page.click('#mobile-more');
          else await page.click('#account-avatar');
          const menuId = phone ? 'header-overflow' : 'account-popover';
          await page.waitForFunction((id) => !document.getElementById(id).hidden, menuId, { timeout: 5000 });
          await page.waitForTimeout(120);
          const got = await page.evaluate((id) => {
            const menu = document.getElementById(id);
            const visible = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
            const groups = [...menu.querySelectorAll('.account-menu-group')].filter(visible).map((el) => el.textContent.trim());
            const foldGroups = [...menu.querySelectorAll('.lt-fold-group')].filter(visible).map((el) => el.getAttribute('aria-label'));
            const items = [...menu.querySelectorAll('[role=menuitem]')].filter(visible);
            const rows = items.map((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return { text: el.textContent.trim(), h: Math.round(r.height), left: Math.round(r.left + parseFloat(cs.paddingLeft || 0)), policy: !!el.closest('.account-menu-policy') };
            });
            const holder = menu.querySelector('.account-menu-policy');
            const holderLeft = holder ? Math.round(holder.getBoundingClientRect().left + parseFloat(getComputedStyle(holder).paddingLeft || 0)) : null;
            // #2229 후속: '새 소식' 표시(숫자·점) 상태와 위치.
            const news = menu.querySelector('#account-updates') || menu.querySelector('.lt-updates-entry');
            let indicator = null;
            if (news) {
              const count = news.querySelector('.account-menu-count');
              const countVisible = !!count && !count.hidden && count.getClientRects().length > 0;
              const after = getComputedStyle(news, '::after');
              const dotShown = after.display !== 'none' && after.content !== 'none' && after.content !== 'normal';
              const rowRect = news.getBoundingClientRect();
              indicator = { countVisible, dotShown, rowRightGap: countVisible ? Math.round(rowRect.right - count.getBoundingClientRect().right) : null };
            }
            const box = menu.getBoundingClientRect();
            return {
              groups, foldGroups, rows, holderLeft, indicator,
              opsHeading: groups.includes('운영') || foldGroups.includes('운영'),
              opsRow: items.some((el) => /운영센터|시험 보기/.test(el.textContent || '')),
              box: { top: Math.round(box.top), bottom: Math.round(box.bottom) }, overflowY: getComputedStyle(menu).overflowY
            };
          }, menuId);
          const tag = `${width}/${kind}`;
          // 1. 묶음 제목 순서 — 계정 메뉴는 표 그대로, ☰는 같은 상대 순서.
          if (!phone) assert.deepEqual(got.groups, ['내 활동', '알림·도움', '설정'], tag + ' 묶음 제목 순서');
          else assert.deepEqual(got.foldGroups.filter((name) => ['내 활동', '알림·도움'].includes(name)), ['내 활동', '알림·도움'], tag + ' ☰ 묶음 순서');
          // 2. 운영 묶음 0 — 손님·일반 회원.
          assert.equal(got.opsHeading, false, tag + ' 운영 묶음 없음');
          assert.equal(got.opsRow, false, tag + ' 운영센터·시험 보기 줄 없음');
          // 3. 모든 줄 한 줄 — 높이 44대(글자 줄바꿈 없음).
          for (const row of got.rows) assert.ok(row.h >= 44 && row.h <= 45, tag + ' 한 줄 높이 ' + row.text + ' ' + row.h);
          // 4. 글자 왼쪽 시작점 같음 — 계정 메뉴의 모든 줄, 약관 줄 포함 같은 x.
          if (!phone) {
            const lefts = got.rows.filter((row) => !row.policy).map((row) => row.left);
            assert.ok(lefts.length > 3 && lefts.every((x) => Math.abs(x - lefts[0]) <= 1), tag + ' 왼쪽 x ' + JSON.stringify(lefts));
            assert.ok(got.holderLeft !== null && Math.abs(got.holderLeft - lefts[0]) <= 1, tag + ' 약관 줄 시작점 ' + got.holderLeft + '/' + lefts[0]);
          }
          // 5. 메뉴가 화면 안 — 넘치면 메뉴 안에서만 스크롤.
          assert.ok(got.box.top >= 0 && got.box.bottom <= height, tag + ' 메뉴 상자 ' + JSON.stringify(got.box));
          assert.ok(['auto', 'scroll', 'visible', 'hidden'].includes(got.overflowY), tag + ' 넘침은 메뉴 안에서만 ' + got.overflowY);
          // 6. '새 소식' 표시는 하나 — 숫자가 있으면 숫자만(줄 오른쪽 끝, 차이 ≤16px), 없으면 점만.
          assert.ok(got.indicator, tag + ' 새 소식 줄이 있다');
          assert.equal(got.indicator.countVisible !== got.indicator.dotShown, true, tag + ' 표시는 하나 ' + JSON.stringify(got.indicator));
          if (got.indicator.countVisible) assert.ok(got.indicator.rowRightGap <= 16, tag + ' 숫자 오른쪽 끝 ' + JSON.stringify(got.indicator));
          if (!phone && kind === 'member') {
            const flip = await page.evaluate(() => {
              const news = document.getElementById('account-updates');
              const count = news.querySelector('.account-menu-count');
              const wasHidden = count.hidden;
              count.hidden = true;
              const shown = getComputedStyle(news, '::after').display !== 'none';
              count.hidden = wasHidden;
              return shown;
            });
            assert.equal(flip, true, tag + ' 숫자가 없으면 점만');
          }
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});
