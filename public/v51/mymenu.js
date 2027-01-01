'use strict';
// 러브트리 5.1 내 메뉴 · 설정 · 도움말 · 공지사항 · 사용법: 확정 디자인 v7.12 의 mymenu.js 그대로이고 자료만 우리 서버에 잇는다(#3213).
// 포인트 칸은 숨겨 둔다. AI 에게 내 메모 보여 주기는 개인정보 때문에 넣지 않는다.
// [재생]의 [움직임과 하트 효과] · [사진이 움직이게]는 calm.js 에서 이어 받는다.
const Notices=(()=>{
 // 소식은 디자인 v7.12 의 글이다. 새 글은 맨 위에 한 줄 더한다(글은 ko.js 의 nt51_번호). 5.1 에 아직 없는 기능의 소식은 넣지 않는다.
 const {el,button}=LT,LIST=[
  ['20261226c','new','laugh',''],['20261226b','new','phones','set'],['20261226a','new','heart',''],['20261225d','new','phones','set'],['20261225c','new','glasses',''],['20261225b','new','rewind',''],['20261225a','new','laugh',''],
  ['20261224j','new','glasses',''],['20261224i','new','phones',''],['20261224h','new','glasses',''],['20261224g','new','laugh',''],['20261224f','new','heart',''],['20261224e','new','phones',''],['20261224c','new','wave',''],['20261224d','new','heart',''],
  ['20261224b','new','glasses','use'],['20261223c','new','heart','use'],['20261223b','new','wave','use'],['20261223e','new','phones','use'],['20261223a','new','laugh','use'],
  ['20261222i','new','wave','use'],['20261222h','new','glasses','use'],['20261222g','new','heart','use'],['20261222f','new','glasses',''],['20261222e','new','laugh','use'],
  ['20261222d','new','glasses','use'],['20261222c','new','wave',''],['20261222b','new','heart',''],['20261222a','new','phones','']
 ].map(([id,kind,face,page])=>({id,kind,face,page,key:'nt51_'+id,at:id.slice(0,4)+'-'+id.slice(4,6)+'-'+id.slice(6,8)}));
 const read=()=>{const v=readJson('noticeRead',[]);return Array.isArray(v)?v:[]},left=()=>LIST.filter(n=>!read().includes(n.id)).length;
 const day=at=>new Date(at+'T12:00:00').toLocaleDateString(document.documentElement.lang||undefined,{month:'long',day:'numeric'});
 const row=n=>{
   const cls='mnRow'+(read().includes(n.id)?'':' fresh'),b=n.page?button(cls,'',()=>Mine.open(n.page)):el('div',cls),img=el('img'),t=el('span'),h=el('b');
   if(n.page)b.type='button';b.dataset.notice=n.id;img.alt='';img.src=LT.lemon(n.face);h.append(el('i','mnTag',T(n.kind==='new'?'notice_new':'notice_info')),T(n.key));t.append(h,el('small','',day(n.at)));b.append(img,t);return b};
 return {rows:()=>LIST.map(row),left,fresh:()=>Promise.resolve(left()>0),seen(){storeLocal('noticeRead',JSON.stringify(LIST.map(n=>n.id)))}}
})();
const Mine=(()=>{
 const {el,button}=LT,go=$('meGo'),d=el('dialog');d.id='mine';d.setAttribute('aria-labelledby','mineTitle');document.body.append(d);
 go.setAttribute('aria-controls','mine');go.setAttribute('aria-haspopup','dialog'); const press=(cls,text,act,label)=>{const b=button(cls,text,act,label);b.type='button';return b};
 // 디자인의 글은 ko.js 에만 있다. 다른 말에서는 이미 옮겨 둔 옛 글을 쓴다.
 const say=(k,old)=>T(Lang.now==='ko'?k:old);
 const li=(text,val,to,dot=false)=>{const b=press('mnLi','',typeof to==='function'?to:()=>draw(to));if(typeof to==='string')b.dataset.to=to;b.append(el('span','',text));if(dot)b.append(el('i','mnDot'));b.append(el('em','',val==null?'':String(val)));return b};
 const away=f=>()=>{shut();f()};
 const none=text=>el('p','mnNone',text);
 const card=(...kids)=>{const c=el('div','mnCard');c.append(...kids.filter(Boolean));return c};
 const seg=(label,rows,now,set)=>{const s=el('div','mnSeg');s.setAttribute('role','group');s.ariaLabel=label;s.append(...rows.map(([k,t])=>{const b=press('',t,()=>{set(k);s.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))});b.setAttribute('aria-pressed',String(k===now));return b}));return s};
 const sw=(text,on,act,key,read)=>{const b=press('mnLi mnSw','',()=>{on=b.dataset.motion!==undefined||b.dataset.live!==undefined?b.getAttribute('aria-pressed')!=='true':!on;b.setAttribute('aria-pressed',String(on));act(on)});b.append(el('span','',text),el('i','mnKnob'));b.setAttribute('aria-pressed',String(on));if(key){b.dataset.sync=key;b._sync=raw=>{on=read?read(raw):raw==='true';b.setAttribute('aria-pressed',String(on))}}return b};
 addEventListener('storage',e=>{if(!e||!e.key)return;document.querySelectorAll('.mnSw[data-sync]').forEach(b=>{if(b.dataset.sync===e.key&&typeof b._sync==='function')b._sync(e.newValue)})});
 // 사용법(#3063 v6.27): 모양은 비슷한 것끼리 묶는다. 묶음에 없는 새 모양은 쓰는 법 글(pal_<모양>)이 있으면 맨 끝 묶음에 들어간다.
 const GROUPS={tree:['blossom','starry','love','bloom','vine'],flip:['index','book','shelf','lp','calendar'],wide:['mind','board','wall','statue','path']},HIDE=['list','cells'],GROUP_NAME={tree:T('useG_tree'),flip:T('useG_flip'),wide:T('useG_wide'),new:T('useG_new')},PARENT={notice:'help',use:'help',policy:'help',lang:'set10',blocks:'set9',sent:'set9',usePlay:'use',useShape:'use',opNotice:'set10',opMyPosts:'set10',opHandle:'set10',opProfile:'set10',near:'main',...Object.fromEntries([...Array(11)].map((_,i)=>['set'+i,'set']))};
 const LANGS=['ko','en','es','pt','ja','th'],KINDS=[['comment','comment'],['like','heart2'],['take','setTake'],['follow','follow']],offs=()=>{const v=readJson('newsOff',[]);return Array.isArray(v)?v:[]};
 // [디자인의 줄, 다른 말에 이미 있는 글]
 const USES=[['use51_save','useSave'],['al_bring','useBring'],['al_feel','useFeel'],['use51_see','useSee'],['al_share','useShare'],['al_story',''],['use51_ask','useAsk'],['al_safe','useSafe'],['use51_make',''],['use51_list','']];
 const failed=again=>{const x=el('div','mnNone');x.append(el('p','',T('listLoadFailed')),press('line small',T('loadFailedRetry'),again));return x};
 const flow=()=>{document.documentElement.dataset.flow=readLocal('flow')==='0'?'off':'on';document.documentElement.dataset.say=readLocal('sayLook')||'solid';document.documentElement.dataset.shorts=readLocal('shortsAt')||'home'};flow();
 // 이어 보기: 트리를 보고 있으면 그 화면의 단추를 눌러 바로 바뀌고, 아니면 적어 두었다가 다음 트리에서 쓴다.
 const auto=v=>{const b=$('seeLoop');if(TreePage.tree&&(readLocal('auto')!=='0')!==v)b.click();storeLocal('auto',v?'1':'0')};
 // 영상 소리: 소리 크기(volume.js) 하나를 같이 쓴다. 끄기 전 크기를 기억했다가 켤 때 돌려놓는다.
 const loud=v=>{if(!v&&Volume.now>0)storeLocal('volWas',String(Volume.now));Volume.set(v?Number(readLocal('volWas'))||100:0)};
 // 팔로워: 공개한 트리가 있을 때만 서버가 이름을 준다. 없으면 null — 수를 지어내지 않는다.
 // 안내 리모네: 트리 안의 친구(pal.js, 트리를 처음 열 때 받는다)와 구석의 친구가 같은 값을 쓴다. 아직 받지 않았으면 적어만 둔다.
 const walk=v=>{if(globalThis.Pal51)Pal51.rest(!v);storeLocal('pal2.rest',v?'0':'1');globalThis.Limo51?.sit(!v)};
  const palResting=()=>globalThis.Pal51?.resting??(readLocal('pal2.rest')===null?innerWidth<761:readLocal('pal2.rest')==='1');
 const fansOf=async()=>{const r=await fetch('/api/community/me/public-trees',{credentials:'same-origin',headers:{accept:'application/json'}});if(!r.ok)throw Error('fans '+r.status);return (await r.json())?.trees?.length?fansIn():null},fansIn=()=>Lovee.person(Store.nick).then(p=>p?.person&&Array.isArray(p.person.followers)?{n:p.person.followerCount,names:p.person.followers}:null);
 // 마음 누른 순간 · 내가 쓴 댓글(server/my-acts-service.js): 지금 볼 수 있는 것만 온다. 한도를 넘은 수는 '이상'으로 적는다.
 const acts=async(path='')=>{const r=await fetch('/api/community/me/acts'+path,{credentials:'same-origin',headers:{accept:'application/json'}});if(!r.ok)throw Object.assign(Error('acts'),{status:r.status});return r.json()};
 const many=x=>!x.more?String(x.count):Lang.now==='ko'?T('mine51_over',{n:x.count}):x.count+'+';
 function actRow(x,big,small,opt){
  const b=press('mnRow','',away(()=>LT.go('/tree?t='+encodeURIComponent(x.treeId||x.shareId),{at:x.momentId||0,play:true,...opt}))),t=el('span'),img=el('img','pic');img.alt='';
  if(x.videoId)LT.pic(img,{id:x.videoId,thumb:true,vertical:x.vertical});else if(x.thumbnail){img.src=x.thumbnail;img.referrerPolicy='no-referrer'}
  t.append(el('b','',big),el('small','',small));b.append(img,t);return b
 }
 function actPage(kind,row){
  const c=card(none(T('loadingDots')));c.dataset.acts=kind;let first=true,old=null;
  const load=async cursor=>{
   if(old)old.disabled=true;
   try{
    const got=await acts('/'+kind+(cursor?'?cursor='+encodeURIComponent(cursor):'')),rows=got.items.map(row);
    if(first){first=false;c.replaceChildren(...rows)}else{old?.remove();c.append(...rows)}
    old=got.nextCursor?press('line mnNext',T('readMore'),()=>load(got.nextCursor)):null;if(old)c.append(old);else if(!c.children.length)c.append(none(T('mnNothing')));
    if(cursor&&rows[0]&&d.open&&blocks.includes(c)){lay(true);const i=sheet.pages.findIndex(p=>p.contains(rows[0]));if(i>=0)turn(i);rows[0].focus()}      // 이어진 첫 줄이 있는 장으로
   }catch{if(first)c.replaceChildren(failed(()=>{c.replaceChildren(none(T('loadingDots')));void load('')}));else{old.disabled=false;LT.toast(T('pleaseTryAgain'))}}
  };
  void load('');return [c]
 }
 const book=async(path='',method='GET')=>{const r=await fetch('/api/v5/story-books'+path,{method,credentials:'same-origin',headers:{accept:'application/json'}});if(!r.ok)throw Object.assign(Error('books'),{status:r.status});return method==='GET'?r.json():null};
 const sentBooks=()=>book().then(x=>x?.books||[]),dropBook=id=>book('/'+encodeURIComponent(id),'DELETE').catch(e=>{if(e.status!==404)throw e});
 const finger=()=>{const b=li(Lang.now==='ko'?'눌러서 배우기':T('gd_open'),'',away(()=>Lang.now==='ko'?Guide51.pick():Guide51.open()));b.classList.add('mnGuide');return b};
 const ask=(arrow=true)=>{const b=li(T('hb_ask'),'',()=>{shut();MyData.openFeedback(go)});b.dataset.ask='';if(!arrow)b.lastChild.remove();return b};
 const again=()=>{const b=li(T('tourAgain'),'',()=>{try{for(const k of Object.keys(localStorage))if(/^lt72\.(how|tip|walk)\.|^lt72\.pal2\.(?!rest$)|^lt72\.brandHintSeen$|^lt72\.(nudged|chNudge)$/.test(k))localStorage.removeItem(k)}catch{}b.lastChild.textContent=T('mine51_again')});b.classList.add('mnAgain');return b};
 // 디자인에 자리가 없는 우리 줄: 신고 · 이의 신청 · 내 자료 · 탈퇴는 [안전]에, 운영 공지 · 앱 설치 · 다른 판으로 가기는 [언어와 안내]에 둔다. 갈래의 수는 디자인과 같은 열하나다
 const rowsOf=l=>l.filter(x=>x.classList.contains('mnCard')).flatMap(x=>[...x.children]);
 function ways(){
  const to41=el('a','mnLi'),to5=el('a','mnLi'),c=card();c.classList.add('mnMore');
  to41.href='/v41/';to41.dataset.to41='';to41.ariaLabel=T('to41goLabel');to41.append(el('span','',T('to41go')),el('em'));
  to5.href=Ver.href('5');to5.dataset.ver='5';to5.ariaLabel=T('ver5Label');to5.append(el('span','',T('ver5Name')),el('em'));
  c.append(...rowsOf(typeof Me51==='object'&&Me51.menu?Me51.menu():[]),installCard(),to41,to5);return c
 }
 // 나의 공간의 [⋯]를 내린 뒤로 [최근 삭제] · [보낸 이야기책] · [내 재생목록]은 여기서 연다. 재생목록은 만들어 둔 것이 있을 때에만 나온다
 const guard=()=>{
  const books=!!Store.nick&&li(T('sb_sentGo'),'',away(()=>Storybook.sent())),lists=!!Store.nick&&li(T('pl_title'),'',away(()=>void Playlist.open()));
  const c=card(...rowsOf([...Rights.menu(),...MyData.menu(),...MyData.legal()]),!!Store.nick&&Care51.on()&&li(T('cr_trash'),'',away(()=>Care51.trash())),books);c.classList.add('mnMore');
  if(lists)account.playlists().then(l=>{if(l?.length&&books.isConnected){books.after(lists);dispatchEvent(new Event('resize'))}},()=>{});
  return c
 };
 // #3376 속마음 설정: 새로 쓸 때의 모양 고르는 줄(look12.js). 설정 쪽을 열 때에만 받는다.
 const memoSettings=()=>{const c=card(none(T('loadingDots')));import('/v51/look12.js').then(async m=>{await m.ready;c.replaceChildren(m.setting());dispatchEvent(new Event('resize'))},()=>c.replaceChildren(none(T('pleaseTryAgain'))));return c};
 // 11판의 새 줄(mine11.js): 설정을 열 때 받는다. 자리는 미리 잡아 두고, 못 받으면 그 줄이 없다
 const more=make=>{const x=el('div','mnLate');x.hidden=true;import('/v51/mine11.js').then(async m=>{await m.ready;const got=make(m);x.replaceWith(...(Array.isArray(got)?got:[got]))},()=>x.remove());return x};
 const how=id=>{const k='pal_'+id,s=String(T(k)||'');return s===k?'':s},shapes=()=>{const all=Object.keys(SHAPES).filter(id=>how(id)&&!HIDE.includes(id)),put=Object.values(GROUPS).flat();return [...Object.entries(GROUPS),['new',all.filter(id=>!put.includes(id))]].map(([k,ids])=>({k,ids:ids.filter(id=>all.includes(id))})).filter(g=>g.ids.length)};
 // 대문이 먼저 열려도 limone/door.js 가 모양과 놀이 등록을 마칠 때까지 기다린다.
 let plays=null;
 const useCount=rows=>plays?T('useCount',{n:rows().flatMap(g=>g.ids).length}):T('loadingDots');
 function registerPlays(f){
  plays=f;
  if(!d.open)return;
  if(name==='use'){
   // 펼친 글과 돌아온 줄의 초점을 그대로 두고 수만 바꾼다.
   d.querySelector('[data-to=usePlay] em').textContent=useCount(plays);
   d.querySelector('[data-to=useShape] em').textContent=useCount(shapes)
  }else if(name==='usePlay'||name==='useShape')draw(name)
 }
 // #3115: 앱으로 설치 — 5.1 매니페스트·서비스 워커로 홈 화면에 더한다. 4.1 설치 안내와 따로 산다.
 let installEvent=null, installDone=false;
 const installStandalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch{return false}};
 const installIos=()=>{const ua=String(navigator.userAgent||'');return /iPhone|iPad|iPod/i.test(ua)&&!/(CriOS|FxiOS|EdgiOS|DuckDuckGo)/i.test(ua)&&/Safari\//.test(ua)};
 function paintInstall(){const old=document.getElementById('mnInstall');if(old){const next=installCard();old.replaceWith(next)}}
 function installCard(){
  const c=el('div');c.id='mnInstall';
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
   const tile=(text,to)=>{const b=press('mnTile','',()=>draw(to));b.dataset.to=to;b.append(el('b','','·'),el('span','',text));return b},num=(b,n)=>{b.firstChild.textContent=n};
   const fans=tile(ko('fans','mine51_fans'),'fans'),follow=tile(ko('follow','mine51_follow'),'follow'),liked=tile(ko('liked','mnLiked'),'liked'),said=tile(ko('said','mnSaid'),'said'),four=el('div','mnTiles');four.append(fans,follow,liked,said);
   account.follows().then(r=>num(follow,r.length),()=>{});fansOf().then(x=>{if(x)num(fans,x.n)},()=>{});      // 공개한 트리가 없거나 못 읽으면 수를 지어내지 않고 점으로 둔다
   acts().then(x=>{num(liked,many(x.liked));num(said,many(x.said))},()=>{});
   const here=Lang.now==='ko',near=li('내 체험','','near');if(here)import('/v51/nearlog.js').then(async m=>{near.lastChild.textContent=m.total(await m.data())}).catch(()=>{});
   const set=li(T('settings'),'','set'),help=li(T('mine51_help'),'','help',!!Notices.left()),full=document.fullscreenElement;if(typeof Me51==='object'&&Me51.dot)set.lastChild.before(Me51.dot());
   return [four,card(here&&li('내 성적표','',away(()=>Space51.record())),here&&near,li(T('wc_menu'),'',away(()=>Taste.welcome())),
    here&&innerWidth<=760&&document.documentElement.requestFullscreen&&li(full?'주소창 다시 보기':'전체 화면으로 보기','',away(()=>full?document.exitFullscreen():document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>LT.toast('이 브라우저에서는 안 돼요')))),
    set,help,li(T('logOut'),'',async()=>{try{if(await Store.out()){shut();LT.swap('/')}}catch{LT.toast(T('pleaseTryAgain'))}}))]
  },
  near(){const c=card(none(T('loadingDots')));c.classList.add('mnNear');import('/v51/nearlog.js').then(m=>m.draw(c)).catch(()=>c.replaceChildren(failed(()=>draw('near'))));return [c]},
  // 설정: 갈래 열하나를 먼저 고르고, 고르면 그 갈래만 한 화면에. 길면 넘긴다
  set:()=>[card(...SETS.map(([k,old],i)=>{const b=li(ko(k,old),k==='lang'?Lang.code:'','set'+i);b.dataset.set=k;if(k==='lang'&&typeof Me51==='object'&&Me51.dot)b.lastChild.before(Me51.dot());return b}))],
  help:()=>[card(finger(),li(T('howTo'),'','use'),Lang.now==='ko'&&li('사용 설명서 한곳에서 보기','',()=>window.open('/v51/docs/','_blank','noopener'))),card(li(say('door51_notices','notices'),'','notice',!!Notices.left()),ask()),card(li(T('hb_policy'),'','policy'))],
  lang(){const c=card(...Lang.rows().sort((a,b)=>LANGS.indexOf(a.lang)-LANGS.indexOf(b.lang)).map(b=>{const pick=b.onclick;b.type='button';b.className='';if(b.lang==='pt')b.textContent='Português (Brasil)';b.onclick=e=>{keep('lang');pick&&pick(e)};return b}));c.classList.add('mnLang');return [c]},
  blocks:()=>Safe.blocked(),
  // 보낸 트리와 이야기책을 한 곳에서 본다. 메모를 담은 트리 링크는 맨 위에 그렇다고 적는다(#3192). 없앤 링크는 받은 사람도 더 볼 수 없다.
  sent(){
   const c=card();c.id='mnSent';
   const fill=async()=>{
    c.replaceChildren(none(T('loadingDots')));
    const [links,books]=await Promise.allSettled([account.listMyShares(),sentBooks()]),bad=[links,books].some(x=>x.status==='rejected'),rows=[];
    const trees=links.status==='fulfilled'?links.value.filter(r=>r.status==='active'):[];
    for(const r of trees){const kind=T(r.withMemo?'sentWithMemo':r.mode==='video'?'sentVideo':'sentPlain');rows.push({id:r.id,memo:r.withMemo===true,at:Date.parse(r.createdAt)||0,name:Store.trees.find(t=>t.key===r.treeId)?.name||T('lovetree'),what:T('mine51_tree'),kind,go:'/v51/tree?t='+encodeURIComponent(r.id),off:()=>account.revokeShare(r.id)})}
    if(books.status==='fulfilled')for(const b of books.value)rows.push({id:b.bookId,memo:false,at:Date.parse(b.sentAt)||0,name:b.title||T('sb_book'),what:T('sb_book'),kind:b.operatorHidden?T('sb_hidden'):'',go:b.operatorHidden?'':'/v51/story?b='+encodeURIComponent(b.bookId),off:()=>dropBook(b.bookId)});
    rows.sort((a,b)=>Number(b.memo)-Number(a.memo)||b.at-a.at);
    const out=rows.map(r=>{
     const line=el('div','sfLine mnSentLine'),t=press('mnWho','',()=>window.open(r.go,'_blank','noopener')),x=el('span');line.dataset.share=r.id;line.dataset.memo=String(r.memo);if(!r.go)t.disabled=true;
     x.append(el('b','',r.name),el('small','',LT.list(LT.ago(r.at),r.what,r.kind)));t.append(x);
     const off=press('line small',say('st_unsend','sentRevoke'),async()=>{
      off.disabled=true;
      try{await r.off();line.classList.add('off');off.textContent=say('st_unsent','sentRevoked')}
      catch{off.disabled=false;LT.toast(T('pleaseTryAgain'))}
     },T('sentRevokeOf',{x:LT.list(r.name,r.what,r.kind)}));
     line.append(t,off);return line
    });
    if(bad){const x=el('div','mnNone');x.append(el('p','',T('listLoadFailed')),press('line small',T('loadFailedRetry'),fill));out.push(x)}
    else if(!out.length)out.push(none(say('mnNothing','sentLinksNone')));
    if(links.value?.partial)out.push(el('p','sfHint',T('sentLinksMore')));
    c.replaceChildren(...out)
   };
   void fill();return [c,el('p','sfHint',say('mine51_sentSay','sentLinksSay'))]
  },
  // 나를 팔로우한 러비: 서버의 공개 규칙이 고른 이름만 온다. 여기서 바로 팔로우할 수 있다.
  fans(){
   const c=card(none(T('loadingDots')));
   Promise.all([fansOf(),account.follows()]).then(([x,mine])=>{
    if(!x){c.replaceChildren(none(T('mine51_fansNone')));return}
    const on=new Set(mine.map(f=>f.who.toLowerCase()));
    const names=x.names.filter(who=>!Safe.hidesWho(who));c.replaceChildren(...(names.length?names.map(who=>{
     let yes=on.has(who.toLowerCase());const line=el('div','sfLine'),t=press('mnWho','',away(()=>LT.lovee(who))),b=press('','',async()=>{b.disabled=true;try{await account.follow(who,!yes);yes=!yes;paint()}catch{LT.toast(T('pleaseTryAgain'))}b.disabled=false}),paint=()=>{b.className='small '+(yes?'line':'yes');b.textContent=T(yes?'following':'follow');b.setAttribute('aria-pressed',String(yes))};
     paint();t.append(Lovee.avatar(who),el('b','',who));line.append(t,b);return line}):[none(T('mnNothing'))]))
   }).catch(()=>c.replaceChildren(failed(()=>draw('fans'))));
   return [el('p','mnHow',ko('fansSay','mine51_fansSay')),c]
  },
  follow(){
   const c=card(none(T('loadingDots')));
   account.follows().then(all=>all.filter(f=>!Safe.hidesWho(f.who))).then(r=>c.replaceChildren(...(r.length?r.map(f=>{const b=press('mnRow','',away(()=>LT.lovee(f.who))),t=el('span');t.append(el('b','',f.who));b.append(Lovee.avatar(f.who),t);return b}):[none(T('mnNothing'))]))).catch(()=>c.replaceChildren(failed(()=>draw('follow'))));
   return [el('p','mnHow',ko('followSay','mine51_followSay')),c]
  },
  liked:()=>actPage('liked',x=>actRow(x,x.title||x.treeTitle||T('lovetree'),x.treeTitle||T('lovetree'))),
  said:()=>actPage('said',x=>actRow(x,x.text,x.treeTitle||T('lovetree'),{comment:x.commentId})),
  // #3213 약관과 정책: 쪽의 모양은 디자인 v7.12 의 policy.js 그대로다. 글은 지금 쓰는 이용약관과 개인정보 처리방침으로 이어 준다(디자인의 글은 초안이라 옮기지 않았다).
  policy(){const go=(key,href)=>{const a=el('a','mnLi');a.append(el('span','',T(key)));a.href=href;a.target='_blank';a.rel='noopener';return a};return [card(go('md_terms',MyData.links.terms),go('md_privacy',MyData.links.privacy),ask(false))]},
  notice(){const c=card(...Notices.rows());Notices.seen();return [c]},
  // 처음에는 모두 접혀 있고 하나를 펼치면 앞의 것이 접힌다. 디자인의 열두 줄 가운데 5.1 에 아직 없는 느낌 한꺼번에 고르기 · 블로그에 붙이기는 뺐다.
  use(){
   const item=([k,old])=>{const ko=Lang.now==='ko'||!old,x=el('details','mnUse'),s=el('summary'),ol=el('ol');s.append(el('b','',T(ko?k+'T':old+'T')));ol.append(...T(k==='use51_see'&&matchMedia('(max-width:760px)').matches?'use51_seeP':ko?k:old).split('|').map(t=>el('li','',t)));x.name='mnUse';x.append(s,ol);return x};
   return [card(finger()),el('h3','mnG',T('useBasic')),card(...USES.map(item)),el('h3','mnG',T('useMore')),card(li(T('plays'),useCount(plays),'usePlay'),li(T('useShapeT'),useCount(shapes),'useShape'))]
  },
  // 놀이는 읽는 것보다 해 보는 것이 빠르다: 이름과 한 줄, 누르면 바로 열린다.
  usePlay(){
   if(!plays)return [card(none(T('loadingDots')))];
   return [card(el('p','mnHow',T('usePlay'))),...plays().flatMap(g=>[el('h3','mnG',g.name),card(...g.ids.map(x=>{const b=press('mnLi mnPlay','',()=>{shut();Arcade.open(x.id)}),t=el('span');b.dataset.play=x.id;t.append(el('b','',x.name));if(x.said&&x.id!=='whothis')t.append(el('small','',x.said));b.append(t,el('em','',T('tryIt')));return b}))])]},
  // 모양: 이름을 누르면 그 묶음 아래에 쓰는 법이 열린다. 한 번에 하나만 열린다.
  useShape(){
   if(!plays)return [card(none(T('loadingDots')))];
   const all=[];return shapes().flatMap(g=>{
    const c=card(),w=el('div','mnChips'),o=el('ol');c.classList.add('mnHows');o.id='mnHow_'+g.k;o.hidden=true;all.push([w,o]);
    w.append(...g.ids.map(id=>{const b=press('',SHAPES[id].name,()=>{const on=b.getAttribute('aria-expanded')==='true';for(const [x,y] of all){y.hidden=true;x.querySelectorAll('button').forEach(z=>z.setAttribute('aria-expanded','false'))}
      if(on)return;b.setAttribute('aria-expanded','true');o.replaceChildren(...how(id).split('|').filter(t=>!matchMedia('(max-width:760px)').matches||!t.includes('['+T('fullView')+']')&&!t.includes('[‹ ')).map(t=>el('li','',t)));o.hidden=false;o.scrollIntoView({block:'nearest'})});b.dataset.shape=id;b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls',o.id);return b}));
    c.append(w,o);return [el('h3','mnG',GROUP_NAME[g.k]),c]})}
 };
 // 갈래마다의 줄. 차례는 SETS 와 같다. 한국어 밖의 말은 이미 옮겨 둔 가까운 이름을 쓴다
 const KO={screen:'화면',memo:'속마음',light:'밝기',pal:'AI 와 친구',record:'취향과 기록',near:'체험',land:'나라',lang:'언어와 안내',fans:'나를 팔로우',follow:'내가 팔로우',liked:'공감 누른 순간',said:'내가 쓴 댓글',fansSay:'나를 팔로우하는 러비예요. 내가 새 트리를 심으면 그 러비의 트리 화면에 떠요',followSay:'내가 팔로우하는 러비예요. 새 트리를 심으면 트리 화면 맨 위에 떠요'},ko=(k,old)=>Lang.now==='ko'&&KO[k]||T(old);
 const SETS=[['screen','settings'],['open','setOpen'],['play','setPlay'],['pal','setPal'],['memo','note'],['record','taste_title'],['near','menuNear'],['land','country'],['news','alerts'],['safe','sf_title'],['lang','language']];
 const pick=(text,s)=>{const c=el('div','mnPick');c.append(el('span','',text),s);return c};
 const tuned=(b,k)=>{b.dataset[k]='';return b};
 // 댓글 보기: 트리 · 순간과 같은 네 가지, 같은 기억(talkwide.js)
 const talk=()=>{const c=el('div','mnPick mnTalk');c.append(el('span','',TalkWay.SEE),TalkWay.menu());return c};
 const SET={
  screen(){
   // 화면 친구: 로고 옆 고르기와 같은 값(brand.js)이다
   const w=el('div','mnPick mnFriend'),pals=el('div','mnPals'),paint=()=>pals.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===Brand.pin)));
   pals.append(...Brand.ids.map(id=>{const name=T(Brand.nameKey(id)),b=press('','',()=>{Brand.fix(Brand.pin===id?'':id);paint()},name),i=el('img');i.alt='';i.src=LT.lemon(id);b.title=name;b.dataset.id=id;b.style.setProperty('--c',Brand.color(id));b.append(i);return b}));paint();w.append(el('p','mnCap',T('mnPals')),pals);
   return [card(w,pick(ko('light','light'),seg(ko('light','light'),[['light',say('mnLight','light')],['dark',say('mnDark','dark')]],document.documentElement.dataset.theme==='light'?'light':'dark',k=>LT.light(k))))]
  },
  open:()=>[card(pick(T('setNewTree'),seg(T('setNewTree'),[['0',T('onlyMe')],['1',T('setAll')]],readLocal('newOpen')==='1'?'1':'0',k=>storeLocal('newOpen',k))))],
  play:()=>[card(more(m=>m.shortsRow(seg)),sw(T('setAuto'),readLocal('auto')!=='0',auto),talk(),sw(T('setTouch'),Sound.on,v=>Sound.set(v)),tuned(sw('움직임과 하트 효과',!Motion.calm,v=>Motion.set(!v)),'motion'),more(m=>m.sayRow()),more(m=>m.backRow()),sw(T('mine51_sound'),Volume.now>0,loud),tuned(sw('사진이 움직이게',readLocal('live')!=='0',v=>Live.set(v)),'live'))],
  pal:()=>[card(sw(T('mine51_walk'),!palResting()&&readLocal('limoRest')!=='1',walk),sw(T('setPal'),readLocal('limoOut')!=='0',v=>{storeLocal('limoOut',v?'1':'0');globalThis.Limo51?.out()}))],
  memo:()=>[memoSettings()],
  record:()=>[card(more(m=>m.record(li,away,sw).slice(1)))],
  near:()=>[card(more(m=>m.cam(sw).slice(1)))],
  land:()=>[card(more(m=>m.landRow()))],
  news(){
   const now=readLocal('news')==='daily'?'daily':'now';
   return [card(pick(T('setWhen'),seg(T('setWhen'),[['now',T('rightAway')],['daily',T('onceADay')]],now,k=>{storeLocal('news',k);News.look()})),...KINDS.map(([k,t])=>sw(T(t),!offs().includes(k),v=>{storeLocal('newsOff',JSON.stringify(v?offs().filter(x=>x!==k):[...offs(),k]));News.look()})))]
  },
  safe:()=>[card(li(T('sfBlockedTitle'),'','blocks'),li(T('sentLinks'),'','sent')),guard()],
  lang:()=>[card(li(T('language'),Lang.code,'lang'),again()),ways()]
 };
 SETS.forEach(([k],i)=>{PAGES['set'+i]=SET[k]});
 const NAMES={main:'myMenu',set:'settings',help:'mine51_help',fans:'mine51_fans',follow:'mine51_follow',liked:'mnLiked',said:'mnSaid',lang:'language',blocks:'sfBlockedTitle',sent:'sentLinks',notice:Lang.now==='ko'?'door51_notices':'notices',use:'howTo',usePlay:'plays',useShape:'useShapeT',policy:'hb_policy'};
 // #3063: 언어를 바꿔 화면을 다시 그린 뒤에도 내 메뉴를 열어 둔 채 그 자리로 돌아온다.
 const KEEP='lt51.mine';
 const keep=k=>{try{sessionStorage.setItem(KEEP,JSON.stringify({page:k,at}))}catch{}};
 // ---------- 창 ----------
 // 어느 화면이든 같은 크기의 창이다. 길면 스크롤하지 않고 장으로 나눠 넘기고, 앞으로 가기는 위와 아래에 다 있다(아래 줄은 넘길 장이 있을 때만).
 let sheet=null,at=0,blocks=[],name='main';
 const titleOf=k=>{const ext=typeof Me51==='object'?Me51:null,s=/^set(\d+)$/.exec(k);return s?ko(...SETS[+s[1]]):k==='near'?'내 체험':T(NAMES[k]||(ext&&ext.names?ext.names[k]:''))};
 const toBack=()=>draw(PARENT[name]||'main',name);
 // 나눠 담은 줄을 처음 칸으로 되돌린다. 그사이 새로 온 줄(늦게 받은 목록 · 더 보기)은 뒤에 잇고, 통째로 바뀐 칸은 새것만 남긴다
 function whole(c){if(!c.rows)return;const now=[...c.children],fresh=now.filter(x=>!c.rows.includes(x)),had=c.first.some(x=>x.isConnected);const rows=had?[...c.rows.filter(x=>x.isConnected),...fresh]:now;c.rows=c.first=null;c.append(...rows)}
 function lay(stay,tight){
  const {body,foot}=sheet;if(!tight)foot.hidden=true;const room=body.clientHeight;if(!room)return;const keep=stay?at:0,held=d.contains(document.activeElement)?document.activeElement:null;
  for(const b of blocks)whole(b);const one=el('div','mnPg');one.append(...blocks);body.replaceChildren(one);
  const gap=11,sizes=blocks.map(b=>({b,h:b.offsetHeight,rows:b.classList.contains('mnCard')&&b.children.length>1?[...b.children].map(x=>[x,x.offsetHeight]):null})),pages=[];let cur=null,left=0;const fresh=()=>{cur=el('div','mnPg');pages.push(cur);left=room};fresh();
  sizes.forEach(({b,h,rows},i)=>{
   const next=sizes[i+1],head=b.classList.contains('mnG')&&next?gap+Math.min(next.h,next.rows?next.rows[0][1]*2+20:next.h):0;if(h+head<=left){cur.append(b);left-=h+gap;return}
   if(!rows||head){if(cur.childElementCount)fresh();cur.append(b);left-=h+gap;return}
   const pad=h-rows.reduce((n,x)=>n+x[1],0);if(h<=room&&left<room*.45||left<pad+rows[0][1]+(rows[1]?.[1]||0)){if(cur.childElementCount)fresh();if(h<=room){cur.append(b);left-=h+gap;return}}
   b.rows=rows.map(x=>x[0]);let box=null,sum=pad;for(const [x,xh] of rows){if(!box||sum+xh>left){if(box){fresh();box=b.cloneNode(false);box.removeAttribute('id');box.className=b.className}else box=b;cur.append(box);sum=pad}if(x.parentNode!==box||box!==b)box.append(x);sum+=xh}b.first=[...b.children];left-=sum+gap
  });
  if(pages.length>1&&!tight){foot.hidden=false;body.replaceChildren(...pages);return lay(stay,true)}      // 나눈 줄이 화면에 있어야 다시 모을 때 빠지지 않는다
  body.replaceChildren(...pages);sheet.pages=pages;const spot=held?pages.findIndex(p=>p.contains(held)):-1;turn(spot>=0?spot:keep);if(held&&held.isConnected)held.focus({preventScroll:true});seen()
 }
 function turn(i,way=0){
  const {pages,body,foot,dots,next}=sheet;at=Math.max(0,Math.min(pages.length-1,i));pages.forEach((p,j)=>{p.hidden=j!==at});body.scrollTop=0;
  if(way&&!reduced())pages[at].animate([{opacity:0,translate:way*26+'px 0'},{opacity:1,translate:'0 0'}],{duration:210,easing:'ease-out'});
  dots.replaceChildren(...(pages.length>1?pages.map((_,j)=>{const b=press('','',()=>turn(j,j>at?1:-1),String(j+1)+' / '+pages.length);b.setAttribute('aria-pressed',String(j===at));return b}):[]));next.style.visibility=at<pages.length-1?'':'hidden';foot.classList.toggle('paged',pages.length>1);egg()
 }
 // 빈 곳에는 화면 친구가 앉아 있다가, 누르면 가장 많이 담은 사람의 사진을 꺼내 준다
 function egg(){
  const {body,pages}=sheet,p=pages[at];body.querySelector('.mnEgg')?.remove();if(!Store.nick||body.clientHeight-p.offsetHeight<170)return;
  const by=new Map();for(const t of Store.trees)for(const m of t.moments)if(!m.out&&/^[\w-]{11}$/.test(m.id))for(const w of People.wide(m,t))by.set(w,[...(by.get(w)||[]),m]);
  const top=[...by].sort((a,b)=>b[1].length-a[1].length)[0],f=el('img','mnEggF'),b=press('mnEgg','',()=>{if(top)b.setAttribute('aria-pressed',String(b.classList.toggle('see')));else f.src='/v5/lemon/'+Brand.now+'-wow.webp'},top&&Lang.now==='ko'?People.call(top[0])+' 사진 꺼내기':Lang.now==='ko'?'화면 친구':T('mnPals'));f.alt='';f.src=LT.lemon(Brand.now);b.append(f);
  if(top){b.setAttribute('aria-pressed','false');const c=el('span','mnEggP'),i=LT.pic(el('img'),{...top[1].at(-1),thumb:true});i.alt='';c.append(i,el('b','',People.call(top[0])),el('small','',Lang.now==='ko'?top[1].length+'번 멈춤':T('momentsN',top[1].length)));b.append(c)}
  body.append(b)
 }
 // 늦게 오는 줄이 생기면 다시 나눈다
 let wait=0;const eye=new MutationObserver(()=>{if(!wait)wait=requestAnimationFrame(()=>{wait=0;if(d.open&&sheet)lay(true)})}),seen=()=>{eye.takeRecords();eye.disconnect();for(const b of blocks)eye.observe(b,{childList:true})};
 addEventListener('resize',()=>{if(d.open&&sheet)lay(true)});
 d.addEventListener('toggle',e=>{if(e.target.matches?.('details.mnUse'))lay(true)},true);
 function draw(k,from='',page=0){
  const ext=typeof Me51==='object'?Me51:null,make=PAGES[k]||(ext&&ext.pages?ext.pages[k]:null),main=k==='main'||!Store.nick&&!PARENT[k],mine=main&&!!Store.nick;name=k;
  const head=el('header'),h=el('h2','',mine?'':titleOf(k)),x=press('mnX','✕',shut,T('close'));h.id='mineTitle';
  const lead=mine?press('mnLead','',away(()=>LT.me()),say('meEdit','me')):main?el('span','mnLead'):press('mnBack','‹',toBack,T('goBack'));
  if(main){const i=el('img'),p9=readLocal('me.photo');i.alt='';i.src=p9||LT.lemon(Store.me?.characterId||Brand.now);if(p9)i.className='photo';lead.append(i)}
  if(mine){const me=press('mnMe','',away(()=>LT.me()));me.append(el('b','',Store.nick),el('small','',say('meEdit','myMenu')+' ›'));h.append(me)}
  head.append(lead,h,x);
  const body=el('div','mnBody'),foot=el('footer','mnFoot'),dots=el('nav','mnDots'),next=press('mnNext','',()=>turn(at+1,1)),prev=press('mnPrev','',()=>at?turn(at-1,-1):main?shut():toBack());
  next.textContent=(Lang.now==='ko'?'다음':T('next2'))+' ›';prev.textContent='‹ '+(Lang.now==='ko'?'앞으로':T('goBack'));foot.append(prev,dots,next);dots.ariaLabel=titleOf(k);
  blocks=(make?make():[]).filter(Boolean);sheet={body,foot,dots,next,pages:[]};at=page;const one=el('div','mnPg');one.append(...blocks);sheet.pages=[one];body.append(one);foot.hidden=true;d.replaceChildren(head,body,foot);d.dataset.page=k;
  const mark=sheet;if(d.open){lay(true);const to=from&&body.querySelector('[data-to='+from+']');if(to){const i=sheet.pages.findIndex(p=>p.contains(to));if(i>=0)turn(i)}(to||(lead.matches('button')?lead:x)).focus()}else requestAnimationFrame(()=>{if(mark===sheet&&d.open)lay(true)});seen()
 }
 // #3184: AI 창의 아래 줄에서 사용법 · 새 소식을 바로 연다. 사용법 · 새 소식 · 약관과 정책은 손님도 본다.
 const GUEST=['help','use','usePlay','useShape','notice','policy'];
 function open(k){
   const page=typeof k==='string'?k:'main';
   if(!Store.nick&&!GUEST.includes(page))return LT.login();
   LT.quiet();draw(page);go.setAttribute('aria-expanded','true');if(!d.open)d.showModal()
 }
 // 언어를 바꿔 화면이 다시 열리면, 적어 둔 자리로 내 메뉴를 다시 연다.
 try{
  const want=JSON.parse(sessionStorage.getItem(KEEP)||'null');
  if(want&&want.page){sessionStorage.removeItem(KEEP);
   // 앱이 첫 화면을 다 그린 뒤(up)에 연다 — 그 전에 열면 첫 화면 그리기가 닫아 버린다.
   const again=()=>{if(!Store.nick||!document.documentElement.classList.contains('up'))return requestAnimationFrame(again);LT.quiet();draw(want.page,want.from||'',want.at||0);go.setAttribute('aria-expanded','true');if(!d.open)d.showModal();if(want.page==='lang'){const on=d.querySelector('.mnBody button[aria-pressed=true]');on?.focus({preventScroll:true})}};
   requestAnimationFrame(again)
  }
 }catch{}
 function off(){go.setAttribute('aria-expanded','false')}
 function shut(){if(d.open)d.close();off()}
 d.addEventListener('close',off);
 let down=false;const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)};
 d.addEventListener('pointerdown',e=>{down=outside(e)});d.addEventListener('click',e=>{if(down&&outside(e))shut();down=false});
  // 러비가 새 트리를 심었을 때(account.js 의 save): [새 트리]를 [모두]로 둔 사람의 것은 바로 공개한다. 놀이 결과는 디자인처럼 그대로 두고, '나만 보기로 담아요'라고 알리는 북마크 · 재생목록(keepMine)은 공개하지 않는다.
 globalThis.NewTree51=async(key,tree)=>{
   if(!key||tree?.play||tree?.keepMine||readLocal('newOpen')!=='1')return;
   try{await account.open(key,true)}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('mine51_openFail'))}
 };
 return {open,shut,off:k=>offs().includes(k==='reply'?'comment':k),plays:registerPlays,go(k,from=''){draw(k,from)},get on(){return d.open}}
})();
