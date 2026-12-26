'use strict';
// 확정 디자인 v7.12 의 pages.js 그대로(그림책의 [메모만 읽기]). 폭 761px 이상의 그림책에서만 단추가 나온다.
// 메모만으로: 편지지 · 일기장 · 낭독(4판 · 지시서 95-9). 책 모양의 단추 셋이 연다. 영상은 틀지 않고 이 트리에 남긴 메모만 날짜순으로 보인다.
//   편지지: 줄 있는 크림색 종이. 첫 줄 "○○에게,", 메모를 날짜순으로 이어 쓰고, 끝 줄 "— 첫 날짜부터, 이름".
//   일기장: 날짜 + 한 줄씩, 두 단(폰은 한 단).
//   낭독: 검은 화면, 뒤에 그 순간의 썸네일이 흐리게, 가운데 메모 한 줄씩(한 줄 2.6초, 앞에 작은 날짜). 아래 멈춤 단추 하나. 소리는 없다.
//   글꼴: fonts 폴더에 손글씨 느낌 글꼴이 없어 Pretendard 다. 글꼴이 생기면 pan5.css 의 --hand 한 줄만 바꾸면 된다.
const MemoPages=(()=>{
 // 6판(95-14 3·4): 편지지 · 일기장은 "이어 쓰기" 하나로 합쳤다 — 순간마다 남긴 메모가 트리의 순서대로 한 장에 이어지고, 메모를 누르면 그 순간으로 간다.
//   낭독은 ‹ › 단추와 옆으로 밀기로 넘긴다(← → 키도).
 const {el,button}=LT,LINE=2600,KINDS=['flow','read'];
 let box=null,timer=0;
 const p2=n=>String(n).padStart(2,'0'),day=ms=>{if(!ms)return '';const d=new Date(ms);return d.getFullYear()+'.'+p2(d.getMonth()+1)+'.'+p2(d.getDate())};
 // 날짜순의 메모 줄: [{at, day, text, m}]
 function lines(t){
   const out=[];
   for(const m of [...t.moments].filter(m=>m.memo).sort((a,b)=>(a.at||0)-(b.at||0)))for(const s of String(m.memo).split('\n')){const text=s.trim();if(text)out.push({at:m.at||0,day:day(m.at),text,m})}
   return out
 }
 // 이 트리의 사람: "○○에게 …" 라는 이름이면 그 사람, 아니면 순간에 가장 많이 적힌 사람, 그것도 없으면 트리 이름
 function whom(t){
   const m=/^(.+?)에게/.exec(t.name||'');if(m)return m[1].trim();
   const n=new Map;for(const x of t.moments)for(const p of x.people||[])n.set(p,(n.get(p)||0)+1);
   const top=[...n].sort((a,b)=>b[1]-a[1])[0]?.[0]||'';return top?People.name(top)||top:t.name||''
 }
 const me=t=>{const w=t.mine?Store.nick:t.who||'';return w.startsWith('lemon:')?'':w};
 // 6판: 메모가 아직 없으면 종류마다 예시 메모 하나(이 트리의 첫 순간에 붙인 것처럼). 저장하지 않는다.
 function sample(t,k){const m=t.moments.find(x=>!x.out)||t.moments[0],at=Date.now();return [{at,day:day(at),text:T({flow:'memoSampleLetter',read:'memoSampleRead'}[k]),m}]}
 function close(){clearInterval(timer);timer=0;if(box){const b=box;box=null;if(b.open)b.close();b.remove()}}
 // 공통 뒤로 가기는 열린 창만 닫는다. 남은 낭독과 창의 자리도 함께 거둔다.
 window.addEventListener('popstate',close);
 window.addEventListener('pagehide',close);
 function open(kind='flow'){
   if(kind==='letter'||kind==='diary')kind='flow';
   const t=TreePage.tree;if(!t)return;const rows=lines(t);
   if(!rows.length){LT.toast(T('noNotesYet'));return}
   close();TreePage.rest();
   box=el('dialog','memoPages');const head=el('header'),tabs=el('span','swap'),x=button('round','✕',close,T('close')),body=el('div','mpBody');
   const show=k=>{clearInterval(timer);timer=0;kind=k;[...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',KINDS[i]===k));box.dataset.kind=k;const r=rows.length?rows:sample(t,k);box.classList.toggle('mpSample',!rows.length);body.replaceChildren(({flow,read})[k](t,r))};
   tabs.append(button('',T('memoFlow51'),()=>show('flow')),button('',T('memoRead51'),()=>show('read')));
   head.append(tabs,x);box.append(head,body);box.addEventListener('cancel',e=>{e.preventDefault();close()});
   document.body.append(box);box.showModal();show(KINDS.includes(kind)?kind:'flow')
 }
 // 이어 쓰기: 순간의 차례대로 메모를 한 장에 잇는다. 한 덩이 = 한 순간(번호 · 날짜 + 메모). 누르면 닫고 그 순간을 튼다.
 function flow(t,rows){
   const page=el('article','mpFlow'),to=whom(t),name=me(t);
   if(to)page.append(el('p','mpTo',T('dearX',to)));
   const real=t.moments.map((m,i)=>({m,i})).filter(x=>x.m.memo&&String(x.m.memo).trim());
   const pieces=real.length?real.map(x=>({m:x.m,i:x.i,day:day(x.m.at),text:String(x.m.memo).trim()})):rows.map(r=>({m:r.m,i:t.moments.indexOf(r.m),day:r.day,text:r.text}));
   for(const p of pieces){
     const b=button('mpPiece','',()=>{close();if(p.m?.momentKey)TreePage.play(p.m.momentKey)},T('memoFlowGo'));
     b.append(el('small','',(p.i+1)+(p.day?' · '+p.day:'')),...p.text.split('\n').filter(Boolean).map(x=>el('span','',x)));page.append(b)
   }
   const first=pieces.map(p=>p.day).filter(Boolean).sort()[0]||'';
   page.append(el('p','mpFrom','— '+(name?LT.list(T('sinceX',first),name):T('sinceX',first))));
   return page
 }
 function read(t,rows){
   const stage=el('div','mpRead'),back=el('img'),when=el('small',''),line=el('p',''),pause=button('round mpPause','Ⅱ',()=>run(!timer),T('pause'));
   const prev=button('round mpPrev','‹',()=>go(-1),T('readPrev')),next=button('round mpNext','›',()=>go(1),T('readNext')),count=el('b','mpCount');
   back.alt='';back.draggable=false;stage.append(back,when,line,prev,next,count,pause);
   let i=-1;
   const put=()=>{const r=rows[i];if(!r)return;if(back.dataset.k!==r.m.momentKey){back.dataset.k=r.m.momentKey;LT.pic(back,{...r.m,thumb:true});back.alt=''}
     when.textContent=r.day;line.textContent=r.text;count.textContent=(i+1)+' / '+rows.length;prev.disabled=i<=0;next.disabled=i>=rows.length-1;if(!reduced()){line.classList.remove('in');void line.offsetWidth;line.classList.add('in')}};
   // 손으로 넘기기: 넘긴 줄에서 다시 2.6초씩 흐른다(멈춰 있었으면 멈춘 채).
   function go(d){const j=Math.max(0,Math.min(rows.length-1,i+d));if(j===i)return;i=j;put();if(timer){clearInterval(timer);timer=setInterval(step,LINE)}}
   let sx=null;
   stage.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;sx=e.clientX});
   stage.addEventListener('pointerup',e=>{if(sx===null)return;const dx=e.clientX-sx;sx=null;if(Math.abs(dx)>48)go(dx<0?1:-1)});
   stage.addEventListener('pointercancel',()=>{sx=null});
   box.onkeydown=e=>{if(box?.dataset.kind!=='read')return;if(e.key==='ArrowRight'){e.preventDefault();go(1)}else if(e.key==='ArrowLeft'){e.preventDefault();go(-1)}};
   const step=()=>{if(i>=rows.length-1){run(false);return}i++;put()};
   function run(on){clearInterval(timer);timer=0;if(on){if(i>=rows.length-1)i=-1;step();timer=setInterval(step,LINE)}pause.textContent=on?'Ⅱ':'▶';pause.ariaLabel=T(on?'pause':'resumeRead');line.classList.toggle('held',!on)}
   run(true);return stage
 }
 return {open,close,get on(){return !!box}}
})();
