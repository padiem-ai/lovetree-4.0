// 자랑 그림(디자인 11판 brag.js): 성적표 · 최애 비교 · 과목표 · 취향 지도를 그림 한 장으로. 게시글 위의 띠, 게시물, 스토리 세 크기와 글자.
//   그림은 이 기기 안에서 그린다. 센 숫자와 이름만 들어가고, 나만 보는 속마음과 영상 사진은 넣지 않는다. 서버에 보내지 않는다.
import { call, end, sheet, rank, words, head9, kind, fieldFor, cells, line9, grade, Heart } from './report-core.js';
import { savePic } from './savepic.js';
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/brag11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const {el,button}=LT,SIZES=[['band','글 위에 띠',1080,360],['post','게시물 크기',1080,1350],['tall','스토리 크기',1080,1920]],SPANS=[['all','지금까지'],['today','오늘'],['year','올해 결산']];
// 띠의 바탕(아스트라 193번 그림). 셋째 값이 있으면 밤 바탕이라 글씨를 희게 바꾼다. 글씨가 앉을 자리는 그림이 비워 두었다
const BACKS=[['','기본'],['1','티켓'],['2','필름'],['3','경기장',1],['4','화장대'],['5','공책'],['6','겨울밤',1]];let back='';const dark=()=>!!BACKS.find(b=>b[0]===back)?.[2],tone=c=>!dark()?c:c.startsWith('#231f17')?'#ffffff'+(c.slice(7)?({'26':'3d','55':'66'}[c.slice(7)]||'d9'):''):c==='#ffffffc4'?'#ffffff21':c==='#ffffffa6'?'#ffffff1c':c;
const d=document.getElementById('brag')||el('dialog','');d.id='brag';document.body.append(d);d.addEventListener('click',e=>{if(e.target===d)d.close()});
const load=s=>new Promise(r=>{const i=new Image;i.onload=()=>r(i);i.onerror=()=>r(null);i.src=s}),F=(w,s)=>w+' '+s+'px "Pretendard Variable",Pretendard,sans-serif',last=call;
// 색을 흰빛과 섞는다
const mix=(h,k)=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));return 'rgb('+c.map(v=>Math.round(v+(255-v)*k)).join(',')+')'};
async function draw(s,face,W,H){
 if(H<500)return band(s,face,W,H);const cv=document.createElement('canvas'),c=cv.getContext('2d'),ink='#231f17',soft='#231f17b0',big=H>1500,M=76,bw=W-2*M,color=Brand.color(face);cv.width=W;cv.height=H;
 const text=(t,x,y,w,z,col=ink,al='left',sp=-.045)=>{c.font=F(w,z);c.letterSpacing=z*sp+'px';c.textAlign=al;c.fillStyle=col;c.fillText(t,x,y);return c.measureText(t).width},fit=(t,w,z,max)=>{for(;z>26;z-=2){c.font=F(w,z);c.letterSpacing=z*-.05+'px';if(c.measureText(t).width<=max)break}return z},box=(x,y,w,h,r,f)=>{c.fillStyle=f;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};
 try{await document.fonts.load(F(900,90),s.name+'에게빠진일째점')}catch{}
 const pic=await load(LT.lemon(face));c.fillStyle=color;c.fillRect(0,0,W,H);
 let y=big?190:128;const t1=head9(s,s.span);text(t1,M,y,880,fit(t1,880,big?84:72,bw),ink,'left',-.06);
 // 하트: 화면의 성적표와 같은 그림
 const hs=big?690:480,hx=big?W/2:M+hs/2-6,hy=y+(big?48:44)+hs/2;Heart.draw(c,hx,hy,hs,s.cols,s.next[0],{n:s.cols.length+9,rim:'#231f1766',soft:'#ffffff8c'});
 if(big){y=hy+hs/2+128;text(s.score+'점',W/2,y,900,170,ink,'center',-.07);y+=62;text(s.stage+' 단계 · '+s.next[1]+'까지 '+(s.next[0]-s.score)+'점',W/2,y,740,38,ink,'center');y+=46}
 else{const x=hx+hs/2+34,w=W-M-x,z=fit(s.score+'점',900,150,w);text('내 마음의 크기',x,hy-86,700,32,soft);text(s.score+'점',x,hy+48,900,z,ink,'left',-.07);text(s.stage+' 단계',x,hy+112,800,38);text(s.next[1]+'까지 '+(s.next[0]-s.score)+'점',x,hy+160,640,30,soft);y=hy+hs/2+30}
 // 센 것 셋
 const n3=[['멈춰서 담은 순간',s.n+'개'],['느낌을 고른 순간',s.felt+'개'],['속마음을 적은 순간',s.memos+'개']].filter(x=>!/^0/.test(x[1])),cw=(bw-18*(n3.length-1))/n3.length,ch=big?132:112;n3.forEach(([a,b],i)=>{const x=M+i*(cw+18);box(x,y,cw,ch,30,'#ffffffb3');text(a,x+cw/2,y+(big?48:42),640,27,soft,'center');text(b,x+cw/2,y+(big?102:90),860,big?46:40,ink,'center')});y+=ch+18;
 // 네 과목: 다섯 하트
 const rh=big?66:56,gh=rh*4+(big?52:40);box(M,y,bw,gh,34,'#ffffffb3');s.marksOf.forEach(([a,k,w],i)=>{const yy=y+(big?64:52)+i*rh,fx=M+(big?190:180);text(a,M+34,yy,820,big?36:33);for(let j=0;j<5;j++)text('♥',fx+j*(big?42:38),yy,800,big?37:33,j<k?'#f0447f':'#231f1726');const tx=fx+(big?250:226);text(w,tx,yy,600,fit(w,600,27,M+bw-34-tx),soft)});y+=gh;
 const tail=H-(big?84:62);text('LoveTree',M,tail,900,big?56:46);const rk=s.span==='year'||s.span==='today'?null:await rank(s.id,s.n);if(rk&&rk.at<4)text('러비 '+rk.of+'명 가운데 '+rk.at+'등',M,tail-(big?72:58),720,big?36:31,ink);else if(s.felt>2){text('가장 많이 느낀 마음은 '+s.top.w,M,tail-(big?72:58),720,big?36:31,ink)}
 if(pic){const w=big?230:176,h=w*pic.height/pic.width;c.drawImage(pic,W-w-M+10,H-h-(big?52:28),w,h)}return cv
}
// 11판(혜림 12/26 09:18): 게시글 맨 위에 붙이는 띠. 사진 없이 숫자와 색만. 글 칸에 줄여 넣어도 읽히게 글씨를 크게
function pen(W,H,color,bg){const cv=document.createElement('canvas'),c=cv.getContext('2d');cv.width=W;cv.height=H;const text=(t,x,y,w,z,max=9999,al='left',col='#231f17')=>{for(;z>22;z-=2){c.font=F(w,z);c.letterSpacing=z*-.05+'px';if(c.measureText(t).width<=max)break}c.textAlign=al;c.fillStyle=H<500?tone(col):col;c.fillText(t,x,y);return c.measureText(t).width},box=(x,y,w,h,r,f)=>{c.fillStyle=H<500?tone(f):f;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()};c.fillStyle=color;c.beginPath();c.roundRect(0,0,W,H,34);c.fill();if(H<500&&bg){c.save();c.clip();c.drawImage(bg,0,0,W,H);c.restore()}return {cv,c,text,box}}
const wall=()=>back?load('/v51/limone/band'+back+'.webp'):null;
// 혜림 12/26 10:32: 처음 보는 사람이 읽어도 알게. 센 수만 적지 않고 성적표의 내용(점수 · 순위 · 네 과목과 그 까닭)을 문장으로 담는다. 0 인 것은 뺀다
async function facts(s){
 const study=kind(fieldFor(s))==='learn',a=[study?'영상에서 '+s.n+'개를 배우며 담았어요':'영상 보다가 '+s.n+'번 멈춰서 담았어요'],r=s.span==='all'?await rank(s.id,s.n):null;if(r&&r.at<4)a.push('러비 '+r.of+'명 가운데 '+r.at+'등');
 else{const x=(await cells(s))[2];if(x&&x[1]&&!/느낌|한 줄/.test(x[0]))a.push(x[0]+' '+x[1]+(/티켓/.test(x[0])?'장':'번'))}
 const why=[s.active+'일 담았어요',s.best>1?'하루에 '+s.best+'개까지':'',s.top?s.top.w+(s.kinds>1?' 등 '+s.kinds+'가지':''):'',s.memos?(study?'배운 한 줄 ':'속마음 ')+s.memos+'개':''];
 return {said:a,marks:s.marksOf.map(([n,k],i)=>[n,k,why[i]]).filter((x,i)=>x[2]&&!(i===0&&s.span==='today'))}
}
async function band(s,face,W,H){
 try{await document.fonts.load(F(900,60),s.name+'에게빠진일째속마음')}catch{}
 const {cv,c,text,box}=pen(W,H,mix(Brand.color(face),.45),await wall()),pic=await load(LT.lemon(face)),{said,marks}=await facts(s),X=318,R=W-36-X;
 Heart.draw(c,166,166,262,s.cols,s.next[0],{n:s.cols.length+9,rim:tone('#231f1755'),soft:tone('#ffffffa6')});if(pic){const w=112;c.drawImage(pic,22,H-w*pic.height/pic.width-(back==='2'?28:12),w,w*pic.height/pic.width)}
 text(head9(s,s.span),X,80,880,54,R);const w=text(s.score+'점',X,155,900,74)+22;text('내 마음의 크기 · '+s.stage+' 단계',X+w,121,740,28,R-w,'left','#231f17c0');text(said.join(' · '),X+w,155,740,28,R-w);
 const bw=(R-14*(marks.length-1))/marks.length;marks.forEach(([a,k,t],i)=>{const x=X+i*(bw+14),m=x+bw/2;box(x,176,bw,116,24,'#ffffffc4');text(a,m,210,820,28,bw-16,'center');for(let j=0;j<5;j++)text('♥',m-58+j*29,242,800,28,99,'center',j<k?'#f0447f':'#231f1726');text(t,m,277,720,26,bw-16,'center','#231f17c0')});
 text('LoveTree',W-36,back==='2'?323:334,880,28,300,'right','#231f17a6');return cv
}
// 그림을 못 올리는 게시판에는 글자로
async function asText(s){const {said,marks}=await facts(s);return head9(s,s.span)+'\n내 마음의 크기 '+s.score+'점 · '+s.stage+' 단계\n'+said.join(' · ')+'\n'+marks.map(([a,k,t])=>a+' '+line9(k)+' '+t).join('\n')+'\n러브트리'}
// 최애 비교 자랑하기(혜림 12/26 10:32). 화면에서 본 두 하트와 줄다리기를 그대로 담는다
export function versus(s,o,win,rows){
 const PINK='#ff5c96',BLUE='#5b9dff',top=Math.max(s.score,o.score)*1.04;
 show({head:words().versus[0]+' 자랑하기',band:true,file:s.name+'_'+o.name+'_러브트리.png',title:win,text:async()=>win+'\n'+s.name+' '+s.score+'점 vs '+o.name+' '+o.score+'점\n'+rows.map(([n,a,b,u])=>n+' '+a+u+' : '+b+u).join('\n')+'\n러브트리',async draw(face,W,H){
  try{await document.fonts.load(F(900,60),win+s.name+o.name)}catch{}
  const wide=H<500,{cv,c,text,box}=pen(W,H,mix(Brand.color(face),.45),wide?await wall():null),pic=await load(LT.lemon(face)),t=k=>wide?tone(k):k,heart=(x,X,Y,z)=>Heart.draw(c,X,Y,z,x.cols,top,{n:x.cols.length+9,rim:t('#231f1744'),soft:t('#ffffffa6')});
  const rope=(l,X,w,y,h,z)=>l.forEach(([n,a,b,u],i)=>{const v=y+i*h,k=w*Math.min(.97,Math.max(.03,a/(a+b||1))),r=z*.42;text(a+u,X,v,a>=b?900:700,z,w*.3,'left',a>=b?'#231f17':'#231f17a6');text(n,X+w/2,v,720,z*.82,w*.4,'center','#231f17c0');text(b+u,X+w,v,b>=a?900:700,z,w*.3,'right',b>=a?'#231f17':'#231f17a6');for(const [q,m,f] of [[X,k-3,PINK],[X+k+3,w-k-3,BLUE]]){c.fillStyle=f;c.beginPath();c.roundRect(q,v+z*.3,Math.max(4,m),r,r/2);c.fill()}});
  if(wide){heart(s,150,118,200);heart(o,W-150,118,200);[[s,150],[o,W-150]].forEach(([x,m])=>{text(x.name,m,262,840,32,230,'center');text(x.score+'점',m,314,900,54,230,'center')});text(win,W/2,76,880,46,500,'center');box(290,104,500,202,26,'#ffffffc4');rope(rows.slice(0,3),316,448,143,64,32);text('LoveTree',W/2,back==='2'?327:341,880,back==='2'?20:26,300,'center','#231f17a6');return cv}
  const big=H>1500,z=big?450:390,y0=big?250:120,hy=y0+(big?140:90)+z/2,ny=hy+z/2+(big?80:62),rh=big?118:80,n=rows.length;
  text('내 마음의 크기',W/2,y0-(big?20:10),740,big?44:36,900,'center','#231f17b0');text(win,W/2,y0+(big?84:74),900,big?88:76,W-120,'center');[[s,285],[o,W-285]].forEach(([x,m])=>{heart(x,m,hy+(big?20:14),z);text(x.name,m,ny,840,big?56:48,420,'center');text(x.score+'점',m,ny+(big?122:98),900,big?128:104,420,'center')});if(pic){const w=big?150:124;c.drawImage(pic,W/2-w/2,ny-(big?10:20),w,w*pic.height/pic.width)}
  const by=ny+(big?170:128);box(60,by,W-120,rh*n+(big?40:18),40,'#ffffffc4');rope(rows,104,W-208,by+(big?70:46),rh,big?46:36);text('LoveTree',W/2,H-(big?90:26),900,big?52:38,400,'center');return cv}})
}
const START={all:()=>0,today:()=>new Date().setHours(0,0,0,0),year:()=>new Date(new Date().getFullYear(),0,1).getTime()};
export function open(id){const all=sheet(id);if(!all)return;let s={...all,span:'all'};
 show({head:'성적표 자랑하기',band:true,draw:(f,W,H)=>draw(s,f,W,H),get file(){return last(id)+'_'+s.score+'점_러브트리.png'},get title(){return head9(s,s.span)},text:()=>asText(s),spans:SPANS.map(([k,t])=>[k,t,!!sheet(id,START[k]())]),span:k=>{s={...sheet(id,START[k]()),span:k}},now:()=>s.span})}
// 내 과목표
export function subjects(l){
 const row=l.slice(0,6).map(s=>[s.name,grade(s.score),s.n]);
 show({head:'과목표 자랑하기',band:true,file:'내_과목표_러브트리.png',title:'내 과목표',text:async()=>'내 과목표\n'+row.map(([a,n])=>a+' '+line9(n)).join('\n')+'\n러브트리',async draw(face,W,H){
  try{await document.fonts.load(F(900,60),'내과목표'+row.map(r=>r[0]).join(''))}catch{}
  const wide=H<500,many=wide?row:row.slice(0,6),{cv,c,text,box}=pen(W,H,mix(Brand.color(face),.45),wide?await wall():null),pic=await load(LT.lemon(face)),M=wide?36:72;
  if(wide){text('내 과목표',M,86,880,58);const two=many.length>3,cw=(W-2*M-(two?20:0))/(two?2:1),h=two?66:Math.min(70,200/many.length);many.forEach(([a,n],i)=>{const x=M+(two?Math.floor(i/3)*(cw+20):0),y=112+(two?i%3:i)*(h+8);box(x,y,cw,h,20,'#ffffffc4');text(a,x+22,y+h*.66,780,36,cw-270);for(let j=0;j<5;j++)text('♥',x+cw-222+j*41,y+h*.67,800,38,99,'left',j<n?'#f0447f':'#231f1726')});text('LoveTree',W-M,82,880,28,300,'right','#231f17a6');if(pic&&!two){}return cv}
  const big=H>1500;let y=big?230:170;text('내 과목표',M,y,900,big?120:104);y+=big?90:60;const h=big?170:136;for(const [a,n,k] of many){box(M,y,W-2*M,h,36,'#ffffffc4');text(a,M+36,y+h*.44,820,big?56:48,W-2*M-80);for(let j=0;j<5;j++)text('♥',M+36+j*56,y+h*.84,800,big?54:46,99,'left',j<n?'#f0447f':'#231f1726');text('순간 '+k+'개',W-M-36,y+h*.8,700,34,400,'right','#231f17b8');y+=h+16}
  text('LoveTree',M,H-70,900,big?56:46);if(pic){const w=big?230:170;c.drawImage(pic,W-w-M+10,H-w*pic.height/pic.width-40,w,w*pic.height/pic.width)}return cv}})
}
// 그림 한 장을 고르고 보내는 창. 성적표와 취향 지도가 함께 쓴다
export function show(o){
 const sz=o.band?SIZES:SIZES.slice(1);let face=readLocal('bragFace')||Brand.now,size=0,cv=null,k=0;if(!Brand.ids.includes(face))face=Brand.now;const head=el('header',''),view=el('div','bgView'),a=el('div','bgFace'),b=el('div','bgSeg'),when=el('div','bgSeg bgWhen'),walls=el('div','bgBack'),acts=el('div','bgActs'),name=()=>o.file,blob=()=>new Promise(r=>cv.toBlob(r,'image/png'));
 const paint=async()=>{const m=++k;a.replaceChildren(...Brand.ids.map(v=>{const x=button('','',()=>{face=v;storeLocal('bragFace',v);paint()},T(Brand.nameKey(v))),i=el('img','');i.src=LT.lemon(v);i.alt='';x.style.setProperty('--c',Brand.color(v));x.append(i);x.setAttribute('aria-pressed',v===face);return x}));b.replaceChildren(...sz.map((z,i)=>{const x=button('',z[1],()=>{size=i;paint()});x.setAttribute('aria-pressed',i===size);return x}));when.hidden=!o.spans;when.replaceChildren(...(o.spans||[]).map(([v,t,ok])=>{const x=button('',t,()=>{o.span(v);paint()});x.disabled=!ok;x.setAttribute('aria-pressed',o.now()===v);return x}));walls.hidden=sz[size][0]!=='band';walls.replaceChildren(...BACKS.map(([v,t])=>{const x=button('','',()=>{back=v;storeLocal('bragBack',v);const at=walls.scrollLeft;paint();walls.scrollLeft=at}),i=el('i','');i.style.setProperty('--b',v?'url(/v51/limone/band'+v+'.webp)':mix(Brand.color(face),.45));x.append(i,t);x.setAttribute('aria-pressed',v===back);return x}));const c=await o.draw(face,sz[size][2],sz[size][3]);if(m!==k)return;cv=c;view.classList.toggle('wide',c.width>c.height*2);view.replaceChildren(c,...(o.text?[el('p','bgText',await o.text())]:[]))};
 const save=async()=>{if(await savePic(await blob(),name())==='saved')LT.toast('그림을 저장했어요')};
 const copy=async()=>{try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob()})]);LT.toast('그림을 복사했어요. 채팅창에 붙여 넣으면 돼요');return true}catch{return false}};
 // 공유하기: 기기의 공유 창(카카오톡 · 인스타그램 …)을 연다. 없는 브라우저면 복사하고, 그것도 안 되면 저장한다
 const send=async()=>{const f=new File([await blob()],name(),{type:'image/png'});if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f],title:o.title});return}catch(e){if(e.name==='AbortError')return}}if(!await copy())save()};
 head.append(el('h2','',o.head),button('mnX','✕',()=>d.close(),T('close')));acts.append(button('yes','공유하기',send),button('line','복사',async()=>{if(!await copy())save()}),button('line','저장',save),...(o.text?[button('line','글자로 복사',async()=>{try{await navigator.clipboard.writeText(await o.text());LT.toast('글자로 복사했어요. 그림을 못 올리는 게시판에 붙여 넣어 보세요')}catch{LT.toast(T('pleaseTryAgain'))}})]:[]));back=readLocal('bragBack')||'';if(!BACKS.some(x=>x[0]===back))back='';d.replaceChildren(head,view,walls,when,b,a,acts,el('p','bgSay','속마음과 영상 사진은 들어가지 않아요'));LT.quiet?.();if(!d.open)d.showModal();paint()
}
export { draw };
