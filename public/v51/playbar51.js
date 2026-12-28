// #3378 재생바 아래의 조절 줄: 진행 시간 · 5초 뒤로 · 재생/멈춤 · 5초 앞으로 · 구간 반복 · 배속 · 영상 보기 · 접기.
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
 if(typeof Lang!=='object'||Lang.now!=='ko')return {draw(){},again:()=>false};
 const css=el('link');css.rel='stylesheet';css.href=new URL('./playbar51.css',import.meta.url).href;document.head.append(css);
 const narrow=matchMedia('(max-width:760px)');
 let folded=read()==='0',open='',loop=false,key='',length=0,clip=null,carded=false;
 const bar=el('div');bar.id='playbar';bar.setAttribute('role','group');bar.setAttribute('aria-label','재생 조절');bar.hidden=true;
 const row=el('div','pbRow'),more=el('div','pbMore');more.id='pbMore';
 const btn=(k,cls,say,run)=>{const b=el('button',cls);b.type='button';b.dataset.k=k;if(say){b.setAttribute('aria-label',say);b.title=say}b.onclick=e=>{e.stopPropagation();run(b)};return b};
 const time=el('span','pbTime'),now9=el('b'),all9=el('i');time.append(now9,all9);
 const jump=d=>{const s=a.screen,m=clip;if(!m||!s.on||!length)return;let to=Math.max(0,Math.min(length-.5,s.time+d));
  if(!a.whole()&&!m.whole&&m.end>0&&to>=m.end){if(loop)to=m.start;else s.loosen()}
  const was=s.playing();s.seek(to);if(!was)s.pause();a.redraw()};   // 옮겨도 멈춰 있던 것은 멈춘 채로
 const back=btn('back','round','5초 뒤로',()=>jump(-STEP)),play=btn('play','round','재생',()=>{$('seePlay').click();setTimeout(a.redraw,60)}),next=btn('next','round','5초 앞으로',()=>jump(STEP));
 back.textContent='-'+STEP;next.textContent='+'+STEP;
 const again=btn('loop','round','구간 반복',()=>{loop=!loop;a.redraw()});again.innerHTML=svg('M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3');
 const rate=btn('rate','line','배속',()=>show('rate')),view=btn('view','line','영상 보기',()=>show('view')),dots=btn('more','round','배속과 영상 보기',()=>show(open?'':'all'));
 view.textContent='영상 보기';dots.textContent='⋯';
 const fold=btn('fold','round','조절 줄 접기',()=>{folded=!folded;open='';keep(folded?'0':'1');a.redraw();fold.focus({preventScroll:true})});
 const show=k=>{open=open===k?'':k;a.redraw()};
 for(const b of [rate,view,dots])b.setAttribute('aria-controls','pbMore');
 row.append(time,back,play,next,again,rate,view,dots,fold);bar.append(row,more);

 const speed=()=>a.screen.yt?.getPlaybackRate?.()||1;
 // 더 보기 줄: 배속(재생기가 된다고 알려 준 값만)과 영상 보기
 let drawn='';
 function options(rates){
  // 휴대폰의 트리 화면(세로 · 눕힘)에는 넓게 · 영상만의 자리가 없다
  const pocket=(a.small()&&!a.lie()),views=[['all','트리 반복',a.wraps()],...(a.small()?[]:[...(narrow.matches?[]:[['wide','넓게',a.view()==='wide']]),['solo','영상만',a.view()==='solo']]),['full','전체 화면',a.fs()]];
  const now=speed(),want=open==='rate'?['rate']:open==='view'?['view']:['rate','view'],sig=JSON.stringify([open,rates,now,views]);
  if(sig===drawn)return;drawn=sig;const had=more.contains(document.activeElement)?document.activeElement.dataset.k:'';more.replaceChildren();
  if(want.includes('rate')&&rates.length>1)for(const r of rates){const b=btn('r'+r,'line','배속 '+r+'배',()=>{a.screen.yt?.setPlaybackRate(r);open='';a.redraw();(dots.hidden?rate:dots).focus({preventScroll:true})});b.textContent=r+'×';b.setAttribute('aria-pressed',String(r===now));more.append(b)}
  if(want.includes('view'))for(const [k,name,on] of views){const b=btn(k,'line',name,()=>{open='';if(k==='all')a.wrap();else if(k==='full'){if(pocket)document.querySelector('#pkBar [data-k=full]')?.click();else a.full()}else a.setView(k);a.redraw()});b.textContent=name;if(k!=='full'||!pocket)b.setAttribute('aria-pressed',String(on));more.append(b)}
  if(had)more.querySelector('[data-k="'+had+'"]')?.focus({preventScroll:true});
 }

 // 자리: 재생바가 보이면 그 바로 아래, 휴대폰 세로(영상 카드)는 카드 아래 칸
 function seat(){
  const stand=$('pkCine'),card=(a.small()&&!a.lie())&&stand&&!stand.hidden&&$('treePage').classList.contains('pkCine');
  const home=card?stand:$('see'),seg=$('seg');
  if(card){if(bar.parentNode!==stand)stand.append(bar)}else if(bar.previousElementSibling!==seg)seg.after(bar);
  const page=$('treePage');bar.classList.toggle('onCard',!!card);page.classList.toggle('pbOn',!!card&&!bar.hidden);if(card)page.style.setProperty('--pbh',bar.offsetHeight+4+'px');
  return home;
 }
 function draw(m,t,d){
  const kind=m&&!m.out?playerKindOf(m):'',can=['youtube','tiktok','video'].includes(kind);
  if(m&&m.momentKey!==key){key=m.momentKey;loop=false;open='';drawn=''}
  clip=m;bar.hidden=!can;if(!can){seat();return}
  const s=a.screen,on=s.on&&d>0,playing=s.on&&s.playing(),rates=on&&s.yt?.getAvailablePlaybackRates?.()||[];length=on?d:0;
  now9.textContent=clock(on?t:m.start||0);all9.textContent=' / '+(on?clock(d):'-:--');
  if(play.dataset.on!==String(playing)){play.dataset.on=String(playing);play.textContent=playing?'❚❚':'▶';play.setAttribute('aria-label',playing?'멈춤':'재생');play.title=playing?'멈춤':'재생'}
  back.disabled=next.disabled=!on;again.disabled=!on;again.setAttribute('aria-pressed',String(loop));
  const slim=narrow.matches||a.small();rate.hidden=slim||rates.length<2;view.hidden=slim;dots.hidden=!slim;if(rates.length>1)rate.textContent=speed()+'×';
  if(slim&&(open==='rate'||open==='view'))open='all';
  rate.setAttribute('aria-expanded',String(open==='rate'));view.setAttribute('aria-expanded',String(open==='view'));dots.setAttribute('aria-expanded',String(!!open));
  bar.classList.toggle('folded',folded);fold.setAttribute('aria-expanded',String(!folded));fold.setAttribute('aria-label',folded?'조절 줄 펴기':'조절 줄 접기');fold.title=folded?'조절 줄 펴기':'조절 줄 접기';
  if(fold.dataset.f!==String(folded)){fold.dataset.f=String(folded);fold.innerHTML=svg(folded?'m6 9 6 6 6-6':'m6 15 6-6 6 6')}
  more.hidden=!open||folded;if(!more.hidden)options(rates);else drawn='';
  seat();
 }
 // 휴대폰 트리 화면은 모양이 바뀔 때(영상 카드가 뜨고 지기) 쪽의 class 만 바뀐다: 그때 자리를 다시 잡는다
 new MutationObserver(()=>{const c=$('treePage').classList.contains('pkCine');if(c!==carded){carded=c;a.redraw()}}).observe($('treePage'),{attributes:true,attributeFilter:['class']});
 return {draw,
  // 구간 끝(또는 영상 끝)에 닿았을 때: 반복 중이면 처음으로 돌아가고 참
  again(){if(!loop||!clip||bar.hidden||folded)return false;a.screen.seek(a.whole()?0:clip.start||0);return true}
 };
}
