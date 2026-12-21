import { listenOnSafePort } from './helpers/safe-port.mjs';
// #601 관계 지도 다듬기 — 실행형 시험.
// ① 새 순간 기본 연결(가 결정): 이전 순간을 고르지 않으면 첫 순간이 아니라 가장 최근 순간 다음에 잇는다.
// ② 점 이름표: 자동 제목('youtube.com에서 간직한 순간')이 제목 자리를 차지하지 않고, 썸네일이 붙는다.
// ③ 왼쪽 판 통일(#951 ⑥ 갱신): 두 보기에서 묶음 판+아래 단추 줄이 같이 보이고, 큰 탐색 판은 숨는다.
// ④ 순간 묶음: 데이터에 맞는 묶음(부채꼴 나무는 감정별, 사슬은 월별; 빈 묶음 없음, 한 묶음이면 판을 숨김).
// ⑤ '이어진 선 N개': 지도에 실제 그린 연결 선 수(양 끝이 있는 연결)와 같다.
// 크롬이 없는 곳에서는 브라우저 몫을 건너뛰고, LT_MAP_RELATIONS_REQUIRE=1에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createReadStream, existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flat26, chain10, mixed3x4, lt41Stub } from './helpers/map-shapes.mjs';

globalThis.window = globalThis;
await import('../public/v41/views/network/network-model.js');
const M = globalThis.LT56Model;

const ROOT = path.resolve(process.env.LT_MAP_RELATIONS_ROOT || fileURLToPath(new URL('../public', import.meta.url)));
const REQUIRE = process.env.LT_MAP_RELATIONS_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 지도 관계 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 지도 관계 시험을 건너뜀'; }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
async function serve() {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (path.relative(ROOT, file).startsWith('..')) continue;
      try {
        if (!(await stat(file)).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
        createReadStream(file).pipe(res); return;
      } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return server;
}
// 지도 한 장을 셸 없이 직접 연다(셸이 LT41로 넘기는 문맥을 같은 모양으로 심는다).
async function openMap(base, { width, stub }) {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 852 : 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  await ctx.addInitScript((s) => {
    try { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.boardTheme', 'night'); } catch {}
    window.LT41 = s;
  }, stub);
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e.message || e)));
  await page.goto(`${base}/v41/views/track56-network.html`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  return { ctx, page, errors, browser };
}

// ── ① 기본 연결(가 결정): 도메인 두 벌(서버·클라이언트)이 같은 규칙 ──
test('① quickAdd는 가장 최근 순간 다음에 잇는다(두 벌의 도메인, 서버 포함)', async () => {
  const server = await import('../src/domain.js');
  const web = await import('../public/v41/domain.mjs');
  for (const d of [server, web]) {
    // 순간 3개: a(11-09) ← b(11-11) ← c(11-10) — 만든 순서와 날짜가 다르다.
    const mk = (id, parentId, date, createdAt) => ({ id, parentId, links: [], title: id, note: '', emotion: '설렘', date, relation: '', url: '', createdAt });
    const t = { id: 't1', subject: '윤슬', title: '윤슬, 나의 순간들', coverMomentId: '', coverDesign: '', inbox: true, createdAt: '2026-11-09T09:00:00.000Z', updatedAt: '2026-11-11T09:00:00.000Z', moments: [mk('ma', null, '2026-11-09', '2026-11-09T09:00:00.000Z'), mk('mb', 'ma', '2026-11-11', '2026-11-10T09:00:00.000Z'), mk('mc', 'mb', '2026-11-10', '2026-11-11T09:00:00.000Z')] };
    const state = { version: 1, trees: [t] };
    const r = d.quickAdd(state, { url: 'https://example.com/new' }, '2026-11-12T09:00:00.000Z');
    const added = r.state.trees[0].moments.find(m => m.id === r.momentId);
    assert.equal(added.parentId, 'mb', '날짜가 가장 늦은 b(11-11) 다음에 잇는다 — 첫 순간 a가 아니다');
    assert.doesNotThrow(() => d.validateState(r.state));
    // 이미 저장된 연결은 그대로다(데이터 이주 없음).
    assert.equal(r.state.trees[0].moments.find(m => m.id === 'mc').parentId, 'mb', '기존 연결 유지');
  }
});

// ── ④ 묶음 나누기(모델) ──
test('④ pickGroups: 부채꼴 나무는 감정별, 사슬 나무는 월별 — 빈 묶음 없음, 6벌을 넘지 않음', () => {
  // 부채꼴(평평한 나무, 대표 트리 모양): 감정별.
  const flat = flat26();
  const fan = M.pickGroups(flat.moments, flat.edges);
  assert.ok(fan.length >= 2 && fan.length <= 6, `부채꼴 묶음 개수: ${fan.length}`);
  assert.ok(fan.every(g => g.ids.length > 0), '부채꼴: 빈 묶음 없음');
  assert.ok(fan.some(g => g.name === '설렘'), '부채꼴: 감정 이름');
  // 사슬(깊은 나무): 월별 — 감정이 사슬을 따라 섞여 감정별로는 흩어진다.
  const chain = chain10();
  const month = M.pickGroups(chain.moments, chain.edges);
  assert.ok(month.length >= 1 && month.length <= 6, `사슬 묶음 개수: ${month.length}`);
  assert.ok(month.every(g => g.ids.length > 0), '사슬: 빈 묶음 없음');
  assert.match(month[0].name, /^\d{4}년/, `사슬: 월 이름(${month[0].name})`);
  for (const groups of [fan, month]) {
    const seen = [];
    for (const g of groups) {
      assert.ok(!seen.includes(g.name), '묶음 이름 겹침 없음');
      seen.push(g.name);
      for (const id of g.ids) assert.ok(chain.moments.some(m => m.id === id) || flat.moments.some(m => m.id === id), '묶음의 순간이 트리에 있다');
    }
  }
  assert.equal(fan.flatMap(g => g.ids).length, flat.moments.length, '부채꼴: 모든 순간이 한 묶음에');
  assert.equal(month.flatMap(g => g.ids).length, chain.moments.length, '사슬: 모든 순간이 한 묶음에');
  // 감정이 하나뿐인 부채꼴 나무: 묶음도 하나 — 화면은 이때 판을 숨긴다(아래 브라우저 몫).
  const one = M.pickGroups(flat.moments.map(m => ({ ...m, emotion: '설렘' })), flat.edges);
  assert.equal(one.length, 1);
  assert.equal(one[0].name, '설렘');
});

// ── ② 이름표 제목(모델) ──
test('② labelTitle: 자동 제목은 제목이 아니므로 영상 제목·마음 한마디를 먼저 쓴다', () => {
  assert.equal(M.labelTitle({ title: 'youtube.com에서 간직한 순간', mediaMetadata: { title: '밤새 다시 본 직캠' } }), '밤새 다시 본 직캠');
  assert.equal(M.labelTitle({ title: 'youtube.com에서 간직한 순간', note: '이 장면이 계속 생각난다' }), '이 장면이 계속 생각난다');
  assert.equal(M.labelTitle({ title: 'youtube.com에서 간직한 순간' }), 'youtube.com', '정말 없을 때만 사이트 이름(짧게)');
  assert.equal(M.labelTitle({ title: '내가 쓴 제목' }), '내가 쓴 제목', '직접 쓴 제목은 그대로');
  assert.equal(M.labelTitle({ title: 'youtu.be에서 간직한 순간' }), 'youtu.be');
});

// ── ④ 배치: 감정 묶음으로 그물 배치 ──
test('④ networkLayout(groups): 묶음별 허브와 점 — 유한한 좌표, 묶음 크기는 가장 큰 묶음', () => {
  const shape = mixed3x4();
  const groups = M.emotionGroups(shape.moments);
  const out = M.networkLayout(shape.moments.map((m, i) => ({ id: m.id, first: i === 0 })), { box: { x: 0, y: 0, w: 1200, h: 800 }, dotR: 5, firstR: 20, gap: 8, hubR: 9, groups: groups.map(g => g.ids) });
  assert.equal(out.hubs.length, groups.length, '묶음마다 허브 하나');
  for (const p of Object.values(out.points)) assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
  assert.equal(out.groupSize, Math.max(...groups.map(g => g.ids.length)));
});

// ── 브라우저 몫 ──
test('②③④ 지도 화면: 이름표·썸네일·묶음 판·두 보기 판 일치', { skip: skip && !REQUIRE ? skip : false }, async () => {
  if (skip) throw new Error(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // chain10: 그물 배치가 나오는 깊은 사슬. 첫 순간에 자동 제목·썸네일을 심어 본다.
    const shape = chain10();
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    shape.demo[0].title = 'youtube.com에서 간직한 순간';
    shape.demo[0].mediaMetadata = { title: '밤새 다시 본 직캠' };
    shape.demo[0].image = PNG;
    const { ctx, page, errors, browser } = await openMap(base, { width: 1440, stub: lt41Stub(shape, 'm01') });
    try {
      assert.deepEqual(errors, [], '지도 화면 오류 없음');
      // ② 이름표: 자동 제목 대신 영상 제목이 보인다('youtub…' 버그).
      const first = await page.evaluate(() => window.__lt.labels().find(l => l.id === 'm01') || null);
      assert.ok(first, '첫 순간 이름표');
      assert.ok(first.text.includes('밤새 다시 본 직캠'), `자동 제목 대신 영상 제목: ${first.text}`);
      assert.ok(!/에서 간직한 순간/.test(first.text), '자동 제목 문구가 이름표에 없다');
      // ② 썸네일(#951 ③: 이름표 앞 → 점 자리 원형): 그림이 읽히면 그 순간 점 자리에 작은 원으로 온다.
      await page.waitForFunction(() => (window.__lt.thumbRects?.() || []).length > 0, null, { timeout: 8000 });
      const thumb = await page.evaluate(() => {
        const d = window.__lt.dots().find(x => x.id === 'm01'), r = (window.__lt.thumbRects() || [])[0];
        return r && d ? { dx: Math.round(Math.hypot(r.x + r.w / 2 - d.x, r.y + r.h / 2 - d.y)), d: Math.round(r.w) } : null;
      });
      assert.ok(thumb && thumb.dx <= 2, `그림이 점 자리 가운데에 있다(${JSON.stringify(thumb)})`);
      // ④ 묶음 판: 감정별 행 — 이름·개수가 있고 빈 행이 없다.
      const rows = await page.evaluate(() => [...document.querySelectorAll('.legend-row')].filter(r => !r.hidden).map(r => r.textContent.trim()));
      assert.ok(rows.length >= 2 && rows.length <= 6, `묶음 행 개수: ${rows.length}`);
      assert.ok(rows.every(t => /·\s*\d+개$/.test(t) && !/·\s*0개/.test(t)), `빈 행·이름 없는 행 없음: ${rows.join(' / ')}`);
      // ③ 세 보기에서 묶음 판+아래 단추 줄이 같이 보인다(#951 ⑥: 큰 탐색 판은 숨고 단추 줄이 그 자리를 맡는다).
      for (const view of ['network', 'tag', 'time']) {
        await page.evaluate(v => { document.body.dataset.ltView = v; }, view);
        const vis = await page.evaluate(() => {
          const show = s => { const el = document.querySelector(s); if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && el.getBoundingClientRect().width > 1; };
          const ribBtns = [...document.querySelectorAll('#mobileRibbon button')].map(b => b.textContent.trim());
          return { legend: show('.legend'), ribbon: show('.mobile-ribbon'), controls: show('.controls'), minus: !!document.getElementById('zoomOut'), plus: !!document.getElementById('zoomIn'), reset: ribBtns[ribBtns.length - 1] };
        });
        if (view === 'time') assert.ok(!vis.legend && vis.ribbon && !vis.controls, `${view}: 시간 순은 범례 없이 단추 줄이 보인다`);
        else assert.ok(vis.legend && vis.ribbon && !vis.controls, `${view}: 묶음 판과 단추 줄이 같이 보이고 큰 탐색 판은 숨는다`);
        assert.ok(vis.minus && vis.plus, `${view}: [−][＋] 단추`);
        const rows = await page.evaluate(() => [...document.querySelectorAll('#mobileRibbon button')].map(b => b.textContent.trim()));
        // #2241: 전체 맞춤은 위 도구 줄의 ⤢ 한 곳이 맡는다 — 아래 줄에는 묶음 단추만 있다.
        assert.ok(!rows.includes('전체 맞춤') && vis.reset !== '전체 맞춤', `${view}: 아래 줄에 전체 맞춤이 없다 — 실제 렌더링값 ${JSON.stringify(rows)}`);
      }
    } finally { await ctx.close(); await browser.close(); }

    // ④ 감정이 하나뿐인 부채꼴 나무: 묶음 1개 → 범례 숨김(#951 ⑥ — 단추 줄이 같은 정보를 맡는다).
    {
      const one = flat26();
      one.demo = one.demo.map(m => ({ ...m, emotion: '설렘' }));
      one.moments = one.moments.map(m => ({ ...m, emotion: '설렘' }));
      const { ctx, page, browser } = await openMap(base, { width: 1440, stub: lt41Stub(one, 'm01') });
      try {
        const m = await page.evaluate(() => ({ hidden: document.querySelector('.legend').hidden, rows: [...document.querySelectorAll('.legend-row')].filter(r => getComputedStyle(r).display !== 'none').length, ribbon: getComputedStyle(document.querySelector('.mobile-ribbon')).display !== 'none' }));
        assert.ok(m.hidden && m.rows === 0, '묶음이 한 가지면 범례는 숨는다');
        assert.ok(m.ribbon, '범례가 숨아도 아래 단추 줄은 보인다');
      } finally { await ctx.close(); await browser.close(); }
    }
    // ④ 감정이 두 가지인 부채꼴 나무: 묶음 2개 → 범례가 이름·개수로 보인다(보이는 쪽도 데이터로 확인).
    {
      const two = flat26();
      const emo = (m, i) => ({ ...m, emotion: i % 2 ? '몰입' : '설렘' });
      two.demo = two.demo.map(emo);
      two.moments = two.moments.map(emo);
      const { ctx, page, browser } = await openMap(base, { width: 1440, stub: lt41Stub(two, 'm01') });
      try {
        const rows = await page.evaluate(() => [...document.querySelectorAll('.legend-row')].filter(r => getComputedStyle(r).display !== 'none').map(r => ({ text: r.textContent.trim(), dot: !!r.querySelector('.swatch') })));
        assert.equal(rows.length, 2, '묶음이 두 가지면 범례에 2줄이 보인다');
        assert.ok(rows.every(r => r.text && r.dot), '묶음 행은 색 점과 이름이 든다');
        assert.ok(rows.some(r => r.text.includes('설렘')) && rows.some(r => r.text.includes('몰입')), `감정 이름(${rows.map(r => r.text).join(' / ')})`);
      } finally { await ctx.close(); await browser.close(); }
    }
  } finally { server.close(); }
});

// ── ⑤ '이어진 선 N개' = 지도에 그린 연결 선 수(셸을 통해 지도를 연다 — 버튼은 셸이 심는다) ──
test('⑤ 이어진 선 약속 숫자는 그려진 연결 수와 같다', { skip: skip && !REQUIRE ? skip : false }, async () => {
  if (skip) throw new Error(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const browser = await chromium.launch({ headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
    const page = await context.newPage();
    await page.goto(`${base}/v41/#network`, { waitUntil: 'load' });
    let frame = null;
    for (let i = 0; i < 80 && !frame; i++) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(250); }
    assert.ok(frame, '지도 프레임이 열린다');
    await frame.waitForFunction(() => /\d+/.test(document.getElementById('connection-tool')?.textContent || ''), null, { timeout: 20000 });
    const pill = await frame.evaluate(() => document.getElementById('connection-tool').textContent.trim());
    const drawn = await page.evaluate(() => window.LT41.tree.edges.length);
    assert.match(pill, /이어진 선 \d+개/);
    // #951 ①: 이 글자는 이제 '순간 N · 이어진 선 M개'다 — 연결 수는 '이어진 선' 뒤 숫자만 읽는다.
    const shown = Number(/이어진 선 (\d+)개/.exec(pill)?.[1]);
    assert.equal(shown, drawn, `약속 숫자(${pill}) = 그려진 연결 ${drawn}개`);
    await context.close(); await browser.close();
  } finally { server.close(); }
});

// #1001 (3): 지도의 같은 트리 안 순간 변경(고치기·삭제·연결)은 모델만 갱신하고 화면을 다시 띄우지 않는다 —
// lt41-moments-saved 알림을 받아 지도가 점·선·묶음을 결정적 배치로 같은 자리에 다시 그리고, 고른 순간·보기·
// 배율·열린 상세 판을 그대로 둔다(보드 boardSync·#997 editTree와 같은 방식). 재적재 0.
test('1001b 실행: 지도 순간 변경(고치기·연결·삭제) — 재적재 0·선택/보기/배율/상세 보존', { skip: skip || !REQUIRE ? skip || 'LT_MAP_RELATIONS_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { createTree: makeTree, addMoment: growTree, linkMoments: linkTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { waitForShownScreen: waitShown } = await import('./helpers/visible-frame.mjs');
  let tree = makeTree({ subject: '시험', title: '지도 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  const root = tree.moments[0].id;
  tree = growTree(tree, { title: '둘 순간', note: '둘 마음', emotion: '몰입', date: '2026-11-02', url: '' }, root, '2026-11-02T00:00:00Z');
  const m2 = tree.moments.at(-1).id;
  tree = growTree(tree, { title: '셋 순간', note: '셋 마음', emotion: '그리움', date: '2026-11-03', url: '' }, root, '2026-11-03T00:00:00Z');
  const m3 = tree.moments.at(-1).id;
  tree = growTree(tree, { title: '넷 순간', note: '넷 마음', emotion: '벅참', date: '2026-11-04', url: '' }, m2, '2026-11-04T00:00:00Z');
  const m4 = tree.moments.at(-1).id;
  tree = linkTree(tree, m2, m3);
  const server = await serveApp();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let rev = 1, stored = JSON.parse(JSON.stringify(tree));
    const puts = [];
    await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', r => {
      const req = r.request();
      if (req.method() === 'PUT') { const body = JSON.parse(req.postData() || '{}'); puts.push(1); const ed = body?.state?.trees?.find(t => t.id === tree.id); if (ed) stored = ed; rev += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정' }) }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: [stored], prefs: {} } }) });
    });
    const page = await ctx.newPage();
    const navs = []; let counting = false;
    page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) navs.push(f.url()); });
    page.on('dialog', d => d.accept());
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.locator('.tree-views [data-view="track56-network.html"]').click();
    await waitShown(page, { path: 'track56-network' }, 8000);
    await page.waitForTimeout(1200);
    const frame = page.frames().find(f => /views\/track56-network/.test(f.url()));
    assert.ok(frame, '지도 프레임이 열린다');
    await frame.evaluate(() => { window.__doc1001b = 'alive'; window.__msg1001b = 0; addEventListener('message', e => { if (e.data?.type === 'lt41-moments-saved') window.__msg1001b += 1; }); });
    await frame.evaluate(id => { const n = window.__lt.nodes.find(n => n.id === id); window.__lt.selectMoment(n, true); }, m3);
    await page.waitForTimeout(500);
    const before = await frame.evaluate(() => ({ sel: window.__lt.state.selected?.id, view: window.__lt.state.view, scale: window.__lt.state.scale, nodes: window.__lt.nodes.length, detailOpen: document.querySelector('#detail').classList.contains('open'), detailTitle: document.querySelector('#detailTitle').textContent }));
    assert.equal(before.sel, m3, '셋 순간이 선택된다');
    assert.ok(before.detailOpen, '상세 판이 열린다');
    const openEditor = async (id) => { await frame.evaluate(x => parent.postMessage({ type: 'lt41-write', mode: 'edit', momentId: x }, location.origin), id); await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 }); await page.waitForTimeout(200); };
    const waitPut = async (n) => { const dl = Date.now() + 10000; while (Date.now() < dl && puts.length < n) await page.waitForTimeout(150); };
    counting = true;
    // ① 고치기: 제목 변경 — 선택·보기·배율·상세 판이 그대로이고 상세 제목만 새 값으로 다시 그려진다.
    await openEditor(m3);
    await page.evaluate(() => { const f = document.querySelector('#moment-form'); f.elements.title.value = '지도 고친 제목'; f.elements.title.dispatchEvent(new Event('input', { bubbles: true })); f.requestSubmit(); });
    await waitPut(1); await page.waitForTimeout(1800);
    const afterEdit = await frame.evaluate(() => ({ doc: window.__doc1001b, msg: window.__msg1001b, sel: window.__lt.state.selected?.id, view: window.__lt.state.view, scale: window.__lt.state.scale, nodes: window.__lt.nodes.length, detailOpen: document.querySelector('#detail').classList.contains('open'), detailTitle: document.querySelector('#detailTitle').textContent }));
    assert.equal(afterEdit.doc, 'alive', '고치기 뒤에도 같은 문서다(재적재 없음)');
    assert.ok(afterEdit.msg >= 1, 'lt41-moments-saved 알림이 지도에 도착한다');
    assert.equal(afterEdit.sel, m3, '고른 순간이 그대로다');
    assert.equal(afterEdit.view, before.view, '보기(그물/동심원)가 그대로다');
    assert.ok(Math.abs(afterEdit.scale - before.scale) < 0.01, '배율이 그대로다');
    assert.equal(afterEdit.nodes, before.nodes, '점 개수가 그대로다');
    assert.ok(afterEdit.detailOpen, '열린 상세 판이 그대로다');
    assert.equal(afterEdit.detailTitle, '지도 고친 제목', '상세 판 제목이 새 값으로 다시 그려진다');
    // ② 연결: 재적재 0.
    await openEditor(m3); await page.evaluate(id => { const s = document.querySelector('#related-target'); s.value = id; s.dispatchEvent(new Event('change', {bubbles: true})); document.querySelector('#moment-form').requestSubmit(); }, m4); await waitPut(2); await page.waitForTimeout(1500);
    const afterLink = await frame.evaluate(() => ({ doc: window.__doc1001b, sel: window.__lt.state.selected?.id, msg: window.__msg1001b }));
    assert.equal(afterLink.doc, 'alive', '연결 뒤에도 같은 문서다');
    assert.equal(afterLink.sel, m3, '연결 뒤에도 고른 순간이 그대로다');
    // ③ 삭제: 점이 사라지고 재적재 0.
    await openEditor(m3); await page.click('#delete-moment'); await page.waitForSelector('#lt-confirm[open]', { timeout: 10000 }); await page.click('#lt-confirm-ok'); await waitPut(3); await page.waitForTimeout(1800);
    const afterDelete = await frame.evaluate(() => ({ doc: window.__doc1001b, nodes: window.__lt.nodes.length }));
    assert.equal(afterDelete.doc, 'alive', '삭제 뒤에도 같은 문서다');
    assert.equal(afterDelete.nodes, before.nodes - 1, '점이 하나 줄어든다');
    assert.equal(navs.length, 0, `저장 흐름에서 화면 파일 항해는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

test('#1794 짧은 화면에서 지도 도구 줄이 노드 영역을 덮지 않는다', { skip: REQUIRE ? false : skip || ' LT_MAP_RELATIONS_REQUIRE=1 일 때 실행', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (!file.startsWith(ROOT)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1', { port: 0 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[844, 390], [740, 360]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen: 'map', width, height, theme });
      try {
        const m = await page.evaluate(() => {
          const doc = document.querySelector('#view').contentDocument;
          const ribbon = doc.querySelector('.mobile-ribbon');
          const r = ribbon.getBoundingClientRect();
          return {
            frameH: doc.documentElement.clientHeight,
            top: Math.round(r.top), bottom: Math.round(r.bottom),
            buttons: [...ribbon.querySelectorAll('button')].filter(e => e.getClientRects().length).map(e => { const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })
          };
        });
        assert.ok(m.bottom <= m.frameH * 0.5, `${tag}: 도구 줄이 노드 영역 위에 ${JSON.stringify(m)}`);
        // #2241: 첫 순간 보기·−·＋(셋)는 위 도구 줄로 옮겨 이 줄에는 묶음·전체 맞춤만 남는다(4 → 1).
        assert.ok(m.buttons.length >= 1, `${tag}: 도구 줄 단추가 보임 ${JSON.stringify(m)}`);
        assert.ok(m.buttons.every(b => b.w >= 44 && b.h >= 44), `${tag}: 도구 줄 누름 영역 44px 이상 ${JSON.stringify(m)}`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

test('#1794 후속 짧은 화면에서 노드·이름표·안내 글이 도구 줄과 겹치지 않는다', { skip: REQUIRE ? false : skip || ' LT_MAP_RELATIONS_REQUIRE=1 일 때 실행', timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const server = await createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    for (const file of [path.join(ROOT, clean), path.join(ROOT, clean, 'index.html')]) {
      if (!file.startsWith(ROOT)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1', { port: 0 });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[844, 390], [740, 360]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { ctx, page } = await openShellState(browser, origin, { kind: 'share', screen: 'map', width, height, theme });
      try {
        const m = await page.evaluate(() => {
          const view = document.getElementById('view'), doc = view.contentDocument, w = view.contentWindow;
          const frame = view.getBoundingClientRect();
          const boxOf = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
          const shellCap = boxOf(document.getElementById('lt-visitor-caption'));
          const chrome = [
            boxOf(doc.querySelector('.lt-screen-toolbar')),
            boxOf(doc.querySelector('.mobile-ribbon')),
            shellCap && { l: shellCap.l - frame.left, t: shellCap.t - frame.top, r: shellCap.r - frame.left, b: shellCap.b - frame.top }
          ].filter(Boolean);
          const labels = (w.__lt.labels?.() || []).map(x => x.rect).filter(Boolean);
          const dots = (w.__lt.dots?.() || []).map(d => ({ l: d.x - (d.tr || d.r), t: d.y - (d.tr || d.r), r: d.x + (d.tr || d.r), b: d.y + (d.tr || d.r) }));
          const overlap = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
          const hits = [];
          for (const [kind, items] of [['dot', dots], ['label', labels]]) for (const item of items) for (const c of chrome) {
            const area = overlap(item, c);
            if (area > 0.5) hits.push({ kind, area: Math.round(area), rect: [item.l, item.t, item.r, item.b].map(Math.round) });
          }
          const guide = doc.querySelector('.hero p');
          const guideVisible = !!guide && guide.getClientRects().length > 0 && getComputedStyle(guide).display !== 'none';
          const originLabel = (w.__lt.labels?.() || []).map(x => x.text).find(t => (t || '').includes('여기서 시작')) || '';
          return { hits: hits.slice(0, 10), guideVisible, originLabel, chrome: chrome.map(c => [c.l, c.t, c.r, c.b].map(Math.round)), dots: dots.length, labels: labels.length };
        });
        assert.deepEqual(m.hits, [], `${tag}: 노드·이름표와 도구 줄 겹침 0 ${JSON.stringify(m)}`);
        assert.equal(m.guideVisible, false, `${tag}: 짧은 화면에서 안내 문단을 접는다`);
        assert.equal(m.originLabel.includes('여기서 시작'), false, `${tag}: 시작 이름표 접힘 ${m.originLabel}`);
        assert.ok(m.dots > 0 && m.labels > 0, `${tag}: 노드와 이름표가 그려진다`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// #2509 지도 선 엉킴: 실제로 그린 선(같은 선의 구간은 끝점이 이어진다)끼리의 교차 쌍, 이름표끼리 겹침·이름표가 선/남의 점에 걸림,
// '…'만 남은 이름표 수를 잰다. 고치기 전 실측(1440·390): 예시 40 교차 163·154쌍, 갈래 60 45·51쌍 · '…' 60에서 8·2개.
function branching60() {
  let s = 2509;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const n = 60, ids = Array.from({ length: n }, (_, i) => `m${String(i + 1).padStart(2, '0')}`);
  const parent = ids.map((_, i) => (i === 0 ? null : r() < 0.66 ? ids[i - 1] : ids[Math.max(0, i - 1 - Math.floor(r() * Math.min(8, i)))]));
  const day = i => new Date(Date.UTC(2026, 0, 1) + Math.floor((i / (n - 1)) * 299) * 86400000).toISOString().slice(0, 10);
  const dates = ids.map((_, i) => day(Math.max(0, Math.min(n - 1, i + (r() < 0.2 ? Math.round((r() - 0.5) * n * 0.5) : 0)))));
  const titles = ['첫 무대 직캠', '팬미팅 엔딩', '라이브 클립', '비하인드 컷', '음악방송 1위', '공항 사진', '브이로그', '콘서트 앵콜', '인터뷰 한마디', '연습실 영상'];
  const demo = ids.map((id, i) => ({ id, title: `${titles[i % titles.length]} ${i + 1}`, date: dates[i].replaceAll('-', '.'), emotion: '설렘', memo: '', first: i === 0 }));
  const moments = ids.map((id, i) => ({ id, title: demo[i].title, date: dates[i], emotion: '설렘', note: '', url: '', parentId: parent[i] }));
  return { name: 'branching60', demo, moments, edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: parent[i + 1], to: id, reason: '' })) };
}
async function example40() {
  const { designData } = await import('../public/v41/example.mjs');
  const parentOf = {};
  for (const m of designData.moments) for (const t of [m.next, m.branch]) if (t) parentOf[t] = m.id;
  return {
    name: 'example40', demo: designData.moments,
    moments: designData.moments.map(m => ({ id: m.id, title: m.title, date: String(m.date).replaceAll('.', '-'), emotion: m.emotion, note: m.memo || '', url: '', parentId: parentOf[m.id] || null })),
    edges: designData.moments.flatMap(m => [m.next, m.branch].filter(Boolean).map(to => ({ kind: 'parent', from: m.id, to, reason: m.whyNext || '' })))
  };
}
const MAP_TANGLE = () => {
  const L = window.__lt, chains = [];
  let cur = null, prev = null;
  for (const s of L.edgeSegments()) { if (!cur || s.a !== prev?.b) { cur = []; chains.push(cur); } cur.push(s); prev = s; }
  const hit = (p1, p2, p3, p4) => { const d = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); return d(p3, p4, p1) * d(p3, p4, p2) < 0 && d(p1, p2, p3) * d(p1, p2, p4) < 0; };
  let crossings = 0;
  for (let i = 0; i < chains.length; i++) for (let j = i + 1; j < chains.length; j++) {
    const ends = [chains[i][0].a, chains[i].at(-1).b, chains[j][0].a, chains[j].at(-1).b];
    let crossed = false;
    for (const a of chains[i]) { for (const b of chains[j]) if (hit(a.a, a.b, b.a, b.b)) { const m = { x: (a.a.x + a.b.x) / 2, y: (a.a.y + a.b.y) / 2 }; if (!ends.some(p => Math.hypot(p.x - m.x, p.y - m.y) < 12)) { crossed = true; break; } } if (crossed) break; }
    if (crossed) crossings++;
  }
  const labels = L.labels().filter(l => l?.rect), dots = L.dots(), segs = L.edgeSegments();
  const over = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  const onSeg = (r, s) => { let lo = 0, hi = 1; const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y; for (const [p, q, mn, mx] of [[s.a.x, dx, r.l, r.r], [s.a.y, dy, r.t, r.b]]) { if (!q) { if (p < mn || p > mx) return false; continue; } const t1 = (mn - p) / q, t2 = (mx - p) / q; lo = Math.max(lo, Math.min(t1, t2)); hi = Math.min(hi, Math.max(t1, t2)); if (lo > hi) return false; } return true; };
  let labelOverlap = 0;
  for (let i = 0; i < labels.length; i++) for (let j = i + 1; j < labels.length; j++) if (over(labels[i].rect, labels[j].rect)) labelOverlap++;
  return {
    lines: chains.length, crossings, labels: labels.length, labelOverlap,
    truncated: labels.filter(l => l.truncated || l.text === '…').length,
    // #2546(CTO 검토): 뿌리 이름표는 뿌리 점 옆에 붙이고 바탕 알약이 선을 가리므로 선 겹침 측정에서 뿌리만 뺀다(점 겹침은 그대로 잰다).
    labelOnLine: labels.filter(l => l.id !== L.FIRST.id && segs.some(s => onSeg(l.rect, s))).length,
    labelOnDot: labels.filter(l => dots.some(d => d.id !== l.id && Math.hypot(Math.max(l.rect.l, Math.min(d.x, l.rect.r)) - d.x, Math.max(l.rect.t, Math.min(d.y, l.rect.b)) - d.y) < d.r)).length
  };
};

test('#2509 지도 선 엉킴: 예시 40·갈래 60 × 1440·390에서 그린 선 교차와 이름표 겹침이 줄고, 고른 순간의 길은 묶음을 건너 다 그린다', { skip: skip && !REQUIRE ? skip : false, timeout: 180000 }, async () => {
  if (skip) throw new Error(skip);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    // 네 조합을 다 잰 뒤 한꺼번에 단정한다(실패해도 모든 숫자가 기록에 남는다).
    const rows = [];
    for (const shape of [await example40(), branching60()]) for (const width of [1440, 390]) {
      const { ctx, page, errors, browser } = await openMap(base, { width, stub: lt41Stub(shape, shape.demo[0].id) });
      try {
        await page.waitForTimeout(600);
        const m = await page.evaluate(MAP_TANGLE);
        // 묶음 사이 선을 줄였어도, 순간을 고르면 첫 순간부터 그 순간까지의 길은 묶음을 건너 모두 그린다.
        // 첫 순간에서 가장 멀리 이어진 순간(지나온 길이 가장 긴 순간)을 고른다 — 그 길은 묶음을 여러 번 건넌다.
        const path = await page.evaluate(() => {
          const L = window.__lt, far = L.nodes.filter(n => n.kind === 'moment')
            .map(n => ({ n, len: LT56Model.originPath(n.id, LTDEMO.moments, LTDEMO.edges).length }))
            .sort((x, y) => y.len - x.len)[0].n;
          L.selectMoment(far, true);
          const groups = new Set([...L.state.pathIds].map(id => L.nodes.find(n => n.id === id)?.cluster));
          // 좁은 화면은 예전부터 고른 순간의 묶음에 닿는 선만 그린다(#601) — 그 몫만 기대한다.
          const ids = [...L.state.pathEdges].filter(id => {
            if (!L.state.mobile) return true;
            const e = L.edges.find(x => x.id === id), c = L.state.mobileCluster;
            return L.nodes.find(n => n.id === e.a)?.cluster === c || L.nodes.find(n => n.id === e.b)?.cluster === c;
          });
          return { want: ids.length, ids, groups: groups.size };
        });
        await page.waitForTimeout(400);
        const drawnPath = await page.evaluate(ids => {
          const L = window.__lt, byId = Object.fromEntries(L.edges.map(e => [e.id, e]));
          const w2s = n => ({ x: n.x * L.state.scale + L.state.tx, y: n.y * L.state.scale + L.state.ty });
          const node = id => L.nodes.find(n => n.id === id);
          const chains = [];
          let prev = null;
          for (const seg of L.edgeSegments()) { if (!prev || seg.a !== prev.b) chains.push({ start: seg.a, end: seg.b }); else chains.at(-1).end = seg.b; prev = seg; }
          const at = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1.5;
          return ids.filter(id => { const e = byId[id], a = e && node(e.a), b = e && node(e.b); if (!a || !b) return false; const pa = w2s(a), pb = w2s(b); return chains.some(c => at(c.start, pa) && at(c.end, pb)); }).length;
        }, path.ids);
        const row = { tag: `${shape.name} ${width}`, shape: shape.name, width, ...m, pathWant: path.want, pathGroups: path.groups, pathDrawn: drawnPath, errors };
        console.log(JSON.stringify(row));
        rows.push(row);
      } finally { await ctx.close(); await browser.close(); }
    }
    // 고치기 전(main, 이 시험과 같은 열기 방식 실측): 교차 예시 40 1440 163쌍·390 137쌍, 갈래 60 1440 45쌍·390 37쌍.
    // '…'만 남은 이름표: 예시 40 1·3, 갈래 60 7·7 — 네 조합 합 18. 고친 뒤 실측 교차 0·0·0·0, '…' 0·5·3·10(합 18).
    // 390은 안내 줄이 두 줄로 넘어가(#2509 대표 결정 문구) 지도 상자 위가 한 줄 줄어 '…'가 늘었다 — 안내 줄 전에는 합 14였다.
    // 교차는 조합마다 고치기 전의 1/10 아래로, '…'는 점이 빽빽한 390 지도에서 자리가 흔들려 조합마다 오르내리므로 네 조합 합으로
    // 단정하고, 고치기 전보다 늘지 않는 것(≤ 18)만 지킨다.
    const MAX_CROSS = { 'example40 1440': 2, 'example40 390': 2, 'branching60 1440': 3, 'branching60 390': 3 };
    const cut = rows.reduce((sum, m) => sum + m.truncated, 0);
    assert.ok(cut <= 18, `'…'만 남은 이름표 네 조합 합 ${cut}개 ≤ 고치기 전 18개`);
    for (const m of rows) {
      const maxCross = MAX_CROSS[m.tag];
      assert.ok(m.crossings <= maxCross, `${m.tag}: 그린 선 ${m.lines}개 중 교차 ${m.crossings}쌍 ≤ ${maxCross}`);
      assert.equal(m.labelOverlap, 0, `${m.tag}: 이름표끼리 겹침 0`);
      assert.equal(m.labelOnDot, 0, `${m.tag}: 이름표가 남의 점을 덮지 않음`);
      assert.equal(m.labelOnLine, 0, `${m.tag}: 이름표가 그린 선에 걸리지 않음`);
      assert.ok(m.pathWant >= 1 && m.pathGroups >= 2 && m.pathDrawn === m.pathWant, `${m.tag}: 고른 순간의 길 ${m.pathWant}개(묶음 ${m.pathGroups}개를 지남) 중 그린 선 ${m.pathDrawn}개`);
      assert.deepEqual(m.errors, [], `${m.tag}: 페이지 오류 없음`);
    }
  } finally { server.close(); }
});

// ── #1096 지도 '잇기' — 점을 끌어 다른 순간에 잇거나 옮기고, 선을 눌러 관련 연결을 끊는다(켠 상태에서만) ──
// 실제 셸(저장·알림 길 그대로)에 가짜 워크스페이스 API만 붙여 저장(PUT)·화면 파일 항해(재적재)를 센다. 지도 화면만 직접 여는 '읽기 전용' 시험은 따로 있다.
import { openConnectMap, connectFixtureTree, connectBigTree } from './helpers/map-connect-harness.mjs';
const CONNECT_RUN = { skip: skip || !REQUIRE ? skip || 'LT_MAP_RELATIONS_REQUIRE=1 일 때 실행' : false, timeout: 300000 };
const peekOf = frame => frame.evaluate(() => window.__lt.connect());
const noteText = frame => frame.evaluate(() => document.getElementById('mapConnect').innerText);
const parentOf = (h, id) => h.rec.stored.moments.find(m => m.id === id).parentId;
const linksOf1 = (h, id) => h.rec.stored.moments.find(m => m.id === id).links || [];

test('#1096 ① 잇기 단추는 내 트리에만 있고, 끈 상태의 끌기는 화면 이동만 한다(저장 0회·창 없음)', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'reduce' });
  try {
    const btn = await h.frame.evaluate(() => { const b = document.getElementById('mapConnectBtn'), r = b.getBoundingClientRect(); return { hidden: b.hidden, text: b.textContent, pressed: b.getAttribute('aria-pressed'), h: r.height, w: r.width }; });
    assert.equal(btn.hidden, false, '내 트리 지도에는 잇기 단추가 있다');
    assert.equal(btn.text, '잇기', '단추 글자는 사전(map.connect.toggle)에서 온다');
    assert.equal(btn.pressed, 'false', '처음에는 꺼져 있다');
    const before = await h.frame.evaluate(() => ({ tx: window.__lt.state.tx, ty: window.__lt.state.ty }));
    await h.dragDot(ids.e, ids.b);
    const after = await h.frame.evaluate(() => ({ tx: window.__lt.state.tx, ty: window.__lt.state.ty }));
    assert.ok(Math.hypot(after.tx - before.tx, after.ty - before.ty) > 20, '끈 상태의 끌기는 지도를 옮긴다(화면 이동)');
    await h.tapEdge(ids.d, ids.f);
    await h.page.waitForTimeout(400);
    const peek = await peekOf(h.frame);
    assert.equal(peek.on, false);
    assert.equal(peek.card, null, '끈 상태에서는 선을 눌러도 끊기 창이 뜨지 않는다');
    assert.equal(h.rec.puts.length, 0, '끈 상태에서는 어떤 끌기·누르기도 저장하지 않는다(저장 0회)');
    assert.equal(await h.frame.evaluate(() => document.getElementById('mapConnect').hidden), true, '창 자체가 보이지 않는다');
    // 켰다가 끄면 끌기는 다시 화면 이동이다.
    await h.connectOn();
    await h.frame.locator('#mapConnectBtn').click();
    const off = await h.frame.evaluate(() => ({ on: window.__lt.connect().on, pressed: document.getElementById('mapConnectBtn').getAttribute('aria-pressed'), tx: window.__lt.state.tx }));
    assert.equal(off.on, false); assert.equal(off.pressed, 'false');
    await h.dragDot(ids.c, ids.f);
    assert.notEqual(await h.frame.evaluate(() => window.__lt.state.tx), off.tx, '끈 뒤의 끌기도 화면 이동이다');
    assert.equal(h.rec.puts.length, 0, '켰다 끈 뒤에도 저장 0회');
    assert.deepEqual(h.rec.errors, [], '화면 오류 없음');
  } finally { await h.close(); }
});

test('#1096 ② 켠 상태의 옮기기·잇기·끊기는 각각 저장 1회·다시 불러오기 0회이고, 되돌리기도 저장 1회다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'no-preference' });
  try {
    const stable = () => h.frame.evaluate(() => ({ doc: window.__doc1096, dots: window.__lt.dots().length, view: window.__lt.state.view }));
    const before = await stable();
    const shellMoment = await h.page.evaluate(() => window.LT41.momentId);
    await h.connectOn();
    // 옮기기: e를 b 다음으로(연결 이유 한 줄 포함).
    await h.dragDot(ids.e, ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    assert.equal(h.rec.puts.length, 0, '창이 뜬 것만으로는 저장하지 않는다');
    await h.frame.locator('#mapConnectReason').fill('여기서 이어져요');
    await h.frame.locator('#mapConnectMove').click();
    await h.waitPuts(1);
    assert.equal(h.rec.puts.length, 1, '옮기기는 저장 1회');
    assert.equal(parentOf(h, ids.e), ids.b, 'e의 이전 순간이 b로 바뀐다');
    assert.equal(h.rec.stored.moments.find(m => m.id === ids.e).relation, '여기서 이어져요', '연결 이유가 같은 저장에 실린다');
    // 잇기: c와 f를 관련 연결로.
    await h.dragDot(ids.c, ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    await h.frame.locator('#mapConnectLink').click();
    await h.waitPuts(2);
    assert.equal(h.rec.puts.length, 2, '잇기는 저장 1회(합쳐 2회)');
    assert.ok(linksOf1(h, ids.c).includes(ids.f) && linksOf1(h, ids.f).includes(ids.c), '양쪽에 관련 연결이 생긴다');
    // 끊기: d–f 선을 눌러.
    await h.tapEdge(ids.d, ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden]) #mapConnectUnlink:not([hidden])');
    await h.frame.locator('#mapConnectUnlink').click();
    await h.waitPuts(3);
    assert.equal(h.rec.puts.length, 3, '끊기는 저장 1회(합쳐 3회)');
    assert.ok(!linksOf1(h, ids.d).includes(ids.f) && !linksOf1(h, ids.f).includes(ids.d), '양쪽에서 연결이 사라진다');
    // 되돌리기: 방금 끊은 연결을 다시 잇는다(저장 1회).
    await h.frame.locator('#mapConnectUndo').click();
    await h.waitPuts(4);
    assert.equal(h.rec.puts.length, 4, '되돌리기도 저장 1회');
    assert.ok(linksOf1(h, ids.d).includes(ids.f), '끊었던 연결이 돌아온다');
    const after = await stable();
    assert.equal(after.doc, before.doc, '같은 문서다 — 다시 불러오기 0회');
    assert.equal(after.dots, before.dots, '점 개수 그대로');
    assert.equal(after.view, before.view, '보기 그대로');
    assert.equal(h.rec.navs.length, 0, `화면 파일 항해 0회(실측 ${JSON.stringify(h.rec.navs)})`);
    assert.equal(await h.page.evaluate(() => window.LT41.momentId), shellMoment, '셸의 현재 순간은 바뀌지 않는다(지도에서 잇는 것은 선택을 옮기지 않는다)');
    assert.deepEqual(h.rec.errors, [], '화면 오류 없음');
  } finally { await h.close(); }
});

test('#1096 ③ 고리·시작 순간 옮기기·이미 이은 순간·이어진 길의 선은 막히고 이유를 알려 주며, 셸도 같은 규칙으로 막는다(저장 0회)', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree });
  try {
    await h.connectOn();
    const state = () => h.frame.evaluate(() => ({ move: document.getElementById('mapConnectMove').disabled, link: document.getElementById('mapConnectLink').disabled, text: document.getElementById('mapConnectCard').innerText }));
    // 고리: a를 자기 자손 e 밑으로.
    await h.dragDot(ids.a, ids.e);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    let s = await state();
    assert.equal(s.move, true, '자손 밑으로 옮기기는 막힌다');
    assert.match(s.text, /고리/, '막힌 까닭이 글로 보인다(사전 map.connect.block.cycle)');
    assert.equal(s.link, false, '관련 연결 잇기는 그대로 할 수 있다');
    await h.frame.locator('#mapConnectCancel').click();
    // 시작 순간은 옮길 수 없다.
    await h.dragDot(ids.r, ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    s = await state();
    assert.equal(s.move, true); assert.match(s.text, /시작 순간/);
    await h.frame.locator('#mapConnectCancel').click();
    // 이미 이은 d–f.
    await h.dragDot(ids.d, ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    s = await state();
    assert.equal(s.link, true, '이미 이은 순간끼리 또 잇기는 막힌다'); assert.match(s.text, /이미 관련 연결/);
    await h.frame.locator('#mapConnectCancel').click();
    // 이어진 길의 부모 선은 끊기 단추가 없다.
    await h.tapEdge(ids.a, ids.c);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    const parentLine = await h.frame.evaluate(() => ({ unlinkHidden: document.getElementById('mapConnectUnlink').hidden, moveHidden: document.getElementById('mapConnectMove').hidden, text: document.getElementById('mapConnectCard').innerText }));
    assert.equal(parentLine.unlinkHidden, true, '이어진 길의 선에는 연결 끊기가 없다');
    assert.match(parentLine.text, /이전 순간|옮기기/, '바꾸는 길(옮기기)을 알려 준다');
    await h.frame.locator('#mapConnectCancel').click();
    assert.equal(h.rec.puts.length, 0, '막힌 것·안내만으로는 저장 0회');
    // 셸 쪽 방어: 화면이 막힌 값을 보내도 셸이 같은 규칙으로 되돌려 보낸다.
    const send = (extra) => h.frame.evaluate(({ treeId, extra }) => new Promise(resolve => {
      const id = Math.floor(Math.random() * 1e6) + 1000;
      const on = e => { if (e.data?.type === LT41_MSG.mapConnectResult && e.data.requestId === id) { removeEventListener('message', on); resolve({ ok: e.data.ok, code: e.data.code }); } };
      addEventListener('message', on);
      LT41_postViewMessage({ type: LT41_MSG.mapConnect, requestId: id, treeId, ...extra });
      setTimeout(() => resolve({ timeout: true }), 4000);
    }), { treeId: tree.id, extra });
    assert.deepEqual(await send({ action: 'reparent', momentId: ids.a, targetId: ids.e }), { ok: false, code: 'cycle' }, '셸이 고리를 막는다');
    assert.deepEqual(await send({ action: 'reparent', momentId: ids.r, targetId: ids.b }), { ok: false, code: 'root' }, '셸이 시작 순간 옮기기를 막는다');
    assert.deepEqual(await send({ action: 'link', momentId: ids.d, targetId: ids.f }), { ok: false, code: 'linked' }, '셸이 이중 잇기를 막는다');
    assert.deepEqual(await send({ action: 'link', momentId: ids.d, targetId: ids.d }), { ok: false, code: 'self' }, '셸이 자기 자신 잇기를 막는다');
    assert.deepEqual(await send({ action: 'unlink', momentId: ids.a, targetId: ids.c }), { ok: false, code: 'notfound' }, '이어진 길의 부모 선은 끊기로 끊지 못한다');
    assert.deepEqual(await send({ action: 'reparent', momentId: ids.e, targetId: ids.b, treeId: 'other' }), { ok: false, code: 'readonly' }, '다른 트리 번호는 받지 않는다');
    assert.equal(h.rec.puts.length, 0, '셸이 막은 요청은 저장 0회');
  } finally { await h.close(); }
});

test('#1096 ④ 되돌리기는 옮기기(이전 순간·연결 이유)와 잇기를 원래대로 돌리고, 그 사이 연결이 바뀌었으면 되돌리지 않는다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree });
  try {
    await h.connectOn();
    const originalParent = parentOf(h, ids.e), originalRelation = h.rec.stored.moments.find(m => m.id === ids.e).relation;
    await h.dragDot(ids.e, ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    await h.frame.locator('#mapConnectReason').fill('바꾼 이유');
    await h.frame.locator('#mapConnectMove').click();
    await h.waitPuts(1);
    assert.equal(parentOf(h, ids.e), ids.b);
    await h.frame.locator('#mapConnectUndo').click();
    await h.waitPuts(2);
    assert.equal(parentOf(h, ids.e), originalParent, '이전 순간이 원래대로');
    assert.equal(h.rec.stored.moments.find(m => m.id === ids.e).relation, originalRelation, '연결 이유도 원래대로');
    assert.equal(await h.frame.locator('#mapConnectUndo').isVisible(), false, '되돌린 뒤에는 되돌리기 단추가 다시 보이지 않는다(한 번)');
    // 잇기 되돌리기 → 연결이 없어진다.
    await h.dragDot(ids.c, ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    await h.frame.locator('#mapConnectLink').click();
    await h.waitPuts(3);
    assert.ok(linksOf1(h, ids.c).includes(ids.f));
    // 그 사이 같은 연결이 다른 길로 끊기면 되돌리기는 저장하지 않고 이유를 알린다.
    await h.frame.evaluate(({ treeId, a, b }) => new Promise(resolve => {
      const id = 777001;
      const on = e => { if (e.data?.type === LT41_MSG.mapConnectResult && e.data.requestId === id) { removeEventListener('message', on); resolve(e.data.ok); } };
      addEventListener('message', on);
      LT41_postViewMessage({ type: LT41_MSG.mapConnect, requestId: id, treeId, action: 'unlink', momentId: a, targetId: b });
    }), { treeId: tree.id, a: ids.c, b: ids.f });
    await h.waitPuts(4);
    assert.ok(!linksOf1(h, ids.c).includes(ids.f), '다른 길로 끊었다');
    const putsBefore = h.rec.puts.length;
    await h.frame.locator('#mapConnectUndo').click();
    await h.page.waitForTimeout(600);
    assert.equal(h.rec.puts.length, putsBefore, '이미 바뀐 연결은 되돌리지 않는다(저장 0회)');
    assert.match(await noteText(h.frame), /되돌릴 수 없어요/, '이유를 알려 준다');
  } finally { await h.close(); }
});

test('#1096 ⑤ 방문·공유·예시 같은 읽기 전용 화면에는 잇기 단추가 보이지 않는다', { skip: skip && !REQUIRE ? skip : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const ids = ['m1', 'm2', 'm3', 'm4'];
    const tree = { id: 't1', title: '읽기 시험', subject: '읽기', owned: false, moments: ids.map((id, i) => ({ id, title: '순간 ' + (i + 1), date: '2026-11-' + String(10 + i), emotion: '설렘', note: '', url: '', parentId: i ? ids[i - 1] : null })), edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '' })) };
    const hosts = {
      '내 트리(쓰기 가능, 비교용)': { source: 'server', writable: true, owned: true, visitReadOnly: false, expect: true },
      '방문(visitReadOnly)': { source: 'server', writable: true, owned: false, visitReadOnly: true, expect: false },
      '공유 감상': { source: 'share', writable: false, owned: false, visitReadOnly: false, expect: false },
      '읽기만 되는 서버 기록': { source: 'server', writable: false, owned: false, visitReadOnly: false, expect: false }
    };
    for (const [name, ctxFlags] of Object.entries(hosts)) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const lt41 = { source: ctxFlags.source, writable: ctxFlags.writable, owned: ctxFlags.owned, visitReadOnly: ctxFlags.visitReadOnly, momentId: 'm1', prefs: {}, tree, trees: [] };
      await page.route('**/__host__.html', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>읽기 호스트</title></head><body data-member="in"><script>window.LT41=' + JSON.stringify(lt41) + ';</script><iframe src="/v41/views/track56-network.html" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>' }));
      await page.goto(base + '/__host__.html', { waitUntil: 'load' });
      let frame;
      for (let i = 0; i < 80 && !frame; i += 1) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(100); }
      await frame.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
      await page.waitForTimeout(500);
      const state = await frame.evaluate(() => { const b = document.getElementById('mapConnectBtn'); return { exists: !!b, hidden: b.hidden, shown: b.getClientRects().length > 0, inMenuShown: !!b.closest('.lt-toolbar-menu') && b.getClientRects().length > 0 }; });
      assert.equal(state.exists, true);
      assert.equal(!state.hidden, ctxFlags.expect, `${name} · ${width}: 잇기 단추 hidden=${state.hidden}`);
      if (!ctxFlags.expect) {
        assert.equal(state.shown, false, `${name} · ${width}: 눈에 보이지 않는다`);
        // 끌어도 화면만 움직이고 잇기 창이 뜨지 않는다.
        const dot = await frame.evaluate(() => { const d = window.__lt.dots()[1]; return { x: d.x, y: d.y }; });
        await page.mouse.move(dot.x, dot.y); await page.mouse.down(); await page.mouse.move(dot.x + 60, dot.y + 40, { steps: 6 }); await page.mouse.up();
        assert.equal(await frame.evaluate(() => document.getElementById('mapConnect').hidden), true, `${name} · ${width}: 잇기 창이 뜨지 않는다`);
      }
      await ctx.close();
    }
  } finally { await browser.close(); server.close(); }
});

test('#1096 ⑥ 390: 끌기는 이동이고, 점 누름 → 대상 점 누름으로 옮기기·잇기가 되며 창이 두 점을 가리지 않는다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, width: 390, height: 844, reducedMotion: 'reduce' });
  try {
    // 폰 폭에서는 도구 줄이 접혀 잇기 단추가 ⋯ 메뉴 안에 있다.
    await h.frame.locator('.lt-toolbar-more').click();
    const inMenu = await h.frame.evaluate(() => { const b = document.getElementById('mapConnectBtn'), r = b.getBoundingClientRect(); return { menu: !!b.closest('.lt-toolbar-menu'), h: Math.round(r.height), w: Math.round(r.width) }; });
    assert.equal(inMenu.menu, true); assert.ok(inMenu.h >= 44, `메뉴 안 잇기 단추 높이 ${inMenu.h} ≥ 44`);
    await h.frame.locator('#mapConnectBtn').click();
    await h.frame.waitForFunction(() => window.__lt.connect().on === true);
    assert.equal(await h.frame.evaluate(() => document.querySelector('.lt-toolbar-menu').hidden), true, '고른 뒤 메뉴는 닫힌다');
    // 끌기는 이동.
    const t0 = await h.frame.evaluate(() => window.__lt.state.tx);
    await h.dragDot(ids.e, ids.b);
    assert.notEqual(await h.frame.evaluate(() => window.__lt.state.tx), t0, '390의 끌기는 화면 이동이다');
    assert.equal((await peekOf(h.frame)).card, null); assert.equal(h.rec.puts.length, 0);
    const clear = async (id) => h.frame.evaluate(([x, rect]) => {
      const d = window.__lt.dots().find(q => q.id === x), r = document.getElementById('mapConnect').getBoundingClientRect();
      const rad = (d.tr || d.r) + 2;
      return !(d.x + rad > r.left && d.x - rad < r.right && d.y + rad > r.top && d.y - rad < r.bottom);
    }, [id, null]);
    // 두 번 누르기: 점 → 대상 점(390 안내가 고른 뒤 바로 대상을 누르게 한다).
    await h.tapDot(ids.e);
    await h.frame.waitForSelector('#mapConnectPick:not([hidden])');
    assert.equal((await peekOf(h.frame)).pick.stage, 'chosen');
    const chosen = await h.frame.evaluate(() => { const c = document.getElementById('mapConnectPickCancel'), r = c.getBoundingClientRect(); return { h: r.height, w: r.width, text: document.getElementById('mapConnectPickText').textContent, hereHidden: document.getElementById('mapConnectHere').hidden }; });
    assert.equal(chosen.text, '이을 순간을 누르세요 · 지금 고른 순간: 순간 e');
    assert.equal(chosen.hereHidden, true, '390에서는 여기에 잇기 단추가 없다'); assert.ok(chosen.h >= 44 && chosen.w >= 44, `취소 단추 ${chosen.w}×${chosen.h} ≥ 44`);
    await h.tapDot(ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    assert.equal(await clear(ids.e), true, '창이 시작 점을 가리지 않는다');
    assert.equal(await clear(ids.b), true, '창이 대상 점을 가리지 않는다');
    await h.frame.locator('#mapConnectMove').click();
    await h.waitPuts(1);
    assert.equal(parentOf(h, ids.e), ids.b, '두 번 누르기로 옮겨진다(저장 1회)');
    // 잇기도 같은 길.
    await h.tapDot(ids.c); await h.tapDot(ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    await h.frame.locator('#mapConnectLink').click();
    await h.waitPuts(2);
    assert.ok(linksOf1(h, ids.c).includes(ids.f), '두 번 누르기로 관련 연결이 이어진다(저장 1회)');
    assert.equal(h.rec.puts.length, 2); assert.equal(h.rec.navs.length, 0);
    // 선 누르기로 끊기(390에서도 관련 선은 눌린다).
    await h.tapEdge(ids.c, ids.f);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden]) #mapConnectUnlink:not([hidden])');
    await h.frame.locator('#mapConnectUnlink').click();
    await h.waitPuts(3);
    assert.ok(!linksOf1(h, ids.c).includes(ids.f), '390에서도 선을 눌러 끊을 수 있다');
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

test('#1096 ⑦ 이어진 길·묶음 보기 × 1440·390 × 밤·정원: 창의 누름 44px·글자 대비 4.5:1·가로 넘침 0·점과 썸네일 가림 0', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const measure = frame => frame.evaluate(() => {
    const parse = s => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const p = m[1].split(',').map(x => parseFloat(x)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
    const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const mix = (top, under) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
    const bgOf = el => { const layers = []; for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let base = { r: 128, g: 128, b: 128, a: 1 }; for (const c of layers.reverse()) base = mix(c, base); return base; };
    const ratio = (fg, bg) => { const a = lum(fg) + 0.05, b = lum(bg) + 0.05; return Math.max(a, b) / Math.min(a, b); };
    const dock = document.getElementById('mapConnect'), box = dock.getBoundingClientRect();
    const items = [...dock.querySelectorAll('.map-connect-box:not([hidden]) :is(h3,p,label,button,input)')].filter(e => e.getClientRects().length && !e.closest('[hidden]') && !(e.matches('button') && e.disabled) && (e.textContent.trim() || e.matches('input')));
    const text = items.map(e => { const bg = bgOf(e), fg = mix(parse(getComputedStyle(e).color), bg); return { id: e.id || e.tagName, ratio: Math.round(ratio(fg, bg) * 100) / 100, fs: parseFloat(getComputedStyle(e).fontSize) }; });
    const targets = [...dock.querySelectorAll('.map-connect-box:not([hidden]) :is(button,input)')].filter(e => e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return { id: e.id, w: Math.round(r.width), h: Math.round(r.height) }; });
    const blockers = window.__lt.dots().map(d => ({ l: d.x - (d.tr || d.r), t: d.y - (d.tr || d.r), r: d.x + (d.tr || d.r), b: d.y + (d.tr || d.r) })).concat((window.__lt.thumbRects?.() || []).map(r => ({ l: r.x, t: r.y, r: r.x + r.w, b: r.y + r.h })));
    const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
    const involved = window.__lt.connect();
    const ids = [involved.card?.a, involved.card?.b, involved.pick?.id].filter(Boolean);
    const dots = window.__lt.dots().filter(d => ids.includes(d.id)).map(d => ({ l: d.x - (d.tr || d.r), t: d.y - (d.tr || d.r), r: d.x + (d.tr || d.r), b: d.y + (d.tr || d.r) }));
    const dr = { l: box.left, t: box.top, r: box.right, b: box.bottom };
    return {
      inside: box.left >= -0.5 && box.right <= innerWidth + 0.5 && box.top >= -0.5 && box.bottom <= innerHeight + 0.5,
      overflowX: Math.max(0, document.documentElement.scrollWidth - innerWidth), text, targets,
      involvedCovered: dots.reduce((n, d) => n + area(dr, d), 0), allCovered: blockers.reduce((n, d) => n + area(dr, d), 0), gap: box.height
    };
  });
  const { tree, ids } = connectFixtureTree({ tags: true });
  for (const width of [1440, 390]) for (const theme of ['night', 'garden']) {
    const h = await openConnectMap(chromium, { tree, width, height: width === 390 ? 844 : 900, theme, reducedMotion: 'reduce' });
    try {
      for (const view of ['network', 'tag']) {
        const tag = `${width} ${theme} ${view}`;
        await h.frame.evaluate(v => document.getElementById(v === 'tag' ? 'viewConc' : 'viewNet').click(), view);
        await h.page.waitForTimeout(500);
        assert.equal(await h.frame.evaluate(() => window.__lt.state.view), view, `${tag}: 보기 전환`);
        if (!(await h.frame.evaluate(() => window.__lt.connect().on))) {
          if (width === 390) await h.frame.locator('.lt-toolbar-more').click();
          await h.frame.locator('#mapConnectBtn').click();
          await h.frame.waitForFunction(() => window.__lt.connect().on === true);
        }
        const open = async (kind) => {
          if (kind === 'pair') { if (width === 1440) await h.dragDot(ids.e, ids.b); else { await h.tapDot(ids.e); await h.tapDot(ids.b); } }
          else if (kind === 'cycle') { if (width === 1440) await h.dragDot(ids.a, ids.e); else { await h.tapDot(ids.a); await h.tapDot(ids.e); } }
          else if (kind === 'edge') await h.tapEdge(ids.d, ids.f);
          await h.frame.waitForSelector('#mapConnectCard:not([hidden])', { timeout: 8000 }).catch(async error => { throw new Error(`${tag} ${kind}: 창이 뜨지 않았다 ${JSON.stringify(await peekOf(h.frame))} — ${error.message.split('\n')[0]}`); });
          await h.page.waitForTimeout(150);
        };
        for (const kind of ['pair', 'cycle', 'edge']) {
          await open(kind);
          const m = await measure(h.frame);
          const where = `${tag} ${kind}`;
          assert.equal(m.inside, true, `${where}: 창이 화면 안에 있다`);
          assert.equal(m.overflowX, 0, `${where}: 가로 넘침 0`);
          assert.ok(m.targets.length >= 2 && m.targets.every(t => t.h >= 44 && t.w >= 44), `${where}: 단추·입력 누름 44px 이상 ${JSON.stringify(m.targets)}`);
          assert.ok(m.text.length >= 3 && m.text.every(t => t.ratio >= 4.5), `${where}: 글자 대비 4.5:1 이상 ${JSON.stringify(m.text.filter(t => t.ratio < 4.5))}`);
          assert.ok(m.text.every(t => t.fs >= 13), `${where}: 글자 13px 이상`);
          assert.equal(m.involvedCovered, 0, `${where}: 창이 고른 두 점을 가리지 않는다`);
          assert.equal(m.allCovered, 0, `${where}: 창이 어떤 점·썸네일도 가리지 않는다(점·썸네일 위에 아무것도 올리지 않는다)`);
          await h.frame.locator('#mapConnectCancel').click();
        }
        // 안내 줄(두 번 누르기 중간 단계)과 끝난 뒤 되돌리기 줄도 같은 기준.
        if (width === 390) {
          await h.tapDot(ids.c);
          await h.frame.waitForSelector('#mapConnectPick:not([hidden])');
          const m = await measure(h.frame);
          assert.ok(m.targets.every(t => t.h >= 44 && t.w >= 44) && m.text.every(t => t.ratio >= 4.5) && m.allCovered === 0 && m.inside, `${tag} 고른 뒤 안내: ${JSON.stringify(m)}`);
          await h.frame.locator('#mapConnectPickCancel').click();
        }
        assert.equal(h.rec.puts.length, 0, `${tag}: 열고 닫기만으로는 저장 0회`);
      }
      assert.deepEqual(h.rec.errors, [], `${width} ${theme}: 화면 오류 없음`);
    } finally { await h.close(); }
  }
});

test('#1096 ⑧ 60순간에서 끌기 중에도 프레임이 막히지 않고, 끌어 놓으면 창이 뜬다', CONNECT_RUN, async t => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectBigTree(60);
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'no-preference' });
  try {
    await h.connectOn();
    const a = await h.dot(ids[30]), b = await h.dot(ids[12]);
    assert.equal(await h.frame.evaluate(() => window.__lt.nodes.filter(n => n.kind === 'moment').length), 60);
    await h.frame.evaluate(() => { window.__gaps = []; let last = performance.now(); const tick = now => { window.__gaps.push(now - last); last = now; window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); });
    await h.page.mouse.move(a.x, a.y);
    await h.page.mouse.down();
    for (let i = 1; i <= 90; i += 1) await h.page.mouse.move(a.x + (b.x - a.x) * i / 90, a.y + (b.y - a.y) * i / 90);
    const peek = await peekOf(h.frame);
    await h.page.mouse.up();
    // 프레임 간격은 끌기 구간만 본다. 그리기 비용 측정은 끌어 놓은 뒤(창이 열린 상태 — 끄는 선·고리 겹그림 포함)에 하며, 측정 자체가 끄는 동안을 막지 않게 간격 거두기를 먼저 끝낸다.
    const gaps = await h.frame.evaluate(() => { cancelAnimationFrame(window.__raf); return window.__gaps.slice(2); });
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    const cost = await h.frame.evaluate(() => { const t = []; for (let i = 0; i < 40; i += 1) { const s = performance.now(); window.__lt.draw(); t.push(performance.now() - s); } t.sort((x, y) => x - y); return { p50: t[20], p95: t[38], max: t[39] }; });
    const maxGap = Math.max(...gaps);
    t.diagnostic(`⑧ 끌기 프레임 간격 최대 ${maxGap.toFixed(1)}ms (프레임 ${gaps.length}개), 그리기 한 번 p50 ${cost.p50.toFixed(1)}ms · p95 ${cost.p95.toFixed(1)}ms · max ${cost.max.toFixed(1)}ms`);
    assert.equal(peek.on, true);
    assert.ok(cost.p95 < 40, `그리기 한 번 p95 ${cost.p95.toFixed(1)}ms < 40ms (p50 ${cost.p50.toFixed(1)}, max ${cost.max.toFixed(1)})`);
    // 원래 기준은 '100ms 넘는 막힘 없음'이다(500ms로 잡혀 있던 것을 맞춘다).
    assert.ok(maxGap < 100, `끄는 동안 가장 긴 프레임 간격 ${maxGap.toFixed(0)}ms < 100ms (프레임 ${gaps.length}개)`);
    assert.equal(h.rec.puts.length, 0, '끌기만으로는 저장 0회');
    assert.equal(h.rec.navs.length, 0);
  } finally { await h.close(); }
});

test('#1096 ⑨ 키보드: 점을 고르고(Enter) 다시 Enter로 대상 모드, 방향키로 대상을 골라 Enter로 창을 열고 Esc로 접는다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree });
  try {
    await h.connectOn();
    // 방향키는 점을 옮겨 가며 고른다(상세 판은 열지 않는다). Home에서 시작해 선택이 목표에 닿을 때까지만 누른다(횟수를 세어 맞히지 않는다).
    const walkTo = async (id) => {
      await h.frame.evaluate(() => document.getElementById('stage').focus());
      const total = await h.frame.evaluate(() => window.__lt.nodes.filter(n => n.kind === 'moment').length);
      await h.frame.locator('#stage').press('Home');
      for (let i = 0; i < total; i += 1) {
        if (await h.frame.evaluate(target => window.__lt.state.selected?.id, id) === id) break;
        await h.frame.locator('#stage').press('ArrowRight');
      }
      assert.equal(await h.frame.evaluate(() => window.__lt.state.selected?.id), id, '방향키로 그 점을 골랐다');
    };
    await walkTo(ids.e);
    await h.frame.locator('#stage').press('Enter');
    assert.equal((await peekOf(h.frame)).pick?.stage, 'chosen', 'Enter: 점을 고른다');
    assert.equal(await h.frame.evaluate(() => document.getElementById('detail').classList.contains('open')), false, '켠 동안 Enter는 상세 판을 열지 않는다');
    await h.frame.locator('#mapConnectHere').click();
    assert.equal((await peekOf(h.frame)).pick?.stage, 'target');
    await walkTo(ids.b);
    await h.frame.locator('#stage').press('Enter');
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    assert.equal((await peekOf(h.frame)).card?.b, ids.b, '대상 점에서 Enter: 창이 열린다');
    assert.equal(await h.frame.evaluate(() => document.activeElement?.closest('#mapConnectCard') ? true : false), true, '창이 열리면 초점이 창 안으로 간다');
    await h.page.keyboard.press('Escape');
    await h.frame.evaluate(() => document.getElementById('stage').focus());
    await h.frame.locator('#stage').press('Escape');
    assert.equal((await peekOf(h.frame)).card, null, 'Esc: 창을 접는다');
    assert.equal(h.rec.puts.length, 0, '고르기·접기만으로는 저장 0회');
  } finally { await h.close(); }
});

test('#1096 ⑩ 글·색·모양 규칙: 사전 키(ko·en 모두), --lt-* 변수만, !important·인라인 style 없음, 한글 직접 쓰기 없음', async () => {
  const { readFileSync } = await import('node:fs');
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const js = read('public/v41/views/network/network-connect.js'), css = read('public/v41/views/network/network-connect.css');
  const html = read('public/v41/views/track56-network.html'), shell = read('public/v41/shell/map-connect.mjs');
  const ko = (await import('../public/v41/i18n/ko.mjs')).default, en = (await import('../public/v41/i18n/en.mjs')).default;
  // 동적 접두(map.connect.block.+code·done.+kind·err.+code)는 키가 아니므로 정규식이 잡지 않는다(끝이 점으로 끝나면 안 잡히게 세그먼트 단위로 맞춘다). 접두는 아래에서 코드별로 펼친다.
  const wanted = new Set([...js.matchAll(/tx\('(map\.connect(?:\.[A-Za-z]+)+)'/g)].map(m => m[1]));
  for (const key of ['reparent', 'link', 'unlink']) wanted.add('map.connect.done.' + key);
  for (const key of ['self', 'root', 'cycle', 'linked', 'failed']) wanted.add('map.connect.block.' + key);
  for (const key of ['failed', 'readonly', 'notfound', 'cycle', 'root', 'self', 'linked', 'max', 'reason']) wanted.add('map.connect.err.' + key);
  for (const key of wanted) { assert.ok(ko[key], `ko 사전에 ${key}`); assert.ok(en[key], `en 사전에 ${key}`); }
  const mine = obj => Object.keys(obj).filter(k => k.startsWith('map.connect.')).sort();
  assert.deepEqual(mine(en), mine(ko), '잇기 사전 키는 ko·en이 같다');
  assert.ok(mine(ko).length >= 30);
  // 셸이 돌려주는 코드는 모두 화면 사전에 있다.
  for (const code of [...shell.matchAll(/return '([a-z]+)'/g)].map(m => m[1]).filter(Boolean)) assert.ok(ko['map.connect.err.' + code], `셸 코드 ${code}의 안내 글`);
  // 한글 문자열을 코드에 직접 쓰지 않는다(주석 제외).
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const hangul = /[\uAC00-\uD7A3]/;
  const literals = strip(js).match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || [];
  assert.deepEqual(literals.filter(x => hangul.test(x)), [], 'network-connect.js에 한글 글자를 직접 쓰지 않는다');
  assert.ok(!/!important/.test(css), 'network-connect.css에 !important 없음');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/.test(strip(css)), 'network-connect.css에 색을 직접 쓰지 않는다(--lt-* 변수만)');
  assert.ok(!/blur|backdrop-filter/.test(css + js), '흐림 효과 없음');
  assert.ok(!/\.style\b|setAttribute\('style'|cssText/.test(js), 'network-connect.js가 인라인 style을 쓰지 않는다');
  const dockHtml = html.slice(html.indexOf('id="mapConnect"'), html.indexOf('id="ltViewer"'));
  assert.ok(dockHtml.length > 200 && !/style=/.test(dockHtml), '잇기 창 HTML에 인라인 style 없음');
  assert.ok(!/style=/.test(html.match(/<button[^>]*id="mapConnectBtn"[^>]*>/)[0]), '잇기 단추에 인라인 style 없음');
});

test('#1096 ⑪ 390에서 잇기를 켜면 보이는 점 간격이 44px 이상이 되고, 끄면 원래 자리로 ±1px 안에 돌아온다', CONNECT_RUN, async t => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, width: 390, height: 844, reducedMotion: 'reduce' });
  try {
    const measure = () => h.frame.evaluate(() => {
      const d = window.__lt.dots();
      let best = Infinity;
      for (let i = 0; i < d.length; i += 1) for (let j = i + 1; j < d.length; j += 1) best = Math.min(best, Math.hypot(d[j].x - d[i].x, d[j].y - d[i].y));
      return { min: best, tx: window.__lt.state.tx, ty: window.__lt.state.ty, scale: window.__lt.state.scale };
    });
    const before = await measure();
    await h.frame.locator('.lt-toolbar-more').click();
    await h.frame.locator('#mapConnectBtn').click();
    await h.frame.waitForFunction(() => window.__lt.connect()?.on === true);
    await h.page.waitForTimeout(300);
    const on = await measure();
    t.diagnostic(`⑪ 390 잇기 켜기 전 점 간격 최소 ${before.min.toFixed(1)}px → 켠 뒤 ${on.min.toFixed(1)}px (배율 ${before.scale} → ${on.scale.toFixed(3)})`);
    assert.ok(on.min >= 44, `켠 뒤 보이는 점 중심 간격 최소 ${on.min.toFixed(1)}px ≥ 44px`);
    // #2546: 휴대폰 첫 맞춤이 이미 44px를 맞춘 트리에서는 잇기 켜기가 배율을 더 키우지 않는다.
    assert.ok(on.scale >= before.scale, '켠 뒤 지도가 확대되거나 이미 44px 맞춤이다');
    assert.equal(h.rec.puts.length, 0, '확대만으로는 저장 0회');
    // 켠 동안 자리를 옮겨 둔다(390 끌기는 화면 이동). 끄면 원래 자리로 돌아와야 한다.
    await h.dragDot(ids.e, ids.b);
    await h.page.waitForTimeout(200);
    await h.frame.locator('.lt-toolbar-more').click();
    await h.frame.locator('#mapConnectBtn').click();
    await h.frame.waitForFunction(() => window.__lt.connect()?.on === false);
    const off = await measure();
    assert.ok(Math.abs(off.tx - before.tx) <= 1 && Math.abs(off.ty - before.ty) <= 1, `끄면 원래 자리로 ±1px 안에 돌아온다(tx ${before.tx}→${off.tx}, ty ${before.ty}→${off.ty})`);
    assert.equal(off.scale, before.scale, '끄면 원래 배율로 돌아온다');
    assert.equal(h.rec.puts.length, 0);
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

test('#1096 ⑫ 390 안내: 고르기 전·고른 뒤·선택 판 단계마다 안내가 바뀐다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, width: 390, height: 844, reducedMotion: 'reduce' });
  try {
    await h.frame.locator('.lt-toolbar-more').click();
    await h.frame.locator('#mapConnectBtn').click();
    await h.frame.waitForFunction(() => window.__lt.connect()?.on === true);
    await h.frame.waitForSelector('#mapConnectPick:not([hidden])');
    const guide = () => h.frame.evaluate(() => {
      const c = document.getElementById('mapConnectPickCancel'), r = c.getBoundingClientRect();
      return { text: document.getElementById('mapConnectPickText').textContent, hereHidden: document.getElementById('mapConnectHere').hidden, cancelHidden: document.getElementById('mapConnectPickCancel').hidden, cancelH: r.height, cancelW: r.width, peek: window.__lt.connect() };
    });
    let g = await guide();
    assert.equal(g.text, '옮기거나 이을 순간을 먼저 누르세요', '고르기 전 안내');
    assert.equal(g.peek.pick.stage, 'idle'); assert.equal(g.hereHidden, true); assert.equal(g.cancelHidden, true);
    await h.tapDot(ids.e);
    await h.frame.waitForSelector('#mapConnectPick:not([hidden])');
    g = await guide();
    assert.equal(g.text, '이을 순간을 누르세요 · 지금 고른 순간: 순간 e', '고른 뒤 안내');
    assert.equal(g.peek.pick.stage, 'chosen'); assert.equal(g.hereHidden, true); assert.equal(g.cancelHidden, false);
    assert.ok(g.cancelH >= 44 && g.cancelW >= 44, `취소 단추 ${g.cancelW}×${g.cancelH} ≥ 44`);
    await h.tapDot(ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    const card = await peekOf(h.frame);
    assert.equal(card.card.a, ids.e); assert.equal(card.card.b, ids.b);
    const cardText = await h.frame.evaluate(() => document.getElementById('mapConnectCard').innerText);
    assert.match(cardText, /이 순간 다음으로 옮기기/); assert.match(cardText, /관련 연결 잇기/); assert.match(cardText, /취소/);
    await h.frame.locator('#mapConnectCancel').click();
    await h.frame.waitForSelector('#mapConnectPick:not([hidden])');
    g = await guide();
    assert.equal(g.text, '옮기거나 이을 순간을 먼저 누르세요', '취소하면 고르기 전 안내로 돌아온다');
    assert.equal(g.peek.pick.stage, 'idle');
    assert.equal(h.rec.puts.length, 0, '안내만으로는 저장 0회');
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

// ── #1096·#2786 점을 손으로 옮기기 — 내 트리의 이어진 길·묶음 보기에서 길게 누른 뒤 끌기(키보드는 M·방향키·Enter) ──
// 옮긴 자리는 #2622 지도 배치 저장 칸(트리의 mapLayout)에 담기고, 새로고침 뒤에도 남으며, '자동 배치로 되돌리기'로 지운다.
const movePeek = frame => frame.evaluate(() => window.__lt.move());
const worldOf = (frame, id) => frame.evaluate(i => { const n = window.__lt.nodes.find(q => q.id === i); return { x: n.x, y: n.y }; }, id);
// 점 위를 길게 누른 뒤(holdMs) 끈다. holdMs 0이면 곧바로 끈다(화면 이동).
async function holdDrag(h, id, dx, dy, { holdMs = 650, steps = 10 } = {}) {
  const a = await h.dot(id);
  await h.page.mouse.move(a.x, a.y);
  await h.page.mouse.down();
  if (holdMs) await h.page.waitForTimeout(holdMs);
  await h.page.mouse.move(a.x + dx, a.y + dy, { steps });
  await h.page.mouse.up();
}
async function reopenMap(h) {
  await h.page.reload({ waitUntil: 'load' });
  await h.page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  await h.page.evaluate(() => document.querySelector('.tree-views [data-view="track56-network.html"]').click());
  // 새로고침 뒤 셸이 지도 프레임을 한 번 더 열 수 있다 — 자리 잡을 때까지 기다린 뒤 프레임을 새로 찾는다.
  const findFrame = async () => { let f = null; for (let i = 0; i < 80 && !f; i += 1) { f = h.page.frames().find(q => /views\/track56-network/.test(q.url())); if (!f) await h.page.waitForTimeout(150); } return f; };
  let frame = await findFrame();
  await frame.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
  await h.page.waitForTimeout(1200);
  frame = await findFrame();
  await frame.waitForFunction(() => window.__lt?.dots?.().length > 0 && !!window.__lt?.nodes, null, { timeout: 20000 });
  await h.page.waitForTimeout(400);
  h.frame = frame;
  return frame;
}

test('#2786 ① 길게 눌러 끈 점은 그 자리에 저장되고(저장 1회·다시 불러오기 0회), 되돌리기·새로고침·자동 배치로 되돌리기가 맞다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'reduce' });
  try {
    const auto = await worldOf(h.frame, ids.e);
    const view0 = await h.frame.evaluate(() => ({ scale: window.__lt.state.scale, tx: window.__lt.state.tx, ty: window.__lt.state.ty }));
    await holdDrag(h, ids.e, 90, -60);
    await h.waitPuts(1);
    assert.equal(h.rec.puts.length, 1, '놓으면 저장 1회');
    const saved = h.rec.stored.mapLayout?.views?.network?.points?.[ids.e];
    assert.ok(Array.isArray(saved), '옮긴 자리가 트리의 지도 배치 칸(network)에 담긴다');
    const moved = await worldOf(h.frame, ids.e);
    const view1 = await h.frame.evaluate(() => ({ scale: window.__lt.state.scale, tx: window.__lt.state.tx, ty: window.__lt.state.ty }));
    assert.ok(Math.abs(moved.x - auto.x - 90 / view0.scale) < 3 && Math.abs(moved.y - auto.y + 60 / view0.scale) < 3, `놓은 자리에 선다(${JSON.stringify({ auto, moved })})`);
    assert.deepEqual(view1, view0, '옮긴 뒤 화면 배율·위치가 튀지 않는다');
    const p = await movePeek(h.frame);
    assert.equal(p.done, true); assert.equal(p.undo, true);
    assert.equal(await h.frame.evaluate(() => document.getElementById('mapMoveDoneText').textContent), '“순간 e” 자리를 옮겼어요.');
    assert.equal(await h.frame.evaluate(() => document.getElementById('detail')?.classList.contains('open') || false), false, '길게 누르기는 상세 판을 열지 않는다');
    const undoBox = await h.frame.evaluate(() => { const r = document.getElementById('mapMoveUndo').getBoundingClientRect(); return { w: r.width, h: r.height }; });
    assert.ok(undoBox.w >= 44 && undoBox.h >= 44, `되돌리기 단추 ${undoBox.w}×${undoBox.h} ≥ 44`);
    // 되돌리기 한 번: 옮기기 전(자동 배치)으로.
    await h.frame.locator('#mapMoveUndo').click();
    await h.waitPuts(2);
    assert.equal(h.rec.puts.length, 2, '되돌리기도 저장 1회');
    assert.equal(h.rec.stored.mapLayout ?? null, null, '옮기기 전에는 저장 자리가 없었으므로 칸이 비워진다');
    const back = await worldOf(h.frame, ids.e);
    assert.ok(Math.hypot(back.x - auto.x, back.y - auto.y) < 2, '점이 원래 자리로 돌아온다');
    // 다시 옮기고 새로고침해도 같은 자리.
    await holdDrag(h, ids.e, -70, 50);
    await h.waitPuts(3);
    const before = await worldOf(h.frame, ids.e);
    assert.equal(h.rec.navs.length, 0, `옮기기·되돌리기 중 화면 파일 항해 0회(실측 ${JSON.stringify(h.rec.navs)})`);
    await reopenMap(h);
    const after = await worldOf(h.frame, ids.e);
    assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 2, `새로고침 뒤 같은 자리(${JSON.stringify({ before, after })})`);
    // 자동 배치로 되돌리기.
    const reset = h.frame.locator('#mapLayoutReset');
    if (!(await reset.isVisible())) await h.frame.locator('.lt-toolbar-more').click();
    await reset.click();
    await h.waitPuts(4);
    assert.equal(h.rec.stored.mapLayout ?? null, null, '자동 배치로 되돌리면 저장 자리가 지워진다');
    const autoAgain = await worldOf(h.frame, ids.e);
    assert.ok(Math.hypot(autoAgain.x - auto.x, autoAgain.y - auto.y) < 2, '자동 배치 자리로 돌아온다');
    assert.deepEqual(h.rec.errors, [], '화면 오류 없음');
  } finally { await h.close(); }
});

test('#2786 ② 바로 끌기는 화면 이동(저장 0회), 시간 순 보기·잇기 켬 상태에서는 길게 눌러도 자리를 옮기지 않는다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree({ tags: true });
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'reduce' });
  try {
    const w0 = await worldOf(h.frame, ids.c), t0 = await h.frame.evaluate(() => window.__lt.state.tx);
    await holdDrag(h, ids.c, 80, 40, { holdMs: 0 });
    assert.ok(Math.abs((await h.frame.evaluate(() => window.__lt.state.tx)) - t0) > 20, '누르자마자 끌면 화면 이동');
    assert.deepEqual(await worldOf(h.frame, ids.c), w0, '점 자리는 그대로');
    await h.page.waitForTimeout(700);
    assert.equal(h.rec.puts.length, 0, '화면 이동은 저장 0회');
    // 묶음 보기에서도 옮길 수 있다(칸이 보기별로 따로).
    await h.frame.locator('#viewConc').click();
    await h.page.waitForTimeout(500);
    await holdDrag(h, ids.c, 60, 30);
    await h.waitPuts(1);
    assert.ok(Array.isArray(h.rec.stored.mapLayout?.views?.tag?.points?.[ids.c]), '묶음 보기 자리는 tag 칸에 담긴다');
    // 시간 순 보기: 안내만, 저장 0회.
    await h.frame.locator('#viewGraph').click();
    await h.page.waitForTimeout(500);
    const wt = await worldOf(h.frame, ids.c);
    await holdDrag(h, ids.c, 60, 30);
    await h.page.waitForTimeout(700);
    assert.equal(h.rec.puts.length, 1, '시간 순 보기에서는 저장하지 않는다');
    assert.deepEqual(await worldOf(h.frame, ids.c), wt, '시간 순 보기의 점은 날짜 자리 그대로');
    assert.match(await h.frame.evaluate(() => document.getElementById('mapMoveLive').textContent), /시간 순 보기/);
    // 잇기 켬: 점 끌기는 잇기 창.
    await h.frame.locator('#viewNet').click();
    await h.page.waitForTimeout(500);
    await h.connectOn();
    await h.dragDot(ids.e, ids.b);
    await h.frame.waitForSelector('#mapConnectCard:not([hidden])');
    assert.equal((await movePeek(h.frame)).moving, null, '잇기를 켠 동안 끌기는 옮기기가 아니라 잇기다');
    await h.frame.locator('#mapConnectCancel').click();
    assert.equal(h.rec.puts.length, 1);
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

test('#2786 ③ 키보드: 순간을 고르고 M → 방향키 → Enter로 옮겨 저장하고, Esc는 취소한다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, reducedMotion: 'reduce' });
  try {
    const hint = await h.frame.evaluate(() => document.getElementById('mapMoveHint').textContent);
    assert.match(hint, /M을 누르고/, '내 트리에서는 화면 낭독기 안내에 옮기는 법이 붙는다');
    await h.frame.locator('#stage').focus();
    await h.page.keyboard.press('ArrowRight');
    const sel = await h.frame.evaluate(() => window.__lt.state.selected?.id);
    assert.ok(sel, '방향키로 순간을 고른다');
    const scale = await h.frame.evaluate(() => window.__lt.state.scale);
    const w0 = await worldOf(h.frame, sel);
    // Esc는 취소(저장 0회·제자리).
    await h.page.keyboard.press('m');
    assert.equal((await movePeek(h.frame)).moving?.via, 'key');
    await h.page.keyboard.press('ArrowDown');
    await h.page.keyboard.press('Escape');
    assert.deepEqual(await worldOf(h.frame, sel), w0, 'Esc로 원래 자리');
    assert.equal(h.rec.puts.length, 0);
    // M → 오른쪽 세 번(8px) + Shift+아래 한 번(32px) → Enter.
    await h.page.keyboard.press('m');
    for (let i = 0; i < 3; i += 1) await h.page.keyboard.press('ArrowRight');
    await h.page.keyboard.press('Shift+ArrowDown');
    await h.page.keyboard.press('Enter');
    await h.waitPuts(1);
    assert.equal(h.rec.puts.length, 1, 'Enter로 놓으면 저장 1회');
    const w1 = await worldOf(h.frame, sel);
    assert.ok(Math.abs(w1.x - w0.x - 24 / scale) < 1.5 && Math.abs(w1.y - w0.y - 32 / scale) < 1.5, `방향키만큼 옮겨진다(${JSON.stringify({ w0, w1 })})`);
    assert.ok(Array.isArray(h.rec.stored.mapLayout?.views?.network?.points?.[sel]));
    assert.equal(await h.frame.evaluate(() => document.activeElement?.id), 'stage', '초점은 지도에 남는다');
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

test('#2786 ④ 390: 손가락으로 길게 눌러 끌면 옮겨지고, 바로 밀면 화면 이동이다', CONNECT_RUN, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { tree, ids } = connectFixtureTree();
  const h = await openConnectMap(chromium, { tree, width: 390, height: 844, reducedMotion: 'reduce' });
  try {
    const cdp = await h.page.context().newCDPSession(h.page);
    const touch = async (id, dx, dy, holdMs) => {
      const a = await h.dot(id);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y, id: 1 }] });
      if (holdMs) await h.page.waitForTimeout(holdMs);
      for (let i = 1; i <= 8; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + dx * i / 8, y: a.y + dy * i / 8, id: 1 }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    const w0 = await worldOf(h.frame, ids.d), t0 = await h.frame.evaluate(() => window.__lt.state.tx);
    await touch(ids.d, 50, 30, 0);
    await h.page.waitForTimeout(600);
    assert.notEqual(await h.frame.evaluate(() => window.__lt.state.tx), t0, '바로 밀면 화면 이동');
    assert.deepEqual(await worldOf(h.frame, ids.d), w0);
    assert.equal(h.rec.puts.length, 0);
    const scale = await h.frame.evaluate(() => window.__lt.state.scale);
    await touch(ids.d, 40, -30, 700);
    await h.waitPuts(1);
    assert.equal(h.rec.puts.length, 1, '길게 눌러 끌면 저장 1회');
    const w1 = await worldOf(h.frame, ids.d);
    assert.ok(Math.abs(w1.x - w0.x - 40 / scale) < 3 && Math.abs(w1.y - w0.y + 30 / scale) < 3, `손가락만큼 옮겨진다(${JSON.stringify({ w0, w1 })})`);
    // 완료 창이 옮긴 점을 가리지 않는다.
    const covered = await h.frame.evaluate(i => { const d = window.__lt.dots().find(q => q.id === i), r = document.getElementById('mapMove').getBoundingClientRect(), rad = (d.tr || d.r) + 2; return d.x + rad > r.left && d.x - rad < r.right && d.y + rad > r.top && d.y - rad < r.bottom; }, ids.d);
    assert.equal(covered, false, '완료 창이 옮긴 점을 가리지 않는다');
    assert.deepEqual(h.rec.errors, []);
  } finally { await h.close(); }
});

test('#2786 ⑤ 남의 트리·공유·로그아웃 예시에서는 길게 눌러도 점이 움직이지 않는다', { skip: skip && !REQUIRE ? skip : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const ids = ['m1', 'm2', 'm3', 'm4'];
    const tree = { id: 't1', title: '읽기 시험', subject: '읽기', owned: false, moments: ids.map((id, i) => ({ id, title: '순간 ' + (i + 1), date: '2026-11-' + String(10 + i), emotion: '설렘', note: '', url: '', parentId: i ? ids[i - 1] : null })), edges: ids.slice(1).map((id, i) => ({ kind: 'parent', from: ids[i], to: id, reason: '' })) };
    const hosts = {
      '방문(visitReadOnly)': { source: 'server', writable: true, owned: false, visitReadOnly: true },
      '공유 감상': { source: 'share', writable: false, owned: false, visitReadOnly: false },
      '읽기만 되는 서버 기록': { source: 'server', writable: false, owned: false, visitReadOnly: false }
    };
    const check = async (page, frame, name) => {
      const d = await frame.evaluate(() => { const q = window.__lt.dots()[1]; return { id: q.id, x: q.x, y: q.y }; });
      const w0 = await frame.evaluate(i => { const n = window.__lt.nodes.find(q => q.id === i); return { x: n.x, y: n.y }; }, d.id);
      await page.mouse.move(d.x, d.y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.move(d.x + 60, d.y + 40, { steps: 6 }); await page.mouse.up();
      const w1 = await frame.evaluate(i => { const n = window.__lt.nodes.find(q => q.id === i); return { x: n.x, y: n.y }; }, d.id);
      assert.deepEqual(w1, w0, `${name}: 점 자리 그대로`);
      assert.equal((await frame.evaluate(() => window.__lt.move())).moving, null, `${name}: 옮기기가 시작되지 않는다`);
      assert.equal(await frame.evaluate(() => document.getElementById('mapMove').hidden), true, `${name}: 옮기기 창 없음`);
      assert.equal(await frame.evaluate(() => document.getElementById('mapMoveHint').textContent), '', `${name}: 옮기는 법 안내 없음`);
    };
    for (const [name, flags] of Object.entries(hosts)) for (const width of [1440, 390]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const lt41 = { ...flags, momentId: 'm1', prefs: {}, tree, trees: [] };
      await page.route('**/__host__.html', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>읽기 호스트</title></head><body data-member="in"><script>window.LT41=' + JSON.stringify(lt41) + ';</script><iframe src="/v41/views/track56-network.html" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>' }));
      await page.goto(base + '/__host__.html', { waitUntil: 'load' });
      let frame;
      for (let i = 0; i < 80 && !frame; i += 1) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(100); }
      await frame.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
      await page.waitForTimeout(500);
      await check(page, frame, `${name} · ${width}`);
      await ctx.close();
    }
    // 로그아웃 예시(실제 셸).
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    await ctx.route('**/api/**', r => r.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false}' }));
    const page = await ctx.newPage();
    await page.goto(base + '/v41/#network', { waitUntil: 'load' });
    let frame;
    for (let i = 0; i < 120 && !frame; i += 1) { frame = page.frames().find(f => /track56-network/.test(f.url())); if (!frame) await page.waitForTimeout(150); }
    await frame.waitForFunction(() => window.__lt?.dots?.().length > 1, null, { timeout: 30000 });
    await page.waitForTimeout(800);
    const off = await page.locator('#view').boundingBox();
    const d = await frame.evaluate(() => { const q = window.__lt.dots()[1]; return { id: q.id, x: q.x, y: q.y }; });
    const w0 = await frame.evaluate(i => { const n = window.__lt.nodes.find(q => q.id === i); return { x: n.x, y: n.y }; }, d.id);
    await page.mouse.move(off.x + d.x, off.y + d.y); await page.mouse.down(); await page.waitForTimeout(650); await page.mouse.move(off.x + d.x + 60, off.y + d.y + 40, { steps: 6 }); await page.mouse.up();
    const w1 = await frame.evaluate(i => { const n = window.__lt.nodes.find(q => q.id === i); return { x: n.x, y: n.y }; }, d.id);
    assert.deepEqual(w1, w0, '로그아웃 예시: 점 자리 그대로');
    assert.equal((await frame.evaluate(() => window.__lt.move())).moving, null);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

test('#2786 ⑥ 옮기기 글·모양 규칙: 사전 키(ko·en 모두), 한글 직접 쓰기·인라인 style 없음, 배치 저장은 새 길 없이 #2622 칸', async () => {
  const { readFileSync } = await import('node:fs');
  const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  const js = read('public/v41/views/network/network-move.js');
  const ko = (await import('../public/v41/i18n/ko.mjs')).default, en = (await import('../public/v41/i18n/en.mjs')).default;
  const wanted = new Set([...js.matchAll(/tx\('(map\.move(?:\.[A-Za-z]+)+)'/g)].map(m => m[1]));
  assert.ok(wanted.size >= 8);
  for (const key of wanted) { assert.ok(ko[key], `ko 사전에 ${key}`); assert.ok(en[key], `en 사전에 ${key}`); }
  const mine = obj => Object.keys(obj).filter(k => k.startsWith('map.move.')).sort();
  assert.deepEqual(mine(en), mine(ko), '옮기기 사전 키는 ko·en이 같다');
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
  const literals = strip(js).match(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || [];
  assert.deepEqual(literals.filter(x => /[\uAC00-\uD7A3]/.test(x)), [], 'network-move.js에 한글 글자를 직접 쓰지 않는다');
  assert.ok(!/\.style\b|setAttribute\('style'|cssText/.test(js), '인라인 style 없음');
  assert.ok(/layoutSave\.saveLayout\(/.test(js) && !/postViewMessage|fetch\(/.test(js), '저장은 #2622 배치 저장(layoutSave)만 쓴다');
});
