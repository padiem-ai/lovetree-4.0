// 트리 화면의 [⋯](디자인 11판 tidy.js): 가위 · 언제누구 · 이거 뭐야 · 유튜브 · 속마음 공개 · 다른 트리로 옮기기 · 지우기. 남의 트리의 신고는 언제나 여기에 있다
//   처음 누를 때 받는다. 일은 원래의 것이 그대로 하고(tree.js 가 넘겨준 api), 여기서는 줄을 세우기만 한다.
const {el,button}=LT,css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:import.meta.resolve('/v51/treemenu11.css')});
export const ready=new Promise(ok=>{css.onload=css.onerror=ok;document.head.append(css)});
const I=d=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
const PIC={ask:'<circle cx="12" cy="12" r="8.800"/><path d="M9.600 9.700c.100-1.500 1.100-2.400 2.500-2.400s2.400.900 2.400 2.200c0 1.800-2.400 2-2.400 3.900M12.100 16.600v.100"/>',sound:'<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500ZM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',cut:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.100 15.900M14.500 14.500 20 20M8.100 8.100 12 12"/>',when:'<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',out:'<path d="M14 5h5v5M19 5l-8.500 8.500M10 6H6.500A1.500 1.500 0 0 0 5 7.500v10A1.500 1.500 0 0 0 6.500 19h10a1.500 1.500 0 0 0 1.500-1.500V14"/>',eye:'<path d="M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>',bin:'<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10 10.500v6M14 10.500v6"/>',move:'<path d="M4 12h14M13 7l5 5-5 5"/>',pen:'<path d="M4 20l1.200-4.300L16.600 4.300l3.100 3.100L8.300 18.800Z"/>',flag:'<path d="M6 21V4h11l-2 4 2 4H6"/>',swap:'<path d="M4 8.500h15M15.500 5l3.500 3.500-3.500 3.500M20 15.500H5M8.500 12 5 15.500 8.500 19"/>'};
let list=null,listBy=null;
export function off(back=false){if(!list)return;list.remove();list=null;listBy?.setAttribute('aria-expanded','false');if(back)listBy?.focus({preventScroll:true});listBy=null}
document.addEventListener('pointerdown',e=>{if(list&&!list.contains(e.target)&&!listBy?.contains(e.target))off()},true);
document.addEventListener('keydown',e=>{if(!list)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();off(true);return}const step={ArrowDown:1,ArrowUp:-1}[e.key];if(!step)return;e.preventDefault();const l=[...list.children],i=l.indexOf(document.activeElement);l[(i+step+l.length)%l.length].focus()},true);
for(const n of ['resize','popstate'])addEventListener(n,()=>off());
export function on(by,{api,own,phone,ko,CUT1,CUTALL,cutOne,cutTree}){
 if(list){off();return}const t=TreePage.tree,m=TreePage.now;if(!t||!m)return;const mine=own(t),kept=mine&&!!t.key,rows=[],add=(k,name,f,cls='',why='')=>{const b=button(cls,'',()=>{off(true);f()}),s=el('span','',name);b.type='button';b.innerHTML=I(PIC[k]);if(why)s.append(el('small','tdWhy',why));b.append(s);b.setAttribute('role','menuitem');rows.push(b)};
 if(phone()&&mine){if(!$('nameGo').hidden)add('pen',T('rename'),()=>$('nameGo').click());if(!$('treeOpen').hidden)add('eye',$('treeOpen').textContent,()=>$('treeOpen').click())}
 // 작은 화면에서 머리줄이 숨긴 놀이 단추도 원래 권한과 동작을 그대로 쓴다.
 if(phone())for(const [id,icon] of [['treeAgain','swap'],['treeDare','out']]){const b=$(id);if(b&&!b.hidden&&!b.getClientRects().length)add(icon,b.textContent,()=>b.click())}
 if(kept&&!phone()&&Cut51.can(t))add('cut',ko?'가위로 자르기':T('scissors'),()=>api.scissors?.());if(kept)add('when',T('rc_menu'),()=>api.jot?.(),'',ko?'성적표 · 1년 전 오늘에 나와요':'');
 if(kept&&Care51.on())add('pen',T('cr_editMoment'),()=>void Care51.moment(t.key,m.momentKey));
 if(kept&&Care51.on())add('pen',T('cr_editTree'),()=>void Care51.tree(t));
 if(kept&&ServerApi.mode()==='server'&&!m.kind)add('swap',T('changeTheVideo'),()=>void import('/v51/ease51.js').then(x=>x.swapFilm(t,m)));      // 그림은 가위가 아니라 이미 있는 '바꾸기' 그림이다
 if(!phone()&&api.screenOn?.())add('sound',T(api.quiet?.()?'soundOn':'mute'),()=>api.sound?.());      // 넓은 화면: 소리가 켜지면 소리 단추가 사라지므로 여기서 끄고 다시 켠다
 if(ko&&!m.out)add('ask','이거 뭐야? 누구야?',()=>void Ask51.about({id:m.id,t:m.start,name:m.videoTitle||m.note||'',hold:()=>TreePage.rest?.()}));
 if(!$('seeOut').hidden)add('out',!m.kind||m.kind==='youtube'?T('watchOnYoutube'):T('openOriginalSite'),()=>{TreePage.rest?.();window.open($('seeOut').href,'_blank','noopener,noreferrer')});
 if(kept&&ServerApi.mode()==='server'&&t.moments.some(x=>x.memo))add('eye',ko?(t.memoOpen?'속마음 나만 보기로':'속마음도 공개하기'):T('note')+' · '+T(t.memoOpen?'onlyMe':'public'),()=>NoteWide.open(t));
 {const walk=phone()&&$('treeShape').querySelector('.roadWalk');if(walk)add('move',walk.textContent,()=>walk.click())}      // 길 모양의 [이 길 따라 걷기]
 if(kept)add('move',T('moveToOtherTree'),()=>api.move?.(by));
 if(phone()&&!mine&&!t.mix&&t.key&&t.moments.length>1)add('move',T('pt_sortTitle'),()=>api.sorter?.());
 if(kept){add('bin',CUT1,cutOne,'bad');if(Care51.on())add('bin',CUTALL,cutTree,'bad')}
 for(const [id,name] of [['safeMoment','sfReport_moment'],['safeTree','sfReport_tree']]){const b=$(id);if(b&&!b.hidden)add('flag',T(name),()=>b.click())}
 if(!rows.length)return;list=el('div');list.id='tdMenu';list.setAttribute('role','menu');list.ariaLabel=T('showMore');list.append(...rows);document.body.append(list);listBy=by;by.setAttribute('aria-expanded','true');
 const r=by.getBoundingClientRect(),w=list.offsetWidth,h=list.offsetHeight;list.style.left=clamp(r.right-w,10,Math.max(10,innerWidth-w-10))+'px';list.style.top=(r.bottom+h+12>innerHeight?Math.max(10,r.top-h-8):r.bottom+8)+'px';rows[0].focus({preventScroll:true})
}
