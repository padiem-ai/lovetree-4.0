import { listenOnSafePort } from './helpers/safe-port.mjs';
// #2373: 태그를 붙이면 서버에 남고 새로고침 뒤에도 남는다.
// 화면 사본이 제자리에서 먼저 든 태그(낡은 사본) 뒤에도 두 번째 붙이기가 빼기로 돌지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTree } from '../public/v41/domain.mjs';
import { freezeTreeDeep } from './helpers/freeze-tree.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PUB = path.join(ROOT, 'public');
const TEST_PORT = Number(process.env.LT_TAG_2373_PORT || 0);

let chromium, skip = false;
const REQUIRE = process.env.LT_TAG_2373_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 태그 저장 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 태그 저장 화면 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
const CLOCK = '2026-01-01T00:00:00.000Z';

function baseTree() {
  const tree = createTree({ subject: '별', title: '시험 순간', note: '시험 메모', emotion: '설렘', date: '2026-01-01', url: '' }, CLOCK);
  return { ...tree, openView: 'board', moments: tree.moments.map(m => ({ ...m, x: 100, y: 100, rot: 0 })) };
}

const server = createServer(async (req, res) => {
  const clean = decodeURIComponent((req.url || '/').split('?')[0]);
  for (const file of [path.join(PUB, clean), path.join(PUB, clean, 'index.html')]) {
    if (path.relative(PUB, file).startsWith('..')) continue;
    try {
      if (!(await stat(file)).isFile()) continue;
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
      createReadStream(file).pipe(res); return;
    } catch {}
  }
  res.writeHead(404); res.end('not found');
});

async function openBoard(browser, base, tree, { width, height }) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await context.addInitScript(treeId => {
    localStorage.setItem('lt41.tips.firstTree', '1');
    localStorage.setItem('lt41.discoverAsked', JSON.stringify([treeId]));
    localStorage.setItem('lt41.advanced.member-A', '1');
  }, tree.id);
  const page = await context.newPage();
  page.on('dialog', d => d.accept());
  const problems = [];
  page.on('pageerror', e => problems.push(String(e.message || e)));
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text()); });
  let state = { version: 1, prefs: {}, trees: [structuredClone(tree)] };
  let revision = 1;
  const writes = [];
  await context.route('**/api/account*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }));
  await context.route('**/api/youtube/oembed*', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"title":"가짜 영상"}' }));
  await context.route('**/i.ytimg.com/**', r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#765"/></svg>' }));
  await context.route('**/v41/home.html*', async r => r.fulfill({ response: await r.fetch({ url: `${base}/v41/` }) }));
  await context.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await context.route('**/api/workspace*', r => {
    const request = r.request();
    const u = new URL(request.url());
    if (request.method() === 'PUT' || request.method() === 'PATCH') {
      const body = JSON.parse(request.postData() || '{}');
      writes.push({ method: request.method(), body });
      if (request.method() === 'PUT') state = structuredClone(body.state);
      else {
        const upsert = body.trees?.upsert || [];
        state = { ...state, trees: state.trees.map(t => upsert.find(x => x.id === t.id) || t) };
        for (const t of upsert) if (!state.trees.some(x => x.id === t.id)) state.trees.push(t);
      }
      revision += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, subject: 'member-A' }) });
    }
    const features = u.searchParams.get('features') || '';
    const extra = {};
    if (features.includes('bound-writes')) extra.writeSubjectBound = true;
    if (features.includes('delta-writes')) extra.deltaWrites = true;
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision, subject: 'member-A', savedAt: '2026-11-27T00:00:00.000Z', state, ...extra }) });
  });
  await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
  await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
  await page.evaluate(() => document.querySelector('[data-view="track58-pinboard.html"]')?.click());
  await page.waitForTimeout(2500);
  return { context, page, writes, state: () => state, problems };
}

const kwOf = (doc, momentId) => doc?.trees?.flatMap(t => t.moments || []).find(m => m.id === momentId)?.keywords ?? [];

async function attachTag(page, momentId) {
  let frame = await (await page.$('#view')).contentFrame();
  await frame.click(`.card[data-id="${momentId}"]`);
  await page.waitForTimeout(1200);
  frame = await (await page.$('#view')).contentFrame();
  await frame.click('.lt-tagline-toggle', { force: true });
  await page.waitForTimeout(600);
  frame = await (await page.$('#view')).contentFrame();
  await frame.evaluate(() => {
    const sel = document.querySelector('.lt-tagline-kind');
    if (sel) { sel.value = 'artist'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
  });
  await frame.fill('.lt-tagline-value', '시험', { force: true });
  await frame.click('.lt-tagline-add', { force: true });
  await page.waitForTimeout(600);
  return frame;
}

for (const [width, height, label] of [[390, 844, '휴대폰 390'], [1440, 900, '넓은 화면 1440']]) {
  test(`#2373 화면(${label}): 태그 붙이기 → 저장 → 새로고침 뒤에도 남는다`, { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
    if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
    const tree = baseTree();
    const momentId = tree.moments[0].id;
    await listenOnSafePort(server, '127.0.0.1', { port: TEST_PORT });
    t.after(async () => { server.close(); });
    const base = 'http://127.0.0.1:' + server.address().port;
    const browser = await chromium.launch({ headless: true });
    t.after(async () => { await browser.close(); });
    try {
      const { context, page, writes, state, problems } = await openBoard(browser, base, tree, { width, height });
      try {
        const frame = await attachTag(page, momentId);
        const chips = await frame.evaluate(() => [...document.querySelectorAll('[data-tag-raw]')].map(el => el.dataset.tagRaw));
        assert.deepEqual(chips, ['가수:시험'], '붙인 뒤 칩이 보인다');
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline && writes.length === 0) await page.waitForTimeout(200);
        assert.ok(writes.length > 0, '태그 저장이 서버로 나간다');
        await page.waitForTimeout(1500);
        assert.deepEqual(kwOf(state(), momentId), ['가수:시험'], '서버 상태에 태그가 남는다');
        assert.deepEqual(
          await page.evaluate((mid) => window.LT41?.tree?.moments?.find(m => m.id === mid)?.keywords ?? [], momentId),
          ['가수:시험'], '셸 모델에도 태그가 남는다');
        // 새로고침 뒤에도 남는다
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(treeId => window.LT41?.tree?.id === treeId, tree.id, { timeout: 20000 });
        assert.deepEqual(
          await page.evaluate((mid) => window.LT41?.tree?.moments?.find(m => m.id === mid)?.keywords ?? [], momentId),
          ['가수:시험'], '새로고침 뒤에도 태그가 남는다');
        const fatal = problems.filter(p => !/404|503/.test(p));
        assert.equal(fatal.length, 0, `화면 문제 없음 (${fatal.join(' | ') || '없음'})`);
      } finally {
        await context.close();
      }
    } finally {
      server.close();
    }
  });
}

// #2385: 셸 트리(세션 사본)를 얼린 뒤에도 태그 붙이기·저장 답 처리가 오류 없이 새 객체로 갈아끼운다.
test('#2385 얼린 세션 객체: 태그 붙이기와 저장 답 처리에도 오류 없이 남는다(390·1440)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async (t) => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const tree = baseTree();
  const momentId = tree.moments[0].id;
  await listenOnSafePort(server, '127.0.0.1', { port: TEST_PORT });
  t.after(async () => { server.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); });
  const freezeSrc = freezeTreeDeep.toString();
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const { context, page, writes, state, problems } = await openBoard(browser, base, structuredClone(tree), { width, height });
      try {
        await page.evaluate((src) => { const freezeTreeDeep = eval(`(${src})`); freezeTreeDeep(window.LT41.tree); }, freezeSrc);
        const frame = await attachTag(page, momentId);
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline && writes.length === 0) await page.waitForTimeout(200);
        assert.ok(writes.length > 0, `${width}: 얼린 객체에서도 태그 저장이 나간다`);
        await page.waitForTimeout(1500);
        assert.deepEqual(kwOf(state(), momentId), ['가수:시험'], `${width}: 서버 상태에 태그가 남는다`);
        // 저장 답을 다시 흘려보낸다 — 순간·트리를 새 객체로 갈아끼우는 길을 얼린 채로 탄다.
        await page.evaluate((src) => { const freezeTreeDeep = eval(`(${src})`); freezeTreeDeep(window.LT41.tree); }, freezeSrc);
        let boardFrame = await (await page.$('#view')).contentFrame();
        await boardFrame.evaluate((mid) => {
          window.dispatchEvent(new MessageEvent('message', { origin: location.origin, data: { type: 'lt41-tags-saved', momentId: mid, keywords: ['가수:시험', '무대'], ok: true } }));
        }, momentId);
        await page.waitForTimeout(800);
        const shellKw = await page.evaluate((mid) => window.LT41?.tree?.moments?.find(m => m.id === mid)?.keywords ?? [], momentId);
        assert.deepEqual(shellKw, ['가수:시험', '무대'], `${width}: 저장 답으로 셸 트리가 새 객체로 교체된다`);
        // 그래프 화면에서도 저장 답을 흘려보내도 오류가 없다.
        await page.evaluate(() => { location.hash = '#my/graph'; });
        await page.waitForTimeout(2500);
        let graphFrame = page.frames().find(f => /track60-graph/.test(f.url()));
        assert.ok(graphFrame, `${width}: 그래프 프레임이 열린다`);
        await graphFrame.waitForFunction(() => !!(window.LT41?.tree?.moments?.length || window.parent?.LT41?.tree?.moments?.length), null, { timeout: 20000 });
        await graphFrame.evaluate((src) => { const freezeTreeDeep = eval(`(${src})`); freezeTreeDeep(window.parent?.LT41?.tree || window.LT41?.tree); }, freezeSrc);
        await graphFrame.evaluate((mid) => {
          window.dispatchEvent(new MessageEvent('message', { origin: location.origin, data: { type: 'lt41-tags-saved', momentId: mid, keywords: ['가수:시험', '무대', '직캠'], ok: true } }));
        }, momentId);
        await page.waitForTimeout(800);
        const fatal = problems.filter(p => !/404|503/.test(p));
        assert.equal(fatal.length, 0, `${width}: 얼린 객체 화면 문제 없음 (${fatal.join(' | ') || '없음'})`);
      } finally {
        await context.close();
      }
    }
  } finally {
    server.close();
  }
});
