'use strict';
// #3000 묶음 F: 감정의 길·축하(2판 cheer.js 를 우리 v5 에 맞춰 새로 짬).
// 담은 순간이 처음 순간 → 나무(마음이 자람) → 하트(이어짐) → 별(꽃핌)로 모인다.
// 30 · 100 · 300 개를 채운 때 한 번씩 저절로 뜨고(내 트리), 순간 수(#seeCount)를 누르면 언제든 열린다.
// 축하 모양으로 받은 공유 주소로 들어오면 receive 로: 흩어진 순간들이 하트·별·나무 모양으로 모이고, 점을 누르면 그 순간이 나온다.
const Cheer=(()=>{
 const STEPS=[T('firstMoment'),T('growing'),T('connected'),T('inBloom')];
 const MARKS=[[300,T('n300HeartsBloomedAsOne')],[100,T('n100AWholeSeasonIn')],[30,T('n30ThisTreeIsFull')]];
 const FORM={tree:1,heart:2,star:3};
 const level=n=>n>=30?3:n>=10?2:n>=2?1:0,word=n=>STEPS[level(n)];
 const page=$('cheer'),canvas=$('cheerSky'),pen=canvas.getContext('2d');
 let w=0,h=0,tree=null,dots=[],rings=[],got=null,went=null,hot=null,live=0,tell=0,step=0,top=0,frame=0,clock=0,party='',timer=0,hand=null,wide=.4;
 // #3213: 넓은 화면(폭 761px 이상, 높이 551px 이상)은 확정 디자인 v7.12 cheer.js 그대로다 — 그림이 든 동그라미, 몇 개든 열림, 소리 단추와 안내, 떨어져 튀는 친구들. 폭 760px 이하와 눕힌 휴대폰은 앞의 것 그대로다.
 let pc=false,balls=[],rung=0,wait=0;const pcNow=()=>matchMedia('(min-width:761px) and (min-height:551px)').matches,first=s=>String(s).replace(/(^|[^0-9])1일 만에/,'$1첫날에');
 // 소리: 처음에는 꺼져 있고, 켜면 이 브라우저가 기억한다. 앱 전체의 소리(sound.js)와는 따로다: 전체를 꺼 두어도 축하의 소리는 나고, 축하에서 켜도 전체는 켜지지 않는다.
 const fx=()=>typeof Sound!=='undefined'?Sound.cheer:null,loud=()=>pc&&!!fx()&&readLocal('cheerFx')==='1';
 // 모이는 모양 넷: 새싹 없음(0) · 나무(잎) · 하트 · 별 — 한 변 2, 가운데 0
 const heart=new Path2D('M0 .86C-1.5 -.1 -.94 -1.02 -.42 -.9C-.16 -.84 -.04 -.62 0 -.48C.04 -.62 .16 -.84 .42 -.9C.94 -1.02 1.5 -.1 0 .86Z'),star=new Path2D(),leaf=new Path2D();
 for(let i=0;i<10;i++){const r=i%2?.45:1,a=i*Math.PI/5-Math.PI/2;star[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r+.06)}star.closePath();
 for(const [x,y,r] of [[0,-.5,.48],[-.45,-.2,.4],[.45,-.2,.4],[0,-.05,.46]]){leaf.moveTo(x+r,y);leaf.arc(x,y,r,0,7)}leaf.rect(-.075,.3,.15,.68);
 const FORMS=[null,leaf,heart,star];
 // 5.1: 느낌은 다섯이고 고르지 않은 순간은 제 색이 따로 있다(feel.js). 폭 760px 이하와 눕힌 휴대폰(높이 550px 이하)은 앞의 색 그대로다.
 const colorOf=(m,i)=>{try{return globalThis.Shape51?.wide()?Feel51.theme(m):theme(m)||tints[i%tints.length]}catch{return '#ffd93d'}};
 // 모양 안에 고르게 앉는 자리 n개
 function seats(path,n){
  const list=[];pen.save();pen.setTransform(1,0,0,1,0,0);let gap=Math.sqrt(2.1/Math.max(1,n));
  for(;list.length<n&&gap>.01;gap*=.94){list.length=0;for(let y=-1,r=0;y<=1;y+=gap*.87,r++)for(let x=-1+(r%2)*gap/2;x<=1;x+=gap)if(pen.isPointInPath(path,x,y,'nonzero'))list.push([x,y])}
  pen.restore();for(let k=0;list.length>n&&list.length>1;k++)list.splice(Math.floor(((k*.618)%1)*list.length),1);list.gap=gap;return list
 }
 const spread=()=>{w=canvas.clientWidth;h=canvas.clientHeight;const z=Math.min(window.Motion?.phone?1.5:2,devicePixelRatio||1);      // 폰은 점을 덜 촘촘히(디자인 11판 cheer.js)
  canvas.width=Math.max(1,w*z);canvas.height=Math.max(1,h*z);pen.setTransform(z,0,0,z,0,0)};
 function draw(){
  if(!page.open||!w||!h)return;frame=requestAnimationFrame(draw);if(pc){tick(performance.now());return}pen.clearRect(0,0,w,h);
  const t=performance.now()-clock,still=reduced();
  for(const d of dots){const v=still?1:clamp((t-d.wait)/1150,0,1),e=1-Math.pow(1-v,3),turn=Math.sin(v*Math.PI)*46;d.x=d.fx+(d.tx-d.fx)*e+(d.ty-d.fy)*turn/900;d.y=d.fy+(d.ty-d.fy)*e-(d.tx-d.fx)*turn/900}
  const mine=dots.filter(d=>d.m),n=mine.length,unit=Math.min(w,h)*.42;
  // 이어짐: 가까운 점끼리 선이 그려진다.
  if(step>=2&&n>1){const v=still?1:clamp((t-1000)/460,0,1),reach=step===2?unit*wide*3.6:0;pen.lineWidth=1.4;pen.globalAlpha=.42*v;
   for(let i=0;i<n;i++)for(let k=i+1;k<Math.min(n,i+26);k++){const a=mine[i],b=mine[k];if(Math.hypot(a.x-b.x,a.y-b.y)<reach){pen.strokeStyle=a.color;pen.beginPath();pen.moveTo(a.x,a.y);pen.lineTo(a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v);pen.stroke()}}
   pen.globalAlpha=1}
  const size=unit*wide;
  dots.forEach((d,i)=>{if(!step&&i)return;const beat=step===3&&!still?1+.1*Math.sin(performance.now()/420+i):1,r=d.m?size*beat*(d===hot?1.22:1):unit*.011*beat;pen.fillStyle=d.color;pen.globalAlpha=d.m?1:.5;pen.beginPath();pen.arc(d.x,d.y,Math.max(.6,r),0,7);pen.fill();pen.globalAlpha=1});
  rings=rings.filter(r=>performance.now()-r.at<900);
  for(const r of rings){const v=(performance.now()-r.at)/900;pen.globalAlpha=.5*(1-v);pen.strokeStyle='#ffd93d';pen.lineWidth=3*(1-v)+.5;for(const k of [1,.62]){pen.beginPath();pen.arc(r.x,r.y,10+v*120*k,0,7);pen.stroke()}pen.globalAlpha=1}
 }
 // 그림은 쓸 크기로 한 번만 줄여 둔다(동그랗게 자르거나 통째로). 화면에 보이기만 하고 어디에도 저장하지 않는다.
 function shrink(src,side,round){const c=document.createElement('canvas');c.width=c.height=side;src.addEventListener('load',()=>{const p=c.getContext('2d'),iw=src.naturalWidth,ih=src.naturalHeight,k=round?Math.min(iw,ih*.96):Math.max(iw,ih);p.clearRect(0,0,side,side);if(round){p.save();p.beginPath();p.arc(side/2,side/2,side/2,0,7);p.clip()}p.drawImage(src,(iw-k)/2,(ih-k)/2,k,k,0,0,side,side);if(round)p.restore();c.ok=true});return c}
 const face=m=>{const src=new Image(),c=shrink(src,110,true);LT.pic(src,{...m,thumb:true});return c};
 const BALL={wave:'remi',heart:'rosie',sleep:'luna',laugh:'pangi',glasses:'lime',phones:'moni',rewind:'tori'},PALS=Object.keys(BALL);
 // 리모네 친구들이 떨어져 쌓이고, 손이 지나가면 흩어진다. 움직임을 줄인 설정에서는 이미 쌓인 채로 멈춰 있다.
 function rain(){
  const r=Math.max(24,Math.min(w,h)*.062),one=(url,r,i,side)=>{const src=new Image(),img=shrink(src,side,false);src.src=url;return {img,r,x:r+(w-2*r)*((i*.37)%1),y:-r-i*46,vx:Math.sin(i*9)*1.5,vy:0,a:0}};
  const friends=Array.from({length:w<600?14:21},(_,i)=>one(LT.lemon(PALS[i%7]),r,i,128)),bits=Array.from({length:w<600?8:12},(_,i)=>one('/v5/limone/assets/'+(i%3===2?'spark':'heart')+'_'+BALL[PALS[(i*3+1)%7]]+'.png',r*(.42+i%3*.08),i*1.7+.6,96));balls=[...friends,...bits];
  if(reduced())for(let i=0;i<420;i++)fall()
 }
 function fall(){
  for(const b of balls){b.vy+=.42;b.x+=b.vx;b.y+=b.vy;b.vx*=.992;b.a+=b.vx/b.r;
   if(hand&&!reduced()){const dx=b.x-hand.x,dy=b.y-hand.y,far=Math.hypot(dx,dy)||1;if(far<b.r*2.3){if(!b.touched){b.touched=true;if(loud())fx().hit(Math.hypot(b.vx,b.vy)+3,b.x)}b.vx+=dx/far*2.4;b.vy+=dy/far*2.4-.9}else b.touched=false}
   if(b.x<b.r){b.x=b.r;b.vx=Math.abs(b.vx)*.7}if(b.x>w-b.r){b.x=w-b.r;b.vx=-Math.abs(b.vx)*.7}if(b.y>h-b.r){b.y=h-b.r;b.vy=-Math.abs(b.vy)*.46;b.vx*=.94}}
  for(let i=0;i<balls.length;i++)for(let k=i+1;k<balls.length;k++){const a=balls[i],b=balls[k],dx=b.x-a.x,dy=b.y-a.y,far=Math.hypot(dx,dy)||1,over=(a.r+b.r)*.92-far;if(over>0){const nx=dx/far,ny=dy/far;a.x-=nx*over/2;a.y-=ny*over/2;b.x+=nx*over/2;b.y+=ny*over/2;const push=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;if(push>0){a.vx-=push*nx*.8;a.vy-=push*ny*.8;b.vx+=push*nx*.8;b.vy+=push*ny*.8}}}
 }
 function tick(now){
  pen.clearRect(0,0,w,h);const t=now-clock,still=reduced();
  for(const d of dots){const v=still?1:clamp((t-d.wait)/1150,0,1),e=1-Math.pow(1-v,3),turn=Math.sin(v*Math.PI)*46;d.x=d.fx+(d.tx-d.fx)*e+(d.ty-d.fy)*turn/900;d.y=d.fy+(d.ty-d.fy)*e-(d.tx-d.fx)*turn/900}
  const mine=dots.filter(d=>d.m),n=mine.length,unit=Math.min(w,h)*.42;
  if(step>=2&&n>1){const v=still?1:clamp((t-1000)/460,0,1),reach=step===2?unit*wide*3.6:0;pen.lineWidth=1.4;pen.globalAlpha=.42*v;for(let i=0;i<n;i++)for(let k=i+1;k<Math.min(n,i+26);k++){const a=mine[i],b=mine[k];if(Math.hypot(a.x-b.x,a.y-b.y)<reach){pen.strokeStyle=a.color;pen.beginPath();pen.moveTo(a.x,a.y);pen.lineTo(a.x+(b.x-a.x)*v,a.y+(b.y-a.y)*v);pen.stroke()}}pen.globalAlpha=1}
  const size=unit*wide;
  dots.forEach((d,i)=>{if(!step&&i)return;const beat=step===3&&!still?1+.1*Math.sin(now/420+i):1,r=d.m?size*beat*(d===hot?1.22:1):unit*.011*beat;pen.fillStyle=d.color;pen.globalAlpha=d.m?1:.5;pen.beginPath();pen.arc(d.x,d.y,r,0,7);pen.fill();pen.globalAlpha=1;
   if(d.img?.ok&&r>9){const q=r*.9;pen.drawImage(d.img,d.x-q,d.y-q,q*2,q*2)}});
  rings=rings.filter(r=>now-r.at<900);for(const r of rings){const v=clamp((now-r.at)/900,0,1);pen.globalAlpha=.5*(1-v);pen.strokeStyle='#ffd93d';pen.lineWidth=3*(1-v)+.5;for(const k of [1,.62]){pen.beginPath();pen.arc(r.x,r.y,10+v*120*k,0,7);pen.stroke()}pen.globalAlpha=1}
  if(!still)fall();
  for(const b of balls)if(b.img.ok){pen.save();pen.translate(b.x,b.y);pen.rotate(b.a);const k=b.r*2.1;pen.drawImage(b.img,-k/2,-k/2,k,k);pen.restore()}
 }
 const fxPaint=()=>{const b=$('cheerFx'),on=loud();b.hidden=$('cheerTip').hidden=!pc;if(!pc)return;b.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/>'+(on?'<path d="M15.500 9a4.500 4.500 0 0 1 0 6M18.200 6.500a8 8 0 0 1 0 11"/>':'<path d="m16 9.500 5 5M21 9.500l-5 5"/>')+'</svg>';b.ariaLabel=b.title=T(on?'cheerFxOn':'cheerFxOff');b.onclick=()=>{const to=!loud();storeLocal('cheerFx',to?'1':'0');if(to&&fx()){fx().wake();setTimeout(()=>{if(loud())fx().pop(4)},40)}fxPaint()}};
 const dotOf=(m,i)=>pc?{m,color:Feel51.mood(m)<5?Feel51.theme(m):Feel51.tints[i%5],x:w/2,y:h/2,img:i<60?face(m):null}:{m,color:colorOf(m,i),x:w/2,y:h/2,wait:(i%17)*22};
 const fill=()=>{const n=dots.length;if(!n)return;for(let i=n;i<(window.Motion?.phone?90:170);i++)dots.push({color:dots[i%n].color,x:w/2,y:h/2})};
 function form(i){
  step=i;clock=performance.now();
  [...$('cheerSteps').children].forEach((b,k)=>{b.classList.toggle('on',k<=i);b.setAttribute('aria-current',k===i?'step':'false')});
  if(i===top&&!live){const ms=reduced()?200:2600;live=performance.now()+ms;clearTimeout(tell);tell=setTimeout(()=>{if(page.open&&step===i)page.classList.add('ready')},ms)}
  const size=Math.min(w,h)*.42,cx=w/2,cy=h/2,path=FORMS[i],mine=dots.filter(d=>d.m).length,main=path?seats(path,mine):[],places=path?[...main,...seats(path,Math.max(1,dots.length-mine))]:[];
  wide=path?clamp(main.gap*.4,.03,.2):.4;
  dots.forEach((d,k)=>{const p=places[k]||[0,0];d.fx=d.x;d.fy=d.y;d.tx=cx+p[0]*size;d.ty=cy+p[1]*size;d.wait=(k%17)*22});
  $('cheerLine').textContent=i===top&&party?party:i===0?(LT.line(tree.moments[0])||STEPS[0]):i===3?T('momentCount',tree.moments.length):STEPS[i];
  if(!pc)return;
  if(i===top){dots.filter(d=>d.m).filter((d,k)=>k<30&&(!window.Motion?.phone||k%3===0)).forEach((d,k)=>setTimeout(()=>{if(page.open&&step===i&&loud())fx().pop(Math.floor(k/3),d.tx)},260+k*(reduced()?0:62)))}else if(loud())fx().pop(i*2,w/2);
  if(i===top&&party&&!balls.length&&!got)setTimeout(()=>{if(page.open&&pc&&!balls.length&&!got)rain()},reduced()?0:1500)
 }
 function walk(i){clearTimeout(timer);form(i);if(i<top)timer=setTimeout(()=>walk(i+1),pc?reduced()?1200:2100:reduced()?900:1700)}
 function reset(){
  pc=pcNow();balls=[];clearInterval(wait);fxPaint();rings=[];hand=null;got=null;went=null;hot=null;live=0;clearTimeout(tell);page.classList.remove('got','ready');
  if(typeof TreePage!=='undefined'&&typeof TreePage.rest==='function')TreePage.rest();
  cancelAnimationFrame(frame);clearTimeout(timer)
 }
 // 내 트리 축하: [감정의 길] 네 단계. 좁은 화면에서는 서른 순간이 다 모인 뒤에만, 넓은 화면에서는 몇 개든 열린다. 점을 누르면 그 순간의 영상으로 간다.
 const ready=()=>live>0&&performance.now()>live;
 // go(순간): 그 순간의 영상으로 가는 길. 주지 않으면 지금 트리 안에서 가거나 그 트리를 연다.
 const way=t=>m=>{if(typeof TreePage!=='undefined'&&TreePage.tree===t&&!$('treePage').hidden){TreePage.play(m.momentKey);return}const i=t.given?-1:(typeof SITE!=='undefined'?SITE.trees.indexOf(t):-1),url=t.key?'/tree?t='+encodeURIComponent(t.key):t.given?'/tree?g='+encodeURIComponent(t.given):i>=0?'/tree?g=s'+i:'';if(url&&typeof LT!=='undefined'&&LT.go)LT.go(url,{at:t.moments.indexOf(m),play:true})};
 function open(t,text='',go=null){
  if(!t?.moments?.length||t.moments.length<30&&!pcNow())return;
  const last=marks(t).filter(x=>!text||x.text===text).at(-1);
  text=last?last.text+(fresh(t)||!last.days?'':'\n'+(pcNow()?first(T('inNDays',last.days)):T('inNDays',last.days))):text;
  reset();went=go||way(t);tree=t;party=text;top=level(t.moments.length);
  $('cheerSteps').replaceChildren(...STEPS.map((s,i)=>{const b=LT.button('',s,()=>{clearTimeout(timer);form(i)});b.type='button';b.disabled=i>top;return b}));
  $('cheerSend').textContent=sends(t)?T('asShape'):T('send');
  page.showModal();if(pc)canvas.focus({preventScroll:true});spread();dots=t.moments.slice(0,300).map(dotOf);fill();walk(0);frame=requestAnimationFrame(draw)
 }
 // 모양으로 받은 공유: 흩어진 순간들이 바로 그 모양(하트·별·나무)으로 모이고, 점을 누르면 그 순간이 나온다.
 function receive(t,s,pick){
  const rows=t.moments.slice(0,Math.max(1,Math.min(300,Number(s?.n)||t.moments.length)));if(!rows.length||page.open)return;
  reset();got={pick,hot:null};tree=t;party=s.looks?.noDays||!(s.days>0)?T('momentCount',rows.length):T('inNDays2',{n:rows.length,d:s.days});if(pc)party=first(party);top=FORM[s.form]||2;
  $('cheerSteps').replaceChildren();page.classList.add('got');page.showModal();if(pc)canvas.focus({preventScroll:true});spread();dots=rows.map(dotOf);fill();
  if(!reduced())dots.forEach((d,i)=>{const a=i*2.399,r=Math.max(w,h)*(.3+.35*((i*.618)%1));d.x=w/2+Math.cos(a)*r;d.y=h/2+Math.sin(a)*r});
  form(top);frame=requestAnimationFrame(draw)
 }
 // 보내는 그림: 영상 장면 없이 순간마다 그 색의 동그라미, 아래에 한 줄. (공유 창 미리보기)
 async function picture(t,name,n,line,W=1200,H=630){
  const cv=document.createElement('canvas'),p=cv.getContext('2d'),tall=H>W,i=FORM[name]||2,rows=t.moments.slice(0,n),unit=tall?W*.41:H*.375,cx=W/2,cy=tall?H*.45:H*.435;
  cv.width=W;cv.height=H;p.fillStyle='#17181d';p.fillRect(0,0,W,H);
  const list=seats(FORMS[i],rows.length),r=Math.max(4,unit*clamp(list.gap*.4,.03,.2));
  if(i===2){p.lineWidth=Math.max(2,r*.07);p.globalAlpha=.4;for(let a=0;a<rows.length;a++)for(let b=a+1;b<rows.length;b++){const x1=cx+(list[a][0])*unit,y1=cy+(list[a][1])*unit,x2=cx+(list[b][0])*unit,y2=cy+(list[b][1])*unit;if(Math.hypot(x1-x2,y1-y2)<r*3.4){p.strokeStyle=colorOf(rows[a],a);p.beginPath();p.moveTo(x1,y1);p.lineTo(x2,y2);p.stroke()}}p.globalAlpha=1}
  seats(FORMS[i],Math.max(1,170-rows.length)).forEach(([x,y],k)=>{p.fillStyle=colorOf(rows[k%rows.length],k);p.globalAlpha=.5;p.beginPath();p.arc(cx+x*unit,cy+y*unit,Math.max(.8,unit*.013),0,7);p.fill()});p.globalAlpha=1;
  rows.forEach((m,k)=>{const x=cx+list[k][0]*unit,y=cy+list[k][1]*unit;p.fillStyle=colorOf(m,k);p.beginPath();p.arc(x,y,r,0,7);p.fill()});
  p.fillStyle='#fff';p.textAlign='center';p.textBaseline='middle';p.font='800 '+Math.round(tall?W*.07:H*.078)+'px "Pretendard Variable",Pretendard,sans-serif';
  const out=Array.from(String(line||''));while(out.length&&p.measureText(out.join('')).width>W*.88)out.pop();p.fillText(out.join('')+(out.length<String(line||'').length?'…':''),cx,tall?cy+unit+W*.16:H*.925);
  return cv
 }
 const midnight=ms=>{const d=new Date(ms);d.setHours(0,0,0,0);return +d};
 // #3213: 넓은 화면은 디자인처럼 순간마다 적힌 담은 날(at)로 센다. 적힌 날이 없는 순간은 서버에 저장된 때(put, 내 트리에만 온다)로 본다. 둘 다 모르는 순간이 하나라도 있으면 날수를 말하지 않는다(0).
 const dated=t=>{const l=(t?.moments||[]).map(m=>m.at||m.put||0);return l.every(x=>x>0)?l.sort((a,b)=>a-b):[]};
 const span=(from,to)=>Math.max(1,Math.round((midnight(to)-midnight(from))/864e5)+1);
 // 며칠 만에(첫날이 1일째): 가장 이른 날부터 upto 째 순간의 날까지, upto 가 없으면 오늘까지. 좁은 화면은 전처럼 트리를 처음 저장한 날부터 오늘까지.
 function days(t,upto=0){
  if(!pcNow())return t?.firstSavedAt?span(t.firstSavedAt,Date.now()):1;
  const l=dated(t);return l.length?span(l[0],upto?l[Math.min(upto,l.length)-1]:Date.now()):0
 }
 const marks=t=>MARKS.filter(([k])=>t.moments.length>=k).map(([k,text])=>({k,text,days:days(t,k)})).reverse();
 // 서른 개를 채운 내 트리만 축하 모양으로 보낸다(깔끔하게에서는 보내지 않는다).
 const sends=t=>!!t?.mine&&!t.mix&&!t.play&&t.moments.length>=30&&!(typeof Clean!=='undefined'&&Clean.on());
 // #3184: 방금 심은 트리(골라서 만든 트리 · 재생목록 · 북마크)에는 '며칠 만에'를 말하지 않는다. 날은 심은 날부터 센다.
 const fresh=t=>Date.now()-(t.firstSavedAt||0)<6e5;
 // 지난번보다 늘어 30 · 100 · 300 을 넘었을 때만 한 번 저절로 뜬다. 처음 보는 트리는 지금 수를 적어 두기만 한다.
 function check(t){
  if(!t?.mine||t.mix||t.play||!t.key)return;      // 서른이 되기 전에도 수를 적어 두어야 서른을 채운 때를 안다
  const all=readJson('grown',{}),n=t.moments.length,was=all[t.key]??n;
  if(all[t.key]===n)return;
  all[t.key]=Math.max(n,all[t.key]||0);storeLocal('grown',JSON.stringify(all));
  const hit=MARKS.find(([k])=>was<k&&n>=k);if(!hit||!sends(t))return;
  clearTimeout(timer);clearInterval(wait);
  // 넓은 화면: 틀고 있으면 기다렸다가, 멈추거나 그 순간이 끝난 뒤에 뜬다.
  if(pcNow()){let quiet=0,spot=-1;wait=setInterval(()=>{if(typeof TreePage==='undefined'||TreePage.tree?.key!==t.key){clearInterval(wait);return}if(spot<0)spot=TreePage.at;const moved=TreePage.at!==spot;quiet=TreePage.playing?0:quiet+1;if((quiet>2||moved)&&!page.open&&!document.querySelector('dialog[open]')&&!(typeof Composer!=='undefined'&&Composer.on)&&!(typeof Detail!=='undefined'&&Detail.open)){clearInterval(wait);open(TreePage.tree,hit[1])}},300);return}
  timer=setTimeout(()=>{if(typeof TreePage==='undefined'||TreePage.tree?.key!==t.key||page.open||document.querySelector('dialog[open]'))return;open(TreePage.tree,hit[1])},700)
 }
 // 그 자란 만큼의 그림(새싹 · 잎 · 꽃봉오리 · 꽃)
 const stem='<path d="M32 60V30" stroke="#5c9a3a" stroke-width="5" stroke-linecap="round" fill="none"/>';
 const side=(x,y,k=1)=>'<path d="M32 '+y+'C'+(32+x*.3)+' '+(y-13*k)+' '+(32+x*.8)+' '+(y-14*k)+' '+(32+x)+' '+(y-9*k)+'C'+(32+x*.8)+' '+(y+3*k)+' '+(32+x*.35)+' '+(y+4*k)+' 32 '+y+'Z" fill="'+(x<0?'#8fce4f':'#79bb3f')+'"/>';
 const BUDS=[stem+side(-20,34)+side(20,32),stem+side(-23,50,1.1)+side(23,44,1.1)+side(-19,33)+side(19,28),stem+side(-21,50)+side(21,46)+'<path d="M32 36c-11-4-12-18 0-30 12 12 11 26 0 30Z" fill="#ff8fb0"/><path d="M32 36c-6-7-6-18 0-26 6 8 6 19 0 26Z" fill="#ffb7cc"/>',stem+side(-21,54)+side(21,50)+[0,1,2,3,4].map(i=>'<ellipse cx="32" cy="12" rx="8" ry="11" fill="#ff8fb0" transform="rotate('+i*72+' 32 23)"/>').join('')+'<circle cx="32" cy="23" r="6.5" fill="#ffe143"/>'];
 const bud=n=>'<svg viewBox="0 0 64 64" aria-hidden="true">'+BUDS[level(n)]+'</svg>';
 const spot=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
 const near=p=>{if(pc&&!step&&dots[0]?.m)return Math.hypot(dots[0].x-p.x,dots[0].y-p.y)<Math.max(40,Math.min(w,h)*.2)?dots[0]:null;const reach=Math.max(40,Math.min(w,h)*.42*wide*1.25);let best=null,far=reach;for(const d of dots)if(d.m){const q=Math.hypot(d.x-p.x,d.y-p.y);if(q<far){far=q;best=d}}return best};
 canvas.onclick=e=>{const d=(got||ready())&&near(spot(e));if(!d)return;const g=got,to=went;page.close();if(g)g.pick(d.m);else to?.(d.m)};
 canvas.onpointermove=e=>{const was=hand;hand=spot(e);if(pc&&!reduced()){const far=was?Math.hypot(hand.x-was.x,hand.y-was.y):0;if(far>3&&loud())fx().drop(far,e.clientX);if(performance.now()-rung>150){rung=performance.now();rings.push({...hand,at:rung})}}hot=(got||ready())?near(hand):null;if(got)got.hot=hot;canvas.style.cursor=hot?'pointer':''};
 canvas.onpointerdown=e=>{hand=spot(e);if(loud())fx().drop(30,e.clientX);if(!reduced())rings.push({...hand,at:performance.now()})};
 canvas.onpointerleave=canvas.onpointercancel=()=>{hand=null};
 canvas.onpointerup=e=>{if(pc&&e.pointerType==='touch')hand=null};
 page.onclose=()=>{balls=[];got=null;went=hot=null;live=0;clearTimeout(tell);canvas.style.cursor='';page.classList.remove('got','ready');cancelAnimationFrame(frame);clearTimeout(timer)};
 $('cheerSend').onclick=()=>{const t=tree;page.close();if(typeof Share==='undefined')return;Share.open(t,{skin:t.skin,...(sends(t)?{form:['','tree','heart','star'][step]||'star'}:{})})};
 new ResizeObserver(()=>{if(page.open&&(canvas.clientWidth!==w||canvas.clientHeight!==h)){spread();form(step)}}).observe(canvas);
 return {open,check,word,days,marks,bud,receive,picture,sends,level,first,get wide(){return pc},get balls(){return balls.length}}
})();
