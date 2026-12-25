'use strict';
// #3063 M4a-2(합치기표 G1): 감정 다섯 가지와 그 색. /v5/ 는 감정 셋(compose/base.js 의 glyphs · mood · tints)이라
// /v5/ 전역은 그대로 두고, /v51/ 의 전체 지도(detail.js)와 마인드맵(limone/views/mind.js)만 이 도우미를 쓴다.
// 값은 디자인 v6.17 의 compose/base.js · compose/art.js 그대로다. 고르지 않은 순간은 5(기본 색).
const Feel51=(()=>{
 const glyphs=['하트','별','물방울','멋짐','귀여움'],tints=['#ff98be','#ffb454','#8aceff','#c3a3ff','#7fd69a','#cfc6b4'];
 const mood=m=>{const i=glyphs.indexOf(m?.shape);return i<0?5:i};
 const first=k=>[T('flutter'),T('joy'),T('touched'),T('feelCool'),T('feelCute')][k]||'';
 // 트리마다 바꾼 이름(looks.feelNames). 넓은 화면에서 그 트리를 보는 동안에만 쓴다. 회원이 쓴 글이라 태그가 될 글자는 뺀다.
 const given=k=>{if(typeof TreeWide!=='object'||!TreeWide.on()||typeof TreePage!=='object'||$('treePage').hidden)return '';const v=TreePage.tree?.looks?.feelNames?.[k];return typeof v==='string'?v.replace(/[<>&"'\x60\u0000-\u001f]/g,'').replace(/\s+/g,' ').trim().slice(0,8):''};
 const feelName=k=>given(k)||first(k);
 const theme=m=>tints[mood(m)];
 return Object.freeze({glyphs,tints,mood,feelName,first,theme})
})();
