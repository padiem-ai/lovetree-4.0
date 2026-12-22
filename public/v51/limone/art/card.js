'use strict';
// #3094 묶음 ㄱ: 공유 그림 다섯 모양. 가수 사진과 예시 그림은 넣지 않는다.
const ShareArt=(()=>{
 const FONT="'Pretendard Variable',Pretendard,sans-serif",TAU=Math.PI*2;
 const FIVE={
  blossom:{bg:'#17161a',ink:'#faf9f3'},
  starry:{bg:'#221f45',ink:'#faf9f3'},
  bloom:{bg:'#fde6e2',ink:'#3a2a22'},
  vine:{bg:'#141a33',ink:'#faf9f3'},
  shelf:{bg:'#dccdb8',ink:'#3a2a22'}
 };
 const run=(s,k)=>Array.from({length:Math.min(k,s.items.length)},(_,i)=>s.items[(s.at+i)%s.items.length]);
 function fan(s,R,most){
  const rows=run(s,most),n=rows.length,tall=R.h>R.w,cx=R.x+R.w/2,base=R.y+R.h*1.03,rx=R.w*(tall?.4:.43),ry=R.h*(tall?.8:.86);
  return {rows,n,cx,base,tall,spots:rows.map((_,i)=>{const t=n<2?.5:i/(n-1),a=Math.PI*(1.16+t*.68);return [cx+Math.cos(a)*rx,base+Math.sin(a)*ry*(i%2?.8:1)]})};
 }
 function card(c,x,y,w,h,color){
  c.save();c.translate(x,y);c.fillStyle=color;c.beginPath();c.roundRect(-w/2,-h/2,w,h,Math.min(18,w/4,h/4));c.fill();
  c.fillStyle='#26292a';c.beginPath();c.roundRect(-w/2+6,-h/2+6,w-12,h-12,12);c.fill();c.restore();
 }
 function sprig(c,cx,base,a,b,color,width){
  c.save();c.strokeStyle=color;c.lineWidth=width;c.lineCap='round';c.beginPath();c.moveTo(cx,base);c.quadraticCurveTo(cx,base-(base-b)*.45,a,b);c.stroke();c.restore();
 }
 function petal(c,x,y,r,color){
  c.save();c.translate(x,y);c.fillStyle=color;for(let k=0;k<5;k++){c.rotate(TAU/5);c.beginPath();c.ellipse(0,-r*.62,r*.46,r*.62,0,0,TAU);c.fill()}
  c.fillStyle='#ffd27a';c.beginPath();c.arc(0,0,r*.26,0,TAU);c.fill();c.restore();
 }
 function spark(c,x,y,r,color){
  c.save();c.translate(x,y);c.fillStyle=color;c.beginPath();
  for(let k=0;k<8;k++){const q=k%2?r*.28:r,t=k*Math.PI/4;c.lineTo(Math.cos(t)*q,Math.sin(t)*q)}
  c.closePath();c.fill();c.restore();
 }
 function title(c,text,x,y,most,size,color){
  c.fillStyle=color;c.textBaseline='alphabetic';c.textAlign='left';let s=size;
  do{c.font='800 '+s+'px '+FONT;s-=2}while(text&&c.measureText(text).width>most&&s>size*.62);
  let t=String(text||'');while(t&&c.measureText(t).width>most&&t.length>2)t=t.slice(0,-1)+'…';c.fillText(t,x,y);
 }
 function paint(c,s,w,h){
  const kind=FIVE[s.template]?s.template:'blossom';
  const view=FIVE[kind],R={x:54,y:46,w:w-108,h:h-174};
  c.fillStyle=view.bg;c.fillRect(0,0,w,h);
  if(kind==='starry'){
   const g=c.createLinearGradient(0,0,0,h);g.addColorStop(0,'#101227');g.addColorStop(.7,'#2a2552');g.addColorStop(1,'#221f45');c.fillStyle=g;c.fillRect(0,0,w,h);
   for(let i=0;i<40;i++){c.fillStyle='#ffffffa0';c.beginPath();c.arc((i*271)%w,(i*137)%(h*.8),1.5+i%3*.8,0,TAU);c.fill()}
   for(let i=0;i<7;i++)spark(c,(i*389+120)%w,(i*211+60)%(h*.7),9+i%3*4,'#ffd98a');
  }
  if(kind==='vine'){for(let i=0;i<30;i++){c.fillStyle='#ffffff80';c.beginPath();c.arc((i*271)%w,(i*137)%(h*.8),1.5+i%3,0,TAU);c.fill()}}
  if(kind==='shelf'){
   c.fillStyle='#756351';c.beginPath();c.roundRect(R.x,R.y+R.h*.2,R.w,R.h*.62,18);c.fill();
   c.fillStyle='#fffdf1';c.fillRect(R.x+8,R.y+R.h*.24,R.w/2-8,R.h*.5);c.fillRect(R.x+R.w/2,R.y+R.h*.24,R.w/2-8,R.h*.5);
   const rows=run(s,8);rows.forEach((m,i)=>{const bw=Math.min(36,R.w/(rows.length+1));c.fillStyle='hsl('+(i*49%360)+' 42% 62%)';c.fillRect(R.x+16+i*(bw+8),R.y+R.h*.78,bw,48)});
  }else{
   const {rows,n,cx,base,spots}=fan(s,R,12),size=Math.min(R.w,R.h)*(n>8?.16:n>5?.2:.24);
   const leaf=kind==='bloom'?'#ee94ad':kind==='vine'?'#eea03d':'#f4b496';
   c.strokeStyle=leaf;c.lineWidth=kind==='starry'?8:18;c.lineCap='round';c.beginPath();c.moveTo(cx,base);c.quadraticCurveTo(cx-18,base-R.h*.2,cx,base-R.h*.32);c.stroke();
   spots.forEach(([a,b])=>sprig(c,cx,base-R.h*.18,a,b,leaf,kind==='starry'?5:7));
   if(kind==='blossom'||kind==='bloom'){
    const pink=['#ffd3dc','#ffb2c4','#ff9ab3','#ffe6ec'];
    spots.forEach(([a,b],i)=>{for(let k=0;k<3;k++){const t=.42+k*.19;petal(c,cx+(a-cx)*t,base-R.h*.18+(b-base+R.h*.18)*t,size*(.16+(k%2)*.04),pink[(i+k)%4])}});
   }
   if(kind==='starry'){c.save();c.shadowColor='#ffd98acc';c.shadowBlur=40;c.fillStyle='#ffd98a';c.beginPath();c.arc(cx,base-R.h*.3,Math.min(R.w,R.h)*.1,0,TAU);c.fill();c.restore()}
   const face=kind==='starry'?'#f3d6a0':kind==='vine'?'#c9826c':'#f6d8c2';
   spots.forEach(([a,b],i)=>card(c,a,b,size*1.2,size*.78,face));
  }
  c.fillStyle=view.bg;c.fillRect(0,h-112,w,112);
  title(c,s.title,54,h-48,w-108,42,view.ink);
 }
 async function draw(spec,w=1200,h=630){
  const s={template:'blossom',title:'',items:[],at:0,...(spec||{})};
  // #3063: 놀이는 놀이마다 다른 그림. 그림을 못 읽으면 아래의 모양 그림으로 그린다.
  if(s.play)try{const pic=await (await import('/v51/limone/art/keeper.js')).draw(s.play,s.title,h>w);if(pic)return pic}catch{}
  s.at=Math.max(0,Math.min(s.at,Math.max(0,s.items.length-1)));
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;
  const c=cv.getContext('2d');
  if(!FIVE[s.template]){
   c.fillStyle='#17181d';c.fillRect(0,0,w,h);
   s.items.slice(0,6).forEach((m,i)=>{c.fillStyle=['#ffd93d','#ff8fb0','#8fb8ff','#7fe0c8','#ffb35c','#b9a8ff'][i%6];c.beginPath();c.arc(150+i*170,250+(i%2)*70,34,0,TAU);c.fill()});
   title(c,s.title,80,470,w-160,48,'#fff');
   return cv;
  }
  paint(c,s,w,h);
  return cv;
 }
 return {draw,names:Object.keys(FIVE)};
})();
