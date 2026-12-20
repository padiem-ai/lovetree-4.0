import {mount} from './common.js';
import {photo,esc} from './kit.js';
// 달력. 움직임의 원본: 37_기억달력_메모리패드 (updateMesh 272 · setBreaks 268 · resetMesh 289 · commitTear 312)
// 종이는 가로 띠 열넷: 아래쪽일수록 손을 더 따라오고 가운데가 불룩해진다. 위쪽 실 열한 가닥이 잡은 데부터 끊어진다.
// 58% 를 넘기면 뜯겨 옆에 쌓이고, 덜 끌면 0.62초에 제자리로 돌아온다. 쌓인 장을 누르면 다시 올라온다.
const ROWS=14;
export function draw(host,tree,o){mount(host,tree,o,'calendar',({tile,selected,mascot,n,items,can})=>{
 const day=v=>{const d=new Date(v);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())};
 // 수정목록 ⑤: 기념일(anniversaryDate)이 있으면 그날부터 '좋아한 지 N일째'(첫날이 1일째), 없으면 지어내지 않고 '기념일 설정'을 보여 준다.
 //   날짜 없는 순간(at 없음)은 오늘로 대신하지 않는다 — 그 줄에 날짜를 적지 않는다.
 const ann=tree.anniversaryDate&&/^\d{4}-\d{2}-\d{2}$/.test(tree.anniversaryDate)?day(new Date(tree.anniversaryDate+'T00:00:00')):0;
 const since=ann?Math.max(1,Math.floor((day(Date.now())-ann)/86400000)+1):0;
 const when=m=>m&&m.at?esc(new Date(m.at).toLocaleDateString(document.documentElement.lang||undefined,{year:'numeric',month:'long',day:'numeric'})):'';
 // 기념일: 있으면 '좋아한 지 N일째', 없으면 '기념일 설정'. 어느 쪽이든 날짜를 고칠 수 있다.
 const leaf=(i,k)=>{const m=items[i];const head='<b class="calHead">'+(since>0?esc(T('dayN',since)):esc(T('anniversarySetting')))+'</b>'+(k==='top'?'<input type="date" class="calAnnivIn" aria-label="'+esc(T('anniversarySetting'))+'" value="'+esc(tree.anniversaryDate||'')+'">':'');return '<div class="leafday '+k+'">'+head+(when(m)?'<small class="calWhen">'+when(m)+'</small>':'')+tile(i,'',o.mode==='full')+(m.memo||can?'<em class="slip write'+(m.memo?'':' blank')+'" data-slip="'+m.momentKey+'">'+esc(m.memo||T('note'))+'</em>':'')+'</div>'};
 const torn=(tree.torn||[]).map(k=>items.find(m=>m.momentKey===k)).filter(Boolean);
 return '<div class="pad">'+(n>1?leaf((selected+1)%n,'under'):'')+leaf(selected,'top')+'<div class="mesh" hidden></div><div class="threads" hidden>'+'<i></i>'.repeat(11)+'</div><div class="rings"><i></i><i></i></div><div class="stuck">'+mascot+'</div></div><button class="torn-pile'+(torn.length?'':' none')+'" aria-label="'+esc(T('tornPages',torn.length))+'">'+torn.slice(-3).map((m,i)=>'<i style="--k:'+i+'">'+photo(m)+'</i>').join('')+'<b>'+(torn.length||'')+'</b></button>'+(n>1?'<button class="tear">'+esc(T('tearAPage'))+'</button>':'')
},({move,selected,n,items,can,onLook})=>{
 const top=host.querySelector('.top'),mesh=host.querySelector('.mesh'),threads=host.querySelector('.threads'),quick=matchMedia('(prefers-reduced-motion:reduce)').matches;let moved=false,busy=false,p=0;
 const keep=list=>{tree.torn=list;if(can)onLook({torn:list})};
 // 기념일 고르기: 날짜를 정하면 트리 전용 값(anniversary_date)에 저장한다.
 host.querySelectorAll('.calAnnivIn').forEach(inp=>{
  inp.addEventListener('pointerdown',e=>e.stopPropagation());
  inp.addEventListener('click',e=>e.stopPropagation());
  inp.addEventListener('change',()=>{const v=inp.value;if(v&&typeof o.onAnniversary==='function')o.onAnniversary(v)})
 });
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
 const pile=host.querySelector('.torn-pile');
 pile.onclick=()=>{const list=[...(tree.torn||[])];if(!list.length)return;const i=items.findIndex(m=>m.momentKey===list.at(-1));list.pop();keep(list);move(i<0?selected:i)}
})}
