import assert from 'node:assert/strict';

import {REPLY_TEXT} from './replies-1846-mock.mjs';

export const threadCount=(page,list)=>page.locator(list+' .community-replies .community-comment').count();
export const hasText=(page,list,text)=>page.evaluate(({sel,text})=>[...document.querySelectorAll(sel+' .community-replies .community-comment p')].some(node=>node.textContent===text),{sel:list,text});

export async function expandReplies(page,list){
 const more=page.locator(list+' .community-replies-more');
 if(await more.count())await more.first().click();
}

/**
 * 답글 한 벌: 3개 접기 → 더 보기 → 답글 단추 없음 → 열기·쓰기 → 부모 아래 들여 쓰기 →
 * 부모 삭제 뒤 '지워진 댓글이에요' 자리 표시 아래 답글 유지 → 44px·겹침 0·화면 안.
 * root 는 보내기 단추·로그인 안내까지 포함한 칸, list 는 댓글 줄이 놓이는 칸이다.
 */
export async function exerciseReplies(page,{root,list,prefix,width,height,label}){
 const parent=page.locator(list+' > .community-comment').first();
 await parent.waitFor();
 const more=page.locator(list+' .community-replies-more').first();
 await more.waitFor();
 assert.equal(await threadCount(page,list),3,label+' 처음엔 답글 3개만');
 assert.equal((await more.textContent()).trim(),'답글 1개 더 보기',label+' 더 보기 문구');
 assert.ok((await more.boundingBox()).height>=44,label+' 더 보기 44px 이상');
 await more.click();
 assert.equal(await threadCount(page,list),4,label+' 더 보기로 편다');
 assert.equal(await page.locator(list+' .community-replies-more').count(),0,label+' 다 펴면 더 보기 없음');
 assert.equal(await page.locator(list+' .community-replies .community-reply-open').count(),0,label+' 답글에는 답글 단추 없음');
 const openButton=parent.locator('.community-reply-open');
 assert.ok((await openButton.boundingBox()).height>=44,label+' 답글 단추 44px 이상');
 await openButton.click();
 const slot=page.locator(list+' .community-reply-slot').first();
 const textarea=slot.locator('textarea');
 await textarea.waitFor();
 await textarea.fill(REPLY_TEXT);
 const submit=slot.locator('button[type="submit"]');
 assert.ok((await submit.boundingBox()).height>=44,label+' 보내기 44px 이상');
 await submit.click();
 // 보내면 서버 목록을 다시 그리면서 새 답글이 마지막에 붙는다(답글 5개 → 처음 3개만 보임).
 await page.waitForFunction(sel=>/답글 2개 더 보기/.test(document.querySelector(sel+' .community-replies-more')?.textContent||''),list);
 assert.equal(await threadCount(page,list),3,label+' 새 답글 뒤에도 3개만');
 await expandReplies(page,list);
 assert.equal(await threadCount(page,list),5,label+' 더 보기로 새 답글까지 편다');
 assert.equal(await hasText(page,list,REPLY_TEXT),true,label+' 새 답글이 목록에 보임');
 const posted=await page.evaluate(sel=>{
  const parentRow=document.querySelector(sel+' .community-comments > .community-comment, '+sel+' > .community-comment');
  const group=document.querySelector(sel+' .community-replies');
  const reply=[...document.querySelectorAll(sel+' .community-replies .community-comment')].find(node=>node.textContent.includes('새로 단 답글'));
  return {nested:!!reply&&!!group&&group.contains(reply),parentX:parentRow?parentRow.getBoundingClientRect().x:0,replyX:reply?reply.getBoundingClientRect().x:0};
 },list);
 assert.equal(posted.nested,true,label+' 답글이 부모 묶음 안');
 assert.ok(posted.replyX>posted.parentX+4,label+' 답글이 부모보다 들여 써짐 ('+Math.round(posted.parentX)+'→'+Math.round(posted.replyX)+')');
 // 부모를 지우면 자리 표시가 남고 그 아래 답글이 유지된다.
 await parent.locator('button').filter({hasText:'삭제'}).first().click();
 const deleted=page.locator(list+' .community-comment.is-deleted').first();
 await deleted.waitFor();
 assert.equal((await deleted.textContent()).trim(),'지워진 댓글이에요.',label+' 지운 부모 자리 표시');
 assert.equal(await page.locator(list+' .community-comment.is-deleted .community-reply-open').count(),0,label+' 지운 부모에는 답글 단추 없음');
 await expandReplies(page,list);
 assert.equal(await hasText(page,list,REPLY_TEXT),true,label+' 지운 부모 아래 답글 유지');
 // 지운 직후 되돌리기 띠가 떠 있고, 누르면 부모 댓글이 본문 그대로 돌아온다. 아래 흐름은 지운 상태부터 이어진다.
 const undo=page.locator(root+' .community-comment-undo button').first();
 await undo.waitFor();
 assert.ok((await undo.boundingBox()).height>=44,label+' 되돌리기 단추 44px 이상');
 await undo.click();
 await page.waitForFunction(sel=>document.querySelectorAll(sel+' .community-comment.is-deleted').length===0,list);
 assert.equal(await page.evaluate(sel=>[...document.querySelectorAll(sel+' .community-comment p')].some(node=>node.textContent==='부모 댓글'),list),true,label+' 되살린 부모 댓글 본문');
 await page.locator(list+' > .community-comment').first().locator('button').filter({hasText:'삭제'}).first().click();
 await page.locator(list+' .community-comment.is-deleted').first().waitFor();
 await auditReplyControls(page,root,width,height,label);
 return {parentId:prefix+'-parent'};
}

// 겹침은 스크롤과 무관한 상대 좌표로 재고, 화면 안·44px은 실제로 그 자리까지 굴려 확인한다.
export async function auditReplyControls(page,root,width,height,label){
 const snapshot=await page.evaluate(sel=>{
  const box=document.querySelector(sel);
  return [...box.querySelectorAll('.community-reply-open,.community-replies-more,button[type="submit"]')]
   .filter(node=>node.getClientRects().length)
   .map(node=>{const r=node.getBoundingClientRect();return {label:(node.textContent||'').trim(),x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height};});
 },root);
 for(const box of snapshot)assert.ok(box.h>=44&&box.w>=44,label+' \''+box.label+'\' 44px 이상 ('+Math.round(box.w)+'×'+Math.round(box.h)+')');
 for(let i=0;i<snapshot.length;i++)for(let j=i+1;j<snapshot.length;j++){
  const a=snapshot[i],b=snapshot[j];
  const overlapX=Math.min(a.right,b.right)-Math.max(a.x,b.x),overlapY=Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y);
  assert.ok(overlapX<=0||overlapY<=0,label+' \''+a.label+'\'·\''+b.label+'\' 겹침 0 ('+Math.round(overlapX)+'×'+Math.round(overlapY)+')');
 }
 const controls=page.locator(root+' .community-reply-open, '+root+' .community-replies-more, '+root+' button[type="submit"]');
 for(let i=0;i<await controls.count();i++){
  const control=controls.nth(i);
  if(!await control.isVisible())continue;
  await control.scrollIntoViewIfNeeded();
  const box=await control.boundingBox();
  assert.ok(box,label+' 단추 자리');
  assert.ok(box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,label+' 화면 안 '+JSON.stringify({x:Math.round(box.x),y:Math.round(box.y),w:Math.round(box.width),h:Math.round(box.height)}));
  assert.ok(box.width>=44&&box.height>=44,label+' 눌림 영역 44 이상');
 }
}
