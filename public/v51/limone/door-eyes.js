// 대문의 이해하기 시연(디자인 11판 limone/eyes.js): 그 사람의 눈으로 이어 본다. 한 장면에 두 눈이 있으면 나란히.
//   공식 재생기를 그대로 쓴다. 지금 것을 보는 동안 다음 것을 소리 없이 먼저 돌려 멈춰 두고, 정말 돌고 있을 때만 바꾼다. 재생기 위에는 아무것도 얹지 않고 200px 아래로 줄이지 않는다.
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x)n.textContent=x;return n};
// [갈래, 무슨 장면, 보여 줄 시간(초), [[누구의 눈, 영상, 시작, 세로 영상이면 1]]]
const REEL=[
 ['축구','손흥민 번리전 70m 골',9.6,[['손흥민의 눈','LT4WXFbkylg',3.6,1],['막던 수비수의 눈','A2HbIhRBcoA',3.6,1]]],
 ['농구','7차전, 우승을 지킨 블록',4.4,[['르브론의 눈','PU6n09mpJQA',0,1],['쫓기던 이궈달라의 눈','J_hgZJ-yN0Q',0,1]]],
 ['복싱','링 위, 바로 앞의 상대',7,[['복서의 눈','pZOl8xMwWXY',10,0]]],
 ['F1','시속 300km, 헬멧 안에서',7,[['드라이버의 눈','kfwE65kJLdI',47,0]]],
 ['자전거','계단 골목을 그대로 내려간다',7,[['라이더의 눈','iWWUSiERE2I',26,0]]],
 ['오토바이','앞사람을 따라잡는 마지막 바퀴',7,[['레이서의 눈','lDhYQFUsV8M',104,0]]],
 ['무에타이','1라운드, 발차기가 날아온다',7,[['선수의 눈','bMO1Vy8HWG0',16,0]]],
 ['농구','7차전, 우승을 만든 3점',5.2,[['카이리의 눈','89OkP-rsVaA',0,1],['막던 커리의 눈','FNGO1SzaX9I',0,1]]]];
const PHONE=()=>innerWidth<=760;
export const CSS=`.eyeReel{position:absolute;inset:0;z-index:2;background:#0d0c12;color:#fff;overflow:hidden}
.erCell[hidden]{display:none!important}.erSet{position:absolute;inset:0;display:grid;grid-template-rows:auto minmax(0,1fr);gap:clamp(8px,1.4vh,14px);padding:clamp(12px,2vh,20px) 20px;opacity:0;pointer-events:none}.erSet.on{opacity:1;pointer-events:auto}
.erHead{display:flex;align-items:center;justify-content:center;gap:12px;white-space:nowrap;letter-spacing:-.05em}.erHead b{padding:5px 15px 7px;border-radius:20px;background:var(--lemon,#ffe04d);color:#1c1a10;font-size:clamp(17px,1.500vw,21px);font-weight:840}.erHead span{font-size:clamp(17px,1.700vw,24px);font-weight:760;overflow:hidden;text-overflow:ellipsis}
.erRow{display:flex;justify-content:center;gap:clamp(14px,3vw,44px);min-height:0;container-type:size}.erCell{display:grid;grid-template-rows:auto minmax(0,1fr);gap:8px;justify-items:center;height:100%;min-width:0}.erCell p{margin:0;font-size:clamp(18px,1.700vw,24px);font-weight:830;letter-spacing:-.05em;white-space:nowrap}
.erBox{position:relative;height:100%;width:min(100cqw,calc((100cqh - 38px)*1.7778));min-width:200px;min-height:200px;border-radius:16px;overflow:hidden;background:#000;margin:auto 0}.erCell.tall .erBox{width:max(200px,calc((100cqh - 38px)*.5625))}
.tour.far .tourStage .eyeReel .erBox iframe,.erBox>div{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;border:0;opacity:1!important}
@media(min-width:761px){.erSet{grid-template:minmax(0,1fr)/minmax(150px,21%) minmax(0,1fr);gap:20px;padding:16px 22px 18px 34px}.erHead{flex-direction:column;align-items:flex-start;white-space:normal}.erHead b{font-size:clamp(18px,1.700vw,24px)}.erHead span{font-size:clamp(20px,2.100vw,30px);line-height:1.32;text-wrap:balance;word-break:keep-all}}
@media(max-width:760px){.erSet{padding:10px}.erHead{gap:8px}.erHead b{font-size:16px;padding:4px 12px 5px}.erHead span{font-size:16px}.erCell p{font-size:18px}.erCell:not(.tall) .erBox{height:max(200px,calc(100cqw*.5625))}}`;
export const look=new CSSStyleSheet();look.replaceSync(CSS);
const api=()=>new Promise(res=>{if(window.YT?.Player)return res();const w=window.onYouTubeIframeAPIReady;window.onYouTubeIframeAPIReady=()=>{w?.();res()};if(!document.querySelector('script[src*="iframe_api"]')){const s=document.createElement('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}});
// loud: 지금 소리를 내도 되는가. onlive: 첫 장면이 정말 돌기 시작했을 때
//   화면 두 벌을 번갈아 쓴다. 다 쓴 재생기를 없애면 유튜브가 옆 재생기까지 처음부터 다시 받는다. 그래서 없애지 않고 다음 영상을 그 자리에 싣는다
export function eyes(loud,vol,onlive){
 const list=PHONE()?REEL.flatMap(([k,t,s,p])=>p.map(q=>[k,t,s,[q]])):REEL,N=list.length,root=el('div','eyeReel');let cur=null,next=null,dead=false,held=false,shown=0,tm=0,live=false;
 const st=p=>{try{return p.getPlayerState()}catch{return -9}},at=p=>{try{return p.getCurrentTime()}catch{return 0}},vid=p=>{try{return p.getVideoData().video_id}catch{return ''}};
 const each=(s,f)=>s&&s.item&&s.item[3].forEach((q,i)=>{const c=s.cells[i];if(c?.ok)try{f(c.p,q,i,c)}catch{}});
 const sets=[0,1].map(()=>{const set=el('div','erSet'),head=el('div','erHead'),row=el('div','erRow'),b=el('b',''),t=el('span','');head.append(b,t);set.append(head,row);root.append(set);return {set,b,t,row,cells:[],item:null,n:-1,bad:false,born:0,at:0}}),other=()=>cur===sets[0]?sets[1]:sets[0];
 // 소리는 앞의 눈 하나만. 소리 없이 튼 것을 나중에 켜면 다시 받으므로, 소리를 낼 것은 처음부터 크기 0으로 튼다
 const quiet=(p,i)=>{if(i===0&&loud()){p.unMute();p.setVolume(0)}else p.mute()},voice=s=>each(s,(p,q,i)=>{if(i===0&&loud()){p.unMute();p.setVolume(vol())}else if(!p.isMuted())p.mute()});
 function load(s,n){
  const item=list[n];Object.assign(s,{n,item,bad:false,born:performance.now(),at:0});s.b.textContent=item[0];s.t.textContent=item[1];
  item[3].forEach(([who,id,from,tall],i)=>{let c=s.cells[i];
   if(!c){c=s.cells[i]={box:el('div','erCell'),name:el('p',''),ok:false,got:false};const b=el('div','erBox'),h=el('div','');b.append(h);c.box.append(c.name,b);s.row.append(c.box);const snd=i===0&&loud();
    c.p=new YT.Player(h,{width:'100%',height:'100%',videoId:id,host:'https://www.youtube-nocookie.com',playerVars:{autoplay:0,mute:snd?0:1,controls:0,playsinline:1,rel:0,fs:0,start:Math.floor(from),origin:location.origin},events:{onReady:()=>{if(dead)return;c.ok=true;try{quiet(c.p,i);if(vid(c.p)!==c.id&&c.id!==id)c.p.loadVideoById({videoId:c.id,startSeconds:c.from});else if(!held)c.p.playVideo()}catch{}},onError:()=>{if(!dead)s.bad=true}}})}
   else if(c.ok)try{quiet(c.p,i);c.p.loadVideoById({videoId:id,startSeconds:from})}catch{s.bad=true}
   Object.assign(c,{id,from,got:false});c.name.textContent=who;c.box.className='erCell'+(tall?' tall':'');c.box.hidden=false});
  s.cells.forEach((c,i)=>{if(i>=item[3].length)c.box.hidden=true});return s
 }
 const ready=s=>!!s&&!s.bad&&s.item[3].every((q,i)=>s.cells[i].got);
 function swap(){const old=cur;cur=next;next=null;each(cur,p=>p.playVideo());voice(cur);cur.set.classList.add('on');old?.set.classList.remove('on');each(old,p=>p.pauseVideo());shown=performance.now();if(!live){live=true;onlive?.()}
  setTimeout(()=>{if(!dead&&!next)next=load(other(),(cur.n+1)%N)},350)}
 function tick(){if(dead)return;tm=setTimeout(tick,120);if(held){shown+=120;return}
  if(next?.bad)return void load(next,(next.n+1)%N);
  // 첫 장면이 정말 나오면 거기서 멈춰 두고 뒤를 마저 받게 한다. 되감기(seekTo)는 받아 둔 것을 버려서 쓰지 않는다
  each(next,(p,q,i,c)=>{if(!c.got&&st(p)===1&&(vid(p)||c.id)===c.id&&at(p)>q[2]-.6&&at(p)<q[2]+4&&at(p)>.03){c.got=true;next.at||=performance.now();p.pauseVideo()}});
  if(cur&&performance.now()-shown<cur.item[2]*1000)return;
  if(ready(next)&&performance.now()-next.at>(cur?700:300))return swap();
  if(cur&&next&&!ready(next)&&performance.now()-next.born>16000)load(next,(next.n+1)%N)
 }
 api().then(()=>{if(dead)return;next=load(sets[0],0);tick()});
 root.pause=()=>{held=true;each(cur,p=>p.pauseVideo());each(next,p=>p.pauseVideo())};root.play=()=>{held=false;each(cur,p=>p.playVideo());each(next,(p,q,i,c)=>{if(!c.got)p.playVideo()});return Promise.resolve()};
 root.ear9=()=>{voice(cur);each(next,(p,q,i)=>quiet(p,i))};
 root.step=d=>{if(!cur){return}const n=(cur.n+d+N)%N;if(!next||next.n!==n)next=load(other(),n);shown=-1e9;held=false};
 root.over=()=>{dead=true;clearTimeout(tm);for(const s of sets)for(const c of s.cells)try{c.p.pauseVideo()}catch{}};Object.defineProperty(root,'now',{get:()=>cur&&{n:cur.n,who:cur.item[3].map(x=>x[0]),t:cur.item[3].map((q,i)=>at(cur.cells[i].p)),s:cur.item[3].map((q,i)=>st(cur.cells[i].p)),next:next&&next.item[3].map((q,i)=>st(next.cells[i].p))}});
 return root
}
