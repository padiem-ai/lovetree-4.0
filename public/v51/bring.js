'use strict';
// #3094 묶음 ㅂ: 북마크 가져오기 화면(디자인 v6.24 의 새 흐름). 계산과 저장은 bring-model.mjs 가 4.1 엔진을 불러 한다.
// 파일 고르기 → (좋아한 해) → 담을 순간 고르기 → 어떻게 담을까 → 다 담았어요. 새 묶음이 하나면 바로 만든다.
const Bring=(()=>{
 const {el,button}=LT,SHOW=120,THUMBS=60,CAP=1000,PER=[30,50,100],num=n=>n.toLocaleString();
 const box=el('dialog','');box.id='bring';document.body.append(box);
 let M=null,file=null,groups=[],index=new Map,job=null,turn=0;
 let few=false,way='folder',asked=false,per=50,oneName='',wrote=false,words=true,query='',split='folder';   // asked · wrote: 담는 법 · 트리 이름을 직접 골랐거나 적었다(#3063 v6.25)
 const sel=new Map,kin=new Map,apart=new Set,opened=new Set;
 const who=text=>People.of({videoTitle:text});
 const model=async()=>M??=await import('/v51/bring-model.mjs');
 const breathe=()=>new Promise(r=>setTimeout(r));
 const reduced=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch{return false}};
 const phone=()=>{try{return matchMedia('(pointer:coarse)').matches||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)}catch{return false}};
 const SPLITS=[['folder','br_byFolder'],['field','br_byField'],['word','br_byWord'],['year','br_byYear']];
 const fieldLabels=()=>({stage:T('br_field_stage'),fun:T('br_field_fun'),drama:T('br_field_drama'),scene:T('br_field_scene'),music:T('br_field_music'),learn:T('br_field_learn'),life:T('br_field_life'),game:T('br_field_game')});
 const film=r=>r.tik?{kind:'tiktok',poster:r.tik.media?.thumbnail||''}:{id:r.id,thumb:true};      // 틱톡 그림은 물어본 뒤에만 있다
 const pic=r=>{const i=LT.pic(el('img'),film(r));i.alt='';i.loading='lazy';return i};
 const day=ms=>{const d=new Date(ms);return d.getFullYear()+'.'+(d.getMonth()+1)+'.'+d.getDate()};
 function page(title,back,...nodes){
   const h=el('header',''),t=el('h2','',title);t.tabIndex=-1;
   if(back)h.append(button('round','‹',back,T('previousPage')));h.append(t,button('round','✕',close,T('close')));
   box.replaceChildren(h,...nodes);if(box.open)t.focus({preventScroll:true})
 }
 const top=(t,s)=>{const w=el('div','brTop');w.append(el('h3','',t));if(s)w.append(el('p','',s));return w};
 const foot=(...a)=>{const f=el('footer','');f.append(...a);return f};
 const field=(v,label,set)=>{const i=el('input','brName');i.value=v;i.maxLength=40;i.ariaLabel=label;i.oninput=()=>set(i.value.trim());i.onkeydown=e=>e.stopPropagation();return i};

 // ---------- 1 파일 고르기 ----------
 function start(why=''){
   const inp=el('input',''),drop=el('label','brDrop'),guide=el('div','brGuide'),tabs=el('div','brTabs'),hows=el('div','brHows'),pick=el('span','brPick',T('br_file'));
   inp.type='file';inp.accept='.html,.htm,text/html';inp.ariaLabel=T('br_file');inp.onchange=()=>take(inp.files[0]);
   drop.innerHTML='<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6h20v34l-10-8-10 8Z"/><path d="M24 13v11M19 19.5l5 5 5-5"/></svg>';
   drop.append(el('b','',T('br_drop')),pick,el('small','',T('br_safe')),inp);
   const WAYS=[['br_chrome',['br_how1','br_how2','br_how3']],['br_edge',['br_edge1','br_edge2','br_how3']],['br_firefox',['br_ff1','br_ff2','br_how3']],['br_safari',['br_safari1','br_safari2','br_safari3']]];
   const ua=navigator.userAgent,mine=/Edg\//.test(ua)?1:/Firefox\//.test(ua)?2:/Safari\//.test(ua)&&!/Chrom|CriOS|Android/.test(ua)?3:0;
   // 넷을 한 칸에 겹쳐 두고 고른 것만 보인다(11판). 글 길이가 달라도 높이가 같고, 안 보이는 안내는 화면 읽기 도구에서도 지운다.
   const turn=n=>{tabs.querySelectorAll('button').forEach((b,k)=>b.setAttribute('aria-pressed',String(k===n)));hows.querySelectorAll('.brHow').forEach((o,k)=>{o.classList.toggle('on',k===n);o.setAttribute('aria-hidden',String(k!==n))})};
   hows.append(...WAYS.map(([,keys])=>{const o=el('ol','brHow');o.append(...keys.map(k=>el('li','',T(k))));return o}));
   tabs.append(...WAYS.map(([k],n)=>{const b=button('',T(k),()=>turn(n));b.setAttribute('aria-pressed','false');return b}));turn(mine);
   guide.append(tabs,hows,button('brMany',T('br_many'),()=>paste()));
   const say=el('p','brWhy',why);say.setAttribute('role','alert');say.hidden=!why;
   // 폰: 폰의 브라우저는 북마크를 파일로 내보내지 못한다. 폰에서 되는 길을 먼저 보이고, Ctrl 안내는 뺀다(11판)
   if(innerWidth<=760&&matchMedia('(pointer:coarse)').matches){
     const ko=Lang.now==='ko',w=el('div','brPhone');
     w.append(button('yes',T(ko?'br_phList':'wc_list'),()=>{close();setTimeout(()=>document.getElementById('listGo')?.click(),60)}),button('line',T(ko?'br_phPaste':'br_many'),()=>paste()),el('p','',T(ko?'br_phSay':'br_phone')),(()=>{const l=el('label','brPhoneFile');l.append(el('span','',T(ko?'br_phFile':'br_file')),inp);return l})());
     page(T('br_title'),null,...(why?[say]:[]),w);return
   }
   page(T('br_title'),null,drop,say,guide)
 }
 // 주소 여러 줄: 북마크 파일을 만들 수 없는 휴대폰에서도 된다. 찾기와 세기는 bring-model 이 한다.
 function paste(why=''){
   const a=el('textarea','brPaste'),say=el('p','brWhy',why),go=button('yes brGo',T('br_findNow'),async()=>{
     let got;try{got=await (await model()).readPasted(a.value)}catch{got={ok:false,rows:[],missed:0}}
     if(!got.rows.length){say.hidden=false;say.textContent=got.missed?T('br_pasteNone')+' '+T('br_missed',{n:num(got.missed)}):T('br_pasteNone');return}
     file={...got,groups:M.groupRows(got.rows,{noName:T('br_noName'),noFolder:T('br_pasted')})};query='';found()
   });
   say.setAttribute('role','alert');say.hidden=!why;
   a.placeholder=a.ariaLabel=T('br_pasteHint');a.onkeydown=e=>e.stopPropagation();
   page(T('br_paste'),()=>start(),a,say,foot(el('span',''),go));a.focus()
 }
 async function take(f){
   if(!f||job?.live)return;
   const mine=++turn;page(T('br_title'),null,top(T('br_reading')));
   try{
     await model();
     if(f.size>M.BOOKMARK_FILE_MAX_BYTES){start(T('br_big'));return}
     const got=await M.readFileAway(f,{noName:T('br_noName'),noFolder:T('br_noFolder')});
     if(mine!==turn)return;
     if(!got.ok){start(got.reason==='not'?T('br_not'):TikTok51.say('tt_brNone','br_none'));return}
     file=got;found()
   }catch{if(mine===turn)start(T('pleaseTryAgain'))}
 }

 // ---------- 2 좋아한 해 ----------
 const pickOf=g=>{if(!sel.has(g.key))sel.set(g.key,new Set);return sel.get(g.key)};
 const kinOf=g=>{if(!kin.has(g.key))kin.set(g.key,g.asked?null:M.kinTree(g,index));return kin.get(g.key)};
 const joinOf=g=>apart.has(g.key)?null:kinOf(g);
 const had=r=>index.has(r.id),freshOf=g=>apart.has(g.key)?g.rows:g.rows.filter(r=>!had(r));
 const count=()=>{const all=new Set;for(const s of sel.values())for(const id of s)all.add(id);return all.size};
 // 한 번에 1,000개까지 고른다. 넘으면 앞에서부터 담고, 나머지는 다음에 이어 담는다(이미 담은 것은 꺼진 채로 나온다).
 const put=(s,rows)=>{let n=count();for(const r of rows){if(s.has(r.id))continue;if(n>=CAP)break;s.add(r.id);n++}};
 // 한 번에 하나(11판 · 12판): 다른 묶음을 고르면 먼저 고른 것은 풀린다.
 const solo=g=>{let was=false;for(const [key,s] of sel)if(key!==g.key&&s.size){s.clear();was=true}if(was)LT.toast(T('br_swapped',{x:g.text.length>14?g.text.slice(0,13)+'…':g.text}));return was};
 const picked=()=>[...groups,...asks.values()].filter(g=>sel.get(g.key)?.size),asks=new Map;
 function reset(){for(const m of [sel,kin,apart,opened,asks])m.clear();way='folder';asked=false;oneName='';wrote=false;query='';split='folder';index=M.indexTrees(Store.trees)}
 function found(){
   reset();groups=file.groups;
   if(groups.length===1)put(pickOf(groups[0]),freshOf(groups[0]));   // 묶음이 하나뿐이면 새 영상이 골라진 채로 나온다
   const by=new Map,all=file.rows;let first=Infinity;
   for(const r of all)if(r.at){const y=new Date(r.at).getFullYear();if(!by.has(y))by.set(y,[]);by.get(y).push(r);first=Math.min(first,r.at)}
   const ys=[...by].sort((a,b)=>a[0]-b[0]).slice(-5);
   few=ys.length<2||all.length<12;if(few){pickPage();return}      // 적으면 나눠 보기를 숨긴다
   const most=Math.max(...ys.map(y=>y[1].length)),d=new Date(first),t=el('div','brTop'),h=el('h3',''),chart=el('div','brYears');
   h.append(el('mark','',T('br_since',{y:d.getFullYear(),m:d.getMonth()+1})),el('br',''),T('br_loved',{n:num(all.length)}));t.append(h);
   chart.append(...ys.map(([y,rs])=>{const c=el('div',''),st=el('span','');st.append(...rs.slice(-(1+Math.ceil(4*rs.length/most))).map(pic));c.append(st,el('i',''),el('b','',String(y)),el('small','',T('br_n',{n:num(rs.length)})));return c}));
   const old=all.filter(had).length;
   page('',()=>start(),t,chart,el('p','brFacts',LT.list(T('br_fresh',{n:num(all.length-old)}),old?T('br_had',{n:num(old)}):'',T('br_folders',{n:num(groups.length)}))),left(),button('yes brGo',T('br_pickGo'),pickPage))
 }
 // 담지 못하는 것은 개수로만 알린다.
 const left=()=>{const s=LT.list(file.tiktok&&LANG.tt_brIn?T('tt_brIn',{n:num(file.tiktok)}):'',file.skipped?T('br_skipped',{n:num(file.skipped)}):'',file.missed?T('br_missed',{n:num(file.missed)}):''),p=el('p','brLeft',s);p.hidden=!s;return p};

 // ---------- 3 담을 순간 고르기 ----------
 function ask(q){
   const low=q.toLowerCase(),ids=People.all().filter(id=>People.name(id).toLowerCase().includes(low)||who(q).includes(id));
   const hit=groups.filter(g=>g.text.toLowerCase().includes(low)),rows=file.rows.filter(r=>r.title.toLowerCase().includes(low)||r.path.some(p=>p.toLowerCase().includes(low))||(ids.length&&(r.who??=who(r.title)).some(id=>ids.includes(id))));
   if(!rows.length||(hit.length===1&&hit[0].rows.length===rows.length))return hit;
   const key='ask:'+low;if(!asks.has(key))asks.set(key,{...M.dressGroup({key,deep:99,at:0,text:q,rows}),asked:true});
   return [asks.get(key),...hit]
 }
 function pickPage(){
   const find=el('input','brFind'),list=el('div','brList'),info=el('p','brInfo'),by=el('div','brBy'),go=button('yes brGo','',next),keep=button('brWords',T('br_words'),()=>{words=!words;sum()});let wait=0;
   by.hidden=few;by.setAttribute('role','group');by.ariaLabel=T('br_split');
   by.append(...SPLITS.map(([k,key])=>{const b=button('',T(key),()=>regroup(k));b.setAttribute('aria-pressed',String(split===k));return b}));
   find.type='search';find.placeholder=find.ariaLabel=T('br_find');find.value=query;
   find.oninput=()=>{query=find.value;clearTimeout(wait);wait=setTimeout(fill,120)};find.onkeydown=e=>e.stopPropagation();info.setAttribute('role','status');
   const sum=()=>{
     const n=count(),on=picked(),news=on.filter(g=>!joinOf(g)).length;info.replaceChildren(el('b','',T('br_sel',{n:num(n)})),el('span','',T('br_cap',{n:num(CAP)})));go.disabled=!n;
     go.textContent=!n?T('br_pickSome'):!news?T('br_more',{n:num(n)}):T('br_where',{n:num(n)});keep.setAttribute('aria-pressed',words)
   };
   const line=g=>{
     const w=el('section','brItem'),s=pickOf(g),same=kinOf(g),chk=button('brChk','',()=>{const pool=freshOf(g).length?freshOf(g):g.rows.filter(free);if(pool.every(r=>s.has(r.id)))s.clear();else{const was=solo(g);put(s,pool);if(was){again('.brChk');return}}redo()},g.text),open=button('brOpen','',()=>{opened.has(g.key)?opened.delete(g.key):opened.add(g.key);redo();list.querySelector('[data-now] .brOpen')?.focus()});
     const free=r=>!joinOf(g)?.moments.some(m=>M.videoKey(m)===r.id),redo=()=>{const n=line(g);for(const x of list.querySelectorAll('[data-now]'))delete x.dataset.now;n.dataset.now='';w.replaceWith(n);sum()};
     const again=at=>{fill();[...list.children].find(x=>x.dataset.key===g.key)?.querySelector(at)?.focus()};      // 먼저 고른 것이 풀리면 줄 전체를 다시 그린다
     w.dataset.key=g.key;
     const hd=el('div','brHead'),pics=el('span','brStack'),txt=el('span','brTxt'),r=el('span','brRight'),k=el('p','brKin'),small=el('small','');
     const paint=()=>{
       const fresh=freshOf(g),some=s.size>0;chk.setAttribute('aria-pressed',!some?'false':s.size>=(fresh.length||g.rows.length)?'true':'mixed');
       small.textContent=LT.list(some?num(s.size)+' / '+T('br_n',{n:num(g.rows.length)}):T('br_n',{n:num(g.rows.length)}),day(g.at||g.from));k.hidden=!same||!some
     };
     pics.append(...g.rows.slice(-3).map(pic));txt.append(el('b','',g.asked?T('br_all',{x:g.text}):g.text),small);
     const fresh=freshOf(g).length;
     if(same)r.append(el('em','brNew',apart.has(g.key)?T('br_apartOn'):fresh?T('br_newN',{n:num(fresh)}):T('br_noNew')));else if(fresh<g.rows.length)r.append(el('small','',T('br_had',{n:num(g.rows.length-fresh)})));
     r.append(el('i','',opened.has(g.key)?'✕':'›'));open.setAttribute('aria-expanded',opened.has(g.key));open.append(pics,txt,r);hd.append(chk,open);w.append(hd,k);
     if(same)k.append(el('span','',apart.has(g.key)?T('br_apartSay'):T('br_sameTo',{x:same.name})),button('',T(apart.has(g.key)?'br_join':'br_apart'),()=>{
       apart.has(g.key)?apart.delete(g.key):apart.add(g.key);s.clear();put(s,freshOf(g));redo()}));
     if(opened.has(g.key)){
       const parts=el('div','brParts');
       parts.append(...g.parts.map(c=>{
         const x=el('section',''),row=el('div','brRow'),h=button('brPart','',()=>{const can=c.rows.filter(free),live=can.some(r=>s.has(r.id));if(live)for(const r of can)s.delete(r.id);else{const was=solo(g);put(s,can);if(was){again('.brOpen');return}}marks();paint();sum()}),tiles=[];
         const marks=()=>{h.setAttribute('aria-pressed',c.rows.some(r=>s.has(r.id)));for(const [b,r] of tiles)b.setAttribute('aria-pressed',s.has(r.id))};
         const more=()=>{
           row.querySelector('.brTiles')?.remove();
           for(const r of c.rows.slice(tiles.length,tiles.length+THUMBS)){const b=button('','',()=>{if(s.has(r.id))s.delete(r.id);else{const was=solo(g);put(s,[r]);if(was){again('.brOpen');return}}marks();paint();sum()},r.title||T('video'));b.title=r.title;b.append(pic(r));if(had(r))b.append(el('u','',T('br_hadOne')));b.disabled=!free(r);tiles.push([b,r]);row.append(b)}
           if(tiles.length<c.rows.length)row.append(button('brTiles',T('showMore')+' '+num(c.rows.length-tiles.length),()=>{const at=tiles.length;more();marks();tiles[at]?.[0].focus()}));
         };
         h.append(el('i',''),el('b','',c.text),el('small','',LT.list(c.at||c.rows[0].at?day(c.at||c.rows[0].at):'',T('br_n',{n:num(c.rows.length)}))));more();marks();x.append(h,row);return x}));
       w.append(parts)}
     paint();return w};
   function fill(){
     const rank=g=>sel.get(g.key)?.size?2:kinOf(g)?1:0,q=query.trim(),rows=q?ask(q):[...groups].sort((a,b)=>rank(b)-rank(a));let at=0;
     const more=()=>{list.querySelector('.brMoreRows')?.remove();list.append(...rows.slice(at,at+SHOW).map(line));at+=SHOW;if(at<rows.length)list.append(button('line brMoreRows',T('showMore')+' '+num(rows.length-at),more))};
     list.replaceChildren();more();if(!rows.length)list.append(el('p','brWhy',T('br_noHit')));sum()
   }
   page('',()=>start(),top(T('br_pick'),T('br_pickSay')),el('p','brOnly',T('br_only')),left(),by,find,info,list,foot(keep,go));fill()
 }
 // 나눠 보기: 폴더별 · 분야별 · 낱말별 · 해마다. 나누는 셈은 bring-model 에 있다.
 function regroup(k){
   if(k===split)return;
   split=k;query='';
   for(const m of [sel,kin,apart,opened,asks])m.clear();
   groups=k==='folder'?file.groups:M.splitGroups(file.rows,{by:k,rest:T('br_rest'),labels:fieldLabels(),year:y=>T('br_year',{y}),noName:T('br_noName'),noFolder:T('br_noFolder')});
   if(groups.length===1)put(pickOf(groups[0]),freshOf(groups[0]));
   pickPage();
   box.querySelector('.brBy [aria-pressed=true]')?.focus()
 }

 // ---------- 4 어떻게 담을까 ----------
 const picks=()=>picked().map(g=>({group:g,ids:sel.get(g.key),more:joinOf(g)}));
 const plan=(how=way)=>M.planJobs({picks:picks(),way:how,per,name:oneName,words,trees:Store.trees});
 function next(){
   const fresh=picked().filter(g=>!joinOf(g));
   if(!fresh.length){make(plan('folder'));return}   // 이어 담기뿐이면 바로 만든다. 새 묶음이 하나여도 담을 곳(트리 이름)을 한 번 묻는다(11판)
   // 뒤로 가서 다른 묶음을 골랐을 수 있다: 직접 적거나 고르지 않은 것은 지금 고른 묶음으로 다시 정한다.
   if(!wrote)oneName=fresh[0].text.slice(0,40);if(!asked)way='one';wherePage()
 }
 const TREE=n=>'<svg viewBox="0 0 120 84" aria-hidden="true">'+Array.from({length:n},(_,i)=>{const w=120/n,x=w*(i+.5),r=n>1?7:11,y=n>1?34:26;return '<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M'+x+' 78V'+(y+6)+'M'+x+' 62q-'+w*.2+' -4 -'+w*.27+' -18M'+x+' 62q'+w*.2+' -4 '+w*.27+' -18"/></g><g fill="var(--brand)" stroke="currentColor" stroke-width="2"><circle cx="'+x+'" cy="'+y+'" r="'+r+'"/><circle cx="'+(x-w*.27)+'" cy="'+(y+10)+'" r="'+r*.86+'"/><circle cx="'+(x+w*.27)+'" cy="'+(y+10)+'" r="'+r*.86+'"/></g>'}).join('')+'</svg>';
 function wherePage(){
   const body=el('div','brWhere'),go=button('yes brGo','',()=>make(plan()));
   const paint=()=>{
     const all=plan('one').filter(j=>!j.more).reduce((n,j)=>n+j.items.length,0);if(way==='cut'&&all<=PER[0]){way='one';asked=false}   // 나눠 담기는 30개를 넘을 때만
     const jobs=plan(),mine=jobs.filter(j=>!j.more),ws=el('div','brWays'),list=el('div','brNames');
     ws.append(...[['one',1,'br_wayOne'],...(all>PER[0]?[['cut',2,'br_wayCut']]:[])].map(([k,n,t])=>{const b=button('','',()=>{way=k;asked=true;paint();body.querySelector('.brWays [aria-pressed=true]').focus()});b.innerHTML=TREE(n);b.append(el('b','',T(t)));b.setAttribute('aria-pressed',way===k);return b}));
     list.append(field(oneName,T('treeName'),v=>{oneName=v;wrote=!!v}));
     if(way==='cut'){const seg=el('div','brPer');seg.append(...PER.map(n=>{const b=button('',T('br_per',{n}),()=>{per=n;paint();body.querySelector('.brPer [aria-pressed=true]').focus()});b.setAttribute('aria-pressed',per===n);return b}));list.append(seg)}
     go.textContent=mine.length>1?T('br_makeN',{n:num(mine.length)}):T('br_make1');
     body.replaceChildren(...(ws.children.length>1?[ws]:[]),...jobs.filter(j=>j.more).map(j=>el('p','brKin',T('br_kinN',{x:j.name,n:num(j.items.length)}))),list)
   };
   paint();page('',()=>pickPage(),top(T('br_how'),T('br_sel',{n:num(count())})),body,foot(el('span','',T('br_private')),go))
 }

 // ---------- 5 담기 · 다 담았어요 ----------
 const guard=e=>{e.preventDefault()};
 const SPOT=[[130,40],[62,86],[198,88],[92,142],[170,146],[34,164],[228,166]];
 // 담는 동안 자라는 나무: 실제로 담긴 수만큼 사진 자리가 열린다. 움직임을 줄이면 그리지 않는다.
 function sprout(jobs){
   const every=jobs.flatMap(j=>j.items),gap=Math.max(1,Math.floor(every.length/SPOT.length)),picks=every.filter((x,i)=>i%gap===0).slice(0,SPOT.length);
   const w=el('span','sprout');w.setAttribute('aria-hidden','true');
   w.innerHTML='<svg viewBox="0 0 260 236"><ellipse cx="130" cy="225" rx="58" ry="7" fill="currentColor" opacity=".1"/><path class="trunk" d="M130 222Q127 140 130 66"/>'+SPOT.slice(1).map(([x,y])=>'<path d="M130 216Q'+(130+(x-130)*.72)+' '+Math.max(y+44,186)+' '+x+' '+y+'"/>').join('')+'</svg>';
   const nodes=SPOT.map(([x,y],i)=>{const n=el('i','');n.style.left=x/2.6+'%';n.style.top=y/2.36+'%';if(picks[i]){const img=LT.pic(el('img'),film(picks[i].row));img.alt='';n.append(img)}w.append(n);return n});
   w.grow=k=>nodes.forEach((n,i)=>{const on=i<k&&!!picks[i];n.classList.toggle('on',on);n.classList.toggle('new',on&&i===k-1)});w.most=Math.min(SPOT.length,picks.length);w.grow(0);return w
 }
 async function make(jobs){
   if(!jobs.length||job?.live)return;
   if(!Store.nick){close();LT.login();return}
   if(!await Agree.ask()||job?.live)return;      // #3182
   job={jobs,live:true,lost:0,a:0,b:jobs.reduce((n,j)=>n+j.items.length,0),wait:0,saver:null,done:false,halt:false};
   const me=job;addEventListener('beforeunload',guard);waitPage();
   try{
     await breathe();
     if(!me.sent){
       me.lost=await M.askTiktok(jobs,{ask:TikTok51.ask,stopped:()=>me.halt,onStep:(a,b)=>{me.tik=a<b?[a,b]:null;bar()},onWait:s=>{me.wait=s;bar()}});me.tik=null;
       if(me.halt){me.live=false;removeEventListener('beforeunload',guard);job=null;if(box.open)pickPage();return}      // 아직 아무것도 담지 않았다
       me.jobs=jobs=jobs.filter(j=>j.items.length);if(!jobs.length){me.live=false;removeEventListener('beforeunload',guard);job=null;if(box.open)start(T('tt_brLost'));else LT.toast(T('tt_brLost'));return}
       if(ServerApi.mode()==='server'){
         let last=performance.now();
         const built=await M.buildTrees(jobs,{domain:await import('/v41/domain.mjs'),peopleOf:who,pause:()=>performance.now()-last<12?undefined:breathe().then(()=>{last=performance.now()})});
         me.lost+=built.lost;me.sent=built.parts;
         me.saver=M.createSaver({steps:M.cutSteps(built.parts),notes:built.notes,onStep:a=>{me.a=a;bar()},onWait:s=>{me.wait=s;bar()},onNotes:cache})
       }else me.saver=sample(jobs,a=>{me.a=a;bar()})
     }
     if(me.halt){me.live=false;removeEventListener('beforeunload',guard);if(box.open)stopPage();return}
     await run(me)
   }catch{stopped(me)}
 }
 async function run(me,resume){
   if(resume){me.halt=false;me.done=false}
   me.live=true;addEventListener('beforeunload',guard);waitPage();
   try{
     await me.saver.run();
     if(me.halt){
       me.live=false;removeEventListener('beforeunload',guard);await refresh();
       if(me.a>=me.b){me.done=true;if(box.open)donePage()}
       else if(box.open)stopPage();else LT.toast(T('br_stop'));
       return
     }
     me.live=false;me.done=true;removeEventListener('beforeunload',guard);me.fresh=refresh();
     if(box.open&&lone(me)){job=null;await me.fresh;if(box.open)toTree(me);return}      // 트리 하나에 다 담겼으면 그 트리로 바로 간다(11판)
     box.open?donePage():LT.toast(T('br_done'))
   }
   catch{await refresh();stopped(me)}
 }
 async function refresh(){await Store.load().catch(()=>{});if(!$('space').hidden)Space.draw()}
 function stopped(me){me.live=false;me.wait=0;removeEventListener('beforeunload',guard);if(!me.saver){job=null;if(box.open)pickPage();LT.toast(T('pleaseTryAgain'));return}if(box.open)stopPage();else LT.toast(T('br_stop'))}
 // 방금 보낸 메모 · 담은 날을 이 기기 캐시에도 둔다(server-api.js 의 같은 자리) — 다시 읽기 전에도 화면에 보이게.
 function cache(rows,subject){
   try{const k='lt5.extra.'+subject,v=JSON.parse(localStorage.getItem(k)||'null'),all=v?.trees?v:{trees:{}};all.rev={...all.rev};
     for(const [treeId,moments] of rows){
       const t=all.trees[treeId]??={};t.moments={...t.moments};all.rev[treeId]='bring-'+crypto.randomUUID();   // 묻고 있던 옛 답이 덮지 않게(#3093)
       for(const [id,m] of Object.entries(moments))t.moments[id]={...t.moments[id],...m}
     }
     localStorage.setItem(k,JSON.stringify(all))}catch{}
 }
 // 서버가 없는 미리 보기(샘플 층)에서는 5 의 저장 약속을 그대로 쓴다.
 function sample(jobs,onStep){
   let j=0,i=0,a=0,halt=false;const shape=x=>{if(!x._key)x._key=newKey();return {...(x.row.tik?TikTok51.fields({kind:'tiktok',...x.row.tik,poster:x.row.tik.media?.thumbnail}):{}),momentKey:x._key,id:x.row.tik?TikTok51.parse(x.row.tik.url)?.id||x._key:x.row.id,start:0,hit:0,end:0,whole:true,out:false,note:'',memo:Array.from(String(x.memo||'')).slice(0,2000).join(''),ticks:[],shape:'',vertical:x.row.short,videoTitle:x.row.title,at:x.at||Date.now()}};
   return {unnoted:0,stop(){halt=true},get halted(){return halt},async run(){halt=false;for(;j<jobs.length&&!halt;j++,i=0)while(i<jobs[j].items.length&&!halt){const it=jobs[j],part=it.items.slice(i,i+250).map(shape),to=it.key||it.more?.key;const got=to?await account.add(to,part):await account.save({name:it.name,kind:'basic',moments:part,keepMine:true});it.key=to||got.key;i+=part.length;a+=part.length;onStep(a)}}}
 }
 function bar(){
   const w=box.querySelector('.brWait');if(!w||!job)return;
   w.querySelector('h3').textContent=T('br_saving',{a:num(job.a),b:num(job.b)});w.querySelector('p').textContent=job.wait?T('br_wait',{n:job.wait}):job.tik?T('tt_brAsk',{a:num(job.tik[0]),b:num(job.tik[1])}):T('br_stay');
   const m=w.querySelector('progress');if(m){m.max=job.b;m.value=job.a}
   const tree=w.querySelector('.sprout');if(tree)tree.grow(Math.round(job.a/Math.max(1,job.b)*tree.most))
 }
 const quit=()=>{if(!job||!job.live)return;job.halt=true;try{job.saver?.stop?.()}catch{};bar()};
 function waitPage(){
   if(!box.open)return;
   const w=el('div','brTop brWait'),p=el('p',''),still=reduced(),m=still?null:el('progress','brBar'),tree=still?null:sprout(job.jobs);
   p.setAttribute('role','status');
   if(tree){m.ariaLabel=T('br_title');w.append(el('h3',''),tree,m,p)}else w.append(el('h3',''),p);
   page('',null,w,foot(el('span',''),button('brQuit',T('br_quit'),quit)));bar()
 }
 function stopPage(){
   const me=job,seen=me.a?button('line',T('br_seeSpace'),()=>{close();LT.go('/space')}):el('span','');
   page('',()=>{job=null;start()},top(T('br_stop'),me.a?T('br_stopSay',{a:num(me.a),b:num(me.b)}):T('br_stopNone')),el('p','brFacts',T('br_stopHow')),foot(seen,button('yes brGo',T('br_resume'),()=>run(me,true))))
 }
 // 트리 하나에 잃은 것 없이 담겼는지: 그렇지 않으면 다 담았어요 화면에서 알린다
 const lone=me=>me.jobs.length===1&&!me.lost&&me.a>=me.b&&!me.saver.unnoted;
 function toTree(me){
   const j=me.jobs[0],key=me.sent?me.sent[0].treeId:j.key;
   close();LT.go('/tree?t='+key);
   if(j.more){const n=Store.trees.find(t=>t.key===key)?.moments.length||0;if(n)setTimeout(()=>LT.toast(T('br_added',{n:num(j.items.length),a:num(n-j.items.length+1),b:num(n)})),900)}
 }
 function donePage(){
   const me=job;job=null;
   const keys=me.sent?me.sent.map(p=>p.treeId):me.jobs.map(j=>j.key),cards=el('div','brDone'),lost=me.lost+(me.b-me.lost-me.a>0?me.b-me.lost-me.a:0);
   let shown=0,ready=false;const more=()=>{cards.querySelector('.brMoreRows')?.remove();cards.append(...me.jobs.slice(shown,shown+THUMBS).map((j,n)=>card(j,shown+n)));shown+=THUMBS;if(shown<me.jobs.length)cards.append(button('line brMoreRows',T('showMore')+' '+num(me.jobs.length-shown),more))};
   const card=((j,i)=>{const b=button('brCard','',()=>{close();LT.go('/tree?t='+keys[i])}),p=el('span','brPics');b.disabled=!ready;p.append(...j.items.slice(0,4).map(x=>pic(x.row)));b.append(p,el('b','',j.name),el('small','',j.more?T('br_newN',{n:num(j.items.length)}):T('br_n',{n:num(j.items.length)})));return b});more();
   void me.fresh.then(()=>{ready=true;for(const b of cards.children)b.disabled=false});   // 새 목록을 다 읽은 뒤에 트리로 갈 수 있다
   const note=LT.list(lost?T('br_lost',{n:num(lost)}):'',me.saver.unnoted?T('br_noMemo',{n:num(me.saver.unnoted)}):'');
   page('',null,top(T('br_done'),LT.list(T('br_n',{n:num(me.b-lost)}),T('treesN',{n:num(me.jobs.length)}),me.jobs.some(j=>!j.more)?T('br_private'):'')),cards,foot(el('span','',note),button('yes brGo',T('br_seeSpace'),()=>{close();LT.go('/space')})))
 }

 function open(){if(!box.open)box.showModal();if(!job)start();else if(job.live)waitPage();else if(job.done)donePage();else stopPage()}
 function close(){if(box.open)box.close()}
 // 닫으면 읽은 파일의 내용을 남기지 않는다(담는 중이면 담기만 이어 간다).
 box.addEventListener('close',()=>{turn++;file=null;groups=[];split='folder';for(const m of [sel,kin,apart,opened,asks])m.clear();box.replaceChildren()});
 const files=e=>[...(e.dataTransfer?.types||[])].includes('Files');
 // 키보드 Tab 은 창 안의 단추와 칸 사이만 돈다.
 box.addEventListener('keydown',e=>{
   if(e.key!=='Tab')return;
   const f=[...box.querySelectorAll('button,a[href],input,textarea,select,[tabindex]:not([tabindex="-1"])')].filter(x=>!x.disabled&&x.getClientRects().length&&!x.closest('[hidden]'));
   if(!f.length)return;
   const i=f.indexOf(document.activeElement);
   if(e.shiftKey&&i<=0){e.preventDefault();f[f.length-1].focus()}else if(!e.shiftKey&&(i<0||i===f.length-1)){e.preventDefault();f[0].focus()}
 });
 box.addEventListener('dragover',e=>{if(files(e)){e.preventDefault();box.classList.add('over')}});
 box.addEventListener('dragleave',e=>{if(!box.contains(e.relatedTarget))box.classList.remove('over')});
 box.addEventListener('drop',e=>{if(!files(e))return;e.preventDefault();box.classList.remove('over');take(e.dataTransfer.files[0])});
 $('bringGo').onclick=open;
 // 머리줄 · 아래 메뉴의 [담기]에서 오는 길: 담기 창 위에 뜨고, 닫으면 담기 창으로 돌아간다. 가져온 것은 내 트리가 되므로 손님은 로그인부터.
 $('bringAdd').onclick=()=>Store.nick?open():LT.login();
 return {open}
})();
