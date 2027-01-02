'use strict';
// #3063 러비 한 명 화면(디자인 v7.3 browse.js 의 lovee). 주소 /lovee?n=<별명>.
// 그 러비의 공개 트리 · 멈춘 장면 · 팔로우 · 신고와 차단. 수는 서버가 준 그대로이고, 서버가 주지 않은 수는 자리를 만들지 않는다.
// 비공개 · 숨김 · 차단은 서버가 빼고 준다. 이 화면에서 방금 가린 것은 Safe 가 한 번 더 뺀다.
const Lovee=(()=>{
 const {el,button}=LT,NICK=/^[\w-]{3,24}$/,SHARE=/^[A-Za-z0-9_-]{20,64}$/,VIDEO=/^[\w-]{11}$/;
 const page=el('main');page.id='loveePage';page.hidden=true;document.getElementById('loveesPage').after(page);
 let turn=0,tab='trees',shown='';
 async function ask(path){
   const res=await ServerApi.patient(()=>fetch(path,{credentials:'same-origin',headers:{accept:'application/json'}})),data=await res.json().catch(()=>null);
   if(!res.ok){const e=new Error('lovee');e.status=res.status;throw e}
   ServerApi.learnFaces(data);      // #3213 별명과 함께 온 캐릭터
   return data
 }
 // 한 사람의 공개 이름표(공개 트리 · 팔로워). 없는 사람이면 null.
 const person=who=>ask('/api/public/people/'+encodeURIComponent(who)).then(d=>d?.person?d:null).catch(e=>{if(e.status===404)return null;throw e});
 const idOf=url=>/(?:\/vi(?:_webp)?\/|[?&]v=|shorts\/|embed\/|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(String(url||''))?.[1]||'';
 const live=()=>ServerApi.mode()==='server';
 function moment(it){
   if(!VIDEO.test(it?.videoId||'')){
    const raw=typeof it?.url==='string'?it.url.trim():'',safe=raw&&/^https?:\/\//i.test(raw)&&new URL(raw,'https://lovetree.invalid').pathname.startsWith('/api/media/')===false?raw:'',thumb=typeof it?.thumbnail==='string'&&/^https?:\/\//i.test(it.thumbnail)?it.thumbnail:'';
    return {momentKey:String(it?.id),id:'',kind:String(it?.kind||'text'),url:safe,openUrl:safe,poster:thumb,start:0,hit:0,end:0,whole:true,note:String(it?.note||'').trim(),memo:'',videoTitle:String(it?.title||'').trim()}
   }
   const s=Number.isInteger(it.startSeconds)?it.startSeconds:null,n=Number.isInteger(it.endSeconds)?it.endSeconds:null,whole=s===null&&n===null,start=whole?0:s??0;
   return {momentKey:String(it.id),id:it.videoId,start,hit:start,end:whole?0:n!==null&&n>start?n:start+60,whole,note:String(it.note||'').trim(),memo:'',videoTitle:String(it.title||'').trim()}
 }
 // #3115: 사람의 공개 순간 한 쪽(/api/public/people/:handle/moments). 영상 번호는 썸네일 주소에서 읽고, 없으면 썸네일만 보여 준다.
 function fromPerson(it,who){
   const id=String(it?.momentId||''),shareId=String(it?.shareId||'');
   if(!id||!SHARE.test(shareId))return null;
   const thumb=String(it?.thumbnail||''),vid=/\/vi\/([\w-]{11})(?:[/?]|$)/.exec(thumb)?.[1]||(VIDEO.test(String(it?.videoId||''))?String(it.videoId):'');
   return {t:{key:shareId,name:String(it.treeTitle||''),who},m:{...moment({...it,id,videoId:vid}),thumb,vertical:it.vertical===true,out:false,comments:0,likes:0,liked:false}}
 }
 async function read(who){
   if(!live()){      // 서버 없는 미리 보기: 견본 자료로 같은 모양을 만든다
     const [b,l]=await Promise.all([account.browse(),account.lovees()]),ts=(b.trees||[]).filter(t=>t.who===who),row=(l||[]).find(x=>x.who===who);
     if(!ts.length&&!row)return null;
     return {who,fans:row?.followers,count:ts.length,trees:ts.map(t=>({key:t.key,name:t.name,n:t.moments.length,id:t.moments.find(m=>!m.out)?.id||''})),moments:ts.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({t,m}))),cursor:'',total:0,cut:false}
   }
   // #3115: 30개 한 번 읽기 대신 사람의 공개 순간 쪽(/api/public/people/:handle/moments)을 이어 받는다.
   const [p,feed]=await Promise.all([person(who),ask('/api/public/people/'+encodeURIComponent(who)+'/moments?limit=24').catch(()=>null)]);
   if(!p)return null;
   const page=feed?.moments?feed:(Array.isArray(p.moments)?{moments:p.moments,nextCursor:p.momentsCursor||'',momentCount:p.person?.momentCount}:null);
   const moments=(page?.moments||[]).map(it=>fromPerson(it,who)).filter(Boolean);
   await fill(moments);
   const trees=(p.trees||[]).filter(t=>SHARE.test(t?.shareId||'')).map(t=>({key:t.shareId,name:t.title||t.subject||T('lovetree'),n:Number(t.momentCount)||0,poster:/^https:\/\/[^/]*tiktokcdn/.test(t.cover?.thumbnailUrl||'')?t.cover.thumbnailUrl:'',id:idOf(t.cover?.thumbnailUrl)||moments.find(x=>x.t.key===t.shareId)?.m.id||''}));
   return {who:p.person.handle||who,fans:p.person.followerCount,count:p.person.treeCount,bio:p.person.bio||'',cover:p.person.cover,trees,moments,cursor:String(page?.nextCursor||''),total:Number(page?.momentCount)||moments.length,cut:!page}
 }
 // 러브트리 친구(crew51.js): 러브트리가 만든 캐릭터라 회원 목록에도 서버에도 없다. 심어 둔 트리를 모아 같은 화면으로 보인다(디자인 11판).
 //   회원의 별명은 영문 · 숫자뿐이라 친구의 한글 이름과 겹치지 않는다. 팔로우 · 신고 · 차단은 회원에게만 있다
 async function friend(who){
   const trees=(await(await import('/v51/crew51.js')).load()).filter(t=>t.crew===who&&t.moments.some(m=>!m.out));
   return trees.length?{who,pal:trees[0].characterId,count:trees.length,trees,moments:trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({t,m}))),cursor:'',total:0,cut:false}:null
 }
 // 사람의 공개 순간 길은 한마디와 구간을 적지 않는다. 트리마다의 공개 순간 길에서 읽어 붙이고, 못 읽으면 영상 제목을 그대로 둔다.
 async function fill(rows){
   await Promise.all([...new Set(rows.map(q=>q.t.key))].map(async key=>{
     const got=await ServerApi.treeMoments(key,{limit:30,orientation:'all'}).catch(()=>null),by=new Map((got?.items||[]).map(it=>[String(it.id),it])),left=rows.filter(q=>q.t.key===key&&!by.has(q.m.momentKey));
     // 그 길은 트리마다 서른까지만 준다. 넘치는 트리는 공개 트리를 한 번 읽어 채운다
     if(got&&left.length){const whole=await account.tree(key).catch(()=>null);for(const {m} of left){const x=whole?.moments?.find(y=>y.momentKey===m.momentKey);if(x)Object.assign(m,{note:x.note,start:x.start,hit:x.hit,end:x.end,whole:x.whole})}}
     for(const {t,m} of rows){const it=t.key===key&&by.get(m.momentKey);if(!it)continue;m.note=String(it.note||'').trim();if(m.id&&VIDEO.test(it.videoId||'')){const {start,hit,end,whole}=moment(it);Object.assign(m,{start,hit,end,whole})}}
   }))
 }
 const HUES=7,hue=who=>{let n=0;for(const c of who)n=(n*31+c.codePointAt(0))>>>0;return n%HUES};
 // 러비의 얼굴: 그 러비가 캐릭터를 골랐고 서버가 별명과 함께 알려 주었으면 그 캐릭터, 아니면 이름 첫 글자다(#3213). 지어내지 않는다.
 // letter 는 늘 첫 글자다: 디자인이 친구 그림을 쓰지 않는 자리(러비 한 명의 머리 · 러비 목록의 [팔로우 중])에 쓴다.
 // 이름이 늘 곁에 있어 화면 낭독기에는 읽히지 않게 한다.
 const letter=who=>{const i=el('i','avatar lvHue'+hue(who),(who[0]||'?').toUpperCase());i.setAttribute('aria-hidden','true');return i};
 const avatar=who=>{const i=letter(who),id=ServerApi.face(who);if(id){i.classList.add('faced');i.dataset.face=id;i.style.backgroundImage='url('+LT.lemon(id)+')'}return i};
 const go=who=>LT.go(who===Store.nick?'/space':'/lovee?n='+encodeURIComponent(who));
 LT.lovee=go;
 const trouble=(again,text=T('listLoadFailed'))=>{const d=el('div','loTrouble');d.setAttribute('role','status');d.append(el('span','',text),button('line small',T('loadFailedRetry'),again));return d};
 const alone=(text,...more)=>{const d=el('div','loAlone');d.setAttribute('role','status');d.append(el('p','',text),...more);return d};
 function follow(who,x,paintFans){
   const box=el('span','loFollow'),b=button('','',null);let on=null,busy=false;box.append(b);b.hidden=true;b.dataset.who=who;
   const paint=()=>{b.hidden=on===null;b.textContent=on?T('following'):T('follow');b.className=on?'line':'yes';b.setAttribute('aria-pressed',String(!!on))};
   const know=()=>account.follows().then(rows=>{box.querySelector('.loTrouble')?.remove();on=rows.some(f=>String(f.who).toLowerCase()===who.toLowerCase());paint()}).catch(()=>{box.querySelector('.loTrouble')?.remove();box.append(trouble(know,T('loFollowFail')))});
   b.onclick=async()=>{
     if(busy)return;busy=true;const want=!on;
     try{await account.follow(who,want);on=want;if(Number.isFinite(x.fans)){x.fans=Math.max(0,x.fans+(want?1:-1));paintFans()}paint()}
     catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('loFollowFail'),[T('loadFailedRetry'),()=>b.click()])}
     busy=false
   };
   know();return box
 }
 // 친구 하나에 트리가 수백 그루다. 마흔 장씩, 끝에 가까워지면 이어서 놓는다
 function pour(body,list,card){
   let n=0;const end=el('i','lvEnd'),next=()=>{end.before(...list.slice(n,n+=40).map(card));if(n>=list.length){eye.disconnect();end.remove()}},eye=new IntersectionObserver(l=>{if(!end.isConnected)eye.disconnect();else if(l.some(x=>x.isIntersecting)){next();if(end.isConnected){eye.unobserve(end);eye.observe(end)}}},{rootMargin:'900px 0px'});
   body.replaceChildren(end);next();if(n<list.length)eye.observe(end)
 }
 const hidden=(t,m)=>typeof Safe==='object'&&!Safe.shows({...t,who:shown},m);
 async function draw(){
   const mark=++turn,who=new URLSearchParams(location.search).get('n')||'',same=shown===who&&page.querySelector('.lvTop');shown=who;
   document.title=(who||T('lovees'))+' · LoveTree';
   if(!same){page.replaceChildren(alone(T('loadingDots')));page.scrollTop=0;tab='trees'}
   const pal=!NICK.test(who)&&!!who&&Lang.now==='ko';
   if(!pal&&!NICK.test(who)){page.replaceChildren(alone(T('loNone')));return}
   if(who===Store.nick){LT.swap('/space');return}
   if(typeof Safe==='object'){await Safe.ready();if(mark!==turn)return;
     if(Safe.hidesWho(who)){page.replaceChildren(alone(T('loShut'),el('small','',T('loShutHow')),button('line',T('loMenu'),()=>Mine.open())));return}}
   let x=null;
   try{x=await(pal?friend(who):read(who))}catch{if(mark!==turn)return;const f=trouble(draw);if(same){page.querySelector(':scope>.loTrouble')?.remove();page.prepend(f)}else page.replaceChildren(f);return}
   if(mark!==turn)return;
   if(!x){page.replaceChildren(alone(T('loNone')));return}
   x.trees=x.trees.filter(t=>!hidden(t));x.moments=x.moments.filter(q=>!hidden(q.t,q.m));
   const cover=VIDEO.test(x.cover?.id||'')&&Number.isInteger(x.cover.y)&&x.cover.y>=0&&x.cover.y<=100?x.cover:null;
   const face=cover?.id||x.moments[0]?.m.id||x.trees.find(t=>t.id)?.id||'',banner=el('div','lvBanner'),head=el('div','lvTop'),names=el('div','lvId'),counts=el('p','loCounts');
   if(face){const img=LT.pic(el('img'),{id:face},true);img.alt='';if(cover)img.style.objectPosition='50% '+cover.y+'%';banner.append(img)}
   const paintFans=()=>{counts.textContent=LT.list(pal?'러브트리 친구':'',Number.isFinite(x.fans)?T('followersN',x.fans):'',Number.isFinite(x.count)?T('treesN',x.count):'')};paintFans();
   names.append(el('h1','',x.who),counts);if(x.bio)names.append(el('p','loBio',x.bio));
   const who1=letter(x.who);if(pal){who1.classList.add('faced');who1.style.backgroundColor='var(--bg)';who1.style.backgroundImage='url('+LT.lemon(x.pal)+')'}else who1.textContent=[...x.who][0]||'?';      // 첫 글자는 적힌 그대로
   head.append(who1,names,...(pal?[]:[follow(x.who,x,paintFans)]));
   if(!pal&&typeof Safe==='object')Safe.lovee(head,{who:x.who,ts:x.trees});
   const tabs=el('div','lvTabs'),body=el('div','lvBody');tabs.setAttribute('role','group');tabs.ariaLabel=x.who;Reach.row(tabs);
   const treeCard=t=>{if(pal){const b=Card.tree(t);b.querySelector('small')?.append(el('span','byLovee',x.who));return b}const m=t.poster?{kind:'tiktok',poster:t.poster}:{id:t.id},b=Card.tree({key:t.key,name:t.name,moments:[m]},{m}),low=b.querySelector('small');low.replaceChildren(T('momentsN',t.n),el('span','byLovee',x.who));return b};
   // 누르면 이 러비의 순간을 그 자리부터 이어 본다
   const keyOf=q=>q.t.key+' '+q.m.momentKey,watch=q=>{Reel.take(x.moments);LT.go('/reel',{range:{kind:'cat',label:x.who,keys:x.moments.map(keyOf),first:keyOf(q),fromGrid:true}})};
   const sceneCard=q=>{const {t,m}=q,d=el('div','mmCell'),dots=!pal&&typeof Safe==='object'?Safe.spot({...t,who:x.who},m,draw,draw):null;d.append(Card.moment(m,t,()=>watch(q),{line:(pal?m.note||m.videoTitle:LT.line(m))||T('moments')}));if(dots)d.append(dots);return d};
   let moreLoading=false,moreFailed=false;
   async function loadMore(){
     if(moreLoading||!x.cursor)return;
     moreLoading=true;moreFailed=false;paint();
     try{
       const got=await ask('/api/public/people/'+encodeURIComponent(who)+'/moments?limit=24&cursor='+encodeURIComponent(x.cursor));
       if(mark!==turn)return;
       const have=new Set(x.moments.map(q=>q.t.key+' '+q.m.momentKey));
       const rows=(Array.isArray(got?.moments)?got.moments:[]).map(it=>fromPerson(it,who)).filter(Boolean);await fill(rows);if(mark!==turn)return;
       for(const q of rows){
         if(hidden(q.t,q.m))continue;
         const key=q.t.key+' '+q.m.momentKey;if(have.has(key))continue;have.add(key);x.moments.push(q)
       }
       x.cursor=typeof got?.nextCursor==='string'?got.nextCursor:'';
       if(Number.isFinite(Number(got?.momentCount)))x.total=Number(got.momentCount);
       moreLoading=false;paint()
     }catch{
       if(mark!==turn)return;moreLoading=false;moreFailed=true;paint();if(typeof LT.toast==='function')LT.toast(T('pleaseTryAgain'))
     }
   }
   const paint=()=>{
     tabs.replaceChildren(...[['trees',T('trees')],['moments',T('moments')]].map(([k,text])=>{const b=button('',text,()=>{tab=k;Reach.hold(tabs,paint)});b.setAttribute('aria-pressed',String(tab===k));return b}));
     const rows=pal?[]:tab==='trees'?x.trees.map(treeCard):x.moments.map(sceneCard);
     if(pal){pour(body,tab==='trees'?x.trees:x.moments.slice(0,40),tab==='trees'?treeCard:sceneCard);return}
     if(tab==='moments'&&x.cut)body.replaceChildren(trouble(draw));
     else if(tab==='moments'&&rows.length){
       const more=x.cursor?button('line loMore',moreLoading?T('loadingDots'):moreFailed?T('loadFailedRetry'):T('loMoreMoments'),loadMore):null;
       if(more){more.disabled=moreLoading;more.setAttribute('aria-busy',String(moreLoading))}
       body.replaceChildren(...rows,...(more?[more]:[]))
     }else body.replaceChildren(...rows.length?rows:[alone(T(tab==='trees'?'noPublicTreesYet':'loNoScenes'))])
   };
   paint();page.replaceChildren(banner,head,tabs,body)
 }
 // 트리 머리줄의 주인 이름: 러비면 누를 수 있게 한다(글은 그대로다)
 function name(box,t,mine){
   const who=mine?'':String(t.who||'');box.textContent=who;
   if(!who||t.mix||t.shelf||!SHARE.test(t.key||'')||!NICK.test(who))return;
   const b=button('whoGo',who,()=>go(who));b.title=T('loOpen');box.replaceChildren(b)
 }
 return {draw,name,person,avatar,letter,go,show(on){page.hidden=!on;if(!on){turn++;shown='';page.replaceChildren()}}}
})();
