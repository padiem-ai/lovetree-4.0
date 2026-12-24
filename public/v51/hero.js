'use strict';
// 트리가 없는 회원의 홈에 서는 놀이 배너. 고르는 법 · 제목 · 넘기는 시간은 확정 디자인 v7.12 의 hero.js 그대로다(#3213 #3215).
//   놀이 메뉴의 놀이에서 앞의 열 가지를 두고, 날짜로 섞어 날마다 다른 다섯을 고른다. 같은 날에는 같은 차례다.
//   디자인은 공개 트리 가운데 그 놀이로 만든 트리 수로 열 가지를 추린다. 우리 서버는 공개 트리가 어느 놀이인지 주지 않아 디자인의 바탕 차례(TEN)만 쓴다.
//   장마다: 놀이 이름(작게) · 한 줄 소개(크게) · 소리 없는 예시 순간 · [바로 해 보기]. 예시라서 '러브트리 추천' 표시를 남긴다(#3021).
//   3초마다(STEP) 넘어간다. 마우스를 올린 동안 멈추고, 막대 · 배너를 누르거나 밀면 그 장에서 8초(HOLD) 머문다. 움직임 줄이기면 저절로 넘기지 않고 영상도 틀지 않는다.
const Hero=(()=>{
 const STEP=3000,HOLD=8000,TEN=['binge','laugh','talk','v','past','stop','first','yeo','relay'];
 // 큰 제목에서 굵게 보일 끝 토막(디자인의 표). 없거나 맞지 않으면 가운데에 가까운 띄어쓰기에서 나눈다.
 const ENDS={whothis:'왜 이제 봤지?',first:'그 초에',cup:'하나',kin:'멈춘 러비',binge:'한 편 더 볼까요?',yeo:'이름도 몰랐는데',laugh:'큰 열매로',v:'맞혀 봐',past:'거꾸로 감기',talk:'주고받는 답장',stop:'멈췄어?',relay:'너야'};
 let box=null,host=null,slides=[],index=0,timer=0,film=null,seen=false,hover=false,until=0,runAt=0,runFor=0,left=0,turn=0;
 const q=s=>box.querySelector(s),live=()=>!!box&&box.isConnected&&!box.hidden&&!$('flow').hidden&&!$('myhome').hidden;
 const today=()=>{const d=new Date();return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate()};
 function shuffle(list,seed){const a=list.slice();let s=seed>>>0;const r=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};for(let i=a.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
 // 놀이 이름과 소개는 놀이 메뉴와 같은 자료(/v5/limone/arcade.js)에서 읽는다. main.js 가 이미 받은 것이라 새로 받지 않는다.
 async function pick(){
  const {MENU,catalog,menuName,descOf}=await import('/v5/limone/arcade.js'),clips=new Map(Arcade.examples().map(x=>[x.id,x.clip])),names=new Set(),at=id=>TEN.indexOf(id)+1||99;
  const all=MENU.flatMap(x=>x[2]).filter(id=>catalog.has(id)&&clips.has(id)).sort((a,b)=>at(a)-at(b)).filter(id=>{const n=menuName(catalog.get(id));return !names.has(n)&&names.add(n)});
  return shuffle(all.slice(0,10),today()).slice(0,5).map(id=>({id,name:menuName(catalog.get(id)),title:id==='whothis'?T('whoBannerTitle'):descOf(catalog.get(id)),clip:clips.get(id)}))
 }
 function build(){
  if(box)return;
  box=LT.el('section','hero guestHero playHero');box.id='todayHero';box.setAttribute('aria-label',T('plays'));
  box.innerHTML='<div class="heroFilm"><div class="heroStill" aria-hidden="true"></div><div class="heroSlot2"></div></div>'
   +'<div class="heroText"><small class="kicker"><i></i> <span></span><b class="pick"></b></small><h1></h1><span class="heroBtns"></span></div>'
   +'<div class="heroDots" role="tablist"></div>';
  q('.pick').textContent=T('lovetreePick');
  box.addEventListener('pointerenter',e=>{if(e.pointerType!=='mouse')return;hover=true;clearTimeout(timer);left=Math.max(0,runFor-(Date.now()-runAt));cur()?.classList.add('pause')});
  box.addEventListener('pointerleave',e=>{
   if(e.pointerType!=='mouse')return;hover=false;if(reduced()||document.hidden||slides.length<2)return;
   if(until-Date.now()>left){schedule();return}
   cur()?.classList.remove('pause');runAt=Date.now()-(runFor-left);clearTimeout(timer);timer=setTimeout(next,left)
  });
  box.addEventListener('pointerdown',e=>{if(!e.target.closest('.heroDots'))schedule(HOLD)});
  let x0=null;box.addEventListener('touchstart',e=>{x0=e.touches[0].clientX},{passive:true});
  box.addEventListener('touchend',e=>{if(x0==null)return;const dx=e.changedTouches[0].clientX-x0;x0=null;if(Math.abs(dx)>48&&slides.length>1){index+=dx<0?1:-1;paint();schedule(HOLD)}},{passive:true});
  new IntersectionObserver(([e])=>{seen=e.intersectionRatio>=.5;if(seen)roll();else film?.pause?.()},{threshold:[0,.5,1]}).observe(box);
  document.addEventListener('visibilitychange',()=>{if(!live())return;if(document.hidden)film?.pause?.();else roll();schedule()});
  setInterval(()=>{if(live()&&seen){if(free()){if(!film)roll()}else if(film){film.drop?.();film=null}}},1500)      // 담기 창 · 놀이판이 뜨면 거두고, 닫히면 다시 튼다
 }
 function headline(s){
  const h=q('h1'),title=String(s.title||''),b=new URLSearchParams(location.search).get('font')!=='a';box.classList.toggle('fontB',b);
  if(!b){h.classList.remove('compact');const em=LT.el('em','',title);if(title.length>9)em.classList.add('long');h.replaceChildren(em);return}
  let key=ENDS[s.id];
  if(!key||!title.endsWith(key)){const mid=title.length/2,cut=[...title.matchAll(/\s+/g)].map(m=>m.index+1).sort((x,y)=>Math.abs(x-mid)-Math.abs(y-mid))[0];key=cut?title.slice(cut):title}
  const lead=title.slice(0,title.length-key.length);h.replaceChildren(LT.el('span','',lead),LT.el('strong','',key));h.classList.toggle('compact',Math.max(lead.trim().length,key.length)>10)
 }
 // 3 ~ 8초: 쿵한 초의 4초 앞부터. 쿵한 초가 없으면 처음 8초.
 const brief=c=>{if(!(c.hit>0))return {id:c.id,start:c.start||0,hit:0,end:(c.start||0)+8,whole:false};const s=Math.max(0,c.hit-4);return {id:c.id,start:s,hit:c.hit,end:Math.max(s+3,Math.min(c.end>0?c.end:c.hit+4,c.hit+4)),whole:false}};
 const free=()=>live()&&seen&&!Composer.on&&!Arcade.on&&!Planting.on&&!document.hidden&&!document.querySelector('dialog[open]');
 function roll(){
  if(!free()||reduced()||typeof makePlayer!=='function'){film?.pause?.();return}
  film??=makePlayer(q('.heroSlot2'),{quiet:()=>true,state(){},tick(){},end(){if(slides[index])film?.play(brief(slides[index].clip))},fail(){film?.drop?.();film=null}});
  film.play(brief(slides[index].clip))
 }
 function paint(){
  index=(index%slides.length+slides.length)%slides.length;const s=slides[index],go=LT.button('primary','▶ \u00a0'+T('tryNow'),e=>{e.stopPropagation();Arcade.open(s.id)});
  q('.kicker span').textContent=s.name;headline(s);q('.heroBtns').replaceChildren(go);
  // 그림은 바탕 그림으로 깐다: 바깥 그림이 늦어도 첫 화면 불러오기를 붙잡지 않는다.
  q('.heroStill').style.backgroundImage='url("https://i.ytimg.com/vi/'+encodeURIComponent(s.clip.id)+'/hq720.jpg")';
  const held=q('.heroDots').contains(document.activeElement);
  q('.heroDots').replaceChildren(...slides.map((x,i)=>{
   const d=LT.button('','',e=>{e.stopPropagation();index=i;paint();schedule(HOLD)},x.name);d.setAttribute('role','tab');d.setAttribute('aria-selected',String(i===index));d.classList.toggle('done',i<index);d.append(LT.el('i'));return d
  }));
  if(held)cur()?.focus({preventScroll:true});roll()
 }
 const cur=()=>q('.heroDots button[aria-selected=true]');
 const next=()=>{if(live()&&slides.length>1&&box.getBoundingClientRect().bottom>0){index++;paint()}schedule()};
 function schedule(wait=0){
  if(wait===HOLD)until=Date.now()+HOLD;wait=Math.max(STEP,until-Date.now());clearTimeout(timer);if(!live())return;const d=cur();
  if(reduced()||document.hidden||slides.length<2){d?.classList.add('stop');return}
  if(d){d.classList.remove('run','pause','stop');d.style.setProperty('--wait',wait+'ms');void d.offsetWidth;d.classList.add('run')}
  runAt=Date.now();runFor=wait;if(hover){left=wait;d?.classList.add('pause');return}
  timer=setTimeout(next,wait)
 }
 async function place(at){
  if(!at||Store.trees.length)return;
  const mark=++turn;host=at;if(!slides.length){let got=[];try{got=await pick()}catch{}if(mark!==turn||Store.trees.length)return;slides=got}
  if(!slides.length){host.hidden=true;return}
  build();host.hidden=box.hidden=false;if(box.parentElement!==host)host.replaceChildren(box);paint();schedule()
 }
 function clear(){++turn;clearTimeout(timer);film?.drop?.();film=null;if(box)box.hidden=true;if(host)host.hidden=true}
 return {place,clear,get el(){return box},get slides(){return slides}}
})();
