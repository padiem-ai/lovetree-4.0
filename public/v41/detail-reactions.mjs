// #2347: 순간 상세 판 공용 반응 줄 — 보드·책·트리·지도 상세 판이 같은 한 벌을 쓴다.
// ♡는 그 순간의 공감(moment-reaction), 💬는 그 순간의 댓글(moment-comments)을 셸에 맡긴다.
// 셸(community-panel)은 부모 창에 같은 이름의 메시지 핸들러가 있어야만 동작한다.
// 공개 트리(방문·내 공개 트리)일 때만 보이고, 비공개 내 트리에서는 자리도 만들지 않는다.
import {createCommunityApi} from './community-api.mjs';
import {t} from './i18n/index.mjs';
import {MSG,isShellMessage} from './frame-messages.mjs';
import {currentPublicShare,ownPublicShare,ownTreeId} from './same-moment-appeal.mjs';

const MOMENT_ID=/^[A-Za-z0-9_-]{1,80}$/;

// 셸이 듣는 메시지 이름은 frame-messages.js의 momentComments와 같은 값을 쓴다.
// 셸이 듣는 이름은 표 한 벌(MSG.momentComments)에서 읽는다.

function countText(value){
 const n=Number(value);
 return Number.isFinite(n)&&n>0?String(n):'';
}

let stylePromise=null;
function ensureStyle(doc){
 if(!doc?.head?.append)return Promise.resolve();
 if(stylePromise)return stylePromise;
 stylePromise=new Promise(resolve=>{
  const existing=doc.getElementById?.('lt-detail-reactions-style');
  if(existing){resolve();return;}
  const link=doc.createElement('link');
  link.id='lt-detail-reactions-style';link.rel='stylesheet';link.href='/v41/detail-reactions.css';
  link.addEventListener?.('load',resolve,{once:true});
  link.addEventListener?.('error',resolve,{once:true});
  doc.head.append(link);
  if(link.sheet)resolve();
 });
 return stylePromise;
}

// 공개 주소(방문·내 공개 트리)를 확인한 뒤에만 줄을 그린다. 확인 전에는 아무것도 만들지 않는다.
export async function mountDetailReactions({anchor,momentId,win=window,api}={}){
 if(!anchor?.isConnected||!MOMENT_ID.test(String(momentId||'')))return null;
 const doc=anchor.ownerDocument;
 const shareId=currentPublicShare(win);
 let resolved=shareId;
 if(!resolved&&ownTreeId(win)){
  try{resolved=await ownPublicShare(win,api||createCommunityApi());}catch{resolved='';}
 }
 if(!resolved||!anchor.isConnected)return null;
 // 스타일이 닿기 전에 칩을 만들면 누름 영역이 준비되지 않은 채로 재어진다. 읽힌 뒤에 만든다.
 await ensureStyle(doc);
 if(!anchor.isConnected)return null;
 let slot=anchor.nextElementSibling?.classList?.contains('lt-detail-reactions-slot')?anchor.nextElementSibling:null;
 if(!slot){
  slot=doc.createElement('div');
  slot.className='lt-detail-reactions-slot';
  anchor.after(slot);
 }
 slot.replaceChildren();
 const line=doc.createElement('div');
 line.className='lt-detail-reactions';
 line.dataset.momentId=momentId;
 const heart=doc.createElement('button');
 heart.type='button';heart.className='lt-detail-reaction lt-detail-heart';
 heart.dataset.ltDetailHeart='1';heart.dataset.momentId=momentId;
 heart.setAttribute('aria-pressed','false');
 heart.setAttribute('aria-label',t('detail.reactHeartAria'));
 heart.textContent='♡';
 const comments=doc.createElement('button');
 comments.type='button';comments.className='lt-detail-reaction lt-detail-comments';
 comments.dataset.ltDetailComments='1';comments.dataset.momentId=momentId;
 comments.setAttribute('aria-haspopup','dialog');
 comments.setAttribute('aria-label',t('detail.reactCommentsOpenAria'));
 comments.textContent=t('shell.visitComments');
 const note=doc.createElement('p');
 note.className='lt-detail-reaction-note';note.setAttribute('role','status');note.hidden=true;
 line.append(heart,comments,note);
 slot.append(line);
 const client=api||createCommunityApi();
 const paint=()=>{
  const hearts=countText(line.dataset.hearts);
  heart.textContent=(line.dataset.hearted==='true'?'♥':'♡')+(hearts?' '+hearts:'');
  heart.setAttribute('aria-pressed',String(line.dataset.hearted==='true'));
  heart.setAttribute('aria-label',t('detail.reactHeartAria')+(hearts?' · '+t('shell.visitHeartAria',{count:Number(hearts)}):''));
  const total=countText(line.dataset.comments);
  comments.textContent=t('shell.visitComments')+(total?' '+total:'');
  comments.setAttribute('aria-label',t('detail.reactCommentsCountAria',{count:Number(total||0)}));
 };
 // 셸에서 쓴 댓글·반응 수를 받으면 이 줄의 칩도 같은 수로 다시 그린다(쓴 뒤 칩 수가 낡지 않게).
 const onStatsMessage=event=>{
  if(!line.isConnected){win.removeEventListener?.('message',onStatsMessage);return;}
  if(!isShellMessage(event))return;
  const data=event.data;
  if(data.type!==MSG.momentStats||data.shareId!==resolved||data.momentId!==momentId)return;
  if(Number.isFinite(Number(data.comments)))line.dataset.comments=String(Math.max(0,Number(data.comments)||0));
  if(Number.isFinite(Number(data.hearts)))line.dataset.hearts=String(Math.max(0,Number(data.hearts)||0));
  if('hearted' in data)line.dataset.hearted=String(data.hearted===true);
  paint();
 };
 win.addEventListener?.('message',onStatsMessage);
 heart.onclick=async()=>{
  // #2925: 누르자마자 수·눌림을 바꾸고, 서버가 실패하면 되돌린다.
  const prev={hearts:line.dataset.hearts||'',hearted:line.dataset.hearted||'false',comments:line.dataset.comments||''};
  const wasOn=heart.getAttribute('aria-pressed')==='true';
  const enabled=!wasOn;
  const prevHearts=Number(prev.hearts||0)||0;
  line.dataset.hearts=String(Math.max(0,prevHearts+(enabled?1:-1)));
  line.dataset.hearted=String(enabled);
  paint();
  heart.disabled=true;
  const restore=()=>{
   line.dataset.hearts=prev.hearts;line.dataset.hearted=prev.hearted;line.dataset.comments=prev.comments;
   paint();heart.disabled=false;
  };
  let answer;
  try{answer=await client.momentReact(resolved,momentId,enabled);}
  catch{restore();note.textContent=t('explore.reactFailed');note.hidden=false;return;}
  heart.disabled=false;
  if(answer.code==='login_required'){restore();return;}
  if(!answer.ok||!Number.isFinite(answer.hearts)){
   restore();
   note.textContent=answer.message||t('explore.reactFailed');
   note.hidden=false;return;
  }
  line.dataset.hearts=String(answer.hearts);
  line.dataset.hearted=String(!!answer.hearted);
  line.dataset.comments=String(Number(answer.comments||line.dataset.comments||0));
  note.hidden=true;paint();
 };
 comments.onclick=()=>{
  try{
   const top=win.parent!==win?win.parent:win;
   const detail={type:MSG.momentComments,shareId:resolved,momentId};
   // 내 트리 문맥이면 셸이 주인 길로 여는 데 쓰는 트리 번호를 함께 보낸다(방문 문맥에서는 비어 있다).
   const treeId=ownTreeId(win);
   if(treeId)detail.treeId=treeId;
   top.postMessage(detail,top.location.origin);
  }catch{}
 };
 try{
  const stats=await client.momentStats(resolved,momentId);
  if(!anchor.isConnected||!line.isConnected)return line;
  if(stats&&stats.ok){
   line.dataset.hearts=String(Number(stats.hearts||0));
   line.dataset.hearted=String(!!stats.hearted);
   line.dataset.comments=String(Number(stats.comments||0));
   paint();
  }else{
   note.textContent=t('detail.reactLoadFailed');
   note.hidden=false;
  }
 }catch{
  if(anchor.isConnected)note.hidden=false;
 }
 return line;
}
