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

export function currentPublicShare(win=window){
 try{
  const location=win.parent!==win?win.parent.location:win.location;
  return stageShareId(location.hash)||location.pathname.match(/^\/t\/([A-Za-z0-9_-]{20,64})(?:\/|$)/)?.[1]||'';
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
  dialog.addEventListener('close',()=>{if(button.isConnected)button.focus({preventScroll:true});});
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
  doc.body.append(dialog);
  return dialog;
 }
 button.addEventListener('click',async()=>{
  const s=currentShare,m=currentMoment,active=++serial;
  const shell=ensureDialog(),list=shell.querySelector('.lt-same-moment-list');
  list.replaceChildren();
  if(!shell.open)shell.showModal();
  let answer;try{answer=await api.sameMomentTrees(s,m);}catch{return;}
  if(!shell.open||active!==serial||s!==currentShare||m!==currentMoment||!answer?.ok||!Array.isArray(answer.items))return;
  const nodes=[];
  for(const item of answer.items){
   if(!ID.test(String(item?.shareId||'')))continue;
   const link=doc.createElement('a');link.className='lt-same-moment-tree';
   link.href='/t/'+encodeURIComponent(item.shareId);link.target='_top';
   link.textContent=String(item.title||'공개 트리').trim().slice(0,100)||'공개 트리';
   link.setAttribute('aria-label',link.textContent+' · 공개 트리 감상');
   nodes.push(link);
  }
  list.replaceChildren(...nodes);
 });
 void show();
 return {show,clear,destroy(){clear();button.remove();dialog?.remove();}};
}
