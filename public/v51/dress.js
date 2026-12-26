'use strict';
// 확정 디자인 v7.12 의 dress.js: [전체 보기] 꾸미기. 작은 화면은 늘 가지런한 기본이고, 전체 화면에서만 크기 · 줄기 · 꽃 · 배경을 손으로 고른다.
//   단추는 내 트리에서만 나오고 고른 값은 그 트리에 남는다(looks.dress — 있는 저장 길 그대로). 남의 트리에서는 주인이 고른 대로 보이기만 한다. 폭 761px 이상에서만 나온다.
const Dress=(()=>{
 const {el,button}=LT;
 const PARTS={blossom:['size','stem','deco'],starry:['size','stem','deco'],love:['size','stem'],bloom:['size','stem','deco'],vine:['size','stem'],path:['size']};
 const NAME={size:'dressSize',stem:'dressStem',deco:'dressFlower'},ONLY={starry:{stem:'dressBeam',deco:'dressStar'},vine:{stem:'dressVine'}},RANGE={size:[70,140],stem:[40,220],deco:[0,220]},MOST={blossom:112,starry:112};      // 벚꽃 · 별밤은 처음부터 칸을 꽉 채우므로 조금만 더 커진다
 // 배경: [이름, 그림, 어두운가]
 const BG={night:['bgNight','radial-gradient(ellipse at 50% 18%,#2b3568,#0e1230 75%)',1],plum:['bgPlum','radial-gradient(ellipse at 50% 20%,#5a3152,#22121f 78%)',1],forest:['dressForest','radial-gradient(ellipse at 50% 20%,#1f5148,#0a2220 78%)',1],dusk:['dressDusk','linear-gradient(#4a4a92,#c97fa0 62%,#ffc08a)',1],
   spring:['dressSpring','radial-gradient(ellipse at 50% 30%,#fff7f6,#ffd9e2 85%)',0],sky:['bgSky','linear-gradient(#cfe8ff,#f3faff 70%,#fffdf4)',0],lime:['dressLime','radial-gradient(ellipse at 50% 30%,#fbffe9,#d9efb0 85%)',0],paper:['dressPaper','radial-gradient(ellipse at 50% 30%,#fffdf6,#f0e6d2 88%)',0]};
 const BASE={size:100,stem:100,deco:100,bg:''},num=(v,[a,b])=>Number.isFinite(+v)?Math.min(b,Math.max(a,+v)):100;
 // 저장된 값은 아는 범위로만 쓴다
 const raw=(t,id)=>{const v=(t?.looks?.dress||t?.dress||{})[id];if(!v||typeof v!=='object')return {...BASE};return {size:num(v.size,[60,140]),stem:num(v.stem,RANGE.stem),deco:num(v.deco,RANGE.deco),bg:Object.hasOwn(BG,v.bg)?v.bg:''}};
 // 그림이 부르는 값: 전체 화면이 아니면 늘 1
 function get(t,id,mode){const on=mode==='full'&&globalThis.Shape51?.wide(),v=on?raw(now&&now.id===id&&now.tree===TreePage.tree?now.tree:t,id):BASE;return {size:v.size/100,stem:v.stem/100,deco:v.deco/100,bg:on&&BG[v.bg]?BG[v.bg]:null,key:on?[v.size,v.stem,v.deco,v.bg].join():''}}
 let box=null,now=null,wait=0;
 const btn=button('line',T('dress'),()=>box&&!box.hidden?shut():open());btn.id='seeDress';btn.hidden=true;btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','dressBox');$('seeShape').before(btn);
 function shut(back=false){const had=box&&!box.hidden;if(box)box.hidden=true;btn.setAttribute('aria-expanded','false');if(had&&back)btn.focus({preventScroll:true})}
 function set(part){
   if(!now)return;const {host,id,tree,look}=now,v={...raw(tree,id),...part},all={...(tree.looks?.dress||{}),[id]:v};
   if(look)look({dress:all});else tree.looks={...tree.looks,dress:all};if(!wait)wait=requestAnimationFrame(()=>{wait=0;TreePage.repaint();if(now)back(host,id)})
 }
 function open(){
   if(!now)return;if(!box){box=el('div','');box.id='dressBox';box.setAttribute('role','group');box.ariaLabel=T('dress');$('treePage').append(box);
    box.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();shut(true)}})}
   const {id,tree}=now,v=raw(tree,id),top=el('div','dbTop'),bgs=el('div','dbBgs'),nameOf=k=>T(ONLY[id]?.[k]||NAME[k]);
   top.append(el('b','',T('dress')),button('dbReset',T('dressReset'),()=>{set(BASE);open();box.querySelector('.dbReset').focus({preventScroll:true})}),button('dbShut','✕',()=>shut(true),T('close')));
   const none=button('dbBg none','',()=>pick(''),T('dressBgNone'));none.dataset.bg='';bgs.append(none,...Object.entries(BG).map(([k,[n,g]])=>{const b=button('dbBg','',()=>pick(k),T(n));b.dataset.bg=k;b.title=T(n);b.style.background=g;return b}));
   const mark=k=>bgs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.bg===k)),pick=k=>{set({bg:k});mark(k)};mark(v.bg);
   box.replaceChildren(top,...PARTS[id].map(k=>{const l=el('label','dbRow'),r=el('input'),o=el('output','',v[k]+'%');r.type='range';[r.min,r.max]=RANGE[k];if(k==='size'&&MOST[id]){r.min=60;r.max=MOST[id]}r.step=k==='size'?4:5;r.value=v[k];r.ariaLabel=nameOf(k);r.oninput=()=>{o.textContent=r.value+'%';set({[k]:+r.value})};l.append(el('span','',nameOf(k)),r,o);return l}),el('span','dbName',T('dressBg')),bgs);
   box.hidden=false;box.dataset.id=id;btn.setAttribute('aria-expanded','true')
 }
 // 갈래를 바꾸면 칸 안의 그림만 바뀐다. 다른 모양을 거쳐 칸까지 바뀌면 관찰을 옮긴다.
 let watched=null;
 const dressEye=new MutationObserver(()=>{
   if(now&&now.host.lime?.el===watched)back(now.host,now.id)
 });
 // 그림이 놓일 때마다(limone/shapes.js) 부른다
 function seat(host,id,mode,tree,look){
   if(host.id!=='treeShape')return;const on=globalThis.Shape51?.wide()&&mode==='full'&&!!PARTS[id];const mine=on&&!!TreePage.tree?.mine&&!TreePage.tree.mix;btn.hidden=!mine;now=on?{host,id,tree:TreePage.tree||tree,look}:null;
   const target=on?host.lime?.el??null:null;
   if(target!==watched){
     dressEye.disconnect();
     watched=target;
     if(target)dressEye.observe(target,{childList:true})
   }
   if(!on)$('treePage').classList.remove('bgLight');if(!mine||box&&box.dataset.id!==id)shut();if(on)back(host,id)
 }
 function back(host,id){
   const v=get(now.tree,id,'full').bg,c=host.lime?.el.querySelector('.canvas'),sky=$('sceneSky'),road=host.querySelector(':scope>.roadView');
   if(road){road.style.background=v?v[1]:'';road.classList.toggle('own',!!v);road.classList.toggle('night',!!v?.[2])}
   if(c&&v)c.style.setProperty('background',v[1],'important');
   if(['blossom','starry'].includes(id)){if(v)sky.style.setProperty('background',v[1],'important');else sky.style.removeProperty('background');sky.classList.toggle('own',!!v);const sc=host.scene?.sc.el;if(sc){if(v)sc.style.setProperty('--sc-ink',v[2]?'#fffdf5':'#33262b');else sc.style.removeProperty('--sc-ink')}if(v)$('treePage').classList.add('dark');$('treePage').classList.toggle('bgLight',!!v&&!v[2])}else $('treePage').classList.remove('bgLight');
 }
 return {get,seat,shut,BG,parts:id=>PARTS[id]||[]}
})();
