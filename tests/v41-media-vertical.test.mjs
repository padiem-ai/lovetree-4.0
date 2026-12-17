import { MSG } from '../public/v41/frame-messages.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync, existsSync, mkdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {closeAll} from './helpers/close-all.mjs';
import {embedUrl} from '../public/v41/book-usability.mjs';
import {serve} from './helpers/screen-audit.mjs';
import {parseMomentLink} from '../src/media.js';
import '../public/v41/youtube-id.mjs'; // #1060: 정본이 모듈 로드 뒤 globalThis.LTYouTubeId 에 등록한 값을 vm 에도 넣는다.
import '../public/v41/html-escape.mjs'; // A-15: 글자 막기 정본을 vm 에도 넣는다.
// media-preview.js 는 클래식 스크립트(IIFE)라 vm 으로 읽어 window.LTMedia 를 본다(기존 시험과 같은 방법).
const scope={ LT41_MSG: MSG,window:{},URL,URLSearchParams,LTYouTubeId:globalThis.LTYouTubeId,LTEscapeHtml:globalThis.LTEscapeHtml};vm.runInNewContext(readFileSync(new URL('../public/v41/media-rules.js',import.meta.url),'utf8'),scope);
vm.runInNewContext(readFileSync(new URL('../public/v41/media-preview.js',import.meta.url),'utf8'),scope);const media=scope.window.LTMedia;
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const SHORTS='https://www.youtube.com/shorts/9NXOCr-T8LU';
const WATCH='https://www.youtube.com/watch?v=abc123DEF45';
const OWNER={source:'server',owned:true};

test('#393 세로 판정 한 벌: /shorts/ 주소는 세로, 그 밖의 YouTube 형태는 가로',()=>{
 const rows=[
  [SHORTS,true],[SHORTS+'?t=30',true],['https://youtube.com/shorts/abc123DEF45',true],['https://m.youtube.com/shorts/abc123DEF45',true],
  [WATCH,false],['https://youtu.be/abc123DEF45',false],['https://youtube.com/live/abc123DEF45',false],['https://youtube.com/embed/abc123DEF45',false],
  ['https://example.test/a.mp4',false],['https://example.test/a.png',false],['https://example.test/notes',false],['',false]];
 for(const [url,want] of rows)assert.equal(media.verticalVideo(url),want,url);
 // 주소 판정은 src/media.js 파서와 같다(파서 동기화).
 for(const url of [SHORTS,WATCH])assert.equal(media.describe(url).vertical,parseMomentLink(url).vertical,url);
});

test('#393 세로 판정: 영상 정보의 가로세로(세로가 더 길면 세로)도 같은 함수로',()=>{
 assert.equal(media.verticalVideo(WATCH,{width:1080,height:1920}),true,'세로 비율 정보 → 세로 틀');
 assert.equal(media.verticalVideo(WATCH,{width:1920,height:1080}),false,'가로 비율 정보 → 가로 틀');
 assert.equal(media.verticalVideo(WATCH,{width:0,height:0}),false,'0 값은 판정에 쓰지 않는다');
 assert.equal(media.verticalVideo(WATCH,null),false);
 assert.equal(media.verticalVideo('https://example.test/a.mp4',{width:1080,height:1920}),false,'YouTube 가 아니면 주소·정보 모두 세로 아님');
});

test('#393 썸네일 주소 한 벌: 세로는 원본 비율(oardefault·잘림 없음), 가로는 hqdefault',()=>{
 assert.equal(media.youtubeThumbUrl('abc123DEF45',true),'https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg');
 assert.equal(media.youtubeThumbUrl('abc123DEF45',false),'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg');
 assert.equal(media.describe(SHORTS).loadUrl,'https://i.ytimg.com/vi/9NXOCr-T8LU/oardefault.jpg');
 assert.equal(media.describe(WATCH).loadUrl,'https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg');
});

test('#393 세로 영상 마크업: 세로 틀 표시·원본 비율 썸네일·hqdefault/mqdefault 물러남·크게 보기 단추',()=>{
 const html=media.markup(SHORTS,'세로 영상',null,'m1',OWNER);
 assert.match(html,/data-lt-vertical="1"/);
 assert.match(html,/src="https:\/\/i\.ytimg\.com\/vi\/9NXOCr-T8LU\/oardefault\.jpg"/);
 assert.match(html,/data-lt-candidates="[^"]*oardefault\.jpg[^"]*hqdefault\.jpg[^"]*mqdefault\.jpg[^"]*"/);
 assert.match(html,/data-lt-expand/);
 assert.match(html,/크게 보기/);
 // 누르기 전에는 iframe·autoplay 가 없다(기존 규칙 그대로).
 assert.doesNotMatch(html,/<iframe/i);
 assert.doesNotMatch(html,/autoplay/);
 assert.match(html,/referrerpolicy="no-referrer"/);
});

test('#393 가로 영상 마크업: 가로 틀 유지·잘림 없는 썸네일·크게 보기 단추',()=>{
 const html=media.markup(WATCH,'가로 영상',null,'m1',OWNER);
 assert.doesNotMatch(html,/data-lt-vertical/);
 assert.match(html,/src="https:\/\/i\.ytimg\.com\/vi\/abc123DEF45\/hqdefault\.jpg"/);
 assert.match(html,/data-lt-expand/);
 // 세로 비율 정보가 붙은 watch 주소도 세로 틀 + 원본 비율 썸네일(물러남 포함).
 const meta=media.markup(WATCH,'세로 정보', {width:1080,height:1920},'m1',OWNER);
 assert.match(meta,/data-lt-vertical="1"/);
 assert.match(meta,/oardefault\.jpg/);
 assert.match(meta,/data-lt-candidates="[^"]*hqdefault\.jpg[^"]*mqdefault\.jpg/);
});

test('#261210 후속: 가로 영상에 저장된 oardefault 썸네일은 첫 화면 후보에서 hqdefault로 바뀐다',()=>{
 const saved='https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg';
 const html=media.markup(WATCH,'가로 저장',{thumbnail:saved},'m1',OWNER);
 assert.match(html,/src="https:\/\/i\.ytimg\.com\/vi\/abc123DEF45\/hqdefault\.jpg"/,'저장 주소가 아니라 hqdefault가 먼저다');
 assert.doesNotMatch(html,/oardefault\.jpg/,'가로 후보·마크업에 oardefault가 없다');
 const vert=media.markup(WATCH,'세로 저장',{thumbnail:saved,width:1080,height:1920},'m1',OWNER);
 assert.match(vert,/src="https:\/\/i\.ytimg\.com\/vi\/abc123DEF45\/oardefault\.jpg"/,'세로면 oardefault가 먼저다');
});

test('#393 공유·예시·로그아웃: 누르기 전 외부 요청 0 그대로 — 크게 보기는 눌렀을 때만 연다',()=>{
 for(const ctx of [{source:'share',owned:true},{source:'example',owned:true},{source:'server',owned:false},undefined]){
  const html=media.markup(SHORTS,'제목',null,'m1',ctx);
  assert.doesNotMatch(html,/<img|<iframe/i,'ctx='+JSON.stringify(ctx));
  assert.doesNotMatch(html,/i\.ytimg\.com/,'ctx='+JSON.stringify(ctx));
  assert.match(html,/data-lt-load/);
  assert.match(html,/data-lt-expand/,'크게 보기 단추는 있어도 눌렀을 때만 요청한다');
 }
 // 사진·일반 링크에는 크게 보기 단추를 붙이지 않는다(영상 전용).
 assert.doesNotMatch(media.markup('https://example.test/a.png','사진',null,'m1',OWNER),/data-lt-expand/);
 assert.doesNotMatch(media.markup('https://example.test/notes','링크',null,'m1',OWNER),/data-lt-expand/);
 assert.doesNotMatch(media.markup('javascript:alert(1)','x',null,'m1',OWNER),/data-lt-expand/);
});

/* ── 이슈 952: 소스 글자 검사(크게 보기·기억책·궤도·공통 CSS)를 동작 검사로 바꾼 자리 ──
   글자로 고정하던 연결·CSS 규칙은 실제 화면(크롬)에서 잰다. 판정 기준은 느슨해지지 않았다 —
   세로 틀 9:16·가로 16:9·크게 보기 닫힘·초점 복귀·재생 주소 한 벌을 결과로 확인한다. */
let chromium952 = null;
let skip952 = false;
try {
  ({ chromium: chromium952 } = await import('playwright'));
  if (!existsSync(chromium952.executablePath())) skip952 = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip952 = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}

// 미디어 조각만 담는 최소 호스트: media-preview.js와 공통 CSS(identity.css)를 실제로 읽는다.
const MEDIA_HOST = '<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/v41/identity.css"></head>' +
  '<body data-record-source="server" data-member="in"><script src="/v41/html-escape.js"></script><script type="module" src="/v41/youtube-id.mjs"></script><script src="/v41/media-rules.js"></script><script src="/v41/media-preview.js"></script><div id="host"></div></body></html>';
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

let server952, base952;
test.before(async () => { server952 = await serve({ '/host-media-952': MEDIA_HOST }); base952 = `http://127.0.0.1:${server952.address().port}`; });
test.after(() => new Promise((ok) => server952.close(ok)));

async function mediaPage952(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const outside = (u) => { try { return /(^|\.)?(ytimg\.com|youtube\.com|youtube-nocookie\.com|googlevideo\.com)$/.test(new URL(u).hostname); } catch { return false; } };
  await page.route(outside, (route) => route.abort());
  await page.route('**/api/youtube/oembed*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"videoId":"x","title":"영상","authorName":"채널","thumbnailUrl":""}' }));
  await page.route('**://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PIXEL }));
  await page.goto(`${base952}/host-media-952`, { waitUntil: 'load' });
  return { ctx, page };
}

const RATIO = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return el ? getComputedStyle(el).aspectRatio : null; })()`;

test('952 실행: 세로 영상 틀은 화면에서 9:16, 가로는 16:9다(미리보기·재생 틀 둘 다)', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    const { ctx, page } = await mediaPage952(browser);
    try {
      await page.evaluate((urls) => {
        document.getElementById('host').innerHTML =
          LTMedia.markup(urls.shorts, '세로 영상', null, 'm1', { source: 'server', owned: true }) +
          LTMedia.markup(urls.watch, '가로 영상', null, 'm2', { source: 'server', owned: true });
      }, { shorts: SHORTS, watch: WATCH });
      assert.equal(await page.evaluate(RATIO('.lt-media[data-lt-vertical="1"] .lt-yt-preview')), '9 / 16', '세로 미리보기 틀');
       // #1635: 재생·크게 보기 둘 다 그림 바깥 아래 줄에 있고 서로 가리지 않는다.
       const controls=await page.evaluate(()=>[...document.querySelectorAll('.lt-media')].map(root=>{
         const poster=root.querySelector('.lt-yt-preview');
         const play=root.querySelector('.lt-media-toolbar [data-lt-play]');
         const expand=root.querySelector('.lt-media-toolbar [data-lt-expand]');
         if(!poster||!play||!expand)return null;
         const p=poster.getBoundingClientRect(),a=play.getBoundingClientRect(),b=expand.getBoundingClientRect();
         const overlap=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
         return {posterButtons:poster.querySelectorAll('button,a,[role="button"]').length,
           posterText:poster.innerText.trim(),below:a.top>=p.bottom-.5,
           playW:a.width,playH:a.height,expandW:b.width,expandH:b.height,overlap};
       }));
       assert.equal(controls.length,2,'가로·세로 미리보기 둘');
       for(const c of controls){
         assert.ok(c,'미리보기 아래 줄에 두 단추가 모두 있음');
         assert.equal(c.posterButtons,0,'썸네일 위 단추 0');
         assert.equal(c.posterText,'','썸네일 위 재생 글자 0');
         assert.equal(c.below,true,'재생 단추는 썸네일 아래');
         assert.ok(c.playW>=44&&c.playH>=44,'재생 단추 44px');
         assert.ok(c.expandW>=44&&c.expandH>=44,'크게 보기 단추 44px');
         assert.equal(c.overlap,0,'재생·크게 보기 겹침 0');
       }
      // 그 자리 재생: 누른 뒤 만들어지는 재생 틀도 같은 판정을 따르고, 재생 주소는 embedUrl 한 벌에서 온다.
      await page.evaluate(() => document.querySelector('.lt-media[data-lt-moment-id="m2"] [data-lt-play]')?.click());
      await page.waitForSelector('.lt-media[data-lt-moment-id="m2"] .lt-yt-frame', { timeout: 10000 });
      assert.equal(await page.evaluate(RATIO('.lt-media[data-lt-moment-id="m2"] .lt-yt-frame')), '16 / 9', '가로 재생 틀');
      const playSrc = await page.evaluate(() => document.querySelector('.lt-media[data-lt-moment-id="m2"] .lt-yt-frame')?.getAttribute('src'));
      assert.equal(playSrc, embedUrl('abc123DEF45', 0, 'ko'), '재생 주소는 book-usability 의 embedUrl 한 벌');
      await page.evaluate(() => document.querySelector('.lt-media[data-lt-moment-id="m1"] [data-lt-play]')?.click());
      await page.waitForSelector('.lt-media[data-lt-moment-id="m1"] .lt-yt-frame', { timeout: 10000 });
      assert.equal(await page.evaluate(RATIO('.lt-media[data-lt-moment-id="m1"] .lt-yt-frame')), '9 / 16', '세로 재생 틀');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('952 실행: 크게 보기는 눌렀을 때 열고, Esc로 닫으며, 초점이 단추로 돌아온다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    const { ctx, page } = await mediaPage952(browser);
    try {
      await page.evaluate((urls) => {
        document.getElementById('host').innerHTML =
          LTMedia.markup(urls.shorts, '세로 영상', null, 'm1', { source: 'server', owned: true }) +
          LTMedia.markup(urls.watch, '가로 영상', null, 'm2', { source: 'server', owned: true });
      }, { shorts: SHORTS, watch: WATCH });
      // 세로: 창이 세로 틀(9:16)로 열린다.
      await page.evaluate(() => { const b = document.querySelector('.lt-media[data-lt-moment-id="m1"] [data-lt-expand]'); b.focus(); b.click(); });
      await page.waitForSelector('.lt-lightbox iframe.lt-lightbox-media', { timeout: 10000 });
      const opened = await page.evaluate(() => ({
        vertical: document.querySelector('.lt-lightbox').classList.contains('lt-lightbox-vertical'),
        src: document.querySelector('.lt-lightbox iframe.lt-lightbox-media')?.getAttribute('src'),
        ratio: getComputedStyle(document.querySelector('.lt-lightbox iframe.lt-lightbox-media')).aspectRatio
      }));
      assert.equal(opened.vertical, true, '세로 영상의 크게 보기 창');
      assert.equal(opened.src, embedUrl('9NXOCr-T8LU', 0, 'ko'), '크게 보기 재생 주소도 embedUrl 한 벌');
      assert.equal(opened.ratio, '9 / 16', '크게 보기 세로 틀');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.lt-lightbox'), null, { timeout: 5000 });
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.ltExpand !== undefined), true, '닫으면 초점이 크게 보기 단추로 돌아온다');
      // 가로: 같은 창이 16:9로 열린다.
      await page.evaluate(() => { const b = document.querySelector('.lt-media[data-lt-moment-id="m2"] [data-lt-expand]'); b.focus(); b.click(); });
      await page.waitForSelector('.lt-lightbox iframe.lt-lightbox-media', { timeout: 10000 });
      assert.equal(await page.evaluate(RATIO('.lt-lightbox iframe.lt-lightbox-media')), '16 / 9', '크게 보기 가로 틀');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.lt-lightbox'), null, { timeout: 5000 });
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('#1038: 저장된 세로값은 주소 판정보다 먼저 본다(가로 주소의 세로 쇼츠 포함)', async () => {
  const { isVerticalMoment } = await import('../public/v41/youtube-id.mjs');
  const watch = { url: WATCH, mediaMetadata: { vertical: true, width: 1080, height: 1920 } };
  assert.equal(isVerticalMoment(watch), true, 'watch 주소여도 저장값이 세로면 세로');
  assert.equal(isVerticalMoment({ url: SHORTS, mediaMetadata: { vertical: false } }), false, '저장값이 가로면 주소보다 우선');
  assert.equal(isVerticalMoment({ url: WATCH, mediaMetadata: { width: 1080, height: 1920 } }), true, '저장된 크기로도 판정');
  assert.equal(isVerticalMoment({ url: WATCH }), false, '저장값이 없으면 옛 주소 판정');
  assert.equal(media.verticalVideo(WATCH, { vertical: true }), true, '화면 판정도 저장값 우선');
  assert.equal(media.verticalVideo(WATCH, { vertical: false }), false);
  assert.equal(media.verticalVideo(SHORTS, { vertical: false }), false);
});

test('#1038 실행: watch 쇼츠를 저장값으로 다시 열면 처음부터 세로 칸, 실측으로 바뀜 0회', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    const { ctx, page } = await mediaPage952(browser);
    try {
      const result = await page.evaluate(async (url) => {
        const saved = { vertical: true, width: 1080, height: 1920 };
        // 책이 저장값으로 그리는 것과 같은 순서: 판정 → 칸 클래스 → 실측 호출.
        const vertical = LTMedia.verticalVideo(url, saved);
        const host = document.getElementById('host');
        host.innerHTML = '<div class="clipping moment" data-moment="m1"><button class="yt-play' + (vertical ? ' is-vertical' : '') + '" data-yt-play="abc123DEF45" data-yt-vertical="' + (vertical ? '1' : '0') + '"></button></div>';
        const el = host.querySelector('.yt-play');
        const first = { vertical, cls: el.className, attr: el.dataset.ytVertical };
        let changes = 0;
        new MutationObserver(() => { changes++; }).observe(el, { attributes: true, attributeFilter: ['class', 'data-yt-vertical'] });
        window.LTDEMO = { moments: [{ id: 'm1', url, mediaMetadata: saved }] };
        LTMedia.upgradeVerticals(document);
        await new Promise(r => setTimeout(r, 400));
        return { first, changes, after: { cls: el.className, attr: el.dataset.ytVertical } };
      }, WATCH);
      assert.equal(result.first.vertical, true, '저장값이 주소보다 먼저다');
      assert.match(result.first.cls, /is-vertical/, '첫 그림부터 세로 칸');
      assert.equal(result.first.attr, '1', '세로 표도 처음부터 있다');
      assert.equal(result.changes, 0, '가로 → 세로로 바뀐 횟수 0');
      assert.deepEqual(result.after, { cls: result.first.cls, attr: result.first.attr }, '실측 뒤에도 칸이 그대로다');
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});

test('#261210 실측: 서버 판정으로 가로 영상 oardefault 404 없이 가로 판정한다', { skip: skip952 || undefined }, async () => {
  const browser = await chromium952.launch();
  try {
    const { ctx, page } = await mediaPage952(browser);
    try {
      const consoleErrors = [];
      let thumbHits = 0;
      page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
      await page.route('**/api/public/youtube-thumb/abc123DEF45', (route) => {
        thumbHits += 1;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ videoId: 'abc123DEF45', missing: true }) });
      });
      const result = await page.evaluate(async (url) => {
        const host = document.getElementById('host');
        host.innerHTML = '<div class="clipping moment" data-moment="m1"><button class="yt-play" data-yt-play="abc123DEF45" data-yt-vertical="0"></button></div>';
        const el = host.querySelector('.yt-play');
        window.LTDEMO = { moments: [{ id: 'm1', url }] };
        LTMedia.upgradeVerticals(document);
        await new Promise(r => setTimeout(r, 800));
        return { vertical: el.dataset.ytVertical, cls: el.className };
      }, WATCH);
      assert.equal(result.vertical, '0', '서버가 없음으로 답하면 가로로 판정한다');
      assert.doesNotMatch(result.cls, /is-vertical/, '가로 칸 그대로다');
      assert.ok(thumbHits >= 1, '서버 실측 경로를 불렀다');
      assert.deepEqual(consoleErrors.filter(t => /Failed to load resource/.test(t)), [], '실측 404가 콘솔 오류로 남지 않는다: ' + consoleErrors.join(' | '));
    } finally { await ctx.close(); }
  } finally { await browser.close(); }
});
// #2814: 원본 전체 재생 화면(공용 크게 보기)의 재생바 아래 줄 순간 위치 — 실제 크롬으로 동작·배치를 잰다.
let chromiumMarkers = null;
let skipMarkers = false;
try {
  ({ chromium: chromiumMarkers } = await import('playwright'));
  if (!existsSync(chromiumMarkers.executablePath())) skipMarkers = 'Playwright Chromium이 없어 #2814 화면 시험을 건너뜀';
} catch { skipMarkers = 'playwright 패키지가 없어 #2814 화면 시험을 건너뜀'; }

const MARKER_YT_ID = 'abc123DEF45';
const MARKER_YT_URL = 'https://www.youtube.com/watch?v=' + MARKER_YT_ID;
const MARKER_PLAYER = `<!doctype html><html><body><script>
window.__msgs=[];
addEventListener('message',e=>{let d=e.data;try{if(typeof d==='string')d=JSON.parse(d)}catch{};window.__msgs.push(d)});
</script></body></html>`;
const MARKER_HOST = `<!doctype html><html lang="ko" data-v41-screen="book" data-lt-theme="night"><head><meta charset="utf-8"><link rel="stylesheet" href="/v41/identity.css"><link rel="stylesheet" href="/v41/views/board/board-extra.css"></head>` +
  `<body data-record-source="server" data-member="in"><script src="/v41/html-escape.js"></script><script src="/v41/youtube-id.js"></script><script src="/v41/media-rules.js"></script><script src="/v41/media-preview.js"></script><div id="host"></div></body></html>`;

let markerBase = '';

async function markerPage(browser, { width = 1280, height = 900, theme = 'night', lang = 'ko' } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const external = /^https?:\/\/(?:[^/]+\.)?(?:youtube\.com|youtube-nocookie\.com|ytimg\.com|googlevideo\.com)(?::\d+)?\//;
  await page.route(url => external.test(String(url)), route => {
    const target = route.request().url();
    if (/\/embed\//.test(target)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: MARKER_PLAYER });
    return route.abort();
  });
  await page.route('**/api/youtube/oembed*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '시험 영상', authorName: '시험' }) }));
  await page.goto(markerBase + '/marker-host.html' + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LTMedia?.openLightbox);
  await page.evaluate(theme => { document.documentElement.dataset.ltTheme = theme; }, theme);
  return { ctx, page };
}

async function setMarkerMoments(page, moments, { source = 'server', visitReadOnly = false } = {}) {
  await page.evaluate(({ moments, source, visitReadOnly }) => {
    if (source === 'share') {
      window.LT41 = { source: 'share', shareId: 's'.repeat(24), tree: { id: 't1', title: '공개 트리', moments }, visitReadOnly: false };
      window.LTDEMO = { source: 'share', moments, readOnly: true, visitReadOnly: false };
    } else {
      window.LT41 = { source: 'server', writable: !visitReadOnly, tree: { id: 't1', title: visitReadOnly ? '남의 트리' : '내 트리', moments }, visitReadOnly };
      window.LTDEMO = { source: 'server', writable: !visitReadOnly, moments, readOnly: visitReadOnly, visitReadOnly };
    }
  }, { moments, source, visitReadOnly });
}

async function markerFrame(page) {
  const started = Date.now();
  while (Date.now() - started < 10000) {
    const frame = page.frames().find(f => /\/embed\//.test(f.url()));
    if (frame) return frame;
    await page.waitForTimeout(50);
  }
  throw new Error('가짜 유튜브 재생기 프레임을 찾지 못했다');
}

async function closeMarkerLightbox(page) {
  await page.evaluate(() => window.LTMedia.closeLightbox());
  await page.waitForFunction(() => !document.querySelector('.lt-lightbox'));
}

async function markerCommands(page) {
  const frame = await markerFrame(page);
  return frame.evaluate(() => (window.__msgs || []).filter(m => m && m.event === 'command'));
}

async function sendPlayerTime(page, time) {
  const frame = await markerFrame(page);
  await frame.evaluate(t => parent.postMessage(JSON.stringify({ event: 'infoDelivery', info: { currentTime: t, playerState: 1 } }), '*'), time);
}

test('#2814 원본 크게 보기: 순간 0·1·여러 개·구간 겹침·누르면 이동·현재 구간 강조·비공개 제외·키보드 초점', { skip: skipMarkers || undefined, timeout: 180000 }, async () => {
  if (skipMarkers) assert.fail(skipMarkers);
  const browser = await chromiumMarkers.launch({ headless: true });
  const server = await serve({ '/marker-host.html': MARKER_HOST });
  markerBase = 'http://127.0.0.1:' + server.address().port;
  try {
    const { ctx, page } = await markerPage(browser);
    try {
      // 0개 — 아무 표시도 생기지 않는다.
      await setMarkerMoments(page, []);
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForSelector('.lt-lightbox iframe');
      await page.waitForTimeout(120);
      assert.equal(await page.locator('.lt-moment-marker').count(), 0, '순간 0개면 구간 표시 0');
      assert.equal(await page.locator('.lt-lightbox.has-markers').count(), 0);
      await closeMarkerLightbox(page);

      // 1개 — 표시·읽기 이름·키보드 Enter로 이동.
      const one = [{ id: 'm1', title: '첫 장면', url: MARKER_YT_URL, startSeconds: 15, endSeconds: 30 }];
      await setMarkerMoments(page, one);
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForSelector('.lt-moment-marker');
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 1);
      const single = page.locator('.lt-moment-marker').first();
      assert.match(await single.getAttribute('aria-label'), /첫 장면/, '읽기 이름에 제목');
      assert.match(await single.getAttribute('aria-label'), /0:15–0:30/, '읽기 이름에 구간');
      assert.match(await single.innerText(), /0:15–0:30/);
      await single.focus();
      assert.equal(await single.evaluate(el => document.activeElement === el), true, '키보드 초점');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(120);
      let cmds = await markerCommands(page);
      assert.ok(cmds.some(c => c.func === 'seekTo' && Array.isArray(c.args) && c.args[0] === 15 && c.args[1] === true), 'Enter로 구간 시작(15초) 이동 명령: ' + JSON.stringify(cmds));
      assert.ok(cmds.some(c => c.func === 'playVideo'), 'Enter로 재생 명령');
      assert.equal(await single.evaluate(el => el.classList.contains('is-current')), true, '누른 구간이 바로 현재 구간으로 강조');
      await sendPlayerTime(page, 20);
      await page.waitForFunction(() => document.querySelector('.lt-moment-marker')?.classList.contains('is-current'));
      assert.equal(await single.getAttribute('aria-current'), 'true');
      await sendPlayerTime(page, 31);
      await page.waitForFunction(() => !document.querySelector('.lt-moment-marker')?.classList.contains('is-current'));
      assert.equal(await single.getAttribute('aria-current'), null, '구간을 벗어나면 강조 해제');
      await closeMarkerLightbox(page);

      // 여러 개 + 구간 겹침 + 끝 없음 + 다른 영상 제외.
      const many = [
        { id: 'm1', title: '첫 장면', url: 'https://youtu.be/' + MARKER_YT_ID + '?t=10', startSeconds: 10, endSeconds: 25 },
        { id: 'm2', title: '겹친 장면', url: 'https://www.youtube.com/shorts/' + MARKER_YT_ID, startSeconds: 20, endSeconds: 40 },
        { id: 'other', title: '다른 영상', url: 'https://www.youtube.com/watch?v=ZZZ99999999', startSeconds: 0, endSeconds: 5 },
        { id: 'm4', title: '끝 없는 장면', url: MARKER_YT_URL, startSeconds: 50 }
      ];
      await setMarkerMoments(page, many);
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 3);
      assert.deepEqual(await page.$$eval('.lt-moment-marker', els => els.map(el => el.dataset.momentId)), ['m1', 'm2', 'm4'], '같은 영상만 시작 초 순서');
      assert.deepEqual(await page.$$eval('.lt-moment-marker', els => els.map(el => el.dataset.start)), ['10', '20', '50']);
      await sendPlayerTime(page, 22);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker.is-current').length === 2);
      assert.deepEqual(await page.$$eval('.lt-moment-marker.is-current', els => els.map(el => el.dataset.momentId)), ['m1', 'm2'], '겹친 구간 모두 강조');
      await sendPlayerTime(page, 45);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker.is-current').length === 0);
      await sendPlayerTime(page, 55);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker.is-current').length === 1);
      assert.equal(await page.locator('.lt-moment-marker.is-current').getAttribute('data-moment-id'), 'm4', '끝 없는 구간은 시작부터 끝까지 현재 구간');
      // 누르면 그 구간 시작으로 이동·재생.
      await page.locator('.lt-moment-marker[data-moment-id="m2"]').click();
      await page.waitForTimeout(80);
      cmds = await markerCommands(page);
      assert.ok(cmds.some(c => c.func === 'seekTo' && c.args?.[0] === 20 && c.args?.[1] === true), '누르면 m2 시작 20초로 이동: ' + JSON.stringify(cmds));
      assert.ok(cmds.some(c => c.func === 'playVideo'), '누르면 재생');
      assert.equal(await page.locator('.lt-moment-marker[data-moment-id="m2"]').evaluate(el => el.classList.contains('is-current')), true);
      await closeMarkerLightbox(page);

      // 남의 공개 트리(로그아웃 포함): 비공개 표식 순간은 안 보인다. 내 트리는 전부.
      const mixed = [
        { id: 'pub', title: '공개 순간', url: MARKER_YT_URL, startSeconds: 10, endSeconds: 20 },
        { id: 'pr1', title: '비공개1', url: MARKER_YT_URL, startSeconds: 20, endSeconds: 30, public: false },
        { id: 'pr2', title: '비공개2', url: MARKER_YT_URL, startSeconds: 30, endSeconds: 40, visibility: 'private' },
        { id: 'pr3', title: '비공개3', url: MARKER_YT_URL, startSeconds: 40, endSeconds: 50, private: true }
      ];
      await setMarkerMoments(page, mixed, { source: 'share' });
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 1);
      assert.deepEqual(await page.$$eval('.lt-moment-marker', els => els.map(el => el.dataset.momentId)), ['pub'], '남의 공개 트리에서 비공개 순간 0');
      await closeMarkerLightbox(page);
      await setMarkerMoments(page, mixed, { source: 'server', visitReadOnly: true });
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 1);
      assert.deepEqual(await page.$$eval('.lt-moment-marker', els => els.map(el => el.dataset.momentId)), ['pub'], '로그인 방문(읽기 전용)도 공개 순간만');
      await closeMarkerLightbox(page);
      await setMarkerMoments(page, mixed, { source: 'server' });
      await page.evaluate(url => window.LTMedia.openLightbox(url, '영상'), MARKER_YT_URL);
      await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 4);
      assert.deepEqual(await page.$$eval('.lt-moment-marker', els => els.map(el => el.dataset.momentId)), ['pub', 'pr1', 'pr2', 'pr3'], '내 트리는 내 순간 전부');

      // 영어 문구는 사전(en)에서 온다.
      await page.evaluate(async () => (await import('/v41/i18n/index.mjs')).setLang('en'));
      await page.waitForFunction(() => document.querySelector('.lt-moment-markers')?.getAttribute('aria-label')?.includes('Saved moment positions'));
      assert.match(await page.locator('.lt-moment-markers').getAttribute('aria-label'), /Saved moment positions in this video/);
      assert.match(await page.locator('.lt-moment-marker').first().getAttribute('aria-label'), /go to 0:10–0:20/);
      assert.match(await page.locator('.lt-moment-markers-title').innerText(), /Moment positions in this video/);
      await page.evaluate(async () => (await import('/v41/i18n/index.mjs')).setLang('ko'));
    } finally { await ctx.close(); }
  } finally {
    await closeAll(() => browser.close(), () => new Promise(ok => server.close(ok)));
  }
});

test('#2814 1280·390 × 밤·정원 — 원본 크게 보기의 순간 위치 줄: 영상 위 아님·겹침 0·잘림 0·흐림 없음', { skip: skipMarkers || undefined, timeout: 180000 }, async () => {
  if (skipMarkers) assert.fail(skipMarkers);
  const browser = await chromiumMarkers.launch({ headless: true });
  const server = await serve({ '/marker-host.html': MARKER_HOST });
  markerBase = 'http://127.0.0.1:' + server.address().port;
  const captureDir = process.env.LT_2814_CAPTURE_DIR || fileURLToPath(new URL('../test-results/v41-2814/', import.meta.url));
  const longTitle = '아주 긴 제목의 첫 번째 순간을 길게 적어 두어도 단추 안에서 줄바꿈되어 잘리지 않는다';
  const moments = [
    { id: 'm1', title: longTitle, url: MARKER_YT_URL, startSeconds: 10, endSeconds: 30 },
    { id: 'm2', title: '두 번째 겹친 순간', url: 'https://youtu.be/' + MARKER_YT_ID, startSeconds: 20, endSeconds: 45 },
    { id: 'm3', title: '세 번째 순간', url: 'https://www.youtube.com/shorts/' + MARKER_YT_ID, startSeconds: 40, endSeconds: 70 }
  ];
  try {
    for (const [width, height] of [[1280, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const { ctx, page } = await markerPage(browser, { width, height, theme });
      try {
        await setMarkerMoments(page, moments);
        await page.evaluate(({ url }) => window.LTMedia.openLightbox(url, '긴 제목의 영상', false, { head: '영상 순간', source: '내 기록', startSeconds: 10, endSeconds: 30 }), { url: MARKER_YT_URL });
        await page.waitForSelector('.lt-lightbox.has-markers .lt-moment-marker');
        await page.waitForFunction(() => document.querySelectorAll('.lt-moment-marker').length === 3);
        await page.evaluate(() => document.fonts?.ready);
        const report = await page.evaluate(() => {
          const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
          const overlap = (a, b) => (!a || !b) ? 0 : Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
          const box = document.querySelector('.lt-lightbox');
          const media = box.querySelector('iframe, video');
          const row = box.querySelector('.lt-moment-markers');
          const title = box.querySelector('.lt-lightbox-title');
          const kicker = box.querySelector('.lt-lightbox-kicker');
          const meta = box.querySelector('.lt-lightbox-meta');
          const close = box.querySelector('.lt-lightbox-close');
          const buttons = [...box.querySelectorAll('.lt-moment-marker')];
          const visible = el => el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0;
          const rects = {};
          for (const [name, el] of Object.entries({ media, row, title, kicker, meta, close })) if (visible(el)) rects[name] = rect(el);
          const markerRects = buttons.map(el => ({ id: el.dataset.momentId, ...rect(el) }));
          const overlapWithMedia = {};
          for (const name of ['title', 'kicker', 'meta', 'close']) if (rects[name]) overlapWithMedia[name] = overlap(rects[name], rects.media);
          const rowMediaOverlap = overlap(rects.row, rects.media);
          const pairwise = [];
          for (let i = 0; i < markerRects.length; i++) for (let j = i + 1; j < markerRects.length; j++) if (overlap(markerRects[i], markerRects[j]) > 0.5) pairwise.push([markerRects[i].id, markerRects[j].id]);
          const buttonMedia = markerRects.filter(r => overlap(r, rects.media) > 0.5).length;
          const rowBelowMedia = rects.row.top >= rects.media.bottom - 0.5;
          const titleBelowRow = !rects.title || rects.title.top >= rects.row.bottom - 0.5;
          const metaBelowTitle = !rects.meta || !rects.title || rects.meta.top >= rects.title.bottom - 0.5;
          const withinViewport = r => r.left >= -0.5 && r.top >= -0.5 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
          const buttonsInRow = markerRects.every(r => r.left >= rects.row.left - 0.5 && r.right <= rects.row.right + 0.5);
          const buttonsInViewport = buttons.every(el => withinViewport(rect(el)));
          const clips = el => {
            for (let n = el.parentElement; n; n = n.parentElement) {
              const cs = getComputedStyle(n);
              if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
                const nb = n.getBoundingClientRect(), eb = el.getBoundingClientRect();
                if (eb.left < nb.left - 1 || eb.right > nb.right + 1 || eb.top < nb.top - 1 || eb.bottom > nb.bottom + 1) return String(n.className || n.tagName);
              }
            }
            return '';
          };
          const textClip = [];
          for (const button of buttons) {
            for (const part of [button, ...button.querySelectorAll('span')]) {
              if (part.scrollWidth > part.clientWidth + 1 || part.scrollHeight > part.clientHeight + 1) textClip.push(part.className || 'button');
            }
          }
          const rowClip = rects.row.scrollWidth > rects.row.clientWidth + 1;
          const docOverflow = Math.max(0, document.documentElement.scrollWidth - innerWidth, document.body.scrollWidth - innerWidth);
          const style = el => { const cs = getComputedStyle(el); return { filter: cs.filter, backdrop: cs.backdropFilter || cs.webkitBackdropFilter || 'none' }; };
          const markerBlur = [row, ...buttons].map(style).filter(s => s.filter !== 'none' || (s.backdrop && s.backdrop !== 'none'));
          const small = buttons.filter(el => { const r = rect(el); return r.height < 44 || r.width < 44; }).length;
          return {
            markerCount: buttons.length, rowBelowMedia, titleBelowRow, metaBelowTitle,
            rowMediaOverlap, overlapWithMedia, buttonMedia, pairwise, buttonsInRow, buttonsInViewport,
            rectNames: Object.keys(rects),
            withinRow: withinViewport(rects.row),
            clippedByAncestor: [row, ...buttons].map(clips).filter(Boolean),
            textClip, rowClip, docOverflow, markerBlur, small,
            row: rects.row, media: rects.media, title: rects.title, meta: rects.meta || null, buttonRects: markerRects
          };
        });
        const tag = width + '/' + theme;
        assert.equal(report.markerCount, 3, tag + ' 마커 3개');
        assert.equal(report.rowMediaOverlap, 0, tag + ' 표시 줄과 영상 겹침 0');
        assert.equal(report.buttonMedia, 0, tag + ' 단추와 영상 겹침 0');
        assert.deepEqual(report.overlapWithMedia, { title: 0, kicker: 0, meta: 0, close: 0 }, tag + ' 다른 요소와 영상 겹침 0 ' + JSON.stringify(report.overlapWithMedia));
        assert.deepEqual(report.pairwise, [], tag + ' 단추끼리 겹침 0');
        assert.equal(report.rowBelowMedia, true, tag + ' 표시 줄은 영상 아래(위에 올리지 않음)');
        assert.equal(report.titleBelowRow, true, tag + ' 제목은 표시 줄 아래');
        assert.equal(report.metaBelowTitle, true, tag + ' 상세는 제목 아래');
        assert.equal(report.buttonsInRow, true, tag + ' 단추가 줄 밖으로 나가지 않음');
        assert.equal(report.buttonsInViewport, true, tag + ' 단추가 화면 안');
        assert.equal(report.withinRow, true, tag + ' 표시 줄이 화면 안');
        assert.deepEqual(report.clippedByAncestor, [], tag + ' 조상 넘침으로 잘림 0');
        assert.deepEqual(report.textClip, [], tag + ' 단추 글자 잘림 0 ' + JSON.stringify({ textClip: report.textClip, row: report.row, buttons: report.buttonRects, media: report.media }));
        assert.equal(report.rowClip, false, tag + ' 표시 줄 가로 잘림 0');
        assert.equal(report.docOverflow, 0, tag + ' 문서 가로 넘침 0');
        assert.deepEqual(report.markerBlur, [], tag + ' 흐림 없음');
        assert.equal(report.small, 0, tag + ' 단추 44px 이상');
        mkdirSync(captureDir, { recursive: true });
        await page.screenshot({ path: path.join(captureDir, `2814-${width}-${theme}.png`) });
        console.log('#2814 layout', tag, JSON.stringify({ row: report.row, media: report.media, title: report.title, meta: report.meta, buttons: report.buttonRects }));
      } finally { await ctx.close(); }
    }
  } finally {
    await closeAll(() => browser.close(), () => new Promise(ok => server.close(ok)));
  }
});
