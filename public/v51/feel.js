'use strict';
// #3063 M4a-2(합치기표 G1): 감정 다섯 가지와 그 색. /v5/ 는 감정 셋(compose/base.js 의 glyphs · mood · tints)이라
// /v5/ 전역은 그대로 두고, /v51/ 의 화면은 이 도우미를 쓴다. 고르지 않은 순간은 5(기본 색).
// 여섯째 '다른 마음'(디자인 11판)은 번호 ETC(-2)다. 5보다 작아 "느낌을 골랐다"로 세어지고, 다섯 칸짜리 셈(n[k])에는 섞이지 않는다.
//   순간에는 둘이 남는다: shape = 색(다섯 가운데 하나 또는 '마음'), feel = 낱말(없으면 그 색의 이름). 낱말을 모르는 화면은 색만 읽거나 고르지 않은 것으로 본다.
const Feel51=(()=>{
 const ETC=-2,ETC_SHAPE='마음',FEELS=[0,1,2,3,4,ETC],glyphs=['하트','별','물방울','멋짐','귀여움'],tints=['#ff98be','#ffb454','#8aceff','#c3a3ff','#7fd69a','#cfc6b4'];
 tints[ETC]='#ff6b5e';
 const mood=m=>{if(m?.shape===ETC_SHAPE)return ETC;const i=glyphs.indexOf(m?.shape);return i<0?5:i};
 const shapeOf=k=>k===ETC?ETC_SHAPE:glyphs[k]||'',zero=()=>{const n=[0,0,0,0,0];n[ETC]=0;return n};
 const first=k=>[T('flutter'),T('joy'),T('touched'),T('feelCool'),T('feelCute')][k]||(k===ETC?T('feelMore'):'');
 // 회원이 쓴 글이라 태그가 될 글자는 뺀다.
 const plain=(v,most=8)=>typeof v==='string'?[...v.replace(/[<>&"'\x60\u0000-\u001f]/g,'').replace(/\s+/g,' ').trim()].slice(0,most).join(''):'';
 // 트리마다 바꾼 이름(looks.feelNames). 넓은 화면에서 그 트리를 보는 동안에만 쓴다.
 const given=k=>{if(typeof TreeWide!=='object'||!TreeWide.on()||typeof TreePage!=='object'||$('treePage').hidden)return '';return plain(TreePage.tree?.looks?.feelNames?.[k])};
 const feelName=k=>given(k)||first(k);
 const word=m=>mood(m)===5?'':plain(m?.feel);            // 고른 낱말. 없으면 빈 글
 const feelWord=m=>word(m)||feelName(mood(m));
 // 가장 많이 고른 느낌: 낱말이 있으면 낱말로 센다
 const top=(ms,call=first)=>{const c=new Map();for(const m of ms){const k=mood(m);if(k===5)continue;const w=word(m)||call(k),o=c.get(w)||{w,k,n:0};o.n++;c.set(w,o)}return [...c.values()].sort((a,b)=>b.n-a.n)[0]||null};
 const theme=m=>tints[mood(m)];
 // [다른 마음] 창(feelword.js)은 처음 누를 때 받는다. done(색 이름, 낱말)
 const more=(cur,done)=>void import('/v51/feelword.js').then(async m=>{await m.ready;m.open(cur,done)},()=>LT.toast(T('pleaseTryAgain')));
 return Object.freeze({ETC,ETC_SHAPE,FEELS,glyphs,tints,mood,feelName,first,theme,shapeOf,zero,word,feelWord,top,more,plain})
})();
