'use strict';
// #3063 M2: /v51/reel — 넘겨 보는 화면. 5 의 reel.js 를 갈라 쓴다.
// 크기 · 자리 · 단추는 확정 디자인 v7.12 의 reel.js · film.css 그대로다(#3213, reel51.css). /v51/moments 카드 목록에서 고른 차례(keys·first)만 이어서 본다. 예시·공개 자료 규칙(#2840·#3021)과 담기·댓글·마음은 5 와 같다.
// 움직임은 4.1 사이트의 쇼츠를 따랐다: 끝나면 저절로 다음, 막힌 영상은 건너뜀, 끝 값이 없으면 30초, 위아래로 밀거나 글쇠로 다음.
const Reel=(()=>{
 Object.assign(iconPaths,{
  leaf:'<path d="M12 21v-9M12 14C6 14 4 10 4 5c5 0 8 3 8 9ZM12 11c0-5 3-7 8-7 0 5-3 8-8 8"/>',share:'<path d="M12 15V4m0 0L8 8m4-4 4 4M5 13v6h14v-6"/>',more:'<path d="M12 5v14M5 12h14"/>',
  play:'<path d="M8 5v14l11-7Z" fill="currentColor" stroke="none"/>',pause:'<path d="M7 5h3v14H7Zm7 0h3v14h-3Z" fill="currentColor" stroke="none"/>',
  loud:'<path d="M4 10v4h4l5 4V6L8 10ZM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11"/>',hush:'<path d="M4 10v4h4l5 4V6L8 10ZM17 9.500l5 5m0-5-5 5"/>',up:'<path d="M6 15l6-6 6 6"/>',down:'<path d="M6 9l6 6 6-6"/>',out:'<path d="M9 5h10v10M19 5 6 18"/>'
 });
 const names=[T('remi'),T('rosie'),T('luna'),T('pangi'),T('lime'),T('moni'),T('tori')],page=$('reel'),card=$('rlCard'),panel=$('rlPanel');
 function updatePlay(){const b=$('rl_play');if(!b)return;const playing=film.playing();b.innerHTML=icon(playing?'pause':'play');const label=playing?T('pause'):T('play2');b.ariaLabel=b.title=label;b.removeAttribute('aria-pressed');}
 let trees=[],follows=[],all=[],list=[],real=false,at=0,range={kind:'all'},again=false,loud=true,bad=0,turn=0,open='',locked=0,guests=[];
 $('rlGrid').onclick=()=>{if(range.fromGrid&&history.state?.inside)history.back();else LT.swap('/moments')};
 const now=()=>list[at],lemonKey=t=>'lemon:'+t.characterId;
 // #3075: 재생기는 Tab 순서에서 빼고, 재생·멈춤은 우리 단추(#rl_play)로 다룬다(이전·다음 rlUp·rlDown, 닫기는 판 닫기 단추·Esc).
 const film=makePlayer($('rlSlot'),{quiet:()=>!loud,focusBack:()=>$('rl_play'),state(){updatePlay()},
   tick(t){bad=0;updatePlay();const m=now()?.clip;if(m)$('rlBar').firstElementChild.style.width=clamp((t-m.start)/(m.end-m.start),0,1)*100+'%'},
   end(){if(open==='talk'&&$('rlSay')?.value.trim()||again)film.play(now().clip);else next()},
   fail(){film.drop();const x=now();if(x)x.out=true;if(++bad<12)setTimeout(()=>{if(now()===x&&!page.hidden)step(1,true)},350)}});

 // ---------- 자료 ----------
 async function load(){
   await Safe.ready();
   if(typeof Data51==='object')await Data51.all();   // #3194: 넘겨 보기는 추천 트리 순간 전체를 쓴다 — 미리보기 세 순간으로는 모자라다
   const got=Store.nick?await account.browse():{trees:[],shelf:{},follows:[]};follows=got.follows||[];
   trees=[...SITE.trees.map((t,i)=>({...t,key:'s'+i,shelf:true,owner:lemonKey(t),person:names[LEMONS.indexOf(t.characterId)],artist:t.who,moments:t.moments.map(m=>{const n=got.shelf['s'+i+' '+m.momentKey]||[0,0,false];return {...m,comments:n[0],likes:n[1],liked:n[2]}})})),
     ...got.trees.map(t=>({...t,owner:t.who,person:t.who,artist:''}))];
   // #2840 대표 결정: 예시 트리(레몬 친구들)의 순간은 실제 공개 순간과 섞지 않는다. 공개 순간이 하나도 없을 때만 [전체]에 예시를 보인다.
   // 예시 트리·친구·가수를 골라 들어온 경우(이 트리만·사람·가수)는 고른 것을 그대로 보인다.
   real=got.trees.some(t=>t.moments.some(m=>!m.out));
   all=trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t,clip:{...m,end:m.end>m.start?m.end:m.start+30}})));
   for(let i=all.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[all[i],all[j]]=[all[j],all[i]]}
 }
 // 카드 목록 · 러비 한 사람에서 넘겨받은 순간 가운데 둘러보기 자료에 없는 것을 그 차례에 넣는다. 세로인지와 받은 수는 공개 길에서 읽고, 못 읽으면 받은 그대로 둔다.
 async function join(){
   if(range.kind!=='cat'||!guests.length)return;
   const id=x=>x.t.key+' '+x.m.momentKey,want=new Set(range.keys||[]),have=new Set(all.map(id)),more=guests.filter(x=>want.has(id(x))&&!have.has(id(x)));
   await Promise.all([...new Set(more.map(x=>x.t.key))].map(async key=>{
     const [got,stat]=await Promise.all([ServerApi.treeMoments(key,{limit:30,orientation:'all'}),ServerApi.momentStats(key)].map(p=>p.catch(()=>null))),raw=new Map((got?.items||[]).map(it=>[String(it.id),it])),by=new Map((stat?.stats||[]).map(s=>[String(s.momentId),s]));
     for(const x of more)if(x.t.key===key){const it=raw.get(x.m.momentKey),s=by.get(x.m.momentKey);if(it&&(/\/shorts\//.test(it.url||'')||/\/oar[^/]*$/.test(it.thumbnail||'')))x.m.vertical=true;if(s)Object.assign(x.m,{likes:s.hearts||0,comments:s.comments||0,liked:!!s.hearted})}
   }));
   all.push(...more.map(({m,t})=>({m,t:{...t,owner:t.who,person:t.who,artist:''},clip:{...m,end:m.end>m.start?m.end:m.start+30}})))
 }
 const isMine=x=>x.t.mine,followed=x=>follows.some(f=>f.who===x.t.owner);
 const tests={all:()=>true,follow:followed,tree:x=>x.t.key===range.key,who:x=>x.t.owner===range.key,cat:x=>range.order.has(x.t.key+' '+x.m.momentKey),artist:x=>range.key.includes(x.t.artist)&&!!x.t.artist};
 function pour(stay=null){
   if(range.kind==='cat')range.order=new Map((range.keys||[]).map((k,i)=>[k,i]));
   // #3021: 예시는 [전체]에서 실제 공개 순간이 하나도 없을 때만 보인다. 사람·팔로우 보기에는 예시를 섞지 않는다.
   list=all.filter(x=>!x.out&&Safe.shows(x.t,x.m)&&!(x.t.shelf&&(real?range.kind==='all':range.kind==='who'||range.kind==='follow'))&&tests[range.kind](x));
   if(range.kind==='tree')list.sort((a,b)=>a.t.moments.indexOf(a.m)-b.t.moments.indexOf(b.m));
   // 카드 목록에서 고른 차례(cat)·인기 차례대로. first: 누른 순간부터
   if(range.kind==='cat')list.sort((a,b)=>range.order.get(a.t.key+' '+a.m.momentKey)-range.order.get(b.t.key+' '+b.m.momentKey));
   at=Math.max(0,stay?list.indexOf(stay):range.kind==='cat'&&range.first?list.findIndex(x=>x.t.key+' '+x.m.momentKey===range.first):0)
 }
 function wear(r,stay=null){range=r;pour(stay);shut();if(stay&&list[at]===stay)paint();else show(0)}

 // ---------- 화면 ----------
 const labels=()=>({all:T('all'),follow:T('loveesIFollow'),tree:T('thisTreeOnly'),who:range.label,cat:range.label,artist:range.key?.length===1?range.key[0]:T('artistMore',range.key?.length)})[range.kind];
 const act=(k,text,label,on=false)=>{const b=$('rl_'+k);b.innerHTML=icon({like:'heart',talk:'talk',add:'more',tree:'leaf',share:'share',sound:loud?'loud':'hush'}[k]);b.append(LT.el('small','',text));b.ariaLabel=b.title=label;b.setAttribute('aria-pressed',on)};
 // 트리 주인의 얼굴: 추천 트리는 그 친구, 러비는 고른 캐릭터나 이름 첫 글자(#3213). 별명이 없으면 자리를 비운다.
 function paintFace(t,pick){
   const f=pick||!t.who?Object.assign(LT.el('img'),{alt:'',hidden:!pick}):Lovee.avatar(t.who);if(pick)f.src=LT.lemon(t.characterId);
   f.id='rlFace';$('rlFace').replaceWith(f)
 }
 function paint(){
   const x=now();$('rlEnd').textContent=T('afterX',{x:again?T('repeat'):T('next2')});$('rlRange').textContent=labels();$('rlDone').hidden=!!x;card.classList.toggle('empty',!x);
   if(!x){film.drop();done();return}
   const {m,t}=x,line=LT.line(m);
   card.classList.toggle('tall',!!m.vertical);const wash=m.kind&&m.kind!=='youtube'?(m.kind==='photo'?String(m.url||''):(m.kind==='video'?String(m.poster||''):String(m.poster||''))):('https://i.ytimg.com/vi/'+m.id+'/mqdefault.jpg');page.style.setProperty('--wash',wash&&(/^https?:\/\//i.test(wash)||wash.startsWith('/api/media/'))?'url("'+wash.replace(/"/g,'%22')+'")':'none');
   // #3021: 대문의 예시 트리(레몬 친구)는 실제 회원이 아니다 — 사람 이름 자리에 '러브트리 추천' 표시를 단다.
   const pick=!!t.shelf;card.classList.toggle('example',pick);card.dataset.example=pick?'1':'';
   paintFace(t,pick);$('rlPerson').textContent=pick?T('lovetreePick'):t.person;$('rlTree').textContent=t.name;$('rlLine').textContent=line===t.name?'':line;
   act('like',m.likes||'',T('heart2'),m.liked);act('talk',m.comments||'',T('comment'),open==='talk');act('add','',T('save'),open==='add');act('tree','',T('trees'));act('share','',T('share'));act('sound','',loud?T('mute'):T('soundOn'));
   $('rl_safe')?.remove();const dots=Safe.spot(t,m,gone,back(x));if(dots){dots.id='rl_safe';$('rlWho').after(dots)}
   $('rlUp').disabled=at===0;updatePlay()
 }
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
   at=i;shut();paint();const x=now();if(!x)return;
   if(way&&!reduced())for(const n of [$('rlStage'),$('rlFoot')])n.animate([{transform:'translateY('+way*46+'%)',opacity:0},{transform:'none',opacity:1}],{duration:340,easing:'cubic-bezier(.2,.8,.2,1)'});
   film.play(x.clip);const near=list[at+1];if(near)LT.pic(new Image(),near.m)
 }
 function step(d,skip=false){
   if(!skip&&performance.now()<locked)return;locked=performance.now()+420;
   // 자동 넘김 뒤에 끝난 신고도 반영하되, 보던 순간과 열린 댓글판은 그대로 둔다.
   const x=now();
   if(!x||Safe.shows(x.t,x.m)){
     list=list.filter(y=>Safe.shows(y.t,y.m));at=x?list.indexOf(x):list.length;
     $('rlUp').disabled=at===0
   }
   if(skip&&now()?.out){const i=at;list.splice(i,1);if(i<list.length)show(i,1);else finish();return}
   if(at+d<0)return;
   if(at+d<list.length)show(at+d,d);else finish()
 }
 const next=()=>step(1,true);
 // 끝까지 봤다: 전체는 다시 섞어 이어 가고, 좁혀 본 것은 손 흔드는 친구가 알려 준다.
 function finish(){
   if(range.kind==='all'&&list.length){show(0,1);return}
   at=list.length;paint()
 }
 function done(){
   const box=$('rlDone'),follow=range.kind==='follow',img=LT.el('img');img.src=LT.lemon('wave');img.alt='';
   box.replaceChildren(img,LT.el('strong','',follow&&!follows.length?T('youDontFollowAnyLovees'):follow?T('youveSeenAllTheirMoments'):T('youveSeenItAll')),LT.button('yes',T('seeAll'),()=>wear({kind:'all'})));
   if(list.length)box.append(LT.button('plain',T('fromTheStart2'),()=>show(0)))
 }

 // ---------- 아래에서 올라오는 판: 영상은 가리지 않고 계속 보인다 ----------
 function shut(){open='';panel.hidden=true;card.classList.remove('talking');paintActs()}
 const paintActs=()=>{for(const k of ['talk','add'])$('rl_'+k).setAttribute('aria-pressed',open===k)};
 function slide(kind,title,...nodes){
   if(open===kind){shut();return false}
   open=kind;const head=LT.el('header');head.append(LT.el('h3','',title),LT.button('plain',T('close'),shut));panel.replaceChildren(head,...nodes);
   card.classList.add('talking');panel.hidden=false;fit();paintActs();
   if(!reduced())panel.animate([{transform:'translateY(100%)'},{transform:'none'}],{duration:280,easing:'cubic-bezier(.2,.8,.2,1)'});return true
 }
 // 낮은 가로 화면에서는 판이 영상 옆 칸을 다 쓴다(calm.css).
 const side=matchMedia('(max-height:600px) and (orientation:landscape) and (min-width:560px)');
 function fit(){if(!panel.hidden)panel.style.height=side.matches?'':Math.max(0,card.getBoundingClientRect().bottom-$('rlStage').getBoundingClientRect().bottom-10)+'px'}      // 영상 칸 아래까지만 올라온다
 addEventListener('resize',fit);
 const row=(text,f,small='',cls='')=>{const b=LT.button('row '+cls,'',f);b.append(LT.el('b','',text));if(small)b.append(LT.el('small','',small));return b};
 async function talk(){
   const x=now(),ul=LT.el('ul','talks'),form=LT.el('form','line2'),input=LT.el('input');
   input.id='rlSay';input.maxLength=1000;input.placeholder=T('comment');input.ariaLabel=T('comment');input.autocomplete='off';input.readOnly=!Store.nick;input.onclick=()=>{if(!Store.nick)enter()};
   form.append(input,LT.el('button','yes small',T('post2')));if(!slide('talk',T('comment'),ul,form))return;
   let rows=[],rev=typeof Safe==='object'?Safe.rev:0;
   const expanded=new Set();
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
     return tops.slice().reverse().map(parent=>({parent,replies:byParent.get(parent.id)||[]}))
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
         rows.push({...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:parent.id,deleted:false,who:got?.who||Store.nick,text:got?.text||text,mine:true,edited:false,canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||'',authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,shareId:x.t.key,momentId:x.m.momentKey});
         draw();
       }catch(err0){submit.disabled=false;if(!['member_write_restricted','account_suspended'].includes(String(err0?.code||''))){const said=T(String(err0?.message)==='503'?'saveUnsure':'pleaseTryAgain');noteOf(box,said);LT.toast(said)}}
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
     box.append(head,LT.el('p','',r.text));li.append(talkFace(r),box);
     const acts=LT.el('div','talkActs');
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
     if(!nodes.length)nodes.push(LT.el('li','nothing',T('noCommentsYet')));
     ul.replaceChildren(...nodes);
     x.m.comments=visible.length;if(now()===x)act('talk',visible.length||'',T('comment'),open==='talk')
   }
   form.onsubmit=async e=>{
     e.preventDefault();if(!Store.nick){enter();return}
     const text=input.value.trim();if(!text)return;
     try{
       const got=await account.comment(x.t.key,x.m.momentKey,text);
       if(input.value.trim()===text)input.value='';
       rows.push({...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:'',deleted:false,who:got?.who||Store.nick,text:got?.text||text,mine:true,edited:false,canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||'',authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,shareId:x.t.key,momentId:x.m.momentKey});
       draw();
     }catch(err){if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T(String(err?.message)==='503'?'saveUnsure':'pleaseTryAgain'))}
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
   const x=now(),{t}=x,on=followed(x),list2=LT.el('div','rows');
   list2.append(row(T('visitThisTree'),visit),row(T('onlyThisTree'),()=>wear({kind:'tree',key:t.key},x)),row(T('onlyThisPerson'),()=>wear({kind:'who',key:t.owner,label:t.person},x)));
   // #3021: 예시 트리의 레몬 친구는 실제 회원이 아니므로 팔로우 단추를 두지 않는다.
   if(!isMine(x)&&!t.shelf)list2.append(row(on?T('following'):T('followThisPerson'),()=>follow(t.owner,!on),'',on?'on':'bright'));
   slide('who',t.shelf?T('lovetreePick'):t.person,list2)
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
   const x=now(),box=LT.el('div','rows'),chips=LT.el('div','chips'),picked=new Set(range.kind==='artist'?range.key:[]);
   const mark=(b,on)=>{if(on)b.classList.add('on');return b};
   box.append(mark(row(T('all'),()=>wear({kind:'all'},x)),range.kind==='all'),mark(row(T('loveesIFollow'),()=>wear({kind:'follow'})),range.kind==='follow'));
   if(x)box.append(mark(row(T('thisTreeOnly'),()=>wear({kind:'tree',key:x.t.key},x),x.t.name),range.kind==='tree'));
   const artists=[...new Set(trees.map(t=>t.artist).filter(Boolean))];
   chips.append(LT.el('small','',T('addArtists')),...artists.map(a=>{const b=LT.button('chip',a,()=>{picked.has(a)?picked.delete(a):picked.add(a);wear(picked.size?{kind:'artist',key:[...picked]}:{kind:'all'},picked.has(x?.t.artist)?x:null)});b.setAttribute('aria-pressed',picked.has(a));return b}));
   slide('range',T('whatToWatch'),box,chips)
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
   const x=now(),on=!x.m.liked;try{x.m.likes=(await account.like(x.t.key,x.m.momentKey,on)).likes;x.m.liked=on;act('like',x.m.likes||'',T('heart2'),on);if(on)$('rl_like').firstElementChild.animate([{scale:1},{scale:1.5},{scale:1}],{duration:340})}catch(err){if(!['member_write_restricted','account_suspended'].includes(String(err?.code||'')))LT.toast(T('pleaseTryAgain'))}
 }
 $('rl_play').onclick=()=>{const x=now();if(!x)return;if(film.playing())film.pause();else if(film.press());else if(film.on)film.resume();else film.play(x.clip);updatePlay()};
 $('rl_like').onclick=like;$('rl_talk').onclick=talk;$('rl_add').onclick=add;$('rl_tree').onclick=visit;$('rlWho').onclick=who;$('rlInfo').onclick=info;$('rlRange').onclick=ranges;
 $('rl_share').onclick=()=>{const {m,t}=now();if(!t.shelf){film.pause();Share.open(t,{at:m.momentKey});return}LT.copy(location.origin+'/v51/tree?g='+t.key+'&m='+m.momentKey)};
 $('rl_sound').onclick=()=>{loud=!loud;film.sound(loud);paint()};
 $('rlEnd').onclick=()=>{again=!again;paint()};
 for(const [id,k] of [['rlUp','up'],['rlDown','down']])$(id).innerHTML=icon(k);
 $('rlUp').onclick=()=>step(-1);$('rlDown').onclick=()=>step(1);

 // ---------- 밀기 · 굴리기 · 글쇠 ---------- (재생기 위의 손짓은 유튜브가 받는다)
 let from=null,slid=false;
 page.addEventListener('click',e=>{if(slid){slid=false;e.stopPropagation();e.preventDefault()}},true);
 page.addEventListener('pointerdown',e=>{slid=false;from=!e.button&&!e.target.closest('#rlPanel,input')?[e.clientX,e.clientY,e.pointerId]:null});
 page.addEventListener('pointermove',e=>{
   if(!from||e.pointerId!==from[2])return;const dy=e.clientY-from[1];
   if(Math.abs(dy)>46&&Math.abs(dy)>Math.abs(e.clientX-from[0])*1.2){from=null;slid=true;step(dy<0?1:-1)}
 });
 page.addEventListener('pointerup',()=>from=null);page.addEventListener('pointercancel',()=>from=null);
 page.addEventListener('wheel',e=>{if(e.target.closest('#rlPanel'))return;e.preventDefault();if(Math.abs(e.deltaY)>12)step(Math.sign(e.deltaY))},{passive:false});
 document.addEventListener('keydown',e=>{
   if(page.hidden||e.target.closest?.('input,textarea')||document.querySelector('dialog[open]')||Planting.on||Composer.on)return;
   if(e.key==='Escape'&&open){shut();return}
   const d={ArrowDown:1,ArrowRight:1,PageDown:1,ArrowUp:-1,ArrowLeft:-1,PageUp:-1}[e.key];if(d){e.preventDefault();step(d)}
 });
 document.addEventListener('visibilitychange',()=>{if(page.hidden)return;if(document.hidden)film.pause();else if(!Planting.on)film.resume()});
 return {
   async draw(to=null){
     const mark=++turn,keep=list.length&&!to?now():null;loud=loud&&!!navigator.userActivation?.hasBeenActive;
     clearReelFail();
     if(!list.length){card.classList.add('empty');const box=$('rlDone');if(box){box.hidden=false;box.replaceChildren(LT.el('span','',T('loadingDots')))}}
     try{await load()}catch{if(mark===turn&&!page.hidden)reelFail(to);return}
     if(mark!==turn||page.hidden)return;
     clearReelFail();
     if(to)range=to;else if(!keep)range={kind:'all'};
     await join();if(mark!==turn||page.hidden)return;
     pour();if(keep){const i=list.findIndex(x=>x.m.momentKey===keep.m.momentKey);if(i>=0){if(range.kind==='all'){const [x]=list.splice(i,1);list.unshift(x);at=0}else at=i}}
     const pend=typeof Safe==='object'&&typeof Safe.pending==='function'?Safe.pending():null;
     const want=pend&&(pend.kind==='moment'||pend.kind==='comment')&&pend.shareId&&pend.momentId?list.findIndex(x=>x.t.key===pend.shareId&&x.m.momentKey===pend.momentId):-1;
     show(want>=0?want:at)
   },
   person(owner){const label=owner.startsWith('lemon:')?names[LEMONS.indexOf(owner.slice(6))]:owner;LT.go('/reel',{range:{kind:'who',key:owner,label}})},
   name:owner=>owner.startsWith('lemon:')?names[LEMONS.indexOf(owner.slice(6))]:owner,
   take(rows){guests=rows.map(({m,t})=>({m,t}))},
   drop(){++turn;open='';panel.hidden=true;card.classList.remove('talking');film.drop()},rest(){film.pause()},get on(){return !page.hidden},get now(){return now()},get list(){return list},get film(){return film}}
})();
