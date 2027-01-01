'use strict';
// 러브트리 5.1 의 사람 이름표(People)와 화면 셋(Places). /v5/people.js 에서 갈라졌고 디자인 v6.17 의 러비·사람 화면을 합쳤다(#3063 M3).
//   · 트리 목록   /trees   (인기 · 새로 · 다시 피어난, 카드마다 팔로우)
//   · 러비 목록   /lovees  (거르는 줄 sift.js, 그 러비가 멈춘 장면 네 컷, 맨 위에 팔로우한 러비 줄 — 모양 · 차례 · 글은 확정 디자인 v7.12 그대로, #3213)
//   · 사람 화면   /p/<이름> (모으기 · 빠졌다 · 재생 · 순간 · 같이 나온 사람 · 담긴 트리 · 모으는 러비)
// 수는 서버에 적힌 그대로다. 서버에 없는 자료(러비 한 줄 소개·소식·매칭 결과·들어온 날짜)는 자리를 만들지 않는다.
const People=(()=>{
 // [주소에 쓰는 이름, 화면에 쓰는 이름(사전 열쇠), 영상 제목에서 찾는 꼴, 번역하지 않는 이름]
 const LIST=[
  ['karina','aespaKarina',[/카리나/,/\bKARINA\b/i]],
  ['woni','resceneWoni',[/(^|[^가-힣])원이/,/\bWONI\b/i]],
  ['minami','resceneMinami',[/(^|[^가-힣])미나미/]],
  ['wonyoung','iveJangWonyoung',[/장원영/,/\bWONYOUNG\b/i]],
  ['wonhee','illitWonhee',[/(^|[^가-힣])원희/,/\bWONHEE\b/i]],
  ['sullyoon','nmixxSullyoon',[/설윤/,/\bSULLYOON\b/i]],
  ['ian','hearts2heartsIan',[/하츠투하츠 이안/,/Hearts2Hearts IAN/i]],
  ['wonbin','riizeWonbin',[/(^|[^가-힣])원빈/,/\bWONBIN\b/i]],
  ['yeosang','ateezYeosang',[/(^|[^가-힣])여상/,/\bYEOSANG\b/i]],
  ['san','ateezSan',[/에이티즈 산/,/최산/,/ATEEZ SAN/i,/자기소개 - 산/]],
  ['jungkook','btsJungKook',[/(^|[^가-힣])정국/,/\bJung ?Kook\b/i]],
  ['v','btsV',[/(^|[^가-힣])뷔/,/\bV(?='s|’s| Makes| ")/,/&V\b/,/"V"/,/\bBTS V\b/]],
  ['suga','suga',[/슈가/,/\bSUGA\b/i]],
  ['jimin','btsJimin',[/(^|[^가-힣])지민/,/\bJimin\b/i]],
  ['rm','',[/김남준/,/알엠/,/\(RM\)/],'RM'],
  ['iu','iuName',[/아이유/]],
  ['dicaprio','leonardoDicaprio',[/디카프리오/,/DiCaprio/i]],
  ['werner','wernerSchreyer',[/Werner Schreyer/i]],
  ['delon','alainDelon',[/Alain Delon/i]],
  ['phoenix','riverPhoenix',[/River Phoenix/i]],
  ['pitt','bradPitt',[/Brad Pitt/i]]
 ];
 const by=new Map(LIST.map(([id,key,find,plain])=>[id,{id,key,find,plain}]));
 const name=id=>{const p=by.get(id);return p?p.plain||T(p.key):Folks.has(id)?Folks.name(id):''};
 const has=id=>by.has(id);
 const heard=new Map,match=text=>{const s=String(text||'');if(!s)return [];let a=heard.get(s);if(!a){a=LIST.filter(([, ,find])=>find.some(r=>r.test(s))).map(x=>x[0]);if(heard.size>30000)heard.clear();heard.set(s,a)}return a.slice()};
 // 이 순간에 나오는 사람들: 담을 때 적어 둔 사람(people)이 이름표에 있으면 그것, 아니면 적어 둔 이름·영상 제목·한마디에서 찾는다
 const of=m=>{const said=Array.isArray(m.people)?m.people:[],ids=said.filter(has);return ids.length?ids:match([...said,m.videoTitle,m.note].filter(Boolean).join(' · '))};
 // #3213 고르기 · 찾기 · 내 취향에서 쓰는 넓은 보기: 이름 책(folks.js)의 사람까지. 적어 둔 사람이 있으면 그것만, 없으면 영상 제목에서 찾는다(디자인의 People.of).
 //   멤버를 적지 않는 그룹의 사람은 여기서 고르지 않는다. 순위 · 사람 화면 · 사람 수는 위의 of 를 그대로 쓴다.
 const KIDS=new Set(['ian']),knows=id=>by.has(id)||Folks.has(id),noted=()=>readJson('who.'+(Store.nick||''),{})||{};
 let extra=null;const local=k=>{if(!extra){extra=noted();queueMicrotask(()=>{extra=null})}return Array.isArray(extra[k])?extra[k]:[]};
 //   같은 글은 한 번만 찾는다(순간과 트리를 열 때 수천 줄을 거듭 본다)
 const firsts=new Map,inText=text=>{const s=String(text||'');if(!s)return [];let a=firsts.get(s);if(!a){a=LIST.filter(([id,key,find,plain])=>!KIDS.has(id)&&(find.some(r=>r.test(s))||s.includes(plain||T(key)))).map(x=>x[0]);if(firsts.size>30000)firsts.clear();firsts.set(s,a)}return [...new Set([...a,...Folks.match(s)])]};
 const wide=(m,t)=>{const said=[...(Array.isArray(m.people)?m.people:[]),...local(m.momentKey)].filter(id=>knows(id)&&!KIDS.has(id));return said.length?[...new Set(said)]:inText([m.who,...(Array.isArray(m.opponent)?m.opponent:[]),m.videoTitle,t?.shelf?t.who:''].filter(Boolean).join(' · '))};
 // 말에서 부른 사람과 그룹. 아무도 못 찾으면 이름 하나만 똑 떨어지게 부른 것인지 이름 책에서 본다.
 const call=id=>Folks.isGroup(id)?name(id):name(id).split(' ').at(-1);
 // 찾기와 사람 화면이 보는 넓은 자리: 처음부터 있던 사람과 이름 책의 사람을 함께(디자인 11판). 직접 적은 이름은 적은 회원에게만 있다
 const here=(m,t)=>[...new Set([...of(m),...wide(m,t)])],opens=id=>by.has(id)||Folks.has(id)&&(!Folks.only(id)||Folks.own().includes(id));
 const near=()=>[...new Set([...LIST.map(x=>x[0]).filter(id=>!KIDS.has(id)),...Folks.own(),...(Store.nick?Store.trees:[]).flatMap(t=>t.moments.flatMap(m=>wide(m,t)))])];
 function asked(text){
  const s=String(text||'').replace(/\s+/g,' ').trim(),out=[...new Set([...inText(s),...Folks.called(s)])];if(out.length)return out.filter(id=>!Folks.isGroup(id)||!Folks.kidsOf(id).some(k=>out.includes(k)));
  const known=near();for(const w of s.split(' ')){const q=w.replace(/(이랑|이가|이는|랑|과|와|하고|의|가|는|은|을|를|이)$/,'');if(q.length<2)continue;const mine=known.filter(id=>call(id)===q),f=mine.length?mine:Folks.find(q).filter(id=>call(id)===q);if(f.length===1&&!out.includes(f[0]))out.push(f[0])}
  return out
 }
 const seek=words=>{const w=String(words||'').trim().toLowerCase();return w?[...new Set([...near().filter(id=>name(id).toLowerCase().includes(w)||id===w),...Folks.find(w)])]:[]};
 // 이름으로 찾기(러비 찾기 칸): 지금 언어의 이름에 그 글이 들어 있는 사람
 const find=words=>{const w=String(words||'').trim().toLowerCase();return w?LIST.map(x=>x[0]).filter(id=>name(id).toLowerCase().includes(w)||id===w):[]};
 // 한 사람의 순간: 같은 영상의 같은 자리는 하나로 치고, 몇 번 담겼는지(n)를 센다.
 function momentsOf(id,all){
  const seen=new Map();
  for(const x of all){if(!Folks.hit(id,x.who))continue;const k=x.m.id+' '+Math.round((x.m.hit||x.m.start||0)/3),had=seen.get(k);
   if(had){if(x.t)had.n+=1}else seen.set(k,{...x,n:x.t?1:0})}
  return [...seen.values()]
 }
 return {name,has,of,find,momentsOf,wide,here,opens,inText,asked,near,seek,call,knows,note(k,ids){const v=noted();if(ids.length)v[k]=ids;else delete v[k];storeLocal('who.'+(Store.nick||''),JSON.stringify(v));extra=null},all:()=>LIST.map(x=>x[0])};
})();

const Places=(()=>{
 let turn=0,follows=new Set(),trees=[],sort='hot',lvSort='followers',lvWords='',lvOpen={n:0},lvUi=null,lvTurn=()=>{};
 const $id=id=>document.getElementById(id);
 const who2=t=>t&&t.who?String(t.who):'';
 const likesOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.likes||0),0);
 const saysOf=t=>(t.moments||[]).reduce((n,m)=>n+(m.comments||0),0);
 const faceOf=t=>LT.lemon(t.characterId||'wave');
 function swap(rows,now,set){
  const w=LT.el('span','swap');
  rows.forEach(([k,text])=>{const b=LT.button('',text,()=>set(k));b.setAttribute('aria-pressed',k===now);w.append(b)});
  return w
 }
 function card(t,i=0){
  const d=LT.el('div','cover'+(i%2?' odd':''));
  const b=LT.button('','',()=>LT.go('/tree?t='+encodeURIComponent(t.key)));
  const img=LT.pic(LT.el('img'),t.moments[0]);img.alt='';
  b.append(img,LT.el('strong','',t.name));
  d.append(b);
  const foot=LT.el('div','coverFoot'),who=LT.el('span','by');
  const face=LT.el('img','face');face.src=faceOf(t);face.alt='';who.append(face,LT.el('span','',who2(t)||(t.mine?Store.nick:'')));
  foot.append(who);
  if(who2(t)&&who2(t)!==Store.nick)foot.append(followBtn(who2(t)));
  d.append(foot);
  const likes=likesOf(t),says=saysOf(t);
  if(likes||says){const info=LT.el('div','coverInfo');if(likes)info.append(LT.el('small','',T('cardHeartsN',likes)));if(says)info.append(LT.el('small','',LT.talks(says)));d.append(info)}
  return d
 }
 // 팔로우 단추: 로그인 안 했으면 로그인으로, 했으면 4.x 팔로우와 같은 길(account.follow)
 // 작게(small) = 러비 카드의 이름 옆 단추 — 보이는 높이 28px · 누름 칸 44px, 팔로우 중이면 회색(browse.css 의 .smallFollow)
 // moved(on): 서버에 남은 뒤에 부른다(러비 화면이 팔로워 수와 맨 위 줄을 맞춘다)
 function followBtn(who,small=false,moved=null){
  const b=LT.button('','');b.dataset.who=who;let busy=false;
  const paint=(el,on)=>{el.textContent=on?T('following'):T('follow');el.setAttribute('aria-pressed',on?'true':'false');el.className=el.classList.contains('smallFollow')||el===b&&small?'cardFollow smallFollow':'cardFollow '+(on?'line':'yes')};
  paint(b,follows.has(who));
  b.onclick=async e=>{e.stopPropagation();
   if(!Store.nick){LT.join({run:async()=>{await account.follow(who,true);return null}});return}
   if(busy)return;busy=true;
   const on=!follows.has(who);
   try{await account.follow(who,on);on?follows.add(who):follows.delete(who);
    document.querySelectorAll('.cardFollow').forEach(x=>{if(x.dataset.who===who)paint(x,follows.has(who))});moved?.(on);
   }catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
   busy=false
  };
  return b
 }
 const wait=()=>LT.loader('lvLoading');
 // 못 불러왔을 때: 빈 목록이라고 하지 않고 다시 시도하게 한다
 const trouble=(again,inline=false)=>{const d=LT.el('div','brNone lvTrouble');if(inline)d.style.cssText='grid-column:1/-1;min-height:0;padding:14px 0';d.setAttribute('role','status');d.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),again));return d};
 // withFollows: 러비 화면은 팔로우 상태를 따로 읽으므로 여기 것으로 덮지 않는다.
 // #3063 못 불러오면 오류를 삼키지 않고 그대로 올려 보낸다 — 이미 보이던 trees·follows 는 지우지 않는다.
 async function catalog(withFollows=true){
  const got=await account.browse();
  trees=(Array.isArray(got.trees)?got.trees:[]).filter(t=>t&&Array.isArray(t.moments)&&t.moments.some(m=>!m.out)&&!(typeof Safe==='object'&&(Safe.hidesWho(who2(t))||Safe.hidesTree(t.key))));
  if(withFollows)follows=new Set((Array.isArray(got.follows)?got.follows:[]).map(f=>f.who).filter(Boolean));
  return trees
 }
 // 트리 목록
 function pickTrees(){
  const rows=trees.slice();
  if(sort==='new')return rows.sort((a,b)=>(b.firstSavedAt||0)-(a.firstSavedAt||0));
  if(sort==='again'){
   const week=Date.now()-7*86400000,old=rows.filter(t=>(t.firstSavedAt||0)<week),back=old.filter(t=>likesOf(t)>0);
   return (back.length?back:old.length?old:rows).sort((a,b)=>likesOf(b)-likesOf(a));
  }
  return rows.sort((a,b)=>likesOf(b)-likesOf(a)||(b.firstSavedAt||0)-(a.firstSavedAt||0));
 }
 function drawTrees(failed=false){
  const $sort=document.getElementById('trSort'),body=document.getElementById('trBody');
  $sort.replaceChildren(swap([['hot',T('popular')],['new',T('sortNew')],['again',T('sortAgain')]],sort,k=>{sort=k;drawTrees()}));
  const rows=pickTrees();
  if(failed){body.replaceChildren(trouble(treesPage),...rows.map((t,i)=>card(t,i)));return}
  if(!rows.length){body.replaceChildren(LT.el('p','brNone',T('noPublicTreesYet')));return}
  body.replaceChildren(...rows.map((t,i)=>card(t,i)));
 }
 async function treesPage(){
  if(typeof Safe==='object')await Safe.ready();
  const mark=++turn,body=document.getElementById('trBody');
  if(!trees.length)body.replaceChildren(wait());
  try{await catalog()}catch{if(mark!==turn)return;drawTrees(true);return}
  if(mark!==turn)return;drawTrees();[...document.querySelectorAll('#trSort .swap button')].forEach(b=>b.setAttribute('aria-pressed',b.textContent===(sort==='hot'?T('popular'):sort==='new'?T('sortNew'):T('sortAgain'))))
 }
 // 러비 목록
 // 열자마자 '불러오는 중'을 보이고 러비 · 팔로우 · 공개 트리를 함께 부른다. 러비가 오면 바로 그리고, 트리가 오면 표지와 좋아하는 사람을 채운다.
 let lvRows=[],lvKnown=false,lvDraw=()=>{};
 function chips(){
  if(!lvUi){
   // 11판(12/28)은 러비 목록에서 나라로 거르지 않는다(browse.js lovees(): Sift.bar 에 drops 없음). 나라 고르기는 내 메뉴 > 나라에 있다
   $id('lvSort').remove();
   lvUi=Sift.bar({sorts:[['followers',T('popular')],['new',T('sortNew')],['mine',T('following')]],now:()=>lvSort,set:k=>{lvSort=k;lvOpen.n=0;lvTurn()},id:'lvSort',form:$id('lvFind')});
   $id('lvTop').after(lvUi.node);$id('loveesPage').classList.add('sifted')
  }
  if(!lvUi.node.isConnected)$id('lvTop').after(lvUi.node);
  lvUi.paint();
  lvUi.tell(Sift.say(lvSort==='new'?'sayLvNewest':lvSort==='mine'?'sayLvMine':'sayLvHot',lvSort==='followers'?'byFollowers':''))
 }
 // 그 러비가 멈춘 장면 네 컷: 트리마다 하나씩 돌아가며, 같은 영상은 한 번. 누르면 그 순간이 열린다.
 // 공개 순간 목록에 네 장이 없으면, 카드가 화면에 가까워질 때 그 러비의 공개 순간을 따로 묻는다.
 const scenes=new Map();
 function cuts(ts){
  const pool=ts.map(t=>t.moments.filter(m=>!m.out&&Safe.shows(t,m))),out=[],seen=new Set();
  for(let i=0;i<Math.max(0,...pool.map(p=>p.length))&&out.length<9;i++)ts.forEach((t,k)=>{const m=pool[k][i];if(m&&!seen.has(m.id)&&out.length<9){seen.add(m.id);out.push({t,m})}});
  return out
 }
 function strip(x){
  const box=LT.el('div',x.crew?'lvStrip':'loveeCovers lvStrip'),rows=cuts([...x.ts,...(scenes.get(x.who)||[])]),spare=rows.splice(4);
  const shot=({t,m})=>{
   const k=LT.button(m.vertical?'up':'','',()=>LT.go(x.crew?'/tree?g='+encodeURIComponent(t.key):'/tree?t='+encodeURIComponent(t.key),{at:m.momentKey,play:true}),LT.line(m)||t.name);k.dataset.f='scene '+m.momentKey;
   const img=LT.el('img');img.alt='';img.addEventListener('error',()=>setTimeout(()=>{if(img.onerror||img.naturalWidth)return;const y=spare.shift();if(y)k.replaceWith(shot(y))},0));img.addEventListener('load',()=>setTimeout(()=>{if(!img.onload&&img.naturalWidth<=120&&spare.length&&k.isConnected)k.replaceWith(shot(spare.shift()))},0));k.append(LT.pic(img,m));return k
  };
  box.append(...rows.map(shot));box.dataset.n=rows.length;return box
 }
 const nearby=new IntersectionObserver(list=>{for(const e of list)if(e.isIntersecting){nearby.unobserve(e.target);wanted.push(e.target);ask()}},{rootMargin:'500px 0px'});
 const wanted=[];let asking2=0;
 async function ask(){
  if(asking2>=4||!wanted.length)return;const d=wanted.shift(),x=d.lovee;
  if(!d.isConnected||scenes.has(x.who))return ask();
  asking2++;
  try{const got=await Pool.byOwner(x.who);scenes.set(x.who,got);if(d.isConnected&&got.length){const now=d.querySelector('.lvStrip'),next=strip(x);if(next.children.length>(now?.children.length||0)&&!now?.contains(document.activeElement))now?now.replaceWith(next):d.prepend(next)}}catch{}
  asking2--;ask()
 }
 // 좋아하는 사람: 공개한 트리에 많이 나온 사람부터. 이름 책 전체(folks.js)에서 찾는다(디자인 11판 browse.js 의 loved)
 const taste=ts=>{const n=new Map();for(const t of ts)for(const m of t.moments)if(!m.out)for(const p of new Set(People.wide(m,t)))n.set(p,(n.get(p)||0)+1);return [...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0])};
 function loveeCard(x){
  const d=LT.el('article','lvOne loveeTop'),nums=LT.el('span'),info=LT.el('p');d.dataset.lovee=x.who;
  const name=LT.button('lvName',x.who,()=>LT.go(x.who===Store.nick?'/space':'/lovee?n='+encodeURIComponent(x.who)));name.dataset.f='name '+x.who;
  if(x.crew)name.append(LT.el('i','crewOn','러브트리 친구'));      // 러브트리가 만든 캐릭터다. 회원이 아니다
  const count=()=>{nums.textContent=LT.list(T('treesN',x.trees),x.fans?T('followersN',x.fans):'')};count();info.append(nums);
  x.likes.slice(0,2).forEach((p,i)=>{const b=LT.button('',People.name(p),()=>LT.go('/p/'+p));b.dataset.f='tag '+x.who+' '+p;info.append(i?', ':' · ',b)});
  const s=x.ready?strip(x):null;
  if(s?.children.length)d.append(s);
  d.append(name);
  if(!x.crew&&x.who!==Store.nick){
   const f=followBtn(x.who,false,on=>{x.fans=Math.max(0,x.fans+(on?1:-1));count();following()});
   f.dataset.f='follow '+x.who;d.append(f)
  }
  if(!x.crew&&typeof Safe==='object')Safe.lovee(d,x);
  if(x.crew&&x.word)d.append(LT.el('span','lvWord',x.word));
  d.append(info);
  if(!x.crew&&x.ready&&(s?.children.length||0)<4&&!scenes.has(x.who)&&Pool.live()){d.lovee=x;nearby.observe(d)}
  return d
 }
 // 맨 위 [팔로우 중] 줄: 러비 목록(서버가 차단·숨김을 뺀 것)에 있는 사람만. 얼굴은 그 러비가 멈춘 첫 장면이고, 누르면 그 러비의 화면으로 간다.
 function following(){
  const box=$id('lvFollowing'),row=box.querySelector('.rail'),mine=lvKnown&&lvSort!=='mine'&&!lvWords.trim()?lvRows.filter(x=>x.who!==Store.nick&&follows.has(x.who)):[];
  box.hidden=!mine.length;box.querySelector('h2').textContent=T('following');
  row.replaceChildren(...mine.map(x=>{
   const b=LT.button('lfDot','',()=>LT.go('/lovee?n='+encodeURIComponent(x.who))),m=cuts([...x.ts,...(scenes.get(x.who)||[])])[0]?.m;
   if(m){const i=LT.pic(LT.el('img','scene'),{...m,thumb:true});i.alt='';b.append(i)}else b.append(Lovee.letter(x.who));      // 디자인대로 이 줄은 캐릭터를 쓰지 않는다
   b.append(LT.el('span','',x.who));return b
  }))
 }
 async function loveesPage(){
  const mark=++turn,body=$id('lvBody'),page=$id('loveesPage'),here=()=>mark===turn,hadCards=!!body.querySelector('.lvOne');
  document.title=T('lovees')+' · LoveTree';
  lvRows=[];lvKnown=false;body.classList.add('lvAsk');
  if(hadCards){page.classList.remove('lvWait');body.querySelectorAll('.lvTrouble').forEach(x=>x.remove());following();chips()}
  else{body.replaceChildren(wait());page.classList.add('sifted','lvWait');following();chips();$id('lvFollowing').hidden=true}      // 찾기 칸에 초점을 둘 수 있게 거르는 줄은 붙여 두고 기다리는 동안만 가린다
  if(typeof Safe==='object')await Safe.ready();
  if(!here())return;
  let rows=null,byWho=new Map(),subFailed=false,pubFailed=false,ready=false,order=null,own=0,moreFailed=false,crewRows=[];scenes.clear();
  // 러브트리 친구들(crew51.js): 회원이 아니라 러브트리가 만든 캐릭터다. 한국어 화면에서만 넣고, 서버에는 만들지 않는다
  const crewList=(list,word)=>{const by=new Map();for(const t of list){t.moments=(t.moments||[]).filter(m=>!m.out);(by.get(t.crew)||by.set(t.crew,[]).get(t.crew)).push(t)}return [...by].map(([who,ts])=>({who,crew:true,fans:0,trees:ts.length,ts,likes:[],word:word(who),ready:true}))};
  // 새로는 서버의 사람 목록 차례를 따른다. 못 읽으면 보이던 카드를 두고 다시 시도를 얹는다.
  lvTurn=async()=>{
   const n=++own;moreFailed=false;if(rows)chips();
   if(lvSort!=='new'){order=null;lvDraw();return}
   try{const got=await Pool.people({sort:'newest'});if(!here()||n!==own)return;order=new Map(got.map((w,i)=>[w,i]))}catch{if(!here()||n!==own)return;moreFailed=true}
   lvDraw()
  };
  lvDraw=()=>{
   if(!rows)return;page.classList.remove('lvWait');chips();
   const all=lvRows=[...rows.map(r=>{r.ts=byWho.get(r.who)||[];r.likes=taste(r.ts);r.ready=ready;return r}),...crewRows.map(r=>({...r,likes:r.likes?.length?r.likes:taste(r.ts)}))].filter(r=>!Safe.hidesWho(r.who));
   const score=x=>x.fans+x.ts.reduce((n,t)=>n+likesOf(t),0),w=lvWords.trim().toLowerCase(),people=People.find(w);
   const list=all.filter(x=>(lvSort!=='mine'||follows.has(x.who))&&(!w||x.who.toLowerCase().includes(w)||(!x.crew&&x.likes.some(p=>people.includes(p))))).sort((a,b)=>score(b)-score(a)||b.fans-a.fans||(a.crew?(b.crew?0:1):(b.crew?-1:0))||b.trees-a.trees),place=x=>order?.get(x.who)??Infinity;      // 11판 browse.js 와 같은 차례: 점수 · 팔로워 · 트리 수. 5.1이 더한 러브트리 친구는 회원 뒤에 둔다(친구끼리는 트리 수 차례)
   if(lvSort==='new'&&order)list.sort((a,b)=>place(a)-place(b)||0);
   const n=lvSort==='followers'&&!w?Math.min(3,list.filter(x=>score(x)>0).length):0;
   // 다시 그려도 누르던 단추에 초점을 돌려준다
   const held=body.contains(document.activeElement)?document.activeElement.dataset.f:'';
   const cols=Math.max(1,getComputedStyle(body).gridTemplateColumns.split(' ').length),none=()=>{const d=LT.el('div','brNone'),i=LT.el('img','face');i.src=LT.lemon('wave');i.alt='';d.setAttribute('role','status');d.append(i,LT.el('strong','',all.length?T('nothingFound'):T('noTrees')));return d};
   body.replaceChildren(list.length?Sift.pages(list,(x,i)=>Sift.pin(loveeCard(x),i,n),cols*Math.max(3,Math.ceil(12/cols)),lvOpen):none());
   if(pubFailed||subFailed||moreFailed)body.append(trouble(loveesPage,true));      // 이미 보이던 카드는 그대로 두고 다시 시도만 얹는다
   if(held)[...body.querySelectorAll('[data-f]')].find(b=>b.dataset.f===held)?.focus({preventScroll:true});
   following()
  };
  if(Lang.now==='ko')import('/v51/crew51.js').then(async m=>{const list=await m.load();if(!here())return;crewRows=crewList(list,m.word);lvDraw()}).catch(()=>{});
  const fans=account.lovees(),mine=account.follows(),pub=catalog(false);
  mine.catch(()=>{if(!here())return;subFailed=true;lvDraw()});
  pub.then(()=>{if(!here())return;for(const t of trees)byWho.set(who2(t),[...(byWho.get(who2(t))||[]),t]);ready=true;lvDraw()}).catch(()=>{if(!here())return;pubFailed=true;lvDraw()});
  if(lvSort==='new')lvTurn();
  try{
   const got=await fans;if(!here())return;
   rows=got.map(r=>({who:r.who,fans:r.followers,trees:r.trees,ts:[],likes:[]}));lvDraw();
   const f=await mine;if(!here())return;
   follows=new Set((Array.isArray(f)?f:[]).map(x=>x.who).filter(Boolean));lvKnown=true;
   body.classList.remove('lvAsk');lvDraw()      // 팔로우 상태를 알기 전에는 단추를 보이지 않는다(잘못된 '팔로우'를 누르지 않게)
  }catch{if(here()){
   if(hadCards&&body.querySelector('.lvOne')){body.querySelectorAll('.lvTrouble').forEach(x=>x.remove());body.append(trouble(loveesPage,true))}
   else{rows=null;lvRows=[];page.classList.remove('lvWait');following();body.replaceChildren(trouble(loveesPage))}
  }}
 }
 // 사람 화면
 let personId='',personOn=false,personKnown=false,list=[],cur=null,film=null,loud=false,asking=false,pnSort='new',loveeNums=null;
 const lineOf=x=>LT.line(x.m)||x.t?.name||'';
 // 재생: 소리 없이 시작한다. 못 트는 영상은 다음 순간으로, 다 못 틀면 그림만 남는다.
 function play(x,sound=null){
  if(sound!=null)loud=sound;
  if(cur!==x)LT.pic($id('pnPic'),x.m,true);cur=x;
  film??=makePlayer($id('pnSlot'),{quiet:()=>!loud,end(){film?.pause()},fail(){const i=list.indexOf(cur);if(i>=0&&i+1<list.length)play(list[i+1]);else film?.drop()}});
  film.sound(loud);film.play(x.m);paintPlay()
 }
 function paintPlay(){
  if(!cur)return;
  $id('pnLine').textContent=lineOf(cur);$id('pnFrom').textContent=LT.list(cur.t.name,LT.time(cur.m));
  $id('pnSound').textContent=loud?T('mute'):T('soundOn');
  $id('pnRail').querySelectorAll('.pnCard').forEach(c=>c.classList.toggle('on',c.dataset.k===cur.m.momentKey))
 }
 // 내 트리에 담기: 담기 창이 그 영상을 그 순간 자리에서 연다(담는 길은 어디서나 하나)
 const keep=m=>{if(!Store.nick){LT.join({run:async()=>null});return}const at=Math.max(0,Math.floor(m.hit>m.start?m.hit-4:m.start));Composer.open({url:TikTok51.is(m)?m.url:m.vertical?'https://www.youtube.com/shorts/'+m.id+'?t='+at:'https://www.youtube.com/watch?v='+m.id+'&t='+at})};
 // 뒤에 이어 붙일 때는 이미 보이는 카드를 그대로 두고 새 것만 끼운다(누르던 카드가 바뀌지 않게)
 let joining=false;
 function lay(rail,items,key,make){
  if(!joining){rail.replaceChildren(...items.map(x=>{const n=make(x);n.dataset.k=key(x);return n}));return}
  const had=new Map([...rail.children].map(c=>[c.dataset.k,c])),next=items.map(x=>{const k=key(x),old=had.get(k);if(old)return old;const n=make(x);n.dataset.k=k;return n}),stay=new Set(next);
  for(const c of [...rail.children])if(!stay.has(c))c.remove();next.forEach((n,i)=>{if(rail.children[i]!==n)rail.insertBefore(n,rail.children[i]||null)})
 }
 function drawMoments(){
  const rows=list.slice().sort((a,b)=>pnSort==='many'?b.n-a.n:(b.m.at||0)-(a.m.at||0)),box=$id('pnSort');
  box.replaceChildren(...[['new',T('new')],['many',T('mostSaved')]].map(([k,text])=>{const b=LT.button('',text,()=>{pnSort=k;Reach.hold(box,drawMoments)});b.setAttribute('aria-pressed',String(k===pnSort));return b}));      // 많이 담긴: 같은 영상의 같은 자리를 담은 수
  lay($id('pnRail'),rows.slice(0,30),x=>x.m.momentKey,x=>{
   const d=LT.el('div','pnCard'),c=Card.moment(x.m,x.t,()=>{play(x,true);$id('personPage').scrollTo({top:0})},{line:lineOf(x)||T('moments')});
   d.append(c,LT.button('line small pnSave',T('saveToMyTree'),()=>keep(x.m)));return d
  });
  paintPlay()
 }
 function paintCollect(){
  const b=$id('pnCollect');b.textContent=personOn?T('collecting'):T('collectPerson');b.className='small '+(personOn?'line':'yes');
  if(personKnown)b.setAttribute('aria-pressed',personOn?'true':'false');else b.removeAttribute('aria-pressed')
 }
 // 모으기 · 모으는 러비. 못 읽으면 0 이라고 적지 않고 비워 둔다.
 async function refreshPerson(id=personId){
  let info=null;try{info=await account.person(id)}catch{}
  if(id!==personId)return false;
  personKnown=!!info;personOn=info?.on===true;paintCollect();
  const box=$id('pnLovees'),rows=(info?.collectors||[]).map(c=>c.who).filter(Boolean);
  box.hidden=!rows.length;
  const cards=rows.map(h=>{const s=LT.button('pnLovee','',()=>LT.go(h===Store.nick?'/space':'/lovee?n='+encodeURIComponent(h))),t=LT.el('span');t.append(LT.el('b','',h));s.append(Lovee.avatar(h),t);return s});
  box.querySelector('.rail').replaceChildren(...cards);
  // 팔로워와 트리의 수는 러비 목록이 준 것만 적는다. 목록에 없는 러비와 못 읽은 때는 이름만 둔다
  if(rows.length)(loveeNums??=account.lovees()).then(l=>cards.forEach((s,i)=>{const x=l.find(y=>y.who===rows[i]);if(x)s.lastChild.append(LT.el('small','',LT.list(T('followersN',x.followers),T('treesN',x.trees))))}),()=>{loveeNums=null});
  return personKnown
 }
 const personTrouble=again=>{
  let box=$id('pnTrouble');
  if(!box){box=LT.el('div','brNone lvTrouble');box.id='pnTrouble';box.setAttribute('role','status');$id('pnEmpty').parentNode.insertBefore(box,$id('pnEmpty'))}
  box.replaceChildren(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),again));box.hidden=false
 };
 function clearPerson(){
  film?.drop();film=null;cur=null;loud=false;pnSort='new';loveeNums=null;list=[];personKnown=personOn=false;
  ['pnHero','pnMoments','pnWith','pnTrees','pnLovees','pnEmpty'].forEach(k=>$id(k).hidden=true);
  const tr=$id('pnTrouble');if(tr)tr.hidden=true;
  $id('pnWait').hidden=false;$id('personPage').scrollTop=0;paintCollect()
 }
 // 추천 트리와 친구들의 트리(글이 한국어뿐이라 한국어 화면에서만). 못 받아도 나머지는 보인다
 let shelfNow=null;const picksOf=async()=>(shelfNow??=await import('/v51/flow11.js').then(f=>f.shelf()).catch(()=>null))||[];
 async function personPage(id){
  const mark=++turn,low=String(id||'').toLowerCase(),next=People.has(low)?low:String(id||'');
  if(!People.opens(next)){LT.toast(T('personNotFound'));LT.swap(Store.nick?'/lovees':'/');return}
  if(next!==personId||!list.length){personId=next;clearPerson()}      // 담기 창을 닫고 돌아온 때는 보던 것을 그대로 둔다
  $id('pnCollect').hidden=Folks.only(next);      // 직접 적은 이름은 이 기기에만 있어 모을 수 없다
  // 폰에서 긴 팀 이름과 긴 이름이 잘리지 않게: 팀은 작게 위로, 이름은 크게 아래로(12판 people.js)
  {const full=People.name(next),w=full.split(' '),h=$id('pnName');h.textContent=full;if(w.length>1){const one=w.pop();h.textContent='';h.append(LT.el('small','',w.join(' ')),' ',LT.el('b','',one))}h.title=full}
  document.title=People.name(next)+' · LoveTree';
  refreshPerson(next);
  const busy=v=>$id('personPage').setAttribute('aria-busy',String(v));busy(true);      // 추천 트리까지 다 이은 뒤에 거둔다
  const tr=$id('pnTrouble');if(tr)tr.hidden=true;
  try{await catalog()}catch{if(mark!==turn)return;$id('pnWait').hidden=true;busy(false);personTrouble(()=>personPage(next));return}
  if(mark!==turn)return;
  const near=[...trees.filter(t=>!Store.nick||who2(t)!==Store.nick),...Store.trees];joining=false;if(!shelfNow){fillPerson(next,near,false);joining=list.length>0}      // 회원의 것부터 보이고, 추천 트리는 받는 대로 뒤에 잇는다
  const picks=await picksOf();if(mark!==turn)return;
  $id('pnWait').hidden=true;fillPerson(next,[...near,...picks],true);busy(false)
 }
 function fillPerson(next,pool,done){
  // 공개 트리와 내 트리. 내가 공개한 트리는 내 트리 쪽 하나만 센다.
  //   러브트리 추천과 친구들의 트리도 이어진다(디자인). 찾기에서 누른 사람의 순간이 여기에도 있게
  const all=pool.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({t,m,who:People.here(m,t)})));
  const was=cur?.m.momentKey;
  const had=People.momentsOf(next,all);if(!had.length&&!done)return;list=had;if(list.length)$id('pnWait').hidden=true;
  $id('pnEmpty').hidden=list.length>0;$id('pnHero').hidden=$id('pnMoments').hidden=!list.length;
  const same=list.find(x=>x.m.momentKey===was);
  drawMoments();
  if(same){cur=same;if(film?.on)film.resume();else play(same);paintPlay()}else if(list.length)play(list[0]);else{film?.drop();film=null;cur=null}
  // 같이 나온 사람: 같은 순간에 함께 나온 사람만
  const withMe=all.filter(x=>Folks.hit(next,x.who)),pals=[...new Set(withMe.flatMap(x=>x.who))].filter(p=>p!==next);
  $id('pnWith').hidden=!pals.length;
  lay($id('pnWith').querySelector('.rail'),pals,p=>p,p=>{const b=LT.button('pnFace','',()=>LT.go('/p/'+p)),img=LT.pic(LT.el('img'),People.momentsOf(p,all)[0].m);img.alt='';b.append(img,LT.el('span','',People.name(p)));return b});
  // 이 사람이 담긴 트리
  const seen=[...new Map(withMe.map(x=>[x.t.key,x.t])).values()];
  $id('pnTrees').hidden=!seen.length;
  lay($id('pnTrees').querySelector('.rail'),seen,t=>t.key,t=>{const b=Card.tree(t,{act:()=>LT.go(Card.way(t),{play:true})}),by=who2(t);if(by)b.querySelector('small').append(LT.el('span','byLovee',by));return b});joining=false
 }
 async function onCollect(){
  const id=personId;
  if(!Store.nick){LT.join({run:async()=>{await account.collect(id,true);return null}});return}
  if(asking)return;asking=true;
  // 지금 모으는 중인지 모르면 먼저 읽는다(반대로 바꾸지 않게)
  try{if(personKnown||await refreshPerson(id)){if(id===personId){await account.collect(id,!personOn);await refreshPerson(id)}}else LT.toast(T('pleaseTryAgain'))}catch(e){if(!['member_write_restricted','account_suspended'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}
  asking=false
 }
 // 카드 줄(디자인 card.js 의 rail): 화면보다 길면 오른쪽에 [›]가 늘 보이고, 넘기면 왼쪽에 [‹]도 나온다. 마우스로 끌어도 넘어가고, 손가락은 그대로 민다.
 function rail(r){
  if(!r||r.railed)return;r.railed=true;
  const box=LT.el('div','railBox');r.before(box);box.append(r);
  const go=d=>LT.button('railGo '+(d<0?'prev':'next'),d<0?'‹':'›',()=>r.scrollBy({left:d*Math.max(200,r.clientWidth*.8),behavior:reduced()?'auto':'smooth'}),T(d<0?'back':'next')),prev=go(-1),next=go(1);box.append(prev,next);
  const fit=()=>{
   const max=r.scrollWidth-r.clientWidth;prev.hidden=max<8||r.scrollLeft<8;next.hidden=max<8||r.scrollLeft>max-8;
   const a=r.querySelector('.vPic,.pnFace img')?.getBoundingClientRect(),o=box.getBoundingClientRect();if(a?.height)box.style.setProperty('--mid',Math.round(a.top-o.top+a.height/2)+'px')
  };
  r.addEventListener('scroll',fit,{passive:true});new ResizeObserver(fit).observe(r);new MutationObserver(()=>requestAnimationFrame(fit)).observe(r,{childList:true,subtree:true});fit();
  let from=null,moved=false;
  r.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&!e.button){from=[e.clientX,r.scrollLeft,e.pointerId];moved=false}});
  r.addEventListener('pointermove',e=>{
   if(!from||e.pointerId!==from[2])return;const dx=e.clientX-from[0];if(!moved&&Math.abs(dx)<8)return;
   if(!moved){moved=true;r.classList.add('dragging');try{r.setPointerCapture(e.pointerId)}catch{}}r.scrollLeft=from[1]-dx
  });
  const up=()=>{from=null;if(moved)setTimeout(()=>{moved=false;r.classList.remove('dragging')},0)};
  r.addEventListener('pointerup',up);r.addEventListener('pointercancel',up);
  r.addEventListener('click',e=>{if(moved){e.stopPropagation();e.preventDefault()}},true);
  r.addEventListener('dragstart',e=>e.preventDefault())
 }
 function mount(){
  $id('pnBack').onclick=()=>history.state?.inside?history.back():LT.go(Store.nick?'/lovees':'/');
  $id('pnCollect').onclick=onCollect;
  $id('pnKeep').onclick=()=>{if(cur)keep(cur.m)};
  $id('pnTree').onclick=()=>{if(cur)LT.go(Card.way(cur.t),{at:cur.m.momentKey,play:true})};
  $id('pnSound').onclick=()=>{if(!cur)return;loud=!loud;if(film?.on){film.sound(loud);paintPlay()}else play(cur)};
  ['pnMoments','pnWith','pnTrees','pnLovees'].forEach(k=>rail($id(k).querySelector('.rail')));
  $id('lvWords').oninput=e=>{lvWords=e.target.value;lvOpen.n=0;lvDraw()};
  $id('lvFind').onsubmit=e=>e.preventDefault()
 }
 // rest: 담기·로그인·놀이 창이 뜰 때 재생만 쉰다(불러오던 것은 그대로). drop: 화면을 떠날 때 거둔다.
 return {trees:treesPage,lovees:loveesPage,person:personPage,mount,
  // 찾기 화면(find.js)의 러비 칸도 러비 목록과 같은 카드를 쓴다. on: 지금 팔로우한 사람
  card(x,on){follows=on;return loveeCard(x)},
  // 순위에서 러비를 누르면 러비 목록에서 그 러비를 찾아 보인다
  find(who){lvWords=who;lvSort='followers';$id('lvWords').value=who;LT.go('/lovees')},
  rest(){film?.pause()},drop(){++turn;Sift.close();film?.drop();film=null;cur=null;personId='';list=[]},sortTree:k=>{sort=k},get treeSort(){return sort}}
})();
