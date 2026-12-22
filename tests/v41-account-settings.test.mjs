import { openHeaderSettings } from './helpers/shell-states.mjs';
import { clickToolbarTreeChoice } from './helpers/tree-picker-pr3.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

/* 계정·설정 창 시험 — 이슈 952(2026-11-19): index.html·shell.mjs·shell.css·dialogs.mjs의
   소스 글자 계약(111 단정)을 지우고, 같은 약속을 실제 화면에서 확인하는 실행 시험으로 바꿨다.
   창 열림·기본 탭·고급 스위치 대비는 tests/v41-header-ia.test.mjs가 이미 잰다. 여기서는
   탭 전환·키보드 이동·더러운 창의 닫기 확인·정책 링크·로그아웃 단추를 잰다.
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

async function boot952(browser, { width = 1440, height, theme = 'night' } = {}) {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: height ?? (width === 390 ? 844 : 900) }, reducedMotion: 'reduce' });
  await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  return { server, ctx, page, base };
}

async function openSettings952(page) {
  await openHeaderSettings(page, { menuTimeout: 5000 });
  await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
}

test('설정 저장 안내: 로그인하면 계정에, 로그아웃하면 기기에 저장된다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page, base } = await boot952(browser);
  try {
    await ctx.route('**/api/workspace*', async route => {
      const request = route.request();
      if (request.method() !== 'PUT') return route.fallback();
      // 실제 서버의 PUT 응답 모양(server/workspace-service.js)과 같게: 요청의 expectedRevision 다음 번호와 저장 시각만 준다(#2049).
      const { expectedRevision } = request.postDataJSON();
      await route.fulfill({ json: { revision: expectedRevision + 1, savedAt: '2026-11-16T09:00:00.000Z' } });
    });
    await openSettings952(page);
    const note = await page.locator('#settings-screen-note:visible').textContent();
    assert.match(note, /테마, 첫 화면 카드, 보드·지도 판은 로그인하면 계정에, 로그아웃 상태에서는 이 기기에 저장됩니다/);
    assert.match(note, /움직임 설정은 현재 탭에서 새로고침 전까지 적용됩니다/);

    await Promise.all([
      page.waitForResponse(response => {
        const request = response.request();
        if (request.method() !== 'PUT' || new URL(response.url()).pathname !== '/api/workspace' || !response.ok()) return false;
        const { theme, homeCards, boardTheme } = request.postDataJSON().state.prefs;
        return theme === 'garden' && homeCards === 'mine' && boardTheme === 'paper';
      }, { timeout: 12000 }),
      (async () => {
        await page.click('[data-set-theme="garden"]');
        await page.click('[data-home-cards="mine"]');
        await page.click('#account-settings-screen-more > summary');
        await page.click('[data-board-theme="paper"]');
      })()
    ]);
    await page.click('#settings-motion');
    assert.equal(await page.getAttribute('#settings-motion', 'aria-checked'), 'false');
    await page.reload();
    await openSettings952(page);
    assert.equal(await page.getAttribute('#settings-motion', 'aria-checked'), 'true');

    const guest = await browser.newPage({ locale: 'ko-KR' });
    let guestWrites = 0;
    await guest.route('**/api/**', route => {
      if (route.request().method() === 'PUT') guestWrites += 1;
      return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } });
    });
    await guest.goto(base + '/v41/');
    await guest.waitForFunction(() => document.body.dataset.member === 'out');
    await guest.click('#theme-toggle');
    assert.equal(await guest.evaluate(() => localStorage.getItem('lt41.theme')), 'garden');
    await guest.reload();
    assert.equal(await guest.locator('html').getAttribute('data-lt-theme'), 'garden');
    assert.equal(guestWrites, 0);
  } finally { await browser.close(); server.close(); }
});

test('설정 창 실행: 탭 넷으로 열리고, 눌러 옮기고, 방향키로도 옮겨진다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    await openSettings952(page);
    const first = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('#account-settings [role=tab]')];
      const panels = [...document.querySelectorAll('#account-settings [role=tabpanel]')];
      return {
        labels: tabs.map((t) => t.textContent.trim()),
        selected: tabs.map((t) => t.getAttribute('aria-selected')),
        visiblePanels: panels.filter((p) => p.getClientRects().length).map((p) => p.id)
      };
    });
    assert.deepEqual(first.labels, ['화면', '프로필', '기록 보기', '계정·개인정보'], '탭은 넷');
    assert.deepEqual(first.selected, ['true', 'false', 'false', 'false'], '처음에는 화면 탭');
    assert.deepEqual(first.visiblePanels, ['account-settings-screen'], '처음에는 화면 칸만 보인다');

    await page.click('#settings-tab-profile');
    const afterClick = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('#account-settings [role=tab]')];
      return {
        selected: tabs.map((t) => t.getAttribute('aria-selected')),
        visiblePanels: [...document.querySelectorAll('#account-settings [role=tabpanel]')].filter((p) => p.getClientRects().length).map((p) => p.id)
      };
    });
    assert.deepEqual(afterClick.selected, ['false', 'true', 'false', 'false'], '프로필 탭을 누르면 표시가 옮겨진다');
    assert.deepEqual(afterClick.visiblePanels, ['account-settings-profile'], '프로필 칸만 보인다');

    await page.focus('#settings-tab-profile');
    await page.keyboard.press('ArrowRight');
    const afterKey = await page.evaluate(() => {
      const tabs = [...document.querySelectorAll('#account-settings [role=tab]')];
      return { selected: tabs.map((t) => t.getAttribute('aria-selected')), focus: document.activeElement?.id };
    });
    assert.deepEqual(afterKey.selected, ['false', 'false', 'true', 'false'], '→ 키로 기록 보기 탭으로 옮겨진다');
    assert.equal(afterKey.focus, 'settings-tab-records', '키보드 초점도 같이 옮겨진다');
  } finally { await browser.close(); server.close(); }
});

test('설정 창 실행: 고친 내용이 있으면 Esc로 닫을 때 한 번 묻는다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    await openSettings952(page);
    await page.click('#settings-tab-profile');
    await page.fill('#profile-name', '새로운 이름');
    // #978: 닫기 확인은 앱 안 틀(#lt-close-confirm)이다 — 브라우저 기본 confirm은 불리지 않는다.
    const nativeDialogs = [];
    page.on('dialog', (d) => { nativeDialogs.push(d.message()); void d.dismiss().catch(() => {}); });
    // 첫 Esc: 확인 창을 내고(아니요) 창은 그대로다.
    await page.keyboard.press('Escape');
    await page.waitForSelector('#lt-close-confirm[open]', { timeout: 8000 });
    await page.click('#lt-close-confirm-no');
    await page.waitForFunction(() => !document.querySelector('#lt-close-confirm')?.open, null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => document.getElementById('account-settings')?.open), true, '취소하면 창은 열려 있다');
    // 다시 Esc: 예로 닫히고 초점은 연 단추(계정 동그라미)로 돌아간다.
    await page.keyboard.press('Escape');
    await page.waitForSelector('#lt-close-confirm[open]', { timeout: 8000 });
    await page.click('#lt-close-confirm-yes');
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 5000 });
    await page.waitForFunction(() => document.activeElement?.id === 'account-avatar', null, { timeout: 5000 });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'account-avatar', '닫으면 초점이 연 단추로 돌아간다');
    assert.deepEqual(nativeDialogs, [], '브라우저 기본 confirm은 불리지 않는다');
  } finally { await browser.close(); server.close(); }
});

test('회차 A3: 표시 이름은 프로필 탭 저장 요청과 서버 다시 읽기에 그대로 남는다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const { server, ctx, page } = await boot952(browser);
  try {
    let revision = 1;
    let stored = { version: 1, trees: [tree952(1)], prefs: { displayName: '' } };
    const puts = [];
    await ctx.unroute('**/api/workspace*');
    await ctx.route('**/api/workspace*', async route => {
      const request = route.request();
      if (request.method() === 'PUT') {
        const body = request.postDataJSON();
        puts.push(body);
        stored = body.state;
        revision = body.expectedRevision + 1;
        return route.fulfill({ status: 200, json: { revision, savedAt: '2026-12-14T00:00:00.000Z' } });
      }
      return route.fulfill({ status: 200, json: { revision, state: stored, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-12-14T00:00:00.000Z' } });
    });
    await openSettings952(page);
    await page.click('#settings-tab-profile');
    await page.fill('#profile-name', '점검지은');
    const firstPut = page.waitForResponse(response => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/workspace');
    await page.click('#profile-form button[type="submit"]');
    assert.equal((await firstPut).status(), 200);
    assert.equal(puts[0].state.prefs.displayName, '점검지은', '저장 요청에 표시 이름이 실린다');
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await openSettings952(page);
    await page.click('#settings-tab-profile');
    assert.equal(await page.inputValue('#profile-name'), '점검지은', '서버가 다시 준 이름을 입력 칸에 채운다');

    await page.fill('#profile-name', '');
    const secondPut = page.waitForResponse(response => response.request().method() === 'PUT' && new URL(response.url()).pathname === '/api/workspace');
    await page.click('#profile-form button[type="submit"]');
    assert.equal((await secondPut).status(), 200);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await openSettings952(page);
    await page.click('#settings-tab-profile');
    assert.equal(await page.inputValue('#profile-name'), '', '원래 빈 이름도 같은 길로 돌아온다');
    assert.equal(puts.length, 2, '이름 변경과 원복 각각 한 번씩 저장한다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); server.close(); }
});

test('#1541 계정 탈퇴는 앱 확인 창의 Esc 취소·Enter 확인을 따른다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch({headless: true});
  const { server, ctx, page } = await boot952(browser);
  try {
    let deletes = 0;
    await page.route('**/api/account/delete', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      deletes += 1;
      await route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, commonAccountDeleted: false})});
    });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    await page.click('#account-settings-more > summary');
    await page.click('#account-settings-delete > summary');
    await page.fill('#account-confirm', '탈퇴합니다');
    await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled);
    const nativeDialogs = [];
    page.on('dialog', dialog => { nativeDialogs.push(dialog.message()); void dialog.dismiss().catch(() => {}); });
    await page.evaluate(() => { document.getElementById('account-form').requestSubmit(); });
    await page.waitForSelector('#lt-confirm[open]');
    assert.equal(await page.evaluate(() => document.getElementById('account-settings').open), true, '확인 창이 떠도 설정 창은 열려 있다');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'lt-confirm-cancel');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('lt-confirm')?.open);
    assert.equal(deletes, 0);
    assert.equal(await page.evaluate(() => document.getElementById('account-settings').open), true);
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    await page.waitForSelector('#lt-confirm[open]');
    // #1922 48: 위험한 확인(탈퇴)은 처음 초점이 취소라, Enter는 탈퇴를 보내지 않고 취소한다.
    assert.equal(await page.evaluate(() => document.activeElement.id), 'lt-confirm-cancel');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('lt-confirm')?.open);
    assert.equal(deletes, 0, 'Enter(초점: 취소)은 탈퇴를 보내지 않는다');
    assert.equal(await page.evaluate(() => document.getElementById('account-settings').open), true);
    // 초점을 확인 단추로 옮긴 뒤 Enter는 확인한다.
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    await page.waitForSelector('#lt-confirm[open]');
    await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('account-settings').open);
    assert.equal(deletes, 1);
    assert.deepEqual(nativeDialogs, []);
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #2033: 1440 에서 '확인을 위해 확인 문구를 입력하세요' 글 끝에 입력칸이 간격 없이 붙어 있었다(390 은 아랫줄이지만 간격 0).
// 입력칸은 글 아랫줄, 글과 같은 왼쪽 선에서 시작하고, 글과의 간격은 설정 줄이 위아래로 쌓일 때의 row-gap 과 같다 — 실제 그려진 자리로 잰다.
test('#2033 계정 탈퇴 확인 문구 입력칸은 안내 글 아랫줄에 설정 줄과 같은 간격으로 놓인다(1440·390)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const { server, ctx, page, base } = await boot952(browser, { width });
      try {
        await openSettings952(page);
        await page.click('#settings-tab-account');
        await page.click('#account-settings-more > summary');
        await page.click('#account-settings-delete > summary');
        assert.match(await page.locator('#account-settings-delete').innerText(), /탈퇴 시각과 계정 해시 한 줄만 90일 보관합니다/);
        await page.locator('#account-confirm').scrollIntoViewIfNeeded();
        const m = await page.evaluate(() => {
          const input = document.getElementById('account-confirm'), label = input.closest('label');
          const range = document.createRange(); range.setStart(label, 0); range.setEndBefore(input);
          const rects = [...range.getClientRects()].filter(r => r.width > 0);
          const ir = input.getBoundingClientRect();
          // 설정 줄(화면 탭의 선택 줄)의 row-gap — 다른 탭에 있어 보이지 않아도 계산된 값은 같다.
          const row = document.querySelector('#account-settings .settings-page .settings-row:not(.settings-tree-visibility-list .settings-row):not(.settings-viewer-hide-list .settings-row)');
          return { textLeft: Math.min(...rects.map(r => r.left)), textRight: Math.max(...rects.map(r => r.right)), textBottom: Math.max(...rects.map(r => r.bottom)), inputLeft: ir.left, inputTop: ir.top, rowGap: parseFloat(getComputedStyle(row).rowGap) };
        });
        const gap = m.inputTop - m.textBottom;
        assert.ok(gap > 0, width + ': 입력칸이 글 아랫줄에 있다(글 아래 끝 ' + m.textBottom.toFixed(1) + ' · 입력칸 위 ' + m.inputTop.toFixed(1) + ')');
        assert.ok(Math.abs(gap - m.rowGap) <= 1, width + ': 글과 입력칸 사이 ' + gap.toFixed(1) + 'px = 설정 줄 row-gap ' + m.rowGap + 'px');
        assert.ok(Math.abs(m.inputLeft - m.textLeft) <= 1, width + ': 입력칸이 글과 같은 왼쪽 선에서 시작한다(' + m.inputLeft.toFixed(1) + ' · ' + m.textLeft.toFixed(1) + ')');
      } finally { await closeAll(() => ctx.close(), () => closeServer(server)); }
    }
  } finally { await closeAll(() => browser.close()); }
});

test('설정 창 실행: 개인정보 묶음의 정책 링크는 새 창이고 로그아웃 단추가 있다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    // 로그아웃 단추는 계정 팝오버 안에 있다(설정 창을 열면 팝오버는 닫힌다).
    await page.click('#account-avatar');
    await page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 5000 });
    const logoutVisible = await page.evaluate(() => !!document.getElementById('account-logout')?.getClientRects().length);
    await page.click('#account-open-settings');
    await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
    await page.click('#settings-tab-account');
    const got = await page.evaluate(() => {
      const links = [...document.querySelectorAll('#account-settings-account a.policy-link')];
      return { links: links.map((a) => ({ href: a.href, target: a.target, rel: a.rel })) };
    });
    assert.deepEqual(
      got.links.map((l) => l.href),
      ['https://auth.padiem.net/privacy?theme=night#lovetree', 'https://auth.padiem.net/terms?theme=night'],
      '개인정보 처리 방침·이용약관 두 링크다'
    );
    assert.ok(got.links.every((l) => l.target === '_blank' && l.rel.includes('noopener')), '정책 링크는 새 창(noopener)이다');
    assert.equal(logoutVisible, true, '로그아웃 단추가 계정 팝오버에 보인다');
  } finally { await browser.close(); server.close(); }
});

import './helpers/account-visit-1581.mjs';


/* #1636: 선택 줄 정렬은 실제 1440·390, 밤·정원 DOM으로 잰다.
   CSS 색·단추 동작·탭 접근성은 그대로 유지한다. */
test('#1636 설정 선택 줄·스위치·메뉴·중복 제목 (1440·390 × 밤·정원)', {
  skip: skip952 || false, timeout: 240000
}, async t => {
  const browser = await chromium952.launch({headless: true});
  try {
    for (const width of [1440,390]) for (const theme of ['night','garden']) {
      await t.test(width+' '+theme, async () => {
        const {server,ctx,page} = await boot952(browser,{width,theme});
        try {
          await openSettings952(page);
          await page.evaluate(()=>document.fonts?.ready);
          const allLeft=[],allWidths=[];
          let threeOptionRows=0;
          for(const [tab,fold] of [
            ['screen','account-settings-screen-more'],
            ['profile',null],
            ['records','account-settings-records-more'],
            ['account',null]
          ]){
            await page.locator('#settings-tab-'+tab).click();
            if(fold)await page.locator('#'+fold+'>summary').click();
            const data = await page.evaluate((tab)=>{
              const panel=document.getElementById('account-settings-'+tab);
              const selected=document.getElementById('settings-tab-'+tab);
              const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}};
              const rows=[...panel.querySelectorAll('.settings-row')]
                .filter(e=>e.getClientRects().length>0 && !e.closest('.settings-tree-visibility-list'))
                .map(row=>{
                  const choice=row.querySelector(':scope > .settings-choice');
                  const label=row.querySelector(':scope > .settings-label');
                  const buttons=choice?[...choice.querySelectorAll(':scope > button')]:[];
                  if(!label||!buttons.length)return null;
                  return {label:label.textContent.trim(),labelRect:rect(label),choiceRect:rect(choice),
                    buttons:buttons.map(b=>{
                      const st=getComputedStyle(b);
                      const text=document.createRange();text.selectNodeContents(b);
                      return {text:b.textContent.trim(),role:b.getAttribute('role'),colorSwatch:b.hasAttribute('data-accent-color'),box:rect(b),
                        checked:b.getAttribute('aria-checked'),pressed:b.getAttribute('aria-pressed'),fontWeight:Number(st.fontWeight),
                        actualTextWidth:text.getBoundingClientRect().width,
                        horizontalPadding:parseFloat(st.paddingLeft)+parseFloat(st.paddingRight),
                        scrollWidth:b.scrollWidth,clientWidth:b.clientWidth,whiteSpace:st.whiteSpace,
                        textAlign:st.textAlign,font:st.font};
                    })};
                }).filter(Boolean);
              const style=getComputedStyle(selected),pageLabel=panel.getAttribute('aria-labelledby');
              return {
                rows,headingCount:panel.querySelectorAll(':scope > h3').length,pageLabel,
                selected: {height:rect(selected).height,borderLeft:style.borderLeftWidth,
                  color:style.color,borderLeftColor:style.borderLeftColor,
                  background:style.backgroundColor,boxShadow:style.boxShadow}
              };
            },tab);
            assert.equal(data.headingCount,0,tab+' 오른쪽 상단 중복 제목 없음');
            assert.equal(data.pageLabel,'settings-tab-'+tab,tab+' 본문은 왼쪽 탭이 이름을 제공');
            assert.ok(data.selected.height>=44,tab+' 왼쪽 메뉴 누름 높이 44px');
            assert.ok(parseFloat(data.selected.borderLeft)>=2,tab+' 선택된 메뉴의 왼쪽 금색 줄');
            assert.equal(data.selected.color,data.selected.borderLeftColor,tab+' 메뉴 글자와 금색 줄 색 일치');
            assert.equal(data.selected.boxShadow,'none',tab+' 큰 금색 테두리 제거');
            assert.match(data.selected.background,/rgba?\(.*0\)|transparent/,tab+' 선택 탭 바탕 채움 제거');
            for(const row of data.rows){
              allLeft.push({label:tab+':'+row.label,x:row.buttons[0].box.x});
              if(width===390){
                assert.ok(row.buttons[0].box.y>=row.labelRect.bottom-1,tab+' '+row.label+' 390 이름 아래 선택 단추');
                assert.ok(Math.abs(row.labelRect.x-row.buttons[0].box.x)<=1,tab+' '+row.label+' 390 같은 왼쪽 선');
              }
              if(width===1440 && row.buttons.length===3 && row.buttons.every(b=>b.role==='radio')){
                const tops=row.buttons.map(b=>b.box.y);
                assert.ok(Math.max(...tops)-Math.min(...tops)<=1,
                  tab+' '+row.label+' 선택지 3개가 1440에서 한 줄이어야 한다');
                threeOptionRows++;
              }
              const selectedWeights=[];
              const unselectedWeights=[];
              for(const button of row.buttons) {
                if(button.colorSwatch){
                  assert.ok(Math.abs(button.box.width-44)<=1,tab+' 색 견본은 기존 원형 44px 유지');
                  assert.ok(Math.abs(button.box.height-44)<=1,tab+' 색 견본 높이 44px 유지');
                }else {
                  allWidths.push({label:tab+':'+row.label+':'+button.text,width:button.box.width});
                  assert.ok(button.actualTextWidth+button.horizontalPadding<=button.box.width+0.5,
                    tab+' '+row.label+' '+button.text+' 실제 글자와 여백이 단추 안에 들어가야 한다');
                  if(button.role==='radio'){
                    if(button.checked==='true'||button.pressed==='true'){
                      selectedWeights.push(button.fontWeight);
                    }else {
                      unselectedWeights.push(button.fontWeight);
                      assert.ok(button.fontWeight<=500,tab+' '+row.label+' 고르지 않은 단추는 보통 글자');
                    }
                  }
                }
                assert.ok(button.box.height>=44,tab+' '+row.label+' 누름 높이 44px');
                assert.ok(button.scrollWidth<=button.clientWidth+1,
                  tab+' '+row.label+' '+button.text+' 잘린 글자 없음');
                assert.equal(button.whiteSpace,'nowrap',tab+' '+row.label+' 선택지 줄바꿈 없음');
                assert.ok(button.box.x>=0&&button.box.right<=width+1,
                  tab+' '+row.label+' 가로 넘침 없음');
              }
              if(selectedWeights.length&&unselectedWeights.length){
                // #2553-fix CTO 결정: 고른 단추와 안 고른 단추는 같은 굵기, 표시는 배경·테두리로만 한다.
                assert.equal(Math.min(...selectedWeights),Math.max(...unselectedWeights),
                  tab+' '+row.label+' 고른 단추와 안 고른 단추는 같은 굵기여야 한다');
              }
            }
          }
          if(width===1440)assert.ok(threeOptionRows>=4,'1440의 선택지 3개짜리 줄을 최소 네 줄 확인');
          assert.ok(allLeft.length>=12,'화면·프로필·기록 보기의 선택 행 측정');
          assert.ok(allWidths.length>=25,'선택 단추 실제 크기 측정');
          const leftDelta=Math.max(...allLeft.map(x=>x.x))-Math.min(...allLeft.map(x=>x.x));
          const widthDelta=Math.max(...allWidths.map(x=>x.width))-Math.min(...allWidths.map(x=>x.width));
          assert.ok(leftDelta<=1,'줄별 첫 단추 시작선 차이 <=1px: '+JSON.stringify({leftDelta,allLeft}));
          assert.ok(widthDelta<=1,'선택 단추 폭 차이 <=1px: '+JSON.stringify({widthDelta,allWidths}));
          assert.ok(Math.max(...allWidths.map(x=>x.width))<=120.5,'선택 단추 폭은 120px 안팎이어야 한다');
          await page.locator('#settings-tab-screen').click();
          const motion=page.locator('#settings-motion');
          assert.equal(await motion.getAttribute('role'),'switch');
          assert.equal(await motion.getAttribute('aria-checked'),'true');
          await motion.press('Space');
          assert.equal(await motion.getAttribute('aria-checked'),'false','Space로 움직임 끄기');
          assert.equal((await motion.textContent()).trim(),'끔');
          await motion.press('Enter');
          assert.equal(await motion.getAttribute('aria-checked'),'true','Enter로 움직임 켜기');
          assert.equal((await motion.textContent()).trim(),'켬');
          const visual=await motion.evaluate(el=>({
            before:getComputedStyle(el,'::before').width,
            after:getComputedStyle(el,'::after').width,
            focus:getComputedStyle(el).outlineStyle
          }));
          assert.notEqual(visual.before,'auto','스위치 레일 표시');
          assert.notEqual(visual.after,'auto','스위치 손잡이 표시');
          await page.locator('#settings-tab-profile').focus();
          await page.locator('#settings-tab-profile').press('ArrowRight');
          assert.equal(await page.locator('#settings-tab-records').getAttribute('aria-selected'),'true','메뉴 화살표 이동 유지');
          console.log('SETTINGS_1636',JSON.stringify({width,theme,leftDelta,widthDelta,threeOptionRows,rows:allLeft.length,buttons:allWidths.length,buttonWidth:allWidths[0]?.width}));
        }finally{
          await ctx.close();
          server.closeAllConnections?.();
          await new Promise(resolve=>server.close(resolve));
        }
      });
    }
  }finally{await browser.close();}
});

// ---- 이슈 1858: 설정 줄의 짧은 설명 — 넓은 화면은 같은 줄 오른쪽 칸(220~260px), 좁은 화면은 예전처럼 줄 아래 ----
test('#1858 설정: 짧은 설명은 넓은 화면(1920·2560)에서 같은 줄 오른쪽 칸에, 1440·390에서는 줄 아래에', {
  skip: skip952 || false, timeout: 240000
}, async t => {
  const browser = await chromium952.launch({headless: true});
  try {
    for (const [width, theme] of [[1440, 'night'], [1920, 'night'], [1920, 'garden'], [2560, 'night'], [390, 'night']]) {
      await t.test(width + ' ' + theme, async () => {
        const {server, ctx, page} = await boot952(browser, {width, theme});
        try {
          await openSettings952(page);
          await page.evaluate(() => document.fonts?.ready);
          const wide = width >= 1900;
          let noted = 0;
          for (const [tab, fold] of [['screen', 'account-settings-screen-more'], ['records', 'account-settings-records-more']]) {
            await page.locator('#settings-tab-' + tab).click();
            await page.locator('#' + fold + '>summary').click();
            await page.waitForTimeout(200);
            const data = await page.evaluate(tab => {
              const panel = document.getElementById('account-settings-' + tab);
              const rect = e => { const b = e.getBoundingClientRect(); return {x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom}; };
              const parse = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return {r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1}; };
              const over = (a, b) => ({r: a.r * a.a + b.r * (1 - a.a), g: a.g * a.a + b.g * (1 - a.a), b: a.b * a.a + b.b * (1 - a.a), a: 1});
              const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
              const contrast = el => {
                const stack = [];
                for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } }
                let bg = document.documentElement.dataset.ltTheme === 'garden' ? {r: 247, g: 241, b: 232, a: 1} : {r: 11, g: 11, b: 18, a: 1};
                for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg);
                const fg = over(parse(getComputedStyle(el).color), bg);
                const a = lum(fg), b = lum(bg);
                return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
              };
              const items = [...panel.querySelectorAll('.settings-item')].filter(e => { const r = e.querySelector(':scope > .settings-row'); return r.getClientRects().length && r.checkVisibility(); }).map(item => {
                const row = item.querySelector(':scope > .settings-row');
                const note = item.querySelector(':scope > .panel-note');
                const choice = row.querySelector(':scope > .settings-choice');
                const buttons = [...choice.querySelectorAll(':scope > button')];
                return {
                  label: row.querySelector('.settings-label').textContent.trim(), row: rect(row), note: rect(note), choice: rect(choice),
                  noteText: note.textContent.trim(), noteDescribes: note.id || '', contrast: contrast(note),
                  buttonX: buttons[0].getBoundingClientRect().x, radios: buttons.filter(b => b.getAttribute('role') === 'radio').length,
                  tops: buttons.map(b => Math.round(b.getBoundingClientRect().top)), borderTop: getComputedStyle(item).borderTopWidth + '/' + getComputedStyle(row).borderTopWidth
                };
              });
              const plainX = [...panel.querySelectorAll('.settings-row')]
                .filter(e => e.getClientRects().length && e.checkVisibility() && !e.closest('.settings-item') && !e.closest('.settings-tree-visibility-list') && !e.closest('.settings-viewer-hide-list'))
                .map(e => e.querySelector(':scope > .settings-choice > button')).filter(Boolean).map(b => b.getBoundingClientRect().x);
              const dialog = document.getElementById('account-settings');
              return {items, plainX, overflowX: dialog.scrollWidth - dialog.clientWidth, pageR: panel.getBoundingClientRect().right};
            }, tab);
            assert.ok(data.items.length >= 2, tab + ': 설명이 있는 설정 줄을 찾는다(' + data.items.length + ')');
            assert.ok(data.overflowX <= 1, tab + ' 가로 넘침 없음: ' + data.overflowX);
            assert.ok(data.plainX.length >= 1, tab + ' 설명 없는 줄 기준선');
            for (const it of data.items) {
              const where = width + ' ' + theme + ' ' + tab + ' ' + it.label;
              noted++;
              assert.ok(it.note.w > 0 && it.noteText.length > 0, where + ' 설명이 보인다');
              assert.ok(it.contrast >= 4.5, where + ' 설명 글자 대비 4.5:1 이상: ' + it.contrast.toFixed(2));
              if (wide) {
                assert.ok(it.note.x >= it.choice.r - 1, where + ' 설명은 선택 칸 오른쪽에 온다');
                assert.ok(it.note.w >= 219 && it.note.w <= 260.5, where + ' 설명 칸 폭 220~260px: ' + it.note.w.toFixed(1));
                assert.ok(Math.abs((it.note.y + it.note.h / 2) - (it.row.y + it.row.h / 2)) <= 2, where + ' 설명이 그 설정과 같은 줄 높이에 있다');
                assert.ok(data.plainX.every(x => Math.abs(x - it.buttonX) <= 1), where + ' 선택 단추 시작선이 설명 없는 줄과 같다');
                if (it.radios === 3) assert.ok(Math.max(...it.tops) - Math.min(...it.tops) <= 1, where + ' 선택지 3개가 한 줄이다');
                assert.ok(it.note.r <= data.pageR + 1, where + ' 설명이 본문 오른쪽 끝 안에 있다');
              } else {
                assert.ok(it.note.y >= it.row.b - 1, where + ' 설명은 줄 아래에 온다');
                assert.ok(Math.abs(it.note.x - it.row.x) <= 1, where + ' 설명은 줄과 같은 왼쪽 선');
                assert.ok(it.note.w >= it.row.w - 1, where + ' 설명은 줄 폭 전체를 쓴다');
              }
            }
          }
          assert.equal(noted, 7, '짧은 설명이 있는 줄 일곱 개(움직임·카드 고르기·관계 지도·고급 기능·먼저 보일 탭·처음 열 보기·내 나라)');
        } finally {
          await ctx.close();
          server.closeAllConnections?.();
          await new Promise(resolve => server.close(resolve));
        }
      });
    }
  } finally { await browser.close(); }
});

test('공개 아이디 칸: 지금 값·변경·409 대체·429 다음 시각과 #settings/handle 바로 열기', { skip: skip952 || undefined }, async () => {
 const browser = await chromium952.launch();
 const { server, ctx, page, base } = await boot952(browser, { width: 390 });
 let mode = 'ok', currentHandle = 'wind_garden';
 try {
  await ctx.route('**/api/account/handle', async route => {
   const request = route.request();
   if (request.method() === 'GET') return route.fulfill({ json: { handle: currentHandle, source: 'random', changedAt: null } });
   const value = request.postDataJSON()?.handle || '';
   if (mode === 'taken') return route.fulfill({ status: 409, json: { error: { code: 'handle_taken', message: '이미 누군가 쓰는 공개 아이디예요.', suggestions: ['dup_a_101', 'dup_a_202', 'dup_a_303'] } } });
   if (mode === 'cooldown') return route.fulfill({ status: 429, json: { error: { code: 'handle_change_too_soon', message: '공개 아이디는 30일에 한 번 바꿀 수 있어요.', nextChangeAt: '2026-12-30T09:00:00.000Z' } } });
   currentHandle = value;
   return route.fulfill({ json: { handle: value, source: 'chosen', changedAt: '2026-11-30T09:00:00.000Z' } });
  });
  await page.goto(`${base}/v41/?account=1#settings/handle`, { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 15000 });
  await page.waitForFunction(() => document.getElementById('settings-handle-current')?.textContent?.includes('@'), null, { timeout: 10000 });
  assert.equal(await page.locator('#settings-handle-current').textContent(), '@wind_garden');
  assert.equal(await page.locator('#settings-tab-profile').getAttribute('aria-selected'), 'true');
  const rule = await page.locator('#settings-handle-rule').textContent();
  assert.match(rule, /3~20자/);
  assert.match(rule, /30일/);
  assert.doesNotMatch(await page.locator('#account-settings').innerText(), /\S+@\S+\.\S+/, '아이디 칸에 이메일 꼴이 없다');
  const save = page.locator('#handle-form button[type="submit"]');
  assert.ok((await save.boundingBox()).height >= 44);

  await page.fill('#settings-handle-input', 'new_garden_1');
  await save.click();
  await page.waitForFunction(() => document.getElementById('settings-handle-current')?.textContent === '@new_garden_1', null, { timeout: 10000 });

  mode = 'taken';
  await page.fill('#settings-handle-input', 'dup_name_1');
  await save.click();
  await page.waitForSelector('#settings-handle-suggestions:not([hidden]) button', { timeout: 10000 });
  assert.equal(await page.locator('#settings-handle-suggestions button').count(), 3);
  assert.match(await page.locator('#settings-handle-error').textContent(), /이미 누군가/);
  await page.locator('#settings-handle-suggestions button').first().click();
  assert.equal(await page.locator('#settings-handle-input').inputValue(), 'dup_a_101');

  mode = 'cooldown';
  await page.fill('#settings-handle-input', 'later_garden_1');
  await save.click();
  await page.waitForSelector('#settings-handle-next:not([hidden])', { timeout: 10000 });
  assert.match(await page.locator('#settings-handle-next').textContent(), /2026/);
  assert.equal(await page.locator('#settings-handle-suggestions').isVisible(), false);
 } finally {
  await ctx.close();
  await browser.close();
  await new Promise(ok => server.close(ok));
 }
});

// #1864: 설정의 '안 보기로 한 것' — 무엇을 언제 뺐는지 보이고, 하나씩·모두 다시 보게 한다.
test('#1864 설정: 안 보기로 한 것 목록과 하나씩 다시 보기', { skip: skip952 || undefined, timeout: 240000 }, async () => {
  const capture = process.env.LT_1864_SETTINGS_CAPTURE;
  if (capture) mkdirSync(capture, { recursive: true });
  const browser = await chromium952.launch({ headless: true, args: ['--lt-viewer-hide-settings-1881'] });
  try {
    for (const width of [390, 1440]) for (const theme of ['night', 'garden']) {
      const { server, ctx, page } = await boot952(browser, { width, theme });
      try {
        // #1918 40번: 회원의 그만 보기 목록은 서버가 원본이다 — 시험 서버가 목록을 들고 지우기를 기록한다.
        const serverItems = new Map([
          ['tree/share-old', { kind: 'tree', id: 'share-old', title: '', at: 0 }],
          ['moment/moment-new', { kind: 'moment', id: 'moment-new', title: 'Super Shy 무대', at: Date.parse('2026-11-28T10:00:00+09:00') }],
          ['owner/wind_garden', { kind: 'owner', id: 'wind_garden', title: 'wind_garden', at: Date.parse('2026-11-30T21:10:00+09:00') }]
        ]);
        const serverWrites = [];
        await ctx.route('**/api/community/me/viewer-hides**', async (route) => {
          const request = route.request(), parts = new URL(request.url()).pathname.split('/').filter(Boolean);
          if (request.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [...serverItems.values()] }) });
          if (request.method() === 'DELETE' && parts.length === 4) { serverWrites.push('all'); serverItems.clear(); }
          else if (request.method() === 'DELETE') { const key = parts[4] + '/' + decodeURIComponent(parts[5] || ''); serverWrites.push(key); serverItems.delete(key); }
          return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
        });
        await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 20000 });
        await openSettings952(page);
        await page.click('#settings-tab-records');
        await page.waitForSelector('#settings-viewer-hide-list .settings-row', { timeout: 10000 });
        const rows = await page.locator('#settings-viewer-hide-list .settings-row').allTextContents();
        assert.equal(rows.length, 3, width + ': 세 줄');
        assert.match(rows[0], /이 사람 · wind_garden \(@wind_garden\)/);
        assert.match(rows[0], /11월 30일에 뺐어요/);
        assert.match(rows[1], /순간 · Super Shy 무대/);
        assert.match(rows[2], /트리 · \(제목 없음\)/, '제목을 저장하지 않던 옛 줄도 안전하게 보인다');
        const geo = await page.evaluate(() => [...document.querySelectorAll('#settings-viewer-hide-list .settings-row')].map((row) => {
          const label = row.querySelector('.settings-label').getBoundingClientRect();
          const button = row.querySelector('button').getBoundingClientRect();
          return {
            buttonHeight: Math.round(button.height),
            overlap: Math.max(0, Math.min(label.right, button.right) - Math.max(label.left, button.left)) * Math.max(0, Math.min(label.bottom, button.bottom) - Math.max(label.top, button.top)),
            inside: row.getBoundingClientRect().left >= 0 && row.getBoundingClientRect().right <= innerWidth
          };
        }));
        for (const row of geo) {
          assert.ok(row.buttonHeight >= 44, width + ': 다시 보기 44px 이상');
          assert.equal(row.overlap, 0, width + ': 이름과 단추가 겹치지 않는다');
          assert.equal(row.inside, true, width + ': 줄이 화면 안에 있다');
        }
        const clear = page.locator('#settings-viewer-hide-clear');
        const buttons = await clear.evaluate(button => {
          const shape = node => {
            const style = getComputedStyle(node);
            const { width, height } = node.getBoundingClientRect();
            return { width, height, style: { border: style.borderTop, radius: style.borderRadius,
              background: style.backgroundColor, color: style.color, fontSize: style.fontSize } };
          };
          return { bulk: shape(button), one: shape(document.querySelector('#settings-viewer-hide-list button')) };
        });
        assert.ok(buttons.bulk.width >= 44 && buttons.bulk.height >= 44, '모두 다시 보기 누름 영역 44px 이상');
        const { width: bulkWidth, height: bulkHeight, style: bulkStyle } = buttons.bulk;
        assert.deepEqual(bulkStyle, buttons.one.style, '하나씩 다시 보기와 같은 단추 모양');
        assert.match(bulkStyle.border, /^1px solid /, '테두리가 보인다');
        assert.notEqual(bulkStyle.background, 'rgba(0, 0, 0, 0)', '바탕이 보인다');
        await clear.scrollIntoViewIfNeeded();
        if (capture) await page.screenshot({ path: join(capture, width + 'x' + (width === 390 ? 844 : 900) + '-' + theme + '-settings.png'), animations: 'disabled' });
        console.log('#1864 설정 단추', width, theme, bulkWidth, bulkHeight, JSON.stringify(bulkStyle));
        // 하나씩 다시 보기 — 옛 트리 줄만 뺀다.
        await page.locator('#settings-viewer-hide-list .settings-row').nth(2).locator('button').click();
        await page.waitForFunction(() => document.querySelectorAll('#settings-viewer-hide-list .settings-row').length === 2, null, { timeout: 5000 });
        assert.deepEqual(serverWrites, ['tree/share-old'], '그 한 줄만 서버 목록에서 지운다');
        // 모두 다시 보기
        await page.click('#settings-viewer-hide-clear');
        await page.waitForFunction(() => document.querySelectorAll('#settings-viewer-hide-list .settings-row').length === 0, null, { timeout: 5000 });
        assert.match(await page.locator('#settings-viewer-hide-list').textContent(), /아직 안 보기로 한 것이 없어요/);
        assert.deepEqual(serverWrites, ['tree/share-old', 'all'], '모두 다시 보기는 서버 목록을 비운다');
      } finally {
        await ctx.close();
        await new Promise(ok => server.close(ok));
      }
    }
  } finally {
    await browser.close();
  }
});

// #1977: 연결 해제가 실패해 탈퇴가 끝나지 않은 채 설정 창을 닫았다 다시 열면, 이어서 끝낼 단추와 안내가 보여야 한다.
// 서버 응답은 가짜다. 응답 모양은 tests/account-deletion.test.mjs 의 #1977 시험이 서버 쪽에서 고정한다.
test('#1977 탈퇴가 연결 해제에서 멈춘 뒤 설정을 다시 열면 "탈퇴 이어서 하기"로 끝낼 수 있다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const { server, ctx, page } = await boot952(browser);
  try {
    let stage = 'before';
    let deletes = 0;
    const accountBody = pending => JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: pending, ...(pending ? { pendingUnlink: true } : {}) });
    await page.route('**/api/account', async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      await route.fulfill({ status: 200, contentType: 'application/json', body: accountBody(stage === 'after') });
    });
    await page.route('**/api/account/delete', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      deletes += 1;
      if (deletes === 1) {
        stage = 'after';
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'shared_account_unavailable', message: '공통 계정 연결을 처리할 수 없습니다. 데이터 삭제는 다시 시도할 수 있습니다.' } }) });
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, deleted: true, commonAccountDeleted: true }) });
    });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    await page.click('#account-settings-more > summary');
    await page.click('#account-settings-delete > summary');
    await page.fill('#account-confirm', '탈퇴합니다');
    await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled);
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    await page.waitForSelector('#lt-confirm[open]');
    await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.getElementById('account-delete')?.disabled === false && document.getElementById('account-delete-status')?.textContent.includes('처리할 수 없'), null, { timeout: 10000 });
    // 설정 창을 닫았다가 다시 연다.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 5000 });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
    await page.waitForFunction(() => document.getElementById('account-delete-status')?.textContent.includes('탈퇴가 끝나지 않았어요'), null, { timeout: 8000 });
    assert.equal((await page.textContent('#account-delete')).trim(), '탈퇴 이어서 하기', '단추 이름이 이어서 하기로 바뀐다');
    assert.equal(await page.evaluate(() => document.getElementById('account-confirm-hint').textContent.includes('계정 정보를 확인하지')), false, '계정 정보를 못 읽었다는 안내가 없어야 한다');
    await page.fill('#account-confirm', '탈퇴합니다');
    await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled, null, { timeout: 5000 });
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    await page.waitForSelector('#lt-confirm[open]');
    await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 10000 });
    assert.equal(deletes, 2, '같은 단계부터 한 번 더 보낸다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #1982: 탈퇴가 연결 해제에서 멈춘 자리의 안내 두 줄(#account-confirm-hint 글 · #account-delete-status 글)이 390 폭에서 낱말 가운데서 줄이 바뀌지 않는다(#1977 흠).
// 글줄마다 글자 위치를 재어, 띄어쓰기가 아닌 자리에서 줄이 바뀌면 실패한다.
test('#1982 390 폭: 탈퇴 이어 하기 안내 글은 낱말 가운데서 줄이 바뀌지 않는다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const { server, ctx, page } = await boot952(browser, { width: 390 });
  try {
    await page.route('**/api/account', async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: false, pendingUnlink: true }) });
    });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
    await page.waitForFunction(() => document.getElementById('account-delete-status')?.textContent.includes('탈퇴가 끝나지 않았어요'), null, { timeout: 8000 });
    await page.waitForFunction(() => document.getElementById('account-confirm-hint')?.textContent.includes('탈퇴가 끝나지 않았어요'), null, { timeout: 8000 });
    for (const id of ['account-confirm-hint', 'account-delete-status']) {
      const result = await page.evaluate((elementId) => {
        const el = document.getElementById(elementId);
        const node = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
        const text = node.textContent;
        const topOf = i => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); const q = r.getClientRects(); return q.length ? Math.round(q[0].top) : null; };
        const lines = new Set();
        const breaks = [];
        let prev = null;
        for (let i = 0; i < text.length; i += 1) {
          if (/\s/.test(text[i])) continue;
          const top = topOf(i);
          if (top === null) continue;
          lines.add(top);
          if (prev !== null && top !== prev && !/\s/.test(text[i - 1])) breaks.push(text.slice(Math.max(0, i - 4), i) + '|' + text.slice(i, i + 4));
          prev = top;
        }
        return { lines: lines.size, breaks };
      }, id);
      assert.deepEqual(result.breaks, [], id + ' 가 낱말 가운데서 줄이 바뀌었다(' + result.lines + '줄): ' + result.breaks.join(' · '));
    }
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #1977 두 번째 항목: 마지막 연결을 끊은 뒤 공통 계정 최종 파기만 실패한 탈퇴. 같은 창에서 다시 누를 때와 설정을 닫았다 다시 열 때
// 모두 '마지막 정리 다시 하기'로 끝낼 수 있어야 한다. 390 폭에서 안내 글이 낱말 가운데서 줄이 바뀌지 않는지도 잰다(#1982 방식).
// 서버 응답은 가짜다. 응답 모양은 tests/account-deletion.test.mjs 의 #1977-2 시험이 서버 쪽에서 고정한다.
test('#1977-2 최종 파기만 남은 탈퇴는 같은 창에서도, 설정을 다시 열어도 "마지막 정리 다시 하기"로 끝낼 수 있다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const { server, ctx, page } = await boot952(browser, { width: 390 });
  try {
    let stage = 'before';
    const posts = [];
    const finalMessage = '탈퇴가 거의 끝났어요. 러브트리 기록과 연결은 지웠고, 공통 로그인 계정의 마지막 정리만 남았어요. 잠시 뒤 같은 단추를 눌러 마지막 정리를 다시 해 주세요.';
    await page.route('**/api/account', async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      const pending = stage !== 'before';
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: pending, ...(pending ? { pendingFinal: true } : {}) }) });
    });
    await page.route('**/api/account/delete', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts.push(route.request().postDataJSON().confirm);
      if (posts.length <= 2) {
        stage = 'final';
        return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'shared_account_final_pending', message: finalMessage } }) });
      }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, deleted: true, alreadyDeleted: true, commonAccountDeleted: true }) });
    });
    const submit = async () => {
      await page.fill('#account-confirm', '탈퇴합니다');
      await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled, null, { timeout: 5000 });
      await page.evaluate(() => document.getElementById('account-form').requestSubmit());
      await page.waitForSelector('#lt-confirm[open]');
      // #1922 48: 위험한 확인은 처음 초점이 취소다. 확인 단추로 초점을 옮긴 뒤 Enter 로 보낸다.
      await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
      await page.keyboard.press('Enter');
    };
    const openDelete = async () => {
      await openSettings952(page);
      await page.click('#settings-tab-account');
      await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
    };
    await openDelete();
    await page.waitForFunction(() => (document.getElementById('account-confirm-hint')?.textContent || '').includes('탈퇴합니다'), null, { timeout: 8000 });
    // ① 처음 누름: 연결까지 끊은 뒤 최종 파기에서 실패한다. 같은 창의 단추가 '마지막 정리 다시 하기'가 된다.
    await submit();
    await page.waitForFunction(() => document.getElementById('account-delete')?.disabled === false && document.getElementById('account-delete-status')?.textContent.includes('탈퇴가 거의 끝났어요'), null, { timeout: 10000 });
    assert.equal((await page.textContent('#account-delete')).trim(), '마지막 정리 다시 하기', '같은 창의 단추 이름');
    // ② 같은 창에서 다시 눌러도 또 실패하면 그대로 다시 누를 수 있다.
    await submit();
    for (let i = 0; posts.length < 2 && i < 100; i += 1) await page.waitForTimeout(100);
    assert.equal(posts.length, 2, '같은 창에서 한 번 더 보냈다');
    await page.waitForFunction(() => document.getElementById('account-delete')?.disabled === false && document.getElementById('account-delete-status')?.textContent.includes('탈퇴가 거의 끝났어요'), null, { timeout: 10000 });
    assert.equal((await page.textContent('#account-delete')).trim(), '마지막 정리 다시 하기');
    // ③ 설정 창을 닫았다가 다시 연다: 서버가 마지막 정리만 남았다고 알려 주면 같은 단추와 쉬운 안내가 보인다.
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 5000 });
    await openDelete();
    await page.waitForFunction(() => document.getElementById('account-delete-status')?.textContent === '탈퇴가 거의 끝났어요. 마지막 정리를 다시 해 주세요.', null, { timeout: 8000 });
    assert.equal((await page.textContent('#account-delete')).trim(), '마지막 정리 다시 하기', '다시 연 창의 단추 이름');
    const hint = await page.textContent('#account-confirm-hint');
    assert.match(hint, /러브트리 기록과 연결은 이미 지웠어요/);
    assert.match(hint, /마지막 정리를 다시 해요/);
    assert.equal(hint.includes('계정 정보를 확인하지'), false, '계정 정보를 못 읽었다는 안내가 없어야 한다');
    for (const id of ['account-confirm-hint', 'account-delete-status']) {
      const breaks = await page.evaluate((elementId) => {
        const el = document.getElementById(elementId);
        const node = [...el.childNodes].find(n => n.nodeType === 3 && n.textContent.trim());
        const text = node.textContent;
        const topOf = i => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); const q = r.getClientRects(); return q.length ? Math.round(q[0].top) : null; };
        const out = [];
        let prev = null;
        for (let i = 0; i < text.length; i += 1) {
          if (/\s/.test(text[i])) continue;
          const top = topOf(i);
          if (top === null) continue;
          if (prev !== null && top !== prev && !/\s/.test(text[i - 1])) out.push(text.slice(Math.max(0, i - 4), i) + '|' + text.slice(i, i + 4));
          prev = top;
        }
        return out;
      }, id);
      assert.deepEqual(breaks, [], id + ' 가 낱말 가운데서 줄이 바뀌었다: ' + breaks.join(' · '));
    }
    // ④ 다시 연 창에서 같은 확인으로 마치면 창이 닫히고, 공통 계정까지 폐기했다고 알린다.
    await submit();
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 10000 });
    assert.deepEqual(posts, ['탈퇴합니다', '탈퇴합니다', '탈퇴합니다'], '같은 확인 값으로 세 번 보냈다');
    await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('공통 로그인 계정과 인증 세션을 폐기했습니다'), null, { timeout: 5000 });
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #1977: 탈퇴가 연결 해제(#1986 상태)나 최종 파기(#2009 상태)에서 멈춘 뒤 세션이 끝나 다시 로그인하고 페이지를 새로 열면,
// 작업공간 읽기가 401(account_deleted)이라 회원 화면이 열리지 않는다. 그래도 알림의 단추로 계정 탈퇴만 열어 끝낼 수 있어야 한다.
// 서버 응답은 가짜다. 다시 로그인한 세션의 서버 답(작업공간 401·GET /api/account 의 남은 단계)은 tests/account-deletion.test.mjs 가 고정한다.
test('#1977 다시 로그인해 새로 열어도 알림의 단추로 "탈퇴 이어서 하기"/"마지막 정리 다시 하기"를 끝낼 수 있다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const [mode, button, statusText] of [
      ['unlink', '탈퇴 이어서 하기', '탈퇴가 끝나지 않았어요. 이어서 할까요?'],
      ['final', '마지막 정리 다시 하기', '탈퇴가 거의 끝났어요. 마지막 정리를 다시 해 주세요.']
    ]) {
      const server = await serve({});
      const base = `http://127.0.0.1:${server.address().port}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        let done = false;
        const posts = [];
        await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace*', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'account_deleted', message: '탈퇴한 계정이라 이 서비스에 접근할 수 없어요.' } }) }));
        await ctx.route('**/api/account', route => {
          if (route.request().method() !== 'GET') return route.fallback();
          if (done) return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'account_deleted' } }) });
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: true, ...(mode === 'unlink' ? { pendingUnlink: true } : { pendingFinal: true }) }) });
        });
        await ctx.route('**/api/account/delete', route => {
          if (route.request().method() !== 'POST') return route.fallback();
          posts.push(route.request().postDataJSON().confirm);
          done = true;
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, deleted: true, alreadyDeleted: true, commonAccountDeleted: true }) });
        });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        // 회원 화면은 열리지 않는다(작업공간 401). 대신 남은 단계를 알리는 알림과 단추가 뜬다.
        const action = page.locator('#toast .toast-action');
        await action.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal(await page.evaluate(() => document.body.dataset.member), 'out', mode + ': 회원 기록은 열리지 않는다');
        assert.match(await page.textContent('#toast'), new RegExp(statusText.split('.')[0]), mode + ': 알림 글');
        assert.equal((await action.textContent()).trim(), button, mode + ': 알림 단추 이름');
        await action.click();
        await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
        await page.waitForFunction(text => document.getElementById('account-delete-status')?.textContent === text, statusText, { timeout: 8000 });
        const seen = await page.evaluate(() => ({
          button: document.getElementById('account-delete').textContent.trim(),
          tabs: [...document.querySelectorAll('.settings-tabs [role="tab"]')].filter(t => !t.hidden && t.getBoundingClientRect().width > 0).map(t => t.id),
          hint: document.getElementById('account-confirm-hint').textContent
        }));
        assert.equal(seen.button, button, mode + ': 설정 창 단추 이름');
        assert.deepEqual(seen.tabs, ['settings-tab-account'], mode + ': 계정 탭만 보인다');
        assert.equal(seen.hint.includes('계정 정보를 확인하지'), false, mode + ': 계정 정보를 못 읽었다는 안내가 없다');
        // 같은 확인 규칙으로 마친다.
        await page.fill('#account-confirm', '탈퇴합니다');
        await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled, null, { timeout: 5000 });
        await page.evaluate(() => document.getElementById('account-form').requestSubmit());
        await page.waitForSelector('#lt-confirm[open]');
        await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 10000 });
        assert.deepEqual(posts, ['탈퇴합니다'], mode + ': 한 번 보냈다');
        await page.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('공통 로그인 계정과 인증 세션을 폐기했습니다'), null, { timeout: 5000 });
      } finally { await ctx.close().catch(() => {}); await new Promise(resolve => server.close(resolve)); }
    }
  } finally { await browser.close(); }
});

// #2033: 다 끝난 탈퇴 계정으로 다시 로그인하면 이어서 하기 단추 대신 안내 한 줄(단추 없음)만 뜬다. 그냥 로그아웃한 손님에게는 아무 안내도 없다.
test('#1977·#2033 탈퇴가 다 끝난 계정에는 안내 한 줄만, 그냥 로그아웃한 손님에게는 아무 안내도 띄우지 않는다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  try {
    for (const workspaceCode of ['account_deleted', 'unauthenticated']) {
      const server = await serve({});
      const base = `http://127.0.0.1:${server.address().port}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      try {
        let accountReads = 0;
        await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace*', route => route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: workspaceCode } }) }));
        // 다 끝난 탈퇴(다른 제품 연결만 남음)는 서버가 401 이다.
        await ctx.route('**/api/account', route => { accountReads += 1; return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'account_deleted' } }) }); });
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
        await page.waitForFunction(() => document.body.dataset.member === 'out', null, { timeout: 15000 });
        const doneText = '탈퇴한 계정이에요. 러브트리 기록은 지워졌어요.';
        if (workspaceCode === 'account_deleted') {
          await page.waitForFunction(text => (document.getElementById('toast')?.textContent || '').includes(text), doneText, { timeout: 8000 });
          const toast = await page.evaluate(() => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(), cs = getComputedStyle(t); return { shown: !t.hidden && r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.5, inView: r.top >= 0 && r.bottom <= innerHeight }; });
          assert.deepEqual(toast, { shown: true, inView: true }, workspaceCode + ': 다 끝난 탈퇴 안내 한 줄이 화면에 보인다');
        } else {
          await page.waitForTimeout(1500);
          assert.equal((await page.textContent('#toast') || '').includes(doneText), false, workspaceCode + ': 그냥 로그아웃한 손님에게는 탈퇴 안내가 없다');
          assert.equal((await page.textContent('#toast') || '').includes('탈퇴'), false, workspaceCode + ': 탈퇴 말이 들어간 안내가 없다');
        }
        assert.equal(await page.locator('#toast .toast-action').count(), 0, workspaceCode + ': 이어서 하기 단추가 없다');
        // api 는 401 에서 로그인 새로 고침 뒤 같은 요청을 한 번 더 보낸다(기존 동작). 물었는지만 잰다.
        assert.equal(accountReads > 0, workspaceCode === 'account_deleted', workspaceCode + ': 남은 단계는 탈퇴 기록(account_deleted)이 있을 때만 묻는다');
      } finally { await ctx.close().catch(() => {}); await new Promise(resolve => server.close(resolve)); }
    }
  } finally { await browser.close(); }
});

// #2001: 같은 기기에 지난 계정(A)의 저장본과 로그인 표식이 남은 채 서버가 다른 계정(B)으로 답하거나 로그인이 풀려 있으면,
// 서버가 작업공간을 답하기 전에 A 의 트리 제목·가수 이름이 첫 화면·서재·트리·보드·책에 먼저 그려졌다. 저장본은 "지금 세션이 그 계정이다"가
// 확인된 뒤에만 그린다 — 같은 계정이면 확인 직후, 확인 요청이 실패하면 지금처럼 그린다. 서버 응답은 가짜다(작업공간 응답을 붙잡아 전·후를 본다).
test('#2001 지난 계정 A 의 저장본은 다른 계정(B)·손님 화면에 서버 답 전·후 모두 보이지 않고, 같은 계정이면 확인 직후 보인다', { skip: skip952 || undefined, timeout: 290000 }, async () => {
  const secret = tag => {
    let tree = createTree({ subject: tag + '가수비밀', title: tag + '계정비밀트리', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
    tree = addMoment(tree, { title: tag + '계정비밀순간', note: tag + '계정비밀메모', emotion: '설렘', date: '2026-11-18', url: '' }, tree.moments[0].id, '2026-11-18T00:01:00Z');
    return { version: 1, trees: [tree], prefs: { displayName: '' } };
  };
  const workspaceBody = tag => JSON.stringify({ revision: 1, savedAt: '2026-11-18T00:02:00Z', state: secret(tag), subject: 'acct_' + tag.toLowerCase(), writeSubjectBound: true });
  const MARK = /A계정비밀|A가수비밀/g;
  // 모든 프레임(열린 그림자 뿌리 포함)의 글자와 셸이 든 트리 제목에서 A 의 내용을 센다.
  const countA = async page => {
    let n = 0;
    for (const frame of page.frames()) {
      try { n += await frame.evaluate(source => { const re = new RegExp(source, 'g'); const parts = [document.body?.innerText || '']; const walk = root => { for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { parts.push(el.shadowRoot.textContent || ''); walk(el.shadowRoot); } }; walk(document); return (parts.join('\n').match(re) || []).length; }, MARK.source); } catch { /* 이동 중인 프레임 */ }
    }
    n += await page.evaluate(source => ((window.LT41?.trees || []).map(t => t.title + ' ' + t.subject).join(' ').match(new RegExp(source, 'g')) || []).length, MARK.source).catch(() => 0);
    return n;
  };
  const browser = await chromium952.launch({ headless: true });
  const server = await serve({});
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let mode = 'A', subjectMode = 'answer', gate = null, release = () => {}, asked = 0;
    await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/auth/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
    await ctx.route('**/api/subject', route => {
      asked += 1;
      if (subjectMode === 'abort') return route.abort();
      if (mode === 'guest') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated' } }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subject: 'acct_' + mode.toLowerCase() }) });
    });
    let workspaceUrls = [];
    await ctx.route('**/api/workspace*', async route => {
      if (route.request().method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 2, savedAt: '2026-11-18T00:03:00Z' }) });
      workspaceUrls.push(route.request().url());
      if (gate) await gate;
      if (mode === 'guest') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unauthenticated' } }) });
      return route.fulfill({ status: 200, contentType: 'application/json', body: workspaceBody(mode) });
    });
    const page = await ctx.newPage();
    // A 로 써서 저장본과 로그인 표식을 남긴다(앱이 직접 남긴 것을 그대로 가져다 쓴다).
    await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
    await page.waitForFunction(() => (window.LT41?.trees || []).some(t => t.title.startsWith('A')), null, { timeout: 20000 });
    await page.waitForFunction(() => !!localStorage.getItem('lovetree.v41.workspace-cache:acct_a'), null, { timeout: 10000 });
    const snapshot = await page.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); o[k] = localStorage.getItem(k); } return o; });
    assert.equal(snapshot['lovetree.v41.login-subject'], 'acct_a', 'A 의 로그인 표식이 남았다');
    // A 가 마지막으로 보던 위치(트리 id)도 기기에 남아 있다 — 다른 계정이 확인되면 이 id 로 안쪽 화면을 열지 않는다.
    const aTreeId = await page.evaluate(() => window.LT41.trees[0].id);
    snapshot['lovetree.v41.account-positions.v1'] = JSON.stringify({ version: 1, entries: [{ subject: 'acct_a', treeId: aTreeId, momentId: '', view: 'tree' }] });
    const reopen = async (hash, who, subject = 'answer') => {
      await page.goto(base + '/v41/__none__', { waitUntil: 'load' });
      await page.evaluate(values => { localStorage.clear(); sessionStorage.clear(); for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v); }, snapshot);
      mode = who; subjectMode = subject; asked = 0; workspaceUrls = [];
      gate = new Promise(resolve => { release = resolve; });
      await page.goto(base + '/v41/?account=1' + hash, { waitUntil: 'load' });
    };
    for (const hash of ['#home', '#my/shelf', '#my/tree', '#my/board', '#my/book']) {
      // 같은 계정: 확인 직후 저장본이 서버 답 전에 보인다(이 시험이 저장본을 알아볼 수 있다는 증거).
      await reopen(hash, 'A');
      await page.waitForFunction(() => (window.LT41?.trees || []).some(t => t.title.startsWith('A')), null, { timeout: 10000 });
      assert.ok(asked >= 1, hash + ' 같은 계정: 계정 확인 요청을 보냈다');
      assert.ok(await countA(page) > 0, hash + ' 같은 계정: 서버 답 전에 A 저장본이 보인다');
      release();
      // 확인 요청이 실패하면 지금처럼 저장본이 보인다.
      await reopen(hash, 'A', 'abort');
      await page.waitForFunction(() => (window.LT41?.trees || []).some(t => t.title.startsWith('A')), null, { timeout: 10000 });
      release();
      // 다른 계정·손님: 서버 답 전에도, 온 뒤에도 A 의 내용 0개.
      for (const who of ['B', 'guest']) {
        await reopen(hash, who);
        await page.waitForTimeout(1800);
        assert.ok(asked >= 1, hash + ' ' + who + ': 계정 확인 요청을 보냈다');
        assert.equal(await countA(page), 0, hash + ' ' + who + ': 서버 답 전 A 의 내용 0개');
        assert.deepEqual(workspaceUrls.filter(url => url.includes(aTreeId)), [], hash + ' ' + who + ': A 의 트리 id 로 안쪽 화면을 열지 않는다');
        release();
        if (who === 'B') await page.waitForFunction(() => (window.LT41?.trees || []).some(t => t.title.startsWith('B')), null, { timeout: 15000 });
        else await page.waitForFunction(() => document.body.dataset.member === 'out', null, { timeout: 15000 });
        await page.waitForTimeout(800);
        assert.equal(await countA(page), 0, hash + ' ' + who + ': 서버 답 뒤 A 의 내용 0개');
        if (who === 'B') assert.ok(await page.evaluate(() => !!localStorage.getItem('lovetree.v41.workspace-cache:acct_a')), hash + ' B: A 의 저장본은 없애지 않는다');
      }
    }
    await ctx.close();
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});


// #1426: 설정의 '팔로우한 사람' 목록 — 숨긴 기록자 목록(#1972)의 반대 짝. 줄마다 @아이디와 '팔로우 끊기',
// 누르면 확인 없이 바로 빠지고 되돌리기 알림 한 번으로 다시 잇는다. 로그아웃이면 칸이 보이지 않는다.
const FOLLOW_PATH = '**/api/community/follows/**';
test('팔로우 목록: 줄마다 @아이디와 팔로우 끊기, 누르면 바로 빠지고 되돌리기로 다시 잇는다(390 밤)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser, { width: 390, theme: 'night' });
  const calls = [];
  try {
    await ctx.route('**/api/community/me/follows', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [
      { handle: 'fan_123', createdAt: '2026-12-02T00:00:00.000Z' }, { handle: 'garden_two', createdAt: '2026-12-01T00:00:00.000Z' }
    ] }) }));
    await ctx.route(FOLLOW_PATH, route => {
      const request = route.request();
      const handle = decodeURIComponent(new URL(request.url()).pathname.split('/').pop());
      calls.push(request.method() + ' ' + handle);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(request.method() === 'PUT' ? { following: true, createdAt: '2026-12-03T00:00:00.000Z' } : { following: false }) });
    });
    await openSettings952(page);
    await page.click('#settings-tab-records');
    await page.waitForSelector('[data-follow-handle="fan_123"]', { state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('[data-follow-handle="fan_123"] .settings-label').textContent(), '@fan_123', '줄마다 공개 아이디(@아이디)를 보인다');
    assert.equal(await page.locator('[data-follow-handle]').count(), 2, '팔로우한 두 사람이 모두 보인다');
    await page.getByRole('button', { name: '@fan_123 팔로우 끊기' }).click();
    await page.waitForSelector('[data-follow-handle="fan_123"]', { state: 'detached', timeout: 10000 });
    assert.deepEqual(calls, ['DELETE fan_123'], '확인 창 없이 바로 끊는다');
    assert.equal(await page.locator('[data-follow-handle]').count(), 1, '끊은 줄만 빠진다');
    // 설정 창이 열려 있으면 토스트가 숨으므로, 되돌리기는 목록 맨 위 한 줄에 뜬다.
    const undoButton = page.getByRole('button', { name: '@fan_123 팔로우 되돌리기' });
    await undoButton.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('[data-follow-undo]').count(), 1, '끊은 뒤 되돌리기 줄이 한 번 뜬다');
    await undoButton.click();
    await page.waitForSelector('[data-follow-handle="fan_123"]', { state: 'visible', timeout: 10000 });
    assert.deepEqual(calls, ['DELETE fan_123', 'PUT fan_123'], '되돌리기는 다시 팔로우한다');
    // #2504: @아이디는 그 사람의 사람 페이지(#u/아이디)로 가는 링크이고(누름 44px), 누르면 설정 창을 닫고 간다.
    const personLink = page.locator('[data-follow-handle="garden_two"] a.settings-label');
    assert.equal(await personLink.getAttribute('href'), '#u/garden_two', '@아이디 링크');
    assert.ok((await personLink.boundingBox()).height >= 44, '@아이디 누름 영역 44px 이상');
    assert.equal(await page.evaluate(() => document.getElementById('account-settings').open), true, '누르기 전에는 설정 창이 열려 있다');
    await personLink.click();
    await page.waitForFunction(() => location.hash === '#u/garden_two' && document.getElementById('account-settings').open === false, null, { timeout: 10000 });
    await page.waitForFunction(() => document.getElementById('person-page')?.open === true, null, { timeout: 15000 });
  } finally { await ctx.close(); await browser.close(); server.close(); }
});

test('팔로우 목록: 팔로우가 없으면 한 줄만 보인다(1440 밤)', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser, { width: 1440, theme: 'night' });
  try {
    await ctx.route('**/api/community/me/follows', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) }));
    await openSettings952(page);
    await page.click('#settings-tab-records');
    // #2211: '불러오는 중이에요.'도 .panel-note라, 그 칸이 보이는지만 기다리면 목록을 받기 전에 읽는다.
    // 불러오는 중이 아닌 글로 바뀐 뒤에 읽는다(기대값·시간 상한은 그대로).
    await page.waitForFunction(() => {
      const note = document.querySelector('#settings-follows-list .panel-note');
      const text = (note?.textContent || '').trim();
      return text !== '' && text !== '불러오는 중이에요.';
    }, null, { timeout: 10000 });
    assert.equal(await page.locator('#settings-follows-list .panel-note').textContent(), '팔로우한 사람이 없어요');
    assert.equal(await page.locator('[data-follow-handle]').count(), 0, '줄이 없다');
  } finally { await ctx.close(); await browser.close(); server.close(); }
});

test('팔로우 목록: 로그아웃 상태에서는 칸이 보이지 않는다', { skip: skip952 || undefined, timeout: 120000 }, async () => {
  const browser = await chromium952.launch();
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const guest = await browser.newPage({ locale: 'ko-KR' });
  try {
    await guest.route('**/api/**', route => route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } }));
    await guest.goto(base + '/v41/');
    await guest.waitForFunction(() => document.body.dataset.member === 'out');
    assert.notEqual(await guest.getAttribute('#account-settings-follows', 'hidden'), null, '로그아웃이면 팔로우 칸은 숨김 상태다');
    assert.equal(await guest.locator('#settings-follows-list [data-follow-handle]').count(), 0, '팔로우 줄을 읽지 않는다');
  } finally { await browser.close(); server.close(); }
});
// #2022: 저작권 정리가 끝날 때까지 파일 올리기를 막는다 — 설정 화면에 올리기 입구가 하나도 없어야 한다.
test('#2022 기본(꺼짐)에서는 설정에 파일 올리기 입구가 없다(390·1440, 밤·정원)', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    for (const [width, theme] of [[390, 'night'], [1440, 'night'], [390, 'garden'], [1440, 'garden']]) {
      const { server, ctx, page } = await boot952(browser, { width, theme });
      try {
        await openSettings952(page);
        const seen = await page.evaluate(() => {
          const shown = el => !!el && !el.hidden && el.offsetParent !== null;
          return {
            settingsAssets: shown(document.getElementById('settings-assets-open')),
            editorAssets: shown(document.getElementById('editor-assets-open')),
            uploadButton: shown(document.querySelector('#account-assets [data-assets-upload]')),
            fileInputs: [...document.querySelectorAll('input[type=file]')].filter(shown).length,
            text: document.body.innerText
          };
        });
        assert.equal(seen.settingsAssets, false, theme + '/' + width + ': 설정에 내가 올린 사진·영상 입구가 없다');
        assert.equal(seen.editorAssets, false, theme + '/' + width + ': 편집기에 보관 파일 고르기 입구가 없다');
        assert.equal(seen.uploadButton, false, theme + '/' + width + ': 보관 파일 창의 올리기 단추가 없다');
        assert.equal(seen.fileInputs, 0, theme + '/' + width + ': 보이는 파일 고르기 칸이 0개다');
        for (const word of ['올리', '업로드']) assert.equal(seen.text.includes(word), false, theme + '/' + width + ': 올리기 안내 문구가 없다(' + word + ')');
      } finally { await ctx.close().catch(() => {}); await server.close(); }
    }
  } finally { await browser.close(); }
});

// #2022: 트리 관리 표지에서 '사진 올려서 만들기'가 사라져도 남은 표지 방법(첫 순간·순간에서·디자인)은 그대로 보인다.
test('#2022 기본(꺼짐)에서는 트리 관리 표지에 사진 올리기가 없고 남은 방법은 보인다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser, { width: 1440, theme: 'night' });
  try {
    const seen = await page.evaluate(() => {
      const label = value => document.querySelector('#tree-cover-method input[name="coverMode"][value="' + value + '"]')?.closest('label');
      const up = document.getElementById('tree-cover-upload');
      return {
        upload: !!up && up.hidden === true,
        uploadLegend: !!up && getComputedStyle(up).display !== 'none',
        photo: !!label('photo')?.hidden,
        basic: !!label('basic')?.hidden,
        moment: !!label('moment')?.hidden,
        design: !!label('design')?.hidden
      };
    });
    assert.equal(seen.upload, true, '사진 올려서 만들기 칸이 숨는다');
    assert.equal(seen.uploadLegend, false, '사진 올려서 만들기 안내도 보이지 않는다');
    assert.equal(seen.photo, true, '표지 방법의 사진 선택지가 숨는다');
    assert.equal(seen.basic, false, '첫 순간(기본)은 남는다');
    assert.equal(seen.moment, false, '순간에서 남는다');
    assert.equal(seen.design, false, '디자인 남는다');
    const text = await page.evaluate(() => document.body.innerText);
    assert.equal(text.includes('올리'), false, '올리기 안내 문구가 화면에 없다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #2022: 기본(꺼짐)에서 계정 탈퇴의 '지워지는 것' 목록에는 '비공개 업로드 파일'이 보이지 않는다(390·1440).
test('#2022 기본(꺼짐)에서는 계정 탈퇴의 지워지는 것 목록에 비공개 업로드 파일이 없다(390·1440)', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    for (const width of [390, 1440]) {
      const { server, ctx, page } = await boot952(browser, { width });
      try {
        await openSettings952(page);
        // 계정 탈퇴는 '계정' 탭의 '더 보기' 안에 있다. 기존 시험과 같은 순서로 연다.
        await page.click('#settings-tab-account');
        await page.click('#account-settings-more > summary');
        await page.click('#account-settings-delete > summary');
        const list = page.locator('#account-settings-delete section ul').first();
        await list.waitFor({ state: 'visible', timeout: 5000 });
        const text = await list.innerText();
        assert.ok(text.includes('내 트리와 순간'), width + ': 지워지는 것 목록은 그대로 보인다');
        assert.equal(text.includes('비공개 업로드'), false, width + ': 비공개 업로드 파일이 보이지 않는다');
      } finally { await ctx.close().catch(() => {}); await server.close(); }
    }
  } finally { await browser.close(); }
});

// #2022: 기본(꺼짐)에서 사진 표지 트리를 열면 '사진 올려서 만들기' 칸은 펼쳐지지 않고, 표지는 그대로 남아 저장돼도 바뀌지 않는다.
function photoCoverTree952() {
  let t = createTree({ subject: '사진', title: '사진 표지 트리', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  t = addMoment(t, { title: '사진 순간', note: '', emotion: '설렘', date: '2026-11-18', url: 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg' }, t.moments[0].id, '2026-11-18T00:01:00Z');
  return { ...t, coverMomentId: t.moments[1].id, coverMode: 'photo' };
}
test('#2022 기본(꺼짐)에서 사진 표지 트리를 열면 올리기 칸은 펼쳐지지 않고 표지 저장값은 그대로다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    const tree = photoCoverTree952();
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await clickToolbarTreeChoice(page);
    await page.locator('[data-tree-action="manage"]').click();
    await page.locator('#tree-manager[open]').waitFor({ timeout: 10000 });
    const seen = await page.evaluate(() => {
      const shown = el => !!el && !el.hidden && el.offsetParent !== null;
      const photoLabel = document.querySelector('#tree-cover-method input[name="coverMode"][value="photo"]')?.closest('label');
      return {
        uploadShown: shown(document.getElementById('tree-cover-upload')),
        photoOptionShown: shown(photoLabel),
        photoNoteShown: shown(document.getElementById('tree-photo-cover')),
        mode: document.getElementById('tree-form').elements.coverMode.value,
        cover: document.getElementById('tree-cover').value,
        text: document.getElementById('tree-manager').innerText
      };
    });
    assert.equal(seen.uploadShown, false, '사진 올려서 만들기 칸이 펼쳐지지 않는다');
    assert.equal(seen.photoOptionShown, false, '표지 방법의 사진 선택지가 보이지 않는다');
    assert.equal(seen.photoNoteShown, true, '지금 쓰는 사진 표지 안내는 남는다');
    assert.equal(seen.mode, 'photo', '표지 방법 저장값은 사진 그대로');
    assert.equal(seen.cover, tree.coverMomentId, '사진 순간이 그대로 골라져 있다');
    assert.equal(seen.text.includes('올리'), false, '트리 관리 창에 올리기 문구가 없다');
    await page.locator('#tree-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('tree-manager')?.open === false, null, { timeout: 10000 });
    const after = await page.evaluate(() => ({ mode: window.LT41?.tree?.coverMode, cover: window.LT41?.tree?.coverMomentId }));
    assert.equal(after.mode, 'photo', '저장해도 사진 표지는 그대로');
    assert.equal(after.cover, tree.coverMomentId, '저장해도 표지 순간은 그대로');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await server.close(); }
});

// #2028: 첫 저장이 나가 있는 동안 바꾼 설정은, 그 저장이 실패해도 끝난 뒤 한 번 더 보내 마지막 PUT에 모두 실린다.
// 첫 PUT 답을 붙잡아 느린 기계를 흉내 낸다. 마지막 변경의 900ms 예약 저장이 '날아가는 중'이라 건너뛰어질 때까지 둔 뒤 503으로 놓아 준다.
test('#2028 설정 셋을 연달아 바꿀 때 첫 저장이 늦게 실패해도 마지막 저장에 셋 다 실린다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    const puts = [];
    let releaseFirst;
    const firstHeld = new Promise(resolve => { releaseFirst = resolve; });
    await ctx.route('**/api/workspace*', async route => {
      const request = route.request();
      if (request.method() !== 'PUT') return route.fallback();
      const body = request.postDataJSON();
      puts.push(body);
      if (puts.length === 1) {
        await firstHeld;
        return route.fulfill({ status: 503, json: { error: { code: 'server_error', message: '잠시 뒤 다시 시도해 주세요.' } } });
      }
      return route.fulfill({ json: { revision: body.expectedRevision + 1, savedAt: '2026-12-03T09:00:00.000Z' } });
    });
    await openSettings952(page);
    const firstSent = page.waitForRequest(request => request.method() === 'PUT' && new URL(request.url()).pathname === '/api/workspace');
    await page.click('[data-set-theme="garden"]');
    await firstSent;
    await page.click('[data-home-cards="mine"]');
    await page.click('#account-settings-screen-more > summary');
    await page.click('[data-board-theme="paper"]');
    const allThree = page.waitForResponse(response => {
      const request = response.request();
      if (request.method() !== 'PUT' || new URL(response.url()).pathname !== '/api/workspace' || response.status() !== 200) return false;
      const { theme, homeCards, boardTheme } = request.postDataJSON().state.prefs;
      return theme === 'garden' && homeCards === 'mine' && boardTheme === 'paper';
    }, { timeout: 10000 });
    // 마지막 변경의 예약 저장(900ms)이 첫 저장이 나가 있는 동안 지나가게 둔다 — 고치기 전에는 여기서 건너뛰어진 저장이 다시 잡히지 않았다.
    await page.waitForTimeout(1200);
    assert.equal(puts.length, 1, '첫 저장이 나가 있는 동안에는 겹쳐 보내지 않는다');
    releaseFirst();
    await allThree;
    assert.equal(puts.length, 3, '첫 요청 + 같은 키 되묻기 + 마지막 값 — 변경 한 묶음에 더 보낸 것은 1건(되묻기)과 그 성공 뒤 이어 보내기');
    assert.equal(puts[1].clientKey, puts[0].clientKey, '답을 확인하지 못한 첫 요청은 같은 키로 되묻는다');
    assert.deepEqual(puts[1].state, puts[0].state);
    for (const value of ['[data-set-theme="garden"]', '[data-home-cards="mine"]', '[data-board-theme="paper"]'])
      assert.equal(await page.getAttribute(value, 'aria-checked'), 'true', value + ' 화면 값');
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
});

// #2382: 탈퇴는 대기로 두고, 다시 열어 되살리기를 실제로 누른다(390·1440).
for (const width of [390, 1440]) {
  test('#2382 탈퇴 대기 뒤 되살리기 화면 흐름 (' + width + ')', { skip: skip952 || undefined, timeout: 180000 }, async () => {
    const browser = await chromium952.launch({ headless: true });
    const { server, ctx, page, base } = await boot952(browser, { width });
    try {
      let pending = false;
      let deletes = 0;
      let restores = 0;
      const accountBody = () => JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: false, ...(pending ? { pendingDeletion: true, pendingRequestedAt: '2026-12-08T10:00:00.000Z' } : {}) });
      await page.route('**/api/account', async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        await route.fulfill({ status: 200, contentType: 'application/json', body: accountBody() });
      });
      await page.route('**/api/account/delete', async route => {
        if (route.request().method() !== 'POST') return route.fallback();
        deletes += 1;
        pending = true;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pendingDeletion: true, requestedAt: '2026-12-08T10:00:00.000Z', deleted: false }) });
      });
      await page.route('**/api/workspace*', async route => {
        if (pending) return route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'account_delete_pending', message: '탈퇴 대기 중이에요.' } }) });
        return route.fallback();
      });
      await page.route('**/api/account/restore', async route => { 
        if (route.request().method() !== 'POST') return route.fallback();
        restores += 1;
        pending = false;
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, restored: true }) });
      });
      await openSettings952(page);
      await page.click('#settings-tab-account');
      await page.click('#account-settings-more > summary');
      await page.click('#account-settings-delete > summary');
      assert.match(await page.locator('#account-settings-delete').innerText(), /바로 지우지 않고 30일 동안 보관해요/);
      await page.fill('#account-confirm', '탈퇴합니다');
      await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled);
      await page.evaluate(() => document.getElementById('account-form').requestSubmit());
      await page.waitForSelector('#lt-confirm[open]');
      await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.getElementById('account-settings')?.open === false, null, { timeout: 10000 });
      assert.equal(deletes, 1);
      // 탈퇴 뒤 머리줄은 로그아웃 모양이다. 대기 안내를 받아 탈퇴 칸만 연다.
      await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      // 알림 단추는 약 6.5초 뒤 자동으로 사라지고 자리도 옮겨지므로, 좌표 클릭은 부하 때 빗나갈 수 있다.
      // 단추 자체를 눌러 배선을 확인하고, 사라졌으면 새로고침해 다시 띄운다(대기 상태는 서버가 그대로 준다).
      let toastClicked = false;
      for (let attempt = 0; attempt < 3 && !toastClicked; attempt++) {
        await page.waitForFunction(() => [...document.querySelectorAll('#toast .toast-action')].some(b => b.textContent.trim() === '되살리기'), null, { timeout: 30000 });
        toastClicked = await page.evaluate(() => {
          const b = [...document.querySelectorAll('#toast .toast-action')].find(x => x.textContent.trim() === '되살리기');
          if (!b) return false;
          b.click();
          return true;
        });
        if (!toastClicked) await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      }
      assert.equal(toastClicked, true, '되살리기 알림 단추를 눌렀다');
      await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
      await page.waitForFunction(() => document.getElementById('account-restore') && !document.getElementById('account-restore').hidden, null, { timeout: 8000 });
      assert.match(await page.locator('#account-delete-status').innerText(), /탈퇴 대기 중이에요/);
      const restoreSeen = page.waitForRequest(r => r.url().includes('/api/account/restore'), { timeout: 8000 }).catch(() => null);
      await page.waitForFunction(() => document.getElementById('account-delete-status')?.textContent.includes('탈퇴 대기 중이에요'), null, { timeout: 8000 });
      await page.waitForTimeout(2000);
      await page.click('#account-restore');
      await restoreSeen;
      await page.waitForFunction(() => document.getElementById('account-restore')?.hidden === true, null, { timeout: 8000 });
      assert.equal(restores, 1);
    } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
  });
}

test('#2535 A5: 탈퇴 입구는 계정 탭 아래에서 고급을 펼치지 않고 바로 보인다(1440·390 × 밤·정원)', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']]) {
      const { server, ctx, page } = await boot952(browser, { width, theme });
      try {
        await openSettings952(page);
        await page.click('#settings-tab-account');
        await page.waitForTimeout(400);
        const seen = await page.evaluate(() => {
          const del = document.getElementById('account-settings-delete');
          const summary = del?.querySelector(':scope > summary');
          return {
            insideMore: !!del?.closest('#account-settings-more'),
            summaryVisible: !!(summary && summary.getClientRects().length),
            summaryText: summary?.textContent?.trim() || ''
          };
        });
        assert.equal(seen.insideMore, false, `${width}/${theme}: 탈퇴가 고급 접힌 칸 밖에 있다`);
        assert.equal(seen.summaryVisible, true, `${width}/${theme}: 탈퇴 제목이 바로 보인다`);
        assert.equal(seen.summaryText, '계정 탈퇴');
      } finally { await ctx.close().catch(() => {}); await server.close(); }
    }
  } finally { await browser.close(); }
});

test('#2535 A3: 주소 ?lang=en이면 보드 프레임도 영어로 뜨고 저장 언어는 바뀌지 않는다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page, base } = await boot952(browser);
  try {
    await page.goto(`${base}/v41/?lang=en&account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.evaluate(() => document.querySelector('[data-view="track58-pinboard.html"]').click());
    await page.waitForFunction(() => {
      const f = document.querySelector('#view')?.contentWindow;
      return !!f?.LT41_I18N && f.document.querySelectorAll('#cardLayer .card').length > 0;
    }, null, { timeout: 20000 });
    const seen = await page.evaluate(() => ({
      frameLang: document.querySelector('#view')?.contentWindow?.LT41_I18N?.getLang?.() || '',
      stored: localStorage.getItem('lt41.lang')
    }));
    assert.equal(seen.frameLang, 'en', '보드 프레임도 주소 언어를 따른다');
    assert.equal(seen.stored, null, '저장 언어는 그대로다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #2532·#2530: 설정 '번역 언어'는 글 옆 목록과 같은 세로 목록 — 열고·고르고·Esc·바깥 누름 닫기, 직접 쓴 이름은 저장되고 다시 열면 보인다.
test('#2530 설정 번역 언어: 직접 쓴 이름이 저장되고 다시 열면 입력 칸에 보인다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    await openSettings952(page);
    await page.locator('#settings-tab-account').click();
    await page.locator('#account-settings-more > summary').click();
    const trigger = page.locator('#settings-translation-lang-picker');
    const menu = page.locator('#settings-translation-lang-menu-host .lt-translate-menu');
    await trigger.waitFor({ state: 'visible', timeout: 10000 });
    await trigger.click();
    await menu.waitFor({ state: 'visible', timeout: 10000 });
    const itemTexts = await menu.locator(':scope > .lt-translate-menu-item').evaluateAll((items) => items.map((i) => i.textContent.trim()));
    assert.deepEqual(itemTexts, ['한국어', 'English', '日本語', 'ไทย', '中文', 'Español', 'Português', '다른 언어 직접 쓰기…'], '자주 쓰는 언어 일곱과 직접 쓰기가 맨 아래에 있다');
    const itemSizes = await menu.locator(':scope > .lt-translate-menu-item').evaluateAll((items) => items.map((i) => getComputedStyle(i).fontSize));
    assert.equal(new Set(itemSizes).size, 1, `태국어를 포함한 목록 이름의 글자 크기가 같다: ${itemSizes.join(', ')}`);
    const menuBox = await menu.boundingBox();
    assert.ok(menuBox && menuBox.width >= 220 && menuBox.width <= 320, `설정 목록 폭이 220~320px이다 (${menuBox?.width}px)`);
    await menu.locator('[data-translation-lang-code="th"]').click();
    await menu.waitFor({ state: 'hidden', timeout: 10000 });
    assert.equal((await page.locator('#settings-translation-lang-picker-label').textContent()).trim(), 'ไทย', '태국어를 고르면 단추 이름이 태국어가 된다');
    await trigger.click();
    await menu.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-translation-lang-code')), 'th', '열면 고른 언어에 초점이 있다');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-translation-lang-code')), 'zh', '아래 키가 다음 언어로 초점을 옮긴다');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('data-translation-lang-code')), 'th', '위 키가 앞 언어로 초점을 옮긴다');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden', timeout: 10000 });
    assert.equal(await trigger.evaluate((el) => el === document.activeElement), true, 'Esc가 목록을 닫고 초점을 돌려준다');
    await trigger.click();
    await menu.waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('#settings-translation-lang-title').click();
    await menu.waitFor({ state: 'hidden', timeout: 10000 });
    await trigger.click();
    await menu.waitFor({ state: 'visible', timeout: 10000 });
    await menu.locator('.lt-translate-custom-trigger').click();
    const row = page.locator('#settings-translation-lang-custom-row');
    assert.equal(await row.isVisible(), true, '직접 쓰기를 고르면 입력 칸이 나타난다');
    await page.locator('#settings-translation-lang-custom').fill('Tagalog');
    await page.locator('#settings-translation-lang-apply').click();
    await page.waitForFunction(() => localStorage.getItem('lt41.translationLang') === 'Tagalog' || document.querySelector('#settings-translation-lang-custom')?.value === 'Tagalog', null, { timeout: 10000 });
    // 새로고침해 다시 열면 단추 이름은 직접 쓴 이름이고 입력 칸에 저장된 이름이 보인다.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
    await openSettings952(page);
    await page.locator('#settings-tab-account').click();
    await page.locator('#account-settings-more > summary').click();
    assert.equal((await page.locator('#settings-translation-lang-picker-label').textContent()).trim(), 'Tagalog', '다시 열면 단추 이름이 직접 쓴 이름이다');
    assert.equal(await page.locator('#settings-translation-lang-custom-row').isVisible(), true, '입력 칸이 열려 있다');
    assert.equal(await page.locator('#settings-translation-lang-custom').inputValue(), 'Tagalog', '저장된 이름이 입력 칸에 보인다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #2530 후속: 휴대폰 높이 844·700에서 설정 목록을 열면 마지막 줄(다른 언어 직접 쓰기…)까지 화면 안에 보인다.
test('#2530 설정 목록 마지막 줄: 390x844·700에서 직접 쓰기 줄이 화면 안에 있다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    for (const height of [844, 700]) {
      const { server, ctx, page } = await boot952(browser, { width: 390, height });
      try {
        await openSettings952(page);
        await page.locator('#settings-tab-account').click();
        await page.locator('#account-settings-more > summary').click();
        await page.waitForTimeout(300);
        await page.evaluate(() => document.getElementById('account-settings-translation-lang')?.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(300);
        await page.locator('#settings-translation-lang-picker').click();
        const menu = page.locator('#settings-translation-lang-menu-host .lt-translate-menu');
        await menu.waitFor({ state: 'visible', timeout: 10000 });
        await page.waitForTimeout(400);
        const m = await menu.locator('.lt-translate-custom-trigger').evaluate((el) => {
          const r = el.getBoundingClientRect();
          const box = el.closest('.lt-translate-menu').getBoundingClientRect();
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), menuBottom: Math.round(box.bottom), vh: innerHeight };
        });
        assert.ok(m.top >= 0 && m.bottom <= m.vh, `390x${height}에서 마지막 줄이 화면 안에 있다 (top ${m.top}px, bottom ${m.bottom}px, 화면 ${m.vh}px)`);
        assert.ok(m.bottom <= m.menuBottom + 1, `390x${height}에서 마지막 줄이 목록 테두리 안에 있다 (줄 아래 ${m.bottom}px, 목록 아래 ${m.menuBottom}px)`);
      } finally { await ctx.close().catch(() => {}); await new Promise(resolve => server.close(resolve)); }
    }
  } finally { await browser.close(); }
});

test('#2535 A3 셸: ?lang=en이면 문서 lang과 머리줄·☰ 판·계정 메뉴가 영어고 저장 언어는 그대로다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const boots = [];
  try {
    const desktop = await boot952(browser);
    boots.push(desktop);
    await desktop.page.goto(`${desktop.base}/v41/?lang=en&account=1`, { waitUntil: 'load' });
    await desktop.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await desktop.page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 10000 });
    await desktop.page.click('#account-avatar');
    await desktop.page.waitForFunction(() => !document.getElementById('account-popover')?.hidden, null, { timeout: 10000 });
    const seen = await desktop.page.evaluate(() => ({
      lang: document.documentElement.lang,
      browse: document.querySelector('#community-menu .community-menu-label')?.textContent?.trim() || '',
      views: Array.from(document.querySelectorAll('#tree-views button')).map((b) => b.textContent.trim()),
      login: document.getElementById('account-entry')?.textContent?.trim() || '',
      myNews: document.getElementById('account-my-news-name')?.textContent?.trim() || '',
      feedback: document.getElementById('account-feedback')?.textContent?.trim() || '',
      settings: document.getElementById('account-open-settings')?.textContent?.trim() || '',
      logout: document.getElementById('account-logout')?.textContent?.trim() || '',
      stored: localStorage.getItem('lt41.lang'),
    }));
    assert.equal(seen.lang, 'en', '문서 lang이 주소 언어를 따른다');
    assert.equal(seen.browse, 'Browse', '머리줄 둘러보기가 영어다');
    assert.deepEqual(seen.views, ['Library', 'Tree', 'Board', 'Book', 'Map'], '머리줄 보기 탭이 영어다');
    assert.equal(seen.login, 'Log in', '로그인 단추 글자가 영어다');
    assert.equal(seen.myNews, 'My reactions', '계정 메뉴 내 글 반응이 영어다');
    assert.equal(seen.feedback, 'Send feedback', '계정 메뉴 의견 보내기가 영어다');
    assert.equal(seen.settings, 'Settings', '계정 메뉴 설정이 영어다');
    assert.equal(seen.logout, 'Log out', '계정 메뉴 로그아웃이 영어다');
    assert.equal(seen.stored, null, '저장 언어는 그대로다');

    const mobile = await boot952(browser, { width: 390 });
    boots.push(mobile);
    await mobile.page.goto(`${mobile.base}/v41/?lang=en&account=1`, { waitUntil: 'load' });
    await mobile.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await mobile.page.click('#mobile-more');
    await mobile.page.waitForFunction(() => !document.getElementById('header-overflow')?.hidden, null, { timeout: 10000 });
    const menuText = await mobile.page.evaluate(() => document.getElementById('header-overflow')?.innerText || '');
    for (const label of ['Home', 'Browse', 'Library', 'Tree', 'Board', 'Book', 'Map']) {
      assert.ok(menuText.includes(label), `☰ 판에 ${label}이(가) 보인다`);
    }
    for (const label of ['둘러보기', '서재', '보드', '지도']) {
      assert.ok(!menuText.includes(label), `☰ 판에 ${label}이(가) 남아 있지 않다`);
    }
    assert.equal(await mobile.page.evaluate(() => document.documentElement.lang), 'en', '휴대폰에서도 문서 lang이 영어다');
  } finally {
    for (const b of boots) { await b.ctx.close().catch(() => {}); await new Promise(resolve => b.server.close(resolve)); }
    await browser.close();
  }
});

// #2580: 영어 화면의 탈퇴 확인 문구는 'DELETE MY ACCOUNT'(대소문자·공백 무시)이고, 390 계정 탭 첫 행 세 항목은 세로 목록이다.
test('#2580 390 영어 설정: 탈퇴 확인 문구와 계정 탭 세로 목록(한국어 화면 포함)', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const { server, ctx, page, base } = await boot952(browser, { width: 390 });
  try {
    const posts = [];
    await page.route('**/api/account', async route => {
      if (route.request().method() !== 'GET') return route.fallback();
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: false }) });
    });
    await page.route('**/api/account/delete', async route => {
      if (route.request().method() !== 'POST') return route.fallback();
      posts.push(route.request().postDataJSON()?.confirm);
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, pendingDeletion: true, deleted: false }) });
    });
    const measureRows = () => page.evaluate(() => ['account-my-posts', 'account-journal', 'logout'].map(id => {
      const el = document.getElementById(id);
      const rect = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { id, hidden: el.hidden, top: rect.top, bottom: rect.bottom, left: rect.left, fontSize: cs.fontSize, lineHeight: cs.lineHeight, text: el.textContent.trim() };
    }));
    const assertRows = (rows, label) => {
      assert.deepEqual(rows.map(r => r.hidden), [false, false, false], label + ' 세 항목이 다 보인다');
      for (let i = 1; i < rows.length; i += 1) {
        assert.ok(rows[i].top >= rows[i - 1].bottom - 1, label + ' 한 줄에 하나씩 아래로 쌓인다: ' + JSON.stringify(rows));
        assert.ok(Math.abs(rows[i].left - rows[0].left) <= 1, label + ' 왼쪽 시작선이 같다: ' + JSON.stringify(rows));
      }
      assert.equal(new Set(rows.map(r => r.fontSize)).size, 1, label + ' 글자 크기가 같다: ' + JSON.stringify(rows));
      assert.equal(new Set(rows.map(r => r.lineHeight)).size, 1, label + ' 줄 높이가 같다: ' + JSON.stringify(rows));
    };

    await page.goto(`${base}/v41/?lang=en&account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.lang === 'en', null, { timeout: 10000 });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    const enRows = await measureRows();
    assert.deepEqual(enRows.map(r => r.text), ['My posts', "Today's journal", 'Log out'], '영어 세 항목 이름');
    assertRows(enRows, '영어 390');

    await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
    await page.waitForFunction(() => document.getElementById('account-confirm-hint')?.textContent.includes('DELETE MY ACCOUNT'), null, { timeout: 8000 });
    assert.equal(await page.evaluate(() => document.getElementById('account-confirm-hint').textContent.includes('탈퇴합니다')), false, '영어 안내에 한글 문구가 남지 않는다');
    await page.fill('#account-confirm', '탈퇴합니다');
    await page.waitForFunction(() => document.getElementById('account-delete')?.disabled === true, null, { timeout: 5000 });
    await page.fill('#account-confirm', '  delete my account ');
    await page.waitForFunction(() => !document.getElementById('account-delete')?.disabled, null, { timeout: 5000 });
    await page.evaluate(() => document.getElementById('account-form').requestSubmit());
    await page.waitForSelector('#lt-confirm[open]');
    await page.evaluate(() => document.getElementById('lt-confirm-ok').focus());
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.getElementById('account-settings')?.open, null, { timeout: 10000 });
    assert.deepEqual(posts, ['delete my account'], '영어 확인 값을 그대로 보낸다');

    await page.evaluate(() => { try { localStorage.removeItem('lt41.lang'); } catch {} try { sessionStorage.removeItem('lt41.lang.query'); } catch {} });
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.waitForFunction(() => document.documentElement.lang !== 'en', null, { timeout: 10000 });
    await openSettings952(page);
    await page.click('#settings-tab-account');
    const koRows = await measureRows();
    assert.deepEqual(koRows.map(r => r.text), ['내 의견', '오늘 사용 일지', '로그아웃'], '한국어 세 항목 이름');
    assertRows(koRows, '한국어 390');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// 기본 모양 칸 정리: 탈퇴 확인 입력칸이 브라우저 기본(흰 네모·높이 25px)이 아니라 테마 입력칸 토큰을 따른다.
test('탈퇴 확인 입력칸은 기본 모양이 아니라 테마 입력칸 토큰을 따른다(밤·정원, 포커스 테두리)', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const expected = {
    night: { bg: 'rgba(7, 7, 12, 0.9)', color: 'rgb(245, 241, 233)', border: 'rgba(245, 241, 233, 0.4)' },
    garden: { bg: 'rgb(255, 253, 248)', color: 'rgb(64, 53, 54)', border: 'rgba(152, 80, 94, 0.72)' }
  };
  for (const theme of ['night', 'garden']) {
    const { server, ctx, page, base } = await boot952(browser, { width: 390, theme });
    try {
      await page.route('**/api/account', async route => {
        if (route.request().method() !== 'GET') return route.fallback();
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, confirmKind: 'phrase', aiCustomer: false, admin: false, deleted: false }) });
      });
      await openSettings952(page);
      await page.click('#settings-tab-account');
      await page.evaluate(() => { for (const id of ['account-settings-more', 'account-settings-delete']) { const d = document.getElementById(id); if (d) d.open = true; } });
      await page.waitForFunction(() => document.getElementById('account-confirm-hint')?.textContent.includes('탈퇴합니다'), null, { timeout: 8000 });
      await page.locator('#account-confirm').scrollIntoViewIfNeeded();
      const m = await page.evaluate(() => {
        const el = document.getElementById('account-confirm');
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return { bg: cs.backgroundColor, border: cs.borderTopColor, color: cs.color, radius: cs.borderRadius, height: Math.round(r.height) };
      });
      assert.equal(m.bg, expected[theme].bg, theme + ' 바탕은 테마 입력칸 바탕(기본 흰색 아님)');
      assert.notEqual(m.bg, 'rgb(255, 255, 255)', theme + ' 바탕이 기본 흰색이 아니다');
      assert.equal(m.border, expected[theme].border, theme + ' 테두리색');
      assert.equal(m.color, expected[theme].color, theme + ' 글자색');
      assert.equal(m.radius, '9px', theme + ' 모서리는 같은 화면 입력칸과 같다');
      assert.equal(m.height, 44, theme + ' 높이는 다른 입력칸과 같은 44px');
      await page.locator('#account-confirm').click();
      await page.keyboard.type('탈퇴합니다');
      const focused = await page.evaluate(() => {
        const cs = getComputedStyle(document.getElementById('account-confirm'));
        return { active: document.activeElement?.id || '', outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, border: cs.borderTopColor };
      });
      assert.equal(focused.active, 'account-confirm', theme + ' 입력칸에 포커스가 간다');
      assert.notEqual(focused.outlineStyle, 'none', theme + ' 포커스 테두리가 보인다(outline ' + focused.outlineStyle + ')');
      assert.notEqual(focused.outlineWidth, '0px', theme + ' 포커스 테두리 너비가 있다');
    } finally { await ctx.close().catch(() => {}); await new Promise(resolve => server.close(resolve)); }
  }
  await browser.close();
});

// #790: 설정 화면 맨 앞의 화면 언어 고르기 — 여섯 언어를 각 나라 글자로 보여 주고, 고르면 기기(lt41.lang)와
// v5 고르기(lt72.lang)에 함께 저장되고 화면이 그 언어로 다시 열린다. 머리줄은 건드리지 않는다.
test('#790 설정 화면 언어 고르기: 여섯 언어가 각 나라 글자로 보이고 고르면 저장·즉시 반영·v5 잇기', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const { server, ctx, page } = await boot952(browser);
  try {
    await openSettings952(page);
    const box = page.locator('#settings-display-lang-choices');
    await box.waitFor({ state: 'visible', timeout: 10000 });
    const rows = await box.locator('> button').evaluateAll((items) => items.map((b) => ({ text: b.textContent.trim(), lang: b.lang, checked: b.getAttribute('aria-checked') })));
    assert.deepEqual(rows.map((r) => r.text), ['한국어', 'English', '日本語', 'Español', 'Português', 'ไทย'], '여섯 언어를 각 나라 글자로 보여 준다');
    assert.deepEqual(rows.map((r) => r.lang), ['ko', 'en', 'ja', 'es', 'pt', 'th'], '단추마다 그 나라 언어 코드');
    assert.equal(rows.find((r) => r.checked === 'true')?.lang, 'ko', '지금 화면 언어에 표시가 있다');
    const label = await page.locator('#settings-display-lang-label').textContent();
    assert.equal(label.trim(), '화면 언어', '줄 이름이 한국어로 보인다');
    await box.locator('button[lang="ja"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'ja' && !!window.LT41?.trees?.length, null, { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('lt41.lang'), localStorage.getItem('lt72.lang')]), ['ja', 'ja'], '고르면 lt41.lang 과 v5 고르기(lt72.lang)에 함께 저장한다');
    await openSettings952(page);
    assert.equal((await page.locator('#settings-display-lang-label').textContent()).trim(), '画面の言語', '다시 열면 설정 문구도 고른 언어다');
    assert.equal(await page.locator('#settings-display-lang-choices button[lang="ja"]').getAttribute('aria-checked'), 'true', '고른 언어에 표시가 옮겨간다');
    await page.locator('#settings-display-lang-choices button[lang="th"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'th' && !!window.LT41?.trees?.length, null, { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [localStorage.getItem('lt41.lang'), localStorage.getItem('lt72.lang')]), ['th', 'th'], '태국어도 같게 저장한다');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #3039 4번: 주소 ?lang=ko 로 들어와 화면이 한국어로 고정돼도, 설정에서 English·日本語·한국어를 고르면
// 셸·프레임 lang과 화면 말이 바로 바뀌고 lt41.lang·lt72.lang 이 함께 같은 값이 된다(새로고침 포함).
test('#3039 4번 설정 화면 언어: 주소 ?lang=ko 뒤 English·日本語·한국어를 고르면 셸·프레임 lang과 두 저장값이 함께 바뀐다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree952(1)] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/v41/?account=1&lang=ko`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    const state = () => page.evaluate(() => {
      const frame = document.querySelector('#view');
      return {
        search: location.search,
        shellLang: document.documentElement.lang,
        frameLang: frame?.contentDocument?.documentElement?.lang || '',
        frameI18n: frame?.contentWindow?.LT41_I18N?.getLang?.() || '',
        frameTitle: frame?.contentDocument?.title || '',
        stored: [localStorage.getItem('lt41.lang'), localStorage.getItem('lt72.lang')],
        query: sessionStorage.getItem('lt41.lang.query'),
        label: document.getElementById('settings-display-lang-label')?.textContent?.trim() || '',
      };
    });
    for (const [code, title, label] of [['en', 'Lovetree 4.1 · Home', 'Screen language'], ['ja', 'LoveTree 4.1 · ホーム', '画面の言語'], ['ko', '러브트리 4.1 · 첫 화면', '화면 언어']]) {
      await openSettings952(page);
      await page.locator(`#settings-display-lang-choices button[lang="${code}"]`).click();
      await page.waitForFunction(([want, wantTitle]) => document.documentElement.lang === want && !!window.LT41?.trees?.length
        && document.querySelector('#view')?.contentDocument?.documentElement?.lang === want
        && document.querySelector('#view')?.contentWindow?.LT41_I18N?.getLang?.() === want
        && document.querySelector('#view')?.contentDocument?.title === wantTitle, [code, title], { timeout: 20000 });
      const seen = await state();
      assert.equal(seen.search, '?account=1', code + ': 주소에서 lang을 뺀다');
      assert.deepEqual(seen.stored, [code, code], code + ': lt41.lang·lt72.lang 둘 다 같은 값');
      assert.equal(seen.query, null, code + ': 세션 주소 언어가 남지 않는다');
      assert.equal(seen.shellLang, code, code + ': 셸 documentElement.lang');
      assert.equal(seen.frameLang, code, code + ': 프레임 documentElement.lang');
      assert.equal(seen.frameI18n, code, code + ': 프레임 언어');
      assert.equal(seen.frameTitle, title, code + ': 프레임 화면 제목');
      assert.equal(seen.label, label, code + ': 설정 문구도 고른 언어');
    }
    // 화면은 주소 ?lang=ko 때문에 이미 ko인데 저장값은 ja인 상태에서 한국어를 눌러도 두 저장값이 ko로 맞춰진다.
    await page.evaluate(() => { localStorage.setItem('lt41.lang', 'ja'); localStorage.setItem('lt72.lang', 'ja'); });
    await page.goto(`${base}/v41/?account=1&lang=ko`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    assert.equal((await state()).shellLang, 'ko');
    await openSettings952(page);
    await page.locator('#settings-display-lang-choices button[lang="ko"]').click();
    await page.waitForFunction(() => document.documentElement.lang === 'ko' && location.search === '?account=1' && !!window.LT41?.trees?.length
      && document.querySelector('#view')?.contentWindow?.LT41_I18N?.getLang?.() === 'ko'
      && document.querySelector('#view')?.contentDocument?.documentElement?.lang === 'ko'
      && document.querySelector('#view')?.contentDocument?.title === '러브트리 4.1 · 첫 화면', null, { timeout: 20000 });
    const back = await state();
    assert.deepEqual(back.stored, ['ko', 'ko'], '한국어를 누르면 저장값 둘 다 ko로 돌아온다');
    assert.equal(back.shellLang, 'ko');
    assert.equal(back.frameLang, 'ko');
    assert.equal(back.frameI18n, 'ko');
    assert.equal(back.frameTitle, '러브트리 4.1 · 첫 화면');
    assert.equal(back.label, '화면 언어');
  } finally { await ctx.close().catch(() => {}); await browser.close(); await new Promise(resolve => server.close(resolve)); }
});

// #3075: 4.1 첫 화면 손님 언어 고르기 — 설정 화면과 같은 여섯 언어 목록·같은 저장(lt41.lang·lt72.lang)을 쓰고,
// 넓은 화면은 머리줄 단추(#guest-lang), 좁은 화면(390·360)은 ☰ 메뉴 안에서 고른다. 머리줄 넘침 0.
test('#3075 4.1 손님 첫 화면 언어 고르기: 넓은 화면 머리줄·390·360 ☰ 메뉴에서 여섯 언어를 고르고 저장한다', { skip: skip952 || undefined, timeout: 180000 }, async () => {
  const browser = await chromium952.launch({ headless: true });
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const mockApi = (ctx) => ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  const labels = ['한국어', 'English', '日本語', 'Español', 'Português', 'ไทย'];
  const codes = ['ko', 'en', 'ja', 'es', 'pt', 'th'];
  try {
    // 1) 넓은 화면(1366): 머리줄 언어 단추 → 여섯 언어 판 → 포르투갈어 고르기 → 저장·다시 열어도 유지
    const wide = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
    await mockApi(wide);
    const p = await wide.newPage();
    await p.goto(`${base}/v41/#home`, { waitUntil: 'load' });
    await p.waitForFunction(() => document.documentElement.lang && (document.getElementById('guest-lang')?.textContent || '').trim().length > 0, null, { timeout: 15000 });
    const before = await p.evaluate(() => {
      const b = document.getElementById('guest-lang'); const r = b.getBoundingClientRect();
      return { lang: document.documentElement.lang, text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), display: getComputedStyle(b).display, aria: b.getAttribute('aria-label'), overflow: document.documentElement.scrollWidth - innerWidth };
    });
    assert.equal(before.lang, 'en', '저장값이 없으면 기존 #3031 규칙(ko* 만 ko, 그 밖은 en)을 따른다');
    assert.ok(before.display === 'flex' || before.display === 'inline-flex', '넓은 화면 손님 머리줄에 언어 단추가 보인다 — ' + before.display);
    assert.ok(before.w >= 44 && before.h >= 44, `머리줄 언어 단추 누름 칸 44×44 이상 (${before.w}×${before.h})`);
    assert.equal(before.text, 'EN', '지금 언어 코드를 보여 준다');
    assert.ok(before.aria && before.overflow <= 1, '손님 1366 머리줄 넘침 0 (' + before.overflow + ')');
    await p.locator('#guest-lang').click();
    await p.waitForFunction(() => !document.getElementById('guest-lang-panel').hidden, null, { timeout: 5000 });
    const panel = await p.locator('#guest-lang-choices [data-display-lang]').evaluateAll((items) => items.map((b) => ({ text: b.textContent.trim(), code: b.dataset.displayLang, checked: b.getAttribute('aria-checked'), h: Math.round(b.getBoundingClientRect().height) })));
    assert.deepEqual(panel.map((x) => x.text), labels, '설정 화면과 같은 여섯 언어를 각 나라 글자로 보여 준다');
    assert.deepEqual(panel.map((x) => x.code), codes, '언어 코드 차례도 설정과 같다');
    assert.equal(panel.find((x) => x.checked === 'true')?.code, 'en', '지금 언어에 표시가 있다');
    assert.ok(panel.every((x) => x.h >= 44), '언어 단추 누름 칸 44px 이상');
    await p.locator('#guest-lang-choices [data-display-lang="pt"]').click();
    await p.waitForFunction(() => document.documentElement.lang === 'pt' && document.getElementById('guest-lang')?.textContent.trim() === 'PT', null, { timeout: 20000 });
    assert.deepEqual(await p.evaluate(() => [localStorage.getItem('lt41.lang'), localStorage.getItem('lt72.lang')]), ['pt', 'pt'], '고르면 설정과 같은 두 저장값에 남는다');
    assert.equal(await p.evaluate(() => document.getElementById('guest-lang').textContent.trim()), 'PT', '머리줄 단추가 고른 언어를 보인다');
    await p.reload({ waitUntil: 'load' });
    await p.waitForFunction(() => document.documentElement.lang === 'pt' && document.getElementById('guest-lang')?.textContent.trim() === 'PT', null, { timeout: 15000 });
    assert.equal(await p.evaluate(() => document.documentElement.lang), 'pt', '다시 열어도 고른 언어가 남는다');
    await wide.close();
    // 2) 390·360: 머리줄 단추는 숨고 ☰ 메뉴 안에서 고른다. 가로 넘침 0.
    for (const width of [390, 360]) {
      const narrow = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 800 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
      await mockApi(narrow);
      const q = await narrow.newPage();
      await q.goto(`${base}/v41/#home`, { waitUntil: 'load' });
      await q.waitForFunction(() => document.documentElement.lang && !!document.getElementById('mobile-more'), null, { timeout: 15000 });
      const head = await q.evaluate(() => ({ lang: document.documentElement.lang, guestDisplay: getComputedStyle(document.getElementById('guest-lang')).display, overflow: document.documentElement.scrollWidth - innerWidth, h: Math.round(document.querySelector('.app-header').getBoundingClientRect().height) }));
      assert.equal(head.lang, 'ko', width + ': ko-KR 손님은 한국어');
      assert.equal(head.guestDisplay, 'none', width + ': 좁은 화면 머리줄 언어 단추는 숨긴다');
      assert.ok(head.overflow <= 1, width + ': 머리줄 가로 넘침 0 (' + head.overflow + ')');
      await q.locator('#mobile-more').click();
      await q.waitForFunction(() => !document.getElementById('header-overflow').hidden, null, { timeout: 5000 });
      const menu = await q.locator('#header-overflow [data-display-lang]').evaluateAll((items) => items.map((b) => ({ text: b.textContent.trim(), code: b.dataset.displayLang, checked: b.getAttribute('aria-checked'), role: b.getAttribute('role') })));
      assert.deepEqual(menu.map((x) => x.text), labels, width + ': ☰ 메뉴에 여섯 언어가 있다');
      assert.deepEqual(menu.map((x) => x.code), codes, width + ': ☰ 메뉴 언어 코드');
      assert.equal(menu.find((x) => x.checked === 'true')?.code, 'ko', width + ': 지금 언어에 표시');
      assert.ok(menu.every((x) => x.role === 'menuitemradio'), width + ': ☰ 메뉴 언어는 menuitemradio');
      await q.locator('#header-overflow [data-display-lang="es"]').click();
      await q.waitForFunction(() => document.documentElement.lang === 'es' && !!document.getElementById('mobile-more'), null, { timeout: 20000 });
      assert.deepEqual(await q.evaluate(() => [localStorage.getItem('lt41.lang'), localStorage.getItem('lt72.lang'), document.documentElement.scrollWidth - innerWidth]), ['es', 'es', 0], width + ': 스페인어로 저장되고 넘침 0');
      await narrow.close();
    }
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
});
