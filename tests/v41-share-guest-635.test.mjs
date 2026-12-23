import { listenOnSafePort } from './helpers/safe-port.mjs';
// #635 PR A: 감상 화면(공유 링크·예시)의 고장 2개 + 문구 정리 — 데이터·규칙은 그대로, 화면만.
// #635 PR B(2026-11-15, 대표 캡처 지적 3가지)를 같은 잡에서 검사한다:
//   5. 안내 패널 다듬기 — 패널 여백이 네 방향 같게(#guidePanel id 누락 수리), 열자마자 닫기 포커스 테두리 없음(초점은 제목),
//      word-break:keep-all, 단추는 오른쪽 아래·주 단추가 오른쪽 끝.
//   6. 공유 책 마지막 장 — 책장 넘기기 힌트 상자(.turn-why)가 글 위에 반투명으로 겹치지 않는다(감상에서는 내지 않는다),
//      공책 줄이 글 줄 높이(31px 격자)와 맞고, 390에서 책이 남은 화면을 쓴다.
//   7. 영상 칸 — 재생 전 빈 크림 상자 금지: 보관 썸네일을 먼저, 없거나 깨지면 제목 글 카드.
//   좌표·DOM 검사(elementFromPoint)로 확인한다 — 눈 확인에 기대지 않는다.
// 1. 책 마지막 장 'undefined': otherTreesBlock()이 readOnly에서 맨 return(=undefined)을 문자열에 붙였다.
//    감상 화면에서는 '다음 이야기' 안내 자체를 감추고, 내 트리에서는 안내 문장+단추를 그대로 둔다.
// 2. 첫 화면 '어떻게 쓰나요': 별도 사용법 안내 화면이 없다(home.js #388 주석 — "기존 안내가 없어 둘러보기와 같은 동작").
//    새로 만들지 않는다. 대신 같은 첫 화면의 안내 패널(orbit-dialog 틀)을 열게 하고, 둘러보기가 같이 열리지 않는지 검사한다.
// 3. 감상 화면의 빈 값 안내('다음 순간으로 이어진 이유: 이어진 이유를 아직 적지 않았어요')는 감춘다 — 내 트리는 그대로.
// 4. 제목 중복: 사용자 제목과 유튜브 제목이 같으면(앞뒤 공백·대소문자 무시) '▶ 유튜브 제목' 줄을 감춘다.
// 크롬이 없는 곳에서는 화면 시험을 건너뛰고, LT_635A_REQUIRE=1(미리보기 검사)에서는 건너뜀을 실패로 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectYoutubeIframe, countYoutubeAutoplay } from './helpers/youtube-embed-audit.mjs';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILT = path.join(REPO, 'dist');
const ROOT = path.resolve(existsSync(path.join(BUILT, 'v41', 'home.html')) ? BUILT : path.join(REPO, 'public'));
const read = (rel) => readFileSync(path.join(REPO, rel), 'utf8');

let chromium, skip = false;
const REQUIRE = process.env.LT_635A_REQUIRE === '1';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #635 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #635 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(path.join(ROOT, 'v41', 'home.html'))) skip = `빌드 결과가 없어 #635 화면 시험을 건너뜀(${ROOT}/v41/home.html 없음 — npx vite build 필요)`;

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function serve() {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const clean = decodeURIComponent(url.pathname);
    if (clean === '/story-end-host.html') {
      const count = Math.max(1, Math.min(9, parseInt(url.searchParams.get('n') || '3', 10) || 3));
      const owned = url.searchParams.get('mode') !== 'visit';
      res.writeHead(200, { 'content-type': MIME['.html'] });
      res.end(hostHTML(owned ? 'server' : 'share', owned, storyEndTree(count)));
      return;
    }
    if (EXTRA_ROUTES[clean]) { res.writeHead(200, { 'content-type': MIME['.html'] }); res.end(EXTRA_ROUTES[clean]); return; }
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
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

// 시험 트리: 순간 3개 사슬. 첫 순간은 유튜브(사용자 제목이 영상 제목과 대소문자만 다르다),
// 둘째는 연결 이유가 있고, 셋째(마지막)는 연결 이유가 비어 있다.
const VIDEO_TITLE = 'Super Shy — Official MV';
const tree = (() => {
  const moments = [
    { id: 'm1', title: 'super shy — official mv', date: '2026-11-01', emotion: '설렘', note: '첫 날의 글', parentId: null, relation: '', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', mediaMetadata: { title: VIDEO_TITLE, channel: '예시 채널' }, x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public' },
    { id: 'm2', title: '둘째 순간', date: '2026-11-02', emotion: '행복', note: '이어지는 글', parentId: 'm1', relation: '같이 들어서', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'sky', keywords: ['무대'], privacy: 'public' },
    { id: 'm3', title: '마지막 순간', date: '2026-11-03', emotion: '그리움', note: '끝의 글', parentId: 'm2', relation: '', url: '', mediaMetadata: null, x: null, y: null, rot: 0, color: 'gold', keywords: [], privacy: 'public' }
  ];
  const edges = [
    { id: 'e2', kind: 'parent', from: 'm1', to: 'm2', reason: '같이 들어서' },
    { id: 'e3', kind: 'parent', from: 'm2', to: 'm3', reason: '' }
  ];
  return { id: 't1', title: '시험 트리', moments, edges };
})();

function visitFixtureTree(id, subject, time='2026-11-28T00:00:00.000Z') {
  return {...tree,id,subject,coverMomentId:'',coverDesign:'',inbox:false,createdAt:time,updatedAt:time,
    moments:tree.moments.map(moment=>({...moment,createdAt:time,links:[]}))};
}

// 감상(공유) 호스트: 셸처럼 LT41.source='share'를 iframe에 넘긴다. 셸이 받을 메시지를 통째로 기록한다.
const hostHTML = (source, owned, contentTree = tree) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>호스트</title></head><body data-member="${owned ? 'in' : 'out'}" data-record-source="${source}">
<script>window.LT41={source:${JSON.stringify(source)},writable:${owned},owned:${owned},momentId:'m1',prefs:{},tree:${JSON.stringify(contentTree)},trees:[${JSON.stringify(contentTree)}]};window.LT41_MESSAGES=[];addEventListener('message',(e)=>{if(e.data&&String(e.data.type||'').startsWith('lt41-'))window.LT41_MESSAGES.push(e.data.type)});</script>
<iframe src="/v41/views/track59-sketchbook.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

// #2348 시험 트리: 순간 수만 바꾸는 사슬(가짜 자료, 외부 요청 없음).
function storyEndTree(count) {
  const moments = Array.from({ length: count }, (_, i) => ({
    id: 'm' + (i + 1), title: (i + 1) + '번째 순간', date: '2026-11-0' + (i + 1), emotion: '설렘',
    note: (i + 1) + '번째 글', parentId: i === 0 ? null : 'm' + i, relation: '', url: '', mediaMetadata: null,
    x: null, y: null, rot: 0, color: 'rose', keywords: [], privacy: 'public',
    createdAt: '2026-11-28T00:00:00.000Z', links: []
  }));
  const edges = Array.from({ length: Math.max(0, count - 1) }, (_, i) => ({ id: 'e' + (i + 2), kind: 'parent', from: 'm' + (i + 1), to: 'm' + (i + 2), reason: '' }));
  return { id: 't1', title: '시험 트리', subject: '시험 트리', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-28T00:00:00.000Z', moments, edges };
}

// 첫 화면 호스트: 로그아웃 상태(셸이 home.html을 iframe으로 여는 것과 같은 틀).
const homeHostHTML = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>첫 화면 호스트</title></head><body data-member="out" data-record-source="file" data-tree-count="0">
<script>window.LT41={source:'file',member:'out',treeCount:0,trees:[],prefs:{}};window.LT41_MESSAGES=[];addEventListener('message',(e)=>{if(e.data&&String(e.data.type||'').startsWith('lt41-'))window.LT41_MESSAGES.push(e.data.type)});</script>
<iframe src="/v41/home.html" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;

const CAPTURE_DIR = process.env.LT_SHARE635_CAPTURE_DIR || path.join(tmpdir(), 'lt-share635-captures');
const shot = (page, name) => { mkdirSync(CAPTURE_DIR, { recursive: true }); return page.screenshot({ path: path.join(CAPTURE_DIR, name + '.png'), fullPage: false }); };
// #1443 3단계(11-27 결정 2): 공유 주소(#share/…)는 들어오는 길로만 — 방문 화면 구조로 열려 방문 읽기(/api/public/visits/…)를 쓴다.
// 시험 서버는 공유 응답과 같은 자료(트리·시작 순간·보기)를 방문 모양으로 감싸 준다.
const asVisit = (body) => ({ ok: true, visit: { shareId: body.share.id, view: body.share.view || 'book', entryMomentId: body.share.entryMomentId, prefs: {}, ...(body.share.owner ? { owner: body.share.owner } : {}), aiTester: body.aiTester === true, omittedPrivateMedia: body.omittedPrivateMedia || 0 }, tree: body.tree, shelf: [] });

async function openBook(browser, url, { width = 1440, height = 900, theme = 'night', route = null, mobile = false, motion = 'reduce' } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, isMobile: mobile, hasTouch: mobile, reducedMotion: motion });
  await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  if (route) await context.route('**://i.ytimg.com/**', route);
  const problems = [];
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push('pageerror: ' + String(e).slice(0, 200)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => f !== page.mainFrame() && /track59-sketchbook/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '책 프레임이 열린다');
  await frame.waitForFunction(() => !!document.querySelector('.moment'), null, { timeout: 20000 });
  await page.waitForTimeout(800);
  return { context, page, frame, problems };
}

// 화면 글자 전체에서 흔적 값(undefined·null·NaN·[object Object])을 찾는다.
const scanPage = (frame) => frame.evaluate(() => {
  const text = (document.body?.innerText || '') + ' ' + (document.body?.textContent || '');
  return ['undefined', 'null', 'NaN', '[object Object]'].filter((bad) => text.includes(bad));
});

// 첫 장부터 마지막 장까지 전부 넘기며 매 장마다 흔적 값을 검사한다.
async function sweepPages(frame, { expectGuide = null } = {}) {
  const found = [];
  for (let i = 0; i < 40; i++) {
    const bad = await scanPage(frame);
    if (bad.length) found.push({ page: i, bad });
    const next = frame.locator('#nextBtn');
    if (await next.isDisabled()) break;
    await next.click();
    await frame.waitForTimeout(450);
  }
  return found;
}

// #635 PR B: 겹침 검사 — 보이는 글자 요소끼리 겹치거나, 다른 요소에 가려지면(점 검사) 실패다.
// 판정은 좌표·DOM으로 한다(눈 확인 금지). 부모-자식 관계는 겹침이 아니다.
const scanOverlap = (frame) => frame.evaluate(() => {
  const seen = (el) => {
    // 요소 자신뿐 아니라 조상 사슬도 본다 — 렌즈 복제본(#lens)·닫힌 패널은 opacity:0로만 숨겨져 있어
    // 요소 하나만 보면 '보이는 것'으로 잘못 잡힌다(#635 PR B).
    for (let n = el; n; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
    }
    const r = el.getBoundingClientRect();
    if (!(r.width > 2 && r.height > 2)) return false;
    // 화면 밖(닫힌 패널이 transform으로 치워진 것 등)은 겹침 판정에서 뺀다.
    return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const texts = [...document.querySelectorAll('h1,h2,h3,h4,p,span,b,strong,small,li,button,a,label')]
    .filter((el) => !el.closest('#lens,#mobileLensStage') && seen(el) && (el.textContent || '').trim() && !el.closest('.flip-sheet,[hidden]'));
  const issues = [];
  const related = (a, b) => a === b || a.contains(b) || b.contains(a);
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (related(a, b)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
    const oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 4 && oy > 4) issues.push({ a: String(a.className || a.tagName).slice(0, 40), b: String(b.className || b.tagName).slice(0, 40) });
  }
  const covered = [];
  for (const el of texts) {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || related(top, el)) continue;
    // 렌즈 복제본(#lens·#mobileLensStage, 보이지 않는 거울)은 실제로 가리는 것이 아니다.
    if (top.closest('#lens,#mobileLensStage')) continue;
    covered.push({ el: String(el.className || el.tagName).slice(0, 40), by: String(top.className || top.tagName).slice(0, 40) });
  }
  return { issues, covered };
});

// #635 PR B: 책장 넘기기 힌트 상자가 감상에서는 보이지 않는다 + 390에서 책이 남은 화면을 쓴다.
const scanBookLayout = (frame) => frame.evaluate(() => {
  const tw = document.querySelector('#turnWhy');
  const mp = document.querySelector('.mobile-page')?.getBoundingClientRect();
  const wrap = document.querySelector('.book-wrap')?.getBoundingClientRect();
  return {
    turnWhyShown: tw ? tw.classList.contains('show') : null,
    turnWhyOpacity: tw ? Number(getComputedStyle(tw).opacity) : null,
    pageBottom: mp ? Math.round(mp.bottom) : null,
    wrapBottom: wrap ? Math.round(wrap.bottom) : null,
    viewport: innerHeight
  };
});

test('#635 규칙(단위): connectionLine·userTitleText가 감상·중복 규칙을 지킨다', async () => {
  const { connectionLine, userTitleText, titleView } = await import('../public/v41/book-usability.mjs');
  // 내 트리: 이유가 비면 안내 문장(예전 그대로).
  assert.equal(connectionLine('다음', ''), '다음 순간으로 이어진 이유: 이어진 이유를 아직 적지 않았어요');
  // 감상 화면: 이유가 비면 줄 자체가 없다. 이유가 있으면 그대로 보인다.
  assert.equal(connectionLine('다음', '', { hideEmptyWhy: true }), null);
  assert.equal(connectionLine('다음', '함께 뛰었으니까', { hideEmptyWhy: true }), '다음 순간으로 이어진 이유: 함께 뛰었으니까');
  // 제목 중복: 앞뒤 공백·대소문자가 달라도 같은 제목이면 '내 제목'은 없는 것이 된다(영상 제목 하나만 보인다).
  assert.equal(userTitleText({ title: '  super shy — official mv ', mediaMetadata: { title: VIDEO_TITLE } }), '');
  assert.equal(userTitleText({ title: 'SUPER SHY — OFFICIAL MV', mediaMetadata: { title: VIDEO_TITLE } }), '');
  // 정말 다른 제목은 그대로 둔다.
  assert.equal(userTitleText({ title: '우리의 첫 콘서트', mediaMetadata: { title: VIDEO_TITLE } }), '우리의 첫 콘서트');
  // titleView: 같은 제목이면 sub(▶ 줄)가 비고, 다르면 남는다.
  assert.equal(titleView({ title: 'super shy — official mv', mediaMetadata: { title: VIDEO_TITLE } }).sub, '');
  assert.equal(titleView({ title: '우리의 첫 콘서트', mediaMetadata: { title: VIDEO_TITLE } }).sub, VIDEO_TITLE);
});

test('#635 PR B 규칙(정적): 안내 패널 여백·포커스·줄바꿈·단추 자리와 힌트 상자·영상 칸 규칙', () => {
  const home = read('v41/home.js');
  // guideStyle의 규칙은 전부 #guidePanel로 적혀 있다 — id가 없으면 패딩·테마 규칙이 통째로 무시됐다(내용이 테두리에 붙은 원인).
  assert.match(home, /guideDialog\.id='guidePanel';/, '안내 패널에 #guidePanel id를 준다');
  assert.match(home, /#guidePanel\{word-break:keep-all\}/, '단어 중간 줄바꿈 금지(keep-all)');
  assert.match(home, /#guidePanel \.guide-body\{padding:42px/, '패널 안쪽 여백은 다른 창과 같은 42px');
  assert.match(home, /#guidePanel \.detail-buttons\{margin-top:24px;justify-content:flex-end\}/, '단추를 오른쪽 아래로 모은다');
  // 주 단추('첫 순간 추가')가 오른쪽 끝 — DOM 순서(탭 순서)도 보이는 순서와 같다.
  const buttons = home.indexOf('data-do="guide-community"'), primary = home.indexOf('data-do="guide-new"');
  assert.ok(buttons > -1 && primary > buttons, '주 단추가 DOM에서 뒤(오른쪽 끝)에 있다');
  // 열자마자 포커스 테두리가 보이지 않게: 처음 포커스는 닫기가 아니라 패널 제목(tabindex=-1)이다.
  assert.match(home, /<h2 tabindex="-1">/, '패널 제목이 포커스를 받을 수 있다');
  assert.match(home, /guideDialog\.querySelector\('h2'\)\?\.focus\(\);/, '처음 포커스는 패널 제목이다');
  assert.ok(!/querySelector\('\.close'\)\?\.focus\(\)/.test(home.split('guideDialog.addEventListener')[0]), '닫기 단추에 프로그램 포커스를 주지 않는다');
  // 책장 넘기기 힌트 상자: 감상 화면에서는 내지 않는다(내 트리는 그대로).
  const book = read('public/v41/views/book/book.js');
  assert.match(book, /classList\.toggle\('show',p>\.16&&!LTDEMO\.readOnly\)/, '힌트 상자는 감상 화면에서 나오지 않는다');
  // 공책 줄: 줄 간격(31px)과 글 줄 높이를 맞춘다.
  const bookCss = read('public/v41/views/book/book.css');
  assert.match(bookCss, /\.note-piece h2\{font-size:28px;line-height:31px;margin:0 0 31px/, '공책 제목 줄 높이 = 줄 간격');
  assert.match(bookCss, /\.note-piece p\{font-size:16px;line-height:31px\}/, '공책 본문 줄 높이 = 줄 간격');
  assert.match(bookCss, /\.note-piece:before\{[^}]*top:66px;bottom:0;background:repeating-linear-gradient/, '첫 줄은 윗줄바닥(35+31px)에 두고 줄은 카드 아래까지 그린다');
  const usabilityCss = read('public/v41/views/book/book-usability.css');
  assert.match(usabilityCss, /\.mobile-page \.note-piece:before\{top:49px\}/, '모바일 첫 줄도 패딩+31px');
  assert.match(usabilityCss, /\.mobile-page \.note-piece h2\{margin-bottom:31px\}/, '모바일 제목 아래 여백도 한 칸');
  assert.match(usabilityCss, /\.mobile-page \.note-piece p\{font-size:14px;line-height:31px\}/, '모바일 본문 줄 높이 = 줄 간격');
  // 390에서 책이 남은 화면을 쓴다.
  const reader = read('public/v41/reader-layout.css');
  assert.match(reader, /phone\]\[data-v41-screen=book\] \.stage\{[^}]*display:flex;flex-direction:column[^}]*min-height:calc\(100dvh - 60px\)/, 'stage가 남은 화면 높이를 세운다');
  assert.match(reader, /phone\]\[data-v41-screen=book\] \.book-wrap\{[^}]*flex:1 1 auto/, '책이 남은 칸을 채운다');
  assert.match(reader, /phone\]\[data-v41-screen=book\] \.mobile-page\{[^}]*flex:1 1 auto/, '쪽이 책 높이를 채운다');
  // 영상 칸(빈 상자 금지·썸네일/글카드)은 아래 화면 시험이 실제로 그려진 칸을 재서 판정한다.
});

test('#635 화면: 공유 링크 책(로그아웃) 전 장에서 undefined·null·NaN 흔적이 없고, 마지막 장은 깨끗하다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const { context, page, frame, problems } = await openBook(browser, `${base}/share-host.html?w=${width}&t=${theme}`, { width, height, theme, route: (r) => r.abort() });
        // 영상 칸은 첫 장에서 실제 보이는 썸네일 자리만 판정한다.
        // 넘긴 뒤 남는 화면 밖의 lazy 복제본은 불러오기가 시작되지 않아 검사 대상이 아니다.
        const videoCell = await frame.evaluate(() => {
          const host = [...document.querySelectorAll('.yt-play[data-lt-thumb-host]')].find(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
          });
          if (!host) return { kind: '없음' };
          const img = host.querySelector('img');
          const card = host.querySelector('.lt-fallback-card');
          const empty = host.querySelector('.yt-placeholder');
          return { kind: img ? '썸네일' : card ? '글카드' : empty ? '빈상자' : '기타', imgOk: img ? img.naturalWidth > 0 : null };
        });
        assert.equal(videoCell.kind, '글카드', `${width}·${theme}: 재생 전 영상 칸이 빈 상자다(${JSON.stringify(videoCell)})`);
        // 책장을 끝까지 넘기기만 한다 — 매 장의 흔적 값·겹침·가려짐은 화면 공통 검사기(#657)가 같은 규칙으로 잡는다.
        await sweepPages(frame);
        assert.equal(problems.length, 0, `${width}·${theme}: 화면 오류 ${problems.join(' | ')}`);
        // #635 PR B: 책장 넘기기 힌트 상자가 보이지 않는다(겹침·가려짐 판정은 #657 검사기가 잡는다).
        const layout = await scanBookLayout(frame);
        assert.equal(layout.turnWhyShown, false, `${width}·${theme}: 감상 화면에 책장 넘기기 힌트 상자가 보인다`);
        assert.equal(layout.turnWhyOpacity, 0, `${width}·${theme}: 힌트 상자가 반투명으로 남는다`);
        // #635 PR B: 390에서 책 아래 빈 공간이 화면의 1/5를 넘지 않는다(예전 1/4 → 책이 남은 화면을 쓴다).
        if (width === 390) {
          const emptyRatio = (layout.viewport - layout.wrapBottom) / layout.viewport;
          assert.ok(emptyRatio <= 0.2, `390·${theme}: 책 아래 빈 공간이 화면의 ${Math.round(emptyRatio * 100)}%다`);
        }
        // 감상 화면에서는 '다음 이야기' 안내가 어디에도 없다(글자와 요소 둘 다).
        const copy = await frame.evaluate(() => ({
          text: document.body.textContent.includes('이 순간 다음 이야기를 남겨 보세요'),
          block: !!document.querySelector('.next-page'),
          nextButton: !!document.querySelector('[data-next-moment]'),
          emptyWhy: document.body.textContent.includes('이어진 이유를 아직 적지 않았어요') || document.body.textContent.includes('연결 이유는 아직 적지 않았어요'),
          undefinedTrace: /undefined|null|NaN/.test(document.body.textContent)
        }));
        assert.equal(copy.text, false, `${width}·${theme}: 감상 화면에 다음 이야기 안내가 보인다`);
        assert.equal(copy.block, false, `${width}·${theme}: 감상 화면에 다음 이야기 블록(.next-page)이 남아 있다`);
        assert.equal(copy.nextButton, false, `${width}·${theme}: 감상 화면에 다음 순간 단추가 남아 있다`);
        assert.equal(copy.emptyWhy, false, `${width}·${theme}: 감상 화면에 빈 이유 안내가 남아 있다`);
        assert.equal(copy.undefinedTrace, false, `${width}·${theme}: 감상 화면 글자에 undefined·null·NaN이 있다`);
        // 마지막 장 캡처(390·1440 × 밤·정원).
        if (theme === 'night' || theme === 'garden') await shot(page, `share-last-${width}-${theme}`);
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#635 화면: 내 트리 책(로그인) 전 장에서 흔적 값이 없고, 마지막 장에 안내 문장이 남는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, page, frame, problems } = await openBook(browser, `${base}/own-host.html?w=${width}`, { width, height, theme: 'night' });
      const found = await sweepPages(frame);
      assert.deepEqual(found, [], `${width}: 화면 흔적 값 ${JSON.stringify(found)}`);
      assert.equal(problems.length, 0, `${width}: 화면 오류 ${problems.join(' | ')}`);
      // 내 트리에서는 안내 문장+단추가 그대로 보인다.
      const hasGuide = await frame.evaluate(() => ({
        text: document.body.textContent.includes('이 순간 다음 이야기를 남겨 보세요'),
        button: !!document.querySelector('[data-next-moment]'),
        block: !!document.querySelector('.next-page')
      }));
      assert.equal(hasGuide.text, true, `${width}: 내 트리 마지막 장의 안내 문장`);
      assert.equal(hasGuide.button, true, `${width}: 내 트리 마지막 장의 다음 순간 단추`);
      assert.equal(hasGuide.block, true, `${width}: 내 트리 마지막 장의 다음 이야기 블록`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#635 화면: 첫 화면 어떻게 쓰나요 → 안내 패널이 열리고 둘러보기는 열리지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        const page = await context.newPage();
        await page.goto(`${base}/home-host.html?w=${width}&t=${theme}`, { waitUntil: 'domcontentloaded' });
        let frame = null;
        for (let i = 0; i < 80 && !frame; i++) {
          frame = page.frames().find((f) => f !== page.mainFrame() && /home\.html/.test(f.url()));
          if (!frame) await page.waitForTimeout(250);
        }
        assert.ok(frame, '첫 화면 프레임이 열린다');
        await frame.waitForFunction(() => {
          const r = document.getElementById('orbit')?.shadowRoot;
          return !!r?.querySelector('[data-do=guide]');
        }, null, { timeout: 20000 });
        await page.waitForTimeout(800);
        // 전: 첫 화면 모습.
        await shot(page, `home-before-${width}-${theme}`);
        // '어떻게 쓰나요' 클릭 → 안내 패널이 열린다.
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide]').click());
        await frame.waitForFunction(() => {
          const r = document.getElementById('orbit')?.shadowRoot;
          const d = r?.querySelector('dialog[aria-label="어떻게 쓰나요"]');
          return !!d?.open;
        }, null, { timeout: 5000 });
        // 안내 내용 4줄이 보인다.
        const guideText = await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('dialog[aria-label="어떻게 쓰나요"]').textContent);
        for (const line of ['영상 링크를 붙여 넣으면', '트리로 묶여요', '책·보드·지도로', '둘러보기에서 다른 팬도 볼 수 있어요']) {
          assert.ok(guideText.includes(line), `${width}·${theme}: 안내 줄 누락 — ${line}`);
        }
        // #635 PR B: 패널 여백이 네 방향 같고(첫 글자·단추 기준), 열자마자 포커스 테두리가 없으며, 단어 중간 줄바꿈이 없고, 단추는 오른쪽 아래(주 단추가 오른쪽 끝)다.
        const geo = await frame.evaluate(() => {
          const r = document.getElementById('orbit').shadowRoot;
          const d = r.querySelector('#guidePanel');
          const db = d.getBoundingClientRect();
          const h2 = d.querySelector('h2').getBoundingClientRect();
          const list = d.querySelector('.guide-list').getBoundingClientRect();
          const btns = [...d.querySelectorAll('.detail-buttons button')];
          // 처리방침·약관 줄이 단추 아래에 추가됐다 — 아래 여백은 마지막 내용(그 줄)에서 잰다.
          const policy = d.querySelector('.guide-policy');
          const last = (policy && policy.getBoundingClientRect().height > 0 ? policy : btns[btns.length - 1]).getBoundingClientRect();
          const active = r.activeElement;
          return {
            top: Math.round(h2.top - db.top), left: Math.round(list.left - db.left), right: Math.round(db.right - list.right), bottom: Math.round(db.bottom - last.bottom),
            focusTag: active ? active.tagName + '.' + (active.className || '') : 'none',
            closeFocused: active === d.querySelector('.close'),
            keepAll: getComputedStyle(d.querySelector('.guide-list li')).wordBreak,
            btns: btns.map((b) => ({ text: b.textContent.trim(), primary: b.classList.contains('primary-cta'), x: Math.round(b.getBoundingClientRect().x) }))
          };
        });
        const sides = [geo.top, geo.left, geo.right, geo.bottom];
        // #635 PR B: 패딩 자체가 네 방향 같은 값(42px — 첫 화면 다른 창과 같다)이고, 첫 글자·단추에서 테두리까지 거리가 네 방향 모두 그 값 이상이다.
        // 좌우 여백은 본문 최대 폭(620px)을 가운데 둔 여분이니 패딩과 같거나 그보다 크면 된다.
        const bodyPad = await frame.evaluate(() => getComputedStyle(document.getElementById('orbit').shadowRoot.querySelector('#guidePanel .guide-body')).padding);
        assert.equal(bodyPad, '42px', `${width}·${theme}: 패널 안쪽 여백이 네 방향 같지 않다(${bodyPad})`);
        assert.ok(Math.min(...sides) >= 40, `${width}·${theme}: 패널 여백이 작다 ${JSON.stringify(sides)}`);
        // #2078: 390은 화면을 채우므로 남은 세로 여백은 아래에 놓인다. 좌우 균형과 최소 여백은 계속 확인한다.
        assert.ok(Math.abs(sides[1] - sides[2]) <= 3 && (width <= 520 ? sides[3] >= sides[0]-3 : Math.abs(sides[0] - sides[3]) <= 3), `${width}·${theme}: 패널 여백이 좌우/위아래가 다르다 ${JSON.stringify(sides)}`);
        assert.equal(geo.closeFocused, false, `${width}·${theme}: 열자마자 닫기 단추에 포커스가 있다(포커스 테두리가 보인다)`);
        assert.ok(/H2/.test(geo.focusTag), `${width}·${theme}: 처음 포커스가 패널 제목이 아니다(${geo.focusTag})`);
        assert.equal(geo.keepAll, 'keep-all', `${width}·${theme}: 단어 중간 줄바꿈 허용됨`);
        assert.ok(geo.btns.length >= 2 && geo.btns[geo.btns.length - 1].primary && geo.btns[geo.btns.length - 1].x > geo.btns[0].x, `${width}·${theme}: 주 단추가 오른쪽 끝이 아니다 ${JSON.stringify(geo.btns)}`);
        // 후: 패널이 열린 모습.
        await shot(page, `home-after-${width}-${theme}`);
        // 둘러보기는 열리지 않았다(셸에 lt41-community를 보내지 않았다).
        let sent = await page.evaluate(() => window.LT41_MESSAGES);
        assert.ok(!sent.includes('lt41-community'), `${width}·${theme}: 안내 패널을 열었을 때 둘러보기가 같이 열렸다`);
        // '둘러보기' 단추는 닫고 나서 둘러보기로 보낸다.
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide-community]').click());
        await page.waitForTimeout(300);
        sent = await page.evaluate(() => window.LT41_MESSAGES);
        assert.ok(sent.includes('lt41-community'), `${width}·${theme}: 둘러보기 단추가 둘러보기로 보내지 않았다`);
        // '첫 순간 추가'는 로그아웃 첫 단추와 같은 동작(lt41-start)이다.
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide]').click());
        await frame.waitForFunction(() => document.getElementById('orbit')?.shadowRoot?.querySelector('dialog[aria-label="어떻게 쓰나요"]')?.open, null, { timeout: 5000 });
        await frame.evaluate(() => document.getElementById('orbit').shadowRoot.querySelector('[data-do=guide-new]').click());
        await page.waitForTimeout(300);
        sent = await page.evaluate(() => window.LT41_MESSAGES);
        assert.ok(sent.includes('lt41-start'), `${width}·${theme}: 첫 순간 추가 단추가 시작 흐름으로 보내지 않았다`);
        await context.close();
      }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// 호스트 페이지: 셸이 iframe에 LT41을 넘기는 것과 같은 틀(공유 감상·내 트리·첫 화면). 저장소 파일을 더럽히지 않는다.
const EXTRA_ROUTES = { '/share-host.html': hostHTML('share', false), '/own-host.html': hostHTML('server', true), '/home-host.html': homeHostHTML, '/visit-seed.html': '<!doctype html><html lang="ko"><meta charset="utf-8"><title>방문 시험</title></html>' };

// #635 PR B: 영상 칸 세 상태 — 유튜브 보관 썸네일이 있으면 그것이 먼저고, 못 부르면(없음·깨짐) 제목 글 카드다.
// 보관 썸네일 요청은 i.ytimg.com — 시험에서는 경로 가로채기(route)로 있음/없음을 정한다(외부 회선에 기대지 않는다).
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('#635 PR B 화면: 영상 칸 — 보관 썸네일을 먼저 보이고, 없거나 깨지면 제목 글 카드다(빈 상자 금지)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const thumbOk = (r) => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(TINY_PNG, 'base64') });
    for (const [route, expect, options] of [
      ['/share-host.html', '썸네일', { route: thumbOk }],          // 유튜브 보관 썸네일 있음 → 썸네일이 먼저
      ['/share-host.html', '글카드', { route: (r) => r.abort() }]  // 썸네일이 없거나 깨지면 → 제목 글 카드
    ]) {
      const { context, frame, problems } = await openBook(browser, `${base}${route}`, { width: 390, height: 844, theme: 'garden', ...options });
      assert.equal(problems.length, 0, `${route}: 화면 오류 ${problems.join(' | ')}`);
      const cell = await frame.evaluate(() => {
        const btn = document.querySelector('.yt-play');
        if (!btn) return { kind: '버튼 없음' };
        const img = btn.querySelector('img');
        const card = btn.querySelector('.lt-fallback-card');
        const empty = btn.querySelector('.yt-placeholder');
        const r = btn.getBoundingClientRect();
        return { kind: img ? '썸네일' : card ? '글카드' : empty ? '빈상자' : '기타', imgOk: img ? img.naturalWidth > 0 : null, w: Math.round(r.width), h: Math.round(r.height), title: (btn.textContent || '').includes('Super Shy — Official MV') };
      });
      assert.equal(cell.kind, expect, `${route}: 영상 칸이 ${expect}가 아니다(${JSON.stringify(cell)})`);
      if (expect === '썸네일') assert.equal(cell.imgOk, true, `${route}: 썸네일이 실제로 그려지지 않았다`);
      if (expect === '글카드') assert.equal(cell.title, true, `${route}: 글 카드에 제목이 없다`);
      assert.ok(cell.w > 100 && cell.h > 60, `${route}: 영상 칸이 너무 작다 ${JSON.stringify(cell)}`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// ===================== #635 PR C (2026-11-15): 남은 4가지 + 마무리 =====================
// 8. 로그아웃 메뉴(≡) 맨 위 '로그인' — 첫 화면의 '첫 순간 추가'와 같은 시작 흐름(openLoginStart('first')).
// 9. '1단계 · 0일' → 같은 날이면 '첫날', 그 뒤는 'N일째'(#549의 '0일 전 → 오늘' 원칙과 맞춤). 화면에 '0일' 글자가 없다.
// 10. 책 영상 칸 '크게 보기' — '재생' 단추와 같은 정도로 읽힌다(대비 4.5:1 이상, 실측).
// 11. 390 아래쪽 간격 — 책과 '새 소식 · 의견 보내기' 링크 줄 사이 16px 이상·겹침 0,
//     첫 화면에서는 '드래그 · 금테 카드를 눌러 감상' 안내를 단추 묶음 바로 아래(안내 줄 옆)로 올리고 링크 줄과 16px 이상 띄운다.

test('#635 PR C 규칙(정적): 시작 입구·첫날 표기·크게 보기 대비·아래쪽 간격·안내 자리', () => {
  const shell = read('public/v41/shell/navigation-menu.mjs');
  // 8. 로그아웃 시작 입구 — #2542 보충으로 휴대폰 이동판에서는 로그인 단추를 두지 않는다(머리줄 오른쪽 단추가 맡는다). 넓은 화면 이동판의 기존 입구는 그대로 둔다.
  const fold = shell.slice(shell.indexOf('function buildFoldMenu(phone)'), shell.indexOf('Object.defineProperties(ctx'));
  assert.ok(!fold.includes("add('로그인'") && !fold.includes("add(t('common.login')"), '접기 메뉴에는 로그인 단추를 두지 않는다(#2542 보충·#2544 구조)');
  // 9. '0일' 표기 — '이어진 순간' 요약이 첫날·N일째로 읽힌다.
  const extra = read('public/v41/views/book/book-extra.js');
  // #2562 후속: 첫날·N일째 문구는 사전(book.journeyFirstDay·book.journeyDayN)으로 옮겼다.
  assert.match(extra, /journey\.days===0\?mediaText\('book\.journeyFirstDay'/, "'이어진 순간' 요약: 같은 날은 첫날 키를 쓴다");
  assert.match(extra, /book\.journeyDayN/, "'이어진 순간' 요약이 N일째 키를 쓴다");
  assert.match(read('public/v41/i18n/ko.mjs'), /'book\.journeyFirstDay': '첫날'/, "같은 날은 '첫날'");
  assert.match(read('public/v41/i18n/ko.mjs'), /'book\.journeyDayN': '\{days\}일째'/, "그 뒤는 'N일째'");
  assert.ok(!extra.includes("journey.days+'일'"), "예전 'N일' 표기가 남지 않는다");
  // 10. '크게 보기' 대비 — 밤은 '재생' 단추와 같은 바탕·글자, 정원은 종이 바탕·잉크 글자.
  const useCss = read('public/v41/views/book/book-usability.css');
  assert.match(useCss, /\.media-links button\{[^}]*background:rgba\(7,7,12,\.72\);color:var\(--lt-pearl\)/, "밤 '크게 보기'는 '재생'과 같은 바탕·글자다");
  assert.match(useCss, /html\[data-lt-theme=garden\] \.media-links button\{background:var\(--lt-paper\);color:var\(--lt-gold-ink\)\}/, "정원 '크게 보기'는 종이 바탕·잉크 글자다");
  // 11. 간격·안내 자리.
  const layout = read('public/v41/reader-layout.css');
  /* #book-dup2: 여백 60→68px — 보라색 책 테두리(.book-cover)가 wrap 아래로 14px 내려와 60px로는
     테두리 아래끝이 링크 줄 위 11px(정원에서는 10px 겹침)이었다. 68px로 테두리 아래끝을 링크 줄 위 17px에 둔다. */
  assert.match(layout, /padding:24px 14px 68px/, '390 책 화면: 아래 고정 링크 줄과 책 테두리가 겹치지 않게 16px 이상 띄울 여백을 둔다');
  // #1204 removed the old two-line orbit guidance; its absence and spacing are browser-tested.
});

// 실제 셸(/v41/)을 여는 도우미 — 로그아웃 상태 그대로(예시 기록).
async function openShell(browser, base, hash, { width = 1440, height = 900, theme = 'night' } = {}) {
  const context = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  // #2174: 새 소식 카드 자리·겹침을 재는 기준값은 다시 온 손님 화면에 박혀 있다.
  // 처음 온 손님에게는 카드가 뜨지 않으므로(그 단언은 #2174 시험이 지킴) 이 도우미는 다시 온 손리로 연다.
  await context.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.homeFirstGuide.261213', '1'); } catch {} }, theme);
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(String(e.message || e)));
  await page.goto(`${base}/v41/${hash}`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => /track59-sketchbook|src064-orbit|home/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  await page.waitForTimeout(1200);
  return { context, page, frame, problems };
}

// 대비 실측: 글자색(+opacity)과 그 자리에 실제 칠해진 바탕(스크린샷 최다 색)으로 4.5:1을 낸다(#515·#516과 같은 방법).
const parseColor = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
const lumOf = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
const ratioOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const blend = (t, u) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });

async function measureContrast(page, frame, selector) {
  const loc = frame.locator(selector).first();
  if (!(await loc.count()) || !(await loc.isVisible())) return null;
  const box = await loc.boundingBox();
  if (!box || box.width < 1 || box.height < 1) return null;
  const style = await loc.evaluate((el) => { const cs = getComputedStyle(el); return { color: cs.color, opacity: cs.opacity, text: el.textContent.trim() }; });
  const b64 = (await page.screenshot({ clip: { x: Math.floor(box.x), y: Math.floor(box.y), width: Math.max(1, Math.ceil(box.width)), height: Math.max(1, Math.ceil(box.height)) } })).toString('base64');
  const dominant = await page.evaluate(async (data) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; const counts = new Map();
    for (let i = 0; i < d.length; i += 4) { const k = `${d[i]},${d[i + 1]},${d[i + 2]}`; counts.set(k, (counts.get(k) || 0) + 1); }
    return [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }, b64);
  const [r, g, b] = dominant.split(',').map(Number);
  const color = parseColor(style.color);
  const fg = blend({ ...color, a: color.a * Number(style.opacity) }, { r, g, b, a: 1 });
  return { text: style.text.slice(0, 20), color: style.color, bg: `rgb(${r},${g},${b})`, ratio: Math.round(ratioOf(fg, { r, g, b, a: 1 }) * 100) / 100 };
}

test('#635 PR C 화면: 메뉴 시작 입구·첫날 표기·크게 보기 대비·아래쪽 간격(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 360000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });

    // 8. 로그아웃 시작 입구 — #2542 보충: 휴대폰 이동판(≡)에는 로그인 단추를 두지 않고(첫 항목은 '첫 화면'), 머리줄 오른쪽 로그인 단추가 시작 흐름을 연다.
    {
      const { context, page, problems } = await openShell(browser, base, '#book', { width: 390, height: 844, theme: 'night' });
      assert.equal(problems.length, 0, `메뉴 화면 오류 ${problems.join(' | ')}`);
      await page.click('#mobile-more');
      const items = page.locator('#header-overflow button');
      const first = await items.first().textContent();
      assert.equal((first || '').trim(), '첫 화면', `메뉴 첫 항목이 첫 화면이다(#2542 보충, 실제: ${first})`);
      assert.equal(await items.filter({ hasText: '로그인' }).count(), 0, '휴대폰 이동판에 로그인 단추가 없다');
      await shot(page, 'menu-open-390-night');
      await page.keyboard.press('Escape');
      await page.locator('#account-entry').click();
      // location.assign 이동은 waitForURL가 가로채지 못하는 경우가 있어 주소를 직접 확인한다.
      let target = null;
      for (let i = 0; i < 20 && !target; i++) { if (/auth\/login/.test(page.url())) target = page.url(); else await page.waitForTimeout(200); }
      assert.ok(target, '시작 입구를 눌렀는데 시작 흐름(로그인 화면)으로 가지 않는다 — ' + page.url());
      await context.close();
    }

    for (const width of [390, 1440]) {
      for (const theme of ['night', 'garden']) {
        const height = width === 390 ? 844 : 900;

        // 11-책. 390에서는 아래 링크 줄을 숨겨 책과 겹치지 않게 하고, 1440에서는 책과 링크 줄 사이 16px 이상·겹침 0.
        // 9·10. 첫날 표기와 '크게 보기' 대비.
        {
          const { context, page, frame, problems } = await openShell(browser, base, '#book', { width, height, theme });
          assert.equal(problems.length, 0, `책 ${width}·${theme}: 화면 오류 ${problems.join(' | ')}`);
          const bookBox = await frame.locator(width === 390 ? '.mobile-page' : '.book-wrap').first().boundingBox();
          assert.ok(bookBox, `${width}·${theme}: 책 자리를 못 읽었다`);
          // #1488(CTO 결정 #1452): 안쪽 책 화면은 폭과 상관없이 아래 링크 줄이 없다(계정 메뉴·☰ 메뉴로 옮김) — 1440도 390과 같이 숨김을 본다.
          if (width === 390 || width === 1440) {
            const hidden = await page.evaluate(() => {
              const el = document.querySelector('.home-links');
              if (!el) return true;
              const cs = getComputedStyle(el);
              return cs.display === 'none' || cs.visibility === 'hidden' || el.getBoundingClientRect().height === 0;
            });
            assert.ok(hidden, `${width}·${theme}: 책 화면에 아래 링크 줄이 보인다`);
          } else {
            const linksTop = await page.evaluate(() => { const l = document.querySelector('.home-links')?.getBoundingClientRect(); return l ? Math.round(l.top) : null; });
            assert.ok(linksTop !== null, `${width}·${theme}: 링크 줄 자리를 못 읽었다`);
            const spacing = Math.round(linksTop - (bookBox.y + bookBox.height));
            assert.ok(spacing >= 16, `${width}·${theme}: 책과 링크 줄 사이가 ${spacing}px다(16px 이상)`);
          }
          await shot(page, `book-after-${width}-${theme}`);
          const overviewButton = frame.locator('#bookDisplayList');
          if (!(await overviewButton.isVisible())) {
            const moreButton = frame.locator('.lt-toolbar-more');
            assert.equal(await moreButton.isVisible(), true, `${width}·${theme}: 접힌 도구를 여는 단추가 없다`);
            await moreButton.click();
            await overviewButton.waitFor({ state: 'visible', timeout: 5000 });
          }
          await overviewButton.click();
          await frame.waitForFunction(() => (document.querySelector('#journeySummary')?.textContent || '').length > 0, null, { timeout: 8000 });
          const summary = await frame.evaluate(() => document.querySelector('#journeySummary').textContent.trim());
          assert.match(summary, /^\d+단계 · (첫날|\d+일째)$/, `${width}·${theme}: '이어진 순간' 요약이 첫날·N일째 모양이 아니다(${summary})`);
          assert.ok(!/(^|[^\d])0일/.test(summary), `${width}·${theme}: 요약에 '0일'이 남아 있다(${summary})`);
          await frame.click('#archiveClose');
          await page.waitForTimeout(300);
          await shot(page, `book-after-${width}-${theme}`);
          await context.close();
        }

        // 11-첫 화면. #1204 removed the guidance below the actions; action row and fixed links remain apart.
        {
          const { context, page, frame, problems } = await openShell(browser, base, '', { width, height, theme });
          assert.equal(problems.length, 0, `첫 화면 ${width}·${theme}: 화면 오류 ${problems.join(' | ')}`);
          // #book-dup2. 첫 화면이 실제로 그려졌는지 먼저 확인한다 — 첫 화면 문서(/v41/home.html)는 빌드 산출물(dist)에만
          // 있어서 시험 서버가 소스(public)를 서빙하면 404('nf')가 그려지고, 이후 측정이 전부 무의미해진다.
          const drawn = await frame.evaluate(() => {
            const root = document.getElementById('orbit');
            const sr = root && root.shadowRoot ? root.shadowRoot : document;
            const text = document.body ? document.body.textContent : '';
            return { nf: /Not Found/i.test(text) || text.trim() === 'nf', cards: sr.querySelectorAll('.card').length, center: !!sr.querySelector('.center') };
          });
          assert.equal(drawn.nf, false, `${width}·${theme}: 첫 화면이 404('nf')로 그려졌다 — 시험 서버가 dist(빌드 산출물)를 서빙하는지 확인`);
          assert.ok(drawn.cards > 0 || drawn.center, `${width}·${theme}: 첫 화면(궤도)이 그려지지 않았다(카드 0개)`);
          const noteBox = await frame.locator('.center .actions').first().boundingBox();
          const linksBox = await page.locator('.home-links').boundingBox();
          assert.ok(noteBox, theme+' 첫 화면 단추가 보인다');
          assert.equal(!!linksBox,width!==390,theme+' 좁은 첫 화면 바닥 링크가 접힌다');
          if(linksBox){
            const gapHome=Math.round(linksBox.y-(noteBox.y+noteBox.height));
            const overlapHome=Math.max(0,Math.min(noteBox.y+noteBox.height,linksBox.y+linksBox.height)-Math.max(noteBox.y,linksBox.y));
            assert.equal(overlapHome,0,theme+' 첫 화면 단추와 링크 줄 겹침 0');
            assert.ok(gapHome>=16,theme+' 첫 화면 단추와 링크 줄 사이 16px 이상');
          }
          assert.equal(await frame.locator('.center-note,.center-hint').count(), 0, `${width}·${theme}: 지운 안내 문구가 다시 나타났다`);
          // #book-dup. 새 소식 카드: 390에서 머리줄 바로 아래 자리는 '순간 목록'·테마 단추를 가렸다(실측 겹침 133×66px).
          // 이제 화면 아래, 링크 줄 위에 놓인다 — 어떤 단추와도 겹침 0. 1440 자리(오른쪽 아래)는 그대로다.
          {
            const card = page.locator('.updates-card');
            await card.waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
            const cardBox = await card.boundingBox();
            assert.ok(cardBox, `${width}·${theme}: 첫 화면에 새 소식 카드가 보이지 않는다`);
            // 로그아웃/게스트에서는 첫 화면의 '순간 목록'·◐를 두지 않고, 테마는 머리줄 단추 하나로 바꾼다(#776 규칙).
            assert.equal(await frame.locator('.menuBtn').count(), 0, `${width}·${theme}: 첫 화면에 '순간 목록'이 있다`);
            assert.equal(await frame.locator('.theme-quick').count(), 0, `${width}·${theme}: 첫 화면에 ◐가 있다`);
            const themeToggle = await page.locator('#theme-toggle').boundingBox();
            assert.ok(themeToggle, `${width}·${theme}: 머리줄 테마 단추가 없다`);
            const overlapWith = (b) => cardBox && b ? Math.max(0, Math.min(cardBox.x + cardBox.width, b.x + b.width) - Math.max(cardBox.x, b.x)) * Math.max(0, Math.min(cardBox.y + cardBox.height, b.y + b.height) - Math.max(cardBox.y, b.y)) : 0;
            assert.equal(overlapWith(themeToggle), 0, `${width}·${theme}: 새 소식 카드가 머리줄 테마 단추와 겹친다`);
            assert.equal(overlapWith(linksBox), 0, `${width}·${theme}: 새 소식 카드가 링크 줄과 겹친다`);
            if (width === 390) assert.ok(cardBox.y + cardBox.height <= height, theme+" 새 소식 카드가 화면 안에 있다");
          }
          await shot(page, `home-after-${width}-${theme}`);
          await context.close();
        }
      }
    }

    // 10. '크게 보기' 대비 실측 — 유튜브 순간이 있는 책(share-host)에서 밤·정원 각각 잰다.
    //    (예시 기록의 '영상'은 보관 그림이라 '크게 보기'가 없다 — 대비는 유튜브 칸에서만 의미가 있다.)
    for (const theme of ['night', 'garden']) {
      const { context, page, frame, problems } = await openBook(browser, `${base}/share-host.html`, { width: 390, height: 844, theme, route: (r) => r.abort() });
      assert.equal(problems.length, 0, `대비 ${theme}: 화면 오류 ${problems.join(' | ')}`);
      const expand = await measureContrast(page, frame, '.media-links button[data-yt-expand]');
      assert.ok(expand, `${theme}: '크게 보기' 단추를 찾지 못함`);
      assert.ok(expand.ratio >= 4.5, `${theme}: '크게 보기' 대비 ${expand.ratio}:1(${expand.color} on ${expand.bg})`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// 2026-11-15 보고(게스트 책·자동 공개 안내) — AI 고객(#635 회차)이 본 '게스트 책 마지막 장 → 순간 추가 창' 수사.
// 남은 경로 세 가지를 확인한 결론: ① 둘러보기 패널 '미리보기'는 책 화면·iframe을 만들지 않는다(아래 정적 검사),
// ② 넓은 화면 두 장 보기의 마지막 펼침면·③ 홀수 순간 마지막 장(시험 트리는 순간 3개)은 아래 동작 검사에서
// 공유 링크 책과 같은 길로 잰다. 재현되지 않았으므로 '막혀 있다'는 동작을 시험으로 고정한다(코드 변경 없음).
test('#635 규칙(정적): 둘러보기 미리보기는 책 화면·iframe을 만들지 않는다', () => {
  const panel = read('public/v41/community-panel.mjs');
  assert.doesNotMatch(panel, /track59-sketchbook/, '둘러보기 패널 안에 책 화면을 만들지 않는다 — 미리보기는 카드다');
  assert.doesNotMatch(panel, /createElement\('iframe'\)|<iframe/, '둘러보기 패널은 iframe을 만들지 않는다 — 쓰기 창이 생길 곳이 없다');
});

test('공유 책 마지막 장에서 → 를 눌러도 쓰기 창·쓰기 메시지가 생기지 않는다(390 한 장·1440 두 장, 홀수 마지막)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, page, frame, problems } = await openBook(browser, `${base}/share-host.html`, { width, height, theme: 'night', route: (r) => r.abort() });
      assert.equal(problems.length, 0, `${width}: 화면 오류 ${problems.join(' | ')}`);
      // 끝까지 넘긴다(단추가 비활성이 되면 마지막 장이다).
      for (let i = 0; i < 40; i++) {
        const next = frame.locator('#nextBtn');
        if (await next.isDisabled()) break;
        await next.click();
        await frame.waitForTimeout(450);
      }
      const atLast = await frame.evaluate(() => {
        const st = window.__TRACK59__.getState();
        // #722: 책의 '링크 순간 추가' 창·단추는 지웠다 — 요소 자체가 없어야 한다(읽기 전용에서 없음이 더 강하게 성립).
        return { last: st.page === st.total - 1, nextDisabled: document.querySelector('#nextBtn').disabled, addLinkGone: document.querySelector('#addLinkBtn') === null };
      });
      assert.equal(atLast.last, true, `${width}: 마지막 장까지 넘기지 못했다(${JSON.stringify(atLast)})`);
      assert.equal(atLast.nextDisabled, true, `${width}: 마지막 장에서 → 단추는 비활성이다`);
      assert.equal(atLast.addLinkGone, true, `${width}: 책에는 '＋ 링크 순간' 단추가 없다(지운 뒤)`);
      // 실제 사용자 길: → 단추(disabled — 브라우저가 클릭 이벤트를 만들지 않는다)·키보드 →.
      await frame.click('#nextBtn', { force: true, timeout: 2000 }).catch(() => {});
      await page.waitForTimeout(300);
      await frame.evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
      await page.waitForTimeout(500);
      const after = await frame.evaluate(() => ({
        linkModalPresent: document.querySelector('#linkModal') !== null,
        linkModalOpen: document.querySelector('#linkModal')?.classList.contains('open') === true,
        page: window.__TRACK59__.getState().page,
        total: window.__TRACK59__.getState().total,
        writeMessages: (parent.LT41_MESSAGES || []).filter((t) => t === 'lt41-write')
      }));
      assert.equal(after.linkModalPresent, false, `${width}: 책에 링크(쓰기) 창 요소가 남아 있다`);
      assert.equal(after.linkModalOpen, false, `${width}: 마지막 장에서 → 로 링크(쓰기) 창이 열렸다`);
      assert.equal(after.page, after.total - 1, `${width}: 마지막 장에서 → 로 장이 바뀌었다`);
      assert.deepEqual(after.writeMessages, [], `${width}: 쓰기 메시지(lt41-write)가 셸에 남았다`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// #792 4단계 ⑤(대표 캡처 지적 후속): 공유 책 순간 상세의 옆 창이 210px 고정이라
// '순간 열기 · 이 무대 담기' 단추가 창 아래에서 잘렸다. 이제 창 높이는 내용을 따르고 화면보다 길 때만
// 창 전체가 스크롤한다. 숫자 판정: 두 단추 rect가 창 rect 안에 온전히 있고(잘림 0px), 높이 44px 이상,
// 창 안쪽 스크롤이 생기지 않는다(1440·390, 밤).
test('#792 ⑤ 화면: 공유 책 순간 상세에서 순간 열기·이 무대 담기가 창 안에 온전히 있다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { context, page, frame, problems } = await openBook(browser, `${base}/share-host.html`, { width, height, theme: 'night', route: (r) => r.abort() });
      assert.equal(problems.length, 0, `${width}: 화면 오류 ${problems.join(' | ')}`);
      // 공유 번호는 주소에서 읽는다 — 시험 호스트에 #share/<id>/book 주소를 만든다.
      await page.evaluate(() => { location.hash = '#share/' + 's'.repeat(24) + '/book'; });
      // #792 ⑤: 표지 순간이 공개 무대임을 서버가 알려 주면 단추가 선다(드물게 반만 보이던 때를 재현).
      await page.route('**/api/**', (route) => {
        const url = route.request().url();
        if (/\/moments\/[^/]+\/stage$/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ stageId: 'stage-a' }) });
        if (/\/api\/community\/stages\/[^/]+$/.test(url)) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ stageId: 'stage-a', title: 'Super Shy', voted: false, saved: false, weeklyVoters: 9, publicTreeCount: 6 }) });
        return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, items: [] }) });
      });
      // 상세 창을 연다 — book-extra의 placeDetail이 그리는 길(제목 보기 메시지로 그 길을 태운다).
      await frame.evaluate(() => window.__TRACK59__.showDetail(window.__TRACK59__.pageSteps()[0].id));
      await page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage({ type: 'lt41-title-display', value: 'both' }, location.origin));
      await frame.waitForSelector('#detailSide:not([hidden]) [data-detail-stage]:not([hidden])', { timeout: 8000 });
      const measured = await frame.evaluate(() => {
        const panel = document.querySelector('#detailSide').getBoundingClientRect();
        const fit = (node) => {
          const r = node.getBoundingClientRect();
          return { h: Math.round(r.height), top: Math.round(r.top - panel.top), bottom: Math.round(panel.bottom - r.bottom), left: Math.round(r.left - panel.left), right: Math.round(panel.right - r.right) };
        };
        return {
          viewer: fit(document.querySelector('[data-detail-viewer]')),
          stage: fit(document.querySelector('[data-detail-stage]')),
          sideScroll: document.querySelector('.side-detail').scrollHeight - document.querySelector('.side-detail').clientHeight,
          panelScroll: document.querySelector('#detailSide').scrollHeight - document.querySelector('#detailSide').clientHeight
        };
      });
      for (const [label, box] of [['순간 열기', measured.viewer], ['이 무대에 한 표', measured.stage]]) {
        assert.ok(box.h >= 44, `${width}: ${label} 단추 높이 44 이상(${box.h})`);
        assert.ok(box.top >= 0 && box.bottom >= 0 && box.left >= 0 && box.right >= 0,
          `${width}: ${label} 단추가 창 안에 온전히 있다(잘림 0px — ${JSON.stringify(box)})`);
      }
      assert.ok(measured.sideScroll <= 1 && measured.panelScroll <= 1, `${width}: 창이 내용에 맞춰 늘어나고 안에서 잘리지 않는다(side ${measured.sideScroll}px·panel ${measured.panelScroll}px)`);
      await context.close();
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

// 방문자 보기: 같은 셸·같은 책/보드/지도 문서를 사용하며 쓰기 요청은 내지 않는다.
// 모든 사진은 테스트 서버의 고정 트리에서 만든다. 실계정·실제 공유 주소를 열지 않는다.
test('방문자 공용 화면: 1440·390 책·보드·지도, 옛 공유 주소, 로고·둘러보기, 쓰기 0', {
  skip: REQUIRE ? false : skip, timeout: 240000
}, async () => {
  if (skip) assert.fail('필수 브라우저가 없어 방문자 화면 검증을 진행할 수 없어요: '+skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const shareId='visitor-fixture-000000001';
  const time='2026-11-23T00:00:00.000Z';
  const fixtureTree={...tree,subject:'시험 트리',coverMomentId:'',coverDesign:'',inbox:false,createdAt:time,updatedAt:time,
    moments:tree.moments.map(m=>({...m,createdAt:time,links:[]}))};
  const {workspaceModel}=await import('../public/v41/workspace-model.mjs');
  assert.equal(workspaceModel({revision:1,state:{version:1,trees:[fixtureTree]}}).trees.length,1,'공유와 내 화면이 동일한 유효 자료를 쓴다');
  const screens = {book:'track59-sketchbook.html',board:'track58-pinboard.html',network:'track56-network.html'};
  const matrix = [];
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    const openShell = async ({width=1440,theme='night',view='book',owner=false,legacy=false,authenticatedShare=false}={}) => {
      const context = await browser.newContext({ locale: 'ko-KR',viewport:{width,height:900},reducedMotion:'reduce'});
      await context.addInitScript(t => {localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.boardTheme',t==='garden'?'paper':'night');},theme);
      const writes=[];
      await context.route('**/api/**', route => {
        const request = route.request(), u=new URL(request.url());
        if (!['GET','HEAD','OPTIONS'].includes(request.method())) writes.push({method:request.method(),path:u.pathname});
        if(u.pathname==='/api/public/shares/'+shareId) return route.fulfill({status:200,json:{
          ok:true,share:{id:shareId,view:'book',entryMomentId:'m1'},tree:fixtureTree
        }});
        if(u.pathname==='/api/public/visits/'+shareId) return route.fulfill({status:200,json:asVisit({share:{id:shareId,view:'book',entryMomentId:'m1'},tree:fixtureTree})});
        if(u.pathname==='/api/workspace') return route.fulfill({status:200,json:{
          revision:1,state:{version:1,trees:[fixtureTree],prefs:{}},subject:'fixture-visitor-owner',writeSubjectBound:true,savedAt:'2026-11-23T00:00:00.000Z'
        }});
        if(u.pathname==='/api/account') return route.fulfill(authenticatedShare||owner
          ? {status:200,json:{ok:true,subject:'fixture-visitor-owner',email:'방문자'}}
          : {status:401,json:{ok:false,error:{code:'not_logged_in'}}});
        return route.fulfill({status:200,json:{ok:true,items:[],shares:[]}});
      });
      await context.route('**://i.ytimg.com/**',route=>route.abort());
      const page=await context.newPage(), errors=[];
      page.on('pageerror',e=>errors.push(String(e).slice(0,160)));
      const hash=owner?'#my/'+view+'?tree=t1':('#share/'+shareId+(legacy?'':'/'+view));
      await page.goto(base+'/v41/'+hash,{waitUntil:'domcontentloaded'});
      try {
        await page.waitForFunction(({filename,mode})=>{
          const v=document.querySelector('#view'),ctx=window.LT41;
          return ctx?.source===mode && v&&!v.hidden&&v.contentDocument?.readyState==='complete'
            && v.contentWindow?.location?.pathname?.endsWith(filename)
            && (v.contentDocument?.querySelector('.lt-screen-toolbar') || v.contentDocument?.querySelector('header'));
        },{filename:screens[view],mode:owner?'server':'share'},{timeout:10000});
      } catch (error) {
        const diagnostic=await page.evaluate(()=>({
          hash:location.hash,source:window.LT41?.source,tree:window.LT41?.tree?.id,
          frames:[...document.querySelectorAll('#stage>iframe')].map(f=>({id:f.id,hidden:f.hidden,url:f.contentWindow?.location.href,ready:f.contentDocument?.readyState})),
          empty:document.querySelector('#empty')?.innerText?.slice(0,150),
          body:document.body?.dataset
        }));
        throw Error('화면 진입 검증 실패: '+JSON.stringify({owner,view,diagnostic,errors}));
      }
      await page.waitForTimeout(350);
      assert.deepEqual(errors,[], '화면 스크립트 오류: '+errors.join('; '));
      return {context,page,writes};
    };
    const metrics=async(page)=>page.evaluate(()=>{
      const box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}};
      const v=document.querySelector('#view'), doc=v?.contentDocument;
      return {
        header:box(document.querySelector('.app-header')),
        toolbar:box(doc?.querySelector('.lt-screen-toolbar')||doc?.querySelector('header')),
        stage:box(document.querySelector('#stage')),
        tabs:[...document.querySelectorAll('#tree-views button[data-view]')].filter(x=>x.getBoundingClientRect().width>0).map(x=>x.textContent.trim()),
        browseVisible:!!document.querySelector('#community-menu')?.getClientRects().length,
        pickerVisible:!!document.querySelector('.tree-slot')?.getClientRects().length,
        writeVisible:!!document.querySelector('#write-menu')?.getClientRects().length,
        readonly:v?.contentWindow?.LTDEMO?.readOnly,
        writable:window.LT41?.writable,
        source:window.LT41?.source,
        frameUrl:v?.contentWindow?.location?.pathname,
        theme:document.documentElement.getAttribute('data-lt-theme')||'night'
      };
    });
    const owner=await openShell({owner:true,view:'book',width:1440});
    const ownerMetrics=await metrics(owner.page);
    assert.equal(ownerMetrics.source,'server');
    const ownerPhone=await openShell({owner:true,view:'book',width:390});
    await ownerPhone.page.setViewportSize({width:390,height:844});
    const ownerLayouts={1440:{book:ownerMetrics,board:ownerMetrics,network:ownerMetrics},390:{book:await metrics(ownerPhone.page)}};
    for(const view of ['board','network']){
      const ownedView=await openShell({owner:true,view,width:390});
      try{
        await ownedView.page.setViewportSize({width:390,height:844});
        ownerLayouts[390][view]=await metrics(ownedView.page);
      } finally{await ownedView.context.close();}
    }
    // 비교 캡처는 첫 방문 권유 창·몇 초 뒤 사라지는 토스트 없이 동일한 내용 판으로 찍는다.
    await owner.page.getByRole('button',{name:'지금은 안 할래요'}).click({timeout:2000}).catch(()=>{});
    await owner.page.evaluate(()=>{const toast=document.querySelector('#toast');if(toast)toast.hidden=true;});
    let ownerBuffer=await owner.page.screenshot(), visitorBookBuffer=null;
    for(const [width,height] of [[1440,900],[390,844]]){
      for(const theme of ['night','garden']){
        for(const view of ['book','board','network']){
          const visiting=await openShell({width,theme,view});
          try{
            await visiting.page.setViewportSize({width,height});
            const m=await metrics(visiting.page);
            if(width===1440){
              // #1802: 공개 감상도 위쪽 공통 메뉴는 여섯 탭 한 벌이다 — 예전에 방문자에게 숨겼던 서재를 되살린다.
              assert.deepEqual(m.tabs,['서재','트리','보드','책','지도'],width+' '+theme+' '+view+': 공유 탭 구성');
              assert.equal(m.browseVisible,true,'데스크톱 둘러보기 단추');
            } else {
              // #1488 7번(CTO 결정 #1452): 390 공개 감상의 보기 탭은 내 트리 390과 같은 규칙 — 머리줄에는 같은 탭 구성(없음), 탭은 접기 메뉴에서 고른다.
              assert.deepEqual(m.tabs,ownerLayouts[390][view].tabs,'모바일 보기 탭은 내 트리 390과 같다');
              await visiting.page.locator('#mobile-more').click();
              const items=await visiting.page.locator('#header-overflow button').allTextContents();
              // #1802: ☰ 메뉴도 머리줄과 같은 여섯 탭 규칙이다 — 방문자에게도 서재를 둔다.
              for(const name of ['서재','트리','책','보드','지도','둘러보기'])assert.ok(items.some(x=>x.trim().startsWith(name)),'모바일 메뉴 '+name+' (로그아웃에서는 자물쇠가 붙는다)');
              assert.ok(!items.some(x=>x.includes('순간 추가')),'방문자 메뉴에는 쓰기 입구가 없다');
              await visiting.page.locator('#mobile-more').click();
            }
            assert.equal(m.source,'share');
            assert.equal(m.readonly,true,'안쪽 화면이 공유 읽기 전용이다');
            assert.equal(m.writable,false,'쓰기 권한이 없다');
            assert.equal(m.writeVisible,false,'쓰기 단추가 없다');
            assert.equal(m.pickerVisible,false,'트리 고르기 화면이 없다');
            const baseline=ownerLayouts[width][view];
            assert.ok(Math.abs(m.header.height-baseline.header.height)<=2,'공용 머리줄 높이 오차 2px 이하: '+JSON.stringify({width,view,theme,visitor:m.header,owner:baseline.header}));
            const ribbon=await visiting.page.locator('#lt-visitor-caption').evaluate(el=>{const r=el.getBoundingClientRect();return {y:r.y,height:r.height,position:getComputedStyle(el).position}});
            assert.equal(ribbon.position,'fixed','방문자 설명은 무대 위에 고정된다');
            assert.ok(Math.abs(m.stage.y-baseline.stage.y)<=2,'공용 화면은 머리줄 바로 아래에서 시작한다');
            assert.ok(Math.abs(ribbon.y-m.stage.y)<=2,'방문자 설명은 무대 윗변을 덮는다');
            if(view==='book'){
              assert.ok(m.toolbar && baseline.toolbar,'책 도구 줄을 실제로 표시한다');
              assert.ok(Math.abs(m.toolbar.height-baseline.toolbar.height)<=2,'책 도구 줄 높이 오차 2px 이하');
              // 비교 캡처는 아래에서 임시 알림을 정리한 뒤 만든다.
            }
            const key='visitor-'+view+'-'+width+'-'+theme;
            await visiting.page.evaluate(()=>{const toast=document.querySelector('#toast');if(toast)toast.hidden=true;});
            if(view==='book'&&width===1440&&theme==='night') visitorBookBuffer=await visiting.page.screenshot();
            await shot(visiting.page,key);
            matrix.push({width,theme,view,header:m.header.height,toolbar:m.toolbar?.height});
            if(view==='book'&&width===1440&&theme==='night'){
              const frame=visiting.page.frames().find(f=>f.url().endsWith('/'+screens.book));
              if(frame){
                await frame.evaluate(()=>{parent.postMessage({type:'lt41-new-tree'},location.origin);parent.postMessage({type:'lt41-write',mode:'edit',momentId:'m1'},location.origin)});
                await visiting.page.waitForTimeout(180);
                assert.equal(await visiting.page.locator('#write-panel').evaluate(el=>el.open),false,'방문자가 쓰기 창을 열 수 없다');
              }
            }
            const flowWrites=visiting.writes.filter(item=>item.method==='POST'&&item.path==='/api/share-flow');
            const otherWrites=visiting.writes.filter(item=>!(item.method==='POST'&&item.path==='/api/share-flow'));
            assert.deepEqual(otherWrites,[],'공유 탐색 중 변경 API 요청 0');
            assert.equal(flowWrites.length,1,'공유를 열 때 흐름 요청은 방문에 한 번');
            if(view==='book'&&width===390&&theme==='night'){
              await visiting.page.locator('#mobile-more').click();
              await visiting.page.getByRole('menuitem',{name:'둘러보기'}).click();
              await visiting.page.waitForFunction(()=>location.hash.startsWith('#explore')&&document.querySelector('#community-panel')?.open,null, {timeout:9000}).catch(async()=>{throw Error('둘러보기로 나가지 못함')});
              assert.deepEqual(visiting.writes.filter(item=>!(item.method==='POST'&&item.path==='/api/share-flow')),[],'둘러보기로 나간 뒤에도 다른 쓰기 0');
              assert.equal(visiting.writes.filter(item=>item.method==='POST'&&item.path==='/api/share-flow').length,1,'같은 방문의 흐름 요청은 한 번');
              await visiting.page.locator('.brand').click();
              await visiting.page.waitForFunction(()=>location.hash==='#home',null, {timeout:9000}).catch(async()=>{throw Error('로고로 나가지 못함')});
            }
          }finally{await visiting.context.close();}
        }
      }
    }
    assert.ok(visitorBookBuffer,'비교용 방문자 책 캡처가 만들어졌다');
    const comparison=await browser.newPage({ locale: 'ko-KR',viewport:{width:2880,height:900}});
    await comparison.setContent('<style>body{margin:0;display:flex}img{width:1440px;height:900px;object-fit:contain}</style>'+
      '<img alt="내 책" src="data:image/png;base64,'+ownerBuffer.toString('base64')+'">'+
      '<img alt="방문자 책" src="data:image/png;base64,'+visitorBookBuffer.toString('base64')+'">');
    await comparison.screenshot({path:path.join(CAPTURE_DIR,'owner-vs-visitor-book-1440-night.png')});
    await comparison.close();
    await owner.context.close();
    await ownerPhone.context.close();
    const legacy=await openShell({width:1440,view:'book',legacy:true});
    assert.equal((await metrics(legacy.page)).source,'share','#share/<id> 옛 주소도 감상한다');
    await legacy.context.close();
    const authenticated=await openShell({width:1440,view:'book',authenticatedShare:true});
    try{
      await authenticated.page.waitForFunction(()=>!document.querySelector('#account-avatar')?.hidden,null, {timeout:8000});
      assert.equal(await authenticated.page.locator('#account-entry').isHidden(),true,'로그인한 방문자는 계정 단추를 본다');
      await authenticated.page.locator('#account-avatar').click();
      await authenticated.page.waitForFunction(()=>location.hash.startsWith('#my/home'),null,{timeout:8000});
    }finally{await authenticated.context.close();}
    const signedLogo=await openShell({width:1440,view:'book',authenticatedShare:true});
    try{
      await signedLogo.page.waitForFunction(()=>!document.querySelector('#account-avatar')?.hidden,null,{timeout:8000});
      await signedLogo.page.locator('.brand').click();
      await signedLogo.page.waitForFunction(()=>location.hash==='#home'&&window.LT41?.source==='server',null,{timeout:12000});
      assert.deepEqual(signedLogo.writes.filter(item=>!(item.method==='POST'&&item.path==='/api/share-flow')),[],'방문자 로고는 내 계정을 읽기만 한다');
      assert.equal(signedLogo.writes.filter(item=>item.method==='POST'&&item.path==='/api/share-flow').length,1,'공유를 열 때 흐름 요청은 방문에 한 번');
    }finally{await signedLogo.context.close();}
    assert.equal(matrix.length,12,'지시한 1440·390 × 밤·정원 × 책·보드·지도 12장');
    console.log('방문자 캡처 12장 + 비교 1장 확인:',CAPTURE_DIR);
  }finally{
    await browser?.close().catch(()=>{});
    server.close();
  }
});

test('#1443 방문 주소는 로그아웃·로그인 방문자의 기록과 저장값을 바꾸지 않는다', {
  skip: REQUIRE ? false : skip, timeout: 180000
}, async () => {
  if (skip) assert.fail('필수 브라우저가 없어 방문 읽기 전용 검증을 진행할 수 없어요: '+skip);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const shareId = 'visit-fixture-0000000001';
  const time = '2026-11-28T00:00:00.000Z';
  const ownerTree = visitFixtureTree('owner-fixture','내 기록 시험',time);
  const publicTree = {...ownerTree, id:shareId, subject:'공개 기록 시험'};
  const publicPrefs = {dateStyle:'dot',titleDisplay:'both',bookDisplay:'book',shelfView:'carousel',treeChipOrder:[],theme:'night'};
  const screens = {book:'track59-sketchbook.html',board:'track58-pinboard.html',network:'track56-network.html',tree:'track61-tree.html'};
  let activeRequests=[];
  // #1615: 두 기기 저장소의 원래 값과 메서드 정의를 비교한다.
  // #1443 2단계: 방문 중에는 getItem이 null을 돌려주므로(읽기 차단) 원래 저장값은 이름 접근으로 읽는다.
  // 흐름 모듈이 방문 중에 적는 lt.flow.* 만 비교에서 뺀다. 그 밖 키는 방문 전과 같아야 한다.
  const snapshot = page => page.evaluate(() => {
    const values=storage=>Object.fromEntries(Object.keys(storage).filter(key=>!String(key).startsWith('lt.flow.')).sort().map(key=>[key,storage[key]]));
    return {local:values(localStorage),session:values(sessionStorage)};
  });
  const methodsRestored = target => target.evaluate(() => ['setItem','removeItem','clear'].every(name=>{
    const original=window.__visitStorageOriginal[name], now=Object.getOwnPropertyDescriptor(Storage.prototype,name);
    return original.value===now.value && original.writable===now.writable && original.enumerable===now.enumerable && original.configurable===now.configurable;
  }));
  const tryStorageWrites = target => target.evaluate(async()=>{
    const {writeCachedWorkspace,clearCachedWorkspace,rememberLoginSubject,forgetLoginSubject}=await import('/v41/workspace-cache.mjs');
    const {rememberAccountPosition,stashPendingOwnerRoute}=await import('/v41/selection-location.mjs');
    // 실제 작업 공간·로그인 표식·최근 위치 저장 함수와 직접 저장 호출을 모두 통과시킨다.
    writeCachedWorkspace(localStorage,'fixture-visitor',{version:1,trees:[],prefs:{}});
    clearCachedWorkspace(localStorage,'fixture-visitor');
    rememberLoginSubject(localStorage,'other-fixture');
    forgetLoginSubject(localStorage);
    rememberAccountPosition(localStorage,'fixture-visitor',{treeId:'other-tree',momentId:'other-moment',view:'board'});
    stashPendingOwnerRoute(sessionStorage,'#my/board?tree=other-tree&moment=other-moment');
    for(const storage of [localStorage,sessionStorage]){
      for(const key of ['lt41.theme','lt41.boardTheme','lovetree.v41.login-subject','lovetree.v41.workspace-cache:fixture-visitor','lovetree.v41.account-positions.v1','lovetree.v41.pending-owner-route.v1']){
        storage.setItem(key,'방문 중 바꾸기');
        storage.removeItem(key);
      }
      storage.setItem('lt41.visit-new','방문 중 새 값');
      storage.setItem('lovetree.v41.visit-new','방문 중 새 값');
      // 보호 대상 밖의 개별 키는 기존 동작을 지킨다.
      storage.setItem('other.visit-probe','허용');
      if(storage.getItem('other.visit-probe')!=='허용')throw Error('다른 키 쓰기 차단');
      storage.removeItem('other.visit-probe');
      storage.clear();
    }
  });
  const waitVisit = async (page,view) => {
    const filename=screens[view];
    try {
      await page.waitForFunction(({filename,shareId,view})=>{
        const frame=document.querySelector('#view'),ctx=window.LT41;
        return location.hash===`#visit/${shareId}/${view==='network'?'map':view}` && ctx?.source==='share' && ctx.visitReadOnly===true && ctx.writable===false
          && frame&&!frame.hidden&&frame.contentDocument?.readyState==='complete'
          && frame.contentWindow?.location?.pathname?.endsWith(filename)
          && frame.contentWindow?.LTDEMO?.visitReadOnly===true
          && (frame.contentDocument?.querySelector('.lt-screen-toolbar')||frame.contentDocument?.querySelector('header'));
      },{filename,shareId,view},{timeout:15000});
    } catch (error) {
      const diagnostic=await page.evaluate(requests=>({
        hash:location.hash,source:window.LT41?.source,tree:window.LT41?.tree?.id,visitReadOnly:window.LT41?.visitReadOnly,
        confirmOpen:!!document.querySelector('#lt-confirm')?.open,empty:document.querySelector('#empty')?.innerText?.slice(0,160),
        frames:[...document.querySelectorAll('#stage>iframe')].map(frame=>({id:frame.id,hidden:frame.hidden,url:frame.contentWindow?.location.href,ready:frame.contentDocument?.readyState})),
        requests
      }),activeRequests.slice(-12));
      throw Error('방문 화면 진입 실패: '+JSON.stringify({view,diagnostic}));
    }
    const element=await page.locator('#view').elementHandle();
    const frame=await element?.contentFrame();
    assert.ok(frame,view+' 방문 화면 프레임');
    await frame.waitForFunction(()=>!!window.LTDEMO?.moments,null,{timeout:10000});
    return frame;
  };
  let browser;
  try {
    browser = await chromium.launch({headless:true});
    for (const authenticated of [false,true]) {
      const label=authenticated?'로그인 방문자':'로그아웃 방문자';
      const context=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
      try {
        const requests=[];
        activeRequests=requests;
        await context.addInitScript(()=>{
          window.__visitStorageOriginal=Object.fromEntries(['setItem','removeItem','clear'].map(name=>[name,Object.getOwnPropertyDescriptor(Storage.prototype,name)]));
        });
        await context.route('**/api/**',route=>{
          const request=route.request(),u=new URL(request.url());
          requests.push({method:request.method(),path:u.pathname});
          if(u.pathname===`/api/public/visits/${shareId}`)return route.fulfill({status:200,json:{
            ok:true,visit:{shareId,view:'book',entryMomentId:'m1',momentCount:publicTree.moments.length,updatedAt:time,aiTester:false,ownerLabel:'',prefs:publicPrefs,omittedPrivateMedia:0},tree:publicTree,shelf:[],stats:{}
          }});
          if(u.pathname===`/api/public/shares/${shareId}`)return route.fulfill({status:200,json:{
            ok:true,share:{id:shareId,view:'book',entryMomentId:'m1'},tree:ownerTree
          }});
          if(u.pathname==='/api/workspace')return route.fulfill({status:200,json:{
            revision:1,state:{version:1,trees:[ownerTree],prefs:{...publicPrefs}},subject:'fixture-visitor',writeSubjectBound:true,savedAt:time
          }});
          if(u.pathname==='/api/account')return route.fulfill(authenticated
            ? {status:200,json:{ok:true,subject:'fixture-visitor',email:'방문자'}}
            : {status:401,json:{ok:false,error:{code:'not_logged_in'}}});
          return route.fulfill({status:200,json:{ok:true,items:[],shares:[]}});
        });
        await context.route('**://i.ytimg.com/**',route=>route.abort());
        await context.route('**/auth/**',route=>{
          const request=route.request(),u=new URL(request.url());
          requests.push({method:request.method(),path:u.pathname});
          return route.fulfill({status:401,json:{ok:false,error:{code:'not_logged_in'}}});
        });
        const page=await context.newPage(),errors=[];
        page.on('pageerror',e=>errors.push(String(e).slice(0,160)));
        await page.goto(base+'/v41/visit-seed.html',{waitUntil:'domcontentloaded'});
        await page.evaluate(({ownerTree,publicPrefs})=>{
          const values={
            'lt41.theme':'night','lt41.boardTheme':'night','lt41.bookDisplay':'book','lt41.titleDisplay':'both',
            'lt41.shelfView':'carousel','lt41.dateStyle':'dot','lt41.network.view':'network','lt41.avatarLetter':'V','lt41.tips.bookStory':'seen'
          };
          Object.assign(values,{
            'lovetree.v41.workspace-cache:fixture-visitor':JSON.stringify({version:1,subject:'fixture-visitor',state:{version:1,trees:[ownerTree],prefs:publicPrefs}}),
            'lovetree.v41.workspace-cache:last':'fixture-visitor',
            'lovetree.v41.login-subject':'fixture-visitor',
            'lovetree.v41.account-positions.v1':JSON.stringify({version:1,entries:[{subject:'fixture-visitor',treeId:ownerTree.id,momentId:'m1',view:'book'}]}),
            'other.keep':'그대로'
          });
          for(const [key,value] of Object.entries(values))localStorage.setItem(key,value);
          for(const [key,value] of Object.entries({
            'lt41.theme':'night','lt41.boardTheme':'night','lt41.logoutNotice':'1',
            'lovetree.v41.pending-owner-route.v1':'#my/book?tree=owner-fixture&moment=m1',
            'lovetree.v41.session-probe':'내 세션','other.keep':'그대로'
          }))sessionStorage.setItem(key,value);
        },{ownerTree,publicPrefs});
        assert.equal(await methodsRestored(page),true,label+' 방문 전 원래 저장 함수');
        const before=await snapshot(page),visitMarker=requests.length;
        await page.goto(base+'/v41/#visit/'+shareId+'/book',{waitUntil:'domcontentloaded'});
        await waitVisit(page,'book');
        if(authenticated)await page.waitForFunction(()=>!document.querySelector('#account-avatar')?.hidden,null,{timeout:8000});
        assert.deepEqual(await page.evaluate(()=>({
          source:window.LT41.source,treeId:window.LT41.tree.id,treeCount:window.LT41.trees.length,
          readOnly:window.LT41.readOnly,visitReadOnly:window.LT41.visitReadOnly,writable:window.LT41.writable,
          theme:window.LT41.prefs.theme,globalReadOnly:globalThis.LT41_VISIT_READ_ONLY
        })),{source:'share',treeId:shareId,treeCount:1,readOnly:true,visitReadOnly:true,writable:false,theme:'night',globalReadOnly:true},label+' 공개 트리만 연다');
        assert.deepEqual(await snapshot(page),before,label+' 진입 직후 두 저장소 값 동일(#1615 실제 로그아웃 안내 제거 경로 포함)');
        assert.equal(await methodsRestored(page),false,label+' 방문 중 셸 저장 보호 활성');
        await tryStorageWrites(page);
        assert.deepEqual(await snapshot(page),before,label+' 셸 작업 공간·로그인·최근 위치·세션·전체 지우기 차단');
        await page.locator('#theme-toggle').click();
        await page.waitForFunction(()=>document.documentElement.getAttribute('data-lt-theme')==='garden'&&window.LT41?.prefs?.theme==='garden',null,{timeout:5000});
        assert.deepEqual(await snapshot(page),before,label+' 테마 변경은 방문 메모리에만 남는다');
        for(const view of ['board','network','tree','book']){
          await page.locator(`#tree-views button[data-view="${screens[view]}"]`).click();
          const frame=await waitVisit(page,view);
          assert.equal(await methodsRestored(frame),false,label+' '+view+' 프레임 저장 보호 활성');
          await page.evaluate(()=>{
            const w=document.querySelector('#view').contentWindow;
            (window.__visitFrameMethods ||= []).push({proto:w.Storage.prototype,original:w.__visitStorageOriginal});
          });
          const flags=await frame.evaluate(()=>({readOnly:window.LTDEMO.readOnly,visitReadOnly:window.LTDEMO.visitReadOnly,globalReadOnly:globalThis.LT41_VISIT_READ_ONLY,theme:parent.LT41?.prefs?.theme}));
          assert.deepEqual(flags,{readOnly:true,visitReadOnly:true,globalReadOnly:true,theme:'garden'},label+' '+view+' 읽기 전용·세션 테마 유지');
          await frame.evaluate(()=>{
            localStorage.setItem('lt41.titleDisplay','title');
            localStorage.removeItem('lt41.boardTheme');
            localStorage.setItem('lt41.network.view','tag');
            localStorage.setItem('lt41.bookDisplay','list');
          });
          await tryStorageWrites(frame);
          assert.deepEqual(await snapshot(page),before,label+' '+view+' 안쪽 두 저장소 시도 차단');
        }
        await page.evaluate(({shareId})=>{location.hash=`#visit/${shareId}/board`},{shareId});
        await waitVisit(page,'board');
        assert.equal(await page.evaluate(()=>window.LT41?.prefs?.theme),'garden',label+' 방문 안에서 주소를 바꿔도 세션 테마 유지');
        await page.locator(`#tree-views button[data-view="${screens.book}"]`).click();
        await waitVisit(page,'book');
        await page.evaluate(()=>{
          localStorage.setItem('lt41.theme','night');
          localStorage.removeItem('lt41.avatarLetter');
        });
        const frame=page.frames().find(f=>f.url().endsWith('/'+screens.book));
        assert.ok(frame,label+' 책 프레임');
        await frame.evaluate(()=>parent.postMessage({type:'lt41-write',mode:'edit',momentId:'m1'},location.origin));
        await page.waitForTimeout(180);
        assert.equal(await page.locator('#write-panel').evaluate(el=>el.open),false,label+' 쓰기 메시지 차단');
        const blocked=await page.evaluate(async()=>{
          const {createWorkspaceApi}=await import('/v41/api.mjs');
          return createWorkspaceApi().put({});
        });
        assert.equal(blocked.status,403,label+' 다른 모듈 영역 저장도 api 관문에서 차단');
        assert.equal(blocked.code,'visit_read_only');
        assert.deepEqual(await snapshot(page),before,label+' 모든 조작 뒤 두 저장소 값 동일');
        const visitRequests=requests.slice(visitMarker);
        const flowRequest=r=>r.method==='POST'&&r.path==='/api/share-flow';
        const visitWrites=visitRequests.filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method));
        assert.deepEqual(visitWrites.filter(r=>!flowRequest(r)),[],label+' 저장·설정·테마 요청 0회');
        assert.equal(visitWrites.filter(flowRequest).length,1,label+' 공유를 열 때 흐름 요청은 방문에 한 번');
        assert.equal(visitRequests.some(r=>r.path==='/api/workspace'),false,label+' 방문 중 내 기록 읽기 0회');
        assert.equal(visitRequests.filter(r=>r.path==='/auth/refresh').length,0,label+' 방문 중 인증 갱신 요청 0회');
        if(authenticated)await shot(page,'1443-visit-authenticated-book-garden');
        // #1443 3단계(11-27 결정 2): 옛 공유 주소(#share/…)로 들어와도 같은 방문 화면 구조로 열리고 방문 읽기를 쓴다 — 저장값은 그대로다.
        const shareMarker=requests.length;
        await page.evaluate(({shareId})=>{location.hash=`#share/${shareId}/book`},{shareId});
        await page.waitForFunction(({shareId,filename})=>{
          const frame=document.querySelector('#view');
          return location.hash===`#visit/${shareId}/book`&&window.LT41?.source==='share'&&window.LT41?.visitReadOnly===true
            &&globalThis.LT41_VISIT_READ_ONLY===true&&frame?.contentWindow?.LTDEMO?.visitReadOnly===true&&frame.contentWindow?.location?.pathname?.endsWith(filename);
        },{shareId,filename:screens.book},{timeout:15000});
        assert.ok(requests.slice(shareMarker).some(r=>r.path===`/api/public/visits/${shareId}`),label+' 옛 공유 주소도 방문 읽기 경로를 쓴다');
        assert.equal(requests.slice(shareMarker).some(r=>r.path===`/api/public/shares/${shareId}`),false,label+' 옛 공유 읽기 경로는 쓰지 않는다');
        const throughShare=requests.slice(visitMarker).filter(r=>!['GET','HEAD','OPTIONS'].includes(r.method));
        assert.deepEqual(throughShare.filter(r=>!(r.method==='POST'&&r.path==='/api/share-flow')),[],label+' 옛 공유 주소로 들어와도 다른 쓰기 0');
        assert.equal(throughShare.filter(r=>r.method==='POST'&&r.path==='/api/share-flow').length,1,label+' 같은 방문에서 흐름 요청은 여전히 한 번');
        assert.deepEqual(await snapshot(page),before,label+' 옛 공유 주소로 들어와도 두 저장소 값 동일');
        // 종료 경계의 값을 기록한다. 방문 밖 화면(둘러보기)으로 나가 방문을 끝낸다.
        await page.evaluate(()=>{
          const atEnd=()=>{
            if(globalThis.LT41_VISIT_READ_ONLY)return;
            const values=storage=>Object.fromEntries(Object.keys(storage).filter(key=>!String(key).startsWith('lt.flow.')).sort().map(key=>[key,storage.getItem(key)]));
            window.__visitEndSnapshot={local:values(localStorage),session:values(sessionStorage)};
            window.removeEventListener('lt41-visit-storage-mode',atEnd);
          };
          window.addEventListener('lt41-visit-storage-mode',atEnd);
        });
        await page.evaluate(()=>{location.hash='#explore'});
        await page.waitForFunction(()=>location.hash==='#explore'&&globalThis.LT41_VISIT_READ_ONLY===false&&document.getElementById('community-panel')?.open===true,null,{timeout:15000});
        assert.deepEqual(await page.evaluate(()=>window.__visitEndSnapshot),before,label+' 방문 종료 경계에서 두 저장소 값 동일');
        assert.equal(await methodsRestored(page),true,label+' 방문 종료 셸 원래 저장 함수와 속성 복귀');
        const shareFrame=await (await page.locator('#view').elementHandle()).contentFrame();
        assert.equal(await methodsRestored(shareFrame),true,label+' 방문 종료 뒤 남은 프레임도 원래 저장 함수');
        assert.equal(await page.evaluate(()=>window.__visitFrameMethods.every(({proto,original})=>Object.keys(original).every(name=>{
          const now=Object.getOwnPropertyDescriptor(proto,name),old=original[name];
          return now.value===old.value&&now.writable===old.writable&&now.enumerable===old.enumerable&&now.configurable===old.configurable;
        }))),true,label+' 지나온 방문 프레임도 원래 저장 함수로 복귀');
        // 방문을 끝낸 뒤에는 두 저장소의 보호 키를 다시 쓸 수 있다.
        for(const target of [page,shareFrame]){
          assert.equal(await target.evaluate(()=>{
            for(const storage of [localStorage,sessionStorage]){
              storage.setItem('lovetree.v41.visit-new','종료 뒤 허용');
              if(storage.getItem('lovetree.v41.visit-new')!=='종료 뒤 허용')return false;
              storage.removeItem('lovetree.v41.visit-new');
              if(storage.getItem('lovetree.v41.visit-new')!==null)return false;
            }
            return true;
          }),true,label+' 방문 종료 뒤 저장·제거 복귀');
        }
        assert.deepEqual(errors,[],label+' 화면 스크립트 오류 없음');
        console.log(label+': 저장 요청 0·저장값 동일·옛 공유 주소도 방문 화면 확인');
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close().catch(()=>{});
    server.close();
  }
});

test('#1259 방문자 책 첫 안내가 제목과 크게 보기 영상 조작부를 가리지 않는다', {skip:REQUIRE?false:skip,timeout:90000}, async()=>{
 if(skip)assert.fail(skip);
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const shareId='visitor-notice-1259-fixture',time='2026-11-24T00:00:00.000Z';
 const fixture={...tree,subject:'시험 트리',coverMomentId:'',coverDesign:'',inbox:false,createdAt:time,updatedAt:time,moments:tree.moments.map((m,i)=>({...m,createdAt:time,links:[],...(i===0?{title:'세로 영상과 함께 남긴 첫 순간',url:'https://www.youtube.com/shorts/dQw4w9WgXcQ',mediaMetadata:{title:'시험 세로 영상',vertical:true}}:{})}))};
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['garden','night']){
   const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   const key=width+'-'+theme;
   try{
    await context.addInitScript(t=>{localStorage.setItem('lt41.theme',t)},theme);
    await context.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==base){
      if(u.hostname.includes('youtube')&&u.pathname.startsWith('/embed/'))return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ko"><meta charset="utf-8"><style>body{margin:0;background:#24212b;color:#fff;display:grid;place-items:center;height:100vh}footer{position:absolute;bottom:0;left:0;right:0;padding:12px;background:#131018}</style><body><main>시험용 세로 영상</main><footer id="controls">▶　0:01 / 0:16　━━━━━━</footer></body></html>'});
      if(u.hostname==='i.ytimg.com')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="180" height="320"><rect width="180" height="320" fill="#51404e"/><circle cx="90" cy="160" r="35" fill="#e9d3bd"/></svg>'});
      return r.abort();
     }
     if(u.pathname==='/api/public/shares/'+shareId)return r.fulfill({json:{ok:true,share:{id:shareId,view:'book',entryMomentId:'m1'},tree:fixture,aiTester:true}});
     if(u.pathname==='/api/public/visits/'+shareId)return r.fulfill({json:asVisit({share:{id:shareId,view:'book',entryMomentId:'m1'},tree:fixture,aiTester:true})});
     if(u.pathname==='/api/account')return r.fulfill({status:401,json:{ok:false,error:{code:'not_logged_in'}}});
     if(u.pathname.startsWith('/api/'))return r.fulfill({json:{ok:true,items:[],shares:[]}});
     return r.continue();
    });
    const p=await context.newPage();await p.goto(base+'/v41/#share/'+shareId+'/book',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.LT41?.source==='share'&&!document.querySelector('#view').hidden&&!!document.querySelector('#view').contentDocument?.querySelector('.moment-title'),null,{timeout:15000});
    const f=p.frameLocator('#view'),toast=p.locator('#toast');
    await p.locator('#lt-visitor-caption').waitFor({state:'visible'});
    const measure=()=>p.evaluate(()=>{
     const t=document.querySelector('#lt-visitor-caption'),f=document.querySelector('#view'),d=f.contentDocument;
     const box=(e,dx=0,dy=0)=>{const r=e.getBoundingClientRect();return {left:r.left+dx,right:r.right+dx,top:r.top+dy,bottom:r.bottom+dy,width:r.width,height:r.height}};
     const shown=e=>!!e&&e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
     const tr=shown(t)?box(t):null,outer=box(f),style=getComputedStyle(f);
     const left=outer.left+f.clientLeft+parseFloat(style.paddingLeft);
     const top=outer.top+f.clientTop+parseFloat(style.paddingTop);
     const width=f.contentWindow.innerWidth,height=f.contentWindow.innerHeight;
     const fr={left,top,width,height,right:left+width,bottom:top+height};
     const titles=[...d.querySelectorAll('.moment-title')].filter(shown).map(e=>box(e,fr.left,fr.top));
     const media=d.querySelector('.lt-lightbox-media');
     const mr=shown(media)?box(media,fr.left,fr.top):null;
     const intersection=(a,b)=>a&&b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):0;
     const nav=d.querySelector(".nav-pill");const nr=shown(nav)?box(nav,fr.left,fr.top):null;
     return {nav:nr,notice:tr,frame:fr,titles,titleOverlap:titles.map(r=>intersection(tr,r)),frameOverlap:intersection(tr,fr),media:mr,mediaOverlap:intersection(tr,mr),hidden:t.hidden};
    });
    assert.equal(await f.locator('.story-tip').count(),0,key+' 방문자 쓰기 안내 0개');
    assert.equal(await p.evaluate(()=>localStorage.getItem('lt41.tips.bookStory')),null,key+' 방문자는 내 기록의 최초 안내 상태를 소비하지 않는다');
    const book=await measure();
    assert.ok(book.notice&&book.titles.length,key+' 첫 안내와 제목이 실제로 표시된다');
    assert.equal(book.frameOverlap,0,key+' 책 화면과 안내의 교차 면적 0: '+JSON.stringify(book));
    assert.ok(book.titleOverlap.every(x=>x===0),key+' 제목 교차 면적 0');
    if(width===390){
     assert.ok(book.nav&&book.nav.bottom<=book.frame.bottom+0.5,key+' 페이지 이동 줄 전체 표시: '+JSON.stringify(book));
     const next=f.locator('.nav-pill #nextBtn');
     const target=await next.evaluate(e=>{const r=e.getBoundingClientRect();return {w:r.width,h:r.height,hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}});
     assert.ok(target.w>=44&&target.h>=44&&target.hit,key+' 페이지 이동 단추 실제 클릭 영역: '+JSON.stringify(target));
    }
    await shot(p,'1259-'+key+'-book');
    const linksBefore=await p.evaluate(()=>{const l=document.querySelector('.home-links');return !!l&&l.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})});
    await f.locator('[data-yt-expand]:visible').first().click({timeout:3000});
    await f.locator('.lt-lightbox-media').waitFor({state:'visible'});
    await p.waitForFunction(()=>document.body.classList.contains('lt-book-lightbox-open'),null,{timeout:2000});
    const video=await measure();
    assert.ok(video.media,key+' 영상 재생 칸 표시');
    assert.equal(video.hidden,false,key+' 안내 시간 안에 크게 보기 검사');
    assert.equal(video.notice,null,key+' 크게 보기 중 첫 안내 숨김');
    assert.equal(video.mediaOverlap,0,key+' 재생 조작부를 포함한 영상 영역 교차 면적 0');
    assert.equal(await p.evaluate(()=>{const l=document.querySelector('.home-links');return !!l&&l.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})}),false,key+' 크게 보기 중 아래 링크(새 소식·의견 보내기…) 숨김');
    await shot(p,'1259-'+key+'-vertical');
    await f.locator('.lt-lightbox-close').click();
    await p.waitForFunction(()=>!document.body.classList.contains('lt-book-lightbox-open'),null,{timeout:2000});
    assert.equal(await p.evaluate(()=>{const l=document.querySelector('.home-links');return !!l&&l.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})}),linksBefore,key+' 크게 보기를 닫으면 아래 링크가 열기 전 상태로 돌아온다');
    console.log('#1259',key,'제목 교차 0, 영상 교차 0');
   }finally{await context.close()}
  }
 }finally{await browser?.close();server.close()}
});


test('#1259 방문자 보드 유튜브 표지는 자동 표시하고 외부 사진은 동의를 기다린다', {skip:REQUIRE?false:skip,timeout:90000}, async()=>{
 if(skip)assert.fail(skip);
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const shareId='visitor-board-1259-fixture',time='2026-11-24T00:00:00.000Z';
 const fixture={...tree,subject:'시험 트리',createdAt:time,updatedAt:time,moments:tree.moments.map((m,i)=>({...m,createdAt:time,links:[],...(i===1?{url:'https://www.youtube.com/shorts/abc123DEF45',mediaMetadata:{title:'세로 영상',vertical:true}}:i===2?{url:'https://external.test/photo.png'}:{})}))};
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['garden','night']){
   const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   const external=[],yt=[],writes=[],key=width+'-'+theme;
   try{
    await context.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    await context.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==base){
      if(u.hostname==='i.ytimg.com'){
       yt.push(u.href);
       const vertical=u.pathname.includes('oardefault'),w=vertical?180:480,h=vertical?320:360;
       return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#51404e"/><circle cx="'+w/2+'" cy="'+h/2+'" r="45" fill="#e9d3bd"/></svg>'});
      }
      if(u.hostname==='external.test')external.push(u.href);
      return r.abort();
     }
     if(u.pathname.startsWith('/api/')&&!['GET','HEAD','OPTIONS'].includes(r.request().method()))writes.push(u.pathname);
     if(u.pathname==='/api/public/shares/'+shareId)return r.fulfill({json:{ok:true,share:{id:shareId,view:'board',entryMomentId:'m1'},tree:fixture}});
     if(u.pathname==='/api/public/visits/'+shareId)return r.fulfill({json:asVisit({share:{id:shareId,view:'board',entryMomentId:'m1'},tree:fixture})});
     if(u.pathname==='/api/account')return r.fulfill({status:401,json:{ok:false,error:{code:'not_logged_in'}}});
     if(u.pathname.startsWith('/api/'))return r.fulfill({json:{ok:true,items:[],shares:[]}});
     return r.continue();
    });
    const p=await context.newPage();await p.goto(base+'/v41/#share/'+shareId+'/board',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.LT41?.source==='share'&&!document.querySelector('#view').hidden&&document.querySelector('#view').contentDocument?.querySelectorAll('#cardLayer .card').length===3,null,{timeout:15000});
    const f=p.frameLocator('#view');
    for(const id of ['m1','m2']){
     const card=f.locator('.card[data-id="'+id+'"]');
     const img=card.locator('.lt-yt-preview > img');
     assert.equal(await img.count(),1,key+' '+id+' 카드 내용: '+await card.innerHTML());
     // 표지는 크기(세로 영상 여부)를 안 뒤 한 번 다시 그려져 그림 요소가 바뀔 수 있다. 잡아 둔 요소를 쓰지 않고
     // 매번 새로 찾아 '보이게 하고 다 읽혔는지'를 본다(요소 떨어짐으로 흔들리던 것 — 판정은 그대로).
     const frame=p.frames().find(fr=>fr.parentFrame()&&fr.url().includes('track58-pinboard'));
     let shown=false;
     for(let i=0;i<40&&!shown;i++){
      shown=await frame.evaluate(cardId=>{
       const e=document.querySelector('.card[data-id="'+cardId+'"] .lt-yt-preview > img');
       if(!e)return false;
       e.scrollIntoView({block:'center'});
       return e.complete&&e.naturalWidth>120&&e.naturalHeight>90;
      },id).catch(()=>false);
      if(!shown)await p.waitForTimeout(200);
     }
     assert.ok(shown,key+' '+id+' 썸네일 표시');
     assert.equal(await card.locator('[data-lt-load]').count(),0,key+' 빈 표지 0');
     assert.equal(await card.locator('[data-lt-auto]').count(),0,key+' 소유자 전용 확인 제외');
    }
    assert.equal(await f.locator('.card[data-id="m3"] [data-lt-load]').count(),1,key+' 외부 사진 동의 유지');
    assert.equal(await f.locator('.card[data-id="m3"] img').count(),0,key+' 외부 사진 자동 표시 없음');
    assert.equal(external.length,0,key+' 외부 사진 요청 0');
    assert.ok(yt.some(u=>u.includes('dQw4w9WgXcQ'))&&yt.some(u=>u.includes('abc123DEF45')),key+' 두 영상 표지 요청');
    assert.deepEqual(writes.filter(path=>path!=='/api/share-flow'),[],key+' 공유 보기 쓰기 0');
    assert.equal(writes.filter(path=>path==='/api/share-flow').length,1,key+' 공유를 열 때 흐름 요청은 방문에 한 번');
    await f.locator('.card[data-id="m1"]').scrollIntoViewIfNeeded();
    await p.evaluate(()=>{const toast=document.querySelector('#toast');if(toast)toast.hidden=true;});
    await shot(p,'1259-'+key+'-board');
    console.log('#1259',key,'유튜브 표지 2, 빈 표지 0, 외부 사진 요청 0');
   }finally{await context.close()}
  }
 }finally{await browser?.close();server.close()}
});


test('#1259 방문자 지도 시작 제목과 실제 연결선 교차 0', {skip:REQUIRE?false:skip,timeout:90000}, async()=>{
 if(skip)assert.fail(skip);
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const shareId='visitor-map-1259-fixture',time='2026-11-24T00:00:00.000Z';
 const fixture={...tree,subject:'시험 트리',createdAt:time,updatedAt:time,moments:tree.moments.map((m,i)=>({...m,createdAt:time,links:[],...(i===0?{title:'처음 함께 듣고 오래 기억하고 싶었던 특별한 순간의 이야기',mediaMetadata:null}:i===1?{url:'https://www.youtube.com/shorts/abc123DEF45',mediaMetadata:{title:'세로 영상',vertical:true}}:{})}))};
 let browser;
 try{
  browser=await chromium.launch({headless:true});
  for(const [width,height] of [[1440,900],[390,844]])for(const theme of ['garden','night']){
   const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   const key=width+'-'+theme;
   try{
    await context.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.boardTheme',t==='garden'?'paper':'night')},theme);
    await context.route('**/*',r=>{
     const u=new URL(r.request().url());
     if(u.origin!==base){
      if(u.hostname==='i.ytimg.com')return r.fulfill({headers:{'access-control-allow-origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360"><rect width="100%" height="100%" fill="#51404e"/><circle cx="240" cy="180" r="45" fill="#e9d3bd"/></svg>'});
      return r.abort();
     }
     if(u.pathname==='/api/public/shares/'+shareId)return r.fulfill({json:{ok:true,share:{id:shareId,view:'network',entryMomentId:'m1'},tree:fixture}});
     if(u.pathname==='/api/public/visits/'+shareId)return r.fulfill({json:asVisit({share:{id:shareId,view:'network',entryMomentId:'m1'},tree:fixture})});
     if(u.pathname==='/api/account')return r.fulfill({status:401,json:{ok:false,error:{code:'not_logged_in'}}});
     if(u.pathname.startsWith('/api/'))return r.fulfill({json:{ok:true,items:[],shares:[]}});
     return r.continue();
    });
    const p=await context.newPage();await p.goto(base+'/v41/#share/'+shareId+'/network',{waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>window.LT41?.source==='share'&&!document.querySelector('#view').hidden&&document.querySelector('#view').contentWindow?.__lt?.labels().length>0,null,{timeout:15000});
    await p.evaluate(()=>{const toast=document.querySelector('#toast');if(toast)toast.hidden=true;});
    await p.waitForTimeout(400);
    const result=await p.evaluate(()=>{
     const w=document.querySelector('#view').contentWindow,lt=w.__lt;
     const label=lt.labels().find(l=>l.id===lt.FIRST?.id||l.text.startsWith('여기서 시작'));
     if(!label)return {label:null,labels:lt.labels(),first:lt.FIRST?.id,segments:lt.edgeSegments().length};
     const r=label.rect;
     // 실제 렌더링 선분을 촘촘하게 샘플링하여 상자 내부에 진입하는지 독립 검증.
     const hits=lt.edgeSegments().filter(e=>{
      for(let i=0;i<=100;i++){const t=i/100,x=e.a.x+(e.b.x-e.a.x)*t,y=e.a.y+(e.b.y-e.a.y)*t;
       if(x>=r.l-e.pad&&x<=r.r+e.pad&&y>=r.t-e.pad&&y<=r.b+e.pad)return true;
      }return false;
     });
     return {label,segments:lt.edgeSegments().length,hits:hits.length};
    });
    assert.ok(result.label,key+' 시작 제목 표시: '+JSON.stringify(result));
    assert.ok(result.segments>0,key+' 실제 연결선 표시');
    assert.equal(result.hits,0,key+' 교차 0: '+JSON.stringify(result));
    await shot(p,'1259-'+key+'-network');
    console.log('#1259',key,'시작 제목 표시, 연결선 교차 0');
   }finally{await context.close()}
  }
 }finally{await browser?.close();server.close()}
});

test('#1378 공유 감상: 390·1440 × 밤·정원 재생 iframe 최소 크기·가림·자동재생', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const { context, frame } = await openBook(browser, base + '/share-host.html', { width, height, theme,
          route: route => route.fulfill({ status: 200, contentType: 'image/svg+xml',
            body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>' }),
        });
        try {
          await context.route('**/api/youtube/oembed*', route => route.fulfill({
            status: 200, contentType: 'application/json', body: '{"title":"기록 영상"}',
          }));
          await context.route('**/youtube-nocookie.com/**', route => route.fulfill({
            status: 200, contentType: 'text/html', body: '<!doctype html><title>YouTube video</title>',
          }));
          await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
          await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
          if (process.env.LT_1378_SHARE_CAPTURE_DIR) {
            mkdirSync(process.env.LT_1378_SHARE_CAPTURE_DIR, { recursive: true });
            await frame.page().screenshot({ path: path.join(process.env.LT_1378_SHARE_CAPTURE_DIR, 'share-' + width + '-' + theme + '.png') });
          }
          const result = await inspectYoutubeIframe(frame.locator('iframe.yt-frame').first());
          assert.ok(result.minimum200, width + '/' + theme + ': 공유 플레이어 ' + result.width + '×' + result.height);
          assert.equal(result.blocked, 0, width + '/' + theme + ': 가림 ' + result.blockers.join(','));
          assert.equal(await countYoutubeAutoplay(frame), 1, width + '/' + theme + ': 자동재생 하나');
        } finally { await context.close(); }
      }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1378 공유 감상: 읽기 전용 영상의 임베드 거절은 플레이어 대신 원본 링크를 남긴다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const { context, frame } = await openBook(browser, base + '/share-host.html', {
      width: 390, height: 844, theme: 'garden', route: route => route.fulfill({
        status: 200, contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>',
      }),
    });
    try {
      assert.equal(await frame.evaluate(() => window.parent.LT41?.writable), false, '공유 감상 쓰기 불가');
      await context.route('**/api/youtube/oembed*', route => route.fulfill({
        status: 401, contentType: 'application/json', body: '{"error":"youtube_embed_forbidden"}',
      }));
      await context.route('**/youtube-nocookie.com/**', route => route.fulfill({
        status: 200, contentType: 'text/html', body: '<title>YouTube video</title>',
      }));
      await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
      await frame.waitForSelector('.yt-unavailable-note', { timeout: 10000 });
      assert.equal(await frame.locator('iframe.yt-frame').count(), 0, '재생 불가 iframe 제거');
      assert.equal(await frame.locator('.yt-unavailable-link[href*="youtube.com"]').count(), 1,
        '원본 YouTube 영상 링크 유지');
    } finally { await context.close(); }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});

test('#1443 visits keep the public shelf and personal workspace separate',{skip:!REQUIRE&&skip,timeout:60_000},async()=>{
  if(skip)assert.fail(skip);
  const server=await serve();
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  const id='visit-test-entry', other='visit-test-sibling', own='test-owner-tree';
  const views={shelf:'track32-bookshelf',tree:'track61-tree',book:'track59-sketchbook',board:'track58-pinboard',map:'track56-network'};
  const errors={revoked:[410,'share_revoked','공유가 취소됐어요.'],private:[403,'share_private','이 공유는 볼 수 없어요.'],hidden:[404,'share_not_found','공유 주소를 찾을 수 없어요.'],
    large:[413,'public_tree_too_large','공개 트리를 열 수 없어요.','공개로 불러올 수 있는 기록 크기를 넘었어요.']};
  const prefs={dateStyle:'long',titleDisplay:'mine',bookDisplay:'book',shelfView:'shelf',treeChipOrder:[id,other]};
  const shelf=[{shareId:id,title:'Public tree',openView:'tree',momentCount:3},{shareId:other,title:'Other tree',openView:'book',momentCount:3}];
  const hash=(share,view)=>'#visit/'+share+'/'+view;
  const navigate=(page,share,view)=>page.evaluate(value=>{location.hash=value;},hash(share,view));
  async function ready(page,view,share=id){
    await page.waitForFunction(({name,share})=>{
      const frame=document.getElementById('view');
      return window.LT41?.tree.id===share&&!frame?.hidden&&frame?.contentWindow.location.pathname.endsWith('/'+name+'.html')&&frame.contentWindow.LTDEMO?.visitReadOnly;
    },{name:views[view],share});
    assert.equal(new URL(page.url()).hash,hash(share,view));
    return (await page.locator('#view').elementHandle()).contentFrame();
  }
  async function setup(signedIn){
    const context=await browser.newContext({ locale: 'ko-KR',reducedMotion:'reduce'}), writes=[];
    context.on('request',request=>{
      if(request.url().startsWith(origin+'/')&&!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(request.method()+' '+new URL(request.url()).pathname);
    });
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      const send=(status,json)=>route.fulfill({status,json});
      if(url.pathname.startsWith('/api/public/visits/')){
        const shareId=url.pathname.split('/').at(-1), error=errors[shareId];
        if(error)return send(error[0],{error:{code:error[1],message:error[3]}});
        return send(200,{visit:{shareId,view:'tree',entryMomentId:'m1',prefs},tree:visitFixtureTree(shareId,'Public tree'),shelf});
      }
      if(['/api/workspace','/api/account'].includes(url.pathname))return signedIn
        ? send(200,{subject:'test-visitor',revision:2,writeSubjectBound:true,state:{version:1,trees:[visitFixtureTree(own,'Own tree')],prefs:{...prefs,dateStyle:'dash',theme:'garden'}}})
        : send(401,{error:{code:'unauthenticated'}});
      if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/auth/'))return send(200,{});
      return route.continue();
    });
    return {context,writes,page:await context.newPage()};
  }
  try{
    const guest=await setup(false),page=guest.page;
    await page.goto(origin+'/v41/'+hash(id,'shelf'));
    await ready(page,'shelf');
    await page.locator('#file').setInputFiles({
      name:'workspace.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({version:1,trees:[visitFixtureTree(own,'Own tree')]}))
    });
    assert.equal(await page.locator('#file').inputValue(),'');
    assert.equal(await page.evaluate(()=>window.LT41?.source),'share');
    for(const view of Object.keys(views)){
      if(view!=='shelf')await navigate(page,id,view);
      const frame=await ready(page,view);
      const result=await frame.evaluate(async()=>{
        const {createWorkspaceApi}=await import('/v41/api.mjs');
        const {createCommunityApi}=await import('/v41/community-api.mjs');
        return [(await createWorkspaceApi().put({})).code,(await createCommunityApi().momentComment('visit-test','m1','comment')).code];
      });
      assert.deepEqual(result,['visit_read_only','visit_read_only'],view);
      assert.deepEqual(guest.writes,[],view);
    }
    await page.locator('[data-view="track32-bookshelf.html"]:visible').first().click();
    const books=await ready(page,'shelf');
    assert.equal(await books.locator('[data-manage-id]').count(),0);
    await books.locator('[data-book-id="'+other+'"]').click();
    await ready(page,'book',other);
    await page.goBack();
    await ready(page,'shelf');
    await page.goBack();
    await ready(page,'map');
    for(const [key,[status,,title,detail]] of Object.entries(errors)){
      for(const view of Object.keys(views)){
        const response=page.waitForResponse(r=>r.url()===origin+'/api/public/visits/'+key);
        await navigate(page,key,view);
        assert.equal((await response).status(),status);
        await page.locator('#empty:not([hidden]) h1').filter({hasText:title}).waitFor();
        if(detail)assert.equal(await page.locator('#empty:not([hidden]) p:not([hidden])').textContent(),detail);
        assert.equal(await page.evaluate(()=>window.LT41),null);
      }
    }
    await page.locator('.brand').click();
    await page.waitForFunction(()=>location.hash==='#home'&&!window.LT41_VISIT_READ_ONLY);
    assert.deepEqual(guest.writes,[]);
    await guest.context.close();

    const member=await setup(true), owner='#my/book?tree='+own+'&moment=m2';
    const ownerReady=()=>member.page.waitForFunction(id=>window.LT41?.source==='server'&&window.LT41.tree.id===id&&window.LT41.momentId==='m2',own);
    const snapshot=()=>member.page.evaluate(()=>[Object.entries(localStorage).sort(),Object.entries(sessionStorage).sort()]);
    await member.page.goto(origin+'/v41/'+owner);
    await ownerReady();
    await navigate(member.page,id,'shelf');
    await ready(member.page,'shelf');
    const cached=await snapshot();
    await member.page.locator('[data-view="track61-tree.html"]:visible').first().click();
    await ready(member.page,'tree');
    await member.page.goBack();
    await ready(member.page,'shelf');
    assert.deepEqual(await snapshot(),cached);
    await member.page.goBack();
    await ownerReady();
    assert.equal(new URL(member.page.url()).hash,owner);
    assert.deepEqual(member.writes,[]);
    await member.context.close();
  }finally{
    await browser.close();
    await new Promise(resolve=>server.close(resolve));
  }
});

test('#2131 공유와 방문 책의 갈림길은 읽기 전용으로 이어지는 길을 여는 단추다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const { pairContrast } = await import('./helpers/screen-audit-fixtures.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const shareId = 'branch-fixture-000000001';
  const fixture = visitFixtureTree(shareId, '갈림길 시험');
  const [first, second, third] = fixture.moments;
  fixture.moments = [
    { ...first, title: '함께 본 첫 순간', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ', mediaMetadata: { title: '함께 본 첫 순간' } },
    second, { ...third, parentId: first.id }, { ...third, id: 'm4', title: '넷째 순간', parentId: first.id }
  ];
  fixture.edges = fixture.moments.slice(1).map(moment => ({
    id: '길-' + moment.id, kind: 'parent', from: first.id, to: moment.id, reason: '이어진 기록'
  }));
  const share = { id: shareId, view: 'book', entryMomentId: first.id };
  const rows = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[390, 844], [1440, 900], [844, 390], [740, 360]]) {
      const themes = height > 480 ? ['night', 'garden'] : ['night'];
      for (const theme of themes) {
        for (const mode of ['share', 'visit']) {
          const label = mode + ' ' + width + ' ' + theme;
          const member = mode === 'visit';
          const context = await browser.newContext({ locale: 'ko-KR',
            viewport: { width, height }, reducedMotion: 'reduce',
            isMobile: width === 390, hasTouch: width === 390
          });
          try {
            const prefs = { theme, bookDisplay: 'book' };
            const visit = asVisit({ share, tree: fixture });
            visit.visit.prefs = prefs;
            const writes = [];
            await context.addInitScript(value => localStorage.setItem('lt41.theme', value), theme);
            await context.route('**/*', route => {
              const request = route.request(), url = new URL(request.url());
              if (url.origin !== base) return route.abort();
              if (!url.pathname.startsWith('/api/')) return route.continue();
              const respond = (status, json) => route.fulfill({ status, json });
              if (request.method() !== 'GET' && /^\/api\/(?:workspace|trees|shares)(?:\/|$)/.test(url.pathname)) {
                writes.push(request.method() + ' ' + url.pathname);
                return respond(403, { ok: false });
              }
              if (url.pathname === '/api/public/visits/' + shareId) return respond(200, visit);
              if (url.pathname === '/api/public/shares/' + shareId) return respond(200, { ok: true, share, tree: fixture });
              if (url.pathname === '/api/account') return member
                ? respond(200, { ok: true, subject: 'branch-fixture-visitor', email: 'visitor@example.test' })
                : respond(401, { ok: false, error: { code: 'not_logged_in' } });
              if (url.pathname === '/api/workspace') return member
                ? respond(200, { revision: 1, state: { version: 1, trees: [], prefs }, subject: 'branch-fixture-visitor', writeSubjectBound: true })
                : respond(401, { ok: false, error: { code: 'not_logged_in' } });
              return respond(200, { ok: true, items: [], shares: [] });
            });
            const page = await context.newPage();
            await page.goto(base + '/v41/' + (member ? '?account=1' : '') + '#' + mode + '/' + shareId + '/book', { waitUntil: 'domcontentloaded' });
            await page.waitForFunction(id => {
              const view = document.querySelector('#view'), context = window.LT41;
              return context?.source === 'share' && context.tree?.id === id && context.visitReadOnly === true
                && !view?.hidden && view?.contentWindow?.location.pathname.endsWith('track59-sketchbook.html');
            }, shareId, { timeout: 18000 });
            const frame = await (await page.locator('#view').elementHandle()).contentFrame();
            const button = frame.locator('#branchTab');
            await button.waitFor({ state: 'visible', timeout: 10000 });
            await button.scrollIntoViewIfNeeded();
            const result = await button.evaluate(element => {
              const rect = element => element.getBoundingClientRect();
              const box = rect(element), style = getComputedStyle(element);
              const overlap = other => Math.max(0, Math.min(box.right, other.right) - Math.max(box.left, other.left))
                * Math.max(0, Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top));
              const videos = [...document.querySelectorAll('.page:not([hidden]) .yt-play, #mobileContent .yt-play')]
                .map(rect).filter(box => box.width > 0 && box.height > 0 && box.right > 0 && box.left < innerWidth);
              const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
              return {
                text: element.textContent.trim(), name: element.getAttribute('aria-label'), popup: element.getAttribute('aria-haspopup'),
                theme: document.documentElement.dataset.ltTheme || 'night',
                font: parseFloat(style.fontSize), foreground: style.color, background: style.backgroundColor,
                border: style.borderTopStyle, borderWidth: parseFloat(style.borderTopWidth), borderColor: style.borderTopColor,
                box: { x: box.x, y: box.y, width: box.width, height: box.height },
                fits: box.left >= 0 && box.right <= innerWidth && box.top >= 0 && box.bottom <= innerHeight,
                hit: element.contains(hit), navOverlap: overlap(rect(document.querySelector('.nav-pill'))),
                bookBottom: rect(document.querySelector('.book')).bottom,
                videos: videos.map(video => ({ width: video.width, height: video.height, overlap: overlap(video) })),
                readOnly: window.LTDEMO.readOnly, writable: window.LTDEMO.writable,
                edits: document.querySelectorAll('.moment-edit').length
              };
            });
            const contrast = result.background.startsWith('rgb(') ? pairContrast(result.foreground, result.background) : null;
            console.log('#2131 ' + label + ' ' + JSON.stringify({ ...result, contrast }));
            if (height > 480 && process.env.LT_SHARE635_CAPTURE_DIR) await shot(page, 'book-branch-' + mode + '-' + width + '-' + theme);
            await button.click();
            await frame.locator('#branchModal.open').waitFor({ state: 'visible', timeout: 10000 });
            assert.equal(await frame.locator('#branchChoices [data-branch-target]').count(), 3, label);
            await frame.locator('#branchChoices [data-focus="m4"]').click();
            await frame.waitForFunction(() => window.LTDEMO.get() === 'm4', null, { timeout: 10000 });
            assert.equal(await frame.locator('#branchModal.open').count(), 0, label);
            assert.deepEqual(writes, [], label);
            rows.push({ label, width, height, theme, result, contrast });
          } finally { await closeAll(() => context.close()); }
        }
      }
    }
  } finally { await closeAll(() => browser?.close(), () => closeServer(server)); }
  assert.equal(rows.length, 12);
  for (const { label, width, height, theme, result, contrast } of rows) {
    assert.match(result.text, /이어지는 길 3개 보기$/, label);
    assert.equal(result.name, '이 순간에서 이어지는 길 3개 보기', label);
    assert.equal(result.popup, 'dialog', label);
    assert.equal(result.theme, theme, label);
    assert.ok(result.font >= 14 && contrast >= 4.5, label + ' 글자 크기와 대비');
    assert.ok(result.border === 'solid' && result.borderWidth >= 1 && result.borderColor !== 'rgba(0, 0, 0, 0)', label + ' 단추 테두리');
    assert.ok(result.fits && result.hit && result.box.width >= 44 && result.box.height >= 44, label + ' 누름 영역');
    assert.equal(result.navOverlap, 0, label);
    if (width === 1440 && height === 900) assert.ok(result.box.y >= result.bookBottom, label + ' 갈림길 단추는 책장 아래에 있다');
    assert.ok(result.videos.length > 0 && result.videos.every(video => video.overlap === 0), label + ' 영상과 겹침');
    assert.deepEqual([result.readOnly, result.writable, result.edits], [true, false, 0], label);
  }
});

test('#2162 손님 책 긴 제목 두 줄과 펼치기 (1440·390, 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const { closeAll, closeServer } = await import('./helpers/close-all.mjs');
  const server = await serve(), base = 'http://127.0.0.1:' + server.address().port;
  const title = "\uadf8\ub0a0 \ud568\uaed8 \ub4e3\uace0 \ubcf4\uc558\ub358 \ud2b9\ubcc4\ud55c \uc7a5\uba74\uc744 \ub2e4\uc2dc \ud3bc\uccd0 \ubcf4\uba74\uc11c \ub5a0\uc624\ub978 \uc774\uc57c\uae30\uc640 \uac10\uc815\uc744 \ud55c \uad8c\uc758 \ucc45\uc5d0 \uc18c\uc911\ud558\uac8c \ub0a8\uae30\uace0 \uc2f6\uc5c8\ub358 \ub9c8\uc74c\uc744 \uc544\uc8fc \uae34 \uc81c\ubaa9\uc73c\ub85c \ub2f4\uc544 \ub450\uc5c8\uc2b5\ub2c8\ub2e4 \uadf8\ub0a0 \ud568\uaed8 \ub4e3\uace0 \ubcf4\uc558\ub358 \ud2b9\ubcc4\ud55c \uc7a5\uba74\uc744 \ub2e4\uc2dc \ud3bc\uccd0 \ubcf4\uba74\uc11c \ub5a0\uc624\ub978 \uc774\uc57c\uae30\uc640 \uac10\uc815\uc744 \ud55c \uad8c\uc758 \ucc45\uc5d0 \uc18c\uc911\ud558\uac8c \ub0a8\uae30\uace0 \uc2f6\uc5c8\ub358 \ub9c8\uc74c\uc744 \uc544\uc8fc \uae34 \uc81c\ubaa9\uc73c\ub85c \ub2f4\uc544 \ub450\uc5c8\uc2b5\ub2c8\ub2e4";
  const guestTree = { ...tree, moments: tree.moments.map(moment => moment.id === 'm2'
    ? { ...moment, title, mediaMetadata: null } : { ...moment }) };
  const fixturePath = '/guest-title-2162.html';
  EXTRA_ROUTES[fixturePath] = hostHTML('share', false, guestTree);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const label = width + ' ' + theme;
      const opened = await openBook(browser, base + fixturePath, { width, height, theme, route: r => r.abort() });
      const { context, page, frame } = opened;
      try {
        assert.equal(await frame.evaluate(() => window.LTDEMO.readOnly), true, label + ' 손님 읽기 화면');
        await frame.evaluate(() => window.__TRACK59__.jumpToMoment('m2'));
        const selector = '.moment-title-button.guest-title-button[data-title-view="m2"]:visible';
        const control = frame.locator(selector).first();
        await control.waitFor({ state: 'visible', timeout: 15000 });
        await frame.evaluate(() => document.fonts.ready);
        const before = await control.evaluate(el => {
          const style = getComputedStyle(el), box = el.getBoundingClientRect();
          return { height:el.clientHeight, whole:el.scrollHeight, line:parseFloat(style.lineHeight),
            clamp:style.webkitLineClamp, text:el.textContent, top:box.top, bottom:box.bottom };
        });
        assert.equal(before.text, title, label + ' 원본 제목 보존');
        assert.equal(before.clamp, '2', label + ' 제목 두 줄 제한');
        assert.ok(before.whole > before.height + 1, label + ' 긴 제목이 두 줄 초과');
        assert.ok(before.height >= before.line * 1.8 && before.height <= before.line * 2.2,
          label + ' 접힌 제목의 두 줄 높이');
        assert.equal(await control.getAttribute('aria-expanded'), 'false', label + ' 펼치기 상태 안내');
        assert.match(await control.getAttribute('aria-label'), /전체 제목 보기/, label);
        assert.equal(await frame.locator('.moment-edit').count(), 0, label + ' 손님 편집 기능 없음');
        if (process.env.LT_SHARE635_CAPTURE_DIR) {
          mkdirSync(CAPTURE_DIR, { recursive:true });
          await page.screenshot({ path:path.join(CAPTURE_DIR, 'book-title-2162-before-' + width + '-' + theme + '.jpg'),
            type:'jpeg', quality:70, fullPage:false });
        }
        await control.click();
        await frame.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const expandedProbe=await control.evaluate(el=>({open:el.classList.contains('title-open'),height:el.clientHeight,scroll:el.scrollHeight,clamp:getComputedStyle(el).webkitLineClamp}));
        assert.ok(expandedProbe.open && expandedProbe.clamp==='none' && expandedProbe.height > before.height, label+' 제목 펼침 상태 '+JSON.stringify(expandedProbe));
        const after = await control.evaluate(el => {
          const r=el.getBoundingClientRect(),scroller=el.closest('.page-content,.mobile-content');
          const c=scroller?.getBoundingClientRect();
          return { height:el.clientHeight, whole:el.scrollHeight, expanded:el.getAttribute('aria-expanded'),
            text:el.textContent, visibleLastLine:!c || r.bottom <= c.bottom + 2 };
        });
        assert.equal(after.expanded, 'true', label + ' 펼친 상태');
        assert.ok(after.height > before.height, label + ' 모든 제목 글자 표시');
        assert.equal(after.text, title, label + ' 제목 원문 유지');
        assert.equal(after.visibleLastLine, true, label + ' 펼친 뒤 마지막 줄 표시');
        // #2162 둘째 항목: 펼친 제목이 페이지 이동 단추·재생 단추와 겹치지 않는다.
        const gaps = await control.evaluate(el => {
          const box = el.getBoundingClientRect();
          const area = other => Math.max(0, Math.min(box.right, other.right) - Math.max(box.left, other.left))
            * Math.max(0, Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top));
          const nav = document.querySelector('.nav-pill');
          const plays = [...document.querySelectorAll('.yt-play, .recent-play')]
            .map(node => node.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
          return { nav: nav ? area(nav.getBoundingClientRect()) : 0, plays: plays.map(area) };
        });
        assert.equal(gaps.nav, 0, label + ' 페이지 이동 단추와 겹치지 않는다');
        assert.ok(gaps.plays.every(area => area === 0), label + ' 재생 단추와 겹치지 않는다');
        if (process.env.LT_SHARE635_CAPTURE_DIR) {
          await page.screenshot({ path:path.join(CAPTURE_DIR, 'book-title-2162-open-' + width + '-' + theme + '.jpg'),
            type:'jpeg', quality:70, fullPage:false });
        }
        await control.click();
        assert.equal(await control.getAttribute('aria-expanded'), 'false', label + ' 접기 상태 복귀');
        await control.press('Tab');
        await page.keyboard.press('Shift+Tab');
        const focused = await control.evaluate(el => ({ focusVisible:el.matches(':focus-visible'),
          clamp:getComputedStyle(el).webkitLineClamp, height:el.clientHeight }));
        assert.equal(focused.focusVisible, true, label + ' 키보드 초점');
        assert.equal(focused.clamp, 'none', label + ' 키보드 초점으로 전체 제목 표시');
        assert.ok(focused.height > before.height, label + ' 초점에서 모든 제목 줄 표시');
      } finally { await context.close(); }
    }
  } finally {
    delete EXTRA_ROUTES[fixturePath];
    await closeAll(() => browser?.close(), () => closeServer(server));
  }
});

// #2348: 마지막 위치에만 이야기 끝 표시가 하나 보이고, 처음으로 단추로 첫 펼침면에 간다.
test('#2348 화면: 마지막 위치에만 이야기 끝 표시가 하나 보인다', { skip: REQUIRE ? false : skip, timeout: 900000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const storyEndProbe = (frame) => frame.evaluate(() => {
    const seen = (el) => {
      if (!el || el.closest('#lens,#mobileLensStage,.flip-sheet')) return false;
      for (let node = el; node; node = node.parentElement) {
        const cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
    };
    const info = (el) => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; };
    const ends = [...document.querySelectorAll('.story-end')].filter(seen).map((el) => ({ ...info(el), text: (el.textContent || '').replace(/\s+/g, ' ').trim(), inRight: !!el.closest('#rightPage'), inMobile: !!el.closest('#mobileContent'), insideMoment: !!el.closest('[data-moment]') }));
    const firstButtons = [...document.querySelectorAll('[data-story-end-first]')].filter(seen).map((el) => ({ ...info(el), text: (el.textContent || '').trim(), aria: el.getAttribute('aria-label') || '', tabIndex: el.tabIndex }));
    const cards = [...document.querySelectorAll('[data-moment]')].filter(seen).map(info);
    let overlaps = 0;
    for (const end of ends) for (const card of cards) {
      const ox = Math.min(end.right, card.right) - Math.max(end.left, card.left);
      const oy = Math.min(end.bottom, card.bottom) - Math.max(end.top, card.top);
      if (ox > 0 && oy > 0) overlaps++;
    }
    return { ends, firstButtons, overlaps, nextPageVisible: [...document.querySelectorAll('.next-page')].filter(seen).length, nextMomentVisible: [...document.querySelectorAll('[data-next-moment]')].filter(seen).length, state: window.__TRACK59__ ? window.__TRACK59__.getState() : null };
  });
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const n of [1, 2, 3, 4, 5]) for (const [width, height, mobile] of [[390, 844, true], [1440, 900, false]]) for (const theme of ['night', 'garden']) for (const mode of ['own', 'visit']) {
      const key = `${n}개·${width}·${theme}·${mode}`;
      const { context, page, frame, problems } = await openBook(browser, `${base}/story-end-host.html?n=${n}&mode=${mode}`, { width, height, theme, mobile, route: (r) => r.abort() });
      try {
        const firstProbe = await storyEndProbe(frame);
        assert.ok(firstProbe.state, `${key}: 책 상태를 읽지 못함`);
        assert.equal(firstProbe.ends.length, firstProbe.state.total === 1 ? 1 : 0, `${key}: 첫 위치 이야기 끝 개수 ${JSON.stringify(firstProbe.ends)}`);
        for (let step = 0; step < 12; step++) {
          const next = frame.locator('#nextBtn');
          if (await next.isDisabled()) break;
          await next.click();
          await frame.waitForTimeout(350);
        }
        const atLast = await storyEndProbe(frame);
        // #2811 후속: 두 장 짝수 내 책은 마지막 장 뒤에 '다음 순간 추가' 입구 펼침면이 하나 붙어
        // 그 쪽이 맨 끝이다(장 수 total에는 세지 않으므로 page === total). 홀수·한 장·감상은 마지막 장이 끝이다.
        assert.ok(atLast.state.page === atLast.state.total - 1 || atLast.state.page === atLast.state.total, `${key}: 마지막 위치가 아님 ${JSON.stringify(atLast.state)}`);
        assert.equal(atLast.ends.length, 1, `${key}: 이야기 끝이 하나여야 함 ${JSON.stringify(atLast.ends)}`);
        assert.ok(atLast.ends[0].text.includes('이야기 끝'), `${key}: 이야기 끝 글자 ${atLast.ends[0].text}`);
        if (width === 1440) assert.equal(atLast.ends[0].inRight, true, `${key}: 두 장은 오른쪽 쪽에 둔다`);
        if (width === 390) assert.equal(atLast.ends[0].inMobile, true, `${key}: 한 장은 휴대폰 쪽에 둔다`);
        assert.equal(atLast.ends[0].insideMoment, false, `${key}: 순간 카드 안에 두지 않는다`);
        assert.equal(atLast.overlaps, 0, `${key}: 순간 카드와 겹침 ${atLast.overlaps}건`);
        if (mode === 'own') {
          assert.equal(atLast.nextPageVisible, 1, `${key}: 내 책의 다음 순간 추가 칸`);
          assert.equal(atLast.nextMomentVisible, 1, `${key}: 내 책의 다음 순간 추가 단추`);
        } else if (mode === 'visit') {
          assert.equal(atLast.nextPageVisible, 0, `${key}: 방문에는 다음 안내 칸이 없음`);
          assert.equal(atLast.nextMomentVisible, 0, `${key}: 방문에는 다음 순간 추가 단추가 없음`);
        }
        assert.equal(atLast.firstButtons.length, 1, `${key}: 처음으로 단추가 하나여야 함`);
        const firstButton = atLast.firstButtons[0];
        assert.equal(firstButton.text, '처음으로', `${key}: 처음으로 글자`);
        assert.equal(firstButton.aria, '처음으로', `${key}: 처음으로 낭독 이름`);
        assert.ok(firstButton.tabIndex >= 0, `${key}: 처음으로 단추에 키보드로 닿음`);
        assert.ok(firstButton.w >= 44 && firstButton.h >= 44, `${key}: 처음으로 누름 영역 ${Math.round(firstButton.w)}x${Math.round(firstButton.h)}`);
        const contrast = await measureContrast(page, frame, '.story-end-text');
        assert.ok(contrast, `${key}: 대비를 재지 못함`);
        assert.ok(contrast.ratio >= 4.5, `${key}: 대비 ${contrast.ratio}:1 (${contrast.color} on ${contrast.bg})`);
        await frame.locator('[data-story-end-first]').first().press('Enter');
        await frame.waitForFunction(() => window.__TRACK59__.getState().page === 0, null, { timeout: 5000 });
        const afterFirst = await storyEndProbe(frame);
        assert.equal(afterFirst.state.page, 0, `${key}: 처음으로를 누르면 첫 펼침면`);
        assert.equal(afterFirst.ends.length, atLast.state.total === 1 ? 1 : 0, `${key}: 첫 위치 이야기 끝 개수(누른 뒤)`);
        assert.deepEqual(problems, [], `${key}: 화면 오류 ${problems.join(' | ')}`);
      } finally { await context.close(); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});

test('#2348 화면: 마지막 넘김에서는 책장 넘기기 안내가 보이지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(`미리보기 검사에서는 화면 시험 건너뜀이 실패다 — ${skip}`);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height, mobile, n] of [[390, 844, true, 3], [1440, 900, false, 5]]) {
      const { context, frame, problems } = await openBook(browser, `${base}/story-end-host.html?n=${n}&mode=own`, { width, height, theme: 'night', mobile, motion: 'no-preference', route: (r) => r.abort() });
      try {
        for (let step = 0; step < 12; step++) {
          const st = await frame.evaluate(() => window.__TRACK59__.getState());
          if (st.page >= st.total - 1) break;
          const isFinal = st.page === st.total - 2;
          await frame.evaluate(() => {
            const el = document.querySelector('#turnWhy');
            window.__turnSeen2348 = false;
            window.__turnObs2348 = new MutationObserver(() => { if (el.classList.contains('show')) window.__turnSeen2348 = true; });
            window.__turnObs2348.observe(el, { attributes: true, attributeFilter: ['class'] });
            window.__turnTimer2348 = setInterval(() => { if (el.classList.contains('show')) window.__turnSeen2348 = true; }, 5);
          });
          await frame.locator('#nextBtn').click();
          await frame.waitForTimeout(700);
          const seen = await frame.evaluate(() => {
            const v = !!window.__turnSeen2348;
            if (window.__turnObs2348) window.__turnObs2348.disconnect();
            if (window.__turnTimer2348) clearInterval(window.__turnTimer2348);
            return v;
          });
          assert.equal(seen, !isFinal, `${width}: ${isFinal ? '마지막' : '다른'} 넘김의 책장 넘기기 안내`);
        }
        const endState = await frame.evaluate(() => window.__TRACK59__.getState());
        assert.equal(endState.page, endState.total - 1, `${width}: 마지막 위치까지 넘기지 못함`);
        assert.deepEqual(problems, [], `${width}: 화면 오류 ${problems.join(' | ')}`);
      } finally { await context.close(); }
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    server.close();
  }
});
