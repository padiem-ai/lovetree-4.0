// #1426: 설정의 '팔로우한 사람' 목록 — 내가 팔로우한 공개 기록자를 보여 주고 하나씩 끊게 한다.
// 숨긴 기록자 목록(#1972, blocked-settings.mjs)의 반대 짝이라 같은 모양(목록 줄 + 단추)을 쓴다.
// 로그아웃 상태에서는 칸을 숨긴다(목록은 회원만 읽는다). 목록은 서버가 준 만큼 다 보인다(쪽 나눔 없음).
// 설정 창이 열려 있으면 토스트가 숨겨지므로, 되돌리기 안내는 목록 맨 위의 한 줄로 보인다(한 번만: 되돌리거나 설정을 다시 열면 사라진다).
import {followsBody} from '../panel-templates/record-lists.mjs';
import {createCommunityApi} from '../community-api.mjs';
import {personHash} from '../person-route.mjs';
const EMPTY_TEXT='팔로우한 사람이 없어요';
const FAIL_TEXT='팔로우한 사람을 불러오지 못했어요.';
export function mountFollowSettings({$,notify,api=createCommunityApi({})}={}){
 if(!$('settings-follows-list')) $('account-settings-follows')?.insertAdjacentHTML('beforeend',followsBody);
 const section=()=>$('account-settings-follows');
 const listBox=()=>$('settings-follows-list');
 let rows=[];
 let state='loading';
 let undo=null;
 let busy=false;
 function setSection(shown){const box=section();if(box)box.hidden=!shown;}
 function paintUndo(box){
  if(!undo)return;
  const line=document.createElement('div');
  line.className='settings-row';
  line.setAttribute('role','group');
  line.dataset.followUndo=undo.handle;
  const label=document.createElement('span');label.className='settings-label';label.textContent='@'+undo.handle+' 팔로우를 끊었어요.';
  const choice=document.createElement('div');choice.className='settings-choice';
  const again=document.createElement('button');
  again.type='button';again.textContent='되돌리기';
  again.setAttribute('aria-label','@'+undo.handle+' 팔로우 되돌리기');
  again.disabled=busy;
  again.onclick=()=>restore();
  choice.append(again);
  line.append(label,choice);
  box.append(line);
 }
 function paint(){
  const box=listBox();if(!box)return;
  box.replaceChildren();
  if(state==='login')return;
  if(state!=='ready'){
   const note=document.createElement('p');note.className='panel-note';
   note.textContent=state==='fail'?FAIL_TEXT:'불러오는 중이에요.';
   box.append(note);return;
  }
  paintUndo(box);
  if(!rows.length){
   const note=document.createElement('p');note.className='panel-note';note.textContent=EMPTY_TEXT;
   box.append(note);return;
  }
  for(const row of rows){
   const line=document.createElement('div');
   line.className='settings-row';
   line.setAttribute('role','group');
   line.setAttribute('aria-label','@'+row.handle+' 팔로우');
   line.dataset.followHandle=row.handle;
   // #2504: @아이디는 그 사람의 사람 페이지(#u/아이디)로 가는 링크다. 설정 창(모달)이 위에 떠 있으므로 누르면 먼저 설정 창을 닫고 간다(기존 닫기 그대로).
   const route=personHash(row.handle);
   const label=document.createElement(route?'a':'span');label.className='settings-label'+(route?' settings-person-link':'');label.textContent='@'+row.handle;
   if(route){
    label.href=route;
    label.onclick=event=>{
     if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
     event.preventDefault();
     $('account-settings')?.close();
     location.hash=route;
    };
   }
   const choice=document.createElement('div');choice.className='settings-choice';
   const stop=document.createElement('button');
   stop.type='button';stop.textContent='팔로우 끊기';
   stop.setAttribute('aria-label','@'+row.handle+' 팔로우 끊기');
   stop.disabled=busy;
   stop.onclick=()=>unfollow(row.handle);
   choice.append(stop);
   line.append(label,choice);
   box.append(line);
  }
 }
 // 확인 창 없이 바로 끊고 줄을 뺀다. 되돌리기 한 줄을 목록 맨 위에 둔다.
 async function unfollow(handle){
  if(busy)return;
  busy=true;paint();
  const answer=await api.unfollow(handle);
  busy=false;
  if(!answer.ok){
   paint();
   notify?.(answer.status===401?'로그인하면 팔로우를 바꿀 수 있어요.':'팔로우를 끊지 못했어요. 잠시 뒤 다시 해 주세요.');
   return;
  }
  rows=rows.filter(item=>item.handle!==handle);
  undo={handle};
  paint();
 }
 async function restore(){
  if(!undo||busy)return;
  const {handle}=undo;
  busy=true;paint();
  const answer=await api.follow(handle);
  busy=false;
  if(!answer.ok){paint();notify?.('다시 팔로우하지 못했어요. 잠시 뒤 다시 해 주세요.');return;}
  undo=null;
  await load();
  notify?.('다시 팔로우했어요.');
 }
 async function load(){
  undo=null;
  // 로그아웃 상태면 요청하지 않고 칸을 숨긴다.
  if(document.body?.dataset?.member!=='in'){setSection(false);state='login';rows=[];paint();return;}
  setSection(true);
  state='loading';paint();
  const answer=await api.myFollows();
  if(!answer.ok){
   if(answer.status===401){setSection(false);state='login';rows=[];paint();return;}
   state='fail';rows=[];paint();return;
  }
  rows=Array.isArray(answer.items)?answer.items:[];
  state='ready';paint();
 }
 // 설정을 열 때 reload()로 읽는다(시작할 때마다 요청하지 않는다).
 return {reload:load};
}
