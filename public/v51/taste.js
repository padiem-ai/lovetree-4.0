'use strict';
// #3063 내 취향(디자인 122 · 138번): 사람 · 분야 · 느낌. 내가 담은 순간에서 저절로 세고, 손으로 더하고 뺀다. AI 가 아니라 세는 것이다.
//   고른 것은 이 기기에만 둔다(서버에 계정마다 둘 자리가 아직 없다). 한 기기를 여럿이 써도 섞이지 않게 이름마다 따로 둔다.
//   열쇠: p:사람 · f:분야 · m:느낌. 저장하는 것은 손으로 켠 것(on)과 끈 것(off)뿐이라, 손대지 않고 닫거나 [다 골랐어요]를 눌러도 저절로 들어온 것은 빠지지 않는다.
const Taste=(()=>{
 const {el,button}=LT,PLACE='taste51';
 const KPOP=/방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스키즈|스트레이키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
 // 트리 이름 · 주제 · 영상 제목 · 한마디에 든 말로 가른다. K팝에 든 것은 음악에 다시 넣지 않는다.
 const FIELDS=new Map([
  ['kpop',{say:()=>T('taste_f_kpop'),find:KPOP}],
  ['music',{say:()=>T('taste_f_music'),find:/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video/i}],
  ['drama',{say:()=>T('taste_f_drama'),find:/드라마|영화|배우|명장면|drama|movie|film|actor|디카프리오/i}],
  ['fun',{say:()=>T('taste_f_fun'),find:/예능|ㅋㅋ|웃긴|웃참|웃은|브이로그|vlog|먹방|요리|여행|funny|리액션|reaction/i}],
  ['sport',{say:()=>T('taste_f_sport'),find:/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi/i}],
  ['anime',{say:()=>T('taste_f_anime'),find:/애니|게임|지브리|\banime\b|\bgame(play)?\b|ghibli/i}],
  ['nature',{say:()=>T('taste_f_nature'),find:/고양이|강아지|멍멍|야옹|판다|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i}],
  ['study',{say:()=>T('taste_f_study'),find:/공부|강의|수업|영어|인공지능|lecture|study|lesson|chatgpt|language model|\bLLM\b/i}],
  ['money',{say:()=>T('taste_f_money'),find:/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i}]
 ]);
 const name=k=>{const v=k.slice(2);return k[0]==='p'?People.name(v):k[0]==='f'?FIELDS.get(v)?.say()||'':k[0]==='m'?Feel51.feelName(+v):''};
 function fits(k,m,t){
  const v=k.slice(2);
  if(k[0]==='p')return People.of(m).includes(v);
  if(k[0]==='m')return Feel51.mood(m)===+v;
  const say=[t.name,t.subject,m.videoTitle,m.note].filter(Boolean).join(' ');
  return !!FIELDS.get(v)?.find.test(say)&&!(v==='music'&&KPOP.test(say))
 }
 // ---------- 이 기기에 둔 것 ----------
 const good=k=>typeof k==='string'&&/^[pfm]:/.test(k)&&!!name(k),book=()=>new Map(Object.entries(readJson(PLACE,{})||{}));
 function saved(){const v=book().get(Store.nick)||{},some=x=>Array.isArray(x)?x.filter(good):[];return {on:some(v.on),off:some(v.off),asked:!!v.asked}}
 // 정말 적혔는지 다시 읽어 본다. 저장 칸이 막힌 브라우저에서는 거짓을 돌려준다.
 function keep(next){
  const all=book();all.set(Store.nick,{...saved(),...next});const text=JSON.stringify(Object.fromEntries(all));storeLocal(PLACE,text);
  try{return localStorage.getItem('lt72.'+PLACE)===text}catch{return false}
 }
 // ---------- 세기 ----------
 function count(own=Store.trees){
  const n=new Map(),add=k=>n.set(k,(n.get(k)||0)+1);
  for(const t of own)for(const m of t.moments){
   if(m.out)continue;
   for(const p of new Set(People.of(m)))add('p:'+p);
   for(const f of FIELDS.keys())if(fits('f:'+f,m,t))add('f:'+f);
   const k=Feel51.mood(m);if(k<5)add('m:'+k)
  }
  return n
 }
 function auto(n=count()){
  const top=(c,most,least)=>[...n].filter(([k,v])=>k[0]===c&&v>=least).sort((a,b)=>b[1]-a[1]).slice(0,most).map(x=>x[0]);
  return [...top('p',5,1),...top('f',2,3),...top('m',1,3)]
 }
 // 지금의 취향: 손으로 고른 것이 먼저, 그다음 저절로 들어온 것(뺀 것은 빼고)
 function keys(n){const s=saved();return [...new Set([...s.on,...auto(n).filter(k=>!s.off.includes(k))])]}
 // ---------- 고르는 창 ----------
 let pool=[],box=null;
 const things=()=>[...pool,...[...Store.trees,...SITE.trees].flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t})))];
 function open(first=false){
  if(box)return;
  const n=count(),self=auto(n),s=saved(),on=new Set(keys(n)),touched=new Set(),all=things(),home=Reach.mark(()=>edit);
  const d=box=el('dialog','tasteBox'),h=el('h2','',T(first?'taste_ask':'taste_title'));h.id='tasteTitle';d.setAttribute('aria-labelledby',h.id);
  const chip=k=>{
   const b=button('',name(k),()=>{on.has(k)?on.delete(k):on.add(k);touched.add(k);d.querySelectorAll('[data-k="'+k+'"]').forEach(x=>x.setAttribute('aria-pressed',on.has(k)))});
   b.dataset.k=k;b.setAttribute('aria-pressed',on.has(k));if(n.get(k))b.append(el('small','',String(n.get(k))));return b
  };
  const part=(title,say,list,seek)=>{
   if(!list.length)return '';
   const x=el('section'),t=el('h3','',title),g=el('div','tasteChips');if(say)t.append(el('small','',say));g.append(...list.map(chip));x.append(t);
   if(seek){const i=el('input','tasteSeek');i.type='search';i.placeholder=i.ariaLabel=T('taste_seek');i.oninput=()=>{const q=i.value.trim().toLowerCase();g.querySelectorAll('button').forEach(b=>b.hidden=!!q&&!b.textContent.toLowerCase().includes(q))};x.append(i)}
   x.append(g);return x
  };
  const folks=People.all().map(id=>'p:'+id).filter(k=>on.has(k)||all.some(x=>fits(k,x.m,x.t))).sort((a,b)=>(n.get(b)||0)-(n.get(a)||0));
  const head=el('header'),main=el('div','tasteMain'),foot=el('footer'),fail=el('p','tasteFail');fail.setAttribute('role','alert');fail.hidden=true;
  head.append(h,button('mnX','✕',()=>d.close(),T('close')));
  main.append(el('p','tasteSay',T(first?'taste_askSay':'taste_say')),part(T('taste_auto'),T('taste_autoSay'),self),part(T('taste_field'),'',[...FIELDS.keys()].map(f=>'f:'+f)),part(T('taste_feel'),'',[0,1,2,3,4].map(k=>'m:'+k)),part(T('taste_people'),'',folks,folks.length>8));
  const done=button('yes',T('taste_done'),()=>{
   const next={on:s.on.filter(k=>on.has(k)),off:s.off.filter(k=>!on.has(k))};
   for(const k of touched){if(on.has(k)){if(!self.includes(k)&&!next.on.includes(k))next.on.push(k)}else if(self.includes(k)&&!next.off.includes(k))next.off.push(k)}
   if(keep({...next,asked:true})){d.close();Home.draw();return}
   fail.textContent=T('taste_saveFail');fail.hidden=false;done.textContent=T('loadFailedRetry')
  });
  foot.append(fail);if(first)foot.append(button('later',T('taste_later'),()=>d.close()));foot.append(done);
  d.append(head,main,foot);
  d.onclick=e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()};
  const away=()=>d.close();addEventListener('popstate',away);
  d.onclose=()=>{removeEventListener('popstate',away);box=null;d.remove();Reach.back(home,true)};
  document.body.append(d);d.showModal();h.tabIndex=-1;h.focus()
 }
 // 처음 한 번만 묻는다: 담은 것이 아직 적은 사람이 홈에 왔고, 다른 창이 떠 있지 않을 때. 답하지 않고 닫아도 다시 묻지 않는다.
 function ask(){
  if(!Store.nick||Store.trees.length>1||saved().asked||location.pathname.replace(/^\/v51/,'').replace(/\/$/,'')||$('flow').hidden||$('myhome').hidden||document.querySelector('dialog[open],#askBox:not([hidden])')||document.activeElement&&document.activeElement!==document.body)return;      // 이미 무언가 하고 있으면 끼어들지 않고 다음에 묻는다
  const s=saved();keep({asked:true});if(s.on.length||s.off.length)return;
  open(true)
 }
 // ---------- 홈의 한 줄: 취향 칩을 바꾸면 다른 러비가 담은 순간이 바뀐다 ----------
 const row=el('section','lane'),top=el('header'),title=el('h2','',T('taste_title')),edit=button('tasteEdit',T('taste_edit'),()=>open()),chips=el('div','tasteChips'),why=el('p','laneWhy'),rail=el('div','rail');
 row.id='laneTaste';row.hidden=true;title.id='laneTasteName';chips.setAttribute('role','group');chips.setAttribute('aria-labelledby',title.id);
 top.append(title,edit);row.append(top,chips,why,rail);$('laneTrees').before(row);
 let now='';
 function hide(){row.hidden=true;rail.replaceChildren();chips.replaceChildren()}
 // others = 다른 러비의 공개 트리. 못 불러왔으면 null 이고, 그때는 고치는 단추만 남긴다.
 function paint(others){
  if(!Store.nick)return hide();
  const n=count(),s=saved(),mine=new Set(Store.trees.flatMap(t=>t.moments.map(m=>m.id))),list=[];
  pool=(others||[]).flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t})));
  if(others)for(const k of keys(n)){
   const had=new Set(mine),per=new Map();
   const ms=pool.filter(x=>fits(k,x.m,x.t)).sort((a,b)=>(b.m.likes||0)-(a.m.likes||0)).filter(x=>{const c=per.get(x.t.who)||0;if(c>2||had.has(x.m.id))return false;had.add(x.m.id);per.set(x.t.who,c+1);return true});
   if(ms.length||s.on.includes(k))list.push({k,ms})
  }
  row.hidden=false;edit.textContent=T(keys(n).length?'taste_edit':'taste_pick');
  chips.hidden=rail.hidden=!list.length;why.textContent='';why.hidden=!others;
  if(!list.length){chips.replaceChildren();rail.replaceChildren();if(others)why.textContent=T(keys(n).length?'taste_quiet':'taste_empty');return}
  const show=k=>{
   const c=list.find(x=>x.k===k)||list[0];now=c.k;
   chips.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===now));
   why.textContent=c.ms.length?n.get(now)&&!s.on.includes(now)?T('taste_whyN',{n:n.get(now)}):T('taste_why'):T('taste_none');
   rail.replaceChildren(...(c.ms.length?c.ms.slice(0,15).map(x=>Home.momentCard(x.t,x.m)):[button('tasteNone','+ '+T('taste_first'),()=>Composer.open())]));rail.scrollLeft=0
  };
  chips.replaceChildren(...list.map(({k})=>{const b=button('',name(k),()=>show(k));b.dataset.k=k;return b}));show(now)
 }
 return {name,fits,count,auto,keys,saved,open,ask,paint,hide}
})();
