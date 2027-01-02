'use strict';
// 12판: 캐릭터는 늘 움직입니다. 어느 화면이든 리모네 그림이면 저절로 좌우·위아래로 움직입니다.
//   따로 정한 움직임이 있으면 그것이 먼저입니다(:where 라 힘이 가장 약합니다). transform 은 건드리지 않고 translate·rotate 만 씁니다.
//   움직임 줄이기는 우리 설정(@container style(--calm:1))만 따릅니다.
(()=>{
 if(globalThis.ALIVE)return;
 const I=k=>':where(img[src*="/lemon/'+k+'"],img[src*="/cosmos/sit_'+k+'"],img[src*="/act/'+k+'"])',css=`
@keyframes alvBob{0%,100%{translate:0 2%;rotate:-3deg}50%{translate:0 -5%;rotate:3deg}}
@keyframes alvSide{0%,100%{translate:-4% 0;rotate:-5deg}50%{translate:4% 0;rotate:5deg}}
@keyframes alvHop{0%,56%,100%{translate:0 0;rotate:0deg}14%{translate:-2% -8%;rotate:-5deg}28%{translate:0 0;rotate:0deg}42%{translate:2% -6%;rotate:5deg}}
@keyframes alvWalk{0%,100%{translate:-5% 0;rotate:-3deg}25%{translate:0 -4%;rotate:2deg}50%{translate:5% 0;rotate:3deg}75%{translate:0 -4%;rotate:-2deg}}
@keyframes alvDoze{0%,100%{translate:0 1%;rotate:-6deg}50%{translate:0 -2%;rotate:4deg}}
:where(img[src*="/lemon/"]:not([src*="/film/"],[src*="/crew/"])){animation:alvBob 3.2s ease-in-out infinite}
${I('wave')}{animation:alvBob 2.9s ease-in-out infinite}${I('heart')}{animation:alvSide 3s ease-in-out infinite}${I('laugh')}{animation:alvHop 2.3s ease-in-out infinite}${I('glasses')}{animation:alvWalk 4.6s ease-in-out infinite}${I('phones')}{animation:alvSide 1.9s ease-in-out infinite}${I('rewind')}{animation:alvWalk 3.8s ease-in-out infinite}${I('sleep')}{animation:alvDoze 4.8s ease-in-out infinite}
@container style(--calm:1){:where(img[src*="/lemon/"]){animation:none!important}}
@media print{img{animation:none!important}}`;
 const s=new CSSStyleSheet();s.replaceSync(css);globalThis.ALIVE=s;
 const put=r=>{try{if(!r.adoptedStyleSheets.includes(s))r.adoptedStyleSheets=[s,...r.adoptedStyleSheets]}catch{}};      // 맨 앞에 붙인다: 맨 뒤는 대문 스타일 자리다(main.js 23행)
 put(document);
 // 늦게 받으므로 이미 만들어져 있던 방에도 넣는다(방 안의 방까지)
 const seen=new WeakSet(),rooms=r=>{for(const e of r.querySelectorAll('*')){if(e.shadowRoot&&!seen.has(e.shadowRoot)){seen.add(e.shadowRoot);put(e.shadowRoot);rooms(e.shadowRoot)}}};
 rooms(document);
 // 그 뒤에 생기는 방은 attachShadow 에서 넣는다
 const old=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){const r=old.call(this,o);queueMicrotask(()=>put(r));return r}
})();
