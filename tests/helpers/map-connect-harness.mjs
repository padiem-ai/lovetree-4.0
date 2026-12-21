// #1096 지도 '잇기' 시험 도구 — 실제 셸(저장·알림 길 그대로)에 가짜 워크스페이스 API만 붙여 지도를 연다.
// 저장(PUT)과 화면 파일 항해(재적재)를 세어, '저장 1회·다시 불러오기 0회' 같은 약속을 잰다.
import { createTree, addMoment, linkMoments } from '../../public/v41/domain.mjs';
import { serve } from './screen-audit.mjs';
import { waitForShownScreen } from './visible-frame.mjs';

// 고정 시험 트리: r(시작) → a, b / a → c, d / c → e / b → f / 관련 연결 d–f.
export function connectFixtureTree({ tags = false } = {}) {
  const mk = (title, date) => ({ title, note: title + ' 마음', emotion: '설렘', date, url: '' });
  let tree = createTree({ subject: '시험', ...mk('시작', '2026-11-01') }, '2026-11-01T00:00:00Z');
  const ids = { r: tree.moments[0].id };
  const add = (key, parent, day) => {
    tree = addMoment(tree, mk('순간 ' + key, '2026-11-' + String(day).padStart(2, '0')), ids[parent], '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00Z');
    ids[key] = tree.moments.at(-1).id;
  };
  add('a', 'r', 2); add('b', 'r', 3); add('c', 'a', 4); add('d', 'a', 5); add('e', 'c', 6); add('f', 'b', 7);
  tree = linkMoments(tree, ids.d, ids.f);
  // 묶음 보기(꼬리표 거품)가 비지 않게 두 가수 꼬리표를 단다.
  if (tags) tree = { ...tree, moments: tree.moments.map(m => ({ ...m, keywords: [[ids.r, ids.a, ids.c, ids.e].includes(m.id) ? '가수:민지' : '가수:하니'] })) };
  return { tree, ids };
}

// 순간 N개짜리 큰 트리(끌기 중 프레임 시험): 가지 셋을 번갈아 이은 사슬.
export function connectBigTree(n = 60) {
  let tree = createTree({ subject: '큰 시험', title: '시작', note: '', emotion: '설렘', date: '2026-10-01', url: '' }, '2026-10-01T00:00:00Z');
  const ids = [tree.moments[0].id];
  for (let i = 1; i < n; i += 1) {
    const day = String(1 + (i % 28)).padStart(2, '0'), month = String(10 + Math.floor(i / 28)).padStart(2, '0');
    const parent = ids[Math.max(0, i - 1 - (i % 3 === 0 ? 2 : 0))];
    tree = addMoment(tree, { title: '순간 ' + i, note: '', emotion: ['설렘', '몰입', '그리움', '벅참'][i % 4], date: '2026-' + month + '-' + day, url: '' }, parent, '2026-' + month + '-' + day + 'T00:00:00Z');
    ids.push(tree.moments.at(-1).id);
  }
  return { tree, ids };
}

export async function openConnectMap(chromium, { tree, width = 1440, height = 900, theme = 'night', reducedMotion = 'reduce', writable = true, mapView } = {}) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: height || (width === 390 ? 844 : 900) }, reducedMotion });
  await ctx.addInitScript(([t, view]) => { try { localStorage.setItem('lt41.theme', t); if (view) localStorage.setItem('lt41.network.view', view); } catch {} }, [theme, mapView || '']);
  const rec = { puts: [], navs: [], base, rev: 1, stored: JSON.parse(JSON.stringify(tree)), errors: [] };
  await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace**', r => {
    const req = r.request();
    if (req.method() === 'PUT') {
      const body = JSON.parse(req.postData() || '{}');
      const edited = body?.state?.trees?.find(t => t.id === tree.id);
      rec.puts.push(JSON.parse(JSON.stringify(edited || null)));
      if (edited) rec.stored = edited;
      rec.rev += 1;
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rec.rev, subject: '시험계정' }) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rec.rev, subject: '시험계정', writeSubjectBound: writable, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: [rec.stored], prefs: {} } }) });
  });
  const page = await ctx.newPage();
  let counting = false;
  page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) rec.navs.push(f.url()); });
  page.on('pageerror', e => rec.errors.push(String(e.message || e)));
  page.on('dialog', d => d.accept());
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  // 휴대폰 폭에서는 보기 탭 줄이 접혀 보이지 않는다 — 단추를 직접 눌러 같은 길로 연다.
  await page.evaluate(() => document.querySelector('.tree-views [data-view="track56-network.html"]').click());
  await waitForShownScreen(page, { path: 'track56-network' }, 8000);
  await page.waitForTimeout(1200);
  const frame = page.frames().find(f => /views\/track56-network/.test(f.url()));
  if (!frame) throw new Error('지도 프레임이 열리지 않았다');
  await frame.waitForFunction(() => window.__lt?.dots?.().length > 0, null, { timeout: 20000 });
  await frame.evaluate(() => { window.__doc1096 = 'alive'; });
  counting = true;
  const offset = async () => { const b = await page.locator('#view').boundingBox(); return { x: b.x, y: b.y }; };
  const dot = async id => { const d = await frame.evaluate(i => window.__lt.dots().find(x => x.id === i) || null, id); if (!d) throw new Error('점이 보이지 않는다: ' + id); const o = await offset(); return { x: d.x + o.x, y: d.y + o.y, r: d.tr || d.r, local: d }; };
  const dragDot = async (fromId, toId, { steps = 12 } = {}) => {
    const a = await dot(fromId), b = await dot(toId);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps });
    await page.mouse.move(b.x, b.y, { steps });
    await page.mouse.up();
  };
  // 두 순간을 잇는 선 가운데의 화면 좌표(셸 안 프레임 위치를 더한 값).
  const edgePoint = async (a, b, t = 0.5) => {
    const p = await frame.evaluate(([x, y, tt]) => {
      const lt = window.__lt, byId = Object.fromEntries(lt.nodes.map(n => [n.id, n]));
      const e = lt.edges.find(q => (q.a === x && q.b === y) || (q.a === y && q.b === x));
      if (!e) return null;
      return lt.pointBezier(lt.bezierGeometry(byId[e.a], byId[e.b], e), tt);
    }, [a, b, t]);
    if (!p) throw new Error('선이 없다: ' + a + '-' + b);
    const o = await offset();
    return { x: p.x + o.x, y: p.y + o.y };
  };
  const tapEdge = async (a, b) => { const p = await edgePoint(a, b); await page.mouse.click(p.x, p.y); };
  const tapDot = async id => { const a = await dot(id); await page.mouse.click(a.x, a.y); };
  const connectOn = async () => { const btn = frame.locator('#mapConnectBtn'); if ((await btn.getAttribute('aria-pressed')) !== 'true') await btn.click(); await frame.waitForFunction(() => window.__lt.connect()?.on === true); };
  const waitPuts = async (n, ms = 8000) => { const dl = Date.now() + ms; while (Date.now() < dl && rec.puts.length < n) await page.waitForTimeout(100); await page.waitForTimeout(250); };
  const close = async () => { await ctx.close(); await browser.close(); server.close(); };
  return { page, frame, rec, offset, dot, dragDot, tapDot, edgePoint, tapEdge, connectOn, waitPuts, close, ctx, browser, server, base };
}
