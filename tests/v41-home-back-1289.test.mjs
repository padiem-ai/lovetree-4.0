import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {serve} from './helpers/screen-audit.mjs';
import {createTree,addMoment} from '../public/v41/domain.mjs';
import {testBackNavigation} from './helpers/history-assert.mjs';
import {probeInitScript,probeOverlap} from './helpers/view-probe.mjs';

const REQUIRE=process.env.LT_HOME_1289_REQUIRE==='1';
const SHOTS=process.env.LT_HOME_1289_SHOTS||'';
if(REQUIRE&&!existsSync(new URL('../dist/v41/home.html',import.meta.url)))throw Error('화면 빌드가 필요합니다');
function fakeTree(){
 const mk=(i)=>({subject:'사진 기록',title:'순간 '+i,note:'기록 '+i,emotion:'설렘',date:'2026-11-01',url:i===1?'https://www.youtube.com/watch?v=jNQXAC9IVRw':''});
 let tree=createTree(mk(1),'2026-11-01T00:00:00.000Z');
 for(let i=2;i<=4;i++)tree=addMoment(tree,mk(i),tree.moments[0].id,'2026-11-01T00:00:00.000Z');
 return tree;
}
async function createHarness(browser,base,width){
 const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
 const testTree=fakeTree();
 const workspace={revision:1,state:{version:1,trees:[testTree],prefs:{}},subject:'시험계정',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z'};
 await ctx.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==base)return route.abort();
  if(u.pathname==='/api/workspace')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace)});
  if(/^\/api\/trees\/[^/]+\/discover$/.test(u.pathname))return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"discover":true}'});
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'});
  return route.continue();
 });
 async function open(theme,{probe=false}={}){
  const page=await ctx.newPage();
  if(probe)await page.addInitScript({content:probeInitScript('home')});
  await page.addInitScript(({theme,treeId})=>{
   localStorage.setItem('lt41.theme',theme);
   },{theme,treeId:testTree.id});
  try{
   await page.goto(base+'/v41/?account=1#home',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>!!window.LT41?.trees?.length,null, {timeout:20000});
   if(probe)await page.waitForFunction(()=>document.querySelector('#view')?.contentWindow?.__ltViewProbe?.mounted===1,null,{timeout:15000});
   else await page.waitForFunction(()=>!!document.querySelector('#view')?.contentDocument?.getElementById('orbit')?.shadowRoot?.querySelector('.center .actions'),null,{timeout:15000});
   const view=await page.$('#view:not([hidden])');
   const frame=await view?.contentFrame();
   assert.ok(frame&&/\/v41\/home\.html/.test(frame.url()),'첫 화면 프레임');
   assert.equal(await frame.evaluate(()=>window.LTHomeHistory),undefined,'첫 화면 기록을 전역에 노출하지 않는다');
   return {page,frame};
  }catch(e){await page.close();throw e}
 }
 return {ctx,open,testTree};
}
async function screenshot(page,name){
 if(!SHOTS)return;
 mkdirSync(SHOTS,{recursive:true});
 await page.screenshot({path:path.join(SHOTS,name)});
}
test('#1289 첫 화면 방문 기록 및 복원',{skip:REQUIRE?false:'필수 화면 검사에서 실행',timeout:190000},async()=>{
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
 try{
  for(const width of [390,1440]){
   // 한 해상도의 로그인 흉내·트리·API 응답은 모든 동작과 두 테마가 공유한다.
   const {ctx,open}=await createHarness(browser,base,width);
   try{
    for(const theme of ['night','garden']){
     const label=width+'-'+theme;
     const cases=[
      async({page,frame})=>{
       await screenshot(page,label+'-before.png');
       await testBackNavigation(page,{frame,recorded:true,panels:['html[data-lt-home-panel="index"]'],action:()=>frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-do="moments"]')?.click())});
       await screenshot(page,label+'-index-back.png');
      },
      async({page,frame})=>{
       await testBackNavigation(page,{frame,recorded:true,panels:['html[data-lt-home-panel="viewer"]'],action:async()=>{
        await frame.locator('#orbit .recent-meta strong').click();
        await frame.waitForFunction(()=>document.documentElement.dataset.ltHomePanel==='viewer');
        await screenshot(page,label+'-viewer-open.png');
       }});
       await screenshot(page,label+'-viewer-back.png');
      },
      async({page,frame})=>{
       await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-do="moments"]')?.click());
       await frame.waitForFunction(()=>document.documentElement.dataset.ltHomePanel==='index');
       await testBackNavigation(page,{frame,recorded:true,panels:['html[data-lt-home-panel="index"]','html[data-lt-home-panel="detail"]'],action:async()=>{
        await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('dialog [data-next]')?.click());
        await frame.waitForFunction(()=>document.documentElement.dataset.ltHomePanel==='detail');
        await screenshot(page,label+'-detail-open.png');
       }});
       assert.equal(await frame.evaluate(()=>!!document.querySelector('#orbit')?.shadowRoot?.querySelector('dialog .index-list')),true,'뒤로 가면 순간 목록');
       await screenshot(page,label+'-detail-back.png');
      },
      async({page,frame})=>{
       await testBackNavigation(page,{frame,recorded:true,action:()=>frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-do="trees"]')?.click())});
      },
      async({page,frame})=>{
       await testBackNavigation(page,{frame,recorded:true,action:()=>frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-do="community"]')?.click())});
      }
     ];
     if(width===390&&theme==='night')cases.push(async({page,frame})=>{
      await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-do="moments"]')?.click());
      await frame.waitForFunction(()=>document.documentElement.dataset.ltHomePanel==='index');
      const prior=await frame.evaluate(()=>{
       const dlg=document.querySelector('#orbit').shadowRoot.querySelector('dialog');
       dlg.style.maxHeight='220px';const list=dlg.querySelector('.index-list');list.scrollTop=100;return list.scrollTop;
      });
      assert.ok(prior>0,'목록 내부 스크롤 재현');
      await testBackNavigation(page,{frame,recorded:true,panels:['html[data-lt-home-panel="index"]'],action:()=>frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('dialog [data-next]')?.click())});
      assert.equal(await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('dialog .index-list')?.scrollTop),prior,'직전 목록 스크롤 복원');
     });
     // 단순 옵션은 독립 페이지 하나에서 방문 기록 변화 0을 확인한다.
     const optionsCase=async({page,frame})=>{
      await testBackNavigation(page,{frame,recorded:false,action:async()=>{
       await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('[data-recent-head]')?.click());
       await frame.waitForFunction(()=>!!document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-menu[open]'));
      }});
      await frame.evaluate(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.recent-menu[open]')?.close());
      await testBackNavigation(page,{frame,recorded:false,action:()=>page.locator('#theme-toggle').click()});
     };
     const run=async fn=>{
      const start=performance.now();
      const {page,frame}=await open(theme);
      try{await fn({page,frame})}
      finally{await page.close()}
      return Math.round(performance.now()-start);
     };
     // 세 탭까지 동시 실행. 한 기록 검증에 다른 검증의 앞으로 가기 상태가 섞이지 않는다.
     for(let i=0;i<cases.length;i+=3)await Promise.all(cases.slice(i,i+3).map(run));
     await run(optionsCase);
    }
   }finally{await ctx.close()}
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
});

// #1375 1단계: 첫 화면에 '가짜 보기'를 끼워도 공용 동작(열기·담기·순간 추가·뒤로 가기)이 그대로 돈다 — 그리는 부분만 갈아 끼워지는지의 증명.
// 가짜 보기는 화면 코드를 고치지 않고 공용 등록·선택(view-registry)으로만 들어간다(tests/helpers/view-probe.mjs).
test('#1375 첫 화면 가짜 보기: 열기·담기·순간 추가·뒤로 가기, 390·1440 × 밤·정원, 겹침 0',{skip:REQUIRE?false:'필수 화면 검사에서 실행',timeout:190000},async()=>{
 const server=await serve(),base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,args:['--disable-gpu']});
 try{
  for(const width of [390,1440]){
   const {ctx,open,testTree}=await createHarness(browser,base,width);
   try{
    for(const theme of ['night','garden']){
     const label=width+'-'+theme,{page,frame}=await open(theme,{probe:true});
     try{
      await page.waitForFunction(()=>document.body.dataset.member==='in'&&window.LT41?.writable===true&&document.getElementById('stage-loading')?.hidden===true,null,{timeout:15000});
      // 첫 화면이 셸의 기록보다 먼저 뜨면 처음엔 빈 데이터로 붙고, 기록이 오면 공용 코드가 새 데이터로 layout을 부른다.
      await frame.waitForFunction(()=>!!window.__ltViewProbe?.first?.id,null,{timeout:15000});
      const probe=await frame.evaluate(()=>({...window.__ltViewProbe,orbit:!!document.getElementById('orbit')?.shadowRoot,theme:document.documentElement.dataset.theme||''}));
      assert.equal(probe.orbit,false,label+' 기본 보기(궤도)는 붙지 않는다');
      assert.deepEqual(probe.actions,['open','collect','add','back'],label+' 공용 동작 넷');
      assert.ok(probe.first?.id&&probe.first.treeId,label+' 순간 데이터를 받는다');
      assert.ok(probe.dataKeys.includes('trees')&&probe.dataKeys.includes('moments'),label+' 입력은 순간·트리 데이터');
      assert.deepEqual(await frame.evaluate(probeOverlap),{count:4,overlaps:0},label+' 겹침 0');
      await screenshot(page,'probe-'+label+'.png');
      // 뒤로 가기: 첫 화면 방문 기록 한 칸을 만들고 보기의 뒤로 가기로 되돌아온다.
      await frame.evaluate(()=>{window.__probePop=0;addEventListener('popstate',()=>{window.__probePop+=1;});history.pushState({ltProbe:true},'');});
      await frame.locator('[data-probe="back"]').click();
      await frame.waitForFunction(()=>window.__probePop===1,null,{timeout:5000});
      assert.match(page.url(),/#home$/,label+' 뒤로 가도 첫 화면');
      // 담기·순간 추가: 셸의 쓰기 창이 열린다.
      for(const action of ['collect','add']){
       await frame.locator(`[data-probe="${action}"]`).evaluate(el=>el.click());
       await page.waitForFunction(()=>document.getElementById('write-panel')?.open===true,null,{timeout:5000});
       await page.keyboard.press('Escape');
       await page.waitForFunction(()=>document.getElementById('write-panel')?.open!==true,null,{timeout:3000}).catch(()=>page.evaluate(()=>document.getElementById('write-panel')?.close()));
       await page.waitForFunction(()=>document.getElementById('write-panel')?.open!==true,null,{timeout:3000});
      }
      // 열기: 고른 순간의 기억책이 열린다.
      await frame.locator('[data-probe="open"]').evaluate(el=>el.click());
      await page.waitForFunction(id=>window.LT41?.momentId===id&&[...document.querySelectorAll('iframe')].some(f=>{try{return !f.hidden&&/track59-sketchbook\.html/.test(f.contentWindow.location.href)}catch{return false}}),probe.first.id,{timeout:15000});
      assert.equal(probe.first.treeId,testTree.id,label+' 연 순간의 트리');
     }finally{await page.close();}
    }
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});
