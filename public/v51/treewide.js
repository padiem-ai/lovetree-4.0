'use strict';
// 넓은 화면(761px 이상)의 트리 화면. 모양 · 자리 · 차례 · 글은 확정 디자인 v7.12 의 tree.js · calm.js · ease.js · days.js · stamp.js · feel.js 그대로다(#3213 #3215 의 32 · 33 · 34 · 38 · 40).
// 넓은 화면은 폭 761px 이상이면서 높이 551px 이상이다. 눕힌 휴대폰은 좁은 화면과 같이 전의 모습 그대로다.
// 그 밖에서는 여기서 만든 것이 하나도 보이지 않고(treewide.css), 자리를 옮긴 것도 제자리로 돌아간다.
const TreeWide=(()=>{
 // 디자인에 없어 화면에서 내린 단추의 스위치: 코드는 그대로 두고, 이 기기 저장값 lt72.more 가 1 일 때만 전의 모습으로 다시 나온다(#3376)
 const old=readLocal('more')==='1';if(old)document.documentElement.dataset.more='';
 const {el,button}=LT,{glyphs,tints,mood,feelName}=Feel51,mm=matchMedia('(min-width:761px) and (min-height:551px)'),on=()=>mm.matches,slim=matchMedia('(max-width:760px)'),phone=()=>slim.matches;
 const DOWN='<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.500 4.500 6 8l3.500-3.500" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round"/></svg>';
 const own=t=>!!t?.mine&&!t.mix,put=(id,node)=>{node.id=id;node.hidden=true;return node};

 // ---------- 자리 ----------
 const role=put('treeRole',el('span')),like=put('treeLike',button('line small','',()=>void heart(),T('loveThisTree'))),make=put('treeMine',button('yes small',T('makeMine'),()=>api.make?.()));
 $('nameGo').before(role);$('treeOpen').before(like);$('treePlant').after(make);
 const whole=put('segWhole',button('line',T('allOfVideo'),()=>api.whole?.())),aside=put('segSay',el('p'));$('segGo').before(whole);$('seg').append(aside);
 const auto=put('seeAuto',button('line','',()=>api.auto?.()));$('seeTalk').after(auto);
 const stamp=put('dayStamp',button('twStamp','',()=>api.jot?.()));$('seeWords').after(stamp);
 const ghosts=put('ghostActs',el('span'));$('seeMenu').before(ghosts);
 const row=el('div'),gauge=put('seeGauge',button('','',()=>api.days?.())),bar=el('nav','feelBar');row.id='seeRow';bar.hidden=true;bar.ariaLabel=T('ordName');
 gauge.innerHTML='<i id="gaugeMark"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.700s-7.700-4.700-9.400-9.600C1.400 7.600 3.500 4.300 7 4.300c2 0 3.600 1 5 2.900 1.400-1.900 3-2.900 5-2.900 3.500 0 5.600 3.300 4.400 6.800-1.700 4.900-9.400 9.600-9.400 9.600z"/></svg></i><span id="gaugeBar"><i></i></span><b id="gaugeText"></b>';
 row.append(gauge);$('seeTop').after(row,bar);
 let api={};
 // 영상 바로 아래의 한 줄과 [⋯](디자인 11판 tidy.js)는 treerow11.js 에 있다. 트리를 처음 열 때 받고, 오기 전에는 줄의 자리만 잡아 둔다(treewide.css). 못 받으면 전의 단추가 그대로 나온다
 const ko=Lang.now==='ko';
 let bar11=null,job11=null;const here11=()=>document.documentElement.classList.add('row11'),get11=()=>job11??=import('/v51/treerow11.js').then(async m=>{await m.ready;bar11=m.make({own,phone,ko,put,api:()=>api});here11();return bar11},e=>{job11=null;here11();throw e});
 const drawRow=(t,m)=>{if(old)return;if(bar11)bar11.draw(t,m);else get11().then(r=>{if(TreePage.tree&&TreePage.now)r.draw(TreePage.tree,TreePage.now)},()=>{})},rowsOff=()=>bar11?.off(),rowsOn=by=>void get11().then(r=>r.menu(by),()=>LT.toast(T('pleaseTryAgain')));
 const strips=()=>{const s=$('see').querySelector('.swap');return [s,s.querySelector('[data-strip=memo]'),s.querySelector('[data-strip=flow]')]};
 // 재생바 → 댓글 · 메모 → 이름과 단추(넓은 화면) / 재생바 → 단추 → 댓글 · 메모(좁은 화면)
 // [오늘 담은 순간] 표(newly.js): 넓은 화면은 이름 앞, 좁은 화면은 날짜와 느낌 줄의 맨 앞
 const today=v=>{const n=$('seeFoot').querySelector('.putToday');if(!n)return;if(v){if(n.nextSibling!==$('seeWords'))$('seeWords').before(n)}else if(n.parentNode!==$('orderRow'))$('orderRow').prepend(n)};
 // 배치(넓은 화면 · 휴대폰 · 눕힌 휴대폰)가 달라질 때 한 번만 부른다
 const turns=[];let was=on()+' '+phone();
 for(const m of [mm,slim])m.addEventListener('change',()=>{const now=on()+' '+phone();if(now!==was){was=now;turns.forEach(f=>f())}});
 const care=()=>{const go=$('treeCare');if(!go)return;if(phone()&&!$('treePage').classList.contains('pkLie'))$('seeMore').append(go);else if(go.previousElementSibling!==$('nameGo'))$('nameGo').after(go)};
 function fit(){
  const v=on(),[box,memo,flow]=strips(),name=(b,k)=>{b.dataset.t=k;b.textContent=T(k)};
  if(v&&old)$('say').after($('seeFoot'));else $('seg').after($('seeFoot'));rowsOff();$('treeBack').textContent=v&&ko&&!old?'‹ 이전':'‹';      // 글은 넓은 화면에만. 휴대폰은 화살표만 있다
  if(phone())$('say').after(make);else $('treePlant').after(make);care();
  if(v)box.append(memo);else{box.prepend(memo);memo.hidden=false}
  name(flow,v?'comment':'flowComments');name(memo,'note');if(v&&ko&&!old)memo.textContent='속마음';name($('seeShape'),v?'changeView':'shapeSwitch');
  today(v);Order51.fit(v,bar);if(!v){shutSay();k=-1}
 }

 // ---------- 날 수: 순간의 담은 날만 센다(order.js 의 when). 담은 날이 하나도 없으면 게이지를 두지 않는다 ----------
 const when=(t,m)=>Order51.when(t,m);
 const days=(t,upto)=>Cheer.days(t,upto);      // 축하의 '며칠 만에'와 같은 셈. 날을 모르는 순간이 있으면 0 이고, 날수를 말하지 않는다
 const hasGauge=t=>on()&&!t.mix&&t.moments.some(m=>when(t,m));
 function drawGauge(t,open){
  gauge.hidden=!hasGauge(t);if(gauge.hidden)return;gauge.disabled=$('treePage').classList.contains('bigStage');      // 전체 보기에서는 눌러도 아무것도 열리지 않는다(확정 디자인)
  const n=t.moments.length;$('gaugeBar').firstChild.style.width=(n%30||30)/30*100+'%';$('gaugeText').textContent=days(t)?T('daysN',days(t)):'';gauge.ariaLabel=$('gaugeText').textContent||T('momentCount',n);gauge.setAttribute('aria-pressed',String(open))
 }
 const lang=()=>document.documentElement.lang||undefined;
 const dayName=ms=>{const d=new Date(ms);return d.toLocaleDateString(lang(),{...(d.getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{}),month:'long',day:'numeric',weekday:'short'})},clock=ms=>new Date(ms).toLocaleTimeString(lang(),{hour:'numeric',minute:'2-digit'});
 // 트리 자리에 펴는 목록: 담은 날마다. 서른 · 백 · 삼백을 채운 트리는 지난 축하를 여기서 다시 본다
 const MARKS=[[30,'n30ThisTreeIsFull'],[100,'n100AWholeSeasonIn'],[300,'n300HeartsBloomedAsOne']];
 function daysPanel(box,t,at,{pick,shut,calendar}){
  const head=el('header'),tools=el('div','dayTools'),list=el('div','dayList'),all=days(t),by=new Map();
  head.append(el('h3','',all?T('daysN',all):T('momentCount',t.moments.length)));if(calendar)head.append(button('line small',T('calendar'),calendar));head.append(button('plain',T('close'),shut));
  if(own(t))for(const [n,key] of MARKS)if(t.moments.length>=n){const b=button('line small','',()=>Cheer.open(t,T(key)));b.append(el('b','',String(n)));if(all)b.append(' '+T('inNDays',days(t,n)));tools.append(b)}
  t.moments.forEach((m,i)=>{const ms=when(t,m);if(!ms)return;const day=new Date(ms).toDateString();by.set(day,[...(by.get(day)||[]),{m,i,ms}])});
  for(const rows of [...by.values()].map(l=>l.sort((a,b)=>b.ms-a.ms)).sort((a,b)=>b[0].ms-a[0].ms)){
   const h=el('h4','',dayName(rows[0].ms)),r=el('div','dayRow');h.append(el('small','',String(rows.length)));
   r.append(...rows.map(({m,i,ms})=>{const b=button('dayShot','',()=>pick(i),LT.line(m)||T('momentNo',i+1)),img=LT.pic(el('img'),m);img.alt='';b.append(img,el('small','',clock(ms)));b.setAttribute('aria-pressed',String(i===at));return b}));list.append(h,r)
  }
  box.replaceChildren(head,...(tools.firstChild?[tools]:[]),list)
 }

 // ---------- 느낌별로 보기: 누른 느낌의 순간만 밝아지고 그것만 이어서 본다 ----------
 // [느낌 고르기 n]: 느낌을 한꺼번에 고르는 창과 안 고른 순간의 수는 ease51.js 의 것이다. 넓은 화면에서 처음 그릴 때 받아 두고, 받기 전에는 단추가 없다
  let k=-1,mark='',sig='',ease=null,asked=false,feelBox=null,feelTimer=0,feelMove=0,feelAsked={id:'',n:0};
  let feelSpot=null;const shutFeel=()=>{feelBox?.remove();feelBox=null;feelSpot?.classList.remove('pointAt');feelSpot=null;clearTimeout(feelTimer);clearInterval(feelMove)};
  function pointFeel(t){
   if(!on()||!ko||!ease||!own(t)||!t.key||t.play||document.querySelector('dialog[open],.feelMenu')||document.documentElement.classList.contains('popOn'))return;
   const lack=ease.feelLeft(t),key='lt72.feelAsk.'+t.key,was=+(readLocal(key)||0);if(!lack||lack<=was||!bar.querySelector('.feelMany'))return;
   const anchor=bar.querySelector('.feelMany');
   if(!anchor.getClientRects().length||!document.querySelector('#seeStage')?.getClientRects().length)return;
   shutFeel();feelAsked={id:t.key,n:lack};
   const box=el('div');box.id='pointSay';box.setAttribute('role','status');const img=el('img'),words=el('div'),acts=el('div','vsActs');img.alt='';img.src=LT.lemon(Brand.now);
   acts.append(button('yes','느낌 고르기',()=>{shutFeel();TreePage.rest();void ease.feelAll(t)}),button('psNo','나중에',shutFeel));words.append(el('p','','아직 느낌이 없는 순간이 '+lack+'개 있어. 여기를 누르면 영상을 콕콕 눌러 한꺼번에 고를 수 있어'),acts);box.append(img,words);
   const place=()=>{
    if(!feelBox?.isConnected||!anchor.isConnected||!anchor.getClientRects().length||TreePage.tree!==t){shutFeel();return}
    const r=anchor.getBoundingClientRect(),w=feelBox.offsetWidth,h=feelBox.offsetHeight,video=document.querySelector('#seeSlot')?.getBoundingClientRect();
    const left=clamp(r.left+r.width/2-w*.4,10,innerWidth-w-10),upTop=r.top-h-14,downTop=r.bottom+14,overlap=top=>!!video&&left+w>video.left&&left<video.right&&top+h>video.top&&top<video.bottom;
    let top;if(upTop>8&&!overlap(upTop))top=upTop;else if(downTop+h<innerHeight-8&&!overlap(downTop))top=downTop;else if(!video)top=clamp(r.top-h-14,8,innerHeight-h-8);else{shutFeel();return}
    feelBox.style.left=left+'px';feelBox.style.top=top+'px'
   };
   feelTimer=setTimeout(()=>{
    if(!anchor.isConnected||TreePage.tree!==t||!bar.querySelector('.feelMany'))return;
    document.body.append(box);feelBox=box;feelSpot=anchor;anchor.classList.add('pointAt');place();if(!feelBox)return;
    feelMove=setInterval(place,300);storeLocal(key,String(lack));feelTimer=setTimeout(shutFeel,14000)
   },900)
  }
 // 느낌 모듈이 마지막 단추까지 만든 뒤에만 첫 자리를 잡는다. 다시 그릴 때는 직접 옮긴 자리를 보존한다.
 let openedBar=null;
 // [모두 n] [설렘 n] …: 트리 칸과 휴대폰의 큰 지도가 함께 쓴다
 const chips=(n,all,at,pick)=>[-1,...Feel51.FEELS].filter(f=>f===-1||n[f]).map(f=>{
  const b=button('feelOne','',()=>pick(f));b.type='button';if(f!==-1){b.style.setProperty('--c',tints[f]);b.append(el('i'))}
  b.append(f===-1?T('tw_all'):feelName(f),el('small','',String(f===-1?all:n[f])));b.setAttribute('aria-pressed',String(f===at));return b
 });
  function drawBar(t){
   if(feelBox&&TreePage.tree!==t)shutFeel();
  if(!asked&&on()){asked=true;import('/v51/ease51.js').then(f=>{ease=f;sig='';if(TreePage.tree)TreePage.repaint()},()=>{asked=false})}
   const id=t.key||t.given||t.name;if(id!==mark){
    shutFeel();feelAsked={id:'',n:0};
    mark=id;
   k=-1;
   openedBar=null;
  }
  const n=Feel51.zero();for(const m of t.moments){const f=mood(m);if(f<5)n[f]++}
  if(k!==-1&&!n[k])k=-1;
  bar.hidden=!on()||t.moments.length<3;const lack=ease?ease.feelLeft(t):0,s=[n,n[Feel51.ETC],k,id,t.moments.length,lack,glyphs.map((_,f)=>feelName(f))].join('|');if(sig===s)return;sig=s;
  const some=Feel51.FEELS.filter(f=>n[f]).length;bar.querySelectorAll('.feelOne,.feelMany').forEach(b=>b.remove());
  if(some>1)bar.append(...chips(n,t.moments.length,k,f=>{k=f;api.only?.(f)}));
   if(lack){const b=button('feelMany','',()=>{TreePage.rest();void ease.feelAll(t)});b.type='button';b.append(T('feelPick'),el('small','',String(lack)));bar.append(b)}
    if(feelAsked.id!==id||lack>feelAsked.n)pointFeel(t);
  if(!bar.hidden&&ease&&openedBar!==id){
   openedBar=id;
   bar.scrollLeft=lack?bar.scrollWidth:0;      // 고를 것이 남은 내 트리만 끝의 [느낌 고르기]가 먼저 보인다
  }
  }
  addEventListener('resize',shutFeel);addEventListener('popstate',shutFeel);addEventListener('scroll',shutFeel,{passive:true});document.addEventListener('click',e=>{if(e.target.closest?.('.feelMany'))shutFeel()},true);
  addEventListener('lt:left',()=>{shutFeel();try{for(const key of Object.keys(localStorage))if(key.startsWith('lt72.feelAsk.'))localStorage.removeItem(key)}catch{}});

 // ---------- 그날 도장: 담은 날. 막 담은 순간이면 한 번 쿵 ----------
 const done=new Set(),two=n=>String(n).padStart(2,'0'),short=ms=>{const d=new Date(ms);return String(d.getFullYear()).slice(2)+'.'+two(d.getMonth()+1)+'.'+two(d.getDate())};
 function drawStamp(t,m){
  const ms=when(t,m);stamp.hidden=!(on()&&own(t)&&ms);if(stamp.hidden)return;
  const text=LT.list(T('thatDay'),short(ms)),can=!!t.key;{const ink=el('i'),tilt=el('em');tilt.append(el('b','',T('thatDay')),el('span','',short(ms)));ink.append(tilt);stamp.replaceChildren(ink)}stamp.disabled=!can;stamp.ariaLabel=can?LT.list(text,T('rc_menu')):text;stamp.title=text;
  if(Date.now()-(m.put||ms)<20000&&!done.has(m.momentKey)){done.add(m.momentKey);if(!reduced()){stamp.classList.remove('thud');void stamp.offsetWidth;stamp.classList.add('thud')}}
 }

 // ---------- 내 트리 · 구경 중, 남의 트리에서 못 하는 일 ----------
 const EYE='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/></svg>',LOCK='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
 const SAY=[[T('feelPick'),T('tw_sayFeel')],[T('tw_memo'),T('tw_sayMemo')],[T('tw_cut'),T('tw_sayCut')],[T('rc_menu'),T('tw_sayWhen')]];
 let box=null,gone=0,from=null;
 function shutSay(back=false){if(!box)return;const f=from;box.remove();box=from=null;clearTimeout(gone);if(back)f?.focus({preventScroll:true})}
 document.addEventListener('pointerdown',e=>{if(box&&!box.contains(e.target))shutSay()},true);
 document.addEventListener('keydown',e=>{if(box&&e.key==='Escape'){e.stopPropagation();shutSay(true)}},true);
 function tell(text,at){
  shutSay();from=at;box=el('div');box.id='visitSay';box.setAttribute('role','status');const i=el('img'),w=el('div'),a=el('div','vsActs');i.alt='';i.src=LT.lemon(Brand.now);
  a.append(button('yes',T('makeMine'),()=>{shutSay();make.click()}));w.append(el('p','',text),a);box.append(i,w);document.body.append(box);seat(box,at,true);gone=setTimeout(shutSay,9000)
 }
 const quiet=t=>!!(t.mix||t.draft||t.play&&!t.key),noMemo=t=>on()&&!own(t)&&!quiet(t)&&!!t.key&&!t.moments.some(m=>m.memo);
 function drawVisit(t){
  shutSay();const mine=!!t.mine,still=quiet(t),ghost=!mine&&!still,[,memo]=strips();
  role.hidden=still;role.className=mine?'mine':'look';role.innerHTML=mine?'':EYE;role.append(T(mine?'myTree':'tw_look'));role.title=mine?'':T('tw_lookSay');
  ghosts.hidden=!ghost||!old;if(ghost&&!ghosts.firstChild)ghosts.append(...SAY.map(([name,text])=>{const b=button('vLock','',e=>tell(text,e.currentTarget));b.type='button';b.innerHTML=LOCK;b.append(name);return b}));
  if(!on())return;
  // 남의 트리의 [메모]: 주인이 공개한 메모가 있을 때만, 누구의 메모인지 적는다
  const who=typeof t.who==='string'&&!t.who.startsWith('lemon:')?t.who:'';memo.hidden=noMemo(t);memo.textContent=ko&&!old?'속마음':ghost&&who&&!memo.hidden?T('memoOf',who.length>7?who.slice(0,6)+'…':who):T('note')
 }

 // ---------- 트리 전체의 마음: 서버에 자리가 있는 트리(공개된 것)에만 ----------
 let love={key:''},busy=false;
 async function ask(path,init={}){
  if(globalThis.Agree&&!await Agree.gate(path,{method:init.method||'GET',body:init.body?JSON.parse(init.body):undefined}))throw Object.assign(Error('503'),{status:503,code:'agreement_needed'});      // 처음 쓰기 전의 약관 동의(server-api.js 의 http 와 같다)
  const send=()=>fetch(path,{credentials:'same-origin',headers:{accept:'application/json',...(init.body?{'content-type':'application/json'}:{})},...init});
  let r=await send();if(r.status===401&&Store.nick&&await fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).then(x=>x.ok,()=>false))r=await send();
  const d=await r.json().catch(()=>null);if(r.ok)return d;const code=String(d?.error?.code||'');ServerApi.notifySanction?.(code,r.status);throw Object.assign(Error(String(r.status)),{status:r.status,code})
 }
 const spot=id=>'/api/community/shares/'+encodeURIComponent(id),counts=s=>({n:Math.max(0,Number(s?.hearts)||0),mine:s?.hearted===true});
 function drawLike(){
  like.hidden=!(love.share&&(!own(TreePage.tree)||love.n>0));if(like.hidden)return;
  const w=el('span','lk');like.innerHTML=icon('heart');
  if(old)w.append(el('span','long'+(love.n?' unseen':''),T('heart2')));
  else if(love.n)w.append(el('b','',String(love.n)));
  else w.append(el('span',ko?'txt':'long',ko?'트리 공감':T('heart2')));
  if(old&&love.n)w.append(el('b','',String(love.n)));
  like.append(w);like.title=like.ariaLabel=T('loveThisTree')+(love.n?' '+love.n:'');like.setAttribute('aria-pressed',String(!!love.mine))
 }
 async function readLike(t){
  const key=!on()||!t.key||t.mix||ServerApi.mode()!=='server'||own(t)&&!t.open?'':t.key;
  if(love.key===key&&(love.share||love.wait))return drawLike();
  const mineNow=love={key,wait:!!key};drawLike();if(!key)return;
  try{const share=own(t)?await account.treeShare(key):key;if(!share)return;const got=await ask(spot(share)+'/stats');if(love===mineNow){love={key,share,...counts(got?.stats)};drawLike();const n=Number(got?.stats?.comments);if(n>0&&!TalkWide.said(t)){TalkWide.said(t,n);api.said?.(t)}}}catch{}finally{mineNow.wait=false}
 }
 async function heart(){
  if(!Store.nick){LT.login();return}
  if(busy||!love.share)return;busy=true;const was=love,v=!was.mine;love={...was,mine:v,n:Math.max(0,was.n+(v?1:-1))};drawLike();
  if(v&&!reduced())like.firstElementChild?.animate([{scale:1},{scale:1.5},{scale:1}],{duration:340});
  try{const got=await ask(spot(was.share)+'/reaction',v?{method:'PUT',body:JSON.stringify({kind:'heart'})}:{method:'DELETE'});if(love.key===was.key){love={...was,...counts(got?.stats)};drawLike()}}
  catch(e){if(love.key===was.key){love=was;drawLike()}if(!['member_write_restricted','account_suspended','agreement_needed'].includes(e.code))LT.toast(T(e.status===429?'likeTooFast':'likeFailed'))}finally{busy=false}
 }

 // ---------- 재생바: 쿵 앞의 4초는 빗금, 쿵한 자리에 느낌 모양, 양 끝을 끌어 구간을 바꾼다 ----------
 const contours=[
  'M100 56 C65 -6 0 27 11 85 C17 118 59 155 89 179 Q100 188 111 179 C142 155 183 118 189 85 C200 27 135 -6 100 56Z',
  'M100 5 Q104 5 109 39 Q116 76 146 59 Q171 46 161 65 Q136 92 180 95 Q217 100 180 106 Q136 110 161 137 Q177 160 146 142 Q116 124 109 161 Q100 231 91 161 Q84 124 54 142 Q23 160 39 137 Q64 110 20 106 Q-17 100 20 95 Q64 92 39 65 Q23 41 54 59 Q84 76 91 39 Q96 5 100 5Z',
  'M100 8 C88 8 31 92 31 124 A69 68 0 0 0 169 124 C169 92 112 8 100 8Z',
  'M100 10 Q106 10 111 16 L184 92 Q191 100 184 108 L111 184 Q100 195 89 184 L16 108 Q9 100 16 92 L89 16 Q94 10 100 10Z',
  'M100 57 A40 40 0 1 1 154 78 A40 40 0 1 1 138 141 A40 40 0 1 1 100 160 A40 40 0 1 1 62 141 A40 40 0 1 1 46 78 A40 40 0 1 1 100 57Z',
  'M100 22 A78 78 0 1 1 99.9 22Z'
 ],inks=[
  ['#ffdaaa','#ff98c4','#ff5997','#df165e','#730c5d','#ff9679'],
  ['#fffbd8','#ffe08a','#ffb23e','#f07a12','#9c3a06','#ffd36b'],
  ['#eaffee','#aeecff','#52b9ff','#2761e7','#1338a6','#88fff0'],
  ['#fff7d3','#e8d4ff','#b292ff','#7040e9','#3812a3','#f099ff'],
  ['#fbffd6','#c8f5b4','#5fcf83','#1d9a58','#0b5a3c','#ffe98c'],
  ['#fffdf2','#f4ead2','#ddceae','#b7a47c','#7c6a44','#fff3cf']
 ],shine=[
  'M23 78 C19 41 58 21 82 50 Q45 38 23 78Z M115 55 Q151 12 175 54 Q146 33 115 55Z',
  'M100 17 C97 64 95 79 65 70 C91 88 104 68 100 17Z M17 100 Q77 92 47 68 Q73 99 17 100Z',
  'M48 130 Q37 103 88 43 Q59 91 48 130Z',
  'M100 26 L40 90 Q36 95 34 102 Q60 66 100 26Z',
  'M78 34 Q60 44 64 68 Q70 46 92 38Z M30 82 Q16 98 30 116 Q28 98 42 86Z',
  'M46 100 Q44 54 92 42 Q58 62 46 100Z'
 ];
 let serial=0;
 // 느낌 모양 여섯(디자인의 compose/art.js). /v5/ 의 glyph 는 셋만 안다
 function glyph(f){
  const id='twg'+(++serial),c=inks[f],d=contours[f],ref=n=>'url(#'+id+n+')',stops=l=>l.map((x,i)=>'<stop offset="'+i/(l.length-1)+'" stop-color="'+x+'"/>').join(''),line=(n,l,at)=>'<linearGradient id="'+id+n+'" '+at+'>'+stops(l)+'</linearGradient>',path=(fill,stroke,w,move='',more='')=>'<path d="'+d+'" transform="'+move+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+w+'" '+more+'/>';
  return '<svg role="presentation" aria-hidden="true" viewBox="-7 -6 214 218"><defs>'+line(0,[c[0],c[1],c[2],c[3],c[4],c[5]],'x1=".22" y1="0" x2=".74" y2="1"')+line(1,[c[5],c[4],c[3],c[1],c[0]],'x1="0" y1="1" x2="1" y2="0"')+line(2,[c[1],c[2],c[0],c[2],c[4],c[1]],'x1="0" x2="1" y1="0" y2=".45"')+'<radialGradient id="'+id+'3" cx=".34" cy=".22" r=".8"><stop stop-color="#fff" stop-opacity=".15"/><stop offset=".68" stop-color="'+c[2]+'" stop-opacity=".05"/><stop offset=".87" stop-color="'+c[4]+'" stop-opacity=".22"/><stop offset="1" stop-color="'+c[0]+'" stop-opacity=".72"/></radialGradient></defs><g transform="rotate('+[13,14,18,8,0,0][f]+' 100 100)">'+path(ref(1),ref(2),2.4,'translate(90 101.5) rotate(-4) scale(.949 .968) translate(-100 -100)','opacity=".918"')+path(ref(0),ref(2),2.1)+path(ref(3),'none',0)+'<path d="'+shine[f]+'" fill="#fff" opacity=".83"/></g></svg>'
 }
 let passed=false,lit='',dragged=-1e9;
 // 끌고 난 손을 놓을 때 따라오는 누름은 그 초로 가라는 뜻이 아니다
 $('segTrack').addEventListener('click',e=>{if(performance.now()-dragged<250){e.stopPropagation();e.preventDefault()}},true);
 // now: {m, tree, t, d, seek(초), trim(순간, 바뀐 칸), whole(영상 전체로 보는 중)}
 function seg(track,{m,tree,t,d,seek,trim,free}){
  if(track.querySelector('.grab.on'))return;
  const part=(a,b,cls)=>{const i=el('i',cls);i.style.left=a/d*100+'%';i.style.width=Math.max(.6,(b-a)/d*100)+'%';return i},end=m.end>0?Math.min(m.end,d):d,hit=Number.isFinite(m.hit)?m.hit:m.start,ahead=Math.min(m.start,Math.max(0,hit-4)),key=['w',m.momentKey,Math.round(d),m.start,m.end,m.shape||'',(m.memo&&Array.isArray(m.ticks)?m.ticks:[]).map(x=>x.t).join(),document.getElementById('letter')?.dataset.view||''].join(' ');
  if(track.dataset.k!==key){
   track.dataset.k=key;const kids=[];
   if(d){
    const sel=part(m.start,end,'sel');kids.push(...tree.moments.filter(x=>x.id===m.id&&x!==m&&!x.whole).map(x=>part(x.start,Math.min(x.end,d),'mate')),sel);
    // 재생바의 메모 표시: 테이프 모양, 붙이기 보기에서는 테이프와 같은 형광색(디자인 11판 tree.js drawSeg)
    for(const x of (m.memo&&Array.isArray(m.ticks)?m.ticks:[]).filter(x=>Number.isFinite(x.t)&&x.t<d)){const b=button('memoDot','',e=>{e.stopPropagation();seek(x.t);NoteWide.focus(x.t)},T('note')+' '+cutTime(Math.floor(x.t)));b.type='button';b.style.left=x.t/d*100+'%';const c=NoteWide.tint(x.t);if(c)b.style.setProperty('--tc',c);kids.push(b)}
    if(!m.whole){
     if(hit-ahead>=1){const i=el('i','lead');i.style.right=(1-hit/d)*100+'%';i.style.width='max(22px,'+(hit-ahead)/d*100+'%)';kids.push(i)}
     const pin=button('hitPin','',e=>{e.stopPropagation();seek(hit)},T('playFrom',cutTime(Math.floor(hit))));pin.type='button';pin.innerHTML=glyph(mood(m));pin.style.left=hit/d*100+'%';kids.push(pin);
     if(trim)kids.push(...['start','end'].map(side=>grip(track,tree,m,d,hit,side,sel,seek,trim)))
    }
    kids.push(el('i','head'))
   }
   const active=document.activeElement,keepG=active&&track.contains(active)&&active.classList.contains('grab')?(active.classList.contains('start')?'start':'end'):'',keepPin=!!(active&&track.contains(active)&&active.classList.contains('hitPin'));
   track.replaceChildren(...kids);passed=t>=hit;
   if(keepG){const g=track.querySelector('.grab.'+keepG);if(g)g.focus({preventScroll:true})}
   else if(keepPin){const p2=track.querySelector('.hitPin');if(p2)p2.focus({preventScroll:true})}
  }
  if(!d)return;
  track.lastChild.style.left=clamp(t/d,0,1)*100+'%';const pin=track.querySelector('.hitPin');
  if(pin&&t>=hit&&!passed&&t<hit+1.5){pin.classList.remove('strike');void pin.offsetWidth;pin.classList.add('strike')}
  passed=t>=hit;
  // 영상 전체로 볼 때 잡아 둔 띠를 지나면 그 한마디가 막대 아래에 뜬다. 재생기 위에는 놓지 않는다
  const x=free&&tree.moments.find(y=>y.id===m.id&&!y.whole&&t>=y.start&&t<(y.end||1e9)),now=x?x.momentKey:'';track.classList.toggle('inside',!!x);if(now===lit)return;lit=now;
  const note=x?LT.line(x):'';aside.hidden=!note;if(note){aside.textContent=note;aside.style.left=clamp(x.start/d*track.clientWidth-14,0,Math.max(0,$('seg').clientWidth-aside.offsetWidth))+'px'}
 }
 function grip(track,tree,m,d,hit,side,sel,seek,trim){
  const end=m.end>0?Math.min(m.end,d):d,first=side==='start'?m.start:end,g=el('b','grab '+side),val=v=>String(Math.round(v*10)/10);
  const lo=side==='start'?0:Math.min(d,hit+1),hi=side==='start'?Math.min(d,hit):d;
  g.style.left=first/d*100+'%';g.tabIndex=0;g.setAttribute('role','slider');g.setAttribute('aria-label',T(side==='start'?'segStart':'segEnd'));
  g.setAttribute('aria-valuemin',val(lo));g.setAttribute('aria-valuemax',val(hi));g.setAttribute('aria-valuenow',val(first));g.setAttribute('aria-valuetext',cutTime(first));
  g.onclick=e=>{e.stopPropagation();seek(hit)};
  g.onkeydown=e=>{
   if(e.target!==g||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
   const cur=tree.moments.find(x=>x.momentKey===m.momentKey)||m,curEnd=cur.end>0?Math.min(cur.end,d):d,curV=side==='start'?cur.start:curEnd;
   const min=side==='start'?0:Math.min(d,hit+1),max=side==='start'?Math.min(d,hit):d;
   const to=e.key==='Home'?min:e.key==='End'?max:e.key==='ArrowLeft'?curV-1:e.key==='ArrowRight'?curV+1:null;
   if(to===null)return;
   e.preventDefault();e.stopPropagation();
   const at=clamp(to,min,max);if(Math.abs(at-curV)<.05)return;
   trim(cur,{[side]:Math.round(at*10)/10},true);
  };
  g.onpointerdown=e=>{
   if(e.button)return;e.stopPropagation();e.preventDefault();const r=track.getBoundingClientRect(),id=e.pointerId;let v=first;g.classList.add('on');try{g.setPointerCapture(id)}catch{}
   const move=e=>{if(e.pointerId!==id)return;v=clamp((e.clientX-r.left)/r.width,0,1)*d;v=side==='start'?Math.min(v,hit):Math.max(v,Math.min(d,hit+1));const a=side==='start'?v:m.start,b=side==='end'?v:end;g.style.left=v/d*100+'%';g.setAttribute('aria-valuenow',val(v));g.setAttribute('aria-valuetext',cutTime(v));sel.style.left=a/d*100+'%';sel.style.width=(b-a)/d*100+'%'};
   const up=e=>{if(e.pointerId!==id)return;for(const n of ['pointermove','pointerup','pointercancel'])removeEventListener(n,n==='pointermove'?move:up);g.classList.remove('on');track.dataset.k='';if(Math.abs(v-first)>.3)dragged=performance.now();if(e.type==='pointerup'&&Math.abs(v-first)>.3)trim(m,{[side]:Math.round(v*10)/10})};
   addEventListener('pointermove',move);addEventListener('pointerup',up);addEventListener('pointercancel',up)
  };
  return g
 }

 // ---------- 단추에서 나오는 작은 창의 자리: 단추 아래, 모자라면 위. 재생기는 덮지 않는다 ----------
 // 자리가 모자라면 단추 여럿인 창은 가로로 눕힌다(flat). 그래도 모자라면 창 안에서 굴린다
 function seat(node,at,middle=false){
  node.classList.remove('flat');node.style.overflowY=node.style.maxWidth='';node.style.removeProperty('--room');if(!place(node,at,middle)&&node.id==='momentMenu'){node.classList.add('flat');place(node,at,middle)}
  // 재생기 옆 칸의 단추에서 나온 창이 재생기에 걸치면, 모양 고르기 창처럼 그 칸의 폭 안으로 줄여 다시 놓는다
  const s=$('seeStage').getBoundingClientRect(),r=at.getBoundingClientRect(),n=node.getBoundingClientRect();
  if(!s.height||r.left<s.right||!(n.left<s.right&&n.right>s.left&&n.top<s.bottom&&n.bottom>s.top))return;
  const left=s.right+6,room=innerWidth-10-left,c=getComputedStyle(node);
  node.style.maxWidth=room+'px';node.style.setProperty('--room',room-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)+'px');place(node,at,middle);
  node.style.left=Math.round(Math.max(left,Math.min(parseFloat(node.style.left),innerWidth-10-node.offsetWidth)))+'px'
 }
 function place(node,at,middle){
  let whole=true;const r=at.getBoundingClientRect(),s=$('seeStage').getBoundingClientRect(),w=node.offsetWidth,h=node.offsetHeight,gap=8;
  let x=clamp(middle?r.left+r.width/2-w/2:r.left,10,Math.max(10,innerWidth-w-10)),y=r.bottom+gap;node.style.maxHeight='';
  if(y+h>innerHeight-gap){
   const top=s.height&&x<s.right&&r.top>=s.bottom?s.bottom+4:gap,room=r.top-gap-top;
   if(h<=room)y=r.top-gap-h;
   else if(s.height&&innerWidth-s.right-gap*2>=w){x=Math.max(s.right+gap,Math.min(x,innerWidth-w-gap));y=Math.max(gap,innerHeight-h-gap);if(h>innerHeight-gap*2){node.style.maxHeight=innerHeight-gap*2+'px';node.style.overflowY='auto'}}
   else{whole=false;const low=innerHeight-r.bottom-gap*2,up=room>=low;node.style.maxHeight=Math.max(88,up?room:low)+'px';node.style.overflowY='auto';y=up?r.top-gap-Math.max(88,room):r.bottom+gap}
  }
  if(!node.style.maxHeight&&h>innerHeight-gap*2){node.style.maxHeight=innerHeight-gap*2+'px';node.style.overflowY='auto';y=gap}
  node.style.left=Math.round(x)+'px';node.style.top=Math.round(y)+'px';return whole
 }

 // 트리를 열거나 내용이 바뀔 때
 function frame(t){
  rowsOff();drawVisit(t);make.hidden=!((on()||phone())&&!t.mine&&!t.mix&&!t.draft);if(on())void readLike(t)
 }
 // 순간을 고르거나 다시 그릴 때
 function paint(t,m,{side,auto:go,out,span}){
  $('treePage').classList.toggle('worn',!t.mine&&TreePage.tried);      // 남의 트리를 내 화면에서 바꿔 본 때(디자인의 tried)
  const v=on(),origin=()=>{$('seeOut').hidden=!out;if(out){$('seeOut').href=out;$('seeOut').textContent=T('original')}};drawGauge(t,side==='days');drawBar(t);drawStamp(t,m);drawRow(t,m);if(!v){if(phone())origin();return}today(true);
  $('treeDays').hidden=!gauge.hidden;$('seeCount').classList.toggle('away',!gauge.hidden);
  auto.hidden=false;auto.replaceChildren(el('span','long',T('autoLong')),el('span','brief',T('autoShort')),' '+T(go?'on':'off'));auto.setAttribute('aria-pressed',String(go));
  whole.hidden=!!m.whole||!!m.out||!!m.kind&&m.kind!=='youtube'&&!TikTok51.is(m);whole.setAttribute('aria-pressed',String(span==='whole'));
  origin()
 }
 return {on,phone,old,care,menu:rowsOn,chips,ask,fit,frame,paint,seg,seat,daysPanel,noMemo,DOWN,watch:f=>turns.push(f),use(a){api=a},get only(){return on()||phone()?k:-1},get ease(){return ease},setOnly(v,quiet=false){if(k===v)return;k=v;sig='';if(!quiet)api.only?.(v);else if(on())drawBar(TreePage.tree)},free(){k=-1;sig=''},rest(){aside.hidden=true;lit='';$('segTrack').classList.remove('inside')},drop(){shutSay();rowsOff();k=-1;mark='';love={key:''};like.hidden=true}}
})();
