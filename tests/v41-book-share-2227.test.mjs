import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';

// 크롬이 없는 곳(npm test)에서는 건너뛰고, LT_BOOK_2227_REQUIRE=1(CI 화면 잡)에서는 건너뜀을 실패로 본다.
const REQUIRE = process.env.LT_BOOK_2227_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 시험을 건너뜀';
}
import {serve} from './helpers/screen-audit.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';
import {checkFrameViews} from './helpers/view-probe.mjs';

// #2227: 책 화면 '공유' 단추 글자 가운데 맞춤 + 2장 보기 고른 쪽 표시(분홍 테두리 제거, 키보드 초점 링 유지).
// 헤드리스 실제 브라우저에서 390·1440 밤 화면을 재고, 값은 수치로 판정한다.
const tree0 = createTree({subject: '시험', title: '가짜 트리', emotion: '설렘', date: '2026-12-01', url: '', note: ''}, '2026-12-01T00:00:00Z');
const tree = addMoment(tree0,
  {subject: "시험", title: "둘째", emotion: "설렘", date: "2026-12-02", url: "", note: ""}, tree0.moments[0].id);
const workspace = {revision: 1, state: {version: 1, trees: [tree], prefs: {}}, subject: 'm-2227', writeSubjectBound: true, savedAt: '2026-12-01T00:00:00Z'};

// 밤 테마 책 화면을 열고 fn(frame)의 결과를 돌려준 뒤 컨텍스트를 닫는다.
async function withBook(browser, base, width, fn) {
  const context = await browser.newContext({ locale: 'ko-KR',viewport: {width, height: width === 390 ? 844 : 900}, colorScheme: 'dark', reducedMotion: 'reduce'});
  try {
    await context.addInitScript(v => { try { localStorage.setItem('lt41.theme', v); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, 'night');
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname === '/api/workspace') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify(workspace)});
      if (url.pathname === '/api/account') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, email: 'm@example.invalid', subject: workspace.subject})});
      if (url.pathname === '/api/shares') return route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({shares: [], nextCursor: null})});
      if (url.pathname.startsWith('/api/')) return route.fulfill({status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}'});
      return route.continue();
    });
    const page = await context.newPage();
    await page.goto(base + '/v41/?account=1#book', {waitUntil: 'load', timeout: 20000});
    await page.waitForTimeout(1500);
    return await fn(page, page.frameLocator('#view').locator('body'));
  } finally { await context.close(); }
}

async function measure(browser, base, width) {
  return withBook(browser, base, width, (page, body) => body.evaluate(() => {
    const el = document.getElementById('book-share-direct');
    // #2567: AI 입구가 들어간 390 책 줄에서는 공유가 ⋯ 메뉴 맨 위에 접힐 수 있다 — 접혔으면 메뉴를 열어 잰다.
    const menu = el.closest('.lt-toolbar-menu');
    const folded = !!menu;
    if (folded && menu.hidden) document.querySelector('.lt-toolbar-more')?.click();
    const box = n => { const b = n.getBoundingClientRect(); return {left: b.left, right: b.right, cy: b.top + b.height / 2, h: b.height}; };
    const range = document.createRange(); range.selectNodeContents(el);
    const text = range.getBoundingClientRect();
    const sibs = [...el.parentElement.children].filter(b => b !== el && b.offsetParent).map(box);
    const cs = getComputedStyle(el);
    const focus = document.querySelector('#leftPage .moment.focused, #rightPage .moment.focused');
    return {share: box(el), textCy: text.top + text.height / 2, textCx: text.left + text.width / 2,
      padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight), deco: cs.textDecorationLine, sibs,
      folded, menuFirst: folded ? menu.firstElementChild === el : false,
      focusOutline: focus ? getComputedStyle(focus).outlineStyle : null};
  }));
}

// 오른쪽 쪽을 골라도 분홍 테두리가 없어야 하고, Tab으로 옮긴 초점 링은 보여야 한다.
async function spreadProbe(browser, base) {
  return withBook(browser, base, 1440, async (page, body) => {
    const outlines = () => body.evaluate(() => [...document.querySelectorAll('#leftPage .moment.focused, #rightPage .moment.focused')].map(n => getComputedStyle(n).outlineStyle));
    // 고른 항목 표시는 책 렌더 뒤 타이머로 붙는다. 고정 대기 대신 붙을 때까지 기다린다(부하 시 흔들림 방지).
    let before = [];
    for (let i = 0; i < 50 && before.length === 0; i++) { before = await outlines(); if (!before.length) await page.waitForTimeout(200); }
    assert.ok(before.length > 0, '2장 보기 고른 항목이 있어야 한다');
    const right = page.frameLocator('#view').locator('#rightPage [data-moment]').first();
    await right.click();
    await page.waitForTimeout(400);
    const afterRight = await outlines();
    // Tab으로 쪽 안 단추까지 이동해 초점 링을 잰다.
    await body.evaluate(() => document.activeElement && document.activeElement.blur());
    let ring = null;
    for (let i = 0; i < 80 && !ring; i++) {
      await page.keyboard.press('Tab');
      ring = await body.evaluate(() => {
        const a = document.activeElement;
        if (!a || !a.closest('#leftPage, #rightPage')) return null;
        const cs = getComputedStyle(a);
        return {tag: a.tagName, cls: a.className, style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), visible: a.matches(':focus-visible')};
      });
    }
    return {before, afterRight, ring};
  });
}

test('2227: 공유 단추 글자는 단추 가운데(좌우 2px 이내, 옆 단추와 세로 1px 이내)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI 화면 잡에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({}, {port: 0});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const width of [1440, 390]) {
      const r = await measure(browser, base, width);
      if (r.folded) {
        // ⋯ 메뉴에 접힌 공유: 맨 위 항목이고 메뉴 단추 높이(36px)만큼 눌러지며 글자 세로 중심이 맞아야 한다.
        assert.ok(r.menuFirst, `${width}: 접힌 공유가 ⋯ 메뉴 맨 위 항목`);
        assert.ok(r.share.h >= 36, `${width}: 메뉴 단추 누름 영역 (${r.share.h})`);
        assert.equal(r.deco, "none", `${width}: 공유 글자 밑줄 없음 (${r.deco})`);
        assert.ok(Math.abs(r.textCy - r.share.cy) <= 1, `${width}: 글자 세로 중심 ±1px (${r.textCy} / ${r.share.cy})`);
        continue;
      }
      assert.ok(r.share.h >= 44, `${width}: 누름 영역 44px 이상 (${r.share.h})`);
      assert.ok(Math.abs(r.textCx - (r.share.left + r.share.right) / 2) <= 2, `${width}: 글자 가로 중심 차이 2px 이하`);
      assert.ok(Math.abs(r.padL - r.padR) <= 2, `${width}: 좌우 여백 차이 2px 이하`);
      assert.equal(r.deco, "none", `${width}: 공유 글자 밑줄 없음 (${r.deco})`);
      assert.ok(Math.abs(r.textCy - r.share.cy) <= 1, `${width}: 글자 세로 중심 ±1px (${r.textCy} / ${r.share.cy})`);
      for (const s of r.sibs) assert.ok(Math.abs(r.textCy - s.cy) <= 1, `${width}: 옆 단추 세로 중심과 ±1px`);
    }
    const spread = await measure(browser, base, 1440);
    assert.ok(spread.focusOutline === null || spread.focusOutline === 'none', '2장 보기 고른 쪽 분홍 테두리 제거 (' + spread.focusOutline + ')');
  } finally { await browser.close(); server.close(); }
});

test('2227: 2장에서 오른쪽을 골라도 분홍 테두리 없음(왼쪽·오른쪽 둘 다 outline 없음)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI 화면 잡에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({}, {port: 0});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    const r = await spreadProbe(browser, base);
    for (const s of [...r.before, ...r.afterRight]) assert.ok(s === 'none' || s === null, '고른 쪽 outline 없음 (' + s + ')');
  } finally { await browser.close(); server.close(); }
});

test('2227: Tab 초점 링 보임(쪽 안 단추, outline 두께 > 0)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI 화면 잡에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve({}, {port: 0});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    const r = await spreadProbe(browser, base);
    assert.ok(r.ring, 'Tab으로 쪽 안 단추에 초점이 가야 한다');
    assert.ok(r.ring.visible && r.ring.style !== 'none' && r.ring.width > 0, 'Tab 초점 링 보임 (' + JSON.stringify(r.ring) + ')');
  } finally { await browser.close(); server.close(); }
});

// #1375 1단계: 책도 서재·첫 화면·트리·보드와 같은 보기 틀을 쓴다. 기본 보기(스케치북)와 가짜 보기 하나가 같은 공용 기능 시험을 통과하는지 본다.
test('#1375 책 보기 틀: 기본 보기·가짜 보기 — 열기·담기·순간 추가·뒤로 가기, 390·1440 × 밤·정원, 겹침 0', { skip: REQUIRE ? false : skip || '화면 전용 검사로 따로 실행합니다.', timeout: 300000 }, async () => {
  let viewTree = createTree({subject: '보기 틀', title: '첫 순간', note: '', emotion: '설렘', date: '2026-11-18', url: ''}, '2026-11-18T00:00:00Z');
  for (const title of ['둘 순간', '셋 순간', '넷 순간']) viewTree = addMoment(viewTree, {title, note: '', emotion: '설렘', date: '2026-11-18', url: ''}, viewTree.moments[0].id, '2026-11-18T00:00:01Z');
  const server = await serve({}, {port: 0});
  const browser = await chromium.launch({headless: true});
  try {
    await checkFrameViews({browser, origin: 'http://127.0.0.1:' + server.address().port, assert, screen: 'book', hash: '#book', frameUrl: /track59-sketchbook\.html/, tree: viewTree, shotDir: process.env.LT_BOOK_2227_SHOTS || '',
      defaultDrawn: () => [...document.querySelectorAll('#book .page-content, #book .mobile-content')].filter((page) => page.getClientRects().length).length});
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
