'use strict';
// #3063 M2: 5.1 검색 규칙 — v6.17 site.js 의 Topic 을 /v51/ 갈래로 둔다.
// 순간·트리 검색이 같은 규칙을 쓴다(제목·한마디·영상 제목·사람 이름).
const Topic=(()=>{
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
 const groups=[['ai','인공지능','인공 지능','에이아이','artificial intelligence','chatgpt','챗gpt','챗지피티','llm','생성형 ai'],['영어공부','영어 공부','영어','english'],['음악','music','뮤직비디오','mv'],['주식','stocks','stock'],['부동산','real estate','주택담보대출','mortgage'],['공부','학습','강의','study','lesson']];
 const contains=(s,q)=>/^[a-z]{1,3}$/.test(q)?new RegExp('(?:^|[^a-z])'+q+'(?=$|[^a-z])').test(s):s.includes(q);
 function query(raw){
   const q=norm(raw).replace(/^#\s*/,'');
   if(!q)return ()=>true;
   const group=groups.find(g=>g[0]===q||g[1]===q||(g[0]==='ai'&&['인공 지능','에이아이','artificial intelligence'].includes(q)));
   const terms=(group?[q]:q.split(' ')).map(v=>group||groups.find(g=>g[0]===v||g[1]===v)||[v]);
   return (...fields)=>{const text=fields.map(norm).join(' ');return terms.every(set=>set.some(v=>contains(text,v)))}
 }
 function field(form,input){
   const glass=document.createElement('i');glass.setAttribute('aria-hidden','true');glass.innerHTML=icon('find');
   input.placeholder=input.ariaLabel=T('search');form.prepend(glass);
 }
 return {query,field}
})();
