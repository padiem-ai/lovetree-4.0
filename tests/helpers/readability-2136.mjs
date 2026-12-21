// #2136: 같은 시험 자료로 첫 화면, 책 목차, 공개 트리, 둘러보기 카드의 읽기 바닥을 잰다.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {bootMember, openView, sampleTrees, scanText} from './contrast-scan.mjs';

const LONG_TITLE = '시험 영상의 긴 제목을 두 줄에서 읽고 초점을 옮기면 마지막 문장까지 확인할 수 있어야 하는 순간 기록 제목';
const LONG_DESCRIPTION = '둘러보기 카드의 긴 설명을 두 줄에서 읽고 초점을 옮기면 마지막까지 확인할 수 있는 시험용 순간 이름';
const cards = Array.from({length:4},(_,i)=>({
 shareId:'mock-share-'+String(i+1).padStart(16,'0'),title:LONG_TITLE+' '+(i+1),subject:'시험 기록',summary:LONG_DESCRIPTION,
 momentCount:8,aiTester:i%2===0,publicDisplayName:'시험 공개자',owner:{handle:'sample_garden'},createdAt:'2026-11-20T00:00:00.000Z',
 cover:{title:LONG_DESCRIPTION+' '+(i+1),type:'photo',url:'',emotion:'설렘'},stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
}));
function fixture(){
 const trees=sampleTrees();
 trees[0].inbox=true;
 for(const tree of trees)for(const [i,m] of tree.moments.entries()){
  m.title=LONG_TITLE+' '+(i+1);m.note='시험용 기록 '+(i+1);m.emotion='설렘';
  m.type='video';m.url='https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  m.mediaMetadata={...(m.mediaMetadata||{}),title:m.title};
 }
 return {trees,cards,stats:{trees:8,moments:19}};
}
const groups={
 home:{label:'.home-count-name',value:'.home-count-value'},
 book:{title:'.journey-title',emotion:'.journey-emotion'},
 tree:{title:'.ts-title'},
 explore:{title:'.community-card-title',description:'.community-card-moment',meta:'.community-card-date',badge:'.community-cover-badge',owner:'.community-card-owner'}
};
async function guestTree(browser,base,{theme,width,height}){
 const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',deviceScaleFactor:1});
 try{
  await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1');},theme);
  const tree=fixture().trees[0];tree.id='readability-visit';tree.inbox=false;tree.moments=tree.moments.slice(0,3);
  await ctx.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='i.ytimg.com')return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#526177"/></svg>'});
   if(u.origin!==base)return route.abort();
   if(u.pathname.startsWith('/api/public/visits/'))return route.fulfill({json:{ok:true,visit:{shareId:tree.id,view:'tree',entryMomentId:tree.moments[0].id,prefs:{theme},owner:{handle:'sample_garden'}},tree,shelf:[]}});
   if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/auth/'))return route.fulfill({status:401,json:{error:{code:'unauthenticated'}}});
   return route.continue();
  });
  const page=await ctx.newPage();
  await page.goto(base+'/v41/#visit/readability-visit/tree',{waitUntil:'load'});
  await page.waitForFunction(()=>{const f=document.querySelector('#view');return !f?.hidden&&f?.contentWindow?.LTDEMO?.visitReadOnly&&f.contentDocument?.querySelector('.ts-card .ts-title');},null,{timeout:20000});
  return {ctx,page,frame:await (await page.$('#view')).contentFrame()};
 }catch(error){await ctx.close();throw error;}
}
async function capture(page,dir,name){
 if(dir){mkdirSync(dir,{recursive:true});await page.screenshot({path:join(dir,name+'.png'),animations:'disabled',scale:'css'});}
}
function stat(rows,sel){
 const selected=rows.filter(r=>!r.covered&&r.sel.includes(sel));
 assert.ok(selected.length,'화면에서 읽을 글자를 찾지 못했다: '+sel);
 const ratios=selected.map(r=>r.ratio);
 assert.ok(ratios.every(Number.isFinite),'대비 표본 없음: '+sel);
 return {px:Math.min(...selected.map(r=>r.fs)),visualPx:Math.min(...selected.map(r=>r.visualFs??r.fs)),ratio:Math.min(...ratios),count:selected.length};
}
async function measure(page,area,key,options,results){
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(250);
 await capture(page,options.captureDir,key+'-'+area);
 const map=groups[area];
 const rows=await scanText(page,{shadowAware:true,hideShadowText:true,selectors:Object.values(map)});
 const result=Object.fromEntries(Object.entries(map).map(([name,sel])=>[name,stat(rows,sel)]));
 results.push({key,area,...result});
 console.log('READABILITY_2136 '+JSON.stringify({key,area,...result}));
 if(options.verify&&options.width===390){
  const floor={home:{label:13,value:13},book:{title:14,emotion:11},tree:{title:12},explore:{title:15,description:13,meta:12,badge:12,owner:12}}[area];
  for(const [name,row] of Object.entries(result))assert.ok(row.visualPx>=floor[name]-0.01,key+' '+area+'/'+name+' '+row.visualPx+'px');
 }
 if(options.verify&&options.width>=1440){
  for(const [name,row] of Object.entries(result)){
   assert.ok(row.visualPx>=13.99,key+' '+area+'/'+name+' 글자 '+row.visualPx+'px');
   assert.ok(row.ratio>=4.5,key+' '+area+'/'+name+' 대비 '+row.ratio);
  }
 }
}
async function wrapping(locator,shouldExpand){
 return locator.evaluate((e,expand)=>{
  const css=getComputedStyle(e),line=parseFloat(css.lineHeight),rect=e.getBoundingClientRect();
  const ratio=rect.height/Math.max(1,e.offsetHeight);
  return {text:e.textContent,lines:e.clientHeight/line,clamp:css.webkitLineClamp,clipped:e.scrollHeight>e.clientHeight+1,visualSize:parseFloat(css.fontSize)*ratio,expand};
 },shouldExpand);
}
async function verifyReveal(page,area,frame){
 if(area==='book'){
  const row=frame.locator('.journey-item').first(),title=row.locator('.journey-title');
  // 두 줄보다 긴 제목을 넣어 접힌 글자와 초점을 받았을 때의 글자를 잰다.
  await title.evaluate(e=>{e.textContent+=(' 시험 제목의 마지막 글자').repeat(8);});
  const closed=await wrapping(title,false);
  assert.equal(closed.clamp,'2');assert.ok(closed.lines>1&&closed.lines<=2.1,'목차 제목 두 줄');assert.ok(closed.clipped,'긴 제목 시험 자료');
  await row.focus();await title.evaluate(e=>new Promise(r=>requestAnimationFrame(r)));
  assert.equal((await wrapping(title,true)).clipped,false,'초점에서 목차 전체 제목');
 }else if(area==='tree'){
  const card=frame.locator('.ts-card').first(),title=card.locator('.ts-title');
  const closed=await wrapping(title,false);
  assert.equal(closed.clamp,'2');assert.ok(closed.lines>1&&closed.lines<=2.1,'트리 제목 두 줄');
  await card.focus();
  const shown=frame.locator('.ts-focused-title');
  await shown.waitFor({state:'visible'});
  assert.ok((await shown.textContent()).includes(LONG_TITLE),'초점에서 트리 전체 제목');
 }else if(area==='explore'){
  const card=page.locator('.community-card').first(),title=card.locator('.community-card-title'),description=card.locator('.community-card-moment'),cover=card.locator('.community-cover');
  const before=await cover.boundingBox();
  for(const el of [title,description]){
   const closed=await wrapping(el,false);
   if(el===title){ // #2633: 제목은 한 줄로 접는다.
    assert.equal(closed.clamp,'1','둘러보기 제목 한 줄');
    assert.ok(closed.lines>=0.9&&closed.lines<=1.1,'둘러보기 제목 한 줄 높이');
    assert.ok(closed.clipped,'긴 제목 시험 자료');
   }else{
    assert.equal(closed.clamp,'2','둘러보기 설명 두 줄');
    assert.ok(closed.lines>1&&closed.lines<=2.1,'둘러보기 설명 두 줄');
   }
  }
  const opener=card.locator('.community-card-open');
  if(await opener.count())await opener.first().focus();else await card.focus();
  assert.equal((await wrapping(title,true)).clipped,false,'초점에서 카드 전체 제목');
  assert.equal((await wrapping(description,true)).clipped,false,'초점에서 카드 전체 설명');
  const after=await cover.boundingBox();
  assert.deepEqual([after.width,after.height],[before.width,before.height],'표지 크기 유지');
 }
}

export async function runReadability2136(browser,base,{verify=true,captureDir='',widths=[1440,2560,390],themes=['night','garden']}={}){
 const results=[];
 for(const width of widths)for(const theme of themes){
  const height=width===390?844:width===2560?1440:900,key=width+'-'+theme;
  const options={width,theme,height,verify,captureDir};
  let session=await bootMember(browser,base,{width,height,theme,fixture:fixture()});
  try{
   const {page}=session;
   const home=page.frameLocator('iframe#view');
   await home.locator('.home-count-name').filter({hasText:'모두의 트리'}).waitFor({timeout:15000});
   await home.locator('.home-count-name').filter({hasText:/정리 전|모아둔 순간/}).waitFor({timeout:15000});
   await measure(page,'home',key,options,results);
   await openView(page,'track59-sketchbook.html');
   const frame=await (await page.$('#view')).contentFrame();
   await frame.evaluate(()=>window.__TRACK59__.openOverview());
   await frame.locator('#archivePanel.open .journey-title').first().waitFor({timeout:10000});
   await measure(page,'book',key,options,results);
   if(verify)await verifyReveal(page,'book',frame);
  }finally{await session.ctx.close();}
  session=await guestTree(browser,base,{width,height,theme});
  try{
   await session.frame.locator('.ts-card .ts-title').first().waitFor({state:'visible',timeout:10000});
   await measure(session.page,'tree',key,options,results);
   if(verify&&width>=1440)await verifyReveal(session.page,'tree',session.frame);
  }finally{await session.ctx.close();}
  session=await bootMember(browser,base,{width,height,theme,fixture:fixture()});
  try{
   const {page}=session;
   if(width<=780){await page.locator('#mobile-more').click();await page.locator('#header-overflow.is-open').waitFor();await page.locator('#header-overflow').getByText('둘러보기',{exact:true}).first().click();}
   else await page.locator('#community-menu').click();
   await page.locator('.community-card').first().waitFor({timeout:15000});
   await measure(page,'explore',key,options,results);
   if(verify)await verifyReveal(page,'explore',null);
  }finally{await session.ctx.close();}
 }
 return results;
}
