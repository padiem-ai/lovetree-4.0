'use strict';
// #3000 묶음 F: 깔끔하게(2판 clean.js 를 우리 v5 에 맞춰 새로 짬).
// 같은 자료·같은 기능에 겉만 다르다: document.documentElement.dataset.look = 'clean' | 'cute'. 겉모양은 clean.css·clean-shape.css 에만 있다.
// 고른 것은 이 기기의 lt72.look 에 남는다. 나의 공간(#space) 머리줄의 [귀엽게 | 깔끔하게] 로 바꾼다.
// 깔끔하게에서 트리 화면은 재생목록(list) 보기로 연다(저장한 모양이 길이면 길). 고른 보기는 트리마다 이 기기에 기억한다(lt72.cleanLooks).
const Clean=(()=>{
 const root=document.documentElement,on=()=>root.dataset.look==='clean';
 const seen=()=>readJson('cleanLooks',{}),idOf=t=>t.key||t.given||'new';
 function dress(look){storeLocal('look',look);root.dataset.look=look;paintSwaps()}
 function paintSwaps(){
  document.querySelectorAll('[data-look-swap]').forEach(s=>{
   if(!s.childElementCount)s.append(...[['cute',T('cute')],['clean',T('clean')]].map(([v,text])=>{const b=LT.button('',text,()=>wear(v));b.type='button';b.value=v;return b}));
   s.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.value===(on()?'clean':'cute'))))
  })
 }
 function wear(look){
  if((look==='clean')===on())return;
  dress(look);
  if(typeof LT.quiet==='function')LT.quiet();
  // 화면을 다시 그린다: 트리 화면·나의 공간이 새 겉모양으로 선다.
  if(typeof TreePage!=='undefined'&&TreePage.tree)TreePage.repaint();
  if(typeof Space!=='undefined'&&typeof location!=='undefined'&&/\/space$/.test(location.pathname))Space.draw();
  paintSwaps()
 }
 // 깔끔하게에서 보여 줄 보기(저장한 모양은 그대로 두고 화면에만 쓴다).
 const skin=t=>{if(!on()||!t||t.made||t.skin==='play'&&t.play)return '';const base=t.skin==='path'?'path':'list',saved=seen()[idOf(t)];if(saved)return saved;return (typeof SHAPES!=='undefined'&&SHAPES[base])?base:(t.skin||'mind')};
 // 트리 화면 [모양 바꾸기] 에서 고른 보기(깔끔하게에서만 기억).
 const keep=(t,v)=>storeLocal('cleanLooks',JSON.stringify({...seen(),[idOf(t)]:v}));
 paintSwaps();
 return {on,wear,dress,paintSwaps,skin,keep}
})();
