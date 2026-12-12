// #1859: 사진·글 순간은 선택한 경우에만 보이며, 재생되는 영상과 구분한다.
import {youtubeIdFrom} from './youtube-id.mjs';
import {t} from './i18n/index.mjs';

export const STILL_MOMENT_KEY='lt41.momentIncludeStill';
export const STILL_MOMENT_MS=6000;
export const VIDEOS_PER_STILL=4;
export const readIncludeStill=()=>{try{return localStorage.getItem(STILL_MOMENT_KEY)==='1';}catch{return false;}};
export const rememberIncludeStill=on=>{try{localStorage.setItem(STILL_MOMENT_KEY,on?'1':'0');}catch{}};

// #2271: 순간 보기 비율 고르기(전체·세로·가로). 기본은 '전체'(대표 결정). 고른 값은 이 기기에 기억한다(try/catch).
export const MOMENT_ORIENTATIONS=['all','portrait','landscape'];
export const ORIENTATION_KEY='lt41.momentsOrientation';
export const readMomentOrientation=()=>{try{const value=localStorage.getItem(ORIENTATION_KEY);return MOMENT_ORIENTATIONS.includes(value)?value:'all';}catch{return 'all';}};
export const rememberMomentOrientation=value=>{try{localStorage.setItem(ORIENTATION_KEY,MOMENT_ORIENTATIONS.includes(value)?value:'all');}catch{}};
export const orientationNames={all:t('explore.orientationAll'),portrait:t('explore.orientationPortrait'),landscape:t('explore.orientationLandscape')};

// 운영 응답의 lt_ 값은 11자리 유튜브 주소 모양의 대체 식별자다.
// 실제 영상 판정과 목록 중복 방지 식별자는 서로 다른 규칙이다.
export function playableMomentVideoId(item){
 const value=String(item?.videoId??youtubeIdFrom(item?.url||item?.externalUrl||'',{allowThumbnail:false})).trim();
 // API가 이미 영상 ID를 검증한다. 기존 실제 영상 재생 경로의 계약은 그대로 둔다.
 return value&&!value.startsWith('lt_')?value:'';
}
export const momentFeedKey=item=>String(item?.videoId||item?.id||'').trim();
// #2627: 미리보기 재사용·댓글 초안은 순간 단위로 본다 — 같은 영상이어도 구간이 다르면 다른 순간이다.
export const momentItemKey=item=>{const id=String(item?.id||'').trim();return id?`${String(item?.shareId||'').trim()}:${id}`:momentFeedKey(item);};
export function stillMomentPresentation(item){
 // 대체 주소를 재생할 수 없는 영상으로 그리지 않는다. 실제 사진 주소가 있으면 유지한다.
 const synthetic=String(item?.videoId||'').startsWith('lt_');
 const thumbnail=String(item?.thumbnail||'');
 const fakeThumb=synthetic&&youtubeIdFrom(thumbnail)===item.videoId;
 return {...item,videoId:'',url:synthetic?'':item?.url||'',thumbnail:fakeThumb?'':thumbnail};
}

// 영상의 순서를 보존하며 네 개를 본 뒤 사진·글 하나를 넣는다.
// 페이지 사이의 사진·글 후보와 영상 횟수를 기억한다. 영상이 하나도 없는 범위는
// 끝까지 조회한 뒤 사진·글을 보여 주고, 네 개 미만인 짧은 목록은 끝에 하나를 허용한다.
export function createStillMomentMixer(){
 let pending=[],videos=0,sinceStill=0,shownStill=0;
 function reset(){pending=[];videos=0;sinceStill=0;shownStill=0;}
 function append(rows,{include=false,exhausted=false,visible=()=>true}={}){
  const real=rows.filter(playableMomentVideoId);
  if(!include)return real;
  pending.push(...rows.filter(item=>!playableMomentVideoId(item)));
  pending=pending.filter(visible);
  const result=[];
  const takeStill=()=>{if(!pending.length)return;result.push(pending.shift());shownStill+=1;sinceStill=0;};
  for(const item of real){
   result.push(item);videos+=1;sinceStill+=1;
   if(sinceStill>=VIDEOS_PER_STILL)takeStill();
  }
  if(exhausted){
   if(videos===0)result.push(...pending);
   else if(shownStill===0&&sinceStill>0)takeStill();
   pending=[];
  }
  return result;
 }
 return {append,reset,hasPending:()=>pending.length>0};
}

// 실제 시간 기준 6초. 사용자가 건드리면 남은 시간에서 멈추고, 다음 순간에 새로 시작한다.
export function createStillMomentTimer({paint,advance,canRun=()=>true,now=()=>performance.now(),schedule=(fn,ms)=>setInterval(fn,ms),cancel=id=>clearInterval(id)}){
 let interval=null,deadline=0,remaining=0,mode='hidden';
 const clear=()=>{if(interval!==null)cancel(interval);interval=null;};
 const draw=()=>paint({mode,seconds:Math.ceil(remaining/1000)});
 function stop(){clear();mode='hidden';remaining=0;draw();}
 function pause(){
  if(mode!=='running')return;
  remaining=Math.max(0,deadline-now());clear();mode='paused';draw();
 }
 function start(auto=true){
  clear();remaining=STILL_MOMENT_MS;mode=auto?'running':'repeat';deadline=now()+remaining;draw();
  if(!auto)return;
  interval=schedule(()=>{
   if(mode!=='running')return;
   if(!canRun()){pause();return;}
   remaining=Math.max(0,deadline-now());
   if(remaining===0){clear();mode='paused';draw();advance();return;}
   draw();
  },100);
 }
 return {start,stop,pause};
}

