'use strict';
// 모든 화면이 함께 쓰는 것: 그림, 알림말, 밝기, 화면 옮기기, 가입
Object.assign(iconPaths,{
 bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Zm4 5h4"/>',
 heart:'<path d="M12 20.5s-7.6-4.6-9.2-9.4C1.600 7.700 3.700 4.500 7 4.500c2 0 3.700 1 5 2.900 1.300-1.900 3-2.900 5-2.900 3.300 0 5.400 3.200 4.200 6.600-1.600 4.800-9.200 9.400-9.200 9.400Z"/>',
 talk:'<path d="M4 5h16v11H10l-6 4Z"/>'
});
globalThis.globalIcon=icon;
Object.assign(iconPaths,{
 pen:'<path d="M4 20l1-5L16 4l4 4L9 19Z"/>',
 cut:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
 sun:'<path d="M8 12a4 4 0 1 0 8 0 4 4 0 1 0-8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
 moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>'
});
// 머리줄 메뉴의 그림(2판과 같은 열쇠: 집 · 눈 · 나무 · 놀이 · 사람 · 더하기 · 잎)
Object.assign(iconPaths,{
 tree:'<path d="M12 21v-7M12 14c-3.3 0-6-2.3-6-5.3C6 5.6 8.7 3 12 3s6 2.6 6 5.7c0 3-2.7 5.3-6 5.3ZM8.5 21h7"/>',
 home:'<path d="M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4Z"/>',
 eyes:'<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17M15.5 8.5l-2 5-5 2 2-5Z"/>',
 game:'<path d="M7.5 7.5h9a5 5 0 0 1 4.8 6.2l-.6 2.5a2.3 2.3 0 0 1-4 .9L15 15H9l-1.7 2.1a2.3 2.3 0 0 1-4-.9l-.6-2.5A5 5 0 0 1 7.5 7.5ZM8 9.8v3M6.5 11.3h3M15.5 10.5v.1M17.5 12.5v.1"/>',
 leaf:'<path d="M12 21v-9M12 14C6 14 4 10 4 5c5 0 8 3 8 9ZM12 11c0-5 3-7 8-7 0 5-3 8-8 8"/>',
 more:'<path d="M12 5v14M5 12h14"/>',
 people:'<path d="M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 1 0 0 7M2.5 20c.5-3.8 3.1-6 6.5-6s6 2.2 6.5 6M16 4.3a3.3 3.3 0 0 1 0 6.4M18 14.3c2 .8 3.2 2.8 3.5 5.7"/>'
});
const LEMONS=['wave','heart','sleep','laugh','glasses','phones'];
// 머리줄 계정 단추(#meGo)의 작은 얼굴: 레몬 이름 → limone/assets 의 친구 파일 이름
const FACE_FILE={wave:'remi',heart:'rosie',sleep:'luna',laugh:'pangi',glasses:'lime',phones:'moni',rewind:'tori'};
const faceSmall=id=>'/v5/limone/assets/'+(FACE_FILE[id]||'remi')+'_'+(devicePixelRatio>1.2?96:64)+'.png';
const LT=(()=>{
 const el=(tag,cls,text)=>makeNode(tag,cls,text);
 const button=(cls,text,act,label)=>{const b=el('button',cls,text);b.type='button';b.onclick=act;if(label)b.ariaLabel=label;return b};

 // 그림은 유튜브 주소 그대로. 큰 그림이 없으면 있는 것으로 바꾼다. 유튜브가 아닌 순간은 종류별 그림·사진으로 채운다.
 const MEDIA_ICON={video:'<path d="M9 7l8 5-8 5Z"/>',photo:'<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M5 17l5-4 3 2 3-3 3 3"/>',link:'<path d="M9 15l6-6M10 8h6v6"/>',tiktok:'<path d="M9 15l6-6M10 8h6v6"/>',vimeo:'<path d="M9 15l6-6M10 8h6v6"/>',text:'<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 12h8M8 15h5"/>'};
 function mediaKind(m){return m&&m.kind?m.kind:(m&&m.id&&/^[\w-]{11}$/.test(String(m.id))?'youtube':'text')}
 function mediaPlaceholder(kind){return 'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f4efe6"/><g transform="translate(136 66)" fill="none" stroke="#8a7566" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'+(MEDIA_ICON[kind]||MEDIA_ICON.text)+'</g></svg>')}
 function mediaSrc(m,big=false){const kind=mediaKind(m),safe=u=>typeof u==='string'&&(/^https?:\/\//i.test(u)||u.startsWith('/api/media/'))?u:'';if(kind==='youtube')return 'https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/'+(big?'hq720':'mqdefault')+'.jpg';if(kind==='photo'){const src=safe(m.url);if(src)return src}const poster=safe(m.poster)||safe(m.mediaMetadata?.thumbnail);return poster||mediaPlaceholder(kind)}
 function pic(img,m,big=false,first=''){
   const kind=mediaKind(m);
   if(kind!=='youtube'){
     const fb=mediaPlaceholder(kind);
     img.onerror=()=>{img.onerror=null;if(img.src!==fb)img.src=fb};
     img.onload=null;img.draggable=false;img.src=mediaSrc(m,big);return img
   }
   const base='https://i.ytimg.com/vi/'+m.id+'/',line=[big?'maxresdefault':'hq720',big?'hqdefault':'mqdefault'];
   if(m.thumb)line.shift();
   if(first)line.unshift(first);
   const next=()=>{const k=line.shift();if(k)img.src=base+k+'.jpg';else img.onerror=img.onload=null};
   img.onerror=next;
   img.onload=()=>{if(img.naturalWidth<=120)next()};
   img.draggable=false;next();return img
 }
 function stack(moments,tall=false,n=3){
   const box=el('span','stack');
   moments.slice(0,n).reverse().forEach(m=>{
     const card=el('i'),look=tall&&m.tall,img=pic(Object.assign(el('img'),{alt:''}),m,false,look&&look[0]);
     if(look)img.style.cssText='--z:'+look[1]+';--p:'+look[2]+'%;--o:'+(look[3]??50)+'%';
     card.append(img);box.append(card)
   });
   box.dataset.n=Math.min(n,moments.length);return box
 }
 const lemon=id=>'/v5/lemon/'+(LEMONS.includes(id)?id:LEMONS[0])+'.png';
 // 순간의 이름: 한마디, 없으면 메모, 그것도 없으면 영상 제목
 const line=m=>m.note.trim()||m.memo||m.videoTitle||'';
 const time=m=>m.whole?'':cutTime(m.start)+' ~ '+cutTime(m.end);
 // 30개가 한 그루. 31번째는 2번째 그루의 첫째.
 const count=n=>T('treeCount',n)+(n<=30?' / 30':'');
 const talks=n=>n?T('commentsN',n):'';
 const join2=(...a)=>a.filter(Boolean).join(' · ');
 // 첫 순간을 심은 날이 1일째
 function days(first){
   if(!first)return '';
   const day=t=>{const d=new Date(t);return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5};
   return T('dayN',day(Date.now())-day(first)+1)
 }
 function ago(t){
   const m=Math.floor((Date.now()-t)/6e4);
   return m<1?T('justNow'):m<60?T('minutesAgo',m):m<1440?T('hoursAgo',Math.floor(m/60)):m<1440*31?T('daysAgo',Math.floor(m/1440)):m<1440*365?T('monthsAgo',Math.floor(m/1440/30)):T('yearsAgo',Math.floor(m/1440/365))
 }

 let toastTimer=0;
 // act: [글, 할 일] 이 있으면 단추 하나를 붙인다(되돌리기).
 function toast(text,act=null){
   const t=$('toast');t.textContent=text;if(act)t.append(button('',act[0],()=>{try{t.hidePopover()}catch{}act[1]()}));
   try{if(t.matches(':popover-open'))t.hidePopover();t.showPopover()}catch{}
   clearTimeout(toastTimer);toastTimer=setTimeout(()=>{try{t.hidePopover()}catch{}},act?6000:2300)
 }
 const isLight=()=>document.documentElement.dataset.theme==='light';
 function paintLight(){document.querySelectorAll('[data-do=light]').forEach(b=>{b.innerHTML=icon(isLight()?'moon':'sun');b.ariaLabel=b.title=isLight()?T('dark'):T('light')})}
 function light(to=isLight()?'dark':'light'){
   document.documentElement.dataset.theme=to;storeLocal('theme',to);paintLight()
 }

 // 홈의 놀이 다섯. 나머지는 대문의 놀이 상자에 있다.
 function plays(host){
   host.replaceChildren(...SITE.plays.map(([id,k])=>{
     const b=el('button','play '+k),img=el('img');
     img.src=lemon(k);img.alt='';b.append(img,el('strong','',Arcade.name(id)));
     b.onclick=()=>Arcade.open(id);b.ariaLabel=T('lovetreePick')+' · '+Arcade.name(id);return b
   }))
 }

 // #3000 묶음 F: 대문 모듈(door.js)이 아직 다 실리기 전에 놀이 창을 열어도 멈추지 않게 Door 를 가려서 부른다.
 function quiet(){if(globalThis.Door)Door.rest();TreePage.rest();Reel.rest();Places.drop()}
 // 화면: 홈 '/'(들어오지 않았으면 대문), 대문 '/door', 나의 공간 '/space', 트리 '/tree?t=번호'(받은 링크는 ?g=), 심기 전 '/new', 방금 끝낸 놀이 '/result', 랜덤 '/mix', 둘이 하는 방 '/room?k='
 // #3063 M0: 5(/v5/)와 5.1 미리 보기(/v51/)가 같은 코드를 쓴다 — 지금 주소에 맞춰 밑주소를 고른다.
 const base=()=>location.pathname==='/v51'||location.pathname.startsWith('/v51/')?'/v51':'/v5';
 const route=()=>location.pathname.replace(/^\/(?:v5|v51)(?=\/|$)/,'')||'/',at=p=>p.startsWith('/')?base()+p:p;
 const place=()=>{const r=route();if(r.startsWith('/p/'))return 'person';
   return {'/door':'door','/room':'door','/space':'space','/tree':'tree','/new':'tree','/result':'tree','/mix':'tree','/moments':'reel','/trees':'trees','/lovees':'lovees'}[r]||'home'};
 const here=()=>route()+location.search;
 const open=()=>['/door','/room','/tree','/new','/result','/moments','/trees','/lovees'].includes(route())||route().startsWith('/p/');      // 가입하지 않고 보는 곳
 // #3060 A-1: 손님이 못 여는 곳 — 누르면 대문(첫 화면)에 그대로 두고 로그인 창을 띄운다.
 // 대문 · 놀이 해 보기 · 예시 트리(러브트리 추천) · 받은 공유 링크(/tree)는 손님도 열린다.
 // 지금 v5 에 있는 길은 /moments(순간) · /trees(트리) · /lovees(러비) · /p/<이름> 이고,
 // 나머지(검색·순위·쇼츠·러비 한 명)는 화면이 생기면 같은 잠금을 타도록 미리 적어 둔다.
 const LOCK=['/moments','/reel','/shorts','/rank','/trees','/lovees','/find','/lovee'];
 const locked=()=>!Store.nick&&(LOCK.includes(route())||route().startsWith('/p/'));
 function go(path,opt){history.pushState({inside:true,...(opt?.from?{from:opt.from}:{})},'',at(path));show(opt)}
 function swap(path,opt){history.replaceState({inside:true,...(opt?.from?{from:opt.from}:{})},'',at(path));show(opt)}
 // 머리줄 계정 단추의 얼굴을 내 레몬으로 바꾼다(로그인했을 때만 보인다)
 function meFace(){
   const b=$('meGo');if(!b)return;const k=Store.nick?Store.me.characterId:'';if(b.dataset.k===k)return;b.dataset.k=k;
   if(!k){b.replaceChildren();return}
   const img=el('img');img.src=faceSmall(k);img.alt='';b.replaceChildren(img)
 }
 // #3060 A-6: 프로필(#meGo)을 누르면 [내 러비] · [나가기] 두 칸 메뉴가 뜬다.
 const shutQuick=()=>{const q=$('quickOut');if(q&&!q.hidden)q.hidden=true;const g=$('meGo');if(g)g.setAttribute('aria-expanded','false')};
 function quickMenu(){
   const q=$('quickOut');if(!Store.nick||!q)return me();
   if(!q.hidden){shutQuick();return}
   $('quickMe').textContent=T('menuMe');$('quickOutGo').textContent=T('logOut');
   q.hidden=false;$('meGo').setAttribute('aria-expanded','true');
 }
 function show(opt={}){
   shutQuick();
   if(typeof Ver==='object'&&Ver&&Ver.sync)Ver.sync();   // #3063 M0: 주소가 바뀐 뒤 현재 판 표시를 맞춘다
   const playView=route()==='/result'&&!!new URLSearchParams(location.search).get('play');   // #2896: 다른 기기의 서버 기록으로 연 결과 화면
   // #3060 A-1: 손님이 잠긴 곳으로 오면(주소로 바로 열어도) 첫 화면에 두고 로그인 창을 띄운다.
   if(locked()){history.replaceState(null,'',base()+'/');setTimeout(()=>join(),0)}
   // #3000 묶음 B 나머지: 게스트 홈('/')에서는 주소의 ?font=a|b 를 지우지 않는다(route 로만 판단).
   if(route()==='/new'&&!Store.draft()||route()==='/result'&&!Store.result()&&!playView||!Store.nick&&!open()&&route()!=='/'||route()==='/mix'&&!Store.trees.length)
     history.replaceState(null,'',base()+'/');
   // #3000 묶음 B 나머지: 로그인 안 한 첫 화면('/')은 게스트 홈(hero)이다 — 대문은 '/door' 로 따로 연다.
   const now=place(),door=now==='door'||!Store.nick&&now!=='tree'&&now!=='reel'&&now!=='home';
   document.title='LoveTree';
   $('door').hidden=!door;$('myhome').hidden=door;$('myhome').classList.toggle('guest',!Store.nick);
   $('flow').hidden=now!=='home';$('space').hidden=now!=='space';$('treePage').hidden=now!=='tree';$('reel').hidden=now!=='reel';
   $('treesPage').hidden=now!=='trees';$('loveesPage').hidden=now!=='lovees';$('personPage').hidden=now!=='person';
   $('menu').querySelector('[data-do=top]').classList.toggle('now',now==='home');
   $('menu').querySelector('[data-do=space]').classList.toggle('now',now==='space');$('menu').querySelector('[data-do=browse]').classList.toggle('now',now==='reel');
   $('menu').querySelector('[data-do=trees]').classList.toggle('now',now==='trees');$('menu').querySelector('[data-do=lovees]').classList.toggle('now',now==='lovees'||now==='person');
   if(now!=='reel')Reel.drop();
   if(now!=='tree')TreePage.drop();
   News.look();
   meFace();
   if(door){Door.draw();if(opt.part)Door.show(opt.part,opt.tab);if(route()==='/room'&&!Arcade.on)Arcade.room(new URLSearchParams(location.search).get('k')||'');return}
   Door.drop();
   if(now==='home')Home.draw();else if(now==='space')Space.draw(opt.land);else if(now==='reel')Reel.draw(opt.range);
   else if(now==='trees')Places.trees();else if(now==='lovees')Places.lovees();else if(now==='person')Places.person(decodeURIComponent(route().slice(3)));
   else TreePage.open(here(),opt)
 }
 // 담기 창은 기록 한 칸을 차지한다. 닫으면 그 칸을 거두고, 다른 화면으로 가면 그 칸을 바꾼다.
 let after=null;
 function leave(path,opt){
   Composer.shut();
   if(path&&path!==here())swap(path,opt);else{after=opt||{};history.back()}
 }
 window.addEventListener('popstate',()=>{
   if(location.hash)return;
   if(Composer.on&&Composer.step()){history.pushState({inside:true,compose:true},'',location.href);return}
   document.querySelectorAll('dialog[open]').forEach(d=>d.close());
   Composer.shut();Planting.shut();
   if(history.state?.arcade&&Arcade.back()){after=null;return}
   Arcade.shut();
   const opt=after||{};after=null;show(opt)
 });
 async function copy(url){
   try{await navigator.clipboard.writeText(url);toast(T('linkCopied'))}
   catch{toast(T('couldntCopyTheLink'))}
 }
 // [보내기]: 어디서 눌러도 트리 페이지 주소
 const treeLink=key=>location.origin+base()+'/tree?t='+key;
 const send=key=>copy(treeLink(key));

 // 가입: who(구글 · 이메일) → nick(별명). job.run 은 들어온 뒤에 할 일이고, 갈 곳 {path, at} 을 돌려준다.
 let job=null,busy=false;
 function join(next=null){
   quiet();job=next;
   const d=$('join'),tree=next?.tree;
   d.classList.toggle('low',!!next?.planted);$('sprout').hidden=!tree||!!next?.planted;$('joinLemon').src=lemon(tree?'heart':'wave');
   if(tree)d.querySelector('.stack').replaceWith(stack(tree.moments.slice().reverse()));
   $('joinName').textContent=tree?T('plantInMySpace'):T('logIn');$('nickGo').textContent=tree?T('plant'):T('enter');$('joinLemon').hidden=!!next?.planted;
   d.dataset.step='who';if(!d.open)d.showModal()
 }
 // 2 연결: 4.x 서버에 붙어 있으면 별명 대신 4.x 로그인으로 간다(구글·이메일 고르기는 그 화면에서). 담아 둔 초안은 돌아와서 심는다.
 $('join').querySelectorAll('[data-who]').forEach(b=>b.onclick=()=>{if(account.server()){account.enter();return}$('join').dataset.step='nick';$('nickName').value='';$('nickName').focus()});
 $('join').querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   const name=$('nickName').value.trim();
   if(!name){$('nickName').focus();return}
   if(busy)return;
   busy=true;$('nickGo').disabled=true;
   $('sprout').querySelectorAll('path').forEach(p=>p.getAnimations().forEach(a=>{a.cancel();a.play()}));
   try{
     if(!Store.nick)await Store.enter(name);
     // 로그인만 해도, 담아 둔 초안은 함께 심는다.
     let spot=null;
     const mine=job?.planted&&job.tree.draft;
     if(Store.draft()&&!mine){const s=await Store.plantDraft();if(!['/tree','/result'].includes(route()))spot=s}
     if(job?.run)spot=await job.run();
     $('join').close();
     if(job?.planted){Planting.land(spot);return}
     if(spot)swap(spot.path,{at:spot.at});else show()
   }catch{toast(T('pleaseTryAgain'))}
   finally{busy=false;$('nickGo').disabled=false}
 };
 const login=()=>join();
 // 초안이나 놀이 결과를 심는다. 가입이 끼어도 같은 순간으로 간다.
 const plantSave=async tree=>(await (tree.made?Store.plantResult(tree):Store.plantDraft())).path.split('t=')[1];
 function plant(tree){
   // #3050: 손님이 심기를 누르면 바로 로그인 창을 띄운다.
   if(!Store.nick)return join({tree,planted:true,run:()=>plantSave(tree)});
   Planting.start(tree,()=>plantSave(tree),$('treeShape'))
 }
 // 남의 트리를 내 공간에 심는다.
 const take=(tree,from=$('treeShape'))=>{
   if(!Store.nick)return join({tree,planted:true,run:()=>Store.take(tree)});
   return Planting.start(tree,()=>Store.take(tree),from)
 };

 // #3034: 확인 창 하나 — 확인이면 true, 취소·닫기면 false.
 let askResolve=null;
 function ask(message,{title='',okLabel='',cancelLabel=''}={}){
   const d=$('ask');
   $('askTitle').textContent=title;$('askTitle').hidden=!title;$('askText').textContent=message;
   $('askYes').textContent=okLabel||T('ok2');$('askNo').textContent=cancelLabel||T('close');
   d.onclose=()=>{if(askResolve){const r=askResolve;askResolve=null;r(false)}};
   $('askNo').onclick=()=>{if(askResolve){const r=askResolve;askResolve=null;r(false)}d.close()};
   $('askYes').onclick=()=>{if(askResolve){const r=askResolve;askResolve=null;r(true)}d.close()};
   if(d.open)d.close();
   return new Promise(res=>{askResolve=res;d.showModal()})
 }
 document.querySelectorAll('[data-shut]').forEach(b=>{b.innerHTML=icon('close');b.onclick=()=>b.closest('dialog').close()});
 // 바깥을 눌러 닫기: 누르기와 떼기가 모두 바깥일 때만. 글을 끌어 고르다 바깥에서 놓아도 닫히지 않는다.
 document.querySelectorAll('dialog').forEach(d=>{
   const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)};
   let down=false;
   d.addEventListener('pointerdown',e=>{down=outside(e)});
   d.addEventListener('click',e=>{if(down&&outside(e))d.close();down=false})
 });
 $('join').addEventListener('close',()=>setTimeout(()=>{if(!$('join').open&&!$('door').hidden)Door.wake()},60));
 $('leave').onclick=async()=>{
   try{if(await Store.out()){$('me').close();swap('/')}}catch{toast(T('pleaseTryAgain'))}
 };
 // #3021 5·7번: 계정 설정의 동의 칸 — 반응할 때 내 나라 보이기(기본 꺼짐)·내 나라 고르기,
 // 취향 닮은 러비 찾기 참여(기본 꺼짐)·매칭에 쓸 내 공개 트리 고르기(최대 50).
 let meSettingsJob=0;
 async function paintMeSettings(opt={}){
  const box=$('meSettings');if(!box)return;
  const job=++meSettingsJob;
  box.replaceChildren();
  if(!Store.nick)return;
  let lib,consent=false,prefs={matchOn:false,treeIds:[]},country='',trees=[];
  try{
   lib=await import('/v5/limone/world.js');
   const got=await Promise.all([account.countryConsent(),account.matchPrefs(),account.myCountry(),account.matchTrees()]);
   consent=got[0]===true;prefs=got[1]&&typeof got[1]==='object'?got[1]:prefs;country=String(got[2]||'').toLowerCase();trees=Array.isArray(got[3])?got[3]:[];
  }catch{if(job===meSettingsJob&&box.isConnected)box.textContent=T('pleaseTryAgain');return}
  if(job!==meSettingsJob||!box.isConnected)return;
  const head=el('h3','','');head.id='meSettingsTitle';head.textContent=T('settingsConsent');box.append(head);
  // 내 나라 공개 동의(기본 꺼짐) + 내 나라 고르기(검색 가능, 고른 값은 계정 설정 prefs.country 에 저장)
  const cWrap=el('div','meSetting');
  const cLab=el('label','meCheck');
  const cInp=el('input');cInp.type='checkbox';cInp.id='meCountryConsent';cInp.checked=consent===true;
  cLab.append(cInp,el('span','',T('countryConsentLabel')));
  const cHint=el('p','meHint',T('countryConsentHint'));
  const field=el('div','meField');
  const fLabel=el('label','meFieldLabel',T('myCountry'));fLabel.htmlFor='meCountrySelect';
  const search=el('input','meSearch');search.type='search';search.id='meCountrySearch';search.placeholder=T('discoverSearchCountry');search.setAttribute('aria-label',T('discoverSearchCountry'));search.autocomplete='off';search.autocapitalize='off';search.spellcheck=false;
  const select=el('select');select.id='meCountrySelect';select.setAttribute('aria-label',T('myCountry'));
  const empty=el('p','meHint',T('discoverNoCountryHit'));empty.id='meCountryEmpty';
  const paintCountry=()=>{const got=lib.paintCountrySelect(select,country,search.value);empty.hidden=!(got.query&&got.count===0);select.disabled=false};
  paintCountry();
  search.oninput=paintCountry;
  select.onchange=async()=>{
   const want=select.value||'',before=country;country=want;select.disabled=true;
   try{const saved=await account.saveMyCountry(want);country=String(saved||'').toLowerCase();toast(T('countryChanged'));paintCountry()}
   catch{country=before;toast(T('pleaseTryAgain'));paintCountry()}
  };
  field.append(fLabel,search,select,empty);
  cInp.onchange=async()=>{const want=cInp.checked;cInp.disabled=true;try{const on=await account.saveCountryConsent(want);cInp.checked=on===true;toast(T('settingsSaved'))}catch{cInp.checked=!want;toast(T('pleaseTryAgain'))}finally{cInp.disabled=false}};
  cWrap.append(cLab,cHint,field);
  box.append(cWrap);
  // 취향 닮은 러비 찾기 참여 동의(기본 꺼짐) + 매칭에 쓸 내 공개 트리(최대 50)
  const mWrap=el('div','meSetting');mWrap.id='meMatchSettings';
  const mLab=el('label','meCheck');
  const mInp=el('input');mInp.type='checkbox';mInp.id='meMatchConsent';mInp.checked=prefs.matchOn===true;
  mLab.append(mInp,el('span','',T('matchConsentLabel')));
  const mHint=el('p','meHint',T('matchConsentHint'));
  const fs=el('fieldset','meTrees');fs.append(el('legend','',T('matchTreesLabel')));
  const openTrees=trees.filter(t=>t&&t.open===true&&typeof t.id==='string');
  let chosen=(Array.isArray(prefs.treeIds)?prefs.treeIds:[]).filter(id=>openTrees.some(t=>t.id===id));
  const boxes=[];
  const syncTrees=()=>{boxes.forEach(b=>{b.checked=chosen.includes(b.value)})};
  if(!openTrees.length)fs.append(el('p','meHint',T('matchNoPublicTrees')));
  else{
   const list=el('div','meTreeList');
   for(const t of openTrees){
    const row=el('label','meTreeRow');
    const cb=el('input');cb.type='checkbox';cb.value=t.id;cb.checked=chosen.includes(t.id);
    boxes.push(cb);
    cb.onchange=async()=>{
     const want=[...list.querySelectorAll('input:checked')].map(x=>x.value);
     if(want.length>50){cb.checked=false;toast(T('matchTreeLimit'));return}
     const before=[...chosen];chosen=want;
     try{const got=await account.saveMatchPrefs({treeIds:want});chosen=(Array.isArray(got.treeIds)?got.treeIds:[]).filter(id=>openTrees.some(t=>t.id===id));toast(T('settingsSaved'))}
     catch{chosen=before;toast(T('pleaseTryAgain'))}
     syncTrees();
    };
    row.append(cb,el('span','meTreeName',String(t.name||t.id)));
    list.append(row);
   }
   fs.append(list);
  }
  mInp.onchange=async()=>{
   const want=mInp.checked;mInp.disabled=true;
   try{const got=await account.saveMatchPrefs({matchOn:want,treeIds:chosen});mInp.checked=got.matchOn===true;toast(T('settingsSaved'))}
   catch{mInp.checked=!want;toast(T('pleaseTryAgain'))}
   finally{mInp.disabled=false}
  };
  mWrap.append(mLab,mHint,fs);
  box.append(mWrap);
  if(opt&&opt.focus==='match'){mWrap.scrollIntoView({block:'nearest'});mInp.focus({preventScroll:true})}
 }
 function me(opt={}){
   shutQuick();quiet();$('meName').textContent=Store.nick;$('mePic').src=lemon(Store.me.characterId);
   meFace();
   $('meLemons').replaceChildren(...LEMONS.map(k=>{
     const b=button('','',async()=>{try{await Store.lemon(k);me();show()}catch{toast(T('pleaseTryAgain'))}},k),img=el('img');
     img.src=lemon(k);img.alt='';b.append(img);b.setAttribute('aria-pressed',k===Store.me.characterId);return b
   }));
   void paintMeSettings(opt);
   if(!$('me').open)$('me').showModal()
 }
 // 링크 칸: 붙이면 바로 담기 창
 document.querySelectorAll('form.paste').forEach(f=>{
   const input=f.querySelector('input');
   const add=()=>{const url=input.value.trim();input.value='';Composer.open({url})};
   input.oninput=()=>{if(parseVideo(input.value))add()};
   f.onsubmit=e=>{e.preventDefault();add()}
 });
 const acts={light:()=>light(),login,me:quickMenu,add:()=>Composer.open(),top:()=>here()==='/'?Home.top():go('/'),
   door:()=>here()==='/door'?Door.go('hello'):go('/door',{part:'hello'}),games:()=>here()==='/door'?Door.go('friends'):go('/door',{part:'friends'}),
   browse:()=>{if(!Store.nick)return join();if(route()!=='/moments')go('/moments')},space:()=>{if(route()!=='/space')go('/space')},
   trees:()=>{if(!Store.nick)return join();if(route()!=='/trees')go('/trees')},lovees:()=>{if(!Store.nick)return join();if(route()!=='/lovees')go('/lovees')}};
 // 2판 머리줄: 메뉴 단추의 첫 칸(i)에 그림을 넣는다(집 · 눈 · 나무 · 놀이 · 사람 · 더하기 · 잎)
 const MENU_ICON={top:'home',browse:'eyes',trees:'tree',games:'game',lovees:'people',add:'more',space:'leaf'};
 document.querySelectorAll('#menu button').forEach(b=>{const i=b.querySelector('i');if(i&&MENU_ICON[b.dataset.do])i.innerHTML=icon(MENU_ICON[b.dataset.do])});
 document.querySelectorAll('[data-do]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();acts[b.dataset.do]()}));
 // #3060 A-6: 두 칸 메뉴 — [내 러비]는 원래 계정 창을 열고, [나가기]는 로그아웃한다. 밖을 누르면 닫는다.
 $('quickMe').onclick=()=>me();
 $('quickOutGo').onclick=async()=>{shutQuick();try{if(await Store.out())swap('/')}catch{toast(T('pleaseTryAgain'))}};
 document.addEventListener('click',e=>{const q=$('quickOut');if(!q||q.hidden)return;const t=e.target;if(!q.contains(t)&&!$('meGo').contains(t))shutQuick()});
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
   const q=$('quickOut');if(q&&!q.hidden){shutQuick();return}
   if(Planting.on)Planting.shut();else if(Composer.on){if(!Composer.step())leave()}else if(!Arcade.on)TreePage.escape()
 });

 // #3067: 서버가 /api/account 에 제대로 답하지 못하면(502 upstream_invalid_response·연결 실패) 본문이 빈 채 남지 않게
 // 다시 시도와 로그인 안내를 보여 준다.
 function showLoadFail(){
   const box=document.getElementById('loadFail');
   if(!box){toast(T('loadFailedBody'));return}
   // 안내는 실패할 때만 그린다(정상 화면에 숨은 한글 글자가 남지 않게).
   box.innerHTML='<div class="loadFailCard"><h1></h1><p></p><div class="loadFailActs"><button type="button" id="loadFailRetry" class="yes"></button><a id="loadFailLogin" class="line"></a></div></div>';
   box.querySelector('h1').textContent=T('loadFailedTitle');
   box.querySelector('p').textContent=T('loadFailedBody');
   const retry=box.querySelector('#loadFailRetry');retry.textContent=T('loadFailedRetry');retry.onclick=()=>location.reload();
   // #3073: 로그인 주소에도 지금 화면 언어를 붙인다(next 안의 ?lang 과 같은 값). #3075: 돌아올 자리(?lang 포함)는 이 탭에도 적어 둔다.
   const login=box.querySelector('#loadFailLogin');login.textContent=T('loadFailedLogin');login.href='/auth/login?next='+encodeURIComponent('/v5/?lang='+Lang.now)+'&lang='+encodeURIComponent(Lang.now);
   login.onclick=()=>{try{const here=location.pathname+location.search;if(here.startsWith('/v5/')||here.startsWith('/v51/'))sessionStorage.setItem('lt5.next',here)}catch{}};
   $('door').hidden=true;$('myhome').hidden=true;
   box.hidden=false;document.documentElement.classList.add('up');
 }
 // 심지 못한 순간을 다시 심어 보고, 심겼으면 알린다.
 const again=async()=>{const s=await Store.replant();if(!s)return;toast(T('gotSaved'),[T('viewIt'),()=>go(s.path,{at:s.at})]);if(['/','/space'].includes(route())&&!document.querySelector('dialog[open]'))show()};
 window.addEventListener('online',()=>void again());
 async function begin(){
   Places.mount();paintLight();document.querySelectorAll('.plays').forEach(plays);
   if(history.state?.compose||history.state?.big||history.state?.arcade)history.replaceState({inside:!!history.state.inside&&!history.state.root},'',location.href);
   // #3135: 5 에서 탈퇴를 기다리는 계정이면 5.1 의 되살리기 창으로 보낸다.
   try{await Store.load()}catch(e){if(e?.code==='account_delete_pending'){location.replace('/v51/');return}toast(T('cantOpenYourSpace'))}
   if(typeof ServerApi!=='undefined'&&ServerApi.trouble&&ServerApi.trouble()){showLoadFail();return}
   // 2 연결: 4.x 로그인에서 돌아왔다. 떠나기 전 자리로 가고, 담아 둔 초안이 있으면 함께 심는다.
   const back=account.back();
   // #3063: 로그인은 늘 /v5/ 로 돌아온다. 5.1 에서 떠났으면 그 판으로 옮겨 가고, 초안은 거기서 심는다.
   if(back.startsWith('/v51/')&&Store.nick&&location.pathname.startsWith('/v5/')){try{sessionStorage.setItem('lt5.next',back);location.replace(back);return}catch{}}
   if(back&&Store.nick){
     history.replaceState(null,'',back);
     if(Store.draft())try{const s=await Store.plantDraft();swap(s.path,{at:s.at});return}catch{toast(T('pleaseTryAgain'))}
   }
   const raw=location.hash.replace(/=+$/,'');
   if(raw){
     const id=Store.give(raw);
     if(!id)toast(T('cantOpenThisLink'));
     history.replaceState(null,'',at(id?'/tree?g='+id:'/'))
   }
   show();document.documentElement.classList.add('up');again();
   // #3021 6번: /v5/?cup=<번호> 로 열면 그 월드컵 화면을 연다.
   try{const cupId=new URLSearchParams(location.search).get('cup');if(cupId&&typeof CupUi!=='undefined')CupUi.openPlay(cupId)}catch{}
 }
 // #3063 쓰기 제한·정지 거절 안내 — 5 에는 내 권리 창이 없어 쉬운 말과 5.1 '내 권리'로 가는 길을 둔다.
 let sanctionBox=null,sanctionHome=null;
 function sanctionAlert(code){
  if(code!=='member_write_restricted'&&code!=='account_suspended')return;
  if(sanctionBox?.open)return;
  sanctionHome=Reach.mark();      // #3063 묶음 3: 닫으면 누르던 자리로
  if(!sanctionBox){
   sanctionBox=el('dialog');sanctionBox.id='sanctionNotice';sanctionBox.setAttribute('aria-labelledby','sanctionNoticeTitle');
   const head=el('strong');head.id='sanctionNoticeTitle';
   const note=el('p');note.id='sanctionNoticeBody';note.style.cssText='max-width:90%;line-height:1.55;opacity:.86;word-break:keep-all';
   const acts=el('div');acts.style.cssText='display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:10px';
   const go=el('a','yes');go.id='sanctionNoticeRights';go.style.cssText='display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;text-decoration:none';
   const close=button('line',T('close'),()=>sanctionBox.close());close.id='sanctionNoticeClose';
   acts.append(go,close);sanctionBox.append(head,note,acts);sanctionBox.addEventListener('close',()=>{if(sanctionHome&&!sanctionBox.open)Reach.back(sanctionHome,true);sanctionHome=null});document.body.append(sanctionBox);
  }
  const suspended=code==='account_suspended';
  sanctionBox.dataset.kind=code;
  sanctionBox.querySelector('#sanctionNoticeTitle').textContent=T('sanctionNoticeTitle');
  sanctionBox.querySelector('#sanctionNoticeBody').textContent=T(suspended?'sanctionNoticeSuspend':'sanctionNoticeRestrict');
  const go=sanctionBox.querySelector('#sanctionNoticeRights');go.textContent=T('sanctionNoticeRights');
  go.href='/v51/?rights=sanction&lang='+encodeURIComponent(Lang.now);
  if(!sanctionBox.open)sanctionBox.showModal();
 }
 addEventListener('lovetree:sanction',e=>sanctionAlert(String(e?.detail?.code||'')));
 // #2959: 4.1로 가는 주소 — 보던 트리가 있으면 4.1의 같은 트리로(내 트리는 내 트리 화면, 남의 공개 트리는 방문 책), 없으면 4.1 첫 화면.
 // #3000·#3031: 4.1 로 갈 때 지금 화면 언어를 늘 주소에 붙인다(?lang=, 한국어 포함).
 // #3115: 주소 짓기와 누르기는 판 고르기(lang.js 의 Ver) 한 곳이 맡는다.
 const to41=()=>Ver.href('41');
 window.addEventListener('hashchange',()=>{if(location.hash)location.reload()});
 // #3063 M0: 앱 머리줄(#homeTop)의 4.1 단추 옆에 판 고르기(4.1 · 5 · 5.1)를 붙인다.
 if(typeof Ver==='object'&&Ver&&document.getElementById('homeTop'))Ver.mount(document.getElementById('homeTop'));
 return {el,button,pic,stack,lemon,line,time,count,talks,list:join2,days,ago,toast,light,join,login,plant,take,show,go,swap,leave,quiet,copy,send,treeLink,to41,begin,here,me,ask}
})();
