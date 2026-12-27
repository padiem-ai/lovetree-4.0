// [체험] 화면(디자인 11판 near.js). 주소는 /v51/play?c=cam. 놀이는 캐릭터, 체험은 진짜 무대와 선만 있고, 들어오면 공연장처럼 불이 꺼진다.
//   다가가기: 사진이 서 있다가 펼쳐진 자리에서 공식 재생기가 튼다. 자리를 바꿔도 같은 노래 초에서 이어진다. 누르면 그 자리(/v51/vip/)로 들어간다.
//     재생기는 둘을 번갈아 쓴다. 위에 아무것도 덮지 않고, 새 자리가 움직이기 시작하면 앞 자리를 끈다. 200px 보다 작으면 틀지 않는다.
//   따라 하기: 우리 무대가 들어 있는 예시 춤으로 돈다(/v51/dance/demo.js). 이해하기는 아직 없어 두지 않는다.
import {STAGES} from './near-data.js';
import {NW} from './near-words.js';
import {sheet} from '/v5/limone/shapes.js';
document.adoptedStyleSheets=[...document.adoptedStyleSheets,await sheet('/v51/limone/near.css')];
const {el,button}=LT,saver=()=>!!navigator.connection?.saveData,still=()=>matchMedia('(prefers-reduced-motion:reduce)').matches||saver(),narrow=()=>innerWidth<=760;
const from=()=>{try{sessionStorage.setItem('lt72.vipFrom','/v51/play?c=cam')}catch{}};
const seat=(v,inside)=>{from();location.assign('/v51/vip/'+(v?'?v='+v+(inside?'&hall=1':''):'?list=1'))},dance=()=>{from();location.assign('/v51/dance/')};
// 큰 사진이 없는 영상은 위아래 검은 띠가 없는 중간 크기로
const photo=(img,v)=>{const low='https://i.ytimg.com/vi/'+v+'/mqdefault.jpg';img.alt='';img.decoding='async';img.onload=()=>{if(img.naturalWidth<200&&img.src!==low)img.src=low;else img.classList.add('in')};img.onerror=()=>{if(img.src!==low)img.src=low};img.src='https://i.ytimg.com/vi/'+v+'/maxresdefault.jpg'};
let ytP=null;const api=()=>ytP||(ytP=new Promise(ok=>{if(window.YT?.Player)return ok();const was=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{was?.();ok()};if(!document.querySelector('script[src*="iframe_api"]')){const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}}));
// 처음 보이는 공연: 한 노래를 여러 카메라로 담은 것 가운데 하나
const FROM=38,SPAN=80,many=STAGES.map((x,i)=>x[4]?i:-1).filter(i=>i>=0);let start=many[Math.floor(Math.random()*many.length)]??0,sound=readLocal('nearQuiet')!=='1',live=0;      // 처음부터 소리로. 끄면 기억한다
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function hall(){
 const L=STAGES,s=el('section','nr'),row=el('div','nrRow'),foot=el('footer','nrFoot'),name=el('div','nrName'),act=el('div','nrAct'),line=el('i','nrLine'),num=el('span','nrNum'),me=++live;
 let on=0,list=[],panels=[],touched=still(),cam=[],front=null,ask=0,base=null,turnAt=0,want=0,touchAt=0;
 const now=()=>base===null?0:(performance.now()-base)/1000;      // 공연이 흐른 시간. 자리를 바꿔도 멈추지 않는다
 const song=()=>FROM+now()%SPAN;
 // 자리 잡기: 펼친 자리는 영상 모양대로, 나머지는 남은 폭을 똑같이 나눈다
 const lay=()=>{const W=row.clientWidth,n=panels.length,ph=narrow(),g=ph?5:8,cap=36;if(!W||!n)return;let H,A;
   if(ph){const big=list[on][4]?Math.min(innerHeight*.46,420):W*9/16,st=n>1?Math.max(96,innerHeight*.13):0,w=(W-g*(n-2))/Math.max(1,n-1);row.style.height=big+(st?st+g+cap+cap:cap)+'px';let j=0;panels.forEach((p,i)=>{const o=i===on,x=o?0:(w+g)*j++;p.style.cssText='left:'+x+'px;top:'+(o?0:big+cap)+'px;width:'+(o?W:w)+'px;height:'+((o?big:st)+cap)+'px'});A={x:0,y:0,w:W,h:big}}
   else{H=Math.max(356,Math.min(560,innerHeight*.49));const v=list[on][4],aw=n===1?W:Math.min(v?Math.max(210,H*9/16):H*16/9,W-(n-1)*(46+g)),w=(W-aw-g*(n-1))/Math.max(1,n-1);row.style.height=H+cap+'px';let x=0;panels.forEach((p,i)=>{const o=i===on,pw=o?aw:w;p.style.cssText='left:'+x+'px;top:0;width:'+pw+'px;height:'+(H+cap)+'px';if(o)A={x,y:0,w:aw,h:H};x+=pw+g})}
   return A};
 const put=(c,A)=>{if(A)c.box.style.cssText='left:'+A.x+'px;top:'+A.y+'px;width:'+A.w+'px;height:'+A.h+'px'};
 const camera=i=>{if(cam[i])return cam[i];const box=el('div','nrLive'),hole=el('div','');box.append(hole);row.append(box);const c=cam[i]={box,ok:false};c.up=api().then(()=>new Promise(ok=>{c.p=new YT.Player(hole,{width:'100%',height:'100%',playerVars:{controls:0,playsinline:1,rel:0,mute:1,fs:0,disablekb:1,iv_load_policy:3,origin:location.origin},events:{onReady:()=>{c.ok=true;ok()}}})}));return c};
 const show=()=>me===live&&s.isConnected&&!document.hidden&&s.getClientRects().length&&!document.querySelector('dialog[open]');
 // 다음 자리를 뒤에서 미리 튼다: 같은 노래 초로 맞추고, 재생기의 제목과 단추가 사라질 때까지(2.6초) 기다렸다가 내놓는다
 const prep=async i=>{const A=lay(),my=++ask,[,v,,off]=list[i];if(still()||!A||A.w<200||A.h<200)return;const c=camera(front===cam[0]?1:0);c.box.classList.remove('on');c.i=i;c.ripe=false;await c.up;if(my!==ask||!show())return;
   const at=()=>Math.max(0,song()+off);put(c,A);try{c.p.mute();c.p.loadVideoById({videoId:v,startSeconds:at()+.4})}catch{return}
   const t0=performance.now();let ran=0,fixed=0;(function look(){if(my!==ask)return;let st=-1,t=0;try{st=c.p.getPlayerState();t=c.p.getCurrentTime()}catch{}
     if(st===1){ran=ran||performance.now();if(base===null)base=performance.now()-(t-off-FROM)*1000;
       if(fixed<2&&Math.abs(t-at())>.3){fixed++;try{c.p.seekTo(at()+.2,true)}catch{}return setTimeout(look,300)}
       if(performance.now()-ran>2600){c.ripe=true;if(i===on||!touched)cut(c);return}}
     if(performance.now()-t0<12000)setTimeout(look,120)})()};
 const cut=c=>{const old=front;if(c.i!==on)turn(c.i);
   setTimeout(()=>{put(c,lay());c.box.classList.add('on');front=c;turnAt=performance.now();if(old&&old!==c){old.box.classList.remove('on');setTimeout(()=>{if(front!==old)try{old.p.pauseVideo()}catch{}},400)}if(sound&&(navigator.userActivation?.hasBeenActive??true))try{old&&old!==c&&old.p.mute();c.p.unMute();c.p.setVolume(100)}catch{}},0)};
 const turn=i=>{on=i;panels.forEach((p,j)=>p.classList.toggle('on',j===i));lay();front?.box.classList.remove('on')};
 const open=(i,soon)=>{if(i===on)return;turn(i);turnAt=performance.now();clearTimeout(want);want=setTimeout(()=>prep(i),soon?60:320)};
 const paint=()=>{const [who,what,l,,one9]=L[start];list=l;const sub=el('span','',what);sub.append(el('i','nrMood',' · '+NW(one9?'one':'same')));name.replaceChildren(el('b','',who),sub);num.textContent=(start+1)+' / '+L.length;ask++;base=null;on=0;cam.forEach(c=>{c.box.classList.remove('on');try{c.p.pauseVideo()}catch{}});front=null;
   panels.forEach(p=>p.remove());panels=l.map(([n,v,f],i)=>{const p=button('nrP','',e=>{touchAt=performance.now();if(i!==on)return touched=true,open(i,true);seat(v)}),fr=el('span','nrF'),img=el('img');photo(img,v);fr.style.setProperty('--f',f/100);fr.append(img);p.append(fr,el('span','nrN',n));p.ariaLabel=NW('seat',{who,n});p.onpointermove=e=>{if(e.pointerType!=='mouse'||!e.movementX&&!e.movementY)return;touchAt=performance.now();if(i!==on){touched=true;open(i)}};return p});row.prepend(...panels);panels[0].classList.add('on');lay();clearTimeout(want);turnAt=performance.now();want=setTimeout(()=>prep(0),500)};
 const step=d=>{start=(start+d+L.length)%L.length;touched=still();paint()},ar=(t,d,say)=>{const b=button('nrArrow',t,()=>step(d));b.ariaLabel=say;return b};
 const snd=button('nrMore nrSnd','',()=>{sound=!sound;storeLocal('nearQuiet',sound?'0':'1');hear();try{const p=front?.p;if(p)sound?(p.unMute(),p.setVolume(100)):p.mute()}catch{}}),hear=()=>{snd.textContent=NW(sound?'hush':'loud');snd.setAttribute('aria-pressed',sound)};hear();if(still())snd.hidden=true;
 act.append(ar('‹',-1,NW('prev')),num,ar('›',1,NW('next')),snd,button('nrMore',NW('all'),()=>seat('')),button('nrGo',NW('go'),()=>seat(list[on][1],true)));
 const time=el('time','nrTime');line.append(el('i',''));foot.append(line,time,name,act);s.append(row,foot);paint();
 new ResizeObserver(()=>{const A=lay();if(A&&front)put(front,A)}).observe(row);
 const id=setInterval(()=>{if(me!==live||s.dataset.up&&!s.isConnected){clearInterval(id);cam.forEach(c=>{try{c.p.destroy()}catch{}});return}if(!s.isConnected)return;s.dataset.up='1';
   if(!show()){if(front){ask++;try{front.p.pauseVideo()}catch{}front.box.classList.remove('on');front=null;base=null}return}
   if(!front&&!still()&&performance.now()-turnAt>13500){turnAt=performance.now();prep(on)}
   const on1=front&&base!==null;time.textContent=on1?clock(song()):'';line.firstChild.style.transform='scaleX('+(on1?now()%SPAN/SPAN:0)+')';
   if(on1&&now()>=SPAN){base+=SPAN*1000;try{front.p.seekTo(FROM+list[front.i][3],true)}catch{}}
   if(touched&&!still()&&performance.now()-touchAt>20000){touched=false;turnAt=performance.now()}
   // 손대지 않으면 방송 감독처럼 자리를 바꿔 준다. 노래는 이어진다
   if(!touched&&front?.i===on&&panels.length>1&&performance.now()-turnAt>4200){turnAt=performance.now()+9000;prep((on+1)%panels.length)}},200);
 return s
}
// ---------- 따라 하기 ----------
function lines(){
 live++;const s=el('section','nr'),stage=button('nrStage','',dance,NW('danceIn')),foot=el('footer','nrFoot'),name=el('div','nrName'),act=el('div','nrAct');
 // 무대는 작은 창에서 돈다. 움직임 줄이기 · 데이터 절약에서는 받지 않는다
 if(!still()){const show=el('iframe','');show.title=NW('t1');show.tabIndex=-1;show.src='/v51/dance/?tour=1';stage.append(show);
  let on=true;const tell=v=>show.contentWindow?.postMessage({tour:'hold',on:v},location.origin);
  const eye=setInterval(()=>{if(!stage.isConnected){clearInterval(eye);return}const v=!document.hidden&&stage.getClientRects().length>0&&!document.querySelector('dialog[open]');if(v!==on){on=v;tell(!v)}},400);
  const again=e=>{if(!stage.isConnected){removeEventListener('message',again);return}if(e.source===show.contentWindow&&e.origin===location.origin&&e.data?.tour==='skip')show.remove()};addEventListener('message',again)}
 name.append(el('b','',NW('dance')),el('span','',NW('danceSay')));act.append(button('nrGo',NW('danceGo'),dance));foot.append(el('i','nrLine'),name,act);s.append(stage,foot);return s
}
const PARTS=[hall,lines],page=document.getElementById('plays');
// 공연장처럼 불을 끈다. 나가면 원래 밝기로. 해 단추로 밝게 바꾸면 그대로 둔다
let dim=false;const lamp=()=>{const inside=page.classList.contains('camOn')&&!page.hidden;if(inside===dim)return;dim=inside;document.documentElement.dataset.theme=inside?'dark':readLocal('theme')||'dark'};
new MutationObserver(lamp).observe(page,{attributes:true,attributeFilter:['class','hidden']});
export function mount(body){
 const w=el('div','near'),head=el('header','nrHead'),tabs=el('nav','nrTabs'),say=el('p',''),host=el('div','');
 const turn=i=>{storeLocal('near',String(i));[...tabs.children].forEach((b,k)=>b.setAttribute('aria-pressed',String(k===i)));say.textContent=NW('s'+i);host.replaceChildren(PARTS[i]())};
 tabs.ariaLabel=NW('tabs');tabs.append(...PARTS.map((_,i)=>button('',NW('t'+i),()=>turn(i))));head.append(tabs,say);w.append(head,host);body.replaceChildren(w);turn(+readLocal('near')===1?1:0);lamp()
}
