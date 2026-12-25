import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { fixtureTree, openShellState } from './helpers/shell-states.mjs';

const REQUIRED = process.env.LT_MOMENT_EDIT_2248_REQUIRE === '1';
const EDITED_NOTE = '고친 감상 2248';
const EDITED_EMOTION = '벅참';

// #2248: 책 화면의 '고치기'로 감정·한마디를 고치면 저장 뒤 책에 즉시 보여야 한다.
test('#2248 순간 고치기(감정·한마디) 저장 직후 책과 서버 상태에 즉시 반영된다', { skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 120000 }, async () => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, page, tree } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 1440, height: 900 });
    const doc = { version: 1, trees: [tree], prefs: {} };
    let revision = 1;
    await ctx.route('**/api/workspace**', async route => {
      const req = route.request();
      if (req.method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state: doc, subject: 'shell-states-member', writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' }) });
      }
      const body = JSON.parse(req.postData() || '{}');
      if (body.state) { doc.trees = body.state.trees; doc.prefs = body.state.prefs; }
      revision += 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision, state: doc, subject: 'shell-states-member', writeSubjectBound: true, savedAt: '2026-12-03T00:00:00.000Z' }) });
    });

    // 책 화면의 '고치기' 단추로 편집 창을 연다.
    const momentId = await page.evaluate(() => {
      const btn = document.getElementById('view').contentDocument.querySelector('[data-title-edit]');
      if (!btn) return '';
      const id = btn.dataset.titleEdit;
      btn.click();
      return id;
    });
    assert.ok(momentId, '책 화면에 고칠 수 있는 순간 단추가 있어야 합니다.');
    await page.waitForFunction(() => document.getElementById('write-panel')?.open && document.getElementById('write-eyebrow')?.textContent === '나의 순간', null, { timeout: 15000 });

    // 한마디와 감정을 바꾸고 저장한다.
    await page.fill('#moment-form textarea[name="note"]', EDITED_NOTE);
    // #2629: 감정은 드롭메뉴로 고른다(기본 select는 값 운송용으로 숨긴다).
    await page.locator('#emotion-select-trigger').click();
    await page.getByRole('option', { name: EDITED_EMOTION, exact: true }).click();
    const saveResponse = page.waitForResponse(r => r.url().includes("/api/workspace") && r.request().method() !== "GET", { timeout: 15000 });
    await page.click('#moment-form button[type="submit"]');

    // 모델·서버 상태에 바로 반영되어야 한다.
    await page.waitForFunction(({ id, note, emotion }) => {
      const m = window.LT41?.trees?.[0]?.moments?.find(x => x.id === id);
      return m && m.note === note && m.emotion === emotion;
    }, { id: momentId, note: EDITED_NOTE, emotion: EDITED_EMOTION }, { timeout: 15000 });
    await saveResponse;
    const saved = doc.trees[0].moments.find(x => x.id === momentId);
    assert.equal(saved?.note, EDITED_NOTE, '서버 상태의 한마디가 고친 값이어야 합니다.');
    assert.equal(saved?.emotion, EDITED_EMOTION, '서버 상태의 감정이 고친 값이어야 합니다.');

    // 새로고침 없이 책 화면에 고친 한마디가 보여야 한다.
    await page.waitForFunction(note => document.getElementById('view').contentDocument.body.textContent.includes(note), EDITED_NOTE, { timeout: 15000 });
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#3209 느낌을 고르지 않은 순간은 4.1 네 화면에 "아직 고르지 않음"으로 보이고, 고쳐 저장해도 설렘이 되지 않는다', { skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 120000 }, async () => {
  const server = await serve({}), base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({ headless: true });
  const all = fixtureTree(), unpicked = { ...all, moments: all.moments.map((m) => ({ ...m, emotion: '' })) };
  try {
    for (const screen of ['board', 'map', 'tree', 'book']) {
      const { ctx, page, tree } = await openShellState(browser, base, { kind: 'member', screen, width: 1440, height: 900, tree: unpicked });
      const id = tree.moments[0].id;
      const said = await page.evaluate(async (id) => {
        const w = document.getElementById('view').contentWindow, d = w.document;
        w.LTDEMO.select(id);
        for (let i = 0; i < 50 && !d.body.textContent.includes('아직 고르지 않음'); i += 1) await new Promise((r) => setTimeout(r, 100));
        return d.body.textContent.includes('아직 고르지 않음') || !!d.querySelector('[aria-label*="아직 고르지 않음"],[title*="아직 고르지 않음"]');
      }, id);
      assert.ok(said, screen + ' 화면이 고르지 않았다고 말한다');
      if (process.env.LT_SHOT_DIR) await page.screenshot({ path: process.env.LT_SHOT_DIR + '/unpicked-' + screen + '.png' });
      if (screen === 'book') {
        await page.evaluate((id) => document.getElementById('view').contentDocument.querySelector('[data-title-edit="' + id + '"]').click(), id);
        await page.waitForFunction(() => document.getElementById('write-panel')?.open && document.getElementById('write-eyebrow')?.textContent === '나의 순간');
        assert.equal((await page.locator('#emotion-select-trigger').textContent()).trim().replace(/\s*[▾⌄]$/, ''), '아직 고르지 않음');
        if (process.env.LT_SHOT_DIR) await page.screenshot({ path: process.env.LT_SHOT_DIR + '/unpicked-edit.png' });
        await page.fill('#moment-form textarea[name="note"]', EDITED_NOTE);
        const sent = page.waitForRequest((r) => r.url().includes('/api/workspace') && r.method() !== 'GET');
        await page.click('#moment-form button[type="submit"]');
        const body = JSON.parse((await sent).postData()), saved = (body.state?.trees || body.trees.upsert)[0].moments.find((m) => m.id === id);
        assert.deepEqual([saved.note, saved.emotion], [EDITED_NOTE, ''], '한마디만 고친 저장은 느낌을 채우지 않는다');
      }
      await ctx.close();
    }
  } finally { await browser.close(); await new Promise((resolve) => server.close(resolve)); }
});
