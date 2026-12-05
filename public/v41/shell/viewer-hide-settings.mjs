// #1864: 설정의 '안 보기로 한 것' 목록 — 무엇을 언제 뺐는지 보여 주고 하나씩 다시 보게 한다.
import {viewerHideBody} from '../panel-templates/record-lists.mjs';
import {createViewerHide,ensureViewerHideMember} from '../community-viewer-hide.mjs';
import {createCommunityApi} from '../community-api.mjs';
const KIND_LABEL={tree:'트리',moment:'순간',owner:'이 사람'};
const EMPTY_TEXT='아직 안 보기로 한 것이 없어요.';
export function mountViewerHideSettings({$,notify}={}){
 if(!$('settings-viewer-hide-list')) $('account-settings-viewer-hide')?.insertAdjacentHTML('beforeend',viewerHideBody);
 const api=createCommunityApi({});
 const store=createViewerHide(undefined,{api});
 if(document.body?.dataset?.member==='in')ensureViewerHideMember(api).then(ok=>{if(ok)paint();});
 const listBox=()=>$('settings-viewer-hide-list');
 const broadcast=()=>{try{window.dispatchEvent(new Event('lt41:viewer-hide'));}catch{}};
 const whenOf=at=>{
  if(!Number.isFinite(at))return '';
  try{return new Date(at).toLocaleDateString('ko-KR',{month:'long',day:'numeric'});}catch{return '';}
 };
 const labelOf=row=>`${KIND_LABEL[row.kind]||'숨김'} · ${row.title||'(제목 없음)'}${row.kind==='owner'?' (@'+row.id+')':''}`;
 function paint(){
  const box=listBox();if(!box)return;
  const rows=store.entries().sort((a,b)=>(b.at||0)-(a.at||0));
  box.replaceChildren();
  if(!rows.length){
   const note=document.createElement('p');note.className='panel-note';note.textContent=EMPTY_TEXT;
   box.append(note);return;
  }
  for(const row of rows){
   const line=document.createElement('div');
   line.className='settings-row';
   line.setAttribute('role','group');
   line.setAttribute('aria-label',labelOf(row));
   line.dataset.viewerHideRow=row.kind+'/'+row.id;
   const label=document.createElement('span');label.className='settings-label';label.textContent=labelOf(row);
   const when=whenOf(row.at);
   if(when){const small=document.createElement('small');small.className='settings-viewer-hide-when';small.textContent=when+'에 뺐어요';label.append(' ',small);}
   const choice=document.createElement('div');choice.className='settings-choice';
   const again=document.createElement('button');
   again.type='button';again.textContent='다시 보기';
   again.setAttribute('aria-label',labelOf(row)+' 다시 보기');
   again.onclick=()=>{
    if(!store.forget(row.kind,row.id))return;
    paint();broadcast();notify?.('다시 보게 했어요.');
   };
   choice.append(again);
   line.append(label,choice);
   box.append(line);
  }
 }
 const clearButton=$('settings-viewer-hide-clear');
 if(clearButton)clearButton.onclick=()=>{
  if(!store.count()){notify?.('안 보기로 한 것이 없어요.');return;}
  store.clear();paint();broadcast();notify?.('모두 다시 보게 했어요.');
 };
 paint();
 return {paint:()=>{
  store.refresh();paint();
  // #1918 40번: 설정을 열 때 회원이면 서버 목록을 받아 다시 그린다(로그인 상태가 늦게 정해져도 빈 목록으로 남지 않게).
  if(document.body?.dataset?.member==='in')ensureViewerHideMember(api).then(ok=>{if(ok)paint();});
 },broadcast};
}
