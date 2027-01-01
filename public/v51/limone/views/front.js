// 정면에 온 것만 진짜 영상이 나오는 모양(회전 카드 · 쇼츠 이어 보기 · 기억조각상)이 함께 쓰는 것.
// 재생기는 트리 페이지의 것 하나뿐이다. 이 모양은 자리(.live)를 빌려주고, 넘기는 동안에는 멈추게 하고, 정면에 선 뒤에 다시 틀게 한다.
//   host.cast = {slot: 재생기 자리, when(f): 새 정면 장에 올라탔으니 f 로 불러온다, grown: 크게 보는 중, grow(v), lit(v): 재생기가 켜졌다}
//   make(me) 는 {go(순번, 바로): 그 장으로, fit(): 크기가 바뀜, seat(live): 정면 카드에 .live 를 맞춤} 을 돌려준다.
import {icon,esc} from '/v5/limone/views/kit.js';
export function front(host,tree,o,kind,html,make){
 const sign=[kind,tree.key||tree.title,o.cast?1:0,!!o.onAdd,tree.characterId,tree.items.map(m=>m.momentKey+m.label+m.memo).join()].join('|');
 if(host.front?.sign===sign){host.front.sync(o);return}
 host.front?.drop?.();host._ro?.disconnect();
 const n=tree.items.length,me={host,tree,items:tree.items,n,opt:o,at:o.selected,moving:false};
 host.className='shape '+kind+' '+o.mode+(o.cast?' cast':'');
 host.innerHTML='<div class="canvas" tabindex="-1">'+html(me)+'</div>';
 const area=host.firstElementChild,live=area.querySelector('.live'),slot=live?.querySelector('.slot');
 Object.assign(me,{area,live,
  pick(i){i=Math.max(0,Math.min(n-1,i));if(i===me.at)return false;me.opt.onPick(i);return true},
  // 앞 · 뒤로 넘기기: 순간만 옮기고 틀지 않는다. 고른 보는 순서가 있으면 그 순서로(nextOf).
  turn(d){const i=Math.max(0,Math.min(n-1,me.opt.nextOf?.(me.at,d)??me.at+d));if(i===me.at)return false;if(TreePage.tree)TreePage.show(tree.items[i].momentKey);else me.opt.onPick(i);return true},
  // 넘어가기 시작 / 정면에 섰다
  leave(){me.moving=true;live?.classList.remove('on')},
  land(){if(me.moving){me.moving=false;view.seat(live)}if(cast)cast.lit(cast.on);}
 });
 const cast=o.cast&&live?host.cast={slot,on:false,grown:false,
  // 넘어가기 시작할 때 바로 부른다: 재생기가 새 정면 장에 올라타 함께 넘어오는 동안 불러와, 서면 바로 움직이는 장면이다.
  when(f){f()},
  lit(v){cast.on=v;live.classList.toggle('on',v)},
  grow(v){
   if(cast.grown===v)return;cast.grown=v;area.classList.toggle('grown',v);view.seat(live);me.opt.onGrow?.(v)
  }}:host.cast=null;
 const view=make(me);
 host.front={sign,kind,drop:view.drop,redo:()=>view.redo?.(),sync(o){
  me.opt=o;host.className='shape '+kind+' '+o.mode+(o.cast?' cast':'');
  if(o.selected!==me.at){me.at=o.selected;view.go(me.at)}else view.fit()
 }};
 const shut=area.querySelector('.shut');if(shut)shut.onclick=()=>cast.grow(false);
 view.go(me.at,true);view.seat(live);
 return me
}
// 크게 보는 자리의 크기: 위 한 줄은 닫기와 한마디가 쓰고, 재생기는 그 아래를 채운다.
export function wide(area,m){
 const W=area.clientWidth-20,H=area.clientHeight-62,r=m.vertical?9/16:16/9,w=Math.max(Math.min(W,200),Math.min(W,H*r));
 return {w,h:Math.max(200,w/r),top:52}
}
export const head='<div class="growTop"><b></b><button class="shut" aria-label="'+T('smaller')+'">'+icon('close')+'</button></div>';
export const title=(area,m)=>{const b=area.querySelector('.growTop b');if(b)b.textContent=m.label||''};
// 굴리기 한 번 = 한 장. 0.52초 동안은 더 받지 않는다(원본: 14 최종본 140).
export function wheel(area,me,step){
 let lock=false;
 area.addEventListener('wheel',e=>{
  if(me.n<2)return;e.preventDefault();if(lock||host(e))return;
  const d=e.deltaY>0||e.deltaX>0?1:-1;if(!e.deltaY&&!e.deltaX)return;
  lock=true;setTimeout(()=>lock=false,520);step(d)
 },{passive:false});
 const host=()=>me.area.classList.contains('grown')
}
export {esc,icon};
