import {esc} from './kit.js';
import {mount} from './common.js';
// 회전 인덱스. 원본: 14_로테이팅메모리인덱스 (endDrag 138: 52px 를 넘기면 다음 장 · 0.82초 감속 · 휠은 0.52초에 한 장)
export function draw(host,tree,o){mount(host,tree,o,'index',({rows,start,items,tile,mascot})=>'<div class="fan">'+rows.map((_,i)=>'<div class="rom">'+tile(start+i,'',i<9)+'<button class="reverse">'+mascot+esc(items[start+i].note||T('myMomentsFine'))+'</button></div>').join('')+'</div>'+(rows.length>1?'<div class="orbit">'+rows.map((_,i)=>'<button data-to="'+i+'" aria-label="'+T('nthN',start+i+1)+'"></button>').join('')+'</div>':'')+'<button class="flip">'+esc(T('flipCard'))+'</button><div class="stuck">'+mascot+'</div>',({move,selected,start,rows})=>{
 const fan=host.querySelector('.fan'),area=fan.parentNode,cards=[...fan.children],dots=[...host.querySelectorAll('.orbit button')],r=rows.length,goal=selected-start;
 let wait=0;
 let pos=tree.spin?.start===start&&tree.spin.r===r?tree.spin.pos:goal,speed=0,raf=0,moved=false,flipped=false,wheel=0;
 const near=(a,b)=>a+(((b-a)%r+r*1.5)%r-r/2);      // b 에서 가장 가까운 바퀴
 function paint(){
  cards.forEach((el,i)=>{
   let d=((i-pos)%r+r)%r;if(d>r-1||r>1&&d>Math.max(r-1,0))d-=r;
   const seen=d<5.5;el.style.visibility=seen?'visible':'hidden';if(!seen)return;   // #3029 후속: 가장자리 슬림(누름 칸 44px 미만)은 숨긴다
   const turn=flipped&&Math.abs(d)<.5?180:0;
   el.style.transform=d>=0?'translateX('+d*19+'%) rotateY('+(turn-d*13)+'deg) scale('+(1-d*.059)+')':'translateX('+d*96+'%) rotateY('+(-d*82)+'deg) rotateZ('+d*5+'deg) scale('+(1+d*.08)+')';
   el.style.opacity=d<0?Math.max(0,1+d*1.02):d>5?6.2-d:1;el.style.zIndex=d<0?99:90-Math.round(d*8);el.classList.toggle('front',Math.abs(d)<.5)
  });
  // 원본: 62_기억조각상_원형레일전시 — 점이 원을 따라 돌아 지금 순간이 맨 아래 가운데에 온다
  dots.forEach((el,i)=>{let d=((i-pos)%r+r*1.5)%r-r/2;const a=d*Math.min(.2,2.4/r)*Math.PI/2.2;el.style.translate=(Math.sin(a)*46).toFixed(2)+'cqw '+((Math.cos(a)-1)*46).toFixed(2)+'cqw';el.style.opacity=Math.abs(a)>1.05?0:1-Math.abs(a)*.45;el.classList.toggle('now',Math.abs(d)<.5)});
  tree.spin={start,r,pos:((pos%r)+r)%r}
 }
 function glide(to=null){
  cancelAnimationFrame(raf);const from=pos;let t0=null;
  const step=()=>{
   if(!fan.isConnected)return;
   if(to===null)return;
   else{
    t0??=performance.now();const t=Math.min(1,(performance.now()-t0)/820);pos=from+(to-from)*(1-(1-t)**4);
    if(t===1){pos=to;paint();const i=((to%r)+r)%r;o.hold(false,true);if(i!==goal)move(start+i);return}
   }
   paint();raf=requestAnimationFrame(step)
  };raf=requestAnimationFrame(step)
 }
 paint();if(Math.abs(near(pos,goal)-pos)>.01)glide(Math.round(near(pos,goal)));
 area.onpointerdown=e=>{
  if(e.button||r<2||e.target.closest('.slip,.flip,.orbit'))return;
  const x0=e.clientX,from=pos,wide=fan.offsetWidth*.8;let last=x0,when=e.timeStamp;moved=false;speed=0;
  area.onpointermove=e=>{
   const dx=e.clientX-x0;if(!moved){if(Math.abs(dx)<6)return;moved=true;flipped=false;cancelAnimationFrame(raf);o.hold(true);try{area.setPointerCapture(e.pointerId)}catch{}}
   pos=from-dx/wide;speed=speed*.5-(e.clientX-last)/wide/Math.max(1,e.timeStamp-when)*16*.5;last=e.clientX;when=e.timeStamp;paint()
  };
  area.onpointerup=area.onpointercancel=e=>{area.onpointermove=area.onpointerup=area.onpointercancel=null;if(!moved)return;if(e.timeStamp-when>90)speed=0;const dx=e.clientX-x0,n=Math.abs(dx)<52?0:Math.max(1,Math.round(Math.abs(dx)/wide+Math.abs(speed)*3));glide(Math.round(from)-Math.sign(dx)*n)}
 };
 area.addEventListener('click',e=>{if(moved){e.stopPropagation();moved=false}},true);
 area.addEventListener('wheel',e=>{if(r<2)return;e.preventDefault();if(performance.now()<wait)return;wheel+=e.deltaY+e.deltaX;if(Math.abs(wheel)<50)return;wait=performance.now()+520;const d=Math.sign(wheel);wheel=0;flipped=false;o.hold(true);glide(Math.round(pos)+d)},{passive:false});
 dots.forEach((b,i)=>b.onclick=()=>{o.hold(true);flipped=false;glide(Math.round(near(pos,i)))});
 const flip=()=>{flipped=!flipped;paint()};host.querySelector('.flip').onclick=flip;cards.forEach(c=>c.querySelector('.reverse').onclick=flip)
})}
