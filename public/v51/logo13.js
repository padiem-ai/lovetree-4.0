'use strict';
// 13판 로고(디자인 확정): 여섯 친구의 색이 밑에서부터 차오른 레미, 잎은 하트.
//   홈을 그날 처음 열 때 = 세로 한 번 · 2초 넘게 걸릴 때 = 세로와 가로를 번갈아. 맨 윗줄의 가만한 얼굴은 icons/logo-mark.svg(brand.js).
//   첫 문서의 파일 수를 늘리지 않게 index.html 이 필요할 때만 받는다. 유튜브 화면 위에는 절대 올리지 않는다.
export const {wait,hello}=(()=>{
const A={WM:"M122.79 100H170.15V84.96H141.34V29.3H122.79ZM198.14 100.98C215.23 100.98 225.39 89.94 225.39 73.63C225.39 57.32 215.23 46.29 198.14 46.29C181.05 46.29 170.8 57.32 170.8 73.63C170.8 89.94 181.05 100.98 198.14 100.98ZM198.24 87.3C192.87 87.3 189.65 81.93 189.65 73.54C189.65 65.04 192.87 59.77 198.24 59.77C203.42 59.77 206.54 65.04 206.54 73.54C206.54 81.93 203.42 87.3 198.24 87.3ZM280.73 46.97H261.39L252.41 82.42H251.92L243.04 46.97H223.6L241.47 100H262.86ZM306.09 100.98C320.54 100.98 329.92 94.04 331.77 83.11H314.88C313.71 86.13 310.48 87.89 306.48 87.89C300.62 87.89 297.11 83.98 297.11 78.52V77.83H331.87V73.44C331.87 56.45 321.42 46.29 305.7 46.29C289.29 46.29 278.84 57.23 278.84 73.63C278.84 90.72 289.2 100.98 306.09 100.98ZM297.11 67.48C297.25 62.74 301.16 59.38 306.09 59.38C310.97 59.38 314.68 62.7 314.78 67.48ZM332.04 44.34H353.32V100H371.68V44.34H392.97V29.3H332.04ZM395.19 100H413.64V72.07C413.64 65.92 417.84 61.82 423.61 61.82C425.56 61.82 428.68 62.11 430.54 62.79V46.88C429.07 46.48 427.41 46.29 425.75 46.29C419.99 46.29 415.6 49.61 413.64 56.93H413.06V46.97H395.19ZM456.58 100.98C471.04 100.98 480.41 94.04 482.27 83.11H465.37C464.2 86.13 460.98 87.89 456.97 87.89C451.11 87.89 447.6 83.98 447.6 78.52V77.83H482.36V73.44C482.36 56.45 471.91 46.29 456.19 46.29C439.79 46.29 429.34 57.23 429.34 73.63C429.34 90.72 439.69 100.98 456.58 100.98ZM447.6 67.48C447.74 62.74 451.65 59.38 456.58 59.38C461.46 59.38 465.18 62.7 465.27 67.48ZM509.97 100.98C524.42 100.98 533.8 94.04 535.65 83.11H518.76C517.59 86.13 514.36 87.89 510.36 87.89C504.5 87.89 500.98 83.98 500.98 78.52V77.83H535.75V73.44C535.75 56.45 525.3 46.29 509.58 46.29C493.17 46.29 482.72 57.23 482.72 73.63C482.72 90.72 493.07 100.98 509.97 100.98ZM500.98 67.48C501.13 62.74 505.04 59.38 509.97 59.38C514.85 59.38 518.56 62.7 518.66 67.48Z"};
// LoveTree 로고: 사이트에서 쓰는 레몬 얼굴에 일곱 빛과 하트 잎. 그림은 모두 선과 면(SVG)
const ALL={wave:['#ffdc37',['#fff073','#ffdc37','#ffbf29'],'#fffab4','#ff9065','레미'],heart:['#ff8fb1',['#ffc6d6','#ff8fb1','#f0648f'],'#ffe6ec','#ff5f86','로지'],sleep:['#b9a8ff',['#ded5ff','#b9a8ff','#917bee'],'#f0ecff','#ff9ec0','루나'],laugh:['#ffa048',['#ffd9a3','#ffb35c','#f58a2e'],'#ffedd1','#ff7a59','팡이'],glasses:['#b6de55',['#f0ffb8','#d6f77a','#a8d748'],'#faffe0','#ff9d6e','라임'],phones:['#63d3b8',['#bdf4e6','#7fe0c8','#4cc2a6'],'#e0fbf4','#ff9d8a','모니'],rewind:['#7daaf8',['#c8ddff','#8fb8ff','#5d91f0'],'#e6efff','#ff9ab0','또리']};
const INK='#2e201a',BODY='M6 30C8 17 23 11 34 15Q43 17 47 25Q55 28 51 34Q48 36 46 41C39 55 20 55 9 45Q-2 42 3 35Z';
const eyes='<g fill="'+INK+'"><ellipse cx="19" cy="32" rx="2.5" ry="3.6"/><ellipse cx="35" cy="31" rx="2.5" ry="3.6"/></g>',smile='<path d="M24 35q3.5 5 7-.5" fill="none" stroke="#302218" stroke-width="2" stroke-linecap="round"/>';
const shut='<g fill="none" stroke="'+INK+'" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M16 29.500l5.500 2.800l-5.500 2.800"/><path d="M38 28.500l-5.500 2.800l5.500 2.800"/></g><path d="M25 37q2.500 2 5-.3" fill="none" stroke="#302218" stroke-width="2" stroke-linecap="round"/>',yum='<g fill="none" stroke="'+INK+'" stroke-width="2.2" stroke-linecap="round"><path d="M15.500 33q3.500-4.600 7 0"/><path d="M31.500 32q3.500-4.600 7 0"/></g><path d="M23 35.500q4.800 6.600 9-.5Z" fill="#5a2414" stroke="#5a2414" stroke-width="1.2" stroke-linejoin="round"/>';
const UP="rotate(11 27 34)",eyesUp='<g fill="'+INK+'"><ellipse cx="18.800" cy="31" rx="2.5" ry="3.6"/><ellipse cx="34.800" cy="31" rx="2.5" ry="3.6"/></g>',smileUp='<path d="M23.300 34.300q3.500 5 7 0" fill="none" stroke="#302218" stroke-width="2" stroke-linecap="round"/>',shutUp=shut.replace('M38 28.500l-5.500 2.800l5.500 2.800','M37.600 29.500l-5.500 2.800l5.500 2.800').replace('q2.500 2 5-.3','q2.200 2 4.400 0');
const FACE={up:eyesUp+smileUp,wave:eyes+smile,heart:eyes+smile+'<path d="M44 51c-6.200-4.100-8.300-7-8.300-9.700a3.900 3.900 0 0 1 8.300-1.500a3.900 3.900 0 0 1 8.300 1.500c0 2.700-2.100 5.600-8.300 9.700Z" fill="#e8315f" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>',sleep:'<g fill="none" stroke="'+INK+'" stroke-width="2" stroke-linecap="round"><path d="M15.500 32q3.500 3.200 7 0"/><path d="M31.500 31q3.500 3.200 7 0"/><path d="M25.500 36.500q2 1.800 4-.2"/></g><path d="M5 6a7 7 0 1 0 9.500 9.500a6.200 6.200 0 0 1-9.500-9.500Z" fill="#ffe9a8"/>',laugh:'<g fill="none" stroke="'+INK+'" stroke-width="2.2" stroke-linecap="round"><path d="M15.500 33.500q3.500-4.600 7 0"/><path d="M31.500 32.500q3.500-4.600 7 0"/></g><path d="M22.500 36q5 7.600 10-.6Z" fill="#5a2414" stroke="#5a2414" stroke-width="1.2" stroke-linejoin="round"/>',glasses:eyes+smile+'<g fill="#ffffff38" stroke="'+INK+'" stroke-width="1.8"><circle cx="19" cy="32" r="5.8"/><circle cx="35" cy="31" r="5.8"/></g><path d="M24.800 31.600L29.200 31.300" stroke="'+INK+'" stroke-width="1.8"/>',phones:eyes+smile+'<path d="M5 31C6 15 22 8.500 34 11.500Q47 14 50 28" fill="none" stroke="#3a3550" stroke-width="3.2" stroke-linecap="round"/><rect x=".5" y="27" width="7.5" height="14" rx="3.6" fill="#3a3550"/><rect x="47" y="24" width="7.5" height="14" rx="3.6" fill="#3a3550"/>',rewind:eyes+smile+'<circle cx="44" cy="45" r="7.6" fill="#fff"/><path d="M44.200 45l5.200-3.600v7.200ZM38.600 45l5.200-3.600v7.200Z" fill="#3f6fd6"/>'};
// 아래에서 위로 쌓이는 차례
const ORDER=['glasses','laugh','sleep','phones','rewind','heart'];
let made=0;
const LEAF='<path d="M26 16Q21 1 47 3Q43 17 26 16" fill="#79c754"/><path d="M26 16Q32 10 41 7Q34 14 26 16" fill="#429955"/>';
// 하트 잎: 꼭지(26,16)에서 오른쪽 위로 기운 하트 한 장
const HLEAF='<path d="M26.300 17.200Q26.200 14.400 28 12.200" fill="none" stroke="#429955" stroke-width="2.2" stroke-linecap="round"/><g class="hl" transform="translate(27.600 13.400) rotate(27)"><path d="M0 0C-2.600-4.300-10.600-6-10.600-12.600C-10.600-18.400-3-19.800 0-14.300C3-19.800 10.600-18.400 10.600-12.600C10.600-6 2.600-4.300 0 0Z" fill="#79c754"/><path d="M0 0C2.600-4.300 10.600-6 10.600-12.600C10.600-8 5.400-7.700 0-12.200Z" fill="#5fb045" opacity=".75"/><path d="M0-.6Q.9-6 0-11.600" fill="none" stroke="#429955" stroke-width="1.5" stroke-linecap="round"/><path d="M-7.400-13.600q.5-2.400 2.700-2.700" fill="none" stroke="#d3f3b4" stroke-width="1.7" stroke-linecap="round"/></g>';
// 색 층. 잔물결은 잘게, 가운데를 맞춰 어느 쪽으로도 기울지 않게. th=위에서부터 친구마다 찬 만큼(0~1)
const wave=(y,ph,amp=.55)=>{let d='';for(let x=-4;x<=60;x+=2)d+=(d?'L':'M')+x+' '+(y+Math.cos((x-27)*.49+ph)*amp).toFixed(2);return d};
const THICK=[2.05,2.05,2.05,2.05,2.1,3.9];
function layersAt(th,ph=0){let y=53.8,o=[];for(let i=5;i>=0;i--){y-=THICK[i]*th[i];if(th[i]>.002){const a=.62*Math.min(1,th[i]),p=ph*(i%2?-1:1)+(i%2?Math.PI:0);o.unshift('<path d="'+wave(y,p,a)+'V66H-4Z" fill="'+ALL[ORDER[5-i]][0]+'"/>')}}return o.join('')}
function layers(n,ph=0,few=false){if(!few)return layersAt([1,1,1,1,1,1],0);return ['heart','rewind','sleep'].map((k,i)=>'<path d="'+wave(41.200+i*4.600,i%2?Math.PI:0,.5)+'V66H-4Z" fill="'+ALL[k][0]+'"/>').join('')}
function mark(id='wave',{n=0,ph=0,heart=false,face,few=false,raw=false}={}){
 const [,g,hl,ck]=ALL[id],z='l13'+(++made),t=heart?' transform="'+UP+'"':'',cy=heart?[35.600,35.600]:[36.500,35.500],cx=heart?[13,40.600]:[13.700,40.300],b='<defs><linearGradient id="'+z+'" x1=".2" y1=".1" x2=".7" y2=".9"><stop stop-color="'+g[0]+'"/><stop offset=".67" stop-color="'+g[1]+'"/><stop offset="1" stop-color="'+g[2]+'"/></linearGradient><clipPath id="'+z+'c"><path d="'+BODY+'"'+t+'/></clipPath></defs>'+(heart?HLEAF:LEAF)+'<path d="'+BODY+'" fill="url(#'+z+')"'+t+'/><g clip-path="url(#'+z+'c)"><g class="lay">'+(n?layers(n,ph,few):'')+'</g></g><path d="'+(heart?'M14.500 24.500q2.500-4 8.500-5.300':'M13 26q2-4 8-6')+'" fill="none" stroke="'+hl+'" stroke-width="3.4" stroke-linecap="round"/><g fill="'+ck+'"><ellipse cx="'+cx[0]+'" cy="'+cy[0]+'" rx="3.300" ry="2"/><ellipse cx="'+cx[1]+'" cy="'+cy[1]+'" rx="3.300" ry="2"/></g><g class="face">'+(face||FACE[heart?'up':id])+'</g>';
 return raw?b:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -7 56 61">'+b+'</svg>'}
const full=(o={})=>mark('wave',{n:6,heart:true,ph:.6,...o});
// 가로 · 세로 · LOVETREE
const svg=(w,h,b,x=0,y=0)=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x,y,w,h].join(' ')+'">'+b+'</svg>';
const wide=(ink,o)=>svg(545,118,'<g transform="translate(0 1.300) scale(1.893)">'+full({raw:true,...o})+'</g><path d="'+A.WM+'" fill="'+ink+'"/>',-3,-14);
const tall=ink=>svg(440,338,'<g transform="translate(111 30) scale(4)">'+full({raw:true})+'</g><g transform="translate(-112 232)"><path d="'+A.WM+'" fill="'+ink+'"/></g>',-4,0);

// 살아 있는 로고: 작은 레미와 여섯 친구가 나란히 서 있다가, 한 명씩 납작하게 녹아 바닥을 타고 레미 밑으로.
// 한 명이 들어올 때마다 레미가 그만큼 커지고, 색은 맨 아래에서 한 층씩 밀고 올라온다.
const NS='http://www.w3.org/2000/svg',E=(t,a={},p)=>{const n=document.createElementNS(NS,t);for(const k in a)n.setAttribute(k,a[k]);p?.append(n);return n};
const c01=x=>Math.max(0,Math.min(1,x)),ss=x=>{x=c01(x);return x*x*(3-2*x)},io=x=>{x=c01(x);return x<.5?4*x*x*x:1-(-2*x+2)**3/2},eo=x=>1-(1-c01(x))**3,mix=(a,b,t)=>a+(b-a)*t,spr=(t,f,d)=>Math.exp(-d*t)*Math.cos(6.2832*f*t);
// shape: tall(세로) · wide(가로, 바닥으로) · over(가로, 위로 날아서). fast: 한 번만 빨리(들어올 때 · 기다릴 때)
function living(host,ink,shape='tall',{fast=false,loop=false,small=false,end,alive}={}){
 const tall=shape==='tall',over=shape==='over',W=1000,BOX=tall?(small?[120,0,760,600]:[0,0,1000,600]):over?[37,0,1000,366]:[37,66,1000,300],GY=tall?428:314,RX=tall?500:198,S0=tall?1.62:1.22,SR=tall?1.95:1.4,S1=tall?5.3:2.95;
 const S=E('svg',{viewBox:BOX.join(' '),role:'img','aria-label':'LoveTree'});host.append(S);
 const ribU=E('g',{},S),text=E('g',{transform:tall?'translate(96 452) scale(1.24)':'translate(118 158) scale(1.56)'},S);E('path',{d:A.WM,fill:ink},text);
 const ribG=over?E('g',{},S):ribU,fr=E('g',{},S),remi=E('g',{},S),spark=E('g',{},S);
 remi.innerHTML=mark('wave',{heart:true,raw:true});const lay=remi.querySelector('.lay'),face=remi.querySelector('.face'),hl=remi.querySelector('.hl'),HL0=hl.getAttribute('transform');
 // 들어오는 차례 = 색이 쌓이는 차례(먼저 온 친구가 맨 위 층)
 const JOIN=['heart','rewind','phones','sleep','laugh','glasses'],k9=small?[132,232,332]:[182,300,418],SEAT=tall?{heart:[500+k9[0],GY],rewind:[500-k9[0],GY],phones:[500+k9[1],GY],sleep:[500-k9[1],GY],laugh:[500+k9[2],GY],glasses:[500-k9[2],GY]}:{heart:[330,208],glasses:[427,235],rewind:[589,235],laugh:[682,208],phones:[822,235],sleep:[912,235]};
 const F=JOIN.map((k,i)=>{const [x,y]=SEAT[k],fl=GY-7,pk=y-64-(x-RX)*.17,d=over?'M'+x+' '+(y-26)+'C'+(x-(x-RX)*.1)+' '+pk+' '+(RX+(x-RX)*.3)+' '+pk+' '+(RX+4)+' '+(GY-32):tall?'M'+x+' '+fl+'L'+RX+' '+fl:'M'+x+' '+(y+4)+'L'+x+' '+(fl-34)+'Q'+x+' '+fl+' '+(x-34)+' '+fl+'L'+RX+' '+fl,path=E('path',{d,fill:'none',stroke:ALL[k][0],'stroke-linecap':'round','stroke-linejoin':'round'},ribG),g=E('g',{},fr);g.innerHTML=mark(k,{raw:true});return {k,x,y,g,path,len:path.getTotalLength()}});
 const place=(g,x,y,sx,sy,r=0)=>g.setAttribute('transform','translate('+x+' '+y+') rotate('+r+') scale('+sx+' '+sy+') translate('+(g===remi?'-26.700 -52.100':'-27 -52.800')+')');
 // 한 바퀴(초)
 const T=loop?{press:.4,out:.6,outGap:.06,stand:.35,join:.75,gap:.34,hold:1.1}:fast?{press:0,out:.01,outGap:0,stand:.45,join:.7,gap:.3,hold:99}:{press:.5,out:.85,outGap:.13,stand:1.9,join:1.15,gap:.82,hold:3.4},TB=T.press+.06,TD=TB+T.outGap*5+T.out,TJ=TD+T.stand,TE=TJ+T.gap*5+T.join+.5,still=calm();
 let lag=0,prev=performance.now();const clk=()=>performance.now()-lag;let t0=clk()-(TD+(fast||loop?0:.2))*1000,raf=0,hearts=[],was=0;
 function pop(n){for(let i=0;i<n;i++){const a=-Math.PI*(.12+.76*i/(n-1)),h=E('path',{d:'M0 5C-9-1-6-9 0-5C6-9 9-1 0 5Z',fill:ALL[JOIN[i%6]][0]},spark);hearts.push({h,a,v:(tall?150:120)+40*(i%3),t:clk()})}}
 function rest(){F.forEach(f=>{f.g.style.display=f.path.style.display='none'});spark.textContent='';hearts=[];face.innerHTML=FACE.up;delete face.dataset.m;hl.setAttribute('transform',HL0);place(remi,RX,GY,S1,S1);lay.innerHTML=layersAt([1,1,1,1,1,1],.6)}
 function frame(real){
  if(alive&&!alive()){raf=0;return}
  if(calm()){rest();raf=0;return}
  lag+=Math.max(0,real-prev-60);prev=real;const now=real-lag;
  const t=(now-t0)/1000,sw=now/1000;let m=1,w=0,o=0,squint=false,tau;const s=[],th=[];
  for(let i=0;i<6;i++){
   const b=TB+(5-i)*T.outGap,j=TJ+i*T.gap,si=t<TB?1:t<TD?1-c01((t-b)/T.out):t<TJ?0:c01((t-j)/T.join);s.push(si);const inn=ss((si-.55)/.4);m+=inn;
   tau=t-(j+T.join*.72);let th1=inn;if(tau>0&&t>TJ){const sp=spr(tau,1.9,4.6);w+=.085*sp;o+=.05*sp;th1+=.2*Math.exp(-3.5*tau)*Math.sin(9.4*tau)*c01(tau*4)}th.push(Math.max(0,th1))
  }
  if(t<T.press){w+=(tall?.36:.2)*eo(t/.2)*(1-.15*Math.sin(t*16));squint=true}else if(t<TD){tau=t-T.press;w+=(tall?.36:.2)*spr(tau,2,4.2);squint=tau<.25}
  const S=mix(SR,S1,(Math.sqrt(m)-1)/(Math.sqrt(7)-1))*(1+o*.8);w+=.014*Math.sin(sw*3.1);
  const big=(S-SR)/(S1-SR),hop=m<1.05&&t>TD?Math.abs(Math.sin(sw*3.4))*7:0,rock=Math.sin(sw*1.6)*mix(3.4,1.6,big);
  place(remi,RX+Math.sin(sw*1.1)*mix(4,2,big),GY-hop,S*(1+w),S*(1-.9*w),rock);
  // 색 물은 몸이 갸우뚱해도 늘 수평
  lay.innerHTML='<g transform="rotate('+-rock+' 27 48)">'+layersAt(th,sw*2.2)+'</g>';
  const mood=squint?'s':'u';if(face.dataset.m!==mood){face.innerHTML=squint?shutUp:FACE.up;face.dataset.m=mood}
  const done=t>TE-.5;hl.setAttribute('transform',HL0+' rotate('+(Math.sin(sw*2)*5-w*45)+') scale('+(1+.09*Math.max(0,spr(Math.max(0,t-TE+.5),1.6,3))*(done?1:0))+')');
  F.forEach((f,i)=>{
   const q=s[i],ph=sw*3+i*1.3;let a=1,b=1,x=f.x,y=f.y,r=0;
   if(q<=0){const g=t>TD-.3?1:0;y-=Math.abs(Math.sin(ph*.9))*(f.k==='laugh'?13:f.k==='sleep'?3:7)*g;x+=Math.sin(ph*.5)*4*g;r=Math.sin(ph*.5)*5*g;b=1+.03*Math.sin(ph*1.8)*g;a=1/b}
   else if(over){const k=ss(q/.42);a=1-k*.9;b=(1-k)*(1+.35*Math.sin(k*3.14))}
   else if(q<.25){const k=eo(q/.25);b=1-.86*k;a=1+.65*k}
   else{const k=ss((q-.25)/.25);b=.14;a=1.65*(1-k)}
   f.g.style.display=q>=.5?'none':'';place(f.g,x,y,S0*a,S0*b,r);
   // 바닥을 타는 물줄기
   const hd=io((q-.14)/.46),tl=io((q-.4)/.52),on=q>.14&&q<.94&&hd-tl>.002;f.path.style.display=on?'':'none';
   if(on){f.path.setAttribute('stroke-width',(tall?17:over?26:14)*Math.max(.55,1-(hd-tl)*.4));f.path.setAttribute('stroke-dasharray',(hd-tl)*f.len+' '+f.len*3);f.path.setAttribute('stroke-dashoffset',-tl*f.len)}
  });
  if(done&&was<=TE-.5&&was>0)pop(9);was=t;
  hearts=hearts.filter(h=>{const q=(now-h.t)/1000;if(q>1.2){h.h.remove();return false}h.h.setAttribute('transform','translate('+(RX+Math.cos(h.a)*h.v*q*1.5)+' '+(GY-S1*58+Math.sin(h.a)*h.v*q*.9+90*q*q)+') scale('+(tall?2:1.4)*(1-q*.5)+')');h.h.setAttribute('opacity',1-q*.8);return true});
  if(fast&&end&&t>TE){end();end=null}
  if(t>TE+T.hold&&!still)t0=now;
  raf=text.isConnected||t<1?requestAnimationFrame(frame):0
 }
 if(still)rest();else raf=requestAnimationFrame(frame);
return {svg:S}
}

const calm=()=>!!window.Motion?.calm,ink=()=>document.documentElement.dataset.theme==='light'?'#1d1a22':'#fff8e9',SHAPES=['tall','over'];      // 확정한 둘만(디자인 1/2): 세로 · 가로 위로 날아가기. wide 는 쓰지 않는다
// 첫 인사와 불러오기 로고의 모양. 첫 문서의 크기를 늘리지 않게 여기에 둔다(맨 윗줄의 모양은 calm.css)
const sheet=new CSSStyleSheet();sheet.replaceSync('#hello13{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;background:var(--bg);cursor:pointer;transition:opacity .34s}#hello13.off{opacity:0;pointer-events:none}#hello13 svg{display:block;width:min(72vw,760px);max-height:74vh;height:auto}.llLogo{display:grid;place-items:center;width:min(74vw,620px);max-width:100%;animation:ll13 .4s both}.llLogo.still{animation:none}.llLogo svg{display:block;width:100%;height:auto;max-height:46vh}.llLogo[data-shape=tall]{width:min(64vw,520px)}@keyframes ll13{from{opacity:0;transform:scale(.94)}}.ltLoad:has(>.llLogo)>.llDots{display:none}@media(max-width:760px){#hello13 svg{width:94vw}.llLogo,.llLogo[data-shape=tall]{width:88vw}}');document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
const key='lt72.logoTurn';let turn=0;try{turn=+localStorage.getItem(key)||0}catch{}
// 오래 걸릴 때: face 자리를 로고로 바꾼다. 부를 때마다 다음 모양. seen() 이 거짓이 되면 움직임을 멈춘다
function wait(face,seen){
 if(!face?.isConnected||!seen()||face.closest('.mnCard')||face.parentElement.clientWidth<=300||document.getElementById('hello13')&&face.closest('#boot'))return;      // 좁은 카드 안에서는 친구들 그대로
 const w=document.createElement('span'),s=SHAPES[turn++%2];try{localStorage.setItem(key,turn%2)}catch{}w.className=calm()?'llLogo still':'llLogo';w.dataset.shape=s;face.replaceWith(w);living(w,ink(),s,{loop:true,small:innerWidth<761,alive:()=>w.isConnected&&seen()})
}
// 화면에 보이는 재생 화면(대문의 시연 트리 포함). 로고는 그 위에 올리지 않는다
const film=()=>[...document.querySelectorAll('iframe'),...(document.getElementById('door')?.shadowRoot?.querySelectorAll('iframe')||[])].some(f=>{if(!/youtube|tiktok|[/]v51[/]tree/.test(f.src))return false;const r=f.getBoundingClientRect();return r.width>0&&r.height>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth});
// 홈('/v51/', 언어 말고 덧붙은 것이 없을 때)에 그날 처음 들어올 때 한 번. 누르면 바로 닫힌다
function hello(){
 const q=new URLSearchParams(location.search);q.delete('lang');
 if(location.pathname!=='/v51/'||String(q)||location.hash||window!==top||calm()||performance.now()>4000&&!document.getElementById('boot')?.getClientRects().length)return;      // 늦게 받아 홈이 이미 열려 있으면 덮지 않는다
 const day=new Date().toLocaleDateString('sv');
 try{
  // 로그인하고 돌아와 다른 화면으로 가는 길, 배우기 안내, [들어오면 바로 쇼츠](재생 화면)는 홈이 아니다
  if(sessionStorage.getItem('lt5.next')||sessionStorage.getItem('lt72.learnOn')||localStorage.getItem('lt72.shortsAt')==='first'||localStorage.getItem('lt72.hello13')===day)return;
  localStorage.setItem('lt72.hello13',day)
 }catch{return}
 const b=document.createElement('div');b.id='hello13';b.setAttribute('aria-hidden','true');let gone=false;
 const off=()=>{if(gone)return;gone=true;removeEventListener('lt:screen',moved);b.classList.add('off');setTimeout(()=>b.remove(),380)},moved=()=>{if(location.pathname!=='/v51/')off()};
 try{
  document.body.append(b);setTimeout(off,9000);b.addEventListener('click',off);addEventListener('lt:screen',moved);
  living(b,ink(),'tall',{fast:true,small:innerWidth<761,alive:()=>{if(film())b.remove();return b.isConnected},end:()=>setTimeout(off,450)})
 }catch(e){b.remove();throw e}
}
return {wait,hello}
})();
hello();
