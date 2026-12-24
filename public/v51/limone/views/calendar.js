import {mount,swap} from './common.js';
import {photo,esc} from '/v5/limone/views/kit.js';
import {attachDayNotes} from './daynotes.js';
// #3063 M4b: 5.1 달력. /v5/limone/views/calendar.js 를 뼈대로 쓰고 디자인 v6.24 의 달 칸 · D+n · 날 정하기/바꾸기/지우기 · 다시 붙이기를 얹었다. 날은 이미 있는 기념일 칸(anniversaryDate) 하나만 쓴다(looks.loveDay 를 따로 만들지 않는다).
// 달력. 움직임의 원본: 37_기억달력_메모리패드 (updateMesh 272 · setBreaks 268 · resetMesh 289 · commitTear 312)
// 종이는 가로 띠 열넷: 아래쪽일수록 손을 더 따라오고 가운데가 불룩해진다. 위쪽 실 열한 가닥이 잡은 데부터 끊어진다.
// 58% 를 넘기면 뜯겨 옆에 쌓이고, 덜 끌면 0.62초에 제자리로 돌아온다. 쌓인 장을 누르면 다시 올라온다.
const ROWS=14,DAY=864e5,two=v=>String(v).padStart(2,'0');
export function draw(host,tree,o){mount(host,tree,o,'calendar',({tile,selected,mascot,n,items,can})=>{
 const own=!!o.onAnniversary;      // 날 정하기와 메모 쓰기는 주인만. 남의 트리에서는 뜯기와 붙이기만 내 화면에서 해 본다
 const day=v=>{const d=new Date(v);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())},lang=document.documentElement.lang||undefined;
 // 수정목록 ⑤: 날짜 없는 순간(at 없음)은 오늘로 대신하지 않는다 — 그 장에 날짜를 적지 않고 달 칸에도 놓지 않는다.
 const date=m=>m&&m.at?new Date(m.at).toLocaleDateString(lang,{year:'numeric',month:'long',day:'numeric'}):'';
 // 숫자는 정한 날(그날이 D+1)부터 센다. 정하지 않았으면 첫 순간을 담은 날부터 센다.
 const love=/^\d{4}-\d{2}-\d{2}$/.test(tree.anniversaryDate||'')?Date.UTC(...tree.anniversaryDate.split('-').map((v,i)=>+v-(i===1))):0;
 const firstAt=items.map(m=>m?.at||0).filter(Boolean).sort((a,b)=>a-b)[0]||0,from=love||(firstAt?day(firstAt):0);
 const dn=t=>love&&day(t)>=love?'D+'+(Math.round((day(t)-love)/DAY)+1):'';
 const dayNo=t=>from&&day(t)>=from?Math.max(1,Math.round((day(t)-from)/DAY)+1):0;
 const leaf=(i,k)=>{const m=items[i],no=m?.at?dayNo(m.at):0;return '<div class="leafday '+k+'"><b class="calHead">'+esc(no?T('dayN',no):date(m)||T('nthMoment',i+1))+'</b>'+(m?.at?'<small class="calDate">'+esc(date(m))+'</small>':'')+(m?.at&&dn(m.at)?'<small class="calWhen">'+dn(m.at)+'</small>':'')+tile(i,'',o.mode==='full')+(m.memo||own?'<em class="slip write'+(m.memo?'':' blank')+'" data-slip="'+m.momentKey+'">'+esc(m.memo||T('note'))+'</em>':'')+'</div>'};
 const torn=(tree.torn||[]).map(k=>items.find(m=>m.momentKey===k)).filter(Boolean);
 return '<div class="pad">'+(n>1?leaf((selected+1)%n,'under'):'')+leaf(selected,'top')+'<div class="mesh" hidden></div><div class="threads" hidden>'+'<i></i>'.repeat(11)+'</div><div class="rings"><i></i><i></i></div><div class="stuck">'+mascot+'</div></div><div class="calKeys">'+(n>1?'<button class="tear">'+esc(T('tearAPage'))+'</button>':'')+(torn.length&&can?'<button class="untear">'+esc(T('untear'))+'</button>':'')+'<button class="torn-pile'+(torn.length?'':' none')+'" aria-label="'+esc(T('tornPages',torn.length))+'">'+torn.slice(-3).map((m,i)=>'<i style="--k:'+i+'">'+photo(m)+'</i>').join('')+'<b>'+(torn.length||'')+'</b></button></div>'+month()
 // 달 칸: 순간을 담은 날에 그 순간 그림과 차례 번호, 정한 날에 "그날" 도장. 위에 오늘의 D+n(정하지 않았으면 내 트리에만 [♥ 날 정하기]).
 function month(){
  if(host.calOf!==tree||host.calSel!==selected){host.calOf=tree;host.calSel=selected;host.calAt=null}
  const base=new Date(host.calAt??(items[selected].at||Date.now())),y=base.getFullYear(),mo=base.getMonth(),days=new Date(y,mo+1,0).getDate(),lead=new Date(y,mo,1).getDay(),now=day(Date.now()),sel=items[selected].at?day(items[selected].at):0,by=new Map();
  host.calBase=base.getTime();
  items.forEach((m,i)=>{if(!m.at)return;const d=new Date(m.at);if(d.getFullYear()===y&&d.getMonth()===mo){const k=d.getDate();if(!by.has(k))by.set(k,[]);by.get(k).push({i,at:m.at})}});
  for(const list of by.values())list.sort((a,b)=>a.at-b.at||a.i-b.i);   // 그날 가장 처음 담은 순간이 앞
  let cells='<i></i>'.repeat(lead);
  for(let d=1;d<=days;d++){
   const rows=by.get(d)||[],at=rows.map(x=>x.i),u=Date.UTC(y,mo,d),cls='cd'+(at.length?' has':'')+(at.length&&u===sel?' on':'')+(u===love?' love':'')+(u===now?' today':''),stamp=u===love?'<em>'+esc(T('thatDay'))+'</em>':'';
   if(!at.length){cells+='<span class="'+cls+'"><b>'+d+'</b>'+stamp+'</span>';continue}
   const i=rows[0].i,name=LT.list(new Date(y,mo,d).toLocaleDateString(lang,{month:'long',day:'numeric'}),at.length>1?T('itemsN',at.length):'',items[i].label||T('nthMoment',i+1));
   cells+='<button type="button" class="'+cls+'" data-day="'+at.join(',')+'" data-pick="'+i+'" aria-label="'+esc(name)+'" aria-pressed="'+(u===sel)+'">'+photo(items[i])+'<b>'+d+'</b><u>'+esc(T('itemsN',at.length))+'</u>'+stamp+'</button>'
  }
  const dd=love?'D+'+Math.max(1,Math.round((now-love)/DAY)+1):'';
  const head=love?own?'<button type="button" class="dday" aria-expanded="false" aria-label="'+esc(dd+' · '+T('loveEdit'))+'">'+dd+'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/></svg></button><div class="loveMenu" hidden><button type="button" data-love="fix">'+esc(T('loveEdit'))+'</button><button type="button" data-love="off">'+esc(T('loveOff'))+'</button></div>':'<strong class="dday">'+dd+'</strong>':own?'<button type="button" class="setLove">'+esc(T('setLoveDay'))+'</button>':'';
  const t=new Date(),today=t.getFullYear()+'-'+two(t.getMonth()+1)+'-'+two(t.getDate());
  return '<div class="calMonth"><button type="button" class="calSwap">'+esc(T(host.calView==='month'?'calToPad':'calToMonth'))+'</button><div class="cmTop">'+head+'<span class="cmNav"><button type="button" class="cmPrev" aria-label="'+esc(T('prevMonth'))+'">‹</button><b>'+y+'.'+two(mo+1)+'</b><button type="button" class="cmNext" aria-label="'+esc(T('nextMonth'))+'">›</button></span></div>'+(own?'<input class="loveIn" type="date" min="1950-01-01" max="'+today+'" aria-label="'+esc(T('setLoveDay'))+'" hidden value="'+(love?esc(tree.anniversaryDate):'')+'">':'')+'<div class="cmGrid">'+cells+'</div></div>'
 }
},ctx=>{
 const {move,selected,n,items,can,onLook}=ctx;
 const top=host.querySelector('.top'),mesh=host.querySelector('.mesh'),threads=host.querySelector('.threads'),quick=matchMedia('(prefers-reduced-motion:reduce)').matches;let moved=false,busy=false,p=0;
 const keep=list=>{tree.torn=list;if(can)onLook({torn:list})};
 function lift(){
  if(!mesh.hidden)return;
  const type=getComputedStyle(top),font=getComputedStyle(top.querySelector('b')).fontSize;
  mesh.replaceChildren(...Array.from({length:ROWS},(_,row)=>{
   const s=top.cloneNode(true);s.className='leafday strip';s.style.padding=type.padding;s.style.gap=type.gap;s.querySelector('b').style.fontSize=font;s.querySelectorAll('[data-slip]').forEach(x=>x.removeAttribute('data-slip'));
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
  busy=true;const root=host.getRootNode(),base=(root.host||host).getBoundingClientRect(),r=top.getBoundingClientRect(),to=host.querySelector('.torn-pile').getBoundingClientRect(),key=items[selected].momentKey;
  const fly=document.createElement('div');fly.className='flyer';fly.style.cssText='left:'+(r.left-base.left)+'px;top:'+(r.top-base.top)+'px;width:'+r.width+'px;height:'+r.height+'px';
  fly.append(mesh);threads.hidden=true;host.after(fly);const s=to.width/r.width;
  fly.animate([{transform:'none'},{transform:'translate('+(to.left-r.left)*.34+'px,'+((to.top-r.top)*.3-34)+'px) rotate('+(dx<0?-8:8)+'deg) scale('+(1+s)/1.7+')',offset:.42},{transform:'translate('+(to.left-r.left)+'px,'+(to.top-r.top)+'px) rotate('+(dx<0?-14:14)+'deg) scale('+s+')',opacity:1,offset:.92},{transform:'translate('+(to.left-r.left)+'px,'+(to.top-r.top)+'px) rotate('+(dx<0?-14:14)+'deg) scale('+s+')',opacity:0}],{duration:quick?1:1250,easing:'cubic-bezier(.3,.1,.2,1)',fill:'forwards'}).onfinish=()=>fly.remove();
  setTimeout(()=>{o.hold(false,true);keep([...(tree.torn||[]).filter(k=>k!==key),key]);move(selected+1)},quick?1:260)
 }
 top.onpointerdown=e=>{
  if(e.button||n<2||busy||e.target.closest('.slip'))return;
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
  if(busy)return;busy=true;o.hold(true);lift();const t0=performance.now(),k=top.offsetHeight/560,way=1;
  const run=now=>{const t=Math.min(1,(now-t0)/(quick?1:980)),ease=1-(1-t)**3;p=ease*.78;bend(way*38*ease,176*k*ease,.62);if(t<1)requestAnimationFrame(run);else setTimeout(()=>tear(1),quick?1:120)};requestAnimationFrame(run)
 };
 // 달 칸: 날을 누르면 그 순간으로(같은 날에 여럿이면 차례로), ‹ › 로 달을 넘긴다. 순간이 있는 날을 다른 날에 끌어 놓으면 둘의 차례가 바뀐다(담은 날짜는 그대로).
 const cm=host.querySelector('.calMonth');
 // #3181: 트리 화면의 옆 칸이 좁으면 날짜 달력과 뜯는 달력을 한 번에 하나씩 단추로 바꿔 본다(넓으면 단추가 없고 둘 다 보인다). 칸의 크기가 바뀌면 다시 그려지므로 여기서 잰다.
 const room=host.getRootNode().host,one=o.mode!=='full'&&!!room?.closest('#treeShape')&&(room.clientWidth<=400||room.clientWidth<=480&&room.clientHeight<=640);
 host.classList.toggle('oneCal',one);host.classList.toggle('monthly',one&&host.calView==='month');
 cm.querySelector('.calSwap').onclick=()=>{host.calView=host.calView==='month'?'':'month';draw(host,tree,o);host.classList.add('calm');host.querySelector('.calSwap').focus({preventScroll:true})};
 cm.querySelectorAll('[data-day]').forEach(b=>b.onclick=()=>{const list=b.dataset.day.split(',').map(Number),k=list.indexOf(selected);host.calAt=null;move(list[(k+1)%list.length])});
 const shift=d=>{const b=new Date(host.calBase);host.calAt=new Date(b.getFullYear(),b.getMonth()+d,1).getTime();draw(host,tree,o);host.classList.add('calm');host.querySelector(d<0?'.cmPrev':'.cmNext').focus({preventScroll:true})};
 cm.querySelector('.cmPrev').onclick=()=>shift(-1);cm.querySelector('.cmNext').onclick=()=>shift(1);
 swap(ctx,'.cd.has','.cd.has');
 // 날 정하기 · 바꾸기 · 지우기
 const set=cm.querySelector('.setLove'),inp=cm.querySelector('.loveIn'),menu=cm.querySelector('.loveMenu');
 if(inp){
  const say=v=>{if(typeof o.onAnniversary==='function')o.onAnniversary(v)},open=v=>{menu.hidden=!v;cm.querySelector('.dday').setAttribute('aria-expanded',String(v))};
  const ask=()=>{if(menu)open(false);inp.hidden=false;inp.focus();try{inp.showPicker()}catch{}};
  if(set)set.onclick=ask;inp.onchange=()=>{if(inp.value&&inp.validity.valid)say(inp.value)};
  if(menu){cm.querySelector('.dday').onclick=()=>open(menu.hidden);menu.querySelector('[data-love=fix]').onclick=ask;menu.querySelector('[data-love=off]').onclick=()=>say('')}
 }
 const pile=host.querySelector('.torn-pile'),again=host.querySelector('.untear');if(again)again.onclick=()=>pile.onclick();
 pile.onclick=()=>{const list=[...(tree.torn||[])];if(!list.length)return;const i=items.findIndex(m=>m.momentKey===list.at(-1));list.pop();keep(list);move(i<0?selected:i)}
 attachDayNotes(host,tree,o,ctx,()=>draw(host,tree,o));
})}
