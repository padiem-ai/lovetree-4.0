// 순간 화면의 본문. 순간 화면을 처음 열 때 받는다(reel.js 가 부른다). 확정 디자인 11판의 reel.js 를 가져와 우리 서버와 저장에 이었다(#3213).
// 예시·공개 자료 규칙(#2840·#3021)과 신고 · 차단 · 그만 보기, 담기 · 댓글(답글 · 고치기 · 되돌리기) · 마음은 전과 같다.
// 움직임은 4.1 사이트의 쇼츠를 따랐다: 끝나면 저절로 다음, 막힌 영상은 건너뜀, 끝 값이 없으면 30초, 위아래로 밀거나 글쇠로 다음. 재생기 위에는 아무것도 얹지 않는다.
import {ARTISTS,FULL,WHAT} from '/v51/reel-words.js';
import {ownTree,textOf,flush} from '/v51/look12.js';
import {ReelSide,secondChip,saidOf,Unsent,wide} from '/v51/reel12.js';
import {films} from '/v51/reel-film.js';
import {filmBack} from '/v51/goback.js';
let css=null;
export const ready=()=>css??=new Promise((ok,no)=>{const l=document.createElement('link');l.rel='stylesheet';l.href='/v51/reel12.css';l.onload=ok;l.onerror=()=>{css=null;l.remove();no(new Error('css'))};document.head.append(l)});
export function view({names,lent}){
 const page=$('reel'),card=$('rlCard'),panel=$('rlPanel'),{el}=LT;
 // 휴대폰: 영상 칸이 위아래로 밀리는 칸이다(앞 그림 · 재생기 · 다음 그림). 밀면 다음 그림이 올라오고 멈추면 그 순간이 재생된다. 넓은 화면에서는 재생기만 보인다.
 const roll=el('div',''),peeks=[el('img','rlPeek'),el('img','rlPeek')];roll.id='rlRoll';$('rlSlot').before(roll);roll.append($('rlSlot'));for(const p of peeks)p.alt='';
 const flat=()=>!wide.matches,rolls=()=>getComputedStyle(roll).display==='block',home=()=>{if(!rolls())return;fitPeeks();roll.style.setProperty('--at',$('rlSlot').offsetTop+'px');roll.scrollTop=$('rlSlot').offsetTop};
 const fitPeeks=()=>{const W=roll.clientWidth,H=roll.clientHeight;if(!W||!H)return;for(const p of peeks){const k=p.classList.contains('up')?9/16:16/9,w=Math.min(W,H*k),h=w/k;p.style.setProperty('--px',((W-w)/2).toFixed(1)+'px');p.style.setProperty('--py',((H-h)/2).toFixed(1)+'px')}};
 let trees=[],follows=[],all=[],list=[],real=false,at=0,range={kind:'all'},again=false,loud=true,bad=0,turn=0,open='',opener=null,locked=0;
 $('rlGrid').textContent=T('r12_back');$('rlGrid').onclick=()=>{Seen.cancel();if(range.fromGrid&&history.state?.inside)filmBack('/moments');else LT.swap('/moments')};
 const now=()=>list[at],lemonKey=t=>'lemon:'+t.characterId;
 function updatePlay(){const b=$('rl_play'),playing=film.playing();b.innerHTML=icon(playing?'pause':'play');const label=playing?T('pause'):T('play2');b.dataset.w=b.ariaLabel=b.title=label;b.removeAttribute('aria-pressed')}
 // #3075: 재생기는 Tab 순서에서 빼고, 재생·멈춤은 자판이 닿을 때만 보이는 우리 단추(#rl_play)로 다룬다. 디자인의 화면에는 이 단추가 없다.
 const film=films($('rlSlot'),{quiet:()=>!loud,focusBack:()=>$('rl_play'),heard(v){if(v.on!==undefined){loud=v.on;paint()}else if(v.volume>0)Volume.set(v.volume)},state(){updatePlay()},
   tick(t){bad=0;const x=now(),m=x?.clip;if(x?.entire){const d=film.length();if(d>0)m.end=d}if(m)$('rlBar').firstElementChild.style.width=clamp((t-m.start)/(m.end-m.start),0,1)*100+'%'},
   end(){if(open==='memo'||open==='talk'&&$('rlSay')?.value.trim()||side.writing||again){film.play(now().clip);queue()}else next()},
   slow(){if(!page.hidden&&!open&&!side.writing&&++bad<12)step(1,true)},      // 12판: 안 나오는 영상에서 멈춰 있지 않고 다음으로
   fail(){film.drop();const x=now();if(x)x.out=true;if(++bad<12)setTimeout(()=>{if(now()===x&&!page.hidden)step(1,true)},350)}});

 // ---------- 자료 ----------
 async function load(own=false){
   await Safe.ready();
   if(typeof Data51==='object')await Data51.all();   // #3194: 넘겨 보기는 추천 트리 순간 전체를 쓴다 — 미리보기 세 순간으로는 모자라다
   const got=Store.nick?await account.browse():{trees:[],shelf:{},follows:[]};follows=got.follows||[];
   trees=[...SITE.trees.map((t,i)=>({...t,key:'s'+i,shelf:true,owner:lemonKey(t),person:'',artist:t.who,moments:t.moments.map(m=>{const n=got.shelf['s'+i+' '+m.momentKey]||[0,0,false];return {...m,comments:n[0],likes:n[1],liked:n[2]}})})),
     ...got.trees.map(t=>({...t,owner:t.who,person:t.who,artist:''}))];
   // 속마음 있는 순간만 볼 때는 내 트리를 나만 보는 것까지 넣는다. 둘러보기에 나온 내 트리와 겹치지 않게 내 것은 이쪽 하나만 둔다.
   if(own&&Store.nick)trees=[...Store.trees.map(t=>({...t,inner:true,owner:Store.nick,who:Store.nick,person:Store.nick,artist:''})),...trees.filter(t=>t.shelf||t.who!==Store.nick)];
   // #2840 대표 결정: 예시 트리(레몬 친구들)의 순간은 실제 공개 순간과 섞지 않는다. 공개 순간이 하나도 없을 때만 [전체]에 예시를 보인다.
   // 예시 트리·친구·가수를 골라 들어온 경우(이 트리만·사람·가수)는 고른 것을 그대로 보인다.
   real=got.trees.some(t=>t.moments.some(m=>!m.out));
   all=trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t,clip:{...m,end:m.end>m.start?m.end:m.start+30}})));
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
 }
 // 카드 목록 · 러비 한 사람에서 넘겨받은 순간 가운데 둘러보기 자료에 없는 것을 그 차례에 넣는다. 세로인지와 받은 수는 공개 길에서 읽고, 못 읽으면 받은 그대로 둔다.
 async function join(){
   if(range.kind!=='cat'||!lent().length)return;
   const id=x=>x.t.key+' '+x.m.momentKey,want=new Set(range.keys||[]),have=new Set(all.map(id)),more=lent().filter(x=>want.has(id(x))&&!have.has(id(x)));
   await Promise.all([...new Set(more.map(x=>x.t.key))].map(async key=>{
     const [got,stat]=await Promise.all([ServerApi.treeMoments(key,{limit:30,orientation:'all'}),ServerApi.momentStats(key)].map(p=>p.catch(()=>null))),raw=new Map((got?.items||[]).map(it=>[String(it.id),it])),by=new Map((stat?.stats||[]).map(s=>[String(s.momentId),s]));
     for(const x of more)if(x.t.key===key){const it=raw.get(x.m.momentKey),s=by.get(x.m.momentKey);if(it&&(/\/shorts\//.test(it.url||'')||/\/oar[^/]*$/.test(it.thumbnail||'')))x.m.vertical=true;if(s)Object.assign(x.m,{likes:s.hearts||0,comments:s.comments||0,liked:!!s.hearted})}
   }));
   all.push(...more.map(({m,t})=>({m,t:{...t,owner:t.who,person:t.who||(t.room?t.crew:''),artist:''},clip:{...m,end:m.end>m.start?m.end:m.start+30}})))
 }
 // 남의 속마음: 공개 목록에는 글이 없다. 주인이 보이게 켠 트리만 서버가 트리 값(/api/v5/tree-extras)으로 준다. 보고 있는 것과 다음 것만 묻고, 받은 답은 잠깐 다시 쓴다. 서버가 주지 않은 글은 없는 것으로 둔다.
 const heard=new Map(),ask=key=>{const had=heard.get(key);if(had&&performance.now()-had.at<120000)return had.p;const p=ServerApi.readTreeExtras({shareId:key});heard.set(key,{p,at:performance.now()});p.catch(()=>{if(heard.get(key)?.p===p)heard.delete(key)});return p};
 const others=x=>!!x&&!x.t.shelf&&!x.t.mine&&!!x.t.key&&!ownTree(x);
 const tell=(x,ex)=>{const row=ex?.memoOpen===true?ex.moments?.[x.m.momentKey]:null;x.m.memo=typeof row?.memo==='string'?row.memo:'';x.m.ticks=Array.isArray(row?.ticks)?row.ticks:[];if(row){x.t.looks={...x.t.looks,...ex.looks}}x.told=true};
 async function hear(x){if(!others(x)||x.told||x.asking||typeof ServerApi.readTreeExtras!=='function')return;x.asking=true;try{tell(x,await ask(x.t.key))}catch{}x.asking=false;if(now()===x&&!page.hidden){side.draw();paintLine(x)}}
 // 속마음 있는 순간만: 남의 트리마다 한 번씩, 넷씩 나눠 묻는다
 async function hearAll(){const by=new Map();for(const x of all)if(others(x)&&!x.told&&Safe.shows(x.t,x.m))by.set(x.t.key,[...(by.get(x.t.key)||[]),x]);const keys=[...by.keys()];await Promise.all([0,1,2,3].map(async()=>{for(let k;(k=keys.shift());)try{const ex=await ask(k);for(const x of by.get(k))tell(x,ex)}catch{}}))}
 const isMine=x=>!!ownTree(x),memoOf=x=>textOf(x),followed=x=>follows.some(f=>f.who===x.t.owner);
 const liking=()=>Store.nick&&typeof Taste==='object'?Taste.keys():[],likes=(x,ks)=>ks.reduce((n,k)=>n+(Taste.fits(k,x.m,x.t)?(k[0]==='p'?12:1):0),0);
 const tests={all:()=>true,memo:x=>!!memoOf(x),taste:x=>likes(x,range.want||(range.want=liking()))>0||followed(x),follow:followed,tree:x=>x.t.key===range.key,who:x=>x.t.owner===range.key,cat:x=>range.order.has(x.t.key+' '+x.m.momentKey),artist:x=>range.key.includes(x.t.artist)&&!!x.t.artist};
 function pour(stay=null){
   if(range.kind==='cat')range.order=new Map((range.keys||[]).map((k,i)=>[k,i]));
   // 섞어 보는 자리에는 10분이 넘는 긴 구간을 넣지 않는다(고른 트리 · 사람 · 카드 차례에는 그대로 나온다)
   const mixed=['all','taste','follow'].includes(range.kind),brief=x=>!mixed||x===stay||x.entire||(+x.clip.end||0)-(+x.clip.start||0)<=600;
   // #3021: 예시는 [전체]에서 실제 공개 순간이 하나도 없을 때만 보인다. 사람·팔로우 보기에는 예시를 섞지 않는다.
   list=all.filter(x=>!x.out&&brief(x)&&(!range.short||x.m.vertical)&&(!range.wide||!x.m.vertical)&&Safe.shows(x.t,x.m)&&(!x.t.inner||range.kind==='memo'||range.kind==='tree')&&!(x.t.shelf&&(real?['all','taste','memo'].includes(range.kind):['who','follow','memo'].includes(range.kind)))&&tests[range.kind](x));
   if(range.kind==='taste'){const w=new Map(list.map(x=>[x,Math.random()**(1/(likes(x,range.want)+(followed(x)?1:0)))]));list.sort((a,b)=>w.get(b)-w.get(a))}
   if(range.kind==='tree')list.sort((a,b)=>a.t.moments.indexOf(a.m)-b.t.moments.indexOf(b.m));
   // 카드 목록에서 고른 차례(cat)·인기 차례대로. first: 누른 순간부터
   if(range.kind==='cat')list.sort((a,b)=>range.order.get(a.t.key+' '+a.m.momentKey)-range.order.get(b.t.key+' '+b.m.momentKey));
   // #3376 12판: 틱톡은 눌러야 나온다. 내리며 볼 때 멈추지 않게 맨 뒤에 모으고, 틱톡을 눌러서 왔으면 그것이 맨 앞
   if(list.some(x=>TikTok51.is(x.m))){const f=stay||(range.first&&list.find(x=>x.t.key+' '+x.m.momentKey===range.first)),t=x=>x!==f&&TikTok51.is(x.m),y=list.filter(x=>!t(x));list=[...(f&&TikTok51.is(f.m)?[f,...y.filter(x=>x!==f)]:y),...list.filter(t)]}
   at=Math.max(0,stay?list.indexOf(stay):range.kind==='cat'&&range.first?list.findIndex(x=>x.t.key+' '+x.m.momentKey===range.first):0)
 }
 function wear(r,stay=null){range=r;pour(stay);shut();if(stay&&list[at]===stay){paint();queue()}else show(0)}

 // ---------- 화면 ----------
 const treeGo=LT.button('','',()=>visit());treeGo.id='rlTreeGo';$('rlLine').after(treeGo);
 const labels=()=>({all:T('r12_random'),memo:T('r12_withMemo'),taste:T('r12_taste'),follow:T('loveesIFollow'),tree:T('thisTreeOnly'),who:range.label,cat:range.label,artist:range.key?.length===1?range.key[0]:T('artistMore',range.key?.length)})[range.kind];
 const outGo=el('a','','');outGo.id='rlOut';outGo.target='_blank';outGo.rel='noopener noreferrer';outGo.dataset.w=T('r12_out');outGo.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.500 5H19v5.500M19 5l-8.500 8.500M17 14v4a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 18V8.500A1.500 1.500 0 0 1 6 7h4"/></svg>';$('rlActs').append(outGo);
 // 영상 전체 보기(디자인 11판): 유튜브로 나가지 않고 이 자리에서 처음부터 끝까지. 다시 누르면 담은 순간만. 휴대폰은 [보는 범위] 맨 위에 있다. 글이 한국어뿐이라 한국어 화면에서만 나온다
 const cutOf=x=>Lang.now==='ko'&&(!x.m.kind||x.m.kind==='youtube')&&!x.m.whole&&(+x.m.start>0||+x.m.end>0),fullB=LT.button('','',()=>entire());fullB.id='rlFull';fullB.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.500 7v10M20.500 7v10M7 12h10M9.500 9 6.500 12l3 3M14.500 9l3 3-3 3"/></svg>';outGo.before(fullB);
 // 이거 뭐야(디자인 11판): 모아 둔 설명으로만 답한다(know.js, 처음 누를 때 받는다). 휴대폰은 [보는 범위] 맨 위에도 있다
 const askOf=x=>Lang.now==='ko'&&(!x.m.kind||x.m.kind==='youtube')&&/^[\w-]{11}$/.test(String(x.m.id||'')),askB=LT.button('','',()=>void what());askB.id='rlAsk';askB.dataset.w=WHAT.name;askB.title=askB.ariaLabel=WHAT.say;askB.innerHTML='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.800"/><path d="M9.600 9.700c.100-1.500 1.100-2.400 2.500-2.400s2.400.900 2.400 2.200c0 1.800-2.400 2-2.400 3.900M12.100 16.600v.100"/></svg>';outGo.before(askB);
 let known=null;const learn=()=>known||(known=Promise.all([import('/v51/know.js'),new Promise((ok,no)=>{const l=el('link','');l.rel='stylesheet';l.href='/v51/know.css';l.onload=ok;l.onerror=()=>{l.remove();no(new Error('know.css'))};document.head.append(l)})]).catch(e=>{known=null;throw e}));
 async function what(){
   const x=now();if(!x||!askOf(x))return;if(open==='what'){shut();return}
   try{await learn()}catch{LT.toast(WHAT.fail);return}
   if(now()!==x||page.hidden)return;const box=el('div','rlKnow');if(slide('what',WHAT.title,box))Know.panel(box,{id:x.m.id,t:x.m.start,name:x.m.videoTitle||LT.line(x.m)})
 }
 function entire(){const x=now();if(!x||!cutOf(x))return;shut();x.entire=!x.entire;x.clip=x.entire?{...x.m,start:0,hit:0,end:36000,whole:true}:{...x.m,end:x.m.end>x.m.start?x.m.end:x.m.start+30};paint();film.play(x.clip);queue()}
 const originOf=m=>{const yt=!m.kind||m.kind==='youtube';return yt&&/^[\w-]{11}$/.test(String(m.id||''))?'https://www.youtube.com/watch?v='+m.id+'&t='+Math.floor(m.start)+'s':typeof m.openUrl==='string'&&/^https?:\/\//i.test(m.openUrl)?m.openUrl:''};
 const act=(k,text,label,on=false)=>{const b=$('rl_'+k);b.dataset.w=k==='sound'?T(loud?'r12_hush':'r12_loud'):k==='like'||k==='talk'?String(text||T(`r12_${k}`)):T(`r12_${k}`);b.innerHTML=icon({like:'heart',talk:'talk',add:'more',tree:'tree',share:'share',sound:loud?'loud':'hush'}[k]);b.append(el('small','',text));b.ariaLabel=b.title=label;k==='sound'?b.removeAttribute('aria-pressed'):b.setAttribute('aria-pressed',on)};
 // 내 얼굴: 고른 캐릭터, 없으면 이름 첫 글자
 const myFace=()=>{if(!Store.me?.characterId)return Lovee.avatar(Store.nick);const i=el('img');i.src=LT.lemon(Store.me.characterId);i.alt='';return i};
 // 속마음과 흐르는 댓글은 reel12.js. 내 것은 나만, 남의 것은 모두에게 보이게 켠 트리만(서버가 가린다)
 const side=ReelSide({card,page,film:()=>film,slide:(...a)=>slide(...a),close:()=>shut(),now,isMine,memoOf,face:r=>r?talkFace(r):myFace()});
 // 트리 주인의 얼굴: 추천 트리는 그 친구, 러비는 고른 캐릭터나 이름 첫 글자(#3213). 별명이 없으면 자리를 비운다.
 function paintFace(t,pick){
   const f=pick||!t.who?Object.assign(el('img'),{alt:'',hidden:!pick}):Lovee.avatar(t.who);if(pick)f.src=LT.lemon(t.characterId);
   f.id='rlFace';$('rlFace').replaceWith(f)
 }
 // 순간의 한마디. 영상 제목을 그대로 옮겨 적은 줄은 영상 안에 이미 있어 넓은 화면에서는 적지 않는다. 속마음은 종이에 나오므로 여기에 옮기지 않는다.
 const plain=s=>String(s||'').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase(),echo=(line,m,t)=>{const a=plain(line),b=plain(m.videoTitle);return !a||a===plain(t.name)||!!b&&(b.includes(a)||a.includes(b))};
 function paintLine(x){
   const {m,t}=x,line=String(m.note||'').trim()||m.videoTitle||'',box=$('rlLine');box.textContent=!flat()&&echo(line,m,t)||line===t.name&&!flat()?'':line||t.name;
   if(flat()&&memoOf(x)){const b=LT.button('rlHas',T('r12_memo'),()=>side.sheet());box.prepend(b)}
   treeGo.replaceChildren(el('span','',T('r12_treeGo',{x:t.name})));treeGo.title=T('r12_treeGoSay')
 }
 let dots=null;
 function paint(){
   card.classList.toggle('shorts', !!range.short);
   const x=now();$('rlEnd').textContent=T('afterX',{x:again?T('repeat'):T('next2')});$('rlRange').textContent=labels();$('rlRange').title=$('rlRange').ariaLabel=T('whatToWatch')+' · '+labels();$('rlDone').hidden=!!x;card.classList.toggle('empty',!x);
   if(!x){Seen.cancel();film.drop();side.paint(null);done();return}
   const {m,t}=x;
   card.classList.toggle('tall',!!m.vertical);
   // 추천 트리는 회원의 것이 아니라 사람 이름 없이 트리 이름만 적는다. 친구들이 심은 트리는 그 친구의 방 이름(디자인 11판)
   const pick=!!t.shelf;card.classList.toggle('example',pick);card.dataset.example=pick?'1':'';
   paintFace(t,pick);$('rlPerson').textContent=t.person||t.name;$('rlTree').textContent=t.person?t.name:'';$('rlWho').ariaLabel=[$('rlPerson').textContent,$('rlTree').textContent].filter(Boolean).join(' · ');
   if(t.shelf&&Store.nick&&m.liked===undefined)void import('/v51/hearts51.js').then(h=>h.fill(t.key,m,()=>{if(now()?.m===m)act('like','',T('heart2'),m.liked)}),()=>{});
   act('like',m.likes||'',T('heart2'),m.liked);act('talk',m.comments||'',T('comment'),open==='talk');act('add','',T('save'),open==='add');act('tree','',T('trees'));act('share','',T('share'));act('sound','',loud?T('mute'):T('soundOn'));
   const href=originOf(m),yt=!m.kind||m.kind==='youtube';outGo.hidden=!href;if(href)outGo.href=href;outGo.title=outGo.ariaLabel=T(yt?'r12_outYt':'r12_outSite');
   // 신고 · 차단은 올린 사람의 판에 있다(디자인). 여는 일은 safe.js 의 ⋯ 하나가 한다.
   dots=Safe.spot(t,m,gone,back(x));
   fullB.hidden=!cutOf(x);fullB.dataset.w=x.entire?FULL.part:FULL.whole;fullB.title=fullB.ariaLabel=x.entire?FULL.partSay:FULL.wholeSay;fullB.setAttribute('aria-pressed',String(!!x.entire));
   askB.hidden=!askOf(x);
   $('rlUp').disabled=at===0;updatePlay();void hear(x);side.paint(x);paintLine(x);hint();
   glimpse()
 }
 // 앞뒤 그림은 밀어 넘기는 휴대폰에서만 둔다
 function glimpse(){const x=now();if(!x)return;[list[at-1],list[at+1]].forEach((n,i)=>{const p=peeks[i];if(!n||!rolls()){p.remove();return}p.classList.toggle('up',!!n.m.vertical);if(p.of!==n.m){p.of=n.m;LT.pic(p,n.m)}if(!p.isConnected)i?roll.append(p):roll.prepend(p)});home()}
 // 처음 한 번: 트리 단추가 무엇인지 알려 준다
 function hint(){if(flat()||!now()?.m.vertical||readLocal('rlHint')==='1'||$('rlHint'))return;storeLocal('rlHint','1');const h=el('p','',T('r12_hint'));h.id='rlHint';$('rlActs').append(h);requestAnimationFrame(()=>h.style.setProperty('--y',$('rl_tree').offsetTop+4+'px'));setTimeout(()=>h.remove(),9000)}
 // 신고·차단한 것을 바로 빼고 다음 순간으로 넘어간다.
 function gone(){
   const x=now(),stay=x&&Safe.shows(x.t,x.m),before=list.slice(0,at).filter(y=>Safe.shows(y.t,y.m)).length;
   list=list.filter(y=>Safe.shows(y.t,y.m));at=before;
   if(stay){paint();return}
   shut();if(at<list.length)show(at,1);else finish()
 }
 // 다시 보기: 가렸던 것을 제자리에 돌려놓고 그 순간으로 간다.
 const back=x=>()=>{if(page.hidden)return;pour();const i=list.indexOf(x);show(i<0?at:i)};
 function show(i,way=0){
   Seen.cancel();const live=film.set;at=i;shut();paint();const x=now();if(!x)return;Recent.look(x.m);Seen.look(x.m,x.t);if(x.m.vertical&&readLocal('shortsSeen')!=='1')storeLocal('shortsSeen','1');      // 홈의 [쇼츠 보기]가 [쇼츠 이어 보기]로 바뀐다
   // 다음 영상이 준비돼 있으면 까맣게 사라졌다 나타나지 않는다
   if(way&&!flat()&&!reduced())for(const n of [$('rlStage'),$('rlFoot')])n.animate(live&&n.id==='rlStage'?[{transform:'translateY('+way*7+'%)'},{transform:'none'}]:[{transform:'translateY('+way*46+'%)',opacity:0},{transform:'none',opacity:1}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
   film.play(x.clip);queue();const near=list[at+1];if(near){LT.pic(new Image(),near.m);void hear(near)}
 }
 // 다음 것을 뒤 칸에 준비한다. 미리 불러 보니 못 트는 영상이면 목록에서 빼고 그다음 것으로.
 function queue(){const x=again?now():list[at+1]||(['all','taste'].includes(range.kind)?list[0]:null);if(!x||page.hidden||list.length<2&&!again)return;film.next(x.clip,()=>{x.out=true;const i=list.indexOf(x);if(i>at){list.splice(i,1);paint();queue()}})}
 function step(d,skip=false){
   if(!skip&&performance.now()<Math.max(locked,d>0?guard:0))return;locked=performance.now()+420;
   // 자동 넘김 뒤에 끝난 신고도 반영하되, 보던 순간과 열린 댓글판은 그대로 둔다.
   const x=now();
   if(!x||Safe.shows(x.t,x.m)){
     list=list.filter(y=>Safe.shows(y.t,y.m));at=x?list.indexOf(x):list.length;
     $('rlUp').disabled=at===0
   }
   if(skip&&now()?.out){const i=at;list.splice(i,1);if(i<list.length)show(i,1);else finish();return}
   if(at+d<0)return;
   if(d===1&&!skip&&at+1<list.length&&film.aim&&!film.set){smooth();return}
   if(d===1&&!skip&&film.set){smooth();return}
   if(at+d<list.length)show(at+d,d);else finish()
 }
 // [다음]: 뒤에서 준비한 영상이 움직이기 시작하면 그때 한 번에 바꾼다. 기다리는 동안 지금 영상은 그대로 나온다. 1.5초가 지나도 안 오면 바로 넘어간다.
 let waiting=0;
 function smooth(){
   if(waiting)return;const from=now(),was=open,busy=side.writing,t0=performance.now();locked=t0+2200;card.classList.add('going');film.ahead();
   const go=()=>{clearInterval(waiting);waiting=0;locked=performance.now()+260;card.classList.remove('going')};
   waiting=setInterval(()=>{if(now()!==from||page.hidden||open!==was||side.writing&&!busy){go();return}      // 기다리는 사이 판을 열거나 적기 시작했으면 보던 순간에 머문다
     const a=film.aim,over=performance.now()-t0;if(a==='set')film.warm();if(a==='live'||!a||over>(a==='set'?900:1500)){go();if(at+1<list.length)show(at+1,1);else finish()}},25)
 }
 // 저절로 넘어간 직후 0.7초는 [다음] 눌림을 막는다: 넘어가기 전에 누른 손이 새 순간을 건너뛰지 않는다.
 let guard=0;const next=()=>{guard=performance.now()+700;step(1,true)};
 // 끝까지 봤다: 전체는 다시 섞어 이어 가고, 좁혀 본 것은 손 흔드는 친구가 알려 준다.
 function finish(){
   if(['all','taste'].includes(range.kind)&&list.length){show(0,1);return}
   at=list.length;paint()
 }
 function done(){
   const box=$('rlDone'),follow=range.kind==='follow',img=el('img');img.src=LT.lemon('wave');img.alt='';
   box.replaceChildren(img,el('strong','',!list.length&&(range.wide||range.short)?T(range.wide?'r12_noWide':'r12_noTall'):!list.length&&range.kind==='memo'?T('r12_noMemo'):follow&&!follows.length?T('youDontFollowAnyLovees'):follow?T('youveSeenAllTheirMoments'):T('youveSeenItAll')),LT.button('yes',T(range.short&&Lang.now==='ko'?'pk_seeAll':'seeAll'),()=>range.kind==='memo'?LT.swap('/reel',{range:{kind:'all'}}):wear({kind:'all'})));
   if(list.length)box.append(LT.button('plain',T('fromTheStart2'),()=>show(0)));
   if(range.fromGrid)box.append(LT.button('line',T('r12_toList'),()=>$('rlGrid').click()))
 }

 // ---------- 옆이나 아래에서 나오는 판: 영상은 가리지 않고 계속 보인다 ----------
 // 자판으로 열면 초점이 판의 제목으로 가고, 닫으면 연 단추로 돌아온다.
 function shut(){const inside=panel.contains(document.activeElement);open='';panel.hidden=true;card.classList.remove('talking');paintActs();home();side.seat();if(inside&&opener?.isConnected)opener.focus({preventScroll:true})}
 const paintActs=()=>{for(const k of ['talk','add'])$('rl_'+k).setAttribute('aria-pressed',open===k);askB.setAttribute('aria-expanded',String(open==='what'))};
 function slide(kind,title,...nodes){
   if(open===kind){shut();return false}
   const was=document.activeElement;if(!panel.contains(was))opener=card.contains(was)?was:null;
   open=kind;const head=el('header'),h=el('h3','',title);h.tabIndex=-1;head.append(h,LT.button('plain',T('close'),shut));panel.replaceChildren(head,...nodes);panel.setAttribute('role','region');panel.ariaLabel=title;
   card.classList.add('talking');panel.hidden=false;fit();paintActs();side.seat();h.focus({preventScroll:true});home();
   if(!reduced())panel.animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:280,easing:'cubic-bezier(.2,.8,.2,1)'});return true
 }
 // 낮은 가로 화면에서는 판이 영상 옆 칸을 다 쓴다(calm.css).
 const low=matchMedia('(max-height:600px) and (orientation:landscape) and (min-width:560px)');
 function fit(){if(!panel.hidden)panel.style.height=low.matches||wide.matches?'':Math.max(0,card.getBoundingClientRect().bottom-$('rlStage').getBoundingClientRect().bottom-10)+'px'}      // 영상 칸 아래까지만 올라온다
 addEventListener('resize',()=>{fit();if(!page.hidden&&now()){paintLine(now());glimpse()}});new ResizeObserver(home).observe(roll);
 // 휴대폰에서 밀어 넘기기: 조금 밀리면 다음 영상을 먼저 움직이게 하고, 멈춘 자리가 그 순간이다
 // 칸과 칸 사이에 서 있으면 손가락이 아직 붙어 있는 것이다. 그때 넘기면 손을 뗀 뒤 남은 움직임이 하나를 더 넘긴다(#3376). 칸에 맞춰 선 다음에 넘기고, 끝내 맞춰 서지 않으면 2초 뒤에 넘긴다
 let settle=0;const stop=late=>{const h=roll.clientHeight,far=h?(roll.scrollTop-$('rlSlot').offsetTop)/h:0,d=Math.round(far);if(!d||page.hidden)return;if(!late&&Math.abs(far-d)*h>2){settle=setTimeout(stop,2000,true);return}if(at+d>=0&&at+d<list.length)show(at+d);else home()};
 roll.addEventListener('scroll',()=>{if(!rolls())return;if(!page.hidden&&film.set&&roll.scrollTop-$('rlSlot').offsetTop>roll.clientHeight*.03)film.warm();clearTimeout(settle);settle=setTimeout(stop,90)},{passive:true});
 const row=(text,f,small='',cls='')=>{const b=LT.button('row '+cls,'',f);b.append(el('b','',text));if(small)b.append(el('small','',small));return b};
 async function talk(){
   const x=now(),ul=LT.el('ul','talks'),form=LT.el('form','line2'),input=LT.el('input');
   input.id='rlSay';input.maxLength=1000;input.placeholder=T('comment');input.ariaLabel=T('comment');input.autocomplete='off';input.readOnly=!Store.nick;input.onclick=()=>{if(!Store.nick)enter()};
   const kept='c:'+x.m.momentKey,sec=secondChip(input,{time:()=>film.time,can:()=>film.on&&!!Store.nick});input.value=Unsent.get(kept);input.addEventListener('input',()=>Unsent.set(kept,input.value));
   form.append(sec.el,input,LT.el('button','yes small',T('post2')));if(!slide('talk',T('comment'),ul,form))return;panel.querySelector('header').after(side.swap());
   let rows=[],rev=typeof Safe==='object'?Safe.rev:0;
   const expanded=new Set(),wideOnes=new Set(),long=s=>(s.match(/\n/g)||[]).length>3||[...s].reduce((n,c)=>n+(c>'\u2e80'?1.8:1),0)>176;      // 긴 글은 네 줄까지만 보이다가 펼친다(디자인 talk.js)
   const hide=r=>typeof Safe==='object'&&Safe.hidesComment(r.id);
   const threadsOf=list=>{
     const src=Array.isArray(list)?list:[],visible=new Map();
     for(const r of src){if(!r||!r.id||hide(r))continue;visible.set(r.id,r)}
     const tops=[],byParent=new Map();
     for(const r of src){
       if(!r||!visible.has(r.id))continue;
       if(r.parentId){const parent=visible.get(r.parentId);if(!parent||parent.parentId)continue;if(!byParent.has(parent.id))byParent.set(parent.id,[]);byParent.get(parent.id).push(r)}
       else tops.push(r)
     }
     const sec=r=>r.deleted?null:saidOf(r).sec,marked=tops.filter(r=>sec(r)!=null).sort((a,b)=>sec(a)-sec(b));
     return [...marked,...tops.filter(r=>sec(r)==null).reverse()].map(parent=>({parent,replies:byParent.get(parent.id)||[]}))
   };
   const flatOf=list=>{const out=[];for(const t of threadsOf(list))out.push(t.parent,...t.replies);return out};
   const actBtn=(text,fn,cls='talkAct')=>{const b=LT.button(cls,text,fn);b.type='button';return b};
   const noteOf=(box,text)=>{let n=box.querySelector('.talkErr');if(!n){n=LT.el('p','talkErr','');n.setAttribute('role','status');box.append(n)}n.textContent=text||'';n.hidden=!text};
   const read=async()=>(await account.comments(x.t.key,x.m.momentKey,{includeDeleted:true})).filter(r=>r&&r.id);
   const restoreRow=async(r,btn)=>{
     if(btn)btn.disabled=true;
     try{await account.restoreComment(r.id);rows=await read();draw()}
     catch(err){if(btn)btn.disabled=false;if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T('commentRestoreFailed'))}
   };
   const erase=async r=>{
     try{
       await account.uncomment(r.id);
       const idx=rows.findIndex(v=>v.id===r.id);
       if(idx>=0)rows[idx]={...rows[idx],deleted:true,text:'',mine:false,canEdit:false,canDelete:false,canRestore:true};
       draw();
       CommentUndo.show(panel,async()=>{await account.restoreComment(r.id);return {ok:true}},async()=>{if(open==='talk'){try{rows=await read();draw()}catch{}}});
     }catch(err){if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T('pleaseTryAgain'))}
   };
   const toggleReply=(li,parent)=>{
     if(!Store.nick){enter();return}
     const next=li.nextElementSibling;
     if(next&&next.classList?.contains('talkReplyForm')&&next.dataset.for===parent.id){next.remove();li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','false');return}
     li.parentElement?.querySelectorAll(':scope > .talkReplyForm').forEach(n=>n.remove());
     const slot=LT.el('li','talkReplyForm');slot.dataset.for=parent.id;
     const box=LT.el('form','talkForm');box.dataset.for=parent.id;
     const inp=LT.el('textarea','talkInput');inp.maxLength=1000;inp.required=true;inp.placeholder=T('replyPlaceholder');inp.setAttribute('aria-label',T('replyInput'));
     const submit=LT.el('button','yes small',T('replySubmit'));submit.type='submit';
     const cancel=actBtn(T('cancel'),()=>{slot.remove();li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','false')},'line small');
     const err=LT.el('p','talkErr','');err.hidden=true;err.setAttribute('role','status');
     box.append(inp,submit,cancel,err);
     box.onsubmit=async e=>{
       e.preventDefault();const text=inp.value.trim();if(!text){noteOf(box,T('commentRequired'));inp.focus();return}
       submit.disabled=true;
       try{
         const got=await account.comment(x.t.key,x.m.momentKey,text,parent.id);
         rows.push({...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:parent.id,deleted:false,who:got?.who||Store.nick,text:got?.text||text,sec:typeof got?.sec==='number'?got.sec:null,mine:true,edited:false,canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||'',authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,shareId:x.t.key,momentId:x.m.momentKey});
         draw();
       }catch(err0){submit.disabled=false;if(err0?.manners)return;if(!['member_write_restricted','account_suspended'].includes(String(err0?.code||''))){const said=T(String(err0?.message)==='503'?'saveUnsure':'pleaseTryAgain');noteOf(box,said);LT.toast(said)}}
     };
     slot.append(box);li.after(slot);li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','true');inp.focus();
   };
   const startEdit=(li,r)=>{
     if(li.dataset.editing==='1')return;li.dataset.editing='1';
     const original=r.text||'';li.replaceChildren();
     const box=LT.el('form','talkEditForm');box.dataset.for=r.id;
     const inp=LT.el('textarea','talkInput');inp.maxLength=1000;inp.required=true;inp.value=original;inp.setAttribute('aria-label',T('commentEditInput'));
     const save=LT.el('button','yes small',T('commentSave'));save.type='submit';
     const cancel=actBtn(T('cancel'),()=>{delete li.dataset.editing;draw()},'line small');
     const err=LT.el('p','talkErr','');err.hidden=true;err.setAttribute('role','status');
     box.append(inp,save,cancel,err);
     box.onsubmit=async e=>{
       e.preventDefault();const text=inp.value.trim();if(!text){noteOf(box,T('commentRequired'));inp.focus();return}
       save.disabled=true;
       try{
         const got=await account.editComment(x.t.key,x.m.momentKey,r.id,text);
         const idx=rows.findIndex(v=>v.id===r.id);
         if(idx>=0){const prev=rows[idx];rows[idx]={...prev,...(got||{}),who:got?.who||prev.who,text,edited:true,canEdit:true}}
         draw();
       }catch(err0){save.disabled=false;if(!['member_write_restricted','account_suspended'].includes(String(err0?.code||''))){noteOf(box,T('pleaseTryAgain'));LT.toast(T('pleaseTryAgain'))}}
     };
     li.append(box);inp.focus();
   };
   const rowLi=(r,isReply)=>{
     const li=LT.el('li',(isReply?'talkReply':'talkTop')+(r.deleted?' talkDeleted':''));
     li.dataset.commentId=r.id||'';
     if(r.deleted){
       li.append(LT.el('p','talkGone',T('commentDeleted')));
       if(r.canRestore===true)li.append(actBtn(T('commentRestore'),()=>restoreRow(r,li.querySelector('.talkRestore')),'line small talkRestore'));
       return li
     }
     // 얼굴과 지난 시간(디자인 talk.js). 캐릭터를 고르지 않은 러비는 디자인의 빛깔 동그라미로, 때는 서버가 준 것만 적는다
     const box=LT.el('div','talkBody'),head=LT.el('div','talkHead'),when=Date.parse(r.createdAt||'');
     head.append(LT.el('b','',r.who));if(when)head.append(LT.el('small','talkAgo',LT.ago(when)));
     if(r.edited)head.append(LT.el('small','talkEdited',T('commentEdited')));
     const said=saidOf(r),p=LT.el('p','',said.text);p.dir='auto';
     if(said.sec!=null&&said.sec<=x.clip.end+1){const label=cutTime(Math.floor(said.sec));const b=LT.button('spot',label,()=>film.seek(Math.max(+x.clip.start||0,said.sec-.3)),T('r12_secGo',{x:label}));head.querySelector('b').after(b)}else p.textContent=r.text;
     box.append(head,p);li.append(talkFace(r),box);
     const acts=LT.el('div','talkActs');
     if(long(p.textContent)){const b=actBtn('',()=>{wideOnes.has(r.id)?wideOnes.delete(r.id):wideOnes.add(r.id);say()},'talkAct'),say=()=>{const on=wideOnes.has(r.id);p.classList.toggle('cut',!on);b.setAttribute('aria-expanded',on);b.textContent=on?T('fold'):T('readMore')};say();acts.append(b)}
     if(!isReply){const rb=actBtn(T('replyAction'),()=>toggleReply(li,r),'talkAct talkReplyOpen');rb.setAttribute('aria-expanded','false');acts.append(rb)}
     if(r.canEdit===true||(r.mine&&r.canEdit!==false))acts.append(actBtn(T('editWord'),()=>startEdit(li,r),'talkAct talkEdit'));
     if(r.canDelete===true||(r.mine&&r.canDelete!==false))acts.append(LT.button('plain',T('delete'),()=>erase(r)));
     if(acts.children.length)box.append(acts);
     if(typeof Safe==='object')Safe.comment(li,{...r,momentId:x.m.momentKey},()=>{
       if(!Safe.shows(x.t,x.m))return gone();
       if(rev!==Safe.rev){rev=Safe.rev;rows=rows.filter(v=>v.mine||v.authorHandle&&!Safe.hidesWho(v.authorHandle));draw()}      // 방금 차단한 사람의 댓글은 새 목록을 기다리지 않고 뺀다
       read().then(rr=>{rows=rr;draw()}).catch(()=>{})
     });
     return li
   };
   function draw(){
     const threads=threadsOf(rows),visible=flatOf(rows).filter(r=>!r.deleted);
     const nodes=[];
     for(const {parent,replies} of threads){
       nodes.push(rowLi(parent,false));
       const openNow=expanded.has(parent.id),shown=openNow?replies:replies.slice(0,3);
       for(const rep of shown)nodes.push(rowLi(rep,true));
       if(replies.length>shown.length){
         const more=LT.el('li','talkMore');
         const b=actBtn(T('moreReplies',{n:replies.length-shown.length}),()=>{expanded.add(parent.id);draw()},'line small talkMoreBtn');
         b.setAttribute('aria-expanded','false');more.append(b);nodes.push(more)
       }
     }
     if(x.t.shelf)nodes.push(...Words.rowsFor(x.t.key,x.m.momentKey).map(r=>Words.li(r)));      // 친구들이 주고받은 말. 수에는 세지 않는다
     if(!nodes.length)nodes.push(LT.el('li','nothing',T('noCommentsYet')));
     ul.replaceChildren(...nodes);
     x.m.comments=visible.length;if(now()===x)act('talk',visible.length||'',T('comment'),open==='talk')
   }
   form.onsubmit=async e=>{
     e.preventDefault();if(!Store.nick){enter();return}
     const plain=input.value.trim();if(!plain)return;const at=sec.peek(),text=plain;      // #3376: 초는 글에 넣지 않고 서버의 초 칸으로 보낸다

     try{
       const got=await account.comment(x.t.key,x.m.momentKey,text,{sec:at});
       if(input.value.trim()===plain){input.value='';Unsent.set(kept,'');sec.clear()}
       rows.push({...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:'',deleted:false,who:got?.who||Store.nick,text:got?.text||text,sec:typeof got?.sec==='number'?got.sec:at,mine:true,edited:false,canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||'',authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,shareId:x.t.key,momentId:x.m.momentKey});
       draw();[...ul.children].find(li=>li.dataset.commentId===got?.id)?.scrollIntoView({block:'nearest'});if(now()===x)side.reload();
     }catch(err){if(err?.manners)return;if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T(String(err?.message)==='503'?'saveUnsure':'pleaseTryAgain'))}
   };
   const loadComments=async()=>{
     ul.querySelectorAll('.reelTalkFail').forEach(x=>x.remove());
     try{rows=await read();draw()}catch{
       if(ul.querySelectorAll('li:not(.reelTalkFail)').length>=1&&ul.querySelectorAll('.nothing').length===1&&!ul.querySelector('.reelTalkFail')){ /* keep existing rows */ }
       const li=LT.el('li','nothing reelTalkFail');li.style.cssText='display:flex;flex-direction:column;align-items:center;gap:8px';
       li.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>loadComments()));ul.append(li)
     }
   };
   loadComments()
 }
 const TINT=['#ffeb97','#ffd4d7','#e3dbff','#cedffd','#ffdbad','#ddefa1','#bfece7'];
 function talkFace(r){
   if(r.mine&&Store.me?.characterId){const i=LT.el('img','face');i.src=LT.lemon(Store.me.characterId);i.alt='';return i}
   if(r.friend){const i=LT.el('img','face');i.src=Words.faceOf(r.friend);i.alt='';return i}
   const id=ServerApi.face(r.authorHandle);if(id){const i=LT.el('img','face');i.src=LT.lemon(id);i.alt='';return i}
   let n=0;for(const c of String(r.who||''))n=(n*31+c.codePointAt(0))>>>0;const d=LT.el('i','face dotFace');d.style.background=TINT[n%7];return d
 }
 const spotTree=(t,moments)=>({...t,moments,draft:false,mine:false});
 const fresh=m=>({...m,momentKey:newKey(),memo:''});
 let plantSlip=null;
 // 담기: 순간 하나 / 트리째 → 새 트리 / 내 트리. 담으면 뿌리를 내리며 심어진다.
 // 남의 공개 트리면 4.1 방문 화면과 같은 저장 길(visit save)로 담는다 — 트리째는 tree/save, 순간 하나는 moments/<id>/save.
 function plant(t,moments,into,whole=false){
   const foreign=!t.mine&&!t.shelf&&!t.draft;
   const sig=[t.key,into?.key||'',whole?'1':'0',moments.map(m=>m.momentKey).join(',')].join('\u0001');
   if(!foreign&&(!plantSlip||plantSlip.sig!==sig))plantSlip={sig,rows:moments.map(fresh),stamp:'v5-'+(crypto.randomUUID?.()||newKey())};
   const work=async()=>{
     let key;
     if(foreign){
       const opt=moments.length===1&&!whole?{momentKey:moments[0].momentKey}:{};
       if(into)opt.into=into.key;
       key=(await account.take(t.key,opt)).key
     }else if(into)key=(await account.add(into.key,plantSlip.rows,plantSlip.stamp)).key;
     else key=(await account.save({name:t.name,kind:'basic',moments:plantSlip.rows,clientKey:plantSlip.stamp})).key;
     plantSlip=null;
     await Store.load();return key
   };
   shut();film.pause();Planting.start(into?spotTree(into,[...into.moments,...moments]):spotTree({...t,characterId:Store.me?.characterId||t.characterId},moments),work,$('rlSlot'))
 }
 function add(){
   const {m,t}=now(),swap=LT.el('span','swap'),box=LT.el('div','rows');let whole=false;
   const moments=()=>whole?t.moments.filter(x=>!x.out):[m];
   const draw=()=>{
     swap.replaceChildren(...[[T('thisMoment'),false],[T('wholeTree'),true]].map(([text,v])=>{const b=LT.button('',text,()=>{whole=v;draw()});b.setAttribute('aria-pressed',whole===v);return b}));
     box.replaceChildren(row(T('newTreePlus'),()=>whole&&!t.shelf&&!t.mine?(shut(),film.pause(),LT.take(t,$('rlSlot'))):plant(t,moments(),null,whole),'','bright'),...Store.trees.map(x=>row(x.name,()=>plant(t,moments(),x,whole),LT.count(x.moments.length))))
   };
   draw();slide('add',T('save'),swap,box)
 }
 function who(){
   const x=now(),{t}=x,on=followed(x),rows=el('div','rows'),mine=isMine(x);
   if(!t.shelf&&t.who)rows.append(row(T('r12_space'),()=>LT.lovee(t.who),'','bright'));
   rows.append(row(T('visitThisTree'),visit),row(T('onlyThisTree'),()=>wear({kind:'tree',key:t.key},x)),row(T('onlyThisPerson'),()=>wear({kind:'who',key:t.owner,label:t.person},x)));
   // #3021: 예시 트리의 레몬 친구는 실제 회원이 아니므로 팔로우 단추를 두지 않는다.
   if(!mine&&!t.shelf&&t.who)rows.append(row(on?T('following'):T('followThisPerson'),()=>follow(t.owner,!on),'',on?'on':''));
   if(dots){const b=row(T('sfReportBlock'),()=>{const go=dots;shut();go.click()});b.id='rl_safe';rows.append(b)}
   const question=askOf(x)?row(WHAT.name,()=>void what(),WHAT.rowSay):null;
   rows.append(row(T('whatToWatch'),ranges),!range.short&&question?question:row(T('info'),info),row(T('afterX',{x:again?T('repeat'):T('next2')}),()=>{again=!again;shut();paint();queue()}));
   if(range.short&&question)rows.append(question);
   slide('who',t.shelf?T('lovetreePick'):t.person||t.name,rows)
 }
 const fansCache=new Map();let fanSeq=0;
 const songTagOf=m=>{for(const raw of (Array.isArray(m?.keywords)?m.keywords:[])){const s=String(raw||'').trim();if(/^(?:노래|song)\s*:/i.test(s))return s}return ''};
 function fansOf(tag){
  const old=fansCache.get(tag);if(old&&Date.now()-old.at<30000)return old.p;
  const p=ServerApi.patient(()=>fetch('/api/public/tag-moments?tag='+encodeURIComponent(tag),{credentials:'same-origin',headers:{accept:'application/json'}})).then(r=>{if(!r.ok)throw new Error('fans '+r.status);return r.json()});
  fansCache.set(tag,{p,at:Date.now()});p.catch(()=>{if(fansCache.get(tag)?.p===p)fansCache.delete(tag)});return p
 }
 function fanRow(item){
  const b=LT.button('row fanRow','',()=>{shut();LT.go('/tree?t='+encodeURIComponent(String(item.shareId||'')))});
  const img=LT.el('img','fanRowImg');img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';if(item.thumbnail)img.src=String(item.thumbnail);else img.hidden=true;
  const txt=LT.el('span','fanRowText');txt.append(LT.el('b','',String(item.title||T('moments'))),LT.el('small','',LT.list(String(item.treeTitle||''),String(item.date||''))));
  b.append(img,txt);if(item.aiTester)b.append(LT.el('i','fanRowAi',T('aiHonorMember')));b.dataset.shareId=String(item.shareId||'');return b
 }
 function info(){
   const {m,t,clip}=now(),dl=LT.el('div','facts');
   const yt=!m.kind||m.kind==='youtube',href=yt&&/^[\w-]{11}$/.test(String(m.id||''))?'https://www.youtube.com/watch?v='+m.id+'&t='+Math.floor(m.start)+'s':(typeof m.openUrl==='string'&&/^https?:\/\//i.test(m.openUrl)?m.openUrl:'');
   dl.append(LT.el('p','',m.videoTitle||LT.line(m)),LT.el('p','soft',LT.list(LT.time(clip),t.artist,t.name)));
   if(href){const a=LT.el('a','line',T('original'));a.href=href;a.target='_blank';a.rel='noopener noreferrer';dl.append(a)}
   // #3115: 같은 노래를 담은 다른 러비 — 공개 순간의 노래 꼬리표로 이어 본다.
   const song=songTagOf(m),seq=++fanSeq,nodes=[dl];
   let box=null,list=null;
   if(song){
     const head=LT.el('h4','',T('sameSongLovees'));list=LT.el('div','fanList');list.append(LT.el('p','fanNone',T('loadingDots')));
     box=LT.el('section','fanBox');box.append(head,list);nodes.push(box)
   }
   slide('info',T('info'),...nodes);
   if(!song)return;
   fansOf(song).then(data=>{
     if(seq!==fanSeq||open!=='info'||now()?.m!==m)return;
     const items=(Array.isArray(data?.items)?data.items:[]).filter(it=>it&&typeof it.shareId==='string'&&it.shareId&&!(typeof Safe==='object'&&typeof Safe.hidesTree==='function'&&Safe.hidesTree(it.shareId)));
     if(!items.length){list.replaceChildren(LT.el('p','fanNone',T('sameSongLoveesNone')));return}
     list.replaceChildren(...items.map(fanRow))
   }).catch(()=>{if(seq===fanSeq&&open==='info'&&now()?.m===m)box?.remove()})
 }
 function ranges(){
   const x=now(),box=el('div','rows'),chips=el('div','chips'),picked=new Set(range.kind==='artist'?range.key:[]),taste=liking();
   const mark=(b,on)=>{if(on){b.classList.add('on');b.setAttribute('aria-current','true')}return b};
   if(x&&flat()&&askOf(x))box.append(row(WHAT.title,()=>void what(),WHAT.rowSay));
   if(x&&flat()&&cutOf(x))box.append(row(x.entire?FULL.partSay:FULL.wholeRow,()=>entire(),x.entire?'':FULL.rowSay));
   if(taste.length)box.append(mark(row(T('r12_taste'),()=>wear({kind:'taste'}),taste.slice(0,3).map(Taste.name).join(' · ')),range.kind==='taste'));
   // 순간 = 쇼츠(세로) + 영상(가로)
   const kind=el('div','rlKind');kind.setAttribute('role','group');kind.ariaLabel=T('r12_kind');kind.append(...[['r12_kindAll',false,false],['r12_kindTall',true,false],['r12_kindWide',false,true]].map(([k,a,b])=>{const e=LT.button('',T(k),()=>wear({...range,short:a,wide:b},x&&(!a||x.m.vertical)&&(!b||!x.m.vertical)?x:null));e.setAttribute('aria-pressed',!!range.short===a&&!!range.wide===b);return e}));box.append(kind);
   box.append(mark(row(T('r12_onlyMemo'),()=>LT.go('/reel?memo=1',{range:{kind:'memo',fromGrid:true}}),T('r12_onlyMemoSay')),range.kind==='memo'));
   if(Store.nick&&typeof Taste==='object')box.append(row(T('r12_tasteEdit'),()=>{film.pause();shut();Taste.open()}));
   box.append(mark(row(T('r12_allRandom'),()=>wear({kind:'all'},x)),range.kind==='all'),mark(row(T('loveesIFollow'),()=>wear({kind:'follow'})),range.kind==='follow'));
   if(x)box.append(mark(row(T('thisTreeOnly'),()=>wear({kind:'tree',key:x.t.key},x),x.t.name),range.kind==='tree'));
   const artists=[...new Set(trees.map(t=>t.artist).filter(Boolean))];
   chips.append(el('small','',T('addArtists')),...artists.map(a=>{const b=LT.button('chip',a,()=>{picked.has(a)?picked.delete(a):picked.add(a);wear(picked.size?{kind:'artist',key:[...picked]}:{kind:'all'},picked.has(x?.t.artist)?x:null)});b.setAttribute('aria-pressed',picked.has(a));return b}));
   if(!range.short||innerWidth>760)return slide('range',T('whatToWatch'),box,chips);
   const pick=Lang.now==='ko'?ARTISTS.pick:T('addArtists')+' ›';
   const back=Lang.now==='ko'?ARTISTS.back:'‹ '+T('r12_back');
   const more=LT.button('rlArtists',pick,()=>{
     box.hidden=!box.hidden;
     chips.hidden=!box.hidden;
     more.textContent=box.hidden?back:pick;
     more.setAttribute('aria-expanded',String(box.hidden))
   });
   chips.hidden=true;
   more.setAttribute('aria-expanded','false');
   slide('range',T('whatToWatch'),box,more,chips)
 }
 const clearReelFail=()=>{const b=$('rlFail');if(b)b.hidden=true};
 function reelFail(to){
  clearReelFail();
  if(list.length){
   let b=$('rlFail');
   if(!b){b=LT.el('div');b.id='rlFail';b.style.cssText='position:absolute;z-index:3;left:10px;right:10px;top:56px;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:10px;padding:10px 14px;border-radius:16px;background:var(--sheet);box-shadow:0 8px 24px #0004;font-size:14px;font-weight:650';card.append(b)}
   b.replaceChildren(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>Reel.draw(to)));b.hidden=false;return
  }
  card.classList.add('empty');const box=$('rlDone');box.hidden=false;
  box.replaceChildren(LT.el('strong','',T('listLoadFailed')),LT.button('yes',T('loadFailedRetry'),()=>Reel.draw(to)));
 }
 const visit=()=>{const {m,t}=now();LT.go(t.shelf?'/tree?g='+t.key:'/tree?t='+t.key,{at:m.momentKey,play:true})};
 // 들어온 뒤에는 보던 순간으로 돌아와 하려던 일을 잇는다.
 const enter=(then=()=>{})=>LT.join({run:async()=>{await then();return null}});
 async function follow(owner,on){
   if(!Store.nick){enter(async()=>{follows=await account.follow(owner,true);LT.toast(T('followed'))});return}
   try{follows=await account.follow(owner,on);shut();LT.toast(on?T('followed'):T('unfollowed'));if(range.kind==='follow'&&!on){pour(now());paint()}}catch(err){if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T('pleaseTryAgain'))}
 }
 async function like(){
   if(!Store.nick){enter();return}
   const x=now(),on=!x.m.liked;try{x.m.likes=(await account.like(x.t.key,x.m.momentKey,on)).likes;x.m.liked=on;act('like',x.m.likes||'',T('heart2'),on);if(on&&!Motion.calm)$('rl_like').firstElementChild.animate([{scale:1},{scale:1.5},{scale:1}],{duration:340})}catch(err){if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T('pleaseTryAgain'))}
 }
 $('rl_play').onclick=()=>{const x=now();if(!x)return;if(film.playing())film.pause();else if(film.press());else if(film.on)film.resume();else film.play(x.clip);updatePlay()};
 $('rl_like').onclick=like;$('rl_talk').onclick=talk;$('rl_add').onclick=add;$('rl_tree').onclick=visit;$('rlWho').onclick=who;$('rlInfo').onclick=info;$('rlRange').onclick=ranges;
 $('rl_share').onclick=()=>{
   const {m,t}=now();film.pause();if(!t.shelf){Share.open(t,{at:m.momentKey});return}
   // 추천은 이미 있는 공개 주소만 보낸다. 그림은 공개 영상과 제목만 보고, 회원의 글은 담지 않는다.
   const url=location.origin+'/v51/tree?g='+t.key+'&m='+m.momentKey,items=t.moments.filter(x=>!x.out).map(x=>({id:x.id,momentKey:x.momentKey,vertical:!!x.vertical,label:''}));
   // 공유 창이 열린 동안 공식 재생기는 가린 것이 아니라 화면에서 쉰다. 닫으면 같은 재생기로 돌아온다.
   const box=$('share');page.classList.add('shelfShare');box.addEventListener('close',()=>page.classList.remove('shelfShare'),{once:true});
   void Share.link({url,name:t.name,say:T('shareSay.theirs').split('|'),draw:()=>ShareArt.draw({template:'shorts',title:t.name,items,who:LEMONS.indexOf(t.characterId),at:Math.max(0,items.findIndex(x=>x.momentKey===m.momentKey))},1200,630)});
 };
 $('rl_sound').onclick=()=>{loud=!loud;film.sound(loud);paint()};
 $('rlEnd').onclick=()=>{again=!again;paint();queue()};
 for(const [id,k] of [['rlUp','up'],['rlDown','down']])$(id).innerHTML=icon(k);
 $('rlUp').onclick=()=>step(-1);$('rlDown').onclick=()=>step(1);$('rlDown').addEventListener('pointerdown',()=>film.warm());

 // ---------- 밀기 · 굴리기 · 글쇠 ---------- (재생기 위의 손짓은 유튜브가 받는다)
 let from=null,slid=false,rolled=0;const typing=e=>!!e.target.closest?.('input,textarea');
 page.addEventListener('click',e=>{if(slid){slid=false;e.stopPropagation();e.preventDefault()}},true);
 page.addEventListener('pointerdown',e=>{slid=false;from=!e.button&&!e.target.closest('#rlPanel,#rlNote,#rlRoll,input,textarea')?[e.clientX,e.clientY,e.pointerId]:null});
 page.addEventListener('pointermove',e=>{
   if(!from||e.pointerId!==from[2])return;const dy=e.clientY-from[1];
   if(Math.abs(dy)>46&&Math.abs(dy)>Math.abs(e.clientX-from[0])*1.2){from=null;slid=true;step(dy<0?1:-1)}
 });
 page.addEventListener('pointerup',()=>from=null);page.addEventListener('pointercancel',()=>from=null);
 // 굴리기 한 번에 한 칸: 넘긴 뒤 0.6초는 쉰다. 글이 길어 안에서 굴러가는 종이 위에서는 종이가 먼저다.
 page.addEventListener('wheel',e=>{const p=e.target.closest('#rlMemo :is(p,textarea)');if(e.target.closest('#rlPanel')||p&&p.scrollHeight>p.clientHeight+1||rolls()&&e.target.closest('#rlRoll'))return;e.preventDefault();const t=performance.now();if(Math.abs(e.deltaY)>12&&t-rolled>600){rolled=t;step(Math.sign(e.deltaY))}},{passive:false});
 document.addEventListener('keydown',e=>{
   if(page.hidden||typing(e)||document.querySelector('dialog[open]')||Planting.on||Composer.on)return;
   if(e.key==='Escape'&&open){shut();return}
   const d={ArrowDown:1,ArrowRight:1,PageDown:1,ArrowUp:-1,ArrowLeft:-1,PageUp:-1}[e.key];if(!d||e.target.closest?.('#rlPanel,#rlMemo'))return;e.preventDefault();step(d)
 });
 document.addEventListener('visibilitychange',()=>{if(page.hidden)return;if(document.hidden)film.pause();else if(!Planting.on)film.resume()});
 return {
   async draw(to=null){
     const mark=++turn,keep=list.length&&!to?now():null;loud=loud&&!!navigator.userActivation?.hasBeenActive;
     clearReelFail();
     if(!list.length){card.classList.add('empty');const box=$('rlDone');if(box){box.hidden=false;box.replaceChildren(el('span','',T('loadingDots')))}}
     const query=new URLSearchParams(location.search),memo=!to&&query.has('memo')&&(!keep||range.kind!=='memo'),want=to||(memo?{kind:'memo',fromGrid:true}:!keep&&query.has('shorts')?{kind:liking().length?'taste':'all',short:true,fromGrid:true}:null);
     const own=(want||(keep?range:{})).kind==='memo';
     try{await load(own);if(own)await hearAll()}catch{if(mark===turn&&!page.hidden)reelFail(to);return}
     if(mark!==turn||page.hidden)return;
     clearReelFail();
     if(want)range=want;else if(!keep||range.kind==='memo'&&!query.has('memo'))range={kind:'all'};
     await join();if(mark!==turn||page.hidden)return;
     pour();if(keep&&!memo){const i=list.findIndex(x=>x.m.momentKey===keep.m.momentKey);if(i>=0){if(range.kind==='all'){const [x]=list.splice(i,1);list.unshift(x);at=0}else at=i}}
     const pend=typeof Safe==='object'&&typeof Safe.pending==='function'?Safe.pending():null;
     const find=pend&&(pend.kind==='moment'||pend.kind==='comment')&&pend.shareId&&pend.momentId?list.findIndex(x=>x.t.key===pend.shareId&&x.m.momentKey===pend.momentId):-1;
     show(find>=0?find:at)
   },
   drop(){++turn;Seen.cancel();side.leave();void flush();open='';panel.hidden=true;card.classList.remove('talking');film.drop()},rest(){film.pause()},get now(){return now()},get list(){return list},get film(){return film}}
}
