import {t} from './i18n/index.mjs';
import {el} from './community-moment-dom.mjs';

export function createMomentReactions({api,current,notify,memberLogin}){
 let liked=false,heartButton=null,heartCount=null,commentsCount=null,commentsButton=null,addButton=null;
 const setLiked=(value)=>{
  liked=!!value;
  if(!heartButton)return;
  heartButton.querySelector('.moments-rail-icon').textContent=liked?'♥':'♡';
  heartButton.classList?.toggle?.('is-liked',liked);
  heartButton.setAttribute('aria-pressed',String(liked));
 };
 // #1098 2단계: 그 순간의 ♡·댓글 수 — 공개 숫자 규칙(#824 결정 7)을 그대로, 3 미만은 숫자를 남기지 않는다.
 const momentStats={hearts:0,comments:0};
 const paintCount=(span,value)=>{if(span)span.textContent=Number(value)>=3?String(value):'';};
 const paintCounts=()=>{paintCount(heartCount,momentStats.hearts);paintCount(commentsCount,momentStats.comments);};
 const applyStats=(answer)=>{
  if(!answer)return;
  if(Number.isFinite(answer.hearts))momentStats.hearts=Number(answer.hearts);
  if(Number.isFinite(answer.comments))momentStats.comments=Number(answer.comments);
  if('hearted' in answer)setLiked(!!answer.hearted);
  paintCounts();
 };
 async function loadStats(){
  const item=current();if(!item||!item.shareId||!item.id||!api||typeof api.momentStats!=='function')return;
  const answer=await api.momentStats(item.shareId,item.id);
  if(!answer.ok||current()!==item)return; // 모양이 다른 응답(모의 응답)·넘겨 뒤 늦게 온 응답은 조용히 버린다
  applyStats(answer);
 }
 // #1918 13번: '내 순간'의 공유 안 한 순간은 공개 공감·댓글을 받을 수 없다 — 눌린 척하지 않고 쉬운 말로 알린다.
 const unsharedNotice=what=>notify?.(t('explore.unsharedHeartNotice', {what}));
 async function toggleHeart(){
  const item=current();if(!item)return;
  if(!item.shareId){unsharedNotice(t('explore.reactionNoun'));return;}
  if(!item.id||!api||typeof api.momentReact!=='function')return setLiked(!liked);
  const enabled=!liked;
  const prevLiked=liked,prevHearts=momentStats.hearts;
  // #2925: 누르자마자 눌림·수를 바꾸고, 서버가 막으면 되돌린다.
  setLiked(enabled);
  momentStats.hearts=Math.max(0,prevHearts+(enabled?1:-1));
  paintCounts();
   let answer;
   try{answer=await api.momentReact(item.shareId,item.id,enabled);}catch{answer={ok:false,status:0,code:'offline',message:''};}
   // #1918 41번: 누르고 바로 넘기면 늦게 온 응답이 다음 순간의 ♡를 바꿨다. 응답은 그 순간을 보고 있을 때만 화면에 반영한다
   // (돌아오면 그 순간의 수를 다시 읽는다).
   if(current()!==item)return;
   if(answer.ok){applyStats(answer);return;}
   setLiked(prevLiked);momentStats.hearts=prevHearts;paintCounts(); // 막히면 되돌리고 서버 응답 안내를 그대로 보여 준다
   if(answer.code==='login_required')return;
  notify?.((answer&&answer.message)||(answer.status===401?t('explore.loginToReact'):t('explore.reactFailed')));
  if(answer.status===401)memberLogin?.();
 }
 function attachRailButtons(railButtons,rail){
 for(const spec of railButtons){
  const button=el('button','moments-rail-button');
  button.type='button';button.setAttribute('aria-label',spec.label);
  const icon=typeof spec.icon==='string'?el('span','moments-rail-icon',spec.icon):spec.icon;
  if(typeof spec.icon!=='string')icon.setAttribute('class','moments-rail-svg');
  button.append(icon,el('span','moments-rail-label',spec.label));
  if(spec.openEntry)button.setAttribute('data-assist-open',spec.openEntry);
  if(spec.action)button.onclick=spec.action;
  else{button.disabled=true;button.title=t('explore.rankLater');button.setAttribute('aria-disabled','true');}
  if(spec.kind==='heart'){button.classList?.add?.('is-heart');heartButton=button;setLiked(false);heartCount=el('span','moments-rail-count','');button.append(heartCount);}
  if(spec.kind==='comments'){commentsCount=el('span','moments-rail-count','');button.append(commentsCount);commentsButton=button;}
  if(spec.kind==='add')addButton=button;
  rail.append(button);
 }
 return {commentsButton,addButton};
 }
 return {setLiked,paintCounts,loadStats,toggleHeart,unsharedNotice,momentStats,attachRailButtons};
}
