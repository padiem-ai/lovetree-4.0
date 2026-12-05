// #1918 10번: 설정의 '숨긴 기록자' 목록 — 내가 숨긴 공개자를 보여 주고 다시 보게 한다(차단 풀기).
// 로그아웃 상태에서는 목록을 읽을 수 없으므로 로그인 안내 한 줄만 보인다.
import {blockedBody} from '../panel-templates/record-lists.mjs';
import {createCommunityApi} from '../community-api.mjs';
const EMPTY_TEXT='숨긴 기록자가 없어요.';
const LOGIN_TEXT='로그인하면 숨긴 기록자를 볼 수 있어요.';
const FAIL_TEXT='숨긴 기록자를 불러오지 못했어요.';
export function mountBlockedSettings({$,notify,api=createCommunityApi({})}={}){
 if(!$('settings-blocked-list')) $('account-settings-blocked')?.insertAdjacentHTML('beforeend',blockedBody);
 const listBox=()=>$('settings-blocked-list');
 let rows=[];
 let state='loading';
 function paint(){
  const box=listBox();if(!box)return;
  box.replaceChildren();
  if(state!=='ready'){
   const note=document.createElement('p');note.className='panel-note';
   note.textContent=state==='login'?LOGIN_TEXT:state==='fail'?FAIL_TEXT:'불러오는 중이에요.';
   box.append(note);return;
  }
  if(!rows.length){
   const note=document.createElement('p');note.className='panel-note';note.textContent=EMPTY_TEXT;
   box.append(note);return;
  }
  for(const row of rows){
   const line=document.createElement('div');
   line.className='settings-row';
   line.setAttribute('role','group');
   line.setAttribute('aria-label','@'+row.handle+' 기록자');
   line.dataset.blockedHandle=row.handle;
   const label=document.createElement('span');label.className='settings-label';label.textContent='@'+row.handle;
   const choice=document.createElement('div');choice.className='settings-choice';
   const again=document.createElement('button');
   again.type='button';again.textContent='다시 보기';
   again.setAttribute('aria-label','@'+row.handle+' 다시 보기');
   again.onclick=async()=>{
    again.disabled=true;
    const answer=await api.unblockOwner(row.handle);
    if(!answer.ok){again.disabled=false;notify?.(answer.status===401?LOGIN_TEXT:'다시 보게 하지 못했어요. 잠시 뒤 다시 해 주세요.');return;}
    rows=rows.filter(item=>item.handle!==row.handle);
    paint();notify?.('다시 보게 했어요.');
   };
   choice.append(again);
   line.append(label,choice);
   box.append(line);
  }
 }
 async function load(){
  // 로그아웃 상태면 요청하지 않는다 — 목록은 회원만 읽는다.
  if(document.body?.dataset?.member!=='in'){state='login';rows=[];paint();return;}
  state='loading';paint();
  const answer=await api.blocks();
  if(!answer.ok){state=answer.status===401?'login':'fail';rows=[];paint();return;}
  rows=Array.isArray(answer.items)?answer.items:[];
  state='ready';paint();
 }
 return {reload:load};
}
