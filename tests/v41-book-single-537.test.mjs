import { listenOnSafePort } from './helpers/safe-port.mjs';
// #537: 책의 '한 장' 보기 — 넓은 화면에서는 두 장 책의 한 쪽을 크게, 휴대폰은 지금 모양 그대로.
// 그리고 한 장은 펼침면(순간 둘)이 아니라 순간 하나씩 넘긴다(순간 26개면 1/26 … 26/26).
// 여기서는 (1) 계산 한 벌을 실제로 실행해 순서·전환을 확인하고, (2) 실제 책 화면을 열어
// 모든 순간이 한 번씩 크게 나오는지·높이·돋보기·머리줄을 잰다(크롬이 없으면 건너뛴다).
import {shownFrameBox} from './helpers/visible-frame.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_MOMENTS } from '../public/v41/domain.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const BOOK = read('public/v41/views/book/book.js');
const EXTRA = read('public/v41/views/book/book-extra.js');
const MODEL = read('public/v41/views/book/book-model.js');
const CSS = read('public/v41/views/book/book.css');
const USE_CSS = read('public/v41/views/book/book-usability.css');
const LAYOUT = read('public/v41/reader-layout.css');
const HTML = read('public/v41/views/track59-sketchbook.html');

// 모델은 화면과 같은 파일을 그대로 실행한다(사본을 만들지 않는다).
const win = {};
new Function('window', MODEL)(win);
const M = win.LT59Model;

const moments = (n) => Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}`, type: 'photo', title: `T${i + 1}`, date: '2026.11.01', emotion: '설렘' }));

test('#537 7: 한 장은 순간 하나씩 넘긴다 — 순간 수만큼 쪽이 있고, 끝까지 넘기면 모든 순간이 한 번씩 나온다', () => {
  for (const count of [5, 6, 26]) {
    const spreads = M.buildSpreads(moments(count));
    const steps = M.pageSteps(spreads);
    assert.equal(steps.length, count, `${count}개 순간이면 한 장도 ${count}쪽`);
    assert.equal(new Set(steps.map((s) => s.id)).size, count, '같은 순간이 두 번 나오지 않는다');
    // 한 장의 '다음'을 끝까지: 위치 0 … count-1이 곧 순서다.
    const walked = [];
    for (let pos = 0; pos < count; pos++) walked.push(steps[pos].id);
    assert.deepEqual(walked, moments(count).map((m) => m.id), `${count}개 순간 순서대로 한 번씩`);
    // 끝에서는 더 넘길 곳이 없다(다음 단추 잠김과 같은 판정).
    assert.equal(steps[count - 1].spread, spreads.length - 1);
  }
});

test('#537 7·8: 홀수 순간의 마지막 펼침면에 붙는 동반(합성) 쪽은 한 장의 쪽이 아니다', () => {
  const odd = M.buildSpreads(moments(5));
  assert.equal(odd.length, 3, '5개 순간 = 펼침면 3장');
  assert.equal(odd[2].right.synthetic, true, '마지막 오른쪽은 동반 쪽');
  assert.equal(M.pageSteps(odd).length, 5, '동반 쪽은 한 장 쪽 수에 들어가지 않는다');
  assert.equal(M.posOfMoment(odd, odd[2].right.id, true), 0, '없는 순간은 0으로 돌려준다(화면이 멈추지 않게)');
});

test('#537 9: 두 장 ↔ 한 장을 바꿔도 보던 순간이 유지된다 — 위치 변환이 한 방향으로 맞는다', () => {
  const spreads = M.buildSpreads(moments(6)); // 두 장: [m1,m2] [m3,m4] [m5,m6]
  // 두 장에서 오른쪽 순간(m6)을 보다 한 장으로: 한 장의 그 순간
  assert.equal(M.posOfMoment(spreads, 'm6', false), 2, '두 장에서는 펼침면 번호');
  assert.equal(M.posOfMoment(spreads, 'm6', true), 5, '한 장에서는 순간 순번');
  // 한 장의 짝수 번째 순간(m4, 다섯 번째 쪽)을 보다 두 장으로: 그 순간이 든 묶음
  assert.equal(M.posOfMoment(spreads, 'm4', true), 3);
  assert.equal(M.posOfMoment(spreads, 'm4', false), 1, 'm4가 든 묶음은 두 번째 펼침면');
  // 위치 → 펼침면도 같은 규칙
  assert.equal(M.spreadOfPos(spreads, 5, true), 2);
  assert.equal(M.spreadOfPos(spreads, 1, false), 1, '두 장에서는 위치가 곧 펼침면');
});

// '#537 함께: 마음 한마디가 비었을 때 안내 글을 내용처럼 그리지 않는다'는 본문이 없는 빈 시험이었다(#1923의 25번에서 지움).
// 지키려던 것: 마음이 비었을 때 '적어 보세요' 안내를 실제 내용처럼 그리지 않는다 — tests/v41-book-readonly-464.test.mjs가 같은 규칙의 소스 단정으로 잡는다.

/* ── 실제 화면(크롬) ───────────────────────────────────────────────────── */
const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_BOOK_SINGLE_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실제 책 화면 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실제 책 화면 시험을 건너뜀';
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

async function openBook(browser, base, width, height, view, theme = null) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height } });
  await ctx.addInitScript((v) => { try { if (v) localStorage.setItem('lt41-book-view', v); else localStorage.removeItem('lt41-book-view'); } catch {} }, view);
  if (theme) await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '책 프레임이 열리지 않음');
  await page.waitForTimeout(1000);
  return { ctx, page, frame, errors };
}

const geom = (frame) => frame.evaluate(() => {
  const box = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; };
  const visible = (id) => { const el = document.getElementById(id); return !!el && el.offsetParent !== null && el.getBoundingClientRect().width > 0; };
  const state = window.__TRACK59__.getState();
  return {
    state: { page: state.page, total: state.total, view: state.view, shape: state.shape },
    label: document.getElementById('pageLabel').textContent,
    book: box(document.getElementById('bookWrap')),
    pages: { left: visible('leftPage'), right: visible('rightPage'), mobile: visible('mobilePage') },
    lensButton: visible('lensBtn'),
    topbar: Math.round(document.querySelector('.lt-screen-toolbar').getBoundingClientRect().height),
    smallLine: !!document.querySelector('.mobile-support'),
    moment: document.querySelector('.page.right [data-moment], .mobile-content [data-moment]')?.dataset.moment || ''
  };
});

const walkAll = async (frame) => {
  const ids = [];
  const labels = [];
  for (let guard = 0; guard < 300; guard++) {
    const row = await frame.evaluate(() => ({
      id: document.querySelector('.page.right [data-moment], .mobile-content [data-moment]')?.dataset.moment || '',
      label: document.getElementById('pageLabel').textContent,
      done: document.getElementById('nextBtn').disabled
    }));
    ids.push(row.id);
    labels.push(row.label);
    if (row.done) break;
    await frame.evaluate(() => document.getElementById('nextBtn').click());
    await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, row.label, { timeout: 5000 });
    await frame.waitForTimeout(60);
  }
  return { ids, labels };
};

test('#537 실제 화면: 1440·390에서 한 장으로 끝까지 넘기면 모든 순간이 한 번씩 크게 나온다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });

    // 두 장에서 잰 값(높이·머리줄)을 한 장과 견준다.
    const wideDouble = await openBook(browser, base, 1440, 900, 'double');
    const doubleGeom = await geom(wideDouble.frame);
    await wideDouble.ctx.close();

    const wideSingle = await openBook(browser, base, 1440, 900, 'single');
    const singleGeom = await geom(wideSingle.frame);
    const wideWalk = await walkAll(wideSingle.frame);
    // #952: 보기 단추는 화면에서 잰다 — 넓은 화면은 1장·2장 둘 다 보이고, 지금은 1장이 눌려 있다.
    const wideBtns = await wideSingle.frame.evaluate(() => ({
      single: document.getElementById('singleViewBtn')?.hidden === false,
      double: document.getElementById('doubleViewBtn')?.hidden === false,
      pressed: document.getElementById('singleViewBtn')?.getAttribute('aria-pressed'),
      attr: document.documentElement.dataset.bookView
    }));
    await wideSingle.ctx.close();
    assert.deepEqual(wideBtns, { single: true, double: true, pressed: 'true', attr: 'single' }, '넓은 화면: 두 단추가 보이고 1장이 눌린다');

    assert.equal(doubleGeom.state.total, 20, '예시 트리 40순간은 두 장에서 펼침면 20장');
    assert.equal(singleGeom.state.total, 40, '한 장은 순간 수만큼 쪽이 있다');
    assert.equal(wideWalk.ids.length, 40, '한 장 쪽 수 = 순간 수');
    assert.equal(new Set(wideWalk.ids).size, 40, '같은 순간이 두 번 나오지 않는다');
    assert.equal(wideWalk.ids.filter(Boolean).length, 40, '모든 쪽에 순간이 있다');
    assert.equal(wideWalk.labels[0], '01 / 40', '첫 쪽 번호');
    assert.equal(wideWalk.labels.at(-1), '40 / 40', '마지막 쪽 번호');
    assert.equal(singleGeom.book.h, doubleGeom.book.h, '한 장 높이는 두 장과 같다');
    assert.ok(Math.abs(singleGeom.book.w * 2 - doubleGeom.book.w) <= 2, '한 장 폭은 두 장 책 한 쪽 폭');
    assert.ok(Math.abs((singleGeom.book.x + singleGeom.book.w / 2) - 720) < 40, '가로 가운데');
    assert.equal(singleGeom.topbar, doubleGeom.topbar, '머리줄 높이는 두 장과 같다');
    assert.deepEqual(singleGeom.pages, { left: false, right: true, mobile: false }, '넓은 화면 한 장은 한 쪽만 보인다');
    assert.equal(singleGeom.lensButton, true, '넓은 화면 한 장에서도 돋보기 단추가 보인다');
    assert.equal(singleGeom.smallLine, false, '작은 줄이 없다');

    // 390: 휴대폰 모양은 그대로 — 좁은 책·60px 머리줄·돋보기 숨김, 순간 하나씩.
    const phone = await openBook(browser, base, 390, 844, 'single');
    const phoneGeom = await geom(phone.frame);
    // 폰에서도 두 칸은 같은 크기로 표시하되, 한 장만 사용 가능하고 두 장은 비활성화한다.
    const phoneBtns = await phone.frame.evaluate(() => ({
      single: (() => { const b = document.getElementById('singleViewBtn'); return !!b && !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden'; })(),
      double: (() => { const b = document.getElementById('doubleViewBtn'); return !!b && !b.hidden && b.getClientRects().length > 0 && getComputedStyle(b).visibility !== 'hidden'; })(),
      doubleDisabled: document.getElementById('doubleViewBtn')?.disabled === true,
      cellsEqual: (() => {
        const one = document.getElementById('singleViewBtn').getBoundingClientRect();
        const two = document.getElementById('doubleViewBtn').getBoundingClientRect();
        return one.width > 0 && one.width === two.width && one.height === two.height;
      })(),
      cells: (() => {
        const one = document.getElementById('singleViewBtn').getBoundingClientRect();
        const two = document.getElementById('doubleViewBtn').getBoundingClientRect();
        return [one.width, one.height, two.width, two.height].map((n) => Math.round(n * 100) / 100);
      })(),
      placement: (() => {
        const button = document.getElementById('singleViewBtn');
        const box = (el) => { const r = el?.getBoundingClientRect(); return r ? [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)] : null; };
        return {
          inMore: !!button?.closest('.lt-toolbar-menu'),
          menuHidden: document.querySelector('.lt-toolbar-menu')?.hidden ?? null,
          titleBox: box(document.querySelector('.lt-toolbar-title')),
          toolsBox: box(document.querySelector('.lt-toolbar-tools')),
          toggleBox: box(button?.parentElement),
          moreHidden: document.querySelector('.lt-toolbar-more')?.hidden ?? null
        };
      })()
    }));
    assert.equal(phoneBtns.single, true, `폰 폭: 1장 단추가 보인다(${JSON.stringify(phoneBtns)})`);
    assert.equal(phoneBtns.double, true, `폰 폭: 2장 단추가 보인다(${JSON.stringify(phoneBtns)})`);
    assert.equal(phoneBtns.doubleDisabled, false, '폰 폭: 2장 단추를 누를 수 있다');
    assert.equal(phoneBtns.cellsEqual, true, `폰 폭: 두 칸 크기가 같다(${JSON.stringify(phoneBtns)})`);
    const phoneWalk = await walkAll(phone.frame);
    // #1287: mobile double view is a single history step; back restores the selected moment.
    const beforeMobileSpread = await phone.frame.evaluate(() => ({
      focus: window.LTDEMO.get(),
      historyLength: history.length
    }));
    await phone.frame.locator('#doubleViewBtn').click();
    await phone.page.waitForTimeout(250);
    const openedMobileSpread = await phone.frame.evaluate(() => ({
      view: window.__TRACK59__.getState().view,
      historyLength: history.length
    }));
    assert.equal(openedMobileSpread.view, 'double', '휴대폰 2장은 펼친 책 보기');
    assert.equal(openedMobileSpread.historyLength, beforeMobileSpread.historyLength + 1, '2장 진입은 기록 한 칸');
    await phone.frame.evaluate(() => history.back());
    await phone.page.waitForTimeout(250);
    const returnedMobilePage = await phone.frame.evaluate(() => ({
      view: window.__TRACK59__.getState().view,
      focus: window.LTDEMO.get()
    }));
    assert.equal(returnedMobilePage.view, 'single', '뒤로 가기 뒤 한 장 복귀');
    assert.equal(returnedMobilePage.focus, beforeMobileSpread.focus, '뒤로 가기 뒤 같은 순간');
    await phone.ctx.close();
    assert.equal(phoneGeom.state.shape, 'phone', '폰 폭은 휴대폰 모양');
    assert.deepEqual(phoneGeom.pages, { left: false, right: false, mobile: true }, '휴대폰 한 장은 mobile-page');
    assert.equal(phoneGeom.topbar, 48, '휴대폰 공통 도구 줄 높이 48px');
    assert.ok(phoneGeom.book.w <= 430, '휴대폰 책 폭 그대로');
    assert.equal(phoneGeom.lensButton, false, '휴대폰에서는 돋보기 단추를 숨긴다');
    assert.equal(phoneGeom.smallLine, false, '작은 줄이 없다');
    assert.equal(phoneWalk.ids.filter(Boolean).length, 40, '휴대폰도 모든 순간이 한 번씩');
    assert.equal(new Set(phoneWalk.ids).size, 40);

    // 두 장 ↔ 한 장을 바꿔도 보던 순간이 유지된다(오른쪽 순간을 누른 뒤 전환).
    const env = await openBook(browser, base, 1440, 900, 'double');
    await env.frame.evaluate(() => { const card = document.querySelectorAll('.page.right [data-moment]')[0]; card.click(); });
    await env.page.waitForTimeout(400);
    const before = await env.frame.evaluate(() => ({ m: window.__TRACK59__.getState().page, id: window.LTDEMO.get() }));
    await env.frame.evaluate(() => document.getElementById('singleViewBtn').click());
    await env.page.waitForTimeout(600);
    const after = await env.frame.evaluate(() => ({
      view: window.__TRACK59__.getState().view,
      moment: document.querySelector('.page.right [data-moment]')?.dataset.moment || ''
    }));
    await env.frame.evaluate(() => document.getElementById('doubleViewBtn').click());
    await env.page.waitForTimeout(600);
    const back = await env.frame.evaluate(() => ({
      view: window.__TRACK59__.getState().view,
      has: !!document.querySelector(`.page [data-moment="${window.LTDEMO.get()}"]`)
    }));
    await env.ctx.close();
    assert.equal(after.view, 'single');
    assert.equal(after.moment, before.id, '두 장에서 보던 순간이 한 장에서 그대로 크게 나온다');
    assert.equal(back.view, 'double');
    assert.equal(back.has, true, '한 장에서 보던 순간이 두 장에서 그 순간이 든 묶음에 있다');
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

/* ── #book-dup(2026-11-15): 메모 장 제목·본문 중복과 390 긴 트리 이름 머리줄 겹침 ── */

// 메모 장(#800 이후 .book-card-moment 안의 .moment-note)이 보일 때까지 넘긴다. 390(한 장)은 .mobile-content, 1440(두 장)은 .page.
const walkToNote = async (frame) => {
  for (let guard = 0; guard < 60; guard++) {
    const has = await frame.evaluate(() => [...document.querySelectorAll('.mobile-content .book-card-moment, .page .book-card-moment')]
      .some(card => !!card.querySelector('.moment-title .moment-note')?.textContent.trim()));
    if (has) return true;
    const done = await frame.evaluate(() => document.getElementById('nextBtn').disabled);
    if (done) return false;
    const label = await frame.evaluate(() => document.getElementById('pageLabel').textContent);
    await frame.evaluate(() => document.getElementById('nextBtn').click());
    await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, label, { timeout: 5000 });
    await frame.waitForTimeout(60);
  }
  return false;
};

// 한 장(또는 두 장의 각 쪽)에서: 제목·본문·날짜·감정이 카드 안에 한 번만 그려지는지 잰다.
const memoDup = (frame, pageSelector) => frame.evaluate((sel) => {
  const host = document.querySelector(sel);
  const piece = host && host.querySelector('.book-card-moment');
  if (!piece || !host) return null;
  const title = piece.querySelector('.moment-title');
  const h2 = (title?.querySelector('h3, .moment-title-button')?.textContent || '').trim();
  const note = (title?.querySelector('.moment-note')?.textContent || '').trim();
  const meta = (title?.querySelector('.moment-meta-copy')?.textContent || '').trim();
  const source = (window.LTDEMO?.moments || []).find(m => m.id === piece.dataset.moment);
  const emotion = String(source?.emotion || '').trim();
  const text = piece.textContent || '';
  const occurrences = (value) => value ? text.split(value).length - 1 : 0;
  return {
    h2, note,
    momentTitles: host.querySelectorAll('.moment-title').length,
    dupTitle: !!h2 && occurrences(h2) > 1,
    dupNote: note.length > 12 && occurrences(note.slice(0, 20)) > 1,
    keepsDate: /\d{4}\. \d{2}\. \d{2}/.test(meta),
    keepsEmotion: !!emotion && meta.includes(emotion),
  };
}, pageSelector);

test('#book-dup 실제 화면: 메모 장에서 제목·본문을 두 번 쓰지 않고, 390 긴 트리 이름은 목록 단추와 겹치지 않는다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });

    // 390(휴대폰 한 장): 메모 장에서 조각(h2·p)과 .moment-title이 같은 글자를 두 번 쓰지 않는다.
    const phone = await openBook(browser, base, 390, 844, 'single');
    assert.ok(await walkToNote(phone.frame), '390에서 메모 장을 찾지 못했다');
    const phoneMemo = await memoDup(phone.frame, '.mobile-content');
    assert.ok(phoneMemo, '390 메모 장 값을 읽지 못했다');
    assert.equal(phoneMemo.momentTitles, 1, '메모 장에 제목 줄이 여러 개다');
    assert.equal(phoneMemo.dupTitle, false, `메모 장 제목 '${phoneMemo.h2}'가 두 번 그려진다`);
    assert.equal(phoneMemo.dupNote, false, '메모 장 본문이 두 번 그려진다');
    assert.equal(phoneMemo.keepsDate, true, '아래 제목 줄에 날짜가 남아 있어야 한다');
    assert.equal(phoneMemo.keepsEmotion, true, '아래 제목 줄에 감정이 남아 있어야 한다');

    // 390 머리줄: 20자가 넘는 트리 이름도 '목록' 단추와 겹치지 않고 말줄임(…)으로 끊긴다.
    const longName = '좋아하는 순간들이 이어지는 우리의 오래된 기록 저장소';
    await phone.frame.evaluate((name) => { document.getElementById('bookTitleText').textContent = name; }, longName);
    await phone.frame.waitForFunction((name) => document.querySelector('.lt-toolbar-tree-name')?.textContent === name, longName, { timeout: 5000 });
    const head = await phone.frame.evaluate(() => {
      const box = (q) => { const b = document.querySelector(q)?.getBoundingClientRect(); return b ? { l: b.left, r: b.right } : null; };
      const title = box('.lt-toolbar-left'), index = box('#book-display-inline [data-book-display="list"]');
      const span = document.querySelector('.lt-toolbar-tree-name');
      return {
        overlap: title && index ? Math.max(0, Math.min(title.r, index.r) - Math.max(title.l, index.l)) : null,
        ellipsized: span.scrollWidth > span.clientWidth + 1,
        oneLine: getComputedStyle(span).whiteSpace,
      };
    });
    assert.equal(head.overlap, 0, `긴 트리 이름이 '목록' 단추와 ${head.overlap}px 겹친다`);
    assert.equal(head.ellipsized, true, '긴 트리 이름이 말줄임으로 끊기지 않는다');
    assert.equal(head.oneLine, 'nowrap', '트리 이름이 한 줄로 남지 않았다');
    await phone.ctx.close();

    // 1440(두 장): 왼쪽·오른쪽 쪽에서 같은 규칙을 지킨다.
    const wide = await openBook(browser, base, 1440, 900, 'double');
    assert.ok(await walkToNote(wide.frame), '1440에서 메모 장을 찾지 못했다');
    for (const sel of ['.page.left', '.page.right']) {
      const row = await memoDup(wide.frame, sel);
      if (!row) continue;
      assert.equal(row.dupTitle, false, `1440 ${sel}: 메모 장 제목 '${row.h2}'가 두 번 그려진다`);
      assert.equal(row.dupNote, false, `1440 ${sel}: 메모 장 본문이 두 번 그려진다`);
      if (row.momentTitles) {
        assert.equal(row.keepsDate, true, `1440 ${sel}: 아래 제목 줄에 날짜가 남아 있어야 한다`);
      }
    }
    await wide.ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

/* ── #book-dup2(2026-11-15): 390에서 갈라짐 띠가 링크 줄을 덮지 않고, 머리줄 단추가 화면 안에 있다 ── */

// 갈라짐 띠(.branch-tab)가 보이는 장까지 넘긴다.
const walkToBranch = async (frame) => {
  for (let guard = 0; guard < 60; guard++) {
    const has = await frame.evaluate(() => {
      const tab = document.querySelector('.branch-tab');
      return !!(tab && !tab.hidden && tab.getBoundingClientRect().height > 0);
    });
    if (has) return true;
    const done = await frame.evaluate(() => document.getElementById('nextBtn').disabled);
    if (done) return false;
    const label = await frame.evaluate(() => document.getElementById('pageLabel').textContent);
    await frame.evaluate(() => document.getElementById('nextBtn').click());
    await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, label, { timeout: 5000 });
    await frame.waitForTimeout(60);
  }
  return false;
};

test('#book-dup2 실제 화면: 390에서 책 테두리·갈라짐 띠가 링크 줄과 겹치지 않고, 머리줄 단추가 화면 밖으로 넘치지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const theme of ['night', 'garden']) {
      const phone = await openBook(browser, base, 390, 844, 'single', theme);

      // 측정 도우미: 책 안 좌표(띠·테두리·머리줄)와 셸 좌표(링크 줄)를 함께 읽는다.
      const iframeBox = await shownFrameBox(phone.page);
      assert.ok(iframeBox, `${theme}: 책 iframe 자리를 못 읽었다`);
      const readBook = () => phone.frame.evaluate(() => {
        const box = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
        const tab = document.querySelector('.branch-tab');
        const tabVisible = !!(tab && !tab.hidden && tab.getBoundingClientRect().height > 0);
        const tools = document.querySelector('.topbar .tools');
        const btns = [...document.querySelectorAll('.topbar .tools .ui-btn')]
          .map((b) => ({ rect: b.getBoundingClientRect(), text: (b.textContent || '').trim() }))
          .filter((b) => b.rect.width > 0 && b.rect.height > 0)
          .map((b) => ({ text: b.text, l: Math.round(b.rect.left), r: Math.round(b.rect.right) }));
        return {
          cover: box(document.querySelector('.book-cover')),
          tab: tabVisible ? box(tab) : null,
          tabFont: tab ? parseFloat(getComputedStyle(tab).fontSize) : null,
          tools: { scrollW: tools.scrollWidth, clientW: tools.clientWidth },
          btns, vw: innerWidth,
        };
      });
      const toShell = (r) => ({ l: Math.round(r.l + iframeBox.x), t: Math.round(r.t + iframeBox.y), r: Math.round(r.r + iframeBox.x), b: Math.round(r.b + iframeBox.y) });

      // 390 책 화면에서는 아래 링크 줄(.home-links) 자체를 숨긴다 — 책 테두리·갈라짐 띠와 겹치거나 2px로 붙을 자지가 없다.
      const linksHidden = await phone.page.evaluate(() => {
        const el = document.querySelector('.home-links');
        if (!el) return true;
        const cs = getComputedStyle(el);
        return cs.display === 'none' || cs.visibility === 'hidden' || el.getBoundingClientRect().height === 0;
      });
      assert.ok(linksHidden, `${theme}: 390 책 화면에 아래 링크 줄이 보인다`);

      // 띠 없는 장(첫 장): 책 테두리를 읽는다.
      await phone.page.waitForTimeout(300);
      let bookRow = await readBook();
      assert.ok(bookRow.cover.b > bookRow.cover.t, `${theme}: 띠 없는 장의 책 테두리를 못 읽었다`);

      // 갈라짐 띠가 있는 장: 띠 글자는 12px 이상이고, 화면 밖으로 넘치지 않는다.
      assert.ok(await walkToBranch(phone.frame), `${theme}: 갈라짐 띠가 있는 장을 찾지 못했다`);
      await phone.page.waitForTimeout(300);
      bookRow = await readBook();
      const tabShell = toShell(bookRow.tab);
      assert.ok(tabShell.l >= 0 && tabShell.r <= 390, `${theme}: 갈라짐 띠가 화면 밖으로 넘친다(${JSON.stringify(tabShell)})`);
      assert.ok(bookRow.tabFont >= 12, `${theme}: 갈라짐 띠 글자가 ${bookRow.tabFont}px다(12px 이상)`);

      // 머리줄: 보이는 단추가 전부 화면 안(오른쪽 여백 8px 이상)이고 도구 줄이 잘리지 않는다.
      assert.ok(bookRow.tools.scrollW <= bookRow.tools.clientW, `${theme}: 도구 줄이 ${bookRow.tools.scrollW - bookRow.tools.clientW}px 잘린다(scrollWidth ${bookRow.tools.scrollW} > clientWidth ${bookRow.tools.clientW})`);
      for (const b of bookRow.btns) {
        assert.ok(b.r <= bookRow.vw - 8, `${theme}: 머리줄 단추 '${b.text}'가 오른쪽 여백 ${bookRow.vw - b.r}px로 화면 밖으로 넘친다(8px 이상이어야)`);
      }
      await phone.ctx.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

/* ── #2227: 내 책의 갈림길 단추 — 개수만 적던 이름을 '곳 보기' 뜻이 있는 단추로 ── */
// 단추인지 개수 표시인지 알 수 없던 자리(고객 일지 12-04). 단추 모양·44px 누름 영역·4.5:1 대비·
// 숫자와 뜻이 함께 있는 이름·한 줄 이름을 실제 화면에서 잰다. 방문(공개) 책 이름은 #2131 시험이 지킨다.
test('#2227 실제 화면: 내 책 갈림길 단추 — 44px 누름 영역·4.5:1 대비·숫자와 뜻이 있는 한 줄 이름·겹침 0(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const { pairContrast } = await import('./helpers/screen-audit-fixtures.mjs');
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view] of [[1440, 900, 'double'], [390, 844, 'single']]) for (const theme of ['night', 'garden']) {
      const tag = `${theme}/${width}`;
      const opened = await openBook(browser, base, width, height, view, theme);
      try {
        assert.ok(await walkToBranch(opened.frame), `${tag}: 갈림길 단추가 있는 장을 찾지 못했다`);
        await opened.page.waitForTimeout(300);
        const row = await opened.frame.evaluate(() => {
          const tab = document.getElementById('branchTab');
          const style = getComputedStyle(tab), rect = tab.getBoundingClientRect();
          const shown = (el) => el && el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0;
          const overlap = (a, el) => { if (!shown(el)) return 0; const b = el.getBoundingClientRect(); return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); };
          const nav = document.querySelector('.nav-pill'), next = document.getElementById('nextBtn'), label = document.getElementById('pageLabel');
          const folio = document.querySelector('.page.right .folio'), why = document.querySelector('.why-margin');
          const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          const range = document.createRange(); range.selectNodeContents(tab);
          const parts = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
          const oneLine = parts.length > 0 && Math.max(...parts.map((r) => r.top)) < Math.min(...parts.map((r) => r.bottom));
          return {
            text: tab.textContent.trim(), name: tab.getAttribute('aria-label'), hidden: tab.hidden,
            publicBook: document.documentElement.hasAttribute('data-book-public'),
            font: parseFloat(style.fontSize), color: style.color, backgroundImage: style.backgroundImage,
            border: style.borderTopStyle, borderWidth: parseFloat(style.borderTopWidth), borderColor: style.borderTopColor,
            width: rect.width, height: rect.height, hit: tab.contains(hit), oneLine,
            navOverlap: overlap(rect, nav), nextOverlap: overlap(rect, next), labelOverlap: overlap(rect, label),
            folioOverlap: overlap(rect, folio), whyOverlap: overlap(rect, why),
            folioShown: shown(folio), whyShown: shown(why),
          };
        });
        const count = Number((row.text.match(/갈림길 (\d+)곳 보기$/) || [])[1]);
        assert.equal(row.hidden, false, `${tag}: 갈림길 단추가 보인다`);
        assert.equal(row.publicBook, false, `${tag}: 내 책(공개 아님)이다`);
        assert.match(row.text, /^(?:⑂\s*)?갈림길 \d+곳 보기$/u, `${tag}: 말에 숫자와 뜻이 함께 있다(${row.text})`);
        assert.equal(row.name, `이 순간에서 갈림길 ${count}곳 보기`, `${tag}: 접근 이름도 같은 뜻이다`);
        assert.ok(count >= 1, `${tag}: 갈림길 수 ${count}`);
        assert.ok(row.font >= 12, `${tag}: 글자 ${row.font}px(12px 이상)`);
        assert.ok(row.width >= 44 && row.height >= 44, `${tag}: 누름 영역 ${row.width}×${row.height}(44 이상)`);
        assert.equal(row.oneLine, true, `${tag}: 단추 글자는 한 줄이다(${row.text})`);
        assert.ok(row.height <= 48, `${tag}: 한 줄 단추 높이 ${row.height}px(48 이하)`);
        assert.equal(row.border, 'solid', `${tag}: 단추 테두리`);
        assert.ok(row.borderWidth >= 1 && row.borderColor !== 'rgba(0, 0, 0, 0)', `${tag}: 테두리 ${row.borderWidth}px ${row.borderColor}`);
        const stops = (row.backgroundImage.match(/rgba?\([^)]+\)/g) || []);
        assert.ok(stops.length >= 1, `${tag}: 단추 바탕 ${row.backgroundImage}`);
        const contrast = Math.min(...stops.map((bg) => pairContrast(row.color, bg)));
        assert.ok(contrast >= 4.5, `${tag}: 대비 ${contrast.toFixed(2)}:1(4.5 이상)`);
        assert.equal(row.hit, true, `${tag}: 단추 가운데를 누르면 단추가 잡힌다`);
        assert.equal(row.navOverlap, 0, `${tag}: 책 넘기기 줄과 겹침`);
        assert.equal(row.nextOverlap, 0, `${tag}: → 단추와 겹침`);
        assert.equal(row.labelOverlap, 0, `${tag}: 하단 쪽 표시와 겹침`);
        assert.equal(row.folioOverlap, 0, `${tag}: 쪽 번호와 겹침(쪽 번호 보임 ${row.folioShown})`);
        assert.equal(row.whyOverlap, 0, `${tag}: 한마디 줄과 겹침(한마디 줄 보임 ${row.whyShown})`);
      } finally { await opened.ctx.close(); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #886 책 단계: 터치 타깃 CSS가 track59-sketchbook.html 인라인 <style id="lt-touch-targets">에서
// book-extra.css로 이동했다. 소스 글자 단정(v41-touch-targets의 하드코딩 크기 파싱)은 지우고
// 실제 렌더링 히트박스를 잰다 — 버튼 rect + ::after inset(음수 확장)으로 실효 누름 영역을 계산한다.
test('책 조작 버튼 히트박스는 44x44 이상이다(렌더링 ::after 터치 영역)', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip && REQUIRE) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const wide = await openBook(browser, base, 1440, 900, 'double');
    const measure = sel => wide.frame.evaluate((s) => {
      const el = document.querySelector(s);
      if (!el) return { sel: s, missing: true };
      const r = el.getBoundingClientRect();
      const af = getComputedStyle(el, '::after');
      const parts = (af.inset || '').trim().split(/\s+/).map(parseFloat);
      let t = 0, rr = 0, b = 0, l = 0;
      if (parts.length === 1) t = rr = b = l = parts[0];
      else if (parts.length === 2) { t = b = parts[0]; rr = l = parts[1]; }
      else if (parts.length === 3) { t = parts[0]; rr = l = parts[1]; b = parts[2]; }
      else if (parts.length >= 4) { t = parts[0]; rr = parts[1]; b = parts[2]; l = parts[3]; }
      const expand = af.content && af.content !== 'none' && af.position === 'absolute';
      return { sel: s, rw: Math.round(r.width), rh: Math.round(r.height), w: Math.round(r.width - (expand ? l + rr : 0)), h: Math.round(r.height - (expand ? t + b : 0)), expand, inset: af.inset, content: af.content, pos: af.position };
    }, sel);
    const check = hit => {
      assert.ok(!hit.missing, `${hit.sel} 버튼이 있다`);
      assert.ok(hit.rw > 0 && hit.rh > 0, `${hit.sel} 버튼이 보인다(${hit.rw}x${hit.rh})`);
      assert.ok(hit.expand && hit.inset && hit.inset !== 'auto', `${hit.sel}에 ::after inset 터치 규칙이 있다(content ${hit.content}, inset ${hit.inset})`);
      assert.ok(hit.w >= 44 && hit.h >= 44, `${hit.sel} 히트박스 ${hit.w}x${hit.h}가 44 미만이다(inset ${hit.inset})`);
    };
    for (const sel of ['#prevBtn', '#nextBtn']) check(await measure(sel));

    await wide.frame.evaluate(() => window.showDetail?.(window.LTDEMO.moments[0].id));
    await wide.page.waitForTimeout(300);
    for (const sel of ['#detailClose', '#openViewerBtn', '#detailIndexBtn']) check(await measure(sel));
    await wide.frame.evaluate(() => window.openViewer?.());
    await wide.page.waitForTimeout(300);
    check(await measure('#viewerClose'));
    await wide.frame.evaluate(() => window.setBookOpen?.(document.getElementById('branchModal'), true));
    await wide.page.waitForTimeout(300);
    check(await measure('#branchClose'));
    assert.deepEqual(wide.errors, [], '책 화면 오류 없음');
    await wide.ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #1287: mobile book controls, rotation choice, list mode and history are browser contracts.
test('#1287 모바일 책 보기 제어와 가로 복귀', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail('화면 검사에 브라우저가 필요합니다: ' + skip);
  const server = await serve(ROOT);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const env = await openBook(browser, 'http://127.0.0.1:' + server.address().port, 390, 844, 'single');
    const { page, frame } = env;
    const initial = await frame.evaluate(() => {
      const rect = selector => document.querySelector(selector)?.getBoundingClientRect();
      const a = rect('#book-display-inline [data-book-display=book]');
      const b = rect('#book-display-inline [data-book-display=list]');
      const title = document.querySelector('.lt-screen-toolbar-title');
      const book = rect('#book');
      const after = rect('#whyMargin');
      return {
        hit: [a,b].flatMap(r=>{const el=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);const owns=(x,y)=>el.contains(document.elementFromPoint(x,y));return [r.width,owns(r.x+r.width/2,r.top-3.5)&&owns(r.x+r.width/2,r.bottom+3.5)?r.height+8:0]}),
        visual: [a?.height,b?.height],
        titleHidden: !title || getComputedStyle(title).display === 'none',
        gap: after && book ? after.top - book.bottom : -1,
        focus: window.LTDEMO.get(),
        mode: window.__TRACK59__.getState().view
      };
    });
    assert.equal(initial.mode, 'single');
    assert.ok(initial.hit.every(v => v >= 44), '책/목록 단추의 누름 영역 44px 이상');
    assert.deepEqual(initial.visual,[36,36],'책·목록의 화면 높이 36px 유지');
    assert.equal(initial.titleHidden, true, '휴대폰 도구 줄의 중복 제목 없음');
    assert.ok(initial.gap >= 12, '책 면과 이어 보기 사이 간격 12px 이상: ' + initial.gap);
    await frame.locator('#book-display-inline [data-book-display=list]').click();
    assert.equal(await frame.evaluate(() => document.querySelector('#archivePanel').classList.contains('open')), true, '목록을 누르면 목록이 열린다');
    assert.equal(await frame.getAttribute('#book-display-inline [data-book-display=list]', 'aria-checked'), 'true', '목록 선택 표시');
    await frame.locator('#archiveClose').click();
    assert.equal(await frame.getAttribute('#book-display-inline [data-book-display=book]', 'aria-checked'), 'true', '책 복귀 시 선택 표시');
    await page.setViewportSize({width:844,height:390});
    await page.waitForTimeout(200);
    assert.equal(await frame.evaluate(() => window.__TRACK59__.getState().view), 'single', '휴대폰만 돌려도 자동 두 장으로 전환되지 않음');
    await page.setViewportSize({width:390,height:844});
    await frame.locator('#doubleViewBtn').click();
    await page.waitForTimeout(250);
    const opened = await frame.evaluate(() => ({
      mode: window.__TRACK59__.getState().view,
      full: document.fullscreenElement === document.querySelector('#bookWrap'),
      hint: !document.querySelector('#book-rotate-hint')?.hidden
    }));
    assert.equal(opened.mode, 'double', '2장 단추로 펼침');
    assert.ok(opened.full || opened.hint, '전체 화면 또는 가로 돌리기 안내');
    await frame.locator('#mobile-spread-exit').click();
    await page.waitForTimeout(250);
    const back = await frame.evaluate(() => ({ mode:window.__TRACK59__.getState().view,focus:window.LTDEMO.get() }));
    assert.equal(back.mode, 'single', '1장 복귀');
    assert.equal(back.focus, initial.focus, '1장 복귀시 같은 순간');
    await env.ctx.close();
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
import {expectNoHistoryGrowth,testBackNavigation} from './helpers/history-assert.mjs';

async function runBookHistory(width,height){
 if(skip) assert.fail('실제 화면 시험을 건너뛸 수 없습니다: '+skip);
 const server=await serve(ROOT);
 let browser;
 try {
  browser=await chromium.launch({headless:true,args:['--disable-gpu']});
  const shots=process.env.LT_BOOK_HISTORY_SHOTS||'';
 if(shots)mkdirSync(shots,{recursive:true});
   const env=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
   const {frame,page}=env;
   const snapshot=()=>frame.evaluate(()=>({
    length:history.length,overlay:history.state?.ltBookOverlay||null,focus:window.LTDEMO.get(),page:window.__TRACK59__.getState().page,
    archive:window.__TRACK59__.getState().archive,detail:window.__TRACK59__.getState().detail,
    viewer:window.__TRACK59__.getState().viewer,scrollY:window.scrollY
   }));
   const waitForBookPage=expected=>frame.waitForFunction(page=>{
    const state=window.__TRACK59__.getState();
    return state.page===page&&state.machineState==='IDLE'&&!state.queued;
   },expected,{timeout:10000});
   await testBackNavigation(page,{frame,recorded:false,action:()=>frame.evaluate(()=>window.__TRACK59__.setView('single'))});
   if(shots)await page.screenshot({path:path.join(shots, `book-${width}-before.png`)});
   const original=await snapshot();
   await testBackNavigation(page,{frame,recorded:true,panels:['#archivePanel.open','#detail.open','#viewer.open','#branchModal.open'],action:()=>frame.locator('#bookDisplayList').click()});
   assert.equal((await snapshot()).page,original.page,'목차 뒤로 가기 쪽 복원');

   const beforeDetail=await snapshot();
   const id=await frame.evaluate(()=>window.__TRACK59__.getState().pageIds[0]);
   await frame.evaluate(x=>window.__TRACK59__.showDetail(x),id);
   assert.equal((await snapshot()).overlay,'detailSide','순간 자세히 한 칸');
   await frame.evaluate(()=>document.querySelector('#openViewerBtn').click());
   assert.equal((await snapshot()).overlay,'viewer','크게 보기 한 칸');
   await frame.evaluate(()=>history.back());
   await frame.waitForFunction(()=>!window.__TRACK59__.getState().viewer);
   assert.equal(await frame.evaluate(()=>!!document.querySelector('#detailSide:not([hidden]),.page-detail')),true,'크게 보기 뒤로 가기는 순간 자세히로');
   await frame.evaluate(()=>history.back());
   await frame.waitForFunction(()=>!document.querySelector('#detailSide:not([hidden]),.page-detail'));
   assert.equal((await snapshot()).page,beforeDetail.page,'순간 자세히 뒤로 가기 책 복귀');
   const beforeTurn=await snapshot();
   await expectNoHistoryGrowth(frame,()=>frame.evaluate(()=>window.__TRACK59__.turnNext()),'일반 책장 넘김은 기록을 쌓지 않음');
   await waitForBookPage(beforeTurn.page+1);
   const beforeJump=await snapshot();
   await frame.locator('#bookDisplayList').click();
   await frame.waitForFunction(()=>document.querySelector('#archivePanel')?.classList.contains('open'));
   await frame.locator('#tocSpreadBtn').click();
   await frame.locator('#archivePanel [data-jump="3"]').first().click();
   await waitForBookPage(3);
   assert.equal((await snapshot()).page,3,'목록에서 다른 쪽으로 이동');
   await frame.evaluate(()=>history.back());
   await frame.waitForFunction(()=>document.querySelector('#archivePanel')?.classList.contains('open')&&document.getElementById('bookDisplayList')?.getAttribute('aria-checked')==='true',null,{timeout:10000});
   assert.equal((await snapshot()).page,beforeJump.page,'목록 점프 뒤로 가기 이전 쪽');

   await env.ctx.close();
   const actual=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
   const opts={frame:actual.frame,panels:['#detailSide:not([hidden])','.page-detail','#viewer.open','.lt-lightbox']};
   await testBackNavigation(actual.page,{...opts,recorded:true,action:async()=>{
    await actual.frame.evaluate(()=>{const id=document.querySelector('.moment[data-moment]')?.dataset.moment;window.__TRACK59__.showDetail(id)});
    await actual.frame.waitForFunction(()=>!!document.querySelector('#detailSide:not([hidden]),.page-detail'));
     if(shots)await actual.page.screenshot({path:path.join(shots,`book-${width}-detail-open.png`)});
   }});
   if(shots)await actual.page.screenshot({path:path.join(shots,`book-${width}-detail-back.png`)});
   await actual.ctx.close();
   const media=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
   await testBackNavigation(media.page,{frame:media.frame,panels:['.lt-lightbox'],recorded:true,action:async()=>{
    await media.frame.evaluate(()=>{void LTMedia.openLightbox('https://www.youtube.com/watch?v=M7lc0UVf-VE','영상')});
    await media.frame.waitForSelector('.lt-lightbox');
     if(shots)await media.page.screenshot({path:path.join(shots,`book-${width}-media-open.png`)});
   }});
   if(shots)await media.page.screenshot({path:path.join(shots,`book-${width}-media-back.png`)});
   await media.ctx.close();
   const overview=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
   await testBackNavigation(overview.page,{frame:overview.frame,recorded:true,panels:['#archivePanel.open'],action:()=>overview.frame.evaluate(()=>window.__TRACK59__.openOverview())});
   await overview.ctx.close();
   if(width!==1440){
    const mobile=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
    await testBackNavigation(mobile.page,{frame:mobile.frame,recorded:true,action:async()=>{
     await mobile.frame.evaluate(()=>window.__TRACK59__.setView('double'));
     await mobile.frame.waitForFunction(()=>window.__TRACK59__.getState().view==='double');
    }});
    await mobile.ctx.close();
   }
   const viewer=await openBook(browser,'http://127.0.0.1:'+server.address().port,width,height,'single');
   await viewer.frame.evaluate(()=>{const id=document.querySelector('.moment[data-moment]')?.dataset.moment;window.__TRACK59__.showDetail(id)});
   await testBackNavigation(viewer.page,{frame:viewer.frame,recorded:true,panels:['#detailSide:not([hidden])','.page-detail','#viewer.open'],action:async()=>viewer.frame.locator('[data-detail-viewer]:visible').first().click()});
   await viewer.ctx.close();

 }finally{
  await browser?.close();
  await new Promise(r=>server.close(r));
 }
}
for(const [width,height] of [[390,844],[844,390],[1440,900]]){
 test(`#1291 책 판 열기와 옵션 전환의 뒤로 가기(${width}×${height})`, {skip: REQUIRE ? false : skip,timeout:100000}, ()=>runBookHistory(width,height));
}


test('#1358 책 첫 그리기에서 쪽 표시가 바뀌지 않는다(저장값 없음)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height } });
      await ctx.addInitScript(() => {
        try { localStorage.removeItem('lt41-book-view'); } catch {}
        window.__pageLabels = [];
        const watch = () => {
          const el = document.querySelector('#pageLabel');
          if (!el) { setTimeout(watch, 5); return; }
          window.__pageLabels.push(el.textContent.trim());
          new MutationObserver(() => window.__pageLabels.push(el.textContent.trim())).observe(el, { childList: true, characterData: true, subtree: true });
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
      let frame = null;
      for (let k = 0; k < 80 && !frame; k += 1) {
        frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
        if (!frame) await page.waitForTimeout(50);
      }
      assert.ok(frame, '책 프레임이 열리지 않음');
      await page.waitForTimeout(700);
      const labels = await frame.evaluate(() => window.__pageLabels || []);
      const unique = [...new Set(labels)];
      assert.equal(unique.length, 1, `${width}×${height}: 쪽 표시가 한 번도 바뀌지 않음 — ${JSON.stringify(labels)}`);
      const state = await frame.evaluate(() => window.__TRACK59__.getState());
      assert.equal(unique[0], `01 / ${String(state.total).padStart(2, '0')}`, `${width}×${height}: 첫 라벨이 최종 쪽 수`);
      assert.deepEqual(errors, [], `${width}×${height}: 화면 오류 없음`);
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((r) => server.close(r)); }
});

/* ── #1468: 넘김 도중 연속 입력(단추→키보드 0.5초 간격)과 넘김 중에 오는 셸 메시지(#1429 책 점검) ── */
// 매 프레임 쪽 번호를 적어 둔다 — 쪽이 건너뛰는지(두 칸 이상)는 이 기록으로 본다.
const startPageLog = (frame) => frame.evaluate(() => {
  const log = window.__lt1468Pages = { pages: [window.__TRACK59__.getState().page], raf: 0 };
  let last = log.pages[0];
  const tick = () => {
    const page = window.__TRACK59__.getState().page;
    if (page !== last) { log.pages.push(page); last = page; }
    log.raf = requestAnimationFrame(tick);
  };
  tick();
});
const stopPageLog = (frame) => frame.evaluate(() => { const log = window.__lt1468Pages; cancelAnimationFrame(log.raf); return log.pages; });
// 쪽 번호는 한 칸씩만 움직여야 한다(앞·뒤 한 칸은 허용, 두 칸 이상은 건너뜀이다).
const oneStepEach = (pages, label) => {
  for (let i = 1; i < pages.length; i += 1) {
    assert.equal(Math.abs(pages[i] - pages[i - 1]), 1, `${label}: 쪽 번호가 두 칸 이상 움직인다(${pages.join('→')})`);
  }
};
const turnSettled = (frame) => frame.waitForFunction(() => {
  const state = window.__TRACK59__.getState();
  return state.machineState === 'IDLE' && !state.queued;
}, null, { timeout: 10000 });

test('#1468 책 넘김 중 연속 입력(단추→키보드 0.5초 간격 50회): 예외 0·쪽 번호 건너뜀 0(1440·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view] of [[1440, 900, 'double'], [390, 844, 'single']]) {
      const { ctx, page, frame, errors } = await openBook(browser, base, width, height, view);
      try {
        await startPageLog(frame);
        await frame.evaluate(() => document.getElementById('nextBtn').focus());
        for (let i = 0; i < 50; i += 1) {
          const forward = Math.floor(i / 12) % 2 === 0; // 12번마다 방향을 바꿔 책 끝에 닿지 않게 한다
          if (i % 2 === 0) await frame.evaluate((f) => document.getElementById(f ? 'nextBtn' : 'prevBtn').click(), forward);
          else await page.keyboard.press(forward ? 'ArrowRight' : 'ArrowLeft');
          await frame.waitForTimeout(500); // 점검과 같은 간격 — 넘김(약 0.65초)이 끝나기 전에 다음 입력이 든다
        }
        await turnSettled(frame);
        const pages = await stopPageLog(frame);
        assert.deepEqual(errors, [], `${width}: 페이지 예외 0`);
        oneStepEach(pages, `${width}`);
        assert.ok(pages.length >= 8, `${width}: 입력이 쪽 넘김으로 이어진다(관찰 ${pages.length}쪽: ${pages.join('→')})`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#1468 책 넘김 중 날짜 표기 메시지가 와도 다음 넘김은 안전하다: 예외 0, 표기는 넘김 뒤 바뀐다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view] of [[1440, 900, 'double'], [390, 844, 'single']]) {
      const { ctx, page, frame, errors } = await openBook(browser, base, width, height, view);
      try {
        await startPageLog(frame);
        await frame.evaluate(() => document.getElementById('nextBtn').focus());
        for (let i = 0; i < 12; i += 1) {
          const value = i % 2 ? 'dash' : 'dot';
          await frame.evaluate(() => document.getElementById('nextBtn').click());
          await frame.waitForTimeout(80); // 넘김 한가운데(짧아진 넘김 시간에 맞춤)
          // 셸이 화면이 뜬 뒤 1.6초 뒤 한 번 더 보내는 날짜 표기 메시지(frame-wiring frameReadyMessages의 repeats)가 넘김 중에 닿는 모양.
          await frame.evaluate((value) => window.dispatchEvent(new MessageEvent('message', { data: { type: 'lt41-date-style', value }, origin: location.origin, source: window.parent })), value);
          await frame.waitForTimeout(300);
          await page.keyboard.press('ArrowRight');
          await frame.waitForTimeout(300);
        }
        await turnSettled(frame);
        const pages = await stopPageLog(frame);
        const after = await frame.evaluate(() => ({
          style: document.documentElement.getAttribute('data-lt-date-style'),
          text: [...document.querySelectorAll('#leftPage, #rightPage, #mobileContent')].map((node) => node.textContent).join(' ')
        }));
        assert.deepEqual(errors, [], `${width}: 페이지 예외 0`);
        oneStepEach(pages, `${width}`);
        assert.ok(pages.length >= 6, `${width}: 입력이 쪽 넘김으로 이어진다(관찰 ${pages.length}쪽: ${pages.join('→')})`);
        assert.equal(after.style, 'dash', `${width}: 마지막에 받은 표기 값`);
        assert.match(after.text, /\d{4}-\d{2}-\d{2}/, `${width}: 넘김 뒤 날짜 표기(2026-11-10 모양)가 쪽에 그려진다`);
        assert.doesNotMatch(after.text, /\d{4}\. \d{2}\. \d{2}/, `${width}: 옛 표기(2026. 11. 10 모양)가 남아 있지 않다`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});


// #1519: 더 보기와 책 넘김의 보이는 크기를 지키고 실제 누름 영역 및 다른 단추 간섭을 검사한다.
test('#1519 책 더 보기·이전·다음 및 도구 줄: 390·844·1440 밤·정원 44px 누름, 다른 단추 가림 없음', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip && REQUIRE) assert.fail(skip);
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width,height] of [[390,844],[844,390],[1440,900]]) for (const theme of ['night','garden']) {
      const h = await openBook(browser, base, width, height, width === 1440 ? 'double' : 'single', theme);
      try {
        await h.frame.evaluate(() => window.__TRACK59__.jump(1));
        const result = await h.frame.evaluate(() => {
          const sel = e => e ? (e.id ? '#' + e.id : (e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''))) : null;
          const num = x => x && x !== 'auto' && x !== 'none' ? parseFloat(x) || 0 : 0;
          const visible = el => {
            if (!el) return false;
            for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
              const c = getComputedStyle(n);
              if (n.hidden || n.inert || c.display === 'none' || c.visibility === 'hidden') return false;
            }
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
          };
          const measure = el => {
            if (!el) return null;
            const r = el.getBoundingClientRect(), c = getComputedStyle(el);
            const boxes = [{left:r.left,right:r.right,top:r.top,bottom:r.bottom}];
            for (const pseudo of ['::before','::after']) {
              const s = getComputedStyle(el,pseudo);
              if (s.content !== 'none' && s.position === 'absolute') boxes.push({
                left:r.left + num(c.borderLeftWidth) + num(s.left),
                right:r.right - num(c.borderRightWidth) - num(s.right),
                top:r.top + num(c.borderTopWidth) + num(s.top),
                bottom:r.bottom - num(c.borderBottomWidth) - num(s.bottom)
              });
            }
            const left = Math.min(...boxes.map(b=>b.left)), right = Math.max(...boxes.map(b=>b.right));
            const top = Math.min(...boxes.map(b=>b.top)), bottom = Math.max(...boxes.map(b=>b.bottom));
            const x = (left + right) / 2, y = (top + bottom) / 2;
            const targets = [[x,top+1],[x,bottom-1],[left+1,y],[right-1,y]];
            const owners = targets.map(([px,py])=>{
              const hit = document.elementFromPoint(px,py);
              return hit === el || el.contains(hit);
            });
            const overlaps = [...document.querySelectorAll('button,a,[role=button],.card')].filter(other=>{
              if (other === el || !visible(other)) return false;
              const b = other.getBoundingClientRect();
              const area = Math.max(0,Math.min(right,b.right)-Math.max(left,b.left)) *
                Math.max(0,Math.min(bottom,b.bottom)-Math.max(top,b.top));
              return area > .5;
            }).map(sel);
            return {selector:sel(el), visible:visible(el),w:r.width,h:r.height,hitW:right-left,hitH:bottom-top,owners,overlaps};
          };
          return {
            more:measure(document.querySelector('.lt-toolbar-more')),
            prev:measure(document.getElementById('prevBtn')),
            next:measure(document.getElementById('nextBtn')),
            tools:[...document.querySelectorAll('.lt-toolbar-tools button')].map(measure).filter(v=>v?.visible)
          };
        });
        const label = width + '/' + theme;
        assert.ok(result.more && result.prev && result.next, label + ' 버튼 모두 DOM에 존재');
        if (width === 390) {
          if (result.more.visible) {
            assert.ok(Math.abs(result.more.w-36)<.6 && Math.abs(result.more.h-36)<.6,label+' 36px 모양 유지');
            assert.ok(result.more.hitW>=44 && result.more.hitH>=44,label+' 더 보기 누름 44px');
            assert.deepEqual(result.more.owners,[true,true,true,true],label+' 더 보기 네 가장자리');
            assert.deepEqual(result.more.overlaps,[],label+' 더 보기 다른 단추와 겹치지 않음');
          } else {
            // 단추가 하나 줄었다(#1758) — 넘침이 없으면 더 보기 단추가 숨고 모든 도구는 바로 보인다.
            assert.ok(result.tools.length >= 4,label+' 넘침 없이 도구 줄 그대로 보임');
          }
        }
        if (width === 1440) {
          for (const btn of [result.prev,result.next]) {
            assert.ok(Math.abs(btn.w-34)<.6 && Math.abs(btn.h-30)<.6,label+' 넓은 화면 넘김 모양 34×30 유지');
          }
        }
        for (const btn of [result.prev,result.next]) {
          if (!btn.visible) continue; // 844×390의 화면 아래로 배치된 알약은 보이지 않는다.
          assert.ok(btn.hitW>=44 && btn.hitH>=44,label+' 넘김 누름 44px: '+btn.selector);
          assert.deepEqual(btn.owners,[true,true,true,true],label+' 넘김 가장자리 '+btn.selector);
          assert.deepEqual(btn.overlaps,[],label+' 넘김과 다른 단추·카드의 간섭 '+btn.selector);
        }
        assert.ok(result.tools.length>=4,label+' 책 도구 줄 실제 표시');
        for (const btn of result.tools) {
          assert.ok(btn.hitW>=44 && btn.hitH>=44,label+' 도구 줄 44px: '+btn.selector+' '+btn.hitW+'×'+btn.hitH);
          assert.deepEqual(btn.owners,[true,true,true,true],label+' 도구 줄 가장자리: '+btn.selector);
        }
        assert.deepEqual(h.errors,[],label+' 책 실행 오류 없음');
      } finally { await h.ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});


// #1632: 머리줄 중복 목차를 없애고 '목록' 클릭·키보드로 같은 4번째 장에 도착한다.
test('#1632 책 머리줄 목차 제거·목록에서 같은 장으로 이동·뒤로 가기 복원(390·1440 × 밤·정원)', {
  skip: REQUIRE ? false : skip, timeout: 180000
}, async () => {
  if (skip) assert.fail(skip);
  const server=await serve(ROOT);
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  try{
    for(const [width,height] of [[390,844],[1440,900]]) for(const theme of ['night','garden']){
      const env=await openBook(browser,base,width,height,width===390?'single':'double',theme);
      const {ctx,frame,page,errors}=env;
      const tag=width+'/'+theme;
      try{
        assert.equal(await frame.locator('#archiveBtn').count(),0,tag+' 헤더 목록 단추 0');
        const list=frame.locator('#bookDisplayList');
        assert.equal(await list.textContent(),'목록',tag+' 목록 단추');
        await list.click();
        await frame.waitForFunction(()=>document.getElementById('archivePanel')?.classList.contains('open'),null,{timeout:10000});
        assert.equal(await list.getAttribute('aria-checked'),'true',tag+' 목록 선택 표시');
        await frame.locator('#tocSpreadBtn').click();
        const choice=frame.locator('#archivePanel [data-jump="3"]').first();
        await choice.click();
        await frame.waitForFunction(()=>{
          const s=window.__TRACK59__.getState();
          return s.page===3 && s.machineState==='IDLE' && !s.queued;
        },null,{timeout:10000});
        assert.equal((await frame.evaluate(()=>window.__TRACK59__.getState())).page,3,tag+' 목록에서 4번째 장 도착');
        assert.equal(await list.getAttribute('aria-checked'),'false',tag+' 책으로 자동 전환');
        await frame.evaluate(()=>history.back());
        await frame.waitForFunction(()=>document.getElementById('archivePanel')?.classList.contains('open'),null,{timeout:10000});
        assert.equal(await list.getAttribute('aria-checked'),'true',tag+' 뒤로 가면 목록 복귀');
        await choice.focus();
        await page.keyboard.press('Enter');
        await frame.waitForFunction(()=>{
          const s=window.__TRACK59__.getState();
          return s.page===3 && s.machineState==='IDLE' && !s.queued;
        },null,{timeout:10000});
        assert.equal((await frame.evaluate(()=>window.__TRACK59__.getState())).page,3,tag+' 키보드 Enter도 같은 4번째 장');
        assert.deepEqual(errors,[],tag+' 실행 오류 없음');
      }finally{await ctx.close()}
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

// #1711: 휴대폰에서 손가락 밀기 시작 y가 가로 좌표로 잡혀 세로 모드로 잠기는 문제를
// 실제 손가락 입력으로 재현하고, 고친 뒤에는 어느 시작 위치에서도 가로 밀기로
// 쪽이 넘어가는지 본다. 아래 소스 시험은 브라우저 없이도 오타를 먼저 잡는다.
test('#1711 소스: 터치 시작 y는 세로 좌표로 잡힌다', () => {
  assert.match(BOOK, /touch=\{id:e\.pointerId,x:e\.clientX,y:e\.clientY,lastX:e\.clientX,lastY:e\.clientY/, '터치 시작값 y는 e.clientY여야 한다');
  assert.ok(!BOOK.includes('y:e.clientX'), '시작 y에 가로 좌표가 다시 들어가지 않는다');
});

// 아래 도우미는 프로브와 같은 손가락 입력(Input.dispatchTouchEvent)으로
// 프레임까지 실제 포인터 이벤트가 닿는 상태에서 쪽 번호만으로 판정한다.
async function open1711Book(browser, base, width, height, theme, touch = true) {
  const ctx = await browser.newContext({ locale: 'ko-KR',
    viewport: { width, height },
    hasTouch: touch,
    isMobile: touch,
    reducedMotion: 'reduce'
  });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  await ctx.addInitScript(() => { try { localStorage.removeItem('lt41-book-view'); } catch {} });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '책 프레임이 열리지 않음');
  await frame.waitForFunction(() => window.__TRACK59__ && window.__TRACK59__.getState().total > 0, null, { timeout: 15000 });
  return { ctx, page, frame, errors };
}

async function swipe1711(page, from, to) {
  const cdp = await page.context().newCDPSession(page);
  const point = (p) => ({ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 });
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(from)] });
    for (let i = 1; i <= 14; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point({ x: from.x + (to.x - from.x) * i / 14, y: from.y + (to.y - from.y) * i / 14 })]
      });
      await page.waitForTimeout(10);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function longPress1711(page, at, ms, whileHeld) {
  const cdp = await page.context().newCDPSession(page);
  const point = (p) => ({ x: p.x, y: p.y, id: 1, radiusX: 4, radiusY: 4, force: 1 });
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point(at)] });
    await page.waitForTimeout(ms);
    if (whileHeld) await whileHeld();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally { await cdp.detach(); }
}

async function pageOf1711(frame) {
  const s = await frame.evaluate(() => window.__TRACK59__.getState());
  return { page: s.page, machineState: s.machineState, shape: s.shape, total: s.total };
}

async function mobileBox1711(frame) {
  const box = await frame.locator('#mobilePage').boundingBox();
  assert.ok(box, '휴대폰 쪽 상자가 보이지 않음');
  return box;
}

function pointIn(box, fx, fy) {
  return { x: box.x + box.width * fx, y: box.y + box.height * fy };
}

async function expectPage1711(frame, expected, tag) {
  await frame.waitForFunction((want) => {
    const s = window.__TRACK59__.getState();
    return s.page === want && s.machineState === 'IDLE';
  }, expected, { timeout: 8000 });
  const now = await pageOf1711(frame);
  assert.equal(now.page, expected, `${tag}: 쪽 ${expected}에 도착`);
  assert.equal(now.machineState, 'IDLE', `${tag}: 넘김 뒤 기계는 쉬는 상태`);
  return now;
}

test('#1711 실제 화면: 390·360에서 시작 위치 어디서나 가로 밀기로 쪽이 넘어간다', {
  skip: REQUIRE ? false : skip, timeout: 300000
}, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390, 844], [360, 740]]) {
      for (const theme of ['night', 'garden']) {
        const tag = `${width}/${theme}`;
        const env = await open1711Book(browser, base, width, height, theme);
        const { ctx, page, frame, errors } = env;
        try {
          const first = await pageOf1711(frame);
          assert.equal(first.shape, 'phone', `${tag}: 휴대폰 모양`);
          assert.equal(first.page, 0, `${tag}: 첫 쪽에서 시작`);
          assert.ok(first.total >= 8, `${tag}: 앞뒤 쪽이 있다`);

          // 아래쪽·가운데·위쪽에서 왼쪽으로 밀면 다음 쪽으로 넘어간다.
          for (const [fy, name] of [[0.35, '위'], [0.55, '가운데'], [0.80, '아래']]) {
            const box = await mobileBox1711(frame);
            const from = pointIn(box, 0.78, fy);
            await swipe1711(page, from, pointIn(box, 0.20, fy));
            await expectPage1711(frame, 1, `${tag} ${name} 왼쪽 밀기`);
            // 왼쪽 끝에서 오른쪽으로 밀면 이전 쪽으로 돌아온다.
            const back = await mobileBox1711(frame);
            await swipe1711(page, pointIn(back, 0.22, fy), pointIn(back, 0.78, fy));
            await expectPage1711(frame, 0, `${tag} ${name} 오른쪽 밀기`);
          }

          // 오른쪽 끝에서 왼쪽으로 밀어도 다음 쪽으로 넘어간다.
          {
            const box = await mobileBox1711(frame);
            await swipe1711(page, pointIn(box, 0.78, 0.55), pointIn(box, 0.20, 0.55));
            await expectPage1711(frame, 1, `${tag} 오른쪽 왼쪽 밀기`);
            const back = await mobileBox1711(frame);
            await swipe1711(page, pointIn(back, 0.22, 0.55), pointIn(back, 0.78, 0.55));
            await expectPage1711(frame, 0, `${tag} 오른쪽 오른쪽 밀기`);
          }

          // 세로로 밀면 쪽이 바뀌지 않는다.
          {
            const box = await mobileBox1711(frame);
            await swipe1711(page, pointIn(box, 0.50, 0.65), pointIn(box, 0.50, 0.30));
            await page.waitForTimeout(600);
            const after = await pageOf1711(frame);
            assert.equal(after.page, 0, `${tag} 세로 밀기: 쪽 유지`);
            assert.equal(after.machineState, 'IDLE', `${tag} 세로 밀기: 기계 쉬는 상태`);
          }

          // 짧게 밀면 안내가 뜨고 쪽은 유지된다.
          {
            const box = await mobileBox1711(frame);
            const from = pointIn(box, 0.78, 0.55);
            await swipe1711(page, from, { x: from.x - 25, y: from.y });
            await page.waitForTimeout(250);
            const toast = await frame.evaluate(() => ({
              text: document.getElementById('toast').textContent,
              show: document.getElementById('toast').classList.contains('show')
            }));
            assert.equal(toast.show, true, `${tag} 짧은 밀기: 안내가 떠 있음`);
            assert.ok(toast.text.includes('짧은 스와이프'), `${tag} 짧은 밀기: 짧은 스와이프 안내`);
            const after = await pageOf1711(frame);
            assert.equal(after.page, 0, `${tag} 짧은 밀기: 쪽 유지`);
            assert.equal(after.machineState, 'IDLE', `${tag} 짧은 밀기: 기계 쉬는 상태`);
          }

          // 길게 누르면 돋보기가 뜨고, 떼면 꺼진다.
          {
            const momentBox = await frame.locator('#mobilePage [data-moment]').first().boundingBox();
            assert.ok(momentBox, `${tag} 길게 누르기: 순간 카드가 보임`);
            const at = { x: momentBox.x + momentBox.width / 2, y: momentBox.y + Math.min(momentBox.height / 2, 80) };
            let lens = null;
            await longPress1711(page, at, 700, async () => {
              lens = await frame.evaluate(() => ({
                active: document.getElementById('mobileInspect').classList.contains('active'),
                state: window.__TRACK59__.getState().machineState
              }));
            });
            assert.equal(lens.active, true, `${tag} 길게 누르기: 누르고 있는 동안 돋보기 떠 있음`);
            await page.waitForTimeout(400);
            const cleared = await frame.evaluate(() => ({
              active: document.getElementById('mobileInspect').classList.contains('active'),
              state: window.__TRACK59__.getState().machineState
            }));
            assert.equal(cleared.active, false, `${tag} 길게 누르기 뒤: 돋보기 꺼짐`);
            assert.equal(cleared.state, 'IDLE', `${tag} 길게 누르기 뒤: 기계 쉬는 상태`);
          }

          assert.deepEqual(errors, [], `${tag} 실행 오류 없음`);
        } finally { await ctx.close(); }
      }
    }
  } finally { await browser.close(); server.close(); }
});


// 넓은 화면(1440)은 휴대폰 쪽 넘김 길이 아니다. 마우스로 끌어도 쪽이 넘어가지 않고
// 책 화면은 그대로 멈춰 있어야 한다(마우스 입력은 휴대폰 넘김 경로로 들어가지 않는다).
test('#1711 실제 화면: 1440 마우스로 끌면 휴대폰 쪽 넘김이 일어나지 않고 쪽이 그대로 있다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      const tag = `1440/${theme}`;
      const { ctx, page, frame, errors } = await open1711Book(browser, base, 1440, 900, theme, false);
      try {
        const first = await pageOf1711(frame);
        assert.notEqual(first.shape, 'phone', `${tag}: 넓은 화면 모양`);
        await page.mouse.move(760, 450);
        await page.mouse.down();
        for (let i = 1; i <= 14; i++) {
          await page.mouse.move(760 - (460 * i) / 14, 450);
          await page.waitForTimeout(10);
        }
        await page.mouse.up();
        await page.waitForTimeout(600);
        const after = await pageOf1711(frame);
        assert.equal(after.page, first.page, `${tag}: 마우스 끌기로 쪽이 바뀌지 않는다`);
        assert.equal(after.machineState, 'IDLE', `${tag}: 끌기 뒤 책 화면이 쉬는 상태`);
        assert.deepEqual(errors, [], `${tag} 실행 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); server.close(); }
});

test('#1778 실제 화면: 844x390·740x360에서 책 본문·쪽 번호·넘기기 줄이 화면 안에 들어온다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[844, 390], [740, 360]]) {
      for (const theme of ['night', 'garden']) {
        const tag = `${width}x${height}/${theme}`;
        const { ctx, frame, errors } = await openBook(browser, base, width, height, null, theme);
        try {
          const measured = await frame.evaluate(() => {
            const rect = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height) }; };
            return {
              viewportH: innerHeight,
              book: rect(document.getElementById('book')),
              nav: rect(document.querySelector('.nav-pill')),
              label: rect(document.getElementById('pageLabel')),
              shape: document.documentElement.dataset.bookShape,
              view: document.documentElement.dataset.bookView
            };
          });
          // 아래 공통 줄이 프레임 아래쪽을 덮으므로 그 공간 40px를 비운다.
          const limit = measured.viewportH - 40;
          for (const key of ['book', 'nav', 'label']) {
            const box = measured[key];
            assert.ok(box.top >= 0, `${tag}: ${key} 위쪽이 화면 밖 (top=${box.top})`);
            assert.ok(box.bottom <= limit, `${tag}: ${key} 아래쪽이 화면 밖 (bottom=${box.bottom}, limit=${limit})`);
          }
          const body = await frame.evaluate(() => {
            const el = document.querySelector('#mobileContent [data-moment], .page.right [data-moment]');
            if (!el) return { ok: false, bottom: 0, text: '' };
            const r = el.getBoundingClientRect();
            return { ok: r.width > 0 && r.height > 0, bottom: Math.round(r.bottom), text: (el.innerText || '').trim().slice(0, 40) };
          });
          assert.ok(body.ok && body.text, `${tag}: 책 본문이 보이는 쪽에 그려진다`);
          assert.ok(body.bottom <= limit, `${tag}: 책 본문 아래쪽이 화면 밖 (bottom=${body.bottom}, limit=${limit})`);
          const before = (await frame.locator('#pageLabel').textContent()).trim();
          await frame.evaluate(() => document.getElementById('nextBtn').click());
          await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent.trim() !== prev, before, { timeout: 5000 });
          const after = (await frame.locator('#pageLabel').textContent()).trim();
          assert.notEqual(after, before, `${tag}: 다음을 누르면 쪽 번호가 바뀐다`);
          const btn = await frame.locator('#nextBtn').boundingBox();
          assert.ok(btn && btn.width >= 44 && btn.height >= 44, `${tag}: 다음 단추 누름 영역 44px 이상`);
          assert.deepEqual(errors, [], `${tag}: 실행 오류 없음`);
        } finally { await ctx.close(); }
      }
    }
  } finally { await browser.close(); server.close(); }
});

test('#1778 실제 화면: 공개 감상 경로의 짧은 화면에서 책 본문·쪽 번호·넘기기 줄이 프레임 안에 있다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[844, 390], [740, 360]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { ctx, page } = await openShellState(browser, base, { kind: 'share', screen: 'book', width, height, theme });
      try {
        const m = await page.evaluate(() => {
          const doc = document.querySelector('#view').contentDocument;
          const box = (sel) => { const el = doc.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
          const small = [...doc.querySelectorAll('#mobileContent *')].filter((el) => {
            const r = el.getBoundingClientRect(), txt = (el.innerText || '').trim();
            return r.width > 0 && r.height > 0 && txt && txt.length < 60 && !el.children.length && parseFloat(getComputedStyle(el).fontSize) < 12;
          }).map((el) => (el.textContent || '').trim().slice(0, 20));
          return { frameH: doc.documentElement.clientHeight, book: box('#book'), nav: box('.nav-pill'), label: box('#pageLabel'), small, labelText: doc.getElementById('pageLabel').textContent.trim() };
        });
        for (const key of ['book', 'nav', 'label']) {
          assert.ok(m[key] && m[key].bottom <= m.frameH - 2, `${tag}: ${key}가 프레임 안 (bottom=${m[key] && m[key].bottom}, frame=${m.frameH})`);
        }
        assert.deepEqual(m.small, [], `${tag}: 보이는 글자 12px 미만 없음 ${JSON.stringify(m.small)}`);
        const before = m.labelText;
        await page.frameLocator('#view').locator('#nextBtn').click({ force: true });
        await page.waitForFunction((prev) => document.querySelector('#view').contentDocument.getElementById('pageLabel').textContent.trim() !== prev, before, { timeout: 5000 });
        const after = await page.frameLocator('#view').locator('#pageLabel').textContent();
        assert.notEqual(after.trim(), before, `${tag}: 다음을 누르면 쪽 번호가 바뀐다`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

test('#1805 짧은 내 책과 공개 책에서 영상 틀을 120px 이상 확보하고 넘기기 줄을 화면 안에 둔다', {
  skip: REQUIRE ? false : skip, timeout: 180_000
}, async () => {
  if (skip) assert.fail(skip);
  const { openShellState, fixtureTree } = await import('./helpers/shell-states.mjs');
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    // 바닥 링크가 접힌 공개 책에서도 쪽이 넘칠 만큼 긴 실제 기록으로 스크롤을 확인한다.
    const tree = fixtureTree();
    tree.moments[0].note = '영상을 본 뒤 기억하고 싶은 장면을 남겼어요. '.repeat(16).trim();
    for (const [width, height] of [[844, 390], [740, 360]]) {
      for (const kind of ['member', 'share']) {
        const { ctx, page } = await openShellState(browser, base, { kind, screen: 'book', width, height, tree });
        try {
          const frame = page.frameLocator('#view');
          const preview = frame.locator('#mobileContent :is(.yt-play,.yt-frame)').first();
          await preview.waitFor({ state: 'visible' });
          const { thumb, visibleThumb, nav, viewport, scrollable } = await preview.evaluate(el => {
            const doc = el.ownerDocument;
            const content = doc.getElementById('mobileContent');
            const thumbBox = el.getBoundingClientRect();
            const pageBox = content.getBoundingClientRect();
            return {
              thumb: thumbBox.height,
              visibleThumb: Math.min(thumbBox.bottom, pageBox.bottom) - Math.max(thumbBox.top, pageBox.top),
              nav: doc.querySelector('.nav-pill').getBoundingClientRect().toJSON(),
              viewport: doc.documentElement.clientHeight,
              scrollable: ['auto','scroll'].includes(getComputedStyle(content).overflowY)
            };
          });
          const tag = kind + ' ' + width + '×' + height;
          assert.ok(thumb >= 120, tag + ' 영상 틀 ' + thumb + 'px');
          assert.ok(visibleThumb >= 119, tag + ' 화면에 드러난 영상 틀 ' + visibleThumb + 'px');
          if (kind === 'member' && width === 740) {
            const gap = await page.evaluate(() => {
              const view = document.getElementById('view');
              const edge = view.getBoundingClientRect().left + view.contentWindow.innerWidth;
              return document.getElementById('mobile-add').getBoundingClientRect().left - edge;
            });
            assert.ok(gap >= 12, tag + ' 책 본문 오른쪽과 ＋ 단추 간격 12px 이상');
          }
          assert.ok(scrollable, tag + ' 책 쪽 안에서 스크롤');
          assert.ok(nav.top >= 0 && nav.bottom <= viewport, tag + ' 프레임 안의 넘기기 줄');
          const outerNav = await frame.locator('.nav-pill').boundingBox();
          assert.ok(outerNav.y >= 0 && outerNav.y + outerNav.height <= height, tag + ' 바깥 화면 안의 넘기기 줄');
          const content = frame.locator('#mobileContent');
          assert.ok(await content.evaluate(el => { el.scrollTop = el.scrollHeight; return el.scrollTop; }) > 0);
          assert.equal((await frame.locator('.nav-pill').boundingBox()).y, outerNav.y, tag + ' 스크롤에도 넘기기 줄 유지');
          const label = frame.locator('#pageLabel');
          const before = await label.textContent();
          await frame.locator('#nextBtn').click();
          await page.waitForFunction(previous =>
            document.querySelector('#view').contentDocument.getElementById('pageLabel').textContent !== previous, before);
          assert.equal(await content.evaluate(el => el.scrollTop), 0, tag + ' 새 쪽의 첫머리에서 시작');
        } finally { await ctx.close(); }
      }
    }
  } finally {
    await browser?.close();
    await new Promise(ok => server.close(ok));
  }
});

/* ── #1871: 순간이 많은 공개 책 ──────────────────────────────────────────────
   시간을 재서 판정하지 않는다(PC마다 다르다). 책 화면이 순간 하나를 그리려고 책 전체를 훑는 일이 다시 생기면
   LTMedia.describe 부름 수가 순간 수에 비례해 늘므로, 첫 그림과 쪽 넘기기에서 그 부름 수를 센다. */
const BIG_SHARE = 'share1871bbbbbbbbbbbbbbbb';
const BIG_TIME = '2026-11-28T00:00:00.000Z';
function bigPublicTree(count) {
  const moments = Array.from({ length: count }, (_, i) => ({
    id: 'b' + i, title: '순간 ' + (i + 1), date: '2026-11-' + String((i % 28) + 1).padStart(2, '0'), emotion: '설렘', note: '메모 ' + (i + 1),
    parentId: i ? 'b' + Math.floor((i - 1) / 4) : null, relation: i ? '이유 ' + i : '',
    url: i % 5 === 0 ? '' : i % 5 === 3 ? 'https://example.com/photos/' + i + '.jpg' : 'https://www.youtube.com/watch?v=' + String(1e10 + i).padStart(11, 'A'),
    mediaMetadata: null, x: null, y: null, rot: 0, color: 'violet', keywords: [], privacy: 'public', createdAt: BIG_TIME, links: []
  }));
  const edges = moments.filter((m) => m.parentId).map((m) => ({ id: 'e' + m.id, kind: 'parent', from: m.parentId, to: m.id, reason: m.relation }));
  return { id: 'tbig', title: '큰 공개 트리', subject: '시험', coverMomentId: '', coverDesign: '', inbox: false, createdAt: BIG_TIME, updatedAt: BIG_TIME, moments, edges };
}

test('#1871 실제 화면: 순간이 많은 공개 책도 첫 그림·쪽 넘기기·목차 건너뛰기·주소로 열기가 순간 수와 상관없이 같은 일만 한다(1440·390)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const count = Math.min(MAX_MOMENTS, 600);
  const tree = bigPublicTree(count);
  const entryIndex = Math.floor(count * 0.6);
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, view] of [[1440, 900, 'double'], [390, 844, 'single']]) {
      const key = `${width}×${height}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, serviceWorkers: 'block' });
      await ctx.addInitScript(() => {
        let media;
        Object.defineProperty(window, 'LTMedia', { configurable: true, get: () => media, set(value) {
          media = value;
          if (value && typeof value.describe === 'function' && !value.__counted) {
            const original = value.describe;
            value.describe = function (...args) { try { window.top.__describeCalls = (window.top.__describeCalls || 0) + 1; } catch {} return original.apply(this, args); };
            value.__counted = true;
          }
        } });
      });
      await ctx.route('**/*', (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== base) return route.abort();
        if (url.pathname === '/api/public/shares/' + BIG_SHARE) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, share: { id: BIG_SHARE, view: 'book', entryMomentId: tree.moments[entryIndex].id }, tree }) });
        }
        // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기(/api/public/visits/…)를 쓴다 — 같은 자료를 방문 모양으로 준다.
        if (url.pathname === '/api/public/visits/' + BIG_SHARE) {
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: BIG_SHARE, view: 'book', entryMomentId: tree.moments[entryIndex].id, prefs: {} }, tree, shelf: [] }) });
        }
        if (url.pathname === '/api/account') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
        if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [], shares: [] }) });
        return route.continue();
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      try {
        await page.goto(`${base}/v41/#share/${BIG_SHARE}/book`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => { const f = document.querySelector('#view'); const w = f && !f.hidden ? f.contentWindow : null; return !!w?.__TRACK59__ && f.contentDocument.querySelector('.moment'); }, null, { timeout: 60000 });
        const frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
        await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');
        const total = view === 'double' ? Math.ceil(count / 2) : count;
        const expectedPage = view === 'double' ? Math.floor(entryIndex / 2) : entryIndex;
        const state = () => frame.evaluate(() => { const s = window.__TRACK59__.getState(); return { page: s.page, total: s.total, view: s.view, label: document.getElementById('pageLabel').textContent }; });
        const first = await state();
        assert.equal(first.view, view, key + ' 보기 모양');
        assert.equal(first.total, total, key + ' 전체 쪽 수는 순간 수에서 나온다');
        assert.equal(first.page, expectedPage, key + ' 공유 주소가 가리키는 순간의 쪽으로 열린다');
        assert.equal(first.label, String(expectedPage + 1).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), key + ' 쪽 번호 표시');
        assert.equal(await frame.evaluate((id) => !!document.querySelector('[data-moment="' + id + '"]'), tree.moments[entryIndex].id), true, key + ' 그 순간이 그려져 있다');

        // 날짜 표기 알림: 다른 표기를 알리면 쪽을 다시 그리고 날짜가 바뀐다(뜰 때 셸이 보내는 첫 알림만 같은 표기면 다시 그리지 않는다 — 그 뒤 알림은 모두 그린다).
        // #2227: 셸은 책이 뜬 뒤 1.6초에 날짜 표기 알림을 한 번 더 보낸다. 그 알림이 아래 재두르기보다 늦게 도착하면
        // 방금 바꾼 표기를 다시 덮어 쓰므로(순서 경쟁), 반복 알림이 지나간 뒤에 재둔다 — 단언은 그대로다.
        await page.waitForTimeout(1800);
        const redraws = (value) => frame.evaluate(async (v) => {
          const pages = ['leftPage', 'rightPage', 'mobileContent'].map((id) => document.getElementById(id)).filter(Boolean);
          let changes = 0;
          const observer = new MutationObserver((records) => { changes += records.length; });
          for (const node of pages) observer.observe(node, { childList: true, subtree: true });
          window.dispatchEvent(new MessageEvent('message', { data: { type: 'lt41-date-style', value: v }, origin: location.origin, source: window.parent }));
          await new Promise((done) => setTimeout(done, 400));
          observer.disconnect();
          return changes;
        }, value);
        const dateText = () => frame.evaluate(() => document.querySelector('.moment-meta-copy, .moment-title p')?.textContent || '');
        const dotText = await dateText();
        assert.ok(await redraws('dash') > 0, key + ' 다른 날짜 표기를 알리면 쪽을 다시 그린다');
        assert.notEqual(await dateText(), dotText, key + ' 날짜가 새 표기로 바뀐다(' + dotText + ' → ' + await dateText() + ')');
        assert.ok(await redraws('dot') > 0, key + ' 원래 표기로 돌아가도 다시 그린다');
        assert.equal(await dateText(), dotText, key + ' 원래 표기로 돌아간다');
        await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');

        const callsFirst = await page.evaluate(() => window.__describeCalls || 0);
        assert.ok(callsFirst <= 8 * count, `${key} 첫 그림까지 describe는 순간 수의 8배 이하(${callsFirst}번 / ${count}순간)`);

        // 쪽 넘기기(단추): 쪽 하나를 그리는 데 책 전체를 다시 훑지 않는다. 첫 번째 넘김은 같은 영상별 목록을 처음 만드는 값(한 번)이 들어 있을 수 있어 재지 않는다.
        for (const how of ['warm', 'next', 'next', 'prev']) {
          const before = await state();
          const callsBefore = await page.evaluate(() => window.__describeCalls || 0);
          await frame.evaluate((id) => document.getElementById(id).click(), how === 'prev' ? 'prevBtn' : 'nextBtn');
          await frame.waitForFunction((label) => document.getElementById('pageLabel').textContent !== label && window.__TRACK59__.getState().machineState === 'IDLE', before.label, { timeout: 10000 });
          const after = await state();
          assert.equal(after.page, before.page + (how === 'prev' ? -1 : 1), key + ' ' + how + ' 한 쪽');
          const used = (await page.evaluate(() => window.__describeCalls || 0)) - callsBefore;
          if (how !== 'warm') assert.ok(used <= 40, `${key} 쪽 넘기기 한 번에 describe ${used}번(순간 ${count}개에 비례하면 안 된다)`);
        }
        // 방향키.
        await frame.evaluate(() => document.getElementById('nextBtn').focus());
        const beforeKey = await state();
        await page.keyboard.press('ArrowRight');
        await frame.waitForFunction((label) => document.getElementById('pageLabel').textContent !== label, beforeKey.label, { timeout: 10000 });
        assert.equal((await state()).page, beforeKey.page + 1, key + ' 오른쪽 방향키');

        // 목차에서 맨 끝 순간으로 바로 가기.
        await frame.evaluate(() => window.__TRACK59__.openArchive());
        const lastId = tree.moments.at(-1).id;
        // 기본 목차(이어진 순서)는 지금 보는 순간까지만 펼친다 — 아무 순간으로나 가는 '장별 전체' 목차로 바꿔서 끝 순간을 고른다.
        await frame.evaluate(() => document.getElementById('tocSpreadBtn').click());
        assert.match(await frame.locator('#journeySummary').textContent(), new RegExp('^' + count + '개 · '), key + ' 장별 목차의 전체 순간 수');
        await frame.locator('#tocSpreads').evaluate(list => { list.scrollTop = list.scrollHeight; });
        await frame.waitForFunction((id) => !!document.querySelector('#archivePanel.open #tocSpreads .journey-item[data-focus="' + id + '"]'), lastId, { timeout: 20000 });
        await frame.evaluate((id) => document.querySelector('#archivePanel .journey-item[data-focus="' + id + '"]').click(), lastId);
        await frame.waitForFunction(() => !document.getElementById('archivePanel').classList.contains('open') && window.__TRACK59__.getState().machineState === 'IDLE', null, { timeout: 15000 });
        const end = await state();
        assert.equal(end.page, total - 1, key + ' 목차에서 끝 순간으로 건너뛴다');
        assert.equal(end.label, String(total).padStart(2, '0') + ' / ' + String(total).padStart(2, '0'), key + ' 마지막 쪽 번호');
        assert.equal(await frame.evaluate((id) => !!document.querySelector('[data-moment="' + id + '"]'), lastId), true, key + ' 끝 순간이 그려져 있다');
        assert.equal(await frame.evaluate(() => document.getElementById('nextBtn').disabled), true, key + ' 끝에서는 다음 단추가 잠긴다');

        // 가로 넘침 0(셸·책 둘 다).
        const overflow = await page.evaluate(() => {
          const d = document.querySelector('#view').contentDocument.documentElement;
          return { shell: document.documentElement.scrollWidth - document.documentElement.clientWidth, book: d.scrollWidth - d.clientWidth };
        });
        assert.ok(overflow.shell <= 0 && overflow.book <= 0, key + ' 가로 넘침 0 ' + JSON.stringify(overflow));
        assert.deepEqual(errors, [], key + ' 페이지 오류 0');
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close();
    server.close();
  }
});


// #1940 20번: 순간을 지우면 확인 창에 제목이 있고 쉬운 말로 묻는다. 지운 뒤 '되돌리기' 알림은 읽는 글 위에 뜨지 않고
// 위쪽 띠(저장 실패 띠와 같은 부품)에 자리를 잡는다 — 글과 겹침 0, 단추 44px 이상, 누르면 순간이 돌아온다. 작업공간 요청은 실제 처리기에 넘긴다.
test('#1940 20번 순간 삭제: 확인 창에 제목, 되돌리기는 읽는 글을 가리지 않는 위쪽 띠(1440·390 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip && REQUIRE) assert.fail(skip);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const { workspaceContract } = await import('./helpers/v41-trash-client.mjs');
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  const rows = [];
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const { ctx, page, errors } = await openShellState(browser, base, { kind: 'member', screen: 'book', width, height, theme, touch: width < 800, workspaceWrites: workspaceContract });
      const label = `${width}×${height} ${theme}`;
      try {
        const frame = page.frames().find((f) => f.url().includes('track59-sketchbook'));
        const count = () => page.evaluate(() => window.LT41.tree.moments.length);
        const before = await count();
        await frame.locator('text=고치기').first().click();
        await page.waitForSelector('#write-panel[open]', { timeout: 15000 });
        await page.locator('#delete-moment').click();
        await page.waitForSelector('#lt-confirm[open]', { timeout: 15000 });
        const dialog = await page.evaluate(() => {
          const d = document.getElementById('lt-confirm');
          const title = d.querySelector('.lt-confirm-title');
          const r = d.getBoundingClientRect(), t = title.getBoundingClientRect();
          return { title: title.textContent.trim(), titleShown: !title.hidden && t.height > 0, labelledby: d.getAttribute('aria-labelledby'), message: d.querySelector('.lt-confirm-message').textContent.trim(), buttons: [...d.querySelectorAll('button')].map((b) => b.textContent.trim()), box: { x: r.left, y: r.top, r: r.right, b: r.bottom }, vw: innerWidth, vh: innerHeight };
        });
        assert.equal(dialog.title, '이 순간을 삭제할까요?', label + ': 확인 창 제목');
        assert.ok(dialog.titleShown, label + ': 제목이 보인다');
        assert.equal(dialog.labelledby, 'lt-confirm-title', label + ': 창 이름은 제목');
        assert.doesNotMatch(dialog.message, /자식|해제/, label + ': 어려운 말을 쓰지 않는다(' + dialog.message + ')');
        assert.deepEqual(dialog.buttons, ['취소', '삭제'], label + ': 단추 이름');
        assert.ok(dialog.box.x >= 0 && dialog.box.r <= dialog.vw && dialog.box.y >= 0 && dialog.box.b <= dialog.vh, label + ': 확인 창이 화면 안');
        await page.locator('#lt-confirm-ok').click();
        await page.waitForSelector('#undo-feedback:not([hidden])', { timeout: 10000 });
        await page.waitForFunction(() => document.getElementById('undo-message').textContent === '최근 삭제로 옮겼어요.');
        const m = await page.evaluate(() => {
          const strip = document.getElementById('undo-feedback');
          const toast = document.getElementById('toast');
          const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          const frameEl = document.querySelector('#view');
          const fr = frameEl.getBoundingClientRect();
          const sb = box(strip);
          // 읽는 글(책 안의 보이는 글자)과 띠가 겹치는 곳을 센다.
          const doc = frameEl.contentDocument;
          const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
          let overlaps = 0;
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent.trim()) continue;
            const cs = doc.defaultView.getComputedStyle(n.parentElement);
            if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) continue;
            const range = doc.createRange(); range.selectNodeContents(n);
            for (const rc of range.getClientRects()) {
              const w = Math.min(rc.right + fr.left, sb.r) - Math.max(rc.left + fr.left, sb.x), h = Math.min(rc.bottom + fr.top, sb.b) - Math.max(rc.top + fr.top, sb.y);
              if (w > 1 && h > 1) overlaps++;
            }
          }
          const undo = strip.querySelector('button');
          return { text: strip.innerText.replace(/\s+/g, ' '), strip: sb, stageTop: box(document.getElementById('stage')).y, toastText: toast && !toast.hidden ? toast.textContent : '', undo: undo ? box(undo) : null, undoText: undo?.textContent.trim(), overlaps, vw: innerWidth };
        });
        rows.push({ label, ...m });
        assert.match(m.text, /최근 삭제로 옮겼어요/, label + ': 서버가 삭제를 확인했다는 말');
        assert.equal(m.undoText, '되돌리기', label + ': 되돌리기 단추');
        assert.ok(m.undo.w >= 44 && m.undo.h >= 44, label + ': 되돌리기 누름 영역 44×44 이상(' + Math.round(m.undo.w) + '×' + Math.round(m.undo.h) + ')');
        assert.ok(m.strip.x >= 0 && m.strip.r <= m.vw + 1, label + ': 띠가 화면 안');
        assert.ok(m.stageTop >= m.strip.b - 1, label + ': 띠가 자리를 차지해 화면(책)이 그 아래로 내려간다(띠 아래 ' + Math.round(m.strip.b) + ', 책 위 ' + Math.round(m.stageTop) + ')');
        assert.equal(m.overlaps, 0, label + ': 읽는 글과 겹치지 않는다');
        assert.doesNotMatch(m.toastText, /최근 삭제로 옮겼어요/, label + ': 떠 있는 알림으로는 따로 알리지 않는다');
        assert.equal(await count(), before - 1, label + ': 순간이 하나 줄었다');
        await page.locator('#undo-actions button').click();
        await page.waitForFunction((n) => window.LT41.tree.moments.length === n, before, { timeout: 15000 });
        await page.waitForSelector('#undo-feedback[hidden]', { state: 'attached', timeout: 10000 });
        assert.deepEqual(errors, [], label + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1940 20번 삭제 뒤 되돌리기 띠', JSON.stringify(rows));
    if (browser) await browser.close().catch(() => {});
    await new Promise((ok) => server.close(ok));
  }
});

/* ── #2243: 방문 책의 담기 막대가 쪽 넘김 줄·쪽 번호·→ 단추·한마디 줄을 가리지 않는다 ──
   #2213의 --lt-safe-bottom 장치를 방문 책(track59-sketchbook)에도 같은 규칙으로 적용한다.
   막대가 보이는 동안 책 아래 줄들이 막대 윗변 위에 있어야 하고(겹침 0), 막대가 보이지 않을 때
   (내 책, 390 세로 2장의 휴대폰 펼침 전체화면)는 자리가 그대로다. */
const SHARE_2243 = 'share2243aaaaaaaaaaaaaaaa';
function smallPublicTree2243() {
  const moments = Array.from({ length: 4 }, (_, i) => ({
    id: 'b' + i, title: '순간 ' + (i + 1), date: '2026-12-0' + (i + 1), emotion: '설렘', note: '메모 ' + (i + 1),
    parentId: i ? 'b' + Math.floor((i - 1) / 4) : null, relation: i ? '이유 ' + i : '',
    url: i === 3 ? '' : 'https://www.youtube.com/watch?v=' + String(1e10 + i).padStart(11, 'A'),
    mediaMetadata: null, x: null, y: null, rot: 0, color: 'violet', keywords: [], privacy: 'public', createdAt: BIG_TIME, links: []
  }));
  const edges = moments.filter((m) => m.parentId).map((m) => ({ id: 'e' + m.id, kind: 'parent', from: m.parentId, to: m.id, reason: m.relation }));
  return { id: 't2243', title: '방문 책 트리', subject: '시험', coverMomentId: '', coverDesign: '', inbox: false, createdAt: BIG_TIME, updatedAt: BIG_TIME, moments, edges };
}
const measure2243 = (page, scrollToEnd) => page.evaluate((end) => {
  const f0 = document.querySelector('#view:not([hidden])');
  if (end && !document.fullscreenElement) { const s = f0.contentDocument.scrollingElement; s.scrollTop = s.scrollHeight; }
  const bar = document.querySelector('.visit-tree-save-actions');
  const f = document.querySelector('#view:not([hidden])');
  const fr = f.getBoundingClientRect();
  const padBottom = parseFloat(getComputedStyle(f).paddingBottom) || 0;
  const contentBottom = fr.bottom - padBottom;
  const covered = !!document.fullscreenElement;
  const clip = (r) => { const top = Math.max(r.top, fr.top), bottom = Math.min(r.bottom, contentBottom); return { x: r.left, y: top, w: r.width, h: Math.max(0, bottom - top) }; };
  const rectOf = (el) => el ? clip(el.getBoundingClientRect()) : null;
  const area = (a, b) => a && b ? Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)) : -1;
  const barRect = bar && !bar.hidden && bar.getClientRects().length && !covered ? clip(bar.getBoundingClientRect()) : null;
  // 휴대폰 세로: 막대는 접히고 우하단 '담기' 단추 하나만 보인다(#2243 정함).
  const fabEl = document.querySelector('.visit-tree-save-fab');
  const fabBox = fabEl && fabEl.getClientRects().length && !covered ? fabEl.getBoundingClientRect() : null;
  const fabR = fabBox ? clip(fabBox) : null;
  const d = f.contentDocument;
  return {
    covered, barVisible: !!barRect, safeBottom: document.documentElement.style.getPropertyValue('--lt-safe-bottom'),
    fabVisible: !!fabBox, fabW: fabBox ? +fabBox.width.toFixed(1) : null, fabH: fabBox ? +fabBox.height.toFixed(1) : null,
    fabInside: fabBox ? fabBox.left >= 0 && fabBox.top >= 0 && fabBox.right <= innerWidth && fabBox.bottom <= innerHeight : null,
    ovFabPill: area(fabR, rectOf(d.querySelector('.nav-pill'))),
    ovFabNext: area(fabR, rectOf(d.getElementById('nextBtn'))),
    ovFabLabel: area(fabR, rectOf(d.getElementById('pageLabel'))),
    ovFabWhy: area(fabR, rectOf(d.querySelector('.why-margin'))),
    contentBottom: +contentBottom.toFixed(1), barTop: barRect ? +barRect.y.toFixed(1) : null,
    ovPill: area(barRect, rectOf(d.querySelector('.nav-pill'))),
    ovNext: area(barRect, rectOf(d.getElementById('nextBtn'))),
    ovLabel: area(barRect, rectOf(d.getElementById('pageLabel'))),
    ovWhy: area(barRect, rectOf(d.querySelector('.why-margin')))
  };
});
test('#2243 실제 화면: 방문 책에서 담기 막대가 쪽 넘김 줄·쪽 번호·→ 단추·한마디 줄과 겹치지 않고, 내 책 자리는 그대로다(390·1440 × 밤·정원 × 1장·2장)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 이 시험의 건너뜀이 실패다 — ${skip}`);
  const tree = smallPublicTree2243();
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const key = `${width}×${height} ${theme}`;
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41-book-view', 'single'); localStorage.setItem('lt41.tips.firstTree', '1'); }, theme);
        await ctx.route('**/*', (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== base) return route.abort();
          if (url.pathname === '/api/public/visits/' + SHARE_2243) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, visit: { shareId: SHARE_2243, view: 'book', entryMomentId: tree.moments[0].id, prefs: {} }, tree, shelf: [] }) });
          }
          if (url.pathname === '/api/account') return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ ok: false }) });
          if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [], shares: [] }) });
          return route.continue();
        });
        const page = await ctx.newPage();
        try {
          await page.goto(`${base}/v41/#visit/${SHARE_2243}/book`, { waitUntil: 'domcontentloaded' });
          await page.waitForFunction(() => { const f = document.querySelector('#view'); const w = f && !f.hidden ? f.contentWindow : null; return !!w?.__TRACK59__ && f.contentDocument.querySelector('.moment'); }, null, { timeout: 60000 });
          const frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
          await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');
          await page.waitForTimeout(600);
          // #2243: 막대가 보이는 동안은 자리 잡기(안전 여백 적용)까지 기다린다 — 첫 그림 직후에는 막대가 늦게 뜬다.
          try {
            await page.waitForFunction(() => {
              if (document.fullscreenElement) return true;
              const fab = document.querySelector('.visit-tree-save-fab');
              if (fab && fab.getClientRects().length) return true;
              const f = document.querySelector('#view:not([hidden])');
              const bar = document.querySelector('.visit-tree-save-actions');
              return !!(bar && !bar.hidden && bar.getClientRects().length && (parseFloat(getComputedStyle(f).paddingBottom) || 0) > 0);
            }, null, { timeout: 15000 });
          } catch { /* 자리가 잡히지 않으면 아래 겹침 단정이 수치로 실패한다 */ }
          for (const view of ['single', 'double']) {
            if (view === 'double') {
              await frame.evaluate(() => document.getElementById('doubleViewBtn').click());
              await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');
              await page.waitForTimeout(600);
            }
            const m = await measure2243(page, true);
            if (m.covered) {
              // 390 세로 2장은 휴대폰 펼침 전체화면이다 — 막대가 책 아래에 덮여 보이지 않으므로 겹침이 없다(#2243 정함: 보이지 않을 때는 자리 그대로).
              assert.equal(m.covered, true, key + ' ' + view + ' 2장 전체화면 덮임(막대 보이지 않음)');
            } else if (width <= 600 && height > width) {
              // 휴대폰 세로: 막대는 접히고 우하단 담기 단추 하나만 보인다. 단추는 44px 이상·화면 안이고, 쪽 넘김 줄·쪽 번호·한마디 줄과 겹치지 않으며, 띠가 없어 쪽 높이가 그대로다.
              assert.equal(m.barVisible, false, key + ' ' + view + ' 막대는 접혀 보이지 않는다');
              assert.equal(m.fabVisible, true, key + ' ' + view + ' 담기 단추가 보인다');
              assert.ok(m.fabW >= 44 && m.fabH >= 44, key + ' ' + view + ' 담기 단추 크기 ' + m.fabW + '×' + m.fabH);
              assert.equal(m.fabInside, true, key + ' ' + view + ' 담기 단추가 화면 안에 있다');
              assert.equal(m.safeBottom, '0px', key + ' ' + view + ' 쪽 높이 변화 0(띠 없음)');
              assert.equal(m.ovFabPill, 0, key + ' ' + view + ' 담기 단추×쪽 넘김 줄 겹침 0');
              assert.equal(m.ovFabNext, 0, key + ' ' + view + ' 담기 단추×→ 단추 겹침 0');
              assert.equal(m.ovFabLabel, 0, key + ' ' + view + ' 담기 단추×쪽 번호 겹침 0');
              assert.equal(m.ovFabWhy, 0, key + ' ' + view + ' 담기 단추×한마디 줄 겹침 0');
            } else {
              assert.equal(m.barVisible, true, key + ' ' + view + ' 담기 막대가 보인다');
              // #2243 장치: 막대가 보이는 동안 화면 iframe의 실제 바닥(안전 여백)은 막대 윗변까지다 —
              // 프레임 안 어떤 줄도 막대 영역까지 내려올 수 없다(되돌리면 이 계약이 깨진다).
              assert.ok(m.contentBottom <= m.barTop + 1, key + ' ' + view + ' 프레임 바닥 ' + m.contentBottom + ' ≤ 막대 윗변 ' + m.barTop);
              assert.equal(m.ovPill, 0, key + ' ' + view + ' 막대×쪽 넘김 줄 겹침 0');
              assert.equal(m.ovNext, 0, key + ' ' + view + ' 막대×→ 단추 겹침 0');
              assert.equal(m.ovLabel, 0, key + ' ' + view + ' 막대×쪽 번호 겹침 0');
              assert.equal(m.ovWhy, 0, key + ' ' + view + ' 막대×한마디 줄 겹침 0');
            }
            // → 단추를 눌러 쪽이 넘어간다(390 세로 2장은 전체화면 덮임이라 세로에서 →가 화면 밖이라 제외한다).
            if (!(width === 390 && view === 'double')) {
              const before = await frame.evaluate(() => window.__TRACK59__.getState().page);
              await frame.evaluate(() => document.getElementById('nextBtn').click());
              await frame.waitForFunction((p) => window.__TRACK59__.getState().page !== p && window.__TRACK59__.getState().machineState === 'IDLE', before, { timeout: 10000 });
              assert.equal(await frame.evaluate(() => window.__TRACK59__.getState().page), before + 1, key + ' ' + view + ' → 한 쪽');
              await frame.evaluate(() => document.getElementById('prevBtn').click());
              await frame.waitForFunction((p) => window.__TRACK59__.getState().page === p && window.__TRACK59__.getState().machineState === 'IDLE', before, { timeout: 10000 });
            }
            if (view === 'double') {
              await frame.evaluate(() => { document.exitFullscreen?.().catch(() => {}); });
              await frame.evaluate(() => document.getElementById('singleViewBtn').click());
              await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');
              await page.waitForTimeout(400);
            }
          }
        } finally { await ctx.close(); }
      }
    }
    // 내 책: 담기 막대가 없으므로 자리는 그대로다 — 안전 여백에 막대가 더해지지 않는다.
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(() => { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41-book-view', 'double'); });
    const page = await ctx.newPage();
    try {
      await page.goto(`${base}/v41/#book`, { waitUntil: 'load' });
      const frame = await (async () => { for (let i = 0; i < 80; i++) { const f = page.frames().find((fr) => /track59-sketchbook/.test(fr.url())); if (f) return f; await page.waitForTimeout(250); } return null; })();
      assert.ok(frame, '내 책 프레임이 열린다');
      await frame.waitForFunction(() => window.__TRACK59__?.getState().machineState === 'IDLE');
      await page.waitForTimeout(600);
      const own = await page.evaluate(() => ({
        safeBottom: document.documentElement.style.getPropertyValue('--lt-safe-bottom'),
        bar: !!document.querySelector('.visit-tree-save-actions'),
        pill: (() => { const f = document.querySelector('#view:not([hidden])'); const r = f.contentDocument.querySelector('.nav-pill').getBoundingClientRect(); const fr = f.getBoundingClientRect(); return { x: +(fr.left + r.left).toFixed(1), y: +(fr.top + r.top).toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })()
      }));
      assert.equal(own.bar, false, '내 책에는 담기 막대가 없다');
      assert.equal(own.safeBottom, '0px', '내 책은 안전 여백이 그대로다');
      console.log('#2243 내 책 쪽 넘김 줄', JSON.stringify(own.pill));
    } finally { await ctx.close(); }
  } finally {
    if (browser) await browser.close().catch(() => {});
    await new Promise((ok) => server.close(ok));
  }
});
