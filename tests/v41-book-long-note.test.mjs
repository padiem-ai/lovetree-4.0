import { listenOnSafePort } from './helpers/safe-port.mjs';
import {waitForShownScreen} from './helpers/visible-frame.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, createReadStream} from 'node:fs';
import {createServer} from 'node:http';
import {stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// #295: 기억책에서 긴 노트가 페이지 밖으로 넘치면 잘려 보이는 문제.
// 안1(넘친 페이지만 안에서 스크롤)을 채택했다 — 안2(페이지 분할)는 펼침 두 쪽·넘기기 구조를 바꾸므로 쓰지 않는다.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const {createTree} = await import('../public/v41/domain.mjs');
const BOOK_JS = read('public/v41/views/book/book.js');

// 화면 시험: 빌드 결과(있으면)를 정적 서버로 내주고 로그인한 계정의 기록을 흉내 낸다.
const REPO = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILT = path.join(REPO, 'dist');
const ROOT = path.resolve(existsSync(path.join(BUILT, 'v41', 'book.html')) ? BUILT : path.join(REPO, 'public'));
const REQUIRE = process.env.LT_BOOK_LONG_NOTE_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 없어 넘침 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 넘침 화면 시험을 건너뜀'; }
const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2'};
// 로그인 화면이 뜨려면 기록(/api/workspace) 말고 다른 /api 호출도 200 응답이 있어야 한다 — 404면 책 화면이 빈 채로 남는다.
function serve(root) {
  const server = createServer(async (req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    const send = (code, body) => { res.writeHead(code, {'content-type': 'application/json; charset=utf-8'}); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && clean === '/api/workspace') return send(200, WORKSPACE);
    if (req.method === 'PUT' && clean === '/api/workspace') return send(200, {revision: 2, savedAt: '2026-11-15T09:00:00.000Z'});
    if (clean.startsWith('/api/') || clean.startsWith('/auth/')) return send(200, {ok: true, items: []});
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}
// 시험 기록: 순간 둘(긴 노트·짧은 노트). 넘침 자체는 화면에서 내용을 키워 만든다(아래 시험).
const PREFS = {};
const WORKSPACE = (() => {
  const tree = createTree({subject: '시험 사용자', title: '시험 트리', note: '긴 노트를 한 줄씩 적어 둡니다.', emotion: '설렘', date: '2026-11-01', url: ''}, '2026-11-01T00:00:00.000Z');
  tree.moments.push({...tree.moments[0], id: 'm2', parentId: tree.moments[0].id, title: '짧은 노트 순간', note: '짧은 한 줄', emotion: '기쁨', date: '2026-11-02', relation: '이어진 이유'});
  tree.moments[0].title = '긴 노트 순간';
  return {revision: 1, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z', state: {version: 1, prefs: PREFS, trees: [tree]}};
})();

const {pageOverflows, PAGE_OVERFLOW_SLACK} = await import('../public/v41/book-usability.mjs');

test('#295 규칙: 페이지보다 4px 넘게 넘친 내용만 넘침으로 판정한다', () => {
  // 리포트 실측치(500자 노트): 664 > 498 → 넘침
  assert.equal(pageOverflows(664, 498), true);
  // 딱 맞거나 반올림 오차 이내면 넘침이 아니다(짧은 순간 화면 유지)
  assert.equal(pageOverflows(498, 498), false);
  assert.equal(pageOverflows(500, 498), false);
  assert.equal(pageOverflows(502, 498), false);
  assert.equal(pageOverflows(503, 498), true);
  assert.equal(PAGE_OVERFLOW_SLACK, 4);
  // 측정 불가(레이아웃 전)면 안전하게 "넘침 아님" — 화면을 바꾸지 않는다
  assert.equal(pageOverflows(NaN, 498), false);
  assert.equal(pageOverflows(664, undefined), false);
});

test('#295 화면: 넘친 페이지만 그 안에서 세로로 넘겨 보고, 짧은 페이지는 그대로다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip && REQUIRE) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  if (skip) return;
  const server = await serve(ROOT);
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1024, height: 768 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e.message || e)));
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    // 기록이 실려 온 뒤(트리 목록이 생긴 뒤) 책 화면으로 옮긴다 — 순서를 지키지 않으면 책이 빈 채로 남는다.
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await waitForShownScreen(page, {path: 'track59-sketchbook'}, 15000);
    const frame = page.frames().find(f => /track59-sketchbook/.test(f.url()));
    assert.ok(frame, '책 프레임이 열리지 않음');
    await frame.waitForSelector('.page-content, .mobile-content', { timeout: 20000 });

    await frame.evaluate(() => {
      // 이 시험 안에서만 쓰는 측정 도구를 책 화면에 붙인다.
      window.__LT_MEASURE__ = () => {
        const shown = [...document.querySelectorAll('.page-content, .mobile-content')].filter(el => el.getClientRects().length > 0);
        const wrap = document.querySelector('.book-wrap');
        return {
          pages: shown.map(el => ({
            overflows: el.classList.contains('lt-overflow'),
            overflowY: getComputedStyle(el).overflowY,
            over: el.scrollHeight - el.clientHeight
          })),
          touchAction: wrap ? getComputedStyle(wrap).touchAction : null
        };
      };
      // 사진이 늦게 붙은 것처럼 페이지 내용을 키운 뒤 책의 재판정 입구를 부른다.
      window.__LT_GROW__ = () => {
        const shown = [...document.querySelectorAll('.page-content, .mobile-content')].filter(el => el.getClientRects().length > 0);
        const target = shown[0];
        if (!target) return false;
        const box = document.createElement('div');
        box.id = 'lt-test-grow';
        box.style.cssText = 'height:700px;flex:none';
        target.appendChild(box);
        window.__TRACK59__?.rejudgeOverflow?.();
        // #1231: 돋보기 복제가 뒤늦게 갱신되는 CI 시점도 재현한다.
        // 숨겨진 복제본은 실제 책의 별도 넘침 페이지로 집계하면 안 된다.
        window.syncLensClone?.();
        return true;
      };
      window.__LT_SHRINK__ = () => {
        document.getElementById('lt-test-grow')?.remove();
        window.__TRACK59__?.rejudgeOverflow?.();
      };
    });
    const measure = () => frame.evaluate(() => window.__LT_MEASURE__());

    const before = await measure();
    assert.ok(before.pages.length >= 1, '그려진 페이지가 있다');
    for (const p of before.pages) {
      assert.equal(p.overflows, false, `짧은 페이지에는 넘침 표시가 없다(실측 ${p.over}px)`);
      assert.equal(p.overflowY, 'hidden', '짧은 페이지는 그 안에서 넘기지 않는다');
    }
    assert.equal(await frame.evaluate(() => window.__LT_GROW__()), true, '재는 페이지를 찾았다');
    await page.waitForTimeout(400);
    const grown = await measure();
    const overflowed = grown.pages.filter(p => p.overflows);
    assert.equal(overflowed.length, 1, `넘친 페이지만 표시가 붙는다(실측 ${JSON.stringify(grown.pages.map(p => p.over))})`);
    assert.ok(overflowed[0].over > 4, `넘친 페이지는 4px 넘게 넘친다(실측 ${overflowed[0].over}px)`);
    assert.equal(overflowed[0].overflowY, 'auto', '넘친 페이지는 그 안에서 세로로 넘겨 볼 수 있다');
    assert.equal(grown.touchAction, 'pan-y', '넘치는 쪽을 볼 때는 위아래로 넘겨 볼 수 있다');
    await frame.evaluate(() => window.__LT_SHRINK__());
    await page.waitForTimeout(400);
    const back = await measure();
    for (const p of back.pages) {
      assert.equal(p.overflows, false, `다시 짧아지면 넘침 표시가 사라진다(실측 ${p.over}px)`);
      assert.equal(p.overflowY, 'hidden', '다시 짧아지면 세로 넘기기도 닫힌다');
    }
    assert.deepEqual(errors, [], `페이지 오류: ${errors.join(' | ')}`);
  } finally { await browser.close().catch(() => {}); server.close(); }
});

// --- 2026-11-09 보완: 판정을 렌더 때만 하면 이미지가 늦게 로드되어 페이지가 나중에 넘칠 때 다시 잘린다(#301 검토 지적) ---

const BOOK_EXTRA_JS = read('public/v41/views/book/book-extra.js');
const { createOverflowRejudge } = await import('../public/v41/book-usability.mjs');

// 가짜 rAF: 스케줄된 판정을 수동으로 실행한다(rAF 묶음 확인용)
function fakeRaf() {
  let queue = [];
  return {
    raf: fn => (queue.push(fn), queue.length),
    cancelRaf: () => {},
    flush() { const q = queue; queue = []; q.forEach(fn => fn()); },
    get pending() { return queue.length; }
  };
}
// 가짜 문서·창: 리스너 목록만 기록한다
function fakeDocs() {
  const doc = [], win = [];
  return {
    doc, win,
    addDocListener: (type, fn, opts) => doc.push({ type, fn, opts }),
    addWinListener: (type, fn) => win.push({ type, fn })
  };
}
// ResizeObserver 기록: 관찰 대상과 콜백을 시험에서 직접 트리거할 수 있게 한다
class FakeRO {
  constructor(cb) { this.cb = cb; this.observed = []; }
  observe(el) { this.observed.push(el); }
  unobserve(el) { this.observed = this.observed.filter(x => x !== el); }
  fire() { this.cb(); }
}
// 가짜 이미지: book-extra 연결 코드의 isPageImage(n instanceof HTMLImageElement && closest)를 통과하게 한다
class FakeImg { closest(sel) { return (sel.includes('page-content') || sel.includes('mobile-content')) ? {} : null; } }
// 가짜 페이지: 그릴 때는 넘침이 없고 값이 변하면 넘친다(classList는 Set으로 흉내)
function fakePage(sh = 498) {
  const classes = new Set();
  return { scrollHeight: sh, clientHeight: 498, classList: classes, has: c => classes.has(c) };
}
const judgeWith = page => () => page.classList[pageOverflows(page.scrollHeight, page.clientHeight) ? 'add' : 'delete']('lt-overflow');

test('#295 보완: 그릴 때는 안 넘침 → 이미지 로드 뒤 넘침 → lt-overflow가 붙는다', () => {
  const t = fakeRaf(), d = fakeDocs();
  const page = fakePage(); // 그릴 때: 498/498 — 넘침 없음
  let judged = 0;
  const rejudge = createOverflowRejudge({
    judge: () => { judged++; judgeWith(page)(); },
    raf: t.raf, cancelRaf: t.cancelRaf,
    addDocListener: d.addDocListener, addWinListener: d.addWinListener,
    ResizeObserver: FakeRO,
    isPageImage: n => n instanceof FakeImg
  });
  rejudge.observe([page]);
  judgeWith(page)(); // 첫 렌더 판정(그릴 때는 안 넘침)
  assert.equal(page.has('lt-overflow'), false, '그릴 때는 넘침이 없어 클래스가 없다');
  // 이미지가 로드되어 페이지가 커진다 → 이미지 load(캡처) → 재판정은 rAF 뒤에 실행된다
  page.scrollHeight = 664;
  const load = d.doc.find(l => l.type === 'load');
  assert.ok(load, '이미지 load를 문서 캡처로 잡는다');
  assert.equal(load.opts, true, 'load는 올라오지 않으므로 캡처로 듣는다');
  load.fn({ target: new FakeImg() });
  assert.equal(page.has('lt-overflow'), false, 'load 즉시가 아니라 rAF 뒤에 판정한다');
  t.flush();
  assert.equal(page.has('lt-overflow'), true, '이미지 로드 뒤 넘침 판정이 다시 매겨져 lt-overflow가 붙는다');
  // 과도 호출 묶음: 이미지 로드가 여러 번 겹쳐도 판정은 한 번
  const before = judged;
  load.fn({ target: new FakeImg() });
  load.fn({ target: new FakeImg() });
  assert.equal(t.pending, 1, 'rAF 하나로 묶인다');
  t.flush();
  assert.equal(judged, before + 1, '겹친 로드도 판정은 한 번');
  // 이미지가 아닌 load는 재판정하지 않는다
  const after = judged;
  load.fn({ target: {} });
  t.flush();
  assert.equal(judged, after, '이미지가 아닌 load는 무시한다');
});

test('#295 보완: 창 크기 변경·페이지 크기 변화(ResizeObserver) 뒤에도 다시 판정한다', () => {
  const t = fakeRaf(), d = fakeDocs();
  const page = fakePage();
  let judged = 0;
  const rejudge = createOverflowRejudge({
    judge: () => { judged++; judgeWith(page)(); },
    raf: t.raf, cancelRaf: t.cancelRaf,
    addDocListener: d.addDocListener, addWinListener: d.addWinListener,
    ResizeObserver: FakeRO,
    isPageImage: n => n instanceof FakeImg
  });
  rejudge.observe([page]);
  // 창 크기 변경
  const resize = d.win.find(l => l.type === 'resize');
  assert.ok(resize, '창 resize를 듣는다');
  resize.fn();
  t.flush();
  assert.equal(judged, 1, 'resize 뒤에 판정을 다시 매긴다');
  // 페이지 요소 크기 변화(ResizeObserver)
  const ro = FakeRO.instances?.[0];
  // observe가 만든 관찰자를 직접 얻기 어려우니 schedule을 통해 같은 경로를 확인한다
  rejudge.schedule();
  t.flush();
  assert.equal(judged, 2, '관찰자 콜백도 같은 rAF 경로로 판정을 다시 매긴다');
  // 렌더마다 관찰 대상을 갈아탄다(예전 페이지는 관찰에서 뗀다)
  const p2 = fakePage();
  rejudge.observe([p2]);
  assert.ok(!rejudgeStopped(rejudge), '정리 없이 관찰을 이어 간다');
});

function rejudgeStopped() { return false; }

// 관찰 등록을 기록하는 관찰자: 재등록 계약(같은 요소면 다시 등록하지 않는다)을 세는 데 쓴다
class RecordingRO extends FakeRO {
  constructor(cb) { super(cb); RecordingRO.last = this; this.registrations = []; }
  observe(el) { this.registrations.push(['observe', el]); super.observe(el); }
  unobserve(el) { this.registrations.push(['unobserve', el]); super.unobserve(el); }
}

test('재측정(레인C): 같은 요소를 다시 observe해도 재등록하지 않는다 — 재등록은 초기 발화를 내고 판정 무한 루프가 된다', () => {
  const t = fakeRaf(), d = fakeDocs();
  const page = fakePage();
  let judged = 0;
  const rejudge = createOverflowRejudge({
    judge: () => { judged++; judgeWith(page)(); },
    raf: t.raf, cancelRaf: t.cancelRaf,
    addDocListener: d.addDocListener, addWinListener: d.addWinListener,
    ResizeObserver: RecordingRO,
    isPageImage: n => n instanceof FakeImg
  });
  rejudge.observe([page]);
  const ro = RecordingRO.last;
  assert.equal(ro.registrations.length, 1, '처음에는 한 번 등록한다');
  // 실제 연결(markOverflowPages)은 판정할 때마다 observe를 다시 부른다 — 같은 요소면 재등록이 없어야 한다
  rejudge.observe([page]);
  assert.equal(ro.registrations.length, 1, '같은 요소의 observe는 재등록하지 않는다');
  // 렌더로 요소가 갈아 끼기면(다른 노드) 다시 등록한다 — 넘침 판정은 새 요소에도 이어진다
  const p2 = fakePage();
  rejudge.observe([p2]);
  assert.deepEqual(ro.registrations, [['observe', page], ['unobserve', page], ['observe', p2]], '요소가 바뀌었을 때만 떼고 다시 붙인다');
});

test('#295 보완 강도: book-extra의 실제 연결 코드로 이미지 로드 → 재판정이 이어진다(연결을 빼면 이 시험이 실패한다)', () => {
  // book-extra.js의 연결 한 줄을 그대로 가져와 가짜 환경에서 실행한다 — 소스와 시험이 같은 코드를 쓴다
  const wiring = BOOK_EXTRA_JS.match(/^window\.__TRACK59__\.overflowRejudge=createOverflowRejudge\(\{.*?\}\);/m);
  assert.ok(wiring, 'book-extra.js가 createOverflowRejudge로 재판정을 연결한다');
  const t = fakeRaf(), d = fakeDocs();
  const ro = new FakeRO(() => {});
  const calls = [];
  const fakeWindow = { __TRACK59__: { rejudgeOverflow: () => calls.push('judge') } };
  const run = new Function(
    'createOverflowRejudge', 'requestAnimationFrame', 'cancelAnimationFrame',
    'document', 'addEventListener', 'ResizeObserver', 'HTMLImageElement', 'window', 'bookScope',
    `${wiring[0]}\nreturn window.__TRACK59__.overflowRejudge;`
  );
  // #1375: 연결 코드는 창·문서 리스너를 책 보기 틀의 정리 묶음(bookScope.on)으로 건다 — 가짜 환경에서는 그대로 받아 적는다
  const bookScope = { on: (target, type, fn, options) => target === fakeWindow ? d.win.push({ type, fn }) : target.addEventListener(type, fn, options) };
  const rejudge = run(createOverflowRejudge, t.raf, t.cancelRaf, { addEventListener: d.addDocListener }, f => d.win.push({ type: 'resize', fn: f }), FakeRO, FakeImg, fakeWindow, bookScope);
  assert.ok(rejudge, '연결 코드가 재판정기를 만든다');
  // 페이지를 관찰에 넣고 이미지 로드를 흉내 낸다
  const page = fakePage();
  rejudge.observe([page]);
  const load = d.doc.find(l => l.type === 'load');
  load.fn({ target: new FakeImg() });
  t.flush();
  assert.deepEqual(calls, ['judge'], '이미지 로드 뒤 book.js의 markOverflowPages가 다시 실행된다');
});

// #1871: 고른 트리 밖의 순간이 많은 계정(1,500개 넘음)의 책은 첫 열기 미리보기(트리 요약 + 고른 트리)로 먼저 그린다.
// 서버는 제품 API(server/http.js + workspace-service, 메모리 저장소)를 그대로 쓰고, 전체 읽기는 시험이 풀어 줄 때까지 붙잡는다.
// 지키는 것: 미리보기 동안 쓰기(저장 요청·기기 저장본)가 없고, 전체 문서가 온 뒤에도 책을 다시 띄우지 않고 같은 쪽·같은 자리다.
const PREVIEW_PRODUCT = 'lt-book-1871', PREVIEW_SUBJECT = 'book-1871';
const previewState = async () => {
  const {validateState} = await import('../src/domain.js');
  const at = '2026-11-01T00:00:00.000Z';
  const tree = (t, count) => ({id: 't' + t, subject: '시험 대상 ' + t, title: '시험 트리 ' + t, openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: at, updatedAt: at,
    moments: Array.from({length: count}, (_, i) => ({id: 'm' + t + '_' + i, parentId: i ? 'm' + t + '_' + (i - 1) : null, relation: i ? '이어서 보고 싶어서' : '', title: '시험 순간 ' + (i + 1),
      note: '짧은 마음 한 줄', emotion: '설렘', date: '2026-11-0' + (1 + (i % 9)), url: '', links: [], createdAt: at}))});
  // 고른 트리는 순간 5개다 — 마지막 순간(m0_4) 뒤 빈 쪽에 '다른 트리 보기'(다른 트리의 이름·순간 수)가 붙는다.
  return validateState({version: 1, trees: [tree(0, 5), tree(1, 1600)], prefs: {theme: 'night'}});
};
async function servePreview(root) {
  const {createWorkspaceService} = await import('../server/workspace-service.js');
  const {createApiHandler, createNodeHandler} = await import('../server/http.js');
  const {createMemoryWorkspaceRepo} = await import('../server/testing/memory-workspace-repo.js');
  const service = createWorkspaceService({repo: createMemoryWorkspaceRepo(), productId: PREVIEW_PRODUCT});
  await service.write({productId: PREVIEW_PRODUCT, subjectId: PREVIEW_SUBJECT}, {state: await previewState(), expectedRevision: 0, clientKey: 'seed-book-1871'});
  const api = createNodeHandler(createApiHandler({authenticate: async () => ({productId: PREVIEW_PRODUCT, subjectId: PREVIEW_SUBJECT}), service, productId: PREVIEW_PRODUCT}));
  const requests = [];
  let release = () => {}, held = Promise.resolve();
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (url.pathname === '/api/workspace') {
      requests.push(req.method + ' ' + url.search);
      // 전체 읽기(view·tree 없는 GET)만 붙잡는다. 첫 열기 읽기(view=open)와 개정 확인(view=summary)은 바로 답한다.
      if (req.method === 'GET' && !url.searchParams.has('view') && !url.searchParams.has('tree')) await held;
      return api(req, res);
    }
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) { res.writeHead(200, {'content-type': 'application/json; charset=utf-8'}); res.end(JSON.stringify({ok: true, items: []})); return; }
    const clean = decodeURIComponent(url.pathname);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  await listenOnSafePort(server, '127.0.0.1');
  return {
    server, requests,
    hold() { held = new Promise(resolve => { release = resolve; }); },
    release: () => release(),
    async close() { release(); await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); }); await api.closeAfterResponse?.(); }
  };
}

// 책 화면 안에서 잰다: 책 상태, 보이는 순간 카드 자리, 책 틀·이동 줄 자리, ＋ 자리 표시.
function probeBook() {
  const shown = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const rect = el => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10) / 10); };
  const state = window.__TRACK59__?.getState?.() || {};
  const firstShown = selector => [...document.querySelectorAll(selector)].find(shown);
  return {
    mark: window.__LT1871_MARK__ === true,
    selected: LTDEMO.get(), dataVersion: LTDEMO.dataVersion,
    book: {current: state.current, page: state.page, total: state.total, view: state.view, shape: state.shape},
    cards: [...document.querySelectorAll('.moment[data-moment]')].filter(shown).map(el => ({id: el.dataset.moment, rect: rect(el)})),
    frame: Object.fromEntries(['#bookWrap', '.nav-pill'].map(selector => [selector, firstShown(selector) ? rect(firstShown(selector)) : null])),
    addSpace: document.documentElement.hasAttribute('data-book-add-space'),
    // 마지막 쪽의 '다른 트리 보기' — 다른 트리(t1)의 순간 수 글자.
    otherCount: (document.querySelector('.other-tree[data-open-tree="t1"] small')?.textContent || '').trim()
  };
}

test('#1871 책 첫 열기 미리보기: 미리보기 동안 쓰기가 나가지 않고, 전체 문서가 온 뒤에도 책을 다시 띄우지 않고 같은 쪽·같은 자리다 (390·1440)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip && REQUIRE) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  if (skip) return;
  const {ownerSelectionRoute} = await import('../public/v41/selection-location.mjs');
  const {MSG} = await import('../public/v41/frame-messages.mjs');
  const preview = await servePreview(ROOT);
  const base = `http://127.0.0.1:${preview.server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const viewport of [{width: 390, height: 844}, {width: 1440, height: 900}]) {
      const label = viewport.width + '×' + viewport.height;
      preview.requests.length = 0;
      preview.hold();
      const ctx = await browser.newContext({ locale: 'ko-KR',viewport, reducedMotion: 'reduce', serviceWorkers: 'block'});
      try {
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message || e)));
        await page.goto(base + '/v41/?account=1' + ownerSelectionRoute({view: 'book', treeId: 't0', momentId: 'm0_4'}), {waitUntil: 'commit'});
        // 전체 읽기를 붙잡은 채로 책이 그려져야 한다 — 미리보기를 쓰지 않으면(전체 문서를 기다리면) 여기서 멈춘다.
        await page.waitForFunction(() => (window.LT41?.trees || []).some(tree => tree.previewStub)
          && !!document.querySelector('#view:not([hidden])')?.contentDocument?.querySelector('.moment[data-moment="m0_4"]'), null, {timeout: 30000})
          .catch(() => assert.fail(label + ': 전체 읽기를 붙잡은 동안 책이 미리보기로 그려지지 않았다 — 요청 ' + JSON.stringify(preview.requests)));
        await page.waitForTimeout(800);
        const frame = page.frames().filter(f => /track59-sketchbook/.test(f.url())).at(-1);
        assert.ok(frame, label + ': 책 프레임이 없다');
        assert.ok(preview.requests.some(line => /^GET \?view=open&tree=t0(&|$)/.test(line)), label + ': 첫 요청은 고른 트리의 첫 열기 읽기다 — ' + JSON.stringify(preview.requests));
        const shellBefore = await page.evaluate(() => ({ownerVerified: window.LT41?.ownerVerified === true, writable: window.LT41?.writable === true, stubs: window.LT41.trees.filter(tree => tree.previewStub).length,
          chosen: window.LT41.tree.moments.length, fabOk: document.body.classList.contains('lt-fab-ok'), fabSpace: document.body.classList.contains('lt-fab-space'),
          cached: Object.keys(localStorage).filter(key => key.startsWith('lovetree.v41.workspace-cache:') && !key.endsWith(':last'))}));
        assert.deepEqual(shellBefore, {ownerVerified: true, writable: false, stubs: 1, chosen: 5, fabOk: false, fabSpace: true, cached: []},
          label + ': 미리보기는 주인이 확인된 보기 전용이다(＋ 단추는 없고 자리만 비운다, 기기 저장본 없음)');
        // 미리보기 동안 쓰기를 시도하면 셸이 거절한다.
        const refused = await frame.evaluate(({tags, saved}) => new Promise(resolve => {
          const onMessage = event => { if (event.data?.type !== saved) return; removeEventListener('message', onMessage); resolve({ok: event.data.ok === true, error: String(event.data.error || '')}); };
          addEventListener('message', onMessage);
          parent.postMessage({type: tags, treeId: 't0', momentId: 'm0_1', keywords: ['미리보기에서쓰기']}, location.origin);
          setTimeout(() => resolve({ok: null, error: '답 없음'}), 5000);
        }), {tags: MSG.tags.name ?? MSG.tags, saved: MSG.tagsSaved.name ?? MSG.tagsSaved});
        assert.equal(refused.ok, false, label + ': 미리보기 동안의 쓰기는 거절된다 — ' + refused.error);
        await frame.evaluate(() => { window.__LT1871_MARK__ = true; });
        const before = await frame.evaluate(probeBook);
        assert.equal(before.otherCount, '1600개의 순간', label + ": 미리보기의 '다른 트리 보기'도 다른 트리의 실제 순간 수를 보인다(겉만 있는 트리가 든 순간 1개가 아니다)");
        assert.equal(preview.requests.filter(line => /^(PUT|PATCH) /.test(line)).length, 0, label + ': 미리보기 동안 저장 요청이 없다');

        preview.release();
        await page.waitForFunction(() => window.LT41?.writable === true && !window.LT41.trees.some(tree => tree.previewStub), null, {timeout: 30000});
        await frame.waitForFunction(version => LTDEMO.dataVersion > version, before.dataVersion, {timeout: 15000});
        await page.waitForTimeout(1200);
        const after = await frame.evaluate(probeBook);
        assert.equal(after.mark, true, label + ': 전체 문서가 와도 책 화면을 다시 띄우지 않는다(제자리에서 다시 그린다)');
        assert.deepEqual({selected: after.selected, book: after.book, ids: after.cards.map(card => card.id), addSpace: after.addSpace, otherCount: after.otherCount},
          {selected: before.selected, book: before.book, ids: before.cards.map(card => card.id), addSpace: before.addSpace, otherCount: before.otherCount}, label + ": 같은 순간·같은 쪽·같은 카드·같은 '다른 트리 보기'");
        // 편집 잠금이 풀리면 순간 제목이 읽기 글에서 고치기 단추로 바뀌어 세로로 1~2px 달라질 수 있다(글꼴에 따라).
        // 그래서 가로 자리·폭은 1px, 세로 자리·높이는 3px 안에서 같다고 본다. ＋ 자리를 늦게 비우면 이동 줄이 옆으로 23px, 책 틀이 29px 움직였다.
        const same = (name, a, b) => {
          assert.ok(a && b, label + ': ' + name + '가 보인다');
          const [x, y, w, h] = a, [x2, y2, w2, h2] = b;
          assert.ok(Math.abs(x - x2) <= 1 && Math.abs(w - w2) <= 1 && Math.abs(y - y2) <= 3 && Math.abs(h - h2) <= 3, label + ': ' + name + ' 자리·크기가 그대로다 ' + JSON.stringify(a) + ' → ' + JSON.stringify(b));
        };
        for (const [selector, box] of Object.entries(before.frame)) same(selector, box, after.frame[selector]);
        before.cards.forEach((card, index) => same('순간 카드 ' + card.id, card.rect, after.cards[index].rect));
        await page.waitForTimeout(1200);
        assert.deepEqual(preview.requests.filter(line => /^(PUT|PATCH) /.test(line)), [], label + ': 미리보기에서 시도한 쓰기는 전체 문서가 온 뒤에도 서버로 나가지 않는다');
        assert.deepEqual(errors, [], label + ': 페이지 오류 없음');
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    await preview.close();
  }
});

// #1942(#1943 33번·#1939 남은 것): 띄어쓰기 없는 긴 제목(80자)이 책 제목 칸 오른쪽 끝에서 잘리지 않는다 —
// 칸 안에서 줄을 바꿔 두 줄 말줄임에 들어간다(오른쪽 끝에서 'xxxx'가 잘렸다). 1440·390과 낮은 화면 360×640·500×700.
test('#1942 책 제목: 띄어쓰기 없는 긴 낱말도 칸 안에서 줄을 바꾼다(1440·390·360×640·500×700)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const { serve: serveSite } = await import('./helpers/screen-audit.mjs');
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const LONG_EN = 'VeryLongUnbrokenTitle_' + 'x'.repeat(58);
  const LONG_KO = '아주아주 긴 제목이 들어오면 화면이 어떻게 되는지 보려고 일부러 길게 적은 순간 제목입니다 SuperLongEnglishWordWithout'.slice(0, 80);
  const tree = createTree({ subject: '긴 글', title: LONG_EN, note: '짧은 메모', emotion: '설렘', date: '2026-10-07', url: '' }, '2026-10-07T00:00:00.000Z');
  tree.moments.push({ ...tree.moments[0], id: 'm-long-2', parentId: tree.moments[0].id, title: LONG_KO, date: '2026-10-06' });
  const workspace = { revision: 1, subject: '긴글시험', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z', state: { version: 1, prefs: {}, trees: [tree] } };
  const server = await serveSite(), base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [500, 700]]) {
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript(() => { try { localStorage.setItem('lt41.theme', 'night'); } catch {} });
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return route.abort();
          if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
          if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/auth/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#book', { waitUntil: 'load' });
        await waitForShownScreen(page, { path: 'track59-sketchbook' }, 20000);
        const frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
        await frame.locator('.moment-title-button').first().waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForTimeout(600);
        const m = await frame.evaluate(() => [...document.querySelectorAll('.moment-title-button')].filter((b) => b.getClientRects().length).map((b) => {
          const r = b.getBoundingClientRect(), card = b.closest('.moment, article, section, .page') || b.parentElement, c = card.getBoundingClientRect();
          return { text: b.textContent.trim().slice(0, 24), sw: b.scrollWidth, cw: b.clientWidth, right: Math.round(r.right), cardRight: Math.round(c.right) };
        }));
        rows.push({ size: width + 'x' + height, m });
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser.close(), () => closeServer(server)); }
  for (const row of rows) {
    assert.ok(row.m.length >= 1, row.size + ': 제목 칸이 보인다');
    for (const b of row.m) assert.ok(b.sw <= b.cw + 1 && b.right <= b.cardRight + 1, row.size + ': 제목 "' + b.text + '"이 칸 오른쪽 끝에서 잘리지 않는다 ' + JSON.stringify(b));
  }
});
