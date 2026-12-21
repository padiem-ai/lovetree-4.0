import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { JOURNEY_STORAGE_KEY } from '../public/v41/first-journey.mjs';
import { openShellState } from './helpers/shell-states.mjs';

const REQUIRED = process.env.LT_HOME_ADD_1349_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const moment = i => ({
  subject: '시험 트리', title: '시험 순간 ' + i, date: '2026-11-' + String(i).padStart(2,'0'),
  emotion: '설렘', note: '화면 누름 검증', url: ''
});
function workspace() {
  let tree=createTree(moment(1),'2026-11-01T00:00:00.000Z');
  for (let i=2;i<=4;i++) tree=addMoment(tree,moment(i),tree.moments[0].id, '2026-11-' + String(i).padStart(2,'0') + 'T00:00:00.000Z');
  return { revision:1,state:{version:1,trees:[tree],prefs:{displayName:'화면 검증'}} ,
    subject:'test-1349',writeSubjectBound:true,savedAt:'2026-11-25T00:00:00.000Z'};
}
function checkInput(hit,expected) {
  assert.equal(hit,expected, '포인터로 직접 누른 결과가 위 순간 추가 경로와 일치합니다.');
}
test('#1349 가운데 순간 추가: 390·1440 × 밤·정원 × 로그인·방문자에서 마우스·터치 입력', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
},async t=>{
  if (unavailable) return assert.fail(unavailable);
  const server=await serve({});
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({headless:true});
  try {
    for(const member of [false,true]) for(const width of [390,1440]) for(const theme of ['night','garden']) {
      for(const input of ['mouse','touch']) {
        const caseName=(member?'로그인':'방문자')+' '+width+' '+theme+' '+input;
        if(process.env.LT_HOME_1349_CASE && caseName!==process.env.LT_HOME_1349_CASE)continue;
        await t.test(caseName,async()=>{
          const context=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},hasTouch:input==='touch',isMobile:input==='touch',reducedMotion:'reduce'});
          try {
            await context.addInitScript(theme=>localStorage.setItem('lt41.theme',theme),theme);
            await context.route('**/*',async route=>{
              const u=new URL(route.request().url());
              if(u.pathname.includes('/auth/login')) return route.fulfill({status:200,contentType:'text/html',body:'<title>로그인</title><main>로그인 안내</main>'});
              if(u.origin!==base) return route.abort();
              if(u.pathname==='/api/workspace' && member) return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(workspace())});
              if(u.pathname.startsWith('/api/')) return route.fulfill({status:200,contentType:'application/json',body:'{"ok":true,"items":[]}'});
              return route.continue();
            });
            const page=await context.newPage();
            await page.goto(base+'/v41/'+(member?'?account=1':'')+'#home');
            if(member) {
              await page.waitForFunction(()=>!!window.LT41?.trees?.length);
            }
            // 누르기 전에 셸이 로그인 기록·쓰기 권한을 다 받고 무대 준비 가리개가 내려가기를 기다린다.
            // 이 신호가 없으면 단추가 보인 뒤 셸 상태가 바뀌며 프레임이 다시 그려질 수 있어 누름이 사라진다.
            if(member)await page.waitForFunction(()=>document.body.dataset.member==='in'&&window.LT41?.writable===true&&document.getElementById('stage-loading')?.hidden===true);
            const frame=page.frameLocator('#view');
            const button=member?frame.locator('.home-add-top'):frame.locator('.center .actions button').first();
            await button.waitFor({state:'visible',timeout:15000});
            const box=await button.boundingBox();
            assert.ok(box && box.width>=44 && box.height>=35,'가운데 버튼이 실제로 보입니다.');
            assert.equal(await button.evaluate(el=>{
              const rect=el.getBoundingClientRect(),root=el.getRootNode();
              return root.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)===el;
            }),true,'단추 중심에 다른 궤도·카드 층이 걸리지 않습니다.');
            // 프레임 안 단추를 눌러 누름 순간에 대상을 다시 찾는다. 좌표만 기억해 두면 다시 그리기 뒤 낡은 자리를 누를 수 있다.
            if(input==='mouse')await button.click();
            else await button.tap();
            if(member){
              await page.waitForFunction(()=>document.getElementById('write-panel')?.open===true,null,{timeout:4500});
              checkInput(await page.locator('#write-panel').evaluate(e=>e.open),true);
            }else{
              await page.waitForSelector('#toast .toast-action.lt-login-action',{timeout:5000});
              const prompt=await page.evaluate(()=>{
                const toast=document.getElementById('toast'),action=toast.querySelector('.toast-action');
                return {text:toast.innerText||'',action:action.textContent,href:action.getAttribute('href'),
                  next:action.dataset.ltLoginNext,height:Math.round(action.getBoundingClientRect().height),
                  here:location.pathname+location.hash};
              });
              assert.match(prompt.text,/로그인하면 이 기능을 사용할 수 있어요\./,'첫 순간 추가도 같은 로그인 안내를 띄운다');
              assert.equal(prompt.action,'로그인','안내에 로그인 단추가 있다');
              assert.equal(decodeURIComponent(new URL(prompt.href,'http://127.0.0.1').searchParams.get('next')),prompt.next,'단추가 지금 주소를 next에 담는다');
              assert.equal(prompt.next,prompt.here,'next는 보고 있던 주소다');
              assert.ok(prompt.height>=44,`로그인 단추 44px 이상: ${prompt.height}`);
              assert.doesNotMatch(page.url(),/\/auth\/login/,'안내를 거치지 않고 바로 이동하지 않는다');
            }
          }finally{await context.close();}
        });
      }
    }
  }finally{await browser.close();await new Promise(r=>server.close(r));}
});

async function serve1514(routes){
 // 환경값이 없으면 OS가 빈 포트를 준다(막힌 구간을 피한다). 환경값을 주면 그 번호부터 열 개를 차례로 시도한다.
 const basePort=Number(process.env.LT_TEST_PORT||0);
 if(!basePort)return serve(routes,{port:0});
 for(let port=basePort;port<basePort+10;port++){
  try{return await serve(routes,{port})}catch(error){if(error?.code!=='EADDRINUSE')throw error}
 }
 throw new Error(`${basePort}~${basePort+9} 포트가 모두 사용 중이다`);
}

function dateFixture(){
 let tree=createTree({subject:'날짜 시험',title:'날짜 시험',note:'',emotion:'설렘',date:'2026-11-10',url:''},'2026-11-10T00:00:00Z');
 tree.moments[0].title='첫 순간';
 tree=addMoment(tree,{title:'둘째 순간',note:'',emotion:'위로',date:'2026-11-09',url:''},tree.moments[0].id,'2026-11-10T00:00:01Z');
 tree.moments[1].keywords=['노래:같은 곡'];
 tree.moments[0].keywords=['노래:같은 곡'];
 tree.edges=[{kind:'parent',from:tree.moments[0].id,to:tree.moments[1].id,reason:''}];
 return tree;
}

function dateHost(path,tree){
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>날짜 시험</title></head><body data-member="in" data-tree-count="1"><script>window.LT41={source:'server',writable:true,owned:true,momentId:'m1',prefs:{dateStyle:'dot'},tree:${JSON.stringify(tree)},trees:[${JSON.stringify(tree)}]};</script><iframe id="screen" src="${path}" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
}

test('#1514 첫 화면 상세·트리·그래프가 날짜 설정 변경을 즉시 반영하고 저장 날짜는 바꾸지 않는다',{
 skip:!REQUIRED?'화면 전용 검사로 따로 실행합니다.':false,timeout:180000
},async()=>{
 if(unavailable)assert.fail(unavailable);
 const tree=dateFixture();
 const routes={
  '/date-home.html':dateHost('/v41/home.html',tree),
  '/date-tree.html':dateHost('/v41/views/track61-tree.html',tree),
  '/date-graph.html':dateHost('/v41/views/graph/track60-graph.html',tree)
 };
 const server=await serve1514(routes),base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true});
 try{
  for(const [name,path,selector,expected] of [
   ['home','/date-home.html','#mediaMetaHome','2026-11-09'],
   ['tree','/date-tree.html','#treeDetailNote','2026-11-10'],
   ['graph','/date-graph.html','#detailCard .d-date','2026-11-10']
  ]){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
   await ctx.addInitScript(()=>{try{localStorage.setItem('lt41.theme','night')}catch{}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e.message||e)));
   await page.goto(base+path,{waitUntil:'load'});
   const frame=page.frameLocator('#screen');
   const initial=name==='home'?'2026. 11. 09':'2026. 11. 10';
   if(name==='home'){
    await frame.locator('#orbit').evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await frame.locator('.recent-open').evaluate(el=>el.click());
    await frame.locator(selector).filter({hasText:initial}).waitFor();
   }else if(name==='tree'){
    await frame.locator('.ts-card').first().click();
    await frame.locator(selector).filter({hasText:initial}).waitFor();
   }else{
    await frame.locator('#gsvg g[data-moment]').first().click();
    await frame.locator(selector).filter({hasText:initial}).waitFor();
   }
   let activeFrame=frame;
   if(name==='home'){
    const child=await page.locator('#screen').elementHandle();
    const childFrame=await child.asElement().contentFrame();
    await childFrame.evaluate(()=>{window.__dateMarker='before';localStorage.setItem('lt41.dateStyle','dash')});
    await childFrame.evaluate(()=>postMessage({type:'lt41-date-style',value:'dash'},location.origin));
    await childFrame.waitForFunction(()=>window.__dateMarker===undefined,null,{timeout:15000});
    const reloadedFrame=await child.asElement().contentFrame();
    await reloadedFrame.waitForFunction(()=>!!document.getElementById('orbit')?.shadowRoot?.querySelector('.recent-open'),null,{timeout:15000});
    await reloadedFrame.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await reloadedFrame.locator('.recent-open').evaluate(el=>el.click());
    activeFrame=reloadedFrame;
   }else{
    await page.evaluate(()=>document.getElementById('screen').contentWindow.postMessage({type:'lt41-date-style',value:'dash'},location.origin));
   }
   await activeFrame.locator(selector).filter({hasText:expected}).waitFor({timeout:10000});
   const expectedLong=name==='home'?'11월 9일':'11월 10일';
   if(name==='home'){
    const child=await page.locator('#screen').elementHandle();
    const current=await child.asElement().contentFrame();
    await current.evaluate(()=>{window.__dateMarker='before-long';localStorage.setItem('lt41.dateStyle','long')});
    await current.evaluate(()=>postMessage({type:'lt41-date-style',value:'long'},location.origin));
    await current.waitForFunction(()=>window.__dateMarker===undefined,null,{timeout:15000});
    const reloadedFrame=await child.asElement().contentFrame();
    await reloadedFrame.waitForFunction(()=>!!document.getElementById('orbit')?.shadowRoot?.querySelector('.recent-open'),null,{timeout:15000});
    await reloadedFrame.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await reloadedFrame.locator('.recent-open').evaluate(el=>el.click());
    activeFrame=reloadedFrame;
   }else{
    await page.evaluate(()=>document.getElementById('screen').contentWindow.postMessage({type:'lt41-date-style',value:'long'},location.origin));
   }
   await activeFrame.locator(selector).filter({hasText:expectedLong}).waitFor({timeout:10000});
   assert.equal(await page.evaluate(()=>window.LT41.tree.moments[0].date),'2026-11-10','저장된 날짜는 그대로다');
   assert.deepEqual(errors,[],`${name}: 화면 오류 없음`);
   await ctx.close();
  }
 }finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});

function touchTree(){
 let tree=createTree({subject:'터치 시험',title:'터치 시험',note:'',emotion:'설렘',date:'2026-11-10',url:''},'2026-11-10T00:00:00Z');
 tree.moments[0].title='첫 순간';
 tree=addMoment(tree,{title:'둘째 순간',note:'',emotion:'위로',date:'2026-11-09',url:''},tree.moments[0].id,'2026-11-10T00:00:01Z');
 tree.moments[0].keywords=['노래:같은 곡'];
 tree.moments[1].keywords=['노래:같은 곡'];
 tree.edges=[{kind:'parent',from:tree.moments[0].id,to:tree.moments[1].id,reason:''}];
 return tree;
}

function touchHost(path,tree){
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>터치 시험</title></head><body data-member="in" data-tree-count="1"><script>window.LT41={source:'server',writable:true,owned:true,momentId:'m1',prefs:{},tree:${JSON.stringify(tree)},trees:[${JSON.stringify(tree)}]};</script><iframe id="screen" src="${path}" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
}

async function hitMeasurement(frame,selector,expectedHeight){
 return frame.locator(selector).evaluate((el,{selector,expectedHeight})=>{
  const r=el.getBoundingClientRect(),before=getComputedStyle(el,'::before'),after=getComputedStyle(el,'::after');
  const px=v=>v&&v!=='auto'?parseFloat(v):0;
  const top=Math.min(px(before.top),px(after.top)),right=Math.min(px(before.right),px(after.right)),bottom=Math.min(px(before.bottom),px(after.bottom)),left=Math.min(px(before.left),px(after.left));
  const hit={left:r.left+left,right:r.right-right,top:r.top+top,bottom:r.bottom-bottom};
  const own=(x,y)=>{const node=el.getRootNode().elementFromPoint(x,y);return node===el||el.contains(node)};
  const cx=(hit.left+hit.right)/2,cy=(hit.top+hit.bottom)/2;
  return {
   selector,visible:{width:r.width,height:r.height},hit:{width:hit.right-hit.left,height:hit.bottom-hit.top},
   topOwn:own(cx,hit.top+.5),bottomOwn:own(cx,hit.bottom-.5),leftOwn:own(hit.left+1.5,cy),rightOwn:own(hit.right-1.5,cy),
   expectedHeight
  };
 },{selector,expectedHeight});
}

function assertHit(m,label){
 assert.equal(m.missing,undefined,`${label}: 대상 없음`);
 if(m.expectedHeight!=null)assert.ok(Math.abs(m.visible.height-m.expectedHeight)<.6,`${label}: 보이는 높이 ${m.visible.height}가 ${m.expectedHeight}에서 바뀌었다`);
 assert.ok(m.hit.width>=44&&m.hit.height>=44,`${label}: 히트박스 ${m.hit.width}x${m.hit.height}`);
 assert.ok(m.topOwn&&m.bottomOwn&&m.leftOwn&&m.rightOwn,`${label}: 히트박스 가장자리가 다른 요소에 잡힌다 ${JSON.stringify(m)}`);
 console.log(JSON.stringify({label,...m}));
}

test('#1514 궤도·첫 화면·책·지도·그래프 조작의 실제 누름 범위가 44px 이상이고 보이는 크기는 유지된다',{
 skip:!REQUIRED?'화면 전용 검사로 따로 실행합니다.':false,timeout:240000
},async()=>{
 if(unavailable)assert.fail(unavailable);
 const tree=touchTree();
 const routes={
  '/touch-home.html':touchHost('/v41/home.html',tree),
  '/touch-book.html':touchHost('/v41/views/track59-sketchbook.html',tree),
  '/touch-map.html':touchHost('/v41/views/track56-network.html',tree),
  '/touch-graph.html':touchHost('/v41/views/graph/track60-graph.html',tree)
 };
 const server=await serve1514(routes),base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [390,1440])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce',hasTouch:true,isMobile:true});
   await ctx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t);localStorage.removeItem('lt41.boardTheme')}catch{}},theme);
   const page=await ctx.newPage();
   await page.goto(base+'/touch-home.html',{waitUntil:'load'});
   let frame=page.frameLocator('#screen');
   await frame.locator('.center .actions [data-do="moments"]').click();
   await frame.locator('.indexFilter').first().waitFor();
   assertHit(await hitMeasurement(frame,'.indexFilter[data-tree-filter="all"]',45),`${width}/${theme} 궤도 목록 트리 칩`);
   await frame.locator('dialog.orbit-dialog .close[data-do="close"]').click();
   await frame.locator('.recent-open').evaluate(el=>el.click());
   await frame.locator('#mediaTreeChipHome').waitFor();
   assertHit(await hitMeasurement(frame,'#mediaTreeChipHome',44),`${width}/${theme} 첫 화면 트리 칩`);
   await ctx.close();

   const bookCtx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   await bookCtx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t)}catch{}},theme);
   const bookPage=await bookCtx.newPage();await bookPage.goto(base+'/touch-book.html',{waitUntil:'load'});
   const book=bookPage.frameLocator('#screen');
   await bookPage.waitForFunction(()=>!!document.getElementById('screen').contentWindow.__TRACK59__&&!!document.getElementById('screen').contentWindow.__BOOK_USABILITY__);
   assert.equal(await bookPage.evaluate(()=>document.getElementById('screen').contentWindow.LTBookTitle),undefined,'책 제목 도우미를 별도 전역에 노출하지 않는다');
   await bookPage.evaluate(id=>document.getElementById('screen').contentWindow.__TRACK59__.showDetail(id),tree.moments[0].id);
   await book.locator('#detailSide:not([hidden])').waitFor();
   assertHit(await hitMeasurement(book,'#detailSide .close',44),`${width}/${theme} 책 상세 닫기`);
   await bookCtx.close();

   const mapCtx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   await mapCtx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t);localStorage.removeItem('lt41.boardTheme')}catch{}},theme);
   const mapPage=await mapCtx.newPage();await mapPage.goto(base+'/touch-map.html',{waitUntil:'load'});
   const map=mapPage.frameLocator('#screen');
   await mapPage.waitForFunction(()=>!!document.getElementById('screen').contentWindow.__lt?.dots?.()?.length);
   await mapPage.evaluate(()=>{const frame=document.getElementById('screen').contentWindow;frame.__lt.selectMoment(frame.__lt.nodes[0],true)});
   await map.locator('#detail.open').waitFor();
   // 열린 클래스만으로는 이동 중인 상세 창이 화면 밖에 남을 수 있다.
   // 실제 닫기 손잡이의 화면 안 배치·이동 완료를 기다린 다음 원래 네 점 단언을 한다.
   await mapPage.waitForFunction(() => {
     const win = document.getElementById('screen')?.contentWindow;
     const panel = win?.document.getElementById('detail'), button = win?.document.getElementById('detailClose');
     if (!panel?.classList.contains('open') || !button) return false;
     const box = panel.getBoundingClientRect(), hit = button.getBoundingClientRect();
     const style = win.getComputedStyle(panel);
     const transform = style.transform === 'none' ? null : new win.DOMMatrixReadOnly(style.transform);
     return box.left >= -1 && box.right <= win.innerWidth + 1 &&
       hit.left >= 0 && hit.right <= win.innerWidth && hit.top >= 0 && hit.bottom <= win.innerHeight &&
       (!transform || (Math.abs(transform.m41) < .5 && Math.abs(transform.m42) < .5)) &&
       panel.getAnimations().every(animation => animation.playState !== 'running');
   }, null, { timeout: 10000 });
   assertHit(await hitMeasurement(map,'#detailClose',width===390?44:32),`${width}/${theme} 지도 상세 닫기`);
   if(width===1440)assertHit(await hitMeasurement(map,'#viewNet',36),`${width}/${theme} 지도 필터`);
   await mapCtx.close();

   const graphCtx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   await graphCtx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t)}catch{}},theme);
   const graphPage=await graphCtx.newPage();await graphPage.goto(base+'/touch-graph.html',{waitUntil:'load'});
   const graph=graphPage.frameLocator('#screen');
   await graph.locator('#gBadge').waitFor({state:'attached'});
   await graph.locator('#gsvg g[data-hub-key]').first().waitFor({state:'attached'});
   assertHit(await hitMeasurement(graph,'button.g-legend-item',30),`${width}/${theme} 그래프 범례`);
   await graph.locator('#gsvg g[data-moment]').first().click();
   await graph.locator('#detailCard .d-nav').waitFor();
   assertHit(await hitMeasurement(graph,'.d-nav button:first-child',null),`${width}/${theme} 그래프 이동`);
   await graphCtx.close();
  }
 }finally{
  await browser.close();
  await new Promise(resolve=>server.close(resolve));
 }
});

function titleFixture(){
 let tree=createTree({subject:'제목 시험',title:'내 첫 제목',note:'',emotion:'설렘',date:'2026-11-10',url:'https://youtu.be/AbC123xyZ_0',mediaMetadata:{title:'영상 제목',channel:'채널'}},'2026-11-10T00:00:00Z');
 tree.moments[0].mediaMetadata={title:'영상 제목',channel:'채널',source:'youtu.be'};
 tree=addMoment(tree,{title:'내 둘째 제목',note:'',emotion:'위로',date:'2026-11-11',url:'https://youtu.be/AbC123xyZ_0',mediaMetadata:{title:'둘째 영상 제목'}},tree.moments[0].id,'2026-11-11T00:00:00Z');
 tree.moments[1].mediaMetadata={title:'둘째 영상 제목',channel:'채널',source:'youtu.be'};
 tree.edges=[{kind:'parent',from:tree.moments[0].id,to:tree.moments[1].id,reason:''}];
 return tree;
}
function titleHost(path,tree,id){
 return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>제목 시험</title></head><body data-member="in" data-tree-count="1"><script>window.LT41={source:'server',writable:true,owned:true,momentId:'${id}',prefs:{titleDisplay:'both',dateStyle:'dot'},tree:${JSON.stringify(tree)},trees:[${JSON.stringify(tree)}]};</script><iframe id="screen" src="${path}" style="position:fixed;inset:0;width:100vw;height:100vh;border:0"></iframe></body></html>`;
}

test('#1540 첫 화면 상세·지도·트리·그래프가 제목 표시 설정을 즉시 반영하고 저장 제목은 바꾸지 않는다',{
 skip:!REQUIRED?'화면 전용 검사로 따로 실행합니다.':false,timeout:300000
},async()=>{
 if(unavailable)assert.fail(unavailable);
 const tree=titleFixture(),id=tree.moments[0].id;
 const routes={
  '/title-home.html':titleHost('/v41/home.html',tree,id),
  '/title-map.html':titleHost(`/v41/views/track56-network.html?open=${encodeURIComponent(id)}`,tree,id),
  '/title-tree.html':titleHost('/v41/views/track61-tree.html',tree,id),
  '/title-graph.html':titleHost('/v41/views/graph/track60-graph.html',tree,id)
 };
 const server=await serve1514(routes),base=`http://127.0.0.1:${server.address().port}`;
 const browser=await chromium.launch({headless:true});
 try{
  for(const [name,path,selector,mineTitle,videoTitle] of [
   ['home','/title-home.html','#mediaTitleHome','내 둘째 제목','둘째 영상 제목'],
   ['map','/title-map.html','#detailTitle','내 첫 제목','영상 제목'],
   ['tree','/title-tree.html','#treeDetailTitle','내 첫 제목','영상 제목'],
   ['graph','/title-graph.html','#detailCard h2','내 첫 제목','영상 제목']
  ]){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
   await ctx.addInitScript(()=>{try{localStorage.setItem('lt41.theme','night')}catch{}});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(String(e.message||e)));
   await page.goto(base+path,{waitUntil:'load'});
   let frame=page.frameLocator('#screen');
   let live=await page.locator('#screen').elementHandle().then(h=>h.asElement().contentFrame());
   if(name==='home'){
    await live.waitForFunction(()=>!!document.getElementById('orbit')?.shadowRoot?.querySelector('.recent-open'),null,{timeout:15000});
    await frame.locator('.recent-open').evaluate(el=>el.click());
   }else if(name==='tree'){
    await frame.locator('.ts-card').first().click();
   }else if(name==='graph'){
    await frame.locator('#gsvg g[data-moment]').first().evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true})));
   }else{
    await live.waitForFunction(()=>document.getElementById('detail')?.classList.contains('open'),null,{timeout:15000});
   }
   await frame.locator(selector).filter({hasText:mineTitle}).waitFor({timeout:15000});
   for(const [setting,expected] of [['video',videoTitle],['mine',mineTitle],['both',mineTitle]]){
    await page.evaluate(value=>{window.LT41.prefs={...window.LT41.prefs,titleDisplay:value}},setting);
    const child=await page.locator('#screen').elementHandle();
    const current=await child.asElement().contentFrame();
    await current.evaluate(value=>{try{localStorage.setItem('lt41.titleDisplay',value)}catch{}},setting);
    // #2049: 첫 화면은 제목 표시가 바뀌면 문서를 다시 연다(v41/home.js). 보내기 전에 지금 문서에 표지를 세우고,
    // 표지가 없는 새 문서가 다 열린 뒤에 잰다 — 다시 여는 응답이 늦으면 옛 문서에서 재다가 '실행 문맥이 사라짐'으로 떨어졌다(#2024).
    if(name==='home')await current.evaluate(()=>{window.__titleBefore=true;});
    if(name==='home')await current.evaluate(value=>postMessage({type:'lt41-title-display',value},location.origin),setting);
    else await page.evaluate(value=>document.getElementById('screen').contentWindow.postMessage({type:'lt41-title-display',value},location.origin),setting);
    if(name==='home'){
     await page.waitForFunction(()=>{const w=document.getElementById('screen')?.contentWindow;try{return !!w&&!w.__titleBefore&&w.document.readyState==='complete';}catch{return false;}},null,{timeout:15000});
     live=await child.asElement().contentFrame();
     await live.waitForFunction(()=>!!document.getElementById('orbit')?.shadowRoot?.querySelector('.recent-open'),null,{timeout:15000});
     await live.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     await live.locator('.recent-open').evaluate(el=>el.click());
     frame=page.frameLocator('#screen');
    }else live=current;
    await frame.locator(selector).filter({hasText:expected}).waitFor({timeout:15000});
   }
   assert.equal(await page.evaluate(()=>window.LT41.tree.moments[0].title),'내 첫 제목','저장된 제목은 그대로다');
   assert.deepEqual(errors,[],`${name}: 화면 오류 없음`);
   await ctx.close();
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});


// #1600: 열린 표시 직후부터 실제 닫기 누름 위치가 맞아야 한다.
test('#1600 넓은 보드·지도 상세 닫기: 움직임 줄이기에서 첫 순간 네 가장자리가 단추 자신이다',{
 skip:!REQUIRED?'화면 전용 검사로 따로 실행합니다.':false,timeout:180000
},async()=>{
 if(unavailable)assert.fail(unavailable);
 const tree=touchTree();
 const routes={
  '/close-map.html':touchHost('/v41/views/track56-network.html',tree),
  '/close-board.html':touchHost('/v41/views/track58-pinboard.html',tree)
 };
 const server=await serve1514(routes),base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1440,2560])for(const theme of ['night','garden'])for(const screen of ['map','board']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height:width===1440?900:1440},reducedMotion:'reduce'});
   try{
    await ctx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t);localStorage.removeItem('lt41.boardTheme')}catch{}},theme);
    await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==base)return r.abort();if(u.pathname.startsWith('/api/'))return r.fulfill({status:200,json:{ok:true,items:[]}});return r.continue()});
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base+'/close-'+screen+'.html',{waitUntil:'load'});
    const frame=await (await page.locator('#screen').elementHandle()).contentFrame();
    if(screen==='map')await frame.waitForFunction(()=>!!window.__lt?.dots?.()?.length);
    else await frame.waitForFunction(()=>typeof selectMoment==='function'&&document.querySelectorAll('#cardLayer .card').length===2);
    const m=await frame.evaluate(({screen,id})=>{
     const detail=document.getElementById('detail'),el=document.getElementById('detailClose');
     // 닫힌 자리부터 계산하고 열기와 누름 판정을 같은 실행 안에서 한다.
     const closed=!detail.classList.contains('open');
     const beforeOpen=detail.getBoundingClientRect().left;
     if(screen==='map')window.__lt.selectMoment(window.__lt.nodes[0],true);
     else selectMoment(id,true);
     const r=el.getBoundingClientRect(),before=getComputedStyle(el,'::before'),after=getComputedStyle(el,'::after');
     const px=v=>v&&v!=='auto'?parseFloat(v):0;
     const hit={left:r.left+Math.min(px(before.left),px(after.left)),right:r.right-Math.min(px(before.right),px(after.right)),top:r.top+Math.min(px(before.top),px(after.top)),bottom:r.bottom-Math.min(px(before.bottom),px(after.bottom))};
     const cx=(hit.left+hit.right)/2,cy=(hit.top+hit.bottom)/2;
     const points=Object.fromEntries(Object.entries({top:[cx,hit.top+.5],bottom:[cx,hit.bottom-.5],left:[hit.left+1.5,cy],right:[hit.right-1.5,cy]}).map(([key,[x,y]])=>{
      const n=document.elementFromPoint(x,y);
      return [key,{x,y,own:n===el||el.contains(n),selector:n?(n.id?'#'+n.id:n.tagName.toLowerCase()+'.'+[...n.classList].join('.')):null}];
     }));
     return {closed,beforeOpen,open:detail.classList.contains('open'),transition:getComputedStyle(detail).transitionProperty,visible:{width:r.width,height:r.height},hit:{width:hit.right-hit.left,height:hit.bottom-hit.top},points};
    },{screen,id:tree.moments[0].id});
    const label=width+'/'+theme+'/'+screen;
    assert.ok(m.closed&&m.open,label+' 닫힌 자리에서 열기');
    assert.equal(m.transition,'none',label+' 움직임 줄이기에서 남는 전환 없음');
    assert.equal(m.visible.width,screen==='map'?32:44,label+' 보이는 너비');
    assertHit({selector:'#detailClose',visible:m.visible,hit:m.hit,expectedHeight:screen==='map'?32:44,topOwn:m.points.top.own,bottomOwn:m.points.bottom.own,leftOwn:m.points.left.own,rightOwn:m.points.right.own},label);
    assert.deepEqual(Object.values(m.points).map(p=>p.selector),Array(4).fill('#detailClose'),label+' 가장자리 선택자');
    const box=await page.locator('#screen').boundingBox();
    await page.mouse.click(box.x+m.points.left.x,box.y+m.points.left.y);
    await frame.locator('#detail:not(.open)').waitFor({state:'attached'});
    assert.deepEqual(errors,[],label+' 화면 오류 없음');
   }finally{await ctx.close();}
  }
 }finally{await browser.close();await new Promise(r=>server.close(r));}
});

// #1940 4번 첫 화면: 처음 기록을 읽다 실패하면 5초가 지나도 '느리게 불러오고 있어요'가 아니라 무엇이 안 됐는지와 '다시 시도'를 보인다.
// 느림(아직 오는 중)과 실패(못 받음)를 가른다. 다시 시도하면 서버 기록으로 열린다. 가짜 서버만 쓴다.
test('#1940 4번 첫 화면 처음 읽기 실패: 실패 문구와 다시 시도(44px 이상), 5초 뒤에도 "느리게 불러오고 있어요"로 바뀌지 않고, 누르면 기록으로 열린다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false, timeout: 240000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const rows = [];
  try {
    for (const [width, height, theme] of [[1440, 900, 'night'], [390, 844, 'garden']]) {
      const fail = { workspace: 500 };
      const { ctx, page, errors } = await openShellState(browser, base, { kind: 'member', screen: 'home', width, height, theme, fail });
      const label = `${width}×${height} ${theme}`;
      try {
        await page.waitForTimeout(5800); // 옛 '느림' 시계(5초)가 지난 뒤에도 실패로 남아야 한다
        const frame = page.frameLocator('#view');
        const m = await page.evaluate(() => {
          const root = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot;
          const box = (el) => { if (!el || el.hidden || !el.getClientRects().length) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
          const failed = root?.querySelector('.lt-home-failed');
          const retry = failed?.querySelector('button');
          const f = document.querySelector('#view').getBoundingClientRect();
          const off = (b) => b && { x: b.x + f.left, y: b.y + f.top, r: b.r + f.left, b: b.b + f.top, w: b.w, h: b.h };
          const slow = root?.querySelector('.lt-home-pending-retry');
          return { failed: !!box(failed), text: failed?.innerText.replace(/\s+/g, ' ') || '', retry: off(box(retry)), retryText: retry?.textContent.trim(), slowShown: !!box(slow), pendingShown: !!box(root?.querySelector('.lt-home-pending-indicator')),
            slowAnywhere: /느리게 불러오고 있어요/.test((root?.querySelector('.app')?.innerText || '') + (document.getElementById('stage-loading')?.hidden === false ? document.getElementById('stage-loading').innerText : '')), vw: innerWidth, vh: innerHeight };
        });
        rows.push({ label, ...m });
        assert.ok(m.failed, `${label}: 실패 안내가 보인다`);
        assert.match(m.text, /내 기록을 불러오지 못했어요/, `${label}: 무엇이 안 됐는지(${m.text})`);
        assert.equal(m.retryText, '다시 시도', `${label}: 다시 시도 단추`);
        assert.ok(m.retry.w >= 44 && m.retry.h >= 44, `${label}: 누름 영역 44×44 이상(${Math.round(m.retry.w)}×${Math.round(m.retry.h)})`);
        assert.ok(m.retry.x >= 0 && m.retry.r <= m.vw && m.retry.b <= m.vh, `${label}: 단추가 화면 안에 있다`);
        assert.equal(m.slowShown, false, `${label}: 실패인데 '느리게 불러오고 있어요 · 다시 시도'를 보이지 않는다`);
        assert.equal(m.pendingShown, false, `${label}: 불러오는 중 표시를 같이 두지 않는다`);
        assert.equal(m.slowAnywhere, false, `${label}: 어디에도 '느리게 불러오고 있어요'가 없다`);
        fail.workspace = 0;
        await frame.locator('.lt-home-failed button').click();
        await page.waitForFunction(() => window.LT41?.source === 'server', null, { timeout: 30000 });
        await page.waitForFunction(() => { const root = document.querySelector('#view')?.contentDocument?.querySelector('#orbit')?.shadowRoot; const f = root?.querySelector('.lt-home-failed'); return !f || f.hidden; }, null, { timeout: 20000 });
        assert.deepEqual(errors, [], `${label}: 화면 오류 없음`);
      } finally { await ctx.close(); }
    }
  } finally {
    console.log('#1940 4번 첫 화면 읽기 실패', JSON.stringify(rows));
    await browser.close();
    await new Promise((ok) => server.close(ok));
  }
});

// #1804 · #1803: 첫 순간 추가 흐름의 아래 줄·배치·단추·글자 기준.
const journeyVideo = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
const journeyDraft = { subject: '음악', step: 1, url: journeyVideo, note: '기억하고 싶은 첫 공연' };

// #1443 3단계: 둘러보기 카드는 방문하기로 가고, 옛 미리보기 창의 '내 기록 새로 시작'은 방문에서 할 수 있는 일이 아니라 없어졌다.
// 첫 여정은 '새 트리' 길(서재 ＋ 새 트리 등 안쪽 화면이 보내는 lt41-new-tree 메시지)로 연다 — 같은 openFirstJourney 를 탄다.
async function openNewTreeJourney(page) {
  await page.waitForFunction(() => document.getElementById('view')?.contentDocument?.readyState === 'complete', null, { timeout: 15000 });
  const frame = await (await page.locator('#view').elementHandle()).contentFrame();
  await frame.evaluate(() => parent.postMessage({ type: 'lt41-new-tree' }, location.origin));
}

async function openFirstJourneyFixture(browser, base, { width, height, theme, resume = false }) {
  const share = { ok: true, items: [{ shareId: 'journey-test-share-0001', title: '시험 공개 트리', subject: '음악', summary: '요약', createdAt: '2026-11-20T00:00:00Z', momentCount: 3, cover: { title: '첫 순간', type: 'photo', url: '' }, stats: { hearts: 0, favorites: 0, hearted: false, favored: false, reactions: {}, mine: [] } }], totalVisible: 1, groups: [], groupsAll: [], nextCursor: '' };
  const { ctx: context, page } = await openShellState(browser, base, { kind: 'member', screen: 'home', width, height, theme, /* #2255: 다시 온 손님으로 열어 첫 방문 안내의 카드 숨김 없이 잰다 */ returning: true });
  try {
    if (resume) {
      // #2255: 다시 온 손님 상태에서 카드가 뜨는 것까지 기다린다(첫 방문 억제·회원 적재 경주 없이).
      await page.locator('#updates-card').waitFor({ state: 'visible' });
      await page.evaluate(([key, draft]) => localStorage.setItem(key, JSON.stringify(draft)), [JOURNEY_STORAGE_KEY, journeyDraft]);
    }
    await context.route('**/api/community/shares**', r => r.fulfill({ status: 200, json: share }));
    await context.route('**/api/youtube/oembed**', r => r.fulfill({ status: 200, json: { title: '좋아하는 첫 무대', authorName: '시험 채널' } }));
    await openNewTreeJourney(page);
    await page.waitForFunction(() => document.querySelector('#view')?.contentDocument?.body?.dataset.step === '0');
    const frame = page.frameLocator('#view');
    if (resume) await frame.locator('#restore').waitFor({ state: 'visible' });
    return { context, page, frame };
  } catch (error) {
    await context.close();
    throw error;
  }
}

async function gotoFirstJourneyStep(page, step) {
  await page.evaluate(step => {
    document.getElementById('view').contentWindow.postMessage({ type: 'lt41-journey-goto', step }, location.origin);
  }, step);
  await page.waitForFunction(step => document.querySelector('#view')?.contentDocument?.body?.dataset.step === String(step), step);
}

test('#1804 #1803 첫 여정 화면: 아래 줄·스크롤 없이 보임·단추 44·작은 글자 0', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const read = async (page, frame) => ({
    shell: await page.evaluate(() => {
      const l = document.querySelector('.home-links'), r = l.getBoundingClientRect(), cs = getComputedStyle(l);
      return {
        left: r.left, gap: parseFloat(cs.columnGap),
        visible: [...l.children].filter(e => e.getBoundingClientRect().width > 0 && getComputedStyle(e).display !== 'none').length,
        viewport: innerHeight
      };
    }),
    inner: await frame.locator('body').evaluate(() => {
      const view = document.querySelector('#view');
      const f = view?.contentDocument || document;
      const rect = sel => { const e = f.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, w: r.width, h: r.height }; };
      const small = [], buttons = [];
      for (const e of f.querySelectorAll('button,a[href],[role=button]')) {
        const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
        buttons.push({ id: e.id || (e.className || '').toString().slice(0, 24), w: r.width, h: r.height });
      }
      for (const e of f.querySelectorAll('*')) {
        const r = e.getBoundingClientRect(), txt = (e.innerText || '').trim();
        if (!r.width || !r.height || !txt || e.children.length) continue;
        if (parseFloat(getComputedStyle(e).fontSize) < 12) small.push(txt.slice(0, 20));
      }
      return {
        grow: rect('.grow'), primary: rect('#primary'), preview: rect('#url-preview'),
        steps: [...f.querySelectorAll('#steps li')].map(e => e.getBoundingClientRect().height),
        buttons, small, frameH: f.documentElement.clientHeight,
        cardTitle: f.querySelector('.moment-card.first strong')?.textContent || '',
        growName: f.getElementById('grow-kicker')?.textContent || ''
      };
    })
  });
  try {
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { context, page, frame } = await openFirstJourneyFixture(browser, base, { width, height, theme });
      try {
        await gotoFirstJourneyStep(page, 1);
        await frame.locator('#url').fill(journeyVideo);
        if (width === 1440) await frame.locator('.moment-card.first strong').filter({ hasText: '좋아하는 첫 무대' }).waitFor();
        const m = await read(page, frame);
        assert.ok(m.shell.left >= 0, `${tag}: 아래 줄 left >= 0 (${m.shell.left})`);
        assert.equal(m.shell.gap, 10, `${tag}: 아래 줄 간격 10px`);
        assert.equal(m.shell.visible, width===1440?5:0, `${tag}: 아래 줄 링크 수 (${m.shell.visible})`);
        if (width === 1440) {
          assert.ok(m.inner.grow && m.inner.grow.bottom <= m.inner.frameH, `${tag}: 오른쪽 미리보기카드가 스크롤 없이 보임 ${JSON.stringify(m.inner.grow)}/${m.inner.frameH}`);
          assert.ok(m.inner.primary && m.inner.primary.bottom <= m.inner.frameH, `${tag}: 감정 남기기 단추가 스크롤 없이 보임 ${JSON.stringify(m.inner.primary)}/${m.inner.frameH}`);
          assert.ok(m.inner.preview && m.inner.preview.h <= 160, `${tag}: 왼쪽 확인 미리보기는 작은 한 줄 (${m.inner.preview.h})`);
          assert.ok(m.inner.cardTitle.includes('좋아하는 첫 무대'), `${tag}: oEmbed 영상 제목을 자동 제목으로 씀 (${m.inner.cardTitle})`);
          assert.ok(m.inner.growName.includes('미리보기'), `${tag}: 오른쪽 카드 이름이 실제 뜻에 맞음`);
        }
        assert.ok(m.inner.steps.every(h => h >= 44), `${tag}: 단계 칩 누름 영역 44px 이상`);
        assert.deepEqual(m.inner.buttons.filter(b => b.w < 44 || b.h < 44), [], `${tag}: 보이는 단추 44px 이상`);
        assert.deepEqual(m.inner.small, [], `${tag}: 12px 미만 글자 0개`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

test('#1819 첫 여정 흐름 00~04: 아래 줄은 보이는 내용과 겹치지 않고, 이어 쓰기 줄은 한 줄, 흐름 중 새 소식 알림은 숨김', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 900000
}, async () => {
  if (!REQUIRED) assert.fail('화면 전용 검사로 따로 실행합니다.');
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: true });
  const { openShellState } = await import('./helpers/shell-states.mjs');
  const share = { ok: true, items: [{ shareId: 'journey-test-share-0001', title: '시험 공개 트리', subject: '음악', summary: '요약', createdAt: '2026-11-20T00:00:00Z', momentCount: 3, cover: { title: '첫 순간', type: 'photo', url: '' }, stats: { hearts: 0, favorites: 0, hearted: false, favored: false, reactions: {}, mine: [] } }], totalVisible: 1, groups: [], groupsAll: [], nextCursor: '' };
  const DRAFT_KEY = 'lovetree.v41.first-journey';
  // 보이는 영역 = 프레임 안쪽 뷰포트(패딩·테두리 뺀 부분). 그 밖으로 스크롤된 내용은 세지 않는다.
  const measure = page => page.evaluate(() => {
    const lr = document.querySelector('.home-links').getBoundingClientRect();
    const fr = document.getElementById('view');
    const fb = fr.getBoundingClientRect(), fcs = getComputedStyle(fr), doc = fr.contentDocument;
    const ox = fb.left + (parseFloat(fcs.paddingLeft) || 0) + (parseFloat(fcs.borderLeftWidth) || 0);
    const oy = fb.top + (parseFloat(fcs.paddingTop) || 0) + (parseFloat(fcs.borderTopWidth) || 0);
    const vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
    const overlaps = [];
    for (const e of doc.body.querySelectorAll('*')) {
      const cs = getComputedStyle(e);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const control = /^(BUTTON|INPUT|TEXTAREA|SELECT|A)$/.test(e.tagName);
      if (!control && (e.children.length || !e.textContent.trim())) continue;
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      const x1 = Math.max(ox + r.left, 0), x2 = Math.min(ox + r.right, ox + vw);
      const y1 = Math.max(oy + r.top, oy), y2 = Math.min(oy + r.bottom, oy + vh);
      const ix = Math.min(x2, lr.right) - Math.max(x1, lr.left);
      const iy = Math.min(y2, lr.bottom) - Math.max(y1, lr.top);
      if (ix > 0 && iy > 0) overlaps.push((e.id ? '#' + e.id : e.tagName.toLowerCase()) + ':' + e.textContent.trim().slice(0, 14));
    }
    const upd = document.querySelector('.updates-card');
    const updatesVisible = !!upd && !upd.hidden && getComputedStyle(upd).display !== 'none' && upd.getBoundingClientRect().height > 0;
    const rs = doc.getElementById('restore');
    const restore = rs && !rs.hidden ? {
      text: doc.getElementById('restore-question').textContent,
      h: rs.getBoundingClientRect().height,
      pH: doc.querySelector('#restore p').getBoundingClientRect().height,
      tops: [...rs.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().top))
    } : null;
    return { overlaps, updatesVisible, restore };
  });
  try {
    for (const [width, height] of [[390, 844], [844, 390], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const tag = `${width}x${height}/${theme}`;
      const { ctx: context, page } = await openShellState(browser, base, { kind: 'member', screen: 'home', width, height, theme });
      try {
        await context.route('**/api/community/shares**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(share) }));
        await context.route('**/api/youtube/oembed**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ title: '좋아하는 첫 무대', authorName: '시험 채널' }) }));
        // 작성 중이던 초안을 남겨 두면 이어 쓰기 줄이 나타난다.
        await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ subject: '음악' })), DRAFT_KEY);
        await openNewTreeJourney(page);
        await page.waitForFunction(() => /first-journey\.html/.test(document.querySelector('#view')?.contentWindow?.location?.href || ''), null, { timeout: 15000 });
        await page.waitForFunction(() => !!document.querySelector('#view')?.contentDocument?.getElementById('steps'), null, { timeout: 15000 });
        await waitJourneyStep1349(page, 0);
        for (let step = 0; step <= 4; step++) {
          if (step > 0) {
            await page.evaluate(s => document.getElementById('view').contentWindow?.postMessage({ type: 'lt41-journey-goto', step: s }, location.origin), step);
            await waitJourneyStep1349(page, step);
          }
          const tag2 = `${tag} 단계${step}`;
          const m = await measure(page);
          assert.deepEqual(m.overlaps, [], `${tag2}: 아래 줄과 겹치는 보이는 내용`);
          assert.equal(m.updatesVisible, false, `${tag2}: 첫 여정 흐름 중 새 소식 알림 미표시`);
          if (step === 0) {
            assert.ok(m.restore, `${tag2}: 이어 쓰기 줄 표시`);
            assert.ok(m.restore.text.includes('작성 중이던 첫 순간이 있어요'), `${tag2}: 이어 쓰기 안내 글 (${m.restore.text})`);
            assert.ok(m.restore.pH <= 20, `${tag2}: 이어 쓰기 글 한 줄 (${m.restore.pH})`);
            assert.equal(new Set(m.restore.tops).size, 1, `${tag2}: 이어 쓰기 단추 한 줄 (${m.restore.tops})`);
            assert.ok(m.restore.h <= 84, `${tag2}: 이어 쓰기 줄 높이 84 이하 (${m.restore.h})`);
          }
        }
      } finally { await context.close(); }
    }
  } finally { await browser.close(); await new Promise(ok => server.close(ok)); }
});

// 첫 여정 안쪽 문서에서 단계가 그려지고(body[data-step], 0단계는 이어 쓰기 줄까지) 끝이 있는 전환 애니메이션이 끝날 때까지 기다린다(전: 0.6~0.8초 고정 대기, #1961).
function waitJourneyStep1349(page, step) {
  return page.waitForFunction(s => {
    const doc = document.getElementById('view')?.contentDocument;
    if (!doc?.body || doc.body.dataset.step !== String(s)) return false;
    if (s === 0 && (!doc.getElementById('restore') || doc.getElementById('restore').hidden)) return false;
    return !doc.getAnimations().some(a => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
  }, step, { timeout: 15000 });
}

async function measureJourneyLayout(page) {
  return page.evaluate(() => {
    const links = document.querySelector('.home-links');
    const footer = links.getBoundingClientRect();
    const view = document.getElementById('view');
    const frame = view.getBoundingClientRect();
    const inner = view.contentWindow;
    const doc = view.contentDocument;
    const style = getComputedStyle(view);
    const x = frame.left + view.clientLeft + parseFloat(style.paddingLeft);
    const y = frame.top + view.clientTop + parseFloat(style.paddingTop);
    const visible = selector => [...doc.querySelectorAll(selector)].filter(node => node.checkVisibility());
    const overlap = visible('#journey :is(input:not([type=hidden]), textarea, button, .grow, .moment-card)').map(node => {
      const box = node.getBoundingClientRect();
      const w = Math.max(0, Math.min(footer.right, x + inner.innerWidth, x + box.right) - Math.max(footer.left, x, x + box.left));
      const h = Math.max(0, Math.min(footer.bottom, y + inner.innerHeight, y + box.bottom) - Math.max(footer.top, y, y + box.top));
      return { element: node.id || node.className, area: Math.round(w * h) };
    }).sort((a, b) => b.area - a.area)[0];
    const button = doc.getElementById('primary').getBoundingClientRect();
    const title = doc.getElementById('restore-question');
    const titleBox = title.getBoundingClientRect();
    const resume = doc.getElementById('restore-yes').getBoundingClientRect();
    const fresh = doc.getElementById('restore-no').getBoundingClientRect();
    return {
      overlap, footerLeft: footer.left, footerRight: footer.right, footerWidth: innerWidth,
      frameBottom: y + inner.innerHeight, footerTop: footer.height?footer.top:innerHeight,
      links: [...links.children].filter(node => node.checkVisibility()).length,
      primaryTop: y + button.top, primaryBottom: y + button.bottom, frameTop: y,
      notice: document.getElementById('updates-card').checkVisibility(),
      restore: { text: title.textContent, width: titleBox.width, textWidth: title.scrollWidth,
        bottom: titleBox.bottom, resumeTop: resume.top, freshTop: fresh.top,
        font: parseFloat(inner.getComputedStyle(title).fontSize), height: titleBox.height }
    };
  });
}

test('#1804 #1803 첫 여정 다섯 단계에서 아래 줄과 본문이 겹치지 않는다', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 180_000
}, async t => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const [width, height] of [[1440, 900], [390, 844], [844, 390]]) for (const theme of ['night', 'garden']) {
      await t.test(`${width}×${height} ${theme}`, async () => {
        const { context, page, frame } = await openFirstJourneyFixture(browser, base, { width, height, theme, resume: true });
        try {
          const failures = [];
          const restore = (await measureJourneyLayout(page)).restore;
          if (!restore.text.includes('작성 중이던') || restore.width < 1 || restore.height < 1 || restore.font < 12) {
            failures.push({ restore });
          }
          if (width === 390 && (restore.width < restore.textWidth || restore.bottom > restore.resumeTop || restore.resumeTop !== restore.freshTop)) {
            failures.push({ phoneRestore: restore });
          }
          for (let step = 0; step <= 4; step++) {
            if (step !== 0) await gotoFirstJourneyStep(page, step);
            if (step === 1) {
              await frame.locator('#url').fill(journeyVideo);
              if (width === 1440) await frame.locator('body').evaluate(() => window.scrollTo(0, 0));
            }
            if (step === 2) await frame.locator('#reason').fill(journeyDraft.note);
            if (step === 3) await frame.locator('#next-url').fill('https://youtu.be/9bZkp7q19f0');
            const initial = await measureJourneyLayout(page);
            await frame.locator('#primary').scrollIntoViewIfNeeded();
            const end = await measureJourneyLayout(page);
            const maxOverlap = Math.max(initial.overlap.area, end.overlap.area);
            if (width === 1440 && step === 1 && initial.primaryBottom > initial.frameBottom + 1) {
              failures.push({ step, primaryBottomAtTop: initial.primaryBottom, frameBottom: initial.frameBottom });
            }
            t.diagnostic(JSON.stringify({ width, height, theme, step, maxOverlap, notice: initial.notice, ...(step === 0 ? { restore } : {}) }));
            if (maxOverlap || end.frameBottom > end.footerTop + 1 || end.primaryBottom > end.footerTop + 1 || end.primaryTop < end.frameTop - 1 ||
                end.footerLeft < 0 || end.footerRight > end.footerWidth || end.links !== (width===1440?5:0) || initial.notice || end.notice) {
              failures.push({ step, maxOverlap, primaryBottom: end.primaryBottom, frameBottom: end.frameBottom, footerTop: end.footerTop, notice: initial.notice });
            }
            if (step === 1) await frame.locator('#restore-yes').click();
          }
          assert.deepEqual(failures, [], '아래 줄은 본문과 분리되고 복원 안내는 읽히며 새 소식 카드는 숨겨진다');
        } finally {
          await context.close();
        }
      });
    }
  } finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
  }
});
