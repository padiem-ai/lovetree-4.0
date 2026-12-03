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
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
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
      items: [...document.querySelectorAll('#header-overflow [role=menuitem]')].map((b) => b.classList.contains('lt-fold-account') ? '내 계정' : b.textContent.trim()),
      current: [...document.querySelectorAll('#header-overflow [role=menuitem]')].find((b) => b.getAttribute('aria-current') === 'true')?.textContent.trim() || null
    }));
    assert.deepEqual(
      menu.items,
      ['내 계정', '첫 화면', '둘러보기', '서재', '트리', '보드', '책', '지도', '＋ 순간 추가', '내 소식', '새 소식', '공지', '의견 보내기', '어떻게 쓰나요', '개인정보 처리방침', '이용약관', '로그아웃'],
      '접기 메뉴도 맨 위 메뉴와 같은 구조·순서다(#380 2번, 261117 서재 첫 자리)'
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
  } finally { await browser.close(); server.close(); }
});

// #1942 32번: 넓은 화면(1440)에서는 머리줄 탭(둘러보기·서재·트리·보드·책·지도)이 보이므로 ☰ 메뉴가 같은 탭을 또 보이지 않는다(탭 6개 + 공지였다).
// 로그인·로그아웃 둘 다 잰다. 390은 위 시험이 그대로 지킨다(메뉴에 화면이 모두 있다).
test('#1942 32번 1440: ☰ 메뉴는 머리줄에 보이는 탭을 다시 보이지 않는다(로그인·로그아웃)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    for (const member of [true, false]) {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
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
        await page.click('#mobile-more');
        await page.waitForFunction(() => !document.getElementById('header-overflow')?.hidden, null, { timeout: 5000 });
        const items = await page.evaluate(() => [...document.querySelectorAll('#header-overflow [role=menuitem]')].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()));
        assert.deepEqual(items.filter((t) => header.includes(t)), [], `${label} 1440: ☰ 메뉴에 머리줄 탭과 같은 항목 0개(메뉴 ${items.join(',')})`);
        assert.ok(items.includes('공지'), `${label} 1440: 머리줄에 없는 공지는 ☰ 메뉴에 남는다`);
        assert.ok(items.includes('첫 화면'), `${label} 1440: 로고뿐인 첫 화면은 ☰ 메뉴에 남는다`);
        // #1942 32번 덧붙임(CTO 확정): 판 폭을 남은 항목에 맞춘다 — 항목이 판 안쪽 폭을 다 채우고 빈 칸이 없다(360 판에 169 항목 둘이었다).
        const fit = await page.evaluate(() => { const m = document.getElementById('header-overflow'), cs = getComputedStyle(m); const inner = m.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); return { inner: Math.round(inner), items: [...m.querySelectorAll('[role=menuitem]')].filter((b) => b.getClientRects().length).map((b) => Math.round(b.getBoundingClientRect().width)) }; });
        assert.ok(fit.items.length >= 2 && fit.items.every((w) => w >= fit.inner - 1), `${label} 1440: ☰ 판에 빈 칸 없음 ${JSON.stringify(fit)}`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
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
          const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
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

test('#2017 시험 보기 스위치 실행: 꺼져 있으면 ☰ 메뉴에 줄 0개, ?try= 로 켜면 맨 아래 한 줄, 누르면 끄고 다시 불러온다(390·1440)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        const openMenu = async () => {
          await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
          await page.waitForTimeout(300);
          await page.click('#mobile-more');
          await page.waitForFunction(() => !document.getElementById('header-overflow')?.hidden, null, { timeout: 5000 });
        };
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        await openMenu();
        assert.equal(await page.locator('#header-overflow .lt-fold-try, #header-overflow .lt-try-off').count(), 0, width + ': 꺼져 있으면 시험 보기 줄 0개');
        await page.goto(`${base}/v41/?account=1&try=cover-thumb,BAD_NAME`, { waitUntil: 'load' });
        await page.waitForFunction(() => !location.search.includes('try='), null, { timeout: 10000 });
        assert.equal(new URL(page.url()).search, '?account=1', width + ': 주소에서 try 만 빠진다');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), '["cover-thumb"]', width + ': 잘못된 이름은 버리고 켠 이름만 기억');
        await openMenu();
        const last = await page.evaluate(() => { const items = [...document.querySelectorAll('#header-overflow [role=menuitem]')]; return items.at(-1)?.textContent.trim(); });
        assert.equal(last, '시험 보기 켜짐 · 끄기', width + ': ☰ 메뉴 맨 아래 한 줄');
        await Promise.all([page.waitForEvent('load'), page.locator('#header-overflow .lt-try-off').click()]);
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.try')), null, width + ': 누르면 모두 꺼진다');
        await openMenu();
        assert.equal(await page.locator('#header-overflow .lt-try-off').count(), 0, width + ': 다시 불러온 뒤 줄 0개');
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});
