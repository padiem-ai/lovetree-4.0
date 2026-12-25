// 이야기책의 표지 그림 넷. 확정 디자인 v7.12 의 storyart.js 를 그대로 옮겼다. 이 기기 안에서 그리고, 보내기 창에서 보여 주기만 한다.
//   유튜브 그림이 들어가므로 내려받는 단추도, 올리는 길도 두지 않는다. 달라진 것: 글은 사전에 · 날짜를 모르면 적지 않는다 · 틱톡 그림은 넣지 않는다.
export const StoryArt=(()=>{
 const NEED=[1,2,3,1];
 const kept=new Map(),get=src=>{if(!kept.has(src))kept.set(src,new Promise(done=>{const i=new Image;i.crossOrigin='anonymous';i.onload=()=>done(i.naturalWidth>120||src[0]==='/'?i:null);i.onerror=()=>done(null);i.src=src}));return kept.get(src)};
 const shot=async m=>m.kind?null:await get('https://i.ytimg.com/vi/'+m.id+'/hq720.jpg')||await get('https://i.ytimg.com/vi/'+m.id+'/mqdefault.jpg');
 const F=(w,s)=>w+' '+s+'px "Pretendard Variable",Pretendard,sans-serif';
 // 제목을 두 줄로: 두 줄의 길이가 가장 비슷한 자리에서 나눈다
 function halves(t){const w=String(t||'').trim().split(/\s+/);if(w.length<2)return [w[0]||'',''];let best=null;for(let i=1;i<w.length;i++){const a=w.slice(0,i).join(' '),b=w.slice(i).join(' '),d=Math.max(a.length,b.length)+(a.length<b.length?0:.5);if(!best||d<best[0])best=[d,a,b]}return best.slice(1)}
 const day=t=>{const d=new Date(t),z=n=>String(n).padStart(2,'0');return d.getFullYear()+'.'+z(d.getMonth()+1)+'.'+z(d.getDate())};
 async function draw(s,w=1200,h=630){
  const k=Math.min(3,Math.max(0,s.cover||0)),t=h>w,n=NEED[k],step=Math.max(1,Math.floor(s.items.length/n)),mineTo=(s.photos||[]).map(i=>s.items[i]?.m).filter(Boolean),even=s.items.filter((x,i)=>i%step===0).map(x=>x.m),picks=[...mineTo,...(k===1?[...even,...s.items.map(x=>x.m)].filter((m,i,a)=>a.indexOf(m)===i).sort((p,q)=>!!p.vertical-!!q.vertical):even).filter(m=>!mineTo.includes(m))],rest=s.items.map(x=>x.m).filter(m=>!picks.slice(0,n).includes(m)),shots=[],pics=[];
  for(const m of [...picks,...rest]){if(pics.length>=n)break;const p=await shot(m);if(p){pics.push(p);shots.push(m)}}
  const [friend,sun]=await Promise.all(['heart','laugh'].map(x=>get('/v5/lemon/'+x+'.png'))),[a,b]=halves(s.title),dated=s.items.filter(x=>x.at),when=dated.length?day(dated[0].at)+' – '+day(dated.at(-1).at)+'   ·   ':'',meta=when+T('st_artN',s.items.length),words=a+b+meta+'LoveTree';
  try{await Promise.all([900,680].map(w=>document.fonts.load(F(w,96),words)))}catch{}
 const cv=document.createElement('canvas'),c=cv.getContext('2d'),W=cv.width=t?1080:1200,H=cv.height=t?1920:630;
 const specs=cv.specs=[],slots=cv.slots=[];
 const log=(label,xy,info)=>specs.push([label,xy,info]);
 const TAU=Math.PI*2;
 const paint=(col)=>c.fillStyle=col;
 const rect=(x,y,w,h,co,r=0)=>{paint(co);c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
 const circle=(x,y,r,co)=>{paint(co);c.beginPath();c.arc(x,y,r,0,TAU);c.fill()};
 const linear=(x,y,w,h,colors)=>{let g=c.createLinearGradient(x,y,x+w,y+h);colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g};
 const glow=(x,y,r,col)=>{let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');circle(x,y,r,g)};
 const tr=(x,y,d,fn)=>{c.save();c.translate(x,y);c.rotate(d*Math.PI/180);fn();c.restore()};
 const path=(svg,col,lw=0)=>{const p=new Path2D(svg);if(lw){c.lineWidth=lw;c.lineCap=c.lineJoin='round';c.strokeStyle=col;c.stroke(p)}else{paint(col);c.fill(p)}};
 const star=(x,y,r,col,angle=0)=>tr(x,y,angle,()=>{c.scale(r,r);path('M0 -1 Q.085 -.10 .78 0 Q.085 .10 0 1 Q-.085 .10 -.78 0 Q-.085 -.10 0 -1',col)});
 const shade=(a,y,s)=>{c.shadowColor=a;c.shadowOffsetY=y;c.shadowBlur=s};
 const bg=(...colors)=>{rect(0,0,W,H,linear(0,0,0,H,colors));log('바탕',[0,0,W,H],colors.join(' → '))};
 const text=(value,x,y,size,wt,col,spacing=-.045,align='left')=>{c.font=F(wt,size);c.letterSpacing=(size*spacing)+'px';c.textAlign=align;c.textBaseline='alphabetic';paint(col);c.fillText(value,x,y);return c.measureText(value).width};
 const title=(x,y,s,step,w,co,accent=co,al='left')=>{
  let fs=s; for(;fs>16;fs--){c.font=F(900,fs);c.letterSpacing=fs*-.061+'px';if([a,b].every(v=>c.measureText(v).width<w))break}
  text(a,x,y,fs,900,co,-.061,al);text(b,x,y+step,fs,900,accent,-.061,al);
  log('제목',[x,y,y+step],(al==='center'?'중앙':'왼쪽')+' · '+fs+'px / 900 · 자간 −6.1% · 최대 '+w+'px · '+co+' / '+accent);
 };
 const info=(x,y,sz,col,al='left')=>{text(meta,x,y,sz,660,col,-.021,al);log('날짜 · 순간 수',[x,y],(al==='center'?'중앙':'왼쪽')+' · '+sz+'px / 660 · 자간 −2.1% · '+col)};
 const brand=(x,y,sz,col,bar,al='left')=>{
  c.font=F(900,sz);c.letterSpacing=(-.045*sz)+'px';const w=c.measureText('LoveTree').width;
  rect(x-(al==='center'?w/2:0)-sz*.15,y-.31*sz,w+.3*sz,.43*sz,bar,sz*.18);
  text('LoveTree',x,y,sz,900,col,-.045,al);log('LoveTree',[x,y],(al==='center'?'중앙':'왼쪽')+' · '+sz+'px / 900 · 자간 −4.5% · '+col+' / '+bar)
 };
 const character=(p,x,y,w)=>{if(!p)return;const h=Math.round(w*p.height/p.width);c.save();shade('#48234326',8,17);c.drawImage(p,x,y,w,h);c.restore();log('친구',[x,y,w,h],p===sun?'laugh.png':'heart.png')};
 // 중심과 회전은 틀마다 고정한다. 영상의 원래 비율과 네 가장자리는 모두 보인다.
 function photo(x,y,w,h,deg,colors){
  const id=slots.length, m=c.getTransform(), pt=m.transformPoint(new DOMPoint(x,y));
  const cx=Math.round(pt.x),cy=Math.round(pt.y);
  log('사진 '+(id+1),[cx,cy,w,h],deg+'° · '+colors.join(' → ')); slots.push({cx,cy,w,h,deg,colors});
  c.save();c.translate(x-w/2,y-h/2);c.beginPath();c.rect(0,0,w,h);c.clip();
  rect(0,0,w,h,linear(0,h*.12,w*.75,h,colors));glow(.13*w,.88*h,.76*w,colors[0]+'B0');glow(.88*w,.16*h,.56*w,'#FFFFFF55');
  const im=pics[id];if(im){const iw=im.naturalWidth||im.width,ih=im.naturalHeight||im.height,tallShot=shots[id]?.vertical&&iw>ih,sw=tallShot?ih*9/16:iw,r=Math.max(w/sw,h/ih),cw=w/r,ch=h/r;c.drawImage(im,(iw-cw)/2,(ih-ch)*(tallShot?.13:.3),cw,ch,0,0,w,h)}      // 세로 영상은 가운데 세로 칸만 쓴다(양옆 까만 띠가 안 나오게)
  c.restore()
 }
 let seed=211;const rnd=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296};
 if(k===0){
  const ink='#401C2B',red='#D62D50';
  bg('#FFF5E9','#FFE5DC');glow(W,.3*H,W*.59,'#FFC2BFBE');
  function stamp(x,y,w,h,d,r){
   tr(x,y,d,()=>{
    const ww=w+6*r,hh=h+6*r,p=new Path2D();p.rect(-ww/2,-hh/2,ww,hh);
    for(let s of [-1,1])for(let axis of [0,1]){
     const z=axis?hh:ww,count=Math.round(z/(r*3.05));
     for(let i=0;i<count;i++){let u=z*((i+.5)/count-.5),X=axis?s*ww/2:u,Y=axis?u:s*hh/2;
      const start=axis?(s>0?Math.PI/2:-Math.PI/2):(s>0?Math.PI:0);p.moveTo(X+r*Math.cos(start),Y+r*Math.sin(start));p.arc(X,Y,r,start,start+Math.PI);p.closePath()}
    }
    c.save();shade('#6E253B38',16,27);paint('#FFFEFA');c.fill(p,'evenodd');c.restore();
    photo(0,0,w,h,d,['#FFE09C','#FF927F','#F26883','#AD75CE']);
   })
  }
  if(t){stamp(625,1025,560,728,8,14)}else{stamp(903,299,328,420,8,9)}
  function mail(x,y,z){tr(x,y,-14,()=>{c.scale(z,z);path('M-92 30 C-24 31 73 -9 46 -37 C25 -59 -4 -17 6 2 C16 20 61 12 88 4',red,5);path('M93 6 C64 -24 100 -33 101 -13 C122 -33 131 -5 93 6',red)})}
  if(t){mail(178,763,1.22);character(friend,38,1235,280);star(907,475,50,red);star(972,412,19,red);
   title(92,312,150,159,899,ink,red);info(540,1634,44,ink,'center');brand(540,1765,60,ink,'#FF95A8','center')
  }else{mail(631,107,.88);character(friend,510,376,216);star(1118,425,29,red);star(1150,385,13,red);
   title(65,252,119,127,580,ink,red);info(70,462,27,ink);brand(71,567,40,ink,'#FF95A8')}
 }
 if(k===1){
  const ink='#F7F5FF',green='#DAFF74';
  bg('#101026','#191634','#101020');glow(0,H*.26,W*.63,'#6749E5AD');
  function film(x,y,w,d){
   const h=Math.round(w*9/16),gap=Math.round(w*.052),rail=Math.round(w*.113),len=H*2;
   tr(x,y,d,()=>{
    c.save();shade('#010016B0',14,30);rect(-w/2-rail,-len/2,w+rail*2,len,'#06060F');c.restore();
    for(let i=-48;i<49;i++)for(let sign of [-1,1])rect(sign*(w/2+rail*.5)-rail*.22,i*rail*.86,rail*.44,rail*.54,'#504F6F',rail*.09);
    const colors=[['#9991FF','#6F4BFF','#D77DFF','#FFB1C8'],['#73F0EF','#45A0FF','#3553E4','#8276FF']];
    for(let i=0;i<2;i++)photo(0,(i-.5)*(h+gap),w,h,d,colors[i]);
    for(let sign of [-1,1])rect(-w/2,sign*(h+gap)-((sign<0)?h:0),w,h,'#29264C');
   });log('필름 띠',[x,y,w,rail],d+'° · 한쪽 레일 '+rail+'px · 사진 간격 '+gap+'px · #06060F')
  }
  if(t){film(540,955,680,-8);rect(0,0,W,527,linear(0,0,0,527,["#101026","#101026","#101026E8","#10102600"]));rect(0,1390,W,530,linear(0,1390,0,530,["#10102600","#101026EE","#101026","#101026"]));star(947,696,84,green);star(942,583,28,ink);star(131,1348,47,ink);title(540,297,143,151,920,ink,green,'center');info(540,1608,43,ink,'center');brand(540,1748,56,ink,'#674CEC','center')}
  else{film(298,315,420,-9);star(571,162,59,green);star(596,93,17,ink);star(1093,490,26,ink);
   title(643,259,110,119,528,ink,green);info(649,462,26,ink);brand(648,568,39,ink,'#674CEC')}
 }
 if(k===2){
  const ink='#102E63';bg('#9FCBFF','#DFF3FF','#F2FBFF');
  const snow=(x,y,r)=>{circle(x,y,r,'#FFFFFFEA')};
  for(let i=0;i<(t?114:65);i++){const x=W*rnd(),y=H*rnd();snow(x,y,1.2+rnd()**2*(t?8:5))}
  for(let p of (t?[[101,279,30],[936,537,54],[871,625,20],[94,1253,49]]:[[88,175,20],[1073,102,39],[1123,151,15],[119,508,27]]))star(...p,'#FFFFFF');
  const pol=(x,y,w,h,d,cols)=>tr(x,y,d,()=>{
   const z=t?16:10;
   c.save();shade('#34598440',9,14);rect(-w/2-z,-h/2-z,w+2*z,h+4*z,'#FFFFFB',2);c.restore();
   photo(0,0,w,h,d,cols);
   rect(-z*.85,-h/2-z*3.3,z*1.7,z*3.08,'#BC6736',z*.2);rect(-z*.91,-h/2-z*3.45,z*1.43,z*3.08,'#FFAB51',z*.2)
  });
  const cols=[['#FFE7A5','#FFBA6E','#FF8189'],['#FFBBE2','#B59BFF','#8276E5'],['#94F1F0','#36B8DE','#4677E2']];
  if(t){
   path('M-20 1285 Q430 1110 1100 1250 L1100 1950 H-20Z','#F7FCFF');
   path('M-20 1315 Q610 1456 1100 1230 V1950 H-20Z','#FFFFFF');
   path('M-10 593 Q520 792 1100 573','#46688E',5);
   pol(175,843,222,334,12,cols[0]);pol(537,809,345,199,-1,cols[1]);pol(905,828,218,326,-13,cols[2]);
   character(sun,375,1061,330);title(540,305,148,156,910,ink,ink,'center');info(540,1575,44,ink,'center');brand(540,1730,58,ink,'#FFD35B','center')
  }else{
   path('M-40 500 Q280 437 775 510 T1260 458 V660 H-40Z','#F4FAFF');
   path('M-40 490 Q617 669 1240 449 V660 H-40Z','#FFFFFF');
   path('M-30 207 Q600 382 1240 198','#46688E',3);
   pol(248,381,148,224,9,cols[0]);pol(520,393,286,161,1,cols[1]);pol(795,403,149,223,-6,cols[2]);character(sun,907,315,221);
   let fs=103;const s=a+' '+b;for(;fs>15;fs--){c.font=F(900,fs);c.letterSpacing=-.061*fs+'px';if(c.measureText(s).width<=919)break}
   text(s,600,156,fs,900,ink,-.061,'center');log('제목',[600,156],'중앙 · '+fs+'px / 900 · 자간 −6.1% · 최대 919px · '+ink);
   info(600,223,27,ink,'center');brand(600,596,39,ink,'#FFD35B','center')
  }
 }
 if(k===3){
  const ink='#211828',red='#B82A18';
  bg('#FFDF51','#FFEA88');
  function record(x,y,r){
   c.save();shade('#5F260F44',18,24);circle(x,y,r,'#18161C');c.restore();
   tr(x,y,0,()=>{
    const g=c.createConicGradient(.1,0,0);
    ['#15141B','#4A414D','#191820','#101016','#3E394B','#121117','#15141B'].forEach((v,i)=>g.addColorStop(i/6,v));
    circle(0,0,r,g);
    for(let i=.37;i<.994;i+=.012){c.beginPath();c.arc(0,0,r*i,0,TAU);c.lineWidth=1;c.strokeStyle='#FFFFFF20';c.stroke()}
    circle(0,0,r*.343,'#FF5841');circle(0,0,r*.135,'#FF9475');circle(0,0,r*.043,'#18161C');circle(0,0,r*.026,'#FFDE52')
   });log('음반',[x,y,r],'중심 x, y, 반지름 · #18161C / #FF5841');
  }
  function sleeve(x,y,w,d){
   tr(x,y,d,()=>{c.save();shade('#35191F42',14,24);rect(-w/2,-w/2,w,w,'#FF7356');c.restore();
    photo(0,0,w,w,d,['#FFCCB0','#FF8467','#FF493E','#CA164A']);
   })
  }
  const music=(x,y,z,d)=>tr(x,y,d,()=>{c.scale(z,z);path('M0 0 L0 -63 L62 -74 L62 -12 C62 6 29 15 29 -1 C29 -11 44 -17 53 -17 L53 -53 L9 -45 L9 0 C9 20 -25 28 -25 12 C-25 2 -9 -4 0 0Z',ink)});
  if(t){
   record(644,861,390);sleeve(409,1184,661,-7);music(879,1416,1.46,12);
   title(85,286,143,149,910,ink,red);info(540,1652,43,ink,'center');brand(540,1770,58,ink,'#FF8667','center')
  }else{
   record(958,307,211);sleeve(749,342,394,-7);music(562,114,.81,12);
   title(57,262,111,115,499,ink,red);info(63,462,26,ink);brand(64,567,39,ink,'#FF8667')
  }
 }
  return cv
 }
 return {draw}
})();
