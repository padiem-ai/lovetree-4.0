import { closeAll, closeServer } from './close-all.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir} from 'node:fs/promises';

import {serve} from './screen-audit.mjs';
import {loginPromptText} from '../../public/v41/shell/login-prompt.mjs';
import {installReplyRoutes, replyState} from './replies-1846-mock.mjs';

const REQUIRE=process.env.LT_MOMENTS_1025_REQUIRE==='1';
let chromium,skipReason=null;
try{
 ({chromium}=await import('playwright'));
 if(!existsSync(chromium.executablePath()))skipReason='브라우저 실행 파일 없음';
}catch{skipReason='브라우저 모듈 없음';}
const CAPTURE=process.env.LT1846_CAPTURE_DIR||'';

// #1846 2단계: 로그아웃에서 답글은 보통 댓글과 같은 안내를 쓰고, 보내기는 요청 전에 막힌다.
test('#1846 2단계 로그아웃 — 답글도 보통 댓글과 같은 안내, 보내기는 요청 전에 막힘', {skip:REQUIRE?false:(skipReason||undefined),timeout:120000}, async()=>{
 if(skipReason)assert.fail(skipReason);
 const server=await serve({}, {port:Number(process.env.LT_TEST_PORT||0)});
 const browser=await chromium.launch({headless:true});
 const base='http://127.0.0.1:'+server.address().port;
 if(CAPTURE)await mkdir(CAPTURE,{recursive:true});
 try{
  const ctx=await browser.newContext({ locale: 'ko-KR',viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true,isMobile:true});
  try{
   await ctx.addInitScript(()=>localStorage.setItem('lt41.theme','night'));
   const state=replyState();
   await installReplyRoutes(ctx,base,state);
   // 로그아웃 손님: 계정 확인은 401(방문 화면은 계정 확인 결과로 로그인한 사람을 안다).
   await ctx.route('**/api/account',route=>route.fulfill({status:401,contentType:'application/json',body:JSON.stringify({ok:false,error:{code:'not_logged_in'}})}));
   const page=await ctx.newPage();
   await page.goto(base+'/v41/#explore',{waitUntil:'domcontentloaded'});
   // #1443 3단계: 트리 카드는 방문하기로 들어가고, 트리 댓글은 방문 화면의 '댓글·반응' 창에 있다(로그아웃 손님도 읽는다).
   await page.locator('.community-card').first().click();
   await page.waitForFunction(()=>location.hash.startsWith('#visit/')&&window.LT41?.visitReadOnly===true,null,{timeout:20000});
   await page.locator('#lt-visitor-social').click();
   const root='#community-preview .community-comment-host';
   const list=root+' .community-comments';
   await page.locator(list+' .community-comment').first().waitFor();
   const prompt=()=>page.locator('#community-preview .lt-login-prompt');
   // 보통 댓글: 입력칸은 열려 있고, 초점을 주면 로그인 안내가 뜬다.
   await page.locator(root+' form.community-comment-form textarea').last().focus();
   await prompt().waitFor();
   assert.match(await prompt().textContent(),new RegExp(loginPromptText()));
   // 답글: 단추를 누르면 같은 안내가 뜨고 입력칸도 보통 댓글처럼 열린다.
   await page.locator(list+' .community-reply-open').first().click();
   const slot=page.locator(list+' .community-reply-slot').first();
   await slot.locator('textarea').fill('로그아웃 답글');
   await prompt().waitFor();
   assert.match(await prompt().textContent(),new RegExp(loginPromptText()),'답글도 같은 로그인 안내');
   const before=state.posts.length;
   await slot.locator('button[type="submit"]').click();
   await page.waitForTimeout(300);
   assert.equal(state.posts.length,before,'로그아웃 답글은 요청을 보내지 않는다');
   assert.match(await prompt().textContent(),new RegExp(loginPromptText()),'보내기에서도 같은 안내');
   assert.equal(await slot.locator('textarea').inputValue(),'로그아웃 답글','적은 답글은 화면에 남는다');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'가로 넘침 0');
   if(CAPTURE)await page.screenshot({path:CAPTURE+'/390-night-logout-reply.png',animations:'disabled'});
  }finally{await ctx.close();}
 }finally{await closeAll(()=>browser.close(),()=>closeServer(server));}
});
