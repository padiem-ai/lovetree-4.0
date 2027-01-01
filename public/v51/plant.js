'use strict';
// 5.1 의 심기. 5 의 것(/v5/plant.js)에서 갈라져 확정 디자인 v7.12 의 느낌 다섯 색과 [모두에게 공개]를 더했다.
// 내 공간에 심기. 원본: 20261213_Astra_심고_우리사이트로/planting.js 20~125 (시간과 곡선은 그대로, 나무의 모양만 리모네로).
//   0~470 나무가 심는 자리로 → ~1230 가지를 따라 빛이 이름으로 모임 → 680~1710 이름이 빛남 → 1010~2090 뿌리가 자람 → 2060 단추
// 나무는 다시 그리지 않는다. 심기 → 가입 → 나의 공간의 카드까지 같은 그림이 옮겨 가 앉는다.
const Planting=(()=>{
 const W=640,H=560,CX=320,CY=366,NS='http://www.w3.org/2000/svg',box=$('planting'),carrier=$('carrier'),acts=$('plantActs');
 // 이미 심은 것을 다시 누르면 하나 더 만들지 않고 그 트리로 간다(바꾼 것이 있으면 새 트리다).
 const mineKey=()=>'sown.'+(Store.nick||''),sign=t=>t.name+'|'+t.moments.map(m=>(m.videoId||m.id)+':'+m.hit+':'+(m.note||'')).join()+(t.worn?'|'+t.worn:''),sown=t=>{const k=Store.nick&&readJson(mineKey(),{})[sign(t)];return k&&Store.trees.some(x=>x.key===k)?k:''},note=(t,key)=>{if(!key||!Store.nick)return;const rows=Object.entries(readJson(mineKey(),{})).slice(-40);storeLocal(mineKey(),JSON.stringify(Object.fromEntries([...rows,[sign(t),key]])))};
 const theme=m=>Feel51.mood(m)<5?Feel51.tints[Feel51.mood(m)]:'#8fbf78';
 const svg=(tag,attr)=>{const n=document.createElementNS(NS,tag);for(const k in attr)n.setAttribute(k,attr[k]);return n};
 let current=null,work=null,timer=0,frame=0,flight=null;

 // 나무 그림 하나: 레몬 친구와 이름에서 순간마다 가지가 뻗는다. rooted 면 이미 자란 뿌리까지.
 function art(tree,rooted=false){
   if(tree.play?.mode==='둘이서'&&tree.moments.length>1)return twin(tree,rooted);
   const all=tree.moments,n=Math.min(10,all.length),list=all.slice(0,n),el=LT.el('div','sapling'),s=svg('svg',{viewBox:'0 0 '+W+' '+H}),inner=n>5?Math.floor(n*.4):0,size=n<4?158:n<6?132:104;
   el.append(s);el.arcs=[];
   list.forEach((m,i)=>{
     const low=i<inner,k=low?i:i-inner,c=low?inner:n-inner,span=c===1?0:c===2?84:c===3?124:low?118:164,a=(-90-span/2+(c===1?0:span*k/(c-1)))*Math.PI/180;
     const x=CX+Math.cos(a)*(low?168:n>5?262:236),y=CY+Math.sin(a)*(low?158:n>5?292:246)+(n>5&&!low?0:8);
     const path=svg('path',{d:'M'+CX+' '+(CY-16)+' Q'+(CX+(x-CX)*.16)+' '+(y+(CY-y)*.36)+' '+x+' '+(y+10),stroke:theme(m),'stroke-width':4.5});
     s.append(path);el.arcs.push({path,color:theme(m)});
     const card=LT.el('i'),img=LT.pic(LT.el('img'),m);img.alt='';card.append(img);card.style.cssText='left:'+x+'px;top:'+y+'px;width:'+size+'px;--c:'+theme(m);el.append(card)
   });
   const lemon=LT.el('img','who');lemon.src=LT.lemon(tree.characterId);lemon.alt='';el.append(lemon,LT.el('b','',tree.name));
   if(rooted)roots(el,n,false);
   return el
 }
 // 원본: 20261213_둘의트리심기_시연/plant.js — 두 줄기가 땅에서 따로 나와 세 번 엇갈리고 2.2초에 다 자란다. 순간은 가지 끝에 하나씩 붙는다.
 function twin(tree,rooted){
   const list=tree.moments.slice(0,6),n=list.length,el=LT.el('div','sapling twin'),s=svg('svg',{viewBox:'0 0 '+W+' '+H}),tint=['#57c4f5','#ffc93c'],base=H-152,top=78,at=(side,t)=>[CX+(side?1:-1)*Math.cos(t*Math.PI*3)*(40-t*16),base-(base-top)*t];
   el.append(s);el.arcs=[];
   for(const side of [0,1]){let d='';for(let k=0;k<=60;k++){const [x,y]=at(side,k/60);d+=(k?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)}const p=svg('path',{d,stroke:tint[side],'stroke-width':13,pathLength:1,class:'stem'});s.append(p);if(!rooted&&!reduced())p.animate([{strokeDasharray:'1',strokeDashoffset:1},{strokeDasharray:'1',strokeDashoffset:0}],{duration:2200,easing:'cubic-bezier(.4,0,.3,1)',fill:'backwards'})}
   list.forEach((m,i)=>{
     const side=i%2,t=.24+.72*i/Math.max(1,n-1)*.94,[sx,sy]=at(side,t),x=CX+(side?1:-1)*(150+(i%4<2?24:0)),y=sy-34,path=svg('path',{d:'M'+sx+' '+sy+' Q'+(sx+(x-sx)*.5)+' '+(sy+6)+' '+x+' '+y,stroke:tint[side],'stroke-width':6,pathLength:1});
     s.append(path);el.arcs.push({path,color:tint[side]});const card=LT.el('i'),img=LT.pic(LT.el('img'),m);img.alt='';card.append(img);card.style.cssText='left:'+x+'px;top:'+y+'px;width:'+(n>4?118:138)+'px;--c:'+tint[side];el.append(card);
     if(!rooted&&!reduced()){const late=2200*t;path.animate([{strokeDasharray:'1',strokeDashoffset:1},{strokeDasharray:'1',strokeDashoffset:0}],{duration:260,delay:late,fill:'backwards'});card.animate([{scale:0},{scale:1.2,offset:.6},{scale:1}],{duration:430,delay:late+200,fill:'backwards',easing:'ease-out'})}
   });
   const name=LT.el('b','',tree.name);const lemon=LT.el('img','who');lemon.src=LT.lemon(tree.characterId);lemon.alt='';lemon.style.top=top-28+'px';el.append(lemon,name);if(rooted)roots(el,n,false);return el
 }
 function roots(el,n,animated){
   const s=svg('svg',{viewBox:'0 0 '+W+' '+H,class:'roots'});el.prepend(s);
   const x=CX,y=CY+H*.135,len=H*.158,reach=Math.min(W*.32,H*.45),fork=n>=6;
   const line=(d,width,delay)=>{
     const p=svg('path',{d,'stroke-width':width*1.35,pathLength:1});s.append(p);
     if(animated)p.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{duration:630,delay,fill:'both',easing:'ease-out'})
   };
   for(const side of [-1,1]){
     const pt=(a,b)=>x+reach*a*side+' '+(y+len*b);
     line('M'+pt(0,-.06)+' C'+pt(0,.37)+' '+pt(.28,.23)+' '+pt(.44,.40)+' S'+pt(.72,.45)+' '+pt(.99,.72),2.4,1010);
     line('M'+pt(.26,.30)+' C'+pt(.43,.54)+' '+pt(.35,.69)+' '+pt(.63,1.03),1.6,1260);
     line('M'+pt(.67,.53)+' Q'+pt(.74,.68)+' '+pt(.78,.89),1.1,1410);
     line('M'+pt(.397,.696)+' Q'+pt(.53,.75)+' '+pt(.7,.72),1,1460);
     if(!fork)line('M'+pt(0,.08)+' C'+pt(.02,.45)+' '+pt(.18,.48)+' '+pt(.14,.9)+' L'+pt(.25,1.15),1.6,1110)
   }
   return s
 }
 // 가지마다 다섯 알(맨 앞은 흰빛)이 카드에서 이름 쪽으로 836ms 동안 모인다.
 function lights(el,s){
   const trails=el.arcs.flatMap(({path,color},i)=>[0,1,2,3,4].map(k=>{
     const dot=svg('circle',{r:Math.max(1,(6-k)*W**.2*.26),fill:k?color:'#fff'});dot.style.color=color;dot.style.opacity=0;s.append(dot);
     return {dot,path,length:path.getTotalLength(),delay:i*38+k*21}
   })),t0=performance.now();
   const travel=t=>{
     const ms=t-t0;
     for(const {dot,path,length,delay} of trails){
       const f=clamp((ms-delay)/836,0,1),p=path.getPointAtLength(length*(1-f*f*(3-2*f)));
       dot.setAttribute('cx',p.x);dot.setAttribute('cy',p.y);dot.style.opacity=Math.min(1,f*10,(1-f)*14)
     }
     if(ms<1230)frame=requestAnimationFrame(travel);else trails.forEach(t=>t.dot.remove())
   };
   frame=requestAnimationFrame(travel);
   const name=[{textShadow:'0 0 0 transparent',scale:1},{textShadow:'0 0 14px #eaff99,0 0 60px #cff145',scale:1.09,offset:.36},{textShadow:'0 0 0 transparent',scale:1}];
   el.querySelector('b').animate(name,{delay:680,duration:1030});
   el.querySelector('.who').animate([{filter:'drop-shadow(0 0 0 #eaff9900)',scale:1},{filter:'drop-shadow(0 0 26px #eaff99)',scale:1.14,offset:.36},{filter:'drop-shadow(0 0 0 #eaff9900)',scale:1}],{delay:680,duration:1030})
 }
 const move=(x,y,s)=>'translate('+x+'px,'+y+'px) scale('+s+')';
 function place(){
   const room=innerHeight-(innerHeight<560?118:176),s=Math.min(1.2,(innerWidth-12)/W,(room-14)/H);
   return move((innerWidth-W*s)/2,Math.max(6,(room-H*s)*.62),s)
 }
 const setActs=(...list)=>acts.replaceChildren(...list);
 // tree 를 심는다. save() 는 저장하고 트리 번호를 돌려준다. from: 나무가 있던 자리
 function start(tree,put,from=null){
   const had=sown(tree);if(had){shut();LT.go('/tree?t='+had,{sure:true});LT.toast(T('planted2'));return}
   const save=async()=>{const key=await put();note(tree,key);return key};
   shut();LT.quiet();current=tree;work=null;
   const el=art(tree),quick=reduced();carrier.replaceChildren(el);box.hidden=false;box.className='';
   carrier.style.transform=place();
   const r=from?.getBoundingClientRect?.();
   if(r?.width&&!quick){const s=Math.min(r.width/W,r.height/H);carrier.animate([{transform:move(r.x+(r.width-W*s)/2,r.y+(r.height-H*s)/2,s)},{transform:carrier.style.transform}],{duration:470,easing:'ease-out'})}
   const s=roots(el,Math.min(10,tree.moments.length),!quick);if(!quick)lights(el,s);
   if(Store.nick){
     work=save();work.catch(()=>{});
     const go=LT.button('yes big',T('toMySpace'),async()=>{go.disabled=true;try{land(await work)}catch{LT.toast(T('pleaseTryAgain'));shut()}}),open=LT.button('line big',T('plantPublicly'),async()=>{open.disabled=true;let key='';try{key=await work;await account.open(key,true);land(key);LT.toast(T('itShowsInExplore'))}catch(e){
        // 응답만 끊겼거나 다른 창에서 이미 공유했을 수 있다. 나만 보기를 대신 선택하지 않는다.
        const seen=key&&await account.treeAccess(key).catch(()=>null);
        if(key)land(key);else shut();
        if(!isSanctionError(e))LT.toast(T(seen?.visibility==='public'&&seen.discover&&seen.activeShares.length?'itShowsInExplore':'pleaseTryAgain'))
     }});setActs(go,open)
   }else setActs(LT.button('yes big',T('signUpAndPlant'),()=>LT.join({tree,planted:true,run:save})),LT.button('plain',T('later'),shut));
   timer=setTimeout(()=>{box.classList.add('rooted');acts.firstElementChild?.focus({preventScroll:true})},quick?75:2060)
 }
 // 뿌리 내린 나무가 그대로 나의 공간의 첫 카드로 날아가 앉는다(1260ms 포물선).
 function land(key){
   clearTimeout(timer);const el=carrier.firstElementChild;if(!el){LT.swap('/space');return}
   const torn=current?.kind==='play'&&!reduced();
   box.classList.add('landing-now');LT.swap('/space',{land:key});
   const slot=document.querySelector('#plots [data-key="'+key+'"] .bed');
   if(!slot){shut();return}
   slot.closest('.plot').scrollIntoView({block:'nearest'});slot.replaceChildren();
   const r=slot.getBoundingClientRect(),a=carrier.getBoundingClientRect(),from=a.width/W||1,s=Math.min(r.width/W,r.height/H),x=r.left+(r.width-W*s)/2,y=r.top+(r.height-H*s)/2,h=H;
   // 원본: 20261214_참여트리/play.js 155 uproot — 흔들림(±3도 네 번) → 들림 → 뽑힘과 흙 → 공중에서 흔들림 → 날아감, 모두 2.5초
   const lead=torn?1240:0;
   if(torn){
     const hole=LT.el('span','hole');hole.style.cssText='left:'+(a.x+CX*from)+'px;top:'+(a.y+(CY+H*.27)*from)+'px';box.prepend(hole);hole.animate([{scale:0},{scale:1}],{duration:220,delay:560,fill:'backwards'});hole.animate([{opacity:1},{opacity:0}],{duration:260,delay:lead+100,fill:'forwards'}).onfinish=()=>hole.remove();
     for(let i=0;i<4;i++){const d=LT.el('span','crumb');d.style.cssText='left:'+(a.x+(CX-46+i*31)*from)+'px;top:'+(a.y+(CY+H*.2)*from)+'px';box.append(d);d.animate([{translate:'0 -10px',opacity:0},{opacity:1,offset:.1},{translate:(i-1.5)*13+'px 66px',opacity:0}],{duration:700,delay:600+i*50,easing:'ease-in',fill:'both'}).onfinish=()=>d.remove()}
     el.animate([{transform:'none'},{transform:'rotate(-3deg)',offset:.08},{transform:'rotate(3deg)',offset:.16},{transform:'rotate(-3deg)',offset:.24},{transform:'rotate(3deg)',offset:.32},{transform:'translateY(-8px)',offset:.44},{transform:'translateY(-40px)',offset:.62},{transform:'translateY(-40px) rotate(-4deg)',offset:.76},{transform:'translateY(-40px) rotate(4deg)',offset:.9},{transform:'translateY(-40px)'}],{duration:lead,easing:'linear'}).onfinish=()=>{el.style.transformOrigin=''};el.style.transformOrigin='50% 78%'
   }
   flight=carrier.animate([
     {transform:move(a.x,a.y,from)},
     {transform:move((a.x+x)/2,(a.y+y)/2-Math.min(62,h*.1),(s+from)*.5),offset:.4},
     {transform:move(x+W*s*.014,y+H*s*.04,s*.972),offset:.83},
     {transform:move(x,y,s)}],{duration:reduced()?65:1260,delay:lead,easing:'cubic-bezier(.34,.04,.16,1)',fill:'forwards'});
   flight.onfinish=()=>{slot.append(el);shut()}
 }
 function shut(){
   clearTimeout(timer);cancelAnimationFrame(frame);flight?.cancel();flight=null;current=null;
   box.hidden=true;box.className='';carrier.replaceChildren();carrier.removeAttribute('style');setActs()
 }
 addEventListener('resize',()=>{if(!box.hidden&&!flight)carrier.style.transform=place()});
 return {start,land,shut,art,get on(){return !box.hidden}}
})();
