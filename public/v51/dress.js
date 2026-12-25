// #3213(41-4): [전체 보기] 꾸미기 — 확정 디자인 v7.12 dress.js 를 옮긴다. 폭 761px 이상에서만 읽는다(limone/shapes.js).
//   작은 화면은 늘 가지런한 기본이고, 전체 화면에서만 크기 · 줄기 · 꽃 · 배경을 고른다.
//   고른 값은 그 트리에 남는다(looks.dress — 이미 있는 저장 칸). 단추는 내 트리에서만 나오고, 남의 트리는 주인이 꾸민 그대로 보인다.
const {el,button}=LT,WIDE=matchMedia('(min-width:761px) and (min-height:551px)');
const PARTS={blossom:['size','stem','deco'],starry:['size','stem','deco'],love:['size','stem'],bloom:['size','stem','deco'],vine:['size','stem'],path:['size']};
const NAME={size:'dressSize',stem:'dressStem',deco:'dressDeco'},ONLY={starry:{stem:'dressRay',deco:'dressStar'},vine:{stem:'dressVine'}},RANGE={size:[70,140],stem:[40,220],deco:[0,220]},MOST={blossom:112,starry:112};      // 벚꽃 · 별밤은 처음부터 칸을 꽉 채우므로 조금만 더 커진다
// 배경: [이름, 그림, 어두운가]
const BG={night:['bgNight','radial-gradient(ellipse at 50% 18%,#2b3568,#0e1230 75%)',1],plum:['bgPlum','radial-gradient(ellipse at 50% 20%,#5a3152,#22121f 78%)',1],forest:['bgForest','radial-gradient(ellipse at 50% 20%,#1f5148,#0a2220 78%)',1],dusk:['bgDusk','linear-gradient(#4a4a92,#c97fa0 62%,#ffc08a)',1],
 spring:['bgSpring','radial-gradient(ellipse at 50% 30%,#fff7f6,#ffd9e2 85%)',0],sky:['bgSky','linear-gradient(#cfe8ff,#f3faff 70%,#fffdf4)',0],lime:['bgLime','radial-gradient(ellipse at 50% 30%,#fbffe9,#d9efb0 85%)',0],paper:['bgPaper','radial-gradient(ellipse at 50% 30%,#fffdf6,#f0e6d2 88%)',0]};
const BASE={size:100,stem:100,deco:100,bg:''},SCENE=['blossom','starry'],has=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const span=(id,k)=>k==='size'&&MOST[id]?[60,MOST[id]]:RANGE[k];
// 저장된 값은 정해진 폭 안의 수만 쓴다
const raw=(t,id)=>{const v={...BASE,...(t?.looks?.dress?.[id]||{})},n=k=>{const [a,b]=span(id,k),x=Number(v[k]);return Number.isFinite(x)?Math.min(b,Math.max(a,x)):100};return {size:n('size'),stem:n('stem'),deco:n('deco'),bg:has(BG,v.bg)?v.bg:''}};
// 그림이 부르는 값: 전체 화면이 아니면 늘 1
function get(t,id,mode){const v=mode==='full'&&WIDE.matches?raw(t,id):BASE;return {size:v.size/100,stem:v.stem/100,deco:v.deco/100,bg:v.bg?BG[v.bg]:null}}
let box=null,now=null,wait=0;
const btn=button('line',T('dressGo'),()=>box&&!box.hidden?shut():open());btn.id='seeDress';btn.hidden=true;btn.setAttribute('aria-expanded','false');btn.setAttribute('aria-controls','dressBox');$('seeShape').before(btn);
function shut(){const back=box&&!box.hidden&&box.contains(document.activeElement);if(box)box.hidden=true;btn.setAttribute('aria-expanded','false');if(back&&!btn.hidden)btn.focus({preventScroll:true})}
function set(part){
 if(!now?.look)return;const {id,look}=now,looks=TreePage.tree.looks||{};
 look({dress:{...(looks.dress||{}),[id]:{...raw(TreePage.tree,id),...part}}});if(!wait)wait=requestAnimationFrame(()=>{wait=0;TreePage.repaint()})
}
function open(){
 if(!now?.look)return;if(!box){box=el('div','');box.id='dressBox';box.setAttribute('role','group');box.setAttribute('aria-label',T('dressGo'));$('treePage').append(box)}
 const {id}=now,v=raw(TreePage.tree,id),top=el('div','dbTop'),bgs=el('div','dbBgs');
 top.append(el('b','',T('dressGo')),button('dbReset',T('dressReset'),()=>{set(BASE);open()}),button('dbShut','✕',shut,T('close')));
 const mark=k=>bgs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.bg===k)),pick=k=>{set({bg:k});mark(k)};
 const none=button('dbBg none','',()=>pick(''),T('dressNone'));none.dataset.bg='';none.title=T('dressNone');
 bgs.append(none,...Object.entries(BG).map(([k,[n,g]])=>{const b=button('dbBg','',()=>pick(k),T(n));b.dataset.bg=k;b.title=T(n);b.style.background=g;return b}));mark(v.bg);
 box.replaceChildren(top,...PARTS[id].map(k=>{const l=el('label','dbRow'),r=el('input'),o=el('output','',v[k]+'%'),name=T(ONLY[id]?.[k]||NAME[k]);r.type='range';[r.min,r.max]=span(id,k);r.step=k==='size'?4:5;r.value=v[k];r.ariaLabel=name;r.oninput=()=>{o.textContent=r.value+'%';set({[k]:+r.value})};l.append(el('span','',name),r,o);return l}),el('span','dbName',T('genre')),bgs);
 box.hidden=false;box.dataset.id=id;btn.setAttribute('aria-expanded','true')
}
// 그림이 놓일 때마다(limone/shapes.js) 부른다
function seat(host,id,mode,tree,look){
 if(host.id!=='treeShape')return;const on=mode==='full'&&WIDE.matches&&has(PARTS,id)&&!!TreePage.tree,mine=on&&!!TreePage.tree.mine&&!TreePage.tree.mix;
 now=on?{host,id,look:mine?look:null}:null;btn.hidden=!mine;if(!mine||box&&box.dataset.id!==id)shut();
 if(on)back(host,id);else clear()
}
function clear(){const sky=$('sceneSky');sky.classList.remove('own');sky.style.removeProperty('background');$('treePage').classList.remove('bgLight')}
function back(host,id){
 const v=get(TreePage.tree,id,'full').bg,c=host.lime?.el.querySelector('.canvas'),sky=$('sceneSky');
 if(c&&v){c.style.background=v[1];c.style.setProperty('--sky',v[1])}
 if(SCENE.includes(id)){
  if(v)sky.style.background=v[1];else sky.style.removeProperty('background');sky.classList.toggle('own',!!v);
  const sc=host.scene?.sc.el;if(sc){if(v)sc.style.setProperty('--sc-ink',v[2]?'#fffdf5':'#33262b');else sc.style.removeProperty('--sc-ink')}
  if(v)$('treePage').classList.add('dark');$('treePage').classList.toggle('bgLight',!!v&&!v[2])
 }else clear();
 const road=host.querySelector(':scope>.roadView');if(road){road.style.background=v?v[1]:'';road.classList.toggle('own',!!v);road.classList.toggle('night',!!v?.[2])}
 // 모양 안의 빛깔 칩을 누르면 그 모양이 스스로 다시 그린다. 그때도 고른 배경이 남는다
 if(host.lime&&!host.dressEye){host.dressEye=new MutationObserver(()=>{if(now?.host===host)back(host,now.id)});host.dressEye.observe(host.lime.el,{childList:true})}
}
globalThis.Dress={get,seat,shut,BG};
