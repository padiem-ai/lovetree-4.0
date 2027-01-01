'use strict';
// 넓은 화면(폭 761px 이상이면서 높이 551px 이상): 전체 보기의 아래 줄과 메모의 종이(확정 디자인 v7.12 의 feel.js 의 seatBar · bigBar · paper.js), 순간 단추 줄(39)을 옮겼다.
//   아래 줄: 번호와 한마디 · 느낌 · 메모 쓰는 칸 · [댓글] · [종이] · [크게]. 메모는 적고 다른 곳을 누르면 남는다. 디자인에 없는 [댓글]은 하던 일 그대로 여기에 둔다.
//   종이 열 가지는 속마음의 모양 · 종류(look12.js)와 같은 값이다: 주인이 고르면 그 순간의 look(looks.mv[순간]=[모양,종류])에 남고, 그 트리를 보는 사람에게도 같은 종이로 보인다. 남이 고른 종이는 그 화면에서만 바뀌고 저장하지 않는다(#3376).
//   순간 단추 줄의 영상 바꾸기(⇄)는 ease51.js 의 swapFilm · canSwap 을 부른다: 새 순간으로 갈아 끼우고 자리와 차례만 그대로다.
const BigWide=(()=>{
 const {el,button}=LT,{mood,feelName,tints}=Feel51,on=()=>TreeWide.on(),page=$('treePage'),MOST=2000;
 const SET=[['','bw_p0'],['pink','bw_p1'],['sky','bw_p2'],['mint','bw_p3'],['lilac','bw_p4'],['white','bw_p5'],['line','bw_p6'],['grid','bw_p7'],['flower','bw_p8'],['night','bw_p9']];
 const own=t=>!!t&&!!t.mine&&!t.mix,canWrite=t=>!!t&&!t.mix&&(t.mine||!t.key);
 // 종이의 값은 속마음의 모양 · 종류(look12.js) 한 벌을 쓴다(첫 문서에는 넣지 않고 넓은 트리를 그릴 때 받는다).
 let Look=null,lookJob=null;const getLook=()=>lookJob??=import('/v51/look12.js').then(async got=>{await got.ready;Look=got;try{if(on()&&TreePage.tree&&!page.hidden)sync(TreePage.tree,TreePage.now)}catch{}return got},err=>{lookJob=null;throw err});
 // ---------- 아래 줄 ----------
 const bar=el('div'),name=el('b'),memo=el('textarea'),tools=el('span','ppTools'),talk=button('bwTalk',T('comment'),()=>api.talk?.());bar.id='bigBar';bar.hidden=true;
 memo.rows=1;memo.maxLength=MOST;memo.placeholder=memo.ariaLabel=T('bw_memo');
 const paperB=button('',T('bw_paper'),()=>read(TreePage.now?.momentKey,true),T('bw_paperSay')),bigB=button('',T('bw_big'),()=>read(TreePage.now?.momentKey),T('bw_bigSay'));for(const b of [talk,paperB,bigB])b.type='button';
 tools.append(talk,paperB,bigB);bar.append(name,memo,tools);$('treeShape').after(bar);
 let api={},key='',home=null,paperTree=null,paperView=null;
 // 글을 저장하면 초 표시도 제 줄을 따라간다
 async function keep(t,x,text){text=String(text||'').trim();if(!x||!canWrite(t)||text===(x.memo||''))return;await Memo.put(t,x,text,NoteWide.moved(x.memo||'',text,x.ticks));if(TreePage.tree===t)TreePage.repaint()}
 const tall=()=>{memo.style.height='';if(document.activeElement===memo)memo.style.height=Math.min(132,memo.scrollHeight)+'px'};
 memo.addEventListener('focus',tall);memo.addEventListener('input',tall);
 memo.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'||e.key==='Enter'&&!e.shiftKey){e.preventDefault();memo.blur()}e.stopPropagation()});
 memo.addEventListener('blur',()=>{tall();if(home&&key)void keep(home,home.moments.find(x=>x.momentKey===key),memo.value)});
 function draw(t,m,big){
  sync(t,m);const show=on()&&!!big&&!!t&&!!m;bar.hidden=!show;const pill=$('feelNow');
  if(!show){if(pill.parentNode===bar)$('seeLine').after(pill);key='';home=null;return}
  if(pill.parentNode!==bar)name.after(pill);name.textContent=TreePage.at+1+(LT.line(m)?' · '+LT.line(m):'');
  talk.hidden=page.classList.contains('held')||!TreePage.spot(m.momentKey);talk.setAttribute('aria-pressed',String(page.classList.contains('wTalk')));
  if(home===t&&key===m.momentKey&&document.activeElement===memo)return;
  home=t;key=m.momentKey;memo.value=m.memo||'';memo.readOnly=!canWrite(t);memo.hidden=!canWrite(t)&&!m.memo
 }
 // ---------- 종이 ----------
 const put=(n,k)=>{if(k)n.dataset.paper=k;else delete n.dataset.paper},valid=k=>SET.some(s=>s[0]===k)?k:'',
 nowOf=(t,m=TreePage.now)=>paperTree===t&&paperView!==null?paperView:(()=>{if(Look&&m){const [v,k]=Look.lookOf({t,m},String(m.memo||'').trim());return Look.under(v)?valid(t?.looks?.paper):valid(k)}return valid(t?.looks?.paper)})();
 function sync(t,m=TreePage.now){if(!Look&&on())void getLook().catch(()=>{});put(document.documentElement,on()&&t&&!page.hidden?nowOf(t,m):'')}
 function pickPaper(t,k){
  if(own(t)){
   const m=TreePage.now||t.moments?.[0];if(Look&&m){const [v]=Look.lookOf({t,m},String(m.memo||'').trim());Look.choose({t,m},v==='letter'?'letter':'stick',k);sync(t,m);try{TreePage.repaint()}catch{}}
   else TreePage.look({paper:k});
  }else{paperTree=t;paperView=k;sync(t)}
 }
 function sheet(t){
  const g=el('div','ppPick');g.setAttribute('role','group');g.ariaLabel=T('bw_paperSay');
  g.append(...SET.map(([k,n])=>{const b=button('','',()=>{pickPaper(t,k);g.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))}),i=el('i','ppSwatch');b.type='button';put(i,k);b.append(i,el('span','',T(n)));b.setAttribute('aria-pressed',String(nowOf(t)===k));return b}));return g
 }
 // ---------- 크게 읽고 쓰기: 앞뒤로 넘기면 메모가 있는 순간만 이어진다 ----------
 const d=el('dialog');d.id='paperBig';document.body.append(d);let ta=null,cur=null;
 const save=()=>{if(ta&&cur){const v=ta.value;ta=null;return keep(cur.t,cur.m,v)}};
 d.addEventListener('click',e=>{if(e.target===d)d.close()});d.addEventListener('close',()=>{void save();cur=null;d.replaceChildren()});
 function read(k,choosing=false){
  const t=TreePage.tree,m=t&&TreePage.find(k);if(!m||!on())return;
  if(!Look){void getLook().then(()=>{if(TreePage.tree===t&&TreePage.now)read(k,choosing)}).catch(()=>{});return}
  void save();cur={t,m};const w=canWrite(t),ownT=own(t),list=t.moments.filter(x=>x.memo||x===m),i=list.indexOf(m),f=mood(m),head=el('header'),foot=el('footer'),box=sheet(t);box.hidden=!choosing;
  const go=n=>{const b=button('ppGo',n<0?'‹':'›',()=>{const x=list[i+n];TreePage.show(x.momentKey);read(x.momentKey);(d.querySelectorAll('.ppGo')[n<0?0:1]).focus()},T(n<0?'bw_prev':'bw_next'));b.type='button';b.disabled=!list[i+n];return b};
  const at=Order51.when(t,m);head.append(el('span','ppWhen',at?new Date(at).toLocaleDateString(document.documentElement.lang||undefined,{...(new Date(at).getFullYear()===new Date().getFullYear()?{}:{year:'numeric'}),month:'long',day:'numeric'}):''));
  if(f<5){const s=el('span','ppFeel',Feel51.feelWord(m));s.style.setProperty('--c',tints[f]);head.append(s)}head.append(el('i'));
  if(ownT){const b=button('ppTool',T('bw_change'),()=>{box.hidden=!box.hidden;b.setAttribute('aria-expanded',String(!box.hidden))});b.type='button';b.setAttribute('aria-expanded',String(choosing));head.append(b)}
  const x=button('mnX','✕',()=>d.close(),T('close'));x.type='button';head.append(x);
  if(w){ta=el('textarea','ppText');ta.maxLength=MOST;ta.value=m.memo||'';ta.placeholder=T('bw_memo');ta.ariaLabel=T('note');ta.spellcheck=false;ta.onkeydown=e=>{if(e.key!=='Escape')e.stopPropagation()}}else ta=null;
  foot.append(go(-1),el('small','',list.length>1?i+1+' / '+list.length:''),go(1));
  d.replaceChildren(head,box,ta||el('div','ppText',m.memo||T('nw_none')),el('p','ppTitle',LT.line(m)),foot);d.ariaLabel=T('bw_bigSay');if(!d.open)d.showModal();if(w&&!m.memo&&!choosing)ta.focus()
 }
 // ---------- 순간 단추 줄(39): [⇄ 영상 바꾸기] · [가위 편집] · [언제 · 누구] · [지우기]. 영상 바꾸기는 ease51.js 가 받는 순간(유튜브 영상인 내 순간)에만 보인다 ----------
 const svg=(d,w=2)=>'<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>';
 const act=(id,cls,ink,word,say)=>{const b=button(cls,'',()=>api[id]?.(),say||word);b.type='button';b.id=id;b.innerHTML=ink;if(cls!=='round')b.append(el('span','',word));else b.title=word;b.hidden=true;return b};
 const acts=[act('seeSwap','round',svg('<path d="M4 8.500h15M15.500 5l3.500 3.500-3.500 3.500M20 15.500H5M8.500 12 5 15.500 8.500 19"/>',1.9),T('changeTheVideo')),
  act('seeScissor','line',svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.100 15.900M14.500 14.500 20 20M8.100 8.100 12 12"/>'),T('scissors')),
  act('seeJot','line',svg('<rect x="4" y="5.500" width="16" height="14.500" rx="3"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>'),T('rc_menu')),
  act('seeCut','line',svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'),T('erase'))];
 $('ghostActs').before(...acts);
 function buttons(t){
  const mine=on()&&own(t),cut=mine&&typeof Cut51==='object'&&Cut51.can(t),[swap,snip,jot,rm]=acts;
  swap.hidden=!(mine&&TreeWide.ease?.canSwap(t,TreePage.now));snip.hidden=!cut;jot.hidden=!(mine&&t.key);rm.hidden=!(mine&&t.moments.length>1)
 }
 return {draw,buttons,sync,read,use(a){api={...api,...a}},drop(){void save();if(home&&key)void keep(home,home.moments.find(x=>x.momentKey===key),memo.value);if(d.open)d.close();key='';home=null;paperTree=null;paperView=null;put(document.documentElement,'');bar.hidden=true}}      // 떠날 때 쓰던 글을 먼저 남긴다(닫힘 · 초점 잃음은 늦게 온다)
})();
