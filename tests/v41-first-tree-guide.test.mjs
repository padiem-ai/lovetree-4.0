// #2372: 처음 온 팬 안내의 순수 판정 — 대상(트리 없음·순간 0~2개)·진행 줄·'나중에' 7일 숨김.
// 화면 시험(v41-home-screen-952.test.mjs)이 이 판정으로 실제로 그려지는지까지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRST_TREE_GUIDE_MS, FIRST_TREE_GUIDE_SNOOZE_KEY, FIRST_TREE_GUIDE_TARGET,
  totalMomentCount, firstTreeGuideState, progressText, readSnoozedUntil,
  snoozeFirstTreeGuide, clearFirstTreeGuideSnooze,
} from '../public/v41/first-tree-guide.mjs';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const treeWith = count => ({ id: 't' + count, moments: Array.from({ length: count }, (_, i) => ({ id: 'm' + i })) });
const NOW = Date.parse('2026-12-09T00:00:00.000Z');

test('#2372 순간 합 — 트리 없음과 빈 트리는 0, 여러 트리를 더한다', () => {
  assert.equal(totalMomentCount([]), 0);
  assert.equal(totalMomentCount(null), 0);
  assert.equal(totalMomentCount(undefined), 0);
  assert.equal(totalMomentCount([treeWith(0)]), 0);
  assert.equal(totalMomentCount([treeWith(1), treeWith(1)]), 2);
  assert.equal(totalMomentCount([treeWith(2), treeWith(1)]), 3);
  assert.equal(totalMomentCount([{ moments: null }, {}, treeWith(2)]), 2);
});

test('#2372 대상 판정 — 순간 0개와 2개는 보이고 3개는 보이지 않는다', () => {
  const base = { owned: true, source: 'server', now: NOW };
  assert.deepEqual(firstTreeGuideState({ ...base, trees: [] }), { wanted: true, momentCount: 0, target: 3, snoozed: false });
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(0)] }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(2)] }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(1), treeWith(1)] }).wanted, true);
  const three = firstTreeGuideState({ ...base, trees: [treeWith(3)] });
  assert.equal(three.wanted, false);
  assert.equal(three.momentCount, 3);
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(4)] }).wanted, false);
});

test('#2372 대상 판정 — 로그아웃·예시·공유는 보이지 않는다', () => {
  assert.equal(firstTreeGuideState({ owned: false, source: 'server', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'example', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: 'share', trees: [], now: NOW }).wanted, false);
  assert.equal(firstTreeGuideState({ owned: true, source: '', trees: [], now: NOW }).wanted, false);
});

test('#2372 진행 줄 — 순간 n/3', () => {
  assert.equal(progressText(0), '순간 0/3');
  assert.equal(progressText(1), '순간 1/3');
  assert.equal(progressText(2), '순간 2/3');
  assert.equal(progressText(3), '순간 3/3');
  assert.equal(progressText(9), '순간 3/3');
  assert.equal(progressText(-1), '순간 0/3');
  assert.equal(FIRST_TREE_GUIDE_TARGET, 3);
});

test('#2372 나중에 숨김 — 7일 동안 숨고 지난 뒤 다시 보인다', () => {
  const store = new Map();
  const storage = {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  const { until, stored } = snoozeFirstTreeGuide(storage, NOW);
  assert.equal(stored, true);
  assert.equal(until, NOW + FIRST_TREE_GUIDE_MS);
  assert.equal(FIRST_TREE_GUIDE_MS, 7 * 24 * 60 * 60 * 1000);
  assert.equal(store.get(FIRST_TREE_GUIDE_SNOOZE_KEY), String(until));
  assert.equal(readSnoozedUntil(storage), until);
  const base = { owned: true, source: 'server', trees: [treeWith(1)] };
  // 숨긴 사이에는 보이지 않고, 경계(정확히 7일 뒤)에는 다시 보인다.
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: NOW + 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until - 1 }).wanted, false);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until }).wanted, true);
  assert.equal(firstTreeGuideState({ ...base, snoozedUntil: readSnoozedUntil(storage), now: until + 1000 }).wanted, true);
  // 순간 3개가 되면 숨김과 무관하게 보이지 않고, 숨김을 지운다.
  assert.equal(firstTreeGuideState({ ...base, trees: [treeWith(3)], snoozedUntil: until, now: NOW + 1 }).wanted, false);
  assert.equal(clearFirstTreeGuideSnooze(storage), true);
  assert.equal(readSnoozedUntil(storage), 0);
});

test('#2372 저장소가 막히면 숨김을 주장하지 않는다', () => {
  const blocked = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  };
  assert.equal(readSnoozedUntil(blocked), 0);
  const result = snoozeFirstTreeGuide(blocked, NOW);
  assert.equal(result.stored, false);
  assert.equal(result.until, NOW + FIRST_TREE_GUIDE_MS);
  assert.equal(clearFirstTreeGuideSnooze(blocked), false);
  assert.equal(readSnoozedUntil(null), 0);
  assert.equal(readSnoozedUntil({ getItem: () => '쓰레기' }), 0);
});

// ── 좁은·낮은 화면의 한 줄 안내(#2372 후속) ──────────────────────────────
// 360 이하 폭·520 이하 높이에서는 카드 전체가 숨겨져 처음 온 팬이 아무 안내도 받지 못했다.
// 이제는 한 줄 안내와 '첫 트리 만들기' 단추만 보이고, 단추를 누르면 기존 카드(세 입구)로 펼쳐진다.
const GUIDE_REQUIRE = process.env.LT_2372_GUIDE_REQUIRE === '1';
let chromiumGuide = null;
let skipGuide = false;
try {
  ({ chromium: chromiumGuide } = await import('playwright'));
  if (!existsSync(chromiumGuide.executablePath())) skipGuide = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skipGuide = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (GUIDE_REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skipGuide = '빌드 결과가 없어 실행 시험을 건너뜀';

function guideTree(count) {
  const input = (i) => ({ subject: '한 개', title: '시험 순간 ' + (i + 1), date: '2026-11-' + String(i + 1).padStart(2, '0'), emotion: '설렘', note: '화면 확인용 가짜 기록' });
  const clock = (i) => '2026-11-' + String(i + 1).padStart(2, '0') + 'T00:00:00.000Z';
  let t = createTree(input(0), clock(0));
  for (let i = 1; i < count; i++) t = addMoment(t, input(i), t.moments[0].id, clock(i));
  return t;
}

async function bootGuide(browser, { width, height, theme }) {
  const server = await serve({}, { port: Number(process.env.LT_TEST_PORT) || 0 });
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript((th) => {
    try {
      localStorage.setItem('lt41.theme', th);
      localStorage.setItem('lt41.updatesSeen', '999.0.0');
      localStorage.setItem('lt41.tips.firstTree', '1');
    } catch {}
  }, theme);
  const workspace = { revision: 1, state: { version: 1, trees: [guideTree(1)], prefs: {} }, subject: 'guide-2372-fake', writeSubjectBound: true, savedAt: '2026-12-09T00:00:00.000Z' };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
    if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: 'guide-2372-fake' }) });
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/?account=1#home', { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.ltAuthPhase === 'ready' && document.body.dataset.member === 'in', null, { timeout: 20000 });
  const frameLocator = page.frameLocator('#view');
  await frameLocator.locator('.center .actions').waitFor({ state: 'visible', timeout: 15000 });
  return { server, ctx, page, frameLocator };
}

const guideOverlapVideo = (page) => page.evaluate(() => {
  const f = document.getElementById('view'), sr = f?.contentDocument?.querySelector('#orbit')?.shadowRoot, fr = f.getBoundingClientRect();
  const boxesOf = sel => [...(sr?.querySelectorAll(sel) || [])].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { l: b.left + fr.left, t: b.top + fr.top, r: b.right + fr.left, b: b.bottom + fr.top }; });
  const guide = boxesOf('#lt-first-tree-guide')[0];
  if (!guide) return -1;
  const hit = (a, z) => Math.max(0, Math.min(a.r, z.r) - Math.max(a.l, z.l)) * Math.max(0, Math.min(a.b, z.b) - Math.max(a.t, z.t));
  return [...boxesOf('.card.video,.recent-card,.recent-media')].reduce((n, z) => n + hit(guide, z), 0);
});

test('#2372 좁은·낮은 화면에서는 한 줄 안내와 단추만 보이고 눌러 펴면 기존 카드가 열린다', { skip: GUIDE_REQUIRE ? false : skipGuide, timeout: 300000 }, async () => {
  if (skipGuide) assert.fail(skipGuide);
  const browser = await chromiumGuide.launch({ headless: true });
  try {
    for (const { width, height, compact } of [
      { width: 360, height: 640, compact: true },
      { width: 844, height: 390, compact: true },
      { width: 1440, height: 900, compact: false }
    ]) {
      const tag = `#2372 ${width}×${height}`;
      const h = await bootGuide(browser, { width, height, theme: 'night' });
      try {
        const card = h.frameLocator.locator('#lt-first-tree-guide');
        await card.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal(await guideOverlapVideo(h.page), 0, tag + ': 영상 카드와 겹치지 않는다');
        if (compact) {
          await card.locator('.lt-first-tree-compact').waitFor({ state: 'visible', timeout: 15000 });
          assert.equal(await card.locator('.lt-first-tree-row').first().isVisible().catch(() => false), false, tag + ': 접힌 상태에서는 세 입구가 보이지 않는다');
          const cta = card.locator('.lt-first-tree-cta');
          await cta.scrollIntoViewIfNeeded();
          const box = await cta.boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height, tag + ': 첫 트리 만들기 단추가 화면 안에 있다 ' + JSON.stringify(box));
          await cta.click();
          await card.locator('.lt-first-tree-row[data-act="easy"]').waitFor({ state: 'visible', timeout: 15000 });
          assert.equal(await guideOverlapVideo(h.page), 0, tag + ': 펼친 뒤에도 영상 카드와 겹치지 않는다');
          if (width === 360) {
            await card.locator('.lt-first-tree-row[data-act="easy"]').click();
            await h.page.waitForSelector('#write-panel[open]', { timeout: 15000 });
          }
        } else {
          assert.equal(await card.locator('.lt-first-tree-compact').isVisible().catch(() => false), false, tag + ': 넓은 화면에서는 한 줄 안내가 보이지 않는다');
          assert.equal(await card.locator('.lt-first-tree-row').first().isVisible(), true, tag + ': 넓은 화면에서는 카드가 그대로 보인다');
        }
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});
