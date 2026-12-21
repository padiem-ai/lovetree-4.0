'use strict';
// 재생기 하나: 이 사이트의 감상은 모두 이것으로 튼다. play(순간) 을 부르면 그 자리에서 튼다.
// start 에서 시작해 end 에서 멈춘다. start 는 담을 때 이미 4초 당긴 값이라 여기서 다시 빼지 않는다.
// end 가 0 인 통째로는 영상이 끝날 때까지 튼다.
// quiet() 이 참이면 소리 없이 시작한다. 소리는 쓰는 사람이 켠다(sound).
const makePlayer=(slot,{end,state,tick,fail,quiet=()=>false})=>{
 let player=null,ready=false,turn=0,last=0,clip=null,loaded='',since=0,over=false;
 const now=()=>ready?player.getPlayerState():-1,playing=()=>now()===1;
 function load(){
   last=0;over=false;since=performance.now();
   if(quiet())player.mute();
   if(loaded===clip.id&&[1,2,3].includes(now())){player.seekTo(clip.start,true);player.playVideo()}
   else{loaded=clip.id;player.loadVideoById({videoId:clip.id,startSeconds:clip.start})}
 }
 function drop(){
   ++turn;ready=false;clip=null;loaded='';
   try{player?.destroy?.()}catch{}
   player=null;slot.replaceChildren();state()
 }
 async function play(m){
   const making=clip&&!ready;makePlayer.last=me;
   clip=m;state();
   if(ready){load();return}
   if(making)return;
   const mark=++turn,spot=LT.el('div');slot.replaceChildren(spot);
   await apiReady;if(mark!==turn)return;
   player=new YT.Player(spot,{host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:m.id,
     playerVars:{origin:location.origin,playsinline:1,controls:1,rel:0,start:Math.floor(m.start),mute:quiet()?1:0},
     events:{onReady:()=>{if(mark===turn){ready=true;loaded=m.id;load()}},
       onStateChange:e=>{if(mark!==turn)return;state();if(e.data===0&&clip&&last>0)finish()},
       // fail 을 안 넘긴 곳도 있어 조용히 넘어간다(안 그러면 페이지 오류가 난다).
       onError:e=>{if(mark===turn)fail?.(e.data)}}})
 }
 function finish(){if(!over){over=true;end()}}
 setInterval(()=>{
   if(!clip||!ready)return;
   const t=player.getCurrentTime()||0,s=now();
   // 옮겨 가는 동안에는 앞 순간의 자리가 잠깐 나온다.
   if(s===1&&!over&&clip.end>0){
     const here=last>=clip.start-1&&last<clip.end;
     if(here&&t>=clip.end&&t-last<1.5)finish()
   }
   if(s===1&&(last>0||Math.abs(t-clip.start)<2||performance.now()-since>2500))last=t;
   if(last>0)tick(t,player.getDuration()||0)
 },120);
 const me={play,drop,playing,get time(){return ready?player.getCurrentTime():0},get state(){return now()},length:()=>ready?player.getDuration()||0:0,
   // 막대를 눌러 옮긴다. 구간 밖으로 가면 끝에서 멈추지 않고 자유롭게 본다.
   seek(t){if(ready&&clip){last=t;over=false;player.seekTo(t,true);player.playVideo()}},
   // 아직 만드는 중이면 나중에 저절로 틀지 않게 거둔다.
   pause(){if(ready)player.pauseVideo();else if(clip)drop()},
   resume(){if(ready){if(over&&clip){load();return}player.playVideo()}},
   sound(v){if(ready){if(v)player.unMute();else player.mute()}},
   get clip(){return clip},get on(){return !!clip},get ready(){return ready}};
 return me
};
