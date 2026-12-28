'use strict';
// #3063 이야기책: 이야기 엮기(weave) · 책 보기(read) · 받은 책(receive, /v51/story?b=번호) · 보낸 책(sent). 모양은 확정 디자인 v7.12 의 story.js 그대로다(#3213 72 · 73).
// 서버에는 번호와 엮은 제목만 보낸다(server/v5-story-book-service.js): (트리, 순간) 짝을 차례대로, 순간마다 메모를 함께 보낼지, 누구의 이야기인지, 표지 모양과 사진 자리. 책의 글 · 영상 · 느낌 · 담은 날은 서버가 저장된 트리에서 만든다.
const Storybook=(()=>{
 const {el,button}=LT,BASE='/api/v5/story-books',ID=/^sb\.[A-Za-z0-9_-]{43}$/;
 const WHY=[['hate','sfHate'],['sexual','sfSexual'],['privacy','sfPrivacy'],['spam','sfSpam'],['copyright','sfCopyright'],['other','sfOther']];
 const still=matchMedia('(prefers-reduced-motion: reduce)');
 const model=()=>import('/v51/storybook-model.mjs');
 const urlOf=id=>location.origin+'/v51/story?b='+encodeURIComponent(id);
 const day=t=>{const d=new Date(t);return Number.isFinite(d.getTime())?d.toLocaleDateString(document.documentElement.lang||'ko',{year:'numeric',month:'long',day:'numeric'}):''};
 const thumb=(src,cls='')=>{const m=src&&typeof src==='object'?src:{id:src,thumb:true};const i=LT.pic(el('img',cls),m);i.alt='';return i};
 const name=m=>m.title||T('sb_noTitle');
 const link=(cls,text,href)=>{const a=el('a',cls,text);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a};

 // ---------- 서버와 말하기 ----------
 async function call(path,{method='GET',body,key='',wait=20000}={},fresh=false){
  const init={method,credentials:'same-origin',headers:{accept:'application/json'}};
  if(body!==undefined){init.headers['content-type']='application/json';init.body=JSON.stringify(body)}
  if(key)init.headers['idempotency-key']=key;
  if(typeof AbortSignal.timeout==='function')init.signal=AbortSignal.timeout(wait);
  let res,data=null;
  try{res=await fetch(path,init);if((res.headers.get('content-type')||'').includes('application/json'))data=await res.json()}
  catch{throw Object.assign(new Error('offline'),{status:0,code:'offline'})}
  if(res.status===401&&!fresh&&await fetch('/auth/refresh',{method:'POST',credentials:'same-origin'}).then(r=>r.ok,()=>false))return call(path,{method,body,key,wait},true);
  if(res.ok&&data)return data;
  const code=String(data?.error?.code||''),e=Object.assign(new Error('story'),{status:res.ok?0:res.status,code,wait:Number(data?.error?.retryAfterSeconds||res.headers.get('retry-after'))||0});
  ServerApi.notifySanction?.(code,res.status);
  throw e
 }
 const blocked=e=>e.code==='member_write_restricted'||e.code==='account_suspended';
 // 못 한 까닭을 서버가 알려 준 만큼만 적는다. 그 밖에는 화면마다의 말(other)을 쓴다.
 function reason(e,other){
  if(blocked(e))return T('sanctionBlocked');
  if(e.status===401)return T('sb_needLogin');
  if(e.status===429)return e.wait?T('sb_waitMin',Math.max(1,Math.ceil(e.wait/60))):T('sb_waitLater');
  if(!e.status)return T('sb_offline');
  return T(other)
 }

 // ---------- 창 ----------
 // 닫으면 브라우저가 연 단추로 초점을 돌려준다. Tab 은 창 안에서만 돈다.
 function sheet(id,label){
  const d=el('dialog','sb');d.id=id;d.setAttribute('aria-labelledby',label);document.body.append(d);
  d.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const all=[...d.querySelectorAll('button,a[href],input,select,textarea')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length&&!x.closest('[inert]')&&getComputedStyle(x).visibility!=='hidden');
   if(!all.length){e.preventDefault();return}
   const on=document.activeElement,i=all.indexOf(on);
   if(e.shiftKey?i<=0:i===all.length-1){e.preventDefault();all.at(e.shiftKey?-1:0).focus()}
  });
  return d
 }
 const make=sheet('storyMake','smTitle'),read=sheet('storyRead','srTitle'),tell=sheet('storyTell','stTitle');
 // 책 안의 검은 테두리는 자판을 쓰는 동안에만 보인다(storybook.css 의 [data-keys]). 링크로 막 열었거나 손가락 · 마우스로 넘길 때는
 // 초점은 그대로 옮기되 테두리를 그리지 않는다. 글을 적는 칸의 테두리는 늘 보인다.
 addEventListener('keydown',()=>read.setAttribute('data-keys',''),true);addEventListener('pointerdown',()=>read.removeAttribute('data-keys'),true);
 function head(d,id,title,back=null){
  const h=el('header'),t=el('h2','',title);t.id=id;t.tabIndex=-1;
  if(back)h.append(button('sbIcon','‹',back,T('goBack')));
  const x=button('sbIcon','',()=>d.close(),T('close'));x.innerHTML=icon('close');
  h.append(t,x);return h
 }
 // 한 걸음을 그리고 제목으로 초점을 옮긴다(누른 단추가 사라져도 읽던 자리를 잃지 않게).
 function lay(d,id,title,back,body,foot=[]){
  const b=el('div','sbBody'),f=el('footer','sbFoot');b.append(...body);f.append(...foot);
  d.replaceChildren(head(d,id,title,back),b,...(foot.length?[f]:[]));
  if(!d.open)d.showModal();
  d.querySelector('#'+id).focus({preventScroll:true})
 }
 const say=(cls,text)=>el('p',cls,text);
 const trouble=(text,again,...more)=>{const box=el('div','sbTrouble');box.setAttribute('role','alert');box.append(say('',text));const acts=el('div','sbActs');if(again)acts.append(button('line',T('loadFailedRetry'),again));acts.append(...more);if(acts.children.length)box.append(acts);return box};
 const loading=()=>{const p=say('sbSoft',T('loadingDots'));p.setAttribute('role','status');return p};
 async function copy(id,said){
  try{await navigator.clipboard.writeText(urlOf(id));said.textContent=T('linkCopied')}catch{said.textContent=T('couldntCopyTheLink')}
 }

 // ---------- 이야기 엮기(72): 확정 디자인 v7.12 의 story.js ----------
 // 내 트리에 흩어진 순간 가운데 고른 사람 · 기간 · 트리에 맞는 것을 모아 책으로 넘겨 본다. 메모는 쓴 그대로 나에게만 보이고, 보내기 전에는 아무것도 나가지 않는다.
 let job=0;
 make.addEventListener('close',()=>{++job});
 const row=items=>{const ul=el('ul','sbList');ul.append(...items);return ul};
 const fresh=()=>({who:null,days:0,from:'',to:'',tree:'',n:12}),how={whoOf:(m,t)=>People.wide(m,t),hit:(...a)=>Folks.hit(...a),mood:m=>Feel51.mood(m),gone:id=>!!sc?.Gone.has(id)};
 const own=t=>!!(t&&t.mine!==false&&t.key&&!t.mix),mine=()=>Store.trees.filter(own);
 const call1=id=>Folks.isGroup(id)?People.name(id):People.name(id).split(' ').at(-1);
 const dot=t=>new Date(t).toLocaleDateString('ko-KR',{year:'numeric',month:'numeric',day:'numeric'}).replace(/\.$/,'');
 const long=items=>{const s=web.span(items);return s?T(`st_${s[0]}`,s[1]):''};
 const fell=(who,items)=>{const l=long(items);return l?T('st_title',{who,long:l}):T('st_titleNone',{who})},loved=items=>{const l=long(items);return l?T('st_loved',l):T('st_lovedNone')};
 let opt=fresh();
 async function weave(tree=null,person=''){
  if(!Store.nick){LT.login();return}
  LT.quiet();const token=++seq;
  // 장면 고르기(scenes11)는 만드는 사람의 한국어 화면에서만 받는다. 못 받아도 책은 엮인다
  try{await tools();sc??=ko()?await import('/v51/scenes11.js').then(async m=>{await m.ready9;return m},()=>null):null}catch{LT.toast(T('pleaseTryAgain'));return}
  if(token!==seq)return;
  const o={...fresh(),...(person?{who:[person]}:{}),...(tree?.key?{tree:tree.key,who:[]}:{})};if(!tree?.key)o.who=web.pickWho(o,web.pool(mine(),o,how)).slice(0,1);
  const kept=tree?.key?null:sc?.saved(one(o),'st');bind(o,kept?.length>1?kept.map(scene):null)
 }
 // 한 사람의 책이면 그 사람, 아니면 빈 글자: 고른 장면을 기억하는 이름
 const one=o=>o.who?.length===1?o.who[0]:'';
 // 장면 고르기에서 온 장면. 가위로 자른 것은 이 책에만 쓰이고, 고른 대로 끝까지 보인다
 const scene=x=>({m:x.m,tree:x.tree,at:x.at0??x.at,feel:Feel51.mood(x.m),memo:x.m.memo||'',film:x.film??true,...(x.links?{links:x.links}:{}),cut:!!x.cut,long:!!x.cut,alts:[]});
 function again(){sc.keep(one(opt),'st',null);bind(opt)}
 function choose(){
  const o=opt,n=run.items.length;
  sc.edit({id:one(o),kind:'st',items:run.items.map(x=>({...x})),n:[4,8,12,16,24].find(k=>k>=n)||24,sizes:[4,8,12,16,24],least:2,title:'이야기책에 넣을 장면',done:l=>bind(o,l.map(scene))})
 }
 function bind(o,given=null){
  const g=given?null:web.gather(mine(),o,how),who=given?web.pickWho(o,web.pool(mine(),o,how)):g.who,items=given||g.items;if(items.length<2){LT.toast(T(web.pool(mine(),fresh(),how).length<2?'st_few':'st_fit'));return false}
  opt=o;const vols=web.volumes(items,o.n),n=who.map(call1),nv=vols.length,whole=n.length&&n.length<3?fell(n.join(' · '),items):loved(items);
  const names=n.length>2?T('st_andMore',{x:n[0],n:n.length-1}):n.join(' · ')||T('st_all');
  const turn=k=>show({kind:'own',items:vols[k],vol:k,vols:nv>1?vols:null,turn,names,who:n.length?n.slice(0,2).join(' · '):T('st_me'),title:nv>1?whole+' · '+T('st_vol',k+1):whole});
  turn(0);const mark=run;
  // 볼 수 없는 영상이 섞였는지 미리 알아보고, 있으면 표지를 보는 동안에만 다시 뽑는다
  void sc?.Gone.check(items.slice(0,60).filter(x=>x.film&&!x.m.kind).map(x=>x.m.id)).then(b=>{if(!b.size||run!==mark||run.at||layer||document.getElementById('scenes')?.open)return;const rest=items.filter(x=>!sc.Gone.has(x.m.id));if(!given||rest.length>1)bind(o,given?rest:null)});
  return true
 }
 const whenOf=o=>o.days==='pick'?(o.from||T('st_from'))+' ~ '+(o.to||T('st_to')):o.days==='year'?T('st_dYear'):o.days?T('st_recent',o.days):T('st_d0');
 const told=()=>[run.names,whenOf(opt),T('st_scenes',run.items.length)].join(' · ')+'  '+T('st_pick');

 // 위에 뜨는 판(고르기 · 보내기). 뒤는 만질 수 없고, Esc 는 이 판부터 닫는다.
 function over(cls,label){
  const from=document.activeElement,box=el('div','stAsk'),w=el('div',cls),rest=[...read.children];
  clearTimeout(timer);w.setAttribute('role','dialog');w.setAttribute('aria-label',label);w.tabIndex=-1;box.append(w);rest.forEach(x=>{x.inert=true});read.append(box);
  const me={box,w,busy:false,shut(){if(layer!==me||me.busy)return;layer=null;box.remove();rest.forEach(x=>{x.inert=false});if(from?.isConnected)from.focus({preventScroll:true})}};
  box.onclick=e=>{if(e.target===box)me.shut()};layer=me;return me
 }
 // 고르는 창: 누구 · 언제 · 어디서 · 몇 장면
 function picker(){
  let o={...opt,who:web.pickWho(opt,web.pool(mine(),opt,how))};
  const lay1=over('stSet',T('st_pickTitle')),body=el('div','stSetIn'),sum=el('p','stSum'),yes=button('stGo',T('st_weave'),()=>{const next=o;lay1.shut();bind(next)});sum.setAttribute('role','status');
  const chip=(id,t,on,f)=>{const b=button('stChip',t,()=>{f();draw(id)});b.dataset.id=id;b.setAttribute('aria-pressed',String(on));return b},rowOf=(t,...x)=>{const d=el('div','stSetRow'),r=el('div','stChips');r.setAttribute('role','group');r.setAttribute('aria-label',t);r.append(...x);d.append(el('b','',t),r);return d};
  const draw=(focus='')=>{
   const list=web.pool(mine(),o,how),people=web.names(list),top=body.querySelector('.stChips')?.scrollTop||0;for(const k of o.who)if(!people.some(p=>p[0]===k))people.push([k,0]);
   const day1=(v,t)=>chip('d'+v,t,o.days===v,()=>{o.days=v;if(v==='pick'&&!o.from){o.from=web.ymd(Date.now()-29*864e5);o.to=web.ymd(Date.now())}});
   const date=k=>{const i=el('input','');i.type='date';i.value=o[k];i.max=web.ymd(Date.now());i.dataset.id='date'+k;i.setAttribute('aria-label',T(k==='from'?'st_fromDay':'st_toDay'));i.onchange=()=>{o[k]=i.value;draw(i.dataset.id)};return i};
   const tree=el('select','');tree.dataset.id='tree';tree.setAttribute('aria-label',T('st_whichTree'));
   for(const [v,t] of [['',T('st_allTrees')],...mine().filter(t=>t.moments.length>1).map(t=>[t.key,t.name+' · '+t.moments.length])]){const x=el('option','',t);x.value=v;x.selected=v===o.tree;tree.append(x)}
   tree.onchange=()=>{o.tree=tree.value;draw('tree')};
   body.replaceChildren(rowOf(T('st_who'),chip('all',T('st_all'),!o.who.length,()=>{o.who=[]}),...people.slice(0,24).map(([k,n])=>chip('p'+k,call1(k)+' '+n,o.who.includes(k),()=>{o.who=o.who.includes(k)?o.who.filter(x=>x!==k):[...o.who,k]}))),
    rowOf(T('st_when'),day1(7,T('st_days',7)),day1(30,T('st_days',30)),day1(100,T('st_days',100)),day1('year',T('st_dYear')),day1(0,T('st_d0')),day1('pick',T('st_dPick')),...(o.days==='pick'?[date('from'),el('i','','~'),date('to')]:[])),
    ...(mine().length>1?[rowOf(T('st_where'),tree)]:[]),rowOf(T('st_many'),...[8,12,24,0].map(v=>chip('n'+v,v?String(v):T('st_all'),o.n===v,()=>{o.n=v}))));
   body.querySelector('.stChips').scrollTop=top;if(focus)[...body.querySelectorAll('[data-id]')].find(x=>x.dataset.id===focus)?.focus({preventScroll:true});
   const g=web.gather(mine(),o,how),n=g.items.length,sec=web.seconds(g.items,quick()),k=web.volumes(g.items,o.n).length;
   sum.textContent=n<2?T('st_sumFew',g.all.length):k>1?T('st_sumVols',{n,k,m:Math.max(1,Math.round(sec/60/k))}):T('st_sum',{all:g.all.length,n,t:sec<55?T('st_secs',Math.max(10,Math.round(sec/10)*10)):T('st_mins',Math.max(1,Math.round(sec/60)))});
   yes.disabled=n<2
  };
  lay1.w.append(el('h2','',T('st_pickTitle')),body,sum,yes,button('stNo',T('st_cancel'),()=>lay1.shut()));draw();lay1.w.querySelector('.stChip').focus({preventScroll:true})
 }

 // ---------- 보내기: 표지를 고르고, 메모도 함께 보낼지 한 번 묻는다. 처음 값은 영상만이다 ----------
 // 표지 그림은 이 화면에서 보기만 한다(어디에도 올리거나 내려받지 않는다). 서버에는 표지 모양과 사진 자리만 가고, 첫 번째로 고른 사진의 순간이 받은 책의 부채 맨 앞에 선다.
 async function send(){
  const r=run,items=r.items.filter(x=>!x.off);if(items.length<2){LT.toast(T('st_few'));return}
  const art=await import('/v51/storyart.mjs').then(x=>x.StoryArt,()=>null);if(run!==r||layer)return;
  let pick=Math.max(0,Math.min(3,+readLocal('storyCover')||0)),count=0;const photos=[],lay1=over('stCover',T('st_coverAsk')),grid=el('div','stPick'),strip=el('div','stPhotos');
  const paint=i=>art?.draw({title:r.title,items,cover:i,photos});
  grid.append(...T('st_covers').split('|').map((t,i)=>{const b=button('','',()=>{pick=i;[...grid.children].forEach((x,k)=>x.setAttribute('aria-pressed',String(k===i)))}),c=el('canvas');b.append(c,el('span','',t));b.setAttribute('aria-pressed',String(i===pick));return b}));
  const redraw=()=>{const k=++count;[...grid.children].forEach((b,i)=>paint(i)?.then(cv=>{if(k===count)b.querySelector('canvas').replaceWith(cv)}).catch(()=>{}))};
  // 표지 사진은 유튜브 순간만 고를 수 있다(서버가 받는 것과 같다. 그 밖의 순간을 실으면 책 전체를 거절한다). photos 는 책 안의 자리다
  const mark=()=>[...strip.children].forEach(c=>{const n=photos.indexOf(+c.dataset.i);c.dataset.n=n<0?'':n+1;c.setAttribute('aria-pressed',String(n>=0))});
  strip.append(...items.flatMap((x,i)=>{if(x.m.kind)return [];const b=button('','',()=>{const at=photos.indexOf(i);if(at>=0)photos.splice(at,1);else{if(photos.length>2)photos.shift();photos.push(i)}mark();redraw()},T('momentNo',i+1));b.append(pic1(x.m));b.dataset.i=String(i);b.dataset.n='';b.setAttribute('aria-pressed','false');return [b]}));
  const memos=items.filter(x=>x.memo).length;
  const out=el('div');out.setAttribute('role','alert');
  const go2=(withMemo,b)=>{if(lay1.busy)return;storeLocal('storyCover',String(pick));post({r,items,withMemo,cover:pick,photos,b,out,lay1,again:()=>go2(withMemo,b),pic:()=>paint(pick)})};
  const plain=button(memos?'stLine':'stGo',T(memos?'st_noMemoSend':'st_go'),()=>go2(false,plain)),both=memos?button('stGo',W('st_withMemo'),()=>go2(true,both)):null;
  // 담은 날과 느낌은 메모를 함께 보내든 영상만 보내든 책에 들어간다. 누르기 전에 읽도록 단추 위에 늘 적는다
  lay1.w.append(el('h2','',T('st_coverAsk')),grid,...(strip.children.length?[el('p','stPhotoSay',T('st_photos')),strip]:[]),
   ...(memos?[say('',W('st_askSay',memos))]:[]),
   say('stDates',T('st_datesToo')),
   out,...(both?[both]:[]),plain,button('stNo',T('st_cancel'),()=>lay1.shut()));
  redraw();lay1.w.focus({preventScroll:true});lay1.w.scrollTop=0
 }
 // 여러 트리의 순간도 서버가 한 권으로 묶는다. 트리를 새로 만들지 않고 (트리, 순간) 짝을 책의 차례대로 보낸다.
 async function post({r,items,withMemo,cover,photos,b,out,lay1,again,pic}){
  lay1.busy=true;const text=b.textContent,rest=[...lay1.w.querySelectorAll('button')].filter(x=>!x.disabled);
  const free=()=>{lay1.busy=false;rest.forEach(x=>{x.disabled=false});b.textContent=text};
  out.replaceChildren();
  if(!await Agree.ask()||layer!==lay1){lay1.busy=false;return}      // #3182
  rest.forEach(x=>{x.disabled=true});b.textContent=T('sb_sending');
  let got,body;
  try{
   // 메모는 글이 아니라 함께 보낼지만 알린다(글은 서버가 내 트리에서 읽는다). 고르지 않은 메모는 표시조차 싣지 않고, 뺀 쪽은 짝도 가지 않는다.
   //   제목은 늘 보낸다(빼면 첫 순간의 트리 제목이 책 이름이 된다). 표지 사진은 책 안의 자리로 보낸다. 누구의 이야기인지는 서버가 받는 길이일 때만 싣는다.
   const who=typeof r.who==='string'&&r.who.trim()&&r.who.length<=24?r.who:'';
   body={moments:items.map(x=>({treeId:x.tree,momentId:x.m.momentKey,...(withMemo&&x.memo?{memo:true}:{}),...(x.cut&&!x.m.kind&&x.m.end>x.m.start?{start:x.m.start,end:x.m.end}:{})})),title:r.title.slice(0,100),...(who?{who}:{}),art:{cover,photos:[...photos]},...(r.look?{look:r.look}:{})};
   got=(await call(BASE,{method:'POST',body,wait:45000})).book
  }catch(e){
   free();if(layer!==lay1){if(!blocked(e))LT.toast(T(e.status?'sb_sendFail':'sb_unsure'),[T('sb_sentGo'),()=>sent()]);return}
   const said=e.status===409?T('sb_full',30):e.status===413?W('sb_tooBig'):e.status===429?T('sb_often')+' '+reason(e):!e.status?T('sb_unsure'):e.status===400||e.status===404?T('sb_changed'):reason(e,'sb_sendFail');
   out.replaceChildren(trouble(said,[400,404,409,413].includes(e.status)||blocked(e)?null:again,...(e.status===401?[button('yes',T('logIn'),()=>LT.login())]:[]),...([0,409].includes(e.status)?[button('line',T('sb_sentGo'),()=>sent())]:[])));
   out.scrollIntoView({block:'nearest'});return
  }
  free();if(layer!==lay1){LT.toast(T('sb_done'),[T('sb_sentGo'),()=>sent()]);return}
  const wrote=x=>!!(x.memo||x.note);
  done(got,lay1,pic,got.moments.length!==items.length||got.moments.some((x,i)=>wrote(x)!==!!body.moments[i].memo))
 }
 // 디자인처럼 공유 창으로 이어진다. 그림에는 유튜브 사진이 들어가므로 보여 주기만 한다
 function done(book,lay1,pic,differs){
  lay1.shut();
  void Share.link({url:urlOf(book.bookId),name:book.title,draw:pic,say:look?.ASK||[],note:differs?T('sb_differs'):''})
 }
 // 트리로 두기 · 이 영상들 담기: 이 책의 순간으로 나만 보는 트리를 만든다. 메모는 메모 칸에 그대로 둔다(한마디로 옮기지 않는다).
 async function keep(b){
  if(!Store.nick){LT.login();return}
  const r=run;b.disabled=true;
  try{
   if(!r._slip||r._slip.title!==r.title){
    const stamp=()=>newKey();
    r._slip={title:r.title,keepKey:stamp(),clientKey:'v5-book-'+crypto.randomUUID(),moments:r.kind==='own'?r.items.map(({m})=>{const {comments,likes,liked,put,...rest}=m;return {...rest,momentKey:stamp()}}):r.items.filter(x=>x.film&&!x.m.kind).map(({m})=>({id:m.id,start:m.start,hit:m.start,end:m.end,whole:m.whole,out:false,note:'',memo:'',ticks:[],shape:'',vertical:!!m.vertical,videoTitle:m.videoTitle||'',momentKey:stamp()}))};
   }
   const moments=r._slip.moments;
   const {key}=await account.save({name:r.title.slice(0,40),kind:'basic',skin:'auto',moments,keepMine:true,keepKey:r._slip.keepKey,clientKey:r._slip.clientKey});
   delete r._slip;
   await Store.load().catch(()=>{});if(run!==r)return;
   after=()=>LT.go('/tree?t='+encodeURIComponent(key));read.close()
  }catch(e){b.disabled=false;LT.toast(T(String(e?.message)==='503'?'saveUnsure':'pleaseTryAgain'))}
 }

 // ---------- 보낸 책 ----------
 async function sent({back=null,note=''}={}){
  if(!Store.nick){LT.login();return}
  LT.quiet();const id=++job;
  lay(make,'smTitle',T('sb_sentTitle'),back,[loading()]);
  let books;
  try{books=(await call(BASE)).books||[]}
  catch(e){if(id===job)lay(make,'smTitle',T('sb_sentTitle'),back,[trouble(reason(e,'sb_loadFail'),()=>sent({back}),...(e.status===401?[button('yes',T('logIn'),()=>LT.login())]:[]))]);return}
  if(id!==job)return;
  const said=say('sbSaid',note);said.setAttribute('role','status');
  lay(make,'smTitle',T('sb_sentTitle'),back,[
   say('sbCount',T('sb_sentN',{n:books.length,max:30})),
   ...(books.length>=30?[say('sbOpen',T('sb_full',30))]:[]),said,
   books.length?row(books.map(b=>{
    const li=el('li','sbSent'),acts=el('div','sbActs'),title=b.title||T('sb_book');
    li.append(el('b','sbName',title),el('small','sbSoft',T('sb_sentOn',day(b.sentAt))));
    if(b.operatorHidden)li.append(say('sbWarn',T('sb_hidden')));
    else acts.append(button('line',T('sb_openAgain'),()=>reopen(b.bookId),T('sb_openAgain')+' · '+title),button('line',T('copyLink'),()=>copy(b.bookId,said),T('copyLink')+' · '+title));
    const del=button('line sbDel',T('sb_del'),()=>remove(b,{back,del,said}),T('sb_del')+' · '+title);acts.append(del);
    li.append(acts);return li
   })):say('sbSoft',T('sb_sentNone')),
   ...(books.length?[say('sbSoft',T('sb_delNote'))]:[])
  ])
 }
 async function remove(b,{back,del,said}){
  if(!await LT.ask(T('sb_delAsk'),{title:b.title||T('sb_book'),okLabel:T('sb_del'),cancelLabel:T('cancel')}))return;
  del.disabled=true;const id=job;
  try{await call(BASE+'/'+encodeURIComponent(b.bookId),{method:'DELETE'})}
  catch(e){
   if(e.status===404){if(id===job)sent({back,note:T('sb_delGone')});return}
   del.disabled=false;if(id!==job)return;
   said.replaceChildren(trouble(reason(e,'sb_delFail'),()=>{said.replaceChildren();remove(b,{back,del,said})}));said.scrollIntoView({block:'nearest'});return
  }
  if(id===job)sent({back,note:T('sb_deleted')})
 }
 const reopen=id=>openBook(id,'mine');

 // ---------- 책 보기(73): 확정 디자인 v7.12 의 story.js ----------
 // 재생기는 하나만 만들어 쪽마다 다시 쓴다(player.js 가 유튜브 공식 재생기를 만든다). 다음 영상은 재생기가 없는 쪽(표지 · 장)에서만 하나 미리 준비한다.
 const slot=el('div','stSlot srSlot');
 let run=null,lib=null,web=null,look=null,sc=null,player=null,timer=0,watch=0,after=null,seq=0,layer=null,loudest=60;
 // 옷(storylook)을 못 받아도 책은 기본 모양으로 열린다
 const tools=async()=>{[lib,web,look]=await Promise.all([model(),import('/v51/story-weave.mjs'),import('/v51/storylook.mjs').then(async m=>{await m.ready;return m},()=>null)])};
 const ko=()=>Lang.now==='ko'&&!!look,W=(k,v)=>ko()&&look.SAY[k]?look.SAY[k].replace('{n}',v):T(k,v);
 const quick=()=>readLocal('storyPace')!=='full',auto=()=>!run.held&&!still.matches,page=()=>run?.pages?.[run.at],onVideo=()=>!!page()?.x?.film;
 const full=m=>m.whole||!(m.end>m.start),clip=x=>{const c=web.short(x,quick());return {...(x.m.kind==='tiktok'?x.m:{id:x.m.id}),start:c.start,end:c.end}};
 // #3181: 닫기를 시작하자마자 멈추고 재생기를 거둔다. 판을 닫은 뒤에 오는 close 이벤트만 기다리면 그 사이에도 소리와 재생기가 남는다.
 function stopRead(){
  ++seq;clearTimeout(timer);timer=0;clearTimeout(watch);watch=0;
  player?.drop();makePlayer.cool();layer=null;run=null;look?.wear(read,'');read.replaceChildren();
 }
 const nativeClose=read.close.bind(read);
 read.close=(...a)=>{stopRead();if(read.open)nativeClose(...a)};
 read.addEventListener('cancel',e=>{if(layer){e.preventDefault();layer.shut();return}stopRead()});      // Escape 는 close 이벤트보다 먼저 여기서 멈춘다. 판이 떠 있으면 판부터 닫는다
 read.addEventListener('close',()=>{
  if(read.open)return;
  stopRead();
  const next=after;after=null;
  if(LT.here().startsWith('/story'))LT.swap('/');
  next?.()
 });
 function frame(title,kind){
  const h=el('header'),t=el('h2','',title||T('sb_book'));t.id='srTitle';t.tabIndex=-1;h.append(t);
  if(run?.pages)h.append(pace(),tone());
  if(kind==='got'&&!run.mine){const id=run.id,b=button('sfDots','',()=>more(id),T('st_more'));b.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';h.append(b)}
  h.append(button('sbIcon stShut','✕',()=>read.close(),T('close')));return [h]
 }
 function pace(){
  const w=el('span','stPace');w.setAttribute('role','group');w.setAttribute('aria-label',T('sb_pace'));
  const all=[['quick','st_short','st_shortSay'],['full','st_asis','st_asisSay']].map(([v,k,tip])=>{const b=button('',T(k),()=>{if((v==='quick')===quick())return;storeLocal('storyPace',v);press();if(page().k==='one')go(run.at);else ready()});b.title=W(tip);b.value=v;return b});
  const press=()=>all.forEach(b=>b.setAttribute('aria-pressed',String((b.value==='quick')===quick())));press();w.append(...all);return w
 }
 function tone(){
  const w=el('span','stTone'),i=el('input'),b=button('stMute','',()=>{if(Volume.now){loudest=Volume.now;Volume.set(0)}else Volume.set(loudest);paint()});
  const paint=()=>{b.textContent=T(Volume.now?'mute':'soundOn');i.value=String(Volume.now)};
  i.type='range';i.min='0';i.max='100';i.setAttribute('aria-label',T('volume'));i.oninput=()=>{Volume.set(i.value);b.textContent=T(Volume.now?'mute':'soundOn')};i.onkeydown=e=>{if(e.key!=='Escape'&&e.key!=='Tab')e.stopPropagation()};
  paint();w.append(b,i);return w
 }
 // r: {kind: 'own' 내가 엮은 것 · 'got' 받은 책 · 'mine' 내가 보낸 책, title, items:[{m, at, feel, memo, part, film}], …}
 function show(r){
  run=Object.assign(r,{at:0,held:false,ended:false,started:false,failed:false,loose:false,long:null,pages:[{k:'cover'}]});let part=-1;
  r.items.forEach((x,i)=>{x.film??=true;if(x.part>=0&&x.part!==part){part=x.part;r.pages.push({k:'part',p:part,items:r.items.filter(y=>y.part===part)})}r.pages.push({k:'one',i,x})});r.pages.push({k:'end'});
  r.word=web.often(r.items,r.who||'');
  const body=el('div','stBody'),foot=el('footer','srFoot'),bar=el('div','stBar'),said=say('stSaid srSaid','');said.setAttribute('role','status');bar.setAttribute('aria-hidden','true');
  bar.append(...r.pages.map(g=>{const i=el('i','');if(g.k==='part')i.dataset.cut='1';return i}));
  const back=button('stArrow srArrow','‹',()=>go(run.at-1),T('previousMoment2')),hold=button('stArrow srArrow srHold','',toggle),next=button('stArrow srArrow','›',()=>go(run.at+1),T('nextMoment'));
  foot.append(back,bar,hold,next);Object.assign(r,{body,foot,bar,back,hold,next,said});
  // 받은 책과 보낸 책은 책에 든 옷, 내 책은 내가 고른 옷
  r.look=look?.wear(read,r.kind==='own'?look.mine():r.look)||'';
  read.dataset.kind=r.kind;read.replaceChildren(...frame(r.title,r.kind),body,said,foot);
  player??=makePlayer(slot,{end:ended,state:follow,tick,fail:code=>{const r=run,at=run?.at;setTimeout(()=>{if(run&&run===r&&run.at===at)broke(code)},0)},focusBack:()=>run?.hold});
  if(!read.open)read.showModal();
  go(0);body.querySelector('button').focus({preventScroll:true})
 }
 function paintHold(){
  if(!run)return;const one=page().k==='one',going=one&&!run.held&&!run.ended&&!run.failed&&!player?.waiting;
  run.hold.innerHTML='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="'+(going?'M7 5h4v14H7zM13 5h4v14h-4z':'M8 5v14l11-7z')+'"/></svg>';
  run.hold.ariaLabel=run.hold.title=T(going?'sb_hold':run.ended?'sb_replay':'sb_resume');run.hold.disabled=!one||run.failed
 }
 function go(n){
  clearTimeout(timer);clearTimeout(watch);player.drop();
  run.at=Math.max(0,Math.min(run.pages.length-1,n));Object.assign(run,{ended:false,started:false,failed:false,loose:false,long:null});
  const p=page(),v=el('div','stPage st-'+p.k);
  run.body.replaceChildren(v);run.body.scrollTop=0;VIEW[p.k](v,p);
  run.back.disabled=run.at===0;run.foot.hidden=p.k==='cover';
  [...run.bar.children].forEach((b,i)=>{b.className=i<run.at?'was':i===run.at?'now':''});
  run.said.textContent=p.k==='one'?T('momentNo',p.i+1)+(p.x.m.videoTitle?' · '+p.x.m.videoTitle:''):p.k==='end'?T('st_end'):'';
  paintHold();
  const on=document.activeElement;
  if(!read.contains(on)||on===read||on.disabled||getComputedStyle(on).visibility==='hidden')(p.k==='cover'||p.k==='end'?v.querySelector('button'):run.next).focus({preventScroll:true});
  if(p.k==='one'){if(!run.held)start()}else ready()
 }
 // #3181: 재생기가 없는 쪽을 보는 동안 다음에 나올 영상 하나를 미리 준비한다(소리도 재생도 없다).
 function ready(){const x=run.pages.slice(run.at+1).find(p=>p.k==='one')?.x;if(x?.film&&!x.m.kind&&!navigator.connection?.saveData)void makePlayer.warm(clip(x));else makePlayer.cool()}
 const face1=()=>{const i=el('img','stFace');i.alt='';i.src=LT.lemon(Brand.now);return i},pic1=(m,cls='')=>thumb(m,(cls+(m.vertical&&!m.kind?' up':'')).trim());
 const VIEW={
  cover(v){
   const t=el('div','stTitle'),fan=el('div','stFan'),acts=el('div','stActs'),mineNow=run.kind==='own',films=run.items.filter(x=>x.film),e=web.ends(run.items),lead=films.find(x=>x.m.key===run.cover&&run.cover);
   t.append(el('h1','',run.title),say('',e?dot(e[0])+' ~ '+dot(e[1]):[T('momentsN',run.items.length),run.sentAt?T('sb_sentOn',day(run.sentAt)):''].filter(Boolean).join(' · ')),acts);
   acts.append(button('stGo srGo',T('sb_unfold'),()=>go(1)),...(mineNow?[button('stLine',T('st_send'),()=>send())]:[]));
   if(run.vols){const w=el('div','stVols');w.append(...run.vols.map((x,k)=>{const b=button('',T('st_vol',k+1)+(x[0].at?' · '+new Date(x[0].at).toLocaleDateString('ko-KR',{month:'numeric',day:'numeric'}).replace(/\.$/,''):''),()=>run.turn(k));b.setAttribute('aria-pressed',String(k===run.vol));return b}));t.append(w)}
   if(mineNow&&sc){const w=el('div','stAgain');w.append(button('stLine','다시 뽑기',again),button('stLine','장면 고르기',choose));t.append(w)}
   if(mineNow)t.append(button('stPickGo',told(),picker,T('st_pickSay')+' · '+told()));
   if(still.matches)t.append(say('stSoft',T('sb_stillNote')));
   // 받은 책은 보낸 사람이 고른 표지가 가운데 맨 앞. 고르지 않은 책은 앞쪽 영상 다섯
   const five=mineNow?films.filter((x,i,a)=>i%Math.max(1,Math.floor(a.length/5))===0).slice(0,5):lead?films.filter(x=>x!==lead).slice(0,4):films.slice(0,5);if(lead)five.splice(2,0,lead);
   fan.append(...five.map(x=>pic1(x.m,x===lead?'stFront':'')),face1());v.append(t,fan);
   if(mineNow&&ko()){const r=run;v.append(look.strip(films,m=>pic1(m),r.look,k=>{r.look=look.wear(read,k);look.keep(k)}))}
  },
  part(v,g){
   const t=el('div','stPart'),rowOf=el('div','stRow');rowOf.append(...g.items.filter(x=>x.film).slice(0,5).map(x=>pic1(x.m)));t.append(el('small','',T('st_part',g.p+1)),el('h2','',T(`st_c${g.p+1}`)),rowOf);v.append(t);
   if(auto())timer=setTimeout(()=>go(run.at+1),1300)
  },
  one(v,{x,i}){
   const m=x.m,text=el('div','stSay srText'),meta=el('p','stMeta'),help=el('div','stHelp srHelp'),mineNow=run.kind==='own';help.setAttribute('role','status');
   if(x.feel<5){const d=el('i','');d.style.background=Feel51.tints[x.feel];meta.append(d,(x.m&&Feel51.word(x.m)||Feel51.feelName(x.feel))+(x.at?' · ':''))}if(x.at)meta.append(dot(x.at));if(meta.childNodes.length)text.append(meta);
   // 받은 책에는 메모가 없는 까닭을 모르므로 영상 제목만 적는다. 메모가 있는 쪽에는 메모만 적는다(한마디는 메모가 없는 옛 책에서만 그 자리에 선다)
   if(x.note&&!x.memo&&!mineNow)text.append(el('blockquote','',x.note));if(x.memo)text.append(el('blockquote','',x.memo));
   if(!x.memo&&(mineNow||!x.note))text.append(el('blockquote','none',mineNow&&x.film?W('st_noMemo'):m.videoTitle||T('sb_noTitle')));
   const w=run.word;if(w&&w.at.length>1&&w.at.includes(i)){const n=w.at.indexOf(i),next=w.at[(n+1)%w.at.length];text.append(button('stWord',T('st_word',{word:w.word,n:n+1}),()=>go(run.pages.findIndex(p=>p.i===next)),T('st_wordNext',w.word)))}
   if(x.links?.length){const box=el('div','stLinks srLinks');box.append(...x.links.map(u=>link('',u,u)));text.append(box)}
   text.append(help);
   const acts=el('div','stMore'),more1=button('stLong',T('st_long'),()=>{const at=run.hold;x.long=true;Object.assign(run,{loose:true,long:null,ended:false,held:false});clearTimeout(timer);more1.remove();aid();player.loosen();if(!player.playing())player.resume();paintHold();at.focus({preventScroll:true})});
   more1.hidden=true;run.long=more1;if(x.film)acts.append(more1);
   if(mineNow){
    if(x.alts?.length)acts.append(button('stSwap',T('st_swap'),()=>{const [n,...rest]=x.alts,{alts,...was}=x,next={...n,part:x.part,alts:[...rest,was]};run.items[i]=page().x=next;run.word=web.often(run.items,run.who||'');go(run.at)}));
    const home=mine().find(t=>t.key===x.tree);if(globalThis.Cut51?.can(home))acts.append(button('stCut',T('st_cut'),()=>snip(x,home)));
    const off=button('stOff','',()=>{x.off=!x.off;paint()}),paint=()=>{off.classList.toggle('on',!!x.off);off.setAttribute('aria-pressed',String(!!x.off));off.textContent=T(x.off?'st_offBack':'st_off');v.classList.toggle('off',!!x.off)};paint();acts.append(off)
   }
   if(acts.childNodes.length)text.append(acts);
   if(x.film){
    const stage=el('div','stStage srStage'+(m.kind==='tiktok'?' srTik':'')+(m.vertical?' up':'')),pic=thumb(m,'stStill srStill');if(!m.kind)stage.style.setProperty('--glow','url("'+pic.src+'")');stage.append(el('i','stGlow'),pic,slot);v.append(stage)
   }else v.classList.add('stBare');
   v.append(text)
  },
  end(v){
   const c=el('div','stEnd srEnd'),facts=el('div','stFacts'),fact=(a,b)=>{const d=el('div','');d.append(el('b','',a),el('span','',b));return d},acts=el('div','stActs');
   const top=Feel51.top(run.items.map(x=>Feel51.mood(x.m)===x.feel?x.m:{shape:Feel51.shapeOf(x.feel)}),Feel51.feelName);
   facts.append(fact(String(run.items.length),T('st_f1')),...(top?[fact(top.w,T('st_f2',top.n))]:[]),...(run.word?[fact(run.word.word,T('st_f3',run.word.at.length))]:[]));
   const more1=run.vols&&run.vol<run.vols.length-1;
   if(more1){const on=()=>{run.turn(run.vol+1);go(1)};acts.append(button('stGo',T('st_volNext',run.vol+2),on));if(auto())timer=setTimeout(on,5000)}
   if(run.kind==='own'){const k=button('stLine',T('st_keep'),()=>keep(k));acts.append(button('stGo',T('st_send'),()=>send()),k)}
   else if(run.kind==='got'){
    acts.append(button('stGo',T('st_mineToo'),()=>{if(!Store.nick){LT.login();return}after=()=>void weave();read.close()}));
    if(!Store.nick&&globalThis.Door?.look)acts.append(button('stLine',Door.look,()=>{after=()=>LT.go('/door');read.close()}));
    if(run.items.some(x=>x.film&&!x.m.kind)){const k=button('stLine',T('st_keepThese'),()=>keep(k));acts.append(k)}
   }
   acts.append(button('stLine',T('st_again'),()=>go(0)));c.append(face1(),el('h2','',T('st_end')),facts,...(run.kind==='own'&&ko()?[el('p','stTell',look.tell(run.who))]:[]),acts);v.append(c)
  }
 };
 // 가위(44): 이 장면의 처음과 끝을 여기서 자른다. 저장하면 내 트리의 그 순간도 바뀐다
 async function snip(x,home){
  const r=run,at=run.at,key=x.m.momentKey;if(!run.held&&!run.ended)toggle();
  if(!await Cut51.scissors(home,home.moments.findIndex(m=>m.momentKey===key)))return;
  document.getElementById('cutEdit').addEventListener('close',()=>{
   const m=Store.trees.find(t=>t.key===x.tree)?.moments.find(m=>m.momentKey===key);if(!m||run!==r)return;
   Object.assign(x,{m,memo:m.memo||'',feel:Feel51.mood(m),cut:false,long:false});r.held=false;if(r.at===at)go(at)
  },{once:true})
 }
 function start(){
  const x=page().x,m=x.m;run.ended=false;run.failed=false;run.loose=false;aid();
  if(!x.film){if(auto())timer=setTimeout(ended,lib.readSeconds(x)*1000);paintHold();return}
  const at=run.at,r=run;clearTimeout(watch);
  watch=setTimeout(()=>{if(run===r&&run.at===at&&!run.started&&!run.held&&!run.failed)aid(T('sb_slow'),true)},12000);
  if(run.long)run.long.hidden=!web.short(x,quick()).cut;
  player.play(clip(x));if(m.kind==='tiktok')clearTimeout(watch);paintHold()
 }
 // 통째로 담은 긴 영상은 [짧게]일 때 앞의 25초만. [끝까지 보기]를 누르면 담은 끝에서 넘어간다
 function tick(t,dur){
  if(!run?.pages||page().k!=='one'||run.ended||run.failed)return;const x=page().x,m=x.m;
  if(run.loose){if(!full(m)&&t>=m.end)ended();return}
  if(!quick()||x.long||!full(m)||!(dur>web.LONG))return;
  if(run.long)run.long.hidden=false;if(t>=(m.start||0)+web.HEAD)ended()
 }
 // 도움말 자리: 멈춘 까닭과 할 수 있는 일을 영상 밖에 적는다.
 function aid(text='',again=false){
  const box=read.querySelector('.stHelp'),x=page().x;if(!box)return;box.replaceChildren();if(!text)return;
  const acts=el('div','stActs'),m=x.m;
  if(again)acts.append(button('stLine srLine',T('loadFailedRetry'),retry),m.kind==='tiktok'?link('stLine srLine',T('openOriginalSite'),m.openUrl||m.url||x.links.at(-1)):link('stLine srLine',T('watchOnYoutube'),'https://www.youtube.com/watch?v='+encodeURIComponent(m.id)+'&t='+Math.floor(m.start||0)+'s'),button('stLine srLine',T('sb_skip'),()=>go(run.at+1)));
  box.append(say('',text),...(again?[acts]:[]))
 }
 function retry(){
  // 유튜브의 재생기 파일을 받지 못했으면 그것부터 다시 받는다.
  if(!globalThis.YT?.Player){const s=el('script');s.src='https://www.youtube.com/iframe_api';document.head.append(s)}
  player.drop();run.held=false;run.started=false;start();run.hold.focus({preventScroll:true})
 }
 function broke(code){
  if(!onVideo())return;clearTimeout(watch);player.drop();run.failed=true;run.ended=false;
  aid(T(code===100?'sb_videoGone':code===101||code===150?'sb_videoOnly':'sb_videoFail'),true);paintHold()
 }
 function follow(){
  if(!run?.pages||!player||!onVideo()||run.failed)return;const s=player.state;
  if(s===1){clearTimeout(watch);if(!run.started){run.started=true;aid()}run.held=false;run.ended=false;clearTimeout(timer)}
  else if(s===2&&run.started&&!run.ended)run.held=true;
  paintHold()
 }
 function ended(){
  if(!run?.pages||page().k!=='one')return;run.ended=true;if(onVideo())player.pause();
  if(auto())timer=setTimeout(()=>go(run.at+1),40);else aid(T('sb_turnNext'));
  paintHold()
 }
 function toggle(){
  if(player?.press()){run.held=false;paintHold();return}      // #791 누르기를 기다리던 틱톡
  if(run.ended){run.held=false;clearTimeout(timer);start();return}
  if(run.held){run.held=false;aid();if(onVideo()&&player.ready)player.resume();else start()}
  else{run.held=true;clearTimeout(timer);clearTimeout(watch);if(onVideo())player.pause()}
  paintHold()
 }
 read.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&layer){e.preventDefault();layer.shut();return}
  if(!run?.pages||layer||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==='ArrowRight')go(run.at+1);else if(e.key==='ArrowLeft')go(run.at-1);else return;
  e.preventDefault()
 });
 // 서버가 준 책을 화면의 쪽으로(확정 디자인 v7.12 의 story.js received). 느낌 · 세로 · 담은 날은 보낸 사람의 값이고, 없는 것은 지어내지 않는다.
 //   담은 날을 모르는 순간이 섞인 책과 날짜가 생기기 전의 책은 전처럼 기간을 적지 않고 장도 나누지 않는다(story-weave 의 parts · ends).
 //   첫 장은 카드 부채다. 보낸 사람이 첫 번째로 고른 사진의 순간(cover)이 맨 앞에 선다. 표지 그림은 오가지 않는다.
 function received(b,kind,id){
  const items=web.parts(b.moments.map(v=>({at:v.at>0?v.at:0,feel:Feel51.mood(v),note:v.note||'',memo:v.memo||'',links:v.links||[],film:!!(v.videoId||v.tiktok),
   m:{key:v.id,id:v.videoId||v.id,...(v.tiktok?{kind:'tiktok',videoId:v.tiktok}:{}),vertical:!!v.tiktok||v.vertical===true,start:v.start||0,hit:v.start||0,end:v.end||0,whole:v.whole===true||!(v.end>v.start),videoTitle:v.title||''}})));
  return {kind,id,title:b.title||T('sb_book'),who:typeof b.who==='string'?b.who:'',cover:b.cover||'',look:b.look||'',sentAt:b.sentAt,items}
 }

 // 책 하나를 서버에서 읽어 연다. 없는 책 · 삭제된 책 · 볼 수 없는 책을 서버는 모두 같은 404 로 답하므로 더 짐작해 적지 않는다.
 async function openBook(id,kind){
  const mark=run={id,kind};
  const lines=(...a)=>{const b=el('div','stBody stWait');b.append(...a);read.dataset.kind='wait';read.replaceChildren(...frame('',''),b);if(!read.open)read.showModal();read.querySelector('#srTitle').focus({preventScroll:true})};
  const home=()=>button('line',kind==='got'?T('sb_home'):T('close'),()=>read.close());
  const gone=()=>lines(trouble(T('sb_notFound'),null,home()));
  if(!ID.test(id)){gone();return}
  lines(loading());
  try{
   const [{book,mine}]=await Promise.all([call(BASE+'/'+encodeURIComponent(id)),tools()]);
   if(run===mark)show({...received(book,kind,id),mine:mine===true})
  }
  catch(e){
   if(run!==mark)return;
   // #3135: 차단한 사이의 책은 공유 링크와 같은 한 가지 말로 막고, 차단 여부를 못 읽으면 [다시 시도]를 보인다.
   if(e.status===404&&e.code==='share_unviewable'){lines(trouble(T('shareUnviewableTree'),null,home()));return}
   if(e.code==='share_unavailable'){lines(trouble(T('shareUnavailable'),()=>openBook(id,kind),home()));return}
   if(e.status===404)gone();else lines(trouble(reason(e,'sb_openFail'),()=>openBook(id,kind),home()))
  }
 }
 function receive(){
  const id=new URLSearchParams(location.search).get('b')||'';
  if(read.open&&run?.kind==='got'&&run.id===id)return;
  openBook(id,'got')
 }
 const drop=()=>{if(read.open)read.close()};

 // ---------- 신고: 받은 책의 [⋯] 안에서 연다 ----------
 function more(id){
  if(run?.pages&&page().k==='one'&&!run.held&&!run.ended&&!run.failed)toggle();
  const b=button('sfRow','',()=>report(id)),s=el('span','');s.append(el('b','',T('st_report')));b.append(s);lay(tell,'stTitle',run?.title||T('sb_book'),null,[b])
 }
 function report(id){
  if(run?.pages&&page().k==='one'&&!run.held&&!run.ended&&!run.failed)toggle();
  if(!Store.nick){lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbLead',T('sb_reportLogin'))],[button('line',T('close'),()=>tell.close()),button('yes',T('logIn'),()=>{tell.close();LT.login()})]);return}
  let pick='',busy=false;const key='story-'+newKey()+newKey();
  const list=el('div','sbWhy'),area=el('textarea');area.maxLength=500;area.rows=3;area.placeholder=T('sfOtherHint');area.setAttribute('aria-label',T('sfOtherHint'));area.hidden=true;
  const out=el('div');out.setAttribute('role','status');
  const go=button('yes',T('sfSend'),async()=>{
   if(busy)return;busy=true;sync();out.replaceChildren();
   try{await call(BASE+'/'+encodeURIComponent(id)+'/reports',{method:'POST',key,body:{reason:pick==='other'?area.value.trim():pick}});lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbLead',T('sb_reported'))],[button('yes',T('close'),()=>tell.close())])}
   catch(e){busy=false;sync();out.replaceChildren(trouble(e.status===404?T('sb_notFound'):reason(e,'sb_reportFail'),e.status===404||blocked(e)?null:()=>go.click()))}
  });
  const sync=()=>{go.disabled=busy||!pick||pick==='other'&&!area.value.trim()};area.oninput=sync;sync();
  list.append(...WHY.map(([code,k])=>{const b=button('',T(k),()=>{pick=code;area.hidden=code!=='other';list.querySelectorAll('button').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));if(code==='other')area.focus();sync()});b.setAttribute('aria-pressed','false');return b}));
  lay(tell,'stTitle',T('sb_reportThis'),null,[say('sbSoft',T('sfWhy')),list,area,out],[button('line',T('cancel'),()=>tell.close()),go])
 }

 // ---------- 들어가는 단추: 내 트리 머리줄 · 공유창 ----------
 let on=null,from=null;
 const treeGo=button('line small',T('sb_book'),()=>weave(on),T('sb_title'));treeGo.id='treeBook';treeGo.hidden=true;$('treeSend').after(treeGo);
 const shareGo=button('',T('sb_title'),()=>{const t=from;$('share').close();weave(t)});shareGo.id='shareBook';shareGo.hidden=true;$('share').append(shareGo);
 return {weave,mine:person=>weave(null,person),sent,receive,drop,
  entry(t){on=t;treeGo.hidden=!(own(t)&&t.mine)},
  shared(t){from=t;shareGo.hidden=!(own(t)&&t.mine)},
  get at(){return run?.at??-1}}
})();
