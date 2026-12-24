'use strict';
// Two independent official players. A queued player has no audible interval.
const clock=()=>performance.now();
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
let apiLoaded;
const apiReady=new Promise(r=>apiLoaded=r);
window.onYouTubeIframeAPIReady=apiLoaded;
const ytAPI=document.createElement('script');
ytAPI.src='https://www.youtube.com/iframe_api';document.head.append(ytAPI);

class PlayerSlot{
 constructor(host){this.el=$(host);this.rev=0;this.frameObs=null;this.blurBack=null}
 // #3075: 바깥 출처(유튜브) 재생기는 Tab 순서에서 빼고, 마우스로 눌러 초점이 들어가도 우리 단추(담기 창 #composePlay)로 돌려놓는다.
 lockFrames(){(this.player?.getIframe?.()?[this.player.getIframe()]:[]).concat([...this.el.querySelectorAll('iframe')]).forEach(f=>{if(f&&f.getAttribute('tabindex')!=='-1')f.setAttribute('tabindex','-1')})}
 guardFrames(){
   this.lockFrames();
   if(!this.frameObs){this.frameObs=new MutationObserver(()=>this.lockFrames());this.frameObs.observe(this.el,{childList:true,subtree:true})}
   if(!this.blurBack){this.blurBack=()=>{setTimeout(()=>{const f=this.el.querySelector('iframe');if(!f||document.activeElement!==f)return;const back=(document.getElementById('composePlay')?.getClientRects().length?document.getElementById('composePlay'):null)||(document.getElementById('close')?.getClientRects().length?document.getElementById('close'):null);if(back)back.focus({preventScroll:true});else this.el.focus?.({preventScroll:true})},0)};window.addEventListener('blur',this.blurBack)}
 }
 unguardFrames(){if(this.frameObs){this.frameObs.disconnect();this.frameObs=null}if(this.blurBack){window.removeEventListener('blur',this.blurBack);this.blurBack=null}}
 remove(){
   ++this.rev;
   this.unguardFrames();
   this.el.classList.remove('live');
   try{this.player?.destroy()}catch{}
   this.el.replaceChildren();
   this.ready=false;this.id=null;this.player=null;this.error=null;this.primed=false;this.preparing=false;
 }
 // other: 유튜브가 아닌 공식 재생기를 만들어 주는 일(5.1 의 틱톡). 주지 않으면 지금 그대로 유튜브다.
 async cue(id,start,other=null){
   this.remove();const stamp=this.rev;
   this.id=id;
   if(other){
     this.guardFrames();
     this.player=other(this.el,{quiet:false,state(){},ready:()=>{if(this.rev===stamp){this.ready=true;this.lockFrames()}},error:code=>{if(this.rev===stamp)this.error=code}});return
   }
   await apiReady;if(this.rev!==stamp)return;
   const target=document.createElement('div');this.el.append(target);this.guardFrames();
   this.player=new YT.Player(target,{
     host:'https://www.youtube-nocookie.com',width:'100%',height:'100%',videoId:id,
     playerVars:{origin:location.origin,playsinline:1,start:Math.floor(start),controls:1,rel:0,autoplay:0},
     events:{
       onReady:()=>{if(this.rev===stamp){this.ready=true;this.lockFrames()}},
       onStateChange:e=>{if(this.rev===stamp)syncPlayer(this,e.data)},
       onError:e=>{if(this.rev===stamp)this.error='YouTube '+e.data},
       onAutoplayBlocked:()=>{if(this.rev===stamp)this.error='autoplay'}
     }
   })
 }
 get state(){return this.ready?this.player.getPlayerState():-1}
 get time(){return this.ready?this.player.getCurrentTime():0}
 get duration(){return this.ready?this.player.getDuration():0}
 stop(){
   if(this.ready){this.player.mute();this.player.pauseVideo()}
   this.el.classList.remove('live')
 }
 async waitFor(check,ms,stamp){
   const stop=clock()+ms;
   while(this.rev===stamp&&!this.error&&clock()<stop){
     if(check())return true;
     await sleep(15);
   }
   return false;
 }
 // Prepare a single frame in advance, then pause. No timer is used as a substitute for media time.
 async prepare(m){
   // Leave a short muted lead-in for the iframe's resume notification.
   const preRoll=Math.max(0,m.start-.28);
   this.cue(m.id,preRoll);this.preparing=true;
   const stamp=this.rev;
   if(!await this.waitFor(()=>this.ready,4800,stamp)||!this.preparing)return;
   this.player.mute();
   this.player.loadVideoById({videoId:m.id,startSeconds:preRoll});
   if(!await this.waitFor(()=>this.state===1&&this.time>=preRoll-.15,5400,stamp)||!this.preparing)return;
   this.player.pauseVideo();this.primed=true;
 }
 async start(m,t,timeout){
   this.preparing=false;
   if(this.id!==m.id)this.cue(m.id,t);
   const stamp=this.rev,begin=clock();
   if(!this.ready&&!await this.waitFor(()=>this.ready,timeout,stamp))return false;
   if(stamp!==this.rev||this.error)return false;
   const p=this.player;
   if(!this.primed)p.mute();
   if(this.primed&&Math.abs(this.time-t)<.33){
     p.playVideo()
   }else if(this.state!==1||Math.abs(this.time-t)>.33){
     p.loadVideoById({videoId:m.id,startSeconds:t})
   }
   this.primed=false;
   if(!await this.waitFor(()=>this.state===1&&this.time>=t-.03&&this.time<t+1,timeout-(clock()-begin),stamp))return false;
   if(stamp!==this.rev)return false;
   // The active playback request alone can make this slot audible.
   return true
 }
}
const decks=[new PlayerSlot('first'),new PlayerSlot('second')];
let front=0,job=0,take=0,activeIndex=0,solo=false;
let paused=false,loading=false;
const log=[];
function setPaused(value){
 if(paused===value)return;
 paused=value;
 if(page==='tree')updateWatch();
 document.body.classList.toggle('paused',paused);
 $('pause').innerHTML=icon(paused?'play':'pause');
 $('pause').setAttribute('aria-label',paused?tr('이어 보기','Resume'):tr('멈추기','Pause'));
}
function syncPlayer(slot,state){
 if(mode!=='play'||loading||decks[front]!==slot||!slot.el.classList.contains('live'))return;
 if(state===1&&question)answer(null,false);
 if(state===2||state===1)setPaused(state===2)
}
function pauseForLink(){
 if(mode==='play'||$('go').classList.contains('busy')){
   if(question)answer(null,false);
   setPaused(true);
   const s=decks[front];
   if(!loading&&s.ready)s.player.pauseVideo()
 }else if(mode==='write'){
   if(draft)draft.hold=true;
   if(decks[0].ready)decks[0].player.pauseVideo()
 }
}
function togglePlay(){
 if(mode!=='play')return;
 if(question){answer(null);return}
 const s=decks[front];
 setPaused(!paused);
 if(!loading&&s.ready){
   if(paused)s.player.pauseVideo();
   else {s.player.unMute();s.player.playVideo()}
 }
}
function jump(index){
 if(mode!=='play')return;
 if(index>=story.moments.length){finishTree();return}
 run(Math.max(0,index),false,true)
}
function measure(type,data={}){
 log.push({type,at:Math.round(clock()),index:activeIndex+1,...data});
 if(log.length>260)log.shift()
}
function stopAll(){
 job++;take++;loading=false;setPaused(false);
 decks.forEach(s=>s.remove());front=0;
 document.querySelectorAll('.flying').forEach(n=>n.remove());
 $('punch').classList.remove('landed');
}
function visible(slot){
 $('cover').hidden=true;
 decks.forEach(s=>s.el.classList.toggle('live',s===slot));
}
function showCover(m){
 const holder=$('cover');
 holder.hidden=false;holder.toggleAttribute('data-first',!!m.vertical);
 picture($('photo'),m);
 decks.forEach(s=>s.el.classList.remove('live'));
}
function formatNote(m,time,force=false){
 if(special()){if(mode==='play'&&!loading)moodLine(activeIndex,time);return}
 if(sample())return;
 const h=$('note');
 const typed=m.typing&&m.note.startsWith(m.typing)&&!force;
 const age=Math.max(0,time-m.start);
 const n=typed?Math.min(m.typing.length,Math.floor(age/.205)+1):0;
 const cursor=Boolean(typed&&age<m.hit-m.start);
 let text=cursor?m.typing.slice(0,n):m.note;
 if(text!==h.textContent)h.textContent=text;
 h.classList.toggle('typing',cursor)
}
function bang(id,i){
 measure('hit',{time:decks[front].time});
 if(special()){markFeature(i);return}
 if(sample()){episodeHit(i);return}
 if(page==='tree'){lightNode(i);return}
 flash(i);
 setTimeout(()=>fly(i,id),660)
}
function display(i,cover,previous){
 const m=story.moments[i];
 const token=++take;
 $('go').classList.remove('busy');$('punch').classList.remove('landed');
 $('punch').innerHTML=glyph(mood(m));
 $('scene').style.setProperty('--tint',theme(m));
 if(!sample()||noteIndex<0)$('note').textContent='';
 if(mode!=='play')setMode('play');
 if(special())startFeature(i,cover);
 if(sample())startRound(i);
 let from;
 if(page!=='tree'&&!special()&&previous!==null&&!!m.vertical!==!!story.moments[previous].vertical&&!reduced()){
    from=$('garden').getBoundingClientRect();
    $('screen').classList.add('shape');
    setTimeout(()=>$('screen').classList.remove('shape'),500)
 }
 layout();
 if(from?.width&&from.height){
   // Move the complete drawing together. Its SVG and its buttons always use the same bounds.
   const tree=$('garden'),to=tree.getBoundingClientRect();
   if(to.width&&to.height){
     const x=from.left-to.left+(from.width-to.width)/2,y=from.top-to.top+(from.height-to.height)/2;
     tree.animate([{transform:'translate('+x+'px,'+y+'px) scale('+(from.width/to.width)+','+(from.height/to.height)+')'},{transform:'none'}],{duration:460,easing:'cubic-bezier(.25,.8,.22,1)'})
   }
 }
 if(cover)showCover(m);else visible(decks[front]);
 formatNote(m,solo?m.hit:m.start,solo);
 measure(cover?'cover':'video',{time:decks[front].time,error:decks[front].error||null});
 return token
}
// Each action selects its destination immediately, even if the previous request is buffering.
// Reuse the muted next slot when possible. An older request cannot take the sound back.
async function run(index=0,only=false,manual=false,atTime=null){
 const fresh=mode==='intro';
 if(!manual&&(mode==='play'||$('go').classList.contains('busy')))return;
 if(special())resetFeature();
 if(sample())beginEpisode(index,only,manual,atTime);
 let previous=manual?activeIndex:null;
 if(manual){
   const queued=decks[1-front];
   decks[front].stop();
   if(queued.id===story.moments[index].id&&!queued.error){
     decks[front].remove();front=1-front
   }else{
     decks.forEach(s=>s.remove());front=0
   }
   document.querySelectorAll('.flying').forEach(el=>el.remove());
   grown.add(previous)
 }else{
   if(!fresh)stopAll();
   front=0;log.length=0;
   grown=new Set(only?story.moments.map((_,i)=>i):[])
 }
 const id=++job;
 ++take;solo=only;loading=true;setPaused(false);
 for(let k=0;k<index;k++)grown.add(k);
 activeIndex=index;
 $('punch').classList.remove('landed');
 if(fresh){
   $('go').classList.add('busy');$('screen').style.cursor='progress'
 }else{
   setMode('play');if(sample())startRound(index);layout();showCover(story.moments[index]);
   formatNote(story.moments[index],only?story.moments[index].hit:story.moments[index].start,only);
   previous=null
 }
 measure(manual?'jump':'request');
 let needTime=true;
 for(let i=index;i<story.moments.length&&job===id;i++){
   activeIndex=i;loading=true;
   const s=decks[front],m=story.moments[i],next=only?null:story.moments[i+1];
   const ok=await s.start(m,only?(atTime??m.hit):m.start,needTime?8000:special()?5500:1550);
   if(job!==id)return;
   $('screen').style.cursor='';
   if(!ok)s.stop();
   const token=display(i,!ok,previous);
   if(ok){
     if(paused)s.player.pauseVideo();
     s.player.unMute()
   }
   loading=false;
   if(next)decks[1-front].prepare(next);
   needTime=!ok;
   let grownMoment=false;
   if(ok){
     // A distant seek in a long video can buffer much longer than a short transition.
     // Keep the current item until its own endpoint, ENDED, an error, or a user jump.
     const longForm=!sample()&&(m.end-m.start>30||(m.start===0&&m.hit===0));
     let hit=false,stalled=clock(),last=s.time;
     while(job===id){
       const t=s.time;
       // Native YouTube pause events and our own buttons use the same state.
       if(longForm&&(s.error||s.state===0))break;
       if(paused||s.state===2){
         stalled=clock();last=t;
         await sleep(40);continue
       }
       if(sample()&&s.state===1&&roundTick(m,i,t)){stalled=clock();await sleep(20);continue}
       if(s.state===1&&t>=m.hit-.01&&!hit){hit=true;grownMoment=true;bang(token,i)}
       formatNote(m,t,only);
       if(s.error||s.state===0||t>=m.end-.024)break;
       if(Math.abs(t-last)>.005)stalled=clock();
       if(!longForm&&clock()-stalled>2350){measure('stall',{time:t});break}
       last=t;
       if(t<m.start-1&&s.state===1)s.player.seekTo(m.start,true);
       await sleep(16)
     }
     if(!hit&&id===job)measure('skip',{time:s.time,error:s.error})
   }else{
     while(paused&&job===id)await sleep(40);
     if(id===job)measure('skip',{error:s.error||'timeout'})
   }
   if(id!==job)return;
   grown.add(i);measure('out',{time:s.time});
   if(!next)break;
   loading=true;
   if(s.ready){s.player.mute();s.player.pauseVideo()}
   if(story.kind==='binge'&&story.original&&i===3&&ok){
     if(!grownMoment)markFeature(i);
     await sleep(reduced()?650:1950);
     if(job!==id)return
   }
   previous=i;front=1-front
 }
 if(id===job){measure('complete');finishTree()}
}