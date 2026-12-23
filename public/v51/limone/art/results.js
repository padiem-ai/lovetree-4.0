// #3180 끝난 편의 결과 그림: 버티기 · 월드컵 · 퀴즈(가로 1200×630, 세로 1080×1920). 그림과 자리는 디자인 자료(v7.4 limone/art/results.js) 그대로이고,
// 빈틀에는 그 순간의 유튜브 썸네일을 넣는다. 글은 놀이의 결과와 편 이름뿐이다(회원 이름은 넣지 않는다).
 const PI=Math.PI,white='#fffefa',black='#252130';
 let c,t;
 function panel(w,h){c=document.createElement('canvas');c.width=w;c.height=h;t=c.getContext('2d');t.imageSmoothingQuality='high';return c}
 function mix(a,b,u){return '#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-u)+parseInt(b.slice(i,i+2),16)*u).toString(16).padStart(2,'0')).join('')}
 function stops(g,A){A.forEach((col,i)=>Array.isArray(col)?g.addColorStop(...col):g.addColorStop(i/(A.length-1),col));return g}
 function grad(y,h,...cols){return stops(t.createLinearGradient(0,y,0,y+h),cols)}
 function light(x,y,r,...cols){return stops(t.createRadialGradient(x,y,0,x,y,r),cols)}
 function go(x,y,deg,s,draw){t.save();t.translate(x,y);t.rotate(PI*deg/180);t.scale(s,s);draw();t.restore()}
 function shade(cl,b,y,draw){t.save();t.shadowColor=cl;t.shadowBlur=b*t.getTransform().a;t.shadowOffsetY=y*t.getTransform().a;draw();t.restore()}
 function fill(path,color,edge,w=1){if(color){t.fillStyle=color;t.fill(path)}if(edge){t.lineWidth=w;t.lineCap=t.lineJoin='round';t.strokeStyle=edge;t.stroke(path)}}
 function rect(x,y,w,h,r,col,stroke,sw){const p=new Path2D();p.roundRect(x,y,w,h,r);fill(p,col,stroke,sw)}
 function oval(x,y,rx,ry,col,stroke,sw){const p=new Path2D();p.ellipse(x,y,rx,ry,0,0,PI*2);fill(p,col,stroke,sw)}
 function dot(x,y,r,col,edge,w){oval(x,y,r,r,col,edge,w)}
 function path(d,col,stroke,sw){fill(new Path2D(d),col,stroke,sw)}
 function star(x,y,r,col='#fff',deg=0){go(x,y,deg,r/50,()=>path('M0 -50 Q4 -4 42 0 Q4 5 0 50 Q-5 4 -42 0 Q-5 -5 0 -50Z',col))}
 function heart(x,y,r,col,angle=0){go(x,y,angle,r/50,()=>path('M0 43 C-14 34 -56 9 -48 -20 C-43 -41 -18 -48 0 -28 C18 -48 42 -41 48 -20 C56 9 14 34 0 43Z',col))}
 function text(msg,x,y,px,w,col,weight=875,align='center'){
   t.save();t.textAlign=align;t.textBaseline='alphabetic';let m,sz=px;
   do{t.font=weight+' '+sz+'px "Pretendard Variable","Malgun Gothic",sans-serif';t.wordSpacing=(.045*sz)+'px';t.letterSpacing=(-.036*sz)+'px';m=t.measureText(msg);if(m.width<=w)break;sz--}while(sz>18)
   const yy=y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;t.fillStyle=col;t.fillText(msg,x,yy);t.restore();return{size:sz,width:m.width}
 }
 const smile=(x,y,r,col)=>go(x,y,0,r/42,()=>path('M-40 -25L-14 -14L-36 -5M40 -25L14 -14L36 -5M-26 10Q0 46 26 10',null,col,9)),tick=(x,y,r,col)=>go(x,y,0,r/42,()=>path('M-35 1L-12 25L35 -27',null,col,14));
 // 칸을 꽉 채운 썸네일
 function pic(im,w,h){if(!im)return;const k=Math.max(w/im.width,h/im.height),p=new Path2D();p.roundRect(-w/2,-h/2,w,h,32);t.save();t.clip(p);t.drawImage(im,-im.width*k/2,-im.height*k/2,im.width*k,im.height*k);t.restore()}
 function result(i,V,photo,answers,msg,title,name){
  const n=answers.length,col4=n>6;
 const W=V?1080:1200,H=V?1920:630,X=W/2,q=i===3,win=i===2;
 const [a,b,ink,accent]=q?['#f8ffe1','#d3ec89','#233b1d','#87ad31']:win?['#fff0ed','#ffaec2','#5b1634','#ef4b78']:['#fff5df','#ffc382','#522716','#ff8134'];
 panel(W,H);rect(0,0,W,H,0,stops(t.createLinearGradient(0,0,W*.74,H),[a,b]));
 const x=V?540:win?760:q?600:884,y=V?(win?1125:996):win?365:q?374:311;
 rect(0,0,W,H,0,light(x,y,V?780:570,'#fffefaee','#ffffff00'));
 go(x,y,-15,1,()=>{for(let j=0;j<2;j++){if(j)t.setLineDash([5,14]);oval(0,0,(V?710:win?475:410)+j*44,(V?552:251)+j*39,null,'#ffffffaa',3)}});
 for(const [u,v,z] of (V?[[104,189,31],[958,515,47],[182,1516,36],[897,1684,28],[850,186,17],[87,1321,18]]:q?[[117,115,39],[1066,137,30],[1118,473,27],[62,442,20]]:win?[[83,138,32],[383,492,24],[1064,93,29],[1159,525,28]]:[[96,148,33],[518,468,22],[1099,108,27],[683,527,29]]))star(u,v,z,v%2?accent:white,10);
 const frame=(cx,cy,w,h,ang,fillCol,draw)=>go(cx,cy,ang,1,()=>{shade(ink+'38',29,16,()=>rect(-w/2-14,-h/2-14,w+28,h+28,44,white));rect(-w/2,-h/2,w,h,32,fillCol);if(draw)draw()});
 if(q){
  const lines=Math.ceil(n/2),sz=V?Math.min(300,1000/lines-46):Math.min(148,1110/n-36),gap=V?sz+48:Math.min(192,1110/n);
  for(let k=0;k<n;k++){
  const cx=V?540+(k%2?1:-1)*gap/2:600+(k-(n-1)/2)*gap,cy=V?1009+(Math.floor(k/2)-(lines-1)/2)*gap:344;
  const good=answers[k];frame(cx,cy,sz,sz,0,good?'#def49b':'#ffd4cc',()=>{go(0,0,0,sz/148,()=>{if(good)tick(0,0,50,'#3d691b');else path('M-31 -31L31 31M31 -31L-31 31',null,'#cd4656',16)})})
  }
 }else if(win){
  const w=V?894:694,h=V?870:392;
  go(x,y-h/2-20,0,V?1.3:.9,()=>{path('M-128 2L-151 -106L-59 -57L0 -143L59 -57L151 -106L128 2Z',grad(-143,148,'#ffec79','#ffad15'),white,9);for(const [u,v]of[[-151,-106],[0,-143],[151,-106]])dot(u,v,15,'#ffcc25',white,6);heart(0,-55,33,white)});
  frame(x,y,w,h,0,'#ee93ad',()=>pic(photo,w,h));
  for(const j of [-1,1])go(x+j*(w/2+27),y+h*.33,j*17,V?1.3:1,()=>{heart(0,0,44,accent);star(0,-78,27,'#ffc122')});
 }else{
  const w=V?842:468,h=V?816:365;
  go(x,y,-10,1,()=>rect(-w/2-9,-h/2-11,w+18,h+22,42,'#ff914e',white,4));
  frame(x,y,w,h,5,'#ffb568',()=>pic(photo,w,h));
  go(x-w*.38,y-h*.53,-14,V?1.4:1,()=>{dot(0,0,76,'#ffdf4d',white,9);smile(0,0,47,ink);dot(-50,15,8,'#fb8f55');dot(50,15,8,'#fb8f55')});
  go(x+w*.46,y+h*.45,16,V?1.5:1,()=>{star(0,0,52,accent);star(-43,35,28,white)});
 }
 const tx=V?540:q?600:win?205:323,ty=V?302:q?123:313,px=V?win?212:143:q?134:win?112:96,mw=V?950:q?962:win?356:574;
 {const m=text(msg,tx,ty,px,mw,ink,900);if(!(V&&win))go(tx,ty+m.size*.68,0,m.size/100,()=>path('M-110 11Q-36 -14 108 -5Q121 -2 102 3Q-9 0 -105 18Z',accent))}
 text('LoveTree',V?540:q?600:135,V?1730:566,V?49:36,260,ink,900);if(name)text(name,V?540:win?205:323,V?502:432,V?64:52,V?900:340,ink,800);
  if(title)text(title,V?540:q?600:win?205:323,V?172:q?500:win?212:200,V?52:36,V?900:q?900:win?340:560,ink,760);
  return c
  }
const within=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))]);
const image=u=>new Promise(ok=>{const i=new Image();i.crossOrigin='anonymous';i.onload=()=>ok(i.naturalWidth>200?i:null);i.onerror=()=>ok(null);i.src=u});
// 그 순간에 가까운 그림 한 장. 유튜브가 뽑아 둔 장면 그림은 위아래 검은 띠를 잘라 낸다. 없으면 대표 그림, 그것도 없으면 빈틀.
async function scene(m){
 const at='https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/';
 if(m.still){const im=await image(at+'hq'+m.still+'.jpg');if(im){const v=document.createElement('canvas');v.width=480;v.height=270;v.getContext('2d').drawImage(im,0,45,480,270,0,0,480,270);return v}}
 return await image(at+'hq720.jpg')||await image(at+'mqdefault.jpg')
}
// spec: Packs51.art(트리) 가 준 것
export async function resultArt({game,by,play,moments},w,h){
 const V=h>w,name=T(`pk_art.${game}`),title=by;
 let msg='',photo=null,answers=[],who='',kind=0;
 if(game==='v'){answers=(play.turns||[]).filter(x=>typeof x.correct==='boolean').map(x=>x.correct);if(!answers.length||answers.length>10)return null;kind=3;msg=T('pk_art.score',{a:answers.filter(Boolean).length,b:answers.length})}
 else{const lost=game==='laugh'&&play.big!=null,m=moments[lost?play.big:game==='cup'?0:moments.length-1]||moments[0];if(!m)return null;
  kind=game==='cup'?2:lost?0:1;msg=game==='cup'?T('pk_art.win'):lost?T('pk_art.lost',play.big+1):T('pk_art.held');who=game==='cup'?m.note||'':'';photo=await within(scene(m),6000)||null}
 await within(document.fonts.load('900 60px "Pretendard Variable"',title+name+msg+who+'LoveTree').catch(()=>{}),5000);
 return result(kind,V,photo,answers,msg,title+' · '+name,who)
}
