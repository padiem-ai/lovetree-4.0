// #1025 1단계 — 둘러보기 [순간] 보기 동작 시험(새 소스 글자 검사 없음).
// iframe은 지금 것+다음 것만(≤2), 10회 넘기는 동안 같은 영상 반복 0, 세로만, 390·1440·2560 겹침·잘림 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, auditPage, failuresOf } from './helpers/screen-audit.mjs';
import { openHeaderSettings } from './helpers/shell-states.mjs';
import { waitForShownScreen } from './helpers/visible-frame.mjs';
import { inspectYoutubeIframe, countYoutubeAutoplay } from './helpers/youtube-embed-audit.mjs';
import { clickCommunityTab } from './helpers/community-tab.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { relatedPublicTrees, videoThumbnailCandidates } from '../public/v41/community-moment-trees.mjs';

const REQUIRE = process.env.LT_MOMENTS_1025_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 순간 보기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 순간 보기 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 순간 보기 시험을 건너뜀';

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#1b3a6b"/><stop offset="0.5" stop-color="#a23b6e"/><stop offset="1" stop-color="#e0a24f"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/><circle cx="180" cy="280" r="110" fill="#f3d9a4"/><path d="M60 520 Q180 430 300 520 L300 640 L60 640Z" fill="#12233f"/><text x="180" y="590" fill="#fff" font-size="34" text-anchor="middle">SHORTS</text></svg>' });
const BRIGHT_THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#f7f2df"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/><circle cx="180" cy="250" r="120" fill="#fff8c8"/><text x="180" y="500" fill="#5b5240" font-size="30" text-anchor="middle">BRIGHT STAGE</text></svg>' });
// 모양이 뚜렷한 그림(세로줄과 원). 흐린 배경 canvas에 가려지면 화면의 가로 한 줄에서 경계가 사라진다(#1858).
const STRIPE_THUMB = (route) => {
  const [w, h] = /oardefault/.test(route.request().url()) ? [360, 640] : [320, 180];
  const bars = Array.from({ length: 16 }, (_, k) => `<rect x="${k * w / 16}" y="0" width="${w / 32}" height="${h}" fill="${k % 2 ? '#ffffff' : '#e0a24f'}"/>`).join('');
  return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#1b3a6b"/>${bars}<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 4}" fill="#d3203a"/></svg>` });
};
// 화면에 실제로 그려진 픽셀을 읽는다: 그림 칸을 캡처해 가운데 가로 한 줄의 밝기 경계 수와 색 가짓수를 센다.
async function readPixels(decoder, png) {
  return decoder.evaluate(async (b64) => {
    const image = new Image(); image.src = 'data:image/png;base64,' + b64; await image.decode();
    const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0);
    const row = ctx.getImageData(0, Math.floor(image.height / 2), image.width, 1).data;
    let edges = 0; const colors = new Set();
    for (let i = 4; i < row.length; i += 4) if (Math.abs(row[i] + row[i + 1] + row[i + 2] - row[i - 4] - row[i - 3] - row[i - 2]) > 120) edges++;
    for (let i = 0; i < row.length; i += 4) colors.add((row[i] >> 5) + ',' + (row[i + 1] >> 5) + ',' + (row[i + 2] >> 5));
    return { edges, colors: colors.size, width: image.width, height: image.height };
  }, png.toString('base64'));
}
const IDS = ['m001111111a','m002222222b','m003333333c','m004444444d','m005555555e','m006666666f','m007777777g','m008888888h','m009999999i','m010101010j','m011111111k','m012121212l'];
const items = IDS.map((id, i) => ({
  id: 'moment-' + id, videoId: id, shareId: 'share' + String(i).padStart(20, '0'),
  vertical: i % 2 === 0, ownerName: '대표 이용자', treeTitle: i === 3 ? 'AI 명예회원 트리' : '팬 트리 ' + (i + 1),
  title: '세로 순간 ' + (i + 1), url: 'https://www.youtube.com/shorts/' + id,
  thumbnail: 'https://i.ytimg.com/vi/' + id + '/oardefault.jpg',
  note: '짧게 남긴 마음 ' + (i + 1), emotion: '설렘', date: '2026-11-20',
  keywords: [i % 3 === 0 ? '가수:다른가수' : '가수:아이유', '노래:노래' + (i + 1)], aiTester: i === 3,
  startSeconds: i === 0 ? 5 : null, endSeconds: i === 0 ? 20 : null
}));
// #261210 후속: 가로 영상에 저장된 oardefault 표지는 후보에 넣지 않고 hqdefault로 바꾼다(둘러보기·같은 영상 트리 공용).
test('#261210 후속: 가로 표지의 저장 oardefault는 후보에서 hqdefault로 바뀐다',()=>{
 const saved='https://i.ytimg.com/vi/abc123DEF45/oardefault.jpg';
 const list=videoThumbnailCandidates('abc123DEF45',{vertical:false,raw:saved});
 assert.ok(!list.includes(saved),'가로 후보에 oardefault가 없다');
 assert.ok(list.includes('https://i.ytimg.com/vi/abc123DEF45/hqdefault.jpg'),'hqdefault 후보가 있다');
 assert.equal(list.length,new Set(list).size,'중복이 없다');
 const verticalList=videoThumbnailCandidates('abc123DEF45',{vertical:true,raw:saved});
 assert.equal(verticalList[0],saved,'세로면 oardefault가 먼저다');
});
const GROUPS = [{value:'아이유',count:8},{value:'다른가수',count:4}];

test('#1858 왼쪽 트리는 같은 영상, 같은 가수, 인기 순서로 중복 없이 고르고 그림이 없는 트리는 고르지 않는다',()=>{
 const moment=items[1];
 const cover=(id,vertical=false)=>({thumbnailUrl:'https://i.ytimg.com/vi/'+id+'/mqdefault.jpg',type:'youtube',vertical});
 const popular=[
  {shareId:'popular-b',title:'인기 트리',momentCount:9,cover:cover('bbbbbbbbbbb')},
  {shareId:'popular-c',title:'비공개 트리',visibility:'private',cover:cover('ccccccccccc')},
  {shareId:'popular-d',title:'발견에서 내린 트리',discoverable:false,cover:cover('ddddddddddd')},
  {shareId:'popular-hidden',title:'운영에서 숨긴 트리',status:'hidden',cover:cover('hhhhhhhhhhh')},
  {shareId:'popular-suspended',title:'제재된 트리',status:'suspended',cover:cover('sssssssssss')},
  {shareId:'popular-none',title:'그림 없는 트리',momentCount:3,cover:{type:'text',thumbnailUrl:''}},
  {shareId:'popular-e',title:'뒤의 인기 트리',momentCount:2,cover:cover('eeeeeeeeeee',true)}
 ];
 const sameArtist=[{shareId:'artist-a',title:'같은 가수 트리',momentCount:6,cover:cover('aaaaaaaaaaa',true)},popular[0]];
 const matching=[{shareId:'matching-first',title:'같은 영상 트리'},popular[0],{shareId:moment.shareId,title:'지금 트리'},{shareId:'matching-private',title:'비공개 같은 영상',isPublic:false}];
 const picked=relatedPublicTrees({moment,popular,sameArtist,matching});
 assert.deepEqual(picked.map(tree=>tree.shareId),['matching-first','popular-b','artist-a','popular-e']);
 assert.deepEqual(picked.map(tree=>tree.connection),['video','video','artist','popular']);
 assert.equal(new Set(picked.map(tree=>tree.shareId)).size,picked.length);
 assert.ok(picked.every(tree=>!['비공개 트리','비공개 같은 영상','발견에서 내린 트리','그림 없는 트리','지금 트리'].includes(tree.title)));
 // 같은 영상 트리의 응답에는 표지가 없다 — 이어진 까닭인 지금 영상의 그림을 쓴다(가로 영상이라 띠 없는 mqdefault 먼저).
 assert.ok(picked[0].thumbnails.length>0&&picked[0].thumbnails.every(url=>url.includes('/vi/'+moment.videoId+'/')));
 assert.ok(picked[0].thumbnails[0].includes('/mqdefault.'),'가로는 mqdefault 먼저');
 // 가수·인기 트리는 공개 카드의 표지 그림. 세로 표지는 oardefault 먼저, 모든 후보가 그 영상의 것이다.
 assert.ok(picked[2].thumbnails[0].includes('/vi/aaaaaaaaaaa/oardefault.'),'세로 표지는 oardefault 먼저');
 assert.ok(picked[2].thumbnails.every(url=>url.includes('/vi/aaaaaaaaaaa/')));
 assert.equal(picked[2].vertical,true);
 assert.equal(picked[1].vertical,false);
 // 같은 영상 트리의 순간 수를 모르면 숫자를 만들지 않는다. 다른 목록에서 알 수 있으면 그 수를 쓴다.
 assert.equal(picked[0].momentCount,undefined);
 assert.equal(picked[1].momentCount,9);
 // 지금 순간이 재생할 영상이 없으면 같은 영상 트리를 그림 없이 고르지 않는다.
 assert.deepEqual(relatedPublicTrees({moment:{shareId:'x',videoId:'lt_abcdefghij'},matching:[{shareId:'m'}],popular:[],sameArtist:[]}),[]);
});

async function step(page, panel, width, delta) {
  if (width <= 780) {
    await panel.evaluate(el => el.querySelector('.moments-context').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })));
  } else {
    await panel.locator('.moments-step').nth(delta > 0 ? 1 : 0).click();
  }
}

async function boot(browser, { width, height, theme, thumb = THUMB, moment = null, init = null, fake = false, list = null, paged = false, tree = null, member = false, serverHides = null, delayTrees = false }) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  const sideCalls = [];
  const clearCalls = () => { sideCalls.length = 0; };
  const popularTrees = [
   ...items.slice(4, 8).map((source, i) => ({shareId:'public-side-'+i,title:'연결 공개 트리 '+i,subject:source.keywords[0].slice(3),subjectName:source.keywords[0].slice(3),artistTags:[source.keywords[0].slice(3)],momentCount:4+i,cover:{thumbnailUrl:source.thumbnail,type:'youtube',vertical:true},isPublic:true,discoverable:true})),
   {shareId:'private-side',title:'나만 보기 트리',subject:'아이유',artistTags:['아이유'],momentCount:99,cover:{thumbnailUrl:items[0].thumbnail},visibility:'private'},
   {shareId:'private-matching',title:'나만 보기 같은 영상',subject:'아이유',artistTags:['아이유'],isPublic:false}
  ];
  await ctx.addInitScript(()=>localStorage.setItem('lt41.myArtists',JSON.stringify(['아이유','다른가수'])));
  if (init) await ctx.addInitScript(init);
  // #1098 2단계: 그 순간의 ♡·댓글 모의 응답 — moment 값을 넣지 않으면 숫자 0·안 눌림(기존 시험과 같은 기본).
  const momentState = moment || { hearts: 0, aiHearts: 0, comments: 0, hearted: false, reactionCalls: 0, commentCalls: 0, commentList: [], failReaction: false };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) {
      // #1847: fake 시험 플레이어 — 실제 임베드처럼 끝 신호는 구독 뒤에만 온다(FAKE_PLAYER 참고).
      if (fake && /(^|\.)youtube-nocookie\.com$/.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_PLAYER });
      return u.hostname === 'i.ytimg.com' ? thumb(route) : route.abort();
    }
    if (member && u.pathname === '/api/workspace') return route.fulfill({json:{revision:1,state:{version:1,trees:[createTree({subject:'시험 기록',title:'내 트리',date:'2026-11-20'})]},subject:'test-1864',writeSubjectBound:true}});
    // #1918 40번: 회원의 그만 보기 목록은 서버가 원본이다(기기 저장값은 회원에게 읽지 않는다).
    if (member && u.pathname === '/api/community/me/viewer-hides' && route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: serverHides || [] }) });
    if (u.pathname === '/api/community/shares') {
     const artist = u.searchParams.get('artist') || '';
     const publicTrees = popularTrees.filter(tree=>tree.isPublic && tree.discoverable && tree.visibility!=='private' && (!artist || tree.artistTags.includes(artist))).map(({artistTags,...card})=>card);
     const answer = () => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok:true,items:publicTrees, totalVisible:publicTrees.length, groups:[], groupsAll:[], nextCursor:'' }) });
     if (delayTrees) return new Promise(resolve=>setTimeout(()=>route.fulfill(answer()),750));
     sideCalls.push(artist ? 'artist:' + artist : 'discover');
     return route.fulfill(answer());
    }
    if (/\/same-moment\/trees$/.test(u.pathname)) {
     sideCalls.push('matching');
     return route.fulfill({json:{items:[{shareId:'public-same',title:'같은 장면 공개 트리',isPublic:true},{shareId:'private-matching',title:'비공개 같은 장면',isPublic:false}]}});
    }
    if (u.pathname === '/api/public/moments') {
      const exclude = new Set(String(u.searchParams.get('exclude') || '').split(',').filter(Boolean));
      const tag = u.searchParams.get('tag') || '';
      const source = list || items;
      const matchedAll = source.filter(i => !exclude.has(i.videoId) && !exclude.has(i.id) && (!tag || i.keywords.some(k => k === tag)));
      // #1847: paged 시험은 limit만큼만 준다(실제 서버처럼 묶음으로 나눈다). 기본은 지금과 같이 전부.
      const matched = paged ? matchedAll.slice(0, Number(u.searchParams.get('limit') || 12)) : matchedAll;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: matched, total: matched.length, groups: GROUPS }) });
    }
    // #1847: 트리 시험의 공개 트리 응답(주소 /api/public/shares/<id>).
    if (tree && u.pathname === '/api/public/shares/' + encodeURIComponent(tree.shareId)) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, tree: { title: tree.title, subject: tree.title, moments: tree.moments } }) });
    if (u.pathname.startsWith('/api/')) {
      const statsPath = u.pathname.match(/^\/api\/community\/shares\/[^/]+\/moments\/[^/]+$/);
      if (statsPath) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hearts: momentState.hearts, aiHearts: momentState.aiHearts, comments: momentState.comments, hearted: momentState.hearted }) });
      if (/\/moments\/[^/]+\/reaction$/.test(u.pathname)) {
        const enabled = route.request().method() === 'PUT';
        momentState.reactionCalls = (momentState.reactionCalls || 0) + 1;
        if (momentState.failReaction) return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: { code: 'rate_limited', message: '조금 쉬었다가 다시 시도해 주세요.' } }) });
        momentState.hearts += enabled ? 1 : -1; momentState.hearted = enabled;
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ hearts: momentState.hearts, aiHearts: momentState.aiHearts, comments: momentState.comments, hearted: momentState.hearted }) });
      }
      if (/\/moments\/[^/]+\/comments$/.test(u.pathname)) {
        if (route.request().method() === 'POST') {
          momentState.commentCalls = (momentState.commentCalls || 0) + 1;
          momentState.comments += 1;
          // 서버(#1136)와 같은 응답 — 만들어진 댓글 하나를 201 {comment}로 돌려 준다.
          const created = { id: 'mc-new-' + momentState.commentCalls, authorLabel: '나', body: '새 댓글', createdAt: '2026-11-20T11:00:00.000Z', edited: false };
          momentState.commentList = [...(momentState.commentList || []), created];
          return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ comment: created }) });
        }
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ comments: momentState.commentList || [] }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    }
    return route.continue();
  });
  const page = await ctx.newPage();
  try {
    await page.goto(base+'/v41/'+(member?'?account=1':'')+'#explore/moments', { waitUntil: 'load' });
    if(member)await page.waitForFunction(()=>window.LT41?.source==='server',null,{timeout:20000});
    await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });
    if (width >= 1440 && !delayTrees) await page.locator('.moments-preview-previous .moments-preview-link').first().waitFor({state:'visible',timeout:15000});
    return { server, ctx, page, base, sideCalls, clearCalls };
  } catch (error) {
    await ctx.close();
    await new Promise(r => server.close(r));
    throw error;
  }
}


test('#1858 넓은 화면 양옆 공개 트리·다음 순간, 영상 불변과 기존 이전·다음 조작',{skip:REQUIRE?false:skip,timeout:300000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[1440,900],[1920,1080],[2560,1440]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme,thumb:STRIPE_THUMB});
  try{
   const page=h.page,stage=page.locator('.moments-stage'),key=width+' '+theme;
   await page.waitForFunction(()=>document.querySelector('.moments-preview-next .lt-video-thumb-image')?.naturalWidth>0);
   const geometry=await page.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
    return {stage:rect('.moments-stage'),media:rect('.moments-card'),left:rect('.moments-preview-previous'),right:rect('.moments-preview-next')};
   });
   const expectedWidth = {'1440':402.75,'1920':420,'2560':420}[width];
   assert.equal(geometry.media.width,expectedWidth,key+' 영상은 기존 세로 틀');
   assert.equal(geometry.media.y,151,key+' 영상 시작 위치');
   assert.equal(geometry.media.height,Math.min(height-184,740),key+' 영상 높이');
   assert.equal(geometry.left.height,geometry.media.height,key+' 왼쪽 칸은 영상 높이');
   assert.equal(geometry.right.height,geometry.media.height,key+' 오른쪽 칸은 영상 높이');
   assert.ok(geometry.right.x+geometry.right.width<=width,'오른쪽 칸이 화면에서 잘리지 않는다');
   assert.ok(geometry.left.x>=0,'왼쪽 칸이 화면에서 잘리지 않는다');
   await page.waitForFunction(()=>document.querySelectorAll('.moments-preview-previous img,.moments-preview-next img').length>=8);
   const sides=await page.evaluate(()=>{
    const seen=new Set();
    const cards=[...document.querySelectorAll('.moments-preview-previous .moments-preview-link')].map(a=>({label:a.textContent,href:a.getAttribute('href'),id:a.dataset.shareId}));
    const next=[...document.querySelectorAll('.moments-preview-next .moments-preview-card')].map(a=>({key:a.dataset.momentKey,minFont:Math.min(...[...a.querySelectorAll('*')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>parseFloat(getComputedStyle(e).fontSize)))}));
    for(const c of cards)if(seen.has(c.id))seen.add('duplicate');else seen.add(c.id);
    return {cards,next,ids:[...seen],nextSrc:[...document.querySelectorAll('.moments-preview-next img')].map(e=>({complete:e.complete,width:e.naturalWidth,loaded:e.classList.contains('lt-video-thumb-image')})),overflow:document.documentElement.scrollWidth>innerWidth};
   });
   assert.equal(sides.cards.length,4,key+' 왼쪽 공개 트리 카드');
   assert.equal(sides.cards[0].id,'public-same',key+' 같은 영상 공개 트리 먼저');
   assert.equal(sides.ids.includes('duplicate'),false,key+' 같은 트리 중복 0');
   assert.ok(sides.cards.every(c=>!/비공개|나만 보기|지금 보는 공개 정원/.test(c.label)),key+' 비공개·현재 트리 없음');
   assert.ok(sides.cards.every(c=>c.href.startsWith('#visit/')),key+' 공개 방문 길');
   assert.equal(sides.next.length,IDS.length,key+' 전체 순간 목록');
   assert.deepEqual(sides.next.map(c=>c.key),IDS,key+' 현재 다음의 원래 재생 순서');
   assert.ok(sides.next.every(c=>c.minFont>=12),key+' 글자 12px 이상');
   await page.waitForFunction(count=>[...document.querySelectorAll('.moments-preview-next .lt-video-thumb-image')].length===count,IDS.length);
   assert.equal(sides.overflow,false,key+' 가로 넘침 없음');
   // #1858 정정: 그림 요소의 naturalWidth 만으로는 흐린 배경 canvas 에 가려진 것을 못 잡는다. 화면에 그려진 픽셀로 단정한다.
   await page.waitForFunction(count=>document.querySelectorAll('.moments-preview img.is-ready').length===count,IDS.length+4,{timeout:15000});
   const decoder=await h.ctx.newPage();
   try{
    for(const side of ['previous','next'])for(let i=0;i<4;i++){
     const art=page.locator('.moments-preview-'+side+' .moments-preview-art').nth(i);
     const box=await art.boundingBox();
     assert.ok(box&&box.width>=200&&box.height>=80,key+' '+side+' '+i+' 그림 칸 크기 '+box?.width+'×'+box?.height);
     const stat=await readPixels(decoder,await art.screenshot());
     assert.ok(stat.edges>=8&&stat.colors>=4,key+' '+side+' '+i+' 그림이 흐린 배경에 가리지 않고 실제로 그려진다(가로 한 줄 경계 '+stat.edges+', 색 '+stat.colors+')');
    }
   }finally{await decoder.close();}
   const fit=await page.evaluate(()=>{const left=document.querySelector('.moments-preview-previous'),right=document.querySelector('.moments-preview-next'),list=right.querySelector('.moments-preview-list');return {leftFits:left.scrollHeight<=left.clientHeight&&[...left.querySelectorAll('.moments-preview-card')].every(card=>card.getBoundingClientRect().bottom<=left.getBoundingClientRect().bottom+.5),rightFits:right.scrollHeight<=right.clientHeight,queueScrolls:list.scrollHeight>list.clientHeight};});
   assert.ok(fit.leftFits&&fit.rightFits&&fit.queueScrolls,key+' 트리 네 장은 칸 안에, 순간 목록은 칸 안에서만 스크롤');
   const left=await page.evaluate(()=>[...document.querySelectorAll('.moments-preview-previous .moments-preview-link')].map(a=>({id:a.dataset.shareId,text:a.textContent,src:a.querySelector('img')?.currentSrc||''})));
   assert.deepEqual(left.map(card=>card.id),['public-same','public-side-2','public-side-0','public-side-1'],key+' 같은 영상, 같은 가수(서버가 가수로 거른 목록), 인기 순서');
   assert.ok(left[0].src.includes('/vi/'+IDS[0]+'/'),key+' 표지 없는 같은 영상 트리는 지금 영상의 그림');
   assert.ok(left.every(card=>card.src&&!/0개/.test(card.text)),key+' 모든 트리에 그림이 있고 모르는 순간 수를 0개로 쓰지 않는다');
   assert.deepEqual(left.map(card=>card.text.match(/같은 영상|같은 가수|인기 트리/)?.[0]),['같은 영상','같은 가수','인기 트리','인기 트리'],key+' 이어진 까닭');
   await page.locator('.moments-preview-next .moments-preview-card').nth(1).click();
   assert.equal(await momentId(page),IDS[1],key+' 큰 다음 카드를 눌러 기존 다음 순간으로 간다');
   assert.equal(await page.locator('.moments-preview-next .moments-preview-card').count(),IDS.length,key+' 이동 후에도 전체 순간 목록 유지');
   await page.locator('.moments-step[aria-label="이전 순간"]').click();
   assert.equal(await momentId(page),IDS[0],key+' ▲는 이전 순간');
   await page.keyboard.press('ArrowDown');assert.equal(await momentId(page),IDS[1],key+' 아래 키 다음');
   await page.keyboard.press('ArrowUp');assert.equal(await momentId(page),IDS[0],key+' 위 키 이전');
   assert.ok(h.sideCalls.filter(call=>call==='discover').length<=1,key+' 공개 목록 재요청 없음');
   const artistCalls=h.sideCalls.filter(call=>call.startsWith('artist:'));
   assert.ok(artistCalls.includes('artist:다른가수'),key+' 같은 가수는 서버의 가수 필터로 읽는다');
   assert.equal(new Set(artistCalls).size,artistCalls.length,key+' 같은 가수 요청은 가수마다 한 번');
   await page.locator('.moments-preview-previous .moments-preview-link').first().click();
   await page.waitForFunction(id=>location.hash.startsWith('#visit/'+id),'public-same');
   await page.locator('#community-panel').waitFor({state:'hidden'});
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});

test('#1858 좁은 화면은 양옆 칸과 새 요청이 없고 영상은 그대로다',{skip:REQUIRE?false:skip,timeout:300000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[1360,900],[1280,900],[390,844],[844,390]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme});
  try{
   // 1440 미만은 main 과 같다: 1360~1439 는 지금까지의 작은 상자 둘(이전 순간·다음 순간), 그보다 좁으면 없다.
   assert.equal(await h.page.locator('.moments-preview:visible').count(),width>=1360?2:0,width+' '+theme+' 양옆 상자');
   if(width>=1360){
    assert.equal((await h.page.locator('.moments-preview-previous h2').textContent()).trim(),'이전 순간',width+' '+theme+' 이전 순간 머리말 그대로');
    assert.equal(await h.page.locator('.moments-preview-link').count(),0,width+' '+theme+' 공개 트리 카드 없음');
    assert.equal(await h.page.locator('.moments-preview-next .moments-preview-card').count(),3,width+' '+theme+' 다음 순간은 세 장 그대로');
    const art=await h.page.locator('.moments-preview-next .moments-preview-art').first().boundingBox();
    assert.deepEqual([Math.round(art.width),Math.round(art.height)],[48,56],width+' '+theme+' 작은 그림 칸 그대로');
   }
   assert.deepEqual(h.sideCalls,[],width+' '+theme+' 새 공개 목록·같은 영상·가수 요청 없음');
   assert.equal(await h.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,width+' '+theme+' 가로 넘침 0');
   await h.page.locator('.moments-rail .moments-rail-button.is-sound').click();
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});

test('#1858 공개 트리 응답이 늦거나 비어 있어도 영상·다음 흐름과 초점이 먼저 산다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const h=await boot(browser,{width:1920,height:1080,theme:'night',delayTrees:true});
  try{
   await h.page.locator('.moments-preview-next .moments-preview-card').first().waitFor();
   assert.equal(await h.page.locator('.moments-preview-previous .moments-preview-link').count(),0,'공개 트리 요청이 늦어도 영상·다음 순간이 먼저 준비된다');
   assert.equal(await momentId(h.page),IDS[0]);
   await h.page.locator('.moments-preview-previous .moments-preview-link').first().waitFor();
   assert.equal(await momentId(h.page),IDS[0]);
   assert.equal(await h.page.locator('.moments-preview-next .moments-preview-card').count(),IDS.length);
   await h.page.locator('.moments-preview-next .moments-preview-card').nth(2).focus();
   await h.page.keyboard.press('Tab');
   const expected=await h.page.evaluate(()=>document.activeElement?.getAttribute('aria-label'));
   assert.ok(expected,'양옆 카드는 읽기 이름을 가진다');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }finally{await browser.close();}
});


const CAPTURE=process.env.LT_1286_CAPTURE||'';
const BEFORE=process.env.LT_1286_BEFORE==='1';
// 기존 #1286·#1305·#1332·#1340의 재생·접근성·넘기기 동작을 새 외부 도구 배치에서 유지한다.
test('#1286 세로·가로 영상 방향, 카드 폭 및 접근 이름',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme});
  try{
   const panel=h.page.locator('#community-moments-panel');
   const one=await panel.evaluate(el=>({orientation:el.querySelector('.moments-media').dataset.orientation,
    frame:el.querySelector('.moments-card').getBoundingClientRect().width,
    labels:[...el.querySelectorAll('.moments-rail .moments-rail-button')].map(x=>x.getAttribute('aria-label'))}));
   assert.equal(one.orientation,'portrait','첫 영상 세로 분류');
   assert.deepEqual(one.labels,['소리 켜기','마음','댓글','담기','트리','공유'],'다섯 동작 접근 이름');
   assert.ok(width===390?one.frame>=width-32:one.frame<width-120,'카드 너비 규칙');
   await step(h.page,panel,width,1);
   assert.equal(await panel.locator('.moments-media').getAttribute('data-orientation'),'landscape','두 번째 영상 가로 분류');
   assert.equal(await h.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'가로 넘침 0');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});
test('#1305 사용자 영상 클릭은 서비스 재생 제어를 호출하지 않는다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[390,844],[1440,900]]){
  const h=await boot(browser,{width,height,theme:'night'});
  try{
   const panel=h.page.locator('#community-moments-panel'),stage=panel.locator('.moments-stage');
   const before=await stage.getAttribute('data-lt-playing');
   await panel.locator('.moments-media').evaluate(el=>el.click());
   assert.equal(await stage.getAttribute('data-lt-playing'),before,'서비스 누름 동작은 재생 상태를 바꾸지 않음');
   assert.equal(await panel.locator('.moments-frame:not(.moments-next)').evaluate(el=>new URL(el.src).searchParams.get('controls')),'1','유튜브 기본 재생 도구 유지');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});
test('#1305 가수 단추·위 도구 영역은 영상 밖에 둔다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const h=await boot(browser,{width:390,height:844,theme:'garden'});
  try{
   // #1845 2번(기대값 변경): 가수 칩 줄은 보는 범위 메뉴로 합쳤다. 가수는 메뉴 안에서만 고르고, 정보 판을 열 필요는 없다.
   assert.equal(await h.page.locator('.moments-chips').count(),0,'가수 칩 줄 없음(메뉴로 합침)');
   await h.page.locator('.moments-scope-trigger').evaluate(el=>el.click());
   const names=await h.page.locator('.moments-artist-chip[data-artist]').allTextContents();
   const info=await h.page.evaluate(()=>{
    const bar=document.querySelector('.community-top-row'),video=document.querySelector('.moments-frame:not(.moments-next)').getBoundingClientRect(),trigger=document.querySelector('.moments-scope-trigger').getBoundingClientRect();
    return{barHeight:bar.getBoundingClientRect().height,barBottom:bar.getBoundingClientRect().bottom,playerTop:video.top,triggerBottom:trigger.bottom};
   });
   assert.ok(names.length>=2&&names.includes('아이유'),'가수는 보는 범위 메뉴 안에서 고른다: '+names.join(','));
   assert.equal(info.barHeight,48,'위 띠 48px');
   assert.ok(info.barBottom<=info.playerTop,'도구 띠가 플레이어 바깥');
   assert.ok(info.triggerBottom<=info.playerTop,'보는 범위 단추가 플레이어 바깥');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }finally{await browser.close();}
});
test('#1332 소리 단추 조작은 다음 순간에도 유지한다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme});
  try{
   const panel=h.page.locator('#community-moments-panel'),stage=panel.locator('.moments-stage'),sound=h.page.locator('.moments-rail .is-sound');
   assert.equal(await sound.getAttribute('aria-label'),'소리 켜기','처음 음소거 상태');
   await sound.click();
   assert.equal(await stage.getAttribute('data-lt-moments-muted'),'false','소리 켜짐');
   assert.equal(await sound.getAttribute('aria-label'),'소리 끄기','접근성 이름 바뀜');
   const before=await stage.getAttribute('data-lt-moments-id');
   await step(h.page,panel,width,1);
   assert.notEqual(await stage.getAttribute('data-lt-moments-id'),before,'다음 순간');
   assert.equal(await stage.getAttribute('data-lt-moments-muted'),'false','소리 선택 유지');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});
test('#1332 영상 상태 신호에 따라 소리 접근 이름을 고친다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const h=await boot(browser,{width:390,height:844,theme:'night'});
  try{
   const sound=h.page.locator('.moments-rail .is-sound');
   await sound.click();
   for(const muted of [true,false]){
    await h.page.evaluate(muted=>{
     const f=document.querySelector('.moments-frame:not(.moments-next)');
     window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:JSON.stringify({event:'infoDelivery',info:{muted}})}));
    },muted);
    assert.equal(await sound.getAttribute('aria-label'),muted?'소리 켜기':'소리 끄기','실제 플레이어 상태 반영');
   }
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }finally{await browser.close();}
});
test('#1340 음소거 강조와 도구의 44픽셀 누름 범위',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme});
  try{
   const sound=h.page.locator('.moments-rail .is-sound');
   // #1935(기대값 변경): 휴대폰에서 소리 단추가 영상 아래 종이 바탕으로 나오면서 정원은 장미 글자색(--lt-rose-ink)으로 대비 4.5:1을 맞춘다.
   const roseVar=width<=780&&theme==='garden'?'--lt-rose-ink':'--lt-rose';
   const before=await sound.evaluate((e,roseVar)=>({color:getComputedStyle(e).color,rose:getComputedStyle(document.documentElement).getPropertyValue(roseVar).trim(),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}),roseVar);
   assert.ok(before.w>=44&&before.h>=44,'소리 단추 최소 44픽셀');
   assert.equal(before.color,(()=>{const x=before.rose;return /^#[0-9a-f]{6}$/i.test(x)?'rgb('+[1,3,5].map(i=>parseInt(x.slice(i,i+2),16)).join(', ')+')':x})(),'음소거는 장미색('+roseVar+')');
   await sound.click();
   const after=await sound.evaluate(e=>getComputedStyle(e).color);
   assert.notEqual(after,before.color,'소리 켜면 강조 해제');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});
test('#1340 영상 전면 소리 알약·투명 밀기층 제거, 모바일 보기 상태 복귀',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const h=await boot(browser,{width:390,height:844,theme:'night'});
  try{
   const page=h.page,stage=page.locator('.moments-stage'),info=page.locator('.moments-info-button');
   const overlaps=await page.evaluate(()=>[...document.querySelectorAll('.moments-sound-pill,.moments-swipe-layer,.moments-swipe-hint')].filter(e=>e.getBoundingClientRect().height>0).length);
   assert.equal(overlaps,0,'영상 전면 서비스 알약·밀기층 0');
   await info.evaluate(el=>el.click());
   assert.equal(await page.evaluate(()=>localStorage.getItem('lt41.momentInfoOpen')),'1','열림 상태 기억');
   await clickCommunityTab(page,'trees');
   await clickCommunityTab(page,'moments');
   assert.equal(await stage.evaluate(e=>e.classList.contains('moments-info-open')),true,'탭 재진입 후 유지');
   await info.evaluate(el=>el.click());
   assert.equal(await page.evaluate(()=>localStorage.getItem('lt41.momentInfoOpen')),'0','닫힘 상태 기억');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }finally{await browser.close();}
});
// #1354: 영상 위 알약/투명층 시험은 서비스 요소 0 및 원본 재생 기능 유지 시험으로 교체한다.
test('#1354 플레이어 겹침·가시성·자동재생·정보상태·중앙배치', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const h=await boot(browser,{width,height,theme});
   try{
    const panel=h.page.locator('#community-moments-panel'),stage=panel.locator('.moments-stage');
    const info=h.page.locator('.moments-toolbar .moments-info-button');
    // #1844: 이 자리는 원래 '휴대폰에만 표시'를 뜻했지만, #1470이 미디어 조건 밖에 display:none을 한 번 더 넣어
    // 휴대폰에서도 단추가 사라진 상태를 그대로 통과시키고 있었다(정보 판을 열 길이 없었다). 폭별 기준으로 바로잡는다.
    assert.equal(await info.isVisible(),width===390,'정보 단추는 휴대폰에만 표시');
    assert.equal(await h.page.locator('.moments-rail .moments-rail-button.is-sound').isVisible(),true,'소리 단추는 상단');
    for(const open of [false,true]){
     if(width===390&&(await info.getAttribute('aria-expanded'))!==String(open))await info.evaluate(el=>el.click());
     await panel.evaluate(el=>{
      const f=el.querySelector('.moments-frame:not(.moments-next)');
      window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:JSON.stringify({event:'infoDelivery',info:{playerState:1,muted:true}})}));
     });
     const v=await panel.evaluate(el=>{
      const f=el.querySelector('.moments-frame:not(.moments-next)'),n=el.querySelector('.moments-next'),r=f.getBoundingClientRect(),card=el.querySelector('.moments-card'),ctx=el.querySelector('.moments-context'),row=document.querySelector('.community-top-row.is-moments'),stage=el.querySelector('.moments-stage');
      const rect=e=>e.getBoundingClientRect();
      return {w:r.width,h:r.height,blocked:null,frames:el.querySelectorAll('.moments-frame').length,autoplay:null,nextAuto:n?new URL(n.src).searchParams.get('autoplay'):null,nextMute:n?new URL(n.src).searchParams.get('mute'):null,contextVisible:rect(ctx).height>0,infoOpen:stage.classList.contains('moments-info-open'),contextTop:rect(ctx).top,cardTop:rect(card).top,rowLeft:rect(row).left,rowRight:rect(row).right,stageLeft:rect(stage).left,stageRight:rect(stage).right,topHeight:rect(row).height};
     });
     const playerAudit=await inspectYoutubeIframe(panel.locator('.moments-frame:not(.moments-next)'));
     v.blocked=playerAudit.blocked;
      if(width===390)assert.ok(playerAudit.blockers.every(x=>x.includes('moments-rail')||x.includes('moments-card-tree')), '모바일 영상 위에는 요청된 세로 도구 줄만 겹친다');
     v.autoplay=await countYoutubeAutoplay(panel);
     assert.equal(playerAudit.minimum200,true,'공용 도우미: 플레이어 최소 크기');
     assert.ok(v.w>=200&&v.h>=200,'플레이어 최소 200×200');
     assert.ok(width===390?v.blocked<=1:v.blocked===0,'플레이어 내부 9점의 맨 위 요소는 iframe');
     assert.equal(v.frames,2,'현재 영상+준비 영상 2개');
     assert.equal(v.autoplay,1,'자동재생 지정은 동시에 한 개');
     assert.equal(v.nextAuto,'0','미리 불러 둔 영상 자동재생 금지');
     assert.equal(v.nextMute,'1','미리 불러 둔 영상 음소거');
     if(width===390){
      assert.equal(v.topHeight,48,'상단 띠 48px');
      assert.equal(v.contextVisible,open,'정보 판 보임·숨김');
      assert.equal(v.infoOpen,open,'정보 판 상태');
     }else{
      assert.equal(v.contextVisible,true,'PC 왼쪽 정보 판은 항상 표시');
      assert.ok(Math.abs(v.contextTop-v.cardTop)<=2,'PC 왼쪽 판 상단 플레이어와 정렬');
      assert.ok(v.rowLeft<=v.stageLeft+2&&v.rowRight>=v.stageRight-2,'PC 위 도구와 가운데 묶음 좌우 정렬');
     }
     if(CAPTURE){
      const {mkdir}=await import('node:fs/promises');await mkdir(CAPTURE,{recursive:true});
      await h.page.screenshot({path:CAPTURE+'/'+width+'-'+theme+'-'+(open?'open':'closed')+'.png',animations:'disabled'});
     }
    }
    const before=await stage.getAttribute('data-lt-moments-id');
    await step(h.page,panel,width,1);
    assert.notEqual(await stage.getAttribute('data-lt-moments-id'),before,'다음 순간');
    if(width===390){
     assert.equal(await stage.evaluate(e=>e.classList.contains('moments-info-open')),true,'다음 순간에도 정보 판 열림 유지');
     await info.evaluate(el=>el.click());
     assert.equal(await stage.evaluate(e=>e.classList.contains('moments-info-open')),false,'정보 판 다시 닫힘');
    }
   }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
  }
 }finally{await browser.close();}
});
test('#1354 재생 불가 오류의 플레이어 제거 및 안내 분리',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  for(const [width,height] of [[390,844],[1440,900]])for(const code of [100,101,150]){
   const h=await boot(browser,{width,height,theme:'night'});
   try{
    await h.page.evaluate(code=>{
     const f=document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)');
     window.dispatchEvent(new MessageEvent('message',{source:f.contentWindow,data:JSON.stringify({event:'onError',data:code})}));
    },code);
    const v=await h.page.locator('#community-moments-panel').evaluate(el=>({
     unavailable:el.querySelector('.moments-stage').dataset.ltMomentUnavailable,
     frameCount:el.querySelectorAll('.moments-frame').length,
     fallbackHeight:el.querySelector('.moments-fallback').getBoundingClientRect().height,
     soundHeight:document.querySelector('.moments-rail .is-sound').getBoundingClientRect().height
    }));
    assert.equal(v.unavailable,'1','재생 불가 상태');
    assert.equal(v.frameCount,0,'안내 카드와 겹칠 플레이어가 없음');
    assert.ok(v.fallbackHeight>=200,'안내 카드 표시');
    assert.equal(v.soundHeight,0,'재생 불가 영상의 소리 단추 숨김');
   }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
  }
 }finally{await browser.close();}
});
// #1352·#1360: 재생 끝 다음 넘김, 구간 순간, 재생 불가 건너뛰기 — 화면 배치는 바꾸지 않는다.
async function sendFromCurrent(page, payload) {
  const handle = await page.$('#community-moments-panel .moments-frame:not(.moments-next)');
  assert.ok(handle, '지금 재생 중인 플레이어가 있다');
  const frame = await handle.contentFrame();
  await frame.evaluate(p => window.parent.postMessage(JSON.stringify(p), '*'), payload);
}
const momentId = (page) => page.evaluate(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId || '');

test('#1352 동작: 재생이 끝나면 구간 순간도 다음 순간으로 넘어간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const h = await boot(browser, { width, height, theme: 'night' });
      try {
        const before = await momentId(h.page);
        assert.equal(before, IDS[0], '첫 순간(구간 있음)에서 시작');
        await sendFromCurrent(h.page, { event: 'onStateChange', info: 0 });
        await h.page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId !== id, before, { timeout: 5000 });
        assert.equal(await momentId(h.page), IDS[1], '구간이 있어도 다음으로 넘어간다');
        assert.equal(await h.page.evaluate(() => history.length >= 1), true, '페이지 기록은 유지된다');
        const frames = await h.page.evaluate(() => document.querySelectorAll('#community-moments-panel .moments-frame').length);
        assert.ok(frames <= 2, `동시에 있는 플레이어는 최대 2개(${frames})`);
      } finally { await h.ctx.close(); await new Promise((r) => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1352 동작: 연속 재생 선택을 끄면 구간 반복을 유지한다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night', init: () => localStorage.setItem('lt41.momentAutoNext', '0') });
    try {
      const before = await momentId(h.page);
      await sendFromCurrent(h.page, { event: 'onStateChange', info: 0 });
      await h.page.waitForTimeout(700);
      assert.equal(await momentId(h.page), before, '꺼져 있으면 다음으로 넘어가지 않는다');
    } finally { await h.ctx.close(); await new Promise((r) => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1360 동작: 재생 불가 알림 100·101·150은 1.5초 뒤 다음으로 넘어간다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const code of [100, 101, 150]) {
      const h = await boot(browser, { width, height, theme: 'night' });
      try {
        const before = await momentId(h.page);
        await sendFromCurrent(h.page, { event: 'onError', data: code });
        await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentUnavailable === '1', null, { timeout: 5000 });
        const notice = await h.page.evaluate(() => {
          const f = document.querySelector('#community-moments-panel .moments-fallback');
          const n = f?.querySelector('.lt-fallback-notice');
          const t = f?.querySelector('.lt-fallback-title');
          if (!n) return { text: '', overlap: true };
          const a = n.getBoundingClientRect(), b = t?.getBoundingClientRect();
          return { text: n.textContent, overlap: !!b && a.top < b.bottom && a.bottom > b.top };
        });
        assert.match(notice.text, /영상을 볼 수 없어요/);
        assert.equal(notice.overlap, false, '문구가 제목과 겹치지 않는다');
        assert.equal(await h.page.locator('#community-moments-panel .moments-rail-button.is-sound').isVisible(), false, '소리 단추가 숨는다');
        await h.page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId !== id, before, { timeout: 5000 });
        assert.equal(await momentId(h.page), IDS[1], `${code}: 다음 순간으로 넘어간다`);
      } finally { await h.ctx.close(); await new Promise((r) => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1352 동작: 마지막 순간에서 끝나도 멈추고 다음 것을 더 찾는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night' });
    try {
      const panel = h.page.locator('#community-moments-panel');
      for (let i = 0; i < IDS.length - 1; i += 1) await step(h.page, panel, 1440, 1);
      const before = await momentId(h.page);
      assert.equal(before, IDS[IDS.length - 1], '마지막 순간이다');
      await sendFromCurrent(h.page, { event: 'onStateChange', info: 0 });
      await h.page.waitForTimeout(2200);
      assert.equal(await momentId(h.page), before, '더 불러올 것이 없으면 그대로 멈춘다');
    } finally { await h.ctx.close(); await new Promise((r) => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1286 휴대폰 실제 터치 밀기: 위 띠·영상 옆 여백·정보 판, 영상은 가로채지 않음', {skip:REQUIRE?false:skip,timeout:240000}, async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  for(const theme of ['night','garden']){
   const h=await boot(browser,{width:390,height:844,theme});
   try{
    const page=h.page,stage=page.locator('.moments-stage');
    await page.locator('.moments-info-button').evaluate(el=>el.click());
    const cdp=await h.ctx.newCDPSession(page);
    const point=async(area)=>{
     return page.evaluate(area=>{
      const panel=document.querySelector('#community-moments-panel');
      const stage=panel.querySelector('.moments-stage');
      const frame=panel.querySelector('.moments-frame:not(.moments-next)');
      const toolbar=document.querySelector('.moments-toolbar');
      const context=panel.querySelector('.moments-context');
      const rect=area==='toolbar'?toolbar.getBoundingClientRect():area==='context'?context.getBoundingClientRect():area==='video'?frame.getBoundingClientRect():stage.getBoundingClientRect();
      for(let yi=1;yi<=9;yi++)for(let xi=1;xi<=9;xi++){
       const x=rect.left+rect.width*(area==='margin'?[.01,.02,.03,.97,.98,.99,.01,.98,.99][xi-1]:xi/10),y=rect.top+rect.height*yi/10;
       if(x<1||x>innerWidth-1||y<1||y>innerHeight-1)continue;
       const el=document.elementFromPoint(x,y);
       if(!el)continue;
       if(area==='video'&&el===frame)return{x:Math.round(x),y:Math.round(y)};
       if(area==='toolbar'&&toolbar.contains(el)&&!el.closest('button,a,input,select,textarea'))return{x:Math.round(x),y:Math.round(y)};
       if(area==='context'&&context.contains(el)&&!el.closest('button,a,input,select,textarea'))return{x:Math.round(x),y:Math.round(y)};
       if(area==='margin'&&stage.contains(el)&&!el.closest('.moments-media,.moments-context,.moments-nav,.moments-rail,button,a,input,select,textarea'))return{x:Math.round(x),y:Math.round(y)};
      }
      return null;
     },area);
    };
    const swipe=async(p,up)=>{
     const start={x:p.x,y:p.y},end={x:p.x,y:Math.max(8,Math.min(836,p.y+(up?-100:100)))};
     // 시작 지점이 화면 끝에 가까우면 반대쪽으로 충분히 이동한다.
     if(Math.abs(end.y-start.y)<65)end.y=start.y+(up?-70:70);
     const touch=(pos)=>[{x:pos.x,y:pos.y,id:1}];
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:touch(start)});
     for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:touch({x:start.x,y:start.y+(end.y-start.y)*i/5})});
     await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    };
    // #1767: 오른쪽 위 ×를 없애 도구 줄에는 정보 단추만 남았다. 도구 줄에서 단추가 아닌 빈 시작점을 찾던 검사는
    // 그 자리가 사라졌으므로 도구 줄을 빼고, 대신 '트리' 단추가 그대로인지와 여백·정보 판 밀기를 잰다.
    assert.equal(await page.locator('.moments-toolbar .moments-close-button').count(),0,'도구 줄 × 없음');
    assert.equal(await page.locator('.moments-rail-button[aria-label="트리"]').count(),1,'트리 단추 유지');
    for(const area of ['margin','context']){
     const p=await point(area);
     assert.ok(p,theme+' '+area+' 실제 노출된 밀기 시작점');
     const before=await stage.getAttribute('data-lt-moments-id');
     await swipe(p,true);
     await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId!==id,before);
     const after=await stage.getAttribute('data-lt-moments-id');
     assert.notEqual(after,before,theme+' '+area+' 위 밀기 다음 순간');
     await swipe(p,false);
     await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId!==id,after);
     assert.equal(await stage.getAttribute('data-lt-moments-id'),before,theme+' '+area+' 아래 밀기 이전 순간');
    }
    const video=await point('video');
    assert.ok(video,theme+' 영상 iframe 실제 터치 지점');
    const before=await stage.getAttribute('data-lt-moments-id');
    await swipe(video,true);
    assert.equal(await stage.getAttribute('data-lt-moments-id'),before,theme+' 영상 위 밀기는 서비스 전환 안 함');
    assert.equal(await page.locator('.moments-swipe-layer').count(),0,'영상 위 투명 밀기 층 없음');
   }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
  }
 }finally{await browser.close();}
});


// #1847: 실제 유튜브 임베드처럼 끝 신호(onStateChange)는 '구독' 명령을 받은 뒤에만 보낸다.
// 진행 정보(infoDelivery)는 구독과 상관없이 온다. 시험에서는 두 신호를 따로 보내 각각의 길을 본다.
const FAKE_PLAYER = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#000"><script>
window.__subscribed=false;window.__listening='';window.__commands=[];
window.addEventListener('message',event=>{
 if(event.source!==window.parent)return;
 let d;try{d=typeof event.data==='string'?JSON.parse(event.data):event.data}catch{return}
 if(!d)return;
 if(d.event==='listening'){window.__listening=String(d.id||'');return}
 if(d.event==='command'){window.__commands.push({func:d.func,args:d.args||[]});if(d.func==='addEventListener'&&(d.args||[])[0]==='onStateChange')window.__subscribed=true}
});
const send=p=>window.parent.postMessage(JSON.stringify(p),'*');
const info=s=>({playerState:s,currentTime:window.__time||0,duration:100});
window.__onStateChange=s=>{if(window.__subscribed)send({event:'onStateChange',info:s})};
window.__infoDelivery=s=>send({event:'infoDelivery',info:info(s)});
window.__state=s=>{window.__onStateChange(s);window.__infoDelivery(s)};
</script></body>`;
const currentPlayer = async (page) => {
  const handle = await page.$('#community-moments-panel .moments-frame:not(.moments-next)');
  assert.ok(handle, '지금 재생 중인 플레이어가 있다');
  return handle.contentFrame();
};
const waitMoment = (page, before) => page.waitForFunction(id => (document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId || '') !== id, before, { timeout: 5000 });
const waitSubscribed = (frame) => frame.waitForFunction(() => window.__subscribed === true, null, { timeout: 8000 });
const waitStage = (page) => page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });

test('#1847 끝 신호는 구독 뒤에 온다: 구독을 청하고, 끝나면 기본으로 다음 순간, 연속으로 매번 넘어가며 중복 끝은 한 칸만', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night', fake: true });
    try {
      let frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      const got = await frame.evaluate(() => ({ listening: window.__listening, commands: window.__commands.map(c => c.func) }));
      assert.ok(got.commands.includes('addEventListener'), '끝 신호 구독 명령을 보낸다');
      const frameId = await h.page.evaluate(() => document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)').id);
      assert.equal(got.listening, frameId, '듣기 명령에 플레이어 id를 함께 보낸다');
      assert.equal(await momentId(h.page), IDS[0], '첫 순간에서 시작');
      await frame.evaluate(() => window.__onStateChange(0));
      await waitMoment(h.page, IDS[0]);
      assert.equal(await momentId(h.page), IDS[1], '기본은 다음 순간으로 넘어간다');
      frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__onStateChange(0));
      await waitMoment(h.page, IDS[1]);
      assert.equal(await momentId(h.page), IDS[2], '두 번째 끝도 다음으로');
      frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => { window.__onStateChange(0); window.__onStateChange(0); });
      await waitMoment(h.page, IDS[2]);
      await h.page.waitForTimeout(800);
      assert.equal(await momentId(h.page), IDS[3], '같은 끝 신호가 두 번 와도 한 칸만 넘어간다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1847 끝 신호가 진행 정보(infoDelivery 상태 0)로만 와도 다음 순간으로 넘어간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 390, height: 844, theme: 'night', fake: true });
    try {
      const frame = await currentPlayer(h.page);
      await frame.evaluate(() => window.__infoDelivery(0));
      await waitMoment(h.page, IDS[0]);
      assert.equal(await momentId(h.page), IDS[1], '진행 정보의 끝 신호로도 다음 순간');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1847 끝나면 단추: 390·1440 × 밤·정원에서 영상과 겹치지 않고 글자가 잘리지 않는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const h = await boot(browser, { width, height, theme });
      try {
        const look = await h.page.evaluate(() => {
          const b = document.querySelector('#community-panel .moments-toolbar .moments-end-toggle');
          const f = document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)');
          if (!b || !f) return null;
          const r = b.getBoundingClientRect(), fr = f.getBoundingClientRect();
          const cross = (a, c) => !(a.right <= c.left || a.left >= c.right || a.bottom <= c.top || a.top >= c.bottom);
          const others = [...document.querySelectorAll('#community-panel .community-top-row button, #community-panel .community-top-row a')].filter(x => x !== b && !b.contains(x) && getComputedStyle(x).display !== 'none' && x.getBoundingClientRect().width > 0).map(x => x.getBoundingClientRect());
          return { text: b.textContent, label: b.getAttribute('aria-label'), w: r.width, h: r.height, font: parseFloat(getComputedStyle(b).fontSize), overVideo: cross(r, fr), overOthers: others.filter(o => cross(r, o)).length, clipped: b.scrollWidth > b.clientWidth, inside: r.left >= 0 && r.right <= innerWidth };
        });
        assert.ok(look, width + 'x' + height + ' ' + theme + ' 끝나면 단추 있음');
        assert.equal(look.text, '끝나면: 다음', '처음에는 다음');
        assert.equal(look.label, '끝나면: 다음', '읽기 이름도 같은 글');
        assert.ok(look.font >= 12, '글자 12px 이상(' + look.font + ')');
        assert.ok(look.h >= 44, '누름 높이 44px 이상(' + look.h + ')');
        assert.equal(look.overVideo, false, '영상 위에 놓이지 않는다');
        assert.equal(look.overOthers, 0, '위쪽 다른 단추와 겹치지 않는다');
        assert.equal(look.clipped, false, '글자가 잘리지 않는다');
        assert.equal(look.inside, true, '화면 안에 있다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1847 끝나면 반복: 단추로 바꾸면 새로고침 뒤에도 반복이고, 반복이면 같은 순간을 구간 시작부터 다시 튼다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night', fake: true });
    try {
      const toggle = h.page.locator('#community-panel .moments-toolbar .moments-end-toggle');
      await toggle.click();
      assert.equal(await toggle.textContent(), '끝나면: 반복', '누르면 반복으로 바뀐다');
      assert.equal(await h.page.evaluate(() => localStorage.getItem('lt41.momentAutoNext')), '0', '반복은 0으로 기억');
      let frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      const before = await momentId(h.page);
      await frame.evaluate(() => window.__state(0));
      await h.page.waitForTimeout(1200);
      assert.equal(await momentId(h.page), before, '반복이면 같은 순간에 머문다');
      const cmds = await frame.evaluate(() => window.__commands.filter(c => c.func === 'seekTo' || c.func === 'playVideo'));
      assert.ok(cmds.some(c => c.func === 'seekTo' && c.args[0] === 5 && c.args[1] === true), '구간이 있는 순간은 구간 시작(5초)으로 되감는다: ' + JSON.stringify(cmds));
      assert.ok(cmds.some(c => c.func === 'playVideo'), '다시 재생한다');
      await frame.evaluate(() => window.__infoDelivery(1)); // 재생이 다시 시작되면 다음 끝을 기다린다
      await h.page.reload({ waitUntil: 'load' });
      await waitStage(h.page);
      assert.equal(await toggle.textContent(), '끝나면: 반복', '새로고침 뒤에도 반복 유지');
      frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      const again = await momentId(h.page);
      await frame.evaluate(() => window.__state(0));
      await h.page.waitForTimeout(1200);
      assert.equal(await momentId(h.page), again, '새로고침 뒤에도 같은 순간');
      await frame.evaluate(() => window.__infoDelivery(1));
      await toggle.click();
      assert.equal(await toggle.textContent(), '끝나면: 다음', '다시 누르면 다음');
      assert.equal(await h.page.evaluate(() => localStorage.getItem('lt41.momentAutoNext')), '1', '다음은 1로 기억');
      frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__state(0));
      await waitMoment(h.page, again);
      assert.equal(await momentId(h.page), IDS[1], '다음으로 바꾼 뒤에는 다음 순간');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1847 다음 순간은 지금 보는 범위(특정 트리) 안에서만 넘어간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const treeShare = 'treeA1847';
    const list = items.map((item, i) => (i < 3 ? { ...item, shareId: treeShare, date: '2026-11-0' + (i + 1) } : item));
    const treeMoments = list.slice(0, 3).map(m => ({ id: m.id, videoId: m.videoId, parentId: null, date: m.date, type: 'youtube', url: m.url, title: m.title }));
    const h = await boot(browser, {
      width: 1440, height: 900, theme: 'night', fake: true, list,
      tree: { shareId: treeShare, title: '팬 트리 A', moments: treeMoments },
      init: () => localStorage.setItem('lt41.momentScope', JSON.stringify({ scope: 'tree', shareId: 'treeA1847' }))
    });
    try {
      const panel = h.page.locator('#community-moments-panel');
      await h.page.waitForFunction(() => document.querySelector('.moments-card-position')?.textContent?.includes('/3'), null, { timeout: 10000 });
      await step(h.page, panel, 1440, 1);
      await step(h.page, panel, 1440, 1);
      assert.equal(await momentId(h.page), IDS[2], '트리의 마지막 순간');
      const frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__state(0));
      await h.page.waitForFunction(() => !document.querySelector('.moments-owner-end')?.hidden, null, { timeout: 10000 });
      assert.equal(await momentId(h.page), '', '트리 밖의 순간으로 넘어가지 않고 끝 화면에 머문다');
      assert.match(await panel.locator('.moments-owner-end p').textContent(), /이 트리의 순간을 모두 봤어요/, '트리 끝 화면 문구');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1847 다 본 묶음의 끝에서 끝나면 다음 묶음의 첫 순간으로 넘어간다(같은 순간을 다시 틀지 않는다)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const extra = [13, 14].map(n => ({ ...items[1], id: 'moment-v' + String(n).padStart(10, '0'), videoId: 'v' + String(n).padStart(10, '0'), shareId: 'share' + String(n).padStart(20, '0'), title: '세로 순간 ' + n, startSeconds: null, endSeconds: null }));
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night', fake: true, paged: true, list: items.map(i => ({ ...i, startSeconds: null, endSeconds: null })).concat(extra) });
    try {
      const panel = h.page.locator('#community-moments-panel');
      for (let i = 0; i < 11; i += 1) await step(h.page, panel, 1440, 1);
      assert.equal(await momentId(h.page), IDS[11], '첫 묶음(12개)의 마지막');
      const frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__state(0));
      await waitMoment(h.page, IDS[11]);
      assert.equal(await momentId(h.page), 'v0000000013', '다음 묶음의 첫 순간으로 넘어간다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

// #1935(기대값 변경): 휴대폰 세로에서는 위·아래 단추를 화면에서 뺀다(밀어서 넘긴다). 화면 낭독기와 키보드로는 그대로 닿아야 한다 —
// 낭독기 목록에 남고(display·aria-hidden 없음), Tab으로 초점을 받으면 44px로 영상 밖에 보이며, Enter와 위·아래 화살표 키로 넘어간다.
test('#1847·#1935 휴대폰 세로: 위·아래 단추는 화면에서 빠지되 낭독기·키보드로 닿고 넘어가며, 단추 줄 위에서 밀어도 넘어간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 390, height: 844, theme: 'night', fake: true });
    try {
      const page = h.page, panel = page.locator('#community-moments-panel');
      const stepBoxes = () => page.evaluate(() => {
        const f = document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)').getBoundingClientRect();
        return [...document.querySelectorAll('#community-moments-panel .moments-rail .moments-step')].map(s => {
          const r = s.getBoundingClientRect(), cs = getComputedStyle(s);
          return { label: s.getAttribute('aria-label'), display: cs.display, hidden: s.hidden || s.getAttribute('aria-hidden') === 'true', opacity: cs.opacity, w: r.width, h: r.height, focused: document.activeElement === s,
            inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight,
            onVideo: r.left < f.right && r.right > f.left && r.top < f.bottom && r.bottom > f.top };
        });
      });
      const steps = await stepBoxes();
      assert.deepEqual(steps.map(s => s.label), ['이전 순간', '다음 순간'], '레일에 이전·다음 두 단추(읽기 이름)');
      for (const s of steps) {
        assert.notEqual(s.display, 'none', s.label + ' 낭독기 목록에 남는다');
        assert.equal(s.hidden, false, s.label + ' 숨김 표시 없음');
        assert.ok(s.opacity === '0' && s.w <= 1 && s.h <= 1, s.label + ' 화면에는 그리지 않는다: ' + JSON.stringify(s));
      }
      await page.keyboard.press('Tab');
      await panel.locator('.moments-step').nth(1).evaluate(el => el.focus());
      const shown = (await stepBoxes())[1];
      assert.equal(shown.focused, true, '다음 단추에 초점');
      assert.ok(shown.opacity === '1' && shown.w >= 44 && shown.h >= 44 && shown.inside && !shown.onVideo, '초점을 받으면 44px로 영상 밖에 보인다: ' + JSON.stringify(shown));
      await page.keyboard.press('Enter');
      await waitMoment(page, IDS[0]);
      assert.equal(await momentId(page), IDS[1], '키보드로 누른 다음 단추로 다음 순간');
      await panel.locator('.moments-step').nth(0).evaluate(el => el.focus());
      await page.keyboard.press('Enter');
      await waitMoment(page, IDS[1]);
      assert.equal(await momentId(page), IDS[0], '키보드로 누른 이전 단추로 이전 순간');
      await page.keyboard.press('ArrowDown');
      await waitMoment(page, IDS[0]);
      assert.equal(await momentId(page), IDS[1], '아래 화살표 키로 다음 순간');
      await page.keyboard.press('ArrowUp');
      await waitMoment(page, IDS[1]);
      assert.equal(await momentId(page), IDS[0], '위 화살표 키로 이전 순간');
      await page.evaluate(() => document.activeElement?.blur());
      const cdp = await h.ctx.newCDPSession(page);
      const rail = await page.locator('#community-moments-panel .moments-rail').boundingBox();
      const start = { x: rail.x + rail.width / 2, y: rail.y + rail.height * 0.5 };
      const swipe = async (dy) => {
        const end = { x: start.x, y: start.y + dy };
        const touch = (pos) => [{ x: pos.x, y: pos.y, id: 1 }];
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touch(start) });
        for (let i = 1; i <= 5; i += 1) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touch({ x: start.x, y: start.y + (end.y - start.y) * i / 5 }) });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      };
      await swipe(-120);
      await waitMoment(page, IDS[0]);
      assert.equal(await momentId(page), IDS[1], '레일 위에서 위로 밀면 다음 순간');
      await swipe(120);
      await waitMoment(page, IDS[1]);
      assert.equal(await momentId(page), IDS[0], '레일 위에서 아래로 밀면 이전 순간');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});


// #1845 2번(아티스트별 보기): 보는 범위 메뉴에서 가수를 고른다. 그 가수 순간만 나오고, 이 기기에 기억하고, 끝나면 그 가수 안에서 이어 간다.
const ARTIST_IDS = { '아이유': IDS.filter((_, i) => i % 3 !== 0), '다른가수': IDS.filter((_, i) => i % 3 === 0) };
const artistMenuGeometry = (page) => page.evaluate(() => {
  const menu = document.querySelector('#community-panel .moments-scope-menu');
  const target = [...document.querySelectorAll('#community-moments-panel .moments-card-tree, #community-moments-panel .moments-tree-name')].find(el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none');
  const r = target.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const m = menu.getBoundingClientRect();
  return {
    coversTree: menu.contains(hit),
    inside: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight,
    buttonHeights: [...menu.querySelectorAll('.moments-scope-chip, .moments-artist-chip')].filter(el => getComputedStyle(el).display !== 'none').map(el => Math.round(el.getBoundingClientRect().height)),
  };
});

test('#1845 2번 아티스트별 보기: 고르기→그 가수만→끝나도 그 가수 안→새로고침 뒤 유지→전체로 되돌리기(390·844·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 600000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const key = width + 'x' + height + ' ' + theme;
      const h = await boot(browser, { width, height, theme, fake: true });
      try {
        const page = h.page, panel = page.locator('#community-moments-panel');
        const hist0 = await page.evaluate(() => history.length);
        await page.locator('.moments-scope-trigger').evaluate(el => el.click());
        const geo = await artistMenuGeometry(page);
        assert.equal(geo.coversTree, false, key + ' 메뉴가 열려도 카드의 트리 단추를 가리지 않음');
        assert.equal(geo.inside, true, key + ' 메뉴가 화면 안');
        assert.ok(geo.buttonHeights.every(hh => hh >= 44), key + ' 메뉴 단추 높이 44px 이상: ' + geo.buttonHeights.join(','));
        await page.locator('.moments-artist-chip', { hasText: '아이유' }).evaluate(el => el.click());
        await page.waitForFunction(() => (document.querySelector('.moments-scope-trigger')?.textContent || '').includes('아이유'), null, { timeout: 5000 });
        await waitMoment(page, IDS[0]);
        assert.equal(await momentId(page), IDS[1], key + ' 고른 가수의 첫 순간');
        assert.equal(await page.evaluate(() => history.length), hist0, key + ' 가수 고르기는 기록을 늘리지 않음');
        // 끝나면 다음도 그 가수 안에서 이어진다: 첫 순간이 끝나면 같은 가수의 둘째 순간
        const firstFrame = await currentPlayer(page);
        await waitSubscribed(firstFrame);
        await firstFrame.evaluate(() => window.__state(0));
        await waitMoment(page, IDS[1]);
        assert.equal(await momentId(page), IDS[2], key + ' 끝나면 다음도 그 가수 안(둘째 순간)');
        const seen = [IDS[1], IDS[2]];
        for (let i = 2; i < ARTIST_IDS['아이유'].length; i += 1) {
          const before = await momentId(page);
          await panel.locator('.moments-step').nth(1).click();
          await waitMoment(page, before);
          seen.push(await momentId(page));
        }
        assert.deepEqual(seen, ARTIST_IDS['아이유'], key + ' ▼로 넘기면 그 가수 순간만 차례대로');
        // 마지막 순간이 끝나도 다른 가수로 넘어가지 않고 그 자리에 머문다
        const frame = await currentPlayer(page);
        await waitSubscribed(frame);
        await frame.evaluate(() => window.__state(0));
        await page.waitForTimeout(2200);
        assert.equal(await momentId(page), ARTIST_IDS['아이유'].at(-1), key + ' 끝나도 그 가수 안에 머묾');
        // 새로고침 뒤에도 같은 가수
        await page.reload({ waitUntil: 'load' });
        await waitStage(page);
        assert.match(await page.locator('.moments-scope-trigger').textContent(), /아이유/, key + ' 새로고침 뒤 범위 단추에 가수');
        assert.equal(await momentId(page), IDS[1], key + ' 새로고침 뒤에도 고른 가수의 첫 순간');
        // 전체로 되돌리면 원래대로
        await page.locator('.moments-scope-trigger').evaluate(el => el.click());
        await page.locator('.moments-artist-chip[data-artist=""]').evaluate(el => el.click());
        await page.waitForFunction(() => !(document.querySelector('.moments-scope-trigger')?.textContent || '').includes('·'), null, { timeout: 5000 });
        await page.waitForTimeout(500);
        assert.equal(await momentId(page), IDS[0], key + ' 전체로 되돌리면 처음 순간');
        assert.equal(await page.evaluate(() => localStorage.getItem('lt41.momentArtist')), null, key + ' 전체는 기억을 지움');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1845 2번 주소의 가수는 기억보다 먼저 쓰고, 주소로 열어도 기억은 바꾸지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 1440, height: 900, theme: 'night', fake: true, init: () => localStorage.setItem('lt41.momentArtist', JSON.stringify({ artist: '다른가수' })) });
    try {
      assert.equal(await momentId(h.page), IDS[0], '기억한 다른가수의 첫 순간(IDS[0])');
      await h.page.evaluate(() => { location.hash = '#explore/moments?scope=all&artist=' + encodeURIComponent('아이유'); });
      await waitMoment(h.page, IDS[0]);
      assert.equal(await momentId(h.page), IDS[1], '주소의 가수(아이유)가 기억보다 이긴다');
      assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /아이유/, '범위 단추도 주소의 가수');
      assert.equal(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentArtist')).artist), '다른가수', '주소로 연 것은 기억을 바꾸지 않는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1845 2번 트리와 가수를 함께 고르면 그 트리 안의 그 가수 순간만 나오고 끝나도 밖으로 나가지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const treeShare = 'treeA1845';
    const list = items.map((item, i) => (i < 4 ? { ...item, shareId: treeShare, date: '2026-11-0' + (i + 1) } : item));
    const treeMoments = list.slice(0, 4).map(m => ({ id: m.id, videoId: m.videoId, parentId: null, date: m.date, type: 'youtube', url: m.url, title: m.title }));
    const h = await boot(browser, {
      width: 1440, height: 900, theme: 'night', fake: true, list,
      tree: { shareId: treeShare, title: '팬 트리 A', moments: treeMoments },
      init: () => localStorage.setItem('lt41.momentScope', JSON.stringify({ scope: 'tree', shareId: 'treeA1845' }))
    });
    try {
      const page = h.page, panel = page.locator('#community-moments-panel');
      await page.waitForFunction(() => document.querySelector('.moments-card-position')?.textContent?.includes('/4'), null, { timeout: 10000 });
      await page.locator('.moments-scope-trigger').evaluate(el => el.click());
      await page.locator('.moments-artist-chip', { hasText: '아이유' }).evaluate(el => el.click());
      await page.waitForFunction(() => (document.querySelector('.moments-scope-trigger')?.textContent || '').includes('아이유'), null, { timeout: 5000 });
      await waitMoment(page, IDS[0]);
      assert.equal(await momentId(page), IDS[1], '트리 안의 아이유 첫 순간(IDS[1])');
      await panel.locator('.moments-step').nth(1).click();
      await waitMoment(page, IDS[1]);
      assert.equal(await momentId(page), IDS[2], '트리 안의 아이유 둘째 순간(IDS[2]) — IDS[3]은 다른 가수라 건너뜀');
      const frame = await currentPlayer(page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__state(0));
      await page.waitForFunction(() => !document.querySelector('.moments-owner-end')?.hidden, null, { timeout: 10000 });
      assert.equal(await momentId(page), '', '끝나도 트리 밖(IDS[4]…)이나 다른 가수로 나가지 않고 끝 화면에 머문다');
      assert.match(await panel.locator('.moments-owner-end p').textContent(), /이 트리의 순간을 모두 봤어요/, '트리+가수 끝 화면 문구');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});


// #1855(숨김)과 #1845 2번(가수)은 함께 적용된다: 숨긴 순간은 가수 목록에서도 빠지고, 가수의 순간이 모두 숨겨지면 안내를 보인다.
test('#1855·#1845 숨긴 순간은 고른 가수에서도 빠지고, 가수의 순간이 모두 숨겨지면 "보이는 순간이 없어요"(390·1440)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1440]) {
      const key = String(width);
      // 시험 값은 Node에서 만들어 문자열 스크립트로 넣는다(페이지 안에서는 IDS를 볼 수 없다).
      const hideOne = `localStorage.setItem('lt41.viewerHide', ${JSON.stringify(JSON.stringify({ trees: [], moments: ['moment-' + IDS[1]] }))});`;
      const h = await boot(browser, { width, height: width === 390 ? 844 : 900, theme: 'night', fake: true, init: hideOne });
      try {
        const page = h.page, panel = page.locator('#community-moments-panel');
        await page.locator('.moments-scope-trigger').evaluate(el => el.click());
        const kinds = await page.locator('#community-panel .moments-scope-menu > *').evaluateAll(nodes => nodes.filter(n => getComputedStyle(n).display !== 'none').map(n => n.classList.contains('moments-hide-clear') ? 'clear' : n.classList.contains('moments-still-toggle') ? 'still' : n.classList.contains('moments-artist-list') ? 'artists' : n.classList.contains('moments-scope-heading') ? 'heading' : 'scope'));
        assert.deepEqual(kinds, ['scope', 'scope', 'heading', 'artists', 'still', 'clear'], key + ' 메뉴 순서: 범위 → 가수 → 사진 글 → 숨긴 것 모두 다시 보기');
        const geo = await artistMenuGeometry(page);
        assert.equal(geo.coversTree, false, key + ' 숨김 단추가 붙어도 메뉴가 카드의 트리 단추를 가리지 않음');
        await page.locator('.moments-artist-chip', { hasText: '아이유' }).evaluate(el => el.click());
        await waitMoment(page, IDS[0]);
        const expected = ARTIST_IDS['아이유'].filter(id => id !== IDS[1]);
        assert.equal(await momentId(page), expected[0], key + ' 가수 + 숨김: 숨긴 IDS[1]은 건너뛴 첫 아이유 순간');
        const seen = [await momentId(page)];
        for (let i = 1; i < expected.length; i += 1) {
          const before = await momentId(page);
          await panel.locator('.moments-step').nth(1).click();
          await waitMoment(page, before);
          seen.push(await momentId(page));
        }
        assert.deepEqual(seen, expected, key + ' 숨긴 순간은 가수 안에서도 빠진다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }

      const hideArtist = `localStorage.setItem('lt41.viewerHide', ${JSON.stringify(JSON.stringify({ trees: [], moments: ARTIST_IDS['아이유'].map(id => 'moment-' + id) }))});`;
      const h2 = await boot(browser, { width, height: width === 390 ? 844 : 900, theme: 'night', fake: true, init: hideArtist });
      try {
        const page = h2.page;
        await page.locator('.moments-scope-trigger').evaluate(el => el.click());
        await page.locator('.moments-artist-chip', { hasText: '아이유' }).evaluate(el => el.click());
        await page.locator('.moments-empty:not([hidden])').waitFor({ state: 'visible', timeout: 10000 });
        assert.match(await page.locator('.moments-empty').textContent(), /보이는 순간이 없어요/, key + ' 고른 가수가 모두 숨김이면 안내');
        assert.equal(await page.locator('.moments-stage').isHidden(), true, key + ' 안내가 나오면 판은 비운다');
      } finally { await h2.ctx.close(); await new Promise(r => h2.server.close(r)); }
    }
  } finally { await browser.close(); }
});

// #1845 2번: 844×390 가로 휴대폰에서 열린 범위 메뉴는 레일 위쪽 단추를 덮는다(드롭다운). 메뉴가 닫히면 단추가 제자리로 돌아온다.
test('#1845 2번 844×390: 열린 범위 메뉴만 레일 위쪽 단추를 덮고, 닫으면 단추가 제자리로 돌아온다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 844, height: 390, theme: 'night', fake: true });
    try {
      const page = h.page;
      const rail = () => page.evaluate(() => [...document.querySelectorAll('#community-moments-panel .moments-rail .moments-rail-button')].filter(b => b.getBoundingClientRect().width > 0).map(b => {
        const r = b.getBoundingClientRect();
        return { label: b.getAttribute('aria-label'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), hit: b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
      }));
      const before = await rail();
      assert.ok(before.length >= 5, '레일 단추가 보인다');
      assert.ok(before.every(b => b.hit), '닫힌 상태에서는 모든 레일 단추가 눌린다');
      await page.locator('.moments-scope-trigger').evaluate(el => el.click());
      assert.equal(await page.locator('#community-panel .moments-scope-menu').isVisible(), true, '범위 메뉴가 열린다');
      const open = await rail();
      const covered = open.filter(b => !b.hit).map(b => b.label);
      assert.ok(covered.length >= 1, '열린 메뉴가 레일 위쪽 단추를 덮는다(확인된 드롭다운 동작): ' + covered.join(','));
      await page.locator('.moments-scope-trigger').evaluate(el => el.click());
      assert.equal(await page.locator('#community-panel .moments-scope-menu').isHidden(), true, '닫으면 메뉴가 숨는다');
      const after = await rail();
      assert.deepEqual(after.map(b => [b.label, b.x, b.y, b.w, b.h]), before.map(b => [b.label, b.x, b.y, b.w, b.h]), '닫은 뒤 레일 단추 자리는 그대로');
      assert.ok(after.every(b => b.hit), '닫은 뒤에는 모든 레일 단추가 다시 눌린다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

// #1844: 로그아웃 방문자가 순간 화면에서 'ⓘ 정보'를 눌러도 아무 변화가 없었다.
// 정보 판을 여는 입구는 이 단추 하나뿐이다(PC는 왼쪽 판을 늘 보이고, 휴대폰은 이 단추로 연다).
// #1470이 미디어 조건 밖에 같은 display:none을 한 번 더 넣어 휴대폰에서도 단추가 사라졌다.
test('#1844 방문자: 휴대폰은 ⓘ 정보로 순간 정보를 열고 닫고, PC는 왼쪽 판을 늘 보인다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
 if (skip) assert.fail(skip);
 const browser = await chromium.launch({ headless: true });
 try {
  for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
   const h = await boot(browser, { width, height, theme });
   try {
    const page = h.page, key = width + '/' + theme;
    const info = page.locator('.moments-toolbar .moments-info-button');
    const context = page.locator('#community-moments-panel .moments-context');
    const stage = page.locator('#community-moments-panel .moments-stage');
    assert.equal(await info.isVisible(), width === 390, key + ' ⓘ 정보는 휴대폰에서만 보인다');
    if (width === 1440) {
     assert.ok((await context.boundingBox()).height > 0, key + ' PC는 왼쪽 정보 판이 늘 보인다');
     assert.match(await context.innerText(), /세로 순간 1/, key + ' PC 정보 판에 그 순간 제목');
     continue;
    }
    const box = await info.boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44, key + ' ⓘ 정보 누름 영역 44px 이상: ' + JSON.stringify(box));
    const row = await page.evaluate(() => { const r = document.querySelector('.community-top-row'); return { h: r.getBoundingClientRect().height, overflow: r.scrollWidth - r.clientWidth }; });
    assert.equal(Math.round(row.h), 48, key + ' 위 줄 높이 48px');
    assert.ok(row.overflow <= 1, key + ' 위 줄 가로 넘침 0: ' + row.overflow);
    assert.equal(await context.isVisible(), false, key + ' 처음에는 정보 판이 접혀 있다');
    await info.click();
    assert.equal(await stage.evaluate(e => e.classList.contains('moments-info-open')), true, key + ' ⓘ 정보로 정보 판이 열린다');
    assert.ok((await context.boundingBox()).height > 0, key + ' 열린 정보 판 높이');
    assert.match((await context.innerText()).replace(/\s+/g, ' '), /세로 순간 1/, key + ' 열린 정보 판에 그 순간 제목');
    assert.equal(await info.getAttribute('aria-expanded'), 'true', key + ' 열림 상태를 단추에 알린다');
    // #1844: 정보 판을 열어도 오른쪽 여덟 단추가 모두 판 안에 보이고 눌린다(넘쳐 잘리던 위쪽 단추 회귀 방지).
    const actions = await stage.evaluate(el => {
     const rail = el.querySelector('.moments-rail');
     const box = rail.getBoundingClientRect();
     const frame = el.querySelector('.moments-frame:not(.moments-next)').getBoundingClientRect();
     return [...rail.querySelectorAll('.moments-rail-button, .moments-step')].map(node => {
      const r = node.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { label: node.getAttribute('aria-label'), w: r.width, h: r.height, clipped: r.top < box.top - 1 || r.bottom > box.bottom + 1, onVideo: r.left < frame.right && r.right > frame.left && r.top < frame.bottom && r.bottom > frame.top, hit: node === hit || node.contains(hit) };
     });
    });
    assert.equal(actions.length, 8, key + ' 동작 단추 여덟(여섯 조작 + 위·아래)');
    for (const a of actions) {
     assert.ok(a.w >= 44 && a.h >= 44, key + ' 누름 영역 44px 이상: ' + a.label);
     assert.equal(a.clipped, false, key + ' 판 밖으로 잘리지 않는다: ' + a.label);
     assert.equal(a.onVideo, false, key + ' 영상을 가리지 않는다: ' + a.label);
     assert.equal(a.hit, true, key + ' 실제 좌표에서 눌린다: ' + a.label);
    }
    const shot = process.env.LT_1844_CAPTURE || '';
    if (shot) { const {mkdirSync} = await import('node:fs'); mkdirSync(shot, {recursive: true}); await page.screenshot({path: shot + '/' + width + '-' + theme + '-info-open.png', animations: 'disabled'}); }
    await info.click();
    assert.equal(await stage.evaluate(e => e.classList.contains('moments-info-open')), false, key + ' 다시 눌러 닫힌다');
    assert.equal(await context.isVisible(), false, key + ' 닫힌 정보 판');
    assert.equal(await info.getAttribute('aria-expanded'), 'false', key + ' 닫힘 상태를 단추에 알린다');
   } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  }
 } finally { await browser.close(); }
});

// #1845 2번: 정보 판이 열린 휴대폰에서 보는 범위 메뉴(가수 목록 포함)를 열어도 레일·카드 트리 단추와 겹치지 않는다.
test('#1845 2번 휴대폰 정보 판이 열린 채 범위 메뉴를 열면 레일·카드 트리 단추와 겹치지 않는다(390×844 · 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const theme of ['night', 'garden']) {
      const h = await boot(browser, { width: 390, height: 844, theme, fake: true });
      try {
        const page = h.page, key = '390×844 ' + theme;
        const stage = page.locator('#community-moments-panel .moments-stage');
        await page.locator('.moments-toolbar .moments-info-button').click();
        assert.equal(await stage.evaluate(e => e.classList.contains('moments-info-open')), true, key + ' 정보 판이 열린다');
        await page.locator('.moments-scope-trigger').evaluate(el => el.click());
        const geo = await page.evaluate(() => {
          const shown = (el) => { const cs = getComputedStyle(el); return el.getBoundingClientRect().width > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; };
          const box = (el) => { const r = el.getBoundingClientRect(); return { label: el.getAttribute('aria-label') || el.textContent.trim().slice(0, 12), left: r.left, top: r.top, right: r.right, bottom: r.bottom }; };
          const crosses = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          const menu = document.querySelector('#community-panel .moments-scope-menu');
          const m = box(menu);
          const rail = [...document.querySelectorAll('#community-moments-panel .moments-rail button')].filter(shown).map(box);
          const trees = [...document.querySelectorAll('#community-moments-panel .moments-card-tree')].filter(shown).map(box);
          return {
            menuOpen: shown(menu),
            inside: m.left >= 0 && m.right <= innerWidth && m.top >= 0 && m.bottom <= innerHeight,
            artists: [...menu.querySelectorAll('.moments-artist-chip[data-artist]')].filter(shown).length,
            railCount: rail.length,
            treeCount: trees.length,
            railHits: rail.filter(b => crosses(m, b)).map(b => b.label),
            treeHits: trees.filter(b => crosses(m, b)).map(b => b.label),
          };
        });
        assert.equal(geo.menuOpen, true, key + ' 범위 메뉴가 열린다');
        assert.ok(geo.inside, key + ' 메뉴가 화면 안에 있다');
        assert.ok(geo.artists >= 2, key + ' 메뉴 안에 가수 목록이 보인다: ' + geo.artists);
        assert.ok(geo.railCount >= 2, key + ' 정보 판이 열린 레일 단추가 보인다: ' + geo.railCount);
        assert.equal(geo.treeCount, 1, key + ' 카드 트리 단추가 보인다');
        assert.deepEqual(geo.railHits, [], key + ' 메뉴가 레일 단추와 겹치지 않는다');
        assert.deepEqual(geo.treeHits, [], key + ' 메뉴가 카드 트리 단추와 겹치지 않는다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

const still1859 = n => ({ ...items[0], id: 'still-1859-' + n, videoId: 'lt_' + String(n).padStart(8, '0'), title: '사진 글 순간 ' + n, url: 'https://www.youtube.com/shorts/lt_' + String(n).padStart(8, '0'), thumbnail: '', startSeconds: null, endSeconds: null });
test('#1859 기본 영상만: 사진 글뿐인 첫 묶음을 건너뛰고 끝 신호로 다음 영상까지', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const list = [...Array.from({length:11}, (_, i) => still1859(i+1)), { ...still1859(12), videoId: '', url: '' }, ...items.slice(0, 6)];
    const h = await boot(browser, { width:390, height:844, theme:'night', fake:true, paged:true, list });
    try {
      assert.equal(await momentId(h.page), IDS[0], '기본에 영상 없는 순간이 나오지 않는다');
      const frame = await currentPlayer(h.page);
      await waitSubscribed(frame);
      await frame.evaluate(() => window.__onStateChange(0));
      await waitMoment(h.page, IDS[0]);
      assert.equal(await momentId(h.page), IDS[1], '끝나면 다음 영상으로 간다');
    } finally { await h.ctx.close(); await new Promise(r=>h.server.close(r)); }
  } finally { await browser.close(); }
});
test('#1859 사진 글 선택·6초·손대면 멈춤·반복·기기 기억(390·844·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless:true });
  const capture = process.env.LT_1859_CAPTURE || '';
  if (capture) mkdirSync(capture,{recursive:true});
  try {
    for (const [width,height] of [[390,844],[844,390],[1440,900]]) for (const theme of ['night','garden']) {
      const key=width+'x'+height+'-'+theme;
      const list=[...Array.from({length:12},(_,i)=>still1859(i+1)),...items.slice(0,8)];
      const h=await boot(browser,{width,height,theme,fake:true,paged:true,list});
      try {
        const {page}=h, panel=page.locator('#community-moments-panel');
        const stage=panel.locator('.moments-stage'), timer=panel.locator('.moments-still-countdown');
        const trigger=page.locator('.moments-scope-trigger'), toggle=page.locator('.moments-still-toggle');
        const next=panel.locator('.moments-step').nth(1), prev=panel.locator('.moments-step').nth(0);
        const move=async(button,want)=>{await button.click();await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===id,want,{timeout:5000});};
        assert.equal(await momentId(page),IDS[0],key+' 기본 첫 영상');
        assert.equal(await timer.isHidden(),true,key+' 영상에 시간 표시 없음');
        await trigger.click();
        assert.equal(await toggle.getAttribute('aria-pressed'),'false',key+' 기본 끄기');
        await toggle.scrollIntoViewIfNeeded();
        const geometry=await toggle.evaluate(node=>{
          const rect=node.getBoundingClientRect(),menu=node.parentElement.getBoundingClientRect();
          const overlap=(a,b)=>Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
          return {width:rect.width,height:rect.height,inside:menu.left>=0&&menu.top>=0&&menu.right<=innerWidth+1&&menu.bottom<=innerHeight+1,
            buttonInside:rect.left>=0&&rect.top>=0&&rect.right<=innerWidth+1&&rect.bottom<=innerHeight+1,
            overlap:[...node.parentElement.querySelectorAll('button')].filter(b=>b!==node&&b.getClientRects().length).reduce((sum,b)=>sum+overlap(rect,b.getBoundingClientRect()),0)};
        });
        assert.ok(geometry.width>=44&&geometry.height>=44&&geometry.inside&&geometry.buttonInside,key+' 메뉴 누름 영역 및 화면 안 '+JSON.stringify(geometry));
        assert.equal(geometry.overlap,0,key+' 메뉴 단추 겹침 0');
        if(capture)await page.screenshot({path:join(capture,key+'-menu.png')});
        await toggle.click();
        await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===id&&!document.querySelector('.moments-stage').hidden,IDS[0],{timeout:15000});
        for(const id of IDS.slice(1,4))await move(next,id);
        // 경과 시간은 단조 시계로 잰다(Date.now는 자체 실행기 WSL2에서 3.585초씩 뛰어 6.0초가 9.6초로 보였다)
        const start=performance.now();
        await move(next,still1859(1).videoId);
        assert.equal(await stage.getAttribute('data-lt-moment-kind'),'still',key+' 네 영상 뒤 사진 글');
        assert.equal(await panel.locator('.moments-frame:not(.moments-next)').count(),0,key+' 사진 글에 재생 iframe 없음');
        await timer.waitFor({state:'visible'});
        assert.match(await timer.textContent(),/다음까지 [56]초/,key+' 남은 시간 표시');
        assert.equal(await panel.locator('.moments-fallback:not([hidden])').count(),1,key+' 영상 없는 글 카드 표시');
        if(width===390){
          const gap=await panel.locator('.moments-fallback .lt-fallback-head').evaluate(node=>{
            const tree=node.closest('.moments-card').querySelector('.moments-card-tree');
            return node.getBoundingClientRect().top-tree.getBoundingClientRect().bottom;
          });
          assert.ok(gap>=0,key+' 사진 글 머리와 트리 이름 겹침 없음 '+gap);
        }
        if(capture)await page.screenshot({path:join(capture,key+'-still.png')});
        await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===id,IDS[4],{timeout:9000});
        const elapsed=Math.round(performance.now()-start);
        assert.ok(elapsed>=5500&&elapsed<9000,key+' 6초 자동 이동 '+elapsed);
        await move(prev,still1859(1).videoId);
        if(width===390&&theme==='night')await page.locator('.moments-info-button').click();
        else if(width===390)await panel.locator('.moments-media').dispatchEvent('touchstart',{touches:[]});
        else await panel.locator('.moments-media').click({position:{x:20,y:100}});
        assert.equal(await timer.getAttribute('data-mode'),'paused',key+' 손대면 멈춤');
        await page.waitForTimeout(6200);
        assert.equal(await momentId(page),still1859(1).videoId,key+' 멈춘 뒤 자동 이동 없음');
        await page.locator('.moments-end-toggle').click();
        assert.equal(await timer.getAttribute('data-mode'),'repeat',key+' 반복 머무름');
        if(capture)await page.screenshot({path:join(capture,key+'-repeat.png')});
        await page.waitForTimeout(6200);
        assert.equal(await momentId(page),still1859(1).videoId,key+' 반복이면 자동 이동 없음');
        await page.reload({waitUntil:'load'});await waitStage(page);
        await trigger.click();
        assert.equal(await toggle.getAttribute('aria-pressed'),'true',key+' 새로고침 뒤 사진 글 켜기 기억');
        assert.equal(await page.locator('.moments-end-toggle').textContent(),'끝나면: 반복',key+' 반복 기억');
        console.log('#1859 '+key+' 6초 이동 '+elapsed+'ms, 메뉴 '+geometry.width+'×'+geometry.height);
      } finally {await h.ctx.close();await new Promise(r=>h.server.close(r));}
    }
  } finally {await browser.close();}
});

test('#1859 사진 글 혼합은 묶음 사이에도 영상 네 개당 하나, 사진뿐인 범위 및 숨김 유지', async()=>{
  const {createStillMomentMixer,playableMomentVideoId}=await import('../public/v41/community-moments-media.mjs');
  const mixer=createStillMomentMixer(), stills=[still1859(1),still1859(2),{...still1859(3),videoId:'',url:''}];
  assert.equal(playableMomentVideoId(stills[0]),'');
  assert.equal(playableMomentVideoId(stills[2]),'');
  assert.deepEqual(mixer.append(stills,{include:false}),[]);
  assert.deepEqual(mixer.append(stills,{include:true}),[]);
  assert.deepEqual(mixer.append(items.slice(0,2),{include:true}),items.slice(0,2));
  assert.deepEqual(mixer.append(items.slice(2,4),{include:true,visible:x=>x.id!==stills[0].id}),[...items.slice(2,4),stills[1]]);
  assert.deepEqual(mixer.append(items.slice(4,8),{include:true}),[...items.slice(4,8),stills[2]]);
  mixer.reset();assert.deepEqual(mixer.append(stills,{include:true,exhausted:true}),stills);
  mixer.reset();assert.deepEqual(mixer.append([...stills,...items.slice(0,2)],{include:true,exhausted:true}),[...items.slice(0,2),stills[0]]);
});

// #1864: 기록자 단위로 숨기면 쇼츠에서 그 기록자의 순간이 빠지고, 카드 메뉴에서 고른다.
test('#1864 기록자 안 보기: 쇼츠에서 그 기록자가 빠지고 카드 메뉴에 한 줄이 는다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const list = items.map((item, i) => ({ ...item, owner: { handle: i < 2 ? 'wind_garden' : 'other_garden' } }));
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      const h = await boot(browser, {
        width, height, theme: 'night', list, member: true,
        serverHides: [{ kind: 'owner', id: 'other_garden', at: 1 }],
        init: () => localStorage.setItem('lt41.viewerHide', JSON.stringify({ trees: [], moments: [], owners: [{ id: 'other_garden', at: 1 }] }))
      });
      try {
        assert.equal(await momentId(h.page), IDS[0], '숨기지 않은 기록자의 첫 순간에서 시작');
        await h.page.locator(width <= 780 ? '.moments-card-tree' : '.moments-tree-owner').click();
        const menu = h.page.locator('#community-moments-panel .moments-owner-menu');
        await menu.waitFor({ state: 'visible', timeout: 5000 });
        const hideOwner = menu.getByRole('button', { name: '이 사람 안 보기' });
        assert.equal(await hideOwner.count(), 1, '트리 그만 보기와 같은 메뉴에 한 줄');
        assert.equal(await hideOwner.isVisible(), true, '그 줄이 보인다');
        const serverWrites = [];
        h.page.on('request', req => { if (req.method() === 'PUT' && /\/api\/community\/me\/viewer-hides\/owner\//.test(req.url())) serverWrites.push(req.url()); });
        await hideOwner.click();
        await h.page.waitForFunction(() => {
          const empty = document.querySelector('#community-moments-panel .moments-empty');
          return !!empty && !empty.hidden;
        }, null, { timeout: 10000 });
        await h.page.waitForTimeout(200);
        assert.equal(serverWrites.some(url => url.endsWith('/owner/wind_garden')), true, '회원의 기록자 숨김은 서버 목록에 저장된다(#1918 40번)');
        assert.match(await h.page.locator('#community-moments-panel .moments-empty').textContent(), /숨긴 트리·순간/);
      } finally { await h.ctx.close(); await new Promise((r) => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

// #1864: 둘러보기, 쇼츠, 설정은 같은 기기 목록을 함께 쓴다.
test('#1864 둘러보기와 쇼츠의 기록자 안 보기, 팔로우 범위와 설정에서 다시 보기', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  let browser;
  const base = 'http://127.0.0.1:' + server.address().port;
  const capture = process.env.LT_1864_CAPTURE;
  if (capture) mkdirSync(capture, { recursive: true });
  const owners = ['wind_garden', 'next_garden', 'other_garden'];
  const shareTitles = ['바람의 트리', '정원의 트리', '다른 트리'];
  const shares = owners.map((handle, index) => ({
    shareId: items[index].shareId, title: shareTitles[index], owner: { handle },
    cover: { type: 'memo', title: '공개 순간' }, stats: {}, momentCount: index === 0 ? 2 : 1
  }));
  const rows = [0, 0, 1, 2].map((index, moment) => ({
    ...items[moment], shareId: shares[index].shareId, treeTitle: shareTitles[index],
    owner: shares[index].owner, startSeconds: null, endSeconds: null
  }));
  const followed = owners.slice(0, 2);
  const memberTree = createTree({ subject: '내 기록', title: '시험 트리', date: '2026-11-20' });
  // 회원의 '안 보기' 목록은 서버가 기억한다(실제 서버처럼) — 방문 화면에서 나온 뒤 다시 읽어도 남는다.
  let memberHides = [];

  async function open(width, height, theme, member, run) {
    memberHides = [];
    const ctx = await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',hasTouch:width===390,isMobile:width===390});
    try {
      await ctx.addInitScript(value => {localStorage.setItem('lt41.theme',value);localStorage.setItem('lt41.tips.firstTree','1');},theme);
      await ctx.route('**/*', route => {
        const url = new URL(route.request().url());
        const path = url.pathname;
        const json = (value, status = 200) => route.fulfill({status, json:value});
        if (url.origin !== base) return url.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
        if (path === '/api/workspace') return member
          ? json({revision:1,state:{version:1,trees:[memberTree],prefs:{theme}},subject:'test-hide-member',writeSubjectBound:true})
          : json({},401);
        if (path === '/api/account') return member ? json({subject:'test-hide-member'}) : json({},401);
        if (path === '/api/account/handle') return member ? json({handle:'local_viewer'}) : json({},401);
        if (path === '/api/community/me/follows') return json({items:followed.map(handle => ({handle}))});
        if (member && path === '/api/community/me/viewer-hides' && route.request().method() === 'GET') return json({items:memberHides});
        const hideMatch = member && path.match(/^\/api\/community\/me\/viewer-hides\/(tree|moment|owner)\/([^/]+)$/);
        if (hideMatch) {
          const [, kind, raw] = hideMatch, id = decodeURIComponent(raw);
          memberHides = memberHides.filter(row => !(row.kind === kind && row.id === id));
          if (route.request().method() === 'PUT') memberHides.push({kind, id, ...(route.request().postDataJSON() || {})});
          return json({ok:true});
        }
        if (path.startsWith('/api/community/follows/')) return json({following:followed.includes(path.split('/').at(-1))});
        const scope = url.searchParams.get('scope');
        const owner = url.searchParams.get('owner');
        const allowed = item => (!owner || item.owner.handle === owner) && (scope !== 'follow' || followed.includes(item.owner.handle));
        if (path === '/api/public/moments') {
          const exclude = (url.searchParams.get('exclude') || '').split(',');
          const matching = rows.filter(item => allowed(item) && !exclude.includes(item.videoId));
          return json({items:matching,total:matching.length,groups:[]});
        }
        if (path === '/api/community/shares') {
          const matching = shares.filter(allowed);
          return json({items:matching,totalVisible:matching.length,groups:[],groupsAll:[],...(owner ? {owner:{handle:owner,treeCount:matching.length}} : {})});
        }
        // #1443 3단계: 트리 카드는 방문하기로 들어간다 — 방문 읽기(트리 아이디 = 공유 아이디)와 방문 화면 창의 숫자.
        if (path.startsWith('/api/public/visits/')) {
          const share = shares.find(row => path.endsWith('/' + row.shareId));
          if (!share) return json({}, 404);
          const tree = createTree({ subject: share.title, date: '2026-11-20', note: '공개 순간', emotion: '설렘' });
          tree.id = share.shareId; tree.title = share.title;
          return json({visit:{shareId:share.shareId,view:'book',entryMomentId:tree.moments[0].id,owner:share.owner,prefs:{}},tree,shelf:[]});
        }
        if (/^\/api\/community\/shares\/[^/]+\/stats$/.test(path)) return json({stats:{favorites:0,hearts:0,comments:0,favored:false,hearted:false,reactions:{},mine:[]}});
        if (path.startsWith('/api/')) return json({items:[],comments:[]});
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(base+'/v41/'+(member?'?account=1':'')+'#explore/moments',{waitUntil:'load'});
      if(member)await page.waitForFunction(()=>window.LT41?.source==='server',null,{timeout:20000});
      const stage = page.locator('.moments-stage');
      const ownerMenu = page.locator('.moments-owner-menu');
      const openOwner = () => page.locator(width === 390 ? '.moments-card-tree' : '.moments-tree-owner').click();
      const waitMoment = item => page.waitForFunction(id => {
        const stage = document.querySelector('.moments-stage');
        return !stage?.hidden && stage?.dataset.ltMomentsId === id;
      },item.videoId,{timeout:15000});
      const treeScope = page.locator('.community-tree-scope');
      const scopeLabel = page.locator('.moments-scope-trigger');
      const followMoments = async () => {
        await scopeLabel.click();
        await page.locator('.moments-scope-menu [data-scope="follow"]').click();
      };
      const followTrees = async () => {
        await treeScope.locator('summary').click();
        await treeScope.getByRole('button',{name:'팔로우',exact:true}).click();
      };
      const listCount = count => page.waitForFunction(n => document.querySelectorAll('#community-list .community-card').length === n,count,{timeout:15000});
      const treeCard = index => page.locator('.community-card[data-share-id="'+shares[index].shareId+'"]');
      // #1443 3단계: 트리 카드는 옛 미리보기 창 대신 방문하기 — ⋯(신고·숨기기·기록자 안 보기)는 방문 화면 '댓글·반응' 창에 있다.
      const openTreeMenu = async () => {
        await treeCard(0).click();
        await page.waitForFunction(id => location.hash.startsWith('#visit/' + id + '/') && window.LT41?.visitReadOnly === true, shares[0].shareId, {timeout:20000});
        await page.locator('#lt-visitor-social').click();
        await page.locator('#community-preview[open] .community-more-button').click();
      };
      const shot = label => capture && page.screenshot({path:join(capture,width+'x'+height+'-'+theme+'-'+label+'.png'),animations:'disabled'});
      await waitMoment(rows[0]);
      await run({page,stage,ownerMenu,openOwner,waitMoment,scopeLabel,followMoments,followTrees,listCount,treeCard,openTreeMenu,shot});
    } finally { await ctx.close(); }
  }

  try {
    browser = await chromium.launch({headless:true,args:['--lt-viewer-hide-1864-takeover']});
    for (const [width,height] of [[390,844],[1440,900]]) for (const theme of ['night','garden']) {
      await open(width,height,theme,true,async({page,stage,ownerMenu,openOwner,waitMoment,scopeLabel,followMoments,followTrees,listCount,treeCard,openTreeMenu,shot}) => {
        await followMoments();
        await waitMoment(rows[0]);
        await openOwner();
        await ownerMenu.getByRole('button',{name:'이 순간 그만 보기',exact:true}).click();
        await waitMoment(rows[1]);
        await openOwner();
        await ownerMenu.getByRole('button',{name:'팔로우 끊기',exact:true}).waitFor();
        const entry = ownerMenu.getByRole('button',{name:'이 사람 안 보기',exact:true});
        const button = await entry.boundingBox();
        assert.ok(button && button.width>=44 && button.height>=44, '기록자 안 보기의 누름 영역');
        await shot('01-owner-menu');
        await ownerMenu.getByRole('button',{name:'이 사람 순간만 보기',exact:true}).click();
        await waitMoment(rows[1]);
        await openOwner();
        await entry.click();
        await waitMoment(rows[2]);
        assert.match(await scopeLabel.textContent(), /팔로우/);
        assert.equal(await stage.getAttribute('data-lt-moments-id'),rows[2].videoId);
        await clickCommunityTab(page,'trees');
        await listCount(2);
        assert.equal(await treeCard(0).count(),0,'기록자의 트리가 기본 목록에서도 빠진다');
        await followTrees();
        await listCount(1);
        await treeCard(1).waitFor();
        assert.equal(await treeCard(0).count(),0,'팔로우 트리 목록에서 안 보기가 이긴다');
        await shot('02-list-hidden');
        await page.locator('.community-search-toggle').click();
        await page.locator('#community-query').fill('바람');
        await page.locator('#community-query').press('Enter');
        await listCount(2);
        await treeCard(0).waitFor();
        await page.locator('.community-search-close').click();
        await listCount(1);

        await openHeaderSettings(page,{menuTimeout:5000});
        await page.locator('#settings-tab-records').click();
        const settings = page.locator('#settings-viewer-hide-list');
        const ownerRow = settings.getByRole('group',{name:/이 사람 · .*@wind_garden/});
        const momentRow = settings.getByRole('group',{name:/순간 · 세로 순간 1/});
        await ownerRow.waitFor({timeout:10000});
        await momentRow.waitFor({timeout:10000});
        assert.equal(await settings.getByRole('group').count(),2);
        await settings.scrollIntoViewIfNeeded();
        await shot('03-settings');
        await ownerRow.getByRole('button',{name:/다시 보기$/}).click();
        assert.equal(await ownerRow.count(),0);
        assert.equal(await momentRow.count(),1,'기록자만 복원하고 따로 뺀 순간은 유지한다');
        await page.getByRole('button',{name:'계정 설정 닫기'}).click();
        await listCount(2);
        await treeCard(0).waitFor();
        await shot('04-list-restored');
        await clickCommunityTab(page,'moments');
        await waitMoment(rows[1]);
        await clickCommunityTab(page,'trees');
        await openHeaderSettings(page,{menuTimeout:5000});
        await page.locator('#settings-tab-records').click();
        await momentRow.getByRole('button',{name:/다시 보기$/}).click();
        await page.getByRole('button',{name:'계정 설정 닫기'}).click();
        await clickCommunityTab(page,'moments');
        await waitMoment(rows[0]);

        await clickCommunityTab(page,'trees');
        await listCount(2);
        await openTreeMenu();
        await page.locator('#community-preview').getByRole('button',{name:'이 사람 안 보기',exact:true}).click();
        // 뒤로 가기로 보던 둘러보기(팔로우 범위 그대로)에 돌아간다. 창을 ⋯ 안 단추로 닫으면 창을 열 때 쌓인 '뒤로 = 창 닫기'
        // 기록 칸이 남으므로(셸 창 공통 규칙, #1765 시험과 같다) 둘러보기 주소에 닿을 때까지 되짚는다(최대 4칸).
        let backToExplore = false;
        for (let step = 0; step < 4 && !backToExplore; step += 1) {
          await page.goBack();
          backToExplore = await page.waitForFunction(() => location.hash.startsWith('#explore') && document.getElementById('community-panel')?.open === true && window.LT41?.visitReadOnly !== true, null, {timeout:5000}).then(() => true).catch(() => false);
        }
        assert.equal(backToExplore, true, '방문 화면에서 뒤로 가기로 보던 둘러보기에 돌아온다');
        await listCount(1);
        assert.equal(await treeCard(0).count(),0,'방문 화면 댓글·반응 창의 ⋯에서도 기록자를 뺄 수 있다');
        await clickCommunityTab(page,'moments');
        await waitMoment(rows[2]);
        console.log('#1864',width,height,theme,'통과');
      });
    }
    for(const [width,height] of [[390,844],[1440,900]]) {
      await open(width,height,'night',false,async({page,ownerMenu,openOwner,listCount,openTreeMenu})=>{
        await openOwner();
        const prompt = ownerMenu.locator('.lt-login-prompt');
        await prompt.getByRole('link',{name:'로그인',exact:true}).waitFor({timeout:10000});
        assert.equal(await ownerMenu.locator('.moments-owner-hide:visible').count(),0);
        await clickCommunityTab(page,'trees');
        await listCount(3);
        await openTreeMenu();
        const preview = page.locator('#community-preview');
        await preview.locator('.community-more-panel .lt-login-prompt').getByRole('link',{name:'로그인',exact:true}).waitFor({timeout:10000});
        assert.equal(await preview.getByRole('button',{name:'이 사람 안 보기',exact:true}).count(),0);
        assert.equal(await page.evaluate(()=>localStorage.getItem('lt41.viewerHide')),null);
      });
    }
  } finally {
    try { await browser?.close(); } finally { await new Promise(resolve => server.close(resolve)); }
  }
});


// #1935: 휴대폰 쇼츠 — 단추 줄(공감·댓글·담기·트리·공유·소리)은 영상 아래 한 줄, 주인 알약은 영상 위 빈 띠, 알림은 영상 밖.
// 플레이어 크기는 예전 그대로다: 카드 상자는 (폭-32)×(높이-48) 그대로이고, 재생기 틀은 그 카드 안에 그림을 맞춰 넣은 크기와 같다
// (예전에 유튜브·사진이 카드 안에 그리던 넓이). 글 순간은 영상이 없으므로 카드 폭 그대로 위아래 띠만큼 짧아진다.
// #1935 대표 결정(기대값 변경): 세로 영상이 아래·위 띠에 단추 한 줄(52px)도 받지 못하는 짧은 화면(360×640 남는 높이 8.9px, 390×664 0px)은
// 평소 '작게' — 영상을 모자란 만큼만 줄여(43.1px·52px) 알약을 맨 앞에 합친 한 줄을 영상 밖 아래에 둔다. 예전 배치(tight)로 가는 길은 없다.
const PHOTO_1935 = { ...items[0], id: 'photo-1935', videoId: 'lt_photo1935', thumbnail: 'https://i.ytimg.com/vi/photo1935ab/hqdefault.jpg', url: '', startSeconds: null, endSeconds: null };
const TEXT_1935 = { ...PHOTO_1935, id: 'text-1935', videoId: 'lt_text01935', thumbnail: '' };
const THUMB_1935 = (route) => route.request().url().includes('photo1935') ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="720" height="960"><rect width="720" height="960" fill="#2b5d8a"/><circle cx="360" cy="420" r="200" fill="#f3d9a4"/></svg>' }) : THUMB(route);
const KINDS_1935 = {
  portrait: { list: items.map(x => ({ ...x, vertical: true })), ratio: 9 / 16 },
  landscape: { list: items.map(x => ({ ...x, vertical: false })), ratio: 16 / 9 },
  photo: { list: [PHOTO_1935], ratio: 3 / 4, still: true },
  text: { list: [TEXT_1935], ratio: 0, still: true },
};
const geometry1935 = (page) => page.evaluate(() => {
  const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const shown = el => { if (!el || !el.getClientRects().length) return false; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false; } return true; };
  const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
  const stage = document.querySelector('#community-moments-panel .moments-stage');
  const kind = stage.dataset.ltMomentKind;
  const frame = document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)');
  const fallback = document.querySelector('#community-moments-panel .moments-fallback:not([hidden])');
  const poster = document.querySelector('#community-moments-panel .moments-poster');
  const player = kind === 'video' ? frame : fallback || poster;
  const p = box(player);
  const parts = [...document.querySelectorAll('#community-moments-panel .moments-rail button, #community-moments-panel .moments-card-tree, #community-moments-panel .moments-still-countdown, #toast')]
    .filter(shown).map(el => ({ name: el.id === 'toast' ? '알림' : (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 16), ...box(el) })).filter(b => b.w > 1 && b.h > 1);
  return { bands: stage.dataset.ltMomentsBands || '', fit: stage.dataset.ltMomentsFit || '', kind, playing: stage.dataset.ltPlaying, card: box(document.querySelector('#community-moments-panel .moments-card')), player: p,
    natural: poster && poster.naturalWidth ? poster.naturalWidth / poster.naturalHeight : 0,
    parts: parts.map(b => ({ ...b, overlap: Math.round(area(b, p)) })), vw: innerWidth, vh: innerHeight };
});
test('#1935 휴대폰 쇼츠: 여섯 화면 크기 × 세로·가로 영상·사진·글에서 단추·알약·알림과 플레이어 겹침 0, 플레이어 크기 그대로(짧은 화면 세로 영상은 작게)(재생 전·재생 중)', { skip: REQUIRE ? false : skip, timeout: 600000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const report = [];
  try {
    for (const [width, height] of [[390, 844], [390, 740], [360, 800], [412, 915], [360, 640], [390, 664]]) for (const [kind, spec] of Object.entries(KINDS_1935)) {
      const key = width + 'x' + height + '·' + kind;
      const h = await boot(browser, { width, height, theme: 'night', fake: true, list: spec.list, thumb: THUMB_1935, init: spec.still ? () => localStorage.setItem('lt41.momentIncludeStill', '1') : null });
      try {
        const page = h.page;
        if (kind === 'photo') await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-poster')?.naturalWidth > 0, null, { timeout: 10000 });
        const states = [['재생 전', await geometry1935(page)]];
        if (!spec.still) {
          const frame = await currentPlayer(page);
          await frame.evaluate(() => window.__state(1));
          await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltPlaying === '1', null, { timeout: 5000 });
          states.push(['재생 중', await geometry1935(page)]);
        }
        await page.locator('#community-moments-panel .moments-rail-button[aria-label="공유"]').evaluate(el => el.click());
        await page.locator('#toast:not([hidden])').waitFor({ timeout: 5000 });
        states.push(['알림', await geometry1935(page)]);
        for (const [state, g] of states) {
          const k = key + '·' + state;
          assert.equal(Math.round(g.card.w), width - 32, k + ' 카드 폭 그대로 ' + JSON.stringify(g.card));
          assert.equal(Math.round(g.card.h), height - 48, k + ' 카드 높이 그대로 ' + JSON.stringify(g.card));
          const ratio = kind === 'photo' ? g.natural : spec.ratio;
          const short = kind === 'portrait' && ((width === 360 && height === 640) || (width === 390 && height === 664));
          assert.equal(g.fit, short ? 'small' : '', k + ' 짧은 화면 판정(세로 영상 아래·위 띠 52px 미만)');
          if (ratio) {
            // 예전에 카드 안에 그려지던 그림 크기(카드에 맞춰 넣은 크기)와 같다.
            const fitW = Math.min(g.card.w, g.card.h * ratio), fitH = Math.min(g.card.h, g.card.w / ratio);
            if (short) {
              // 작게: 틀 높이 = 카드 높이 - 52px(단추 한 줄). 줄인 양 = 52 - 예전에 남던 높이.
              const smallH = Math.min(g.card.h - 52, g.card.w / ratio), smallW = smallH * ratio;
              assert.ok(Math.abs(g.player.w - smallW) < 0.1 && Math.abs(g.player.h - smallH) < 0.1, k + ' 작게: 단추 한 줄만큼만 줄인다: ' + JSON.stringify({ player: g.player, smallW, smallH }));
              assert.ok(Math.abs((fitH - g.player.h) - (52 - (g.card.h - fitH))) < 0.1, k + ' 줄인 양 = 모자란 양: ' + (fitH - g.player.h));
            } else {
              assert.ok(Math.abs(g.player.w - fitW) < 0.1 && Math.abs(g.player.h - fitH) < 0.1, k + ' 플레이어 크기 그대로: ' + JSON.stringify({ player: g.player, fitW, fitH, bands: g.bands }));
            }
          } else {
            assert.equal(Math.round(g.player.w), width - 32, k + ' 글 카드 폭 그대로');
          }
          for (const part of g.parts) {
            assert.ok(part.w >= 44 || part.name === '알림' || /^(다음|멈춤|반복)/.test(part.name), k + ' 누름 영역 44px 이상: ' + JSON.stringify(part));
            assert.ok(part.x >= 0 && part.r <= g.vw + 0.5 && part.y >= 0 && part.b <= g.vh + 0.5, k + ' 화면 안: ' + JSON.stringify(part));
          }
          const overlap = g.parts.reduce((sum, part) => sum + part.overlap, 0);
          report.push(k + ' [' + g.bands + (g.fit ? '·' + g.fit : '') + '] 플레이어 ' + Math.round(g.player.w * 10) / 10 + '×' + Math.round(g.player.h * 10) / 10 + ' 겹침 ' + overlap);
          assert.notEqual(g.bands, 'tight', k + ' 띠 배치(예전 배치로 가는 길 없음)');
          assert.deepEqual(g.parts.filter(part => part.overlap > 0), [], k + ' 단추·알약·알림과 플레이어 겹침 0');
          const tree = g.parts.find(part => part.name === '트리 주인과 트리 이름');
          if (g.bands === 'split') assert.ok(tree && tree.b <= g.player.y, k + ' 주인 알약은 영상 위 띠: ' + JSON.stringify(tree));
          if (g.bands === 'joined') assert.ok(tree && tree.y >= g.player.b, k + ' 합친 줄: 주인 알약은 영상 아래 줄 맨 앞: ' + JSON.stringify(tree));
          const rail = g.parts.filter(part => part.name !== '트리 주인과 트리 이름' && part.name !== '알림');
          assert.ok(rail.length >= 5 && rail.every(part => part.y >= g.player.b), k + ' 단추 줄은 영상 아래: ' + JSON.stringify(rail));
        }
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
    // 정원 테마: 영상 밖으로 나온 단추·알약은 바탕이 바뀐다 — 실제 뒤 바탕 기준 대비 4.5:1 이상.
    for (const [width, height] of [[390, 844], [390, 740]]) {
      const h = await boot(browser, { width, height, theme: 'garden', fake: true });
      try {
        const looks = await h.page.evaluate(() => {
          const lum = c => { const m = c.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; };
          const opaque = c => { const a = (c.match(/[\d.]+/g) || []).map(Number); return a.length === 3 || a[3] > 0.5; };
          const behind = el => { if (opaque(getComputedStyle(el).backgroundColor)) return getComputedStyle(el).backgroundColor; const r = el.getBoundingClientRect(); for (const n of document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) { if (el.contains(n)) continue; if (/^(IFRAME|IMG)$/.test(n.tagName)) return 'media'; if (opaque(getComputedStyle(n).backgroundColor)) return getComputedStyle(n).backgroundColor; } return 'rgb(0, 0, 0)'; };
          return [...document.querySelectorAll('#community-moments-panel .moments-rail .moments-rail-button, #community-moments-panel .moments-card-tree')].filter(el => el.getBoundingClientRect().width > 1).map(el => {
            const bg = behind(el), fg = getComputedStyle(el).color;
            return { name: el.getAttribute('aria-label'), bg, fg, ratio: bg === 'media' ? 0 : (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05) };
          });
        });
        assert.ok(looks.length >= 7, width + 'x' + height + ' 정원 단추·알약 수 ' + looks.length);
        for (const look of looks) assert.ok(look.ratio >= 4.5, width + 'x' + height + ' 정원 대비 4.5:1 이상: ' + JSON.stringify(look));
        report.push(width + 'x' + height + '·정원 최소 대비 ' + Math.min(...looks.map(l => l.ratio)).toFixed(2));
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); console.log('#1935 ' + report.join('\n#1935 ')); }
});


// ── #1918 쇼츠 동작(12·13·14·22·36·41). 재생기는 시험 대역(FAKE_PLAYER), 서버는 모의 응답만 쓴다. ──
const item1918 = (n, extra = {}) => ({ ...items[n % items.length], id: 'moment-1918-' + n, videoId: 'k' + String(n).padStart(10, '0'), shareId: 'share1918' + String(n).padStart(12, '0'), title: '순간 ' + n, thumbnail: 'https://i.ytimg.com/vi/k' + String(n).padStart(10, '0') + '/oardefault.jpg', vertical: true, startSeconds: null, endSeconds: null, ...extra });
const LIST_1918 = Array.from({ length: 12 }, (_, i) => item1918(i + 1));
async function boot1918(browser, { width = 390, height = 844, list = LIST_1918, member = false, trees = null, viaHome = false, scope = null, my = null, tree = null, reactDelay = 0, sameMoment = null, publicTrees = null } = {}) {
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript(scope => { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.momentInfoOpen', '0'); if (scope) localStorage.setItem('lt41.momentScope', JSON.stringify(scope)); }, scope);
  const calls = { react: [], comments: [] };
  const ownTrees = trees || [createTree({ subject: '시험 기록', title: '내 트리', date: '2026-11-20' })];
  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url()), method = route.request().method();
    if (u.origin !== base) {
      if (/(^|\.)youtube-nocookie\.com$/.test(u.hostname)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_PLAYER });
      return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
    }
    if (member && u.pathname === '/api/workspace') return route.fulfill({ json: { revision: ownTrees.length ? 1 : 0, state: { version: 1, trees: ownTrees }, subject: 'test-1918', writeSubjectBound: true } });
    if (u.pathname === '/api/community/me/moments') return route.fulfill({ json: { items: my || [], total: (my || []).length, groups: [] } });
    if (publicTrees && u.pathname === '/api/community/me/public-trees') return route.fulfill({ json: { ok: true, trees: publicTrees } });
    if (u.pathname === '/api/public/moments') {
      const exclude = new Set(String(u.searchParams.get('exclude') || '').split(',').filter(Boolean));
      const rest = list.filter(i => !exclude.has(i.videoId) && !exclude.has(i.id));
      const page = rest.slice(0, Number(u.searchParams.get('limit') || 12));
      return route.fulfill({ json: { items: page, total: rest.length, groups: [] } });
    }
    if (tree && u.pathname === '/api/public/shares/' + tree.shareId) return route.fulfill({ json: { ok: true, tree: { title: tree.title, subject: tree.title, moments: tree.moments } } });
    const m = u.pathname.match(/^\/api\/community\/shares\/([^/]+)\/moments\/([^/]+)(\/.*)?$/);
    if (m) {
      const tail = m[3] || '';
      if (tail === '/reaction') { calls.react.push(decodeURIComponent(m[2])); if (reactDelay) await new Promise(r => setTimeout(r, reactDelay)); return route.fulfill({ json: { hearts: 7, aiHearts: 0, comments: 0, hearted: method === 'PUT' } }).catch(() => {}); }
      if (tail === '/comments') { if (method === 'POST') calls.comments.push(decodeURIComponent(m[2])); return route.fulfill(method === 'POST' ? { status: 201, json: { comment: { id: 'c-' + calls.comments.length, authorLabel: '나', body: 'x', createdAt: '2026-11-20T00:00:00.000Z' } } } : { json: { comments: [] } }); }
      if (tail === '/same-moment') return route.fulfill({ json: sameMoment ? { peopleCount: 2, aiMemberCount: 0 } : { peopleCount: 0 } });
      if (tail === '/same-moment/trees') return sameMoment?.fail?.() ? route.fulfill({ status: 500, json: { error: { code: 'server_error', message: '잠시 뒤 다시 시도해 주세요.' } } }) : route.fulfill({ json: { items: [{ shareId: 'same1918' + 'x'.repeat(16), title: '같은 순간 트리' }] } });
      if (!tail) return route.fulfill({ json: { hearts: 0, aiHearts: 0, comments: 0, hearted: false } });
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [] } });
    return route.continue();
  });
  const page = await ctx.newPage();
  try {
    if (viaHome) {
      // 트리가 없는 회원은 첫 화면으로 연 뒤 둘러보기로 들어간다(실제 첫 사용 길).
      await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
      await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 20000 });
      await page.evaluate(() => { location.hash = '#explore/moments'; });
    } else await page.goto(base + '/v41/' + (member ? '?account=1' : '') + '#explore/moments', { waitUntil: 'load' });
    if (member) await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 20000 });
    await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
    await waitStage(page);
    return { server, ctx, page, calls };
  } catch (error) { await ctx.close(); await new Promise(r => server.close(r)); throw error; }
}
const rail1918 = (page, label) => page.evaluate(l => document.querySelector('#community-moments-panel .moments-rail-button[aria-label="' + l + '"]').click(), label);
const toastText = (page) => page.evaluate(() => { const t = document.querySelector('#toast'); return t && !t.hidden ? t.textContent.trim() : ''; });
const commentsOpen = (page) => page.evaluate(() => !document.querySelector('#community-moments-panel .moments-comments-dialog').hidden);

test('#1918 12번 댓글을 쓰는 중에는 ↑↓와 끝 신호로 넘어가지 않고, 창을 닫으면 이어 가며, 쓰다 만 글은 다른 순간 창에 남지 않는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot1918(browser);
    try {
      const page = h.page, first = await momentId(page);
      const frame = await currentPlayer(page);
      await waitSubscribed(frame);
      await rail1918(page, '댓글');
      const box = page.locator('#community-moments-panel .moments-comments-dialog textarea');
      await box.fill('이 순간에 쓰는 글');
      await box.press('ArrowDown');
      await box.press('ArrowUp');
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(400);
      assert.equal(await momentId(page), first, '입력 칸의 ↑↓는 순간을 넘기지 않는다');
      assert.equal(await commentsOpen(page), true, '창이 그대로 열려 있다');
      assert.equal(await box.inputValue(), '이 순간에 쓰는 글', '쓰던 글이 그대로');
      await frame.evaluate(() => window.__state(0));
      await page.waitForTimeout(800);
      assert.equal(await momentId(page), first, '쓰는 동안 영상이 끝나도 자동으로 넘기지 않는다');
      assert.equal(await commentsOpen(page), true, '끝나도 창은 닫히지 않는다');
      await page.locator('#community-moments-panel .moments-comments-dialog .moments-add-close').click();
      await waitMoment(page, first);
      assert.equal(await momentId(page), LIST_1918[1].videoId, '창을 닫으면 끝난 순간 다음으로 이어 간다');
      await rail1918(page, '댓글');
      assert.equal(await box.inputValue(), '', '쓰다 만 글은 다른 순간의 창에 남지 않는다');
      assert.deepEqual(h.calls.comments, [], '다른 순간에 댓글을 보내지 않았다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1918 13번 내 순간의 공유 안 한 순간: 공감은 눌린 척하지 않고 안내, 댓글도 안내, 트리는 내 트리의 그 순간(책)으로 간다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const mine = createTree({ subject: '시험 기록', title: '내 트리', date: '2026-11-20' });
    const own = item1918(51, { shareId: null, id: mine.moments[0].id });
    const h = await boot1918(browser, { member: true, trees: [mine], my: [own], scope: { scope: 'mine', shareId: '' } });
    try {
      const page = h.page;
      await page.waitForFunction(() => (document.querySelector('.moments-scope-trigger')?.textContent || '').includes('내 순간'), null, { timeout: 15000 });
      await page.waitForFunction(id => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId === id, own.videoId, { timeout: 15000 });
      await rail1918(page, '마음');
      await page.waitForTimeout(300);
      assert.equal(await page.locator('#community-moments-panel .moments-rail-button.is-heart').getAttribute('aria-pressed'), 'false', '공감은 눌린 척하지 않는다');
      assert.deepEqual(h.calls.react, [], '공감 요청 0');
      assert.match(await toastText(page), /공유하지 않은 내 순간이라 공감을 받을 수 없어요/, '공감 안내');
      await rail1918(page, '댓글');
      await page.waitForTimeout(300);
      assert.equal(await commentsOpen(page), false, '빈 댓글 창을 열지 않는다');
      assert.match(await toastText(page), /공유하지 않은 내 순간이라 댓글을 받을 수 없어요/, '댓글 안내');
      await rail1918(page, '트리');
      await page.waitForFunction(() => location.hash.startsWith('#my/book'), null, { timeout: 10000 });
      const where = await page.evaluate(() => ({ hash: location.hash, open: !!document.querySelector('#community-panel')?.open }));
      assert.ok(where.hash.includes('moment=' + encodeURIComponent(own.id)) || where.hash.includes('moment=' + own.id), '내 트리의 그 순간으로 간다: ' + where.hash);
      assert.ok(!where.hash.includes('share/null'), '없는 공유 주소로 가지 않는다');
      assert.equal(where.open, false, '둘러보기 창을 닫는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1918 14번 트리가 없는 회원의 담기: 아무 반응 없음 대신 안내를 띄우고 첫 트리 만들기로 잇는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot1918(browser, { member: true, trees: [], viaHome: true });
    try {
      const page = h.page;
      // #1918 14번: 계정 확인이 끝나기 전에 누르면 담을 트리 목록이 아직 비어 있다 — 확인이 끝난 표식을 기다린 뒤 누른다.
      await page.waitForFunction(() => document.documentElement.dataset.ltMemberSynced === '1', null, { timeout: 15000 });
      await rail1918(page, '담기');
      await page.waitForFunction(() => /아직 순간을 담을 내 트리가 없어요/.test(document.querySelector('#toast')?.textContent || ''), null, { timeout: 5000 });
      assert.equal(await page.locator('#community-moments-panel .moments-add-dialog').isHidden(), true, '빈 담기 창을 열지 않는다');
      const action = page.locator('#toast').getByRole('button', { name: '첫 트리 만들기' });
      await action.click();
      await page.waitForFunction(() => document.body.classList.contains('lt-journey'), null, { timeout: 10000 });
      assert.equal(await page.evaluate(() => !!document.querySelector('#community-panel')?.open), false, '첫 트리 만들기 화면으로 간다(둘러보기 닫힘)');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1918 22번 댓글·담기 창: 열면 창 안으로 초점, Tab은 창 안에서 돌고, Esc로 닫으면 연 단추로 초점이 돌아온다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot1918(browser, { member: true });
    try {
      const page = h.page;
      for (const [label, dialog] of [['댓글', '.moments-comments-dialog'], ['담기', '.moments-add-dialog']]) {
        const sel = '#community-moments-panel ' + dialog;
        await page.keyboard.press('Tab');
        await page.locator('#community-moments-panel .moments-rail-button[aria-label="' + label + '"]').focus();
        await page.keyboard.press('Enter');
        await page.locator(sel + ':not([hidden])').waitFor({ timeout: 5000 });
        await page.waitForFunction(s => document.querySelector(s).contains(document.activeElement), sel, { timeout: 5000 });
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
          assert.equal(await page.evaluate(s => document.querySelector(s).contains(document.activeElement), sel), true, label + ' 창: Tab이 창 밖으로 나가지 않는다(' + i + ')');
        }
        await page.keyboard.press('Escape');
        await page.locator(sel).waitFor({ state: 'hidden', timeout: 5000 });
        await page.waitForFunction(l => document.activeElement?.getAttribute('aria-label') === l, label, { timeout: 5000 });
        assert.equal(await page.evaluate(() => !!document.querySelector('#community-panel')?.open), true, label + ' 창의 Esc는 그 창만 닫는다');
      }
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1918 36번 이 트리 순간만 보기: 세로 영상 30개 트리에서 건너뛰지 않고 모두 한 번씩 보이며 공감은 보이는 순간으로 간다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const shareId = 'tree1918' + 'y'.repeat(16);
    const long = Array.from({ length: 30 }, (_, i) => item1918(100 + i, { shareId, date: '2026-10-' + String(1 + i).padStart(2, '0') }));
    // 예전 서버처럼 묶음 순서가 트리 순서와 다르게 온다(서버 순서는 community-service 시험이 따로 본다).
    const scrambled = [...long].sort((a, b) => ((Number(a.videoId.slice(1)) * 7919) % 31) - ((Number(b.videoId.slice(1)) * 7919) % 31));
    const tree = { shareId, title: '긴 트리', moments: long.map(x => ({ id: x.id, parentId: null, date: x.date, title: x.title, url: x.url, vertical: true })) };
    const h = await boot1918(browser, { member: true, list: scrambled, tree, scope: { scope: 'tree', shareId } });
    try {
      const page = h.page, seen = [await momentId(page)];
      let hearted = false;
      for (let i = 0; i < 40 && seen.length < 31; i++) {
        const before = await momentId(page);
        if (seen.length === 15 && !hearted) {
          hearted = true;
          await rail1918(page, '마음');
          await page.waitForTimeout(300);
          const shownId = long.find(x => x.videoId === before)?.id;
          assert.equal(h.calls.react.at(-1), shownId, '공감은 지금 보이는 순간으로 간다');
        }
        await page.keyboard.press('ArrowDown');
        try { await waitMoment(page, before); } catch { break; }
        const nowId = await momentId(page);
        if (nowId === '') break; // 이야기 끝 화면: 순간으로 세지 않는다
        seen.push(nowId);
      }
      assert.equal(new Set(seen).size, seen.length, '같은 순간을 두 번 보이지 않는다: ' + seen.join(','));
      assert.equal(seen.length, 30, '30개를 건너뛰지 않고 모두 본다: ' + seen.length);
      assert.ok(hearted, '묶음을 넘긴 뒤 공감을 눌러 봤다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

test('#1918 41번 공감을 누르고 바로 넘기면 늦은 응답은 다음 순간에 반영되지 않고, 같은 순간 목록 실패는 안내와 다시 시도를 보인다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot1918(browser, { member: true, reactDelay: 1500 });
    try {
      const page = h.page, a = await momentId(page);
      await rail1918(page, '마음');
      await page.keyboard.press('ArrowDown');
      await waitMoment(page, a);
      await page.waitForTimeout(2200);
      assert.deepEqual(h.calls.react, [LIST_1918[0].id], '공감 요청은 앞 순간 것 하나');
      const heart = await page.evaluate(() => { const b = document.querySelector('#community-moments-panel .moments-rail-button.is-heart'); return { pressed: b.getAttribute('aria-pressed'), count: b.querySelector('.moments-rail-count')?.textContent || '' }; });
      assert.deepEqual(heart, { pressed: 'false', count: '' }, '늦게 온 앞 순간의 응답이 지금 순간의 ♡를 바꾸지 않는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    let failing = true;
    const w = await boot1918(browser, { width: 1440, height: 900, sameMoment: { fail: () => failing } });
    try {
      const page = w.page;
      await page.locator('#community-moments-panel .lt-same-moment-trigger:not([hidden])').waitFor({ timeout: 10000 });
      await page.locator('#community-moments-panel .lt-same-moment-trigger').click();
      const list = page.locator('dialog.lt-same-moment-dialog[open] .lt-same-moment-list');
      await list.getByText('목록을 불러오지 못했어요').waitFor({ timeout: 5000 });
      const retry = list.getByRole('button', { name: '다시 시도' });
      assert.ok((await retry.boundingBox()).height >= 44, '다시 시도 누름 44px 이상');
      failing = false;
      await retry.click();
      await list.locator('a.lt-same-moment-tree').waitFor({ timeout: 5000 });
      assert.equal(await list.locator('a.lt-same-moment-tree').count(), 1, '다시 시도하면 목록이 보인다');
    } finally { await w.ctx.close(); await new Promise(r => w.server.close(r)); }
  } finally { await browser.close(); }
});

// #1935 대표 결정: 짧은 화면의 세로 영상은 위쪽 도구 줄(영상 밖)의 단추 하나로 작게(평소)·크게를 바꾼다.
// 바꿀 때는 재생기 틀의 크기만 바뀐다 — 같은 재생기(다시 부르지 않음), 재생기 대역의 시간 그대로, 처음으로 감기 명령 없음.
// 크게는 넘기기·자동 다음 사이에 유지하고, 둘러보기(순간 보기)를 나갔다 오면 작게로 시작한다.
// 유튜브 재생기 자체의 전체 화면 단추는 처음 부를 때 끈다(fs=0, 전체 화면 허락 없음). 자리가 넉넉한 화면은 그대로다.
const look1935 = (page) => page.evaluate(() => {
  const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
  const shown = el => { if (!el || !el.getClientRects().length) return false; for (let n = el; n && n.nodeType === 1; n = n.parentElement) { const cs = getComputedStyle(n); if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false; } const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.y, b.y));
  const stage = document.querySelector('#community-moments-panel .moments-stage');
  const frame = document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)');
  const next = document.querySelector('#community-moments-panel .moments-frame.moments-next');
  const button = document.querySelector('#community-panel .moments-toolbar .moments-size-toggle');
  const row = document.querySelector('#community-panel .community-top-row');
  const player = box(frame);
  const parts = [...document.querySelectorAll('#community-moments-panel .moments-stage button, #community-moments-panel .moments-card-tree, #toast')].filter(el => shown(el) && !el.closest('.moments-media') && !el.closest('.moments-context') && !el.closest('.moments-owner-menu'))
    .map(el => ({ name: el.id === 'toast' ? '알림' : (el.getAttribute('aria-label') || el.textContent.trim()).slice(0, 16), ...box(el) }));
  return {
    id: stage.dataset.ltMomentsId, fit: stage.dataset.ltMomentsFit || '', bands: stage.dataset.ltMomentsBands || '', playing: stage.dataset.ltPlaying,
    frameId: frame.id, src: frame.getAttribute('src'), allowFullscreen: frame.hasAttribute('allowfullscreen'), nextSrc: next ? next.getAttribute('src') : '',
    card: box(document.querySelector('#community-moments-panel .moments-card')), player,
    railShown: shown(document.querySelector('#community-moments-panel .moments-rail')), pillShown: shown(document.querySelector('#community-moments-panel .moments-card-tree')),
    button: shown(button) ? { label: button.getAttribute('aria-label'), ...box(button), hit: button.contains(document.elementFromPoint(box(button).x + box(button).w / 2, box(button).y + box(button).h / 2)) } : null,
    row: box(row), rowClient: row.clientWidth, rowScroll: row.scrollWidth,
    toast: shown(document.getElementById('toast')) ? box(document.getElementById('toast')) : null,
    overlaps: parts.map(p => ({ name: p.name, area: Math.round(area(p, player)) })).filter(p => p.area > 0)
  };
});
test('#1935 짧은 화면 세로 영상: 작게·크게 단추 — 재생 끊김 없이 틀만 바뀌고, 넘기기·자동 다음 뒤에도 크게, 다시 들어오면 작게, 유튜브 전체 화면 끔', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  const report = [];
  try {
    for (const [width, height] of [[360, 640], [390, 664]]) {
      const key = width + 'x' + height;
      const h = await boot(browser, { width, height, theme: 'night', fake: true, list: KINDS_1935.portrait.list });
      try {
        const page = h.page;
        const sizeButton = page.locator('#community-panel .moments-toolbar .moments-size-toggle');
        let s = await look1935(page);
        // 작게로 시작한다: 단추는 위쪽 도구 줄 안(영상 밖), 44px 이상, 쉬운 이름.
        assert.equal(s.fit, 'small', key + ' 작게로 시작: ' + JSON.stringify(s));
        assert.ok(s.button && s.button.label === '크게 보기' && s.button.w >= 44 && s.button.h >= 44 && s.button.hit, key + ' 크게 보기 단추: ' + JSON.stringify(s.button));
        assert.ok(s.button.y >= s.row.y && s.button.b <= s.row.b && s.button.b <= s.player.y, key + ' 단추는 위쪽 도구 줄 안, 영상 밖');
        assert.equal(s.rowClient, s.rowScroll, key + ' 위쪽 도구 줄 넘침 0');
        // 유튜브 전체 화면 끔: 처음 부를 때의 재생 변수와 허락(지금 것·미리 준비한 다음 것 모두).
        assert.match(s.src, /[?&]fs=0(&|$)/, key + ' 지금 재생기 fs=0');
        assert.match(s.nextSrc, /[?&]fs=0(&|$)/, key + ' 다음 재생기 fs=0');
        assert.equal(s.allowFullscreen, false, key + ' 재생기 전체 화면 허락 없음');
        const small = s.player, first = s;
        assert.deepEqual(s.overlaps, [], key + ' 작게: 영상 위에 아무것도 없다');
        assert.ok(s.railShown && s.pillShown, key + ' 작게: 단추 줄·알약 보임');
        // 재생을 시작하고, 알림을 띄운 채로 크게로 바꾼다.
        let frame = await currentPlayer(page);
        await frame.evaluate(() => { window.__mark = 'same-player'; window.__time = 42; window.__state(1); });
        await page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltPlaying === '1', null, { timeout: 5000 });
        await page.locator('#community-moments-panel .moments-rail-button[aria-label="공유"]').click();
        await page.locator('#toast:not([hidden])').waitFor({ timeout: 5000 });
        s = await look1935(page);
        assert.deepEqual(s.overlaps, [], key + ' 작게·알림: 영상과 겹침 0 ' + JSON.stringify(s.toast));
        const sent = await frame.evaluate(() => window.__commands.length);
        await sizeButton.click();
        s = await look1935(page);
        assert.equal(s.fit, 'large', key + ' 크게');
        assert.equal(s.button.label, '작게 보기', key + ' 작게 보기 단추');
        // 원래 최대 크기 = 카드에 9:16을 맞춰 넣은 크기(예전에 유튜브가 그리던 크기).
        const fitH = Math.min(s.card.h, s.card.w * 16 / 9), fitW = fitH * 9 / 16;
        assert.ok(Math.abs(s.player.h - fitH) < 0.1 && Math.abs(s.player.w - fitW) < 0.1, key + ' 크게: 원래 최대 크기 ' + JSON.stringify({ player: s.player, fitW, fitH }));
        assert.ok(s.player.h - small.h > 40, key + ' 크게가 작게보다 크다');
        assert.equal(s.railShown || s.pillShown, false, key + ' 크게: 단추 줄·알약 숨김');
        assert.ok(s.toast, key + ' 크게: 알림은 그대로 보인다');
        assert.deepEqual(s.overlaps, [], key + ' 크게·알림: 영상 위에 아무것도 없다 ' + JSON.stringify(s.toast));
        assert.equal(s.rowClient, s.rowScroll, key + ' 크게: 위쪽 도구 줄 넘침 0');
        // 재생이 끊기지 않는다: 같은 재생기, 같은 주소, 대역 안의 시간과 표시 그대로, 처음으로 감거나 다시 부르는 명령 없음.
        assert.equal(s.frameId, first.frameId, key + ' 같은 재생기');
        assert.equal(s.src, first.src, key + ' 재생기 주소 그대로');
        let kept = await frame.evaluate(n => ({ mark: window.__mark, time: window.__time, after: window.__commands.slice(n).map(c => c.func) }), sent);
        assert.equal(kept.mark, 'same-player', key + ' 재생기를 다시 부르지 않았다');
        assert.equal(kept.time, 42, key + ' 재생기 시간이 처음으로 가지 않았다');
        assert.deepEqual(kept.after.filter(f => /seekTo|loadVideo|cueVideo|stopVideo|pauseVideo/.test(f)), [], key + ' 멈춤·감기 명령 없음: ' + kept.after.join(','));
        assert.equal(s.playing, '1', key + ' 재생 중 그대로');
        await page.locator('#toast').waitFor({ state: 'hidden', timeout: 10000 });
        report.push(key + ' 작게 ' + small.w.toFixed(1) + '×' + small.h.toFixed(1) + ' → 크게 ' + s.player.w.toFixed(1) + '×' + s.player.h.toFixed(1));
        // 크게에서 넘기기(키보드 아래)와 자동 다음 뒤에도 크게 그대로, 새 재생기도 fs=0.
        await page.keyboard.press('ArrowDown');
        await waitMoment(page, first.id);
        s = await look1935(page);
        assert.equal(s.fit, 'large', key + ' 넘긴 뒤에도 크게');
        assert.match(s.src, /[?&]fs=0(&|$)/, key + ' 넘긴 재생기 fs=0');
        assert.deepEqual(s.overlaps, [], key + ' 넘긴 뒤 영상 위에 아무것도 없다');
        frame = await currentPlayer(page);
        await waitSubscribed(frame);
        const before = s.id;
        await frame.evaluate(() => window.__state(0));
        await waitMoment(page, before);
        s = await look1935(page);
        assert.equal(s.fit, 'large', key + ' 자동 다음 뒤에도 크게');
        // 작게로 돌아가도 재생기는 그대로다.
        frame = await currentPlayer(page);
        await frame.evaluate(() => { window.__mark = 'back'; window.__time = 7; });
        const backId = s.frameId;
        await sizeButton.click();
        s = await look1935(page);
        assert.equal(s.fit, 'small', key + ' 다시 작게');
        assert.ok(Math.abs(s.player.h - small.h) < 0.1 && Math.abs(s.player.w - small.w) < 0.1, key + ' 작게 크기 그대로');
        assert.equal(s.frameId, backId, key + ' 작게로 돌아와도 같은 재생기');
        kept = await frame.evaluate(() => ({ mark: window.__mark, time: window.__time }));
        assert.deepEqual(kept, { mark: 'back', time: 7 }, key + ' 작게로 돌아와도 재생기 그대로');
        // 순간 보기를 나갔다 오면(트리 탭) 작게로 시작한다.
        await sizeButton.click();
        assert.equal((await look1935(page)).fit, 'large', key + ' 다시 크게');
        await clickCommunityTab(page,'trees');
        await page.locator('#community-panel .community-top-row:not(.is-moments)').waitFor({ timeout: 5000 });
        await clickCommunityTab(page,'moments');
        await waitStage(page);
        await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)'), null, { timeout: 10000 });
        assert.equal((await look1935(page)).fit, 'small', key + ' 순간 탭으로 다시 오면 작게');
        // 둘러보기를 닫았다 다시 열어도 작게로 시작한다.
        await sizeButton.click();
        assert.equal((await look1935(page)).fit, 'large', key + ' 또 크게');
        await page.evaluate(() => { location.hash = '#home'; });
        await page.waitForFunction(() => !document.getElementById('community-panel')?.open, null, { timeout: 10000 });
        await page.evaluate(() => { location.hash = '#explore/moments'; });
        await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 15000 });
        await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)'), null, { timeout: 10000 });
        s = await look1935(page);
        assert.equal(s.fit, 'small', key + ' 둘러보기를 다시 열면 작게');
        assert.equal(s.button?.label, '크게 보기', key + ' 다시 열면 크게 보기 단추');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
    // 자리가 넉넉한 화면(390×740은 아래 한 줄이 들어가는 합친 줄)은 지금 그대로: 단추 없음, 작게·크게 없음, 유튜브 재생 변수 그대로.
    for (const [width, height] of [[390, 844], [360, 800], [412, 915], [390, 740]]) {
      const key = width + 'x' + height;
      const h = await boot(browser, { width, height, theme: 'night', fake: true, list: KINDS_1935.portrait.list });
      try {
        const s = await look1935(h.page);
        assert.equal(s.button, null, key + ' 크게·작게 단추 없음');
        assert.equal(s.fit, '', key + ' 작게·크게 판정 없음');
        assert.ok(['split', 'joined'].includes(s.bands), key + ' 띠 배치 그대로 ' + s.bands);
        assert.doesNotMatch(s.src, /[?&]fs=0/, key + ' 유튜브 재생 변수 그대로');
        assert.equal(s.allowFullscreen, true, key + ' 전체 화면 허락 그대로');
        const fitH = Math.min(s.card.h, s.card.w * 16 / 9);
        assert.ok(Math.abs(s.player.h - fitH) < 0.1, key + ' 영상 크기 그대로 ' + JSON.stringify(s.player));
        report.push(key + ' 넉넉 [' + s.bands + '] ' + s.player.w.toFixed(1) + '×' + s.player.h.toFixed(1));
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); console.log('#1935-a2 ' + report.join('\n#1935-a2 ')); }
});

// #1963: #1950의 휴대폰 쇼츠 띠 배치(주인 알약 위 띠·단추 아래 줄)를 화면 JS가 첫 그림 뒤에 정해, 390에서 영상 판이 y 48→100→128로
// 두 번 내려갔다(CLS 0.34, 매일 밤 첫 머리줄 시험의 '둘러보기 순간 390 손님' 칸). 첫 그림부터 마지막 자리에 있고 영상 크기는 그대로인지 본다.
test('#1963 쇼츠 390 손님·회원: 첫 그림 뒤 영상 판 이동 0, 영상 크기 그대로(밤·정원, 느림 포함)', { skip: REQUIRE ? false : skip, timeout: 400000 }, async (t) => {
  if (skip) assert.fail(skip);
  const tree = createTree({ subject: '일상', title: '첫 순간', date: '2026-11-20', emotion: '기쁨', note: '시험 데이터', url: '' }, '2026-11-20T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정-1963s', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const cases = [];
  for (const theme of ['night', 'garden']) for (const member of [false, true]) cases.push({ theme, member, slow: false });
  for (const member of [false, true]) cases.push({ theme: 'night', member, slow: true });
  try {
    for (const { theme, member, slow } of cases) {
      const key = `390 ${theme} ${member ? '회원' : '손님'}${slow ? ' 느림(CPU 4배·로그인 응답 450ms)' : ''}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
      try {
        await ctx.addInitScript((themeId) => {
          try { localStorage.setItem('lt41.theme', themeId); } catch {}
          window.__media1963 = []; window.__shift1963s = [];
          try {
            new PerformanceObserver((list) => {
              for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift1963s.push({ v: e.value, nodes: (e.sources || []).map((s) => (s.node && typeof s.node.className === 'string' ? s.node.className.split(' ')[0] : '?') + ' ' + Math.round(s.previousRect.y) + '→' + Math.round(s.currentRect.y)) });
            }).observe({ type: 'layout-shift', buffered: true });
          } catch {}
          const sample = () => {
            const media = document.querySelector('#community-moments-panel .moments-media');
            const r = media && media.getBoundingClientRect();
            if (r && r.width > 0 && r.height > 0) {
              const box = [Math.round(r.x * 10) / 10, Math.round(r.y * 10) / 10, Math.round(r.width * 10) / 10, Math.round(r.height * 10) / 10];
              const last = window.__media1963[window.__media1963.length - 1];
              if (!last || last.join() !== box.join()) window.__media1963.push(box);
            }
            if (performance.now() < 9000) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        }, theme);
        await ctx.route('**/*', async (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
          if (u.pathname === '/api/workspace') {
            await new Promise((ok) => setTimeout(ok, slow ? 450 : 180));
            return member ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) : route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
          }
          if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: workspace.subject }) });
          if (u.pathname === '/api/public/moments') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items, total: items.length, groups: GROUPS }) });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
          return route.continue();
        });
        const page = await ctx.newPage();
        if (slow) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.goto(`${base}/v41/${member ? '?account=1' : ''}#explore/moments`, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 30000 });
        if (member) await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
        await page.waitForTimeout(slow ? 2500 : 1200);
        const state = await page.evaluate(() => {
          const stage = document.querySelector('#community-moments-panel .moments-stage');
          return { boxes: window.__media1963, shifts: window.__shift1963s, stageWidth: stage.clientWidth, bands: stage.dataset.ltMomentsBands || '' };
        });
        const first = state.boxes[0], last = state.boxes.at(-1);
        const moved = Math.max(...first.map((v, i) => Math.abs(v - last[i])));
        const cls = state.shifts.reduce((sum, e) => sum + e.v, 0);
        const mediaShifts = state.shifts.filter((e) => e.nodes.some((n) => n.startsWith('moments-media')));
        t.diagnostic(JSON.stringify({ key, first, last, moved, cls: +cls.toFixed(6), bands: state.bands }));
        assert.ok(moved <= 0.5, `${key}: 첫 그림 뒤 영상 판이 ${moved}px 움직였다 — ${JSON.stringify(state.boxes)}`);
        assert.equal(mediaShifts.length, 0, `${key}: 영상 판 레이아웃 이동이 없다 — ${JSON.stringify(mediaShifts)}`);
        assert.ok(cls <= 0.01, `${key}: 쇼츠 CLS ${cls.toFixed(6)}가 0.01을 넘었다 — ${JSON.stringify(state.shifts)}`);
        assert.ok(Math.abs(last[2] - (state.stageWidth - 16)) <= 1, `${key}: 영상 판 폭은 카드 폭 그대로(${state.stageWidth - 16}px) — ${last[2]}`);
        assert.ok(Math.abs(last[3] - last[2] * 16 / 9) <= 1, `${key}: 세로 영상은 9:16 크기 그대로 — ${last[2]}x${last[3]}`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#261210 회원이 공개 트리를 끝까지 넘기면 끝 화면 셋째 줄이 내 트리·남의 트리에 맞게 나온다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const shareId = 'tree261210' + 'o'.repeat(12);
    const list = [200, 201].map(n => item1918(n, { shareId, date: '2026-10-0' + (n - 199) }));
    const tree = { shareId, title: '공개 트리', moments: list.map(x => ({ id: x.id, parentId: null, date: x.date, title: x.title, url: x.url, vertical: true })) };
    // 내 공개 트리 목록에 이 공유가 있으면 '내 트리에서 열기', 없으면 남의 트리라 '이 트리 담기'.
    for (const [mine, label] of [[true, '내 트리에서 열기'], [false, '이 트리 담기']]) {
      const publicTrees = [{ treeId: 'own-tree-261210', shareId: mine ? shareId : 'tree261210' + 'p'.repeat(12) }];
      const h = await boot1918(browser, { width: 1440, height: 900, member: true, list, tree, scope: { scope: 'tree', shareId }, publicTrees });
      try {
        const page = h.page, panel = page.locator('#community-moments-panel');
        const first = await momentId(page);
        await page.keyboard.press('ArrowDown');
        await waitMoment(page, first);
        await page.keyboard.press('ArrowDown');
        await page.waitForFunction(() => !document.querySelector('.moments-owner-end')?.hidden, null, { timeout: 10000 });
        const link = panel.locator('.moments-owner-end a.moments-end-tree');
        await link.filter({ hasText: label }).waitFor({ timeout: 10000 });
        assert.equal((await link.textContent()).trim(), label, mine ? '내 공개 트리' : '남의 공개 트리');
        assert.equal(await link.getAttribute('href'), '#visit/' + shareId, '내 트리를 못 열어도 방문 화면으로 이어진다');
        assert.equal(await panel.locator('.moments-owner-end .moments-end-count').textContent(), '본 순간 2개');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});
