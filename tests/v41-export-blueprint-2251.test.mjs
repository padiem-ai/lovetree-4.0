// #2251 1단계: 편집 설계도 내보내기(CSV·JSON) — 순수 생성 + 실제 화면 내려받기.
// 화면 시험은 LT_EXPORT_2251_REQUIRE=1 일 때만 실행한다(CI에서는 건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { blueprintMoments, blueprintToCsv, blueprintToJson, blueprintToJsonObject, blueprintFileName, exportBlueprintAvailable, EXPORT_COLUMNS } from '../public/v41/export-blueprint.mjs';
import { clickToolbarTreeChoice } from './helpers/tree-picker-pr3.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_EXPORT_2251_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 설계도 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 설계도 시험을 건너뜀'; }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

// 따옴표·쉼표·줄바꿈을 올바로 읽는 최소 CSV 파서(시험 자료를 엑셀처럼 읽는다).
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  const src = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r') { /* 줄 끝의 \r은 다음 \n과 함께 넘긴다 */ }
    else if (ch === '\n') { row.push(cell); cell = ''; rows.push(row); row = []; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

const TREE = {
  id: 'tree-a', subject: '시험 가수', title: '밤의 트리', coverMomentId: '', inbox: false,
  createdAt: '2026-11-18T00:00:00.000Z', updatedAt: '2026-11-18T00:00:00.000Z',
  moments: [
    {
      id: 'm-a1', parentId: null, links: [], createdAt: '2026-11-18T00:00:00.000Z',
      title: '첫 순간, 쉼표 "인용"', note: '한마디\n둘째 줄', emotion: '설렘', date: '2026-11-18', relation: '',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', startSeconds: 83, endSeconds: 120,
      keywords: ['노래:밤', '감정:설렘']
    },
    {
      id: 'm-a2', parentId: 'm-a1', links: [], createdAt: '2026-11-19T00:00:00.000Z',
      title: '다음 무대', note: '', emotion: '설렘', date: '2026-11-19', relation: '',
      url: 'https://youtu.be/abc123XYZ_-', startSeconds: 45, keywords: []
    },
    {
      id: 'm-a3', parentId: 'm-a1', links: [], createdAt: '2026-11-20T00:00:00.000Z',
      title: '옆 가지', note: '사진으로 남긴 순간', emotion: '위로', date: '2026-11-20', relation: '',
      url: '', keywords: ['사진']
    }
  ]
};

const EMPTY_TREE = {
  id: 'tree-empty', subject: '시험 가수', title: '빈 트리', coverMomentId: '', inbox: false,
  createdAt: '2026-11-18T00:00:00.000Z', updatedAt: '2026-11-18T00:00:00.000Z', moments: []
};

function workspaceOf(tree) {
  return {
    revision: 1, subject: 'trial-subject', writeSubjectBound: true,
    state: { version: 1, prefs: {}, trees: [tree] },
    savedAt: '2026-11-18T00:00:00.000Z'
  };
}

test('#2251 설계도 CSV: BOM·머리글·순서·시각(읽는 꼴+초)·주소·이스케이프', () => {
  const csv = blueprintToCsv(TREE);
  assert.equal(csv.charCodeAt(0), 0xFEFF, '엑셀용 BOM이 맨 앞에 있다');
  const rows = parseCsv(csv);
  assert.deepEqual(rows[0], [...EXPORT_COLUMNS]);
  assert.equal(rows.length, 4, '머리글 + 순간 3줄');
  assert.deepEqual(rows[1], ['1', '첫 순간, 쉼표 "인용"', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s', '1:23', '83', '2:00', '120', '0:37', '37', '한마디\n둘째 줄', '노래:밤; 감정:설렘']);
  assert.deepEqual(rows[2], ['2', '다음 무대', 'https://www.youtube.com/watch?v=abc123XYZ_-&t=45s', '0:45', '45', '', '', '', '', '', '']);
  assert.deepEqual(rows[3], ['3', '옆 가지', '', '0:00', '0', '', '', '', '', '사진으로 남긴 순간', '사진']);
  assert.ok(!/ytimg|썸네일|\.jpg|\.png/.test(csv), '파일에 썸네일·영상 바이트 흔적이 없다');
});

test('#2251 설계도 JSON: 트리 이름·같은 열·가지 구조', () => {
  const obj = blueprintToJsonObject(TREE, '2026-12-16T00:00:00.000Z');
  assert.equal(obj.format, 'lovetree-edit-blueprint');
  assert.equal(obj.treeName, '밤의 트리');
  assert.deepEqual(obj.columns, [...EXPORT_COLUMNS]);
  assert.equal(obj.moments.length, 3);
  assert.equal(obj.moments[0].startSeconds, 83);
  assert.equal(obj.moments[0].duration, '0:37');
  assert.equal(obj.moments[1].parentId, 'm-a1');
  assert.equal(obj.moments[1].depth, 1);
  assert.equal(obj.branches.length, 1);
  assert.equal(obj.branches[0].id, 'm-a1');
  assert.deepEqual(obj.branches[0].children.map((c) => c.id), ['m-a2', 'm-a3']);
  const text = blueprintToJson(TREE, '2026-12-16T00:00:00.000Z');
  assert.equal(JSON.parse(text).moments.length, 3);
  assert.ok(!text.includes('ytimg'), 'JSON에도 썸네일 주소가 없다');
});

test('#2251 설계도: 순간 0개 트리는 머리글만, 파일 이름은 안전한 글자로', () => {
  const rows = parseCsv(blueprintToCsv(EMPTY_TREE));
  assert.deepEqual(rows, [[...EXPORT_COLUMNS]]);
  assert.deepEqual(blueprintMoments(EMPTY_TREE), []);
  const obj = blueprintToJsonObject(EMPTY_TREE, '2026-12-16T00:00:00.000Z');
  assert.deepEqual(obj.moments, []);
  assert.deepEqual(obj.branches, []);
  assert.equal(blueprintFileName({ title: 'a/b:c?d*e' }, 'csv'), 'abcde-편집설계도.csv');
  assert.equal(blueprintFileName(EMPTY_TREE, 'json'), '빈 트리-편집설계도.json');
});

test('#2251 설계도 입구 판정: 내 트리(서버·쓰기 가능)에서만 켠다', () => {
  const tree = TREE;
  assert.equal(exportBlueprintAvailable({ source: 'server', owned: true, writable: true, tree }), true);
  assert.equal(exportBlueprintAvailable({ source: 'share', owned: false, writable: false, tree }), false, '공유 화면에서는 끈다');
  assert.equal(exportBlueprintAvailable({ source: 'example', owned: false, writable: false, tree }), false, '예시 화면에서는 끈다');
  assert.equal(exportBlueprintAvailable({ source: 'server', owned: true, writable: false, tree }), false, '읽기 전용에서는 끈다');
  assert.equal(exportBlueprintAvailable({ source: 'server', owned: false, writable: true, tree }), false, '남의 기록에서는 끈다');
  assert.equal(exportBlueprintAvailable({ source: 'server', owned: true, writable: true, tree: null }), false, '선택된 트리가 없으면 끈다');
});

async function openWorkspacePage(browser, base, workspace, { width, height }) {
  const ctx = await browser.newContext({
    viewport: { width, height }, reducedMotion: 'reduce',
    hasTouch: width <= 780, isMobile: width <= 780, acceptDownloads: true
  });
  await ctx.addInitScript((w) => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} }, width);
  await ctx.route('**/api/workspace**', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(workspace)
  }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { throw e; });
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  return { ctx, page };
}

test('#2251 설계도 화면: 390×740·1440×900에서 CSV·JSON 내려받고 빈 트리·남의 화면에서는 단추/파일 없음', { skip: !REQUIRE ? '전용 브라우저 검사에서 실행' : (skip || undefined), timeout: 360000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve(ROOT);
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 740]]) {
      // ── 내 트리: CSV 내려받기 ──
      {
        const { ctx, page } = await openWorkspacePage(browser, base, workspaceOf(TREE), { width, height });
        try {
          await clickToolbarTreeChoice(page);
          await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 10000 });
          const csvBtn = page.locator('[data-tree-action="export-csv"]');
          const jsonBtn = page.locator('[data-tree-action="export-json"]');
          assert.equal(await csvBtn.textContent(), '편집 설계도 CSV', `${width}px: CSV 단추가 보인다`);
          assert.equal(await jsonBtn.textContent(), '편집 설계도 JSON', `${width}px: JSON 단추가 보인다`);
          const [download] = await Promise.all([
            page.waitForEvent('download', { timeout: 15000 }),
            csvBtn.click()
          ]);
          assert.match(download.suggestedFilename(), /-편집설계도\.csv$/, `${width}px: CSV 파일 이름`);
          const filePath = await download.path();
          assert.ok(filePath, `${width}px: 내려받은 파일 경로가 있다`);
          const bytes = await readFile(filePath);
          assert.deepEqual([...bytes.subarray(0, 3)], [0xEF, 0xBB, 0xBF], `${width}px: CSV는 UTF-8 BOM으로 시작한다`);
          const rows = parseCsv(bytes.toString('utf8'));
          assert.deepEqual(rows[0], [...EXPORT_COLUMNS], `${width}px: 머리글`);
          assert.equal(rows.length, 4, `${width}px: 머리글 + 순간 3줄`);
          assert.equal(rows[1][2], 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s', `${width}px: 보기 주소에 시작 시각`);
          assert.deepEqual(rows[1].slice(3, 9), ['1:23', '83', '2:00', '120', '0:37', '37'], `${width}px: 시작·끝·길이 읽는 꼴+초`);
          // ── 내 트리: JSON 내려받기 ──
          await clickToolbarTreeChoice(page);
          await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 10000 });
          const [jDownload] = await Promise.all([
            page.waitForEvent('download', { timeout: 15000 }),
            page.locator('[data-tree-action="export-json"]').click()
          ]);
          assert.match(jDownload.suggestedFilename(), /-편집설계도\.json$/, `${width}px: JSON 파일 이름`);
          const json = JSON.parse(await readFile(await jDownload.path(), 'utf8'));
          assert.equal(json.treeName, '밤의 트리', `${width}px: JSON 트리 이름`);
          assert.equal(json.moments.length, 3, `${width}px: JSON 순간 수`);
          assert.equal(json.branches[0].children.length, 2, `${width}px: JSON 가지 구조`);
        } finally { await ctx.close(); }
      }
      // ── 순간 0개 트리: 단추는 있으나 누르면 안내만, 파일은 없음 ──
      {
        const { ctx, page } = await openWorkspacePage(browser, base, workspaceOf(EMPTY_TREE), { width, height });
        try {
          await clickToolbarTreeChoice(page);
          await page.waitForSelector('#tree-popover:not([hidden])', { timeout: 10000 });
          const [outcome] = await Promise.all([
            page.waitForEvent('download', { timeout: 2500 }).then(() => 'downloaded').catch(() => 'none'),
            page.locator('[data-tree-action="export-csv"]').click()
          ]);
          assert.equal(outcome, 'none', `${width}px: 순간이 없으면 파일이 내려가지 않는다`);
          await page.waitForFunction(() => /내보낼 순간이 아직 없어요/.test(document.getElementById('toast')?.textContent || ''), null, { timeout: 10000 });
        } finally { await ctx.close(); }
      }
    }
    // ── 남의 화면(예시 자료): 단추 자체가 없다 ──
    {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', acceptDownloads: true });
      try {
        const page = await ctx.newPage();
        await page.route('**/api/**', (r) => r.abort());
        await page.goto(base + '/v41/', { waitUntil: 'load', timeout: 60000 });
        await page.waitForFunction(() => !!window.LT41, null, { timeout: 20000 }).catch(() => {});
        await page.waitForTimeout(1500);
        const state = await page.evaluate(() => ({
          exportButtons: document.querySelectorAll('[data-tree-action="export-csv"], [data-tree-action="export-json"]').length,
          choiceTag: document.querySelector('iframe#view')?.contentDocument?.querySelector('.lt-toolbar-tree-choice')?.tagName || null
        }));
        assert.equal(state.exportButtons, 0, '예시(남의) 화면에는 설계도 단추가 없다');
      } finally { await ctx.close(); }
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});
