// 대문(디자인 v7.12 limone/door.js): 일곱 친구, 누군가의 트리(추천), 오늘의 트리, 같이 놀아요, 내 순간 담기, 한 그루 여러 모습(gallery.js).
// 손님의 첫 화면('/', host 에 front 표)과 놀이 메뉴('/door')가 이 파일 하나를 쓴다. 머리줄(#mast)과 놀이 목록(#friends)은 '/door' 에만 나온다.
// 링크 칸과 [내 순간 담기] 는 사이트에 하나뿐인 담기 창을, 트리는 트리 페이지를, 놀이는 놀이판을 연다.
import {buddies} from '/v5/limone/data.js';
import {icon,esc,photo,lemon} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import {look,motion,pcOn,viewOf,sheetsOf,grownLook,pcChange} from './shapes.js';
import {gallery,plain,felt,starter as startCell,PICKS} from './gallery.js';
import {catalog,land,stamp,origin,Arcade,MENU,menuName,descOf} from '/v5/limone/arcade.js';
const host=document.getElementById('door'),root=host.attachShadow({mode:'open'});
root.adoptedStyleSheets=[look,land,motion,await sheet('/v51/limone/door.css'),await sheet('/v51/limone/front51.css')];
// 제목: 앞에 친구, 뒤에 열매 점(디자인 122번)
const CITRON=(c,l)=>'<g transform="rotate(-24 20 22)"><path fill="'+c+'" d="M3 22c1.700-1 2.900-2.300 4.200-4.600C9.900 12.700 14.500 10 20 10s10.100 2.700 12.800 7.400c1.300 2.300 2.500 3.600 4.200 4.600-1.700 1-2.900 2.300-4.200 4.600C30.100 31.300 25.500 34 20 34S9.900 31.300 7.200 26.600C5.900 24.300 4.700 23 3 22Z"/><path d="M11 19.500c1.300-2.800 3.700-4.600 6.800-5.200" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2.400" stroke-linecap="round"/></g><path fill="'+l+'" d="M20 10c.500-5.500 5.500-9 12-7.500C31 8 26 11.500 20 10Z"/>';
const SLICE=(c,l)=>'<circle cx="20" cy="21" r="16" fill="'+c+'"/><circle cx="20" cy="21" r="12.800" fill="#fffdf6"/><g fill="'+c+'">'+[0,60,120,180,240,300].map(a=>'<path d="M20 19.400 16.300 12.300Q20 8.400 23.700 12.300Z" transform="rotate('+a+' 20 21)"/>').join('')+'</g><path fill="'+l+'" d="M27 6c1-4.500 5.500-7 11-5-1 4.800-5.500 7-11 5Z"/>';
const BLOOM=(c,l)=>CITRON(c,l)+'<g fill="#fff">'+[0,72,144,216,288].map(a=>'<ellipse cx="30" cy="25" rx="2.800" ry="4" transform="rotate('+a+' 30 29)"/>').join('')+'</g><circle cx="30" cy="29" r="2.200" fill="#ffc93c"/>';
const DOTS={lemon:CITRON('#ffd93b','#86bf5a'),orange:SLICE('#ffab4a','#86bf5a'),sky:CITRON('#8fb8ff','#5fb98f'),mint:SLICE('#5fd0bb','#3f9d7f'),lilac:BLOOM('#b9a8ff','#86bf5a'),pink:BLOOM('#ff8fb1','#86bf5a'),lime:SLICE('#b7da4f','#5fa34a')};
const ldot=k=>'<i class="ldot" aria-hidden="true"><svg viewBox="0 0 40 40">'+DOTS[k]+'</svg></i>',lem=i=>i===6?'<span class="lemon rewind" aria-hidden="true"></span>':lemon(i);      // 일곱째 또리는 그림이 따로 있다
const ko=Lang.now==='ko',say=(fresh,old)=>T(ko?fresh:old);      // 새 글은 한국어 사전에만 있어 다른 말에서는 전의 글을 쓴다
const ttl=(text,who,k)=>'<i class="peek" aria-hidden="true">'+lem(who)+'</i><b class="tx">'+esc(text.replace(/[.\u3002]$/,''))+'</b>'+ldot(k);
// 화면 밖 그림은 가까이 갔을 때 부른다.
const later=html=>html.replaceAll('<img ','<img loading="lazy" decoding="async" ');
const home='/v51/';   // #3063 M1: 5.1 대문 로고도 /v51/ 로 돌아온다
root.innerHTML=`<div class="land">
<header id="mast"><a href="${home}" class="logo"><img src="/v5/limone/assets/mark.svg" width="32" height="32" alt="">LoveTree</a>
 <nav><button data-go="trees">${T('explore')}</button><button data-go="friends">${T('make')}</button>
 <button class="circle" data-lang-go data-tl="language" aria-haspopup="true"></button><a class="to41" data-to41 href="/v41/" aria-label="${esc(T('to41goLabel'))}">${esc(T('to41go'))}</a><button class="circle" id="mode"></button><button class="circle" id="bell" aria-haspopup="dialog" aria-expanded="false" aria-label="${esc(T('alerts'))}" hidden></button><button class="pill small" id="account"></button></nav></header>
<aside id="progress" aria-label="${esc(T('goToScene'))}"></aside>
<main>
 <section id="hello" class="dark"><div class="sky"></div>
  <div class="intro"><div class="famBox"><div id="family"></div><p id="tapTip" role="status" hidden></p></div><h1>${esc(T('startWithAMomentYou'))}<span>.</span></h1>
   <form id="first"><input type="text" inputmode="url" placeholder="${esc(T('pasteAYoutubeLink'))}" aria-label="${esc(T('pasteAYoutubeLink'))}" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="pill primary">${esc(T('save'))}</button></form>
   <button class="chip" id="draftBack" hidden></button></div>
  <button class="circle" id="motion"></button>
  <button class="down" data-go="trees" aria-label="${esc(T('seeTheTrees'))}">${icon('down')}</button></section>
 <section id="trees" class="paper"><div class="poster"><h2 lang="en">EVERY<br>MOMENT<br>MOVES${ldot('lemon')}</h2><span class="sticker" aria-hidden="true">${lem(1)}</span></div>
  <div class="shelf"><div class="shelfTop"><h3 class="ttl mid">${ttl(T('someonesTree'),3,'orange')}</h3><div class="arrows"><button class="circle" aria-label="${esc(T('previousTree'))}" data-slide="-1">${icon('left')}</button><button class="circle" aria-label="${esc(T('nextTree'))}" data-slide="1">${icon('right')}</button></div></div><div id="piles"></div></div></section>
 <section id="moment" class="dark"><div class="mHead"><h2 class="ttl">${ttl(say('door51_feel','saveTheMomentsThatMoved'),6,'sky')}</h2><p>${esc(say('door51_link','andTheyConnectInto'))} <em>${esc(T('aStoryOfYourOwn'))}</em>${['ko','ja'].includes(Lang.now)?esc(say('door51_sign','sign')):''}</p></div><div class="stage"><div id="feature">
   <div class="spread"><h3><button type="button" id="reelName"></button></h3><div class="arrows"><button class="circle" id="prior" aria-label="${esc(T('previousTree'))}">${icon('left')}</button><button class="circle" id="after" aria-label="${esc(T('nextTree2'))}">${icon('right')}</button></div></div>
   <div class="screen"></div><div id="filmFail" role="status" hidden><span></span><button type="button" class="chip"></button></div><div class="spread" id="reelRow"></div><p id="reelLine"></p>
   <div class="tools"><button class="pill primary" data-go="styles">${icon('plant')} ${esc(T('iWantToMakeOne'))}</button></div>
  </div><div id="growing"></div></div></section>
 <section id="plays" class="dark frontOnly"><h2 class="ttl">${ttl(T('door51_plays'),5,'mint')}</h2><div id="pboxRow"></div><div id="playGrid" class="cats"></div><button type="button" class="pill" id="allPlays">${esc(T('door51_allPlays'))} ${icon('right')}</button></section>
 <section id="friends" class="paper doorOnly"><div class="choose"><h2>${esc(T('doorPickTree'))}<span>?</span></h2></div>
  <button id="bigAdd" data-add-moment><div>${buddies.map((_,i)=>lemon(i)).join('')}</div><b>${esc(T('saveMyMoment'))} ${icon('plus')}</b></button><div id="filters"></div><div id="choices"></div>
  <button id="seeStyles" class="pill" data-go="styles">${esc(T('browseShapes'))} ${icon('down')}</button></section>
 <section id="styles" class="paper"><div class="choose frontOnly"><h2 class="ttl">${ttl(T('saveMyMoment'),0,'lemon')}</h2></div><div id="shelf" class="frontOnly"></div>
  <div class="oneTree"><h2 class="ttl">${ttl(T('oneTreeManyLooks'),2,'lilac')}</h2><div id="shapeGrid"></div></div>
  <footer><span>LoveTree <small>by Limone</small></span><a class="frontOnly old41" data-to41 href="/v41/" aria-label="${esc(T('to41goLabel'))}">${esc(T('to41go'))}</a><button type="button" data-notice>${esc(say('door51_notices','notices'))}</button><button data-go="hello">${esc(T('backToTop'))} ${icon('up')}</button></footer><slot name="foot"></slot></section>
</main></div>`;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
// #3063 M0: 대문 머리줄(#mast, 놀이 메뉴 '/door' 에만 나온다)에 판 고르기(4.1 · 5 · 5.1)를 4.1 단추 옆에 붙인다. 맨 끝 줄의 4.1 글에는 붙이지 않는다.
if(typeof Ver==='object'&&Ver)Ver.mount($('#mast'));
const world=root.firstElementChild,sections=$$('section'),trees=PICKS.map(i=>SITE.trees[i]);      // trees: 대문에 서는 차례. 여는 번호는 PICKS 에 있다
const tree=(t,skin)=>({...felt(t),skin,characterId:LEMONS.indexOf(t.characterId)});

// ---------- 화면 옮기기 · 밝기 ----------
const go=async id=>{if(id==='styles')await showPlays().catch(()=>{});$('#'+id).scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'})};      // 위 칸이 늦게 차면 자리가 밀리므로 먼저 채운다
const SPOT={hello:'start',trees:'someonesTree',moment:'todaysTree',plays:'door51_plays',friends:'plays',styles:'treeLooks'};
// '/' 와 '/door' 는 나오는 장이 하나씩 다르다.
let shown51=[];
function dots(){
 shown51=sections.filter(s=>getComputedStyle(s).display!=='none');
 // 디자인의 점은 여섯이고 첫 점은 숨은 칸의 것이라 둘째 점부터 켜진다('/' 에서만)
 $('#progress').innerHTML=(host.classList.contains('front')?'<button data-go="hello" class="gone" tabindex="-1" aria-hidden="true"></button>':'')+shown51.map(({id})=>'<button data-go="'+id+'" aria-label="'+esc(T(SPOT[id]))+'"></button>').join('');
 $$('#progress button').forEach(b=>b.onclick=()=>go(b.dataset.go))
}
const pref=()=>({light:'light',dark:'night'})[readLocal('theme')]||'';
// 고르지 않았으면 장마다 어둡고 밝은 그대로 둔다.
const lightAt=y=>pref()?pref()==='light':sections.some(s=>{const r=s.getBoundingClientRect();return s.classList.contains('paper')&&r.top<=y&&r.bottom>y});
function sync(){
 if(host.hidden)return;
 let at=0;shown51.forEach((s,i)=>{if(s.getBoundingClientRect().top<innerHeight*.46)at=i});
 $$('#progress button:not(.gone)').forEach((e,i)=>e.setAttribute('aria-current',at===i));
 const day=lightAt(35),label=day?T('dark'):T('light');
 $('#mast').classList.toggle('light',day);$('#progress').classList.toggle('light',lightAt(innerHeight/2));
 if($('#mode').ariaLabel!==label){$('#mode').ariaLabel=label;$('#mode').innerHTML=icon(day?'moon':'sun')}
 $('#mode').setAttribute('aria-pressed',String(day));
}
$('#mode').onclick=()=>{LT.light(lightAt(35)?'dark':'light');dress()};
function dress(){const p=pref();world.classList.toggle('light',p==='light');world.classList.toggle('night',p==='night');sync()}
host.addEventListener('scroll',sync,{passive:true});addEventListener('resize',sync);

// ---------- 첫 화면 ----------
let still=reduced();
function pause(v){still=v;world.classList.toggle('paused',v);world.classList.toggle('play',!v);$('#motion').innerHTML=icon(v?'play':'pause');$('#motion').ariaLabel=v?T('move'):T('pause')}
$('#motion').onclick=()=>pause(!still);pause(still);
// 화면에 서는 차례 · 색 · 입버릇 · 누르면 여는 놀이 분야는 디자인 자료(limone/friends.js)의 값이다.
const FAMILY=[[3,'pangi','iSawThatSmile','#ffdbad','laugh'],[6,'tori','ohThisIsWhereI','#cedffd','back'],[2,'luna','justOneMoreForReal','#e3dbff','scene'],[4,'lime','waitTheLeftEyebrow','#ddefa1','quiz'],[5,'moni','myReplyIsThisScene','#bfece7','together'],[0,'remi','iPickThisYou','#ffeb97','together'],[1,'rosie','didItHitYouRight','#ffd4d7','crush']],HEX=new Map(FAMILY.map(f=>[f[0],f[3]]));
$('#family').innerHTML=FAMILY.map(([i,name,line,hex,cat],n)=>'<button class="buddy" aria-label="'+esc(T(name)+' · '+T(line))+'" data-guide="'+i+'" data-cat="'+cat+'" style="--d:-'+n*.28+'s;--c:'+hex+'"><em aria-hidden="true"><b>'+esc(T(name))+'</b>'+esc(T(line))+'</em>'+lem(i)+'</button>').join('');
$$('[data-guide]').forEach(b=>b.onclick=()=>{
 // 누르면 이름과 입버릇을 말하며 폴짝 뛰고, 그다음에 그 친구의 놀이가 열린다.
 if(b.classList.contains('hi'))return;b.classList.add('hi');$('#tapTip').hidden=true;
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;if(!calm)b.animate([{transform:'none'},{transform:'translateY(5px) scale(1.12,.86)',offset:.18},{transform:'translateY(-30px) scale(.95,1.08) rotate(-9deg)',offset:.48},{transform:'translateY(0) scale(1.1,.9)',offset:.76},{transform:'none'}],{duration:640,easing:'ease-out'});
 setTimeout(()=>{b.classList.remove('hi');if(!host.hidden&&!document.querySelector('dialog[open]')){if(typeof Steps51==='object')Steps51.next();LT.go('/play?c='+b.dataset.cat)}},calm?700:1150)
});
// [눌러 보세요]: 이 브라우저에서 한 번 본 사람에게는 다시 뜨지 않는다.
function hint(){
 const p=$('#tapTip');if(!host.classList.contains('front')||readLocal('how.door')||!p.hidden)return;
 const img=LT.el('img');img.alt='';img.src='/v5/lemon/'+(Brand.now||'wave')+'.png';p.replaceChildren(img,T('doorTap'));p.hidden=false;storeLocal('how.door','1')
}
// 배경의 카드: 천천히 흐른다. 손으로 끌 수 있고, 놓으면 그 자리에서 다시 흐른다. 누르면 그 트리로 간다.
const sky=$('.sky'),tilt=[-8,9,12,5,-7,11,4,-10,7,-5,10,-9];
const first=[[4,14],[74,8],[11,72],[73,70],[90,41],[-9,43],[46,86],[31,-7],[57,22],[22,40],[84,88],[63,-6]];
// 좁은 화면은 작은 그림으로도 또렷하다. 첫 화면이 큰 그림 열두 장을 기다리지 않게 한다.
const small=matchMedia('(max-width:600px)');
let cards=[];const float=()=>first.map(([x,y],i)=>{
 const t=trees[i%trees.length],el=LT.el('figure');
 el.innerHTML='<button aria-label="'+esc(LT.list(T('lovetreePick'),t.name))+'">'+photo(t.moments[0],!small.matches)+'</button>';el.style.setProperty('--r',tilt[i]+'deg');sky.append(el);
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
   c.x+=(c.vx-c.speed*Math.max(1,1100/innerWidth))*dt;c.y+=c.vy*dt;c.vx*=.94**(dt*60);c.vy*=.94**(dt*60);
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
$('#account').onclick=()=>Store.nick?LT.go('/space'):LT.login();
$('#bell').innerHTML='<i>'+globalIcon('bell')+'</i><b hidden></b>';
$('#bell').onclick=e=>News.toggle(e.currentTarget);
$('.logo').onclick=e=>{e.preventDefault();go('hello')};

// ---------- 누군가의 트리 ----------
const stack=t=>{const n=t.moments.length;return '<span class="stack">'+[2,1,0].map(i=>photo(t.moments[i%n],true)).join('')+'</span>'};
const piles=()=>{$('#piles').innerHTML=trees.map((t,i)=>{const n=t.characterId==='rewind'?6:Math.max(0,LEMONS.indexOf(t.characterId));return '<button data-tree="'+i+'" class="pile" data-example="1">'+later(stack(t))+'<em class="rec" style="--c:'+HEX.get(n)+'">'+lem(n)+'<span>'+esc(T('door51_pick'))+'</span></em><b>'+esc(t.name)+'</b><small>'+esc(t.who)+'<i>'+(t.who?' · ':'')+esc(T('momentsN',t.n||t.moments.length))+'</i></small></button>'}).join('');
$$('[data-tree]').forEach(b=>b.onclick=()=>openTree(+b.dataset.tree))};
$$('[data-slide]').forEach(b=>b.onclick=()=>$('#piles').scrollBy({left:+b.dataset.slide*$('#piles').clientWidth*.79,behavior:'smooth'}));

// ---------- 오늘의 트리: 재생기가 다 보일 때만 저절로 튼다(소리 없이, 하나만). 자료 아끼기나 움직임 줄이기를 켠 사람에게는 저절로 틀지 않고, 그림이나 [소리 켜기]를 누르면 튼다 ----------
let asked=false;const thrift=()=>reduced()||navigator.connection?.saveData===true||matchMedia('(prefers-reduced-data:reduce)').matches,may=()=>asked||!thrift();
// 친구가 서로 다른 추천 트리 다섯이 차례로 나오고, 트리가 바뀌면 모양도 바뀐다.
const five=(()=>{const had=new Set(),out=[];trees.forEach((t,i)=>{if(out.length<5&&!had.has(t.characterId)){had.add(t.characterId);out.push(i)}});return out})(),LOOKS=['bloom','mind','lp','index'];
let slow=0,cur=0,at=0,seen=false,film=null,awake=false,sound=false,bad=0;
const slot=$('#feature .screen'),today=()=>trees[five[cur]];
function reel(i,n=0,play=true){
 cur=(i+five.length)%five.length;at=n;
 const t=today(),m=t.moments[at];slot.style.backgroundImage=TikTok51.is(m)?'':'url("https://i.ytimg.com/vi/'+encodeURIComponent(m.id)+'/hqdefault.jpg")';
 $('#reelName').textContent=t.name;$('#reelName').ariaLabel=T('door51_open',{x:t.name});$('#reelLine').textContent=LT.line(m);
 $('#reelRow').innerHTML='<span>'+stamp(m.start)+' – '+stamp(m.end)+'</span><button class="chip" id="sound">'+(sound?T('mute'):T('soundOn'))+'</button>'+origin(m);
 $('#sound').onclick=()=>{sound=!sound;if(sound&&!may()){asked=true;wake()}film?.sound(sound);$('#sound').textContent=sound?T('mute'):T('soundOn')};
 grow();if(awake&&play)start()
}
// 큰 나무 자리: 트리마다 새 칸에 그린다(앞 모양의 자국이 남지 않게). 마인드맵은 제 칸의 크기를 재서 그리므로 높이가 정해진 칸을 준다.
let grown=null,wide=0,near=false;
pcChange.addEventListener('change',grow);
function grow(){
 const room=$('#growing');if(!near)return;
 const t=today(),skin=LOOKS[cur%LOOKS.length],desktop=pcOn(skin);
 const same=grown?.cur===cur&&grown.desktop===desktop&&grown.el.isConnected&&Math.abs(room.clientWidth-wide)<=8;
 if(!same){
  grown?.el.front?.drop?.();
  grown?.el.leave?.();
  const box=LT.el('div','growBox'),el=document.createElement('div');
  box.dataset.skin=skin;
  if(desktop){
   const inner=box.attachShadow({mode:'open'});
   inner.adoptedStyleSheets=[...sheetsOf(skin),grownLook];
   inner.append(el)
  }else box.append(el);
  room.replaceChildren(box);
  grown={cur,desktop,el,tree:{}}
 }
 wide=room.clientWidth;grown.el.classList.toggle('calm',same);
 viewOf(skin)(grown.el,Object.assign(grown.tree,tree(t,skin)),{selected:at,onPick:k=>reel(cur,k),hold(){}})
}
new IntersectionObserver((entries,me)=>{if(entries.some(e=>e.isIntersecting)&&!near){near=true;me.disconnect();void Promise.all(five.map(i=>Data51.full('s'+PICKS[i]))).catch(()=>{}).then(()=>grow())}},{root:host,rootMargin:'400px'}).observe($('#growing'));
new ResizeObserver(()=>{
 const w=$('#growing').clientWidth;
 if(near&&w&&Math.abs(w-wide)>8)grow()
}).observe($('#growing'));
function start(){
 film??=makePlayer(slot,{quiet:()=>!sound,state(){},tick(){bad=0},end:next,fail(){film.drop();if(++bad<5&&awake)next();else stuck(true)}});
 stuck(false);film.play(today().moments[at]);
 // 재생기 자체를 못 받아 왔을 때도 검은 칸만 두지 않는다.
 clearTimeout(slow);if(!window.YT?.Player&&!TikTok51.is(today().moments[at]))slow=setTimeout(()=>{if(awake&&!window.YT?.Player){film.drop();stuck(true)}},8000)
}
// 여러 편이 잇따라 안 나오면 그대로 알리고 다시 틀 수 있게 한다.
function stuck(v){$('#filmFail').hidden=!v;if(v){$('#filmFail span').textContent=T('door51_film');const b=$('#filmFail button');b.textContent=T('loadFailedRetry');b.onclick=()=>{bad=0;if(!window.YT?.Player){const s=LT.el('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}start()}}}
function next(){if(at+1<today().moments.length)reel(cur,at+1);else reel(cur+1)}
$('#prior').onclick=()=>reel(cur-1);$('#after').onclick=()=>reel(cur+1);$('#reelName').onclick=()=>openTree(five[cur],at);
const free=()=>!host.hidden&&!Composer.on&&!Arcade.on&&!document.hidden&&!document.querySelector('dialog[open]');
slot.onclick=()=>{if(!awake&&!may()){asked=true;wake()}};
function wake(){if(awake||!seen||!free()||!may())return;awake=true;if(film?.on&&film.ready)film.resume();else start()}
function rest(){awake=false;film?.pause()}
// 위쪽 메뉴에 가려지지 않고 다 보일 때만 튼다. 기록 여러 개가 한 콜백에 묶여 올 수 있으니 마지막(지금) 기록으로 본다.
new IntersectionObserver(entries=>{seen=entries[entries.length-1].intersectionRatio>=.9;if(seen)wake();else rest()},{root:host,rootMargin:'-66px 0px 0px 0px',threshold:[0,.5,.9,1]}).observe(slot);
document.addEventListener('visibilitychange',()=>document.hidden?rest():wake());

// ---------- 놀이 ----------
// #3060 A-2·A-3(혜림 확정 1차): 놀이 메뉴는 열두 놀이만. 분류는 전체 + 여섯(입덕 순간·명장면·어디까지 버텨?·영상 퀴즈·추억 역주행·같이 하기).
// 카드를 누르면 바로 해 보고(손님도), 오른쪽 위 작은 + 는 내 영상으로 만들기(손님은 그때만 로그인 창).
const CAT_PLAY={laugh:'menuPlay.laugh',quiz:'menuPlay.v',back:'menuPlay.past'},catName=(k,key)=>T(CAT_PLAY[k]||key);
const kinds=[['전체',T('all')],...MENU.map(([k,key])=>[k,catName(k,key)])];
const menuIds=MENU.flatMap(([, ,ids])=>ids);
// 놀이 수(공개 합계): 놀이 상자 카드에 "N명이 해 봤어요"를 작게 적는다.
let played={},shown='전체';
function filter(id='전체'){
 shown=id;
 $('#filters').innerHTML=kinds.map(([k,label])=>'<button class="chip" data-kind="'+k+'" aria-pressed="'+(id===k)+'">'+label+'</button>').join('');
 $$('#filters button').forEach(b=>b.onclick=()=>filter(b.dataset.kind));
 const ids=id==='전체'?menuIds:(MENU.find(([k])=>k===id)||['', '', []])[2];
 $('#choices').innerHTML=ids.map(gid=>{
  const g=catalog.get(gid);if(!g)return '';
  return '<div class="choiceWrap"><button class="choice" style="--c:'+g.color+'" data-game="'+g.id+'">'+lemon(g.characterId)+'<b>'+esc(menuName(g))+'</b><small>'+esc(descOf(g))+'</small>'+(played[g.id]?'<small class="played">'+esc(T('playedN',{n:played[g.id]}))+'</small>':'')+'</button><button class="makePlus" type="button" data-make="'+g.id+'" aria-label="'+esc(T('makeWithMyVideo'))+'">+</button></div>'
 }).join('');
 $$('#choices button.choice').forEach(b=>b.onclick=()=>Arcade.open(b.dataset.game));
 $$('#choices .makePlus').forEach(b=>b.onclick=e=>{e.stopPropagation();Arcade.make(b.dataset.make)})
}
// 같이 놀아요(대문): 놀이 상자 일곱과 분류마다 놀이 하나. 놀이 화면과 같은 부품(playcard.js)이고, 가까이 갔을 때 받는다.
let playsUp=null;
const showPlays=()=>host.classList.contains('front')?playsUp??=import('./playcard.js').then(m=>{
 const g=$('#playGrid'),tone=()=>{g.dataset.theme=$('#pboxRow').dataset.theme=document.documentElement.dataset.theme==='light'?'light':'dark'};tone();new MutationObserver(tone).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
 $('#pboxRow').replaceChildren(m.boxes());g.replaceChildren(...m.cards(m.cats.map(c=>c.ids[0])).map(c=>{const s=LT.el('section');s.append(c);return s}))
},e=>{playsUp=null;throw e}):Promise.resolve();
new IntersectionObserver(l=>{if(l.some(e=>e.isIntersecting))showPlays().catch(()=>{})},{root:host,rootMargin:'700px'}).observe($('#plays'));
$('#allPlays').onclick=()=>LT.go('/play');
function loadPlayed(){Promise.resolve(typeof account==='object'&&account.playCounts?account.playCounts():null).then(got=>{const next={};for(const row of (got&&got.games)||[])if(row&&row.game)next[row.game]=row.total;played=next;if(!host.hidden)filter(shown)}).catch(()=>{})}
$$('[data-add-moment]').forEach(b=>b.onclick=()=>Composer.open());
$$('[data-go]').forEach(b=>b.onclick=()=>void go(b.dataset.go));$('[data-notice]').onclick=()=>Mine.open('notice');

// 처음 열릴 때 한 번 짓는다. 다른 화면으로 바로 들어온 사람은 대문의 그림을 받지 않는다.
let built=false;
let cell=null;
// 그림을 기다리는 예시는 자리만 잡혀 있다. 원래의 등장 시점에 맞춰 자판에도 연다.
function examples(){
 const grid=$('#shapeGrid');
 gallery(grid,host);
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
function build(){if(built)return;built=true;cards=float();piles();filter();examples();cell=startCell($('#shelf'))}

requestAnimationFrame(drift);
// #3000: 대문(그림자 안)의 언어 단추와 4.1 링크 주소를 이어 준다.
Lang.wire();Lang.carry41();
globalThis.Door={go,rest,wake,
 drop(){awake=false;film?.drop();film=null;bad=0},
 // 알림 종의 숫자: news.js 가 부른다.
 news(n){const b=$('#bell');b.hidden=!Store.nick;b.lastChild.hidden=!n;b.lastChild.textContent=n>99?'99+':n},
 show(id,tab){if(tab)filter(tab);requestAnimationFrame(()=>$('#'+id).scrollIntoView({block:'start'}))},
 draw(){
   build();dots();plain();cell();hint();if(!host.classList.contains('front'))loadPlayed();      // 놀이 수는 놀이 목록이 있는 '/door' 에서만 읽는다
   const foot=document.getElementById('myDataFoot');if(foot&&!Store.nick&&foot.parentNode!==host){foot.slot='foot';host.append(foot)}      // 약관 · 처리방침 · 의견: 손님 첫 화면의 맨 아래
   const t=Store.draft();$('#draftBack').hidden=!t;if(t)$('#draftBack').textContent=T('savedMoments')+' '+t.moments.length+' ›';
   // #3073: 좁은 머리줄에서는 로그인(내 공간) 단추를 사람 그림만으로 보인다(여섯 말이 같은 모양) — 글은 읽기 이름으로 남긴다. #3076 /v5/ 고침을 5.1 에 맞춤.
   const who=Store.nick?T('menuSpace'):T('logIn'),acc=$('#account');
   if(acc.dataset.say!==who){acc.dataset.say=who;acc.innerHTML='<svg class="accountUser" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20c.8-3.8 3.7-6 7.5-6s6.7 2.2 7.5 6"/></svg><span class="accountSay"></span>';acc.querySelector('.accountSay').textContent=who;acc.ariaLabel=who}
   cards.forEach(place);dress();if(!$('#growing').firstChild)reel(0,0,false);wake()
 }};
// #3063 v51 배치 18: 머리줄이 넘치면 한 단씩 좁힌다(모양은 door.css 끝). 글꼴 · 알림 단추 · 로그인 글이 바뀌어도 다시 맞춘다.
{
 const mast=$('#mast'),nav=mast.querySelector('nav');
 const fit=()=>{for(let n=1;n<7;n++)mast.classList.remove('t'+n);for(let n=1;n<7&&mast.scrollWidth>mast.clientWidth;n++)mast.classList.add('t'+n)};
 const sizes=new ResizeObserver(fit);sizes.observe(mast);nav.querySelectorAll('button,a').forEach(b=>sizes.observe(b));
 new MutationObserver(fit).observe(nav,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden']});
 document.fonts?.addEventListener?.('loadingdone',fit);fit()
}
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

