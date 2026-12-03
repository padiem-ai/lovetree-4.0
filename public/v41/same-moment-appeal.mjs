import {createCommunityApi} from './community-api.mjs';
import {stageShareId} from './community-stages.mjs';

// Cache successful counts only for this browser document, never across sessions or on the server.
// The public tree list is always read fresh after the user opens it.
const counts=new Map();
const TTL_MS=60_000;
const ID=/^[A-Za-z0-9_-]{20,64}$/;
const MOMENT=/^[A-Za-z0-9_-]{1,80}$/;

function getCount(api,shareId,momentId){
 const key=shareId+':'+momentId,now=Date.now(),cached=counts.get(key);
 if(cached&&cached.until>now)return cached.pending;
 const pending=Promise.resolve().then(()=>api.sameMoment(shareId,momentId))
  .then(value=>{if(!value?.ok)counts.delete(key);return value;})
  .catch(()=>{counts.delete(key);return null;});
 counts.set(key,{until:now+TTL_MS,pending});
 if(counts.size>100)for(const [old,value] of counts){if(value.until<=now||counts.size>100)counts.delete(old);}
 return pending;
}

export function sameMomentCopy(value){
 const people=Number(value?.peopleCount),ai=Number(value?.aiMemberCount);
 if(!Number.isSafeInteger(people)||people<1)return '';
 return '나 말고 '+people+'명이 이 순간에 반했어요'+
  (Number.isSafeInteger(ai)&&ai>0?' · AI 명예회원도 담았어요':'');
}

// A public tree is open through #share/<id>/..., #visit/<id>/... or /t/<id>. The tree view
// rewrites its address to #tree, so the shell also tells every screen which share is open.
const VISIT_HASH=/^#?visit\/([A-Za-z0-9_-]{20,64})(?:\/|$)/;
export function currentPublicShare(win=window){
 try{
  const top=win.parent!==win?win.parent:win;
  const state=top.LT41;
  if(state?.source==='share'&&ID.test(String(state.shareId||'')))return String(state.shareId);
  const {hash,pathname}=top.location;
  return stageShareId(hash)||VISIT_HASH.exec(String(hash||''))?.[1]||pathname.match(/^\/t\/([A-Za-z0-9_-]{20,64})(?:\/|$)/)?.[1]||'';
 }catch{return '';}
}

// #1865 3단계(대표 결정 2026-12-03): 내 트리 화면은 주소에 공개 번호가 없다. 로그인한 주인의 공개 트리
// 주소를 트리 단위로 한 번 물어(탭 하나에 60초 기억), 지금 연 트리가 공개 트리일 때만 그 주소로 같은 줄을 묻는다.
// 나만 보기·비공개 트리는 줄도 숫자 요청도 없다. 기억은 셸 창에 둔다 — 책·보드·지도 화면을 바꿔도 다시 묻지 않는다.
const MY_TREES_KEY='__lt41MyPublicTrees';
let myTreesPending=null,myTreesTurn=0;
function shellWindow(win){try{return win.parent&&win.parent!==win?win.parent:win;}catch{return win;}}
export function ownTreeId(win=globalThis.window){
 try{
  const shell=shellWindow(win),state=shell?.LT41;
  if(state?.source!=='server')return '';
  // Only a signed-in owner session of the real shell asks; a page without the shell never does.
  if(shell.__lt41LoginPrompt?.isMember?.()!==true)return '';
  const id=String(state.tree?.id||'');
  return MOMENT.test(id)?id:'';
 }catch{return '';}
}
export function forgetMyPublicShares(win=globalThis.window){
 myTreesPending=null;myTreesTurn++;
 try{delete shellWindow(win)[MY_TREES_KEY];}catch{}
}
export function myPublicShares(win=globalThis.window,api=createCommunityApi()){
 const top=shellWindow(win);
 let saved=null;try{saved=top?.[MY_TREES_KEY];}catch{}
 if(saved&&saved.until>Date.now()&&Array.isArray(saved.trees))return Promise.resolve(new Map(saved.trees));
 if(myTreesPending)return myTreesPending;
 const turn=myTreesTurn;
 const pending=Promise.resolve().then(()=>typeof api?.myPublicTrees==='function'?api.myPublicTrees():null).catch(()=>null).then(answer=>{
  if(myTreesPending===pending)myTreesPending=null;
  if(!answer?.ok||!Array.isArray(answer.trees))return new Map();
  const trees=answer.trees.map(tree=>[String(tree?.treeId||''),String(tree?.shareId||'')]).filter(([treeId,shareId])=>MOMENT.test(treeId)&&ID.test(shareId));
  if(turn===myTreesTurn)try{top[MY_TREES_KEY]={until:Date.now()+TTL_MS,trees};}catch{}
  return new Map(trees);
 });
 myTreesPending=pending;
 return pending;
}
export async function ownPublicShare(win=globalThis.window,api){
 const treeId=ownTreeId(win);
 if(!treeId)return '';
 const trees=await myPublicShares(win,api||undefined);
 // The owner may have switched trees while the list was read.
 return ownTreeId(win)===treeId?trees.get(treeId)||'':'';
}

function styleOnce(doc){
 // DOM-only unit harnesses have no <head>; the live browser always does.
 if(!doc.head?.append)return;
 if(doc.getElementById('lt-same-moment-style'))return;
 const link=doc.createElement('link');link.id='lt-same-moment-style';link.rel='stylesheet';link.href='/v41/same-moment-appeal.css';
 doc.head.append(link);
}

export function mountSameMomentAppeal({host,shareId='',momentId='',api=createCommunityApi()}={}){
 if(!host)return {show:()=>{},clear:()=>{},destroy:()=>{}};
 const doc=host.ownerDocument||document;
 styleOnce(doc);
 const button=doc.createElement('button');
 button.type='button';button.className='lt-same-moment-trigger';
 button.hidden=true;button.setAttribute('aria-haspopup','dialog');
 host.append(button);
 let serial=0,currentShare='',currentMoment='',dialog=null;
 const win=doc.defaultView;
 const onEscape=event=>{if(event.key!=='Escape'||!dialog?.open)return;event.preventDefault();event.stopImmediatePropagation();dialog.close();};
 const armEscape=()=>win?.addEventListener('keydown',onEscape,true);
 const disarmEscape=()=>win?.removeEventListener('keydown',onEscape,true);
 function clear(){serial++;button.hidden=true;button.textContent='';if(dialog?.open)dialog.close();}
 async function show(s=shareId,m=momentId){
  const mine=++serial;
  button.hidden=true;button.textContent='';
  currentShare=String(s||'');currentMoment=String(m||'');
  if(!ID.test(currentShare)||!MOMENT.test(currentMoment))return;
  const result=await getCount(api,currentShare,currentMoment);
  if(mine!==serial||!button.isConnected)return;
  const label=sameMomentCopy(result);
  if(!result?.ok||!label)return;
  button.textContent=label;button.setAttribute('aria-label',label+' · 공개 트리 목록 보기');
  button.dataset.sameMoment=currentShare+':'+currentMoment;
  button.hidden=false;
 }
 function ensureDialog(){
  if(dialog)return dialog;
  dialog=doc.createElement('dialog');dialog.className='lt-same-moment-dialog';
  dialog.setAttribute('aria-label','같은 순간이 담긴 공개 트리');
  const top=doc.createElement('div');top.className='lt-same-moment-dialog-head';
  const heading=doc.createElement('h2');heading.textContent='같은 순간이 담긴 공개 트리';
  const close=doc.createElement('button');close.type='button';close.className='lt-same-moment-close';close.textContent='닫기';
  close.setAttribute('aria-label','공개 트리 목록 닫기');close.addEventListener('click',()=>dialog.close());
  top.append(heading,close);
  const list=doc.createElement('div');list.className='lt-same-moment-list';
  dialog.append(top,list);
  // The screens under this list close themselves on Esc (the big-view lightbox does so before the
  // browser can close a dialog). While the list is open, Esc is answered here first and only closes the list.
  // Some screens repaint their page (and so replace this line with a new copy) while the list is open;
  // focus then goes to the live copy for the same moment instead of being lost.
  dialog.addEventListener('close',()=>{
   disarmEscape();
   const mine=button.isConnected?button:[...doc.querySelectorAll('.lt-same-moment-trigger')].find(b=>b.dataset.sameMoment===currentShare+':'+currentMoment&&!b.hidden&&!b.closest('[inert]')&&b.getClientRects().length);
   mine?.focus({preventScroll:true});
  });
  // The list is a native modal dialog; keep Tab inside it even when it sits in a frame.
  dialog.addEventListener('keydown',event=>{
   if(event.key!=='Tab')return;
   const list=[...dialog.querySelectorAll('a[href],button')].filter(el=>!el.disabled&&el.getClientRects().length);
   if(!list.length)return;
   const first=list[0],last=list[list.length-1],active=doc.activeElement;
   if(event.shiftKey&&active===first){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&active===last){event.preventDefault();first.focus();}
  });
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  doc.body.append(dialog);
  return dialog;
 }
 // #1918 41번: 목록 요청이 실패하면 빈 창만 남았다. 불러오는 중·실패(다시 시도)·빈 목록을 글로 알린다.
 const note=(text,retry=false)=>{
  const p=doc.createElement('p');p.className='lt-same-moment-note';p.setAttribute('role','status');p.textContent=text;
  if(!retry)return [p];
  const again=doc.createElement('button');again.type='button';again.className='lt-same-moment-retry';again.textContent='다시 시도';
  again.addEventListener('click',()=>void loadTrees());
  return [p,again];
 };
 async function loadTrees(){
  const s=currentShare,m=currentMoment,active=++serial;
  const shell=ensureDialog(),list=shell.querySelector('.lt-same-moment-list');
  const hadFocus=list.contains(doc.activeElement);
  list.replaceChildren(...note('목록을 불러오는 중이에요.'));
  if(!shell.open){shell.showModal();armEscape();}
  let answer;try{answer=await api.sameMomentTrees(s,m);}catch{answer=null;}
  if(!shell.open||active!==serial||s!==currentShare||m!==currentMoment)return;
  if(!answer?.ok||!Array.isArray(answer.items)){
   list.replaceChildren(...note('목록을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.',true));
   if(hadFocus)list.querySelector('button')?.focus({preventScroll:true});
   return;
  }
  const nodes=[];
  for(const item of answer.items){
   if(!ID.test(String(item?.shareId||'')))continue;
   const link=doc.createElement('a');link.className='lt-same-moment-tree';
   link.href='/t/'+encodeURIComponent(item.shareId);link.target='_top';
   link.textContent=String(item.title||'공개 트리').trim().slice(0,100)||'공개 트리';
   link.setAttribute('aria-label',link.textContent+' · 공개 트리 감상');
   nodes.push(link);
  }
  list.replaceChildren(...(nodes.length?nodes:note('지금은 볼 수 있는 공개 트리가 없어요.')));
 }
 button.addEventListener('click',()=>void loadTrees());
 void show();
 return {show,clear,destroy(){clear();disarmEscape();button.remove();dialog?.remove();}};
}

// Every public moment panel (book viewer excepted, it has its own slot) gets the same quiet line
// right after one anchor. Re-opening for another moment replaces the previous line and its list.
const slotWidgets=new WeakMap(),slotTurns=new WeakMap();
export function mountSameMomentSlot({anchor,momentId,win=window,api}={}){
 if(!anchor?.isConnected)return null;
 const doc=anchor.ownerDocument;
 let slot=anchor.nextElementSibling?.classList.contains('lt-same-moment-window-slot')?anchor.nextElementSibling:null;
 if(slot){slotWidgets.get(slot)?.destroy();slotWidgets.delete(slot);slot.replaceChildren();}
 const turn=(slotTurns.get(anchor)||0)+1;slotTurns.set(anchor,turn);
 const attach=shareId=>{
  if(!shareId||!momentId||!anchor.isConnected||slotTurns.get(anchor)!==turn)return null;
  if(!slot?.isConnected){slot=doc.createElement('div');slot.className='lt-same-moment-window-slot';anchor.after(slot);}
  const widget=mountSameMomentAppeal({host:slot,shareId,momentId,api:api||createCommunityApi()});
  slotWidgets.set(slot,widget);
  return widget;
 };
 // Public trees get a slot at once. An own tree gets one only after its public address is known;
 // a private (나만 보기) tree never gains an element or a count request.
 const shareId=currentPublicShare(win);
 if(shareId)return attach(shareId);
 if(momentId&&ownTreeId(win))void ownPublicShare(win,api).then(attach,()=>null);
 return null;
}
