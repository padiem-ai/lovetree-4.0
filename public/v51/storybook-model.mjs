// #3063 이야기책: 보내기 전에 받는 사람이 볼 책을 그대로 만들어 보는 셈.
// server/v5-story-book-service.js 의 momentSnapshot 과 같은 규칙이다. 시험(storybook)이 서버가 돌려준 책과 견준다.
import {closedMemos,memoHeadFields} from '../v41/memo-heads.mjs';
export const LIMITS={bookBytes:60000,moments:200,memo:2000,note:500,title:100,momentTitle:80,link:500,links:8,perAccount:30,endMax:12*60*60};
const UNPRINTABLE=/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
const VIDEO=/^[A-Za-z0-9_-]{6,20}$/;
const MEDIA=/\.(?:jpe?g|png|gif|webp|avif|bmp|mp4|webm|mov|m4v)(?:[?#].*)?$/i;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const raw=v=>{
 if(typeof v!=='string')return '';
 const kept=Array.from(v).filter(ch=>ch==='\n'||ch==='\u200d'||!UNPRINTABLE.test(ch)).join('').trim();
 return /data:/i.test(kept)?'':kept
};
const tidy=(v,most)=>Array.from(raw(v)).slice(0,most).join('');
const noteOf=v=>{
 const kept=raw(v);if(kept.length<=LIMITS.note)return kept;
 const code=kept.charCodeAt(LIMITS.note-1);
 return kept.slice(0,code>=0xD800&&code<=0xDBFF?LIMITS.note-1:LIMITS.note)
};
export function videoOf(v){
 const text=String(v??'').trim();if(VIDEO.test(text))return text;
 const m=/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/.exec(text);
 return m?m[1]:''
}
function linkOf(v){
 if(typeof v!=='string')return '';
 const t=v.trim();
 return t.length<8||t.length>LIMITS.link||!/^https?:\/\//i.test(t)||MEDIA.test(t)||videoOf(t)?'':t
}
// 틱톡 영상 번호는 19자리라 글자로만 다룬다. 서버의 tiktokOf 와 같은 규칙이다.
const TIKTOK=/^https:\/\/(?:www\.|m\.)?tiktok\.com\/.*\/video\/(\d{19})(?:[/?#]|$)/,TIKTOK_HOST=/^https:\/\/(?:(?:www\.|m\.)?tiktok|v[mt]\.tiktok)\.com\//;
export function tiktokOf(m){
 const url=String(m?.url||'').trim();
 return m?.platform==='tiktok'&&typeof m.videoId==='string'&&/^\d{19}$/.test(m.videoId)&&TIKTOK_HOST.test(url)?m.videoId:TIKTOK.exec(url)?.[1]||''
}
const seconds=v=>{const n=Number(v);return !Number.isFinite(n)||n<0||n>LIMITS.endMax?0:Math.round(n*100)/100};
// 느낌 다섯(server/v5-tree-extras-service.js 의 V5_MOMENT_SHAPES 와 같다).
const SHAPES=['하트','별','물방울','멋짐','귀여움'];
// chosen: 메모를 넣기로 고른 순간 번호들. 고르지 않은 순간에는 글이 실리지 않는다.
// order: 책에 넣을 순간 번호를 넣을 차례대로. 없으면 트리 차례로 모두. cover: 표지 순간 번호(책에 담긴 영상 순간만).
// 탈락으로 표시한 순간(out)은 어느 쪽이든 담지 않고 outs 로 센다. left 는 영상도 링크도 없어 담기지 않은 수다.
export function snapshot(tree,extras,chosen=[],{order=null,cover=''}={}){
 const shut=closedMemos(extras);
 const pick=new Set(chosen),tr=Array.isArray(tree?.moments)?tree.moments:[],more=plain(extras?.moments)?extras.moments:{},moments=[];
 const all=order?order.map(id=>tr.find(m=>m&&m.id===id)):tr;let outs=0;
 for(const m of all){
  if(!m||typeof m.id!=='string')continue;
  const x=plain(more[m.id])?more[m.id]:{};if(x.out===true){outs++;continue}
  const videoId=videoOf(m.url||m.externalUrl||''),links=[];
  const push=v=>{const l=linkOf(v);if(l&&!links.includes(l)&&links.length<LIMITS.links)links.push(l)};
  for(const l of Array.isArray(m.links)?m.links:[]){if(typeof l==='string')push(l);else if(plain(l))push(l.url||l.href||'')}
  if(!videoId)push(m.url||m.externalUrl||'');
  if(!videoId&&!links.length)continue;
  const item={id:m.id};
  if(videoId){
   const start=seconds(x.start??m.startSeconds??0),end=Math.max(start,seconds(x.end??m.endSeconds??start));
   Object.assign(item,{videoId,start,end});if(x.whole===true)item.whole=true
  }
  const tiktok=videoId?'':tiktokOf(m);
  if(tiktok){
   const start=seconds(m.startSeconds??0);
   Object.assign(item,{tiktok,start,end:Math.max(start,seconds(m.endSeconds??start))});if(m.startSeconds==null&&m.endSeconds==null)item.whole=true
  }
  // #3192: 고르지 않은 순간의 제목이 메모에서 옮겨 간 것이면 싣지 않는다(서버와 같은 규칙).
  const title=!pick.has(m.id)&&memoHeadFields(m,shut.get(m.id)).includes('title')?'':tidy(m.title||'',LIMITS.momentTitle);if(title)item.title=title;
  item.links=links;
  if(pick.has(m.id)){
   const memo=tidy(x.memo,LIMITS.memo),note=noteOf(m.note);
   if(note)item.note=note;
   if(memo&&memo!==note)item.memo=memo
  }
  // 느낌 · 세로 · 담은 날은 메모를 고르지 않아도 책에 들어간다(서버와 같은 규칙). 틱톡은 늘 세로이고, 담은 날을 모르면 지어내지 않는다.
  if(SHAPES.includes(x.shape))item.shape=x.shape;
  if(tiktok||(typeof x.vertical==='boolean'?x.vertical:m.mediaMetadata?.vertical===true||/\/shorts\//.test(String(m.url||''))))item.vertical=true;
  if(Number.isSafeInteger(x.at)&&x.at>0)item.at=x.at;
  moments.push(item)
 }
 return {title:tidy(tree?.title||'',LIMITS.title),...(cover&&moments.some(m=>m.id===cover&&m.videoId)?{cover}:{}),moments,left:all.length-moments.length-outs,outs}
}
export const bytesOf=b=>new TextEncoder().encode(JSON.stringify({title:b.title,moments:b.moments,...(b.cover?{cover:b.cover}:{})})).length;
// 읽을 시간: 5초쯤, 글이 길면 9초까지.
export const readSeconds=item=>Math.min(9,5+Math.max(0,((item?.note||'')+(item?.memo||'')).length-24)/10);
// 재생기에 줄 구간. end 0 은 영상이 끝날 때까지. 서버는 끝을 모르면 end 를 start 와 같게 준다.
export function clipOf(item,quick){
 const start=item.start||0,stop=!item.whole&&item.end>start?item.end:0,film=item.tiktok?{id:item.id,kind:'tiktok',videoId:item.tiktok}:{id:item.videoId};
 if(!quick)return {...film,start,end:stop};
 const end=start+readSeconds(item);
 return {...film,start,end:stop?Math.min(stop,end):end}
}
