'use strict';
// #3063 5.1 담기의 느낌 다섯 가지와 담은 바로 뒤의 한 걸음(디자인 v7.3 compose.js 의 capFeel).
// 담기 창(/v5/compose/compose.js · range.js)은 5 와 함께 쓴다. 이 파일이 있을 때만 그 창이 아래 자리를 부른다 — 5 의 담기는 그대로다.
//   · 느낌을 미리 채우지 않는다. 고르지 않으면 순간의 표식(shape)은 빈 값이다. 하트(설렘)는 고른 사람에게만 남는다.
//   · 통째로 담으면 먼저 담고, 이어서 느낌과 한 줄을 묻는다. 안 골라도 이미 담겨 있다.
const CapFeel=(()=>{
 const {glyphs,tints,mood,feelName}=Feel51,none=5;
 const say=makeNode('p','','');say.id='capSay';say.hidden=true;
 const why=makeNode('p','','');why.id='capWhy';why.hidden=true;why.setAttribute('role','alert');
 const into=makeNode('section','');into.id='capInto';into.hidden=true;
 $('detail').prepend(say);$('writer').prepend(why);$('inputs').append(into);
 $('pick').setAttribute('role','group');$('pick').ariaLabel=T('capHow');
 function fill(box,act){
   box.classList.add('capFeels');
   box.replaceChildren(...glyphs.map((g,k)=>{
     const b=makeNode('button'),i=makeNode('i');b.type='button';b.style.setProperty('--chosen',tints[k]);i.style.background=tints[k];
     b.append(i,feelName(k));b.onclick=()=>act(k);return b
   }))
 }
 // 담은 바로 뒤인가: 제목을 보이고 [다시 고르기] 는 접는다
 function after(on){say.hidden=!on;say.textContent=on?T('capSaved'):'';$('undo').hidden=on;if(!on)$('save').textContent=T('save')}
 // 아무것도 고르거나 적지 않았으면 [건너뛰기], 하나라도 있으면 [남기기]
 const label=some=>{$('save').textContent=some?T('capKeep'):T('capSkip')};
 function fail(text,again){
   why.hidden=!text;why.replaceChildren();if(!text)return;
   why.append(makeNode('span','',text));
   if(again){const b=makeNode('button','',T('loadFailedRetry'));b.type='button';b.onclick=()=>{Reach.put($('detail').hidden?$('close'):$('save'));fail('');again()};why.append(b)}
   why.scrollIntoView({block:'nearest'})
 }
 // 이어 담기: 내 트리를 고르면 그 트리에 담긴다. 다시 누르면 새로 담기로 돌아간다. 하나라도 담은 뒤에는 바꾸지 않는다.
 function trees(rows,now,act){
   into.hidden=!rows.length;if(!rows.length){into.replaceChildren();return}
   const row=makeNode('div','capTrees');
   row.append(...rows.slice(0,12).map(t=>{
     const b=makeNode('button'),img=LT.pic(makeNode('img'),t.moments[0]);img.alt='';b.type='button';
     b.append(img,makeNode('span','',t.name));b.setAttribute('aria-pressed',String(t.key===now));b.onclick=()=>act(t.key===now?null:t);return b
   }));
   const had=into.querySelector('.capTrees')?.scrollLeft||0,held=into.contains(document.activeElement)?[...into.querySelectorAll('button')].indexOf(document.activeElement):-1;
   into.replaceChildren(makeNode('b','',T('capInto')),row);row.scrollLeft=had;if(held>=0)Reach.put(row.children[held])
 }
 return Object.freeze({none,mood,fill,after,label,fail,trees,shape:k=>glyphs[k]||'',mark:k=>'<b class="capDot" style="background:'+tints[k]+'"></b>'})
})();
