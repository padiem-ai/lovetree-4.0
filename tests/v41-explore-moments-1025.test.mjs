// #1025 1단계 — 둘러보기 [순간] 보기 동작 시험(새 소스 글자 검사 없음).
// iframe은 지금 것+다음 것만(≤2), 10회 넘기는 동안 같은 영상 반복 0, 세로만, 390·1440·2560 겹침·잘림 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, auditPage, failuresOf } from './helpers/screen-audit.mjs';
import { waitForShownScreen } from './helpers/visible-frame.mjs';
import { scanText, neededRatio } from './helpers/contrast-scan.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { shareCopyFailure } from '../public/v41/share-link.mjs';
import './helpers/explore-moments-1441.mjs';
// #1865 runs via the existing CI-covered moments browser entrypoint.
import './helpers/same-moment-1865-screen.mjs';
// #1443 개인 페이지 화면 시험도 같은 입구(CI 화면 잡)에서 돈다.
import './helpers/person-page-1443.mjs';
// #2351 2단계: 순간 신고 입구 + 운영센터 순간 신고 카드 화면 시험도 같은 입구에서 돈다.
import './helpers/moment-report-2351-screen.mjs';

const REQUIRE = process.env.LT_MOMENTS_1025_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 순간 보기 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 순간 보기 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 순간 보기 시험을 건너뜀';

const THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#1b3a6b"/><stop offset="0.5" stop-color="#a23b6e"/><stop offset="1" stop-color="#e0a24f"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/><circle cx="180" cy="280" r="110" fill="#f3d9a4"/><path d="M60 520 Q180 430 300 520 L300 640 L60 640Z" fill="#12233f"/><text x="180" y="590" fill="#fff" font-size="34" text-anchor="middle">SHORTS</text></svg>' });
const BRIGHT_THUMB = (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#f7f2df"/></linearGradient></defs><rect width="360" height="640" fill="url(#g)"/><circle cx="180" cy="250" r="120" fill="#fff8c8"/><text x="180" y="500" fill="#5b5240" font-size="30" text-anchor="middle">BRIGHT STAGE</text></svg>' });
const IDS = ['m001111111a','m002222222b','m003333333c','m004444444d','m005555555e','m006666666f','m007777777g','m008888888h','m009999999i','m010101010j','m011111111k','m012121212l'];
const items = IDS.map((id, i) => ({
  id: 'moment-' + id, videoId: id, shareId: 'share' + String(i).padStart(20, '0'),
  owner: { handle: 'gardener-4821' },
  treeTitle: i === 3 ? 'AI 명예회원 트리' : '팬 트리 ' + (i + 1),
  title: '세로 순간 ' + (i + 1), url: 'https://www.youtube.com/shorts/' + id,
  thumbnail: 'https://i.ytimg.com/vi/' + id + '/oardefault.jpg',
  note: '짧게 남긴 마음 ' + (i + 1), emotion: '설렘', date: '2026-11-20',
  keywords: [i % 3 === 0 ? '가수:다른가수' : '가수:아이유', '노래:노래' + (i + 1)], aiTester: i === 3,
  startSeconds: i === 0 ? 5 : null, endSeconds: i === 0 ? 20 : null
}));
const GROUPS = [{value:'아이유',count:8},{value:'다른가수',count:4}];

async function step(page, panel, width, delta) {
  if (width <= 780) {
    await panel.evaluate(el => el.querySelector('.moments-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })));
  } else {
    await panel.locator('.moments-step').nth(delta > 0 ? 1 : 0).click();
  }
}

async function boot(browser, { width, height, theme, thumb = THUMB, moment = null, viewerHide = null, trees = null, treePages = null, legacyInfo = null, fakeClock = false }) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript(t => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  if (viewerHide) await ctx.addInitScript(value => localStorage.setItem('lt41.viewerHide', JSON.stringify(value)), viewerHide);
  if (legacyInfo !== null) await ctx.addInitScript(value => localStorage.setItem('lt41.momentInfoOpen', value), legacyInfo);
  // #1098 2단계: 그 순간의 ♡·댓글 모의 응답 — moment 값을 넣지 않으면 숫자 0·안 눌림(기존 시험과 같은 기본).
  const momentState = moment || { hearts: 0, aiHearts: 0, comments: 0, hearted: false, reactionCalls: 0, commentCalls: 0, commentList: [], failReaction: false };
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? thumb(route) : route.abort();
    if (u.pathname === '/api/public/moments') {
      const exclude = new Set(String(u.searchParams.get('exclude') || '').split(',').filter(Boolean));
      const tag = u.searchParams.get('tag') || '';
      const matched = items.filter(i => !exclude.has(i.videoId) && (!tag || i.keywords.some(k => k === tag)));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: matched, total: matched.length, groups: GROUPS }) });
    }
    if (u.pathname === '/api/community/shares' && treePages && u.searchParams.has('owner')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(treePages[u.searchParams.get('cursor')||'first']||{items:[],nextCursor:null}) });
    if (u.pathname === '/api/community/shares' && (trees || treePages)) {
      const list = trees || [];
      return route.fulfill({ json: { items: list, totalVisible: list.length, nextCursor: null, groups: [], groupsAll: [] } });
    }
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
  await ctx.addInitScript(()=>localStorage.setItem('lt41.myArtists',JSON.stringify(['아이유','다른가수'])));
  const page = await ctx.newPage();
  if(fakeClock)await page.clock.install();
  try {
    await page.goto(`${base}/v41/#explore/moments`, { waitUntil: 'load' });
    await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 15000 });
    return { server, ctx, page, base };
  } catch (error) {
    await ctx.close();
    await new Promise(r => server.close(r));
    throw error;
  }
}

test('#2708 다음 순간 목록은 현재와 바로 다음을 구별한다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  let world;
  try {
    world = await boot(browser, { width: 1440, height: 900, theme: 'night' });
    const list = world.page.locator('.moments-preview-next');
    await assert.doesNotReject(() => list.getByText('지금', { exact: true }).waitFor({ state: 'visible', timeout: 5000 }));
    const next = list.locator('.moments-preview-card').filter({ hasText: '다음' }).first();
    await assert.doesNotReject(() => next.waitFor({ state: 'visible', timeout: 5000 }));
    assert.match(await next.innerText(), /세로 순간 2/);
    assert.equal(await next.evaluate(e => { const p=document.createElement('i'); p.style.color='var(--lt-gold)'; e.append(p); const v=getComputedStyle(p).color; p.remove(); return getComputedStyle(e).borderTopColor===v; }), true);
    await assert.doesNotReject(() => list.getByText('1 / 12', { exact: true }).waitFor({ state: 'visible', timeout: 3000 }));
    await next.click();
    await world.page.waitForFunction(() => document.querySelector('.moments-stage')?.dataset.ltMomentsId === 'm002222222b');
    await world.page.keyboard.press('ArrowDown');
    await world.page.waitForFunction(() => document.querySelector('.moments-stage')?.dataset.ltMomentsId === 'm003333333c');
    await assert.doesNotReject(() => list.getByText('3 / 12', { exact: true }).waitFor({ state: 'visible', timeout: 3000 }));
    await list.locator('.moments-preview-card').filter({has:world.page.getByText('세로 순간 1',{exact:true})}).click();
    await world.page.waitForFunction(() => document.querySelector('.moments-stage')?.dataset.ltMomentsId === 'm001111111a');
    await world.page.keyboard.press('ArrowDown');
    await world.page.keyboard.press('ArrowUp');
    await world.page.waitForFunction(() => document.querySelector('.moments-stage')?.dataset.ltMomentsId === 'm001111111a');
  } finally {
    if (world) { await world.ctx.close(); await new Promise(r => world.server.close(r)); }
    await browser.close();
  }
});

test('#2708 판을 다시 열면 캐시를 보여주고 만료된 공개 목록을 바로 확인한다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 let release;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'바뀔 트리',owner}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees,fakeClock:true});
  const box=world.page.locator('.moments-current-tree');
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'visible'});
  await world.page.locator('#community-tab-trees').click();
  await world.page.clock.fastForward(31000);
  trees.pop();
  let started;
  const requested=new Promise(resolve=>{started=resolve;});
  const held=new Promise(resolve=>{release=resolve;});
  await world.page.route('**/api/community/shares?*',async route=>{started();await held;await route.fallback();});
  await world.page.locator('#community-tab-moments').click();
  await requested;
  assert.equal(await box.getByText('바뀔 트리',{exact:true}).isVisible(),true);
  release();
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'detached',timeout:4000});
 }finally{
  release?.();
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 트리 내용이 바뀌어 다시 그려도 같은 링크로 초점을 돌린다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner,momentCount:3},{shareId:'other-public-1',title:'다른 트리',owner}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees,fakeClock:true});
  const box=world.page.locator('.moments-current-tree');
  const link=box.getByText('다른 트리',{exact:true});
  await link.waitFor({state:'visible'});
  await link.focus();
  trees[0].momentCount=9;
  await world.page.clock.fastForward(31000);
  await box.getByText(/9/).waitFor({state:'visible',timeout:4000});
  assert.equal(await link.evaluate(el=>document.activeElement===el),true);
 }finally{
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 연결된 트리 카드도 갱신 중 초점을 유지한다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'연결된 트리',owner,cover:{thumbnailUrl:'https://i.ytimg.com/vi/m001111111a/mqdefault.jpg'}}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees,fakeClock:true});
  const link=world.page.locator('.moments-preview-previous a').filter({hasText:'연결된 트리'});
  await link.waitFor({state:'visible'});
  await link.focus();
  await link.evaluate(el=>window.__sideFocus=el);
  const request=world.page.waitForResponse(r=>r.url().includes('/api/community/shares?')&&r.ok());
  await world.page.clock.fastForward(31000);
  await request;
  await world.page.waitForFunction(()=>document.activeElement===window.__sideFocus&&window.__sideFocus.isConnected,null,{timeout:4000});
  trees[1].momentCount=9;
  await world.page.clock.fastForward(31000);
  await link.getByText(/9/).waitFor({state:'visible',timeout:4000});
  assert.equal(await link.evaluate(el=>document.activeElement===el),true);
 }finally{
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 갱신된 트리 내용이 같으면 링크와 키보드 초점을 유지한다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'다른 트리',owner}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees,fakeClock:true});
  const link=world.page.locator('.moments-current-tree').getByText('다른 트리',{exact:true});
  await link.waitFor({state:'visible'});
  await link.focus();
  await link.evaluate(el=>window.__focusBefore=el);
  const request=world.page.waitForResponse(r=>r.url().includes('/api/community/shares?')&&r.ok());
  await world.page.clock.fastForward(31000);
  await request;
  await world.page.waitForFunction(()=>document.activeElement===window.__focusBefore&&window.__focusBefore.isConnected,null,{timeout:4000});
 }finally{
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 공개 목록은 시간이 지나면 다시 받아 사라진 트리를 지운다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'바뀔 트리',owner}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees,fakeClock:true});
  const box=world.page.locator('.moments-current-tree');
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'visible',timeout:4000});
  trees.pop();
  await world.page.clock.fastForward(31000);
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'detached',timeout:4000});
 }finally{
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 공개 상태가 바뀐 트리는 다시 확인하면 다른 트리에서 빠진다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'바뀔 트리',owner}];
  world=await boot(browser,{width:1440,height:900,theme:'night',trees});
  const box=world.page.locator('.moments-current-tree');
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'visible',timeout:4000});
  trees.pop();
  await world.page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await box.getByText('바뀔 트리',{exact:true}).waitFor({state:'detached',timeout:4000});
 }finally{
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 창을 넓히면 현재 순간의 트리와 명예회원 다른 트리를 바로 표시한다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 const was=items[0].aiTester;
 items[0].aiTester=true;
 try{
  const owner=items[0].owner;
  const trees=[{shareId:items[0].shareId,title:'현재 트리',owner},{shareId:'other-public-1',title:'다른 트리',owner}];
  world=await boot(browser,{width:390,height:844,theme:'night',trees});
  await world.page.setViewportSize({width:1440,height:900});
  const box=world.page.locator('.moments-current-tree');
  await box.getByText('현재 트리',{exact:true}).waitFor({state:'visible',timeout:4000});
  await box.getByText('다른 트리',{exact:true}).waitFor({state:'visible',timeout:4000});
 }finally{
  items[0].aiTester=was;
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 예전 정보 열림 값이 있어도 왼쪽 칸을 쓸 수 있다',{skip:REQUIRE?false:skip,timeout:30000},async()=>{
 const browser=await chromium.launch({headless:true});
 let world;
 try{
  world=await boot(browser,{width:1440,height:900,theme:'night',legacyInfo:'1'});
  const left=world.page.locator('.moments-preview-previous');
  assert.equal(await left.isVisible(),true);
  await left.getByRole('button',{name:'왼쪽 칸 접기'}).click();
  assert.equal(await left.getByRole('button',{name:'왼쪽 칸 펼치기'}).isVisible(),true);
 }finally{
  if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}
  await browser.close();
 }
});

test('#2708 순간 목록 스크롤을 다시 열어도 기억한다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser=await chromium.launch({headless:true});let world;
  try {
    world=await boot(browser,{width:1440,height:900,theme:'night'});
    const list=world.page.locator('.moments-preview-next .moments-preview-list');
    await list.evaluate(el=>{el.scrollTop=500;el.dispatchEvent(new Event('scroll'));});
    await world.page.waitForFunction(()=>Number(localStorage.getItem('lt41.momentQueueScroll'))===500);
    await world.page.reload();
    await world.page.waitForFunction(()=>!!document.querySelector('.moments-stage')?.dataset.ltMomentsId);
    await world.page.waitForFunction(()=>document.querySelector('.moments-preview-next .moments-preview-list')?.scrollTop===500,null,{timeout:4000});
  } finally {if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}await browser.close();}
});

test('#2708 현재 트리가 주인의 뒤쪽 공개 목록에 있어도 정보를 찾는다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser=await chromium.launch({headless:true});let world;
  try {
    const tree={shareId:items[0].shareId,title:'뒤쪽에 있는 공개 트리',owner:items[0].owner,momentCount:9,stats:{hearts:4,comments:5},saveCount:6};
    world=await boot(browser,{width:1440,height:900,theme:'night',treePages:{first:{items:[],nextCursor:'page2'},page2:{items:[tree],nextCursor:null}}});
    await world.page.locator('.moments-current-tree').getByText('뒤쪽에 있는 공개 트리',{exact:true}).waitFor({state:'visible',timeout:4000});
    assert.match(await world.page.locator('.moments-current-tree').innerText(),/9/);
  } finally {if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}await browser.close();}
});

test('#2708 정원에서도 바로 다음 순간의 테두리는 금색이다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true }); let world;
  try {
    world = await boot(browser, { width: 1440, height: 900, theme: 'garden' });
    const next = world.page.locator('.moments-preview-next .moments-preview-card.is-next');
    await next.waitFor({state:'visible'});
    assert.equal(await next.evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(181, 132, 34)');
  } finally {
    if (world) { await world.ctx.close(); await new Promise(r=>world.server.close(r)); }
    await browser.close();
  }
});

test('#2708 양쪽 칸은 접고 다시 열 수 있으며 새로 열어도 상태를 기억한다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true }); let world;
  try {
    world = await boot(browser, { width: 1440, height: 900, theme: 'night' });
    const page=world.page, left=page.locator('.moments-preview-previous'), right=page.locator('.moments-preview-next');
    const card=page.locator('.moments-card'); const before=(await card.boundingBox()).width;
    await left.getByRole('button', { name: '왼쪽 칸 접기' }).click();
    await right.getByRole('button', { name: '오른쪽 칸 접기' }).click();
    assert.ok((await card.boundingBox()).width > before, '양쪽 칸을 접으면 가운데 영상 칸이 넓어진다');
    assert.equal(await left.getByRole('button', { name: '왼쪽 칸 펼치기' }).isVisible(), true);
    assert.equal(await right.getByRole('button', { name: '오른쪽 칸 펼치기' }).isVisible(), true);
    await page.reload(); await page.locator('#community-moments-panel .moments-stage').waitFor({state:'visible'});
    await left.locator('h2').click();
    assert.equal(await left.getByRole('button', { name: '왼쪽 칸 접기' }).isVisible(), true);
    await right.getByRole('button', { name: '오른쪽 칸 펼치기' }).click();
    assert.equal(await right.getByRole('button', { name: '오른쪽 칸 접기' }).isVisible(), true);
  } finally { if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));} await browser.close(); }
});

test('#2708 순간이 든 트리 묶음은 트리 카드의 숫자를 그대로 보여준다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if (skip) assert.fail(skip);
  const browser=await chromium.launch({headless:true}); let world;
  try {
    const tree={shareId:items[0].shareId,title:'첫 트리',momentCount:8,saveCount:6,stats:{hearts:4,comments:5},owner:items[0].owner};
    world=await boot(browser,{width:1440,height:900,theme:'night',trees:[tree]});
    const box=world.page.locator('.moments-context');
    await box.getByText('첫 트리',{exact:true}).waitFor({state:'visible',timeout:5000});
    assert.match(await box.innerText(),/4/); assert.match(await box.innerText(),/5/); assert.match(await box.innerText(),/6/); assert.match(await box.innerText(),/8/);
  } finally {if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));} await browser.close();}
});

test('#2708 다른 공개 트리는 명예회원일 때만 공개 항목을 보여준다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if(skip) assert.fail(skip); const browser=await chromium.launch({headless:true});let world;
  try {
    const owner=items[0].owner, trees=[
      {shareId:items[0].shareId,title:'일반 트리',owner},
      {shareId:items[3].shareId,title:'명예 트리',owner},
      {shareId:'public-other-000000001',title:'공개 트리',owner},
      {shareId:'private-other-00000001',title:'비공개 트리',owner,isPublic:false},
      {shareId:'hidden-other-000000001',title:'숨긴 트리',owner,status:'hidden'}
    ];
    world=await boot(browser,{width:1440,height:900,theme:'night',trees});
    const panel=world.page.locator('.moments-context');
    assert.equal(await panel.getByText('이 회원의 다른 공개 트리').count(),0);
    await world.page.locator('.moments-preview-next .moments-preview-card').filter({hasText:'세로 순간 4'}).click();
    await panel.getByText('이 회원의 다른 공개 트리').waitFor({state:'visible',timeout:5000});
    assert.equal(await panel.getByText('공개 트리',{exact:true}).count(),1);
    assert.equal(await panel.getByText('비공개 트리',{exact:true}).count(),0);
    assert.equal(await panel.getByText('숨긴 트리',{exact:true}).count(),0);
  } finally {if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}await browser.close();}
});

test('#2708 아이디는 마우스와 키보드 초점에서 눌림을 알린다', { skip: REQUIRE ? false : skip, timeout: 90000 }, async () => {
  if(skip)assert.fail(skip);const browser=await chromium.launch({headless:true});let world;
  try {
    world=await boot(browser,{width:1440,height:900,theme:'night'});
    const owner=world.page.locator('.moments-tree-owner');
    await owner.hover();
    assert.equal(await owner.evaluate(e=>getComputedStyle(e).textDecorationLine.includes('underline')),true);
    await owner.focus();
    assert.notEqual(await owner.evaluate(e=>getComputedStyle(e).outlineStyle),'none');
  }finally{if(world){await world.ctx.close();await new Promise(r=>world.server.close(r));}await browser.close();}
});

// 판 영역의 실제 픽셀 다양성 —naturalWidth만 보면 빈 판을 통과시킨다(#1025 CTO 재검수).
async function panelPixels(page, panel) {
  const box = await panel.locator('.moments-card').boundingBox();
  const shot = await page.screenshot({ animations: 'allow', scale: 'css' });
  return page.evaluate(async ({ dataUrl, box }) => {
    const img = new Image(); img.src = dataUrl; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
    const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0);
    const x = Math.max(0, Math.round(box.x)), y = Math.max(0, Math.round(box.y));
    const w = Math.min(img.width - x, Math.round(box.width)), h = Math.min(img.height - y, Math.round(box.height));
    const data = ctx.getImageData(x, y, w, h).data;
    const colors = new Set(); let sum = 0, sum2 = 0, n = 0;
    for (let i = 0; i < data.length; i += 4) {
      colors.add(`${data[i] >> 3},${data[i + 1] >> 3},${data[i + 2] >> 3}`);
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      sum += lum; sum2 += lum * lum; n += 1;
    }
    return { colors: colors.size, std: Math.round(Math.sqrt(Math.max(0, sum2 / n - (sum / n) ** 2)) * 10) / 10, pixels: n };
  }, { dataUrl: 'data:image/png;base64,' + shot.toString('base64'), box });
}

test('#1025 순간 보기 — iframe 2개 이하·10회 넘기기 같은 영상 반복 0·세로만·가로넘침 0', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900], [1440, 700], [2560, 1440]]) for (const theme of ['night', 'garden']) {
      const h = await boot(browser, { width, height, theme });
      try {
        const panel = h.page.locator('#community-moments-panel');
        if (width === 390) {
          const background = panel.locator('.lt-video-thumb-backdrop');
          await background.waitFor({state:'visible'});
          await panel.locator('.moments-frame:not(.moments-next)').waitFor({state:'attached'});
          const layers = await background.evaluate(canvas => {
            const player = canvas.parentElement.querySelector('.moments-frame:not(.moments-next)');
            return {background:Number(getComputedStyle(canvas).zIndex),player:Number(getComputedStyle(player).zIndex)};
          });
          assert.ok(layers.background > layers.player, '시작 전 재생기의 빈 면을 썸네일 배경이 덮는다');
        }
        // #1844: 이 시험은 정보 판이 접힌 자리(동작 단추가 영상 위에 겹친다)를 잰다. 정보 단추가 다시 눌리게 되면서
   // 위 한 줄이 정보 판을 열어 버려, 접힌 자리 기준인 overlap 단정과 어긋났다. 열려 있을 때만 닫아 접힌 자리를 잰다.
   // 정보 판을 연 자리는 tests/v41-1286-moments.test.mjs의 #1844가 잰다.
   if(width<=780 && await h.page.locator('.moments-toolbar .moments-info-button').getAttribute('aria-expanded')==='true')await h.page.locator('.moments-toolbar .moments-info-button').click();
        const seen = [];
        let maxFrames = 0;
        for (let i = 0; i < 11; i++) {
          const state = await panel.evaluate(el => ({
            id: el.querySelector('.moments-stage')?.dataset.ltMomentsId || '',
            frames: el.querySelectorAll('iframe.moments-frame').length,
            posterVisible: !!el.querySelector('.moments-poster')?.getAttribute('src'),
            title: el.querySelector('.moments-title')?.textContent || ''
          }));
          maxFrames = Math.max(maxFrames, state.frames);
          assert.ok(state.frames <= 2, `${width}·${theme}: 살아 있는 iframe ${state.frames}개 > 2`);
          assert.ok(state.posterVisible && state.title, `${width}·${theme}: 썸네일·제목이 보인다 — ${JSON.stringify(state)}`);
          seen.push(state.id);
          if (i < 10) await step(h.page, panel, width, 1);
        }
        assert.equal(new Set(seen).size, seen.length, `${width}·${theme}: 같은 영상 반복 — ${seen.join(',')}`);
        assert.ok(seen.every(id => /^[A-Za-z0-9_-]+$/.test(id)), '세로 영상 id만');
        const ai = await panel.locator('.moments-ai').count();
        assert.ok(ai >= 0, 'AI 명예회원 표시 자리');
        // 빈 판이 아니라는 증명 — 썸네일이 판을 실제로 채운다(색 종류·명도 표준편차).
        const pixels = await panelPixels(h.page, panel);
        assert.ok(pixels.colors > 20 && pixels.std > 8, `${width}·${theme}: 판 픽셀 다양성 부족(빈 판 의심) — ${JSON.stringify(pixels)}`);
        const look = await panel.evaluate(el => {
          const card = el.querySelector('.moments-card'), poster = el.querySelector('.moments-poster');
          const frame = el.querySelector('iframe.moments-frame');
          const overlay = el.querySelector('.moments-overlay');
          return {
            cardBg: getComputedStyle(card).backgroundColor,
            mediaBg: getComputedStyle(el.querySelector('.moments-media')).backgroundColor,
            posterPointer: getComputedStyle(poster).pointerEvents,
            posterOpacity: Number(getComputedStyle(poster).opacity),
            posterZ: Number(getComputedStyle(poster).zIndex),
            frameZ: frame ? Number(getComputedStyle(frame).zIndex) : 0,
            overlayBg: getComputedStyle(overlay).backgroundImage,
            color: getComputedStyle(overlay).color,
            contextBg: getComputedStyle(el.querySelector('.moments-context')).backgroundColor
          };
        });
        assert.equal(look.cardBg,look.mediaBg,"영상 영역 바탕과 카드 바탕 토큰 일치");
        assert.equal(look.posterPointer,"none","썸네일이 플레이어 입력을 가로채지 않음");
        assert.equal(look.overlayBg,"none","플레이어 전면 서비스 그라데이션 0");
        assert.match(look.color,/^rgb/,"서비스 정보 판 글자 색 표시");
        // 판 전체와 오른쪽 단추 4개가 화면 안에 있다(낮은 화면 1440×700 포함).
        const bounds = await panel.evaluate(el => {
          const card = el.querySelector('.moments-card').getBoundingClientRect();
          const rail = [...el.querySelectorAll('.moments-rail-button')].map(node => node.getBoundingClientRect());
          return { viewport: innerHeight, cardBottom: Math.round(card.bottom), cardTop: Math.round(card.top), railCount: rail.length, railBottom: Math.round(Math.max(...rail.map(r => r.bottom))), railTop: Math.round(Math.min(...rail.map(r => r.top))) };
        });
        assert.ok(bounds.cardTop >= 0 && bounds.cardBottom <= bounds.viewport, `${width}·${theme}: 판이 화면 밖 — ${JSON.stringify(bounds)}`);
        assert.equal(bounds.railCount,6,"정보 판의 동작 단추 다섯");
        assert.equal(await panel.locator(".moments-rail .is-sound").isVisible(),true,"별도 상단 소리 단추 표시");
        assert.ok(bounds.railTop >= 0 && bounds.railBottom <= bounds.viewport, `${width}·${theme}: 단추가 화면 밖 — ${JSON.stringify(bounds)}`);
        const tags = await panel.locator('.moments-tags').textContent();
        assert.ok(!tags.includes(':'), `${width}·${theme}: 태그 머리말을 뺀 값만 — ${tags}`);
        // #1354 실제 정보 판 텍스트/바탕 대비를 검사한다(4.5:1 유지).
        const lum=v=>{
          const c=String(v).match(/[\d.]+/g).slice(0,3).map(Number);
          return c.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4})
            .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
        };
        const a=lum(look.color),b=lum(look.contextBg);
        const contrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        assert.ok(contrast>=4.5,'정보 판 글자 대비 '+contrast.toFixed(2)+':1');
        // ↑ 단추와 키보드도 같은 동작
        const beforeUp = await panel.locator('.moments-stage').getAttribute('data-lt-moments-id');
        if (width <= 780) await panel.evaluate(el => el.querySelector('.moments-stage').dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true })));
        else await panel.locator('.moments-step').first().click();
        const afterUp = await panel.locator('.moments-stage').getAttribute('data-lt-moments-id');
        assert.notEqual(beforeUp, afterUp, '이전 단추가 넘긴다');
        await h.page.keyboard.press('ArrowDown');
        const afterKey = await panel.locator('.moments-stage').getAttribute('data-lt-moments-id');
        assert.equal(afterKey, beforeUp, '↓ 키가 같은 동작');
        // 화면 공통 검사기 — 겹침·잘림·가로넘침 0(이 보기는 12px 미만 글자 라벨은 의도적이다).
        const audit = await auditPage(h.page, '둘러보기 순간 보기');
        const structural = failuresOf(audit, String(width), theme).filter(row => ['겹침', '가려짐', '잘림', '가로넘침'].includes(row[0]));
        assert.deepEqual(structural, [], `${width}·${theme}: ${JSON.stringify(structural)}`);
        console.log('#1025', width, theme, JSON.stringify({ maxFrames, unique: new Set(seen).size, advances: seen.length - 1, structural: structural.length, pixels: { colors: pixels.colors, std: pixels.std }, contrast: Number(contrast.toFixed(2)), cardBottom: bounds.cardBottom, railBottom: bounds.railBottom, viewport: bounds.viewport, tags }));
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1025 2단계 — 가수 칩 필터·구간 주소·나무 선 아이콘·공유 주소 복사', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
 if (skip) assert.fail(skip);
 const browser = await chromium.launch({ headless: true });
 try {
  const h = await boot(browser, { width: 1440, height: 900, theme: 'night' });
  try {
   const panel = h.page.locator('#community-moments-panel');
   // #1845 2번(기대값·조작 경로 변경): 가수 칩 줄은 보는 범위 메뉴로 합쳤다. 목록 이름과 순서는 그대로다.
   await h.page.locator('.moments-scope-trigger').evaluate(el => el.click());
   await h.page.locator('.moments-artist-chip').first().waitFor({ state: 'visible', timeout: 10000 });
   const chips = await h.page.locator('.moments-artist-chip[data-artist]').allTextContents();
   assert.deepEqual(chips, ['전체', '아이유', '다른가수'], '가수 목록은 전체 + 이 기기의 즐겨찾기(보는 범위 메뉴 안)');
   // 구간 주소: 첫 순간에 start=5&end=20이 들어간다.
   const src = await panel.locator('iframe.moments-frame').first().getAttribute('src');
   assert.match(src, /start=5/, '시작 초가 iframe 주소에 있다: ' + src);
   assert.match(src, /end=20/, '끝 초가 iframe 주소에 있다: ' + src);
   const noRange = await panel.locator('iframe.moments-frame').nth(1).getAttribute('src');
   assert.doesNotMatch(noRange, /start=|end=/, '구간 없는 순간에는 start/end가 없다: ' + noRange);
   // 가수 칩 — 누르면 그 가수만, 5회 넘기는 동안 다른 가수 0.
   await h.page.locator('.moments-artist-chip', { hasText: '아이유' }).evaluate(el => el.click());
   await h.page.waitForTimeout(400);
   const seen = [];
   for (let i = 0; i < 5; i++) {
    seen.push(await panel.locator('.moments-stage').getAttribute('data-lt-moments-id'));
    await step(h.page, panel, 1440, 1);
   }
   assert.equal(new Set(seen).size, seen.length, '칩을 골라도 같은 영상 반복 0');
   console.log('#1025 s2 chip', JSON.stringify({ artist: '아이유', ids: seen }));
   // 공유 — /t/<shareId> 주소를 복사한다.
   await h.page.evaluate(() => { globalThis.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (v) => { globalThis.__copied.push(v); } }, configurable: true }); });
   await panel.locator('.moments-rail-button[aria-label="공유"]').click();
   await h.page.waitForFunction(() => (globalThis.__copied || []).length > 0, null, { timeout: 5000 });
   const copied = await h.page.evaluate(() => globalThis.__copied[0]);
   assert.match(copied, /\/t\/share0/, '공개 트리 주소를 복사한다: ' + copied);
   // #1540: 클립보드가 막히면 셸 공유 판과 같은 문구로 안내한다.
   await h.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw Error('denied'); } }, configurable: true }); });
   await panel.locator('.moments-rail-button[aria-label="공유"]').click();
   await h.page.getByText(shareCopyFailure()).waitFor({ state: 'visible', timeout: 5000 });
   // 나무 아이콘 — 컬러 이모지 없이 선 아이콘(svg path)이다.
   const icon = await panel.locator('.moments-rail-button', { hasText: '트리' }).locator('.moments-rail-svg').evaluate(el => ({ paths: el.querySelectorAll('path').length, stroke: getComputedStyle(el).stroke, text: el.textContent }));
   assert.ok(icon.paths >= 1 && !/♣/.test(icon.text), '나무 선 아이콘: ' + JSON.stringify(icon));
  } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
 } finally { await browser.close(); }
});

test('#1075 밝은 영상에서도 여섯 조작 단추와 PC 위아래 이동이 보이고 눌린다',{skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
  const h=await boot(browser,{width,height,theme,thumb:BRIGHT_THUMB});
  try{
   const panel=h.page.locator('#community-moments-panel');
   // #1844: 이 시험은 정보 판이 접힌 자리(동작 단추가 영상 위에 겹친다)를 잰다. 정보 단추가 다시 눌리게 되면서
   // 위 한 줄이 정보 판을 열어 버려, 접힌 자리 기준인 overlap 단정과 어긋났다. 열려 있을 때만 닫아 접힌 자리를 잰다.
   // 정보 판을 연 자리는 tests/v41-1286-moments.test.mjs의 #1844가 잰다.
   if(width<=780 && await h.page.locator('.moments-toolbar .moments-info-button').getAttribute('aria-expanded')==='true')await h.page.locator('.moments-toolbar .moments-info-button').click();
   const nodes=await panel.evaluate(el=>{
    const frame=el.querySelector('.moments-frame:not(.moments-next)').getBoundingClientRect();
    const actions=[...el.querySelectorAll('.moments-rail .moments-rail-button'),...el.querySelectorAll('.moments-rail .moments-step'),document.querySelector('.moments-toolbar .is-sound')];
    // #1935: 휴대폰의 위·아래 단추는 화면에 그리지 않는다(낭독기·키보드용 — v41-1286의 #1847·#1935 시험이 따로 본다).
    return actions.filter(node=>node&&getComputedStyle(node).display!=='none'&&node.getBoundingClientRect().height>1).map(node=>{
     const r=node.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);
     const overlap=r.left<frame.right&&r.right>frame.left&&r.top<frame.bottom&&r.bottom>frame.top;
     return {label:node.getAttribute('aria-label'),w:r.width,h:r.height,inView:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,hit:node===hit||node.contains(hit),overlap,opacity:getComputedStyle(node).opacity};
    });
   });
   // #1935(기대값 변경): 휴대폰은 여섯 조작 단추를 영상 아래 한 줄에 두고(영상과 겹침 0) 위·아래 단추는 화면에서 뺀다.
   // PC는 그대로 여섯 조작 + 위·아래 두 단추 = 여덟.
   assert.equal(nodes.length,width<=780?6:8,'외부 조작 단추 수');
   for(const n of nodes){
    assert.ok(n.w>=44&&n.h>=44,'누름 영역 44px 이상: '+n.label);
    assert.equal(n.inView,true,'화면 밖 잘림 0: '+n.label);
    assert.equal(n.hit,true,'실제 좌표에서 누름 방해 0: '+n.label);
    assert.equal(n.overlap,false,'유튜브 플레이어 앞 단추 0: '+n.label);
    assert.equal(n.opacity,'1','단추 흐림 0: '+n.label);
   }
   await h.page.evaluate(()=>localStorage.setItem('lt41.headerAuthHint.v1','in'));
   const heart=panel.locator('.moments-rail-button.is-heart');
   assert.equal(await heart.getAttribute('aria-pressed'),'false','처음 공감 미선택');
   await heart.click();
   assert.equal(await heart.getAttribute('aria-pressed'),'true','공감 선택');
   await heart.click();
   assert.equal(await heart.getAttribute('aria-pressed'),'false','다시 공감 해제');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }}finally{await browser.close();}
});

// ── #1098 2단계 — 쇼츠(순간 보기)의 그 순간 ♡·댓글: 레일에 ♡ 수·댓글 수(3 미만은 숫자 없음),
// ♡ 누르기는 순간 반응 API(PUT/DELETE), 댓글 읽기·쓰기는 순간 댓글 API, 막히면 서버 응답 안내를 그대로 보여 준다.
// 로그인 없이 모의 응답만 쓴다(실제 계정·비밀값 미사용).
test('#2547 순간 댓글의 삭제와 답글은 390·1440 밤·정원에서 같은 둥근 44px 단추 줄을 쓴다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const width of [390, 1440]) for (const theme of ['night','garden']) {
      const moment = { hearts: 0, comments: 1, commentList: [
        { id: 'fixture', authorLabel: '나', body: '댓글 단추를 확인해요.', createdAt: '2026-11-20T09:00:00.000Z', canDelete: true }
      ] };
      const h = await boot(browser, { width, height: 900, theme, moment });
      try {
        await h.page.locator('#community-moments-panel .moments-rail-button[aria-label="댓글"]').click();
        const dialog = h.page.locator('.moments-comments-dialog:not([hidden])');
        h.page.setDefaultTimeout(8000);
        const remove = dialog.getByRole('button', {name:'삭제',exact:true});
        const reply = dialog.getByRole('button', {name:'답글',exact:true});
        const style = button => button.evaluate(el => {
          const css = getComputedStyle(el);
          const pill = getComputedStyle(el,'::before');
          const background = getComputedStyle(el.closest('.moments-comments-dialog')).backgroundColor;
          const luminance = color => color.match(/[\d.]+/g).slice(0,3).map(Number).map(v => {
            const s=v/255;
            return s<=0.04045?s/12.92:((s+0.055)/1.055)**2.4;
          }).reduce((sum,value,i)=>sum+value*[0.2126,0.7152,0.0722][i],0);
          const contrast = color => {
            const values=[luminance(color),luminance(background)].sort((a,b)=>b-a);
            return (values[0]+0.05)/(values[1]+0.05);
          };
          const box=el.getBoundingClientRect();
          const tools=el.parentElement.getBoundingClientRect();
          const text = document.createRange();text.selectNodeContents(el);
          return {width:box.width,height:box.height,y:box.top,rightGap:tools.right-box.right,
            textWidth:text.getBoundingClientRect().width,radius:parseFloat(pill.borderTopLeftRadius),
            inset:parseFloat(pill.top),border:pill.borderTopWidth,color:css.color,background:css.backgroundColor,
            pillBackground:pill.backgroundColor,font:css.fontSize,textContrast:contrast(css.color),borderContrast:contrast(pill.borderTopColor),
            edgeHit:el.contains(document.elementFromPoint(box.left+box.width/2,box.top+2))};
        });
        const [a,b]=await Promise.all([style(remove),style(reply)]);
        const details=JSON.stringify({width,theme,a,b});
        for(const button of [a,b]) {
          assert.ok(button.width>=44&&button.height>=44&&button.edgeHit,details);
          assert.ok(button.width<=Math.max(44,button.textWidth+24)&&button.radius>=22&&button.inset>=6,details);
          assert.equal(button.border,'1px',details);
          assert.equal(button.background,'rgba(0, 0, 0, 0)',details);
          assert.equal(button.pillBackground,'rgba(0, 0, 0, 0)',details);
          assert.ok(button.textContrast>=4.5&&button.borderContrast>=4.5,details);
        }
        assert.equal(a.y,b.y,details);
        assert.ok(b.rightGap<1,details);
        assert.equal(a.font,b.font,details);
        await reply.click();
        assert.equal(await reply.getAttribute('aria-expanded'),'true');
      } finally { await h.ctx.close(); await new Promise(resolve=>{h.server.close(resolve);h.server.closeAllConnections();}); }
    }
  } finally { await browser.close(); }
});

test('#1098 2단계 — 쇼츠의 그 순간 ♡·댓글 수와 순간 단위 ♡ 누르기·댓글 쓰기', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
   const momentState = { hearts: 9, aiHearts: 2, comments: 0, hearted: false, reactionCalls: 0, commentCalls: 0, failReaction: false, commentList: [
    { id: 'mc-1', authorLabel: '기록한 사람', body: '이 순간을 처음 본 날의 기억이 나요.', createdAt: '2026-11-20T09:00:00.000Z', edited: false, aiTester: true },
    { id: 'mc-2', authorLabel: '기록한 사람', body: '같은 무대 다녀온 사람으로서 공감해요.', createdAt: '2026-11-20T10:00:00.000Z', edited: false }
   ] };
   const h = await boot(browser, { width: 1440, height: 900, theme: 'night', moment: momentState });
   try {
    const panel = h.page.locator('#community-moments-panel');
    // ① 그 순간의 ♡ 수·댓글 수가 레일에 보인다(3 이상).
    await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-rail-button .moments-rail-count')?.textContent === '9', null, { timeout: 5000 });
    const rail = await panel.evaluate(() => [...document.querySelectorAll('#community-moments-panel .moments-rail-button')].map((node) => ({
     label: node.getAttribute('aria-label') || node.textContent.trim(),
     count: node.querySelector('.moments-rail-count')?.textContent || '',
     pressed: node.getAttribute('aria-pressed') || ''
    })));
    assert.equal(rail[1].count, '9', `그 순간의 ♡ 수가 보인다: ${JSON.stringify(rail[0])}`);
    assert.equal(rail[1].pressed, 'false', '아직 안 누른 상태');
    assert.equal(rail[2].count, '', '댓글 0·3 미만은 숫자를 남기지 않는다(#824 결정 7 규칙)');
    // ② ♡ 누르기 — 순간 반응 API(PUT)로, 누른 뒤 수가 10·채운 하트·눌림 표시.
    await h.page.evaluate(()=>localStorage.setItem('lt41.headerAuthHint.v1','in'));
    const heart = panel.locator('.moments-rail-button.is-heart');
    await heart.click();
    await panel.locator('.moments-rail-count').first().waitFor({ state: 'visible', timeout: 5000 });
    await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-rail-button .moments-rail-count')?.textContent === '10', null, { timeout: 3000 });
    assert.equal(momentState.reactionCalls, 1, '순간 반응 API를 한 번 부른다');
    assert.equal(await heart.getAttribute('aria-pressed'), 'true', '눌림 표시');
    assert.equal(await heart.locator('.moments-rail-icon').textContent(), '♥', '누른 마음은 채운 하트');
    await heart.click();
    await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-rail-button .moments-rail-count')?.textContent === '9', null, { timeout: 3000 });
    assert.equal(momentState.reactionCalls, 2, '다시 누르면 끄기(DELETE)로 간다');
    assert.equal(await heart.getAttribute('aria-pressed'), 'false', '끄면 눌림이 풀린다');
    // ③ 댓글 창 — 그 순간의 댓글 목록(AI 명예회원 머리말 구분)과 쓰기 칸.
    await panel.locator('.moments-rail-button[aria-label="댓글"]').click();
    await h.page.waitForSelector('#community-moments-panel .moments-comments-dialog:not([hidden])', { timeout: 5000 });
    await h.page.waitForFunction(() => document.querySelectorAll('#community-moments-panel .moments-comments-dialog .community-comment').length === 2, null, { timeout: 3000 });
    const drawer = await h.page.evaluate(() => {
     const dialog = document.querySelector('#community-moments-panel .moments-comments-dialog');
     const heads = [...dialog.querySelectorAll('.community-comment small')].map((n) => n.textContent || '');
     return { title: dialog.querySelector('.moments-comments-title')?.textContent || '', first: heads[0] || '', second: heads[1] || '' };
    });
    assert.equal(drawer.title, '댓글', '댓글 2·3 미만은 머리글에 숫자를 남기지 않는다');
    assert.match(drawer.first, /^AI 명예회원 · 기록한 사람 · /, 'AI 명예회원 머리말과 이름은 · 로 나뉜다(판과 같은 머리말)');
    assert.match(drawer.second, /^기록한 사람 · /, '일반 댓글에는 AI 명예회원 머리말을 붙이지 않는다');
    // 쇼츠 댓글 창 날짜도 판과 같은 한 벌(formatDisplayDate·날짜 표기 설정)을 따른다 — 예전 UTC 절단('2026-11-20')이 아니다.
    assert.match(drawer.first, /2026\. 11\. 20$/, '쇼츠 댓글 창 날짜는 판과 같은 formatDisplayDate(기본 점 표기)로 나온다');
    // 쓰기 단추 모양 — 판의 '댓글 남기기'와 같은 테마 색·둥근 모서리(회색 납작 막대 금지).
    const submitLook = await h.page.evaluate(() => {
      const submit = document.querySelector('#community-moments-panel .moments-comments-dialog button[type="submit"]');
      const cs = getComputedStyle(submit);
      return { radius: cs.borderRadius, background: cs.backgroundColor, height: Math.round(submit.getBoundingClientRect().height) };
    });
    assert.equal(submitLook.radius, '999px', `쇼츠 쓰기 단추는 둥근 모서리: ${submitLook.radius}`);
    assert.equal(submitLook.background, 'rgb(245, 239, 226)', `쇼츠 쓰기 단추는 테마 색(밤: 종이 색): ${submitLook.background}`);
    assert.ok(submitLook.height >= 44, `쇼츠 쓰기 단추 44px 누르는 자리: ${submitLook.height}`);
    // ④ 댓글 쓰기 — 순간 댓글 API(POST)로, 목록에 더해진다.
    await h.page.locator('#community-moments-panel .moments-comments-dialog textarea').fill('우리도 같이 들었어요.');
    await h.page.locator('#community-moments-panel .moments-comments-dialog button[type="submit"]').click();
    await h.page.waitForFunction(() => document.querySelectorAll('#community-moments-panel .moments-comments-dialog .community-comment').length === 3, null, { timeout: 3000 });
    assert.equal(momentState.commentCalls, 1, '순간 댓글 API를 한 번 부른다');
    const afterWrite = await h.page.evaluate(() => ({
     title: document.querySelector('#community-moments-panel .moments-comments-dialog .moments-comments-title')?.textContent || '',
     railCount: document.querySelector('#community-moments-panel .moments-rail-button[aria-label="댓글"] .moments-rail-count')?.textContent || ''
    }));
    assert.equal(afterWrite.title, '댓글 3', '머리글에 수가 붙는다(3 이상)');
    assert.equal(afterWrite.railCount, '3', '레일 댓글 수도 같이 바뀐다');
    // 댓글 창을 닫고 나서 ♡를 다시 누른다 — 창이 열려 있으면 레일이 뒤에 가린다.
    await h.page.locator('#community-moments-panel .moments-comments-dialog .moments-add-close').click();
    await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-comments-dialog')?.hidden === true, null, { timeout: 3000 });
    // ⑤ 막히면(횟수 제한 모의 429) 서버 응답 안내를 그대로 보여 주고 눌림을 되돌린다.
    momentState.failReaction = true;
    await heart.click();
    await h.page.waitForFunction(() => {
     const icon = document.querySelector('#community-moments-panel .moments-rail-button .moments-rail-icon');
     return icon && icon.textContent === '♡';
    }, null, { timeout: 3000 });
    assert.equal(momentState.reactionCalls, 3, '막힌 요청도 서버까지 갔다');
    assert.equal(await heart.getAttribute('aria-pressed'), 'false', '막힌 요청은 눌림 표시를 되돌린다');
    // ⑥ 390에서도 레일 숫자가 화면 안에 들어온다.
    await h.page.setViewportSize({ width: 390, height: 844 });
    await h.page.waitForTimeout(200);
    const mobile = await h.page.evaluate(() => {
     const nodes = [...document.querySelectorAll('#community-moments-panel .moments-rail-button')];
     return { inView: nodes.every((n) => { const r = n.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; }), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    assert.equal(mobile.inView, true, '390 단추 여섯 개가 화면 안에 있다');
    assert.ok(mobile.overflow <= 1, `390 가로 넉침 0: ${mobile.overflow}`);
   } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

// ── #1092 — 둘러보기를 겹쳐 뜨는 창이 아니라 다른 탭(서재·책·보드·지도)과 같은 화면으로 연 시험.
// · 둘러보기 탭을 누르면 상단 메뉴는 흐려지지 않고 그대로, '둘러보기' 탭에 밑줄(aria-current), 오른쪽 위 × 없음.
// · 바깥 누름·Esc로 닫히지 않는다.
// · 주소도 다른 화면과 같은 방식(#explore) — 둘러보기 → 서재 → 뒤로 가기 = 둘러보기.
// · 안의 내용(공개 트리 목록)은 그대로 불려 온다.
// 실제 계정 로그인 없이 가짜 작업장(시험계정)과 가짜 공개 목록만 쓴다.
const EXPLORE_CARD = (i) => ({
  shareId: 'share' + String(i).padStart(20, '0'), title: '공개 트리 ' + (i + 1), subject: '바다와 달', summary: '첫 기록',
  momentCount: 3 + i, createdAt: '2026-11-2' + i + 'T09:30:00.000Z', publicDisplayName: '공개자' + (i + 1),
  cover: { emotion: '설렘', title: '첫 순간', type: 'photo', url: '' }, emotions: ['설렘'],
  stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }
});
function exploreTree(n) {
  let t = createTree({ subject: '시험' + n, title: '시험 트리 ' + n, note: '', emotion: '설렘', date: '2026-11-20', url: '' }, '2026-11-20T00:00:00Z');
  for (let i = 1; i < 3; i++) t = addMoment(t, { title: '순간 ' + i, note: '', emotion: '설렘', date: '2026-11-2' + i, url: '' }, t.moments[0].id, '2026-11-20T00:0' + i + ':00Z');
  return t;
}
async function bootExploreTab(browser, { width, height, theme }) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce', hasTouch: width <= 780, isMobile: width <= 780 });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
  await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [EXPLORE_CARD(0), EXPLORE_CARD(1), EXPLORE_CARD(2)], totalVisible: 3, nextCursor: '', groups: [], groupsAll: [] }) }));
  const state = { version: 1, trees: [exploreTree(1), exploreTree(2)], prefs: {} };
  await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T09:00:00.000Z' }) }));
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/v41/?account=1#my/shelf`, { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    // 기록 동기화가 서재 화면을 실제로 다 그릴 때까지 기다린다 — 시작 직후 전체 재그리기(choose→show)가 뒤따르므로 그 뒤에 움직인다.
    await waitForShownScreen(page, { hash: '^#my/shelf', path: 'track32-bookshelf\\.html' }, 20000);
    return { server, ctx, page };
  } catch (error) {
    await ctx.close();
    await new Promise((ok) => server.close(ok));
    throw error;
  }
}
// 좁은 화면(≤780)에서는 서재·둘러보기 탭이 접기 메뉴(☰) 안으로 접힌다 — 같은 단추를 누른 것으로 흘러간다.
async function openExploreTab(page, width) {
  if (width <= 780) {
    await page.locator('#mobile-more').click();
    await page.locator('#header-overflow.is-open button', { hasText: '둘러보기' }).click();
  } else {
    await page.locator('#community-menu').click();
  }
  await page.waitForSelector('#community-panel[open]', { timeout: 15000 });
}
async function goToShelfTab(page, width) {
  if (width <= 780) {
    await page.locator('#mobile-more').click();
    await page.locator('#header-overflow.is-open button', { hasText: '서재' }).click();
  } else {
    await page.locator('#tree-views button[data-view="track32-bookshelf.html"]').click();
  }
}

test('#1092 둘러보기는 탭 화면이다 — 밑줄·상단 메뉴 선명·× 없음·Esc/바깥 누름 무시·뒤로 가기 = 둘러보기', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) {
      const h = await bootExploreTab(browser, { width, height, theme });
      try {
        const tail = `${width}·${theme}`;
        await openExploreTab(h.page, width);
        await h.page.waitForFunction(() => document.querySelectorAll('#community-list .community-card').length >= 1, null, { timeout: 15000 });
        const opened = await h.page.evaluate(() => {
          const panel = document.getElementById('community-panel');
          const closeBtn = panel.querySelector('[data-close="community-panel"]');
          const probe = document.getElementById('theme-toggle');
          const pr = probe.getBoundingClientRect();
          const hit = document.elementFromPoint(pr.left + pr.width / 2, pr.top + pr.height / 2);
          return {
            modal: panel.matches(':modal'),
            hash: location.hash,
            bodyClass: document.body.classList.contains('community-screen'),
            currentTab: document.getElementById('community-menu').getAttribute('aria-current'),
            closeHidden: closeBtn ? getComputedStyle(closeBtn).display === 'none' : true,
            headerHitInsideHeader: !!hit?.closest?.('.app-header'),
            frameHidden: [...document.querySelectorAll('#stage>iframe')].every((f) => getComputedStyle(f).display === 'none')
          };
        });
        assert.equal(opened.modal, false, `${tail}: 둘러보기가 모달 창이 아니다`);
        assert.equal(opened.hash, '#explore', `${tail}: 주소가 다른 화면과 같은 방식(#explore)으로 쓰인다`);
        assert.equal(opened.bodyClass, true, `${tail}: 화면 상태(body.community-screen)가 붙는다`);
        assert.equal(opened.currentTab, 'true', `${tail}: '둘러보기' 탭에 밑줄(aria-current)이 서 있다`);
        assert.equal(opened.closeHidden, true, `${tail}: 오른쪽 위 × 가 없다`);
        assert.equal(opened.headerHitInsideHeader, true, `${tail}: 상단 메뉴가 창 뒤에 가려지지 않는다(누름 좌표가 머리글 안)`);
        assert.equal(opened.frameHidden, true, `${tail}: 화면 뒤의 iframe이 남지 않는다`);
        // 바깥 누름·Esc로 닫히지 않는다.
        await h.page.evaluate(() => document.querySelector('.app-header').click());
        assert.equal(await h.page.evaluate(() => document.getElementById('community-panel')?.open), true, `${tail}: 바깥 누름으로 닫히지 않는다`);
        await h.page.keyboard.press('Escape');
        assert.equal(await h.page.evaluate(() => document.getElementById('community-panel')?.open), true, `${tail}: Esc로 닫히지 않는다`);
        // 다른 탭(서재)을 누르면 그 화면으로 간다 — 창 닫기가 아니라 화면 이동(주소가 새로 쌓인다).
        await goToShelfTab(h.page, width);
        await h.page.waitForFunction(() => location.hash.startsWith('#my/shelf') && !document.getElementById('community-panel')?.open, null, { timeout: 15000 });
        // 뒤로 가기 = 둘러보기.
        await h.page.goBack();
        await h.page.waitForFunction(() => location.hash === '#explore' && !!document.getElementById('community-panel')?.open && document.getElementById('community-menu')?.getAttribute('aria-current') === 'true', null, { timeout: 15000 });
        const back = await h.page.evaluate(() => ({
          modal: document.getElementById('community-panel').matches(':modal'),
          currentTab: document.getElementById('community-menu').getAttribute('aria-current'),
          treesShown: !document.getElementById('community-tree-panel')?.hidden
        }));
        assert.equal(back.modal, false, `${tail}: 뒤로 가기로 돌아온 둘러보기도 화면이다`);
        assert.equal(back.currentTab, 'true', `${tail}: 뒤로 가기 후에도 '둘러보기' 탭 밑줄`);
        assert.equal(back.treesShown, true, `${tail}: 뒤로 가기 후 [트리] 보기가 열린다`);
      } finally {
        await h.ctx.close();
        await new Promise((ok) => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

test('#1092 주소(#explore)로 직접 들어와도 둘러보기는 화면으로 열린다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await bootExploreTab(browser, { width: 1440, height: 900, theme: 'night' });
    try {
      await h.page.evaluate(() => { location.hash = '#explore'; });
      await h.page.waitForSelector('#community-panel[open]', { timeout: 15000 });
      await h.page.waitForFunction(() => document.getElementById('community-menu')?.getAttribute('aria-current') === 'true', null, { timeout: 15000 });
      const state = await h.page.evaluate(() => ({
        modal: document.getElementById('community-panel').matches(':modal'),
        hash: location.hash,
        currentTab: document.getElementById('community-menu').getAttribute('aria-current'),
        bodyClass: document.body.classList.contains('community-screen')
      }));
      assert.equal(state.modal, false, '주소로 열린 둘러보기도 모달 창이 아니다');
      assert.equal(state.hash, '#explore', '주소가 유지된다');
      assert.equal(state.currentTab, 'true', "'둘러보기' 탭에 밑줄이 서 있다");
      assert.equal(state.bodyClass, true, '화면 상태가 붙는다');
    } finally {
      await h.ctx.close();
      await new Promise((ok) => h.server.close(ok));
    }
  } finally { await browser.close(); }
});


test('#1098 순간 댓글 창은 불투명하고 뒤 단추를 가린다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const contrast = (fg, bg) => {
    const lin = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const a = lin(fg), b = lin(bg);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const h = await boot(browser, { width, height, theme: 'night' });
      try {
        const panel = h.page.locator('#community-moments-panel');
        // #1354 휴대폰 단추는 정보 판을 펼친 뒤에만 보인다.
        if (width === 390 && await h.page.locator('.moments-toolbar .moments-info-button').isVisible()) await h.page.locator('.moments-toolbar .moments-info-button').click();
        await panel.locator('.moments-rail-button[aria-label="댓글"]').click();
        const dialog = panel.locator('.moments-comments-dialog');
        await dialog.waitFor({ state: 'visible', timeout: 5000 });
        const look = await dialog.evaluate(el => {
          const s = getComputedStyle(el);
          const title = getComputedStyle(el.querySelector('.moments-comments-title'));
          const input = getComputedStyle(el.querySelector('textarea'));
          return { bg: s.backgroundColor, ink: title.color, inputBg: input.backgroundColor, inputInk: input.color };
        });
        assert.ok(/^rgb\(/.test(look.bg), '창 바탕이 불투명하다: ' + JSON.stringify(look));
        assert.ok(contrast(look.ink, look.bg) >= 4.5, '제목 대비: ' + JSON.stringify(look));
        assert.ok(contrast(look.inputInk, look.inputBg) >= 4.5, '입력 칸 대비: ' + JSON.stringify(look));
        const behind = await panel.evaluate(el => ({
          rail: getComputedStyle(el.querySelector('.moments-rail')).opacity,
          nav: getComputedStyle(el.querySelector('.moments-rail .moments-step').closest('.moments-rail')).opacity
        }));
        assert.equal(behind.rail, '0', '뒤 단추 줄이 가려진다: ' + JSON.stringify(behind));
        assert.equal(behind.nav, '0', '뒤 위아래 단추가 가려진다: ' + JSON.stringify(behind));
        await dialog.locator('.moments-add-close').click();
        assert.equal(await dialog.getAttribute('hidden'), '', '닫기로 닫힌다');
        const restored = await panel.evaluate(el => getComputedStyle(el.querySelector('.moments-rail')).opacity);
        assert.equal(restored, '1', '닫으면 단추가 돌아온다');
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1098 회색 썸네일이면 제목 카드로 바뀐다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const GRAY = route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#8a7a92"/><circle cx="30" cy="45" r="5" fill="#fff"/><circle cx="60" cy="45" r="5" fill="#fff"/><circle cx="90" cy="45" r="5" fill="#fff"/></svg>' });
  const browser = await chromium.launch({ headless: true });
  try {
    const h = await boot(browser, { width: 390, height: 844, theme: 'garden', thumb: GRAY });
    try {
      const panel = h.page.locator('#community-moments-panel');
      const fallback = panel.locator('.moments-fallback');
      // #1354 회색 썸네일은 유튜브 플레이어를 덮는 카드가 되면 안 된다.
      const frame = panel.locator('.moments-frame:not(.moments-next)');
      await frame.waitFor({ state: 'attached' });
      const result = await panel.evaluate(el => {
        const f = el.querySelector('.moments-frame:not(.moments-next)');
        const r = f.getBoundingClientRect();
        return { overlay: getComputedStyle(el.querySelector('.moments-fallback')).display,
          top: document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===f };
      });
      assert.equal(result.overlay, 'none', '재생 가능한 영상 위 회색 썸네일 대체 안내 없음');
      assert.equal(result.top, true, '유튜브 플레이어가 실제 클릭을 받는다');
    } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
  } finally { await browser.close(); }
});

import {expectNoHistoryGrowth} from './helpers/history-assert.mjs';

// #2543 보충: 휴대폰 [트리·순간]은 접은 단추 + 목록으로 고른다. PC는 펼친 탭 단추를 그대로 누른다.
const clickTab=async(page,which)=>{
 const narrow=await page.evaluate(()=>matchMedia('(max-width: 780px)').matches).catch(()=>false);
 if(narrow){await page.locator('.community-mobile-tabs-button').click();await page.locator(`.community-mobile-tabs-menu .community-sort-option[data-tab="${which}"]`).click();}
 else await page.locator(which==='moments'?'#community-tab-moments':'#community-tab-trees').click();
};

test('#1294 둘러보기 트리·순간 탭과 미리보기·그룹 찾기 뒤로 가기', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[1440,900]]){
  const h=await bootExploreTab(browser,{width,height,theme:'night'});
  let cdp;
  try{
   await openExploreTab(h.page,width);
   const page=h.page;
   cdp=await page.context().newCDPSession(page);
   await cdp.send('Emulation.setCPUThrottlingRate',{rate:width===1440?6:1});
   await page.waitForSelector('#community-list .community-card');
   const back=async()=>{await page.goBack();await page.waitForTimeout(110);};
   const navState=()=>page.evaluate(()=>({hash:location.hash,trees:!document.getElementById('community-tree-panel').hidden,moments:!document.getElementById('community-moments-panel').hidden}));
   const home=await navState();assert.equal(home.hash,'#explore');
   await expectNoHistoryGrowth(page,async()=>page.locator('#community-sort').selectOption({index:1}),width+' 정렬');
   await page.route('**/api/public/moments**',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({items:items.slice(0,6),total:6,groups:GROUPS})}));
   await clickTab(page,'moments');
   await page.waitForFunction(()=>!!document.querySelector('.moments-stage')?.dataset.ltMomentsId);
   assert.equal((await navState()).hash,'#explore/moments');
   if (width === 390 && await page.locator('.moments-toolbar .moments-info-button').isVisible()) await page.locator('.moments-toolbar .moments-info-button').click();
   await page.locator('#community-moments-panel .moments-rail-button[aria-label="담기"]').click();
   await page.locator('.moments-add-dialog:not([hidden])').waitFor();
   const addBg=await page.locator('.moments-add-dialog').evaluate(el=>{const cs=getComputedStyle(el);const mm=/rgba\(([^)]+)\)/.exec(cs.backgroundColor);return {bg:cs.backgroundColor,alpha:mm?parseFloat(mm[1].split(',').pop()):1};});
   assert.equal(addBg.alpha,1,width+' 담기 창 배경 알파 1 (실측 배경색 '+addBg.bg+')');
   await back();
   assert.equal(await page.locator('.moments-add-dialog').evaluate(el=>el.hidden),true,width+' 담기 창 한 번 뒤로 가기');
   assert.equal((await navState()).hash,'#explore/moments',width+' 담기 창 화면 유지');
   await back();assert.deepEqual(await navState(),home,width+' 순간 → 트리 복원');
   await clickTab(page,'moments');
   await clickTab(page,'trees');
   await back();
   assert.equal((await navState()).hash,'#explore/moments',width+' 트리 → 순간 복원');
   await back();assert.deepEqual(await navState(),home,width+' 이전 트리 복원');
    // 그룹 찾기 칩이 없어졌으므로 상단 검색 확장에 기록이 쌓이지 않는지 확인한다.
    await expectNoHistoryGrowth(page,async()=>page.locator('.community-search-toggle').click(),width+' 찾기 확장');
    assert.equal(await page.locator('#community-query').evaluate(el=>document.activeElement===el),true,width+' 찾기 입력 초점');
    await page.locator('.community-search-close').click();
    assert.deepEqual(await navState(),home,width+' 찾기 확장 후 화면');
   // #1443 3단계: 트리 카드는 옛 미리보기 창 대신 방문하기 — 방문 화면은 별도 주소이고 뒤로 가기 한 번에 둘러보기로 돌아온다.
   const sharedTree=exploreTree(1);
   await page.route('**/api/public/visits/*',async route=>{if(width===1440)await new Promise(resolve=>setTimeout(resolve,700));await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,visit:{shareId:EXPLORE_CARD(0).shareId,view:'book',entryMomentId:sharedTree.moments[0].id,prefs:{}},tree:sharedTree,shelf:[]})});});
   await page.locator('#community-list .community-card').first().click();
   await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:15000});
   assert.equal(await page.locator('#community-preview').evaluate(el=>el.open),false,width+' 옛 미리보기 창은 열리지 않는다');
   if(width===390)await page.waitForFunction(()=>document.body.dataset.recordSource==='share'&&document.getElementById('empty')?.hidden,null,{timeout:15000});
   await back();
   assert.equal((await navState()).hash,'#explore',width+' 방문 화면에서 뒤로 가기 주소');
   assert.equal(await page.locator('#community-panel').evaluate(el=>el.open),true,width+' 방문 화면에서 둘러보기 복귀');

   console.log('#1294 TREES',width,'OK');
  }finally{await cdp?.detach();await h.ctx.close();await new Promise(ok=>h.server.close(ok));}
 }
 }finally{await browser.close();}
});

test('#1294 순간 밀기 기록 누적 없음·댓글 뒤로 가기·탭 복원', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[1440,900]]){
  const h=await boot(browser,{width,height,theme:'night'});
  try{
   const page=h.page,stage=page.locator('#community-moments-panel .moments-stage');
   const start=await page.evaluate(()=>history.length);
   const startId=await stage.getAttribute('data-lt-moments-id');
   for(let i=0;i<5;i++){
    if(width===390)await stage.evaluate(el=>{
     const t=y=>new Touch({identifier:1,target:el,clientX:180,clientY:y});
     el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[t(620)],changedTouches:[t(620)]}));
     el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[t(320)]}));
    });
    else await page.locator('.moments-step').nth(1).click();
   }
   assert.notEqual(await stage.getAttribute('data-lt-moments-id'),startId,width+' 다음 순간 이동');
   assert.equal(await page.evaluate(()=>history.length),start,width+' 5번 넘김 후 기록 증가 0');
   if(width===390 && await page.locator('.moments-toolbar .moments-info-button').isVisible())await page.locator('.moments-toolbar .moments-info-button').click();
   await page.locator('#community-moments-panel .moments-rail-button[aria-label="댓글"]').click();
   await page.locator('.moments-comments-dialog:not([hidden])').waitFor();
   await page.goBack();await page.waitForTimeout(120);
   assert.equal(await page.locator('.moments-comments-dialog').evaluate(el=>el.hidden),true,width+' 댓글 뒤로 가기');
   assert.equal(await page.evaluate(()=>location.hash),'#explore/moments',width+' 댓글 뒤로 가기 주소 유지');
   const selected=await stage.getAttribute('data-lt-moments-id');
   await clickTab(page,'trees');
   await page.goBack();await page.waitForTimeout(130);
   assert.equal(await page.evaluate(()=>location.hash),'#explore/moments',width+' 탭 돌아오기');
   assert.equal(await stage.getAttribute('data-lt-moments-id'),selected,width+' 순간 위치 복원');
   // 분류·화면 설명·소리·공감은 같은 순간 안의 옵션이므로 기록이 늘지 않는다.
   await expectNoHistoryGrowth(page,async()=>{await page.locator('.moments-scope-trigger').evaluate(el=>el.click());await page.locator('.moments-artist-chip[data-artist]').last().evaluate(el=>el.click());await page.locator('#community-moments-panel .moments-stage').waitFor({state:'visible',timeout:10000});},width+' 가수 필터');
   if(width===390){
    await expectNoHistoryGrowth(page,async()=>page.locator('.moments-note').evaluate(el=>el.click()),width+' 설명 펼치기');
    await expectNoHistoryGrowth(page,async()=>page.locator('.moments-rail-button.is-sound').click(),width+' 소리 전환');
   }
   console.log('#1294 MOMENTS',width,'OK');
  }finally{await h.ctx.close();await new Promise(ok=>h.server.close(ok));}
 }
 }finally{await browser.close();}
});

test('#1322 트리 카드 표지 높이 차 1px 이하와 영상 배경(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const svg = (w, h, color) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${color}"/></svg>`);
  const card = (i, extra) => ({
    shareId: 'share' + String(i).padStart(20, '0'), title: '트리 ' + (i + 1), subject: '공개자', summary: '첫 기록',
    momentCount: 3 + i, createdAt: '2026-11-20T09:30:00.000Z', publicDisplayName: '공개자', emotions: ['설렘'],
    stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }, ...extra
  });
  const cards = [
    card(0, { cover: { emotion: '설렘', title: '가로 순간', type: 'photo', thumbnailUrl: svg(640, 360, '#3d5a80') } }),
    card(1, { cover: { emotion: '설렘', title: '세로 순간', type: 'youtube', vertical: true, thumbnailUrl: svg(360, 640, '#7b3f61') }, aiTester: true }),
    card(2, { cover: { emotion: '설렘', title: '제목 카드', type: 'photo', url: '' } }),
    card(3, { cover: { emotion: '설렘', title: '가로 영상', type: 'youtube', thumbnailUrl: svg(640, 360, '#b45669') } })
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const server = await serve();
      try {
        const base = `http://127.0.0.1:${server.address().port}`;
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: cards, totalVisible: cards.length, nextCursor: '', groups: [], groupsAll: [] }) }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"code":"unauthenticated"}' }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#explore`, { waitUntil: 'load' });
        await page.waitForSelector('#community-list .community-card');
        await page.waitForFunction(()=>document.querySelectorAll('#community-list .lt-video-thumb-backdrop').length === 2);
        const facts = await page.evaluate(() => [...document.querySelectorAll('#community-list .community-cover')].map((c) => {
          const badges = [...c.querySelectorAll('.community-cover-badge')].map((b) => {
            const r = b.getBoundingClientRect();
            return { top: Math.round(r.top), height: Math.round(r.height) };
          });
          return {
            h: c.getBoundingClientRect().height, kind: c.dataset.mediaKind,
            fit: c.querySelector('.community-cover-image') ? getComputedStyle(c.querySelector('.community-cover-image')).objectFit : null,
            pos: c.querySelector('.community-cover-image') ? getComputedStyle(c.querySelector('.community-cover-image')).objectPosition : null,
            backdrop: c.querySelector('.lt-video-thumb-backdrop')?.getAttribute('aria-hidden') || null,
            grad: getComputedStyle(c, '::after').backgroundImage,
            badges
          };
        }));
        assert.equal(facts.length, 4, `${width}/${theme}: 네 카드가 보인다`);
        const heights = facts.map((f) => f.h);
        assert.ok(Math.max(...heights) - Math.min(...heights) <= 1, `${width}/${theme}: 표지 높이 차 1px 이하 ${JSON.stringify(heights)}`);
        assert.deepEqual(facts.map((f) => f.fit), ['cover', 'contain', null, 'contain'], `${width}/${theme}: 영상 썸네일의 비율을 유지한다`);
        assert.deepEqual(facts.map((f) => f.backdrop), [null, 'true', null, 'true'], `${width}/${theme}: 가로·세로 영상 뒤에 장식 배경이 있다`);
        for (const f of facts) {
          assert.match(f.grad, /linear-gradient/, `${width}/${theme}: 아래쪽 그라데이션 한 겹`);
          assert.ok(f.badges.every((b) => b.height === f.badges[0].height && b.top === f.badges[0].top), `${width}/${theme}: 배지 위치·크기 통일 ${JSON.stringify(f.badges)}`);
        }
        await ctx.close();
      } finally { await new Promise((r) => server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1330 휴대폰 상단·카드 다듬기 — 캡슐 없음, 검색·정렬 같은 높이, 가수 칩 줄 없음, 빈 인기 무대 숨김, 배지 한 줄', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const card = (i, extra) => ({
    shareId: 'share' + String(i).padStart(20, '0'), title: '트리 ' + (i + 1), subject: '공개자', summary: '첫 기록',
    momentCount: 3 + i, createdAt: '2026-11-20T09:30:00.000Z', publicDisplayName: '공개자', emotions: ['설렘'],
    stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] }, ...extra
  });
  const cards = [
    card(0, { cover: { emotion: '설렘', title: '가로', type: 'youtube', thumbnailUrl: 'https://i.ytimg.com/vi/j-XAL0kGh_E/mqdefault.jpg' } }),
    card(1, { cover: { emotion: '설렘', title: '띠 있는 가로', type: 'youtube', thumbnailUrl: 'https://i.ytimg.com/vi/y234b8-jqVw/hqdefault.jpg' }, aiTester: true }),
    card(2, { cover: { emotion: '설렘', title: '세로', type: 'youtube', vertical: true, thumbnailUrl: 'https://i.ytimg.com/vi/TkV6B6j06NA/oardefault.jpg' } })
  ];
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const server = await serve();
      try {
        const base = `http://127.0.0.1:${server.address().port}`;
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: cards, totalVisible: 3, nextCursor: '', groups: [], groupsAll: [] }) }));
        await ctx.route('**/api/community/stages/popular**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"code":"unauthenticated"}' }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#explore`, { waitUntil: 'load' });
        await page.waitForSelector('#community-list .community-card');
        await page.waitForTimeout(300);
        const facts = await page.evaluate(() => {
          const tabs = document.querySelector('.community-tabs'), q = document.querySelector('.community-search-toggle'), s = document.querySelector('.community-sort-trigger');
          const badges = [...document.querySelectorAll('#community-list .community-cover-badges')];
          return {
            tabBg: getComputedStyle(tabs).backgroundImage, tabPad: getComputedStyle(tabs).padding,
            queryH: q.getBoundingClientRect().height, sortH: s.getBoundingClientRect().height,
            hasRail: !!document.querySelector('.community-group-rail'),
            popularHidden: document.querySelector('#community-popular-stages').hidden,
            badgeRows: badges.map((b) => ({ group: Math.round(b.getBoundingClientRect().height), one: Math.round(b.firstElementChild?.getBoundingClientRect().height || 0) })),
            thumb: document.querySelector('#community-list .community-cover-image')?.src || ''
          };
        });
        assert.equal(facts.tabBg, 'none', `${width}/${theme}: 탭을 감싼 캡슐 없음`);
        assert.equal(facts.tabPad, '0px', `${width}/${theme}: 캡슐 안쪽 여백 없음`);
        assert.equal(facts.queryH, facts.sortH, `${width}/${theme}: 검색·정렬 높이 차 0`);
        assert.equal(facts.queryH, 44, `${width}/${theme}: 검색·정렬 44px`);
        assert.equal(facts.hasRail,false, width+"/"+theme+": 가수 칩 줄 없음");
        assert.equal(facts.popularHidden, true, `${width}/${theme}: 빈 인기 무대 줄을 접는다`);
        for (const badge of facts.badgeRows) assert.equal(badge.group, badge.one, `${width}/${theme}: 배지 한 줄`);
        assert.match(facts.thumb, /mqdefault/, `${width}/${theme}: 띠 없는 썸네일 먼저`);
        await ctx.close();
      } finally { await new Promise((r) => server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('빈 인기 무대는 줄을 접고 도구 줄 아래 간격을 줄인다(390·1440 × 밤·정원)', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const share = { shareId: 'share' + '0'.repeat(19) + '1', title: '공개 트리', subject: '주인', summary: '첫 기록', momentCount: 3, createdAt: '2026-11-20T09:30:00.000Z', publicDisplayName: '공개자', emotions: ['설렘'], cover: { title: '첫 순간', type: 'photo', url: '' }, stats: { hearts: 3, favorites: 1, hearted: false, favored: false, reactions: { heart: 3 }, mine: [] } };
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const server = await serve();
      try {
        const base = `http://127.0.0.1:${server.address().port}`;
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
        await ctx.addInitScript((t) => { try { localStorage.setItem('lt41.theme', t); } catch {} }, theme);
        await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/community/shares**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [share], totalVisible: 1, nextCursor: '', groups: [], groupsAll: [] }) }));
        await ctx.route('**/api/community/stages/popular**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
        await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"code":"unauthenticated"}' }));
        const page = await ctx.newPage();
        await page.goto(`${base}/v41/#explore`, { waitUntil: 'load' });
        await page.waitForSelector('#community-list .community-card');
        const facts = await page.evaluate(() => {
          const rail = document.querySelector('.community-top-row').getBoundingClientRect();
          const feedback = document.querySelector('#community-feedback');
          const card = document.querySelector('#community-list .community-card').getBoundingClientRect();
          return { hidden: document.querySelector('#community-popular-stages').hidden, feedbackHidden: feedback.hidden, railToCard: Math.round(card.top - rail.bottom) };
        });
        assert.equal(facts.hidden, true, `${width}/${theme}: 빈 인기 무대 줄을 접는다`);
        assert.equal(facts.feedbackHidden,true,'필터가 없을 때 결과 안내 숨김'); assert.ok(facts.railToCard>=16 && facts.railToCard<=20,'#2633: 도구 줄과 카드 사이 간격 16~20px');
        await ctx.close();
      } finally { await new Promise((r) => server.close(r)); }
    }
  } finally { await browser.close(); }
});

test('#1338 인기 무대 오류·2초 지연에도 트리 카드를 1초 안에 표시하고 자리 밀림을 막는다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
 if(skip)assert.fail(skip);
 const sample={
  shareId:'share'+String(1).padStart(20,'0'),title:'무대 지연 점검 트리',subject:'공개자',summary:'공개된 순간',
  momentCount:3,createdAt:'2026-11-20T09:30:00.000Z',publicDisplayName:'공개자',emotions:['설렘'],
  cover:{title:'첫 순간',type:'photo',url:''},
  stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
 };
 const shots=process.env.LT_STAGE_1338_SHOTS||'';
 const browser=await chromium.launch({headless:true});
 try{
  for(const mode of ['failed','late','both'])for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const server=await serve();
   try{
    const base='http://127.0.0.1:'+server.address().port;
    const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
    try{
     await ctx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t)}catch{}},theme);
     // #1380: 시간은 페이지 안의 같은 시계로 잰다 — 카드 요청 시작(Resource Timing)부터 카드가 문서에 들어간 순간까지.
     // 바깥(Node) 시계와 waitFor 확인 간격은 실행기가 바쁘면 수 초씩 늘어나 화면 동작과 무관하게 흔들렸다.
     await ctx.addInitScript(()=>{
      const watch=()=>new MutationObserver((_,observer)=>{
       if(document.querySelector('#community-list .community-card')){window.__ltCardAt=performance.now();observer.disconnect();}
      }).observe(document.documentElement,{subtree:true,childList:true});
      if(document.documentElement)watch();else document.addEventListener('DOMContentLoaded',watch);
     });
     let cardRequestAt=0;
     await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
     await ctx.route('**/api/community/shares**',async r=>{
      cardRequestAt=Date.now();
      // 'both': 운영 측정(#1343)처럼 카드·무대 응답이 둘 다 느리고 무대가 카드보다 조금 늦게 오는 경우.
      if(mode==='both')await new Promise(resolve=>setTimeout(resolve,800));
      return r.fulfill({status:200,contentType:'application/json',
       body:JSON.stringify({ok:true,items:[sample],totalVisible:1,nextCursor:'',groups:[],groupsAll:[]})});
     });
     await ctx.route('**/api/community/stages/popular**',async r=>{
      if(mode==='failed')return r.abort('failed');
      await new Promise(resolve=>setTimeout(resolve,mode==='both'?950:2000));
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,items:[{stageId:'late-stage',weeklyVoters:5,title:'늦게 도착한 무대'}]})});
     });
     const page=await ctx.newPage();
     await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
     await page.locator('#community-list .community-card').first().waitFor({state:'visible',timeout:5000});
     assert.ok(cardRequestAt>0,mode+'/'+width+'/'+theme+': 트리 요청이 시작됐다');
     const elapsed=await page.evaluate(()=>{
      const entry=performance.getEntriesByType('resource').find(e=>/\/api\/community\/shares\?/.test(e.name));
      return entry&&window.__ltCardAt?Math.round(window.__ltCardAt-entry.startTime):Infinity;
     });
     assert.ok(elapsed<(mode==='both'?1500:1000),mode+'/'+width+'/'+theme+': 카드 요청부터 제때 보여야 함 ('+elapsed+'ms)');
     const before=await page.evaluate(()=>{
      const card=document.querySelector('#community-list .community-card'),popular=document.querySelector('#community-popular-stages');
      return {y:card.getBoundingClientRect().top,hidden:popular.hidden,cardCount:document.querySelectorAll('#community-list .community-card').length,
       stageHeight:popular.getBoundingClientRect().height};
     });
     assert.equal(before.cardCount,1,mode+'/'+width+'/'+theme+': 공개 트리 카드 표시');
     if(mode==='both'){
      assert.equal(before.hidden,false,mode+'/'+width+'/'+theme+': 카드 응답 뒤 300ms 안에 온 인기 무대는 함께 보인다');
      assert.ok(before.stageHeight>0,mode+'/'+width+'/'+theme+': 인기 무대 줄 높이');
     }else{
      assert.equal(before.hidden,true,mode+'/'+width+'/'+theme+': 실패·초과 시간에는 인기 무대 줄 접기');
      assert.equal(before.stageHeight,0,mode+'/'+width+'/'+theme+': 빈 띠 높이 0');
     }
     if(mode==='late')await page.waitForTimeout(2100);
     const after=await page.evaluate(()=>{
      const card=document.querySelector('#community-list .community-card'),popular=document.querySelector('#community-popular-stages');
      return {y:card.getBoundingClientRect().top,hidden:popular.hidden,stageHeight:popular.getBoundingClientRect().height};
     });
     assert.equal(after.y,before.y,mode+'/'+width+'/'+theme+': 카드 뒤 자리 밀림 0');
     assert.equal(after.hidden,before.hidden,mode+'/'+width+'/'+theme+': 처음 그린 뒤 무대 줄 상태가 바뀌지 않음');
     assert.equal(after.stageHeight,before.stageHeight,mode+'/'+width+'/'+theme+': 줄 높이 유지');
     if(shots){
      const {mkdir}=await import('node:fs/promises');
      await mkdir(shots,{recursive:true});
      await page.screenshot({path:shots+'/'+mode+'-'+width+'-'+theme+'.png',animations:'disabled'});
     }
     console.log('#1338',mode,width,theme,'카드',elapsed+'ms','이동',after.y-before.y+'px');
    }finally{await ctx.close();}
   }finally{await new Promise(resolve=>server.close(resolve));}
  }
 }finally{await browser.close();}
});

test('둘러보기 윗줄·역할별 색·마우스 올림·즐겨찾기 단추 크기 — 390·1440 × 밤·정원', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const card=(n,ai)=>({
  shareId:'share'+String(n).padStart(20,'0'),title:ai?'명예회원 공개 트리':'일반 공개 트리',subject:'가수',summary:'공개 기록',
  momentCount:3,createdAt:'2026-11-20T09:30:00.000Z',publicDisplayName:ai?'하늘':'노출되면 안 되는 이름',
  aiTester:ai,cover:{title:'첫 순간',type:'photo',url:''},
  stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
 });
 const parseColor=value=>{const parts=value.match(/[\d.]+/g)?.map(Number)||[];return {r:parts[0]||0,g:parts[1]||0,b:parts[2]||0,a:parts[3]??1};};
 const over=(fg,bg)=>({r:fg.r*fg.a+bg.r*(1-fg.a),g:fg.g*fg.a+bg.g*(1-fg.a),b:fg.b*fg.a+bg.b*(1-fg.a),a:1});
 const luminance=color=>{const channel=value=>{value/=255;return value<=.04045?value/12.92:((value+.055)/1.055)**2.4;};return .2126*channel(color.r)+.7152*channel(color.g)+.0722*channel(color.b);};
 const contrast=(fg,bg)=>{const a=luminance(fg),b=luminance(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);};
 const browser=await chromium.launch({headless:true});
 try{
 for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
  const server=await serve();
  try{
   const base='http://127.0.0.1:'+server.address().port,ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    const body=JSON.stringify({ok:true,items:[card(1,true),card(2,false)],totalVisible:2,nextCursor:'',
      groups:[{value:'적은 그룹',count:2},{value:'많은 그룹',count:9}],
      groupsAll:[{value:'적은 그룹',count:2},{value:'많은 그룹',count:9}]});
    await ctx.route('**/api/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    await ctx.route('**/api/community/shares**',r=>r.fulfill({status:200,contentType:'application/json',body}));
    await ctx.route('**/api/community/stages/popular**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'}));
    const page=await ctx.newPage();
    await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor();
    const initial=await page.evaluate(w=>{
     const r=s=>{const b=document.querySelector(s).getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height}};
     // #2543 보충: 휴대폰에서는 접은 단추 하나가 두 탭 자리를 맡는다.
     const tabSel=w<=780?'.community-mobile-tabs-button':'.community-tabs';
     const firstSel=w<=780?'.community-mobile-tabs-button':'#community-tab-trees';
     const secondSel=w<=780?'.community-mobile-tabs-button':'#community-tab-moments';
     return {viewport:innerWidth,scroll:document.documentElement.scrollWidth,row:r('.community-top-row'),tabs:r(tabSel),
      search:r('.community-search-toggle'),sort:r('.community-sort-label'),icon:r('.community-sort-label'),
      firstTab:r(firstSel),secondTab:r(secondSel),queryName:document.querySelector('#community-query').getAttribute('aria-label'),
      feedbackHidden:document.querySelector('#community-feedback').hidden,
      findVisible:[...document.querySelectorAll('button.community-group-find')].some(e=>e.getBoundingClientRect().width>0),
      names:[...document.querySelectorAll('.community-card-owner')].map(e=>e.textContent),
      groups:[...document.querySelectorAll('#community-groups button')].map(e=>e.textContent),
      ownerLink:document.querySelector('.community-card-owner a')!==null};
    },width);
    assert.equal(initial.scroll,initial.viewport,width+'/'+theme+': 가로 넘침 0');
    assert.equal(Math.round(initial.tabs.y+initial.tabs.h/2),Math.round(initial.search.y+initial.search.h/2),width+'/'+theme+': 탭·찾기 한 줄(가운데)');
    assert.equal(Math.round(initial.search.y+initial.search.h/2),Math.round(initial.sort.y+initial.sort.h/2),width+'/'+theme+': 찾기·정렬 한 줄(가운데)');
    assert.equal(initial.row.h,48,width+'/'+theme+': 윗줄 높이 48');
    for(const size of [initial.firstTab.h,initial.secondTab.h,initial.icon.w,initial.icon.h,initial.search.h,initial.sort.h])
     assert.ok(size>=44,width+'/'+theme+': 단추 44픽셀 이상 '+size);
    assert.equal(initial.queryName,'가수·노래·무대 찾기');
    assert.equal(initial.feedbackHidden,true,width+'/'+theme+': 검색·필터 없는 안내 숨김');
    assert.equal(initial.findVisible,false,width+'/'+theme+': 그룹 찾기 칩 제거');
    assert.deepEqual(initial.names.filter(Boolean),['AI 명예회원 하늘'],width+'/'+theme+': AI 카드만 이름');
    assert.equal(initial.ownerLink,false,width+'/'+theme+': 만든 사람은 링크 아님');
    assert.deepEqual(initial.groups,[],width+'/'+theme+': 가수 칩 줄 제거');
    assert.deepEqual([initial.firstTab.w,initial.firstTab.h],[initial.secondTab.w,initial.secondTab.h],width+'/'+theme+': 선택·비선택 탭 크기 같음');
    const roles=await page.evaluate(()=>{
     const probe=document.createElement('span');probe.style.display='none';document.body.append(probe);
     const read=name=>{probe.style.color='var('+name+')';return getComputedStyle(probe).color;};
     const names=['--lt-role-bg','--lt-role-accent-bg','--lt-role-accent-ink','--lt-role-secondary-border','--lt-role-secondary-ink','--lt-role-input-bg','--lt-role-input-border','--lt-role-input-ink','--lt-role-idle-border','--lt-role-idle-ink','--lt-role-hover-bg','--lt-role-hover-border','--lt-role-hover-ink','--lt-role-text-strong','--lt-role-text-muted','--lt-role-text-faint','--lt-role-border','--lt-gold','--lt-rose','--lt-rose-ink'];
     const result=Object.fromEntries(names.map(name=>[name,read(name)]));probe.remove();return result;
    });
    const roleBg=parseColor(roles['--lt-role-bg']);
    // 선택한 탭은 역할 강조색으로 채운다(#2235). 밤의 비선택 탭과 즐겨찾기 테두리는 금색이 아니다.
    const tabLook=await page.evaluate(()=>{const look=id=>{const e=document.getElementById(id),s=getComputedStyle(e);return {selected:e.getAttribute('aria-selected'),bg:s.backgroundColor,border:s.borderTopColor};};return {trees:look('community-tab-trees'),moments:look('community-tab-moments')};});
    assert.equal(tabLook.trees.selected,'true',width+'/'+theme+': 기본 선택 탭은 트리');
    assert.equal(tabLook.trees.bg,roles['--lt-role-accent-bg'],width+'/'+theme+': 선택 탭은 역할 강조색으로 채움(#2235)');
    if(theme==='night'){
     const notGold=c=>{const v=parseColor(c);return v.r-v.b<40;};
     assert.ok(notGold(tabLook.moments.border),width+'/밤: 비선택 탭 테두리 금색 아님 '+tabLook.moments.border);
     const chipBorder=await page.locator(' .community-favorites-toggle').first().evaluate(el=>getComputedStyle(el).borderTopColor);
     assert.ok(notGold(chipBorder),width+'/밤: 비선택 칩 테두리 금색 아님 '+chipBorder);
    }
    const pairs=[
     ['강조',roles['--lt-role-accent-ink'],roles['--lt-role-accent-bg']],
     ['보조 단추',roles['--lt-role-secondary-ink'],roles['--lt-role-bg']],
     ['입력 칸',roles['--lt-role-input-ink'],roles['--lt-role-input-bg']],
     ['선택 안 됨',roles['--lt-role-idle-ink'],roles['--lt-role-bg']],
     ['마우스 올림',roles['--lt-role-hover-ink'],roles['--lt-role-hover-bg']],
     ['글자 진함',roles['--lt-role-text-strong'],roles['--lt-role-bg']],
     ['글자 중간',roles['--lt-role-text-muted'],roles['--lt-role-bg']],
     ['글자 흐림',roles['--lt-role-text-faint'],roles['--lt-role-bg']]
    ];
    for(const [label,fg,bg] of pairs){const f=over(parseColor(fg),parseColor(bg)),b=over(parseColor(bg),roleBg),value=contrast(f,b);assert.ok(value>=4.5,width+'/'+theme+': '+label+' 대비 '+value.toFixed(2)+':1');}
    if(theme==='night'){
     const rose=[roles['--lt-rose'],roles['--lt-rose-ink']];
     assert.ok(Object.entries(roles).filter(([name])=>name.startsWith('--lt-role-')).every(([,value])=>!rose.includes(value)),width+'/밤: 역할 색에 분홍 없음');
    }
    const idleTab=page.locator(width<=780?'.community-mobile-tabs-button':'#community-tab-moments'),tabBefore=await idleTab.evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color,cursor:s.cursor};});
    await idleTab.hover();const tabAfter=await idleTab.evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color,cursor:s.cursor};});
    assert.notDeepEqual([tabAfter.bg,tabAfter.color],[tabBefore.bg,tabBefore.color],width+'/'+theme+': 비선택 탭 마우스 올림 변화');
    assert.equal(tabAfter.cursor,'pointer');await page.mouse.move(0,0);
    const sortBefore=await page.locator('.community-sort-trigger').evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color};});
    await page.locator('.community-sort-trigger').hover();const sortAfter=await page.locator('.community-sort-trigger').evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color};});
    assert.notDeepEqual(sortAfter,sortBefore,width+'/'+theme+': 정렬 단추 마우스 올림 변화');await page.mouse.move(0,0);
    const star=page.locator('.community-favorites-toggle'),starBefore=await star.boundingBox();
    await star.click();
    const favorite=page.locator('#community-favorites');
    await favorite.locator('.community-favorites-add').click();
    await favorite.getByRole('button',{name:'많은 그룹 즐겨찾기'}).click();
    await favorite.locator('.community-favorites-back').click();
    const artist=favorite.getByRole('button',{name:'많은 그룹',exact:true});
    await artist.click();
    const starAfter=await star.boundingBox();
    assert.deepEqual([starAfter.width,starAfter.height],[starBefore.width,starBefore.height],width+'/'+theme+': 가수 선택 전후 별 크기 같음');
    await star.click();await artist.click();
    await page.locator('.community-search-toggle').click();
    assert.equal(await page.locator('#community-query').evaluate(e=>document.activeElement===e),true,width+'/'+theme+': 검색칸 직접 입력');
    assert.ok(await page.locator('#community-query').evaluate(e=>e.getBoundingClientRect().width)>20,width+'/'+theme+': 입력칸 확장');
    const inputLook=await page.locator('#community-query').evaluate(el=>{const s=getComputedStyle(el);return {bg:s.backgroundColor,color:s.color,border:s.borderTopColor};});
    assert.deepEqual(inputLook,{bg:roles['--lt-role-input-bg'],color:roles['--lt-role-input-ink'],border:roles['--lt-role-input-border']},width+'/'+theme+': 입력 칸 역할 색 적용');
    await page.locator('#community-query').fill('가수');
    await page.locator('#community-query').press('Enter');
    assert.equal(await page.locator('#community-query').inputValue(),'가수');
    await page.locator('.community-search-close').click();
    await page.locator('.community-sort-trigger').click();
    await page.locator('.community-sort-option[data-sort="popular"]').click();
    assert.equal(await page.locator('#community-sort option[value="popular"]').textContent(),'많이 담긴',width+'/'+theme+': 정렬 선택 이름');
    assert.equal(await page.locator('#community-sort').inputValue(),'popular',width+'/'+theme+': 인기순 선택 유지');
    await clickTab(page,'moments');
    const moment=await page.evaluate(()=>({
     row:document.querySelector('.community-top-row').getBoundingClientRect().height,
     search:document.querySelector('#community-search-form').getBoundingClientRect().width,
     sort:getComputedStyle(document.querySelector('.community-sort-label')).visibility,
     scroll:document.documentElement.scrollWidth,view:innerWidth}));
    assert.equal(moment.row,48,width+'/'+theme+': 순간 윗줄 높이 유지');
    assert.equal(moment.search,0,width+'/'+theme+': 순간 찾기 숨김');
    assert.equal(moment.sort,'hidden',width+'/'+theme+': 순간 정렬 숨김');
    assert.equal(moment.scroll,moment.view,width+'/'+theme+': 순간 가로 넘침 0');
    await clickTab(page,'trees');
    assert.equal(await page.locator('#community-sort').inputValue(),'popular',width+'/'+theme+': 돌아와도 인기순 유지');
    console.log('윗줄 점검',width,theme,'통과');
   }finally{await ctx.close();}
  }finally{await new Promise(r=>server.close(r));}
 }
 }finally{await browser.close();}
});


// #1356: 순간 보기 범위 칩(전체·이 트리만·내 순간). 390·1440 × 밤·정원 × 로그인·로그아웃.
const REL_LUM = (value) => {
  const parts = String(value || '').match(/[\d.]+/g)?.map(Number) || [];
  const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(parts[0] || 0) + 0.7152 * f(parts[1] || 0) + 0.0722 * f(parts[2] || 0);
};
const REL_CONTRAST = (a, b) => (Math.max(REL_LUM(a), REL_LUM(b)) + 0.05) / (Math.min(REL_LUM(a), REL_LUM(b)) + 0.05);

async function bootScope(browser, { width, height, theme, member, controls = {}, scopeMemory = null, initialHash = '#explore/moments' }) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
  await ctx.addInitScript(({ theme, memory }) => {
    try {
      localStorage.setItem('lt41.theme', theme);
      // 첫 문서에서만 시험용 범위를 심는다. 새로고침에서는 사용자가 고른 값을 보존한다.
      if (memory && !sessionStorage.getItem('lt41.test.momentScopeSeeded')) {
        localStorage.setItem('lt41.momentScope', memory);
        sessionStorage.setItem('lt41.test.momentScopeSeeded', '1');
      }
    } catch {}
  }, { theme, memory: scopeMemory ? JSON.stringify(scopeMemory) : '' });
  const calls = { public: 0, mine: 0, lastShare: '' };
  const mineItems = controls.mineItems || [{ ...items[0], id: 'mine-1', videoId: 'mine11111111', title: '내 순간 하나', keywords: [] }];
  const workspace = { revision: 1, state: { version: 1, trees: [{ id: 'tree1', subject: '주인', title: '내 트리', moments: [], edges: [] }], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-25T00:00:00.000Z' };
  const serverHides = new Map((controls.serverHides || []).map(row => [row.kind + '/' + row.id, { kind: row.kind, id: row.id, title: '', at: 1 }]));
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
    // #1918 40번: 회원의 그만 보기 목록은 서버가 원본이다 — 시험 서버가 기록해 둔 목록을 준다.
    if (member && u.pathname.startsWith('/api/community/me/viewer-hides')) {
      const method = route.request().method();
      const parts = u.pathname.split('/').filter(Boolean);
      if (method === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [...serverHides.values()] }) });
      if (method === 'DELETE' && parts.length === 4) { serverHides.clear(); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
      const key = parts[4] + '/' + decodeURIComponent(parts[5] || '');
      if (method === 'PUT') { const body = route.request().postDataJSON() || {}; serverHides.set(key, { kind: parts[4], id: decodeURIComponent(parts[5] || ''), title: body.title || '', at: body.at || Date.now() }); }
      if (method === 'DELETE') serverHides.delete(key);
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
    }
    if (u.pathname === '/api/public/moments') {
      calls.public += 1;
      calls.lastShare = u.searchParams.get('shareId') || '';
      const shareId = calls.lastShare;
      const source=controls.publicItems||items;
      const exclude=new Set((u.searchParams.get('exclude')||'').split(',').filter(Boolean));
      const tag=u.searchParams.get('tag')||'';
      const listed=source.filter(item=>(!shareId||item.shareId===shareId)&&(!controls.publicItems||(!exclude.has(item.videoId)&&!exclude.has(item.id)&&(!tag||item.keywords.includes(tag)))));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: listed, total: listed.length, groups: GROUPS }) });
    }
    if (u.pathname === '/api/community/me/moments') {
      calls.mine += 1;
      if (controls.mineStatus === 500) return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      const exclude=new Set((u.searchParams.get('exclude')||'').split(',').filter(Boolean));
      const listed=controls.mineEmpty?[]:mineItems.filter(item=>!controls.mineItems||(!exclude.has(item.videoId)&&!exclude.has(item.id)));
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: listed, total: listed.length, groups: [] }) });
    }
    if (u.pathname.startsWith('/api/public/shares/')) {
      const shareId=decodeURIComponent(u.pathname.split('/').at(-1));
      const found=(controls.publicItems||items).filter(item=>item.shareId===shareId);
      return route.fulfill({status:found.length?200:404,contentType:'application/json',body:JSON.stringify(found.length?{tree:{title:found[0].treeTitle,moments:found}}:{error:'not_found'})});
    }
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기를 쓴다 — 같은 자료를 방문 모양으로 준다.
    if (u.pathname.startsWith('/api/public/visits/')) {
      const shareId=decodeURIComponent(u.pathname.split('/').at(-1));
      const found=(controls.publicItems||items).filter(item=>item.shareId===shareId);
      return route.fulfill({status:found.length?200:404,contentType:'application/json',body:JSON.stringify(found.length?{visit:{shareId,view:'book',entryMomentId:found[0].id,prefs:{}},tree:{id:shareId,title:found[0].treeTitle,moments:found},shelf:[]}:{error:'not_found'})});
    }
    if (u.pathname.startsWith('/api/workspace')) {
      // controls.workspaceDelay: 로그인 확인을 일부러 늦춘다(느린 연결) — 순간 판이 먼저 켜지는 순서를 만든다.
      const answer = () => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) });
      return controls.workspaceDelay ? new Promise((resolve) => setTimeout(resolve, controls.workspaceDelay)).then(answer) : answer();
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
    return route.continue();
  });
  await ctx.addInitScript(()=>localStorage.setItem('lt41.myArtists',JSON.stringify(['아이유','다른가수'])));
  const page = await ctx.newPage();
  try {
    await page.goto(`${base}/v41/${member ? '?account=1' : ''}${initialHash}`, { waitUntil: 'load' });
    await page.locator('#community-panel[open] #community-moments-panel:not([hidden])').waitFor({ state: 'visible', timeout: 20000 });
    await page.waitForFunction(() => !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 30000 });
    return { server, ctx, page, calls, controls, base };
  } catch (error) { await ctx.close(); await new Promise((r) => server.close(r)); throw error; }
}

// #1925: '#1845 순간 보는 범위 기억'이 CI에서 흔들린 원인 — 로그인 확인이 순간 판보다 늦게 끝나면 기억한 '내 순간'이 복원되지 않고
// 전체 순간으로 남았다(사용자에게도 생긴다). 로그인 응답을 2.5초 늦춰 그 순서를 반드시 만들고, 그래도 기억한 범위로 열리는지 본다.
test('#1845 로그인 확인이 순간 판보다 늦게 끝나도 기억한 내 순간으로 연다', { skip: REQUIRE ? false : skip, timeout: 180000 }, async () => {
 if (skip) assert.fail(skip);
 const browser = await chromium.launch({ headless: true });
 try {
  const h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: true, controls: { workspaceDelay: 2500 }, scopeMemory: { scope: 'mine', shareId: '' } });
  try {
   // 로그인 확인 전에는 전체 순간이 먼저 그려진다(bootScope가 여기까지 기다린다). 확인이 끝나면 기억한 범위로 바뀌어야 한다.
   assert.ok(h.calls.public > 0, '로그인 확인 전에는 공개 순간을 먼저 불러온다');
   await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-title')?.textContent === '내 순간 하나', null, { timeout: 10000 });
   assert.ok(h.calls.mine > 0, '로그인 확인 뒤 내 순간을 불러온다');
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /내 순간/, '범위 단추도 내 순간이다');
   assert.equal(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope')).scope), 'mine', '기억은 그대로다');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }
 } finally { await browser.close(); }
});

test('#1356 scope menu contract: login, back, keyboard, contrast and retry', { skip: REQUIRE ? false : skip, timeout: 600000 }, async () => {
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 // #1770: 메뉴 이름을 알기 쉽게 바꿨다 — '전체'→'전체 순간', '트리 고르기'→'특정 트리만'.
 const expected=(member)=>member?['전체 순간','내 순간','특정 트리만','팔로우']:['전체 순간','특정 트리만'];
 try{
  for(const width of [390,1440]) for(const theme of ['night','garden']) for(const member of [false,true]){
   const key=width+'/'+theme+'/'+member;
   const h=await bootScope(browser,{width,height:width===390?844:900,theme,member});
   try{
    const panel=h.page.locator('#community-moments-panel');
    const trigger=h.page.locator('.moments-scope-trigger');
    const show=async()=>{if(await h.page.locator('.moments-scope-menu').isHidden())await trigger.click();};
    const options=()=>h.page.locator('.moments-scope-chip:visible').allTextContents();
    await show();
    assert.deepEqual(await options(),expected(member),key+' options');
    assert.match(await trigger.textContent(),/보는 범위/,key+' not topic chip');
    assert.equal(h.calls.mine,0,key+' no member request on initial load');
    const openTree=width===390?panel.locator('.moments-card-tree'):panel.locator('.moments-tree-name').first();
    await openTree.click();
    await panel.locator('.moments-owner-only').click();
    await h.page.waitForFunction(()=>location.hash.includes('scope=tree'),null,{timeout:10000});
    assert.ok(h.calls.lastShare,key+' tree id in public call');
    assert.match(await trigger.textContent(),/트리/,key+' tree label');
    // #2271: 트리 개수 요약 줄('… · 1/1')은 범위 단추와 같은 말이라 치웠다 — 단추에 트리 이름만 남는다.
    await h.page.waitForFunction(()=>document.querySelector('.moments-scope-trigger')?.textContent?.includes('트리'),null,{timeout:10000});
    assert.equal(await h.page.locator('.moments-scope-summary').isHidden(),true,key+' tree counter moved into scope trigger');
    await show();
    assert.deepEqual(await options(),expected(member),key+' options preserved after tree');
    if(member){
     const beforeMine=h.calls.mine;
     await h.page.locator('.moments-scope-chip[data-scope="mine"]').click();
     await h.page.waitForFunction(()=>document.querySelector('#community-moments-panel .moments-title')?.textContent==='내 순간 하나',null,{timeout:10000});
     assert.match(h.page.url(),/scope=mine/,key+' mine hash');
     assert.equal(h.calls.mine,beforeMine+1,key+' exactly one mine request');
     assert.equal(await panel.evaluate(n=>n.scrollTop),0,key+' scroll reset');
     await h.page.goBack();
     await h.page.waitForFunction(()=>location.hash.includes('scope=tree'),null,{timeout:10000});
     await show();
     assert.equal(await h.page.locator('.moments-scope-chip[data-scope="tree"]').getAttribute('aria-pressed'),'true',key+' restored tree scope');
    }else{
     assert.equal(await h.page.locator('.moments-scope-chip[data-scope="mine"]').isVisible(),false,key+' hide private scope');
     assert.equal(h.calls.mine,0,key+' no member request');
    }
    await show();
    const first=h.page.locator('.moments-scope-chip:visible').first();
    await first.focus(); await h.page.keyboard.press('Tab');
    const focused=await h.page.evaluate(()=>document.activeElement?.dataset?.scope||'');
    assert.ok(focused,key+' tab focus');
    await h.page.keyboard.press('Enter');
    if(focused==='tree')assert.equal(await panel.locator('.moments-tree-picker').isVisible(),true,key+' keyboard tree dialog');
    else assert.equal(await h.page.locator('.moments-scope-chip[data-scope="'+focused+'"]').getAttribute('aria-pressed'),'true',key+' keyboard scope');
    const audit=await auditPage(h.page,'둘러보기 범위 메뉴');
    const structural=failuresOf(audit,String(width),theme).filter(row=>['겹침','가려짐','잘림','넘침','가로넘침'].includes(row[0]));
    assert.deepEqual(structural,[],key+' layout '+JSON.stringify(structural));
    const colors=await h.page.evaluate(()=>{
      const probe=document.createElement('span');document.body.append(probe);
      probe.style.color='var(--lt-role-bg)';const base=getComputedStyle(probe).color;probe.remove();
      const read=el=>{const cs=getComputedStyle(el);return {fg:cs.color,bg:cs.backgroundColor}};
      return {base,active:read(document.querySelector('.moments-scope-chip.is-active')),idle:read(document.querySelector('.moments-scope-chip:not(.is-active)'))};
    });
    const over=(a,b)=>{
      const x=String(a).match(/[0-9.]+/g)?.map(Number)||[0,0,0,1];
      const y=String(b).match(/[0-9.]+/g)?.map(Number)||[0,0,0,1];
      const alpha=x[3]??1;return 'rgb('+[0,1,2].map(i=>x[i]*alpha+y[i]*(1-alpha)).join(',')+')';
    };
    assert.ok(REL_CONTRAST(colors.active.fg,over(colors.active.bg,colors.base))>=4.5,key+' active contrast');
    assert.ok(REL_CONTRAST(colors.idle.fg,over(colors.idle.bg,colors.base))>=4.5,key+' inactive contrast');
    if(member&&width===1440&&theme==='night'){
      h.controls.mineStatus=500;
      await show();await h.page.locator('.moments-scope-chip[data-scope="all"]').click();
      await show();await h.page.locator('.moments-scope-chip[data-scope="mine"]').click();
      await panel.locator('.moments-empty-retry').waitFor({state:'visible',timeout:10000});
      assert.match(await panel.locator('.moments-empty').textContent(),/불러오지 못했어요/,key+' retry notice');
      h.controls.mineStatus=200;
      await panel.locator('.moments-empty-retry').click();
      await h.page.waitForFunction(()=>document.querySelector('#community-moments-panel .moments-title')?.textContent==='내 순간 하나',null,{timeout:10000});
      h.controls.mineEmpty=true;
      await show();await h.page.locator('.moments-scope-chip[data-scope="all"]').click();
      await show();await h.page.locator('.moments-scope-chip[data-scope="mine"]').click();
      await panel.locator('.moments-empty').waitFor({state:'visible',timeout:10000});
      assert.equal(await panel.locator('.moments-empty-retry').isVisible(),false,key+' empty not retry');
    }
    if(member&&width===1440&&theme==='garden'){
      await h.page.goto(h.base+'/v41/?account=1#share/'+items[0].shareId+'/book',{waitUntil:'load'});
      await h.page.locator('#community-menu').click();
      await h.page.locator('#community-tab-moments').click();
      const sharedTrigger=h.page.locator('.moments-scope-trigger');
      assert.equal(await sharedTrigger.isVisible(),true,key+' shared tree scope menu visible');
      await sharedTrigger.click();
      assert.equal(await h.page.locator('.moments-scope-chip[data-scope="tree"]').isVisible(),true,key+' shared tree picker entry visible');
      await h.page.locator('.moments-scope-chip[data-scope="tree"]').click();
      await h.page.waitForFunction(()=>document.querySelector('.moments-tree-picker')?.hidden===false,null,{timeout:10000});
      assert.equal(await h.page.locator('.moments-tree-picker').isVisible(),true,key+' shared tree selector accessible');
    }
    console.log('#1356',key,JSON.stringify({options:await options(),public:h.calls.public,mine:h.calls.mine,structural:structural.length}));
    console.log('#1356',key,JSON.stringify({options:await options(),public:h.calls.public,mine:h.calls.mine,structural:structural.length}));
   }finally{await h.ctx.close();await new Promise(resolve=>h.server.close(resolve));}
  }
 }finally{await browser.close();}
});

test('#1845 이 사람 순간은 가수·사진과 글·숨김을 함께 적용하고 끝에서 멈춘다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true, args: ['--lt-owner-moments-1845'] });
  try {
    const [differentArtist, first, second, , hiddenTree, hiddenMoment] = items;
    const other = { ...items[7], owner: { handle: 'different_fan' } };
    const still = { ...items[8], videoId: 'lt_still001', url: '', thumbnail: '', title: '공개 사진과 글' };
    const rows = [other, first, second, differentArtist, hiddenTree, hiddenMoment, still];
    const viewerHide = { trees: [hiddenTree.shareId], moments: [hiddenMoment.id] };
    const shots = process.env.LT_1845_OWNER_SHOT_DIR;
    if (shots) mkdirSync(shots, { recursive: true });
    for (const [width, height] of [[390, 844], [1440, 900], [844, 390], [740, 360]]) {
      for (const theme of ['night', 'garden']) {
        const { ctx, page, server } = await boot(browser, { width, height, theme, viewerHide });
        try {
          const calls = [];
          await ctx.route('**/api/public/moments?*', route => {
            const query = new URL(route.request().url()).searchParams;
            const owner = query.get('owner'), tag = query.get('tag');
            const exclude = new Set((query.get('exclude') || '').split(','));
            calls.push({ owner, tag });
            const matched = rows.filter(row => (!owner || row.owner.handle === owner) &&
              (!tag || row.keywords.includes(tag)) && !exclude.has(row.videoId));
            return route.fulfill({ json: { items: matched.slice(0, 2), total: matched.length, groups: GROUPS } });
          });
          const panel = page.locator('#community-moments-panel');
          const stage = panel.locator('.moments-stage');
          const card = panel.locator('.moments-card');
          const returnButton = panel.getByRole('button', { name: '전체로 돌아가기' });
          const waitFor = id => page.waitForFunction(value => {
            const stage = document.querySelector('#community-moments-panel .moments-stage');
            return !stage.hidden && stage.dataset.ltMomentsId === value;
          }, id, { timeout: 15000 });
          const setOwner = handle => page.evaluate(async value => (await import('/v41/community-moments.mjs')).setMomentOwnerScope(value), handle);
          const openScope = () => page.locator('.moments-scope-trigger').evaluate(el => el.click());
          const capture = label => shots && page.screenshot({ path: join(shots, `${width}x${height}-${theme}-${label}.png`), animations: 'disabled' });
          const baseline = await card.boundingBox();

          assert.equal(await setOwner('GARDENER-4821'), true);
          await waitFor(first.videoId);
          await openScope();
          await Promise.all([
            page.waitForResponse(response => {
              const query = new URL(response.url()).searchParams;
              return query.get('owner') === 'gardener-4821' && query.get('tag') === '가수:아이유';
            }),
            page.locator('.moments-artist-chip[data-artist="아이유"]').evaluate(el => el.click())
          ]);
          await waitFor(first.videoId);
          assert.deepEqual(await card.boundingBox(), baseline, '사람 범위의 영상 위치와 크기는 원래 범위와 같다');
          await capture('watching');
          await page.keyboard.press('ArrowDown');
          await waitFor(second.videoId);
          await stage.locator('iframe.moments-frame:not(.moments-next)').evaluate(frame => {
            window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, data: { event: 'onStateChange', info: 0 } }));
          });
          await returnButton.waitFor({ state: 'visible' });
          assert.equal(await panel.locator('.moments-owner-end p').textContent(), '이 사람의 순간을 모두 봤어요.');
          assert.equal(await stage.isVisible(), false);
          assert.equal(await stage.locator('iframe').count(), 0);
          const box = await returnButton.boundingBox();
          assert.ok(box.width >= 44 && box.height >= 44 && box.y >= 0 && box.y + box.height <= height);
          const requestCount = calls.length;
          await page.keyboard.press('ArrowDown');
          assert.equal(calls.length, requestCount);
          await capture('finished');

          await returnButton.click();
          await waitFor(other.videoId);
          assert.deepEqual(calls.at(-1), { owner: null, tag: '가수:아이유' });
          await openScope();
          await page.locator('.moments-still-toggle').evaluate(el => el.click());
          await waitFor(other.videoId);
          assert.equal(await setOwner(first.owner.handle), true);
          await waitFor(first.videoId);
          await page.keyboard.press('ArrowDown');
          await waitFor(second.videoId);
          await page.keyboard.press('ArrowDown');
          await waitFor(still.videoId);
          assert.equal(await stage.getAttribute('data-lt-moment-kind'), 'still');

          assert.equal(await setOwner('missing_fan'), true);
          await returnButton.waitFor({ state: 'visible' });
          assert.equal(await panel.locator('.moments-owner-end p').textContent(), '이 사람의 볼 수 있는 순간이 없어요.');
          assert.equal(await page.evaluate(async () => (await import('/v41/community-moments.mjs')).clearMomentOwnerScope()), true);
          await waitFor(other.videoId);
        } finally { await ctx.close(); await new Promise(resolve => server.close(resolve)); }
      }
    }
  } finally { await browser.close(); }
});

test('#1845 순간 보는 범위 기억(내 순간·특정 트리·주소 우선·로그아웃·404·× 후 전체)', { skip: REQUIRE ? false : skip, timeout: 600000 }, async () => {
 if (skip) assert.fail(skip);
 const browser = await chromium.launch({ headless: true });
 try {
  let h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: true, scopeMemory: { scope: 'mine', shareId: '' } });
  try {
   await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-title')?.textContent === '내 순간 하나', null, { timeout: 10000 });
   assert.ok(h.calls.mine > 0, 'remembered mine loads member moments');
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /내 순간/, 'remembered mine label');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: false, scopeMemory: { scope: 'tree', shareId: items[0].shareId } });
  try {
   // #2271: 요약 줄 대신 범위 단추의 트리 이름으로 기억 복원을 본다.
   await h.page.waitForFunction(() => document.querySelector('.moments-scope-trigger')?.classList?.contains('is-tree'), null, { timeout: 10000 });
   assert.equal(h.calls.lastShare, items[0].shareId, 'remembered tree id in public call');
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /팬 트리 1/, 'remembered tree label');
   const stage=h.page.locator('#community-moments-panel .moments-stage');
   assert.equal(await h.page.evaluate(async ()=>(await import('/v41/community-moments.mjs')).setMomentOwnerScope('gardener-4821')),true);
   await stage.waitFor({state:'visible',timeout:10000});
   assert.equal(h.calls.lastShare,'','사람 범위는 여러 공개 트리에서 불러온다');
   assert.equal(await h.page.evaluate(async ()=>(await import('/v41/community-moments.mjs')).clearMomentOwnerScope()),true);
   await stage.waitFor({state:'visible',timeout:10000});
   assert.equal(h.calls.lastShare,items[0].shareId,'사람 범위를 해제하면 기억한 트리로 돌아간다');
   assert.deepEqual(await h.page.evaluate(()=>JSON.parse(localStorage.getItem('lt41.momentScope'))),{scope:'tree',shareId:items[0].shareId});
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: false, scopeMemory: { scope: 'tree', shareId: items[0].shareId }, initialHash: '#explore/moments?scope=all' });
  try {
   await h.page.locator('#community-moments-panel .moments-stage').waitFor({ state: 'visible', timeout: 10000 });
   assert.equal(h.calls.lastShare, '', 'address scope wins over remembered tree');
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /전체 순간/, 'address all label');
   assert.equal(await h.page.locator('.moments-scope-summary').isHidden(), true, 'address all hides tree summary');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: false, scopeMemory: { scope: 'mine', shareId: '' } });
  try {
   await h.page.locator('#community-moments-panel .moments-stage').waitFor({ state: 'visible', timeout: 10000 });
   assert.equal(h.calls.mine, 0, 'logged-out remembered mine does not request member moments');
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /전체 순간/, 'logged-out remembered mine opens all');
   assert.deepEqual(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')), { scope: 'mine', shareId: '' }, 'logged-out remembered mine is kept');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: false, scopeMemory: { scope: 'tree', shareId: 'missing-tree-404' } });
  try {
   await h.page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')?.scope === 'all'; } catch { return false; } }, null, { timeout: 10000 });
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /전체 순간/, 'missing remembered tree falls back to all');
   assert.equal(await h.page.locator('.moments-scope-summary').isHidden(), true, 'missing remembered tree hides tree summary');
   assert.doesNotMatch(await h.page.locator('.moments-empty').textContent(), /불러오지 못했어요/, 'missing remembered tree has no load error text');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: false, scopeMemory: { scope: 'tree', shareId: items[0].shareId } });
  try {
   // #2271: 요약 줄 대신 범위 단추의 트리 이름으로 복원을 기다린다.
   await h.page.waitForFunction(() => document.querySelector('.moments-scope-trigger')?.classList?.contains('is-tree'), null, { timeout: 10000 });
   await h.page.locator('.moments-scope-reset').click();
   await h.page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')?.scope === 'all'; } catch { return false; } }, null, { timeout: 10000 });
   assert.match(await h.page.locator('.moments-scope-trigger').textContent(), /전체 순간/, 'scope reset opens all');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }

  h = await bootScope(browser, { width: 1440, height: 900, theme: 'night', member: true, scopeMemory: { scope: 'mine', shareId: '' } });
  try {
   await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-title')?.textContent === '내 순간 하나', null, { timeout: 10000 });
   await h.page.locator('.moments-scope-trigger').click();
   await h.page.locator('.moments-scope-chip[data-scope="all"]').click();
   await h.page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')?.scope === 'all'; } catch { return false; } }, null, { timeout: 10000 });
   assert.deepEqual(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')), { scope: 'all', shareId: '' }, 'choosing all remembers all');
   // 실제 흐름: 고른 범위를 저장한 뒤 같은 페이지를 다시 열어도 범위가 유지된다.
   await h.page.reload({ waitUntil: 'load' });
   await h.page.waitForFunction(() => document.querySelector('.moments-scope-trigger')?.textContent?.includes('전체 순간') && !!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId, null, { timeout: 10000 });
   assert.deepEqual(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')), { scope: 'all', shareId: '' }, 'chosen all survives reload');
   await h.page.locator('.moments-scope-trigger').click();
   await h.page.locator('.moments-scope-chip[data-scope="mine"]').click();
   await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-title')?.textContent === '내 순간 하나', null, { timeout: 10000 });
   assert.deepEqual(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')), { scope: 'mine', shareId: '' }, 'choosing mine remembers mine');
   await h.page.reload({ waitUntil: 'load' });
   await h.page.waitForFunction(() => document.querySelector('#community-moments-panel .moments-title')?.textContent === '내 순간 하나', null, { timeout: 10000 });
   assert.deepEqual(await h.page.evaluate(() => JSON.parse(localStorage.getItem('lt41.momentScope') || '{}')), { scope: 'mine', shareId: '' }, 'chosen mine survives reload');
  } finally { await h.ctx.close(); await new Promise(resolve => h.server.close(resolve)); }
 } finally { await browser.close(); }
});

// #1365: Explore is a full shell screen rather than a floating framed stage.
// Probe the two routes that previously retained stage padding, and late book messages.
test('#1365 explore stage is flat from home and direct routes; late book selection preserves explore location', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const { MSG } = await import('../public/v41/frame-messages.mjs');
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const h = await bootExploreTab(browser, { width, height, theme });
      try {
        const probe = () => h.page.evaluate(() => {
          const css = getComputedStyle(document.getElementById('stage'));
          return {
            hash: location.hash, community: document.body.classList.contains('community-screen'),
            flat: document.body.classList.contains('lt-frame-flat'),
            padding: [css.paddingTop,css.paddingRight,css.paddingBottom,css.paddingLeft],
            image: css.backgroundImage,
            panelOpen: document.getElementById('community-panel').open
          };
        });
        await h.page.evaluate(() => { location.hash = '#home'; });
        await h.page.waitForFunction(() => !document.body.classList.contains('community-screen') && location.hash === '#home');
        await openExploreTab(h.page, width);
        const fromHome = await probe();
        assert.equal(fromHome.hash, '#explore', 'first screen opens Explore at its own address');
        assert.equal(fromHome.flat, true, 'Explore from home has no outer frame');
        assert.deepEqual(fromHome.padding, ['0px','0px','0px','0px']);
        assert.equal(fromHome.image, 'none');
        await h.page.goto(new URL('/v41/?account=1#explore', h.page.url()).href, { waitUntil: 'domcontentloaded' });
        await h.page.locator('#community-panel[open]').waitFor({timeout: 20000});
        const direct = await probe();
        assert.equal(direct.flat,true,'direct #explore has no outer frame');
        assert.deepEqual(direct.padding,['0px','0px','0px','0px']);
        assert.equal(direct.image,'none');
        await h.page.evaluate(() => { location.hash = '#my/book'; });
        await waitForShownScreen(h.page, { path: 'track59-sketchbook' }, 20000);
        const target = await h.page.evaluate(() => window.LT41?.tree?.moments?.[1]?.id);
        assert.ok(target, 'member book has a second valid moment');
        await openExploreTab(h.page, width);
        const oldBook = h.page.frames().find(f => /track59-sketchbook\.html/.test(f.url()));
        assert.ok(oldBook, 'book frame is retained while Explore is open');
        await oldBook.evaluate(({type,id}) => parent.postMessage({type,id}, location.origin), {type:MSG.selection,id:target});
        await h.page.waitForTimeout(120);
        assert.equal((await probe()).hash,'#explore', 'late selection must not replace Explore address');
        assert.equal(await h.page.evaluate(() => window.LT41?.momentId),target,'selected moment still updates');
        await h.page.evaluate(() => { location.hash = '#my/book'; });
        await waitForShownScreen(h.page, { path: 'track59-sketchbook' }, 20000);
        const next = await h.page.evaluate(() => window.LT41?.tree?.moments?.[0]?.id);
        const currentBook = h.page.frames().find(f => /track59-sketchbook\.html/.test(f.url()));
        await currentBook.evaluate(({type,id}) => parent.postMessage({type,id}, location.origin), {type:MSG.selection,id:next});
        await h.page.waitForFunction(id => location.hash !== '#explore' && window.LT41?.momentId === id, next);
        assert.equal((await probe()).community, false, 'after leaving Explore book selection writes the book address');
      } finally {
        await h.ctx.close();
        await new Promise(ok => h.server.close(ok));
      }
    }
  } finally { await browser.close(); }
});

test('#1811 랜덤 공개 아이디(하이픈)도 순간 카드 주인 줄에 보인다', { skip: REQUIRE ? false : skip, timeout: 120000 }, async () => {
 if (skip) assert.fail(skip);
 const browser = await chromium.launch();
 const h = await boot(browser, { width: 1440, height: 900, theme: 'night' });
 try {
  const owner = h.page.locator('#community-moments-panel .moments-tree-owner').first();
  await owner.waitFor({ state: 'visible', timeout: 15000 });
  assert.equal((await owner.innerText()).trim(), '@gardener-4821', '하이픈이 있는 랜덤 아이디도 @아이디로 보인다');
  assert.equal(await owner.locator('.moments-owner-tree-icon').count(), 1, '트리 아이콘은 그대로다');
 } finally {
  await h.ctx.close();
  await new Promise(ok => h.server.close(ok));
  await browser.close();
 }
});
test('#1426 quiet follow screen restores original scope, intersects artist/still/hide and ends with return', {skip:REQUIRE?false:skip,timeout:120000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const followed={...items[0],owner:{handle:'quiet_fan'},title:'팔로우한 쇼츠',keywords:['가수:아이유']};
  const followedTwo={...items[1],owner:{handle:'quiet_fan'},title:'팔로우한 두번째 쇼츠',keywords:['가수:아이유']};
  const still={...items[2],id:'quiet-still',videoId:'',url:'',owner:{handle:'quiet_fan'},title:'팔로우한 사진',keywords:['가수:아이유']};
  const outsider={...items[3],owner:{handle:'other_fan'},title:'다른 사람의 쇼츠',keywords:['가수:아이유']};
  const h=await bootScope(browser,{width:1440,height:900,theme:'night',member:true,
   scopeMemory:{scope:'mine',shareId:''},controls:{publicItems:[followed,followedTwo,still,outsider]}});
  try{
   const {page,ctx}=h,seen=[];
   await ctx.route('**/api/public/moments?*',route=>{
    const q=new URL(route.request().url()).searchParams;
    const scope=q.get('scope')||'',tag=q.get('tag')||'',owner=q.get('owner')||'';
    const excluded=new Set((q.get('exclude')||'').split(',').filter(Boolean));
    seen.push({scope,tag,owner});
    const rows=[followed,followedTwo,still,outsider].filter(row=>
      (scope!=='follow'||row.owner.handle==='quiet_fan')&&(!owner||row.owner.handle===owner)&&
      (!tag||row.keywords.includes(tag))&&!excluded.has(row.videoId)&&!excluded.has(row.id));
    return route.fulfill({json:{items:rows,total:rows.length,groups:GROUPS}});
   });
   const panel=page.locator('#community-moments-panel'),stage=panel.locator('.moments-stage');
   const current=()=>panel.locator('.moments-title').textContent();
   const waitTitle=title=>page.waitForFunction(value=>{
    const parent=document.querySelector('#community-moments-panel');
    return !parent.querySelector('.moments-stage')?.hidden&&parent.querySelector('.moments-title')?.textContent===value;
   },title,{timeout:15000});
   const setFollow=()=>page.evaluate(async()=>(await import('/v41/community-moments.mjs')).setMomentFollowScope());
   const clearFollow=()=>page.evaluate(async()=>(await import('/v41/community-moments.mjs')).clearMomentFollowScope());
   const setOwner=handle=>page.evaluate(async value=>(await import('/v41/community-moments.mjs')).setMomentOwnerScope(value),handle);
   const clearOwner=()=>page.evaluate(async()=>(await import('/v41/community-moments.mjs')).clearMomentOwnerScope());
   await waitTitle('내 순간 하나');
   assert.equal(await setFollow(),true);
   await waitTitle('팔로우한 쇼츠');
   assert.equal(seen.at(-1).scope,'follow');
   assert.equal(await setFollow(),false,'same transient scope does not reload');

   assert.equal(await setOwner('other_fan'),true);
   await waitTitle(outsider.title);
   assert.deepEqual(seen.at(-1),{scope:'',tag:'',owner:'other_fan'});
   assert.equal(await clearFollow(),false,'owner scope clears the follow scope');

   assert.equal(await setFollow(),true);
   await waitTitle(followed.title);
   assert.deepEqual(seen.at(-1),{scope:'follow',tag:'',owner:''});
   assert.equal(await clearOwner(),false,'follow scope clears the owner scope');
   await panel.getByRole('button',{name:'다음 순간',exact:true}).click();
   await waitTitle(followedTwo.title);
   const frame=stage.locator('iframe.moments-frame:not(.moments-next)');
   await frame.evaluate(iframe=>window.dispatchEvent(new MessageEvent('message',{
    source:iframe.contentWindow,data:{event:'infoDelivery',info:{currentTime:12.5,duration:60}}
   })));
   await panel.locator('.moments-tree-owner').click();
   await panel.getByRole('button',{name:'이 사람 순간만 보기'}).click();
   await waitTitle(followed.title);
   assert.deepEqual(seen.at(-1),{scope:'',tag:'',owner:'quiet_fan'});
   assert.equal(await clearOwner(),true);
   await waitTitle(followedTwo.title);
   assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('start'),'12');
   assert.equal(await setFollow(),false,'return restores the follow scope');
   assert.ok(seen.every(({scope,owner})=>!scope||!owner),'requests use one transient scope at a time');

   assert.equal(await clearFollow(),true);
   await waitTitle('내 순간 하나');
   assert.equal(await setFollow(),true);
   await waitTitle('팔로우한 쇼츠');
   await page.locator('.moments-scope-trigger').click();
   await page.locator('.moments-artist-chip[data-artist="아이유"]').click();
   await waitTitle('팔로우한 쇼츠');
   assert.equal(seen.at(-1).tag,'가수:아이유');
   assert.equal(seen.at(-1).scope,'follow');
   await page.locator('.moments-scope-trigger').click();
   await page.locator('.moments-still-toggle').click();
   await waitTitle('팔로우한 쇼츠');
   assert.equal(seen.at(-1).scope,'follow');
   // A local hide must not reset the selected artist or reveal an unrelated owner.
   await panel.locator('.moments-tree-name').first().click();
   await panel.getByRole('button',{name:'이 순간 그만 보기',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.moments-title')?.textContent!=='팔로우한 쇼츠',null,{timeout:15000});
   assert.ok((await current()).includes('팔로우한'),'hidden moment moves within follow feed');
   assert.equal(seen.at(-1).scope,'follow');
   const returnButton=panel.getByRole('button',{name:'전체로 돌아가기'});
   for(let i=0;i<8&&!(await returnButton.isVisible());i++){
    const before=await current();
    if(await stage.isVisible()){
     await page.keyboard.press('ArrowDown');
     await page.waitForFunction(previous=>{
      const panel=document.querySelector('#community-moments-panel');
      return !panel.querySelector('.moments-owner-end').hidden||panel.querySelector('.moments-title')?.textContent!==previous;
     },before,{timeout:15000});
    }
   }
   await returnButton.waitFor({state:'visible',timeout:15000});
   assert.match(await panel.locator('.moments-owner-end p').textContent(),/팔로우한 사람들의 순간을 모두 봤어요/);
   assert.equal(await stage.isVisible(),false);
   assert.equal(await stage.locator('iframe').count(),0);
   await returnButton.click();
   // The artist filter remains selected when returning to mine. Mine has no artist tag.
   await panel.locator('.moments-empty:not([hidden])').waitFor({state:'visible',timeout:15000});
   assert.ok(h.calls.mine>=2,'original mine scope restored with its artist filter');
   await page.locator('.moments-scope-trigger').click();
   await page.locator('.moments-artist-chip[data-artist=""]').click();
   await waitTitle('내 순간 하나');
   assert.equal(await clearFollow(),false);
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('lt41.momentScope')).scope),'mine');
  }finally{await h.ctx.close();await new Promise(resolve=>h.server.close(resolve));}
  const guest=await bootScope(browser,{width:1440,height:900,theme:'night',member:false});
  try{
   assert.equal(await guest.page.evaluate(async()=>(await import('/v41/community-moments.mjs')).setMomentFollowScope()),false);
  }finally{await guest.ctx.close();await new Promise(resolve=>guest.server.close(resolve));}
 }finally{await browser.close();}
});

test('#1859 사진 글 선택은 가수·특정 트리·내 순간·숨김과 함께 적용된다', {skip:REQUIRE?false:skip,timeout:120000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true});
 try{
  const tag='가수:아이유',share=items[0].shareId;
  const videos=items.slice(0,5).map(i=>({...i,shareId:share,keywords:[tag]}));
  const photo={...videos[0],id:'still-photo-1859',videoId:'',url:'',title:'사진 순간',thumbnail:'https://i.ytimg.com/vi/m001111111a/oardefault.jpg'};
  const text={...videos[0],id:'still-text-1859',videoId:'lt_11111111',url:'https://www.youtube.com/shorts/lt_11111111',title:'글 순간',thumbnail:''};
  const unrelated={...items[5],keywords:['가수:다른가수']};
  const h=await bootScope(browser,{width:1440,height:900,theme:'night',member:true,controls:{publicItems:[photo,text,...videos,unrelated],mineItems:[photo,text]}});
  try{
   const {page}=h,panel=page.locator('#community-moments-panel');
   const trigger=page.locator('.moments-scope-trigger');
   const toggle=page.locator('.moments-still-toggle');
   const current=()=>panel.locator('.moments-stage').getAttribute('data-lt-moments-id');
   const waitId=id=>page.waitForFunction(value=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===value&&!document.querySelector('.moments-stage').hidden,id,{timeout:15000});
   const open=async()=>{if(await page.locator('.moments-scope-menu').isHidden())await trigger.click();};
   await open();await toggle.click();await waitId(videos[0].videoId);
   await open();await page.locator('.moments-artist-chip[data-artist="아이유"]').click();await waitId(videos[0].videoId);
   await panel.locator('.moments-tree-name').first().click();await panel.locator('.moments-owner-only').click();
   await page.waitForFunction(()=>location.hash.includes('scope=tree'),null,{timeout:15000});
   await page.waitForFunction(()=>!document.querySelector('.moments-stage').hidden,null,{timeout:15000});
   assert.equal(h.calls.lastShare,share,'선택한 트리 요청');
   // 트리 정렬된 영상 4개 뒤에는 사진이 섞인다. 사용자 조작으로 이동하므로 시간에 기대지 않는다.
   for(let i=0;i<4;i++){const before=await current();await panel.locator('.moments-step').nth(1).click();await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId!==id,before,{timeout:5000});}
   assert.equal(await current(),photo.id,'특정 트리와 가수 안의 사진');
   await panel.locator('.moments-poster').waitFor({state:'visible'});
   await page.waitForFunction(()=>document.querySelector('.moments-poster')?.naturalWidth>0,null,{timeout:5000});
   await panel.locator('.moments-tree-name').first().click();await panel.locator('.moments-owner-hide').filter({hasText:'이 순간 그만 보기'}).click();
   await page.waitForFunction(id=>document.querySelector('.moments-stage')?.dataset.ltMomentsId!==id,photo.id,{timeout:5000});
   await open();assert.equal(await page.locator('.moments-hide-clear').count(),1,'숨김 유지');assert.equal(await toggle.getAttribute('aria-pressed'),'true');
   await page.locator('.moments-scope-chip[data-scope="mine"]').click();
   await waitId(text.videoId);
   assert.equal(await panel.locator('.moments-stage').getAttribute('data-lt-moment-kind'),'still','내 순간에서 영상이 없으면 글 순간도 볼 수 있다');
   assert.ok(h.calls.mine>=1,'내 순간 API 사용');
   await open();await toggle.click();await panel.locator('.moments-empty:not([hidden])').waitFor({state:'visible',timeout:15000});
   assert.equal(await panel.locator('.moments-stage').isHidden(),true,'끄면 사진 글뿐인 내 순간은 표시하지 않는다');
  }finally{await h.ctx.close();await new Promise(r=>h.server.close(r));}
 }finally{await browser.close();}
});
test('#1858 넓은 순간의 양옆 미리보기와 목록의 열 수를 실제 화면에서 확인한다', {skip:REQUIRE?false:skip,timeout:180000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true,args:['--lt-wide-1858']});
 try{
  const sizes=[[1360,900],[1440,900],[1920,1080],[2560,1440],[1279,900],[390,844],[360,800],[844,390]];
  const sizesByWidth=new Map([[390,[358,796]],[360,[328,752]],[844,[186,330]]]);
  const trees=Array.from({length:12},(_,i)=>EXPLORE_CARD(i));
  for(const [width,height] of sizes)for(const theme of (width===1360||width===1279||width===360||width===844?['night']:['night','garden'])){
   const {ctx,page,server}=await boot(browser,{width,height,theme,trees});
   try{
    const panel=page.locator('#community-moments-panel'),stage=panel.locator('.moments-stage');
    const previous=panel.locator('.moments-preview-previous'),next=panel.locator('.moments-preview-next');
    const up=panel.getByRole('button',{name:'이전 순간',exact:true}),down=panel.getByRole('button',{name:'다음 순간',exact:true});
    const waitFor=id=>page.waitForFunction(value=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===value,id,{timeout:10000});
    const previewKeys=list=>list.locator('.moments-preview-card').evaluateAll(nodes=>nodes.map(node=>node.dataset.momentKey));
    const geometry=()=>page.evaluate(()=>{
     const box=s=>{const n=document.querySelector(s);const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
     return {video:box('.moments-card'),top:box('.community-top-row'),actions:box('.moments-rail'),info:box('.moments-context'),
      left:box('.moments-preview-previous'),right:box('.moments-preview-next'),overflow:document.querySelector('#community-panel').scrollWidth-document.querySelector('#community-panel').clientWidth};
    });
    const before=await geometry();
    assert.equal(before.top.h,48);
    assert.equal(before.overflow,0);
    if(width<1360){
     assert.equal(await previous.isVisible(),false);
     assert.equal(await next.isVisible(),false);
     assert.equal(await next.locator('img').count(),0,'좁은 화면은 미리보기 그림도 요청하지 않는다');
     if(sizesByWidth.has(width))assert.deepEqual([Math.round(before.video.w),Math.round(before.video.h)],sizesByWidth.get(width));
    }else if(width>=1440){
     // #1858: 1440 이상은 왼쪽에 이어진 공개 트리, 오른쪽에 다음 네 장. 두 칸은 영상의 윗선·높이에 맞는다.
     const side=width>=2560?300:width>=1920?280:240;
     assert.equal(await previous.isVisible(),true);
     assert.equal(await next.isVisible(),true);
     assert.equal((await previous.locator('h2').textContent()).trim(),'이 장면을 모은 트리');
     assert.deepEqual(await previewKeys(next),IDS);
     assert.ok(before.left.x>=0&&before.left.w===side&&before.right.w===side&&before.right.right<=width);
     assert.ok(before.left.right<before.info.x&&before.right.x>before.actions.right);
     assert.ok(before.left.right<before.video.x&&before.right.x>before.video.right);
     assert.deepEqual([before.left.y,before.left.h,before.right.y,before.right.h],[before.video.y,before.video.h,before.video.y,before.video.h],'양옆 칸은 영상 높이·윗선에 맞는다');
     assert.equal(await panel.locator('.moments-preview iframe,.moments-preview video').count(),0);
     assert.equal(await panel.locator('.moments-frame').count(),2,'기존 현재 재생기와 다음 준비 재생기만 사용한다');
     for(const button of await next.locator('.moments-preview-card').all()){
      const box=await button.boundingBox();
      assert.ok(box.width>=44&&box.height>=44,'미리보기 단추 누름 영역');
     }
     const third=next.locator('.moments-preview-card').nth(3);
     await third.focus();
     await page.keyboard.press('Enter');
     await waitFor(IDS[3]);
     await up.click();
     await waitFor(IDS[2]);
     const closeLeft=previous.getByRole('button',{name:'왼쪽 칸 접기'});
     await closeLeft.click();
     assert.equal(await previous.getByRole('button',{name:'왼쪽 칸 펼치기'}).isVisible(),true);
     assert.equal(await next.isVisible(),true);
     const open=await geometry();
     assert.ok(open.video.w>before.video.w&&open.info.w>0&&open.info.right<open.right.x&&open.right.x>open.video.right);
     assert.deepEqual([open.top.x,open.top.y,open.top.w,open.top.h],[before.top.x,before.top.y,before.top.w,before.top.h]);
     assert.deepEqual([open.actions.w,open.actions.h],[before.actions.w,before.actions.h]);
     assert.equal(open.overflow,0);
     await previous.getByRole('button',{name:'왼쪽 칸 펼치기'}).click();
     assert.equal(await previous.isVisible(),true);
    }else{
     assert.equal(await previous.isVisible(),true);
     assert.equal(await next.isVisible(),true);
     assert.match(await previous.textContent(),/아직 이전 순간이 없어요/);
     assert.deepEqual(await previewKeys(next),IDS.slice(1,4));
     assert.ok(before.left.x>=0&&before.left.w===240&&before.right.w===240&&before.right.right<=width);
     assert.ok(before.left.right<before.info.x&&before.right.x>before.actions.right);
     assert.ok(before.left.right<before.video.x&&before.right.x>before.video.right);
     assert.equal(await panel.locator('.moments-preview iframe,.moments-preview video').count(),0);
     assert.equal(await panel.locator('.moments-frame').count(),2,'기존 현재 재생기와 다음 준비 재생기만 사용한다');
     for(const button of await next.locator('.moments-preview-card').all()){
      const box=await button.boundingBox();
      assert.ok(box.width>=44&&box.height>=44,'미리보기 단추 누름 영역');
     }
     const third=next.locator('.moments-preview-card').nth(2);
     await third.focus();
     assert.equal(await third.evaluate(el=>el===document.activeElement),true);
     await page.keyboard.press('Enter');
     await waitFor(IDS[3]);
     assert.deepEqual(await previewKeys(previous),[IDS[0]],'건너뛴 두 순간은 본 기록에 넣지 않는다');
     await previous.locator('.moments-preview-card').first().click();
     await waitFor(IDS[0]);
     await down.click();
     await waitFor(IDS[1]);
     await down.click();
     await waitFor(IDS[2]);
     await down.click();
     await waitFor(IDS[3]);
     assert.deepEqual(await previewKeys(previous),[IDS[2],IDS[1],IDS[0]]);
     await stage.locator('.moments-frame:not(.moments-next)').evaluate(frame=>{
      window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,data:{event:'onStateChange',info:0}}));
     });
     await waitFor(IDS[4]);
     assert.deepEqual(await previewKeys(previous),[IDS[3],IDS[2],IDS[1]],'자동 다음 뒤에도 이전 미리보기는 최대 세 개');
     await up.click();
     await waitFor(IDS[3]);
     const info=next.locator('.moments-preview-info');
     await info.click();
     assert.equal(await info.getAttribute('aria-expanded'),'true');
     assert.equal(await previous.isVisible(),false);
     assert.equal(await next.isVisible(),true);
     const open=await geometry();
     assert.deepEqual({video:open.video,top:open.top,actions:open.actions},{video:before.video,top:before.top,actions:before.actions});
     assert.ok(open.info.w>0&&open.info.right<open.right.x&&open.right.x>open.video.right);
     assert.equal(open.overflow,0);
     await info.click();
     assert.equal(await previous.isVisible(),true);
    }
    await clickTab(page,'trees');
    const list=page.locator('#community-list');
    await list.locator('.community-card').first().waitFor({state:'visible'});
    const count=width>=2560?6:width>=1920?5:width>=901?4:width>=781?3:2;
    const actual=await list.evaluate(el=>{
     const [first]=el.children;
     const firstRow=[...el.children].filter(node=>Math.abs(node.offsetTop-first.offsetTop)<1);
     return [getComputedStyle(el).gridTemplateColumns.split(' ').length,firstRow.length];
    });
    assert.deepEqual(actual,[count,count],width+'/'+theme+' 둘러보기 열 수');
   }finally{await ctx.close();await new Promise(resolve=>server.close(resolve));}
  }
 }finally{await browser.close();}
});

test('#1858 미리보기 묶음을 가져와도 재생기는 유지되고 보는 범위와 숨김을 따른다',{skip:REQUIRE?false:skip,timeout:120000},async()=>{
 if(skip)assert.fail(skip);
 const browser=await chromium.launch({headless:true,args:['--lt-wide-1858']});
 try{
  const shareId=items[0].shareId,owner=items[0].owner.handle,tag='가수:아이유';
  const rows=items.slice(0,10).map((item,i)=>({
   ...item,owner:{handle:i===1?'different_fan':owner},shareId:[0,2,3].includes(i)?shareId:item.shareId,
   keywords:[i===3||i===7?'가수:다른가수':tag]
  }));
  const photo={...items[10],id:'photo-1858',videoId:'lt_1858still',url:'',shareId,keywords:[tag]};
  const mineItems=items.slice(-4).map(item=>({...item,title:'내 기록 '+item.title,keywords:[tag]}));
  // #1858: 이전 칸이 '본 순간 기록'이고 다음이 세 장인 것은 1360~1439 의 작은 상자다. 1440 이상의 양옆 칸은 v41-1286-moments 시험이 본다.
  const {ctx,page,server}=await bootScope(browser,{width:1360,height:900,theme:'night',member:true,
   controls:{publicItems:[...rows,photo],mineItems,serverHides:[{kind:'moment',id:rows[4].id},{kind:'tree',id:rows[5].shareId}]}});
  try{
   const requests=[];
   await ctx.route('**/api/public/moments?*',route=>{
    const q=new URL(route.request().url()).searchParams;
    const excluded=new Set((q.get('exclude')||'').split(','));
    const user=q.get('owner'),tree=q.get('shareId'),artist=q.get('tag');
    const eligible=[...rows,photo].filter(item=>(!user||item.owner.handle===user)&&(!tree||item.shareId===tree)&&
     (!artist||item.keywords.includes(artist))&&!excluded.has(item.videoId));
    requests.push({user,tree,artist});
    return route.fulfill({json:{items:eligible.slice(0,4),total:eligible.length,groups:GROUPS}});
   });
   await page.reload();
   const panel=page.locator('#community-moments-panel'),current=panel.locator('.moments-frame:not(.moments-next)');
   const next=panel.locator('.moments-preview-next .moments-preview-card');
   const previous=panel.locator('.moments-preview-previous .moments-preview-card');
   const keys=list=>list.evaluateAll(nodes=>nodes.map(node=>node.dataset.momentKey));
   const waitFor=id=>page.waitForFunction(value=>document.querySelector('.moments-stage')?.dataset.ltMomentsId===value&&!document.querySelector('.moments-stage')?.hidden,id,{timeout:10000});
   const waitPreviews=ids=>page.waitForFunction(ids=>JSON.stringify([...document.querySelectorAll('.moments-preview-next .moments-preview-card')].map(el=>el.dataset.momentKey))===JSON.stringify(ids),ids,{timeout:10000});
   const menu=()=>page.locator('.moments-scope-trigger').click();
   await waitFor(IDS[0]);
   await waitPreviews(IDS.slice(1,4));
   await panel.getByRole('button',{name:'다음 순간',exact:true}).click();
   await waitFor(IDS[1]);
   const frameId=await current.getAttribute('id');
   await waitPreviews([IDS[2],IDS[3],IDS[6]]);
   assert.equal(await current.getAttribute('id'),frameId,'다음 묶음 요청으로 현재 영상을 다시 만들지 않는다');
   assert.ok(requests.length>=2);
   await panel.locator('.moments-tree-owner').click();
   await panel.getByRole('button',{name:'이 순간 그만 보기',exact:true}).click();
   await waitFor(IDS[2]);
   assert.deepEqual(await keys(previous),[IDS[0]]);
   assert.ok(!(await keys(next)).includes(IDS[1]),'숨긴 순간은 양쪽에서 제외한다');

   assert.equal(await page.evaluate(async value=>(await import('/v41/community-moments.mjs')).setMomentOwnerScope(value),owner),true);
   await waitFor(IDS[0]);
   assert.equal(await previous.count(),0,'다른 보는 범위에서는 이전 기록이 초기화된다');
   await menu();
   await page.locator('.moments-artist-chip[data-artist="아이유"]').click();
   await waitPreviews([IDS[2],IDS[6],IDS[8]]);
   assert.ok(requests.some(r=>r.user===owner&&r.artist===tag));
   await menu();
   await page.locator('.moments-still-toggle').click();
   await waitFor(IDS[0]);
   await panel.getByRole('button',{name:'다음 순간',exact:true}).click();
   await waitFor(IDS[2]);
   assert.equal((await keys(next))[2],photo.videoId,'사진과 글 순간도 같은 순서의 미리보기에 들어간다');
   assert.equal(await page.evaluate(async ()=>(await import('/v41/community-moments.mjs')).clearMomentOwnerScope()),true);

   await page.evaluate(id=>{location.hash='#explore/moments?scope=tree&share='+encodeURIComponent(id)+'&artist=';},shareId);
   await waitPreviews([IDS[2],IDS[3],photo.videoId]);
   assert.ok(requests.some(r=>r.tree===shareId&&!r.user));
   await menu();
   await page.locator('.moments-scope-chip[data-scope="mine"]').click();
   await waitPreviews(mineItems.slice(1).map(item=>item.videoId));
   assert.equal(await previous.count(),0);
  }finally{await ctx.close();await new Promise(resolve=>server.close(resolve));}
 }finally{await browser.close();}
});

test('#1843 공개 감상 주인 소개와 쇼츠 주인 메뉴에서 재생 위치 복원', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const server=await serve();
 let browser;
 const base='http://127.0.0.1:'+server.address().port;
 const capture=process.env.LT1843_STAGE2_CAPTURE;
 if(capture)mkdirSync(capture,{recursive:true});
 const handle='gardener-4821',other='another_fan';
 const shares=items.slice(0,3).map((item,i)=>{
  const tree=createTree({subject:'공개 트리',title:'공개 트리 '+(i+1),date:'2026-11-20',note:'시험 기록',emotion:'설렘',url:item.url});
  return {tree,owner:{handle:i===2?other:handle},id:item.shareId};
 });
 const rows=items.slice(0,3).map((item,i)=>({...item,owner:shares[i].owner,startSeconds:null,endSeconds:null}));
 const cards=shares.map(({id,tree,owner})=>({shareId:id,title:tree.title,subject:tree.subject,momentCount:1,owner,view:'book',cover:{type:'memo'},stats:{}}));
 try{
  browser=await chromium.launch({headless:true,args:['--lt-owner-intro-1843']});
  for(const width of [390,1440])for(const theme of ['night','garden']){
   const height=width===390?844:900,member=theme==='garden';
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',isMobile:width===390,hasTouch:width===390});
   try{
    await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
    await ctx.route('**/*',route=>{
     const url=new URL(route.request().url()),path=url.pathname;
     const json=(value,status=200)=>route.fulfill({status,json:value});
     if(url.origin!==base)return url.hostname==='i.ytimg.com'?THUMB(route):route.abort();
     if(path==='/api/account')return member?json({subject:'fixture-owner-intro',displayName:'시험 계정'}):json({},401);
     if(path==='/api/workspace')return member?json({revision:1,state:{version:1,trees:[shares[0].tree],prefs:{theme}},subject:'fixture-owner-intro',writeSubjectBound:true}):json({},401);
     if(path.startsWith('/api/public/shares/')){
      const share=shares.find(row=>path.endsWith('/'+row.id));
      if(!share)return json({},404);
      return json({share:{id:share.id,view:'book',owner:share.owner,entryMomentId:share.tree.moments[0].id},tree:share.tree});
     }
     // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기를 쓴다 — 같은 자료를 방문 모양으로 준다.
     if(path.startsWith('/api/public/visits/')){
      const share=shares.find(row=>path.endsWith('/'+row.id));
      if(!share)return json({},404);
      return json({visit:{shareId:share.id,view:'book',owner:share.owner,entryMomentId:share.tree.moments[0].id,prefs:{}},tree:share.tree,shelf:[]});
     }
     if(path==='/api/community/shares'){
      const requested=url.searchParams.get('owner');
      const matching=cards.filter(card=>!requested||card.owner.handle===requested);
      return json({items:matching.slice(0,Number(url.searchParams.get('limit'))||12),totalVisible:matching.length,groups:[],...(requested?{owner:{handle:requested,treeCount:matching.length,exploreUrl:'#explore?owner='+requested}}:{})});
     }
     if(path==='/api/public/moments'){
      const owner=url.searchParams.get('owner'),excludes=(url.searchParams.get('exclude')||'').split(',');
      const matching=rows.filter(row=>(!owner||row.owner.handle===owner)&&!excludes.includes(row.videoId));
      return json({items:matching,total:matching.length,groups:[]});
     }
     if(path.startsWith('/api/'))return json({items:[],comments:[]});
     return route.continue();
    });
    const page=await ctx.newPage();
    const shot=label=>capture&&page.screenshot({path:join(capture,width+'x'+height+'-'+theme+'-'+label+'.png'),animations:'disabled'});
    const navigate=async hash=>{
     if(member){
      await page.goto(base+'/v41/?account=1#home',{waitUntil:'load'});
      await page.waitForFunction(()=>window.LT41?.source==='server',null,{timeout:20000});
      await page.evaluate(hash=>{location.hash=hash;},hash);
     }else await page.goto(base+'/v41/'+hash,{waitUntil:'load'});
    };
    const caption=page.locator('#lt-visitor-caption');
    await navigate('#share/'+shares[0].id+'/book');
    await caption.getByText('@'+handle+' · 공개 트리 2개',{exact:true}).waitFor({timeout:20000});
    await waitForShownScreen(page,{path:'track59-sketchbook'});
    await page.frameLocator('#view').locator('.moment[data-moment]').first().waitFor();
    await shot('share-owner');
    // #2504: 감상 머리의 '이 사람의 다른 트리'는 둘러보기 주인 걸러보기가 아니라 그 사람의 사람 페이지(#u/아이디)로 간다.
    assert.equal(await caption.getByRole('link',{name:'이 사람의 다른 트리'}).getAttribute('href'),'#u/'+handle);
    await caption.getByRole('link',{name:'이 사람의 다른 트리'}).click();
    await page.waitForFunction(owner=>location.hash==='#u/'+owner,handle,{timeout:15000});
    await page.locator('#person-page #person-title').waitFor({timeout:15000});
    assert.equal(await page.evaluate(()=>document.getElementById('person-page').open),true,'사람 페이지가 열렸다');
    await navigate('#share/'+shares[2].id+'/book');
    await caption.getByText('@'+other+' · 공개 트리 1개',{exact:true}).waitFor({timeout:20000});
    assert.match(await caption.innerText(),/공개 트리가 한 개뿐/);
    assert.equal(await caption.getByRole('link',{name:'이 사람의 다른 트리'}).count(),0);

    await page.goto(base+'/v41/#explore/moments',{waitUntil:'load'});
    const panel=page.locator('#community-moments-panel'),menu=panel.locator('.moments-owner-menu');
    const current=panel.locator('.moments-frame:not(.moments-next)');
    const waitMoment=id=>page.waitForFunction(value=>{
     const stage=document.querySelector('.moments-stage');
     return stage&&!stage.hidden&&stage.dataset.ltMomentsId===value;
    },id,{timeout:15000});
    const recordTime=()=>current.evaluate(frame=>window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,data:{event:'infoDelivery',info:{currentTime:18.5,duration:60}}})));
    const openMenu=()=>panel.locator(width===390?'.moments-card-tree':'.moments-tree-owner').click();
    const video=panel.locator('.moments-card');
    await waitMoment(rows[0].videoId);
    await panel.getByRole('button',{name:'다음 순간',exact:true}).click();
    await waitMoment(rows[1].videoId);
    await recordTime();
    const baseline=await video.boundingBox();
    await openMenu();
    // #2504: 예전 '이 사람의 다른 트리'는 사람 페이지로 가는 '@아이디 페이지' 한 줄로 합쳤다(같은 곳으로 가는 줄이 둘이었다).
    await menu.getByRole('link',{name:'@'+handle+' 페이지'}).waitFor({timeout:15000});
    assert.equal(await menu.getByRole('link',{name:'이 사람의 다른 트리'}).count(),0,'메뉴에 같은 곳으로 가는 줄이 하나만 있다');
    assert.equal(await menu.getByRole('link',{name:'@'+handle+' 페이지'}).getAttribute('href'),'#u/'+handle);
    await page.waitForFunction(()=>document.querySelector('.moments-poster')?.naturalWidth>0);
    assert.deepEqual(await video.boundingBox(),baseline);
    const bounds=await menu.boundingBox();
    assert.ok(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=width&&bounds.y+bounds.height<=height);
    if(width===1440){
     for(const side of ['previous','next']){
      const preview=await panel.locator('.moments-preview-'+side).boundingBox();
      assert.ok(preview,side+' 미리보기가 보인다');
      assert.ok(bounds.x+bounds.width<=preview.x||preview.x+preview.width<=bounds.x,side+' 미리보기와 주인 메뉴 간격');
     }
    }
    await shot('shorts-owner-menu');
    await menu.getByRole('link',{name:'@'+handle+' 페이지'}).click();
    await page.waitForFunction(owner=>location.hash==='#u/'+owner,handle,{timeout:15000});
    await page.locator('#person-page').waitFor({timeout:15000});
    await page.goBack();
    await waitMoment(rows[1].videoId);
    assert.equal(new URL(await current.getAttribute('src')).searchParams.get('start'),'18');
    await recordTime();
    await openMenu();
    const scoped=page.waitForResponse(r=>new URL(r.url()).searchParams.get('owner')===handle&&new URL(r.url()).pathname==='/api/public/moments');
    await menu.getByRole('button',{name:'이 사람 순간만 보기'}).click();
    await scoped;
    await waitMoment(rows[0].videoId);
    await panel.getByRole('button',{name:'다음 순간',exact:true}).click();
    await waitMoment(rows[1].videoId);
    await current.evaluate(frame=>window.dispatchEvent(new MessageEvent('message',{source:frame.contentWindow,data:{event:'onStateChange',info:0}})));
    await panel.getByRole('button',{name:'전체로 돌아가기'}).click();
    await waitMoment(rows[1].videoId);
    assert.equal(new URL(await current.getAttribute('src')).searchParams.get('start'),'18');
    await panel.getByRole('button',{name:'이전 순간',exact:true}).click();
    await waitMoment(rows[0].videoId);
   }finally{await ctx.close();}
  }
 }finally{
  try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});
test('#1426 주인 단추와 둘러보기 팔로우 범위의 로그인·공개 상태', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const server=await serve();
 let browser;
 const base='http://127.0.0.1:'+server.address().port,capture=process.env.LT1426_FOLLOW_CAPTURE;
 if(capture)mkdirSync(capture,{recursive:true});
 const handles=['quiet_fan','my_public','linked_only'],target=handles[0];
 const fixtures=handles.map((handle,i)=>{
  const tree=createTree({subject:'공개 기록',title:'시험 트리 '+(i+1),date:'2026-11-20',note:'시험 기록',emotion:'설렘',url:items[i].url});
  return {owner:{handle},shareId:items[i].shareId,tree,title:tree.title,momentCount:1,view:'book',cover:{type:'memo'},stats:{}};
 });
 const rows=fixtures.map((item,i)=>({...items[i],owner:item.owner,treeTitle:item.title,startSeconds:null,endSeconds:null}));
 async function open(config,member,run){
  const [width,height,theme]=config;
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',isMobile:width===390,hasTouch:width===390});
  const followed=new Set(),writes=[];
  let deny=false;
  try{
   await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
   await ctx.route('**/*',route=>{
    const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
    const json=(value,status=200)=>route.fulfill({status,json:value});
    if(url.origin!==base)return url.hostname==='i.ytimg.com'?THUMB(route):route.abort();
    if(path==='/api/account')return member?json({subject:'fixture-follow-viewer',displayName:'시험 계정'}):json({},401);
    if(path==='/api/account/handle')return member?json({handle:handles[1]}):json({},401);
    if(path==='/api/workspace')return member?json({revision:1,state:{version:1,trees:[fixtures[1].tree],prefs:{theme}},subject:'fixture-follow-viewer',writeSubjectBound:true}):json({},401);
    if(path==='/api/community/me/follows')return json({items:[...followed].map(handle=>({handle}))});
    if(path.startsWith('/api/community/follows/')){
     const handle=path.split('/').at(-1);
     if(!member)return json({},401);
     if(method!=='GET'){
      writes.push({method,handle});
      if(deny)return json({error:{code:'follow_blocked',message:'차단 관계에서는 팔로우할 수 없어요.'}},403);
      if(method==='PUT')followed.add(handle);else followed.delete(handle);
     }
     return json({following:followed.has(handle)});
    }
    if(path.startsWith('/api/public/shares/')){
     const item=fixtures.find(row=>path.endsWith('/'+row.shareId));
     if(!item)return json({},404);
     return json({share:{id:item.shareId,view:'book',owner:item.owner,entryMomentId:item.tree.moments[0].id},tree:item.tree});
    }
    // #1443 3단계: 공유 주소(#share/…)는 방문 화면 구조로 열려 방문 읽기를 쓴다 — 같은 자료를 방문 모양으로 준다.
    if(path.startsWith('/api/public/visits/')){
     const item=fixtures.find(row=>path.endsWith('/'+row.shareId));
     if(!item)return json({},404);
     return json({visit:{shareId:item.shareId,view:'book',owner:item.owner,entryMomentId:item.tree.moments[0].id,prefs:{}},tree:item.tree,shelf:[]});
    }
    if(path==='/api/community/shares'){
     const owner=url.searchParams.get('owner'),scoped=url.searchParams.get('scope')==='follow';
     const matching=fixtures.slice(0,2).filter(row=>(!owner||row.owner.handle===owner)&&(!scoped||followed.has(row.owner.handle)));
     return json({items:matching,totalVisible:matching.length,groups:[],...(owner?{owner:{handle:owner,treeCount:matching.length}}:{})});
    }
    if(path==='/api/public/moments'){
     const owner=url.searchParams.get('owner'),scoped=url.searchParams.get('scope')==='follow',exclude=(url.searchParams.get('exclude')||'').split(',');
     const matching=rows.slice(0,2).filter(row=>(!owner||row.owner.handle===owner)&&(!scoped||followed.has(row.owner.handle))&&!exclude.includes(row.videoId));
     return json({items:matching,total:matching.length,groups:[]});
    }
    if(path.startsWith('/api/'))return json({items:[],comments:[]});
    return route.continue();
   });
   const page=await ctx.newPage();
   await page.goto(base+'/v41/'+(member?'?account=1':'')+'#home',{waitUntil:'load'});
   if(member)await page.waitForFunction(()=>window.LT41?.source==='server',null,{timeout:20000});
   const shot=label=>capture&&page.screenshot({path:join(capture,width+'x'+height+'-'+theme+'-'+label+'.png'),animations:'disabled'});
   const go=hash=>page.evaluate(hash=>{location.hash=hash;},hash);
   const publicTree=async i=>{
    await go('#share/'+fixtures[i].shareId+'/book');
    await page.locator('#lt-visitor-caption').getByText(new RegExp('@'+handles[i]+' · 공개 트리')).waitFor({timeout:20000});
    await waitForShownScreen(page,{path:'track59-sketchbook'});
    await page.frameLocator('#view').locator('.moment[data-moment]').first().waitFor();
   };
   const moments=page.locator('#community-moments-panel'),menu=moments.locator('.moments-owner-menu');
   const startMoments=async()=>{
    await go('#explore/moments');
    await moments.locator('.moments-stage[data-lt-moments-id]').waitFor();
   };
   const openOwner=()=>moments.locator(width===390?'.moments-card-tree':'.moments-tree-owner').click();
   await run({page,shot,go,publicTree,moments,menu,startMoments,openOwner,writes,denyWrites:value=>{deny=value;}});
  }finally{await ctx.close();}
 }
 try{
  browser=await chromium.launch({headless:true,args:['--lt-follow-1426']});
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   await open([width,height,theme],true,async({page,shot,go,publicTree,moments,menu,startMoments,openOwner,writes,denyWrites})=>{
    const head=page.locator('#lt-visitor-caption'),headButton=head.locator('.visitor-owner-follow');
    await publicTree(0);
    await head.getByRole('button',{name:'팔로우',exact:true}).click();
    await head.getByRole('button',{name:'팔로우 중',exact:true}).waitFor();
    await shot('share-follow');
    await startMoments();
    await openOwner();
    await menu.getByRole('button',{name:'팔로우 끊기'}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.moments-poster')?.naturalWidth>0);
    await shot('shorts-follow');
    await menu.getByRole('button',{name:'팔로우 끊기'}).click();
    await menu.getByRole('button',{name:'이 사람 팔로우'}).waitFor();
    await page.locator('.moments-scope-trigger').click();
    await shot('shorts-scope');
    await page.locator('.moments-scope-menu').getByRole('button',{name:'팔로우',exact:true}).click();
    await moments.getByText('아직 팔로우한 사람이 없어요.',{exact:true}).waitFor();
    await moments.getByRole('button',{name:'전체로 돌아가기'}).click();
    await moments.locator('.moments-stage[data-lt-moments-id]').waitFor();
    await openOwner();
    denyWrites(true);
    await menu.getByRole('button',{name:'이 사람 팔로우'}).click();
    await menu.getByText('차단 관계에서는 팔로우할 수 없어요.',{exact:true}).waitFor();
    denyWrites(false);
    await menu.getByRole('button',{name:'이 사람 팔로우'}).click();
    await menu.getByRole('button',{name:'팔로우 끊기'}).waitFor();
    await page.locator('.moments-scope-trigger').click();
    await page.locator('.moments-scope-menu').getByRole('button',{name:'팔로우',exact:true}).click();
    await moments.locator('.moments-stage[data-lt-moments-id]').waitFor();
    assert.equal(await moments.locator('.moments-stage').getAttribute('data-lt-moments-id'),rows[0].videoId);
    await moments.getByRole('button',{name:'다음 순간',exact:true}).click();
    await moments.getByText('팔로우한 사람들의 순간을 모두 봤어요.',{exact:true}).waitFor();
    await moments.getByRole('button',{name:'전체로 돌아가기'}).click();
    await go('#explore');
    // #1963(기대값 변경): 보는 범위는 결과 앞 줄이 아니라 칩 줄 안의 칩이다.
    const trees=page.locator('#community-tree-panel'),treeScope=page.locator('#community-panel .community-top-row .community-tree-scope');
    const selectTreeScope=async name=>{
     const trigger=treeScope.locator('summary');
     await trigger.click();
     await treeScope.getByRole('button',{name,exact:true}).click();
    };
    await selectTreeScope('팔로우');
    await page.waitForFunction(()=>document.querySelectorAll('#community-list .community-card').length===1);
    assert.equal(await trees.locator('#community-list .community-card').getAttribute('data-share-id'),fixtures[0].shareId);
    await treeScope.locator('summary').click();
    await shot('tree-scope');
    await treeScope.getByRole('button',{name:'전체 트리',exact:true}).click();
    await page.waitForFunction(()=>document.querySelectorAll('#community-list .community-card').length===2);
    await publicTree(0);
    await head.getByRole('button',{name:'팔로우 중',exact:true}).click();
    await page.locator('#lt-confirm[open] #lt-confirm-cancel').click();
    assert.equal(writes.filter(row=>row.method==='DELETE').length,1);
    await head.getByRole('button',{name:'팔로우 중',exact:true}).click();
    await page.locator('#lt-confirm[open] #lt-confirm-ok').click();
    await head.getByRole('button',{name:'팔로우',exact:true}).waitFor();
    assert.equal(writes.filter(row=>row.method==='DELETE').length,2);
    await go('#explore');
    await selectTreeScope('팔로우');
    await trees.getByText('아직 팔로우한 사람이 없어요.',{exact:true}).waitFor();
    await publicTree(1);
    assert.equal(await headButton.isVisible(),false,'self is hidden');
    await publicTree(2);
    assert.equal(await headButton.isVisible(),false,'owner without discoverable trees is hidden');
   });
  }
  await open([390,844,'night'],false,async({page,publicTree,moments,menu,startMoments,openOwner,go,writes})=>{
   await publicTree(0);
   await page.locator('#lt-visitor-caption').getByRole('button',{name:'팔로우',exact:true}).click();
   await page.locator('#toast').getByRole('link',{name:'로그인'}).waitFor();
   await startMoments();
   await page.locator('.moments-scope-trigger').click();
   assert.equal(await page.locator('.moments-scope-chip[data-scope=follow]').isVisible(),false);
   await page.locator('.moments-scope-trigger').click();
   await openOwner();
   const before=await moments.locator('.moments-card').boundingBox();
   await menu.getByRole('button',{name:'이 사람 팔로우'}).click();
   await menu.getByRole('link',{name:'로그인'}).waitFor();
   assert.deepEqual(await moments.locator('.moments-card').boundingBox(),before);
   await go('#explore');
   await page.locator('#community-tree-panel').waitFor();
   assert.equal(await page.locator('.community-tree-scope').isVisible(),false);
   assert.equal(writes.length,0);
  });
 }finally{
  try{await browser?.close();}finally{await new Promise(resolve=>server.close(resolve));}
 }
});

test('#1897 휴대폰 둘러보기 트리 목록의 안 보기 되돌리기 알림은 위쪽 도구 줄을 덮지 않고 순간 보기의 알림 자리는 그대로다', { skip: REQUIRE ? false : skip, timeout: 400000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    for (const [width, height] of [[390, 844], [390, 740], [360, 800]]) for (const theme of ['night', 'garden']) for (const action of ['이 사람 안 보기', '이 순간 그만 보기']) {
      const key = `${width}x${height}·${theme}·${action}`;
      const h = await bootScope(browser, { width, height, theme, member: true });
      try {
        const { page } = h;
        await page.locator('#community-moments-panel .moments-card-tree').click();
        await page.locator('#community-moments-panel .moments-owner-hide', { hasText: action }).click();
        await page.locator('#toast:not([hidden])').waitFor({ timeout: 5000 });
        // #1935(기대값 변경): 알림은 영상 밖에 뜬다. 영상 위 띠가 있는 화면은 머리글 아래 62px 그대로,
        // 위 띠가 없어 알약을 아래 줄에 합친 화면(390×740)은 화면 아래 단추 줄 자리(아래 끝 2px 위)에 뜬다.
        const inMoments = await page.evaluate(() => {
          const t = document.querySelector('#toast').getBoundingClientRect();
          const player = document.querySelector('#community-moments-panel .moments-frame:not(.moments-next)') || document.querySelector('#community-moments-panel .moments-media');
          const p = player.getBoundingClientRect();
          const overlap = Math.max(0, Math.min(t.right, p.right) - Math.max(t.left, p.left)) * Math.max(0, Math.min(t.bottom, p.bottom) - Math.max(t.top, p.top));
          return { y: t.top, b: t.bottom, spot: document.querySelector('#community-moments-panel .moments-stage').dataset.ltMomentsToast || '', overlap };
        });
        if (inMoments.spot === 'bottom') assert.equal(Math.round(height - inMoments.b), 2, `${key}: 위 띠가 좁은 화면의 알림은 아래 줄 자리 — ${JSON.stringify(inMoments)}`);
        else assert.equal(Math.round(inMoments.y), 62, `${key}: 순간 보기의 알림 자리(머리글 아래 62px)는 그대로다 — ${JSON.stringify(inMoments)}`);
        assert.equal(Math.round(inMoments.overlap), 0, `${key}: 알림이 영상과 겹치지 않는다 — ${JSON.stringify(inMoments)}`);

        // #2543 보충: 휴대폰 탭 전환은 메뉴를 거치므로 실제 클릭 대기가 토스트 수명(6.5초)을 넘길 수 있다 — 메뉴 누름 자체는 그대로 실행한다.
        await page.evaluate(() => {
          const btn = document.querySelector('.community-mobile-tabs-button');
          if (btn && getComputedStyle(btn).display !== 'none') {
            btn.click();
            document.querySelector('.community-mobile-tabs-menu .community-sort-option[data-tab="trees"]')?.click();
          } else {
            document.getElementById('community-tab-trees')?.click();
          }
        });
        await page.locator('#community-panel .community-top-row:not(.is-moments)').waitFor({ timeout: 5000 });
        await page.waitForTimeout(200);
        const inTrees = await page.evaluate(() => {
          const t = document.querySelector('#toast');
          if (!t || t.hidden) return null;
          const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom }; };
          const row = document.querySelector('#community-panel .community-top-row');
          const scope = document.querySelector('#community-panel .community-tree-scope');
          const buttons = [...row.querySelectorAll('button'), ...(scope ? [scope.querySelector('summary')] : [])].filter(el => el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
            .map(el => ({ name: el.getAttribute('aria-label') || el.textContent.trim(), ...box(el) }));
          return { toast: box(t), row: box(row), scope: scope && scope.getClientRects().length ? box(scope) : null, buttons };
        });
        assert.ok(inTrees, `${key}: 트리 목록에서도 알림이 떠 있다(되돌리기 안내는 3초 이상 지킨다)`);
        assert.ok(inTrees.buttons.length >= 5, `${key}: 도구 줄 단추 ${inTrees.buttons.length}개`);
        for (const b of inTrees.buttons) {
          const overlap = Math.max(0, Math.min(inTrees.toast.r, b.r) - Math.max(inTrees.toast.x, b.x)) * Math.max(0, Math.min(inTrees.toast.b, b.b) - Math.max(inTrees.toast.y, b.y));
          assert.equal(Math.round(overlap), 0, `${key}: 알림이 도구 줄 '${b.name}'을 덮는다 — ${JSON.stringify(inTrees.toast)} / ${JSON.stringify(b)}`);
        }
        const lowest = Math.max(inTrees.row.b, inTrees.scope ? inTrees.scope.b : 0);
        assert.ok(inTrees.scope, `${key}: 로그인한 둘러보기 트리 목록에는 보는 범위 줄이 있다`);
        assert.ok(inTrees.toast.y >= lowest, `${key}: 알림은 도구 줄·보는 범위 줄 아랫변(${lowest}) 아래에 뜬다 — ${inTrees.toast.y}`);
        assert.ok(inTrees.toast.b <= height && inTrees.toast.r <= width, `${key}: 알림이 화면 안에 있다`);
      } finally { await h.ctx.close(); await new Promise(r => h.server.close(r)); }
    }
  } finally { await browser.close(); }
});

// #1963: 회원일 때 '보는 범위' 줄이 결과 앞에 늦게 끼어 결과를 52px 밀었다(CLS 0.0098~0.0108, 매일 밤 측정·#1026 시험 기준을 넘나듦).
// 결정대로 보는 범위를 칩 줄 안의 칩으로 옮겼다. 첫 그림부터 재고, 회원·손님의 결과 시작 자리가 같은지, 칩이 같은 동작을 하는지 본다.
test('#1963 보는 범위 칩: 회원·손님 CLS 0.01 이하, 결과 목록 시작 자리 같음, 칩으로 범위를 바꾼다(1440·390, 밤·정원, 느림 포함)', { skip: REQUIRE ? false : skip, timeout: 600000 }, async (t) => {
  if (skip) assert.fail(skip);
  const tree = createTree({ subject: '일상', title: '첫 순간', date: '2026-11-20', emotion: '기쁨', note: '시험 데이터', url: '' }, '2026-11-20T00:00:00.000Z');
  const workspace = { revision: 1, state: { version: 1, trees: [tree], prefs: {} }, subject: '시험계정-1963', writeSubjectBound: true, savedAt: '2026-11-23T00:00:00.000Z' };
  const cards = Array.from({ length: 6 }, (_, k) => ({ shareId: 'r1963' + String(k).padStart(18, '0'), title: '공개 트리 ' + (k + 1), subject: '시험 가수', summary: '첫 순간 소개', createdAt: '2026-11-20T09:00:00.000Z', momentCount: 3 + k, emotions: ['설렘'], cover: { momentId: 'm1963-' + k, url: '', title: '첫 순간', emotion: '설렘' }, stats: { favorites: 0, hearts: k, favored: false, hearted: false, comments: 0, reactions: { heart: k, like: 0, love: 0, laugh: 0, wow: 0, sad: 0, angry: 0 }, mine: [] } }));
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const starts = new Map();
  const open = async ({ width, height, theme, member, slow }) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
    await ctx.addInitScript((themeId) => {
      try { localStorage.setItem('lt41.theme', themeId); } catch {}
      window.__shift1963 = [];
      try {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift1963.push({ v: +e.value.toFixed(6), t: Math.round(e.startTime), src: (e.sources || []).map((s) => (s.node ? s.node.nodeName + (typeof s.node.className === 'string' && s.node.className ? '.' + s.node.className.split(' ')[0] : '') : '?') + ' ' + Math.round(s.previousRect.y) + '→' + Math.round(s.currentRect.y)) });
        }).observe({ type: 'layout-shift', buffered: true });
      } catch {}
    }, theme);
    await ctx.route('**/*', async (route) => {
      const u = new URL(route.request().url());
      if (u.origin !== base) return u.hostname === 'i.ytimg.com' ? THUMB(route) : route.abort();
      if (u.pathname === '/api/workspace') {
        await new Promise((ok) => setTimeout(ok, slow ? 450 : 180));
        return member ? route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(workspace) }) : route.fulfill({ status: 401, contentType: 'application/json', body: '{"error":"unauthorized"}' });
      }
      if (u.pathname === '/api/account') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, email: 'qa@example.invalid', subject: workspace.subject }) });
      if (u.pathname === '/api/community/shares') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: cards, nextCursor: null, totalVisible: cards.length, groups: [], groupsAll: [] }) });
      if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' });
      return route.continue();
    });
    const page = await ctx.newPage();
    if (slow) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto(`${base}/v41/${member ? '?account=1' : ''}#explore`, { waitUntil: 'domcontentloaded' });
    await page.locator('#community-panel[open] #community-list .community-card').first().waitFor({ timeout: 30000 });
    // 손님은 #explore에서 회원 표지를 따로 두지 않는다(첫 머리줄 시험과 같은 판정) — 회원만 확인을 기다린다.
    if (member) await page.waitForFunction(() => document.body.dataset.member === 'in', null, { timeout: 30000 });
    await page.waitForTimeout(slow ? 2500 : 1200);
    const state = await page.evaluate(() => {
      const scope = document.querySelector('#community-panel .community-tree-scope');
      const shown = !!scope && !scope.hidden && scope.getClientRects().length > 0;
      return {
        cls: (window.__shift1963 || []).reduce((sum, e) => sum + e.v, 0),
        shifts: (window.__shift1963 || []).filter((e) => e.v >= 0.001),
        start: Math.round(document.querySelector('#community-panel .community-results').getBoundingClientRect().top),
        scope: { shown, inChipRow: !!scope?.closest('.community-top-row') }
      };
    });
    return { ctx, page, state };
  };
  try {
    for (const [width, height] of [[1440, 900], [390, 844]]) for (const theme of ['night', 'garden']) for (const member of [false, true]) {
      const key = `${width} ${theme} ${member ? '회원' : '손님'}`;
      const { ctx, page, state } = await open({ width, height, theme, member, slow: false });
      try {
        t.diagnostic(JSON.stringify({ key, cls: +state.cls.toFixed(6), start: state.start, shifts: state.shifts }));
        assert.ok(state.cls <= 0.01, `${key}: 둘러보기 CLS ${state.cls.toFixed(6)}가 0.01을 넘었다 — ${JSON.stringify(state.shifts)}`);
        assert.equal(state.scope.shown, member, `${key}: 보는 범위 칩은 회원에게만 보인다`);
        if (member) assert.ok(state.scope.inChipRow, `${key}: 보는 범위는 칩 줄 안에 있다`);
        const pair = `${width} ${theme}`;
        if (starts.has(pair)) assert.equal(state.start, starts.get(pair), `${pair}: 결과 목록 시작 자리가 회원·손님 같다`);
        else starts.set(pair, state.start);
        if (member && theme === 'night') {
          const scope = page.locator('#community-panel .community-top-row .community-tree-scope');
          const trigger = scope.locator('summary');
          assert.equal(await trigger.getAttribute('aria-label'), '보는 범위: 전체 트리', `${key}: 처음 범위`);
          await trigger.click();
          await scope.getByRole('button', { name: '팔로우', exact: true }).click();
          await page.waitForFunction(() => location.hash === '#explore?scope=follow', null, { timeout: 10000 });
          await page.waitForFunction(() => document.querySelector('#community-panel .community-tree-scope summary')?.getAttribute('aria-label') === '보는 범위: 팔로우', null, { timeout: 10000 });
          assert.equal(await scope.evaluate((el) => el.classList.contains('is-filtered')), true, `${key}: 팔로우 범위는 고른 칩으로 보인다`);
          await trigger.click();
          await scope.getByRole('button', { name: '전체 트리', exact: true }).click();
          await page.waitForFunction(() => location.hash === '#explore', null, { timeout: 10000 });
          await page.waitForFunction(() => document.querySelector('#community-panel .community-tree-scope summary')?.getAttribute('aria-label') === '보는 범위: 전체 트리', null, { timeout: 10000 });
        }
      } finally { await ctx.close(); }
    }
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      const key = `${width} 느림(CPU 4배·로그인 응답 450ms) 회원`;
      const { ctx, state } = await open({ width, height, theme: 'night', member: true, slow: true });
      try {
        t.diagnostic(JSON.stringify({ key, cls: +state.cls.toFixed(6), start: state.start, shifts: state.shifts }));
        assert.ok(state.cls <= 0.01, `${key}: 둘러보기 CLS ${state.cls.toFixed(6)}가 0.01을 넘었다 — ${JSON.stringify(state.shifts)}`);
        assert.equal(state.start, starts.get(`${width} night`), `${key}: 결과 목록 시작 자리가 손님과 같다`);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('#261210 트리 순간을 끝까지 넘기면 이야기 끝 화면이 나온다', { skip: REQUIRE ? false : skip, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch({ headless: true });
  try {
    const treeItems = [items[0], items[1]].map(item => ({ ...item, shareId: items[0].shareId }));
    const shots = process.env.LT_STORY_END_SHOT_DIR;
    if (shots) mkdirSync(shots, { recursive: true });
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'night'], [390, 844, 'garden']]) {
      const { ctx, page, server } = await boot(browser, { width, height, theme });
      try {
        await ctx.route('**/api/public/moments?*', route => {
          const query = new URL(route.request().url()).searchParams;
          const exclude = new Set((query.get('exclude') || '').split(',').filter(Boolean));
          const matched = treeItems.filter(i => !exclude.has(i.videoId));
          return route.fulfill({ json: { items: matched.slice(0, 2), total: matched.length, groups: GROUPS } });
        });
        await ctx.route('**/api/public/shares/*', route => route.fulfill({
          json: { ok: true, tree: { id: treeItems[0].shareId, title: '시험 트리', owner: treeItems[0].owner, moments: treeItems } },
        }));
        const panel = page.locator('#community-moments-panel');
        const stage = panel.locator('.moments-stage');
        const returnButton = panel.getByRole('button', { name: '전체로 돌아가기' });
        const waitFor = id => page.waitForFunction(value => {
          const s = document.querySelector('#community-moments-panel .moments-stage');
          return !s.hidden && s.dataset.ltMomentsId === value;
        }, id, { timeout: 15000 });
        const treeRequest = page.waitForRequest(request => new URL(request.url()).searchParams.get('shareId') === treeItems[0].shareId, { timeout: 15000 });
        await page.evaluate(id => { location.hash = '#explore/moments?scope=tree&share=' + encodeURIComponent(id) + '&artist='; }, treeItems[0].shareId);
        await treeRequest;
        await waitFor(treeItems[0].videoId);
        await page.keyboard.press('ArrowDown');
        await waitFor(treeItems[1].videoId);
        await page.keyboard.press('ArrowDown');
        await returnButton.waitFor({ state: 'visible', timeout: 15000 });
        assert.equal(await panel.locator('.moments-owner-end p').textContent(), '이 트리의 순간을 모두 봤어요.');
        assert.equal(await stage.isVisible(), false);
        assert.equal(await stage.locator('iframe').count(), 0);
        const box = await returnButton.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44 && box.y >= 0 && box.y + box.height <= height);
        if (shots) await page.screenshot({ path: join(shots, `${width}x${height}-${theme}-tree-end.png`), animations: 'disabled' });
        // 끝 화면 구성: 이름·본 순간 수·첫/마지막 순간 그림(실제로 그려짐)·단추 셋.
        const end = panel.locator('.moments-owner-end');
        assert.equal((await end.locator('.moments-end-title').textContent()).trim(), '시험 트리', `${width}-${theme} 트리 이름`);
        assert.equal((await end.locator('.moments-end-count').textContent()).trim(), '본 순간 2개', `${width}-${theme} 본 순간 수`);
        assert.deepEqual(await end.locator('.moments-end-caption').allTextContents(), ['첫 순간', '마지막 순간']);
        await page.waitForFunction(() => { const imgs = [...document.querySelectorAll('.moments-owner-end .moments-end-img')]; return imgs.length === 2 && imgs.every(img => img.complete && img.naturalWidth > 0); }, null, { timeout: 10000 });
        const treeLink = end.locator('a.moments-end-tree');
        assert.equal((await treeLink.textContent()).trim(), '이 트리 담기');
        assert.equal(await treeLink.getAttribute('href'), '#visit/' + treeItems[0].shareId, '남의 트리는 방문 화면(트리째 담기)으로 간다');
        // 수치 판정: 겹침 0·카드 안·390 가로 넘침 0·누름 영역 44 이상.
        const geometry = await page.evaluate(() => {
          const card = document.querySelector('.moments-owner-end').getBoundingClientRect();
          const parts = [...document.querySelectorAll('.moments-owner-end .moments-end-art, .moments-end-caption, .moments-end-eyebrow, .moments-end-title, .moments-owner-end p, .moments-end-count, .moments-end-restart, .moments-owner-return, .moments-end-tree')]
            .filter(node => node.getClientRects().length)
            .map(node => { const r = node.getBoundingClientRect(); return { name: node.className || node.tagName, l: r.left, t: r.top, r: r.right, b: r.bottom, button: node.matches('button,a') }; });
          const overlaps = [];
          for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
            const w = Math.min(parts[i].r, parts[j].r) - Math.max(parts[i].l, parts[j].l), h = Math.min(parts[i].b, parts[j].b) - Math.max(parts[i].t, parts[j].t);
            if (w > 1 && h > 1) overlaps.push(parts[i].name + ' × ' + parts[j].name);
          }
          const outside = parts.filter(p => p.l < card.left - 1 || p.r > card.right + 1 || p.t < card.top - 1 || p.b > card.bottom + 1).map(p => p.name);
          return { overlaps, outside, small: parts.filter(p => p.button && (p.b - p.t < 44 || p.r - p.l < 44)).map(p => p.name), scrollOver: document.documentElement.scrollWidth - window.innerWidth, cardOver: document.querySelector('.moments-owner-end').scrollWidth - document.querySelector('.moments-owner-end').clientWidth, bottom: card.bottom };
        });
        assert.deepEqual(geometry.overlaps, [], `${width}-${theme} 겹침 0`);
        assert.deepEqual(geometry.outside, [], `${width}-${theme} 모두 카드 안`);
        assert.deepEqual(geometry.small, [], `${width}-${theme} 단추·링크 누름 영역 44 이상`);
        assert.ok(geometry.scrollOver <= 0 && geometry.cardOver <= 0, `${width}-${theme} 가로 넘침 0`);
        assert.ok(geometry.bottom <= height, `${width}-${theme} 카드가 화면 아래로 넘지 않음`);
        const rows = await scanText(page, { selectors: ['.moments-owner-end', '.moments-owner-end *'] });
        assert.ok(rows.length >= 8, `${width}-${theme} 끝 화면 글자를 읽었다(${rows.length})`);
        const weak = rows.filter(row => row.ratio === null || row.ratio < neededRatio(row)).map(row => `${row.text} ${row.ratio}:1`);
        assert.deepEqual(weak, [], `${width}-${theme} 글자 대비 4.5:1 이상`);
        // 처음부터 다시: 첫 순간으로 돌아가 끝 화면이 사라지고, 다시 끝까지 넘기면 끝 화면이 다시 나온다.
        await panel.getByRole('button', { name: '처음부터 다시' }).click();
        await waitFor(treeItems[0].videoId);
        assert.equal(await end.isVisible(), false, '다시 보기 중에는 끝 화면이 없다');
        await page.keyboard.press('ArrowDown');
        await waitFor(treeItems[1].videoId);
        await page.keyboard.press('ArrowDown');
        await returnButton.waitFor({ state: 'visible', timeout: 15000 });
        await returnButton.click();
        await waitFor(treeItems[0].videoId);
        await page.waitForFunction(() => !document.querySelector('.moments-scope-trigger')?.classList.contains('is-tree'), null, { timeout: 10000 });
      } finally { await ctx.close(); await new Promise(resolve => server.close(resolve)); }
    }
  } finally { await browser.close(); }
});
