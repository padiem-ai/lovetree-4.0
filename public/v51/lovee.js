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
   return {t:{key:shareId,name:String(it.treeTitle||''),who},m:{...moment({...it,id,videoId:vid}),thumb,comments:0,likes:0,liked:false}}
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
   const trees=(p.trees||[]).filter(t=>SHARE.test(t?.shareId||'')).map(t=>({key:t.shareId,name:t.title||t.subject||T('lovetree'),n:Number(t.momentCount)||0,poster:/^https:\/\/[^/]*tiktokcdn/.test(t.cover?.thumbnailUrl||'')?t.cover.thumbnailUrl:'',id:idOf(t.cover?.thumbnailUrl)||moments.find(x=>x.t.key===t.shareId)?.m.id||''}));
   return {who:p.person.handle||who,fans:p.person.followerCount,count:p.person.treeCount,bio:p.person.bio||'',trees,moments,cursor:String(page?.nextCursor||''),total:Number(page?.momentCount)||moments.length,cut:!page}
 }
 // 공개한 메모: 트리 주인이 메모를 연 트리의 순간만 서버가 준다. 하나라도 읽지 못했으면 없다고 하지 않는다.
 async function memos(trees){
   const out=new Map(),rows=trees.slice(0,24);let bad=0,i=0;
   await Promise.all([0,1,2,3].map(async()=>{while(i<rows.length){const t=rows[i++];
     try{const ex=(await ask('/api/v5/tree-extras?shareId='+encodeURIComponent(t.key)))?.extras;
       if(ex?.memoOpen===true)for(const [k,m] of Object.entries(ex.moments||{}))if(typeof m?.memo==='string'&&m.memo.trim())out.set(t.key+' '+k,m.memo.trim())}
     catch(e){if(e.status!==404)bad++}}}));
   return {out,bad}
 }
 const HUES=7,hue=who=>{let n=0;for(const c of who)n=(n*31+c.codePointAt(0))>>>0;return n%HUES};
 const avatar=who=>el('i','avatar lvHue'+hue(who),(who[0]||'?').toUpperCase());
 const go=who=>LT.go(who===Store.nick?'/space':'/lovee?n='+encodeURIComponent(who));
 LT.lovee=go;
 const trouble=(again,text=T('listLoadFailed'))=>{const d=el('div','loTrouble');d.setAttribute('role','status');d.append(el('span','',text),button('line small',T('loadFailedRetry'),again));return d};
 const alone=(text,...more)=>{const d=el('div','loAlone');d.setAttribute('role','status');d.append(el('p','',text),...more);return d};
 function top(){
   const h=el('header','loTop');
   h.append(button('loBack','‹',()=>{if(history.state?.inside)history.back();else LT.swap('/lovees')},T('goBack')),el('b','',T('menuLovees')));return h
 }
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
 const hidden=(t,m)=>typeof Safe==='object'&&!Safe.shows({...t,who:shown},m);
 async function draw(){
   const mark=++turn,who=new URLSearchParams(location.search).get('n')||'',same=shown===who&&page.querySelector('.loveeTop');shown=who;
   document.title=(who||T('lovees'))+' · LoveTree';
   if(!same){page.replaceChildren(top(),alone(T('loadingDots')));page.scrollTop=0;tab='trees'}
   if(!NICK.test(who)){page.replaceChildren(top(),alone(T('loNone')));return}
   if(who===Store.nick){LT.swap('/space');return}
   if(typeof Safe==='object'){await Safe.ready();if(mark!==turn)return;
     if(Safe.hidesWho(who)){page.replaceChildren(top(),alone(T('loShut'),el('small','',T('loShutHow')),button('line',T('loMenu'),()=>Mine.open())));return}}
   let x=null;
   try{x=await read(who)}catch{if(mark!==turn)return;const f=trouble(draw);if(same){page.querySelector(':scope>.loTrouble')?.remove();page.querySelector('.loTop').after(f)}else page.replaceChildren(top(),f);return}
   if(mark!==turn)return;
   if(!x){page.replaceChildren(top(),alone(T('loNone')));return}
   x.trees=x.trees.filter(t=>!hidden(t));x.moments=x.moments.filter(q=>!hidden(q.t,q.m));
   const face=x.moments[0]?.m.id||x.trees.find(t=>t.id)?.id||'',banner=el('div','loBanner'),head=el('div','loveeTop'),names=el('div','loNames'),counts=el('p','loCounts'),memo=el('p','loMemo',T('loadingDots'));
   if(face){const img=LT.pic(el('img'),{id:face},true);img.alt='';banner.append(img)}else banner.classList.add('bare');
   const paintFans=()=>{counts.textContent=LT.list(Number.isFinite(x.fans)?T('followersN',x.fans):'',Number.isFinite(x.count)?T('treesN',x.count):'')};paintFans();
   names.append(el('h1','',x.who),counts);if(x.bio)names.append(el('p','loBio',x.bio));
   head.append(avatar(x.who),names,follow(x.who,x,paintFans));
   if(typeof Safe==='object')Safe.lovee(head,{who:x.who,ts:x.trees});
   const tabs=el('div','swap loTabs'),body=el('div','loBody');tabs.setAttribute('role','group');tabs.ariaLabel=x.who;Reach.row(tabs);
   let notes=null;
   const treeCard=t=>{const b=button('loCard','',()=>LT.go('/tree?t='+encodeURIComponent(t.key))),pic=el('span','loPic');if(t.id||t.poster){const img=LT.pic(el('img'),t.poster?{kind:'tiktok',poster:t.poster}:{id:t.id});img.alt='';pic.append(img)}b.append(pic,el('strong','',t.name),el('small','',T('momentsN',t.n)));return b};
   const sceneCard=({t,m})=>{
     const d=el('div','loScene'),line=LT.line(m)||T('moments'),b=button('loCard','',()=>LT.go('/tree?t='+encodeURIComponent(t.key),{at:m.momentKey,play:true})),pic=el('span','loPic'),img=el('img'),said=notes?.get(t.key+' '+m.momentKey);
     if(m.id||m.kind)LT.pic(img,m);else if(m.thumb)img.src=m.thumb;
     img.alt='';pic.append(img);if(!m.whole)pic.append(el('em','',cutTime(m.start)));b.append(pic,el('strong','',line),el('small','',t.name));if(said)b.append(el('p','loNote',said));d.append(b);
     const dots=typeof Safe==='object'?Safe.spot({...t,who:x.who},m,draw,draw):null;if(dots)d.append(dots);return d
   };
   let moreLoading=false,moreFailed=false;
   async function loadMore(){
     if(moreLoading||!x.cursor)return;
     moreLoading=true;moreFailed=false;paint();
     try{
       const got=await ask('/api/public/people/'+encodeURIComponent(who)+'/moments?limit=24&cursor='+encodeURIComponent(x.cursor));
       if(mark!==turn)return;
       const have=new Set(x.moments.map(q=>q.t.key+' '+q.m.momentKey));
       for(const q of (Array.isArray(got?.moments)?got.moments:[]).map(it=>fromPerson(it,who)).filter(Boolean)){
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
     tabs.replaceChildren(...[['trees',T('trees')],['moments',T('loScenes')]].map(([k,text])=>{const b=button('',text,()=>{tab=k;Reach.hold(tabs,paint)});b.setAttribute('aria-pressed',String(tab===k));return b}));
     const rows=tab==='trees'?x.trees.map(treeCard):x.moments.map(sceneCard);
     if(tab==='moments'&&x.cut)body.replaceChildren(trouble(draw));
     else if(tab==='moments'&&rows.length){
       const more=x.cursor?button('line loMore',moreLoading?T('loadingDots'):moreFailed?T('loadFailedRetry'):T('loMoreMoments'),loadMore):null;
       if(more){more.disabled=moreLoading;more.setAttribute('aria-busy',String(moreLoading))}
       body.replaceChildren(...rows,...(more?[more]:[]))
     }else body.replaceChildren(...rows.length?rows:[alone(T(tab==='trees'?'noPublicTreesYet':'loNoScenes'))])
   };
   const tellMemo=async()=>{
     memo.className='loMemo';memo.replaceChildren(T('loadingDots'));const got=await memos(x.trees);if(mark!==turn)return;
     notes=got.out;
     if(got.bad){memo.replaceChildren(trouble(tellMemo,T('loMemoFail')))}else memo.textContent=notes.size?T('loMemoN',notes.size):T('loNoMemo');
     if(notes.size&&tab==='moments')Reach.hold(body,paint)
   };
   paint();page.replaceChildren(top(),banner,head,memo,tabs,body);void tellMemo()
 }
 // 트리 머리줄의 주인 이름: 러비면 누를 수 있게 한다(글은 그대로다)
 function name(box,t,mine){
   const who=mine?'':String(t.who||'');box.textContent=who;
   if(!who||t.mix||t.shelf||!SHARE.test(t.key||'')||!NICK.test(who))return;
   const b=button('whoGo',who,()=>go(who));b.title=T('loOpen');box.replaceChildren(b)
 }
 return {draw,name,person,avatar,go,show(on){page.hidden=!on;if(!on){turn++;shown='';page.replaceChildren()}}}
})();
