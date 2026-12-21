import { closeAll, closeServer } from './close-all.mjs';
// #1605: 기존 기준·기다림값을 변경하지 않는 새 브라우저 회귀 시험.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium} from 'playwright';
import {serve} from './screen-audit.mjs';

const missing=!existsSync(chromium.executablePath());
const port=Number(process.env.LT_TEST_PORT||0);
function fixture(n){
 const moments=Array.from({length:n},(_,i)=>{
  const date=new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10);
  return{id:'m'+(i+1),parentId:i?'m'+i:null,relation:i?'이어짐':'',title:'시험 순간 '+(i+1),
   date,emotion:'설렘',note:'시험 기록',type:'memo',url:'',createdOrder:i+1,keywords:[],links:[],createdAt:date+'T00:00:00.000Z'};
 });
 return{revision:1,subject:'test-1605',writeSubjectBound:true,state:{version:1,prefs:{theme:'garden'},trees:[{
  id:'t6',subject:'시험 트리',title:'서재 시험',inbox:false,
  createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-06T00:00:00.000Z',moments
 }]}};
}
async function setup(browser,base,{width=390,height=844,theme='garden',count=40}={}){
 const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
 await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.tips.firstTree','1')},theme);
 await ctx.route('**/api/workspace*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(fixture(count))}));
 await ctx.route('**/*',route=>{
  if(new URL(route.request().url()).origin===base)return route.fallback();
  return route.abort();
 });
 const page=await ctx.newPage();
 await page.goto(base+'/v41/?account=1',{waitUntil:'load'});
 await page.waitForFunction(()=>window.LT41?.tree?.id==='t6',null,{timeout:18000});
 async function select(file,screen){
  await page.evaluate(f=>document.querySelector('[data-view="'+f+'"]')?.click(),file);
  await page.waitForFunction(s=>document.querySelector('#view')?.contentDocument?.documentElement?.dataset?.v41Screen===s,screen,{timeout:18000});
  return page.locator('#view').contentFrame();
 }
 return{page,ctx,select};
}
// #2237(2026-12-09): 첫 보기는 #1903의 "31개부터 최근 순간 쪽" 규칙 없이 언제나 나무 전체 맞춤이다(#2237 시험이 85% 채움을 잰다).
// 전체 맞춤이면 카드가 작아지는 것이 정상이라 예전의 "카드 44px" 첫 보기 기준은 첫 그림에서는 보지 않는다.
test('#1605 40개 첫 보기: 나무 전체 맞춤이고 맞춤 단추로 다시 맞춘다', {skip:missing},async t=>{
 const server=await serve({}, {port});
 const browser=await chromium.launch({headless:true});
 t.after(async()=>{await closeAll(()=>browser.close(),()=>closeServer(server))});
 const base='http://127.0.0.1:'+server.address().port;
 for(const count of [5,40,120]){
  await t.test(String(count),async()=>{
   const{page,ctx,select}=await setup(browser,base,{width:390,height:844,theme:'night',count});
   try{
    const f=await select('track61-tree.html','tree');
    const first=await f.locator('#cards').evaluate(el=>{
     const view=window.__LT_TREE_VIEW__;
     const cards=[...el.querySelectorAll('[data-kind="moment"]')];
     return{mode:view.state.mode,scale:view.state.scale,cards:cards.length};
    });
    assert.equal(first.mode,'fit');
    await f.locator('#goFit').click();
    await page.waitForTimeout(50);
    const fitted=await f.locator('#cards').evaluate(()=>window.__LT_TREE_VIEW__.state.mode);
    assert.equal(fitted,'fit');
   }finally{await ctx.close()}
  });
 }
});
