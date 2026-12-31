import test from 'node:test';
import assert from 'node:assert/strict';
import { opts, start, visitor, until, trees } from './helpers/v51-vip.mjs';

const rows = [1,2,3].map(i => ['fixture000'+i,'손흥민','손흥민 골 '+i,'관중석',0,6,30,'2026-12-26','경기',0,1]);
async function fixtures(ctx, mic) {
  await ctx.addInitScript(({mic}) => {
    class Speech { start(){} stop(){} abort(){} }
    window.SpeechRecognition = window.webkitSpeechRecognition = mic ? Speech : undefined;
    if(!localStorage.getItem('lt72.learn.auto')) localStorage.setItem('lt72.learn.auto', JSON.stringify(['crew']));
  }, {mic});
  await ctx.route('**/v51/agent/box/head.json',r=>r.fulfill({json:{v:'test',count:[0,3,0]}}));
  await ctx.route('**/v51/agent/box/text.json*',r=>r.fulfill({json:{v:'test',size:1024,count:[0,3,0],title:rows.map(r=>r[2]),who:rows.map(r=>r[1]),seat:rows.map(r=>r[3]),day:rows.map(r=>r[7]),kind:rows.map(r=>r[8]),tall:rows.map(r=>r[9]),group:rows.map(r=>r[10])}}));
  await ctx.route('**/v51/agent/box/0.json*',r=>r.fulfill({json:rows.map(r=>[r[0],r[4],r[5],r[6]])}));
  for(const path of ['**/api/same**','**/api/youtube/search**','**/api/ai-assist/**']) await ctx.route(path,r=>r.fulfill({json:{items:[],answer:'정해 둔 답'}}));
}
const step = async(p,num) => {
  await until(p,num=>document.querySelector('#learn .lnBar b')?.textContent===num+' / 10' && !!document.querySelector('#learn .lnSpot:not(.out)') && document.querySelector('#learn .lnSay b')?.textContent,num);
  assert.equal(await p.locator('#learn .lnBar b').innerText(),num+' / 10');
};
const next = p => p.locator('#learn .lnBar button[aria-label="다음"]').click();
const open = async p => {
  await p.locator('#guide').click();
  await p.locator('#learn .lnMean').waitFor();
  assert.equal(await p.locator('#learn .lnMean h2').innerText(),'찾는 건 우리가 할게');
  await p.getByRole('button',{name:'눌러 보며 배우기',exact:true}).click();
  await step(p,1);
};
async function layout(p, selector) {
  const result = await p.evaluate(selector=>{
    const target=document.querySelector(selector), r=target.getBoundingClientRect(), overlap=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>2&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2;
    const controls=['#learn .lnSay','#learn .lnBar'].map(s=>document.querySelector(s).getBoundingClientRect());
    return {bounds:r.left>=-2&&r.top>=-2&&r.right<=innerWidth+2&&r.bottom<=innerHeight+2,blocked:controls.some(c=>overlap(c,r)),r:[r.left,r.top,r.width,r.height]};
  },selector);
  assert.equal(result.bounds,true,selector+' '+JSON.stringify(result));
  assert.equal(result.blocked,false,selector+' '+JSON.stringify(result));
}
test('#3376 에이전트 마당 안내는 직접 실행할 때만 모으고 나무로 이어지며 10걸음을 표시한다',opts(175000),async t=>{
  const {browser,origin,server}=await start(t);
  const before=await trees(server,'subject-a');
  for(const [width,height] of [[1366,900],[390,844]]){
    const {ctx,p,errors}=await visitor(browser,origin,{as:'subject-a',width,height});
    await fixtures(ctx,true);
    await p.goto(origin+'/v51/agent/?who=heart&mode=light');
    await until(p,()=>document.querySelector('.crate small')?.textContent.includes('개'));
    await open(p); await layout(p,'#act .lm');
    for(const [n,s] of [[2,'#tips button'],[3,'#mic'],[4,'#i'],[5,'#go']]){await next(p);await step(p,n);await layout(p,s);if(n===4)await until(p,()=>document.querySelector('#i').value==='손흥민 관중석에서 본 골');}
    assert.equal(await p.locator('#job').innerText(),'');
    assert.equal(await p.locator('#act .vd').count(),0);
    await p.evaluate(()=>document.querySelector('#go').click());
    assert.equal(await p.locator('#job').innerText(),'');
    assert.equal(await p.locator('#i').inputValue(),'손흥민 관중석에서 본 골');
    await p.locator('#go').click();
    await step(p,6);await layout(p,'#act .vd:not(.off)');
    await p.locator('#act .vd:not(.off)').first().click();
    await p.locator('#play iframe').waitFor();
    assert.equal(await p.locator('#learn').count(),0);
    assert.equal(await p.locator('#play iframe').getAttribute('data-ln-rest'),null);
    await p.locator('#pC').click();await step(p,6);await layout(p,'#act .vd:not(.off)');
    await next(p);await step(p,7);await layout(p,'#done .big');
    await p.waitForTimeout(2100);
    assert.match(p.url(),/\/v51\/agent\/\?/);
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('vip1633.agentBag')),null);
    await p.evaluate(()=>document.querySelector('#done .big').click());
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('vip1633.agentBag')),null);
    await p.locator('#done .big').click();
    await p.waitForURL('**/v51/agent/tree/**');
    await step(p,8);await layout(p,'#i');
    await p.locator('.mo').first().waitFor();await p.locator('.mo').first().click();
    await p.locator('#dock iframe').waitFor();assert.equal(await p.locator('#learn').count(),0);
    await p.locator('#dx').click();await step(p,8);
    await next(p);await step(p,9);await layout(p,'#quick button');
    await p.evaluate(()=>document.querySelector('#quick button').click());
    assert.deepEqual(await trees(server,'subject-a'),before);
    await next(p);await step(p,10);await layout(p,'#back');
    if(width===1366){
      const prev=()=>p.locator('#learn .lnBar button[aria-label="앞으로"]').click();
      await prev();await step(p,9);await prev();await step(p,8);await prev();
      await p.waitForURL(u=>u.pathname==='/v51/agent/');await step(p,1);
    }
    await p.locator('#learn .lnBar button[aria-label="닫기"]').click();
    assert.equal(await p.locator('#learn').count(),0);
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('lt72.learnOn')),null);
    assert.deepEqual(await trees(server,'subject-a'),before);
    if(width===390){await p.locator('#back').click();await p.waitForURL(u=>u.pathname==='/v51/agent/');}
    assert.equal(await p.locator('#learn').count(),0);
    assert.deepEqual(errors,[]);
    await ctx.close();
  }
});
test('#3376 손님과 마이크 없는 화면에서 안내를 닫고 다시 열거나 새로 고쳐도 막히지 않는다',opts(90000),async t=>{
  const {browser,origin}=await start(t);
  const {ctx,p,errors}=await visitor(browser,origin,{width:390,height:844});
  await fixtures(ctx,false);
  const url=origin+'/v51/agent/?who=heart&mode=light';
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.goto(url);await open(p);await next(p);await step(p,2);await next(p);await step(p,4);await next(p);await step(p,5);
  assert.equal(await p.locator('#learn .lnGo').getAttribute('aria-label'),'이어서 보기');
  await p.waitForTimeout(3200);assert.equal(await p.locator('#job').innerText(),'');assert.equal(await p.locator('#act .vd').count(),0);await step(p,5);
  assert.equal(await p.locator('#mic').isVisible(),false);
  await p.keyboard.press('Escape');assert.equal(await p.locator('#learn').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});await open(p);await p.goBack();
  assert.equal(await p.locator('#learn').count(),0);
  await p.goto(url);await open(p);
  await p.reload();await until(p,()=>!!document.querySelector('#guide'));
  assert.equal(await p.locator('#learn').count(),0);
  await p.locator('#guide').click();await p.locator('#learn .lnMean').waitFor();
  await p.locator('#learn .lnX').click();assert.equal(await p.locator('#learn').count(),0);
  await p.locator('#guide').click();await p.locator('#learn .lnMean').waitFor();
  await p.getByRole('button',{name:'다른 메뉴 고르기',exact:true}).click();
  await p.locator('#learnPick').waitFor();await p.locator('#learnPick .x').click();
  assert.equal(await p.locator('#learnPick').count(),0);
  await p.goto(origin+'/v51/agent/index.html?who=heart&mode=light');
  const direct=p.url();await open(p);assert.equal(p.url(),direct);
  await p.locator('#learn .lnBar button[aria-label="닫기"]').click();
  assert.equal(await p.locator('#learn').count(),0);
  await p.evaluate(()=>{localStorage.setItem('lt72.learn.auto','[]');localStorage.setItem('lt72.how.all','0');});
  await ctx.addInitScript(()=>Object.defineProperty(navigator,'webdriver',{get:()=>false}));
  await p.emulateMedia({reducedMotion:'no-preference'});await p.goto(origin+'/v51/agent/');
  try { await step(p,5); } catch(e) { throw new Error('첫 안내 상태: '+JSON.stringify(await p.evaluate(()=>({webdriver:navigator.webdriver,auto:localStorage.getItem('lt72.learn.auto'),all:localStorage.getItem('lt72.how.all'),hidden:document.hidden,at:window.Learn51?.at,id:window.Learn51?.id,on:window.Learn51?.on,text:document.querySelector('#learn .lnBar b')?.textContent,reduce:matchMedia('(prefers-reduced-motion:reduce)').matches,lang:document.documentElement.lang,path:location.pathname,dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.id)})))+' / '+e.message); }
  assert.equal(await p.locator('#learn .lnGo').getAttribute('aria-label'),'이어서 보기');
  assert.equal(await p.locator('#job').innerText(),'');assert.equal(await p.locator('#act .vd').count(),0);
  await p.keyboard.press('Escape');assert.equal(await p.locator('#learn').count(),0);
  assert.deepEqual(errors,[]);await ctx.close();
});