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
 // 모이는 모양 넷: 새싹 없음(0) · 나무(잎) · 하트 · 별 — 한 변 2, 가운데 0
 const heart=new Path2D('M0 .86C-1.5 -.1 -.94 -1.02 -.42 -.9C-.16 -.84 -.04 -.62 0 -.48C.04 -.62 .16 -.84 .42 -.9C.94 -1.02 1.5 -.1 0 .86Z'),star=new Path2D(),leaf=new Path2D();
 for(let i=0;i<10;i++){const r=i%2?.45:1,a=i*Math.PI/5-Math.PI/2;star[i?'lineTo':'moveTo'](Math.cos(a)*r,Math.sin(a)*r+.06)}star.closePath();
 for(const [x,y,r] of [[0,-.5,.48],[-.45,-.2,.4],[.45,-.2,.4],[0,-.05,.46]]){leaf.moveTo(x+r,y);leaf.arc(x,y,r,0,7)}leaf.rect(-.075,.3,.15,.68);
 const FORMS=[null,leaf,heart,star];
 // 5.1: 느낌은 다섯이고 고르지 않은 순간은 제 색이 따로 있다(feel.js). 폭 760px 이하와 눕힌 휴대폰(높이 550px 이하)은 앞의 색 그대로다.
 const colorOf=(m,i)=>{try{return matchMedia('(min-width:761px) and (min-height:551px)').matches?Feel51.theme(m):theme(m)||tints[i%tints.length]}catch{return '#ffd93d'}};
 // 모양 안에 고르게 앉는 자리 n개
 function seats(path,n){
  const list=[];pen.save();pen.setTransform(1,0,0,1,0,0);let gap=Math.sqrt(2.1/Math.max(1,n));
  for(;list.length<n&&gap>.01;gap*=.94){list.length=0;for(let y=-1,r=0;y<=1;y+=gap*.87,r++)for(let x=-1+(r%2)*gap/2;x<=1;x+=gap)if(pen.isPointInPath(path,x,y,'nonzero'))list.push([x,y])}
  pen.restore();for(let k=0;list.length>n&&list.length>1;k++)list.splice(Math.floor(((k*.618)%1)*list.length),1);list.gap=gap;return list
 }
 const spread=()=>{w=canvas.clientWidth;h=canvas.clientHeight;const z=Math.min(2,devicePixelRatio||1);canvas.width=Math.max(1,w*z);canvas.height=Math.max(1,h*z);pen.setTransform(z,0,0,z,0,0)};
 function draw(){
  if(!page.open||!w||!h)return;frame=requestAnimationFrame(draw);pen.clearRect(0,0,w,h);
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
 const dotOf=(m,i)=>({m,color:colorOf(m,i),x:w/2,y:h/2,wait:(i%17)*22});
 const fill=()=>{const n=dots.length;if(!n)return;for(let i=n;i<170;i++)dots.push({color:dots[i%n].color,x:w/2,y:h/2})};
 function form(i){
  step=i;clock=performance.now();
  [...$('cheerSteps').children].forEach((b,k)=>{b.classList.toggle('on',k<=i);b.setAttribute('aria-current',k===i?'step':'false')});
  if(i===top&&!live){const ms=reduced()?200:2600;live=performance.now()+ms;clearTimeout(tell);tell=setTimeout(()=>{if(page.open&&step===i)page.classList.add('ready')},ms)}
  const size=Math.min(w,h)*.42,cx=w/2,cy=h/2,path=FORMS[i],mine=dots.filter(d=>d.m).length,main=path?seats(path,mine):[],places=path?[...main,...seats(path,Math.max(1,dots.length-mine))]:[];
  wide=path?clamp(main.gap*.4,.03,.2):.4;
  dots.forEach((d,k)=>{const p=places[k]||[0,0];d.fx=d.x;d.fy=d.y;d.tx=cx+p[0]*size;d.ty=cy+p[1]*size;d.wait=(k%17)*22});
  $('cheerLine').textContent=i===top&&party?party:i===0?(LT.line(tree.moments[0])||STEPS[0]):i===3?T('momentCount',tree.moments.length):STEPS[i];
 }
 function walk(i){clearTimeout(timer);form(i);if(i<top)timer=setTimeout(()=>walk(i+1),reduced()?900:1700)}
 function reset(){
  rings=[];hand=null;got=null;went=null;hot=null;live=0;clearTimeout(tell);page.classList.remove('got','ready');
  if(typeof TreePage!=='undefined'&&typeof TreePage.rest==='function')TreePage.rest();
  cancelAnimationFrame(frame);clearTimeout(timer)
 }
 // 내 트리 축하: [감정의 길] 네 단계. 서른 순간이 다 모인 뒤에만 열린다. 점을 누르면 그 순간의 영상으로 간다.
 const ready=()=>live>0&&performance.now()>live;
 // go(순간): 그 순간의 영상으로 가는 길. 주지 않으면 지금 트리 안에서 가거나 그 트리를 연다.
 const way=t=>m=>{if(typeof TreePage!=='undefined'&&TreePage.tree===t&&!$('treePage').hidden){TreePage.play(m.momentKey);return}const i=t.given?-1:(typeof SITE!=='undefined'?SITE.trees.indexOf(t):-1),url=t.key?'/tree?t='+encodeURIComponent(t.key):t.given?'/tree?g='+encodeURIComponent(t.given):i>=0?'/tree?g=s'+i:'';if(url&&typeof LT!=='undefined'&&LT.go)LT.go(url,{at:t.moments.indexOf(m),play:true})};
 function open(t,text='',go=null){
  if(!t?.moments?.length||t.moments.length<30)return;
  const last=marks(t).filter(x=>!text||x.text===text).at(-1);
  text=last?last.text+(fresh(t)?'':'\n'+T('inNDays',last.days)):text;
  reset();went=go||way(t);tree=t;party=text;top=level(t.moments.length);
  $('cheerSteps').replaceChildren(...STEPS.map((s,i)=>{const b=LT.button('',s,()=>{clearTimeout(timer);form(i)});b.type='button';b.disabled=i>top;return b}));
  $('cheerSend').textContent=sends(t)?T('asShape'):T('send');
  page.showModal();spread();dots=t.moments.slice(0,300).map(dotOf);fill();walk(0);frame=requestAnimationFrame(draw)
 }
 // 모양으로 받은 공유: 흩어진 순간들이 바로 그 모양(하트·별·나무)으로 모이고, 점을 누르면 그 순간이 나온다.
 function receive(t,s,pick){
  const rows=t.moments.slice(0,Math.max(1,Math.min(300,Number(s?.n)||t.moments.length)));if(!rows.length||page.open)return;
  reset();got={pick,hot:null};tree=t;party=T('inNDays2',{n:rows.length,d:s.days||1});top=FORM[s.form]||2;
  $('cheerSteps').replaceChildren();page.classList.add('got');page.showModal();spread();dots=rows.map(dotOf);fill();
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
 // 며칠 만에: 첫 순간을 담은 날부터 오늘까지(첫날이 1일째)
 function days(t,upto=0){if(!t?.firstSavedAt)return 1;return Math.max(1,Math.round((midnight(Date.now())-midnight(t.firstSavedAt))/864e5)+1)}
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
  clearTimeout(timer);
  timer=setTimeout(()=>{if(typeof TreePage==='undefined'||TreePage.tree?.key!==t.key||page.open||document.querySelector('dialog[open]'))return;open(TreePage.tree,hit[1])},700)
 }
 // 그 자란 만큼의 그림(새싹 · 잎 · 꽃봉오리 · 꽃)
 const stem='<path d="M32 60V30" stroke="#5c9a3a" stroke-width="5" stroke-linecap="round" fill="none"/>';
 const side=(x,y,k=1)=>'<path d="M32 '+y+'C'+(32+x*.3)+' '+(y-13*k)+' '+(32+x*.8)+' '+(y-14*k)+' '+(32+x)+' '+(y-9*k)+'C'+(32+x*.8)+' '+(y+3*k)+' '+(32+x*.35)+' '+(y+4*k)+' 32 '+y+'Z" fill="'+(x<0?'#8fce4f':'#79bb3f')+'"/>';
 const BUDS=[stem+side(-20,34)+side(20,32),stem+side(-23,50,1.1)+side(23,44,1.1)+side(-19,33)+side(19,28),stem+side(-21,50)+side(21,46)+'<path d="M32 36c-11-4-12-18 0-30 12 12 11 26 0 30Z" fill="#ff8fb0"/><path d="M32 36c-6-7-6-18 0-26 6 8 6 19 0 26Z" fill="#ffb7cc"/>',stem+side(-21,54)+side(21,50)+[0,1,2,3,4].map(i=>'<ellipse cx="32" cy="12" rx="8" ry="11" fill="#ff8fb0" transform="rotate('+i*72+' 32 23)"/>').join('')+'<circle cx="32" cy="23" r="6.5" fill="#ffe143"/>'];
 const bud=n=>'<svg viewBox="0 0 64 64" aria-hidden="true">'+BUDS[level(n)]+'</svg>';
 const spot=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}};
 const near=p=>{const reach=Math.max(40,Math.min(w,h)*.42*wide*1.25);let best=null,far=reach;for(const d of dots)if(d.m){const q=Math.hypot(d.x-p.x,d.y-p.y);if(q<far){far=q;best=d}}return best};
 canvas.onclick=e=>{const d=(got||ready())&&near(spot(e));if(!d)return;const g=got,to=went;page.close();if(g)g.pick(d.m);else to?.(d.m)};
 canvas.onpointermove=e=>{hand=spot(e);hot=(got||ready())?near(hand):null;if(got)got.hot=hot;canvas.style.cursor=hot?'pointer':''};
 canvas.onpointerdown=e=>{hand=spot(e);if(!reduced())rings.push({...hand,at:performance.now()})};
 canvas.onpointerleave=canvas.onpointercancel=()=>{hand=null};
 page.onclose=()=>{got=null;went=hot=null;live=0;clearTimeout(tell);canvas.style.cursor='';page.classList.remove('got','ready');cancelAnimationFrame(frame);clearTimeout(timer)};
 $('cheerSend').onclick=()=>{const t=tree;page.close();if(typeof Share==='undefined')return;Share.open(t,{skin:t.skin,...(sends(t)?{form:['','tree','heart','star'][step]||'star'}:{})})};
 new ResizeObserver(()=>{if(page.open&&(canvas.clientWidth!==w||canvas.clientHeight!==h)){spread();form(step)}}).observe(canvas);
 return {open,check,word,days,marks,bud,receive,picture,sends,level}
})();
