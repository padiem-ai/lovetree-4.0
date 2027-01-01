// #3376: 휴대폰 트리의 서재는 11판처럼 위쪽 사진과 아래쪽 속마음/댓글이 한 권 안에 있다.
// 재생기는 공통 휴대폰 재생 칸이 맡고, 쓰기도 그 화면의 메모 편집기를 재사용한다.
import {esc,mediaSrc,mediaKind,mediaPlaceholder} from '/v5/limone/views/kit.js';
import {mount} from './common.js';
import {calm,day,nameOf,show,focused,put,busyKeys} from './leaf.js';

const pic=m=>'<img src="'+esc(mediaSrc(m,true))+'" data-fb="'+esc(mediaPlaceholder(mediaKind(m)))+'" onerror="this.onerror=null;this.src=this.dataset.fb" alt="" draggable="false">';
const left=m=>'<span class="obL'+(m.vertical?' tall':'')+'"><span class="obPic">'+pic(m)+'<i class="obTri" aria-hidden="true"></i></span></span>';
export function openbookPhone(host,tree,o,back,tone){
 const items=tree.items,n=items.length,sel=Math.max(0,Math.min(n-1,o.selected||0)),own=!!TreePage.tree?.mine&&!TreePage.tree.mix;
 // 남의 메모는 공개 응답에 있는 것만, 현재 트리에 속한 것을 쓴다.
 const memoWord=()=>globalThis.Pocket51?.words?.shelfMemo||T('pt_memo');
 const right=m=>{const i=items.indexOf(m),memo=m.memo||'',cls=memo?'':own?' ask':' bare';
  return '<div class="obR'+cls+'"><small>'+esc(day(m.at))+'</small>'+(own?'<button class="obMemo can" type="button" role="button" aria-label="'+esc(memoWord())+'" data-empty="'+esc(memoWord())+'">'+esc(memo)+'</button>':memo?'<p class="obMemo">'+esc(memo)+'</p>':'')+'<i class="obFeed" data-feed></i><span class="obVid">'+(i+1)+' · '+esc(nameOf(m,i))+'</span></div>'
 };
 const sign=JSON.stringify([tree.key||tree.title,own,items.map(m=>[m.momentKey,m.memo,m.label,m.vertical,m.comments,m.out])]);
 if(host.obPhoneSign===sign&&host.querySelector('.obPhone')){host.obPhoneGo(sel,o);return}
 const had=focused(host);host.obPhoneSign=sign;host.nook=host.cast=null;
 mount(host,tree,{...o,from:0},'lb',()=>'<div class="ob obPhone" style="--cover:'+tone+'"><button type="button" class="obBack">‹ '+esc(T('studyRoom'))+'</button><div class="obBook"><div class="obPage left"><button type="button" class="obPlay"></button></div><div class="obPage right"></div><div class="obSheet" aria-hidden="true" inert><div class="obFace front"></div><div class="obFace back"></div></div></div></div>',()=>{
  host.classList.add('shelfPhone');
  const q=s=>host.querySelector(s),book=q('.obBook'),sheet=q('.obSheet'),play=q('.obPlay'),note=q('.obPage.right');
  let at=sel,busy=0,opt=o;
  const write=()=>{globalThis.Pocket51?.memo()};
  const paint=()=>{
   const m=items[at];book.classList.toggle('up',!!m.vertical);book.classList.toggle('mute',!(m.comments||own));book.classList.toggle('bare',!m.memo&&!own);
   play.classList.toggle('tall',!!m.vertical);play.ariaLabel=T('play2')+' · '+nameOf(m,at);play.disabled=!!m.out;play.innerHTML=left(m);note.innerHTML=right(m);
   note.querySelector('button.obMemo')?.addEventListener('click',e=>{e.stopPropagation();write()})
  };
  function turn(to){
   if(to===at||to<0||to>=n)return;const fwd=to>at,was=at;at=to;clearTimeout(busy);sheet.className='obSheet';
   const f=sheet.querySelector('.front'),b=sheet.querySelector('.back');
   f.replaceChildren();b.replaceChildren();
   if(calm()||TreePage.playing){paint();return}
   if(fwd){f.innerHTML=right(items[was]);b.innerHTML=left(items[to])}else{f.innerHTML=left(items[was]);b.innerHTML=right(items[to])}
   paint();void sheet.offsetWidth;sheet.className='obSheet '+(fwd?'turn-next':'turn-prev');
   busy=setTimeout(()=>{sheet.className='obSheet';f.replaceChildren();b.replaceChildren()},820)
  }
  const near=d=>opt.nextOf?.(at,d)??at+d;
  const page=i=>{if(i<0||i>=n||i===at)return;if(TreePage.playing)opt.onPick(i);else show(items[i])};
  play.onclick=e=>{e.stopPropagation();opt.onPick(at)};
  let x0=null;
  book.onpointerdown=e=>{x0=e.button||e.target.closest('.obMemo')?null:e.clientX};
  book.onpointercancel=()=>{x0=null};
  book.onpointerup=e=>{if(x0===null)return;const dx=e.clientX-x0;x0=null;if(Math.abs(dx)>42){page(near(dx<0?1:-1));book.dataset.swiped='1';setTimeout(()=>delete book.dataset.swiped,80)}};
  book.addEventListener('click',e=>{if(book.dataset.swiped){e.stopPropagation();delete book.dataset.swiped}},true);
  host.onkeydown=e=>{const d={ArrowLeft:-1,ArrowRight:1}[e.key];if(!d||busyKeys(e)||e.altKey||e.ctrlKey||e.metaKey)return;e.preventDefault();e.stopPropagation();page(near(d))};
  host.obPhoneGo=(i,o2)=>{opt=o2;turn(i)};
  const leave=()=>{show(items[at]);back();return true};q('.obBack').onclick=leave;host.esc=leave;paint();if(had)put(play)
 })
}
