'use strict';
// #3094 묶음 ㄴ(디자인 v6.24 mymenu.js): 오른쪽 위 내 얼굴을 누르면 열리는 내 메뉴. 화면은 처음(설정 포함) · 언어 · 차단한 러비 · 새 소식 · 사용법(그 안에 놀이 · 모양).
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
 // 사용법(#3063 v6.27): 모양은 비슷한 것끼리 묶는다. 묶음에 없는 새 모양은 쓰는 법 글(pal_<모양>)이 있으면 맨 끝 묶음에 들어간다.
 const GROUPS={tree:['blossom','starry','love','bloom','vine'],flip:['index','book','shelf','lp','calendar'],wide:['mind','board','wall','statue','path','list','cells']},GROUP_NAME={tree:T('useG_tree'),flip:T('useG_flip'),wide:T('useG_wide'),new:T('useG_new')},PARENT={usePlay:'use',useShape:'use'};
 const how=id=>{const k='pal_'+id,s=String(T(k)||'');return s===k?'':s},shapes=()=>{const all=Object.keys(SHAPES).filter(how),put=Object.values(GROUPS).flat();return [...Object.entries(GROUPS),['new',all.filter(id=>!put.includes(id))]].map(([k,ids])=>({k,ids:ids.filter(id=>all.includes(id))})).filter(g=>g.ids.length)};
 let plays=()=>[];      // 놀이 목록은 놀이판이 실린 뒤 limone/main.js 가 넘긴다
 // #3115: 앱으로 설치 — 5.1 매니페스트·서비스 워커로 홈 화면에 더한다. 4.1 설치 안내와 따로 산다.
 let installEvent=null, installDone=false;
 const installStandalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch{return false}};
 const installIos=()=>{const ua=String(navigator.userAgent||'');return /iPhone|iPad|iPod/i.test(ua)&&!/(CriOS|FxiOS|EdgiOS|DuckDuckGo)/i.test(ua)&&/Safari\//.test(ua)};
 function paintInstall(){const old=document.getElementById('mnInstall');if(old){const next=installCard();old.replaceWith(next)}}
 function installCard(){
  const c=el('div','mnCard');c.id='mnInstall';
  const show=!installDone&&!installStandalone()&&(!!installEvent||installIos());
  c.hidden=!show;if(!show)return c;
  const b=press('mnLi','',async()=>{
   if(!installEvent){if(typeof LT.toast==='function')LT.toast(T('appInstallIosNote'));return}
   const ev=installEvent;installEvent=null;
   try{ev.prompt();await ev.userChoice}catch{}
   paintInstall()
  }),span=el('span');
  b.id='installApp';span.append(el('b','',T('appInstall')),el('small','',T(installEvent?'appInstallNote':'appInstallIosNote')));b.append(span);c.append(b);return c
 }
 addEventListener('beforeinstallprompt',e=>{try{e.preventDefault()}catch{};installEvent=e;installDone=false;paintInstall()});
 addEventListener('appinstalled',()=>{installEvent=null;installDone=true;paintInstall();if(typeof LT.toast==='function')LT.toast(T('appInstalled'))});
 const PAGES={
  main(){
   const who=el('div','mnWho'),img=el('img'),to41=el('a','mnLi'),to5=el('a','mnLi'),news=li(T('notices'),'','notice');
   img.alt='';img.src=LT.lemon(Store.me.characterId);who.append(img,el('b','',Store.nick));
   to41.href='/v41/';to41.dataset.to41='';to41.ariaLabel=T('to41goLabel');to41.append(el('span','',T('to41go')),el('em'));
   to5.href=Ver.href('5');to5.dataset.ver='5';to5.ariaLabel=T('ver5Label');to5.append(el('span','',T('ver5Name')),el('em'));   // #3115: 첫 방문 말풍선이 판 단추를 덮는 동안에도 5 로 갈 수 있다
   Notices.fresh().then(on=>{if(on&&news.isConnected){news.lastChild.before(el('i','mnDot'));news.ariaLabel=T('notices')+' · '+T('noticeNew')}},()=>{});
   // 만지는 소리(sound.js)가 실려 있으면 그 켜고 끄는 칸이 여기 선다.
   const sound=typeof Sound!=='undefined'?sw(T('setTouch'),Sound.on,v=>Sound.set(v)):null;
   // 디자인 v7.12 의 설정: 구석의 친구를 숨기고 다시 부르는 길(limo.js 의 out). 전에 숨겨 둔 사람은 꺼진 채다.
   const pal=sw(T('setPal'),readLocal('limoOut')!=='0',v=>{storeLocal('limoOut',v?'1':'0');globalThis.Limo51?.out()});
   // 자주 쓰는 것부터: 내 러비 · 설정 · 소식과 판 · 자료와 도움 · 내 권리. 약관과 탈퇴는 맨 아래.
   return [who,quick,el('h3','mnG',T('settings')),card(seg(T('settings'),[['light',T('light')],['dark',T('dark')]],document.documentElement.dataset.theme==='light'?'light':'dark',k=>LT.light(k)),li(T('language'),Lang.rows().find(b=>b.lang===Lang.now)?.textContent,'lang'),sound,pal,press('mnLi',T('wc_menu'),()=>{shut();Taste.welcome()}),li(T('sentLinks'),'','sent'),typeof Safe!=='undefined'?li(T('sfBlockedTitle'),'','blocks'):null),installCard(),
     card(news,li(T('howTo'),'','use'),to41,to5),...MyData.menu(),...(typeof Me51==='object'&&Me51.menu?Me51.menu():[]),...Rights.menu(),...MyData.legal()]
  },
  lang(){const c=card(...Lang.rows().map(b=>{const pick=b.onclick;b.type='button';b.className='mnLi mnPick';b.onclick=e=>{keep('lang');pick&&pick(e)};return b}));return [c]},
  blocks(){const c=card();Safe.blocked(c);return [c]},
  // #3192: 살아 있는 내 링크. 메모를 담은 것을 알아보고 여기서 바로 거둔다.
  sent(){
   const c=card();c.id='mnSent';
   const fill=async()=>{
    c.replaceChildren(el('p','mnNone',T('loadingDots')));
    let rows;try{rows=await account.listMyShares()}catch{const x=el('div','mnNone');x.append(el('p','',T('listLoadFailed')),press('line small',T('loadFailedRetry'),fill));c.replaceChildren(x);return}
    const live=rows.filter(r=>r.status==='active').sort((a,b)=>Number(b.withMemo===true)-Number(a.withMemo===true)||String(b.createdAt).localeCompare(String(a.createdAt)));
    if(!live.length){c.replaceChildren(el('p','mnNone',T('sentLinksNone')));return}
    c.replaceChildren(...live.map(r=>{
     const line=el('div','sfLine mnSentLine'),what=el('span'),name=Store.trees.find(t=>t.key===r.treeId)?.name||T('lovetree'),kind=T(r.withMemo?'sentWithMemo':r.mode==='video'?'sentVideo':'sentPlain');
     line.dataset.share=r.id;line.dataset.memo=String(r.withMemo===true);
     what.append(el('b','',name),el('small','',LT.list(kind,LT.ago(Date.parse(r.createdAt)))));
     const off=press('line small',T('sentRevoke'),async()=>{
      off.disabled=true;
      try{await account.revokeShare(r.id);line.classList.add('off');off.textContent=T('sentRevoked')}
      catch{off.disabled=false;LT.toast(T('pleaseTryAgain'))}
     },T('sentRevokeOf',{x:LT.list(name,kind)}));
     line.append(what,off);return line
    }));
    if(rows.partial)c.append(el('p','sfHint',T('sentLinksMore')))
   };
   void fill();return [c,el('p','sfHint',T('sentLinksSay'))]
  },
  // #3213 약관과 정책: 쪽의 모양은 디자인 v7.12 의 policy.js 그대로다. 글은 지금 쓰는 이용약관과 개인정보 처리방침으로 이어 준다(디자인의 글은 초안이라 옮기지 않았다).
  policy(){const go=(key,href)=>{const a=el('a','mnLi');a.append(el('span','',T(key)));a.href=href;a.target='_blank';a.rel='noopener';return a};return [card(go('md_terms',MyData.links.terms),go('md_privacy',MyData.links.privacy))]},
  notice(){const c=card();Notices.fill(c);return [c]},
  use(){const count=rows=>T('useCount',{n:rows.flatMap(g=>g.ids).length});return [card(press('mnLi mnGuide',T('gd_open'),()=>{shut();Guide51.open()})),el('h3','mnG',T('useBasic')),card(...['useSave','useBring','useSee','useLook','useFeel','useShare','useAsk','useSafe','useMe'].map((said,i)=>{const k=said+'T';const x=el('details','mnFold'),s=el('summary'),ol=el('ol');s.append(el('b','',T(k)));ol.append(...T(said).split('|').map(t=>el('li','',t)));x.name='mnUse';x.open=!i;x.append(s,ol);return x})),el('h3','mnG',T('useMore')),card(li(T('plays'),count(plays()),'usePlay'),li(T('useShapeT'),count(shapes()),'useShape'))]},
  // 놀이는 읽는 것보다 해 보는 것이 빠르다: 이름과 한 줄, 누르면 바로 열린다.
  usePlay(){return [el('p','mnHow',T('usePlay')),...plays().flatMap(g=>[el('h3','mnG',g.name),card(...g.ids.map(x=>{const b=press('mnLi mnPlay','',()=>{shut();Arcade.open(x.id)}),t=el('span');b.dataset.play=x.id;t.append(el('b','',x.name),el('small','',x.said));b.append(t,el('em','',T('tryIt')));return b}))])]},
  // 모양: 이름을 누르면 그 묶음 아래에 쓰는 법이 열린다. 한 번에 하나만 열린다.
  useShape(){
   const all=[];return shapes().flatMap(g=>{
    const c=card(),w=el('div','mnChips'),o=el('ol');c.classList.add('mnHows');o.id='mnHow_'+g.k;o.hidden=true;all.push([w,o]);
    w.append(...g.ids.map(id=>{const b=press('',SHAPES[id].name,()=>{const on=b.getAttribute('aria-expanded')==='true';for(const [x,y] of all){y.hidden=true;x.querySelectorAll('button').forEach(z=>z.setAttribute('aria-expanded','false'))}
      if(on)return;b.setAttribute('aria-expanded','true');o.replaceChildren(...how(id).split('|').map(t=>el('li','',t)));o.hidden=false;o.scrollIntoView({block:'nearest'})});b.dataset.shape=id;b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls',o.id);return b}));
    c.append(w,o);return [el('h3','mnG',GROUP_NAME[g.k]),c]})}
 };
 const NAMES={main:'myMenu',lang:'language',blocks:'sfBlockedTitle',sent:'sentLinks',notice:'notices',use:'howTo',usePlay:'plays',useShape:'useShapeT',policy:'hb_policy'};
 // #3063: 언어를 바꿔 화면을 다시 그린 뒤에도 내 메뉴를 열어 둔 채 그 자리로 돌아온다.
 const KEEP='lt51.mine';
 const keep=k=>{try{sessionStorage.setItem(KEEP,JSON.stringify({page:k,scroll:d.scrollTop}))}catch{}};
 function draw(k,from='',scroll=null){
   const ext=typeof Me51==='object'?Me51:null,page=PAGES[k]||(ext&&ext.pages?ext.pages[k]:null);
   const head=el('header'),h=el('h2','',T(NAMES[k]||(ext&&ext.names?ext.names[k]:''))),x=press('mnX','',shut,T('close'));h.id='mineTitle';x.innerHTML=icon('close');
   const back=k!=='main'&&(Store.nick||PARENT[k])&&press('mnBack','‹',()=>draw(PARENT[k]||'main',k),T('goBack'));if(back)head.append(back);head.append(h,x);
   const body=el('div','mnBody');body.append(...(page?page():[]));d.replaceChildren(head,body);d.scrollTop=scroll||0;
   if(d.open)(from&&body.querySelector('[data-to='+from+']')||back||x).focus()
 }
 // #3184: AI 창의 아래 줄에서 사용법 · 새 소식을 바로 연다. 사용법 · 새 소식 · 약관과 정책은 손님도 본다.
 const GUEST=['use','notice','policy'];
 function open(k){
   const page=typeof k==='string'?k:'main';
   if(!Store.nick&&!GUEST.includes(page))return LT.login();
   LT.quiet();quick.hidden=page!=='main';draw(page);go.setAttribute('aria-expanded','true');if(!d.open)d.showModal()
 }
 // 언어를 바꿔 화면이 다시 열리면, 적어 둔 자리로 내 메뉴를 다시 연다.
 try{
  const want=JSON.parse(sessionStorage.getItem(KEEP)||'null');
  if(want&&want.page){sessionStorage.removeItem(KEEP);
   // 앱이 첫 화면을 다 그린 뒤(up)에 연다 — 그 전에 열면 첫 화면 그리기가 닫아 버린다.
   const again=()=>{if(!Store.nick||!document.documentElement.classList.contains('up'))return requestAnimationFrame(again);LT.quiet();quick.hidden=false;draw(want.page,want.from||'',want.scroll||0);go.setAttribute('aria-expanded','true');if(!d.open)d.showModal();if(want.page==='lang'){const on=d.querySelector('.mnBody button[aria-pressed=true]');on?.focus({preventScroll:true})}};
   requestAnimationFrame(again)
  }
 }catch{}
 // 창을 닫으면 두 칸(#quickOut)은 숨은 채 창 안에 남는다.
 function off(){quick.hidden=true;go.setAttribute('aria-expanded','false')}
 function shut(){if(d.open)d.close();off()}
 d.addEventListener('close',off);
 let down=false;const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)};
 d.addEventListener('pointerdown',e=>{down=outside(e)});d.addEventListener('click',e=>{if(down&&outside(e))shut();down=false});
 return {open,shut,plays(f){plays=f},go(k,from=''){draw(k,from)},get on(){return d.open}}
})();
