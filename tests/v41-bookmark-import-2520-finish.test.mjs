import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// #2520 마무리: 실제 북마크 파일(tests/fixtures/bookmarks/chrome-2520.html)로
// 담는 방식 셋(한 트리·트리당 개수·분류해 여러 트리)을 저장까지 끝까지 돌리고,
// 미리보기 수와 저장 뒤 실제 트리·가지·순간 수가 같은지 본다.
// 픽스처: 새 유튜브 영상 250개(폴더 4개) + 이미 담은 3개 + 유튜브 아닌 북마크 + 같은 영상 중복 2개.
// 200개 상한: 한 번에 200개까지만 고르지만 나눠 담기로 250개를 모두 담는다(분류안은 전체 250 기준).
// AI 실패(500) mock: 폴더→트리·채널→가지 규칙 묶음으로 이어 담는다. LT_BOOKMARK_IMPORT_REQUIRE=1 일 때 실행한다.
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import {
  readBookmarkVideos, folderGroups, buildBookmarkGroups, existingVideoTrees, defaultPicked,
} from '../public/v41/bookmark-import.mjs';

const REQUIRE = process.env.LT_BOOKMARK_IMPORT_REQUIRE === '1';
const SHOT = process.env.LT_BOOKMARK_2520_SHOT_DIR || '';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀';

const FIXTURE = fileURLToPath(new URL('./fixtures/bookmarks/chrome-2520.html', import.meta.url));
const IMG = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#4a4458"/><circle cx="160" cy="90" r="34" fill="#8a7fb8"/></svg>';
const SIZES = [[1440, 900], [390, 844]];
const vid = (n) => `LT2520${String(n).padStart(5, '0')}`;
const EXISTING = [9001, 9002, 9003];
const FOLDERS = [
  { name: '북마크바 › 직캠 모음', from: 1, to: 63 },
  { name: '북마크바 › 음악 방송', from: 64, to: 126 },
  { name: '북마크바 › 콘서트 연습', from: 127, to: 188 },
  { name: '북마크바 › 인터뷰', from: 189, to: 250 },
];
const parityCounts = (from, to) => {
  // 가지는 처음 나온 채널부터 쌓인다(번호가 오름차순이라 시작 번호의 채널이 먼저 온다).
  const byParity = [0, 0];
  for (let n = from; n <= to; n += 1) byParity[n % 2] += 1;
  const first = from % 2;
  const label = (p) => `시험 채널 ${p ? '갑' : '을'} · ${byParity[p]}개`;
  return [label(first), label(1 - first)];
};
const parityTitles = (from, to) => {
  const groups = [[], []];
  for (let n = from; n <= to; n += 1) groups[n % 2].push(`시험 영상 ${n}`);
  return [...groups[from % 2], ...groups[1 - (from % 2)]];
};

test('#2520 픽스처 파일: 영상 253개(새 250+이미 담은 3)·폴더 4개·비영상과 중복을 센다', () => {
  const result = readBookmarkVideos(readFileSync(FIXTURE, 'utf8'), { now: new Date('2026-12-12T00:00:00Z') });
  assert.equal(result.ok, true);
  assert.equal(result.videos.length, 253);
  assert.equal(result.playlistCount, 1);
  assert.equal(result.channelCount, 1);
  assert.equal(result.duplicateCount, 2);
  assert.equal(result.bookmarkCount, 261);
  assert.deepEqual(folderGroups(result.videos).map((g) => [g.label, g.videos.length]), [
    ['북마크바 › 직캠 모음', 64],
    ['북마크바 › 음악 방송', 63],
    ['북마크바 › 콘서트 연습', 63],
    ['북마크바 › 인터뷰', 63],
  ]);
  const trees = [{ title: '시험 트리', moments: EXISTING.map((n) => ({ url: `https://www.youtube.com/watch?v=${vid(n)}` })) }];
  const existing = existingVideoTrees(result.videos, trees);
  assert.equal(existing.size, 3);
  const byId = new Map(result.videos.map((v) => [v.id, v.videoId]));
  assert.deepEqual([...existing.keys()].map((id) => byId.get(id)).sort(), EXISTING.map(vid).sort());
  assert.equal(defaultPicked(result.videos, existing, 200).length, 200);
  const fresh = result.videos.filter((v) => !existing.has(v.id));
  assert.equal(fresh.length, 250);
  const single = buildBookmarkGroups(fresh, { mode: 'single' });
  assert.deepEqual(single.trees.map((t) => t.branches.flatMap((b) => b.keys).length), [250]);
  const count = buildBookmarkGroups(fresh, { mode: 'count', perTree: 50 });
  assert.deepEqual(count.trees.map((t) => [t.name, t.branches[0].keys.length]), [
    ['가져온 북마크 1', 50], ['가져온 북마크 2', 50], ['가져온 북마크 3', 50], ['가져온 북마크 4', 50], ['가져온 북마크 5', 50],
  ]);
  const folder = buildBookmarkGroups(fresh, {
    mode: 'folder', channelOf: (v) => (Number(v.videoId.slice(6)) % 2 ? '시험 채널 갑' : '시험 채널 을'),
  });
  assert.deepEqual(folder.trees.map((t) => [t.name, t.branches.map((b) => b.keys.length)]), [
    ['북마크바 › 직캠 모음', [32, 31]],
    ['북마크바 › 음악 방송', [32, 31]],
    ['북마크바 › 콘서트 연습', [31, 31]],
    ['북마크바 › 인터뷰', [31, 31]],
  ]);
});

// 이미 담은 영상 3개가 든 시험 트리 — 미리보기에서 '이미 담은 것 3개'가 된다.
function fixtureTrees() {
  let tree = createTree({ subject: '시험 트리', title: '이미 담은 시험 영상 9001', note: '', date: '2024-03-01', url: `https://www.youtube.com/watch?v=${vid(9001)}` }, '2024-03-01T00:00:00Z');
  tree = addMoment(tree, { title: '이미 담은 시험 영상 9002', note: '', date: '2024-03-02', url: `https://www.youtube.com/watch?v=${vid(9002)}` }, tree.moments[0].id, '2024-03-02T00:00:01Z');
  tree = addMoment(tree, { title: '이미 담은 시험 영상 9003', note: '', date: '2024-03-03', url: `https://www.youtube.com/watch?v=${vid(9003)}` }, tree.moments[0].id, '2024-03-03T00:00:01Z');
  return [tree];
}

async function openContext(browser, { width, height }) {
  const ctx = await browser.newContext({ locale: 'ko-KR',
    viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width < 600, isMobile: width < 600,
  });
  const seen = { requests: [], puts: [] };
  let storedTrees = fixtureTrees();
  await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
  await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: IMG }));
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/youtube/oembed**', (r) => {
    const id = new URL(r.request().url()).searchParams.get('v') || '';
    const n = Number(id.slice(6)) || 0;
    const channel = EXISTING.includes(n) ? '시험 채널 갑' : (n % 2 ? '시험 채널 갑' : '시험 채널 을');
    const title = EXISTING.includes(n) ? `이미 담은 시험 영상 ${n}` : `시험 영상 ${n}`;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: id, title, authorName: channel, thumbnailUrl: '' }) });
  });
  let revision = 1;
  await ctx.route('**/api/workspace**', (r) => {
    if (r.request().method() === 'GET') {
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: storedTrees, prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-12T09:00:00.000Z' }) });
    }
    const body = JSON.parse(r.request().postData() || '{}');
    seen.puts.push(body);
    if (Array.isArray(body?.state?.trees)) storedTrees = body.state.trees;
    revision += 1;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, savedAt: '2026-12-12T09:00:00.000Z' }) });
  });
  const page = await ctx.newPage();
  page.on('request', (request) => { seen.requests.push({ url: request.url(), method: request.method(), body: request.postData() || '' }); });
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  return { ctx, page, seen, errors };
}

async function openBookmark(page, origin) {
  await page.goto(`${origin}/v41/?account=1#shelf`, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  if (await page.locator('#write-menu').isVisible()) await page.click('#write-menu'); else await page.click('#mobile-add');
  await page.waitForFunction(() => document.getElementById('write-panel')?.open === true, null, { timeout: 10000 });
  await page.click('#bookmark-import-open');
  await page.waitForSelector('.lt-assist-panel .bmi-guide', { timeout: 10000 });
  await page.setInputFiles('#bookmark-import-panel input[type=file]', FIXTURE);
  await page.waitForFunction(() => document.querySelectorAll('#bookmark-import-panel .bmi-item').length === 250, null, { timeout: 20000 });
  const summary = await page.locator('.bmi-summary').textContent();
  assert.equal(summary, '영상 253개, 폴더 4개, 이미 담은 것 3개');
  assert.equal(await page.locator('#bookmark-import-panel .bmi-item input:checked').count(), 200);
  assert.equal(await page.locator('.bmi-save').textContent(), '확인 · 200개 담기');
  assert.match(await page.locator('.bmi-limit').textContent(), /새 영상이 250개예요/);
}

const groupCards = (page) => page.evaluate(() => [...document.querySelectorAll('#bookmark-import-panel .bmi-group-card')].map((card) => ({
  name: card.querySelector('.bmi-group-name')?.value || '',
  count: card.querySelector('.bmi-group-count')?.textContent || '',
  branches: [...card.querySelectorAll('.bmi-branch-lines li')].map((li) => li.textContent),
})));

const ltTrees = (page) => page.evaluate(() => (window.LT41?.trees || []).map((tree) => ({
  title: tree.title || tree.subject || '',
  moments: (tree.moments || []).map((m) => ({ id: m.id, parentId: m.parentId ?? null, url: m.url || '', title: m.title || '' })),
})));

const videoIdOf = (url) => (String(url).match(/(?:v=|\/)([A-Za-z0-9_-]{11})/) || [])[1] || '';

function assertAllFreshOnce(trees) {
  const counts = new Map();
  for (const tree of trees) for (const m of tree.moments) {
    const id = videoIdOf(m.url);
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  }
  for (let n = 1; n <= 250; n += 1) assert.equal(counts.get(vid(n)), 1, `새 영상 ${n} 한 번만 담긴다`);
  for (const n of EXISTING) assert.equal(counts.get(vid(n)), 1, `이미 담은 영상 ${n}은 중복으로 담기지 않는다`);
}

function assertLinearChain(tree, label) {
  assert.ok(tree.moments.length > 0, `${label}: 순간이 있다`);
  assert.equal(tree.moments[0].parentId, null, `${label}: 첫 순간은 뿌리`);
  for (let i = 1; i < tree.moments.length; i += 1) {
    assert.equal(tree.moments[i].parentId, tree.moments[i - 1].id, `${label}: ${i}번째 순간은 앞 순간에 잇는다`);
  }
}

function assertBranchChains(tree, expectedTitles, label) {
  assert.deepEqual(tree.moments.map((m) => m.title), expectedTitles, `${label}: 가지 차례가 미리보기와 같다`);
  assert.equal(tree.moments[0].parentId, null, `${label}: 첫 순간은 뿌리`);
  // 가지 안에서는 앞 순간에, 다른 가지의 첫 순간은 트리 뿌리에 잇는다(뒤에 이어 담아도 같은 가지의 마지막에 잇는다).
  const lastOfParity = new Map();
  expectedTitles.forEach((title, i) => {
    const parity = Number(title.match(/(\d+)$/)[1]) % 2;
    if (i > 0) {
      const prev = lastOfParity.get(parity);
      const expectedParent = prev === undefined ? tree.moments[0].id : tree.moments[prev].id;
      assert.equal(tree.moments[i].parentId, expectedParent, `${label}: ${i}번째 순간의 부모`);
    }
    lastOfParity.set(parity, i);
  });
}

async function shot(page, name) {
  if (!SHOT) return;
  mkdirSync(SHOT, { recursive: true });
  await page.screenshot({ path: path.join(SHOT, name) });
}
async function scrollTo(page, selector) {
  await page.evaluate((sel) => document.querySelector(sel)?.scrollIntoView({ block: 'start' }), selector).catch(() => {});
}
async function closeAndShotShelf(page, name) {
  await page.locator('#bookmark-import-panel .bmi-done-actions button:last-child').click();
  await page.waitForFunction(() => !document.getElementById('bookmark-import-panel')?.open, null, { timeout: 10000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
  await shot(page, name);
}
async function continueRemaining(page) {
  await page.locator('#bookmark-import-panel .bmi-done-actions button', { hasText: '남은 50개 이어서 고르기' }).click();
  await page.waitForFunction(() => [...document.querySelectorAll('#bookmark-import-panel .bmi-item input')]
    .filter((el) => el.checked).length === 50, null, { timeout: 15000 });
  assert.equal(await page.locator('.bmi-save').textContent(), '확인 · 50개 담기');
}
async function waitDone(page, expectedTitle) {
  await page.waitForFunction(() => {
    const el = document.querySelector('#bookmark-import-panel .bmi-done');
    return el && !el.hidden;
  }, null, { timeout: 180000 });
  assert.equal(await page.locator('.bmi-done-title').textContent(), expectedTitle);
}

const browserSkip = () => (skip || !REQUIRE ? skip || 'LT_BOOKMARK_IMPORT_REQUIRE=1 일 때 실행' : false);

test('#2520 방식1 분류 없이 한 트리: 200개+50개 저장까지 미리보기와 실제 수가 맞는다(1440·390 밤)', { skip: browserSkip(), timeout: 900000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of SIZES) {
      const { ctx, page, seen, errors } = await openContext(browser, { width, height });
      await openBookmark(page, origin);
      assert.equal(await page.locator('#bookmark-import-tree option:checked').textContent(), '시험 트리');
      await scrollTo(page, '.bmi-mode');
      await shot(page, `single-preview-${width}-night.png`);
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 200개를 ‘시험 트리’에 담았어요');
      let trees = await ltTrees(page);
      assert.equal(trees.length, 1);
      assert.equal(trees[0].moments.length, 203, '저장 뒤 3+200개');
      assert.equal(seen.puts.at(-1)?.state?.trees?.[0]?.moments?.length, 203, '서버로 간 마지막 저장도 203개');
      await scrollTo(page, '.bmi-done-title');
      await shot(page, `single-done-${width}-night.png`);
      await continueRemaining(page);
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 50개를 ‘시험 트리’에 담았어요');
      trees = await ltTrees(page);
      assert.equal(trees[0].moments.length, 253, '새 250 + 이미 담은 3');
      assertAllFreshOnce(trees);
      await closeAndShotShelf(page, `single-shelf-${width}-night.png`);
      const dump = JSON.stringify(seen.requests.filter((r) => r.url.includes('/api/')));
      assert.ok(!dump.includes('NETSCAPE') && !dump.includes('example.org'), '북마크 파일과 비유튜브 주소는 서버로 가지 않는다');
      assert.deepEqual(errors, [], '화면 오류 없음');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#2520 방식2 개수만 정해 나눠 담기: 트리당 50개로 200개+50개를 다 담는다(1440·390 밤)', { skip: browserSkip(), timeout: 900000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of SIZES) {
      const { ctx, page, seen, errors } = await openContext(browser, { width, height });
      await openBookmark(page, origin);
      await page.check('.bmi-mode [data-mode=count]');
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 4, null, { timeout: 15000 });
      await page.locator('.bmi-per-tree-input').fill('100');
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 2, null, { timeout: 15000 });
      await page.locator('.bmi-per-tree-input').fill('50');
      await page.keyboard.press('Tab');
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 4, null, { timeout: 15000 });
      assert.deepEqual(await groupCards(page), [1, 2, 3, 4].map((i) => ({
        name: `가져온 북마크 ${i}`, count: '50개', branches: [`가져온 북마크 ${i} · 50개`],
      })), '미리보기: 트리 4개 × 50개');
      await scrollTo(page, '.bmi-groups-editor');
      await shot(page, `count-preview-${width}-night.png`);
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 200개를 4개 트리에 담았어요');
      let trees = await ltTrees(page);
      assert.equal(trees.length, 5, '기존 1개 + 새 4개');
      assert.deepEqual(trees.slice(1).map((tree) => [tree.title, tree.moments.length]), [
        ['가져온 북마크 1', 50], ['가져온 북마크 2', 50], ['가져온 북마크 3', 50], ['가져온 북마크 4', 50],
      ]);
      for (const tree of trees.slice(1)) assertLinearChain(tree, tree.title);
      assert.equal(seen.puts.at(-1)?.state?.trees?.reduce((sum, tree) => sum + tree.moments.length, 0), 203);
      await scrollTo(page, '.bmi-done-title');
      await shot(page, `count-done-${width}-night.png`);
      await continueRemaining(page);
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 1, null, { timeout: 15000 });
      await page.waitForFunction(() => {
        const lines = [...document.querySelectorAll('.bmi-branch-lines li')].map((el) => el.textContent);
        return lines.length > 0 && lines.every((text) => !text.includes('채널 확인 중'));
      }, null, { timeout: 60000 });
      assert.deepEqual(await groupCards(page), [{ name: '가져온 북마크', count: '50개', branches: ['가져온 북마크 · 50개'] }]);
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 50개를 1개 트리에 담았어요');
      trees = await ltTrees(page);
      assert.equal(trees.length, 6, '나머지 50개는 새 트리 하나');
      assert.equal(trees.at(-1).moments.length, 50);
      assertLinearChain(trees.at(-1), '가져온 북마크');
      assertAllFreshOnce(trees);
      await closeAndShotShelf(page, `count-shelf-${width}-night.png`);
      assert.deepEqual(errors, [], '화면 오류 없음');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#2880 import_sort 입구 없음: 규칙 묶음으로 네 트리에 나눠 250개를 담고 가지 모양이 맞는다(1440·390 밤)', { skip: browserSkip(), timeout: 900000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of SIZES) {
      const { ctx, page, seen, errors } = await openContext(browser, { width, height });
      let calls = 0;
      await ctx.route('**/api/ai-assist/import-sort', route => { calls += 1; return route.fulfill({ status: 503, json: { error: { code: 'assist_off', message: 'AI 도우미는 지금 켜져 있지 않아요.' } } }); });
      await openBookmark(page, origin);
      await page.check('.bmi-mode [data-mode=folder]');
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 4, null, { timeout: 15000 });
      assert.deepEqual((await groupCards(page)).map((c) => c.name), FOLDERS.map((f) => f.name), '규칙 묶음은 폴더별 트리');
      // #2880: import_sort(북마크 가져오기 정리) 입구가 없다 — AI 분류 단추·안내 자리 없이 규칙 묶음만 쓴다.
      assert.equal(await page.getByRole('button', { name: 'AI로 분류하고 태그 제안 받기' }).count(), 0, 'AI 분류 단추가 없다');
      assert.equal(await page.locator('.bmi-mode .bmi-status').count(), 0, 'AI 분류 안내 자리가 없다');
      assert.equal(calls, 0, 'import_sort를 부르지 않는다');
      const expectedRound1 = [
        { name: FOLDERS[0].name, count: '63개', branches: parityCounts(1, 63) },
        { name: FOLDERS[1].name, count: '63개', branches: parityCounts(64, 126) },
        { name: FOLDERS[2].name, count: '62개', branches: parityCounts(127, 188) },
        { name: FOLDERS[3].name, count: '12개', branches: parityCounts(189, 200) },
      ];
      await page.waitForFunction((want) => {
        const cards = [...document.querySelectorAll('.bmi-group-card')];
        return cards.length === want.length && cards.every((card, i) =>
          card.querySelector('.bmi-group-count')?.textContent === want[i].count);
      }, expectedRound1, { timeout: 15000 });
      await page.waitForFunction(() => {
        const lines = [...document.querySelectorAll('.bmi-branch-lines li')].map((el) => el.textContent);
        return lines.length > 0 && lines.every((text) => !text.includes('채널 확인 중'));
      }, null, { timeout: 60000 });
      assert.deepEqual(await groupCards(page), expectedRound1, '규칙 미리보기 트리·가지·순간 수');
      assert.equal(await page.locator('.bmi-tags').count(), 0, 'AI 태그 제안 줄이 없다');
      await scrollTo(page, '.bmi-groups-editor');
      await shot(page, `folder-ai-preview-${width}-night.png`);
      assert.equal(seen.puts.length, 0, '저장 전에는 서버에 쓰지 않는다');
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 200개를 4개 트리에 담았어요');
      let trees = await ltTrees(page);
      assert.equal(trees.length, 5, '기존 1개 + 분류 트리 4개');
      assert.deepEqual(trees.slice(1).map((tree) => [tree.title, tree.moments.length]), [
        [FOLDERS[0].name, 63], [FOLDERS[1].name, 63], [FOLDERS[2].name, 62], [FOLDERS[3].name, 12],
      ]);
      assertBranchChains(trees[1], parityTitles(1, 63), FOLDERS[0].name);
      assertBranchChains(trees[4], parityTitles(189, 200), FOLDERS[3].name);
      await scrollTo(page, '.bmi-done-title');
      await shot(page, `folder-ai-done-${width}-night.png`);
      await continueRemaining(page);
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 1, null, { timeout: 15000 });
      assert.deepEqual(await groupCards(page), [
        { name: FOLDERS[3].name, count: '50개', branches: ['채널 확인 중 · 50개'] },
      ], '남은 50개는 마지막 폴더 트리 몫(제목 조회 상한 뒤라 채널 확인 중)');
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 50개를 1개 트리에 담았어요');
      trees = await ltTrees(page);
      assert.equal(trees.length, 5, '남은 50개는 같은 폴더 트리에 잇는다');
      assert.deepEqual(trees.slice(1).map((tree) => tree.moments.length), [63, 63, 62, 62]);
      const expectedTitles = [...parityTitles(189, 200), ...Array.from({ length: 50 }, (_, i) => `시험 영상 ${201 + i}`)];
      assert.deepEqual(trees[4].moments.map((m) => m.title), expectedTitles, '가지 차례: 갑·을 다음 채널 확인 중 가지');
      const restMoments = trees[4].moments.slice(12);
      assert.equal(restMoments[0].parentId, trees[4].moments[0].id, '채널 확인 중 가지 첫 순간은 트리 뿌리에 잇는다');
      for (let i = 1; i < restMoments.length; i += 1) assert.equal(restMoments[i].parentId, restMoments[i - 1].id, '남은 50개는 한 사슬로 잇는다');
      assertAllFreshOnce(trees);
      await closeAndShotShelf(page, `folder-ai-shelf-${width}-night.png`);
      assert.deepEqual(errors, [], '화면 오류 없음');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#2880 import_sort 입구 없음: 규칙 묶음(폴더→트리·채널→가지)으로 골라 담는다(1440·390 밤)', { skip: browserSkip(), timeout: 900000 }, async () => {
  const server = await serve();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of SIZES) {
      const { ctx, page, errors } = await openContext(browser, { width, height });
      let calls = 0;
      await ctx.route('**/api/ai-assist/import-sort', async (route) => {
        calls += 1;
        return route.fulfill({ status: 503, json: { error: { code: 'assist_off' } } });
      });
      await openBookmark(page, origin);
      await page.check('.bmi-mode [data-mode=folder]');
      await page.waitForFunction(() => document.querySelectorAll('.bmi-group-card').length === 4, null, { timeout: 15000 });
      assert.deepEqual((await groupCards(page)).map((c) => c.name), FOLDERS.map((f) => f.name));
      // #2880: import_sort 입구가 없으니 누를 단추도, 부르는 요청도 없다 — 규칙 묶음이 그대로 남는다.
      assert.equal(await page.getByRole('button', { name: 'AI로 분류하고 태그 제안 받기' }).count(), 0, 'AI 분류 단추가 없다');
      assert.equal(await page.locator('.bmi-mode .bmi-status').count(), 0, 'AI 분류 안내 자리가 없다');
      assert.equal(calls, 0, 'import_sort를 부르지 않는다');
      assert.deepEqual((await groupCards(page)).map((c) => c.name), FOLDERS.map((f) => f.name), '규칙 묶음이 그대로 남는다');
      // 전체 고르기 칸은 200개 상한 때문에 일부만 고른 상태라 눌러도 풀리지 않는다 — 폴더 칸을 하나씩 푼다.
      await page.evaluate(() => {
        const boxes = [...document.querySelectorAll('#bookmark-import-panel .bmi-group .bmi-group-head input')];
        for (let i = 0; i < 12; i += 1) {
          const box = boxes.find((b) => b.checked || b.indeterminate);
          if (!box) break;
          box.click();
        }
      });
      await page.waitForFunction(() => [...document.querySelectorAll('#bookmark-import-panel .bmi-item input')]
        .every((el) => !el.checked), null, { timeout: 15000 });
      for (let i = 0; i < 8; i += 1) await page.locator('#bookmark-import-panel .bmi-item input').nth(i).check({ force: true });
      await page.waitForFunction(() => {
        const text = [...document.querySelectorAll('.bmi-branch-lines li')].map((el) => el.textContent).join('|');
        return text.includes('시험 채널 갑 · 4개') && text.includes('시험 채널 을 · 4개');
      }, null, { timeout: 60000 });
      assert.deepEqual(await groupCards(page), [
        { name: FOLDERS[0].name, count: '8개', branches: ['시험 채널 갑 · 4개', '시험 채널 을 · 4개'] },
      ]);
      await scrollTo(page, '.bmi-groups-editor');
      await shot(page, `folder-fallback-preview-${width}-night.png`);
      await page.locator('.bmi-save').click();
      await waitDone(page, '✓ 8개를 1개 트리에 담았어요');
      const trees = await ltTrees(page);
      assert.equal(trees.length, 2, '기존 1개 + 규칙 묶음 트리 1개');
      assert.equal(trees[1].title, FOLDERS[0].name);
      assertBranchChains(trees[1], parityTitles(1, 8), FOLDERS[0].name);
      await scrollTo(page, '.bmi-done-title');
      await shot(page, `folder-fallback-done-${width}-night.png`);
      await closeAndShotShelf(page, `folder-fallback-shelf-${width}-night.png`);
      assert.deepEqual(errors, [], '화면 오류 없음');
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});


