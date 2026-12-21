'use strict';
// 재생기 하나: 이 사이트의 감상은 모두 이것으로 튼다. play(순간) 을 부르면 그 자리에서 튼다.
// start 에서 시작해 end 에서 멈춘다. start 는 담을 때 이미 4초 당긴 값이라 여기서 다시 빼지 않는다.
// end 가 0 인 통째로는 영상이 끝날 때까지 튼다.
// quiet() 이 참이면 소리 없이 시작한다. 소리는 쓰는 사람이 켠다(sound).
const makePlayer=(slot,{end,state,tick,fail,quiet=()=>false,focusBack=null})=>{
 let player=null,ready=false,turn=0,last=0,clip=null,loaded='',since=0,over=false;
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
 const now=()=>ready?player.getPlayerState():-1,playing=()=>now()===1;
 function load(){
   last=0;over=false;since=performance.now();
   if(quiet())player.mute();
   if(loaded===clip.id&&[1,2,3].includes(now())){player.seekTo(clip.start,true);player.playVideo()}
   else{loaded=clip.id;player.loadVideoById({videoId:clip.id,startSeconds:clip.start})}
 }
 function drop(){
   ++turn;ready=false;clip=null;loaded='';
   unguardFrames();
   try{player?.destroy?.()}catch{}
   player=null;slot.replaceChildren();state?.()
 }
 async function play(m){
   const making=clip&&!ready;makePlayer.last=me;
   clip=m;state?.();
   if(ready){load();return}
   if(making)return;
   const mark=++turn,spot=LT.el('div');slot.replaceChildren(spot);guardFrames();
   await apiReady;if(mark!==turn)return;
   player=new YT.Player(spot,{host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:m.id,
     playerVars:{origin:location.origin,playsinline:1,controls:1,rel:0,start:Math.floor(m.start),mute:quiet()?1:0},
     events:{onReady:()=>{if(mark===turn){ready=true;loaded=m.id;lockFrames();load()}},
       onStateChange:e=>{if(mark!==turn)return;state?.();if(e.data===0&&clip&&last>0)finish()},
       onError:e=>{if(mark===turn)fail?.(e.data)}}})
 }
 function finish(){if(!over){over=true;end?.()}}
 setInterval(()=>{
   if(!clip||!ready)return;
   const t=player.getCurrentTime()||0,s=now();
   // 옮겨 가는 동안에는 앞 순간의 자리가 잠깐 나온다.
   if(s===1&&!over&&clip.end>0){
     const here=last>=clip.start-1&&last<clip.end;
     if(here&&t>=clip.end&&t-last<1.5)finish()
   }
   if(s===1&&(last>0||Math.abs(t-clip.start)<2||performance.now()-since>2500))last=t;
   if(last>0)tick?.(t,player.getDuration()||0)
 },120);
 const me={play,drop,playing,get time(){return ready?player.getCurrentTime():0},get state(){return now()},length:()=>ready?player.getDuration()||0:0,
   // 막대를 눌러 옮긴다. 구간 밖으로 가면 끝에서 멈추지 않고 자유롭게 본다.
   seek(t){if(ready&&clip){last=t;over=false;player.seekTo(t,true);player.playVideo()}},
   // 아직 만드는 중이면 나중에 저절로 틀지 않게 거둔다.
   pause(){if(ready)player.pauseVideo();else if(clip)drop()},
   resume(){if(ready){if(over&&clip){load();return}player.playVideo()}},
   sound(v){if(ready){if(v)player.unMute();else player.mute()}},
   get clip(){return clip},get on(){return !!clip},get ready(){return ready},get iframe(){return slot.querySelector('iframe')}};
 return me
};
