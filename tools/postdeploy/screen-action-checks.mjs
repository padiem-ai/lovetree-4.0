import path from 'node:path';
import { judgeFlatFrame, measureFlatFrameInPage } from './flat-frame.mjs';
import { clickSmart, sleep, viewFrameInfo, visibleViewFrame } from './browser-runtime.mjs';
import { record } from './result-report.mjs';
export { checkVisualTokens, settingsEntry, checkScreenSettings, checkSignedInActions };

// 테마 기대값도 제품 함수에서 계산한다(#238·#242 방식). 화면별 목록을 도구에 박지 않는다.
// 도구를 저장소 밖에서 단독 실행하면 파일이 없을 수 있으므로 그때만 안전한 기본값(밤)으로 물러난다.
let appliedTheme = null;
try {
  ({ appliedTheme } = await import(new URL('../../public/v41/header-state.mjs', import.meta.url).href));
} catch {
  appliedTheme = null;
}
// 기대값: 'garden'이면 data-lt-theme=garden, 'night'이면 속성 없음.
function expectedThemeAttribute(view) {
  const theme = typeof appliedTheme === 'function' ? appliedTheme('garden', view) : 'night';
  return theme === 'garden' ? 'garden' : '';
}
// 헤더 탭 개수·구성의 기대값도 제품 함수(public/v41/header-state.mjs, #222)로 계산한다.
// 로그아웃 3 · 로그인+트리 없음 3 · 로그인+트리 있음 7 이라 고정값으로는 상태를 가릴 수 없다.
let headerPartsFor = null;
let treePickerText = null;
let treeViewsVisible = null;
try {
  ({ headerPartsFor, treePickerText, treeViewsVisible } = await import(new URL('../../public/v41/header-state.mjs', import.meta.url).href));
} catch {
  headerPartsFor = null;
  treePickerText = null;
}
// 둘러보기는 모든 상태에서 남는 기본 탭이다(#380 2번: 첫 화면은 로고, 내 책장은 트리 드롭다운 맨 아래로 옮겨 갔다).
const BASE_HEADER_TABS = 0;
function headerExpectation({ owned = false, treeCount = 0, publicReading = false } = {}) {
  if (!headerPartsFor) {
    const state = owned ? (Number(treeCount) > 0 ? 'in-trees' : 'in-empty') : 'out';
    return { state, treePicker: owned, treeViews: !publicReading, write: owned, tabs: publicReading ? 0 : (owned ? 7 : 6), source: 'fallback' };
  }
  const parts = headerPartsFor({ owned, treeCount, publicReading });
  const tabs = BASE_HEADER_TABS + (parts.treePicker ? 1 : 0) + ((treeViewsVisible ? treeViewsVisible({ owned, publicReading }) : parts.treeViews) ? 6 : 0);
  return { ...parts, tabs, source: 'public/v41/header-state.mjs' };
}
function expectedPickerLabel({ owned, treeTitle = '', pendingDraft = false } = {}) {
  if (treePickerText) return treePickerText({ owned, treeTitle, pendingDraft });
  if (!owned) return pendingDraft ? '저장 안 된 기록' : '트리 고르기';
  return treeTitle ? `트리: ${treeTitle}` : '트리 고르기';
}

async function checkVisualTokens(page, target, opts, stamp) {
  // 2026-11-05 시각 통일 기준(docs/PRODUCT.md '4.1 시각 통일 기준 v2') 회귀 검사:
  // 첫 화면은 공통 헤더 없이 전면, 안쪽 4화면은 검은 무대(#040407)에 판 모양 없이 머리줄 아래 끝까지(#1365) + 첫 화면 알약 헤더 + --lt-* 토큰.
  const base = new URL(target.href);
  const screens = [
    { hash: '', id: 'home', frameBg: null },
    { hash: '#book', id: 'book', frameBg: 'rgb(4, 4, 7)' },
    { hash: '#board', id: 'board', frameBg: 'rgb(4, 4, 7)' },
    // #856: 지도 판 기본값이 사용자 테마를 따른다 — 기본 테마(밤, 저장값 없음)에서는 밤 판(#0a0a11)이 바탕이다.
    { hash: '#network', id: 'network', frameBg: 'rgb(10, 10, 17)' },
    { hash: '#shelf', id: 'shelf', frameBg: null }
  ];
  await page.setViewportSize({ width: 1280, height: 860 }).catch(() => {});
  // 2026-11-07 테마 기준: 기본 A. 이전 실행이 B를 남겼어도 첫 검사는 A에서 시작한다.
  await page.goto(base.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
  await page.evaluate(() => { try { localStorage.removeItem('lt41.theme'); } catch {} }).catch(() => {});
  const seen = [];
  for (const s of screens) {
    const url = new URL(base.href);
    url.search = `?vt=${Date.now()}`;
    url.hash = s.hash;
    await page.goto(url.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
    // #847 261118: 느린(cold) 미리보기에서 goto가 기한을 넘기면 .catch가 실패를 삼키고, 재는 곳은
    // 이전 화면이 남은 채로 된다 — '안쪽 화면 표시 book (기대 board)' 거짓 실패가 이 길로 나왔다
    // (run 44188344806·44193702219. 로컬 같은 배포 재현 시 board 정상 — 이동이 늦어 이전 화면을 잰 것).
    // 주소·안쪽 화면이 기대에 닿을 때까지 기다리고, 닿지 못했으면 한 번 더 띄운 뒤 잰다.
    const innerScreenNow = () => page.evaluate(() => {
      const fr = [document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0);
      try { return (fr && fr.contentDocument.documentElement.getAttribute('data-v41-screen')) || ''; } catch { return ''; }
    }).catch(() => '');
    const settled = async () => {
      if (s.hash) {
        if (!page.url().endsWith(s.hash)) return false;
        return (await innerScreenNow()) === s.id;
      }
      return /\/v41\//.test(page.url());
    };
    if (!(await settled())) await page.goto(url.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
    for (let waited = 0; waited < 12000 && !(await settled()); waited += 400) await sleep(400);
    await sleep(2500);
    const top = await page.evaluate(() => {
      const vis = (el) => el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
      const hdr = document.querySelector('.app-header');
      const fr = ([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'));
      const wm = document.getElementById('write-menu');
      const nav = document.querySelector('.app-header nav');
      // #374: record-menu가 .tree-slot 안에 들어갔으므로 nav 직접 자식 인덱스 대신
      // 문서 순서(compareDocumentPosition)로 "트리 선택이 책·보드·지도 앞"을 본다.
      const recordEl = document.getElementById('record-menu');
      const treeViewsEl = document.getElementById('tree-views');
      const recordBeforeTreeViews = !!(recordEl && treeViewsEl
        && (recordEl.compareDocumentPosition(treeViewsEl) & Node.DOCUMENT_POSITION_FOLLOWING));
      const avatar = document.getElementById('account-avatar');
      const login = document.getElementById('account-entry');
      const brandEl = document.querySelector('.brand');
      return {
        home: document.body.classList.contains('home-screen'),
        headerVisible: vis(hdr),
        headerBg: hdr ? getComputedStyle(hdr).backgroundColor : '',
        headerHeight: hdr ? Math.round(hdr.getBoundingClientRect().height) : 0,
        brand: (brandEl?.textContent || '').trim(),
        brandFont: brandEl ? getComputedStyle(brandEl.querySelector('span')).fontFamily : '',
        brandColor: brandEl ? getComputedStyle(brandEl.querySelector('span')).color : '',
        themeAttr: document.documentElement.dataset.ltTheme || '',
        tabs: [...document.querySelectorAll('.app-header nav button')].filter(vis).length,
        frameBorder: fr ? getComputedStyle(fr).borderColor : '',
        pillBorder: wm ? getComputedStyle(wm).borderColor : '',
        // 2026-11-07 상단 메뉴 재구성 기준
        recordBeforeTreeViews,
        recordLabel: (document.getElementById('source-label')?.textContent || '').trim(),
        // #942: 기본 밤 테마의 추가 단추는 장미색 바탕·테두리와 흰 글씨다.
        writeRose: wm ? getComputedStyle(wm).backgroundColor === 'rgb(180, 87, 107)'
          && getComputedStyle(wm).borderColor === 'rgb(180, 87, 107)'
          && getComputedStyle(wm).color === 'rgb(255, 255, 255)' : false,
        writeGold: wm ? /255, 230, 166/.test(getComputedStyle(wm).borderColor) : false,
        momentCount: (window.LT41?.trees||[]).reduce((n,t)=>n+(t.moments?.length||0),0),
        writeBg: wm ? getComputedStyle(wm).backgroundColor : '',
        avatarVisible: vis(avatar),
        avatarSize: avatar ? [Math.round(avatar.getBoundingClientRect().width), Math.round(avatar.getBoundingClientRect().height)] : null,
        avatarAria: avatar ? (avatar.getAttribute('aria-label') || '') : '',
        loginVisible: vis(login),
        connectionInHeader: vis(document.getElementById('connection-menu')),
        shareInHeader: vis(document.getElementById('share-menu')),
        treeViewsHidden: !vis(document.getElementById('tree-views')),
        treePickerHidden: !vis(document.getElementById('record-menu')),
        writeMenuHidden: !vis(document.getElementById('write-menu')),
        // 셸이 적어 둔 상태(#222). 기대값은 이 값으로 제품 함수에서 계산한다.
        member: document.body.dataset.member || '',
        treeCount: Number(document.body.dataset.treeCount || (window.LT41?.trees?.length ?? 0)) || 0,
        viewHidden: !fr || fr.hidden || getComputedStyle(fr).display === 'none',
        emptyVisible: vis(document.getElementById('empty')),
        emptyTitle: (document.querySelector('#empty h1')?.textContent || '').trim(),
        emptyAction: (document.getElementById('empty-records')?.textContent || '').trim(),
        emptyGuest: document.getElementById('empty')?.dataset.emptyGuest === '1'
      };
    });
    let inner = null;
    const frame = await visibleViewFrame(page);
    if (frame) {
      inner = await frame.evaluate(() => ({
        screen: document.documentElement.getAttribute('data-v41-screen') || '',
        bodyBg: getComputedStyle(document.body).backgroundColor,
        stageToken: getComputedStyle(document.documentElement).getPropertyValue('--lt-stage').trim()
      })).catch(() => null);
    }
    seen.push({ id: s.id, top, inner });
    if (s.id !== 'home' && top.viewHidden && top.emptyVisible) {
      // 2026-11-23: 로그아웃이면 화면별 빈 상태 + 로그인 버튼을 정상 화면으로 검사한다.
      if (top.member === 'out' || top.loginVisible) {
        const name = {shelf:'서재',book:'책',board:'보드',network:'지도'}[s.id] || '기록';
        const expected = `로그인하면 내 ${name}${name==='책'?'이':'가'} 보여요`;
        const problems = [];
        if (top.home) problems.push('빈 상태인데 첫 화면으로 돌아감');
        if (top.treeViewsHidden) problems.push('로그아웃 화면 탐색 탭이 숨음');
        if (!top.treePickerHidden || !top.writeMenuHidden) problems.push('로그아웃 권한 메뉴 노출');
        if (!top.emptyGuest || top.emptyTitle !== expected) problems.push(`빈 상태 제목 ${top.emptyTitle} (기대 ${expected})`);
        if (top.emptyAction !== '로그인') problems.push(`빈 상태 단추 ${top.emptyAction} (기대 로그인)`);
        record(`visual-${s.id}`, 'visual', problems.length ? 'fail' : 'pass', problems.join('; ') || `로그아웃 ${s.id} 빈 상태·로그인`, {top});
        continue;
      }
      if (top.avatarVisible) {
        record(`visual-${s.id}`, 'visual', 'skip', `${s.id}: 로그인·트리 없음이라 안쪽 화면이 열리지 않음(별도 화면 검사)`, {top});
        continue;
      }
    }
    const problems = [];
    let flat = null;
    // 2026-11-23: 계정과 무관하게 서재·책·보드·지도 탭을 유지한다(공유 읽기 제외).
    // 트리 선택·순간 추가·공유만 권한에 따라 숨긴다. 기대값은 header-state.mjs가 계산한다.
    const owned = top.member ? top.member === 'in' : !top.loginVisible;
    const headerExpected = headerExpectation({ owned, treeCount: top.treeCount });
    const expectedTabs = headerExpected.tabs;
    if (headerExpected.state === 'out') {
      if (top.treeViewsHidden) problems.push('로그아웃인데 화면 탐색 탭이 숨음');
      if (!top.treePickerHidden) problems.push('로그아웃인데 트리 선택이 보임');
      if (!top.writeMenuHidden) problems.push('로그아웃인데 순간 남기기 버튼이 보임');
      const label = expectedPickerLabel({ owned: false });
      if (![label, '저장 안 된 기록'].includes(top.recordLabel)) problems.push(`로그아웃 트리 선택 글자 "${top.recordLabel}" (기대 "${label}")`);
    } else if (headerExpected.state === 'in-empty') {
      if (top.treeViewsHidden) problems.push('트리 없는 로그인인데 화면 탐색 탭이 숨음');
      if (top.treePickerHidden) problems.push('트리 없는 로그인인데 트리 고르기가 숨음');
      if (s.id !== 'home' && top.writeMenuHidden) problems.push('트리 없는 로그인인데 순간 남기기 버튼이 숨겨짐');
      const label = expectedPickerLabel({ owned: true });
      if (![label, '저장 안 된 기록'].includes(top.recordLabel)) problems.push(`트리 없는 로그인 트리 선택 글자 "${top.recordLabel}" (기대 "${label}")`);
    } else {
      if (top.treeViewsHidden) problems.push('로그인 상태인데 트리 보기 탭이 숨겨짐');
      if (top.treePickerHidden) problems.push('로그인 상태인데 트리 선택이 숨겨짐');
      const expectedLabel = expectedPickerLabel({ owned: true }).replace(/^트리: /, '');
      if (![expectedLabel, '저장 안 된 기록'].includes(top.recordLabel)) problems.push(`로그인 트리 선택 글자 "${top.recordLabel}" (기대 "${expectedLabel}")`);
    }
    // 2026-11-07: 트리 선택은 뒤쪽 탭 묶음 바로 앞, 주 버튼은 #write-menu 하나(금색), 연결 보기는 헤더에 없다.
    if (!top.treeViewsHidden && !top.recordBeforeTreeViews) problems.push('트리 선택이 접·보드·지도 탭 앞에 있지 않음');
    if (s.id !== 'home' && !top.writeMenuHidden && !top.writeGold) problems.push(`주 버튼 금색 강조 없음: ${top.pillBorder}`);
    if (top.connectionInHeader) problems.push('연결 보기가 아직 헤더에 있음');
    if (!/^LoveTree\s*4\.1$/.test(top.brand.replace(/\s+/g, ' ').trim())) problems.push(`워드마크 "${top.brand}" (기대 LoveTree 4.1)`);
    if (/MEMORY ORBIT/i.test(top.brand)) problems.push('워드마크에 MEMORY ORBIT 남음');
    if (top.themeAttr) problems.push(`기본 테마가 A가 아님(data-lt-theme=${top.themeAttr})`);
    if (s.id === 'home') {
      if (!top.home) problems.push('body.home-screen 아님');
      if (!top.headerVisible) problems.push('첫 화면에 공통 헤더가 안 보임');
      if (top.headerBg !== 'rgb(4, 4, 7)') problems.push(`헤더 배경 ${top.headerBg} (기대 rgb(4, 4, 7))`);
      if (top.tabs !== expectedTabs) problems.push(`탭 ${top.tabs}개 (기대 ${expectedTabs})`);
      if (owned && top.momentCount > 0) {
        if (top.writeMenuHidden || !top.writeRose) problems.push(`행동 버튼 장미색·흰 글씨 불일치: ${top.pillBorder}`);
      } else if (!top.writeMenuHidden) problems.push('첫 순간이 없는데 머리줄 추가 단추가 보임');
    } else {
      if (top.home) problems.push('home-screen 클래스가 남아 있음');
      if (!top.headerVisible) problems.push('공통 헤더가 안 보임');
      if (top.headerBg !== 'rgb(4, 4, 7)') problems.push(`헤더 배경 ${top.headerBg} (기대 rgb(4, 4, 7))`);
      if (top.headerHeight < 56) problems.push(`헤더 높이 ${top.headerHeight} (기대 64 근처)`);
      if (top.tabs !== expectedTabs) problems.push(`탭 ${top.tabs}개 (기대 ${expectedTabs})`);
      // #1365: 안쪽 화면은 판 모양(금테·둥근 모서리·그림자·바깥 여백)이 없고 머리줄 아래 끝까지 붙는다.
      flat = await page.evaluate(measureFlatFrameInPage).catch(() => null);
      problems.push(...judgeFlatFrame(flat));
      if (!inner) problems.push('안쪽 화면 문서를 읽지 못함');
      else {
        if (inner.screen !== s.id) problems.push(`안쪽 화면 표시 ${inner.screen} (기대 ${s.id})`);
        if (inner.stageToken !== '#040407') problems.push(`안쪽 화면에 --lt-stage 토큰 없음 (${inner.stageToken || '빈 값'})`);
        if (s.frameBg && inner.bodyBg !== s.frameBg) problems.push(`안쪽 배경 ${inner.bodyBg} (기대 ${s.frameBg})`);
      }
    }
    // 계정 표시: 로그인 상태면 44x44 첫 글자 동그라미 + aria-label, 로그아웃 상태면 로그인 알약.
    if (top.avatarVisible) {
      if (!top.avatarSize || top.avatarSize[0] !== 44 || top.avatarSize[1] !== 44) problems.push(`계정 동그라미 크기 ${JSON.stringify(top.avatarSize)} (기대 44x44)`);
      if (!/^내 계정 메뉴, .+로 로그인됨$/.test(top.avatarAria)) problems.push(`계정 aria-label "${top.avatarAria}"`);
      if (top.loginVisible) problems.push('로그인 상태에서 로그인 알약이 같이 보임');
    } else if (!top.loginVisible) {
      problems.push('로그아웃 상태인데 로그인 알약이 안 보임');
    }
    record(`visual-${s.id}`, 'visual', problems.length ? 'fail' : 'pass',
      problems.length ? problems.join('; ') : `${s.id}: 무대·판 모양 없음·헤더·토큰 일치`, { top, inner, flat });
    await page.screenshot({ path: path.join(opts.out, `${stamp}-visual-${s.id}.png`) }).catch(() => {});
  }
  seen.push({ id: 'theme', result: await checkThemeRoundTrip(page, base, opts, stamp) });
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
  await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
  return seen;
}

async function settingsEntry(page) {
  return await page.locator('#account-avatar').isVisible()
    ? { menu: '#account-avatar', settings: '#account-open-settings' }
    : { menu: '#mobile-more', settings: '#header-overflow .lt-fold-account' };
}

async function checkScreenSettings(page, target, opts, stamp) {
  // #380 5번·#776: 첫 화면 오른쪽 위 "보기 ▾" 메뉴와 ◐ 빠른 단추를 없앴다.
  //  - 테마는 로그인·로그아웃 모두 머리줄 #theme-toggle 하나(같은 저장값·같은 aria-label)로 바꾼다.
  //  - 로그인: 같은 항목이 설정 창의 "화면" 묶음에도 있다(테마 2 · 움직임 1 · 제목 3 · 첫 화면 카드 4).
  // #366 뒤로 "화면" 묶음은 테마·움직임·제목·페이지 넘김·날짜 표기·처음 보여 줄 곳·첫 화면 카드 7행이다.
  // 예전에는 보기 메뉴 항목 수로 기대값을 만들었는데, 설정 묶음이 늘 때마다 어긋났다 — 화면에 있는 행 이름을 그대로 센다.
  const SCREEN_SETTINGS_ROWS = ['테마', '보드·지도 판', '움직임', '제목', '페이지 넘김', '날짜 표기', '처음 보여 줄 곳', '첫 화면 카드'];
  const problems = [];
  const base = new URL(target.href);
  const readOnce = () => page.evaluate(() => {
    const frame = ([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'));
    const doc = frame?.contentDocument;
    const sh = doc?.getElementById('orbit')?.shadowRoot;
    const quick = sh?.querySelector('[data-theme-quick]');
    const headerToggles = [...document.querySelectorAll('#theme-toggle')].filter((b) => b.getClientRects().length > 0);
    const headerToggle = headerToggles[0];
    const avatar = document.getElementById('account-avatar');
    const box = document.getElementById('account-settings');
    const labels = (sel) => box ? [...box.querySelectorAll(sel)].map((b) => b.textContent.trim()) : [];
    return {
      theme: document.documentElement.dataset.ltTheme || '',
      quick: quick ? { text: quick.textContent.trim(), label: quick.getAttribute('aria-label') || '' } : null,
      headerThemeCount: headerToggles.length,
      headerTheme: headerToggle ? { text: headerToggle.textContent.trim(), label: headerToggle.getAttribute('aria-label') || '' } : null,
      viewMenu: !!sh?.querySelector('#home-view-menu') || !!sh?.querySelector('[data-lt-view-menu]'),
      toolButtons: sh ? [...sh.querySelectorAll('.top-actions > button')].filter((b) => b.getClientRects().length > 0).map((b) => b.textContent.trim()) : [],
      settingsOpen: !!box?.open,
      settingsTheme: labels('[data-set-theme]'),
      settingsRows: box ? [...box.querySelectorAll('#account-settings-screen .settings-row .settings-label')].map((el) => el.textContent.trim()) : [],
      settingsTitle: labels('[data-title-display]'),
      settingsCards: labels('[data-home-cards]'),
      settingsMotion: !!document.getElementById('settings-motion'),
      settingsOverflow: box ? box.scrollWidth - box.clientWidth : 0,
      oldCleanupButton: !!document.getElementById('cleanup-menu'),
      loggedIn: document.body.dataset.member === 'in' || !!avatar && !avatar.hidden
    };
  }).catch(() => null);
  const read = async () => {
    let last = await readOnce();
    for (let attempt = 0; attempt < 6 && (!last || (!last.toolButtons.length && !last.headerThemeCount)); attempt += 1) {
      await sleep(500);
      last = await readOnce();
    }
    return last;
  };
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height }).catch(() => {});
    const url = new URL(base.href);
    url.search = `?screensettings=${Date.now()}`;
    url.hash = '';
    await page.goto(url.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
    await sleep(2000);
    const tips = await page.evaluate(() => {
      const box = document.getElementById('tree-tips');
      if (!box || box.hidden || !box.getClientRects().length) return null;
      document.getElementById('tree-tips-close')?.click();
      return { closed: !!box.hidden };
    }).catch(() => null);
    if (tips) await sleep(300);
    const seen = await read();
    if (!seen) { problems.push(`${width}: 화면 상태를 읽지 못함`); continue; }
    if (seen.oldCleanupButton) problems.push(`${width}: 헤더에 옛 '정리하기' 단추가 남아 있음`);
    if (seen.viewMenu) problems.push(`${width}: 첫 화면에 옛 "보기" 메뉴가 남아 있음`);
    if (seen.quick) problems.push(`${width}: 첫 화면에 ◐ 단추가 보임`);
    if (seen.headerThemeCount !== 1) problems.push(`${width}: 머리줄 테마 단추 ${seen.headerThemeCount}개 (기대 1)`);
    if (seen.loggedIn) {
      // 로그인: 테마는 머리줄 단추와 설정 창 "화면" 묶음 두 곳에서 바꿀 수 있다.
      const entry = await settingsEntry(page);
      await page.click(entry.menu, { timeout: opts.timeout }).catch((error) => problems.push(`${width}: 계정 메뉴 열기 실패 ${error.message}`));
      await sleep(200);
      await page.click(entry.settings, { timeout: opts.timeout }).catch((error) => problems.push(`${width}: 설정 열기 실패 ${error.message}`));
      await sleep(600);
      const panel = await read();
      const rows = panel?.settingsRows || [];
      if (!panel?.settingsOpen) problems.push(`${width}: 설정 창이 열리지 않음`);
      for (const label of SCREEN_SETTINGS_ROWS) if (!rows.includes(label)) problems.push(`${width}: 설정 "화면"에 "${label}" 행이 없음 ${JSON.stringify(rows)}`);
      if (rows.length !== SCREEN_SETTINGS_ROWS.length) problems.push(`${width}: 설정 "화면" 항목 ${rows.length}개 (기대 ${SCREEN_SETTINGS_ROWS.length}) ${JSON.stringify(rows)}`);
      for (const label of ['밤', '정원']) if (!panel?.settingsTheme?.includes(label)) problems.push(`${width}: 설정에 테마 "${label}" 없음 ${JSON.stringify(panel?.settingsTheme)}`);
      for (const label of ['예시', '인기', '내 것만', '섞어서']) if (!panel?.settingsCards?.includes(label)) problems.push(`${width}: 설정에 카드 "${label}" 없음 ${JSON.stringify(panel?.settingsCards)}`);
      if ((panel?.settingsOverflow || 0) > 1) problems.push(`${width}: 설정 창 가로 넘침 ${panel.settingsOverflow}px`);
      await page.locator('#account-settings [data-set-theme="garden"]').click({ timeout: opts.timeout }).catch((error) => problems.push(`${width}: 정원 테마 클릭 실패 ${error.message}`));
      await sleep(300);
      const garden = await read();
      if (garden?.theme !== 'garden') problems.push(`${width}: 정원을 골랐는데 테마가 ${garden?.theme}`);
      await page.locator('#account-settings [data-set-theme="night"]').click({ timeout: opts.timeout }).catch(() => {});
      await sleep(200);
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(200);
    } else {
      // 로그아웃: 설정 입구가 없으므로 머리줄 #theme-toggle 하나가 테마를 맡는다(로그인과 같은 단추).
      if (seen.headerThemeCount === 1) {
        if (!seen.headerTheme?.label) problems.push(`${width}: 머리줄 테마 단추에 이름이 없음`);
        const before = seen.theme;
        await page.click('#theme-toggle', { timeout: opts.timeout }).catch((error) => problems.push(`${width}: 머리줄 테마 단추 클릭 실패 ${error.message}`));
        await sleep(500);
        const after = await read();
        if (after?.theme === before) problems.push(`${width}: 머리줄 테마 단추를 눌렀는데 테마가 그대로 ${before}`);
        await page.click('#theme-toggle', { timeout: opts.timeout }).catch(() => {});
        await sleep(300);
      }
    }
    await page.screenshot({ path: path.join(opts.out, `${stamp}-screen-settings-${width}.png`) }).catch(() => {});
  }
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  const frames = problems.length ? await viewFrameInfo(page) : null;
  record('screen-settings', 'visual', problems.length ? 'fail' : 'pass',
    problems.length ? `${problems.join('; ')} [프레임 ${JSON.stringify(frames)}]` : '화면 설정: 첫 화면 보기 메뉴·◐ 없음·머리줄 테마 단추 1개 전환(로그인·로그아웃 공통)·로그인 설정 "화면" 묶음(테마·움직임·제목·카드) (1440/390)', { problems, frames });
}

// 로그인 상태에서만 보이는 헤더 버튼 검사(2026-11-08).
// #245 셸 분리 때 `#write-menu` 클릭 연결이 빠졌는데, 로그아웃 검사만으로는 이 버튼이 아예 안 보여 잡지 못했다.
// 그래서 로그인(--auto-login)·트리 있는 상태에서 "순간 남기기"→편집기, 책장에서"새 트리 흐름", 계정 메뉴·공유 패널 열고 닫기를 확인한다.
// 로그아웃 상태에서는 skip으로 남겨 세 실행(트리 있음·트리 0·로그아웃) 모두 같은 표를 갖게 한다.
async function checkSignedInActions(page, target, opts, stamp) {
  const state = await page.evaluate(() => {
    const avatar = document.getElementById('account-avatar');
    const owned = document.body.dataset.member ? document.body.dataset.member === 'in' : !!(avatar && !avatar.hidden);
    return { owned, treeCount: Number(document.body.dataset.treeCount || 0) || 0 };
  }).catch(() => ({ owned: false, treeCount: 0 }));
  if (!state.owned) {
    record('signed-in-actions', 'auth', 'skip', '로그아웃 상태라 로그인 전용 버튼 검사를 건너뜀');
    return;
  }

  const writeButton = () => page.evaluate(() => {
    const button = document.getElementById('write-menu');
    if (!button) return null;
    return { hidden: !!button.hidden, visible: button.getClientRects().length > 0, label: (button.textContent || '').trim() };
  }).catch(() => null);
  // #425: #write-menu는 한 창(#write-panel)을 열고, 기본 탭은 설정값(없으면 쉬운 추가)이다.
  // #1958: #1944 이전에는 { timeout: 3000 }이 둘째 인자(함수에 넘기는 값) 자리에 있어서 실제 대기는 Playwright 기본 30초였다(측정: 30011ms).
  // 3초로 줄이면 느린 배포·바쁜 실행기에서 쓰기 창이 늦게 열려도 거짓 실패가 되므로, 실제로 적용되던 30초로 되돌린다.
  const WRITE_PANEL_WAIT_MS = 30000;
  const editorOpen = () => page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: WRITE_PANEL_WAIT_MS })
    .then(() => true).catch(() => false);
  const chooserOpen = () => editorOpen();
  // 한 창에서 “자세한 추가” 탭을 누른 뒤 폼이 보이는지(또는 첫 여정으로 보내지는지) 확인한다.
  const chooseDetailed = async () => {
    await page.evaluate(() => document.getElementById('write-tab-detailed')?.click()).catch(() => {});
    const opened = await editorOpen();
    if (opened) return { editor: true };
    await page.waitForFunction(() => /#journey/.test(location.hash || ''), null, { timeout: WRITE_PANEL_WAIT_MS }).catch(() => {});
    return { editor: false };
  };
  const closeEditor = async () => {
    await page.evaluate(() => document.getElementById('write-panel')?.close()).catch(() => {});
    await sleep(300);
  };

  // 1) 기록이 있는 화면: "순간 남기기" → 편집기(추가 모드)가 열린다.
  await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
  await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
  await sleep(1500);
  const button = await writeButton();
  if (!button || !button.visible) {
    record('write-menu-editor', 'auth', 'fail', `로그인 상태인데 "순간 남기기" 버튼이 보이지 않음 ${JSON.stringify(button)}`);
  } else {
    await clickSmart(page, '#write-menu');
    const chooser = await chooserOpen();
    const opened = chooser ? (await chooseDetailed()).editor : false;
    const detail = await page.evaluate(() => ({
      hash: location.hash,
      chooserOpen: !!document.getElementById('write-panel')?.open,
      editorOpen: !!document.getElementById('write-panel')?.open,
      editorTitle: document.getElementById('write-panel-title')?.textContent || '',
      journey: /first-journey/.test((([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'))?.contentWindow?.location?.href || '')),
      feedback: document.getElementById('settings-feedback')?.textContent || ''
    })).catch(() => ({}));
    // 트리가 없으면 같은 버튼이 편집기 대신 첫 여정(새 트리 흐름)을 연다 — 둘 다 정상이다.
    const newTreeFlow = /#journey/.test(detail.hash || '') || !!detail.journey;
    record('write-menu-editor', 'auth', chooser && (opened || newTreeFlow) ? 'pass' : 'fail',
      chooser && opened ? `"${button.label}" 클릭 → 고르기 창 → 자세한 추가로 편집기 열림 (${detail.editorTitle || detail.hash})`
        : chooser && newTreeFlow ? `"${button.label}" 클릭 → 고르기 창 → 자세한 추가로 새 트리 흐름 (${detail.hash || 'first-journey'})`
        : chooser ? `"${button.label}" 클릭 → 한 창은 열렸지만 자세한 추가 탭 뒤 30초 안에 폼·첫 여정이 열리지 않음 (hash=${detail.hash || ''} journey=${detail.journey} 안내="${(detail.feedback || '').slice(0, 60)}")`
        : `"${button.label}" 클릭 뒤 30초 안에 순간 추가 한 창(#write-panel)이 열리지 않음 (hash=${detail.hash || ''})`,
      { button, detail });
    await page.screenshot({ path: path.join(opts.out, `${stamp}-write-menu-1440.png`) }).catch(() => {});
    if (opened) await closeEditor();

    // 2) 내 책장에서 같은 버튼 → 새 트리 흐름(첫 여정 또는 편집기 new 모드).
    await page.evaluate(() => { location.hash = '#shelf'; }).catch(() => {});
    await sleep(2500);
    await clickSmart(page, '#write-menu');
    const shelfChooser = await chooserOpen();
    const chosen = shelfChooser ? await chooseDetailed() : { editor: false };
    const after = await page.evaluate(() => ({
      hash: location.hash,
      chooserOpen: !!document.getElementById('write-panel')?.open,
      editorOpen: !!document.getElementById('write-panel')?.open,
      editorTitle: document.getElementById('write-panel-title')?.textContent || '',
      journey: /first-journey/.test((([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'))?.contentWindow?.location?.href || ''))
    })).catch(() => ({}));
    const newFlow = /#journey/.test(after.hash || '') || after.journey || (after.editorOpen && /새|추가/.test(after.editorTitle || ''));
    record('write-menu-shelf-new-tree', 'auth', shelfChooser && newFlow ? 'pass' : 'fail',
      shelfChooser && newFlow ? `책장에서 클릭 → 한 창 → 자세한 추가 탭 → 새 트리 흐름 (${after.hash || after.editorTitle})`
        : shelfChooser ? `책장에서 클릭 → 한 창 → 자세한 추가 탭 뒤 새 트리 흐름이 열리지 않음 ${JSON.stringify(after)}`
        : `책장에서 클릭 뒤 순간 추가 한 창(#write-panel)이 열리지 않음 ${JSON.stringify(after)}`, { after });
    if (after.editorOpen) await closeEditor();
    await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: opts.timeout }).catch(() => {});
    await page.waitForSelector('#community-menu', { timeout: opts.timeout }).catch(() => {});
    await sleep(1500);
  }

  // 3) 계정 메뉴: 동그라미 클릭 → 팝오버 열림, 바깥 클릭 → 닫힘.
  // #374: 계정 메뉴가 메뉴를 정리해 테마·제목 보기·고급 기능 보기는 role="menuitemradio"·
  // "menuitemcheckbox"가 됐으므로 [role=menuitem]만 세면 개수가 줄어든다. 메뉴 항목 전체
  // ([role^=menuitem])를 세서 열림·닫힘을 확인한다.
  const popover = () => page.evaluate(() => ({
    hidden: document.getElementById('account-popover')?.hidden,
    expanded: document.getElementById('account-avatar')?.getAttribute('aria-expanded'),
    items: [...(document.getElementById('account-popover')?.querySelectorAll('[role^=menuitem]') || [])].map((n) => (n.textContent || '').trim())
  })).catch(() => null);
  await clickSmart(page, '#account-avatar');
  await sleep(500);
  const openedMenu = await popover();
  // 닫기는 Esc(제품이 지원)로 먼저, 안 닫히면 바깥 클릭으로 한 번 더 확인한다.
  await page.keyboard.press('Escape').catch(() => {});
  await sleep(400);
  let closedMenu = await popover();
  if (closedMenu && closedMenu.hidden === false) {
    await page.mouse.click(8, 400).catch(() => {});
    await sleep(500);
    closedMenu = await popover();
  }
  const menuOk = openedMenu && openedMenu.hidden === false && openedMenu.items.length >= 4 && closedMenu && closedMenu.hidden === true;
  record('account-menu-open-close', 'auth', menuOk ? 'pass' : 'fail',
    menuOk ? `계정 메뉴 열림(${openedMenu.items.length}개 항목)·바깥 클릭 닫힘`
      : `계정 메뉴 열림/닫힘 확인 실패 ${JSON.stringify({ openedMenu, closedMenu })}`, { openedMenu, closedMenu });

  // 4) 공유 패널: 로그인 전용 버튼 → 열림, 닫기 버튼 → 닫힘.
  const shareVisible = await page.evaluate(() => {
    const button = document.getElementById('share-menu');
    return !!button && !button.hidden;
  }).catch(() => false);
  if (!shareVisible) {
    record('share-panel-open-close', 'auth', 'warn', '공유 버튼이 보이지 않음(서버 기록을 열지 않은 상태일 수 있음)');
  } else {
    await clickSmart(page, '#share-menu');
    await sleep(1200);
    const shareOpen = await page.evaluate(() => !!document.getElementById('share-panel')?.open).catch(() => false);
    const feedback = await page.evaluate(() => document.getElementById('share-feedback')?.textContent || '').catch(() => '');
    let shareClosed = null;
    if (shareOpen) {
      const closeButton = await page.$('[data-close="share-panel"]');
      if (closeButton) await closeButton.click().catch(() => {});
      else await page.evaluate(() => document.getElementById('share-panel')?.close()).catch(() => {});
      await sleep(600);
      shareClosed = await page.evaluate(() => !document.getElementById('share-panel')?.open).catch(() => null);
      await page.screenshot({ path: path.join(opts.out, `${stamp}-share-panel-1440.png`) }).catch(() => {});
    }
    record('share-panel-open-close', 'auth', shareOpen && shareClosed ? 'pass' : 'fail',
      shareOpen && shareClosed ? '공유 패널 열림·닫힘 확인'
        : `공유 패널 확인 실패 (열림=${shareOpen} 닫힘=${shareClosed} 안내="${(feedback || '').slice(0, 60)}")`, { shareOpen, shareClosed, feedback });
  }
  await page.screenshot({ path: path.join(opts.out, `${stamp}-signed-in-1440.png`) }).catch(() => {});
}

async function checkThemeRoundTrip(page, base, opts, stamp) {
  // 2026-11-08 #188: 첫 화면 토글로 정원(B) 전환·저장, 안쪽 화면은 화면별 기대 테마(appliedTheme), 다시 밤(A)으로 복귀.
  const problems = [];
  const state = () => page.evaluate(() => ({
    theme: document.documentElement.dataset.ltTheme || '',
    stored: (() => { try { return localStorage.getItem('lt41.theme') || ''; } catch { return 'n/a'; } })(),
    headerBg: getComputedStyle(document.querySelector('.app-header')).backgroundColor
  })).catch(() => ({ theme: '?', stored: '?', headerBg: '?' }));
  // #380 5번·#776: 첫 화면 "보기 ▾" 메뉴와 ◐ 단추를 없앴다 — 테마는 로그인·로그아웃 모두 머리줄 #theme-toggle가 맡는다.
  const loggedIn = () => page.evaluate(() => {
    const avatar = document.getElementById('account-avatar');
    return document.body.dataset.member === 'in' || !!avatar && !avatar.hidden;
  }).catch(() => false);
  const staleMenu = () => page.evaluate(() => {
    const frame = ([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'));
    const sh = frame?.contentDocument?.getElementById('orbit')?.shadowRoot;
    return !!(sh?.querySelector('#home-view-menu') || sh?.querySelector('[data-lt-view-menu]'));
  }).catch(() => true);
  const headerThemeToggle = () => page.evaluate(() => {
    const btn = document.getElementById('theme-toggle');
    if (!btn) return false;
    btn.click();
    return true;
  }).catch(() => false);
  const settingsTheme = async (value) => {
    const entry = await settingsEntry(page);
    await page.click(entry.menu, { timeout: opts.timeout }).catch(() => {});
    await sleep(200);
    await page.click(entry.settings, { timeout: opts.timeout }).catch(() => {});
    await sleep(600);
    await page.locator(`#account-settings [data-set-theme="${value}"]`).click({ timeout: opts.timeout }).catch(() => {});
    await sleep(400);
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(200);
  };
  // 원하는 테마가 될 때까지 로그인=설정 창, 로그아웃=머리줄 테마 단추로 바꾼다(두 상태 모두 머리줄 단추는 공통).
  const pickTheme = async (value) => {
    const want = value === 'night' ? '' : 'garden';
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if ((await state()).theme === want) return true;
      if (await loggedIn()) await settingsTheme(value);
      else if (!(await headerThemeToggle())) return false;
      await sleep(900);
    }
    return (await state()).theme === want;
  };
  const u = new URL(base.href); u.search = `?vt=${Date.now()}`; u.hash = '';
  await page.goto(u.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
  await sleep(2500);
  if (await staleMenu()) problems.push('첫 화면에 옛 "보기" 메뉴([data-lt-view-menu]) 가 남아 있음');
  const initial = await state();
  if (initial.theme !== '') problems.push(`첫 화면 기본 테마 ${JSON.stringify(initial)} (기대 밤)`);
  {
    if (!(await pickTheme('garden'))) problems.push('정원으로 바꾸지 못함');
    const b = await state();
    if (b.theme !== 'garden' || b.stored !== 'garden') problems.push(`정원 전환 ${JSON.stringify(b)}`);
    await page.screenshot({ path: path.join(opts.out, `${stamp}-visual-theme-garden.png`) }).catch(() => {});
    await page.reload({ waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
    await sleep(2000);
    const r = await state();
    if (r.theme !== 'garden') problems.push(`새로고침 후 정원 유지 안 됨 ${JSON.stringify(r)}`);
    if (r.headerBg === 'rgb(4, 4, 7)') problems.push('정원인데 헤더가 A 색');
    // 2026-11-08 정원 적용 레인: 안쪽 화면의 기대 테마는 제품 함수(appliedTheme)로 계산한다.
    // 지금은 기억책·기억 보드·관계 지도가 정원을 받고, 그 밖의 안쪽 화면은 A(속성 없음)로 남는다.
    const themedViews = [
      ['#shelf', 'shelf', '내 책장'],
      ['#book', 'book', '기억책'],
      ['#board', 'board', '기억 보드'],
      ['#network', 'network', '관계 지도']
    ];
    for (const [hash, view, label] of themedViews) {
      const url = new URL(base.href); url.search = `?vt=${Date.now()}`; url.hash = hash;
      await page.goto(url.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
      await sleep(2200);
      const seen = await state();
      const want = expectedThemeAttribute(view);
      if (seen.theme !== want) {
        problems.push(`정원에서 ${label}이(가) ${want === 'garden' ? '정원' : 'A'}가 아님 ${JSON.stringify(seen)}`);
      }
    }
    await page.goto(u.href, { waitUntil: 'load', timeout: opts.timeout }).catch(() => {});
    await sleep(2500);
    if (!(await pickTheme('night'))) problems.push('밤 항목을 고르지 못함');
    const a = await state();
    if (a.theme !== '' || a.stored !== 'night') problems.push(`밤 복귀 ${JSON.stringify(a)}`);
  }
  await page.evaluate(() => { try { localStorage.removeItem('lt41.theme'); } catch {} }).catch(() => {});
  record('visual-theme', 'visual', problems.length ? 'fail' : 'pass',
    problems.length ? problems.join('; ') : '정원 전환·저장·새로고침 유지·화면별 기대 테마(appliedTheme)·밤 복귀', {});
  return problems;
}
