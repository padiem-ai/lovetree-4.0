// 디자인 v7.12 의 limone/rounds.js 에서: 세계 첫눈 · 취향 월드컵 · 추억 역주행의 해 고르기 · 취향 닮은 러비 찾기.
// 장면은 scene.js, 창과 재생기는 arcade.js(k) 의 것을 쓴다. 나라와 수는 서버에 진짜로 있는 것만 쓴다.
import {esc} from '/v5/limone/views/kit.js';
import {landOptions} from './world.js';
import {PW} from './play-words.js';
import {keeper,mood} from './pals51.js';
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const mixed=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
// 고른 나라. '내 나라 보이기' 동의를 켠 사람의 것만 계정에 남기고(sent), 그 밖에는 이 창을 닫을 때까지 이 화면에만 둔다.
const land={code:'',sent:false};
async function myLand(){
 land.sent=false;if(!Store.nick)return;
 try{if(await account.countryConsent()!==true)return;land.sent=true;const c=String(await account.myCountry()||'').toUpperCase();if(c)land.code=c}catch{}
}
export function rounds(k){
 const {$,$$,stage}=k;
 const acts=list=>list.map(([t,,main],i)=>'<button data-do="'+i+'"'+(main?' class="main"':'')+'>'+esc(t)+'</button>').join('');
 // 장면 하나 + 단추들
 function show(r,m,o,list=[]){
  const on=list.filter(Boolean),sc=stage(r,{m,at:0,...o,answers:acts(on)});$$('.answers [data-do]').forEach((b,i)=>b.onclick=()=>on[i][1](b));k.autoGuide(r.id,r);return sc
 }
 const alive=()=>{const n=k.mark;return ()=>k.mark===n},feel=(r,kind)=>mood($('.guide .lemon'),keeper(r.id).idx,kind);

 // ---------- 세계 첫눈: 같은 영상에서 반한 그 초(11판 80-3) ----------
 // 누르면 서버가 센 내 초와 세계 최다 초를 그 자리에서 견준다. 나라는 공개에 동의한 사람만 보내고, 지도에는 진짜 누른 수만 찍는다.
 function first(r){
  const m=r.rows[0]={...r.rows[0]};r.rows=[m];let serverLands=[];r.skip=()=>k.allMissed(r)?k.next?.(r):wait();if(!Store.nick)land.code='';
  const pin=()=>{r.data={lands:r.sec!=null&&land.code?[[land.code,1]]:[],mine:land.code}};pin();
  function wait(){
   show(r,m,{say:m.note,tail:land.code?'':'<select class="lands" aria-label="'+esc(T('country'))+'">'+landOptions('')+'</select>'},[[T('countryMap'),()=>Arcade.open('faces')],[T('iFell2'),press,true]]);$('.answers')?.classList.add('here');
   const pick=$('.after .lands');if(pick)pick.onchange=()=>{land.code=pick.value;if(land.sent&&land.code)account.saveMyCountry(land.code.toLowerCase()).catch(()=>LT.toast(T('pleaseTryAgain')))};
   const live=alive();k.hook={end(){if(live())k.film?.play(m)}}
  }
  function press(b){
   if(b.disabled)return;
   const film=k.film,t=film?.time;if(!film?.ready||!t||t<m.start-.5)return;
   const keyed=b.matches(':focus-visible'),mark=k.mark;
   const at=Math.min(m.end,Math.max(m.start,t));
   b.disabled=true;k.hook=null;
   const holder=b.getRootNode&&b.getRootNode();
   // #3213 80-3: 11판처럼 누른 그 자리에서 내 초와 세계 최다 초를 서버가 센 수로 견준다. 동의한 나라만 함께 보낸다.
   void account.taps(m.id,{sec:at,visitor:Arcade.visitor(),...(land.sent&&land.code?{land:land.code}:{})}).then(got=>{
    if(k.mark!==mark||k.now!==r)return;
    r.sec=at;film.pause();feel(r,'joy');
    const top=Number.isFinite(got?.top)?got.top:Math.round(at),most=Number.isFinite(got?.most)?got.most:0,n=Number(got?.n)||1,alone=n<2;
    const result=alone?T('firstToFall'):T('myWorldTop',{a:clock(at),b:clock(top)});
    const mine={...m,momentKey:newKey(),start:Math.max(0,at-4),hit:at,end:at+4};
    serverLands=got?.lands?got.lands.map(x=>Array.isArray(x)?[...x]:x):[];const landRows=serverLands.map(x=>Array.isArray(x)?[...x]:x),at2=land.code?landRows.find(x=>Array.isArray(x)&&x[0]===land.code):null;
    if(land.code&&!at2)landRows.push([land.code,1,0]);      // 고른 나라는 보내지 않았어도 이 화면에는 내 빛 하나로 보인다
    r.data={lands:landRows,n,top,most,...(land.sent&&land.code?{mine:land.code}:{})};
    show(r,{...mine,momentKey:'again'+at},{say:m.note},[[T('onceMore'),()=>{r.sec=null;pin();wait()}],[T('results2'),()=>{r.data={...r.data,lands:serverLands};k.finish({...r,rows:[mine]},result,0)},true]]);
    const active=holder&&holder.activeElement;if(keyed&&(!active||active===b||!active.isConnected||active===document.body))$('.answers .main')?.focus({preventScroll:true});
    r.sc.set({say:'<div class="sc-two">'+(alone?'<b><small>'+esc(T('mySecond'))+'</small>'+clock(at)+'</b><strong>'+esc(T('first2'))+'<br>'+esc(T('toFall'))+'</strong>':'<b><small>'+esc(T('mySecond'))+'</small>'+clock(at)+'</b><b class="top"><small>'+esc(T('worldTop',most))+'</small>'+clock(top)+'</b>')+'</div>'});
   },()=>{if(k.mark===mark&&k.now===r){b.disabled=false;LT.toast(T('pleaseTryAgain'))}});
  }
  wait();void myLand().then(()=>{if(k.now===r&&r.sec==null&&land.code&&$('.after .lands')){$('.after .lands').remove();pin();r.sc?.set({data:r.data})}})
 }

 // ---------- 취향 월드컵: 둘씩 붙여 고른다 ----------
 // 보낸 트리의 번호는 순위순이다. 편 자료를 다시 받은 뒤에도 같은 장면끼리 붙여야 한다.
 function cupDraw(r,n){
  const {moments,play}=r.incoming||{}, {order,wins}=play?.data||{};
  if(!Array.isArray(moments)||moments.length!==n||!Array.isArray(order)||order.length!==n)return null;
  if(new Set(order).size!==n||order.some(i=>!Number.isInteger(i)||i<0||i>=n))return null;
  // 직접 고른 장면은 순위순 그대로라 같은 영상의 시작 시각이 겹쳐도 자리가 다르다.
  const copied=r.custom||r.pack?.byHand;
  const at=moments.map((m,i)=>r.rows.findIndex((row,j)=>(!copied||i===j)&&m&&row.id===m.id&&Math.abs(row.start-m.start)<1));
  if(at.includes(-1)||new Set(at).size!==n)return null;
  // 옛 링크에 대진만 있으면 차례만 복원한다. 실제로 겨룬 둘 중 하나씩 올라갔을 때만 견준다.
  const draw={order:order.map(i=>at[i])};
  if(!Array.isArray(wins)||wins.length!==Math.log2(n))return draw;
  let prev=order;
  for(const list of wins){
   if(!Array.isArray(list)||list.length!==prev.length/2||list.some((x,j)=>x!==prev[2*j]&&x!==prev[2*j+1]))return draw;
   prev=list;
  }
  draw.four=wins.find(list=>list.length===Math.min(4,n/2)).map(i=>at[i]);
  return draw
 }
 // 예전에는 세 장을 담아도 앞 두 장으로 결승을 치렀다. 그때의 대진과 승자가 남은 판만 다시 연다.
 function savedFinal(src,count){
  if(count<2||count>3||src?.play?.id!=='cup'||!src.play.custom||src.moments.length!==count)return null;
  const {order,wins}=src.play.data||{};
  if(!Array.isArray(order)||order.length!==2||!order.includes(0)||!order.includes(1))return null;
  if(!Array.isArray(wins)||wins.length!==1||!Array.isArray(wins[0])||wins[0].length!==1||!order.includes(wins[0][0]))return null;
  return {order:order.slice()}
 }
 function cup(r,src){
  if(!r.rows?.length)return LT.toast(T('noSavedMoments'));
  const final=savedFinal(src,r.rows.length);
  if(r.rows.length<4&&!final)return LT.toast(Lang.now==='ko'?PW('cupNeed'):T('rm_cupSize',r.rows.length));
  const n=2**Math.floor(Math.log2(Math.min(16,r.rows.length)));
  r.rows=r.rows.slice(0,n);
  const given=r.incoming?(final||cupDraw(r,n)):null,indices=Array.from(r.rows.keys());
  const order=given?.order||(r.pack?indices:mixed(indices));
  const name=i=>r.rows[i].note||r.rows[i].videoTitle||clock(r.rows[i].hit);
  r.data={order,wins:[]};r.skip=()=>k.allMissed(r)?k.next?.(r):match(playing?0:1,true);let lv=0,pair=0,round=order.slice(),playing=0;
  function match(play,again=false){
   if(pair*2+1>=round.length)return;      // 우승이 정해진 뒤에 늦게 누른 [다시 비교]
   playing=play;const two=[round[pair*2],round[pair*2+1]],i=two[play];
   const year=given?null:r.rows[i].y||r.rows[i].year;
   if(again)r.rows[i]={...r.rows[i],momentKey:newKey()};
   stage(r,{m:r.rows[i],at:i,fixed:true,label:round.length===2?T('final'):T('roundOf',round.length)+' '+(pair+1)+' / '+round.length/2+(year?' · '+T('yearN',year):''),say:name(i),answers:two.map((x,j)=>'<button class="rival'+(j===play?' on':'')+'" data-pick="'+j+'">'+k.photo(r.rows[x])+'<b>'+esc(name(x))+'</b></button>').join('<em>VS</em>')});
   if(!r.pack)k.autoGuide(r.id,r);
   const live=alive();k.hook={end(){if(live()&&!play)match(1)}};
   // 대진표의 두 얼굴을 눌러도 같은 뜻이다. 지금 겨루지 않는 얼굴은 흐리다.
   r.choose=i=>{const j=two.indexOf(i);if(j>=0)win(j)};
   $$('.answers [data-pick]').forEach((b,j)=>b.onclick=()=>win(j));
   // [다시 비교]: 지금 두 장면을 같은 재생기로 처음부터 다시(왼쪽 → 오른쪽)
   const ag=document.createElement('button');ag.className='chip cupAgain';ag.type='button';ag.textContent=T('compareAgain');ag.onclick=()=>match(0,true);$('.answers')?.after(ag);
   // #3021: 사람들이 만든 월드컵으로 가는 길은 편이 아닌 판에만 있다.
   if(!r.pack&&(!r.custom||Lang.now!=='ko'||readLocal('more')==='1')&&typeof CupUi!=='undefined'){
    for(const [id,key,go] of [['cupOpenList','cupBrowseTitle',()=>CupUi.openList()],['cupOpenMake','cupCreate',()=>CupUi.openCreate()]]){
     const b=document.createElement('button');
     b.type='button';b.id=id;b.className='chip cupAgain';b.textContent=T(key);b.onclick=go;
     $('.after').append(b)
    }
   }
   // [다시 비교]까지 놓은 뒤의 높이로 대진표를 그린다. 같은 높이로 돌아오면 크기 관찰만으로는 잡히지 않는다.
   r.sc.set({live:two});
   const win=j=>{
    (r.data.wins[lv]??=[]).push(two[j]);k.blip(j?700:560);feel(r,'joy');
    if(++pair*2>=round.length){round=r.data.wins[lv++];pair=0;if(round.length<2)return done()}
    match(0)
   }
  }
  // 결과는 고른 차례대로: 우승부터
  function done(){
   const {wins}=r.data,rank=[];for(const list of [...[...wins].reverse(),order])for(const i of list)if(!rank.includes(i))rank.push(i);
   const to=i=>rank.indexOf(i);
   const other=given?.four;
   const four=other&&wins.find(list=>list.length===other.length);
   const nSame=four?.filter(i=>other.includes(i)).length;
   const result=nSame!=null&&Lang.now==='ko'
    ?PW(r.pack?'cupSame':'cupTypes',{n:nSame})
    :T(r.pack?'pk_myWin':'myType',{x:name(rank[0])});
   k.finish({...r,compared:nSame!=null&&Lang.now==='ko',rows:rank.map(i=>r.rows[i]),
    data:{order:order.map(to),wins:wins.map(a=>a.map(to))}},result.slice(0,60),0)
  }
  match(0)
 }

 // ---------- 추억 역주행: 해가 늦은 순간부터 거슬러 내려간다. 해가 빠진 내 순간이 있으면 먼저 고른다 ----------
 function past(r){
  const go=()=>{r.rows=[...r.rows].sort((a,b)=>(b.year||0)-(a.year||0));r.at=0;k.renderRound(r)};
  if(!r.rows.some(m=>!m.year))return go();
  const years=[];for(let y=k.yearNow();y>=1950;y-=1)years.push(y);
  k.pop('<h2 id="dialogTitle">'+esc(Arcade.name(r.id))+'</h2><div class="yearRows">'+r.rows.map((m,i)=>'<div class="yearRow">'+k.photo(m)+'<span>'+esc(m.note||m.videoTitle||clock(m.hit||m.start))+'</span><select class="years" data-y="'+i+'" aria-label="'+esc(T('year'))+'"><option value="">'+esc(T('year'))+'</option>'+years.map(y=>'<option'+(y===m.year?' selected':'')+'>'+y+'</option>').join('')+'</select></div>').join('')+'</div><div class="answers"><button class="main">'+esc(T('rewind'))+'</button></div>','round');
  $('.answers button').onclick=()=>{const none=$$('[data-y]').find(s=>!s.value);if(none){none.focus();return LT.toast(T('pickAYear'))}$$('[data-y]').forEach((s,i)=>r.rows[i]={...r.rows[i],year:+s.value});go()}
 }
 // ---------- 취향 닮은 러비 찾기 ----------
 // 예시 러비는 두지 않는다. 참여를 켠 러비끼리, 서버가 센 겹침만 보인다(/api/v5/kin).
 async function kin(r){
  if(r.incoming&&r.custom&&r.rows.length)return taps(r);
  r.custom=false;r.rows=[];r.data={met:[]};
  const rest=(say,...list)=>show(r,null,{say},list),setting=[T('kn_trees'),()=>{k.shut();LT.me({focus:'match'})}],again=[T('kn_again'),()=>kin(r),true];
  if(!Store.nick)return rest(T('kn_ask'),[T('logIn'),()=>LT.login(),true]);
  rest(T('kn_wait'));const live=alive();
  let got,minimum;
  try{
   got=await account.kin();
   // 트리를 골라야 할 때만 4.1 안내의 공개 기준을 읽는다.
   if(live()&&got.on&&!got.trees){
    const guide=await import('/v41/first-tree-guide.mjs');
    minimum=guide.DISCOVER_MIN_MOMENTS;
   }
  }catch{
   if(live())rest(T('listLoadFailed'),[T('loadFailedRetry'),()=>kin(r),true]);
   return
  }
  if(!live())return;
  const mine=Store.trees.filter(t=>!t.play&&t.moments.some(m=>!m.out));
  // 처음은 꺼짐이다. 켜면 전에 고른 트리를 쓰고, 고른 것이 없으면 공개한 내 트리로 시작한다(서버가 나만 보기를 뺀다. 트리 고르기에서 바꾼다).
  if(!got.on)return rest(T('kn_ask'),setting,[T('kn_on'),async b=>{
   const here=alive();b.disabled=true;
   try{const old=await account.matchPrefs(),keep=old.treeIds.length?old.treeIds:[...mine].sort((a,b)=>(b.open===true)-(a.open===true)).slice(0,80).map(t=>t.key);if(!(await account.saveMatchPrefs({matchOn:true,treeIds:keep})).matchOn)throw Error('off')}
   catch(e){if(here()&&!k.sanctionErr(e)){b.disabled=false;LT.toast(T('pleaseTryAgain'))}return}
   if(here())kin(r)},true]);
  if(!got.trees){
   const full=mine.filter(t=>t.moments.length>=minimum);let ready;
   if(!full.length)return rest(T('youNeedAPublicTree'),[T('saveMyMoment'),()=>{k.shut();setTimeout(()=>Composer.open(),160)},true]);
   // 공개했지만 아직 고르지 않은 트리가 있으면 고르게 하고, 없으면 하나를 골라 공개한다.
   try{const [old,list]=await Promise.all([account.matchPrefs(),account.matchTrees()]);ready=list.some(t=>t.open&&!old.treeIds.includes(t.id)&&full.some(x=>x.key===t.id))}catch{ready=false}
   if(!live())return;
   return ready?rest(T('kn_pick'),[T('kn_trees'),setting[1],true]):openOne(r,full)
  }
  if(!got.people.length)return rest(T('kn_none'),setting,again);
  // 목록과 함께 첫 러비와 겹친 첫 순간이 위에서 돈다.
  const p0=got.people[0];deal(r,p0);r.opening=null;const m=r.rows[0];      // 규칙 한 줄은 찾는 동안이 아니라 이 장면에 나온다
  show(r,m,{at:0,say:LT.list(T('me')+' '+clock(m.hit),p0.handle+' '+clock(m.theirs)),label:T('peopleN',got.people.length),tail:'<div class="lovees">'+got.people.map((p,i)=>'<button data-p="'+i+'">'+Lovee.avatar(p.handle).outerHTML+'<span><b>'+esc(p.handle)+'</b><small>'+esc(T('overlapN',p.count))+'</small></span></button>').join('')+'</div>'});
  $$('[data-p]').forEach((b,i)=>b.onclick=()=>meet(r,got.people[i]))
 }
 // 겹친 곳은 내 순간으로 튼다. 그사이 지웠으면 그 초의 앞뒤만 튼다.
 function deal(r,p){
  const own=Store.trees.flatMap(t=>t.play?[]:t.moments).filter(m=>!m.out&&!m.whole);
  r.rows=p.moments.map(x=>{const near=own.filter(m=>m.id===x.videoId).sort((a,b)=>Math.abs(a.hit-x.mine)-Math.abs(b.hit-x.mine))[0],m=near&&Math.abs(near.hit-x.mine)<1?near:{id:x.videoId,start:Math.max(0,x.mine-2),end:x.mine+6,whole:false,note:'',videoTitle:'',vertical:false};
   return {...m,hit:x.mine,theirs:x.theirs,momentKey:newKey(),memo:''}});
  r.data={met:r.rows.map(()=>1)}      // 상대 별명은 이 화면에만 있다. 저장되는 값에는 넣지 않는다
 }
 function meet(r,p,i=0){
  if(!i)deal(r,p);
  const n=r.rows.length,m=r.rows[i],next=()=>i<n-1?meet(r,p,i+1):k.finish({...r,custom:true},T('kn_result',{n:p.count}),n-1);
  show(r,m,{at:i,label:p.handle,say:LT.list(T('me')+' '+clock(m.hit),p.handle+' '+clock(m.theirs))},[[T('loveeSpace'),()=>{k.shut();LT.swap('/lovee?n='+encodeURIComponent(p.handle))}],[i<n-1?T('nextMoment'):T('results2'),next,true]]);
  const live=alive();k.hook={end(){if(live()&&i<n-1)next()}}
 }
 // 내 트리가 있는데 공개한 것이 없을 때: 하나를 골라 공개하고 그 트리로 견준다.
 function openOne(r,own){
  let at=0;stage(r,{say:T('youNeedAPublicTree'),tail:'<div class="picker open">'+own.slice(0,12).map((t,i)=>'<button data-tree-at="'+i+'" aria-pressed="'+!i+'">'+k.photo(t.moments.find(m=>!m.out))+'<b>'+esc(t.name)+'</b></button>').join('')+'</div>',answers:'<button class="main" data-open>'+esc(T('openThis'))+'</button>'});
  $$('[data-tree-at]').forEach((b,i)=>b.onclick=()=>{at=i;$$('[data-tree-at]').forEach((x,n)=>x.setAttribute('aria-pressed',String(n===i)))});
  const live=alive();$('[data-open]').onclick=async e=>{const b=e.currentTarget;b.disabled=true;
   try{await account.open(own[at].key,true);const old=await account.matchPrefs();await account.saveMatchPrefs({treeIds:[...new Set([...old.treeIds,own[at].key])].slice(-50)});await Store.load();LT.toast(T('itShowsInExplore'))}
   catch(err){if(live()&&!k.sanctionErr(err)){b.disabled=false;LT.toast(T('pleaseTryAgain'))}return}
   if(live())kin(r)}
 }
 // 받은 놀이: 만든 사람이 멈춘 초를 맞힌다. 앞뒤 3초면 겹친 것.
 function taps(r,i=0){
  if(!i)r.data={met:[]};const m=r.rows[i],n=r.rows.length;show(r,m,{at:i,label:i+1+' / '+n,say:''},[[T('here'),press,true]]);$('.answers').classList.add('here');const live=alive();
  const go=met=>{if(!live())return;k.hook=null;r.data.met[i]=met;r.sc.set({data:{...r.data}});feel(r,met?'joy':'miss');r.sc.set({say:'<p>'+esc(met?T('match'):T('itWas',clock(m.hit)))+'</p>'});$('.answers').classList.remove('here');$('.answers').replaceChildren();
   setTimeout(()=>{if(!live())return;if(i<n-1)taps(r,i+1);else k.finish(r,T('overlapScore',{a:r.data.met.filter(Boolean).length,b:n}),0)},1300)};
  k.hook={end(){go(0)}};
  function press(){const film=k.film,t=film?.time;if(!film?.ready||!t||t<m.start-.5)return;film.pause();go(Math.abs(t-m.hit)<=3?1:0)}
 }
 return {first,cup,past,kin,show}
}
