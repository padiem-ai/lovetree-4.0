'use strict';
// #3105 내 재생목록: 여러 트리의 순간을 골라 이름 붙여 이어 본다. 나만 보고, 순간은 복사하지 않고 번호만 가리킨다(playlist-model.mjs).
//   보는 화면은 트리 화면과 그 재생기 그대로다. 섞어 보는 트리(/mix)와 같은 길에 목록을 얹는다: /mix?list=번호 · /mix?feel=0~4(느낌 하나만).
//   섞기 · 반복 · 이어 보기 · 보는 순서는 트리 화면에 있는 것을 쓴다.
const Playlist=(()=>{
 const {el,button}=LT,{tints,mood,feelName}=Feel51,model=()=>import('/v51/playlist-model.mjs');
 const on=()=>!!Store.nick&&ServerApi.mode()==='server';
 let lib=null,lists=[];
 const newId=()=>'pl-'+newKey();
 const thumb=m=>{const i=LT.pic(el('img'),{...m,thumb:true});i.alt='';i.loading='lazy';return i},label=m=>LT.line(m)||m.videoTitle||T('pl_moment');
 async function read(fresh=false){lib??=await model();if(fresh)await Store.load();lists=lib.clean(await account.playlists());return lists}
 // 저장한 뒤의 목록이 화면의 목록이다. 실패하면 화면을 바꾸지 않고 까닭을 돌려준다.
 async function save(change){lib??=await model();lists=lib.clean(await account.changePlaylists(change));return lists}
 const why=e=>e?.code==='playlists_full'?T(e.kind==='lists'?'pl_fullLists':e.kind==='moments'?'pl_fullMoments':'pl_fullBytes',e.kind==='lists'?lib.LIMITS.lists:lib.LIMITS.moments):String(e?.status)==='401'||String(e?.message)==='401'?T('pleaseLogInAgain'):T('pl_saveFail');
 const sanction=e=>['member_write_restricted','account_suspended'].includes(String(e?.code||''));

 // ---------- 트리 화면에 넘기는 목록 ----------
 const base=()=>({kind:'mix',mix:true,mine:true,key:'',who:'',skin:'list',characterId:Store.me?.characterId,loose:[]});
 // 만들지 않아도 있는 목록: 느낌 하나만. 느낌을 고르지 않은 순간은 어느 목록에도 들어가지 않는다.
 const feeling=k=>[...lib.index(Store.trees).values()].filter(m=>mood(m)===k);
 async function view(next){
  if(!on())return null;
  const q=new URLSearchParams(next.split('?')[1]||'');await read();
  if(q.has('feel')){const k=/^([0-4]|-2)$/.test(q.get('feel'))?+q.get('feel'):-1,moments=k===-1?[]:feeling(k);return moments.length?{...base(),name:T('pl_only',feelName(k)),moments}:null}
  const list=lists.find(l=>l.id===q.get('list'));if(!list)return null;
  const moments=lib.resolve(list,lib.index(Store.trees));
  return moments.length?{...base(),name:list.name,list:list.id,moments,reorder:keys=>void reorder(list.id,moments.map(m=>m.momentKey),keys)}:null
 }
 const show=(query,play=true)=>{shut();LT.go('/mix?'+query,{at:0,play})};
 const viewing=()=>TreePage.tree?.list||'';
 async function reorder(id,was,keys,back=false){
  try{await save(lib.reorder(id,keys))}catch(e){if(!sanction(e))LT.toast(why(e));if(viewing()===id)await TreePage.refresh();return}
  if(viewing()===id)await TreePage.refresh();
  if(!back)LT.toast(T('orderChanged'),[T('undo'),()=>void reorder(id,keys,was,true)],3000)
 }

 // ---------- 창 ----------
 const box=el('dialog','sb');box.id='plBox';box.setAttribute('aria-labelledby','plTitle');document.body.append(box);
 let job=0,leave=null;
 box.addEventListener('close',()=>{++job;leave=null;box.replaceChildren()});
 box.addEventListener('cancel',e=>{if(leave){e.preventDefault();void ask(leave)}});
 box.addEventListener('keydown',e=>{
  if(e.key!=='Tab')return;const all=[...box.querySelectorAll('button,input,summary')].filter(x=>!x.disabled&&x.tabIndex>=0&&x.getClientRects().length),i=all.indexOf(document.activeElement);
  if(all.length&&(e.shiftKey?i<=0:i===all.length-1)){e.preventDefault();all.at(e.shiftKey?-1:0).focus()}
 });
 const shut=()=>{leave=null;if(box.open)box.close()};
 // 고치던 것이 있으면 버릴지 묻는다.
 async function ask(then){if(!leave||await LT.ask(T('pl_discard'),{okLabel:T('pl_discardYes'),cancelLabel:T('pl_keepEditing')})){leave=null;then()}}
 function lay(title,back,body,foot=[]){
  const h=el('header'),t=el('h2','',title),b=el('div','sbBody'),f=el('footer','sbFoot'),x=button('sbIcon','',()=>void ask(shut),T('close'));
  t.id='plTitle';t.tabIndex=-1;x.innerHTML=icon('close');if(back)h.append(button('sbIcon','‹',()=>void ask(back),T('goBack')));h.append(t,x);b.append(...body);f.append(...foot);
  box.replaceChildren(h,b,...(foot.length?[f]:[]));if(!box.open)box.showModal();t.focus({preventScroll:true})
 }
 const say=(cls,text)=>el('p',cls,text);
 const trouble=(text,again)=>{const d=el('div','sbTrouble');d.setAttribute('role','alert');d.append(say('',text));if(again)d.append(button('line',T('loadFailedRetry'),again));return d};
 const wait=()=>{const p=say('sbSoft',T('loadingDots'));p.setAttribute('role','status');return p};
 // 저장하는 단추 하나: 두 번 눌려도 한 번만, 실패하면 고친 것을 그대로 두고 까닭을 적는다.
 function saver(text,change,done,spot){
  const b=button('yes',text,async()=>{
   if(b.disabled)return;const mark=job;b.disabled=true;b.textContent=T('pl_saving');spot.replaceChildren();
   try{await save(change());leave=null;if(mark===job)done()}
   catch(e){if(mark!==job)return;b.disabled=false;b.textContent=text;if(!sanction(e)){spot.replaceChildren(trouble(why(e)));spot.scrollIntoView({block:'nearest'})}}
  });return b
 }

 // 첫 화면: 느낌 하나만 · 내가 만든 목록
 async function open(){
  if(!on()){LT.login();return}
  LT.quiet?.();const mark=++job;lay(T('pl_title'),null,[wait()]);
  try{await read(true)}catch{if(mark===job)lay(T('pl_title'),null,[trouble(T('loadFailedRetry'),()=>void open())]);return}
  if(mark===job)home()
 }
 function home(note=''){
  const by=lib.index(Store.trees),feels=Feel51.FEELS.map(k=>[k,feeling(k).length]).filter(([,n])=>n),said=say('sbSaid',note);said.setAttribute('role','status');
  const auto=el('div','plFeels');auto.append(...feels.map(([k,n])=>{const b=button('plFeel','',()=>show('feel='+k)),i=el('i');i.style.background=tints[k];b.append(i,el('b','',T('pl_only',feelName(k))),el('small','',T('momentsN',n)));return b}));
  const rows=el('ul','sbList');rows.append(...lists.map(l=>{
   const ms=lib.resolve(l,by),li=el('li','plRow'),face=el('span','sbFace'),words=el('span','plWords'),acts=el('div','sbActs'),go=button('yes',T('pl_play'),()=>show('list='+encodeURIComponent(l.id)),T('pl_play')+' · '+l.name);
   if(ms[0])face.append(thumb(ms[0]));words.append(el('b','sbName',l.name),el('small','sbSoft',ms.length?T('momentsN',ms.length):T('pl_empty')));go.disabled=!ms.length;
   acts.append(go,button('line',T('pl_edit'),()=>edit(l.id),T('pl_edit')+' · '+l.name));li.append(face,words,acts);return li
  }));
  lay(T('pl_title'),null,[
   say('sbSoft',T('pl_onlyMe')),said,
   el('h3','plHead',T('pl_byFeel')),feels.length?auto:say('sbSoft',T('pl_noFeel')),
   el('h3','plHead',T('pl_mine')),lists.length?rows:say('sbSoft',T('pl_none'))
  ],[button('yes',T('pl_new'),()=>pick(null))])
 }
 // 순간 고르기: 트리마다 접어 두고, 펼칠 때 그림을 만든다.
 function pick(id){
  const list=lists.find(l=>l.id===id),had=new Set(list?.moments||[]),on=new Set(),order=[],count=say('sbCount',''),spot=el('div'),most=lib.LIMITS.moments;count.setAttribute('role','status');
  const trees=Store.trees.filter(t=>t.moments.length);
  let name=null,go=null;
  const paint=(more='')=>{count.textContent=[more,order.length?T('pl_picked',order.length):T('pl_pickSome')].filter(Boolean).join(' ');go.disabled=!order.length||name&&!name.value.trim();leave=order.length||name?.value.trim()?(id?()=>edit(id):()=>home()):null};
  const groups=trees.map((t,n)=>{
   const d=el('details','plTree'),s=el('summary'),grid=el('div','plGrid'),mark=el('small');d.append(s,grid);s.append(el('b','',t.name),mark);
   const tell=()=>{const k=t.moments.filter(m=>on.has(m.momentKey)).length;mark.textContent=T('momentsN',t.moments.length)+(k?' · '+T('pl_picked',k):'')};tell();
   const fill=()=>{if(grid.firstChild)return;grid.append(...t.moments.map((m,i)=>{
    const b=button('plPick','',()=>{
     if(on.has(m.momentKey)){on.delete(m.momentKey);order.splice(order.indexOf(m.momentKey),1)}
     else{if(had.size+order.length>=most){paint(T('pl_fullMoments',most));return}on.add(m.momentKey);order.push(m.momentKey)}
     b.setAttribute('aria-pressed',String(on.has(m.momentKey)));tell();paint()
    },label(m)+' · '+T('momentNo',i+1));
    b.append(thumb(m),el('span','',label(m)));b.setAttribute('aria-pressed','false');
    if(had.has(m.momentKey)){b.disabled=true;b.append(el('em','',T('pl_already')))}return b
   }))};
   d.addEventListener('toggle',()=>{if(d.open)fill()});if(!n){d.open=true;fill()}return d
  });
  go=saver(id?T('pl_addThese'):T('pl_make'),()=>id?lib.add(id,order):lib.create({id:fresh,name:name.value,moments:order}),()=>id?edit(id):home(T('pl_made',name.value.trim())),spot);
  const fresh=newId();
  if(!id){name=el('input','plName');name.maxLength=lib.LIMITS.name;name.placeholder=T('pl_name');name.setAttribute('aria-label',T('pl_name'));name.oninput=()=>paint()}
  lay(id?T('pl_more'):T('pl_new'),id?()=>edit(id):()=>home(),[...(name?[name]:[]),spot,count,...(trees.length?groups:[say('sbSoft',T('sb_noTree'))])],[go]);paint()
 }
 // 고치기: 이름 · 차례 · 빼기. [저장] 을 눌러야 바뀐다.
 function edit(id){
  const list=lists.find(l=>l.id===id);if(!list){home();return}
  const items=lib.resolve(list,lib.index(Store.trees)),out=new Set(),spot=el('div'),said=say('sbCount',''),name=el('input','plName'),rows=el('ol','sbList');let order=items.map(m=>m.momentKey);said.setAttribute('role','status');
  name.maxLength=lib.LIMITS.name;name.value=list.name;name.setAttribute('aria-label',T('pl_name'));
  const start=order.join(),nodes=new Map(),alive=()=>order.filter(k=>!out.has(k));
  const go=saver(T('pl_save'),()=>lib.revise(id,{name:name.value,order,out:[...out]}),()=>{if(viewing()===id)void TreePage.refresh();home(T('pl_saved'))},spot);
  const paint=(more='')=>{
   const dirty=name.value.trim()!==list.name||out.size>0||order.join()!==start,live=alive();said.textContent=[more,T('momentsN',live.length)].filter(Boolean).join(' ');go.disabled=!dirty||!name.value.trim();leave=dirty?()=>home():null;
   order.forEach((k,i)=>{const r=nodes.get(k),n=live.indexOf(k);r.li.classList.toggle('off',n<0);r.num.textContent=n<0?'–':String(n+1);r.up.disabled=r.first.disabled=i===0;r.down.disabled=r.last.disabled=i===order.length-1;r.cut.textContent=T(n<0?'pl_putBack':'pl_cut');r.cut.setAttribute('aria-label',r.cut.textContent+' · '+r.name)})
  };
  name.oninput=()=>paint();
  const move=(k,to,b)=>{const i=order.indexOf(k),j=Math.max(0,Math.min(order.length-1,to(i)));if(i===j)return;order.splice(i,1);order.splice(j,0,k);const r=nodes.get(k),next=order[j+1];rows.insertBefore(r.li,next?nodes.get(next).li:null);paint(T('sb_movedTo',j+1));(b.disabled?[r.up,r.down].find(x=>!x.disabled):b).focus({preventScroll:true});r.li.scrollIntoView({block:'nearest'})};
  for(const m of items){
   const k=m.momentKey,nm=label(m),li=el('li','sbItem sbEdit'),face=el('span','sbFace'),num=el('b'),text=el('div','sbText'),acts=el('div','sbMoves'),step=(sign,key,to)=>{const b=button('sbMove',sign,()=>move(k,to,b),T(key)+' · '+nm);return b};
   const r={li,num,name:nm,first:step('⇈','sb_first',()=>0),up:step('↑','sb_up',i=>i-1),down:step('↓','sb_down',i=>i+1),last:step('⇊','sb_last',()=>order.length-1),cut:button('sbCoverGo plCut','',()=>{out.has(k)?out.delete(k):out.add(k);paint()})};
   face.append(thumb(m),num);text.append(el('b','sbName',nm),el('small','sbSoft',m.home.name));acts.append(r.cut,r.first,r.up,r.down,r.last);li.append(face,text,acts);nodes.set(k,r);rows.append(li)
  }
  const del=button('line sbDel',T('pl_delete'),async()=>{
   if(!await LT.ask(T('pl_deleteAsk'),{title:list.name,okLabel:T('pl_delete'),cancelLabel:T('cancel')}))return;const mark=job;del.disabled=true;
   try{await save(lib.drop(id));leave=null;if(viewing()===id)LT.swap('/space');if(mark===job)home(T('pl_deleted'))}catch(e){if(mark!==job)return;del.disabled=false;if(!sanction(e))spot.replaceChildren(trouble(why(e)))}
  });
  const tools=el('div','sbActs');tools.append(button('line',T('pl_more'),()=>void ask(()=>pick(id))),del);
  lay(T('pl_edit'),()=>home(),[name,tools,spot,said,items.length?rows:say('sbSoft',T('pl_empty')),say('sbSoft',T('pl_cutNote'))],[go]);paint()
 }
 // 지금 순간을 어느 목록에 둘지: 누르면 바로 담거나 뺀다.
 async function choose(){
  const m=TreePage.now;if(!m||!on())return;const k=m.momentKey,mark=++job;lay(T('pl_putIn'),null,[wait()]);
  try{await read()}catch{if(mark===job)lay(T('pl_putIn'),null,[trouble(T('loadFailedRetry'),()=>void choose())]);return}
  if(mark!==job)return;
  const spot=el('div'),rows=el('div','plChoose'),said=say('sbSaid','');said.setAttribute('role','status');
  const draw=()=>rows.replaceChildren(...lists.map(l=>{const has=l.moments.includes(k),b=button('plIn',l.name,async()=>{
   rows.querySelectorAll('button').forEach(x=>{x.disabled=true});spot.replaceChildren();said.textContent=T('pl_saving');
   try{await save(has?lib.take(l.id,[k]):lib.add(l.id,[k]));said.textContent=T(has?'pl_wasCut':'pl_wasPut',l.name)}catch(e){said.textContent='';if(!sanction(e))spot.replaceChildren(trouble(why(e)))}
   if(mark!==job)return;draw();rows.querySelector('[data-id="'+l.id+'"]')?.focus({preventScroll:true})
  });b.dataset.id=l.id;b.setAttribute('aria-pressed',String(has));return b}));
  draw();
  const name=el('input','plName'),fresh=newId();name.maxLength=lib.LIMITS.name;name.placeholder=T('pl_newName');name.setAttribute('aria-label',T('pl_newName'));
  const go=saver(T('pl_makeWith'),()=>lib.create({id:fresh,name:name.value,moments:[k]}),()=>{const n=name.value.trim();shut();LT.toast(T('pl_wasPut',n),[T('pl_title'),()=>void open()])},spot);go.disabled=true;name.oninput=()=>{go.disabled=!name.value.trim()};
  lay(T('pl_putIn'),null,[say('sbLead',label(m)),spot,said,...(lists.length?[rows]:[]),name],[go])
 }

 // ---------- 트리 화면의 한 줄(order.js 가 그릴 때마다 부른다) ----------
 const chip=button('odChip','',()=>void choose()),cut=button('odChip','',()=>void cutNow()),fix=button('odChip','',async()=>{const id=viewing();try{await read()}catch{LT.toast(T('loadFailedRetry'));return}LT.quiet?.();edit(id)});
 chip.id='plPut';cut.id='plCut';fix.id='plFix';for(const b of [chip,cut,fix]){b.type='button';b.hidden=true}
 async function cutNow(){
  const id=viewing(),m=TreePage.now,k=m?.momentKey;if(!id||!k)return;cut.disabled=true;const was=lists.find(l=>l.id===id)?.moments||[];
  try{
   await save(lib.take(id,[k]));const left=lib.resolve(lists.find(l=>l.id===id),lib.index(Store.trees)).length;
   if(viewing()===id){if(left)await TreePage.refresh();else LT.swap('/space')}
   LT.toast(T('pl_cutDone'),[T('undo'),async()=>{try{await save(v=>lib.reorder(id,was)(lib.add(id,[k])(v)));if(viewing()===id)await TreePage.refresh()}catch(e){if(!sanction(e))LT.toast(why(e))}}])
  }catch(e){if(!sanction(e))LT.toast(why(e))}finally{cut.disabled=false}
 }
 function paint(t){
  const mine=!!t&&on()&&(t.mine&&!!t.key||!!t.mix);chip.hidden=!mine||!!t.list;cut.hidden=fix.hidden=!mine||!t.list;
  chip.textContent=T('pl_put');cut.textContent=T('pl_cutThis');fix.textContent=T('pl_edit');return mine
 }
 return {open,view,paint,chips:[chip,cut,fix]}
})();
