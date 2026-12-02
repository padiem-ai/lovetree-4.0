// #1871: 공개 트리 책 보기의 첫 그림을 구간별로 잰다 — 순간 수(300·1000·2000·3000) × 화면(1440×900 두 쪽, 390×844 한 쪽).
// 실제 서버 코드(공개 읽기 응답 만들기)로 만든 응답을 시험 서버가 주고, 화면은 새로 빌드한 파일을 헤드리스 크롬으로 연다.
// 운영 주소·운영 자료는 쓰지 않는다. 순간 상한이 3000보다 낮은 코드(옛 300)에서도 재도록, 이 도구가 만드는 빌드·서버 안에서만 3000으로 맞춘다(저장소 코드는 그대로).
// 사용: node tools/measure-book-first-paint.mjs --build <빌드 폴더 | 이름=폴더,이름=폴더> [--counts 300,1000,2000,3000] [--repeat 5] [--views 1440x900,390x844]
//        [--rebuild 이름|all [--no-minify]] [--profile 구간별 CPU 시간] [--calls 함수 부름 수] [--toc 목차 열기] [--turn 쪽 넘기기] [--mix 사진·링크·글 순간 섞기] [--out 결과.json]
// 옛 코드와 새 코드를 같이 주면(이름=폴더,이름=폴더) 한 바퀴마다 둘을 번갈아 재서, 이 PC의 다른 일 때문에 생기는 흔들림이 양쪽에 같이 걸린다.
// 빌드 폴더는 저장소의 dist/ 밖에 둔다(vite build가 dist/를 비운다).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { register } from 'node:module';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { cpus, loadavg, platform, totalmem } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const serverDomain = new URL('../src/domain.js', import.meta.url);
const browserDomain = new URL('../public/v41/domain.mjs', import.meta.url);
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const productId = 'lovetree-scale-test';
const subjectId = 'scale-test';
const shareId = 'scale-test-public-tree01';
const clock = '2026-06-01T00:00:00.000Z';
const LIMIT = 3000;

function extendMomentLimit(source) {
  // 옛 코드는 숫자로 못 박혀 있었다(300). 상한을 올린 코드(#1906)는 이미 3000이므로 그대로 둔다.
  const declaration = /^export const MAX_MOMENTS = \d+;$/m;
  return declaration.test(source) ? source.replace(declaration, 'export const MAX_MOMENTS = ' + LIMIT + ';') : source;
}
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (url !== serverDomain.href) return result;
  return { ...result, source: extendMomentLimit(await readFile(serverDomain, 'utf8')) };
}

const titles = ['첫 무대', '앵콜 공연', '녹음실의 하루', '여름 합주', '팬과 만난 날',
  '오래 기다린 라이브', '잊지 못할 인터뷰', '마지막 인사', '다시 만난 계절', '새 앨범 이야기'];
const notes = [
  '첫 소절을 듣자 앞줄에 있던 사람들이 같이 숨을 고르던 장면이 떠올랐다.',
  '중간에 멤버들이 서로 바라보고 웃는 모습이 좋아서 영상을 한 번 더 돌려 봤다.',
  '바쁘게 보내던 저녁에 잠깐 멈춰 들었다. 그날의 기분까지 같이 기억하고 싶다.',
  '댓글에서 다들 같은 부분을 이야기했다. 내게도 오래 남은 짧은 장면이었다.',
  '뒤에서 들리던 관객의 목소리와 합이 맞는 순간에 마음이 놓였다.',
  '끝난 줄 알았는데 마지막 인사 뒤에 노래가 다시 시작되었다.',
  '여행에서 돌아오던 기차 안에서 들었다. 창 밖 불빛과 같이 떠오른다.',
  '처음 들을 때와 마음이 달라진 이유를 이 기록을 다시 읽을 때 기억하고 싶다.',
  '어쿠스틱으로 바꾼 구간이 마음에 남았다. 다른 날의 무대와 이어서 듣고 싶다.',
  '친구가 추천한 영상이다. 나중에 같이 보면서 어느 장면이 좋았는지 얘기해야겠다.',
];
const videoCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
const reasons = ['앞 무대에서 이어 들었다.', '같은 노래를 다르게 부른 날.', '친구와 같이 떠올린 기억.',
  '그날의 기분을 다시 생각나게 한 장면.', '비슷한 느낌으로 이어진 두 영상.'];
function videoSample(momentIndex) {
  let value = Math.imul(momentIndex + 1, 0x9e3779b1);
  const bytes = Array.from({ length: 8 }, () => { value ^= value << 13; value ^= value >>> 17; value ^= value << 5; return value >>> 24; });
  const id = [...bytes, momentIndex >> 12, momentIndex >> 6, momentIndex].map(part => videoCharacters[part & 63]).join('');
  return { bytes, id };
}
// mix=true: 순간의 5분의 2만 YouTube이고 나머지는 사진 주소·일반 링크·주소 없는 글 순간으로 섞는다(종류별 비용 확인용).
export function fixture(count, emotions, mix = false) {
  const id = 'scale-tree-01';
  const momentId = i => id + '-moment-' + String(i + 1).padStart(4, '0');
  const moments = Array.from({ length: count }, (_, i) => {
    const { bytes: seed, id: videoId } = videoSample(i);
    const title = titles[seed[0] % titles.length] + '에서 다시 보고 싶은 장면 ' + (i + 1);
    const note = notes[seed[1] % notes.length] + ' ' + notes[seed[2] % notes.length];
    const startSeconds = (seed[3] * 256 + seed[4]) % 2400;
    const date = new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10);
    return {
      id: momentId(i), parentId: i ? momentId(Math.floor((i - 1) / 4)) : null,
      title, note, emotion: emotions[seed[5] % emotions.length], date,
      url: !mix || i % 5 < 2 ? 'https://www.youtube.com/watch?v=' + videoId
        : i % 5 === 2 ? 'https://example.com/photos/shot-' + i + '.jpg'
        : i % 5 === 3 ? 'https://example.com/articles/' + i + '?ref=lt' : '',
      startSeconds: !mix || i % 5 < 2 ? startSeconds : undefined, endSeconds: !mix || i % 5 < 2 ? startSeconds + 12 + (seed[6] % 50) : undefined,
      relation: i ? reasons[seed[7] % reasons.length] : '',
      links: [momentId((i + 7) % count), momentId((i + count - 7) % count)],
      createdAt: date + 'T12:00:00.000Z',
    };
  });
  return { version: 1, prefs: { startPlace: 'resume', displayName: '규모 측정 시험계정' }, trees: [{
    id, subject: '시험 공연', title: '공연을 기억하는 기록', coverMomentId: moments[0].id, coverDesign: '', inbox: false,
    createdAt: clock, updatedAt: clock, moments }] };
}

// 실제 서버 코드로 공개 읽기 응답(JSON 글자)을 만든다.
export async function publicResponse(modules, state) {
  const { http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility } = modules;
  const repo = memoryWorkspace.createMemoryWorkspaceRepo();
  const shareRepo = memoryShare.createMemoryShareRepo();
  const visibilityRepo = memoryVisibility.createMemoryTreeVisibilityRepo();
  const principal = { productId, subjectId };
  const authenticate = async () => principal;
  const workspaceService = workspace.createWorkspaceService({ repo, productId });
  const shareService = share.createShareService({ shareRepo, workspaceRepo: repo, visibilityRepo, productId });
  const shareHandler = share.createShareHandler({ authenticate, service: shareService, productId });
  const handler = http.createNodeHandler(request => shareHandler(request), { maxBodyBytes: 128 * 1024 * 1024 });
  const treeId = state.trees[0].id;
  await workspaceService.write(principal, { state, expectedRevision: 0, clientKey: 'seed' });
  await visibilityRepo.set({ productId, subjectId, treeId, visibility: 'public' });
  await shareRepo.create({ productId, subjectId, shareId, treeId, view: 'book', momentCount: state.trees[0].moments.length, entryMomentId: state.trees[0].moments[0].id });
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/public/shares/' + shareId);
    const text = await response.text();
    assert.equal(response.status, 200, text.slice(0, 200));
    return text;
  } finally {
    await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
    await handler.closeAfterResponse();
  }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
// 빌드 폴더를 그대로 주는 시험 서버(포트 0 = 자동).
export async function serveBuild(outDir, patchedDomain) {
  const server = createServer((req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (clean === '/v41/domain.mjs') { res.writeHead(200, { 'content-type': MIME['.mjs'], 'cache-control': 'no-store' }); res.end(patchedDomain); return; }
    const candidates = [join(outDir, clean), join(outDir, clean, 'index.html')];
    for (const file of candidates) {
      if (!resolve(file).startsWith(resolve(outDir))) continue;
      try {
        if (!existsSync(file) || !statSync(file).isFile()) continue;
        res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
        createReadStream(file).pipe(res); return;
      } catch { /* 다음 후보 */ }
    }
    res.writeHead(404); res.end('not found');
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return server;
}

// 모든 프레임에 심는 기록기: 첫 쪽이 DOM에 생긴 때와 화면에 보인 때, 쪽 나누기·자료 묶기 시각.
const recorder = String.raw`
(() => {
  const epoch = () => performance.timeOrigin + performance.now();
  let top; try { top = window.top; void top.document; } catch { top = window; }
  const M = (top.__lt1871 = top.__lt1871 || { marks: {} });
  const mark = (k, v) => { if (!(k in M.marks)) M.marks[k] = v ?? epoch(); };
  const isTop = window === top;
  if (isTop) {
    M.nav = performance.timeOrigin;
    const seen = {};
    const tick = () => {
      const now = epoch();
      try {
        const f = document.querySelector('#view');
        const empty = document.getElementById('empty');
        const d = f && !f.hidden ? f.contentDocument : null;
        const has = d && d.querySelector('#leftPage .moment, #rightPage .moment, #mobileContent .moment, #leftPage .connection-note, #rightPage .connection-note');
        if (has && empty && empty.hidden) {
          if (!seen.a) seen.a = now;
          else if (!seen.b) { seen.b = now; mark('visible', now); }
        }
      } catch {}
      if (!M.marks.visible) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // 셸이 책 프레임을 드러내는 때(#view 보임·#empty 숨김)를 적는다.
    const watchShell = () => {
      const view = document.getElementById('view'), empty = document.getElementById('empty');
      if (!view || !empty) return false;
      const note = () => { if (!view.hidden) mark('view-shown'); if (empty.hidden) mark('empty-hidden'); };
      new MutationObserver(note).observe(view, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
      new MutationObserver(note).observe(empty, { attributes: true, attributeFilter: ['hidden'] });
      note();
      return true;
    };
    if (!watchShell()) document.addEventListener('DOMContentLoaded', watchShell);
  } else if (/track59-sketchbook/.test(location.pathname)) {
    mark('book-frame-start', epoch());
    document.addEventListener('DOMContentLoaded', () => mark('book-dcl'));
    addEventListener('load', () => mark('book-load'));
    const watch = () => {
      if (document.querySelector('#leftPage .moment, #rightPage .moment, #mobileContent .moment')) { mark('first-page-dom'); return true; }
      return false;
    };
    const mo = new MutationObserver(() => { if (watch()) mo.disconnect(); });
    mo.observe(document, { childList: true, subtree: true });
    // 쪽 나누기·자료 묶기를 감싸 시간을 잰다.
    // 쪽 칸을 다시 채운 때를 모두 적는다(첫 쪽을 몇 번 그리는지, 보이기 전에 몇 번 그리는지 보려고).
    const innerDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    Object.defineProperty(Element.prototype, 'innerHTML', { configurable: true, get: innerDesc.get, set(v) {
      if (this.id === 'leftPage' || this.id === 'rightPage' || this.id === 'mobileContent') (M.renders = M.renders || []).push(Math.round(epoch() * 10) / 10);
      innerDesc.set.call(this, v);
    } });
    let painted;
    Object.defineProperty(window, 'LT41_viewPainted', { configurable: true, get: () => painted, set(v) {
      painted = typeof v === 'function' ? function (...args) { mark('view-painted-call'); return v.apply(this, args); } : v;
    } });
    let model;
    Object.defineProperty(window, 'LT59Model', { configurable: true, get: () => model, set(v) {
      model = v;
      if (v && typeof v.buildSpreads === 'function') {
        const original = v.buildSpreads;
        v.buildSpreads = function (...args) { const a = performance.now(); try { return original.apply(this, args); } finally { M.buildSpreadsMs = (M.buildSpreadsMs || 0) + performance.now() - a; mark('build-spreads-end'); } };
      }
    } });
    let demo;
    Object.defineProperty(window, 'LTDEMO', { configurable: true, get: () => demo, set(v) { demo = v; mark('ltdemo-ready'); } });
  }
})();
`;

function functionTimes(profile) {
  // 표본 시간으로 함수별 자기 시간·포함 시간을 합친다(재귀는 한 번만 센다).
  const nodes = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map();
  profile.samples.forEach((id, i) => { self.set(id, (self.get(id) || 0) + (profile.timeDeltas[i] || 0)); });
  const key = n => (n.callFrame.functionName || '(익명)') + ' ' + (n.callFrame.url || '').replace(/^https?:\/\/[^/]+/, '') + ':' + n.callFrame.lineNumber;
  const incl = new Map(), selfByFn = new Map();
  for (const [id, t] of self) {
    const n = nodes.get(id);
    const k = key(n);
    selfByFn.set(k, (selfByFn.get(k) || 0) + t);
    const seen = new Set();
    for (let cur = id; cur !== undefined; cur = parent.get(cur)) {
      const kk = key(nodes.get(cur));
      if (seen.has(kk)) continue;
      seen.add(kk);
      incl.set(kk, (incl.get(kk) || 0) + t);
    }
  }
  const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ fn: k, ms: Math.round(v / 100) / 10 }));
  return { inclusive: top(incl, 45), self: top(selfByFn, 25) };
}

// 표본마다 '가장 바깥에서 만나는 단계 시작 함수'가 속한 단계로 시간을 모은다(겹쳐 세지 않아 합이 전체 표본 시간이 된다).
const PHASES = [
  ['풀기', n => /^(validateState|workspaceModel|projectWorkspace|projectMoments|refreshLibrary|LTDEMO\.refreshLibrary)$/.test(n.fn) || (n.fn === 'parse' && !n.url)],
  ['쪽 나누기', n => /^(buildSpreads|v\.buildSpreads|pageSteps|posOfMoment|spreadOfPos)$/.test(n.fn)],
  ['셸 연결 줄 세기', n => n.fn === 'links' && /v41shell/.test(n.url)],
  ['DOM 만들기', n => /^(renderSpread|renderArchive|momentContent|syncLensClone|markOverflowPages|renderToc|singlePageContent)$/.test(n.fn)],
];
function phaseTimes(profile) {
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const cat = new Map();
  const walk = (id, inherited) => {
    const n = byId.get(id);
    const view = { fn: n.callFrame.functionName || '', url: n.callFrame.url || '' };
    let own = inherited;
    if (!own) for (const [name, test] of PHASES) if (test(view)) { own = name; break; }
    cat.set(id, own);
    for (const c of n.children || []) walk(c, own);
  };
  walk(profile.nodes[0].id, null);
  const sums = {};
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    let key = cat.get(id);
    if (!key) {
      const fn = n.callFrame.functionName;
      key = fn === '(idle)' ? '쉬는 시간' : fn === '(garbage collector)' ? '메모리 정리' : fn === '(program)' ? '브라우저 내부' : fn === '(root)' ? '브라우저 내부' : '그 밖의 스크립트';
    }
    sums[key] = (sums[key] || 0) + (profile.timeDeltas[i] || 0);
  });
  return Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, Math.round(v / 100) / 10]));
}

const CALLED = new Set(['renderSpread', 'renderArchive', 'syncLensClone', 'momentContent', 'markOverflowPages', 'buildSpreads', 'projectMoments', 'pageSteps', 'posOfMoment', 'spreadOfPos', 'metadataFor', 'allMoments', 'links', 'describe', 'parseMomentLinkOnce', 'verticalVideo', 'fitPageMedia', 'sharedVerticalIndex', 'sharedVertical', 'renderToc', 'refreshLibrary', 'validateState', 'workspaceModel']);
export async function measureOnce({ browser, base, response, viewport, profile, calls, toc, turn, timeoutMs = 90_000 }) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', deviceScaleFactor: 1, reducedMotion: 'no-preference' });
  const cpuBefore = cpus().map(c => ({ ...c.times }));
  const external = { total: 0, byHost: {} };
  const sameOrigin = { total: 0, byType: {} };
  try {
    await context.addInitScript(recorder);
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) {
        external.total++; external.byHost[url.host] = (external.byHost[url.host] || 0) + 1;
        return route.abort();
      }
      sameOrigin.total++;
      const t = route.request().resourceType();
      sameOrigin.byType[t] = (sameOrigin.byType[t] || 0) + 1;
      if (url.pathname === '/api/public/shares/' + shareId) return route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: response, headers: { 'cache-control': 'no-store' } });
      if (url.pathname === '/api/account') return route.fulfill({ status: 401, json: { ok: false, error: { code: 'unauthenticated' } } });
      if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [], shares: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message || e).slice(0, 200)));
    page.on('console', m => { if (m.type() === 'error') errors.push('콘솔: ' + m.text().slice(0, 160)); });
    const cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
    if (calls) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.startPreciseCoverage', { callCount: true, detailed: false }); }
    if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 }); await cdp.send('Profiler.start'); }
    const started = Date.now();
    await page.goto(base + '/v41/#share/' + shareId + '/book', { waitUntil: 'commit' });
    await page.waitForFunction(() => !!window.__lt1871?.marks?.visible, null, { timeout: timeoutMs, polling: 50 });
    const visibleWall = Date.now() - started;
    await page.waitForTimeout(600);
    const metricsRaw = (await cdp.send('Performance.getMetrics')).metrics;
    const metrics = Object.fromEntries(metricsRaw.map(m => [m.name, m.value]));
    let callCounts = null;
    if (calls) {
      const { result } = await cdp.send('Profiler.takePreciseCoverage');
      callCounts = {};
      for (const script of result) for (const fn of script.functions) {
        const name = fn.functionName === '' ? '' : fn.functionName;
        if (CALLED.has(name) || (name === 'links' && /v41shell/.test(script.url))) {
          const key = name + ' ' + script.url.replace(/^https?:\/\/[^/]+/, '').replace(/-[A-Za-z0-9_]{8}\.js$/, '.js');
          callCounts[key] = (callCounts[key] || 0) + (fn.ranges[0]?.count || 0);
        }
      }
    }
    let profileResult = null;
    if (profile) { const { profile: p } = await cdp.send('Profiler.stop'); profileResult = { ...functionTimes(p), phases: phaseTimes(p) }; }
    // 쪽 넘기기 — 넘김이 끝날 때 쪽을 다시 그리는 데 걸린 시간(책이 스스로 적는 finalizeRenderMs)을 세 번 읽는다.
    let turnResult = null;
    if (turn) {
      const frame = page.frames().find(f => /track59-sketchbook/.test(f.url()));
      const times = [];
      for (let i = 0; i < 3; i++) {
        const before = await frame.evaluate(() => window.__TRACK59__.getState().page);
        await frame.evaluate(() => window.__TRACK59__.turnNext());
        await frame.waitForFunction(b => { const s = window.__TRACK59__.getState(); return s.machineState === 'IDLE' && s.page !== b; }, before, { timeout: 20000 });
        await page.waitForTimeout(200);
        times.push(await frame.evaluate(() => window.__TRACK59__.getState().finalizeRenderMs));
      }
      turnResult = { finalizeRenderMs: times };
    }
    // 목차 열기(보는 자리가 맨 끝 순간일 때 가장 길다) — 첫 그림 뒤의 일이라 첫 그림 시간에는 넣지 않고 따로 적는다.
    let tocResult = null;
    if (toc) {
      const frame = page.frames().find(f => /track59-sketchbook/.test(f.url()));
      await frame.evaluate(() => { const last = window.LTDEMO.moments.at(-1).id; window.__TRACK59__.jumpToMoment(last); });
      await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE');
      await page.waitForTimeout(300);
      tocResult = await frame.evaluate(() => new Promise(resolve => {
        const started = performance.now();
        window.__TRACK59__.openArchive();
        const sync = performance.now() - started;
        requestAnimationFrame(() => requestAnimationFrame(() => resolve({ syncMs: Math.round(sync * 10) / 10, paintedMs: Math.round((performance.now() - started) * 10) / 10, items: document.querySelectorAll('#archivePanel .journey-item').length })));
      }));
    }
    const data = await page.evaluate(() => {
      const M = window.__lt1871;
      const out = { marks: M.marks, nav: M.nav, buildSpreadsMs: M.buildSpreadsMs ?? null, renders: M.renders || [] };
      const toEpoch = (e, origin) => ({ name: e.name.replace(location.origin, ''), type: e.initiatorType, start: origin + e.startTime, end: origin + e.responseEnd, size: e.transferSize, enc: e.encodedBodySize });
      const entries = performance.getEntriesByType('resource').map(e => toEpoch(e, performance.timeOrigin));
      let inner = [];
      try { const fr = document.querySelector('#view'); const w = fr?.contentWindow; inner = w.performance.getEntriesByType('resource').map(e => toEpoch(e, w.performance.timeOrigin)); } catch {}
      out.resources = [...entries, ...inner].filter(e => /\/api\/public\/shares\//.test(e.name) || /\.(js|mjs|css|html)(\?|$)/.test(e.name)).map(e => ({ n: e.name.slice(0, 90), s: Math.round(e.start * 10) / 10, e: Math.round(e.end * 10) / 10, b: e.size }));
      const fr = document.querySelector('#view');
      const d = fr?.contentDocument;
      out.dom = d ? { nodes: d.getElementsByTagName('*').length, moments: d.querySelectorAll('.moment').length, journey: d.querySelectorAll('.journey-item').length, imgs: d.images.length, iframes: d.querySelectorAll('iframe').length } : null;
      out.shellNodes = document.getElementsByTagName('*').length;
      const st = d?.defaultView?.__TRACK59__?.getState?.();
      out.state = st ? { page: st.page, total: st.total, view: st.view } : null;
      out.heap = performance.memory ? performance.memory.usedJSHeapSize : null;
      return out;
    });
    const nav = data.nav;
    const rel = v => (v == null ? null : Math.round((v - nav) * 10) / 10);
    const apiRes = data.resources.find(r => /\/api\/public\/shares\//.test(r.n));
    const result = {
      visibleMs: rel(data.marks.visible), visibleWallMs: visibleWall,
      firstPageDomMs: rel(data.marks['first-page-dom']), bookFrameStartMs: rel(data.marks['book-frame-start']),
      bookDclMs: rel(data.marks['book-dcl']), bookLoadMs: rel(data.marks['book-load']), viewShownMs: rel(data.marks['view-shown']), emptyHiddenMs: rel(data.marks['empty-hidden']), viewPaintedCallMs: rel(data.marks['view-painted-call']), ltdemoReadyMs: rel(data.marks['ltdemo-ready']), buildSpreadsEndMs: rel(data.marks['build-spreads-end']),
      buildSpreadsMs: data.buildSpreadsMs == null ? null : Math.round(data.buildSpreadsMs * 10) / 10,
      apiStartMs: apiRes ? rel(apiRes.s) : null, apiEndMs: apiRes ? rel(apiRes.e) : null, apiBytes: apiRes ? apiRes.b : null,
      scriptMs: Math.round(metrics.ScriptDuration * 1000), layoutMs: Math.round(metrics.LayoutDuration * 1000), styleMs: Math.round(metrics.RecalcStyleDuration * 1000),
      taskMs: Math.round(metrics.TaskDuration * 1000), layoutCount: metrics.LayoutCount, styleCount: metrics.RecalcStyleCount, jsHeapMB: Math.round(metrics.JSHeapUsedSize / 1048576 * 10) / 10,
      renders: (data.renders || []).map(v => Math.round((v - nav) * 10) / 10), dom: data.dom, shellNodes: data.shellNodes, state: data.state, external, sameOrigin, errors: errors.slice(0, 5),
    };
    // 이 PC 전체가 이 한 번 동안 얼마나 바빴나(다른 세션의 일 때문에 값이 흔들리는지 보려고) — 전체 코어 평균 %.
    const cpuAfter = cpus().map(c => ({ ...c.times }));
    let busy = 0, all = 0;
    cpuAfter.forEach((after, i) => { const before = cpuBefore[i]; const total = Object.keys(after).reduce((sum, key) => sum + after[key] - before[key], 0); all += total; busy += total - (after.idle - before.idle); });
    result.cpuBusyPct = all ? Math.round(busy / all * 1000) / 10 : null;
    if (profileResult) result.profile = profileResult;
    if (callCounts) result.calls = callCounts;
    if (tocResult) result.toc = tocResult;
    if (turnResult) result.turn = turnResult;
    return result;
  } finally {
    await context.close();
  }
}

async function main() {
  const { values } = parseArgs({ options: { build: { type: 'string' }, counts: { type: 'string', default: '300,1000,2000,3000' }, repeat: { type: 'string', default: '5' },
    profile: { type: 'boolean' }, toc: { type: 'boolean' }, turn: { type: 'boolean' }, mix: { type: 'boolean' }, calls: { type: 'boolean' }, rebuild: { type: 'string' }, 'no-minify': { type: 'boolean' }, out: { type: 'string' }, views: { type: 'string', default: '1440x900,390x844' } } });
  assert.ok(values.build, '--build 빌드 폴더(또는 이름=폴더,이름=폴더)가 필요하다');
  const builds = values.build.split(',').map(item => { const at = item.indexOf('='); return at < 0 ? { label: 'build', dir: resolve(item) } : { label: item.slice(0, at), dir: resolve(item.slice(at + 1)) }; });
  if (values.rebuild) {
    // 옛 빌드를 쓰지 않고 지금 코드를 새로 빌드한다(순간 상한은 이 빌드 안에서만 올린다). 이름을 주면 그 이름의 폴더만 새로 만든다.
    const { build } = await import('vite');
    const patched = extendMomentLimit(await readFile(browserDomain, 'utf8'));
    for (const target of builds.filter(item => values.rebuild === 'all' || values.rebuild === 'true' || item.label === values.rebuild)) {
      // --rebuild는 그 폴더를 비우고 새로 만든다. 저장소 파일이나 dist/를 지우지 않도록 저장소 밖이나 out/ 아래만 받는다.
      const rel = relative(projectRoot, target.dir);
      assert.ok(rel.startsWith('..') || rel.startsWith('out' + sep), '--rebuild 폴더는 저장소 밖이나 out/ 아래여야 한다: ' + target.dir);
      await build({ root: projectRoot, logLevel: 'error', build: { outDir: target.dir, emptyOutDir: true, ...(values['no-minify'] ? { minify: false } : {}) },
        plugins: [{ name: 'measure-moment-limit', enforce: 'pre', transform(_source, id) {
          if (id.replaceAll('\\', '/').endsWith('/public/v41/domain.mjs')) return patched;
        } }] });
    }
  }
  for (const item of builds) assert.ok(existsSync(join(item.dir, 'v41', 'home.html')), '새로 빌드한 폴더가 아니다: ' + item.dir);
  const counts = values.counts.split(',').map(Number);
  const views = values.views.split(',').map(v => { const [width, height] = v.split('x').map(Number); return { width, height }; });
  const repeat = Number(values.repeat);
  register(new URL('?loader', import.meta.url));
  const [domain, http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility] = await Promise.all([
    import(serverDomain), import('../server/http.js'), import('../server/share-service.js'), import('../server/workspace-service.js'),
    import('../server/testing/memory-workspace-repo.js'), import('../server/testing/memory-share-repo.js'), import('../server/testing/memory-tree-visibility-repo.js')]);
  assert.ok(domain.MAX_MOMENTS >= LIMIT, '순간 상한이 ' + LIMIT + '보다 낮다: ' + domain.MAX_MOMENTS);
  const modules = { http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility };
  const responses = new Map();
  for (const count of counts) responses.set(count, await publicResponse(modules, fixture(count, domain.EMOTIONS, !!values.mix)));
  const patchedDomain = extendMomentLimit(await readFile(browserDomain, 'utf8'));
  const servers = [];
  for (const item of builds) { const web = await serveBuild(item.dir, patchedDomain); servers.push({ ...item, web, base: 'http://127.0.0.1:' + web.address().port }); }
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    // 번갈아: 한 바퀴마다 빌드 × 순간 수 × 화면을 모두 한 번씩 돈다(옛 것과 새 것이 같은 시간대의 같은 기계 상태에서 잰다).
    for (let rep = 1; rep <= repeat; rep++) {
      for (const count of counts) for (const viewport of views) for (const server of servers) {
        const row = { rep, build: server.label, count, viewport: viewport.width + 'x' + viewport.height, profile: !!values.profile, load1: Math.round((loadavg()[0] || 0) * 100) / 100 };
        try { Object.assign(row, await measureOnce({ browser, base: server.base, response: responses.get(count), viewport, profile: values.profile, calls: values.calls, toc: values.toc, turn: values.turn })); }
        catch (error) { row.error = String(error.message || error).slice(0, 300); }
        rows.push(row);
        console.error(rep + '/' + repeat, server.label, count, row.viewport, row.error ? '오류 ' + row.error : row.visibleMs + 'ms');
      }
    }
  } finally {
    await browser.close();
    for (const server of servers) await new Promise(resolve => { server.web.close(() => resolve()); server.web.closeAllConnections(); });
  }
  const report = { environment: { platform: platform(), cpu: cpus()[0]?.model, cores: cpus().length, memoryBytes: totalmem(), node: process.version }, builds: builds.map(item => item.label + '=' + item.dir),
    when: new Date().toISOString(), limit: LIMIT, responseBytes: Object.fromEntries([...responses].map(([k, v]) => [k, Buffer.byteLength(v)])), rows };
  if (values.out) { await mkdir(dirname(resolve(values.out)), { recursive: true }); await writeFile(values.out, JSON.stringify(report, null, 1)); }
  else console.log(JSON.stringify(report, null, 1));
}
if (!new URL(import.meta.url).search) await main();
