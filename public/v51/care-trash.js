'use strict';
// #3115 최근 삭제: 서버의 최근 삭제(4.1 과 같은 자리)에 있는 트리 · 순간 · 재생목록을 며칠 남았는지와 함께 보고 되살리거나 완전히 삭제한다.
(()=>{
  const {el,button}=LT,C=Care51,DAY=86400000,LIFE=30,YT=/(?:v=|shorts\/|embed\/|live\/|youtu\.be\/)([\w-]{11})(?![\w-])/;
  const go=button('line small','',()=>open());go.id='careGo';go.type='button';$('spStory').after(go);      // 나의 공간 머리: 정리 · 재생목록 · 이야기책과 나란히
  const draw=Space.draw;Space.draw=land=>{draw(land);go.textContent=T('cr_trash');go.hidden=!C.on()};
  const left=e=>Math.max(0,Math.ceil((Date.parse(e.deletedAt)+LIFE*DAY-Date.now())/DAY));
  const momentsOf=e=>e.kind==='moment'?[e.moment]:e.kind==='tree'?e.tree?.moments||[]:[];
  const nameOf=e=>String(e.title||e.moment?.note||e.tree?.title||'').trim()||T(e.kind==='path'?'cr_kPath':'cr_noName');
  function about(e){
    if(e.kind==='tree')return T('cr_kTree',{n:e.tree?.moments?.length||0});
    return T(e.kind==='path'?'cr_kPathIn':'cr_kMomentIn',{x:e.tree?.title||T('cr_noName')})
  }
  // 5.1 값의 사본이 이 기기에 있는지. 재생목록에는 5.1 값이 없다.
  function hasCopy(e){
    if(e.kind==='path')return true;const k=C.kept(),id=e.treeId||e.tree?.id;
    return e.kind==='tree'?!!(k.trees[id]||ServerApi.cachedExtras(id)):!!(k.moments[e.momentId]||ServerApi.cachedExtras(id)?.moments?.[e.momentId])
  }
  let back=null,rows=[],note=null;
  function open(from=null){back=from;note=null;C.page(T('cr_trash'),[C.wait()],{back});return load()}
  async function load(){
    try{rows=(await ServerApi.trashList()).sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt)))}
    catch{if($('care').open)C.page(T('cr_trash'),[C.fail(T('cr_listFail'),()=>open(back))],{back});return}
    if($('care').open)paint()
  }
  function paint(focus=null){
    const list=el('ul','careTrash');list.append(...rows.map(row));
    C.page(T('cr_trash'),[note,el('p','careNote',T('cr_trashSay')),rows.length?list:el('p','careSay',T('cr_trashNone'))],{back,focus:focus||note?.querySelector?.('button')})
  }
  const said=(text,act)=>{const p=el('div','careDone');p.setAttribute('role','status');p.append(el('p','',text));if(act)p.append(button('line',act[0],act[1]));return p};
  function row(e){
    const li=el('li'),pic=el('span','careThumb'),words=el('div','careWords'),acts=el('div','careActs'),m=momentsOf(e).find(m=>YT.test(m?.url||'')),name=nameOf(e);
    if(m)pic.append(LT.pic(Object.assign(el('img'),{alt:''}),{id:m.url.match(YT)[1]}));
    words.append(el('b','',name),el('span','',about(e)),el('span','careLeft',T('cr_left',{n:left(e)})));
    if(!hasCopy(e))words.append(el('span','careLack',T('cr_lack')));
    const bring=button('line',T('cr_restore'),()=>C.work(bring,()=>restore(e,li)),T('cr_restoreX',{x:name})),kill=button('careKill',T('cr_purge'),()=>void purge(e,li,kill),T('cr_purgeX',{x:name}));
    acts.append(kill,bring);li.append(pic,words,acts);return li
  }
  const tell=(li,n)=>{li.querySelector('.careFail')?.remove();li.append(n);n.querySelector('button')?.focus()};
  const why=e=>T(e?.code==='trash_restore_conflict'?'cr_conflict':e?.code==='trash_not_found'?'cr_gonePast':'cr_restoreFail');
  async function restore(e,li){
    let got;
    try{got=await C.restore(e)}
    catch(x){return tell(li,C.fail(why(x),x?.code==='trash_restore_conflict'?null:x?.code==='trash_not_found'?()=>open(back):()=>C.work(null,()=>restore(e,li))))}
    const text=[T('cr_restored',{x:nameOf(e)}),got.notice==='tree_restored'?T('cr_withTree'):got.notice==='parent_missing'?T('cr_newSeat'):got.notice==='path_moments_missing'?T('cr_pathLess'):'',C.after(got.state)].filter(Boolean).join(' ');
    note=said(text,[T('openTree'),()=>{C.shut();LT.go('/tree?t='+encodeURIComponent(got.id)+(e.kind==='moment'?'&m='+encodeURIComponent(e.momentId):''))}]);
    if(!$('space').hidden)Space.draw();
    await load()
  }
  async function purge(e,li,b){
    if(!await LT.ask(T('cr_purgeSay'),{title:T('cr_purgeAsk',{x:nameOf(e)}),okLabel:T('cr_purge'),cancelLabel:T('cancel')}))return;
    await C.work(b,async()=>{
      try{await ServerApi.trashAction('purge',e.id)}
      catch(x){if(x?.code!=='trash_not_found')return tell(li,C.fail(T('cr_purgeFail'),()=>void purge(e,li,b)))}
      C.keep(k=>{if(e.kind==='tree')delete k.trees[e.tree?.id];else if(e.kind==='moment')delete k.moments[e.momentId]});
      note=said(T('cr_purged',{x:nameOf(e)}));await load()
    })
  }
  C.trash=open
})();
