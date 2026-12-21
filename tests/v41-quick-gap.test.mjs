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
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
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

// #2945/#2949: 담은 결과는 미리보기 자리의 카드다(실제 트리 이름·썸네일·제목·'트리에서 보기').
// 태그 칩은 카드 바로 아래, 트리 칩과 담기 단추 사이에는 새 줄이 없다. 저장 전후 패널 높이 차이는 거의 0.
// 링크 칸은 비고 '다음 링크를 붙여 넣으세요.' 안내, 영상이 아닌 유튜브 주소는 거절, 머리줄 단추는 저장 중 '저장 중'.
// 390과 1280에서 잰다.
test('#2945/#2949 쉬운 추가: 결과 카드·트리 이름·높이 유지·영상 주소 거절·머리줄 저장 중 (390·1280)', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const a = placeTree('기본 보관함', '2026-12-01', 'https://example.com/base');
  const b = placeTree('RIIZE 무대·직캠', '2026-12-02', 'https://example.com/riize-old');
  b.moments[0].title = 'RIIZE 무대 직캠';
  b.moments[0].keywords = ['가수:RIIZE'];
  const state = { revision: 1, puts: [], stored: null };
  const results = [];
  const URL_NEW = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  try {
    for (const [width, height] of [[390, 844], [1280, 800]]) {
      state.revision = 1;
      state.puts = [];
      state.stored = { version: 1, trees: [JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b))], prefs: { theme: 'night' } };
      const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce', locale: 'ko-KR' });
      await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/youtube/oembed*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: 'RIIZE 무대 직캠', authorName: 'RIIZE', thumbnailUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' }) }));
      let releasePut = null;
      const putGate = new Promise((resolve) => { releasePut = resolve; });
      let holdPut = true;
      await ctx.route('**/api/workspace**', async (r) => {
        const req = r.request();
        const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
        if (['PUT', 'PATCH'].includes(req.method())) {
          if (holdPut) await putGate;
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
          return json(200, { ok: true, revision: state.revision, ...(req.method() === 'PUT' ? { state: state.stored } : {}), subject: 'quick2949', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
        }
        return json(200, { revision: state.revision, state: state.stored, subject: 'quick2949', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
      });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, { timeout: 20000 });
      await page.evaluate((treeId) => { location.hash = '#my/shelf?tree=' + treeId; }, a.id);
      await page.waitForFunction((treeId) => window.LT41?.tree?.id === treeId && !document.body.classList.contains('home-screen'), a.id, { timeout: 15000 });
      if (await page.locator('#write-menu').isVisible()) await page.locator('#write-menu').click();
      else await page.locator('#mobile-add').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.waitForSelector('#quick-place-chips .lt-place-chip');
      await page.locator(`#quick-place-chips [data-place-id="${b.id}"]`).click();
      await page.fill('#quick-url', URL_NEW);
      await page.waitForFunction(() => document.querySelector('#quick-preview .quick-preview-title')?.textContent === 'RIIZE 무대 직캠', null, { timeout: 15000 });
      await page.waitForTimeout(150);
      const measure = () => page.evaluate(() => {
        const box = (sel) => { const el = document.querySelector(sel); if (!el || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) }; };
        const panel = document.getElementById('write-panel');
        const noticeRow = document.querySelector('.quick-notice-row');
        const preview = document.getElementById('quick-preview');
        const tagline = document.querySelector('#quick-tagline .lt-tagline');
        return {
          panel: Math.round(panel.getBoundingClientRect().height),
          preview: box('#quick-preview'),
          tagline: box('#quick-tagline .lt-tagline'),
          noticeRowH: noticeRow && noticeRow.getClientRects().length ? Math.round(noticeRow.getBoundingClientRect().height) : 0,
          submitText: document.getElementById('quick-submit')?.textContent,
          submitDisabled: document.getElementById('quick-submit')?.disabled,
          hint: document.getElementById('quick-hint')?.textContent,
          url: document.getElementById('quick-url')?.value,
          cardTitle: document.querySelector('#quick-preview .quick-preview-title')?.textContent || '',
          cardStatus: document.querySelector('#quick-preview .quick-saved-status')?.textContent || '',
          viewText: document.querySelector('#quick-preview .quick-saved-view')?.textContent || '',
          thumb: !!document.querySelector('#quick-preview .quick-preview-media img'),
          tagGap: preview && tagline ? Math.round(tagline.getBoundingClientRect().top - preview.getBoundingClientRect().bottom) : null,
          state: preview?.dataset.state || ''
        };
      });
      const before = await measure();
      assert.equal(before.state, 'youtube', `${width}: 담기 전 미리보기`);
      assert.equal(before.submitText, 'RIIZE 무대·직캠에 담기', `${width}: 고른 트리 이름`);
      assert.ok(before.preview, `${width}: 미리보기 카드가 보인다`);
      await page.locator('#quick-submit').click();
      await page.waitForFunction(() => document.getElementById('write-menu')?.textContent === '저장 중', null, { timeout: 10000 });
      const during = await measure();
      assert.equal(during.submitText, '담는 중…', `${width}: 저장 중 단추 글자`);
      assert.equal(during.submitDisabled, true, `${width}: 저장 중 단추 막힘`);
      assert.equal(during.noticeRowH, 0, `${width}: 저장 중 새 줄 없음`);
      assert.equal((await page.locator('#write-panel').innerText()).includes('서버 저장을 확인하는 중'), false, `${width}: 확인 중 줄을 없앴다`);
      releasePut();
      holdPut = false;
      await page.waitForFunction(() => document.getElementById('quick-preview')?.dataset.state === 'saved', null, { timeout: 15000 });
      await page.waitForTimeout(150);
      const after = await measure();
      assert.equal(after.state, 'saved', `${width}: 결과 카드가 미리보기 자리에 남는다`);
      assert.equal(after.cardStatus, '✓ RIIZE 무대·직캠에 담았어요', `${width}: 결과 카드가 실제 트리 이름을 말한다`);
      assert.equal(after.cardTitle, 'RIIZE 무대 직캠', `${width}: 카드에 제목`);
      assert.equal(after.viewText, '트리에서 보기', `${width}: 카드에 트리에서 보기`);
      assert.equal(after.thumb, true, `${width}: 카드에 썸네일`);
      assert.equal(after.submitText, '다음 영상 담기', `${width}: 끝나면 다음 영상 담기`);
      assert.equal(after.url, '', `${width}: 링크 칸을 비운다`);
      assert.equal(after.hint, '다음 링크를 붙여 넣으세요.', `${width}: 다음 링크 안내`);
      assert.equal(await page.locator('#quick-find-guide').isVisible().catch(() => false), false, `${width}: 저장 뒤 찾기 안내는 숨김`);
      assert.ok(after.tagline, `${width}: 태그 칩 줄이 보인다`);
      assert.ok(after.tagGap >= 0 && after.tagGap <= 24, `${width}: 태그 칩은 결과 카드 바로 아래(${after.tagGap}px)`);
      assert.equal(after.noticeRowH, 0, `${width}: 결과 카드 아래에 안내 줄을 또 끼우지 않는다`);
      await page.waitForFunction(() => !/저장 중|저장 안 됨/.test(document.getElementById('write-menu')?.textContent || ''), null, { timeout: 10000 });
      const diff = after.panel - before.panel;
      assert.ok(Math.abs(diff) <= (width <= 780 ? 2 : 12), `${width}: 저장 전후 패널 높이 차이 ${diff}px (${before.panel} → ${after.panel})`);
      if (SHOT) { mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: path.join(SHOT, `quick-2949-saved-${width}.png`) }); }
      // 다음 링크를 붙이면 담김 카드가 새 미리보기로 바뀐다.
      await page.fill('#quick-url', 'https://www.youtube.com/watch?v=9bZkp7q19f0');
      await page.waitForFunction(() => document.getElementById('quick-preview')?.dataset.state === 'youtube', null, { timeout: 15000 });
      assert.equal(await page.locator('#quick-preview .quick-saved-status').count(), 0, `${width}: 담김 카드가 새 미리보기로 바뀐다`);
      assert.equal(await page.locator('#quick-hint').textContent(), '주소를 붙여 넣거나 여기로 끌어다 놓아도 돼요.', `${width}: 기본 안내로 돌아온다`);
      assert.equal(await page.locator('#quick-submit').isEnabled(), true, `${width}: 새 링크로 담을 수 있다`);
      // 영상 주소가 아닌 유튜브 주소는 거절한다.
      await page.fill('#quick-url', 'https://www.youtube.com/feed/subscriptions');
      await page.waitForFunction(() => document.getElementById('quick-preview')?.dataset.state === 'notvideo', null, { timeout: 10000 });
      assert.match(await page.locator('#quick-preview').innerText(), /영상 주소가 아니에요/, `${width}: 피드 주소 거절 안내`);
      assert.equal(await page.locator('#quick-submit').isDisabled(), true, `${width}: 피드 주소는 담기 막힘`);
      await page.fill('#quick-url', 'https://www.youtube.com/playlist?list=PL123');
      await page.waitForFunction(() => document.getElementById('quick-preview')?.dataset.state === 'notvideo', null, { timeout: 10000 });
      const playlistText = await page.locator('#quick-preview').innerText();
      assert.match(playlistText, /영상 주소가 아니에요/, `${width}: 재생목록도 영상 주소가 아님`);
      assert.match(playlistText, /재생목록에서 가져오기/, `${width}: 재생목록 가져오기 안내`);
      assert.equal(await page.locator('#quick-submit').isDisabled(), true, `${width}: 재생목록은 담기 막힘`);
      // 실제 저장 위치도 고른 트리 B다.
      const storedB = state.stored.trees.find((tree) => tree.id === b.id)?.moments || [];
      assert.ok(storedB.some((moment) => moment.url === URL_NEW), `${width}: 실제로 B 트리에 저장된다`);
      const storedA = state.stored.trees.find((tree) => tree.id === a.id)?.moments || [];
      assert.equal(storedA.some((moment) => moment.url === URL_NEW), false, `${width}: A 트리에는 담기지 않는다`);
      results.push({ width, before: before.panel, after: after.panel, diff, previewBefore: before.preview.height, previewAfter: after.preview.height, tagGap: after.tagGap });
      assert.deepEqual(errors, [], `${width}: 화면 오류 없음`);
      await ctx.close();
    }
    console.log(JSON.stringify({ heightResults: results }));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #2948: 로그인 상태에서 사람 페이지를 새로고침 직후 바로 열어도(로그인 확인 중) 팔로우 단추는 대기 상태다.
// 확인이 끝나면 누르는 즉시 팔로우되고, '로그인하면 이 기능을 사용할 수 있어요' 안내가 뜨지 않는다.
test('#2948 새로고침 직후 사람 페이지: 로그인 확인 중 팔로우 대기, 확인 뒤 로그인 안내 없이 팔로우', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let releaseWorkspace = null;
  const workspaceGate = new Promise((resolve) => { releaseWorkspace = resolve; });
  const calls = [];
  let followed = false, followerCount = 0, followers = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  try {
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const method = request.method();
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.origin !== origin) return url.hostname === 'i.ytimg.com' ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }) : route.abort();
      if (path.startsWith('/api/')) calls.push(`${method} ${path}`);
      if (path === '/api/workspace') {
        if (method === 'GET') {
          await workspaceGate;
          return json({ revision: 1, state: { version: 1, trees: [placeTree('내 시험 트리', '2026-12-01', 'https://example.com/mine')], prefs: { theme: 'night' } }, subject: 'me-2948', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
        }
        return json({ ok: true, revision: 2, subject: 'me-2948', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
      }
      if (path === '/api/account') return json({ ok: true, subject: 'me-2948' });
      if (path === '/api/account/handle') return json({ ok: true, handle: 'me-2948' });
      if (path === '/api/public/people/gardener-7174') return json({
        person: { handle: 'gardener-7174', treeCount: 1, followerCount, followers, lastMomentDate: '2026-12-01', momentCount: 1 },
        trees: [{ shareId: 'share29480000000000000001', title: '정원사 트리', subject: '정원', momentCount: 1, view: 'book', lastMomentDate: '2026-12-01', cover: { thumbnailUrl: '', type: '', vertical: false } }],
        moments: [{ shareId: 'share29480000000000000001', momentId: 'm1', title: '첫 순간', treeTitle: '정원사 트리', date: '2026-12-01', thumbnail: '', vertical: false }]
      });
      if (path === '/api/community/shares' && url.searchParams.get('owner')) return json({ ok: true, items: [], totalVisible: 0, groups: [], owner: { handle: 'gardener-7174', treeCount: 1 } });
      if (path === '/api/community/shares') return json({ ok: true, items: [], totalVisible: 0, nextCursor: '', groups: [], groupsAll: [] });
      if (path === '/api/community/people') return json({ ok: true, items: [], nextCursor: null, counts: { people: 0 } });
      if (path === '/api/community/me/follows') return json({ ok: true, items: followed ? [{ handle: 'gardener-7174' }] : [] });
      if (path === '/api/community/follows/gardener-7174') {
        if (method === 'PUT') { followed = true; followerCount = 1; followers = ['me-2948']; return json({ ok: true, following: true }); }
        if (method === 'DELETE') { followed = false; followerCount = 0; followers = []; return json({ ok: true, following: false }); }
        return json({ ok: true, following: followed });
      }
      if (path.startsWith('/api/')) return json({ ok: true, items: [] });
      return route.continue();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/v41/?account=1#u/gardener-7174`, { waitUntil: 'domcontentloaded' });
    const dialog = page.locator('#person-page');
    await dialog.locator('#person-title').getByText('@gardener-7174', { exact: true }).waitFor({ timeout: 20000 });
    const follow = dialog.locator('.person-follow');
    await follow.waitFor({ state: 'visible', timeout: 15000 });
    const waiting = await follow.evaluate((el) => ({ disabled: el.disabled, busy: el.getAttribute('aria-busy'), text: el.textContent }));
    assert.equal(waiting.text, '팔로우');
    assert.equal(waiting.disabled, true, '로그인 확인 중 팔로우 단추는 비활성 대기');
    assert.equal(waiting.busy, 'true', '대기 상태를 aria-busy로 알린다');
    assert.equal(await dialog.locator('.lt-login-prompt').count(), 0, '확인 중 로그인 안내 없음');
    await follow.evaluate((el) => el.click());
    await page.waitForTimeout(300);
    assert.equal(calls.includes('PUT /api/community/follows/gardener-7174'), false, '확인 전에는 팔로우 요청을 보내지 않는다');
    assert.equal(await page.locator('.lt-login-prompt').count(), 0, '확인 중에는 로그인 안내가 뜨지 않는다');
    releaseWorkspace();
    await page.waitForFunction(() => {
      const button = document.querySelector('#person-page .person-follow');
      return !!button && !button.disabled && button.getAttribute('aria-busy') !== 'true' && button.textContent.includes('팔로우');
    }, null, { timeout: 15000 });
    assert.equal(await dialog.locator('.lt-login-prompt').count(), 0, '확인 뒤에도 로그인 안내 없음');
    const followPut = page.waitForResponse((r) => r.url().includes('/api/community/follows/gardener-7174') && r.request().method() === 'PUT');
    await follow.click();
    assert.equal((await followPut).status(), 200, '팔로우가 서버에 저장된다');
    await page.waitForFunction(() => document.querySelector('#person-page .person-follow')?.textContent.includes('팔로우 중'), null, { timeout: 10000 });
    assert.equal(calls.includes('PUT /api/community/follows/gardener-7174'), true, '팔로우 요청이 나간다');
    assert.equal(await page.locator('.lt-login-prompt').count(), 0, '로그인하면 이 기능을 사용할 수 있어요 안내가 뜨지 않는다');
    // #3022: 새로고침 없이 팔로워 수와 목록 칩이 바로 바뀐다.
    await page.waitForFunction(() => /팔로워 1명/.test(document.querySelector('#person-page .person-summary')?.textContent || '')
      && document.querySelectorAll('#person-page .person-follower-link').length === 1, null, { timeout: 10000 });
    assert.match(await dialog.locator('.person-summary').innerText(), /팔로워 1명/, '팔로우 직후 머리 줄 팔로워 수');
    assert.deepEqual(await dialog.locator('.person-follower-link').allInnerTexts(), ['@me-2948'], '팔로우 직후 팔로워 목록 칩');
    // 이어서 해제해도 수·목록이 바로 돌아온다.
    await follow.click();
    await page.waitForSelector('#lt-confirm[open]', { timeout: 5000 });
    await page.locator('#lt-confirm-ok').click();
    await page.waitForFunction(() => document.querySelector('#person-page .person-follow')?.textContent.trim() === '팔로우'
      && /팔로워 0명/.test(document.querySelector('#person-page .person-summary')?.textContent || '')
      && document.querySelectorAll('#person-page .person-follower-link').length === 0, null, { timeout: 10000 });
    assert.match(await dialog.locator('.person-summary').innerText(), /팔로워 0명/, '해제 직후 머리 줄 팔로워 수');
    assert.equal(await dialog.locator('.person-follower-link').count(), 0, '해제 직후 팔로워 목록 칩 0개');
    assert.deepEqual(errors, [], '화면 오류 없음');
  } finally {
    await ctx.close();
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #2958: 저장 확인 시간을 시험 환경에서 잰다 — 클릭 → 서버 저장 요청 → 담김 카드.
// 화면이 저장 확인 동안 불필요한 다시 읽기(GET /api/workspace)를 하지 않고, 한 번의 쓰기 요청만 보내는지도 함께 본다.
test('#2958 저장 확인 시간 측정: 클릭→담김 카드까지 한 번의 쓰기와 900ms 대기뿐이다', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const tree = placeTree('시간 측정 트리', '2026-12-01', 'https://example.com/timing-old');
  const state = { revision: 1, stored: { version: 1, trees: [tree], prefs: { theme: 'night' } }, trace: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', locale: 'ko-KR' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', async (r) => {
      const req = r.request();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (['PUT', 'PATCH'].includes(req.method())) {
        state.trace.push({ kind: 'write-start', method: req.method(), t: Date.now() });
        const body = req.postDataJSON() || {};
        if (body.state) state.stored = body.state;
        else {
          const upsert = new Map((body.trees?.upsert || []).map((item) => [item.id, item]));
          const remove = new Set(body.trees?.remove || []);
          const trees = state.stored.trees.filter((item) => !remove.has(item.id)).map((item) => upsert.get(item.id) || item);
          for (const item of upsert.values()) if (!trees.some((row) => row.id === item.id)) trees.push(item);
          state.stored = { ...state.stored, trees, prefs: body.prefs ?? state.stored.prefs };
        }
        state.revision += 1;
        const answer = json(200, { ok: true, revision: state.revision, ...(req.method() === 'PUT' ? { state: state.stored } : {}), subject: 'quick2958', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
        state.trace.push({ kind: 'write-end', t: Date.now() });
        return answer;
      }
      state.trace.push({ kind: 'read', t: Date.now(), method: req.method() });
      return json(200, { revision: state.revision, state: state.stored, subject: 'quick2958', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.trees?.length === 1, null, { timeout: 20000 });
    if (await page.locator('#write-menu').isVisible()) await page.locator('#write-menu').click();
    else await page.locator('#mobile-add').click();
    await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
    await page.fill('#quick-url', 'https://example.com/2958-save-timing');
    await page.waitForFunction(() => !document.getElementById('quick-submit')?.disabled, null, { timeout: 10000 });
    state.trace = [];
    const clickAt = Date.now();
    await page.locator('#quick-submit').click();
    await page.waitForFunction(() => document.getElementById('write-menu')?.textContent === '저장 중', null, { timeout: 3000 });
    const during = await page.evaluate(() => ({
      header: document.getElementById('write-menu')?.textContent || '',
      submit: document.getElementById('quick-submit')?.textContent || '',
      disabled: document.getElementById('quick-submit')?.disabled === true,
    }));
    await page.waitForFunction(() => document.querySelector('#quick-preview')?.dataset.state === 'saved', null, { timeout: 10000 });
    const savedAt = Date.now();
    const writes = state.trace.filter((entry) => entry.kind === 'write-start');
    const writeEnds = state.trace.filter((entry) => entry.kind === 'write-end');
    const reReads = state.trace.filter((entry) => entry.kind === 'read');
    const timing = {
      totalMs: savedAt - clickAt,
      debounceMs: writes[0] ? writes[0].t - clickAt : -1,
      requestRttMs: writes[0] && writeEnds[0] ? writeEnds[0].t - writes[0].t : -1,
      writes: writes.length,
      reReads: reReads.length,
    };
    assert.equal(during.header, '저장 중', '저장 확인 동안 머리줄은 저장 중');
    assert.equal(during.submit, '담는 중…', '저장 확인 동안 담기 단추 글자');
    assert.equal(during.disabled, true, '저장 확인 동안 담기 단추는 막힘');
    assert.equal(timing.writes, 1, '저장 요청은 한 번만');
    assert.equal(timing.reReads, 0, '저장 확인 동안 불필요한 다시 읽기 0회');
    assert.ok(timing.totalMs >= 800 && timing.totalMs < 4000, `시험 환경 저장 확인 ${timing.totalMs}ms`);
    console.log(JSON.stringify({ saveTimingTestEnv: timing }));
    assert.deepEqual(errors, [], '화면 오류 없음');
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #2958 덤: 로그인 확인 중 첫 #u/<아이디> 요청이 404여도 곧바로 '없는 페이지예요'를 그리지 않고,
// 확인(쿠키 갱신 포함)이 끝난 뒤 다시 읽어 사람 페이지를 그린다(#2948과 같은 원인).
test('#2958 사람 페이지 첫 진입: 로그인 확인 중 404는 없는 페이지로 확정하지 않고 확인 뒤 다시 읽는다', { skip: skip || !REQUIRE ? skip || 'LT_QUICK_GAP_REQUIRE=1 일 때 실행' : false, timeout: 120000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  let releaseWorkspace = null;
  const workspaceGate = new Promise((resolve) => { releaseWorkspace = resolve; });
  let personCalls = 0;
  let firstPersonSeen = null;
  const firstPerson = new Promise((resolve) => { firstPersonSeen = resolve; });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  try {
    await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
    await ctx.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      if (url.origin !== origin) return url.hostname === 'i.ytimg.com' ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }) : route.abort();
      if (path === '/api/workspace') {
        if (request.method() === 'GET') {
          await workspaceGate;
          return json({ revision: 1, state: { version: 1, trees: [placeTree('내 시험 트리', '2026-12-01', 'https://example.com/mine')], prefs: { theme: 'night' } }, subject: 'me-2958', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
        }
        return json({ ok: true, revision: 2, subject: 'me-2958', writeSubjectBound: true, savedAt: '2026-12-19T00:00:00.000Z' });
      }
      if (path === '/api/public/people/gardener-7174') {
        personCalls += 1;
        if (personCalls === 1) {
          firstPersonSeen?.();
          return json({ error: { code: 'person_not_found', message: '없는 페이지예요.' } }, 404);
        }
        return json({
          person: { handle: 'gardener-7174', treeCount: 1, lastMomentDate: '2026-12-01', momentCount: 1 },
          trees: [{ shareId: 'share29580000000000000001', title: '정원사 트리', subject: '정원', momentCount: 1, view: 'book', lastMomentDate: '2026-12-01', cover: { thumbnailUrl: '', type: '', vertical: false } }],
          moments: [{ shareId: 'share29580000000000000001', momentId: 'm1', title: '첫 순간', treeTitle: '정원사 트리', date: '2026-12-01', thumbnail: '', vertical: false }],
        });
      }
      if (path === '/api/account') return json({ ok: true, subject: 'me-2958' });
      if (path === '/api/account/handle') return json({ ok: true, handle: 'me-2958' });
      if (path === '/api/community/me/follows') return json({ ok: true, items: [] });
      if (path.startsWith('/api/')) return json({ ok: true, items: [], shares: [], nextCursor: null, totalVisible: 0, groups: [], groupsAll: [] });
      return route.continue();
    });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(`${origin}/v41/?account=1#u/gardener-7174`, { waitUntil: 'domcontentloaded' });
    await firstPerson;
    await page.waitForTimeout(150);
    const before = await page.evaluate(() => ({
      missing: document.querySelectorAll('#person-page .person-missing').length,
      loading: document.querySelector('#person-page .person-status')?.textContent || '',
      open: document.getElementById('person-page')?.open === true,
    }));
    assert.equal(before.open, true, '사람 페이지가 열려 있다');
    assert.equal(before.missing, 0, '로그인 확인 중 404를 곧바로 없는 페이지로 그리지 않는다');
    assert.ok(before.loading, '확인 중에는 불러오는 안내를 보여 준다');
    releaseWorkspace();
    await page.locator('#person-page #person-title').getByText('@gardener-7174', { exact: true }).waitFor({ timeout: 20000 });
    const after = await page.evaluate(() => ({
      missing: document.querySelectorAll('#person-page .person-missing').length,
      tree: document.querySelector('#person-page .person-rep-title')?.textContent || '',
    }));
    assert.equal(after.missing, 0, '확인 뒤에도 없는 페이지가 뜨지 않는다');
    assert.equal(after.tree, '정원사 트리');
    assert.equal(personCalls, 2, '확인 뒤 사람 정보를 한 번 더 읽는다');
    assert.deepEqual(errors, [], '화면 오류 없음');
  } finally {
    await ctx.close();
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
