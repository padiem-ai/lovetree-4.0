import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';

import {serve} from './screen-audit.mjs';
import {installReplyRoutes, replyState, REPLY_TEXT, MOMENT_LIST_ID} from './replies-1846-mock.mjs';
import {exerciseReplies, expandReplies, hasText} from './replies-1846-flow.mjs';

const REQUIRE=process.env.LT_MOMENTS_1025_REQUIRE==='1';
let chromium,skipReason=null;
try{
 ({chromium}=await import('playwright'));
 if(!existsSync(chromium.executablePath()))skipReason='브라우저 실행 파일 없음';
}catch{skipReason='브라우저 모듈 없음';}
const CAPTURE=process.env.LT1846_CAPTURE_DIR||'';
// 회원으로 들어가야 쓰기(댓글·답글·삭제)가 열린다 — 화면 시험은 계정 기록을 이렇게 세운다.
const WORKSPACE={revision:1,subject:'test-1846',writeSubjectBound:true,savedAt:'2026-11-20T00:00:00.000Z',state:{version:1,trees:[{id:'tree-1846',title:'시험 트리',subject:'시험 주제',moments:[],edges:[]}],prefs:{}}};

// #1846 2단계: 트리 댓글·판의 순간 목록 댓글·쇼츠 댓글 창에서 답글 한 벌을 390·1440 × 밤·정원으로 확인한다.
test('#1846 2단계 답글 — 트리·판 순간·쇼츠 댓글 창에서 열기·쓰기·접기·새로고침·지운 부모(390·1440 × 밤·정원)', {skip:REQUIRE?false:(skipReason||undefined),timeout:300000}, async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
 const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 if(CAPTURE)await mkdir(CAPTURE,{recursive:true});
 try{
  for(const [width,height] of [[390,844],[1440,900]])for(const theme of ['night','garden']){
   const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width,height},reducedMotion:'reduce',hasTouch:width<=780,isMobile:width<=780});
   try{
    await ctx.addInitScript(t=>{localStorage.setItem('lt41.theme',t);localStorage.setItem('lt41.headerAuthHint.v1','in');},theme);
    const state=replyState();
    await installReplyRoutes(ctx,base,state);
    await ctx.route('**/api/workspace*',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(WORKSPACE)}));
    const page=await ctx.newPage();
    // 유튜브 iframe(막아 둔 외부 문서)이 내는 localStorage 접근 오류는 이 화면 오류가 아니다.
    const errors=[];page.on('pageerror',error=>{if(!/localStorage/.test(error.message))errors.push(error.message);});
    const tag=width+'/'+theme;
    const shot=async name=>{if(CAPTURE)await page.screenshot({path:CAPTURE+'/'+width+'-'+theme+'-'+name+'.png',animations:'disabled'});};
    // #1443 3단계: 트리 카드는 방문하기로 들어가고, 트리 댓글·판 순간 댓글은 방문 화면의 '댓글·반응' 창에 있다.
    const openCard=async()=>{
     if(!/^#visit\//.test(await page.evaluate(()=>location.hash))){
      await page.locator('.community-card').first().click();
      await page.waitForFunction(()=>location.hash.startsWith('#visit/')&&window.LT41?.visitReadOnly===true,null,{timeout:20000});
     }
     await page.locator('#lt-visitor-social').click();
     await page.locator('#community-preview[open]').waitFor();
    };

    // ① 트리 댓글
    await page.goto(base+'/v41/?account=1#explore',{waitUntil:'domcontentloaded'});
    await page.locator('.community-card').first().waitFor();
    await openCard();
    const treeRoot='#community-preview .community-comment-host';
    const treeList=treeRoot+' .community-comments';
    await page.locator(treeList+' .community-comment').first().waitFor();
    const tree=await exerciseReplies(page,{root:treeRoot,list:treeList,prefix:'tree',width,height,label:tag+' 트리 댓글'});
    assert.equal(state.posts.at(-1).parentId,tree.parentId,tag+' 트리 답글 parentId');
    await page.locator(treeList).evaluate(node=>{let box=node;while(box){if(box.scrollHeight>box.clientHeight+4){box.scrollTop-=160;break;}box=box.parentElement;}});
    await shot('reply-tree');
    // 새로고침 뒤에도 유지
    await page.reload({waitUntil:'domcontentloaded'});
    await openCard();
    await page.locator(treeList+' .community-comment').first().waitFor();
    await expandReplies(page,treeList);
    assert.equal(await hasText(page,treeList,REPLY_TEXT),true,tag+' 새로고침 뒤 트리 답글 유지');
    assert.equal(await page.locator(treeList+' .community-comment.is-deleted').count(),1,tag+' 새로고침 뒤 트리 지운 부모 자리 표시');
    await page.locator('.community-preview-close').click();

    // ② 판의 순간 목록 댓글
    await openCard();
    const momentRow=page.locator('#community-preview .community-moment').first();
    await momentRow.waitFor();
    // #2614: 처음 보는 순간의 댓글 묶음은 자동으로 열려 있다 — 다시 누르면 닫히므로 열릴 때까지 기다린다.
    await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-expanded')==='true','#community-preview .community-moment .community-moment-comments-toggle',{timeout:20000});
    const listRoot='#community-preview .community-moment-comments';
    const listRows=listRoot+' .community-comment-host';
    await page.locator(listRows+' .community-comment').first().waitFor();
    const list=await exerciseReplies(page,{root:listRoot,list:listRows,prefix:'list',width,height,label:tag+' 판 순간 댓글'});
    assert.equal(state.posts.at(-1).parentId,list.parentId,tag+' 판 순간 답글 parentId');
    assert.equal(state.comments[MOMENT_LIST_ID].filter(row=>row.parentId).length,5,tag+' 판 순간 답글 5개(처음 4+1)');
    await page.locator(listRows).evaluate(node=>{let box=node;while(box){if(box.scrollHeight>box.clientHeight+4){box.scrollTop-=160;break;}box=box.parentElement;}});
    await shot('reply-moment-list');
    await page.reload({waitUntil:'domcontentloaded'});
    await openCard();
    await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-expanded')==='true','#community-preview .community-moment .community-moment-comments-toggle',{timeout:20000});
    await page.locator(listRows+' .community-comment').first().waitFor();
    await expandReplies(page,listRows);
    assert.equal(await hasText(page,listRows,REPLY_TEXT),true,tag+' 새로고침 뒤 판 순간 답글 유지');
    assert.equal(await page.locator(listRows+' .community-comment.is-deleted').count(),1,tag+' 새로고침 뒤 판 순간 지운 부모 자리 표시');
    await page.locator('.community-preview-close').click();

    // ③ 쇼츠 댓글 창 — 답글을 열어도 영상 감상 흐름이 그대로인지 함께 본다.
    await page.goto(base+'/v41/?account=1#explore/moments',{waitUntil:'domcontentloaded'});
    const stage='#community-moments-panel .moments-stage';
    await page.locator(stage).waitFor();
    await page.waitForFunction(()=>!!document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId,null,{timeout:30000});
    const stageId=()=>page.locator(stage).evaluate(node=>node.dataset.ltMomentsId||'');
    const beforeId=await stageId();
    await page.locator('#community-moments-panel .moments-rail-button').filter({hasText:'댓글'}).click();
    const shortsRoot='#community-moments-panel .moments-comments-dialog';
    const shortsList=shortsRoot+' .moments-comments-list';
    await page.locator(shortsList+' .community-comment').first().waitFor();
    const shorts=await exerciseReplies(page,{root:shortsRoot,list:shortsList,prefix:'shorts',width,height,label:tag+' 쇼츠 댓글'});
    assert.equal(state.posts.at(-1).parentId,shorts.parentId,tag+' 쇼츠 답글 parentId');
    // 답글을 열고 쓰고 지우는 동안에도 같은 순간에 머문다(영상이 다시 뜨지 않는다).
    assert.equal(await stageId(),beforeId,tag+' 쇼츠 답글을 다뤄도 같은 순간');
    await page.locator(shortsList).evaluate(node=>{let box=node;while(box){if(box.scrollHeight>box.clientHeight+4){box.scrollTop-=160;break;}box=box.parentElement;}});
    await shot('reply-shorts');
    await page.locator(shortsRoot+' .moments-add-close').click();
    await page.waitForFunction(()=>document.querySelector('#community-moments-panel .moments-comments-dialog')?.hidden===true,null,{timeout:10000});
    assert.equal(await stageId(),beforeId,tag+' 댓글 창을 닫아도 같은 순간');
    if(width<=780)await page.locator(stage).evaluate(node=>node.dispatchEvent(new WheelEvent('wheel',{deltaY:100,bubbles:true,cancelable:true})));
    else await page.locator('#community-moments-panel .moments-step').nth(1).click();
    await page.waitForFunction(id=>document.querySelector('#community-moments-panel .moments-stage')?.dataset.ltMomentsId!==id,beforeId,{timeout:15000});
    assert.notEqual(await stageId(),beforeId,tag+' 댓글 뒤 다음 순간으로 넘어감');
    assert.deepEqual(errors,[],tag+' 화면 스크립트 오류 없음');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,tag+' 가로 넘침 0');
   }finally{await ctx.close();}
  }
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});
