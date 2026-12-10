// #2237 트리 단계 1 — 첫 열 때 나무 전체 자동 맞춤, ⤢ 맞춤 복귀(±1px), ⛶ 전체 화면(Esc·같은 단추 복귀).
// 첫 열 때 나무 경계 상자가 무대 안에 있고 폭이나 높이의 85% 이상을 쓴다(순간 3·20·52개).
// LT_2237_REQUIRE=1일 때 실행한다(가짜 응답만). 사진은 LT_2237_QA_DIR을 정했을 때만 남긴다(1440·390 × 밤·정원).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';

const REQUIRE = process.env.LT_2237_REQUIRE === '1';
const QA_DIR = process.env.LT_2237_QA_DIR || '';

// shape: 'chain'(한 줄) 또는 'branchy'(앞선 순간 여섯 가운데 하나에 달리는 갈림 — #1903 심기와 같은 심기).
const treeWorkspace = (count = 6, shape = 'chain', title = '사슬 6') => {
  let seed = 1903 + count;
  const parentOf = i => {
    if (shape !== 'branchy' || i < 2) return 'm' + i;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 'm' + (i - Math.floor(seed / 2 ** 32 * Math.min(i, 6)));
  };
  const moments = Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    return {
      id: 'm' + (i + 1), parentId: i ? parentOf(i) : null, relation: i ? '이어짐' : '',
      title: '순간 ' + (i + 1), date, emotion: '설렘', note: '기록 ' + (i + 1),
      type: 'memo', url: '', keywords: [], createdOrder: i + 1, links: i < 5 && i + 2 <= count ? ['m' + (i + 2)] : [],
      createdAt: date + 'T00:00:00.000Z'
    };
  });
  return { revision: 1, subject: 'trial-subject', writeSubjectBound: true, state: { version: 1, prefs: {}, trees: [{
    id: 't6', subject: '시험 사용자', title, coverMomentId: '', inbox: false,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-06T00:00:00.000Z', moments
  }] } };
};

// 무대 안에서 잰 나무 경계 상자. inside: 상자가 무대 안에 있다. fillW·fillH: 무대 폭·높이 중 나무가 쓰는 몫.
function fitProbe() {
  const S = window.__LT_TREE_VIEW__.state, stage = document.getElementById('stage');
  const W = stage.clientWidth, H = stage.clientHeight;
  const b = S.layout.bounds;
  const left = b.minX * S.scale + S.tx, top = b.minY * S.scale + S.ty;
  const right = (b.minX + b.width) * S.scale + S.tx, bottom = (b.minY + b.height) * S.scale + S.ty;
  return {
    mode: S.mode, view: { tx: S.tx, ty: S.ty, scale: S.scale }, W, H,
    box: { left: Math.round(left * 10) / 10, top: Math.round(top * 10) / 10, right: Math.round(right * 10) / 10, bottom: Math.round(bottom * 10) / 10 },
    inside: left >= -0.5 && top >= -0.5 && right <= W + 0.5 && bottom <= H + 0.5,
    fillW: Math.round((right - left) / W * 1000) / 1000, fillH: Math.round((bottom - top) / H * 1000) / 1000
  };
}

async function openTree(browser, base, { width, height, theme, count, shape, title }) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(t => { localStorage.setItem('lt41.tips.firstTree', '1'); localStorage.setItem('lt41.theme', t); }, theme);
  const page = await context.newPage();
  const workspace = treeWorkspace(count, shape, title);
  await page.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }));
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => window.LT41?.tree?.id === 't6', null, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track61-tree.html"]').click());
  await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.querySelectorAll('#cards [data-kind="moment"]').length >= 1, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  const handle = await page.$('#view');
  return { context, page, frame: await handle.contentFrame() };
}

test('#2237 첫 열 때 나무 전체 맞춤: 3·20·52개 × 1440·390 × 밤·정원 — 경계 상자가 무대 안, 85% 이상, 뿌리로→맞춤 ±1px', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 900000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  if (QA_DIR) mkdirSync(QA_DIR, { recursive: true });
  for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
    for (const [count, shape] of [[3, 'chain'], [20, 'chain'], [52, 'branchy']]) {
      await t.test(`${count}개 ${width} ${theme}`, async () => {
        const { page, frame, context } = await openTree(browser, base, { width, height, theme, count, shape });
        try {
          const first = await frame.evaluate(fitProbe);
          const label = `${count}개 ${width} ${theme}: ` + JSON.stringify(first);
          assert.equal(first.mode, 'fit', label + ' — 첫 그림은 맞춤이다');
          assert.equal(first.inside, true, label + ' — 나무 경계 상자가 무대 안에 있다');
          assert.ok(first.fillW >= 0.85 || first.fillH >= 0.85, label + ` — 폭 ${first.fillW}·높이 ${first.fillH} 중 하나는 85% 이상이다`);
          // 뿌리로 → ⤢ 맞춤: 처음 맞춤 자리(이동·확대값)로 ±1px 안에서 돌아온다.
          await frame.locator('#goRoot').click();
          await page.waitForTimeout(450);
          assert.equal(await frame.evaluate(() => window.__LT_TREE_VIEW__.state.mode), 'root', label + ' — 뿌리로는 뿌리 보기다');
          await frame.locator('#goFit').click();
          await page.waitForTimeout(450);
          const back = await frame.evaluate(fitProbe);
          assert.equal(back.mode, 'fit', label);
          for (const key of ['tx', 'ty', 'scale']) assert.ok(Math.abs(back.view[key] - first.view[key]) <= 1, label + ` — ${key} 복귀 ${first.view[key]} → ${back.view[key]}`);
          if (QA_DIR && count === 52) {
            const name = `${QA_DIR}/tree-firstfit-52-${width}-${theme}.png`;
            await page.screenshot({ path: name, fullPage: false }).catch(() => {});
          }
        } finally { await context.close(); }
      });
    }
  }
});

test('#2237 전체 화면: ⛶로 머리줄까지 숨기고 Esc·같은 단추로 돌아온다, 창 크기를 바꿔도 맞춤이 유지된다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 600000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  if (QA_DIR) mkdirSync(QA_DIR, { recursive: true });
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, frame, context } = await openTree(browser, base, { width, height, theme: 'night', count: 20, shape: 'chain' });
    try {
      const btn = frame.locator('#fullscreenBtn');
      assert.equal(await btn.getAttribute('aria-pressed'), 'false', `${width}: 처음에는 창 상태다`);
      // ⛶ 누름 → 문서 전체가 전체 화면이 된다(머리줄은 프레임 밖이라 함께 숨겨진다).
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement != null, null, { timeout: 5000 });
      assert.equal(await frame.evaluate(() => document.fullscreenElement === document.documentElement), true, `${width}: 전체 화면에 들어간다`);
      assert.equal(await btn.getAttribute('aria-pressed'), 'true', `${width}: 단추 상태가 눌림으로 바뀐다`);
      assert.equal(await btn.getAttribute('aria-label'), '창으로 — 머리줄을 다시 보입니다', `${width}: 이름이 창으로 바뀐다`);
      if (QA_DIR) await page.screenshot({ path: `${QA_DIR}/tree-fullscreen-${width}-night.png`, fullPage: false }).catch(() => {});
      // Esc로 돌아온다.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement == null, null, { timeout: 5000 });
      assert.equal(await frame.evaluate(() => document.fullscreenElement), null, `${width}: Esc로 나온다`);
      // 같은 단추로 다시 들어가고, 같은 단추로 나온다.
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement != null, null, { timeout: 5000 });
      await btn.click();
      await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.fullscreenElement == null, null, { timeout: 5000 });
      assert.equal(await btn.getAttribute('aria-pressed'), 'false', `${width}: 단추 상태가 돌아온다`);
      // 창 크기를 바꾸면 맞춤이 다시 잡힌다 — 경계 상자가 무대 안이다.
      await page.setViewportSize({ width: width === 390 ? 1440 : 390, height: width === 390 ? 900 : 844 });
      await page.waitForTimeout(500);
      const resized = await frame.evaluate(fitProbe);
      assert.equal(resized.mode, 'fit', `${width}: 창을 바꾸면 맞춤이다`);
      assert.equal(resized.inside, true, `${width}: 창을 바꿔도 나무가 무대 안에 있다 ` + JSON.stringify(resized));
    } finally { await context.close(); }
  }
});

// 390 트리 화면: 긴 트리 이름 칩이 화면 밖에 나가지 않고, 말줄임으로 줄이며 전체 이름은 title에 남는다.
test('#2237 후속 390 트리 이름 칩은 긴 이름에도 화면 안에 있고 전체 이름이 남는다', { skip: REQUIRE ? false : 'LT_2237_REQUIRE=1 일 때 실행', timeout: 300000 }, async (t) => {
  if (!existsSync(chromium.executablePath())) assert.fail('Playwright Chromium 없음');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.close(); });
  for (const title of ['ABCDEFGHIJKLMNOPQRSTUVWXYZ1234', '가나다라마바사아자차카타파하거']) {
    const { frame, context } = await openTree(browser, base, { width: 390, height: 844, theme: 'night', count: 3, shape: 'chain', title });
    try {
      const probe = await frame.evaluate(() => {
        const chip = document.querySelector('.lt-toolbar-tree-choice');
        const name = document.querySelector('.lt-toolbar-tree-name');
        const tools = document.querySelector('.lt-toolbar-tools');
        const box = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, width: r.width }; };
        return {
          chip: box(chip), name: box(name), tools: box(tools),
          title: name.title, text: name.textContent,
          overflow: getComputedStyle(name).textOverflow,
          scrollW: name.scrollWidth, clientW: name.clientWidth
        };
      });
      const label = `${title.length}자 이름: ` + JSON.stringify(probe);
      assert.ok(probe.chip.right <= 390, label + ' — 칩 오른쪽 끝이 뷰포트(390) 안에 있다');
      assert.ok(probe.tools.right <= 390, label + ' — 도구 줄 오른쪽 끝도 뷰포트 안에 있다');
      assert.ok(probe.chip.width >= 120, label + ' — 칩이 최소 폭(112)에 묶여 이름이 과하게 잘리지 않는다');
      assert.equal(probe.overflow, 'ellipsis', label + ' — 넘치는 이름은 말줄임이다');
      assert.ok(probe.scrollW > probe.clientW, label + ' — 긴 이름은 실제로 말줄임으로 줄어든다');
      assert.equal(probe.title, title, label + ' — 전체 이름이 title에 남는다');
    } finally { await context.close(); }
  }
});
