'use strict';
let cutView=null,dragCut=null,cutFrame=0,previewCut=null,keyTimer=0;
const hundredth=x=>Math.round(x*100)/100;
function finiteVideo(d){
 const info=d.player?.getVideoData?.()||{};
 return Number.isFinite(d.duration)&&d.duration>0&&d.duration<=360000&&
   !info.isLive&&!info.isLiveNow&&!info.isLiveContent&&!info.isPremiere&&!info.isUpcoming
}
function lengthText(seconds){
 const s=Math.round(seconds*10)/10;
 if(s<60)return Math.max(.1,s)+tr('초','s');
 const rounded=Math.round(s),h=Math.floor(rounded/3600),m=Math.floor(rounded/60)%60,t=rounded%60;
 return [h?h+tr('시간','h'):'',m?m+tr('분','m'):'',!h&&t?t+tr('초','s'):''].filter(Boolean).join(' ')
}
function cutTime(t){
 const ticks=Math.round(t*10);
 const secs=Math.floor(ticks/10),h=Math.floor(secs/3600),m=Math.floor(secs/60)%60;
 return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(secs%60).padStart(2,'0')+(ticks%10?'.'+ticks%10:'')
}
function resetCut(){
 cancelAnimationFrame(cutFrame);clearTimeout(keyTimer);
 cutView=dragCut=previewCut=null;
 $('writer').querySelectorAll('.tapBeat').forEach(el=>el.remove())
}
function heartBeat(){
 const r=$('tap').getBoundingClientRect(),w=$('writer').getBoundingClientRect();
 const ghost=makeNode('div','tapBeat',tr('쿵','Thump'));
 box(ghost,r.left-w.left,r.top-w.top,r.width,r.height);$('writer').append(ghost);
 ghost.animate(reduced()?[{opacity:1},{opacity:0}]:[
   {scale:.93,opacity:1},{scale:1.1,opacity:1,offset:.25},{scale:.98,opacity:.94,offset:.49},{scale:1.03,opacity:0,translate:'0 -24px'}
 ],{duration:reduced()?120:480,easing:'ease-out'}).onfinish=()=>ghost.remove()
}
function pickMoment(whole){
 const d=decks[0];
 if(!draft||!d.ready||!d.duration||(whole&&!finiteVideo(d)))return;
 const duration=d.duration,hit=whole?0:clamp(hundredth(d.time),0,Math.max(0,duration-.01));
 d.player.pauseVideo();
 draft={...draft,duration,hit,whole,start:Math.max(0,hundredth(hit-4)),end:whole?duration:Math.min(duration,hundredth(hit+4))};
 if(!whole)heartBeat();
 showCut(noFeel)
}
function restoreCut(m){
 const d=decks[0],duration=d.duration;
 if(m.hit>=duration)return;
 d.player.pauseVideo();d.player.seekTo(m.hit,true);
 const whole=m.start===0&&m.hit===0&&Math.abs(m.end-duration)<.05;
 draft={...draft,duration,whole,start:m.start,hit:m.hit,end:Math.min(m.end,duration)};
 showCut(capFeelOf(m))
}
function showCut(emotion){
 const {whole,hit,duration,start,end}=draft;
 $('inputs').hidden=true;$('detail').hidden=false;$('cut').hidden=whole;
 choose(emotion);
 if(whole)return;
 const lo=clamp(hit-15,0,Math.max(0,duration-30));
 cutView={lo:Math.min(lo,start),hi:Math.max(end,Math.min(duration,lo+30))};
 paintCut();syncEndNow()
}
function paintCut(){
 if(!cutView||!draft)return;
 const {lo,hi}=cutView,{start,hit,end,duration}=draft;
 const pos=t=>clamp((t-lo)/(hi-lo),0,1)*100+'%';
 const track=$('track');
 for(const [key,t] of [['start',start],['end',end],['hit',hit]])track.style.setProperty('--'+key,pos(t));
 $('cutText').textContent=cutTime(start)+' ~ '+cutTime(end)+' · '+lengthText(end-start);
 for(const [id,min,max,value] of [['startHandle',0,hit,start],['endHandle',Math.min(duration,hit+.01),duration,end]]){
   const b=$(id);
   b.setAttribute('aria-valuemin',min);b.setAttribute('aria-valuemax',max);
   b.setAttribute('aria-valuenow',value);b.setAttribute('aria-valuetext',cutTime(value))
 }
}
function syncEndNow(){
 const d=decks[0];
 $('endNow').disabled=!!dragCut||!d.ready||![1,2,0].includes(d.state)||d.time<=draft.hit||d.time>draft.duration+.1
}
function setBound(edge,value){
 const start=edge==='start';
 draft[edge]=clamp(hundredth(value),start?0:Math.min(draft.duration,draft.hit+.01),start?draft.hit:draft.duration);
 cutView.lo=Math.min(cutView.lo,draft.start);
 cutView.hi=Math.max(cutView.hi,draft.end);
 paintCut()
}
function interruptPreview(){
 clearTimeout(keyTimer);previewCut=null;
 if(decks[0].ready)decks[0].player.pauseVideo()
}
function previewEdge(edge){
 if(!cutView||mode!=='write'||!decks[0].ready)return;
 const p=decks[0].player;
 const from=edge==='start'?draft.start:Math.max(0,draft.end-3);
 previewCut={from,ready:false,at:clock()};
 p.seekTo(from,true);p.playVideo()
}
setInterval(()=>{
 if(mode!=='write'||!cutView)return;
 syncEndNow();
 if(!previewCut)return;
 const d=decks[0],t=d.time;
 if(d.state===0){previewCut=null;return}
 if(d.state!==1)return;
 // The iframe may still report the position from before seekTo for several ticks.
 if(!previewCut.ready){
   if(Math.abs(t-previewCut.from)>1&&clock()-previewCut.at<1600)return;
   previewCut.ready=true
 }
 if(t>=draft.end-.018){previewCut=null;d.player.pauseVideo()}
},25);
$('endNow').onclick=()=>{
 if(!cutView)return;
 const t=decks[0].time;
 if(t<=draft.hit)return;
 interruptPreview();setBound('end',t)
};
function holdEdge(now){
 const drag=dragCut;
 if(!drag)return;
 const dt=Math.min(Math.max(0,now-drag.lastFrame),64);
 drag.lastFrame=now;
 if(drag.atEdge&&now-drag.atEdge>285){
   // Smooth exponential growth gives control near 30s and reaches hours in one hold.
   const span=cutView.hi-cutView.lo;
   const delta=Math.max(12,span*.94)*dt/1000;
   if(drag.edge==='start')cutView.lo=Math.max(0,cutView.lo-delta);
   else cutView.hi=Math.min(draft.duration,cutView.hi+delta);
   drag.value=drag.edge==='start'?cutView.lo:cutView.hi;
   setBound(drag.edge,drag.value);
   drag.lastMotion=now;
   if(drag.value===0||drag.value===draft.duration)drag.atEdge=0
 }
 cutFrame=requestAnimationFrame(holdEdge)
}
function moveCut(e){
 const drag=dragCut;
 if(!drag||drag.pointer!==e.pointerId)return;
 const dx=e.clientX-drag.x;
 if(!dx)return;
 const now=clock(),dt=clamp(now-drag.lastMotion,4,105);
 const {lo,hi}=cutView,span=hi-lo;
 const movingLeft=drag.edge==='start';
 const width=$('trackBase').getBoundingClientRect().width;
 const natural=span/width;
 // At wide scales use distance increments. Slow movement stays below one second per pixel.
 const speed=Math.abs(dx)/dt;
 const blend=clamp((speed-.16)/.68,0,1);
 const rate=natural<=.32?natural:Math.min(.14,natural)+(natural-Math.min(.14,natural))*blend*blend;
 drag.x=e.clientX;drag.lastMotion=now;
 const x=e.clientX-drag.offset;
 const track=$('trackBase').getBoundingClientRect();
 const outward=movingLeft?x<=track.left+2:x>=track.right-2;
 const inward=movingLeft?dx>0:dx<0;
 if(outward&&!inward){
   drag.value=movingLeft?lo:hi;
   if(!drag.atEdge)drag.atEdge=now
 }else{
   drag.atEdge=0;
   drag.value=clamp(drag.value+dx*rate,movingLeft?lo:Math.min(draft.duration,draft.hit+.01),movingLeft?draft.hit:hi)
 }
 setBound(drag.edge,drag.value)
}
function finishCut(e){
 if(!dragCut||dragCut.pointer!==e.pointerId)return;
 const {edge}=dragCut;
 cancelAnimationFrame(cutFrame);dragCut=null;
 if(e.type==='pointerup')previewEdge(edge)
}
for(const edge of ['start','end']){
 const handle=$(edge+'Handle');
 handle.onpointerdown=e=>{
   if(!cutView||dragCut||e.button!==0)return;
   interruptPreview();
   handle.focus({preventScroll:true});handle.setPointerCapture(e.pointerId);
   const rail=$('trackBase').getBoundingClientRect();
   const offset=e.clientX-rail.left-(draft[edge]-cutView.lo)/(cutView.hi-cutView.lo)*rail.width;
   dragCut={edge,x:e.clientX,value:draft[edge],pointer:e.pointerId,lastMotion:clock(),lastFrame:clock(),offset,atEdge:0};
   cutFrame=requestAnimationFrame(holdEdge)
 };
 handle.onpointermove=moveCut;
 handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=finishCut;
 handle.onkeydown=e=>{
   if(!cutView||dragCut||!['ArrowLeft','ArrowRight'].includes(e.key))return;
   e.preventDefault();interruptPreview();
   setBound(edge,draft[edge]+(e.key==='ArrowLeft'?-.5:.5));
   keyTimer=setTimeout(()=>previewEdge(edge),210)
 }
}