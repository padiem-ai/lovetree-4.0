// 5.1 의 담기 창(본문). 창을 처음 열 때 받는다(compose.js). 칸 · 차례 · 크기 · 말은 디자인 11판의 compose/ 와 ease.js 그대로이고,
// 저장하는 차례 · 두 번 담지 않기 · 틱톡은 5 의 담기 창(/v5/compose/compose.js)에서 가져왔다. 고르는 것(draft)은 겉에 있는 하나를 함께 쓴다.
import './compose-words.js';
import {attach} from './timememo.js';
import {glyph51} from './feel-glyph.js';
const css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:import.meta.resolve('/v51/compose.css')});
export const ready=new Promise(ok=>{css.onload=css.onerror=ok;document.head.append(css)});
// #791 틱톡도 담는다(/v51/tiktok.js).
const Tik51=()=>typeof TikTok51==='object'?TikTok51:null,isTik=m=>!!Tik51()?.is(m),sameFilm=(a,b)=>Tik51()?Tik51().same(a,b):a.id===b.id;
// 막대 위의 쿵 자리: 고른 느낌이 있을 때만 그 모양이 놓인다.
globalThis.choose=j=>{      // range.js 가 부르는 이름
 if(!$('cut').hidden)$('hitMark').innerHTML=j<5?glyph51(j):'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="#ffe143" stroke="#191a11" stroke-width="2.5"/></svg>'
}


// ---------- 구간 막대(디자인 11판 range.js): 시작과 끝을 마음대로 옮긴다. 쿵한 자리(hit)는 구간 안으로 따라온다 ----------
// 5 의 range.js 는 시작이 쿵한 자리에서 막힌다. 5 는 그대로 두고, 그 파일이 이름으로 부르는 일만 여기 것으로 바꾼다.
function setBound(edge,value){
 const start=edge==='start';
 draft[edge]=clamp(hundredth(value),start?0:Math.min(draft.duration,draft.start+.5),start?Math.max(0,draft.end-.5):draft.duration);
 draft.hit=hundredth(clamp(draft.hit,draft.start,Math.max(draft.start,draft.end-.01)));
 cutView.lo=Math.min(cutView.lo,draft.start);cutView.hi=Math.max(cutView.hi,draft.end);
 paintCut()
}
const five=paintCut;globalThis.setBound=setBound;
globalThis.paintCut=()=>{
 five();if(!cutView||!draft)return;const {start,end,duration}=draft;
 $('startHandle').setAttribute('aria-valuemax',Math.max(0,end-.5));$('endHandle').setAttribute('aria-valuemin',Math.min(duration,start+.5))
};
globalThis.syncEndNow=()=>{
 const d=decks[0],off=!!dragCut||!d.ready||![1,2,0].includes(d.state);
 $('endNow').disabled=off||d.time<=draft.start+.5||d.time>draft.duration+.1;$('startNow').disabled=off||d.time>=draft.duration-.5
};
$('endNow').onclick=()=>{
 if(!cutView)return;const t=decks[0].time;if(t<=draft.start+.5)return;
 interruptPreview();setBound('end',t)
};
// [여기부터]: 지금 나오는 장면이 시작이 된다. 끝보다 뒤면 길이를 그대로 두고 함께 옮긴다
$('startNow').onclick=()=>{
 if(!cutView)return;const t=hundredth(decks[0].time),long=Math.max(.5,draft.end-draft.start);
 interruptPreview();if(t>draft.end-.5){draft.end=Math.min(draft.duration,hundredth(t+long));cutView.hi=Math.max(cutView.hi,draft.end)}
 draft.hit=clamp(draft.hit,t,draft.end-.01);setBound('start',t);previewEdge('start')
};
function moveCut(e){
 const drag=dragCut;if(!drag||drag.pointer!==e.pointerId)return;
 const dx=e.clientX-drag.x;if(!dx)return;
 const now=clock(),dt=clamp(now-drag.lastMotion,4,105),{lo,hi}=cutView,span=hi-lo,movingLeft=drag.edge==='start',width=$('trackBase').getBoundingClientRect().width,natural=span/width;
 // 넓게 볼 때는 움직인 거리만큼. 천천히 움직이면 한 점에 1초를 넘지 않는다
 const speed=Math.abs(dx)/dt,blend=clamp((speed-.16)/.68,0,1),rate=natural<=.32?natural:Math.min(.14,natural)+(natural-Math.min(.14,natural))*blend*blend;
 drag.x=e.clientX;drag.lastMotion=now;
 const x=e.clientX-drag.offset,track=$('trackBase').getBoundingClientRect(),outward=movingLeft?x<=track.left+2:x>=track.right-2,inward=movingLeft?dx>0:dx<0;
 if(outward&&!inward){drag.value=movingLeft?lo:hi;if(!drag.atEdge)drag.atEdge=now}
 else{drag.atEdge=0;drag.value=clamp(drag.value+dx*rate,movingLeft?lo:Math.min(draft.duration,draft.start+.5),movingLeft?draft.end-.5:hi)}
 setBound(drag.edge,drag.value)
}
for(const id of ['startHandle','endHandle'])$(id).onpointermove=moveCut;

let stampNow=()=>{};      // 적는 칸이 열리면 [0:12 찍기]의 초를 바로 적는다
export function view(){
 const deck=decks[0],spots=new Map();       // spots: 영상마다 마지막으로 본 자리
 // 속마음의 모양 넷과 종류(look12.js): 담기 창을 열 때에만 받는다. 모양 줄은 look12.js 가 #memo 아래에 붙인다.
 let Look=null,lookJob=null;const lookNow=()=>lookJob??=import('/v51/look12.js').then(async m=>{await m.ready;Look=m;return m},e=>{lookJob=null;throw e});
 let on=false,base=null,target={},stack=[],film=null,editing=-1,saving=false,give=null,swap=false;
 // #3379: 주소를 넣으면 바로 재생할지. 처음은 켜짐이고 고른 것은 이 기기에 남긴다(lt72.composePlay).
 let playNow=!$('autoPlay51')||readLocal('composePlay')!=='0';      // 켜고 끄는 단추는 디자인 11판에 없어 화면에서 뺐다. 단추가 없으면 늘 바로 재생한다
 const paintPlayNow=()=>{const b=document.getElementById('autoPlay51');if(b)b.setAttribute('aria-checked',String(playNow))};
 // #3379: 지금 보고 있는 영상의 소리 상태와, 저절로 재생하지 않는 기기인지(tree.js 의 autoOff 와 같은 셈).
 const composeMuted=()=>{try{const p=deck?.player;return !!(p&&typeof p.isMuted==='function'&&p.isMuted())}catch{return false}};
 const autoOff=()=>{try{return (typeof reduced==='function'&&reduced())||!!navigator.connection?.saveData||matchMedia('(prefers-reduced-data: reduce)').matches}catch{return false}};
 paintPlayNow();
 let after=false,tried=null;               // 영상 전체를 담은 바로 뒤에 느낌을 묻는 중 · 담지 못한 순간
 // #3222: 저장은 누른 그때의 트리로 간다. 창을 다시 연 뒤에 온 답은 새 창의 트리와 글을 바꾸지 않는다.
 let visit=0,pressing=false,puts=Promise.resolve();
 const held=()=>({visit,target,base,name:$('person').value.trim()}),here=to=>on&&to.visit===visit;
 const sameTree=(a,b)=>a.target.key===b.target.key&&(!!a.target.key||a.name===b.name);
 // 앞의 담기가 끝난 다음에 담는다: 방금 만든 새 트리와 이름이 같으면 그 트리에 이어진다.
 const pressKey=()=>'v5-'+(crypto.randomUUID?.()||newKey());
 const putLater=(to,m,stamp)=>{const job=puts.then(()=>Store.put({...to.target,name:to.name,clientKey:stamp||''},[m]));puts=job.then(()=>{},()=>{});return job};
 // #3075: 담기 창의 재생·멈춤 단추(유튜브 재생기 대신). 재생기가 없거나 막힌 영상이면 숨긴다.
 function updateComposePlay(){
   const b=document.getElementById('composePlay');if(!b)return;
   const show=on&&!!film&&!film.out;
   b.hidden=!show;if(!show)return;
   const playing=deck.ready&&deck.state===1;
   b.innerHTML=icon(playing?'pause':'play');
   const label=playing?T('pause'):T('play2');b.setAttribute('aria-label',label);b.title=label;b.removeAttribute('aria-pressed');
 }
 const choices=makeNode('div','examples');
 const hint=makeNode('p');
 hint.id='tapSay';
 const line=T('cp_tapHint',{x:T('thisPartOnly')});
 for(const part of line.split(/(\[[^\]]+\])/)){
   hint.append(part.startsWith('[')?makeNode('b','',part):part)
 }
 $('two').before(hint,choices);

// [담기] 를 누르는 그때마다 저장된다. tree 를 주면 그 트리에, 주지 않으면 내 트리(들어오지 않았으면 초안)에 남는다.
 // one 을 주면 순간 하나만 담아 one(순간) 으로 돌려주고 닫는다(놀이).
 function open({url='',tree=null,fresh=false,one=null,swap:forSwap=false}={}){
   void lookNow().catch(()=>{});
   swap=!!forSwap;
   if(on&&give&&url&&!tree&&!one){$('address').value=url;load();wrongLink();return}      // 놀이에 넣을 순간을 받는 창이 떠 있으면 그 창이 받는다
   const home=Reach.mark(()=>document.querySelector('#menu [data-do=add]'));      // #3063 묶음 3: 닫으면 돌아갈 자리
   visit++;pressing=false;holdDetail(false);
   LT.quiet();on=true;give=one;base=tree;film=draft=null;editing=-1;saving=false;after=false;tried=null;
   const kept=!tree&&!one&&!Store.nick?Store.draft():null;
   target=tree?{key:tree.key}:{key:'',fresh,name:kept?.name||''};
   stack=kept?kept.moments.slice():[];
   history.pushState({inside:true,compose:true},'',location.href);
   $('composer').hidden=false;$('composer').setAttribute('aria-modal','true');setMode('write');deck.remove();updateComposePlay();
   $('inputs').dataset.swap=swap?'1':'';$('swapHint').textContent=T('swapHint');$('swapHint').hidden=!swap;
   $('person').value=target.name||'';$('person').placeholder=fresh?Store.freeName():T('nameless');
   $('tap').textContent=T('thisPartOnly');
   $('treeNames').replaceChildren(...(fresh?[]:Store.trees.filter(t=>t.kind==='basic')).map(t=>Object.assign(makeNode('option'),{value:t.name})));
   if(tree||one)wipe();
   $('address').value='';$('screen').classList.add('blank');$('cover').hidden=true;$('done').classList.remove('coming','got');tell('');videos();watch();layout();
   if(url){$('address').value=url;load();wrongLink()}
   restoreKept();      // #789 ①: 공유로 창이 새로 열려도 담던 글을 이어서 채운다
   // 휴대폰에서는 자판이 저절로 올라오지 않게 닫기 단추에 초점을 둔다.
   Reach.cover($('composer'),home,{first:$('close')});if(!url&&!Reach.quiet())aim()
   globalThis.PlaylistImport?.opened?.()      // #3193
 }
 function shut(){
   if(!on)return;
   try{sessionStorage.removeItem(KEPT)}catch{}
   globalThis.PlaylistImport?.shut?.()      // #3193
   on=false;recAt=0;swap=false;$('inputs').dataset.swap='';$('swapHint').hidden=true;document.documentElement.classList.remove('capType');resetCut();stopAll();setMode('idle');film=draft=null;updateComposePlay();if(editing>=0)unedit();if(give||base)wipe();
   give=null;
   $('composer').hidden=true;Reach.uncover($('composer'))
 }
 // 느낌 다섯: 고르지 않은 채 시작한다. 다시 누르면 풀린다.
 let capK=noFeel,capW='';const capRow=$('capFeel'),capDraw=()=>{capRow.hidden=!!give;Reach.hold(capRow,()=>capRow.replaceChildren(...[0,1,2,3,4].map(k=>{const b=makeNode('button'),i=makeNode('i');b.type='button';i.style.background=Feel51.tints[k];b.append(i,Feel51.feelName(k));b.setAttribute('aria-pressed',String(k===capK&&!capW));b.onclick=()=>{capK=capK===k&&!capW?noFeel:k;capW='';capDraw()};return b}),(()=>{const b=makeNode('button'),i=makeNode('i'),on=capK<noFeel&&(!!capW||capK===Feel51.ETC);b.type='button';i.style.background=Feel51.tints[on?capK:Feel51.ETC];b.append(i,on?capW||T('feelMore'):T('feelMore'));b.setAttribute('aria-pressed',String(on));b.onclick=()=>{const v=visit;Feel51.more(capW,(s,w)=>{if(v!==visit||!on51())return;capK=Feel51.mood({shape:s});capW=w;capDraw()})};return b})()));recDraw()};
 capRow.setAttribute('role','group');capRow.ariaLabel=T('capHow');
 // 언제 · 누구: 날짜는 창을 닫을 때까지 이어진다(지난날의 것을 여러 개 담을 때). 사람은 영상 제목에서 찾아 보이고, 고친 것만 남긴다.
 const on51=()=>on&&!$('detail').hidden;
 let recAt=0,recWho=null;
 const autoWho=()=>People.inText(editing>=0?stack[editing].videoTitle||'':film?.out?film.videoTitle||'':film?(isTik(film)?film.media?.title:deck.player?.getVideoData?.()?.title)||'':'');
 const dayOf=t=>{const d=new Date(t);return d.getFullYear()+'-'+d.getMonth()+'-'+d.getDate()},isToday=t=>dayOf(t)===dayOf(Date.now());
 const dayText=t=>{const d=new Date(t),n=new Date();for(const [k,key] of [[0,'rc_today'],[1,'rc_day1'],[2,'rc_day2']]){const x=new Date(n);x.setDate(x.getDate()-k);if(dayOf(x)===dayOf(d))return T(key)}return d.toLocaleDateString(document.documentElement.lang||'ko',{...(d.getFullYear()===n.getFullYear()?{}:{year:'numeric'}),month:'long',day:'numeric'})};
 const recB=makeNode('button','recLine');recB.type='button';recB.id='capRec';
 function recDraw(){
   recB.hidden=!!give;if(give||!film&&editing<0)return;
   const n=(recWho||autoWho()).map(id=>People.name(id)),a=makeNode('span'),b=makeNode('span');
   a.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>';a.append(dayText(recAt||Date.now()));
   b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6"/></svg>';b.append(n.length?n.slice(0,2).join(', ')+(n.length>2?' '+T('recMore',{n:n.length-2}):''):T('recWho'));
   recB.replaceChildren(a,b)
 }
 recB.onclick=async()=>{
   let pick;try{pick=await import('/v51/folkpick.js')}catch{LT.toast(T('pleaseTryAgain'));return}
   if(!on||$('detail').hidden)return;const v=visit;
   void pick.record({at:recAt||Date.now(),people:recWho||autoWho(),near:[...new Set([...(base?.moments||[]),...stack].flatMap(m=>m.people||[]))]},got=>{
     if(v!==visit||!on)return;recAt=isToday(got.at)?0:got.at;recWho=got.people.length||autoWho().length?got.people:null;recDraw()})
 };
 (document.querySelector('#detail>.mkIn')||$('memo')).after(recB);
 // 이름 책에 있는 번호만 계정에 남긴다. 직접 적은 이름은 이 기기에만 둔다(folkpick.js 의 jot 과 같다).
 const recOf=()=>({...(recAt?{at:recAt}:editing>=0&&stack[editing].at&&!isToday(stack[editing].at)?{at:Date.now()}:{}),...(recWho?{people:recWho.filter(id=>!Folks.only(id))}:{})}),recHere=key=>{if(recWho)People.note(key,recWho.filter(id=>Folks.only(id)))};
 // 보면서 쓰기: 메모 칸을 누르면 영상이 이어서 나오고, 줄마다 그 초가 찍힌다. 놀이의 한마디(give)에는 찍지 않는다
 const stamp=attach($('memo'),{time:()=>deck.ready?deck.time:NaN,seek:t=>{if(deck.ready){deck.player.seekTo(t,true);deck.player.playVideo()}},can:()=>!give&&!!film&&!film.out,row:$('capTimes'),btn:$('capStamp')});
 stampNow=stamp.live;const typing=v=>{const to=v&&$('scene').clientWidth<=760;if(document.documentElement.classList.toggle('capType',to)!==to)return;layout()};let typeLate=0;
 $('memo').addEventListener('focus',()=>{clearTimeout(typeLate);typing(true);if(playNow&&!give&&film&&!film.out&&deck.ready&&deck.state!==1)deck.player.playVideo()});
 $('memo').addEventListener('blur',()=>{typeLate=setTimeout(()=>typing(false),160)});
 const wipe=()=>{stamp.set('');capK=noFeel;capW='';recWho=null;capDraw()};
 // #789 ①: 공유로 화면이 새로 열려도 담던 글을 잃지 않게 이 탭에만 잠깐 적어 둔다. 담기 창을 열거나 닫으면 지운다.
 // 어느 회원의 것인지 함께 적고, 다른 회원이나 손님이면 지운다. 나갈 때(lt:left)도 지운다.
 const KEPT='lt51.composeKept';
 const memberKey=()=>{try{return typeof Store==='object'&&Store.nick?String((typeof ServerApi==='object'&&ServerApi.subject?.())||Store.nick):''}catch{return ''}};
 const filmKey=f=>!f?'':isTik(f)?'t:'+(Tik51()?.idOf(f)||f.url||''):'y:'+(f.id||'');
 const keepWrite=()=>{try{if(!on)return;const owner=memberKey();if(!owner)return;const v=stamp.get(),memo=String(v.memo||$('memo').value||'');if(!memo.trim())return;sessionStorage.setItem(KEPT,JSON.stringify({owner,v:filmKey(film),memo,ticks:v.ticks||[],feel:capK,word:capW,at:recAt,who:recWho}))}catch{}};
 const restoreKept=()=>{try{const raw=sessionStorage.getItem(KEPT);if(!raw)return;sessionStorage.removeItem(KEPT);const k=JSON.parse(raw);if(!k||typeof k.memo!=='string'||!k.memo.trim())return;if(!k.owner||k.owner!==memberKey())return;      // 다른 회원이나 손님이면 지운다
   if(k.v===filmKey(film)){stamp.set(k.memo,Array.isArray(k.ticks)?k.ticks:[]);capK=Number.isInteger(k.feel)?k.feel:noFeel;capW=typeof k.word==='string'?k.word:'';recAt=Number.isFinite(k.at)?k.at:0;recWho=Array.isArray(k.who)?k.who:null;capDraw()}      // 같은 영상이면 그대로 둔다
   else stamp.set(k.memo,[])}catch{}};      // 다른 영상에 이어 붙일 때는 글만 남긴다(찍은 초·담은 시각·느낌·사람은 버림)
 addEventListener('pagehide',keepWrite);addEventListener('lt:left',()=>{try{sessionStorage.removeItem(KEPT)}catch{}});
 // 쌓인 것을 고치는 동안 쓰던 글은 옆에 두었다가 돌려준다.
 let aside=null;
 const unedit=()=>{editing=-1;after=false;wipe();if(aside){stamp.set(aside.memo,aside.ticks);capK=aside.feel;capW=aside.word;recAt=aside.at;recWho=aside.who;aside=null;capDraw()}};
 const aim=()=>{if(on&&!$('inputs').hidden){$('address').focus({preventScroll:true});$('address').select()}};
 // 담은 바로 뒤: 고르거나 적은 것이 있는가
 const touched=()=>capK!==noFeel||!!$('memo').value.trim()||!!recWho||!!recAt;
 // 같은 영상을 이미 통째로 담았는지는 지금 담길 트리(번호 · 적은 이름)에서 본다.
 const into=to=>to.target.key?Store.trees.find(t=>t.key===to.target.key)||to.base:to.base||(Store.nick&&!to.target.fresh?Store.trees.find(t=>t.kind==='basic'&&!t.play&&!t.copied&&t.name===(to.name||T('myTree'))):null);
 // 통째로 담은 바로 뒤: 같은 카드에서 느낌과 한 줄을 묻는다. 그사이 다른 일을 시작했으면 묻지 않는다.
 function askFeel(){
   const m=stack.at(-1),f=film;
   setTimeout(()=>{
     if(!on||saving||editing>=0||film!==f||stack.at(-1)!==m||!$('detail').hidden)return;
     edit(stack.length-1);
     after=true;
     if(innerWidth>innerHeight&&!Reach.quiet())Reach.put($('memo'))
   },reduced()?0:760)
 }
 // 고르는 단계로 돌아간다.
 function watch(){
   capDraw();
   resetCut();$('detail').hidden=true;$('cut').hidden=true;$('inputs').hidden=false;
   $('inputs').dataset.has=film?film.out?'out':'video':'';$('inputs').dataset.film=film?.kind||'';
   const up=film?.vertical?'1':'';if(($('screen').dataset.tall||'')!==up){$('screen').dataset.tall=up;layout()}      // 쇼츠와 틱톡은 세로 틀
   draft=film&&{...film};
   $('tap').disabled=$('whole').disabled=true;if(film?.out)$('whole').disabled=false;
   paint()
 }
 // 이 트리에 이미 있는 영상은 눌러서 다시 연다.
 function videos(){
   const seen=new Map();
   for(const m of [...(base?.moments||[]),...stack]){if(Tik51()&&m.kind&&m.kind!=='youtube'&&!isTik(m))continue;seen.set(isTik(m)?Tik51().idOf(m)||m.url:m.id,m)}
   choices.replaceChildren(...[...seen.values()].reverse().slice(0,12).map(m=>{
     const b=makeNode('button'),img=LT.pic(makeNode('img'),m);
     b.type='button';img.alt='';b.append(img);b.ariaLabel=m.videoTitle||m.note||T('video');
     b.onclick=()=>{$('address').value=link(m);load()};return b
   }));
   choices.hidden=!seen.size
 }
 const link=m=>isTik(m)?m.url:(m.vertical?'https://www.youtube.com/shorts/':'https://youtu.be/')+m.id;
 function paint(){
   const named=give?T('oneMoment2'):base?base.name:target.key?Store.trees.find(t=>t.key===target.key)?.name:'';
   $('existingName').hidden=!named;$('existingName').textContent=named||'';$('person').hidden=!!named;
   $('stackRow').hidden=!stack.length||!$('detail').hidden;
   // 같은 영상에서 다른 자리를 담았으면 그림 아래에 시작 초가 붙는다(얼굴이 같아도 어느 것인지 보인다).
   const many=new Map(),same=m=>isTik(m)?Tik51().idOf(m)||m.url:m.id;for(const m of [...(base?.moments||[]),...stack])many.set(same(m),(many.get(same(m))||0)+1);
   $('stacked').replaceChildren(...stack.map((m,i)=>{
     const b=makeNode('button'),img=LT.pic(makeNode('img'),m);
     img.alt='';b.append(img);if(many.get(same(m))>1&&!m.whole)b.append(makeNode('small','',cutTime(Math.floor(m.start))));
     b.ariaLabel=T('editX',{x:m.note?.trim()||T('momentNo',{n:i+1})});
     b.onclick=()=>edit(i);
     return b
   }));
   $('stacked').scrollLeft=$('stacked').scrollWidth;
   // 수가 늘어도 단추 너비는 그대로: 두 자리 수의 글을 같은 칸에 겹쳐 자리를 잡아 둔다.
   $('doneTree').innerHTML=tiny(stack.length);$('doneText').replaceChildren(Object.assign(makeNode('span','unseen',T('doneAll',{n:88})),{ariaHidden:'true'}),makeNode('span','',T('doneAll',{n:stack.length})))
 }
 function tell(kind){
   $('videoError').hidden=!kind;
   $('videoWhy').textContent=kind==='tiktok-blocked'?T('tt_blocked').replace('\n',' '):kind==='link'?Tik51()&&!give?Tik51().say('tt_notLink','notYoutubeLink'):T('notYoutubeLink'):kind==='site'?T('siteSoon'):kind==='tt_short'||kind==='tt_finding'?T(kind):kind==='out'?T('thisVideoCantPlayHere'):T(kind==='late'?'pleaseTryAgain':'thisVideoIsntAvailable');
   $('original').hidden=kind!=='out'&&kind!=='tiktok-blocked';if(film)$('original').href=isTik(film)?film.url:'https://www.youtube.com/watch?v='+film.id;
   if(kind&&kind!=='tt_finding')$('address').setAttribute('aria-invalid','true');else $('address').removeAttribute('aria-invalid')
 }
 // 영상 주소가 아닌 글을 Enter 로 넘기면 까닭을 말한다. 유튜브 · 틱톡 주소를 붙였는데 영상이 아닐 때도 말한다.
 // 놀이에 넣을 순간(give)은 유튜브만 받는다.
 const read=raw=>parseVideo(raw)||(give?undefined:Tik51()?.parse(raw));
 let wrongSaid=false;
 // 12판: 유튜브 · 틱톡이 아닌 주소는 치는 중에도 "담을 수 있어요 … 준비하고 있어요"라고 하고, 주소가 아닌 글은 Enter 로 넘길 때 같은 말을 한다.
 const tube=raw=>/youtu|tiktok/i.test(raw),otherSite=raw=>/^(https?:\/\/|www\.)|\.(com|kr|net|tv)\//i.test(raw)&&!tube(raw);
 function wrongLink(){const raw=$('address').value.trim();if(!raw||read(raw))return;wrongSaid=true;tell(give||tube(raw)?'link':'site')}
 // 영상 제목은 자르지 않고 저장한다(#3209). 줄여 보이는 것은 보이는 곳이 한다.
 const clean=raw=>String(raw||'').replace(/\s+/g,' ').trim();
 const title=()=>clean(isTik(film)?film.media?.title:deck.player?.getVideoData?.()?.title);
 // 막힌 영상은 재생기가 제목을 주지 않아 유튜브의 공개 제목(oEmbed)을 읽는다.
 const ask=id=>fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://www.youtube.com/watch?v='+id),{credentials:'omit'}).then(r=>r.json()).then(j=>clean(j.title)).catch(()=>'');

 async function load(saved=null){
   const v=saved||read($('address').value);
   // 주소를 고치는 중에는 보던 영상을 그대로 둔다.
   if(!v){const raw=$('address').value.trim();if(otherSite(raw)&&!give){wrongSaid=true;tell('site')}else if(!film){tell('');$('address').toggleAttribute('aria-invalid',!!raw)}return}
   tell('');
   if(!saved&&editing>=0&&!$('detail').hidden&&draft&&touched()){if(!await save())return}      // 다른 링크를 넣어도 적던 것은 남긴다
   if(!saved&&editing>=0)unedit();
   if(!saved&&film&&!film.out&&!deck.error&&isTik(v)&&(film.from===v.url||sameFilm(film,v)))return;
   if(!saved&&film&&!film.out&&deck.id===v.id&&!deck.error){
     if(v.timed&&deck.ready)deck.player.seekTo(v.start,true);
     return
   }
   const from=saved?saved.hit:v.timed?v.start:spots.get(v.id)??0;
   film=isTik(v)?{...v,vertical:true,from:v.url}:{id:v.id,vertical:!!v.vertical};watch();updateComposePlay();
   if(isTik(v)&&!await tikReady(film))return;
   $('screen').classList.remove('blank');
   // 재생기가 오는 동안에는 그 영상의 그림이 자리를 지키고, [이 부분만] 에서 점 셋이 움직인다.
   if(isTik(v)){const f=film;deck.cue(f.id,from,(el,on)=>Tik51().make(el,{...f,start:from},{...on,direct:true,paused:!playNow}));visible(deck)}else{deck.cue(v.id,from);showCover(film);LT.pic($('photo'),{...film,thumb:true})}
   $('tap').classList.add('wait');
   const serial=deck.rev,mine=()=>on&&deck.rev===serial;
   const ok=await deck.waitFor(()=>deck.ready,20000,serial);
   if(!mine())return;
   if(!ok){failed();return}
   visible(deck);
   if(saved){
     if(playNow){
       deck.player.mute();
       deck.player.playVideo();
       const playing=await deck.waitFor(()=>[1,2].includes(deck.state)&&deck.duration>0,10000,serial);
       if(!mine())return;
       if(playing&&editing>=0)cut(saved);else{unedit();watch()}
       deck.player.unMute()
     }else{
       // 꺼 두면 불러오기만 하고 멈춰 둔다. 길이를 못 읽으면 고르지 못하므로 잠깐 기다린다.
       await deck.waitFor(()=>deck.duration>0,3000,serial);
       if(!mine())return;
       if(editing>=0&&deck.duration>0)cut(saved);else{unedit();watch()}
     }
   }else if(playNow)deck.player.playVideo();
 }
 // 틱톡: 제목과 그림은 서버에 묻는다. 긴 주소는 기다리지 않고 틀고, 짧은 주소는 영상 번호를 알아야 틀 수 있어 먼저 기다린다.
 async function tikReady(f){
   if(f.media)return true;
   const T5=Tik51(),short=!f.videoId;
   f.asking=T5.ask(f.url).then(got=>{T5.dress(f,got.meta);if(film===f&&draft)draft={...draft,id:f.id};return got},()=>null);
   if(!short)return true;
   $('screen').classList.add('blank');deck.remove();tell('tt_finding');await f.asking;
   if(!on||film!==f)return false;
   tell('');if(f.videoId)return true;
   film=null;watch();tell('tt_short');aim();return false
 }
 // 담기 전에 영상 정보를 잠깐 기다린다(4.1 과 같은 3.5초). 못 받으면 주소와 번호만으로 담는다.
 const tikWait=async f=>{if(isTik(f)&&f.asking)await Promise.race([f.asking,new Promise(r=>setTimeout(r,3500))])};
 const extra=f=>isTik(f)?Tik51().fields(f):{};
 // 틀 수 없는 영상: 고른 순간과 쓰던 글은 그대로 두고 주소만 바꾸게 한다.
 function failed(){
   const tik=isTik(film)?deck.error==='tiktok-gone'?'lost':'tiktok-blocked':'',late=!tik&&!deck.error,out=deck.error==='YouTube 101'||deck.error==='YouTube 150',videoTitle=title(),was=film;
   if(editing>=0)unedit();
   resetCut();deck.remove();
   film=out?{...was,out:true,videoTitle}:null;
   watch();tell(tik||(out?'out':late?'late':'lost'));if(tik)$('original').href=was.url;updateComposePlay();
   if(out&&!videoTitle){const f=film;ask(f.id).then(t=>{f.videoTitle=t})}
   if(out)showCover(film);else{$('screen').classList.add('blank');$('cover').hidden=true}
   aim()
 }
 setInterval(()=>{
   updateComposePlay();
   if(!on||!film||film.out||after)return;       // 느낌을 적는 동안에는 영상이 멎어도 쓰던 글을 두고 기다린다
   if(deck.error==='autoplay')deck.error=null;
   else if(deck.error){failed();return}
   if(!$('detail').hidden)return;
   if(deck.state===1)spots.set(film.id,deck.time);
   // #3379: 바로 재생을 꺼 두면 재생하지 않아도 [이 부분만] · [영상 전체]를 고를 수 있다.
   $('tap').disabled=saving||!deck.ready||!(deck.duration>0)||(playNow&&![1,2].includes(deck.state));$('tap').classList.toggle('wait',$('tap').disabled&&!saving);
   $('whole').disabled=saving||pressing||!deck.ready||!(deck.duration>0||title()||isTik(film))
 },120);

 function cut(m){restoreCut(m);$('stackRow').hidden=true}
 // 쌓인 것을 다시 눌러 고친다.
 function edit(i){
   if(saving)return;
   const m=stack[i];
   if(editing<0){const v=stamp.get();aside={memo:v.memo,ticks:v.ticks,feel:capK,word:capW,at:recAt,who:recWho}}
   editing=i;stamp.set(m.memo,m.ticks);capK=Feel51.mood(m);capW=Feel51.word(m);recAt=m.at&&!isToday(m.at)?m.at:0;recWho=m.people||null;capDraw();
   if(m.whole){draft={...m,duration:m.end};showCut(capFeelOf(m));$('stackRow').hidden=true}
   else if(film&&!film.out&&deck.id===m.id&&deck.ready&&deck.duration>0)cut(m);
   else{$('address').value=link(m);load(m)}
 }
 // 놀이에서 온 담기는 그 글이 놀이의 한마디가 되고, 트리에서는 순간에 붙는 메모가 된다.
 function words(){
   const v=stamp.get(),text=give?$('memo').value.trim():v.memo,clip=(v,most)=>Array.from(v).slice(0,most).join('');
   return give?{note:clip(text.replace(/\s+/g,' '),500),memo:'',shape:''}:{memo:clip(text,2000),ticks:v.ticks,shape:Feel51.shapeOf(capK),feel:capW,...recOf()}
 }
 async function keep(m,to=held()){
   if(saving)return false;
   if(editing<0&&(into(to)?.moments.length||stack.length)>=MOST){LT.toast(T('thisTreeIsFull'));return false}
   saving=true;
   try{
     if(editing>=0){
       const n=editing;m={...stack[n],...m};
       if(target.key)await account.change(target.key,m.momentKey,{memo:m.memo,ticks:m.ticks||[],shape:m.shape,feel:m.feel||'',start:m.start,hit:m.hit,end:m.end,...(m.at?{at:m.at}:{}),...(m.people?{people:m.people}:{})}).then(Store.load);
       else Store.edit(base||{},d=>{d.moments=d.moments.map(x=>x.momentKey===m.momentKey?m:x)});
       if(to.visit!==visit)return false;
       recHere(m.momentKey);stack[n]=m
     }else{
       // 담기는 됐는데 목록을 읽다 끊겼을 수 있다: 같은 순간을 두 번 담지 않는다.
       const slip=x=>[x.id,x.start,x.hit,x.end,!!x.whole,x.note||'',x.memo||'',x.shape||'',x.feel||'',JSON.stringify(x.ticks||[])].join('\u0001');
       const was=tried&&sameTree(tried.to,to)?tried:null,lost=was&&slip(was.m)===slip(m)?was:null;
       const stamp=lost?.stamp||pressKey();
       m={...m,momentKey:lost?.m.momentKey||newKey()};
       if(give){const f=give;give=null;f(m);LT.leave();return false}
       if(!base||base.key){
         if(Store.nick){
           let key='';
           if(lost)await Store.load();
           const had=lost&&Store.trees.find(t=>t.moments.some(x=>x.momentKey===m.momentKey));
           if(had){key=had.key;await account.change(had.key,m.momentKey,{memo:m.memo,ticks:m.ticks||[],shape:m.shape,feel:m.feel||'',start:m.start,hit:m.hit,end:m.end,...(m.at?{at:m.at}:{}),...(m.people?{people:m.people}:{})}).then(Store.load)}
           else{tried={m,to,stamp};key=await putLater(to,m,stamp)}
           if(to.visit!==visit)return false;
           target={key};tried=null
         }
         else{const d=Store.draft();Store.setDraft({skin:'',...d,name:to.name||T('nameless'),moments:[...(d?.moments||[]),m]})}
       }
       else Store.edit(base,d=>{d.moments=[...d.moments,m]});
       recHere(m.momentKey);stack.push(m);recWho=null
     }
     if(m.memo&&target.key){try{const L=Look||await lookNow();L.done({t:{key:target.key,mine:true},m})}catch{}}      // 담은 순간에 고른 모양(없으면 지난번 모양)을 남긴다
     return true
   }catch(err){
     if(['member_write_restricted','account_suspended'].includes(String(err?.code||'')))return false;
     // 담지 못해도 고른 구간과 느낌, 쓰던 글은 그대로다. 같은 단추를 다시 누르면 된다.
     LT.toast(T(String(err.message)==='401'?'pleaseLogInAgain':String(err.message)==='503'?'saveUnsure':'pleaseTryAgain'));
     return false
   }finally{if(to.visit===visit)saving=false}
 }
 // 통째로: 바로 북마크. 영상은 그대로 흐른다.
 async function bookmark(to=held()){
   if(!film||saving||pressing)return;
   if([...(into(to)?.moments||[]),...stack].some(m=>m.whole&&sameFilm(m,film))){LT.toast(T('alreadySaved'));return}
   const f=film;if(isTik(f)){$('whole').disabled=true;pressing=true;await tikWait(f);if(to.visit===visit)pressing=false;if(!here(to)||film!==f||saving)return}
   const end=!film.out&&finiteVideo(deck)?hundredth(deck.duration):0;
   const made={...extra(film),id:film.id,vertical:film.vertical,start:0,hit:0,end,whole:true,out:!!film.out,note:'',memo:'',shape:'',videoTitle:film.out?film.videoTitle:title(),...recOf()};
   $('whole').disabled=true;const spot=$('whole').getBoundingClientRect();
   const ok=await keep(made,to);
   if(!here(to))return;
   paint();if(film?.out)$('whole').disabled=false;
   if(ok){saidSaved();bloom((base?.moments.length||0)+stack.length,spot);askFeel()}
 }
 // 보낸 뒤에 고친 글과 느낌을 앞선 응답이 비우지 않도록, 응답을 기다리는 동안만 잠근다.
 function holdDetail(busy){
   $('save').disabled=busy;
   $('detail').inert=busy;
   $('memo').readOnly=busy;
   $('person').readOnly=busy
 }
 async function save(to=held()){
   if(!draft||$('detail').hidden||saving||pressing)return false;
   if(after&&!touched()){step();return true}      // 고르지 않았다: 이미 담겨 있으니 저장할 것이 없다
   const {id,vertical,hit,start,end,duration,whole}=draft,was=editing>=0?stack[editing]:null;
   const f=film;
   if(!whole&&(![start,hit,end,duration].every(Number.isFinite)||start<0||start>hit||hit>=end||end>duration||end>360000))return false;
   $('save').disabled=true;
   if(!was&&isTik(f)){pressing=true;await tikWait(f);if(to.visit!==visit)return false;pressing=false;if(!on||film!==f){$('save').disabled=false;return false}}
   const m={...(was?extra(was):extra(f)),id:was?.id||(isTik(f)?f.id:id),vertical:!!vertical,start,hit,end,whole:!!whole,out:!!draft?.out,videoTitle:was?was.videoTitle:title(),note:was?.note||'',...words()};
   const fresh=!was,spot=$('save').getBoundingClientRect();
   holdDetail(true);
   let ok;
   try{ok=await keep(m,to)}
   finally{if(to.visit===visit)holdDetail(false)}
   if(to.visit!==visit)return false;
   if(!on||!ok)return false;
   if(editing>=0)unedit();else wipe();
   watch();flow(m);Reach.put($('tap').disabled?$('close'):$('tap'));
   if(fresh){saidSaved();bloom((base?.moments.length||0)+stack.length,spot)}
   return true
 }
 // 담는 그때 저장된다: 작은 알림 "담겼어요 [보기]". 창은 그대로라 이어서 담을 수 있다.
 let saidAt=0;const saidSaved=()=>{LT.toast(T('gotSaved'),stack.length?[T('viewIt'),done]:null);clearTimeout(saidAt);const t=$('toast'),text=t.textContent;saidAt=setTimeout(()=>{if(t.textContent===text&&!t.matches(':hover,:focus-within'))try{t.hidePopover()}catch{}},2000)};
 // [트리 보기 n] 의 작은 나무: 담을 때마다 잎이 하나씩 붙는다(일곱까지). 닫아도 담긴 것은 그대로라는 것을 글 대신 이 움직임이 말한다.
 const LEAVES=[[13,5.5],[6.6,10.4],[19.4,10.4],[9.2,4.6],[16.8,4.6],[4.4,15],[21.6,15]];
 const tiny=n=>'<svg viewBox="0 0 26 26" aria-hidden="true"><path d="M13 24.500v-10M13 18c-1.600-3.300-3.600-4.700-6-5.600M13 17c1.600-3.300 3.600-4.700 6-5.600" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'+LEAVES.slice(0,n).map(([x,y],i,a)=>'<circle'+(i===a.length-1?' class="newLeaf"':'')+' cx="'+x+'" cy="'+y+'" r="3.300"/>').join('')+'</svg>';
 // 담을 때마다 나무가 자란 만큼(새싹 → 잎 → 꽃봉오리 → 꽃)이 톡 피어 담은 순간으로 날아간다. 서른 번째에는 꽃이 크게 핀다.
 // 움직임은 원본 20261213_Astra_여상트리_2차 story.css 49 · 89~90, deck.js 155 의 시간과 곡선. 영상 위가 아니라 옆의 쓰는 자리에서 튀어 오른다.
 function bloom(n,from){
   const to=$('stacked').lastElementChild,tree=$('doneTree');if(!to||!from||reduced())return;
   const full=n===30,size=full?Math.min(240,$('writer').clientWidth*.6):64,g=makeNode('div','punch');g.innerHTML=Cheer.bud(n);g.style.cssText='width:'+size+'px;height:'+size+'px;margin:'+-size/2+'px 0 0 '+-size/2+'px';const w=$('writer').getBoundingClientRect();
   g.style.left=(full?w.left+w.width/2:from.left+from.width/2)+'px';g.style.top=(full?w.top+w.height/2:from.top+from.height/2)+'px';document.body.append(g);to.classList.add('coming');$('done').classList.remove('got');$('done').classList.add('coming');
   g.animate([{transform:'scale(1.84) rotate(-17deg)',opacity:0},{transform:'scale(.89) rotate(7deg)',opacity:1,offset:.26},{transform:'scale(1.13) rotate(-3deg)',offset:.52},{transform:'none'}],{duration:470});
   setTimeout(()=>{
     const r=tree.getBoundingClientRect(),a=g.getBoundingClientRect();      // 새싹은 [트리 보기] 의 작은 나무로 날아가 붙는다
     g.animate([{translate:'0 0',scale:1},{translate:r.left+r.width/2-a.left-a.width/2+'px '+(r.top+r.height/2-a.top-a.height/2)+'px',scale:full?.16:.5,opacity:1,offset:.9},{translate:r.left+r.width/2-a.left-a.width/2+'px '+(r.top+r.height/2-a.top-a.height/2)+'px',scale:full?.14:.4,opacity:0}],{duration:460,easing:'cubic-bezier(.3,.1,.3,1)',fill:'forwards'}).onfinish=()=>{g.remove();to.classList.replace('coming','grown');$('done').classList.replace('coming','got')}
   },full?1500:660)
 }
 // 담은 자리에서 이어 흐른다. 처음으로 돌아가지 않는다.
 function flow(m){
   if(!film||film.out||!deck.ready)return;
   if(m&&!m.whole&&deck.id===m.id&&(deck.time<m.hit||deck.time>m.end+1))deck.player.seekTo(m.hit,true);
   if(playNow)deck.player.playVideo()
 }
 // 구간을 고르던 중이면 한 걸음 뒤로. 쓰던 글은 남긴다.
 function step(){
   if($('detail').hidden)return false;
   if(saving||pressing)return true;
   if(after&&touched()){void save();return true}      // 담은 뒤 적던 느낌과 글은 남기고 물러난다
   if(editing>=0)unedit();
   watch();flow();Reach.put($('tap').disabled?$('close'):$('tap'));return true
 }
 function done(){
   if(saving||!stack.length)return;
   if(after&&touched()){void save().then(ok=>{if(ok)done()});return}
   const at=stack.at(-1).momentKey;
   if(target.key){
     const play=playNow&&!autoOff();
     LT.leave('/tree?t='+target.key,{at,play,mute:play&&composeMuted(),kept:play})
   }else LT.leave(base?.made?'/result':'/new',{at})
 }

 const tiles=()=>{const two=$('two11'),vid=c=>'<i class="v" style="--c:'+c+'"></i>',C=['#ffd86b','#ff9db8','#b9a8ff','#7fe0c8','#8fb8ff'],art=(html,k)=>{const s=makeNode('span','art11 '+k);s.setAttribute('aria-hidden','true');s.innerHTML=html;return s},put=(b,pic,name,say)=>{b.type='button';b.classList.add('tile11');b.replaceChildren(pic,makeNode('b','',T(name)),makeNode('small','',T(say)))},ch=makeNode('button');ch.id='chanGo';
  put($('listGo'),art('<span class="list">'+C.slice(0,4).map(vid).join('')+'</span><em>→</em><img src="/v51/limone/list-tree.webp" alt="">','a1'),'cp_list','cp_listSay');
  put($('bringAdd'),art('<span class="pile">'+[...C,...C.slice(0,3)].map(vid).join('')+'</span><em>→</em><span class="dirs"><i style="--c:#ffd86b"></i><i style="--c:#ff9db8"></i><i style="--c:#8fb8ff"></i></span>','a2'),'cp_bring','cp_bringSay');
  put(ch,art('<span class="chan11"></span><em>→</em><span class="wall11">'+[C[1],C[0],C[4],C[3],C[2],C[1]].map((c,i)=>'<i class="v'+(i?'':' new')+'" style="--c:'+c+'"></i>').join('')+'</span>','a3'),'ch_whole','ch_wholeSay');two.prepend(ch);
  // 공연에서 골라 담기: 다가가기의 고르기로 가서, 고른 공연을 한 번에. 트리에서 연 담기 창이면 그 트리로
  const sh=makeNode('button');sh.id='showGo';sh.onclick=()=>{try{sessionStorage.setItem('lt72.vipFrom',location.pathname+location.search)}catch{}location.assign('/v51/vip/?list=1&pick=1'+(target?.key?'&to='+encodeURIComponent(target.key):''))};
  put(sh,art('<span class="list"><i class="tk11"></i><i class="tk11"></i><i class="tk11"></i></span><em>→</em><img src="/v51/limone/list-tree.webp" alt="">','a4'),'cp_show','cp_showSay');two.prepend(sh);$('startNow').textContent=T('cp_from');
  // 채널 주소를 붙이거나 [채널 통째로]를 누르면 내 채널로 잇는다(channel.js)
  void import('/v51/channel.js').then(m=>m.composer(()=>{if(on)shut()}),()=>{})};tiles();
 $('tap').onclick=e=>{
   if(!film||film.out)return;
   const keyed=e.detail===0&&document.activeElement===$('tap');
   pickMoment(false);
   if($('detail').hidden)return;
   $('stackRow').hidden=true;
   if(keyed&&!$('cut').hidden)Reach.put($('startHandle'))
 };
 $('whole').onclick=()=>bookmark();
 $('save').onclick=()=>save();
 $('undo').onclick=step;
 $('done').onclick=done;
 if($('composePlay'))$('composePlay').onclick=()=>{if(!film||film.out||!deck.ready)return;if(deck.state===1)deck.player.pauseVideo();else deck.player.playVideo();setTimeout(updateComposePlay,60)};
 // #3379: 바로 재생 켜고 끄기 — 지금 보던 영상에도 바로 적용하고 기기에 기억한다.
 if($('autoPlay51'))$('autoPlay51').onclick=()=>{playNow=!playNow;storeLocal('composePlay',playNow?'1':'0');paintPlayNow();if(!film||film.out||!deck.ready)return;if(playNow)deck.player.playVideo();else deck.player.pauseVideo();setTimeout(updateComposePlay,60)};
 $('close').onclick=async()=>{
   if(!$('detail').hidden&&(saving||pressing))return;
   if(after&&touched()&&!await save())return;
   LT.leave()
 };
 $('address').oninput=e=>{if(wrongSaid){wrongSaid=false;tell('')}load();if(e?.inputType==='insertFromPaste'&&(give||tube($('address').value)))wrongLink()};
$('address').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229){e.preventDefault();load();if(!$('address').value.trim()&&!give){wrongSaid=true;tell('site')}else wrongLink()}};      // 빈 칸에서 Enter 를 눌러도 같은 안내(12판)
 $('memo').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&!document.documentElement.classList.contains('capType')){e.preventDefault();save()}};
 $('person').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();aim()}};
 // 유튜브에서 찾다가 돌아오면 주소 칸이 기다린다.
 let searching=false;
 for(const id of ['findVideo','findTok'])if($(id))$(id).onclick=()=>{searching=true};
 const home=()=>{if(searching&&!document.hidden&&document.hasFocus()){searching=false;aim()}};
 window.addEventListener('focus',home);document.addEventListener('visibilitychange',home);
 // 끌어다 놓은 주소: 고치던 중이면 받지 않는다(겉의 busyDrop)
 const busy=()=>saving||pressing||on&&(!$('detail').hidden||editing>=0||!!$('address').value.trim()&&!wrongSaid&&!read($('address').value.trim()));
 return {open,shut,step,busy,take(url){$('address').value=url;load();wrongLink()},get give(){return !!give},get on(){return on},get saving(){return saving}}
}

// 자리 잡기(디자인 v7.12 compose/glue.js 의 layout). 5 의 것과 이름이 같아 뒤에 실리는 이것이 쓰인다.
// 링크를 넣기 전에는 가운데에 링크 칸을 크게 둔다. 넣은 뒤에는 왼쪽(폰은 위) 영상, 오른쪽(폰은 아래) 고르는 칸.
function layout(){
 if(mode!=='write')return;
 // 폰에서 메모를 쓰는 동안: 자판 위로 보이는 만큼만 쓴다(영상 200px 은 늘 보인다)
 const typing=document.documentElement.classList.contains('capType'),vv=window.visualViewport,cs=$('composer').style,ss=$('scene').style;
 if(typing){const h=Math.round(vv?vv.height:innerHeight);cs.top=Math.round(vv?vv.offsetTop:0)+'px';cs.bottom='auto';cs.height=ss.height=h+'px'}else if(ss.height){cs.top=cs.bottom=cs.height=ss.height=''}
 const W=$('scene').clientWidth,H=$('scene').clientHeight;
 const phone=typing||W<=innerHeight,land=!phone&&innerHeight<=550;
 const empty=$('screen').classList.contains('blank')&&!$('inputs').hidden;$('composer').classList.toggle('empty',empty);
 if(empty){const w=phone?W*.94:Math.min(W*.82,1040),h=phone?H*.9:Math.min(H*.8,620);box($('screen'),(W-w)/2,(H-h)/2,w,h);box($('writer'),(W-w)/2,(H-h)/2,w,h);return}
 const side=sideCol(phone&&!typing&&W<=760&&!!$('screen').dataset.tall&&!$('detail').hidden&&W>=330);
 if(typing){const vh=Math.max(200,Math.min(W*.5625,H-190));box($('screen'),0,0,W,vh);box($('writer'),W*.03,vh+4,W*.94,Math.max(120,H-vh-6));return}
 if(phone){
   // 쓰는 칸이 먼저 제 높이를 갖고, 세로 영상은 남는 높이에 맞춰 작아진다: [이 부분만] · [영상 전체] · [담기] 가 늘 화면 안에 있다.
   const row=$('stackRow'),need=Math.max($('inputs').offsetHeight,$('detail').offsetHeight)+row.offsetHeight+(parseFloat(getComputedStyle(row).marginTop)||0);
   const up=$('screen').dataset.tall&&H>=600,vh=up?Math.max(356,Math.min(innerHeight*.705,H-need-14)):Math.max(200,W*.5625),sw=up?vh*9/16:W;
   if(side){box($('screen'),W*.03,0,sw,vh);box(side,W*.03+sw+10,0,W*.94-sw-10,vh)}else
   box($('screen'),(W-sw)/2,0,sw,vh);
   box($('writer'),W*.045,vh+5,W*.91,Math.max(180,H-vh-8))
 }else{
   const wide=land?Math.min(W*.61,H*1.75):W*.637;
   const vw=Math.max(200,Math.min(wide,H*1.71));
   const up=$('screen').dataset.tall&&H>=370,vh=up?Math.min(H*.94,860):land?H:Math.max(200,vw*9/16),sw=up?vh*9/16:vw;
   const gap=land?0:W*.023;
   const x=land?(wide-sw)/2:gap+(wide-sw)/2;
   box($('screen'),Math.max(0,x),Math.max(0,(H-vh)/2),sw,vh);
   const bx=wide+gap+(land?12:W*.013);
   box($('writer'),bx,H*.015,W-bx-(land?14:gap),H*.97)
 }
}
// 폰의 세로 영상: 옆에 남는 자리에 느낌과 날짜를 세운다. 그래야 구간 막대와 메모가 영상에 가리지 않는다
function sideCol(on){
 const c=$('capFeel'),r=$('capRec');let s=$('capSide');if(!s){s=makeNode('div');s.id='capSide';$('scene').append(s)}
 if(on&&c.parentNode!==s)s.append(c,...(r?[r]:[]));else if(!on&&c.parentNode===s){$('capTimes').before(c);if(r)(document.querySelector('#detail>.mkIn')||$('memo')).after(r)}
 s.hidden=!on;return on?s:null
}
globalThis.layout=layout;      // 5 의 재생기(deck.js)가 부르는 이름
for(const k of ['resize','scroll'])window.visualViewport?.addEventListener(k,()=>{if(document.documentElement.classList.contains('capType'))layout()});
// 자판이 올라와 화면이 줄면 쓰던 칸이 보이게 굴린다(아래에 붙어 있는 [담기]에 가리지 않게).
window.addEventListener('resize',()=>{layout();const a=document.activeElement;if(mode==='write'&&a&&$('writer').contains(a)&&a.matches('input,textarea'))requestAnimationFrame(()=>a.scrollIntoView({block:'nearest'}))});
new MutationObserver(()=>layout()).observe($('screen'),{attributes:true,attributeFilter:['class']});
// 쇼츠는 고르는 동안 화면 높이의 7할, 적는 동안에는 쓰는 칸에 자리를 내준다.
new MutationObserver(()=>{layout();stampNow()}).observe($('detail'),{attributes:true,attributeFilter:['hidden']});
// 쓰는 칸의 높이가 바뀌면 폰에서는 영상 높이를 다시 맞춘다.
for(const id of ['inputs','detail','stackRow'])new ResizeObserver(()=>{if(mode==='write'&&$('scene').clientWidth<=innerHeight)layout()}).observe($(id));
