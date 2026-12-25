// #2626 순간 추가 정리(2~13): 모아둔 순간 기본·★ 늘 열릴 트리·우리 모양 목록, 칸 안쪽 테두리,
// 'OO에 담겨요' 강조, 스크롤 막대, 담기 단추 이름, 쉬운 추가→자세한 추가 넘김, 단추 아래 여백,
// (#2788: 자세한 추가 새 설계 — 이어짐 칸·트리 칩·장면 설명·저장 세 경우), (선택) 표기, 감정 드롭메뉴+사용자 감정 저장, 미리보기 카드 한 줄.
// LT_2626_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment, EMOTIONS } from '../public/v41/domain.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import { clickToolbarTreeChoice } from './helpers/tree-picker-pr3.mjs';

const REQUIRE = process.env.LT_2626_REQUIRE === '1';
const SKIP = REQUIRE ? false : 'LT_2626_REQUIRE=1 일 때 실행';
const IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#3a3a4a"/></svg>';
const LONG_TITLE = '아주 긴 노래 제목이 길게 이어지는 무대 영상의 첫 소절이 시작되던 순간';
const URL_OK = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

function inboxTree() {
  const tree = createTree({ subject: '모아둔 순간', title: '모아둔 순간', note: '', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/inbox000001' }, '2026-12-01T00:00:00Z');
  return { ...tree, inbox: true };
}
function renamedInboxTree() {
  const tree = createTree({ subject: 'BTS', title: 'BTS', note: '', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/inbox000001' }, '2026-12-01T00:00:00Z');
  return { ...tree, inbox: true };
}
function secondTree() {
  let tree = createTree({ subject: '두 번째 트리', title: '첫 순간', note: '', emotion: '설렘', date: '2026-12-02', url: URL_OK }, '2026-12-02T00:00:00Z');
  tree = addMoment(tree, { title: '둘 순간', note: '', emotion: '위로', date: '2026-12-03', url: 'https://youtu.be/second00002' }, tree.moments[0].id, '2026-12-03T00:00:00Z');
  // 마지막 순간이 긴 제목 — 책 마지막 쪽의 '다음 순간 추가'가 이 순간을 부모로 넘긴다.
  tree = addMoment(tree, { title: LONG_TITLE, note: '', emotion: '설렘', date: '2026-12-04', url: 'https://youtu.be/second00003' }, tree.moments.at(-1).id, '2026-12-04T00:00:00Z');
  return tree;
}

async function openApp(browser, base, { width = 1440, height = 900, theme = 'night', lang = 'ko', prefs = {}, newMember = false, deltaWrites = false } = {}) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, colorScheme: theme === 'garden' ? 'light' : 'dark', reducedMotion: 'reduce' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  if (newMember) await ctx.route('**/*', (r) => new URL(r.request().url()).origin === base ? r.fallback() : r.abort());
  const trees = newMember ? [] : [inboxTree(), secondTree()];
  const state = { revision: newMember ? 0 : 1, stored: { version: 1, trees, prefs: newMember ? { ...prefs, theme } : prefs }, puts: [] };
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
  await ctx.route('**/api/youtube/oembed**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '미리보기에서 길게 보이는 아주 긴 영상 제목이 두 줄을 넘어서 잘려야 하는 테스트 제목입니다 무대 영상', authorName: '시험 채널' }) }));
  await ctx.route('**/api/workspace**', (r) => {
    const req = r.request();
    if (['PUT', 'PATCH'].includes(req.method())) {
      const body = req.postDataJSON();
      if (body.expectedRevision !== state.revision) return r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: { code: 'revision_conflict', currentRevision: state.revision } }) });
      state.puts.push(body);
      if (body.state) state.stored = body.state;
      else {
        const upsert = new Map((body.trees?.upsert || []).map(tree => [tree.id, tree]));
        const remove = new Set(body.trees?.remove || []);
        const trees = state.stored.trees.filter(tree => !remove.has(tree.id)).map(tree => upsert.get(tree.id) || tree);
        for (const tree of upsert.values()) if (!trees.some(item => item.id === tree.id)) trees.push(tree);
        state.stored = { ...state.stored, trees: body.treeOrder ? body.treeOrder.map(id => trees.find(tree => tree.id === id)) : trees, prefs: body.prefs ?? state.stored.prefs };
      }
      state.revision += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: state.revision, ...(req.method() === 'PUT' ? { state: state.stored } : {}), subject: 'tidy2626', writeSubjectBound: true, savedAt: '2026-12-12T00:00:00.000Z' }) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: state.revision, state: state.stored, subject: 'tidy2626', writeSubjectBound: true, ...(deltaWrites ? { deltaWrites: true } : {}), savedAt: '2026-12-12T00:00:00.000Z' }) });
  });
  if (newMember) await ctx.route('**/api/account**', (r) => r.fulfill({ json: { tier: 'free', deleted: false } }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const query = ['account=1', lang === 'en' ? 'lang=en' : ''].filter(Boolean).join('&');
  await page.goto(`${base}/v41/?${query}${newMember ? '#home' : ''}`, { waitUntil: 'load' });
  if (newMember) await page.waitForFunction(() => document.documentElement.dataset.ltMemberSynced === '1' && document.body.dataset.member === 'in', null, { timeout: 20000 });
  else await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, { timeout: 20000 });
  return { ctx, page, state, errors };
}

async function openWritePanel(page) {
  // 새로고침 직후에는 단추가 늦게 붙을 수 있어, 한 번 눌러 열리지 않으면 잠시 뒤 한 번 더 누른다.
  const press = () => page.evaluate(() => {
    if (document.getElementById('write-panel')?.open === true) return;
    const shown = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const el = ['write-menu', 'mobile-add'].map((id) => document.getElementById(id)).find(shown);
    (el || document.getElementById('write-menu'))?.click();
  });
  const opened = (timeout) => page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout }).then(() => true, () => false);
  await press();
  if (await opened(5000)) return;
  await press();
  if (!(await opened(10000))) throw new Error('쓰기 창이 열리지 않는다');
}

// 저장은 서버로 조금 늦게 간다 — 가짜 서버 상태에 원하는 값이 생길 때까지 기다린다.
async function waitStored(pick, timeout = 15000) {
  const end = Date.now() + timeout;
  for (;;) {
    const got = pick();
    if (got || Date.now() > end) return got;
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

async function closeWritePanel(page) {
  await page.click('[data-close="write-panel"]');
  const yes = page.locator('#lt-close-confirm-yes');
  if (await yes.isVisible().catch(() => false)) await yes.click();
  await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 10000 }).catch(() => {});
}

async function withApp(t, options, run) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  const app = await openApp(browser, base, options);
  try { await run(app); }
  finally { await app.ctx.close().catch(() => {}); }
}

const chipBottom = (page, host) => page.evaluate((sel) => {
  const chips = [...document.querySelectorAll(`${sel} .lt-place-chip`)];
  return { count: chips.length, bottom: Math.max(...chips.map((chip) => chip.getBoundingClientRect().bottom)), h: innerHeight };
}, host);

for (const [width, height] of [[1280, 800], [390, 844]]) {
  test(`#2788 쉬운 추가 ${width}: 담을 곳 칩이 첫 화면에 보이고, 고른 곳에 맞춰 설명·단추 글자가 바뀐다`, { skip: SKIP, timeout: 180000 }, async (t) => {
    await withApp(t, { width, height }, async ({ page, state, errors }) => {
      await openWritePanel(page);
      await page.waitForSelector('#quick-place-chips .lt-place-chip');
      const inbox = state.stored.trees.find((tree) => tree.inbox);
      const second = state.stored.trees.find((tree) => !tree.inbox);
      const first = await chipBottom(page, '#quick-place-chips');
      assert.ok(first.count >= 3 && first.bottom <= first.h, '처음 열면 칩이 스크롤 없이 보인다: ' + JSON.stringify(first));
      assert.equal(await page.locator('#quick-place-chips [aria-checked="true"]').getAttribute('data-place-id'), inbox.id, '지난번 담은 곳이 없으면 모아둔 순간');
      assert.equal(await page.locator('#quick-place-note').textContent(), '트리를 정하기 전 잠시 두는 곳이에요. 나중에 트리로 옮길 수 있어요.');
      assert.equal(await page.locator('#quick-submit').textContent(), '모아둔 순간에 담기');
      await page.fill('#quick-url', URL_OK);
      await page.waitForSelector('.quick-preview-expand', { timeout: 10000 });
      const row = await page.evaluate(() => {
        const box = (sel) => document.querySelector(sel)?.getBoundingClientRect();
        return { thumb: Math.round(box('.quick-preview-media')?.width || 0), preview: Math.round(box('#quick-preview').height), clamp: getComputedStyle(document.querySelector('.quick-preview-title')).webkitLineClamp };
      });
      assert.ok(row.thumb > 0 && row.thumb <= 170, '썸네일은 작은 한 줄 크기: ' + JSON.stringify(row));
      assert.ok(row.preview <= 150, '큰 썸네일 없이 작은 줄(썸네일 90 + 여백): ' + JSON.stringify(row));
      assert.equal(row.clamp, '2', '제목은 두 줄까지');
      await page.locator(`#quick-place-chips [data-place-id="${second.id}"]`).click();
      assert.equal(await page.locator('#quick-submit').textContent(), '두 번째 트리에 담기', '단추 글자가 고른 트리를 따른다');
      const after = await chipBottom(page, '#quick-place-chips');
      const submit = await page.evaluate(() => { const b = document.getElementById('quick-submit').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight }; });
      const note = await page.evaluate(() => {
        const n = document.getElementById('quick-place-note'); const nb = n.getBoundingClientRect(); const bb = document.getElementById('quick-bottom').getBoundingClientRect(); const easy = document.getElementById('write-easy');
        return { text: n.textContent.trim(), top: Math.round(nb.top), bottom: Math.round(nb.bottom), barTop: Math.round(bb.top), h: innerHeight, scroll: easy.scrollTop, sh: easy.scrollHeight, ch: easy.clientHeight };
      });
      assert.ok(note.text && note.top >= 0 && note.bottom <= note.barTop, '고른 곳 설명 줄이 아래 고정 줄에 가리지 않고 보인다: ' + JSON.stringify(note));
      if (width === 1280) assert.ok(after.bottom <= after.h, '주소를 넣은 뒤에도 칩이 보인다: ' + JSON.stringify(after));
      assert.ok(submit.top >= 0 && submit.bottom <= submit.h + 1, '담기 단추가 화면 안에 보인다: ' + JSON.stringify(submit));
      assert.ok(await page.locator('#quick-to-detailed').isVisible(), '자세한 추가로 가는 링크');
      assert.ok(await page.locator('#quick-bottom-links #playlist-import-open').isVisible(), '재생목록에서 가져오기');
      assert.ok(await page.locator('#quick-bottom-links #bookmark-import-open').isVisible(), '북마크에서 가져오기');
      if (process.env.LT_2788_SHOT_DIR) await page.screenshot({ path: path.join(process.env.LT_2788_SHOT_DIR, `easy-add-${width}.png`) });
      assert.deepEqual(errors, []);
    });
  });
}

test('#2788 쉬운 추가 + 새 트리 만들기: 빈 이름은 막고, 이름이 있으면 그 트리의 시작 순간으로 담는다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, { width: 1280, height: 800 }, async ({ page, state, errors }) => {
    const visibility = [];
    page.on('request', (req) => { if (/\/api\/trees\/[^/]+\/visibility$/.test(new URL(req.url()).pathname)) visibility.push(req.method()); });
    await openWritePanel(page);
    await page.fill('#quick-url', 'https://www.youtube.com/watch?v=easynew2788');
    await page.locator('#quick-place-chips [data-place-id="@new"]').click();
    assert.ok(await page.locator('#quick-new-tree-name').isVisible(), '이름 칸이 바로 아래 열린다');
    assert.equal(await page.locator('#quick-new-tree-public').isChecked(), false, '공개는 기본 꺼짐');
    assert.equal(await page.locator('#quick-submit').textContent(), '새 트리 만들고 담기');
    const before = state.stored.trees.length;
    await page.locator('#quick-submit').click();
    assert.ok((await page.locator('#quick-error').textContent()).trim(), '빈 이름이면 이유를 보인다');
    await page.waitForTimeout(500);
    assert.equal(state.stored.trees.length, before, '빈 이름으로는 담지 않는다');
    await page.fill('#quick-new-tree-name', '쉬운 새 트리');
    await page.locator('#quick-new-tree-public').check();
    await page.locator('#quick-submit').click();
    const made = await waitStored(() => state.stored.trees.find((tree) => tree.subject === '쉬운 새 트리'));
    assert.ok(made, '이름대로 새 트리를 만든다');
    assert.equal(made.moments.length, 1);
    assert.equal(made.moments[0].parentId, null, '이 순간이 새 트리의 시작 순간이다');
    assert.ok(await waitStored(() => visibility.length > 0, 10000), '공개를 켜면 저장 뒤 공개로 바꾼다');
    assert.deepEqual(errors, []);
  });
});

test('#2788 쉬운 추가 → 자세한 추가: 주소와 고른 곳을 들고 가고, 자세한 추가 칩도 1280×800 첫 화면에 보인다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, { width: 1280, height: 800 }, async ({ page, state, errors }) => {
    const second = state.stored.trees.find((tree) => !tree.inbox);
    await openWritePanel(page);
    await page.fill('#quick-url', URL_OK);
    await page.locator(`#quick-place-chips [data-place-id="${second.id}"]`).click();
    await page.locator('#quick-to-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])', { timeout: 10000 });
    const moved = await page.evaluate(() => ({
      url: document.querySelector('#moment-form [name="url"]')?.value,
      checked: document.querySelector('#editor-tree-chips [aria-checked="true"]')?.dataset.placeId,
      title: document.querySelector('#editor-tree-pick legend')?.textContent?.trim()
    }));
    assert.deepEqual(moved, { url: URL_OK, checked: second.id, title: '어디에 담을까요?' }, '주소·고른 곳이 그대로 넘어간다');
    await page.waitForSelector('#editor-video-expand:not([hidden])', { timeout: 10000 });
    const detailed = await chipBottom(page, '#editor-tree-chips');
    assert.ok(detailed.bottom <= detailed.h, '영상 미리보기가 작은 줄이라 칩이 스크롤 없이 보인다: ' + JSON.stringify(detailed));
    assert.equal(await page.locator('#editor-video-large').isHidden(), true, '큰 플레이어는 크게 보기를 눌렀을 때만');
    await page.locator('#editor-video-expand').click();
    assert.equal(await page.locator('#editor-video-large').isVisible(), true, '크게 보기를 누르면 큰 플레이어');
    await page.locator('#write-tab-easy').click();
    await page.locator('#quick-place-chips [data-place-id="@new"]').click();
    await page.fill('#quick-new-tree-name', '넘길 이름');
    await page.locator('#quick-to-detailed').click();
    // 자세한 추가에 이미 쓴 내용이 있으면 비울지 먼저 묻는다(기존 편집기 규칙). 확인하면 넘어간다.
    await page.waitForSelector('#lt-confirm[open]', { timeout: 10000 });
    await page.locator('#lt-confirm-ok').click();
    await page.waitForSelector('#editor-new-tree:not([hidden])', { timeout: 10000 });
    assert.equal(await page.locator('#editor-new-tree-name').inputValue(), '넘길 이름', '새 트리 이름도 넘어간다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 칸 포커스 표시는 칸 안쪽으로만 그려진다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, { width: 390, height: 844 }, async ({ page, errors }) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    // 키보드로 제목 칸까지 이동해 실제 :focus-visible 상태를 만든다.
    let focused = '';
    for (let i = 0; i < 40 && focused !== 'title'; i++) {
      await page.keyboard.press('Tab');
      focused = await page.evaluate(() => document.activeElement?.name || '');
    }
    assert.equal(focused, 'title', '제목 칸에 키보드 초점이 가야 한다');
    const style = await page.evaluate(() => {
      const el = document.querySelector('#moment-form input[name="title"]');
      const css = getComputedStyle(el);
      return { offset: css.outlineOffset, width: css.outlineWidth, visible: el.matches(':focus-visible') };
    });
    assert.equal(style.visible, true);
    assert.equal(style.width, '2px');
    assert.equal(style.offset, '-2px', '금색 선은 칸 안쪽에 그려진다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 감정 드롭메뉴와 사용자 감정 추가·저장', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, {}, async ({ page, state, errors }) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.locator('#emotion-select-trigger').click();
    const before = await page.locator('#emotion-select-listbox [role="option"]').allTextContents();
    assert.equal(before.at(-1), '＋ 감정 추가', '맨 아래 감정 추가 줄');
    assert.deepEqual(before.slice(0, 6), [...EMOTIONS], '기본 감정 6개');
    await page.locator('#emotion-select-listbox [role="option"]').last().click();
    await page.locator('.emotion-add-input').fill('뭉클');
    await page.locator('.emotion-add-button').click();
    // 계정 설정(prefs.customEmotions)으로 저장됐는지 서버 본문에서 확인한다.
    await page.waitForFunction(() => (window.__puts || []).length >= 0, null, { timeout: 1000 }).catch(() => {});
    const deadline = Date.now() + 15000;
    let saved = false;
    while (Date.now() < deadline && !saved) {
      saved = state.puts.some((body) => (body.state?.prefs?.customEmotions || []).includes('뭉클'));
      if (!saved) await page.waitForTimeout(250);
    }
    assert.ok(saved, '사용자 감정이 계정 설정에 저장된다: ' + JSON.stringify(state.puts.map((b) => b.state?.prefs)));
    assert.equal(await page.locator('#moment-form input[name="emotion"]').inputValue(), '뭉클', '새 감정이 골라진다');
    // 다시 열어도(새로고침) 함께 보인다 — 저장본에서 읽는다.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, { timeout: 20000 });
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    const resume = page.locator('#moment-draft-prompt .primary');
    if (await resume.isVisible().catch(() => false)) await resume.click();
    await page.locator('#emotion-select-trigger').click();
    const after = await page.locator('#emotion-select-listbox [role="option"]').allTextContents();
    assert.ok(after.includes('뭉클'), '다시 열어도 사용자 감정이 보인다');
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
  });
});

test('#2626 12 감정은 select가 아닌 listbox이고 화살표·Enter·Esc로 고른다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, {}, async ({ page, errors }) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    assert.equal(await page.locator('#emotion-select').isVisible(), false, '브라우저 기본 select는 값 운송용으로 숨긴다');
    const list = page.locator('#emotion-select-listbox');
    assert.equal(await list.getAttribute('role'), 'listbox');
    assert.equal(await list.isVisible(), false, '처음에는 닫혀 있다');
    const trigger = page.locator('#emotion-select-trigger');
    assert.equal(await trigger.getAttribute('aria-haspopup'), 'listbox');
    await trigger.press('Enter');
    assert.equal(await list.isVisible(), true);
    const listBounds = await list.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const clip = el.closest('.editor-fields, dialog[open]').getBoundingClientRect();
      const add = el.lastElementChild.getBoundingClientRect();
      return {top: box.top, bottom: box.bottom, clipTop: clip.top, clipBottom: clip.bottom, addBottom: add.bottom};
    });
    assert.ok(listBounds.top >= listBounds.clipTop - 1 && listBounds.bottom <= listBounds.clipBottom + 1, '펼친 목록은 스크롤 칸에 잘리지 않는다: ' + JSON.stringify(listBounds));
    assert.ok(listBounds.addBottom <= listBounds.clipBottom + 1, '감정 추가 행도 잘리지 않는다');
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('role')), 'option', '열리면 현재 감정 행에 초점');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '위로', '아래 화살표로 다음 감정 이동');
    await page.keyboard.press('ArrowUp');
    assert.equal(await page.evaluate(() => document.activeElement?.textContent), '설렘', '위 화살표로 이전 감정 이동');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#moment-form input[name="emotion"]').inputValue(), '위로');
    assert.equal(await list.isVisible(), false, 'Enter로 고른 뒤 닫힌다');
    await trigger.press('ArrowDown');
    assert.equal(await list.isVisible(), true, '아래 화살표로도 목록을 연다');
    await page.keyboard.press('Escape');
    assert.equal(await list.isVisible(), false, 'Esc로 닫힌다');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'emotion-select-trigger', 'Esc 뒤 초점은 단추로 돌아온다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 감정·무대 날짜 칸 정렬과 한국어 날짜 표기, 390 안내 낱말 유지', { skip: SKIP, timeout: 360000 }, async (t) => {
  for (const width of [1440, 390]) await t.test(`${width}px`, {timeout: 180000}, async (st) => {
    await withApp(st, {width, height: width === 390 ? 844 : 900}, async ({page, errors}) => {
      await openWritePanel(page);
      await page.locator('#write-tab-detailed').click();
      await page.locator('#moment-form input[name="date"]').evaluate((el) => {
        el.value = '2026-12-13';
        el.dispatchEvent(new Event('input', {bubbles: true}));
      });
      const detailed = await page.evaluate(() => {
        const label = document.getElementById('emotion-label').getBoundingClientRect();
        const date = document.querySelector('#moment-form input[name="date"]');
        const dateLabel = date.closest('label').getBoundingClientRect();
        const trigger = document.getElementById('emotion-select-trigger').getBoundingClientRect();
        const dateBox = date.getBoundingClientRect();
        return {
          labelTopDelta: Math.abs(label.top - dateLabel.top), boxTopDelta: Math.abs(trigger.top - dateBox.top),
          triggerHeight: trigger.height, dateHeight: dateBox.height,
          dateText: document.querySelector('#moment-form .stage-date-display')?.textContent || '',
        };
      });
      assert.ok(detailed.labelTopDelta <= 1, `자세한 추가 제목 top 차이 ${detailed.labelTopDelta}px`);
      assert.ok(detailed.boxTopDelta <= 1, `자세한 추가 상자 top 차이 ${detailed.boxTopDelta}px`);
      assert.ok(Math.abs(detailed.triggerHeight - detailed.dateHeight) <= 1, '두 상자 높이가 같다');
      assert.equal(detailed.dateText, '2026. 12. 13', '앱 기본 한국어 날짜 표기');
      if (width === 390) {
        const hint = await page.locator('#stage-date-hint').evaluate((el) => {
          const text = el.textContent.trim();
          const midWordBreaks = [];
          let priorTop = null;
          for (let index = 0; index < text.length; index += 1) {
            const range = document.createRange();
            range.setStart(el.firstChild, index);
            range.setEnd(el.firstChild, index + 1);
            const top = range.getBoundingClientRect().top;
            if (priorTop !== null && Math.abs(top - priorTop) > 1 && index > 0 && !/\s/.test(text[index - 1])) midWordBreaks.push(index);
            priorTop = top;
          }
          return {wordBreak: getComputedStyle(el).wordBreak, midWordBreaks};
        });
        assert.equal(hint.wordBreak, 'keep-all');
        assert.deepEqual(hint.midWordBreaks, [], '390 안내는 낱말 중간에서 끊지 않는다');
      }
      assert.deepEqual(errors, []);
    });
  });
});

test('#2626 무대 날짜 입력은 저장형식을 지키고 표시는 설정의 날짜 형식을 따른다', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, {prefs: {dateStyle: 'dash'}}, async ({page, state, errors}) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    const setDate = () => page.locator('#moment-form input[name="date"]').evaluate((el) => {
      el.value = '2026-12-13';
      el.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await setDate();
    assert.equal(await page.locator('#moment-form input[name="date"]').inputValue(), '2026-12-13', '저장값은 YYYY-MM-DD');
    assert.equal(await page.locator('#moment-form .stage-date-display').textContent(), '2026-12-13', 'dash 설정');
    state.stored.prefs.dateStyle = 'long';
    await page.reload({waitUntil: 'load'});
    await page.waitForFunction(() => window.LT41?.trees?.length === 2, null, {timeout: 20000});
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await setDate();
    assert.equal(await page.locator('#moment-form .stage-date-display').textContent(), '12월 13일', 'long 설정');
    assert.deepEqual(errors, []);
  });
});

test('#2626 미리보기 카드 한 줄·(선택) 표기·아래 고정 줄·정원 대비', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, { width: 390, height: 844, theme: 'garden' }, async ({ page, errors }) => {
    await openWritePanel(page);
    // #2788 후속: 고른 칩은 정원에서도 다른 칩과 구별된다.
    const garden = await page.evaluate(() => {
      const on = document.querySelector('#quick-place-chips [aria-checked="true"]');
      const off = document.querySelector('#quick-place-chips [aria-checked="false"]');
      return { on: getComputedStyle(on).color + getComputedStyle(on).backgroundColor, off: getComputedStyle(off).color + getComputedStyle(off).backgroundColor };
    });
    assert.notEqual(garden.on, garden.off, '정원에서도 고른 칩이 구별된다');
    await page.fill('#quick-url', URL_OK);
    await page.waitForFunction(() => document.querySelector('.quick-preview-title')?.textContent?.includes('미리보기'), null, { timeout: 10000 });
    const card = await page.evaluate(() => {
      const thumb = document.querySelector('.quick-preview-media')?.getBoundingClientRect();
      const title = document.querySelector('.quick-preview-title');
      const rect = title?.getBoundingClientRect();
      return {
        thumbRight: thumb ? Math.round(thumb.right) : null, titleLeft: rect ? Math.round(rect.left) : null,
        thumbTop: thumb ? Math.round(thumb.top) : null, titleTop: rect ? Math.round(rect.top) : null,
        clamp: title ? getComputedStyle(title).webkitLineClamp : '',
      };
    });
    assert.ok(card.thumbRight !== null && card.thumbRight <= card.titleLeft + 2, '썸네일이 제목 앞: ' + JSON.stringify(card));
    assert.ok(Math.abs(card.thumbTop - card.titleTop) <= 12, '썸네일과 제목이 한 줄: ' + JSON.stringify(card));
    assert.equal(card.clamp, '2', '제목은 두 줄까지만');
    const bottom = await page.evaluate(() => {
      const rect = (sel) => document.querySelector(sel)?.getBoundingClientRect();
      const submit = rect('#quick-submit'), links = rect('#quick-bottom-links');
      return { below: submit && links ? Math.round(links.top - submit.bottom) : null, inView: links ? links.bottom <= innerHeight + 1 : false };
    });
    assert.ok(bottom.below !== null && bottom.below >= 0, '링크 줄은 담기 단추 아래: ' + JSON.stringify(bottom));
    assert.ok(bottom.inView, '아래 고정 줄이 화면 안에 보인다: ' + JSON.stringify(bottom));
    await page.locator('#write-tab-detailed').click();
    const detailedText = await page.locator('#moment-form').textContent();
    assert.ok(detailedText.includes('끝 시간 (선택)'), '자세한 추가 (선택) 표기');
    assert.ok(!detailedText.includes('· 선택 사항'), '옛 표기 없음');
    assert.deepEqual(errors, []);
  });
});

async function openNextMomentAdd(page) {
  // 마지막 쪽까지 넘긴 뒤 '다음 순간 추가' 단추로 부모를 넘겨 연다(실제 이어서 추가 길).
  const frameClick = (sel) => page.evaluate((s) => document.getElementById('view')?.contentDocument?.querySelector(s)?.click(), sel);
  for (let i = 0; i < 4; i += 1) {
    if (await page.evaluate(() => !!document.getElementById('view')?.contentDocument?.querySelector('[data-next-moment]'))) break;
    await frameClick('#nextBtn');
    await page.waitForTimeout(900);
  }
  await page.waitForFunction(() => document.getElementById('view')?.contentDocument?.querySelector('[data-next-moment]'), null, { timeout: 20000 });
  await frameClick('[data-next-moment]');
  await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
  await page.locator('#write-tab-detailed').click();
}

// #2788: 옛 '#2626 자세한 추가 안내 한 줄과 영상 바꾸기 자리'를 새 설계로 바꿨다 — 안내 한 줄과
// '영상 바꾸기' 자리 대신 '이 순간에서 이어져요' 칸과 '이어짐 빼기', 위 단추·닫기·새로고침 뒤 남지 않음을 잰다.
test('#2788 이어서 추가는 이어짐 칸을 보이고, 이어짐 빼기·닫기·새로고침 뒤 위 단추 열림에 남지 않는다', { skip: SKIP, timeout: 240000 }, async (t) => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  const tree = secondTree();
  const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 844, tree, extraTrees: [inboxTree()] });
  try {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const continueShown = () => page.evaluate(() => document.getElementById('editor-continue')?.hidden === false);
    await openNextMomentAdd(page);
    await page.waitForSelector('#editor-continue:not([hidden])', { timeout: 10000 });
    const box = await page.evaluate(() => ({
      title: document.getElementById('editor-parent-title')?.textContent,
      context: document.getElementById('editor-context')?.textContent || '',
      url: document.querySelector('#moment-form [name="url"]')?.value,
      checked: document.querySelector('#editor-tree-chips [aria-checked="true"]')?.dataset.placeId,
      top: (() => { const c = document.getElementById('editor-continue').getBoundingClientRect(); const v = document.getElementById('media-change-box').getBoundingClientRect(); return c.top < v.top; })()
    }));
    assert.equal(box.title, LONG_TITLE, '앞 순간 제목을 이어짐 칸에 보인다');
    assert.equal(box.context, '', '옛 안내 한 줄은 쓰지 않는다');
    assert.equal(box.url, '', '앞 순간 영상을 주소 칸에 넣어 두지 않는다');
    assert.equal(box.checked, tree.id, '앞 순간의 트리를 골라 둔다');
    assert.ok(box.top, '이어짐 칸은 영상 칸 위에 있다');
    await page.locator('#moment-form [name="relation"]').fill('같은 무대의 다음 곡');
    await page.locator('#editor-continue-remove').click();
    assert.equal(await continueShown(), false, '이어짐 빼기를 누르면 칸이 사라진다');
    assert.equal(await page.locator('#moment-form [name="relation"]').inputValue(), '', '이어짐 이유도 지운다');
    await closeWritePanel(page);
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])');
    assert.equal(await continueShown(), false, '위 단추로 열면 이어짐이 없다');
    await closeWritePanel(page);
    await openNextMomentAdd(page);
    await page.waitForSelector('#editor-continue:not([hidden])', { timeout: 10000 });
    await closeWritePanel(page);
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])');
    assert.equal(await continueShown(), false, '이어서 추가를 닫은 뒤 위 단추로 열면 이어짐이 남지 않는다');
    await closeWritePanel(page);
    await openNextMomentAdd(page);
    await page.waitForSelector('#editor-continue:not([hidden])', { timeout: 10000 });
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.tree, null, { timeout: 20000 });
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])');
    assert.equal(await continueShown(), false, '새로고침 뒤 위 단추로 열어도 이어짐이 남지 않는다');
    assert.equal(await page.locator('#moment-form [name="url"]').inputValue(), '', '새로고침 뒤 앞 순간 영상도 남지 않는다');
    assert.deepEqual(errors, []);
  } finally { await ctx.close().catch(() => {}); }
});

const URL_SAVE_2788 = 'https://www.youtube.com/watch?v=redesign2788';
for (const width of [1280, 390]) {
  test(`#2788 자세한 추가 ${width}: 트리 칩 고르기·장면 설명·다른 영상·저장 단추·저장`, { skip: SKIP, timeout: 240000 }, async (t) => {
    await withApp(t, { width, height: width === 390 ? 844 : 800 }, async ({ page, state, errors }) => {
      await openWritePanel(page);
      await page.locator('#write-tab-detailed').click();
      await page.waitForSelector('#editor-tree-pick:not([hidden])');
      assert.equal(await page.evaluate(() => document.getElementById('editor-continue')?.hidden), true, '위 단추로 열면 이어짐이 없다');
      const second = state.stored.trees.find((tree) => !tree.inbox);
      const chip = page.locator(`#editor-tree-chips [data-place-id="${second.id}"]`);
      assert.ok(await chip.isVisible(), '트리 칩이 화면에 보인다');
      if (width === 1280) { const first = await chipBottom(page, '#editor-tree-chips'); assert.ok(first.bottom <= first.h, '1280×800 첫 화면에 담을 곳 칩이 스크롤 없이 보인다: ' + JSON.stringify(first)); }
      const chipBox = await chip.boundingBox();
      assert.ok(chipBox.height >= 44, '칩 높이 44px 이상: ' + chipBox.height);
      await chip.click();
      assert.equal(await chip.getAttribute('aria-checked'), 'true', '누른 트리가 골라진다');
      await page.locator('#moment-form [name="url"]').fill(URL_OK);
      await page.waitForSelector('#editor-scene:not([hidden])', { timeout: 10000 });
      // #2962: 자세한 추가에도 길이 칩(5·10·15·30초·끝까지)이 보이고 시작 시간에 맞춰 끝 시간을 채운다.
      await page.waitForSelector('#segment-capture:not([hidden])', { timeout: 10000 });
      const chipInfo = await page.evaluate(() => ({
        shown: !!document.getElementById('segment-capture')?.getClientRects().length,
        chips: [...document.querySelectorAll('#segment-capture [data-segment-duration]')]
          .filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()),
      }));
      assert.equal(chipInfo.shown, true, `${width}: 자세한 추가 길이 칩 줄이 보인다`);
      assert.deepEqual(chipInfo.chips, ['5초', '10초', '15초', '30초', '끝까지'], `${width}: 길이 칩 목록`);
      await page.locator('#moment-form [name="startSeconds"]').fill('1:30');
      assert.equal(await page.locator('#moment-form [name="endSeconds"]').inputValue(), '1:40', `${width}: 기본 10초가 끝 시간을 채운다`);
      await page.locator('#segment-capture [data-segment-duration="30"]').click();
      assert.equal(await page.locator('#moment-form [name="endSeconds"]').inputValue(), '2:00', `${width}: 30초 칩이 끝 시간을 2:00으로 채운다`);
      await page.locator('#segment-capture [data-segment-duration="10"]').click();
      await page.locator('#moment-form [name="endSeconds"]').fill('1:40');
      const lines = await page.evaluate(() => ({ scene: document.getElementById('segment-summary')?.textContent || '', save: document.getElementById('editor-save-summary')?.textContent || '' }));
      assert.match(lines.scene, /1:30.*10초.*1:40/, '장면 설명이 시작·길이·끝에 맞춘다: ' + lines.scene);
      assert.match(lines.save, /1:30.*10초/, '아래 고정 줄이 값에 맞춘다: ' + lines.save);
      assert.ok(lines.save.includes(second.title || second.subject), '아래 고정 줄에 고른 트리 이름이 있다: ' + lines.save);
      await page.locator('#moment-form [name="endSeconds"]').fill('1:45');
      assert.match(await page.locator('#segment-summary').textContent(), /15초/, '끝을 바꾸면 길이 설명도 바뀐다');
      const submit = await page.evaluate(() => { const b = document.querySelector('#moment-form button[type="submit"]').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: innerHeight }; });
      assert.ok(submit.top >= 0 && submit.bottom <= submit.h + 1, '저장 단추가 화면 안에 보인다: ' + JSON.stringify(submit));
      if (process.env.LT_2788_SHOT_DIR) await page.screenshot({ path: path.join(process.env.LT_2788_SHOT_DIR, `detailed-add-${width}.png`) });
      await page.locator('#moment-form [name="title"]').fill('새 설계 시험 순간');
      await page.locator('#media-change-toggle').click();
      const after = await page.evaluate(() => ({ url: document.querySelector('#moment-form [name="url"]').value, focus: document.activeElement?.getAttribute('name'), title: document.querySelector('#moment-form [name="title"]').value }));
      assert.deepEqual(after, { url: '', focus: 'url', title: '새 설계 시험 순간' }, '다른 영상은 주소만 지우고 그 칸에 커서를 둔다');
      await page.locator('#moment-form [name="url"]').fill(URL_SAVE_2788);
      await page.locator('#moment-form button[type="submit"]').click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 15000 });
      const added = await waitStored(() => state.stored.trees.find((tree) => tree.id === second.id)?.moments.find((moment) => moment.url === URL_SAVE_2788));
      assert.ok(added, '고른 트리에 저장된다');
      assert.equal(added.parentId, second.moments.at(-1).id, '가장 최근 순간 뒤로 저장된다');
      assert.deepEqual(errors, []);
    });
  });
}

test('#2788 자세한 추가 저장: 모아둔 순간은 이어짐 이유 없이, + 새 트리는 그 트리의 시작 순간으로', { skip: SKIP, timeout: 240000 }, async (t) => {
  await withApp(t, { width: 1280, height: 900 }, async ({ page, state, errors }) => {
    const inbox = state.stored.trees.find((tree) => tree.inbox);
    const inboxLast = inbox.moments.at(-1).id;
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])');
    await page.locator(`#editor-tree-chips [data-place-id="${inbox.id}"]`).click();
    assert.equal(await page.locator('#editor-link-prev').isHidden(), true, '모아둔 순간에는 잇기 칸이 없다');
    await page.locator('#moment-form [name="url"]').fill('https://www.youtube.com/watch?v=inbox2788aa');
    await page.locator('#moment-form [name="title"]').fill('모아둔 시험 순간');
    await page.locator('#moment-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 15000 });
    const inSaved = await waitStored(() => state.stored.trees.find((tree) => tree.id === inbox.id)?.moments.find((m) => m.title === '모아둔 시험 순간'));
    // 가끔 여기서 떨어졌는데 까닭을 아직 찾지 못했다. 다음에 떨어지면 그 순간이 어디에 저장됐는지(다른 트리인지, 아예 없는지) 실패 글에 남긴다.
    const landed = state.stored.trees.filter((tree) => tree.moments.some((m) => m.title === '모아둔 시험 순간')).map((tree) => (tree.inbox ? '모아둔 순간' : tree.title));
    // 화면 쪽: 화면이 가진 트리마다의 순간 제목, 계정 확인 표시, 폼의 오류 줄. 서버 쪽: 받은 저장 요청마다의 기대 판과 올린 트리.
    const seen = inSaved ? null : await page.evaluate(() => ({ trees: (window.LT41?.trees || []).map((tree) => [tree.inbox ? '모아둔 순간' : tree.title, tree.moments.map((m) => m.title)]), synced: document.documentElement.dataset.ltMemberSynced || '', failed: document.documentElement.dataset.ltMemberFailed || '', error: document.getElementById('form-error')?.textContent || '', open: document.getElementById('write-panel')?.open === true })).catch((error) => ({ error: String(error) }));
    assert.ok(inSaved, '모아둔 순간에 저장된다 — 서버에 저장된 곳: ' + JSON.stringify(landed) + ', 저장 판 ' + state.revision + ', 받은 저장 요청: ' + JSON.stringify(state.puts.map((body) => [body.expectedRevision, (body.trees?.upsert || []).map((tree) => tree.title)])) + ', 화면: ' + JSON.stringify(seen) + ', 화면 오류: ' + JSON.stringify(errors));
    assert.equal(inSaved.parentId, inboxLast, '쉬운 추가처럼 모아둔 순간의 가장 최근 순간 뒤');
    assert.equal(inSaved.relation || '', '', '이어짐 이유 없이 저장된다');
    const before = state.stored.trees.length;
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.waitForSelector('#editor-tree-pick:not([hidden])');
    await page.locator('#editor-tree-chips [data-place-id="@new"]').click();
    await page.locator('#editor-new-tree-name').fill('새 설계 트리');
    await page.locator('#moment-form [name="url"]').fill('https://www.youtube.com/watch?v=newtree2788');
    await page.locator('#moment-form [name="title"]').fill('새 트리 첫 순간');
    await page.locator('#moment-form button[type="submit"]').click();
    await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true, null, { timeout: 15000 });
    const made = await waitStored(() => state.stored.trees.find((tree) => tree.subject === '새 설계 트리'));
    assert.equal(state.stored.trees.length, before + 1, '트리가 하나 늘어난다');
    assert.ok(made, '이름대로 새 트리를 만든다');
    assert.equal(made.moments.length, 1);
    assert.equal(made.moments[0].title, '새 트리 첫 순간');
    assert.equal(made.moments[0].parentId, null, '이 순간이 새 트리의 시작 순간이다');
    assert.deepEqual(errors, []);
  });
});

test('#2626 1 찾아서 추가 탭: 검색·선택·다른 결과·고른 트리 저장·390', { skip: SKIP, timeout: 360000 }, async (t) => {
  const foundUrl = 'https://www.youtube.com/watch?v=findVideo01';
  for (const width of [1440, 390]) await t.test(`${width}px`, {timeout: 180000}, async (st) => {
    await withApp(st, {width, height: width === 390 ? 844 : 900}, async ({ctx, page, state, errors}) => {
      await ctx.route('**/api/youtube/search?**', (route) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({items: [
        {videoId: 'findVideo01', title: '고른 무대 미리보기', channelTitle: '시험 채널', thumbnailUrl: 'https://i.ytimg.com/vi/findVideo01/hqdefault.jpg', durationSeconds: 215},
        {videoId: 'otherVideo2', title: '다른 검색 결과', channelTitle: '다른 채널', thumbnailUrl: 'https://i.ytimg.com/vi/otherVideo2/hqdefault.jpg', durationSeconds: 190},
      ]})}));
      await ctx.route('**/api/ai-assist/status**', (route) => route.fulfill({status: 200, contentType: 'application/json', body: JSON.stringify({ok: true, enabled: false, findEnabled: false})}));
      await openWritePanel(page);
      await page.locator('#quick-search-input').waitFor({state: 'attached'});
      assert.equal(await page.locator('#write-easy #quick-search').count(), 0, '쉬운 추가에 영상 찾기 칸이 없다');
      assert.equal(await page.locator('#quick-find-guide').isVisible(), true, '쉬운 추가에는 탭 이동 안낸 한 줄이 있다');
      await page.locator('#write-tab-easy').focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#write-tab-find').getAttribute('aria-selected'), 'true', '→: 쉬운 추가 → 찾아서 추가');
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'write-tab-find');
      await page.keyboard.press('ArrowRight');
      assert.equal(await page.locator('#write-tab-detailed').getAttribute('aria-selected'), 'true', '→: 찾아서 추가 → 자세한 추가');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('#write-tab-find').getAttribute('aria-selected'), 'true', '←: 자세한 추가 → 찾아서 추가');
      await page.keyboard.press('Home');
      assert.equal(await page.locator('#write-tab-easy').getAttribute('aria-selected'), 'true', 'Home: 쉬운 추가');
      await page.locator('#quick-find-guide button').click();
      assert.equal(await page.locator('#write-find').isVisible(), true, '안내 줄에서 찾아서 추가로 이동');
      assert.equal(await page.locator('#write-easy').isVisible(), false);
      assert.equal(await page.locator('#quick-find').isVisible(), false, '스위치가 꺼지면 말로 찾기는 보이지 않는다');
      if (width === 390) {
        const tabs = await page.locator('#write-tabs').evaluate((host) => {
          const box = host.getBoundingClientRect();
          return {scroll: host.scrollWidth, client: host.clientWidth, right: box.right, buttons: [...host.querySelectorAll('[role=tab]')].map(el => ({text: el.textContent, right: el.getBoundingClientRect().right, height: el.getBoundingClientRect().height}))};
        });
        assert.ok(tabs.scroll <= tabs.client + 1, '세 탭이 한 줄에 넘치지 않는다: ' + JSON.stringify(tabs));
        assert.ok(tabs.buttons.every(b => b.right <= tabs.right + 1 && b.height >= 44), '390 세 탭 글자·누름 높이');
        assert.deepEqual(tabs.buttons.map(b => b.text), ['쉬운 추가', '찾아서 추가', '자세한 추가']);
      }
      await page.locator('#quick-search-input').fill('봄날 콘서트');
      await page.locator('#quick-search-button').click();
      await page.locator('#quick-search-results .quick-search-card').first().waitFor();
      assert.equal(await page.locator('#quick-search-results .quick-search-card').count(), 2);
      await page.locator('#quick-search-results .quick-search-card').first().click();
      await page.locator('#find-picked').waitFor({state: 'visible'});
      assert.equal(await page.locator('#quick-search-results').isVisible(), false, '고륵면 결과 목록이 접힌다');
      assert.equal(await page.locator('#find-picked .find-picked-title').textContent(), '고른 무대 미리보기');
      assert.equal(await page.locator('#find-picked .find-picked-url').textContent(), foundUrl, '#2672: 고른 영상의 주소가 찾아서 추가 탭에 바로 보인다');
      assert.equal(await page.locator('#write-find .quick-preview').count(), 0, '고른 뒤 큰 주소 미리보기는 없다');
      assert.equal(await page.locator('#find-picked #quick-submit').textContent(), '담기');
      await page.locator('#find-other-results').click();
      assert.equal(await page.locator('#quick-search-results').isVisible(), true, '다른 결과 보기로 원래 결과를 다시 편다');
      assert.equal(await page.locator('#find-picked').isVisible(), false);
      await page.locator('#quick-search-results .quick-search-card').first().click();
      await page.locator('#find-picked').waitFor({state: 'visible'});
      const wantedTreeId = state.stored.trees.find(tree => !tree.inbox)?.id;
      // #2788 후속: 찾아서 추가의 담을 곳도 같은 칩 줄이다.
      await page.locator(`#find-picked #quick-place-chips [data-place-id="${wantedTreeId}"]`).click();
      await page.locator('#find-picked #quick-submit').click();
      const deadline = Date.now() + 15000;
      let saved = false;
      while (Date.now() < deadline && !saved) {
        saved = state.stored.trees.find(tree => tree.id === wantedTreeId)?.moments.some(moment => moment.url === foundUrl) || false;
        if (!saved) await page.waitForTimeout(200);
      }
      assert.ok(saved, '선택 화면의 담기가 고른 두 번째 트리에 실제 저장된다');
      assert.equal(await page.locator('#find-picked #quick-notice').isVisible(), true, '선택 화면에 담은 안내가 남는다');
      const wantedName = state.stored.trees.find((tree) => tree.id === wantedTreeId)?.title || '';
      assert.ok((await page.locator('#find-picked #quick-notice').textContent()).includes(wantedName), `#2945: 찾아서 추가 안내도 실제 고른 트리 이름(${wantedName})을 말한다`);
      assert.deepEqual(errors, []);
    });
  });
});

const SECOND_URL_2680 = 'https://www.youtube.com/watch?v=second2680a';
const savedUrls2680 = (state) => state.stored.trees.flatMap((tree) => tree.moments.map((moment) => moment.url));
const workspacePut2680 = (r) => new URL(r.url()).pathname === '/api/workspace' && r.method() === 'PUT';
const putResponse2680 = (r) => new URL(r.url()).pathname === '/api/workspace' && ['PUT', 'PATCH'].includes(r.request().method());
const waitEasySaved2680 = (page) => page.waitForFunction(() => {
  const notice = document.getElementById('quick-notice');
  return !notice.hidden && /^✓ .+에 담았어요/.test(notice.textContent);
});

async function submitEasy2680(page, url) {
  await openWritePanel(page);
  await page.locator('#quick-url').fill(url);
  await page.locator('#quick-submit').click();
}

async function submitDetailed2680(page, url) {
  await openWritePanel(page);
  await page.locator('#write-tab-detailed').click();
  await page.locator('#media-change-toggle').click();
  await page.waitForFunction(() => { const box = document.getElementById('media-change-box'); return !!box && !box.hidden; });
  await page.locator('#moment-form [name="url"]').fill(url);
  await page.locator('#moment-form [name="title"]').fill('두 번째 시험 순간');
  await page.locator('#moment-form button[type="submit"]').click();
  await page.waitForFunction(() => document.getElementById('write-panel')?.open !== true);
}

async function homeMomentCount2680(page, count, errors = []) {
  try {
    await page.waitForFunction(expected => {
      const orbit = document.getElementById('view')?.contentDocument?.querySelector('#orbit');
      return [...(orbit?.shadowRoot?.querySelectorAll('.home-count-line') || [])].some(line => line.textContent.trim() === `순간 ${expected}`);
    }, count, { timeout: 15000 });
  } catch (error) {
    const actual = await page.evaluate(() => {
      const orbit = document.getElementById('view')?.contentDocument?.querySelector('#orbit');
      return { trees: window.LT41?.trees?.map(tree => tree.moments.length), hash: location.hash,
        lines: [...(orbit?.shadowRoot?.querySelectorAll('.home-count-line') || [])].map(line => line.textContent.trim()),
        synced: document.documentElement.dataset.ltMemberSynced, member: document.body.dataset.member };
    });
    throw new Error('첫 화면 순간 수 ' + JSON.stringify({ ...actual, errors }), { cause: error });
  }
}

test('#2680 새 회원 쉬운 추가: 같은 주소는 중복 안내, 다른 주소는 별도 저장', { skip: SKIP, timeout: 60000 }, async (t) => {
  await withApp(t, { newMember: true }, async ({ page, state, errors }) => {
    const first = page.waitForResponse(putResponse2680);
    await submitEasy2680(page, URL_OK);
    assert.equal((await first).status(), 200);
    await waitEasySaved2680(page);
    assert.deepEqual(savedUrls2680(state), [URL_OK]);

    await submitEasy2680(page, URL_OK);
    await page.locator('#video-dup-panel[open]').waitFor({ state: 'visible' });
    assert.match(await page.locator('#video-dup-title').innerText(), /같은 영상이 이미 있어요/);
    assert.equal(await page.locator('#quick-notice').isVisible(), false, '중복 확인에는 새 저장 완료 표시가 없다');
    await page.locator('#video-dup-skip').click();
    assert.equal(state.puts.length, 1, '건너뛰기는 서버에 쓰지 않는다');
    assert.deepEqual(savedUrls2680(state), [URL_OK]);

    const second = page.waitForResponse(putResponse2680);
    await submitEasy2680(page, SECOND_URL_2680);
    assert.equal((await second).status(), 200);
    assert.deepEqual(savedUrls2680(state), [URL_OK, SECOND_URL_2680]);
    assert.equal(await page.locator('#video-dup-panel').isVisible(), false);
    await waitEasySaved2680(page);
    await closeWritePanel(page);
    await page.frameLocator('#view').locator('#lt-first-tree-guide').waitFor({ state: 'hidden' });
    assert.deepEqual(errors, []);
  });
});

test('#2680 새 회원 두 번째 순간: 쉬운 추가와 일반 추가가 서버·첫 화면·새로고침에서 모두 2개다', { skip: SKIP, timeout: 120000 }, async (t) => {
  for (const mode of ['easy', 'detailed']) await t.test(mode, async st => {
    await withApp(st, { newMember: true, deltaWrites: true }, async ({ page, state, errors }) => {
      const first = page.waitForResponse(putResponse2680);
      await submitEasy2680(page, URL_OK);
      assert.equal((await first).status(), 200);
      await waitEasySaved2680(page);
      assert.deepEqual(savedUrls2680(state), [URL_OK]);

      const second = page.waitForResponse(putResponse2680);
      if (mode === 'easy') await submitEasy2680(page, SECOND_URL_2680);
      else await submitDetailed2680(page, SECOND_URL_2680);
      assert.equal((await second).status(), 200);
      if (mode === 'easy') await waitEasySaved2680(page);
      assert.deepEqual(savedUrls2680(state), [URL_OK, SECOND_URL_2680]);
      assert.deepEqual(state.puts.map(body => body.expectedRevision), [0, 1]);
      assert.equal(state.puts[1].trees.upsert[0].moments.length, 2, '두 번째 증분도 트리의 순간 두 개를 모두 담는다');
      await homeMomentCount2680(page, 2, errors);

      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => (window.LT41?.trees || []).reduce((sum, tree) => sum + tree.moments.length, 0) === 2, null, { timeout: 20000 });
      assert.deepEqual(savedUrls2680(state), [URL_OK, SECOND_URL_2680]);
      await homeMomentCount2680(page, 2, errors);
      assert.deepEqual(errors, []);
    });
  });
});

test('#2680 새 회원 쉬운 추가: 저장 응답 전후 성공 오표시 없음, 같은 순간 다시 저장', { skip: SKIP, timeout: 60000 }, async (t) => {
  await withApp(t, { newMember: true }, async ({ ctx, page, state, errors }) => {
    const first = page.waitForResponse(putResponse2680);
    await submitEasy2680(page, URL_OK);
    assert.equal((await first).status(), 200);
    await waitEasySaved2680(page);

    const second = Promise.withResolvers();
    let reject = true;
    await ctx.route('**/api/workspace**', async (r) => {
      if (!reject || !workspacePut2680(r.request())) return r.fallback();
      await second.promise;
      return r.fulfill({ status: 503, json: { error: { code: 'service_unavailable' } } });
    });
    const dispatched = page.waitForRequest(workspacePut2680);
    const reply = page.waitForResponse(putResponse2680);
    const savedNotice = () => page.locator('#quick-notice').evaluate((el) => !el.hidden && /^✓ .+에 담았어요/.test(el.textContent));
    let beforeReply;
    try {
      await submitEasy2680(page, SECOND_URL_2680);
      await dispatched;
      beforeReply = await savedNotice();
    } finally { second.resolve(); }
    assert.equal((await reply).status(), 503);
    await page.locator('#save-feedback:not([hidden])').waitFor({ state: 'attached' });
    assert.deepEqual({ beforeReply, afterReply: await savedNotice(), stored: savedUrls2680(state) },
      { beforeReply: false, afterReply: false, stored: [URL_OK] }, '미확인 또는 실패 탭에서 성공을 말하지 않는다');
    const outcome = await page.locator('#quick-notice').innerText();
    assert.match(outcome, /저장하지 못했어요/);
    assert.equal(await page.locator('#quick-url').inputValue(), SECOND_URL_2680, '다시 담을 주소를 남긴다');
    assert.equal(await page.locator('#quick-submit').isEnabled(), true);

    reject = false;
    const retry = page.waitForResponse(putResponse2680);
    await page.locator('#quick-submit').click();
    assert.equal((await retry).status(), 200);
    await waitEasySaved2680(page);
    await homeMomentCount2680(page, 2, errors);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => (window.LT41?.trees || []).reduce((sum, tree) => sum + tree.moments.length, 0) === 2, null, { timeout: 20000 });
    await homeMomentCount2680(page, 2, errors);
    assert.deepEqual(savedUrls2680(state), [URL_OK, SECOND_URL_2680], '재시도해도 두 번째 순간을 중복 생성하지 않는다');
    assert.deepEqual(errors, []);
  });
});

// #2811: 마지막 펼침면이 꽉 찬 짝수 순간에서도 '다음 순간 추가'가 늘 보이고, 누르면 이어짐 칸이 있는 추가 창이 열린다.
function momentTree2811(count) {
  let tree = createTree({ subject: '2811 시험', title: '순간 1', note: '첫 글', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/m2811000001' }, '2026-12-01T00:00:00Z');
  for (let i = 2; i <= count; i += 1) {
    tree = addMoment(tree, { title: '순간 ' + i, note: i + '번째 글', emotion: '설렘', date: '2026-12-' + String(i).padStart(2, '0'), url: 'https://youtu.be/m2811' + String(i).padStart(6, '0') }, tree.moments.at(-1).id, '2026-12-01T00:00:00Z');
  }
  return { ...tree, inbox: false };
}

test('#2811 순간 1~8개 모두 마지막에 다음 순간 추가가 보이고 누르면 이어짐 칸으로 열린다(두 장·한 장·390)', { skip: SKIP, timeout: 600000 }, async (t) => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  const modes = [
    { name: '두 장', width: 1440, height: 900, view: 'double' },
    { name: '한 장', width: 1440, height: 900, view: 'single' },
    { name: '390', width: 390, height: 844, view: 'single' }
  ];
  const probeLast = (frame, lastId) => frame.evaluate((id) => {
    const seen = (el) => {
      if (!el || el.closest('#lens,#mobileLensStage,.flip-sheet')) return false;
      for (let node = el; node; node = node.parentElement) {
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    };
    const button = [...document.querySelectorAll('[data-next-moment]')].find(seen) || null;
    const rect = button ? button.getBoundingClientRect() : null;
    const page = document.querySelector('.next-page');
    return {
      state: window.__TRACK59__.getState(),
      id: button?.dataset.nextMoment || '',
      text: (button?.textContent || '').trim(),
      box: rect ? { w: Math.round(rect.width), h: Math.round(rect.height) } : null,
      nextPage: !!page && seen(page),
      mobile: !!button?.closest('#mobileContent'),
      right: !!button?.closest('#rightPage')
    };
  }, lastId);
  for (const mode of modes) for (let n = 1; n <= 8; n += 1) {
    const key = mode.name + '·' + n + '개';
    const tree = momentTree2811(n);
    const lastId = tree.moments.at(-1).id;
    const { ctx, page, errors } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: mode.width, height: mode.height, tree, extraTrees: [inboxTree()] });
    try {
      const frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
      assert.ok(frame, key + ': 책 프레임이 열린다');
      await frame.waitForFunction(() => !!window.__TRACK59__ && !!document.querySelector('.moment'), null, { timeout: 20000 });
      if (mode.view === 'single' && mode.width > 600) {
        await frame.locator('#singleViewBtn').click();
        await frame.waitForFunction(() => window.__TRACK59__.getState().view === 'single', null, { timeout: 5000 });
      }
      assert.equal((await frame.evaluate(() => window.__TRACK59__.getState().view)), mode.view, key + ': 보기 모드');
      for (let guard = 0; guard < 12; guard += 1) {
        const label = await frame.evaluate(() => document.getElementById('pageLabel').textContent);
        if (await frame.evaluate(() => document.getElementById('nextBtn').disabled)) break;
        await frame.evaluate(() => document.getElementById('nextBtn').click());
        await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, label, { timeout: 5000 });
        await page.waitForTimeout(120);
      }
      const last = await probeLast(frame, lastId);
      // #2811 후속: 두 장 짝수는 마지막 장 뒤에 '다음 순간 추가' 입구 펼침면이 하나 붙어 그 쪽이 맨 끝이다
      // (장 수 state.total에는 세지 않으므로 page === total). 홀수·한 장은 마지막 장이 끝이다.
      assert.ok(last.state.page === last.state.total - 1 || (mode.view === 'double' && last.state.page === last.state.total), key + ': 마지막 쪽 ' + JSON.stringify({ page: last.state.page, total: last.state.total }));
      assert.equal(last.nextPage, true, key + ': 다음 순간 추가 칸이 보인다');
      assert.equal(last.id, lastId, key + ': 단추는 마지막 순간을 부모로 연다');
      assert.equal(last.text, '다음 순간 추가', key + ': 단추 글자');
      assert.ok(last.box && last.box.w >= 44 && last.box.h >= 44, key + ': 누름 영역 ' + JSON.stringify(last.box));
      if (mode.view === 'double') assert.equal(last.right, true, key + ': 두 장은 오른쪽 쪽에 붙는다');
      if (mode.width === 390) assert.equal(last.mobile, true, key + ': 390은 휴대폰 쪽에 붙는다');
      await frame.locator('[data-next-moment]').first().click();
      await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
      await page.locator('#write-tab-detailed').click();
      await page.waitForSelector('#editor-continue:not([hidden])', { timeout: 10000 });
      const parentTitle = (await page.locator('#editor-parent-title').textContent() || '').trim();
      assert.ok(parentTitle, key + ': 이어짐 칸에 앞 순간 제목이 보인다');
      assert.deepEqual(errors, [], key + ': 화면 오류');
    } finally { await ctx.close(); }
  }
});

// #2672: 자세한 추가 편집기는 주소를 넣으면 받아 둔 영상 제목으로 제목 칸을 채운다(틱톡은 못 받으면 기본 제목).
test('#2672 자세한 추가: 주소 입력 시 제목 칸이 채워진다', { skip: SKIP, timeout: 180000 }, async (t) => {
  await withApp(t, {width: 1440, height: 900}, async ({ctx, page, errors}) => {
    await openWritePanel(page);
    await page.locator('#write-tab-detailed').click();
    await page.locator('#media-change-toggle').click();
    await page.waitForFunction(() => { const b = document.getElementById('media-change-box'); return !!b && !b.hidden; }, null, {timeout: 10000});
    await page.waitForTimeout(600);
    await page.locator('#moment-form input[name="url"]').fill(URL_OK);
    await page.waitForFunction(() => document.querySelector('#moment-form input[name="title"]')?.value?.length > 0, null, {timeout: 15000});
    const ytTitle = await page.locator('#moment-form input[name="title"]').inputValue();
    assert.ok(ytTitle.startsWith('미리보기에서 길게 보이는'), '유튜브 제목이 칸에 채워진다: ' + ytTitle);
    assert.ok(ytTitle.length <= 80, '채운 제목은 80자를 넘지 않는다');
    await page.locator('#moment-form input[name="url"]').fill('https://www.tiktok.com/@tester/video/1234567890123456789');
    await page.waitForFunction(() => document.querySelector('#moment-form input[name="title"]')?.value === '틱톡 영상', null, {timeout: 15000});
    assert.deepEqual(errors, []);
    void ctx;
  });
});

// #2878: 찾아서 추가 결과에 같은 영상이 여러 번 와도 카드는 한 벌만 — 1280·390, ko·en.
test('#2878 찾아서 추가: 같은 영상 카드는 1280·390 ko·en 모두 한 줄만 보인다', { skip: SKIP, timeout: 360000 }, async (t) => {
  for (const width of [1280, 390]) for (const lang of ['ko', 'en']) {
    await t.test(width + '·' + lang, { timeout: 180000 }, async (st) => {
      await withApp(st, { width, height: width === 390 ? 844 : 900, lang }, async ({ ctx, page, errors }) => {
        await ctx.route('**/api/youtube/search?**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ query: 'BTS 콘서트', items: [
          { videoId: 'btsConcert1', title: 'BTS 콘서트 첫 영상', channelTitle: '채널 A', durationSeconds: 215 },
          { videoId: 'btsConcert1', title: 'BTS 콘서트 첫 영상', channelTitle: '채널 A', durationSeconds: 215 },
          { videoId: 'btsConcert2', title: 'BTS 콘서트 둘째 영상', channelTitle: '채널 B', durationSeconds: 190 },
          { videoId: 'btsConcert1', title: 'BTS 콘서트 첫 영상', channelTitle: '채널 A', durationSeconds: 215 }
        ] }) }));
        await ctx.route('**/api/ai-assist/status**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, enabled: false, findEnabled: false }) }));
        await openWritePanel(page);
        await page.locator('#write-tab-find').click();
        await page.locator('#quick-search-input').fill('BTS 콘서트');
        await page.locator('#quick-search-button').click();
        const cards = page.locator('#quick-search-results .quick-search-card');
        await cards.first().waitFor({ state: 'visible', timeout: 10000 });
        assert.equal(await cards.count(), 2, width + '·' + lang + ': 같은 영상은 한 줄씩만');
        assert.deepEqual(await cards.evaluateAll((els) => els.map((el) => el.dataset.videoId)), ['btsConcert1', 'btsConcert2'], '처음 나온 차례대로 한 번만');
        assert.deepEqual(errors, [], width + '·' + lang + ': 화면 오류 없음');
      });
    });
  }
});

// #2879: 이름을 바꾼 inbox 트리(BTS)가 트리 고르기에서 BTS로 보인다 — 1280·390, ko·en.
test('#2879 트리 고르기: 이름을 바꾼 inbox(BTS)가 1280·390 ko·en 모두 BTS로 보인다', { skip: SKIP, timeout: 360000 }, async (t) => {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await new Promise((ok) => server.close(ok)); });
  for (const width of [1280, 390]) for (const lang of ['ko', 'en']) {
    await t.test(width + '·' + lang, { timeout: 180000 }, async (st) => {
      const inbox = renamedInboxTree();
      const other = secondTree();
      const { ctx, page, errors } = await openShellState(browser, base, { kind: 'member', screen: 'tree', width, height: width === 390 ? 844 : 900, lang, tree: inbox, extraTrees: [other] });
      try {
        await clickToolbarTreeChoice(page);
        await page.waitForSelector('#tree-popover:not([hidden]) [data-tree-id]', { timeout: 10000 });
        const rows = await page.evaluate(() => [...document.querySelectorAll('#tree-popover [data-tree-id]')].map((b) => ({
          id: b.dataset.treeId,
          name: (b.querySelector('.tree-name')?.textContent || '').trim(),
          count: (b.querySelector('.tree-count')?.textContent || '').trim()
        })));
        const row = rows.find((item) => item.id === inbox.id);
        assert.ok(row, width + '·' + lang + ': BTS 트리 행이 있다');
        assert.equal(row.name, 'BTS', width + '·' + lang + ': 바꾼 이름 그대로');
        assert.equal(row.name.includes('모아둔 순간'), false, '바꾼 inbox 이름을 모아둔 순간으로 덮지 않는다');
        assert.equal(row.count, '1개', '순간 수는 그대로');
        const heading = ((await page.locator('#tree-popover .tree-foot-heading').textContent()) || '').trim();
        assert.equal(heading, 'BTS에서', width + '·' + lang + ': 아래 제목도 바꾼 이름');
        assert.deepEqual(errors, [], width + '·' + lang + ': 화면 오류 없음');
      } finally { await ctx.close(); }
    });
  }
});