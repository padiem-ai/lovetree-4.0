// 넓은 트리의 영상 바로 아래 한 줄(디자인 11판 tidy.js): 공감 · 느낌 다섯 · [⋯] · 휴지통 · 이름 · 앞뒤 · 그날. 트리를 처음 열 때 받는다(treewide.js).
//   일은 원래의 것이 그대로 한다. 전에 있던 단추(원본 보기 · 이어 보기 · 영상 바꾸기 · 가위 · 언제누구 · 지우기 · 내 트리 …)는 코드에 남아 있고 화면에서만 내렸다(treerow11.css 의 [data-more])
const { el, button } = LT, { glyphs, tints, mood, feelName } = Feel51, css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/treerow11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
export function make({own,phone,ko,put,api:apiOf}){
 const BIN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10 10.500v6M14 10.500v6"/></svg>';
 const CUT1=ko?'이 영상 지우기':T('delete'),CUTALL=ko?'트리 전체 지우기':T('cr_delTree');
 const feels=put('tdFeels',el('span')),etc=put('tdMore',button('round','',()=>rowsOn(etc),T('showMore'))),one=put('tdBin',button('round','',()=>cutOne(),CUT1)),bin=put('nameBin',button('','',()=>cutTree(),CUTALL));
 feels.setAttribute('role','group');feels.ariaLabel=T('feelPick');etc.type=one.type=bin.type='button';etc.innerHTML='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" stroke="currentColor" stroke-width="3.600" stroke-linecap="round"/></svg>';one.innerHTML=bin.innerHTML=BIN;one.title=CUT1;bin.title=CUTALL;etc.setAttribute('aria-haspopup','menu');etc.setAttribute('aria-expanded','false');
 $('seeTurn').after(feels);$('seeActs').append(etc,one);$('nameGo').after(bin);
 const cutTree=()=>{const t=TreePage.tree;if(own(t)&&t.key)void Care51.cut(t)},cutOne=()=>{const t=TreePage.tree;if(!own(t))return;if(t.moments.length<2){if(t.key)void Care51.cut(t);return}apiOf().cut?.()};
 function draw(t,m){
  const mine=own(t),cur=mood(m),word=Feel51.word(m);off();$('treePage').classList.toggle('ours',mine&&!t.draft);etc.hidden=false;one.hidden=!mine||!!t.draft;bin.hidden=!(mine&&t.key&&Care51.on());feels.hidden=!mine;if(!mine)return;
  const dot=(k,name,press,go,cls='')=>{const b=button(cls,'',go,name);b.type='button';b.style.setProperty('--c',k<5?tints[k]:'transparent');b.dataset.n=name;b.setAttribute('aria-pressed',String(press));return b},held=feels.contains(document.activeElement)?[...feels.children].indexOf(document.activeElement):-1;
  const plus=dot(word?cur:5,word||T('feelMore'),!!word,()=>Feel51.more(word||'',(s,w)=>apiOf().feel?.(m.momentKey,s,w)),'feelPlus');if(!word)plus.textContent='＋';
  feels.replaceChildren(...[0,1,2,3,4].map(k=>dot(k,feelName(k),k===cur&&!word,()=>apiOf().feel?.(m.momentKey,k===cur&&!word?'':glyphs[k]))),plus);feels.classList.toggle('some',cur<5);if(held>=0)feels.children[held]?.focus({preventScroll:true})
 }
 let menu=null,opening=false;const off=()=>menu?.off();
 function rowsOn(by){if(opening)return;opening=true;void import('/v51/treemenu11.js').then(async m=>{await m.ready;opening=false;menu=m;m.on(by,{api:apiOf(),own,phone,ko,CUT1,CUTALL,cutOne,cutTree})},()=>{opening=false;LT.toast(T('pleaseTryAgain'))})}
 return {draw,off,menu:rowsOn};
}
