import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {serve} from '../tests/helpers/screen-audit.mjs';
import {createTree,addMoment} from '../public/v41/domain.mjs';
import {clickToolbarTreeChoice} from '../tests/helpers/tree-picker-pr3.mjs';

const phase=process.env.LT_1674_PHASE||'before', capture=process.env.LT_1674_CAPTURE||'';
if(capture)mkdirSync(capture,{recursive:true});
const first={subject:'시험 트리',title:'첫 순간',date:'2026-11-28',emotion:'설렘',note:'가짜 화면 검사 기록',url:''};
let tree=createTree(first);
for(let i=0;i<3;i++)tree=addMoment(tree,{...first,title:'추가 순간 '+i},tree.moments[0].id);
const shares=Array.from({length:55},(_,i)=>({id:'share-'+String(54-i).padStart(20,'0'),treeId:tree.id,view:'book',status:'active',origin:'owner',createdAt:new Date(Date.UTC(2026,10,28,0,0,54-i)).toISOString(),discoverable:false}));
const server=await serve(), base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const results=[];
try{
 for(const theme of ['night','garden'])for(const [width,height] of [[390,844],[1440,900]]){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
  try{
   await ctx.addInitScript(t=>localStorage.setItem('lt41.theme',t),theme);
   await ctx.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!==base)return route.abort();
    const path=u.pathname,method=route.request().method();
    if(path==='/api/workspace')return route.fulfill({status:200,json:{revision:1,state:{version:1,trees:[tree],prefs:{theme}},subject:'entry-test',writeSubjectBound:true}});
    if(path==='/api/account')return route.fulfill({status:200,json:{ok:true,email:'audit@example.invalid',subject:'entry-test'}});
    if(path.endsWith('/visibility'))return route.fulfill({status:200,json:{visibility:'public'}});
    if(path.endsWith('/discover'))return route.fulfill({status:200,json:{discover:false}});
    if(path==='/api/shares'&&method==='GET')return route.fulfill({status:200,json:u.searchParams.has('cursor')?{shares:shares.slice(50),nextCursor:null}:{shares:shares.slice(0,50),nextCursor:'next-page'}});
    if(path==='/api/shares/preview')return route.fulfill({status:200,json:{preview:{previewToken:'x'.repeat(43),tree:{title:tree.title,moments:tree.moments},omittedPrivateMedia:0}}});
    if(path==='/api/shares'&&method==='POST')return route.fulfill({status:201,json:{share:{id:'share-created-000000000000',view:'book'}}});
    if(path.startsWith('/api/'))return route.fulfill({status:200,json:{ok:true,items:[]}});
    return route.continue();
   });
   const page=await ctx.newPage();
   await page.goto(base+'/v41/?account=1#shelf');
   await page.waitForFunction(()=>window.LT41?.trees?.length===1&&!document.querySelector('#account-avatar')?.hidden);
   await clickToolbarTreeChoice(page);
   await page.locator('[data-tree-action="manage"]').click();
   await page.locator('#tree-manager[open]').waitFor();
   const filename=String(width)+'-'+theme;
   const manager=page.locator('#tree-manager');
   await page.locator('#tree-manager .tree-fields').evaluate(e=>e.scrollTop=e.scrollHeight);
   if(capture)await page.screenshot({path:join(capture,phase+'-'+filename+'-manager.png'),animations:'disabled'});
   const link=page.locator('#tree-manager-share-link');
   const found=await link.count()===1;
   const dim=found?await link.evaluate(e=>({visible:e.getClientRects().length>0,height:e.getBoundingClientRect().height,text:e.textContent})):null;
   if(phase==='after'){
    assert.ok(found,'트리 관리 공개·비공개 아래에 공유 링크 입구');
    assert.ok(dim.height>=44,'공유 링크 단추 44px');
    await link.click();
    await page.locator('#share-panel[open]').waitFor();
    await page.locator('#share-list .share-item').first().waitFor();
    const preview=page.locator('#share-preview');await preview.click();await page.locator('#share-create:not([disabled])').waitFor();
    await page.locator('#share-create').click();
    await page.locator('#share-created:not([hidden])').waitFor();
    // #1671 병합 후, 관리 창 → 공유 링크 → 더 보기까지 같은 사용자 흐름에서 확인한다.
    const more=page.locator('#share-list button.share-more');
    await more.waitFor({state:'visible'});
    const firstRows=await page.locator('#share-list > .share-item').count();
    assert.equal(firstRows,50,'첫 목록에는 최신 공유 주소 50개');
    const moreHeight=await more.evaluate(el=>el.getBoundingClientRect().height);
    assert.ok(moreHeight>=44,'더 보기 단추 높이 44px 이상');
    await more.scrollIntoViewIfNeeded();
    if(capture)await page.screenshot({path:join(capture,phase+'-'+filename+'-more.png'),animations:'disabled'});
    await more.click();
    await page.waitForFunction(()=>document.querySelectorAll('#share-list > .share-item').length===55);
    const rows=await page.locator('#share-list > .share-item').count();
    const remainingMore=await page.locator('#share-list button.share-more').count();
    assert.equal(rows,55,'두 번에 걸쳐 55개 모두 보여야 한다');
    assert.equal(remainingMore,0,'마지막 페이지에는 더 보기 단추가 없어야 한다');
    const lastActions=page.locator('#share-list > .share-item').last().locator('button');
    assert.deepEqual(await lastActions.allTextContents(),['복사','공유 취소'],'오래된 주소도 관리할 수 있어야 한다');
    if(capture){await page.locator('#share-panel').evaluate(e=>e.scrollTop=e.scrollHeight);await page.screenshot({path:join(capture,phase+'-'+filename+'-expanded.png'),animations:'disabled'});}
    results.push({width,theme,found,dim,open:true,created:true,firstRows,rows,remainingMore,moreHeight});
   }else{results.push({width,theme,found,dim});}
  }finally{await ctx.close();}
 }
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
for(const r of results)console.log('ENTRY_AUDIT',JSON.stringify({phase,...r}));
if(phase==='after')assert.equal(results.length,4);
else assert.ok(results.every(r=>r.found),'고치기 전에는 트리 관리 창의 공유 링크 입구가 없어 실패해야 한다');
