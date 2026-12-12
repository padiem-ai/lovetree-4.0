// #1918 10번: 설정의 '숨긴 기록자' 목록 — 내가 숨긴 공개자를 보여 주고 다시 보게 한다(차단 풀기).
// 로그아웃 상태에서는 목록을 읽을 수 없으므로 로그인 안내 한 줄만 보인다.
import {blockedBody} from '../panel-templates/record-lists.mjs';
import {createCommunityApi} from '../community-api.mjs';
import {t,onLangChange} from '../i18n/index.mjs';
export function mountBlockedSettings({$,notify,api=createCommunityApi({})}={}){
 if(!$('settings-blocked-list')) $('account-settings-blocked')?.insertAdjacentHTML('beforeend',blockedBody());
 const listBox=()=>$('settings-blocked-list');
 let rows=[];
 let state='loading';
 function paint(){
  const box=listBox();if(!box)return;
  const templateNote=$('account-settings-blocked')?.querySelector(':scope > .panel-note');if(templateNote)templateNote.textContent=t('settings.blockedNote');
  box.replaceChildren();
  if(state!=='ready'){
   const note=document.createElement('p');note.className='panel-note';
   note.textContent=state==='login'?t('settings.blockedLogin'):state==='fail'?t('settings.blockedFail'):t('settings.loading');
   box.append(note);return;
  }
  if(!rows.length){
   const note=document.createElement('p');note.className='panel-note';note.textContent=t('settings.blockedEmpty');
   box.append(note);return;
  }
  for(const row of rows){
   const line=document.createElement('div');
   line.className='settings-row';
   line.setAttribute('role','group');
   line.setAttribute('aria-label',t('settings.blockedAuthorAria',{handle:row.handle}));
   line.dataset.blockedHandle=row.handle;
   const label=document.createElement('span');label.className='settings-label';label.textContent='@'+row.handle;
   const choice=document.createElement('div');choice.className='settings-choice';
   const again=document.createElement('button');
   again.type='button';again.textContent=t('settings.showAgainBtn');
   again.setAttribute('aria-label',t('settings.showAgainAriaHandle',{handle:row.handle}));
   again.onclick=async()=>{
    again.disabled=true;
    const answer=await api.unblockOwner(row.handle);
    if(!answer.ok){again.disabled=false;notify?.(answer.status===401?t('settings.blockedLogin'):t('settings.showAgainFailed'));return;}
    rows=rows.filter(item=>item.handle!==row.handle);
    paint();notify?.(t('settings.shownAgain'));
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
 try{onLangChange(()=>paint());}catch{}
 return {reload:load};
}
