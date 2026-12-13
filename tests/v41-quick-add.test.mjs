import { MSG } from '../public/v41/frame-messages.mjs';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
// #327 ② 빠른 추가: 판정·추출·문구·분기는 함수 직접 호출로 본다(docs/TESTING.md).
// DOM 연결은 tests/v41-quick-add-flow.test.mjs가 fake DOM으로 확인한다.
import { readFileSync, existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import {
  extractDropUrl, hasDropPayload, firstImageFile, parseQuickUrl, dropRoute,
  previewState, previewTag, noticeSummary, savedNoticeText,
  QUICK_INBOX_LABEL, QUICK_SAVED_TEXT, QUICK_REFINE_LABEL, DROP_VEIL_TEXT,
  QUICK_EMPTY_ERROR, QUICK_INVALID_ERROR, DROP_LOGIN_NOTICE, DROP_READONLY_NOTICE,
  QUICK_PASTE_LABEL, QUICK_CLEAR_LABEL, QUICK_EMPTY_PREVIEW, QUICK_INVALID_PREVIEW,
  QUICK_PASTE_EMPTY, QUICK_PASTE_ERROR, INSTALL_HINT_KEY, INSTALL_HINT_TEXT, SHARE_DEMO_NOTICE,
  installPromptWanted, installWelcomeWanted, isIosSafari,
  INSTALL_PROMPT_DISMISSED_KEY, INSTALL_JUST_INSTALLED_KEY, INSTALL_WELCOMED_KEY, INSTALL_WELCOME_TEXT
} from '../public/v41/quick-add.mjs';
import vm from 'node:vm';
import { fakeEl, fakeText } from './helpers/fake-dom.mjs';
import { createQuickAdd } from '../public/v41/shell/quick-add.mjs';
import { quickAdd, cacheMomentMediaMetadata, validateState, createTree, addMoment } from '../public/v41/domain.mjs';
import {scoutTagCandidates,getScoutSuggestions,findScoutDuplicate,scoutKeywordsFromText} from '../public/v41/scout-draft.mjs';
import {mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import { quickTreeLineText, quickTreeAfterText, quickSubmitText, quickSavedTreeText, QUICK_FIRST_TREE_LINE } from '../public/v41/quick-add.mjs';
import '../public/v41/youtube-id.mjs'; // #1060: 정본 등록을 vm 시험에도 적용한다.
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 vm 에도 넣는다.

// LTMedia.describe와 같은 모양의 최소 판정(화면이 실제로 쓰는 전역과 같은 계약).
const describeLike = (url) => {
  const value = String(url ?? '');
  if (!value.trim()) return { kind: 'none', original: value, label: '', openUrl: '' };
  let parsed;
  try { parsed = new URL(value); } catch { return { kind: 'invalid', original: value, label: '', openUrl: '' }; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return { kind: 'invalid', original: value, label: '', openUrl: '' };
  const host = parsed.hostname.replace(/^www\./, '');
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const v = parsed.searchParams.get('v') || parsed.pathname.slice(1);
    if (!v) return { kind: 'link', original: value, label: host, openUrl: parsed.href };
    return { kind: 'youtube', original: value, videoId: v, label: 'YouTube 영상', openUrl: `https://www.youtube.com/watch?v=${v}`, loadUrl: `https://i.ytimg.com/vi/${v}/hqdefault.jpg` };
  }
  return { kind: 'link', original: value, label: host, openUrl: parsed.href };
};

test('parseQuickUrl: 빈 값·지원 주소·지원하지 않는 주소를 구분한다', () => {
  const table = [
    ['', 'empty'],
    ['   ', 'empty'],
    ['https://www.youtube.com/watch?v=abc12345678', 'ok'],
    ['https://youtu.be/abc12345678', 'ok'],
    ['https://example.com/어떤-글', 'ok'],
    ['notaurl', 'invalid'],
    ['ftp://example.com/a', 'invalid'],
    ['javascript:alert(1)', 'invalid']
  ];
  for (const [input, expected] of table) {
    assert.equal(parseQuickUrl(input, describeLike).status, expected, `입력 "${input}" → ${expected}`);
  }
});

test('parseQuickUrl: YouTube는 videoId와 썸네일(기존 describe의 loadUrl)을 그대로 옮긴다', () => {
  const parsed = parseQuickUrl('https://www.youtube.com/watch?v=abc12345678', describeLike);
  assert.equal(parsed.kind, 'youtube');
  assert.equal(parsed.videoId, 'abc12345678');
  assert.equal(parsed.thumb, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg', '썸네일 판정은 LTMedia.describe 한 벌을 쓴다');
  const link = parseQuickUrl('https://example.com/a', describeLike);
  assert.equal(link.thumb, '', '일반 링크에는 썸네일이 없다');
});

test('extractDropUrl: text/uri-list를 먼저, 없으면 text/plain을 본다(RFC 2483 주석 줄 제외)', () => {
  const make = (map) => ({ getData: (type) => map[type] ?? '', types: Object.keys(map) });
  assert.equal(extractDropUrl(make({ 'text/uri-list': 'https://a.test/one' })), 'https://a.test/one');
  assert.equal(extractDropUrl(make({ 'text/uri-list': '# 코멘트 줄\r\n\r\nhttps://b.test/two' })), 'https://b.test/two');
  assert.equal(extractDropUrl(make({ 'text/uri-list': 'https://a.test/first\r\nhttps://a.test/second' })), 'https://a.test/first', '여러 줄이면 첫 줄');
  assert.equal(extractDropUrl(make({ 'text/plain': 'https://c.test/plain' })), 'https://c.test/plain', 'uri-list가 없으면 plain');
  assert.equal(extractDropUrl(make({ 'text/uri-list': 'https://a.test/x', 'text/plain': 'https://c.test/plain' })), 'https://a.test/x', 'uri-list가 이긴다');
  assert.equal(extractDropUrl(make({ 'text/plain': '그냥 글자' })), '', '주소가 아니면 빈 값');
  assert.equal(extractDropUrl(null), '');
  assert.equal(extractDropUrl({ getData: () => { throw new Error('deny'); } }), '', 'getData가 막혀도 던지지 않는다');
});

test('hasDropPayload: 받을 수 있는 끌기(주소·파일)만 참이다', () => {
  assert.equal(hasDropPayload({ types: ['text/uri-list'] }), true);
  assert.equal(hasDropPayload({ types: ['text/plain'] }), true);
  assert.equal(hasDropPayload({ types: ['Files'] }), true);
  assert.equal(hasDropPayload({ types: ['application/x-something'] }), false);
  assert.equal(hasDropPayload({ types: [], files: [{ type: 'image/png' }] }), true, 'types가 비어도 files로 본다');
  assert.equal(hasDropPayload(null), false);
});

test('firstImageFile: 끌어 온 파일 중 첫 이미지를 고른다', () => {
  const png = { type: 'image/png' }, mp4 = { type: 'video/mp4' };
  assert.equal(firstImageFile({ files: [mp4, png] }), png);
  assert.equal(firstImageFile({ files: [mp4] }), null);
  assert.equal(firstImageFile({ files: [] }), null);
  assert.equal(firstImageFile(null), null);
});

test('dropRoute: 어디로 갈지 한 표로 고정한다', () => {
  const rows = [
    [{ source: 'share' }, 'ignore'],
    [{ source: 'example' }, 'login'],
    [{ source: 'file' }, 'login'],
    [{ source: 'server', owned: false }, 'login'],
    [{ source: 'server', owned: true, writable: false }, 'readonly'],
    [{ source: 'server', owned: true, writable: true }, 'quick'],
    [{ source: 'server', owned: true, writable: true, quickOpen: true }, 'modal'],
    [{ source: 'server', owned: true, writable: true, editorOpen: true }, 'editor'],
    [{ source: 'server', owned: true, writable: true, image: true }, 'photo'],
    [{ source: 'server', owned: true, writable: true, image: true, editorOpen: true }, 'photo'],
    [{ source: 'server', owned: true, writable: true, image: true, quickOpen: true }, 'photo']
  ];
  for (const [input, kind] of rows) assert.equal(dropRoute(input).kind, kind, JSON.stringify(input));
  // #425 2번: 올린 사진은 나만 보기 — 사진은 어느 탭이 열려 있어도 자세한 추가 업로더로 간다.
  for (const input of rows.map(([value]) => value).filter(value => value.image)) {
    assert.equal(dropRoute(input).target, 'editor', JSON.stringify(input));
    assert.equal(dropRoute(input).veil, '놓으면 이 순간에 사진을 붙여요', JSON.stringify(input));
  }
  // 공유 모드는 덮개 문구도 없다(#315 읽기 전용 — 받지 않는다).
  assert.equal(dropRoute({ source: 'share' }).veil, '');
});

test('안내 문구는 계약 그대로다(로컬1 INBOX_SUBJECT와 같은 어휘)', () => {
  assert.equal(QUICK_INBOX_LABEL, '모아둔 순간');
  assert.equal(QUICK_SAVED_TEXT, '모아둔 순간에 담았어요');
  assert.equal(QUICK_REFINE_LABEL, '지금 다듬기');
  assert.equal(DROP_VEIL_TEXT, '놓으면 모아둔 순간에 담아요');
  assert.equal(QUICK_EMPTY_ERROR, '주소를 먼저 붙여 넣어 주세요.');
  assert.equal(QUICK_INVALID_ERROR, '링크 형식을 확인해 주세요.');
  assert.equal(DROP_LOGIN_NOTICE, '로그인한 뒤 순간을 담을 수 있어요.');
  assert.equal(DROP_READONLY_NOTICE, '서버 편집 연결이 아직 준비되지 않았어요. 기록은 안전하게 읽을 수 있습니다.');
});

// #343 상태별 표시 규칙: 카드가 무엇을 그릴지·태그·안내 줄 문구는 순수 함수가 정하고 표로 고정한다.
test('previewState: 빈 값·지원 주소·지원 안 함을 미리보기 카드 상태로 나눈다', () => {
  const table = [
    [{ status: 'empty', kind: 'none' }, 'empty'],
    [null, 'empty'],
    [{ status: 'ok', kind: 'youtube' }, 'youtube'],
    [{ status: 'ok', kind: 'link' }, 'link'],
    [{ status: 'ok', kind: 'photo' }, 'link'],
    [{ status: 'ok', kind: 'video' }, 'link'],
    [{ status: 'invalid', kind: 'invalid' }, 'invalid']
  ];
  for (const [input, expected] of table) assert.equal(previewState(input), expected, JSON.stringify(input));
});

test('previewTag: YouTube는 Shorts·Live 모양까지, 다른 링크는 호스트 이름을 쓴다', () => {
  const table = [
    ['https://www.youtube.com/watch?v=abc12345678', 'YOUTUBE'],
    ['https://youtu.be/abc12345678', 'YOUTUBE'],
    ['https://m.youtube.com/watch?v=abc', 'YOUTUBE'],
    ['https://www.youtube.com/shorts/9NXOCr-T8LU', 'YOUTUBE · SHORTS'],
    ['https://youtube.com/shorts/xyz', 'YOUTUBE · SHORTS'],
    ['https://www.youtube.com/live/abc', 'YOUTUBE · LIVE'],
    ['https://example.com/some/post', 'example.com'],
    ['https://www.example.com/a', 'example.com'],
    ['notaurl', ''],
    ['javascript:alert(1)', '']
  ];
  for (const [input, expected] of table) assert.equal(previewTag(input), expected, `주소 "${input}"`);
  assert.equal(previewTag('https://www.youtube.com/shorts/xyz', 'link'), 'YOUTUBE · SHORTS', 'kind보다 주소 모양이 먼저다');
});

test('savedNoticeText: 담은 뒤 안내 줄은 ✓와 제목 요약 한 줄이다', () => {
  assert.equal(savedNoticeText('하루나 직캠'), '✓ 담았어요 · 하루나 직캠');
  assert.equal(savedNoticeText('  여러   줄\n제목  '), '✓ 담았어요 · 여러 줄 제목', '공백은 한 칸으로 접는다');
  assert.equal(savedNoticeText(''), '✓ 담았어요', '제목이 없으면 담긴 사실만');
  assert.equal(savedNoticeText('   '), '✓ 담았어요');
  const long = 'ㄱ'.repeat(40);
  assert.equal(noticeSummary('ㄱ'.repeat(32)), 'ㄱ'.repeat(32), 'max 이하면 그대로');
  assert.equal(savedNoticeText(long), `✓ 담았어요 · ${'ㄱ'.repeat(32)}…`, 'max를 넘으면 32자 + 말줄임');
});

test('붙여넣기·미리보기 문구는 계약 그대로다', () => {
  assert.equal(QUICK_PASTE_LABEL, '복사한 링크 붙여넣기');
  assert.equal(QUICK_CLEAR_LABEL, '지우기');
  assert.equal(QUICK_EMPTY_PREVIEW, '주소를 넣으면 여기 미리보기가 보여요');
  assert.equal(QUICK_INVALID_PREVIEW, '이 주소는 담을 수 없어요. YouTube 영상이나 http(s) 링크 주소를 넣어 주세요.');
  assert.equal(QUICK_PASTE_EMPTY, '붙여 넣을 주소가 없어요.');
  assert.equal(QUICK_PASTE_ERROR, '주소를 읽지 못했어요. 직접 붙여 넣어 주세요.');
});

/* ── 이슈 952: 소스 글자 검사(#343 마크업·CSS, 한 창 탭)를 동작 검사로 바꾼 자리 ──────────
   첫 화면을 실제로 띄워 쉬운 추가 창의 결과(초기 상태·안내 역할·창 배치 수치)를 잰다.
   판정 기준은 느슨해지지 않았다 — 글자 대신 화면에서 같은 값을 확인한다. */
const REQUIRE952 = process.env.LT_MEDIA_952_REQUIRE === '1';
let chromium952 = null;
let skip952 = false;
try {
  ({ chromium: chromium952 } = await import('playwright'));
  if (!existsSync(chromium952.executablePath())) skip952 = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip952 = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}

test('952 실행: 쉬운 추가 창은 처음에 담기가 막혀 있고, 안내 줄·배치가 약속대로다(390)', { skip: skip952 || undefined }, async () => {
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    // 나중에 등록한 규칙이 이긴다 — 우선 전체 api 를 막고, 내 기록(workspace)만 진짜 모양으로 답한다.
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    // 부팅(예시 → 실제 기록 교대)이 끝난 뒤에 누른다.
    await page.waitForTimeout(2500);
    // 입구는 실제 사용자와 같은 길이다 — 390에서는 떠 있는 ＋(#458)가 #write-menu 와 같은 길을 연다.
    // 창 배치를 재는 시험이라 단추를 직접 누르는 대신 같은 처리기를 부른다.
    await page.evaluate(() => document.getElementById('write-menu').click());
    await page.waitForFunction(() => !!document.getElementById('quick-url') && document.getElementById('quick-url').getClientRects().length, null, { timeout: 10000 });
    const got = await page.evaluate(() => {
      const px = (el, prop) => (el ? getComputedStyle(el)[prop] : null);
      const submit = document.getElementById('quick-submit');
      const form = document.getElementById('quick-form');
      return {
        submitDisabled: submit?.disabled,
        noticeRole: document.getElementById('quick-notice')?.getAttribute('role'),
        closeBtn: !!document.querySelector('[data-close="quick-add"]'),
        placeholder: document.getElementById('quick-url')?.placeholder,
        previewHeight: px(document.querySelector('.quick-preview'), 'height'),
        noticeMinHeight: px(document.querySelector('.quick-notice-row'), 'minHeight'),
        submitWidth: submit?.offsetWidth,
        formWidth: form ? form.clientWidth - parseFloat(getComputedStyle(form).paddingLeft) - parseFloat(getComputedStyle(form).paddingRight) : null,
        tabGrow: [...document.querySelectorAll('.write-tabs [role=tab]')].map((t) => getComputedStyle(t).flexGrow)
      };
    });
    assert.equal(got.submitDisabled, true, '주소를 넣기 전에는 담기가 막혀 있다');
    assert.equal(got.noticeRole, 'status', '담은 뒤 안내 줄은 상태 안내');
    assert.equal(got.closeBtn, false, '아래 닫기 단추는 두지 않는다(오른쪽 위 ✕만)');
    assert.equal(got.placeholder, 'YouTube 같은 링크 주소', '금테 입력창 안내');
    assert.equal(got.previewHeight, '120px', '빈 미리보기 칸은 390에서도 120px(좁은 화면 규칙 포함)');
    assert.equal(got.noticeMinHeight, '44px', '안내 줄 높이 고정');
    assert.ok(Math.abs(got.submitWidth - got.formWidth) <= 1, `크림 단추는 폭 전체(${got.submitWidth}px ≈ ${got.formWidth}px)`);
    assert.deepEqual(got.tabGrow, ['1', '1', '1'], '세 탭이 폭을 나눈다');
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

// ---- 이슈 1858: 넓은 화면 쉬운 추가 — 빈 미리보기 88px, 입력과 담기 단추를 가깝게, 창은 내용 높이만큼 ----
// 수치로 판정한다: 빈 미리보기 높이(80~100), 입력 아래~담기 단추 위 거리, 창 폭 720 유지, 창 위쪽 자리 유지, 주소를 넣으면 16:9 제 크기.
// 휴대폰(390)은 예전과 같아야 한다: 빈 미리보기 120px, 창은 화면 전체.
test('#1858 넓은 화면 쉬운 추가: 빈 미리보기 낮춤·입력~담기 거리·창 내용 높이, 휴대폰은 그대로', { skip: skip952 || undefined, timeout: 240000 }, async t => {
  const browser = await chromium952.launch({ headless: true });
  const IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="480" height="360" fill="#3a3a4a"/></svg>';
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [1440, 900, 'garden'], [1920, 1080, 'night'], [2560, 1440, 'night'], [390, 844, 'night']]) {
      await t.test(width + 'x' + height + ' ' + theme, async () => {
        const server = await serve({});
        const base = 'http://127.0.0.1:' + server.address().port;
        const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          await ctx.addInitScript(value => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
          await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
          await ctx.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
          await ctx.route('**://i.ytimg.com/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
          const page = await ctx.newPage();
          await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
          await page.waitForTimeout(2500);
          await page.evaluate(() => document.getElementById('write-menu').click());
          await page.waitForFunction(() => document.getElementById('write-panel')?.open === true && !!document.getElementById('quick-url')?.getClientRects().length, null, { timeout: 15000 });
          await page.waitForTimeout(300);
          const geo = () => page.evaluate(() => {
            const box = sel => { const el = document.querySelector(sel); if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom }; };
            const entry = document.getElementById('bookmark-import-open')?.closest('p')?.getBoundingClientRect();
            return { panel: box('#write-panel'), input: box('#write-easy .quick-input-row'), preview: box('#quick-preview'), submit: box('#quick-submit'), entryBottom: entry ? entry.bottom : null, media: document.getElementById('quick-preview')?.dataset.media, overflowX: document.getElementById('write-panel').scrollWidth - document.getElementById('write-panel').clientWidth };
          });
          const empty = await geo();
          const wide = width > 780;
          assert.equal(empty.overflowX <= 0, true, '가로 넘침 0');
          if (wide) {
            assert.ok(Math.abs(empty.panel.w - 720) <= 1, '창 폭 720px 유지: ' + empty.panel.w);
            assert.ok(empty.preview.h >= 80 && empty.preview.h <= 100, '빈 미리보기 높이 80~100px: ' + empty.preview.h);
            const gap = empty.submit.y - empty.input.b;
            // #2566: 입력과 담기 사이에 영상 찾기 칸(안내 글자+44px 단추 줄)이 들어가 종전 255px에서 325px가 됐다.
            assert.ok(gap <= 340, '입력 아래~담기 단추 위 거리(검색칸 포함 340px 이하): ' + gap);
            assert.ok(empty.panel.b - empty.entryBottom <= 40, '창이 내용 높이만큼만 차지한다(아래 빈 칸 40px 이하): ' + (empty.panel.b - empty.entryBottom));
            // 자세한 추가 탭으로 바꿔도 창의 위쪽 자리는 그대로다(입력 칸이 움직이지 않게 위쪽에 맞춘다).
            await page.locator('#write-tab-detailed').click();
            await page.waitForTimeout(200);
            const detailed = await geo();
            assert.ok(Math.abs(detailed.panel.y - empty.panel.y) <= 1, '탭을 바꿔도 창 위쪽 자리 같음: ' + empty.panel.y + ' → ' + detailed.panel.y);
            assert.ok(Math.abs(detailed.panel.w - 720) <= 1, '자세한 추가도 폭 720');
            assert.ok(detailed.panel.h >= empty.panel.h, '자세한 추가 창은 예전처럼 고정 높이(쉬운 추가보다 낮지 않다)');
            await page.locator('#write-tab-easy').click();
            await page.waitForTimeout(200);
          } else {
            assert.ok(Math.abs(empty.preview.h - 120) <= 0.5, '휴대폰 빈 미리보기 120px 그대로: ' + empty.preview.h);
            assert.ok(Math.abs(empty.panel.w - width) <= 1 && Math.abs(empty.panel.h - height) <= 1, '휴대폰 창은 화면 전체 그대로');
          }
          // 주소를 넣으면 지금처럼 16:9 제 크기, 입력 칸 자리는 그대로.
          await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=abc12345678');
          await page.waitForFunction(() => document.querySelector('#quick-preview[data-media="yes"] img')?.complete, null, { timeout: 10000 });
          await page.waitForTimeout(250);
          const filled = await geo();
          assert.equal(filled.media, 'yes');
          assert.ok(Math.abs(filled.preview.h - filled.preview.w * 9 / 16) <= 8, '주소를 넣으면 16:9 제 크기: ' + filled.preview.h + ' / ' + filled.preview.w);
          assert.ok(Math.abs(filled.input.y - empty.input.y) <= 1, '주소를 넣어도 입력 칸 자리 그대로');
          if (wide) {
            assert.ok(Math.abs(filled.panel.y - empty.panel.y) <= 1, '주소를 넣어도 창 위쪽 자리 그대로(아래로만 자란다)');
            assert.ok(filled.panel.h > empty.panel.h + 100 || filled.panel.b >= height - 88 - 8, '주소를 넣으면 창이 아래로 자라거나 화면 높이까지 찬다');
          }
          const filledGap = filled.submit.y - filled.preview.b;
          assert.ok(filledGap > 0, '담기 단추는 미리보기 아래');
        } finally {
          await ctx.close();
          await new Promise(ok => server.close(ok));
        }
      });
    }
  } finally { await browser.close(); }
});

// #788: 공유로 들어오면 url·text에서 주소를 찾아 담기 창을 열고, 없으면 빈 창과 안내를 보인다.
// 로그인 전이면 로그인 뒤 같은 링크로 이어 열어준다(가짜 응답만으로 시험한다).
const REQUIRE788 = process.env.LT_788_REQUIRE === '1';
test('788 실행: 공유 주소로 담기 창이 열리고, 주소가 없으면 빈 창과 안내가 보인다(390·1440 밤·정원)', { skip: skip952 || !REQUIRE788 ? skip952 || 'LT_788_REQUIRE=1 에서만 실행' : undefined, timeout: 300000 }, async () => {
  if (skip952) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip952}`);
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  const workspaceBody = JSON.stringify({ revision: 1, state: { version: 1, trees: [{ id: 'tree1', subject: '주인', title: '내 트리', moments: [], edges: [] }], prefs: {} }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' });
  const SHARED = 'https://youtu.be/jNQXAC9IVRw';
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      // 1) 로그인한 상태 — text에 주소가 있어도 창에 채워진다.
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**/api/**', (route) => {
        const u = new URL(route.request().url());
        if (u.pathname.startsWith('/api/workspace')) return route.fulfill({ status: 200, contentType: 'application/json', body: workspaceBody });
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: '검사기계정' }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1&qtext=${encodeURIComponent('이 영상 담아줘 ' + SHARED)}&qtitle=제목`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
      await page.waitForFunction(() => !!document.getElementById('quick-url')?.value, null, { timeout: 15000 });
      const got = await page.evaluate(() => ({
        url: document.getElementById('quick-url').value,
        open: document.getElementById('write-panel')?.open === true,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      }));
      assert.equal(got.url, SHARED, `폭 ${width} ${theme} text의 주소가 채워진다`);
      assert.equal(got.open, true, '담기 창이 열린다');
      assert.equal(got.overflow, false, `폭 ${width} 가로 넘침 없음`);
      await ctx.close();
    }
    // 2) 주소가 없는 공유 — 빈 창과 안내.
    for (const [width, theme] of [[390, 'night'], [1440, 'garden']]) {
      const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**/api/**', (route) => {
        const u = new URL(route.request().url());
        if (u.pathname.startsWith('/api/workspace')) return route.fulfill({ status: 200, contentType: 'application/json', body: workspaceBody });
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: '검사기계정' }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?account=1&qtext=${encodeURIComponent('주소 없는 공유 문구')}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
      await page.waitForFunction(() => !document.getElementById('quick-demo-note')?.hidden, null, { timeout: 15000 });
      const got = await page.evaluate(() => ({
        url: document.getElementById('quick-url').value,
        note: document.getElementById('quick-demo-note').textContent.trim(),
        noteHidden: document.getElementById('quick-demo-note').hidden,
        open: document.getElementById('write-panel')?.open === true,
      }));
      assert.equal(got.url, '', `폭 ${width} 주소가 없으면 칸은 빈 채로`);
      assert.equal(got.open, true, '빈 담기 창이 열린다');
      assert.equal(got.noteHidden, false, '안내 줄이 보인다');
      assert.equal(got.note, '공유된 내용에서 영상 주소를 찾지 못했어요');
      await ctx.close();
    }
    // 3) 로그인 전 — 로그인 뒤 같은 링크로 이어 열린다(가짜 흐름: 401 확정 후 서명된 상태로 다시 연다).
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      let signedIn = false;
      await ctx.route('**/api/**', (route) => {
        const u = new URL(route.request().url());
        if (u.pathname.startsWith('/api/workspace')) {
          return signedIn
            ? route.fulfill({ status: 200, contentType: 'application/json', body: workspaceBody })
            : route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
        }
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: '검사기계정' }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
      });
      const page = await ctx.newPage();
      await page.goto(`${base}/v41/?qtext=${encodeURIComponent('공유 ' + SHARED)}`, { waitUntil: 'load' });
      await page.waitForTimeout(1500);
      signedIn = true;
      // 로그인에서 돌아온 뒤와 같이 같은 주소를 다시 싣는다(새로고침만으로는 공유 값이 이미 지워져 있다).
      await page.goto(`${base}/v41/?qtext=${encodeURIComponent('공유 ' + SHARED)}`, { waitUntil: 'load' });
      await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
      await page.waitForFunction(() => !!document.getElementById('quick-url')?.value, null, { timeout: 15000 });
      const got = await page.evaluate(() => document.getElementById('quick-url').value);
      assert.equal(got, SHARED, '로그인 뒤 같은 링크로 이어 열린다');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});

// #788: 공유로 받은 주소가 정원 테마에서도 채워지고, 글자·저장 단추 대비가 4.5:1 이상이다(390).
test('788 실행: 공유로 받은 주소 창은 정원 테마에서도 주소가 채워지고 글자 대비가 4.5:1 이상이다(390)', { skip: skip952 || !REQUIRE952 ? skip952 || 'LT_MEDIA_952_REQUIRE=1 에서만 실행' : undefined }, async () => {
  if (skip952) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip952}`);
  const server = await serve({});
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  const SHARED = 'https://youtu.be/jNQXAC9IVRw';
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'garden'); } catch {} });
    await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(`${base}/v41/`, { waitUntil: 'load' });
    await page.waitForTimeout(1000);
    await page.goto(`${base}/v41/?quickadd=${encodeURIComponent(SHARED)}`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!document.getElementById('quick-url')?.value, null, { timeout: 10000 });
    const got = await page.evaluate(() => {
      const parse = (c) => (c.match(/[\d.]+/g) || [0, 0, 0, 1]).slice(0, 4).map(Number);
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = (el) => { for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c[3] === undefined || c[3] >= 0.99) return c.slice(0, 3); } return [255, 255, 255]; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const panel = document.getElementById('write-panel');
      const texts = [...panel.querySelectorAll('button, p, span, small, label, a')].filter((el) => (el.textContent || '').trim() && el.getClientRects().length && !el.closest('[hidden]'));
      const low = texts.map((el) => ({ t: el.textContent.trim().slice(0, 20), r: ratio(parse(getComputedStyle(el).color).slice(0, 3), bgOf(el)) })).filter((x) => x.r < 4.5);
      return { theme: document.documentElement.getAttribute('data-lt-theme'), url: document.getElementById('quick-url').value, count: texts.length, low };
    });
    assert.equal(got.theme, 'garden', '정원 테마가 적용된 상태에서 연다');
    assert.equal(got.url, SHARED, '받은 주소가 쉬운 추가 입력란에 채워진다');
    assert.ok(got.count > 5, '창 안의 글자를 실제로 쟀다');
    assert.deepEqual(got.low, [], `4.5:1 미만 글자가 없다(${JSON.stringify(got.low)})`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

// ---- 이슈 638 ②: 주소 형태별 영상 ID (media-preview.js를 실제로 실행해 본다) ----
// #1060: 정본이 등록한 globalThis.LTYouTubeId 를 vm 에도 넣는다.
const scope = { LT41_MSG: MSG, window: {}, URL, URLSearchParams, LTYouTubeId: globalThis.LTYouTubeId, LTEscapeHtml: globalThis.LTEscapeHtml };
vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js', import.meta.url), 'utf8'), scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js', import.meta.url), 'utf8'), scope);
const media = scope.window.LTMedia;
const VIDEO_ID = 'dQw4w9WgXcQ';
const URL_FORMS = [
  ['www.watch', `https://www.youtube.com/watch?v=${VIDEO_ID}`],
  ['m.watch+꼬리', `https://m.youtube.com/watch?v=${VIDEO_ID}&t=76&si=xyz`],
  ['youtu.be+꼬리', `https://youtu.be/${VIDEO_ID}?si=xyz`],
  ['shorts+꼬리', `https://www.youtube.com/shorts/${VIDEO_ID}?feature=share`],
  ['music+꼬리', `https://music.youtube.com/watch?v=${VIDEO_ID}&si=abc`]
];

test('#638 주소 형태 여섯 가지가 같은 영상 ID로 풀린다', () => {
  for (const [name, url] of URL_FORMS) {
    const described = media.describe(url);
    assert.equal(described.kind, 'youtube', `${name}: YouTube로 판정한다`);
    assert.equal(described.videoId, VIDEO_ID, `${name}: 영상 ID가 같다`);
  }
  // &t= 시점은 openUrl에 살린다(m 주소의 t=76 → 76초).
  assert.match(media.describe(URL_FORMS[1][1]).openUrl, /t=76s/);
  // 프로토콜이 없는 주소는 기존 규칙 그대로 담을 수 없다(quick-intake도 http(s)만 받는다).
  assert.equal(media.describe('m.youtube.com/watch?v=' + VIDEO_ID).kind, 'invalid');
});

// ---- 이슈 638 ①: quickAdd 도메인 규칙 — 고른 트리 우선(#327의 '모아둔 순간 고정'을 바꾼 대표 결정 2026-11-15) ----
const inboxTree = { id: 't-inbox', subject: QUICK_INBOX_LABEL, title: QUICK_INBOX_LABEL, inbox: true, openView: 'tree', coverMomentId: '', coverDesign: '', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', moments: [{ id: 's0', parentId: null, links: [], createdAt: '2026-11-01T00:00:00Z', title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-01', relation: '', url: 'https://youtu.be/abc123DEF45' }] };
const secondTree = { id: 't-second', subject: '두 번째 트리', title: '두 번째 트리', inbox: false, openView: 'board', coverMomentId: '', coverDesign: '', createdAt: '2026-11-02T00:00:00Z', updatedAt: '2026-11-02T00:00:00Z', moments: [{ id: 's9', parentId: null, links: [], createdAt: '2026-11-02T00:00:00Z', title: '담는 순간', note: '', emotion: '설렘', date: '2026-11-02', relation: '', url: '' }] };
const stateWithTwoTrees = { version: 1, trees: [inboxTree, secondTree], prefs: {} };

test('#638 quickAdd는 고른 트리(input.treeId)에 담고, 가장 최근 순간 다음에 잇는다', () => {
  const result = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45', treeId: 't-second' });
  const tree = result.state.trees.find(tree => tree.id === 't-second');
  assert.equal(result.treeId, 't-second');
  assert.equal(tree.moments.length, 2);
  assert.equal(tree.moments[1].parentId, 's9', '가장 최근 순간 다음에 잇는다(가 결정)');
  assert.equal(result.state.trees.find(tree => tree.id === 't-inbox').moments.length, 1, '첫 트리는 그대로');
  assert.deepEqual(result.state.trees.map(tree => tree.openView), ['tree', 'board'], '두 트리의 열 화면을 보존한다');
  assert.deepEqual(validateState(result.state), result.state);
});

// ---- 이슈 671: '그 순간 다음에 담기' — 책의 '다음 순간 추가'가 넘긴 parentId로 저장한다 ----
test('#671 quickAdd는 input.parentId의 순간 바로 다음에 잇고, 못 찾으면 최근 순간으로 물러난다', () => {
  // 두 번째 트리의 '담는 순간'(s9)을 목적지로 보내면 그 순간 다음에 잇는다.
  const after = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45', treeId: 't-second', parentId: 's9' });
  assert.equal(after.treeId, 't-second', '트리는 고른 트리 규칙(#647)을 그대로 쓴다');
  const grownTree = after.state.trees.find(tree => tree.id === 't-second');
  assert.equal(grownTree.moments.length, 2);
  assert.equal(grownTree.moments[1].parentId, 's9', '목적지 순간 다음에 잇는다');
  assert.deepEqual(validateState(after.state), after.state);
  // 목적지가 고른 트리의 순간이 아니면(오래된 화면·지워진 순간·다른 트리의 순간) 최근 순간 다음으로 물러난다.
  const fallback = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45', treeId: 't-second', parentId: 'm-missing' });
  assert.equal(fallback.state.trees.find(tree => tree.id === 't-second').moments[1].parentId, 's9');
  const otherTree = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45', treeId: 't-second', parentId: 's0' });
  assert.equal(otherTree.state.trees.find(tree => tree.id === 't-second').moments[1].parentId, 's9', '다른 트리의 순간을 목적지로 쓰지 않는다');
});

test('#638 treeId가 없거나 찾지 못하면 기존 규칙(inbox)으로 물러난다', () => {
  const without = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45' });
  assert.equal(without.treeId, 't-inbox');
  const unknown = quickAdd(stateWithTwoTrees, { url: 'https://youtu.be/abc123DEF45', treeId: 't-missing' });
  assert.equal(unknown.treeId, 't-inbox');
});

test('#638 트리가 0개면 treeId가 있어도 기본 트리(모아둔 순간)를 새로 만든다', () => {
  const result = quickAdd({ version: 1, trees: [], prefs: {} }, { url: 'https://youtu.be/abc123DEF45', treeId: 't-second' });
  assert.equal(result.state.trees.length, 1);
  assert.equal(result.state.trees[0].inbox, true);
  assert.equal(result.state.trees[0].subject, QUICK_INBOX_LABEL);
  assert.equal(result.treeId, result.state.trees[0].id);
});

test('#638 backfillTitles(cacheMomentMediaMetadata)는 title을 건드리지 않는다 — 사용자 제목 보호', () => {
  const grown = cacheMomentMediaMetadata(inboxTree, 's0', 'https://youtu.be/abc123DEF45', { title: '영상 제목' });
  const moment = grown.moments.find(m => m.id === 's0');
  assert.equal(moment.title, '첫 순간', '제목은 그대로');
  assert.equal(moment.mediaMetadata.title, '영상 제목');
  const userWritten = { ...inboxTree, moments: [{ ...inboxTree.moments[0], title: '내가 쓴 제목' }] };
  const kept = cacheMomentMediaMetadata(userWritten, 's0', 'https://youtu.be/abc123DEF45', { title: '영상 제목' });
  assert.equal(kept.moments.find(m => m.id === 's0').title, '내가 쓴 제목');
});

// ---- 이슈 638 ①: 쉬운 추가 화면 — 트리 한 줄·저장 배정·제목 경합 ----
const URL_OK = 'https://m.youtube.com/watch?v=abc12345678&t=76&si=xyz';
const VIDEO_TITLE = '테스트 영상 제목';

function harness638({ trees = [inboxTree, secondTree], currentTreeId = 't-second', applyImpl = null, fetchImpl = null, writeTab = 'easy', quickTarget = null, hintStorage, userAgent, standalone } = {}) {
  // 하은 2회차 ③ 재현을 위해 문자열 대신 함수도 받는다 — 트리를 바꾸고 다시 여는 시험에서 쓴다.
  const nowTreeId = () => (typeof currentTreeId === 'function' ? currentTreeId() : currentTreeId);
  const calls = { apply: [], notify: [], editors: [], hold: [] };
  // #2626 2: ★('늘 열릴 트리') 설정 한 벌 — 고치면 그 자리에서 읽는 값을 바꾼다.
  const prefState = { value: quickTarget };
  const els = {};
  const $ = id => { if (!els[id]) els[id] = fakeEl({ value: '', children: [], replaceChildren(...kids) { this.children = kids; }, append(...kids) { this.children.push(...kids); } }); return els[id]; };
  els['write-panel'] = fakeEl({ value: '', children: [], open: false, replaceChildren(...kids) { this.children = kids; }, append(...kids) { this.children.push(...kids); } });
  const doc = { createElement: tag => fakeEl({ tagName: tag, value: '', children: [], replaceChildren(...kids) { this.children = kids; }, append(...kids) { this.children.push(...kids); } }) };
  els['moment-form'] = fakeEl({ elements: { url: fakeEl() } });
  const member = {
    status: () => ({ phase: 'synced', dirty: false }),
    snapshot: () => ({ owned: true, writable: true, subject: 'sub_test0003' }),
    apply: (...args) => { calls.apply.push(args); if (applyImpl) return applyImpl(...args); return { treeId: nowTreeId() || 't-inbox', momentId: 'm-new' }; },
    state: () => null
  };
  let resolveTitle = null;
  const pendingFetch = new Promise(resolve => { resolveTitle = resolve; });
  const titleFetch = fetchImpl || ((url) => pendingFetch.then(title => ({ ok: true, json: async () => ({ title }) })));
  const api = createQuickAdd({
    $,
    document: doc,
    // 판정은 실제 한 벌(media-preview.js의 describe)을 쓴다 — m.youtube.com 주소도 그대로 통과하는지 함께 확인한다.
    describe: media.describe,
    getMember: () => member,
    getSource: () => 'server',
    getCurrent: () => 'track59-sketchbook.html',
    notify: text => calls.notify.push(text),
    panel: () => {},
    choose: () => {},
    openEditor: (mode, parentId) => calls.editors.push([mode, parentId]),
    resetEditorBaseline: () => {},
    openLoginStart: () => {},
    // 이슈 671: writePanel.open()은 '먼저 보일 탭'을 돌려준다(기본 쉬운 추가, writeTab으로 바꿔 본다).
    writePanel: { open: () => { els['write-panel'].open = true; return writeTab; } },
    momentTitle: moment => moment.title || '',
    requestClose: () => {},
    // #978: 담는 동안 열린 창을 붙잡았다가 끝나면 푸는지 본다(셸이 넘기는 holdPanel을 흉내 낸다).
    holdPanel: (id, on) => calls.hold.push([id, on]),
    currentTreeId: nowTreeId,
    listTrees: () => trees,
    // 2026-11-16 대표 요청: 쉬운 추가로 담을 곳 설정(늘 같은 트리) — 셸이 넘기는 한 벌을 흉내 낸다.
    quickTargetPreference: () => prefState.value,
    setQuickTargetPreference: (pref) => { prefState.value = pref; calls.starPref = pref; },
    isFinePointer: () => false,
    hintStorage,
    userAgent,
    standalone,
    fetchImpl: titleFetch
  });
  return { api, els, calls, prefState, resolveTitle: value => resolveTitle(value) };
}

test('#638 담기 창은 고른 트리 이름을 한 줄 보이고, 그 자리에서 바꿀 수 있다', () => {
  const h = harness638({ quickTarget: { mode: 'current', treeId: '' } });
  h.api.openQuick();
  // #2626 2: ★가 없으면 '모아둔 순간'이 기본이고 목록 맨 위다. #2626 6: 단추는 '바로 담기'다.
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL));
  assert.equal(h.els['quick-submit'].textContent, quickSubmitText());
  const select = h.els['quick-tree-select'];
  assert.equal(select.hidden, true, '기본 select는 숨은 값 운반용이다(#2626 2)');
  assert.equal(h.els['quick-tree-button'].hidden, false, '트리가 둘이면 고르기 단추가 보인다');
  assert.equal(select.value, 't-inbox', '기본으로 고른 트리');
  const list = h.els['quick-tree-list'];
  assert.deepEqual(list.children.map(row => row.children[0].textContent), [QUICK_INBOX_LABEL, '두 번째 트리'], '모아둔 순간이 목록 맨 위');
  // 그 자리에서 바꾸면 줄·단추·저장 대상이 같이 바뀐다(목록 줄을 누른다).
  h.els['quick-tree-button'].dispatch('click', {});
  const second = list.children[1];
  // 가짜 DOM에는 버블링이 없으므로 목록에 target을 실어 보낸다(실제 브라우저와 같은 모양).
  list.dispatch('click', { target: second, preventDefault() {}, stopPropagation() {} });
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText('두 번째 트리'));
  assert.equal(select.value, 't-second', '바꾼 트리가 담길 트리다');
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.equal(h.calls.apply[0][0], 'quickAdd');
  assert.equal(h.calls.apply[0][1].treeId, 't-second', '바꾼 트리에 담는다');
});

test('#638 두 번째 트리를 고른 상태에서 담으면 그 트리로 저장 입력을 보낸다', () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second' }, undefined, {moment:true}]);
});

test('#638 트리가 0개면 기본 트리 문구를 보이고 treeId를 보내지 않는다', () => {
  const h = harness638({ trees: [], currentTreeId: '' });
  h.api.openQuick();
  // #1940 26번: 새 회원은 '모아둔 순간'이 무엇인지 모른다 — 처음이라 새로 만들어진다는 문구를 본다.
  assert.equal(fakeText(h.els['quick-tree-line']), QUICK_FIRST_TREE_LINE);
  assert.ok(QUICK_FIRST_TREE_LINE.includes('새로 만들어'), '새로 만들어진다는 것을 말한다');
  assert.equal(h.els['quick-tree-select'].hidden, true, '트리가 없으면 고를 것도 없다');
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK }, undefined, undefined], '기존 규칙(기본 트리 생성)으로 저장한다');
});

test('#638 트리가 하나뿐이면 고르기를 숨기고 그 트리 이름을 보인다', () => {
  const h = harness638({ trees: [inboxTree], currentTreeId: 't-inbox' });
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].hidden, true);
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL));
});

// #978: 담는 동안에는 열린 창이 닫히지 않게 붙잡고(저장 뒤 화면 다시 그리기가 창을 닫으려 한다),
// 저장이 끝나면 바로, 실패해도 반드시 푼다.
test('#978 담는 동안 쓰기 창을 붙잡았다가 끝나면(실패해도) 바로 푼다', () => {
  const h = harness638();
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.hold, [['write-panel', true], ['write-panel', false]], '앞뒤로 한 번씩 붙잡고/풀고');

  const bad = harness638({ applyImpl: () => { throw Error('boom'); } });
  bad.els['quick-url'].value = URL_OK;
  bad.api.renderPreview();
  bad.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(bad.calls.hold, [['write-panel', true], ['write-panel', false]], '저장이 실패해도 붙잡은 것은 반드시 푼다');
});

// ---- 이슈 671: 쓰기 창 열림이 목적지('그 순간 다음에 담기')를 받는다 ----
test('#671 openWrite는 목적지 순간 다음에 담기 문구를 보이고 저장에 parentId를 넘긴다', () => {
  const h = harness638();
  h.api.openWrite({ parentId: 's9' });
  assert.equal(h.els['write-panel'].open, true, '같은 쓰기 창을 연다');
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeAfterText('담는 순간', '두 번째 트리'));
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second', parentId: 's9' }, undefined, {moment:true}]);
});

test('#671 목적지 없이 열면 기존 한 줄로 열고 parentId를 보내지 않는다', () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.api.openWrite({ parentId: 's9' });
  h.api.openWrite({});
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText('두 번째 트리'), '다시 열면 목적지를 지운다');
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second' }, undefined, {moment:true}]);
});

test('#671 목적지 순간을 못 찾으면 목적지 없이 열린다', () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.api.openWrite({ parentId: 'm-missing' });
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText('두 번째 트리'));
  assert.deepEqual(h.calls.editors, []);
});

test('#671 먼저 보일 탭이 자세한 추가면 편집기의 이어 담기로 넘긴다', () => {
  const h = harness638({ writeTab: 'detailed' });
  h.api.openWrite({ parentId: 's9' });
  assert.deepEqual(h.calls.editors, [['add', 's9']], '자세한 탭은 편집기 규칙(setEditorMode)을 그대로 쓴다');
  assert.deepEqual(h.calls.apply, [], '쉬운 추가 저장을 부르지 않는다');
});

test('#671 트리 고르기를 바꾸면 목적지를 지운다', () => {
  const h = harness638();
  h.api.openWrite({ parentId: 's9' });
  const select = h.els['quick-tree-select'];
  select.value = 't-inbox';
  select.dispatch('change', {});
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL), '다른 트리의 순간 다음이 아니게 된다');
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.equal(h.calls.apply[0][1].parentId, undefined, '바꾼 트리에는 목적지 없이 담는다');
});

test('#638 제목이 늦게 도착하면 방금 담은 순간의 영상 제목을 채운다(backfillTitles)', async () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview(); // 미리보기 때 제목 요청이 나간다(아직 응답 전)
  h.api.submitQuick({ preventDefault() {} }); // 제목을 못 받은 채 담는다 — 기본 문구로 저장됨
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second' }, undefined, {moment:true}]);
  assert.equal(h.calls.apply.length, 1, '제목이 오기 전에는 채우는 저장이 없다');
  h.resolveTitle(VIDEO_TITLE); // oEmbed 응답이 도착한다
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.apply.length, 2, '제목이 도착하면 한 번 더 저장한다');
  assert.deepEqual(h.calls.apply[1], ['backfillTitles', { items: [{ treeId: 't-second', momentId: 'm-new', url: URL_OK, mediaMetadata: { title: VIDEO_TITLE } }] }]);
});

test('#638 제목을 받아 둔 뒤 담으면 mediaMetadata가 저장 입력에 함께 간다(채움 저장 없음)', async () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' }, fetchImpl: async () => ({ ok: true, json: async () => ({ title: VIDEO_TITLE }) }) });
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  h.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second', mediaMetadata: { title: VIDEO_TITLE } }, undefined, {moment:true}]);
  assert.equal(h.calls.apply.length, 1);
});

test('#638 끌어다 놓기로 바로 담았을 때도(미리보기 요청이 없어도) 제목이 오면 채운다', async () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.api.saveUrl(URL_OK); // 미리보기 없이 바로 담는다
  assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, treeId: 't-second' }, undefined, {moment:true}]);
  h.resolveTitle(VIDEO_TITLE);
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.calls.apply.length, 2);
  assert.equal(h.calls.apply[1][0], 'backfillTitles');
});

test('#638 담은 안내(떠 있는 알림)도 담긴 트리 이름을 따른다', () => {
  const h = harness638({ quickTarget: { mode: 'fixed', treeId: 't-second' } });
  h.els['quick-url'].value = URL_OK;
  h.api.renderPreview();
  h.api.submitQuick({ preventDefault() {} });
  assert.equal(h.els['quick-saved-text'].textContent, quickSavedTreeText('두 번째 트리'));
});

// ---- 2026-11-16 대표 요청: 설정 '쉬운 추가로 담을 곳' — 늘 같은 트리 / 지금 보고 있는 트리 ----
test('설정 늘 같은 트리(모아둔 순간): 다른 트리를 보다가 쉬운 추가를 열어도 그 트리가 골라져 있다', () => {
  const h = harness638({ currentTreeId: 't-second', quickTarget: { mode: 'fixed', treeId: 't-inbox' } });
  h.api.openQuick();
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL), '줄은 지정한 트리 이름을 보인다');
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '지금 보는 트리(t-second)가 아니라 지정한 트리가 기본');
  assert.equal(h.els['quick-submit'].textContent, quickSubmitText());
  // 창 안 목록은 그대로 두어 그때그때 바꿀 수 있다.
  assert.equal(h.els['quick-tree-button'].hidden, false, '트리가 둘이면 그 자리에서 바꾸는 고르기가 보인다');
  const select = h.els['quick-tree-select'];
  select.value = 't-second';
  select.dispatch('change', {});
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText('두 번째 트리'), '그 자리에서 바꾸면 저장 대상도 바뀐다');
});

// #2626 2(대표 결정 12-13): 기본 규칙이 '지금 보는 트리'에서 '모아둔 순간 + ★'로 바뀌었다.
test('별표(★)가 없으면 모아둔 순간이 기본이다(#2626 2)', () => {
  const h = harness638({ currentTreeId: 't-second', quickTarget: { mode: 'current', treeId: '' } });
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '지금 보는 트리가 아니라 모아둔 순간이 기본');
});

test('별표 트리가 지워졌으면 모아둔 순간으로 돌아간다', () => {
  const h = harness638({ currentTreeId: 't-second', quickTarget: { mode: 'fixed', treeId: 't-gone' } });
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '지워진 ★ 트리 대신 모아둔 순간');
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL));
});

// '설정 줄과 안내 문구가 셸 문서에 있다' 글자 검사는 지웠다(이슈 952) — 설정이 실제로 하는 일
// (기본값·지운 트리 복귀·다시 열 때 다시 읽기)은 위 harness638 시험들이 동작으로 확인하고,
// 문구는 화면 카피라 글자로 고정하지 않는다.

// ── #2626 2: 기본 규칙이 '모아둔 순간 + ★'로 바뀌었다(대표 결정 12-13) ─────────────────────
// 옛 하은 2회차 ③('지금 보는 트리'를 다시 읽지 않던 문제)은 새 규칙에서 ★가 맡는다:
// 손으로 고른 트리는 그 세션 안에서만 유지되고, 다시 열면 ★ 트리(없으면 모아둔 순간)로 돌아간다.
test('별표 없이 손으로 고르고 다시 열면 모아둔 순간으로 돌아온다(#2626 2)', () => {
  const h = harness638({ quickTarget: { mode: 'current', treeId: '' } });
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '첫 열기: 모아둔 순간');
  const select = h.els['quick-tree-select'];
  select.value = 't-second';
  select.dispatch('change', {});
  assert.equal(select.value, 't-second', '그 자리에서 바꾸면 유지된다');
  h.els['write-panel'].open = false; // 창을 닫고 다시 연다.
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '다시 열면 ★이 없으므로 모아둔 순간');
  assert.equal(fakeText(h.els['quick-tree-line']), quickTreeLineText(QUICK_INBOX_LABEL));
});

test('#2626 ★를 켜면 다음 열림에서 그 트리가 골라지고, 끄면 모아둔 순간으로 돌아간다', () => {
  const h = harness638({ quickTarget: { mode: 'current', treeId: '' } });
  h.api.openQuick();
  h.els['quick-tree-button'].dispatch('click', {});
  const starOfSecond = () => h.els['quick-tree-list'].children[1].children[1];
  const star = starOfSecond();
  h.els['quick-tree-list'].dispatch('click', { target: star, preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(h.calls.starPref, { mode: 'fixed', treeId: 't-second' }, '별표 켜기');
  h.els['write-panel'].open = false;
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-second', '다음 열림: ★ 트리');
  h.els['quick-tree-button'].dispatch('click', {});
  const starAgain = starOfSecond();
  h.els['quick-tree-list'].dispatch('click', { target: starAgain, preventDefault() {}, stopPropagation() {} });
  assert.equal(h.calls.starPref, null, '별표 끄기');
  h.els['write-panel'].open = false;
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '★를 끄면 모아둔 순간');
});

test('설정 늘 같은 트리: 다시 열어도 지정한 트리가 유지되고, 손으로 고른 것은 그 세션 안에서만 유지된다', () => {
  let now = 't-second';
  const h = harness638({ currentTreeId: () => now, quickTarget: { mode: 'fixed', treeId: 't-inbox' } });
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '지정한 트리가 기본');
  // 같은 세션(창이 열린 채 연속 담기)에서 손으로 두 번째 트리를 고른다.
  const select = h.els['quick-tree-select'];
  select.value = 't-second';
  select.dispatch('change', {});
  assert.equal(select.value, 't-second', '그 자리에서 바꾸면 유지된다');
  // 다시 열면(새 세션) 설정(늘 같은 트리)으로 돌아온다.
  h.els['write-panel'].open = false;
  h.api.openQuick();
  assert.equal(h.els['quick-tree-select'].value, 't-inbox', '다시 열면 설정이 이긴다');
});

// ── 하은 2회차 손질 ③: 트리 이름이 '트리'로 끝나면 '트리'가 두 번 보였다 ───────────────────
// '두 번째 트리 트리에 담겨요' → 이름을 그대로 쓰는 '‹이름›에 담겨요'로 통일한다(대표 결정).
test('트리 한 줄 문구: 이름을 그대로 쓰고, 이름이 트리로 끝나도 겹치지 않는다(하은 2회차 손질 ③)', () => {
  assert.equal(quickTreeLineText('모아둔 순간'), '모아둔 순간에 담겨요');
  assert.equal(quickTreeLineText('두 번째 트리'), '두 번째 트리에 담겨요');
  assert.equal(quickTreeAfterText('담는 순간', '두 번째 트리'), '담는 순간 다음에 두 번째 트리에 담겨요');
  assert.equal(quickTreeAfterText('담는 순간', '모아둔 순간'), '담는 순간 다음에 모아둔 순간에 담겨요');
});

// #1001 (b)①: 쉬운 추가(quickAdd) 뒤 자동 제목 보정(backfillTitles)이 같은 저장 흐름에서
// 화면을 두 번 다시 띄우던 결함 — 한 번만 다시 떠야 한다.
// 보정 조회(/api/youtube/oembed)를 쉬운 추가의 PUT 뒤까지 늦춰 두 동작이 한 흐름에 겹치게 한다.
// 전: quickAdd 재적재 + backfillTitles 재적재 = 2회. 후: quickAdd 1회 + 보정은 모델만 갱신 = 1회.
test('952/1001 최종 실행: 쉬운 추가 뒤 자동 제목 보정 — 같은 흐름에서 화면 재적재는 0회·새 순간이 책에 보인다', { skip: skip952 || !REQUIRE952 ? skip952 || 'LT_MEDIA_952_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip952) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip952}`);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  let tree = makeTree({ subject: '시험', title: '보정 흐름 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  tree = growTree(tree, { title: 'youtube.com에서 간직한 순간', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://www.youtube.com/watch?v=OLDVIDEO123' }, tree.moments[0].id, '2026-11-01T00:00:00Z');
  const server = await serveApp();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium952.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let rev = 1, stored = JSON.parse(JSON.stringify(tree));
    const puts = [];
    let releaseOld = null;
    const oldGate = new Promise(r => { releaseOld = r; });
    await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/youtube/oembed*', async r => {
      const url = r.request().url();
      if (url.includes('OLDVIDEO123')) {
        await oldGate;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '보정된 영상 제목', authorName: '시험 채널', thumbnailUrl: '' }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '새 미리보기 제목', authorName: '시험 채널', thumbnailUrl: '' }) });
    });
    await ctx.route('**/api/workspace**', r => {
      const req = r.request();
      if (req.method() === 'PUT') {
        const body = JSON.parse(req.postData() || '{}');
        puts.push({ at: Date.now() });
        const edited = body?.state?.trees?.find(t => t.id === tree.id);
        if (edited) stored = edited;
        rev += 1;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정' }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: [stored], prefs: {} } }) });
    });
    const page = await ctx.newPage();
    const navs = [];
    let counting = false;
    page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) navs.push({ url: f.url(), at: Date.now() }); });
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(f => /track59-sketchbook/.test(f.contentWindow?.location?.href || '')), null, { timeout: 10000 });
    await page.waitForTimeout(2000);
    await page.evaluate(() => document.getElementById('write-menu').click());
    await page.waitForFunction(() => !!document.getElementById('quick-url') && document.getElementById('quick-url').getClientRects().length, null, { timeout: 10000 });
    await page.evaluate(() => {
      const input = document.getElementById('quick-url');
      input.value = 'https://www.youtube.com/watch?v=NEWVIDEO456';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() => { const b = document.getElementById('quick-submit'); return b && !b.disabled; }, null, { timeout: 15000 });
    counting = true;
    await page.evaluate(() => document.getElementById('quick-submit').click());
    // 쉬운 추가의 PUT이 나간 뒤에 보정 조회를 풀어, 보정이 같은 흐름 뒤에 겹치게 한다.
    let deadline = Date.now() + 20000;
    while (Date.now() < deadline && puts.length < 1) await page.waitForTimeout(150);
    assert.ok(puts.length >= 1, '쉬운 추가 저장 PUT이 나간다');
    releaseOld();
    deadline = Date.now() + 20000;
    while (Date.now() < deadline && puts.length < 2) await page.waitForTimeout(150);
    assert.ok(puts.length >= 2, '자동 제목 보정 저장 PUT이 이어 나간다(보정이 실제로 흐름에 겹침)');
    await page.waitForTimeout(2500);
    const fixed = stored.moments.find(m => (m.url || '').includes('OLDVIDEO123'));
    assert.equal(fixed?.title, '보정된 영상 제목', '보정이 실제로 제목을 바로잡았다(흐름이 헛돌지 않음)');
    assert.equal(navs.length, 0, `같은 저장 흐름에서 화면 재적재는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
    const added = stored.moments.find(m => (m.url || '').includes('NEWVIDEO456'));
    assert.ok(added?.id, '새 순간이 모델에 저장된다');
    const bookFrame = page.frames().find(f => /views\/track59-sketchbook/.test(f.url()));
    const pages = await bookFrame.evaluate(() => window.__TRACK59__.pageCount());
    await bookFrame.evaluate(i => window.__TRACK59__.jump(i), pages - 1);
    await bookFrame.waitForSelector(`[data-moment="${added.id}"]`, { timeout: 10000 });
    assert.ok(await bookFrame.evaluate(id => !!document.querySelector(`[data-moment="${id}"]`), added.id), '새 순간이 같은 책 문서에 그려진다(재적재 없이)');
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});


test('#823 순수 스카우트: 가장 최근에 담은 트리를 먼저, 이어 볼 순간은 노래→가수 최대 3개',()=>{
  // #2335: 미리 고르는 트리는 가장 최근에 순간을 담은 트리가 먼저다(옛 규칙은 같은 가수 우선이었다).
  const older={id:'artist-tree',title:'가수 트리',updatedAt:'2026-11-01T00:00:00Z',moments:[
    {id:'a1',title:'옛 노래 무대',createdAt:'2026-11-01T00:00:00Z',keywords:['가수:BTS','노래:Dynamite']},
    {id:'a2',title:'다른 곡 무대',createdAt:'2026-11-02T00:00:00Z',keywords:['가수:BTS','노래:Butter']},
    {id:'a3',title:'또 다른 곡',createdAt:'2026-11-03T00:00:00Z',keywords:['가수:BTS','노래:Butter']},
    {id:'a4',title:'다시 보기',createdAt:'2026-11-04T00:00:00Z',keywords:['가수:BTS','노래:Dynamite']}
  ]};
  const newer={id:'recent-tree',title:'최근 트리',updatedAt:'2026-12-01T00:00:00Z',moments:[
    {id:'b1',title:'다른 가수',createdAt:'2026-12-01T00:00:00Z',keywords:['가수:NewJeans','노래:Super Shy']}
  ]};
  const ideas=getScoutSuggestions({keywords:['가수:BTS','노래:Dynamite']},{trees:[newer,older]});
  assert.equal(ideas.firstLine,'','1단계에서는 AI 첫 문장 비움');
  assert.deepEqual(ideas.treeCandidates.map(item=>item.treeId),['recent-tree','artist-tree']);
  assert.equal(ideas.treeCandidates[0].reason,'최근에 담은 트리');
  assert.deepEqual(ideas.connectCandidates.map(item=>item.momentId),['a4','a1','a3']);
  assert.deepEqual(ideas.connectCandidates.map(item=>item.reason),['같은 노래','같은 노래','같은 가수']);
  assert.equal(getScoutSuggestions({keywords:['가수:없음']},{trees:[newer,older]}).treeCandidates[0].treeId,'recent-tree');
  assert.deepEqual(getScoutSuggestions({keywords:[]},{trees:[]}).connectCandidates,[]);
  const parsed=scoutKeywordsFromText('가수:BTS\n노래:Dynamite\n무대:뮤직뱅크');
  assert.deepEqual(parsed.tags,['가수:BTS','노래:Dynamite','무대:뮤직뱅크']);
  assert.deepEqual(parsed.dropped,[]);
  assert.ok(scoutTagCandidates('BTS Dynamite Music Bank',[older]).some(k=>k==='가수:BTS'));
});

test('#823 같은 영상·겹치는 구간만 중복 안내하고 다른 장면은 건너뛴다',()=>{
  const target={id:'target',moments:[{id:'existing',url:'https://youtu.be/abc12345678?t=70',startSeconds:70,endSeconds:85}]};
  const trees=[target];
  assert.equal(findScoutDuplicate(trees,{url:'https://www.youtube.com/watch?v=abc12345678&t=76',startSeconds:'1:16',endSeconds:'1:20'},'target')?.id,'existing');
  assert.equal(findScoutDuplicate(trees,{url:'https://www.youtube.com/watch?v=abc12345678&t=90',startSeconds:'1:30',endSeconds:'1:40'},'target'),null);
  assert.equal(findScoutDuplicate(trees,{url:'https://youtu.be/anotherVid01?t=76',startSeconds:'1:16'},'target'),null);
  assert.equal(findScoutDuplicate(trees,{url:'https://youtu.be/abc12345678?t=76',startSeconds:'1:16'},'missing-tree'),null);
});


// #823: only the existing add route writes. All network calls are locally mocked.
function scoutFixture(){
  const input={title:'기존 무대',note:'',emotion:'설렘',date:'2026-11-20'};
  let artist=createTree({...input,subject:'BTS',url:'https://youtu.be/abc12345678?t=70',
    startSeconds:70,endSeconds:85},'2026-11-01T00:00:00Z');
  artist.moments[0].keywords=['가수:BTS','노래:Dynamite'];
  artist=addMoment(artist,{...input,title:'이어 볼 무대',url:'https://youtu.be/other234567',date:'2026-11-21'},
    artist.moments[0].id,'2026-12-02T00:00:00Z');
  artist.moments[1].keywords=['가수:BTS','노래:Dynamite'];
  artist.updatedAt='2026-12-02T00:00:00Z';
  const recent=createTree({...input,subject:'NewJeans',title:'다른 가수',url:'https://youtu.be/another00001'},
    '2026-12-01T00:00:00Z');
  recent.moments[0].keywords=['가수:NewJeans','노래:Super Shy'];
  return {version:1,trees:[recent,artist],prefs:{}};
}

async function withScoutBrowser({width=390,height=844,theme='night',scoutReply=null,assistEnabled=false,assistFulfill=null},run){
  const server=await serve({});
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium952.launch({headless:true});
  try{
    const ctx=await browser.newContext({viewport:{width,height},colorScheme:theme==='garden'?'light':'dark',acceptDownloads:true,reducedMotion:'reduce'});
    await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t)},theme);
    const state={revision:1,stored:scoutFixture(),puts:[],scoutAborted:false,scoutRequests:0,assistRequests:0};
    await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    await ctx.route('**/api/scout/draft',async r=>{
      state.scoutRequests++;
      if(!scoutReply)return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({title:'',tags:[],new_tag_suggestions:[],emotions:[],status:'unavailable'})});
      return scoutReply(r,state);
    });
    // #2380: AI 상담 상태·스트림(가짜 응답). 기본은 스위치 꺼짐이라 입구가 보이지 않는다.
    await ctx.route('**/api/ai-assist/status',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,enabled:assistEnabled})}));
    await ctx.route('**/api/ai-assist',async r=>{
      if(new URL(r.request().url()).pathname.endsWith('/status'))
        return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,enabled:assistEnabled})});
      state.assistRequests++;
      if(assistFulfill)return assistFulfill(r,state);
      return r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'assist_off',message:'AI에게 묻기는 지금 켜져 있지 않아요.'}})});
    });
    await ctx.route('**/api/youtube/oembed**',r=>r.fulfill({status:200,contentType:'application/json',
      body:JSON.stringify({title:'BTS - Dynamite | Music Bank',authorName:'시험 채널'})}));
    await ctx.route('**/api/workspace**',r=>{
      const request=r.request();
      if(request.method()==='PUT'){
        const body=request.postDataJSON();
        state.puts.push(body);
        state.stored=body.state;
        state.revision++;
        return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,revision:state.revision,subject:'test-scout'})});
      }
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
        ok:true,revision:state.revision,state:state.stored,subject:'test-scout',writeSubjectBound:true,
        savedAt:'2026-11-20T00:00:00.000Z'
      })});
    });
    const page=await ctx.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/v41/?account=1',{waitUntil:'load'});
    await page.waitForFunction(()=>window.LT41?.trees?.length===2,null,{timeout:20000});
    await run({page,errors,state,origin});
  }finally{await browser.close();server.close();}
}
async function openScoutForTest(page){
  await page.evaluate(()=>document.getElementById('write-menu').click());
  await page.waitForSelector('#write-panel[open]',{timeout:9000});
  await page.locator('#quick-url').fill('https://www.youtube.com/watch?v=abc12345678&t=76');
  // #2626 7: 쉬운 추가에서 고른 트리가 확인 창으로 넘어가는지 — BTS 트리를 먼저 고른다.
  await page.locator('#quick-tree-button').click();
  await page.locator('#quick-tree-list .quick-tree-option', { hasText: 'BTS' }).first().click();
  await page.locator('#quick-scout').click();
  await page.waitForSelector('#scout-panel[open]',{timeout:8000});
  await page.waitForFunction(()=>document.querySelector('#scout-title-input')?.value==='BTS - Dynamite | Music Bank',
    null,{timeout:8000});
}

test('#823 링크→초안→닫기 저장 0·고친 뒤 확인 저장·이어짐·태그', {skip:skip952||undefined},async()=>{
  await withScoutBrowser({width:390,height:844},async({page,state,errors})=>{
    await openScoutForTest(page);
    assert.equal(state.puts.length,0,'초안 열기에는 서버 저장 없음');
    assert.equal(await page.locator('#scout-start').inputValue(),'1:16');
    assert.equal(await page.locator('#scout-emotion').inputValue(),'','감정은 빈칸 기본');
    assert.match(await page.locator('#scout-tags').inputValue(),/가수:BTS/);
    assert.match(await page.locator('#scout-tags').inputValue(),/노래:Dynamite/);
    assert.equal(await page.locator('#scout-first-line').isHidden(),true);
    // #823 후속: 미리 고른 트리는 담은 시각 기준이라 겹치는 BTS 영상이 든 트리가 먼저 골라지고 안내가 보인다.
    assert.equal(await page.locator('#scout-duplicate').isVisible(),true);
    assert.match(await page.locator('#scout-tree option').first().textContent(),/BTS/);
    assert.match(await page.locator('#scout-connect option').nth(1).textContent(),/같은 노래/);
    await page.locator('#scout-cancel').click();
    await page.waitForFunction(()=>!document.getElementById('scout-panel')?.open);
    assert.equal(state.puts.length,0,'취소 후 저장 0');
    await openScoutForTest(page);
    await page.locator('#scout-title-input').fill('내가 고친 순간 제목');
    await page.locator('#scout-tags').fill('가수:BTS\n노래:Dynamite\n무대:뮤직뱅크');
    await page.locator('#scout-note').fill('이 장면에 반했어요');
    await page.locator('#scout-start').fill('1:18');
    await page.locator('#scout-end').fill('1:25');
    // #2629: 감정은 드롭메뉴로 고른다(기본 select는 값 운송용으로 숨긴다).
    await page.locator('#scout-emotion-trigger').click();
    await page.getByRole('option', { name: '벅참', exact: true }).click();
    const selectedTree=await page.locator('#scout-tree').inputValue();
    const firstOption=await page.locator('#scout-connect option').nth(1).getAttribute('value');
    const selectedParent=JSON.parse(firstOption)[1];
    await page.locator('#scout-connect').selectOption(firstOption);
    await page.locator('#scout-save').click();
    await page.waitForFunction(()=>!document.getElementById('scout-panel')?.open,null, {timeout:8000});
    await page.waitForFunction(()=>window.LT41?.trees?.some(t=>t.moments.some(m=>m.title==='내가 고친 순간 제목')),null,{timeout:12000});
    const record=await page.evaluate((treeId)=>{
      const tree=window.LT41.trees.find(t=>t.id===treeId);
      return tree?.moments?.find(m=>m.title==='내가 고친 순간 제목');
    },selectedTree);
    assert.equal(record?.title,'내가 고친 순간 제목');
    assert.equal(record?.emotion,'벅참');
    assert.equal(record?.note,'이 장면에 반했어요');
    assert.equal(record?.startSeconds,78);
    assert.equal(record?.endSeconds,85);
    assert.equal(record?.parentId,selectedParent,'선택한 이전 순간 바로 다음에 연결');
    assert.deepEqual(record?.keywords,['가수:BTS','노래:Dynamite','무대:뮤직뱅크']);
    const deadline=Date.now()+6000;
    while(!state.puts.length&&Date.now()<deadline)await page.waitForTimeout(100);
    assert.ok(state.puts.length>=1,'저장을 누른 후 기존 작업공간 저장 요청이 발생한다');
    assert.ok(state.puts.at(-1).state.trees.some(t=>t.moments.some(m=>m.title==='내가 고친 순간 제목')),
      '서버로 보내는 정상 본문에도 수정한 순간이 있다');
    assert.deepEqual(errors,[]);
  });
});

// 담기 전 확인 창 배경 알파 시험(#2444)과 태그 칸 높이 시험(#2448)은 같은 앵커에 붙어 함께 둔다.
// 담기 전 확인 창(#scout-panel)은 자체 배경이 없어 dialog 기본값인 유리 토큰(밤 알파 .9·정원 .98)을 쓰므로
// 배경 알파가 1인지 숫자로 잰다(순간 추가 창의 같은 비침 문제).
test('#823 후속: 담기 전 확인 창 배경은 뒤 화면을 비치지 않는다(밤 1440·390, 정원 1440)', {skip:skip952||undefined,timeout:240000},async()=>{
  for(const [width,height,theme] of [[1440,900,'night'],[390,844,'night'],[1440,900,'garden']]){
    await withScoutBrowser({width,height,theme},async({page,errors})=>{
      await openScoutForTest(page);
      const m=await page.evaluate(()=>{
        const cs=getComputedStyle(document.getElementById('scout-panel'));
        const mm=/rgba\(([^)]+)\)/.exec(cs.backgroundColor);
        return {bg:cs.backgroundColor,alpha:mm?parseFloat(mm[1].split(',').pop()):1};
      });
      assert.equal(m.alpha,1,`${width}·${theme} 확인 창 배경 알파 1 (실측 배경색 ${m.bg})`);
      assert.deepEqual(errors,[]);
    });
  }
});

// 태그 칸 높이 시험(#2448, 최신 main에서 병합됨).
// 태그 칸(#scout-tags, rows=2)이 낮아 세 번째 줄이 반쯤 잘렸다. 줄 수에 맞춰 늘고(최소 3줄·최대 6줄) 넘으면 칸 안에서 넘긴다.
test('#823 후속: 태그 칸은 줄 수에 맞춰 늘고(최소 3줄·최대 6줄) 넘으면 칸 안에서 넘긴다', {skip:skip952||undefined,timeout:240000},async()=>{
  await withScoutBrowser({width:390,height:844},async({page,errors})=>{
    await openScoutForTest(page);
    const measure=()=>page.evaluate(()=>{
      const el=document.getElementById('scout-tags');
      return {rows:el.rows,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight};
    });
    const three='가수:BTS\n노래:Dynamite\n무대:뮤직뱅크';
    await page.locator('#scout-tags').fill(three);
    let m=await measure();
    assert.ok(m.scrollHeight<=m.clientHeight+1,`태그 3줄이 칸 안에 다 보인다 (rows ${m.rows}, ${m.scrollHeight}/${m.clientHeight}px)`);
    const six=[three,'무대:인기가요','노래:Butter','장면:76초'].join('\n');
    await page.locator('#scout-tags').fill(six);
    m=await measure();
    assert.ok(m.scrollHeight<=m.clientHeight+1,`태그 6줄이 칸 안에 다 보인다 (rows ${m.rows}, ${m.scrollHeight}/${m.clientHeight}px)`);
    await page.locator('#scout-tags').fill(six+'\n장면:80초\n장면:90초');
    m=await measure();
    assert.equal(m.rows,6,'태그 8줄이면 칸은 6줄에서 멈춘다');
    assert.ok(m.scrollHeight>m.clientHeight,'넘긴 줄은 칸 안에서 넘긴다');
    assert.deepEqual(errors,[]);
  });
// 태그 칸 높이 시험 끝.
});

// #823 후속: 처음 열었을 때 스크롤 없이 트리 칸이 보여야 한다(스크롤 0 기준 상자 조건).
const REQUIRE823 = process.env.LT_823_REQUIRE === '1';
test('#823 트리 칸은 처음 열 때 스크롤 없이 보인다(390·1440 밤·정원)', {skip:skip952||(REQUIRE823?undefined:'LT_823_REQUIRE=1 에서만 실행'),timeout:240000},async()=>{
  for(const [width,height] of [[390,844],[1440,900]]){
    for(const theme of ['night','garden']){
      await withScoutBrowser({width,height,theme},async({page,state,errors})=>{
        await openScoutForTest(page);
        const boxes=await page.evaluate(()=>{
          const panel=document.getElementById('scout-panel');
          const scroller=panel.querySelector('.scout-scroll');
          const footer=panel.querySelector('.scout-actions');
          const rectOf=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,width:r.width,height:r.height};};
          const scrollRect=scroller.getBoundingClientRect();
          const footerRect=footer.getBoundingClientRect();
          const all={};
          for(const sel of ['#scout-url','#scout-title-input','#scout-tags','#scout-start','#scout-end','#scout-emotion','#scout-date','#scout-tree','#scout-connect','#scout-note']){
            const el=document.querySelector(sel);
            const label=el?.closest('label');
            all[sel]=label?rectOf(label):(el?rectOf(el):null);
          }
          // 스크롤 끝에서 마지막 칸이 고정 줄에 가리지 않는지
          scroller.scrollTop=scroller.scrollHeight;
          const noteEnd=rectOf(document.querySelector('#scout-note').closest('label'));
          const scrollEndTop=scroller.getBoundingClientRect().top;
          scroller.scrollTop=0;
          const treeBox=all['#scout-tree'];
          return {
            scrollTop:scrollRect.top, scrollBottom:scrollRect.bottom,
            footerTop:footerRect.top, footerBottom:footerRect.bottom,
            tree:treeBox, all, noteEnd, noteEndTop:scrollEndTop,
            scrollerScrollTop:scroller.scrollTop,
          };
        });
        const label=width+'×'+height+' '+theme;
        assert.ok(boxes.tree.bottom<=boxes.footerTop+1, label+' 스크롤 0에서 트리 아래끝이 고정 줄 윗끝 아래에 있음: '+JSON.stringify(boxes.tree)+' footerTop='+boxes.footerTop);
        assert.ok(boxes.tree.top>=boxes.scrollTop-1, label+' 트리 윗끝이 스크롤 영역 윗끝 아래에 있음: top='+boxes.tree.top+' scrollTop='+boxes.scrollTop);
        assert.ok(boxes.noteEnd.bottom<=boxes.footerTop+1, label+' 스크롤 끝에서 마지막 칸이 고정 줄에 가리지 않음: '+JSON.stringify(boxes.noteEnd)+' footerTop='+boxes.footerTop);
        assert.ok(boxes.all['#scout-tree'] && boxes.all['#scout-connect'], label+' 트리·연결 칸 상자 '+JSON.stringify({tree:boxes.all['#scout-tree'],connect:boxes.all['#scout-connect']}));
        if(width===1440){
          assert.ok(Math.abs(boxes.all['#scout-tree'].top-boxes.all['#scout-connect'].top)<=1, label+' 넓은 화면에서 트리·연결이 나란히 있음');
        }
        assert.deepEqual(errors,[]);
      });
    }
  }
});

test('#823 초안 390×844·1440×900 밤·정원: 버튼 44px·겹침·잘림, 캡처', {skip:skip952||undefined},async()=>{
  for(const [width,height] of [[390,844],[1440,900]]){
    for(const theme of ['night','garden']){
      await withScoutBrowser({width,height,theme},async({page,state,errors})=>{
        await openScoutForTest(page);
        await page.locator('#scout-note').fill('마음 한마디를 적어도 저장 단추는 화면 안에 있어요.');
        const result=await page.evaluate(()=>{
          const panel=document.getElementById('scout-panel');
          const scroller=panel.querySelector('.scout-scroll');
          const footer=panel.querySelector('.scout-actions');
          const buttons=[...panel.querySelectorAll('button')].filter(el=>!el.hidden&&el.getClientRects().length>0);
          const rect=panel.getBoundingClientRect(),bar=footer.getBoundingClientRect();
          return {
            visible:panel.open,
            width:rect.width,height:rect.height,
            horizontalOverflow:scroller.scrollWidth-scroller.clientWidth,
            documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
            footerBottom:bar.bottom,viewportHeight:window.innerHeight,
            buttonHeights:buttons.map(el=>Math.round(el.getBoundingClientRect().height)),
            firstLineHidden:document.getElementById('scout-first-line').hidden,
            title:document.getElementById('scout-title-input').value
          };
        });
        assert.equal(result.visible,true);
        assert.ok(result.horizontalOverflow<=1&&result.documentOverflow<=1,
          width+' '+theme+' 가로 넘침 0: '+JSON.stringify(result));
        assert.ok(result.footerBottom<=height+1,width+' '+theme+' 저장 단추 잘림 0');
        assert.ok(result.buttonHeights.every(h=>h>=44),width+' '+theme+' 버튼 높이 44px 이상');
        assert.equal(result.firstLineHidden,true);
        const dir=process.env.LT_823_CAPTURE_DIR;
        if(dir){await mkdir(dir,{recursive:true});await page.screenshot({path:path.join(dir,
          'scout-'+width+'x'+height+'-'+theme+'.png')});}
        assert.equal(state.puts.length,0,'미리보기만 하면 저장 0');
        assert.deepEqual(errors,[]);
      });
    }
  }
});


// #823: AI 기다림 안내·취소·늦은 답 — 실제로 눌러서 확인한다(390·1440).
test('#823 AI 기다림 안내·취소·고친 칸 덮지 않기·만들 수 없음(390·1440)', {skip:skip952||undefined,timeout:240000},async()=>{
  const slowOk=(r,state)=>{
    const body={title:'늦게 온 AI 제목',tags:['가수:BTS'],new_tag_suggestions:[],emotions:['벅참'],status:'ok'};
    const timer=setTimeout(()=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)}).catch(()=>{}),900);
    r.request().on('close',()=>{});
    return body;
  };
  for(const width of [390,1440]){
    const height=width===390?844:900;
    // 늦은 답: 기다리는 동안 제목을 고치면 늦은 답이 덮지 않고 빈 칸(감정)만 채운다.
    await withScoutBrowser({width,height,scoutReply:slowOk},async({page,state,errors})=>{
      await openScoutForTest(page);
      await page.waitForSelector('#scout-ai-waiting:not([hidden])',{timeout:8000});
      assert.match(await page.locator('#scout-ai-waiting').textContent(),/AI가 초안을 만들고 있어요/);
      assert.equal(await page.locator('#scout-ai-waiting .scout-ai-waiting-text').isVisible(),true,'기다림 안내가 눈에 보인다');
      await page.locator('#scout-title-input').fill('내가 고친 제목');
      assert.equal(await page.locator('#scout-ai-elapsed').textContent().then(t=>t.trim()),'0초');
      await page.waitForFunction(()=>document.getElementById('scout-ai-waiting')?.hidden===true,null,{timeout:10000});
      assert.equal(await page.locator('#scout-title-input').inputValue(),'내가 고친 제목','늦은 답이 고친 칸을 덮지 않는다');
      assert.equal(await page.locator('#scout-emotion').inputValue(),'벅참','늦은 답이 빈 칸만 채운다');
      assert.deepEqual(errors,[]);
    });
    // 취소: 기다리던 요청이 끊기고 안내가 사라지며 규칙 초안은 그대로 둔다.
    const never=(r,state)=>{
      const req=r.request();
      req.on('close',()=>{state.scoutAborted=true;});
      req.signal?.()?.addEventListener?.('abort',()=>{state.scoutAborted=true;});
      return new Promise(()=>{});
    };
    await withScoutBrowser({width,height,scoutReply:never},async({page,state,errors})=>{
      await openScoutForTest(page);
      const ruleTitle=await page.locator('#scout-title-input').inputValue();
      await page.waitForSelector('#scout-ai-waiting:not([hidden])',{timeout:8000});
      await page.locator('#scout-ai-cancel').click();
      await page.waitForFunction(()=>document.getElementById('scout-ai-waiting')?.hidden===true,null,{timeout:8000});
      assert.equal(await page.locator('#scout-title-input').inputValue(),ruleTitle,'취소해도 규칙 초안은 그대로 둔다');
      assert.equal(await page.evaluate(()=>document.getElementById('scout-ai-notice').hidden),true,'취소하면 안내가 사라진다');
      await page.waitForFunction(()=>window.__scoutAborted===true,null,{timeout:5000}).catch(()=>{});
      await page.waitForTimeout(300);
      assert.ok(state.scoutRequests>=1,'초안 요청을 보냈다');
      assert.deepEqual(errors,[]);
    });
    // unavailable: 만들 수 없으면 안내 한 줄을 보인다.
    const unavail=(r)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({title:'',tags:[],new_tag_suggestions:[],emotions:[],status:'unavailable'})});
    await withScoutBrowser({width,height,scoutReply:unavail},async({page,errors})=>{
      await openScoutForTest(page);
      await page.waitForFunction(()=>{const n=document.getElementById('scout-ai-notice');return n&&!n.hidden&&n.textContent.includes('지금은 AI 초안을 만들 수 없어요');},null,{timeout:10000});
      assert.equal(await page.locator('#scout-ai-waiting').isHidden(),true);
      assert.equal(await page.locator('#scout-ai-notice').isVisible(),true,'만들 수 없음 안내가 눈에 보인다');
      assert.match(await page.locator('#scout-ai-notice').textContent(),/직접 채워 주세요/);
      assert.deepEqual(errors,[]);
    });
    // 저장: 기다리는 중에 저장을 누르면 요청을 끊고 저장한다.
    let saved=0;
    await withScoutBrowser({width,height,scoutReply:never},async({page,state,errors})=>{
      await openScoutForTest(page);
      await page.waitForSelector('#scout-ai-waiting:not([hidden])',{timeout:8000});
      await page.locator('#scout-save').click();
      await page.waitForFunction(()=>!document.getElementById('scout-panel')?.open,null,{timeout:8000});
      const deadline=Date.now()+6000;
      while(!state.puts.length&&Date.now()<deadline)await page.waitForTimeout(100);
      assert.ok(state.puts.length>=1,'기다리는 중 저장할 수 있다');
      saved=state.puts.length;
      assert.deepEqual(errors,[]);
    });
    assert.ok(saved>=1);
  }
});

// #823: 틱톡 링크는 AI를 부르지 않고 안내 한 줄만 보인다.
test('#823 틱톡 링크는 AI 초안 안내만 보이고 요청은 보내지 않는다',{skip:skip952||undefined},async()=>{
  await withScoutBrowser({width:390,height:844},async({page,state,errors})=>{
    await page.evaluate(()=>document.getElementById('write-menu').click());
    await page.waitForSelector('#write-panel[open]',{timeout:9000});
    await page.locator('#quick-url').fill('https://www.tiktok.com/@testuser/video/1234567890123456789');
    await page.locator('#quick-scout').click();
    await page.waitForSelector('#scout-panel[open]',{timeout:8000});
    await page.waitForFunction(()=>{const n=document.getElementById('scout-ai-notice');return n&&!n.hidden&&n.textContent.includes('이 링크는 AI 초안을 지원하지 않아요');},null,{timeout:8000});
    assert.equal(await page.locator('#scout-ai-notice').isVisible(),true,'지원하지 않음 안내가 눈에 보인다');
    assert.match(await page.locator('#scout-ai-notice').textContent(),/직접 채워 주세요/);
    assert.equal(state.scoutRequests,0,'AI 초안 요청을 보내지 않는다');
    assert.deepEqual(errors,[]);
  });
});

test('#823 관련 연결 선택은 저장 뒤 양방향 링크가 되고 초안 열기만으로 저장되지 않는다',{skip:skip952||undefined},async()=>{
  await withScoutBrowser({width:1440,height:900,theme:'garden'},async({page,state,errors})=>{
    await openScoutForTest(page);
    assert.equal(state.puts.length,0);
    const next=await page.locator('#scout-connect option').nth(1).getAttribute('value');
    const [chosenTree,chosenMoment]=JSON.parse(next);
    await page.locator('#scout-connect').selectOption(next);
    await page.locator('#scout-connection-mode').selectOption('related');
    await page.locator('#scout-title-input').fill('관련 연결로 저장한 순간');
    await page.locator('#scout-save').click();
    await page.waitForFunction(()=>!document.getElementById('scout-panel')?.open,null,{timeout:8000});
    await page.waitForFunction(()=>window.LT41?.trees?.some(t=>t.moments.some(m=>m.title==='관련 연결로 저장한 순간')),
      null,{timeout:10000});
    const pair=await page.evaluate(treeId=>{
      const tree=window.LT41.trees.find(t=>t.id===treeId);
      const added=tree.moments.find(m=>m.title==='관련 연결로 저장한 순간');
      return {added,tree};
    },chosenTree);
    const parent=pair.tree.moments.find(m=>m.id===chosenMoment);
    assert.ok(pair.added?.links.includes(chosenMoment),'새 순간에서 기존 순간으로 관련 연결: '+JSON.stringify({added:pair.added,existing:parent,chosenTree,chosenMoment,puts:state.puts.length}));
    assert.ok(parent?.links.includes(pair.added.id),'기존 순간에서도 새 순간 관련 연결');
    const deadline=Date.now()+6000;
    while(!state.puts.length&&Date.now()<deadline)await page.waitForTimeout(100);
    assert.ok(state.puts.length>=1,'관련 연결 저장 후 기존 작업공간 저장 요청이 발생한다');
    assert.deepEqual(errors,[]);
  });
});

// #788 공유 주소를 창에 채우고, 체험에서는 저장하지 않는다. 설치 안내는 조건 맞을 때만 한 줄.
test('#788 공유 주소로 쉬운 추가 창을 열고 체험에서는 저장하지 않는다', () => {
  const url = 'https://www.youtube.com/watch?v=abc12345678';
  const real = harness638();
  real.api.openQuick(url);
  assert.equal(real.els['quick-url'].value, url, '주소가 채워진다');
  assert.equal(real.els['quick-demo-note'].hidden, true, '실제 담기에서는 체험 줄이 없다');

  const demo = harness638();
  demo.api.openQuick(url, { demo: true });
  assert.equal(demo.els['quick-url'].value, url);
  assert.equal(demo.els['quick-demo-note'].hidden, false);
  assert.ok(String(demo.els['quick-demo-note'].textContent).includes(SHARE_DEMO_NOTICE));
  demo.api.submitQuick({ preventDefault() {} });
  assert.deepEqual(demo.calls.apply, [], '체험에서는 저장하지 않는다');
  assert.ok(demo.calls.notify.some((line) => String(line).includes('체험에서는')), '제출하면 체험 안내를 띄운다');
});

test('#788 홈 화면 추가 안내는 안드로이드 크롬·설치 전에 처음 세 번만 보인다', () => {
  const agent = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36';
  const file = new Map();
  const storage = {
    getItem: (key) => (file.has(key) ? file.get(key) : null),
    setItem: (key, value) => file.set(key, String(value)),
    removeItem: (key) => file.delete(key)
  };
  for (let i = 0; i < 3; i++) {
    const h = harness638({ hintStorage: storage, userAgent: agent, standalone: false });
    h.api.openQuick();
    assert.equal(h.els['quick-install-hint'].hidden, false, `${i + 1}번째는 보인다`);
    assert.equal(h.els['quick-install-hint'].textContent, INSTALL_HINT_TEXT);
  }
  assert.equal(storage.getItem(INSTALL_HINT_KEY), '3', '세 번 보여준 것을 기억한다');
  const fourth = harness638({ hintStorage: storage, userAgent: agent, standalone: false });
  fourth.api.openQuick();
  assert.equal(fourth.els['quick-install-hint'].hidden, true, '네 번째는 숨는다');

  const iphone = harness638({ hintStorage: storage, userAgent: 'Mozilla/5.0 (iPhone) Version/17.0 Mobile Safari/604.1', standalone: false });
  iphone.api.openQuick();
  assert.equal(iphone.els['quick-install-hint'].hidden, true, '아이폰은 숨는다');
  const installed = harness638({ hintStorage: storage, userAgent: agent, standalone: true });
  installed.api.openQuick();
  assert.equal(installed.els['quick-install-hint'].hidden, true, '이미 설치했으면 숨는다');
});

// #2553: 설치 단추·설치 뒤 안내·아이폰 그림 안내의 표시 조건은 순수 판정이 정한다.
test('#2553 설치 단추 판정: 신호가 있고 설치 전이며 닫지 않았을 때만 보인다', () => {
  assert.equal(installPromptWanted({ promptReady: true, standalone: false, dismissed: false }), true);
  assert.equal(installPromptWanted({ promptReady: false, standalone: false, dismissed: false }), false, '신호 전에는 보이지 않는다');
  assert.equal(installPromptWanted({ promptReady: true, standalone: true, dismissed: false }), false, '이미 설치했으면 보이지 않는다');
  assert.equal(installPromptWanted({ promptReady: true, standalone: false, dismissed: true }), false, '닫았으면 다시 보이지 않는다');
  assert.equal(installPromptWanted(), false, '아무것도 없으면 보이지 않는다');
});

test('#2553 설치 뒤 안내 판정: standalone에서 설치 직후 한 번만', () => {
  assert.equal(installWelcomeWanted({ standalone: true, justInstalled: true, welcomed: false }), true);
  assert.equal(installWelcomeWanted({ standalone: true, justInstalled: true, welcomed: true }), false, '이미 안내했으면 다시 띄우지 않는다');
  assert.equal(installWelcomeWanted({ standalone: false, justInstalled: true, welcomed: false }), false, '설치한 창으로 열렸을 때만 알린다');
  assert.equal(installWelcomeWanted({ standalone: true, justInstalled: false, welcomed: false }), false, '예전부터 설치한 사람에게는 띄우지 않는다');
  assert.ok(INSTALL_WELCOME_TEXT.includes('공유'), '안내 문구는 공유로 바로 담는다는 뜻을 말한다');
  assert.ok(INSTALL_PROMPT_DISMISSED_KEY && INSTALL_JUST_INSTALLED_KEY && INSTALL_WELCOMED_KEY, '기억 키가 있다');
});

test('#2553 아이폰 사파리 판정: 사파리에서만, 설치 뒤·다른 브라우저는 제외', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
  assert.equal(isIosSafari(safari, false), true);
  assert.equal(isIosSafari(safari, true), false, '이미 설치했으면 그림을 보이지 않는다');
  assert.equal(isIosSafari(safari.replace('Safari/604.1', 'CriOS/120.0 Safari/604.1'), false), false, '아이폰 크롬은 사파리 안내가 아니다');
  assert.equal(isIosSafari('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36', false), false, '안드로이드는 아니다');
  assert.equal(isIosSafari('', false), false);
});

// #2380: AI에게 묻기 — 묻고 글자가 오고 제안 적용(손대지 않은 칸만)·취소·한도 문구·꺼짐 숨김.
const REQUIRE2380 = process.env.LT_2380_REQUIRE === '1';
const assistSseBody = (status, proposals) => [
  ': ping',
  'data: {"choices":[{"delta":{"content":"이 영상은 최신 트리가 어울려요."}}]}',
  `event: done\ndata: ${JSON.stringify({ status, rank: 1, elapsed_ms: 900, proposals })}`,
  ''
].join('\n\n');
test('2380 실행: AI에게 묻기 대화와 제안 적용·취소·한도·꺼짐(390·1440)', {skip:skip952||(REQUIRE2380?undefined:'LT_2380_REQUIRE=1 에서만 실행'),timeout:300000}, async () => {
  const shotDir = path.join(tmpdir(), 'lt-2380-screens');
  await mkdir(shotDir, { recursive: true });
  for (const width of [390, 1440]) {
    let proposalTreeId = '';
    await withScoutBrowser({ width, height: width === 390 ? 844 : 900, assistEnabled: true,
      assistFulfill: async (r) => {
        await new Promise((resolve) => setTimeout(resolve, 700));
        return r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: assistSseBody('ok', {
          title: 'AI가 제안한 제목', tags: ['가수:AI가수'], memo: 'AI가 같이 쓴 메모', tree_id: proposalTreeId
        }) });
      } }, async ({ page, state, errors }) => {
      await openScoutForTest(page);
      assert.equal(await page.locator('#assist-box').isVisible(), true, '스위치가 켜져 있으면 입구가 보인다');
      // #2450 B: 입구 단추는 스크롤 없이 보여야 한다 — 390·1440 모두 단추 전체가 뷰포트 안에 있다.
      const openBox = await page.locator('#assist-open').boundingBox();
      assert.ok(openBox && openBox.y >= 0 && openBox.y + openBox.height <= (width === 390 ? 844 : 900),
        `AI 도우미 입구가 뷰포트 안에 있다(${width}): ${JSON.stringify(openBox)}`);
      assert.match(await page.locator('#assist-open').textContent(), /도우미/, '입구 표기가 도우미임이 드러난다');
      const currentTree = await page.locator('#scout-tree').inputValue();
      proposalTreeId = await page.evaluate((selected) => {
        const ids = [...document.querySelectorAll('#scout-tree option')].map((o) => o.value).filter(Boolean);
        return ids.find((id) => id !== selected) || '';
      }, currentTree);
      assert.ok(proposalTreeId, '제안할 다른 트리가 있다');
      await page.locator('#scout-title-input').fill('내가 고친 제목');
      await page.locator('#assist-open').click();
      await page.locator('#assist-input').fill('이 영상은 어느 트리가 좋아요?');
      await page.locator('#assist-send').click();
      await page.waitForSelector('#assist-waiting:not([hidden])', { timeout: 8000 });
      assert.match(await page.locator('#assist-waiting').textContent(), /답을 쓰고 있어요/);
      await page.waitForFunction(() => document.querySelector('#assist-apply')?.hidden === false, null, { timeout: 10000 });
      assert.match(await page.locator('#assist-messages').textContent(), /이 영상은 최신 트리가 어울려요/);
      assert.equal(state.assistRequests, 1);
      await page.locator('#assist-apply').scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(shotDir, `assist-done-${width}.png`) });
      await page.locator('#assist-apply').click();
      assert.equal(await page.locator('#scout-title-input').inputValue(), '내가 고친 제목', '고친 제목은 덮지 않는다');
      assert.equal(await page.locator('#scout-note').inputValue(), 'AI가 같이 쓴 메모', '손대지 않은 메모 칸은 채운다');
      assert.match(await page.locator('#scout-tags').inputValue(), /가수:AI가수/, '손대지 않은 태그 칸은 제안으로 채운다');
      assert.equal(await page.locator('#scout-tree').inputValue(), proposalTreeId, '고르지 않은 트리는 제안 트리로 바꾼다');
      assert.equal(state.puts.length, 0, '적용은 저장하지 않는다');
      assert.deepEqual(errors, []);
    });
  }
  // 취소: 기다리는 동안 취소 단추를 누르면 요청이 끊기고 답이 오지 않는다.
  await withScoutBrowser({ width: 390, assistEnabled: true,
    assistFulfill: async (r) => {
      await new Promise((resolve) => setTimeout(resolve, 4000));
      try { return await r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: assistSseBody('ok', { title: '늦은 제안' }) }); }
      catch { return undefined; }
    } }, async ({ page, state }) => {
    await openScoutForTest(page);
    await page.locator('#assist-open').click();
    await page.locator('#assist-input').fill('천천히 답해 주세요');
    await page.locator('#assist-send').click();
    await page.waitForSelector('#assist-waiting:not([hidden])', { timeout: 8000 });
    await page.locator('#assist-cancel').click();
    await page.waitForFunction(() => document.querySelector('#assist-waiting')?.hidden === true, null, { timeout: 8000 });
    assert.equal(await page.locator('#assist-apply').isHidden(), true, '취소 뒤에는 적용 단추가 없다');
    assert.equal(state.puts.length, 0);
  });
  // 한도와 unavailable 문구.
  for (const [status, expected] of [
    ['limited', '오늘은 여기까지예요. 내일 다시 물어봐 주세요'],
    ['unavailable', '지금은 답할 수 없어요']
  ]) {
    await withScoutBrowser({ width: 390, assistEnabled: true,
      assistFulfill: async (r) => r.fulfill({ status: 200, contentType: 'text/event-stream; charset=utf-8', body: assistSseBody(status, {}) }) },
      async ({ page }) => {
        await openScoutForTest(page);
        await page.locator('#assist-open').click();
        await page.locator('#assist-input').fill('물어봐요');
        await page.locator('#assist-send').click();
        await page.waitForFunction((text) => document.querySelector('#assist-notice')?.textContent === text, expected, { timeout: 10000 });
        assert.equal(await page.locator('#assist-apply').isHidden(), true);
        if (status === 'limited') await page.screenshot({ path: path.join(shotDir, 'assist-limited-390.png') });
      });
  }
  // 스위치가 꺼져 있으면 입구 자체가 보이지 않는다.
  await withScoutBrowser({ width: 390, assistEnabled: false }, async ({ page }) => {
    await openScoutForTest(page);
    assert.equal(await page.locator('#assist-box').isHidden(), true, '꺼져 있으면 AI에게 묻기 입구가 보이지 않는다');
  });
});
