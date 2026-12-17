'use strict';
// 카드가 마우스 쪽으로 기울고 놓으면 출렁이며 돌아온다. 사진은 반대로 조금 밀려 깊이가 생긴다.
// 원본: 57_리빙글라스_모먼트카드 class LivingCard 267 (가로 8도 · 세로 6도 · 당김 0.13 · 감쇠 0.74 · 사진 -7px). 마우스일 때만, 한 번에 하나만.
(()=>{
 const pick='.treeCard,.momentCard,.plot';let el=null,goal=[0,0],now=[0,0],speed=[0,0],raf=0;
 const put=()=>{el.style.transform=now[0]||now[1]?'perspective(820px) rotateY('+now[0]*8+'deg) rotateX('+-now[1]*6+'deg)':'';el.style.setProperty('--px',-now[0]*7+'px');el.style.setProperty('--py',-now[1]*7+'px')};
 function run(){
   raf=0;if(!el?.isConnected){el=null;return}
   for(const i of [0,1]){speed[i]=(speed[i]+(goal[i]-now[i])*.13)*.74;now[i]+=speed[i]}
   if(Math.abs(speed[0])+Math.abs(speed[1])<.0008&&Math.abs(goal[0]-now[0])+Math.abs(goal[1]-now[1])<.002){now=[...goal];put();if(!goal[0]&&!goal[1])el=null;return}
   put();raf=requestAnimationFrame(run)
 }
 const wake=()=>{raf||=requestAnimationFrame(run)};
 document.addEventListener('pointermove',e=>{
   if(e.pointerType!=='mouse'||reduced()||Planting.on)return;
   const on=e.buttons?null:e.target.closest?.(pick);
   if(!on){if(el){goal=[0,0];wake()}return}
   if(on!==el){if(el){now=[0,0];put()}el=on;now=[0,0];speed=[0,0]}
   const r=el.getBoundingClientRect();goal=[clamp((e.clientX-r.left)/r.width*2-1,-1,1),clamp((e.clientY-r.top)/r.height*2-1,-1,1)];wake()
 });
 document.addEventListener('pointerleave',()=>{if(el){goal=[0,0];wake()}})
})();
