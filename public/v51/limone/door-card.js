// 내 덕질 성적표: 멈춘 순간이 하나씩 하트에 들어가 점수가 되고, 끝에 성적표가 나온다.
//   기록 열일곱은 공개해도 되는 보기이고, 점수와 네 과목은 여기서 센다(순간 1 · 느낌 2 · 속마음 3).
//   유튜브가 주는 대표 그림만 쓴다. 재생기도 소리도 없고, 보일 때만 돈다.
import {kit} from './door-kit.js';
import {esc} from '/v5/limone/views/kit.js';
import {DW} from './door-words.js';
// 점 하나가 마음 하나인 하트. 하트의 크기가 곧 점수다
const Heart=(()=>{
 // 하트 곡선을 각도마다의 길이로 바꿔 둔다. 점은 가운데부터 채워지므로 몇 개를 넣어도 늘 하트 모양이다
 const R=new Float32Array(720);for(let k=0;k<7200;k++){const t=k/7200*Math.PI*2,x=16*Math.sin(t)**3,y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)),a=(Math.atan2(y,x)/(Math.PI*2)*720+720)%720|0;R[a]=Math.max(R[a],Math.hypot(x,y))}for(let i=0;i<720;i++)if(!R[i])R[i]=R[(i+719)%720];
 const level=(x,y)=>Math.hypot(x,y)/R[(Math.atan2(y,x)/(Math.PI*2)*720+720)%720|0],kept=new Map();
 // m 점이 꽉 찬 하트 하나가 되는 자리들(가로 ±16)
 function spots(m){m=Math.max(12,Math.round(m));if(kept.has(m))return kept.get(m);const a=Math.sqrt(565.5*2/(Math.sqrt(3)*m)),h=a*Math.sqrt(3)/2,l=[];for(let r=0,y=-20;y<20;y+=h,r++)for(let x=-19+(r%2)*a/2;x<19;x+=a){const s=level(x,y);if(s<1.6)l.push([x,y,s])}l.sort((p,q)=>p[2]-q[2]);const o={a,l};if(kept.size>12)kept.clear();kept.set(m,o);return o}
 const line=(g,k)=>{g.beginPath();for(let i=0;i<=120;i++){const t=i/120*Math.PI*2,x=16*Math.sin(t)**3*k,y=-(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t))*k;i?g.lineTo(x,y):g.moveTo(x,y)}g.closePath()};
 // cols: 점마다의 색, full: 꽉 찼을 때의 점수, n: 지금 몇 점까지 보일지, rim: 테두리 색
 function draw(g,cx,cy,size,cols,full,{n=cols.length,rim='',soft=''}={}){const u=size/34,{a,l}=spots(full),r=a*.43;g.save();g.translate(cx,cy+size*.045);g.scale(u,u);if(soft||rim){line(g,1.06);if(soft){g.fillStyle=soft;g.fill()}if(rim){g.strokeStyle=rim;g.lineWidth=2/u;g.setLineDash([5/u,6/u]);g.stroke();g.setLineDash([])}}const top=Math.min(n,cols.length,l.length);for(let i=0;i<top;i++){const age=n-i,p=l[i],k=age<9?Math.max(0,Math.sin(Math.min(1,age/9)*Math.PI*.62)*1.12):1;g.fillStyle=cols[i];g.beginPath();g.arc(p[0],p[1],r*k,0,7);g.fill()}g.restore()}
 return {draw}
})();
const C={설렘:'#ff7fae',웃음:'#ffab3d',뭉클:'#5fb6ff',멋짐:'#a97fff',귀여움:'#5fc77f'};
const ROWS=[['zzKUi17erkM','설렘',1,13,1],['K1Gg6Kc7OaE','멋짐',0,13],['kSGVPn6MyaM','멋짐',0,14],['oTH2PF4sU1U','설렘',2,15,1],['CnzAGiaWszQ','웃음',3,15,0],['eTYxHufMZkQ','뭉클',0,17],['afwP0Mp51UE','웃음',0,18],['AL9emfp3B2Y','웃음',0,18],['bjXOaY3yT_w','웃음',0,19],['U9gqHwKVaGU','웃음',4,19,0],['nmWzH0tAqMo','귀여움',0,20],['gIxTGKYJ_I0','귀여움',0,20],['aiPG4oxDTDo','설렘',5,21,1],['bgq8c42xpTM','웃음',0,21],['jVkPk5bDZ_E','귀여움',0,21],['nnpUJIW8r80','설렘',0,22],['a6amF-_-TNc','뭉클',6,23,1]];
const WORTH=6;      // 순간 1 + 느낌 2 + 속마음 3. 열일곱 순간 모두 느낌과 속마음이 있다
const CSS=`.cdStage{position:relative;width:min(100%,1180px);height:clamp(320px,calc(100svh - 400px),620px);margin:0 auto;border-radius:28px;overflow:hidden;background:#ffe3ec;color:#2a1420;text-align:left}.cdStage canvas{position:absolute;left:0;top:0;width:100%;height:100%}
.cdM{position:absolute;left:var(--mx);top:var(--my);width:var(--mw);translate:-50% -50%;z-index:3}.cdM i{display:block;aspect-ratio:var(--ar);border-radius:18px;background:#0002 center/cover;box-shadow:0 0 0 5px #fff,0 16px 38px #0003}.cdM b{position:absolute;left:50%;bottom:-20px;translate:-50% 0;padding:9px 18px 11px;border-radius:24px;background:var(--fc);color:#1c1218;font-size:clamp(17px,1.7vw,22px);font-weight:820;letter-spacing:-.05em;white-space:nowrap;box-shadow:0 5px 14px #0002}
.cdR{position:absolute;left:62%;right:4%;top:50%;translate:0 -50%;display:grid;gap:4px}.cdR h3{margin:0;font-size:clamp(19px,2vw,28px);font-weight:830;letter-spacing:-.06em}.cdR strong{font-size:clamp(56px,7vw,100px);font-weight:900;letter-spacing:-.07em;line-height:1}.cdR small{font-size:clamp(16px,1.4vw,19px);font-weight:700;letter-spacing:-.045em;opacity:.75}
.cdG{display:grid;gap:5px;margin-top:10px}.cdG p{display:grid;grid-template-columns:66px 124px 1fr;align-items:center;margin:0;font-size:17px;font-weight:760;letter-spacing:-.05em;opacity:0;transform:translateX(16px);transition:.35s}.cdG p.on{opacity:1;transform:none}.cdG em{font-style:normal;color:#ff3b7a;font-size:20px;letter-spacing:.02em;white-space:nowrap}.cdG em u{text-decoration:none;color:#0002}.cdG span{font-size:15.500px;font-weight:640;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cdW{position:absolute;left:2.500%;top:50%;translate:0 -50%;width:20.500%;opacity:0;transition:opacity .4s}.cdW.on{opacity:1}.cdW b{display:block;font-size:clamp(17px,1.600vw,21px);font-weight:820;letter-spacing:-.055em}.cdW svg{display:block;width:100%;overflow:visible}.cdW .a{fill:#ff7fae33}.cdW .l{fill:none;stroke:#ff3b7a;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;animation:cdLine 1.300s ease-out both}.cdW circle{fill:#ff3b7a}.cdW text{font-size:17px;font-weight:700;fill:currentColor;letter-spacing:-.03em}.cdW .v{font-size:21px;font-weight:880}@keyframes cdLine{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
.cdGo{display:flex;justify-content:center;margin-top:18px}
@media(max-width:760px){.cdStage{height:clamp(410px,calc(100svh - 392px),540px);border-radius:22px}.cdR{left:5%;right:5%;top:auto;bottom:14px;translate:none;text-align:center;gap:2px}.cdR h3{font-size:18px}.cdR strong{font-size:46px}.cdR small{font-size:15px}.cdG{grid-template-columns:1fr 1fr;gap:4px 10px;margin-top:6px}.cdG p{grid-template-columns:auto auto;justify-content:center;gap:6px;font-size:15px}.cdG em{font-size:16px;letter-spacing:0}.cdG span{display:none}.cdW{left:8%;right:8%;width:auto;top:33%;padding:14px 16px 10px;border-radius:20px;background:#fff6fae6;box-shadow:0 10px 26px #0001}.cdStage:has(.cdW.on) canvas{opacity:.25}.cdStage canvas{transition:opacity .4s}}`;
export function reportCard(host,free){
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,step=(v,l)=>l.filter(k=>v>=k).length,days=new Map();for(const r of ROWS)days.set(r[3],(days.get(r[3])||0)+1);
 const since=ROWS.at(-1)[3]-ROWS[0][3]+1,best=Math.max(...days.values()),kinds=new Set(ROWS.map(r=>r[1])).size,full=ROWS.length*WORTH,MARKS=[[DW('cdA'),Math.ceil(days.size/since*5),DW('cdAs',{a:since,b:days.size})],[DW('cdB'),step(best,[1,3,6,12,25]),DW('cdBs',{n:best})],[DW('cdC'),kinds,DW('cdCs',{n:kinds})],[DW('cdD'),5,DW('cdDs')]];
 host.innerHTML='<style>'+CSS+'</style><div class="cdStage" role="img" aria-label="'+esc(DW('cdName'))+'"><canvas></canvas><div class="cdW"></div><div class="cdR"><h3></h3><strong>'+esc(DW('cdN',{n:0}))+'</strong><small></small><div class="cdG">'+MARKS.map(([a,n,w])=>'<p>'+a+'<em>'+'♥'.repeat(n)+'<u>'+'♥'.repeat(5-n)+'</u></em><span>'+w+'</span></p>').join('')+'</div></div></div>'+(Lang.now==='ko'?'<div class="cdGo"><button type="button" class="pill primary">내 성적표 보기</button></div>':'');
 const $=q=>host.querySelector(q),stage=$('.cdStage'),road=$('.cdW'),cv=$('canvas'),g=cv.getContext('2d'),num=$('strong'),cap=$('h3'),sub=$('small'),marks=[...host.querySelectorAll('.cdG p')];{const go=$('.cdGo button');if(go)go.onclick=()=>{if(Store.nick)Space51.record();else LT.login('들어오면 내 성적표를 볼 수 있어요')}}
 let W=0,H=0,D=1,ph=false,run=0,on=false,seen=false,shown=0;const cols=ROWS.flatMap(r=>Array(WORTH).fill(C[r[1]]));
 const fit=()=>{W=stage.clientWidth;H=stage.clientHeight;ph=innerWidth<=760;D=Math.min(2,devicePixelRatio||1);cv.width=W*D;cv.height=H*D},heart=()=>ph?[W/2,H*.33,Math.min(W*.74,H*.52)]:[W*.4,H*.465,Math.min(H*.84,W*.36)];
 const paint=n=>{shown=n;g.setTransform(D,0,0,D,0,0);g.clearRect(0,0,W,H);const [x,y,z]=heart();Heart.draw(g,x,y,z,cols,full,{n:n>=full?n+9:n,rim:'#2a142044',soft:'#ffffffa6'});num.textContent=DW('cdN',{n:Math.min(full,Math.round(n))})};
 const K=kit(stage,()=>{on=true;loop()}),nap=K.nap,fill=(a,b,ms,ok)=>new Promise(r=>{const t0=K.clock(),f=()=>{if(!ok())return r();const k=Math.min(1,(K.clock()-t0)/ms);paint(a+(b-a)*k);k<1?requestAnimationFrame(f):r()};f()});
 // 마음이 자란 길: 날마다 쌓인 점수. 하트가 왼쪽으로 비키고 그 자리에 선이 그어진다
 const hill=el9=>{const a=ROWS[0][3],z=ROWS.at(-1)[3],sum=[];let v=0;for(let d=a;d<=z;d++){v+=(days.get(d)||0)*WORTH;sum.push(v)}const w=300,h=150,X=i=>16+i/(sum.length-1)*(w-44),Y=q=>h-28-q/full*(h-58),p=sum.map((q,i)=>(i?'L':'M')+X(i).toFixed(1)+' '+Y(q).toFixed(1)).join('');
  el9.innerHTML='<b>'+esc(DW('cdRoad'))+'</b><svg viewBox="0 0 '+w+' '+h+'"><path class="a" d="'+p+'L'+X(sum.length-1)+' '+(h-28)+'L16 '+(h-28)+'Z"/><path class="l" pathLength="1" d="'+p+'"/><circle cx="'+X(sum.length-1)+'" cy="'+Y(full)+'" r="6"/><text x="16" y="'+(h-8)+'">'+esc(DW('cdDay',{n:a}))+'</text><text x="'+(X(sum.length-1)+8)+'" y="'+(h-8)+'" text-anchor="end">'+esc(DW('cdDay',{n:z}))+'</text><text class="v" x="'+(X(sum.length-1)+8)+'" y="'+(Y(full)-13)+'" text-anchor="end">'+esc(DW('cdN',{n:full}))+'</text></svg>'};
 const end=()=>{hill(road);road.classList.add('on');cap.textContent=DW('cdCap',{n:since});sub.textContent=DW('cdSub',{n:300-full});marks.forEach(m=>m.classList.add('on'))};
 async function loop(){const me=++run,ok=()=>me===run&&on;fit();
  if(calm){paint(full);end();return}
  while(ok()){
   stage.querySelectorAll('.cdM').forEach(n=>n.remove());marks.forEach(m=>m.classList.remove('on'));road.classList.remove('on');road.textContent='';cap.textContent=DW('cdSize');sub.textContent='';paint(0);await nap(500);let had=0;
   for(const [i,[v,feel,no,day,tall]] of ROWS.entries()){const memo=no?DW('cdMemo').split('|')[no-1]:'';if(!ok())return;sub.textContent=DW('cdDay',{n:day});const to=(i+1)*WORTH;
    if(memo){const m=document.createElement('div'),[hx,hy]=heart(),mw=ph?(tall?W*.36:W*.62):(tall?Math.min(W*.15,H*.52):W*.23);m.className='cdM';m.innerHTML='<i></i><b></b>';m.style.cssText='--mx:'+(ph?W/2:W*.125)+'px;--my:'+(ph?hy:H*.46)+'px;--mw:'+mw+'px;--ar:'+(tall?'3/4':'16/9')+';--fc:'+C[feel];m.firstChild.style.backgroundImage='url(https://i.ytimg.com/vi/'+v+'/'+(tall?'oar2':'hq720')+'.jpg)';m.lastChild.textContent=memo;stage.append(m);{const i=new Image(),n=m.firstChild;i.onload=i.onerror=()=>{if(i.naturalWidth<200)n.style.backgroundImage='url(https://i.ytimg.com/vi/'+v+'/hqdefault.jpg)'};i.src=n.style.backgroundImage.slice(5,-2)}
     m.animate([{opacity:0,transform:'translateY(30px) scale(.8)'},{opacity:1,transform:'none'}],{duration:320,easing:'cubic-bezier(.3,1.4,.5,1)'});await nap(1250);if(!ok())return;
     m.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translate('+(hx-(ph?W/2:W*.125))+'px,'+(hy-(ph?hy:H*.46))+'px) scale(.12)'}],{duration:380,easing:'ease-in',fill:'forwards'}).onfinish=()=>m.remove();await nap(330)}
    await fill(had,to,memo?320:150,ok);had=to}
   if(!ok())return;cap.textContent=DW('cdCap',{n:since});sub.textContent=DW('cdSub',{n:300-full});stage.animate([{scale:1},{scale:1.012},{scale:1}],{duration:320});
   for(const m of marks){await nap(260);if(!ok())return;m.classList.add('on')}await nap(300);if(!ok())return;hill(road);road.classList.add('on');await nap(6200)}
 }
 const play=()=>{if(on||!seen||!free())return;on=true;loop()},rest=()=>{on=false;run++;K.hold(false)};
 fit();paint(full);end();let w0=W;new ResizeObserver(()=>{if(Math.abs(stage.clientWidth-w0)<2)return;w0=stage.clientWidth;fit();if(on)loop();else paint(shown)}).observe(stage);
 new IntersectionObserver(l=>{const e=l.at(-1);seen=e.intersectionRatio>=.45;seen?play():rest()},{threshold:[0,.45]}).observe(stage);
 return {play,rest}
}
