// 좋아하는 채널, 통째로: 채널 주소 하나 → 영상이 통째로 → 새 영상이 저절로.
//   녹화한 화면이 아니라 우리 화면이 움직인다(남의 화면을 다시 올리지 않게). 재생기도 소리도 없다. 보일 때만 돈다.
import {kit} from './door-kit.js';
import {esc} from '/v5/limone/views/kit.js';
import {DW} from './door-words.js';
const NAME='k-lipvoice_BTS',LINK='youtube.com/@k_lipvoice',IDS=['5pmT310HnuU','jg6olQWYRy0','gCsmwXJ8tqI','3eTU23oRJZg','83rI5I0Ae7Q','bmNHxjVeu1o','35kmXPM1vUM','dIAQJoiWqPQ','2FJ6_zCkrd4','0HrlCNx_aGw','xu6q1r127fM','ShK7wAP-0EU','I5iz1ns6qdU','Mt9Kl0MZ7YU','0kM8VRssNGc'];
const LINES=[1,2,3].map(n=>[DW('ch'+n),DW('ch'+n+'s')]);
const CSS=`.chStage{position:relative;width:min(100%,1180px);height:clamp(400px,calc(100svh - 390px),620px);margin:0 auto;border-radius:28px;overflow:hidden;background:color-mix(in srgb,var(--ink) 6%,transparent)}
.chBar{position:absolute;left:50%;top:50%;translate:-50% -50%;display:flex;align-items:center;gap:12px;width:min(84%,600px);height:66px;padding:0 9px 0 24px;border-radius:33px;background:#fff;color:#1c1a20;box-shadow:0 10px 30px #0002;font-size:20px;font-weight:700;letter-spacing:-.03em;transition:opacity .3s,scale .35s}.chBar span{flex:1;min-width:0;overflow:hidden;white-space:nowrap}.chBar span:empty:before{content:attr(data-empty);opacity:.45}.chBar i{flex:none;width:48px;height:48px;border-radius:50%;background:#ff4a57;display:grid;place-items:center;transition:scale .3s}.chBar i:after{content:"";border:solid transparent;border-width:9px 0 9px 15px;border-left-color:#fff;margin-left:4px}.press .chBar i{animation:chP .4s}@keyframes chP{50%{scale:.8}}
.p1 .chBar,.p2 .chBar{opacity:0;scale:.86}
.chHead{position:absolute;left:0;top:0;right:0;display:flex;align-items:center;gap:14px;height:var(--hd);padding:0 var(--px);opacity:0;transform:translateY(-14px);transition:.4s .1s}.p1 .chHead,.p2 .chHead{opacity:1;transform:none}.chHead img{width:46px;height:46px;border-radius:50%;object-fit:cover}.chHead b{font-size:21px;font-weight:840;letter-spacing:-.045em}
.chNew{margin-left:auto;display:flex;align-items:center;gap:8px;height:40px;padding:0 17px;border-radius:20px;background:#d92b3c;color:#fff;font-size:17px;font-weight:800;letter-spacing:-.05em;white-space:nowrap;opacity:0;scale:.7;transition:.35s cubic-bezier(.3,1.6,.5,1)}.p2 .chNew{opacity:1;scale:1}
.chCard{position:absolute;left:0;top:0;width:var(--w);height:var(--h);border-radius:12px;background:#8883 center/cover;transform:translate(var(--x),var(--y));transition:transform .65s cubic-bezier(.3,1.1,.4,1);opacity:0}.p1 .chCard,.p2 .chCard{opacity:1}.chCard.fresh{opacity:0}.p2 .chCard.fresh{opacity:1;box-shadow:0 0 0 4px #ff4a57,0 14px 34px #0005;z-index:3}.chCard.fresh:after{content:attr(data-new);position:absolute;left:8px;top:-13px;height:27px;padding:0 11px;border-radius:14px;background:#d92b3c;color:#fff;font:800 14px/27px 'Pretendard Variable',Pretendard,sans-serif;letter-spacing:-.04em;white-space:nowrap;width:max-content}
.chGo{display:flex;justify-content:center;margin-top:18px}
@media(max-width:760px){.chStage{height:min(54svh,440px);border-radius:22px}.chBar{height:56px;font-size:17px;padding:0 7px 0 18px}.chBar i{width:42px;height:42px}.chHead{gap:10px}.chHead img{width:36px;height:36px}.chHead b{font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.chNew{height:34px;padding:0 13px;font-size:14px}.chCard{border-radius:9px}.chCard.fresh:after{font-size:12px;height:23px;line-height:23px;top:-11px;left:5px;padding:0 9px}}`;
export function chan(host,free,go){
 const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,pic=v=>'https://i.ytimg.com/vi/'+v+'/mqdefault.jpg';
 host.innerHTML='<style>'+CSS+'</style><div class="chStage"><div class="chHead"><img alt="" src="'+pic(IDS[1])+'"><b>'+NAME+'</b><span class="chNew">'+esc(DW('chNew'))+'</span></div><div class="chBar"><span data-empty="'+esc(DW('chPaste'))+'"></span><i></i></div></div><ol class="ezSteps">'+LINES.map(([a,b],i)=>'<li><i>'+(i+1)+'</i><span><b>'+a+'</b><small>'+b+'</small></span></li>').join('')+'</ol><div class="chGo"><button type="button" class="pill primary">'+esc(DW('chGo'))+'</button></div>';
 const $=q=>host.querySelector(q),stage=$('.chStage'),steps=[...host.querySelectorAll('.ezSteps li')],link=$('.chBar span');$('.chGo button').onclick=go;
 const cards=IDS.map((v,i)=>{const c=document.createElement('div');c.className='chCard'+(i?'':' fresh');if(!i)c.dataset.new=DW('chFresh');c.style.backgroundImage='url('+pic(v)+')';stage.append(c);return c});
 let run=0,on=false,seen=false,G={};
 // 칸 크기: 가로 다섯(폰은 셋), 세로 셋이 무대에 꼭 맞게
 const fit=()=>{const W=stage.clientWidth,H=stage.clientHeight,ph=innerWidth<=760,n=ph?3:5,rows=ph?5:3,gap=ph?8:14,px=ph?14:22,hd=ph?56:72,bot=ph?14:22,w=Math.min((W-px*2-gap*(n-1))/n,((H-hd-bot-gap*(rows-1))/rows)*16/9),h=w*9/16,x0=(W-w*n-gap*(n-1))/2;const top=hd+Math.max(0,(H-hd-bot-h*rows-gap*(rows-1))/2);G={n,gap,w,h,x0,hd,top,rows};stage.style.setProperty('--w',w+'px');stage.style.setProperty('--h',h+'px');stage.style.setProperty('--hd',hd+'px');stage.style.setProperty('--px',x0+'px')};
 const put=(c,k)=>{const {n,gap,w,h,x0,top}=G;c.style.setProperty('--x',x0+k%n*(w+gap)+'px');c.style.setProperty('--y',top+Math.floor(k/n)*(h+gap)+'px')};
 const lay=fresh=>cards.forEach((c,i)=>put(c,fresh?i:Math.max(0,i-1)));
 const step=n=>steps.forEach((l,i)=>l.classList.toggle('on',n===3||i===n)),K=kit(stage,()=>{on=true;loop()}),nap=K.nap;
 async function loop(){
  const me=++run,ok=()=>me===run&&on;fit();
  if(calm){lay(true);stage.className='chStage p2';step(3);return}
  while(ok()){
   link.textContent='';stage.className='chStage';lay(false);step(0);await nap(700);
   for(let i=1;i<=LINK.length&&ok();i++){link.textContent=LINK.slice(0,i);await nap(42)}if(!ok())return;await nap(300);stage.classList.add('press');await nap(420);if(!ok())return;
   // 빨간 재생 동그라미에서 영상이 터져 나와 가지런히 앉는다
   const b=$('.chBar i').getBoundingClientRect(),S=stage.getBoundingClientRect(),bx=b.left-S.left+b.width/2-G.w/2,by=b.top-S.top+b.height/2-G.h/2;stage.className='chStage p1';step(1);
   cards.slice(1).forEach((c,i)=>c.animate([{transform:'translate('+bx+'px,'+by+'px) scale(.08) rotate('+(i%2?-30:30)+'deg)',opacity:0},{opacity:1,offset:.2},{transform:'translate(var(--x),var(--y)) scale(1.06)',offset:.8},{transform:'translate(var(--x),var(--y))',opacity:1}],{duration:760,delay:i*70,easing:'cubic-bezier(.2,.9,.3,1)',fill:'backwards'}));
   await nap(3300);if(!ok())return;
   lay(true);stage.className='chStage p2';step(2);cards[0].animate([{transform:'translate(var(--x),calc(var(--y) - '+(G.h+G.hd)+'px)) scale(1.15)',opacity:0},{opacity:1,offset:.35},{transform:'translate(var(--x),calc(var(--y) + 6px)) scale(1.05)',offset:.72},{transform:'translate(var(--x),var(--y))'}],{duration:900,delay:180,easing:'cubic-bezier(.3,1,.4,1)',fill:'backwards'});
   await nap(4600)
  }
 }
 const play=()=>{if(on||!seen||!free())return;on=true;loop()},rest=()=>{on=false;run++;K.hold(false)};
 new ResizeObserver(()=>{const w=G.w;fit();if(w!==G.w)lay(stage.classList.contains('p2'))}).observe(stage);
 new IntersectionObserver(l=>{const e=l.at(-1);seen=e.intersectionRatio>=.45;seen?play():rest()},{threshold:[0,.45]}).observe(stage);
 return {play,rest}
}
