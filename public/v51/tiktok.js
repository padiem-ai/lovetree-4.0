'use strict';
// #791 5.1 의 틱톡 재생기. 주소 · 명령 · 신호는 4.1 과 같은 한 벌(/v41/tiktok-player.mjs)이 알고, 여기서는 공용 재생기(/v5/player.js)가 유튜브와 같은 말로 부르게 잇는다.
//   사람이 ▶ 를 누르거나 이어 보는 중에만 부른다. 미리 준비하지 않으므로 그 전에는 틱톡에 아무것도 묻지 않는다.
//   공식 재생기는 200×200 보다 작게 두지 않는다. 자리가 그보다 작으면 그림과 원본 링크로 둔다.
//   그 위에는 아무것도 올리지 않는다.
const TikTok51=(()=>{
 const FULL=/^\d{19}$/,PATH=/\/video\/(\d{19})(?:[/?#]|$)/,LEAST=200,READY_MS=15000,STUCK_MS=6000;
 let lib=null;
 const load=()=>lib??=import('/v41/tiktok-player.mjs').catch(e=>{lib=null;throw e});
 const is=m=>m?.kind==='tiktok';
 // 영상 번호는 19자리라 숫자로 바꾸면 끝이 달라진다. 언제나 글자로 다룬다.
 const idOf=m=>FULL.test(String(m?.videoId||''))?String(m.videoId):PATH.exec(String(m?.url||''))?.[1]||'';
 // 모양 안의 자리는 모양이 보이는 칸보다 크면 잘리므로 맞지 않는 것으로 본다.
 function fits(slot,m){const w=slot.offsetWidth,h=slot.offsetHeight,room=slot.getRootNode().host;return is(m)&&w>=LEAST&&h>=LEAST&&!(room&&(w>room.clientWidth||h>room.clientHeight))}
 function make(slot,m,on){
   const start=Math.max(0,Number(m.start)||0);
   let frame=null,talk=null,gone=false,muted=!!on.quiet,vol=100,want=true,ready=false,landed=!(start>0),tries=0,asked=0,hold=null,held=0,late=0,stuck=0,prev=0,ran=0,id=idOf(m);
   const clock=()=>performance.now();
   const lost=code=>{if(!gone)on.error(code)};
   const hush=()=>{if(ready)talk.send(muted||vol===0?'mute':'unMute')};
   const seek=t=>{hold=t;held=clock();asked=clock();talk?.seekTo(t)};
   function time(now){
     if(talk.state()===1&&now>prev&&now-prev<3)ran=clock();prev=now;      // 정말 나아가고 있다
     if(hold!==null&&(Math.abs(now-hold)<3||clock()-held>1500))hold=null;
     if(landed)return;
     // 막 시작한 재생기가 옮기라는 말을 놓치고 처음부터 틀면 정한 초로 다시 옮긴다.
     if(now>=start-1.5)landed=true;else if(talk.state()===1&&tries<3&&clock()-asked>700){tries++;seek(start)}
   }
   // 횟수가 넘쳤다는 알림(2005)은 대개 재생을 막지 않는다. 알림 뒤로 한 번도 나아가지 않았을 때만 멈춘 것으로 본다.
   function soft(){
     clearTimeout(stuck);const from=clock();
     stuck=setTimeout(()=>{const s=talk?.state();if(gone||!want||ran>from||s===0||s===2&&ran)return;lost('tiktok-busy')},STUCK_MS)
   }
   (async()=>{
     const player=await load();
     if(!id&&!gone)id=(await player.fetchTiktokVideo(m.url))?.videoId||'';      // 짧은 주소로만 남은 순간
     if(gone)return;
     const src=player.tiktokEmbedUrl(id);if(!src){lost('tiktok');return}
     frame=document.createElement('iframe');frame.className='tikFrame';frame.src=src;frame.title=T('tt_frame');
     frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;frame.referrerPolicy='strict-origin-when-cross-origin';
     talk=player.bindTiktokFrame(frame,{start,onTime:time,onSoftError:soft,onError:()=>lost('tiktok'),onState:s=>{if(s===1)want=true;on.state({data:s})},
       onReady(){if(ready)return;ready=true;clearTimeout(late);asked=clock();if(start>0){hold=start;held=clock()}hush();if(want)talk.play();on.ready()}});
     slot.replaceChildren(frame);late=setTimeout(()=>lost('tiktok-slow'),READY_MS)
   })().catch(()=>lost('tiktok-slow'));
   Volume.only(true);
   return {
     holds:x=>is(x)&&!!id&&idOf(x)===id,
     getPlayerState:()=>talk?talk.state():-1,getCurrentTime:()=>hold??(talk?talk.currentTime():0),getDuration:()=>talk?talk.duration():0,getIframe:()=>frame,
     playVideo(){want=true;talk?.play()},pauseVideo(){want=false;talk?.pause()},
     seekTo(t){landed=true;seek(Math.max(0,Number(t)||0))},
     loadVideoById({startSeconds=0}={}){landed=true;want=true;seek(Math.max(0,Number(startSeconds)||0));talk?.play()},
     // 소리는 켜고 끄기만 있다. 크기는 0 이면 끄고 그 밖에는 켠다.
     mute(){muted=true;hush()},unMute(){muted=false;hush()},setVolume(v){vol=v;hush()},
     destroy(){gone=true;clearTimeout(late);clearTimeout(stuck);talk?.destroy();frame?.remove();talk=frame=null;Volume.only(false)}
   }
 }
 makePlayer.engines.tiktok={fits,make};
 // 틀지 못한 까닭. busy 와 slow 는 지금만 그런 것이라 그 순간을 없는 영상으로 표시하지 않는다.
 const why=code=>T(code==='tiktok-busy'?'tt_busy':code==='tiktok-slow'?'tt_slow':'tt_cant'),passing=code=>code==='tiktok-busy'||code==='tiktok-slow',mine=code=>/^tiktok/.test(String(code));
 return {is,idOf,fits,why,passing,mine}
})();
