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
        [],
        '묶음 이름은 없다(#2542 — 대표 결정으로 #2229 묶음 제목을 없앴다)'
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
            const visible = [...document.querySelectorAll('#account-popover [role="menuitem"], #account-popover [role="switch"]')].filter((el) => el.getClientRects().length && !el.hidden);
            const at = (id) => visible.indexOf(document.getElementById(id));
            const atText = (label) => visible.findIndex((el) => el.textContent.includes(label));
            return {
              ops: at('account-ops'), trial: at('account-try-toggle'), journal: atText('오늘 사용 일지'), terms: at('account-terms'), logout: at('account-logout'),
              heading: [...document.querySelectorAll('#account-popover .account-menu-group')].filter((el) => el.getClientRects().length).map((el) => el.textContent.trim()).join('|')
            };
          });
          // #2542: 묶음 이름 없이 구분선만 — 운영 덩어리(운영센터·시험 보기)는 설정 다음, 일지 덩어리 뒤에 약관 줄, 로그아웃은 끝이다.
          assert.equal(order.heading, '', '묶음 이름이 없다(#2542)');
          assert.equal(order.ops + 1, order.trial, '운영센터 다음이 시험 보기다');
          assert.ok(order.trial < order.journal && order.journal < order.terms && order.terms < order.logout, '운영·일지 덩어리 뒤에 약관 줄, 끝에 로그아웃');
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
      // #2542 보충: 휴대폰 이동판에는 로그아웃·로그인을 두지 않는다(계정 동그라미가 맡는다). 맨 아래는 약관 줄이다.
      assert.equal(fold.includes('로그아웃'), false, '390 ☰ 메뉴에 로그아웃이 없다(#2542 보충)');
      assert.equal(fold.includes('로그인'), false, '390 ☰ 메뉴에 로그인이 없다(#2542 보충)');
      assert.equal(fold.at(-1), '이용약관', '390 ☰ 메뉴 맨 아래는 이용약관이다(#2542 보충)');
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
          if (!phone) assert.deepEqual(got.groups, [], tag + ' 묶음 이름 없음(#2542)');
          else assert.deepEqual(got.foldGroups.filter((name) => ['내 활동', '알림·도움'].includes(name)), [], tag + ' ☰ 묶음 이름 없음(#2542 보충)');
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

// #2542: 역할별 줄·등급 배지·시험 보기 스위치·긴 이름이 잘리지 않음. 1440·390 × 밤·정원.
// #2921: 로그인 상태 1280·390 — 머리줄 계정 단추의 읽기 이름·제목·숨은 글자에 이메일이 없고, 사람 페이지 탭 제목은 '@아이디 · 러브트리'이며 떠나면 원래 제목으로 돌아온다.
test('#2921 로그인 상태 1280·390: 계정 단추 읽기 이름에 이메일이 없고, 사람 페이지 탭 제목이 @아이디로 바뀌었다가 떠나면 돌아온다', { skip: skip || undefined, timeout: 180000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const email = 'member@example.test';
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', width, height, theme: 'night', touch: width === 390 });
      try {
        // 사람 페이지 시험 자료 — 공개 트리가 없는 기본 프로필.
        await ctx.route('**/api/public/people/**', (route) => route.fulfill({
          status: 200, contentType: 'application/json',
          body: JSON.stringify({ person: { handle: 'tree_keeper', treeCount: 0, lastMomentDate: '', momentCount: 0, bio: '', representativeShareId: null }, trees: [], moments: [] })
        }));
        await page.waitForFunction(() => {
          const avatar = document.getElementById('account-avatar');
          return !!avatar && !avatar.hidden && (avatar.getAttribute('aria-label') || '').includes('로그인') && !!document.getElementById('account-email')?.textContent;
        }, null, { timeout: 15000 });
        await page.waitForTimeout(300);

        // 설정 화면(#account-settings) 밖의 DOM 글자·모든 속성(title·aria-label·숨은 것 포함)에 이메일이 없어야 한다.
        const leaks = () => page.evaluate((needle) => {
          const out = [];
          const skip = (el) => el?.closest?.('#account-settings') || el?.closest?.('script,style');
          const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.nodeValue.includes(needle) && !skip(node.parentElement)) out.push('text:' + (node.parentElement?.id || node.parentElement?.tagName || ''));
          }
          for (const el of document.querySelectorAll('*')) {
            if (skip(el)) continue;
            for (const attr of el.attributes) if (attr.value.includes(needle)) out.push(attr.name + ':' + (el.id || el.tagName));
          }
          return out;
        }, email);

        const header = await page.evaluate(() => {
          const avatar = document.getElementById('account-avatar'), mail = document.getElementById('account-email');
          return {
            aria: avatar.getAttribute('aria-label'), title: avatar.title,
            text: mail.textContent, mailTitle: mail.title, mailAria: mail.getAttribute('aria-label')
          };
        });
        assert.equal(header.aria, '내 계정 메뉴, 내 계정으로 로그인됨', width + ' 계정 단추 읽기 이름');
        assert.ok(!header.aria.includes('@') && !header.aria.includes(email), width + ' aria-label 에 이메일 형태 없음');
        assert.ok(!header.title.includes('@') && !header.title.includes(email), width + ' title 에 이메일 형태 없음');
        assert.deepEqual([header.text, header.mailTitle, header.mailAria], ['내 계정', '내 계정', '내 계정'], width + ' 계정 메뉴 글자·제목·읽기 이름');
        assert.deepEqual(await leaks(), [], width + ' 계정 메뉴를 열기 전 설정 화면 밖 이메일 없음');

        await page.click('#account-avatar');
        await page.waitForFunction(() => !document.getElementById('account-popover').hidden, null, { timeout: 5000 });
        assert.deepEqual(await leaks(), [], width + ' 계정 메뉴를 연 뒤에도 설정 화면 밖 이메일 없음');
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => document.getElementById('account-popover').hidden, null, { timeout: 5000 });

        // 사람 페이지(#u/<아이디>) 탭 제목: 들어가면 '@아이디 · 러브트리', 떠나면 원래 화면 제목으로.
        const before = await page.evaluate(() => ({ hash: location.hash, title: document.title }));
        assert.equal(before.title, '러브트리 4.1 · 책', width + ' 처음 화면 제목');
        await page.evaluate(() => { location.hash = '#u/tree_keeper'; });
        await page.waitForFunction(() => document.getElementById('person-page')?.open === true && document.title === '@tree_keeper · 러브트리', null, { timeout: 15000 });
        await page.locator('#person-page #person-title').getByText('@tree_keeper', { exact: true }).waitFor({ timeout: 15000 });
        assert.equal(await page.evaluate(() => document.title), '@tree_keeper · 러브트리', width + ' 사람 페이지 탭 제목');
        assert.deepEqual(await leaks(), [], width + ' 사람 페이지에서도 설정 화면 밖 이메일 없음');
        await page.locator('#person-page .person-back').click();
        await page.waitForFunction((prev) => location.hash === prev.hash && document.title === prev.title && document.getElementById('person-page')?.open === false, before, { timeout: 15000 });
        assert.equal(await page.evaluate(() => document.title), before.title, width + ' 떠나면 원래 탭 제목');
        assert.deepEqual(await leaks(), [], width + ' 떠난 뒤에도 설정 화면 밖 이메일 없음');
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

test('#2542 계정 메뉴: 역할별 줄·등급 배지·시험 보기 스위치·긴 이름(1440·390 × 밤·정원)', { skip: skip || undefined, timeout: 300000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const cases = [
      { tag: '일반 Plus', account: { tier: 'plus' }, badge: 'Plus', journal: false, ops: false },
      { tag: '페르소나 Free', account: { aiCustomer: true, tier: 'free' }, badge: 'Free', journal: true, ops: false },
      { tag: '관리자', account: { admin: true, tier: 'max' }, badge: '관리자', journal: true, ops: true }
    ];
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        for (const c of cases) {
          const tag = `${c.tag} ${width} ${theme}`;
          const { ctx, page } = await openShellState(browser, base, {
            kind: 'member', width, height, theme, touch: width === 390,
            account: c.account, prefs: { displayName: '아주긴표시이름입니다확인' }
          });
          try {
            // 등급 배지는 /api/account 답(tier)의 표시 이름으로 온다(#2542).
            await page.waitForFunction((badge) => document.getElementById('account-tier-badge')?.textContent === badge, c.badge, { timeout: 8000 });
            // 머리 줄 이름은 처음 몇 글자만으로 자르지 않는다(#2542) — 긴 이름 전체가 들어간다.
            assert.equal(await page.evaluate(() => document.getElementById('account-email')?.textContent), '아주긴표시이름입니다확인', tag + ' 이름이 글자수 자름 없이 보인다');
            await page.click('#account-avatar');
            await page.waitForFunction(() => !document.getElementById('account-popover').hidden, null, { timeout: 5000 });
            const items = await visibleMenu(page);
            const has = (label) => items.some((text) => text.includes(label));
            const indexOf = (label) => items.findIndex((text) => text.includes(label));
            assert.equal(has('내 글 반응'), true, tag + ' 내 글 반응 줄이 있다(#2542)');
            assert.equal(has('러브트리 새 소식'), true, tag + ' 러브트리 새 소식 줄이 있다(#2542)');
            assert.equal(has('오늘 사용 일지'), c.journal, tag + ' 오늘 사용 일지(페르소나·관리자만)');
            assert.equal(has('운영센터'), c.ops, tag + ' 운영센터(관리자만)');
            // 휴대폰에서는 공지·첫 화면으로 줄을 ☰ 이동판이 맡아 계정 메뉴에서 숨긴다(기존 규칙) — 보이는 줄끼리 순서만 본다.
            const orderLabels = ['내 글 반응', '러브트리 새 소식', '설정', '첫 화면으로', '개인정보 처리방침'];
            const positions = orderLabels.map((label) => indexOf(label)).filter((i) => i >= 0);
            assert.deepEqual(positions, [...positions].sort((a, b) => a - b), tag + ' 메뉴 줄 순서(#2542)');
            assert.equal(items.at(-1), '로그아웃', tag + ' 로그아웃이 마지막');
            // 모든 줄 누름 영역 44px 이상.
            const short = await page.evaluate(() => [...document.querySelectorAll('#account-popover [role="menuitem"]')]
              .filter((el) => el.getClientRects().length)
              .map((el) => ({ text: el.textContent.trim(), height: el.getBoundingClientRect().height }))
              .filter((row) => row.height < 44));
            assert.deepEqual(short, [], tag + ' 44px 미만 줄 없음');
            if (c.ops) {
              // 시험 보기는 켬·끔 상태가 보이는 스위치이고(#2542), 누르면 상태가 뒤집힌다.
              await page.waitForFunction(() => document.getElementById('account-try-toggle')?.getAttribute('aria-checked') === 'false', null, { timeout: 5000 });
              const sw = page.locator('#account-try-toggle');
              assert.equal(await page.evaluate(() => !!document.querySelector('#account-try-toggle .lt-try-switch')), true, tag + ' 시험 보기는 스위치 모양이다');
              await sw.click();
              await page.waitForFunction(() => document.getElementById('account-try-toggle')?.getAttribute('aria-checked') === 'true', null, { timeout: 5000 });
              assert.equal(await page.evaluate(() => document.getElementById('account-try-label')?.textContent), '시험 보기', tag + ' 스위치 이름은 시험 보기');
            } else {
              assert.equal(await page.evaluate(() => document.getElementById('account-try-toggle')?.getClientRects().length ?? 0), 0, tag + ' 시험 보기 스위치가 보이지 않는다');
            }
          } finally {
            await ctx.close();
          }
        }
      }
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});
