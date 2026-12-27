// 나의 취향 변화 지도(디자인 11판 tastemap.js). 성적표 창의 다섯 번째 칸.
//   담은 날 · 고른 느낌 · 나온 사람은 센 것이고, "무엇에서 멈췄나"는 제목 · 한 줄 · 내 메모에 적힌 낱말을 센 것이다. AI 가 아니고 서버에 묻지 않는다.
//   그림으로 자랑할 때는 메모와 영상 사진을 넣지 않는다.
import { own, end, call, first, go } from './report-core.js';
const { el, button } = LT, { mood, tints } = Feel51, DAY = 864e5, GREY = '#b9b2a3',
KIND=[['무대와 춤',/직캠|fancam|무대|안무|댄스|퍼포먼스|춤|dance|stage|performance|choreo/i],['노래와 목소리',/노래|보컬|고음|목소리|음색|라이브|커버|cover|vocal|sing|ost/i],['얼굴과 눈빛',/얼굴|눈빛|눈웃음|비주얼|잘생|예쁘|예뻐|미소|윙크|visual/i],['웃긴 모습',/웃|ㅋㅋ|예능|장난|개그|놀려|funny|laugh/i],['말과 이야기',/인터뷰|브이로그|vlog|라방|토크|편지|말투|비하인드|behind|interview/i],['둘의 사이',/케미|둘이|서로|챙겨|짝꿍|안아|껴안|hug/i]],
 UNIT=[1,2,3,7,14,30,91,365],to=w=>{const c=(w.charCodeAt(w.length-1)-44032)%28;return w+(c&&c!==8?'으로':'로')},noon=t=>{const d=new Date(t);d.setHours(12,0,0,0);return +d},
 dayN=t=>{const d=new Date(t);return (d.getMonth()+1)+'월 '+d.getDate()+'일'},month=t=>{const d=new Date(t);return (d.getFullYear()%100)+'년 '+(d.getMonth()+1)+'월'};
const best=n=>{const m=Math.max(...n);return m>0?n.indexOf(m):-1};
// 한 묶음을 센다
function sum(l){
 const feels=[0,0,0,0,0,0],kinds=KIND.map(()=>0),who=new Map();
 for(const x of l){feels[Math.min(5,mood(x.m))]++;const s=[x.m.videoTitle,x.m.note,x.m.memo].join(' ');KIND.forEach(([,r],i)=>{if(r.test(s))kinds[i]++});for(const p of x.who)if(!Folks.isGroup(p))who.set(p,(who.get(p)||0)+1)}
 return {l,n:l.length,feels,kinds,who:[...who].sort((a,b)=>b[1]-a[1]),kind:best(kinds),feel:best(feels.slice(0,5))}
}
export function read(){
 const l=own().filter(x=>x.m.at);if(l.length<6)return {few:l.length};
 const a=noon(l[0].m.at),span=Math.round((noon(l.at(-1).m.at)-a)/DAY)+1;if(new Set(l.map(x=>noon(x.m.at))).size<3)return {few:l.length,oneDay:true};
 // 때를 나누는 길이: 칸이 여덟을 넘지 않는 가장 짧은 것. 아무것도 담지 않은 때가 이어지면 한 칸으로 줄인다
 const far=new Date(a).getFullYear()!==new Date(l.at(-1).m.at).getFullYear(),cutBy=u=>{const box=Array.from({length:Math.ceil(span/u)},()=>[]);for(const x of l)box[Math.floor(Math.round((noon(x.m.at)-a)/DAY)/u)].push(x);const o=[];box.forEach((b,i)=>{if(!b.length&&o.length&&!o.at(-1).n)return;const t=b.length?noon(b[0].m.at):0;o.push({...sum(b),name:!b.length?'':u>=30?month(t):(far?(new Date(t).getFullYear()%100)+'년 ':'')+dayN(t)})});return o};
 let P;for(const u of UNIT){P=cutBy(u);if(P.length<=8)break}
 // 가장 많이 나온 다섯 사람과 그 밖
 const five=sum(l).who.slice(0,5).map(x=>x[0]);for(const p of P){p.people=[0,0,0,0,0,0];for(const x of p.l){const k=five.findIndex(f=>x.who.includes(f));p.people[k<0?5:k]++}}
 const felt=l.filter(x=>mood(x.m)<5).length,cut=Math.max(3,l.length*.3),part=q=>{const o=[];for(const p of q){o.push(...p.l);if(o.length>=cut)break}return sum(o)};
 return {P,l,span,five,felt,by:five.length>1&&felt<l.length*.5?'who':'feel',from:part(P),now:part([...P].reverse())}
}
// 느낌의 물결: 담은 것이 많을수록 두껍고, 색은 그때 고른 느낌의 몫이다
const FIVE=['#ff8fb1','#8fb8ff','#ffd84a','#7fe0c8','#b9a8ff'];
function wave(g,x0,y0,W,H,R,by){
 // 사람: 그 밖은 회색. 느낌: 고른 순간만 센다
 const P=R.map(p=>{const v=by==='who'?p.people:[...p.feels.slice(0,5),0];return {n:v.reduce((a,b)=>a+b,0),feels:v}}),color=by==='who'?FIVE:tints,m=P.length,top=Math.max(1,...P.map(p=>p.n)),X=k=>x0+(k+.5)*W/m,cy=y0+H/2,pts=[{x:x0,t:0,s:P[0].feels.map(()=>0)},...P.map((p,k)=>{const t=p.n?Math.max(10,H*Math.sqrt(p.n/top)):3;return {x:X(k),t,s:p.feels.map(v=>p.n?v/p.n:1/6)}})];pts.push({...pts.at(-1),x:x0+W});pts[0].s=pts[1].s;
 const edge=(p,k)=>cy-p.t/2+p.t*p.s.slice(0,k).reduce((a,b)=>a+b,0);
 for(let k=0;k<6;k++){g.beginPath();g.moveTo(pts[0].x,edge(pts[0],k));for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],c=(a.x+b.x)/2;g.bezierCurveTo(c,edge(a,k),c,edge(b,k),b.x,edge(b,k))}for(let i=pts.length-1;i>=0;i--){const b=pts[i];if(i===pts.length-1)g.lineTo(b.x,edge(b,k+1));else{const a=pts[i+1],c=(a.x+b.x)/2;g.bezierCurveTo(c,edge(a,k+1),c,edge(b,k+1),b.x,edge(b,k+1))}}g.closePath();g.fillStyle=k<5?color[k]:GREY;g.globalAlpha=k<5?1:.45;g.fill()}
 g.globalAlpha=1
}
function headline(r){
 const a=r.from.kind,b=r.now.kind,f=r.from.feel,h=r.now.feel;
 if(a>=0&&b>=0&&a!==b)return [KIND[a][0]+'에서',to(KIND[b][0])];
 if(f>=0&&h>=0&&f!==h)return [first(f)+'에서',to(first(h))];
 if(b>=0)return ['처음도 지금도',KIND[b][0]];return ['내 마음이','지나온 길']
}
const person=s=>s.who[0]?call(s.who[0][0]):'';
function tale(r){const a=person(r.from),b=person(r.now),k=r.now.feel;return [a&&b?(a===b?'처음부터 지금까지 '+a+' 앞에서 가장 많이 멈췄어.':'처음엔 '+a+', 요즘은 '+b+' 앞에서 가장 많이 멈춰.'):'',k>=0?'요즘 가장 많이 고른 느낌은 '+end(first(k),'이야','야')+'.':''].filter(Boolean).join(' ')}
// ---------- 화면 ----------
export function tasteMap(b){
 const r=read();if(!r.P){b.append(el('div','tmNone'));b.lastChild.append(el('h2','','아직 길이 짧아'),el('p','',r.oneDay?'순간이 거의 같은 날에 담겼어. 여러 날에 걸쳐 담으면, 마음이 옮겨 간 길이 여기에 그려져':'순간이 여섯은 모여야 길이 보여. 지금은 '+r.few+'개야'),el('p','rpNote','옛날에 본 영상이면 순간의 ⋯ 에서 [언제 · 누구] 를 진짜 날짜로 고쳐 줘'));return}
 const [h1,h2]=headline(r),head=el('div','tmHead'),t=el('h2','');t.append(el('span','',h1),' ',el('b','',h2));head.append(t,el('p','',tale(r)));
 const box=el('div','tmMap'),inn=el('div',''),cv=el('canvas',''),cols=el('div','tmCols'),W=Math.max(920,r.P.length*110),H=250,q=Math.min(2,devicePixelRatio||1);inn.style.minWidth=r.P.length*108+'px';cv.width=W*q;cv.height=H*q;const g=cv.getContext('2d');g.scale(q,q);let by=r.by;const ink2=()=>{g.clearRect(0,0,W,H);wave(g,0,10,W,H-20,r.P,by)},key=el('div','tmKey'),keys=()=>{ink2();const seg=el('span','tmSeg');for(const [v,t] of [['who','누구'],['feel','느낌']]){if(v==='feel'&&!r.felt||v==='who'&&r.five.length<2)continue;const x=button('',t,()=>{by=v;keys()});x.setAttribute('aria-pressed',v===by);seg.append(x)}const names=by==='who'?[...r.five.map((p,i)=>[call(p),FIVE[i]]),['그 밖',GREY]]:[0,1,2,3,4].map(i=>[first(i),tints[i]]);key.replaceChildren(...(seg.childElementCount>1?[seg]:[]),...names.map(([n,c])=>{const i=el('i','',n);i.style.setProperty('--c',c);return i}))};keys();cv.setAttribute('role','img');cv.setAttribute('aria-label',h1+' '+h2);
 const side=el('div','tmTwo');let at=-1;
 const card=(name,s,cls)=>{const c=el('section','tmCard '+cls),max=Math.max(1,...s.kinds),ks=s.kinds.map((v,i)=>[v,i]).filter(x=>x[0]).sort((a,b)=>b[0]-a[0]).slice(0,3),bars=el('div','tmBars'),face=el('div','tmWho'),said=[...s.l].reverse().find(x=>x.m.memo&&x.m.memo.length<90);
  for(const [v,i] of ks){const p=el('p',''),k=el('i','');k.style.setProperty('--w',v/max*100+'%');p.append(el('span','',KIND[i][0]),k,el('b','',v+'번'));bars.append(p)}
  for(const [p,n] of s.who.slice(0,3)){const x=s.l.find(x=>x.who.includes(p)),w=el('span',''),im=LT.pic(el('img'),{...x.m,thumb:true});im.alt='';w.append(im,el('b','',call(p)),el('small','',n+'번'));face.append(w)}
  const f=el('div','tmFeel'),tot=s.feels.slice(0,5).reduce((a,b)=>a+b,0);s.feels.slice(0,5).forEach((v,i)=>{if(!v)return;const e=el('i','',v/tot>.16?first(i):'');e.style.cssText='--c:'+tints[i]+';flex:'+v;e.title=first(i)+' '+v+'번';f.append(e)});
  c.append(el('h3','',name),el('small','tmN','순간 '+s.n+'개'));if(s.who.length)c.append(face);if(ks.length)c.append(bars);if(tot)c.append(f);if(said){const m=button('tmSaid','“'+said.m.memo.replace(/\s+/g,' ').trim()+'”',()=>go(said));c.append(m)}return c};
 const paint=()=>{const s=at<0?r.now:r.P[at];side.replaceChildren(card('처음',r.from,'a'),el('i','tmTo','→'),card(at<0?'요즘':r.P[at].name,s,'b'));cols.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',+x.dataset.k===at))};
 cols.style.gridTemplateColumns='repeat('+r.P.length+',minmax(0,1fr))';
 cols.append(...r.P.map((p,k)=>{const x=button('','',()=>{at=at===k?-1:k;paint()},p.name+' 순간 '+p.n+'개');x.dataset.k=k;x.disabled=!p.n;x.append(el('b','',p.name||'· · ·'),el('small','',p.n?p.kind>=0?KIND[p.kind][0]:'순간 '+p.n+'개':'쉬어 갔어'));return x}));
 inn.append(cv,cols);box.append(inn);paint();
 const acts=el('div','rpActs tmActs');acts.append(button('yes','자랑하기',()=>void import('/v51/brag11.js').then(async m=>{await m.ready;m.show({head:'취향 지도 자랑하기',draw:(f,W,H)=>poster(r,f,W,H),file:'나의_취향_변화_지도_러브트리.png',title:'나의 취향 변화 지도'})},()=>LT.toast(T('listLoadFailed')))));
 b.append(head,key,box,side,acts,el('p','rpNote','물결이 두꺼울수록 많이 담은 때야. 무엇에서 멈췄는지는 제목과 내 속마음에 적힌 낱말을 세었어. 때를 누르면 그때와 견줘 볼 수 있어'))
}
// ---------- 자랑하는 그림: 스토리 1080×1920 · 게시물 1080×1350 ----------
async function poster(r,face=Brand.now,W=1080,H=1350){
 const big=H>1500,M=56,c=document.createElement('canvas'),g=c.getContext('2d'),F=(w,s)=>w+' '+s+'px "Pretendard Variable",Pretendard,sans-serif',ink='#231f17',soft='#231f1799';c.width=W;c.height=H;
 const text=(t,x,y,w,z,al='left',col=ink,max=W-2*M)=>{for(;z>22;z-=2){g.font=F(w,z);g.letterSpacing=z*-.05+'px';if(g.measureText(t).width<=max)break}g.textAlign=al;g.fillStyle=col;g.fillText(t,x,y);return g.measureText(t).width},box=(x,y,w,h,q,f)=>{g.fillStyle=f;g.beginPath();g.roundRect(x,y,w,h,q);g.fill()};
 const [a,b]=headline(r);try{await document.fonts.load(F(900,90),a+b+'처음요즘너는누구에서누구로왔어')}catch{}
 const im=await new Promise(q=>{const i=new Image();i.onload=()=>q(i);i.onerror=()=>q(null);i.src=LT.lemon(face)});
 g.fillStyle=Brand.color(face);g.fillRect(0,0,W,H);
 let y=big?170:104;text('나의 취향 변화 지도',M,y,780,big?42:36,'left',soft);y+=big?122:102;text(a,M,y,880,big?104:88,'left','#231f1780');y+=big?132:112;text(b,M,y,900,big?132:112);y+=big?70:50;
 // 물결
 const ph=big?600:400,wh=ph-(big?170:138);box(M-8,y,W-2*M+16,ph,48,'#fffaf2');g.save();g.beginPath();g.roundRect(M-8,y,W-2*M+16,ph,48);g.clip();wave(g,M-8,y+28,W-2*M+16,wh-34,r.P,r.by);g.restore();
 text(r.P[0].name,M+28,y+wh+30,720,28,'left',soft);text(r.P.at(-1).name||'요즘',W-M-28,y+wh+30,720,28,'right',soft);
 {let x=M+28;const yy=y+ph-34,names=r.by==='who'?r.five.map((p,i)=>[call(p),FIVE[i]]):[0,1,2,3,4].map(i=>[first(i),tints[i]]);for(const [n,k] of names){g.font=F(800,30);g.letterSpacing='-1.5px';const w=g.measureText(n).width;if(x+w+34>W-M-20)break;g.fillStyle=k;g.beginPath();g.arc(x+12,yy-10,12,0,7);g.fill();g.fillStyle=ink;g.textAlign='left';g.fillText(n,x+34,yy);x+=w+66}}
 y+=ph+24;
 // 처음 → 요즘
 const cw=(W-2*M+16-24)/2,ch=big?430:300,card=(x,t,s)=>{box(x,y,cw,ch,44,'#fffffff0');const n=person(s),z=36;let yy=y+(big?66:54);text(t,x+z,yy,780,big?34:30,'left',soft);text('순간 '+s.n+'개',x+cw-z,yy,680,big?30:26,'right',soft);yy+=big?108:80;text(n||(s.kind>=0?KIND[s.kind][0]:'내 마음'),x+z,yy,900,big?84:68,'left',ink,cw-2*z);if(s.who[0]){yy+=big?52:42;text(s.who[0][1]+'번 멈춤',x+z,yy,700,big?34:29,'left',soft)}
  yy+=big?44:28;let px=x+z;for(const [v,f] of [[s.kind>=0?KIND[s.kind][0]:'','#231f1712'],[s.feel>=0?first(s.feel):'',tints[s.feel]]]){if(!v)continue;const q=big?34:28;g.font=F(800,q);g.letterSpacing=q*-.05+'px';const w=g.measureText(v).width+q*1.2,h=q*1.75;if(px+w>x+cw-18){px=x+z;yy+=h+10}box(px,yy,w,h,h/2,f);g.textAlign='left';g.fillStyle=ink;g.fillText(v,px+q*.6,yy+h*.68);px+=w+10}};
 card(M-8,'처음',r.from);card(M-8+cw+24,'요즘',r.now);g.fillStyle=ink;g.beginPath();g.arc(W/2,y+ch/2,34,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=6;g.lineCap=g.lineJoin='round';g.beginPath();g.moveTo(W/2-13,y+ch/2);g.lineTo(W/2+13,y+ch/2);g.moveTo(W/2+3,y+ch/2-11);g.lineTo(W/2+14,y+ch/2);g.lineTo(W/2+3,y+ch/2+11);g.stroke();
 const tail=H-(big?84:50);text('너는 누구에서 누구로 왔어?',M,tail-(big?78:58),800,big?44:36);text('LoveTree',M,tail,900,big?56:44);
 if(im){const w=big?230:150,h=w*im.height/im.width;g.drawImage(im,W-w-M+6,H-h-(big?46:24),w,h)}return c
}
