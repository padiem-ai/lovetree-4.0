'use strict';
// #3094 묶음 ㄴ(디자인 v6.24 mymenu.js): 오른쪽 위 내 얼굴을 누르면 열리는 내 메뉴. 화면은 다섯 — 처음(설정 포함) · 언어 · 차단한 러비 · 새 소식 · 사용법.
// 머리줄의 [내 러비] · [나가기] 두 칸(#quickOut)은 통째로 이 안에 들어온다. 포인트 칸은 없다.
// 공지는 새로 만들지 않고 4.1 새 소식 자료(/v41/updates.json)를 그대로 읽는다. 마지막으로 본 판도 4.1 과 같은 자리(lt41.updatesSeen)에 적는다.
const Notices=(()=>{
 const SEEN='lt41.updatesSeen',STEP=5,{el,button}=LT;let job=null;
 const num=v=>String(v||'').split('.').map(Number),newer=(a,b)=>{const x=num(a),y=num(b);for(let i=0;i<3;i++)if((x[i]||0)!==(y[i]||0))return (x[i]||0)-(y[i]||0);return 0};
 const load=()=>job??=fetch('/v41/updates.json').then(r=>{if(!r.ok)throw Error('updates '+r.status);return r.json()}).then(l=>l.filter(x=>/^\d+\.\d+\.\d+$/.test(x?.version)&&Array.isArray(x.items)).sort((a,b)=>newer(b.version,a.version))).catch(e=>{job=null;throw e});
 const last=()=>{try{return localStorage.getItem(SEEN)||''}catch{return ''}};
 const fresh=()=>load().then(l=>!!l[0]&&newer(l[0].version,last())>0);
 const seen=l=>{try{if(l[0]&&newer(l[0].version,last())>0)localStorage.setItem(SEEN,l[0].version)}catch{}};
 const KIND={new:'noticeNew',fix:'noticeFix',soon:'noticeSoon'},say=i=>Lang.now==='ko'?i.text:i.textEn||i.text;
 function row(x,open){
   const d=el('details','mnFold'),s=el('summary'),ul=el('ul');s.append(el('b','',x.version),el('small','',x.date||''));
   ul.append(...x.items.map(i=>{const li=el('li');if(KIND[i.kind])li.append(el('i','mnTag',T(KIND[i.kind])),' ');li.append(say(i));return li}));
   d.open=open;d.append(s,ul);return d
 }
 // 상자에 최신 다섯 판을 넣고, 더 있으면 [더 보기]
 async function fill(box){
   box.setAttribute('aria-busy','true');
   const old=[...box.children].filter(x=>x.classList.contains('mnFold'));
   if(!old.length)box.replaceChildren(el('p','mnNone',T('loadingDots')));
   try{
     const l=await load();let n=0;const more=button('line wide',T('readMore'),()=>{const at=n;put();box.children[at]?.querySelector('summary').focus()});more.type='button';
     const put=()=>{const part=l.slice(n,n+STEP);more.before(...part.map((x,i)=>row(x,n+i===0)));n+=part.length;more.hidden=n>=l.length};
     box.replaceChildren(more);put();if(!l.length)box.replaceChildren(el('p','mnNone',T('noNewsYet')));seen(l)
   }catch{
     // #3063 목록을 불러오지 못했을 때: 없음이라고 하지 않고 다시 시도와 보이던 항목을 남긴다.
     const fail=el('div','mnNone');fail.style.cssText='display:grid;gap:10px;justify-items:center';
     fail.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>fill(box)));
     box.replaceChildren(fail,...old)
   }
   box.removeAttribute('aria-busy')
 }
 return {fill,fresh}
})();
const Mine=(()=>{
 const {el,button}=LT,go=$('meGo'),quick=$('quickOut'),d=el('dialog');d.id='mine';d.setAttribute('aria-labelledby','mineTitle');document.body.append(d);
 go.setAttribute('aria-controls','mine');go.setAttribute('aria-haspopup','dialog'); const press=(cls,text,act,label)=>{const b=button(cls,text,act,label);b.type='button';return b};
 const li=(text,val,to)=>{const b=press('mnLi','',()=>draw(to));b.dataset.to=to;b.append(el('span','',text),el('em','',val||''));return b};
 const card=(...kids)=>{const c=el('div','mnCard');c.append(...kids.filter(Boolean));return c};
 const seg=(label,rows,now,set)=>{const s=el('div','mnSeg');s.setAttribute('role','group');s.ariaLabel=label;s.append(...rows.map(([k,t])=>{const b=press('',t,()=>{set(k);s.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});b.setAttribute('aria-pressed',String(k===now));return b}));return s};
 const sw=(text,on,act)=>{const b=press('mnLi mnSw','',()=>{on=!on;b.setAttribute('aria-pressed',String(on));act(on)});b.append(el('span','',text),el('i','mnKnob'));b.setAttribute('aria-pressed',String(on));return b};
 const PAGES={
  main(){
   const who=el('div','mnWho'),img=el('img'),to41=el('a','mnLi'),to5=el('a','mnLi'),news=li(T('notices'),'','notice');
   img.alt='';img.src=LT.lemon(Store.me.characterId);who.append(img,el('b','',Store.nick));
   to41.href='/v41/';to41.dataset.to41='';to41.ariaLabel=T('to41goLabel');to41.append(el('span','',T('to41go')),el('em'));
   to5.href=Ver.href('5');to5.dataset.ver='5';to5.ariaLabel=T('ver5Label');to5.append(el('span','',T('ver5Name')),el('em'));   // #3115: 첫 방문 말풍선이 판 단추를 덮는 동안에도 5 로 갈 수 있다
   Notices.fresh().then(on=>{if(on&&news.isConnected){news.lastChild.before(el('i','mnDot'));news.ariaLabel=T('notices')+' · '+T('noticeNew')}},()=>{});
   // 만지는 소리(sound.js)가 실려 있으면 그 켜고 끄는 칸이 여기 선다.
   const sound=typeof Sound!=='undefined'?sw(T('setTouch'),Sound.on,v=>Sound.set(v)):null;
   // 자주 쓰는 것부터: 내 러비 · 설정 · 소식과 판 · 자료와 도움 · 내 권리. 약관과 탈퇴는 맨 아래.
   return [who,quick,el('h3','mnG',T('settings')),card(seg(T('settings'),[['light',T('light')],['dark',T('dark')]],document.documentElement.dataset.theme==='light'?'light':'dark',k=>LT.light(k)),li(T('language'),Lang.rows().find(b=>b.lang===Lang.now)?.textContent,'lang'),sound,typeof Safe!=='undefined'?li(T('sfBlockedTitle'),'','blocks'):null),
     card(news,li(T('howTo'),'','use'),to41,to5),...MyData.menu(),...Rights.menu(),...MyData.legal()]
  },
  lang(){const c=card(...Lang.rows().map(b=>{b.type='button';b.className='mnLi mnPick';return b}));return [c]},
  blocks(){const c=card();Safe.blocked(c);return [c]},
  notice(){const c=card();Notices.fill(c);return [c]},
  use(){return [card(...[['useSaveT','useSave'],['useSeeT','useSee'],['useLookT','useLook'],['useFeelT','useFeel'],['useShareT','useShare'],['useMeT','useMe']].map(([k,said],i)=>{const x=el('details','mnFold'),s=el('summary'),ol=el('ol');s.append(el('b','',T(k)));ol.append(...T(said).split('|').map(t=>el('li','',t)));x.name='mnUse';x.open=!i;x.append(s,ol);return x}))]}
 };
 const NAMES={main:'myMenu',lang:'language',blocks:'sfBlockedTitle',notice:'notices',use:'howTo'};
 function draw(k,from=''){
   const head=el('header'),h=el('h2','',T(NAMES[k])),x=press('mnX','',shut,T('close'));h.id='mineTitle';x.innerHTML=icon('close');
   const back=k!=='main'&&press('mnBack','‹',()=>draw('main',k),T('goBack'));if(back)head.append(back);head.append(h,x);
   const body=el('div','mnBody');body.append(...PAGES[k]());d.replaceChildren(head,body);d.scrollTop=0;
   if(d.open)(back||from&&body.querySelector('[data-to='+from+']')||x).focus()
 }
 function open(){
   if(!Store.nick)return LT.login();
   LT.quiet();quick.hidden=false;draw('main');go.setAttribute('aria-expanded','true');if(!d.open)d.showModal()
 }
 // 창을 닫으면 두 칸(#quickOut)은 숨은 채 창 안에 남는다.
 function off(){quick.hidden=true;go.setAttribute('aria-expanded','false')}
 function shut(){if(d.open)d.close();off()}
 d.addEventListener('close',off);
 let down=false;const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)};
 d.addEventListener('pointerdown',e=>{down=outside(e)});d.addEventListener('click',e=>{if(down&&outside(e))shut();down=false});
 return {open,shut,get on(){return d.open}}
})();
