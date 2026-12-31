'use strict';
// 넓은 화면(761px 이상)의 댓글(확정 디자인 v7.12 의 tree.js · talk.js): [이 순간 · 이 트리 전체]에 달고, 트리에 달린 댓글을 모두 모아 거른다.
// 순간의 댓글은 지금까지의 길(account.comment 등) 그대로다. 여기에는 5 와 함께 쓰는 파일에 없는 '트리에 다는 댓글'의 길만 있다. 서버는 4.1 이 쓰는 것과 같은 곳이다.
const TalkWide=(()=>{
 const {el,button}=LT,on=()=>TreeWide.on(),small=matchMedia('(max-width:760px),(orientation:landscape) and (max-height:500px) and (min-width:560px)'),near=()=>on()||small.matches,TINT=['#ffeb97','#ffd4d7','#e3dbff','#cedffd','#ffdbad','#ddefa1','#bfece7'];
 const to=el('span','chips talkTo');to.id='sayTo';to.setAttribute('role','group');to.ariaLabel=T('comment');to.onpointerdown=e=>e.preventDefault();      // 고르는 동안 쓰는 칸이 닫히지 않게
 $('say').querySelector('.sayRow').prepend(to);
 let aim='now',only='',hear=()=>{};const many=new Map(),said=(t,n)=>{const k=t?.key||'';if(n!=null)many.set(k,Math.max(0,n));return many.get(k)||0};      // 트리에 단 댓글의 수
 function draw(t){
  const can=near()&&!!t&&!t.mix&&!!t.key&&ServerApi.mode()==='server';if(!can)aim='now';to.hidden=!can||!on();      // 휴대폰은 댓글 목록 위의 [이 순간 · 이 트리 전체]에서 고른 곳에 단다

  if(can&&on()){const back=to.contains(document.activeElement);to.replaceChildren(...[['now','thisMoment'],['tree','wholeTree2']].map(([k,x])=>{const b=button('',T(x),()=>{aim=k;only='';hear()});b.type='button';b.dataset.to=k;b.setAttribute('aria-pressed',String(aim===k));return b}));if(back)to.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
  if(near()){const i=$('sayText');i.placeholder=i.ariaLabel=T(aim==='tree'?'commentOnThisTree':on()?'tw_say':'commentOnThisMoment')}
 }
 // 내 트리는 공개된 주소를 물어 온다. 남의 트리는 열쇠가 곧 공개 주소다.
 async function base(t){const id=t.mine?await account.treeShare(t.key):t.key;if(!id)throw Object.assign(Error('404'),{status:404});return ['/api/community/shares/'+encodeURIComponent(id)+'/comments',id]}
 const row=(c,shareId)=>{const gone=c?.deleted===true,mine=!gone&&c?.mine===true;return {id:c?.id||'',parentId:String(c?.parentId||''),deleted:gone,who:gone?'':c?.authorHandle||(mine?Store.nick||T('me'):String(c?.authorLabel||'').replace(/^@/,'')),text:typeof c?.body==='string'?c.body:'',mine,edited:!gone&&c?.edited===true,canEdit:!gone&&c?.canEdit===true,canDelete:!gone&&c?.canDelete===true,canRestore:c?.canRestore===true,authorHandle:c?.authorHandle||'',authorLabel:c?.authorLabel||'',characterId:gone?'':c?.authorCharacterId||'',aiTester:c?.aiTester===true,isOwner:c?.isOwner===true,createdAt:c?.createdAt||'',updatedAt:c?.updatedAt||'',shareId,momentId:''}};
 const byTime=(a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))||String(a.id).localeCompare(String(b.id));
 async function read(t){
  const [path,id]=await base(t),all=new Map();let before='';
  for(let n=0;n<6;n++){const got=await TreeWide.ask(path+'?includeDeleted=1'+(before?'&before='+encodeURIComponent(before):''));for(const c of Array.isArray(got?.comments)?got.comments:[])if(c?.id)all.set(c.id,row(c,id));before=typeof got?.nextBefore==='string'?got.nextBefore:'';if(!before)break}
  return [...all.values()].sort(byTime)
 }
 async function post(t,text,parentId=''){
  const [path,id]=await base(t),got=await TreeWide.ask(path,{method:'POST',body:JSON.stringify({body:text,...(parentId?{parentId}:{})}),headers:{accept:'application/json','content-type':'application/json','idempotency-key':'tw'+crypto.randomUUID().replace(/-/g,'')}});
  return row({canEdit:true,canDelete:true,body:text,parentId,createdAt:new Date().toISOString(),...(got?.comment||{}),mine:true},id)
 }
 async function edit(id,text){const got=await TreeWide.ask('/api/community/comments/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify({body:text})});return got?.comment?{text:got.comment.body||text,updatedAt:got.comment.updatedAt||''}:null}
 const hue=s=>{let n=0;for(const c of String(s||''))n=(n*31+c.codePointAt(0))>>>0;return TINT[n%7]};
 const face=r=>{const id=r.characterId||(r.mine&&Store.me?.characterId)||(typeof ServerApi==='object'&&ServerApi.face?ServerApi.face(r.authorHandle||r.who):'');if(id){const i=el('img','face');i.src=LT.lemon(id);i.alt='';return i}const d=el('i','face dotFace');d.setAttribute('aria-hidden','true');d.style.background=hue(r.who);return d};
 return {draw,said,read,post,edit,face,byTime,use(f){hear=f},get aim(){return aim},set aim(v){aim=v},get only(){return only},set only(v){only=v},drop(){aim='now';only=''}}
})();

// ---------- 댓글 보기 네 가지(디자인 11판 talkway.js). 첫 문서의 요청 수를 늘리지 않게 이 파일에 함께 둔다 ----------
//  : 안 보기 · 쌓이게 · 흐르게 · 전체 보기. 트리에서도 순간에서도 같은 단추, 같은 차례, 한 번 고르면 어디서나 그대로다(이 기기의 talkWay).
//   흐르는 줄도 목록도 영상 밖에만 놓는다. 재생기 위에는 아무것도 얹지 않는다.
//   설정에서 쓸 때: TalkWay.menu() 를 자리에 붙이면 된다. 전부터 있던 [흐르는 댓글] 켜고 끄기(flow)와 늘 맞물린다.
const TalkWay=(()=>{
 const {el,button}=LT,root=document.documentElement,subs=[];
 // 차례: 한국어 · 영어 · 일본어 · 스페인어 · 포르투갈어 · 태국어. 뒤의 다섯은 전부터 있던 말을 옮겨 쓴 것이다.
 const at=Math.max(0,['ko','en','ja','es','pt','th'].indexOf(Lang.now)),W=(...l)=>l[at]||l[0];
 const WAYS=[['off',W('안 보기','Hide','見ない','Ocultar','Ocultar','ซ่อน'),at?'':'영상만 조용히'],['chat',W('쌓이게','Like chat','トーク風','Como chat','Como chat','แบบแชต'),at?'':'아래에서 위로 하나씩 쌓여요'],['line',W('흐르게','Flowing','流す','Fluir','Fluir','ให้ไหล'),at?'':'영상 아래로 한 줄씩 지나가요'],['all',W('전체 보기','See all','全部見る','Ver todo','Ver tudo','ดูทั้งหมด'),at?'':'목록으로 모두 봐요']];
 const SEE=W('댓글 보기','See comments','コメントを見る','Ver comentarios','Ver comentários','ดูความเห็น'),ME=W('나','Me','私','Yo','Eu','ฉัน'),WRITE=W('댓글 쓰기','Comment','コメント','Comentar','Comentar','คอมเมนต์'),OPEN=W('댓글 열기','See comments','コメントを見る','Ver comentarios','Ver comentários','ดูความเห็น');
 const S=(low='')=>'<svg viewBox="0 0 44 32" aria-hidden="true"><rect x="1.500" y="1.500" width="41" height="'+(low?17:29)+'" rx="4" class="v"/>'+low+'</svg>';
 const ART={off:S(),chat:S('<rect x="1.500" y="21.500" width="19" height="4.600" rx="2.300"/><rect x="25" y="27" width="17.500" height="4.600" rx="2.300"/>'),line:S('<rect x="-2" y="22.500" width="15" height="5.500" rx="2.700"/><rect x="16" y="22.500" width="18" height="5.500" rx="2.700"/><rect x="37" y="22.500" width="12" height="5.500" rx="2.700"/>'),all:S('<rect x="1.500" y="21" width="41" height="2.600" rx="1.300"/><rect x="1.500" y="25.200" width="41" height="2.600" rx="1.300"/><rect x="1.500" y="29.400" width="27" height="2.600" rx="1.300"/>')};
 const ok=k=>WAYS.some(w=>w[0]===k);
 // 고른 적이 없으면 ''. 설정의 [흐르는 댓글]을 끄면 안 보기, 다시 켜면 처음 모양이다.
 const picked=()=>{const k=readLocal('talkWay'),off=readLocal('flow')==='0';return off?'off':ok(k)&&k!=='off'?k:''},way=()=>picked()||'chat',wideWay=()=>picked()||'line',nameOf=k=>WAYS.find(w=>w[0]===k)[1];
 const mark=()=>{root.dataset.talkway=picked();root.dataset.flow=way()==='off'?'off':'on'};mark();
 function set(k){if(!ok(k))return;storeLocal('talkWay',k);storeLocal('flow',k==='off'?'0':'1');mark();subs.forEach(f=>f(k))}
 addEventListener('storage',e=>{if(e.key==='lt72.talkWay'||e.key==='lt72.flow'){mark();subs.forEach(f=>f(way()))}});
 // 네 가지 단추. now 는 지금 이 화면의 것(고른 적이 없으면 화면마다 처음 모양이 있다)
 function menu(then,now=way()){
   const n=el('nav','twMenu');n.setAttribute('role','group');n.setAttribute('aria-label',SEE);
   n.append(...WAYS.map(([k,t,d])=>{const b=button('','',()=>{set(k);for(const x of n.children)x.setAttribute('aria-pressed',String(x===b));then?.(k)});b.type='button';b.dataset.k=k;b.innerHTML=ART[k];b.append(el('b','',t));if(d)b.title=d;b.setAttribute('aria-pressed',String(k===now));return b}));return n
 }
 const said=r=>CommentSec.saidOf(r),text=r=>String(said(r).text||'').replace(/\s+/g,' ').trim(),faceOf=r=>TalkWide.face(r),who=(r,o)=>o.name?.(r)||(r.mine?ME:String(r.who||''));
 const key$=new WeakMap();      // 칸마다 지금 무엇을 어디까지 보였나
 // 한 줄로 흐르기: 앞 것이 자리를 비우면 다음 것이 들어온다. 영상이 멈추면 함께 멈춘다. 자판과 화면 읽기에는 댓글 단추가 같은 일을 하므로 흐르는 줄마다 멈추지 않는다.
 function line(box,rows,key,on,tap,o={}){
   let s=key$.get(box);if(!s||s.key!==key||box.dataset.tw!=='line'){box.replaceChildren();box.dataset.tw='line';s={key,no:0,at:0,run:true};key$.set(box,s)}
   const all=box.getAnimations({subtree:true}),t0=performance.now();
   if(!on){if(s.run){s.run=false;s.left=Math.max(0,s.at-t0);all.forEach(a=>a.pause())}return}if(!s.run){s.run=true;s.at=t0+(s.left||0);all.forEach(a=>a.play())}
   if(!rows.length||t0<s.at)return;const r=rows[s.no++%rows.length],t=text(r);if(!t)return;
   const long=[...t],b=button('twPill'+(r.mine?' me':''),'',tap,who(r,o)+' '+t),w0=box.clientWidth;b.type='button';b.tabIndex=-1;b.dir='auto';b.append((o.face||faceOf)(r),long.length>34?long.slice(0,34).join('')+'…':t);box.append(b);const w=b.offsetWidth;
   if(reduced()){while(box.childElementCount>1)box.firstChild.remove();s.at=t0+3800;return}
   const speed=w0<700?74:110,a=b.animate([{transform:'translateX('+w0+'px)'},{transform:'translateX('+-w+'px)'}],{duration:(w0+w)/speed*1000,easing:'linear',fill:'both'});a.onfinish=()=>b.remove();s.at=t0+(w+26)/speed*1000
 }
 // 목록으로 모두: 그 자리에서 위아래로 넘겨 본다
 function list(box,rows,key,tap,seek,o={}){
   const k=key+'|'+rows.length;if(box.dataset.tw==='all'&&key$.get(box)?.key===k&&(box.childElementCount||!rows.length))return;box.dataset.tw='all';key$.set(box,{key:k});
   box.replaceChildren(...rows.map(r=>{const w=el('div','twRow'+(r.mine?' me':'')+(r.parentId||r.back?' back':'')),d=el('div'),h=el('small','',who(r,o)),b=button('',text(r),tap,OPEN+'. '+text(r)),sec=said(r).sec;b.type='button';b.dir='auto';
     if(sec!=null&&seek){const c=cutTime(Math.floor(sec)),s=button('twSec',c,()=>seek(sec));s.type='button';h.append(' ',s)}d.append(h,b);w.append((o.face||faceOf)(r),d);return w}));box.scrollTop=0
 }
 // 넓은 트리의 [쌓이게]: 오른쪽 칸에 하나씩 올라온다
 function chat(box,rows,key,on,tap){
   let s=key$.get(box);if(!s||s.key!==key){box.replaceChildren();s={key,no:0,at:0};key$.set(box,s)}box.dataset.tw='chat';const t0=performance.now();
   if(!on&&s.no>2||!rows.length||t0-s.at<(s.no<3?420:2300)||s.no>=rows.length)return;s.at=t0;
   const r=rows[s.no++],t=text(r);if(!t)return;const w=el('div','twSay'+(r.mine?' me':s.no%2?'':' alt')),d=el('div'),b=button('',t,tap,OPEN+'. '+t);b.type='button';b.dir='auto';d.append(el('small','',who(r,{})),b);w.append(faceOf(r),d);box.append(w);
   if(!reduced())w.animate([{opacity:0,translate:'0 14px'},{opacity:1,translate:'0 0'}],{duration:320,easing:'cubic-bezier(.2,.8,.2,1)'});box.scrollTo({top:box.scrollHeight,behavior:reduced()?'auto':'smooth'})
 }
 // 넓은 트리: 쓰는 줄 끝의 [댓글 보기]에서 고른다. 쌓이게와 전체 보기는 오른쪽 칸, 흐르게는 영상 바로 아래 띠(처음 모양)
 const go=button('','',e=>{e.preventDefault();pop.hidden?open():shut()},SEE),pop=el('div');go.id='twGo';go.type='button';go.setAttribute('aria-expanded','false');pop.id='twPop';pop.hidden=true;
 go.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.500 6.500h15a1.500 1.500 0 0 1 1.500 1.500v7.500a1.500 1.500 0 0 1-1.500 1.500H12l-4 3.200V17H4.500A1.500 1.500 0 0 1 3 15.500V8a1.500 1.500 0 0 1 1.500-1.500z"/></svg>';go.append(el('span','',SEE));$('say').append(go,pop);
 const shut=()=>{pop.hidden=true;go.setAttribute('aria-expanded','false')},open=()=>{pop.replaceChildren(menu(k=>{shut();wide(k);go.focus({preventScroll:true})},wideWay()));pop.hidden=false;pop.classList.remove('low');go.setAttribute('aria-expanded','true');clear();if(root.dataset.keys)pop.querySelector('button').focus({preventScroll:true})};
 // 재생기에 걸치면 아래로 연다
 const clear=()=>{const f=$('see').querySelector('iframe,video');if(!f)return;const a=pop.getBoundingClientRect(),b=f.getBoundingClientRect();if(b.height&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)pop.classList.add('low')};
 addEventListener('pointerdown',e=>{if(!pop.hidden&&!pop.contains(e.target)&&!go.contains(e.target))shut()},true);
 addEventListener('keydown',e=>{if(e.key==='Escape'&&!pop.hidden){e.stopPropagation();e.preventDefault();shut();go.focus()}},true);
 function wide(k=wideWay()){TreePage.talkSide(k==='chat'||k==='all')}
 // 오른쪽 댓글 칸을 그릴 때 tree.js 가 부른다. 쌓이게면 목록 자리에 하나씩 올린다
 let live=null;
 function side(list,rows,key){live=null;if(picked()!=='chat')return;const box=el('div');box.id='twChat';box.setAttribute('role','log');box.setAttribute('aria-live','off');box.setAttribute('aria-label',SEE);live={box,rows,key};list.replaceWith(box)}
 setInterval(()=>{if(live?.box.isConnected&&!document.hidden)chat(live.box,live.rows,live.key,TreePage.playing,()=>{set('all');TreePage.talkSide(true)})},220);
 return {WAYS,SEE,WRITE,get way(){return way()},get wideWay(){return wideWay()},get picked(){return picked()},nameOf,set,menu,line,list,side,wide,shut,closed(){if(['chat','all'].includes(picked()))set('off')},on:f=>subs.push(f)}
})();
