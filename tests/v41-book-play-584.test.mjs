import './helpers/book-hint-1605.mjs';
import { listenOnSafePort } from './helpers/safe-port.mjs';
import {clickToolbarTreeChoice,treeChoiceExpanded,treeChoiceFocused} from './helpers/tree-picker-pr3.mjs';
// 이슈 584: 책의 YouTube 재생·크게 보기·두 장 모드 손보기.
//  (1) 크게 보기 오류 153 — media-preview.js 의 두 iframe 이 referrerpolicy="no-referrer" 라
//      YouTube 가 플레이어 구성 오류(오류 153)를 냈다(2026-11-14 실측: 같은 영상을 no-referrer 로는
//      오류 153, strict-origin-when-cross-origin 으로는 재생). 두 자리를 strict-origin-when-cross-origin 으로 바꾼다.
//  (2) '여기서 재생' → '▶ 재생'(시작 시점 있으면 '▶ 재생 · 1:23'), 안내 문구도 '바로 재생할 수 없어요'로 맞춘다.
//  (3) YouTube ↗(왼쪽)·크게 보기(오른쪽)를 카드 아래 한 줄로 옮긴다(영상 위 겹침 해소).
//  (4) 넓은 화면 두 장 모드: 책을 화면 높이에 맞게 키우고, 넘치면 영상 틀을 줄인다(글자는 #548 기준선 유지).
//      세로 판정도 썸네일 실측(oardefault)으로 보강한다 — oEmbed 가로세로는 watch 주소 기준 항상 200×113이라 신호가 못 된다.
//  (5·6) 머리줄: 1장|2장 한 묶음, 돋보기 아이콘+금색, 말풍선 설명, '여기까지 온 길'→'이어진 순간'.
// 크롬이 없는 곳에서는 실행 시험을 건너뛴다 — 이유를 남긴다.
import {waitForShownScreen} from './helpers/visible-frame.mjs';
// #3044 후속: 이어 보기 재생 오류 시험용 유튜브 재생기 대역 — 공식 IFrame API 와 같은 이름만 흉내 낸다.
// window.__yt.fail = true | '*' | [영상 번호...] 이면 onError({data: window.__yt.failCode || 150}) 를 보낸다.
const FAKE_YT_PLAYER = function () {
  const reg = window.__yt = window.__yt || {};
  reg.players = reg.players || [];
  const failing = (id) => { const f = reg.fail; return f === true || f === '*' || (Array.isArray(f) && f.indexOf(id) >= 0); };
  class Player {
    constructor(el, opts) {
      this.opts = opts || {}; const pv = this.opts.playerVars || {};
      this.video = this.opts.videoId || ''; this.state = -1; this.offset = Number(pv.start) || 0; this.t0 = 0;
      const iframe = document.createElement('iframe'); iframe.src = 'about:blank';
      try { if (el && el.replaceWith) { if (el.id) iframe.id = el.id; el.replaceWith(iframe); } } catch (e) {}
      this.iframe = iframe; reg.players.push(this);
      const failNow = failing(this.video);
      setTimeout(() => {
        this.opts.events.onReady({ target: this });
        if (failNow) setTimeout(() => this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this }), 0);
      }, 0);
    }
    _set(s) { this.state = s; this.opts.events.onStateChange({ data: s, target: this }); }
    playVideo() { if (failing(this.video) || this.state === 1) return; this.t0 = Date.now(); this._set(1); }
    pauseVideo() { if (this.state === 1) { this.offset = this.getCurrentTime(); this._set(2); } }
    loadVideoById(a) {
      this.video = (a && a.videoId) || this.video; this.offset = Number(a && a.startSeconds) || 0;
      if (failing(this.video)) { this.state = -1; setTimeout(() => this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this }), 0); return; }
      this.t0 = Date.now(); this._set(1);
    }
    getIframe() { return this.iframe; }
    getPlayerState() { return this.state; }
    getCurrentTime() { return this.state === 1 ? this.offset + (Date.now() - this.t0) / 1000 : this.offset; }
    getDuration() { return 60; }
    mute() {} unMute() {} seekTo(sec) { this.offset = Number(sec) || 0; this.t0 = Date.now(); }
    destroy() { try { this.iframe.remove(); } catch (e) {} }
  }
  window.YT = { Player };
  setTimeout(() => { try { if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady(); } catch (e) {} }, 0);
};
const FAKE_YT_SOURCE = '(' + FAKE_YT_PLAYER.toString() + ')();';
const FAKE_YT_EMBED_HTML = '<!doctype html><title>YouTube</title>';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectYoutubeIframe, countYoutubeAutoplay } from './helpers/youtube-embed-audit.mjs';
import { readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FALLBACK_SECONDS, playbackItemOf, buildPlaybackQueue, stepPlayable, firstPlayable, playbackChipText, segmentReached, playbackStatusOf, STATUS_PLAYING, STATUS_PAUSED, STATUS_BUFFERING, STATUS_SKIPPED } from '../public/v41/playback-core.mjs';
import { bindTiktokFrame, createTiktokQueuePlayer, tiktokEmbedUrl, TIKTOK_ORIGIN } from '../public/v41/tiktok-player.mjs';
import { openShellState } from './helpers/shell-states.mjs';
import { serve as serveAudit } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { closeAll } from './helpers/close-all.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const MP = read('public/v41/media-preview.js');
const EXTRA = read('public/v41/views/book/book-extra.js');
const BOOK = read('public/v41/views/book/book.js');
const BOOK_CSS = read('public/v41/views/book/book.css');
const USE_CSS = read('public/v41/views/book/book-usability.css');
const IDENTITY = read('public/v41/identity.css');
const HTML = read('public/v41/views/track59-sketchbook.html');
const ORBIT = read('src/views/orbit.js');

/* ── (1) 오류 153: iframe referrerpolicy ─────────────────────────────── */
test('584-1: 그 자리 재생·크게 보기 iframe은 strict-origin-when-cross-origin을 쓴다(오류 153 수정)', () => {
  // iframe 두 자리(그 자리 재생·크게 보기)만 바꾼다. img·a의 no-referrer는 그대로 둔다(요청 헤더용).
  const iframePolicies = [...MP.matchAll(/frame\.setAttribute\('referrerpolicy','([^']+)'\)/g)].map(m => m[1]);
  assert.equal(iframePolicies.length, 4, 'iframe referrerpolicy 지정은 그 자리 재생·빛상자·틱톡 빛상자·비메오 빛상자 넷뿐이다');
  for (const policy of iframePolicies) assert.equal(policy, 'strict-origin-when-cross-origin', 'iframe은 strict-origin-when-cross-origin');
  // 안내 문구도 함께 맞춘다.
  // 첫 화면(궤도)의 재생 단추도 같은 이름.
});

/* ── (2) 단추 이름 ───────────────────────────────────────────────────── */
test('584-3: YouTube ↗와 크게 보기가 카드 아래 한 줄(.media-links)에 있다', () => {
  const row = EXTRA.match(/class="media-links"[\s\S]*?<\/div>/)?.[0] || '';
  assert.ok(row, 'media-links 한 줄을 그린다');
  const linkAt = row.indexOf('media-source-link');
  const expandAt = row.indexOf('data-yt-expand');
  assert.ok(linkAt >= 0 && expandAt >= 0 && linkAt < expandAt, '왼쪽 YouTube ↗, 오른쪽 크게 보기 순서');
});

/* ── (4) 두 장 모드: 책 높이·넘침 줄이기 ─────────────────────────────── */
/* ── (4) 세로 판정 보강 ──────────────────────────────────────────────── */
// 584-6(목차·이어진 순간의 한 줄 설명과 바뀐 이름)은 빈 시험이었다 — 아래 '584 실행: 머리줄 …이어진 순간' 시험이 실제 화면에서 본다(#1923의 25번).

/* ── 실제 화면(크롬) ─────────────────────────────────────────────────── */
const ROOT = path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
let server = null, base = '';
// 훅은 첫 시험보다 먼저 등록한다(#952). 시험 뒤에 등록하면 실행기에 따라 after가 먼저 돌아
// 서버가 닫히지 않은 채 실행이 끝나지 않는다(CI 잡이 25분 뒤 취소됨).
// 서버는 시험 필터와 무관하게 모듈을 읽는 시점에 먼저 띄운다(이름으로 골라 돌려도 주소가 비지 않게).
server = await serve(ROOT);
base = `http://127.0.0.1:${server.address().port}`;
test.after(async () => {
  if (server) await new Promise((ok) => server.close(ok));
});
const REQUIRE = process.env.LT_BOOK_584_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
function serve(root) {
  const server = createServer(async (req, res) => {
    const url = req.url || '/';
    // 시험용 어미 페이지: 셸 대신 LT41을 직접 준다(책 iframe이 읽는 계약과 같은 모양).
    // 트리 데이터는 addInitScript 로 넘긴다(주소에 실으면 차단 규칙의 'youtube.com' 문자열에 걸린다).
    if (url.startsWith('/host584')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(hostHtml());
      return;
    }
    if (url.startsWith('/host-media')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><html><body data-record-source="server" data-member="in"><script src="/v41/html-escape.js"></script><script type="module" src="/v41/youtube-id.mjs"></script><script src="/v41/media-rules.js"></script><script src="/v41/media-preview.js"></script><div id="host"></div></body></html>');
      return;
    }
    const clean = decodeURIComponent(url.split('?')[0]);
    for (const file of [path.join(root, clean), path.join(root, clean, 'index.html')]) {
      if (!file.startsWith(root)) continue;
      try { if ((await stat(file)).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); createReadStream(file).pipe(res); return; } } catch {}
    }
    res.writeHead(404); res.end('not found');
  });
  return listenOnSafePort(server, '127.0.0.1').then(() => server);
}

function hostHtml() {
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style></head>` +
    `<body data-record-source="server" data-member="in"><script>` +
    `const saved=JSON.parse(localStorage.getItem('qa-book-story')||'{}');for(const m of window.__TREE__.moments){if(saved[m.id]!==undefined)m.relation=saved[m.id]}for(const e of window.__TREE__.edges){const child=window.__TREE__.moments.find(m=>m.id===e.to);if(child)e.reason=child.relation||''}` +
    `window.LT41={tree:window.__TREE__,trees:[window.__TREE__],source:'server',momentId:'m01',prefs:{},writable:true};` +
    `addEventListener('message',event=>{const d=event.data,frame=document.querySelector('iframe');if(event.origin!==location.origin||event.source!==frame?.contentWindow||d?.type!=='lt41-story-save')return;const t=window.__TREE__,child=t.moments.find(m=>m.id===d.momentId),parent=t.moments.find(m=>m.id===d.fromMomentId);if(!child||!parent||child.parentId!==parent.id||typeof d.relation!=='string'||d.relation.length>100){event.source.postMessage({type:'lt41-story-saved',ok:false,treeId:d.treeId,fromMomentId:d.fromMomentId,momentId:d.momentId,relation:'',error:'저장하지 못했어요.'},location.origin);return}child.relation=d.relation;localStorage.setItem('qa-book-story',JSON.stringify(Object.fromEntries(t.moments.filter(m=>m.relation).map(m=>[m.id,m.relation]))));for(const e of t.edges){if(e.from===parent.id&&e.to===child.id)e.reason=child.relation}event.source.postMessage({type:'lt41-story-saved',ok:true,treeId:d.treeId,fromMomentId:d.fromMomentId,momentId:d.momentId,relation:child.relation,error:''},location.origin)});` +
    `</script><iframe src="/v41/views/track59-sketchbook.html" title="책"></iframe></body></html>`;
}

// 가로·세로 YouTube가 섞인 26순간 시험 데이터. 세로는 두 종류: /shorts/ 주소(주소 판정)와
// watch 주소(썸네일 실측 판정 — oardefault만 세로 영상에 있다).
function tree26() {
  const moments = [];
  for (let i = 1; i <= 26; i++) {
    const id = 'm' + String(i).padStart(2, '0');
    let url;
    if (i <= 14) url = `https://www.youtube.com/watch?v=h${String(i).padStart(10, '0')}`;
    else if (i <= 16) url = `https://www.youtube.com/watch?v=v${String(i - 14).padStart(10, '0')}`; // 세로(실측 판정)
    else if (i <= 25) url = `https://www.youtube.com/shorts/s${String(i - 16).padStart(10, '0')}`; // 세로(주소 판정)
    else url = 'https://www.youtube.com/watch?v=h0000000015&t=83s'; // 시작 시점 라벨 확인용
    moments.push({
      id, parentId: i === 1 ? null : 'm01', links: [], createdAt: '2026-11-01T00:00:00.000Z',
      title: `순간 ${i}`, note: `이 순간의 마음 ${i}`, emotion: '설렘', date: '2026.11.01', relation: '', url,
    });
  }
  return { id: 'tree1', subject: '시험 사용자', title: '시험 트리', coverMomentId: '', inbox: false, moments, edges: [] };
}



async function openBook(browser, width, height, extraRoutes = [], tree = tree26(), theme = null, reducedMotion = false, { hasTouch = false } = {}) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, hasTouch, reducedMotion: reducedMotion ? 'reduce' : 'no-preference' });
  if (theme) await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.pageTurn', 'paper'); } catch {} }, theme);
  await ctx.addInitScript((tree) => { window.__TREE__ = tree; }, tree);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  // 외부 요청은 모두 막되, 세로 실측 판정용 oardefault만 세로 그림(1×2)으로 답한다.
  // (Playwright는 나중에 등록한 규칙이 이긴다 — 막는 규칙을 먼저, 채우는 규칙을 나중에.
  //  판정은 호스트명만 본다 — 주소 문자열에 'youtube.com'이 들어 있는 시험 데이터를 지키려다.)
  const external = (u) => { try { return /(^|\.)?(ytimg\.com|youtube\.com|youtube-nocookie\.com|googlevideo\.com)$/.test(new URL(u).hostname); } catch { return false; } };
  await page.route(external, (route) => route.abort());
  await page.route('**/api/youtube/oembed*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: 'x', title: '영상', authorName: '채널', thumbnailUrl: '' }) }));
  // #1102: 외부 썸네일을 시험 안에서 전부 고정 응답으로 대체한다. 크기를 아는 작은 그림만 쓴다.
  // 세로 실측 대상(v0 oardefault)만 1×2, 나머지는 16:9 — 네트워크 상태에 따라 판정이 흔들리지 않는다.
  await page.route('**/i.ytimg.com/**', (route) => {
    const url = route.request().url();
    const vertical = /\/vi\/v0000000001\/oardefault\.jpg/.test(url);
    return route.fulfill({ status: 200, contentType: vertical ? 'image/png' : 'image/svg+xml', body: vertical ? VERTICAL_PNG : LANDSCAPE_SVG });
  });
  for (const [pattern, handler] of extraRoutes) await page.route(pattern, handler);
  await page.goto(`${base}/host584`, { waitUntil: 'load' });
  let frame = null;
  for (let i = 0; i < 80 && !frame; i++) {
    frame = page.frames().find((f) => /track59-sketchbook/.test(f.url()));
    if (!frame) await page.waitForTimeout(250);
  }
  assert.ok(frame, '책 프레임이 열리지 않음');
  await frame.waitForSelector('.yt-play', { timeout: 15000 });
  return { ctx, page, frame, errors };
}

const VERTICAL_PNG = readFileSync(new URL('./fixtures/vertical-1x2.png', import.meta.url));
const LANDSCAPE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#6b5a72"/></svg>';

// 페이지 넘김은 부드러운 애니메이션이라 라벨이 바뀔 때까지 기다려야 다음 자리를 잰다.
async function step(frame) {
  const label = await frame.evaluate(() => document.getElementById('pageLabel').textContent);
  await frame.evaluate(() => document.getElementById('nextBtn').click());
  await frame.waitForFunction((prev) => document.getElementById('pageLabel').textContent !== prev, label, { timeout: 5000 });
  await frame.waitForTimeout(80);
}

const median = (values) => { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)]; };

// 넘김 시간만 재도록 넘김 직전까지 준비(글꼴·그림·첫 배치의 전환)를 끝내 둔다.
// 준비가 돌고 있으면 넘김의 프레임이 밀려 400ms 기준을 넘기도 한다(#1961).
async function settleBook(frame) {
  await frame.evaluate(async () => {
    const settle = (async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('img')].map(img => img.complete ? null : new Promise(done => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); })));
      await Promise.allSettled(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished));
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    })();
    await Promise.race([settle, new Promise(done => setTimeout(done, 3000))]);
  });
}

// 단추를 한 번 눌러 라벨이 바뀌기까지를 잰다. 끝나면 다음 넘김을 받을 수 있는 대기 상태까지 기다린다.
async function flipOnce(frame) {
  const before = await frame.evaluate(() => ({ label: document.getElementById('pageLabel').textContent, folio: [...document.querySelectorAll('.folio')].map(el => el.textContent).join('|') }));
  await frame.evaluate(() => {
    const label = document.getElementById('pageLabel'), rec = window.__flip1772 = { before: label.textContent, ms: null };
    const obs = new MutationObserver(() => {
      if (rec.ms === null && label.textContent !== rec.before) { rec.ms = performance.now() - rec.t0; obs.disconnect(); }
    });
    obs.observe(label, { childList: true, characterData: true, subtree: true });
    rec.t0 = performance.now();
    document.getElementById('nextBtn').click();
  });
  await frame.waitForFunction(() => window.__flip1772.ms !== null, null, { timeout: 2000 });
  const after = await frame.evaluate(() => ({ ms: window.__flip1772.ms, folio: [...document.querySelectorAll('.folio')].map(el => el.textContent).join('|'), renderMs: window.__TRACK59__.getState().finalizeRenderMs }));
  await frame.waitForFunction(() => window.__TRACK59__.getState().machineState === 'IDLE', null, { timeout: 2000 });
  await frame.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  return { before, after };
}

test('1772 실행: 단추로 넘기면 400ms 안에 새 장 번호(folio)가 바뀐다(1440·390)', { skip }, async (t) => {
  const browser = await chromium.launch();
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const { ctx, frame } = await openBook(browser, width, height);
      try {
        await settleBook(frame);
        // 몸풀기: 첫 넘김은 모듈 적재·첫 그리기 비용을 함께 내므로 한 번 넘겨 버린다.
        //  한 번의 늦은 표본이 기준을 뒤집지 않도록 세 번 재서 중앙값으로 판정한다(#1772 실행기 편차).
        const warm = await flipOnce(frame);
        assert.notEqual(warm.after.folio, warm.before.folio, `${width}px: 몸풀기 넘김에도 새 장의 folio가 보인다`);
        const samples = [];
        for (let i = 0; i < 3; i++) samples.push(await flipOnce(frame));
        const times = samples.map(s => s.after.ms);
        const renders = samples.map(s => s.after.renderMs);
        t.diagnostic(`${width}px 라벨 변경 ${times.map(v => Math.round(v)).join('·')}ms, 중앙값 ${Math.round(median(times))}ms, finalize 그리기 ${renders.join('·')}ms`);
        assert.ok(samples.every(s => s.after.folio !== s.before.folio), `${width}px: 넘길 때마다 새 장의 folio가 보인다`);
        assert.ok(median(times) < 400, `${width}px: 단추 넘김 중앙값 ${Math.round(median(times))}ms는 400ms 미만이다(표본 ${times.map(v => Math.round(v)).join('·')}ms)`);
        assert.ok(median(renders) >= 0 && median(renders) < 400, `${width}px: finalize 그리기 중앙값 ${median(renders)}ms`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
});

test('1772 실행: 넘기는 중 단추를 한 번 더 누르면 다음 넘김이 줄을 서서 이어진다', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame } = await openBook(browser, 1440, 900);
    try {
      const start = await frame.evaluate(() => window.__TRACK59__.getState().current);
      const seen = await frame.evaluate(async (from) => {
        const btn = document.getElementById('nextBtn'), api = window.__TRACK59__;
        btn.click();
        const queued = (btn.click(), api.getState().queued);
        const t0 = performance.now();
        while (api.getState().current < from + 2 && performance.now() - t0 < 1200) await new Promise(ok => setTimeout(ok, 25));
        return { queued, current: api.getState().current, ms: performance.now() - t0 };
      }, start);
      assert.equal(seen.queued, true, '넘김 중 두 번째 누름은 한 자리에 줄을 선다');
      assert.equal(seen.current, start + 2, '줄 선 넘김까지 두 장이 이어진다');
      assert.ok(seen.ms < 900, `두 넘김 ${Math.round(seen.ms)}ms — 첫 넘김 뒤 바로 이어진다`);
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

// #1059 표 시험: 유튜브 주소 한 벌을 모든 진입 함수(정본·책 화면)가 같은 id로 판정한다.
const YT_CORPUS = [
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://youtu.be/dQw4w9WgXcQ?t=42',
  'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  'https://www.youtube.com/live/dQw4w9WgXcQ',
  'https://www.youtube.com/embed/dQw4w9WgXcQ',
  'http://m.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
  'https://www.youtube.com/playlist?list=PL123',
  'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
  'https://user:kate@example.test/watch?v=dQw4w9WgXcQ',
  'ftp://youtu.be/dQw4w9WgXcQ',
  'https://www.youtube.com/shorts/abcdefghijkEXTRA',
  'https://youtu.be/short',
  'https://www.youtube.com/watch?v=toolongid123456',
  'javascript:alert(1)'
];

test('#1059 화면: 책 youtubeId 가 정본과 같은 판정이다(주소 표)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame } = await openBook(browser, 1440, 900);
    try {
      const diffs = await frame.evaluate(async (corpus) => {
        const { youtubeIdFrom } = await import('/v41/youtube-id.mjs');
        const out = [];
        for (const url of corpus) {
          const a = youtubeId(url);
          const b = youtubeIdFrom(url, { allowThumbnail: false });
          if ((a || null) !== (b || null)) out.push(`${url} :: book=${a} canon=${b}`);
        }
        return out;
      }, YT_CORPUS);
      assert.deepEqual(diffs, [], `책 youtubeId 와 정본이 같다 (${diffs.join(' | ')})`);
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('584 실행: 두 장 모드에서 두 쪽 모두 스크롤 없이 한 순간이 온전히 보인다(1440·1920)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    for (const [width, height] of [[1440, 900], [1920, 1080]]) {
      const { ctx, frame, errors } = await openBook(browser, width, height);
      try {
        assert.equal(await frame.evaluate(() => document.documentElement.dataset.bookView), 'double', `${width}px에서 두 장 모드`);
        for (let guard = 0; guard < 13; guard++) {
          const overflows = await frame.evaluate(() => [...document.querySelectorAll('.page-content')].map(el => el.scrollHeight - el.clientHeight));
          assert.ok(overflows.every(v => v <= 4), `${width}px ${guard + 1}펼침면: 넘침 없음(${overflows.join(',')})`);
          const done = await frame.evaluate(() => document.getElementById('nextBtn').disabled);
          if (done) break;
          await step(frame);
        }
        assert.deepEqual(errors, [], `${width}px에서 페이지 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
});

test('#800 실행: 빈 카드 탭은 창을 열지 않고, 한마디 저장·다시 열기와 모바일 한 줄 정보를 확인한다', { skip, timeout: 60000 }, async () => {
  const browser = await chromium.launch();
  const tree = tree26();
  tree.moments = tree.moments.slice(0, 3);
  tree.moments[0].url = 'https://www.youtube.com/shorts/s0000000001';
  tree.moments[0].mediaMetadata = {title: '세로 쇼츠', channel: '가짜 채널'};
  tree.moments[0].note = '가짜 기록의 긴 메모입니다. 두 순간 사이의 맥락을 충분히 적으면 처음에는 접어서 보여 주고, 더 보기를 눌러 끝까지 읽을 수 있어야 합니다. '.repeat(2);
  tree.moments[0].startSeconds = 42;
  tree.moments[0].endSeconds = 68;
  tree.moments[1].parentId = 'm01';
  tree.moments[1].relation = '';
  tree.moments[2].parentId = 'm02';
  tree.edges = [
    {id: 'e1', kind: 'parent', from: 'm01', to: 'm02', reason: ''},
    {id: 'e2', kind: 'parent', from: 'm02', to: 'm03', reason: ''}
  ];
  try {
    const {ctx, page, frame, errors} = await openBook(browser, 390, 844, [], tree);
    try {
      const tipText = '두 순간 사이에 한마디를 남기면, 책이 이야기처럼 이어져요. 안 적어도 괜찮아요.';
      await frame.waitForSelector('.story-tip');
      assert.equal((await frame.locator('.story-tip span').innerText()).trim(), tipText);
      assert.equal(await frame.locator('.story-tip').count(), 1, '첫 진입 팁은 한 번만 보인다');

      await frame.locator('#mobileContent .clipping[data-moment="m01"]').click({position: {x: 3, y: 3}});
      assert.equal(await frame.locator('#detailSide').evaluate(el => el.hidden), true, '빈 카드 영역을 눌러도 옆 상세 창이 없다');
      assert.equal(await frame.locator('#detail').evaluate(el => el.classList.contains('open')), false, '빈 카드 영역을 눌러도 아래 상세 창이 없다');

      const meta = frame.locator('.moment-title .moment-meta').first();
      const metaState = await meta.evaluate(el => {
        const copy = el.querySelector('.moment-meta-copy'), edit = el.querySelector('.moment-edit');
        const a = copy.getBoundingClientRect(), b = edit.getBoundingClientRect();
        return {text: copy.innerText, copyHeight: copy.clientHeight, copyScroll: copy.scrollHeight, editWidth: b.width, editHeight: b.height, centerDelta: Math.abs((a.top + a.height / 2) - (b.top + b.height / 2))};
      });
      assert.match(metaState.text, /0:42–1:08/, '구간은 정보 줄에 보인다');
      assert.ok(metaState.copyHeight > 0 && metaState.copyScroll <= metaState.copyHeight + 1, '날짜·구간·감정은 한 줄');
      assert.ok(metaState.editWidth > 0 && metaState.editHeight >= 44, '고치기 손잡이는 보이고 44px 이상');
      assert.ok(metaState.centerDelta <= 2, '정보와 고치기 중심선이 맞는다');
      assert.deepEqual(await frame.locator('#mobileContent .moment-title').evaluate(el => [...el.children].map(child => child.className)), ['moment-meta', 'moment-heading', 'video-title', 'moment-story'], '정보 줄·제목·메모 순서(#2227: 메모·태그는 이야기 칸 안에 있다)');
      const more = frame.locator('#mobileContent [data-note-more]');
      assert.equal(await more.count(), 1, '긴 메모에 더 보기가 있다');
      await more.click();
      assert.equal(await frame.locator('#mobileContent .moment-story .moment-note-wrap').evaluate(el => el.classList.contains('is-open')), true, '더 보기로 메모가 펼쳐진다');

      await frame.locator('[data-story-tip-dismiss]').click();
      await frame.locator('[data-story-open]').click();
      const input = frame.locator('[data-story-form] input[name="relation"]');
      await input.fill('밤 무대가 다시 떠올랐어요.');
      await frame.locator('[data-story-form] button[type="submit"]').click();
      await frame.waitForFunction(() => document.querySelector('[data-story-open]')?.textContent.includes('밤 무대가 다시 떠올랐어요.'));
      await frame.locator('[data-story-open]').click();
      assert.equal(await frame.locator('[data-story-form] input[name="relation"]').inputValue(), '밤 무대가 다시 떠올랐어요.', '저장한 문장을 다시 편집할 때 복원한다');
      await frame.locator('[data-story-cancel]').click();

      const storyBox = await frame.locator('[data-story-open]').evaluate(el => {
        const r = el.getBoundingClientRect(), nav = document.querySelector('.nav-pill').getBoundingClientRect();
        const range = document.createRange(); range.selectNodeContents(el);
        const intersections = range.getClientRects().length;
        const overlap = Math.max(0, Math.min(r.right, nav.right) - Math.max(r.left, nav.left)) * Math.max(0, Math.min(r.bottom, nav.bottom) - Math.max(r.top, nav.top));
        return {width: r.width, height: r.height, lines: intersections, overlap, navBottom: nav.bottom, viewportHeight: innerHeight};
      });
      assert.ok(storyBox.width > 0 && storyBox.height > 0, '저장된 문장은 실제로 보인다');
      assert.ok(storyBox.lines <= 2, '390에서 한마디가 두 줄 이내');
      assert.equal(storyBox.overlap, 0, '한마디와 페이지 이동 줄 겹침 0');
      assert.ok(storyBox.navBottom <= storyBox.viewportHeight, '390에서 페이지 이동 단추도 화면 안에 있다');
      assert.ok(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '390 가로 넘침 0');

      await page.reload({waitUntil: 'load'});
      const reopened = page.frames().find(f => /track59-sketchbook/.test(f.url()));
      assert.ok(reopened, '책이 다시 열린다');
      await reopened.waitForSelector('[data-story-open]');
      assert.match(await reopened.locator('[data-story-open]').innerText(), /밤 무대가 다시 떠올랐어요\./, '다시 열어도 한마디가 남아 있다');
      assert.equal(await reopened.locator('.story-tip').count(), 0, '확인한 첫 진입 팁은 다시 보이지 않는다');
      assert.deepEqual(errors, [], '브라우저 오류 없음');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('584 실행: 세로 판정 보강 — watch 주소의 세로 영상도 썸네일 실측으로 9:16 틀이 된다', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame, errors } = await openBook(browser, 1440, 900);
    try {
      // 가로 영상은 가로 틀을 유지한다(실측 실패 = 가로) — 썸네일이 모두 도착한 뒤에 잰다.
      await frame.waitForFunction(() => [...document.querySelectorAll('.yt-play img')].every(img => img.complete), null, { timeout: 10000 });
      const horiz = await frame.evaluate(() => {
        const el = document.querySelector('.yt-play[data-yt-play^="h0"]');
        return { vertical: el.dataset.ytVertical === '1', cls: el.classList.contains('is-vertical') };
      });
      assert.ok(!horiz.vertical && !horiz.cls, '가로 영상은 가로 틀을 유지한다');
      // 세로 사례는 뒤쪽 펼침면에 있다(m15·m16 = 8번째 펼침면). 넘겨 가며 확인한다.
      for (let i = 0; i < 7; i++) {
        const at = await frame.evaluate(() => !!document.querySelector('.yt-play[data-yt-play^="v0"]'));
        if (at) break;
        await step(frame);
      }
      // watch 주소(정보 없음)는 썸네일 실측 뒤 세로 틀로 올려 고쳐진다.
      await frame.waitForFunction(() => {
        const el = document.querySelector('.yt-play[data-yt-play^="v0"]');
        return el && el.dataset.ytVertical === '1';
      }, null, { timeout: 15000 });
      const probed = await frame.evaluate(() => {
        const el = document.querySelector('.yt-play[data-yt-play^="v0"]');
        return { vertical: el.dataset.ytVertical === '1', cls: el.classList.contains('is-vertical'), thumb: el.querySelector('img')?.getAttribute('src') || '' };
      });
      assert.ok(probed.cls, '실측 뒤 세로 틀(is-vertical)');
      assert.match(probed.thumb, /oardefault/, '세로 썸네일로 내려간다');
      // 주소 판정(/shorts/)은 곧바로 세로 틀(m17은 다음 펼침면) — 한 번 더 넘긴 뒤 잰다.
      await step(frame);
      await frame.waitForSelector('.yt-play[data-yt-play^="s0"]', { timeout: 10000 });
      const shorts = await frame.evaluate(() => {
        const el = document.querySelector('.yt-play[data-yt-play^="s0"]');
        return el ? { vertical: el.dataset.ytVertical === '1', cls: el.classList.contains('is-vertical') } : null;
      });
      assert.ok(shorts?.vertical && shorts.cls, '/shorts/ 주소는 곧바로 세로 틀');
      assert.deepEqual(errors, [], '페이지 오류 없음');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('584 실행: 책이 화면 높이에 맞게 커지고 페이지 넘김 알약과 겹치지 않는다(1920)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame } = await openBook(browser, 1920, 1080);
    try {
      const geo = await frame.evaluate(() => {
        const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: Math.round(r.height) }; };
        return { book: box(document.getElementById('bookWrap')), pill: box(document.querySelector('.nav-pill')), stage: box(document.querySelector('.stage')) };
      });
      assert.ok(geo.book.h > 700, `책이 화면 높이를 크게 쓴다(${geo.book.h}px > 700px)`);
      assert.ok(geo.book.h <= 920, '한도 920px를 넘지 않는다');
      assert.ok(geo.pill.bottom <= geo.stage.bottom + 1, '페이지 넘김 알약이 화면 안에 있다(잘리지 않음)');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('584 실행: 크게 보기 창의 iframe은 strict-origin-when-cross-origin이다(오류 153 수정 확인)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame } = await openBook(browser, 1440, 900);
    try {
      await frame.evaluate(() => document.querySelector('.media-links [data-yt-expand]')?.click());
      await frame.waitForSelector('.lt-lightbox iframe', { timeout: 10000 });
      const policy = await frame.evaluate(() => document.querySelector('.lt-lightbox iframe')?.getAttribute('referrerpolicy'));
      assert.equal(policy, 'strict-origin-when-cross-origin', '크게 보기 iframe의 referrerpolicy');
      await frame.evaluate(() => document.querySelector('.lt-lightbox-close')?.click());
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('584 실행: 그 자리 재생 iframe도 strict-origin-when-cross-origin이다(media-preview 경로)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ locale: 'ko-KR', viewport: { width: 900, height: 700 } });
    await page.route(/ytimg\.com|youtube\.com|youtube-nocookie\.com|googlevideo\.com/, (route) => route.abort());
    // 같은 오리진의 어미 페이지에서 LTMedia.markup → 그 자리 재생까지 잰다(가져오기가 절대경로 /v41/…라 about:blank 에서는 안 된다).
    await page.goto(`${base}/host-media`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LTMedia?.markup, null, { timeout: 10000 });
    await page.evaluate(() => {
      document.getElementById('host').innerHTML = window.LTMedia.markup('https://www.youtube.com/watch?v=h0000000001', '영상', null, 'm1', { source: 'server', owned: true });
    });
    await page.click('.lt-yt-play');
    await page.waitForSelector('iframe.lt-yt-frame', { state: 'attached', timeout: 10000 });
    const policy = await page.evaluate(() => document.querySelector('iframe.lt-yt-frame')?.getAttribute('referrerpolicy'));
    assert.equal(policy, 'strict-origin-when-cross-origin', '그 자리 재생 iframe의 referrerpolicy');
    await browser.close();
  } catch (e) { await browser.close(); throw e; }
});

test('584 실행: 머리줄 — 1장|2장 한 묶음, 돋보기 아이콘, 말풍선, 이어진 순간', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, frame } = await openBook(browser, 1440, 900);
    try {
      const head = await frame.evaluate(() => {
        const toggle = document.getElementById('book-view-toggle');
        const cells = [...toggle.querySelectorAll('.ui-btn')];
        const lens = document.getElementById('lensBtn');
        const pill = (el) => { const s = getComputedStyle(el); return { border: s.borderTopWidth + '/' + s.borderRadius, bg: s.backgroundColor }; };
        return {
          cells: cells.map(b => ({ text: b.textContent, pressed: b.getAttribute('aria-pressed'), tip: b.getAttribute('data-lt-tip'), aria: b.getAttribute('aria-label') })),
          toggleStyle: pill(toggle),
          lens: { svg: !!lens.querySelector('svg.lens-icon'), text: lens.textContent.trim(), aria: lens.getAttribute('aria-label'), pressed: lens.getAttribute('aria-pressed') },
          overview: { text: document.getElementById('bookDisplayList').textContent, tip: document.getElementById('tocFlowBtn').textContent, spread: document.getElementById('tocSpreadBtn').textContent },
          archive: { removed: !document.getElementById('archiveBtn'), list: document.querySelector('[data-book-display="list"]')?.textContent.trim() },
        };
      });
      assert.equal(head.cells.length, 2, '두 칸이 한 묶음에 있다');
      assert.equal(head.cells[0].text, '1장'); assert.equal(head.cells[1].text, '2장');
      assert.equal(head.cells[0].tip, '한 쪽씩 크게 보기');
      assert.equal(head.cells[1].tip, '펼친 책처럼 두 쪽 보기');
      assert.equal(head.cells[0].aria, '1장 — 한 쪽씩 크게 보기');
      assert.equal(head.cells[1].aria, '2장 — 펼친 책처럼 두 쪽 보기');
      assert.match(head.toggleStyle.border, /^[01]px\/9999px$|^[01]px\/999px/, '묶음은 알약 테두리 한 줄');
      assert.ok(head.lens.svg, '돋보기는 SVG 아이콘');
      // #1760: 확대 기능을 검색으로 오해하지 않도록 글자와 읽기 이름을 같은 말로 맞췄다.
      assert.equal(head.lens.text, '확대', '확대 단추에 기능 글자가 있다');
      assert.equal(head.lens.aria, '확대 — 마우스 근처를 크게 보기', '확대 단추의 접근성 이름도 같은 말이다(켜짐·꺼짐은 aria-pressed)');
      assert.equal(head.overview.text, '목록');
      assert.equal(head.overview.tip, '이어진 순서');
      assert.equal(head.overview.spread, '장별 전체');
      assert.equal(head.archive.removed, true, '중복된 목차 단추는 머리줄에 없어야 한다');
      assert.equal(head.archive.list, '목록', '목록 보기 하나만 남는다');
      // 말풍선: 키보드 초점에 뜬다(브라우저 title이 아니다).
      await frame.focus('#lensBtn');
      await frame.waitForSelector('#lt-tip-bubble:not([hidden])', { timeout: 5000 });
      const tip = await frame.evaluate(() => { const bubble = document.getElementById('lt-tip-bubble'); const style = getComputedStyle(bubble); return { text: bubble.textContent, title: document.getElementById('lensBtn').getAttribute('title'), position: style.position, fontSize: style.fontSize }; });
      // #1760: 말풍선도 단추 글자·읽기 이름과 같은 '확대'로 맞췄다.
      assert.match(tip.text, /확대 — 마우스 근처를 크게 보기 · 꺼짐/, '초점에 말풍선이 뜬다');
      assert.equal(tip.title, null, '브라우저 기본 title은 쓰지 않는다');
      assert.equal(tip.position, 'fixed', '공통 말풍선은 화면 기준으로 뜬다');
      assert.equal(tip.fontSize, '13px', '말풍선 글자는 13px 이상이다');
      // #952: 보기 전환은 화면에서 — 1장을 누르면 그 자리에서 한 장으로 바뀌고, 2장을 누르면 되돌아온다.
      await frame.click('#singleViewBtn');
      await frame.waitForTimeout(200);
      const singleOn = await frame.evaluate(() => ({ attr: document.documentElement.dataset.bookView, pressed: [document.getElementById('singleViewBtn').getAttribute('aria-pressed'), document.getElementById('doubleViewBtn').getAttribute('aria-pressed')] }));
      assert.deepEqual(singleOn, { attr: 'single', pressed: ['true', 'false'] }, '1장을 누르면 data-book-view=single·눌림 표시가 옮겨 간다');
      await frame.click('#doubleViewBtn');
      await frame.waitForTimeout(200);
      const doubleOn = await frame.evaluate(() => ({ attr: document.documentElement.dataset.bookView, pressed: [document.getElementById('singleViewBtn').getAttribute('aria-pressed'), document.getElementById('doubleViewBtn').getAttribute('aria-pressed')] }));
      assert.deepEqual(doubleOn, { attr: 'double', pressed: ['false', 'true'] }, '2장을 누르면 두 장으로 돌아온다');
      // 돋보기를 켜면 금색 + 말풍선 상태가 바뀐다.
      await frame.click('#lensBtn');
      await frame.waitForTimeout(100);
      const on = await frame.evaluate(() => ({
        cls: document.getElementById('lensBtn').classList.contains('active'),
        color: getComputedStyle(document.getElementById('lensBtn')).color,
        tip: document.getElementById('lensBtn').getAttribute('data-lt-tip'),
      }));
      assert.ok(on.cls, '켜짐 상태');
      assert.match(on.tip, /· 켜짐$/, '말풍선에 상태가 들어간다');
      // 합친 목차 창.
      await frame.click('#bookDisplayList');
      await frame.waitForSelector('#archivePanel.open', { timeout: 5000 });
      const title = await frame.evaluate(() => ({
        title: document.getElementById('archiveTitle').textContent,
        flow: document.getElementById('tocFlowBtn').textContent,
        spread: document.getElementById('tocSpreadBtn').textContent,
        flowCards: document.querySelectorAll('#overviewFlow .journey-item').length,
        pressed: [document.getElementById('tocFlowBtn').getAttribute('aria-pressed'), document.getElementById('tocSpreadBtn').getAttribute('aria-pressed')],
      }));
      assert.equal(title.title, '순간 목차', '창 제목');
      assert.equal(title.flow, '이어진 순서', '첫 보기 단추');
      assert.equal(title.spread, '장별 전체', '둘째 보기 단추');
      assert.deepEqual(title.pressed, ['true', 'false'], '이어진 순서가 먼저 선택돼 있다');
      assert.ok(title.flowCards > 0, '이어진 순서 카드가 한 장씩 나온다');
      await frame.click('#tocSpreadBtn');
      const spreadCards = await frame.evaluate(() => ({
        shown: document.querySelectorAll('#tocSpreads .journey-item').length,
        sample: document.querySelector('#tocSpreads .journey-date')?.textContent || '',
      }));
      assert.ok(spreadCards.shown > 0, '장별 전체 카드가 나온다');
      assert.match(spreadCards.sample, /장 \d+ · 순간 \d+ ·/, '장 번호와 순간 번호가 분리돼 보이는 카드');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

/* ── #642: 재생 중 창 크기 바꾸기 — 전체 화면·resize 가 재생을 끊지 않는다 ── */
// 썸네일이 살아 있는 영상(내 기록과 같은 상태)은 사라진 영상 판정 없이 ▶ 재생이 눌린다.
const H_THUMB_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

test('642 실행: 재생 중에 창 크기를 바꿔도 그 자리 iframe이 같은 요소로 살아 있다', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, page, frame, errors } = await openBook(browser, 1440, 900, [
      ['**/i.ytimg.com/vi/h0000000001/*.jpg*', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: H_THUMB_PNG })],
    ]);
    try {
      // 책 안에서 재생: 첫 펼침면의 ▶ 재생을 누른다. 외부 요청은 막혀도 iframe 요소는 그 자리에 만들어진다.
      await frame.waitForFunction(() => { const b = document.querySelector('.yt-play'); return b && !b.querySelector('.lt-fallback-card'); }, null, { timeout: 10000 });
      await frame.click('.media-links .media-play-btn');
      await frame.waitForSelector('iframe.yt-frame', { state: 'attached', timeout: 10000 });
      // iframe 요소에 표식을 남겨 '다시 만들어진 것'과 구별한다.
      await frame.evaluate(() => { document.querySelector('iframe.yt-frame').__lt642 = 'same'; });
      // 창 크기 1440 → 1000 → 1440 → 500(휴대폰 폭 — 세로↔가로 돌리기와 같은 resize 경로).
      for (const size of [{ width: 1000, height: 800 }, { width: 1440, height: 900 }, { width: 500, height: 850 }]) {
        await page.setViewportSize(size);
        await frame.waitForTimeout(200);
      }
      const alive = await frame.evaluate(() => { const f = document.querySelector('iframe.yt-frame'); return f ? { same: f.__lt642 === 'same', attached: f.isConnected } : null; });
      assert.ok(alive?.attached, '재생 중에는 창 크기를 바꿔도 iframe이 붙어 있다');
      assert.ok(alive?.same, '같은 iframe 요소다(다시 만들지 않았다)');
      // 전체 화면을 흉내 낸다(헤드리스에서 진짜 전체 화면이 안 되므로 fullscreenchange 이벤트로 같은 경로를 건드린다).
      await frame.evaluate(() => document.dispatchEvent(new Event('fullscreenchange')));
      await page.setViewportSize({ width: 1440, height: 900 });
      await frame.waitForTimeout(1000); // 전체 화면 직후 보호(800ms)와 다시 확인 타이머(850ms)가 모두 지나도록.
      const afterFs = await frame.evaluate(() => { const f = document.querySelector('iframe.yt-frame'); return f ? { same: f.__lt642 === 'same', attached: f.isConnected } : null; });
      assert.ok(afterFs?.attached && afterFs?.same, '전체 화면 흉내 뒤에도 같은 iframe으로 재생이 이어진다');
      assert.deepEqual(errors, [], '페이지 오류 없음');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('642 실행: 재생하지 않은 상태 — 전체 화면 직후는 다시 그리지 않고, 나온 뒤에는 다시 배치한다', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, page, frame } = await openBook(browser, 1440, 900);
    try {
      await frame.evaluate(() => { const el = document.querySelector('#leftPage .moment'); el.__lt642 = 'old'; });
      // 전체 화면을 흉내 내고 바로 창 크기를 바꾼다 — 직후에는 다시 그리지 않는다.
      await frame.evaluate(() => document.dispatchEvent(new Event('fullscreenchange')));
      await page.setViewportSize({ width: 1000, height: 800 });
      await frame.waitForTimeout(300);
      const kept = await frame.evaluate(() => { const el = document.querySelector('#leftPage .moment'); return !!el && el.__lt642 === 'old'; });
      assert.ok(kept, '전체 화면 직후의 resize 로는 장을 다시 그리지 않는다');
      // 보호 시간이 지나면(전체 화면에서 나온 뒤) 다시 배치된다(기존 동작 회복).
      await frame.waitForFunction(() => { const el = document.querySelector('#leftPage .moment'); return !el || el.__lt642 !== 'old'; }, null, { timeout: 5000 });
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('642 실행: 재생하지 않은 상태에서 창 크기를 바꾸면 장을 다시 배치한다(기존 동작 유지)', { skip }, async () => {
  const browser = await chromium.launch();
  try {
    const { ctx, page, frame } = await openBook(browser, 1440, 900);
    try {
      await frame.evaluate(() => { const el = document.querySelector('#leftPage .moment'); el.__lt642 = 'old'; });
      await page.setViewportSize({ width: 1000, height: 800 });
      await frame.waitForTimeout(250);
      const kept = await frame.evaluate(() => { const el = document.querySelector('#leftPage .moment'); return !!el && el.__lt642 === 'old'; });
      assert.ok(!kept, '재생하지 않으면 창 크기에 맞춰 다시 배치된다(낡은 요소가 남지 않음)');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

// 의견 #26: 트리를 바꾸면 열려 있던 책이 새 트리 내용으로 다시 그려진다(정원·밤 × 1440·390).
test('26: 책을 열어 둔 채 트리를 바꾸면 책 제목·첫 카드·카드 수가 새 트리 것으로 바뀐다', { skip: skip || false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`건너뜀=실패 — ${skip}`);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { mkdirSync } = await import('node:fs');
  const shotDir = process.env.LT_BOOK_SWITCH_SHOT_DIR || path.join(tmpdir(), 'lt-book-switch-shots');
  mkdirSync(shotDir, { recursive: true });
  let a = makeTree({subject:'A',title:'A',note:'',emotion:'설렘',date:'2026-11-01',url:''},'2026-11-01T00:00:00Z');
  a = growTree(a,{title:'A 첫 순간',note:'',emotion:'설렘',date:'2026-11-01',url:''},a.moments[0].id,'2026-11-01T00:00:00Z');
  let b = makeTree({subject:'B',title:'B',note:'',emotion:'설렘',date:'2026-11-03',url:''},'2026-11-03T00:00:00Z');
  b = growTree(b,{title:'B 첫 순간',note:'',emotion:'설렘',date:'2026-11-03',url:''},b.moments[0].id,'2026-11-03T00:00:00Z');
  b = growTree(b,{title:'B 둘 순간',note:'',emotion:'설렘',date:'2026-11-04',url:''},b.moments[0].id,'2026-11-04T00:00:00Z');
  b.openView='book';
  const server = await serveApp();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless:true, ...(process.env.LT_BOOK_BROWSER_EXE ? { executablePath: process.env.LT_BOOK_BROWSER_EXE } : {}) });
  try {
    for (const [width,height] of [[1440,900],[390,844]]) {
      for (const theme of ['night','garden']) {
        const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
        await ctx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t)}catch{}},theme);
        await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
        await ctx.route('**/api/workspace**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({revision:1,state:{version:1,trees:[a,b],prefs:{}},subject:'시험계정',writeSubjectBound:true,savedAt:'2026-11-15T09:00:00.000Z'})}));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/?account=1`,{waitUntil:'load'});
        await page.waitForFunction(()=>!!window.LT41?.trees?.length,null,{timeout:20000});
        if (width === 390) {
          await page.locator('#mobile-more').click();
          await page.waitForTimeout(150);
          await page.locator('#header-overflow button',{hasText:'책'}).first().click();
        } else {
          await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
        }
        await waitForShownScreen(page, {path: 'track59-sketchbook'}, 8000);
        await page.waitForTimeout(900);
        // 셸이 두 장을 갈아끼우므로 '지금 보이는 쪽'의 문서·주소를 읽는다(#982).
        const read = () => page.evaluate(() => {
          const f = [...document.querySelectorAll('#view, #view-next')].find(x => !x.hidden && x.getClientRects().length > 0);
          let d = null; try { d = f?.contentDocument; } catch {}
          return {
            src: f?.contentWindow?.location?.href || '',
            title: d?.getElementById('bookTitleText')?.textContent?.trim() || '',
            cards: (() => { try { return d?.defaultView?.__TRACK59__?.getState?.().total || 0; } catch { return 0; } })(),
            first: (d?.querySelector('.page-content,.mobile-content')?.textContent || '').slice(0, 40),
            body: (d?.body?.innerText || '')
          };
        });
        const before = await read();
        assert.match(before.src,/track59-sketchbook/, '책 화면');
        assert.ok(before.title==='A', '전환 전 책 제목 A');

        // 공통 줄로 옮긴 뒤에는 머리줄 트리 선택(기록 메뉴)에서 바꾼다.
        await clickToolbarTreeChoice(page);
        await page.waitForTimeout(150);
        await page.locator(`#tree-popover [data-tree-id="${b.id}"]`).click();
        await page.waitForFunction((id) => {
          const f = [...document.querySelectorAll('#view, #view-next')].find(x => !x.hidden && x.getClientRects().length > 0);
          try { return (f?.contentWindow?.location?.search || '').includes(id); } catch { return false; }
        }, b.id, {timeout: 10000});
        await page.waitForTimeout(900);
        const after = await read();
        console.log(`책전환 ${width}·${theme}: 제목 ${before.title}→${after.title}, 카드 ${before.cards}→${after.cards}`);
        assert.match(after.src,/[?&]tree=/, '트리 값이 책 프레임 주소에 남는다');
        assert.ok(after.title==='B', `${width}·${theme} 전환 뒤 책 제목 B (실제 ${after.title})`);
        assert.ok(after.body.includes('2026. 11. 03') && !after.body.includes('2026. 11. 01'), `${width}·${theme} 책 본문이 B 것`);
        assert.ok(after.cards > before.cards, `${width}·${theme} 카드 수가 B 것으로 늘어난다(전 ${before.cards} → 후 ${after.cards})`);
        await page.screenshot({path:`${shotDir}/book-${width}-${theme}.png`});
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

/* ── 792 3단계: 책의 순간 이어 보기 ───────────────────────────────── */
const pbDescribe = (url) => /youtu/.test(url) ? { kind: 'youtube', videoId: 'M7lc1UVf-VE' } : /tiktok/.test(url) ? { kind: 'link' } : { kind: 'none' };
const pbTitle = (m) => m.title || '순간';
const pbDate = (m) => m.date || '';
const pbMoment = (id, extra = {}) => ({ id, title: id, date: '2026-11-17', url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', ...extra });

test('792-3: 재생할 수 있는 영상 순간만 책 순서대로 담고, 구간이 없으면 시작+30초', () => {
  assert.equal(FALLBACK_SECONDS, 30);
  const items = buildPlaybackQueue([
    pbMoment('입덕', { startSeconds: 90, endSeconds: 100 }),
    pbMoment('틱톡', { url: 'https://www.tiktok.com/@a/video/1' }),
    pbMoment('끝 없이', { startSeconds: 42 }),
    { id: '사진', title: '사진', url: '', kind: 'photo' }
  ], pbDescribe, pbTitle, pbDate);
  assert.deepEqual(items.map((i) => i.title), ['입덕', '끝 없이']);
  // #791: 항목에 재생기 이름(platform)이 붙는다 — 유튜브 항목의 나머지 칸은 그대로다.
  assert.deepEqual(items[0], { id: '입덕', videoId: 'M7lc1UVf-VE', platform: 'youtube', title: '입덕', date: '2026-11-17', start: 90, end: 100, duration: 10, fallback: false, unavailable: false });
  assert.equal(items[1].start, 42);
  assert.equal(items[1].end, 72, '끝이 없으면 시작+30초');
  assert.equal(items[1].fallback, true);
  // 영상 번호가 19자리가 아닌 틱톡 주소는 틱톡 영상으로 보지 않는다(일반 링크).
  assert.equal(playbackItemOf({ id: 'x', url: 'https://www.tiktok.com/@a/video/1' }, pbDescribe), null);
});

test('792-3: 볼 수 없는 항목을 건너뛰고 처음·다음 자리를 찾는다', () => {
  const items = [{ unavailable: false }, { unavailable: true }, { unavailable: false }, { unavailable: true }];
  assert.equal(stepPlayable(items, 0, 1), 2);
  assert.equal(stepPlayable(items, 2, -1), 0);
  assert.equal(stepPlayable(items, 2, 1), -1);
  assert.equal(stepPlayable([{ unavailable: true }], 0, 1), -1);
  assert.equal(firstPlayable(items), 0);
  assert.equal(firstPlayable([{ unavailable: true }, { unavailable: false }]), 1);
  assert.equal(playbackChipText({ title: '입덕', duration: 10, unavailable: false }), '입덕 10초');
  assert.equal(playbackChipText({ title: '입덕', duration: 10, unavailable: true }), '입덕 10초 · 볼 수 없음');
});

test('792-3: 구간 끝 판정은 끝 0.35초 전부터 참', () => {
  assert.equal(segmentReached(9.7, 10), true);
  assert.equal(segmentReached(9.6, 10), false);
  assert.equal(segmentReached(10, 10), true);
  assert.equal(segmentReached('x', 10), false);
});

test('792-3: 상태 문구 — 재생 중엔 지금 구간 재생 중, 건너뛸 땐 건너뛰었어요', () => {
  assert.equal(playbackStatusOf(1), STATUS_PLAYING);
  assert.equal(playbackStatusOf(2), STATUS_PAUSED);
  assert.equal(playbackStatusOf(3), STATUS_BUFFERING);
  assert.equal(playbackStatusOf(0), null, '끝남(0)은 문구 대신 다음 순간으로 넘어간다');
  assert.equal(playbackStatusOf(undefined), null);
  assert.notEqual(STATUS_BUFFERING, STATUS_PLAYING, '불러오는 중 문구가 재생 중에 남지 않게 다른 글자');
  assert.match(STATUS_SKIPPED, /볼 수 없는 순간을 건너뛰었어요/);
});

/* ── #791 틱톡: 대기열 항목 + 가짜 재생기로 끝·다음·오류 ──────────── */
const TT791_ID = '7300000000000000001';
const ttDescribe = (url) => {
  if (/tiktok\.com\/@[^/]+\/video\/(\d{19})/.test(url)) return { kind: 'tiktok', videoId: TT791_ID, vertical: true, openUrl: url };
  if (/^(https:\/\/)?(vm|vt)\.tiktok\.com\//.test(url)) return { kind: 'tiktok', videoId: '', vertical: true, openUrl: url };
  if (/youtu/.test(url)) return { kind: 'youtube', videoId: 'M7lc1UVf-VE', vertical: false, openUrl: url };
  return { kind: 'link', openUrl: url };
};
const fakeTiktokWin = () => {
  const listeners = new Set();
  return {
    listeners,
    addEventListener: (type, fn) => { if (type === 'message') listeners.add(fn); },
    removeEventListener: (type, fn) => { if (type === 'message') listeners.delete(fn); },
    emit: (event) => { for (const fn of [...listeners]) fn(event); }
  };
};
const fakeTiktokFrame = () => ({
  contentWindow: { posted: [], postMessage(message, origin) { this.posted.push([message, origin]); } }
});
const ttSend = (win, frame, type, value, extra = {}) => win.emit({
  source: frame.contentWindow, origin: TIKTOK_ORIGIN,
  data: { 'x-tiktok-player': true, type, value }, ...extra
});

test('#791 대기열: 틱톡 긴 주소·저장 칸은 바로 재생 항목이 되고 짧은 주소는 조회가 필요로 남는다', () => {
  const items = buildPlaybackQueue([
    { id: '긴주소', title: '긴주소', date: '2026-12-11', url: 'https://www.tiktok.com/@artist/video/' + TT791_ID, startSeconds: 3, endSeconds: 9 },
    { id: '짧은주소', title: '짧은주소', date: '2026-12-11', url: 'https://vm.tiktok.com/ZM8abc/' },
    { id: '저장칸', title: '저장칸', date: '2026-12-11', url: 'https://vm.tiktok.com/ZM8abc/', platform: 'tiktok', videoId: TT791_ID }
  ], ttDescribe, pbTitle, pbDate);
  assert.deepEqual(items.map((i) => [i.id, i.platform, i.videoId, i.needsResolve === true]), [
    ['긴주소', 'tiktok', TT791_ID, false],
    ['짧은주소', 'tiktok', '', true],
    ['저장칸', 'tiktok', TT791_ID, false]
  ]);
  assert.equal(items[1].url, 'https://vm.tiktok.com/ZM8abc/', '조회가 필요한 항목은 원래 주소를 들고 간다');
  assert.deepEqual([items[0].start, items[0].end], [3, 9]);
});

test('#791 가짜 재생기 끝: 준비하면 시작 위치로 옮기고 끝 시각에서 멈추며 끝남은 한 번만 알린다', () => {
  const win = fakeTiktokWin();
  const frame = fakeTiktokFrame();
  let ended = 0; const times = [];
  bindTiktokFrame(frame, { start: 5, end: 10, win, onTime: (now, total) => times.push([now, total]), onEnded: () => { ended += 1; } });
  ttSend(win, frame, 'onPlayerReady', undefined);
  assert.deepEqual(frame.contentWindow.posted.map(([m]) => [m.type, m.value]), [['seekTo', 5]], '준비 신호에 시작 위치로 옮긴다');
  ttSend(win, frame, 'onCurrentTime', { currentTime: 9, duration: 12 });
  assert.deepEqual(times, [[9, 12]]);
  assert.equal(ended, 0, '끝 전에는 끝나지 않는다');
  ttSend(win, frame, 'onCurrentTime', { currentTime: 10, duration: 12 });
  assert.equal(ended, 1, '끝 시각에 닿으면 끝난다');
  assert.deepEqual(frame.contentWindow.posted.at(-1)[0], { 'x-tiktok-player': true, type: 'pause', value: undefined });
  ttSend(win, frame, 'onCurrentTime', { currentTime: 11, duration: 12 });
  ttSend(win, frame, 'onStateChange', { state: 0 });
  assert.equal(ended, 1, '끝남 신호가 겹쳐도 한 번만 알린다');
});

test('#791 가짜 재생기 끝: 상태 0도 끝이며 상태·시각은 그대로 전달된다', () => {
  const win = fakeTiktokWin();
  const frame = fakeTiktokFrame();
  let ended = 0; const states = [];
  const session = bindTiktokFrame(frame, { win, onState: (s) => states.push(s), onEnded: () => { ended += 1; } });
  ttSend(win, frame, 'onPlayerReady', undefined);
  assert.equal(frame.contentWindow.posted.length, 0, 'start·autoplay가 없으면 보내는 것이 없다');
  ttSend(win, frame, 'onStateChange', { state: 1 });
  ttSend(win, frame, 'onStateChange', { state: 2 });
  assert.deepEqual(states, [1, 2]);
  assert.equal(session.state(), 2);
  ttSend(win, frame, 'onStateChange', { state: 0 });
  assert.equal(ended, 1);
  session.destroy();
  ttSend(win, frame, 'onStateChange', { state: 1 });
  assert.deepEqual(states, [1, 2, 0], '끊으면 뒤 신호는 오지 않는다');
  assert.equal(win.listeners.size, 0);
});

test('#791 가짜 재생기 오류: 막지 않는 오류는 건너뛰고 진짜 오류만 알리며 남의 신호는 받지 않는다', () => {
  const win = fakeTiktokWin();
  const frame = fakeTiktokFrame();
  const errors = [];
  bindTiktokFrame(frame, { win, onError: (code) => errors.push(code) });
  for (const code of [1, 2005, 3002]) ttSend(win, frame, 'onPlayerError', { errorCode: code });
  assert.deepEqual(errors, [], '막지 않는 오류는 재생을 막지 않는다');
  ttSend(win, frame, 'onPlayerError', { errorCode: 999 });
  assert.deepEqual(errors, [999]);
  ttSend(win, frame, 'onPlayerError', { errorCode: 1000 }, { origin: 'https://evil.example' });
  ttSend(win, frame, 'onPlayerError', { errorCode: 1001 }, { source: {} });
  win.emit({ source: frame.contentWindow, origin: TIKTOK_ORIGIN, data: { type: 'onPlayerError', value: { errorCode: 1002 } } });
  assert.deepEqual(errors, [999], '출처·틀·표식이 틀린 신호는 받지 않는다');
});

test('#791 이어 보기 재생기 다음: 새 영상을 부르면 이전 틀을 걷고 시작·끝을 지키며 끝·오류를 알린다', () => {
  const win = fakeTiktokWin();
  const made = [];
  const doc = {
    createElement: () => {
      const el = {
        className: '', id: '', src: '', title: '', allow: '', removed: false, attrs: {},
        contentWindow: { posted: [], postMessage(message, origin) { this.posted.push([message, origin]); } },
        setAttribute(k, v) { this.attrs[k] = v; },
        remove() { this.removed = true; }
      };
      made.push(el);
      return el;
    }
  };
  const host = { children: [], replaceChildren(...nodes) { this.children = nodes; } };
  const states = []; const errors = [];
  const player = createTiktokQueuePlayer(host, { win, doc, onStateChange: (e) => states.push(e.data), onError: (e) => errors.push(e.data) });
  assert.equal(player.platform, 'tiktok');
  assert.equal(tiktokEmbedUrl(TT791_ID), 'https://www.tiktok.com/player/v1/' + TT791_ID);
  assert.equal(tiktokEmbedUrl('123'), '');
  player.loadVideoById({ videoId: TT791_ID, startSeconds: 3, endSeconds: 9 });
  const first = made[0];
  assert.equal(first.src, 'https://www.tiktok.com/player/v1/' + TT791_ID + '?autoplay=1');
  assert.deepEqual(host.children, [first]);
  ttSend(win, first, 'onPlayerReady', undefined);
  assert.deepEqual(first.contentWindow.posted.map(([m]) => m.type), ['seekTo', 'play'], '준비하면 시작 위치로 옮기고 자동 재생한다');
  player.seekTo(7);
  player.pauseVideo();
  assert.deepEqual(first.contentWindow.posted.map(([m]) => [m.type, m.value]).slice(-2), [['seekTo', 7], ['pause', undefined]]);
  ttSend(win, first, 'onStateChange', { state: 1 });
  ttSend(win, first, 'onCurrentTime', { currentTime: 9, duration: 30 });
  assert.deepEqual(states, [1, 0], '끝 시각 도달을 끝남(0)으로 한 번만 알린다');
  player.loadVideoById({ videoId: '7300000000000000002', startSeconds: 0, endSeconds: 0 });
  assert.equal(first.removed, true, '다음 영상을 부르면 이전 틀을 걷는다');
  assert.deepEqual(host.children, [made[1]]);
  assert.equal(player.getIframe(), made[1]);
  ttSend(win, made[1], 'onPlayerError', { errorCode: 3002 });
  assert.deepEqual(errors, [], '막지 않는 오류는 다음 영상으로 넘어가지 않는다');
  ttSend(win, made[1], 'onPlayerError', { errorCode: 555 });
  assert.deepEqual(errors, [555]);
  player.destroy();
  assert.equal(made[1].removed, true);
  assert.equal(player.getIframe(), null);
});

// #1001 (a): 책 '한마디'(storySave) 저장 — 답이 살아있는 화면에 도착하고 프레임은 다시 뜨지 않는다.
// 전: 저장이 화면을 통째로 다시 띄워 답(lt41-story-saved)이 옛 문서에 도착해 버려졌다(재적재 1).
// 후: 모델만 갱신(meta.moment) — 같은 문서에서 답을 받아 연결 요약이 제자리 갱신된다(재적재 0).
test('1001a 실행: 책 한마디 저장 — 답이 같은 문서에 도착·연결 요약 제자리 갱신·재적재 0', { skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { waitForShownScreen: waitShown } = await import('./helpers/visible-frame.mjs');
  let tree = makeTree({ subject: '시험', title: '한마디 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  tree = growTree(tree, { title: '첫 순간', note: '첫 마음', emotion: '설렘', date: '2026-11-01', url: '' }, tree.moments[0].id, '2026-11-01T00:00:00Z');
  tree = growTree(tree, { title: '둘 순간', note: '둘 마음', emotion: '몰입', date: '2026-11-02', url: '' }, tree.moments[0].id, '2026-11-02T00:00:00Z');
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
      if (req.method() === 'PUT') {
        const body = JSON.parse(req.postData() || '{}');
        puts.push({ at: Date.now(), trees: body?.state?.trees?.length });
        const edited = body?.state?.trees?.find(t => t.id === tree.id);
        if (edited) stored = edited;
        rev += 1;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정' }) });
      }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: [stored], prefs: {} } }) });
    });
    const page = await ctx.newPage();
    const navs = [];
    let counting = false;
    page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) navs.push({ url: f.url(), at: Date.now() }); });
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await waitShown(page, { path: 'track59-sketchbook' }, 8000);
    const frame = page.frames().find(f => /views\/track59-sketchbook/.test(f.url()));
    assert.ok(frame, '책 프레임이 열린다');
    // 문서 표식 + 답 도착 카운터를 지금 문서에 심는다 — 재적재가 있으면 둘 다 사라진다.
    await frame.evaluate(() => {
      window.__doc1001 = 'alive';
      window.__reply1001 = 0;
      addEventListener('message', e => { if (e.data?.type === 'lt41-story-saved') window.__reply1001 += 1; });
      const host = document.querySelector('#whyMargin');
      if (host) host.__mark1001 = 'kept';
    });
    await frame.waitForSelector('[data-story-open]', { timeout: 10000 });
    counting = true;
    await frame.locator('[data-story-open]').first().click();
    // 칸이 실제로 보일 때까지 기다린 뒤 넣는다(고정 시간 대기 금지).
    const relation = frame.locator('[data-story-form] input[name="relation"]');
    await relation.waitFor({ state: 'visible', timeout: 10000 });
    const putSeen = page.waitForResponse(r => /\/api\/workspace/.test(r.url()) && r.request().method() === 'PUT', { timeout: 12000 });
    await relation.fill('방금 저장한 한마디');
    await frame.locator('[data-story-form]').evaluate(el => el.requestSubmit());
    // 답이 화면에 실제로 도착해 연결 요약이 저장된 한마디로 바뀔 때까지 기다린다.
    await frame.waitForFunction(() => (document.querySelector('#whyMargin')?.textContent || '').includes('방금 저장한 한마디'), null, { timeout: 15000 });
    await putSeen;
    const state = await frame.evaluate(() => ({
      doc: window.__doc1001 || null,
      replies: window.__reply1001 || 0,
      mark: document.querySelector('#whyMargin')?.__mark1001 || null,
      label: (document.querySelector('#whyMargin')?.textContent || '').trim()
    }));
    assert.ok(puts.length >= 1, '저장 PUT이 실제로 나간다');
    assert.equal(state.doc, 'alive', '저장 뒤에도 같은 문서다(프레임 재적재 없음)');
    assert.equal(state.mark, 'kept', '연결 요약 자리가 새 문서로 교체되지 않는다');
    assert.ok(state.replies >= 1, `답(lt41-story-saved)이 살아있는 문서에 도착한다(실측 ${state.replies}회)`);
    assert.ok(state.label.includes('방금 저장한 한마디'), '저장된 한마디가 연결 요약에 보인다');
    assert.equal(navs.length, 0, `저장 흐름에서 화면 파일 항해는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

// #1001 (3): 책의 같은 트리 안 순간 변경(고치기·삭제·이전 순간 바꾸기·연결·해제)은 모델만 갱신하고
// 화면을 다시 띄우지 않는다 — lt41-moments-saved 알림을 받아 책이 지금 펼침면·고른 순간·열린 상세·스크롤을
// 그대로 다시 그린다(보드 boardSync·#997 editTree와 같은 방식). 재적재 0.
test('1001b 실행: 책 순간 변경(고치기·연결·해제·이전 순간·삭제) — 재적재 0·펼침면/선택/상세/스크롤 보존', { skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서는 건너뜀이 실패다 — ${skip}`);
  const { createTree: makeTree, addMoment: growTree, linkMoments: linkTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { waitForShownScreen: waitShown } = await import('./helpers/visible-frame.mjs');
  let tree = makeTree({ subject: '시험', title: '검증 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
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
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await waitShown(page, { path: 'track59-sketchbook' }, 8000);
    await page.waitForTimeout(900);
    const frame = page.frames().find(f => /views\/track59-sketchbook/.test(f.url()));
    assert.ok(frame, '책 프레임이 열린다');
    await frame.evaluate(() => { window.__doc1001b = 'alive'; window.__msg1001b = 0; addEventListener('message', e => { if (e.data?.type === 'lt41-moments-saved') window.__msg1001b += 1; }); });
    // 보이는 순간(둘 순간)을 고르고 상세 판을 연다 — 저장 뒤에도 이 상태가 그대로여야 한다.
    // 카드가 실제로 그려진 뒤에 상세를 열고, 판이 열릴 때까지 기다린다(고정 대기는 타이밍에 따라 흔들린다).
    await frame.waitForSelector(`[data-moment="${m2}"]`, { timeout: 10000 });
    await frame.evaluate(id => { window.__TRACK59__.showDetail(id); }, m2);
    await frame.waitForFunction(() => !document.querySelector('#detailSide')?.hidden || !!document.querySelector('.page-detail'), null, { timeout: 10000 });
    await page.waitForTimeout(200);
    const before = await frame.evaluate(() => ({ sel: LTDEMO.get(), st: window.__TRACK59__.getState(), scroll: window.scrollY, sideOpen: !document.querySelector('#detailSide')?.hidden, pageDetail: !!document.querySelector('.page-detail'), focused: !!document.querySelector(`[data-moment="${LTDEMO.get()}"]`)?.classList.contains('focused') }));
    assert.equal(before.sel, m2, '둘 순간이 선택된다');
    assert.ok(before.focused, '고른 순간에 선택 테두리가 있다');
    assert.ok(before.sideOpen || before.pageDetail, '상세 판이 열린다(옆 패널 또는 오른쪽 페이지)');
    const openEditor = async (id) => { await frame.evaluate(x => parent.postMessage({ type: 'lt41-write', mode: 'edit', momentId: x }, location.origin), id); await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 }); await page.waitForTimeout(200); };
    const waitPut = async (n) => { const dl = Date.now() + 10000; while (Date.now() < dl && puts.length < n) await page.waitForTimeout(150); };
    counting = true;
    // ① 고치기: 제목을 바꾸면 화면이 다시 뜨지 않고 그 자리에 새 제목이 보인다.
    await openEditor(m2);
    await page.evaluate(() => { const f = document.querySelector('#moment-form'); f.elements.title.value = '고친 제목'; f.elements.title.dispatchEvent(new Event('input', { bubbles: true })); f.requestSubmit(); });
    await waitPut(1);
    await frame.waitForFunction(() => document.body.innerText.includes('고친 제목'), null, { timeout: 10000 });
    await page.waitForTimeout(1500);
    const afterEdit = await frame.evaluate(() => ({ doc: window.__doc1001b, msg: window.__msg1001b, sel: LTDEMO.get(), st: window.__TRACK59__.getState(), scroll: window.scrollY, sideOpen: !document.querySelector('#detailSide')?.hidden, pageDetail: !!document.querySelector('.page-detail'), focused: !!document.querySelector(`[data-moment="${LTDEMO.get()}"]`)?.classList.contains('focused'), detailText: (document.querySelector('#detailSide')?.textContent || '') + (document.querySelector('.page-detail')?.textContent || '') }));
    assert.equal(afterEdit.doc, 'alive', '고치기 뒤에도 같은 문서다(재적재 없음)');
    assert.ok(afterEdit.msg >= 1, 'lt41-moments-saved 알림이 책에 도착한다');
    assert.equal(afterEdit.sel, m2, '고른 순간이 그대로다');
    assert.equal(afterEdit.st.current, before.st.current, '보던 펼침면이 그대로다');
    assert.equal(afterEdit.scroll, before.scroll, '스크롤 위치가 그대로다');
    assert.equal(afterEdit.focused, before.focused, '고른 순간의 선택 테두리가 그대로다');
    assert.ok(afterEdit.sideOpen || afterEdit.pageDetail, '열린 상세 판이 그대로다');
    assert.ok(afterEdit.detailText.includes('고친 제목'), '상세 판이 새 제목으로 다시 그려진다');
    // ② 연결·해제·이전 순간 바꾸기(#1097: 저장하기 한 번에 함께 — edit + 연결 1씩): 각각 재적재 0.
    await openEditor(m2); await page.evaluate(id => { const s = document.querySelector('#related-target'); s.value = id; s.dispatchEvent(new Event('change', {bubbles: true})); document.querySelector('#moment-form').requestSubmit(); }, m4); await waitPut(3); await page.waitForTimeout(1200);
    await openEditor(m2); await page.evaluate(() => { document.querySelector('.related-chip-cut')?.click(); document.querySelector('#moment-form').requestSubmit(); }); await waitPut(5); await page.waitForTimeout(1200);
    await openEditor(m4); await page.evaluate(id => { const s = document.querySelector('#parent-target'); s.value = id; s.dispatchEvent(new Event('change', {bubbles: true})); document.querySelector('#moment-form').requestSubmit(); }, m3); await waitPut(7); await page.waitForTimeout(1200);
    const afterLinks = await frame.evaluate(() => ({ doc: window.__doc1001b, msg: window.__msg1001b }));
    assert.equal(afterLinks.doc, 'alive', '연결·해제·이전 순간 뒤에도 같은 문서다');
    assert.ok(afterLinks.msg >= 4, '각 변경의 알림이 도착한다');
    // ③ 삭제: 고른 순간이 사라지면 선택은 이어지는 순간으로 폴백하고 화면은 다시 뜨지 않는다.
    await openEditor(m2); await page.click('#delete-moment'); await page.waitForSelector('#lt-confirm[open]', { timeout: 10000 }); await page.click('#lt-confirm-ok'); await waitPut(8); await page.waitForTimeout(1800);
    const afterDelete = await frame.evaluate(() => ({ doc: window.__doc1001b, sel: LTDEMO.get(), count: LTDEMO.moments.length }));
    assert.equal(afterDelete.doc, 'alive', '삭제 뒤에도 같은 문서다');
    assert.equal(afterDelete.count, 3, '순간이 하나 줄어든다');
    assert.notEqual(afterDelete.sel, m2, '사라진 순간 대신 다른 순간이 선택된다');
    assert.equal(navs.length, 0, `저장 흐름에서 화면 파일 항해는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

// #1001 (c): 쓰기 판에서 날짜·감정·비공개 첨부만 바꿔도 화면을 다시 띄우지 않는다.
// 같은 트리 안 내용 변경이므로 (3)이 만든 meta.moment 모델 전용 길을 그대로 쓴다(새 경로 없음).
test('1001c 실행: 쓰기 판 날짜·감정·비공개 변경 — 재적재 0·고른 순간/펼침면/스크롤/열린 판 보존', { skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 180000 }, async () => {
  if (skip) assert.fail(`CI에서 이 시험은 건너뛰도록 설계됐다 — ${skip}`);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { waitForShownScreen: waitShown } = await import('./helpers/visible-frame.mjs');
  let tree = makeTree({ subject: '시험', title: '검증 트리', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  const root = tree.moments[0].id;
  tree = growTree(tree, { title: '둘 순간', note: '새 마음', emotion: '그리움', date: '2026-11-02', url: '' }, root, '2026-11-02T00:00:00Z');
  const m2 = tree.moments.at(-1).id;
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
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await waitShown(page, { path: 'track59-sketchbook' }, 8000);
    await page.waitForTimeout(900);
    const frame = page.frames().find(f => /views\/track59-sketchbook/.test(f.url()));
    assert.ok(frame, '책 프레임이 열린다');
    await frame.waitForSelector(`[data-moment="${m2}"]`, { timeout: 10000 });
    await frame.evaluate(id => { window.__TRACK59__.showDetail(id); }, m2);
    await frame.waitForFunction(() => !document.querySelector('#detailSide')?.hidden || !!document.querySelector('.page-detail'), null, { timeout: 10000 });
    await page.waitForTimeout(200);
    const before = await frame.evaluate(() => ({ sel: LTDEMO.get(), st: window.__TRACK59__.getState(), scroll: window.scrollY, sideOpen: !document.querySelector('#detailSide')?.hidden, pageDetail: !!document.querySelector('.page-detail') }));
    assert.equal(before.sel, m2, '둘 순간이 선택된다');
    assert.ok(before.sideOpen || before.pageDetail, '상세 판이 열린다');
    const openEditor = async () => { await frame.evaluate(x => parent.postMessage({ type: 'lt41-write', mode: 'edit', momentId: x }, location.origin), m2); await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 }); await page.waitForTimeout(200); };
    const waitPut = async n => { const dl = Date.now() + 10000; while (Date.now() < dl && puts.length < n) await page.waitForTimeout(150); };
    const privateUrl = `${base}/api/media/private.png`;
    const edits = [
      { field: 'date', value: '2026-12-25', shown: '2026. 12. 25' },
      { field: 'emotion', value: '벅참', shown: '벅참' },
      { field: 'url', value: privateUrl, shown: null }
    ];
    counting = true;
    for (let i = 0; i < edits.length; i++) {
      const { field, value, shown } = edits[i];
      await openEditor();
      await page.evaluate(({ field, value }) => { const f = document.querySelector('#moment-form'); f.elements[field].value = value; f.elements[field].dispatchEvent(new Event('input', { bubbles: true })); }, { field, value });
      await page.evaluate(() => document.querySelector('#moment-form').requestSubmit());
      await waitPut(i + 1);
      await page.waitForTimeout(1300);
      const liveFrame = page.frames().find(f => /views\/track59-sketchbook/.test(f.url())) || frame;
      const after = await liveFrame.evaluate(() => ({ sel: LTDEMO.get(), st: window.__TRACK59__.getState(), scroll: window.scrollY, sideOpen: !document.querySelector('#detailSide')?.hidden, pageDetail: !!document.querySelector('.page-detail'), body: document.body.innerText.slice(0, 3000) }));
      assert.equal(navs.length, 0, `${field} 뒤 화면 재적재는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
      assert.equal(after.sel, m2, `${field} 뒤에도 고른 순간이 그대로다`);
      assert.equal(after.st.current, before.st.current, `${field} 뒤에도 보던 펼침면이 그대로다`);
      assert.equal(after.scroll, before.scroll, `${field} 뒤에도 스크롤 위치가 그대로다`);
      assert.ok(after.sideOpen || after.pageDetail, `${field} 뒤에도 열린 상세 판이 그대로다`);
      if (shown) assert.ok(after.body.includes(shown), `${field}의 새 값이 같은 문서에 그려진다`);
      else { const savedUrl = await page.evaluate(id => window.LT41.trees.flatMap(t => t.moments).find(m => m.id === id)?.url, m2); assert.equal(savedUrl, privateUrl, '비공개 첨부 주소가 모델에 저장된다'); }
    }
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

// #1001 (d): 남은 '불필요한 재적재' — 같은 트리 안 추가·설정·영상 정보·서재 ⋯(같은 트리)는
// (3)이 만든 meta 모델 전용 길을 그대로 쓴다. 다른 트리 선택은 적절한 재적재를 유지한다.
test('1001d 실행: 자세한 추가·설정·영상 정보·서재 ⋯ 같은 트리 — 재적재 0·갱신 결과 = 새로고침 결과(같은 펼침면)', { skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 420000 }, async () => {
  if (skip) assert.fail(`CI에서 이 시험은 건너뛰도록 설계됐다 — ${skip}`);
  // #1080: 동작별 shard — 지정하지 않으면 네 동작 모두, 지정하면 그 동작만. 검사 내용·기준은 같다.
  const shardFilter = (process.env.LT_BOOK_1001D_ACTION || '').split(',').filter(Boolean);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { waitForShownScreen: waitShown } = await import('./helpers/visible-frame.mjs');
  let t1 = makeTree({ subject: '시험', title: '트리 하나', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  const m1 = t1.moments[0].id;
  t1 = growTree(t1, { title: '둘 순간', note: '기록', emotion: '그리움', date: '2026-11-02', url: 'https://youtu.be/dQw4w9WgXcQ' }, m1, '2026-11-02T00:00:00Z');
  const m2 = t1.moments.at(-1).id;
  const t2 = makeTree({ subject: '시험2', title: '트리 둘', note: '', emotion: '설렘', date: '2026-11-01', url: '' }, '2026-11-01T00:00:00Z');
  const server = await serveApp();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  const openBook = async (page) => {
    await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load' });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    await page.locator('.tree-views [data-view="track59-sketchbook.html"]').click();
    await waitShown(page, { path: 'track59-sketchbook' }, 8000);
    await page.waitForTimeout(1000);
    return page.frames().find(f => f.url().includes('views/track59-sketchbook'));
  };
  const snapshot = (frame) => frame.evaluate(() => {
    const branch = document.querySelector('#branchTab');
    return { current: window.__TRACK59__.getState().current, folio: document.querySelector('#pageLabel')?.textContent, branchHidden: branch ? branch.hidden : null, branchText: branch ? branch.textContent.trim() : null, toc: window.__TRACK59__.pageSteps().map(s => s.id) };
  });
  try {
    for (const action of ['add', 'setPrefs', 'cacheMediaMetadata', 'manageSame']) {
      if (shardFilter.length && !shardFilter.includes(action)) continue;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      let rev = 1, stored = [t1, t2].map(x => JSON.parse(JSON.stringify(x)));
      const puts = [];
      await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
      await ctx.route('**/api/workspace**', r => {
        const req = r.request();
        if (req.method() === 'PUT') { puts.push(1); const body = JSON.parse(req.postData() || '{}'); if (Array.isArray(body?.state?.trees)) stored = JSON.parse(JSON.stringify(body.state.trees)); rev += 1; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정' }) }); }
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: stored, prefs: {} } }) });
      });
      const page = await ctx.newPage();
      const navs = []; let counting = false;
      page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) navs.push(f.url()); });
      page.on('dialog', d => d.accept());
      let frame = await openBook(page);
      await frame.waitForFunction(id => !!document.querySelector(`[data-moment="${id}"]`), m2, { timeout: 10000 }).catch(() => {});
      counting = true;
      if (action === 'add') {
        await page.evaluate(() => document.querySelector('#write-menu').click());
        await page.waitForFunction(() => document.querySelector('#write-panel')?.open === true, null, { timeout: 8000 });
        await page.locator('#write-tab-detailed').click();
        await page.evaluate(() => { const f = document.querySelector('#moment-form'); f.elements.title.value = '새로 추가한 순간'; f.elements.title.dispatchEvent(new Event('input', { bubbles: true })); f.elements.note.value = '추가 기록'; f.requestSubmit(); });
      } else if (action === 'setPrefs') {
        await page.evaluate(() => document.querySelector('[data-date-style="dash"]').click());
      } else if (action === 'cacheMediaMetadata') {
        await frame.evaluate(x => parent.postMessage({ type: 'lt41-media-metadata', momentId: x.m2, url: x.url, mediaMetadata: { title: '새 영상 제목' } }, location.origin), { m2, url: 'https://youtu.be/dQw4w9WgXcQ' });
      } else if (action === 'manageSame') {
        await frame.evaluate(id => parent.postMessage({ type: 'lt41-manage-tree', treeId: id }, location.origin), t1.id);
      }
      await page.waitForTimeout(2600);
      frame = page.frames().find(f => f.url().includes('views/track59-sketchbook'));
      const inPlace = await snapshot(frame);
      assert.equal(navs.length, 0, `${action} 뒤 화면 재적재는 0회여야 한다(실측 ${navs.length}: ${JSON.stringify(navs)})`);
      await page.reload({ waitUntil: 'load' });
      frame = await openBook(page);
      await frame.waitForFunction(id => !!document.querySelector(`[data-moment="${id}"]`), m2, { timeout: 10000 }).catch(() => {});
      await frame.evaluate(current => window.__TRACK59__.jump(current), inPlace.current);
      await page.waitForTimeout(500);
      const afterReload = await snapshot(frame);
      assert.deepEqual(afterReload, inPlace, `${action}: 갱신 결과 = 새로고침 결과(같은 펼침면 기준)`);
      await ctx.close();
    }
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    let rev = 1;
    await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    await ctx.route('**/api/workspace**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, revision: rev++, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z', state: { version: 1, trees: [t1, t2], prefs: {} } }) }));
    const page = await ctx.newPage();
    const navs = []; let counting = false;
    page.on('framenavigated', f => { if (counting && /\/v41\/(views\/|home\.html)/.test(f.url())) navs.push(f.url()); });
    page.on('dialog', d => d.accept());
    const frame = await openBook(page);
    counting = true;
    await frame.evaluate(id => parent.postMessage({ type: 'lt41-manage-tree', treeId: id }, location.origin), t2.id);
    await page.waitForTimeout(2200);
    assert.equal(navs.length, 1, `다른 트리 서재 ⋯ 은 적절한 재적재 1회를 유지한다(실측 ${navs.length})`);
    await ctx.close();
  } finally { await browser.close(); server.close(); }
});

/* #1030: 같은 영상이 /shorts/ 주소와 watch 주소로 섞여 있어도 펼침면·한 장 보기에서 같은 칸을 쓴다. */
test('1030 실행: 같은 종류 영상의 펼침면 칸 크기 차이 0(1440·390 × 정원·밤)', { skip: skip || !REQUIRE ? (skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행') : false, timeout: 180000 }, async () => {
  const browser = await chromium.launch();
  const A = 'a0000000001', B = 'b0000000002';
  const mk = (id, url) => ({ id, parentId: id === 'm01' ? null : 'm01', links: [], createdAt: '2026-11-01T00:00:00.000Z', title: '순간 ' + id, note: '메모 ' + id, emotion: '설렘', date: '2026.11.01', relation: '', url });
  const tree1030 = {
    id: 'tree1030', subject: '검증', title: '검증 트리', coverMomentId: '', inbox: false, moments: [
      mk('m01', 'https://www.youtube.com/shorts/' + A), mk('m02', 'https://www.youtube.com/watch?v=' + A),
      mk('m03', 'https://www.youtube.com/watch?v=' + B), mk('m04', 'https://www.youtube.com/watch?v=' + B),
      mk('m05', 'https://www.youtube.com/shorts/' + A), mk('m06', 'https://www.youtube.com/watch?v=' + B),
      mk('m07', 'https://www.youtube.com/watch?v=v0000000001'), mk('m08', 'https://www.youtube.com/watch?v=v0000000001')
    ], edges: []
  };
  const sameKind = [['m01','m02'],['m03','m04'],['m07','m08']];
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['garden', 'night']) {
        const { ctx, frame, errors } = await openBook(browser, width, height, [], tree1030);
        try {
          await frame.evaluate(t => { document.documentElement.dataset.ltTheme = t; }, theme);
          for (const [a, b] of sameKind) {
            const sizes = [];
            if (width > 500) {
              const spread = Math.floor(tree1030.moments.findIndex(m => m.id === a) / 2);
              await frame.evaluate(i => window.__TRACK59__.jump(i), spread);
              await frame.waitForTimeout(150);
              if (a === 'm07') await frame.waitForFunction(() => [...document.querySelectorAll('#leftPage .yt-play,#rightPage .yt-play')].every(el => el.dataset.ytVertical === '1'), null, { timeout: 15000 });
              sizes.push(...await frame.evaluate(() => ['left','right'].map(s => { const el = document.querySelector('#' + s + 'Page .yt-play'); return { w: el.offsetWidth, h: el.offsetHeight, cls: el.className }; })));
            } else {
              for (const id of [a, b]) {
                await frame.evaluate(i => window.__TRACK59__.jump(i), tree1030.moments.findIndex(m => m.id === id));
                await frame.waitForTimeout(150);
                if (a === 'm07') await frame.waitForFunction(() => document.querySelector('#mobilePage .yt-play')?.dataset.ytVertical === '1', null, { timeout: 15000 });
                sizes.push(await frame.evaluate(() => { const el = document.querySelector('#mobilePage .yt-play'); return { w: el.offsetWidth, h: el.offsetHeight, cls: el.className }; }));
              }
            }
            assert.equal(Math.abs(sizes[0].w - sizes[1].w), 0, `${width}/${theme} ${a}+${b} 칸 너비 차이 0 (${sizes.map(s => s.w).join(' vs ')})`);
            assert.equal(Math.abs(sizes[0].h - sizes[1].h), 0, `${width}/${theme} ${a}+${b} 칸 높이 차이 0 (${sizes.map(s => s.h).join(' vs ')})`);
          }
          assert.deepEqual(errors, [], `${width}/${theme} 페이지 오류 없음`);
        } finally { await ctx.close(); }
      }
    }
  } finally { await browser.close(); }
});


// 책 줄·재생·두 칸 전환의 시각 회귀. 고정 시험 트리만 사용한다.
test('책 도구 줄: 중복 제목 없음·이어 보기·두 칸 동일 치수(1440·390/밤·정원)', {skip, timeout: 180000}, async () => {
  const browser = await chromium.launch({headless:true});
  try {
    for (const width of [1440,390]) for (const theme of ['night','garden']) {
      const {ctx,frame,errors} = await openBook(browser,width,width===390?844:900);
      try {
        await frame.evaluate((t)=>{document.documentElement.setAttribute('data-lt-theme',t==='garden'?'garden':'');},theme);
        await frame.waitForSelector('.lt-toolbar-tree-name');
        const result = await frame.evaluate(()=>{
          const toolbar=document.querySelector('.lt-screen-toolbar');
          const toggle=document.getElementById('book-view-toggle');
          const cells=[...toggle.children].filter(n=>n.tagName==='BUTTON');
          const geom=el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {w:r.width,h:r.height,radius:s.borderRadius};};
          const old=document.querySelector('.topbar');
          const play=document.getElementById('playAllBtn');
          return {
            title:toolbar.querySelector('.lt-toolbar-tree-name').textContent.trim(),
            titleCount:[...document.querySelectorAll('.lt-toolbar-tree-name')].filter(n=>n.textContent.trim()==='시험 트리'&&n.getClientRects().length).length,
            oldVisible:!!old&&getComputedStyle(old).display!=='none',
            playText:play.textContent.trim(),
            playAria:play.getAttribute('aria-label'),
            playNearNav:!!play.closest('.nav-pill'),
            playInToolbar:toolbar.contains(play),
            geom:cells.map(geom),
            chosen:cells.map(c=>c.getAttribute('aria-pressed'))
          };
        });
        assert.equal(result.title,'시험 트리');
        assert.equal(result.titleCount,1,'트리 이름은 줄에서 한 번');
        assert.equal(result.oldVisible,false,'상단 중복 제목 띠는 보이지 않는다');
        assert.equal(result.playText,'▶ 이어 보기');
        assert.match(result.playAria,/이어서 보기/);
        assert.equal(result.geom.length,2);
        assert.deepEqual(result.geom[0],result.geom[1],width+' '+theme+' 두 칸의 계산 치수가 다름');
        assert.deepEqual(result.chosen,width===390?['true','false']:['false','true']);
        assert.equal(width===390?result.playNearNav:result.playInToolbar,true);
        assert.deepEqual(errors,[],'실행 예외 없음');
      } finally {await ctx.close();}
    }
  } finally {await browser.close();}
});

test('#1288 휴대폰에서는 올림·초점 말풍선을 끄고 돌아오면 남은 것을 감춘다', async () => {
  await import('../public/v41/hover-tip.js');
  const api = globalThis.LTHoverTip;
  assert.equal(typeof api.isHoverDevice, 'function');
  assert.equal(api.isHoverDevice(() => true), true, '마우스가 있는 기기');
  assert.equal(api.isHoverDevice(() => false), false, '마우스 없는 기기');
  assert.equal(api.isHoverDevice(() => { throw new Error('없음'); }), false, '물음 확인이 실패하면 끈다');
  const bubbles = [{ hidden: false }, { hidden: true }];
  api.hideHoverTips({ querySelectorAll: () => bubbles });
  assert.deepEqual(bubbles.map((b) => b.hidden), [true, true], '모든 말풍선을 감춘다');
  for (const file of ['public/v41/views/book/book-extra.js', 'public/v41/views/board/board-extras.js']) {
    const src = read(file);
    assert.match(src, /!window\.LTHoverTip\.isHoverDevice\(\)/, `${file}: 올림·초점 말풍선을 기기로 가른다`);
    assert.match(src, /window\.LTHoverTip\.mountHoverTipGuard\(document\)/, `${file}: 돌아올 때 감추는 장치를 단다`);
  }
  for (const page of ['public/v41/views/track59-sketchbook.html', 'public/v41/views/track58-pinboard.html']) {
    assert.match(read(page), /\/v41\/hover-tip\.js/, `${page}: 공통 가드를 먼저 불러온다`);
  }
  assert.match(read('public/v41/views/book/book-usability.css'), /@media \(hover: none\)/, '책 고치기 단추는 터치에서 늘 보인다');
});

// #1923의 25번: 바로 위 시험은 hideHoverTips를 직접 불러 통과했다. 실제로는 pageshow·focus가 window로 오는데
// 감춤 장치가 document에 달려 있고, focus 처리기는 이벤트를 문서 자리에 받아 아무 일도 하지 않았다.
// 실제 브라우저에서 창으로 이벤트를 보내 남은 말풍선이 감춰지는지 본다.
test('#1288 실제 브라우저: 되돌아온 화면(pageshow persisted)과 창 초점에서 남은 올림 말풍선을 감춘다', { skip }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ locale: 'ko-KR' });
    await page.setContent('<!doctype html><html><body><div class="lt-tip-bubble">설명</div></body></html>');
    await page.addScriptTag({ path: path.join(ROOT, 'v41', 'hover-tip.js') });
    await page.evaluate(() => window.LTHoverTip.mountHoverTipGuard(document));
    const after = (fire) => page.evaluate((kind) => {
      const bubble = document.querySelector('.lt-tip-bubble');
      bubble.hidden = false;
      if (kind === 'restored') window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      else if (kind === 'first-load') window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
      else window.dispatchEvent(new Event('focus'));
      return bubble.hidden;
    }, fire);
    assert.equal(await after('restored'), true, '캐시에서 되돌아온 화면(pageshow persisted)에서는 남은 말풍선을 감춘다');
    assert.equal(await after('focus'), true, '창이 다시 초점을 받으면 남은 말풍선을 감춘다');
    assert.equal(await after('first-load'), false, '처음 열릴 때의 pageshow에서는 감추지 않는다');
  } finally { await browser.close(); }
});

test('#1288 그림만 있는 단추는 접근 이름이 있다(예외는 이유와 함께)', () => {
  // 정적 문서에서 글자 없이 그림만 있는 단추를 찾는다. 예외는 접근 이름을 붙이는 시점과 이유를 적는다.
  const ALLOW = {
    'account-avatar': '로그인 상태에서 셸이 aria-label과 첫 글자를 붙인다',
    'branchTab': '갈림길이 생길 때 book.js가 aria-label을 붙인다'
  };
  const pages = [
    'public/v41/index.html', 'public/v41/views/track32-bookshelf.html',
    'public/v41/views/track59-sketchbook.html', 'public/v41/views/track58-pinboard.html',
    'public/v41/views/track56-network.html'
  ];
  const iconOnly = [];
  for (const page of pages) {
    for (const m of read(page).matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const attrs = m[1];
      const text = m[2].replace(/<[^>]*>/g, '').trim();
      if (text || /aria-label=/.test(attrs)) continue;
      const id = (attrs.match(/id="([^"]+)"/) || [])[1] || '';
      if (!(id in ALLOW)) iconOnly.push(`${page}: ${id || attrs.slice(0, 40)}`);
    }
  }
  assert.deepEqual(iconOnly, [], `글자·접근 이름 없는 단추 0: ${iconOnly.join(' | ')}`);
  for (const [id, reason] of Object.entries(ALLOW)) assert.ok(reason.length > 0, `${id}: 예외 이유가 있다`);
  // #1760: 확대 단추는 이제 글자가 있어 그림-only 목록에서 빠졌다. 소스 글자 단정은 동작 시험으로 옮겼다(책 초점 시험의 확대 글자·이름 검사).
  assert.match(read('public/v41/views/track56-network.html'), /aria-label="전체 맞춤"[^>]*>⤢/, '전체 맞춤 접근 이름');
  assert.match(read('public/v41/views/track56-network.html'), /id="netBgBtn"[^>]*aria-label="배경 메뉴"[^>]*>배경<\/button>/, '배경 메뉴 접근 이름');
});

test('#1378 크게 보기: 390·1440 × 밤·정원, 공용 유튜브 9지점·크기·자동재생', { skip, timeout: 240000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const embed = (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><head><title>YouTube video</title></head><body></body></html>',
  });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const { ctx, frame } = await openBook(browser, width, height, [
          ['**/youtube-nocookie.com/**', embed],
          ['**/www.youtube.com/embed/**', embed],
        ]);
        try {
          await frame.evaluate((value) => {
            localStorage.setItem('lt41.theme', value);
            document.documentElement.setAttribute('data-lt-theme', value);
          }, theme);
          await frame.locator('.media-links [data-yt-expand]').first().click({ force: true });
          await frame.waitForSelector('.lt-lightbox iframe', { timeout: 10000 });
          const inspected = await inspectYoutubeIframe(frame.locator('.lt-lightbox iframe'));
          assert.equal(inspected.blocked, 0,
            width + '/' + theme + ' 크게 보기 iframe 앞 우리 요소 0: ' + inspected.blockers.join(','));
          assert.equal(inspected.minimum200, true,
            width + '/' + theme + ' 최소 200×200: ' + inspected.width + '×' + inspected.height);
          assert.equal(await countYoutubeAutoplay(frame), 1,
            width + '/' + theme + ' 자동 재생 지정 한 개');
          assert.equal(await frame.locator('.lt-lightbox-stage .lt-yt-preview,.lt-lightbox-stage [data-lt-play]').count(), 0,
            width + '/' + theme + ' 재생 중 표지·재생 단추 없음');
          if (width === 390 && theme === 'night') {
            await frame.evaluate(() => {
              const player = document.querySelector('.lt-lightbox iframe');
              window.dispatchEvent(new MessageEvent('message', {
                origin: 'https://www.youtube-nocookie.com',
                source: player.contentWindow,
                data: JSON.stringify({ event: 'onError', info: 150 }),
              }));
            });
            assert.equal(await frame.locator('.lt-lightbox iframe').count(), 0,
              'YouTube 임베드 거절이면 플레이어 제거');
            assert.equal(await frame.locator('.lt-lightbox-stage a[href*="youtube.com"]').count(), 1,
              '재생 불가 안내와 원본 보기 경로');
          }
          await frame.locator('.lt-lightbox-close').click();
          assert.equal(await frame.locator('.lt-lightbox iframe').count(), 0,
            width + '/' + theme + ' 크게 보기 닫으면 플레이어 제거');
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
});

test('#1378 크게 보기: 이미 재생 중인 인라인 영상과 자동 재생이 중복되지 않는다', { skip, timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const mock = route => route.fulfill({
    status: 200, contentType: 'text/html',
    body: '<!doctype html><title>YouTube video</title>',
  });
  try {
    const { ctx, frame } = await openBook(browser, 390, 844, [
      ['**/youtube-nocookie.com/**', mock],
      ['**/www.youtube.com/embed/**', mock],
    ]);
    try {
      await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
      await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
      assert.equal(await countYoutubeAutoplay(frame), 1, '인라인 재생 하나');
      await frame.locator('.yt-video-expand').first().click({ force: true });
      await frame.waitForFunction(() => !!document.fullscreenElement || !!document.querySelector('.lt-lightbox iframe'), null, { timeout: 10000 });
      assert.equal(await countYoutubeAutoplay(frame), 1, '크게 보기 시작 후 동시 자동재생 지정 하나');
      if (await frame.locator('.lt-lightbox-close').count()) await frame.locator('.lt-lightbox-close').click();
      else await frame.evaluate(() => document.exitFullscreen?.());
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('#1378 크게 보기: 임베드 거절 상태면 iframe을 걷고 원본 링크를 남긴다', { skip, timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, frame } = await openBook(browser, 390, 844, [
      ['**/api/youtube/oembed*', route => route.fulfill({
        status: 401, contentType: 'application/json', body: '{"error":"youtube_embed_forbidden"}',
      })],
      ['**/youtube-nocookie.com/**', route => route.fulfill({
        status: 200, contentType: 'text/html', body: '<title>YouTube video</title>',
      })],
    ]);
    try {
      await frame.locator('.media-links [data-yt-expand]').first().click({ force: true });
      await frame.waitForSelector('.lt-lightbox-stage a[href*="youtube.com"]', { timeout: 10000 });
      assert.equal(await frame.locator('.lt-lightbox iframe').count(), 0, '임베드 거절 후 플레이어 제거');
      assert.equal(await frame.locator('.lt-lightbox-stage [role="status"]').count(), 1, '재생 불가 안내');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('#1378 책: 390·1440 × 밤·정원 재생 iframe 200×200·가림 0·자동재생 1개', { skip, timeout: 240000 }, async () => {
  const { closeAll } = await import('./helpers/close-all.mjs');
  const browser = await chromium.launch({ headless: true });
  const embed = route => route.fulfill({
    status: 200, contentType: 'text/html', body: '<!doctype html><title>YouTube video</title>',
  });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      for (const theme of ['night', 'garden']) {
        const { ctx, frame } = await openBook(browser, width, height, [
          ['**/youtube-nocookie.com/**', embed],
          ['**/www.youtube.com/embed/**', embed],
        ]);
        try {
          await frame.evaluate(value => {
            localStorage.setItem('lt41.theme', value);
            document.documentElement.setAttribute('data-lt-theme', value);
          }, theme);
          // #2188: 실행기가 빠르면 들어오는 움직임이 재생 시작 전에 끝난다 — 움직임을 길게 잡고 다시 시작해 그 순간을 고정한다.
          await frame.addStyleTag({ content: '.moment.landed{animation-duration:30s}' });
          await frame.evaluate(() => {
            const host = document.querySelector('.clipping.moment');
            host.classList.remove('landed');
            void host.offsetWidth;
            host.classList.add('landed');
          });
          const before = await frame.locator('.media-links button.media-play-btn[data-yt-play]').count();
          assert.ok(before > 0, '재생 전 영상 표지 존재');
          await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
          await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
          const inspected = await inspectYoutubeIframe(frame.locator('iframe.yt-frame').first());
          assert.equal(inspected.minimum200, true,
            width + '/' + theme + ' 재생 iframe 최소 200×200: ' + inspected.width + '×' + inspected.height);
          assert.equal(inspected.blocked, 0,
            width + '/' + theme + ' 플레이어 앞 가림 0: ' + inspected.blockers.join(','));
          assert.equal(await countYoutubeAutoplay(frame), 1,
            width + '/' + theme + ' 자동재생 지정 한 개');
          // #2188: 재생 중인 카드가 들어오는 움직임(momentLand) 중이면 영상 칸이 그 중간 크기로 재어진다.
          const settled = await frame.evaluate(() => {
            const host = document.querySelector('iframe.yt-frame')?.closest('.clipping.moment');
            if (!host) return null;
            return { tilt: new DOMMatrixReadOnly(getComputedStyle(host).transform).b, animations: host.getAnimations().length };
          });
          assert.ok(settled && Math.abs(settled.tilt) > 0.005,
            width + '/' + theme + ' 재생 중인 카드는 제자리에 앉는다: ' + JSON.stringify(settled));
          assert.equal(await frame.locator('iframe.yt-frame').first()
            .evaluate(el => el.parentElement.querySelector('[data-yt-play],.yt-play') !== null),
            false, '재생 중인 iframe에 앞서던 표지 제거');
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    await closeAll(() => browser.close());
  }
});

test('#1378 책: 임베드 금지 때 플레이어 제거 후 원본 링크', { skip, timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const { ctx, frame } = await openBook(browser, 390, 844, [
      ['**/api/youtube/oembed*', route => route.fulfill({
        status: 401, contentType: 'application/json', body: '{"error":"youtube_embed_forbidden"}',
      })],
      ['**/youtube-nocookie.com/**', route => route.fulfill({
        status: 200, contentType: 'text/html', body: '<title>YouTube video</title>',
      })],
    ]);
    try {
      const bookPage = frame.locator('#mobileContent');
      await bookPage.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
      await bookPage.locator('.yt-unavailable-note').waitFor({ timeout: 10000 });
      assert.equal(await frame.locator('iframe.yt-frame').count(), 0, '재생 불가 iframe 제거');
      assert.equal(await bookPage.locator('.yt-unavailable-link[href*="youtube.com"]').count(), 1,
        '재생 불가 시 원본 영상 링크 제공');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('584-1719: pointerdown에서는 재생기를 만들지 않고 click에서 한 번만 시작한다', { skip, timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const mock = route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>YouTube video</title>' });
  try {
    const { ctx, frame } = await openBook(browser, 390, 844, [
      ['**/youtube-nocookie.com/**', mock],
      ['**/www.youtube.com/embed/**', mock],
    ]);
    try {
      const button = await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().elementHandle();
      await button.dispatchEvent('pointerdown', { button: 0, pointerType: 'mouse', isPrimary: true });
      assert.equal(await frame.locator('iframe.yt-frame').count(), 0, 'pointerdown에서 DOM을 교체하지 않는다');
      await button.dispatchEvent('click', { button: 0, pointerType: 'mouse', isPrimary: true });
      await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
      assert.equal(await countYoutubeAutoplay(frame), 1, 'click에서 자동재생 플레이어를 하나 만든다');
      await button.dispatchEvent('click', { button: 0, pointerType: 'mouse', isPrimary: true });
      assert.equal(await countYoutubeAutoplay(frame), 1, '같은 단추의 뒤따르는 click은 플레이어를 늘리지 않는다');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

test('584-1719: 손가락 탭·Enter·Space는 각각 한 번만 재생을 시작한다', { skip, timeout: 120000 }, async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  for (const input of ['tap', 'Enter', 'Space']) {
    await t.test(input, async () => {
      const embedPattern = /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\//;
      const embedRequests = [];
      const mockEmbed = route => {
        embedRequests.push(route.request().url());
        return route.fulfill({ contentType: 'text/html', body: '<title>YouTube video</title>' });
      };
      const { ctx, frame, page } = await openBook(browser, 390, 844, [
        [embedPattern, mockEmbed],
      ], undefined, null, false, { hasTouch: input === 'tap' });
      try {
        const button = frame.locator('.media-links button.media-play-btn[data-yt-play]:visible').first();
        const loaded = page.waitForResponse(embedPattern, { timeout: 10000 });
        await Promise.all([loaded, input === 'tap' ? button.tap() : button.press(input)]);
        await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
        assert.equal(embedRequests.length, 1, '재생 주소 요청은 한 번');
        assert.equal(await countYoutubeAutoplay(frame), 1, '자동재생 플레이어는 하나');
      } finally {
        await ctx.close();
      }
    });
  }
});

test('584-1719: 돋보기 갱신은 재생 중인 영상을 복제하지 않는다', { skip, timeout: 120000 }, async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const mock = route => route.fulfill({ contentType: 'text/html', body: '<title>YouTube video</title>' });
  const { ctx, frame } = await openBook(browser, 390, 844, [
    ['**/youtube-nocookie.com/embed/**', mock],
    ['**/www.youtube.com/embed/**', mock],
  ]);
  try {
    await frame.locator('.media-links button.media-play-btn[data-yt-play]:visible').first().press('Enter');
    await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
    await frame.evaluate(() => syncLensClone());
    assert.equal(await frame.locator('#lensStage iframe, #mobileLensStage iframe').count(), 0,
      '돋보기 사본에는 재생기가 없다');
    assert.equal(await countYoutubeAutoplay(frame), 1, '열린 책에서만 영상 하나를 재생한다');
  } finally {
    await ctx.close();
  }
});

test('584-1719: 전체 화면 거절 fallback에서도 자동재생 플레이어가 하나뿐이다', { skip, timeout: 120000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const mock = route => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>YouTube video</title>' });
  try {
    const { ctx, frame } = await openBook(browser, 390, 844, [
      ['**/youtube-nocookie.com/**', mock],
      ['**/www.youtube.com/embed/**', mock],
    ]);
    try {
      await frame.locator('.media-links button.media-play-btn[data-yt-play]').first().click({ force: true });
      await frame.waitForSelector('iframe.yt-frame', { timeout: 10000 });
      await frame.evaluate(() => { Element.prototype.requestFullscreen = () => Promise.reject(new Error('blocked')); });
      await frame.locator('.yt-video-expand').first().click({ force: true });
      await frame.waitForSelector('.lt-lightbox iframe', { timeout: 10000 });
      const players = await frame.locator('iframe[src*="/embed/"]').evaluateAll(frames => frames.map(frame => ({ cls: frame.className, src: frame.src })));
      assert.equal(await countYoutubeAutoplay(frame), 1, 'fallback 크게 보기에서도 자동재생 플레이어는 하나: ' + JSON.stringify(players));
      await frame.locator('.lt-lightbox-close').click();
      await frame.waitForSelector('iframe.yt-frame', { state: 'attached', timeout: 10000 });
      assert.equal(await countYoutubeAutoplay(frame), 1, '덮는 창을 닫으면 인라인 플레이어가 하나로 돌아온다');
      await frame.evaluate(() => {
        const player = document.querySelector('iframe.yt-frame');
        window.dispatchEvent(new MessageEvent('message', {
          origin: 'https://www.youtube-nocookie.com',
          source: player.contentWindow,
          data: JSON.stringify({ event: 'onError', info: 150 }),
        }));
      });
      await frame.waitForSelector('.yt-unavailable-note', { timeout: 10000 });
      assert.equal(await countYoutubeAutoplay(frame), 0, '복귀한 플레이어도 임베드 거절을 처리한다');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

/* ── #1468: 재생기 로드 실패 경로(점검 #1429 — 재생기 불러오기가 막힌 환경) ── */
test('792 실행: #1468 재생기를 불러오지 못해도 이어 보기의 이전·다음이 멈추지 않는다 — 무대는 표지·볼 수 없는 영상(1440·390)', { skip, timeout: 180000 }, async () => {
  const browser = await chromium.launch();
  try {
    // 1440은 썸네일은 받고 재생기만 막힌다(표지 그림), 390은 썸네일도 막힌다(글 카드와 '영상을 볼 수 없어요').
    const runs = [
      { width: 1440, height: 900, routes: [], cover: '표지 그림' },
      { width: 390, height: 844, routes: [['**/i.ytimg.com/**', (route) => route.abort()]], cover: '글 카드' }
    ];
    for (const run of runs) {
      const { ctx, frame, errors } = await openBook(browser, run.width, run.height, run.routes);
      try {
        const read = () => frame.evaluate(() => ({
          open: document.getElementById('playback').classList.contains('open'),
          meta: document.getElementById('pbMeta').textContent,
          title: document.getElementById('pbTitle').textContent,
          status: document.getElementById('pbStatus').textContent,
          toggleDisabled: document.getElementById('pbToggle').disabled,
          doneHidden: document.getElementById('pbDone').hidden,
          nextDisabled: document.getElementById('pbNext').disabled,
          playerIsFrame: document.getElementById('pbPlayer')?.tagName === 'IFRAME',
          covers: document.querySelectorAll('#pbPlayer .playback-cover').length,
          images: [...document.querySelectorAll('#pbPlayer .playback-cover img')].map((img) => img.complete && img.naturalWidth > 0),
          cards: document.querySelectorAll('#pbPlayer .playback-cover .lt-fallback-card').length,
          notice: document.querySelector('#pbPlayer .playback-cover .lt-fallback-notice')?.textContent || ''
        }));
        const click = (id) => frame.evaluate((x) => document.getElementById(x).click(), id);
        await click('playAllBtn');
        await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open')
          && document.getElementById('pbToggle').disabled === true, null, { timeout: 20000 });
        // 표지가 자리 잡을 때까지: 그림은 불러오기가 끝나고, 글 카드는 그림 자리가 치워진 뒤다.
        await frame.waitForFunction((card) => {
          const img = document.querySelector('#pbPlayer .playback-cover img');
          return card ? !img : (!!img && img.complete);
        }, run.cover === '글 카드', { timeout: 10000 });
        const first = await read();
        assert.equal(first.open, true, `${run.width}: 이어 보기 창이 열린다`);
        assert.equal(first.playerIsFrame, false, `${run.width}: 재생기 틀이 아니다`);
        assert.equal(first.toggleDisabled, true, `${run.width}: 멈춤 단추는 할 일이 없어 꺼 둔다`);
        assert.equal(first.status, '영상을 불러오지 못했어요. 다시 시도하거나 다음 순간으로 넘어가세요.');
        assert.match(first.meta, / · 1 \/ 26$/, `${run.width}: 첫 순간(표시줄: ${first.meta})`);
        assert.equal(first.covers, 1, `${run.width}: 무대에 표지 한 장`);
        if (run.cover === '표지 그림') {
          assert.deepEqual(first.images, [true], `${run.width}: 썸네일을 받으면 그 그림을 표지로 보인다`);
        } else {
          assert.deepEqual(first.images, [], `${run.width}: 썸네일이 없으면 그림 자리를 치운다`);
          assert.equal(first.cards, 1, `${run.width}: 글 카드 한 장`);
          assert.equal(first.notice, '영상을 볼 수 없어요', `${run.width}: 볼 수 없는 영상 안내`);
        }
        // 다음: 재생기가 없어도 순간마다 무대의 표지가 바뀐다.
        await click('pbNext');
        const second = await read();
        assert.match(second.meta, / · 2 \/ 26$/, `${run.width}: 다음 순간으로 간다(표시줄: ${second.meta})`);
        assert.equal(second.title, '순간 2', `${run.width}: 순간 제목도 바뀐다`);
        assert.equal(second.covers, 1, `${run.width}: 다음 순간의 표지 한 장`);
        // 이전: 첫 순간으로 돌아온다.
        await frame.waitForTimeout(700);
      await click('pbPrev');
        assert.match((await read()).meta, / · 1 \/ 26$/, `${run.width}: 이전 순간으로 돌아온다`);
        // 마지막 순간(칩으로 간다): 다음은 잠기고 '다 봤어요'가 아니다 — 아무것도 재생하지 않았다.
        await frame.evaluate(() => document.querySelector('#pbChips .playback-chip:last-child').click());
        const last = await read();
        assert.match(last.meta, / · 26 \/ 26$/, `${run.width}: 마지막 순간(표시줄: ${last.meta})`);
        assert.equal(last.nextDisabled, true, `${run.width}: 마지막에서 다음은 잠긴다`);
        assert.equal(last.doneHidden, true, `${run.width}: 재생하지 않았으니 '다 봤어요'가 아니다`);
        assert.equal(last.covers, 1, `${run.width}: 마지막 순간의 표지 한 장`);
        await click('pbClose');
        assert.equal((await read()).open, false, `${run.width}: 닫는다`);
        assert.deepEqual(errors, [], `${run.width}: 페이지 예외 없음`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser.close();
  }
});


// #3044 후속: 유튜브가 재생을 거절(onError 150)하면 그 순간을 건너뛰고 안내한 뒤 다음 순간으로 넘어간다 — 페이지 예외 0, 이전·다음·닫기 동작.
test('792 재생 오류: #3044 후속 — 첫 순간이 거절돼도 건너뛰고 다음 순간을 이어서 재생한다(1440)', { skip, timeout: 180000 }, async () => {
  const browser = await chromium.launch();
  try {
    const yt = [
      ['**/www.youtube.com/iframe_api*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: FAKE_YT_SOURCE })],
      ['**/www.youtube.com/embed/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_YT_EMBED_HTML })]
    ];
    const { ctx, frame, errors } = await openBook(browser, 1440, 900, yt);
    try {
      // 첫 순간(h0000000001)만 임베드가 거절된다 — 대역 재생기가 onError 150 을 보낸다.
      await frame.evaluate(() => { window.__yt = window.__yt || {}; window.__yt.fail = ['h0000000001']; window.__yt.failCode = 150; });
      const read = () => frame.evaluate(() => ({
        open: document.getElementById('playback').classList.contains('open'),
        meta: document.getElementById('pbMeta').textContent,
        status: document.getElementById('pbStatus').textContent,
        players: (window.__yt && window.__yt.players || []).length,
        playerIsFrame: document.getElementById('pbPlayer')?.tagName === 'IFRAME',
        firstChipOff: document.querySelector('#pbChips .playback-chip')?.classList.contains('is-unavailable') === true,
        firstChipAria: document.querySelector('#pbChips .playback-chip')?.getAttribute('aria-disabled')
      }));
      const click = (id) => frame.evaluate((x) => document.getElementById(x).click(), id);
      await click('playAllBtn');
      await frame.waitForFunction(() => document.getElementById('playback').classList.contains('open'), null, { timeout: 20000 });
      // 거절을 받으면 안내를 남기고, 잠시 뒤 다음 순간(2 / 26)으로 넘어간다.
      await frame.waitForFunction(() => document.getElementById('pbStatus').textContent === '볼 수 없는 순간을 건너뛰었어요. 다음 순간으로 넘어갈게요.', null, { timeout: 10000 });
      await frame.waitForFunction(() => / · 2 \/ 26$/.test(document.getElementById('pbMeta').textContent), null, { timeout: 10000 });
      await frame.waitForFunction(() => document.getElementById('pbStatus').textContent === '지금 구간 재생 중이에요.', null, { timeout: 10000 });
      const after = await read();
      assert.equal(after.open, true, '이어 보기 창은 남는다');
      assert.match(after.meta, / · 2 \/ 26$/, '다음 순간(2 / 26)으로 넘어간다: ' + after.meta);
      assert.equal(after.players, 1, '재생기는 하나(대역)');
      assert.equal(after.playerIsFrame, true, '재생기 틀이 무대에 있다');
      assert.deepEqual([after.firstChipOff, after.firstChipAria], [true, 'true'], '거절된 첫 순간은 칩에서도 못 보는 순간으로 남는다');
      // 이전·다음·닫기 단추는 그대로 동작한다(잇단 누름을 막는 0.55초가 지난 뒤 누른다).
      await frame.waitForTimeout(700);
      await click('pbNext');
      await frame.waitForFunction(() => / · 3 \/ 26$/.test(document.getElementById('pbMeta').textContent), null, { timeout: 10000 });
      await click('pbPrev');
      await frame.waitForFunction(() => / · 2 \/ 26$/.test(document.getElementById('pbMeta').textContent), null, { timeout: 10000 });
      await click('pbClose');
      await frame.waitForFunction(() => !document.getElementById('playback').classList.contains('open'), null, { timeout: 10000 });
      assert.deepEqual(errors, [], '페이지 예외 없음');
    } finally {
      await ctx.close();
    }
  } finally {
    await browser.close();
  }
});

// #1632: 썸네일 위에는 조작부를 두지 않고 아래 줄에서 키보드로 재생한다.
test('#1632 영상 재생은 썸네일 아래 44px 조작 줄에만 있다(1440·390 × 밤·정원)', {
  skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 180000
}, async () => {
  if (skip) assert.fail(skip);
  const browser=await chromium.launch({headless:true});
  try {
    for(const [width,height] of [[1440,900],[390,844]]) for(const theme of ['night','garden']){
      const {ctx,page,frame,errors}=await openBook(browser,width,height,[],tree26(),theme);
      try {
        const measured=await frame.evaluate(()=>{
          const card=document.querySelector('.clipping.moment:has(.yt-play)');
          const poster=card?.querySelector('.yt-play');
          const btn=card?.querySelector('.media-links button.media-play-btn');
          const row=card?.querySelector('.media-links');
          if(!poster || !btn || !row)return null;
          const a=poster.getBoundingClientRect(),b=btn.getBoundingClientRect(),c=row.getBoundingClientRect();
          return {
            posterText:poster.textContent.trim(),
            overlays:poster.querySelectorAll('button,a,input,textarea,[role="button"]').length,
            thumbButton:poster.tagName,
            button:btn.tagName,buttonName:btn.getAttribute('aria-label'),
            text:btn.textContent.trim(),height:b.height,width:b.width,
            below:b.top>=a.bottom-.5 && c.top>=a.bottom-.5,
            lineContents:row.textContent.trim(),
            openInOverlay:card.querySelector('.yt-play [data-yt-expand]')!==null
          };
        });
        const label=width+'/'+theme;
        assert.ok(measured,label+' 영상 조작 요소');
        assert.equal(measured.posterText,'',label+' 썸네일 글자 0');
        assert.equal(measured.overlays,0,label+' 썸네일 단추 0');
        assert.equal(measured.thumbButton,'DIV',label+' 영상 그림은 조작 단추가 아니다');
        assert.equal(measured.button,'BUTTON',label+' 재생 전용 단추');
        assert.equal(measured.buttonName,'▶ 재생',label+' 화면 읽기 이름 유지');
        assert.ok(measured.height>=44 && measured.width>=44,label+' 44px 이상');
        assert.equal(measured.below,true,label+' 재생 단추가 썸네일 밖 아래에 있다');
        assert.equal(measured.openInOverlay,false,label+' 크게 보기 안 겹침');
        assert.match(measured.lineContents,/YouTube ↗.*▶ 재생.*크게 보기/,label+' 세 조작 순서');
        await frame.locator('.media-links button.media-play-btn').first().focus();
        assert.equal(await frame.evaluate(()=>document.activeElement?.classList.contains('media-play-btn')),true,label+' 키보드 초점');
        await page.keyboard.press('Enter');
        await frame.waitForSelector('iframe.yt-frame',{state:'attached',timeout:10000});
        assert.deepEqual(errors,[],label+' 화면 오류 없음');
      }finally{await ctx.close()}
    }
  }finally{await browser.close()}
});

// #1632: 한 장·두 장 책에서 앞뒤 다섯 장의 종이 넘김을 지키고, 움직임 줄이기는 즉시 전환한다.
test('#1632 책장 앞뒤 5회·마지막 종이 프레임·움직임 줄이기(1440·390 × 밤·정원)', {
  skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 240000
}, async () => {
  if(skip) assert.fail(skip);
  const browser=await chromium.launch({headless:true});
  try{
    for(const [width,height] of [[1440,900],[390,844]]) for(const theme of ['night','garden']){
      const tag=width+'/'+theme;
      const {ctx,page,frame,errors}=await openBook(browser,width,height,[],tree26(),theme);
      try{
        const state=()=>frame.evaluate(()=>window.__TRACK59__.getState());
        async function turn(direction,trace=false){
          const before=(await state()).page,goal=before+(direction==='next'?1:-1);
          if(trace){
            // #1920: 마지막 180도 종이 프레임은 끌어서 넘길 때 지킨다. 단추·키보드는 #1772 결정대로 같은 프레임에서 확정한다
            // (장 번호를 400ms 안에 바꾸려고) — 그래서 넓은 화면은 모서리를 끌어 넘기며 프레임을 모은다.
            const drag=width===1440;
            const sampling=frame.evaluate(async ({dir,drag})=>{
              const sheet=document.getElementById('flipSheet'),frames=[];
              if(!drag)document.getElementById(dir==='next'?'nextBtn':'prevBtn').click();
              let seen=false;
              for(let i=0;i<400;i++){
                await new Promise(requestAnimationFrame);
                const active=sheet.classList.contains('active'),phase=window.__TRACK59__.getState().machineState;
                if(active){frames.push(sheet.style.transform);seen=true;}
                if(phase==='IDLE' && seen)break;
              }
              return frames;
            },{dir:direction,drag});
            if(drag){
              const edge=await frame.locator(direction==='next'?'#nextEdge':'#prevEdge').boundingBox();
              assert.ok(edge,tag+' 넘김 모서리');
              const x=edge.x+edge.width/2,y=edge.y+edge.height/2,sign=direction==='next'?-1:1;
              await page.mouse.move(x,y);await page.mouse.down();
              for(let s=1;s<=12;s++)await page.mouse.move(x+sign*s*45,y,{steps:2});
              await page.mouse.up();
            }
            const samples=await sampling;
            if(width===1440){
              assert.ok(samples.length>=3,tag+' 종이 회전 중간 프레임');
              const finalAngle=direction==='next'?'rotateY(-180deg)':'rotateY(180deg)';
              assert.ok(samples.some(s=>s.includes(finalAngle)),tag+' 마지막 180도 종이 프레임 유지 '+direction);
            }
          }else await frame.evaluate(dir=>document.getElementById(dir==='next'?'nextBtn':'prevBtn').click(),direction);
          await frame.waitForFunction(goal=>{
            const s=window.__TRACK59__.getState();
            return s.page===goal && s.machineState==='IDLE' && !s.queued;
          },goal,{timeout:10000});
          assert.equal((await state()).page,goal,tag+' 장 번호 연속 '+direction);
        }
        for(let i=0;i<5;i++)await turn('next',i===0);
        for(let i=0;i<5;i++)await turn('prev',i===0);
        assert.equal((await state()).page,0,tag+' 앞뒤 5회 뒤 첫 장');
        assert.deepEqual(errors,[],tag+' 화면 예외 0');
      }finally{await ctx.close()}
      const reduced=await openBook(browser,width,height,[],tree26(),theme,true);
      try{
        const changed=await reduced.frame.evaluate(()=>{
          const old=window.__TRACK59__.getState().page;
          document.getElementById('nextBtn').click();
          const now=window.__TRACK59__.getState();
          const sheet=document.getElementById('flipSheet');
          return {old,now:now.page,idle:now.machineState==='IDLE',visible:sheet.classList.contains('active')};
        });
        assert.equal(changed.now,changed.old+1,tag+' 줄인 움직임에서 즉시 다음 장');
        assert.equal(changed.idle,true,tag+' 애니메이션 대기 0');
        assert.equal(changed.visible,false,tag+' 종이 회전 없음');
      }finally{await reduced.ctx.close()}
    }
  }finally{await browser.close()}
});

// #1920 17: 책 재생은 순간에 저장한 구간(시작·끝)을 쓴다. 주소에 t= 가 없어도 저장한 시작부터 돌고, 끝이 있으면 끝에서 멈춘다.
// '처음부터 보기'는 구간 재생기가 떠 있는 채로 누르는 단추라, 지금 재생기를 처음부터 도는 재생기로 바꿔야 한다(예전에는 무동작).
test('#1920 17 책 재생: 저장한 구간 시작·끝을 쓰고, 처음부터 보기로 바꾼다(1440·390 × 밤·정원)', {
  skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 240000
}, async () => {
  if (skip) assert.fail(skip);
  const ranged = () => {
    const tree = tree26();
    tree.moments = tree.moments.slice(0, 4);
    // 주소에는 시작 시각이 없다(t= 없음). 구간만 순간에 저장돼 있다.
    tree.moments[0].startSeconds = 42;
    tree.moments[0].endSeconds = 68;
    return tree;
  };
  const startOnly = () => {
    const tree = ranged();
    delete tree.moments[0].endSeconds;
    return tree;
  };
  const query = (src) => { try { return Object.fromEntries(new URL(src).searchParams); } catch { return {}; } };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const tag = width + '/' + theme;
      const {ctx, frame, errors} = await openBook(browser, width, height, [], ranged(), theme);
      try {
        const card = frame.locator('.clipping.moment[data-moment="m01"]').first();
        const play = card.locator('.media-links button.media-play-btn');
        assert.equal((await play.textContent()).trim(), '▶ 재생 · 시작 0:42', tag + ' 단추가 저장한 시작을 알린다');
        await play.click();
        const frameSrc = () => card.locator('iframe.yt-frame').getAttribute('src');
        await card.locator('iframe.yt-frame').waitFor({ state: 'attached', timeout: 10000 });
        const first = query(await frameSrc());
        assert.equal(first.start, '42', tag + ' 저장한 시작(42초)부터 재생한다 — ' + JSON.stringify(first));
        assert.equal(first.end, '68', tag + ' 저장한 끝(68초)에서 멈춘다 — ' + JSON.stringify(first));
        const fromStart = card.locator('[data-yt-from-start]');
        assert.equal(await fromStart.count(), 1, tag + ' 처음부터 보기 단추');
        await fromStart.click();
        await frame.waitForFunction(() => {
          const f = document.querySelector('.clipping.moment[data-moment="m01"] iframe.yt-frame');
          try { return !!f && new URL(f.src).searchParams.get('start') !== '42'; } catch { return false; }
        }, null, { timeout: 10000 });
        const again = query(await frameSrc());
        assert.ok(!again.start || again.start === '0', tag + ' 처음부터 보기는 0초부터 — ' + JSON.stringify(again));
        assert.equal(again.end, undefined, tag + ' 처음부터 보기는 끝 없이 — ' + JSON.stringify(again));
        assert.equal(await frame.locator('iframe.yt-frame').count(), 1, tag + ' 재생기는 하나뿐이다');
        assert.equal(await fromStart.count(), 0, tag + ' 처음부터 보기 단추는 쓰고 나면 걷힌다');
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
      const only = await openBook(browser, width, height, [], startOnly(), theme);
      try {
        const card = only.frame.locator('.clipping.moment[data-moment="m01"]').first();
        await card.locator('.media-links button.media-play-btn').click();
        await card.locator('iframe.yt-frame').waitFor({ state: 'attached', timeout: 10000 });
        const src = await card.locator('iframe.yt-frame').getAttribute('src');
        assert.equal(query(src).start, '42', tag + ' 끝 없이 시작만 저장해도 그 시작부터 — ' + src);
        assert.deepEqual(only.errors, [], tag + ' 화면 오류 없음(시작만)');
      } finally { await only.ctx.close(); }
    }
  } finally { await browser.close(); }
});

// #1920 5: 설정의 '페이지 넘김'이 책에 닿는다. 셸이 책이 뜰 때마다 보내는 값과 설정 단추가 보내는 값 둘 다를 실제 셸에서 본다.
// 예전에는 셸이 저장값을 'on'과 견줘 늘 'false'를 보내, 부드럽게를 골라도 책이 뜰 때마다 종이 넘김으로 돌아갔다.
test('#1920 5 페이지 넘김 설정이 책에 닿는다(1440·390 × 밤·정원)', {
  skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 240000
}, async () => {
  if (skip) assert.fail(skip);
  const { createTree: makeTree, addMoment: growTree } = await import('../public/v41/domain.mjs');
  const { serve: serveApp } = await import('./helpers/screen-audit.mjs');
  const { openHeaderSettings } = await import('./helpers/shell-states.mjs');
  const { ownerSelectionRoute } = await import('../public/v41/selection-location.mjs');
  let tree = makeTree({subject:'넘김',title:'넘김 시험',note:'',emotion:'설렘',date:'2026-11-01',url:''},'2026-11-01T00:00:00Z');
  for (let i = 2; i <= 6; i++) tree = growTree(tree, {title:'넘김 순간 ' + i,note:'',emotion:'설렘',date:'2026-11-0' + i,url:''}, tree.moments.at(-1).id, '2026-11-0' + i + 'T00:00:00Z');
  tree.openView = 'book';
  const app = await serveApp();
  const origin = 'http://127.0.0.1:' + app.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const tag = width + '/' + theme;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'no-preference' });
      try {
        await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); localStorage.setItem('lt41.pageTurn', 'smooth'); localStorage.setItem('lt41.tips.firstTree', '1'); } catch {} }, theme);
        await ctx.route('**/api/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/account', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, subject: '시험계정' }) }));
        await ctx.route('**/api/workspace**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [tree], prefs: { theme } }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-15T09:00:00.000Z' }) }));
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(String(e.message || e)));
        await page.goto(origin + '/v41/?account=1' + ownerSelectionRoute({ view: 'book', treeId: tree.id, momentId: tree.moments[0].id }), { waitUntil: 'load' });
        await waitForShownScreen(page, { path: 'track59-sketchbook' }, 15000);
        const bookFrame = () => page.frames().filter(f => /track59-sketchbook/.test(f.url())).at(-1);
        await page.waitForFunction(() => {
          const f = [...document.querySelectorAll('#view, #view-next')].find(x => !x.hidden && x.getClientRects().length > 0);
          try { return !!f?.contentWindow?.__TRACK59__?.getState && !!f.contentDocument.getElementById('nextBtn'); } catch { return false; }
        }, null, { timeout: 15000 });
        // 셸은 책이 뜰 때 넘김 값을 보내고 1.6초 뒤 날짜 표기를 한 번 더 보낸다 — 그 뒤에 넘긴다.
        await page.waitForTimeout(1900);
        // 넘김 하나의 모양: 부드럽게는 종이(#flipSheet)에 reduced(교차 페이드)가 붙고, 종이처럼은 붙지 않고 rotateY로 돈다.
        const turnKind = async () => {
          const frame = bookFrame();
          const kind = await frame.evaluate(async () => {
            const sheet = document.getElementById('flipSheet'), before = window.__TRACK59__.getState().page;
            const next = document.getElementById('nextBtn');
            if (next.disabled) document.getElementById('prevBtn').click(); else next.click();
            let seen = '';
            for (let i = 0; i < 60 && !seen; i++) {
              if (sheet.classList.contains('active')) seen = sheet.classList.contains('reduced') ? 'smooth' : 'paper';
              else await new Promise(requestAnimationFrame);
            }
            for (let i = 0; i < 120; i++) {
              const s = window.__TRACK59__.getState();
              if (s.page !== before && s.machineState === 'IDLE' && !s.queued) break;
              await new Promise(requestAnimationFrame);
            }
            return seen;
          });
          return kind;
        };
        assert.equal(await turnKind(), 'smooth', tag + ' 부드럽게로 저장해 둔 채 책을 열면 부드럽게 넘긴다(책이 뜰 때 셸이 보낸 값)');
        // 설정 창에서 종이처럼으로 바꾸면 열린 책이 다음 넘김부터 종이 넘김이다.
        for (const [value, expected] of [['paper', 'paper'], ['smooth', 'smooth']]) {
          await openHeaderSettings(page);
          await page.locator('#account-settings[open]').waitFor({ state: 'visible', timeout: 10000 });
          const choice = page.locator('[data-page-turn="' + value + '"]');
          // 페이지 넘김 줄이 든 설정 묶음(탭)을 먼저 고른다.
          const panelId = await choice.evaluate(el => el.closest('[role="tabpanel"]')?.id || '');
          if (panelId) await page.locator('#account-settings [role="tab"][aria-controls="' + panelId + '"]').click();
          // 화면 묶음의 '더 보기' 접힘 안에 있다 — 닫혀 있으면 펼친다.
          const fold = page.locator('#account-settings-screen-more');
          if (await fold.count() && !(await fold.evaluate(d => d.open))) await fold.locator(':scope > summary').click();
          await choice.scrollIntoViewIfNeeded();
          await choice.click();
          assert.equal(await choice.getAttribute('aria-checked'), 'true', tag + ' 설정 단추 ' + value);
          await page.keyboard.press('Escape');
          await page.locator('#account-settings').evaluate(d => new Promise(resolve => { if (!d.open) resolve(); else d.addEventListener('close', () => resolve(), { once: true }); }));
          await page.waitForTimeout(200);
          assert.equal(await turnKind(), expected, tag + ' 설정을 ' + value + '로 바꾼 뒤 넘김');
        }
        assert.deepEqual(errors, [], tag + ' 화면 오류 없음');
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(resolve => app.close(resolve));
  }
});


// #1920 남은 항목(#1930·#1943 7번): 영상 카드 + 긴 설명이 오른쪽 쪽을 넘쳐도 '→ 이어서' 단추가 보이는 글을 가리지 않고,
// 띄어쓰기 없는 긴 낱말 제목이 줄 안에서 꺾이며, 마지막 순간(오른쪽 쪽이 빈 쪽)의 상세가 쪽을 다시 그려도 남는다.
test('#1920 책: 단추가 글을 가리지 않고, 긴 낱말 제목은 꺾이고, 마지막 순간 상세는 다시 그려도 남는다(1440·1280·390 × 밤·정원)', {
  skip: skip || !REQUIRE ? skip || 'LT_BOOK_584_REQUIRE=1 일 때 실행' : false, timeout: 420000
}, async () => {
  if (skip) assert.fail(skip);
  const long4 = '처음 봤을 때보다 오래 머물러 보고 싶었던 무대였다. 노래가 끝난 뒤에도 한참 동안 가만히 앉아 있었고, 집에 오는 길에도 같은 곡을 계속 반복해서 들었다. 친구에게 보여 주고 싶어서 영상을 다시 찾아 저장해 두었다. 그날의 공기와 조명이 아직도 또렷하게 떠오른다.';
  const longWord = '아주아주아주아주긴띄어쓰기없는낱말이이어지면서화면폭을넘어가는경우로시작하는제목';
  const yt = (i) => 'https://www.youtube.com/watch?v=' + String.fromCharCode(97 + i).repeat(11);
  const build = () => {
    const moments = [];
    for (let i = 1; i <= 7; i++) {
      moments.push({ id: 'm' + String(i).padStart(2, '0'), parentId: i === 1 ? null : 'm' + String(i - 1).padStart(2, '0'), links: [], createdAt: '2026-11-01T00:00:00.000Z',
        title: i === 3 ? longWord : '순간 ' + i, note: i === 6 ? long4 : '짧은 메모 ' + i, emotion: '설렘', date: '2026.11.0' + i, relation: i > 1 ? '이어서' : '',
        url: [1, 2, 4, 6, 7].includes(i) ? yt(i) : '' });
    }
    const edges = moments.slice(1).map((m, i) => ({ id: 'e' + (i + 1), kind: 'parent', from: moments[i].id, to: m.id, reason: '' }));
    return { id: 'tree1', subject: '시험 사용자', title: '시험 트리', coverMomentId: '', inbox: false, moments, edges };
  };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [1280, 800], [390, 844]]) for (const theme of ['night', 'garden']) {
      const tag = width + '/' + theme;
      const ctxs = [];
      try {
        // 펼침면 앞으로 steps 번 넘긴 책을 연다(두 쪽: 0 = 01·02, 1 = 03·04, 2 = 05·06, 3 = 07). 한 장 보기는 steps 번째 순간이다.
        const open = async (steps, singleView = false, h = height) => {
          const tree = build();
          const o = await openBook(browser, width, h, [], tree, theme);
          ctxs.push(o.ctx);
          if (singleView && width >= 1280) { await o.frame.locator('#singleViewBtn').click(); await o.page.waitForTimeout(500); }
          for (let i = 0; i < steps; i++) await step(o.frame);
          await o.page.waitForTimeout(400);
          return o;
        };
        // (1) 영상 카드 + 긴 설명(m06)이 오른쪽 쪽에 있을 때 단추와 보이는 글이 겹치지 않는다(두 쪽 보기).
        if (width >= 1280) {
          const o = await open(2, false, Math.round(height * 0.8)); // 안내 줄·아래 링크가 붙는 실제 화면처럼 책 쪽이 낮은 크기
          // 순간을 고르면(상세를 열면) 그 순간의 '→ 이어서' 단추가 뜬다.
          await o.frame.evaluate(() => window.__TRACK59__.showDetail('m06'));
          await o.frame.waitForFunction(() => !document.getElementById('whyMargin')?.hidden, null, { timeout: 8000 }).catch(() => {});
          await o.page.waitForTimeout(400);
          const overlap = await o.frame.evaluate(() => {
            const r = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
            const ov = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
            const pill = [...document.querySelectorAll('.why-margin .story-action, .why-margin button')].find((e) => e.getClientRects().length);
            if (!pill) return { pill: false };
            let worst = 0, where = '';
            for (const t of document.querySelectorAll('.moment-note, .moment-heading, .moment-title-button, h3')) {
              if (!t.getClientRects().length) continue;
              const pc = t.closest('.page-content'); let b = r(t);
              if (pc) { const c = r(pc); b = [Math.max(b[0], c[0]), Math.max(b[1], c[1]), Math.min(b[2], c[2]), Math.min(b[3], c[3])]; }
              if (b[2] <= b[0] || b[3] <= b[1]) continue;
              const o2 = ov(r(pill), b); if (o2 > worst) { worst = o2; where = t.className || t.tagName; }
            }
            return { pill: true, worst, where, view: document.documentElement.dataset.bookView };
          });
          if (!overlap.pill) assert.fail(tag + ' pill missing: ' + (await o.frame.evaluate(() => document.getElementById('whyMargin')?.outerHTML.slice(0, 400) + ' | ' + document.getElementById('pageLabel')?.textContent)));
          assert.equal(overlap.pill, true, tag + ' 이어서 단추가 보인다');
          assert.equal(overlap.worst, 0, tag + ' 단추가 보이는 글을 가리지 않는다(겹침 ' + overlap.worst + ' · ' + overlap.where + ')');
        }
        // (2) 띄어쓰기 없는 긴 낱말 제목(m03)이 줄 안에서 꺾인다(한 장·두 장).
        for (const view of width >= 1280 ? ['double', 'single'] : ['single']) {
          const o = await open(view === 'single' ? 2 : 1, view === 'single');
          const title = await o.frame.evaluate(() => {
            const b = [...document.querySelectorAll('.moment-title-button')].find((e) => e.getClientRects().length && /아주아주/.test(e.textContent));
            return b ? { sw: b.scrollWidth, cw: b.clientWidth, sh: b.scrollHeight, ch: b.clientHeight } : null;
          });
          assert.ok(title, tag + ' ' + view + ' 긴 낱말 제목이 보인다');
          assert.ok(title.sw <= title.cw + 1, tag + ' ' + view + ' 제목이 가로로 잘리지 않는다(' + JSON.stringify(title) + ')');
        }
        // (3) 마지막 순간(m07, 오른쪽 쪽이 빈 쪽)의 상세는 쪽을 다시 그려도 남는다 — 셸이 날짜 표기를 한 번 더 보내는 경우를 흉내 낸다(두 쪽 보기).
        if (width >= 1280) {
          const o = await open(3);
          await o.frame.evaluate(() => window.__TRACK59__.showDetail('m07'));
          await o.frame.waitForFunction(() => !!document.querySelector('#rightPage .page-detail, #detailSide:not([hidden])'), null, { timeout: 8000 });
          for (const value of ['dash', 'dot']) {
            await o.page.evaluate((v) => document.querySelector('iframe').contentWindow.postMessage({ type: 'lt41-date-style', value: v }, location.origin), value);
            await o.page.waitForTimeout(500);
          }
          const kept = await o.frame.evaluate(() => !!document.querySelector('#rightPage .page-detail, #detailSide:not([hidden])'));
          assert.equal(kept, true, tag + ' 쪽을 다시 그려도 마지막 순간의 상세가 남는다');
        }
      } finally { for (const c of ctxs) await c.close(); }
    }
  } finally { await browser.close(); }
});

/* ── #791: 책·서재·보드에서 틱톡 썸네일 — 있으면 세로 칸을 채우고 없으면 링크 상자 ── */
const TT_THUMB_ID1 = '7300000000000000001';
const TT_THUMB_ID2 = '7300000000000000002';
const TT_THUMB_ID3 = '7300000000000000003';
function ttThumbTree() {
  const at = (day) => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
  let tree = createTree({
    subject: '시험 트리', title: '첫 틱톡 순간', note: '첫 메모', emotion: '설렘', date: '2026-11-01',
    url: 'https://www.tiktok.com/@artist/video/' + TT_THUMB_ID1,
    platform: 'tiktok', videoId: TT_THUMB_ID1, startSeconds: 3, endSeconds: 9,
    mediaMetadata: { title: '바다 산책', channel: '시험가수', thumbnail: 'https://p16-common-sign.tiktokcdn.com/cap1.jpg', vertical: true }
  }, at(1));
  let parent = tree.moments[0].id;
  tree = addMoment(tree, {
    title: '링크 틱톡 순간', note: '', emotion: '신남', date: '2026-11-02',
    url: 'https://www.tiktok.com/@artist/video/' + TT_THUMB_ID2, platform: 'tiktok', videoId: TT_THUMB_ID2
  }, parent, at(2));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, {
    title: '짧은 주소 틱톡', note: '', emotion: '감탄', date: '2026-11-03',
    url: 'https://vm.tiktok.com/ZM8abc/', platform: 'tiktok', videoId: TT_THUMB_ID3,
    mediaMetadata: { title: '짧은 주소 정보', channel: '시험가수', thumbnail: 'https://p16-common-sign.tiktokcdn.com/cap3.jpg', vertical: true }
  }, parent, at(3));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(3), moments: tree.moments.map((m) => ({ ...m, links: m.links || [] })) };
}
const TT_FAKE_PLAYER = '<!doctype html><html><head><meta charset="utf-8"><title>가짜 틱톡 재생기</title></head><body><p>가짜 재생기</p><script>' +
  "function send(t,v){parent.postMessage({'x-tiktok-player':true,type:t,value:v},'*');}" +
  "send('onPlayerReady',undefined);" +
  '</script></body></html>';

test('#791 책·서재·보드 틱톡 썸네일: 있으면 그림이 세로 칸을 채우고 없으면 링크 상자가 나온다', { skip, timeout: 180000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const tree = ttThumbTree();
  const byTitle = (title) => tree.moments.find((m) => m.title === title).id;
  const auditServer = await serveAudit({});
  const auditBase = 'http://127.0.0.1:' + auditServer.address().port;
  const openTtScreen = async (screen) => {
    const opened = await openShellState(browser, auditBase, { kind: 'member', screen, width: 1440, height: 900, theme: 'night', tree });
    await opened.ctx.route('**p16-common-sign.tiktokcdn.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: VERTICAL_PNG }));
    if (screen === 'book') await opened.ctx.route('https://www.tiktok.com/player/**', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: TT_FAKE_PLAYER }));
    await opened.page.reload({ waitUntil: 'load', timeout: 30000 });
    const vframe = await (await opened.page.locator('#view').elementHandle()).contentFrame();
    return { ...opened, frame: vframe };
  };
  try {
    // 책: 썸네일 있는 순간은 유튜브 쇼츠와 같은 세로 칸(그림이 칸을 채움)이고 제목·날짜가 카드에 있으며,
    // 없는 순간은 링크 상자다.
    {
      const { ctx, frame } = await openTtScreen('book');
      try {
        const card1 = frame.locator('.clipping[data-moment="' + byTitle('첫 틱톡 순간') + '"]').first();
        const box = card1.locator('.yt-play.is-tiktok-vertical');
        await box.waitFor({ state: 'visible', timeout: 15000 });
        await frame.waitForFunction((id) => {
          const el = document.querySelector('.clipping[data-moment="' + id + '"] .yt-play.is-tiktok-vertical img');
          return !!el && el.complete && el.naturalWidth > 0;
        }, byTitle('첫 틱톡 순간'), { timeout: 15000 });
        const fill = await frame.evaluate((id) => {
          const b = document.querySelector('.clipping[data-moment="' + id + '"] .yt-play.is-tiktok-vertical');
          const im = b?.querySelector('img');
          const br = b?.getBoundingClientRect(), ir = im?.getBoundingClientRect();
          return {
            ratio: br && br.width ? br.height / br.width : 0,
            fills: !!(br && ir && Math.abs(ir.width - br.width) <= 3 && Math.abs(ir.height - br.height) <= 3),
            fit: im ? getComputedStyle(im).objectFit : ''
          };
        }, byTitle('첫 틱톡 순간'));
        assert.ok(fill.ratio >= 1.6 && fill.ratio <= 1.95, '책 틱톡 칸은 세로 비율이다: ' + fill.ratio);
        assert.equal(fill.fills, true, '책 틱톡 썸네일이 세로 칸을 채운다');
        assert.equal(fill.fit, 'cover');
        assert.equal(await frame.locator('text=첫 틱톡 순간').first().isVisible(), true, '책 카드에 제목이 보인다');
        assert.equal(await frame.locator('text=2026. 11. 01').first().isVisible(), true, '책 카드에 날짜가 보인다');
        await card1.locator('[data-lt-tiktok-play-btn]').click();
        await card1.locator('iframe.yt-frame.is-vertical').waitFor({ state: 'visible', timeout: 15000 });
        assert.match(await card1.locator('iframe.yt-frame.is-vertical').getAttribute('src'), new RegExp('/player/v1/' + TT_THUMB_ID1), '책 틱톡 재생 틀 주소');
        const card2 = frame.locator('.clipping[data-moment="' + byTitle('링크 틱톡 순간') + '"]').first();
        assert.equal(await card2.locator('.lt-media[data-lt-tiktok="1"]').isVisible(), true, '썸네일 없는 틱톡은 링크 상자다');
        assert.match(await card2.locator('.lt-media[data-lt-tiktok="1"]').innerText(), /TikTok 링크/);
        assert.equal(await card2.locator('.lt-media-body img').count(), 0, '썸네일 없는 카드에는 그림이 없다');
      } finally {
        await ctx.close();
      }
    }
    // 서재·보드: 같은 기록의 썸네일이 그림으로 그려진다.
    for (const screen of ['shelf', 'board']) {
      const { ctx, frame } = await openTtScreen(screen);
      try {
        await frame.waitForTimeout(1500);
        await frame.waitForFunction(() => [...document.querySelectorAll('img')].some((img) => (img.currentSrc || img.src).includes('tiktokcdn') && img.complete && img.naturalWidth > 0), null, { timeout: 10000 });
        const info = await frame.evaluate(() => {
          const imgs = [...document.querySelectorAll('img')].filter((img) => (img.currentSrc || img.src).includes('tiktokcdn'));
          const medias = [...document.querySelectorAll('.lt-media[data-lt-tiktok="1"]')];
          const drawnMedia = medias.map((media) => {
            const mimg = media?.querySelector('.lt-tiktok-preview img, .lt-yt-preview img');
            const mr = mimg?.getBoundingClientRect();
            const fr = media?.querySelector('.lt-tiktok-preview, .lt-yt-preview')?.getBoundingClientRect();
            return {
              drawn: !!mimg && mimg.complete && mimg.naturalWidth > 0,
              fit: mimg ? getComputedStyle(mimg).objectFit : '',
              fills: !!(mr && fr && mr.width >= fr.width - 3 && mr.height >= fr.height - 3),
              iw: mr ? Math.round(mr.width) : 0, ih: mr ? Math.round(mr.height) : 0,
              fw: fr ? Math.round(fr.width) : 0, fh: fr ? Math.round(fr.height) : 0
            };
          }).filter((row) => row.drawn);
          return {
            drawn: imgs.filter((img) => img.complete && img.naturalWidth > 0).length,
            fit: drawnMedia[0]?.fit || '',
            fills: drawnMedia.some((row) => row.fills),
            hasLinkBox: medias.some((el) => el.textContent.includes('TikTok 링크')),
            dbg: drawnMedia
          };
        });
        assert.ok(info.drawn >= 1, screen + ' 틱톡 썸네일 그림이 그려진다: ' + JSON.stringify(info));
        if (screen === 'board') {
          assert.equal(info.fit, 'cover', '보드 틱톡 그림은 칸을 채운다(object-fit)');
          assert.equal(info.fills, true, '보드 틱톡 그림이 틀을 채운다: ' + JSON.stringify(info));
          assert.equal(info.hasLinkBox, true, '보드에서 썸네일 없는 틱톡은 링크 상자다');
        }
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await closeAll(() => browser.close());
    auditServer.closeAllConnections?.();
    await new Promise((resolve) => auditServer.close(resolve));
  }
});

// #791 후속: 보드 첫 틱톡 카드의 '첫 순간' 글자가 썸네일 위에 겹치지 않고, 상세 판의 틱톡 썸네일은 세로 칸(가운데 정렬)이다.
test('#791 보드 첫 카드 첫 순간 문구와 상세 판 세로 틱톡 칸(1440·390 × 밤·정원)', { skip, timeout: 240000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  // 실제 저장 순간처럼 세로 실측값 없이 썸네일만 있는 모양으로 잰다(세로 칸은 틱톡 종류 자체로 정해진다).
  const baseTree = ttThumbTree();
  const tree = { ...baseTree, moments: baseTree.moments.map((m) => ({ ...m, mediaMetadata: m.mediaMetadata ? { ...m.mediaMetadata, vertical: undefined } : m.mediaMetadata })) };
  const byTitle = (title) => tree.moments.find((m) => m.title === title).id;
  const auditServer = await serveAudit({});
  const auditBase = 'http://127.0.0.1:' + auditServer.address().port;
  try {
    for (const theme of ['night', 'garden']) for (const width of [1440, 390]) {
      const label = width + ' ' + theme;
      const opened = await openShellState(browser, auditBase, { kind: 'member', screen: 'board', width, height: width === 390 ? 844 : 900, theme, tree });
      await opened.ctx.route('**p16-common-sign.tiktokcdn.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: VERTICAL_PNG }));
      await opened.page.reload({ waitUntil: 'load', timeout: 30000 });
      const frame = await (await opened.page.locator('#view').elementHandle()).contentFrame();
      try {
        const firstId = byTitle('첫 틱톡 순간');
        await frame.waitForFunction((id) => {
          const img = document.querySelector('.card[data-id="' + id + '"] .lt-tiktok-preview img');
          return !!img && img.complete && img.naturalWidth > 0;
        }, firstId, { timeout: 15000 });
        const tagInfo = await frame.evaluate((id) => {
          const card = document.querySelector('.card[data-id="' + id + '"]');
          const tag = card?.querySelector('.firstTag');
          const thumb = card?.querySelector('.lt-tiktok-preview')?.getBoundingClientRect();
          const tr = tag?.getBoundingClientRect();
          const overlap = !!(tag && thumb && tr.width > 0 && tr.height > 0 && tr.left < thumb.right && tr.right > thumb.left && tr.top < thumb.bottom && tr.bottom > thumb.top);
          return { display: tag ? getComputedStyle(tag).display : 'missing', overlap };
        }, firstId);
        assert.equal(tagInfo.display, 'none', label + ' 틱톡 썸네일 카드에서는 첫 순간 문구가 보이지 않는다: ' + JSON.stringify(tagInfo));
        assert.equal(tagInfo.overlap, false, label + ' 첫 순간 문구가 썸네일과 겹치지 않는다');
        await frame.evaluate((id) => document.querySelector('.card[data-id="' + id + '"]').click(), firstId);
        await frame.locator('.detailPlayer .lt-tiktok-preview').waitFor({ state: 'visible', timeout: 15000 });
        const cell = await frame.evaluate(() => {
          const prev = document.querySelector('.detailPlayer .lt-tiktok-preview');
          const body = document.querySelector('.detailPlayer .lt-media-body');
          const pr = prev?.getBoundingClientRect(), br = body?.getBoundingClientRect();
          return {
            ratio: pr && pr.width ? pr.height / pr.width : 0,
            h: pr?.height || 0, w: pr?.width || 0,
            leftGap: pr && br ? pr.left - br.left : null,
            rightGap: pr && br ? br.right - pr.right : null
          };
        });
        assert.ok(cell.ratio >= 1.6 && cell.ratio <= 1.95, label + ' 상세 판 틱톡 칸은 세로 비율이다: ' + JSON.stringify(cell));
        assert.ok(cell.leftGap >= 8 && cell.rightGap >= 8, label + ' 상세 판 틱톡 칸은 가운데 정렬되어 양옆 여백이 있다: ' + JSON.stringify(cell));
      } finally {
        await opened.ctx.close();
      }
    }
  } finally {
    await closeAll(() => browser.close());
    auditServer.closeAllConnections?.();
    await new Promise((resolve) => auditServer.close(resolve));
  }
});
