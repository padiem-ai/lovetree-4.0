// 대문(디자인 11판 limone/door.js). 손님의 첫 화면('/')이고, 로그인한 뒤에는 '/door' 로 본다. 머리줄은 사이트의 것 하나다.
// 첫 줄 → 이렇게 쉬워요 → 채널 → 체험 → 성적표 → 이사하기 → 누군가의 트리 → 순간의 여러 모습 → 놀이 여섯 → 한 그루.
// 링크 칸은 사이트에 하나뿐인 담기 창을, 트리는 트리 페이지를, 놀이는 놀이판을 연다. 시연은 화면에 가까워질 때 받는다(door-*.js).
import {icon,esc,photo,lemon} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import {look,motion} from './shapes.js';
import {gallery,plain,PICKS} from './gallery.js';
import {land,Arcade} from '/v5/limone/arcade.js';
import {DW} from './door-words.js';
const host=document.getElementById('door'),root=host.attachShadow({mode:'open'});
root.adoptedStyleSheets=[look,land,motion,await sheet('/v51/limone/door.css')];
// 제목: 앞에 친구(누르면 그 칸을 알려 준다), 뒤에 열매 점
const CITRON=(c,l)=>'<g transform="rotate(-24 20 22)"><path fill="'+c+'" d="M3 22c1.700-1 2.900-2.300 4.200-4.600C9.900 12.700 14.500 10 20 10s10.100 2.700 12.800 7.400c1.300 2.300 2.500 3.600 4.200 4.600-1.700 1-2.900 2.300-4.200 4.600C30.100 31.300 25.500 34 20 34S9.900 31.300 7.200 26.600C5.900 24.300 4.700 23 3 22Z"/><path d="M11 19.500c1.300-2.800 3.700-4.600 6.800-5.200" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2.400" stroke-linecap="round"/></g><path fill="'+l+'" d="M20 10c.500-5.500 5.500-9 12-7.500C31 8 26 11.500 20 10Z"/>';
const SLICE=(c,l)=>'<circle cx="20" cy="21" r="16" fill="'+c+'"/><circle cx="20" cy="21" r="12.800" fill="#fffdf6"/><g fill="'+c+'">'+[0,60,120,180,240,300].map(a=>'<path d="M20 19.400 16.300 12.300Q20 8.400 23.700 12.300Z" transform="rotate('+a+' 20 21)"/>').join('')+'</g><path fill="'+l+'" d="M27 6c1-4.500 5.500-7 11-5-1 4.800-5.500 7-11 5Z"/>';
const BLOOM=(c,l)=>CITRON(c,l)+'<g fill="#fff">'+[0,72,144,216,288].map(a=>'<ellipse cx="30" cy="25" rx="2.800" ry="4" transform="rotate('+a+' 30 29)"/>').join('')+'</g><circle cx="30" cy="29" r="2.200" fill="#ffc93c"/>';
const DOTS={lemon:CITRON('#ffd93b','#86bf5a'),orange:SLICE('#ffab4a','#86bf5a'),sky:CITRON('#8fb8ff','#5fb98f'),mint:SLICE('#5fd0bb','#3f9d7f'),lilac:BLOOM('#b9a8ff','#86bf5a'),pink:BLOOM('#ff8fb1','#86bf5a'),lime:SLICE('#b7da4f','#5fa34a')};
// 제목 끝의 열매: 글자마다 오른쪽 여백이 달라, 눈에 보이는 틈을 재서 모두 같게(글자 크기의 0.1) 맞춘다
const GAP9=.1,gap9=()=>{const cv=gap9.c??=document.createElement('canvas').getContext('2d');for(const d of root.querySelectorAll('.ldot,#hello h1 span')){const h=d.closest('h1,h2');if(!h?.getClientRects().length)continue;d.style.animation='none';requestAnimationFrame(()=>{d.style.animation=''});let t=null;const w=document.createTreeWalker(h,4);for(let n;n=w.nextNode();)if(d.compareDocumentPosition(n)&2&&n.textContent.trim()&&!n.parentElement.closest('.peek')&&n.parentElement.getClientRects().length)t=n;if(!t)continue;const s=t.textContent.trimEnd(),r=document.createRange();r.setStart(t,s.length-1);r.setEnd(t,s.length);const c=getComputedStyle(t.parentElement),fs=parseFloat(c.fontSize),b=r.getBoundingClientRect(),dot=d.matches('span');cv.font=c.fontWeight+' '+fs+'px '+c.fontFamily;const ink=b.left+cv.measureText(s.at(-1)).actualBoundingBoxRight,at=dot?d.getBoundingClientRect().left-cv.measureText('.').actualBoundingBoxLeft:Math.min(...[...d.firstChild.children].map(x=>x.getBoundingClientRect()).filter(x=>x.width).map(x=>x.left));if(!isFinite(at))continue;d.style.marginLeft=(parseFloat(getComputedStyle(d).marginLeft)+GAP9*fs-(at-ink)).toFixed(2)+'px'}};
const ldot=k=>'<i class="ldot" aria-hidden="true"><svg viewBox="0 0 40 40">'+DOTS[k]+'</svg></i>',lem=i=>i===6?'<span class="lemon rewind" aria-hidden="true"></span>':lemon(i);      // 일곱째 또리는 그림이 따로 있다
const ko=Lang.now==='ko',say=(fresh,old)=>T(ko?fresh:old),bare=s=>esc(s.replace(/[.\u3002]$/,''));      // 새 글은 한국어 사전에만 있어 다른 말에서는 전의 글을 쓴다
const peek=(who,id)=>'<button type="button" class="peek" data-bot="'+id+'" aria-label="'+esc(DW('say'))+'">'+lem(who)+'</button>',ttl=(text,who,k,id)=>peek(who,id)+'<b class="tx">'+bare(text)+'</b>'+ldot(k);
// 화면 밖 그림은 가까이 갔을 때 부른다.
const later=html=>html.replaceAll('<img ','<img loading="lazy" decoding="async" ');
const one=(id,tone,title,who,dot,line,show,cls='')=>'<section id="'+id+'" class="'+tone+' one"><h2 class="ttl">'+ttl(title,who,dot,id)+'</h2><p class="oneSay">'+line+'</p><div id="'+show+'"'+(cls?' class="'+cls+'"':'')+'></div>';
root.innerHTML=`<div class="land">
<aside id="progress" aria-label="${esc(T('goToScene'))}"></aside>
<main>
 <section id="hello" class="dark"><div class="sky"></div>
  <div class="intro"><div id="family"></div><h1>${ko?esc(DW('title')):bare(T('startWithAMomentYou'))}<span>.</span></h1><p class="lead">${ko?esc(DW('lead1'))+' <br><em>'+esc(DW('lead2'))+'</em>':''}</p>
   <form id="first"><input type="text" inputmode="url" placeholder="${esc(ko&&innerWidth<=760?DW('paste'):T('pasteAYoutubeLink'))}" aria-label="${esc(T('pasteAYoutubeLink'))}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="pill primary">${esc(T('save'))}</button></form>
   ${ko?'<button type="button" class="credit9" aria-expanded="false"><i></i><span><b>'+esc(DW('cr1'))+'</b><small>'+esc(DW('cr2'))+' <em>'+esc(DW('cr3'))+'</em>'+esc(DW('cr4'))+'</small></span></button>':''}
   <button class="chip" id="draftBack" hidden></button></div>
  <button class="circle" id="motion"></button>
  <button class="down" data-go="easy" aria-label="${esc(DW('easyT'))}">${icon('down')}</button></section>
 ${one('easy','dark',DW('easyT'),3,'pink',esc(DW('easyS')),'easyShow')}${ko?'<ul class="credit11" aria-label="'+esc(DW('crList'))+'"><li><b>'+esc(DW('crA'))+'</b><span>'+DW('crAs').split('|').map(esc).join('<br>')+'</span></li>'+[['crB','crBs'],['crC','crCs']].map(([a,b])=>'<li><b>'+esc(DW(a))+'</b><span>'+esc(DW('crBy'))+' <br><em>'+esc(DW('crCh'))+'</em>'+esc(DW(b))+'</span></li>').join('')+'</ul>':''}</section>
 ${one('chan','paper',DW('chanT'),1,'orange',esc(DW('chanS1'))+' <em>'+esc(DW('chanS2'))+'</em>','chanShow')}</section>
 ${one('vip','dark',DW('vipT'),4,'lilac',esc(DW('vipS1'))+' <em>'+esc(DW('vipS2'))+'</em>','vipShow','seatShow')}<div class="tools tourMake"><button type="button" class="pill primary" data-near="/v51/vip/?list=1">${esc(DW('vipGo'))}</button></div></section>
 ${one('eye','paper',DW('eyeT'),0,'sky',esc(DW('eyeS1'))+' <em>'+esc(DW('eyeS2'))+'</em>','eyeShow','seatShow')}<div class="tools tourMake"><button type="button" class="pill primary" data-near="/v51/vip/?list=sport">${esc(DW('eyeGo'))}</button></div></section>
 ${one('follow','dark',DW('followT'),3,'orange',esc(DW('followS1'))+' <em>'+esc(DW('followS2'))+'</em>','followShow','seatShow')}<div class="tools tourMake"><button type="button" class="pill primary" data-near="/v51/dance/">${esc(DW('followGo'))}</button></div></section>
 ${one('card','paper',DW('cardT'),1,'pink',esc(DW('cardS1'))+' <em>'+esc(DW('cardS2'))+'</em>','cardShow')}</section>
 <section id="move" class="dark"><div class="choose"><h2 class="ttl">${ttl(DW('moveT'),0,'lemon','move')}</h2><p>${esc(DW('moveS'))}</p></div><div class="moveBox"><div id="moveShow"></div><div id="shelf"></div></div></section>
 <section id="trees" class="paper"><div class="poster"><h2 lang="en">EVERY<br>MOMENT<br>MOVES${ldot('lemon')}</h2><div class="rosie">${peek(1,'trees')}<button type="button" class="come" id="come"></button></div></div>
  <div class="shelf"><div class="shelfTop"><h3 class="ttl mid"><b class="tx">${bare(T('someonesTree'))}</b><small class="way">${esc(DW('treesWay'))}</small></h3><div class="arrows"><button class="circle" aria-label="${esc(T('previousTree'))}" data-slide="-1">${icon('left')}</button><button class="circle" aria-label="${esc(T('nextTree'))}" data-slide="1">${icon('right')}</button></div></div><div id="piles"></div></div></section>
 <section id="moment" class="dark"><div class="mHead"><h2 class="ttl">${ttl(say('door51_feel','saveTheMomentsThatMoved'),6,'sky','moment')}</h2><p>${esc(say('door51_link','andTheyConnectInto'))} <em>${esc(T('aStoryOfYourOwn'))}</em>${['ko','ja'].includes(Lang.now)?esc(say('door51_sign','sign')):''}</p></div><div id="tour"></div><div class="tools tourMake"><button type="button" class="pill primary" data-go="hello">${icon('plant')} ${esc(T('iWantToMakeOne'))}</button></div></section>
 <section id="plays" class="dark"><h2 class="ttl">${ttl(T('door51_plays'),5,'mint','plays')}</h2><div id="playGrid"></div></section>
 <section id="styles" class="paper"><div class="oneTree"><h2 class="ttl">${ttl(T('oneTreeManyLooks'),2,'lilac','styles')}</h2><div id="shapeGrid"></div></div>
  ${ko?'<p class="credit10">'+DW('crEnd').split('|').map(esc).join('<br>')+'</p>':''}<footer><span>LoveTree <small>by Limone</small></span><nav class="foot9">${ko?'<button type="button" data-how>'+esc(DW('how'))+'</button><button type="button" data-docs>'+esc(DW('docs'))+'</button>':''}<button type="button" data-notice>${esc(say('door51_notices','notices'))}</button><a class="old41" data-to41 href="/v41/" aria-label="${esc(T('to41goLabel'))}">${esc(T('to41go'))}</a></nav><button type="button" data-go="hello">${esc(T('backToTop'))} ${icon('up')}</button></footer><slot name="foot"></slot></section>
</main></div>`;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
const world=root.firstElementChild,sections=$$('section'),trees=PICKS.map(i=>SITE.trees[i]);      // trees: 대문에 서는 차례. 여는 번호는 PICKS 에 있다

// ---------- 화면 옮기기 · 밝기 ----------
const go=id=>$('#'+id).scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
const SPOT={hello:()=>T('start'),easy:()=>DW('easyT'),chan:()=>DW('chanT'),vip:()=>DW('vipT'),eye:()=>DW('eyeT'),follow:()=>DW('followT'),card:()=>DW('cardT'),move:()=>DW('moveT'),trees:()=>T('someonesTree'),moment:()=>say('door51_feel','saveTheMomentsThatMoved'),plays:()=>T('door51_plays'),styles:()=>T('treeLooks')};
$('#progress').innerHTML=sections.map(({id})=>'<button type="button" data-go="'+id+'" aria-label="'+esc(SPOT[id]())+'"></button>').join('');
const pref=()=>({light:'light',dark:'night'})[readLocal('theme')]||'';
// 고르지 않았으면 장마다 어둡고 밝은 그대로 둔다.
const lightAt=y=>pref()?pref()==='light':sections.some(s=>{const r=s.getBoundingClientRect();return s.classList.contains('paper')&&r.top<=y&&r.bottom>y});
function sync(){
 if(host.hidden)return;
 let at=0;sections.forEach((s,i)=>{if(s.getBoundingClientRect().top<innerHeight*.46)at=i});
 $$('#progress button').forEach((e,i)=>e.setAttribute('aria-current',at===i));
 $('#progress').classList.toggle('light',lightAt(innerHeight/2))
}
function dress(){const p=pref();world.classList.toggle('light',p==='light');world.classList.toggle('night',p==='night');sync()}
host.addEventListener('scroll',sync,{passive:true});addEventListener('resize',sync);

// ---------- 첫 화면 ----------
// 움직임 줄이기가 켜져 있으면 멈추지 않고 아주 느리고 작게 흐른다. 멈춤 단추로는 언제든 멈춘다.
const slow=reduced();let still=false;
function pause(v){still=v;world.classList.toggle('paused',v);world.classList.toggle('play',!v);$('#motion').innerHTML=icon(v?'play':'pause');$('#motion').ariaLabel=v?T('move'):T('pause')}
$('#motion').onclick=()=>pause(!still);pause(still);
// 화면에 서는 차례 · 색 · 입버릇은 디자인 자료(limone/friends.js)의 값이다. 누르면 그 친구다운 말을 하고 저마다 다른 것이 쏟아진다.
const FAMILY=[[3,'pangi','iSawThatSmile','#ffdbad'],[6,'tori','ohThisIsWhereI','#cedffd'],[2,'luna','justOneMoreForReal','#e3dbff'],[4,'lime','waitTheLeftEyebrow','#ddefa1'],[5,'moni','myReplyIsThisScene','#bfece7'],[0,'remi','iPickThisYou','#ffeb97'],[1,'rosie','didItHitYouRight','#ffd4d7']],HEX=new Map(FAMILY.map(f=>[f[0],f[3]]));
$('#family').innerHTML=FAMILY.map(([i,name,line,hex],n)=>'<button type="button" class="buddy" aria-label="'+esc(T(name)+' · '+T(line))+'" data-guide="'+i+'" style="--d:-'+n*.28+'s;--c:'+hex+'"><em aria-hidden="true"><b>'+esc(T(name))+'</b>'+esc(T(line))+'</em>'+lem(i)+'</button>').join('');
let greet=null;const hello=(b,i)=>(greet??=import('./door-hello.js')).then(m=>m.hello(b,i),()=>{greet=null});
$$('[data-guide]').forEach(b=>b.onclick=()=>{storeLocal('door.tap','1');void hello(b,+b.dataset.guide);if(typeof Steps51==='object')Steps51.next()});
// 배경의 카드: 천천히 흐른다. 손으로 끌 수 있고, 놓으면 그 자리에서 다시 흐른다. 누르면 그 트리로 간다.
const sky=$('.sky'),tilt=[-8,9,12,5,-7,11,4,-10,7,-5,10,-9];
const first=[[4,14],[74,8],[11,72],[73,70],[90,41],[-9,43],[46,86],[31,-7],[57,22],[22,40],[84,88],[63,-6]];
// 좁은 화면은 작은 그림으로도 또렷하다. 첫 화면이 큰 그림 열두 장을 기다리지 않게 한다.
const small=matchMedia('(max-width:600px)');
let cards=[];const float=()=>first.map(([x,y],i)=>{
 const t=trees[i%trees.length],el=LT.el('figure');
 el.innerHTML='<button aria-label="'+esc(LT.list(T('lovetreePick'),t.name))+'">'+photo(t.moments[0],!small.matches)+'</button>'+(ko?'<em class="tip9" aria-hidden="true">'+esc(DW('tipPull'))+'</em>':'');el.style.setProperty('--r',tilt[i]+'deg');sky.append(el);
 const tip=k=>{if(ko)el.lastChild.textContent=DW(k)};
 const c={el,tip,x:x/100,y:y/100,vx:0,vy:0,speed:.0062+(i%3)*.0024,phase:i*1.7,t:i,hold:false};
 el.onpointerdown=e=>{
   if(e.button)return;
   let last=[e.clientX,e.clientY,e.timeStamp],far=0;c.hold=true;c.vx=c.vy=0;el.classList.add('held');el.setPointerCapture(e.pointerId);
   el.onpointermove=e=>{
     const dx=e.clientX-last[0],dy=e.clientY-last[1],dt=Math.max(1,e.timeStamp-last[2]);far+=Math.hypot(dx,dy);
     c.x+=dx/innerWidth;c.y+=dy/host.clientHeight;c.vx=c.vx*.6+dx/innerWidth/dt*400;c.vy=c.vy*.6+dy/host.clientHeight/dt*400;last=[e.clientX,e.clientY,e.timeStamp];place(c)
   };
   el.onpointerup=el.onpointercancel=e=>{
     el.onpointermove=el.onpointerup=el.onpointercancel=null;c.hold=false;el.classList.remove('held');
     if(e.timeStamp-last[2]>90)c.vx=c.vy=0;
     // 원본: 12-2 리빙미디어스피어 focusMedia 48 — 한 번은 앞으로, 앞에 온 것을 또 누르면 연다. 놓으면 0.94 로 미끄러진다.
     if(e.type==='pointerup'&&far<7){if(c.front)openTree(c.t%trees.length);else{for(const o of cards){o.front=o===c;o.el.classList.toggle('front',o.front);o.tip(o.front?'tipOpen':'tipPull')}c.vx=c.vy=0}}else if(far>=7){pull?pull.moved():storeLocal('door.pull','1');if(c.front){c.front=false;el.classList.remove('front');tip('tipPull')}}
   }
 };
 // 글쇠로도 연다.
 el.firstChild.onclick=e=>{if(!e.detail)openTree(c.t%trees.length)};
 return c
});
const place=c=>{const bob=still||c.hold?0:Math.sin(performance.now()/(slow?5200:2600)+c.phase)*(slow?3:9);c.el.style.transform='translate('+(c.x*innerWidth).toFixed(1)+'px,'+(c.y*host.clientHeight+bob).toFixed(1)+'px) rotate(var(--r))'};
// 사진은 끌리고 누르면 열린다는 것을 친구가 뛰어가 보여 준다(글이 한국어뿐이라 한국어에서만)
let pull=null;if(ko)(globalThis.requestIdleCallback||setTimeout)(()=>void import('./door-pull.js').then(m=>{pull=m.pull9({root,host,cards:()=>cards,place:c=>place(c),free:()=>free()&&awake&&!still,lemon:lem})},()=>{}));      // 첫 그림이 선 뒤에 받는다
let tick=0;
function drift(now){
 const dt=Math.min(.05,(now-tick)/1000);tick=now;
 if(!host.hidden&&!still&&host.scrollTop<innerHeight*2&&!Arcade.on&&!document.hidden)for(const c of cards){
   if(c.hold)continue;
   if(c.front){const w=c.el.offsetWidth/innerWidth,h=c.el.offsetHeight/host.clientHeight,tx=clamp(c.x,.03,.97-w),ty=clamp(c.y,.13,.9-h);c.x+=(tx-c.x)*.085;c.y+=(ty-c.y)*.085;place(c);continue}
   c.x+=(c.vx-c.speed*(slow?.6:1)*Math.max(1,1100/innerWidth))*dt;c.y+=c.vy*dt;c.vx*=.94**(dt*60);c.vy*=.94**(dt*60);
   const w=c.el.offsetWidth/innerWidth,h=c.el.offsetHeight/host.clientHeight;
   if(c.x<-w*1.15)c.x=1+w*.1;if(c.x>1+w*.2)c.x=-w*1.1;
   c.y=clamp(c.y,-h*.5,1-h*.35);place(c)
 }
 requestAnimationFrame(drift)
}
const openTree=(i,at=0)=>{plain();LT.go('/tree?g=s'+PICKS[i],{at,play:true})};      // i: 대문에 선 차례
const field=$('#first input'),add=()=>{const url=field.value.trim();field.value='';Composer.open({url})};
TikTok51.label(field);
if(LANG.tt_paste)field.ariaLabel=T('tt_paste');
field.oninput=()=>{if(parseVideo(field.value)||TikTok51.parse(field.value))add()};
$('#first').onsubmit=e=>{e.preventDefault();add()};
$('#draftBack').onclick=()=>LT.go('/new');
// 로지의 말풍선: 더 많은 트리는 트리 메뉴에 있고, 손님은 가입하면 열린다
const come=()=>{const k=Store.nick?'comeIn':'come';$('#come').innerHTML='<b>'+esc(DW(k))+'</b><span>'+esc(DW(k+'Go'))+'</span>'};$('#come').onclick=()=>LT.go('/trees');

// ---------- 누군가의 트리 ----------
// 앞에 나온 트리와 같은 그림이 표지로 또 나오지 않게
let shown9=new Set;const stack=t=>{const n=t.moments.length,l=[...t.moments.keys()],w=l.filter(i=>!shown9.has(t.moments[i].id)),o=[...w,...l.filter(i=>!w.includes(i))];shown9.add(t.moments[o[0]].id);return '<span class="stack">'+[2,1,0].map(i=>photo(t.moments[o[i%n]],true)).join('')+'</span>'};
const piles=()=>{shown9=new Set;$('#piles').innerHTML=trees.map((t,i)=>{const n=t.characterId==='rewind'?6:Math.max(0,LEMONS.indexOf(t.characterId));return '<button data-tree="'+i+'" class="pile" data-example="1">'+later(stack(t))+'<em class="rec" style="--c:'+HEX.get(n)+'">'+lem(n)+'<span>'+esc(T('door51_pick'))+'</span></em><b>'+esc(t.name)+'</b><small>'+esc(t.who)+'<i>'+(t.who?' · ':'')+esc(T('momentsN',t.n||t.moments.length))+'</i></small></button>'}).join('');
$$('[data-tree]').forEach(b=>b.onclick=()=>openTree(+b.dataset.tree))};
$$('[data-slide]').forEach(b=>b.onclick=()=>$('#piles').scrollBy({left:+b.dataset.slide*$('#piles').clientWidth*.79,behavior:'smooth'}));

// ---------- 시연: 칸이 가까워지면 그 조각만 받고, 보일 때만 돈다 ----------
const free=()=>!host.hidden&&!Composer.on&&!Arcade.on&&!document.hidden&&!document.querySelector('dialog[open]');
const shows=[];let awake=false;
function wake(){if(!free())return;awake=true;for(const s of shows)s.play?.()}
function rest(){awake=false;for(const s of shows)s.rest?.()}
document.addEventListener('visibilitychange',()=>document.hidden?rest():wake());
document.addEventListener('close',()=>setTimeout(wake,60),true);      // 다른 창 때문에 못 시작한 칸은 그 창이 닫힌 뒤에
function near(box,make,room='900px'){
 box.classList.add('wait');      // 받기 전에도 다 선 뒤의 높이를 지킨다(door.css). 아래 칸이 밀리지 않는다
 const eye=new IntersectionObserver(l=>{if(!l.some(e=>e.isIntersecting))return;eye.disconnect();Promise.resolve(make()).then(s=>{box.classList.remove('wait');shows.push(s);if(awake)s.play?.()},()=>eye.observe(box))},{root:host,rootMargin:room});
 eye.observe(box)
}
function demos(){
 near($('#easyShow'),()=>import('./door-easy.js').then(m=>m.easy($('#easyShow'),free)),'40px');
 near($('#chanShow'),()=>import('./door-chan.js').then(m=>m.chan($('#chanShow'),free,()=>void import('/v51/channel.js').then(c=>c.open(),()=>LT.toast(T('pleaseTryAgain'))))));
 for(const [i,id] of ['vip','eye','follow'].entries()){const box=$('#'+id+'Show');near(box,()=>import('./door-tour.js').then(m=>m.tour(box,free,m.SEAT[i])))}
 near($('#cardShow'),()=>import('./door-card.js').then(m=>m.reportCard($('#cardShow'),free)));
 near($('#moveShow'),()=>import('./door-move.js').then(m=>{m.starter($('#shelf'));return m.mover($('#moveShow'),free)}));
 near($('#tour'),()=>import('./door-tour.js').then(m=>m.tour($('#tour'),free)),'1500px');
 near($('#playGrid'),()=>import('./door-plays.js').then(m=>m.playshow($('#playGrid'),free)));
 // 제목 옆 친구들의 말: 첫 그림이 선 뒤에 받는다
 (globalThis.requestIdleCallback||setTimeout)(()=>void import('./door-guide.js').then(m=>m.guides(root,()=>free()&&awake),()=>{}))
}
$$('[data-near]').forEach(b=>b.onclick=()=>{try{sessionStorage.setItem('lt72.vipFrom','/v51/play?c=cam')}catch{}location.assign(b.dataset.near)});
$$('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));$('[data-notice]').onclick=()=>Mine.open('notice');{const h=$('[data-how]');if(h){h.onclick=()=>Guide51.pick();$('[data-docs]').onclick=()=>window.open('/v51/docs/','_blank','noopener')}}
{const c=$('.credit9');if(c)c.onclick=()=>{const v=c.classList.toggle('open');c.setAttribute('aria-expanded',String(v));c.querySelector('p')?.remove();if(v)c.append(LT.el('p','',DW('crOpen')))}}
(document.fonts?.ready||Promise.resolve()).then(()=>{gap9();setTimeout(gap9,1200)});{let w9=0;addEventListener('resize',()=>{clearTimeout(w9);w9=setTimeout(gap9,200)})}
// 음악: 누르기 전에는 브라우저가 소리를 막으므로, 처음 누르는 순간(또는 단추를 그릴 틈이 날 때) 받는다
if(ko)(globalThis.requestIdleCallback||setTimeout)(()=>void import('./door-music.js').then(m=>m.music({root,host,free}),()=>{}));

// 처음 열릴 때 한 번 짓는다. 다른 화면으로 바로 들어온 사람은 대문의 그림을 받지 않는다.
let built=false;
// 그림을 기다리는 예시는 자리만 잡혀 있다. 원래의 등장 시점에 맞춰 자판에도 연다.
function examples(){
 const grid=$('#shapeGrid');
 gallery(grid,host,DW('moreLooks'));
 const pending=new Set(grid.shadowRoot.querySelectorAll('.view:not(.ready)'));
 const observe=new MutationObserver(changes=>{
  for(const {target} of changes){
   if(!pending.has(target)||!target.classList.contains('ready'))continue;
   pending.delete(target);
   const reveal=()=>{
    if(target.isConnected&&getComputedStyle(target).opacity==='0')requestAnimationFrame(reveal);
    else target.inert=false
   };
   requestAnimationFrame(reveal)
  }
  if(!pending.size)observe.disconnect()
 });
 for(const tile of pending){
  tile.inert=true;
  observe.observe(tile,{attributes:true,attributeFilter:['class']})
 }
}
function build(){if(built)return;built=true;cards=float();piles();examples();demos()}
// 돌아온 자리를 지킨다: 위의 칸들이 늦게 그려지며 밀려도 다섯 초 동안 그 칸에 맞춰 둔다. 손을 대면 바로 놓는다
function stay(el){let on=true;const off=()=>{on=false};for(const e of ['pointerdown','wheel','touchstart','keydown'])addEventListener(e,off,{once:true,capture:true,passive:true});const t0=performance.now(),fit=()=>{if(!on||performance.now()-t0>5000)return;if(!host.hidden){const d=el.getBoundingClientRect().top-host.getBoundingClientRect().top-(parseFloat(getComputedStyle(host).scrollPaddingTop)||0);if(Math.abs(d)>5)host.scrollTo({top:host.scrollTop+d,behavior:'instant'})}setTimeout(fit,110)};setTimeout(fit,40)}

requestAnimationFrame(drift);
Lang.carry41();
globalThis.Door={go,rest,wake,dress,
 // 지금 보는 칸의 이름. 체험에서 돌아올 때 그 칸으로(sessionStorage 의 lt72.doorAt)
 at(){const H=host.getBoundingClientRect(),y=H.top+H.height*.45;return host.hidden?'':[...root.querySelectorAll('section')].find(s=>{const r=s.getBoundingClientRect();return s.id&&r.height>10&&r.top<=y&&r.bottom>y})?.id||''},
 look:ko?DW('look'):'',
 drop(){awake=false;for(const s of shows)(s.drop||s.rest)?.()},
 show(id){requestAnimationFrame(()=>$('#'+id)?.scrollIntoView({block:'start'}))},
 draw(){
   build();plain();if(readLocal('doorSeen')!=='1')storeLocal('doorSeen','1');
   let at='';try{at=sessionStorage.getItem('lt72.doorAt')||'';sessionStorage.removeItem('lt72.doorAt')}catch{}if(/^\w+$/.test(at)&&$('#'+at))stay($('#'+at));
   const foot=document.getElementById('myDataFoot');if(foot&&foot.parentNode!==host){foot.slot='foot';host.append(foot)}      // 약관 · 처리방침 · 의견: 대문의 맨 아래(회원도 홈이 대문이다)
   const t=Store.draft();$('#draftBack').hidden=!t;if(t)$('#draftBack').innerHTML='<span class="dbPics">'+t.moments.slice(0,3).map(m=>photo(m,true)).join('')+'</span><b>'+esc(DW('draft',{n:t.moments.length}))+'</b><small>'+esc(DW(Store.nick?'draftIn':'draftOut'))+'</small>';
   cards.forEach(place);come();dress();wake()
 }};
// #3063 넓은 화면: 말이 길어도(에스파냐어 등) 대문 제목이 화면 밖으로 잘리지 않게 글자 크기를 맞춘다.
// 들어갈 자리를 재어 모자라면 그만큼 줄이고, 글꼴이 뒤늦게 바뀌어도 다시 맞춘다. 너무 작아지면 더 줄이지 않고 줄을 나눈다.
{
 const intro=$('#hello .intro'),h1=intro?.querySelector('h1');
 if(h1){
  const FLOOR=26;
  const fitTitle=()=>{
   h1.classList.remove('wrap');
   intro.style.removeProperty('--size');
   let size=parseFloat(getComputedStyle(h1).fontSize);
   for(let n=0;n<6;n++){
    const room=h1.clientWidth,need=h1.scrollWidth;
    if(!room||need<=room+0.5)break;
    size=size*Math.max(0,room-2)/need;
    if(size<FLOOR)break;
    intro.style.setProperty('--size',size.toFixed(2)+'px')
   }
   const room=h1.clientWidth,need=h1.scrollWidth;
   if(room&&need>room+0.5){intro.style.setProperty('--size',FLOOR+'px');h1.classList.add('wrap')}
   return h1.scrollWidth>h1.clientWidth+0.5
  };
  const fit=()=>{if(fitTitle())fitTitle()};
  const rs=new ResizeObserver(fit);rs.observe(intro);rs.observe(h1);
  document.fonts?.addEventListener?.('loadingdone',fit);document.fonts?.ready?.then(fit).catch(()=>{});
  addEventListener('resize',fit);addEventListener('load',fit);
  fit();
  // 글꼴이 다 온 뒤에 바뀌는 경우(늦게 도착한 글꼴)를 처음 1~2초 지켜본다. 넘치면 다시 맞춘다.
  let left=90;const tick=()=>{if(h1.scrollWidth>h1.clientWidth+0.5)fit();if(--left>0)requestAnimationFrame(tick)};
  requestAnimationFrame(tick)
 }
}
