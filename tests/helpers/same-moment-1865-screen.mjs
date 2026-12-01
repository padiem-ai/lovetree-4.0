import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {serve} from './screen-audit.mjs';
import {sameMomentCopy} from '../../public/v41/same-moment-appeal.mjs';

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
    const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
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
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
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
  const authCtx=await browser.newContext({viewport:{width:390,height:844}});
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
  const extra=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try{
   await mockApi(extra,{count:0,trees:0});
   const page=await extra.newPage();
   await page.goto(base+'/same-moment-board-host.html#share/'+SHARE+'/board');
   const boardFrame=page.frames().find(f=>/track58-pinboard/.test(f.url()));
   assert.ok(boardFrame);
   await boardFrame.waitForFunction(()=>typeof window.openViewer==='function',{timeout:10000});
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
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
});
