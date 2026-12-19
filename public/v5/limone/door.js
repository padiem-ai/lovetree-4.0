// 대문: 여섯 친구, 내 순간 담기, 누군가의 트리, 놀이 상자, 여덟 가지 모습.
// 링크 칸과 [내 순간 담기] 는 사이트에 하나뿐인 담기 창을, 트리는 트리 페이지를, 놀이는 놀이판을 연다.
import {buddies} from './data.js';
import {icon,esc,photo,lemon} from './views/kit.js';
import {views,NAMES,sheet,look,motion} from './shapes.js';
import {catalog,land,stamp,origin,Arcade} from './arcade.js';
const host=document.getElementById('door'),root=host.attachShadow({mode:'open'});
root.adoptedStyleSheets=[look,land,motion,await sheet('/v5/limone/door.css')];
root.innerHTML=`<div class="land">
<header id="mast"><a href="/v5/" class="logo"><img src="/v5/limone/assets/mark.svg" width="32" height="32" alt="">LoveTree</a>
 <nav><button data-go="trees">둘러보기</button><button data-go="friends">만들기</button>
 <a class="to41" data-to41 href="/v41/" aria-label="러브트리 4.1 화면으로 가기">러브트리 4.1</a><button class="circle" id="mode"></button><button class="circle" id="bell" aria-label="알림" hidden></button><button class="pill small" id="account"></button></nav></header>
<aside id="progress" aria-label="장면 이동"></aside>
<main>
 <section id="hello" class="dark"><div class="sky"></div>
  <div class="intro"><div id="family"></div><h1>좋아하는 순간부터<span>.</span></h1>
   <form id="first"><input type="text" inputmode="url" placeholder="유튜브 링크 붙여넣기" aria-label="유튜브 링크 붙여넣기" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="pill primary">담기</button></form>
   <button class="chip" id="draftBack" hidden></button></div>
  <button class="circle" id="motion"></button>
  <button class="down" data-go="trees" aria-label="트리 보러 가기">${icon('down')}</button></section>
 <section id="trees" class="paper"><div class="poster"><h2 lang="en">EVERY<br>MOMENT<br>MOVES<span>.</span></h2><span class="sticker" aria-hidden="true">${lemon(1)}</span></div>
  <div class="shelf"><div class="shelfTop"><span class="look2"><button aria-pressed="true">트리</button><button id="toMoments">순간</button></span><h3>누군가의 트리</h3><div class="arrows"><button class="circle" aria-label="앞 트리" data-slide="-1">${icon('left')}</button><button class="circle" aria-label="뒤 트리" data-slide="1">${icon('right')}</button></div></div><div id="piles"></div></div></section>
 <section id="moment" class="dark"><div class="stage"><div id="feature">
   <h2>마음이 움직인 순간을 담고,<br>그 순간들이 이어져 <em>나만의 이야기</em>가 됩니다<span>.</span></h2>
   <div class="spread"><h3 id="reelName"></h3><div class="arrows"><button class="circle" id="prior" aria-label="앞 트리">${icon('left')}</button><button class="circle" id="after" aria-label="다음 트리">${icon('right')}</button></div></div>
   <div class="screen"></div><div class="spread" id="reelRow"></div><p id="reelLine"></p>
   <div class="tools"><button class="pill" data-go="friends">나도 만들어 볼래요 ${icon('down')}</button><button class="pill primary" id="openTree">${icon('plant')} 트리 열기</button></div>
  </div><div id="growing"></div></div></section>
 <section id="friends" class="paper"><div class="choose"><h2>어떤 트리를<br class="narrow"> 만들어 볼까요<span>?</span></h2></div>
  <button id="bigAdd" data-add-moment><div>${buddies.map((_,i)=>lemon(i)).join('')}</div><b>내 순간 담기 ${icon('plus')}</b></button><div id="filters"></div><div id="choices"></div>
  <button id="seeStyles" class="pill" data-go="styles">트리 모양 둘러보기 ${icon('down')}</button></section>
 <section id="styles" class="dark"><div class="choose"><h2>한 그루, 여덟 가지 모습<span>.</span></h2></div><div id="samples"></div>
  <button class="pill primary" data-add-moment>${icon('plus')} 내 트리 만들기</button>
  <footer><span>LoveTree <small>by Limone</small></span><button data-go="hello">맨 위로 ${icon('up')}</button></footer></section>
</main></div>`;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
const world=root.firstElementChild,sections=$$('section'),trees=SITE.trees;
const tree=(t,skin)=>({...asTree(t),skin,characterId:LEMONS.indexOf(t.characterId)});

// ---------- 화면 옮기기 · 밝기 ----------
const go=id=>$('#'+id).scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
$('#progress').innerHTML=sections.map(({id},i)=>'<button data-go="'+id+'" aria-label="'+['첫 화면','누군가의 트리','오늘의 트리','놀이','트리 모양'][i]+'"></button>').join('');
const pref=()=>({light:'light',dark:'night'})[readLocal('theme')]||'';
// 고르지 않았으면 장마다 어둡고 밝은 그대로 둔다.
const lightAt=y=>pref()?pref()==='light':sections.some(s=>{const r=s.getBoundingClientRect();return s.classList.contains('paper')&&r.top<=y&&r.bottom>y});
function sync(){
 if(host.hidden)return;
 let at=0;sections.forEach((s,i)=>{if(s.getBoundingClientRect().top<innerHeight*.46)at=i});
 $$('#progress button').forEach((e,i)=>e.setAttribute('aria-current',at===i));
 const day=lightAt(35),label=day?'어둡게':'밝게';
 $('#mast').classList.toggle('light',day);$('#progress').classList.toggle('light',lightAt(innerHeight/2));
 if($('#mode').ariaLabel!==label){$('#mode').ariaLabel=label;$('#mode').innerHTML=icon(day?'moon':'sun')}
}
$('#mode').onclick=()=>{LT.light(lightAt(35)?'dark':'light');dress()};
function dress(){const p=pref();world.classList.toggle('light',p==='light');world.classList.toggle('night',p==='night');sync()}
host.addEventListener('scroll',sync,{passive:true});addEventListener('resize',sync);

// ---------- 첫 화면 ----------
let still=reduced();
function pause(v){still=v;world.classList.toggle('paused',v);world.classList.toggle('play',!v);$('#motion').innerHTML=icon(v?'play':'pause');$('#motion').ariaLabel=v?'움직이기':'멈추기'}
$('#motion').onclick=()=>pause(!still);pause(still);
$('#family').innerHTML=buddies.map(([name,color],i)=>'<button class="buddy" aria-label="'+name+'" data-guide="'+i+'" style="--d:-'+i*.28+'s;--c:'+color+'">'+lemon(i)+'</button>').join('');
$$('[data-guide]').forEach(b=>b.onclick=()=>{
 // 누르면 이름을 말하며 폴짝 뛰고, 그다음에 놀이 상자가 열린다.
 if(b.classList.contains('hi'))return;b.classList.add('hi');
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;if(!calm)b.animate([{transform:'none'},{transform:'translateY(5px) scale(1.12,.86)',offset:.18},{transform:'translateY(-30px) scale(.95,1.08) rotate(-9deg)',offset:.48},{transform:'translateY(0) scale(1.1,.9)',offset:.76},{transform:'none'}],{duration:640,easing:'ease-out'});
 setTimeout(()=>{b.classList.remove('hi');Arcade.guide(+b.dataset.guide)},calm?400:820)
});
// 배경의 카드: 천천히 흐른다. 손으로 끌 수 있고, 놓으면 그 자리에서 다시 흐른다. 누르면 그 트리로 간다.
const sky=$('.sky'),tilt=[-8,9,12,5,-7,11,4,-10],wide=[17.5,14,17.5,17.5,17.5,17.5,17.5,17.5];
const first=[[4,14],[31,-7],[74,8],[-9,43],[90,41],[11,72],[46,86],[73,70]];
const cards=first.map(([x,y],i)=>{
 const t=trees[i%trees.length],el=LT.el('figure');
 el.innerHTML='<button aria-label="'+esc(t.name)+'">'+photo(t.moments[0],true)+'</button>';el.style.setProperty('--r',tilt[i]+'deg');sky.append(el);
 const c={el,x:x/100,y:y/100,vx:0,vy:0,speed:.0062+(i%3)*.0024,phase:i*1.7,t:i,hold:false};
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
     if(e.type==='pointerup'&&far<7){if(c.front)openTree(c.t%trees.length);else{for(const o of cards){o.front=o===c;o.el.classList.toggle('front',o.front)}c.vx=c.vy=0}}else if(far>=7&&c.front){c.front=false;el.classList.remove('front')}
   }
 };
 // 글쇠로도 연다.
 el.firstChild.onclick=e=>{if(!e.detail)openTree(c.t%trees.length)};
 return c
});
const place=c=>{const bob=still||c.hold?0:Math.sin(performance.now()/2600+c.phase)*9;c.el.style.transform='translate('+(c.x*innerWidth).toFixed(1)+'px,'+(c.y*host.clientHeight+bob).toFixed(1)+'px) rotate(var(--r))'};
let tick=0;
function drift(now){
 const dt=Math.min(.05,(now-tick)/1000);tick=now;
 if(!host.hidden&&!still&&host.scrollTop<innerHeight&&!Arcade.on&&!document.hidden)for(const c of cards){
   if(c.hold)continue;
   if(c.front){const w=c.el.offsetWidth/innerWidth,h=c.el.offsetHeight/host.clientHeight,tx=clamp(c.x,.03,.97-w),ty=clamp(c.y,.13,.9-h);c.x+=(tx-c.x)*.085;c.y+=(ty-c.y)*.085;place(c);continue}
   c.x+=(c.vx-c.speed)*dt;c.y+=c.vy*dt;c.vx*=.94**(dt*60);c.vy*=.94**(dt*60);
   const w=c.el.offsetWidth/innerWidth,h=c.el.offsetHeight/host.clientHeight;
   if(c.x<-w*1.15)c.x=1+w*.1;if(c.x>1+w*.2)c.x=-w*1.1;
   c.y=clamp(c.y,-h*.5,1-h*.35);place(c)
 }
 requestAnimationFrame(drift)
}
const openTree=(i,at=0)=>LT.go('/tree?g=s'+i,{at,play:true});
const field=$('#first input'),add=()=>{const url=field.value.trim();field.value='';Composer.open({url})};
field.oninput=()=>{if(parseVideo(field.value))add()};
$('#first').onsubmit=e=>{e.preventDefault();add()};
$('#draftBack').onclick=()=>LT.go('/new');
$('#account').onclick=()=>Store.nick?LT.go('/space'):LT.login();
$('#bell').innerHTML='<i>'+globalIcon('bell')+'</i><b hidden></b>';
$('#bell').onclick=e=>News.toggle(e.currentTarget);
$('.logo').onclick=e=>{e.preventDefault();go('hello')};

// ---------- 누군가의 트리 ----------
const stack=t=>{const n=t.moments.length;return '<span class="stack">'+[2,1,0].map(i=>photo(t.moments[i%n],true)).join('')+'</span>'};
$('#piles').innerHTML=trees.map((t,i)=>'<button data-tree="'+i+'" class="pile">'+stack(t)+'<b>'+esc(t.name)+'</b><small>'+esc(LT.list(t.who,'순간 '+t.moments.length))+'</small></button>').join('');
$('#toMoments').onclick=()=>LT.go('/moments');
$$('[data-tree]').forEach(b=>b.onclick=()=>openTree(+b.dataset.tree));
$$('[data-slide]').forEach(b=>b.onclick=()=>$('#piles').scrollBy({left:+b.dataset.slide*$('#piles').clientWidth*.79,behavior:'smooth'}));

// ---------- 오늘의 트리: 재생기가 다 보일 때만 튼다(소리 없이, 하나만) ----------
let cur=0,at=0,seen=false,film=null,awake=false,sound=false,bad=0;
const slot=$('#feature .screen');
function reel(i,n=0,play=true){
 cur=(i+trees.length)%trees.length;at=n;
 const t=trees[cur],m=t.moments[at];
 $('#reelName').textContent=t.name;$('#reelLine').textContent=LT.line(m);
 $('#reelRow').innerHTML='<span>'+stamp(m.start)+' – '+stamp(m.end)+'</span><button class="chip" id="sound">'+(sound?'소리 끄기':'소리 켜기')+'</button>'+origin(m);
 $('#sound').onclick=()=>{sound=!sound;film?.sound(sound);$('#sound').textContent=sound?'소리 끄기':'소리 켜기'};
 const grow=$('#growing'),same=grow.dataset.t===String(cur);
 views.love(grow,Object.assign(grow.tree&&same?grow.tree:grow.tree={},tree(t,'love')),{selected:at,onPick:k=>reel(cur,k),hold(){}});
 grow.classList.toggle('calm',same);grow.dataset.t=cur;
 if(awake&&play)start()
}
function start(){
 film??=makePlayer(slot,{quiet:()=>!sound,state(){},tick(){bad=0},end:next,fail(){film.drop();if(++bad<8&&awake)next()}});
 film.play(trees[cur].moments[at])
}
function next(){if(at+1<trees[cur].moments.length)reel(cur,at+1);else reel(cur+1)}
$('#prior').onclick=()=>reel(cur-1);$('#after').onclick=()=>reel(cur+1);$('#openTree').onclick=()=>openTree(cur,at);
const free=()=>!host.hidden&&!Composer.on&&!Arcade.on&&!document.hidden&&!document.querySelector('dialog[open]');
function wake(){if(awake||!seen||!free())return;awake=true;if(film?.on&&film.ready)film.resume();else start()}
function rest(){awake=false;film?.pause()}
// 위쪽 메뉴에 가려지지 않고 다 보일 때만 튼다.
new IntersectionObserver(([e])=>{seen=e.intersectionRatio>=.97;if(seen)wake();else rest()},{root:host,rootMargin:'-66px 0px 0px 0px',threshold:[0,.5,.97,1]}).observe(slot);
document.addEventListener('visibilitychange',()=>document.hidden?rest():wake());

// ---------- 놀이 ----------
const kinds=['전체','함께','도전','이야기','쇼츠'];
const kind=k=>['suga','v','jimin','six'].includes(k)?'쇼츠':['talk','duo','duel','counter','relay','meet','yeotalk'].includes(k)?'함께':['then','jk','san','back','binge','yeo','deny','gather'].includes(k)?'이야기':'도전';
function filter(id='전체'){
 $('#filters').innerHTML=kinds.map(k=>'<button class="chip" aria-pressed="'+(id===k)+'">'+k+'</button>').join('');
 $$('#filters button').forEach(b=>b.onclick=()=>filter(b.textContent));
 $('#choices').innerHTML=[...catalog.values()].filter(g=>id==='전체'||kind(g.id)===id).map(g=>'<button class="choice" style="--c:'+g.color+'" data-game="'+g.id+'">'+lemon(g.characterId)+'<b>'+esc(g.title)+'</b><small>'+esc(g.desc)+'</small></button>').join('');
 $$('#choices button').forEach(b=>b.onclick=()=>Arcade.open(b.dataset.game))
}
root.querySelector('[data-to41]').onclick=e=>{e.preventDefault();location.assign(LT.to41())};
$$('[data-add-moment]').forEach(b=>b.onclick=()=>Composer.open());
$$('[data-go]').forEach(b=>b.onclick=()=>go(b.dataset.go));

// ---------- 여덟 가지 모습 ----------
$('#samples').innerHTML=Object.entries(NAMES).map(([k,v])=>'<button data-style="'+k+'"><div></div><b>'+v+' '+icon('out')+'</b></button>').join('');
const samples=new IntersectionObserver(list=>list.forEach(e=>{
 if(!e.isIntersecting)return;
 samples.unobserve(e.target);const k=e.target.dataset.style,i=Object.keys(NAMES).indexOf(k),box=e.target.firstChild;box.inert=true;
 views[k](box,tree(trees[(i+1)%trees.length],k),{selected:0,onPick(){},hold(){}})
}),{root:host,rootMargin:'300px'});
$$('[data-style]').forEach((b,i)=>{samples.observe(b);b.onclick=()=>LT.go('/tree?g=s'+(i+1)%trees.length,{at:0,play:true,wear:b.dataset.style})});

filter();requestAnimationFrame(drift);
globalThis.Door={go,rest,wake,
 drop(){awake=false;film?.drop();film=null;bad=0},
 // 알림 종의 숫자: news.js 가 부른다.
 news(n){const b=$('#bell');b.hidden=!Store.nick;b.lastChild.hidden=!n;b.lastChild.textContent=n>99?'99+':n},
 show(id,tab){if(tab)filter(tab);requestAnimationFrame(()=>$('#'+id).scrollIntoView({block:'start'}))},
 draw(){
   const t=Store.draft();$('#draftBack').hidden=!t;if(t)$('#draftBack').textContent='담은 순간 '+t.moments.length+' ›';
   $('#account').textContent=Store.nick?'나의 공간':'로그인';cards.forEach(place);dress();if(!$('#growing').firstChild)reel(0,0,false);wake()
 }};
