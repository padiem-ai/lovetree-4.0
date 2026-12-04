import {parseTag,tagKey} from './tags.mjs';
export {AUTO_NEXT_ERROR_MS,AUTO_NEXT_ERROR_CODES,autoNextEnabled,setAutoNext,readRememberedScope,rememberScope,readRememberedArtist,rememberArtist,artistOfTag,tagOfArtist,hasArtistTag};

// #1352·#1360: 연속 재생은 기본 켜짐(선택만 이 기기에 기억), 재생 불가 오류는 잠시 뒤 다음으로 넘긴다.
const AUTO_NEXT_KEY='lt41.momentAutoNext';
const AUTO_NEXT_ERROR_MS=1500;
const AUTO_NEXT_ERROR_CODES=new Set(['100','101','150']);
const autoNextEnabled=()=>{try{return localStorage.getItem(AUTO_NEXT_KEY)!=='0';}catch{return true;}};
const setAutoNext=(on)=>{try{localStorage.setItem(AUTO_NEXT_KEY,on?'1':'0');}catch{}};
// #1845: 마지막으로 고른 보는 범위를 이 브라우저에 기억한다. 주소(#)에 범위가 있으면 주소가 이긴다.
const SCOPE_MEMORY_KEY='lt41.momentScope';
const readRememberedScope=()=>{try{const saved=JSON.parse(localStorage.getItem(SCOPE_MEMORY_KEY)||'null');if(saved?.scope==='all'||saved?.scope==='mine')return {scope:saved.scope,shareId:''};if(saved?.scope==='tree'&&/^[^\s/?#]{1,120}$/.test(String(saved.shareId||'')))return {scope:'tree',shareId:String(saved.shareId)};}catch{}return null;};
const rememberScope=(scope,shareId='')=>{try{localStorage.setItem(SCOPE_MEMORY_KEY,JSON.stringify({scope,shareId:scope==='tree'?String(shareId||''):''}));}catch{}};
// #1845 2번(아티스트별 보기): 고른 가수를 이 기기에 기억한다(보는 범위 기억과 같은 방식). 값이 없으면 전체다.
const ARTIST_MEMORY_KEY='lt41.momentArtist';
const ARTIST_TAG_PREFIX='가수:';
const readRememberedArtist=()=>{try{const saved=JSON.parse(localStorage.getItem(ARTIST_MEMORY_KEY)||'null');const value=typeof saved?.artist==='string'?saved.artist.trim():'';return value.length>=1&&value.length<=24?value:'';}catch{return '';}};
const rememberArtist=(artist)=>{try{if(artist)localStorage.setItem(ARTIST_MEMORY_KEY,JSON.stringify({artist}));else localStorage.removeItem(ARTIST_MEMORY_KEY);}catch{}};
const artistOfTag=(tag)=>String(tag||'').startsWith(ARTIST_TAG_PREFIX)?String(tag).slice(ARTIST_TAG_PREFIX.length):'';
const tagOfArtist=(artist)=>artist?ARTIST_TAG_PREFIX+artist:'';
// 꼬리표 판정은 tags.mjs의 parseTag·tagKey 한 벌이다 — 서버의 tag 필터(community-service moments)와 같은 기준.
const hasArtistTag=(keywords,tag)=>{const want=parseTag(tag);if(!want)return false;const key=tagKey(want.value);return (Array.isArray(keywords)?keywords:[]).some(raw=>{const p=parseTag(raw);return !!p&&p.kindId===want.kindId&&tagKey(p.value)===key;});};
