'use strict';
// #3063: 거르는 줄(디자인 v7.3 sift.js). 순간 · 트리 · 러비가 같은 자리에서 같은 모양을 쓴다.
//   첫 줄 = 순서 · 찾기 · 큰 단추, 둘째 줄 = 거르는 것(모두 · 나라 · 기간)과 보는 모양, 셋째 줄 = 지금 고른 기준 한 줄.
// 창은 열면 초점이 안으로, 닫으면 연 단추로 간다(lang.js 의 Reach).
const Sift=(()=>{
 const {el,button}=LT;let shut=null;
 // 새 글은 한국어 사전에만 먼저 들어온다. 고른 말에 아직 없으면 이미 옮겨진 가까운 말(spare)을 쓰고, 그것도 없으면 비운다.
 const say=(key,spare='',v)=>globalThis.LANG?.[key]?T(key,v):spare?T(spare,v):'';
 const num=n=>n<10000?String(n):new Intl.NumberFormat(document.documentElement.lang||'ko',{notation:'compact',maximumFractionDigits:1}).format(n);
 const close=()=>{const f=shut;shut=null;f?.()};
 // 단추 아래에 펼쳐지는 작은 목록. fill(menu,done) 이 안을 채우고 처음 초점을 둘 곳을 돌려준다.
 function pop(b,label,fill){
   if(b.getAttribute('aria-expanded')==='true'){close();return}
   close();
   const m=el('div','siftMenu');m.setAttribute('role','dialog');m.ariaLabel=label;
   const first=fill(m,()=>{close();b.focus({preventScroll:true})});
   document.body.append(m);b.setAttribute('aria-expanded','true');
   const r=b.getBoundingClientRect(),foot=innerWidth<=760?72:12,below=innerHeight-r.bottom-foot-6,above=r.top-12,up=below<200&&above>below;
   m.style.maxHeight=Math.max(132,Math.min(460,up?above:below))+'px';
   m.style.left=Math.max(10,Math.min(innerWidth-m.offsetWidth-10,r.left))+'px';
   m.style.top=(up?Math.max(8,r.top-6-m.offsetHeight):r.bottom+6)+'px';
   const away=e=>{if(!m.contains(e.target)&&!b.contains(e.target))close()},gone=e=>{if(!m.contains(e.target))close()},wide=innerWidth,size=()=>{if(innerWidth!==wide)close()};
   document.addEventListener('pointerdown',away,true);addEventListener('resize',size);document.addEventListener('scroll',gone,true);
   shut=()=>{document.removeEventListener('pointerdown',away,true);removeEventListener('resize',size);document.removeEventListener('scroll',gone,true);Reach.gone(m);m.remove();b.setAttribute('aria-expanded','false')};
   Reach.row(m,'.siftItem');Reach.small(m,b,close,first?.()||m.querySelector('[aria-pressed=true]'))
 }
 const item=(k,name,desc,on,go)=>{const x=button('siftItem','',go);x.dataset.k=k;x.setAttribute('aria-pressed',String(on));x.append(el('b','',name));if(desc)x.append(el('small','',desc));return x};
 function drop(label,rows,now,set){
   const b=button('siftDrop','',()=>pop(b,label,(m,done)=>{m.append(...rows.map(([k,name,desc])=>item(k,name,desc,k===now(),()=>{done();set(k);paint()})))}));
   const paint=()=>{const i=Math.max(0,rows.findIndex(r=>r[0]===now()));b.replaceChildren(el('span','',rows[i][1]));b.classList.toggle('on',i>0);b.ariaLabel=label+': '+rows[i][1]};
   b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');paint();b.paint=paint;return b
 }
 // 나라: 공개 트리가 있는 나라만, 많은 차례. 수는 서버가 지금 보는 사람에게 보여 줄 수 있는 트리만 센 것이다.
 function lands(now,set){
   const name=c=>Lands.name(c),every=()=>say('siftLand','country');
   const b=button('siftDrop land','',()=>pop(b,T('country'),(m,done)=>{
     const form=el('label','siftSeek'),inp=el('input'),list=el('div','siftList');let rows=null,bad=false;
     inp.type='search';inp.placeholder=inp.ariaLabel=say('siftLandFind','search');inp.autocomplete='off';form.append(inp);m.classList.add('lands');m.append(form,list);
     const pick=c=>{done();set(c);paint()};
     const draw=()=>{
       if(bad){list.replaceChildren(el('p','',T('listLoadFailed')),button('line small',T('loadFailedRetry'),load));return}
       const q=inp.value.trim().toLowerCase(),all=(rows||[]).filter(([c])=>!q||name(c).toLowerCase().includes(q));
       list.replaceChildren(...(q?[]:[item('',every(),'',!now(),()=>pick(''))]),...all.map(([c,n])=>item(c,name(c),n==null?'':num(n),c===now(),()=>pick(c))));
       if(!rows)list.append(el('p','',T('loadingDots')));else if(!all.length)list.append(el('p','',q?say('siftLandNone','nothingFound'):T('noTrees')))
     };
     async function load(){bad=false;rows=null;draw();try{rows=await Pool.lands()}catch{bad=true}if(m.isConnected||!rows)draw()}
     inp.oninput=draw;load();return ()=>Reach.quiet()?list.querySelector('button'):inp
   }));
   const paint=()=>{const c=now();b.replaceChildren(el('span','',c?name(c):every()));b.classList.toggle('on',!!c);b.ariaLabel=T('country')+': '+b.textContent};
   b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');paint();b.paint=paint;return b
 }
 // host: 순서 단추를 둘 자리(없으면 새로 만든다). side: 보는 모양. count: 개수 글
 function bar({sorts,now,set,host=null,cls='',form,go,drops=[],side,count}){
   const w=el('div','sift'),top=el('div','siftTop'),low=el('div','siftLow'),foot=el('div','siftFoot'),line=el('p','siftSay'),s=el('span','swap siftSort'+(cls?' '+cls:'')),l=el('span','siftDrops');
   s.setAttribute('role','group');s.setAttribute('aria-label',T('sortLabel'));
   s.append(...sorts.map(([k,t])=>{const b=button('',t,()=>{close();if(now()===k)return;set(k);paint()});b.dataset.k=k;return b}));
   const paint=()=>s.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===now())));paint();
   if(host){host.classList.add('siftHost');host.replaceChildren(s)}
   if(form)form.classList.add('siftFind');
   top.append(...[host||s,form,go].filter(Boolean));l.append(...drops);low.append(...[drops.length?l:null,side].filter(Boolean));low.hidden=!low.children.length;
   foot.append(...[line,count].filter(Boolean));w.append(top,low,foot);
   return {node:w,paint,tell(text){line.textContent=text||'';line.hidden=!text}}
 }
 // 앞의 셋: 받은 수가 있는 것만 큰 차례로 골라 맨 앞에 세우고 1 · 2 · 3 을 붙인다.
 const front=(rows,score)=>{const top=rows.filter(x=>score(x)>0).sort((a,b)=>score(b)-score(a)).slice(0,3);return {rows:[...top,...rows.filter(x=>!top.includes(x))],n:top.length}};
 const pin=(node,i,n)=>{if(i<n){node.classList.add('rk3');const b=el('b','rkN',String(i+1));b.dataset.n=i+1;node.append(b)}return node};
 return {say,num,drop,lands,bar,close,front,pin}
})();
