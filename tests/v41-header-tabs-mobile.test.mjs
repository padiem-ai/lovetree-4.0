import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

/* 좁은 화면(390) 머리줄 시험 — 이슈 952(2026-11-19): CSS 미디어 규칙·접기 메뉴 마크업의
   소스 글자 계약(19 단정)을 지우고, 같은 약속을 390 실제 화면에서 확인하는 실행 시험으로 바꿨다.
   LT_SHELL_952_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패). */

const REQUIRE952 = process.env.LT_SHELL_952_REQUIRE === '1';
let chromium952 = null;
let skip952 = false;
try {
  ({ chromium: chromium952 } = await import('playwright'));
  if (!existsSync(chromium952.executablePath())) skip952 = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip952 = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE952 && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip952 = '빌드 결과가 없어 실행 시험을 건너뜀';

function tree952(n) {
  let t = createTree({ subject: '시험' + n, title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  t = addMoment(t, { title: '순간', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, t.moments[0].id, '2026-11-18T00:01:00Z');
  return t;
}

test('실행(390): 머리줄은 접어 한 줄로 남고, 더보기 메뉴에 화면이 모두 있다', { skip: skip952 || undefined }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch({ headless: true });
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
    await page.waitForTimeout(500);

    const folded = await page.evaluate(() => {
      const rects = (id) => !!document.getElementById(id)?.getClientRects().length;
      return {
        community: rects('community-menu'),
        treeViews: [...document.querySelectorAll('#tree-views button')].some((b) => b.getClientRects().length),
        write: rects('write-menu'),
        more: rects('mobile-more'),
        headerHeight: document.querySelector('.app-header')?.offsetHeight
      };
    });
    assert.equal(folded.community, false, '390: 둘러보기 단추는 접힌다');
    assert.equal(folded.treeViews, false, '390: 서재·책·보드·지도 탭은 접힌다');
    assert.equal(folded.write, false, '390: ＋ 순간 추가는 접힌다');
    assert.equal(folded.more, true, '390: 더보기(☰) 단추는 보인다');
    assert.equal(folded.headerHeight, 57, `390: 머리줄은 한 줄 57px(${folded.headerHeight}px)`);

    await page.click('#mobile-more');
    await page.waitForFunction(() => !document.getElementById('header-overflow')?.hidden, null, { timeout: 5000 });
    const menu = await page.evaluate(() => ({
      items: [...document.querySelectorAll('#header-overflow [role=menuitem]')].map((b) => b.classList.contains('lt-fold-account') ? '내 계정' : (b.querySelector('.lt-menu-label > span') || b).textContent.trim()),
      current: [...document.querySelectorAll('#header-overflow [role=menuitem]')].find((b) => b.getAttribute('aria-current') === 'true')?.textContent.trim() || null
    }));
    // #2542 보충: 휴대폰 이동판에서는 계정 줄(내 계정·내 글 반응·내 의견·일지)과 로그인을 뺀다 — 계정 동그라미가 맡는다. 맨 아래는 약관 줄이다.
    assert.deepEqual(
      menu.items,
      ['첫 화면', '둘러보기', '서재', '트리', '보드', '책', '지도', '＋ 순간 추가', '러브트리 새 소식', '공지', '도움말', '의견 보내기', '개인정보 처리방침', '이용약관'],
      '접기 메뉴도 맨 위 메뉴와 같은 구조·순서다(#380 2번, 261117 서재 첫 자리, #2542 보충으로 계정 줄은 계정 메뉴로)'
    );
    assert.equal(menu.current, '첫 화면', '지금 보는 화면 항목에 aria-current가 있다(#458)');

    await page.locator('#header-overflow').getByRole('menuitem', { name: '서재', exact: true }).click();
    await page.waitForFunction(() => document.getElementById('header-overflow')?.hidden, null, { timeout: 5000 });
    await page.waitForFunction(() => document.body.dataset.fabLift === 'shelf');
    for (const width of [390,360]) {
      await page.setViewportSize({ width, height: 844 });
      const logo = await page.locator('.app-header .brand').evaluate(el => {
        const word = el.querySelector('.brand-word');
        const box = el.getBoundingClientRect();
        return {
          name: word.textContent, shown: word.checkVisibility(),
          initials: getComputedStyle(el,'::before').content,
          width: box.width, height: box.height, overflow: document.documentElement.scrollWidth - innerWidth
        };
      });
      assert.equal(logo.name, 'LoveTree4.1');
      assert.equal(logo.shown, true);
      assert.notEqual(logo.initials, '"LT"');
      assert.ok(logo.width >= 44 && logo.height >= 44 && logo.overflow === 0);
    }
    assert.ok(true, '항목을 누르면 메뉴가 닫힌다');
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
});

// #2078 6번: 넓은 화면의 첫 화면·공지는 회원 계정 메뉴로 옮겼다. 손님은 로고와 첫 화면 공지를 쓴다.
// 390은 위 시험에서 접기 메뉴의 항목을 모두 확인한다.
test('#1942 32번 1440: 머리줄과 계정 메뉴에 같은 탭을 보이지 않는다(로그인·로그아웃)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch({ headless: true });
    for (const member of [true, false]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        if (member) await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-18T00:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/${member ? '?account=1' : ''}`, { waitUntil: 'load' });
        if (member) {
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
        }
        await page.waitForTimeout(500);
        const label = member ? '로그인' : '로그아웃';
        const header = await page.evaluate(() => [document.getElementById('community-menu'), ...document.querySelectorAll('#tree-views button[data-view]')]
          .filter((b) => { if (!b || b.hidden) return false; const r = b.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return false; const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && (hit === b || b.contains(hit)); })
          .map((b) => b.textContent.trim()));
        assert.ok(header.length >= 5 && header.includes('둘러보기'), `${label} 1440: 머리줄 탭이 실제로 보인다(${header.join(',')})`);
        assert.equal(await page.locator('#mobile-more').isVisible(), false, label + ' 1440: 접기 단추 없음');
        const notices = page.locator('#notices-panel');
        if (!member) {
          assert.ok(await page.locator('#account-entry').isVisible());
          assert.ok(await page.locator('.app-header .brand').isVisible());
          await page.locator('#notices-link').click({ timeout: 5000 });
          await notices.waitFor({ state: 'visible', timeout: 5000 });
          continue;
        }
        const account = page.locator('#account-avatar');
        const menu = page.locator('#account-popover');
        await page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click({ timeout: 5000 });
        await page.waitForFunction(() => [...document.querySelectorAll('#stage iframe')].some(frame =>
          frame.checkVisibility() && frame.contentWindow.location.pathname.endsWith('/track32-bookshelf.html')
        ), null, { timeout: 5000 });
        await account.click();
        await menu.waitFor({ state: 'visible', timeout: 5000 });
        const items = await menu.getByRole('menuitem').allInnerTexts();
        assert.deepEqual(items.map(item => item.trim()).filter(t => header.includes(t)), [], '1440: 계정 메뉴에 머리줄과 같은 탭 0개');
        assert.equal(await menu.getByRole('menuitem', { name: '공지', exact: true }).count(), 1);
        assert.equal(await menu.getByRole('menuitem', { name: '첫 화면으로', exact: true }).count(), 1);
        // 메뉴가 한 열을 다 채워 항목 옆에 빈 칸이 없다.
        const fit = await menu.evaluate(el => {
          const style = getComputedStyle(el);
          const inner = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const items = [...el.querySelectorAll('[role=menuitem]')].filter(item => item.getClientRects().length);
          return { inner: Math.round(inner), items: items.map(item => ({ w: Math.round(item.getBoundingClientRect().width), policy: !!item.closest('.account-menu-policy') })) };
        });
        // #2229: 약관 둘은 맨 아래 작은 글씨 한 줄이라 다른 줄과 폭이 다르다 — 나머지 줄은 한 열을 다 채운다.
        assert.ok(fit.items.length >= 2 && fit.items.filter(item => !item.policy).every(item => item.w >= fit.inner - 1), JSON.stringify(fit));
        assert.ok(fit.items.some(item => item.policy), JSON.stringify(fit));
        await menu.getByRole('menuitem', { name: '공지', exact: true }).click();
        await notices.waitFor({ state: 'visible', timeout: 5000 });
        assert.ok(await menu.isHidden());
        await page.keyboard.press('Escape');
        await notices.waitFor({ state: 'hidden', timeout: 5000 });
        await page.waitForFunction(() => document.activeElement?.id === 'account-avatar', null, { timeout: 5000 });
        await account.click();
        await menu.getByRole('menuitem', { name: '첫 화면으로', exact: true }).click();
        await page.waitForURL(url => url.hash === '#home', { timeout: 5000 });
        assert.ok(await menu.isHidden());
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
});

// #1029: 트리 이름 길이가 바뀌어도 단추 폭과 옆 탭(좁은 화면에서는 계정 단추) x가 그대로인지 수치로 잡는다.
function tree1029(title) {
  const t = createTree({ subject: '제목', title, note: '', emotion: '기쁨', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  t.title = title;
  return addMoment(t, { title: '기억', note: '', emotion: '기쁨', date: '2026-11-18', url: '' }, t.moments[0].id, '2026-11-18T00:01:00Z');
}

test('#1029 트리 이름 2·8·20자 × 1440·390 × 정원·밤: 단추 폭·탭 x 같음, 글자 넘침 0', { skip: skip952 || undefined, timeout: 300000 }, async (t) => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  const rows = [];
  try {
    for (const width of [1440, 390]) {
      for (const theme of ['garden', 'night']) {
        for (const len of [2, 8, 20]) {
          const name = '가'.repeat(len);
          const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: 900 }, reducedMotion: 'reduce' });
          await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
          await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
          await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree1029(name)] }, subject: '시험 계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
          const page = await ctx.newPage();
          await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
          await page.waitForTimeout(200);
          const m = await page.evaluate(() => {
            const b = document.getElementById('record-menu');
            const l = document.getElementById('source-label');
            const prefix = document.querySelector('.tree-prefix');
            const prefixVisible = prefix ? getComputedStyle(prefix).display !== 'none' && prefix.getBoundingClientRect().width > 0 : false;
            const legacyTreeMenuVisible = b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden';
            const br = b.getBoundingClientRect();
            const tab = document.querySelector('#tree-views button[data-view]')?.getBoundingClientRect();
            // 390에서는 탭이 접혀 있으므로 그 자리를 대신하는 계정 단추 x를 잰다.
            const nextX = tab && tab.width > 0 ? tab.x : document.getElementById('theme-toggle').getBoundingClientRect().x;
            let glyphOverflow = 0;
            for (const child of b.querySelectorAll('*')) {
              const r = child.getBoundingClientRect();
              if (!r.width && !r.height) continue;
              glyphOverflow = Math.max(glyphOverflow, r.right - br.right, br.left - r.left, r.bottom - br.bottom, br.top - r.top);
            }
            return {
              buttonWidth: Math.round(br.width * 100) / 100,
              nextX: Math.round(nextX * 100) / 100,
              glyphOverflow: Math.round(Math.max(0, glyphOverflow) * 100) / 100,
              pageOverflow: Math.round((document.documentElement.scrollWidth - document.documentElement.clientWidth) * 100) / 100,
              label: l.textContent,
              prefixVisible, legacyTreeMenuVisible, prefixText: prefix ? prefix.textContent.trim() : '', aria: b.getAttribute('aria-label'),
              title: b.title,
              inViewport: br.left >= 0 && br.right <= window.innerWidth
            };
          });
          rows.push({ width, theme, len, ...m });
          assert.equal(m.label, name, `${width}·${theme}·${len}자: 단추 안에는 이름만`);
          assert.ok(m.title.includes(name), `${width}·${theme}·${len}자: title에 전체 이름`);
          assert.equal(m.inViewport, true, `${width}·${theme}·${len}자: 버튼이 화면 안`);
          assert.equal(m.prefixVisible, width === 1440 && m.legacyTreeMenuVisible, `${width}: 밖의 '트리' 글자 ${width === 1440 ? '보임' : '숨김'}`);
          if (width === 1440 && m.legacyTreeMenuVisible) assert.equal(m.prefixText, '트리', '1440: 고정 글자는 트리');
          assert.equal(m.aria, `트리: ${name}, 트리 바꾸기`, '스크린리더 이름');
          await ctx.close();
        }
      }
    }
  } finally { await browser.close(); server.close(); }
  t.diagnostic(JSON.stringify(rows));
  for (const width of [1440, 390]) {
    for (const theme of ['garden', 'night']) {
      const group = rows.filter((r) => r.width === width && r.theme === theme);
      assert.equal(group.length, 3, `${width}·${theme}: 이름 길이 3종`);
      assert.equal(new Set(group.map((r) => r.buttonWidth)).size, 1, `${width}·${theme}: 단추 폭 차이 0`);
      assert.equal(new Set(group.map((r) => r.nextX)).size, 1, `${width}·${theme}: 탭·계정 단추 x 차이 0`);
    }
  }
  assert.equal(rows.filter((r) => r.glyphOverflow > 0 || r.pageOverflow > 0).length, 0, '글자 넘침 0');
});


// ── #2017 시험 보기 스위치(public/v41/try-flags.mjs) ──
function fakeTryWindow(href, { blocked = false } = {}) {
  const map = new Map();
  const win = {
    location: { href },
    history: { state: null, replaceState(state, _title, next) { win.location.href = new URL(next, win.location.href).href; } }
  };
  Object.defineProperty(win, 'localStorage', { get() { if (blocked) throw new Error('blocked'); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) }; } });
  return { win, map };
}

test('#2017 시험 보기 스위치: 켜기·여러 개·끄기, 주소에서 try 만 뺀다', async () => {
  const { applyTryFromUrl, tryOn, readTry, TRY_KEY } = await import('../public/v41/try-flags.mjs');
  const { win, map } = fakeTryWindow('https://x.test/v41/?account=1&try=cover-thumb,Demo-2#my/shelf');
  assert.deepEqual(applyTryFromUrl(win), ['cover-thumb', 'demo-2']);
  assert.equal(tryOn('cover-thumb', win), true);
  assert.equal(tryOn('demo-2', win), true, '대문자는 소문자로 읽는다');
  assert.equal(win.location.href, 'https://x.test/v41/?account=1#my/shelf', 'try 인자만 빠지고 나머지 주소는 그대로');
  assert.deepEqual(JSON.parse(map.get(TRY_KEY)), ['cover-thumb', 'demo-2']);
  // 다른 이름을 더 켜면 앞의 이름도 남는다.
  win.location.href = 'https://x.test/v41/?try=book-x';
  applyTryFromUrl(win);
  assert.deepEqual(readTry(win), ['cover-thumb', 'demo-2', 'book-x']);
  // 주소에 try 가 없으면 기억한 값을 그대로 쓴다.
  win.location.href = 'https://x.test/v41/';
  assert.deepEqual(applyTryFromUrl(win), ['cover-thumb', 'demo-2', 'book-x']);
  // off 는 모두 끈다.
  win.location.href = 'https://x.test/v41/?try=off';
  assert.deepEqual(applyTryFromUrl(win), []);
  assert.equal(map.has(TRY_KEY), false);
  assert.equal(tryOn('cover-thumb', win), false);
  assert.equal(win.location.href, 'https://x.test/v41/');
});

test('#2017 시험 보기 스위치: 잘못된 이름은 무시하고 8개까지만, 저장소를 못 쓰면 꺼짐', async () => {
  const { applyTryFromUrl, tryOn, readTry, TRY_KEY } = await import('../public/v41/try-flags.mjs');
  const { win, map } = fakeTryWindow('https://x.test/v41/?try=' + encodeURIComponent('a b,<x>,' + 'z'.repeat(33) + ',ok_1,가나,ok-2,,ok-2'));
  assert.deepEqual(applyTryFromUrl(win), ['ok-2'], '공백·기호·33자·밑줄·한글은 버리고 겹침은 하나로');
  win.location.href = 'https://x.test/v41/?try=' + Array.from({ length: 10 }, (_, i) => 'n' + i).join(',');
  assert.equal(applyTryFromUrl(win).length, 8, '최대 8개');
  map.set(TRY_KEY, '{깨진 값');
  assert.deepEqual(readTry(win), [], '깨진 저장값은 꺼짐');
  const blocked = fakeTryWindow('https://x.test/v41/?try=cover-thumb', { blocked: true }).win;
  assert.deepEqual(applyTryFromUrl(blocked), [], '저장소를 못 쓰면 조용히 꺼짐');
  assert.equal(tryOn('cover-thumb', blocked), false);
  assert.equal(blocked.location.href, 'https://x.test/v41/', '그래도 주소에서는 뺀다');
});

test('#2078 7번 시험 보기 토글: 메뉴에 늘 있고 상태를 문구로 알리며, 누륵면 볼던 화면(주소·해시)을 그대로 두고 켜고 끈다(390 ☰·1440 계정)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/account', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, admin: true, subject: '검사기계정' }) }));
        await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        // 넓은 화면 회원은 계정 메뉴(C)로, 휴드폰은 ☰로 연다(이슈 2078 6번 구조).
        const menuId = width === 1440 ? 'account-popover' : 'header-overflow';
        const trigger = width === 1440 ? '#account-avatar' : '#mobile-more';
        const openMenu = async () => {
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForFunction(() => { const el = document.getElementById('account-ops'); return !!el && !el.hidden; }, null, { timeout: 20000 });
          await page.waitForTimeout(300);
          await page.evaluate((id) => document.getElementById(id).click(), trigger.slice(1));
          await page.waitForFunction((id) => !document.getElementById(id)?.hidden, menuId, { timeout: 15000 });
          await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }, `#${menuId} .lt-try-toggle`, { timeout: 20000 });
        };
        await page.goto(`${base}/v41/?account=1&try=cover-thumb,BAD_NAME#my/shelf`, { waitUntil: 'load' });
        await page.waitForFunction(() => !location.search.includes('try='), null, { timeout: 10000 });
        assert.equal(new URL(page.url()).search, '?account=1', width + ': 주소에서 try 만 빠진다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), '["cover-thumb"]', width + ': 잘못된 이름은 버리고 켠 이름만 기억');
        await openMenu();
        const trySelector = `#${menuId} .lt-try-toggle`;
        // #2542: 상태는 문구가 아니라 스위치(aria-checked)·손잡이로 보인다.
        const tryChecked = () => page.evaluate((selector) => document.querySelector(selector)?.getAttribute('aria-checked') || '', trySelector);
        assert.equal(await tryChecked(), 'true', width + ': 켜져 있으면 스위치가 켜짐');
        // 볼던 화면(주소·해시) 그대로 두고 끈다 — 다시 불러오지 않는다.
        const urlBefore = page.url();
        await page.locator(trySelector).click();
        await page.waitForTimeout(600);
        assert.equal(page.url(), urlBefore, width + ': 눌러도 주소·해시가 그대로다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), null, width + ': 누륵면 모두 꺼진다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try.last')), '["cover-thumb"]', width + ': 끄기 전 이름을 기억한다');
        await openMenu();
        assert.equal(await tryChecked(), 'false', width + ': 꺼져 있으면 스위치가 꺼짐');
        // 다시 켜면 기억한 이름들이 돌아온다.
        await page.locator(trySelector).click();
        await page.waitForTimeout(600);
        assert.equal(page.url(), urlBefore, width + ': 켤 때도 주소·해시가 그대로다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), '["cover-thumb"]', width + ': 기억한 이름을 다시 켠다');
        await openMenu();
        assert.equal(await tryChecked(), 'true', width + ': 다시 켜면 스위치가 켜짐');
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

test('#2117 시험 보기 토글: 저장이 없는 새 브라우저에서도 켜기가 켜지고 기본 시제품이 적용되며, 끄면 원래대로 돌아온다(390 ☰·1440 계정)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        // 저장이 없는 새 브라우저: 테마만 심고 lt41.try·lt41.try.last 는 심지 않는다.
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/account', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, admin: true, subject: '검사기계정' }) }));
        await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        const menuId = width === 1440 ? 'account-popover' : 'header-overflow';
        const trigger = width === 1440 ? '#account-avatar' : '#mobile-more';
        const openMenu = async () => {
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForFunction(() => { const el = document.getElementById('account-ops'); return !!el && !el.hidden; }, null, { timeout: 20000 });
          await page.waitForTimeout(300);
          await page.evaluate((id) => document.getElementById(id).click(), trigger.slice(1));
          await page.waitForFunction((id) => !document.getElementById(id)?.hidden, menuId, { timeout: 15000 });
          await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }, `#${menuId} .lt-try-toggle`, { timeout: 20000 });
        };
        const trySelector = `#${menuId} .lt-try-toggle`;
        const tryChecked = () => page.evaluate((selector) => document.querySelector(selector)?.getAttribute('aria-checked') || '', trySelector);
        const stored = () => page.evaluate(() => ({ now: localStorage.getItem('lt41.try'), last: localStorage.getItem('lt41.try.last') }));

        await page.goto(`${base}/v41/?account=1#my/shelf`, { waitUntil: 'load' });
        await openMenu();
        // 켜기 전: 저장이 비어 있고 문구는 꺼짐이다.
        assert.deepEqual(await stored(), { now: null, last: null }, width + ': 새 브라우저에는 시험 보기 저장이 없다');
        assert.equal(await tryChecked(), 'false', width + ': 켜기 전 스위치가 꺼짐');

        // 켜기 → 켜짐 표시 + 기본 시제품이 기억된다.
        const urlBefore = page.url();
        await page.locator(trySelector).click();
        await page.waitForTimeout(700);
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), '["cover-thumb"]', width + ': 켜면 기본 시제품을 기억한다');
        await openMenu();
        assert.equal(await tryChecked(), 'true', width + ': 켜면 스위치가 켜짐');
        assert.equal(page.url(), urlBefore, width + ': 켜도 보던 화면 주소가 그대로다');

        // 끄기 → 꺼짐 표시 + 저장이 비고, 끄기 전 이름은 기억된다.
        await page.locator(trySelector).click();
        await page.waitForTimeout(700);
        assert.deepEqual(await stored(), { now: null, last: '["cover-thumb"]' }, width + ': 끄면 저장이 비고 끈 이름을 기억한다');
        await openMenu();
        assert.equal(await tryChecked(), 'false', width + ': 끄면 스위치가 꺼짐');
        assert.equal(page.url(), urlBefore, width + ': 꺼도 보던 화면 주소가 그대로다');
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

test('#2078 7번 시험 보기 토글: 꺼져 있어도 메뉴에 줄이 있다(390 ☰·1440 계정)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/account', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, admin: true, subject: '검사기계정' }) }));
        await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        const menuId = width === 1440 ? 'account-popover' : 'header-overflow';
        const trigger = width === 1440 ? '#account-avatar' : '#mobile-more';
        const openMenu = async () => {
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForFunction(() => { const el = document.getElementById('account-ops'); return !!el && !el.hidden; }, null, { timeout: 20000 });
          await page.waitForTimeout(300);
          await page.evaluate((id) => document.getElementById(id).click(), trigger.slice(1));
          await page.waitForFunction((id) => !document.getElementById(id)?.hidden, menuId, { timeout: 15000 });
          await page.waitForFunction((sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }, `#${menuId} .lt-try-toggle`, { timeout: 20000 });
        };
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        await openMenu();
        assert.equal(await page.locator(`#${menuId} .lt-try-toggle`).count(), 1, width + ': 꺼져 있어도 시험 보기 줄이 있다');
        assert.equal(await page.evaluate((selector) => document.querySelector(selector)?.getAttribute('aria-checked'), `#${menuId} .lt-try-toggle`), 'false', width + ': 꺼져 있으면 스위치가 꺼짐(#2542)');
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

// #1443: 흔적 없는 첫 그림. 기기에 로그인 흔적(lt41.headerAuthHint.v1)이 없어도 로그인 표식 쿠키가 있으면 회원 배치로 그려
// 회원으로 확정될 때 '순간 추가'가 나타나며 머리줄이 134px 밀리지 않는다(처음 로그인한 뒤·손님으로 둘러본 뒤 로그인한 때·기기 저장을 비운 뒤).
// 표식도 흔적도 없는 손님은 로그인 단추가 첫 그림부터 보인다. 기준은 첫 머리줄 시험(#1026)과 같다 — 첫 그림 뒤 8px 넘는 이동 0.
// 로그인 표식 쿠키(__Host-…, Secure)는 http 시험 주소에 심을 수 없어, 문서가 읽는 쿠키 글에 표식이 있는 것처럼 보이게 한다.
test('#1443 흔적 없는 첫 그림: 로그인 표식이 있는 회원은 내 화면 머리줄이 8px 넘게 움직이지 않고, 표식도 흔적도 없는 손님은 로그인 단추가 첫 그림부터 보인다', { skip: skip952 || undefined, timeout: 240000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  const workspace = { revision: 1, state: { version: 1, trees: [tree952(1)], prefs: {} }, subject: 'qa-nohint', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  const cases = [
    { who: '회원', hash: '#my/shelf', width: 1440, theme: 'night', stored: '' },
    { who: '회원', hash: '#my/map', width: 1440, theme: 'garden', stored: '' },
    { who: '회원', hash: '#home', width: 1440, theme: 'night', stored: '' },
    // 손님으로 둘러본 흔적(out)이 남은 채 로그인한 첫 화면
    { who: '회원', hash: '#my/book', width: 1440, theme: 'night', stored: 'out' },
    { who: '회원', hash: '#my/shelf', width: 390, theme: 'garden', stored: '' },
    { who: '회원', hash: '#my/shelf', width: 844, theme: 'night', stored: '' },
    { who: '손님', hash: '#my/shelf', width: 844, theme: 'night', stored: '' },
    { who: '손님', hash: '#my/shelf', width: 1440, theme: 'night', stored: '' },
    { who: '손님', hash: '#home', width: 1440, theme: 'garden', stored: '' }
  ];
  try {
    for (const { who, hash, width, theme, stored } of cases) {
      const member = who === '회원';
      const key = [who, hash, width, theme, stored ? '흔적 ' + stored : '흔적 없음'].join(' ');
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : width === 844 ? 390 : 900 }, reducedMotion: 'reduce' });
      try {
        if (member) await ctx.addInitScript(() => {
          const own = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
          Object.defineProperty(document, 'cookie', { configurable: true, get() { const value = own.get.call(document); return (value ? value + '; ' : '') + '__Host-lovetree-shared=1'; }, set(value) { own.set.call(document, value); } });
        });
        await ctx.addInitScript(([themeName, hint]) => {
          try { localStorage.setItem('lt41.theme', themeName); if (hint) localStorage.setItem('lt41.headerAuthHint.v1', hint); } catch {}
          window.__headerFrames = [];
          const names = ['.brand', '.main-nav', '.tree-frame', '.tree-slot', '#tree-views', '#community-menu', '.header-actions', '#assist-toggle', '#theme-toggle', '.account-slot', '#account-entry', '#account-avatar', '#record-menu', '#write-menu', '#mobile-more'];
          const shown = (selector) => {
            const el = document.querySelector(selector);
            if (!el || el.hidden) return false;
            const style = getComputedStyle(el), box = el.getBoundingClientRect();
            return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05 && box.width > 0 && box.height > 0;
          };
          const snap = () => {
            if (!document.querySelector('.app-header')) return;
            const rects = Object.fromEntries(names.map((selector) => { const box = document.querySelector(selector)?.getBoundingClientRect(); return [selector, box && box.width > 0 && box.height > 0 ? [box.x, box.y, box.width, box.height] : null]; }));
            window.__headerFrames.push({ t: performance.now(), rects, login: shown('#account-entry'), avatar: shown('#account-avatar'), write: shown('#write-menu'), more: shown('#mobile-more'), phase: document.documentElement.dataset.ltAuthPhase || '', hint: document.documentElement.dataset.ltAuthHint || '' });
          };
          const timer = setInterval(snap, 50);
          window.__stopHeaderFrames = () => { clearInterval(timer); snap(); };
        }, [theme, stored]);
        await ctx.route('**/api/**', async (route) => {
          const path = new URL(route.request().url()).pathname;
          if (path === '/api/workspace') {
            await new Promise((ok) => setTimeout(ok, 180));
            return member ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) : route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
          }
          if (path === '/api/account') return member ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: workspace.subject }) }) : route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":{"code":"not_logged_in"}}' });
          return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/' + hash, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(2800);
        const result = await page.evaluate(() => { window.__stopHeaderFrames(); return { fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime, frames: window.__headerFrames }; });
        assert.ok(result.fcp > 0, key + ' 최초 콘텐츠 그림 확인');
        const frames = result.frames.filter((frame) => frame.t >= result.fcp), first = frames[0], last = frames.at(-1), moves = {};
        assert.ok(first && last, key + ' 첫 그림 뒤 머리줄을 쟀다');
        for (const frame of frames) for (const [name, rect] of Object.entries(frame.rects)) {
          const end = last.rects[name];
          if (!rect || !end) continue;
          moves[name] = Math.max(moves[name] || 0, Math.max(...rect.map((value, index) => Math.abs(value - end[index]))));
        }
        assert.deepEqual(Object.entries(moves).filter(([, value]) => value > 8), [], key + ' 첫 그림 이후 8px 초과 이동 없음');
        assert.equal(last.phase, 'ready', key + " 머리줄 '확인 중'이 풀린다");
        if (width < 1000) {
          for (const frame of frames) {
            const ids = ['#mobile-more', '.brand', '#assist-toggle', '#theme-toggle', '.account-slot'];
            const boxes = ids.map(id => frame.rects[id]);
            assert.ok(boxes.every(Boolean), key + ' 첫 그림부터 ☰·로고·✦·☀·계정 칸을 잡는다 ' + JSON.stringify({ boxes, phase: frame.phase, hint: frame.hint }));
            assert.ok(boxes.every((box, i) => !i || boxes[i - 1][0] + boxes[i - 1][2] <= box[0]), key + ' 머리줄 순서 ☰·로고·✦·☀·계정 ' + JSON.stringify(boxes));
            assert.equal(boxes[2][2], 44, key + ' ✦ 칸 폭 44px');
          }
          assert.equal(await page.locator('#assist-toggle').isEnabled(), true, key + ' 회원은 도우미, 손님은 로그인 안내를 열 수 있다');
        }
        if (member) {
          assert.equal(last.hint, 'in', key + ' 회원으로 확정');
          assert.equal(frames.some((frame) => frame.login), false, key + " 회원에게 '로그인'이 잠깐도 보이지 않는다");
          if (width >= 1000) assert.ok(last.avatar && last.write, key + " 확정 뒤 계정 동그라미와 '순간 추가'가 보인다");
          else assert.equal(last.more, true, key + ' 좁은 머리줄은 ☰ 가 보인다');
        } else {
          assert.equal(last.hint, 'out', key + ' 손님으로 확정');
          assert.equal(first.login, true, key + ' 로그인 단추가 첫 그림부터 보인다');
          assert.equal(frames.every((frame) => frame.login), true, key + ' 로그인 단추가 확인하는 동안에도 가려지지 않는다');
          assert.equal(frames.some((frame) => frame.write || frame.avatar), false, key + " 손님에게 '순간 추가'·계정 동그라미가 보이지 않는다");
        }
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

test('#2501 방문 주소에서는 ✦가 나타나지 않고, 손님 홈으로 돌아오면 제자리에 온다', { skip: skip952 || undefined, timeout: 90000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const { fixtureTree, SHARE_ID } = await import('./helpers/shell-states.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch();
    const tree = fixtureTree();
    const visit = { ok: true, visit: { shareId: SHARE_ID, view: 'shelf', entryMomentId: tree.moments[0].id, prefs: {} }, tree, shelf: [] };
    for (const [width, height] of [[390, 844], [844, 390]]) {
      for (const [hash, endpoint] of [[`#visit/${SHARE_ID}/shelf`, `/api/public/visits/${SHARE_ID}`], ['#u/qa_owner/shelf', '/api/public/people/qa_owner/visit']]) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          const reply = Promise.withResolvers();
          await ctx.route('**/api/**', r => r.fulfill({ status: ['/api/account', '/api/workspace'].includes(new URL(r.request().url()).pathname) ? 401 : 200, json: { ok: false, items: [] } }));
          await ctx.route('**' + endpoint, async r => { await reply.promise; await r.fulfill({ json: visit }); });
          const page = await ctx.newPage();
          try {
            const requested = page.waitForRequest(r => new URL(r.url()).pathname === endpoint);
            await page.goto(base + '/v41/' + hash, { waitUntil: 'domcontentloaded' });
            await requested;
            assert.equal(await page.locator('#assist-toggle').isVisible(), false, `${width} ${hash} 응답 전 ✦ 없음`);
          } finally { reply.resolve(); }
          await page.waitForFunction(() => document.body.dataset.recordSource === 'share');
          assert.equal(await page.locator('#assist-toggle').isVisible(), false, `${width} ${hash} 감상 중 ✦ 없음`);
          await page.locator('.brand').click();
          await page.waitForFunction(() => location.hash === '#home' && document.body.dataset.recordSource !== 'share');
          assert.equal(await page.locator('#assist-toggle').isVisible(), true, `${width} ${hash} 홈 복귀 뒤 ✦가 예약 칸에 보인다`);
          assert.equal(await page.locator('#assist-toggle').isEnabled(), true, `${width} ${hash} 손님은 로그인 안내를 열 수 있다`);
        } finally { await ctx.close(); }
      }
    }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
});

test('#2501 PC에서는 회원이 로컬 백업을 열면 로그인 흔적이 남아 있어도 ✦가 숨는다', { skip: skip952 || undefined, timeout: 45000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const { openShellState, fixtureTree } = await import('./helpers/shell-states.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch();
    const { page, ctx } = await openShellState(browser, base, { screen: 'home', kind: 'member', returning: true });
    try {
      const toggle = page.locator('#assist-toggle');
      await toggle.waitFor();
      assert.equal(await toggle.isEnabled(), true);
      const state = { version: 1, trees: [fixtureTree()], prefs: {} };
      await page.locator('#file').setInputFiles({ name: 'fixture.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
      await page.waitForFunction(() => document.body.dataset.recordSource === 'file');
      assert.equal(await toggle.isVisible(), false, '백업의 단추는 PC에서 숨는다');
      assert.equal(await toggle.isDisabled(), true);
    } finally { await ctx.close(); }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
});

// #2542 보충: 휴대폰 머리줄 순서 [☰] LoveTree … [☀][C], 손님은 C 자리에 로그인, 내 글 반응 점은 C에 붙는다(390 × 밤·정원).
test('#2542 휴대폰 머리줄 순서·로그인 단추·내 글 반응 점(390 × 밤·정원)', { skip: skip952 || undefined, timeout: 300000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch({ headless: true });
    for (const theme of ['night', 'garden']) {
      const m = await openShellState(browser, base, { kind: 'member', width: 390, height: 844, theme, touch: true, notices: [{ id: 'n1' }] });
      try {
        const { page } = m;
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
        // 러브트리 새 소식 점은 ☰에 붙고(#2542 보충), 내 글 반응이 없으면 동그라미에는 붙지 않는다.
        await page.waitForFunction(() => document.getElementById('mobile-more')?.classList.contains('has-updates-dot'), null, { timeout: 10000 });
        const ord = await page.evaluate(() => {
          const r = (id) => document.getElementById(id)?.getBoundingClientRect();
          const brandEl = document.querySelector('.app-header .brand-word');
          const box = (id) => { const b = r(id); return b ? { w: b.width, h: b.height } : null; };
          return {
            more: r('mobile-more')?.left, brand: brandEl?.getBoundingClientRect().left, themeB: r('theme-toggle')?.left, avatar: r('account-avatar')?.left,
            avatarDot: document.getElementById('account-avatar')?.classList.contains('has-dot'),
            gapToAvatar: (r('account-avatar')?.left ?? 0) - (r('theme-toggle')?.right ?? 0),
            sizes: { more: box('mobile-more'), theme: box('theme-toggle'), avatar: box('account-avatar') }
          };
        });
        assert.ok(ord.more < ord.brand && ord.brand < ord.themeB && ord.themeB < ord.avatar, theme + ' 회원 머리줄 순서 ☰ < 브랜드 < ☀ < C(#2542 보충)');
        assert.equal(ord.avatarDot, false, theme + ' 새 소식만 있을 때는 동그라미에 점이 없다(점은 ☰에)');
        assert.ok(ord.gapToAvatar >= 0 && ord.gapToAvatar <= 16, theme + ' ☀와 C가 오른쪽에 붙어 있다(간격 ' + Math.round(ord.gapToAvatar) + 'px)');
        for (const [name, s] of Object.entries(ord.sizes)) assert.ok(s && s.w >= 44 && s.h >= 44, theme + ' ' + name + ' 누름 영역 44px 이상');
      } finally { await m.ctx.close(); }

      const g = await openShellState(browser, base, { kind: 'guest', width: 390, height: 844, theme, touch: true });
      try {
        const { page } = g;
        await page.waitForFunction(() => !!document.getElementById('account-entry')?.getClientRects().length, null, { timeout: 10000 });
        const ord = await page.evaluate(() => {
          const r = (id) => document.getElementById(id)?.getBoundingClientRect();
          const brandEl = document.querySelector('.app-header .brand-word');
          const login = r('account-entry');
          return {
            more: r('mobile-more')?.left, brand: brandEl?.getBoundingClientRect().left, themeB: r('theme-toggle')?.left, loginX: login?.left,
            loginBox: login ? { w: login.width, h: login.height } : null,
            gapToLogin: (login?.left ?? 0) - (r('theme-toggle')?.right ?? 0),
            avatarVisible: !!document.getElementById('account-avatar')?.getClientRects().length
          };
        });
        assert.ok(ord.more < ord.brand && ord.brand < ord.themeB && ord.themeB < ord.loginX, theme + ' 손님 머리줄 순서 ☰ < 브랜드 < ☀ < 로그인(#2542 보충)');
        assert.equal(ord.avatarVisible, false, theme + ' 손님에게 계정 동그라미가 없다');
        assert.ok(ord.loginBox && ord.loginBox.w >= 44 && ord.loginBox.h >= 44, theme + ' 로그인 단추 44px 이상');
        assert.ok(ord.gapToLogin >= 0 && ord.gapToLogin <= 16, theme + ' ☀와 로그인이 오른쪽에 붙어 있다(간격 ' + Math.round(ord.gapToLogin) + 'px)');
      } finally { await g.ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

// #2542 보충: 휴대폰 ☰ 이동판 — 묶음 이름 없이 구분선만, 화면 일곱 칸 같은 진하기, 로그인 필요한 화면은 자물쇠, '+ 순간 추가' 분리 줄, 맨 아래 약관(390 × 밤·정원 × 로그인·로그아웃).
test('#2542 휴대폰 ☰ 이동판: 로그인·로그아웃 각각(390 × 밤·정원)', { skip: skip952 || undefined, timeout: 300000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium952.launch({ headless: true });
    const foldOf = async (page) => page.evaluate(() => {
      const panel = document.getElementById('header-overflow');
      const items = [...panel.querySelectorAll('[role="menuitem"]')].filter((el) => el.getClientRects().length);
      const byText = (label) => items.find((el) => el.textContent.trim().startsWith(label));
      const news = byText('러브트리 새 소식');
      return {
        texts: items.map((el) => el.textContent.trim()),
        groupNames: [...panel.querySelectorAll('.lt-fold-group')].filter((el) => el.getClientRects().length).map((el) => el.getAttribute('aria-label')),
        problems: items.filter((el) => {
          const s = el.getAttribute('aria-label') || '';
          return el.textContent.includes('🔒') || s.includes('(로그인 필요)');
        }).map((el) => el.textContent.trim()),
        addSection: byText('＋ 순간 추가')?.closest('.lt-fold-group')?.className,
        newsLabel: news?.getAttribute('aria-label'),
        currentLabels: items.filter((el) => el.getAttribute('aria-current') === 'true').map((el) => el.textContent.trim()),
        shortRows: items.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent.trim())
      };
    });
    for (const theme of ['night', 'garden']) {
      // 로그인 상태: 자물쇠 없음, 지금 화면(책)에만 표시, 새 소식 점 판정 유지.
      const m = await openShellState(browser, base, { kind: 'member', width: 390, height: 844, theme, touch: true, notices: [{ id: 'n1' }] });
      try {
        const { page } = m;
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
        await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
        await page.click('#mobile-more');
        await page.waitForFunction(() => [...document.querySelectorAll('#header-overflow [role="menuitem"]')].filter((el) => el.getClientRects().length).length > 5, null, { timeout: 8000 });
        const got = await foldOf(page);
        assert.deepEqual(got.texts.slice(0, 7), ['첫 화면', '둘러보기', '서재', '트리', '보드', '책', '지도'], theme + ' 로그인 이동판 앞 일곱 칸 순서(#2542 보충)');
        assert.deepEqual(got.problems, [], theme + ' 로그인 상태에서는 자물쇠가 없다');
        assert.deepEqual(got.currentLabels, ['책'], theme + ' 지금 화면(책)에만 현재 표시가 있다');
        assert.ok(got.addSection?.includes('lt-fold-add'), theme + " '+ 순간 추가'는 분리된 단추 줄이다");
        assert.ok((got.newsLabel || '').startsWith('러브트리 새 소식'), theme + ' 새 소식 줄 이름이 러브트리 새 소식이다');
        assert.deepEqual(got.groupNames.filter(Boolean), [], theme + ' 이동판에 묶음 이름이 없다');
        assert.deepEqual(got.texts.slice(-2), ['개인정보 처리방침', '이용약관'], theme + ' 이동판 맨 아래는 약관 줄이다');
        assert.equal(got.texts.includes('로그인'), false, theme + ' 이동판에 로그인이 없다');
        assert.equal(got.texts.includes('로그아웃'), false, theme + ' 이동판에 로그아웃이 없다');
        assert.deepEqual(got.shortRows, [], theme + ' 이동판 줄 44px 미만 없음');
      } finally { await m.ctx.close(); }

      // 로그아웃 상태: 다섯 화면에 자물쇠, '+ 순간 추가'와 자물쇠 줄을 누르면 로그인으로 간다.
      const g = await openShellState(browser, base, { kind: 'guest', width: 390, height: 844, theme, touch: true });
      try {
        const { page } = g;
        await page.waitForFunction(() => !!document.getElementById('account-entry')?.getClientRects().length, null, { timeout: 10000 });
        await page.click('#mobile-more');
        await page.waitForFunction(() => [...document.querySelectorAll('#header-overflow [role="menuitem"]')].filter((el) => el.getClientRects().length).length > 5, null, { timeout: 8000 });
        const got = await foldOf(page);
        assert.deepEqual(got.problems, ['서재🔒', '트리🔒', '보드🔒', '책🔒', '지도🔒'], theme + ' 로그아웃 이동판 다섯 화면에 자물쇠(#2542 보충)');
        assert.deepEqual(got.texts.slice(-2), ['개인정보 처리방침', '이용약관'], theme + ' 로그아웃 이동판 맨 아래도 약관 줄이다');
        assert.deepEqual(got.shortRows, [], theme + ' 로그아웃 이동판 줄 44px 미만 없음');
        // '+ 순간 추가'를 누르면 로그인 안내가 뜬다.
        await page.evaluate(() => [...document.querySelectorAll('#header-overflow [role="menuitem"]')].find((el) => el.textContent.trim().startsWith('＋ 순간 추가'))?.click());
        await page.waitForFunction(() => !!(document.querySelector('.lt-login-prompt') || document.querySelector('.lt-login-action')), null, { timeout: 8000 });
        // 자물쇠 줄을 누르면 로그인 시작 주소로 이동한다(화면을 열지 않는다).
        await page.click('#mobile-more');
        await page.waitForFunction(() => [...document.querySelectorAll('#header-overflow [role="menuitem"]')].filter((el) => el.getClientRects().length).length > 5, null, { timeout: 8000 });
        const before = page.url();
        await Promise.allSettled([
          page.waitForURL((u) => u.toString() !== before, { timeout: 8000 }),
          page.evaluate(() => [...document.querySelectorAll('#header-overflow [role="menuitem"]')].find((el) => el.textContent.includes('서재'))?.click())
        ]);
        const moved = page.url() !== before || !!(await page.evaluate(() => document.querySelector('.lt-login-prompt') || document.querySelector('.lt-login-action')).catch(() => null));
        assert.equal(moved, true, theme + ' 자물쇠 줄을 누르면 로그인으로 이동하거나 안내가 뜬다');
      } finally { await g.ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});
