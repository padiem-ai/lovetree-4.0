// 대문의 시연 칸. 담으면 어떤 모양이 되는지 저절로 넘어가며 보여 준다.
//   녹화한 영상이 아니라, 작은 창(iframe)에서 도는 진짜 트리와 놀이(tourin.js)와 다가가기다. 소리는 홈의 소리 단추와 크기를 그대로 따른다.
//   칸이 다 보일 때만 돌고, 안 보이면 멈춘다. 누군가 화면을 만지면 넘기지 않고 기다린다. 아래 이름을 누르면 그 장면으로 간다.
import {sheet} from '/v5/limone/shapes.js';
import {DW} from './door-words.js';
import {pop,tick as tap9,chime} from './door-kit.js';
const eyesOn=()=>import('./door-eyes.js');
const css=await sheet('/v51/limone/door-tour.css');
// 기다리는 동안 놀이 목록이 붙였을 수도 있다. 응답이 온 뒤의 목록에 더한다.
const showStyle=await sheet('/v51/limone/door-show.css');
document.adoptedStyleSheets.push(showStyle);
// [장면, 이름, 한 줄, 보이는 시간, 따로 여는 화면]
const ALL=[['book',9000],['lp',9500],['calendar',6500],['vine',12500],['play',10500],['report',7600],['pitch',14000],['index',9000],['mind',16000],['path',11000],['wall',14000],['grow',10500]].map(([k,ms])=>[k,DW('tr_'+k),DW('tr_'+k+'_say'),ms]);
const DANCE1=12.8,DANCE2=16.4,PRE=2.6,SIDE='/v51/limone/show/side.mp4';
// 시연 영상은 칸이 보일 때 통째로 받는다(조각으로 주지 않는 서버에서도 아이폰이 틀 수 있게)
const clips=new Map(),clip=url=>clips.get(url)||(clips.set(url,fetch(url).then(r=>{if(!r.ok)throw new Error(String(r.status));return r.blob()}).then(b=>URL.createObjectURL(b)).catch(e=>{clips.delete(url);throw e})),clips.get(url));
const DANCE_SAY=[[0,DW('dnMyWho')],[6.4,DW('dnMyStage')]],DANCE_SAY2=[[0,DW(innerWidth<=760?'dnTop':'dnSide')],[2.4,DW('dnFive')],[8.2,DW('dnWho')],[11.2,DW('dnWhere')]];
// 원본: 'Magnetic' 안무 연습(고정 카메라)을 공식 재생기로 그 자리에서 튼다. 우리 무대는 거기서 배운 움직임만으로 만들었다. 38초에서 8.2초를 두 번 본다
const SRC={id:'6KIuzXYR16Y',from:38,len:8.2},BEEP=[1.600,2.800,4,5.200,6.400,8.600,10.800],BEEP2=[.27,.43,.6,.77,.93,2.42,8.22,9.72,11.22,12.92,14.62];let beeped=-1;
// 체험 셋이 저마다 한 칸이다. 다가가기는 볼 때마다 다음 팀으로: 여자 · 남자 번갈아 멤버별, 방탄소년단은 한 곡을 여러 도시에서. 요즘 뜨는 팀은 맨 뒤 한 자리에. 바꿀 때는 이 한 줄만
const TEAMS=['에스파|Supernova','세븐틴|THUNDER','방탄소년단|SWIM','아이브|REBEL HEART','에이티즈|UP','스트레이 키즈|神메뉴','투어스|연애의 조건'];let team=0,madeTeam=0;
export const SEAT=[[['vip',DW('tr_vip'),DW('tr_vip_say'),40000,()=>'/v51/vip/?tour=1&show='+encodeURIComponent((madeTeam=team%TEAMS.length,TEAMS[team++%TEAMS.length]))]],
 // 이해하기: 정말 그 사람의 눈으로. 축구 · 농구 · 복싱 · F1 …(door-eyes.js)
 [['sport',DW('tr_eye'),DW('tr_eye_say'),36e5,'eyes']],
 // 따라 하기: 원본과 나란히(SIDE)가 먼저, 캐릭터 · 무대 바꾸기가 뒤
 [['dance',DW('tr_dance'),DW('tr_dance_say'),(PRE+DANCE1+DANCE2+3.5)*1000,innerWidth<=760?'/v51/limone/show/change-tall.mp4':'/v51/limone/show/change.mp4']]];
// 다가가기의 한 자리를 보낼 때의 그림: 영상 사진 없이 이름만 적는다
const cover9=(_,title)=>{const c=document.createElement('canvas'),g=c.getContext('2d');c.width=1200;c.height=630;const b=g.createLinearGradient(0,0,1200,630);b.addColorStop(0,'#2a2340');b.addColorStop(1,'#0f0b1a');g.fillStyle=b;g.fillRect(0,0,1200,630);g.textAlign='center';g.fillStyle='#fff';let z=68;do{g.font='800 '+z+"px 'Pretendard Variable',Pretendard,sans-serif";z-=2}while(z>26&&g.measureText(title).width>1080);g.fillText(title,600,325);g.fillStyle='#ffe04d';g.font="800 34px 'Pretendard Variable',Pretendard,sans-serif";g.fillText('LoveTree',600,560);return c};
const FAST=9000;      // 이만큼 기다려도 안 열리면 다음으로
export function tour(host,free,SHOW=ALL){
 const solo=SHOW.length===1,seat9=SEAT.includes(SHOW),inner=SHOW.some(x=>!x[4]);
 const el=LT.el,box=el('div','tour'),stage=el('div','tourStage'),head=el('div','tourHead'),name=el('b',''),say=el('span',''),tabs=el('nav','tourTabs'),ctl=el('div','tourCtl');let paused=false,ends=0,left=0,rail=null;
 // 움직임 줄이기 · 데이터 절약: 저절로 받지도 틀지도 않고, 누르면 그때부터 돈다
 const calm=reduced()||!!navigator.connection?.saveData;let asked=!calm;let frame=null,ext=null,ready=false,at=0,on=false,seen=false,timer=0,hold=0,late=0,mark=0;
 host.shadowRoot||host.attachShadow({mode:'open'}).append(box);host.shadowRoot.adoptedStyleSheets=[css];head.append(name,say,ctl);box.classList.toggle('solo',solo);box.classList.toggle('seat9',seat9);if(solo)head.replaceChildren(ctl);box.append(head,stage,tabs);tabs.setAttribute('aria-label',DW('tr_tabs'));
 const chips=SHOW.map(([k,t],i)=>{const b=LT.button('',t,()=>{asked=true;hold=0;if(!on){seen=true;on=true}go(i)});b.append(el('i',''));tabs.append(b);return b});
 const svg=d=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+d+'</svg>',line=d=>svg('<path d="'+d+'" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>'),STOP=svg('<path d="M7 5h3.600v14H7zM13.400 5H17v14h-3.600z" fill="currentColor"/>'),RUN=svg('<path d="M8 5v14l11-7z" fill="currentColor"/>');
 const knob=(cls,label,html,act)=>{const b=LT.button(cls,'',()=>{const first=!asked;asked=true;hold=0;if(!on){seen=true;on=true}if(first&&cls==='main')go(at);else act()},label);b.title=label;b.innerHTML=html;ctl.append(b);return b};
 knob('',DW('tr_again'),line('M5 12a7 7 0 1 0 2.300-5.200L5 9M5 4v5h5'),()=>go(at));if(!solo)knob('',DW('tr_prev'),line('M14.500 5.500 8 12l6.500 6.500'),()=>go(at-1));const stop=knob('main',DW('stop'),STOP,()=>pause(!paused));if(!solo)knob('',DW('tr_next'),line('M9.500 5.500 16 12l-6.500 6.500'),()=>go(at+1));
 const talk9=seat9||inner,pane9=()=>(ext||frame)?.contentWindow;
 // 소리: 브라우저는 한 번 누르기 전에는 소리를 막는다. 한 번 켜면 기억했다가, 이 화면을 누른 적이 있으면 처음부터 소리로 튼다
 let sound9=readLocal('tourSound')!=='0';const loud=()=>sound9&&(navigator.userActivation?.hasBeenActive??true),volN=()=>Math.max(0,Math.min(100,+(readLocal('tourVol')??40))),vol9=el('input','tourVol'),ear=LT.button('tourEar','',e=>{e.stopPropagation();sound9=!loud();storeLocal('tourSound',sound9?'1':'0');hear();shout(sound9)}),
  shout=v=>{pane9()?.postMessage({tour:'sound',on:v,vol:volN()},location.origin);ext?.ear9?.(v)},hear=()=>{vol9.hidden=!talk9||!loud();ear.textContent=loud()?'♪':DW('tr_loud');ear.classList.toggle('on9',loud());ear.title=DW(loud()?'tr_off':'tr_on');ear.setAttribute('aria-label',ear.title);ear.setAttribute('aria-pressed',String(loud()));ear.hidden=!talk9};
 // 소리 크기: 세 칸과 템플릿이 같은 값을 쓴다
 if(talk9){ctl.prepend(ear,vol9);Object.assign(vol9,{type:'range',min:0,max:100,value:volN(),title:DW('tr_vol')});vol9.setAttribute('aria-label',DW('tr_vol'));vol9.oninput=()=>{storeLocal('tourVol',vol9.value);shout(loud())}}
 let was9=loud();const wake9=()=>setTimeout(()=>{if(!talk9||was9||!loud())return;was9=true;hear();shout(true)},0);if(talk9)for(const n of ['pointerup','click','keydown'])addEventListener(n,wake9,true);
 // 좌우로 넘기기: 다가가기는 팀, 이해하기는 장면, 따라 하기는 두 장면
 const kind9=seat9?SHOW[0][0]:'',step9=d=>{hold=0;if(paused)pause(false);if(kind9==='sport'){ext?.step?.(d);return}if(kind9==='vip'){const n=ext?.n9??0;cool();team=(n+d+TEAMS.length)%TEAMS.length}else if(kind9==='dance'&&stage.classList.contains('dn2')&&ext?.onended){ext.onended();return}go(at)};if(kind9){knob('step9',DW('tr_back1'),line('M14.500 5.500 8 12l6.500 6.500'),()=>step9(-1));knob('step9',DW('tr_next1'),line('M9.500 5.500 16 12l-6.500 6.500'),()=>step9(1))}
 // 영상이 소리를 내는 장면에서는 홈의 음악이 물러난다
 const VIDEO9=new Set(['book','lp','calendar','vine','mind','play','index','path','wall','grow','pitch']),sing=()=>{if(inner){const R=document.documentElement;if(on&&loud()&&VIDEO9.has(SHOW[at][0]))R.dataset.film9='1';else delete R.dataset.film9}};
 const face=()=>{stop.innerHTML=paused?RUN:STOP;stop.title=DW(paused?'go':'stop');stop.setAttribute('aria-label',stop.title);box.classList.toggle('paused',paused)};
 const tell=v=>{const w=(ext||frame)?.contentWindow;w?.postMessage({tour:'hold',on:v},location.origin);if(ext?.pause){v?ext.pause():ext.play().catch(()=>{});ext.hold9?.(v)}};
 function pause(v){if(paused===v)return;paused=v;face();tell(v);if(v){clearTimeout(timer);clearTimeout(warmT);clearTimeout(late);left=Math.max(600,ends-Date.now());rail?.pause()}else if(ends){run(left);rail?.play()}else late=setTimeout(()=>{if(on)go(at+1)},FAST)}
 const send=()=>{if(ready&&frame&&!SHOW[at][4])frame.contentWindow.postMessage({tour:SHOW[at][0],on:loud(),vol:volN()},location.origin)};
 function open(){if(frame||!asked)return;frame=el('iframe','');frame.title=DW('tr_frame');frame.allow='autoplay; encrypted-media';frame.src='/v51/tree?g=s3&tour=1';stage.prepend(frame)}
 // 따로 여는 화면(로지 · VIP): 그 장면에서만 띄우고, 넘어가면 없앤다
 //   다음 칸은 지금 칸이 끝나기 전에 미리 불러 둔다. 안 보이는 채로 첫 장면까지 받아 두고, 차례가 오면 바로 튼다
 let warm=null,warmT=0;const src9=url=>(typeof url==='function'?url():url)+(loud()&&seat9?'&snd=1':'')+(seat9?'&vol='+volN():'')+'&mode='+(document.documentElement.dataset.theme==='light'?'light':'dark'),cool=()=>{clearTimeout(warmT);if(warm&&warm.f!==ext)warm.f.remove();warm=null},heat=()=>{const i=(at+1)%SHOW.length,u=SHOW[i][4];if(!on||warm||!seat9||!u||u==='eyes'||String(u).endsWith('.mp4')||i===at&&typeof u!=='function')return;const f=el('iframe','ext soon');f.title=SHOW[i][1];f.allow='autoplay; encrypted-media';f.src=src9(u)+'&wait=1';f.n9=madeTeam;stage.append(f);warm={i,f}};
 function other(url){const w=warm&&warm.i===at?warm.f:null;if(!w)cool();const kept=parked&&url==='eyes'&&ext?.step?ext:null;if(kept)parked=false;else shut();if(!url)return;const up=()=>{clearTimeout(late);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3])};
  if(url==='eyes'){setTimeout(()=>clearTimeout(late),0);if(kept){ext.play();ext.ear9();up();return}const me=mark;eyesOn().then(m=>{if(me!==mark||!on||ext)return;if(!host.shadowRoot.adoptedStyleSheets.includes(m.look))host.shadowRoot.adoptedStyleSheets=[...host.shadowRoot.adoptedStyleSheets,m.look];ext=m.eyes(loud,volN,()=>{if(on)up()});stage.append(ext)},()=>{});return}
  if(w){ext=w;warm=null;w.classList.remove('soon');w.contentWindow?.postMessage({tour:'go',on:loud(),vol:volN()},location.origin);clearTimeout(late);setTimeout(()=>clearTimeout(late),0);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3]);return}if(typeof url==='string'&&url.endsWith('.mp4')){dance(url);return}ext=el('iframe','ext');ext.title=SHOW[at][1];ext.allow='autoplay; encrypted-media';ext.src=src9(url);ext.n9=madeTeam;ext.onload=()=>{clearTimeout(late);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3])};stage.append(ext)}
 // 소리 나던 재생기를 없애면 옆 칸의 재생기까지 처음부터 다시 받는다. 지나간 칸은 멈춰만 두고, 늦게 열린 것까지 끝까지 붙잡아 둔다
 let parked=false;const park=()=>{if(!seat9){shut();return}if(!ext)return;parked=true;tell(true)};setInterval(()=>{if(parked&&ext)tell(true)},450);
 const shut=()=>{parked=false;if(ext&&ext===warm?.f)warm=null;ext?.over?.();ext?.remove();ext=null;stage.querySelectorAll('.dnLeft,.dnBar,.dnV,.dnPre').forEach(n=>n.remove());stage.classList.remove('dn2')};
 // 따라 하기: 처음부터 왼쪽에 원본(소리까지), 오른쪽에 우리 무대. 그다음 캐릭터와 무대를 바꿔 보인다
 function dance(url){stage.querySelectorAll('.dnV,.dnLeft').forEach(n=>n.remove());const b=beside9(),v=b.v;clearTimeout(late);setTimeout(()=>clearTimeout(late),0);box.classList.add('live');box.classList.remove('wait');b();if(on)count(SHOW[at][3]);v.onended=()=>{if(ext!==v||paused)return;v.remove();stage.querySelectorAll('.dnLeft').forEach(n=>n.remove());stage.classList.remove('dn2');film(url)}}
 // 우리가 찍은 시연 영상. 소리 없이 돈다
 function film(url){ext=el('video','ext');Object.assign(ext,{muted:true,loop:false,playsInline:true,preload:'auto',poster:url.replace('.mp4','.jpg')});ext.setAttribute('muted','');ext.setAttribute('playsinline','');const v=ext;void clip(url).then(u=>{if(ext===v)v.src=u});const bar=el('div','dnBar'),caps=DANCE_SAY.map(q=>el('b','',q[1])),row=el('p','');row.append(...caps);bar.append(row);bar.setAttribute('aria-hidden','true');const fit=()=>{if(ext!==v){eye.disconnect();return}const W=stage.clientWidth,room=W*.94-stage.clientHeight*16/9;bar.classList.toggle('side',room>=250);bar.classList.toggle('row',W>=780)},eye=new ResizeObserver(fit);eye.observe(stage);
  let was=-1;const tick=()=>{if(ext!==v)return;const t=v.currentTime;const w=DANCE_SAY.filter(q=>q[0]<=t).length-1;caps.forEach((c,i)=>c.classList.toggle('on',i===w));if(w!==was){if(!v.paused)w===caps.length-1?chime():pop(w*2);was=w}for(const [k9,s9] of BEEP.entries())if(t>=s9&&t<s9+.12&&beeped!==k9){beeped=k9;if(!v.paused)pop(k9)}requestAnimationFrame(tick)};
  v.oncanplay=()=>{v.oncanplay=null;clearTimeout(late);box.classList.add('live');box.classList.remove('wait');v.play().catch(()=>{});tick()};v.onended=()=>{if(ext===v&&!paused&&on)go(at+1)};stage.style.setProperty('--sh',stage.clientHeight+'px');stage.append(v,bar)}
  // 왼쪽은 원본, 오른쪽은 우리 무대. 부르면 안 보이게 준비하고, 돌려준 함수를 부르면 나타나 돈다
 function beside9(){const url=SIDE;let shown=false;
  const v=el('video','dnV'),W9=()=>innerWidth<=760,src=el('div','dnSrc'),hole=el('div',''),pic=el('i','dnPic'),bar=el('div','dnTxt'),link=el('span',''),caps=DANCE_SAY2.map(q=>el('b','',q[1])),row=el('p',''),L='youtube.com/watch?v='+SRC.id;
  Object.assign(v,{muted:true,loop:false,playsInline:true,preload:'auto',poster:url.replace('.mp4','.jpg')});v.setAttribute('muted','');v.setAttribute('playsinline','');void clip(url).then(u=>{v.src=u});row.append(...caps);bar.append(row);pic.style.backgroundImage='url(https://i.ytimg.com/vi/'+SRC.id+'/hqdefault.jpg)';src.append(pic,hole);const left=el('div','dnLeft');left.append(link,src,bar);const pre=el('div','dnPre'),pl=el('p',''),pt=el('span',''),pb=el('b','',DW('dnGo'));pl.append(pt,pb);pre.append(el('strong','',DW('dnPre')),pl);pre.hidden=true;stage.querySelectorAll('.dnPre').forEach(n=>n.remove());stage.append(pre);left.classList.add('soon');v.classList.add('soon');stage.append(v,left);
  // 유튜브의 시계에 우리 무대를 맞춘다. 원본이 안 틀어지면 우리 무대만 돈다
  let open=false,yt=null,ok=false,lap=0,go=false,was=-1,typed=0,k=0,last=0;const live=()=>shown?ext===v:v.isConnected,ytNow=()=>{try{return yt.getCurrentTime()-SRC.from}catch{return -1}},state=()=>{try{return yt.getPlayerState()}catch{return -9}},begin=()=>{if(go||!live()||!shown||!open||parked)return;go=true;v.currentTime=0;v.play().catch(()=>{})};
  v.hold9=h=>{try{h?yt?.pauseVideo():yt?.playVideo()}catch{}};v.ear9=o=>{try{if(o){yt.unMute();yt.setVolume(volN())}else yt.mute()}catch{}};
  const api=()=>new Promise(res=>{if(window.YT?.Player)return res();const w=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{w?.();res()};if(!document.querySelector('script[src*="iframe_api"]')){const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}});
  api().then(()=>{if(!live())return;yt=new YT.Player(hole,{host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:SRC.id,playerVars:{autoplay:1,playsinline:1,rel:0,fs:0,mute:1,start:SRC.from,origin:location.origin},events:{onReady:()=>{if(!live())return;ok=true;if(parked&&ext===v)return;try{yt.seekTo(SRC.from,true);yt.playVideo();}catch{}},onStateChange:e=>{if((e.data===1||e.data===3)&&parked&&ext===v){try{yt.mute();yt.pauseVideo()}catch{}return}if(e.data===1){src.classList.add('on');if(!open){try{yt.pauseVideo();yt.seekTo(SRC.from,true)}catch{}}/* 링크 칸이 덮은 동안에는 틀지 않는다 */else if(!go)begin()}},onError:()=>{ok=false;begin()}}})});
  let t0=0;
  const tick=now=>{if(!live())return;const t=v.currentTime,lt=(now-t0)/1000;link.textContent=L;pt.textContent=L.slice(0,Math.max(0,Math.floor((lt-.25)*24)));pb.classList.toggle('hit',lt>1.95&&lt<2.35);
   if(go&&ok&&!paused&&state()===1&&now-last>220){last=now;let y=ytNow();if(y>=SRC.len-.06&&t>SRC.len-1.2&&t<SRC.len+1.5&&!lap){lap=1;try{yt.seekTo(SRC.from,true)}catch{}y=0}const want=y+(lap&&y<SRC.len-.5||lap&&t>SRC.len+1.5?SRC.len:0),d=want-t;if(y>=0&&y<SRC.len+.3&&want<DANCE2-.1){if(Math.abs(d)>.32){v.currentTime=want;v.playbackRate=1}else v.playbackRate=Math.max(.9,Math.min(1.1,1+d*.6))}}
   const w=DANCE_SAY2.filter(q=>q[0]<=t).length-1;caps.forEach((c,i)=>c.classList.toggle('on',i===w));if(w!==was){if(!v.paused)w===caps.length-1?chime():pop(w*2);was=w}const q9=pt.textContent.length;if(q9!==typed){if(!paused&&q9>typed)tap9();typed=q9}for(const [n,s9] of BEEP2.entries())if(t>=s9&&t<s9+.12&&beeped!==n){beeped=n;if(!v.paused)pop(n)}
   requestAnimationFrame(tick)};
  return Object.assign(()=>{if(shown||!v.isConnected)return;shown=true;ext=v;beeped=-1;stage.classList.add('dn2');pre.hidden=false;t0=performance.now();requestAnimationFrame(tick);const reveal=()=>{if(!live())return;if(paused||parked)return setTimeout(reveal,150);open=true;pre.remove();left.classList.remove('soon');v.classList.remove('soon');
   if(ok){try{yt.seekTo(SRC.from,true);if(loud())v.ear9(true);yt.playVideo()}catch{}setTimeout(()=>{if(live()&&state()===1)begin()},60)}setTimeout(()=>{if(live()&&!parked&&!paused&&loud()&&ok&&state()!==1){v.ear9(false);try{yt.playVideo()}catch{}}},2200);setTimeout(begin,4200)};setTimeout(reveal,PRE*1000)},{v})}
 function run(ms){clearTimeout(timer);clearTimeout(warmT);warmT=setTimeout(heat,Math.max(1500,ms-11000));ends=Date.now()+ms;timer=setTimeout(()=>{if(!on)return;const more=hold-Date.now();if(more>0){run(Math.min(more,25000));return}go(at+1)},ms)}
 let soon9=0;      // 다음 장면을 미리 알려, 그 장면의 영상을 준비해 두게 한다
 function count(ms){const c=chips[at].lastChild;c.getAnimations().forEach(a=>a.cancel());rail=c.animate([{width:'0%'},{width:'100%'}],{duration:ms,fill:'forwards'});if(paused){ends=Date.now()+ms;left=ms;rail.pause();tell(true)}else run(ms);clearTimeout(soon9);if(!solo&&inner)soon9=setTimeout(()=>{if(on)frame?.contentWindow?.postMessage({tour:'soon',k:SHOW[(at+1)%SHOW.length][0]},location.origin)},Math.min(4200,ms*.45))}
 function go(i){
  poke?.remove();poke=null;sound9=readLocal('tourSound')!=='0';vol9.value=volN();at=(i+SHOW.length)%SHOW.length;++mark;if(paused){paused=false;face();tell(false)}ends=0;const [k,t,s,ms,url]=SHOW[at];name.textContent=t;say.textContent=s;hear();sing();chips.forEach((b,n)=>{b.setAttribute('aria-pressed',n===at);if(n!==at)b.lastChild.getAnimations().forEach(a=>a.cancel())});
  if(!solo){const b=chips[at];if(tabs.scrollWidth>tabs.clientWidth+4)tabs.scrollTo({left:b.offsetLeft-tabs.clientWidth/2+b.offsetWidth/2,behavior:'smooth'})}
  clearTimeout(timer);clearTimeout(late);box.dataset.k=k;box.classList.toggle('far',!!url);if(inner)open();
  if(url){frame?.contentWindow?.postMessage({tour:'rest'},location.origin);box.classList.remove('live');box.classList.add('wait');other(url);late=setTimeout(()=>{if(on)go(at+1)},FAST);return}
  shut();
  box.classList.add('wait');send();late=setTimeout(()=>{if(on&&ready)go(at+1)},ready?FAST:20000)
 }
 addEventListener('message',e=>{if(e.origin!==location.origin||!e.data?.tour||!(frame&&e.source===frame.contentWindow||ext&&e.source===ext.contentWindow))return;const d=e.data;
  if(d.tour==='ready'){ready=true;if(on)send()}
  else if(d.tour==='voice'){sound9=!!d.on;storeLocal('tourSound',sound9?'1':'0');if(d.vol>0){storeLocal('tourVol',String(Math.round(d.vol)));vol9.value=d.vol}hear();sing()}
  else if(d.tour==='on'&&d.scene===SHOW[at][0]){clearTimeout(late);box.classList.add('live');box.classList.remove('wait');if(on)count(SHOW[at][3])}
  else if(d.tour==='skip'&&!SHOW[at][4]===(e.source===frame?.contentWindow)&&!(warm&&e.source===warm.f.contentWindow))go(at+1);
  else if(d.tour==='next'&&ext&&e.source===ext.contentWindow){if(solo)run(d.ms||7000);else go(at+1)}
  else if(d.tour==='open'&&/^\/v51\/vip\//.test(d.url)){try{sessionStorage.setItem('lt72.doorAt','vip');sessionStorage.setItem('lt72.vipFrom',location.pathname+location.search)}catch{}location.assign(d.url)}
  else if(d.tour==='share'&&/^[\w-]{11}$/.test(d.v)){pause(true);const t=Math.max(0,Math.floor(+d.t||0));void Share.link({url:location.origin+'/v51/vip/?v='+d.v+'&t='+t,name:String(d.title||''),draw:()=>cover9(d.v,String(d.title||'')),say:[String(d.say||'')]})}
  else if(d.tour==='touch'){wake9();hold=Date.now()+(ext?6e5:25000)}});
 const play=()=>{if(on||!asked||!seen||!free())return;on=true;go(at)},rest=()=>{if(!on)return;on=false;sing();if(paused){paused=false;face()}clearTimeout(timer);clearTimeout(late);cool();park();frame?.contentWindow?.postMessage({tour:'rest'},location.origin)};
 let poke=null;if(calm){name.textContent=SHOW[0][1];say.textContent=SHOW[0][2];hear();chips.forEach((b,n)=>b.setAttribute('aria-pressed',n===0));stop.innerHTML=RUN;stop.title=DW('go');stop.setAttribute('aria-label',stop.title);poke=LT.button('tourPoke','',()=>stop.click(),DW('go'));poke.innerHTML=RUN;stage.append(poke)}
 // 폰에서 시연을 보는 동안 위아래 메뉴와 구석 친구가 비켜 준다. 더 내리거나 올리면 다시 나온다
 const bars=v=>{const R=document.documentElement;if(v&&innerWidth<=760){R.dataset.show=SHOW[0][0]}else if(R.dataset.show===SHOW[0][0])delete R.dataset.show};
 new IntersectionObserver(l=>{const e=l.at(-1);seen=e.intersectionRatio>=.6;bars(seen&&!!free());seen?play():rest()},{threshold:[0,.6]}).observe(stage);
 // 폰: 멀리 지나가면 안에서 돌던 화면을 치운다(폰이 느려지는 까닭). 가까워지면 다시 불러 둔다
 if(inner&&matchMedia('(pointer:coarse) and (max-width:760px)').matches)new IntersectionObserver(l=>{const e=l.at(-1);if(e.isIntersecting)open();else if(frame&&!on){shut();frame.remove();frame=null;ready=false;box.classList.remove('live')}},{rootMargin:'2400px'}).observe(stage);
 // 가까워지면 미리 불러 둔다(닿았을 때 빈 칸으로 기다리지 않게)
 if(inner)new IntersectionObserver((l,o)=>{if(l.some(e=>e.isIntersecting)){o.disconnect();open()}},{rootMargin:'1500px'}).observe(stage);
 return {play,rest(){bars(false);rest()},drop(){bars(false);rest();shut();frame?.remove();frame=null;ready=false;box.classList.remove('live')},go,get at(){return SHOW[at][0]}}
}
