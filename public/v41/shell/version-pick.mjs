// #3115: 4.1 머리줄의 판 고르기(4.1 · 5 · 5.1). 러브트리 5 의 판 고르기(public/v5/lang.js 의 Ver)와 같은 말·같은 차례를 쓴다.
// 단추(#version-open)는 첫 그림부터 index.html 에 있고 폭이 고정이라 머리줄이 밀리지 않는다. 판은 누를 때 만든다.
import {t,getLang,onLangChange} from '../i18n/index.mjs';
import {versionHref} from '../v5-link.mjs';
import {parseSelectionRoute} from '../selection-location.mjs';
import {isPersonVisitHash} from '../person-route.mjs';
import {viewForFile} from './navigation.mjs';

const ROWS=[['41','shell.ver41Name'],['5','shell.v5Go'],['51','shell.ver51Name']];

// 지금 보는 트리와 순간. 첫 화면·둘러보기·사람 화면처럼 옮길 것이 없으면 빈 값(그 판의 첫 화면으로 간다).
export function placeNow({hash='',source='',owned=false,signedOut=false,view='home',activeShareId='',lt=null}={}){
 const route=parseSelectionRoute(hash),text=value=>typeof value==='string'?value:'';
 const shared=source==='share'&&!!activeShareId;
 if(route.scope==='public'){
  const seen=shared&&activeShareId===route.shareId;
  return {tree:text(route.shareId),moment:text(seen&&lt?.momentId||new URLSearchParams(hash.split('?')[1]||'').get('moment'))};
 }
 if(isPersonVisitHash(hash))return shared?{tree:activeShareId,moment:text(lt?.momentId)}:{};
 if(route.scope!=='owner'||route.view==='home'||signedOut)return {};
 if(owned&&source==='server'&&lt?.tree?.id&&view!=='home')return {tree:lt.tree.id,moment:text(lt.momentId)};
 return {tree:text(route.treeId),moment:text(route.momentId)};
}

export function createVersionPick(ctx){
 let button,panel=null;
 const place=()=>placeNow({
  hash:location.hash,source:ctx.source,owned:!!ctx.member?.snapshot().owned,
  signedOut:document.body.dataset.member==='out'&&document.documentElement.dataset.ltAuthPhase!=='pending',
  view:viewForFile(ctx.current),activeShareId:ctx.activeShareId||'',lt:window.LT41
 });
 const paint=()=>{
  if(!panel)return;
  panel.setAttribute('aria-label',t('shell.verPick'));
  panel.firstElementChild.textContent=t('shell.verPick');
  const now=place(),lang=getLang();
  for(const link of panel.querySelectorAll('a[data-ver]')){
   link.textContent=t(ROWS.find(([ver])=>ver===link.dataset.ver)[1]);
   if(link.dataset.ver!=='41')link.href=versionHref(link.dataset.ver,now,lang);
  }
 };
 const close=(focus=false)=>{
  if(!panel||panel.hidden)return;
  panel.hidden=true;button.setAttribute('aria-expanded','false');
  if(focus)button.focus({preventScroll:true});
 };
 function build(){
  panel=document.createElement('div');panel.id='version-panel';panel.className='version-panel';panel.hidden=true;panel.setAttribute('role','dialog');
  const title=document.createElement('strong');panel.append(title);
  for(const [ver] of ROWS){
   const link=document.createElement('a');link.dataset.ver=ver;link.href='/v41/';
   if(ver==='41')link.setAttribute('aria-current','page');
   link.addEventListener('click',event=>{
    // #3115: 판 고르기에서 직접 고른 판을 이 브라우저에 기억한다(다음 '/' 진입 때 그 판).
    try{localStorage.setItem('lt72.ver',ver)}catch{}
    if(ver==='41'){event.preventDefault();close(true);return;}
    paint();close();   // 저장하지 않은 글이 있으면 boot-runtime 의 나가기 확인이 먼저 묻는다
   });
   panel.append(link);
  }
  document.body.append(panel);
 }
 function open(){
  if(!panel)build();
  paint();panel.hidden=false;button.setAttribute('aria-expanded','true');
  const r=button.getBoundingClientRect();
  panel.style.top=Math.round(r.bottom+8)+'px';
  panel.style.left=Math.max(12,Math.min(Math.round(r.left),innerWidth-panel.offsetWidth-12))+'px';
  panel.querySelector('a:not([aria-current])').focus({preventScroll:true});
 }
 return {mount(){
  button=document.getElementById('version-open');
  if(!button)return;
  button.addEventListener('click',()=>{if(panel&&!panel.hidden)close();else{ctx.closeMore?.();ctx.closeAccountMenu?.();open();}});
  addEventListener('pointerdown',event=>{if(panel&&!panel.hidden&&!panel.contains(event.target)&&!button.contains(event.target))close();},true);
  addEventListener('keydown',event=>{if(event.key==='Escape'&&panel&&!panel.hidden){event.preventDefault();event.stopImmediatePropagation();close(true);}},true);
  addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement?.tagName==='IFRAME')close();}));   // 화면 틀 안을 누르면 닫는다
  addEventListener('resize',()=>close());
  addEventListener('popstate',()=>close());
  onLangChange(paint);
 }};
}
