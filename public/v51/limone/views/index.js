// #3063 M4a: v6.17 회전 카드(정면에 온 순간이 카드 안에서 재생된다). 그림 조각은 /v5/ 것을 그대로 쓴다.
import {photo,icon} from '/v5/limone/views/kit.js';
import {lemon} from '../pals51.js';
import {front,wide,head,title,wheel,esc} from './front.js';
import {wide as pc,phoneSize,pocket} from './common.js';
// 회전 카드. 원본: 261125선택/14_러브트리_로테이팅메모리인덱스_V1/최종본.html
// 자리 계산은 sync(118), 손을 따라 도는 것은 preview(135), 놓기는 endDrag(138), 굴리기는 140 의 숫자를 그대로 옮겼다.
const tones=['#ffe143','#ffd4d7','#e3dbff','#17181a','#ffdbad','#ddefa1','#bfece7','#fffdf6'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// d = 정면에서 몇 장 뒤(+)인지, 지난 장(-)인지
// x · s: 앞장과 크기가 다른 장(가로 사이의 쇼츠)을 앞장의 경첩(오른쪽 변)에 맞추고, 앞장보다 커 보이지 않게 줄이는 값
function pose(d,x=0,s=1){
 if(!d)return {t:'translate3d(0,0,0) rotateY(0deg) scale(1)',o:1,f:'none',z:500};
 if(d>0){const k=Math.min(d,5);return {t:'translate3d('+(x-k*21)+'px,'+k*4+'px,'+-k*52+'px) rotateY('+-k*2.2+'deg) scale('+(1-k*.018)*s+')',o:Math.max(.34,1-d*.12),f:'saturate('+(1-d*.06)+')',z:400-d}}
 const k=Math.min(-d,5),angle=Math.min(86+k*7,116);
 return {t:'translate3d('+(x+k*66)+'px,'+k*4+'px,'+-k*58+'px) rotateY('+angle+'deg) scale('+(1-k*.018)*s+')',o:Math.max(.24,1-k*.15),f:'saturate('+(1-k*.08)+')',z:300+k}
}
export function draw(host,tree,o){front(host,tree,o,'index',me=>'<div class="book"></div>'+(o.cast?'<div class="live"><div class="slot"></div></div>'+head:'')+(me.n>1?'<div class="turns"><button data-go="-1" aria-label="'+T('previousPage')+'">'+icon('left')+'</button><button data-go="1" aria-label="'+T('nextPage')+'">'+icon('right')+'</button></div><div class="line"><i></i></div>':''),me=>{
 const {area,items,n,live}=me,book=area.querySelector('.book'),pages=new Map(),calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
 if(live)book.append(live);
 let cur=me.at,timer=0;
 // snug: 휴대폰은 작은 판도 전체 보기도 디자인처럼 발치가 한 줄(54)이다.
 // low: 폰의 낮은 칸(높이 330 아래)은 두 줄 발치(132)가 안 들어가므로 글 세 줄과 넘기는 단추를 한 줄(62)에 둔다.
 // 카드는 영상의 비율 그대로다: 영상이 카드 너비를 가득 채우고 그 아래에 한 줄(한마디와 번호)만 있다. 가로 영상은 가로 카드, 쇼츠는 세로 카드.
 let box={};
 // 휴대폰의 트리 화면(디자인 11판 index.js 의 pin · footOf · shove · roll): 발치가 느낌 · 속마음 · 댓글 띠이고, 카드는 위아래로 굴린다.
 const pk=()=>pocket(me.opt.mode),pin=()=>pk()&&typeof TreePage!=='undefined'&&!!TreePage.tree,own=()=>TreePage.tree.mine&&!TreePage.tree.mix,of=m=>TreePage.tree.moments.find(x=>x.momentKey===m.momentKey),talks=m=>TalkWay.way==='off'?0:of(m)?.comments||+!!own(),said=m=>of(m)?.comments||0;
 const footOf=m=>{const a=String(m.memo||'').trim()||own(),b=talks(m);return m.vertical?a&&b?128:a||b?80:said(m)?24:62:a&&b?200:a||b?132:said(m)?24:66};
 const tall=m=>{const {w:W,h:H,phone}=box,foot=phone?pin()?footOf(m):54:62,r=m.vertical?9/16:16/9,room=Math.max(200,H-foot-(phone?m.vertical?52:60:34)),wide=phone?W-20:Math.min(W-96,Math.max(innerWidth*.606,W*.8)),w=Math.max(200,Math.min(wide,room*r));return {w,h:m.vertical||!phone?w/r:Math.max(200,w/r),foot}};
 const size=m=>{if(pk())return tall(m);const {w:W,h:H,phone,low,snug}=box,foot=snug?54:pc()?phone?54:62:phone&&!low?132:62,r=m.vertical?9/16:16/9,room=Math.max(low&&!o.cast&&!m.vertical?120:200,H-foot-(phone?m.vertical||low?12:60:34)),wide=phone?o.cast&&!m.vertical?Math.max(W*.9,Math.min(W-4,356)):W*.9:Math.min(W-96,Math.max(innerWidth*.606,W*.8)),w=Math.max(200,Math.min(wide,room*r));return {w,h:w/r,foot}};
 const place=m=>{const s=size(m);return 'width:'+s.w+'px;height:'+(s.h+s.foot)+'px;left:'+(box.w-s.w)/2+'px;top:'+(box.h-s.h-s.foot)/2+'px;--foot:'+s.foot+'px'};
 // 첫 장에는 위에, 마지막 장에는 아래에 이웃이 없으니 카드를 그쪽으로 붙여 빈자리를 없앤다(폰)
 const shove=()=>{if(!box.phone||!pk()||!items[cur])return 0;const f=size(items[cur]),sp=(box.h-f.h-f.foot)/2;return sp<70||n<2?0:!cur?-(sp-18):cur===n-1?sp-18:0};
 const wheely=()=>box.phone&&pk(),mixed=(a,k)=>{const i=Math.min(3,Math.floor(k)),j=Math.min(3,i+1);return a[i]+(a[j]-a[i])*(k-i)};
 const roll=(d,a,f)=>{const mv=shove();const k=Math.min(Math.abs(d),3),g=Math.sign(d);if(!d){const q=pose(0);return mv?{...q,t:'translateY('+mv+'px) '+q.t}:q}const H=f.h+f.foot,h=a.h+a.foot,s=Math.min(1,f.w/a.w,H/h)*(1-k*.05),spare=Math.max(24,(box.h-H)/2-g*mv),reach=spare*mixed([0,.66,.97,1],k),tilt=mixed([0,46,60,70],k),rad=tilt*Math.PI/180,z=-(h*s*Math.sin(rad)/2+mixed([0,84,170,230],k)),y=mv+g*(H/2+reach-h*s*Math.cos(rad)/2)*(1-z/1800);return {t:'translate3d('+(f.w-a.w)/2*0+'px,'+y+'px,'+z+'px) rotateX('+-g*tilt+'deg) scale('+s+')',o:clamp(3-k,0,1),f:k<=1?'none':'brightness(.95)',z:Math.round(490-k*10)}};
 const lay=(i,d=i-cur)=>{const a=size(items[i]),f=size(items[cur]);if(wheely())return roll(d,a,f);return pose(d,(f.w-a.w)/2,Math.min(1,f.w/a.w,(f.h+f.foot)/(a.h+a.foot)))};
 const measure=()=>{const w=area.clientWidth,h=area.clientHeight,same=box.w===w&&box.h===h;const snug=!pc()&&!pk()&&phoneSize(h);box={w,h,phone:w<=560,snug,low:!pc()&&!snug&&!pk()&&w<=560&&h<330};area.classList.toggle('roll',pk());area.classList.toggle('low',box.low);area.classList.toggle('snug',snug);return !same};
 const band=m=>{const {tints,mood,feelWord}=Feel51,t=String(m.memo||'').trim(),k=mood(m),c=talks(m),f=k<5?'<i class="ixFeel" style="--f:'+tints[k]+'">'+esc(feelWord(m))+'</i>':'';return '<div class="ixBand'+(m.vertical?' up':'')+(c?'':' mute')+'">'+(t||own()?'<button class="ixMemo'+(t?'':' none')+'">'+f+'<span dir="auto">'+esc(t||T('pt_write'))+'</span></button>':c||said(m)?'':'<button class="ixSay">'+esc(T('pt_firstTalk'))+'</button>')+(c?'<i class="ixFeed" data-feed></i>':'')+'</div>'};
 const face=(m,i)=>{
  const el=document.createElement('div');el.className='page'+(m.vertical?' tall':'');el.style.cssText=place(m);el.dataset.pick=i;el.style.setProperty('--c',tones[i%tones.length]);el.classList.toggle('deep',i%tones.length===3);
  el.innerHTML='<div class="side"><div class="film">'+photo(m,true)+'</div>'+(pin()?band(m):'<div class="words">'+lemon(tree.characterId||0)+'<b title="'+esc(m.label||'')+'">'+esc(m.label||'')+'</b><span>'+(i+1)+'</span></div>')+'</div>'+(m.memo?'<em class="slip" data-slip="'+m.momentKey+'">'+esc(m.memo)+'</em>':'');
  const mm=el.querySelector('.ixMemo'),ss=el.querySelector('.ixSay');if(mm)mm.onclick=e=>{e.stopPropagation();TreePage.show(m.momentKey);globalThis.Pocket51?.memo()};if(ss)ss.onclick=e=>{e.stopPropagation();TreePage.show(m.momentKey);globalThis.Pocket51?.say()};
  return el
 };
 let pinned=pin();measure();
 // 보이는 장만 만들어 둔다: 앞으로 여섯, 지난 것 여섯.
 function sync(){
  for(let i=Math.max(0,cur-6);i<=Math.min(n-1,cur+7);i++)if(!pages.has(i)){const el=face(items[i],i),d=i-cur;pages.set(i,el);put(el,lay(i,d>0?Math.max(d,6):Math.min(d,-6)));book.append(el);el.offsetWidth}
  for(const [i,el] of pages){const d=i-cur;if(d<-7||d>8){el.remove();pages.delete(i);continue}put(el,lay(i));el.classList.toggle('front',!d);el.classList.toggle('far',d<-5||d>5);el.setAttribute('aria-pressed',!d)}
  const bar=area.querySelector('.line i');if(bar)bar.style.transform='scaleX('+(cur+1)/n+')';
  fine();area.querySelectorAll('[data-go]').forEach(b=>b.disabled=me.opt.nextOf?.(cur,1)==null&&(b.dataset.go<0?!cur:cur===n-1));title(area,items[cur]);turns()
 }
 // 한 줄 발치에 두 줄로도 안 들어가는 긴 이름은 글자를 줄여 넣는다. 잘라 버리지 않는다.
 const fine=()=>{for(const el of pages.values()){el.classList.remove('long','longer');if(!box.snug)continue;const b=el.querySelector('.words b'),over=()=>b.scrollHeight>b.clientHeight+1;if(over()){el.classList.add('long');if(over())el.classList.add('longer')}}};
 const put=(el,p)=>{el.style.transform=p.t;el.style.opacity=p.o;el.style.filter=p.f;el.style.zIndex=p.z},resize=()=>{for(const [i,el] of pages){el.style.cssText=place(items[i]);el.style.setProperty('--c',tones[i%tones.length]);put(el,lay(i))}fine();turns()};
 // 넘기는 단추: PC 는 카드 오른쪽 바깥, 폰은 노란 줄 안
 const turns=()=>{const t=area.querySelector('.turns');if(!t)return;const s=size(items[cur]),top=(box.h-s.h-s.foot)/2;t.style.cssText=box.snug?'top:'+(top+s.h+s.foot/2)+'px;right:'+((box.w-s.w)/2+5)+'px':box.phone&&pc()?'top:'+(top+s.h+s.foot/2)+'px;right:'+((box.w-s.w)/2+10)+'px':box.phone?'bottom:'+(top+(box.low?9:8))+'px;right:'+((box.w-s.w)/2+10)+'px':'top:50%;right:'+Math.max(6,(box.w-s.w)/2-52)+'px'};
 const bare=v=>{const p=pages.get(cur);p?.classList.toggle('drag-preview',v);live?.classList.toggle('drag-preview',v)};
 // 정면 장이 손을 따라 실시간으로 돈다: 1px 에 0.28도, 72도까지, 옆으로 0.13배
 function preview(dx,dy=0){if(wheely()){const f=size(items[cur]),far=(f.h+f.foot)*.8,by=Math.abs(dy)>Math.abs(dx)?dy:dx;let q=clamp(-by/far,-1,1);if(cur+Math.sign(q)<0||cur+Math.sign(q)>=n)q*=.22;book.classList.add('now');for(const [i,el] of pages)put(el,lay(i,i-cur-q));if(live){live.classList.add('drag-preview');live.style.transform=lay(cur,-q).t+' translateZ(1px)'}return}const t='translate3d('+dx*.13+'px,0,4px) rotateY('+clamp(dx*.28,-72,72)+'deg)';bare(true);pages.get(cur).style.transform=t;if(live)live.style.transform=t+' translateZ(1px)'}
 const back=()=>{book.classList.remove('now');bare(false);sync();if(live)live.style.transform='translateZ(1px)'};
 const step=d=>{if(cast()?.grown)cast().grow(false);if(wheely()?!me.pick(cur+d):!me.turn(d))back()},cast=()=>host.cast;      // 휴대폰의 트리 화면은 디자인 11판처럼 굴려 넘긴 순간을 이어서 튼다(아래 줄의 [다음]과 같다)
 area.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>step(+b.dataset.go));
 // 띠의 속마음 · 첫 댓글 단추는 보이는 키가 44px 보다 낮을 수 있다(세로 영상). 보이는 크기는 그대로 두고 위아래로 모자란 만큼 누름 자리로 받는다.
 const near=e=>{const b=wheely()&&pages.get(cur)?.querySelector('.ixMemo,.ixSay');if(!b)return null;const r=b.getBoundingClientRect(),pad=Math.max(0,(44-r.height)/2);return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top-pad&&e.clientY<=r.bottom+pad?b:null};
 let drag=null;
 area.addEventListener('pointerdown',e=>{if(cast()?.grown){if(!e.target.closest('.growTop,.live,.turns'))cast().grow(false);return}if(e.button||e.target.closest('.turns,.slip,.ixMemo,.ixSay'))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,moved:false};area.classList.add('dragging');try{area.setPointerCapture(e.pointerId)}catch{}});
 area.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;drag.dx=e.clientX-drag.x;drag.dy=e.clientY-drag.y;if(Math.hypot(drag.dx,drag.dy)>6)drag.moved=true;if(drag.moved||!wheely())preview(drag.dx,drag.dy)});
 const end=e=>{
  if(!drag||e.pointerId!==drag.id)return;const {dx,dy=0,moved}=drag;drag=null;area.classList.remove('dragging');if(wheely()&&moved){const by=Math.abs(dy)>Math.abs(dx)?dy:dx;book.classList.remove('now');if(Math.abs(by)>42&&e.type==='pointerup'){bare(false);step(by<0?1:-1)}else back();return}
  if(Math.abs(dx)>52&&e.type==='pointerup'){bare(false);step(dx>0?1:-1);return}
  if(moved){back();return}
  back();
  // 6px 이 안 되면 누르기: 정면 장은 그 자리에서 크게, 옆으로 보이는 장은 그 장으로
  if(e.type!=='pointerup')return;
  {const b=near(e);if(b){b.click();return}}
  const at=host.getRootNode().elementsFromPoint?.(e.clientX,e.clientY).map(x=>x.closest?.('.page')).find(Boolean);
  if(!at)return;const i=+at.dataset.pick;if(i!==cur)me.pick(i);else if(wheely()){if(!TreePage.playing)me.opt.onPick(i)}else if(cast())cast().grow(true);else me.opt.onPick(i)
 };
 area.addEventListener('pointerup',end);area.addEventListener('pointercancel',end);
 wheel(area,me,step);
 return {
  // 댓글을 켜고 끄면 띠의 키가 달라진다: 재생기는 그대로 두고 카드만 다시 만든다
  redo(){book.classList.add('now');for(const el of pages.values())el.remove();pages.clear();sync();this.seat(live);book.offsetWidth;book.classList.remove('now')},
  go(i,now){
   clearTimeout(timer);me.leave();const from=lay(i);bare(false);cur=i;
   if(now){book.classList.add('now');sync();book.offsetWidth;book.classList.remove('now');me.land();return}
   if(live&&!pages.has(i))sync();
   if(live){live.classList.add('drag-preview');this.seat(live);live.style.transform=from.t+' translateZ(1px)';live.offsetWidth;live.classList.remove('drag-preview')}
   sync();if(live)live.style.transform='translateZ(1px)';timer=setTimeout(me.land,calm?20:820)
  },
  fit(){if(pinned!==pin()){pinned=pin();measure();this.redo();return}if(measure()){book.classList.add('now');resize();book.offsetWidth;book.classList.remove('now');this.seat(live)}else if(cast()?.grown)this.seat(live)},
  // 재생기는 정면 장의 영상 칸에 꼭 맞춘다. 크게 볼 때는 무대를 채운다.
  seat(el){
   const m=items[cur],s=m&&size(m);if(!el||!s)return;
   el.style.transform='translateZ(1px)';
   if(cast()?.grown){const g=wide(area,m);el.style.transformOrigin='50% 50%';el.style.cssText+=';left:'+(area.clientWidth-g.w)/2+'px;top:'+g.top+'px;width:'+g.w+'px;height:'+g.h+'px'}
   // 카드와 같은 경첩(오른쪽 가운데)을 축으로 함께 돈다.
   else el.style.cssText+=';transform-origin:'+(wheely()?s.w/2:s.w)+'px '+(s.h+s.foot)/2+'px;left:'+(box.w-s.w)/2+'px;top:'+((box.h-s.h-s.foot)/2+shove())+'px;width:'+s.w+'px;height:'+s.h+'px'
  }
 }
})}
