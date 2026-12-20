import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const ROOT=path.resolve(fileURLToPath(new URL('../public/v41/',import.meta.url)));
const shareId='s'.repeat(24);
const stamp='2026-12-05T00:00:00.000Z';
const source={
  id:shareId,subject:'가족',title:'기록 책',openView:'book',coverMomentId:'m1',createdAt:stamp,updatedAt:stamp,
  moments:[1,2,3].map(i=>({
    id:'m'+i,parentId:i===1?null:'m1',title:'순간 '+i,note:'',emotion:'기쁨',
    date:'2026-12-0'+i,url:'https://example.com/video/'+i,links:[],createdAt:stamp
  }))
};
const fakeHtml='<!doctype html><html lang="ko"><head><meta charset="utf-8"><link rel="stylesheet" href="/v41/shell.css"></head><body><header class="app-header"><div class="header-actions"><div class="account-slot"></div></div></header><iframe id="view"></iframe></body></html>';
async function serve(t) {
  const server=createServer(async(req,res)=>{
    const p=new URL(req.url,'http://localhost').pathname;
    if(p==='/v41/fixture.html'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'});res.end(fakeHtml);return;}
    const target=path.resolve(ROOT,'.'+p.slice(4));
    if(!target.startsWith(ROOT+path.sep)){res.writeHead(404);res.end();return;}
    try{const bytes=await readFile(target);res.writeHead(200,{'content-type':p.endsWith('.mjs')?'text/javascript; charset=utf-8':p.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});res.end(bytes);}
    catch{res.writeHead(404);res.end();}
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  // #2817: t.after는 등록 순서대로 돌아 서버 닫기가 브라우저 닫기보다 먼저다 — 남은 연결을 먼저 끊어
  // 서버 닫기가 브라우저의 연결을 기다리며 멈추지 않게 한다.
  t.after(()=>{server.closeAllConnections?.();return new Promise(resolve=>server.close(resolve));});
  return 'http://127.0.0.1:'+server.address().port;
}
let chromium;
try {({chromium}=await import('playwright'));}catch{}
// #2817: 브라우저 시작이 가끔 멈춘다. Playwright의 기본 launch 제한은 180초로 CI 단계 제한(2분)보다 길어
// 조용히 단계가 죽었다 — 20초로 끊고 한 번 다시 띄운다.
async function launchChromium(){
  let first=null;
  for(let attempt=0;attempt<2;attempt++){
    try{return await chromium.launch({headless:true,timeout:20000});}
    catch(error){first??=error;}
  }
  throw first;
}
// 브라우저 화면 전용 시험은 별도 화면 검사(CI 화면 잡)에서 실행한다 — REQUIRE 환경 값이 없으면 건너뛴다.
const skipSave='브라우저 화면 전용 시험은 별도 화면 검사에서 실행';
test('#1323 공개 방문 다섯 보기에서 담기 입구·기본 선택·저장 요청', {skip:process.env.LT_1323_REQUIRE!=='1'?skipSave:false}, async t=>{
  assert.ok(chromium,'브라우저 패키지가 필요합니다');
  const base=await serve(t);
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const context=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900}});
  t.after(()=>context.close());
  const page=await context.newPage();
  const writes=[];
  await page.route('**/api/**',route=>{
    const request=route.request(),url=new URL(request.url());
    if(url.pathname==='/api/public/shares/'+shareId)return route.fulfill({json:{tree:source,share:{id:shareId}}});
    if(url.pathname==='/api/workspace') {
      if(url.searchParams.has('tree'))return route.fulfill({json:{tree:source,revision:1,subject:'reader'}});
      return route.fulfill({json:{revision:1,subject:'reader',trees:[{id:'mine',title:'내 트리'}]}});
    }
    if(url.pathname==='/api/visits/'+shareId+'/tree/save'&&request.method()==='POST'){
      writes.push({url:url.pathname,body:request.postDataJSON(),key:request.headers()['idempotency-key']});
      return route.fulfill({json:{treeId:'saved',revision:2,copied:3,skipped:[]}});
    }
    return route.fulfill({status:404,json:{ok:false}});
  });
  await page.goto(base+'/v41/fixture.html');
  await page.evaluate(async id=>{
    window.LT41={visitReadOnly:true,shareId:id,momentId:'m2'};
    window.LT41_VISIT_READ_ONLY=true;
    const m=await import('/v41/visit-tree-save-ui.mjs');
    m.mountVisitTreeSave();
  },shareId);
  for(const view of ['shelf','tree','board','book','network']){
    await page.evaluate(view=>document.body.dataset.activeView=view,view);
    assert.equal(await page.locator('#visit-tree-save-actions button:visible').count(),2,view+' buttons');
  }
  await page.locator('button[data-community-action=visit-tree-save]').click();
  await page.locator('#visit-tree-save-dialog .visit-tree-save-moment').first().waitFor();
  const selected=await page.locator('#visit-tree-save-dialog .visit-tree-save-moment input:checked').count();
  assert.equal(selected,3);
  assert.equal(await page.locator('.visit-tree-save-select').inputValue(),'');
  await page.locator('.visit-tree-save-chronological').check();
  await page.locator('.visit-tree-save-submit').click();
  await page.locator('a.visit-tree-save-open').waitFor();
  assert.equal(writes.length,1);
  assert.deepEqual(writes[0].body.momentIds,['m1','m2','m3']);
  assert.equal(writes[0].body.order,'date');
  assert.equal(writes[0].body.treeId,undefined);
  assert.ok(writes[0].key);
  assert.match(await page.locator('a.visit-tree-save-open').getAttribute('href'),/#my\/shelf/);
  await page.locator('.visit-tree-save-close').click();
  await page.locator('button[data-community-action=visit-moment-save]').click();
  await page.locator('#visit-tree-save-dialog .visit-tree-save-moment').first().waitFor();
  assert.equal(await page.locator('#visit-tree-save-dialog .visit-tree-save-moment input:checked').count(),1);
  assert.equal(await page.locator('#visit-tree-save-dialog .visit-tree-save-moment input:checked').inputValue(),'m2');
  await page.locator('.visit-tree-save-close').click();
  await page.setViewportSize({width:390,height:844});
  for (const button of await page.locator('#visit-tree-save-actions button').all()) {
    const rect=await button.boundingBox();
    assert.ok(rect && rect.width>=44 && rect.height>=44 && rect.x>=0 && rect.x+rect.width<=390 && rect.y+rect.height<=844,'mobile action stays on screen');
  }
});
test('#1323 실제 공개 서재·트리·보드·책·지도에서 두 담기 입구 표시', {skip:process.env.LT_1323_REQUIRE!=='1'?skipSave:false}, async t=>{
  assert.ok(chromium);
  const {serve:serveApp}=await import('./helpers/screen-audit.mjs');
  const server=await serveApp({}, {port:0});
  t.after(()=>{server.closeAllConnections?.();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:1440,height:900},reducedMotion:'reduce'});
  t.after(()=>ctx.close());
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/api/public/visits/'+shareId)
      return route.fulfill({json:{ok:true,visit:{shareId,view:'book',entryMomentId:'m1',prefs:{}},tree:source,shelf:[]}});
    if(url.pathname==='/api/public/shares/'+shareId)
      return route.fulfill({json:{ok:true,share:{shareId,view:'book',entryMomentId:'m1'},tree:source}});
    if(url.pathname==='/api/community/shares')return route.fulfill({json:{
      ok:true,totalVisible:1,nextCursor:null,groups:[],groupsAll:[],
      items:[{shareId,title:'Example public tree',subject:'Family',momentCount:3,view:'book',
        createdAt:stamp,lastActivityAt:stamp,saveCount:4,
        cover:{momentId:'m1',title:'Moment 1',type:'link',thumbnailUrl:''},
        stats:{favorites:0,hearts:0,comments:0,hearted:false,favored:false,reactions:{},mine:[]}
      }]
    }});
    if(url.pathname.startsWith('/api/'))
      return route.fulfill({status:401,json:{error:{code:'unauthenticated'}}});
    return route.continue();
  });
  const page=await ctx.newPage();
  for(const view of ['shelf','tree','board','book','network']){
    await page.goto(origin+'/v41/#visit/'+shareId+'/'+view,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.LT41?.visitReadOnly===true && document.querySelector('#visit-tree-save-actions')?.hidden===false, null,{timeout:25000});
    const btns=page.locator('#visit-tree-save-actions button');
    assert.equal(await btns.count(),2,view+' action count');
    assert.equal(await btns.filter({hasText:'트리째 담기'}).isVisible(),true,view+' tree control');
    assert.equal(await btns.filter({hasText:'순간 하나 담기'}).isVisible(),true,view+' moment control');
    await btns.nth(1).click({timeout:5000});
    await page.locator('#visit-tree-save-dialog[open]').waitFor({timeout:5000});
    await page.locator('.visit-tree-save-close').click();
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto(origin+'/v41/#visit/'+shareId+'/book',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.querySelector('.visit-tree-save-actions')?.hasAttribute('data-book-fab')&&document.querySelector('.visit-tree-save-fab')?.getClientRects().length>0,null,{timeout:25000});
  const fab=page.locator('.visit-tree-save-fab');
  const fabBox=await fab.boundingBox();
  assert.ok(fabBox.width>=44&&fabBox.height>=44,'390 담기 단추 44px 이상');
  assert.ok(fabBox.x+fabBox.width<=390&&fabBox.y+fabBox.height<=844,'390 담기 단추는 화면 안');
  assert.equal(await fab.getAttribute('aria-label'),'담기');
  const overlap=await page.evaluate(()=>{
    const frame=document.querySelector('#view'),fr=frame.getBoundingClientRect(),doc=frame.contentDocument;
    const e=document.querySelector('.visit-tree-save-fab').getBoundingClientRect();
    return ['#nextBtn','#prevBtn','#pageLabel'].map(s=>doc.querySelector(s)?.getBoundingClientRect()).filter(Boolean)
      .filter(r=>e.left<r.right+fr.left&&r.left+fr.left<e.right&&e.top<r.bottom+fr.top&&r.top+fr.top<e.bottom).length;
  });
  assert.equal(overlap,0,'390 담기 단추와 쪽 넘김 줄이 겹치지 않음');
  await fab.click();
  assert.equal(await fab.getAttribute('aria-expanded'),'true');
  await page.locator('#visit-tree-save-actions button',{hasText:'트리째 담기'}).waitFor({timeout:5000});
  await page.keyboard.press('Escape');
  assert.equal(await fab.getAttribute('aria-expanded'),'false');
  assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('visit-tree-save-fab')),true,'Esc 뒤 초점 복귀');
  // 담기 단추는 휴대폰 세로에서만 보인다. 가로 844×390과 1440×900에서는 숨은 채여야 한다.
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(()=>document.querySelector('#visit-tree-save-actions')?.hidden===false,null,{timeout:25000});
  assert.equal(await page.locator('.visit-tree-save-fab').isVisible(),false,'844×390 담기 단추는 숨는다');
  await page.setViewportSize({width:1440,height:900});
  await page.waitForFunction(()=>document.querySelector('#visit-tree-save-actions')?.hidden===false,null,{timeout:25000});
  assert.equal(await page.locator('.visit-tree-save-fab').isVisible(),false,'1440×900 담기 단추는 숨는다');
  await page.locator('#community-menu').click();
  await page.locator('[data-count-kind="save"]').first().waitFor({timeout:15000});
  const savedText=await page.locator('[data-count-kind="save"]').first().getAttribute('aria-label')||'';
  assert.match(savedText,/4/);
  assert.equal(savedText.includes('visitor-private'),false);
});
// #2856: 390 영어·한국어 방문 화면에서 담기 막대 두 단추의 글이 칸 안에 들어가고 서로 겹치지 않는다.
// 1280에서도 같은 규칙(영어 두 줄 허용·칸 밖 넘침 0)을 확인한다.
test('#2856 방문 담기 단추 글자가 칸 안에 들어가고 겹치지 않는다(390·1280, 영어·한국어)', {skip:process.env.LT_1323_REQUIRE!=='1'?skipSave:false, timeout:180000}, async t=>{
  assert.ok(chromium,'브라우저 패키지가 필요합니다');
  const {serve:serveApp}=await import('./helpers/screen-audit.mjs');
  const server=await serveApp({}, {port:0});
  t.after(()=>{server.closeAllConnections?.();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await launchChromium();
  t.after(()=>browser.close());
  for(const lang of ['en','ko']){
    for(const [width,height] of [[390,844],[1280,900]]){
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
      t.after(()=>ctx.close());
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/api/public/visits/'+shareId)
          return route.fulfill({json:{ok:true,visit:{shareId,view:'tree',entryMomentId:'m1',prefs:{}},tree:source,shelf:[]}});
        if(url.pathname==='/api/public/shares/'+shareId)
          return route.fulfill({json:{ok:true,share:{shareId,view:'tree',entryMomentId:'m1'},tree:source}});
        if(url.pathname==='/api/account')return route.fulfill({status:401,json:{ok:false}});
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{error:{code:'unauthenticated'}}});
        return route.continue();
      });
      const page=await ctx.newPage();
      await page.goto(origin+'/v41/?lang='+lang+'#visit/'+shareId+'/tree',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.LT41?.visitReadOnly===true&&document.querySelector('#visit-tree-save-actions')?.hidden===false,null,{timeout:25000});
      await page.waitForTimeout(400);
      const m=await page.evaluate(()=>{
        const bar=document.querySelector('#visit-tree-save-actions');
        const br=bar.getBoundingClientRect();
        const buttons=[...bar.querySelectorAll('.visit-tree-save-button')].map(btn=>{
          const r=btn.getBoundingClientRect();
          const cs=getComputedStyle(btn);
          const bl=parseFloat(cs.borderLeftWidth)||0,brd=parseFloat(cs.borderRightWidth)||0,bt=parseFloat(cs.borderTopWidth)||0,bb=parseFloat(cs.borderBottomWidth)||0;
          const range=document.createRange();range.selectNodeContents(btn);
          const lines=[...range.getClientRects()];
          const tr=range.getBoundingClientRect();
          return {
            text:btn.innerText.trim(),
            rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height},
            scroll:{sw:btn.scrollWidth,cw:btn.clientWidth,sh:btn.scrollHeight,ch:btn.clientHeight},
            lineCount:lines.length,
            fitX:tr.left>=r.left+bl-0.5&&tr.right<=r.right-brd+0.5,
            fitY:tr.top>=r.top+bt-0.5&&tr.bottom<=r.bottom-bb+0.5
          };
        });
        return {vw:innerWidth,vh:innerHeight,bar:{left:br.left,right:br.right,top:br.top,bottom:br.bottom},buttons};
      });
      const label=`${width} ${lang}`;
      assert.equal(m.buttons.length,2,label+' 담기 단추 두 개');
      assert.ok(m.bar.left>=-0.5&&m.bar.right<=m.vw+0.5&&m.bar.top>=-0.5&&m.bar.bottom<=m.vh+0.5,label+' 막대가 화면 안');
      for(const btn of m.buttons){
        assert.ok(btn.text.length>0,label+' 단추 글자 있음');
        assert.ok(btn.rect.left>=-0.5&&btn.rect.right<=m.vw+0.5&&btn.rect.top>=-0.5&&btn.rect.bottom<=m.vh+0.5,label+' '+btn.text+' 단추가 화면 안');
        assert.ok(btn.rect.height>=44,label+' '+btn.text+' 높이 44px 이상 ('+btn.rect.height+')');
        assert.equal(btn.fitX,true,label+' '+btn.text+' 글자가 단추 좌우 안에 들어감');
        assert.equal(btn.fitY,true,label+' '+btn.text+' 글자가 단추 위아래 안에 들어감');
        assert.ok(btn.lineCount>=1&&btn.lineCount<=2,label+' '+btn.text+' 글자 줄 수 1~2 ('+btn.lineCount+')');
        assert.ok(btn.scroll.sw<=btn.scroll.cw+1&&btn.scroll.sh<=btn.scroll.ch+1,label+' '+btn.text+' 넘친 글자 없음');
      }
      const [first,second]=m.buttons;
      assert.ok(first.rect.right<=second.rect.left+0.5,label+' 두 단추가 서로 겹치지 않음');
      assert.ok(first.rect.right<=second.rect.left-2,label+' 두 단추 사이 간격 유지');
    }
  }
});
// #2886: 배포(Cloudflare Pages)처럼 방문 책 주소가 .html 없는 주소로 308 되돌아가도
// 390 세로 방문 책은 담기 막대가 우하단 '담기' 단추 하나로 접혀 쪽 넘김 줄·한마디 줄을 덮지 않고,
// 1280은 막대 두 단추를 그대로 두되 프레임 바닥을 막대 위로 비운다(영어·한국어, 390·1280).
test('#2886 .html 없는 방문 책 주소에서도 390은 담기 단추 하나·1280은 막대 두 단추가 쪽 넘김 줄과 겹치지 않는다(영어·한국어)', {skip:process.env.LT_1323_REQUIRE!=='1'?skipSave:false, timeout:180000}, async t=>{
  assert.ok(chromium,'브라우저 패키지가 필요합니다');
  // 배포(Cloudflare Pages)처럼 views/track59-sketchbook.html → views/track59-sketchbook 로 진짜 308 을 보내는 정적 서버.
  const publicRoot=path.resolve(fileURLToPath(new URL('../public', import.meta.url)));
  const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
  const server=createServer(async(req,res)=>{
    const url=new URL(req.url||'/', 'http://127.0.0.1');
    if(url.pathname==='/v41/views/track59-sketchbook.html'){
      res.writeHead(308,{location:'/v41/views/track59-sketchbook'+url.search});res.end();return;
    }
    let p=decodeURIComponent(url.pathname);
    if(p==='/v41/views/track59-sketchbook')p='/v41/views/track59-sketchbook.html';
    else if(p.endsWith('/'))p+='index.html';
    const file=path.resolve(publicRoot,'.'+p);
    if(!file.startsWith(publicRoot+path.sep)){res.writeHead(404);res.end();return;}
    try{const body=await readFile(file);res.writeHead(200,{'content-type':mime[path.extname(p)]||'application/octet-stream'});res.end(body);}
    catch{res.writeHead(404);res.end('not found');}
  });
  await listenOnSafePort(server,'127.0.0.1',{port:0});
  t.after(()=>{server.closeAllConnections?.();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const measure=page=>page.evaluate(()=>{
    const frame=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
    const fr=frame.getBoundingClientRect();
    const padBottom=parseFloat(getComputedStyle(frame).paddingBottom)||0;
    const contentBottom=fr.bottom-padBottom;
    const bar=document.querySelector('.visit-tree-save-actions');
    const fab=document.querySelector('.visit-tree-save-fab');
    const rect=el=>{const r=el?.getBoundingClientRect();return r&&r.width&&r.height?{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}:null;};
    const barR=bar&&!bar.hidden&&bar.getClientRects().length?rect(bar):null;
    const fabR=fab&&fab.getClientRects().length?rect(fab):null;
    const doc=frame.contentDocument;
    const abs=el=>{const r=rect(el);return r?{left:r.left+fr.left,top:r.top+fr.top,right:r.right+fr.left,bottom:r.bottom+fr.top,width:r.width,height:r.height}:null;};
    const overlap=(a,b)=>a&&b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):-1;
    const rows={navPill:abs(doc.querySelector('.nav-pill')),prev:abs(doc.getElementById('prevBtn')),next:abs(doc.getElementById('nextBtn')),label:abs(doc.getElementById('pageLabel')),why:abs(doc.querySelector('.why-margin'))};
    const overlaps=box=>Object.fromEntries(Object.entries(rows).map(([name,row])=>[name,Math.round(overlap(box,row))]));
    return {
      vw:innerWidth,vh:innerHeight,framePath:frame.contentWindow.location.pathname,frame:rect(frame),contentBottom,
      safeBottom:document.documentElement.style.getPropertyValue('--lt-safe-bottom'),
      barData:bar?.hasAttribute('data-book-fab')||false,barOpen:bar?.hasAttribute('data-open')||false,bar:barR,
      fab:fabR,buttons:[...bar.querySelectorAll('.visit-tree-save-button')].map(b=>({text:b.innerText.trim(),rect:rect(b),sw:b.scrollWidth,cw:b.clientWidth,sh:b.scrollHeight,ch:b.clientHeight})),
      rowPresent:Object.fromEntries(Object.entries(rows).map(([name,row])=>[name,!!row])),
      ovBar:barR?overlaps(barR):null,ovFab:fabR?overlaps(fabR):null
    };
  });
  const waitBook=async page=>{
    await page.waitForFunction(()=>{
      if(window.LT41?.visitReadOnly!==true)return false;
      const bar=document.querySelector('#visit-tree-save-actions');
      if(!bar||bar.hidden)return false;
      const frame=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
      const doc=frame?.contentDocument;
      return !!(doc?.querySelector('.nav-pill')&&doc.querySelector('.moment'));
    },null,{timeout:30000});
    await page.waitForTimeout(500);
  };
  for(const lang of ['ko','en']){
    for(const [width,height] of [[390,844],[1280,900]]){
      const key=`${width} ${lang}`;
      const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce'});
      t.after(()=>ctx.close());
      await ctx.addInitScript(()=>{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41-book-view','single');localStorage.setItem('lt41.tips.firstTree','1');});
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname==='/api/public/visits/'+shareId)
          return route.fulfill({json:{ok:true,visit:{shareId,view:'book',entryMomentId:'m1',prefs:{}},tree:source,shelf:[]}});
        if(url.pathname==='/api/public/shares/'+shareId)
          return route.fulfill({json:{ok:true,share:{shareId,view:'book',entryMomentId:'m1'},tree:source}});
        if(url.pathname==='/api/account')return route.fulfill({status:401,json:{ok:false}});
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{error:{code:'unauthenticated'}}});
        return route.continue();
      });
      const page=await ctx.newPage();
      await page.goto(origin+'/v41/?lang='+lang+'#visit/'+shareId+'/book',{waitUntil:'domcontentloaded'});
      await waitBook(page);
      const frame=page.frames().find(f=>/\/views\/track59-sketchbook(?:\?|$)/.test(f.url()));
      assert.ok(frame,key+' 방문 책 프레임이 .html 없는 주소로 열린다');
      await frame.waitForFunction(()=>window.__TRACK59__?.getState().machineState==='IDLE',null,{timeout:15000}).catch(()=>{});
      try{
        await page.waitForFunction(({wide})=>{
          const fab=document.querySelector('.visit-tree-save-fab');
          if(fab&&fab.getClientRects().length)return true;
          const frame=document.querySelector('#view:not([hidden])');
          const bar=document.querySelector('.visit-tree-save-actions');
          return !wide&&!!(bar&&!bar.hidden&&bar.getClientRects().length&&(parseFloat(getComputedStyle(frame).paddingBottom)||0)>0);
        },{wide:width<=600},{timeout:15000});
      }catch{}
      const m=await measure(page);
      assert.match(m.framePath,/\/track59-sketchbook$/,key+' 프레임 주소에 .html 이 없다');
      assert.ok(!/\.html$/.test(m.framePath),key+' 배포 주소 모양 재현');
      if(width<=600){
        assert.equal(m.barData,true,key+' 390 담기 막대가 접힘 상태(data-book-fab)');
        assert.equal(m.bar,null,key+' 390 담기 막대 두 단추는 접혀 보이지 않는다');
        assert.ok(m.fab,key+' 390 담기 단추가 보인다');
        assert.ok(m.fab.width>=44&&m.fab.height>=44,key+' 담기 단추 44px 이상 '+m.fab.width+'×'+m.fab.height);
        assert.ok(m.fab.left>=0&&m.fab.top>=0&&m.fab.right<=m.vw&&m.fab.bottom<=m.vh,key+' 담기 단추가 화면 안');
        assert.equal(m.safeBottom,'0px',key+' 390 띠 없이 쪽 높이 그대로');
        for(const name of ['navPill','prev','next','label','why']) if(m.rowPresent[name]) assert.equal(m.ovFab[name],0,key+' 담기 단추×'+name+' 겹침 0');
        // 단추를 열면 두 담기 메뉴가 뜨고 글자가 칸 안에 들어간다(메뉴는 위에 펼침).
        await page.locator('.visit-tree-save-fab').click();
        const open=await measure(page);
        assert.equal(open.barOpen,true,key+' 담기 메뉴가 열린다');
        assert.ok(open.bar,key+' 열린 담기 메뉴 보임');
        assert.equal(open.buttons.length,2,key+' 담기 메뉴 두 단추');
        const expected=lang==='en'?['Save whole tree','Save one moment']:['트리째 담기','순간 하나 담기'];
        assert.deepEqual(open.buttons.map(b=>b.text),expected,key+' 담기 메뉴 글자');
        for(const b of open.buttons){
          assert.ok(b.rect.left>=0&&b.rect.right<=open.vw&&b.rect.top>=0&&b.rect.bottom<=open.vh,key+' '+b.text+' 메뉴가 화면 안');
          assert.ok(b.sw<=b.cw+1&&b.sh<=b.ch+1,key+' '+b.text+' 메뉴 글자가 칸 안');
        }
        await page.keyboard.press('Escape');
      }else{
        assert.equal(m.barData,false,key+' 1280 담기 막대는 그대로(data-book-fab 없음)');
        assert.equal(m.fab,null,key+' 1280 접힘 단추는 숨는다');
        assert.ok(m.bar,key+' 1280 담기 막대 두 단추가 보인다');
        assert.equal(m.buttons.length,2,key+' 1280 담기 단추 두 개');
        const expected=lang==='en'?['Save whole tree','Save one moment']:['트리째 담기','순간 하나 담기'];
        assert.deepEqual(m.buttons.map(b=>b.text),expected,key+' 1280 담기 단추 글자');
        for(const b of m.buttons){
          assert.ok(b.rect.left>=0&&b.rect.right<=m.vw&&b.rect.top>=0&&b.rect.bottom<=m.vh,key+' '+b.text+' 단추가 화면 안');
          assert.ok(b.sw<=b.cw+1&&b.sh<=b.ch+1,key+' '+b.text+' 단추 글자가 칸 안');
        }
        assert.ok(m.contentBottom<=m.bar.top+1,key+' 1280 프레임 바닥 '+m.contentBottom+' ≤ 막대 윗변 '+m.bar.top);
        for(const name of ['navPill','prev','next','label','why']) if(m.rowPresent[name]) assert.equal(m.ovBar[name],0,key+' 1280 막대×'+name+' 겹침 0');
      }
    }
  }
});
// #2910: 390 영어 방문 책에서 쪽을 넘기면 담기 동그라미가 위로 올라와 ▶ Continue 끝과 쪽 오른쪽 글자를 가렸다.
// 고친 뒤에는 1·2·3장 모두 담기 동그라미가 첫 장과 같은 자리(오른쪽 아래)에 있고 쪽 넘김 줄·▶ Continue·쪽 글자와 겹침 0이다.
const SHARE_2910='share2910aaaaaaaaaaaaaaaa';
const TITLES_2910=['살랑살랑 일본 시티팝 Japanese City Pop','[1981] Bread & Butter - Bread & Butter Party (Full Album)','[1981] Bread & Butter - Bread & Butter Party (Full Album)','CORTIS Official MV','261205 Fancam 직캠'];
const URLS_2910=['https://youtu.be/nQGCgeXCSvE','https://www.youtube.com/watch?v=ufV9v85uees','https://www.youtube.com/watch?v=ufV9v85uees','https://youtu.be/WXS-o57VJ5w','https://youtu.be/IAG-1NGqdLA'];
function tree2910() {
  return {
    id:'t2910',subject:'City Pop',title:'City Pop, 나의 순간들',openView:'book',coverMomentId:'',createdAt:stamp,updatedAt:stamp,
    moments:TITLES_2910.map((title,i)=>({
      id:'v'+(i+1),parentId:i===0?null:(i===4?'v4':'v1'),title,note:'',emotion:'설렘',date:'2026-11-1'+i,url:URLS_2910[i],links:[],
      keywords:[],mediaMetadata:null,createdAt:stamp
    }))
  };
}
const measure2910=page=>page.evaluate(()=>{
  const frame=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
  const fr=frame.getBoundingClientRect();
  const style=getComputedStyle(frame);
  // #2910: 셸의 안전 여백(감상 문패)만큼 프레임 내용이 아래에서 시작한다 — 프레임 안 좌표를 셸 좌표로 옮길 때 함께 더한다.
  const originX=fr.left+frame.clientLeft+(parseFloat(style.paddingLeft)||0);
  const originY=fr.top+frame.clientTop+(parseFloat(style.paddingTop)||0);
  const doc=frame.contentDocument;
  const fab=document.querySelector('.visit-tree-save-fab');
  const fabRaw=fab&&fab.getClientRects().length?fab.getBoundingClientRect():null;
  const fabBox=fabRaw?{left:fabRaw.left,top:fabRaw.top,right:fabRaw.right,bottom:fabRaw.bottom,width:fabRaw.width,height:fabRaw.height}:null;
  const box=el=>{const r=el?.getBoundingClientRect();return r&&r.width&&r.height?{left:r.left+originX,top:r.top+originY,right:r.right+originX,bottom:r.bottom+originY,width:r.width,height:r.height}:null;};
  const area=(a,b)=>a&&b?Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)):0;
  const pill=doc.querySelector('.nav-pill');
  const pillBox=box(pill);
  const cont=doc.querySelector('.nav-pill .lt-continue');
  const contBox=box(cont);
  const textEls=[...doc.querySelectorAll('.mobile-content *')].filter(el=>{
    if(!el.getClientRects().length||el.closest('svg'))return false;
    const s=doc.defaultView.getComputedStyle(el);
    if(s.visibility==='hidden'||s.display==='none')return false;
    return [...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  });
  return {
    page:doc.getElementById('pageLabel')?.textContent?.trim()||'',
    vw:innerWidth,vh:innerHeight,paddingTop:Math.round(parseFloat(style.paddingTop)||0),
    fab:fabBox,pill:pillBox,cont:contBox,contText:(cont?.textContent||'').trim(),
    ovPill:Math.round(area(fabBox,pillBox)),ovCont:Math.round(area(fabBox,contBox)),
    textHits:textEls.filter(el=>area(fabBox,box(el))>0).map(el=>(el.textContent||'').trim().slice(0,24))
  };
});
test('#2910 390 영어 방문 책 1·2·3장: 담기 동그라미가 첫 장과 같은 자리, 쪽 넘김 줄·Continue·쪽 글자와 겹침 0', {skip:process.env.LT_1323_REQUIRE!=='1'?skipSave:false, timeout:80000}, async t=>{
  assert.ok(chromium,'브라우저 패키지가 필요합니다');
  const {serve:serveApp}=await import('./helpers/screen-audit.mjs');
  const server=await serveApp({}, {port:0});
  t.after(()=>{server.closeAllConnections?.();return new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const tree=tree2910();
  const poster='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/></svg>';
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',locale:'en-US'});
  t.after(()=>ctx.close());
  await ctx.addInitScript(()=>{localStorage.setItem('lt41.theme','night');localStorage.setItem('lt41-book-view','single');});
  await ctx.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return /(^|\.)ytimg\.com$/.test(url.hostname)?route.fulfill({contentType:'image/svg+xml',body:poster}):route.abort();
    if(url.pathname==='/api/public/visits/'+SHARE_2910)
      return route.fulfill({json:{ok:true,visit:{shareId:SHARE_2910,view:'book',entryMomentId:'v1',momentCount:5,owner:{handle:'gardener-8364'},aiTester:false,omittedPrivateMedia:0,prefs:{theme:'night',dateStyle:'dot',titleDisplay:'both',bookDisplay:'book',shelfView:'carousel',treeChipOrder:[]}},tree,shelf:[],stats:{}}});
    if(url.pathname==='/api/public/shares/'+SHARE_2910)
      return route.fulfill({json:{ok:true,share:{shareId:SHARE_2910,view:'book',entryMomentId:'v1'},tree}});
    // #2910: 운영처럼 주인 아이디 옆에 '공개 트리 N개'가 붙어 감상 문패가 두 줄(118px)이 된다 — 첫 장 자리 계산의 전제다.
    if(url.pathname==='/api/community/shares'&&url.searchParams.get('owner')==='gardener-8364')
      return route.fulfill({json:{ok:true,owner:{handle:'gardener-8364',treeCount:1},items:[],totalVisible:0,nextCursor:null}});
    if(url.pathname==='/api/account')return route.fulfill({status:401,json:{ok:false}});
    if(url.pathname.startsWith('/api/'))return route.fulfill({status:401,json:{error:{code:'unauthenticated'}}});
    return route.continue();
  });
  const page=await ctx.newPage();
  await page.goto(origin+'/v41/?lang=en#visit/'+SHARE_2910+'/book',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>{
    if(window.LT41?.visitReadOnly!==true)return false;
    const fab=document.querySelector('.visit-tree-save-fab');
    if(!fab||!fab.getClientRects().length)return false;
    const frame=[...document.querySelectorAll('#view, #view-next')].find(f=>!f.hidden&&f.getClientRects().length>0);
    return !!(frame?.contentDocument?.querySelector('.nav-pill'));
  },null,{timeout:45000});
  const frame=page.frames().find(f=>/track59-sketchbook/.test(f.url()));
  assert.ok(frame,'방문 책 프레임');
  const idle=()=>frame.waitForFunction(()=>window.__TRACK59__?.getState?.().machineState==='IDLE',null,{timeout:15000}).catch(()=>{});
  await idle();
  await page.waitForTimeout(700);
  const rows=[];
  for(let i=1;i<=3;i++){
    const m=await measure2910(page);
    rows.push(m);
    assert.match(m.page,new RegExp('^0'+i+' /'),'영어 방문 책 '+i+'장이 열려 있다');
    assert.ok(m.fab&&m.fab.width>=44&&m.fab.height>=44,'390 담기 동그라미 44px 이상');
    assert.ok(m.fab.left>=0&&m.fab.top>=0&&m.fab.right<=m.vw&&m.fab.bottom<=m.vh,'390 담기 동그라미가 화면 안');
    assert.ok(m.cont&&/Continue/.test(m.contText),'쪽 넘김 줄(.nav-pill) 안에 ▶ Continue 단추가 보인다');
    assert.equal(m.ovPill,0,m.page+' 담기 동그라미×쪽 넘김 줄 겹침 0');
    assert.equal(m.ovCont,0,m.page+' 담기 동그라미×▶ Continue 겹침 0');
    assert.deepEqual(m.textHits,[],m.page+' 담기 동그라미×쪽 글자 겹침 0');
    if(i<3){
      await frame.locator('#nextBtn').click();
      await frame.waitForFunction(prev=>document.getElementById('pageLabel')?.textContent?.trim()!==prev,m.page,{timeout:15000});
      await idle();
      await page.waitForTimeout(800);
    }
  }
  for(const m of rows.slice(1)) assert.ok(Math.abs(m.fab.top-rows[0].fab.top)<=1,'2·3장 담기 동그라미가 첫 장과 같은 자리('+rows[0].fab.top+' vs '+m.fab.top+')');
  console.log('#2910 390 방문 책 담기 동그라미', JSON.stringify(rows.map(r=>({page:r.page,fab:Math.round(r.fab.top),pill:r.pill&&Math.round(r.pill.top),cont:r.cont&&Math.round(r.cont.top),pad:r.paddingTop,ovPill:r.ovPill,ovCont:r.ovCont,text:r.textHits.length}))));
});
