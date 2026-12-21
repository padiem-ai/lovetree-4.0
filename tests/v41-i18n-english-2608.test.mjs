// #2608 영어 화면 잇기 남은 곳 — 영어(?lang=en)로 열었을 때 사용자 자료 밖에 한글(가-힣)이 남지 않는지 본다.
// 화면마다 390×740·1440×900 두 크기로 열어 보이는 글자와 접근 이름(aria-label·title·placeholder·alt)을 모은다.
// 사용자 자료는 로마자 또는 원문 보존을 검사할 지정 한글 문구로 둔다.
// 화면 글은 public/v41/i18n/ko.mjs·en.mjs 사전에 모은다(#790 방침). 엔진은 tests/helpers/screen-audit.mjs의 serve를 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_I18N_EN_2608_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 영어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 영어 화면 시험을 건너뜀'; }
if (skip && REQUIRE) throw new Error(skip);

const STAMP = '2026-11-20T09:00:00.000Z';
const PUBLIC_TREE = '공개 나무 연습';
const OWN_TREE = '개인 나무 연습';
const JOURNEY_NOTE = '그날의 표정을 기억할래';
const JOURNEY_NAME = '나만의 새 나무';
const COMMENT_BODY = '다시 듣고 싶은 무대';
const HANGUL = /[\uAC00-\uD7A3]/;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

// 사용자 자료 — 트리 이름·순간 제목·메모·꼬리표 값은 모두 로마자다(감정 이름은 사용자가 고른 말이라 joy로 둔다).
const tree = () => ({
  id: 'tree-a', title: 'Spring Day', subject: 'Notes', createdAt: STAMP, updatedAt: STAMP, createdOrder: 1,
  moments: [
    { id: 'm1', title: 'First moment', note: 'a note', date: '2026-11-20', emotion: 'joy', parentId: null, type: 'youtube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', createdAt: STAMP, createdOrder: 1, keywords: ['노래:Spring Day'] },
    { id: 'm2', title: 'Second moment', note: 'another note', date: '2026-11-21', emotion: 'joy', parentId: 'm1', type: 'memo', url: '', createdAt: STAMP, createdOrder: 2, keywords: [] },
    { id: 'm3', title: 'Third moment', note: '', date: '2026-11-22', emotion: 'joy', parentId: 'm1', type: 'memo', url: '', createdAt: STAMP, createdOrder: 3, keywords: ['singer:bts'] }
  ]
});
const workspace = (trees) => ({ revision: 1, state: { version: 1, trees, prefs: { theme: 'night' } }, subject: 'tester', writeSubjectBound: true, savedAt: STAMP });

// 한 문서 안에서 보이는 한글을 모은다(그림자 DOM 포함, 화면 밖·숨은 것은 뺀다).
const HANGUL_FN = (userText = []) => {
  const out = [];
  const seen = new Set();
  // #790(12-20 규칙): 사전 열쇠로 찾았지만 고른 말·en 에 없어 ko 로 대신 보인 글(LT41_I18N_FALLBACK_USED)은 번역 대기로 보고 실패로 보지 않는다.
  const usedFallback = new Set((globalThis.LT41_I18N_FALLBACK_USED || []).map((x) => String(x || '').replace(/s+/g, ' ').trim()));
  const visible = (el) => {
    if (!el) return false;
    try { if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true })) return false; } catch { /* 무시 */ }
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const push = (kind, el, text) => {
    const value = String(text || '').replace(/\s+/g, ' ').trim();
    const scan = userText.reduce((copy, item) => copy.replaceAll(item, ''), value);
    if (!scan || !/[\uAC00-\uD7A3]/.test(scan)) return;
    const key = kind + '|' + value;
    if (seen.has(key)) return;
    seen.add(key);
    if (usedFallback.has(value)) return;
    let path = el.tagName.toLowerCase();
    if (el.id) path += '#' + el.id;
    else if (typeof el.className === 'string' && el.className.trim()) path += '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.');
    out.push(`${kind} ${path} :: ${value.slice(0, 120)}`);
  };
  const walk = (root) => {
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = it.nextNode())) {
      const el = node.parentElement;
      if (!el || ['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(el.tagName)) continue;
      if (!visible(el)) continue;
      push('text', el, node.nodeValue);
    }
    for (const el of root.querySelectorAll('[aria-label],[title],[placeholder],[alt]')) {
      if (!visible(el)) continue;
      for (const attr of ['aria-label', 'title', 'placeholder', 'alt']) {
        const value = el.getAttribute(attr);
        if (value) push(attr, el, value);
      }
    }
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) walk(el.shadowRoot);
  };
  walk(document);
  return out;
};

async function collect(page, userText = [], {includeFrames = true} = {}) {
  const rows = await page.evaluate(HANGUL_FN, userText);
  const out = rows.map((row) => 'shell ' + row);
  if (!includeFrames) return out;
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const name = frame.url().split('/').pop().split('?')[0];
      for (const row of await frame.evaluate(HANGUL_FN, userText)) out.push(name + ' ' + row);
    } catch { /* 닫히는 프레임 */ }
  }
  return out;
}

function routes(ws) {
  const ownComment = {id: 'own-comment', mine: true, canDelete: true, authorHandle: 'tester', authorLabel: '나', body: COMMENT_BODY, createdAt: STAMP};
  const departedComment = {id: 'departed-comment', authorHandle: '', authorLabel: '떠난 회원', body: 'A lovely stage', createdAt: STAMP};
  const removedComment = {id: 'removed-comment', body: '', deleted: true, canRestore: true, createdAt: STAMP};
  let unlisted = false;
  let restoreAttempts = 0;
  let reportAttempts = 0;
  return (route, base) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => route.abort());
    if (!u.pathname.startsWith('/api/')) return route.continue();
    if (u.pathname === '/api/workspace') {
      if (route.request().method() !== 'PUT') return route.fulfill({status: 200, json: ws});
      const {state} = route.request().postDataJSON();
      assert.ok(Array.isArray(state?.trees), '작업 공간 전체 저장의 state에 트리 목록이 있다');
      Object.assign(ws, {state, revision: ws.revision + 1});
      return route.fulfill({status: 200, json: ws});
    }
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, subject: ws.subject } });
    if (u.pathname === '/api/account/handle') return route.fulfill({ status: 200, json: { ok: true, handle: 'tester' } });
    if (u.pathname === '/api/community/shares') return route.fulfill({json: {
      items: [{shareId: 'public-tree', title: PUBLIC_TREE, owner: {handle: 'fan'}, momentCount: 3,
        cover: {title: 'First performance', type: 'memo', emotion: '설렘'}, emotions: ['설렘', '즐거움'], createdAt: STAMP, stats: {hearts: 4, comments: 2}}],
      totalVisible: 2, nextCursor: 'next-page', groups: [], groupsAll: []
    }});
    if (u.pathname === '/api/public/moments') return route.fulfill({json: {items: [{
      id: 'public-moment', videoId: 'dQw4w9WgXcQ', shareId: 'public-tree', owner: {handle: 'fan'},
      treeTitle: PUBLIC_TREE, title: 'First performance', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      note: 'A memorable stage', emotion: 'joy', date: '2026-11-20', keywords: ['가수:Example Band', '노래:Spring Day']
    }], nextCursor: null, groups: [], groupsAll: []}});
    if (u.pathname.endsWith('/moments/public-moment/comments')) {
      if (route.request().method() === 'POST') return route.fulfill({status: 400, json: {error: {code: 'comment_empty', message: '댓글을 입력해 주세요.'}}});
      return route.fulfill({json: {comments: unlisted ? [departedComment, removedComment] : [ownComment, departedComment, removedComment]}});
    }
    if (u.pathname.endsWith('/moments/public-moment/comments/own-comment') && route.request().method() === 'DELETE') {
      unlisted = true;
      return route.fulfill({json: {canRestore: true}});
    }
    if (u.pathname.endsWith('/moments/public-moment/comments/removed-comment/restore')) {
      return route.fulfill({status: 409, json: {error: {code: 'restore_failed', message: '기한이 지나 댓글을 되살릴 수 없어요.'}}});
    }
    if (u.pathname.endsWith('/moments/public-moment/comments/own-comment/restore') && route.request().method() === 'POST') {
      restoreAttempts += 1;
      if (restoreAttempts === 1) return route.fulfill({status: 409, json: {error: {code: 'restore_failed', message: '댓글을 되살리지 못했어요.'}}});
      unlisted = false;
      return route.fulfill({json: {comment: ownComment}});
    }
    if (u.pathname.endsWith('/moments/public-moment/report') && route.request().method() === 'POST') {
      const {reason} = route.request().postDataJSON();
      assert.deepEqual(reason, {code: 'other', detail: 'x'.repeat(500)});
      reportAttempts += 1;
      const answers = [['report_reason_required', '신고 설명은 500자까지만 적을 수 있어요.'], ['share_private', '소유자가 이 트리를 나만 보기로 바꿨어요.'], ['unrecognized_report_error', '신고 처리 중 오류가 생겼어요.']];
      const [code, message] = answers[reportAttempts - 1];
      return route.fulfill({status: 400, json: {error: {code, message}}});
    }
    return route.fulfill({ status: 200, json: { ok: true, items: [] } });
  };
}

async function open(browser, base, hash, { width, ws }) {
  const height = width === 390 ? 740 : 900;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', 'night'); });
  const respond = routes(ws);
  await ctx.route('**/*', (route) => respond(route, base));
  const page = await ctx.newPage();
  await page.goto(`${base}/v41/?lang=en&account=1${hash}`, { waitUntil: 'load', timeout: 40000 });
  await page.waitForTimeout(2500);
  return { ctx, page };
}

test('#2608 영어 화면에 한글이 남지 않는다 — 책·서재 (390·1440)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const failures = [];
  const expectClean = async (page, label) => {
    const rows = await collect(page);
    for (const row of rows) failures.push(`${label}: ${row}`);
  };
  try {
    for (const width of [390, 1440]) {
      const withTree = workspace([tree()]);
      // 책 — 첫 펼침면, 순간 상세(꼬리표 줄), 목차
      {
        const { ctx, page } = await open(browser, base, '#my/book', { width, ws: withTree });
        await expectClean(page, `책 ${width} 기본`);
        const frame = page.frames().find((f) => f.url().includes('track59'));
        assert.ok(frame, `책 ${width}: 책 프레임이 있다`);
        await frame.locator('.moment-title-button').first().click({ timeout: 5000 }).catch(() => {});
        await page.waitForTimeout(1200);
        await expectClean(page, `책 ${width} 순간 상세`);
        await frame.evaluate(() => { window.__TRACK59__?.openArchive?.(); }).catch(() => {});
        await page.waitForTimeout(900);
        await expectClean(page, `책 ${width} 목차`);
        await ctx.close();
      }
      // 책 — 빈 트리
      {
        const { ctx, page } = await open(browser, base, '#my/book', { width, ws: workspace([{ ...tree(), moments: [] }]) });
        await expectClean(page, `책 ${width} 빈 트리`);
        await ctx.close();
      }
      // 서재 — 트리가 있는 기본 화면과 트리가 0개인 빈 화면
      {
        const { ctx, page } = await open(browser, base, '#my/shelf', { width, ws: withTree });
        await expectClean(page, `서재 ${width} 기본`);
        await ctx.close();
      }
      {
        const { ctx, page } = await open(browser, base, '#my/shelf', { width, ws: workspace([]) });
        await expectClean(page, `서재 ${width} 빈 화면`);
        await ctx.close();
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((resolve) => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});

const phaseTwoScreens = {
  async explore(page, check) {
    await page.locator('#community-list .community-card').first().waitFor();
    assert.equal(await page.locator('#community-list .community-card-title').first().innerText(), PUBLIC_TREE);
    await page.locator('#community-more').waitFor();
    await page.locator('#community-more').scrollIntoViewIfNeeded();
    await check('공개 트리와 다음 페이지');
    if (await page.locator('.community-mobile-tabs-button').isVisible()) {
      await page.locator('.community-mobile-tabs-button').click();
      await page.locator('.community-mobile-tabs-menu [data-tab="moments"]').click();
    } else await page.locator('#community-tab-moments').click();
    await page.locator('#community-moments-panel .moments-stage[data-lt-moments-id="dQw4w9WgXcQ"]').waitFor();
    await check('순간');
    const info = page.locator('.moments-info-button');
    if (await info.isVisible() && await info.getAttribute('aria-expanded') === 'false') await info.click();
    const comments = page.locator('.moments-rail-button[aria-label]').filter({has:page.locator('.moments-rail-count')}).nth(1);
    await comments.click();
    await page.locator('.moments-comments-dialog:not([hidden]) textarea').waitFor();
    const own = page.locator('.moments-comments-dialog .community-comment').filter({hasText: COMMENT_BODY});
    const departed = page.locator('.moments-comments-dialog .community-comment').filter({hasText: 'A lovely stage'});
    await own.waitFor();
    await departed.waitFor();
    await check('순간 댓글');
    const dialog = page.locator('.moments-comments-dialog');
    const error = dialog.locator('.moments-comments-notice');
    await dialog.locator('.is-deleted').getByRole('button', {name: 'Restore', exact: true}).click();
    await error.waitFor();
    await error.scrollIntoViewIfNeeded();
    await check('지워진 댓글 자리에서 되살리기 오류');
    const restoreError = await error.innerText();
    await dialog.locator('textarea').fill('   ');
    await dialog.getByRole('button', {name: 'Post moment comment', exact: true}).click();
    await page.waitForFunction(previous => document.querySelector('.moments-comments-notice')?.textContent !== previous, restoreError);
    await error.scrollIntoViewIfNeeded();
    await check('빈 댓글 오류');
    await own.getByRole('button', {name: 'Delete', exact: true}).click();
    const undo = page.locator('.moments-comments-dialog .community-comment-undo');
    await undo.waitFor();
    await check('댓글 삭제 되돌리기');
    const undoButton = undo.locator('button');
    const undoInitial = await undo.locator('span').innerText();
    await undoButton.click();
    await page.waitForFunction(initial => document.querySelector('.community-comment-undo span')?.textContent !== initial, undoInitial);
    await check('댓글 되돌리기 오류');
    await undoButton.click();
    await own.waitFor();
    await undo.waitFor({state: 'detached'});
    await page.locator('.moments-comments-dialog .moments-add-close').click();
    const menuTrigger = page.locator('.moments-tree-name');
    await menuTrigger.click();
    const reportMenu = page.locator('#moments-owner-menu');
    await reportMenu.getByRole('button', {name: 'Report this moment', exact: true}).click();
    const report = reportMenu.locator('.community-report-form');
    await report.locator('select').selectOption('other');
    await report.locator('input').fill('x'.repeat(500));
    await check('순간 신고 양식');
    const toast = page.locator('#toast');
    const messages = [];
    for (const state of ['알려진 신고 오류', '공개 범위 변경 오류', '낯선 신고 오류']) {
      const previous = await toast.textContent();
      const response = page.waitForResponse(res => res.url().endsWith('/moments/public-moment/report') && res.request().method() === 'POST');
      await report.locator('button[type=submit]').click();
      assert.equal((await response).status(), 400);
      await page.waitForFunction(previous => {
        const notice = document.querySelector('#toast');
        return notice && !notice.hidden && notice.textContent !== previous;
      }, previous);
      await check(state);
      assert.equal(await report.locator('input').inputValue(), 'x'.repeat(500), '신고가 거절되어도 설명은 남는다');
      messages.push(await toast.innerText());
    }
    assert.match(messages[0], /shorten|description|detail/i, '알려진 코드에 맞는 안내를 보인다');
    assert.match(messages[1], /private/i, '공개 범위가 바뀐 경우 일반 오류와 구분한다');
    assert.equal(messages[2], 'Could not send the report.');
    await reportMenu.press('Escape');
    await page.locator('.moments-scope-trigger').click();
    await check('순간 범위');
  },
  async journey(page, check) {
    const frame = page.frameLocator('#view');
    await frame.locator('#subject').waitFor();
    await check('트리 이름');
    await frame.locator('#subject').fill(JOURNEY_NAME);
    await frame.locator('#primary').click();
    await frame.locator('#url').waitFor();
    await check('첫 순간');
    await frame.locator('#url').fill('ftp://example.test/photo.jpg');
    await frame.locator('#primary').click();
    await frame.locator('#error').waitFor();
    assert.notEqual(await frame.locator('#error').innerText(), '');
    await frame.locator('#error').scrollIntoViewIfNeeded();
    await check('첫 링크 검증');
    await frame.locator('#url').fill('https://example.test/photo.jpg');
    await frame.locator('#primary').click();
    await frame.locator('#reason').waitFor();
    await check('마음 남기기');
    await frame.locator('#reason').fill(JOURNEY_NOTE);
    await frame.locator('#primary').click();
    await frame.locator('body[data-phase="bloom"]').waitFor();
    assert.equal(await frame.locator('#grow-stage .moment-card.first > p').first().textContent(), JOURNEY_NOTE);
    await check('첫 마음 카드');
    await frame.locator('#primary').click();
    await frame.locator('#next-url').waitFor();
    await check('다음 영상 잇기');
    await frame.locator('#next-url').fill('ftp://example.test/encore.mp4');
    await frame.locator('#primary').click();
    await frame.locator('#error').waitFor();
    assert.notEqual(await frame.locator('#error').innerText(), '');
    await frame.locator('#error').scrollIntoViewIfNeeded();
    await check('다음 링크 검증');
    await frame.locator('#next-url').fill('https://example.test/encore.mp4');
    await frame.locator('#next-reason').fill('I followed a recommendation.');
    await frame.locator('#primary').click();
    await frame.locator('body[data-phase="connected"]').waitFor();
    await check('첫 가지');
    await frame.locator('#primary').click();
    await frame.locator('body[data-step="4"]').waitFor();
    await check('성장');
  },
  async quickAdd(page, scan, ws) {
    // 뒤쪽 트리는 별도 화면이라, 저장 자료는 아래 단정으로 별도로 확인한다.
    const check = state => scan(state, {includeFrames: false});
    await page.locator('#write-menu').evaluate(button => button.click());
    await page.locator('#write-panel[open] #quick-url').waitFor();
    await check('입력 전');
    // #2788 후속: 담을 곳은 칩 줄이다.
    assert.ok((await page.locator('#quick-place-chips .lt-place-chip').allTextContents()).includes(OWN_TREE));
    await check('담을 곳 칩');
    await page.locator('#quick-place-chips [data-place-id="inbox"]').click();
    await page.locator('#quick-url').fill(tree().moments[0].url);
    await page.locator('#quick-submit').click();
    const beforeDuplicate = ws.revision;
    await page.locator('#video-dup-panel[open]').waitFor();
    await check('같은 영상 확인');
    await page.locator('#video-dup-skip').click();
    await page.locator('#video-dup-panel').waitFor({state: 'hidden'});
    assert.equal(ws.revision, beforeDuplicate, '같은 영상 안내에서 건너뛰면 저장하지 않는다');
    await page.locator('#quick-url').fill('https://example.test/photo.jpg');
    await page.locator('#quick-preview[data-state="link"]').waitFor();
    await check('링크 미리보기');
    await page.locator('#quick-submit').click();
    await page.locator('#quick-preview[data-state="saved"] .quick-saved-status').waitFor();
    await check('저장 성공 안내');
    const notice = await page.locator('#quick-preview .quick-saved-status').innerText();
    const savedTitle = await page.locator('#quick-preview .quick-preview-title').innerText();
    assert.equal(await page.locator('#quick-preview .quick-saved-view').innerText(), 'View in tree', '결과 카드에 트리에서 보기 링크');
    assert.equal(ws.state.trees.flatMap(tree => tree.moments).find(moment => moment.url === 'https://example.test/photo.jpg')?.title, 'Moment saved as a photo');
    await page.locator('#write-panel [data-close="write-panel"]').click();
    await page.evaluate(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/uri-list', 'https://example.test/second-photo.jpg');
      document.body.dispatchEvent(new DragEvent('drop', {bubbles: true, cancelable: true, dataTransfer}));
    });
    await page.locator('#quick-saved-refine').waitFor();
    await check('떠 있는 저장 안내');
    assert.equal(ws.state.trees.find(tree => tree.id === 'inbox')?.title, '모아둔 순간');
    assert.equal(ws.state.trees.flatMap(tree => tree.moments).find(moment => moment.url === 'https://example.test/second-photo.jpg')?.title, 'Moment saved as a photo');
    assert.equal(notice, '✓ Saved to Collected moments', '#2945: 실제로 담긴 트리 이름');
    assert.equal(savedTitle, 'Moment saved as a photo', '결과 카드에 순간 제목');
  }
};

for (const [screen, exercise] of Object.entries(phaseTwoScreens)) {
  test(`#2608 영어 2차 ${screen} (390·1440)`, {skip, timeout: 90000}, async () => {
    const server = await serve();
    const base = 'http://127.0.0.1:' + server.address().port;
    const failures = [];
    let browser;
    try {
      browser = await chromium.launch({headless: true});
      for (const width of [390, 1440]) {
        const hash = {explore: '#explore', journey: '#journey/00', quickAdd: '#my/tree'}[screen];
        const trees = [tree(), {...tree(), id: 'tree-b', title: OWN_TREE}];
        if (screen === 'quickAdd') trees.push({...tree(), id: 'inbox', title: '모아둔 순간', subject: '모아둔 순간', inbox: true});
        const ws = workspace(screen === 'journey' ? [] : trees);
        const {ctx, page} = await open(browser, base, hash, {width, ws});
        try {
          await exercise(page, async (state, scanOptions) => {
            for (const row of await collect(page, [PUBLIC_TREE, OWN_TREE, JOURNEY_NAME, JOURNEY_NOTE, COMMENT_BODY], scanOptions)) failures.push(`${width} ${state}: ${row}`);
          }, ws);
        } finally { await ctx.close(); }
      }
    } finally {
      await browser?.close();
      await new Promise(resolve => server.close(resolve));
    }
    assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
  });
}

test('#2608 영어 3차 지도 (390·740·1440×900)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const failures = [];
  let browser;
  const mapTree = { ...tree(), moments: tree().moments.map(moment => ({ ...moment, keywords: moment.keywords.map(keyword => keyword.replace(/^노래:/, 'song:')) })) };
  const shareId = 'public-test-000000000001';
  const question = 'Move scattered moments right';
  try {
    browser = await chromium.launch({ headless: true });
    for (const width of [390, 1440]) {
      const { ctx, page } = await open(browser, base, '#my/map', { width, ws: workspace([mapTree]) });
      const check = async state => {
        for (const row of await collect(page)) failures.push(`${width} ${state}: ${row}`);
      };
      const frame = page.frameLocator('#view');
      const rawFrame = page.frames().find(item => item.url().includes('track56'));
      assert.ok(rawFrame, `${width}: 지도 프레임이 있다`);
      await frame.locator('#stage').waitFor();
      await page.waitForTimeout(600);
      await check('지도 기본');
      for (const id of ['#viewConc', '#viewGraph', '#viewNet']) {
        const button = frame.locator(id);
        if (await button.isVisible()) { await button.click(); await check(id); }
      }
      const help = frame.locator('#helpBtn');
      if (await help.isVisible()) { await help.click(); await check('사용법'); await help.click(); }
      await rawFrame.evaluate(() => window.__lt.selectMoment(window.__lt.FIRST, true));
      await frame.locator('#detail.open').waitFor({ timeout: 5000 });
      await check('순간 상세');
      const more = frame.locator('#detailMoreBtn');
      if (await more.isVisible()) { await more.click(); await check('상세 ⋯ 메뉴'); await more.click(); }
      await page.route('**/api/ai-assist/status', route => route.fulfill({ json: { ok: true, enabled: true, screenContextEnabled: true, toolExecutionEnabled: true, reviewEnabled: true } }));
      await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true, trees: [{ treeId: mapTree.id, shareId }] } }));
      const review = { status: 'ok', findings: [{ kind: 'scattered_moments', moment_ids: ['m1', 'm3'], reason: 'Similar stages' }], proposals: [], considered: 3, remaining: 0 };
      await page.route('**/api/ai-assist/tree-review', route => route.fulfill({ json: route.request().postDataJSON().map?.check_only ? { status: 'ok', map_ready: true } : review }));
      await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
      const panel = page.locator('#assist-panel');
      await panel.waitFor({ state: 'visible' });
      await check('지도 AI 입구');
      const send = async text => {
        await panel.locator('textarea').fill(text);
        await panel.locator('.lt-assist-send').click();
      };
      const card = panel.locator('[data-tool="move_map_layout"]');
      await send(question);
      await card.locator('[data-step="preview"]').waitFor({ timeout: 8000 });
      await check('지도 배치 제안');
      await card.locator('[data-step="preview"]').click();
      await card.locator('[data-step="confirm"]').waitFor({ timeout: 8000 });
      await check('지도 배치 미리보기');
      await card.locator('[data-step="confirm"]').click();
      const undo = page.locator('#undo-feedback:not([hidden]) button');
      await undo.waitFor({ timeout: 8000 });
      await check('지도 배치 확인');
      await undo.click();
      await page.waitForTimeout(600);
      await check('지도 배치 되돌리기');
      await page.route('**/api/community/me/public-trees', route => route.fulfill({ json: { ok: true, trees: [] } }));
      if (!await panel.isVisible()) await frame.locator('.lt-screen-toolbar .lt-assist-entry').click();
      await panel.waitFor({ state: 'visible' });
      await send(question);
      await panel.getByText('You can only rearrange your own public map.', { exact: true }).last().waitFor({ timeout: 8000 });
      await check('지도 배치 오류');
      await ctx.close();
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});

test('#2608 후속 영어 방문 책·지도와 둘러보기 감정 (1280·390)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const failures = [];
  let browser;
  const VISIT_ID = 'visit2608aaaaaaaaaaaaaaa';
  const visitTree = {
    id: 'visit-tree-1', title: 'Spring Day', subject: 'Notes', coverMomentId: '', coverDesign: '', inbox: false,
    createdAt: STAMP, updatedAt: STAMP,
    moments: [
      { id: 'm1', title: 'First moment', date: '2026-11-20', emotion: '설렘', note: 'a note', parentId: null, relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public', createdAt: STAMP, links: [] },
      { id: 'm2', title: 'Second moment', date: '2026-11-21', emotion: '즐거움', note: 'another note', parentId: 'm1', relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public', createdAt: STAMP, links: [] }
    ],
    edges: [{ id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '' }]
  };
  const stats = { hearts: 4, favorites: 0, hearted: false, favored: false, reactions: { heart: 4, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] };
  const card = {
    shareId: VISIT_ID, title: 'Spring Day', subject: 'Notes', summary: '', emotions: ['설렘', '즐거움'], momentCount: 2,
    owner: { handle: 'fan' }, aiTester: true, publicDisplayName: 'Honorary', saveCount: 0, createdAt: STAMP, lastActivityAt: STAMP,
    cover: { momentId: 'm1', title: 'First moment', type: 'note', thumbnailUrl: '', vertical: false, emotion: '설렘' }, stats
  };
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', 'night'); });
      await ctx.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => route.abort());
        if (u.pathname === '/api/public/visits/' + VISIT_ID) return route.fulfill({ json: { ok: true, visit: { shareId: VISIT_ID, view: 'book', entryMomentId: 'm1', prefs: {}, owner: { handle: 'fan', treeCount: 1 }, aiTester: true }, tree: visitTree, shelf: [] } });
        if (u.pathname === '/api/public/shares/' + VISIT_ID) return route.fulfill({ json: { ok: true, share: { id: VISIT_ID, view: 'book', entryMomentId: 'm1' }, tree: visitTree } });
        if (u.pathname.startsWith('/api/community/shares/' + VISIT_ID)) return route.fulfill({ json: u.pathname.endsWith('/stats') ? { ok: true, stats } : { ok: true, comments: [], items: [] } });
        if (u.pathname === '/api/community/shares') return route.fulfill({ json: { ok: true, items: [card], totalVisible: 1, nextCursor: null, groups: [], groupsAll: [], owner: { handle: 'fan', treeCount: 1 } } });
        if (u.pathname === '/api/account' || u.pathname === '/api/workspace' || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, json: { ok: false, error: { code: 'not_logged_in' } } });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [], shares: [] } });
        return route.continue();
      });
      const check = async (page, state, userText = []) => {
        for (const row of await collect(page, userText)) failures.push(`${width} ${state}: ${row}`);
      };
      for (const view of ['book', 'network']) {
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?lang=en#visit/${VISIT_ID}/${view}`, { waitUntil: 'domcontentloaded', timeout: 40000 });
        await page.waitForFunction(() => window.LT41?.visitReadOnly === true && !!document.querySelector('#lt-visitor-caption') && !document.querySelector('#lt-visitor-caption').hidden && !!document.querySelector('#lt-visitor-social') && !!document.querySelector('#lt-visitor-heart'), null, { timeout: 30000 });
        await page.waitForFunction(() => {
          const visible = el => { if (!el || el.hidden) return false; const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
          return visible(document.querySelector('#visit-tree-save-actions')) || visible(document.querySelector('.visit-tree-save-fab'));
        }, null, { timeout: 30000 }).catch(() => {});
        if (view === 'network') {
          let frame = null;
          for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
          assert.ok(frame, `${width} visit map frame`);
          await frame.waitForFunction(() => !!window.__lt || !!document.querySelector('#stage'), null, { timeout: 20000 });
        }
        if (view === 'book') {
          const frame = page.frames().find(f => /track59/.test(f.url()));
          assert.ok(frame, `${width} visit book frame`);
          await frame.waitForFunction(() => !!document.body && document.body.innerText.includes('Excitement'), null, { timeout: 20000 });
        }
        await page.waitForTimeout(1000);
        await check(page, `방문 ${view}`);
        const saveEntry = await page.evaluate(() => {
          const visible = el => { if (!el || el.hidden) return false; const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0; };
          return visible(document.querySelector('#visit-tree-save-actions')) || visible(document.querySelector('.visit-tree-save-fab'));
        });
        assert.ok(saveEntry, `${width} ${view} visit save entry visible`);
        await page.close();
      }
      {
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?lang=en#explore`, { waitUntil: 'domcontentloaded', timeout: 40000 });
        await page.locator('#community-list .community-card').first().waitFor({ timeout: 30000 });
        await page.waitForTimeout(600);
        assert.equal(await page.locator('.community-card-emotion').first().innerText(), 'Excitement');
        assert.match(await page.locator('.community-card-story').first().innerText(), /Excitement → Joy/);
        await check(page, '둘러보기', ['Spring Day', 'Honorary']);
        await page.close();
      }
      await ctx.close();
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 화면에 남은 한글:\n' + failures.join('\n'));
});

test('#2801 영어 첫 화면 — 단추·읽기 이름·예시 카드 제목 (1280·390)', { skip, timeout: 240000 }, async () => {
  const { boot952, close952, REQUIRE952, skip952 } = await import('./helpers/home-952-boot.mjs');
  if (skip952 && REQUIRE952) throw new Error(skip952);
  const failures = [];
  const browser = await chromium.launch({ headless: true });
  const memoTree = {
    id: 'tree-2801', title: 'Spring Day', subject: 'Notes', createdAt: STAMP, updatedAt: STAMP, createdOrder: 1,
    moments: [{ id: 'mm1', title: 'First moment', note: 'a note', date: '2026-11-20', emotion: 'joy', parentId: null, relation: '', type: 'memo', url: '', createdAt: STAMP, createdOrder: 1, keywords: [] }]
  };
  const ws = workspace([memoTree]);
  const userText = ['Spring Day', 'Notes', 'First moment', 'a note', 'tester'];
  const memberRoutes = {
    '/api/workspace': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ws) }),
    '/api/shares': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, shares: [] }) }),
    '/api/community/stats': (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ trees: 11, moments: 42 }) })
  };
  try {
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      for (const member of [false, true]) {
        const h = await boot952(browser, {
          width, height, member, lang: 'en',
          initStorage: { 'lt41.tips.firstTree': '1', 'lt41.theme': 'night' },
          routes: member ? memberRoutes : {}
        });
        const frame = h.frame;
        const tag = `${width} ${member ? 'member' : 'guest'}`;
        const scan = async (state) => {
          for (const row of await frame.evaluate(HANGUL_FN, userText)) failures.push(`${tag} ${state}: ${row}`);
        };
        try {
          await frame.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('section.app'), null, { timeout: 20000 });
          await h.page.waitForTimeout(700);
          await scan('첫 화면');
          const labels = await frame.evaluate(() => {
            const root = document.getElementById('orbit').shadowRoot;
            const q = (sel) => root.querySelector(sel);
            const text = (sel) => (q(sel)?.textContent || '').trim();
            const guide = q('#lt-first-tree-guide');
            const guideVisible = !!guide && !guide.hidden && guide.getBoundingClientRect().height > 0;
            return {
              lang: document.documentElement.lang, title: document.title,
              app: q('section.app')?.getAttribute('aria-label'),
              book: text('#mediaBookHome'), board: text('#mediaBoardHome'), map: text('#mediaNetworkHome'),
              close: q('#mediaCloseHome')?.getAttribute('aria-label'),
              play: q('#mediaPlayHome')?.getAttribute('aria-label'),
              more: q('#mediaMoreHome')?.getAttribute('aria-label'),
              cards: [...root.querySelectorAll('.card .surface')].slice(0, 3).map((el) => el.getAttribute('aria-label')),
              captions: [...root.querySelectorAll('.card .caption span')].slice(0, 3).map((el) => el.textContent),
              exampleTitle: root.querySelector('.card .caption span')?.textContent || '',
              guide: guideVisible ? (guide.getAttribute('aria-label') || '') : '',
              guideText: guideVisible ? guide.textContent.replace(/\s+/g, ' ').trim() : ''
            };
          });
          assert.equal(labels.lang, 'en', `${tag}: 첫 화면 문서 언어`);
          assert.equal(labels.title, 'Lovetree 4.1 · Home', `${tag}: 첫 화면 문서 제목`);
          assert.equal(labels.app, 'Lovetree home', `${tag}: 첫 화면 영역 읽기 이름`);
          assert.equal(labels.book, 'Continue in book', `${tag}: 책에서 이어 보기`);
          assert.equal(labels.board, 'View on board', `${tag}: 보드에서 보기`);
          assert.equal(labels.map, 'View on map', `${tag}: 지도에서 보기`);
          assert.equal(labels.close, 'Close', `${tag}: 닫기 읽기 이름`);
          assert.equal(labels.play, 'Play preview', `${tag}: 미리보기 재생 읽기 이름`);
          assert.equal(labels.more, 'More', `${tag}: 더 보기 읽기 이름`);
          assert.ok(labels.cards.length > 0 && labels.cards.every((v) => v && v.endsWith(' — open larger')), `${tag}: 카드 읽기 이름이 영어다: ${labels.cards.join(' | ')}`);
          assert.equal(labels.exampleTitle, 'First impression', `${tag}: 예시 카드 제목이 영어다`);
          if (member) {
            assert.equal(labels.guide, 'First tree guide', `${tag}: 첫 트리 안내 읽기 이름`);
            assert.match(labels.guideText, /Make your first tree/, `${tag}: 첫 트리 안내 제목`);
            assert.match(labels.guideText, /Moments 1\/2/, `${tag}: 첫 트리 안내 진행 줄`);
            assert.match(labels.guideText, /Paste a link/, `${tag}: 첫 트리 안내 입구`);
            assert.match(labels.guideText, /Later/, `${tag}: 첫 트리 안내 나중에`);
          }
          // 예시 카드 누름 → 미디어 미리보기 창(안의 단추·읽기 이름까지)
          await frame.evaluate(() => document.getElementById('orbit')?.shadowRoot.querySelector('.card .surface')?.click());
          await frame.waitForFunction(() => !!document.getElementById('orbit')?.shadowRoot?.querySelector('#mediaViewerHome.open'), null, { timeout: 8000 });
          await h.page.waitForTimeout(300);
          await scan('미디어 미리보기');
          const viewerTitle = await frame.evaluate(() => document.getElementById('orbit')?.shadowRoot.querySelector('#mediaTitleHome')?.textContent || '');
          assert.ok(viewerTitle && !/[\uAC00-\uD7A3]/.test(viewerTitle), `${tag}: 미리보기 제목이 사용자 글 또는 영어다: ${viewerTitle}`);
          await frame.locator('#mediaCloseHome').click();
          await h.page.waitForTimeout(200);
          // 로그인 회원: 숫자 줄의 순간 목록 → 목록 창 → 순간 상세
          if (member) {
            await frame.locator('.home-count-item[type=button]').first().click();
            await frame.locator('dialog[open] .index-list').waitFor({ state: 'visible', timeout: 8000 });
            await h.page.waitForTimeout(300);
            await scan('순간 목록');
            await frame.locator('dialog[open] [data-lt-moment-row]').first().click();
            await frame.locator('dialog[open] .detail-grid').waitFor({ state: 'visible', timeout: 8000 });
            await h.page.waitForTimeout(300);
            await scan('순간 상세');
            await frame.locator('dialog[open] [data-do=close]').first().click();
          }
        } finally { await close952(h); }
      }
    }
  } finally {
    await browser?.close();
  }
  assert.deepEqual(failures, [], '영어 첫 화면에 남은 한글:\n' + failures.join('\n'));
});

test('#2805 영어 첫 트리 흐름·예시 책 — 말풍선·트리 관리 창·예시 데모 글 (1280·390)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const failures = [];
  let browser;
  const oneTree = () => ({
    ...tree(), id: 'tree-2805', title: 'Spring Day', subject: 'Notes',
    moments: [{ id: 'mm1', title: 'First moment', note: 'a note', date: '2026-11-20', emotion: 'joy', parentId: null, relation: '', type: 'memo', url: '', createdAt: STAMP, createdOrder: 1, keywords: [] }]
  });
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      // 1) 로그아웃 예시 책 — 첫 화면 예시 카드에서 '책에서 이어 보기'로 연다.
      {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript(() => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', 'night'); });
        await ctx.route('**/*', route => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => route.abort());
          if (u.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [], shares: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        try {
          await page.goto(`${base}/v41/?lang=en#home`, { waitUntil: 'load', timeout: 40000 });
          const frame = page.frameLocator('#view');
          await frame.locator('.center .actions').waitFor({ state: 'visible', timeout: 20000 });
          await page.waitForTimeout(1000);
          await frame.locator('.card .surface').first().evaluate(el => el.click());
          await frame.locator('#mediaViewerHome.open').waitFor({ state: 'attached', timeout: 8000 });
          await frame.locator('#mediaBookHome').click();
          let book = null;
          for (let i = 0; i < 80 && !book; i++) { book = page.frames().find(f => /track59/.test(f.url())); if (!book) await page.waitForTimeout(250); }
          assert.ok(book, `${width} 예시 책 프레임`);
          await book.waitForFunction(() => !!document.body && document.body.innerText.includes('First impression'), null, { timeout: 20000 });
          await page.waitForTimeout(800);
          for (const row of await collect(page)) failures.push(`${width} 예시 책 첫 장: ${row}`);
          const firstText = await book.evaluate(() => document.body.innerText);
          assert.match(firstText, /First impression/, `${width} 예시 순간 제목이 영어다`);
          assert.match(firstText, /Favorite moments/, `${width} 예시 트리 이름이 영어다`);
          assert.doesNotMatch(firstText, /첫인상|좋아하는 순간들/, `${width} 예시 책에 한국어 데모 글이 남지 않는다`);
          for (let turn = 2; turn <= 6; turn++) {
            const can = await book.evaluate(() => { const b = document.getElementById('nextBtn'); return !!b && !b.disabled && b.offsetParent !== null; });
            if (!can) break;
            await book.evaluate(() => document.getElementById('nextBtn').click());
            await page.waitForTimeout(800);
            for (const row of await collect(page)) failures.push(`${width} 예시 책 ${turn}장: ${row}`);
          }
        } finally { await ctx.close(); }
      }
      // 2) 로그인 첫 트리 말풍선 → 이름 바꾸기(트리 관리 창)
      {
        const ws = workspace([oneTree()]);
        const respond = routes(ws);
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript(() => { localStorage.setItem('lt41.theme', 'night'); });
        await ctx.route('**/*', route => respond(route, base));
        const page = await ctx.newPage();
        const userText = ['Spring Day', 'Notes', 'First moment', 'a note'];
        try {
          await page.goto(`${base}/v41/?lang=en&account=1#home`, { waitUntil: 'load', timeout: 40000 });
          await page.locator('#tree-tips:not([hidden])').waitFor({ timeout: 20000 });
          await page.waitForTimeout(700);
          for (const row of await collect(page, userText)) failures.push(`${width} 첫 트리 말풍선: ${row}`);
          const tipsText = await page.locator('#tree-tips').innerText();
          for (const expected of ['Your first tree is ready', 'Here is how to keep going', 'Rename', 'Got it']) assert.ok(tipsText.includes(expected), `${width} 말풍선 영어 문구: ${expected}`);
          await page.locator('#tree-tips-rename').click();
          await page.locator('#tree-manager[open]').waitFor({ timeout: 8000 });
          await page.waitForTimeout(600);
          for (const row of await collect(page, userText)) failures.push(`${width} 트리 관리 창: ${row}`);
          assert.equal(await page.locator('#tree-manager-title').innerText(), 'Manage tree');
          assert.equal(await page.locator('#tree-manager-share-link').innerText(), 'Share link');
          assert.equal(await page.locator('#tree-delete').innerText(), 'Delete this tree');
          assert.equal(await page.locator('#tree-form button[type=submit]').innerText(), 'Save');
          await page.locator('#tree-manager [data-close="tree-manager"]').click();
          await page.locator('#tree-manager').waitFor({ state: 'hidden', timeout: 8000 });
          await page.locator('#tree-tips-close').click();
          await page.waitForTimeout(300);
        } finally { await ctx.close(); }
      }
      // 3) 첫 트리 만들기(첫 여정) 흐름
      {
        const { ctx, page } = await open(browser, base, '#journey/00', { width, ws: workspace([]) });
        const userText = [JOURNEY_NAME, JOURNEY_NOTE];
        const check = async state => { for (const row of await collect(page, userText)) failures.push(`${width} ${state}: ${row}`); };
        try {
          const frame = page.frameLocator('#view');
          await frame.locator('#subject').waitFor();
          await check('첫 여정 이름');
          await frame.locator('#subject').fill(JOURNEY_NAME);
          await frame.locator('#primary').click();
          await frame.locator('#url').waitFor();
          await check('첫 여정 링크');
          await frame.locator('#url').fill('https://example.test/photo.jpg');
          await frame.locator('#primary').click();
          await frame.locator('#reason').waitFor();
          await check('첫 여정 마음');
          await frame.locator('#reason').fill(JOURNEY_NOTE);
          await frame.locator('#primary').click();
          await frame.locator('body[data-phase="bloom"]').waitFor();
          await check('첫 여정 카드');
          await frame.locator('#primary').click();
          await frame.locator('#next-url').waitFor();
          await check('첫 여정 잇기');
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 첫 트리 흐름·예시 책에 남은 한글:\n' + failures.join('\n'));
});

test('#2809 영어 자세한 추가·방문 지도 상세 감정 (1280·390)', { skip, timeout: 300000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const failures = [];
  let browser;
  const VISIT_ID = 'visit2809aaaaaaaaaaaaaaa';
  const visitTree = {
    id: 'visit-tree-1', title: 'Spring Day', subject: 'Notes', coverMomentId: '', coverDesign: '', inbox: false,
    createdAt: STAMP, updatedAt: STAMP,
    moments: [
      { id: 'm1', title: 'First moment', date: '2026-11-20', emotion: '설렘', note: 'a note', parentId: null, relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public', createdAt: STAMP, links: [] },
      { id: 'm2', title: 'Second moment', date: '2026-11-21', emotion: '즐거움', note: 'another note', parentId: 'm1', relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public', createdAt: STAMP, links: [] }
    ],
    edges: [{ id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '' }]
  };
  const stats = { hearts: 4, favorites: 0, hearted: false, favored: false, reactions: { heart: 4, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] };
  const card = {
    shareId: VISIT_ID, title: 'Spring Day', subject: 'Notes', summary: '', emotions: ['설렘', '즐거움'], momentCount: 2,
    owner: { handle: 'fan' }, aiTester: true, publicDisplayName: 'Honorary', saveCount: 0, createdAt: STAMP, lastActivityAt: STAMP,
    cover: { momentId: 'm1', title: 'First moment', type: 'note', thumbnailUrl: '', vertical: false, emotion: '설렘' }, stats
  };
  const visitText = ['Spring Day', 'First moment', 'Second moment', 'a note', 'another note', 'Honorary'];
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1280, 900], [390, 844]]) {
      // 1) 자세한 추가 — 셸 문서의 서식·감정 목록
      {
        const { ctx, page } = await open(browser, base, '#my/tree', { width, ws: workspace([tree()]) });
        try {
          await page.locator('#write-menu').evaluate(button => button.click());
          await page.locator('#write-panel[open] #write-tab-detailed').waitFor({ timeout: 10000 });
          await page.locator('#write-tab-detailed').click();
          await page.waitForTimeout(700);
          for (const row of await page.evaluate(HANGUL_FN, [])) failures.push(`${width} 자세한 추가: ${row}`);
          const labels = await page.evaluate(() => ({
            title: document.querySelector('#moment-form label span[data-i18n="momentAdd.titleLabel"]')?.textContent || '',
            notePlaceholder: document.querySelector('#moment-form textarea[name=note]')?.getAttribute('placeholder') || '',
            emotion: document.querySelector('#emotion-label')?.textContent || '',
            emotionValue: document.querySelector('#emotion-select-value')?.textContent || '',
            emotionStored: document.querySelector('#moment-form input[name=emotion]')?.value || '',
            date: document.querySelector('#moment-form label span[data-i18n="momentAdd.dateLabel"]')?.textContent || '',
            dateHint: document.querySelector('#stage-date-hint')?.textContent || '',
            cancel: document.querySelector('#editor-cancel')?.textContent || '',
            save: document.querySelector('#moment-form button[type=submit]')?.textContent || ''
          }));
          assert.equal(labels.title, 'Moment title (optional)', `${width} 순간 제목 라벨`);
          assert.equal(labels.notePlaceholder, 'Start with the feeling you want to remember right now.', `${width} 메모 입력 안내`);
          assert.equal(labels.emotion, 'Emotion', `${width} 감정 라벨`);
          assert.equal(labels.emotionValue, 'Excitement', `${width} 감정 기본값 표시`);
          assert.equal(labels.emotionStored, '설렘', `${width} 감정 저장 값은 그대로`);
          assert.equal(labels.date, 'Stage date', `${width} 무대 날짜 라벨`);
          assert.equal(labels.dateHint, 'It is set to the day you added the moment. Change it if the stage date is different.', `${width} 날짜 안내`);
          assert.equal(labels.cancel, 'Cancel', `${width} 취소`);
          assert.equal(labels.save, 'Save', `${width} 저장`);
          await page.locator('#emotion-select-trigger').click();
          await page.locator('#emotion-select-listbox').waitFor({ state: 'visible', timeout: 5000 });
          const options = (await page.locator('#emotion-select-listbox [role=option]').allInnerTexts()).map(text => text.trim());
          assert.deepEqual(options, ['Excitement', 'Comfort', 'Awe', 'Longing', 'Gratitude', 'Joy', '+ Add emotion'], `${width} 감정 목록`);
          for (const row of await page.evaluate(HANGUL_FN, [])) failures.push(`${width} 감정 목록: ${row}`);
        } finally { await ctx.close(); }
      }
      // 2) 남의 공개 트리 방문 지도 — 순간 상세의 감정 값
      {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript(() => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', 'night'); });
        await ctx.route('**/*', route => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG }).catch(() => route.abort());
          if (u.pathname === '/api/public/visits/' + VISIT_ID) return route.fulfill({ json: { ok: true, visit: { shareId: VISIT_ID, view: 'book', entryMomentId: 'm1', prefs: {}, owner: { handle: 'fan', treeCount: 1 }, aiTester: true }, tree: visitTree, shelf: [] } });
          if (u.pathname === '/api/public/shares/' + VISIT_ID) return route.fulfill({ json: { ok: true, share: { id: VISIT_ID, view: 'book', entryMomentId: 'm1' }, tree: visitTree } });
          if (u.pathname.startsWith('/api/community/shares/' + VISIT_ID)) return route.fulfill({ json: u.pathname.endsWith('/stats') ? { ok: true, stats } : { ok: true, comments: [], items: [] } });
          if (u.pathname === '/api/community/shares') return route.fulfill({ json: { ok: true, items: [card], totalVisible: 1, nextCursor: null, groups: [], groupsAll: [], owner: { handle: 'fan', treeCount: 1 } } });
          if (u.pathname === '/api/account' || u.pathname === '/api/workspace' || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 401, json: { ok: false, error: { code: 'not_logged_in' } } });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [], shares: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        try {
          await page.goto(`${base}/v41/?lang=en#visit/${VISIT_ID}/network`, { waitUntil: 'domcontentloaded', timeout: 40000 });
          await page.waitForTimeout(2500);
          let frame = null;
          for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
          assert.ok(frame, `${width} 방문 지도 프레임`);
          await frame.waitForFunction(() => !!window.__lt || !!document.querySelector('#stage'), null, { timeout: 20000 });
          await frame.evaluate(() => window.__lt?.selectMoment?.(window.__lt?.FIRST, true));
          await frame.locator('#detail.open').waitFor({ timeout: 8000 });
          await page.waitForTimeout(600);
          const emotionLine = (await frame.locator('#dBasic b').innerText()).trim();
          assert.equal(emotionLine, 'Excitement', `${width} 방문 지도 상세 감정 값`);
          for (const row of await collect(page, visitText)) failures.push(`${width} 방문 지도 상세: ${row}`);
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 자세한 추가·방문 지도에 남은 한글:\n' + failures.join('\n'));
});

test('#2874 ?lang=en 보드 카드 메타와 트리 카드 읽어 주는 이름이 감정 이름을 영어로 보여 준다 (390·1280)', { skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const koreanEmotions = ['설렘', '즐거움', '그리움'];
  const koreanTree = () => {
    const item = tree();
    item.moments.forEach((moment, index) => { moment.emotion = koreanEmotions[index % koreanEmotions.length]; });
    return item;
  };
  const failures = [];
  try {
    for (const width of [390, 1280]) {
      // 보드: 카드 아래 감정 이름은 사전의 영어 이름으로 보이되 저장 값은 한국어 그대로다.
      {
        const ws = workspace([koreanTree()]);
        const { ctx, page } = await open(browser, base, '#my/board', { width, ws });
        try {
          await page.waitForFunction(() => {
            const frame = [...document.querySelectorAll('iframe')].find(f => { try { return /track58-pinboard/.test(f.contentWindow.location.pathname); } catch { return false; } });
            return !!frame && frame.contentDocument.querySelectorAll('.card .cardMeta').length >= 3;
          }, null, { timeout: 30000 });
          const frame = page.frames().find(f => f.url().includes('track58-pinboard'));
          assert.ok(frame, width + ' 보드 프레임');
          const metas = await frame.evaluate(() => [...document.querySelectorAll('.card .cardMeta')].map(el => el.textContent.trim()));
          assert.ok(metas.length >= 3, width + ' 보드 카드 메타 수: ' + metas.length);
          for (const meta of metas) {
            if (HANGUL.test(meta)) failures.push(`${width} 보드 카드 메타 한글: ${meta}`);
          }
          for (const expected of ['Excitement', 'Joy', 'Longing']) {
            if (!metas.some(meta => meta.includes(expected))) failures.push(`${width} 보드 카드 메타 ${expected} 없음: ${JSON.stringify(metas)}`);
          }
          assert.deepEqual(ws.state.trees[0].moments.map(m => m.emotion), koreanEmotions, width + ' 저장 값은 한국어 감정 그대로');
        } finally { await ctx.close(); }
      }
      // 트리: 순간 카드의 읽어 주는 이름(aria-label)과 미리보기·상세의 감정도 영어다.
      {
        const ws = workspace([koreanTree()]);
        const { ctx, page } = await open(browser, base, '#my/tree', { width, ws });
        try {
          await page.waitForFunction(() => {
            const frame = [...document.querySelectorAll('iframe')].find(f => { try { return /track61-tree/.test(f.contentWindow.location.pathname); } catch { return false; } });
            return !!frame && frame.contentDocument.querySelectorAll('[data-kind="moment"][aria-label]').length >= 3;
          }, null, { timeout: 30000 });
          const frame = page.frames().find(f => f.url().includes('track61-tree'));
          assert.ok(frame, width + ' 트리 프레임');
          const labels = await frame.evaluate(() => [...document.querySelectorAll('[data-kind="moment"][aria-label]')].map(el => el.getAttribute('aria-label') || ''));
          for (const label of labels) {
            if (HANGUL.test(label)) failures.push(`${width} 트리 카드 읽기 이름 한글: ${label}`);
          }
          const joined = labels.join('\n');
          for (const expected of ['Excitement', 'Joy', 'Longing']) {
            if (!joined.includes(expected)) failures.push(`${width} 트리 카드 읽기 이름 ${expected} 없음: ${JSON.stringify(labels)}`);
          }
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '영어 감정 이름 표시 실패:\n' + failures.join('\n'));
});

test('#790 탭 제목: 주요 화면이 ?lang= 화면 언어를 따르고 영어 제목에 한글이 없다 (ko·en)', { skip, timeout: 300000 }, async () => {
  const { openShellState, openHeaderSettings, SHARE_ID } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const failures = [];
  const expected = {
    ko: {
      home: '러브트리 4.1 · 첫 화면', shelf: '러브트리 4.1 · 서재', tree: '러브트리 4.1 · 트리 보기',
      board: '러브트리 4.1 · 기억 보드', book: '러브트리 4.1 · 책', map: '러브트리 4.1 · 관계 지도',
      explore: '러브트리 4.1 · 둘러보기', visit: '러브트리 4.1 · 방문', settings: '러브트리 4.1 · 설정'
    },
    en: {
      home: 'Lovetree 4.1 · Home', shelf: 'LoveTree 4.1 · Library', tree: 'LoveTree 4.1 · Tree view',
      board: 'LoveTree 4.1 · Memory board', book: 'LoveTree 4.1 · Book', map: 'LoveTree 4.1 · Relationship map',
      explore: 'LoveTree 4.1 · Explore', visit: 'LoveTree 4.1 · Visit', settings: 'LoveTree 4.1 · Settings'
    }
  };
  let browser;
  const expectTitle = async (page, value, label, { frame = false } = {}) => {
    try {
      await page.waitForFunction(({ value, frame }) => {
        if (document.title !== value) return false;
        if (!frame) return true;
        return document.querySelector('#view')?.contentDocument?.title === value;
      }, { value, frame }, { timeout: 20000 });
    } catch {
      const got = await page.evaluate(() => ({ title: document.title, frame: document.querySelector('#view')?.contentDocument?.title || '' })).catch(() => ({}));
      failures.push(`${label}: shell=${JSON.stringify(got.title)} frame=${JSON.stringify(got.frame)} expected=${JSON.stringify(value)}`);
    }
  };
  try {
    browser = await chromium.launch({ headless: true });
    for (const lang of ['ko', 'en']) {
      const member = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 1280, height: 900 });
      try {
        for (const screen of ['home', 'shelf', 'tree', 'board', 'book', 'map']) {
          const hash = screen === 'home' ? '#home' : '#my/' + (screen === 'map' ? 'network' : screen);
          await member.page.goto(`${base}/v41/?lang=${lang}&account=1${hash}`, { waitUntil: 'load' });
          await expectTitle(member.page, expected[lang][screen], `${lang} ${screen}`, { frame: true });
        }
        await member.page.goto(`${base}/v41/?lang=${lang}&account=1#explore`, { waitUntil: 'load' });
        await member.page.locator('#community-panel[open]').waitFor({ timeout: 20000 }).catch(() => {});
        await expectTitle(member.page, expected[lang].explore, `${lang} explore`);
        await member.page.goto(`${base}/v41/?lang=${lang}&account=1#my/book`, { waitUntil: 'load' });
        await expectTitle(member.page, expected[lang].book, `${lang} settings-before`, { frame: true });
        await openHeaderSettings(member.page);
        await member.page.locator('#account-settings[open]').waitFor({ timeout: 15000 });
        await expectTitle(member.page, expected[lang].settings, `${lang} settings-open`);
        await member.page.locator('#account-settings .close').first().click();
        await expectTitle(member.page, expected[lang].book, `${lang} settings-closed`);
      } finally { await member.ctx.close(); }
      const visit = await openShellState(browser, base, { kind: 'share', screen: 'book', width: 1280, height: 900 });
      try {
        await visit.page.goto(`${base}/v41/?lang=${lang}#visit/${SHARE_ID}/book`, { waitUntil: 'load' });
        await visit.page.waitForFunction(() => window.LT41?.visitReadOnly === true, null, { timeout: 20000 }).catch(() => {});
        await expectTitle(visit.page, expected[lang].visit, `${lang} visit`);
        try {
          await visit.page.waitForFunction(value => document.querySelector('#view')?.contentDocument?.title === value, expected[lang].book, { timeout: 20000 });
        } catch {
          const frameTitle = await visit.page.evaluate(() => document.querySelector('#view')?.contentDocument?.title || '').catch(() => '');
          failures.push(`${lang} visit frame: ${JSON.stringify(frameTitle)} expected=${JSON.stringify(expected[lang].book)}`);
        }
      } finally { await visit.ctx.close(); }
    }
  } finally {
    await browser?.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
  }
  assert.deepEqual(failures, [], '탭 제목이 화면 언어를 따르지 않거나 한글이 남음:\n' + failures.join('\n'));
});
