'use strict';
// #3182 러브트리 5.1 — 처음 담거나 쓰기 전에 한 번 묻는 약관 동의와 '만 14세 이상' 확인.
// · 서버가 켰다고 알린 때(/api/account 의 agreement)만 움직인다. 꺼져 있으면 아무것도 묻지 않고 요청도 더 보내지 않는다.
// · 저장 요청이 여기서 기다린다. 동의하면 그 요청이 그대로 이어지고, 닫으면 저장하지 않는다. 뒤 화면과 쓰던 글은 건드리지 않는다.
// · 둘러보기 · 놀이 · 삭제 · 나만 보기로 돌리기 · 의견 · 신고 · 탈퇴는 막지 않는다.
// · '만 14세 미만'이라고 고르면 서버에 아무것도 남기지 않는다.
globalThis.Agree=(()=>{
 const {el,button}=LT;
 const WRITE=/^\/api\/(?:workspace$|visits\/|shares(?:\/|$)|trees\/|account\/handle$|community\/(?:shares|comments|follows|me\/profile)(?:\/|$)|v5\/(?:tree-extras|share-state|collects|falls|discoveries|story-books|cups(?:$|\/[^/]+$)))/;
 let on=false,done=false,state=null,asking=null;
 const d=el('dialog');d.id='agree';d.setAttribute('aria-labelledby','agTitle');document.body.append(d);

 // 거두는 일(삭제 · 끄기 · 나만 보기)은 동의가 없어도 된다.
 const takesBack=(method,b)=>method==='DELETE'||!!b&&(b.on===false||b.discover===false||b.visibility==='private'||b.trashAction?.kind==='purge'||
  !!b.trees?.remove?.length&&!b.trees.upsert?.length&&!b.prefs);
 async function need(){
  if(!on||done)return null;
  state??=await ServerApi.agreement();
  if(!state?.on||!state.needed){done=true;return null}
  return state
 }
 // 저장 요청(server-api.js 의 http)이 나가기 전에 부른다. 참이면 보내도 된다. 화면 뒤에서 보내는 것(silent)은 묻지 않고 미룬다.
 async function gate(path,{method='GET',body,silent=false}={}){
  if(!on||done||method==='GET'||!WRITE.test(path)||takesBack(method,body))return true;
  if(silent)return !await need().catch(()=>true);
  return ask()
 }
 const ask=()=>asking??=run().finally(()=>{asking=null});
 async function run(){
  let now;try{now=await need()}catch{LT.toast(T('pleaseTryAgain'));return false}
  if(!now)return true;
  const ok=await show();
  // 부른 화면의 '다시 해 주세요' 뒤에 까닭을 알린다.
  if(!ok)setTimeout(()=>LT.toast(T('ag_later')),80);
  return ok
 }
 function show(){
  return new Promise(resolve=>{
   let ok=false;d.onclose=()=>resolve(ok);
   draw(()=>{ok=true;d.close()});d.showModal();d.querySelector('h2').focus({preventScroll:true})
  })
 }
 const title=text=>{const h=el('h2','',text);h.id='agTitle';h.tabIndex=-1;return h};
 const shut=()=>{const b=button('agX','',()=>d.close(),T('close'));b.innerHTML=icon('close');return b};
 function draw(agreed,note=''){
  const again=!!state.mine,picked={terms:false,privacy:false,news:false},boxes=[];
  let old=again?true:null,busy=false;
  const err=el('p','agErr',note);err.setAttribute('role','alert');
  const go=button('yes',T('ag_go'),send);go.id='agGo';
  const sync=()=>{go.disabled=busy||!picked.terms||!picked.privacy||!old;if(all)all.checked=boxes.every(([k])=>picked[k])};
  const tick=(id,mark,text,change)=>{const l=el('label','agRow'),i=el('input');i.type='checkbox';i.id=id;i.onchange=()=>{change(i.checked);sync()};l.append(i,...(mark?[el('b','',mark)]:[]),el('span','',text));return [l,i]};
  const row=(k,text,must,url)=>{
   const line=el('div','agLine'),[l,i]=tick('ag_'+k,must?T('ag_must'):T('ag_free'),text,v=>{picked[k]=v});boxes.push([k,i]);line.append(l);
   if(url){const a=el('a','agSee',T('ag_see'));a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.ariaLabel=T('ag_seeOf',{x:text});line.append(a)}
   return line
  };
  const rows=[row('terms',T('md_terms'),true,MyData.links.terms),row('privacy',T('md_privacy'),true,MyData.links.privacy),...(again?[]:[row('news',T('ag_news'),false)])];
  const [allRow,all]=tick('agAll','',again?T('ag_all'):T('ag_allFree'),v=>{for(const [k,i] of boxes)i.checked=picked[k]=v});allRow.classList.add('agAll');
  const age=el('div','agAge');age.setAttribute('role','group');age.ariaLabel=T('ag_age');
  if(!again){
   const yes=button('agPick',T('ag_old'),()=>{old=true;yes.setAttribute('aria-pressed','true');sync()});yes.setAttribute('aria-pressed','false');
   age.append(yes,button('agPick',T('ag_young'),()=>young(agreed)))
  }
  async function send(){
   if(busy)return;busy=true;err.textContent='';go.textContent=T('ag_saving');sync();
   try{state=await ServerApi.agree({terms:state.terms,privacy:state.privacy,...(again?{}:{news:picked.news,age14:true})});done=true;agreed();dispatchEvent(new Event('lt:agreed'));return}
   catch(e){
    if(e?.code==='agreement_version_changed'){
     try{state=null;if(!await need()){agreed();return}draw(agreed,T('ag_changed'));return}catch{state={terms:'',privacy:'',mine:again?{}:null}}
    }
    err.textContent=T('ag_fail')
   }
   busy=false;go.textContent=T('ag_go');sync()
  }
  d.replaceChildren(shut(),title(again?T('ag_titleAgain'):T('ag_title')),el('p','agWhy',again?T('ag_whyAgain'):T('ag_why')),...(again?[]:[age]),allRow,...rows,err,go);sync()
 }
 // 만 14세 미만: 담기와 쓰기는 열지 않고 놀이와 추천 트리로 안내한다.
 function young(agreed){
  const to=part=>{d.close();if(Composer.on)LT.leave('/door',{part});else LT.go('/door',{part})};
  const acts=el('div','agActs');acts.append(button('yes',T('ag_play'),()=>to('friends')),button('line',T('ag_trees'),()=>to('trees')),button('agBack',T('ag_back'),()=>{draw(agreed);d.querySelector('h2').focus()}));
  d.replaceChildren(shut(),title(T('ag_youngTitle')),el('p','agWhy',T('ag_youngSay')),acts);d.querySelector('h2').focus({preventScroll:true})
 }
 // 기록 내보내기에 함께 넣는 내 동의 기록. 꺼져 있거나 아직 없으면 null.
 async function mine(){
  if(!on)return null;
  try{return (state??=await ServerApi.agreement())?.mine||null}catch{return null}
 }
 // 지금 묻지 않고도 저장할 수 있는가
 const clear=()=>need().then(now=>!now);
 return {gate,ask,mine,clear,
  // 서버가 이 기능을 켰는지(server-api.js 가 로그인 상태를 읽을 때마다 알린다)
  hint(value){on=value===true;done=false;state=null},
  get on(){return on}}
})();
