'use strict';
// #3115 한꺼번에 정리하기: 여러 순간을 골라 옮기기 · 복사 · 삭제, 겹친 순간 찾기, 꼬리표 이름 바꾸기와 합치기.
// 셈은 tidy-model.mjs(4.1 의 규칙), 저장은 account.tidy(작업 기록 한 번). 방금 한 일은 한 번에 되돌린다.
// 삭제는 하나씩 삭제와 같은 길(care.js): 사본을 두고 최근 삭제로 옮기며, 되돌리면 최근 삭제에서도 뺀다. 트리 삭제 · 순간 하나 고치기는 여기서 하지 않는다. 그래서 트리마다 순간 하나는 남긴다.
const Tidy=(()=>{
 const {el,button}=LT,on=()=>!!Store.nick&&ServerApi.mode()==='server';
 let lib=null,tm=null,same=null,videoKey=null,trees=[],shows=new Set(),tab='pick',job=0,busy=false,last=null,scope='';
 const picked=new Map(),opened=new Set();      // 고른 순간: '트리 순간' → {tree,id}
 const keyOf=(tree,id)=>tree+' '+id;
 async function load(){
  if(!lib){
   if(typeof loadCommentHead==='function')await loadCommentHead();      // 4.1 모듈의 화면 언어를 맞춘다
   const [a,b,c,e]=await Promise.all([import('/v51/tidy-model.mjs'),import('/v41/tag-model.mjs'),import('/v41/quick-intake.mjs'),import('/v41/same-stage.mjs')]);
   lib=a;tm=b;videoKey=e.videoKey;same=(t,m)=>c.duplicatesByTree([t],[m],[t.id]).length>0
  }
  await Store.load();await read()
 }
 async function read(){const got=await account.records();trees=got.trees;shows=new Set(got.shown);for(const [k,x] of picked)if(!trees.find(t=>t.id===x.tree)?.moments.some(m=>m.id===x.id))picked.delete(k)}
 const label=m=>m.note||m.mediaMetadata?.title||m.title||T('td_moment'),nameOf=id=>trees.find(t=>t.id===id)?.title||'';
 const face=m=>{const id=videoKey(m.url),f=el('span','tdFace');if(id){const i=LT.pic(el('img'),{id,thumb:true});i.alt='';i.loading='lazy';f.append(i)}else f.append(el('i','','↗'));return f};
 const clock=s=>Number.isInteger(s)?Math.floor(s/60)+':'+String(s%60).padStart(2,'0'):'';
 const span=m=>Number.isInteger(m.startSeconds)?clock(m.startSeconds)+(Number.isInteger(m.endSeconds)?' ~ '+clock(m.endSeconds):''):T('td_whole');

 // ---------- 창 ----------
 const box=el('dialog','sb');box.id='tdBox';box.setAttribute('aria-labelledby','tdTitle');document.body.append(box);
 box.addEventListener('close',()=>{++job;picked.clear();opened.clear();last=null;box.replaceChildren()});
 box.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
 box.addEventListener('keydown',e=>{
  if(e.key!=='Tab')return;const all=[...box.querySelectorAll('button,input,select,summary')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length),i=all.indexOf(document.activeElement);
  if(all.length&&(e.shiftKey?i<=0:i===all.length-1)){e.preventDefault();all.at(e.shiftKey?-1:0).focus()}
 });
 const say=(cls,text)=>el('p',cls,text);
 let status=null,alarm=null,body=null,foot=null,bin=null;
 function lay(){
  const h=el('header'),t=el('h2','',T('td_title')),x=button('sbIcon','',()=>{if(!busy)box.close()},T('close')),nav=el('div','tdTabs');t.id='tdTitle';t.tabIndex=-1;x.innerHTML=icon('close');h.append(t,x);
  nav.setAttribute('role','group');nav.ariaLabel=T('td_title');nav.append(...[['pick','td_tabPick'],['double','td_tabDouble'],['tag','td_tabTag']].map(([k,s])=>{const b=button('',T(s),()=>{if(busy||tab===k)return;tab=k;picked.clear();if(!last)status.replaceChildren();draw();nav.querySelectorAll('button').forEach(y=>y.setAttribute('aria-pressed',String(y===b)))});b.setAttribute('aria-pressed',String(tab===k));return b}));
  status=el('div','tdSaid');status.setAttribute('role','status');bin=button('line small tdBin',T('cr_trash'),()=>{if(!busy){box.close();void Care51.trash()}});bin.hidden=true;alarm=el('div');alarm.setAttribute('role','alert');body=el('div','sbBody');foot=el('footer','sbFoot');
  box.replaceChildren(h,nav,status,bin,alarm,body,foot);if(!box.open)box.showModal();t.focus({preventScroll:true})
 }
 const trouble=(text,again)=>{const d=el('div','sbTrouble');d.append(say('',text));if(again)d.append(button('line',T('loadFailedRetry'),again));alarm.replaceChildren(d)};
 async function open(tree=''){
  if(!on()){LT.login();return}
  LT.quiet?.();const mark=++job;tab='pick';picked.clear();opened.clear();last=null;scope='';lay();const w=say('sbSoft',T('loadingDots'));body.replaceChildren(w);
  try{await load()}catch{if(mark===job){body.replaceChildren();trouble(T('td_loadFail'),()=>void open(tree))}return}
  if(mark!==job)return;opened.add(trees.some(t=>t.id===tree)?tree:trees[0]?.id);draw()
 }
 function draw(){alarm.replaceChildren();foot.replaceChildren();if(!trees.length){body.replaceChildren(say('sbSoft',T('sb_noTree')));return}({pick:drawPick,double:drawDouble,tag:drawTag})[tab]();body.scrollTop=0}

 // ---------- 하고 나서 알리기 ----------
 const reasons=o=>[o.gone&&T('td_gone',o.gone),o.last&&T('td_last',o.last),o.same&&T('td_same',o.same),o.full&&T('td_full',o.full)].filter(Boolean);
 function tell(lines,undo){
  status.replaceChildren(...lines.map((s,i)=>say(i?'sbSoft':'sbCount',s)));
  if(undo)status.append(button('line',T('td_undo'),()=>void back()));bin.hidden=!undo||last?.mode!=='cut';status.scrollIntoView({block:'nearest'})
 }
 // 한 번의 일. 실패하면 고른 것을 그대로 두고, 끝나면 몇 개가 됐는지와 안 된 까닭을 적는다.
 async function act(run,title,items=null){
  if(busy)return false;busy=true;const mark=job;alarm.replaceChildren();box.classList.add('busy');box.querySelectorAll('.sbFoot button').forEach(b=>{b.disabled=true});status.replaceChildren(say('sbSoft',T('td_working')));
  try{
   if(items&&!await Care51.beforeAll(items)){if(mark===job){status.replaceChildren();busy=false;draw()}return false}
   const out=await account.tidy(run),n=out.done.length;if(items)Care51.gone(...out.done.map(x=>x.id));
   if(out.record)last={record:out.record,rows:out.rows,mode:out.mode};
   try{await Store.load();await read()}catch{}
   await shown();if(mark!==job)return true;
   picked.clear();busy=false;draw();
   tell([n===out.wanted?title(n):T('td_some',{a:out.wanted,n})+' '+(n?title(n):T('td_nothing')),...reasons(out),...(out.hidden?[T(out.mode==='copy'?'td_memoLeft':'td_memoParked',out.hidden)]:[]),...(out.unsent?[T('td_unsent',out.unsent)]:[])],!!out.record);return true
  }catch(e){if(mark===job){status.replaceChildren();busy=false;draw();trouble(why(e))}return false}
  finally{busy=false;box.classList.remove('busy')}
 }
 const why=e=>e?.code==='memo_park_full'?T('td_parkFull'):e?.code==='tidy_target'?T('td_noTarget'):String(e?.status??e?.message)==='401'?T('pleaseLogInAgain'):e?.status===503&&!e.code?T('td_unsure'):T('td_fail');
 async function back(){
  if(busy||!last)return;busy=true;const mark=job,was=last;status.replaceChildren(say('sbSoft',T('td_working')));alarm.replaceChildren();
  try{
   const out=await account.tidy((d,s)=>lib.undo(d,s,was.record),was);last=null;try{await Store.load()}catch{}
   const state=out.done.length?await Care51.undoneMany(was.mode,out.done,out.exact):'ok',more=state==='ok'?[]:[Care51.after(state)];try{await read()}catch{}await shown();
   if(mark!==job)return;busy=false;draw();tell(out.left?[T('td_undoSome',{n:out.done.length,left:out.left}),T('td_undoWhy'),...more]:[T('td_undone',out.done.length),...more,...(out.unsent?[T('td_unsent',out.unsent)]:[])],false)
  }catch(e){if(mark===job){busy=false;tell([T('td_undoFail')],true);trouble(why(e))}}finally{busy=false}
 }
 // 뒤에 열린 화면도 새 기록으로 다시 그린다.
 async function shown(){try{if(TreePage.tree?.mine&&TreePage.tree.key){if(Store.trees.some(t=>t.key===TreePage.tree.key))await TreePage.refresh();else LT.swap('/space')}else if(!$('space').hidden)Space.draw()}catch{}}

 // ---------- 1. 순간 고르기 ----------
 function drawPick(){
  const count=say('sbCount',''),acts=['td_move','td_copy','td_cut'].map((k,i)=>button(i?'line':'yes',T(k),()=>i===2?void remove([...picked.values()]):goal(i?'copy':'move')));acts[2].classList.add('sbDel');
  const paint=()=>{count.textContent=picked.size?T('td_picked',picked.size):T('td_pickSome');acts.forEach(b=>{b.disabled=!picked.size})};
  const groups=trees.map(t=>{
   const d=el('details','tdTree'),s=el('summary'),mark=el('small'),grid=el('div','tdGrid'),nodes=new Map();s.append(el('b','',t.title),mark);d.append(s,grid);
   const tell=()=>{const n=t.moments.filter(m=>picked.has(keyOf(t.id,m.id))).length;mark.textContent=T('momentsN',t.moments.length)+(n?' · '+T('td_picked',n):'')};
   const set=(m,yes)=>{const k=keyOf(t.id,m.id);yes?picked.set(k,{tree:t.id,id:m.id}):picked.delete(k);nodes.get(m.id)?.setAttribute('aria-pressed',String(yes))};
   const fill=()=>{
    if(grid.firstChild)return;
    const all=button('line small tdAll',T('td_all'),()=>{const yes=t.moments.some(m=>!picked.has(keyOf(t.id,m.id)));t.moments.forEach(m=>set(m,yes));tell();paint()});
    grid.append(all,...t.moments.map(m=>{const b=button('tdPick','',()=>{set(m,!picked.has(keyOf(t.id,m.id)));tell();paint()},label(m));b.append(face(m),el('span','',label(m)));b.setAttribute('aria-pressed',String(picked.has(keyOf(t.id,m.id))));nodes.set(m.id,b);return b}))
   };
   d.addEventListener('toggle',()=>{if(d.open){opened.add(t.id);fill()}else opened.delete(t.id)});if(opened.has(t.id)){d.open=true;fill()}tell();return d
  });
  body.replaceChildren(say('sbSoft',T('td_lead')),count,...groups);foot.replaceChildren(...acts);paint()
 }
 // 어디로: 있는 트리나 새 트리
 function goal(mode){
  const items=[...picked.values()],from=new Set(items.map(x=>x.tree)),n=items.length,name=el('input','tdName'),skip=el('input'),skipBox=el('label','tdSkip'),rows=el('div','tdGoals');skip.type='checkbox';skip.checked=true;skipBox.append(skip,el('span','',T('td_skipSame')));
  name.maxLength=60;name.placeholder=T('td_newTree');name.setAttribute('aria-label',T('td_newTree'));
  const run=to=>void act((d,s)=>lib.place(d,s,{mode,items,to,isSame:skip.checked?same:undefined}),k=>T(mode==='move'?'td_moved':'td_copied',{n:k,x:to.name||nameOf(to.id)}));
  // 모든 순간이 이미 그 트리의 것이면 고를 수 없다. 공개한 트리는 남이 볼 수 있다고 적는다.
  rows.append(...trees.filter(t=>!(from.size===1&&from.has(t.id))).map(t=>{const b=button('tdGoal','',()=>run({id:t.id}));b.append(el('b','',t.title),el('small','',T('momentsN',t.moments.length)+(shows.has(t.id)?' · '+T('td_open'):'')));return b}));
  const make=button('line',T('td_make'),()=>{const v=name.value.replace(/\s+/g,' ').trim();if(v)run({id:crypto.randomUUID?.()||newKey()+newKey(),name:v})});make.disabled=true;name.oninput=()=>{make.disabled=!name.value.trim()};
  const line=el('div','tdNew');line.append(name,make);
  alarm.replaceChildren();status.replaceChildren();body.replaceChildren(say('sbLead',T(mode==='move'?'td_whereMove':'td_whereCopy',n)),skipBox,line,rows);body.scrollTop=0;foot.replaceChildren(button('line',T('goBack'),()=>draw()));(body.querySelector('.tdGoal')||name).focus({preventScroll:true})
 }
 async function remove(items){
  if(!items.length||busy)return;if(!await LT.ask(T('td_cutAsk',items.length),{title:T('td_cut'),okLabel:T('td_cut'),cancelLabel:T('cancel')}))return;
  await act((d,s)=>lib.cut(d,s,items),n=>T('td_cutDone',n),items)
 }
 // ---------- 2. 겹친 순간 ----------
 function drawDouble(){
  const groups=lib.doubles(trees,videoKey),count=say('sbCount',''),del=button('yes',T('td_cutPicked'),()=>void remove([...picked.values()]));
  const paint=()=>{count.textContent=picked.size?T('td_picked',picked.size):T('td_doubles',groups.length);del.disabled=!picked.size};
  // 묶음의 순간을 모두 고를 수는 없다: 하나는 남긴다.
  const list=groups.map(g=>{const s=el('section','tdGroup'),nodes=[],sync=()=>nodes.forEach(([b,k])=>{b.disabled=!picked.has(k)&&nodes.filter(([,x])=>picked.has(x)).length>=nodes.length-1});
   s.append(el('b','',T(g.exact?'td_exact':'td_sameVideo',g.rows.length)),...g.rows.map(r=>{const k=keyOf(r.tree,r.id),b=button('tdRow','',()=>{picked.has(k)?picked.delete(k):picked.set(k,{tree:r.tree,id:r.id});b.setAttribute('aria-pressed',String(picked.has(k)));sync();paint()}),w=el('span','tdWords');w.append(el('b','',label(r.m)),el('small','',LT.list(r.name,span(r.m),r.m.createdAt?new Date(r.m.createdAt).toLocaleDateString(document.documentElement.lang||undefined):'')));b.append(face(r.m),w);b.setAttribute('aria-pressed',String(picked.has(k)));nodes.push([b,k]);return b}));sync();return s});
  body.replaceChildren(say('sbSoft',T('td_doubleLead')),...(groups.length?[count,...list]:[say('sbCount',T('td_noDouble'))]));foot.replaceChildren(...(groups.length?[del]:[]));paint()
 }
 // ---------- 3. 꼬리표 ----------
 function drawTag(){
  const pick=el('select','tdName');pick.setAttribute('aria-label',T('td_where'));pick.append(...[['',T('td_everyTree')],...trees.map(t=>[t.id,t.title])].map(([v,s])=>{const o=el('option','',s);o.value=v;return o}));pick.value=trees.some(t=>t.id===scope)?scope:'';pick.onchange=()=>{scope=pick.value;draw();body.querySelector('select')?.focus()};
  const some=trees.filter(t=>!pick.value||t.id===pick.value),ids=pick.value?[pick.value]:null,groups=lib.tags(tm,some),rows=el('div','tdTags');
  rows.append(...groups.map(g=>{const b=button('tdTag','',()=>fix(g,groups,ids));b.append(el('b','',tm.chipText(g)),el('small','',T('momentsN',g.count)));b.ariaLabel=tm.chipText(g)+' · '+T('momentsN',g.count);return b}));
  body.replaceChildren(say('sbSoft',T('td_tagLead')),pick,groups.length?rows:say('sbCount',T('td_noTag')))
 }
 function fix(g,groups,ids){
  const name=el('input','tdName'),go=button('yes',T('td_rename'),async()=>{
   const v=name.value.trim(),twin=groups.find(x=>x.key!==g.key&&x.kindId===g.kindId&&x.value.toLowerCase()===v.toLowerCase());
   if(twin){await merge(twin);return}
   const check=tm.renamedMoments({moments:[]},{...g,raws:new Set()},v);if(check.error){trouble(T({long:'td_tagLong',same:'td_tagSame'}[check.error]||'td_tagEmpty'));return}
   await act((d,s)=>lib.retag(d,tm,s,{scope:ids,key:g.key,into:{value:v}}),n=>T('td_renamed',{n,x:v}))
  });
  const merge=async to=>{if(await LT.ask(T('td_mergeAsk',{a:tm.chipText(g),b:tm.chipText(to)}),{title:T('td_merge'),okLabel:T('td_merge'),cancelLabel:T('cancel')}))await act((d,s)=>lib.retag(d,tm,s,{scope:ids,key:g.key,into:{group:to}}),n=>T('td_merged',{n,x:tm.chipText(to)}))};
  name.value=g.value;name.maxLength=40;name.setAttribute('aria-label',T('td_newName'));name.oninput=()=>{go.disabled=!name.value.trim()||name.value.trim()===g.value};go.disabled=true;name.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!go.disabled)go.click()};
  const rows=el('div','tdTags'),others=groups.filter(x=>x.key!==g.key);rows.append(...others.map(x=>{const b=button('tdTag','',()=>void merge(x));b.append(el('b','',tm.chipText(x)),el('small','',T('momentsN',x.count)));return b}));
  alarm.replaceChildren();status.replaceChildren();body.replaceChildren(say('sbLead',tm.chipText(g)+' · '+T('momentsN',g.count)),name,...(others.length?[el('h3','tdHead',T('td_mergeInto')),rows]:[]));body.scrollTop=0;foot.replaceChildren(button('line',T('goBack'),()=>draw()),go);name.focus({preventScroll:true})
 }
 // 들어가는 곳: 나의 공간(space51.js). open(트리 번호) 로 부르면 그 트리를 펼친 채 열린다.
 const go=button('line small','',()=>void open());go.id='spTidy';
 return {open,go,on}
})();
