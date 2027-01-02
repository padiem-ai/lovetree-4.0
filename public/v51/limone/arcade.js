// 러브트리 5.1 의 놀이판. 겉모습과 쓰는 법은 디자인 v7.12 의 limone/arcade.js 그대로이고(화면을 다 쓰는 판 · 그림판 · 아래 단추 줄),
// 저장 · 로그인 · 편(packs.js) · 발견은 /v5/limone/arcade.js 의 것을 이어 붙였다. 5 의 놀이판은 그대로 두고 5.1 만 이 파일을 쓴다.
// 5.1 의 index.html 이 '/v5/limone/arcade.js' 를 이 파일로 잇는다(importmap). 그래서 대문 등 다른 파일의 import 는 고치지 않는다.
import {boards,moments as filled,buddyName} from '/v5/limone/data.js';
// 자료에 느낌이 적혀 있지 않은 순간은 비워 둔다(함께 쓰는 자료는 빈 느낌을 설렘으로 채운다).
const moments=a=>filled(a).map((m,i)=>({...m,shape:a[i].shape||''}));
import {icon,esc,photo as plain} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import '/v5/limone/games/face.js';
import {line,bang} from '/v5/limone/games/show.js';
import ids from '/v5/limone/games/list.js';
import Guide from '/v5/limone/guide.js';
import {openNote} from '/v41/memo-heads.mjs';
import {landName,countryOptionsHtml,paintCountrySelect} from '/v5/limone/world.js';
import * as Astra84 from './astra84.js';
import {scene as draw,GENRES} from './scene.js';
import {keeper,mood,lemon} from './pals51.js';
import {rounds} from './rounds.js';
import {PW} from './play-words.js';
import {rests} from './resting.js';
export {rests};
export const catalog=new Map();
// 파일 사이는 기다릴 필요가 없다. 적용 순서는 응답 순서가 아니라 아래 목록 순서다.
const [games,land,playSheet,...NEW]=await Promise.all([
 Promise.all(ids.map(id=>import('/v5/limone/games/'+id+'/index.js'))),
 sheet('/v5/limone/land.css','/v5/limone/land-play.css','/v5/limone/land-tree.css'),
 sheet('/v5/limone/play.css'),
 sheet('/v51/limone/arcade-land.css'),
 sheet('/v51/limone/arcade-play.css'),
 sheet('/v51/limone/arcade-scene.css'),
 Astra84.sheet(),
 sheet('/v51/limone/arcade51.css')
]);
export {land};
for(const {default:g} of games)catalog.set(g.id,g);

const root=document.getElementById('arcade').attachShadow({mode:'open'});
// 옷이 두 벌이다. 놀이가 시작되면 디자인의 것(NEW), 편 고르기 · 직접 만들기 · 발견 올리기 같은 창은 전의 것(before)을 입는다.
root.adoptedStyleSheets=[land,playSheet];
let before=null;
const wear=fresh=>{if(fresh===!!before)return;if(fresh){before=[...root.adoptedStyleSheets];root.adoptedStyleSheets=NEW}else{root.adoptedStyleSheets=before;before=null}};
root.innerHTML='<div class="land play"><dialog id="modal" aria-labelledby="dialogTitle"><div id="panel" tabindex="-1"></div></dialog></div>';
const $=s=>root.querySelector(s),$$=s=>[...root.querySelectorAll(s)];
// 5.1 만의 이름 · 규칙 한 줄 · 발견 목록 · 편을 끼우는 자리(plays51.js · packs.js 가 채운다).
export const hooks={};
const ruleLine=(r,at)=>{const t=hooks.rule?.(r,at);return t?'<p class="stRule">'+esc(t)+'</p>':''};
const world=root.firstElementChild,modal=$('#modal');
let panel=$('#panel'),under=null;
let film=null,shown='',scene=0,poll=0,now=null,sound=false,hush=false,hook=null,set=null,inRoom='';
// #3213 36: 둘의 방에서 먼저 나가면 친구에게 알린다(11판). 페이지를 떠날 때도 보내도록 keepalive 로 보낸다.
const bye=()=>{if(!inRoom)return;const key=inRoom;inRoom='';try{fetch('/api/v5/rooms',{method:'POST',keepalive:true,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',key,bye:true})}).catch(()=>{})}catch{}};
// 편의 장면에는 가까운 그림의 번호(still)가 있다.
const photo=(m,big)=>m.still?'<span class="frame"><img src="https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/'+(big?'hq':'mq')+m.still+'.jpg" draggable="false" alt=""></span>':plain(m,big);
// 저절로 넘어간 직후 0.7초는 다음 눌림을 막는다. 넘어가기 전에 누르기 시작한 손도 새 장면을 건너뛰지 않는다(디자인 player.js 의 nextGuard).
const guard=(()=>{let until=0,epoch=0,held=null;return {auto(){++epoch;until=performance.now()+700},press(){held=epoch},ok(){const same=held===null||held===epoch;held=null;return same&&performance.now()>=until}}})();
// #791: 놀이는 유튜브 장면으로만 한다. 5.1 에서는 내 트리의 다른 순간(틱톡 · 사진 · 글)을 고르지 않는다.
const canPlay=m=>!m.out&&(!/^\/v51(?:\/|$)/.test(location.pathname)||!m.kind||m.kind==='youtube');
export const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const visitor=()=>{let v=sessionStorage.getItem('lt72.guest')||readLocal('visitor');if(!v){v=crypto.randomUUID();storeLocal('visitor',v)}return v};
export const origin=m=>'<a class="chip original" href="https://www.youtube.com/watch?v='+m.id+'&amp;t='+Math.floor(m.start)+'s" target="_blank" rel="noopener noreferrer">'+T('original')+' '+icon('out')+'</a>';

// ---------- 창 ----------
export const tone=()=>({light:'light',dark:'night'})[document.documentElement.dataset.theme]||'night';
const atRoom=()=>location.pathname==='/v51/room';
function raise(style){
 wear(/\bstaged\b|\bplain712\b/.test(style));
 const t=tone();world.classList.toggle('light',t==='light');world.classList.toggle('night',t==='night');
 // 방 주소에서 바로 여는 창은 새 칸을 쌓지 않는다 — 쌓으면 닫을 때 같은 방 주소로 돌아가 다시 열린다. 그 칸이 첫 칸(root)이 되어 닫으면 홈으로 간다.
 if(!history.state?.arcade&&atRoom())history.replaceState({...history.state,inside:true,arcade:true,root:true},'',location.href);
 else if(!history.state?.arcade)history.pushState({inside:true,arcade:true,...(history.state?.from?{from:history.state.from}:{})},'',location.pathname+location.search);
 LT.quiet();modal.className=style;if(!modal.open)modal.showModal()
}
function halt(){closeRoomHow(false);bye();clearInterval(poll);++scene;hook=null;film?.drop();film=null;shown='';set?.stop();set=null;makePlayer.cool?.();hooks.remakeStop?.()}
const shutButton='<button class="circle exit" aria-label="'+T('close')+'">'+icon('close')+'</button>';
// 놀이 도중에 연 만들기 창: 하던 판은 숨긴 채 그대로 두고 새 판을 위에 세운다. ✕ 를 누르면 점수와 차례까지 그대로 돌아온다.
// 재생기는 남기지 않는다. 돌아올 때 하던 장면을 다시 만든다.
function aside(){
 closeRoomHow(false);const clip=film?.clip||null;film?.drop();
 under={panel,clip,shown,set,hook,now,scene,style:modal.className,top:modal.scrollTop,focus:root.activeElement};
 film=null;shown='';set=null;
 const next=document.createElement('div');next.id='panel';next.tabIndex=-1;panel.removeAttribute('id');panel.hidden=true;panel.before(next);panel=next
}
function comeBack(){
 const u=under;under=null;halt();panel.remove();({panel,shown,set,hook,now,scene}=u);panel.id='panel';panel.hidden=false;raise(u.style);modal.scrollTop=u.top;
 if(u.clip&&set){film=makePlayer(set.film,acts(set.film));film.play(u.clip);updateFilmPlay()}
 (u.focus?.isConnected?u.focus:$('.exit'))?.focus({preventScroll:true})
}
// 만들기 창에서 다른 판으로 넘어가거나 놀이를 나가면 숨겨 둔 판을 없앤다.
function discard(){if(!under)return;const u=under;under=null;u.set?.stop();u.panel.remove()}
function pop(content,style=''){
 const make=/\b(makery|remake)\b/,making=make.test(style);
 if(under&&!making)discard();else if(making&&!under&&!inRoom&&modal.open&&panel.childElementCount&&!make.test(modal.className))aside();
 const room=inRoom;inRoom='';halt();inRoom=room;panel.innerHTML=shutButton+content;$('.exit').onclick=leave;raise(style);modal.scrollTop=0
}
const still=m=>'<a href="https://www.youtube.com/watch?v='+m.id+'&amp;t='+Math.floor(m.start)+'s" target="_blank" rel="noopener noreferrer" aria-label="'+T('original')+'">'+photo(m,true)+'</a>';
// 장면: 위아래의 글만 바꾸고 재생기는 그대로 둔다.
function updateFilmPlay(){const b=$('#filmPlay');if(!b)return;const on=!!film&&film.playing();const label=on?T('pause'):T('play2');b.textContent=label;b.setAttribute('aria-label',label);b.removeAttribute('aria-pressed');}
// 고를 때 나는 짧은 소리 한 번. 누른 때에만 난다.
let ear=null;
function blip(f=660){try{ear??=new AudioContext;ear.resume();const o=ear.createOscillator(),g=ear.createGain(),t=ear.currentTime;o.type='triangle';o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*1.5,t+.09);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.11,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.17);o.connect(g).connect(ear.destination);o.start(t);o.stop(t+.18)}catch{}}

// 한 장면: 놀이마다의 모양(scene.js)이 화면 전체를 쓴다. 위는 이름과 단추, 아래는 고르는 단추. 재생기는 장면 안의 제자리에 그대로 있다.
// r.sc 는 판이 끝날 때까지 하나다. m 은 지금 트는 순간, at 은 장면에서의 순번.
const acts=slot=>({quiet:()=>!sound,focusBack:()=>$('#filmPlay')||$('.exit'),state(){updateFilmPlay()},tick(t){updateFilmPlay();const c=film?.clip;if(!c||!c.end)return;const v=(t-c.start)/Math.max(.1,c.end-c.start);set?.tick(v,t);hook?.tick?.(v,t)},end(){film?.pause();hook?.end?.()},
 fail(){const m=film?.clip;if(!m)return;film.drop();film=null;slot.innerHTML=still(m);shown='';updateFilmPlay();if(blocked(m))return;const mark=scene,end=hook?.end;if(end)setTimeout(()=>{if(modal.open&&scene===mark&&hook?.end===end)end()},2200)}});
// 배경 고르기가 재생기를 덮는 폭(768 등)에서는 아래 단추 줄 위로 내려 연다. 재생기 위에는 아무것도 올리지 않는다.
// [내 공간에 심기]가 생겨 도구 줄이 두 줄이 되면 아래에 고정한 창이 [배경]을 덮는다. 그때는 단추 위로 올린다.
function clearButton(box){
 const a=box.getBoundingClientRect(),b=$('#mood').getBoundingClientRect();if(a.bottom<=b.top||a.top>=b.bottom)return;
 box.classList.add('low');box.style.setProperty('--low',Math.round(innerHeight-b.top+6)+'px')
}
function clearFilm(box){
 box.classList.remove('low');const a=box.getBoundingClientRect(),b=set.film.getBoundingClientRect();if(set.el.classList.contains('nofilm')||a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom)return;
 box.classList.add('low');box.style.setProperty('--low',Math.round(innerHeight-$('.after').getBoundingClientRect().top+4)+'px')
}
const home=id=>MENU.find(([, ,ids])=>ids.includes(id));
const nameOf=r=>r.pack?.name||titleOf(r.g);
// 편의 이름은 '누구 · 놀이' 다. 좁은 화면에서는 누구를 접는다.
const titleHtml=r=>{const n=esc(nameOf(r)),at=r.pack&&!r.pack.byHand?n.lastIndexOf(' · '):-1;return at>0?'<span class=pkBy>'+n.slice(0,at+3)+'</span>'+n.slice(at+3):n};
const canMake=r=>(!r.custom||r.id==='cup'&&Lang.now==='ko')&&!r.bare&&(r.pack?!!hooks.canRemake?.(r):!pairs.includes(r.id)||r.room);
function stage(r,{m=null,at=r.at,label='',say,tail='',answers='',extra='',fixed=false,pause=true}){
 discard();const {g}=r,b=keeper(g.id);now=r;clearInterval(poll);++scene;hook=null;raise('round staged');
 if(!r.sc||!panel.contains(r.sc.el)){
   film?.drop();film=null;shown='';set?.stop();
   panel.innerHTML=shutButton+'<div class="staged"><div class="sky"></div><div class="stTop"><div class="bar"></div><div class="stTools"></div></div><div class="host"></div><div class="after"></div></div>';$('.exit').onclick=leave;
   set=r.sc=draw({id:g.id,rows:r.deck||r.rows,custom:!!(r.custom||r.pack),name:nameOf(r),who:r.who||'',genre:r.genre||'',data:r.data||null,sky:$('.sky'),pick:i=>r.choose?.(i),land:r.onLand?code=>r.onLand(code):undefined});
   $('.host').append(r.sc.el)
 }
 const sc=r.sc,n=(r.deck||r.rows).length;$('.span')?.remove();sc.notes.forEach(e=>{if(e.dataset.hand){delete e.dataset.hand;e.dataset.t='';e.replaceChildren()}});
 const shade=()=>{world.classList.toggle('night',sc.dark);world.classList.toggle('light',!sc.dark)};shade();
 // 머리줄은 하나뿐: 작은 친구 얼굴(누르면 입버릇 한 줄), 이름, 몇 번째인지. 나머지 단추는 옆(폰은 맨 아래)에.
 const from=r.incoming&&!(r.pack&&g.id==='cup')?null:home(g.id);
 $('.bar').innerHTML=(from?'<button class="backTo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6"/></svg><span>'+esc(r.pack?T('otherPack'):history.state?.root?T(from[1]):PW('back'))+'</span></button>':'')+'<button class="guide" aria-label="'+esc(b.name)+'">'+lemon(b.idx)+'</button><h2 id="dialogTitle" data-board="'+g.id+'">'+titleHtml(r)+'</h2><small class="count">'+esc(label)+'</small>'+(n>1&&!r.deck&&!fixed?'<div class="steps">'+r.rows.map((_,i)=>'<i class="'+(i===at?'now':i<at?'passed':'')+'"></i>').join('')+'</div>':'');
 $('.stTools').innerHTML=(canMake(r)?'<button class="chip yes makeMine" id="alter">+ '+esc(r.pack?T('rm_go'):T('makeWithMyVideo'))+'</button>':'')+extra
  +(m?(pause?'<button class="chip" id="filmPlay"></button>':'')+'<button class="chip" id="sound"></button><label class="stVol" title="'+esc(T('volume'))+'"><input type="range" id="vol" min="0" max="100" step="5" aria-label="'+esc(T('volume'))+'"></label>'+(['stop','first'].includes(g.id)?'':'<button class="chip" id="goOn">'+esc(T('segGo'))+'</button>')+origin(m):'')
  +(r.keep&&r.rows.length?keepChip:'')+(r.bare?'':'<button class="chip" id="mood" aria-expanded="false">'+esc(T('genre'))+'</button>')+(r.incoming||r.custom||r.pack?'':'<button class="chip howTo" aria-label="'+esc(T('howTo'))+'">?</button>')
  +'<div class="moods" hidden>'+[['',T('asItWas')],...GENRES].map(([k,t])=>'<button class="chip" data-mood="'+k+'" aria-pressed="'+((r.genre||'')===k)+'">'+esc(t)+'</button>').join('')+'</div>';
 // 휴대폰: 아래 도구 줄은 [··] 안으로(디자인 11판). 자주 쓰는 소리와 만들기만 밖에 둔다
 if(innerWidth<761){const tools=$('.stTools');tools.classList.remove('open9');if([...tools.children].filter(x=>x.id!=='filmPlay').length>3){const m9=document.createElement('button');m9.type='button';m9.className='chip more9';m9.textContent='··';m9.setAttribute('aria-label',PW('more'));m9.setAttribute('aria-expanded','false');m9.onclick=()=>m9.setAttribute('aria-expanded',String(tools.classList.toggle('open9')));tools.append(m9)}}
 if($('.backTo'))$('.backTo').onclick=()=>{if(r.pack&&globalThis.Packs51&&!rests(g.id)){Packs51.lobby(g.id);return}leave()};
 Astra84.bindGuide($('.bar .guide'),b);
 if($('#alter'))$('#alter').onclick=()=>{if(r.pack)hooks.remakeFrom(r);else make(g.id,r.rows)};
 const how=$('.howTo');if(how)how.onclick=()=>openGuide(r.id);
 if($('#mood'))$('#mood').onclick=()=>{const v=$('.moods').hidden;$('.moods').hidden=!v;$('#mood').setAttribute('aria-expanded',String(v));if(v){clearFilm($('.moods'));clearButton($('.moods'))}};
 const bindKeep=()=>{const b=$('.keepIt');if(b)b.onclick=()=>keep(r,b)};bindKeep();
 $$('[data-mood]').forEach(e=>e.onclick=()=>{r.genre=e.dataset.mood;if(!r.keep&&KEEP.includes(r.id)&&r.rows.length){r.keep=true;$('.stTools').insertAdjacentHTML('afterbegin',keepChip);bindKeep()}sc.set({genre:r.genre});shade();if(!$('.moods').hidden){clearFilm($('.moods'));clearButton($('.moods'))}$$('[data-mood]').forEach(x=>x.setAttribute('aria-pressed',String(x===e)))});
 $('.after').innerHTML=ruleLine(r,label+'|'+at)+tail+(answers?'<div class="answers">'+answers+'</div>':'');
 sc.set({rows:r.deck||r.rows,turns:r.log||[],say:say===undefined?undefined:say?'<p>'+esc(say)+'</p>':'',data:r.data||null});
 sc.el.classList.toggle('nofilm',!m);if(!fixed)sc.go(at);reseat();
 if(!m){film?.drop();film=null;shown='';return sc}
 updateFilmPlay();const fp=$('#filmPlay');if(fp)fp.onclick=()=>{if(!film)return;if(film.playing())film.pause();else film.resume();updateFilmPlay()};
 const s=$('#sound'),word=()=>{s.innerHTML='<span'+(sound?'':' class="unseen"')+'>'+esc(T('mute'))+'</span><span'+(sound?' class="unseen"':'')+'>'+esc(T('soundOn'))+'</span>'},v=$('#vol');word();
 // 크기 막대는 다른 화면과 같은 값을 쓴다(volume.js). 소리를 끈 동안에는 0 에 서 있다.
 const level=()=>{v.value=sound?String(Volume.now):'0'};level();
 s.onclick=()=>{sound=!sound;if(sound&&!Volume.now)Volume.set(100);film?.sound(sound);word();level()};
 v.oninput=()=>{const x=+v.value;if(x)Volume.set(x);if(!!x!==sound){sound=!!x;film?.sound(sound);word()}};v.onkeydown=e=>{if(e.key!=='Escape'&&e.key!=='Tab')e.stopPropagation()};
 const keepOn=$('#goOn');if(keepOn)keepOn.onclick=()=>{if(!film)return;hook=null;film.loosen();if(!film.playing())film.resume();keepOn.textContent=T('segGoing');keepOn.disabled=true};
 // 한 장면 퀴즈: 답하기 전에는 그 장면의 그림만 있고 재생기는 없다. 답하면 바로 그 자리부터 나온다.
 if(m.shot&&!r.reveal){film?.drop();film=null;shown='';sc.film.innerHTML=photo(m,true);return sc}
 if(shown===m.momentKey&&film)return sc;
 shown=m.momentKey;film??=makePlayer(sc.film,acts(sc.film));film.play(m);updateFilmPlay();return sc
}
// #3180: 편에 든 영상이 막히거나 내려갔으면 알리고 다음 장면으로 넘어간다(한 장면뿐이거나 모두 막혔으면 다음 편으로).
function blocked(m){
 const r=now,mark=scene;if(!r?.pack||!r.skip||r.reveal)return false;
 hook=null;for(const x of r.rows)if(x.id===m.id&&x.start===m.start)x.missed=true;
 $('.after')?.insertAdjacentHTML('afterbegin','<p class="stRule pkMissed" role="status">'+esc(T('pk_missed'))+'</p>');
 setTimeout(()=>{if(scene===mark&&now===r&&modal.open)r.skip()},2200);return true
}
// 11판부터 장면에 적는 말은 '속마음' 이다. 다른 말에서는 사전의 말 그대로
const noteWord=()=>Lang.now==='ko'?PW('note'):T('note');
const allMissed=r=>r.rows.every(m=>m.missed);
// 창을 닫는다. 주소로 바로 들어온 방이면 대문으로 간다.
function leave(){hooks.remakeStop?.();if(under)return comeBack();if(history.state?.root||!history.state?.arcade&&atRoom()){shut();LT.swap('/')}else history.back()}
function shut(){
 globalThis.Plays51?.cancelPlay();
 if(!modal.open&&!hush)return;
 hush=false;
 now=null;
 discard();halt();
 panel.replaceChildren();
 modal.close()
}
modal.addEventListener('cancel',e=>{e.preventDefault();leave()});
modal.addEventListener('pointerdown',e=>{modal.out=e.target===modal;guard.press()},true);
modal.addEventListener('click',e=>{if(e.isTrusted&&e.target.closest?.('.staged .answers button')&&!guard.ok()){e.stopImmediatePropagation();e.preventDefault()}},true);
// 담기 창을 잠깐 열어 순간 하나를 받아 온다.
let backTo=null;
function write(got,none){
 const keep=now;film?.drop();film=null;shown='';clearInterval(poll);++scene;hush=true;modal.close();
 let item=null;backTo=()=>{hush=false;now=keep;if(item)got(item);else none()};
 Composer.open({one:m=>{item=m}})
}

// ---------- 판 ----------
const pairs=['duo','duel','talk'];
// #3000 묶음 E: 2판 새 놀이 7종. 판마다 정해진 순간(boards)으로 논다.
const CAP={whothis:3,cup:16,past:8,person:8,kin:8,first:1};
const NEW7=['past','person','whothis','first','faces','cup','kin'];
const yearNow=()=>new Date().getFullYear();
const yearOf=m=>m.year||+(String(m.videoTitle||'').match(/(?<!\d)(19[3-9]\d|20\d\d)(?!\d)/g)||[]).find(y=>+y<=yearNow())||0;
// '뭐야, 이 사람?' 의 구간은 3초에서 8초.
const brief=m=>{const hit=m.hit||m.start||0,long=(m.end||0)-(m.start||0);if(!m.whole&&long>=3&&long<=8)return m;const start=m.whole||long>8?Math.max(m.whole?0:m.start,hit-4):m.start;return {...m,whole:false,start,hit:Math.max(start,hit),end:start+(long>8||m.whole?8:3)}};
// ---------- #3000 묶음 E(수정목록 ④): 놀이별 안내 ----------
// 놀이마다 처음 열 때 한 번, [?] 단추로 다시 본다(이 브라우저에 놀이별로 기억).
const guideKey=id=>'tpl.'+id;
let roomHow=null;
function closeRoomHow(restore=true){
 const w=roomHow;if(!w)return;roomHow=null;w.close?.();
 if(w.slot)w.slot.style.visibility=w.visibility;
 if(restore&&w.mark===scene&&w.game===now&&w.film===film&&modal.open&&w.playing){film?.resume();updateFilmPlay()}
}
async function openRoomHow(){
 if(roomHow||!modal.open)return;Guide.close();
 const slot=set?.film,w={mark:scene,game:now,film,slot,visibility:slot?.style.visibility||'',playing:!!film?.playing()};
 roomHow=w;film?.pause();if(slot)slot.style.visibility='hidden';
 try{
  const {prepare}=await import('./howroom51.js'),show=await prepare();
  if(roomHow!==w||!modal.open||scene!==w.mark){if(roomHow===w)closeRoomHow(false);return}
  w.close=show({done:()=>closeRoomHow(true)});
 }catch{if(roomHow===w){closeRoomHow(true);LT.toast(T('pleaseTryAgain'))}}
}
function openGuide(id){
 if(id==='talk'&&Lang.now==='ko')return void openRoomHow();
 if(typeof Guide==='undefined'||!modal.open)return;
 Guide.play(guideKey(id),modal,{at:()=>{const list=$$('#panel .answers button:not(:disabled)');return list.length?list[Math.min(list.length-1,1)]:($('#panel .answers button')||null)}});seatGuide();
}
function autoGuide(id,r){
 if(typeof Guide==='undefined'||!r)return;
 if(r.incoming||r.custom||pairs.includes(id))return;
 if(Guide.seen(guideKey(id)))return;
 const mark=scene;
 setTimeout(()=>{if(scene===mark&&now===r&&modal.open&&!Guide.on)openGuide(id)},320);
}
// 안내의 막은 재생기 자리를 비켜 간다. 글과 [건너뛰기]는 아래 단추 줄 바로 위에 선다.
function seatGuide(){
 const box=$('.gtour'),slot=set?.film,after=$('.after');if(!box||!slot?.isConnected||!after)return;
 const a=slot.getBoundingClientRect(),b=box.getBoundingClientRect(),p=(x,y)=>Math.round(x-b.left)+'px '+Math.round(y-b.top)+'px',L=a.left-3,R=a.right+3,U=a.top-3,D=a.bottom+3;
 if(a.width&&!slot.closest('.nofilm'))box.querySelector('.gdim').style.clipPath='polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+[p(L,U),p(R,U),p(R,D),p(L,D),p(L,U)].join(',')+')';
 box.style.setProperty('--low',Math.round(b.bottom-after.getBoundingClientRect().top+8)+'px')
}
const reseat=()=>{if(Guide.on)requestAnimationFrame(()=>requestAnimationFrame(seatGuide))};      // 그림판이 새 자리를 잡은 다음에
addEventListener('resize',reseat);
// 방 오류 코드 → 사전 열쇠(만료·닫힘·남 403·차단).
const ROOM_CODE={room_expired:'roomExpired',room_closed:'roomClosed',room_blocked:'roomBlocked',room_full:'roomFull',room_forbidden:'roomOnlyPlayers',room_done:'roomClosed',room_limit:'roomLimit',room_not_found:'cantOpenTheRoom'};
const roomSay=e=>{const k=ROOM_CODE[String(e?.code||'')];return k?T(k):''};
// #3000: 놀이 이름과 한 줄 소개는 사전 열쇠로 보여 준다(저장되는 이름은 그대로 두어 언어를 바꿔도 판이 이어진다).
const GAME_TEXT={laugh:['laughAndYouLose','theMomentYouLaughedGrows'],woni:['inLoveInThree','resceneWoniJustThreeLooks'],men:['resistTheWorldsMostHandsome','onceAroundByPlane'],counter:['andOneMore','answerWithAMomentYou'],duo:['tryItTogether','gameDuoDesc'],duel:['duelForTwo','oneMoreOrYouLose'],talk:['talkingInClips','repliesOneSceneAtA'],stop:['stopItHere','whereDidYouStop'],meet:['howDidWeMeetHere','theMinuteTwoFansMet'],then:['meBackThen','myHeartThenAndNow'],relay:['relay','youreTheNextRunner'],jk:['whatAChoiceJungKook','fromNowBackToDebut'],san:['whatAChoiceSan','aChoiceThatRewindsTime'],back:['fallingInReverse','findTheYearYouFell'],gather:['theGatheringMoment','whereFiveLightsMeet'],one:['oneMoment2','thumpStampItHere'],yeo:['theDayIFellFor','iDidntKnowHisName'],suga:['timesSugaLost','didHeLetThemWin'],v:['howWellDoYouKnow','guessTheNextLine'],jimin:['jiminsToDoList','aLeafForEveryLaugh'],six:['sixMomentsNoWords','theFaceThatStayed'],plant:['plantItHere','compareHeartsWithAFriend'],deny:['inDenial','fineIm30YearsLate'],binge:['allNightDrama','oneMoreEpisodeTonight'],yeotalk:['yeosang132','aReplySentAtThe']};
export const titleOf=g=>hooks.name?.(g?.id)?hooks.name(g.id):GAME_TEXT[g?.id]?T(GAME_TEXT[g.id][0]):String(g?.title||'');
export const descOf=g=>GAME_TEXT[g?.id]?T(GAME_TEXT[g.id][1]):String(g?.desc||'');
export const titleByName=name=>{for(const g of catalog.values())if(g.title===name)return titleOf(g);return name};
// #3060 A-2·A-3(디자인 확정 1차): 놀이 메뉴에는 열두 놀이만 보인다. 분류는 여섯(입덕 순간·명장면·웃참·덕력 테스트·다시 피어난 순간·같이 하기).
// 나머지 열여덟은 메뉴에서만 숨고 서버 놀이 표·옛 트리는 그대로 둔다. 새 이름은 메뉴 카드 제목만 바뀐다(놀이 안 제목은 titleOf 그대로).
export const MENU=[['crush','catCrush',['whothis','first','cup','kin']],['scene','catScene',['binge','yeo']],['laugh','dontLaugh',['laugh']],['quiz','catQuiz',['v']],['back','rewind',['past']],['together','catTogether',['talk','stop','relay']]];
export const MENU_NAME={binge:'menuPlay.binge',yeo:'menuPlay.yeo',laugh:'menuPlay.laugh',v:'menuPlay.v',past:'menuPlay.past',talk:'menuPlay.talk',stop:'menuPlay.stop',relay:'menuPlay.relay'};
export const menuName=g=>hooks.name?.(g?.id)?hooks.name(g.id):MENU_NAME[g?.id]?T(MENU_NAME[g.id]):titleOf(g);
// 레몬 친구의 놀이 상자(대문의 친구가 연다)
function guide(i){
 pop('<h2 id="dialogTitle">'+T('gameBoxOf',{x:buddyName(i)})+'</h2><div class="notes">'+[...catalog.values()].filter(g=>g.characterId===i&&(!hooks.shown||hooks.shown(g.id))).map(g=>'<button data-game="'+g.id+'">'+lemon(g.characterId)+'<b>'+titleOf(g)+'</b></button>').join('')+'</div>');
 $$('[data-game]').forEach(b=>b.onclick=()=>open(b.dataset.game))
}
// plain: 편을 고르지 않고 그 놀이를 바로 연다(전부터 있던 놀이 주소 · 다시 하기).
function open(id,{incoming=null,own=null,plain=false}={}){
 // 첫 대문에서는 놀이판이 먼저 도착해도 편과 새 놀이의 등록까지 기다린다.
 if(globalThis.Door?.registering)return Door.choose(id,'play',incoming||own||plain?{incoming,own,plain}:null);
 globalThis.Plays51?.cancel();
 const g=catalog.get(id);if(!g)return LT.toast(T('playNotFound'));
 if(!plain&&hooks.open?.(id,{incoming,own}))return;
 if(pairs.includes(id))return two(g,'',own?.moments||[],own?.play?.who||'');
 if(NEW7.includes(id))return newRound(id,{g,incoming,own});
 // 함께 키우는 트리는 앞 주자가 공유한 순간 뒤에 이어 붙인다. 정해 둔 판을 다시 고르지 않는다.
 const chosen=own||(incoming&&(incoming.play?.custom||id==='relay')?incoming:null);
 const rows=chosen?chosen.moments.filter(canPlay).slice(0,30).map(m=>({...m,note:openNote(m),end:m.whole?Math.max(m.end,1):m.end,momentKey:newKey(),memo:''})):moments(boards[g.board]);
 if(!rows.length)return LT.toast(T('noSavedMoments'));
 renderRound({g,id,incoming,custom:!!chosen,rows,at:0,log:[],score:0,mode:incoming?.play.mode||'중계',big:null})
}
// #3060 A-3: 놀이 카드의 작은 + — 내 영상으로 만들기. 손님은 여기서만 로그인 창이 뜨고, 들어온 사람은 내 트리를 골라 그 놀이를 내 순간으로 한다.
function make(id,from=null){
 if(globalThis.Door?.registering)return Door.choose(id,'make',from);
 if(hooks.make?.(id,from))return;      // #3213 네 걸음 창(make51.js)
 const g=catalog.get(id);if(!g)return LT.toast(T('playNotFound'));
 if(!Store.nick)return LT.login();
 // 둘이서 방 놀이·영상 퀴즈(문제 만들기)는 5 에 내 순간으로 하는 판이 없다 — 그 놀이를 그대로 연다.
 if(pairs.includes(id)||id==='v')return open(id);
 const mine=Store.trees.filter(t=>t.moments&&t.moments.some(canPlay));
 if(!mine.length){shut();return Composer.open({fresh:true})}
 pop('<h2 id="dialogTitle">'+esc(T('makeWithMyVideo'))+'</h2><div class="notes">'+mine.map(t=>'<button data-own-tree="'+esc(t.key)+'"><b>'+esc(t.name)+'</b></button>').join('')+'<button data-fresh="1"><b>'+esc(T('saveANewOne'))+'</b></button></div>');
 $$('[data-own-tree]').forEach(b=>b.onclick=()=>{const t=Store.trees.find(x=>x.key===b.dataset.ownTree);if(t)open(id,{own:t})});
 const fresh=$('[data-fresh]');if(fresh)fresh.onclick=()=>{shut();Composer.open({fresh:true})}
}
// 내 순간으로 놀기
function own(tree){
 pop('<h2 id="dialogTitle">'+T('playOwnMoment')+'</h2><div class="notes">'+['laugh','deny','binge','one','plant','past','person','whothis','first','faces','cup','kin'].map(id=>{const g=!rests(id)&&catalog.get(id);return g?'<button data-own="'+id+'">'+lemon(g.characterId)+'<b>'+titleOf(g)+'</b></button>':''}).join('')+'</div>');
 $$('[data-own]').forEach(b=>b.onclick=()=>open(b.dataset.own,{own:tree}))
}
// 분위기를 고른 뒤의 [내 공간에 심기]: 지금의 장면과 고른 분위기를 트리 하나로 만든다. 끝까지 한 판이 아니라 놀이 수는 세지 않는다.
// 취향 닮은 러비 찾기는 겹친 러비가 없으면 장면이 없다. 빈 트리는 저장할 수 없어 단추를 내지 않는다.
const KEEP=['laugh','v','binge','yeo','past','stop','first','kin'],keepChip='<button class="chip keepIt">'+esc(T('plantInMySpace'))+'</button>';
async function keep(r,b){
 const {g,rows,pack=null}=r,name=(pack?.name||g.title).slice(0,40),data={...(pack?.p?{rows:rows.map(m=>m.k).filter(Number.isInteger)}:{}),...(pack?.quiz?{quiz:pack.quiz}:{})};
 const tree={kind:'play',name,skin:'play',characterId:LEMONS[g.characterId],moments:rows.map(m=>({...m,momentKey:newKey(),memo:''})),
  play:{id:g.id,name,...(pack?.p?{pack:pack.p}:{}),...(pack?.byHand?{byHand:true,...(pack.from?{from:pack.from}:{})}:{}),version:g.version,mode:'solo',turns:[],score:0,result:T('rm_made'),big:null,custom:true,made:true,genre:r.genre||'',who:r.who||'',say:r.word||'',...(Object.keys(data).length?{data}:{})}};
 if(!Store.nick){Store.setResult(tree);shut();return LT.swap('/result',{at:0,play:true,mute:!sound})}
 b.disabled=true;
 try{const {key}=await account.save(tree);await Store.load();shut();LT.swap('/tree?t='+key);LT.toast(T('treeMade1'))}
 catch(e){b.disabled=false;if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
}
// 끝까지 가면 친구가 먼저 기뻐하고 끝 화면으로 간다.
function finish(r,result,at=r.big??r.at){
 if(r.over)return;r.over=true;const e=$('.staged .guide .lemon');
 if(r.lost||!e||reduced())return record(r,result,at);
 $$('.answers button').forEach(b=>b.disabled=true);mood(e,keeper(r.id).idx,'joy');const mark=scene;setTimeout(()=>{if(scene===mark)record(r,result,at)},640)
}
const KEPT=['quiz','lands','n','top','most','mine','of','order','wins','met','rows'];      // 닮은 러비의 상대 별명(with)은 남기지 않는다
// 끝난 판은 심기 전의 트리가 된다.
// stay: 화면은 그대로 두고 기록만 남긴다(뭐야, 이 사람? 의 [나도 빠졌어]).
function record(r,result,at=r.big??r.at,stay=false){
 const {g,rows,log,mode,score,big,incoming,pack=null}=r,named=pack?.name||g.title;
 // #3000 묶음 E: 도전으로 온 판이면 남의 공개 공유 번호를 함께 남긴다(source_kind=dare · source_share_id).
 const sourceShareId=incoming&&!incoming.mine&&/^[A-Za-z0-9_-]{20,64}$/.test(String(incoming.key||''))?String(incoming.key):'';
 const versus=pack?.byHand||r.compared?'':String(incoming?.play?.result||r.versus||'').slice(0,60);      // 직접 만든 놀이에는 겨룰 결과가 없다
 if(pack)r.data={...(r.data||{}),...(pack.p?{rows:rows.map(m=>m.k).filter(Number.isInteger)}:{}),...(pack.quiz?{quiz:pack.quiz}:{})};      // #3180: 편의 몇 번째 장면이었는지
 // 그림판이 쓰던 값은 빼고 서버가 받는 것만 남긴다.
 const kept=Object.fromEntries(Object.entries(r.data||{}).filter(([k])=>KEPT.includes(k))),data=Object.keys(kept).length?kept:null;
 Store.setResult({kind:'play',name:named,skin:'play',characterId:LEMONS[g.characterId],moments:rows,
   play:{id:g.id,name:named,...(pack?.p?{pack:pack.p}:{}),...(pack?.byHand?{byHand:true,...(pack.from?{from:pack.from}:{})}:{}),version:g.version,mode,turns:log.map(({at,choice,correct,note,label})=>({at,choice,correct,note,label})),score,result,big,custom:!!r.custom||!!pack?.byHand,
     made:true,genre:r.genre||'',who:r.who||'',say:r.word||'',...(data?{data}:{}),...(versus?{versus}:{})},
   dare:incoming?.key||'',versus,sourceShareId,sourceKind:incoming?'dare':''});
 // #2884 ①: 로그인했으면 서버에도 판 요약을 남긴다(로그아웃이면 지금처럼 기기 저장만).
 void Store.saveResult();
 // #3000 묶음 E: 놀이 수 — 같은 날 같은 사람은 한 번만 센다(서버가 막는다).
 account.countPlay(g.id,sourceShareId).catch(()=>{});
 if(pack?.p)account.countPlay(pack.p,sourceShareId).catch(()=>{});
 if(incoming)account.dared(incoming.key,visitor()).catch(()=>{});
 if(stay)return;
 // #2917: 결과 화면의 뒤로가기가 돌아갈 곳 — 놀이 목록(/v5/door)에서 열었으면 목록, 홈에서 열었으면 홈.
 const from=history.state?.from||'';
 shut();LT.swap('/result',{at,play:true,mute:!sound,from})
}
function pickList(rows,sel=-1){
 return '<div class="picker">'+rows.map((m,i)=>'<button data-option="'+i+'" aria-pressed="'+(sel===i)+'">'+photo(m)+esc(m.note||stamp(m.hit))+'</button>').join('')+'</div>'
}
const thud=()=>reduced()?Promise.resolve():new Promise(done=>{panel.animate([{transform:'none'},{transform:'translateY(45px) rotate(-1.7deg) scaleY(.95)',offset:.3},{transform:'translateY(37px) rotate(-1.2deg)',offset:.5},{transform:'translateY(-8px)',offset:.72},{transform:'translateY(3px)',offset:.87},{transform:'none'}],{duration:850,easing:'ease-out'}).onfinish=done});
// 구간이 끝나면 저절로 다음으로 가는 놀이
const AUTO=['meet','then','relay','jk','san','person'];
function renderRound(r){
 const {id,g,rows,at,log,score}=r,n=rows.length,m=rows[at],last=at===n-1,cus=r.custom||!!r.pack;now=r;r.choose=null;
 let say=m.note||(at?'':r.word)||(cus?'':descOf(g)),options=[last?T('results2'):T('nextMoment')],tail='',label=at+1+' / '+n,spot=at,main=-1;
 const range=(v,min=0,max=100,step=1)=>'<div class="slide"><input type="range" aria-label="'+T('heartMeter')+'" min="'+min+'" max="'+max+'" value="'+v+'" step="'+step+'"><output></output></div>';
 const msg='<input type="text" maxlength="44" placeholder="'+esc(noteWord())+'" aria-label="'+esc(noteWord())+'">',me=r.who||(cus?T('me'):T('suga'));
 if(id==='laugh'){say=r.pack&&m.note||T('didYouLaugh');options=[T('heldIt'),T('iLaughed')]}
 else if(id==='woni'){options=[T('notYet'),T('iFell')];tail=range(r.score)}
 else if(id==='men'){say=r.custom?m.note:r.reveal?m.who+' · '+m.note:m.country;options=r.custom||r.reveal?[T('heldOut'),T('lostHere')]:[T('showName')]}
 else if(id==='counter'){
  say=T('whichMomentWillYouAnswer');tail=pickList(rows,at);options=[T('writeMine'),T('iLose')];main=9;
  r.deck=[...log.map((l,i)=>({...rows[l.at],momentKey:'c'+i})),{...m,momentKey:'c'+log.length+m.momentKey}];spot=log.length;label=T('tradedN',log.length)
 }
 else if(id==='meet'||id==='yeotalk'){say=undefined;options=[last?T('weMetHere'):T('nextMoment')]}
 else if(id==='then'){say=undefined;if(last)tail=msg}
 else if(id==='relay'){say=r.custom?m.note:last?T('youreNext'):m.note||T('hereCatch');if(last){options=[T('addMyMoment'),T('takeTheBaton')];tail=msg}}
 else if(id==='stop'){say=undefined;options=[T('here')]}
 else if(id==='jk'||id==='san')options=[last?T('results2'):at===1&&!cus?T('backToDebut'):T('next2')];
 else if(id==='past')options=[last?T('fellRightHere'):T('furtherBack')];
 else if(id==='person')options=[last?T('thenAndNow'):at%2?T('nextPair'):T('andNow')];
 else if(id==='back')options=[last?T('madeItToTheEnd'):T('furtherBack2'),T('fellRightHere')];
 else if(id==='gather'){if(!r.custom){say=LT.list(m.country,m.note);options=[last?T('meTooHere'):m.call]}}
 else if(id==='one'){say=m.note;options=[T('heart'),T('star'),T('drop')];r.choose=i=>{r.at=i;renderRound(r)}}
 else if(id==='yeo')options=[last?T('results2'):T('oneMoreScene')];
 else if(id==='suga')options=[T('winsX',me),T('heLetThemWin')];
 else if(id==='v'){label=T('scoreN',score)+' · '+label;say=m.shot&&!r.reveal?m.q[0]:r.reveal?LT.list(r.mark,m.tell||(r.custom?'':m.note)):m.q[0];options=r.reveal?[last?T('results'):T('nextQuestion')]:m.opts[0];if(!r.reveal)main=9}
 else if(id==='jimin'){options=[T('next2'),T('lol')];if(score)label+=' · '+T('lol').repeat(score)}
 else if(id==='six'){say='';options=['→','♥']}
 else if(id==='plant'){tail=pickList(rows,at);options=[T('pickThisMoment')]}
 else if(id==='deny')options=[T('notYet2'),T('iAdmitIt')];
 else if(id==='binge')options=[T('illStopHere'),last?T('allNighterDone'):T('oneMoreEpisode')];
 if(['laugh','woni','men','back'].includes(id)&&options.length>1)main=0;
  if(cus&&n>1&&id==='stop')tail='<div class="custom-rail">'+rows.map((m,i)=>'<button data-option="'+i+'" aria-pressed="'+(i===at)+'">'+(i+1)+'</button>').join('')+'</div>';
 // 막힌 장면에는 이용자의 선택을 지어내지 않는다. 마지막으로 실제 본 해까지 거슬러 간다.
 const endPast=()=>{const old=Math.min(...rows.filter(m=>!m.missed).map(m=>m.year));return finish({...r,rows:rows.slice().reverse()},T('backYears',yearNow()-old),0)};
 r.skip=()=>allMissed(r)?hooks.next?.(r):last?id==='past'?endPast():finish(r,ending()):(r.at++,renderRound(r));
 const sc=stage(r,{m,at:spot,label,say,tail,answers:options.map((s,i)=>'<button data-answer="'+i+'"'+(i===(main<0?options.length-1:main)?' class="main"':'')+'>'+esc(s)+'</button>').join('')}),art=sc.prop();autoGuide(id,r);
 // #3063: 정해 둔 판의 앞사람 글은 실제 러비가 남긴 것이 아니다 — 글 바로 아래에 작게 밝힌다.
 if(id==='relay'&&(!r.custom&&!r.incoming||r.incoming&&boards[g.board].some(x=>x.id===m.id&&x.start===m.start&&x.note===m.note)))$('.sc-line p')?.insertAdjacentHTML('beforeend','<small class="byPick">'+esc(T('lovetreePick'))+'</small>');
 if(AUTO.includes(id)){
  const mark=scene,typing=()=>{const t=$('#panel input[type=text]');return t&&(t.value.trim()||root.activeElement===t)};
  hook={end(){if(scene!==mark)return;sc.tick(1,m.end);if(last)setTimeout(()=>{if(scene===mark)sc.over()},0);else if(!typing())setTimeout(()=>{if(scene===mark){guard.auto();$('.answers button:last-child').click()}},260)}}
 }
 if(id==='stop')halting(r,m);
 // 문제와 보기는 영상과 함께 바로 나온다(기다리는 빈 시간 없음). 정한 초에 영상이 멈추고, 답하면 이어서 흐르고, 끝나면 다음 문제로.
 if(id==='v'){
  const mark=scene,box=$('.answers');
  if(r.reveal)hook={end(){if(scene===mark&&!last){guard.auto();$('.answers button:last-child').click()}}};
  else{let held=false;const ask=()=>{if(scene!==mark||held||r.reveal)return;held=true;film?.pause()};hook={tick:(v,t)=>{if(t>=Math.max(m.start+1.5,Math.min(m.pause??m.hit,m.end-.8)))ask()},end:ask}}
 }
 const feel=kind=>mood($('.guide .lemon'),keeper(id).idx,kind);
 function loss(text){
  const mark=scene; r.big=at;r.lost=true;feel('miss');
  $$('.answers button').forEach(b=>b.disabled=true);
  const done=()=>{if(scene===mark)finish(r,text)};
  if(reduced())return done();
  if(id==='laugh'){art.burst();setTimeout(done,1200)}else art.fallIn(done)
 }
 const slider=$('#panel .slide input[type=range]');
 if(slider){
  slider.oninput=()=>{$('#panel output').textContent=T('heartPct',slider.value);art.set(Math.max((at+.3)/n,+slider.value/100),true)};
  slider.oninput()
 }
 $$('#panel [data-option]').forEach(b=>b.onclick=()=>{
  const to=+b.dataset.option;blip(520+to*70);
  // 받고 하나 더: 고르면 그 자리에서 낸 것이 된다. 카드가 날아와 놓이고, 바로 튼다.
  if(id==='counter'){log.push({at,choice:T('andOneMore'),note:m.note});r.at=to;if(log.length>=6)return ended(T('andOneMore'));const from=b.getBoundingClientRect();renderRound(r);toss(from);return}
  r.at=to;renderRound(r)});
 // 고른 카드가 장면의 제자리로 날아간다.
 function toss(from){const bud=$('.sc-bud.now');if(!bud||reduced())return;const q=bud.getBoundingClientRect();bud.animate([{transform:'translate('+(from.x+from.width/2-q.x-q.width/2)+'px,'+(from.y+from.height/2-q.y-q.height/2)+'px) scale('+from.width/q.width+')'},{transform:'scale(1.16) rotate(-3deg)',offset:.72},{transform:'none'}],{duration:430,easing:'cubic-bezier(.2,.8,.3,1)'})}
 // 끝: 내가 고른 것을 차례대로 한 줄에 늘어놓는다.
 function ended(choice){
  const picks=[...log.map(l=>rows[l.at]),rows[r.at]];r.deck=picks.map((m,i)=>({...m,momentKey:'c'+i}));hook=null;
  stage(r,{m:rows[r.at],at:picks.length-1,label:T('tradedN',log.length),say:'',tail:'<div class="picks">'+picks.map((m,i)=>'<span style="--i:'+i+'">'+photo(m)+'<i>'+(i+1)+'</i></span>').join('')+'</div>',answers:'<button data-e="0">'+T('onceMore')+'</button><button class="main" data-e="1">'+T('results2')+'</button>'});
  $$('[data-e]').forEach((b,i)=>b.onclick=()=>{if(i)finish(r,T('nthChoice',{n:log.length,x:choice}));else open(id,{plain:true})})
 }
 $$('#panel [data-answer]').forEach((b,i)=>b.onclick=()=>{
  let choice=options[i],note=$('#panel input[type=text]')?.value.trim();
  m.missed=false;      // 막힌 영상이라도 답했으면 센다
  if(note)m.note=note;
  if(id==='men'&&!r.reveal&&!r.custom){r.reveal=true;return renderRound(r)}
  if(id==='v'&&!r.reveal){
   const right=i===m.answer,bonus=m.answer===-1;r.reveal=true;r.mark=bonus?T('everyonesRight'):right?T('rightAnswer'):T('answerIs',m.opts[0][m.answer]);
   if(right&&!bonus)r.score++;log.push({at,choice,correct:bonus?null:right});
   const mark=scene;$$('.answers button').forEach(x=>x.disabled=true);b.classList.add(right||bonus?'right':'wrong');film?.resume?.();feel(right||bonus?'joy':'miss');setTimeout(()=>{if(scene===mark)renderRound(r)},780);return
  }
  r.reveal=false;
  if(id==='gather'&&last&&!r.custom){
   const t=film?.ready&&film.time>0?Math.min(m.end,Math.max(m.start,film.time)):m.hit,mark=scene;log.push({at,choice:stamp(t)});hook=null;$('.answers').replaceChildren();film?.play({...m,start:Math.max(0,t-3),end:t+3});
   r.sc.set({say:'<p>'+T('stoppedHere',n-1)+'</p>'});r.sc.join();setTimeout(()=>{if(scene===mark){r.sc.set({say:'<p>'+T('stoppedHere',n)+'</p>'});setTimeout(()=>{if(scene===mark)finish(r,T('stoppedHere',n),n-1)},1300)}},2200);return
  }
  if(id!=='v')log.push({at,choice,note:note||m.note,...(id==='suga'?{correct:!i}:{})});
  if(id==='counter'){
   if(!i){log.pop();return write(item=>{rows.push(item);r.at=rows.length-1;renderRound(r)},()=>renderRound(r))}
   const mark=scene;log.pop();feel('miss');r.lost=true;blip(300);thud().then(()=>{if(scene===mark)ended(choice)});return
  }
  if(id==='relay'&&last&&!i){log.pop();return write(item=>{rows.push(item);finish(r,T('runnerN',n+1),n)},()=>renderRound(r))}
  if(id==='one'){m.shape=glyphs[i];r.big=at;return finish(r,choice+' · '+stamp(m.hit))}
  if(id==='plant')return finish(r,LT.list(T('nthN',at+1),m.note));
  if(id==='laugh'&&i){return loss(T('laughedAt',at+1))}
  if(id==='woni'){r.score=+slider.value;if(i||r.score===100)return loss(T('fellAt',at+1))}
  if(id==='men'&&i)return loss(r.custom?T('stoppedAtN',at+1):T('stoppedAtX',m.country+' · '+m.who));
  if(id==='deny'&&i)return finish(r,T('admittedAt',at+1));
  if(id==='binge'&&!i)return finish(r,T('stoppedEp',at+1));
  if(id==='back'&&i)return finish(r,m.year?T('yearFell',m.year):T('fellRightHere'));
  if(id==='suga'&&!i||id==='jimin'&&i)r.score++;
  if(id==='six'&&i&&r.big==null)r.big=at;
  if(id==='past'&&last)return endPast();
  if(last)return finish(r,ending(choice));
  r.at++;renderRound(r)
 })
 // 끝까지 갔을 때의 한마디
 function ending(choice=options.at(-1)){
   const result={laugh:T('heldItToTheEnd'),men:T('survivedTheWholeTrip'),woni:T('survivedAllThree'),deny:T('stillNotThere'),binge:T('stayedUpAllNightAfter'),suga:me+' '+r.score+' : '+(n-r.score)+' '+T('friends'),v:T('scoreN',r.score)+' / '+rows.filter(x=>x.answer>=0&&!x.missed).length,jimin:T('laughLeaves',r.score),six:'♥ '+log.filter(x=>x.choice==='♥').length,meet:T('n100WeMetHere'),yeotalk:T('n132WeBothStopped'),gather:T('n032MeTooHere'),relay:T('youveGotTheBaton'),yeo:T('fruitN',n),person:T('pairsN',n/2)};
   if(cus)Object.assign(result,{men:T('heldOutToTheEnd'),woni:T('heldOutToTheEnd'),meet:T('metHereN',n),gather:T('metHereN',n),yeotalk:T('togetherN',n)});
   return result[id]||m.note||choice
 }
}

// ---------- #3000 묶음 E: 2판 새 놀이 7종 ----------
// 판마다 순간은 data/boards.js 의 그 놀이 판(또는 내 순간)에서 온다. 결과는 finish 가 서버에 남긴다(savePlayFull: made·genre·who·say·data·versus·source).
function bindGuide(id){const how=$('.howTo');if(how)how.onclick=()=>openGuide(id)}
function newRound(id,{g,incoming,own}){
 const src=own||(incoming?.play?.custom?incoming:null);
 const chosen=src&&src.moments?src.moments.filter(canPlay):[];
 if((id==='cup'||id==='past')&&src&&!chosen.length)return LT.toast(T('noSavedMoments'));
 let rows;
 if(id==='faces'||id==='kin')rows=chosen.slice(0,6).map(m=>({...m,note:openNote(m)}));
 else{const cap=CAP[id]||8;rows=chosen.length?chosen.slice(0,cap).map(m=>({...m,note:openNote(m),hit:m.hit??m.start,end:m.whole?Math.max(m.end,1):m.end,momentKey:newKey(),memo:''})):moments(boards[g.board]||[]);}
 if(id==='past')rows=rows.map(m=>({...m,year:m.year||yearOf(m)}));
 const r={g,id,incoming,custom:chosen.length>0,rows,at:0,log:[],score:0,mode:'solo',big:null,genre:'',who:'',word:'',data:null};
 if(!rows.length&&!['faces','kin'].includes(id))return LT.toast(T('noSavedMoments'));
 if(id==='whothis')return hooks.whothis(kit,r);
 if(id==='first')return kinds.first(r);
 if(id==='cup')return kinds.cup(r,src);
 if(id==='past')return kinds.past(r);
 if(id==='person'){if(rows.length<2)return LT.toast(T('noSavedMoments'));r.rows=rows.slice(0,rows.length-rows.length%2);return renderRound(r)}
 if(id==='faces')return facesPlay(r);
 if(id==='kin')return void kinds.kin(r);
}
// ---------- #3021 발견 게시물: 뭐야, 이 사람? / 뭐야, 이거? ----------
// 올리기(공개 범위 고르기 · 공개로 올릴 때 공개 아이디가 없으면 4.x 공개 아이디 만들기로 먼저) · 보기 · 반응(나도 빠졌어·저장) · 다음 발견.
// 다음 발견은 실제 다른 공개 게시물 목록에서 고르고 같은 영상으로 돌아가지 않는다. 본 것은 이 기기에 기억한다(lt72.discoverSeen).
// 수는 서버가 센 실제 기록만 보여 준다(지어낸 수 없음). 공개된 발견이 없으면 예시를 지어내지 않고 없다고 말한다(#3063).
const discSeenIds=()=>{const v=readJson('discoverSeen',[]);return Array.isArray(v)?v.filter(x=>typeof x==='string'):[]};
const markDiscSeen=id=>{if(!id)return;const list=[id,...discSeenIds().filter(x=>x!==id)].slice(0,80);storeLocal('discoverSeen',JSON.stringify(list))};
const DISC_TYPES=['person','ai','study','music','game','etc'];
const discTypeText=k=>({person:T('discoverTypePerson'),ai:T('discoverTypeAi'),study:T('discoverTypeStudy'),music:T('discoverTypeMusic'),game:T('discoverTypeGame')})[k]||T('discoverTypeEtc');
// 공개 아이디가 없으면 4.x 와 같은 길(PUT /api/account/handle)로 먼저 만든다.
function discoveryHandle(then){
 pop('<h2 id="dialogTitle">'+esc(T('discoverNeedHandle'))+'</h2><div class="discForm"><label>'+esc(T('discoverMakeHandle'))+'<input id="discHandle" maxlength="20" placeholder="'+esc(T('discoverHandlePlaceholder'))+'" autocomplete="off" autocapitalize="off" spellcheck="false"></label></div><div class="answers"><button class="main" id="discHandleGo">'+esc(T('discoverMakeHandle'))+'</button><button id="discHandleNo">'+esc(T('close'))+'</button></div>','round');
 $('#discHandleNo').onclick=()=>shut();
 $('#discHandleGo').onclick=async()=>{try{await account.setHandle($('#discHandle').value.trim());then()}catch{LT.toast(T('pleaseTryAgain'))}};
}
function discoveryPublish(m){
 if(!m||!m.id)return LT.toast(T('pleaseTryAgain'));
 // #3021 5번: 대상의 나라(targetCountry)는 올리는 사람이 고르는 선택 입력이다. 위치로 미리 채우지 않고 늘 빈칸에서 시작한다.
 const form={title:(m.note||'').slice(0,80)||T('whoIsThis'),subjectName:'',subjectType:'etc',reason:'',visibility:'private',targetCountry:''};
 const draw=()=>{now=null;
  pop('<h2 id="dialogTitle">'+esc(T('discoverPost'))+'</h2><div class="discForm"><label>'+esc(T('discoverTitle'))+'<input id="discTitle" maxlength="80" value="'+esc(form.title)+'"></label><label>'+esc(T('discoverSubjectName'))+'<input id="discName" maxlength="24" value="'+esc(form.subjectName)+'"></label><label>'+esc(T('discoverSubjectType'))+'<select id="discType">'+DISC_TYPES.map(k=>'<option value="'+k+'"'+(form.subjectType===k?' selected':'')+'>'+esc(discTypeText(k))+'</option>').join('')+'</select></label><div class="discCountry"><label>'+esc(T('discoverTargetCountry'))+'<input id="discCountrySearch" type="search" maxlength="40" placeholder="'+esc(T('discoverSearchCountry'))+'" aria-label="'+esc(T('discoverSearchCountry'))+'" autocomplete="off" autocapitalize="off" spellcheck="false"></label><select id="discCountry" aria-label="'+esc(T('discoverTargetCountry'))+'">'+countryOptionsHtml(form.targetCountry)+'</select><small class="discHint">'+esc(T('discoverCountryHint'))+'</small><small id="discCountryEmpty" class="discHint" hidden>'+esc(T('discoverNoCountryHit'))+'</small></div><label>'+esc(T('discoverReason'))+'<textarea id="discReason" maxlength="200" rows="2">'+esc(form.reason)+'</textarea></label><fieldset class="discVis"><legend>'+esc(T('discoverVisibility'))+'</legend>'+[['private','discoverPrivate'],['link','discoverLink'],['public','discoverPublic']].map(([k,t])=>'<label><input type="radio" name="discVis" value="'+k+'"'+(form.visibility===k?' checked':'')+'> '+esc(T(t))+'</label>').join('')+'</fieldset></div><p class="discErr" id="discErr" role="alert" hidden></p><div class="answers"><button id="discSubmit" class="main">'+esc(T('discoverSubmit'))+'</button><button id="discCancel">'+esc(T('close'))+'</button></div>','round');
  const cSearch=$('#discCountrySearch'),cSel=$('#discCountry'),cEmpty=$('#discCountryEmpty');
  const paint=()=>{const got=paintCountrySelect(cSel,form.targetCountry,cSearch.value);cEmpty.hidden=!(got.query&&got.count===0)};
  paint();
  cSearch.oninput=paint;
  cSel.onchange=()=>{form.targetCountry=cSel.value||'';paint()};
  const read=()=>{form.title=$('#discTitle').value.trim()||T('whoIsThis');form.subjectName=$('#discName').value.trim();form.subjectType=$('#discType').value;form.reason=$('#discReason').value.trim();form.targetCountry=cSel.value||'';const on=$$('.discVis input').find(x=>x.checked);form.visibility=on?on.value:'private'};


  const submit=async(skipHandle=false)=>{read();
   const err=$('#discErr');if(err){err.hidden=true;err.textContent=''}
   try{
    if(form.visibility==='public'&&!skipHandle){const info=await account.handleInfo();if(!info||!info.handle){discoveryHandle(()=>{draw();submit(true)});return}}
    const saved=await account.discoverCreate({source:'link',videoId:m.id,start:Math.max(0,m.start||0),end:Math.max(m.start||0,m.end||0),title:form.title,subjectName:form.subjectName,subjectType:form.subjectType,reason:form.reason,visibility:form.visibility,targetCountry:form.targetCountry});
    LT.toast(T('discoverPosted'));discoveryView(saved);
   }catch(e){if(sanctionErr(e))return;const msg=e&&String(e.message||'')==='401'?T('logIn'):T('discoverSaveFailed');if(err){err.textContent=msg;err.hidden=false}LT.toast(msg)}
  };
  $('#discCancel').onclick=()=>shut();
  $('#discSubmit').onclick=()=>submit();
 };
 draw();
}
async function discoveryNext(current){
 const list=await account.discoverList({});
 const seen=new Set(discSeenIds()),video=current&&current.videoId||'',selfId=current&&current.discoveryId||'';
 return list.find(it=>it&&it.discoveryId&&it.discoveryId!==selfId&&it.videoId!==video&&!seen.has(it.discoveryId))||null
}
function discoveryView(item){
 if(!item)return LT.toast(T('discoverNoMore'));
 now=null;
 const draw=()=>{
  const c=item.counts||{fell:0,saved:0},me=item.reacted||{fell:false,saved:false},who=item.owner&&item.owner.handle||'';
  const tc=typeof item.targetCountry==='string'&&/^[a-z]{2}$/i.test(item.targetCountry)?item.targetCountry.toLowerCase():'';
  pop('<h2 id="dialogTitle">'+esc(item.title||'')+'</h2>'
   +'<div class="discBody">'+(item.subjectName?'<p class="discWho"><b>'+esc(item.subjectName)+'</b> <small>'+esc(discTypeText(item.subjectType))+'</small></p>':'')
   +(tc?'<p class="discCountryLine" data-country="'+esc(tc)+'">'+esc(T('discoverCountryLine',{x:landName(tc)}))+'</p>':'')
   +(item.reason?'<p>'+esc(item.reason)+'</p>':'')
   +(who||item.aiTester===true?'<p class="discOwner">'+(who?esc(T('discoverOwner'))+' @'+esc(who):'')+(item.aiTester===true?' <em class="discAi">'+esc(T('discoverTypeAi'))+'</em>':'')+'</p>':'')
   +'<p class="discCounts">'+esc(T('discoverCountsN',{a:Number(c.fell||0),b:Number(c.saved||0)}))+'</p></div>'
   +'<div class="answers discActs"><button id="discFell" aria-pressed="'+me.fell+'">'+esc(T('discoverFell'))+' '+Number(c.fell||0)+'</button><button id="discSaved" aria-pressed="'+me.saved+'">'+esc(T('discoverSaved'))+' '+Number(c.saved||0)+'</button><button id="discNext" class="main">'+esc(T('discoverNext'))+'</button><button id="discClose">'+esc(T('close'))+'</button></div>','round');
  const react=async kind=>{try{const out=await account.discoverReact(item.discoveryId,kind,!me[kind]);item.counts=out.counts||item.counts;item.reacted=out.reacted||item.reacted;draw()}catch(e){if(!sanctionErr(e))LT.toast(e&&String(e.message||'')==='401'?T('logIn'):T('pleaseTryAgain'))}};
  $('#discFell').onclick=()=>react('fell');
  $('#discSaved').onclick=()=>react('saved');
  $('#discNext').onclick=async()=>{markDiscSeen(item.discoveryId);let next=null;try{next=await discoveryNext(item)}catch{}if(next)discoveryView(next);else LT.toast(T('discoverNoMore'))};
  $('#discClose').onclick=()=>shut();
 };
 draw();
}
// 나라별 얼굴 지도 — 공개 발견 게시물의 대상 나라 집계(서버 /api/v5/discoveries/countries)만 보여 준다.
// 빈 나라는 채워 넣지 않고, 나라를 누르면 그 나라의 공개 발견 목록을 연다.
async function facesPlay(r){
 now=r;modal.style.setProperty('--tone',r.g.color);
 const failBox=(again)=>'<p class="faceSay" role="status">'+esc(T('listLoadFailed'))+'</p><div class="answers"><button class="main" id="faceRetry">'+esc(T('loadFailedRetry'))+'</button></div>';
 const bindRetry=again=>{const b=$('#faceRetry');if(b)b.onclick=()=>again()};
 const draw=async()=>{
  now=r;let map=null,mapFailed=false;
  try{map=await account.discoveryCountries()}catch{mapFailed=true}
  if(mapFailed){
   pop('<h2 id="dialogTitle">'+esc(titleOf(r.g))+'</h2><button class="chip howTo" aria-label="'+esc(T('howTo'))+'">?</button>'+failBox(draw),'round');
   bindGuide(r.id);autoGuide(r.id,r);bindRetry(draw);return
  }
  map=map||{countries:[],total:0};
  const countries=(Array.isArray(map.countries)?map.countries:[]).filter(c=>c&&/^[a-z]{2}$/i.test(String(c.code||''))&&Number(c.count)>0);
  pop('<h2 id="dialogTitle">'+esc(titleOf(r.g))+'</h2><button class="chip howTo" aria-label="'+esc(T('howTo'))+'">?</button>'
   +(countries.length?'<p class="faceSay">'+esc(T('discoverMapHint'))+'</p><div class="landMap">'+countries.map(c=>'<button class="chip landBtn" data-country="'+esc(String(c.code).toLowerCase())+'"><b>'+esc(landName(c.code))+'</b> '+esc(T('discoverCountryCount',{n:Number(c.count)}))+'</button>').join('')+'</div>':'<p class="faceSay">'+esc(T('noOneHasPinnedHere'))+'</p>')
   +'<div class="answers"><button id="faceMapRefresh">'+esc(T('map'))+'</button></div>','round');
  bindGuide(r.id);autoGuide(r.id,r);
  const refresh=$('#faceMapRefresh');if(refresh)refresh.onclick=()=>draw();
  $$('.landBtn').forEach(b=>b.onclick=()=>countryList(b.dataset.country));
 };
 const countryList=async code=>{
  if(!/^[a-z]{2}$/.test(String(code||'')))return draw();
  let list=null,listFailed=false;try{list=await account.discoverList({country:code})}catch{listFailed=true}
  if(listFailed){
   pop('<h2 id="dialogTitle">'+esc(T('discoverInCountry',{x:landName(code)}))+'</h2><button class="chip howTo" aria-label="'+esc(T('howTo'))+'">?</button>'+failBox(()=>countryList(code))+'<div class="answers"><button id="faceMapBack">'+esc(T('discoverBackToMap'))+'</button></div>','round');
   bindGuide(r.id);bindRetry(()=>countryList(code));const back=$('#faceMapBack');if(back)back.onclick=()=>draw();return
  }
  const rows=(Array.isArray(list)?list:[]).filter(it=>it&&it.discoveryId);
  pop('<h2 id="dialogTitle">'+esc(T('discoverInCountry',{x:landName(code)}))+'</h2><button class="chip howTo" aria-label="'+esc(T('howTo'))+'">?</button>'
   +(rows.length?'<div class="discRows">'+rows.map(it=>'<button class="discRow" data-disc="'+esc(it.discoveryId)+'"><b>'+esc(it.title||'')+'</b><small>'+esc([it.subjectName,it.owner&&it.owner.handle?'@'+it.owner.handle:''].filter(Boolean).join(' · '))+'</small></button>').join('')+'</div>':'<p class="faceSay">'+esc(T('discoverCountryEmpty'))+'</p>')
   +'<div class="answers"><button id="faceMapBack">'+esc(T('discoverBackToMap'))+'</button></div>','round');
  bindGuide(r.id);
  $$('[data-disc]').forEach(b=>b.onclick=()=>{const it=rows.find(x=>x.discoveryId===b.dataset.disc);if(it)discoveryView(it)});
  const back=$('#faceMapBack');if(back)back.onclick=()=>draw();
 };
 await draw();
}
// 취향 닮은 러비 찾기 — 매칭 계산은 아직 없다. 지어낸 샘플 매칭(내 판을 겹쳐 보여 주는 것)은 운영에서 끈다.
// #3021 7번: '준비 중' 안내와 동의 설정(계정 설정)으로 가는 길만 둔다.

// ---------- 멈춰 봐 ----------
// 영상이 흐르는 동안 [여기] 한 번. 내 빛 → 친구 빛 → 몇 초 차이인지 → 친구의 앞뒤 7초.
function halting(r,m){
 // 편의 자리는 사람들이 제일 많이 돌려 본 순간이다. 친구가 보낸 편도 같은 문제를 풀어 몇 초 차이인지로 견준다
 const most=!!r.pack&&!!hooks.far&&(!r.incoming||!!r.incoming.play?.pack),friend=most?T('pk_all'):r.incoming?T('friend'):r.custom?T('first'):T('lovetreePick'),sc=r.sc,cord=line(m,friend,sc.film),box=$('.answers'),mark=scene,word=document.createElement('p');word.className='hush';
 sc.el.querySelector('.sc-board').append(cord.el);const note=sc.notes[1];note.dataset.hand=1;note.replaceChildren(word);sc.el.classList.add('corded');
 const live=()=>scene===mark;
 const tell=text=>{const n=document.createElement('strong');n.className='bang';n.textContent=text;word.replaceChildren(n);bang(n)};
 const theirs=()=>film?.play({...m,start:Math.max(0,m.hit-3),end:m.hit+4});
 const pick=(...list)=>box.replaceChildren(...list.map(([text,f])=>{const b=document.createElement('button');b.textContent=text;b.onclick=f;return b}));box.lastChild.className='main';
 const again=()=>{shown='';renderRound(r)};
 const here=box.firstElementChild;here.removeAttribute('data-answer');box.classList.add('here');here.onclick=()=>{
  const t=film?.time;if(!film?.ready||!t||t<m.start-.5)return;
  const at=Math.min(m.end,Math.max(m.start,t));film.pause();hook=null;here.disabled=true;r.stop=at;
  cord.set(at,text=>{if(!live())return;tell(most?hooks.far(Math.round(Math.abs(at-m.hit)*10)/10):text);const s=document.createElement('span');s.textContent=(most?PW('mostSeen'):friend)+' '+stamp(m.hit)+' · '+T('me')+' '+stamp(at);word.append(s)});
  setTimeout(()=>{if(!live())return;box.classList.remove('here');pick([T('onceMore'),again],[T('results2'),()=>{const own={...m,momentKey:newKey(),start:Math.max(0,at-4),end:at+4,hit:at,note:''};r.log.push({at:0,choice:stamp(at)});finish({...r,rows:[own,m]},(most||Math.abs(at-m.hit)<=3?T('secApart',(Math.round(Math.abs(at-m.hit)*10)/10).toFixed(1)):T('stoppedAtX',stamp(at))),0)}]);theirs()},3400)
 };
 hook={tick:(v,t)=>cord.tick(t),end(){if(!live())return;hook=null;tell(T('friendHere',friend));cord.el.querySelector('.you').classList.add('on');box.classList.remove('here');pick([T('onceMore'),again]);theirs()}}
}

// ---------- 둘이서 ----------
// 러비톡의 고르는 장면 셋은 디자인이 고른 것이다. 나머지는 놀이 자료 그대로.
const TALK=[['zzKUi17erkM',12,18,14,'이 사람 알아?',true,'일본을 뒤흔든 한국산 AI 등장 #ATEEZ #여상 #yeosang'],['aiPG4oxDTDo',14,24,16,'여상! 이 표정 봐',true,'어느 각도로 봐도 조각상 #여상 #ATEEZ'],['puaWQmU58II',112,119,115,'우리 둘 다 여기에서 멈췄네',false,"[4K] 261212 ATEEZ YEOSANG 여상 'DRIP' Fancam 직캠"]];
const official=g=>{const rows=moments(boards[g.board]||[]);return g.id==='talk'?TALK.map(([id,start,end,hit,,vertical,videoTitle],i)=>({memo:'',whole:false,out:false,...rows[i],id,start,end,hit,vertical,videoTitle,momentKey:newKey()})):rows};
const call=(fields)=>account.room({...fields,visitor:visitor()});
// 친구가 먼저 나갔으면 '친구가 나갔어요', 돌아오면 '둘 다 들어왔어요'.
const both=of=>!of.paired?T('waitingForYourFriend'):of.role>=0&&of.bye?.includes(1-of.role)?T('roomAway'):T('youreBothIn');
// #3063 제재 거절은 server-api http 가 이미 신호를 보낸다 — 놀이 화면은 일반 오류 알림을 겹쳐 띄우지 않는다.
const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
// #3000 묶음 E: 방은 로그인한 참가자만 — 게스트에게는 로그인 안내를 띄운다.
function loginGate(id=null,extra=''){
 // #3034 4): 찬 방 주소를 로그아웃으로 열면 로그인 안내와 함께 방이 찼다는 말을 보여 준다.
 const note=esc(T('loginToPlay'))+(extra?'<br>'+esc(extra):'');
 pop('<h2 id="dialogTitle">'+esc(extra?T('roomFullTitle'):T('logIn'))+'</h2><p class="faceSay">'+note+'</p><div class="answers"><button class="main" id="goLogin">'+esc(T('logIn'))+'</button><button id="noLogin">'+esc(T('close'))+'</button></div>');
 $('#goLogin').onclick=()=>{shut();LT.login()};
 $('#noLogin').onclick=leave;
 if(id&&!extra)autoGuide(id,{custom:false,incoming:null});
}
// #3034 1)·4): 방이 닫혔거나 찼을 때 새로고침 없이 바로 안내하고 홈으로 보낸다.
function roomNotice(title,note=''){
 pop('<h2 id="dialogTitle">'+esc(title)+'</h2>'+(note?'<p class="faceSay">'+esc(note)+'</p>':'')+'<div class="answers"><button class="main" id="roomHome">'+esc(T('toHome'))+'</button></div>');
 $('#roomHome').onclick=()=>{shut();LT.swap('/')};
}
// #3050: 손님이 둘이서 놀이 카드를 누르면 로그인 창 대신 예시 판으로 바로 해 본다.
function pairExample(g,mine=[]){
 const rows=mine.length?mine:official(g);
 if(!rows.length)return LT.toast(T('noSavedMoments'));
 renderRound({g,id:g.id,incoming:null,custom:false,rows,at:0,log:[],score:0,mode:'중계',big:null})
}
// of: 러비톡에서 고른 그룹. 다시 들어와도 같은 장면에서 고르게 이 탭에 그룹 이름표만 적는다
async function two(g,key='',mine=[],of=''){
 // #3311: 코드 없이 연 방 주소 — 회원도 손님도 안내와 [홈으로]를 보고, 방을 묻지 않는다. 회원에게는 다른 방 오류처럼 알림도 띄운다.
 if(!g&&!key){if(Store.nick)LT.toast(T('cantOpenTheRoom'));return roomNotice(T('cantOpenTheRoom'))}
 // #3034 5): 저장 불러오기가 끝나기 전에 눌러도 로그인 여부를 먼저 기다린다(로그인한 사람에게 로그인 안내가 뜨지 않게).
 if(!Store.nick){await Store.ready();if(!Store.nick){
   if(key){
     const state=await account.roomPeek(key);
     // #3061: 두 사람이 찬 방이면 로그인 안내 대신 '방이 찼어요'와 홈으로를 먼저 보여 준다.
     if(state==='full')return roomNotice(T('roomFullTitle'),T('roomFull'));
     if(state==='closed')return roomNotice(T('roomClosed'));
     if(state==='expired')return roomNotice(T('roomExpired'));
     return loginGate(g?.id||null);
   }
   return pairExample(g,mine);
 }}
 if(!key){raise('round staged')}
 const mark=++scene;let room;
 // 같은 브라우저에서 초대 링크를 열면 친구 자리로 앉는다.
 if(key&&readJson('rooms',[]).includes(key)&&!sessionStorage.getItem('lt72.host.'+key)&&!sessionStorage.getItem('lt72.guest'))sessionStorage.setItem('lt72.guest',crypto.randomUUID());
 try{room=await call({key,game:g?.id})}catch(e){
   if(sanctionErr(e)){halt();leave();return}
   const said=roomSay(e)||T('cantOpenTheRoom');
   LT.toast(said);
   if(said===T('roomFull'))return roomNotice(T('roomFullTitle'),T('roomFull'));
   if(key)return roomNotice(said);
   leave();return
 }
 if(mark!==scene)return;
 if(!key){sessionStorage.setItem('lt72.host.'+room.key,'1');storeLocal('rooms',JSON.stringify([room.key,...readJson('rooms',[])].slice(0,60)));if(of)sessionStorage.setItem('lt72.own.'+room.key,of)}
 const spec=g||catalog.get(room.game);if(!spec)return LT.swap('/');
 if(key&&!mine.length&&spec.id==='talk'&&sessionStorage.getItem('lt72.own.'+key)){mine=await hooks.talkScenes?.(sessionStorage.getItem('lt72.own.'+key)).catch(()=>[])||[];if(mark!==scene)return}
 history.replaceState({...history.state,inside:true,arcade:true,root:history.state?.arcade?!!history.state.root:!!key},'','/v51/room?k='+room.key);
 const r={g:spec,id:spec.id,rows:[],log:[],at:0,custom:false,genre:'',room:true,incoming:null},opts=mine.length?mine:official(spec);
 function refresh(v,at=-1){
   inRoom=v.done||v.role<0?'':v.key;
   const rows=r.rows=v.turns.filter(x=>x.item).map((x,i)=>({...x.item,momentKey:'t'+i+x.item.momentKey}));
   if(v.done)return finish({g:spec,id:spec.id,rows,log:v.turns,at:rows.length-1,mode:'둘이서',score:0,big:null,genre:r.genre},T('meFriendN',rows.length));
   const active=v.role===v.rev%2;
   // 처음 골라 놓는 칸은 지금까지 가장 덜 담긴 영상이다(늘 첫 칸이면 여섯 칸이 모두 같은 영상이 된다).
   if(at<0){const used=m=>rows.filter(x=>x.id===m.id).length;at=opts.reduce((b,m,i)=>used(m)<used(opts[b])?i:b,0)}
   const who=v.role===-1?T('watchingTogether'):active?T('myTurn'):T('friendsTurn');
   const tip=spec.id==='talk'&&v.role!==-1?hooks.talkTip?.(v,active)||'':'';r.tipped=!!tip;
   // 내 차례에는 고르고 있는 순간이 다음 자리에 미리 놓인다.
   r.deck=active?[...rows,{...opts[at],momentKey:'pick'+opts[at].momentKey}]:rows;
   stage(r,{m:active?opts[at]:rows.at(-1)||null,at:Math.max(0,r.deck.length-1),label:who+' · '+v.rev+' / 6',say:spec.id==='talk'?undefined:active?spec.id==='duel'?T('whichMomentWillYouAnswer'):T('whichMomentWillYouPlant'):T('yourFriendIsChoosing'),
    extra:'<span id="paired">'+both(v)+'</span><button class="chip" id="invite">'+esc(T('inviteAFriend'))+' '+icon('share')+'</button>',
    tail:(tip?'<p class="stRule">'+esc(tip)+'</p>':'')+(active?pickList(opts,at)+'<input type="text" maxlength="44" placeholder="'+esc(noteWord())+'" aria-label="'+esc(noteWord())+'">':rows.length?'':'<div class="waitFirst"><img src="/v5/lemon/phones.png" alt="">'+T('yourFriendIsChoosing')+'</div>'),
    answers:active?'<button id="write">'+T('writeMine')+'</button>'+(v.rev?'<button id="done">'+(spec.id==='duel'?T('iLose'):T('finishTree'))+'</button>':'')+'<button class="main" id="send">'+({duel:T('andOneMore'),talk:v.rev||!tip?T('reply'):PW('send'),duo:T('pickThisMoment')}[spec.id])+'</button>':''});
   if(tip&&v.rev===1&&!v.paired&&!active)$('#invite').classList.add('yes');
   if($('#alter'))$('#alter').onclick=()=>ownRoom(spec,v.key);
   const token=scene,typed=$('#panel input[type=text]');let busy=false;
   // 놀이별 안내: 둘이 하는 놀이도 처음 한 번만(방을 만든 사람에게).
   if(!key&&(spec.id!=='talk'||Lang.now!=='ko')&&typeof Guide!=='undefined'&&!Guide.seen(guideKey(spec.id))&&!Guide.on)setTimeout(()=>{if(modal.open&&now===r&&!Guide.on)openGuide(spec.id)},420);
   $('#invite').onclick=async()=>{await LT.copy(location.origin+'/v51/room?k='+v.key);const b=$('#invite');if(!b)return;const was=b.innerHTML;b.innerHTML=icon('check')+' '+esc(T('copied2'));b.classList.add('told');setTimeout(()=>{b.innerHTML=was;b.classList.remove('told')},2200)};
   $$('#panel [data-option]').forEach(b=>b.onclick=()=>{const text=typed.value;refresh(v,+b.dataset.option);$('#panel input[type=text]').value=text});
   async function send(item,label,end=false){
     if(busy)return;busy=true;
     if(item)item={...item,note:typed?.value.trim()||item.note,memo:''};
     try{const u=await call({key:v.key,rev:v.rev,turn:{item,label,end}});if(scene===token)refresh(u)}
     catch(e){if(!sanctionErr(e))LT.toast(roomSay(e)||T('pleaseTryAgain'))}finally{busy=false}
   }
   if(active){
     $('#send').onclick=()=>send(opts[at],$('#send').textContent);
     $('#write').onclick=()=>write(m=>{refresh(v,at);call({key:v.key,rev:v.rev,turn:{item:{...m,memo:''},label:T('writeMine')}}).then(u=>refresh(u),e=>{if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))})},()=>refresh(v,at));
     if($('#done'))$('#done').onclick=async()=>{const label=$('#done').textContent;if(spec.id==='duel')await thud();send(null,label,true)}
   }
   poll=setInterval(async()=>{
     if(busy||hush||roomHow||document.hidden)return;
     let u=null,code='';
     let out=false;
     try{u=await call({key:v.key})}catch(e){code=String(e?.code||'');out=e?.status===401||String(e?.message||'')==='401'}
     if(scene!==token||busy||hush||roomHow)return;
     if(out)return loginGate();      // 방에 있는 동안 로그아웃됐다: 더 묻지 않고 로그인 안내에 멈춘다
     if(!u){
       // #3034 1): 상대가 나가 방이 닫히면 새로고침 없이 바로 안내한다.
       if(['room_closed','room_expired','room_not_found','room_forbidden','room_blocked'].includes(code)){
         if((code==='room_closed'||code==='room_expired')&&v.paired)return roomNotice(T('roomFriendLeft'),T(code==='room_expired'?'roomExpired':'roomClosed'));
         return roomNotice(roomSay({code})||T('roomClosed'));
       }
       return;
     }
     if(u.rev!==v.rev)refresh(u);
     else if(both(v)!==both(u)){const was=both(v);v.paired=u.paired;v.bye=u.bye;const of=$('#paired');if(of)of.textContent=both(v);if(both(v)!==was&&both(v)===T('roomAway'))LT.toast(T('roomAwaySay'))}
   },900)
 }
 refresh(room)
}
// 방에서 [+ 내 영상으로 만들기]: 내 트리 하나를 고르면 그 순간들로 답장한다. 닫으면 하던 방으로 돌아간다.
function ownRoom(g,key){
 const back=(rows=[])=>{if(history.state?.arcade)void two(g,key,rows)},trees=Store.trees.filter(t=>t.moments?.some(canPlay));
 pop('<h2 id="dialogTitle">'+esc(T('makeWithMyVideo'))+'</h2><div class="notes">'+trees.map((t,i)=>'<button data-mine="'+i+'"><b>'+esc(t.name)+'</b></button>').join('')+'<button data-new><b>'+esc(T('saveANewOne'))+'</b></button></div>');
 $('.exit').onclick=()=>back();
 $$('[data-mine]').forEach(b=>b.onclick=()=>back(trees[+b.dataset.mine].moments.filter(canPlay).slice(0,30).map(m=>({...m,note:openNote(m),memo:'',momentKey:newKey()}))));
 $('[data-new]').onclick=()=>write(m=>back([{...m,memo:'',momentKey:newKey()}]),()=>back())
}

// #2896: 서버에 남은 심기 전 판 요약으로 결과 트리를 다시 세운다(다른 기기·다시 들어온 홈).
// 놀이마다 정해진 순간(boards)으로 논 보통 판만 되살린다. 내 순간으로 논 판(custom)·모르는 놀이·clientKey 없는 옛 응답은 null.
function restore(play){
 if(!play||play.custom||typeof play.clientKey!=='string'||!play.clientKey)return null;
 if(hooks.restore){const t=hooks.restore(play);if(t)return t}
 const g=catalog.get(play.game);if(!g)return null;
 const board=boards[g.board];if(!Array.isArray(board)||!board.length)return null;
 const rows=moments(board);
 for(const t of Array.isArray(play.turns)?play.turns:[]){
  const m=rows[t?.at];if(!m)continue;
  if(play.game==='one'&&glyphs.includes(t.choice))m.shape=t.choice;
  if(typeof t.note==='string'&&t.note)m.note=t.note;
 }
 const big=Number.isInteger(play.big)&&play.big>=0&&play.big<rows.length?play.big:null;
 return {kind:'play',name:g.title,skin:'play',characterId:LEMONS[g.characterId],moments:rows,looks:{},loose:[],
  play:{id:g.id,name:g.title,version:Number.isInteger(play.version)?play.version:g.version,mode:play.mode||'중계',turns:Array.isArray(play.turns)?play.turns:[],score:Number.isInteger(play.score)?play.score:0,result:play.result||'',big,custom:false},
  dare:'',versus:'',clientKey:play.clientKey,playId:typeof play.playId==='string'?play.playId:'',createdAt:typeof play.createdAt==='string'?play.createdAt:'',
  draft:true,made:true,mine:true,key:'',who:''};
}
// 끼우는 자리(hooks)와 놀이마다의 판(rounds.js)에 건네는 이 놀이판의 연장.
const kit={$,$$,pop,stage,renderRound,finish,record,write,shut,guide,bindGuide,brief,blip,photo,sanctionErr,openGuide,autoGuide,allMissed,yearOf,yearNow,publish:discoveryPublish,next:r=>hooks.next?.(r),hold(r){now=r},loud(v){sound=v},
 get film(){return film},get mark(){return scene},get now(){return now},set hook(h){hook=h},
 // #3180: 편 하나를 연다. rows 는 편의 장면(k: 편의 몇 번째), pack 은 {p, by, name}. 누르고 여는 것이라 소리를 켠 채 시작한다.
 play(id,{rows,pack,incoming=null}){
  const g=catalog.get(id);sound=true;halt();panel.replaceChildren();
  const r={g,id,incoming,custom:false,pack,rows:rows.map(m=>({...m,momentKey:newKey(),memo:'',videoTitle:m.videoTitle||'',vertical:!!m.vertical,whole:false,out:false})),at:0,log:[],score:0,mode:'solo',big:null,genre:'',who:'',word:'',data:null};
  if(id==='cup')kinds.cup(r);else if(id==='past')kinds.past(r);else if(id==='first')kinds.first(r);else renderRound(r)
 }};
const kinds=rounds(kit);
hooks.kit=kit;
document.addEventListener('visibilitychange',()=>{if(document.hidden)film?.pause()});
addEventListener('pagehide',()=>{const k=inRoom;bye();inRoom=k});
export const Arcade={open,guide,own,make,shut,visitor,restore,
 menuName,
 room:key=>two(null,key),
 // [이 놀이 다시 하기] 와 도전 링크: 내 순간으로 한 판이면 그 순간으로 다시 연다.
 again:tree=>(tree.play.pack||tree.play.byHand)&&hooks.again?.(tree)||open(Arcade.idOf(tree.play),{own:tree.play.custom?tree:null,plain:true}),
 dare:tree=>open(Arcade.idOf(tree.play),{incoming:tree.mine?null:tree,own:tree.mine&&tree.play.custom?tree:null}),
 idOf:p=>p&&(catalog.has(p.id)?p.id:[...catalog.values()].find(g=>g.title===p.name)?.id||''),
 // 담기 창에서 돌아왔다.
 back(){if(!backTo||!hush)return modal.open;const f=backTo;backTo=null;f();return true},
 name:id=>catalog.get(id)?titleOf(catalog.get(id)):'',
 // #3000 묶음 B: 게스트 홈 hero — 놀이마다 진짜 예시 순간(그 놀이의 판 첫 줄). 자료는 data.js 한 곳에만 있고 지어낸 값은 없다.
 examples(){const out=[];for(const g of catalog.values()){const rows=g.board&&boards[g.board];const row=Array.isArray(rows)?rows.find(x=>x&&typeof x.id==='string'&&/^[\w-]{11}$/.test(x.id)&&Number.isFinite(x.start)):null;const title=titleOf(g);if(!row||!title)continue;const start=row.start,hit=Number.isFinite(row.hit)?row.hit:start,end=Number.isFinite(row.end)&&row.end>start?row.end:start+8;out.push({id:g.id,title,lemon:LEMONS[g.characterId??0]||LEMONS[0],clip:{id:row.id,start,hit,end,note:typeof row.note==='string'?row.note:''}})}return out},
 displayName:p=>p?titleByName(p.name||''):'',
 get on(){return modal.open||hush}};
globalThis.Arcade=Arcade;
