// #3000 묶음 E(수정목록 ④): 놀이별 안내. 2판 how.js 의 손가락 안내를 우리 놀이 창에 맞게 새로 짰다.
//   · 놀이마다 처음 열 때 그 놀이 안내를 한 번(이 브라우저에 놀이별로 기억: lt72.how.tpl.<놀이번호>)
//   · [?] 단추를 누르면 언제든 다시 본다(기억은 그대로)
//   · 손가락은 단추를 대신 누르지 않는다(사람이 직접 누른다). 안내가 떠 있어도 아래 단추는 눌린다.
const Guide=(()=>{
 const FG='<svg viewBox="0 0 44 54" aria-hidden="true"><path d="M10 26V9a6 6 0 0 1 12 0v13l10 2a7 7 0 0 1 6 7v9a10 10 0 0 1-10 10h-8a10 10 0 0 1-8-4L4 37a4.5 4.5 0 0 1 6-6z"/></svg>';
 // 놀이별로 이 브라우저에 기억한다(lt72.how.tpl.<놀이번호>).
 const key=id=>'how.'+id;
 const seen=id=>readLocal(key(id))==='1';
 const mark=id=>storeLocal(key(id),'1');
 let stop=null;
 // host: 안내를 올릴 판(놀이 창의 #modal), at(): 손가락이 가리킬 곳(단추 하나 또는 없음)
 function play(id,host,{at=()=>null,done=null}={}){
  close();
  const box=document.createElement('div');box.className='gtour';
  box.innerHTML='<i class="gdim"></i><div class="gcap" role="status" aria-live="polite"><b class="gn"></b><span class="gt"></span></div><i class="gfg">'+FG+'</i><button type="button" class="gskip">'+T('skip')+'</button>';
  host.append(box);
  const cap=box.querySelector('.gcap'),num=box.querySelector('.gn'),text=box.querySelector('.gt'),fg=box.querySelector('.gfg');
  const steps=[T('guidePlayTap'),T('guidePlayFlow'),T('guidePlayAgain')];
  let i=0,alive=true;
  const place=()=>{
   const target=at(),m=host.getBoundingClientRect(),x=target?target.left+target.width/2-target.width/4:m.left+m.width/2,y=target?target.top+target.height/2:m.top+m.height/2;
   fg.style.transform='translate('+Math.max(0,Math.min(innerWidth-44,x)).toFixed(1)+'px,'+Math.max(0,Math.min(innerHeight-54,y)).toFixed(1)+'px)';
  };
  const step=()=>{
   if(!alive)return;
   if(i>=steps.length)return finish(true);
   num.textContent=String(i+1);text.textContent=steps[i];cap.classList.remove('in');void cap.offsetWidth;cap.classList.add('in');place();i+=1;
  };
  const timer=setInterval(step,1300);
  function finish(mark1){
   if(!alive)return;alive=false;clearInterval(timer);removeEventListener('resize',place);box.remove();
   if(stop===finish)stop=null;
   done?.(mark1);
  }
  box.querySelector('.gskip').onclick=e=>{e.stopPropagation();finish(true)};
  addEventListener('resize',place);
  stop=finish;mark(id);step();
 }
 function close(){if(stop)stop(false)}
 return {seen,mark,play,close,key,get on(){return !!stop}};
})();
globalThis.Guide=Guide;
export default Guide;
