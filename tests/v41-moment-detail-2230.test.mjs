import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { openShellState } from './helpers/shell-states.mjs';

// #2230·#2248: 순간 자세히 창의 이어진 순간 칸 자리, 첫 화면 머리글·↻ 다른 순간, 고치기 저장 값 반영을 잰다.
const REQUIRED = process.env.LT_MOMENT_DETAIL_2230_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = day => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
const YT = 'dQw4w9WgXcQ';
const LONG = '아주 긴 시험 제목 '.repeat(6).trim();
const FIRST = '시험 첫 순간';
const MID = '시험 가운데 순간';
const LAST = '시험 끝 순간';

// 첫 순간 → 가운데 → 끝 순간의 한 줄 트리. 가운데가 가장 나중에 담긴 순간이라 첫 화면 기본 카드가 된다.
function chainTree({ long = false, video = false } = {}) {
  let tree = createTree({ subject: '시험 트리', title: FIRST, note: '', emotion: '설렘', date: '2026-11-01', url: '' }, at(1));
  const firstId = tree.moments[0].id;
  tree = addMoment(tree, { title: long ? LONG : MID, note: '시험 메모 가운데', emotion: '설렘', date: '2026-11-05', url: video ? 'https://www.youtube.com/watch?v=' + YT : '' }, firstId, at(9));
  const midId = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: LAST, note: '시험 메모 끝', emotion: '설렘', date: '2026-11-03', url: '' }, midId, at(3));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(9), moments: tree.moments.map(m => ({ ...m, links: m.links || [] })) };
}

async function openHome(browser, base, { width = 1440, tree, theme = 'night', prefs } = {}) {
  return openShellState(browser, base, { kind: 'member', screen: 'home', width, height: width === 390 ? 844 : 900, theme, tree, prefs });
}

// 첫 화면 카드를 눌러 자세히 창을 연다. 제목이 창에 보일 때까지 기다린다.
async function openCardViewer(page, title) {
  const frame = page.frameLocator('#view');
  // 카드 위 사진·재생 단추가 .recent-open을 덮으므로, 제목 줄(strong)을 눌러 연다.
  await frame.locator('.recent-card', { hasText: title }).first().locator('.recent-meta strong').click();
  await frame.locator('#mediaTitleHome', { hasText: title }).waitFor({ state: 'visible', timeout: 15000 });
  await frame.locator('#mediaConnectedHome > *').nth(1).waitFor({ state: 'attached', timeout: 15000 });
}

// 이어진 순간 두 칸(앞·다음)의 자리와 크기. 칸 종류(단추·빈 칸)와 상관없이 같은 자리에 있어야 한다.
async function slotBoxes(page) {
  await waitViewerSettled(page);
  const list = page.frameLocator('#view').locator('#mediaConnectedHome');
  const cells = list.locator(':scope > *');
  assert.equal(await cells.count(), 2, '이어진 순간 칸은 항상 두 개여야 합니다.');
  const prev = await cells.nth(0).boundingBox();
  const next = await cells.nth(1).boundingBox();
  const kinds = [await cells.nth(0).getAttribute('class'), await cells.nth(1).getAttribute('class')];
  return { prev, next, kinds };
}

// #2308: 자세히 창은 열린 직후에도 자리를 다시 잡는다 — 창을 담는 셸의 세로 길이가 정리되며(88dvh 기준)
// 창이 커지고 이어진 순간 칸이 통째로 내려앉는다. 이 사이에 앞 칸과 다음 칸을 따로 재면
// 서로 다른 순간의 값을 비교하게 된다. 글꼴 적용을 기다리고, 두 칸의 자리가 0.25초 동안
// 연속으로 같은지를 실제 화면 상태로 확인한 뒤에 재도록 한다.
async function waitViewerSettled(page) {
  const settled = await page.frameLocator('#view').locator('#mediaConnectedHome').evaluate(async list => {
    await document.fonts.ready;
    const shape = () => [...list.children].map(el => {
      const r = el.getBoundingClientRect();
      return `${r.y.toFixed(2)}:${r.height.toFixed(2)}:${r.width.toFixed(2)}`;
    }).join('|');
    let before = shape();
    let stableAt = 0;
    for (let i = 0; i < 150; i++) {
      await new Promise(r => requestAnimationFrame(r));
      await new Promise(r => requestAnimationFrame(r));
      const now = performance.now();
      const shapeNow = shape();
      if (shapeNow !== before) { before = shapeNow; stableAt = 0; continue; }
      if (!stableAt) stableAt = now;
      if (now - stableAt >= 250) return true;
    }
    return false;
  });
  assert.ok(settled, '자세히 창의 이어진 순간 칸이 자리 잡는다');
}

function assertNear(actual, expected, label) {
  for (const key of ['x', 'y', 'width', 'height']) {
    assert.ok(Math.abs(actual[key] - expected[key]) <= 1, `${label} ${key}: ${actual[key]} ≠ ${expected[key]}`);
  }
}

async function withBrowser(run) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    return await run(browser, base);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

test('#2230 이어진 순간 앞·다음 칸: 390·1440 × 제목 길이·영상 유무와 상관없이 같은 자리·같은 크기', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const width of [390, 1440]) {
      const cases = [];
      for (const long of [false, true]) for (const video of [false, true]) {
        const label = `${width} 제목${long ? '길게' : '짧게'}·영상${video ? '有' : '無'}`;
        const { ctx, page } = await openHome(browser, base, { width, tree: chainTree({ long, video }) });
        try {
          await openCardViewer(page, long ? LONG : MID);
          const boxes = await slotBoxes(page);
          // 가운데 순간은 앞·다음이 모두 있으므로 두 칸 다 단추다.
          assert.match(boxes.kinds[0], /media-connected-button/, `${label} 앞 칸은 단추`);
          assert.match(boxes.kinds[1], /media-connected-button/, `${label} 다음 칸은 단추`);
          // 두 칸은 같은 줄, 같은 크기여야 한다.
          assert.ok(Math.abs(boxes.prev.y - boxes.next.y) <= 1, `${label} 두 칸의 위 높이가 같아야 합니다.`);
          assert.ok(Math.abs(boxes.prev.width - boxes.next.width) <= 1, `${label} 두 칸의 너비가 같아야 합니다.`);
          assert.ok(Math.abs(boxes.prev.height - boxes.next.height) <= 1, `${label} 두 칸의 높이가 같아야 합니다.`);
          const viewport = page.viewportSize();
          assert.ok(boxes.next.y + boxes.next.height <= viewport.height, `${label} 칸이 화면 안에 있어야 합니다.`);
          cases.push({ label, ...boxes });
        } finally {
          await ctx.close();
        }
      }
      const ref = cases[0];
      for (const item of cases) {
        assertNear(item.prev, ref.prev, `${item.label} 앞 칸`);
        assertNear(item.next, ref.next, `${item.label} 다음 칸`);
      }
      console.log(`[2230 slots ${width}] prev=${JSON.stringify(ref.prev)} next=${JSON.stringify(ref.next)}`);
    }
  });
});

test('#2230 이어진 순간 빈 칸: 처음·끝 순간에서도 두 칸이 그대로 있고 나머지 칸 자리는 바뀌지 않는다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree: chainTree({ long: true, video: true }) });
    try {
      await openCardViewer(page, LONG);
      const mid = await slotBoxes(page);
      const frame = page.frameLocator('#view');
      // 앞 칸을 누르면 첫 순간이 열리고, 앞 칸은 빈 칸이 된다.
      await frame.locator('#mediaConnectedHome [data-connected-dir="prev"]').click();
      await frame.locator('#mediaTitleHome', { hasText: FIRST }).waitFor({ state: 'visible', timeout: 15000 });
      const first = await slotBoxes(page);
      assert.match(first.kinds[0], /media-connected-empty/, '처음 순간의 앞 칸은 빈 칸');
      assert.match(first.kinds[1], /media-connected-button/, '처음 순간의 다음 칸은 단추');
      assertNear(first.next, mid.next, '처음 순간 다음 칸');
      assertNear(first.prev, mid.prev, '처음 순간 앞 빈 칸');
      // 다음 칸(끝 순간)을 누르면 다음 칸이 빈 칸이 된다.
      await frame.locator('#mediaConnectedHome [data-connected-dir="next"]').click();
      await frame.locator('#mediaTitleHome', { hasText: LONG }).waitFor({ state: 'visible', timeout: 15000 });
      await frame.locator('#mediaConnectedHome [data-connected-dir="next"]').click();
      await frame.locator('#mediaTitleHome', { hasText: LAST }).waitFor({ state: 'visible', timeout: 15000 });
      const last = await slotBoxes(page);
      assert.match(last.kinds[0], /media-connected-button/, '끝 순간의 앞 칸은 단추');
      assert.match(last.kinds[1], /media-connected-empty/, '끝 순간의 다음 칸은 빈 칸');
      assertNear(last.prev, mid.prev, '끝 순간 앞 칸');
      assertNear(last.next, mid.next, '끝 순간 다음 빈 칸');
    } finally {
      await ctx.close();
    }
  });
});

test('#2230 첫 화면 머리글: 오늘의 무작위 ▾ 는 범위 창을 열고, ↻ 다른 순간은 창 없이 카드를 바꾼다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree: chainTree() });
    try {
      const frame = page.frameLocator('#view');
      const head = frame.locator('.recent-head');
      await head.waitFor({ state: 'visible', timeout: 15000 });
      assert.equal((await head.innerText()).trim().startsWith('오늘의 무작위'), true, '머리글은 모드와 상관없이 오늘의 무작위');
      // 범위 창: 무작위·마지막에 담은·그날의·고정한·특정 트리에서가 보인다.
      await head.click();
      const menu = frame.locator('.recent-menu[open]');
      await menu.waitFor({ state: 'visible', timeout: 15000 });
      const labels = (await menu.locator('[role="menuitemradio"]').allInnerTexts()).map(text => text.trim());
      for (const expected of ['무작위', '마지막에 담은 순간', '그날의 순간', '고정한 순간']) {
        assert.ok(labels.includes(expected), `범위 창에 "${expected}"가 있어야 합니다: ${labels.join(' | ')}`);
      }
      assert.ok(labels.some(text => text.includes('트리에서')), '범위 창에 트리에서 항목이 있어야 합니다.');
      // Esc로 닫힌다.
      await page.keyboard.press('Escape');
      await frame.locator('.recent-menu[open]').waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
      assert.equal(await frame.locator('.recent-menu[open]').count(), 0, 'Esc로 범위 창이 닫혀야 합니다.');
      // 바깥을 누르면 닫힌다.
      await head.click();
      await menu.waitFor({ state: 'visible', timeout: 15000 });
      const box = await page.locator('#view').boundingBox();
      await page.mouse.click(box.x + 4, box.y + 4);
      assert.equal(await frame.locator('.recent-menu[open]').count(), 0, '바깥을 누르면 범위 창이 닫혀야 합니다.');
      // 범위 항목을 고르면 카드가 그 모드의 순간으로 바뀐다(마지막에 담은 = 가운데 순간).
      await head.click();
      await frame.locator('.recent-menu [data-mode="last"]').click();
      await frame.locator('.recent-card .recent-meta strong', { hasText: MID }).waitFor({ state: 'visible', timeout: 15000 });
      assert.equal((await head.innerText()).trim().startsWith('오늘의 무작위'), true, '범위를 바꿔도 머리글은 그대로');
      // ↻ 다른 순간: 창 없이 바로 바뀌고, 바로 직전 순간과 같은 순간이 나오지 않는다.
      const titleOf = () => frame.locator('.recent-card .recent-meta strong').innerText().then(text => text.trim());
      let previous = await titleOf();
      for (let i = 0; i < 3; i++) {
        await frame.locator('.recent-change').click();
        await frame.locator('.recent-menu[open]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
        assert.equal(await frame.locator('.recent-menu[open]').count(), 0, '↻ 다른 순간은 범위 창을 열지 않는다.');
        const current = await titleOf();
        assert.notEqual(current, previous, `↻ 다른 순간 ${i + 1}번째는 바로 전 순간과 달라야 합니다.`);
        previous = current;
      }
    } finally {
      await ctx.close();
    }
  });
});

test('#2311 ↻ 다른 순간: 목록이 갱신돼도 고른 순간을 유지한다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const tree = chainTree();
    const prefs = { theme: 'night', boardTheme: 'night', homeMoment: { mode: 'last' } };
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree, prefs });
    try {
      const addedUrl = 'https://example.test/2311-added.jpg';
      let state = { version: 1, trees: [tree], prefs };
      let revision = 1;
      await ctx.route(addedUrl, route => route.abort());
      await ctx.route('**/api/workspace**', route => {
        const request = route.request(), url = new URL(request.url());
        if (url.origin !== base || url.pathname !== '/api/workspace') return route.fallback();
        const member = { subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(11) };
        if (request.method() === 'GET') {
          const body = url.searchParams.get('view') === 'summary' ? { summary: true } : { state };
          return route.fulfill({ status: 200, json: { ...member, revision, ...body } });
        }
        const body = request.postDataJSON();
        if (request.method() !== 'PUT' || body.expectedRevision !== revision) {
          return route.fulfill({ status: 409, json: { error: { code: 'revision_conflict', currentRevision: revision } } });
        }
        state = body.state;
        return route.fulfill({ status: 200, json: { ...member, revision: ++revision } });
      });
      const frame = page.frameLocator('#view');
      await frame.locator('.recent-card').waitFor({ state: 'visible', timeout: 15000 });
      const cardId = () => frame.locator('.recent-card').getAttribute('data-moment-id');
      // '마지막에 담은 순간'을 고른 뒤 ↻로 다른 순간으로 바꾼다.
      await frame.locator('.recent-head').click();
      await frame.locator('.recent-menu [data-mode="last"]').click();
      await frame.locator('.recent-card .recent-meta strong', { hasText: MID }).waitFor({ state: 'visible', timeout: 15000 });
      await frame.locator('.recent-change').click();
      await frame.locator('.recent-menu[open]').waitFor({ state: 'detached', timeout: 3000 }).catch(() => {});
      const pickedId = await cardId();
      assert.ok(pickedId, '카드에 순간 id가 기록되어 있어야 합니다.');
      assert.notEqual(pickedId, tree.moments.find(m => m.title === MID).id, '↻ 다른 순간은 보던 순간을 바꿉니다.');
      // 표시본을 직접 바꾸지 않고 셸의 실제 쉬운 추가로 목록을 갱신한다.
      // ↻가 카드 설정을 계정에 저장한다. 그 설정이 반영되고 단추가 다시 추가를 열 때만 누른다.
      await page.waitForFunction(() => window.LT41?.prefs?.homeMoment?.mode === 'random' &&
        document.getElementById('write-menu')?.textContent.trim() === '＋ 순간 추가', null, { timeout: 15000 });
      await page.locator('#write-menu').click({ timeout: 15000 });
      await page.locator('#write-panel[open]').waitFor({ state: 'visible', timeout: 15000 });
      await page.locator('#quick-url').fill(addedUrl, { timeout: 15000 });
      await Promise.all([
        page.waitForResponse(response => {
          const request = response.request();
          return response.ok() && new URL(response.url()).pathname === '/api/workspace' && request.method() === 'PUT' &&
            request.postDataJSON()?.state?.trees?.some(t => t.id === tree.id && t.moments.some(m => m.url === addedUrl));
        }, { timeout: 15000 }),
        page.locator('#quick-submit').click({ timeout: 15000 }),
      ]);
      // 갱신이 실제로 일어났는지는 숫자(내 순간 3개 → 4개)로 확인한다.
      await frame.locator('button[aria-label="내 순간 4개 목록 열기"]').waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(await cardId(), pickedId, '목록이 갱신돼도 ↻로 고른 순간을 유지해야 합니다.');
    } finally {
      await ctx.close();
    }
  });
});

test('#2248 고치기: 내 순간 저장 값이 자세히 창·책·보드에 반영되고, 저장 실패면 서버 값은 마지막 저장 값으로 남는다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const NEW_TITLE = '고친 제목 2230';
  const NEW_NOTE = '고친 감상 2230';
  const NEW_EMOTION = '벅참';
  await withBrowser(async (browser, base) => {
    const tree = chainTree();
    const midId = tree.moments.find(m => m.title === MID).id;
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree });
    const doc = { version: 1, trees: [tree], prefs: {} };
    let revision = 1;
    let failSave = false;
    try {
      await ctx.route('**/api/workspace**', async route => {
        const req = route.request();
        const body = { revision, state: doc, subject: 'shell-states-member', writeSubjectBound: true, savedAt: at(12) };
        if (req.method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        if (failSave) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { code: 'server_error' }, message: '시험용 서버 오류' }) });
        const sent = JSON.parse(req.postData() || '{}');
        // PUT은 전체 상태, PATCH는 바뀐 트리 목록(upsert·remove)을 보낸다.
        if (sent.state) { doc.trees = sent.state.trees; doc.prefs = sent.state.prefs; }
        if (sent.trees) {
          const upserted = new Map((sent.trees.upsert || []).map(t => [t.id, t]));
          doc.trees = doc.trees.map(t => upserted.get(t.id) || t).concat([...upserted.values()].filter(t => !doc.trees.some(x => x.id === t.id)));
          doc.trees = doc.trees.filter(t => !(sent.trees.remove || []).includes(t.id));
          if (sent.prefs) doc.prefs = sent.prefs;
        }
        revision += 1;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...body, revision, state: doc }) });
      });
      const frame = page.frameLocator('#view');
      await openCardViewer(page, MID);
      await frame.locator('#mediaEditHome').waitFor({ state: 'visible', timeout: 15000 });
      await frame.locator('#mediaEditHome').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open && document.getElementById('write-eyebrow')?.textContent === '나의 순간', null, { timeout: 15000 });

      // 1) 저장 성공: 제목·한마디·감정을 바꾸고 저장한다.
      await page.fill('#moment-form input[name="title"]', NEW_TITLE);
      await page.fill('#moment-form textarea[name="note"]', NEW_NOTE);
      await page.click(`#emotion-chips [data-emotion="${NEW_EMOTION}"]`);
      const saved = page.waitForResponse(r => r.url().includes('/api/workspace') && r.request().method() !== 'GET', { timeout: 15000 });
      await page.click('#moment-form button[type="submit"]');
      await saved;
      await page.waitForFunction(({ id, title, note }) => {
        const m = window.LT41?.trees?.[0]?.moments?.find(x => x.id === id);
        return m && m.title === title && m.note === note;
      }, { id: midId, title: NEW_TITLE, note: NEW_NOTE }, { timeout: 15000 });
      const stored = doc.trees[0].moments.find(x => x.id === midId);
      assert.equal(stored?.title, NEW_TITLE, '서버 상태의 제목이 고친 값이어야 합니다.');
      assert.equal(stored?.note, NEW_NOTE, '서버 상태의 한마디가 고친 값이어야 합니다.');
      assert.equal(stored?.emotion, NEW_EMOTION, '서버 상태의 감정이 고친 값이어야 합니다.');

      // 첫 화면: 카드 제목과 자세히 창의 한마디가 바뀐다.
      await frame.locator('.recent-card .recent-meta strong', { hasText: NEW_TITLE }).waitFor({ state: 'visible', timeout: 15000 });
      await openCardViewer(page, NEW_TITLE);
      await frame.locator('#mediaBodyHome', { hasText: NEW_NOTE }).waitFor({ state: 'visible', timeout: 15000 });

      // 책·보드: 다시 불러오지 않아도 같은 값이 보인다.
      await page.evaluate(() => { location.hash = '#my/book'; });
      await page.waitForFunction(({ title, note }) => {
        const body = document.getElementById('view')?.contentDocument?.body?.textContent || '';
        return body.includes(title) && body.includes(note);
      }, { title: NEW_TITLE, note: NEW_NOTE }, { timeout: 15000 });
      await page.evaluate(() => { location.hash = '#my/board'; });
      await page.waitForFunction(title => (document.getElementById('view')?.contentDocument?.body?.textContent || '').includes(title), NEW_TITLE, { timeout: 15000 });

      // 2) 저장 실패: 서버 상태는 마지막으로 저장된 값을 지키고, 실패 안내는 뜬다.
      // 로컬 모델은 미전송 편집을 그대로 둬 다시 시도할 수 있게 한다.
      failSave = true;
      await page.evaluate(() => { location.hash = '#home'; });
      await openCardViewer(page, NEW_TITLE);
      await frame.locator('#mediaEditHome').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open, null, { timeout: 15000 });
      await page.fill('#moment-form input[name="title"]', '실패할 제목 2230');
      await page.fill('#moment-form textarea[name="note"]', '실패할 감상 2230');
      const failed = page.waitForResponse(r => r.url().includes('/api/workspace') && r.request().method() !== 'GET', { timeout: 15000 });
      await page.click('#moment-form button[type="submit"]');
      await failed;
      await page.waitForFunction(() => {
        const text = document.getElementById('form-error')?.textContent?.trim() || document.getElementById('save-message')?.textContent?.trim() || '';
        return text.length > 0;
      }, null, { timeout: 15000 });
      const model = await page.evaluate(id => {
        const m = window.LT41?.trees?.[0]?.moments?.find(x => x.id === id);
        return { title: m?.title, note: m?.note };
      }, midId);
      assert.equal(model.title, '실패할 제목 2230', '저장에 실패해도 로컬 모델은 미전송 편집을 유지해야 합니다.');
      assert.equal(model.note, '실패할 감상 2230', '저장에 실패해도 로컬 한마디는 미전송 편집을 유지해야 합니다.');
      assert.equal(doc.trees[0].moments.find(x => x.id === midId)?.title, NEW_TITLE, '서버 상태는 실패한 값을 받지 않아야 합니다.');
      assert.equal(doc.trees[0].moments.find(x => x.id === midId)?.note, NEW_NOTE, '서버 한마디는 실패한 값을 받지 않아야 합니다.');
    } finally {
      await ctx.close();
    }
  });
});

test('#2230 자세히 창 보드·지도로 보기: 두 단추가 그 트리·그 순간으로 열고 순간 id가 초점이다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const tree = chainTree();
    const midId = tree.moments.find(m => m.title === MID).id;
    const { ctx, page } = await openHome(browser, base, { width: 1440, tree });
    try {
      const frame = page.frameLocator('#view');
      await openCardViewer(page, MID);
      const boardBtn = frame.locator('#mediaBoardHome');
      const networkBtn = frame.locator('#mediaNetworkHome');
      await boardBtn.waitFor({ state: 'visible', timeout: 15000 });
      await networkBtn.waitFor({ state: 'visible', timeout: 15000 });
      assert.equal((await boardBtn.innerText()).trim(), '보드에서 보기', '보드 단추 글자');
      assert.equal((await networkBtn.innerText()).trim(), '지도에서 보기', '지도 단추 글자');
      // 보드로 보기: 그 트리의 보드가 열리고 그 순간이 선택·상세 열림 상태다.
      await boardBtn.click();
      await page.waitForFunction(id => {
        const doc = document.getElementById('view')?.contentDocument;
        if (!doc) return false;
        const sel = doc.querySelector('.card.selected');
        return sel?.dataset?.id === id && doc.querySelector('#detail')?.classList.contains('open');
      }, midId, { timeout: 30000 });
      assert.equal(await page.evaluate(id => window.LT41?.momentId, midId), midId, '보드에서 고른 순간이 그 순간이어야 합니다.');
      // 다시 첫 화면 자세히 창으로 돌아와 지도로 본다.
      await page.evaluate(() => { location.hash = '#home'; });
      await openCardViewer(page, MID);
      await frame.locator('#mediaNetworkHome').waitFor({ state: 'visible', timeout: 15000 });
      await frame.locator('#mediaNetworkHome').click();
      await page.waitForFunction(id => {
        const doc = document.getElementById('view')?.contentDocument;
        if (!doc) return false;
        return doc.querySelector('#detail')?.classList.contains('open') && (doc.body?.textContent || '').includes('시험 가운데 순간');
      }, midId, { timeout: 30000 });
      assert.equal(await page.evaluate(id => window.LT41?.momentId, midId), midId, '지도에서 고른 순간이 그 순간이어야 합니다.');
    } finally {
      await ctx.close();
    }
  });
});

test('#2314 자세히 창 단추 줄: 390·768·1440에서 모든 단추의 오른쪽 끝이 화면 안이고 단추끼리 겹치지 않는다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const tree = chainTree();
    for (const width of [390, 768, 1440]) {
      for (const theme of ['night', 'garden']) {
        const { ctx, page } = await openHome(browser, base, { width, tree, theme });
        try {
          const frame = page.frameLocator('#view');
          await openCardViewer(page, MID);
          const innerWidth = await page.evaluate(() => window.innerWidth);
          const sels = ['#mediaBookHome', '#mediaBoardHome', '#mediaNetworkHome', '#mediaEditHome'];
          const boxes = [];
          for (const sel of sels) {
            const b = await frame.locator(sel).boundingBox();
            assert.ok(b, `${width} ${theme} ${sel} 상자가 있어야 합니다.`);
            boxes.push({ sel, x: b.x, y: b.y, w: b.width, h: b.height, right: b.x + b.width });
          }
          for (const b of boxes) {
            assert.ok(b.right <= innerWidth, `${width} ${theme} ${b.sel} 오른쪽 끝(${b.right.toFixed(2)})이 화면 폭(${innerWidth}) 안에 있어야 합니다.`);
            assert.ok(b.h >= 44, `${width} ${theme} ${b.sel} 높이가 44px 이상이어야 합니다: ${b.h.toFixed(2)}`);
          }
          if (width === 390) {
            const lower = boxes.filter(b => b.sel !== '#mediaBookHome');
            const first = lower[0];
            for (const b of lower) {
              assert.ok(Math.abs(b.h - first.h) <= 1, `${width} ${theme} 아랫줄 단추 높이가 같아야 합니다: ${b.sel} ${b.h.toFixed(2)} vs ${first.sel} ${first.h.toFixed(2)}`);
              assert.ok(Math.abs(b.y - first.y) <= 1, `${width} ${theme} 아랫줄 단추 y가 같아야 합니다: ${b.sel} ${b.y.toFixed(2)} vs ${first.sel} ${first.y.toFixed(2)}`);
              assert.ok(Math.abs(b.h - 44) <= 1, `${width} ${theme} ${b.sel} 높이가 44px여야 합니다: ${b.h.toFixed(2)}`);
            }
            for (const sel of ['#mediaBoardHome', '#mediaNetworkHome', '#mediaEditHome', '#mediaMoreHome']) {
              const info = await frame.locator(sel).evaluate(el => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return { lines: range.getClientRects().length, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
              });
              assert.equal(info.lines, 1, `${width} ${theme} ${sel} 글자가 한 줄이어야 합니다: ${info.lines}줄`);
              assert.ok(info.scrollWidth <= info.clientWidth + 1, `${width} ${theme} ${sel} 글자가 말줄임 없이 들어가야 합니다: scrollWidth=${info.scrollWidth} clientWidth=${info.clientWidth}`);
            }
          }
          for (let i = 0; i < boxes.length; i++) {
            for (let j = i + 1; j < boxes.length; j++) {
              const a = boxes[i], c = boxes[j];
              const overlap = a.x < c.right && c.x < a.right && a.y < c.y + c.h && c.y < a.y + a.h;
              assert.ok(!overlap, `${width} ${theme} ${a.sel}와 ${c.sel}이 겹치지 않아야 합니다.`);
            }
          }
          console.log(`[2314 actions ${width} ${theme}] innerWidth=${innerWidth} ` + boxes.map(b => `${b.sel} x=${b.x.toFixed(2)} y=${b.y.toFixed(2)} w=${b.w.toFixed(2)} h=${b.h.toFixed(2)} right=${b.right.toFixed(2)}`).join(' | '));
        } finally {
          await ctx.close();
        }
      }
    }
  });
});
