'use strict';
// 재생기 하나: 이 사이트의 감상은 모두 이것으로 튼다. play(순간) 을 부르면 그 자리에서 튼다.
// start 에서 시작해 end 에서 멈춘다. start 는 담을 때 이미 4초 당긴 값이라 여기서 다시 빼지 않는다.
// end 가 0 인 통째로는 영상이 끝날 때까지 튼다.
// quiet() 이 참이면 소리 없이 시작한다. 소리는 쓰는 사람이 켠다(sound).
const playerKindOf=m=>m?.kind||'youtube';
const playerSafeHttp=u=>typeof u==='string'&&/^https?:\/\//i.test(u)?u:'';
const playerSafeSrc=u=>typeof u==='string'&&(/^https?:\/\//i.test(u)||u.startsWith('/api/media/'))?u:'';
const PLAYER_ICON={video:'<path d="M9 7l8 5-8 5Z"/>',photo:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M5 17l5-4 3 2 3-3 3 3"/>',link:'<path d="M9 15l6-6M10 8h6v6"/>',tiktok:'<path d="M9 15l6-6M10 8h6v6"/>',vimeo:'<path d="M9 15l6-6M10 8h6v6"/>',text:'<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/>'};
const playerPlaceholder=kind=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f4efe6"/><g transform="translate(136 66)" fill="none" stroke="#8a7566" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'+(PLAYER_ICON[kind]||PLAYER_ICON.text)+'</g></svg>');
function playerStaticNode(m,kind){
 const box=document.createElement('div');box.className='ltMediaView ltMedia-'+kind;
 const poster=src=>{const i=document.createElement('img');i.className='ltMediaPoster';i.alt='';i.draggable=false;i.src=src||playerPlaceholder(kind);i.dataset.fb=playerPlaceholder(kind);i.onerror=()=>{i.onerror=null;i.src=i.dataset.fb};return i};
 const title=String(m.videoTitle||m.note||'').trim();
 if(kind==='photo'){box.append(poster(playerSafeSrc(m.url)));return box}
 if(kind==='video'){box.append(poster(playerSafeHttp(m.poster)));const p=document.createElement('p');p.textContent=title||(typeof T==='function'?T('video'):'영상');box.append(p);return box}
 if(kind==='link'||kind==='tiktok'||kind==='vimeo'){
  box.append(poster(playerSafeHttp(m.poster)));
  if(title){const b=document.createElement('p');b.className='ltMediaTitle';b.textContent=title;box.append(b)}
  const href=playerSafeHttp(m.openUrl);if(href){const a=document.createElement('a');a.className='ltMediaOpen';a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=(typeof T==='function'?T('openOriginalSite'):'원본 사이트에서 보기')+(m.site?' · '+m.site:'');box.append(a)}
  return box
 }
 box.append(poster(playerPlaceholder('text')));
 if(title){const b=document.createElement('p');b.className='ltMediaTitle';b.textContent=title;box.append(b)}
 if(m.note&&m.note!==title){const p=document.createElement('p');p.className='ltMediaNote';p.textContent=m.note;box.append(p)}
 return box
}
// #3181 미리 준비한 재생기 하나. 누르기 전에는 소리도 재생도 없이 영상만 걸어 두고, 누르면 그 틀을 살린 채 자리로 옮겨 쓴다(moveBefore).
// 화면 밖의 제 칸(480×270)에 두어 그 위에 무엇도 얹히지 않는다. 옮기기를 모르는 브라우저에서는 준비하지 않고, 누를 때 예전처럼 새로 만든다.
const playerOptions=(m,quiet,events)=>({host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:m.id,
  playerVars:{origin:location.origin,playsinline:1,controls:1,rel:0,start:Math.floor(m.start),mute:quiet?1:0},events});
const HotPlayer=(()=>{
 let hot=null,room=null;
 const can=()=>typeof Element==='function'&&typeof Element.prototype.moveBefore==='function';
 const same=(m,quiet)=>!!hot&&hot.id===m.id&&hot.start===Math.floor(m.start)&&hot.quiet===!!quiet;
 const scrap=h=>{h.to=null;try{h.player?.destroy?.()}catch{}h.seat.remove()};
 function cool(){const h=hot;hot=null;if(h)scrap(h)}
 async function warm(m,quiet=false){
   if(!m||!can()||playerKindOf(m)!=='youtube'||!m.id){cool();return false}
   if(same(m,quiet))return true;
   cool();
   if(!room){
     const box=document.createElement('div');box.id='ltWarm';room=box.attachShadow({mode:'open'});
     room.innerHTML='<style>:host{position:fixed;left:-10000px;top:0;width:480px;height:270px;overflow:hidden;visibility:hidden;pointer-events:none}div,iframe{display:block;width:100%;height:100%;border:0}</style>';document.body.append(box)
   }
   const h=hot={id:m.id,start:Math.floor(m.start),quiet:!!quiet,seat:document.createElement('div'),player:null,ready:false,to:null},spot=document.createElement('div');
   h.seat.append(spot);room.append(h.seat);
   await apiReady;if(hot!==h)return false;
   // 막힌 영상이면 거둔다. 누를 때 새로 만들며 까닭을 알린다.
   h.player=new YT.Player(spot,playerOptions(m,quiet,{onReady:()=>{h.ready=true;h.to?.ready()},onStateChange:e=>h.to?.state(e),onError:e=>{if(h.to)h.to.error(e);else if(hot===h)cool()}}));
   return true
 }
 // 틀려는 것과 같은 것이면 자리로 옮겨 내주고, 아니면 거둔다.
 function take(m,quiet,slot,to){
   const h=hot;if(!h)return null;
   if(!same(m,quiet)||!h.player||!slot.isConnected||typeof slot.moveBefore!=='function'){cool();return null}
   hot=null;const f=h.seat.querySelector('iframe');
   try{slot.replaceChildren();slot.moveBefore(f,null)}catch{scrap(h);return null}
   h.seat.remove();h.to=to;return h
 }
 return {warm,cool,take,get id(){return hot?.id||''},get ready(){return !!hot?.ready}}
})();
const makePlayer=(slot,{end,state,tick,fail,quiet=()=>false,focusBack=null,press=null,blocked=null,slow=null,heard=null})=>{
 let engine=null,player=null,ready=false,turn=0,last=0,clip=null,loaded='',since=0,over=false,media=null,mediaKind='',soundBlockedOnce=false;
 // 사람이 유튜브 칸 안에서 소리를 바꾼 것을 알아챈다(heard 를 준 화면에서만). 우리가 만진 뒤 1.2초는 세지 않는다
 let mine=0,heardAt=null,moveV=null,moveAt=0;const marked=()=>{mine=performance.now();heardAt=null;moveV=null};
 // 12판: 이어 보는데 14초가 지나도 안 나오면 넘어간다. 일부러 멈춘 것 · 화면 밖 · 이미 시작한 것은 세지 않는다
 let told=false,held=false;
 const inView=()=>{if(!slot.isConnected)return false;const r=slot.getBoundingClientRect();return r.width>0&&r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth};
 // #3379: 브라우저가 소리 있는 저절로 재생을 막으면 소리 없이 다시 틀고, 화면이 소리 켜는 단추를 보이게 알린다.
 function soundBlocked(){
  if(quiet()||soundBlockedOnce)return; soundBlockedOnce=true; marked();
  try{player?.mute?.()}catch{} try{player?.playVideo?.()}catch{}
  blocked?.(); state?.()
 }
 // #3075: 바깥 출처(유튜브) 재생기는 Tab 순서에서 뺀다. 마우스로 재생기를 눌러 초점이 그 안으로 들어가도
 // 다음 차례에 우리 화면(초점 돌아갈 단추)으로 데려온다 — 바깥 문서 안의 Esc 는 우리가 받을 수 없기 때문이다.
 let frameObs=null,blurBack=null;
 function lockFrames(){
   slot.querySelectorAll('iframe').forEach(f=>{if(f.getAttribute('tabindex')!=='-1')f.setAttribute('tabindex','-1')});
   if(!slot.hasAttribute('tabindex'))slot.setAttribute('tabindex','-1');
 }
 function backToOurUi(){
   const back=typeof focusBack==='function'?focusBack():null;
   if(back&&typeof back.focus==='function'&&back.getClientRects&&back.getClientRects().length){back.focus({preventScroll:true});return}
   slot.focus({preventScroll:true});
 }
 // 그림자 DOM(놀이 창 등) 안에서는 document.activeElement 가 껍데기(#arcade)라, 그림자 안의 진짜 초점까지 내려가 본다.
 function deepActive(){let a=document.activeElement;while(a&&a.shadowRoot&&a.shadowRoot.activeElement)a=a.shadowRoot.activeElement;return a}
 function guardFrames(){
   lockFrames();
   if(!frameObs){frameObs=new MutationObserver(lockFrames);frameObs.observe(slot,{childList:true,subtree:true})}
   if(!blurBack){
     blurBack=()=>{setTimeout(()=>{const f=slot.querySelector('iframe');if(f&&deepActive()===f)backToOurUi()},0)};
     window.addEventListener('blur',blurBack);
   }
 }
 function unguardFrames(){
   if(frameObs){frameObs.disconnect();frameObs=null}
   if(blurBack){window.removeEventListener('blur',blurBack);blurBack=null}
 }
 const now=()=>media?(media.tagName==='VIDEO'?(media.paused?2:1):-1):(ready&&player?player.getPlayerState():-1),playing=()=>media?(media.tagName==='VIDEO'&&!media.paused&&!media.ended):now()===1;
 function clearMedia(){if(media){try{media.onloadedmetadata=media.onended=media.onerror=null;media.pause?.()}catch{}media.remove?.();media=null;mediaKind=''}}
 // 소리 크기: 정해 둔 것이 있을 때만 맞춘다(5.1 의 volume.js 가 makePlayer.level 을 준다).
 function level(){marked();const v=makePlayer.level?.();if(!Number.isFinite(v))return;if(media){if(media.tagName==='VIDEO')media.volume=v/100}else if(ready)player?.setVolume?.(v)}
 function clearPlayer(){try{player?.destroy?.()}catch{}player=null;engine=null;ready=false;loaded=''}
 function load(){
   marked();last=0;over=false;since=performance.now();held=false;told=false;
   if(quiet())player.mute();
   if(loaded===clip.id&&[1,2,3].includes(now())){player.seekTo(clip.start,true);player.playVideo()}
   else{loaded=clip.id;player.loadVideoById({videoId:clip.id,startSeconds:clip.start})}
 }
 // 만들면서 이미 건 영상은 다시 부르지 않고 그 자리에서 튼다. 1.5초가 지나도 움직이지 않으면 처음부터 다시 부른다.
 function begin(m,mark){
   marked();ready=true;loaded=m.id;level();
   if(clip.id!==m.id||Math.floor(clip.start)!==Math.floor(m.start)){load();return}
   last=0;over=false;since=performance.now();held=false;told=false;if(quiet())player.mute();else player.unMute();player.playVideo();
   setTimeout(()=>{if(mark===turn&&ready&&player&&clip===m&&last===0&&[-1,5].includes(now()))load()},1500)
 }
 function drop(){
   ++turn;ready=false;clip=null;loaded='';over=false;
   unguardFrames();clearPlayer();clearMedia();slot.replaceChildren();state?.()
 }
 // #791 꽂아 둔 다른 공식 재생기(makePlayer.engines)로 튼다. 앞의 재생기를 먼저 거두므로 언제나 하나다. 같은 순간을 다시 틀 때만 그 재생기에서 자리를 옮긴다.
 function engage(m,eng){
   HotPlayer.cool();makePlayer.last=me;last=0;over=false;since=performance.now();held=false;told=false;
   if(engine===eng&&ready&&clip?.momentKey===m.momentKey&&player.holds(m)){clip=m;loaded=m.id;if(quiet())player.mute();else player.unMute();player.loadVideoById({startSeconds:m.start});state?.();return}
   const mark=++turn;clearPlayer();clearMedia();unguardFrames();slot.replaceChildren();
   clip=m;engine=eng;guardFrames();
   player=eng.make(slot,m,{quiet:quiet(),press:()=>!!press?.(),blocked(){blocked?.();state?.()},ready(){if(mark!==turn)return;ready=true;loaded=m.id;since=performance.now();lockFrames();level();state?.()},
     state(e){if(mark!==turn)return;state?.();if(e.data===0&&clip&&last>0)finish()},error(code){if(mark===turn)fail?.(code)}});
   state?.()
 }
 async function play(m){
   soundBlockedOnce=false;
   const kind=playerKindOf(m),eng=makePlayer.engines[kind];
   if(eng?.fits(slot,m)){engage(m,eng);return}
   if(kind!=='youtube'){
    const mark=++turn;clip=m;over=false;last=0;since=performance.now();held=false;told=false;HotPlayer.cool();makePlayer.last=me;
    clearPlayer();clearMedia();unguardFrames();slot.replaceChildren();
    if(kind==='video'){
     const v=document.createElement('video');v.className='ltMediaVideo';v.controls=true;v.playsInline=true;v.preload='metadata';v.muted=quiet();v.src=playerSafeSrc(m.url);
     v.onloadedmetadata=()=>{if(mark!==turn)return;const start=Number(m.start)||0;if(start>0&&Number.isFinite(v.duration)&&start<v.duration){try{v.currentTime=start}catch{}}ready=true;state?.();v.play().catch(()=>{})};
     v.onerror=()=>{if(mark!==turn)return;ready=false;const note=document.createElement('div');note.className='ltMediaView ltMedia-text';const p=document.createElement('p');p.className='ltMediaTitle';p.textContent=typeof T==='function'?T('mediaFailed'):'파일을 불러오지 못했어요';note.append(p);media=note;mediaKind='text';slot.replaceChildren(note);state?.();fail?.(kind)};
     v.onended=()=>{if(mark!==turn)return;state?.();if(!over){over=true;end?.()}};
     media=v;mediaKind=kind;level();slot.append(v);state?.();return
    }
    ready=true;mediaKind=kind;const box=playerStaticNode(m,kind);media=box;slot.append(box);state?.();return
   }
   if(media||engine){clearPlayer();clearMedia();clip=null}      // 파일이나 글, 다른 재생기 다음에 유튜브가 오면 재생기를 새로 만든다
   const making=clip&&!ready;makePlayer.last=me;
   clip=m;state?.();
   if(ready){HotPlayer.cool();load();return}
   if(making)return;
   const mark=++turn,to={ready(){if(mark===turn){lockFrames();begin(m,mark)}},
     state(e){if(mark!==turn)return;state?.();if(e.data===0&&clip&&last>0)finish()},
     error(e){if(mark===turn)fail?.(e.data)}};
   const had=HotPlayer.take(m,quiet(),slot,to);
   if(had){player=had.player;guardFrames();if(had.ready)to.ready();return}
   const spot=LT.el('div');slot.replaceChildren(spot);guardFrames();
   await apiReady;if(mark!==turn)return;
   player=new YT.Player(spot,playerOptions(m,quiet(),{onReady:to.ready,onStateChange:to.state,onError:to.error,onAutoplayBlocked:soundBlocked}))
 }
 function finish(){if(!over){over=true;end?.()}}
 setInterval(()=>{
   if(!clip)return;
   if(media){
    if(media.tagName==='VIDEO'&&!media.paused&&!media.ended){
     const t=Number(media.currentTime)||0,d=Number(media.duration)||0;
     if(clip.end>0&&t>=clip.end){try{media.pause()}catch{};over=true;state?.();end?.()}
     else tick?.(t,d)
    }
    return
   }
   if(!ready||!player)return;
   const t=player.getCurrentTime()||0,s=now(),wait=performance.now()-since;
   // 유튜브 칸 안의 소리 단추·막대를 사람이 바꾸면 그대로 따른다. 화면 밖·숨은 탭·막혀서 끈 것은 세지 않는다
   if(heard&&!media&&!engine&&s===1&&last>0&&!document.hidden&&inView()&&player.isMuted){
    const nw=performance.now();
    if(nw-mine<1200){heardAt=null;moveV=null}
    else{const mu=player.isMuted(),v=player.getVolume?.();
     if(heardAt===null)heardAt={mu,v};
     else if(mu!==heardAt.mu){const was=heardAt.v;heardAt={mu,v:was};if(!mu)soundBlockedOnce=false;heard({on:!mu})}      // 크기는 앞 값을 기준에 남겨 두고 아래에서 따로 잇는다
     else if(Number.isFinite(v)&&v!==heardAt.v){if(v!==moveV){moveV=v;moveAt=nw}else if(nw-moveAt>=400&&v>0){moveV=null;heardAt={mu,v};heard({volume:v})}}      // 막대를 끄는 동안에는 부르지 않고, 400ms 그대로일 때 한 번만
     else moveV=null}
   }
   if(slow&&!media&&!engine){      // 꽂아 쓰는 재생기(틱톡 등)에는 쓰지 않는다
     if(held||document.hidden||!inView()){if(last===0)since=performance.now()-Math.min(wait,2600)}
     else if(told&&last===0&&wait>14000&&![1,2].includes(s)){since=performance.now();told=false;slow();return}
     else if(!told&&last===0&&wait>10000&&![1,2].includes(s))told=true
   }
   // 옮겨 가는 동안에는 앞 순간의 자리가 잠깐 나온다.
   if(s===1&&!over&&clip.end>0){
     const here=last>=clip.start-1&&last<clip.end;
     if(here&&t>=clip.end&&t-last<(engine?3:1.5)){const was=player;finish();if(player!==was||!ready)return}      // 다른 재생기는 지금 시각을 띄엄띄엄 알린다. 다음 순간의 재생기로 바뀌었으면 여기서 그친다
   }
   if(s===1&&(last>0||Math.abs(t-clip.start)<2||performance.now()-since>2500))last=t;
   if(last>0)tick?.(t,player.getDuration()||0)
 },120);
 const me={play,drop,playing,get time(){if(media)return media.tagName==='VIDEO'?Number(media.currentTime)||0:0;return ready&&player?player.getCurrentTime():0},get state(){return now()},length:()=>{if(media)return media.tagName==='VIDEO'?Number(media.duration)||0:0;return ready&&player?player.getDuration()||0:0},
   // 막대를 눌러 옮긴다. 구간 밖으로 가면 끝에서 멈추지 않고 자유롭게 본다.
   seek(t){if(media){if(media.tagName==='VIDEO'){try{media.currentTime=Number(t)||0}catch{};media.play?.().catch(()=>{})}return}if(ready&&player&&clip){last=t;over=false;player.seekTo(t,true);player.playVideo()}},
   // 아직 만드는 중이면 나중에 저절로 틀지 않게 거둔다.
   pause(){held=true;if(media){if(media.tagName==='VIDEO')media.pause();return}if(ready&&player)player.pauseVideo();else if(clip)drop()},
   resume(){held=false;if(media){if(media.tagName==='VIDEO')media.play?.().catch(()=>{});return}if(ready&&player){if(over&&clip){load();return}player.playVideo()}},
   // 끝나는 자리를 풀어 그 영상을 끊지 않고 이어 본다. 이미 끝에서 멈췄으면 그 자리에서 다시 움직인다.
   loosen(){if(!clip)return;clip={...clip,end:0};if(!over)return;over=false;if(media){if(media.tagName==='VIDEO')media.play?.().catch(()=>{})}else if(ready&&player)player.playVideo()},
   // 누르기를 기다리는 재생기(틱톡의 ▶)를 사람이 우리 단추로 눌렀을 때. 기다리는 중이 아니면 거짓이다.
   press(){return !!player?.press?.()},get waiting(){return !!player?.waiting},
   volume(){level()},
   sound(v){marked();if(v)soundBlockedOnce=false;if(media){if(media.tagName==='VIDEO')media.muted=!v;return}if(ready&&player){if(v)player.unMute();else player.mute()}},
   get clip(){return clip},get on(){return !!clip},get ready(){return ready},get iframe(){return slot.querySelector('iframe')},get yt(){return !media&&ready?player:null}};
 return me
};
// 유튜브 말고 다른 공식 재생기를 꽂는 자리: engines[종류]={fits(자리,순간),make(자리,순간,{quiet,ready,state,error})}. make 는 YT.Player 와 같은 이름의 일을 가진 것을 돌려준다.
// /v5/ 는 아무것도 꽂지 않으므로 그 종류를 그림과 원본 링크로 보여 준다(5.1 은 /v51/tiktok.js 가 틱톡을 꽂는다).
makePlayer.engines={};
makePlayer.warm=HotPlayer.warm;makePlayer.cool=HotPlayer.cool;makePlayer.hot=HotPlayer;
