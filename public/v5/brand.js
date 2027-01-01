'use strict';
// 로고 옆 캐릭터 = 메인 색(4판 · 지시서 95-8). 새로 열 때마다 일곱 친구가 돌아가며 나오고, 강조색(--brand)도 그 친구 색이 된다.
//   - 한 번 들어와 있는 동안(이 탭)에는 바뀌지 않는다. 바로 전과 같은 친구는 연달아 나오지 않고, 일곱 번 열면 일곱이 다 나온다.
//   - 나의 공간 > 내 친구에서 한 명을 붙박아 둘 수 있다(기본은 매번 바뀌기).
//   - 서버 일은 없다. 그림은 이 파일 안의 작은 SVG 이고(폰의 레몬 로고와 같은 크기 · 같은 모양), 화면 안에서만 바꾼다.
//   - 색을 바꾸려면 ALL 의 색 값 하나만 고치면 된다. 색은 단추 · 강조 글씨 · 재생바에만 쓰고 바탕은 칠하지 않는다.
const Brand=(()=>{
 // [그림 이름, 이름 열쇠(limone/lang), 색, 몸 빛깔 셋(밝은 · 가운데 · 짙은), 반짝임, 볼]
 const ALL=[
  ['wave','remi','#ffe04d',['#fff073','#ffdc37','#ffbf29'],'#fffab4','#ff9065'],
  ['heart','rosie','#ff8fb1',['#ffc6d6','#ff8fb1','#f0648f'],'#ffe6ec','#ff5f86'],
  ['sleep','luna','#b9a8ff',['#ded5ff','#b9a8ff','#917bee'],'#f0ecff','#ff9ec0'],
  ['laugh','pangi','#ffb35c',['#ffd9a3','#ffb35c','#f58a2e'],'#ffedd1','#ff7a59'],
  ['glasses','lime','#d6f77a',['#f0ffb8','#d6f77a','#a8d748'],'#faffe0','#ff9d6e'],
  ['phones','moni','#7fe0c8',['#bdf4e6','#7fe0c8','#4cc2a6'],'#e0fbf4','#ff9d8a'],
  ['rewind','tori','#8fb8ff',['#c8ddff','#8fb8ff','#5d91f0'],'#e6efff','#ff9ab0']];
 const ids=ALL.map(a=>a[0]),of=id=>ALL.find(a=>a[0]===id)||ALL[0],root=document.documentElement;
 const get=(s,k)=>{try{return s.getItem('lt72.'+k)}catch{return null}},set=(s,k,v)=>{try{v==null?s.removeItem('lt72.'+k):s.setItem('lt72.'+k,v)}catch{}};
 const INK='#2e201a';
 const eyes='<g fill="'+INK+'"><ellipse cx="19" cy="32" rx="2.5" ry="3.6"/><ellipse cx="35" cy="31" rx="2.5" ry="3.6"/></g>',smile='<path d="M24 35q3.5 5 7-.5" fill="none" stroke="#302218" stroke-width="2" stroke-linecap="round"/>';
 // 친구마다 다른 곳: 눈 · 입 · 작은 표시 하나
 const FACE={
  wave:eyes+smile,
  heart:eyes+smile+'<path d="M44 51c-6.200-4.100-8.300-7-8.300-9.700a3.900 3.900 0 0 1 8.300-1.500a3.900 3.900 0 0 1 8.300 1.500c0 2.700-2.100 5.600-8.300 9.700Z" fill="#e8315f" stroke="#fff" stroke-width="1.300" stroke-linejoin="round"/>',
  sleep:'<g fill="none" stroke="'+INK+'" stroke-width="2" stroke-linecap="round"><path d="M15.500 32q3.500 3.200 7 0"/><path d="M31.500 31q3.500 3.200 7 0"/><path d="M25.500 36.500q2 1.800 4-.2"/></g><path d="M5 6a7 7 0 1 0 9.500 9.500a6.200 6.200 0 0 1-9.500-9.500Z" fill="#ffe9a8"/>',
  laugh:'<g fill="none" stroke="'+INK+'" stroke-width="2.200" stroke-linecap="round"><path d="M15.500 33.500q3.500-4.600 7 0"/><path d="M31.500 32.500q3.500-4.600 7 0"/></g><path d="M22.500 36q5 7.600 10-.6Z" fill="#5a2414" stroke="#5a2414" stroke-width="1.200" stroke-linejoin="round"/>',
  glasses:eyes+smile+'<g fill="#ffffff38" stroke="'+INK+'" stroke-width="1.800"><circle cx="19" cy="32" r="5.800"/><circle cx="35" cy="31" r="5.800"/></g><path d="M24.800 31.600L29.200 31.300" stroke="'+INK+'" stroke-width="1.800"/>',
  phones:eyes+smile+'<path d="M5 31C6 15 22 8.500 34 11.500Q47 14 50 28" fill="none" stroke="#3a3550" stroke-width="3.200" stroke-linecap="round"/><rect x="0.500" y="27" width="7.500" height="14" rx="3.600" fill="#3a3550"/><rect x="47" y="24" width="7.500" height="14" rx="3.600" fill="#3a3550"/>',
  rewind:eyes+smile+'<circle cx="44" cy="45" r="7.600" fill="#fff"/><path d="M44.200 45l5.200-3.600v7.200ZM38.600 45l5.200-3.600v7.200Z" fill="#3f6fd6"/>'};
 let made=0;
 // 작은 얼굴 하나(SVG 글). 폰의 레몬 로고(limone/assets/mark.svg)와 몸 · 잎 · 크기가 같다.
 function svg(id){
   const [k,,,g,hl,cheek]=of(id),z='bz'+(++made);
   return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 56"><defs><linearGradient id="'+z+'" x1=".2" y1=".1" x2=".7" y2=".9"><stop stop-color="'+g[0]+'"/><stop offset=".67" stop-color="'+g[1]+'"/><stop offset="1" stop-color="'+g[2]+'"/></linearGradient></defs>'+
     '<path d="M26 16Q21 1 47 3Q43 17 26 16" fill="#79c754"/><path d="M26 16Q32 10 41 7Q34 14 26 16" fill="#429955"/>'+
     '<path d="M6 30C8 17 23 11 34 15Q43 17 47 25Q55 28 51 34Q48 36 46 41C39 55 20 55 9 45Q-2 42 3 35Z" fill="url(#'+z+')"/>'+
     '<path d="M13 26q2-4 8-6" fill="none" stroke="'+hl+'" stroke-width="3.400" stroke-linecap="round"/>'+
     '<g fill="'+cheek+'"><ellipse cx="13.700" cy="36.500" rx="3.300" ry="2"/><ellipse cx="40.300" cy="35.500" rx="3.300" ry="2"/></g>'+FACE[k]+'</svg>'
 }
 const src=id=>'data:image/svg+xml,'+encodeURIComponent(svg(id));
 // 새로 열 때 한 번 뽑고, 앱 안에서 이동할 때는 유지한다.
 function next(last){
   let bag=[];
   try{bag=JSON.parse(get(localStorage,'brandBag')||'[]').filter(x=>ids.includes(x))}catch{}
   if(!bag.length||(bag.length===1&&bag[0]===last)){
     bag=[...ids];
     for(let i=bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[bag[i],bag[j]]=[bag[j],bag[i]]}
   }
   if(bag.at(-1)===last)bag.unshift(bag.pop());
   const id=bag.pop();
   set(localStorage,'brandBag',JSON.stringify(bag));set(localStorage,'brandLast',id);
   return id
 }
 const valid=id=>ids.includes(id)?id:'';
 let pin=valid(get(localStorage,'brandPin')),now=pin||next(get(localStorage,'brandLast'));
 // #790 번역 묶음: 친구 이름·안내·랜덤은 사전 열쇠로만 보여 준다(이 파일 앞에서 limone/lang/* 가 이미 붙는다). 열쇠는 2판과 같다(remi·rosie·luna·pangi·lime·moni·tori).
 const label=id=>globalThis.LANG?.[of(id)[1]]||of(id)[1];
 const title=globalThis.LANG?.myFriendPick||'';
 const hint=globalThis.LANG?.brandPickHint||'';
 function wear(id){
   now=id;root.style.setProperty('--brand',of(now)[2]);root.dataset.brand=now;
   // 5.1(data-mark)은 친구를 골라 두지 않았으면 로고 얼굴 그대로 가만히, 골라 뒀으면 그 친구 얼굴
   document.querySelectorAll('.logo img').forEach(i=>{const own=!pin&&i.dataset.mark;i.classList.toggle('one13',!!own);i.src=own||src(now)});
   const toggle=document.getElementById('brandToggle');
   if(toggle){
     toggle.title=hint+' · '+label(now);
     toggle.setAttribute('aria-label',toggle.title)
   }
   document.querySelectorAll('#brandChoices button,#brandPick button[data-friend]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.friend===pin))
 }
 function fix(id){
   pin=valid(id);set(localStorage,'brandPin',pin||null);
   set(localStorage,'brandHintSeen','1');document.getElementById('brandHint')?.remove();
   wear(pin||next(now));dispatchEvent(new Event('lt:friend'))      // #3183: 5.1 은 고른 친구를 계정에도 남긴다(taste.js)
 }
 // 비교 탭과 나의 공간에서도 같은 선택을 표시한다.
 window.addEventListener('storage',e=>{
   if(e.key==='lt72.brandHintSeen'&&e.newValue)document.getElementById('brandHint')?.remove();
   if(e.key!=='lt72.brandPin')return;
   pin=valid(e.newValue);
   wear(pin||valid(get(localStorage,'brandLast'))||now)
 });
 function mount(){
   wear(now);
   const toggle=document.getElementById('brandToggle');
   if(!toggle)return;
   const menu=document.createElement('div');
   menu.id='brandChoices';menu.hidden=true;menu.setAttribute('role','group');menu.setAttribute('aria-label',title);
   const random=globalThis.LANG?.brandRandom||'Random';
   for(const id of [...ids,'']){
     const b=document.createElement('button');
     b.type='button';b.dataset.friend=id;b.setAttribute('aria-pressed',pin===id);
     if(id){
       const img=document.createElement('img');img.alt='';img.src=src(id);b.append(img)
     }else{
       b.title=globalThis.LANG?.changeEveryTime||'';
       b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h1.5c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h1.5c2 0 3.6-1.6 5-3.6m5-5C16 7 16.8 6 18 6h2.5m-3-3 3 3-3 3"/></svg>'
     }
     b.append(id?label(id):random);
     b.onclick=()=>{fix(id);close(true)};
     menu.append(b)
   }
   toggle.closest('.logo').after(menu);
   if(!get(localStorage,'brandHintSeen')){
     const tip=document.createElement('button');
     tip.type='button';tip.id='brandHint';tip.textContent=hint;
     tip.onclick=()=>toggle.click();menu.after(tip);
     // 첫 방문에 한 번만 안내하고 이후에는 얼굴 옆 화살표를 남긴다.
     setTimeout(()=>tip.remove(),6500);
     document.addEventListener('pointerdown',e=>{if(!tip.contains(e.target))tip.remove()},{once:true,capture:true})
   }
   function close(back=false){
     menu.hidden=true;toggle.setAttribute('aria-expanded','false');
     if(back)toggle.focus({preventScroll:true})
   }
   function position(){
     const r=toggle.getBoundingClientRect();
     menu.style.top=r.bottom+12+'px';
     menu.style.left=Math.max(8,Math.min(r.left-10,root.clientWidth-menu.offsetWidth-8))+'px'
   }
   toggle.onclick=()=>{
     document.getElementById('brandHint')?.remove();set(localStorage,'brandHintSeen','1');
     if(!menu.hidden){close(true);return}
     menu.hidden=false;toggle.setAttribute('aria-expanded','true');position();
     menu.querySelector('[aria-pressed=true]').focus({preventScroll:true})
   };
   function outside(e){if(!menu.hidden&&!menu.contains(e.target)&&!toggle.contains(e.target))close()}
   document.addEventListener('pointerdown',outside,true);
   document.addEventListener('focusin',outside);
   document.addEventListener('keydown',e=>{
     if(menu.hidden)return;
     if(e.key==='Escape'){e.stopPropagation();close(true);return}
     if((e.key==='Home'||e.key==='End')&&menu.contains(e.target)){e.preventDefault();(e.key==='Home'?menu.firstElementChild:menu.lastElementChild).focus();return}      // #3063 묶음 3
     const move={ArrowLeft:-1,ArrowRight:1,ArrowUp:-4,ArrowDown:4}[e.key];
     if(move&&menu.contains(e.target)){
       e.preventDefault();const buttons=[...menu.children];
       buttons[(buttons.indexOf(e.target)+move+buttons.length)%buttons.length].focus()
     }
   },true);
   window.addEventListener('resize',()=>{if(!menu.hidden)position()});
   window.addEventListener('popstate',()=>close())
 }
 wear(now);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
 return {get now(){return now},get pin(){return pin},ids,src,color:id=>of(id)[2],nameKey:id=>of(id)[1],fix}
})();
