// #3378 재생바 아래의 조절 줄: 진행 시간 · 5초 뒤로 · 재생/멈춤 · 5초 앞으로 · 구간 반복 · 배속 · 영상 보기 · 접기.
//   트리 화면이 건네는 것(hand: screen · tree · now · wrap)과 화면의 단추만 쓰고, 0.2초마다 스스로 그린다. 첫 문서에 싣는 코드를 늘리지 않으려는 것이다.
//   넓은 화면에서는 줄이 차지하는 높이만큼 재생기 칸을 덜어(200px 아래로는 안 줄인다) 아래의 것이 밀리지 않게 한다.
//   접으면 펴기 단추가 재생바 줄에 들어가 자리를 새로 차지하지 않는다.
//   재생바가 있는 화면은 그 바로 아래, 휴대폰 세로의 트리 화면은 영상 카드 바로 아래에 둔다. 재생기 위에는 아무것도 올리지 않는다.
//   영상 보기 안에는 트리 반복(끝까지 보면 처음으로)도 둔다: [⋯] 에서 내린 반복 · 넓게 · 영상만 · 전체 화면은 이 줄이 하나뿐인 길이다.
//   휴대폰 폭에서는 배속과 영상 보기를 [더 보기] 줄로 보낸다. 새 글은 한국어만이라 다른 언어에서는 줄을 두지 않는다.
//   구간은 저장하지 않는다: 지금 순간의 구간을 보는 동안만 되풀이한다. 접은 것은 이 기기에 기억한다(lt72.playbar).
const KEY='lt72.playbar',STEP=5,$=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n};
const svg=d=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
const read=()=>{try{return localStorage.getItem(KEY)}catch{return null}},keep=v=>{try{localStorage.setItem(KEY,v)}catch{}};
const clock=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s%60).padStart(2,'0')};

export function setup(a){
 if(typeof Lang!=='object'||Lang.now!=='ko')return;
 const css=el('link');css.rel='stylesheet';css.href=new URL('./playbar51.css',import.meta.url).href;document.head.append(css);
 const narrow=matchMedia('(max-width:760px)'),wide=matchMedia('(min-width:761px) and (min-height:551px)'),page=$('treePage');
 // 고른 적이 없으면: 휴대폰은 접힌 채, 컴퓨터는 펴진 채. 누른 뒤부터 기억한다
 let chose=read()!=null,folded=chose?read()==='0':!wide.matches,open='',loop=false,key='',length=0,clip=null,fitted='',aim=null,aimAt=0,calm=false;
 const bar=el('div');bar.id='playbar';bar.setAttribute('role','group');bar.setAttribute('aria-label','재생 조절');bar.hidden=true;
 const row=el('div','pbRow'),more=el('div','pbMore');more.id='pbMore';more.hidden=true;
 const btn=(k,cls,say,run)=>{const b=el('button',cls);b.type='button';b.dataset.k=k;if(say){b.setAttribute('aria-label',say);b.title=say}b.onclick=e=>{e.stopPropagation();run(b)};return b};
 const time=el('span','pbTime'),now9=el('b'),all9=el('i');time.append(now9,all9);
 // 휴대폰의 트리 화면(세로 · 눕힘)
 const small=()=>page.matches('.pkInn,.pocket,.pkLie'),upright=()=>small()&&!page.classList.contains('pkLie');
 const pressed=id=>$(id)?.getAttribute('aria-pressed')==='true';
 const speed=()=>a.screen.yt?.getPlaybackRate?.()||1;
 // 옮긴 직후와 '받는 중'에는 재생기가 알려 주는 시각이 늦다: 방금 정한 목표에서 이어 센다
 const jump=d=>{const s=a.screen,m=clip;if(!m||!s.on||!length)return;const state=s.yt?.getPlayerState?.(),from=aim!=null&&(state===3||Date.now()-aimAt<700)?aim:s.time;let to=Math.max(0,Math.min(length-.5,from+d));const end=s.clip?.end||0;
  if(end>0&&to>=end){if(loop)to=m.start;else s.loosen()}
  // 정말 멈춘 것(2)만 그 자리에 둔 채 옮긴다. 옮긴 직후의 '받는 중'(3)을 멈춤으로 보면 재생하던 영상이 멈춘다
  const yt=s.yt,now=state;aim=to;aimAt=Date.now();
  if(now===2&&!(end>0&&s.time>=end-.3))yt.seekTo(to,true);
  else{const was=s.playing()||now===3;s.seek(to);if(!was)s.pause()}
  draw()};
 const back=btn('back','round','5초 뒤로',()=>jump(-STEP)),play=btn('play','round','재생',()=>{$('seePlay').click();draw()}),next=btn('next','round','5초 앞으로',()=>jump(STEP));
 back.textContent='-'+STEP;next.textContent='+'+STEP;
 const again=btn('loop','round','구간 반복',()=>{loop=!loop;draw()});again.innerHTML=svg('M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3');
 const show=k=>{open=open===k?'':k;draw()};
 const rate=btn('rate','line','배속',()=>show('rate')),view=btn('view','line','영상 보기',()=>show('view')),dots=btn('more','round','배속과 영상 보기',()=>show(open?'':'all'));
 view.textContent='영상 보기';dots.textContent='⋯';
 const fold=btn('fold','round','조절 줄 접기',()=>{folded=!folded;chose=true;open='';keep(folded?'0':'1');draw();fold.focus({preventScroll:true})});
 for(const b of [rate,view,dots])b.setAttribute('aria-controls','pbMore');
 row.append(time,back,play,next,again,rate,view,dots,fold);bar.append(row,more);
 // 펼침 창: 바깥을 누르거나 Esc 로 닫는다
 document.addEventListener('pointerdown',e=>{if(open&&!bar.contains(e.target)){open='';draw()}},true);
 bar.addEventListener('keydown',e=>{if(e.key!=='Escape'||!open)return;e.preventDefault();e.stopPropagation();const by=open==='rate'?rate:open==='view'?view:dots;open='';draw();by.focus({preventScroll:true})});

 // 펼침 창: 배속(재생기가 된다고 알려 준 값만)과 영상 보기. 아래를 밀지 않고 줄 아래에 뜬다
 let drawn='';
 function options(rates){
  // 휴대폰의 트리 화면(세로 · 눕힘)에는 넓게 · 영상만의 자리가 없다
  const views=[['all','트리 반복',readLocal('loop')==='1'],...(small()?[]:[...(narrow.matches?[]:[['wide','넓게',pressed('seeViewWide')]]),['solo','영상만',pressed('seeViewSolo')]]),['full','전체 화면',pressed('seeFs')]];
  const now=speed(),want=open==='rate'?['rate']:open==='view'?['view']:['rate','view'],sig=JSON.stringify([open,rates,now,views]);
  if(sig===drawn)return;drawn=sig;const had=more.contains(document.activeElement)?document.activeElement.dataset.k:'';more.replaceChildren();
  if(want.includes('rate')&&rates.length>1)for(const r of rates){const b=btn('r'+r,'line','배속 '+r+'배',()=>{calm=false;a.screen.yt?.setPlaybackRate(r);open='';draw();(dots.hidden?rate:dots).focus({preventScroll:true})});b.textContent=r+'×';b.setAttribute('aria-pressed',String(r===now));more.append(b)}
  if(want.includes('view'))for(const [k,name,on] of views){const b=btn(k,'line',name,()=>{open='';if(k==='all')a.wrap();else if(k==='full'){if(upright())document.querySelector('#pkBar [data-k=full]')?.click();else $('seeFs').click()}else $(k==='wide'?'seeViewWide':'seeViewSolo').click();draw()});b.textContent=name;if(k!=='full'||!upright())b.setAttribute('aria-pressed',String(on));more.append(b)}
  if(had)more.querySelector('[data-k="'+had+'"]')?.focus({preventScroll:true});
 }

 // 자리: 재생바가 보이면 그 바로 아래(접으면 재생바 줄 안), 휴대폰 세로(영상 카드)는 카드 아래 칸
 function seat(){
  const stand=$('pkCine'),card=upright()&&!!stand&&!stand.hidden&&page.classList.contains('pkCine'),seg=$('seg');
  if(card){if(bar.parentNode!==stand)stand.append(bar)}else if(folded){if(bar.parentNode!==seg||seg.lastElementChild!==bar)seg.append(bar)}else if(bar.previousElementSibling!==seg)seg.after(bar);
  bar.classList.toggle('onCard',card);
  const push=card&&!bar.hidden&&!folded;page.classList.toggle('pbOn',push);if(push)page.style.setProperty('--pbh',row.offsetHeight+4+'px');
  // [영상 전체] · [이어서 보기]의 누름 칸은 아래로 늘어 있다: 줄은 그 왼쪽까지만 둔다
  let room=0;if(!card&&!folded&&!bar.hidden){const right=seg.getBoundingClientRect().right;for(const id of ['segWhole','segGo']){const b=$(id),r=b?.getClientRects().length?b.getBoundingClientRect():null;if(r)room=Math.max(room,right-r.left+4)}}
  bar.style.setProperty('--pbr',Math.round(room)+'px');
  fit(card);
 }
 // 넓은 화면: 줄 높이만큼 재생기 칸을 던다
 function fit(card){
  const st=$('seeStage'),see=$('see'),flat=!!clip&&!clip.vertical&&playerKindOf(clip)==='youtube',on=wide.matches&&!card&&!bar.hidden&&!see.classList.contains('fs')&&!page.classList.contains('bigStage');
  const sig=on?[flat,st.parentElement.clientWidth,innerWidth,innerHeight,bar.offsetHeight,folded,page.className,see.className].join():'';
  if(sig===fitted)return;fitted=sig;st.style.height=st.style.width=st.style.marginInline='';if(!on)return;
  // 폈을 때는 줄의 높이, 접었을 때는 재생바 줄이 높아진 만큼(28 → 44)
  const h=st.offsetHeight,to=Math.max(200,h-(folded?$('seg').offsetHeight-28:bar.offsetHeight));if(!h||to>=h)return;st.style.height=to+'px';
  // 덜어 낸 높이만큼 너비도 16:9 로 줄여 가운데에 둔다(검은 띠가 없게). 칸보다 넓히지 않고 200px 아래로 안 줄인다. 세로 영상은 그대로
  const wideAs=Math.max(200,Math.round(to*16/9));if(flat&&wideAs<st.offsetWidth){st.style.width=wideAs+'px';st.style.marginInline='auto'}
 }
 function draw(){
  if(!page.getClientRects().length)return;
  const m=a.tree&&a.now,kind=m&&!m.out?playerKindOf(m):'',can=['youtube','tiktok','video'].includes(kind);
  if(!chose&&folded===wide.matches){folded=!wide.matches;open=''}
  // 순간을 바꾸면 배속은 1배로(재생기를 이어 쓰는 화면에서도)
  if(m&&m.momentKey!==key){calm=!!key;key=m.momentKey;loop=false;open='';drawn='';aim=null}
  clip=m;bar.hidden=!can;if(!can){seat();return}
  const s=a.screen,d=s.on?s.length()||0:0,on=d>0,playing=s.on&&s.playing(),rates=on&&s.yt?.getAvailablePlaybackRates?.()||[];length=d;
  if(calm&&on){if(speed()!==1)s.yt.setPlaybackRate(1);else if(playing)calm=false}
  const text=clock(on?s.time:m.start||0),total=' / '+(on?clock(d):'-:--');if(now9.textContent!==text)now9.textContent=text;if(all9.textContent!==total)all9.textContent=total;
  if(play.dataset.on!==String(playing)){play.dataset.on=String(playing);play.textContent=playing?'❚❚':'▶';play.setAttribute('aria-label',playing?'멈춤':'재생');play.title=playing?'멈춤':'재생'}
  back.disabled=next.disabled=!on;again.disabled=!on;again.setAttribute('aria-pressed',String(loop));
  if(fold.dataset.f!==String(folded)){fold.dataset.f=String(folded);fold.innerHTML=svg(folded?'m6 9 6 6 6-6':'m6 15 6-6 6 6');fold.setAttribute('aria-expanded',String(!folded));fold.setAttribute('aria-label',folded?'조절 줄 펴기':'조절 줄 접기');fold.title=folded?'조절 줄 펴기':'조절 줄 접기'}
  bar.classList.toggle('folded',folded);seat();
  const slim=narrow.matches||small()||bar.clientWidth<440;rate.hidden=slim||rates.length<2;view.hidden=slim;dots.hidden=!slim;if(rates.length>1)rate.textContent=speed()+'×';
  if(slim&&(open==='rate'||open==='view'))open='all';
  rate.setAttribute('aria-expanded',String(open==='rate'));view.setAttribute('aria-expanded',String(open==='view'));dots.setAttribute('aria-expanded',String(!!open));
  more.hidden=!open||folded;if(!more.hidden)options(rates);else drawn='';
 }
 // 구간 끝(또는 영상 끝)에 닿았을 때: 반복 중이면 처음으로 돌아가고 참
 a.again=()=>{if(!loop||!clip||bar.hidden||folded)return false;a.screen.seek(a.screen.clip?.end>0?clip.start:a.screen.clip?.start||0);return true};
 setInterval(draw,200);addEventListener('resize',draw);draw();
 // 넓게 · 영상만 · 전체 화면은 칸의 크기를 바꾼다: 0.2초를 기다리지 않고 바로 다시 그려, 그 사이에 단추 자리가 움직이지 않게 한다
 const moved=new MutationObserver(draw);for(const n of [page,$('see')])moved.observe(n,{attributes:true,attributeFilter:['class']});
}
