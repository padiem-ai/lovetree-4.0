// 대문의 사진은 끌면 움직이고 누르면 그 트리로 간다. 글로 적으면 읽지 않으니 친구가 뛰어가서 직접 끌어 보인다(디자인 11판 limone/pull9.js).
//   한 번 끌어 본 사람에게는 처음 한 번만 나온다. 그 사진을 잡으면 바로 비켜 준다. 놀이 창이나 다른 화면이 떠 있으면 나오지 않는다.
//   움직임 줄이기를 켠 사람에게는 나오지 않는다.
const clampx=(x,W,size)=>Math.min(W-size-(W<=760?52:20),Math.max(W<=760?40:16,x));
import {pop,tick} from './door-kit.js';
import {DW} from './door-words.js';
// 브라우저는 한 번 누르기 전에는 소리를 막는다. 그래서 1.8초까지 기다렸다가 누르는 순간 바로 나오고, 끝내 안 누르면 소리 대신 글자가 튄다
// 잠깐 다른 친구의 색을 입혀 보인다. 고른 것(Brand)은 건드리지 않는다
const peek=id=>{const R=document.documentElement;R.style.setProperty('--brand',Brand.color(id));R.dataset.brand=id;document.querySelectorAll('.logo img').forEach(i=>{i.src=!Brand.pin&&i.dataset.mark||Brand.src(id)})/* 로고 얼굴은 가만히 */};
const able=()=>navigator.userActivation?.hasBeenActive??true;
export function pull9({root,host,cards,place,free,lemon}){
 const K='door.pull',done=()=>readLocal(K)==='1',nap=ms=>new Promise(r=>setTimeout(r,ms)),hero=root.querySelector('#hello'),kids=[...root.querySelectorAll('#family .buddy')];
 const went=new Set;let run=0,busy=false,times=0,box=null,who=null,held=null;
 const off=()=>{run++;busy=false;if(held){held.hold=false;held.el.classList.remove('held');held=null}if(who){who.style.visibility='';who=null}if(box){const b=box;box=null;b.classList.add('bye');setTimeout(()=>b.remove(),260)}};
 const ok=()=>free()&&!document.hidden&&!host.hidden&&host.scrollTop<innerHeight*.25&&!document.querySelector('dialog[open]')&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
 // 두 자리 사이를 깡충깡충 간다. each: 그때마다의 자리
 const hop=(a,b,ms,high,n,each)=>new Promise(res=>{let foot=-1;const me=run,t0=performance.now(),step=now=>{if(me!==run||!box)return res(false);const p=Math.min(1,(now-t0)/ms),e=p<.5?2*p*p:1-(2-2*p)**2/2,x=a[0]+(b[0]-a[0])*e,y=a[1]+(b[1]-a[1])*e,j=Math.abs(Math.sin(p*Math.PI*n))*high,k=Math.floor(p*n);if(k!==foot&&p<1){foot=k;if(high>20)tick()}box.style.transform='translate('+x.toFixed(1)+'px,'+(y-j).toFixed(1)+'px)';each?.(x,y,p);p<1?requestAnimationFrame(step):res(true)};requestAnimationFrame(step)});
 async function show(){
  const H=host.getBoundingClientRect(),W=innerWidth,small=W<=760,seen=cards().filter(c=>!c.hold&&!c.front).map(c=>({c,r:c.el.getBoundingClientRect()})).filter(({c,r})=>r.left>8&&r.right<W-8&&r.top>H.top+(small?56:70)&&r.bottom<innerHeight-(small?190:20)&&+getComputedStyle(c.el).opacity>.5);
  if(!seen.length||!kids.length)return false;
  // 제목 뒤에 깔린 흐린 사진 말고, 글자와 겹치지 않는 사진을 고른다
  const words=[...hero.querySelectorAll('h1,#first,p')].map(n=>n.getBoundingClientRect()).filter(r=>r.width),clear=r=>!words.some(w=>r.right>w.left+10&&r.left<w.right-10&&r.bottom>w.top+6&&r.top<w.bottom-6),good=seen.filter(s=>clear(s.r));if(good.length)seen.splice(0,seen.length,...good);else if(!small)return false;
  // 늘 같은 친구만 뛰지 않게, 앞에 나온 친구는 쉰다
  // 맡은 일: 레미는 로고, 로지는 여상 사진. 그다음부터는 가까운 친구가 돌아가며
  const yeo=seen.find(s=>/여상/.test(s.c.el.querySelector('button')?.getAttribute('aria-label')||'')),rosie=kids.find(k=>k.dataset.guide==='1'),first9=!times&&rosie?.getClientRects().length?[rosie]:null,pool9=first9&&yeo?[yeo]:seen;
  let best=null;for(const k of first9||kids.filter(k=>!went.has(k.dataset.guide))){const q=k.querySelector('.lemon')?.getBoundingClientRect();if(!q?.width)continue;for(const s of pool9){const d=Math.hypot(q.left+q.width/2-s.r.left-s.r.width/2,q.top-s.r.top);if(!best||d<best.d)best={d,k,q,...s}}}
  if(!best){if(went.size){went.clear();return false}return false}const {k,q,c,r}=best,me=++run;went.add(k.dataset.guide);if(went.size>4)went.delete([...went][0]);busy=true;times++;who=k;
  const side=q.left+q.width/2<r.left+r.width/2?-1:1,size=q.width;box=Object.assign(document.createElement('div'),{className:'pull9'});box.setAttribute('aria-hidden','true');box.style.width=size+'px';box.innerHTML='<b></b>'+lemon(+k.dataset.guide);document.body.contains(host)&&hero.append(box);
  const base=hero.getBoundingClientRect(),at=(x,y)=>[x-base.left,y-base.top],from=at(q.left,q.top),say=t=>{const b=box?.firstChild;if(b){b.textContent=t;b.classList.toggle('on',!!t);b.style.cssText='';/* 위 메뉴에 붙거나 가리면 머리 위 대신 옆에 띄운다 */if(t&&b.getBoundingClientRect().height&&box.getBoundingClientRect().top-b.offsetHeight-6<H.top+14){const w=b.offsetWidth,q=box.getBoundingClientRect(),rt=q.left+q.width/2>W/2||q.left-10-w<10;b.style.cssText=(rt?'left:calc(100% + 8px);':'left:auto;right:calc(100% + 8px);')+'bottom:auto;top:34%;translate:0 -50%;z-index:9';return}/* 커지는 움직임 도중에 재면 작게 나오므로 진짜 폭으로 센다 */const q=box.getBoundingClientRect(),mid=q.left+q.width/2,half=b.offsetWidth/2,o=mid-half<10?10-(mid-half):mid+half>W-10?W-10-(mid+half):0;if(o)b.style.marginLeft=o*2+'px'}},burst=(t,n)=>{pop(n);if(!box)return;const i=document.createElement('i');i.className='poof9';i.textContent=t;box.append(i);setTimeout(()=>i.remove(),900)};
  box.style.transform='translate('+from[0]+'px,'+from[1]+'px)';k.style.visibility='hidden';
  c.vx=c.vy=0;held=c;c.hold=true;const edge=at(side<0?r.left-size*.45:r.right-size*.55,r.top+r.height*.5-size*.5);
  if(!await hop(from,edge,900,26,3))return;c.el.classList.add('held');burst(DW('pullA'),2);say(DW('pull1'));if(await nap(500),me!==run)return;
  // 끌고 다닌다: 화면 안쪽으로 갔다가 조금 되돌아온다
  const x0=c.x,y0=c.y,room=side<0?r.left:W-r.right,far=Math.min(small?46:120,Math.max(24,room-14))*side,down=(small?26:44)*(r.bottom+60<innerHeight?1:-1),pull=(x,y)=>{c.x=x0+(x-edge[0])/W;c.y=y0+(y-edge[1])/host.clientHeight;place(c)};
  const fits=x=>clampx(x,W,size),p1=[fits(edge[0]+far),edge[1]+down],p2=[fits(edge[0]+far*.25),edge[1]+down*1.5];
  if(!await hop(edge,p1,1000,5,5,pull))return;if(!await hop(p1,p2,800,5,4,pull))return;
  c.el.classList.remove('held');c.hold=false;held=null;c.vx=-side*.05;{const L=['wave','heart','sleep','laugh','glasses','phones','rewind'],im=new Image;im.className='lemon fall9';im.alt='';im.src='/v51/limone/fall/'+L[+k.dataset.guide]+'-fallc.webp';await Promise.race([im.decode().catch(()=>{}),nap(400)]);if(me!==run)return;/* 놓는 바람에 엉덩방아 */box.append(im);box.classList.add('fell');burst(DW('pullB'),0);say(DW('pull2'));if(await nap(2100),me!==run)return;im.remove();box.classList.remove('fell');say('')}
  if(!await hop(p2,from,900,26,3))return;say(DW('pull3'));if(await nap(2200),me!==run)return;off();return true
 }
 // 레미가 왼쪽 위 로고로 뛰어가 "여기 눌러 봐" 한다. 대문에서 가장 먼저 알린다. 콩 하고 부딪힐 때마다 화면 색이 바뀐다. 보여 주기만 하고 고른 색은 그대로 돌려놓는다
 let logoSeen=false;
 async function logo9(){
  const B=Brand,t=document.getElementById('brandToggle'),L=t?.getBoundingClientRect();if(logoSeen||busy||!ok()||!L?.width||L.top<0)return false;const k=kids.find(k=>k.dataset.guide==='0'&&k.getClientRects().length)||kids[0],q=k?.querySelector('.lemon')?.getBoundingClientRect();if(!q?.width)return false;
  logoSeen=true;went.add(k.dataset.guide);const me=++run;busy=true;who=k;box=Object.assign(document.createElement('div'),{className:'pull9'});box.setAttribute('aria-hidden','true');const small=innerWidth<=760,size=Math.min(q.width,small?54:78);box.style.width=size+'px';box.style.zIndex=60;box.innerHTML='<b></b>'+lemon(+k.dataset.guide);hero.append(box);k.style.visibility='hidden';
  const base=hero.getBoundingClientRect(),from=[q.left-base.left,q.top-base.top],H=host.getBoundingClientRect(),stop=[L.left+L.width/2-size/2+(small?6:14)-base.left,Math.max(H.top,L.bottom)+10-base.top],b=box.firstChild,say=s=>{if(!box)return;b.textContent=s;b.classList.toggle('on',!!s);b.style.cssText='left:'+(size+8)+'px;bottom:auto;top:50%;translate:0 -50%'};box.style.transform='translate('+from[0]+'px,'+from[1]+'px)';
  const mine=B.now,end=()=>{peek(mine);t.getAnimations().forEach(a=>a.cancel())},alive=()=>me===run&&box;
  try{if(!await hop(from,stop,1100,30,4))return;say(DW('logo1'));await nap(1000);
   for(const id of B.ids.filter(x=>x!==mine).slice(0,3)){if(!alive())return;box.animate([{translate:'0 0'},{translate:'0 -16px'},{translate:'0 0'}],{duration:320});await nap(150);if(!alive())return;pop(1);t.animate([{scale:1},{scale:1.32},{scale:1}],{duration:380,easing:'ease-out'});peek(id);await nap(820)}
   if(!alive())return;end();say(DW('logo2'));if(await nap(2100),!alive())return;say('');if(!await hop(stop,from,1000,26,3))return;off()
  }finally{end()}
 }
 document.getElementById('brandToggle')?.addEventListener('click',()=>{if(busy)off()});
 // 사람들은 들어오자마자 아무 데나 눌러 본다. 그래서 끌고 있는 바로 그 사진을 잡을 때만 비켜 주고, 다른 데를 눌러도 끝까지 보여 준다
 addEventListener('pointerdown',e=>{if(busy&&held&&e.composedPath().includes(held.el))off()},{capture:true});host.addEventListener('scroll',()=>{if(busy&&host.scrollTop>innerHeight*.25)off()},{passive:true});
 // 홈에 들어오면 바로(0.7초 뒤). 새로 열거나 새로고침한 처음 한 번은 끌어 본 사람에게도, 아직 끌어 보지 않은 사람에게는 홈에 올 때마다 세 번까지
 let was=false,due=0,tries9=0;addEventListener('pointerdown',()=>{if(due&&due>performance.now()+260)due=performance.now()+260},{capture:true,passive:true});
 setInterval(()=>{const now=ok();if(busy){if(!now)off();was=now;return}if(now&&!was&&(!times||!done()&&times<3))due=performance.now()+(able()?700:1800);was=now;if(!now||!due||performance.now()<due)return;
  // 로고가 먼저다. 로고가 안 보이면 잠깐 기다려 보고 사진으로 넘어간다
  if(!logoSeen){if(tries9++>8)logoSeen=true;else{due=performance.now()+500;logo9().then(v=>{if(v!==false)due=performance.now()+1100});return}}
  show().then(v=>{if(v===false){due=performance.now()+600;return}});if(busy)due=0},200);
 return {moved(){if(done())return;storeLocal(K,'1');const h=root.querySelector('.gHey.kid');if(h){h.textContent=DW('pullHey')}},off}
}
