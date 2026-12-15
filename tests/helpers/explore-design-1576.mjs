import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {serve} from './screen-audit.mjs';

const REQUIRE=process.env.LT1576_REQUIRE==='1';
let chromium,unavailable=null;
try{({chromium}=await import('playwright'));if(!existsSync(chromium.executablePath()))unavailable='Chromium 없음';}catch{unavailable='Playwright 없음';}
if(REQUIRE&&unavailable)throw Error(unavailable);
const full=process.env.LT1576_FULL_GRID==='1';
const measureOnly=process.env.LT1576_MEASURE_ONLY==='1';
const output=process.env.LT1576_CAPTURE_DIR||'';
const sizes=full?[[390,844],[844,390],[1440,900],[2560,1440]]:[[844,390]];
const cards=Array.from({length:18},(_,i)=>({
 shareId:'mock-share-'+String(i+1).padStart(16,'0'),title:'공개 트리 '+(i+1),
 subject:'음악과 무대',summary:'서로 다른 순간을 천천히 살펴보세요. '.repeat(15),
 momentCount:8,aiTester:true,publicDisplayName:'시험 공개자',createdAt:'2026-11-20T00:00:00.000Z',
 cover:{title:'첫 순간',type:'photo',url:''},
 stats:{hearts:3,favorites:1,hearted:false,favored:false,reactions:{heart:3},mine:[]}
}));
const moments=[{id:'mock-moment-1',videoId:'a1111111111',shareId:cards[0].shareId,treeTitle:'공개 트리 1',
 title:'첫 순간',date:'2026-11-20',emotion:'설렘',url:'https://www.youtube.com/shorts/a1111111111',
 thumbnail:'https://i.ytimg.com/vi/a1111111111/hqdefault.jpg',keywords:[]}];
const workspace={revision:1,subject:'test-1576',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z',
 state:{version:1,trees:[{id:'tree-1576',title:'시험 트리',subject:'시험 주제',moments:[],edges:[]}],
 prefs:{displayName:'화면 검증 계정'}}};
const respond=(r,x)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(x)});
const records=[];

test('#1576 둘러보기 목록·미리보기·순간 아이콘 크기', {skip:unavailable||undefined,timeout:600000},async()=>{
 if(unavailable)assert.fail(unavailable);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 const problems=[];
 try{
  if(output)await mkdir(output,{recursive:true});
  for(const [width,height] of sizes)for(const theme of ['night','garden'])for(const account of ['guest','member']){
   const key=width+'x'+height+'-'+theme+'-'+account;
   const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',locale:'ko-KR',timezoneId:'Asia/Seoul'});
   try{
    await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t)},theme);
    await ctx.route('**/*',route=>{
     const u=new URL(route.request().url());
     if(u.hostname==='www.youtube-nocookie.com'||u.hostname==='www.youtube.com')
      return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body style="margin:0;background:#333"></body>'});
     if(u.hostname==='i.ytimg.com')return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640"><rect width="360" height="640" fill="#526177"/></svg>'});
     if(u.origin!==base)return route.abort();
     if(u.pathname==='/api/workspace')return respond(route,workspace);
     if(u.pathname==='/api/community/shares')return respond(route,{ok:true,items:cards,totalVisible:cards.length,groups:[],groupsAll:[],nextCursor:''});
     if(u.pathname==='/api/public/moments')return respond(route,{items:moments,total:1,groups:[]});
     if(u.pathname.includes('/moments/')&&u.pathname.startsWith('/api/community/'))return respond(route,{hearts:3,comments:0,hearted:false,items:[]});
     if(u.pathname.startsWith('/api/'))return respond(route,{ok:true,items:[],trees:[],shares:[]});
     return route.continue();
    });
    const page=await ctx.newPage();
    await page.goto(base+'/v41/'+(account==='member'?'?account=1':'')+'#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor({timeout:20000});
    if(account==='member')await page.waitForFunction(()=>document.body.dataset.member==='in',null,{timeout:15000});
    const panel=page.locator('#community-panel');
    const scrollBefore=await panel.evaluate(e=>({
     windowY:window.scrollY,windowMax:document.scrollingElement.scrollHeight-document.scrollingElement.clientHeight,
     scrollY:e.scrollTop,max:e.scrollHeight-e.clientHeight,itemCount:e.querySelectorAll('.community-card').length
    }));
    await page.mouse.move(Math.round(width/2),Math.round(height/2));
    await page.mouse.wheel(0,9999);await page.waitForTimeout(130);
    const scrollAfter=await panel.evaluate(e=>{
     const last=[...e.querySelectorAll('.community-card')].at(-1).getBoundingClientRect(),p=e.getBoundingClientRect();
     return {scrollY:e.scrollTop,max:e.scrollHeight-e.clientHeight,
      lastBottom:Math.round(last.bottom*100)/100,panelBottom:Math.round(p.bottom*100)/100,
      reached:e.scrollHeight-e.clientHeight-e.scrollTop<=1};
    });
    if(output)await page.screenshot({path:join(output,key+'-g-bottom.png'),animations:'disabled'});
    if(!measureOnly&&(!scrollAfter.reached||scrollAfter.lastBottom>scrollAfter.panelBottom+2))
     problems.push(key+' 목록 스크롤 미도달 '+JSON.stringify(scrollAfter));
    await panel.evaluate(e=>e.scrollTop=0);
    // #1443 3단계: 트리 카드는 옛 미리보기 창 대신 방문하기로 들어간다 — 방문 화면이 열리고, 뒤로 가기 한 번에 둘러보기로 돌아온다.
    await page.locator('.community-card').first().click();
    const visitOpened=await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:7000}).then(()=>true).catch(()=>false);
    const entry=await page.evaluate(()=>({hash:location.hash,previewOpen:document.querySelector('#community-preview')?.open===true}));
    if(output)await page.screenshot({path:join(output,key+'-f-tree-open.png'),animations:'disabled'});
    if(!measureOnly&&(!visitOpened||entry.previewOpen))problems.push(key+' 트리 카드가 방문하기로 가지 않음 '+JSON.stringify(entry));
    await page.goBack();
    const returned=await page.waitForFunction(()=>/^#explore/.test(location.hash)&&document.getElementById('community-panel')?.open===true,null,{timeout:10000}).then(()=>true).catch(()=>false);
    if(!measureOnly&&!returned)problems.push(key+' 방문에서 뒤로 가기로 둘러보기에 돌아오지 않음');
    // #2543 보충: 휴대폰에서는 접은 단추 + 목록으로 순간 보기를 고른다.
    {const mob=page.locator('.community-mobile-tabs-button');if(await mob.isVisible()){await mob.click();await page.locator('.community-mobile-tabs-menu .community-sort-option[data-tab="moments"]').click();}else await page.locator('#community-tab-moments').click();}
    await page.locator('.moments-stage[data-lt-moments-id]').waitFor({timeout:16000});
    const rail=await page.evaluate(()=>{
     const buttons=[...document.querySelectorAll('#community-moments-panel .moments-rail-button')].filter(e=>{
      const s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&e.getBoundingClientRect().width>0;
     }).map(e=>{
      const box=e.getBoundingClientRect();
      const labels=[...e.querySelectorAll('.moments-rail-label,.moments-rail-count')].filter(x=>getComputedStyle(x).display!=='none');
      return {name:e.getAttribute('aria-label'),w:Math.round(box.width*100)/100,h:Math.round(box.height*100)/100,
       labels:labels.map(x=>({text:x.textContent,px:parseFloat(getComputedStyle(x).fontSize)}))};
     });
     return {buttons,below44:buttons.filter(e=>e.w<44||e.h<44).length,
      below12:buttons.flatMap(e=>e.labels).filter(x=>x.px<12).length};
    });
    if(output)await page.screenshot({path:join(output,key+'-e-moments.png'),animations:'disabled'});
    if(!measureOnly&&(rail.below44>0||rail.below12>0))problems.push(key+' 아이콘 미달 '+JSON.stringify(rail));
    records.push({key,width,height,theme,account,scroll:{before:scrollBefore,after:scrollAfter},
      entry:{visitOpened,returned,...entry},rail});
    console.log('MEASURE',JSON.stringify({key,scroll:scrollAfter.scrollY+'/'+scrollAfter.max,
      lastVisible:scrollAfter.lastBottom<=scrollAfter.panelBottom+2,
      visitOpened,returned,smallHit:rail.below44,smallText:rail.below12}));
   }finally{await ctx.close();}
  }
  if(output)await writeFile(join(output,'measurements.json'),JSON.stringify(records,null,2));
  if(!measureOnly)assert.deepEqual(problems,[],problems.join('\n'));
 }finally{
  await closeAll(()=>browser.close(),()=>closeServer(server));
 }
});

// D21: 방문에서 돌아올 때 위쪽 뼈대·그림이 늦게 자리 잡혀도 스크롤 자리가 원래대로 돌아온다.
test('#1576 D21 방문 복귀 스크롤은 늦은 높이 변화를 기다린 뒤 원래 자리에 선다', {skip:unavailable||undefined,timeout:180000},async()=>{
  if(unavailable)assert.fail(unavailable);
  const server2=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
  const base='http://127.0.0.1:'+server2.address().port;
  const browser2=await chromium.launch({headless:true});
  try{
   const ctx=await browser2.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce',locale:'ko-KR',timezoneId:'Asia/Seoul'});
   await ctx.route('**/*',async route=>{
    const u=new URL(route.request().url());
    if(u.hostname==='i.ytimg.com'){await new Promise(r=>setTimeout(r,1200));return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#526177"/></svg>'});}
    if(u.hostname==='www.youtube-nocookie.com'||u.hostname==='www.youtube.com')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body style="margin:0;background:#333"></body>'});
    if(u.origin!==base)return route.abort();
    if(u.pathname==='/api/workspace')return respond(route,workspace);
    if(u.pathname==='/api/community/stages/popular'){await new Promise(r=>setTimeout(r,5000));return respond(route,{ok:true,items:[]});}
    if(u.pathname==='/api/community/shares'){
      await new Promise(r=>setTimeout(r,200));
      if(u.searchParams.get('cursor')==='page2')return respond(route,{ok:true,items:cards.slice(12),totalVisible:cards.length,groups:[],groupsAll:[],nextCursor:''});
      return respond(route,{ok:true,items:cards.slice(0,12),totalVisible:cards.length,groups:[],groupsAll:[],nextCursor:'page2'});
    }
    if(u.pathname==='/api/public/moments')return respond(route,{items:moments,total:1,groups:[]});
    if(u.pathname.includes('/moments/')&&u.pathname.startsWith('/api/community/'))return respond(route,{hearts:3,comments:0,hearted:false,items:[]});
    if(u.pathname.startsWith('/api/'))return respond(route,{ok:true,items:[],trees:[],shares:[]});
    return route.continue();
   });
   const page=await ctx.newPage();
   await page.goto(base+'/v41/?account=1#explore',{waitUntil:'domcontentloaded'});
   await page.locator('.community-card').first().waitFor({timeout:20000});
   const visitAndReturn=async(target)=>{
     const saved=await page.evaluate(async(want)=>{
       const panel=document.getElementById('community-panel');
       panel.scrollTop=want;
       const pr=panel.getBoundingClientRect();
       const opener=[...panel.querySelectorAll('.community-card-open,button.community-card')].find(e=>{const r=e.getBoundingClientRect();return r.bottom>pr.top&&r.top<pr.bottom;});
       if(!opener)return{scrollTop:panel.scrollTop,clicked:false};
       const beforeClick=panel.scrollTop;
       opener.click();
       await new Promise(r=>setTimeout(r,30));
       history.back();
       return{scrollTop:beforeClick,clicked:true};
     },target);
     assert.equal(saved.clicked,true,'화면 안 카드가 있어야 한다');
     await page.waitForFunction(()=>/^#explore/.test(location.hash)&&document.getElementById('community-panel')?.open===true,null,{timeout:15000});
     await page.waitForTimeout(2600);
     const after=await page.evaluate(()=>document.getElementById('community-panel').scrollTop);
     assert.ok(Math.abs(after-saved.scrollTop)<=10,'방문 복귀 스크롤 '+saved.scrollTop+' → '+after);
     return after;
   };
   await visitAndReturn(400);
   await page.locator('#community-more').click();
   await page.waitForFunction(()=>document.querySelectorAll('.community-card').length>=18,null,{timeout:15000});
   await page.waitForTimeout(400);
   await visitAndReturn(900);
  }finally{
   await closeAll(()=>browser2.close(),()=>closeServer(server2));
  }
});

// D22: #2730 — 실제 포인터 클릭·늦은 썸네일·더 보기 덧붙임 뒤에도 원래 픽셀과 카드 위치를 함께 지킨다.
test('#2730 D22 방문 복귀는 두 깊이·두 폭에서 원래 카드와 화면 안 위치로 돌아온다', {skip:unavailable||undefined,timeout:180000},async()=>{
  if(unavailable)assert.fail(unavailable);
  const anchorCards=Array.from({length:42},(_,i)=>({
    ...cards[i%cards.length],shareId:'anchor-share-'+String(i+1).padStart(16,'0'),title:'복원 카드 '+(i+1),
    cover:{title:'첫 순간',type:'youtube',url:'https://www.youtube.com/watch?v=a1111111111',thumbnailUrl:'https://i.ytimg.com/vi/a1111111111/hqdefault.jpg'}
  }));
  const server3=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
  const base='http://127.0.0.1:'+server3.address().port;
  const browser3=await chromium.launch({headless:true});
  const measurements=[];
  try{
    if(output)await mkdir(output,{recursive:true});
    for(const [width,height] of [[1440,900],[390,844]]){
      const ctx=await browser3.newContext({viewport:{width,height},reducedMotion:'reduce',locale:'ko-KR',timezoneId:'Asia/Seoul'});
      try{
        await ctx.route('**/*',async route=>{
          const u=new URL(route.request().url());
          if(u.hostname==='i.ytimg.com'){await new Promise(r=>setTimeout(r,2300));return route.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="270"><rect width="480" height="270" fill="#526177"/></svg>'});}
          if(u.hostname==='www.youtube-nocookie.com'||u.hostname==='www.youtube.com')return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><body style="margin:0;background:#333"></body>'});
          if(u.origin!==base)return route.abort();
          if(u.pathname==='/api/workspace')return respond(route,workspace);
          if(u.pathname==='/api/community/stages/popular'){await new Promise(r=>setTimeout(r,5000));return respond(route,{ok:true,items:[]});}
          if(u.pathname==='/api/community/shares'){
            await new Promise(r=>setTimeout(r,200));
            const page=Number(u.searchParams.get('cursor')||1)-1,start=page*12;
            return respond(route,{ok:true,items:anchorCards.slice(start,start+12),totalVisible:anchorCards.length,groups:[],groupsAll:[],nextCursor:start+12<anchorCards.length?String(page+2):''});
          }
          if(u.pathname==='/api/public/moments')return respond(route,{items:[],total:0,groups:[]});
          if(u.pathname.includes('/moments/')&&u.pathname.startsWith('/api/community/'))return respond(route,{hearts:3,comments:0,hearted:false,items:[]});
          if(u.pathname.startsWith('/api/'))return respond(route,{ok:true,items:[],trees:[],shares:[]});
          return route.continue();
        });
        const page=await ctx.newPage();
        await page.goto(base+'/v41/?account=1#explore',{waitUntil:'domcontentloaded'});
        await page.locator('.community-card').first().waitFor({timeout:20000});
        for(let pageNumber=1;pageNumber<3;pageNumber++){
          await page.locator('#community-more').click();
          await page.waitForFunction(count=>document.querySelectorAll('.community-card').length>=count,(pageNumber+1)*12,{timeout:15000});
        }
        for(const target of [900,2000])for(let repeat=1;repeat<=3;repeat++){
          const before=await page.evaluate(want=>{
            const panel=document.getElementById('community-panel');panel.scrollTop=want;
            panel.querySelectorAll('[data-return-target]').forEach(card=>delete card.dataset.returnTarget);
            const bounds=panel.getBoundingClientRect();
            const opener=[...panel.querySelectorAll('.community-card-open,button.community-card')].find(element=>{const rect=element.getBoundingClientRect(),y=rect.top+rect.height/2;return y>=bounds.top+64&&y<=bounds.bottom-20;});
            if(!opener)return null;
            const card=opener.closest('.community-card');card.dataset.returnTarget='1';
            const rect=card.getBoundingClientRect();
            return {scrollTop:panel.scrollTop,shareId:card.dataset.shareId,cardTop:rect.top,x:rect.left+rect.width/2,y:rect.top+rect.height/2};
          },target);
          assert.ok(before,'화면 안에서 열 카드가 있다');
          await page.mouse.click(before.x,before.y);
          await page.waitForFunction(()=>location.hash.startsWith('#visit/'),null,{timeout:15000});
          await page.goBack();
          await page.waitForFunction(()=>/^#explore/.test(location.hash)&&document.getElementById('community-panel')?.open===true,null,{timeout:15000});
          await page.waitForTimeout(4500);
          const after=await page.evaluate(shareId=>{
            const panel=document.getElementById('community-panel'),card=panel.querySelector(`.community-card[data-share-id="${shareId}"]`);
            const loaded=[...panel.querySelectorAll('.community-cover-image')].filter(image=>image.getBoundingClientRect().width>0&&image.getBoundingClientRect().height>0&&image.naturalWidth>0).length;
            return {scrollTop:panel.scrollTop,cardTop:card?.getBoundingClientRect().top??null,loaded};
          },before.shareId);
          const scrollError=Math.abs(after.scrollTop-before.scrollTop),cardError=Math.abs(after.cardTop-before.cardTop);
          assert.ok(cardError<=8,`${width}px ${target} ${repeat}회 카드 상단: ${before.cardTop} → ${after.cardTop} (scrollTop ${before.scrollTop} → ${after.scrollTop}, 오차 ${scrollError})`);
          assert.ok(after.loaded>0,'늦게 받은 썸네일이 실제 그려졌다');
          measurements.push({width,target,repeat,before,after,scrollError,cardError});
          console.log('ANCHOR_2730',JSON.stringify(measurements.at(-1)));
        }
        if(output)await page.screenshot({path:join(output,'2730-anchor-'+width+'.png'),animations:'disabled'});
      }finally{await ctx.close();}
    }
    if(output)await writeFile(join(output,'2730-anchor-metrics.json'),JSON.stringify(measurements,null,2));
  }finally{
    await closeAll(()=>browser3.close(),()=>closeServer(server3));
  }
});