// 트리 모양 안의 안내 친구(15-1 · 바 공통 1). 확정 디자인 v7.12 의 palguide.js 를 그대로 옮겼다. 트리 화면을 처음 열 때 받는다(guide.js).
//   모양마다 다른 친구가 서서 [날 눌러 봐!]를 말하고, 누르면 한 줄씩 말하며 그 단추를 반짝인다. 처음 한 번은 순서 바꾸기와 메모를 시범으로 보인다. 시범은 그림만 움직이고 진짜 차례와 메모는 바뀌지 않는다.
//   디자인과 다른 것: 5.1 에 없는 기능(⤢ · 바늘 끌기 · 한눈에 보기 …)을 말하는 줄은 뺐다 · 재생기가 모양 안에 있으면 숨는다 · [아래에서 쉬기]를 누르면 구석의 친구도 함께 쉰다.
await new Promise((ok)=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/v51/pal.css';l.onload=l.onerror=ok;document.head.append(l)});
const { el } = LT;
export const Pal=(()=>{
 // ---------- 쏟아지는 것들(24×24, c 색 · d 둘째 색) ----------
 const ray=(n,f)=>Array.from({length:n},(_,i)=>f(i*360/n)).join('');
 const DROP={
  heart:c=>'<path fill="'+c+'" d="M12 20.500C5 15.600 2.500 12 2.500 8.400A4.900 4.900 0 0 1 12 6.600a4.900 4.900 0 0 1 9.500 1.800c0 3.600-2.500 7.200-9.500 12.100Z"/><path d="M6 8.600c0-1.500 1-2.500 2.300-2.600" stroke="#fff" stroke-width="1.700" stroke-linecap="round" fill="none" opacity=".8"/>',
  star:c=>'<path fill="'+c+'" stroke="'+c+'" stroke-width="2.400" stroke-linejoin="round" d="m12 3.500 2.500 5.400 5.900.7-4.400 4 1.200 5.900-5.200-3-5.200 3 1.200-5.900-4.400-4 5.900-.7Z"/>',
  spark:c=>'<path fill="'+c+'" d="M12 1Q13.200 10.800 23 12 13.200 13.200 12 23 10.800 13.200 1 12 10.800 10.800 12 1Z"/>',
  moon:c=>'<path fill="'+c+'" d="M14.500 2.200a10 10 0 1 0 7.300 13A8.400 8.400 0 0 1 14.500 2.200Z"/>',
  dust:c=>'<circle cx="12" cy="12" r="8" fill="'+c+'" opacity=".35"/><circle cx="12" cy="12" r="4" fill="'+c+'"/>',
  snow:c=>'<g stroke="'+c+'" stroke-width="1.900" stroke-linecap="round" fill="none">'+ray(6,a=>'<path transform="rotate('+a+' 12 12)" d="M12 12V2M12 5.500 9.500 3.600M12 5.500l2.500-1.900"/>')+'</g>',
  gem:(c,d)=>'<path fill="'+c+'" d="M6 3.500h12l4.500 6L12 21.500 1.500 9.500Z"/><path fill="'+d+'" d="M8.500 9.500 12 3.500l3.500 6L12 21.500Z"/><path d="M1.500 9.500h21" stroke="#fff" stroke-width="1" opacity=".7"/>',
  shard:(c,d)=>'<path fill="'+c+'" d="m12 1 6 7-3 13-6 1-4-13Z"/><path fill="'+d+'" d="m12 1 1 9-4 12-4-13Z" opacity=".8"/>',
  petal:c=>'<path fill="'+c+'" d="M12 22C4.500 16.500 3.500 7.500 8.800 2.800L12 5.600l3.200-2.800C20.500 7.500 19.500 16.500 12 22Z"/><path d="M12 19V11" stroke="#fff" stroke-width="1.200" opacity=".55"/>',
  flower:(c,d)=>ray(5,a=>'<ellipse transform="rotate('+a+' 12 12)" cx="12" cy="6.200" rx="4.200" ry="5.200" fill="'+c+'"/>')+'<circle cx="12" cy="12" r="3.200" fill="'+d+'"/>',
  tulip:(c,d)=>'<path d="M12 13v10M12 20c-3 0-5-2-5.500-4.500C9.500 15.500 12 17 12 20Z" stroke="'+d+'" stroke-width="1.800" fill="'+d+'" stroke-linecap="round"/><path fill="'+c+'" d="M5.500 3.500 9 6l3-4 3 4 3.500-2.500C19.500 10 17 14 12 14S4.500 10 5.500 3.500Z"/>',
  lemon:(c,d)=>'<circle cx="12" cy="12" r="10" fill="'+c+'"/><circle cx="12" cy="12" r="8.200" fill="'+d+'"/>'+ray(8,a=>'<path transform="rotate('+a+' 12 12)" d="M12 10.500 10 5.300q2-1.300 4 0Z" fill="'+c+'"/>'),
  leaf:c=>'<path fill="'+c+'" d="M3 21C2.500 9.500 10 3 21 3c.500 11-6 18.500-18 18Z"/><path d="M5 19 15.500 8.500" stroke="#fff" stroke-width="1.400" stroke-linecap="round" opacity=".65"/>',
  note:c=>'<path fill="'+c+'" d="M9 3.500 20 1.500v13.800a3.700 3.300 0 1 1-2.400-3V6.200L11.400 7.400v10.900a3.700 3.300 0 1 1-2.400-3Z"/>',
  clover:c=>ray(4,a=>'<path transform="rotate('+(a+45)+' 12 12)" fill="'+c+'" d="M12 12C8 10 6.500 7 7.800 4.700 9 2.600 11.300 3 12 5c.700-2 3-2.400 4.200-.300C17.500 7 16 10 12 12Z"/>')+'<path d="M12 12q1 5 4 9" stroke="'+c+'" stroke-width="1.800" fill="none" stroke-linecap="round"/>',
  bubble:c=>'<circle cx="12" cy="12" r="9.500" fill="'+c+'" opacity=".3"/><circle cx="12" cy="12" r="9.500" fill="none" stroke="'+c+'" stroke-width="1.700"/><path d="M6.500 10.500a6 6 0 0 1 4-4.300" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none"/>',
  plane:(c,d)=>'<path fill="'+c+'" d="M1.500 11 22.500 2l-6 19.500-5-7Z"/><path fill="'+d+'" d="m22.500 2-11 12.500-.5 6-2.500-6.700Z"/>',
  fly:(c,d)=>'<path fill="'+c+'" d="M11.500 12C8 3 1.500 2.500 2 8c.300 3.300 4 5 9.500 4Zm1 0C16 3 22.500 2.500 22 8c-.300 3.300-4 5-9.500 4Z"/><path fill="'+d+'" d="M11.500 12c-5 .200-7 3-5.500 5.800s5 1.200 5.500-5.800Zm1 0c5 .200 7 3 5.500 5.800s-5 1.200-5.500-5.800Z"/><path d="M12 8v10" stroke="#4a3a33" stroke-width="1.500" stroke-linecap="round"/>',
  candy:(c,d)=>'<path fill="'+d+'" d="M7 12 1.500 7.500v9ZM17 12l5.500-4.500v9Z"/><circle cx="12" cy="12" r="6.200" fill="'+c+'"/><path d="M9 7.500q3 3.500 0 9M13.500 6.500q3.500 5 0 11" stroke="#fff" stroke-width="1.800" fill="none" opacity=".8"/>',
  disc:(c)=>'<circle cx="12" cy="12" r="10.500" fill="#1c1a1f"/><circle cx="12" cy="12" r="7.500" fill="none" stroke="#ffffff30"/><circle cx="12" cy="12" r="4" fill="'+c+'"/><circle cx="12" cy="12" r="1.100" fill="#fff"/>',
  sun:c=>ray(8,a=>'<path transform="rotate('+a+' 12 12)" d="M12 1.500v3" stroke="'+c+'" stroke-width="2.200" stroke-linecap="round"/>')+'<circle cx="12" cy="12" r="5.600" fill="'+c+'"/>',
  book:(c,d)=>'<path fill="'+c+'" d="M4 4.500A2.500 2.500 0 0 1 6.500 2H20v17H6.500A2.500 2.500 0 0 0 4 21.500Z"/><path fill="'+d+'" d="M6.500 19H20v3H6.500a1.500 1.500 0 0 1 0-3Z"/><path d="M9 7h7M9 10.500h5" stroke="#fff" stroke-width="1.500" stroke-linecap="round" opacity=".8"/>',
  film:(c,d)=>'<rect x="2" y="4" width="20" height="16" rx="3" fill="'+c+'"/><rect x="6.500" y="6.500" width="11" height="11" rx="1.500" fill="'+d+'"/><path d="M4.200 7v10M19.800 7v10" stroke="#fff" stroke-width="1.600" stroke-dasharray="1.600 2.400"/>'
 };
 // ---------- 모양마다: 친구 · 쏟아지는 것 · 하는 말 ----------
 // 모양마다: 친구 · 쏟아지는 것 · [시범을 보이는 말, 짚을 곳, 표시]. 말은 사전의 gp_<모양> 에 같은 차례로 있고, 첫 칸에 열쇠가 있는 줄은 말 대신 시범을 보인다.
 const GUIDE={
  blossom:['heart',[['petal','#ffb3c9'],['petal','#ff8fb0'],['flower','#ffc7d7','#ffdf6b'],['petal','#ffe3ec']],[['','.sc-bud',''],['gp_move','.sc-bud',''],['','','']]],
  starry:['sleep',[['moon','#ffe9a8'],['star','#d9ccff'],['dust','#ffd9f0'],['spark','#bfe3ff'],['dust','#fff3c4']],[['','.sc-bud',''],['gp_move','.sc-bud',''],['','','']]],
  love:['glasses',[['leaf','#9bcf5b'],['lemon','#8fc93a','#eaf8c8'],['leaf','#6fae48'],['lemon','#b9dc4f','#f6fbdc']],[['','.node',''],['gp_move','.node',''],['','.variant','']]],
  love1:['laugh',[['sun','#ffb52e'],['spark','#ffd76a'],['star','#ff9f43'],['sun','#ffd23f']],[['','.node',''],['gp_move','.node',''],['','.variant','']]],
  love2:['heart',[['tulip','#ff7fa6','#7fbf6a'],['heart','#ff98be'],['tulip','#ffb3c9','#8fce7a'],['petal','#ffd0de']],[['','.node',''],['gp_move','.node',''],['','.variant','']]],
  bloom:['laugh',[['flower','#ffb48a','#fff1aa'],['flower','#ff9f9d','#ffe28a'],['leaf','#9bd08a'],['flower','#ffe0c2','#ffb15b']],[['','.node',''],['gp_move','.node',''],['','.variant','']]],
  vine:['rewind',[['dust','#ffe6a3'],['spark','#a9bcff'],['leaf','#7f98ff'],['dust','#c9d4ff'],['star','#fff0b8']],[['','.node',''],['gp_move','.node',''],['','.variant','']]],
  list:['phones',[['note','#2fb6a3'],['note','#7bdccb'],['disc','#7bdccb'],['note','#ffc94a']],[['','.thumb',''],['gp_moveRow','.thumb','']]],
  mind:['wave',[['lemon','#ffd21f','#fff7cf'],['heart','#ffcf33'],['star','#ffe04d'],['lemon','#ffe04d','#fffbe0']],[['','.node',''],['gp_move','.node',''],['','','v'],['','.node','m']]],
  index:['heart',[['candy','#ff8fb0','#ffd0de'],['gem','#ff9cc0','#ffd3e3'],['heart','#ff6f96'],['candy','#ffc0d3','#ff8fb0']],[['','.front',''],['','.front',''],['','.turns','']]],
  cells:['glasses',[['clover','#7cc36a'],['clover','#a8d86a'],['bubble','#9fd67a'],['spark','#e3f28a']],[['','.cell',''],['gp_move','.cell',''],['','','']]],
  board:['laugh',[['plane','#ffb454','#ff8f3f'],['plane','#fff1cf','#ffcf7a'],['star','#ff9f43'],['heart','#ffb38a']],[['','.card[data-key]',''],['','[data-tool=memo]',''],['','[data-tool=text]',''],['','[data-tool=paper]',''],['','[data-tool=pin]',''],['','[data-tool=yarn]',''],['','[data-tool=order]',''],['','[data-tool=undo]','']]],
  calendar:['sleep',[['snow','#b9a7f0'],['snow','#d9ccff'],['snow','#a9c8ff'],['dust','#efe6ff']],[['','.pad,.tear',''],['','.top .node','f'],['','.calMonth',''],['','.setLove,.dday','']]],
  lp:['phones',[['disc','#ff8f7a'],['note','#35b8a6'],['disc','#7bdccb'],['note','#ff9f8a']],[['','.lpGo',''],['','.swing',''],['','.lpVol',''],['','.covers',''],['','[data-lp="1"],[data-go="1"]',''],['','.covers',''],['','.lpTone','f']]],
  book:['wave',[['fly','#ffd54a','#ffb52e'],['fly','#ffe9a0','#ffd54a'],['leaf','#c5d97a'],['spark','#ffe04d']],[['','.jacket',''],['','.pbPic,.left .node',''],['','.pbTurn,.turn',''],['','.pbSpines,.books',''],['','.pbPic,.right .node','']]],
  shelf:['glasses',[['book','#8fae6a','#e6eed2'],['book','#c9a26a','#f3e6cf'],['leaf','#a8c96a'],['star','#dfe88a']],[['','.book-slot.is-selected,.obBook',''],['','.book-slot.side-right',''],['','.obGo.next',''],['','.obBack','']]],
  statue:['rewind',[['gem','#7fb2ff','#cfe2ff'],['shard','#a9d0ff','#e2f0ff'],['gem','#9d8bf0','#ddd4ff'],['spark','#cfe2ff']],[['','.scene.active .film',''],['','.scene.active .film',''],['','.stop.active','']]],
  wall:['heart',[['bubble','#ff8fb0'],['bubble','#ffc0d3'],['bubble','#c9a7ff'],['heart','#ffb3c9']],[['','.wtOpen',''],['','.node.selected',''],['','.node.selected',''],['','.wtFlat','f']]],
  path:['laugh',[['heart','#ff98be'],['star','#ffb454'],['dust','#8aceff'],['spark','#c3a3ff'],['leaf','#7fd69a']],[['','.roadOne',''],['','.roadOne',''],['','.roadOne',''],['','.roadFoot','m'],['','.roadFoot','v']]]
 };
 const TAIL=[['#treeSend',''],['#seeBig','s'],['#seeShape','']];
 const word=k=>T(k);      // 이어 붙인 열쇠
 const wordsOf=k=>{const said=word('gp_'+k).split('|');let i=0;return GUIDE[k][2].map(([move,q,f])=>[move?T(move):said[i++],q,f,!!move]).map(told).filter((r,i)=>r[0]&&!(k==='book'&&!i&&document.documentElement.classList.contains('pkOnly')))},tails=()=>T('gp_tail').split('|').map((s,i)=>[s,...TAIL[i]]).map(told).filter(r=>r[0]);
 // 휴대폰의 트리 화면에는 [전체 보기]가 없고 [보기 바꾸기]는 [모양]이다
 const told=r=>!document.documentElement.classList.contains('pkOnly')||typeof r[0]!=='string'?r:[r[0].includes('['+T('fullView')+']')?'':r[0].replaceAll('['+T('shapeSwitch')+']','['+T('pt_shape')+']'),...r.slice(1)];
 // ---------- 자리 ----------
 const THING='.node,.sc-bud,.roadOne,.cell[data-pick],.variant,.zoom,.lpKeys,.deck,.volume,.books,.pbSpines,.pbTurn,.pbPic,.reads,.calMonth,.pad,.tear,.untear,.torn-pile,.film,.live,.turns,.obBook,.obNums,.obBack,.book-slot.is-selected,.wallTune .wtOpen,.wtBox,.roadFoot,.page.front,.why,.word,.thumb,.what b,.wtOpen,.stop,.lpVol,.covers,.lpDiscWrap,.lpCtl,.lpHead,.lpClose,.lpTone,.lpDots,.lpCount,.slip,[data-tool],.calSwap,.setLove,.mapFoot,.mapTop,button:not([class^=pal])';
 // 원래 자리를 내주는 것은 단추를 가릴 때뿐이다. 옮겨 갈 때는 글과 재생기도 피한다.
 const CTL='button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=radio],[role=checkbox],[role=switch],[role=slider],[role=menuitem],[role=option],[data-pick],.book-slot';
 const REST_ITEMS='.roadName,.roadDate,.roadMile,.roadSay,.roadDay,.roadRest,.roadOne em,.roadOne u,.roadFeel,.roadWalk,.page,.what,.card,.leafy .dot,[data-slip],.slot,.lpSlot,.lpSeat,.bkSlot,.bkSeat,.obSlot,.bpSlot,.ltMediaView,.ltMediaPoster,iframe,video,.pbMemo,.pbCap,.pbNext,.pbWhen,.pbFoot,.bkCap,.bkNote,.bkNext,.lbName,.words,.note,.ghost,.scene';
 const OVER='#pkZoom,#pkBar,#pkFilm,#see,#seeStage,#seeSlot,#seg,#seeFoot,#seeTop,#seeMore,#bigBar,.wideBar,#treeTop,#film,#sidePanel,#memoTray,#shapeMenu,#momentMenu,#atMenu,#homeTop,#menu';
 let layer=null,me=null,btn=null,img=null,bub=null,host=null,id='',mode='',mark='',step=-1,x=0,y=0,S=80,walk=0,born=0,shutAt=0,invited='',timer=0,hiding=0,drag=false,pin=null,restX=.03;
 // rest: 아래에서 머리만 내밀고 쉰다(누르면 뿅 올라와 한 줄 알려 주고 다시 내려간다). 이 브라우저에 기억한다. pin: 끌어다 놓은 자리(이 트리를 보는 동안)
  let rest=(()=>{try{const v=localStorage.getItem('lt72.pal2.rest');return v===null?innerWidth<761:v==='1'}catch{return false}})();
  const setRest=v=>{if(!v)unwatch();const limo=globalThis.Limo51;if(limo&&(v!==rest||limo.resting()!==v))limo.sit(v,v&&layer?layer.getBoundingClientRect().left+x:null);rest=v;try{localStorage.setItem('lt72.pal2.rest',v?'1':'0')}catch{}},low=()=>document.documentElement.classList.contains('pkOnly'),home=()=>rest||low()&&!pin?restSpot():pin;      // low: 휴대폰의 트리 화면(디자인 11판)에서는 아래에서 머리만 내밀고 있다
 const near=([a,b])=>Math.hypot(a-x,b-y)<4;
 const calm=()=>typeof reduced==='function'&&reduced(),root=()=>host?.lime?.box?.isConnected?host.lime.el:host,kind=()=>{if(id!=='love')return id;const r=root();return r?.querySelector('.field.k1')?'love1':r?.querySelector('.field.k2')?'love2':'love'},guide=()=>GUIDE[kind()];
 const mine=()=>{const t=TreePage.tree;return !!t&&(t.mine||t.mix)};
 const seen=(k,v)=>{try{if(v)localStorage.setItem('lt72.pal2.'+k,'1');return localStorage.getItem('lt72.pal2.'+k)==='1'}catch{return true}};
 function make(){
  layer=el('div','palLayer');me=el('div','palMe');btn=LT.button('palBody','',()=>poke(),T('gd_friend'));img=el('img');img.alt='';img.draggable=false;btn.append(img);bub=el('div','palTalk');bub.setAttribute('role','status');bub.hidden=true;me.append(btn,bub);layer.append(me);
  for(const e of ['pointerdown','mousedown','dblclick'])btn.addEventListener(e,v=>v.stopPropagation());btn.addEventListener('pointerdown',grab);timer=setInterval(tick,300)
 }
 // 끌면 따라온다. 맨 아래에 놓으면 거기서 쉬고, 다른 데 놓으면 그 자리에 있는다
 function grab(e){
  if(e.button)return;const q=me.getBoundingClientRect(),l=layer.getBoundingClientRect(),x0=e.clientX,y0=e.clientY,bx=q.left-l.left,by=q.top-l.top;let on=false;
  const mv=v=>{const dx=v.clientX-x0,dy=v.clientY-y0;if(!on){if(Math.hypot(dx,dy)<7)return;on=true;if(undo)stop();shut();btn.classList.add('held');try{btn.setPointerCapture(e.pointerId)}catch{}}x=Math.max(0,Math.min(layer.clientWidth-S,bx+dx));y=Math.max(0,Math.min(layer.clientHeight-S*.4,by+dy));me.style.transition='none';me.style.transform='translate('+x+'px,'+y+'px)'};
  const up=()=>{btn.removeEventListener('pointermove',mv);btn.removeEventListener('pointerup',up);btn.removeEventListener('pointercancel',up);if(!on)return;btn.classList.remove('held');drag=true;setTimeout(()=>{drag=false},80);if(y>layer.clientHeight-S*.95){restX=x/layer.clientWidth;setRest(true);go(home())}else{setRest(false);pin=[x,y]}};
  btn.addEventListener('pointermove',mv);btn.addEventListener('pointerup',up);btn.addEventListener('pointercancel',up)
 }
 const rects=()=>{const a=layer.getBoundingClientRect();return [...(root()?.querySelectorAll(THING)||[])].map(n=>n.getBoundingClientRect()).filter(r=>r.width>4&&r.height>4&&r.right>a.left&&r.left<a.right&&r.bottom>a.top&&r.top<a.bottom).map(r=>[r.left-a.left,r.top-a.top,r.right-a.left,r.bottom-a.top])};
 const over=(px,py,rs)=>{let n=0;for(const [l,t,r,b] of rs){const w=Math.min(px+S,r)-Math.max(px,l),h=Math.min(py+S,b)-Math.max(py,t);if(w>0&&h>0)n+=w*h}return n};
 // #3213: 쉴 때는 매번 화면을 훑지 않는다. 모양 안의 그림자 나무와 바깥 재생 줄을 함께 본다.
 // 친구 자신의 이동은 계산을 무효로 만들지 않는다. 같은 작업 안에서 바로 다시 물으면 아직 배달되지 않은 변경도 읽는다.
 let cache=null;
 function unwatch(){
  if(!cache)return;
  cache.changes.disconnect();
  cache.events.abort();
  cache=null;
 }
 function watch(re){
  unwatch();
  const events=new AbortController(),opt={capture:true,passive:true,signal:events.signal};
  const state={re,events,dirty:true};
  const dirty=()=>{
   state.dirty=true;
   state.pads=null;
  };
  const changed=records=>{
   if(state.moving&&records.length)return dirty();
   for(const {target,attributeName} of records){
    if(layer.contains(target))continue;
    // 카드 한 장의 이동은 그 카드만 다시 잰다. 판의 배율·모양이나 상위 규칙이 바뀌면 모두 다시 잰다.
    if(!state.pads||attributeName!=='style'||!target.matches(CTL)||target.querySelector(CTL))return dirty();
    state.pads.delete(target);
    state.dirty=true;
   }
  };
  const changes=new MutationObserver(changed);
  const page=$('treePage'),shadow=host.lime?.box?.shadowRoot;
  for(const target of [page,shadow].filter(Boolean)){
   changes.observe(target,{subtree:true,childList:true,attributes:true,characterData:true});
   for(const event of ['transitionrun','transitionend','transitioncancel','animationstart','animationend','animationcancel','load','pointerover','pointerout']){
    target.addEventListener(event,e=>{if(!layer.contains(e.target))dirty()},opt);
   }
  }
  changes.observe(document.documentElement,{attributes:true});
  changes.observe(document.body,{attributes:true});
  for(const target of [window,window.visualViewport,shadow].filter(Boolean)){
   target.addEventListener('scroll',dirty,opt);
   target.addEventListener('resize',dirty,opt);
  }
  document.fonts.addEventListener('loadingdone',dirty,opt);
  state.changes=changes;
  state.invalidate=dirty;
  state.flush=()=>changed(changes.takeRecords());
  return cache=state;
 }
 // 투명한 누름 칸은 테두리 안쪽을 기준으로 붙는다. 확대한 판에서는 안쪽 거리와 이동량도 함께 커진다.
 function hitBox(n,r,style,pads){
  const old=pads.get(n);
  if(old&&old.width===r.width&&old.height===r.height)return [r.left+old.l,r.top+old.t,r.right+old.u,r.bottom+old.v];
  const px=v=>parseFloat(v)||0;
  const zx=r.width/(n.offsetWidth||r.width),zy=r.height/(n.offsetHeight||r.height);
  const left=r.left+px(style.borderLeftWidth)*zx,top=r.top+px(style.borderTopWidth)*zy;
  const right=r.right-px(style.borderRightWidth)*zx,bottom=r.bottom-px(style.borderBottomWidth)*zy;
  let l=r.left,t=r.top,u=r.right,v=r.bottom;
  for(const pseudo of ['::before','::after']){
   const c=getComputedStyle(n,pseudo);
   if(c.content==='none'||c.content==='normal'||c.display==='none'||c.pointerEvents==='none'||c.visibility==='hidden')continue;
   if(c.position!=='absolute'&&c.position!=='fixed')continue;
   const m=c.transform==='none'?null:new DOMMatrixReadOnly(c.transform);
   const dx=(m?.m41||0)*zx,dy=(m?.m42||0)*zy;
   const len=(s,span,z)=>s.endsWith('%')?px(s)*span/100:px(s)*z;
   const X=s=>len(s,right-left,zx),Y=s=>len(s,bottom-top,zy);
   const w=c.width==='auto'?right-left-X(c.left)-X(c.right):X(c.width);
   const h=c.height==='auto'?bottom-top-Y(c.top)-Y(c.bottom):Y(c.height);
   const x=(c.left==='auto'?right-X(c.right)-w:left+X(c.left))+dx;
   const y=(c.top==='auto'?bottom-Y(c.bottom)-h:top+Y(c.top))+dy;
   if(w<=0||h<=0)continue;
   l=Math.min(l,x);
   t=Math.min(t,y);
   u=Math.max(u,x+w);
   v=Math.max(v,y+h);
  }
  pads.set(n,{width:r.width,height:r.height,l:l-r.left,t:t-r.top,u:u-r.right,v:v-r.bottom});
  return [l,t,u,v];
 }
 function restRects(re,a,zx,zy,pads){
  const boxes=[],controls=[];
  const nodes=new Set(re.querySelectorAll(`${THING},${REST_ITEMS},${CTL}`));
  for(const n of $('treePage').querySelectorAll(CTL))nodes.add(n);
  for(const n of document.querySelectorAll(OVER))nodes.add(n);
  // 목록을 밀었을 때 잘려서 누를 수 없는 카드는 빈 자리를 막지 않는다. 같은 조상은 한 번만 잰다.
  const clips=new Map();
  function clip(parent){
   if(!parent||parent===re)return a;
   if(clips.has(parent))return clips.get(parent);
   const up=clip(parent.parentElement),s=getComputedStyle(parent);
   const x=s.overflowX!=='visible',y=s.overflowY!=='visible';
   let area=up;
   if(x||y){
    const r=parent.getBoundingClientRect();
    area={left:x?Math.max(up.left,r.left):up.left,right:x?Math.min(up.right,r.right):up.right,
     top:y?Math.max(up.top,r.top):up.top,bottom:y?Math.min(up.bottom,r.bottom):up.bottom};
   }
   clips.set(parent,area);
   return area;
  }
  for(const n of nodes){
   if(layer.contains(n))continue;
   const r=n.getBoundingClientRect();
   if(!r.width||!r.height)continue;
   // 모양 밖 도구 줄은 누름 칸 한 칸(46px)보다 멀면 의사 요소까지 읽지 않는다. 안에서 확대하는 카드는 빼지 않는다.
   const inside=re.contains(n);
   if(!inside&&(r.right+46<a.left||r.left-46>a.right||r.bottom+46<a.top||r.top-46>a.bottom))continue;
   const style=getComputedStyle(n);
   if(style.visibility!=='visible'||style.opacity==='0'||n.closest('[hidden],[inert]'))continue;
   const control=n.matches(CTL)&&style.pointerEvents!=='none';
   const [l,t,u,v]=control?hitBox(n,r,style,pads):[r.left,r.top,r.right,r.bottom];
   if(u<=a.left||v<=a.top||l>=a.right||t>=a.bottom)continue;
   const area=inside?clip(n.parentElement):a;
   const x=Math.max(l,area.left),y=Math.max(t,area.top),right=Math.min(u,area.right),bottom=Math.min(v,area.bottom);
   if(x>=right||y>=bottom)continue;
   // 비킬 까닭은 실제로 보이는 부분으로 판단하되 새 자리는 투명한 누름 칸 전체와 떨어뜨린다.
   if(control)controls.push([(x-a.left)/zx,(y-a.top)/zy,(right-a.left)/zx,(bottom-a.top)/zy]);
   boxes.push([(l-a.left)/zx,(t-a.top)/zy,(u-a.left)/zx,(v-a.top)/zy]);
  }
  return {boxes,controls};
 }
 // 각 줄에서 금지 구간 (왼쪽-S, 오른쪽)을 합치며 그 사이를 모두 검사한다. 가장자리끼리 닿아도 된다.
 function nearestX(row,base,min,max,boxes){
  let start=min,best=null;
  const take=end=>{
   if(start>end)return;
   const x=Math.max(start,Math.min(end,Math.ceil(base-.5)));
   if(best===null||Math.abs(x-base)<Math.abs(best-base))best=x;
  };
  for(const [l,t,r,b] of boxes){
   if(t>=row+S||b<=row)continue;
   take(Math.min(max,Math.floor(l-S)));
   start=Math.max(start,Math.ceil(r));
   if(start>max)break;
  }
  take(max);
  return best;
 }
 function avoid(re,a,w,h,base,previous,pads){
  const [bx,by]=base,row=Math.round(by);
  const zx=Math.abs(a.width-w)>.5?a.width/w:1,zy=Math.abs(a.height-h)>.5?a.height/h:1;
  const {boxes,controls}=restRects(re,a,zx,zy,pads);
  if(!over(Math.round(bx),row,controls))return base;
  const view=window.visualViewport,left=view?.offsetLeft||0,top=view?.offsetTop||0;
  const edge=top+(view?.height||innerHeight);
  const min=Math.ceil(Math.max(0,(left-a.left)/zx)),max=Math.floor((Math.min(a.right,left+(view?.width||innerWidth))-a.left)/zx-S);
  const first=Math.ceil(Math.max(0,(top-a.top)/zy)),bottom=(Math.min(a.bottom,edge)-a.top)/zy;
  const last=Math.floor(bottom-S);
  if(min>max)return base;
  // 아래에서 내민 부분은 판이 자른다. 화면이 판을 자르면 그 안에서만 찾는다.
  const peek=row>=first&&a.top+h*zy<=edge;
  // 회전 중에는 여전히 빈 자리를 두고 카드 가장자리를 따라가지 않는다.
  if(previous){
   const [x,y]=previous;
   if(x>=min&&x<=max&&(y===by?peek:y>=first&&y<=last)&&!over(Math.round(x),Math.round(y),boxes))return previous;
  }
  boxes.sort((a,b)=>a[0]-b[0]);
  if(peek){
   const x=nearestX(row,bx,min,max,boxes);
   if(x!==null)return [x,by];
  }
  // 같은 장애물들이 걸치는 띠 안에서는 가능한 x도 같다. 빈 띠의 가장 가까운 줄은 판 끝 또는 장애물 바로 위·아래다.
  const rows=new Set([first,last]);
  for(const [,t,,b] of boxes){
   rows.add(Math.floor(t-S));
   rows.add(Math.ceil(b));
  }
  for(const y of [...rows].sort((a,b)=>Math.abs(a-by)-Math.abs(b-by)||a-b)){
   if(y<first||y>last)continue;
   const x=nearestX(y,bx,min,max,boxes);
   if(x!==null)return [x,y];
  }
  return base;
 }
 function restSpot(){
  const w=layer.clientWidth,h=layer.clientHeight;
  if(!w||!h)return [0,0];
  const re=root(),a=layer.getBoundingClientRect(),rx=low()&&!rest?.8:restX;
  const state=cache?.re===re?cache:watch(re);
  state.flush();
  const last=state.rect,frame=document.timeline.currentTime;
  const same=last&&last.width===a.width&&last.height===a.height&&last.left===a.left&&last.top===a.top&&state.s===S&&state.x===rx&&state.mark===mark;
  if(same&&!state.dirty&&frame===state.frame)return state.pos;
  // 모양이 직접 시작한 애니메이션은 속성 변경이나 끝 알림이 없을 수도 있다. 끝난 뒤에도 한 번 더 잰다.
  const moving=id==='wall'||re.getAnimations({subtree:true}).some(g=>{
   if(g.playState!=='running'||!g.effect||layer.contains(g.effect.target))return false;
   return Number.isFinite(g.effect.getComputedTiming().endTime)||g.effect.getKeyframes().some(k=>k.transform||k.translate||k.scale||k.rotate);
  });
  state.frame=frame;
  if(same&&!state.dirty&&!moving&&!state.moving)return state.pos;
  const minHit=low()&&SHAPES[id]?.stage?45:0;
  const base=[Math.max(6,Math.min(w-S-6,w*rx)),h-Math.max(S*.62,minHit)];
  if(!same||moving||state.moving||!state.pads)state.pads=new WeakMap();
  const pos=avoid(re,a,w,h,base,same&&moving&&state.pos,state.pads);
  Object.assign(state,{rect:a,s:S,x:rx,mark,pos,moving,dirty:false});
  return pos;
 }
 // 사진을 가리지 않는 자리 가운데 가장 가까운 곳(aim) 또는 멀리 떨어진 아무 곳(산책)
 function free(aim){
  const w=layer.clientWidth,h=layer.clientHeight,rs=rects(),far=Math.hypot(w,h);let best=null,most=1e9;
  const xs=Array.from({length:16},(_,i)=>6+(w-S-12)*i/15),ys=Array.from({length:11},(_,j)=>6+(h-S-12)*j/10);
  // 넓은 전체 보기의 실제 재생기는 작은 겹침도 허용하지 않고 가장자리의 빈 자리도 찾는다.
  const frames=mode==='full'&&innerWidth>=761&&SHAPES[id]?.stage?[...(root()?.querySelectorAll('.live,iframe')||[])].filter(n=>n.checkVisibility()).map(n=>n.getBoundingClientRect()).filter(r=>r.width>40&&r.height>40).map(r=>{const a=layer.getBoundingClientRect();return [r.left-a.left,r.top-a.top,r.right-a.left,r.bottom-a.top]}):[];
  for(const [l,t,r,b] of frames){xs.push(0,w-S,Math.floor(l-S-2),Math.ceil(r+2));ys.push(0,h-S,Math.floor(t-S-2),Math.ceil(b+2))}
  for(const px of xs)for(const py of ys){
   if(frames.length&&(px<0||py<0||px>w-S||py>h-S||over(Math.round(px),Math.round(py),frames)))continue;
   const d=aim?Math.hypot(px+S/2-aim[0],py+S/2-aim[1]):Math.random()*far*.5+(Math.hypot(px-x,py-y)<S*1.5?far*.4:0),s=over(px,py,rs)/(S*S)*far*1.4+d;
   if(s<most){most=s;best=[px,py]}}
  return best||[8,8]
 }
 function go([nx,ny],now=false){
  const far=Math.hypot(nx-x,ny-y);if(nx!==x)btn.classList.toggle('left',nx<x);x=nx;y=ny;
  const ms=now||calm()?0:Math.max(450,Math.min(1500,far*2.4));me.style.transition=ms?'transform '+ms+'ms cubic-bezier(.45,.05,.3,1)':'none';me.style.transform='translate('+x.toFixed(0)+'px,'+y.toFixed(0)+'px)';
  if(ms&&far>20)img.animate(Array.from({length:7},(_,i)=>({translate:'0 '+(i%2?-S*.2:0)+'px',scale:i%2?'1 1':'1.06 .94'})),{duration:ms,easing:'linear'});return ms
 }
 function say(text,{long=Math.min(4600,1700+text.length*75),act=null,at=null,foot=false}={}){
  bub.classList.remove('wink');bub.replaceChildren(el('span','',text));if(act)bub.append(LT.button('palYes',act[0],e=>{e?.stopPropagation?.();shut();act[1]()}));if(foot){const m=el('div','palMenu'),b=(label,run)=>m.append(LT.button('',label,e=>{e?.stopPropagation?.();shut();run()}));b('이 화면 배우기',()=>Guide51.open());b('덕질친구에게 묻기',()=>Ask51.open('small'));b(T('settings'),()=>Mine.open('set'));b(T('howTo'),()=>Mine.open('use'));bub.append(m,LT.button('palRest',T(rest||pin?'gd_roam':'gd_rest'),e=>{e?.stopPropagation?.();shut();if(rest||pin){setRest(false);pin=null;go(free(null))}else{setRest(true);go(home())}walk=performance.now()+9000}));}bub.hidden=false;
  const w=bub.offsetWidth,h=bub.offsetHeight,W0=layer.clientWidth,left=Math.max(6-x,Math.min(W0-w-6-x,S/2-w/2)),rs=rects(),aim=at?.isConnected&&at.getBoundingClientRect(),la=layer.getBoundingClientRect(),cost=top=>{let n=0;for(const [l,t,r,b] of rs){const a=Math.min(x+left+w,r)-Math.max(x+left,l),c=Math.min(top+h,b)-Math.max(top,t);if(a>0&&c>0)n+=a*c}if(aim){const a=Math.min(x+left+w,aim.right-la.left)-Math.max(x+left,aim.left-la.left),c=Math.min(top+h,aim.bottom-la.top)-Math.max(top,aim.top-la.top);if(a>0&&c>0)n+=a*c*20+9e4}return n},above=y-h-12>2,below=y+S+h+14<layer.clientHeight,up=above&&(!below||cost(y-h-9)<=cost(y+S+9)*1.15+40);{
   // 위아래에 자리가 없으면(휴대폰의 낮은 칸) 친구 옆에 세운다. 칸 밖으로는 나가지 않는다
   const side=!above&&!below,H0=layer.clientHeight,to=side?Math.max(2,Math.min(H0-h-2,y+S/2-h/2)):0,right=x+S+8+w<=W0-4,lx=right?S+8:x-8-w>=4?-w-8:left;
   bub.classList.toggle('side',side);bub.style.left=(side?lx:left)+'px';bub.style.top=side?to-y+'px':up?-h-9+'px':S+9+'px'}bub.classList.toggle('under',!up);bub.style.setProperty('--at',Math.max(16,Math.min(w-16,S/2-left))+'px');shutAt=performance.now()+long;walk=shutAt+4000
 }
 const shut=()=>{bub.hidden=true;shutAt=0};
 // 머리에서 뿅: 위로 솟았다가 흩어지며 내려온다
 function burst(n=20){
  if(calm())return;const g=guide()?.[1]||[],cx=x+S/2,cy=y+S*.16;
  for(let i=0;i<n;i++){const [k,c,d]=g[i%g.length],s=S*(.17+Math.random()*.2),b=el('i','palDrop'),a=(-90+(Math.random()-.5)*150)*Math.PI/180,r=S*(.75+Math.random()*1.15),dx=Math.cos(a)*r*1.15,dy=Math.sin(a)*r,turn=(Math.random()-.5)*420;
   b.innerHTML='<svg viewBox="0 0 24 24">'+DROP[k](c,d)+'</svg>';b.style.cssText='left:'+(cx-s/2)+'px;top:'+(cy-s/2)+'px;width:'+s+'px;height:'+s+'px';layer.append(b);
   b.animate([{transform:'translate(0,0) scale(.2)',opacity:0},{transform:'translate('+dx*.55+'px,'+dy*.85+'px) scale(1.12) rotate('+turn*.4+'deg)',opacity:1,offset:.26,easing:'cubic-bezier(.4,0,.7,.6)'},{transform:'translate('+dx+'px,'+(dy*.35+S*.5)+'px) scale(1) rotate('+turn*.8+'deg)',opacity:1,offset:.72},{transform:'translate('+dx*1.12+'px,'+(dy*.1+S*1.05)+'px) scale(.6) rotate('+turn+'deg)',opacity:0}],{duration:1300+Math.random()*800,delay:i*16,easing:'cubic-bezier(.15,.8,.35,1)',fill:'both'}).onfinish=()=>b.remove()}
 }
 const idOf=()=>{const t=TreePage.tree;return (t.key||t.given||t.name)+id};
 const wide=()=>matchMedia('(min-width:761px)').matches;
 function lines(){const own=mine(),full=mode==='full',ok=f=>!f||[...f].every(c=>c==='v'?!own:c==='m'?own:c==='s'?!full:full);
  const many=own&&[...document.querySelectorAll('#treePage .feelMany')].find(b=>b.getClientRects().length),lack=parseInt(many?.querySelector('small')?.textContent)||0;      // 느낌을 안 고른 순간이 있고 [느낌 고르기]가 보이면 그것부터 알린다(디자인 11판)
  const rows=[...(lack?[[T('gp_lack',{n:lack}),'#treePage .feelMany','']]:[]),...(own||invited===idOf()?[]:[[T('gp_yours'),'','',false,true]]),...wordsOf(kind()),...tails()];return rows.filter(([text,q,f])=>ok(f)&&(!q||spot(q))&&!(kind()==='path'&&/걷기를 누르면/.test(text)&&!root()?.querySelector('.roadWalk,.roadGo'))&&!(kind()==='lp'&&/끌어 다른 커버/.test(text)&&!wide()))}      // 휴대폰의 LP 는 커버를 끌면 넘어가고, 감정길은 걷기 단추가 있을 때만 말한다
 const spot=q=>{if(q[0]==='#'){const n=document.querySelector(q);return n&&n.getClientRects().length?n:null}return [...(root()?.querySelectorAll(q)||[])].find(n=>{const r=n.getBoundingClientRect(),a=layer.getBoundingClientRect();return r.width>4&&r.right>a.left+10&&r.left<a.right-10&&r.bottom>a.top+10&&r.top<a.bottom-10})||null};
 const flash=n=>{const c=getComputedStyle(n).borderRadius;n.animate([{boxShadow:'0 0 0 0 #ffd21f00'},{boxShadow:'0 0 0 7px #ffd21fcc',borderRadius:c},{boxShadow:'0 0 0 0 #ffd21f00'}],{duration:760,iterations:3})};
 let turn=0;
 function poke(){
  if(drag||!host||!TreePage.tree||me.style.opacity==='0')return;      // 자리를 잡기 전에는 말하지 않는다
  if(undo){stop();shut();return}
  if(!bub.hidden&&!bub.classList.contains('wink')){shut();turn++;return}      // 말하고 있을 때 누르면 말이 사라진다
  const all=lines(),mine0=++turn;step=(step+1)%all.length;if(all[step][4])invited=idOf();seen(id,true);dress();shut();
  {const r=btn.getBoundingClientRect();Sound.pop(step+2,r.left+r.width/2)}
  btn.classList.remove('hop');void btn.offsetWidth;btn.classList.add('hop');burst();
  const [text,q]=all[step],n=q&&spot(q);let ms=0;stop();
  if(all[step][3]){const k=step;setTimeout(()=>{if(k===step)demo(false).then(()=>say(text,{foot:true,long:9000}))},420);return}      // 순서 바꾸기는 말 대신 시범
  if(n){const a=layer.getBoundingClientRect(),r=n.getBoundingClientRect();if(q[0]!=='#')ms=go(free([Math.min(a.width-S,Math.max(S,r.left+r.width/2-a.left)),Math.min(a.height-S,Math.max(S,r.top+r.height/2-a.top))]));setTimeout(()=>n.isConnected&&flash(n),Math.max(260,ms*.8))}
  if(!ms&&(rest||low()&&!pin))ms=go([x,Math.max(6,layer.clientHeight-S-10)]);
  setTimeout(()=>{if(mine0===turn&&layer.isConnected)say(text,{at:n,foot:true,long:9000})},Math.max(120,ms*.75))
 }
 function dress(){const g=guide();if(!g)return;const s=LT.lemon(g[0]);if(img.getAttribute('src')!==s)img.src=s;layer.dataset.who=g[0]}
 function size(){const w=layer.clientWidth,h=layer.clientHeight;S=Math.round(Math.max(56,Math.min(mode==='full'?124:92,Math.min(w,h)*.19)));me.style.width=me.style.height=S+'px'}

 // ---------- 시범(142번): 말로만 알려 주지 않고 직접 해 보인다. 두 사진의 자리를 바꿨다가 돌려놓고, 메모지를 하나 붙였다 뗀다. 진짜 차례와 메모는 바뀌지 않는다 ----------
 const CELL={blossom:'.sc-bud',starry:'.sc-bud',love:'.node',bloom:'.node',vine:'.node',mind:'.node',cells:'.cell[data-pick]',list:'.thumb'};
 let run=0,undo=null,held=null;
 const wait=(ms,k)=>new Promise((ok,no)=>setTimeout(()=>k===run&&layer?.isConnected?ok():no(0),ms));
 function stop(){run++;undo?.();undo=null}
 function pair(){
  const q=CELL[id];if(!q||!host)return null;const a=layer.getBoundingClientRect(),all=[...(root()?.querySelectorAll(q)||[])].map(n=>({n,im:n.tagName==='IMG'?n:n.querySelector('img'),r:n.getBoundingClientRect()})).filter(c=>c.im&&c.r.width>22&&c.r.left>=a.left-2&&c.r.right<=a.right+2&&c.r.top>=a.top-2&&c.r.bottom<=a.bottom+2).map(c=>({...c,l:c.r.left-a.left,t:c.r.top-a.top,w:c.r.width,h:c.r.height}));
  if(all.length<3)return null;const far=(c,px,py)=>Math.hypot(c.l+c.w/2-px,c.t+c.h/2-py);all.sort((p,q)=>far(p,x+S/2,y+S/2)-far(q,x+S/2,y+S/2));const A=all[0],B=all.slice(1).sort((p,q)=>far(p,A.l+A.w/2,A.t+A.h/2)-far(q,A.l+A.w/2,A.t+A.h/2))[Math.min(1,all.length-2)];return [A,B]
 }
 const card=c=>{const g=el('div','palGhost'),i=el('img');i.alt='';i.src=c.im.currentSrc||c.im.src;g.append(i);g.style.cssText='left:'+c.l+'px;top:'+c.t+'px;width:'+c.w+'px;height:'+c.h+'px;border-radius:'+getComputedStyle(c.n).borderRadius;return g};
 const slide=(g,from,to,ms,lift=0)=>g.animate([{transform:'none'},...(lift?[{transform:'translate('+(to.l-from.l)*.5+'px,'+((to.t-from.t)*.5-lift)+'px) scale(1.08)',offset:.5}]:[]),{transform:'translate('+(to.l+to.w/2-from.l-from.w/2)+'px,'+(to.t+to.h/2-from.t-from.h/2)+'px)'}],{duration:ms,easing:'cubic-bezier(.45,.05,.3,1)',fill:'forwards'});
 async function demo(memo=true){
  if(calm()||!host)return false;const two=pair();if(!two)return false;stop();held=two;const k=run,[A,B]=two,ga=card(A),gb=card(B),was=[A.n.style.visibility,B.n.style.visibility];
  const off=()=>stop();host.addEventListener('pointerdown',off,{capture:true,once:true});
  undo=()=>{host?.removeEventListener('pointerdown',off,{capture:true});ga.remove();gb.remove();layer?.querySelectorAll('.palNote').forEach(n=>n.remove());A.n.style.visibility=was[0];B.n.style.visibility=was[1];walk=performance.now()+9000};
  try{
   const by=c=>[Math.max(4,Math.min(layer.clientWidth-S-4,c.l+c.w/2-S/2)),Math.max(4,Math.min(layer.clientHeight-S-4,c.t+c.h-S*.3))];
   shut();say(T('gp_demo1'),{long:3600});await wait(1100,k);const m=go(by(A));await wait(m+120,k);
   layer.append(gb,ga);A.n.style.visibility=B.n.style.visibility='hidden';ga.classList.add('held');Sound.pop(3,innerWidth/2);await wait(320,k);shut();
   const ms=Math.max(700,go(by(B)));slide(ga,A,B,ms,A.h*.12);await wait(ms*.72,k);slide(gb,B,A,460);await wait(ms*.28+260,k);ga.classList.remove('held');Sound.pop(6,innerWidth/2);
   say(T('gp_demo2'),{long:4200});await wait(2600,k);
   if(memo){
    const n=el('div','palNote'),p=el('span','');n.append(p);n.style.left=Math.min(layer.clientWidth-104,B.l+B.w*.5)+'px';n.style.top=Math.max(4,B.t-14)+'px';layer.append(n);Sound.pop(4,innerWidth/2);say(T('gp_demo3'),{long:3000});
    for(const c of T('gp_demoNote')){p.textContent+=c;await wait(95,k)}
    await wait(1500,k);await n.animate([{transform:'rotate(-3deg)',opacity:1},{transform:'translateY(46px) rotate(16deg)',opacity:0}],{duration:460,easing:'ease-in',fill:'forwards'}).finished;n.remove()
   }
   ga.getAnimations().forEach(a=>a.reverse());gb.getAnimations().forEach(a=>a.reverse());await wait(820,k);stop();
   say(T(mine()?'gp_demoEnd':'gp_demoEndOther'),{long:5200})
  }catch{}
  return true
 }
 // 다른 안내가 말하는 동안에는 말을 걸지 않는다. how.all 은 시험에서 모두 본 것으로 치는 표시다.
 const busy=()=>readLocal('how.all')==='1'||!!Guide51.on||!!document.querySelector('.tipOnce,.hwTip.on,.ltWalk,dialog[open]');
 // 처음 인사(날 눌러 봐!)는 디자인 11판과 같이 다른 짧은 안내와 겹쳐도 나오고, 길잡이(Walk·Guide51)가 말하는 동안에만 쉰다.
 const quiet=()=>!!globalThis.Guide51?.on||!!document.querySelector('.ltWalk');
 // 재생기 위에는 서지도 말하지도 않는다: 모양 안에서 영상이 나오는 동안에는 숨는다.
 const film=()=>{const a=host?.getBoundingClientRect();return !!a&&Limo51.films().some(r=>r.left<a.right-2&&r.right>a.left+2&&r.top<a.bottom-2&&r.bottom>a.top+2)};
 const veil=()=>{const v=film();if(v&&!layer.hidden){if(undo)stop();shut();layer.querySelectorAll('.palDrop').forEach(b=>b.remove())}layer.hidden=v;return v};
 let called=0;
 function hi(){if(!rest&&!pin&&!quiet()&&called<2&&!seen(id)&&bub.hidden){called++;say(T('gp_hi'),{long:4200});bub.classList.add('wink')}}
 function tick(){
  if(!layer?.isConnected||!host||document.hidden||veil()||!layer.clientWidth)return;const now=performance.now();dress();if(shutAt&&now>shutAt)shut();
  if(undo){walk=now+9000;return}
  // 처음 온 사람에게 한 번: 가만히 두면 시범을 보여 준다
  if(CELL[id]&&!rest&&!busy()&&born&&now>born&&!seen('demo')&&!document.querySelector('dialog[open]')){born=0;if(pair()){seen('demo',true);demo();return}}
  if(!bub.hidden||btn.classList.contains('held'))return;{const h=home();if(h){if((rest?x!==h[0]||y!==h[1]:!near(h))&&now>shutAt+500)go(h,rest);return}}
  if(calm()||btn.matches(':hover'))return;if(TreePage.playing){walk=now+5000;return}
  if(now>walk){walk=now+8000+Math.random()*7000;if(layer.clientHeight>150){shut();go(free(null));if(!seen(id))setTimeout(hi,1500)}}
 }
 function drop(){unwatch();layer?.remove();host=null}
 // 모양 안에 서 있던 작은 친구는 거둔다(디자인 shape.css 의 .pals)
 const bare=new CSSStyleSheet();bare.replaceSync(':host(.pals) :is(.resident,.stuck,.figure,.stick,.wtPal,.index .words .lemon,.slide .under .lemon,.ob>.lemon,.ob>.stuck){display:none!important}');
 function strip(b){if(!b)return;b.classList.add('pals');const r=b.shadowRoot;if(!r.adoptedStyleSheets.includes(bare))r.adoptedStyleSheets=[...r.adoptedStyleSheets,bare]}
 // shape.js 의 again() 이 그릴 때마다 부른다. 같은 모양이면 그 자리에 그대로 있다.
 function allowFocus(){
  if(!me.isConnected||me.style.opacity==='0')return;
  if(getComputedStyle(me).opacity==='0')requestAnimationFrame(allowFocus);
  else me.inert=false
 }
 function seat(h,sid,m){
  if(h.id!=='treeShape')return;
  const full=m==='full',page=$('treePage'),deskHeld=innerWidth>=761&&!!page&&page.classList.contains('held');
  const phoneLP=low()&&!TreePage.on&&!page?.classList.contains('pkFull');
  // 넓은 화면 전체 보기의 회전 카드 · 기억조각상 · 영상 벽에도 친구가 선다(디자인 11판). 휴대폰의 별도 전체 보기와 LP의 재생 중에는 서지 않는다(재생기를 덮지 않는다). 휴대폰 LP의 처음 트리에는 11판처럼 친구가 선다.
  const phoneStage=phoneLP&&page?.classList.contains('pkInn');
  if(!GUIDE[sid]||!TreePage.tree||sid==='lp'&&full&&!phoneLP||full&&SHAPES[sid]?.stage&&!deskHeld&&!phoneStage){h.lime?.box?.classList.remove('pals');if(host===h)drop();return}
  if(undo&&!held[0].n.isConnected)stop();
  cache?.invalidate();
  if(!layer)make();strip(h.lime?.box);host=h;id=sid;mode=m;if(layer.parentNode!==h)h.append(layer);else if(h.lastElementChild!==layer)h.append(layer);
  const w=layer.clientWidth+'x'+layer.clientHeight,t=TreePage.tree,g=h.grove?.g??'',k=[sid,m,t.key||t.given||t.name,w,g].join('|');
  if(k!==mark){const old=mark.split('|'),fresh=old.slice(0,3).join()!==k.split('|').slice(0,3).join(),newGrove=!fresh&&g!==''&&old.at(-1)!==String(g);mark=k;if(undo)stop();if(fresh){step=-1;pin=null;shut();me.inert=true;me.style.opacity=0;born=performance.now()+6500}size();clearTimeout(hiding);hiding=setTimeout(()=>{if(!layer.isConnected)return;dress();shut();let pos=bub.hidden&&home()||free(fresh?[layer.clientWidth*.12,layer.clientHeight*.9]:[x+S/2,y+S/2]);
    // 그루만 바뀌어도 새 카드의 누름 칸을 피한다. 비어 있는 기존 자리와 끌어 둔 자리는 그대로 둔다.
    if(newGrove&&!rest&&!low()){pos=avoid(root(),layer.getBoundingClientRect(),layer.clientWidth,layer.clientHeight,pin||[x,y],null,new WeakMap());if(pin)pin=pos}
    go(pos,true);me.style.opacity=1;allowFocus();walk=performance.now()+9000;if(fresh&&m==='full')setTimeout(hi,700)},fresh?480:60)}
 }
 // 화면을 밀었을 때 글자를 가리지 않는 가까운 빈 곳으로
 const dodge=()=>{if(layer?.isConnected&&!home()&&over(x,y,rects())>S*S*.1){shut();go(free([x+S/2,y+S/2]))}};
 return {say:t=>{if(layer?.isConnected&&!layer.hidden)say(t)},get resting(){return rest},rest(v){setRest(v);if(layer?.isConnected)go(v?home():free(null))},demo,seat,dodge,drop,poke,GUIDE,get layer(){return layer},get at(){return [x,y,S]}}
})();

// 모양을 그릴 때마다 친구를 앉힌다. 그리는 코드는 고치지 않는다.
for(const [id,s] of Object.entries(SHAPES)){if(!s)continue;const draw=s.draw;s.draw=function(host,tree,o){const r=draw.call(this,host,tree,o);Pal.seat(host,id,o.mode);return r}}
globalThis.Pal=globalThis.Pal51=Pal;
// 이미 그려진 모양에는 친구만 앉힌다. 다시 그리면 막 고른 단추의 초점이 사라진다.
{const h=$('treeShape');if(TreePage.tree&&!$('treePage').hidden&&SHAPES[h.dataset.shape])Pal.seat(h,h.dataset.shape,$('treePage').classList.contains('bigStage')||$('treePage').classList.contains('held')?'full':'small')}
