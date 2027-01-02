'use strict';
// 모든 화면이 함께 쓰는 것: 그림, 알림말, 밝기, 화면 옮기기, 가입
Object.assign(iconPaths,{
 bell:'<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4Zm4 5h4"/>',
 heart:'<path d="M12 20.5s-7.6-4.6-9.2-9.4C1.600 7.700 3.700 4.500 7 4.500c2 0 3.700 1 5 2.900 1.300-1.900 3-2.900 5-2.900 3.300 0 5.400 3.200 4.200 6.600-1.600 4.800-9.200 9.400-9.200 9.400Z"/>',
 talk:'<path d="M4 5h16v11H10l-6 4Z"/>',
 find:'<path d="M4 10.5a6.5 6.5 0 1 0 13 0 6.5 6.5 0 1 0-13 0M15.5 15.5 21 21"/>'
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
 tree:'<path d="M12 21v-8.5M7.2 16.5C4.7 16.5 3 14.9 3 12.7c0-1.9 1.2-3.3 3-3.7C6.1 5.7 8.6 3.5 12 3.5S17.9 5.700 18 9c1.800.4 3 1.800 3 3.700 0 2.200-1.700 3.800-4.200 3.800-1.900 0-3.600-.7-4.800-2-1.200 1.300-2.900 2-4.800 2Z"/>',
 home:'<path d="M4 11.5 12 4.5l8 7V20h-5.5v-5h-5v5H4Z"/>',
 eyes:'<path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17M15.5 8.5l-2 5-5 2 2-5Z"/>',
 game:'<path d="M7.5 7.5h9a5 5 0 0 1 4.8 6.2l-.6 2.5a2.3 2.3 0 0 1-4 .9L15 15H9l-1.7 2.1a2.3 2.3 0 0 1-4-.9l-.6-2.5A5 5 0 0 1 7.5 7.5ZM8 9.8v3M6.5 11.3h3M15.5 10.5v.1M17.5 12.5v.1"/>',
 leaf:'<path d="M12 21v-9M12 14C6 14 4 10 4 5c5 0 8 3 8 9ZM12 11c0-5 3-7 8-7 0 5-3 8-8 8"/>',
 more:'<path d="M12 5v14M5 12h14"/>',
 agent:'<path d="M12 4.500c4.700 0 8 3.300 8 7.700s-3.300 7.300-8 7.300-8-2.900-8-7.300 3.300-7.700 8-7.700ZM12 4.500c.2-1.500 1.300-2.500 3-2.500M9.300 11.300v1.400M14.700 11.300v1.400M10 15.300c1.200.9 2.800.9 4 0"/>',
 near:'<path d="M12 20.500C6.500 16.800 3.500 13.500 3.500 9.800A4.500 4.500 0 0 1 12 7.600a4.500 4.500 0 0 1 8.500 2.200c0 3.700-3 7-8.500 10.700Z"/><path d="M9 12.300h6M12.800 10l2.200 2.300-2.200 2.300"/>',
});
const LEMONS=['wave','heart','sleep','laugh','glasses','phones','rewind'];      // 디자인과 같은 일곱. /v5/ 는 여섯 그대로다
// 친구의 작은 얼굴(words.js): 레몬 이름 → limone/assets 의 친구 파일 이름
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
     img.onload=null;img.draggable=false;img.src=mediaSrc(m,big);
     if(kind==='tiktok'){img.dataset.tik='1';if(img.src===fb)TikTok51.mend(img,m,fb);else img.onerror=()=>TikTok51.mend(img,m,fb)}else delete img.dataset.tik;      // #791: 끊긴 그림은 다시 묻는다
     return img
   }
   delete img.dataset.tik;
   const art=globalThis.Gone51?.gray?.(m.id)?globalThis.Gone51.ART:'';
   if(art){img.onload=img.onerror=null;img.draggable=false;img.classList.add('goneArt');img.src=art;return img}img.classList.remove('goneArt');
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
 const lemon=id=>'/v5/lemon/'+(FACE_FILE[id]?id:LEMONS[0])+'.png';   // #3194: 일곱 번째 친구 토리(rewind)도 자기 그림을 받는다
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

 // 기다리는 동안(디자인 card.js 의 Loader): 리모네 일곱이 1초마다 번갈아 서고 아래 점 일곱 가운데 지금 것만 노랗다.
 function loader(extra=''){
   const box=el('div',('ltLoad '+extra).trim()),host=el('span','llFace'),dots=el('span','llDots'),ids=['heart','sleep','laugh','glasses','rewind','phones','wave'];box.setAttribute('role','status');box.ariaLabel=T('loadingNow');
   const imgs=ids.map((n,i)=>{const im=el('img');im.src=lemon(n);im.alt='';im.draggable=false;im.hidden=i>0;return im}),ds=ids.map((_,i)=>el('i',i?'':'on'));host.append(...imgs);dots.append(...ds);box.append(host,dots,el('span','ltSay',T('loadingNow')));
   if(!(typeof reduced==='function'&&reduced())){let k=0;const timer=setInterval(()=>{if(!box.isConnected||!box.getClientRects().length){clearInterval(timer);return}imgs[k].hidden=true;ds[k].className='';k=(k+1)%7;imgs[k].hidden=false;ds[k].className='on'},1000)}
   logoLate(box,host);
   return box
 }
 let toastTimer=0;
 // act: [글, 할 일] 이 있으면 단추 하나를 붙인다(되돌리기).
 // 알림은 재생기를 덮지 않는다: 늘 뜨는 자리가 재생기에 걸치면 맨 위, 거기도 걸치면 재생기 바로 아래(디자인 11판 app.js).
 function clearToast(t){
   if(!$('composer')?.hidden||document.querySelector('dialog[open]'))return;      // 담기·고치기 창 안에서는 늘 뜨는 자리 그대로 둔다(창의 칸을 덮지 않게)
   const reel=$('reel');if(reel){reel.classList.remove('toastGap');reel.style.removeProperty('--toastGap')}
   const slot=typeof makePlayer==='function'&&makePlayer.last?.on&&makePlayer.last.slot?makePlayer.last.slot.getBoundingClientRect():null;
   const rlSlot=reel&&!reel.hidden?$('rlSlot')?.getBoundingClientRect():null;
   let films=[...document.querySelectorAll('iframe')].map(f=>f.getBoundingClientRect()).concat([slot,rlSlot]).filter(r=>r&&r.width>60&&r.height>60);
   const free=()=>{const a=t.getBoundingClientRect();return a.top>=0&&a.bottom<=innerHeight&&films.every(r=>a.right<=r.left||a.left>=r.right||a.bottom<=r.top||a.top>=r.bottom)};
   const overControl=()=>{const a=t.getBoundingClientRect();return [...document.querySelectorAll('button,a[href],input,select,textarea')].some(e=>{if(t.contains(e))return false;const b=e.getBoundingClientRect();return b.width>0&&b.height>0&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top})};      // 재생기 바로 아래 자리가 단추·입력 칸을 덮으면 그 자리를 고르지 않는다
   const top=()=>{t.className='slim';t.style.inset='5px auto auto 50%'};
   if(free())return;top();if(free())return;
   for(const r of films){t.style.inset=Math.ceil(r.bottom+8)+'px auto auto 50%';if(free()&&!overControl())return}
   // 휴대폰의 순간 화면은 재생기가 화면을 다 채워 비켜 설 자리가 없다. 알림말이 재생기와 단추를 덮지 않도록, 알림말이 뜬 동안만 재생기 칸 위에 알림말 높이만큼 띠를 내어 준다(알림말이 닫히면 저절로 돌아온다).
   if(reel&&!reel.hidden&&rlSlot&&rlSlot.width>=innerWidth-2&&rlSlot.height>innerHeight*.5){
     top();const gap=Math.ceil(t.getBoundingClientRect().height)+16;
     reel.style.setProperty('--toastGap',gap+'px');reel.classList.add('toastGap');
     films=[...document.querySelectorAll('iframe')].map(f=>f.getBoundingClientRect()).concat([slot,$('rlSlot').getBoundingClientRect()]).filter(r=>r&&r.width>60&&r.height>60);
     if(free()&&!overControl())return;
     for(const r of films){t.style.inset=Math.ceil(r.bottom+8)+'px auto auto 50%';if(free()&&!overControl())return}
   }
   t.style.inset='5px auto auto 50%'
 }
 function toast(text,act=null,ms=act?6000:2300){
   const t=$('toast');t.textContent=text;if(act)t.append(button('',act[0],()=>{try{t.hidePopover()}catch{}act[1]()}));
   try{if(t.matches(':popover-open'))t.hidePopover();t.className='';t.style.inset='';t.showPopover();clearToast(t)}catch{}
   clearTimeout(toastTimer);toastTimer=setTimeout(()=>{try{t.hidePopover()}catch{}},ms)
 }
 const isLight=()=>document.documentElement.dataset.theme==='light';
 function paintLight(){const m=document.querySelector('meta[name=theme-color]');if(m)m.content=isLight()?'#faf9f3':'#0d0e10';document.querySelectorAll('[data-do=light]').forEach(b=>{b.innerHTML=icon(isLight()?'moon':'sun');b.ariaLabel=b.title=isLight()?T('dark'):T('light');b.removeAttribute('aria-pressed')})}
 function light(to=isLight()?'dark':'light'){
   document.documentElement.dataset.theme=to;storeLocal('theme',to);paintLight()
 }


 // #3000 묶음 F: 대문 모듈(door.js)이 아직 다 실리기 전에 놀이 창을 열어도 멈추지 않게 Door 를 가려서 부른다.
 function quiet(){if(globalThis.Door)Door.rest();TreePage.rest();Reel.rest();if(typeof Moments==='object')Moments.drop();if(typeof Browse==='object')Browse.drop();Places.rest()}
 // 화면: 홈 '/'(들어오지 않았으면 대문), 대문 '/door', 나의 공간 '/space', 트리 '/tree?t=번호'(받은 링크는 ?g=), 심기 전 '/new', 방금 끝낸 놀이 '/result', 랜덤 '/mix', 둘이 하는 방 '/room?k='
 // #3063 M0: 5(/v5/)와 5.1 미리 보기(/v51/)가 같은 코드를 쓴다 — 지금 주소에 맞춰 밑주소를 고른다.
 const base=()=>location.pathname==='/v51'||location.pathname.startsWith('/v51/')?'/v51':'/v5';
 const route=()=>location.pathname.replace(/^\/(?:v5|v51)(?=\/|$)/,'')||'/',at=p=>p.startsWith('/')?base()+p:p;
 const place=()=>{const r=route();if(r.startsWith('/p/'))return 'person';
   return {'/door':'door','/room':'door','/space':'space','/tree':'tree','/new':'tree','/result':'tree','/mix':'tree','/moments':'moments','/reel':'reel','/trees':'trees','/lovees':'lovees','/lovee':'lovee','/find':'find','/story':'story','/play':'plays'}[r]||'home'};
 const here=()=>route()+location.search;
 const open=()=>['/door','/room','/tree','/new','/result','/moments','/reel','/trees','/lovees','/story','/play'].includes(route())||route().startsWith('/p/');      // 가입하지 않고 보는 곳
 // #3060 A-1: 손님이 못 여는 곳 — 누르면 대문(첫 화면)에 그대로 두고 로그인 창을 띄운다.
 // 대문 · 놀이 해 보기 · 예시 트리(러브트리 추천) · 받은 공유 링크(/tree)는 손님도 열린다.
 // #3063 M2: 5.1 은 /moments(검색 포함) · /reel · /trees 도 같은 잠금을 탄다. 검색(/find)·쇼츠도 미리 적어 둔다.
 const LOCK=['/moments','/reel','/shorts','/trees','/lovees','/find','/lovee','/space'];
 const locked=()=>!Store.nick&&LOCK.includes(route());      // 사람 화면(/p/이름)은 디자인대로 손님도 본다(#3213)
 // #3063: 손님이 나의 공간이나 러비 한 명을 누르면 가입 창을 띄우고, 들어온 뒤 그 화면을 연다.
 //   왜 들어와야 하는지 한 줄(디자인 11판). 글이 한국어뿐이라 다른 말에서는 [로그인]만 보인다
 const WHY={'/space':['나의 공간','담은 순간과 트리가 여기에 모여요'],'/trees':['누군가의 트리','들어오면 다른 러비들의 트리를 볼 수 있어요'],'/moments':['러비들이 멈춘 순간','들어오면 이어서 볼 수 있어요'],'/lovees':['러비들','들어오면 나와 닮은 러비를 만날 수 있어요']};
 const joinTo=path=>{join({next:path,run:async()=>({path})});const w=Lang.now==='ko'&&WHY[path];if(w){$('joinName').textContent=w[0];$('joinSay').textContent=w[1]}};
 function go(path,opt){
   if(!opt?.sure&&path!==here()&&typeof TreePage==='object'&&TreePage.leaving(()=>go(path,opt)))return;      // 남의 트리에서 바꾼 것이 있으면 한 번 묻는다
   if(globalThis.Door?.defer?.(()=>go(path,opt),path))return;
   // 영상에서 영상으로 옮겨도 들어온 칸은 그대로 둔다. 담기·창·크게 보기의 기록은 따로 유지한다.
   const st=history.state,film=p=>/^\/(?:tree|reel|shorts)(?:[?#]|$)/.test(p),hop=film(here())&&film(path)&&!st?.dlg&&!st?.compose&&!st?.arcade&&!st?.big&&!st?.map&&!st?.film&&!st?.momentMenu;
   history[hop?'replaceState':'pushState']({inside:hop?!!st?.inside:true,...(opt?.from?{from:opt.from}:{})},'',at(path));show(opt)}
 function swap(path,opt){
   if(globalThis.Door?.defer?.(()=>swap(path,opt),path))return;
   history.replaceState({inside:true,...(opt?.from?{from:opt.from}:{})},'',at(path));show(opt)}
 // 머리줄의 회원 단추는 사람 모양 선 그림이다(디자인 v7.12). 로그인했을 때만 보인다
 function meFace(){
   const b=$('meGo');if(b&&!b.firstElementChild)b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.1"/><path d="M4.3 20.5a7.7 7.7 0 0 1 15.4 0"/></svg>'
 }
 // #3060 A-6: 프로필(#meGo)을 누르면 [내 러비] · [나가기] 두 칸 메뉴가 뜬다.
 const shutQuick=()=>{if(typeof Mine==='object')Mine.shut()};
 function quickMenu(){
   if(!Store.nick)return me();
   Mine.open()   // #3094 묶음 ㄴ: 두 칸은 내 메뉴(mymenu.js) 안에 있다
 }
 let part='',lit='',entered=false;
 function show(opt={}){
   dispatchEvent(new Event('lt:screen'));
   if(location.pathname==='/v51/rank')history.replaceState(history.state,'','/v51/moments');      // 11판: 순위 화면은 없다. 순간 화면으로 보내고 기록을 새로 쌓지 않는다
   shutQuick();
   if(typeof Ver==='object'&&Ver&&Ver.sync)Ver.sync();   // #3063 M0: 주소가 바뀐 뒤 현재 판 표시를 맞춘다
   // 설정 [쇼츠 · 들어오면 바로]: 들어온 뒤 한 번만. 홈을 누르면 홈이 나온다
   if(Store.nick&&!entered){entered=true;if(route()==='/'&&readLocal('shortsAt')==='first')return go('/reel?shorts',{range:{kind:Taste.keys().length?'taste':'all',short:true,fromGrid:true}})}
   const playView=route()==='/result'&&!!new URLSearchParams(location.search).get('play');   // #2896: 다른 기기의 서버 기록으로 연 결과 화면
   if(route()==='/door'&&opt.part==='friends')history.replaceState(history.state,'',at('/play'));      // 전에 대문 안에 있던 놀이 목록은 이제 놀이 화면이다
   // #3060 A-1: 손님이 잠긴 곳으로 오면(주소로 바로 열어도) 첫 화면에 두고 로그인 창을 띄운다.
   if(locked()){const want=here();history.replaceState(null,'',base()+'/');setTimeout(()=>/^\/lovee(\?|$)/.test(want)||WHY[want]?joinTo(want):join(),0)}
   // #3000 묶음 B 나머지: 게스트 홈('/')에서는 주소의 ?font=a|b 를 지우지 않는다(route 로만 판단).
   if(route()==='/new'&&!Store.draft()||route()==='/result'&&!Store.result()&&!playView||!Store.nick&&!open()&&route()!=='/'||route()==='/mix'&&!Store.trees.length)
     history.replaceState(null,'',base()+'/');
   // #3063 대문: 5.1 의 첫 화면('/')은 대문이다. 로그인해도 같다(디자인 11판, #3376). 머리줄(#homeTop)은 그대로 두고 그 아래에 앉힌다(front.css).
   const now=place(),front=now==='home'||now==='door',door=front||!Store.nick&&now!=='tree'&&now!=='reel'&&now!=='story'&&now!=='plays'&&now!=='person';
   document.title='LoveTree';
   $('door').hidden=!door;$('door').classList.toggle('front',front);$('myhome').hidden=door&&!front;$('myhome').classList.toggle('guest',!Store.nick);
   $('flow').hidden=now!=='home'||front;$('space').hidden=now!=='space';$('treePage').hidden=now!=='tree';$('reel').hidden=now!=='reel';$('moments').hidden=now!=='moments';
   // 머리줄의 표시: 사람 · 러비 한 사람 · 트리는 들어온 칸이 켜진 채로 남고, 주소로 바로 열면 어느 칸도 켜지 않는다(디자인 app.js 의 mark)
   if(!['person','lovee','tree'].includes(now))part=now;const spot=lit=['person','lovee','tree'].includes(now)?part:now;
   $('treesPage').hidden=now!=='trees';$('loveesPage').hidden=now!=='lovees';$('personPage').hidden=now!=='person';Lovee.show(now==='lovee');$('browse').hidden=now!=='find';$('plays').hidden=now!=='plays';$('findGo').classList.toggle('now',spot==='find');
   $('menu').querySelector('[data-do=top]').classList.toggle('now',spot==='home');
   $('menu').querySelector('[data-do=space]').classList.toggle('now',spot==='space');$('menu').querySelector('[data-do=browse]').classList.toggle('now',spot==='reel'||spot==='moments');
   $('menu').querySelector('[data-do=trees]').classList.toggle('now',spot==='trees');
   if(now!=='reel')Reel.drop();if(now!=='moments')Moments.drop();if(now!=='trees')Browse.drop();if(now!=='find')Find.drop();
   if(now!=='tree')TreePage.drop();
   if(now!=='person')Places.drop();
   if(now!=='story')Storybook.drop();
   News.look();
   meFace();
   if(door){Door.draw();if(opt.part)Door.show(opt.part,opt.tab);if(route()==='/room'&&!Arcade.on)Arcade.room(new URLSearchParams(location.search).get('k')||'');return}
   Door.drop();
   if(now==='space')Space.draw(opt.land);else if(now==='reel')Reel.draw(opt.range);else if(now==='moments')Moments.draw();
   else if(now==='trees')Browse.draw();else if(now==='lovees')Places.lovees();else if(now==='find')Find.draw();else if(now==='plays')Plays51.draw();else if(now==='lovee')Lovee.draw();else if(now==='person')Places.person(decodeURIComponent(route().slice(3)));else if(now==='story')Storybook.receive();   // #3063 받은 이야기책 /v51/story?b=번호
   else TreePage.open(here(),opt)
 }
 // 담기 창은 기록 한 칸을 차지한다. 닫으면 그 칸을 거두고, 다른 화면으로 가면 그 칸을 바꾼다.
 let after=null;
 function leave(path,opt){
   Composer.shut();
   if(path&&path!==here())swap(path,opt);else{after=opt||{};history.back()}
 }
 window.addEventListener('popstate',e=>{
   if(location.hash||e.shut51)return;      // shut51: 떠 있던 창만 닫혔다(back51.js)
   // 메뉴만 닫힌 것이라 화면은 그대로다: 메뉴에서 막 연 창(공개 범위 · 안내)이 이 소식에 닫히지 않게 여기서 멈춘다.
   if(typeof TreePage==='object'&&TreePage.menuBack?.()){after=null;e.stopImmediatePropagation();return}
   if(Composer.on&&Composer.step()){history.pushState({inside:true,compose:true},'',location.href);return}
   // 뒤로 가기: 주소가 이미 바뀐 뒤라, 묻는 동안에는 보던 트리의 주소로 돌려놓는다. [안 담고 나가기]를 누르면 그때 뒤로 간다
   if(typeof TreePage==='object'&&TreePage.src&&here()!==TreePage.src&&TreePage.leaving(()=>history.back(),()=>history.pushState({inside:true},'',at(TreePage.src)))){after=null;return}
   document.querySelectorAll('dialog[open]').forEach(d=>d.close());
   Composer.shut();Planting.shut();
   if(history.state?.arcade&&globalThis.Arcade?.back()){after=null;return}
   globalThis.Arcade?.shut();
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
   $('joinName').textContent=tree?T('plantInMySpace'):T('logIn');$('nickGo').textContent=tree?T('plant'):T('enter');$('joinLemon').hidden=!!next?.planted;$('joinSay').textContent=!tree&&Lang.now==='ko'?'스쳐 가는 순간의 감정을 붙잡아\n쉽고 빠르게 소장하고 즐기기':'';
   d.dataset.step='who';if(!d.open)d.showModal()
 }
 // 2 연결: 4.x 서버에 붙어 있으면 별명 대신 4.x 로그인으로 간다(구글·이메일 고르기는 그 화면에서). 담아 둔 초안은 돌아와서 심는다.
 $('join').querySelectorAll('[data-who]').forEach(b=>b.onclick=()=>{if(account.server()){if(job?.next)history.replaceState(history.state,'',at(job.next));account.enter();return}$('join').dataset.step='nick';$('nickName').value='';$('nickName').focus()});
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
 const login=(why,face='',say='')=>{join();if(typeof why!=='string')return;$('joinName').textContent=why;if(face)$('joinLemon').src=face;$('joinSay').textContent=say};      // 디자인 11판: 왜 여는지 한 줄과, 그 아래 한마디
 // 초안이나 놀이 결과를 심는다. 가입이 끼어도 같은 순간으로 간다.
 const plantSave=async tree=>(await (tree.made?Store.plantResult(tree):Store.plantDraft())).path.split('t=')[1];
 function plant(tree){
   // #3050: 손님이 심기를 누르면 바로 로그인 창을 띄운다.
   if(!Store.nick)return join({tree,planted:true,run:()=>plantSave(tree)});
   Planting.start(tree,()=>plantSave(tree),$('treeShape'))
 }
 // 남의 트리를 내 공간에 심는다.
 const take=(tree,from=$('treeShape'))=>{
   const worn=TreePage.carry(tree),put=()=>worn?worn.save(()=>Store.take(tree)):Store.take(tree);      // 바꿔 본 것이 있으면 그대로 담는다
   if(!Store.nick)return join({tree,planted:true,run:put});
   return Planting.start(worn?{...tree,worn:worn.sign}:tree,put,from)
 };

 // #3034: 확인 창 하나 — 확인이면 true, 취소·닫기면 false.
 let askResolve=null;
 function ask(message,{title='',okLabel='',cancelLabel='',more=null}={}){
   const d=$('ask');
   d.querySelector('.askMore')?.remove();if(more)d.querySelector('.askActs').before(more);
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
 }); // #3021 5·7번: 계정 설정의 동의 칸 — 반응할 때 내 나라 보이기(기본 꺼짐)·내 나라 고르기,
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
 // 고른 사진은 계정마다 따로 적어 둔다: 한 브라우저를 두 사람이 써도 앞사람 사진이 나오지 않는다
 const photoWho=()=>((typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.subject==='function')?ServerApi.subject():'')||'';
 const mePhoto=()=>{const w=photoWho();return w?readLocal('photo.'+w)||'':''};
 const setMePhoto=function(data){const w=photoWho();if(w&&data)storeLocal('photo.'+w,data)};
 function me(opt={}){
   shutQuick();quiet();$('meName').textContent=Store.nick;const p9=mePhoto();$('mePic').src=p9||lemon(Store.me.characterId);$('mePic').classList.toggle('photo',!!p9);
   meFace();
   $('meLemons').replaceChildren(...LEMONS.map(k=>{
     // #3311: 저장이 끝났을 때 아직 그 메뉴를 보고 있으면 새로 그리고, 닫았거나 다른 화면·다른 회원이면 다시 열지 않는다. 그때도 show 로 머리줄과 화면에 고른 얼굴을 반영한다.
     const b=button('','',async()=>{const who=Store.nick,screen=here();try{await Store.lemon(k);if(Store.nick!==who)return;if($('me').open&&here()===screen)me();show()}catch{toast(T('pleaseTryAgain'))}},k),img=el('img');
     img.src=lemon(k);img.alt='';b.append(img);b.setAttribute('aria-pressed',k===Store.me.characterId);return b
   }));
   if(!$('meFaceSay')){const say=el('p','meHint',T('meFaceSay'));say.id='meFaceSay';$('meLemons').after(say)}      // #3213 고른 얼굴은 서버에 두고 남에게도 보인다
   void paintMeSettings(opt);
   void import('/v51/mine11.js').then(async m=>{await m.ready;if($('me').open)m.profile()},()=>{});      // 이름 옆 연필 · 나를 보여 주는 숫자 · 취향 낱말(디자인 11판)
   if(!$('me').open)$('me').showModal()
 }
 // 링크 칸: 붙이면 바로 담기 창
 document.querySelectorAll('form.paste').forEach(f=>{
   const input=f.querySelector('input');
   const add=()=>{const url=input.value.trim();input.value='';Composer.open({url})};
   input.oninput=()=>{if(parseVideo(input.value)||TikTok51.parse(input.value))add()};
   f.onsubmit=e=>{e.preventDefault();add()}
 });
 const acts={light:()=>light(),login,me:quickMenu,add:()=>Composer.open(),top:()=>route()!=='/'?go('/'):Door.go('hello'),
   door:()=>here()==='/door'?Door.go('hello'):go('/door',{part:'hello'}),games:()=>{if(here()!=='/play')go('/play')},near:()=>{if(here()!=='/play?c=cam')go('/play?c=cam')},
   // 들판이 먼저, 시키면 나무로. 대문에서 왔으면 보던 칸을, 다른 화면이면 그 주소를 적어 두었다가 돌아온다
   agent:()=>{if(TreePage.leaving(acts.agent))return;try{sessionStorage.setItem('lt72.vipFrom',location.pathname+location.search);const s=['/','/door'].includes(route())?globalThis.Door?.at?.()||'':'';if(s&&s!=='hello')sessionStorage.setItem('lt72.doorAt',s)}catch{}location.assign('/v51/agent/?who='+(readLocal('brandPin')||'heart')+'&mode='+(document.documentElement.dataset.theme==='light'?'light':'dark'))},
   browse:()=>{if(!Store.nick)return joinTo('/moments');if(route()!=='/moments')go('/moments')},space:()=>{if(!Store.nick)return joinTo('/space');if(route()!=='/space')go('/space')},
   trees:()=>{if(!Store.nick)return joinTo('/trees');if(route()!=='/trees')go('/trees')},
   find:()=>{if(!Store.nick)return join();if(route()!=='/find')go('/find')}};
 // [에이전트]: 넓은 화면은 위 메뉴에, 휴대폰은 머리줄에. 글이 한국어뿐이라 한국어 화면에서만 나온다(/v51/agent/)
 if(Lang.now==='ko'){const wide=button('','',null),small=button('','에이전트',null);wide.dataset.do=small.dataset.do='agent';wide.append(el('i'),el('span','','에이전트'));small.id='agentGo';document.querySelector('#menu [data-do=near]').after(wide);$('findGo').before(small)}
 // 2판 머리줄: 메뉴 단추의 첫 칸(i)에 그림을 넣는다(집 · 눈 · 나무 · 놀이 · 사람 · 더하기 · 잎)
 const MENU_ICON={top:'home',browse:'eyes',trees:'tree',games:'game',near:'near',agent:'agent',add:'more',space:'leaf'};
 document.querySelectorAll('#menu button').forEach(b=>{const i=b.querySelector('i');if(i&&MENU_ICON[b.dataset.do])i.innerHTML=icon(MENU_ICON[b.dataset.do])});$('findGo').innerHTML=icon('find');
 document.querySelectorAll('[data-do]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();const k=b.dataset.do;if(k!=='light'&&!document.documentElement.classList.contains('up')){late=k;return}acts[k]()}));
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||document.querySelector('dialog[open]'))return;
   if(Planting.on)Planting.shut();else if(Composer.on){if(!Composer.step())leave()}else if(!globalThis.Arcade?.on)TreePage.escape()   // 놀이판은 맨 나중에 실린다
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
   // #3073: 로그인 주소에도 지금 화면 언어를 붙인다(next 안의 ?lang 과 같은 값) — #3076 /v5/ 고침을 5.1 에 맞춤. #3075: 돌아올 자리도 적어 둔다.
   const login=box.querySelector('#loadFailLogin');login.textContent=T('loadFailedLogin');login.href='/auth/login?next='+encodeURIComponent(base()+'/?lang='+Lang.now)+'&lang='+encodeURIComponent(Lang.now);
   login.onclick=()=>{try{const here=location.pathname+location.search;if(here.startsWith('/v51/')||here.startsWith('/v5/'))sessionStorage.setItem('lt5.next',here)}catch{}};
   $('door').hidden=true;$('myhome').hidden=true;
   box.hidden=false;opened(false);
 }
 // #3063 v6.26: 덜 열렸을 때 누른 메뉴는 마지막 것 하나만 기억했다가 다 열린 뒤 한 번 한다. 그사이 다른 화면으로 갔거나 불러오기에 실패하면 하지 않는다.
 let late='';window.addEventListener('popstate',()=>{late=''});
 const opened=run=>{document.documentElement.classList.add('up');const k=late;late='';if(run&&k)acts[k]()};
 // 심지 못한 순간을 다시 심어 보고, 심겼으면 알린다.
 const again=async()=>{const s=await Store.replant();if(!s)return;toast(T('gotSaved'),[T('viewIt'),()=>go(s.path,{at:s.at})],2000);if(['/','/space'].includes(route())&&!document.querySelector('dialog[open]'))show()};
 for(const k of ['online','lt:agreed'])window.addEventListener(k,()=>void again());
 // 로그인을 취소했거나 끝내지 못하고 돌아왔다(functions/auth).
 function loginNotice(){
   const u=new URL(location.href),why=u.searchParams.get('loginNotice');if(why===null)return;
   if(why==='cancel')try{sessionStorage.removeItem('lt51.share')}catch{}
   u.searchParams.delete('loginNotice');history.replaceState(history.state,'',u.pathname+u.search+u.hash);
   if(!Store.nick)toast(T(why==='cancel'?'loginCancelled':'loginFailed'),[T('logIn'),()=>login()])
 }
 async function begin(appearance){
   Places.mount();paintLight();new MutationObserver(paintLight).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});      // 체험 화면이 불을 꺼도 해 · 달 단추가 지금 밝기를 따른다(디자인 11판 app.js)
   if(history.state?.compose||history.state?.big||history.state?.arcade)history.replaceState({inside:!!history.state.inside&&!history.state.root},'',location.href);
   let pending=false;
   // 대문 꾸밈과 회원 확인은 함께 시작하되, 둘 다 끝나기 전에는 화면을 열지 않는다.
   const loaded=Store.load().catch(e=>{
     pending=e?.code==='account_delete_pending'&&typeof MyData==='object';
     if(!pending)toast(T('cantOpenYourSpace'))
   });
   await Promise.all([appearance,loaded]);
   if(typeof ServerApi!=='undefined'&&ServerApi.trouble&&ServerApi.trouble()){showLoadFail();return}
   // 2 연결: 4.x 로그인에서 돌아왔다. 떠나기 전 자리로 가고, 담아 둔 초안이 있으면 함께 심는다.
   const back=account.back();
   if(back&&Store.nick){
     history.replaceState(null,'',back);
     if(Store.draft()&&globalThis.Agree?.on)show();      // #3182: 동의를 묻는 동안 뒤가 비어 있지 않게
    if(Store.draft())try{const s=await Store.plantDraft();if(route()==='/space')swap('/space');else swap(s.path,{at:s.at});opened(false);return}catch{toast(T('pleaseTryAgain'))}
   }
   const raw=location.hash.replace(/=+$/,'');
   if(raw){
     const id=Store.give(raw);
     if(!id)toast(T('cantOpenThisLink'));
     history.replaceState(null,'',at(id?'/tree?g='+id:'/'))
   }
   show();opened(true);loginNotice();again();
   if(pending){MyData.openPending();return}
   // 다른 화면(뮤비 맞히기)의 [+ 담기]: /v51/?link=유튜브 주소 → 담기 창
   {const u=new URLSearchParams(location.search).get('link');if(u&&route()==='/'&&parseVideo(u)){history.replaceState(history.state,'',at('/'));Composer.open({url:u})}}
   {const k=new URLSearchParams(location.search).get('do');if(k)void import('/v51/docs/try.js').then(m=>m.run(k),()=>{})}   // #3021 6번: /v5/?cup=<번호> 로 열면 그 월드컵 화면을 연다.
   try{const cupId=new URLSearchParams(location.search).get('cup');if(cupId&&typeof CupUi!=='undefined')CupUi.openPlay(cupId)}catch{}
   // #3063: /v51/door?play=<놀이> 로 받은 링크는 그 놀이를 바로 연다(손님도).
   try{const q=new URLSearchParams(location.search),id=q.get('play')||'';if(!['/door','/play'].includes(route()));else if(Arcade.name(id))Arcade.open(id,{own:Invite.clip(q),plain:true});else globalThis.Packs51?.route(q)}catch{}      // #3180: ?p=편 · ?g=놀이 · ?who=그룹
 }
 // #2959: 4.1로 가는 주소 — 보던 트리가 있으면 4.1의 같은 트리로(내 트리는 내 트리 화면, 남의 공개 트리는 방문 책), 없으면 4.1 첫 화면.
 // #3000·#3031: 4.1 로 갈 때 지금 화면 언어를 늘 주소에 붙인다(?lang=, 한국어 포함).
 // #3115: 주소 짓기와 누르기는 판 고르기(lang.js 의 Ver) 한 곳이 맡는다.
 const to41=()=>Ver.href('41');
 window.addEventListener('hashchange',()=>{if(location.hash)location.reload()});
 // 4.1 로 가는 글(내 메뉴 · 대문 맨 끝 줄 · 화면 안의 단추)을 누르면 보던 트리를 이어 열고 고른 판을 기억하게 듣는다. 머리줄에는 4.1 글이 없어 판 고르기는 붙지 않는다.
 if(typeof Ver==='object'&&Ver&&document.getElementById('homeTop'))Ver.mount(document.getElementById('homeTop'));
 return {el,button,pic,stack,lemon,line,time,count,talks,list:join2,days,ago,loader,toast,light,join,login,plant,take,show,go,swap,leave,quiet,copy,send,treeLink,to41,begin,here,me,ask,mePhoto,setMePhoto,get lit(){return lit}}
})();
