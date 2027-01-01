'use strict';
// #3063 내 취향(디자인 122 · 138번): 사람 · 분야 · 느낌. 내가 담은 순간에서 저절로 세고, 손으로 더하고 뺀다. AI 가 아니라 세는 것이다.
//   #3183: 고른 것은 계정의 작업 공간(prefs.taste, taste-model.js)에 남아 다른 기기에서도 같다. 이 기기에는 사본을 이름마다 따로 둔다.
//   질문의 차례와 이름 목록은 taste-data.js 에 있다. 나라는 지금 있는 내 나라 칸(prefs.country)을 그대로 쓴다.
//   열쇠: p:사람 · f:분야 · m:느낌. 저장하는 것은 손으로 켠 것(on)과 끈 것(off)뿐이라, 손대지 않고 닫거나 [다 골랐어요]를 눌러도 저절로 들어온 것은 빠지지 않는다.
// ---------- 본 것(11판 sift.js 의 Seen): 6초 넘게 본 순간의 사람과 분야를 세어 이 기기에만 둔다 ----------
//   회원마다 따로 적고(seenTaste.<subject or nick>), 서버로 보내지 않는다. 끄면(seenOff=1) 적지도 쓰지도 않는다.
const Seen=(()=>{
 const HALF=10*864e5,owner=()=>Store.nick?(ServerApi.subject()||Store.nick):'',place=()=>{const o=owner();return o?'seenTaste.'+o:''};
 const read=()=>{const k=place(),v=k?readJson(k,null):null;return {n:v?.n&&typeof v.n==='object'?v.n:{},m:Array.isArray(v?.m)?v.m:[]}},now=(x,at=Date.now())=>x[0]*Math.pow(.5,(at-x[1])/HALF);
 let timer=0,wait='',held=null;      // held: 지금 보고 있고 아직 적지 않은 순간
 const cancel=()=>{clearTimeout(timer);timer=0;wait='';held=null};
 const put=(d,k)=>{const at=Date.now(),x=d.n[k];d.n[k]=[Math.round(((x?now(x,at):0)+1)*100)/100,at]};
 const off=()=>readLocal('seenOff')==='1';
 function keep(d){const k=place();if(!k)return;for(const key of Object.keys(d.n))if(now(d.n[key])<.3)delete d.n[key];storeLocal(k,JSON.stringify({n:d.n,m:d.m.slice(0,80)}))}
 function clear(){cancel();const k=place();if(k)storeLocal(k,null)}
 function add(m,t){if(off()||!place()||!m||m.out||!m.id)return;const d=read(),old=d.m.find(x=>x[0]===m.id);if(old&&Date.now()-old[1]<18e5)return;d.m=[[m.id,Date.now()],...d.m.filter(x=>x[0]!==m.id)];const tt=t||{};for(const p of new Set([...People.of(m),...People.wide(m,tt)]))put(d,'p:'+p);for(const f of TASTE_DATA.fields)if(Taste.fits('f:'+f,m,tt))put(d,'f:'+f);keep(d)}
 function look(m,t){const who=owner();if(!who||!m||m.out||!m.id){cancel();return}if(m.id===wait)return;cancel();held=[m,t,who];if(document.hidden)return;wait=m.id;timer=setTimeout(()=>{if(wait!==m.id)return;cancel();if(document.hidden||off()||owner()!==who)return;add(m,t||{})},6000)}
 // 창을 가리면 세던 것을 멈추고, 돌아오면 그때 보고 있는 순간의 6초를 처음부터 다시 센다. 그 사이에 떠났거나 껐거나 나갔으면 held 가 비어 있다
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(timer);timer=0;wait='';return}if(!held)return;const [m,t,who]=held;if(off()||owner()!==who)cancel();else look(m,t)});
 addEventListener('pagehide',cancel);
 addEventListener('lt:screen',cancel);      // 다른 화면으로 가기(app.js show)
 addEventListener('lt:left',cancel);        // 로그아웃(keep.js forget)
 addEventListener('storage',e=>{if(!e)return;if(e.key==='lt72.seenOff'&&e.newValue==='1')cancel();if(e.key&&e.key.startsWith('lt72.seenTaste.')&&e.newValue===null)cancel()});
 const has=()=>!!place()&&read().m.length>0;
 const top=(kind,most,min)=>{if(off())return [];const d=read();return Object.entries(d.n).filter(([k])=>k[0]===kind).map(([k,x])=>[k,now(x)]).filter(x=>x[1]>=min).sort((a,b)=>b[1]-a[1]).slice(0,most).map(x=>x[0])};
 return {look,cancel,top,clear,has,off,at:m=>read().m.find(x=>x[0]===m.id)?.[1]||0,all:()=>new Map(read().m)};
})();
const Taste=(()=>{
 const {el,button}=LT,PLACE='taste51',DATA=TASTE_DATA,{clean,fit,edit:turn}=TasteModel;
 const KPOP=/방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스키즈|스트레이키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
 // 트리 이름 · 주제 · 영상 제목 · 한마디에 든 말로 가른다. K팝에 든 것은 음악에 다시 넣지 않는다.
 const FIELDS=new Map([
  ['kpop',{say:()=>T('taste_f_kpop'),find:KPOP}],
  ['music',{say:()=>T('taste_f_music'),find:/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video|j-?pop|\bplaylist\b/i}],
  ['drama',{say:()=>T('taste_f_drama'),find:/드라마|영화|배우|명장면|넷플릭스|디즈니|티빙|웨이브|왓챠|\bnetflix\b|\bOTT\b|drama|movie|film|actor|디카프리오/i}],
  ['fun',{say:()=>T('taste_f_fun'),find:/예능|ㅋㅋ|웃긴|웃참|웃은|브이로그|vlog|funny/i}],
  ['react',{say:()=>T('taste_f_react'),find:/리액션|\breact(s|ion|ions|ing)?\b/i}],
  ['sport',{say:()=>T('taste_f_sport'),find:/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi|\bNBA\b|\bF1\b/i}],
  ['beauty',{say:()=>T('taste_f_beauty'),find:/패션|코디|스타일링|옷장|룩북|메이크업|화장품|화장법|피부|스킨케어|향수|네일|헤어 ?스타일|올리브영|뷰티|\bfashion\b|\boutfit|\bmakeup\b|skin ?care|\bbeauty\b|\blookbook\b/i}],
  ['food',{say:()=>T('taste_f_food'),find:/먹방|요리|맛집|레시피|베이킹|디저트|mukbang|recipe|cooking/i}],
  ['nature',{say:()=>T('taste_f_nature'),find:/고양이|강아지|멍멍|야옹|판다|반려|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i}],
  ['asmr',{say:()=>T('taste_f_asmr'),find:/\bASMR\b|팅글|빗소리|장작/i}],
  ['anime',{say:()=>T('taste_f_anime'),find:/애니|웹툰|만화|지브리|\banime\b|\bmanga\b|ghibli/i}],
  ['game',{say:()=>T('taste_f_game'),find:/게임|롤드컵|\bgame(play)?\b|esports|e스포츠|마인크래프트|닌텐도/i}],
  ['travel',{say:()=>T('taste_f_travel'),find:/여행|호캉스|캠핑|세계일주|\btravel\b|\btrip\b/i}],
  ['tech',{say:()=>T('taste_f_tech'),find:/아이폰|갤럭시|언박싱|노트북|신제품|로봇|우주|\btech\b|\biphone\b|unboxing|gadget/i}],
  ['hobby',{say:()=>T('taste_f_hobby'),find:/뜨개|프라모델|레고|그림 ?그리기|인테리어|\bDIY\b|자동차|\bdiy\b|crafts?\b/i}],
  ['study',{say:()=>T('taste_f_study'),find:/공부|강의|수업|영어|인공지능|lecture|study|lesson|chatgpt|language model|\bLLM\b/i}],
  ['money',{say:()=>T('taste_f_money'),find:/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i}]
 ]);
 // 기타: 위의 어느 분야에도 들지 않고 사람도 적히지 않은 것(디자인 11판)
 FIELDS.set('etc',{say:()=>T('taste_f_etc'),find:{test:s=>![...FIELDS].some(([k,f])=>k!=='etc'&&f.find.test(s))}});
 const name=k=>{const v=k.slice(2);return k[0]==='p'?People.name(v):k[0]==='f'?FIELDS.get(v)?.say()||(/^x:./.test(v)?v.slice(2):''):k[0]==='m'?isNaN(+v)?Feel51.plain(v):Feel51.feelName(+v):''};
 function fits(k,m,t){
  const v=k.slice(2);
  if(k[0]==='p')return People.of(m).includes(v)||Folks.hit(v,People.wide(m,t));
  if(k[0]==='m')return isNaN(+v)?Feel51.word(m)===v:Feel51.mood(m)===+v;
  const say=[t.name,t.subject,m.videoTitle,m.note].filter(Boolean).join(' ');if(/^x:./.test(v))return say.toLowerCase().includes(v.slice(2).toLowerCase());
  return !!FIELDS.get(v)?.find.test(say)&&!(v==='etc'&&People.of(m).length)&&!(v==='music'&&KPOP.test(say))
 }
 // ---------- 저장한 것: 계정의 것이 먼저, 아직 없으면 이 기기의 사본 ----------
 const good=k=>typeof k==='string'&&/^[pfm]:/.test(k)&&!!name(k),book=()=>new Map(Object.entries(readJson(PLACE,{})||{}));
 const device=()=>{const v=book().get(Store.nick)||{},some=x=>Array.isArray(x)?x.filter(good):[];return {on:some(v.on),off:some(v.off),asked:!!v.asked}};
 // #3213 직접 적은 이름과 분야는 이 기기의 사본에만 둔다. 계정으로도 AI 로도 보내지 않는다.
 const only=k=>k.startsWith('f:x:')||k[0]==='p'&&Folks.only(k.slice(2));
 const mine=()=>{const v=Store.nick?account.tasteNow():null;return v&&clean(v)};
 function saved(){const a=mine(),d=device();return a?{on:[...(a.on||[]).filter(good),...d.on.filter(only)],off:(a.off||[]).filter(good),asked:!!a.asked||d.asked}:d}
 const forgotten=()=>(mine()?.forget||[]).filter(good);
 // 이 기기의 사본. 정말 적혔는지 다시 읽어 본다. 저장 칸이 막힌 브라우저에서는 거짓을 돌려준다.
 function keep(next){
  const all=book(),{on,off,asked}={...saved(),...next};all.set(Store.nick,{on,off,asked});const text=JSON.stringify(Object.fromEntries(all));storeLocal(PLACE,text);
  try{return localStorage.getItem('lt72.'+PLACE)===text}catch{return false}
 }
 // 계정에 남긴다. change 는 그때의 저장값을 받아 새 값을 돌려준다 — 다른 기기가 먼저 고쳤으면 그 위에 다시 한다.
 const put=(change,opt)=>account.changeTaste(v=>{const n={...change(clean(v))};for(const k of ['on','off','forget'])if(n[k])n[k]=n[k].filter(x=>!only(x));return fit(n)},opt);
 // 처음 불러온 뒤 한 번: 이 기기에만 있던 취향을 계정에 옮기고, 계정에 남긴 친구를 이 기기에도 세운다.
 let wearing=false;
 function sync(){
  if(!Store.nick)return;
  const a=mine(),d=device();
  if(!a&&(d.on.some(k=>!only(k))||d.off.length))put(v=>({...v,on:v.on||d.on,off:v.off||d.off,...(d.asked?{asked:true}:{})}),{silent:true}).catch(()=>{});
  if(a&&'friend' in a&&a.friend!==(Brand.pin||'')){wearing=true;Brand.fix(a.friend);wearing=false}
 }
 Store.ready().then(sync);
 // 머리줄에서 친구를 바꿔도 같은 칸에 남는다.
 addEventListener('lt:friend',()=>{if(!wearing&&Store.nick)put(v=>({...v,friend:Brand.pin||''}),{silent:true}).catch(()=>{})});
 // ---------- 세기 ----------
 function count(own=Store.trees){
  const n=new Map(),add=k=>n.set(k,(n.get(k)||0)+1);
  for(const t of own)for(const m of t.moments){
   if(m.out)continue;
   for(const p of new Set([...People.of(m),...People.wide(m,t)]))add('p:'+p);
   for(const f of FIELDS.keys())if(fits('f:'+f,m,t))add('f:'+f);
   const k=Feel51.mood(m),w=Feel51.word(m);if(k>=0&&k<5)add('m:'+k);if(w)add('m:'+w)
  }
  return n
 }
 // 11판 sift.js 그대로: 직접 담은 것과 함께 본 것(Seen.top 사람 4 · 2.5, 분야 2 · 4)을 넣는다. eye=false 면 서버/AI 로 보내는 카드에는 본 것을 넣지 않는다
 function auto(n=count(),eye=true){
  const top=(c,most,least)=>[...n].filter(([k,v])=>k[0]===c&&v>=least).sort((a,b)=>b[1]-a[1]).slice(0,most).map(x=>x[0]);
  const gone=forgotten();return [...new Set([...(eye?Seen.top('p',4,2.5).filter(name):[]),...top('p',5,1),...top('f',2,3),...(eye?Seen.top('f',2,4).filter(name):[]),...top('m',1,3)])].filter(k=>!gone.includes(k))
 }
 // '이건 잊어 줘' 한 것이 든 순간인가. 추천과 대화에서 뺀다.
 const forgets=(m,t)=>forgotten().some(k=>fits(k,m,t));
 // 지금의 취향: 손으로 고른 것이 먼저, 그다음 저절로 들어온 것(뺀 것은 빼고)
 function keys(eye=true,n){const s=saved(),gone=forgotten();return [...new Set([...s.on,...auto(n,eye).filter(k=>!s.off.includes(k))])].filter(k=>!gone.includes(k))}
 // ---------- 취향 고치기: 분야 · 느낌 · 사람(디자인 v7.12 의 Taste.open). 친구 · 나라 · 말투는 여섯 물음의 창(welcome.js)에 있다 ----------
 let pool=[],box=null;
 const things=()=>[...pool,...Store.trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t}))),...SITE.trees.flatMap(t=>t.moments.filter(m=>!m.out).map(m=>({m,t:{...t,shelf:true}})))];
 function open(){
  if(box)return;
  const n=count(),self=auto(n),s=saved(),on=new Set(keys(true,n)),touched=new Set(),home=Reach.mark(()=>edit),tally=new Map(),plus=k=>tally.set(k,(tally.get(k)||0)+1),has=k=>tally.get(k)||0;
  for(const {m,t} of things()){for(const p of new Set(People.wide(m,t)))plus('p:'+p);const k=Feel51.mood(m),w=Feel51.word(m);if(k>=0&&k<5)plus('m:'+k);if(w)plus('m:'+w)}
  const d=box=el('dialog','tasteBox'),h=el('h2','',T('taste_title'));h.id='tasteTitle';d.setAttribute('aria-labelledby',h.id);
  const chip=k=>{
   const b=button('',name(k),()=>{on.has(k)?on.delete(k):on.add(k);touched.add(k);d.querySelectorAll('[data-k="'+CSS.escape(k)+'"]').forEach(x=>x.setAttribute('aria-pressed',on.has(k)))});
   b.dataset.k=k;b.setAttribute('aria-pressed',on.has(k));if(n.get(k))b.append(el('small','',String(n.get(k))));return b
  };
  const part=(title,say,list,seek,more)=>{
   if(!list.length)return '';
   const x=el('section'),t=el('h3','',title),g=el('div','tasteChips');if(say)t.append(el('small','',say));g.append(...list.map(chip));x.append(t);
   if(seek){const i=el('input','tasteSeek');i.type='search';i.placeholder=i.ariaLabel=T('taste_seek');i.oninput=()=>{const q=i.value.trim().toLowerCase();g.querySelectorAll('button').forEach(b=>b.hidden=!!q&&!b.textContent.toLowerCase().includes(q))};x.append(i)}
   if(more)more(g);x.append(g);return x
  };
  // [＋ 다른 마음]: 낱말을 고르거나 적으면 켜진 칩으로 들어온다
  const other=g=>{const b=button('tastePlus','＋ '+T('feelMore'),()=>Feel51.more('',(s,w)=>{const k='m:'+(w||Feel51.mood({shape:s}));if(!good(k))return;on.add(k);touched.add(k);let c=[...g.querySelectorAll('[data-k]')].find(x=>x.dataset.k===k);if(!c){c=chip(k);g.insertBefore(c,b)}c.setAttribute('aria-pressed','true')}));b.type='button';g.append(b)};
  const gone=new Set(forgotten()),live=k=>!gone.has(k),back=new Set();
  const base=People.all(),front=k=>{const i=base.indexOf(k.slice(2));return i<0?base.length:i};
  const folks=[...new Set([...tally.keys(),...on].filter(k=>k[0]==='p'))].filter(live).sort((a,b)=>(n.get(b)||0)-(n.get(a)||0)||front(a)-front(b));
  const own=[...on].filter(k=>k.startsWith('f:x:'));
  const ownField=g=>{
   const b=button('tastePlus','＋ '+T('taste_own'),()=>{b.hidden=true;f.hidden=false;i.focus()}),f=el('form','tasteOwn'),i=el('input'),go=button('',T('taste_own_add'));
   i.maxLength=20;i.placeholder=T('taste_own_example');i.ariaLabel=T('taste_own_example');i.autocomplete='off';go.type='submit';f.hidden=true;f.append(i,go);
   // 이미 있는 분야의 이름을 적으면 새로 만들지 않고 그것을 켠다('게임', '여행', '먹방')
   f.onsubmit=e=>{e.preventDefault();const v=Folks.clean(i.value),same=v&&DATA.fields.find(k=>FIELDS.get(k).say().split(' · ').includes(v)),k=same?'f:'+same:'f:x:'+v;if(v){on.add(k);touched.add(k);let c=[...g.querySelectorAll('[data-k]')].find(x=>x.dataset.k===k);if(!c){c=chip(k);g.insertBefore(c,b)}d.querySelectorAll('[data-k="'+CSS.escape(k)+'"]').forEach(x=>x.setAttribute('aria-pressed','true'))}i.value='';f.hidden=true;b.hidden=false;b.focus()};
   g.append(b,f)
  };
  // 잊은 것이 있을 때만: 누르면 다시 추천에 나온다
  const lost=()=>{
   if(!gone.size)return '';
   const x=el('section'),t=el('h3','',T('taste_forgot')),g=el('div','tasteChips');t.append(el('small','',T('taste_forgotSay')));
   g.append(...[...gone].map(k=>{const b=button('',name(k),()=>{back.has(k)?back.delete(k):back.add(k);b.classList.toggle('out',back.has(k));b.ariaLabel=name(k)+' · '+T(back.has(k)?'taste_backOn':'taste_back')});b.ariaLabel=name(k)+' · '+T('taste_back');return b}));x.append(t,g);return x
  };
  const head=el('header'),main=el('div','tasteMain'),foot=el('footer'),fail=el('p','tasteFail');fail.setAttribute('role','alert');fail.hidden=true;
  head.append(h,button('mnX','✕',()=>d.close(),T('close')));
  main.append(el('p','tasteSay',T('taste_note')),part(T('taste_auto'),T('taste_autoSay'),self),part(T('taste_field'),'',[...DATA.fields.map(f=>'f:'+f),...own,'f:etc'].filter(live),false,ownField),part(T('taste_feel'),'',[...new Set([...DATA.feels.map(k=>'m:'+k),...[...n.keys(),...on].filter(k=>k[0]==='m'&&isNaN(+k.slice(2)))])].filter(live),false,other),part(T('taste_people'),'',folks,folks.length>8),lost());
  const wrong=key=>{fail.textContent=T(key);fail.hidden=false;done.textContent=T('loadFailedRetry');done.disabled=false};
  const done=button('yes',T('taste_done'),async()=>{
   const add={on:[],off:[]},drop={on:[],off:[]};
   for(const k of touched){if(on.has(k)){drop.off.push(k);if(!self.includes(k))add.on.push(k)}else{drop.on.push(k);if(self.includes(k))add.off.push(k)}}
   const next={on:turn(s.on,add.on,drop.on),off:turn(s.off,add.off,drop.off)};
   done.disabled=true;fail.hidden=true;
   if(!keep({...next,asked:true}))return wrong('taste_failed');
   try{await put(v=>({...v,on:turn(v.on||s.on,add.on,drop.on),off:turn(v.off||s.off,add.off,drop.off),forget:turn(v.forget,[],[...back]),asked:true}))}
   catch(e){keep(s);return wrong(e?.code==='taste_full'?'taste_full':'taste_failed')}
   d.close();Home.again()
  });
  foot.append(fail,done);if(Seen.has())foot.append(button('line','본 기록 지우기',()=>{Seen.clear();d.close();Home.again();LT.toast('본 기록을 지웠어요')}));d.append(head,main,foot);
  d.onclick=e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()};
  const away=()=>d.close();addEventListener('popstate',away);
  d.onclose=()=>{removeEventListener('popstate',away);box=null;d.remove();Reach.back(home,true)};
  document.body.append(d);d.showModal();h.tabIndex=-1;h.focus()
 }
 // 여섯 물음의 창은 쓸 때 받는다.
 const welcome=(after=null)=>void import('/v51/welcome.js').then(async w=>{await w.ready;w.open(after)},()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>welcome(after)]));
 // 여섯 물음에서 고른 것을 남긴다. 저절로 들어온 것을 끄면 뺀 것으로 적는다. 고른 것이 전과 같으면 '물어봤다'는 것만 남는다.
 async function choose({people,fields,feels,friend,tone}){
  const s=saved(),was=keys(),self=auto(),want=[...people.map(x=>'p:'+x),...fields.map(x=>'f:'+x),...feels.map(x=>'m:'+x)],add=want.filter(k=>!was.includes(k)),cut=was.filter(k=>!want.includes(k));
  const next={on:turn(s.on,add,cut),off:turn(s.off,cut.filter(k=>self.includes(k)),add)};
  if(!keep({...next,asked:true}))throw Error('device');
  try{await put(v=>{const now={...v,on:turn(v.on||s.on,add,cut),off:turn(v.off||s.off,cut.filter(k=>self.includes(k)),add),forget:turn(v.forget,[],add),asked:true};if(friend)now.friend=friend;if(tone)now.tone=tone;return now})}
  catch(e){keep(s);throw e}
  if(friend&&friend!==(Brand.pin||'')){wearing=true;Brand.fix(friend);wearing=false}
 }
 // 처음 한 번만 묻는다: 담은 것이 아직 적은 사람이 홈에 왔고, 다른 창이 떠 있지 않을 때. 답하지 않고 닫아도 다시 묻지 않는다.
 // busy: 지금 물으면 안 되는가. 이미 무언가 하고 있으면 끼어들지 않고 다음에 묻는다. 창을 받기 전과, 다 받아 열기 바로 전에 두 번 본다.
 //   차례는 디자인 11판과 같다: 가입 → 홈에서 친구 고르기 → "처음이지?" 한 번(firstlook.js). 하던 일이 있으면 그 일이 끝난 뒤에 나온다.
 //   담기 창은 본문을 받는 동안에도 여는 중으로 친다(Composer.on). 다른 창도 처음 열 때 파일을 받으므로, 방금 누르거나 친 뒤에는 잠잠해질 때까지 기다린다.
 let pressed=-1e9;for(const k of ['pointerdown','keydown'])addEventListener(k,()=>{pressed=performance.now()},{capture:true,passive:true});
 const doing=()=>!!(performance.now()-pressed<1500||Composer.on||LT.here().split('?')[0]!=='/'||$('door').hidden||!document.getElementById('composer')?.hidden||!document.getElementById('findAddPanel')?.hidden||globalThis.Arcade?.on||globalThis.Guide51?.on||document.querySelector('dialog[open],#askBox:not([hidden]),.ltWalk')||document.activeElement?.matches('input,textarea,select,iframe,[contenteditable]'));
 const busy=()=>!!(!Store.nick||saved().asked||Store.trees.length>1||doing());
 let coming=false;
 function ask(){
  if(coming||busy())return;
  const who=Store.nick,known=()=>{const s=saved();return !!(s.on.length||s.off.length)};if(known()){keep({asked:true});return}
  coming=true;
  import('/v51/welcome.js').then(async w=>{
   await w.ready;coming=false;if(Store.nick!==who||busy())return;      // 받는 동안 다른 일을 시작했으면 열지 않는다. '물어봤다'도 남기지 않아 다음에 묻는다
   const had=known();keep({asked:true});if(!had){storeLocal('firstLook','due');w.open()}      // 닫거나 건너뛰어도 계정에 '물어봤다'가 남아 다시 묻지 않는다(welcome.js)
  }).catch(()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>welcome()]))      // 받지 못하면 coming 을 그대로 두어 이 화면에서는 한 번만 알린다
 }
 // "처음이지?": 저절로 뜰 때는 친구 고르기를 마친 이 회원에게 한 번(firstLook 표시). 도움말에서는 look() 으로 언제든 연다.
 let looking=false;
 const look=()=>void import('/v51/firstlook.js').then(async f=>{await f.ready;await f.open()}).catch(()=>LT.toast(T('listLoadFailed'),[T('loadFailedRetry'),()=>look()]));
 function first(){
  if(looking||doing())return;
  if(Lang.now!=='ko'){storeLocal('firstLook',null);return}
  looking=true;const who=Store.nick;
  import('/v51/firstlook.js').then(async f=>{await f.ready;if(await f.open(()=>Store.nick===who&&!doing()))storeLocal('firstLook',null);looking=false}).catch(()=>{})      // 못 받으면 이 화면에서는 다시 하지 않고 다음에 들어올 때 나온다
 }
 setInterval(()=>{if(document.hidden||!Store.nick||!document.documentElement.classList.contains('up'))return;if(readLocal('firstLook')==='due')first();else ask()},1000);
 // ---------- 홈의 취향 칩 줄과 그 아래 한 줄(확정 디자인 v7.12 home.js 의 likes): 칩을 바꾸면 다른 러비가 담은 것이 바뀐다 ----------
 const bar=$('likesBar'),chips=$('likes'),edit=$('likesEdit'),row=$('laneLike'),title=$('laneLikeName'),why=row.querySelector('.laneWhy'),rail=row.querySelector('.rail');let forgetting=false;
 edit.onclick=()=>open();      // [이건 잊어 줘]는 디자인에 없어 화면에 두지 않는다. 하는 일은 forget 에 남아 있다
 let now='';
 // 이건 잊어 줘: 추천과 대화에서 뺀다. 바로 되돌릴 수 있고, 취향 고치기에서도 되돌린다.
 async function forget(k){
  if(!k||forgetting)return;forgetting=true;
  try{
   await put(v=>({...v,on:turn(v.on||device().on,[],[k]),forget:turn(v.forget,[k])}));const {on}=saved();keep({on});Home.again();
   LT.toast(T('taste_forgotNow',{x:name(k)}),[T('undo'),()=>put(v=>({...v,forget:turn(v.forget,[],[k])})).then(()=>Home.again()).catch(()=>LT.toast(T('pleaseTryAgain')))])
  }catch(e){LT.toast(T(e?.code==='taste_full'?'taste_full':'pleaseTryAgain'))}
  finally{forgetting=false}
 }
 function hide(){bar.hidden=row.hidden=true;rail.replaceChildren();chips.replaceChildren()}
 // all = 러브트리 추천과 다른 러비의 공개 트리. 못 불러왔으면 null 이고, 그때는 고치는 단추만 남긴다.
 function paint(all){
  if(!Store.nick)return hide();
  const n=count(),s=saved(),mine=new Set(Store.trees.flatMap(t=>t.moments.map(m=>m.id))),list=[],open=(all||[]).flatMap(t=>t.moments.filter(m=>!m.out&&!forgets(m,t)).map(m=>({m,t})));
  pool=open.filter(x=>!x.t.shelf);
  if(all)for(const k of keys(true,n)){
   const had=new Set(mine),per=new Map(),fit=open.filter(x=>fits(k,x.m,x.t)),trees=k[0]==='p'?[...new Set(fit.map(x=>x.t))]:[];
   const ms=fit.sort((a,b)=>(b.m.likes||0)-(a.m.likes||0)).filter(x=>{const w=x.t.who||x.t.key,c=per.get(w)||0;if(c>2||had.has(x.m.id))return false;had.add(x.m.id);per.set(w,c+1);return true});
   if(ms.length>2||k[0]==='p'&&ms.length||s.on.includes(k))list.push({k,ms,trees})
  }
  bar.hidden=false;edit.textContent=T(list.length?'taste_edit':'taste_pick');row.hidden=!list.length;
  if(!list.length){chips.replaceChildren();rail.replaceChildren();return}
  const show=k=>{
   const c=list.find(x=>x.k===k)||list[0],by=c.trees.length>=5;now=c.k;
   chips.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.k===now)));
   title.textContent=T(by?'hm_likeTrees':'hm_likeMoments',{x:name(now)});
   why.textContent=c.ms.length?n.get(now)?T('taste_whyN',{n:n.get(now)}):T('taste_why'):T('taste_none');why.hidden=false;
   rail.replaceChildren(...(by?c.trees.slice(0,24).map(t=>Home.treeCard(t,{m:t.moments.find(m=>!m.out&&fits(now,m,t))})):c.ms.length?c.ms.slice(0,15).map(x=>Home.momentCard(x.t,x.m)):[button('tasteNone','+ '+T('taste_first'),()=>Composer.open())]));rail.scrollLeft=0
  };
  chips.replaceChildren(...list.map(({k})=>{const b=button('',name(k),()=>show(k));b.dataset.k=k;return b}));show(now)
 }
 return {name,fits,forgets,count,auto,keys,saved,only,open,welcome,look,seen:Seen,choose,ask,paint,hide,put,forget,get mine(){return mine()}}
})();
