import {mount,pan,swap,zoom,refit,tall} from './common.js';
// 37차(139번): 아스트라 나무 넷(20261221_02 의 2A 시안 · 20261222_03 의 B 재료). 색만 바뀌던 라임 · 해 · 꽃이 저마다 다른 나무가 된다.
//   라임 = 가는 초록 가지에 사진 열매, 해 = 햇살처럼 뻗은 가지와 빛살 고리, 꽃 = 휘어진 벚나무와 꽃잎 고리, 꽃 나무 = 순간마다 꽃 한 송이.
//   시안의 자리와 굵기(600×450)를 그대로 쓰고, 시안에 없던 갯수(3 · 16 · 30 사이)는 같은 줄 나눔으로 채운다.
let TOP=17,LONG=0;const Z=1040/600,TONES={
 0:[{sky:'#f7fce3',base:'#ddf3af',stem:'#609040',ring:'#88bd42'}],
 1:[{sky:'#fff9dc',base:'#ffe39c',stem:'#d89430',ring:'#ffad19'}],
 2:[{sky:'#fffaf2',base:'#ffe9e3',stem:'#885843',ring:'#f08bab'}],
 3:[{sky:'#fff9e7',base:'#ffedcf',stem:'#cf8962',ring:'#eda67a'},{sky:'#3a2731',base:'#1f151b',stem:'#e09a72',ring:'#ffc9a4'},{sky:'#f3fbff',base:'#d5ebf7',stem:'#c98a66',ring:'#f0b48e'}]};
const F=v=>v.toFixed(1),path=(d,c,w,cls='')=>'<path'+(cls?' class="'+cls+'"':'')+' d="'+d+'" stroke="'+c+'" stroke-width="'+w+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',dot=(x,y,r,c)=>'<circle cx="'+F(x)+'" cy="'+F(y)+'" r="'+F(r)+'" fill="'+c+'"/>';
const leaf=(x,y,a,k,c)=>'<g transform="translate('+F(x)+' '+F(y)+') rotate('+F(a)+') scale('+F(k*10)/10+')"><path d="M0 0Q-5 -17 25 -14Q23 4 0 0" fill="'+c+'"/>'+path('M2 -1Q13 -9 20 -11','#ffffff95',1.3)+'</g>';
const bloomOf=(x,y,r,i)=>'<g class="bl" style="--d:'+(i*.04).toFixed(2)+'s" transform="translate('+F(x)+' '+F(y)+') rotate('+i*37+') scale('+(r/20).toFixed(3)+')">'+[0,1,2,3,4].map(k=>'<path transform="rotate('+72*k+')" d="M0 0C-17 -9 -6 -26 0 -18C6 -26 17 -9 0 0" stroke="#fffaf2" stroke-width="1.3" fill="'+['#ff89a1','#ffb359','#f78971','#ef799d','#ff8290'][i%5]+'"/>').join('')+dot(0,0,6,'#fff1aa')+dot(0,0,3,'#ed9325')+'</g>';
function star(x,y,r,c,n=4){let d='';for(let i=0;i<n*2;i++){const a=Math.PI*i/n-Math.PI/2,l=i%2?r*.39:r;d+=(i?'L':'M')+F(x+Math.cos(a)*l)+' '+F(y+Math.sin(a)*l)}return '<path d="'+d+'Z" fill="'+c+'"/>'}
// 갯수를 줄마다 나눈다: 시안의 줄 비율을 지키면서 큰 나머지부터 하나씩
function share(k,rate){const sum=rate.reduce((a,b)=>a+b),raw=rate.map(r=>k*r/sum),out=raw.map(Math.floor);let left=k-out.reduce((a,b)=>a+b);for(const i of raw.map((v,i)=>i).sort((a,b)=>(raw[b]%1)-(raw[a]%1)||a-b)){if(left--<=0)break;out[i]++}return out.filter(Boolean)}
// 세로로 긴 휴대폰 화면(디자인 11판). LONG = 위로 더 자란 길이. 한 줄에 넷까지, 위에서 아래로 차례대로
const tallCols=k=>k<=2?1:k<=6?2:k<=15?3:4;
function tallSpots(k){const cols=tallCols(k),rows=Math.ceil(k/cols),dx=[0,0,270,186,140][cols],top=92-LONG,low=278,dy=Math.min(cols===1?260:190,(low-top)/Math.max(1,rows-1)),y0=rows===1?(top+low)/2:low-dy*(rows-1)-Math.max(0,(low-top-dy*(rows-1))/2);return {r:Math.min(74,dx?dx*.35:74,rows>1?dy*.36:74),pts:Array.from({length:k},(_,i)=>{const q=Math.floor(i/cols),n=Math.min(cols,k-q*cols),s=i%cols-(n-1)/2;return [300+s*dx+(cols>1?(q%2?dx*.1:-dx*.1):(i%2?70:-70)),y0+q*dy+(i%2?dy*.07:-dy*.07)]})}}
function spots(kind,k){
 const pts=[];
 if(kind===1){
  const arcs=k<=6?[k]:k<=12?[k-3,3]:share(k,k<=16?[7,6,3]:[11,9,6,4]),far=k<=6?[k<=3?.79:.9]:k<=12?[.96,.55]:arcs.length>3?[1,.78,.55,.33]:[1,.69,.36];
  arcs.forEach((n,row)=>{for(let i=0;i<n;i++){const a=n<2?0:(i/(n-1)-.5)*(k<=2?1:k===3?1.75:k<=6?2.1:k<=12?(row?1.5:2.36):2.54),q=far[row];pts.push([300+264*q*Math.sin(a),393-318*q*Math.cos(a)])}});return pts
 }
 const rows=k===1?[1]:k===2?[2]:k===3?[1,2]:k<=7?share(k,kind?[2,3]:[1,1]):k<=12?share(k,kind?[3,5,4]:[1,1,1]):k<=18?share(k,kind?[3,5,5,3]:[5,5,5,1]):share(k,kind?[4,6,7,7,6]:[1,1,1,1,1]),R=rows.length;
 rows.forEach((n,row)=>{for(let i=0;i<n;i++){
  const side=i-(n-1)/2;let x=300+side*(k<=3?299:Math.min(480/(n-1||1),k<=7?150:k<=18?104:78)),y=k<=3?(R>1?135+row*90:R===1&&k===2?200:150):(k<=7?120:88)+row*((k<=7?150:235)/(R-1));
  if(kind===0){x+=row%2?9:-6;y+=pts.length%2?8:-5}
  if(kind===2){x+=[42,15,-4,-31,0][row];y+=Math.sin(i*.9+row*1.9)*11-(x-300)*.075}
  if(kind===3){y+=Math.abs(side)*6-6;x+=Math.sin(row*2)*10}
  pts.push([x,y])}});
 return pts
}
const sizeOf=(kind,k)=>k<=3?49:kind===1&&k>3&&k<=6?40:k<=7?(kind===1?34:41):k<=12?(kind===1?k>10?28:31:33):k<=16?(kind===1?30:29):k<=22?25:kind===1?20:22;
const bend=y=>280+Math.sin((y-312)/55)*24+(408-y)*.09;
function wood(kind,k,count,c,D={size:1,stem:1,deco:1},wide=1){
 const tl=LONG?tallSpots(k):null,kx=LONG?8:k,pts=tl?tl.pts:spots(kind,k).map(([x,y])=>[300+(x-300)*wide,y]),r=tl?tl.r*Math.min(1.15,D.size):sizeOf(kind,k)*D.size*(wide>1.05?Math.min(k<=16?1.32:k<=22?1.16:1.06,wide):1),full=count>=30,low=Math.max(...pts.map(p=>p[1]));let back='',ground='',ring='',over='',end='';
 if(kind===0)back+=path('M300 410 Q300 346 300 292',c.stem,8*D.stem,'br');
 if(kind===1)back+=path('M300 409 L300 342',c.stem,8*D.stem,'br');
 if(kind===2){let d='M'+F(bend(410))+' 410';for(let y=408;y>=(LONG?150-LONG:k<=3?185:118);y-=4)d+='L'+F(bend(y))+' '+y;back+=path(d,c.stem,8*D.stem,'br')}
 if(kind===3)back+=path('M300 409 L300 369',c.stem,9*D.stem,'br');
 for(let j=0;j<12;j++)ground+=leaf(300+Math.sin(j*6.8)*(62+j*5),399+Math.cos(3*j)*5,-150+26*j,.49+j%3*.15,kind===1?'#efad42':'#96c961');
 pts.forEach(([x,y],i)=>{
  const s=x<300?-1:1,on=i<count;
  if(kind===0)back+=path('M300 370C300 '+F(Math.min(370,y+80))+' '+F(x+(300-x)*.25)+' '+F(Math.min(366,y+112))+' '+F(x)+' '+F(y),c.stem,3.1*D.stem,'br');
  if(kind===1)back+=path('M300 393L'+F(x)+' '+F(y),c.stem,2.6*D.stem,'br');
  if(kind===2){const by=Math.min(349,y+60+Math.abs(x-300)*.25);back+=path('M'+F(bend(by))+' '+F(by)+' Q'+F(x-s*22)+' '+F(by-14)+' '+F(x)+' '+F(y),c.stem,3.2*D.stem,'br')}
  if(kind===3)back+=path('M300 372 Q'+F(300+(x-300)*.84)+' '+F(Math.min(368,y+103))+' '+F(x)+' '+F(y),c.stem,3.8*D.stem,'br');
  if(!on)return;
  if(kind!==1)back+=leaf(x+s*r*.14,y+r+7,s>0?5:238,kx>16?.56:LONG?1.25:.85,kind===0?'#7ab444':'#8fc765')+leaf(x-s*r*.32,y+r+15,s>0?236:2,kx>16?.5:LONG?1:.68,'#b4d359');
  if(kind===1){const n=k>16?10:16;if(full)ring+=star(x,y,r*1.42,'#ffb832',5);for(let j=0;j<n;j++){const a=j*2*Math.PI/n;ring+=path('M'+F(x+(r+3)*Math.sin(a))+' '+F(y+(r+3)*Math.cos(a))+'l'+F(Math.sin(a)*r*.16)+' '+F(Math.cos(a)*r*.16),'#f8a01f',2.7)}}
  if(kind===2)for(let j=0;j<8;j++)ring+='<ellipse rx="'+F(r*.34)+'" ry="'+F(r*.53)+'" transform="translate('+F(x)+' '+F(y)+') rotate('+(j*45+i*11)+') translate(0 '+F(-r*.79)+')" fill="'+(j%2?'#ffb3c9':'#f48bad')+'"/>';
  ring+=dot(x,y+2,r+2,'#37290019');
  if(kind===3)over+=bloomOf(x+r*.82,y-r*.69,Math.max(11,r*.56/D.size)*D.deco,i);
  if(kind===0)over+=leaf(x+.29*r,y-r*.88,-10,kx>16?.54:LONG?1.25:.82,'#78b747')
 });
 if(kind>1)for(let j=0;j<7;j++)ground+=leaf(236+j*22,403,187+j*21,.58,'#88bc61');
 if(full&&kind===2)for(let j=0;j<41;j++){const x=12+(j*117)%576,y=22+(j*67)%408;if(!pts.some(([a,b])=>Math.hypot(x-a,y-b)<30))end+='<path transform="translate('+x+' '+y+') rotate('+j*31+')" d="M0 0Q-14 -12 -4 -17L0 -14L4 -17Q12 -11 0 0" fill="#f58dac" opacity=".76"/>'}
 if(full&&kind===1){end+=star(300,386,46,'#f59b21',5)+star(300,385,36,'#ffdf57',5)+star(300,385,20,'#fff9bd',5);for(let j=0;j<12;j++)end+=star(52+(j*131)%501,52+(j*79)%285,5+j%5,'#fffdf0')}
 return {pts,r,low,back:'<ellipse cx="300" cy="407" rx="122" ry="10" fill="'+c.stem+'" opacity=".10"/>'+back+ground+ring+end,over}
}
const box=(inner,cls)=>'<svg class="'+cls+'" viewBox="0 -'+TOP+' 600 '+(484.6+LONG)+'" aria-hidden="true">'+inner+'</svg>';
function make(flower){
 return function draw(host,t,o){
  let c;const far=()=>Math.max(0,tall(host,o)*600-484.6);LONG=far();TOP=17+LONG;const long=LONG;
  mount(host,t,o,flower?'bloom':'love',({rows,start,mascot,plus,tree,tile})=>{
   const count=rows.length,extra=!!plus&&count<30,k=Math.max(1,count+Number(extra)),kind=flower?3:Math.min(2,Math.max(0,tree.variety??(tree.characterId===1?2:tree.characterId===2?1:0))),tones=TONES[kind],tone=flower?Math.min(2,Math.max(0,+(tree.bloomTone??0)||0)):0;c=tones[tone];
   const area=host.clientHeight?host.clientWidth/host.clientHeight/(1040/840):1,dress=typeof Dress==='object'&&Dress&&typeof Dress.get==='function'?Dress.get(tree,flower?'bloom':'love',o.mode):{size:1,stem:1,deco:1},w=wood(kind,k,count,c,dress,o.mode==='full'&&k>3?Math.max(1,Math.min(1.75,area*.94)):1),d=w.r*2*Z,mx=kind===1?(k>7&&k<17?469:384):346;
   const nodes=w.pts.map(([x,y],i)=>'<div class="twig '+(start+i===tree.round?.big?'bigfruit':'')+'" style="left:'+F(x*Z)+'px;top:'+F((y+TOP)*Z)+'px;width:'+F(d)+'px;--delay:'+(i*.024).toFixed(3)+'s;--u:'+F((long?17:k<=3?14:k<=16?12:10.6)*2*Z)+'px">'+(i===count?plus:tile(start+i))+'</div>').join('');
   const chips=flower?[T('bloomSpring'),T('bloomDusk'),T('bloomSky')].map((s,i)=>'<button data-tone="'+i+'" aria-pressed="'+(i===tone)+'">'+s+'</button>'):[T('lime'),T('sun'),T('flower')].map((s,i)=>'<button data-type="'+i+'" aria-pressed="'+(i===kind)+'">'+s+'</button>');
   return '<div class="field ast tone'+tone+' k'+kind+'" style="--ring:'+c.ring+(long?';height:'+F((484.6+long)*Z)+'px':'')+'">'+box(w.back,'')+nodes+box(w.over,'over')+'<div class="resident" style="left:'+F(mx*Z)+'px;top:'+F((392+TOP)*Z)+'px">'+mascot+'</div></div>'+zoom+'<div class="variant">'+chips.join('')+'</div>'
  },ctx=>{
   refit(host,flower?'bloom':'love',long,far,()=>draw(host,t,o));pan(ctx);swap(ctx,'.node[data-pick]','.node[data-pick]');host.querySelector('.canvas').style.setProperty('--sky','radial-gradient(circle at 50% 32%,'+c.sky+','+c.base+' 78%)');
   const set=(key,v)=>{t[key]=v;ctx.onLook({[key]:v});draw(host,t,o);host.classList.add('calm')};
   host.querySelectorAll('[data-type]').forEach(b=>b.onclick=()=>set('variety',+b.dataset.type));host.querySelectorAll('[data-tone]').forEach(b=>b.onclick=()=>set('bloomTone',+b.dataset.tone))
  })
 }
}
export const draw=make(false),bloom=make(true);
