'use strict';
// #3115 기록을 지키는 화면: 트리 삭제와 되돌리기, 그리고 5.1 값(메모 · 느낌 · 차례 · 꾸미기 · 날짜 메모지)의 사본.
// 서버는 최근 삭제에 있는 동안 5.1 값도 함께 지키므로 어느 기기에서 되살려도 돌아온다. 이 기기의 사본(lt5.keep.<계정>)은
// 서버가 지키지 못한 것(그 전에 삭제한 것)만 채우는 데 쓰고, 서버에 있는 값은 덮지 않는다. 로그아웃하면 함께 비운다(server-api.js leave).
// 최근 삭제 목록은 care-trash.js, 순간 고치기는 care-moment.js, 트리 고치기는 care-tree.js.
const Care51=(()=>{
  const {el,button}=LT,DAY=86400000,d=el('dialog');d.id='care';d.setAttribute('aria-labelledby','careTitle');document.body.append(d);
  const on=()=>ServerApi.mode()==='server'&&!!Store.nick;
  // ---------- 창 ----------
  let guard=null,busy=false,home=null;
  function page(title,kids,{back=null,dirty=null,focus=null}={}){
    guard=dirty;const head=el('header'),h=el('h2','',title),x=button('careX','',()=>void leave(),T('close')),body=el('div','careBody');h.id='careTitle';x.innerHTML=icon('close');
    if(back)head.append(button('careBack','‹',back,T('goBack')));head.append(h,x);body.append(...kids.filter(Boolean));
    if(!d.open){home=document.activeElement;d.replaceChildren(head,body);d.showModal()}else d.replaceChildren(head,body);
    d.scrollTop=0;(focus||x).focus()
  }
  function shut(){guard=null;busy=false;if(d.open)d.close()}
  async function leave(){
    if(busy)return;
    if(guard?.()&&!await LT.ask(T('cr_unsavedSay'),{title:T('cr_unsaved'),okLabel:T('cr_drop'),cancelLabel:T('cr_stay')}))return;
    shut()
  }
  d.addEventListener('cancel',e=>{e.preventDefault();void leave()});
  // 열었던 단추가 메뉴와 함께 사라졌으면 그 메뉴를 여는 단추로 돌아간다.
  d.addEventListener('close',()=>{const a=home;home=null;const to=a?.isConnected&&a.getClientRects().length?a:[...document.querySelectorAll('#seeMenu,#treeCare,#pkMore,#careGo')].find(b=>b.getClientRects().length);to?.focus({preventScroll:true})});
  let down=false;const outside=e=>{const r=d.getBoundingClientRect();return e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)};
  d.addEventListener('pointerdown',e=>{down=outside(e)});d.addEventListener('click',e=>{if(down&&outside(e))void leave();down=false});
  const wait=()=>{const p=el('p','careSay',T('loadingDots'));p.setAttribute('role','status');return p};
  const fail=(text,again,label=T('tryAgain'))=>{const f=el('div','careFail');f.setAttribute('role','alert');f.append(el('p','',text));if(again)f.append(button('line',label,again));return f};
  // 일하는 동안 창을 닫거나 두 번 누르지 못하게 한다.
  async function work(b,f){if(busy)return;busy=true;const old=b?.textContent;if(b){b.disabled=true;b.textContent=T('cr_working')}try{return await f()}finally{busy=false;if(b?.isConnected){b.disabled=false;b.textContent=old}}}
  // ---------- 고치기 ----------
  function field(key,input,hint=''){const l=el('label','careField');l.append(el('span','',T(key)),input);if(hint)l.append(el('small','careNote',hint));return l}
  // 바뀐 칸만 지금 서버 문서에 얹는다. 창을 연 뒤에 다른 화면(4.1 포함)이 같은 칸을 고쳤으면 덮지 않고 {moved, now} 를 올린다.
  const as=JSON.stringify;
  function commit(id,{read,set,base,want}){
    return ServerApi.editRecord(id,(t,domain)=>{
      const now=read(t),moved=Object.keys(want).filter(k=>as(now[k])!==as(base[k])&&as(now[k])!==as(want[k]));
      if(moved.length)throw Object.assign(Error('moved'),{moved,now});
      return set(t,want,domain)
    })
  }
  // 고치기 창 하나: fields 는 칸 요소, value() 는 지금 적힌 값, check() 는 막을 까닭(글) 또는 ''. NAMES 는 칸 이름의 문구 열쇠.
  function form(title,{fields,value,check,names,base,read,set,id,more,done}){
    const f=el('form','careForm'),yes=button('yes','',()=>{},''),no=button('line',T('cancel'),()=>void leave()),acts=el('div','careActs');yes.type='submit';yes.textContent=T('cr_save');yes.removeAttribute('aria-label');no.type='button';
    const changed=()=>{const v=value();return Object.fromEntries(Object.entries(v).filter(([k,x])=>as(x)!==as(base[k])))},say=n=>{f.querySelector('.careFail')?.remove();if(n)acts.before(n)};
    async function send(){
      const why=check();if(why)return say(fail(why));
      const want=changed();say(null);if(!Object.keys(want).length)return shut();
      await work(yes,async()=>{
        try{await commit(id,{read,set,base,want});await more?.(want)}
        catch(e){
          if(e.moved){base={...base,...Object.fromEntries(e.moved.map(k=>[k,e.now[k]]))};say(fail(T('cr_moved',{x:e.moved.map(k=>T(names[k])).join(' · ')})));yes.focus();return}
          return say(fail(T(e.status===404?'cr_goneNow':e.status===400?'cr_badValue':'cr_saveFail'),e.status===404||e.status===400?null:()=>void send()))
        }
        shut();await done();LT.toast(T('cr_saved'))
      })
    }
    f.noValidate=true;f.onsubmit=e=>{e.preventDefault();void send()};acts.append(no,yes);f.append(...fields,acts);
    page(title,[f],{dirty:()=>Object.keys(changed()).length>0,focus:fields[0].querySelector('input,textarea,select')})
  }
  // ---------- 사본 ----------
  const name=()=>'lt5.keep.'+ServerApi.subject();
  function kept(){try{const v=JSON.parse(localStorage.getItem(name())||'{}');return {trees:v?.trees||{},moments:v?.moments||{},sweep:v?.sweep||{}}}catch{return {trees:{},moments:{},sweep:{}}}}
  function keep(change){
    const all=kept(),old=Date.now()-31*DAY;
    for(const box of [all.trees,all.moments])for(const [id,x] of Object.entries(box))if(!(x?.at>old))delete box[id];
    change(all);const s=JSON.stringify(all);
    try{localStorage.setItem(name(),s);return localStorage.getItem(name())===s}catch{return false}
  }
  async function keepTree(id){
    try{const [extras,plays]=await Promise.all([ServerApi.extrasNow(id),account.plays({treeId:id})]);return keep(k=>{k.trees[id]={at:Date.now(),extras,plays}})}catch{return false}
  }
  // 순간을 삭제하기 전에 부른다: 하나씩 삭제(tree.js)도 한꺼번에 삭제(tidy.js)도 이 길이다. items 는 [{tree, id}].
  // 사본을 못 만들면 알리고 다시 묻는다. false 면 삭제하지 않는다.
  const before=(id,moment)=>beforeAll([{tree:id,id:moment}]);
  async function beforeAll(items){
    if(!on())return true;
    let ok=false;
    try{
      const rows={},docs=items.length>1?(await ServerApi.records()).trees:[await ServerApi.record(items[0].tree)];
      for(const id of new Set(items.map(x=>x.tree))){
        const x=await ServerApi.extrasNow(id),t=docs.find(y=>y.id===id);if(!t)continue;      // 그사이 사라진 트리: 삭제하는 쪽이 세어 알린다
        const shown=(await account.tree(id)).moments.map(m=>m.momentKey),{shown:a,shownFrom:b}=x?.looks||{};
        for(const {id:one} of items.filter(y=>y.tree===id))rows[one]={at:Date.now(),treeId:id,row:x?.moments?.[one]||null,stay:x?.stayMomentKey===one,order:{raw:t.moments.map(m=>m.id),shown,looks:a?{shown:a,...(b?{shownFrom:b}:{})}:{}}}
      }
      ok=keep(k=>{Object.assign(k.moments,rows)})
    }catch{}
    return ok||LT.ask(T('cr_noCopySay'),{title:T('cr_noCopy'),okLabel:T('cr_delAnyway'),cancelLabel:T('cancel')})
  }
  const bare=v=>v===undefined||v===null||v===''||v===false||(typeof v==='object'&&!Object.keys(v).length);
  // 사본에서 다시 넣을 것만 고른다. 서버에 줄이 있으면 그것이 더 새것이다: 비어 있는 칸도 누가 비운 것일 수 있어 채우지 않고,
  // 서버가 통째로 모르는 순간의 값만 넣는다. 줄이 아예 없을 때만 트리의 칸까지 넣는다.
  function lost(now,was,alive){
    const out={},ms=Object.fromEntries(Object.entries(was?.moments||{}).filter(([id,m])=>m&&alive.has(id)&&!now?.moments?.[id]));
    if(!now)for(const [k,v] of Object.entries(was||{}))if(!['moments','treeId','updatedAt','stayMomentKey'].includes(k)&&!bare(v))out[k]=v;
    const stay=was?.stayMomentKey;if(stay&&alive.has(stay)&&!now?.stayMomentKey&&(!now||ms[stay]))out.stayMomentKey=stay;
    if(Object.keys(ms).length)out.moments=ms;return out
  }
  // 넣고, 다시 읽어 빠진 것이 없는지 본다.
  async function putBack(id,was){
    const alive=new Set((await ServerApi.record(id)).moments.map(m=>m.id));
    for(let turn=0;turn<3;turn++){
      const part=lost(await ServerApi.readTreeExtras({treeId:id}),was,alive);
      if(!Object.keys(part).length)return true;
      if(turn<2)await ServerApi.saveExtrasStrict(id,part)
    }
    return false
  }
  // 'ok' 모두 돌아옴 · 'none' 서버에도 이 기기에도 값이 없음 · 'fail' 확인하거나 넣지 못함(사본은 남아 있어 다시 할 수 있다)
  async function bringTree(id){
    const mine=kept().trees[id],k=mine?.done?null:mine,was=k?k.extras:ServerApi.cachedExtras(id);      // done: 이미 넣은 사본
    try{
      const got=await ServerApi.readTreeExtras({treeId:id});
      if(!k&&got)return 'ok';if(!k&&!was)return 'none';
      if(was&&!await putBack(id,was))return 'fail';
      if(k?.plays?.length){const have=new Set((await account.plays({treeId:id})).map(p=>p.clientKey));for(const p of k.plays)if(!have.has(p.clientKey))await account.savePlayFull({...p,treeId:id})}
      // 삭제 뒤의 서버 정리가 되살리기와 겹쳤을 수 있다: 조금 뒤에 한 번 더 보고, 그때 맞아야 사본을 거둔다.
      if(k)keep(x=>{if(x.trees[id])x.trees[id].done=true});
      setTimeout(()=>{putBack(id,was||{}).then(ok=>{if(ok)keep(x=>{delete x.trees[id]})}).catch(()=>{})},2500);
      return 'ok'
    }catch{return 'fail'}
  }
  async function bringMoment(id,moment){
    const k=kept().moments[moment],row=k?k.row:ServerApi.cachedExtras(id)?.moments?.[moment];
    try{
      if((await ServerApi.readTreeExtras({treeId:id}))?.moments?.[moment]){keep(x=>{delete x.moments[moment]});return 'ok'}
      if(!k&&!row)return 'none';
      if(row&&!await putBack(id,{moments:{[moment]:row},...(k?.stay?{stayMomentKey:moment}:{})}))return 'fail';
      keep(x=>{delete x.moments[moment]});return 'ok'
    }catch{return 'fail'}
  }
  // 한꺼번에 삭제한 것을 되돌린 뒤(문서는 이미 삭제 전 모습이다): 사본의 5.1 값을 넣고, 최근 삭제에 남은 같은 것을 뺀다.
  // rows 는 되돌린 [{tree, id, to, now}], exact 는 그 일 뒤로 아무도 손대지 않았는지.
  async function undoneMany(mode,rows,exact){
    let state='ok';
    if(mode==='cut')for(const id of new Set(rows.map(x=>x.tree))){
      const mine=kept().moments,ones=rows.filter(x=>x.tree===id&&mine[x.id]).map(x=>x.id),stay=ones.find(k=>mine[k].stay),part=Object.fromEntries(ones.filter(k=>mine[k].row).map(k=>[k,mine[k].row]));
      try{if(!await putBack(id,{moments:part,...(stay?{stayMomentKey:stay}:{})}))throw Error('left');keep(x=>{for(const k of ones)delete x.moments[k]})}catch{state='fail'}
    }
    await sweep(mode,rows,exact).catch(()=>{});return state
  }
  // 같은 것이 둘이 되지 않게: 다시 살아 있는 순간 · 재생목록과, 되돌려서 없앤 복사본만 뺀다. 손댄 복사본은 최근 삭제에 둔다.
  async function sweep(mode,rows,exact){
    const back=new Set(rows.map(x=>x.tree+' '+x.id)),made=new Set(rows.filter(x=>x.to).map(x=>x.to+' '+x.now)),goals=new Set(rows.map(x=>x.to).filter(Boolean));
    const want=(e,doc)=>{
      const t=doc.trees.find(x=>x.id===(e.kind==='tree'?e.tree?.id:e.treeId));
      if(e.kind==='moment')return back.has(e.treeId+' '+e.momentId)&&!!t?.moments.some(m=>m.id===e.momentId)||mode==='copy'&&exact&&made.has(e.treeId+' '+e.momentId);
      return e.kind==='tree'&&!t&&goals.has(e.tree?.id)&&(e.tree.moments||[]).every(m=>mode==='copy'&&exact&&made.has(e.tree.id+' '+m.id))
    };
    const left=await ServerApi.sweepTrash(want);if(left.length){keep(k=>{for(const id of left)k.sweep[id]=Date.now()});slowly()}
  }
  // 한 번에 빼지 못한 것(끊겼거나 여러 번호를 모르는 옛 서버)만 잠시 뒤 잇는다. 창을 닫아도 번호가 남아 있어 나의 공간을 열 때 잇는다.
  let later=0;
  function slowly(){clearTimeout(later);later=setTimeout(()=>void drain(),2000)}
  async function drain(){
    const owed=kept().sweep;if(!on()||!Object.keys(owed).length)return;
    const left=await ServerApi.sweepTrash(e=>!!owed[e.id],1).catch(()=>null);if(!left)return;
    keep(k=>{for(const id of Object.keys(owed))if(!left.includes(id))delete k.sweep[id]});if(left.length&&left.length<Object.keys(owed).length)slowly()
  }
  const orderOf=async id=>{try{return (await account.tree(id)).moments.map(m=>m.momentKey)}catch{return null}};
  // 되살린 순간의 차례. 삭제하면 5.1 이 문서의 줄 순서와 보는 차례를 다시 적으므로, 그 뒤로 차례를 바꾼 적이 없으면 삭제 전 그대로,
  // 바꾼 적이 있으면 지금 차례에 이 순간만 앞 순간 다음에 끼운다.
  async function seat(id,one,was,order){
    if(order&&order.shown.filter(k=>k!==one).join()===was.join()){
      await ServerApi.editRecord(id,t=>{const by=new Map(t.moments.map(m=>[m.id,m]));if(order.raw.length===by.size&&order.raw.every(k=>by.has(k)))t.moments=order.raw.map(k=>by.get(k));return t});
      const looks=(await ServerApi.readTreeExtras({treeId:id}))?.looks||{},{shown,shownFrom,...rest}=looks,next={...rest,...order.looks};
      if(JSON.stringify([shown,shownFrom])!==JSON.stringify([next.shown,next.shownFrom]))await ServerApi.saveExtrasStrict(id,{looks:next});
      return true
    }
    const now=await orderOf(id),line=order?.shown||now,prev=line.slice(0,line.indexOf(one)).reverse().find(k=>was.includes(k)),want=was.filter(k=>now.includes(k));
    want.splice(prev?want.indexOf(prev)+1:0,0,one);for(const k of now)if(!want.includes(k))want.push(k);
    if(want.join()!==now.join())await account.order(id,want);
    return true
  }
  // 최근 삭제의 한 항목을 되살리고 5.1 값까지 돌려놓는다. 서버가 되살리지 못하면 오류를 올린다.
  async function restore(entry){
    const id=entry.treeId||entry.tree?.id||'',one=entry.kind==='moment'?entry.momentId:'';
    const was=one&&Store.trees.some(t=>t.key===id)?await orderOf(id):null,order=kept().moments[one]?.order;
    const {notice}=await ServerApi.trashAction('restore',entry.id);let state='ok';
    if(entry.kind==='tree'||notice==='tree_restored')state=await bringTree(id);
    if(one){
      const s=await bringMoment(id,one);if(state==='ok')state=s;
      if(was&&!await seat(id,one,was,order).catch(()=>false))state='fail'
    }
    await Store.load().catch(()=>{});return {id,notice,state}
  }
  const newest=(rows,f)=>rows.filter(f).sort((a,b)=>String(b.deletedAt).localeCompare(String(a.deletedAt)))[0];
  const after=state=>state==='ok'?'':T(state==='none'?'cr_noExtras':'cr_extrasFail');
  async function undoMoment(id,moment){
    try{
      const e=newest(await ServerApi.trashList(),x=>x.kind==='moment'&&x.treeId===id&&x.momentId===moment);
      if(!e)throw Error('gone');
      const {state}=await restore(e);if(after(state))LT.toast(after(state));return true
    }catch{LT.toast(T('couldntUndo'),[T('cr_trash'),()=>api.trash?.()]);return false}
  }
  async function undoTree(id){
    try{
      const e=newest(await ServerApi.trashList(),x=>x.kind==='tree'&&x.tree?.id===id);if(!e)throw Error('gone');
      const {state}=await restore(e);LT.go('/tree?t='+encodeURIComponent(id));LT.toast(after(state)||T('cr_back'))
    }catch{LT.toast(T('couldntUndo'),[T('cr_trash'),()=>api.trash?.()])}
  }
  // ---------- 트리 메뉴와 삭제 ----------
  const go=button('round','⋯',()=>{const t=TreePage.tree;if(t)menu(t)},T('cr_treeMenu'));go.id='treeCare';go.title=T('cr_treeMenu');go.hidden=true;go.setAttribute('aria-haspopup','dialog');$('nameGo').after(go);if(typeof TreeWide==='object')TreeWide.care();      // 휴대폰에서는 [더 담기] 줄의 끝으로 간다
  function entry(t){go.hidden=!(on()&&t?.mine&&!t.mix&&t.key)}
  function menu(t){
    const row=(text,act,cls='')=>button('careRow '+cls,text,act);
    page(t.name,[typeof TreeWide==='object'&&TreeWide.phone()&&!!$('treeDays').textContent&&el('p','careDays',$('treeDays').textContent),api.tree&&row(T('cr_editTree'),()=>api.tree(t)),...(typeof TreeWide==='object'&&TreeWide.phone()?[!$('treeOpen').hidden&&row($('treeOpen').textContent,()=>{d.addEventListener('close',()=>$('treeOpen').click(),{once:true});shut()}),!$('treeBook').hidden&&row(T('sb_book'),()=>{shut();$('treeBook').click()})]:typeof TreeWide==='object'&&TreeWide.on()?[!$('treeBook').hidden&&row(T('sb_book'),()=>{shut();$('treeBook').click()}),!$('treeOwn').hidden&&row(T('playOwnMoment'),()=>{shut();$('treeOwn').click()})]:[]),typeof Tidy==='object'&&row(T('td_title'),()=>{shut();void Tidy.open(t.key)}),api.trash&&row(T('cr_trash'),()=>api.trash(()=>menu(t))),row(T('cr_delTree'),()=>ask(t),'bad')])
  }
  async function ask(t,back=()=>menu(t)){
    page(T('cr_delTree'),[wait()],{back});
    let x;try{x=await ServerApi.treeTies(t.key)}catch{if(d.open)page(T('cr_delTree'),[fail(T('cr_tiesFail'),()=>ask(t,back))],{back});return}
    if(!d.open)return;
    const ul=el('ul','careFacts'),li=(k,v)=>ul.append(el('li','',T(k,v)));
    li('cr_f_trash',x.moments);if(x.paths)li('cr_f_paths',x.paths);if(x.shares!==0)li(x.shares?'cr_f_share':'cr_f_shareMaybe');if(x.books!==0)li(x.books?'cr_f_books':'cr_f_booksMaybe',x.books||0);li('cr_f_keep');
    const no=button('line',T('cancel'),()=>void leave()),yes=button('careBad',T('cr_delGo'),()=>work(yes,()=>remove(t,yes))),acts=el('div','careActs');acts.append(no,yes);
    page(T('cr_delAsk',{x:t.name}),[ul,acts],{back,focus:no})
  }
  // 이름 옆 휴지통과 [⋯]의 [트리 전체 지우기]에서 바로 온다. 돌아갈 앞 화면이 없다
  const ask0=t=>ask(t,null);
  async function remove(t,yes,anyway=false){
    const say=n=>{d.querySelector('.careFail')?.remove();d.querySelector('.careActs')?.before(n);n.querySelector('button')?.focus()};
    if(!anyway&&!await keepTree(t.key))return say(fail(T('cr_noCopySay'),()=>work(yes,()=>remove(t,yes,true)),T('cr_delAnyway')));
    try{await ServerApi.removeRecord(t.key)}
    catch(e){
      // 답을 못 받았을 뿐 이미 삭제됐을 수 있다: 서버에 있는지 보고 말한다.
      const gone=e.status!==413&&await ServerApi.record(t.key).then(()=>false,x=>x.status===404);
      if(!gone){if(!anyway)keep(k=>{delete k.trees[t.key]});return say(fail(T(e.code==='trash_item_too_large'?'cr_tooBig':'cr_delFail'),e.code==='trash_item_too_large'?null:()=>work(yes,()=>remove(t,yes,anyway))))}
    }
    shut();await Store.load().catch(()=>{});LT.swap('/space');LT.toast(T('cr_gone',{x:t.name}),[T('undo'),()=>void undoTree(t.key)])
  }
  // 4.1 이나 다른 화면에서 되살린 트리: 이 기기에 사본이 있으면 나의 공간을 열 때 조용히 채운다. 되살리다 끊긴 것도 여기서 다시 넣는다.
  const draw=Space.draw;let mending=false;
  Space.draw=land=>{draw(land);if(on()&&!mending)void mend()};
  async function mend(){
    mending=true;const live=id=>Store.trees.find(t=>t.key===id);
    try{
      for(const [id,x] of Object.entries(kept().trees))if(live(id)){if(x.done)keep(k=>{delete k.trees[id]});else await bringTree(id)}
      for(const [one,x] of Object.entries(kept().moments))if(x.sure&&live(x.treeId)?.moments.some(m=>m.momentKey===one))await bringMoment(x.treeId,one)
      // 빼지 못하고 남은 같은 것(연결이 끊겼거나 너무 잦았을 때)을 이어서 뺀다.
      await drain()
    }finally{mending=false}
  }
  // 순간이 정말 삭제된 뒤에 부른다. 삭제하지 못한 순간의 사본을 나중에 다시 넣지 않으려고 가른다.
  const gone=(...ones)=>keep(k=>{for(const one of ones)if(k.moments[one])k.moments[one].sure=true});
  const api={on,entry,cut:ask0,before,beforeAll,gone,undoneMany,undoMoment,restore,kept,keep,page,shut,leave,wait,fail,work,after,field,form};
  return api
})();
