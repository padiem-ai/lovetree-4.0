// 확정 디자인 v7.12 의 달력(limone/views/calendar.js) 그대로. 폭 761px 이상과 휴대폰의 트리 화면(디자인 11판의 휴대폰 갈래, ph)에서 쓴다(shapes.js). 5.1 은 저장 · 기념일 · 메모지 한도 · 나만 본다는 알림 · 차례 바꾸기만 이었다.
import {mount,swap,pocket} from '../common.js';
import {photo,esc} from '/v5/limone/views/kit.js';
import {attachDayNotes,saveDayNotes,MAX_DAY,MAX_TREE,totalOf} from '../daynotes.js';
import {memoDraft,memoMember} from './keep.js';
import {photoSeat} from './seat.js';
// 달력. 움직임의 원본: 37_기억달력_메모리패드 (updateMesh 272 · setBreaks 268 · resetMesh 289 · commitTear 312)
// 종이는 가로 띠 열넷: 아래쪽일수록 손을 더 따라오고 가운데가 불룩해진다. 위쪽 실 열한 가닥이 잡은 데부터 끊어진다.
// 58% 를 넘기면 뜯기고, 덜 끌면 0.62초에 제자리로 돌아온다.
// 종이의 줄 위를 누르면 바로 쓴다(그 순간의 메모). 메모가 쓰인 장은 종이째 떼어 둔 메모의 서랍으로 날아가고, 빈 장은 옆에 쌓인다.
const ROWS=14,SHADE=['#fff3a6','#ffd0dc','#cfeccb','#cfe3ff'];      // SHADE: 메모지 네 색(141번)
const keyOf=v=>{const d=new Date(v);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
export function draw(host,tree,o){
 memoMember();
 // 휴대폰의 트리 화면(디자인 11판 calendar.js 의 P0 · mine0 · talk0): 속마음이 없는 남의 순간은 줄 자리에 댓글이 흐르고, 댓글도 없으면 첫 댓글을 권한다.
 const ph=pocket(o.mode),P0=ph&&typeof TreePage!=='undefined'&&!!TreePage.tree,mine0=P0&&TreePage.tree.mine&&!TreePage.tree.mix,talk0=m=>TreePage.tree.moments.find(x=>x.momentKey===m.momentKey)?.comments||0;
 if(!host.sayOn)host.sayOn=!host.addEventListener('click',e=>{if(!e.target.closest?.('.calNone'))return;e.stopPropagation();globalThis.Pocket51?.say()},true);
 const own=!!o.onAnniversary;mount(host,tree,o,'calendar',({tile,selected,mascot,n,items,can})=>{      // own: 메모 · 메모지 · 날 정하기는 주인만
 const day=v=>{const d=new Date(v);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())},when=m=>m.at||0,first=Math.min(...items.map(when).filter(Boolean)),on=i=>when(items[i]);      // on: 달 칸에 놓을 날. 담은 날이 없는 순간은 놓지 않는다(지어내지 않음)
 const date=v=>new Intl.DateTimeFormat(document.documentElement.lang||'ko',{month:'long',day:'numeric',weekday:'long'}).format(v);
 // 7차(100번 3-4): 숫자는 오너가 정한 "처음 빠진 날"(tree.anniversaryDate, D+1 = 그날)부터 센다. 정하지 않았으면 세지 않는다(지어내지 않음).
 const love=/^\d{4}-\d{2}-\d{2}$/.test(tree.anniversaryDate||'')?Date.UTC(...tree.anniversaryDate.split('-').map((v,i)=>+v-(i===1))):0,from=love||(Number.isFinite(first)?day(first):0),dn=t=>{if(!from)return '';const k=Math.round((day(t)-from)/86400000);return k<0?T('calBefore',-k):T('calSince',k+1)};
 const leaf=(i,k)=>{const m=items[i],t=when(m);return '<div class="leafday '+k+'"><b class="calHead">'+esc(t?dn(t)||date(t):T('nthMoment',i+1))+'</b>'+(t&&dn(t)?'<small class="calDate">'+esc(date(t))+'</small>':'')+(m.uploaded?'<small class="up">'+esc(m.uploaded)+'</small>':'')+tile(i,'',o.mode==='full')+(P0&&!m.memo&&!mine0?k==='top'&&talk0(m)?'<i class="lines calSay" data-feed></i>':k==='top'?'<button class="lines calSay calNone">'+esc(T('pt_firstTalk'))+'</button>':'<i class="lines calSay"></i>':m.memo||own?'<p class="lines'+(own?' can':'')+'" data-key="'+m.momentKey+'">'+esc(m.memo)+'</p>':'')+'</div>'};
 const torn=(tree.torn||[]).map(k=>items.find(m=>m.momentKey===k)).filter(Boolean);
 return '<div class="pad">'+(n>1?leaf((selected+1)%n,'under'):'')+leaf(selected,'top')+'<div class="mesh" hidden></div><div class="threads" hidden>'+'<i></i>'.repeat(11)+'</div><div class="rings"><i></i><i></i></div><div class="stuck">'+mascot+'</div></div><button class="torn-pile'+(torn.length?'':' none')+'" aria-label="'+T('tornPages',torn.length)+'">'+torn.slice(-3).map((m,i)=>'<i style="--k:'+i+'">'+photo(m)+'</i>').join('')+'<b>'+(torn.length||'')+'</b></button>'+(n>1?'<button class="tear">'+T('tearAPage')+'</button>':'')+(torn.length&&can?'<button class="untear">'+T('untear')+'</button>':'')+(P0&&(items[selected].memo||mine0)&&talk0(items[selected])?'<i class="calFeed'+(torn.length?' pile':'')+'" data-feed></i>':'')+month()
 // 141번: 날마다 붙이는 메모지(looks.dayNotes = {'2026-12-22':[{t:글,c:색}]}). 전체 보기에서 쓰고, 다른 날로 끌면 옮겨 붙는다. 나만 본다.
 function papers(k,list){
  if(!own||ph)return '';const [y,m,d]=k.split('-').map(Number),name=new Intl.DateTimeFormat(document.documentElement.lang||'ko',{month:'long',day:'numeric'}).format(new Date(y,m-1,d));
  if(o.mode!=='full')return '<button class="dmGo">'+(list.length?esc(T('dayNoteStuck',list.length)+' · '+list[0].t):esc(T('dayNoteGo')))+'</button>';
  return '<section class="dayMemo" data-for="'+k+'" data-date="'+k+'" aria-label="'+esc(T('dayNoteTitle'))+'"><header class="dmHead"><b>'+name+'</b><span class="dmOnly">'+esc(T('onlyYouCanSeeThis'))+'</span><span class="dmCount">'+list.length+' / '+MAX_DAY+'</span>'+'<button class="dmAdd">'+esc(T('dayNoteAdd'))+'</button>'+'</header><div class="dmRow">'+list.map((x,i)=>'<div class="stk" tabindex="0" role="group" aria-label="'+esc(x.t)+'" data-k="'+i+'" style="--c:'+SHADE[x.c%4||0]+';--r:'+[-1.6,1.2,-.6,1.8][i%4]+'deg"><p>'+esc(x.t)+'</p>'+'<button data-tint aria-label="'+esc(T('dayNoteTint'))+'"></button><button data-off aria-label="'+esc(T('dayNoteOff'))+'">×</button>'+'</div>').join('')+(list.length?'':'<p class="dmNone">'+esc(T('dayNoteHere'))+'</p>')+'</div><p class="dmMsg" role="status"></p></section>'
 }
 // 달 칸: 순간을 담은 날에 그 순간 썸네일, 처음 빠진 날에 "그날" 도장. 위에 오늘의 D+n(날을 안 정했으면 내 트리에만 작은 [♥ 날 정하기]).
 function month(){
  if(host.calSel!==selected||ph&&host.calKey!==tree.key){host.calSel=selected;host.calKey=tree.key;host.calAt=null;host.calDay=''}
  const base=new Date(host.calAt??(on(selected)||Date.now()));host.calBase=base.getTime();const y=base.getFullYear(),mo=base.getMonth(),days=new Date(y,mo+1,0).getDate(),lead=new Date(y,mo,1).getDay();
  const by=new Map();items.forEach((m,i)=>{const t=on(i);if(!t)return;const d=new Date(t);if(d.getFullYear()===y&&d.getMonth()===mo){const k=d.getDate();if(!by.has(k))by.set(k,[]);by.get(k).push(i)}});for(const list of by.values())list.sort((a,b)=>on(a)-on(b)||a-b);      // 그날 가장 처음 담은 순간이 앞
  const notes=own&&tree.dayNotes||{},chosen=host.calDay||(on(selected)?keyOf(on(selected)):keyOf(Date.now()));
  const pick=on(selected)?new Date(on(selected)):null,today=new Date();
  let cells='<i></i>'.repeat(lead);
  for(let d=1;d<=days;d++){const at=by.get(d)||[],u=Date.UTC(y,mo,d),dk=keyOf(new Date(y,mo,d)),mine=notes[dk]||[],sel=pick&&pick.getFullYear()===y&&pick.getMonth()===mo&&pick.getDate()===d;
   cells+='<button class="cd'+(at.length?' has':'')+(sel?' on':'')+(u===love?' love':'')+(today.getFullYear()===y&&today.getMonth()===mo&&today.getDate()===d?' today':'')+(host.calDay===dk?' pick':'')+'" data-date="'+dk+'"'+(at.length?' data-day="'+at.join(',')+'" data-pick="'+at[0]+'"':own?'':' tabindex="-1"')+(at.length?' aria-label="'+esc(LT.list(new Date(y,mo,d).toLocaleDateString(document.documentElement.lang||undefined,{month:'long',day:'numeric'}),at.length>1?T('itemsN',at.length):'',items[at[0]].label||T('nthMoment',at[0]+1)))+'" aria-pressed="'+sel+'"':'')+'>'+(at.length?photo(items[at[0]]):'')+'<b>'+d+'</b>'+(at.length?'<u>'+at.length+'<s>'+esc(T('calPiece'))+'</s></u>':'')+(mine.length?'<i class="nt" style="--c:'+SHADE[mine[0].c%4||0]+'">'+(mine.length>1?mine.length:'')+'</i>':'')+(u===love?'<em aria-label="'+T('thatDay')+'">♥</em>':'')+'</button>'}
  const dd='<small>'+esc(T('calHeart'))+'</small> '+T('calDayN',Math.round((Date.UTC(today.getFullYear(),today.getMonth(),today.getDate())-from)/86400000)+1),head=love?own?'<button class="dday" aria-expanded="false" aria-label="'+T('loveEdit')+'">'+dd+'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button><div class="loveMenu" hidden><button data-love="fix">'+T('loveEdit')+'</button><button data-love="off">'+T('loveOff')+'</button></div>':'<strong class="dday">'+dd+'</strong>':(from?'<strong class="dday">'+dd+'</strong>':'')+(own?'<button class="setLove">'+T('setLoveDay')+'</button>':'');
  return '<div class="calMonth"><button class="calSwap">'+esc(T(host.calView==='month'?'calToPad':'calToMonth'))+'</button><div class="cmTop">'+head+'<span class="cmNav"><button class="cmPrev" aria-label="'+esc(T('prevMonth'))+'">‹</button><b>'+y+'.'+String(mo+1).padStart(2,'0')+'</b><button class="cmNext" aria-label="'+esc(T('nextMonth'))+'">›</button></span></div><div class="cmGrid">'+cells+'</div>'+papers(chosen,notes[chosen]||[])+(own?'<input class="loveIn" aria-label="'+esc(T('setLoveDay'))+'" type="date" hidden'+(love?' value="'+tree.anniversaryDate+'"':'')+'>':'')+'</div>'
 }
},ctx=>{
 const {move,selected,n,items,can,onLook}=ctx;
 // 휴대폰: [뜯기] · [붙이기] 는 짧은 이름으로 종이 위에 둔다(디자인 11판)
 host.classList.toggle('ph11',ph);
 if(ph)for(const [q,t] of [['.tear','tear'],['.untear','untear']]){const b=host.querySelector(q);if(b){b.ariaLabel=b.textContent;b.textContent=globalThis.Pocket51?.words?.[t]||b.textContent;host.querySelector('.pad').append(b)}}
 // 전체 보기: 사진 자리에서 바로 튼다(재생기 하나). 종이를 뜯으면 거둔다.
 const play=photoSeat(host,()=>host.querySelector('.top .node'),()=>host.classList.contains('tearing')),key=items[selected].momentKey;
 host.leave=()=>{play.off();play.drop?.()};host.esc=()=>{if(!play.seat.classList.contains('large'))return false;play.large(false);return true};
 // 제자리에서 도는 중에 순간이 바뀌면(끝까지 봐서 다음으로 · 다른 날 · 뜯긴 더미) 새 사진 자리로 따라가 그 자리에서 이어 튼다(디자인 v7.12 의 InPlay). 자리를 거두면 재생기가 전체 보기에서 숨은 왼쪽 칸으로 옮겨 가 소리만 난다.
 if(o.mode!=='full')play.off();else if(play.key&&play.key!==key)play.sit(key);
 // 재생기가 꺼지면 빈 자리를 사진 위에 두지 않는다(트리가 재생기를 켜고 끌 때마다 host.lit 을 부른다): 틀지 않고 넘겼으면 거두고, 볼 수 없는 영상이면 다음 순간으로 넘어가 이어 틀 때까지 자리만 숨긴다.
 host.lit=()=>queueMicrotask(()=>{
  if(!play.key||!host.isConnected)return;const on=!!document.getElementById('treeShape')?.classList.contains('playing'),here=on&&!!play.slot.firstElementChild;      // here: 재생기가 이 자리에서 켜져 있다(가운데 창으로 옮겨 가 도는 것이 아니다)
  if(here){if(play.seat.hidden){play.seat.hidden=false;play.follow()}}else if(on||TreePage.now?.out)play.seat.hidden=true;else play.off()
 });if(play.key)host.lit();
 if(o.mode==='full'&&!ph){const b=host.querySelector('.top .node');b.onclick=()=>{if(!items[selected].out)play.sit(key);o.onPick(selected)}}
 const inPlace=i=>{if(o.mode==='full'&&!ph&&!play.key&&!items[i]?.out)play.sit(items[i].momentKey);return i};
 const top=host.querySelector('.top'),mesh=host.querySelector('.mesh'),threads=host.querySelector('.threads'),quick=matchMedia('(prefers-reduced-motion:reduce)').matches;let moved=false,busy=false,p=0;
 const note=()=>items[selected].memo;
 const keep=list=>{tree.torn=list;if(can)onLook({torn:list})};
 function lift(){
  if(!mesh.hidden)return;
  const type=getComputedStyle(top),font=getComputedStyle(top.querySelector('b')).fontSize;
  mesh.replaceChildren(...Array.from({length:ROWS},(_,row)=>{
   const s=top.cloneNode(true);s.className='leafday strip';s.style.padding=type.padding;s.style.gap=type.gap;s.querySelector('b').style.fontSize=font;s.querySelectorAll('[data-slip]').forEach(x=>x.removeAttribute('data-slip'));
   s.inert=true;
   s.style.clipPath='inset('+(row?row/ROWS*100-.16+'%':parseFloat(type.borderTopWidth)+1+'px')+' -2% '+(row===ROWS-1?-6:(ROWS-row-1)/ROWS*100-.16)+'% -2%)';return s
  }));
  mesh.hidden=threads.hidden=false;top.style.opacity=0;host.classList.add('tearing')
 }
 // 띠의 윗변과 아랫변을 같은 식으로 구해 이어 붙인다. 실이 끊어질수록 종이 윗변도 내려온다(그만큼 실이 늘어난다).
 function bend(dx,dy,grab){
  const side=grab<.5?-1:1,W=top.offsetWidth,H=top.offsetHeight,k=Math.min(1,W/390),h=H/ROWS,off=Math.min(1,Math.max(0,(p-.16)/.5))*.6;
  const at=t=>{const hinge=off+(1-off)*t**1.52,bulge=Math.sin(t*Math.PI);return {x:dx*hinge+side*bulge*p*13*k,y:t*H+dy*hinge-bulge*p*7*k,r:Math.tan((dx*.038*hinge+side*bulge*p*1.5)*Math.PI/180),s:1-bulge*p*.025}};
  [...mesh.children].forEach((s,row)=>{
   const a=at(row/ROWS),b=at((row+1)/ROWS),y0=row*h,c=(b.x-a.x)/h,d=(b.y-a.y)/h;
   s.style.transform='matrix('+[a.s,a.r,c,d,W/2*(1-a.s)+a.x-c*y0,a.y-a.r*W/2-d*y0].map(v=>v.toFixed(4))+')';
   s.style.setProperty('--fold',(Math.sin((row+.5)/ROWS*Math.PI)*p*.1).toFixed(3))
  });
  const mid=Math.round(grab*10);threads.style.setProperty('--pull',(1+Math.max(0,dy*off)/15).toFixed(2));[...threads.children].forEach((t,i)=>t.classList.toggle('broken',p>.16+Math.abs(i-mid)*.055))
 }
 const clear=()=>{mesh.hidden=threads.hidden=true;mesh.replaceChildren();top.style.opacity='';host.classList.remove('tearing')};
 function back(){
  busy=true;for(const s of mesh.children)s.animate([{transform:s.style.transform},{transform:'matrix(1,0,0,1,0,0)'}],{duration:quick?1:620,easing:'cubic-bezier(.2,.86,.26,1)',fill:'forwards'});
  [...threads.children].forEach(t=>t.classList.remove('broken'));setTimeout(()=>{busy=false;clear();o.hold(false)},quick?1:620)
 }
 // 뜯긴 장은 그대로 들려 쌓인 더미로 날아간다.
 function tear(dx){
  play.off();busy=true;const root=host.getRootNode(),base=(root.host||host).getBoundingClientRect(),r=top.getBoundingClientRect(),key=items[selected].momentKey,away=false,to=away?drawer():host.querySelector('.torn-pile').getBoundingClientRect();
  const fly=document.createElement('div');fly.className='flyer';fly.style.cssText='left:'+(r.left-base.left)+'px;top:'+(r.top-base.top)+'px;width:'+r.width+'px;height:'+r.height+'px';
  fly.append(mesh);threads.hidden=true;host.after(fly);const s=to.width/r.width;
  fly.animate([{transform:'none'},{transform:'translate('+(to.left-r.left)*.34+'px,'+((to.top-r.top)*.3-34)+'px) rotate('+(dx<0?-8:8)+'deg) scale('+(1+s)/1.7+')',offset:.42},{transform:'translate('+(to.left-r.left)+'px,'+(to.top-r.top)+'px) rotate('+(dx<0?-14:14)+'deg) scale('+s+')',opacity:1,offset:.92},{transform:'translate('+(to.left-r.left)+'px,'+(to.top-r.top)+'px) rotate('+(dx<0?-14:14)+'deg) scale('+s+')',opacity:0}],{duration:quick?1:1250,easing:'cubic-bezier(.3,.1,.2,1)',fill:'forwards'}).onfinish=()=>fly.remove();
  setTimeout(()=>{o.hold(false,true);if(away){if(n>1)move(selected+1);o.onTear(key,quick?1:900);return}keep([...(tree.torn||[]).filter(k=>k!==key),key]);move(selected+1)},quick?1:260)
 }
 // 서랍의 손잡이. 아직 없으면 모양 칸의 오른쪽 위(폰은 아래).
 function drawer(){
  const tab=document.getElementById('trayTab'),r=tab.getBoundingClientRect();if(r.width)return {left:r.left,top:r.top,width:Math.min(r.width,64)};
  const c=host.getBoundingClientRect();return innerWidth<=760?{left:c.left+c.width/2-24,top:c.bottom-20,width:48}:{left:c.right-60,top:c.top+12,width:48}
 }
 // 줄 위를 누르면 그 자리에서 쓴다. Enter 나 바깥을 누르면 남고, Esc 는 그만둔다.
 const paper=top.querySelector('.lines.can');
 // 앞장에 있는 내 메모만 자판으로 연다. 밑장과 뜯는 동안의 복사본은 건너뛴다.
 if(paper){
  paper.tabIndex=0;
  paper.setAttribute('role','button');
  paper.ariaLabel=paper.textContent||T('note');
  paper.addEventListener('keydown',e=>{
   if(paper.isContentEditable||e.isComposing||!['Enter',' '].includes(e.key))return;
   e.preventDefault();
   e.stopPropagation();
   write()
  })
 }
 function write(){
  if(!paper||paper.isContentEditable||busy)return;
  const draft=memoDraft(key,tree.title,text=>{
   items[selected].memo=text;
   // 앞선 실패가 지금 쓰고 있는 줄을 덮지 않는다.
   if(paper.isContentEditable)return;
   paper.textContent=text;
   paper.ariaLabel=text||T('note')
  });
  if(!draft)return;
  paper.textContent=draft.text;
  o.hold(true);
  paper.setAttribute('role','textbox');
  paper.ariaLabel=T('note');
  paper.contentEditable='plaintext-only';
  paper.classList.add('editing');
  paper.focus();
  getSelection().selectAllChildren(paper);
  getSelection().collapseToEnd();
  const done=async(save,back)=>{
   paper.onblur=paper.onkeydown=null;
   paper.contentEditable='false';
   paper.setAttribute('role','button');
   paper.classList.remove('editing');
   const text=save?paper.textContent.trim().slice(0,2000):null;
   o.hold(false);
   if(back)paper.focus({preventScroll:true});
   if(!await draft.finish(text))return;
   // 저장으로 달력을 다시 그렸을 때만 새 앞장으로 잇는다. 다른 곳을 눌렀으면 따라가지 않는다.
   if(!back||paper.isConnected||document.activeElement!==document.body)return;
   const line=host.querySelector('.leafday.top .lines.can');
   if(line?.dataset.key===key)line.focus({preventScroll:true})
  };
  paper.onblur=()=>done(true,false);
  paper.onkeydown=e=>{
   e.stopPropagation();
   if(e.isComposing||!(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey))return;
   e.preventDefault();
   void done(e.key==='Enter',true)
  }
 }
 top.onpointerdown=e=>{
  if(e.target.closest('.editing'))return;const line=e.target.closest('.lines.can');
  if(line)top.addEventListener('pointerup',()=>setTimeout(()=>{if(!moved)write()}),{once:true});moved=false;
  if(e.button||n<2&&!note()||busy||e.target.closest('.slip'))return;
  const x0=e.clientX,y0=e.clientY,r=top.getBoundingClientRect(),grab=(x0-r.left)/r.width,long=Math.min(245,r.height*.52);let dx=0;moved=false;p=0;
  top.onpointermove=e=>{
   dx=e.clientX-x0;let dy=e.clientY-y0;
   if(!moved){if(Math.hypot(dx,dy)<6)return;moved=true;o.hold(true);lift();try{top.setPointerCapture(e.pointerId)}catch{}}
   if(dy<0)dy*=.18;p=Math.min(1.15,(Math.max(0,dy)+Math.abs(dx)*.13)/long);bend(dx,dy,grab)
  };
  top.onpointerup=top.onpointercancel=e=>{
   top.onpointermove=top.onpointerup=top.onpointercancel=null;if(!moved)return;
   if(p>=.58&&e.type==='pointerup')tear(dx);else back()
  }
 };
 top.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 const b=host.querySelector('.tear');
 if(b)b.onclick=()=>{
  if(busy)return;if(play.key){TreePage.rest();play.off()}busy=true;o.hold(true);lift();const t0=performance.now(),k=top.offsetHeight/560,way=1;
  const run=now=>{const t=Math.min(1,(now-t0)/(quick?1:980)),ease=1-(1-t)**3;p=ease*.78;bend(way*38*ease,176*k*ease,.62);if(t<1)requestAnimationFrame(run);else setTimeout(()=>tear(1),quick?1:120)};requestAnimationFrame(run)
 };
 // 달 칸 다루기
 swap(ctx,'.cd.has','.cd.has');      // 순간이 있는 날을 다른 날에 끌어 놓으면 둘의 차례가 바뀐다(담은 날은 그대로)
 const cm=host.querySelector('.calMonth');
 if(cm){
  host.classList.toggle('monthly',host.calView==='month');cm.querySelector('.calSwap').onclick=()=>{host.calView=host.calView==='month'?'':'month';draw(host,tree,o)};
  size();cm.onpointerdown=e=>e.stopPropagation();if(ph&&host.calDay&&own)attachDayNotes(host,tree,o,ctx,()=>draw(host,tree,o),true);else papers2();
  cm.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{const list=b.dataset.day.split(',').map(Number),k=list.indexOf(selected),to=list[(k+1)%list.length];if(to===selected&&host.calDay){host.calDay='';draw(host,tree,o);return}host.calAt=null;host.calDay='';move(inPlace(to))});
  cm.querySelectorAll('.cd:not([data-day]):not([tabindex])').forEach(b=>b.onclick=()=>{host.calAt=host.calBase;host.calDay=b.dataset.date;draw(host,tree,o)});      // 휴대폰에서도 이 달력 안에 날짜 메모지를 펼친다
  const shift=d=>{const b=new Date(host.calBase||Date.now());host.calAt=new Date(b.getFullYear(),b.getMonth()+d,1).getTime();draw(host,tree,o)};
  cm.querySelector('.cmPrev').onclick=()=>shift(-1);cm.querySelector('.cmNext').onclick=()=>shift(1);
  const set=cm.querySelector('.setLove'),inp=cm.querySelector('.loveIn');
  const menu=cm.querySelector('.loveMenu'),say=v=>o.onAnniversary(v),open=v=>{menu.hidden=!v;cm.querySelector('.dday').setAttribute('aria-expanded',String(v))},ask=()=>{if(menu){menu.replaceChildren(inp);open(true)}inp.hidden=false;inp.classList.add('ghost');try{inp.showPicker()}catch{inp.classList.remove('ghost');inp.focus()}};
  if(inp){if(set)set.onclick=ask;inp.onchange=()=>{if(/^\d{4}-\d{2}-\d{2}$/.test(inp.value))say(inp.value)}}
  if(menu){cm.querySelector('.dday').onclick=()=>open(menu.hidden);menu.querySelector('[data-love=fix]').onclick=ask;menu.querySelector('[data-love=off]').onclick=()=>{open(false);say('')}}
 }
 // 칸의 크기에 맞춘다: 세로로 긴 화면은 종이 아래에 달, 가로로 긴 화면은 옆에 달(141번)
 function size(){
  const root=host.getRootNode(),b=root.host||host,W=b.clientWidth,H=b.clientHeight;if(!W||!H||o.mode!=='full')return;
  const rows=Math.ceil((cm.querySelector('.cmGrid').children.length)/7),strip=ph&&W<=760&&!host.calDay?0:own||cm.querySelector('.dayMemo')?148:0,tall=H>W*.98,foot=78,rest=66+strip+rows*4,paper=.83;let mw,pw;
  // 폰: 뜯는 종이의 키는 거의 정해져 있다. 남는 자리에 달을 넣고, 자리가 모자라면 하나씩 보고 단추로 바꾼다(올렸다 내렸다 하지 않는다)
  if(ph&&tall&&W<=760&&!host.calDay){const lines=own||note(),pad=lines?338:324,c=(H-64-46-pad-62-rows*4)/rows,one=c<25,box=Math.min(W*.94,420);mw=box;pw=Math.min(W*.94,lines?344:374);host.classList.add('sized','nopaper');host.classList.toggle('tall',true);host.classList.toggle('padonly',one&&host.calView!=='month');host.classList.toggle('monthonly',one&&host.calView==='month');host.style.setProperty('--mw',Math.round(mw)+'px');host.style.setProperty('--pw',Math.round(pw)+'px');host.style.setProperty('--ca',one?'1':(((mw-28)/7)/Math.min((mw-28)/7,c)).toFixed(2));return}
  if(tall){mw=Math.min(W*.9,760);const room=H-foot-34;for(;mw>250;mw-=10){pw=Math.min(W*.86,620,(room-rest-(mw-28)/7*rows)/paper);if(pw>=Math.min(W*.6,mw*.62))break}if(pw<230){host.classList.add('low');mw=W*.92;pw=W*.8;let late=0;host.querySelector('.canvas').onscroll=()=>{clearTimeout(late);late=setTimeout(()=>typeof Pal!=='undefined'&&Pal.dodge(),220)}}}
  else{mw=Math.max(250,Math.min(W*.44,680,(H-104-rest)/rows*7+28));pw=Math.min(W*.48,600,(H-foot-40)/paper)}
  host.classList.remove('nopaper','padonly','monthonly');host.classList.add('sized');host.classList.toggle('tall',tall);host.style.setProperty('--mw',Math.round(mw)+'px');host.style.setProperty('--pw',Math.round(pw)+'px')
 }
 function papers2(){
  const go=cm.querySelector('.dmGo');if(go)go.onclick=()=>document.getElementById('seeBig')?.click();
  const box=cm.querySelector('.dayMemo');if(!box||!own)return;const k=box.dataset.for,mine=()=>[...((tree.dayNotes||{})[k]||[])];
  const msg=box.querySelector('.dmMsg'),tell=t=>{msg.textContent=t};
  // 저장은 메모지 칸만 따로 보낸다. 저장하지 못하면 앞의 모습으로 돌리고, 쓰던 글은 그대로 열어 둔다(5.1).
  const save=(part,again=true,draft=null)=>{const all={...(tree.dayNotes||{}),...part};for(const d of Object.keys(all))if(!all[d].length)delete all[d];
   const was=tree.dayNotes,t=TreePage.tree;tree.dayNotes=all;host.calDay=k;host.calAt=host.calBase;if(again)draw(host,tree,o);
   saveDayNotes(t,all).catch(e=>{if(tree.dayNotes!==all||TreePage.tree!==t)return;tree.dayNotes=was;host.dmDraft={k,i:-2,...draft,msg:T(['member_write_restricted','account_suspended'].includes(String(e?.code||''))?'sanctionBlocked':'pleaseTryAgain')};draw(host,tree,o)})};
  const full=d=>((tree.dayNotes||{})[d]||[]).length>=MAX_DAY?T('dayNoteDayFull'):'';
  const paperOf=()=>{const s=document.createElement('div');s.className='stk';s.style.setProperty('--c',SHADE[mine().length%4]);s.innerHTML='<p></p>';box.querySelector('.dmNone')?.remove();box.querySelector('.dmRow').append(s);s.scrollIntoView({block:'nearest',inline:'end'});return s};
  const adding=text=>type(paperOf(),v=>{const l=mine();v?save({[k]:[...l,{t:v,c:l.length%4}]},true,{i:-1,text:v}):draw(host,tree,o)},text);
  const editing=(s,i,text)=>type(s,v=>{const l=mine();if(v===l[i].t){draw(host,tree,o);return}if(v)l[i]={...l[i],t:v};else l.splice(i,1);save({[k]:l},true,{i,text:v})},text);
  const add=box.querySelector('.dmAdd');add.onclick=()=>{const no=full(k)||(totalOf(tree.dayNotes||{})>=MAX_TREE?T('dayNoteTreeFull'):'');if(no){tell(no);return}adding()};
  // 한 장 200자: 넘으면 알리고 그대로 열어 둔다.
  function type(s,done,text){const p=s.querySelector('p'),was=p.textContent;o.hold(true);s.classList.add('on');p.contentEditable='plaintext-only';if(text!==undefined)p.textContent=text;p.focus();getSelection().selectAllChildren(p);getSelection().collapseToEnd();
   const end=ok=>{const v=ok?p.innerText.trim():was;if(Array.from(v).length>200){tell(T('dayNoteTooLong'));return}p.onblur=p.onkeydown=null;p.contentEditable='false';s.classList.remove('on');o.hold(false);done(v)};p.onblur=()=>end(true);p.onkeydown=e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();end(true)}if(e.key==='Escape'){e.preventDefault();end(false)}}}
  box.querySelectorAll('.stk').forEach(s=>{const i=+s.dataset.k;
   s.onkeydown=e=>{if(e.target===s&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.stopPropagation();editing(s,i)}};
   s.querySelector('[data-off]').onclick=()=>{const l=mine();l.splice(i,1);save({[k]:l})};
   s.querySelector('[data-tint]').onclick=()=>{const l=mine();l[i]={...l[i],c:((l[i].c||0)+1)%4};save({[k]:l})};
   s.onpointerdown=e=>{if(e.button||s.classList.contains('on')||e.target.closest('button'))return;const x0=e.clientX,y0=e.clientY;let drag=false,to=null;
    s.onpointermove=e=>{const dx=e.clientX-x0,dy=e.clientY-y0;if(!drag){if(Math.hypot(dx,dy)<7)return;drag=true;o.hold(true);s.classList.add('fly');try{s.setPointerCapture(e.pointerId)}catch{}}s.style.translate=dx+'px '+dy+'px';const c=host.getRootNode().elementsFromPoint(e.clientX,e.clientY).find(x=>x.matches?.('.cd'));if(c!==to){to?.classList.remove('drop');to=c;to?.classList.add('drop')}};
    s.onpointerup=s.onpointercancel=e=>{s.onpointermove=s.onpointerup=s.onpointercancel=null;if(!drag){if(e.type==='pointerup')editing(s,i);return}o.hold(false);const d=to?.dataset.date;if(!d||d===k||e.type!=='pointerup'){draw(host,tree,o);return}if(full(d)){draw(host,tree,o);host.querySelector('.dmMsg').textContent=full(d);return}const l=mine(),[x]=l.splice(i,1);save({[k]:l,[d]:[...((tree.dayNotes||{})[d]||[]),x]},false);host.calDay=d;draw(host,tree,o)}}
  });
  const d=host.dmDraft;host.dmDraft=null;if(d&&d.k===k){tell(d.msg);if(d.i===-1)adding(d.text);else if(d.i>=0){const s=box.querySelectorAll('.stk')[d.i];if(s)editing(s,d.i,d.text)}}
 }
 const pile=host.querySelector('.torn-pile');
 const again=host.querySelector('.untear');if(again)again.onclick=()=>pile.onclick();
 pile.onclick=()=>{const list=[...(tree.torn||[])];if(!list.length)return;const i=items.findIndex(m=>m.momentKey===list.at(-1));list.pop();keep(list);move(inPlace(i<0?selected:i))}
})}
