// 모두에게 공개: 처음 한 번만 묻는다(디자인 11판 tidy.js 의 TreeOpen). 속마음은 따로 켠 트리에서만 보인다고 함께 알린다. 처음 공개를 고를 때 받는다
const {el,button}=LT,css=Object.assign(document.createElement('link'),{rel:'stylesheet',href:import.meta.resolve('/v51/openask.css')});
const ready=new Promise(ok=>{css.onload=css.onerror=ok;document.head.append(css)});
export async function ask(t){
 await ready;TreePage.rest?.();
 return new Promise(done=>{
  let ok=false;const d=el('dialog','tbAsk'),row=el('div','tbRow'),no=button('line','그만',()=>d.close()),yes=button('yes','공개하기',()=>{ok=true;storeLocal('openAsked','1');d.close()});
  d.setAttribute('aria-label','모두에게 공개');row.append(no,yes);d.append(el('b','','모두에게 공개할까요?'),el('p','tbName',t.name),el('p','',t.memoOpen?'속마음도 함께 보여요.':'속마음은 나만 봐요.'),row);
  d.onclose=()=>{d.remove();done(ok)};d.addEventListener('click',e=>{if(e.target===d)d.close()});document.body.append(d);d.showModal();yes.focus()
 })
}
