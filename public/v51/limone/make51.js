// #3213 내 영상으로 만들기: 놀이의 규칙과 화면은 그대로 두고 이름 · 영상 · 한마디만 채운다(확정 디자인 v7.12 의 limone/make.js).
//   걸음 넷: 영상 붙이기 → 여기 누르기 → 한마디 → 심기. 둘째 · 셋째 걸음은 담기 창에서 켜진다. 영상을 붙이고 구간을 정하는 것은 담기 창을 그대로 부른다.
//   영상 칸에는 원래 영상이 흐리게 들어 있다(ghost). 바꾸지 않은 칸은 원래 영상 그대로 담긴다('뭐야, 이 사람?'만 내가 넣은 것만).
//   만든 트리는 나만 보기로 심긴다. 심다가 실패하거나 창을 닫아도 만들던 것은 이 탭에 남는다. 새 글이 한국어에만 있어 다른 말에서는 전의 창을 쓴다.
import {Arcade,catalog,hooks} from './arcade.js';
import {boards,moments} from '/v5/limone/data.js';
import {esc,photo} from '/v5/limone/views/kit.js';
import {sheet} from '/v5/limone/shapes.js';
import {keeper,lemon} from './pals51.js';
import Guide from '/v5/limone/guide.js';
const css=await sheet('/v51/limone/make51.css'),root=document.getElementById('arcade').shadowRoot;
// 놀이판은 창마다 옷을 갈아입는다. 지금 옷 위에 이 파일의 것을 한 번만 더한다. 하던 놀이의 안내가 떠 있으면 거둔다.
export const dressed=()=>{Guide.close();if(!root.adoptedStyleSheets.includes(css))root.adoptedStyleSheets=[...root.adoptedStyleSheets,css]};
const DRAFT='lt72.make51',LEAD={cup:2},CAP={whothis:3,cup:16,past:8,kin:8,first:1,relay:6,laugh:8,binge:10,v:10},ONE=['first','stop'],PAIR=['duo','duel'];
const HINT={yeo:['byChance','search','onceMore','saved2','rewatch','inTheEnd']};
const official=id=>{const a=boards[catalog.get(id).board],k=LEAD[id]||0;return moments(k?[...a.slice(k),...a.slice(0,k)]:a)};
const quizOf=m=>m.quiz||(m.q&&m.answer>=0?{q:m.q[0]||'',right:m.opts[0][m.answer],wrong:m.opts[0][1-m.answer]}:null);
const yearOf=m=>hooks.kit.yearOf(m),yearPick=(m,attr)=>'<select class="years" aria-label="'+esc(T('year'))+'" '+attr+'><option value="">'+esc(T('year'))+'</option>'+Array.from({length:new Date().getFullYear()-1949},(_,i)=>new Date().getFullYear()-i).map(y=>'<option'+(y===yearOf(m)?' selected':'')+'>'+y+'</option>').join('')+'</select>';
const youtube=m=>(!m.kind||m.kind==='youtube')&&/^[\w-]{11}$/.test(String(m.id||''));
// 통째로 담은 것은 쿵한 자리 앞뒤로 12초
const piece=m=>{if(!m.whole&&m.end>m.start)return m;const s=Math.max(0,(m.hit||0)-4);return {...m,whole:false,start:s,hit:Math.max(s,m.hit||s),end:s+12}};
const read=()=>{try{return JSON.parse(sessionStorage.getItem(DRAFT)||'null')}catch{return null}};

// ---------- 담기 창의 걸음 넷(디자인 howsite.js): 이 창에서 연 담기 창에만 보인다 ----------
function dots(){
 const top=document.getElementById('composerTop'),g=id=>document.getElementById(id);if(!top)return()=>{};
 const ol=LT.el('ol','makeDots');for(const t of ['stepPaste','stepHere','yourLine','plant'])ol.append(LT.el('li','',T(t)));top.insertBefore(ol,g('composePlay')||g('close'));
 const paint=()=>{const at=!g('detail').hidden?2:g('inputs').dataset.has==='video'?1:0;[...ol.children].forEach((li,i)=>{li.className=i<at?'did':'';if(i===at)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current')})};
 const eye=new MutationObserver(paint);eye.observe(g('detail'),{attributes:true,attributeFilter:['hidden']});eye.observe(g('inputs'),{attributes:true,attributeFilter:['data-has']});paint();
 return ()=>{eye.disconnect();ol.remove()}
}
export function bring(got,none){const off=dots();hooks.kit.write(m=>{off();got(m)},()=>{off();none()})}

function open(id,from=null){
 const k=hooks.kit,g=catalog.get(id),{$,$$}=k;if(!k||!g)return;
 // lone: '뭐야, 이 사람?'. 누구인지 묻지 않고 순간부터 고른다. 이름은 마지막에, 적고 싶을 때만.
 const quiz=id==='v',lone=id==='whothis',first=lone?2:1,title0=id==='binge'?Arcade.name(id):id==='yeo'?T('mk.yeo',T('fave')):g.title,real=m=>!!m&&!m.ghost,full=()=>st.slots.filter(real).length,kept=()=>st.slots.filter(lone?real:Boolean);
 const st={who:'',title:'',size:8,slots:[],say:'',step:first,key:'',clientKey:''};
 const copy=(m,ghost)=>({id:m.id,start:m.start,hit:m.hit??m.start,end:m.end,note:String(m.note||'').slice(0,44),shape:m.shape||'하트',videoTitle:m.videoTitle||'',vertical:!!m.vertical,...(m.year?{year:m.year}:{}),...(quiz?{quiz:{q:'',right:'',wrong:'',...quizOf(m)}}:{}),...(ghost?{ghost:true}:{})});
 const size=()=>id==='cup'?st.size:id==='kin'||lone?3:ONE.includes(id)?1:Math.max(2,Math.min(CAP[id]||30,Math.max(st.base,full())));
 const was=read();
 if(was?.id===id&&Array.isArray(was.st?.slots))Object.assign(st,was.st);
 else st.slots=(from?.length?from:official(id)).map(m=>copy(m,true));
 st.base??=Math.min(CAP[id]||30,st.slots.length);
 const hold=()=>{try{sessionStorage.setItem(DRAFT,JSON.stringify({id,st}))}catch{}},drop=()=>{try{sessionStorage.removeItem(DRAFT)}catch{}};
 let gone=null,timer=0;
 const name=()=>lone?title0:st.title||(st.who?(id==='binge'?st.who:T(`mk.${id}`,st.who)):title0);
 const need=()=>id==='cup'?size():quiz||lone?1:Math.min(2,size()),ready=()=>kept().length>=need(),years=id==='past';
 // 편으로 하는 놀이(byHand)는 문제 · 해를 차례대로 data.quiz 에 둔다. 직접 만들기(remake.js)와 같은 모양이라 받은 사람도 그대로 한다.
 const tree=()=>{const rows=kept(),hand=!!globalThis.Packs51?.has(id),data=quiz?rows.map(m=>m.quiz):years?rows.map(m=>({y:yearOf(m)||0})):null;
  return {name:name().slice(0,40),kind:'play',skin:'play',characterId:keeper(id).key,moments:rows.map(({ghost,quiz,...m})=>({...m,memo:'',whole:false,out:false,momentKey:newKey()})),
   play:{id,name:name().slice(0,40),version:g.version,mode:'solo',turns:[],score:0,result:T('rm_made'),big:null,custom:true,made:true,...(hand?{byHand:true,from:''}:{}),who:st.who,say:st.say,...(data?{data:{quiz:data}}:{})}}};
 const touch=()=>{st.key='';st.clientKey='';hold()};
 function slot(i){
  const m=st.slots[i],hint=HINT[id]?.[i]?T(HINT[id][i]):'',h=hint||i+1;
  if(m?.ghost)return '<div class="makeSlot was"><button type="button" data-slot="'+i+'" aria-label="'+esc(LT.list(T('stepPaste'),h))+'">'+photo(m)+'</button><span>'+esc(h)+'</span></div>';
  return '<div class="makeSlot'+(m?' on':'')+'"><button type="button" data-slot="'+i+'" aria-label="'+esc(LT.list(T(m?'rm_swap':'stepPaste'),h))+'">'+(m?photo(m):'<i>+</i>')+'</button>'+(m?'<button type="button" class="cut" data-cut="'+i+'" aria-label="'+esc(LT.list(T('remove'),h))+'">×</button>'+(quiz||lone?'':'<input type="text" class="slotNote" data-note="'+i+'" maxlength="44" placeholder="'+esc(hint||T('yourLine'))+'" aria-label="'+esc(LT.list(T('yourLine'),h))+'" autocomplete="off" value="'+esc(m.note||'')+'">'):'<span>'+esc(h)+'</span>')+(m&&years?yearPick(m,'data-y="'+i+'"'):'')+'</div>'
 }
 function draw(focus=''){
  const n=size();st.slots.length=n;for(let i=0;i<n;i++)st.slots[i]??=null;
  const words=esc(name()),shown=st.who&&words.includes(esc(st.who))&&st.step>1?words.replace(esc(st.who),()=>'<button type="button" class="whoName">'+esc(st.who)+'</button>'):words;
  const last=st.step===3,rows=kept(),free=[...Array(n).keys()].find(i=>!real(st.slots[i])),f=(cls,max,label,value)=>'<input class="'+cls+'" type="text" maxlength="'+max+'" placeholder="'+esc(T(label))+'" aria-label="'+esc(T(label))+'" autocomplete="off" value="'+esc(value)+'">';
  k.pop('<div class="makeTop"><button type="button" class="makeCut" aria-label="'+esc(T('scissors'))+'" title="'+esc(T('scissors'))+'"'+(st.slots.some(real)?'':' disabled')+'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg></button><span class="friend">'+lemon(keeper(id).idx)+'</span><div><h2 id="dialogTitle" class="makeTitle'+(st.who||st.title||lone?'':' dim')+'">'+shown+'</h2><ol class="makeSteps'+(lone||quiz?'':' four')+'">'+(lone?['moments','send']:quiz?['whoIs','moments','answerStep']:['stepPaste','stepHere','yourLine','plant']).map((t,i)=>{const at=lone||quiz?st.step-first:st.step===3?3:0;return '<li'+(i===at?' aria-current="step"':i<at?' class="did"':'')+'>'+esc(T(t))+'</li>'}).join('')+'</ol></div></div><div class="makeBody">'
   +(st.step===1?f('makeWho',16,id==='binge'?'workTitle':'whoIs',st.who)+(id==='binge'?'<div class="bingeTags">'+['drama','movie','study','work','fancam'].map(t=>'<button type="button" class="chip" data-btag="'+t+'">#'+esc(T(`btag.${t}`))+'</button>').join('')+'<button type="button" class="chip" data-btag="">+ '+esc(T('addMyOwn'))+'</button></div>':'')
   :st.step===2?(id==='cup'?'<div class="makeSizes">'+[4,8,16].map(v=>'<button type="button" class="chip" data-size="'+v+'" aria-pressed="'+(v===n)+'">'+esc(T('roundOf',v))+'</button>').join('')+'</div>':'')+'<div class="makeSlots" style="--n:'+Math.min(n,n>8?8:n>6?4:n)+'">'+Array.from({length:n},(_,i)=>slot(i)).join('')+'</div><div class="makeOwn"><b>'+esc(T('momentsISaved'))+'</b><div><button type="button" class="pasteLink" data-paste'+(free===undefined?' disabled':'')+'><i>+</i>'+esc(T('pasteLink'))+'</button>'+own().map((m,i)=>'<button type="button" data-own="'+i+'" aria-label="'+esc(m.note||m.videoTitle||T('oneMoment'))+'">'+photo(m)+'</button>').join('')+'</div></div>'
   :quiz?'<div class="quizRows">'+rows.map((m,i)=>'<div class="quizRow">'+photo(m)+[['q','question',60],['right','rightAnswer',24],['wrong','otherChoice',24]].map(([q,t,max])=>'<input type="text" data-quiz="'+q+'" data-i="'+i+'" maxlength="'+max+'" placeholder="'+esc(T(t))+'" aria-label="'+esc(LT.list(T(t),i+1))+'" autocomplete="off" value="'+esc(m.quiz[q]||'')+'">').join('')+'</div>').join('')+'</div>'
   :'<div class="makeView">'+rows.slice(0,5).map(m=>photo(m)).join('')+'</div>'+(lone?f('makeSay',44,'yourLine',st.say)+f('makeEnd',16,'name',st.who):f('makeName',40,'titleWords',name())))
   +'</div><p class="makeWarn" role="status"></p><div class="answers">'+(gone?'<button type="button" class="undo">'+esc(T('undo'))+'</button>':'')+(st.step>first?'<button type="button" data-go="-1">'+esc(T('goBack'))+'</button>':'')+(last?'<button type="button" class="try">'+esc(T('tryIt'))+'</button>':'')
   // 고르는 걸음의 [다음]에는 채운 수가 늘 보인다(흐릴 때 왜 못 넘어가는지 보인다).
   +'<button type="button" class="main" data-go="1">'+(last?esc(T(quiz?'share':lone?'send':'saveToMyTree')):st.step===2?'<span class="filled">'+full()+' / '+(lone?need():n)+'</span>'+esc(T('next2')):esc(T('next2')))+'</button></div>','makery plain712');
  dressed();
  const next=$('[data-go="1"]'),good=m=>m.quiz.q&&m.quiz.right&&m.quiz.wrong&&m.quiz.right!==m.quiz.wrong,can=()=>{next.disabled=st.step===1?!st.who:st.step===2?!ready():quiz&&!rows.every(good);const t=$('.try');if(t)t.disabled=next.disabled};can();
  $$('[data-go]').forEach(b=>b.onclick=()=>{
   const d=+b.dataset.go;if(d>0&&last)return void build(b);
   if(d>0&&st.step===2&&years){const none=$$('[data-y]').find(s=>!s.value);if(none){none.focus();$('.makeWarn').textContent=T('pickAYear');return}}
   st.step+=d;gone=null;hold();draw()
  });
  const who=$('.makeWho'),title=$('.makeName'),say=$('.makeSay'),end=$('.makeEnd');
  $$('[data-btag]').forEach(c=>c.onclick=()=>{who.value=c.dataset.btag?T('bingeOf',T(`btag.${c.dataset.btag}`)):'';who.dispatchEvent(new Event('input'));who.focus()});
  if(say)say.oninput=()=>{st.say=say.value.trim();touch()};if(end)end.oninput=()=>{st.who=end.value.trim();touch()};
  if(who)who.oninput=()=>{st.who=who.value.trim();touch();$('.makeTitle').textContent=name();$('.makeTitle').classList.toggle('dim',!st.who);can()};
  if(title)title.oninput=()=>{const v=title.value.trim();st.title='';st.title=v===name()?'':v;$('.makeTitle').textContent=name();touch()};
  for(const e of [who,title])if(e)e.onkeydown=x=>{if(x.key==='Enter'&&!x.isComposing&&!next.disabled)next.click()};
  if($('.whoName'))$('.whoName').onclick=()=>{st.step=1;draw()};
  if($('.try'))$('.try').onclick=()=>{hold();Arcade.open(id,{own:tree()})};
  if($('.undo'))$('.undo').onclick=()=>{const {i,m}=gone;gone=null;clearTimeout(timer);st.slots[i]=m;touch();draw('[data-slot="'+i+'"]')};
  // 가위: 내가 넣은 영상만 고친다. 만드는 중인 칸에만 들어가고 내 트리의 원래 순간은 그대로다
  $('.makeCut').onclick=()=>{
   const at=[...st.slots.keys()].filter(i=>real(st.slots[i]));if(!at.length)return;clearTimeout(timer);gone=null;
   Cut51.open({name:name(),moments:at.map(i=>st.slots[i]),at:0,
    save(list){list.forEach((x,j)=>{if(x)st.slots[at[j]]={...st.slots[at[j]],...x.patch,note:x.patch.note.slice(0,44)}});touch();return at.map(i=>st.slots[i])},
    shut(){if($('.makeTop'))draw('.makeCut')}})
  };
  $$('[data-y]').forEach(s=>s.onchange=()=>{const m=st.slots[+s.dataset.y];m.year=+s.value||undefined;$('.makeWarn').textContent='';touch()});
  $$('[data-note]').forEach(s=>s.oninput=()=>{st.slots[+s.dataset.note].note=s.value.trim();touch()});
  $$('[data-quiz]').forEach(s=>s.oninput=()=>{rows[+s.dataset.i].quiz[s.dataset.quiz]=s.value.trim();touch();can()});
  $$('[data-size]').forEach(b=>b.onclick=()=>{const v=+b.dataset.size,more=official(id);while(st.slots.length<v)st.slots.push(more[st.slots.length]?copy(more[st.slots.length],true):null);st.size=v;touch();draw('[data-size="'+v+'"]')});
  const ask=i=>bring(m=>{if(fill(i,m))draw('[data-slot="'+i+'"]');else{draw('[data-slot="'+i+'"]');$('.makeWarn').textContent=T('rm_onlyYoutube')}},()=>draw('[data-slot="'+i+'"]'));
  $$('[data-slot]').forEach(b=>b.onclick=()=>ask(+b.dataset.slot));
  // [링크 붙이기]와 내가 담은 순간은 앞에서부터 빈 칸(흐린 칸)을 채운다.
  if($('[data-paste]'))$('[data-paste]').onclick=()=>ask(free);
  $$('[data-own]').forEach(b=>b.onclick=()=>{if(free===undefined)return;fill(free,own()[+b.dataset.own]);draw('[data-own="'+b.dataset.own+'"]')});
  $$('[data-cut]').forEach(b=>b.onclick=()=>{
   const i=+b.dataset.cut;gone={i,m:st.slots[i]};st.slots[i]=null;touch();draw('.undo');
   clearTimeout(timer);timer=setTimeout(()=>{gone=null;const u=$('.undo');if(u&&u.matches(':focus'))$('[data-slot="'+i+'"]')?.focus();u?.remove()},5000)
  });
  // 끌어서 순서: 채워진 칸끼리 자리를 바꾼다.
  const grid=$('.makeSlots');if(grid&&full()>1)sortable(grid,{kids:'.makeSlot.on',skip:'.cut,input,select',done(a,b){
   if(a!==b){const at=[...st.slots.keys()].filter(i=>real(st.slots[i])),list=at.map(i=>st.slots[i]),[m]=list.splice(a,1);list.splice(b,0,m);at.forEach((p,i)=>st.slots[p]=list[i]);touch()}draw()}});
  const to=focus&&$(focus);if(to&&!to.disabled)to.focus({preventScroll:true});else if(who){who.focus();who.select()}else(next.disabled?$('#panel'):next).focus({preventScroll:true})
 }
 function fill(i,m){
  if(!youtube(m))return false;let x=piece(m);const year=yearOf(x);if(lone)x=hooks.kit.brief(x);
  st.slots[i]={...copy(x,false),...(quiz?{quiz:{q:'',right:'',wrong:''}}:{}),...(years&&year?{year}:{})};touch();return true
 }
 let mine=null;const own=()=>mine??=Store.trees.filter(t=>!t.play).flatMap(t=>t.moments).filter(m=>!m.out&&youtube(m)).slice(0,60);
 // 심기: 트리는 나만 보기로 생긴다. 기록만 실패했으면 트리를 또 만들지 않는다. 문제를 낸 것은 심은 뒤 공유 창이 열린다(누르기 전에는 공개되지 않는다).
 async function build(b){
  hold();
  if(!Store.nick){if(await LT.ask(T('mk_joinSay'),{title:T('rm_joinTitle'),okLabel:T('logIn'),cancelLabel:T('cancel')})){const path='/door?make='+id;hooks.kit.shut();LT.join({next:path,run:async()=>({path})})}return}
  const try_=$('.try');b.disabled=try_.disabled=true;$('.makeWarn').textContent=T('mk_saving');
  try{
   const t=tree(),p=t.play;st.key||=(await account.save(t)).key;st.clientKey||='made-'+st.key.slice(0,50);hold();const key=st.key;
   // 러비톡은 방에서 하는 놀이라 서버에 혼자 한 판의 기록 자리가 없다. 트리만 심는다.
   if(id!=='talk')await account.savePlayFull({clientKey:st.clientKey,treeId:key,game:id,version:p.version,mode:'solo',result:p.result,custom:true,made:true,sourceKind:'made',visibility:'link',who:st.who,say:st.say,...(p.data?{data:p.data}:{})});
   await Store.load();drop();hooks.kit.shut();LT.swap('/tree?t='+key);LT.toast(T('treeMade1'));
   if(quiz||lone){for(let i=0;i<60&&TreePage.tree?.key!==key;i++)await new Promise(r=>setTimeout(r,100));if(TreePage.tree?.key===key)void Share.open(TreePage.tree)}
  }catch(e){if(b.isConnected){b.disabled=try_.disabled=false;$('.makeWarn').textContent=T('mk_saveFail')}hooks.kit.sanctionErr(e)}
 }
 draw()
}
hooks.make=(id,from=null)=>{if(Lang.now!=='ko'||!catalog.has(id)||PAIR.includes(id))return false;open(id,from);return true};
// 로그인하고 돌아왔을 때: 이 탭에 둔 것을 다시 연다
const back=new URLSearchParams(location.search).get('make');
if(back&&/\/door$/.test(location.pathname)&&read()?.id===back)void Store.ready().then(()=>{history.replaceState(history.state,'',location.pathname);Arcade.make(back)});
