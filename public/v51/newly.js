'use strict';
// #3063 오늘 담은 것(디자인 v7.3 newly.js). 서버 #3133 의 '더 담은 때'(moment.put)로 내 트리에만 보인다.
// 트리를 처음 만들 때 함께 담긴 순간은 세지 않는다 — 있던 트리에 더 담은 것만이다. 남의 트리에는 서버도 이 값을 주지 않는다.
const Newly=(()=>{
 const today=()=>{const d=new Date();d.setHours(0,0,0,0);return +d};
 const isNew=(t,m)=>Number.isFinite(m?.put)&&m.put>=today()&&m.put<=Date.now()+120000&&m.put>(t.firstSavedAt||0)+1000;
 const of=t=>!t?.mine||t.mix||t.draft?[]:t.moments.map((m,i)=>isNew(t,m)?i:-1).filter(i=>i>=0);
 const go=LT.button('line','',null);go.id='seeNew';go.hidden=true;$('seeCount').after(go);
 const mark=LT.el('i','putToday',T('todayPut'));mark.hidden=true;      // 지금 순간 옆의 노란 표. 도장(order.js) 앞에 선다
 // tree.js 가 다시 그릴 때마다 부른다. 단추는 오늘 담은 순간을 차례로 돈다.
 function paint(t,at,pick){
   const rows=of(t);go.hidden=!rows.length;go.textContent=rows.length?T('todayN',rows.length):'';
   go.onclick=()=>pick(rows.find(i=>i>at)??rows[0]);
   mark.hidden=!rows.includes(at);if(!mark.isConnected)$('orderRow')?.prepend(mark)
 }
 return {of,paint}
})();
