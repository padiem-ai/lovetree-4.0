import { closeAll, closeServer } from './close-all.mjs';
// #1839 1단계 — 서재 위쪽 '내 순간 찾기' 화면 시험.
// 390×844·1440×900 × 밤·정원에서 찾기 → 결과 카드 → 눌러서 그 순간이 책으로 열림 → 뒤로 가기로 결과 복귀.
// 입구·카드 44px 이상, 겹침 0, 화면 안. 순간 900여 개에서 입력마다 걸린 시간을 재어 기록한다.
// 자료는 셸이 이미 받아 둔 작업공간(/api/workspace → parent.LT41.trees)뿐이고 서버를 새로 부르지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { serve } from './screen-audit.mjs';

const REQUIRE = process.env.LT_970_REQUIRE === '1' || process.env.LT_1839_REQUIRE === '1';
let chromium, skip = null;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Chromium 실행 파일 없음';
} catch { skip = 'playwright 패키지 없음'; }
const CAPTURE = process.env.LT1839_CAPTURE_DIR || '';

const moment = (id, date, extra = {}) => ({
  id, parentId: null, title: '순간 ' + id, note: '', emotion: '설렘', date,
  relation: '', links: [], url: '', createdAt: date + 'T09:00:00.000Z', ...extra
});
// 트리는 시작 순간이 하나여야 한다(도메인 규칙) — 앞 순간 아래로 이어 붙인다.
const chain = (moments) => moments.map((item, index) => ({ ...item, parentId: index ? moments[index - 1].id : null }));

// 순간 905개(트리 3개 × 300 — 한 트리 300개 한도) + 찾기 표적 5개가 든 트리 하나.
function fixture() {
  const filler = [];
  for (let t = 0; t < 3; t += 1) {
    const moments = [];
    for (let i = 0; i < 300; i += 1) {
      moments.push(moment(`f${t}-${i}`, '2026-0' + (t + 1) + '-1' + (i % 9),
        { title: '기록 ' + t + '-' + i, note: '평범한 하루의 메모 ' + i }));
    }
    filler.push({ id: 'tree-fill-' + t, title: '채움 트리 ' + (t + 1), subject: '가수', moments: chain(moments), edges: [] });
  }
  const target = {
    id: 'tree-target', title: '아이유 기록', subject: '아이유', edges: [],
    moments: chain([
      moment('m-title', '2026-10-01', { title: '아이유의 봄', note: '첫 무대를 봤다' }),
      moment('m-tag', '2026-11-20', { title: '새벽 편지', note: '조용한 목소리', keywords: ['가수:아이유'] }),
      moment('m-video', '2026-09-01', { title: '직캠 메모', note: '', mediaMetadata: { title: '아이유 콘서트 직캠', provider: 'youtube' }, url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
      moment('m-case', '2026-08-01', { title: 'IU 편지', note: '', keywords: ['가수:IU'] }),
      moment('m-late', '2026-07-01', { title: '다른 순간', note: '아이유 이야기는 아님' })
    ])
  };
  return [...filler, target];
}

const WORKSPACE = (trees) => JSON.stringify({
  revision: 1,
  state: { version: 1, trees, prefs: {} },
  subject: 'fixture-1839',
  writeSubjectBound: true,
  savedAt: '2026-11-20T09:00:00.000Z'
});

async function installRoutes(ctx, origin, trees) {
  // 970 시험과 같은 방식: 일반 API는 빈 응답, 작업공간만 내 기록으로 채운다.
  await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[],"shares":[]}' }));
  await ctx.route('**/api/workspace**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: WORKSPACE(trees) }));
}

function overlap(a, b) {
  return Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0;
}

test('#1839 1단계 내 순간 찾기 — 서재 입구·결과 카드·책으로 열기·뒤로 가기(390·1440 × 밤·정원)', { skip: REQUIRE ? false : (skip || undefined), timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT || 0) });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const times = [];
  if (CAPTURE) await mkdir(CAPTURE, { recursive: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
      try {
        await ctx.addInitScript((value) => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
        await installRoutes(ctx, origin, fixture());
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', (error) => { if (!/localStorage/.test(error.message)) errors.push(error.message); });
        await page.goto(origin + '/v41/?account=1', { waitUntil: 'load' });
        await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 30000 });
        await page.waitForFunction(() => document.getElementById('stage-loading')?.hidden === true, null, { timeout: 20000 });
        const intro = page.getByRole('button', { name: '아니요', exact: true });
        if (await intro.isVisible().catch(() => false)) await intro.click();
        // 서재는 위쪽 탭으로 연다(주소만으로는 첫 화면이 뜬다).
        await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate((button) => button.click());
        await page.waitForFunction(() => {
          const f = document.querySelector('iframe#view');
          return !!f && !f.hidden && f.contentWindow?.location.pathname.endsWith('/track32-bookshelf.html') && !!f.contentDocument?.querySelector('#shelfRail [data-book-index]');
        }, null, { timeout: 30000 });
        const frame = page.frameLocator('#view');
        const tag = width + '/' + theme;

        // 1) 입구: 서재 위쪽 한 칸, 44px 이상, 화면 안.
        const launch = frame.getByRole('button', { name: '내 순간 찾기', exact: true });
        await launch.waitFor({ timeout: 5000 });
        const blocked = await launch.evaluate((node) => { const result = []; for (let el = node; el; el = el.parentElement) if (el.inert || el.getAttribute('aria-hidden') === 'true') result.push(el.tagName + '#' + el.id); return result; });
        assert.deepEqual(blocked, [], tag + ' 접근성 숨김 조상 없음');
        assert.equal(await launch.getAttribute('aria-label'), '내 순간 찾기', tag + ' 접근성 이름 고정');
        const launchBox = await launch.boundingBox();
        assert.ok(launchBox.width >= 44 && launchBox.height >= 44, tag + ' 찾기 입구 누름 영역 44 이상');
        assert.ok(launchBox.x >= 0 && launchBox.y >= 0 && launchBox.x + launchBox.width <= width + 1 && launchBox.y + launchBox.height <= height + 1, tag + ' 찾기 입구 화면 안');
        await launch.click();
        const entry = frame.locator('#shelfMomentSearch');
        await entry.waitFor();
        assert.equal(await frame.locator('.shelf-find-label').textContent(), '내 순간 찾기', tag + ' 입구 이름');
        const input = frame.locator('#shelfMomentQuery');
        const inputBox = await input.boundingBox();
        assert.ok(inputBox.height >= 44, tag + ' 입구 높이 44 이상 (' + Math.round(inputBox.height) + ')');
        assert.ok(inputBox.x >= 0 && inputBox.y >= 0 && inputBox.x + inputBox.width <= width + 1 && inputBox.y + inputBox.height <= height + 1, tag + ' 입구 화면 안');

        // 2) 꼬리표로 찾기 → 제목이 맞은 카드가 먼저.
        await input.fill('아이유');
        const results = frame.locator('#shelfMomentResults');
        await results.waitFor();
        await frame.locator('.shelf-find-card').first().waitFor();
        assert.equal(await frame.locator('.shelf-find-title').first().textContent(), '아이유의 봄', tag + ' 태그·제목 찾기 첫 카드');
        const found = await frame.locator('.shelf-find-card').count();
        assert.ok(found >= 4, tag + ' 제목·메모·태그·영상 제목이 모두 걸린다 (' + found + ')');
        const firstCard = frame.locator('.shelf-find-card').first();
        const cardBox = await firstCard.boundingBox();
        assert.ok(cardBox.height >= 44, tag + ' 카드 높이 44 이상 (' + Math.round(cardBox.height) + ')');
        assert.ok(cardBox.x >= 0 && cardBox.x + cardBox.width <= width + 1 && cardBox.y >= 0 && cardBox.y + cardBox.height <= height + 1, tag + ' 카드 화면 안');
        const cardBoxes = await frame.locator('.shelf-find-card').evaluateAll((nodes) => nodes.slice(0, 6).map((node) => {
          const r = node.getBoundingClientRect();
          return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        }));
        for (let i = 0; i < cardBoxes.length; i += 1) for (let j = i + 1; j < cardBoxes.length; j += 1) {
          assert.equal(overlap(cardBoxes[i], cardBoxes[j]), false, tag + ' 카드 겹침 0');
        }
        assert.equal(await frame.locator('.shelf-find-meta').first().evaluate((node) => /2026\.10\.01/.test(node.textContent) && /아이유 기록/.test(node.textContent)), true, tag + ' 카드에 날짜·트리 이름');

        // 3) 띄어쓰기·대소문자 무시.
        await input.fill('아이 유의');
        assert.equal(await frame.locator('.shelf-find-title').first().textContent(), '아이유의 봄', tag + ' 띄어쓰기 무시');
        await input.fill('iu');
        assert.equal(await frame.locator('.shelf-find-title').first().textContent(), 'IU 편지', tag + ' 대소문자 무시');

        // 4) 결과 없음 안내.
        await input.fill('없는낱말검색');
        await frame.locator('.shelf-find-empty').waitFor();
        assert.equal(await frame.locator('.shelf-find-empty').textContent(), '찾는 순간이 없어요', tag + ' 결과 없음 안내');
        assert.equal(await frame.locator('.shelf-find-card').count(), 0, tag + ' 결과 없음 카드 0');

        // 5) 입력마다 걸린 시간(순간 900여 개) — 60ms 아래.
        await input.fill('기록');
        await frame.locator('.shelf-find-card').first().waitFor();
        const took = Number(await results.getAttribute('data-lt-search-ms'));
        const many = Number(await results.getAttribute('data-lt-search-count'));
        assert.ok(Number.isFinite(took) && took >= 0, tag + ' 찾기 시간 기록');
        assert.ok(took < 60, tag + ' 찾기 ' + took.toFixed(1) + 'ms (60ms 아래)');
        times.push(tag + ' ' + took.toFixed(1) + 'ms/' + many + '건');
        if (CAPTURE) await page.screenshot({ path: CAPTURE + '/' + width + '-' + theme + '-find.png', animations: 'disabled' });

        // 6) 카드 → 그 순간이 펼쳐진 책 → 뒤로 가기로 결과 복귀.
        await input.fill('아이유의 봄');
        await frame.locator('.shelf-find-card').first().waitFor();
        await frame.locator('.shelf-find-card').first().click();
        await frame.locator('#readerScreen.active').waitFor({ timeout: 15000 });
        await frame.locator('#closeBookButton:not(.hidden)').waitFor({ timeout: 15000 });
        assert.match(await frame.locator('#rightPage').innerText(), /아이유의 봄/, tag + ' 고른 순간이 책에 열림');
        if (CAPTURE) await page.screenshot({ path: CAPTURE + '/' + width + '-' + theme + '-book.png', animations: 'disabled' });
        await frame.locator('#backToShelf').click();
        await page.waitForFunction(() => !document.querySelector('#view')?.contentDocument?.querySelector('#readerScreen')?.classList.contains('active'), null, { timeout: 15000 });
        assert.equal(await input.inputValue(), '아이유의 봄', tag + ' 뒤로 가도 찾던 말이 남는다');
        assert.equal(await frame.locator('#shelfMomentResults').isVisible(), true, tag + ' 뒤로 가면 결과가 그대로');
        assert.equal(await frame.locator('.shelf-find-title').first().textContent(), '아이유의 봄', tag + ' 뒤로 가도 같은 결과');
        if (CAPTURE) await page.screenshot({ path: CAPTURE + '/' + width + '-' + theme + '-back.png', animations: 'disabled' });
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, tag + ' 가로 넘침 0');
        await frame.getByRole('button', { name: '닫기', exact: true }).click();
        assert.equal(await entry.isVisible(), false, tag + ' 찾기 닫기');
        assert.equal(await launch.getAttribute('aria-expanded'), 'false', tag + ' 입구 닫힘 표시');
      } finally { await ctx.close(); }
    }
    console.log('#1839 찾기 걸린 시간: ' + times.join(' · '));
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});

// 로그아웃이면 서재 자체가 열리지 않는다(지금 서재의 로그아웃 규칙) — 입구도 보이지 않는다.
test('#1839 1단계 로그아웃이면 내 순간 찾기 입구가 없다', { skip: REQUIRE ? false : (skip || undefined), timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT || 0) });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    try {
      await ctx.route('**/api/workspace', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":{"code":"not_logged_in"}}' }));
      await ctx.route('**/api/**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[],"shares":[]}' }));
      const page = await ctx.newPage();
      await page.goto(origin + '/v41/', { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate((button) => button.click());
      await page.waitForFunction(() => {
        const frame = document.querySelector('#view');
        return !frame || frame.hidden || frame.contentDocument?.querySelector('#shelfScreen') || document.body.textContent.includes('로그인하면 이 기능을 사용할 수 있어요.');
      }, null, { timeout: 15000 });
      const shelf = page.frameLocator('#view');
      assert.equal(await shelf.locator('#shelfMomentLaunch').count(), 0, '로그아웃이면 서재 찾기 입구 없음');
      assert.equal(await shelf.locator('#shelfMomentSearch').count(), 0, '로그아웃이면 서재 입구 없음');
      assert.equal(await page.locator('#shelfMomentSearch').count(), 0, '셸에도 입구 없음');
    } finally { await ctx.close(); }
  } finally {
    await closeAll(() => browser.close(), () => closeServer(server));
  }
});
