// #3376 바뀐 화면에서 실제로 누르거나 적을 칸을 안내한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, fakePlayer, until, visitor, sit } from './helpers/v51-vip.mjs';
async function page(browser,origin,path){
  const ctx=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR',isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await ctx.addInitScript(fakePlayer); await ctx.addInitScript(()=>localStorage.setItem('lt72.calm','1'));
  await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  const p=await ctx.newPage();await p.goto(origin+path,{waitUntil:'domcontentloaded'});return {ctx,p};
}
const target=async(p,id,i,selector)=>{
  await p.evaluate(async({id,i})=>{const m=await import('/v51/learn/learn.js');m.start(id,i,true)},{id,i});
  const found=await p.evaluate(async({i,selector})=>{const reach=await import('/v51/learn/reach.js'),q=Learn51.rows[i].q,n=typeof q==='function'?q():reach.vis(q);return {found:n?.matches(selector)||false,element:n?.tagName,id:n?.id}}, {i,selector});
  assert.equal(found.found,true,JSON.stringify(found));
  await until(p,i=>Learn51.at===i&&!!document.querySelector('#learn .lnSpot:not(.out)'),i);
  const r=await p.locator(selector).first().boundingBox();assert.ok(r&&r.y>=0&&r.y+r.height<=844,JSON.stringify(r));
  await p.keyboard.press('Escape');assert.equal(await p.locator('#learn').count(),0);
};
test('#3376 방송국 투표 안내는 화면보다 긴 목록 대신 실제 투표 단추를 짚는다',opts(70000),async t=>{
  const {browser,origin}=await start(t),{ctx,p}=await page(browser,origin,'/v51/vip/onair/');
  try{await p.locator('#next button').first().waitFor();await target(p,'onair',7,'#next button');}finally{await ctx.close()}
});
test('#3376 이어서 묻기는 실제 질문 입력 칸을 짚는다',opts(90000),async t=>{
  const {browser,origin}=await start(t),{ctx,p}=await page(browser,origin,'/v51/vip/?list=sport');
  try{
    await p.locator('#tkList .tk:visible').first().click();await p.locator('#seat.on .ttl.who9').click({timeout:30000});
    await p.locator('#pWho .knForm input').waitFor();
    await target(p,'eyes',7,'#pWho .knForm input');
  }finally{await ctx.close()}
});


test('#3376 다른 자리 안내는 담기 단추가 아닌 다른 자리 단추를 짚는다',opts(90000),async t=>{
 const {browser,origin}=await start(t);
 for(const width of [1366,390]){
  const {ctx,p}=await visitor(browser,origin,{width,height:width===390?844:900});
  try{
   await ctx.addInitScript(()=>localStorage.setItem('lt72.calm','1'));
   await p.goto(origin+'/v51/vip/?list=1');await sit(p);
   await p.locator('#seat.on #more').click();
   await p.evaluate(async()=>{const m=await import('/v51/learn/learn.js');m.start('vip',56,true)});
   const result=await p.evaluate(async()=>{const r=await import('/v51/learn/reach.js'),q=Learn51.rows[56].q,n=typeof q==='function'?q():r.vis(q);return {seat:n?.matches('#seatRow button.seatc:not(.cur)')||false,text:n?.getAttribute('aria-label'),open:document.querySelector('#seat').dataset.open}});
   assert.equal(result.seat,true,width+' '+JSON.stringify(result));assert.equal(result.open,'');
   await until(p,()=>Learn51.at===56&&!!document.querySelector('#learn .lnSpot:not(.out)'));
  }finally{await ctx.close()}
 }
});
