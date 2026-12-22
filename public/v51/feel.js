'use strict';
// #3063 M4a-2(합치기표 G1): 감정 다섯 가지와 그 색. /v5/ 는 감정 셋(compose/base.js 의 glyphs · mood · tints)이라
// /v5/ 전역은 그대로 두고, /v51/ 의 전체 지도(detail.js)와 마인드맵(limone/views/mind.js)만 이 도우미를 쓴다.
// 값은 디자인 v6.17 의 compose/base.js · compose/art.js 그대로다. 고르지 않은 순간은 5(기본 색).
const Feel51=(()=>{
 const glyphs=['하트','별','물방울','멋짐','귀여움'],tints=['#ff98be','#ffb454','#8aceff','#c3a3ff','#7fd69a','#cfc6b4'];
 const mood=m=>{const i=glyphs.indexOf(m?.shape);return i<0?5:i};
 const feelName=k=>[T('flutter'),T('joy'),T('touched'),T('feelCool'),T('feelCute')][k]||'';
 const theme=m=>tints[mood(m)];
 return Object.freeze({glyphs,tints,mood,feelName,theme})
})();
