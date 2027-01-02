// 대문(디자인 11판 limone/door.js). 손님의 첫 화면('/')이고, 로그인한 뒤에는 '/door' 로 본다. 머리줄은 사이트의 것 하나다.
// 첫 줄 → 이렇게 쉬워요 → 채널 → 체험 → 성적표 → 이사하기 → 누군가의 트리 → 순간의 여러 모습 → 놀이 여섯 → 한 그루.
// 링크 칸은 사이트에 하나뿐인 담기 창을, 트리는 트리 페이지를, 놀이는 놀이판을 연다. 시연은 첫 화면을 그린 뒤에 차례로 받는다.
import {icon,esc,photo,lemon} from '/v5/limone/views/kit.js';
import {DW} from './door-words.js';
const host=document.getElementById('door'),root=host.attachShadow({mode:'open'});
import './data51.js';
import {firstVisit,opening} from './door-route.js';
let full=null,job=null,queued=null;
async function css(...urls){
 const parts=await Promise.all(urls.map(async url=>{
  const response=await fetch(url);
  if(!response.ok)throw new Error(String(response.status));
  return response.text()
 }));
 const style=new CSSStyleSheet();
 style.replaceSync(parts.join('\n'));
 return style
}
function load(){
 if(job)return job;
 job=(opening||import('./door.js')).then(async m=>{
  root.adoptedStyleSheets=await m.styles(root.adoptedStyleSheets.at(-1));
  full=m;
  if(built){examples();align()}
  const pending=queued;
  queued=null;
  pending?.run();
  if(firstVisit)window.dispatchEvent(new Event('lt:plays-ready'))
 }).catch(()=>{
  job=null;
  finish('failed');
  LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>location.reload()])
 });
 return job
}
// 보기와 놀이판이 필요한 한 건만 기억한다. 대문과 놀이 목록은 그 등록을 기다리지 않는다.
let selection=0;
function finish(result){
 const pending=queued;
 queued=null;
 ++selection;
 pending?.resolve?.(result)
}
const cancel=()=>finish('cancelled');
function cancelPlay(task){
 if(queued?.promise&&(!task||queued.promise===task))cancel()
}
// 놀이판 등록 전에는 같은 주소·종류·놀이의 첫 선택만 실행한다. 나머지도 그 결과를 함께 받는다.
function choose(id,kind='play',extra=null){
 const here=LT.here();
 if(queued?.promise&&queued.here===here&&queued.kind===kind&&queued.id===id){
  const old=queued.extra;
  if(old===extra||kind==='play'&&old?.plain===extra?.plain&&old?.own===extra?.own&&old?.incoming===extra?.incoming)return queued.promise
 }
 cancel();
 const pending={here,kind,id,extra};
 pending.promise=new Promise(resolve=>{pending.resolve=resolve});
 pending.run=()=>{
  if(here!==LT.here())return pending.resolve('cancelled');
  try{
   if(kind==='who')Packs51.lobby('',id);
   else if(kind==='make')Arcade.make(id,extra);
   else Arcade.open(id,extra||{});
   pending.resolve('opened')
  }catch{
   pending.resolve('failed');
   LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>location.reload()])
  }
 };
 if(full)pending.run();
 else{
  queued=pending;
  LT.toast(T('loadingDots'));
  void load()
 }
 return pending.promise
}
addEventListener('offline',()=>{if(queued?.promise)finish('failed')});
function defer(run,path){
 cancel();
 // 목록끼리 옮길 때는 놀이판이 필요 없다. 고른 놀이 한 건과 달리 방문은 매번 기록한다.
 if(full||!firstVisit||['/','/door','/play','/trees','/moments','/find','/lovees','/space'].includes(path?.split('?')[0]))return false;
 queued={run};
 if(!job)void load();
 return true
}
addEventListener('popstate',cancel,{capture:true});
addEventListener('pagehide',cancel);
// 로그인 안내처럼 주소를 바꾸지 않는 다른 메뉴도 대기 중인 카드 선택을 취소한다.
document.addEventListener('click',e=>{
 const action=e.target.closest?.('[data-do]')?.dataset.do;
 if(action&&action!=='light'&&action!=='games')cancel()
},true);
let playPage=null,listing=null;
const onList=()=>LT.here().split('?')[0]==='/play';
function listPage(){
 if(!listing){
  listing=Promise.all([import('./plays.js'),css('/v51/limone/playcard51.css','/v51/plays.css')]).then(([page,style])=>{
   document.adoptedStyleSheets.push(style);
   playPage=page;
   return page
  }).catch(error=>{listing=null;throw error})
 }
 return listing
}
globalThis.Plays51={
 listPage,cancel,
 // 등록 대기열에서 꺼낸 뒤에도 자료를 받는 동안 화면이나 선택이 바뀔 수 있다.
 guard(run){
  const mark=selection;
  return value=>{if(mark===selection)run(value)}
 },
 draw(){
  if(playPage)return playPage.draw();
  const body=document.getElementById('plBody');
  const wait=LT.el('p','brNone',T('loadingDots'));
  wait.setAttribute('role','status');
  body.replaceChildren(wait);
  listPage().then(page=>{
   if(onList()&&wait.isConnected)page.draw()
  },()=>{
   if(!onList()||!wait.isConnected)return;
   body.replaceChildren();
   LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>location.reload()])
  })
 },
 cancelPlay,
 play(id,kind){
  return onList()?choose(id,kind):Promise.resolve('cancelled')
 }
};
// ---------- 추천 트리의 차례(확정 디자인 v7.12 limone/data.js · picks2.js) ----------
// 5 와 함께 쓰는 site.js 는 그대로 둔다. 값은 SITE.trees 의 번호다. 번호는 나눈 주소와 댓글이 가리키므로 바꾸지 않고, 대문에 서는 차례만 여기서 정한다.
const at=id=>SITE.trees.findIndex(t=>t.boardId===id),run=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
const DENY=1,BINGE=3;      // 옛 열하나 가운데 디자인에도 있는 둘
const ALL=[...run(at('p2_intro'),at('p2_atz7')),DENY,BINGE,...['tt_all','mx_bts','tt_girl','tt_boy','sc_shA','sc_shB','sc_lime','sc_sun','sc_flw','sc_blm','sc_vin','sc_mnA','sc_mnB','sc_brd','sc_cal','sc_lp','sc_book','sc_wall'].map(at)];
// 대문에 보이는 차례(디자인 11판): 케이팝 먼저, 한 팀이 몰리지 않게. 고전 영화와 팝은 뒤로
const FIRST=['p2_atz4','p2_rsc0','p2_atz3','p2_rsc1','p2_bts0','p2_rsc2','p2_drama','p2_atz0','p2_animal','p2_sport','p2_rsc4','p2_atz1'].map(at),BACK=[at('p2_movie'),at('p2_live'),at('p2_toon'),DENY];
const PICKS=[...FIRST,...ALL.filter(i=>!FIRST.includes(i)&&!BACK.includes(i)),...BACK];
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
 ${ko?'<section id="friend" class="dark one"><h2 class="ttl">'+peek(0,'friend')+'<b class="tx">'+esc(DW('friendT'))+'</b><span id="friendDot">'+ldot('lemon')+'</span></h2><p class="oneSay">'+esc(DW('friendLead'))+'</p><div class="crew" role="group" aria-label="'+esc(DW('friendPick'))+'"></div><div id="friendShow"></div><div class="tools tourMake"><button type="button" class="pill primary" id="agentTry">'+esc(DW('friendGo'))+'</button></div></section>':''}
 <section id="trees" class="paper"><div class="poster"><h2 lang="en">EVERY<br>MOMENT<br>MOVES${ldot('lemon')}</h2><div class="rosie">${peek(1,'trees')}<button type="button" class="come" id="come"></button></div></div>
  <div class="shelf"><div class="shelfTop"><h3 class="ttl mid"><b class="tx">${bare(T('someonesTree'))}</b><small class="way">${esc(DW('treesWay'))}</small></h3><div class="arrows"><button class="circle" aria-label="${esc(T('previousTree'))}" data-slide="-1">${icon('left')}</button><button class="circle" aria-label="${esc(T('nextTree'))}" data-slide="1">${icon('right')}</button></div></div><div id="piles"></div></div></section>
 <section id="moment" class="dark"><div class="mHead"><h2 class="ttl">${ttl(say('door51_feel','saveTheMomentsThatMoved'),6,'sky','moment')}</h2><p>${esc(say('door51_link','andTheyConnectInto'))} <em>${esc(T('aStoryOfYourOwn'))}</em>${['ko','ja'].includes(Lang.now)?esc(say('door51_sign','sign')):''}</p></div><div id="tour"></div><div class="tools tourMake"><button type="button" class="pill primary" data-go="hello">${icon('plant')} ${esc(T('iWantToMakeOne'))}</button></div></section>
 <section id="plays" class="dark"><h2 class="ttl">${ttl(T('door51_plays'),5,'mint','plays')}</h2><div id="playGrid"></div></section>
 <section id="styles" class="paper"><div class="oneTree"><h2 class="ttl">${ttl(T('oneTreeManyLooks'),2,'lilac','styles')}</h2><div class="shapeSpace"></div></div>
  ${ko?'<p class="credit10">'+DW('crEnd').split('|').map(esc).join('<br>')+'</p>':''}<footer><span>LoveTree <small>by Limone</small></span><nav class="foot9">${ko?'<button type="button" data-how>'+esc(DW('how'))+'</button><button type="button" data-docs>'+esc(DW('docs'))+'</button>':''}<button type="button" data-notice>${esc(say('door51_notices','notices'))}</button><a class="old41" data-to41 href="/v41/" aria-label="${esc(T('to41goLabel'))}">${esc(T('to41go'))}</a></nav><button type="button" data-go="hello">${esc(T('backToTop'))} ${icon('up')}</button></footer><slot name="foot"></slot></section>
</main></div>`;
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
const world=root.firstElementChild,sections=$$('section'),trees=PICKS.map(i=>SITE.trees[i]);      // trees: 대문에 서는 차례. 여는 번호는 PICKS 에 있다

// ---------- 화면 옮기기 · 밝기 ----------
const go=id=>$('#'+id).scrollIntoView({behavior:reduced()?'instant':'smooth',block:'start'});
const SPOT={hello:()=>T('start'),easy:()=>DW('easyT'),chan:()=>DW('chanT'),vip:()=>DW('vipT'),eye:()=>DW('eyeT'),follow:()=>DW('followT'),card:()=>DW('cardT'),move:()=>DW('moveT'),friend:()=>DW('friendT'),trees:()=>T('someonesTree'),moment:()=>say('door51_feel','saveTheMomentsThatMoved'),plays:()=>T('door51_plays'),styles:()=>T('treeLooks')};
$('#progress').style.setProperty('--spots',sections.length);$('#progress').innerHTML=sections.map(({id})=>'<button type="button" data-go="'+id+'" aria-label="'+esc(SPOT[id]())+'"></button>').join('');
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
const place=(c,tall=host.clientHeight,wide=innerWidth)=>{const bob=still||c.hold?0:Math.sin(performance.now()/(slow?5200:2600)+c.phase)*(slow?3:9);c.el.style.transform='translate('+(c.x*wide).toFixed(1)+'px,'+(c.y*tall+bob).toFixed(1)+'px) rotate(var(--r))'};
// 사진은 끌리고 누르면 열린다는 것을 친구가 뛰어가 보여 준다(글이 한국어뿐이라 한국어에서만)
let pull=null;if(ko)(globalThis.requestIdleCallback||setTimeout)(()=>void import('./door-pull.js').then(m=>{pull=m.pull9({root,host,cards:()=>cards,place:c=>place(c),free:()=>free()&&awake&&!still,lemon:lem})},()=>{}));      // 첫 그림이 선 뒤에 받는다
let tick=0;
function drift(now){
 const dt=Math.min(.05,(now-tick)/1000);tick=now;
 if(!host.hidden&&!still&&host.scrollTop<innerHeight*2&&!globalThis.Arcade?.on&&!document.hidden){
 // 크기를 모두 먼저 재고 나서 옮긴다. 옮기기와 재기를 번갈아 하면 카드마다 화면을 다시 셈한다.
 const tall=host.clientHeight,wide=innerWidth,sizes=cards.map(c=>c.hold?null:[c.el.offsetWidth,c.el.offsetHeight]);
 for(const [i,c] of cards.entries()){
   if(c.hold)continue;
   if(c.front){const w=sizes[i][0]/wide,h=sizes[i][1]/tall,tx=clamp(c.x,.03,.97-w),ty=clamp(c.y,.13,.9-h);c.x+=(tx-c.x)*.085;c.y+=(ty-c.y)*.085;place(c,tall,wide);continue}
   c.x+=(c.vx-c.speed*(slow?.6:1)*Math.max(1,1100/wide))*dt;c.y+=c.vy*dt;c.vx*=.94**(dt*60);c.vy*=.94**(dt*60);
   const w=sizes[i][0]/wide,h=sizes[i][1]/tall;
   if(c.x<-w*1.15)c.x=1+w*.1;if(c.x>1+w*.2)c.x=-w*1.1;
   c.y=clamp(c.y,-h*.5,1-h*.35);place(c,tall,wide)
 }}
 requestAnimationFrame(drift)
}
const openTree=(i,at=0)=>{full?.plain();LT.go('/tree?g=s'+PICKS[i],{at,play:true})};      // i: 대문에 선 차례
const field=$('#first input');
let composeStyle=null;
function add(){
 if(Composer.on)return;
 // 담기를 누를 때에만 본문과 같은 주소로 꾸밈도 요청한다. 적용은 창이 맡는다.
 if(!composeStyle){
  composeStyle=Object.assign(document.createElement('link'),{
   rel:'preload',as:'style',href:import.meta.resolve('/v51/compose.css')
  });
  document.head.append(composeStyle)
 }
 const url=field.value.trim();
 field.value='';
 Composer.open({url})
}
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

// ---------- 시연: 보일 때만 돈다 ----------
const free=()=>!host.hidden&&!Composer.on&&!globalThis.Arcade?.on&&!document.hidden&&!document.querySelector('dialog[open]');
const shows=[];let awake=false;
// 대문 첫 그림과 무관한 친구 시연은 가까운 칸에 왔을 때만 요청한다.
if(ko){const f=$('#friend'),near=new IntersectionObserver((entries,obs)=>{if(!entries.some(e=>e.isIntersecting)||host.hidden)return;obs.disconnect();void import('./door-friend.js').then(async m=>{const show=await m.friendDemo(f,free,{lem,ldot,gap9});shows.push(show);align();if(awake)show.play()}).catch(()=>LT.toast(T('listLoadFailed')))}, {root:host,rootMargin:'360px 0px'});near.observe(f);$('#agentTry').onclick=()=>document.querySelector('[data-do=agent]')?.click()}
function wake(){if(!free())return;awake=true;for(const s of shows)s.play?.()}
function rest(){awake=false;for(const s of shows)s.rest?.()}
document.addEventListener('visibilitychange',()=>document.hidden?rest():wake());
document.addEventListener('close',()=>setTimeout(wake,60),true);      // 다른 창 때문에 못 시작한 칸은 그 창이 닫힌 뒤에
// 말과 빈 자리는 첫 화면과 함께 만든다. 다음 그림부터 시연 파일은 위에서 아래로 요청한다.
// 재생 여부는 각 시연의 원래 관찰자가 결정한다. 요청과 재생을 분리한다.
const seats=['easyShow','chanShow','vipShow','eyeShow','followShow','cardShow','moveShow','tour','playGrid'];
async function mount(id,make){
 const box=$('#'+id);
 try{
  const show=await make(box);
  // 놀이 이름의 글꼴이 도착해 휴대폰에서 한 줄이 더 생길 때까지 예약 높이를 유지한다.
  if(id==='playGrid'){
   box.getBoundingClientRect();
   await document.fonts?.ready
  }
  box.classList.remove('wait');
  align();
  shows.push(show);
  if(awake)show.play?.();
  sync()
 }catch{
  LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>location.reload()])
 }
}
let preview=null;
async function demos(){
 // 아래 첫 두 칸을 먼저 요청한다. 그 사이 담기를 눌렀으면 그 요청을 앞세운다.
 const easy=import('./door-easy.js');
 const firstDemo=mount('easyShow',async box=>(await easy).easy(box,free));
 void mount('chanShow',async box=>{
  // 채널의 세 단계는 바로 윗칸이 붙이는 .ezSteps 꾸밈을 함께 쓴다.
  const [channel]=await Promise.all([import('./door-chan.js'),firstDemo]);
  return channel.chan(box,free,()=>void import('/v51/channel.js').then(c=>c.open(),()=>LT.toast(T('pleaseTryAgain'))))
 });
 await easy.catch(()=>{});
 if(Composer.on)await Composer.ready().catch(()=>{});
 // 벌써 맨 아래를 보고 있으면 지금 필요한 그림과 뒤의 놀이 등록이 통신을 다투지 않게 한다.
 // 직접 놀이나 트리를 고른 경우에는 defer가 여기와 별개로 곧바로 load를 시작한다.
 if(preview&&!job)await preview;
 if(!full)void load();
 for(const [i,id] of ['vip','eye','follow'].entries()){
  void mount(id+'Show',async box=>{
   const m=await import('./door-tour.js');
   return m.tour(box,free,m.SEAT[i])
  })
 }
 void mount('cardShow',async box=>(await import('./door-card.js')).reportCard(box,free));
 void mount('moveShow',async box=>{
  const m=await import('./door-move.js');
  m.starter($('#shelf'));
  return m.mover(box,free)
 });
 void mount('tour',async box=>(await import('./door-tour.js')).tour(box,free));
 void mount('playGrid',async box=>{
  const [plays]=await Promise.all([import('./door-plays.js'),job]);
  return plays.playshow(box,free)
 });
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
function examples(source=full){
 const grid=$('.shapeSpace');
 if(!grid)return;
 // 첫 너비를 재는 사이 예약 높이를 없애면 맨 아래로 내렸던 위치가 잘린다.
 const end=host.scrollTop>0&&host.scrollHeight-host.clientHeight-host.scrollTop<=1;
 grid.id='shapeGrid';
 source.gallery(grid,host,DW('moreLooks'));
 grid.classList.remove('shapeSpace');
 if(end)host.scrollTo({top:host.scrollHeight,behavior:'instant'});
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
// 준비 중에도 보이는 칸의 위치를 지킨다. 높이가 바뀐 칸보다 위를 보는 동안은 움직이지 않는다.
let align=()=>{};
function keepPlace(){
 // 끝까지 먼저 내리면 첫 시연과 같은 그림 모듈로 채운다. 놀이 등록은 따로 끝난다.
 const near=new IntersectionObserver(entries=>{
  if(!entries.some(e=>e.isIntersecting))return;
  near.disconnect();
  if(!full)preview=import('./gallery.js').then(m=>{
   examples(m);
   align()
  }).catch(()=>{ /* 아래의 전체 등록에서 다시 시도하고 실패를 알린다. */ });
 },{root:host,rootMargin:'100% 0px'});
 near.observe($('.shapeSpace'));
 const tops=()=>sections.map(s=>s.getBoundingClientRect().top-host.getBoundingClientRect().top+host.scrollTop);
 let before=tops(),width=host.clientWidth;
 align=()=>{
  const after=tops(),y=host.scrollTop+host.clientHeight*.45;
  const i=before.findLastIndex(top=>top<=y);
  if(i>0&&!host.hidden&&host.scrollTop>0&&width===host.clientWidth){
   const shift=after[i]-before[i];
   if(Math.abs(shift)>=.5)host.scrollBy({top:shift,behavior:'instant'})
  }
  before=after;
  width=host.clientWidth;
  if(full&&!$('.wait')){
   near.disconnect();
   observer.disconnect();
   host.classList.remove('filling');
   align=()=>{}
  }
 };
 const observer=new ResizeObserver(align);
 host.classList.add('filling');
 for(const section of sections)observer.observe(section)
}
function build(){
 if(built)return;
 built=true;
 cards=float();
 piles();
 for(const id of seats)$('#'+id).classList.add('wait');
 if(full)examples();
 else keepPlace();
 requestAnimationFrame(()=>requestAnimationFrame(()=>{
  void demos()
 }))
}
// 돌아온 자리를 지킨다: 위의 칸들이 늦게 그려지며 밀려도 다섯 초 동안 그 칸에 맞춰 둔다. 손을 대면 바로 놓는다
function stay(el){let on=true;const off=()=>{on=false};for(const e of ['pointerdown','wheel','touchstart','keydown'])addEventListener(e,off,{once:true,capture:true,passive:true});const t0=performance.now(),fit=()=>{if(!on||performance.now()-t0>5000)return;if(!host.hidden){const d=el.getBoundingClientRect().top-host.getBoundingClientRect().top-(parseFloat(getComputedStyle(host).scrollPaddingTop)||0);if(Math.abs(d)>5)host.scrollTo({top:host.scrollTop+d,behavior:'instant'})}setTimeout(fit,110)};setTimeout(fit,40)}

requestAnimationFrame(drift);
Lang.carry41();
globalThis.Door={go,rest,wake,dress,defer,choose,
 get registering(){return !full},
 // 지금 보는 칸의 이름. 체험에서 돌아올 때 그 칸으로(sessionStorage 의 lt72.doorAt)
 at(){const H=host.getBoundingClientRect(),y=H.top+H.height*.45;return host.hidden?'':[...root.querySelectorAll('section')].find(s=>{const r=s.getBoundingClientRect();return s.id&&r.height>10&&r.top<=y&&r.bottom>y})?.id||''},
 look:ko?DW('look'):'',
 drop(){awake=false;for(const s of shows)(s.drop||s.rest)?.()},
 show(id){requestAnimationFrame(()=>$('#'+id)?.scrollIntoView({block:'start'}))},
 draw(){
   build();full?.plain();if(readLocal('doorSeen')!=='1')storeLocal('doorSeen','1');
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
async function start(){
 let appearance;
 if(firstVisit){
  appearance=Promise.all([
   css('/v5/limone/shape.css'),css('/v5/limone/land.css'),
   css('/v5/limone/land-play.css'),css('/v51/limone/door.css')
  ]).then(sheets=>{root.adoptedStyleSheets=sheets});
 }else{
  await load();
  if(!full)return
 }
 await LT.begin(appearance)
}
void start().catch(()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>location.reload()]));
