import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {serve} from './screen-audit.mjs';
import {sameMomentCopy,currentPublicShare} from '../../public/v41/same-moment-appeal.mjs';

const SHARE='s'.repeat(24),TARGET='t'.repeat(24),VIDEO='m001111111a';
const REQUIRE=process.env.LT_1865_REQUIRE==='1';
const SCREEN_DIR=process.env.LT_1865_SCREEN_DIR||fileURLToPath(new URL('../../test-results/same-moment-1865/',import.meta.url));
let chromium,skip=false;
try{({chromium}=await import('playwright'));if(!existsSync(chromium.executablePath()))skip='Chromium is absent';}catch{skip='Playwright is absent';}

test('#1865 public same moment copy: zero hidden, one, two, AI separate',()=>{
 assert.equal(sameMomentCopy({peopleCount:0,aiMemberCount:1}),'');
 assert.equal(sameMomentCopy({peopleCount:1,aiMemberCount:0}),'나 말고 1명이 이 순간에 반했어요');
 assert.equal(sameMomentCopy({peopleCount:2,aiMemberCount:1}),'나 말고 2명이 이 순간에 반했어요 · AI 명예회원도 담았어요');
 assert.equal(sameMomentCopy({peopleCount:12,aiMemberCount:0}),'나 말고 12명이 이 순간에 반했어요');
 assert.equal(sameMomentCopy({peopleCount:null,aiMemberCount:1}),'');
 assert.equal(sameMomentCopy(null),'');
});

const HOST='<!doctype html><html lang="ko"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;overflow:hidden"><script>'+
'window.LT41={tree:{id:"public-test-tree",title:"별빛 공개 트리",moments:['+
'{id:"m0",parentId:null,title:"첫 순간",emotion:"설렘",date:"2026-12-02",note:"공개 구간",url:"https://www.youtube.com/shorts/'+VIDEO+'",startSeconds:10,endSeconds:30,keywords:[]},'+
'{id:"m1",parentId:"m0",title:"둘째 순간",emotion:"감동",date:"2026-12-02",note:"0명 확인",url:"https://www.youtube.com/shorts/'+VIDEO+'",startSeconds:40,endSeconds:60,keywords:[]},'+
'{id:"m2",parentId:"m1",title:"셋째 순간",emotion:"기쁨",date:"2026-12-02",note:"메모",url:"",keywords:[]}],edges:[]},source:"share",momentId:"m0",writable:false,visitReadOnly:true,prefs:{titleDisplay:"both"}};</script>'+
'<iframe id="bookFrame" title="공개 트리 책" src="/v41/views/track59-sketchbook.html" style="display:block;width:100%;height:100dvh;border:0"></iframe></body></html>';
const THUMB='<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#2b4565"/><circle cx="180" cy="250" r="105" fill="#edcfaa"/><path d="M50 620Q180 400 310 620" fill="#8b466c"/></svg>';
const feed={id:'m0',videoId:VIDEO,shareId:SHARE,title:'첫 순간',treeTitle:'별빛 공개 트리',
 url:'https://www.youtube.com/shorts/'+VIDEO,thumbnail:'https://i.ytimg.com/vi/'+VIDEO+'/hqdefault.jpg',
 note:'공개 구간',keywords:[],emotion:'설렘',date:'2026-12-02',startSeconds:10,endSeconds:30,
 owner:{handle:'public_fan'}};

function measure(page){
 return page.evaluate(()=>{
  const box=selector=>{const b=document.querySelector(selector)?.getBoundingClientRect();return b?{x:Math.round(b.x),y:Math.round(b.y),width:Math.round(b.width),height:Math.round(b.height)}:null;};
  return {stage:box('#community-moments-panel .moments-stage'),
   card:box('#community-moments-panel .moments-card'),
   header:box('#community-panel .community-top-row'),
   info:box('#community-moments-panel .moments-context'),
   overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
 });
}
function mockApi(ctx,stats){
 return ctx.route('**/api/**',route=>{
  const u=new URL(route.request().url());
  if(u.pathname==='/api/public/moments')return route.fulfill({json:{items:[feed],total:1,groups:[]}});
  if(u.pathname.endsWith('/same-moment')){
   stats.count+=1;
   return route.fulfill({json:u.pathname.includes('/m1/')?{peopleCount:0,aiMemberCount:0}:
    {peopleCount:3,aiMemberCount:1}});
  }
  if(u.pathname.endsWith('/same-moment/trees')){
   stats.trees+=1;
   return route.fulfill({json:{items:[{shareId:TARGET,title:'별빛을 담은 공개 트리'},{shareId:'u'.repeat(24),title:'바람의 공개 트리'}],hasMore:false}});
  }
  return route.fulfill({json:{ok:true,items:[]}});
 });
}
async function openShorts(page,base){
 await page.goto(base+'/v41/#explore/moments');
 const b=page.locator('#community-moments-panel .moments-context .lt-same-moment-trigger:not([hidden])');
 await b.waitFor({state:'attached',timeout:20000});
 return b;
}

test('#1865 three real surfaces, click-through, zero hidden and captures night/garden', {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 mkdirSync(SCREEN_DIR,{recursive:true});
 const server=await serve({
  '/same-moment-host.html':HOST,
  '/same-moment-board-host.html':HOST.replace('track59-sketchbook','track58-pinboard').replace('id="bookFrame"','id="boardFrame"'),
  '/same-moment-tree-host.html':HOST.replace('track59-sketchbook','track61-tree').replace('id="bookFrame"','id="treeFrame"'),
  ['/t/'+TARGET]:'<!doctype html><html lang="ko"><body><h1>공개 트리 감상</h1></body></html>'
 });
 const browser=await chromium.launch({headless:true});
 const rows=[],errors=[];
 try{
  const base='http://127.0.0.1:'+server.address().port;
  for(const [width,height] of [[390,844],[1440,900]]){
   for(const theme of ['night','garden']){
    const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
    try{
     await ctx.addInitScript(value=>localStorage.setItem('lt41.theme',value),theme);
     const stats={count:0,trees:0};
     await mockApi(ctx,stats);
     await ctx.route('**/i.ytimg.com/**',route=>route.fulfill({contentType:'image/svg+xml',body:THUMB}));
     const page=await ctx.newPage();
     page.on('pageerror',error=>errors.push(String(error.message||error).slice(0,160)));
     const shorts=await openShorts(page,base);
     assert.equal(await shorts.textContent(),'나 말고 3명이 이 순간에 반했어요 · AI 명예회원도 담았어요');
     assert.equal(await page.locator('.moments-card .lt-same-moment-trigger').count(),0,'not on video');
     const before=await measure(page);
     assert.equal(before.overflow,0,'no horizontal overflow');
     if(width===390){
      assert.equal(before.stage.height,796,'390×844 default video height');
      assert.equal(before.card.y,48,'390×844 top boundary');
      assert.equal(before.header.height,48,'header 48');
      await page.locator('.moments-info-button').click();
     }
     await shorts.waitFor({state:'visible',timeout:5000});
     await page.screenshot({path:join(SCREEN_DIR,width+'x'+height+'-'+theme+'-shorts-info.png'),animations:'disabled'});
     await shorts.click();
     const modal=page.locator('dialog.lt-same-moment-dialog[open]');
     await modal.waitFor({state:'visible',timeout:7000});
     const cards=modal.locator('a.lt-same-moment-tree');
     await cards.first().waitFor({state:'visible',timeout:7000});
     assert.equal(await cards.count(),2);
     assert.equal(await cards.first().textContent(),'별빛을 담은 공개 트리');
     assert.equal(await cards.first().getAttribute('href'),'/t/'+TARGET);
     assert.equal((await modal.textContent()).includes('public_fan'),false,'owner ID hidden');
     await page.screenshot({path:join(SCREEN_DIR,width+'x'+height+'-'+theme+'-public-trees.png'),animations:'disabled'});
     await cards.first().click();
     await page.waitForURL('**/t/'+TARGET);
     assert.equal(await page.locator('h1').textContent(),'공개 트리 감상');

     await page.goto(base+'/same-moment-host.html#share/'+SHARE+'/book');
     const frame=page.frameLocator('#bookFrame');
     const book=frame.locator('.lt-same-moment-book-slot .lt-same-moment-trigger:not([hidden])').first();
     await book.waitFor({state:'visible',timeout:16000});
     assert.equal(await book.textContent(),'나 말고 3명이 이 순간에 반했어요 · AI 명예회원도 담았어요');
     await page.screenshot({path:join(SCREEN_DIR,width+'x'+height+'-'+theme+'-book.png'),animations:'disabled'});
     const inner=page.frames().find(f=>/track59-sketchbook/.test(f.url()));
     assert.ok(inner);
     await inner.evaluate(()=>{window.__TRACK59__.showDetail('m0');document.querySelector('[data-detail-viewer]')?.click();});
     const viewer=frame.locator('#viewer.open');
     await viewer.waitFor({state:'visible',timeout:9000});
     const windowButton=viewer.locator('.lt-same-moment-trigger:not([hidden])');
     await windowButton.waitFor({state:'visible',timeout:10000});
     assert.equal(await windowButton.textContent(),'나 말고 3명이 이 순간에 반했어요 · AI 명예회원도 담았어요');
     await page.screenshot({path:join(SCREEN_DIR,width+'x'+height+'-'+theme+'-moment-window.png'),animations:'disabled'});
     await inner.evaluate(()=>{document.querySelector('#viewerClose')?.click();document.querySelector('#detailClose')?.click();});
     // Even when an empty result arrives, the shared visible line must stay absent.
     const zeroHidden=await inner.evaluate(async share=>{
      const {mountSameMomentAppeal}=await import('/v41/same-moment-appeal.mjs');
      const host=document.createElement('div');host.id='same-moment-zero-case';document.body.append(host);
      const widget=mountSameMomentAppeal({host});
      await widget.show(share,'m1');
      const button=host.querySelector('.lt-same-moment-trigger');
      return !!button && button.hidden;
     },SHARE);
     assert.equal(zeroHidden,true,'zero must occupy no visible space');
     assert.ok(stats.count>0&&stats.trees>0);
     rows.push({width,height,theme,shorts:before,book:true,window:true,trees:2,zeroHidden:true,countCalls:stats.count});
     await page.close();
    }finally{await ctx.close();}
   }
  }
  // Original untouched mobile height requirements.
  for(const [width,height,expected] of [[360,800,752],[844,390,330]]){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
   try{
    await mockApi(ctx,{count:0,trees:0});
    const page=await ctx.newPage();
    await openShorts(page,base);
    const value=await measure(page);
    assert.equal(value.stage.height,expected,width+'×'+height+' video height unchanged');
    assert.equal(value.overflow,0,width+'×'+height+' no overflow');
    rows.push({width,height,theme:'baseline',shorts:value});
   }finally{await ctx.close();}
  }
  // Anonymous and member-flagged browser surfaces both render the read-only count.
  const authCtx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844}});
  try{
   await mockApi(authCtx,{count:0,trees:0});
   const page=await authCtx.newPage();
   const label=await openShorts(page,base);
   assert.match(await label.textContent(),/나 말고 3명이/);
   await page.locator('.moments-info-button').click();
   await label.waitFor({state:'visible',timeout:5000});
   await page.goto(base+'/v41/?account=1#explore/moments');
   const member=page.locator('#community-moments-panel .moments-context .lt-same-moment-trigger:not([hidden])');
   await member.waitFor({state:'attached',timeout:20000});
   assert.match(await member.textContent(),/나 말고 3명이/);
   // The browser remembers the already-open information pane across guest/member navigation.
   const opened=await page.locator('.moments-stage').evaluate(el=>el.classList.contains('moments-info-open'));
   if(!opened)await page.locator('.moments-info-button').click();
   await member.waitFor({state:'visible',timeout:5000});
  }finally{await authCtx.close();}
  // The same opened-moment component is also wired into board and tree views.
  const extra=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},reducedMotion:'reduce'});
  try{
   await mockApi(extra,{count:0,trees:0});
   const page=await extra.newPage();
   await page.goto(base+'/same-moment-board-host.html#share/'+SHARE+'/board');
   const boardFrame=page.frames().find(f=>/track58-pinboard/.test(f.url()));
   assert.ok(boardFrame);
   await boardFrame.waitForFunction(()=>typeof window.openViewer==='function',null, {timeout:10000});
   await boardFrame.evaluate(()=>window.openViewer('m0'));
   await page.frameLocator('#boardFrame').locator('.lt-lightbox .lt-same-moment-trigger:not([hidden])').waitFor({state:'visible',timeout:10000});
   rows.push({screen:'board-moment-window',visible:true});
   await page.goto(base+'/same-moment-tree-host.html#share/'+SHARE+'/tree');
   const treeFrame=page.frames().find(f=>/track61-tree/.test(f.url()));
   assert.ok(treeFrame);
   const card=page.frameLocator('#treeFrame').locator('[data-id="m0"]').first();
   await card.waitFor({state:'attached',timeout:15000});
   await card.click();
   await page.frameLocator('#treeFrame').locator('#treeDetail .lt-same-moment-trigger:not([hidden])').waitFor({state:'visible',timeout:10000});
   rows.push({screen:'tree-moment-window',visible:true});
  }finally{await extra.close();}
  console.log('SAME_MOMENT_SCREEN_MATRIX',JSON.stringify(rows));
  assert.equal(rows.filter(row=>row.width&&row.theme!=='baseline').length,4);
  assert.equal(errors.length,0,'page errors: '+errors.join(' | '));
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});


// ---- #1865 후속: 공개 주소 어디서 열어도 한 번만, 겹침 없이, Esc는 목록만 닫는다 ----
test('#1865 public share is found from every public address and never from own screens',()=>{
 const id='p'.repeat(24);
 const win=(hash,pathname='/v41/',state=null)=>{const top={location:{hash,pathname},LT41:state};return {parent:top,location:top.location};};
 assert.equal(currentPublicShare(win('#share/'+id+'/book')),id);
 assert.equal(currentPublicShare(win('#visit/'+id+'/tree')),id,'visit addresses carry the share too');
 assert.equal(currentPublicShare(win('#tree','/v41/',{source:'share',shareId:id})),id,'the tree view rewrites its address to #tree');
 assert.equal(currentPublicShare(win('#book','/t/'+id)),id);
 assert.equal(currentPublicShare(win('#my/book?tree=t1','/v41/',{source:'server',shareId:''})),'');
 assert.equal(currentPublicShare(win('#tree','/v41/',{source:'server',shareId:id})),'','a signed-in own screen never counts as a public share');
 assert.equal(currentPublicShare(win('#visit/short/book')),'');
});

const PUB='p'.repeat(24);
const pubVideo=i=>'smVid00000'+i;
function publicTree(){
 const time='2026-12-02T00:00:00.000Z';
 const moments=[0,1,2].map(i=>({id:'m'+i,title:'순간 '+(i+1),date:'2026-12-0'+(i+1),emotion:'설렘',note:'공개 순간 '+(i+1),
  parentId:i?'m'+(i-1):null,relation:i?'이어서':'',url:'https://www.youtube.com/shorts/'+pubVideo(i),startSeconds:10,endSeconds:30,
  mediaMetadata:{title:'시험 세로 영상 '+i,vertical:true},x:null,y:null,rot:0,color:'rose',keywords:[],privacy:'public',createdAt:time,links:[]}));
 return {id:'t1',title:'별빛 공개 트리',subject:'시험 트리',coverMomentId:'',coverDesign:'',inbox:false,createdAt:time,updatedAt:time,moments,
  edges:moments.slice(1).map((m,i)=>({id:'e'+(i+1),kind:'parent',from:moments[i].id,to:m.id,reason:'이어서'}))};
}
async function shellContext(browser,{width,height,calls,entry='m1',member=false,mine=null,address=null,ownTree=publicTree,myMoments=null}){
 const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
 await ctx.addInitScript(()=>{try{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41.tips.firstTree','1');localStorage.setItem('lt41.tips.bookStory','1');}catch{}});
 await ctx.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.hostname==='i.ytimg.com')return route.fulfill({contentType:'image/svg+xml',body:THUMB});
  if(/youtube(-nocookie)?\.com$/.test(u.hostname))return route.fulfill(u.pathname.endsWith('.js')||u.pathname.includes('iframe_api')?{contentType:'text/javascript',body:''}:{contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><body style="margin:0;background:#1d2733"></body>'});
  if(u.hostname!=='127.0.0.1')return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.fallback();
  const same=u.pathname.match(/^\/api\/community\/shares\/[^/]+\/moments\/([^/]+)\/same-moment(\/trees)?$/);
  if(same){
   calls.push(same[1]+(same[2]||''));
   if(same[2])return route.fulfill({json:{ok:true,items:[{shareId:TARGET,title:'별빛을 담은 공개 트리'},{shareId:'u'.repeat(24),title:'바람의 공개 트리'}],hasMore:false}});
   return route.fulfill({json:{ok:true,peopleCount:same[1]==='m0'?0:3,aiMemberCount:same[1]==='m0'?0:1}});
  }
  if(u.pathname==='/api/public/shares/'+PUB)return route.fulfill({json:{ok:true,share:{id:PUB,view:'book',entryMomentId:entry},tree:publicTree()}});
  if(u.pathname==='/api/public/visits/'+PUB)return route.fulfill({json:{ok:true,visit:{id:PUB,shareId:PUB,owner:{handle:'public_fan'},view:'book',entryMomentId:entry,prefs:{}},tree:publicTree(),shelf:[]}});
  if(u.pathname==='/api/account')return route.fulfill(member?{json:{ok:true,subject:'viewer-subject',email:'시험계정'}}:{status:401,json:{ok:false,error:{code:'not_logged_in'}}});
  if(u.pathname==='/api/workspace'&&member)return route.fulfill({json:{revision:1,ok:true,state:{version:1,trees:[ownTree()],prefs:{}},subject:'viewer-subject',writeSubjectBound:true,savedAt:'2026-12-02T00:00:00.000Z'}});
  // #1865 3단계: 내 트리의 공개 주소(로그인한 본인만). mine이 비면 나만 보기·비공개 트리다.
  if(u.pathname==='/api/community/me/public-trees'){address?.push(u.pathname);return route.fulfill(member?{json:{trees:mine||[]}}:{status:401,json:{ok:false,error:{code:'unauthenticated'}}});}
  if(u.pathname==='/api/community/me/moments'&&member)return route.fulfill({json:{items:myMoments||[],total:(myMoments||[]).length,groups:[]}});
  return route.fulfill(u.pathname==='/api/workspace'?{status:401,json:{ok:false,error:{code:'not_logged_in'}}}:{json:{ok:true,items:[],shares:[]}});
 });
 await ctx.route(/\/t\/[A-Za-z0-9_-]{20,64}$/,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><html lang="ko"><body><h1>공개 트리 감상</h1></body></html>'}));
 return ctx;
}
async function openShell(page,base,hash,file,ready){
 await page.goto(base+'/v41/'+hash,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(f=>{const v=document.querySelector('#view');return window.LT41?.source==='share'&&v&&!v.hidden&&v.contentDocument?.readyState==='complete'&&v.contentWindow?.location?.pathname?.endsWith(f);},file,{timeout:25000});
 const frame=page.frames().find(f=>f.url().includes(file));
 if(ready)await frame.waitForFunction(ready,null,{timeout:15000});
 return frame;
}
const COUNT_SHOWN=(selector)=>[...document.querySelectorAll(selector)].filter(b=>!b.hidden&&b.getBoundingClientRect().width>0).length;
const LINE='나 말고 3명이 이 순간에 반했어요 · AI 명예회원도 담았어요';

test('#1865 public book, tree, board and map show the line once, in every public address, without overlap, and Esc only closes the list',
 {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const server=await serve({});
 const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 try{
  // 1) 휴대폰 크기, 방문 주소(#visit): 책 한 쪽에 한 줄만, 트리 상세에도 나온다.
  {
   const calls=[];const ctx=await shellContext(browser,{width:390,height:844,calls});
   try{
    const page=await ctx.newPage();
    const book=await openShell(page,base,'#visit/'+PUB+'/book','track59-sketchbook.html');
    await book.evaluate(()=>window.__TRACK59__.jumpToMoment('m1'));
    const slot='.lt-same-moment-book-slot[data-moment-id="m1"] .lt-same-moment-trigger';
    await book.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(b=>!b.hidden&&b.getBoundingClientRect().width>0),slot,{timeout:15000});
    assert.equal(await book.evaluate(COUNT_SHOWN,slot),1,'one phone page shows one line, not a stack of copies');
    assert.equal(await book.evaluate(selector=>document.querySelector(selector).textContent,slot),LINE);
    await book.evaluate(()=>window.__TRACK59__.jumpToMoment('m2'));await book.evaluate(()=>window.__TRACK59__.jumpToMoment('m1'));
    await book.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(b=>!b.hidden&&b.getBoundingClientRect().width>0),slot,{timeout:15000});
    assert.equal(await book.evaluate(COUNT_SHOWN,slot),1,'turning away and back must not add another copy');
    const tree=await openShell(page,base,'#visit/'+PUB+'/tree','track61-tree.html');
    await tree.locator('[data-id="m1"]').first().click({force:true});
    const treeLine=tree.locator('#treeDetail .lt-same-moment-trigger:not([hidden])');
    await treeLine.waitFor({state:'attached',timeout:15000});
    assert.equal(await treeLine.textContent(),LINE);
    assert.ok(calls.includes('m1'),'the count is read for the opened moment');
   }finally{await ctx.close();}
  }
  // 2) 내 책(#1865 3단계, 대표 결정 2026-12-03): 나만 보기·비공개 트리는 지금처럼 줄도 요청도 없다.
  //    공개 트리의 내 순간은 남의 공개 트리와 같은 줄이 나오고, 연 순간 하나에 요청 하나다.
  for(const mine of [[],[{treeId:'t1',shareId:PUB,url:'/t/'+PUB}]]){
   const calls=[],address=[];const ctx=await shellContext(browser,{width:390,height:844,calls,member:true,mine,address});
   try{
    const page=await ctx.newPage();
    await page.goto(base+'/v41/?account=1#my/book?tree=t1',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.LT41?.source==='server'&&document.querySelector('#view')?.contentDocument?.querySelector('.moment-title'),null,{timeout:25000});
    const own=page.frames().find(f=>f.url().includes('track59-sketchbook.html'));
    if(!mine.length){
     await page.waitForTimeout(800);
     assert.equal(await own.evaluate(()=>document.querySelectorAll('.lt-same-moment-trigger,.lt-same-moment-book-slot,.lt-same-moment-window-slot').length),0,'own book has no line');
     assert.deepEqual(calls,[],'own book asks the server nothing');
     continue;
    }
    await own.evaluate(()=>window.__TRACK59__.jumpToMoment('m1'));
    const slot='.lt-same-moment-book-slot[data-moment-id="m1"] .lt-same-moment-trigger';
    await own.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(b=>!b.hidden&&b.getBoundingClientRect().width>0),slot,{timeout:15000});
    assert.equal(await own.evaluate(COUNT_SHOWN,slot),1,'own public book shows the line once');
    assert.equal(await own.evaluate(selector=>document.querySelector(selector).textContent,slot),LINE);
    assert.deepEqual(calls.filter(id=>id==='m1'),['m1'],'one request for the opened moment');
    assert.equal(calls.includes('m2'),false,'a moment that is not open is never asked');
    assert.equal(address.length,1,'the public address is read once');
   }finally{await ctx.close();}
  }
  // 3) 넓은 화면, 공유 주소(#share): 두 쪽 책에서 오른쪽 쪽의 줄이 "이어서" 단추와 겹치지 않고 눌린다.
  {
   const calls=[];const ctx=await shellContext(browser,{width:1440,height:900,calls});
   try{
    const page=await ctx.newPage();
    const book=await openShell(page,base,'#share/'+PUB+'/book','track59-sketchbook.html');
    await book.evaluate(()=>window.__TRACK59__.jumpToMoment('m1'));
    const slot='.lt-same-moment-book-slot[data-moment-id="m1"] .lt-same-moment-trigger';
    await book.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(b=>!b.hidden&&b.getBoundingClientRect().width>0),slot,{timeout:15000});
    const shape=await book.evaluate(selector=>{
     const line=[...document.querySelectorAll(selector)].find(b=>!b.hidden&&b.getBoundingClientRect().width>0);
     line.scrollIntoView({block:'nearest'});
     const a=line.getBoundingClientRect(),pill=document.querySelector('.story-action')?.getBoundingClientRect();
     const touch=pill?Math.max(0,Math.min(a.right,pill.right)-Math.max(a.left,pill.left))*Math.max(0,Math.min(a.bottom,pill.bottom)-Math.max(a.top,pill.top)):0;
     const probe=document.elementFromPoint(a.left+a.width/2,a.top+a.height/2),edge=document.elementFromPoint(a.left+6,a.top+a.height/2);
     return {pill:!!pill,touch,onTop:line.contains(probe),edgeOnTop:line.contains(edge),double:document.documentElement.dataset.bookView};
    },slot);
    assert.equal(shape.double,'double');
    assert.equal(shape.pill,true,'the connection pill is part of this spread');
    assert.equal(shape.touch,0,'the line and the connection pill never share a spot');
    assert.equal(shape.onTop&&shape.edgeOnTop,true,'the line is not covered, so a click reaches it');
    // 4) 보드: 카드 상세 판과 크게 보기 둘 다에 줄이 있고, Esc는 목록만 닫고 크게 보기는 그대로 둔다.
    const board=await openShell(page,base,'#share/'+PUB+'/board','track58-pinboard.html',()=>typeof window.openViewer==='function'&&!!document.querySelector('#detail.open'));
    const panel=board.locator('#detail.open .lt-same-moment-trigger:not([hidden])');
    await panel.waitFor({state:'attached',timeout:15000});
    assert.equal(await panel.textContent(),LINE,'board card detail shows the line');
    await board.evaluate(()=>window.openViewer('m1'));
    const big=board.locator('.lt-lightbox .lt-same-moment-trigger:not([hidden])');
    await big.waitFor({state:'attached',timeout:15000});
    await big.click();
    await board.locator('dialog.lt-same-moment-dialog[open] a.lt-same-moment-tree').first().waitFor({state:'visible',timeout:8000});
    await page.keyboard.press('Escape');
    await board.waitForFunction(()=>!document.querySelector('dialog.lt-same-moment-dialog[open]'),null,{timeout:5000});
    assert.equal(await board.evaluate(()=>!!document.querySelector('.lt-lightbox')),true,'Esc closed only the list');
    assert.equal(await board.evaluate(()=>document.activeElement?.classList.contains('lt-same-moment-trigger')),true,'focus is back on the line');
    await page.keyboard.press('Escape');
    await board.waitForFunction(()=>!document.querySelector('.lt-lightbox'),null,{timeout:5000});
    // 5) 지도: 상세 판과 크게 보기에 줄이 있고, 같은 Esc 규칙을 따른다.
    const map=await openShell(page,base,'#share/'+PUB+'/network','track56-network.html',()=>!!window.__lt?.selectMoment&&!!window.__lt?.nodes?.length);
    await map.evaluate(()=>window.__lt.selectMoment(window.__lt.nodes.find(n=>n.kind==='moment'&&n.id==='m1'),true));
    const mapPanel=map.locator('#detail.open .lt-same-moment-trigger:not([hidden])');
    await mapPanel.waitFor({state:'attached',timeout:15000});
    assert.equal(await mapPanel.textContent(),LINE,'map detail shows the line');
    await map.locator('#detailOpen').click({force:true});
    const mapBig=map.locator('#ltViewer.open .lt-same-moment-trigger:not([hidden])');
    await mapBig.waitFor({state:'attached',timeout:15000});
    await mapBig.click();
    await map.locator('dialog.lt-same-moment-dialog[open] a.lt-same-moment-tree').first().waitFor({state:'visible',timeout:8000});
    await page.keyboard.press('Escape');
    await map.waitForFunction(()=>!document.querySelector('dialog.lt-same-moment-dialog[open]'),null,{timeout:5000});
    assert.equal(await map.evaluate(()=>document.querySelector('#ltViewer')?.classList.contains('open')),true,'Esc closed only the list on the map too');
   }finally{await ctx.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});

// ---- #1865 3단계(대표 결정 2026-12-03): 내 공개 트리의 내 순간에도 같은 줄 ----
test('#1865 own screens use the public address only for a public tree, read once per tab',async()=>{
 const {ownTreeId,ownPublicShare,forgetMyPublicShares}=await import('../../public/v41/same-moment-appeal.mjs');
 const top={location:{hash:'#my/book?tree=t1',pathname:'/v41/'},LT41:{source:'server',tree:{id:'t1'}},__lt41LoginPrompt:{isMember:()=>false}};top.parent=top;
 const frame={parent:top,location:top.location};
 assert.equal(ownTreeId(frame),'','without a signed-in owner session nothing is asked');
 delete top.__lt41LoginPrompt;
 assert.equal(ownTreeId(frame),'','a page without the shell never asks');
 top.__lt41LoginPrompt={isMember:()=>true};
 let asked=0;
 const api={myPublicTrees:async()=>{asked++;return {ok:true,trees:[{treeId:'t1',shareId:PUB,url:'/t/'+PUB},{treeId:'bad id',shareId:'short'}]};}};
 forgetMyPublicShares(frame);
 assert.equal(ownTreeId(frame),'t1');
 assert.equal(await ownPublicShare(frame,api),PUB);
 assert.equal(await ownPublicShare(frame,api),PUB);
 assert.equal(asked,1,'the address list is read once per tab, not once per moment');
 top.LT41={source:'server',tree:{id:'t2'}};
 assert.equal(await ownPublicShare(frame,api),'','a private (나만 보기) tree has no public address');
 assert.equal(asked,1);
 top.LT41={source:'share',shareId:PUB,tree:{id:'t1'}};
 assert.equal(ownTreeId(frame),'','a public tree screen is not an own screen');
 assert.equal(await ownPublicShare(frame,api),'');
 top.LT41={source:'server',tree:{id:'t1'}};
 forgetMyPublicShares(frame);
 assert.equal(await ownPublicShare(frame,{myPublicTrees:async()=>({ok:false,status:401})}),'');
 assert.equal(await ownPublicShare(frame,api),PUB,'a failed read is not remembered');
 assert.equal(asked,2);
 forgetMyPublicShares(frame);
});

function bigOwnTree(){
 const time='2026-12-02T00:00:00.000Z';
 const moments=Array.from({length:300},(_,i)=>({id:'m'+i,title:'순간 '+(i+1),date:'2026-12-02',emotion:'설렘',note:'큰 트리 '+(i+1),
  parentId:i?'m'+(i-1):null,relation:'',url:'https://www.youtube.com/shorts/bigVid'+String(i).padStart(5,'0'),startSeconds:10,endSeconds:30,
  mediaMetadata:{title:'큰 트리 영상 '+i,vertical:true},x:null,y:null,rot:0,color:'rose',keywords:[],createdAt:time,links:[]}));
 return {id:'t1',title:'별빛 공개 트리',subject:'시험 트리',coverMomentId:'',coverDesign:'',inbox:false,createdAt:time,updatedAt:time,moments,
  edges:moments.slice(1).map((m,i)=>({id:'e'+(i+1),kind:'parent',from:moments[i].id,to:m.id,reason:''}))};
}
async function openOwn(page,base,hash,file,ready,first=false){
 if(first)await page.goto(base+'/v41/?account=1'+hash,{waitUntil:'domcontentloaded'});
 else await page.evaluate(h=>{location.hash=h;},hash);
 await page.waitForFunction(f=>{const v=document.querySelector('#view');return window.LT41?.source==='server'&&v&&!v.hidden&&v.contentDocument?.readyState==='complete'&&v.contentWindow?.location?.pathname?.endsWith(f);},file,{timeout:25000});
 const frame=page.frames().find(f=>f.url().includes(file));
 if(ready)await frame.waitForFunction(ready,null,{timeout:15000});
 return frame;
}
const OWN_ANY='.lt-same-moment-trigger,.lt-same-moment-book-slot,.lt-same-moment-window-slot';
const shortsItem=(i,shareId)=>({id:'m'+i,videoId:pubVideo(i),shareId,treeTitle:'별빛 공개 트리',title:'순간 '+(i+1),
 url:'https://www.youtube.com/shorts/'+pubVideo(i),thumbnail:'https://i.ytimg.com/vi/'+pubVideo(i)+'/hqdefault.jpg',
 note:'',emotion:'설렘',date:'2026-12-0'+(i+1),keywords:[],startSeconds:10,endSeconds:30,aiTester:false});

test('#1865 own public tree: tree, board and map details and my shorts show the line; private trees ask nothing; a 300-moment board asks only the opened moment',
 {skip:REQUIRE?false:skip,timeout:240000},async()=>{
 if(skip)assert.fail(skip);
 const server=await serve({});
 const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 const MINE=[{treeId:'t1',shareId:PUB,url:'/t/'+PUB}];
 try{
  // 1) 공개 트리: 트리 → 보드 → 지도를 한 탭에서 차례로 연다. 공개 주소는 한 번만 묻는다.
  {
   const calls=[],address=[];const ctx=await shellContext(browser,{width:1440,height:900,calls,member:true,mine:MINE,address});
   try{
    const page=await ctx.newPage();
    const tree=await openOwn(page,base,'#my/tree?tree=t1','track61-tree.html',null,true);
    await tree.locator('[data-id="m1"]').first().click({force:true});
    const treeLine=tree.locator('#treeDetail .lt-same-moment-trigger:not([hidden])');
    await treeLine.waitFor({state:'attached',timeout:15000});
    assert.equal(await treeLine.textContent(),LINE,'own tree detail');
    const board=await openOwn(page,base,'#my/board?tree=t1&moment=m1','track58-pinboard.html',()=>typeof window.selectMoment==='function'&&typeof window.openViewer==='function');
    await board.evaluate(()=>window.selectMoment('m1'));
    const boardLine=board.locator('#detail.open .lt-same-moment-trigger:not([hidden])');
    await boardLine.waitFor({state:'attached',timeout:15000});
    assert.equal(await boardLine.textContent(),LINE,'own board detail');
    await board.evaluate(()=>window.openViewer('m1'));
    await board.locator('.lt-lightbox .lt-same-moment-trigger:not([hidden])').waitFor({state:'attached',timeout:15000});
    await page.keyboard.press('Escape');
    const map=await openOwn(page,base,'#my/network?tree=t1','track56-network.html',()=>!!window.__lt?.selectMoment&&!!window.__lt?.nodes?.length);
    await map.evaluate(()=>window.__lt.selectMoment(window.__lt.nodes.find(n=>n.kind==='moment'&&n.id==='m1'),true));
    const mapLine=map.locator('#detail.open .lt-same-moment-trigger:not([hidden])');
    await mapLine.waitFor({state:'attached',timeout:15000});
    assert.equal(await mapLine.textContent(),LINE,'own map detail');
    assert.equal(address.length,1,'one address read for the whole tab');
    assert.equal(calls.includes('m2'),false,'a moment that was never opened is never asked');
    assert.ok(calls.every(id=>/^m[01]$/.test(id)),'only opened moments are asked: '+calls.join(','));
   }finally{await ctx.close();}
  }
  // 2) 나만 보기·비공개 트리: 트리·보드·지도 어디서 순간을 열어도 줄도 요청도 0건.
  {
   const calls=[];const ctx=await shellContext(browser,{width:1440,height:900,calls,member:true,mine:[]});
   try{
    const page=await ctx.newPage();
    const tree=await openOwn(page,base,'#my/tree?tree=t1','track61-tree.html',null,true);
    await tree.locator('[data-id="m1"]').first().click({force:true});
    await tree.locator('#treeDetail:not([hidden])').waitFor({state:'visible',timeout:15000});
    await page.waitForTimeout(600);
    assert.equal(await tree.evaluate(s=>document.querySelectorAll(s).length,OWN_ANY),0,'private tree detail has no line');
    const board=await openOwn(page,base,'#my/board?tree=t1&moment=m1','track58-pinboard.html',()=>typeof window.selectMoment==='function'&&typeof window.openViewer==='function');
    await board.evaluate(()=>{window.selectMoment('m1');window.openViewer('m1');});
    await board.locator('.lt-lightbox').waitFor({state:'attached',timeout:15000});
    await page.waitForTimeout(600);
    assert.equal(await board.evaluate(s=>document.querySelectorAll(s).length,OWN_ANY),0,'private board has no line');
    await page.keyboard.press('Escape');
    const map=await openOwn(page,base,'#my/network?tree=t1','track56-network.html',()=>!!window.__lt?.selectMoment&&!!window.__lt?.nodes?.length);
    await map.evaluate(()=>window.__lt.selectMoment(window.__lt.nodes.find(n=>n.kind==='moment'&&n.id==='m1'),true));
    await map.locator('#detail.open').waitFor({state:'attached',timeout:15000});
    await page.waitForTimeout(600);
    assert.equal(await map.evaluate(s=>document.querySelectorAll(s).length,OWN_ANY),0,'private map has no line');
    assert.deepEqual(calls,[],'private trees ask the server nothing');
   }finally{await ctx.close();}
  }
  // 3) 순간 300개 공개 보드: 보이지 않는 카드까지 한꺼번에 묻지 않는다 — 연 순간 하나에 요청 하나.
  {
   const calls=[],address=[];const ctx=await shellContext(browser,{width:1440,height:900,calls,member:true,mine:MINE,address,ownTree:bigOwnTree});
   try{
    const page=await ctx.newPage();
    const board=await openOwn(page,base,'#my/board?tree=t1&moment=m250','track58-pinboard.html',()=>typeof window.selectMoment==='function',true);
    await board.evaluate(()=>window.selectMoment('m250'));
    await board.locator('#detail.open .lt-same-moment-trigger:not([hidden])').waitFor({state:'attached',timeout:15000});
    await page.waitForTimeout(800);
    assert.ok(calls.includes('m250'),'the opened card is asked');
    assert.ok(calls.length<=2,'300 moments, only the opened card(s) are asked: '+calls.length);
    assert.equal(address.length,1);
   }finally{await ctx.close();}
  }
  // 4) 쇼츠 '내 순간': 공개 트리 순간은 정보 칸에 줄, 공유만 남은 나만 보기 트리 순간은 줄도 요청도 없다.
  {
   const calls=[],address=[];
   const myMoments=[shortsItem(1,PUB),shortsItem(2,'q'.repeat(24))];
   const ctx=await shellContext(browser,{width:1440,height:900,calls,member:true,mine:MINE,address,myMoments});
   try{
    await ctx.addInitScript(()=>{try{localStorage.setItem('lt41.momentScope',JSON.stringify({scope:'mine',shareId:''}));localStorage.setItem('lt41.momentInfoOpen','1');}catch{}});
    const page=await ctx.newPage();
    await page.goto(base+'/v41/?account=1#explore/moments',{waitUntil:'domcontentloaded'});
    // 무대 표시는 영상 id다(순간 id가 아니다).
    await page.locator('#community-moments-panel .moments-stage[data-lt-moments-id="'+pubVideo(1)+'"]').waitFor({state:'attached',timeout:25000});
    const line=page.locator('#community-moments-panel .moments-context .lt-same-moment-trigger:not([hidden])');
    await line.waitFor({state:'attached',timeout:15000});
    assert.equal(await line.textContent(),LINE,'my public moment shows the line in the info column');
    assert.equal(await page.locator('.moments-card .lt-same-moment-trigger').count(),0,'never on the video');
    await page.locator('#community-moments-panel .moments-step[aria-label="다음 순간"]').first().click();
    await page.locator('#community-moments-panel .moments-stage[data-lt-moments-id="'+pubVideo(2)+'"]').waitFor({state:'attached',timeout:15000});
    await page.waitForTimeout(800);
    assert.equal(await page.locator('#community-moments-panel .moments-context .lt-same-moment-trigger:not([hidden])').count(),0,'a private tree moment shows no line');
    assert.equal(calls.includes('m2'),false,'a private tree moment is never asked');
    assert.deepEqual(calls.filter(id=>id==='m1'),['m1']);
    assert.equal(address.length,1);
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
