import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_QUICK_GAP_REQUIRE === '1';
const SHOT = process.env.LT_QUICK_GAP_SHOT_DIR || '';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀';

const IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#3a3a4a"/></svg>';

function fixtureTree() {
  let tree = createTree({ subject: '시험', title: '시험 트리', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  for (const title of ['첫 순간', '둘 순간', '셋 순간']) {
    tree = addMoment(tree, { title, note: '', emotion: '설렘', date: '2026-11-18', url: '' }, tree.moments[0].id, '2026-11-18T00:00:01Z');
  }
  return tree;
}

test('쉬운 추가 담을 곳 칸과 아래 고정 줄 사이 간격', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fixtureTree()], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
      await page.evaluate(() => { location.hash = '#shelf'; });
      if (await page.locator('#write-menu').isVisible()) await page.click('#write-menu');
      else await page.click('#mobile-add');
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.fill('#quick-url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await page.waitForTimeout(400);
      const m = await page.evaluate(() => {
        const r = (sel) => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const b = el.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height), hidden: el.hidden };
        };
        return {
          line: r('#quick-place-note'),
          noticeRow: r('.quick-notice-row'),
          tagline: r('#quick-tagline'),
          submit: r('#quick-submit')
        };
      });
      // #2788 후속: 담을 곳 칩 줄·설명 한 줄 아래에 담기 단추가 있는 아래 고정 줄이 온다(겹치지 않고 멀지 않게).
      const gap = m.submit.top - m.line.bottom;
      assert.ok(gap >= 0 && gap <= 48, `${width}에서 담을 곳 설명과 담기 단추 사이 ${gap}px`);
      assert.equal(m.noticeRow.h, 0, '빈 안내 줄은 접힌다');
      results.push({ width, ...m, gap });
      if (SHOT) { mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: path.join(SHOT, `quick-gap-${width}.png`) }); }
      await ctx.close();
    }
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #2924: 쉬운 추가 — 새로고침 뒤에도 방금 담은 트리를 기억한다.
// A 트리 화면에서 B에 담기 → 새로고침 → 열면 B / B에 담은 뒤 C 트리 화면으로 옮기고 새로고침 → 열면 C.
// 첫 화면 복귀는 '옮겨 감'이 아니다 → 마지막 담은 트리를 고른다.
function placeTree(subject, date, url) {
  return createTree({ subject, title: subject, note: '', emotion: '설렘', date, url }, `${date}T00:00:00.000Z`);
}

test('#2924 쉬운 추가: 새로고침 뒤에도 방금 담은 트리를 고른다 — A에서 B에 담기 → 새로고침 → B, C 화면으로 옮기고 새로고침 → C', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const a = placeTree('스트레이 키즈', '2026-12-01', 'https://example.com/skz');
  const b = placeTree('방탄소년단', '2026-12-02', 'https://example.com/bts');
  const c = placeTree('세븐틴', '2026-12-03', 'https://example.com/svt');
  const state = { revision: 1, stored: { version: 1, trees: [a, b, c], prefs: { theme: 'night' } }, puts: [] };
  const shots = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', (r) => {
      const req = r.request();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (['PUT', 'PATCH'].includes(req.method())) {
        const body = req.postDataJSON() || {};
        if (body.expectedRevision !== undefined && body.expectedRevision !== state.revision) {
          return json(409, { error: { code: 'revision_conflict', currentRevision: state.revision } });
        }
        state.puts.push(body);
        if (body.state) state.stored = body.state;
        else {
          const upsert = new Map((body.trees?.upsert || []).map((tree) => [tree.id, tree]));
          const remove = new Set(body.trees?.remove || []);
          const trees = state.stored.trees.filter((tree) => !remove.has(tree.id)).map((tree) => upsert.get(tree.id) || tree);
          for (const tree of upsert.values()) if (!trees.some((item) => item.id === tree.id)) trees.push(tree);
          state.stored = {
            ...state.stored,
            trees: body.treeOrder ? body.treeOrder.map((id) => trees.find((tree) => tree.id === id)).filter(Boolean) : trees,
            prefs: body.prefs ?? state.stored.prefs
          };
        }
        state.revision += 1;
        return json(200, { ok: true, revision: state.revision, ...(req.method() === 'PUT' ? { state: state.stored } : {}), subject: 'quick2924', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
      }
      return json(200, { revision: state.revision, state: state.stored, subject: 'quick2924', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.trees?.length === 3, null, { timeout: 20000 });

    const shot = async (name) => {
      if (!SHOT) return;
      mkdirSync(SHOT, { recursive: true });
      const file = path.join(SHOT, name);
      await page.screenshot({ path: file });
      shots.push(file);
    };
    const goTree = async (id) => {
      await page.evaluate((treeId) => { location.hash = '#my/shelf?tree=' + treeId; }, id);
      await page.waitForFunction((treeId) => window.LT41?.tree?.id === treeId && !document.body.classList.contains('home-screen'), id, { timeout: 15000 });
    };
    const selected = () => page.locator('#quick-place-chips [aria-checked="true"]').getAttribute('data-place-id');
    const note = () => page.locator('#quick-place-note').textContent();
    const openPanel = async () => {
      await page.locator('#write-menu').waitFor({ state: 'visible', timeout: 10000 });
      await page.locator('#write-menu').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.waitForSelector('#quick-place-chips .lt-place-chip');
    };
    const closePanel = async () => {
      await page.locator('[data-close="write-panel"]').click();
      const yes = page.locator('#lt-close-confirm-yes');
      if (await yes.isVisible().catch(() => false)) await yes.click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 10000 });
    };
    const reload = async (treeId) => {
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction((id) => window.LT41?.trees?.length === 3 && (!id || window.LT41?.tree?.id === id), treeId, { timeout: 20000 });
    };

    // 1) 트리 A 화면에서 쉬운 추가를 열고 B를 골라 담는다.
    await goTree(a.id);
    await openPanel();
    assert.equal(await selected(), a.id, '처음에는 지금 보고 있는 트리 A가 골라져 있다');
    await page.locator(`#quick-place-chips [data-place-id="${b.id}"]`).click();
    assert.equal(await selected(), b.id, 'B 칩을 고른다');
    assert.equal(await page.locator('#quick-submit').textContent(), '방탄소년단에 담기', '담기 단추가 고른 트리 이름을 말한다');
    const saved = page.waitForResponse((r) => r.url().includes('/api/workspace') && ['PUT', 'PATCH'].includes(r.request().method()) && r.status() === 200, { timeout: 15000 });
    await page.fill('#quick-url', 'https://example.com/moment-a-to-b');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 10000 });
    await page.locator('#quick-submit').click();
    await saved;
    await page.waitForFunction((treeId) => { try { return localStorage.getItem('lt41.lastAddPlace') === treeId; } catch { return false; } }, b.id, { timeout: 10000 });
    const originSaved = await page.evaluate(() => { try { return localStorage.getItem('lt41.lastAddPlaceOrigin'); } catch { return null; } });
    assert.equal(originSaved, a.id, '담을 때 보던 화면 트리 A도 기기 저장에 남는다');
    assert.ok(state.puts.length >= 1, '서버에 저장 요청이 갔다');

    // 2) 새로고침 → 트리 A 화면에서 열면 B가 골라져 있다.
    await reload(a.id);
    await openPanel();
    assert.equal(await selected(), b.id, '새로고침 뒤 A 화면에서 열어도 방금 담은 B');
    assert.equal(await note(), '방탄소년단의 가장 최근 순간 뒤에 담겨요.', '어느 트리에 담기는지 한 줄로 보인다');
    await shot('quick-2924-01-reload-on-A-panel-B-selected.png');

    // 3) 첫 화면 복귀는 '옮겨 감'이 아니다 → 그대로 B.
    await closePanel();
    await page.evaluate(() => { location.hash = '#home'; });
    await page.waitForFunction(() => document.body.classList.contains('home-screen'), null, { timeout: 15000 });
    await openPanel();
    assert.equal(await selected(), b.id, '첫 화면으로 돌아가 열면 마지막 담은 B');
    await shot('quick-2924-02-home-panel-B-selected.png');
    await closePanel();

    // 4) 트리 C 화면으로 옮기고 새로고침 → 열면 C.
    await goTree(c.id);
    await reload(c.id);
    await openPanel();
    assert.equal(await selected(), c.id, '다른 트리 C 화면으로 옮기고 새로고침해도 C');
    assert.equal(await note(), '세븐틴의 가장 최근 순간 뒤에 담겨요.', '고른 트리 C를 안내한다');
    await shot('quick-2924-03-move-C-reload-panel-C-selected.png');
    await closePanel();

    // 5) A 화면(담을 때 보던 화면)으로 돌아가 열면 다시 B — 다른 트리로 옮긴 것이 아니다.
    await goTree(a.id);
    await reload(a.id);
    await openPanel();
    assert.equal(await selected(), b.id, '담을 때 보던 A 화면으로 돌아가면 다시 방금 담은 B');
    await closePanel();

    assert.deepEqual(errors, [], '화면 오류 없음');
    if (shots.length) console.log(JSON.stringify({ shots }));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
