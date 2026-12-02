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
const slotWidgets=new WeakMap();
export function mountSameMomentSlot({anchor,momentId,win=window,api}={}){
 if(!anchor?.isConnected)return null;
 const doc=anchor.ownerDocument;
 let slot=anchor.nextElementSibling?.classList.contains('lt-same-moment-window-slot')?anchor.nextElementSibling:null;
 if(slot){slotWidgets.get(slot)?.destroy();slotWidgets.delete(slot);slot.replaceChildren();}
 // Only public trees get a slot; own and private screens never gain an element or a request.
 const shareId=currentPublicShare(win);
 if(!shareId||!momentId)return null;
 if(!slot){slot=doc.createElement('div');slot.className='lt-same-moment-window-slot';anchor.after(slot);}
 const widget=mountSameMomentAppeal({host:slot,shareId,momentId,api:api||createCommunityApi()});
 slotWidgets.set(slot,widget);
 return widget;
}
