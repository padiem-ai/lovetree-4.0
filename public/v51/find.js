'use strict';
// 찾기(머리줄의 돋보기 · 주소 /find). 화면은 디자인 11판 browse.js 의 find · start · seek 그대로다.
// 아직 적지 않았을 때: 최근 찾은 말 → 사람 → 지금 어떤 기분 → 이렇게 찾아도 돼요. 적으면 사람 → 트리 → 순간 → 러비, 맨 끝에 유튜브에서 찾기.
// 찾는 차례: 내 트리와 순간(화면이 이미 가진 자료에서 바로 · 내 메모도) → 추천 트리 → 공개한 트리와 러비(둘러보기의 자료) → 서버의 공개 순간 찾기(뒤에 더한다).
// 찾는 말은 주소에 남기지 않고 본문으로만 보낸다. 최근 찾은 말 여덟 개는 이 기기에만, 회원마다 따로 두고 나가면 삭제한다(keep.js). 내 메모와 내 순간은 어떤 요청에도 넣지 않는다.
const Find=(()=>{
 const {el,button,pic}=LT,body=$('brBody'),tools=$('brTools'),page=$('browse');
 const PAGE=12,pages=(list,draw)=>{let n=0;const more=button('line brMore',T('showMore'),()=>{const at=n;n+=PAGE;more.before(...list.slice(at,n).map(draw));more.hidden=n>=list.length});const box=document.createDocumentFragment();box.append(more);more.click();return box};
 let SW=()=>'',said9=0,stocked=false;const speak=()=>import('/v51/find11-words.js').then(m=>{SW=m.SW},()=>{});
 let turn=0,words='',owner=null,open=[],loveePool=[],follows=new Set(),known=false,failed=false,far={words:'',rows:[],on:false,bad:false},timer=0,ctrl=null;
 // 회원이 바뀌면 찾던 말과 앞사람의 결과를 모두 비운다.
 function wipe(){++turn;clearTimeout(timer);clearTimeout(said9);stocked=false;ctrl?.abort();ctrl=null;words='';open=[];loveePool=[];follows=new Set();known=failed=false;far={words:'',rows:[],on:false,bad:false};owner=null;tools.replaceChildren();body.replaceChildren()}
 const mine=()=>[...(Store.draft()?[{...Store.draft(),path:'/new',mine:true}]:[]),...Store.trees.map(t=>({...t,mine:true}))];
 const shelf=()=>(Array.isArray(globalThis.SITE?.trees)?SITE.trees:typeof SITE==='object'&&Array.isArray(SITE.trees)?SITE.trees:[]).map((t,i)=>({...t,key:'s'+i,shelf:true,name:t.title||t.name,who:'lemon:'+t.characterId}));
 let crew=[];      // 러브트리 친구들이 심은 트리(한국어 화면에서만)
 const wayTo=t=>t.path||Card.way(t);
 const kept=t=>t.moments.filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)&&(t.mine||Safe.shows(t,m)));
 async function load(mark){
   await Safe.ready();if(mark!==turn)return;seek();
   if(typeof Data51==='object')try{await Data51.all()}catch{}
   if(Lang.now==='ko')try{crew=await (await import('/v51/crew51.js')).load()}catch{}
   if(mark!==turn)return;stocked=true;seek();
   const [got,rows]=await Promise.allSettled([account.browse(),account.lovees()]);if(mark!==turn)return;
   failed=got.status==='rejected'||rows.status==='rejected';known=true;
   open=got.status==='fulfilled'&&Array.isArray(got.value?.trees)?got.value.trees.filter(t=>t&&Array.isArray(t.moments)&&!t.mine&&t.who!==Store.nick):[];
   follows=new Set((got.status==='fulfilled'&&Array.isArray(got.value?.follows)?got.value.follows:[]).map(f=>f.who).filter(Boolean));
   const taste=ts=>{const n=new Map();for(const t of ts)for(const m of t.moments)for(const p of new Set(People.of(m)))n.set(p,(n.get(p)||0)+1);return [...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0])};
   loveePool=rows.status==='fulfilled'?rows.value.map(r=>{const ts=open.filter(t=>t.who===r.who);return {who:r.who,fans:r.followers,trees:r.trees,ts,likes:taste(ts),ready:true}}):[];
   seek()
 }
 // 공개 순간을 서버에서 찾아 뒤에 더한다. 치는 동안에는 보내지 않고, 잠깐 멈추면 한 번 보낸다.
 function ask(){
   clearTimeout(timer);ctrl?.abort();ctrl=null;const said=words.toLowerCase();far={words:said,rows:[],on:!!said,bad:false};if(!said)return;
   timer=setTimeout(async()=>{
     const mark=turn,nick=Store.nick,c=ctrl=new AbortController(),here=()=>mark===turn&&c===ctrl&&!c.signal.aborted;
     try{
       await globalThis.Ask51?.confirm();if(!here())return;
       if(Store.nick!==nick||globalThis.Ask51?.stale){wipe();return}      // 다른 탭에서 회원이 바뀌었다
       const own=new Set((await Promise.all(Store.trees.map(t=>account.treeShare(t.key).catch(()=>'')))).filter(Boolean)),keys=new Set(Store.trees.flatMap(t=>t.moments.map(m=>m.momentKey)));
       if(!here())return;
       const res=await ServerApi.patient(()=>fetch('/api/public/moment-search',{method:'POST',credentials:'same-origin',signal:c.signal,headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify({words:[...new Set(said.split(/\s+/))].slice(0,8)})}));      // 찾기는 POST 지만 읽기다
       if(!res.ok)throw new Error('search');const data=await res.json();if(!Array.isArray(data?.items))throw new Error('search');
       if(!here())return;far.rows=data.items.map(row).filter(x=>x&&!own.has(x.t.key)&&!keys.has(x.m.momentKey)&&!globalThis.Gone51?.has?.(x.m.id));seek();
       // 이름이 맞은 공개 트리는 둘러보기 자료에 없을 수 있다(사람마다 한 그루만 온다). 그 트리의 공개 순간을 읽어 [트리] 칸에도 보인다.
       const has=Topic.query(said),more=[...new Set(far.rows.filter(x=>has(x.t.name)&&!open.some(t=>t.key===x.t.key)).map(x=>x.t.key))].slice(0,PAGE);
       await Pool.each(more,async key=>{const t=await Pool.whole(key);if(t&&here()&&!open.some(o=>o.key===key))open.push(t)});if(!here())return;far.on=false
     }catch(e){if(!here())return;far.on=false;far.bad=true}
     seek()
   },350)
 }
 function row(it){
   const id=String(it?.id??it?.momentId??''),key=String(it?.shareId||''),vid=String(it?.videoId||'');if(!id||!key||!/^[\w-]{11}$/.test(vid))return null;
   const s=Number.isInteger(it.startSeconds)?it.startSeconds:null,e=Number.isInteger(it.endSeconds)?it.endSeconds:null,whole=s===null&&e===null,start=whole?0:s??0;
   return {t:{key,name:String(it.treeTitle||'')||T('lovetree'),who:String(it.owner?.handle||''),moments:[]},m:{momentKey:id,id:vid,start,hit:start,end:whole?0:e!==null&&e>start?e:start+60,whole,out:false,note:String(it.note||''),memo:'',videoTitle:String(it.title||''),vertical:false}}
 }
 const trouble=()=>{const d=el('div','brNone findFail');d.setAttribute('role','status');d.append(el('span','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),()=>{failed=false;known=false;const mark=++turn;ask();load(mark)}));return d};
 const tile=({t,m})=>{const b=button('findPic','',()=>LT.go(wayTo(t),{at:m.momentKey,play:true}));b.append(Object.assign(pic(el('img'),m),{alt:''}),el('b','',(t.crew?m.note||m.videoTitle:LT.line(m))||t.name),el('small','',t.name));return b};
 const book=t=>{const b=button('findPic','',()=>LT.go(wayTo(t),{play:true}));b.append(Object.assign(pic(el('img'),kept(t)[0]||{}),{alt:''}),el('b','',t.name),el('small','',[...(Lang.now==='ko'?Topic.tags(t).slice(0,2):[]),T('momentsN',kept(t).length)].join(' · ')));return b};
 const set=(text,list,draw,cls='finds')=>{const s=el('section',cls);s.append(el('h2','',text),pages(list,draw));return s};
 // ---------- 최근 찾은 말: 이 기기에만, 회원마다 따로 ----------
 const SAID=()=>'finds.'+Store.nick,past=()=>{const v=readJson(SAID(),[]);return Array.isArray(v)?v.filter(x=>typeof x==='string').slice(0,8):[]};
 const keepSaid=()=>{clearTimeout(said9);const w=words.trim(),mark=turn;if(w.length<2)return;said9=setTimeout(()=>{if(mark===turn&&words.trim()===w&&body.querySelector('.finds'))storeLocal(SAID(),JSON.stringify([w,...past().filter(x=>x!==w)].slice(0,8)))},1600)};
 // 한 트리의 순간과 거기 나오는 사람. 트리마다 한 번만 센다
 const heads=new WeakMap(),rowsOf=t=>{let l=heads.get(t);if(!l||l.n!==t.moments.length){l=t.moments.filter(m=>!m.out&&!globalThis.Gone51?.has?.(m.id)).map(m=>({t,m,who:People.here(m,t)}));l.n=t.moments.length;heads.set(t,l)}return t.mine?l:l.filter(x=>Safe.shows(t,x.m))};
 const crowd=list=>list.flatMap(rowsOf),face=(id,m,name)=>{const b=button('pnFace','',()=>LT.go('/p/'+id)),i=pic(el('img'),m);i.alt='';if(m.vertical&&!TikTok51.is(m))i.className='tallFace';b.append(i,el('span','',name));return b};
 const chips=list=>{const c=el('div','chips11');c.append(...list.map(x=>button('',x,()=>put(x))));return c},part=(t,...n)=>{const s=el('section','findStart');s.append(el('h2','',t),...n);return s};
 function put(v){const i=$('findWords');if(!i)return;i.value=v;type(v);i.focus()}
 // 아직 적지 않았을 때의 화면
 let tip=null;
 function start(own){
   const out=[],old=past(),pool=[...shelf(),...crew,...open].filter(t=>Safe.shows(t)).concat(own);
   if(tip)out.push(tip);
   if(old.length){const s=part(SW('recent'),chips(old));s.firstChild.append(button('findWipe',SW('wipe'),()=>{storeLocal(SAID(),null);seek()}));out.push(s)}
   if(!stocked)return out;
   const folks=crowd(pool),n=new Map();for(const x of folks)for(const p of x.who)n.set(p,(n.get(p)||0)+1);
   const ids=[...new Set([...Taste.keys().filter(k=>k[0]==='p').map(k=>k.slice(2)),...[...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0])])].filter(id=>n.has(id)).slice(0,12);
   if(ids.length){const r=el('div','findFolk');r.append(...ids.map(id=>face(id,(folks.find(x=>x.who.length===1&&x.who[0]===id)||People.momentsOf(id,folks)[0]).m,People.call(id))));out.push(part(SW('people'),r))}
   {const c=el('div','chips11 feels9');c.append(...[0,1,2,3,4].map(k=>{const b=button('',Feel51.feelName(k),()=>void mood(k));b.style.setProperty('--c',Feel51.tints[k]);return b}));out.push(part(SW('feel'),c))}
   if(Lang.now==='ko'){const l=['웃음 참기','직캠','챌린지','눈물','라이브','브이로그','리액션'].filter(x=>{const h=Topic.query(x);return pool.some(t=>kept(t).some(m=>h(t.name,m.note,m.videoTitle)))});if(l.length)out.push(part(SW('ways'),chips(l)))}
   return out
 }
 // 기분을 고르면 AI 창이 그 느낌의 순간을 골라 준다
 async function mood(k){Ask51.open('small');try{const m=await import('/v51/hub.js');await m.ready;await new Promise(r=>setTimeout(r));m.feel(k)}catch{LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>void mood(k)])}}
 const tube=()=>{const s=el('section','findStart'),x=words.trim().slice(0,20);s.append(button('line',SW('tube',{x}),()=>window.open('https://www.youtube.com/results?search_query='+encodeURIComponent(words.trim()),'_blank','noopener')));return s};
 // 못 고르겠으면 친구에게: 찾은 그대로를 AI 창에 넘겨 까닭과 함께 넷을 고른다(디자인 11판)
 const ask9=(ps,ms,folks)=>{
   const id=ps.length===1?ps[0]:'',l=id?People.momentsOf(id,folks):ms,n=new Set(l.filter(x=>!x.m.gone&&!globalThis.Gone51?.has?.(x.m.id)&&/^[\w-]{11}$/.test(x.m.id||'')).map(x=>x.m.id)).size,b=button('ask9','',()=>Ask51.dig(id?People.call(id):words.slice(0,20),l,id)),i=el('img'),t=el('span');
   i.alt='';i.src=LT.lemon(Brand.now);t.append(el('b','',T(Brand.nameKey(Brand.now))+'에게 골라 달라고 하기'),el('small','','순간 '+n+'개에서 몇 개만, 고른 까닭까지'));b.append(i,t);return b
 };
 const seek=()=>{if(!page.hidden&&owner===Store.nick)Reach.hold(body,paint)};
 function paint(){
   const w=words.toLowerCase(),own=mine();
   tools.querySelector('.brFind')?.classList.toggle('on9',!!w);
   if(!w){body.replaceChildren(...start(own),...(failed?[trouble()]:[]));return}
   const has=Topic.query(w),pool=[...own,...[...shelf(),...crew,...open].filter(t=>Safe.shows(t))].filter(t=>kept(t).length);
   // 이름에 없어도 담긴 순간의 절반이 맞으면 그 트리다
   const half=t=>{const l=t.moments.filter(m=>!m.out);return l.length>2&&l.filter(m=>has(t.subject,m.videoTitle)).length>=l.length*.5},ts=pool.filter(t=>has(t.name,t.subject,Topic.tags(t).join(' '),String(t.who||'').startsWith('lemon:')?'':t.who)||half(t)),ms=pool.flatMap(t=>kept(t).filter(m=>has(t.subject,m.note,t.mine?m.memo:'',m.videoTitle)).map(m=>({t,m})));
   const seen=new Set(ms.map(x=>x.m.momentKey));if(far.words===w)ms.push(...far.rows.filter(x=>!seen.has(x.m.momentKey)&&Safe.shows(x.t,x.m)&&!globalThis.Gone51?.has?.(x.m.id)&&(/\s/.test(w)?has(x.m.note,x.m.videoTitle):has(x.m.note,x.m.videoTitle)||!has(x.t.name))));      // 트리 이름만 맞은 것은 [트리] 칸에 있다. 낱말이 여럿이면 모두 맞은 것만
   // 사람 이름을 치면 맨 위에 그 사람 화면이 뜬다. 이름 책의 사람과 그룹까지 찾는다
   const folks=crowd(pool),there=new Set(folks.flatMap(x=>x.who)),ps=[...new Set([...People.find(words),...People.seek(words)])].filter(id=>there.has(id));
   const folk=()=>{const s=el('section','finds'),r=el('div','findFolk');r.append(...ps.map(id=>{const b=face(id,People.momentsOf(id,folks)[0].m,People.name(id));b.firstChild.className='';return b}));s.append(el('h2','',T('people')),r);return s};
   const ls=loveePool.filter(x=>!Safe.hidesWho(x.who)&&(has(x.who)||x.likes.some(p=>has(People.name(p)))));
   const work=Lang.now==='ko'&&/(?:^|\s)(?:ai\s*)?bl(?:$|\s)|비엘/i.test(w)?el('section','finds'):null;if(work)work.append(button('line',T('workGem'),()=>import('/v51/moments11.js').then(m=>{m.pick('bl9');LT.go('/moments')})));
   const out=[...(work?[work]:[]),...(Lang.now==='ko'&&(ms.length||ps.length)?[ask9(ps,ms,folks)]:[]),...(ps.length?[folk()]:[]),...(ts.length?[set(T('trees'),ts,book)]:[]),...(ms.length?[set(T('moments'),ms,tile)]:[]),...(ls.length?[set(T('lovees'),ls,x=>Places.card(x,follows),'finds lvFinds')]:[])];
   // 없음과 실패를 가른다: 다 찾아 보고도 없을 때만 [찾은 것이 없어요], 못 읽었으면 다시 시도.
   const bad=failed||far.bad,wait=!known||far.on;
   if(bad&&!wait)out.push(trouble());
   else if(!out.length&&!wait){const n=el('div','brNone'),img=el('img','face');img.src=LT.lemon('glasses');img.alt='';n.setAttribute('role','status');n.append(img,el('strong','',T('nothingFound')),el('small','',SW('none')));out.push(n)}
   body.replaceChildren(...out,tube())
 }
 function draw(){
   if(owner!==Store.nick)wipe();owner=Store.nick;const mark=++turn,q=new URLSearchParams(location.search).get('q');
   // 찾은 화면은 기록 한 칸이다(state.find). 뒤로 가면 찾기 첫 화면이고, 고른 것을 보고 돌아오면 찾던 그대로다
   if(q){words=q.trim().slice(0,60);history.replaceState({...history.state,...(history.state?.inside||history.length>1?{find:1}:{})},'',location.pathname)}      // 트리 이름 아래의 말을 누르고 왔다. 찾는 말은 주소에 남기지 않는다
   else if(!history.state?.find)words='';
   const form=el('form','brFind'),input=el('input'),sign=el('i');sign.innerHTML=icon('find');input.type='search';input.id='findWords';input.value=words;input.placeholder=SW('seek')||T('search2');input.ariaLabel=T('search2');input.autocomplete='off';input.spellcheck=false;input.setAttribute('autocapitalize','off');form.setAttribute('role','search');const back=button('brBack','‹',()=>{if(history.state?.find)history.back();else{input.value='';type('');input.focus()}},T('goBack'));form.append(back,sign,input);form.onsubmit=e=>e.preventDefault();
   const typed=()=>type(input.value.trim());
   input.oninput=e=>{if(!e.isComposing)typed()};input.addEventListener('compositionend',typed);
   tools.replaceChildren(form);tip=null;if(Lang.now==='ko')void import('/v51/nudge11.js').then(async m=>{await m.ready;if(mark!==turn||!form.isConnected)return;tip=m.find(()=>{tip=null});if(tip&&!words)seek()},()=>{});
   void speak().then(()=>{if(mark!==turn||!form.isConnected)return;input.placeholder=SW('seek')||T('search2');seek()});known=false;failed=false;stocked=false;paint();input.focus();if(words){ask();keepSaid()}load(mark)
 }
 function type(v){
   const input=$('findWords');if(/youtu/i.test(v)&&parseVideo(v)){input.value=words='';ask();seek();Composer.open({url:v});return}
   if(v===words)return;if(v&&!history.state?.find)history.pushState({...history.state,find:1},'');words=v;page.scrollTop=0;ask();seek();keepSaid()
 }
 // 다른 화면으로 가면 찾던 것을 멈춘다. 나갔거나 다른 회원으로 들어왔으면 비운다.
 function drop(){++turn;clearTimeout(timer);clearTimeout(said9);ctrl?.abort();ctrl=null;if(owner!==null&&owner!==Store.nick)wipe()}
 return {draw,drop,wipe}
})();
