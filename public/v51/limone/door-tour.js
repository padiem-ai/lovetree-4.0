// 대문의 시연 칸. 담으면 어떤 모양이 되는지 저절로 넘어가며 보여 준다.
//   녹화한 영상이 아니라, 작은 창(iframe)에서 도는 진짜 트리와 놀이(tourin.js)와 다가가기다. 재생기는 언제나 하나, 소리는 꺼 둔다.
//   칸이 다 보일 때만 돌고, 안 보이면 멈춘다. 누군가 화면을 만지면 넘기지 않고 기다린다. 아래 이름을 누르면 그 장면으로 간다.
import {sheet} from '/v5/limone/shapes.js';
import {DW} from './door-words.js';
const css=await sheet('/v51/limone/door-tour.css');document.adoptedStyleSheets=[...document.adoptedStyleSheets,await sheet('/v51/limone/door-show.css')];
// [장면, 이름, 한 줄, 보이는 시간, 따로 여는 화면]
const ALL=[['book',7000],['lp',7000],['calendar',6500],['vine',5200],['play',10500],['index',6800],['mind',5200],['path',8200],['wall',6800],['grow',10500]].map(([k,ms])=>[k,DW('tr_'+k),DW('tr_'+k+'_say'),ms]);
// 지금 체험하기: 다가가기가 다섯 팀을 볼 때마다 돌아가며 보여 준다
const TEAMS=[2,6,4,3,0];let team=0;      // 방탄소년단 · 에스파 · 세븐틴 · 스트레이 키즈 · 에이티즈 (vip/data.json 의 차례)
export const SEAT=[['vip',DW('tr_vip'),DW('tr_vip_say'),40000,()=>'/v51/vip/?tour=1&show='+(innerWidth<=760?[2,6]:TEAMS)[team++%(innerWidth<=760?2:TEAMS.length)]],
 // 따라 하기: 우리 무대가 들어 있는 예시 춤으로 그 자리에서 돈다(dance/demo.js)
 ['dance',DW('tr_dance'),DW('tr_dance_say'),18500,'/v51/dance/?tour=1']];
const FAST=9000;      // 이만큼 기다려도 안 열리면 다음으로
export function tour(host,free,SHOW=ALL){
 const solo=SHOW.length===1,inner=SHOW.some(x=>!x[4]);
 const el=LT.el,box=el('div','tour'),stage=el('div','tourStage'),head=el('div','tourHead'),name=el('b',''),say=el('span',''),tabs=el('nav','tourTabs'),ctl=el('div','tourCtl');let paused=false,ends=0,left=0,rail=null;
 // 움직임 줄이기 · 데이터 절약: 저절로 받지도 틀지도 않고, 누르면 그때부터 돈다
 const calm=reduced()||!!navigator.connection?.saveData;let asked=!calm;let frame=null,ext=null,ready=false,at=0,on=false,seen=false,timer=0,hold=0,late=0,mark=0;
 host.shadowRoot||host.attachShadow({mode:'open'}).append(box);host.shadowRoot.adoptedStyleSheets=[css];head.append(name,say,ctl);box.classList.toggle('solo',solo);box.classList.toggle('trio',SHOW===SEAT);if(solo)head.replaceChildren(ctl);box.append(head,stage,tabs);tabs.setAttribute('aria-label',DW('tr_tabs'));
 const chips=SHOW.map(([k,t],i)=>{const b=LT.button('',t,()=>{asked=true;hold=0;if(!on){seen=true;on=true}go(i)});b.append(el('i',''));tabs.append(b);return b});
 const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>',line=d=>svg('<path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>'),STOP=svg('<path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z" fill="currentColor"/>'),RUN=svg('<path d="M8 5v14l11-7z" fill="currentColor"/>');
 const knob=(cls,label,html,act)=>{const b=LT.button(cls,'',()=>{const first=!asked;asked=true;hold=0;if(!on){seen=true;on=true}if(first&&cls==='main')go(at);else act()},label);b.title=label;b.innerHTML=html;ctl.append(b);return b};
 knob('',DW('tr_again'),line('M5 12a7 7 0 1 0 2.300-5.200L5 9M5 4v5h5'),()=>go(at));if(!solo)knob('',DW('tr_prev'),line('M14.500 5.500 8 12l6.500 6.500'),()=>go(at-1));const stop=knob('main',DW('stop'),STOP,()=>pause(!paused));if(!solo)knob('',DW('tr_next'),line('M9.500 5.500 16 12l-6.500 6.500'),()=>go(at+1));
 // 소리: 브라우저는 한 번 누르기 전에는 소리를 막는다. 한 번 켜면 기억했다가, 이 화면을 누른 적이 있으면 처음부터 소리로 튼다
 let sound9=readLocal('tourSound')!=='0';const loud=()=>sound9&&(navigator.userActivation?.hasBeenActive??true),ear=LT.button('tourEar','',e=>{e.stopPropagation();sound9=!loud();storeLocal('tourSound',sound9?'1':'0');hear();ext?.contentWindow?.postMessage({tour:'sound',on:sound9},location.origin);}),hear=()=>{ear.textContent=DW(loud()?'tr_hush':'tr_loud');ear.setAttribute('aria-pressed',loud());ear.hidden=SHOW!==SEAT||SHOW[at][0]==='dance'};if(SHOW===SEAT)ctl.prepend(ear);
 const face=()=>{stop.innerHTML=paused?RUN:STOP;stop.title=DW(paused?'go':'stop');stop.setAttribute('aria-label',stop.title);box.classList.toggle('paused',paused)};
 const tell=v=>{const w=(ext||frame)?.contentWindow;w?.postMessage({tour:'hold',on:v},location.origin);};
 function pause(v){if(paused===v)return;paused=v;face();tell(v);if(v){clearTimeout(timer);clearTimeout(warmT);clearTimeout(late);left=Math.max(600,ends-Date.now());rail?.pause()}else if(ends){run(left);rail?.play()}else late=setTimeout(()=>{if(on)go(at+1)},FAST)}
 const send=()=>{if(ready&&frame&&!SHOW[at][4])frame.contentWindow.postMessage({tour:SHOW[at][0]},location.origin)};
 function open(){if(frame||!asked)return;frame=el('iframe','');frame.title=DW('tr_frame');frame.allow='autoplay; encrypted-media';frame.src='/v51/tree?g=s3&tour=1';stage.prepend(frame)}
 // 따로 여는 화면(로지 · VIP): 그 장면에서만 띄우고, 넘어가면 없앤다
 //   다음 칸은 지금 칸이 끝나기 전에 미리 불러 둔다. 안 보이는 채로 첫 장면까지 받아 두고, 차례가 오면 바로 튼다
 let warm=null,warmT=0;const src9=url=>(typeof url==='function'?url():url)+(loud()&&SHOW===SEAT?'&snd=1':'')+'&mode='+(document.documentElement.dataset.theme==='light'?'light':'dark'),cool=()=>{clearTimeout(warmT);if(warm&&warm.f!==ext)warm.f.remove();warm=null},heat=()=>{const i=(at+1)%SHOW.length,u=SHOW[i][4];if(!on||warm||SHOW!==SEAT||!u||i===at)return;const f=el('iframe','ext soon');f.title=SHOW[i][1];f.allow='autoplay; encrypted-media';f.src=src9(u)+'&wait=1';stage.append(f);warm={i,f}};
 function other(url){const w=warm&&warm.i===at?warm.f:null;if(!w)cool();shut();if(!url)return;if(w){ext=w;warm=null;w.classList.remove('soon');w.contentWindow?.postMessage({tour:'go',on:loud()},location.origin);clearTimeout(late);setTimeout(()=>clearTimeout(late),0);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3]);return}ext=el('iframe','ext');ext.title=SHOW[at][1];ext.allow='autoplay; encrypted-media';ext.src=src9(url);ext.onload=()=>{clearTimeout(late);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3])};stage.append(ext)}
 const shut=()=>{if(ext&&ext===warm?.f)warm=null;ext?.remove();ext=null;};
 function run(ms){clearTimeout(timer);clearTimeout(warmT);warmT=setTimeout(heat,Math.max(1500,ms-11000));ends=Date.now()+ms;timer=setTimeout(()=>{if(!on)return;const more=hold-Date.now();if(more>0){run(Math.min(more,25000));return}go(at+1)},ms)}
 function count(ms){const c=chips[at].lastChild;c.getAnimations().forEach(a=>a.cancel());rail=c.animate([{width:'0%'},{width:'100%'}],{duration:ms,fill:'forwards'});if(paused){ends=Date.now()+ms;left=ms;rail.pause();tell(true)}else run(ms)}
 function go(i){
  poke?.remove();poke=null;  at=(i+SHOW.length)%SHOW.length;++mark;if(paused){paused=false;face();tell(false)}ends=0;const [k,t,s,ms,url]=SHOW[at];name.textContent=t;say.textContent=s;hear();chips.forEach((b,n)=>{b.setAttribute('aria-pressed',n===at);if(n!==at)b.lastChild.getAnimations().forEach(a=>a.cancel())});
  if(!solo){const b=chips[at];if(tabs.scrollWidth>tabs.clientWidth+4)tabs.scrollTo({left:b.offsetLeft-tabs.clientWidth/2+b.offsetWidth/2,behavior:'smooth'})}
  clearTimeout(timer);clearTimeout(late);box.dataset.k=k;box.classList.toggle('far',!!url);if(inner)open();
  if(url){frame?.contentWindow?.postMessage({tour:'rest'},location.origin);box.classList.remove('live');box.classList.add('wait');other(url);late=setTimeout(()=>{if(on)go(at+1)},FAST);return}
  shut();
  box.classList.add('wait');send();late=setTimeout(()=>{if(on&&ready)go(at+1)},ready?FAST:20000)
 }
 addEventListener('message',e=>{if(e.origin!==location.origin||!e.data?.tour||!(frame&&e.source===frame.contentWindow||ext&&e.source===ext.contentWindow))return;const d=e.data;
  if(d.tour==='ready'){ready=true;if(on)send()}
  else if(d.tour==='on'&&d.scene===SHOW[at][0]){clearTimeout(late);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3])}
  else if(d.tour==='skip'&&!SHOW[at][4]===(e.source===frame?.contentWindow)&&!(warm&&e.source===warm.f.contentWindow))go(at+1);
  else if(d.tour==='next'&&ext&&e.source===ext.contentWindow){if(solo)run(7000);else go(at+1)}
  else if(d.tour==='open'&&/^\/v51\/vip\//.test(d.url)){try{sessionStorage.setItem('lt72.doorAt','vip');sessionStorage.setItem('lt72.vipFrom',location.pathname+location.search)}catch{}location.assign(d.url)}
  else if(d.tour==='touch')hold=Date.now()+(ext?6e5:25000)});
 const play=()=>{if(on||!asked||!seen||!free())return;on=true;go(at)},rest=()=>{if(!on)return;on=false;if(paused){paused=false;face()}clearTimeout(timer);clearTimeout(late);cool();shut();frame?.contentWindow?.postMessage({tour:'rest'},location.origin)};
 let poke=null;if(calm){name.textContent=SHOW[0][1];say.textContent=SHOW[0][2];hear();chips.forEach((b,n)=>b.setAttribute('aria-pressed',n===0));stop.innerHTML=RUN;stop.title=DW('go');stop.setAttribute('aria-label',stop.title);poke=LT.button('tourPoke','',()=>stop.click(),DW('go'));poke.innerHTML=RUN;stage.append(poke)}
 // 폰에서 시연을 보는 동안 위아래 메뉴와 구석 친구가 비켜 준다. 더 내리거나 올리면 다시 나온다
 const bars=v=>{const R=document.documentElement;if(v&&innerWidth<=760){R.dataset.show=SHOW[0][0]}else if(R.dataset.show===SHOW[0][0])delete R.dataset.show};
 new IntersectionObserver(([e])=>{seen=e.intersectionRatio>=.6;bars(seen&&!!free());seen?play():rest()},{threshold:[0,.6]}).observe(stage);
 // 폰: 멀리 지나가면 안에서 돌던 화면을 치운다(폰이 느려지는 까닭). 가까워지면 다시 불러 둔다
 if(inner&&matchMedia('(pointer:coarse) and (max-width:760px)').matches)new IntersectionObserver(l=>{const e=l.at(-1);if(e.isIntersecting)open();else if(frame&&!on){shut();frame.remove();frame=null;ready=false;box.classList.remove('live')}},{rootMargin:'2400px'}).observe(stage);
 // 가까워지면 미리 불러 둔다(닿았을 때 빈 칸으로 기다리지 않게)
 if(inner)new IntersectionObserver((l,o)=>{if(l.some(e=>e.isIntersecting)){o.disconnect();open()}},{rootMargin:'1500px'}).observe(stage);
 return {play,rest(){bars(false);rest()},drop(){bars(false);rest();shut();frame?.remove();frame=null;ready=false;box.classList.remove('live')},go,get at(){return SHOW[at][0]}}
}
