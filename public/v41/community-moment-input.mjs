export function bindMomentNavigation({up,down,stage,step}){
 up.onclick=()=>step(-1);
 down.onclick=()=>step(1);
 stage.addEventListener('wheel',event=>{if(event.target?.closest?.('.moments-media,.moments-card,.moments-preview-list')||Math.abs(event.deltaY)<4)return;event.preventDefault();step(event.deltaY>0?1:-1);},{passive:false});
}

export function bindMomentInput({panel,commentsDialog,addDialog,stage,toolbar,step}){
 let touchY=null;
 if(typeof window!=='undefined'&&typeof window.addEventListener==='function')window.addEventListener('keydown',event=>{
  if(!panel.closest?.('dialog')?.open||panel.hidden)return;
  // #1918 12번: 글을 쓰는 칸(댓글·답글·검색)의 ↑↓는 글 안에서 움직인다. 댓글·담기 창이 열린 동안에는 순간을 넘기지 않는다.
  if(!commentsDialog.hidden||!addDialog.hidden||event.target?.closest?.('textarea,input,select,[contenteditable="true"]'))return;
  if(event.key==='ArrowDown'){event.preventDefault();step(1);}
  if(event.key==='ArrowUp'){event.preventDefault();step(-1);}
 });
   const swipeTargets=[stage,toolbar];
  for(const target of swipeTargets)target.addEventListener('touchstart',event=>{
     // #1847: 영상 프레임 안이라도 그 위에 얹힌 띠·단추의 터치는 밀기로 받는다(유튜브 안의 터치는 원래 여기로 오지 않는다).
     if(event.target?.closest?.('.moments-media')){touchY=null;return;}
    const t=event.touches[0];touchY=t?{x:t.clientX,y:t.clientY}:null;
  },{passive:true});
 for(const target of swipeTargets)target.addEventListener('touchend',event=>{
  if(touchY===null)return;
  const t=event.changedTouches[0],dy=(t?.clientY??touchY.y)-touchY.y,dx=(t?.clientX??touchY.x)-touchY.x;
  if(Math.abs(dy)>55&&Math.abs(dy)>Math.abs(dx)*1.4&&!event.target?.closest?.('.moments-media,textarea,select,input'))step(dy<0?1:-1);
  touchY=null;
 },{passive:true});
}
