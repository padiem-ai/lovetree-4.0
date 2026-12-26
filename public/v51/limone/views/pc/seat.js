// 폭 761px 이상의 달력: 전체 보기에서 사진을 누르면 그 자리에서 바로 튼다(확정 디자인 v7.12 의 live.js InPlay).
// 재생기는 트리 화면의 하나뿐이다. 다시 그려도 끊기지 않게 모양 바깥(그림자 뿌리)에 두고 사진을 따라 옮긴다. 기울이지 않고, 200px 보다 작게 두지 않고, 위에 아무것도 올리지 않는다.
import {tied} from './keep.js';
export function photoSeat(host,find,moving){
 const root=host.getRootNode(),box=root.host;let me=host.photoSeat;
 if(!me){
  const seat=document.createElement('div'),slot=document.createElement('div'),tools=document.createElement('div'),hush=document.createElement('button'),grow=document.createElement('button'),dim=document.createElement('button');
  seat.className='bkSeat byPhoto';slot.className='bkSlot';tools.className='bkTools';dim.className='bkDim';dim.type=hush.type=grow.type='button';dim.ariaLabel=T('close');seat.hidden=dim.hidden=true;tools.append(hush,grow);seat.append(tools,slot);root.append(dim,seat);
  me=host.photoSeat={seat,slot,raf:0,key:'',
   large(v){seat.classList.toggle('large',v);dim.hidden=!v;grow.textContent=T(v?'close':'bookBig');if(box.parentNode)box.parentNode.dataset.lp=v?'large':'';if(v)seat.style.setProperty('--big',Math.round(Math.min(box.clientHeight-74,(box.clientWidth-60)*9/16))+'px')},
   sit(key){me.key=key;host.nook=slot;seat.hidden=false;me.follow()},
   off(){cancelAnimationFrame(me.raf);me.key='';host.nook=null;seat.hidden=true;me.large(false)},
   follow(){cancelAnimationFrame(me.raf);if(seat.hidden||!host.isConnected)return;const im=me.find?.();
    if(im&&!me.moving?.()){const r=im.getBoundingClientRect(),a=box.getBoundingClientRect(),up=r.height>r.width,w=Math.max(up?200:300,r.width),h=up?Math.max(200,r.height):Math.max(200,w*9/16),k=[r.left-a.left+r.width/2-w/2,r.top-a.top+r.height/2-h/2,w,h].map(Math.round);if(r.width&&me.at!==k.join()){me.at=k.join();seat.style.left=k[0]+'px';seat.style.top=k[1]+'px';seat.style.width=k[2]+'px';seat.style.height=k[3]+'px'}}
    me.raf=requestAnimationFrame(me.follow)}};
  // #3281: 듣기는 한곳(ties)에 모아 두고, 모양을 떠날 때 host.leave 가 play.drop 으로 풀며, 다시 그릴 때 tiesOn 이 다시 건다.
  const ties=tied();let loud=100;const tell=()=>{hush.textContent=T(Volume.now?'mute':'soundOn')};
  me.tiesOn=()=>{if(me.listening)return;ties.on(document,'ltvolume',tell);me.listening=true;tell()};me.drop=()=>{ties.drop();me.listening=false};me.tiesOn();
  hush.onclick=()=>{if(Volume.now){loud=Volume.now;Volume.set(0)}else{Volume.set(loud);TreePage.hear?.()}};grow.onclick=()=>me.large(!seat.classList.contains('large'));dim.onclick=()=>me.large(false);me.large(false)
 }
 me.find=find;me.moving=moving;me.tiesOn();return me
}
