import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_WRITE_PANEL_REQUIRE === '1';
const SHOT = process.env.LT_WRITE_PANEL_SHOT_DIR || '';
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

async function openWrite(browser, origin, width, height) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fixtureTree()], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${origin}/v41/?account=1#shelf`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  if (await page.locator('#write-menu').isVisible()) await page.click('#write-menu');
  else await page.click('#mobile-add');
  await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
  await page.evaluate(() => {
    for (const d of document.querySelectorAll('dialog[open]')) {
      if (d.id !== 'write-panel') d.close();
    }
  });
  return { ctx, page, errors };
}

test('#868 순간 추가 창 미리보기·연결 이유 숫자 확인', { skip: skip || !REQUIRE ? skip || 'LT_WRITE_PANEL_REQUIRE=1 일 때 실행' : false }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const results = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { ctx, page, errors } = await openWrite(browser, origin, width, height);
      const relation = await page.evaluate(() => ({
        placeholder: document.querySelector('#relation-label input')?.getAttribute('placeholder') || '',
        hint: (document.getElementById('relation-hint')?.textContent || '').trim()
      }));
      const before = await page.evaluate(() => Math.round(document.getElementById('quick-preview').getBoundingClientRect().height));
      await page.fill('#quick-url', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await page.waitForFunction(() => document.querySelector('#quick-preview[data-media="yes"] img'), null, { timeout: 10000 });
      await page.waitForTimeout(300);
      const after = await page.evaluate(() => {
        const box = document.getElementById('quick-preview').getBoundingClientRect();
        const img = document.querySelector('#quick-preview img').getBoundingClientRect();
        const dialogs = [...document.querySelectorAll('dialog[open]')].map((d) => d.id);
        return {
          boxW: Math.round(box.width),
          boxH: Math.round(box.height),
          imgW: Math.round(img.width),
          dialogs
        };
      });
      // #1858: 넓은 화면(781px 이상)의 빈 미리보기는 88px로 낮췄고, 휴대폰(780px 이하)은 120px 그대로다.
      const emptyHeight = width > 780 ? 88 : 120;
      assert.equal(before, emptyHeight, `주소 전 빈 미리보기 높이 ${width}에서 ${emptyHeight}px`);
      // #2788 후속: 주소를 넣으면 큰 썸네일 대신 작은 한 줄(썸네일 약 160×90 + 제목·채널)로 보인다.
      assert.ok(after.boxH <= 150, `주소 후 미리보기는 작은 한 줄: ${after.boxH}`);
      assert.ok(after.imgW > 0 && after.imgW <= 170, `미리보기 썸네일은 160px 안팎: ${after.imgW}`);
      assert.ok(relation.placeholder.length > 0, '연결 이유 placeholder 있음');
      assert.ok(relation.hint.length > 0, '연결 이유 도움말 있음');
      assert.deepEqual(after.dialogs, ['write-panel'], '열린 dialog는 순간 추가 하나');
      assert.deepEqual(errors, [], '페이지 오류 없음');
      results.push({ width, before, after, relation });
      if (SHOT) { mkdirSync(SHOT, { recursive: true }); await page.screenshot({ path: path.join(SHOT, `write-panel-${width}.png`) }); }
      await ctx.close();
    }
    console.log(JSON.stringify(results));
  } finally {
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1939 27: 휴대폰 순간 고치기 창 아래 줄. 단추 다섯(삭제·되돌리기·취소·저장하기)이 한 줄에 안 들어가 두 줄로 꺾이면
// '저장하기'만 둘째 줄 왼쪽에 작게 남았다. 한 줄에 들어가면 그대로고, 혼자 둘째 줄로 내려가면 그 줄 폭을 채운다.
async function openEdit(browser, origin, width, height, theme) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fixtureTree()], prefs: { theme } }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${origin}/v41/?account=1#my/book`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.source === 'server' && !!window.LT41?.trees?.length, null, { timeout: 20000 });
  await page.frameLocator('#view').locator('.moment-edit').first().click({ timeout: 20000 });
  await page.waitForFunction(() => document.getElementById('write-panel')?.open === true && !document.getElementById('editor-restore')?.hidden, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  return { ctx, page, errors };
}

test('#1939 27 휴대폰 순간 고치기 창: 단추가 두 줄로 꺾여도 저장하기가 혼자 작게 남지 않는다(390·360 × 밤·정원)', { skip: skip || !REQUIRE ? skip || 'LT_WRITE_PANEL_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [360, 800]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}·${theme}`;
      const { ctx, page, errors } = await openEdit(browser, origin, width, height, theme);
      const m = await page.evaluate(() => {
        const bar = document.querySelector('#moment-form>.editor-bottom'), cs = getComputedStyle(bar), br = bar.getBoundingClientRect();
        const buttons = [...bar.querySelectorAll('button')].filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return { t: (b.innerText || b.getAttribute('aria-label') || '').trim(), primary: b.classList.contains('primary'), x: r.left, y: r.top, w: r.width, h: r.height, r: r.right }; });
        return { buttons, bar: { x: br.left, w: br.width, r: br.right, padL: parseFloat(cs.paddingLeft), padR: parseFloat(cs.paddingRight) } };
      });
      const primary = m.buttons.find((b) => b.primary);
      assert.ok(primary, tag + ' 저장하기 단추가 있다');
      assert.ok(m.buttons.length >= 4, tag + ' 되돌리기까지 보이는 고치기 창이다 ' + JSON.stringify(m.buttons.map((b) => b.t)));
      const sameRow = m.buttons.filter((b) => Math.abs(b.y - primary.y) < 4);
      const inner = m.bar.w - m.bar.padL - m.bar.padR;
      if (sameRow.length === 1) assert.ok(primary.w >= inner - 2, `${tag} 저장하기가 혼자 둘째 줄이면 그 줄 폭을 채운다 (${primary.w}px / ${inner}px)`);
      for (const b of m.buttons) {
        assert.ok(b.h >= 44, `${tag} ${b.t} 높이 ${b.h}px`);
        assert.ok(b.x >= m.bar.x - 1 && b.r <= m.bar.r + 1, `${tag} ${b.t} 단추가 창 아래 줄 밖으로 나가지 않는다`);
      }
      assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 순간 추가 창(#write-panel) 배경은 dialog 기본값인 --lt-glass-strong(밤 알파 .9·정원 .98)으로는 반투명이라
// 뒤 화면(책의 재생 단추·제목 글자)이 창 안에 비쳤다. 겹침 순서(dialog 최상위층)·흐림(backdrop-filter 없음)이 아니라
// 배경 알파가 원인이므로, 계산된 배경색의 알파가 1인지 숫자로 잰다.
test('순간 추가 창 배경은 뒤 화면을 비치지 않는다(밤 1440·390, 정원 1440)', { skip: skip || !REQUIRE ? skip || 'LT_WRITE_PANEL_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'night'], [1440, 900, 'garden']]) {
      const tag = `${width}·${theme}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
      await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
      await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [fixtureTree()], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-18T09:00:00.000Z' }) }));
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e.message || e)));
      await page.goto(`${origin}/v41/?account=1#my/book`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.LT41?.source === 'server' && !!window.LT41?.trees?.length, null, { timeout: 20000 });
      if (await page.locator('#write-menu').isVisible()) await page.click('#write-menu');
      else await page.click('#mobile-add');
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.evaluate(() => {
        for (const d of document.querySelectorAll('dialog[open]')) {
          if (d.id !== 'write-panel') d.close();
        }
      });
      const m = await page.evaluate(() => {
        const cs = getComputedStyle(document.getElementById('write-panel'));
        const mm = /rgba\(([^)]+)\)/.exec(cs.backgroundColor);
        const alpha = mm ? parseFloat(mm[1].split(',').pop()) : 1;
        return { bg: cs.backgroundColor, alpha };
      });
      assert.equal(m.alpha, 1, `${tag} 창 배경 알파 1 (실측 배경색 ${m.bg})`);
      assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

// 닫기 확인 창(dialog.lt-close-confirm)도 유리 토큰 알파를 배경으로 써서 같은 비침이 생긴다 — 배경 알파를 잰다.
test('닫기 확인 창 배경은 뒤 화면을 비치지 않는다(밤·정원 1440)', { skip: skip || !REQUIRE ? skip || 'LT_WRITE_PANEL_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      const { ctx, page, errors } = await openEdit(browser, origin, 1440, 900, theme);
      await page.fill('#moment-form textarea[name="note"]', '고치는 중인 메모');
      await page.click('#editor-cancel');
      await page.waitForSelector('dialog.lt-close-confirm[open]', { timeout: 10000 });
      const m = await page.evaluate(() => {
        const cs = getComputedStyle(document.querySelector('dialog.lt-close-confirm'));
        const mm = /rgba\(([^)]+)\)/.exec(cs.backgroundColor);
        return { bg: cs.backgroundColor, alpha: mm ? parseFloat(mm[1].split(',').pop()) : 1 };
      });
      assert.equal(m.alpha, 1, `${theme} 닫기 확인 창 배경 알파 1 (실측 배경색 ${m.bg})`);
      assert.deepEqual(errors, [], theme + ' 화면 오류 없음');
      await ctx.close();
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
