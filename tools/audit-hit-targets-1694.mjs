import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {serve} from '../tests/helpers/screen-audit.mjs';
import {createTree,addMoment} from '../public/v41/domain.mjs';

const phase=process.env.LT_1694_PHASE||'before';
const dir=process.env.LT_1694_CAPTURES||'';
const metricFile=process.env.LT_1694_METRICS||'';
if(dir)mkdirSync(dir,{recursive:true});
const sample={subject:'화면 시험',title:'첫 순간',date:'2026-11-28',emotion:'설렘',note:'시험용 가짜 기록',url:''};
let tree=createTree(sample,'2026-11-28T00:00:00Z');tree.moments[0].keywords=['가수:시험 가수'];
for(let i=1;i<6;i++){tree=addMoment(tree,{...sample,title:'추가 순간 '+i,date:'2026-11-'+String(28-i)},tree.moments[0].id,'2026-11-28T00:00:0'+i+'Z');tree.moments[i].keywords=i<=3?['가수:시험 가수']:['노래:시험 노래'];}
// 수정 전·후 사진이 같은 자료를 그리도록 ID를 고정한다(운영 자료는 쓰지 않음).
const firstMomentId=tree.moments[0].id;
tree.id='f0000000-0000-4000-8000-000000000169';
tree.moments.forEach((moment,i)=>{
  moment.id='f0000000-0000-4000-8000-'+String(i+1).padStart(12,'0');
  if(moment.parentId===firstMomentId)moment.parentId=tree.moments[0].id;
});
const paths={orbit:'#my/home',book:'#my/book',board:'#my/board',network:'#my/network',graph:'#my/graph'};
const frames={orbit:'/v41/home.html',book:'track59-sketchbook',board:'track58-pinboard',network:'track56-network',graph:'track60-graph'};
const server=await serve(),base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const results=[];

const audit=(scope)=>{
 const root=scope?document.querySelector(scope):document.querySelector('#orbit')?.shadowRoot||document;
 const filters={
   orbit:['.indexFilter','.indexTagChip','.indexTagPicked','.indexTagMore','#mediaTreeChipHome'],
   book:['#detailClose','#archiveClose','#viewerClose','#branchClose','.nav-pill button','.detail-actions button','.close','.ui-btn','#book-display-inline button','.lt-toolbar-more'],
   board:['.miniBtn','#detailActions .miniBtn','#leftPanel .filterSelect','#leftPanel .wideTool','#leftPanel .themeBtn','#leftPanel .styleMini','#leftPanel .collapseBtn','.modeSwitchBtn','#boardBgBtn','#fitBtn','#undoBtn','#cinemaBtn','.lt-toolbar-more'],
   network:['#detailClose','.detail .close','#helpBtn','.view-switch .pill','.mobile-ribbon button','.chip','.branch-options button','#overviewBtn','#netBgBtn','#mapPlayBtn','.lt-toolbar-more'],
   graph:['.g-legend-item','.d-nav button','.g-view-switch .pill','.d-list button','.d-fans-more','.g-shelf-hint']
 };
 const kind=document.documentElement.dataset.v41Screen|| (root!==document?'orbit':'unknown');
 const names=scope?['button','a[href]','select']:filters[kind]||[];
 const toRect=(r)=>({l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height});
 const parse=v=>Number.isFinite(Number.parseFloat(v))?Number.parseFloat(v):0;
 const rect=el=>{
  const q=toRect(el.getBoundingClientRect()),s=getComputedStyle(el),p=getComputedStyle(el,'::after');
  const active=p.content!=='none'&&p.content!=='normal'&&p.position==='absolute'&&p.pointerEvents!=='none';
  let h=q;
  if(active){
   const a={l:q.l+parse(p.left),t:q.t+parse(p.top),r:q.r-parse(p.right),b:q.b-parse(p.bottom)};
   if(a.r>a.l&&a.b>a.t)h={...a,w:a.r-a.l,h:a.b-a.t};
  }
  // 열린 모달 뒤에 가려진 버튼은 누를 수 있는 대상이 아니다(배경 버튼을 측정하지 않음).
  const openDialog=root.querySelector('dialog[open]');
  const visible=q.w>0.5&&q.h>0.5&&s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&q.l<innerWidth&&q.t<innerHeight&&q.r>0&&q.b>0&&!el.closest('[hidden], [inert]')&&!(openDialog&&!openDialog.contains(el));
  return {id:el.id?('#'+el.id):(el.tagName.toLowerCase()+'.'+[...el.classList].slice(0,2).join('.')),
    label:(el.textContent||el.getAttribute('aria-label')||'').replace(/\s+/g,' ').slice(0,48),
    visible,visual:q,hit:h,pseudo:active,
    realHit:(()=>{const cx=(q.l+q.r)/2,cy=(q.t+q.b)/2;
      const samples=[{x:cx,y:cy}];
      if(h.t<q.t-0.5)samples.push({x:cx,y:(q.t+h.t)/2});
      if(h.b>q.b+0.5)samples.push({x:cx,y:(q.b+h.b)/2});
      if(h.l<q.l-0.5)samples.push({x:(q.l+h.l)/2,y:cy});
      if(h.r>q.r+0.5)samples.push({x:(q.r+h.r)/2,y:cy});
      return samples.filter(p=>p.x>=0&&p.x<innerWidth&&p.y>=0&&p.y<innerHeight).map(p=>{
        const top=(root.elementFromPoint?.(p.x,p.y)||document.elementFromPoint(p.x,p.y));
        return {x:+p.x.toFixed(1),y:+p.y.toFixed(1),ok:top===el||el.contains(top),top:top?.id||top?.className||top?.tagName||''};
      });})(),
    parent:el.parentElement?.className||el.parentElement?.id||'',tag:el.tagName.toLowerCase()};
 };
 const found=[];
 for(const name of names)for(const el of root.querySelectorAll(name)){
   const item=rect(el);if(item.visible && !found.some(x=>x.id===item.id && x.visual.l===item.visual.l && x.visual.t===item.visual.t)){found.push({...item,selector:name});}
 }
 const short=[];
 for(const el of root.querySelectorAll('button, select, a[href]')){
   const item=rect(el);
   if(item.visible && (item.hit.w<43.5||item.hit.h<43.5))short.push(item);
 }
 const collisions=[];
 for(let i=0;i<found.length;i++)for(let j=i+1;j<found.length;j++){
   const a=found[i],b=found[j];
   if(a.parent!==b.parent||!a.parent)continue;
   const overlap=Math.max(0,Math.min(a.hit.r,b.hit.r)-Math.max(a.hit.l,b.hit.l))*Math.max(0,Math.min(a.hit.b,b.hit.b)-Math.max(a.hit.t,b.hit.t));
   if(overlap>0.1)collisions.push({a:a.id,b:b.id,area:+overlap.toFixed(1)});
 }
 return {kind,found,short,collisions,htmlWidth:document.documentElement.scrollWidth,viewWidth:document.documentElement.clientWidth};
};

try{
 for(const theme of ['night','garden'])for(const width of [390,1440])for(const kind of Object.keys(paths)){
   if(process.env.LT_1694_ONLY && process.env.LT_1694_ONLY!==kind)continue;
   const ctx=await browser.newContext({viewport:{width,height:width===390?844:900},reducedMotion:'reduce'});
   try{
     await ctx.addInitScript(t=>{try{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.updatesSeen','4.1.16')}catch{}},theme);
     await ctx.route('**/api/**',route=>route.fulfill({status:200,json:{ok:true,items:[]}}));
     await ctx.route('**/api/workspace**',route=>route.fulfill({status:200,json:{revision:1,subject:'test1694',writeSubjectBound:true,savedAt:'2026-11-28T00:00:00Z',state:{version:1,trees:[tree],prefs:{theme}}}}));
     const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.goto(base+'/v41/?account=1#shelf',{waitUntil:'load'});
     await page.waitForFunction(()=>window.LT41?.trees?.length===1,null,{timeout:15000});
     await page.evaluate(hash=>{location.hash=hash;},paths[kind]);
     const selector=frames[kind];
     // 셸이 화면을 교대하면 같은 URL이 숨은 프레임에도 잠시 남는다.
     const view=await page.waitForFunction(route=>{
       const frame=document.getElementById('view');
       const next=document.getElementById('view-next');
       const bookReady=!route.includes('track59-sketchbook')||
         (frame?.contentWindow?.__TRACK59__?.openPlayback&&(!next||(next.hidden&&next.contentWindow.location.href==='about:blank')));
       return frame && !frame.hidden && frame.getClientRects().length &&
         frame.contentDocument?.location.pathname.includes(route) && bookReady && frame;
     },selector,{timeout:8000});
     const frame=await view.asElement().contentFrame();
     await view.dispose();
     await frame.waitForLoadState('domcontentloaded');
     if(kind==='orbit'){
       const button=frame.locator('#orbit [data-do="moments"]').first();
       await button.waitFor({state:'visible',timeout:10000});
       await button.click();
       await frame.waitForFunction(()=>document.querySelector('#orbit')?.shadowRoot?.querySelector('.indexFilter')!==null,null,{timeout:10000});
     }
     if(kind==='graph'){
       await frame.locator('#gsvg g[data-moment]').first().waitFor({state:'attached',timeout:12000});
       await frame.waitForFunction(()=>document.fonts.status==='loaded');
       await frame.locator('#gsvg g[data-moment]').first().click({force:true});
     }
     if(kind==='book'){
       await frame.locator('#bookWrap').waitFor();
       // #1758: 합친 목차는 전체 창이다. 실제 열기 경로로 내용을 그린 뒤 누를 수 있는 상태를 잰다.
       await frame.evaluate(async()=>{
         const {applyViewAccessibility}=await import('/v41/view-a11y.mjs');
         applyViewAccessibility(document,window);
         await document.fonts.ready;
       });
       const button=frame.locator('#bookDisplayList');
       if(!(await button.isVisible()))await frame.locator('.lt-toolbar-more').click();
       await button.click({timeout:4000});
       await frame.waitForFunction(()=>{
         const panel=document.getElementById('archivePanel');
         return panel?.classList.contains('open')&&!panel.inert&&getComputedStyle(panel).opacity==='1'&&
           ['#archiveClose','#tocFlowBtn','#tocSpreadBtn'].every(selector=>{
             const el=panel.querySelector(selector);
             return el?.getClientRects().length>0&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility==='visible';
           });
       });
     }
     if(kind==='board'){
       const cards=frame.locator('#cardLayer .card');
       await cards.first().waitFor({state:'attached',timeout:15000});
       // 두 폭 모두 사용자가 누르는 전체 보기로 맞춘 뒤 상세를 연다.
       await frame.evaluate(()=>document.fonts.ready.then(()=>true));
       const toolbar=frame.locator('.lt-screen-toolbar');
       const menu=toolbar.locator('.lt-toolbar-menu');
       const more=toolbar.locator('.lt-toolbar-more');
       const fit=toolbar.locator('#fitBtn');
       if(await toolbar.locator('.lt-toolbar-menu[hidden] #fitBtn').count())await more.click({timeout:15000});
       await fit.click({timeout:15000});
       if(await menu.isVisible())await more.click({timeout:15000});
       const visibleCards=frame.locator('#cardLayer .card:visible');
       await visibleCards.first().waitFor({state:'visible',timeout:15000});
       await visibleCards.first().click();
       await frame.waitForFunction(()=>document.querySelector('#detail')?.classList.contains('open'),null,{timeout:15000});
     }
     if(kind==='network'){
       await frame.locator('#stage').waitFor();
       await frame.evaluate(()=>document.querySelector('#detail')?.classList.add('open'));
     }
     const record=async(state,scope)=>{
       const metric=await frame.evaluate(audit,scope);
       results.push({kind,width,theme,state,metric,errors});
       console.log('REAL_AUDIT_1694',JSON.stringify({kind,width,theme,state,
         candidates:metric.found.map(v=>({sel:v.selector,id:v.id,visual:[+v.visual.w.toFixed(1),+v.visual.h.toFixed(1)],hit:[+v.hit.w.toFixed(1),+v.hit.h.toFixed(1)],pseudo:v.pseudo})),
         small:metric.short.map(v=>({id:v.id,hit:[+v.hit.w.toFixed(1),+v.hit.h.toFixed(1)]})).slice(0,28),collisions:metric.collisions,errors}));
       if(dir)await page.screenshot({path:path.join(dir,phase+'-'+kind+'-'+width+'-'+theme+(state==='detail'?'-detail':'')+'.png'),animations:'disabled'});
     };
     await record(kind==='book'?'archive':'default');
     if(kind==='book'){
       // #1758: 목차와 상세를 동시에 열면 상세 단추가 가려진다. 각각 열린 상태를 검사한다.
       await frame.locator('#archiveClose').click({timeout:4000});
       await frame.waitForFunction(()=>{
         const archive=document.getElementById('archivePanel');
         return !archive.classList.contains('open')&&archive.inert&&!history.state?.ltBookOverlay;
       });
       await frame.evaluate(()=>{
         // showDetail은 이제 detailSide를 연다. 기존 상세 창의 버튼을 따로 검증한다.
         const detail=document.getElementById('detail');
         detail.classList.add('open');
         detail.inert=false;
       });
       await frame.waitForFunction(()=>{
         const detail=document.getElementById('detail');
         const archive=document.getElementById('archivePanel');
         return !archive.classList.contains('open')&&archive.inert&&
           detail.classList.contains('open')&&!detail.inert&&getComputedStyle(detail).transform==='none'&&
           ['#detailClose','#openViewerBtn','#detailIndexBtn'].every(selector=>{
             const el=detail.querySelector(selector);
             return el?.getClientRects().length>0&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility==='visible';
           });
       });
       await record('detail','#detail');
       await frame.locator('#detailClose').click({timeout:4000});
     }
   }finally{await ctx.close();}
 }
}finally{await browser.close();await new Promise(done=>server.close(done));}
if(metricFile)writeFileSync(metricFile,JSON.stringify(results,null,2)+'\n','utf8');
export const auditResults=results;
