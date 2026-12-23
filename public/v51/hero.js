'use strict';
// #3000 묶음 B 나머지: 게스트 홈 hero — 2판 놀이 배너(hero.js)를 우리 v5 에 맞춰 새로 짬.
//   로그인 안 한 사람의 첫 화면(#myhome.guest > #flow > #heroSlot) 맨 위에 선다. 로그인한 사람의 홈은 그대로다.
//   글꼴 판: 주소 ?font=a → 큰 제목 한 덩어리(700). ?font=b 이거나 없음 → 한 구절만 친구 색으로 강조(320) — 2판 기본값은 b.
//   장 다섯은 실제 자료만 쓴다: 놀이 이름은 게임 32판(Arcade.name), 예시 순간은 그 놀이의 판(data.js boards) 첫 줄(Arcade.examples).
//   예시이므로 모두 '러브트리 추천'(lovetreePick) 표시 — 지어낸 회원·숫자는 없다(#3021 8번).
//   영상은 소리 없이 잠깐만(움직임 줄이기면 그림만). [바로 해 보기] 로 그 놀이를 열고, [대문 구경하기] 로 대문(#door)에 간다.
const Hero=(()=>{
 let box=null,hostEl=null,slides=[],index=0,fontB=true,timer=0,wait=0,film=null,seen=false;
 const fontB_=()=>new URLSearchParams(location.search).get('font')!=='a';
 const q=s=>box.querySelector(s);
 // 오늘의 다섯: 실제 예시 순간이 있는 놀이만. SITE.plays(대표 예시 다섯)에서 셋, 2판 새 놀이(7종)에서 둘을 먼저 채운다.
 function pick(){
  const list=typeof Arcade==='object'&&typeof Arcade.examples==='function'?Arcade.examples():[];
  const by=new Map(list.map(x=>[x.id,x]));
  const order=[...SITE.plays.map(p=>p[0]).slice(0,3),'whothis','first',...SITE.plays.map(p=>p[0]).slice(3),'past','person','cup','faces','kin',...list.map(x=>x.id)];
  const out=[],titles=new Set();
  for(const id of order){const x=by.get(id);if(!x||titles.has(x.title))continue;titles.add(x.title);out.push(x);if(out.length>=5)break}
  return out
 }
 function build(){
  if(box)return box;
  box=LT.el('section','hero guestHero playHero');box.id='todayHero';box.setAttribute('aria-label',T('plays'));
  box.innerHTML='<div class="heroFilm"><div class="heroStill" aria-hidden="true"></div><div class="heroSlot2"></div></div>'
   +'<div class="heroText"><small class="kicker"><i></i> <span></span><b class="pick"></b></small><h1></h1><span class="heroBtns"></span></div>'
   +'<div class="heroDots" role="tablist"></div>';
  q('.pick').textContent=T('lovetreePick');
  box.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')clearTimeout(timer)});
  box.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')schedule()});
  return box
 }
 // 제목을 두 토막으로: 띄어쓰기 가운데에 가장 가까운 자리, 없으면 글자 수 가운데(글에 따라 다르게 보이게).
 function split(title){
  const t=String(title||'');if(!t)return ['',''];
  const breaks=[];let at=0;
  for(const w of t.split(/(\s+)/)){at+=w.length;if(/^\s+$/.test(w))breaks.push(at)}
  if(breaks.length){const middle=t.length/2;const cut=breaks.sort((a,b)=>Math.abs(a-middle)-Math.abs(b-middle))[0];const a=t.slice(0,cut).trim(),b=t.slice(cut).trim();if(a&&b)return [a,b]}
  const a=Array.from(t),m=Math.ceil(a.length/2);return [a.slice(0,m).join(''),a.slice(m).join('')]
 }
 function headline(s){
  const h=q('h1');box.classList.toggle('fontB',fontB);
  if(!fontB){h.classList.remove('compact');const em=LT.el('em','',s.title);if(Array.from(s.title).length>9)em.classList.add('long');h.replaceChildren(em);return}
  const [a,b]=split(s.title),lead=LT.el('span','',a),strong=LT.el('strong','',b);
  h.replaceChildren(lead,strong);h.classList.toggle('compact',Math.max(a.length,b.length)>10)
 }
 // 3 ~ 8초: 쿵한 초의 4초 앞부터. 쿵이 없는 통째로는 처음 8초.
 const brief=c=>{const hit=Number.isFinite(c.hit)&&c.hit>0?c.hit:c.start||0,s=Math.max(0,hit-4);return {id:c.id,start:s,hit:Math.max(s,hit),end:Math.max(s+3,Math.min(c.end>0?c.end:hit+4,hit+4)),whole:false}}
 function seat(s){
  // 그림은 바탕 그림으로 깐다 — 바깥 그림이 늦어도 첫 화면 불러오기(load)를 붙잡지 않게.
  const still=q('.heroStill');
  still.style.backgroundImage='url("https://i.ytimg.com/vi/'+encodeURIComponent(s.clip.id)+'/hq720.jpg")';
  if(film){film.drop?.();film=null}
  if(reduced()||typeof makePlayer!=='function'||!seen)return;
  try{
   const mine=s;
   film=makePlayer(q('.heroSlot2'),{quiet:()=>true,state(){},tick(){},end(){if(film&&slides[index]===mine)film.play(brief(mine.clip))},fail(){film?.drop?.();film=null}});
   film.play(brief(s.clip))
  }catch{film=null}
 }
 function paint(){
  if(!slides.length)slides=pick();
  if(!slides.length){if(box)box.hidden=true;return}
  box.hidden=false;fontB=fontB_();index=(index%slides.length+slides.length)%slides.length;
  const s=slides[index];
  q('.kicker span').textContent=s.title;headline(s);
  const go=LT.el('button','primary','▶ \u00a0'+T('tryNow'));go.type='button';go.onclick=e=>{e.stopPropagation();if(typeof Arcade==='object')Arcade.open(s.id)};
  const door=LT.el('a','heroLink heroDoor',T('heroDoor'));door.href='/v51/door';door.onclick=e=>{e.preventDefault();e.stopPropagation();if(typeof LT.go==='function')LT.go('/door');else location.href='/v51/door'};
  q('.heroBtns').replaceChildren(go,door);
  q('.heroDots').replaceChildren(...slides.map((x,i)=>{
   const d=LT.el('button');d.type='button';d.setAttribute('role','tab');d.setAttribute('aria-selected',String(i===index));d.classList.toggle('done',i<index);d.ariaLabel=x.title;d.append(LT.el('i'));
   d.onclick=e=>{e.stopPropagation();index=i;paint()};return d
  }));
  seat(s);schedule()
 }
 // 3초마다 저절로 다음 장(마우스를 올려 둔 동안은 멈춤, 움직임 줄이기면 자동으로 넘기지 않음).
 function schedule(){
  clearTimeout(timer);if(!box||box.hidden||reduced()||slides.length<2)return;
  const d=q('.heroDots button[aria-selected=true]');
  if(d){d.classList.remove('run');d.style.setProperty('--wait','5000ms');void d.offsetWidth;d.classList.add('run')}
  timer=setTimeout(()=>{if(!box||box.hidden)return;index=(index+1)%slides.length;paint()},5000)
 }
 function watch(){
  if(!box||seen)return;
  if(typeof IntersectionObserver!=='function'){seen=true;return}
  new IntersectionObserver(([e])=>{const on=e.intersectionRatio>=.5;if(on&&!seen){seen=true;if(slides.length)seat(slides[index])}if(!on&&film){film.pause?.()}else if(on&&film){film.resume?.()}},{threshold:[0,.5,1]}).observe(box)
 }
 // 게스트 홈에 앉힌다. Arcade(놀이 자료)가 아직 안 실렸으면 잠깐 기다렸다 다시 앉힌다.
 function place(host){
  if(!host||Store.trees.length)return;
  build();hostEl=host;host.hidden=false;if(box.parentElement!==host)host.replaceChildren(box);
  slides=pick();
  if(!slides.length){box.hidden=true;clearTimeout(wait);wait=setTimeout(()=>{if(box&&box.parentElement&&!$('flow').hidden&&!Store.trees.length)place(host)},160);return}
  if(box.hidden!==true||!box.childElementCount)box.hidden=false;
  paint();watch()
 }
 function clear(){
  clearTimeout(timer);clearTimeout(wait);if(film){film.drop?.();film=null}
  if(box)box.hidden=true;if(hostEl)hostEl.hidden=true
 }
 return {place,clear,pick,get el(){return box},get slides(){return slides}}
})();
