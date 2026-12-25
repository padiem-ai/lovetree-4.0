'use strict';
// 공유 그림(디자인 v7.12 의 limone/art/card.js): 트리의 모양대로 그린다. 그림에 적는 글은 트리 이름 한 줄과 로고뿐이다.
// 디자인은 영상의 그림을 넣지만, 가수 사진을 우리 그림 파일로 내보내지 않기로 해서(#3094) 그 자리는 짙은 빈칸으로 둔다. 메모와 보드에 쓴 글도 그리지 않는다.
const ShareArt=(()=>{
const FONT="'Pretendard Variable',Pretendard,sans-serif",TAU=Math.PI*2,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const kept=new Map();
const get=src=>{if(!kept.has(src))kept.set(src,new Promise(done=>{const i=new Image();i.onload=()=>done(i);i.onerror=()=>{kept.delete(src);done(null)};i.src=src}));return kept.get(src)};
const LEMON=['wave','heart','sleep','laugh','glasses','phones','rewind'],tones=['#ffe143','#ffd4d7','#e3dbff','#17181a','#ffdbad','#ddefa1','#bfece7','#fffdf6'];

class Pen{
 constructor(c,spec){this.c=c;this.s=spec}
 round(x,y,w,h,r){const c=this.c;c.beginPath();c.roundRect(x,y,w,h,Math.min(r,w/2,h/2))}
 fill(x,y,w,h,r,color,shadow=0){const c=this.c;c.save();if(shadow){c.shadowColor='#2a1f1733';c.shadowBlur=shadow;c.shadowOffsetY=shadow*.35}c.fillStyle=color;this.round(x,y,w,h,r);c.fill();c.restore()}
 // 그림 한 장: 칸을 꽉 채운다(세로 영상은 가운데만).
 pic(m,x,y,w,h,r=0,gray=false){
  const c=this.c,i=m&&this.s.shots.get(m.id);c.save();this.round(x,y,w,h,r);c.fillStyle='#26292a';c.fill();c.clip();
  if(i){const k=Math.max(w/i.width,h/i.height),sw=w/k,sh=h/k;if(gray)c.filter='grayscale(1)';c.drawImage(i,(i.width-sw)/2,(i.height-sh)/2,sw,sh,x,y,w,h)}c.restore()
 }
 card(m,x,y,w,h,{r=16,pad=7,bg='#fff',turn=0,shadow=26}={}){const c=this.c;c.save();c.translate(x,y);c.rotate(turn*Math.PI/180);this.fill(-w/2,-h/2,w,h,r+pad,bg,shadow);this.pic(m,-w/2+pad,-h/2+pad,w-pad*2,h-pad*2,r);c.restore()}
 lemon(k,x,y,size,turn=0){const i=this.s.lemons[((k%7)+7)%7];if(!i||typeof Clean!=='undefined'&&Clean.on())return;const c=this.c,h=size*i.height/i.width;c.save();c.translate(x,y);c.rotate(turn*Math.PI/180);c.shadowColor='#3a2a1026';c.shadowBlur=18;c.shadowOffsetY=10;c.drawImage(i,-size/2,-h/2,size,h);c.restore()}
 line(d,color,width,dash=[]){const c=this.c;c.save();c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.lineJoin='round';c.setLineDash(dash);c.stroke(new Path2D(d));c.restore()}
 // 보드에 쓴 글: 두세 줄까지. 카드에 붙은 것과 메모지는 노란 종이 위에 쓴다.
 note(text,x,y,size,paper,ink){
  const c=this.c,wide=size*7.4;c.save();c.font='700 '+size+'px '+FONT;c.textAlign='center';c.textBaseline='middle';const rows=[];let row='';
  for(const ch of text){if(c.measureText(row+ch).width>wide){const cut=row.lastIndexOf(' ');if(cut>0){rows.push(row.slice(0,cut));row=row.slice(cut+1)+ch}else{rows.push(row);row=ch}}else row+=ch}rows.push(row);rows.length=Math.min(rows.length,4);
  const W=Math.max(...rows.map(t=>c.measureText(t).width))+size*1.5,H=rows.length*size*1.3+size*1.2;c.translate(x,y);if(paper){c.rotate(-.035);this.fill(-W/2,-H/2,W,H,5,'#ffe98f',14)}
  c.fillStyle=paper?'#2b2613':ink;rows.forEach((t,i)=>c.fillText(t,0,(i-(rows.length-1)/2)*size*1.3));c.restore()
 }
 dot(x,y,r,color,ring=0){const c=this.c;c.beginPath();c.arc(x,y,r,0,TAU);if(ring){c.strokeStyle=color;c.lineWidth=ring;c.stroke()}else{c.fillStyle=color;c.fill()}}
 poly(points,color){const c=this.c;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fillStyle=color;c.fill()}
 heart(x,y,s,color){const c=this.c;c.save();c.translate(x,y);c.scale(s/24,s/24);c.fillStyle=color;c.fill(new Path2D('M0 9S-10 3-10-3C-10-8-4-9 0-4 4-9 10-8 10-3 10 3 0 9 0 9Z'));c.restore()}
}
// 지금 장에서 시작해 k 장
const run=(s,k)=>Array.from({length:Math.min(k,s.items.length)},(_,i)=>s.items[(s.at+i)%s.items.length]);

const views={
 mind:{bg:'#f4f2ff',draw(p,{x,y,w,h},s){
  const c=p.c;c.fillStyle='#c9c3ee';for(let a=14;a<c.canvas.width;a+=26)for(let b=14;b<c.canvas.height;b+=26)c.fillRect(a,b,2,2);
  const rows=run(s,10),n=rows.length,cx=x+w/2,cy=y+h/2,tall=h>w,size=Math.min(w,h)*(n>7?.23:n>4?.27:.31),rx=tall?w*.33:w*.385,ry=tall?h*.38:h*.35;
  const spots=rows.map((_,i)=>{const a=-Math.PI/2+i*TAU/n+(n%2?0:.35);return [cx+Math.cos(a)*rx*(n>7&&i%2?.8:1),cy+Math.sin(a)*ry]});
  spots.forEach(([a,b],i)=>p.line('M'+cx+' '+cy+'Q'+cx+' '+(cy+(b-cy)*.58)+' '+a+' '+b,i?'#b4a4dc':'#8566ee',i?5:9));
  spots.forEach(([a,b],i)=>p.card(rows[i],a,b,size*1.44,size,{r:17,pad:8,bg:i?'#fff':'#ffbc39'}));p.lemon(s.who,cx,cy,Math.min(w,h)*.3)}},
 love:{bg:'#eef2d9',draw(p,{x,y,w,h},s){
  const rows=run(s,10),n=rows.length,cx=x+w/2,base=y+h,leaf=['#81ac54','#ee94ad','#eea03d'][s.who===1?1:s.who===2?2:0],size=Math.min(w,h)*(n>6?.24:.31),cols=h>w?(n>6?3:2):n>6?5:n;
  p.line('M'+cx+' '+base+'Q'+(cx-36)+' '+(base-h*.2)+' '+cx+' '+(base-h*.45),leaf,30);
  const spots=rows.map((_,i)=>{const r=Math.floor(i/cols),lines=Math.ceil(n/cols),num=Math.min(cols,n-r*cols);return [cx+(i%cols-(num-1)/2)*Math.min(w/cols*.98,size*1.6),y+size*.56+(lines<2?h*.12:r*(h*.72-size)/(lines-1||1))+(i%2?18:-8)]});
  spots.forEach(([a,b])=>p.line('M'+cx+' '+(base-h*.16)+'C'+cx+' '+(b+h*.22)+' '+(a+(cx-a)*.25)+' '+(b+h*.28)+' '+a+' '+b,leaf,9));
  spots.forEach(([a,b],i)=>{const c=p.c;c.save();c.translate(a,b-size*.53);c.rotate(-.3);c.fillStyle=leaf;c.beginPath();c.ellipse(0,0,size*.19,size*.09,0,0,TAU);c.fill();c.restore();p.card(rows[i],a,b,size*1.08,size,{r:size,pad:8,bg:leaf})});
  p.lemon(s.who,cx+(h>w?w*.3:w*.36),base-h*.14,Math.min(w,h)*.32)}},
 // 회전 카드: 화면과 같은 자리 계산(원본 14 sync)에 원근을 넣어 세로 띠로 그린다.
 index:{bg:'#e9e7f2',draw(p,{x,y,w,h},s){
  const H=Math.min(h*.94,w*1.15),W=H*.74,cx=x+w/2-(h>w?W*.13:W*.28),cy=y+h/2,k=H/468,lens=1800*k,list=[];
  for(let d=-5;d<=5;d++){const i=s.at+d;if(i>=0&&i<s.items.length)list.push(d)}
  const order=[...list.filter(d=>d<0),...list.filter(d=>d>0).reverse(),0];
  for(const d of order){
   const i=s.at+d,a=Math.abs(d),m=s.items[i],face=document.createElement('canvas');face.width=Math.round(W);face.height=Math.round(H);
   const q=new Pen(face.getContext('2d'),s),film=m.vertical?H-W*.3:Math.max(W*.6,200*k),r=30*k;
   q.round(0,0,W,H,r);q.c.save();q.c.clip();q.c.fillStyle=tones[i%8];q.c.fillRect(0,0,W,H);q.pic(m,0,0,W,film);q.c.restore();if(!m.vertical)q.lemon(s.who+(d?0:0),W*.5,film+(H-film)*.5,Math.min(W*.5,(H-film)*.86));
   const deg=d<0?Math.min(86+a*7,116):-a*2.2,tx=(d<0?a*66:-a*21)*k,ty=a*4*k,tz=(d<0?-a*58:-a*52)*k,sc=1-a*.018,rad=deg*Math.PI/180,c=p.c;
   const at=u=>{const dx=(u-W)*sc,X=W/2+dx*Math.cos(rad)+tx,Z=tz-dx*Math.sin(rad),f=lens/(lens-Z);return [cx+X*f,f]};
   c.save();c.globalAlpha=d?Math.max(d<0?.3:.4,1-a*(d<0?.15:.12)):1;if(!d){c.shadowColor='#2a233a40';c.shadowBlur=40;c.shadowOffsetY=18;c.drawImage(face,cx-W/2,cy-H/2);c.restore();continue}
   // 띠가 겹친 자리가 줄로 보이지 않게, 다 그린 한 장을 한 번에 옅게 얹는다.
   const whole=document.createElement('canvas');whole.width=c.canvas.width;whole.height=c.canvas.height;const wc=whole.getContext('2d'),step=d<0?3:4;for(let u=0;u<W;u+=step){const [a1,f]=at(u),[b1]=at(Math.min(W,u+step)),hh=H*sc*f;wc.drawImage(face,u,0,Math.min(step,W-u),H,Math.min(a1,b1),cy-hh/2+ty,Math.abs(b1-a1)+.7,hh)}
   c.drawImage(whole,0,0);c.restore()
  }}},
 shorts:{bg:'#17181a',ink:'#faf9f3',draw(p,{x,y,w,h},s){
  const H=h*.88,W=Math.min(w*.82,H*9/16),cx=x+w/2,c=p.c,n=s.items.length,near=d=>s.items[(s.at+d+n)%n];
  c.save();c.globalAlpha=.36;p.pic(near(-1),cx-W/2,y-H*.96,W,H,26);p.pic(near(1),cx-W/2,y+h-H*.0+22,W,H,26);if(w>h){p.pic(near(2),cx-W*1.62,y+h*.06,W*.82,H*.86,24);p.pic(near(3),cx+W*.8,y+h*.06,W*.82,H*.86,24)}c.restore();
  p.pic(near(0),cx-W/2,y+(h-H)/2,W,H,28);p.fill(cx+W/2+18,y+h*.3,7,h*.4,4,'#ffffff30');p.fill(cx+W/2+18,y+h*.3,7,h*.4*(s.at+1)/n,4,'#ffe143');p.lemon(s.who,cx-W/2-(w>h?6:-30),y+h-60,Math.min(w,h)*.24)}},
 list:{bg:'#1c1e20',ink:'#faf9f3',draw(p,{x,y,w,h},s){
  const tall=h>w,fw=tall?w:w*.54,fh=fw*9/16,fy=tall?y:y+(h-fh)/2,rows=run(s,tall?6:5),lx=tall?x:x+fw+w*.04,lw=tall?w:w-fw-w*.04,ly=tall?y+fh+36:y,lh=tall?h-fh-36:h,rh=lh/Math.max(3,rows.length);      // 순간이 한둘이면 줄이 너무 커져 막대가 음수가 된다(디자인 식 그대로면 그리지 못한다)
  p.pic(rows[0],x,fy,fw,fh,24);
  rows.forEach((m,i)=>{const t=ly+i*rh;if(!i)p.fill(lx,t+3,lw,rh-6,18,'#ffffff1f');const a=rh-22;p.pic(m,lx+14,t+11,a*16/9,a,11);const bx=lx+14+a*16/9+20,bw=lx+lw-bx-20;p.fill(bx,t+rh*.33,bw*(.94-i%3*.13),13,7,i?'#ffffff52':'#ffe143');p.fill(bx,t+rh*.57,bw*.5,9,5,'#ffffff2b')});
  p.lemon(s.who,x+fw*.1,fy+fh+(tall?-8:4),Math.min(w,h)*.22)}},
 cells:{bg:'#faf6ea',draw(p,{x,y,w,h},s){
  const cols=h>w?5:10,lines=30/cols,g=10,cw=(w-g*(cols-1))/cols,ch=Math.min((h-g*(lines-1))/lines,cw*1.3),top=y+(h-ch*lines-g*(lines-1))/2,from=Math.floor(s.at/30)*30,c=p.c;
  for(let i=0;i<30;i++){const a=x+(i%cols)*(cw+g),b=top+Math.floor(i/cols)*(ch+g),m=s.items[from+i];if(m)p.pic(m,a,b,cw,ch,13);else{c.save();c.strokeStyle='#8b836f66';c.lineWidth=2.5;c.setLineDash([7,7]);p.round(a+1,b+1,cw-2,ch-2,13);c.stroke();c.restore()}if(from+i===s.at){c.save();c.strokeStyle='#ffbc39';c.lineWidth=8;p.round(a,b,cw,ch,13);c.stroke();c.restore()}}
  if(s.items.length-from<30){const i=s.items.length-from;p.lemon(s.who,x+(i%cols)*(cw+g)+cw/2,top+Math.floor(i/cols)*(ch+g)+ch/2,Math.min(cw,ch)*.92)}}},
 board:{bg:s=>['#eee4d0','#d2a878','#f7f5ee','#f6dade','#2c303c','#d5e9dd'][s.looks.board?.paper||0],inkOf:s=>s.looks.board?.paper===4?'#faf9f3':'#1f1e1a',draw(p,{x,y,w,h},s){
  const c=p.c,b=s.looks.board||{},rows=s.items.slice(0,12),n=rows.length,pins=['#ff7184','#58b08f','#ff9f43','#f0507f','#ffcb2e','#6b8bee','#ae83dc'];c.fillStyle='#9e80621f';for(let a=28;a<c.canvas.height;a+=29)c.fillRect(0,a,c.canvas.width,1.5);
  let best=0,cols=1;for(let k=1;k<=n+1;k++){const v=Math.min(w/k*.84,h/Math.ceil((n+1)/k)*1.02);if(v>best){best=v;cols=k}}const lines=Math.ceil((n+1)/cols),cw=Math.min(best,w*.3),spot=i=>{const r=Math.floor(i/cols),num=r===lines-1?n+1-r*cols:cols;return [x+(i%cols+.5+(cols-num)/2)/cols*w,y+(r+.5)/lines*h+(i%2?8:-8)]};
  const at=rows.map((m,i)=>{const v=b.spots?.[m.momentKey];return v?[x+clamp(v[0],7,93)/100*w,y+clamp(v[1],9,91)/100*h]:spot(i+1)});p.lemon(s.who,...spot(0),Math.min(cw*.8,h*.4));
  rows.forEach((m,i)=>p.card(m,...at[i],cw,cw/1.4,{r:4,pad:9,turn:((i+1)*37%9-4)*.8}));
  at.slice(1).forEach(([a,d],i)=>{const [e,f]=at[i],q=Math.max(d,f)+40-cw*.36;p.line('M'+e+' '+(f-cw*.36)+'C'+(e+(a-e)*.32)+' '+q+' '+(e+(a-e)*.68)+' '+q+' '+a+' '+(d-cw*.36),pins[i%7],5)});at.forEach(([a,d],i)=>p.dot(a,d-cw*.36,11,pins[(b.pins?.[rows[i].momentKey]||0)%7]));
  for(const v of b.words||[]){const i=v.of?rows.findIndex(m=>m.momentKey===v.of):-1;if(v.of&&i<0)continue;const [a,d]=i>=0&&v.ox!==undefined?[at[i][0]+v.ox*cw,at[i][1]+v.oy*cw]:[x+clamp(v.x,8,92)/100*w,y+clamp(v.y,8,92)/100*h];p.note(v.text,a,d,clamp(cw*.1,17,30),!!(v.k||v.of),b.paper===4?'#faf9f3':'#1f1e1a')}}},
 calendar:{bg:'#fff0c0',draw(p,{x,y,w,h},s){
  const W=Math.min(w*.8,h*.86),H=Math.min(h*.96,W*1.12),a=x+(w-W)/2,b=y+(h-H)/2,m=s.items[s.at],left=s.items.slice(Math.max(0,s.at-3),s.at);
  for(const k of [3,2,1])p.fill(a,b+k*9,W,H-8,16,k%2?'#fffefa':'#e9dfd5',k===3?30:0);p.fill(a,b,W,H-8,16,'#fffefa');p.round(a,b,W,H*.12,16);p.c.fillStyle='#ee736c';p.c.fill();p.c.fillRect(a,b+H*.06,W,H*.06);
  for(let i=0;i<6;i++)p.fill(a+W*(.2+i*.115),b-16,11,42,6,'#b9aca7');p.pic(m,a+W*.08,b+H*.2,W*.84,W*.84*9/16,14);p.lemon(s.who,a-W*.02,b+H*.84,W*.34);p.heart(a+W*.62,b+H*.83,W*.15,'#ee736c');
  left.forEach((m,i)=>p.card(m,Math.min(x+w-70,a+W*1.17),b+H*.78,W*.3,W*.24,{r:6,pad:7,turn:i*9-11,shadow:14}))}},
 lp:{bg:'#f4cdbd',draw(p,{x,y,w,h},s){
  const c=p.c,H=Math.min(h*(h>w?.5:.74),w/1.5),W=H*1.42,a=x+(w-W)/2,b=y+(h>w?h*.08:0),R=H*.43,px=a+W*.345,py=b+H*.5,m=s.items[s.at];p.fill(a,b+12,W,H,30,'#8f4537');p.fill(a,b,W,H,30,'#e59a82');p.dot(px,py,R,'#5d5157');p.dot(px,py,R*.94,'#100e13');for(let r=R*.4;r<R*.9;r+=7)p.dot(px,py,r,'#ffffff14',1.6);
  c.save();c.beginPath();c.arc(px,py,R*.36,0,TAU);c.clip();p.pic(m,px-R*.64,py-R*.36,R*1.28,R*.72);c.restore();p.dot(px,py,R*.36,'#f8e6da',6);p.dot(px,py,R*.045,'#f8e6da');
  p.line('M'+(a+W*.86)+' '+(b+H*.15)+'L'+(a+W*.82)+' '+(b+H*.62)+'L'+(a+W*.66)+' '+(b+H*.8),'#f9ece4',14);p.dot(a+W*.86,b+H*.15,27,'#fdf3ec');p.dot(a+W*.86,b+H*.15,12,'#c9826c');p.lemon(s.who,a+W*.96,b+H*.9,H*.36);
  const rows=run(s,h>w?3:7),size=Math.min((y+h)-(b+H)-34,w/(rows.length+1));if(size>50)rows.forEach((m,i)=>p.card(m,x+w/2+(i-(rows.length-1)/2)*size*1.12,b+H+28+size/2,size,size,{r:6,pad:i?0:5}))}},
 book:{bg:'#dccdb8',draw(p,{x,y,w,h},s){
  const c=p.c,W=Math.min(w*.94,h*1.5),H=Math.min(h*(h>w?.5:.8),W*.62),a=x+(w-W)/2,b=y+(h-H)/2-(h>w?0:h*.05);p.fill(a-8,b+10,W+16,H+14,18,'#756351',34);
  for(const side of [0,1]){const g=c.createLinearGradient(side?a+W/2:a+W/2,0,side?a+W:a,0);g.addColorStop(0,'#d6cbbb');g.addColorStop(.16,'#fffdf1');c.fillStyle=g;p.round(side?a+W/2:a,b,W/2,H,14);c.fill()}
  p.lemon(s.who,a+W*.25,b+H*.5,Math.min(H*.62,W*.3));p.card(s.items[s.at],a+W*.75,b+H*.48,W*.42,W*.42*.66,{r:8,pad:8,turn:1.5,shadow:14});
  const n=Math.min(14,s.items.length),bw=Math.min(44,w/n-6);for(let i=0;i<n;i++)p.fill(x+w/2+(i-n/2)*(bw+6),y+h-(i===s.at%14?78:62)+10,bw,62,5,'hsl('+i*49%360+' 59% 78%)')}},
 statue:{bg:'#f9f8f3',draw(p,{x,y,w,h},s){
  const c=p.c,CW=c.canvas.width,CH=c.canvas.height,R=CW*.72,sy=y+h*.04,cx=CW/2;c.save();c.beginPath();c.arc(cx,sy-R,R,.2,Math.PI-.2);c.strokeStyle='#16161640';c.lineWidth=2.5;c.stroke();c.restore();
  for(let d=-3;d<=3;d++){const i=s.at+d;if(i<0||i>=s.items.length)continue;const a=Math.PI/2-d*.2;p.dot(cx+R*Math.cos(a),sy-R+R*Math.sin(a),d?7:11,d?'#161616':'#f0507f')}p.dot(cx,sy,22,'#f0507f99',2.5);
  const m=s.items[s.at],H=h*(h>w?.4:.6),W=m.vertical?H*9/16:Math.min(w*(h>w?.9:.56),H*16/9),H2=m.vertical?H:W*9/16,fy=y+h*.17,side=d=>s.items[s.at+d];
  for(const d of [-1,1])if(side(d)){c.save();c.globalAlpha=.35;p.pic(side(d),cx+d*CW*.62-W*.45,fy+10,W*.9,H2*.9,4,true);c.restore()}
  p.pic(m,cx-W/2,fy,W,H2,4);p.poly([[cx-W*.36,fy+H2+2],[cx+W*.36,fy+H2+2],[cx+W*.33,fy+H2+38],[cx-W*.33,fy+H2+38]],'#e6e2d6');p.lemon(s.who+s.at,h>w?cx-W*.3:cx-W/2-h*.2,fy+H2+(h>w?H2*.5:-h*.12),h*(h>w?.2:.42));
  const g=[['#9fd8c5',1,7],['#ffd93d',.82,5],['#ff8fb0',.66,11],['#171717',.46,8]],gh=CH*.13;g.forEach(([color,k,seed])=>{const pts=[[0,CH]];for(let i=0;i<=26;i++)pts.push([CW*i/26,CH-gh*k*(.55+((i*seed)%9)/18)]);pts.push([CW,CH]);p.poly(pts,color)})},ink:'#fff',low:true},
 wall:{bg:'#1a1924',ink:'#faf9f3',draw(p,{x,y,w,h},s){
  const n=s.items.length,cols=h>w?3:5,lines=h>w?6:3,cw=w/cols*1.12,ch=cw/1.64,cx=x+w/2,cy=y+h/2;for(let r=0;r<lines;r++)for(let k=0;k<cols;k++){const d=k-(cols-1)/2,e=r-(lines-1)/2,m=s.items[((s.at+Math.round(d+e*cols))%n+n*9)%n],z=1-Math.hypot(d,e)*.07;p.card(m,cx+d*cw*1.04+(r%2?cw*.18:-cw*.18),cy+e*ch*1.1,cw*z,ch*z,{r:17,pad:8,bg:d||e?'#aeb0c0':'#ffbc39',turn:d*1.2})}}}
};

// 120번: 벚꽃 나무 · 별밤 · 꽃 나무 · 밤 덩굴 · 서재 공유 그림(전에는 모두 마인드맵으로 그려졌다)
const fan=(s,{x,y,w,h},most)=>{const rows=run(s,most),n=rows.length,tall=h>w,cx=x+w/2,base=y+h*1.03,rx=w*(tall?.4:.43),ry=h*(tall?.8:.86);return {rows,n,cx,base,tall,spots:rows.map((_,i)=>{const t=n<2?.5:i/(n-1),a=Math.PI*(1.16+t*.68);return [cx+Math.cos(a)*rx,base+Math.sin(a)*ry*(i%2?.8:1)]})}};
const sprig=(p,cx,base,a,b,color,width)=>p.line('M'+cx+' '+base+'C'+cx+' '+(base-(base-b)*.45)+' '+(a+(cx-a)*.15)+' '+(b+(base-b)*.35)+' '+a+' '+b,color,width);
const petal=(p,x,y,r,color)=>{const c=p.c;c.save();c.translate(x,y);c.fillStyle=color;for(let k=0;k<5;k++){c.rotate(TAU/5);c.beginPath();c.ellipse(0,-r*.62,r*.46,r*.62,0,0,TAU);c.fill()}c.fillStyle='#ffd27a';c.beginPath();c.arc(0,0,r*.26,0,TAU);c.fill();c.restore()};
const spark=(p,x,y,r,color)=>{const c=p.c;c.save();c.translate(x,y);c.fillStyle=color;c.beginPath();for(let k=0;k<8;k++){const q=k%2?r*.28:r,t=k*Math.PI/4;c.lineTo(Math.cos(t)*q,Math.sin(t)*q)}c.closePath();c.fill();c.restore()};
Object.assign(views,{
 blossom:{bg:'#17161a',ink:'#faf9f3',draw(p,R,s){
  const {rows,n,cx,base,tall,spots}=fan(s,R,12),size=Math.min(R.w,R.h)*(n>8?.17:n>5?.2:.24),pink=['#ffd3dc','#ffb2c4','#ff9ab3','#ffe6ec'];
  p.line('M'+cx+' '+base+'Q'+(cx-18)+' '+(base-R.h*.2)+' '+cx+' '+(base-R.h*.32),'#f2ad8e',tall?26:22);
  spots.forEach(([a,b])=>sprig(p,cx,base-R.h*.18,a,b,'#f4b496',tall?9:7));
  spots.forEach(([a,b],i)=>{for(let k=0;k<3;k++){const t=.42+k*.19,j=((i*7+k*13)%9-4)*size*.06;petal(p,cx+(a-cx)*t+j,base-R.h*.18+(b-base+R.h*.18)*t-j,size*(.17+(k%2)*.05),pink[(i+k)%4])}});
  for(let i=0;i<14;i++)p.dot(R.x+((i*331)%R.w),R.y+((i*173)%(R.h*.9)),3+i%3,'#ffb2c466');
  spots.forEach(([a,b],i)=>p.card(rows[i],a,b,size*1.34,size,{r:size*.2,pad:6,bg:'#f6d8c2',shadow:18}))}},
 starry:{bg:'#221f45',ink:'#faf9f3',draw(p,R,s){
  const c=p.c,CW=c.canvas.width,CH=c.canvas.height,g=c.createLinearGradient(0,0,0,CH);g.addColorStop(0,'#101227');g.addColorStop(.7,'#2a2552');g.addColorStop(1,'#221f45');c.fillStyle=g;c.fillRect(0,0,CW,CH);
  for(let i=0;i<40;i++)p.dot((i*271)%CW,(i*137)%(CH*.8),1.5+i%3*.8,'#ffffffa0');for(let i=0;i<7;i++)spark(p,(i*389+120)%CW,(i*211+60)%(CH*.7),9+i%3*4,'#ffd98a');
  const {rows,n,cx,base,tall,spots}=fan(s,R,12),size=Math.min(R.w,R.h)*(n>8?.17:n>5?.2:.24),sun=Math.min(R.w,R.h)*.13,sy=base-R.h*.3;
  spots.forEach(([a,b])=>sprig(p,cx,base,a,b,'#e9b86a',tall?6:5));p.line('M'+cx+' '+base+'V'+(sy+sun),'#e9b86a',tall?10:8);
  c.save();c.shadowColor='#ffd98acc';c.shadowBlur=60;p.dot(cx,sy,sun,'#ffd98a');c.restore();
  spots.forEach(([a,b],i)=>p.card(rows[i],a,b,size*1.2,size,{r:size*.5,pad:6,bg:'#f3d6a0',shadow:20}))}},
 bloom:{bg:'#fde6e2',draw(p,R,s){views.love.draw(p,R,{...s,who:1})}},
 vine:{bg:'#141a33',ink:'#faf9f3',draw(p,R,s){const c=p.c;for(let i=0;i<30;i++)p.dot((i*271)%c.canvas.width,(i*137)%(c.canvas.height*.8),1.5+i%3,'#ffffff80');views.love.draw(p,R,{...s,who:2})}},
 shelf:{bg:'#e9dcc6',draw(p,{x,y,w,h},s){
  const tall=h>w,rows=tall?3:2,c=p.c,all=run(s,tall?9:10),per=Math.ceil(all.length/rows)||1,gap=h/rows,tint=['#e8927c','#7fa8c9','#e6b84f','#8fb58a','#a793d0','#d98aa6','#6f9f9b'];let k=0;
  for(let r=0;r<rows;r++){const by=y+gap*(r+1)-(tall?26:16),bh=gap*(tall?.8:.84),bw=Math.min(bh*.72,w/(tall?3.5:5.7));let a=x+(tall?18:30);
   for(let i=0;i<per&&k<all.length;i++,k++){const t=bh*(1-(k*7%4)*.035),col=tint[k%7];p.fill(a,by-t,bw,t,9,col,16);p.fill(a,by-t,bw*.09,t,6,'#0000002b');p.pic(all[k],a+bw*.17,by-t+bw*.13,bw*.72,bw*.72,7);p.fill(a+bw*.22,by-t+bw*1,bw*.6,7,3,'#ffffffb8');p.fill(a+bw*.22,by-t+bw*1.13,bw*.36,7,3,'#ffffff80');a+=bw+(tall?20:16)}
   const room=x+w-a-(r===rows-1?gap*.7:0);for(let j=0;j*34+26<room&&j<(tall?5:16);j++){const t=bh*(.7+(j*5%4)*.07);p.fill(a+j*34,by-t,28,t,5,tint[(j+r*3+2)%7]);p.fill(a+j*34+7,by-t+16,14,5,2,'#ffffff9c')}
   p.fill(x-10,by,w+20,tall?20:14,5,'#a9825a',10)}
  p.lemon(s.who,x+w-gap*.36,y+h-(tall?26:16)-gap*.3,gap*(tall?.62:.62))}}
});
function title(c,text,x,y,most,size,color){
 c.fillStyle=color;c.textBaseline='alphabetic';c.letterSpacing='-0.055em';let s=size;do{c.font='850 '+s+'px '+FONT;s-=2}while(c.measureText(text).width>most&&s>size*.62);
 let t=text;while(c.measureText(t).width>most&&t.length>2)t=t.replace(/…$/,'').slice(0,-1)+'…';c.fillText(t,x,y)
}
const within=(p,ms)=>Promise.race([p,new Promise(r=>setTimeout(r,ms))]);

// spec: {play(놀이 번호, 아니면 ''), template, title, items, at, who, looks}
async function draw(spec,w=1200,h=630){
 // #3063: 놀이는 놀이마다 다른 그림. 그림을 못 읽으면 아래의 모양 그림으로 그린다.
 if(spec?.play)try{const pic=await (await import('/v51/limone/art/keeper.js')).draw(spec.play,spec.title,h>w);if(pic)return pic}catch{}
 const s={template:'mind',title:'',items:[],at:0,...(spec||{}),looks:{...(spec?.looks||{}),board:{...(spec?.looks?.board||{}),words:[]}},who:Math.max(0,Number(spec?.who)||0),shots:new Map()},v=views[s.template]||views.mind,cv=document.createElement('canvas');cv.width=w;cv.height=h;
 s.at=clamp(s.at,0,Math.max(0,s.items.length-1));const c=cv.getContext('2d'),p=new Pen(c,s);
 const [mark,...lemons]=await within(Promise.all([get('/v5/limone/assets/mark.svg'),...LEMON.map(k=>get('/v5/lemon/'+k+'.png')),document.fonts.load('850 60px Pretendard Variable',s.title+'LoveTree').catch(()=>{})]),5000)||[];s.lemons=lemons.slice(0,7);
 const bg=typeof v.bg==='function'?v.bg(s):v.bg;c.fillStyle=bg;c.fillRect(0,0,w,h);
 const low=v.low?h*.1:0,tall=h>w,m=tall?86:54,foot=(tall?330:128)+low,top=tall?210:46,R={x:m,y:top,w:w-m*2,h:h-top-foot};
 if(s.items.length){c.save();v.draw(p,R,s);c.restore()}
 const ink=v.inkOf?.(s)||(v.low?'#1f1e1a':v.ink)||'#1f1e1a',base=(tall?h-170:h-42)-low,size=tall?76:54;
 // 이름이 그림과 겹치지 않게 아래 띠를 바탕색으로 비워 둔다(기억조각상은 이름이 땅 위에 선다).
 if(!low){c.fillStyle=bg;c.fillRect(0,h-(tall?300:112),w,tall?300:112)}
 const ls=tall?66:46,word='LoveTree';c.letterSpacing='-0.068em';c.font='900 '+ls*.86+'px '+FONT;const lw=c.measureText(word).width+ls*1.1,lx=w-m-lw,ly=tall?118:base;
 if(tall){if(mark)c.drawImage(mark,m,118-ls*.84,ls,ls);c.fillStyle=ink;c.fillText(word,m+ls*1.1,118)}
 else{if(mark)c.drawImage(mark,lx,ly-ls*.84,ls,ls);c.fillStyle=ink;c.fillText(word,lx+ls*1.1,ly)}
 title(c,s.title,m,base,tall?w-m*2:w-m*2-lw-40,size,ink);
 return cv
}
return {draw,names:Object.keys(views)}
})();
