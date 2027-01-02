// 대문의 놀이도 시연 영상처럼 하나씩. 여덟 놀이가 저절로 돌아가며 스스로 놀아 보인다. 누르면 바로 그 놀이가 열린다.
//   녹화한 화면이 아니라 우리 화면이 움직인다. 재생기도 소리도 없고(유튜브가 주는 대표 그림만), 보일 때만 돈다. 문제와 답 · 해 · 한마디는 놀이에 있는 것 그대로다(packs-data.mjs).
import {kit} from './door-kit.js';
import {DW} from './door-words.js';
import {Arcade} from '/v5/limone/arcade.js';
import {END} from './door-plays-end.js';
import {rests} from './resting.js';
const CUPS=[['3-8K9DZK8fg','TLpmBmeoEPc','zqTxxEmDK98','Rl_ds1NDIUw'],['VINDNiicjb4','5TdVfqYJ4Tg','FMqnZZ-_b1U','iF9di-AySFo']].map((l,i)=>l.map((v,k)=>[v,DW(i?'psW':'psM').split('|')[k]]));let cup9=0,end9=0;
const pic=(v,q='hq720')=>'https://i.ytimg.com/vi/'+v+'/'+q+'.jpg';
const SHOW=[
 ['whothis','heart','#ffc9d3','#7b1f3a',DW('ps_whothis')],
 ['cup','glasses','#d6ec8f','#33460c',DW('ps_cup')],
 ['laugh','laugh','#ffd08a','#6b3a00',DW('ps_laugh')],
 ['v','wave','#ffe680','#5c4300',DW('ps_v')],
 ['past','rewind','#bcd5ff','#1c3a72',DW('ps_past')],
 ['talk','phones','#aee6dc','#0e4a43',DW('ps_talk')],
 // 대사 맞히기 · 뮤비 맞히기: 놀이판이 아니라 제 화면이 따로 있다. 글이 한국어뿐이라 다른 말에서는 나오지 않는다
 ...(Lang.now==='ko'?[['say','laugh','#f4e3ff','#4a2275',DW('ps_say')],['mv','glasses','#23212e','#ffdf57',DW('ps_mv')]]:[])].filter(x=>!rests(x[0]));
const OUT={say:[DW('psSay'),'/v51/pal/?m=who'],mv:[DW('psMv'),'/v51/guess/']},nameOf=id=>OUT[id]?.[0]||Arcade.name(id);
// 제 화면으로 간다. [이전]을 누르면 대문의 이 칸으로 돌아온다
const leave=to=>{try{sessionStorage.setItem('lt72.vipFrom',location.pathname+location.search);sessionStorage.setItem('lt72.doorAt','plays')}catch{}location.assign(to)};
const CSS=`.ps{--ink9:#1c1a20;display:grid;gap:14px;width:min(100%,1180px);margin:0 auto}.psHead{display:flex;align-items:baseline;gap:12px;min-height:38px}.psHead b{font-size:29px;font-weight:850;letter-spacing:-.06em}.psHead span{font-size:18px;font-weight:620;letter-spacing:-.045em;color:var(--muted)}
.psHead .kitC{margin-left:auto;align-self:center}@media(max-width:760px){.psHead .kitC{justify-content:center;margin:8px 0 0}}
.psStage{position:relative;display:block;width:100%;height:clamp(300px,calc(100svh - 496px),640px);padding:0;border:0;border-radius:28px;overflow:hidden;background:var(--c);color:var(--k);cursor:pointer;transition:background .5s;font:inherit;text-align:left}
.psStage:focus-visible{outline:4px solid var(--k);outline-offset:3px}
.psStage>*{position:absolute;left:0;top:0}.psC{width:var(--w);height:var(--h);border-radius:calc(var(--w)*.045);background:#0002 center/cover;box-shadow:0 10px 26px #0003;transform:translate(var(--x),var(--y)) scale(var(--s,1)) rotate(var(--r,0deg));transition:transform .55s cubic-bezier(.3,1.15,.4,1),opacity .35s,box-shadow .3s}.psC.dim{opacity:.28;box-shadow:none}.psC.off{opacity:0}.psC.hot{box-shadow:0 0 0 6px #fff,0 18px 44px #0005;z-index:3}
.psT{width:100%;top:auto!important;text-align:center;font-weight:870;letter-spacing:-.06em;white-space:nowrap;line-height:1.2}
.psN{padding:7px 15px 8px;z-index:10!important;border-radius:18px;background:#fff;color:var(--ink9);font-size:17px;font-weight:780;letter-spacing:-.05em;white-space:nowrap;box-shadow:0 5px 16px #0002;translate:-50% 0;z-index:4}.psN.big{font-size:clamp(20px,2.3vw,30px);padding:10px 22px 12px;border-radius:28px}.psN.k{background:var(--k);color:#fff}.psN.ok{background:#1f9d57;color:#fff}.psN.no{background:#fff;opacity:.45}
.psO{display:grid;gap:9px;grid-template-columns:1fr 1fr}.psO i{font-style:normal;display:grid;place-items:center;height:54px;border-radius:17px;background:#fff;color:var(--ink9);font-size:20px;font-weight:800;letter-spacing:-.045em;transition:background .25s,color .25s,scale .25s,opacity .25s}.psO i.yep{background:#1f9d57;color:#fff;scale:1.06}.psO i.nope{opacity:.4}
.psF{width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;background:#ff3b5c;border:5px solid #fff;box-shadow:0 5px 16px #0005;z-index:12;opacity:0;transform:translate(var(--x),var(--y));transition:transform .5s cubic-bezier(.4,.1,.2,1),opacity .2s}.psF.on{opacity:1}
.psL{left:auto!important;top:auto!important;right:22px;bottom:12px;width:86px;z-index:5;pointer-events:none}
.psTalk{display:flex;align-items:center;gap:8px;z-index:11!important}.psTalk.me{flex-direction:row-reverse}.psTalk img{width:58px}.psTalk b{padding:13px 20px 14px;border-radius:24px 24px 24px 6px;background:#fff;color:var(--ink9);font-size:clamp(18px,1.9vw,24px);font-weight:800;letter-spacing:-.05em;line-height:1.25;box-shadow:0 8px 24px #0003}.psTalk.me b{border-radius:24px 24px 6px 24px;background:var(--k);color:#fff}.ps[data-p=mv] .psTalk.me b,.ps[data-p=mv] .psN.k{color:#1c1a10}.psN.psMake{background:var(--lemon,#ffe04d);color:#1c1a10;box-shadow:0 10px 30px #0004;z-index:12!important}@media(max-width:760px){.psTalk img{width:42px}.psTalk b{font-size:16px;padding:11px 15px 12px}.psN.psMake{font-size:17px;padding:12px 18px 13px}}
.psGo{display:flex;justify-content:center;gap:10px;margin-top:4px}.psMore{display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;font-size:17px;letter-spacing:-.04em}.psMore:empty{display:none}.psMore img{width:38px;height:auto}.psMore b{font-weight:700}.psMore button{height:44px;padding:0 6px;border:0;background:none;color:inherit;font:inherit;font-weight:850;text-decoration:underline;text-underline-offset:5px;text-decoration-thickness:2px;cursor:pointer;white-space:nowrap}@media(max-width:760px){.psMore{flex-wrap:wrap;gap:0 8px;font-size:15.5px}.psMore img{width:30px}.psMore b{word-break:keep-all}}.psTabs{display:grid;grid-template-columns:repeat(8,auto);gap:7px}.psTabs button{position:relative;height:46px;padding:0 8px;border:0;border-radius:23px;background:color-mix(in srgb,var(--ink,#fffaf2) 9%,transparent);color:inherit;font:inherit;font-size:15.5px;font-weight:760;letter-spacing:-.055em;white-space:nowrap;overflow:hidden;cursor:pointer}.psTabs [aria-pressed=true]{background:var(--ink,#fffaf2);color:var(--bg,#111115)}.psTabs i{position:absolute;left:0;bottom:0;height:4px;width:0;background:var(--lemon,#ffe04d)}
@media(max-width:760px){.psHead{display:block;text-align:center}.psHead b{font-size:25px}.psHead span{display:block;font-size:16px;margin-top:3px;word-break:keep-all}.psStage{height:clamp(280px,calc(100svh - 598px),500px);border-radius:22px}.psTabs{grid-template-columns:repeat(2,1fr);gap:6px}.psTabs button{font-size:15px;height:44px}.psL{width:62px;right:10px;bottom:6px}.psO i{height:46px;font-size:18px}.psN{font-size:15px}}`;
export function playshow(host,free){
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,E=(t,c,x)=>{const n=document.createElement(t);n.className=c;if(x!=null)n.textContent=x;return n};
 const box=E('div','ps'),st=E('style',''),head=E('div','psHead'),name=E('b',''),say=E('span',''),stage=E('button','psStage'),tabs=E('div','psTabs'),go=E('div','psGo'),yes=E('button','pill primary',DW('psGo')),own=E('button','pill',DW('psOwn'));
 st.textContent=CSS;head.append(name,say);stage.type='button';go.append(yes,own);
 // 여기 있는 것은 맛보기. 나머지는 놀이 메뉴에
 const more9=E('div','psMore');if(Lang.now==='ko'){const i=E('img','');i.alt='';i.width=333;i.height=360;i.src=LT.lemon('laugh');const b=E('button','',DW('psMore'));b.type='button';b.onclick=()=>LT.go('/play');more9.append(i,E('b','',DW(Store.nick?'psTasteIn':'psTaste')),b)}
 box.append(head,stage,tabs,go,more9);host.replaceChildren(st,box);tabs.setAttribute('role','group');tabs.setAttribute('aria-label',T('door51_plays'));
 let at=0,run=0,on=false,seen=false,rail=null,make9=false;const open=()=>OUT[SHOW[at][0]]?leave(OUT[SHOW[at][0]][1]):make9?Arcade.make(SHOW[at][0]):Arcade.open(SHOW[at][0]);stage.onclick=yes.onclick=open;own.onclick=()=>Arcade.make(SHOW[at][0]);
 const chips=SHOW.map(([id],i)=>{const b=E('button','',nameOf(id));b.type='button';b.append(E('i',''));b.onclick=()=>{at=i;if(on)loop();else face()};tabs.append(b);return b});
 let W=0,H=0,ph=false;
 const K=kit(stage,()=>{on=true;loop()},{place:n=>head.append(n),host:box}),nap=K.nap;
 // 그림 한 장: 가운데 자리(cx, cy)와 폭
 const card=(v,w,cx,cy,{q,r=9/16,cls='',s=1,rot=0}={})=>{const c=E('span','psC '+cls);c.style.backgroundImage='url('+pic(v,q)+')';c.style.setProperty('--w',w+'px');c.style.setProperty('--h',w*r+'px');c.w=w;c.h=w*r;c.to=(x,y,k=1,a=0)=>{c.style.setProperty('--x',x-c.w/2+'px');c.style.setProperty('--y',y-c.h/2+'px');c.style.setProperty('--s',k);c.style.setProperty('--r',a+'deg')};c.to(cx,cy,s,rot);stage.append(c);return c};
 const tag=(t,x,y,cls='')=>{const n=E('span','psN '+cls,t);n.style.left=x+'px';n.style.top=y+'px';stage.append(n);n.animate([{scale:.5,opacity:0},{scale:1.08,offset:.7},{scale:1,opacity:1}],{duration:320,easing:'ease-out'});return n};
 const finger=()=>{const f=E('span','psF');stage.append(f);f.to=(x,y)=>{f.style.setProperty('--x',x+'px');f.style.setProperty('--y',y+'px')};f.hit=async(x,y)=>{f.classList.add('on');f.to(x,y);await nap(560);f.animate([{scale:1},{scale:.68,offset:.45},{scale:1}],{duration:260});await nap(230);setTimeout(()=>f.classList.remove('on'),260)};f.to(W*.5,H+40);return f};
 const outro=async(id,ok,lose='',win='')=>{const [say9,cta0]=END[id],[a,b]=say9(lose,win,end9++),cta=typeof cta0==='function'?cta0(lose):cta0;stage.querySelectorAll('.psC').forEach(n=>{n.classList.remove('hot');n.classList.add('dim')});stage.querySelectorAll('.psN,.psF,.psO,.psT,img:not(.psL)').forEach(n=>n.remove());
  const talk=(t,who,x,y,left)=>{const r=E('span','psTalk'+(left?'':' me')),i=E('img','');i.alt='';i.src=LT.lemon(who);r.append(i,E('b','',t));r.style.top=y+'px';r.style[left?'left':'right']=x+'px';if(!left)r.style.left='auto';stage.append(r);r.animate([{scale:.6,opacity:0},{scale:1.05,offset:.7},{scale:1,opacity:1}],{duration:340,easing:'ease-out'})};
  const y=H*(ph?.2:.17),x=ph?14:W*.14;talk(a,'heart',x,y,true);await nap(1150);if(!ok())return;talk(b,'glasses',x,y+(ph?74:92),false);await nap(950);if(!ok())return;make9=true;const c=tag(cta+' ›',W/2,Math.max(H*(ph?.66:.64),y+(ph?74:92)+(ph?58:66)),'big psMake');c.animate([{scale:1},{scale:1.06},{scale:1}],{duration:900,iterations:3,delay:400,easing:'ease-in-out'});stage.setAttribute('aria-label',cta);await nap(2900);make9=false};
 const PLAY={
  // 스쳐 가는 얼굴들 → 한 사람 앞에서 멈춘다 → 누구야? → 이름
  async whothis(ok){
   const ids=['VWrUO8NPs7c','5qu_RggnWc0','xQqRuXfHSi4','vdbg5qS0CEw','GheX4dEtXvs','N7E90Je0pTw','6rHn5PxMezw','BQBIvOIx6bo','nxbewuvUoaQ','Wa-l38ZB5cQ'],w=Math.min(W*(ph?.62:.34),(H*.52)*16/9),gap=16,hit=7,x=i=>W/2+(i-hit)*(w+gap),y=H*.44;
   const l=ids.map((v,i)=>card(v,w,x(i),y));for(const [i,c] of l.entries())c.animate([{transform:'translate('+(x(i)-w/2+hit*(w+gap))+'px,'+(y-c.h/2)+'px)'},{transform:'translate('+(x(i)-w/2)+'px,'+(y-c.h/2)+'px)'}],{duration:2300,easing:'cubic-bezier(.25,.5,.1,1)'});
   await nap(2350);if(!ok())return;l.forEach((c,i)=>i===hit?(c.classList.add('hot'),c.to(W/2,y,1.12)):c.classList.add('dim'));await nap(350);if(!ok())return;tag(DW('ps1'),W/2,y+l[hit].h*.56+16,'big k');await nap(1700);if(!ok())return;
   tag(DW('ps2'),W/2+w*(ph?.2:.5),y-l[hit].h*.56-22,'big');await nap(2300)},
  // 넷이 겨뤄 하나가 남는다. 남자 판과 여자 판을 이어서 하고, 이기는 사람은 볼 때마다 바뀐다
  async cup(ok){let last=null;for(let n=0;n<CUPS.length;n++){last=await this.one(ok,CUPS[(cup9+n)%CUPS.length],(cup9+n)%2===1);if(!ok())return;await outro('cup',ok,...last);if(!ok())return;stage.querySelectorAll('.psTalk').forEach(x=>x.remove())}cup9++},
  async one(ok,A,top){const w=ph?Math.min(W*.74,(H*.31)*16/9):Math.min(W*.37,(H*.6)*16/9),L=ph?[W/2,H*.29]:[W*.285,H*.5],R=ph?[W/2,H*.69]:[W*.715,H*.5],f=finger(),win=[];
   const duel=async(a,b,first,t)=>{stage.querySelectorAll('.psC,.psN').forEach(n=>n.remove());const c=[card(a[0],w,L[0]-W,L[1]),card(b[0],w,R[0]+W,R[1])];const r=tag(t,W/2,ph?6:18,'k');r.style.zIndex=1;await nap(40);c[0].to(...L);c[1].to(...R);await nap(560);if(!ok())return;const n=[tag(a[1],L[0],L[1]+c[0].h/2-(ph?20:8)),tag(b[1],R[0],R[1]+c[1].h/2-(ph?20:8))],k=first?0:1;await nap(650);if(!ok())return;await f.hit(...(k?R:L));if(!ok())return;c[k].classList.add('hot');c[k].to(...(k?R:L),1.05);c[1-k].classList.add('off');c[1-k].to((k?L:R)[0]+(k?-90:90),(k?L:R)[1]+30,.8,k?-9:9);n[1-k].remove();win.push([a,b][k]);await nap(620)};
   await duel(A[0],A[1],true,DW('ps7'));if(!ok())return;await duel(A[2],A[3],true,DW('ps7'));if(!ok())return;await duel(win[0],win[1],top,DW('ps8'));if(!ok())return;
   stage.querySelectorAll('.psC,.psN').forEach(n=>n.remove());f.remove();const k=Math.min(W*(ph?.82:.44),(H*.62)*16/9),c=card(win[2][0],k,W/2,H*.52,{cls:'hot'});c.animate([{scale:.7},{scale:1.05,offset:.7},{scale:1}],{duration:460});tag(DW('ps9'),W/2,H*.52-c.h/2-24,'big k');tag(win[2][1],W/2,H*.52+c.h/2-18,'big');await nap(1500);const nm=x=>x[1].split(' · ')[0];return [nm(win[top?1:0]),nm(win[2])]},
  async laugh(ok){
   const Q=[['5pwaOCIHGOI',DW('ps10')],['COcgp6xk76c',DW('ps11')],['OlIyM85UBnM',DW('ps12')],['T64VCn4p3mE',DW('ps13')]],w=Math.min(W*(ph?.84:.48),(H*.56)*16/9),y=ph?H*.42:H*.4,f=finger(),B=[W/2-(ph?66:92),W/2+(ph?66:92)],by=y+w*9/32+(ph?26:14);let c=null;
   for(let i=0;i<4;i++){stage.querySelectorAll('.psN').forEach(n=>n.remove());const o=c;c=card(Q[i][0],w,W*1.6,y);if(o){o.to(-W*.6,y,1,-6);setTimeout(()=>o.remove(),600)}await nap(40);c.to(W/2,y);tag(Q[i][1],W/2,14,'big');const a=tag(DW('ps14'),B[0],by,'big'),b=tag(DW('ps15'),B[1],by,'big');await nap(780);if(!ok())return;
    if(i<3){await f.hit(B[0],by+26);a.classList.add('ok');await nap(330)}else{c.animate([{rotate:'0deg'},{rotate:'-4deg'},{rotate:'4deg'},{rotate:'-3deg'},{rotate:'3deg'},{rotate:'0deg'}],{duration:480,iterations:2});await nap(700);await f.hit(B[1],by+26);b.classList.add('k');await nap(350)}if(!ok())return}
   stage.querySelectorAll('.psN').forEach(n=>n.remove());f.remove();tag(DW('ps16'),W/2,by-6,'big k');await nap(2100)},
  async v(ok){
   const Q=[['2ggelstEX1I',DW('ps17'),[2021,2022,2023,2024].map(n=>DW('psYear',{n})),2],['c-wzjtbu7r4',DW('ps18'),[2021,2022,2023,2024].map(n=>DW('psYear',{n})),3]],w=ph?Math.min(W*.8,H*.42*16/9):Math.min(W*.46,H*.66*16/9);
   for(const [n,[id,q,o,a]] of Q.entries()){stage.replaceChildren();lemon();const c=card(id,w,ph?W/2:W*.3,ph?H*.27:H*.5,{cls:'hot'}),f=finger(),p=E('div','psO'),X=ph?W*.08:W*.57,pw=ph?W*.84:W*.36,Y=ph?H*.27+c.h/2+66:H*.44;c.animate([{opacity:0,scale:.9},{opacity:1,scale:1}],{duration:350});const t=tag(q,X+pw/2,ph?H*.27+c.h/2+10:H*.44-78,'k');t.style.fontSize=ph?'16px':'clamp(17px,1.9vw,23px)';p.style.cssText='left:'+X+'px;top:'+Y+'px;width:'+pw+'px';const l=o.map(z=>E('i','',z));p.append(...l);stage.append(p);await nap(1300);if(!ok())return;
    const r=l[a],b=[X+(a%2?.75:.25)*pw,Y+(a>1?(ph?78:90):(ph?23:27))];await f.hit(...b);if(!ok())return;l.forEach(z=>z.classList.add(z===r?'yep':'nope'));tag(DW('ps19'),ph?W/2:W*.3,(ph?H*.27:H*.5)-c.h/2-14,'big ok');await nap(n?1900:1250);if(!ok())return}},
  async past(ok){
   const Y=[['xnfSjN6bBg8',2026,'2.0'],['CuklIb9d3fI',2021,'Permission to Dance'],['XsX3ATc3FbA',2019,DW('ps20')],['kTlv5_Bs8aw',2017,'MIC Drop'],['BVwAVbKYYeM',2015,DW('ps21')],['rBG5L7UsUxA',2013,'No More Dream']],w=Math.min(W*(ph?.76:.44),(H*.58)*16/9),y=H*.55,big=E('span','psT','2026');big.style.cssText='top:'+(ph?18:12)+'px!important;font-size:'+(ph?46:Math.min(64,H*.16))+'px';stage.append(big);const l=[];let year=2026;
   for(const [i,[id,yr,t]] of Y.entries()){stage.querySelectorAll('.psN').forEach(n=>n.remove());l.forEach((c,k)=>{const d=i-k;c.to(W/2+(ph?w*.2:w*.42)*d,y+d*(ph?-9:-4),Math.max(.4,1-.14*d),d*3);c.style.zIndex=8-d;c.style.opacity=d>3?0:1});const c=card(id,w,-w,y,{cls:'hot'});c.style.zIndex=8;l.push(c);await nap(40);c.to(W/2,y);l.forEach(z=>z!==c&&z.classList.remove('hot'));
    while(year>yr&&ok()){year--;big.textContent=year;await nap(70)}if(!ok())return;big.animate([{scale:1.18},{scale:1}],{duration:260});tag(t,W/2,y+c.h/2-20,'big');await nap(i===5?600:780);if(!ok())return}
   stage.querySelectorAll('.psN').forEach(n=>n.remove());tag(DW('ps22'),W/2,y+l[5].h/2-20,'big k');await nap(1900)},
  async talk(ok){
   const G=[['zzKUi17erkM',DW('ps23'),'heart',1],['aiPG4oxDTDo',DW('ps24'),'laugh',1],['puaWQmU58II',DW('ps25'),'heart',0]],h=H*(ph?.4:.66),X=ph?[W*.27,W*.72,W*.5]:[W*.17,W*.4,W*.75],y=ph?[H*.27,H*.36,H*.75]:[H*.47,H*.5,H*.47];
   for(const [i,[id,t,who,tall]] of G.entries()){const right=i===1,w=tall?h*.7:Math.min(h*.78*16/9,W*(ph?.62:.36)),c=card(id,w,X[i],y[i]+H,{q:tall?'oar2':'hq720',r:tall?1.3:9/16}),im=E('img','');im.alt='';im.src=LT.lemon(who);im.style.cssText='width:'+(ph?42:58)+'px;left:'+(right?X[i]+w/2-(ph?22:26):X[i]-w/2-(ph?16:32))+'px;top:'+(y[i]-c.h/2-(ph?14:22))+'px;z-index:5';await nap(40);c.to(X[i],y[i],1,right?2:-2);await nap(380);if(!ok())return;stage.append(im);im.animate([{scale:.3,opacity:0},{scale:1.15,offset:.7},{scale:1,opacity:1}],{duration:320});tag(t,X[i],y[i]+c.h/2-18,right?'k':'');await nap(1500);if(!ok())return}
   await nap(1700)},
  // 말 한마디 → 넷 가운데 고르고 → 그 사람이 나온다
  async say(ok){
   const Q=[['psQ1',1,'HKysn7-DNRM'],['psQ2',0,'CS_Oi_xDhnA']];
   for(const [n,[key,a,id]] of Q.entries()){const [t,...o]=DW(key).split('|');stage.querySelectorAll('.psC,.psN,.psO,.psT,.psF').forEach(x=>x.remove());const f=finger(),q=E('span','psT','“'+t+'”'),p=E('div','psO'),pw=Math.min(W*(ph?.86:.62),680),X=(W-pw)/2,Y=H*(ph?.4:.46);q.style.cssText='top:'+H*(ph?.13:.17)+'px!important;font-size:'+(ph?Math.min(27,W/13):Math.min(46,W/22))+'px;white-space:normal;padding:0 18px;box-sizing:border-box;word-break:keep-all';stage.append(q);q.animate([{scale:.8,opacity:0},{scale:1,opacity:1}],{duration:380,easing:'ease-out'});await nap(900);if(!ok())return;
    p.style.cssText='left:'+X+'px;top:'+Y+'px;width:'+pw+'px';const l=o.map(z=>E('i','',z));p.append(...l);stage.append(p);p.animate([{translate:'0 20px',opacity:0},{translate:'0 0',opacity:1}],{duration:320});await nap(1150);if(!ok())return;await f.hit(X+(a%2?.75:.25)*pw,Y+(a>1?(ph?78:90):(ph?23:27)));if(!ok())return;l.forEach((z,i)=>z.classList.add(i===a?'yep':'nope'));await nap(620);if(!ok())return;
    p.remove();q.remove();const c=card(id,Math.min(W*(ph?.86:.5),H*.66*16/9),W/2,H*.5,{cls:'hot'});c.animate([{scale:.7,opacity:0},{scale:1.04,offset:.7},{scale:1,opacity:1}],{duration:420});tag(DW('psWho',{x:o[a]}),W/2,H*.5+c.h/2-20,'big');await nap(n?1500:1300);if(!ok())return}},
  // 뮤비 한 장면: 조각이 하나씩 열리고, 초가 멈추면 노래 이름이 나온다
  async mv(ok){
   const Q=[['phuiiNCxRMg','psM1',3.2],['xEeFrLSkMm8','psM2',2.4]],sec9=n=>DW('psSec',{n:n.toFixed(1)});
   for(const [id,t,sec] of Q){stage.querySelectorAll('.psC,.psN,.psT,.psF').forEach(x=>x.remove());const w=Math.min(W*(ph?.88:.54),H*.6*16/9),c=card(id,w,W/2,H*(ph?.52:.55),{cls:'hot',q:'hq1'}),clock=E('span','psT',sec9(0));clock.style.cssText='top:'+(ph?14:10)+'px!important;font-size:'+(ph?40:Math.min(58,H*.13))+'px;font-variant-numeric:tabular-nums';stage.append(clock);c.style.backgroundSize='cover';const a=c.animate([{clipPath:'inset(34% 38% 34% 38% round 14px)'},{clipPath:'inset(20% 24% 20% 24% round 14px)',offset:.6},{clipPath:'inset(8% 10% 8% 10% round 14px)'}],{duration:sec*1000,fill:'forwards',easing:'steps(3,end)'}),t0=performance.now();
    while(ok()&&performance.now()-t0<sec*1000){clock.textContent=sec9((performance.now()-t0)/1000);await nap(90)}if(!ok())return;clock.textContent=sec9(sec)+'!';clock.animate([{scale:1.3},{scale:1}],{duration:320});a.cancel();c.style.backgroundImage='url('+pic(id)+')';c.animate([{scale:.92},{scale:1.03,offset:.6},{scale:1}],{duration:360});tag(DW(t),W/2,H*(ph?.52:.55)+c.h/2-20,'big');await nap(1700);if(!ok())return}}
 };
 const lemon=()=>{const i=E('img','psL');i.alt='';i.src=LT.lemon(SHOW[at][1]);stage.append(i)};
 function face(){const [id,,c,k,t]=SHOW[at];document.documentElement.dataset.play9=box.dataset.p=id;name.textContent=nameOf(id);own.hidden=!!OUT[id];say.textContent=t;stage.style.setProperty('--c',c);stage.style.setProperty('--k',k);stage.setAttribute('aria-label',nameOf(id));chips.forEach((b,i)=>b.setAttribute('aria-pressed',i===at));stage.replaceChildren();lemon();W=stage.clientWidth;H=stage.clientHeight;ph=innerWidth<=760}
 const MS={whothis:6800,cup:37500,laugh:11200,v:8200,past:9600,talk:7700,say:10200,mv:9600};
 async function loop(){const mine=++run,live=()=>mine===run&&on;
  if(calm){face();const q={whothis:'BQBIvOIx6bo',cup:'uDDptMbJup0',laugh:'T64VCn4p3mE',v:'WMweEpGlu_U',past:'rBG5L7UsUxA',talk:'puaWQmU58II',say:'HKysn7-DNRM',mv:'phuiiNCxRMg'}[SHOW[at][0]],w=Math.min(W*.8,H*.72*16/9);card(q,w,W/2,H/2,{cls:'hot'});return}
  while(live()){face();rail?.cancel();rail=chips[at].lastChild.animate([{width:'0%'},{width:'100%'}],{duration:MS[SHOW[at][0]]+(SHOW[at][0]==='cup'?0:5000),fill:'forwards'});make9=false;try{const id9=SHOW[at][0];await PLAY[id9](live);if(id9!=='cup'&&live())await outro(id9,live)}catch(e){await nap(2500)}if(!live())return;at=(at+1)%SHOW.length}}
 const play=()=>{if(on||!seen||!free())return;on=true;loop()},rest=()=>{on=false;run++;rail?.cancel();K.hold(false)};
 face();let w0=stage.clientWidth;new ResizeObserver(()=>{if(Math.abs(stage.clientWidth-w0)<2)return;w0=stage.clientWidth;if(on)loop();else face()}).observe(stage);
 new IntersectionObserver(l=>{const e=l.at(-1);seen=e.intersectionRatio>=.45;seen?play():rest()},{threshold:[0,.45]}).observe(stage);
 return {play,rest}
}
