// #3000 묶음 C: 길(감정 길) — 트리의 보기 하나(2판 path.js · 4판 지시서 95-9).
//   담은 날짜마다 점 하나. 점의 크기 = 그날 담은 영상 수, 점 아래 = 그날 적은 말(그날 첫 메모의 첫 줄), 그 아래 = 날짜 · 수.
//   날짜 사이가 90일 넘게 비면 점선과 쉰 기간만 적는다. 점을 누르면 아래에 그날 영상 썸네일 4개(나머지는 [더 보기]).
//   없어진 영상(썸네일이 회색 기본 그림으로 오는 것)은 그날 안에서 뒤로 보낸다.
// 다른 보기와 달리 그림자 안이 아니라 #treeShape 바로 안에 그린다(pan5.css 규칙을 그대로 쓴다).
export function register(){
 const {el,button}=LT,DAY=864e5,DEAD=new Set();
 const dayOf=ms=>{if(!ms)return '';const d=new Date(ms),p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
 const short=k=>k?k.slice(2).replaceAll('-','.'):'';
 const rest=(a,b)=>{const [y1,m1,d1]=a.split('-').map(Number),[y2,m2,d2]=b.split('-').map(Number),all=(y2-y1)*12+m2-m1-(d2<d1?1:0),y=Math.floor(all/12),m=all%12;return y&&m?T('restYM',{y,m}):y?T('restY',y):T('restM',Math.max(1,m))};
 function groups(items){
  const by=new Map;
  items.forEach((m,i)=>{const k=dayOf(m.at);let g=by.get(k);if(!g){g={day:k,idx:[],feel:''};by.set(k,g)}g.idx.push(i);if(!g.feel)g.feel=String(m.memo||'').split('\n')[0].trim()||m.note||''});
  return [...by.values()].sort((a,b)=>(a.day||'9').localeCompare(b.day||'9'))
 }
 SHAPES.path={name:T('pathView'),draw(host,tree,o){
  const items=tree.items,gs=groups(items),sel=gs.findIndex(g=>g.idx.includes(o.selected)),sign=[tree.key,items.length].join(' ');
  if(host.pathSign!==sign){host.pathSign=sign;host.pathOpen=null;host.pathMore=false;host.pathLeft=null}
  if(host.pathSel!==sel){host.pathSel=sel;host.pathOpen=null;host.pathMore=false}      // 재생이 다른 날로 넘어가면 그날을 편다
  const open=clamp(host.pathOpen??Math.max(0,sel),0,Math.max(0,gs.length-1)),max=Math.max(1,...gs.map(g=>g.idx.length));
  const was=host.querySelector('.pathTrack');if(was)host.pathLeft=was.scrollLeft;
  const box=el('div','pathView'),track=el('div','pathTrack'),day=el('div','pathDay'),foot=el('div','pathFoot');
  // 맨 앞은 처음 빠진 날(첫 순간을 담은 날), 순간마다 담은 날짜
  const fell=Math.min(...[tree.firstSavedAt,...items.map(m=>m.at)].filter(x=>x>0));
  if(isFinite(fell)){const st=el('div','pathStart');st.append(el('i','','♥'),el('b','',T('firstFellDay')),el('small','',short(dayOf(fell))));track.append(st)}
  gs.forEach((g,k)=>{
   if(k&&g.day&&gs[k-1].day&&(Date.parse(g.day)-Date.parse(gs[k-1].day))/DAY>90){const tie=el('i','pathRest');tie.append(el('span','',rest(gs[k-1].day,g.day)));track.append(tie)}
   const b=button('pathDot','',()=>{host.pathOpen=k;host.pathMore=false;host.again()},LT.list(short(g.day),g.feel)),dot=el('i','');
   dot.style.setProperty('--d',Math.round(14+30*Math.sqrt(g.idx.length/max))+'px');
   b.append(dot,el('b','',g.feel),el('small','',LT.list(short(g.day),String(g.idx.length))));b.setAttribute('aria-pressed',k===open);b.classList.toggle('now',k===sel);track.append(b)
  });
  // 그날의 영상: 없어진 영상은 뒤로
  const g=gs[open],order=g?[...g.idx.filter(i=>!DEAD.has(items[i].id)),...g.idx.filter(i=>DEAD.has(items[i].id))]:[],n=host.pathMore?order.length:Math.min(4,order.length);
  day.append(...order.slice(0,n).map(i=>{
   const m=items[i],b=button('pathPic','',()=>o.onPick(i),m.label||T('momentNo',i+1)),img=el('img');
   img.alt='';img.loading='lazy';img.draggable=false;img.src='https://i.ytimg.com/vi/'+String(m.id).replace(/[^\w-]/g,'')+'/mqdefault.jpg';
   img.onload=()=>{if(img.naturalWidth<=120&&!DEAD.has(m.id)){DEAD.add(m.id);clearTimeout(host.pathFix);host.pathFix=setTimeout(()=>{if(host.dataset.shape==='path'&&host.again)host.again()},120)}};
   b.append(img);if(m.at)b.append(el('small','pathWhen',short(dayOf(m.at))));b.setAttribute('aria-pressed',i===o.selected);b.classList.toggle('gone',DEAD.has(m.id));return b}));
  if(order.length>n)foot.append(button('line',T('showMore'),()=>{host.pathMore=true;host.again()}));
  // 따라 걷기: 남의 공개 트리에서만
  if(!o.onLook&&tree.key){
   const walks=readJson('walks',{}),at=+walks[tree.key]||0;
   if(tree.key in walks&&o.selected>at){walks[tree.key]=o.selected;storeLocal('walks',JSON.stringify(walks))}
   foot.append(button('yes',T(tree.key in walks?'keepWalking':'walkThisPath'),()=>{const w=readJson('walks',{}),from=clamp(+w[tree.key]||0,0,items.length-1);w[tree.key]=from;storeLocal('walks',JSON.stringify(w));o.onPick(from)}))
  }
  box.append(track,day,foot);host.lime=null;host.replaceChildren(box);
  const lit=track.querySelector('[aria-pressed=true]');
  if(host.pathLeft!=null)track.scrollLeft=host.pathLeft;
  if(lit&&(lit.offsetLeft<track.scrollLeft||lit.offsetLeft+lit.offsetWidth>track.scrollLeft+track.clientWidth))track.scrollLeft=lit.offsetLeft-track.clientWidth/2+lit.offsetWidth/2
 }};
}
