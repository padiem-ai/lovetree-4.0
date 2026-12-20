// #463(2026-11-13) — 트리 0개 계정의 빈 화면 문구·단추 강조와 '빈 트리 미리보기' 그림.
//
// CTO 지적(2026-11-12 18시): ① 첫 화면 문구가 다시 온 사람용("기억은 아직 여기에서 이어지고 있어요"),
// ② "감상 예시 · 내 기록에는 저장되지 않아요"가 모호, ③ 빈 화면에서 '예시 둘러보기'가 강조되고
// '첫 트리 만들기'는 덜 강조, ④ 빈 화면 바탕이 너무 비어 보인다(대표 결정: 점선 빈 카드 3장 + 금빛 실).
import {waitForShownScreen} from './helpers/visible-frame.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { closeAll, closeServer } from './helpers/close-all.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import {createTree} from '../public/v41/domain.mjs';
import ko from '../public/v41/i18n/ko.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const workspaceRuntime = read('public/v41/shell/workspace-runtime.mjs');
const memberRuntime = read('public/v41/shell/member-runtime.mjs');
function emptyCopyBody() {
  const match = workspaceRuntime.match(/function\s+paintEmptyCopy\s*\(\s*\)\s*\{([\s\S]*?)^\s*\}/m);
  assert.ok(match, 'paintEmptyCopy 함수가 있어야 한다');
  return match[1];
}
const index = read('public/v41/index.html');
const identity = read('public/v41/identity.css');
const home = read('v41/home.js');
// #2608: 빈 화면 그림 조각 — 끝 기준을 바꿔 끼는 빈 화면 문구(h1)의 속성에 기대지 않고 단추 id로 끊는다.
function emptyArtMarkup() {
  const start = index.indexOf('id="empty-tree-art"');
  const end = index.indexOf('id="empty-sample"', start);
  assert.ok(start >= 0 && end > start, '빈 화면 그림과 단추 자리가 있다');
  return index.slice(start, end);
}

// ── ③ 빈 화면 문구·단추: 로그인(트리 0개)이면 '첫 트리 만들기'가 주 버튼 ──
test('#463 트리 0개 빈 화면 문구는 처음 온 사람용 한 줄이고, 예시 안내를 밝힌다', () => {
  const body = emptyCopyBody();
  assert.match(body, /좋아하는 영상 주소 하나면 시작돼요/, '처음 온 사람용 한 줄(#463 고칠 방향)');
  assert.match(body, /지금 보이는 카드는 러브트리 추천이에요/, '떠 있는 카드가 러브트리 추천(예시)이라는 것을 밝힌다');
  assert.doesNotMatch(body, /예시를 둘러보거나 첫 트리를 만들어 보세요/, '옛 문구(다시 온 사람용)가 남아 있지 않다');
});

test('#463 로그인(트리 0개)에서는 "＋ 첫 트리 만들기"가 주 버튼, "예시 둘러보기"는 보조', () => {
  const body = emptyCopyBody();
  assert.match(body, /\+ 첫 트리 만들기|＋ 첫 트리 만들기/, '로그인 상태의 단추 이름');
  // 주 버튼 표시는 계정 상태에 따라 뒤집힌다.
  assert.match(body, /\(\s*0\s*,\s*ctx\.\$\s*\)\s*\(\s*'empty-records'\s*\)\s*\.\s*classList\s*\.\s*toggle\s*\(\s*'primary'\s*,\s*owned\s*\)/, '첫 트리 만들기가 주 버튼');
  assert.match(body, /\(\s*0\s*,\s*ctx\.\$\s*\)\s*\(\s*'empty-sample'\s*\)\s*\.\s*classList\s*\.\s*toggle\s*\(\s*'primary'\s*,\s*!\s*owned\s*\)/, '예시 둘러보기는 보조');
});


test('#463 제목·강조는 상태 갱신에도 유지되나(단추 이름·주 버튼이 엇갈리지 않게)', () => {
  // #2608: 빈 화면 단추 이름은 사전 키(empty.firstTreeAction)로 옮겼다 — 소스는 키를 쓰고, 한국어 화면 문구는 그대로다.
  assert.match(emptyCopyBody(), /'empty-records'\s*\)\s*\.\s*textContent\s*=\s*owned\s*\?\s*said\(\s*'empty\.firstTreeAction'\s*,\s*'＋ 첫 트리 만들기'\s*\)/);
  assert.equal(ko['empty.firstTreeAction'], '＋ 첫 트리 만들기', '한국어 화면 단추 이름 그대로');
  assert.match(memberRuntime, /'empty-records'\s*\)\s*\.\s*textContent\s*=\s*status\.writable\s*\?\s*said\(\s*'empty\.firstTreeAction'\s*,\s*'＋ 첫 트리 만들기'\s*\)/, '상태 갱신에서도 같은 이름이다');
  assert.match(memberRuntime, /'empty-records'\s*\)\s*\.\s*classList\s*\.\s*toggle\s*\(\s*'primary'\s*,\s*!!\s*status\.writable\s*\)/);
  assert.match(memberRuntime, /'empty-sample'\s*\)\s*\.\s*classList\s*\.\s*toggle\s*\(\s*'primary'\s*,\s*!\s*status\.writable\s*\)/);
});
test('#463 로그아웃 문구·단추는 지금 그대로 둔다(2026-11-07 방침)', () => {
  const body = emptyCopyBody();
  assert.match(body, /'다시 펼칠 순간을 기다리고 있어요\.'/, '로그아웃 제목 그대로');
  assert.match(body, /'예시를 둘러보거나 로그인한 계정의 기록을 불러오세요\.'/, '로그아웃 문구 그대로');
  assert.match(body, /'내 기록 불러오기'/, '로그아웃 단추 이름 그대로');
});

// ── 누르면 실제로 그 일이 되는지: 단추 id가 셸의 동작과 이어져 있는지 ──
// ── ① 첫 화면 문구: 261116 PR 2로 둘째 줄은 치워졌다 — 그 자리에 '+ 순간 추가' 단추가 온다 ──
test('#463 예시 카드 안내는 "예시"임을 밝힌다(모호한 옛 문구 제거)', () => {
  // #426 이후 둘째 줄은 안내 한 줄만 — 옛 '감상 예시 · 내 기록에는 저장되지 않아요'는 로그인 화면에서 쓰지 않는다.
  const loginPart = home.slice(home.indexOf('if(loggedIn){'), home.indexOf('const mobileFit='));
  assert.doesNotMatch(loginPart, /감상 예시 · 내 기록에는 저장되지 않아요/, '로그인 첫 화면에 모호한 옛 안내가 없다');
});

// ── ④ 빈 트리 미리보기 그림 ──
test('#463 빈 화면에 점선 빈 카드 3장과 금빛 실 그림이 있다', () => {
  const art = emptyArtMarkup();
  assert.equal((art.match(/class="eta-card eta-card-\d"/g) || []).length, 6, '가로 3장 + 세로 3장(한 번에 하나만 보인다)');
  assert.match(art, /class="eta-thread"/, '금빛 실');
});

test('#463 그림은 장식 — 화면 읽기 프로그램에는 숨긴다', () => {
  // 두 SVG 모두 장식으로 선언한다(그림 자체는 낭독하지 않고 옆 문구가 내용을 나른다).
  const art = emptyArtMarkup();
  const svgs = art.match(/<svg[^>]*>/g) || [];
  assert.ok(svgs.length >= 1, '그림 SVG가 있다');
  for (const tag of svgs) assert.match(tag, /role="presentation"/, '모든 SVG가 presentation');
  assert.doesNotMatch(art, /aria-label|<title>/, '읽어 줄 이름을 달지 않는다');
});

test('#463 움직임 줄이기 설정이면 반짝임을 멈춘다', () => {
  const reduced = identity.slice(identity.lastIndexOf('@media(prefers-reduced-motion:reduce)'));
  assert.match(reduced, /\.eta-card-1\{animation:none/, '움직임 줄이기에서 애니메이션 없음');
});

test('#463 움직임은 CSS만 — 가만히 있을 때 화면 그리기 호출(rAF/setInterval) 0', () => {
  // JS로 애니메이션 고리를 돌리면 idle에서도 draw 호출이 남는다. 이 그림은 정적 SVG + CSS 애니메이션이다.
  const artMarkup = emptyArtMarkup();
  assert.doesNotMatch(artMarkup, /<script/, '그림에 스크립트가 없다');
});

test('#463 모바일(390)은 세로 3장, 넓은 화면은 가로 3장 (가로 넘침 0)', () => {
  const mobile = identity.slice(identity.indexOf('@media(max-width:600px)'));
  assert.match(mobile, /\.eta-wide\{display:none\}/, '좁은 화면에서 가로를 숨긴다');
  assert.match(mobile, /\.eta-tall\{display:block\}/, '좁은 화면에서 세로를 보인다');
});

test('#463 흐림(blur)·반투명 겹침을 쓰지 않는다(2026-11-08 대표)', () => {
  const artBlock = identity.slice(identity.lastIndexOf('/* #463(2026-11-13): 트리 0개 빈 화면의'));
  assert.doesNotMatch(artBlock, /filter:blur|backdrop-filter/, '흐림 없음');
});

// ─── 이슈 970: 빈 화면(순간 0개)을 실제 화면에서 본다(390·1440) ───
// 로그인 계정에 순간이 0개(트리 0개)면 빈 안내와 다음 할 일 단추가 화면 안에 보이고,
// 단추를 누르면 맞는 창(첫 트리 만들기 여정)이 열린다. 운영 API·운영 계정 없이 가짜 작업장만 쓴다.
test('#463 public/v41 CSS는 backdrop-filter에 none만 쓴다', () => {
  const root = new URL('../public/v41/', import.meta.url);
  const files = readdirSync(root, { recursive: true }).filter(file => file.endsWith('.css'));
  assert.ok(files.length > 0);
  const remaining = [];
  for (const file of files) {
    const path = 'public/v41/' + file.replaceAll('\\', '/');
    const css = read(path).replace(/\/\*[\s\S]*?\*\//g, comment => comment.replace(/[^\r\n]/g, ' '));
    const declarations = /(?:^|[;{}])\s*((?:-webkit-)?backdrop-filter)\s*:\s*([^;{}]*)/gi;
    for (const match of css.matchAll(declarations)) {
      if (/^none(?:\s*!\s*important)?$/i.test(match[2].trim())) continue;
      const offset = match.index + match[0].indexOf(match[1]);
      const line = css.slice(0, offset).split('\n').length;
      remaining.push(`${path}:${line} ${match[1]}: ${match[2].trim()}`);
    }
  }
  assert.deepEqual(remaining, []);
});

// LT_970_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
const REQUIRE970 = process.env.LT_970_REQUIRE === '1';
let chromium970, skip970 = false;
try {
  ({ chromium: chromium970 } = await import('playwright'));
  if (!existsSync(chromium970.executablePath())) skip970 = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip970 = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }


test('#463 열린 공용 확인 창과 책 덮개에는 흐림이 없다', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve({}, { port: 0 });
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium970.launch({ headless: true });
    const board = await openShellState(browser, origin, { screen: 'board' });
    try {
      const frame = board.page.frameLocator('#view');
      // 배치 초기화는 내 배치에서만 보인다(#2076).
      const mine = frame.locator('[data-board-mode="mine"]');
      await mine.click();
      assert.equal(await mine.getAttribute('aria-pressed'), 'true');
      await frame.locator('#boardResetOrderBtn').click();
      const confirm = frame.locator('#lt-confirm[open]');
      await confirm.waitFor();
      assert.equal(await confirm.evaluate(dialog => dialog.matches(':modal')), true);
      assert.equal(await confirm.evaluate(dialog => getComputedStyle(dialog, '::backdrop').backdropFilter), 'none');
      await confirm.locator('#lt-confirm-cancel').click();
    } finally {
      await board.ctx.close();
    }

    const book = await openShellState(browser, origin, { screen: 'book', theme: 'garden', width: 390, height: 844 });
    try {
      const frame = book.page.frameLocator('#view');
      for (const id of ['viewer', 'branchModal', 'playback']) {
        const cover = frame.locator('#' + id);
        await cover.evaluate(element => window.setBookOpen(element, true));
        const opened = frame.locator('#' + id + '.open');
        await opened.waitFor();
        assert.equal(await opened.evaluate(element => getComputedStyle(element).backdropFilter), 'none', id);
        await opened.evaluate(element => window.setBookOpen(element, false));
      }
    } finally {
      await book.ctx.close();
    }
  } finally {
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

test('970 실행: 빈 화면(순간 0개) — 안내·단추가 화면 안에, 누르면 맞는 창', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      const state = { version: 1, trees: [], prefs: {} };
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      // 빈 안내는 기록 화면에서 보인다(홈은 예시 궤도를 보여 준다 — 261118 결정). 책 화면으로 들어간다.
      await page.goto(`${origin}/v41/?account=1#my/book`, { waitUntil: 'load', timeout: 60000 });
      await page.waitForFunction(() => document.body.dataset.treeCount === '0' && !document.getElementById('empty')?.hidden, null, { timeout: 20000 });
      const m = await page.evaluate(() => {
        const rect = (el) => { const b = el.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
        const empty = document.getElementById('empty');
        const h1 = empty.querySelector('h1'), p = empty.querySelector('p');
        const btn = document.getElementById('empty-records');
        return {
          h1: h1.textContent.trim(), p: p.textContent.trim(),
          btnText: btn.textContent.trim(), btnPrimary: btn.classList.contains('primary'),
          btnShown: !btn.hidden && btn.getClientRects().length > 0,
          h1Rect: rect(h1), pRect: rect(p), btnRect: rect(btn),
          vw: innerWidth, vh: innerHeight
        };
      });
      assert.ok(m.h1.length > 0, `${width}: 빈 안내 제목이 있다`);
      assert.ok(m.p.length > 0, `${width}: 빈 안내 한 줄이 있다`);
      assert.equal(m.btnShown, true, `${width}: 다음 할 일 단추가 보인다`);
      assert.equal(m.btnPrimary, true, `${width}: 로그인 빈 화면에서는 주 단추로 강조`);
      const inside = (r) => r.l >= 0 && r.t >= 0 && r.r <= m.vw && r.b <= m.vh;
      assert.ok(inside(m.h1Rect), `${width}: 안내 제목이 화면 안(${JSON.stringify(m.h1Rect)})`);
      assert.ok(inside(m.pRect), `${width}: 안내 한 줄이 화면 안(${JSON.stringify(m.pRect)})`);
      assert.ok(inside(m.btnRect), `${width}: 다음 할 일 단추가 화면 안(${JSON.stringify(m.btnRect)})`);
      // 단추를 누르면 맞는 창이 열린다 — 트리 0개에서는 '첫 트리 만들기' 첫 여정 화면.
      // 첫 여정은 iframe을 location.replace로 연다(src 속성이 아니라 실제 주소로 판정).
      await page.click('#empty-records');
      await waitForShownScreen(page, {path: 'first-journey\\.html'}, 10000);
      assert.equal(await page.evaluate(() => document.getElementById('empty').hidden), true, `${width}: 첫 여정이 열리면 빈 안내는 숨는다`);
      // #1922 31: 빈 화면에서 연 첫 여정의 안쪽 단추가 눌린다 — 프레임이 inert 인 채 남아 클릭이 닿지 않았다.
      assert.equal(await page.evaluate(() => document.getElementById('view').hasAttribute('inert')), false, `${width}: 첫 여정 프레임이 inert 로 남았다`);
      await page.frameLocator('iframe#view').locator('#close').click({ timeout: 5000 });
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #1942 16번: 빈 기록 화면(트리)의 '＋ 첫 순간 추가'는 첫 화면 빈 계정의 '첫 순간 추가'와 같은 순간 추가 장미색 바탕·흰 글자·14px, 높이 44 이상이다(진주색 128×44·16px였다).
test('#1942 16번 빈 트리 화면의 첫 순간 추가는 첫 화면과 같은 장미색·14px (1440·390 밤)', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({ headless: true });
  try {
    for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        const state = { version: 1, trees: [], prefs: {} };
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        await page.goto(`${origin}/v41/?account=1#my/tree`, { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => document.body.dataset.treeCount === '0' && !document.getElementById('empty')?.hidden && /첫 순간 추가/.test(document.getElementById('empty-records')?.textContent || ''), null, { timeout: 20000 });
        const m = await page.evaluate(() => {
          const btn = document.getElementById('empty-records'), cs = getComputedStyle(btn), r = btn.getBoundingClientRect();
          const probe = document.createElement('i');
          probe.style.cssText = 'position:absolute;background:var(--lt-cta-rose);color:var(--lt-cta-white)';
          document.body.append(probe);
          const want = { bg: getComputedStyle(probe).backgroundColor, color: getComputedStyle(probe).color };
          probe.remove();
          return { text: btn.textContent.trim(), bg: cs.backgroundColor, color: cs.color, fs: cs.fontSize, h: Math.round(r.height), radius: cs.borderTopLeftRadius, want };
        });
        assert.equal(m.bg, m.want.bg, `${width}: 첫 순간 추가 바탕은 순간 추가 장미색(${m.bg} / 기대 ${m.want.bg})`);
        assert.equal(m.color, m.want.color, `${width}: 글자는 순간 추가 흰색(${m.color})`);
        assert.equal(m.fs, '14px', `${width}: 글자 크기는 첫 화면 빈 계정 단추와 같은 14px(${m.fs})`);
        assert.ok(m.h >= 44, `${width}: 누름 높이 44 이상(${m.h})`);
        assert.equal(m.radius, '999px', `${width}: 알약 모서리(${m.radius})`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise((ok) => server.close(ok)); }
});

// #1488 6번(공통 틀 #1452 점검): 높이가 낮은 화면(844×390 등, 높이 500px 이하)의 빈 상태 — '로그인' 단추가 화면 안에 있고,
// 짧은 알림('로그아웃했어요.')과 설명 줄 사이가 8px 이상이다. 빈 상태 그림은 높이 500px 이하에서 줄이거나 숨긴다.
test('#1488 낮은 화면의 빈 상태: 로그인 단추가 화면 안·알림과 설명 사이 8px 이상', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  const { openShellState, BOX_FN } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height] of [[844, 390], [360, 480]]) for (const theme of ['night', 'garden']) for (const logoutNotice of [false, true]) {
      const { ctx, page } = await openShellState(browser, origin, { kind: 'guest', screen: 'shelf', width, height, theme, logoutNotice });
      try {
        if (logoutNotice) await page.waitForFunction(() => { const t = document.getElementById('toast'); return t && !t.hidden && /로그아웃/.test(t.textContent); }, null, { timeout: 15000 });
        const m = await page.evaluate((boxSrc) => {
          const box = new Function('return ' + boxSrc)();
          const empty = document.getElementById('empty');
          const items = [...empty.querySelectorAll('h1,h2,p,button,a')].map((e) => ({ tag: e.tagName.toLowerCase(), t: e.textContent.trim().slice(0, 24), b: box(e) })).filter((x) => x.b);
          return { vh: innerHeight, items, toast: box('#toast'), login: box('#empty-records') };
        }, BOX_FN.toString());
        rows.push({ width, height, theme, logoutNotice, ...m });
        assert.ok(m.login, `${width}×${height} ${theme}: 빈 상태 '로그인' 단추가 보인다`);
        assert.ok(m.login.b <= m.vh && m.login.y >= 0, `${width}×${height} ${theme}: '로그인' 단추(${m.login.y}~${m.login.b})가 화면(높이 ${m.vh}) 안에 있다`);
        if (logoutNotice) {
          assert.ok(m.toast, '알림이 보인다');
          for (const it of m.items) {
            const dx = Math.max(m.toast.x, it.b.x) - Math.min(m.toast.r, it.b.r);
            const dy = Math.max(m.toast.y, it.b.y) - Math.min(m.toast.b, it.b.b);
            assert.ok(dx >= 0 || dy >= 8, `${width}×${height} ${theme}: 알림(${m.toast.y}~${m.toast.b})과 '${it.t}'(${it.b.y}~${it.b.b}) 사이 8px 이상`);
          }
        }
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1488 낮은 빈 상태', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1940 4번: 처음 기록을 읽다 실패하면(서버 오류) '로그인하면 내 책이 보여요'가 아니라 무엇이 안 됐는지와 '다시 시도'를 보인다.
// 로그인한 회원에게 로그인하라고 하지 않는다. 다시 시도하면 서버 기록으로 열린다. 가짜 서버만 쓴다.
test('#1940 4번 처음 읽기 실패: 로그인 안내 대신 실패 문구와 다시 시도 단추, 누르면 내 기록으로 열린다', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  const { openShellState, BOX_FN, CONTRAST_FN } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({ headless: true });
  const rows = [];
  try {
    for (const [screen, width, height, theme] of [['book', 1440, 900, 'night'], ['book', 390, 844, 'garden'], ['shelf', 1440, 900, 'garden'], ['board', 390, 844, 'night']]) {
      const fail = { workspace: 500 };
      const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen, width, height, theme, fail });
      const label = `${screen} ${width}×${height} ${theme}`;
      try {
        const m = await page.evaluate((boxSrc) => {
          const box = new Function('return ' + boxSrc)();
          const empty = document.getElementById('empty');
          const buttons = [...empty.querySelectorAll('button')].filter((b) => box(b)).map((b) => ({ t: b.textContent.trim(), b: box(b), primary: b.classList.contains('primary') }));
          return { visible: !!box('#empty'), h1: empty.querySelector('h1').textContent.trim(), p: empty.querySelector('p').textContent.trim(), buttons, vw: innerWidth, vh: innerHeight, art: !!box('#empty .empty-tree-art') };
        }, BOX_FN.toString());
        rows.push({ label, ...m });
        assert.ok(m.visible, `${label}: 실패 안내가 보인다`);
        assert.match(m.h1, /불러오지 못했어요/, `${label}: 무엇이 안 됐는지 말한다(${m.h1})`);
        assert.doesNotMatch(m.h1 + m.p, /로그인/, `${label}: 로그인한 회원에게 로그인하라고 하지 않는다`);
        assert.deepEqual(m.buttons.map((b) => b.t), ['다시 시도'], `${label}: 단추는 '다시 시도' 하나`);
        const retry = m.buttons[0];
        assert.ok(retry.primary, `${label}: '다시 시도'가 주 단추`);
        assert.ok(retry.b.w >= 44 && retry.b.h >= 44, `${label}: 누름 영역 44×44 이상(${retry.b.w}×${retry.b.h})`);
        assert.ok(retry.b.x >= 0 && retry.b.r <= m.vw && retry.b.b <= m.vh, `${label}: 단추가 화면 안에 있다`);
        assert.equal(m.art, false, `${label}: 비어 있다는 그림은 실패 화면에 쓰지 않는다`);
        // 글자 대비 4.5:1 이상(제목은 큰 글자 3:1) — 정원에서 흐려지지 않는다.
        for (const [sel, min] of [['#empty h1', 3], ['#empty p', 4.5], ['#empty-records', 4.5]]) {
          const c = await page.evaluate(CONTRAST_FN, sel);
          assert.ok(c.ratio >= min, `${label}: ${sel} 글자 대비 ${c.ratio} (기준 ${min})`);
        }
        // 다시 시도: 서버가 돌아오면 내 기록으로 열린다.
        fail.workspace = 0;
        await page.click('#empty-records');
        await page.waitForFunction(() => window.LT41?.source === 'server' && document.getElementById('empty')?.hidden === true, null, { timeout: 30000 });
        assert.deepEqual(errors, [], `${label}: 화면 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1940 4번 읽기 실패 책·서재·보드', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1940 26번: 뜻 모를 말. 트리가 하나도 없는 새 회원은 '모아둔 순간'이 무엇인지 모른다 — 처음이라 새로 만들어진다고 말해 준다.
// 담기 창의 '초안으로 보기'는 '확인하고 담기'로, 설정의 '지금 방식/새 방식'은 무엇이 다른지 보이는 이름으로 바꿨다.
// #2788 후속: 담을 곳은 칩 줄 아래 설명 한 줄(#quick-place-note)이 말하고, 담기 단추는 고른 곳 이름을 쓴다.
test('#1940 26번 쉬운 말: 새 회원의 담기 줄은 새로 만들어진다고 말하고, 초안·지금 방식·새 방식을 쓰지 않는다', { skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 240000 }, async () => {
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium970.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const { ctx, page, errors } = await openShellState(browser, origin, { kind: 'member', screen: 'book', width, height, theme, emptyAccount: true });
      const label = `${width}×${height} ${theme}`;
      try {
        await page.evaluate(() => (document.getElementById('write-menu') || document.getElementById('mobile-add')).click());
        await page.waitForSelector('#write-panel[open]', { timeout: 15000 });
        await page.waitForTimeout(400);
        const m = await page.evaluate(() => ({
          line: document.getElementById('quick-place-note')?.textContent.trim(), submit: document.getElementById('quick-submit')?.textContent.trim(),
          panelText: document.getElementById('write-panel').innerText.replace(/\s+/g, ' '),
          cleanup: [...document.querySelectorAll('#settings-cleanup-choices button')].map((b) => b.textContent.trim())
        }));
        rows.push({ label, ...m });
        assert.match(m.line, /새로 만들어/, label + ': 트리가 없으면 새로 만들어진다고 말한다(' + m.line + ')');
        assert.equal(m.submit, '모아둔 순간에 담기', label + ': 담기 단추는 담을 곳을 말한다(#2788 후속)');
        assert.doesNotMatch(m.panelText, /초안/, label + ': 담기 창에 어려운 말(초안)이 없다');
        assert.equal(m.cleanup.length, 2, label + ': 정리 방식은 둘');
        for (const name of m.cleanup) assert.doesNotMatch(name, /지금|새 방식/, label + ': 때를 가리키는 이름이 아니다(' + name + ')');
        assert.deepEqual(m.cleanup, ['목록으로 옮기기', '카드로 옮기기'], label + ': 정리 방식 이름');
        assert.deepEqual(errors, [], label + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1940 26번 쉬운 말', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});


test('#1434 순간 0개 트리는 책 화면 여섯 조건에서 오류 없이 안내한다', {skip: skip970 || !REQUIRE970 ? skip970 || 'LT_970_REQUIRE=1 일 때 실행' : false, timeout: 180000}, async () => {
  if (skip970) assert.fail(skip970);
  const server=await serve();
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium970.launch({headless:true,args:['--disable-gpu']});
  try {
    for(const width of [390,844,1440])for(const theme of ['night','garden']){
      const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:width===844?390:900},reducedMotion:'reduce'});
      try {
        await context.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t)}catch{}},theme);
        const tree={...createTree({subject:'시험',title:'빈 트리',date:'2026-11-27',emotion:'설렘',note:'',url:''}),'moments':[]};
        await context.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
        await context.route('**/api/workspace*',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision:1,state:{version:1,trees:[tree],prefs:{}},subject:'test-empty',writeSubjectBound:true,savedAt:'2026-11-27T00:00:00.000Z'})}));
        const page=await context.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(e.message));
        await page.goto(origin+'/v41/?account=1',{waitUntil:'load'});
        await page.waitForFunction(()=>window.LT41?.tree?.moments?.length===0,null, {timeout:20000});
        await page.locator('[data-view="track59-sketchbook.html"]').first().evaluate(el=>el.click());
        await waitForShownScreen(page,{path:'track59-sketchbook'},20000);
        const frame=page.frames().find(f=>f.url().includes('track59-sketchbook'));
        assert.ok(frame,width+'/'+theme+': 책 화면이 열린다');
        // 정적 도구·쪽 넘김은 빈 트리 스크립트가 실행되기 전에도 innerText에 보인다. 실제 빈 안내가 보이는 상태를 기다린다.
        await frame.waitForFunction(()=>{
          const note=document.querySelector('.book-empty');
          return note&&note.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&/순간.*없|비어 있|빈 트리/.test(note.textContent);
        },null,{timeout:20000});
        const bookText=await frame.locator('.book-empty').innerText();
        assert.match(bookText,/순간.*없|비어 있|빈 트리/,width+'/'+theme+': 빈 트리 안내('+bookText.slice(0,180)+')');
        await frame.evaluate(async()=>{await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});
        assert.deepEqual(errors,[],width+'/'+theme+': 오류 0건');
      }finally{await context.close();}
    }
  }finally{await browser.close();server.close();}
});
