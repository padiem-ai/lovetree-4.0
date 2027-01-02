'use strict';
// #3063 M4a: 러브트리 5.1 트리 화면. /v5/tree.js 를 뼈대로 쓰고, v6.17 의 보기 메뉴 · 전체 보기 · 작은 창 · 회전 카드 안 재생을 덩어리로 얹었다.
// 우리 고침(#2951 #2953 #2954 #2955 #2972 #2978 · 재생 실패 안내 …)은 /v5/ 와 같은 줄 그대로다. 공용 재생기(/v5/player.js)에는 아래 얇은 껍질로 '자리 옮기기'만 더한다.
// 재생기가 앉는 자리를 옮긴다(회전 카드 안 · 가운데 작은 창 · 왼쪽 칸). v6.17 player.js 의 move 와 같다: 옮기면 거두고 새 자리에 새로 만든다.
const makeSeatPlayer=(slot,opts)=>{
 let at=slot,cur=makePlayer(slot,opts),lent=false;      // lent: 틀을 살린 채 옮겨 온 재생기. 거두거나 유튜브가 아닌 것을 틀 때 지금 자리에서 새로 만든다
 const anew=()=>{cur.drop();cur=makePlayer(at,opts);lent=false};
 return {
  play:m=>{if(lent&&playerKindOf(m)!=='youtube')anew();return cur.play(m)},drop:()=>{if(lent)anew();else cur.drop()},playing:()=>cur.playing(),get time(){return cur.time},get state(){return cur.state},length:()=>cur.length(),
  seek:t=>cur.seek(t),pause:()=>cur.pause(),resume:()=>cur.resume(),sound:v=>cur.sound(v),loosen:()=>cur.loosen(),volume:()=>cur.volume(),press:()=>cur.press(),get waiting(){return cur.waiting},
  get clip(){return cur.clip},get yt(){return cur.yt},get on(){return cur.on},get ready(){return cur.ready},
  // keep: 휴대폰과 넓은 화면을 넘나들 때. 보던 유튜브 틀을 끊지 않고 옮겼으면 true(브라우저가 못 하면 거두고 새로 만든다)
  move(to,keep=false){
   if(to===at)return true;const f=at.firstElementChild;
   if(keep&&cur.on&&cur.ready&&playerKindOf(cur.clip)==='youtube'&&f?.tagName==='IFRAME'&&to.isConnected&&typeof to.moveBefore==='function')try{to.replaceChildren();to.moveBefore(f,null);at=to;lent=true;return true}catch{}
   cur.drop();at=to;cur=makePlayer(to,opts);lent=false;return false
  },get slot(){return at}
 }
};
// 순간의 댓글을 읽어 둔다. 다음 순간 것은 미리 한 번 읽어 둔다(영상은 미리 틀지 않는다).
// #3376: 서버 댓글의 sec 칸과 옛 댓글 글 앞의 초를 같은 규칙(/v51/commentsec.js)으로 읽는다. 글은 초를 뗀 나머지다.
const saidRow=r=>{if(!r||typeof r!=='object')return r;const had=typeof r.sec==='number'&&Number.isFinite(r.sec)&&r.sec>=0,out={...r,...CommentSec.saidOf(r)};if(!had&&out.sec!=null)out.secInText=true;return out};
const saidNum=r=>typeof r?.sec==='number'&&Number.isFinite(r.sec)&&r.sec>=0?r.sec:null;
const Talk=(()=>{
 const ahead=new Map(),id=(t,m)=>t+' '+m+' '+(typeof Safe==='object'?Safe.rev:0);      // 차단이 바뀌면 미리 읽어 둔 댓글을 쓰지 않는다
 const read=(t,m)=>account.comments(t,m,{includeDeleted:true});
 return {
   ready(t,m){const k=id(t,m);if(!ahead.has(k))ahead.set(k,read(t,m).catch(()=>null))},
   async rows(t,m){const k=id(t,m),had=await ahead.get(k);ahead.delete(k);const got=had||await read(t,m);return (Array.isArray(got)?got:[]).map(saidRow)}
 }
})();

// 흐르는 댓글: 재생기 아래 띠에서만 오른쪽 → 왼쪽으로. 재생 시각에 맞춰 나오고, 영상이 멈추면 함께 멈춘다(원본 v7-1 app.js 3288~3332).
const Band=(()=>{
 const box=$('band');
 let list=[],part=[],sent=new Set(),free=[],anims=[],last=0,run=false,from=0,clock=()=>null;
 const empty=()=>box.classList.toggle('none',!list.length);
 const unread=v=>box.classList.toggle('unread',v);      // 아직 받지 못했으면 '아직 댓글이 없어요'라고 하지 않는다(tree51.css)
 const sweep=()=>{anims.forEach(a=>a.cancel());anims=[];free=[];box.replaceChildren()};
 function clear(){list=[];part=[];sent=new Set();last=0;run=false;from=0;sweep();empty();unread(true)}
 // 적으면(영상 길이에 비해) 1초 안에 첫 댓글을 띄우고 일정 간격으로 돌며 반복한다. 많으면 흩어 둔다(#2951).
 function spread(len){
   const total=list.length,cap=Math.max(10,Math.round(len*1.2)),first=Math.min(.5,len*.15);
   if(!total){part=[];sent=new Set();return}
   const timed=c=>typeof c.sec==='number'&&c.sec>=0&&c.sec<=len,few=total<=cap&&len/total>3,atOf=(c,fallback)=>({...c,at:timed(c)?c.sec:fallback});
   if(few){
     const gap=clamp(len/total,2.4,4),count=Math.min(200,Math.floor(Math.max(0,len-first)/gap)+1);
     // 돌며 되풀이하는 것은 초가 없는 댓글뿐이다. 초를 적은 댓글은 그 초에 한 번만 나온다(같은 댓글이 한자리에 겹치지 않게).
     const loose=list.filter(c=>!timed(c));
     part=[...list.filter(timed).map(c=>atOf(c,0)),...(loose.length?Array.from({length:count},(_,k)=>({...loose[(from+k)%loose.length],at:first+k*gap})):[])];
   }else{
     const n=Math.min(total,cap);
     part=Array.from({length:n},(_,k)=>atOf(list[(from+k)%total],len*(k+.1+Math.random()*.5)/n));
     if(part.length&&!timed(part[0]))part[0].at=Math.min(part[0].at,first);
     if(total>n)from=(from+n)%total;
   }
   sent=new Set()
 }
 // 틀기 전에는 몇 개만 가만히 놓아 둔다.
 // #2953: 흐르는 댓글에도 4.1 처럼 역할 표시와 공개 아이디를 붙인다(예: 'AI 명예회원 · …', '@아이디 · …').
 const plate=c=>(c.label?c.label+' · ':'')+c.text;
 function rest(){
   sweep();
   if(list.length){const row=LT.el('div','rest');row.append(...list.slice(-12).reverse().map(c=>LT.el('span',c.mine?'mine':'',plate(c))));box.append(row)}
   // #3029: 멈춰 있을 때는 이 띠가 무엇인지 한 줄로 알려 준다(재생하면 사라지고 댓글이 흐른다).
   box.append(LT.el('em','hint',T('flowHint')))
 }
 function fly(c,lane,now){
   const s=LT.el('span',c.mine?'mine':'',plate(c)),H=box.clientHeight,lanes=Math.max(1,Math.floor(H/40)),W=box.clientWidth;
   s.style.top=(H/lanes*(lane+.5)-17)+'px';box.append(s);
   const w=s.offsetWidth,still=reduced(),dur=still?4200:clamp((W+w)/(W<700?95:150)*1000,6000,13000),mid=Math.max(8,(W-w)/2);
   const a=still?s.animate([{transform:'translateX('+mid+'px)',opacity:0},{transform:'translateX('+mid+'px)',opacity:1,offset:.12},{transform:'translateX('+mid+'px)',opacity:1,offset:.88},{transform:'translateX('+mid+'px)',opacity:0}],{duration:dur})
     :s.animate([{transform:'translateX('+W+'px)'},{transform:'translateX('+(-w-4)+'px)'}],{duration:dur,easing:'linear'});
   free[lane]=now+(still?dur+200:(w+40)/((W+w)/dur));anims.push(a);
   a.onfinish=a.oncancel=()=>{s.remove();anims=anims.filter(x=>x!==a)}
 }
 setInterval(()=>{
   const c=clock();if(!list.length||!c||!box.offsetParent)return;
   if(c.on&&!part.length){sweep();spread(c.len)}
   if(c.on!==run){run=c.on;anims.forEach(a=>run?a.play():a.pause())}
   if(!run)return;
   if(c.t<last-1.2)spread(c.len);           // 되감았거나 다시 볼 때
   last=c.t;
   const now=performance.now(),lanes=Math.max(1,Math.floor(box.clientHeight/40));
   part.forEach((x,i)=>{
     if(sent.has(i)||c.t<x.at)return;
     if(c.t>x.at+3){sent.add(i);return}     // 때를 놓친 댓글은 건너뛴다
     let lane=0;while(lane<lanes&&(free[lane]||0)>now)lane++;
     if(lane<lanes){sent.add(i);fly(x,lane,now)}
   })
 },100);
 return {clear,watch(f){clock=f},
   fill(rows,start=0){list=rows.map(r=>{const sec=saidNum(r);return {id:r.id,text:r.text,label:whoLabel(r),mine:!!r.mine,sec:sec!=null?sec-(Number(start)||0):-1}});part=[];empty();unread(false);if(!clock()?.on)rest()},
   add(r){
     const c={id:r.id,text:r.text,label:whoLabel(r),mine:true,sec:-1};list.push(c);empty();
     if(clock()?.on){const now=performance.now();fly(c,free.length&&free[0]>now&&box.clientHeight>79?1:0,now)}else rest()
   },
   cut(id){list=list.filter(c=>c.id!==id);part=part.filter(c=>c.id!==id);sent=new Set(part.map((_,i)=>i));empty();if(!run)rest()}}
})();

// #2953: 댓글 역할 표시 — 4.1 댓글 머리줄 모듈(community-comment-head.mjs)을 그대로 다시 쓴다.
// #3499: 이 모듈에서 머리줄을 그리는 부분만 떼어 4.1과 공유하고 화면 언어의 사전 한 벌만 읽는다.
let commentHead=null,commentHeadLoad=null,offersTranslation=null;
// 브라우저가 실패한 주소도 기억하므로, 실패한 파일만 다음 누름에 새 주소로 다시 받는다.
function commentModule(path){
  let task,attempt=0;
  return ()=>task??=import(path+(attempt?'?retry='+attempt:'')).catch(error=>{
    task=null;
    attempt++;
    throw error
  })
}
const commentLang=['ko','en','ja','es','pt','th'].includes(Lang.now)?Lang.now:'en';
const commentWords=commentModule('/v41/i18n/'+commentLang+'.mjs');
const commentView=commentModule('/v41/comment-head-view.mjs');
function loadCommentHead(){
  if(commentHeadLoad)return commentHeadLoad;
  commentHeadLoad=Promise.all([commentWords(),commentView()]).then(([{default:words},{renderCommentHead}])=>{
    const text=key=>words[key]||T('comment');
    commentHead=(row,options)=>renderCommentHead(text,row,options);
    return commentHead
  }).catch(()=>{
    commentHeadLoad=null;
    return null
  });
  return commentHeadLoad
}
// 흐르는 댓글의 이름표 — 4.1 과 같은 규칙: AI 명예회원(aiTester) · 나(내 댓글) · @공개아이디
function whoLabel(r){
  const id=r.authorHandle?'@'+r.authorHandle:(r.who?'@'+r.who:'');
  if(r.aiTester)return T('aiHonorMember')+(id?' '+id:'');
  if(r.mine)return T('me');
  return id
}
let xlateOn=null,xlatePending=false;
async function translationOn(){
  if(xlateOn!==null)return xlateOn;
  if(xlatePending)return false;
  xlatePending=true;xlateOn=false;
  try{
    if(await account.translateStatus()){
      ({offersTranslation}=await import('/v41/text-translation.mjs'));
      xlateOn=true
    }
  }catch{xlateOn=false}
  return xlateOn
}
// 트리 페이지: 왼쪽은 영상과 댓글, 오른쪽은 트리 모양(shape.js). 심기 전 초안 · 놀이 결과 · 받은 링크 · 랜덤도 이 화면이다.
// 크게 보기는 같은 화면의 다른 자리 잡기다: 모양이 넓어지고 재생기는 그 옆에서 끊기지 않고 이어진다.
const TreePage=(()=>{
 const say=$('sayText');
 // #3029: 띠 단추는 무엇을 하는지 이름으로 보이게 바꿔 단다(아래 띠 = 댓글을 흘려보내는 보기).
 const flowBtn=$('say').querySelector('[data-strip=flow]');
 if(flowBtn){flowBtn.dataset.t='flowComments';flowBtn.textContent=T('flowComments')}
 let chained=false,src='',tree=null,at=0,rows=[],rowsAt='',others=new Map(),moreRun=0,moreBusy=false,moreBad=false,turn=0,busy=false,wants=false,side='',big=false,trial='',jump=0,jumped=0,hush=false,talkLoading=false,talkFailed=false;
 // 볼 수 없는 영상(디자인 11판 dead.js). 트리를 여는 것은 막지 않고, 연 뒤에 조금씩 확인한다.
 const Gone=globalThis.Gone51||null;
 let loading=0,waiting=[];      // 트리를 읽는 동안 누른 단추는 잃지 않고 준비되면 그대로 한다
 let talkFocus='',talkFocused='',talkFocusScrolled=false;const replyOpen=new Set();
 let strip=readLocal('strip')==='memo'?'memo':'flow',stripWas=null,auto=readLocal('auto')!=='0',shuffled=readLocal('shuffle')==='1',deal=null,filmOn=false;
 const savedView=readLocal('treeView');
 let view=savedView==='wide'||savedView==='solo'?savedView:'normal',beforeSolo=view==='wide'?'wide':'normal',fs=false;
 // 761px 이상의 모양과 자리는 treewide.js 가 맡는다. span: 구간만(cut) · 영상 전체(whole). loop: 끝에서 처음으로 돌기. bound: 끌어서 바꾼 구간의 새 끝
 const wide=()=>TreeWide.on(),voiceOff=()=>wide()&&readLocal('voice')==='0';let span='cut',loop=readLocal('loop')==='1',bound=0;
 const narrow=()=>innerWidth<=760,slim=matchMedia('(max-width:760px)');
 // 휴대폰의 트리 화면(디자인 11판)은 pocket51.js 가 맡는다. 휴대폰에서 트리를 처음 열 때 받고, 받지 못하면 전의 배치로 연다
 const small=matchMedia('(max-width:760px),(orientation:landscape) and (max-height:500px) and (min-width:560px)');let Pk=null,pkWait=null;
 const pk=()=>!!Pk&&!!tree&&Pk.fits(tree),both=()=>wide()||pk();
 const pocket=()=>Pk||!small.matches?Promise.resolve():pkWait??=import('/v51/pocket51.js').then(f=>{Pk=f.setup(hand);if(tree)Pk.talk(talkVisible(rows).filter(r=>!r.deleted))},()=>{pkWait=null});
 small.addEventListener('change',()=>{if(tree)void pocket().then(()=>{if(tree&&!Pk?.on){frame();if(tree)paint()}})});
 // #3000 묶음 F: 깔끔하게면 화면에 보여 줄 보기만 바꾼다(저장한 모양은 그대로) · 깔끔하게에서는 축하·공유 모양 보내기를 쉰다.
 const cleanOn=()=>typeof Clean!=='undefined'&&Clean.on();
 const displaySkin=()=>trial||(cleanOn()&&typeof Clean!=='undefined'?Clean.skin(tree):Order51.skin(tree));      // 고르지 않은 트리의 모양은 order.js 가 정한다
 let readErr=null;
 const isSanctionError=e=>['member_write_restricted','account_suspended'].includes(String(e?.code||''));
 const atBox=$('atMenu');
 let turned=false;
 // #3063 M4a(v6.17): 정면에서 트는 보기(회전 카드)는 [전체 보기] 일 때 재생기를 카드 안에 앉힌다. popped = 가운데 작은 창이 열려 있다.
 let loud=false,painting=false,popped=false,popBox=null,wideBar=null,longer=false,heat=0;      // longer: [이어서 보기]를 눌러 정한 초를 지나 보는 중
 // #3063: 남의 트리에서 순서나 꾸밈을 바꿔 봤다 — 나만 보이고 저장되지 않는다. 다시 열면 원래대로다.
 let tried=false,asWas=null,saving=false;
 // 남의 트리를 바꿔 보기 시작할 때의 모습. 다시 되돌려 놓으면 바꾼 것이 없는 셈이고, 담을 때는 무엇이 달라졌는지를 여기서 안다
 const trying=()=>{if(!tried)asWas={moments:tree.moments.map(m=>({...m})),looks:tree.looks||{}};tried=true};
 const CUT=['start','hit','end'];
 function changes(){
   if(!tried||!asWas||!tree)return null;
   const was=new Map(asWas.moments.map(m=>[m.momentKey,m])),keys=tree.moments.map(m=>m.momentKey),here=new Set(keys);
   const order=asWas.moments.map(m=>m.momentKey).filter(k=>here.has(k)).join()===keys.join()?null:keys;
   const cuts=tree.moments.flatMap(m=>{const o=was.get(m.momentKey),part=o&&Object.fromEntries(CUT.filter(k=>o[k]!==m[k]).map(k=>[k,m[k]]));return part&&Object.keys(part).length?[[m.momentKey,part]]:[]});
   const looks=Object.fromEntries(Object.entries(tree.looks||{}).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(asWas.looks[k])));
   return order||cuts.length||Object.keys(looks).length?{order,cuts,looks,was:asWas.moments}:null
 }
 // 담은 내 트리에 바꾼 것을 그대로 얹는다. 담으면 순간의 번호가 새로 붙으므로 같은 영상 · 같은 구간 · 같은 한마디로 짝을 찾는다
 async function dress(key,w,copied){
   const mine=await account.tree(key),left=mine.moments.slice(),to=new Map();
   if(copied)w.keys.forEach((k,i)=>{if(left[i])to.set(k,left[i].momentKey)});
   else{
     const link=m=>m.kind&&m.kind!=='youtube'?m.openUrl||m.url||'':m.id,cut=m=>[m.start,m.end].map(Math.round).join();
     for(const same of [(a,b)=>link(a)===link(b)&&cut(a)===cut(b)&&(a.note||'')===(b.note||''),(a,b)=>link(a)===link(b)&&cut(a)===cut(b),(a,b)=>link(a)===link(b)])
       for(const o of w.was){if(to.has(o.momentKey))continue;const i=left.findIndex(m=>same(m,o));if(i>=0)to.set(o.momentKey,left.splice(i,1)[0].momentKey)}
     for(const [k,part] of w.cuts)if(to.has(k))await account.change(key,to.get(k),part);
     if(w.order){const keys=w.order.map(k=>to.get(k)).filter(Boolean),had=new Set(keys);await account.order(key,[...keys,...mine.moments.map(m=>m.momentKey).filter(k=>!had.has(k))])}
   }
   if(Object.keys(w.looks).length){let text=JSON.stringify(w.looks);for(const [a,b] of to)text=text.replaceAll('"'+a+'"','"'+b+'"');await account.looks(key,{...(mine.looks||{}),...JSON.parse(text)})}
   await Store.load()
 }
 // 바꿔 본 남의 트리를 담을 때(app.js 의 take). 바꾼 것이 없으면 null
 function carry(t){
   const w=t===tree&&!t.mine&&changes();if(!w)return null;
   let key='',h=5381;w.keys=t.moments.map(m=>m.momentKey);for(const c of JSON.stringify([w.order,w.cuts,w.looks]))h=(h*33^c.charCodeAt(0))>>>0;
   return {sign:h.toString(36),async save(take){
     saving=true;
     try{key||=await take();await dress(key,w,!t.key);if(tree?.key===t.key&&src&&!tree.mine)tried=false;return key}
     finally{saving=false}
   }}
 }
 // 바꾼 것을 담지 않고 나가려 하면 한 번 묻는다(디자인 11판). 물었으면 true, then 은 [안 담고 나가기]를 눌렀을 때 할 일
 function leaving(then,stay=null){
   if(!tree||tree.mine||tree.mix||!Store.nick||saving||!changes())return false;
   const d=$('keepAsk'),t=tree;stay?.();
   const ko=Lang.now==='ko',say=d.querySelector('p');      // 새 글은 한국어 사전에만 있다. 다른 언어는 이미 있는 글을 쓴다
   $('keepAskTitle').textContent=T(ko?'keepTitle':'pl_discard');say.hidden=!ko;say.textContent=ko?T('keepSay'):'';$('keepYes').textContent=T(ko?'keepYes':'bringToMine');$('keepNo').textContent=T(ko?'keepNo':'pl_discardYes');
   $('keepYes').onclick=()=>{d.close();LT.take(t)};
   $('keepNo').onclick=()=>{d.close();tried=false;then()};
   if(!d.open)d.showModal();
   return true
 }
 // 내 트리에서 마지막에 본 순간. 0.9초 머물면 회원의 자리에 적고, 다시 열면 거기부터다(디자인 11판의 stay). 못 적어도 알리지 않는다
 let stayDue=null,staySent=-1e9;
 function sendStay(){
   const d=stayDue;if(!d)return;
   stayDue=null;clearTimeout(d.timer);staySent=performance.now();
   if(Store.nick&&ServerApi.mode()==='server'&&ServerApi.subject()===d.who)void ServerApi.saveExtras(d.key,{stayMomentKey:d.at},{silent:true}).catch(()=>{})
 }
 function markStay(){
   const t=tree,k=now().momentKey;
   if(stayDue&&stayDue.key!==t.key)sendStay();
   if(!t.mine||t.mix||!t.key||t.key==='ex'||(t.stayMomentKey||t.moments[0].momentKey)===k)return;
   t.stayMomentKey=k;clearTimeout(stayDue?.timer);
   stayDue={key:t.key,at:k,who:ServerApi.subject(),timer:setTimeout(sendStay,Math.max(900,staySent+5000-performance.now()))}      // 느낌 · 속마음과 저장 횟수를 나눠 쓰므로 다섯 초에 한 번을 넘지 않는다
 }
 addEventListener('pagehide',sendStay);
 const skin=()=>shapeOf(displaySkin());
 const held=()=>!!tree&&big&&!!SHAPES[skin()]?.stage,cast=()=>pk()?Pk.cast:held()?$('treeShape').lime?.el.cast||null:null;
 const still=()=>{const c=cast();return voiceOff()||(c&&!c.pocket?!(loud||c.grown):hush)};      // 소리 없이 트는 중인가
 const now=()=>tree.moments[at];
 const shelf=()=>/^s\d{1,2}$|^s\d{4,}$/.test(tree?.given||'')?tree.given:'';      // #3185: 추천 트리 번호(s1…) — words 화면 자료가 이 번호에 붙는다
 const spot=(m=now())=>m.home?.key||tree.key||shelf();            // 댓글 · 마음 · 메모가 붙는 트리 번호
 const onShelf=m=>/^s(\d{1,2}|\d{4,})$/.test(spot(m));
 const index=key=>tree.moments.findIndex(m=>m.momentKey===key);
 // 소리 단추: 좁은 화면은 소리 없이 나올 때만 [소리 켜기], 넓은 화면은 튼 뒤에 [소리 끄기] · [소리 켜기]
 const soundKey=()=>{const b=$('seeSound');b.classList.toggle('given',theirs(tree)||still());b.hidden=!still()||!screen.on;b.textContent=T('soundOn')};
 const writing=()=>document.activeElement===say||!!say.value.trim()||Memo.busy||wide()&&NoteWide.typing||!!Pk?.writing;
 // #3075: 재생기는 Tab 순서에서 빼고, 마우스로 눌러 초점이 들어가도 우리 단추(#seePlay)로 돌아온다.
 const screen=makeSeatPlayer($('seeSlot'),{
   quiet:still,
   focusBack:()=>pk()&&document.querySelector('#pkBar [data-k=shut]')||$('seePlay'),
   slow(){if(chained&&auto&&tree&&!writing()&&!Composer.on&&++jumped<tree.moments.length)ahead()},      // 12판: 저절로 이어 보던 중에만, 한 바퀴 돌면 멈춘다
   heard(v){if(v.on!==undefined){if(wide())storeLocal('voice',v.on?'1':'0');hush=!v.on&&!wide();loud=v.on;paint()}else if(v.volume>0){sndGuard=true;Volume.set(v.volume);sndGuard=false}},      // 사람이 유튜브 칸 안에서 바꾼 소리를 따른다
   blocked(){hush=true;loud=false},      // #3379: 소리 있는 저절로 재생이 막히면 소리 없이 이어 가고 소리 켜는 단추를 보인다
   // #791: 누르기를 기다리는 틱톡. 모양 안의 자리가 200×200 보다 작으면 가운데 작은 창으로 옮겨 튼다.
   press(){if(popped||!tight())return false;popUp(true);loud=true;screen.press();return true},
   state(){$('seeStill').hidden=screen.on;if(screen.waiting)cast()?.lit(true);$('treeShape').classList.toggle('playing',screen.on);$('treeShape').classList.toggle('spin',screen.playing());$('treeShape').lime?.el.lit?.(screen.on,screen.playing());soundKey();paintPlay();restill();if(!screen.on){bound=0;TreeWide.rest();$('segGo').hidden=true;drawSeg(0,0);cast()?.lit(false)}},
   tick(t,d){if(screen.playing())jumped=0;const c=cast();if(c&&!c.on&&screen.playing()&&$('shapeMenu').hidden)c.lit(true);drawSeg(t,d);if(bound&&t>=bound&&screen.playing()){bound=0;screen.pause();ended();return}goOn(t,d);const m=now(),end=m.end>0?m.end:d;stripTick?.();$('treeShape').style.setProperty('--groove',clamp((t-m.start)/Math.max(1,end-m.start),0,1).toFixed(3))},
   // 댓글을 쓰는 동안에는 다음 순간으로 넘기지 않는다.
   end(){ended()},      // #3063 M4a-2: 지도의 [차례로] 는 넘길 때 재생기가 다음 카드로 옮겨 앉으므로, 공용 재생기의 시계가 이번 차례를 끝낸 뒤에 넘긴다
   fail(code){
     if(code==='video'||code==='photo'||code==='link'||code==='text'){screen.drop();LT.toast(T('mediaFailed'));return}
     const hide=(m,g)=>{for(const [k,v] of [['gone',g||1],['out',true]])try{Object.defineProperty(m,k,{value:v,enumerable:false,writable:true,configurable:true})}catch{}};
     if(TikTok51.is(now())){screen.drop();const m=now();hide(m,code);paint();pass();return}      // #791 디자인 v7.12: 검은 오류 대신 남아 있는 것(담은 날 · 구간 · 한마디)을 보여 준다
     screen.drop();{const m=now();Gone?.failed(m.id,code);hide(m,code)}paint();
     LT.toast(code===101||code===150?T('thisVideoCantPlayHere'):T('thisVideoIsntAvailable'));pass()
   }
 });
 function ended(){
   if(hand.again?.())return;
   bound=0;if(span==='whole')span='cut';
   if(wide()&&screen.on&&NoteWide.padKey===now().momentKey){screen.seek(now().start||0);screen.resume();return}      // 메모장에 쓰는 동안에는 이 순간을 다시 튼다
   if(pk()&&Pk.mode==='write'&&screen.on){screen.seek(now().start||0);screen.resume();return}
   if((auto||popped||Detail.open||$('treePage').classList.contains('bigStage'))&&!writing()){if(Detail.open||nook())queueMicrotask(ahead);else ahead()}else{screen.pause();if(wide())paint()}
 }
 Band.watch(()=>{
   const m=tree&&now();if(!m)return null;
   if(longer||span==='whole')return {on:screen.playing(),t:Math.max(0,screen.time),len:Math.max(3,screen.length()||30)};
   const len=Math.max(3,(m.end>0?m.end:screen.length()||m.start+30)-m.start);
   let t=screen.time-m.start;
   // #2972: 순간을 옮긴 직후 재생기가 앞 순간의 시각을 잠깐 돌려준다 — 이 순간의 구간 밖 시각은 시작 전(0)으로 본다.
   if(t<-1||t>len+1)t=0;
   return {on:screen.playing(),t,len}
 });
 // #3376 12판: 틱톡은 눌러야 나오므로 이어 볼 때는 유튜브가 다 나온 뒤에 모아서 본다. 트리에 놓인 자리와 ‹ › 는 그대로다
 const tkTok=j=>TikTok51.is(tree.moments[j]),tkHas=()=>tree.moments.some(m=>TikTok51.is(m));
 const tkFlow=()=>{const r=seen(),p=r.indexOf(at),rest=r.slice(p+1).filter(j=>!tree.moments[j].out),y=rest.find(j=>!tkTok(j));return y??(tkTok(at)?rest.find(tkTok):r.find(j=>tkTok(j)&&!tree.moments[j].out))??-1};
 const tkFirstUp=()=>{const r=seen();return r.find(j=>!tkTok(j)&&!tree.moments[j].out)??r.find(j=>!tree.moments[j].out)??r[0]};      // 12판 firstUp: 유튜브가 없으면 볼 수 있는 첫 순간
 function ahead(){
   const n=tree.moments.length;
   // #2952-4: 섞어 보기(셔플) — 다음 순간을 무작위로 고른다(지금 것만 피한다).
   if(shuffled&&n>1&&both()){const l=seen().filter(i=>i!==at);if(l.length){pick(l[Math.floor(Math.random()*l.length)],true,true);return}}
   // 넓은 화면: 다음 순간이 없으면 멈춘다. ⋯ 의 [반복]을 켜면 처음으로 돈다
   if(both()){
     if(tkHas()){const j=tkFlow();if(j>=0){if(tkTok(j)&&!tkTok(at))LT.toast(T('tk_tokFirst'));pick(alive(j),true,true);return}const u=tkFirstUp();if((tree.mix||loop||TreeWide.only!==-1)&&u>=0)pick(alive(u),true,true);else{screen.pause();if(!(pk()&&Pk.end()))paint();document.dispatchEvent(new Event('lt-treedone'))}return}
     const i=beside(1);if(i>=0)pick(alive(i),true,true);else if(tree.mix&&n>1)pick(alive(seen()[0]),true,true);else{screen.pause();if(!(pk()&&Pk.end()))paint();document.dispatchEvent(new Event('lt-treedone'))}return}
   if(shuffled&&n>1){let i=at;for(let k=0;k<8&&i===at;k++)i=Math.floor(Math.random()*n);return pick(alive(i),true,true)}
   // #3063 M4a-2: 마인드맵에서 이은 선이 있으면 이은 차례로 넘어간다(디자인 v6.17 shape.js 의 routeOf). 끝에서는 처음으로(#2951).
    const r=Order51.sort(tree,route()),q=r.indexOf(at);
    if(tkHas()){const j=tkFlow();if(j>=0){if(tkTok(j)&&!tkTok(at))LT.toast(T('tk_tokFirst'));pick(alive(j),true,true);return}const u=tkFirstUp();if(u>=0)pick(alive(u),true,true);else screen.pause();return}
    if(q+1<n)pick(alive(r[q+1]),true,true);else if(n>1)pick(alive(r[0]),true,true);else screen.pause()
 }
 // 앞 · 뒤: 고른 보는 순서대로 한 순간. 끝에서는 처음으로(#2951). 넘기기만 하고 영상은 눌러야 나온다.
 // 보이는 차례(느낌 하나만 보는 중이면 그 느낌의 순간들). 넓은 화면의 beside 는 갈 곳이 없으면 -1 이다.
 const seen=()=>{const k=TreeWide.only,r=Order51.sort(tree,route());return k===-1?r:r.filter(i=>Feel51.mood(tree.moments[i])===k)};
 const beside=(d,i=at)=>{const n=tree.moments.length;if(both()){const s=seen(),p=s.indexOf(i),q=p+d,m=s.length;if(p<0)return s[d>0?0:m-1]??-1;return s[q]??(m>1&&(loop||TreeWide.only!==-1)?s[(q+m)%m]:-1)}if(Order51.way(tree)==='put')return (i+d+n)%n;const r=Order51.sort(tree,route());return r[(r.indexOf(i)+d+n)%n]};
 // 막힌 영상은 차례에서 건너뛴다(디자인 11판 tree.js 의 alive)
 const alive=(i,d=1)=>{const r=seen(),n=r.length;let p=r.indexOf(i);if(p<0)return i;for(let k=0;k<n;k++){if(!tree.moments[r[p]].out)return r[p];p=(p+d+n)%n}return i};
 const turnBy=(d,chain=false)=>{const i=tree.moments.length>1?beside(d):-1;if(i>=0)pick(alive(i,d),true,chain)};      // chain: 큰 지도와 가운데 창의 ‹ › 는 보던 자리에서 이어서 나온다(창을 새로 띄우지 않는다)
 // 모양 안에서 넘길 때는 늘 돈다
 const around=(d,i)=>{if(!both())return beside(d,i);const s=seen(),p=s.indexOf(i);return s.length?s[((p<0?0:p+d)%s.length+s.length)%s.length]:i};
 function route(){
    const items=tree.moments,links=tree.looks?.links,all=items.map((_,i)=>i);if(!Array.isArray(links)||!links.length)return all;
    const spot=new Map(items.map((m,i)=>[m.momentKey,i])),to=new Map(),into=new Set(),seen=new Set(),out=[];
    for(const [a,b] of links){const i=spot.get(a),j=spot.get(b);if(i>=0&&j>=0){to.set(i,j);into.add(j)}}
    const run=i=>{while(i!==undefined&&!seen.has(i)){seen.add(i);out.push(i);i=to.get(i)}};
    all.forEach(i=>{if(!into.has(i))run(i)});all.forEach(run);return out
  }
  // 막힌 영상은 잠깐 보여 주고 지나간다. 모두 막혔으면 한 바퀴만 돈다.
 function pass(){
   clearTimeout(jump);
   if(auto&&++jumped<tree.moments.length)jump=setTimeout(()=>{if(tree&&!writing()&&!Composer.on)ahead()},1200)      // 12판: 막힌 영상은 1.2초 뒤에 지나간다
 }

 // ---------- #3063 M4a(v6.17): 정면 재생 · 전체 보기 · 가운데 작은 창 ----------
 // 지금 순간을 튼다. 회전 카드처럼 모양 안에서 트는 보기는 넘어가는 동안 멈추고, 정면에 선 뒤에 소리 없이 시작한다.
 let atFrom=null,rolls=0;      // 57-2: 큰 메모장이 덮기 전에 보던 초. 다음 한 번의 roll 만 이 초에서 시작한다
 function roll(keep=null){
   const m=now(),c=cast(),back=atFrom;atFrom=null;
   const clip=back!=null&&back>m.start&&!(m.end>0&&back>=m.end)?{...m,start:back,end:0}:keep&&keep.id===m.id?(longer||span==='whole')?{...m,start:keep.t,end:0}:keep.t>m.start+.5&&!(m.end>0&&keep.t>m.end-.5)?{...m,start:keep.t}:m:m;      // 카드 ↔ 왼쪽 칸으로 옮겨도 보던 자리에서 이어 튼다
   if(!c||popped){screen.play(clip);return}
   const turn=++rolls,live=()=>turn===rolls&&!!tree&&now()===m&&cast()===c;      // 그 사이에 닫거나 넘기면 틀지 않는다
   screen.pause();c.lit(false);c.when(()=>{if(live())screen.play(clip)},live)
 }
 // [전체 보기] 에서 순간을 누르면 화면 가운데 작은 창에서 튼다. 바깥이나 ✕ 를 누르면 닫히고 멈춘다.
 function popUp(v,user=false){
   if(v&&!popBox){
     popBox=LT.el('div','bigPop');popBox.id='bigPop';popBox.hidden=true;popBox.innerHTML='<div class="bpDim"></div><div class="bpBox" role="dialog" aria-modal="true"><div class="bpSlot"></div><div class="bpWords"><b></b><small></small></div></div>';
     const x=LT.button('round bpX','✕',()=>popUp(false,true),T('close'));popBox.querySelector('.bpBox').prepend(x);
     popBox.querySelector('.bpDim').onclick=()=>popUp(false,true);document.body.append(popBox);
     // 창 양옆 ‹ › (← → 키도 같다). 끝에서 넘기면 처음으로 돌아간다(#2951).
     popBox.append(LT.button('round bpGo bpPrev','‹',()=>turnBy(-1,true),T('previousMoment2')),LT.button('round bpGo bpNext','›',()=>turnBy(1,true),T('nextMoment')));
     const pp=LT.button('round bpPlay','⏯',()=>{if(screen.playing())screen.pause();else if(screen.press());else if(screen.on)screen.resume();else if(!now().out)pick(at)},T('pause'));popBox.querySelector('.bpWords').prepend(pp);popBox.querySelector('.bpWords').append(Volume.bar('',hear))
   }
   if(!popBox||popped===v&&popBox.hidden===!v)return;
   popped=v;popBox.hidden=!v;document.documentElement.classList.toggle('popOn',v);
   if(v){const m=now();hush=false;popBox.classList.toggle('tik',TikTok51.is(m));popBox.querySelector('.bpBox').classList.toggle('tall',!!m?.vertical);popBox.querySelector('.bpWords b').textContent=m?(m.note||m.videoTitle||''):'';popBox.querySelector('.bpWords small').textContent=m?(at+1)+' / '+tree.moments.length:''}
   else if(user&&tree){screen.drop();if(cast()||Detail.open&&!Detail.wide)setTimeout(glide,0)}      // 사람이 닫으면 모양만 남는다(저절로 재생 없음). 회전 카드처럼 모양 안에서 도는 것과 전체 지도(#3063 M4a-2)만 다시 소리 없이 돈다
   else{screen.pause()}
   if(tree)paint()
 }
 // #3063: LP 의 판 옆 · 서재의 펼친 책은 [전체 보기] 에서 가운데 창 대신 모양 안의 자리(nook)에 재생기를 앉힌다.
 const nook=()=>{const l=$('treeShape').lime;return big&&l?.box.isConnected&&l.el.nook||null};
 // 넘기기만 해서 비어 있는 자리(가운데 작은 창 · 전체 지도의 작은 칸)에는 그 순간의 그림과 ▶ 를 둔다. 누르면 튼다.
 let stillGo=null;
 function restill(){
   const to=screen.slot,bare=!!tree&&!screen.on&&(popped||Detail.open)&&to!==$('seeSlot')&&to!==cast()?.slot&&to!==nook();
   if(!bare){stillGo?.remove();return}
   if(!stillGo){stillGo=LT.button('bpStill','',()=>{if(!now().out)pick(at)},T('play2'));stillGo.append(LT.el('img'),LT.el('b','','▶'));stillGo.firstChild.alt=''}
   LT.pic(stillGo.firstChild,now(),true);stillGo.disabled=!!now().out;if(stillGo.parentNode!==to)to.append(stillGo)
 }
 // #791: 틱톡의 공식 재생기는 200×200 보다 작게 두지 않는다. 모양 안의 자리가 그보다 작으면 가운데 작은 창에서 튼다.
 const tight=()=>{if(pk())return false;const to=cast()?.slot||(Detail.open?Detail.slot():null)||nook();return !!to&&TikTok51.is(now())&&!TikTok51.fits(to,now())};
 const popWanted=()=>!!tree&&!pk()&&(tight()||!cast()&&!nook()&&($('treePage').classList.contains('bigStage')||Detail.open));
 // 재생기가 앉을 자리: 가운데 작은 창 → 회전 카드 안 → 전체 지도의 작은 칸(#3063 M4a-2) → 왼쪽 칸
 const seat=()=>{const to=(popped&&popBox?popBox.querySelector('.bpSlot'):null)||cast()?.slot||(Detail.open?Detail.slot():null)||nook()||$('seeSlot');if(screen.slot===to)return false;const own=[$('seeSlot'),Pk?.cast.slot];return !screen.move(to,own.includes(to)&&own.includes(screen.slot))};
 // [전체 보기] 에 들어가면 회전 카드 안에서 지금 순간이 소리 없이 돈다. 영상 벽은 움직임 줄이기 · 데이터 절약에서는 저절로 틀지 않는다. 기억조각상은 여기서 틀지 않는다: 폭 760px 이하에서는 누를 때만 틀고, 컴퓨터 화면에서는 제 보기(views/statue.js)가 TreePage.play(순간, true) 로 소리 없이 튼다(그림책의 전체 보기도 같다: views/pc/book.js).
 const autoOff=()=>{try{return (typeof reduced==='function'&&reduced())||!!navigator.connection?.saveData||matchMedia('(prefers-reduced-data: reduce)').matches}catch{return false}};
 function glide(){if(!tree||popped||now().out||tight())return;if(pk()){if(autoOff())return;hush=true;loud=false;pick(at,true,true);return}if(skin()==='statue'||(skin()==='wall'&&autoOff()))return;hush=true;loud=false;pick(at,true,true)}
  // #3063 M4a-2: 마인드맵의 가운데 하트를 누르면 화면 가득한 전체 지도(detail.js). 지금 순간이 지도 옆 작은 칸에서 소리 없이 돌고, 닫으면 왼쪽 칸에서 같은 자리부터 이어 돈다.
  const mapped=()=>!!tree&&skin()==='mind'&&!cleanOn();
  function full(v){
    if(v){if(Detail.open||!mapped())return;history.pushState({inside:true,map:true},'',location.pathname+location.search);Detail.show(true);if(Detail.wide||pk()){if(!popped)screen.pause();paint();return}hush=true;loud=false;paint();if(!screen.on&&!now().out&&!tight())pick(at,true,true)}
    else if(history.state?.map)history.back();else{Detail.show(false);paint()}
  }
 // 모양이 화면 가득한 [전체 보기]. 영상 칸은 숨고 💬 ✎ 로 댓글 · 메모 칸만 연다(#2955 의 '넓게 보기' 클래스 wide 와 겹치지 않게 bigStage 라 부른다).
 function stageOn(v){
   const page=$('treePage'),was=page.classList.contains('bigStage');page.classList.toggle('bigStage',v);
   if(!v&&was&&document.documentElement.dataset.keys&&!Detail.open&&
      (page.contains(document.activeElement)||document.activeElement===document.body))Reach.put($('seeBig'));
   if(v&&!was&&!popped){if(screen.waiting)screen.drop();else screen.pause()}
   if(!v&&was&&popped)queueMicrotask(()=>popUp(false));
   if(v&&!wideBar){
     wideBar=LT.el('div','wideBar');
     const talk=LT.button('round wTalk','💬',()=>{const on=!page.classList.contains('wTalk');page.classList.toggle('wTalk',on);page.classList.remove('wMemo');if(on){strip='flow';if(side!=='talk')$('seeTalk').click();else paint()}else{if(side==='talk')$('seeTalk').click()}},T('comment'));
     const memo=LT.button('round wMemo','✎',()=>{const on=!page.classList.contains('wMemo');page.classList.toggle('wMemo',on);page.classList.remove('wTalk');if(side==='talk')side='';strip=on?'memo':'flow';paint()},T('note'));
     wideBar.append(talk,memo);page.append(wideBar)
   }
   if(!v)page.classList.remove('wTalk','wMemo');
   if(wideBar)wideBar.hidden=!v||wide()      // 넓은 화면은 아래의 한 줄(bigwide.js)이 대신한다
 }
 // 모양 안에서 틀던 영상: 그 자리에서 크게(소리 켬) · 정면을 떠나면 멈춤
 function grow(v){if(v&&!screen.on){pick(at);return}screen.sound(!still());if(v&&!screen.playing())screen.resume();soundKey()}
 function moving(back){if(pk()&&Pk.mode!=='tree')return;if(!back)screen.pause();else if(screen.on)screen.resume()}      // 휴대폰에서 다가가 보는 중에는 뒤의 모양이 움직여도 영상은 이어진다
 // #3063 M4a-2: 벚꽃 나무 · 별밤(views/scenes.js)은 놀이의 끝 장면을 그대로 쓴다. [전체 보기] 에서는 장면 하늘(#sceneSky)이 화면 뒤를 덮고 밤이면 어둡게.
  //   다른 모양으로 가거나 작게 보면 하늘을 걷고, 다른 모양이면 장면의 움직임(타이머)도 멈춘다.
  function endScene(){const sh=$('treeShape');sh.scene?.sc.stop();sh.scene=null;$('sceneSky').hidden=true;$('treePage').classList.remove('dark')}
  function scenes(){if(!['blossom','starry'].includes(skin()))endScene();else if(!big&&!(pk()&&!Pk.lie)){$('sceneSky').hidden=true;$('treePage').classList.remove('dark')}}
 // 작은 목록은 알림과 같은 자판 순서를 쓴다. 포인터로 열면 연 단추의 초점을 빼앗지 않는다.
 function enterList(box,by,shut){
   const selected=by.id==='seeMenu'?null:box.querySelector('[aria-pressed=true]');
   const first=document.documentElement.dataset.keys?selected||Reach.list(box)[0]:by;
   Reach.small(box,by,shut,first);
   if(first!==by)first?.scrollIntoView({block:'nearest'});
   else if(box===atBox)selected?.scrollIntoView({block:'nearest'})
 }
 function hideList(box,by){
   if(box.hidden)return;
   const inside=box.contains(document.activeElement);
   Reach.gone(box);
   box.hidden=true;
   if(inside&&Reach.seen(by))Reach.put(by)
 }
 const shapeBy=()=>pk()&&!Pk.lie?Pk.shape:$('seeShape');      // 모양 고르기를 여는 단추
 function closeShape(){
   hideList($('shapeMenu'),Detail.open?document.querySelector('#mapAll .mapShape'):shapeBy())
 }
 let unveil=()=>{};
 function fold(){
   if($('shapeMenu').hidden)return;
   closeShape();
   if(pk()){unveil();return}
   if(cast()&&screen.on)screen.resume()
 }
 const TINY=(()=>{const r=(x,y,w,h,a='')=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="1.600" '+a+'/>',l=d=>'<path d="'+d+'"/>',c=(x,y,q,a='')=>'<circle cx="'+x+'" cy="'+y+'" r="'+q+'" '+a+'/>';return {
   mind:c(12,12,3)+c(4,5,2)+c(20,5,2)+c(4,19,2)+c(20,19,2)+l('M6 6.500l4 3.500M18 6.500 14 10M6 17.500 10 14M18 17.500 14 14'),
   index:r(8.5,4,7,16)+l('M6 6 3 7.500v9L6 18M18 6l3 1.500v9L18 18'),shorts:r(7,2.5,10,19)+l('m11 9 3.500 3-3.500 3Z'),list:r(3,4.5,5,4)+r(3,10,5,4)+r(3,15.5,5,4)+l('M11 6.500h10M11 12h10M11 17.500h7'),
   cells:[3,9.5,16].flatMap(x=>[3,9.5,16].map(y=>r(x,y,5,5))).join(''),board:r(2.5,3.5,19,17)+r(6,8,5,5,'transform="rotate(-8 8 10)"')+r(13,10.5,5,5,'transform="rotate(7 15 13)"'),
   path:c(4,12,1.800)+c(12,12,3.400)+c(20,12,1.800)+l('M6 12h2.500M15.500 12H18'),
    blossom:l('M12 21v-7M12 14c-2-1-4-3-5-6M12 14c2-1 4-3 5-6')+c(7,7,2.2)+c(17,7,2.2)+c(12,6,2.2),starry:l('M12 4l1.5 3.2 3.5.5-2.5 2.4.6 3.5L12 12l-3.1 1.6.6-3.5L7 7.7l3.5-.5Z')+c(5,18,1)+c(19,16,1)+c(9,20,.8),      // #3063 M4a-2(디자인 v6.17 그대로)
   calendar:r(3,5,18,16)+l('M3 10h18M8 2.500V7M16 2.500V7'),lp:c(12,12,9.500)+c(12,12,3.200)+c(12,12,.6),book:l('M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14'),
   shelf:r(4,5,3.6,13)+r(9,3.5,4,14.5)+r(14.5,6,4,12)+l('M2.500 20.500h19'),
   statue:r(8,3,8,9)+l('M6 21h12M8 21l1.500-6h5L16 21M7 15h10'),love:l('M12 21v-7M12 15c-5 0-8-3-8-6.500S6.500 3 9 4c1.500.600 2.500 1.500 3 2.500.500-1 1.500-1.900 3-2.500 2.500-1 5 1 5 4.500S17 15 12 15Z'),wall:r(3,4,8,7)+r(13,4,8,7)+r(3,13,5,7)+r(10,13,11,7),
   bloom:l('M12 21v-8M12 13c-3-1-5-3-6-6M12 13c3-1 5-3 6-6')+c(6,6,2.4)+c(18,6,2.4)+c(12,9,1.2),vine:l('M12 21c-3-3 3-5 0-8s3-5 0-9')+l('M18 4a3 3 0 1 0 2.500 4.500 2.400 2.400 0 0 1-2.500-4.500Z')}})();
 const iconOf=id=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">'+(TINY[id]||TINY.cells)+'</svg>';
 function segA11y(track,total,at){
   // 안에 누를 수 있는 것(넓은 화면의 구간 손잡이 · 쿵 단추)이 있으면 바깥은 slider 역할과 초점을 뺀다(화면 낭독기가 안의 것을 읽게).
   const inner=!!track.querySelector('button,a[href],input,select,textarea,[tabindex]:not([tabindex="-1"]),[role=button],[role=slider],[role=link]');
   if(inner){
     track.removeAttribute('role');track.removeAttribute('tabindex');
     for(const a of ['aria-valuemin','aria-valuemax','aria-valuenow','aria-valuetext'])track.removeAttribute(a);
     return;
   }
   track.setAttribute('role','slider');
   if(total>0)track.setAttribute('tabindex','0');else track.removeAttribute('tabindex');
   track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax',String(total));track.setAttribute('aria-valuenow',String(at));
   track.setAttribute('aria-valuetext',total?cutTime(at)+' / '+cutTime(total):'');
 }
 function drawSeg(t,d){
   const m=tree&&now();
   if(!m)return;
   const track=$('segTrack'),total=Math.max(0,Math.round(d||0)),at=Math.min(total,Math.max(0,Math.round(t||0)));
   if(wide()){TreeWide.seg(track,{m,tree,t,d,seek:x=>screen.seek(x),trim,free:longer||span==='whole'});segA11y(track,total,at);return}
   const part=(a,b,cls)=>{const i=LT.el('i',cls);i.style.left=a/d*100+'%';i.style.width=Math.max(.6,(b-a)/d*100)+'%';return i};
   const key=m.momentKey+' '+Math.round(d);
   if(track.dataset.k!==key){
     track.dataset.k=key;
     track.replaceChildren(...(d?[
       ...tree.moments.filter(x=>x.id===m.id&&x!==m&&!x.whole).map(x=>part(x.start,Math.min(x.end,d),'mate')),
       part(m.start,m.end>0?Math.min(m.end,d):d,'sel'),LT.el('i','head')]:[]));
     $('segText').textContent=LT.list(LT.time(m)||T('whole'),d?T('wholeLen',{t:cutTime(Math.floor(d))}):'')
   }
   if(d)track.lastChild.style.left=clamp(t/d,0,1)*100+'%';
   segA11y(track,total,at);
 }
 $('segTrack').onclick=e=>{
   const r=$('segTrack').getBoundingClientRect(),d=screen.length();
   if(d)screen.seek(clamp((e.clientX-r.left)/r.width,0,1)*d)
 };
 // 자판: 왼쪽 · 오른쪽 5초, Home · End. 화면의 다른 글쇠 길(← → 로 순간 넘기기)은 [role=slider] 를 건너뛴다.
 $('segTrack').onkeydown=e=>{
   if(e.target!==e.currentTarget)return;      // 안의 손잡이·단추 글쇠는 그쪽이 받는다
   if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
   const len=screen.length();if(!len)return;
   const cur=clamp(screen.time||0,0,len);
   const to=e.key==='Home'?0:e.key==='End'?len:e.key==='ArrowLeft'?cur-5:e.key==='ArrowRight'?cur+5:null;
   if(to===null)return;
   e.preventDefault();e.stopPropagation();
   const at=clamp(to,0,len);screen.seek(at);drawSeg(at,len);
 };

 // 화면의 구간은 바로 바꾸고, 저장이 끝날 때까지 손잡이마다 마지막으로 확인한 값을 따로 둔다.
 const trims=new Set();
 let waitingTrim=null;
 function showTrim(m,side,value){
   const next={...m,[side]:value};
   tree.moments=tree.moments.map(x=>x===m?next:x);
   if(now()!==next)return;
   if(span==='cut'&&!longer&&screen.on&&(bound||screen.time<m.end-.4)){
     screen.loosen();
     bound=next.end;
   }
   $('segTrack').dataset.k='';
   drawSeg(screen.time,screen.length());
 }
 function trim(m,part,keyboard=false){
   const side=Object.keys(part)[0],from=m.momentKey;
   if(!tree||now()!==m)return;
   if(!ownTree()){
     if(!tried)LT.toast(T('tw_rangeHere'));
     trying();
     showTrim(m,side,part[side]);
     paint();
     return;
   }
   let edit=[...trims].find(x=>x.tree===tree&&x.from===from&&x.side===side);
   if(waitingTrim!==edit)flushTrim();
   if(!edit){
     edit={tree,from,side,saved:m[side]};
     trims.add(edit);
   }
   waitingTrim=edit;
   clearTimeout(edit.timer);
   edit.part=part;
   showTrim(m,side,part[side]);
   if(keyboard)edit.timer=setTimeout(flushTrim,500);
   else flushTrim();
 }
 async function flushTrim(){
   const edit=waitingTrim;
   if(!edit)return;
   waitingTrim=null;
   clearTimeout(edit.timer);
   const {tree:t,from,side,part}=edit;
   const ok=await change(k=>account.change(k,from,part),d=>{
     const m=d.moments.find(x=>x.momentKey===from);
     if(m)Object.assign(m,part);
   },{target:t,refreshOnError:false});
   if(ok)edit.saved=part[side];
   // 앞 요청의 답은 복원 기준만 바꾼다. 뒤에 누른 값은 그 답으로 덮지 않는다.
   if(edit.part!==part)return;
   trims.delete(edit);
   if(tree!==t)return;
   const m=t.moments.find(x=>x.momentKey===from);
   if(!m)return;
   if(!ok&&m[side]===part[side])showTrim(m,side,edit.saved);
   if(now()?.momentKey===from&&!waitingTrim)paint();
 }
 $('segTrack').addEventListener('focusout',()=>{
   const edit=waitingTrim;
   if(!edit)return;
   // 막대를 다시 그리며 같은 손잡이로 돌아온 초점은 이탈이 아니다.
   queueMicrotask(()=>{
     if(waitingTrim===edit&&!document.activeElement?.matches('#segTrack .grab.'+edit.side))flushTrim();
   });
 });
 addEventListener('blur',flushTrim);
 addEventListener('pagehide',flushTrim);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)flushTrim()});
 function wholeFilm(){
   const m=now();if(!m||m.out)return;longer=false;bound=0;$('segTrack').dataset.k='';span=span==='whole'?'cut':'whole';
   if(span==='whole'){if(screen.slot!==$('seeSlot')&&!popped)screen.move($('seeSlot'));screen.play({...m,start:0,end:0})}else roll();paint()
 }
 // #3181 [이어서 보기]: 정한 구간의 마지막 3초부터 나온다. 누르면 정한 초에서 멈추거나 넘어가지 않고 그 영상을 끝까지 이어 본다. 다른 순간으로 가면 다시 구간만이다.
 function goOn(t,d){const m=now();$('segGo').hidden=longer||span==='whole'||!!m.whole||!(m.end>0&&d-m.end>2&&t>=m.end-3&&t<=m.end+1.5)}
 $('segGo').onclick=()=>{if(!screen.on)return;const had=document.activeElement===$('segGo');longer=true;bound=0;$('segGo').hidden=true;screen.loosen();if(had)$('seePlay').focus({preventScroll:true})};
 // #3181 누르면 바로 나오게: 멈춰 있는 지금 순간의 재생기 하나를 미리 준비한다(소리도 재생도 없다). 정면에서 트는 모양과 데이터 절약에서는 하지 않는다.
 const warmable=()=>!!tree&&!screen.on&&!still()&&!popped&&!Detail.open&&!$('treePage').hidden&&!document.hidden;
 function warmSoon(){
   clearTimeout(heat);const m=tree&&now();
   if(!m||m.out||SHAPES[skin()]?.stage||navigator.connection?.saveData){makePlayer.cool();return}
   if(warmable())heat=setTimeout(()=>{if(tree&&now()===m&&warmable()&&!SHAPES[skin()]?.stage)void makePlayer.warm(m)},400)
 }
 // 소리 없이 나오던 영상의 소리를 켠다(소리 크기 막대 · LP 의 소리 단추).
 const hear=()=>{if(tree&&screen.on&&still())toggleSound()};
 $('seeSound').after(Volume.bar('seeVol',hear));

 // 저장한 뒤에는 화면의 트리를 새로 읽는다. 보던 순간은 번호로 찾는다.
 async function read(next,same){
   const q=new URLSearchParams(next.split('?')[1]||''),key=q.get('t');
   if(q.has('w')&&!key&&!q.has('g')){
     readErr=null;try{return await (await import('/v51/work51.js')).work(q.get('w'))}catch(e){readErr=e;return null}
   }
   if(key){readErr=null;try{return await account.tree(key)}catch(e){readErr=e;return null}}
   if(q.get('g')==='ex')return (await import('/v51/learn/practice.js')).tree();   if(/^s\d{4,}$/.test(q.get('g')||''))return (await import('/v51/crew51.js')).open(q.get('g'));      // 러브트리 친구가 심은 트리
   if(q.get('g')){if(typeof Data51==='object')await Data51.full(q.get('g'));return Store.given(q.get('g'))}   // #3194: 추천 트리 자료는 트리를 열 때 채워진다
   if(next==='/new')return Store.draft();
   if(next==='/result'||next.startsWith('/result?')){const playId=q.get('play');return playId?await Store.playResult(playId):Store.result()}
   if(next.startsWith('/mix?'))return Playlist.view(next);      // #3105 내 재생목록 · 느낌 하나만
   if(!same){const m=Store.mix();if(m&&Lang.now==='ko')m.name=T('sp_mix');return m}
   const fresh=new Map(Store.trees.flatMap(t=>t.moments.map(m=>[m.momentKey,m])));
   return {...tree,moments:tree.moments.filter(m=>fresh.has(m.momentKey)).map(m=>({...m,...fresh.get(m.momentKey)}))}
 }
 // at: 몇 번째(숫자) 또는 순간 번호(글자). 주지 않으면 보던 순간에 그대로 있는다.
 // #3063: 안전 목록(안 보기 · 차단)이 늦어도 트리 화면은 먼저 뜬다. 내 트리는 기다리지 않고 바로 그린다.
 // 남의 트리는 가린 것인지 알기 전에는 이름도 내용도 그리지 않고 확인하는 중이라고만 알린다. 목록을 못 읽은 때도 같다.
 const theirs=t=>typeof Safe==='object'&&!!t?.key&&!t.mine&&!t.mix&&!t.shelf;
 const unhid=t=>theirs(t)?{...t,moments:t.moments.filter(m=>!Safe.hidesMoment(m.momentKey))}:t;
 function hold(state,again){
   const page=$('treePage');let box=$('treeHold');page.classList.toggle('holding',!!state);
   if(!state){box?.remove();return}
   if(!box){box=LT.el('section');box.id='treeHold';box.setAttribute('role','status');page.prepend(box)}
   box.replaceChildren(LT.el('p','',T(state==='fail'?'sfCheckFailed':'sfChecking')));
   const acts=LT.el('div');if(state==='fail')acts.append(LT.button('yes small',T('loadFailedRetry'),()=>{hold('wait');again()}));
   acts.append(LT.button('line small',T('goBack'),()=>$('treeBack').click()));box.append(acts)
 }
 async function cleared(mark,again){
   if(Safe.known)return true;
   await Promise.race([Safe.ready(),new Promise(r=>setTimeout(r,1200))]);
   if(mark!==turn)return false;if(Safe.known)return true;
   leaveTree();hold('wait');await Safe.ready();      // 앞에서 못 읽었으면 여기서 한 번 더 읽는다
   if(mark!==turn)return false;if(Safe.known)return true;
   hold('fail',again);return false
 }
 // 휴대폰의 모양 속 그림과 넓은 화면의 재생 전 그림은 다른 파일이다.
 function afterFirstPicture(mark){
   if(commentHeadLoad)return;
   // 자료를 읽기 전에 이미 보였던 쓰기 칸도 처음부터 다시 살핀다.
   watchSay.disconnect();
   watchSay.observe(say);
   const m=now();
   // 글과 링크에도 내부 번호가 붙으므로 번호만으로 영상 그림을 기다리지 않는다.
   const noPicture=['link','text'].includes(m.kind)&&!m.poster&&!m.mediaMetadata?.thumbnail;
   if(!m.id||m.out||m.gone||noPicture||screen.on){void loadCommentHead();return}
   requestAnimationFrame(()=>{
     if(mark!==turn||commentHeadLoad)return;
     const image=pk()&&!Pk.lie?$('treeShape').querySelector('.sc-bud.now img'):$('seeStill').firstElementChild;
     const start=()=>{if(mark===turn)void loadCommentHead()};
     if(!image?.src){start();return}
     image.decode().then(()=>requestAnimationFrame(start),start)
   })
 }
 // 목록을 열기 전, 댓글 메뉴를 처음 누른 때부터 준비한다. 키보드로 쓰는 칸에 온 때도 같다.
 $('treePage').addEventListener('click',e=>{
   if(e.target.closest('#seeTalk,#twGo,#pkBar [data-k=talk],[data-strip=flow],button.wTalk'))void loadCommentHead()
 },true);
 say.addEventListener('focus',loadCommentHead);
 // 넓은 화면에서는 목록을 열지 않아도 쓰는 칸이 먼저 보일 수 있다.
 const watchSay=new IntersectionObserver(entries=>{
   if(tree&&entries.some(e=>e.isIntersecting)&&say.getClientRects().length)void loadCommentHead()
 });
 async function open(next,opt={}){
   watchSay.disconnect();
   const {at:to,play=false,mute=false,wear:look='',comment:focus='',kept=false}=opt,mark=++turn;
   loading=mark;let ready=false;
   try{
   if(typeof Safe==='object')void Safe.ready();
   const seat11=pocket();
   flushTrim();
   if(trims.size){
     await line;
     if(mark!==turn)return;
   }
   let same=next===src&&!!tree,found=same&&tried?tree:await read(next,same);if(Gone)found=Gone.fit(found);await seat11;
   if(mark!==turn)return;
   if(found&&found.key&&!found.mix&&Store.trees.some(x=>x&&x.key===found.key))found={...found,mine:true};      // 내 트리를 남의 트리로 잘못 알지 않는다
   if(theirs(found)&&found.moments.length){
     if(!await cleared(mark,()=>void open(next,opt)))return;
     same=same&&!!tree;
     const shutOut=(text,act)=>{LT.toast(text,act);LT.swap('/')};
     // 별명 없는 사람은 이름으로 알 수 없다: 서버가 차단 사이라고 하고 내 차단 목록에 이름 없는 사람이 있으면 가린다.
     if(found.barred&&!found.who&&Safe.unnamed||Safe.hidesWho(found.who)){shutOut(T('loShut'),[T('loMenu'),()=>Mine.open()]);return}
     const showAgain=show=>[T('sfShowAgain'),async()=>{try{await show()}catch{LT.toast(T('pleaseTryAgain'));return}LT.go(next,opt)}];
     if(Safe.hidesTree(found.key)){shutOut(T('sfStillHidden'),showAgain(()=>Safe.showTree(found.key)));return}
     const all=found;found=unhid(found);
     if(!found.moments.length){shutOut(T('sfStillHidden'),showAgain(()=>Safe.showMoment(all.moments[0].momentKey)));return}
   }
   hold('');
   if(!found?.moments.length){
    if(found)void loadCommentHead();
    // #3000 묶음 F: 공유가 취소(410)·비공개(403)·없음(404)이면 일반 안내 대신 '취소된 공유' 안내를 보여 준다.
    // #3135: 차단한 사이는 '볼 수 없는 트리예요' 하나로, 차단 여부를 못 읽으면 열지 않고 [다시 시도]를 보인다.
    // 5.1: 서버가 바쁘거나 연결이 안 된 것(5xx)도 볼 수 없는 트리가 아니므로 같은 창에 [다시 시도]를 보인다.
    const query=new URLSearchParams(next.split('?')[1]||'');
    if(query.has('w')&&!query.has('t')&&!query.has('g')){LT.toast(T(readErr?'listLoadFailed':'cantOpenThisTree'),readErr?[T('loadFailedRetry'),()=>LT.go(next,opt)]:undefined);LT.swap('/moments');return}
    const k0=query.get('t')||'';
    const code=String(readErr?.code||''),status=String(readErr?.status??readErr?.message??'');
    if(k0&&/^[A-Za-z0-9_-]{20,64}$/.test(k0)){
     if(code==='share_unviewable'){if(typeof Share!=='undefined')Share.unviewable();if(!/^\/v51?\/$/.test(location.pathname))LT.swap('/');return}
     if(/^5\d\d$/.test(status)){if(typeof Share!=='undefined')Share.unavailable(()=>LT.go(next));if(!/^\/v51?\/$/.test(location.pathname))LT.swap('/');return}
     if(['403','404','410'].includes(status)){
      if(typeof Share!=='undefined')Share.notice(T('shareRevoked'),T('shareRevokedNote'));
      if(!/^\/v51?\/$/.test(location.pathname))LT.swap('/');
      return
     }
    }
    LT.toast(T('cantOpenThisTree'));LT.swap('/');return
   }
   const stay=same?now().momentKey:'';
   if(!same){tried=false;side='';trial=look;hush=mute;loud=false;filmOn=false}
   else if(opt&&(Object.hasOwn(opt,'play')||Object.hasOwn(opt,'mute'))){hush=!!mute;loud=false}
   src=next;tree=found;mountSaySec(true);
   if(typeof focus==='string'&&focus){talkFocus=focus;talkFocused='';talkFocusScrolled=false;side='talk'}
   else if(!same){talkFocus='';talkFocused='';talkFocusScrolled=false}
   if(found.shelf&&typeof Words==='object')void Words.load(found.given).then(()=>{if(tree&&side==='talk')drawSide()});   // #3185: 자료는 추천 트리를 열 때만 불러 온다
   if(typeof Safe==='object'&&!tree.mine&&!tree.mix&&tree.key&&Safe.hidesTree(tree.key)){
    LT.toast(T('sfStillHidden'),[T('sfShowAgain'),async()=>{try{await Safe.showTree(tree.key)}catch{}open(next)}]);
    LT.swap('/');return
   }
   // 디자인 v7.12: 메모가 있는 내 트리는 메모 종이가 먼저 보인다. 좁은 화면이 쓰던 값은 stripWas 에 두었다가 폭이 줄면 돌려준다
   if(!same){if(!wide())stripWas=null;else{if(stripWas==null)stripWas=strip;strip=tree.mine&&!tree.mix&&tree.moments.some(m=>m.memo)||readLocal('strip')==='memo'&&(tree.mine||!tree.key||tree.moments.some(m=>m.memo))?'memo':'flow'}}
   naming(false);frame();setBig(!!history.state?.big&&!pk());Detail.show(!!history.state?.map&&mapped());applyView();suggestLandscape();
   const mark2=same?'':new URLSearchParams(next.split('?')[1]).get('m'),goal=typeof to==='string'?index(to):typeof to==='number'?to:mark2?index(mark2):!same&&tree.mine&&!tree.mix&&tree.stayMomentKey?alive(index(tree.stayMomentKey)):-1;
   const goalAt=clamp(goal,0,tree.moments.length-1),pend=typeof Safe==='object'&&typeof Safe.pending==='function'?Safe.pending():null;
   if(!same&&pend&&pend.kind==='comment'&&pend.shareId===tree.key&&pend.momentId===tree.moments[goalAt]?.momentKey)side='talk';
   if(talkFocus)side='talk';
   if(same&&goal<0){at=Math.max(0,index(stay));paint();talks()}
   else{
    // 남의 트리를 처음 열면 누르기를 기다린다. 조각상과 영상 벽만 소리 없이 먼저 틀고, 직접 고른 순간과 이어 보기는 그대로 둔다.
    const m=tree.moments[goalAt],first=!same&&theirs(tree)&&!tree.play&&to==null&&!kept&&(!m.kind||m.kind==='youtube'),soft=first&&!pk()&&['statue','wall'].includes(skin())&&!talkFocus&&!autoOff()&&!m.out;
    if(soft)hush=true;pick(goalAt,first?soft:play,soft);
    // #3379: 담기 창에서 넘어와 바로 재생할 때(kept)는 틱톡도 누르기를 기다리지 않는다. 다른 길로 연 트리의 틱톡은 전처럼 누를 때 튼다.
    if(kept&&play&&!m.out&&TikTok51.is(m)&&screen.waiting)screen.press()
   }
   if(wants&&Store.nick)say.focus({preventScroll:true});
   wants=false;if(!same){Limone.dared(tree);const t=tree;setTimeout(()=>{if(tree===t&&Gone)Gone.scan(t)},1600)}
   // #3000 묶음 F: 내 트리는 감정의 길 표시(30·100·300)를 살피고, 남의 공유 주소로 열었으면 공유 상태(축하 모양)를 읽는다.
   if(!same){
    if(typeof Cheer!=='undefined')Cheer.check(tree);
    const k1=new URLSearchParams(next.split('?')[1]||'').get('t')||'';
    if(tree.mine===false&&k1&&/^[A-Za-z0-9_-]{20,64}$/.test(k1)&&typeof Share!=='undefined'){
     void Share.view(tree,k1,i=>{const j=index(tree.moments[i].momentKey);if(j>=0)choose(j)}).catch(()=>null)
    }
   }
   afterFirstPicture(mark);
   ready=true;
   }finally{
     if(loading===mark){
       loading=0;
       if(ready&&waiting.length){const jobs=waiting;waiting=[];for(const job of jobs){try{job()}catch{}}}
       else if(!ready)waiting=[];
     }
   }
 }
 async function refresh({inQueue=false}={}){
   const mark=++turn,stay=now().momentKey;
   flushTrim();
   if(!inQueue&&trims.size)await line;
   if(mark!==turn)return;
   await flush();
   const found=unhid(await read(src,true));
   if(mark!==turn||!found?.moments.length)return;
   tried=false;tree=Gone?Gone.fit(found):found;at=Math.max(0,index(stay));frame();paint()
   afterFirstPicture(mark)
 }
 const canAdd=()=>!!tree&&tree.mine===true&&!tree.mix;
 const add=()=>Composer.open({tree});
 const whenReady=fn=>{if(loading||!tree){waiting.push(fn);return}fn()};
 const more=()=>whenReady(()=>{if(!tree||tree.mix)return;if(canAdd())add();else LT.take(tree)});
 function frame(){
   const live=!!tree.key||tree.mix||!!shelf(),mine=tree.mine,p=tree.play,own=mine&&!tree.mix;   // #3185: 추천 트리에도 댓글 칸이 열린다
   // #3067: 놀이 결과 트리 이름은 저장된 이름(한국어 원문) 대신 화면 언어의 놀이 이름으로 보여 준다.
   const playedTitle=p&&typeof Arcade!=='undefined'&&typeof Arcade.displayName==='function'?Arcade.displayName(p):'';
   const shownTitle=playedTitle||tree.name;document.title=shownTitle;$('treeName').textContent=shownTitle;$('nameGo').hidden=!own;
   $('treeDays').textContent=LT.days(tree.firstSavedAt);if(!mine&&tree.shelf&&!tree.crew&&tree.who&&Lang.now==='ko'&&!TreeWide.old)$('treeWho').replaceChildren(LT.el('span','',tree.who));else if(!mine&&tree.shelf)Words.owner($('treeWho'),tree);else Lovee.name($('treeWho'),tree,mine);   // #3185: 추천 트리 주인은 캐릭터로 — 이름과 얼굴만, 회원 화면으로 이어지지 않는다
   const versus=tree.versus||p?.versus,quizTurns=p?.id==='v'?((p.turns||[]).filter(x=>typeof x.correct==='boolean')):[];
   $('treeOutcome').textContent=p?.result?(p.id==='v'&&quizTurns.length&&!versus?T('quizResult',{a:quizTurns.filter(x=>x.correct).length,b:quizTurns.length}):versus?T('friendVsMe',{a:versus,b:p.result}):p.result):'';
   $('treeSend').hidden=!tree.key&&!(tree.made&&p)&&!tree.shelf&&!tree.workKey;
   $('treeOpen').hidden=!own||!tree.key;
   Share.paintRange(tree);
   $('treePlant').hidden=!tree.draft;
   $('treeAgain').hidden=!Limone.canReplay(p);$('treeAgain').textContent=T(mine?'replayThisPlay':'darePlay');
   // #3034 2)·3): 도전 보내기 단추는 주인에게만(링크는 공유 번호). 공유 번호로 연 놀이 트리는 '이 놀이로 도전하기'.
   $('treeDare').hidden=!Limone.canReplay(p)||!tree.key||!tree.mine;
   $('treeAgainNote').hidden=$('treeAgain').hidden||!tree.mine;   // #2896: 다시 하기는 새 기록으로 따로 남는다는 안내
   $('treeOwn').hidden=!own||!!p||!tree.moments.some(m=>!m.out&&(!m.kind||m.kind==='youtube'));      // 놀이는 유튜브 장면으로만 한다
   $('say').hidden=!live;$('seeLike').hidden=$('seeTalk').hidden=!live;
   // #2952-5 · #3029: 댓글 자리 셋을 이름으로 가른다 — 띠는 '댓글 흘려보내기'(보기), 오른쪽 칸은 '이 순간 댓글 보기', 입력칸은 '이 순간에 댓글 남기기'(쓰기)
   if(say&&wide()){say.placeholder=T('tw_say');say.ariaLabel=T('commentOnThisMoment')}
   else if(say){say.placeholder=tree.mine?T('commentOnThisMoment'):T('comment');say.ariaLabel=tree.mine?T('commentOnThisMoment'):T('comment')}
   say.readOnly=!Store.nick;
   $('seeAdd').hidden=!!tree.mix;$('seeAdd').textContent=canAdd()?T('saveMore2'):T('plantInMySpace');
   if((wide()||TreeWide.phone())&&!canAdd())$('seeAdd').hidden=true;TreeWide.frame(tree);
   $('seeShape').hidden=!!tree.mix;$('seeMenu').hidden=!!Store.nick&&!own&&!slim.matches&&!wide()&&!pk();if(!$('momentMenu').hidden)closeMore()
   if(typeof Storybook==='object')Storybook.entry(tree);
    if(typeof Care51==='object')Care51.entry(tree);
   globalThis.Result51?.frame(tree);      // 놀이의 끝 화면(limone/result51.js)
   globalThis.Packs51?.end(tree);      // #3180 놀이의 편: 끝 화면 아래의 한마디 · 다른 사람들 · 다음 놀이
   if(typeof Safe==='object'){
    Safe.tree(tree);Safe.moment(tree,now());
    if(!mine&&!tree.mix&&now()&&Safe.hidesMoment(now().momentKey)){
     const hidden=now().momentKey,i=tree.moments.findIndex(m=>m&&!Safe.hidesMoment(m.momentKey));
     if(i>=0){pick(i,false);return}
     LT.toast(T('sfStillHidden'),[T('sfShowAgain'),async()=>{try{await Safe.showMoment(hidden)}catch{}if(tree)paint()}]);
     LT.swap('/');return
    }
   }
 }
 // 남의 트리에서는 순서와 꾸밈을 내 화면에서만 바꿔 본다(orderHere · lookHere). 이어 보기 묶음에는 둘 다 없다.
 const orderWay=()=>tree.mix?tree.reorder||null:canAdd()?order:orderHere;
 const ways=mode=>({at,pick:i=>choose(i),nextOf:(i,d)=>Order51.way(tree)==='put'&&TreeWide.only===-1?null:around(d,i),add:canAdd()?add:null,order:orderWay(),look:tree.mix?null:canAdd()?look:lookHere,feel:canAdd()?feel:null,anniversary:canAdd()?setAnniversary:null,grow,moving,mode,full:()=>full(true)});
 // 심은 트리는 서버에, 심기 전이면 이 브라우저에 고친다.
 // #3063 M4b: 심은 트리의 저장은 누른 차례대로 하나씩 보낸다 — 순서를 바꾸고 바로 되돌리거나 감정을 잇달아 고를 때 앞 저장과 부딪히지 않게.
 let line=Promise.resolve();
 function change(send,local,{target=tree,refreshOnError=true}={}){
   const key=target.key;
   const go=async()=>{
     try{if(key){await send(key);Store.load().catch(()=>{})}else Store.edit(target,local);return true}
     catch{LT.toast(T('pleaseTryAgain'));if(refreshOnError&&tree&&tree.key===key)await refresh({inQueue:true});return false}
   };
   if(!key)return go();
   const run=line.then(go);line=run.catch(()=>{});return run
 }
 // 서른 칸에서 바꾼 순서: 모양 · 이어 보기 · 그루가 모두 이 순서를 따른다.
 // #3063 M4b(v6.24): 어느 모양에서 바꾸든 알림의 [되돌리기] 로 앞 차례로 돌아간다.
 function order(keys,back=false){
   const was=tree.moments.map(m=>m.momentKey),from=src;
   const stay=now().momentKey,by=new Map(tree.moments.map(m=>[m.momentKey,m]));
   tree.moments=keys.map(k=>by.get(k));at=index(stay);paint();
   change(key=>account.order(key,keys),d=>{const was=new Map(d.moments.map(m=>[m.momentKey,m]));d.moments=keys.map(k=>was.get(k))});
   if(!back)LT.toast(T('orderChanged'),[T('undo'),()=>{if(tree&&src===from&&tree.moments.length===was.length&&was.every(k=>index(k)>=0))order(was,true)}],3000)
 }
 // #3063: 남의 트리에서 바꾼 순서는 저장하지 않는다. 내 화면에서만 바뀐다고 알린다.
 function orderHere(keys,back=false){
   const was=tree.moments.map(m=>m.momentKey),from=src,stay=now().momentKey,by=new Map(tree.moments.map(m=>[m.momentKey,m]));
   trying();tree={...tree,moments:keys.map(k=>by.get(k))};at=index(stay);paint();
   if(!back)LT.toast(T('shpOnlyMine'),[T('undo'),()=>{if(tree&&src===from&&tree.moments.length===was.length&&was.every(k=>index(k)>=0))orderHere(was,true)}],3000)
 }
 // 남의 트리의 꾸밈은 저장 길(look · flush)을 거치지 않고 화면의 값에만 얹는다.
 function lookHere(part){const first=!tried;trying();tree.looks={...tree.looks,...part};Order51.paint(tree,now(),tried);if(first)LT.toast(T('triedNote'))}
 // #3063 M4b: 길 위에서 고르는 감정(하트 · 별 · 물방울 · 멋짐 · 귀여움, 빈 글자는 고르지 않음). 순간의 shape 칸에 남는다.
 //   word 는 [다른 마음]의 낱말이다. 다섯 가운데 하나면 비운다.
 function feel(key,shape,word=''){
   const m=tree.moments.find(x=>x.momentKey===key);if(!m)return;
   const put=x=>{x.shape=shape;if(word&&shape)x.feel=word;else delete x.feel};put(m);paint();
   change(k=>account.change(k,key,{shape,feel:shape?word:''}),d=>{const x=d.moments.find(y=>y.momentKey===key);if(x)put(x)})
 }
 // 모양에 남기는 것(보드의 자리와 글, 나무의 빛깔 …). 잇달아 고치면 마지막 것만 보낸다.
 let later=0,owed=null;
 function look(part){
   const t=tree;t.looks={...t.looks,...part};if(owed&&owed!==t)flush();owed=t;clearTimeout(later);later=setTimeout(flush,350)
 }
 async function flush(){
   const t=owed;if(!t)return;
   owed=null;clearTimeout(later);
   if(t.mine&&t.key)try{const looks=t.looks&&typeof t.looks==='object'&&'dayNotes' in t.looks?(()=>{const {dayNotes,...rest}=t.looks;return rest})():t.looks;await account.looks(t.key,looks);Store.load().catch(()=>{})}catch{LT.toast(T('pleaseTryAgain'))}
   else if(!t.key)Store.edit(t,d=>{d.looks=t.looks}
   )
 }
 // 이름 바꾸기
 const nameBox=$('nameEdit');
 function naming(v){
   nameBox.hidden=!v;$('treeName').hidden=v;$('nameGo').hidden=v||!tree?.mine||!!tree?.mix;
   if(v){nameBox.value=tree.name;nameBox.focus();nameBox.select()}
 }
 async function rename(){
   if(nameBox.hidden)return;
   const name=nameBox.value.replace(/\s+/g,' ').trim();naming(false);
   if(!name||name===tree.name)return;
   tree.name=name;frame();shape();await change(key=>account.rename(key,name),d=>{d.name=name})
 }
 $('nameGo').innerHTML=icon('pen');
 // #2954: 아래 줄 휴지통 자리를 '⋯'(더 보기)로 — 안에 '다른 트리로 옮기기' · '지우기'.
 $('nameGo').onclick=()=>naming(true);$('treeName').onclick=()=>{if(!$('nameGo').hidden)naming(true)};
 nameBox.onblur=rename;nameBox.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter')nameBox.blur();if(e.key==='Escape'){e.stopPropagation();nameBox.value=tree.name;nameBox.blur()}};
 // 순간 지우기: 되돌리면 같은 자리, 같은 번호로 돌아와 댓글과 마음도 그대로다.
 async function cutMoment(){
   const m=now(),spot=at,t=tree;
   const care=!!t.key&&typeof Care51==='object'&&Care51.on();      // #3115: 되돌리기를 최근 삭제에서 꺼내 4.1 의 칸(감정 · 날짜 · 꼬리표 · 이어진 자리)까지 돌려놓는다
   if(t.moments.length<2||(care&&!await Care51.before(t.key,m.momentKey))||!await change(key=>account.remove(key,m.momentKey),d=>{d.moments=d.moments.filter(x=>x.momentKey!==m.momentKey)}))return;
   if(care)Care51.gone(m.momentKey);
   const on=screen.playing();t.moments.splice(spot,1);frame();pick(Math.min(spot,t.moments.length-1),on);
   LT.toast(care?T('td_cutDone',1):T('momentDeleted'),[T('undo'),async()=>{      // 한꺼번에 삭제(tidy.js)와 같은 말
     if(tree!==t)return;
     if(care){if(await Care51.undoMoment(t.key,m.momentKey)&&tree===t){await refresh();pick(Math.max(0,index(m.momentKey)),false)}return}
     const {home,comments,likes,liked,...plain}=m;
     if(!await change(key=>account.restore(key,plain,spot),d=>{d.moments.splice(spot,0,m)}))return;
     t.moments.splice(spot,0,m);frame();pick(spot,false)
   }],5000)
 }
 const ownTree=()=>!!(tree&&tree.mine&&!tree.mix);
 // 순간 단추 줄에 나와 있는 단추인가. 나와 있지 않을 때(좁은 화면, 넓게 · 전체 보기 · 놀이 그림)는 같은 일을 [⋯] 안에 둔다
 const laid=id=>{const e=$(id);return !!e&&e.getClientRects().length>0};
 function leaveTree(){
   closeMore();
   closeShape();
   wipe()
 }
 function closeMore(keepHistory=false){
   const box=$('momentMenu'),wasOpen=!box.hidden;
   if(wasOpen){unveil();hideList(box,menuBy())}
   box.dataset.mode='';box.classList.remove('withList');
   if(!keepHistory&&wasOpen)dropMenuHistory()
 }
 // 추천 트리는 누구에게나 같은 주소다: 링크를 새로 만들지 않고 그 주소를 보낸다
 async function sendShelf(t){
   const url=location.origin+'/v51/tree?'+(t.workKey?'w='+encodeURIComponent(t.workKey):'g='+encodeURIComponent(t.given));
   if(matchMedia('(pointer:coarse)').matches&&typeof navigator.share==='function')try{await navigator.share({title:t.name,url});return}catch(e){if(e?.name==='AbortError')return}
   try{await navigator.clipboard.writeText(url);LT.toast(T('linkCopied'))}catch{LT.toast(T('pleaseTryAgain'))}
 }
 const menuBy=()=>pk()&&!Pk.lie?Pk.more:!laid('seeMenu')&&laid('tdMore')?$('tdMore'):$('seeMenu');
 function placeMenu(){
   const box=$('momentMenu');
   if(wide()){box.hidden=false;box.style.maxHeight='';box.style.overflowY='';TreeWide.seat(box,menuBy());return}
   const r=menuBy().getBoundingClientRect();
   box.hidden=false;
   // #3379: 휴대폰(좁은 화면 · 눕힌 화면)에서는 메뉴가 화면 높이의 70%를 넘지 않고, 길면 메뉴 안에서만 내려간다.
   box.style.maxHeight=Math.floor(innerHeight*.7)+'px';
   box.style.overflowY=box.querySelector('.menuScroll')?'hidden':'auto';
   const w=box.offsetWidth,h=box.offsetHeight;
   // 휴대폰의 트리 화면(11판)은 머리줄의 ⋯ 아래에 선다
   if(pk()&&!Pk.lie){unveil();box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';box.style.top=Math.max(8,Math.min(r.bottom+8,innerHeight-h-8))+'px';unveil=Pk.veil(box);return}
   box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
   // 낮은 가로 화면에서는 아래 메뉴가 손님의 마지막 줄을 가리지 않게 한다.
   const floor=slim.matches&&!fs&&box.querySelector('[data-go41]')?$('menu').getBoundingClientRect().top:innerHeight;
   const top=r.top-h-6>=8?r.top-h-6:Math.min((floor||innerHeight)-h-8,r.bottom+6);
   box.style.top=Math.max(8,Math.min(top,innerHeight-h-8))+'px';if(pk()){unveil();unveil=Pk.veil(box)}
 }
 // 트리의 일: 이름 · 공개 범위 · 이야기책 · 트리 메뉴(고치기 · 좋아한 날 · 삭제) · 내 순간으로 놀기, 남의 트리면 신고와 차단
 function treeRows(box){
   const who=$('treeWho'),face=who.querySelector('button,a'),said=who.textContent.trim();
   if(said&&!ownTree())box.append(face?LT.button('menuItem',said,()=>{closeMore();face.click()}):LT.el('span','menuNote',said));      // 누구의 트리인가
   const rows=[],walk=$('treeShape').querySelector('.roadWalk');if(walk)rows.push(LT.button('menuItem',walk.textContent,()=>{closeMore();walk.click()}));for(const [id,text] of [['nameGo',T('rename')],['treeOpen'],['treeBook',T('sb_book')],['treeOwn'],['treeAgain'],['treeDare'],['treeCare',T('cr_treeMenu')],['safeMoment',T('sfReport_moment')],['safeTree',T('sfReport_tree')]]){const b=$(id);if(b&&!b.hidden)rows.push(LT.button('menuItem',text||b.textContent,()=>{closeMore();b.click()}))}
   if(rows.length)box.append(LT.el('b','menuHead',T('trees')),...rows);
   box.append(LT.button('menuItem',T('pt_ask'),()=>{closeMore();Ask51.open('small')}))      // 보는 동안에는 순서 줄의 친구에게도 있다
 }
 function momentMenu(){
   const box=$('momentMenu'),own=ownTree(),more=(slim.matches||wide()||pk())&&!!tree;
   if(!box.hidden){closeMore();chooserRun++;return}
   if(!tree||(!own&&!more&&!pk()&&Store.nick))return;
   chooserRun++;box.dataset.mode='moment';
   box.classList.remove('withList');
   box.replaceChildren();
   if(own){
     box.append(LT.el('b','menuHead',T('thisMoment')));
     if(!laid('seeJot')&&tree.key&&tree.mine&&!tree.mix)box.append(LT.button('menuItem',T('rc_menu'),()=>{closeMore();const t=tree,m=now();void import('/v51/folkpick.js').then(f=>f.jot(t,m),()=>LT.toast(T('pleaseTryAgain')))}));      // #3213 언제 · 누구
     if(tree.key&&typeof Care51==='object'&&Care51.on())box.append(LT.button('menuItem',T('cr_editMoment'),()=>{closeMore();void Care51.moment(tree.key,now().momentKey)}));
     box.append(LT.button('menuItem',T('moveToOtherTree'),()=>{box.dataset.mode='';treeChooser()}));
     if(!laid('seeCut')&&tree.moments.length>1)box.append(LT.button('menuItem',T('delete'),()=>{closeMore();cutMoment()}));
   }
   // #3063 v51 배치 2: 좁은 화면에서는 반복 · 섞기 · 소리를 이 안에 모은다. 켜졌는지는 ✓ 와 aria-pressed 로 알린다(tree51.css).
   // 휴대폰: 담은 날과 보는 순서(담은 차례 · 날짜순 · 느낌끼리)도 여기에
   if(pk()){
     const day=$('orderRow').querySelector('.odDay'),ord=$('orderGo'),line=$('seeLine').textContent.trim();if(line)box.append(LT.el('span','menuNote',line));if(!day.hidden)box.append(LT.el('span','menuNote',day.title));
     const fresh=$('seeNew');if(fresh&&!fresh.hidden)box.append(LT.button('menuItem',fresh.textContent,()=>{closeMore();fresh.click()}));      // 오늘 담은 것
     if(!ord.hidden)box.append(LT.button('menuItem',ord.ariaLabel,()=>{closeMore();Order51.ways(menuBy());const m=document.querySelector('.odMenu');if(!m)return;const off=Pk.veil(m);new MutationObserver((l,o)=>{if(!m.isConnected){o.disconnect();off()}}).observe(m.parentNode,{childList:true})}))
   }
   if(pk()&&!$('segGo').hidden)box.append(LT.button('menuItem',T('segGo'),()=>{closeMore();$('segGo').click()}));      // 정한 초를 지나 이어서 보기
   if(pk()&&!own&&!tree.mix&&tree.key&&tree.moments.length>1)box.append(LT.button('menuItem',T('pt_sortTitle'),()=>{closeMore();Pk.sorter()}));      // 남의 트리: 나만 보이게 해 보기
   if(pk()&&!$('seeOut').hidden)box.append(LT.button('menuItem',$('seeOut').textContent,()=>{closeMore();screen.pause();$('seeOut').click()}));
   if(more){
     const row=(text,on,f)=>{const b=LT.button('menuItem',text,()=>{closeMore();f()});b.setAttribute('aria-pressed',String(on));box.append(b)};
     // 넓은 화면: 디자인의 단추 줄에 없는 기능을 여기에 모은다(목록에 담기 · 반복 · 섞기 · 소리 크기 · 넓게 · 영상만 · 전체 화면 · 신고).
     if(wide()){
       for(const c of typeof Playlist==='object'?Playlist.chips:[])if(!c.hidden)box.append(LT.button('menuItem',c.textContent,()=>{closeMore();$('seeMenu').focus({preventScroll:true});c.click()}));
       if(!tree.key&&!$('treeOwn').hidden)box.append(LT.button('menuItem',$('treeOwn').textContent,()=>{closeMore();$('treeOwn').click()}));
       row(T('repeat'),loop,()=>{loop=!loop;storeLocal('loop',loop?'1':'0');paint()});row(T('shuffle'),shuffled,toggleMix);
       if(screen.on&&!pk())row(T('soundOn'),!still(),toggleSound);
       row(T('viewWide'),view==='wide',()=>setView(view==='wide'?'normal':'wide'));row(T('viewSolo'),view==='solo',()=>setView(view==='solo'?beforeSolo:'solo'));row(T('fullscreen'),fs,toggleFs)
     }else{
       if(pk()){for(const c of typeof Playlist==='object'?Playlist.chips:[])if(!c.hidden)box.append(LT.button('menuItem',{plPut:T('pl_put'),plCut:T('pl_cut')}[c.id]||c.textContent,()=>{closeMore();c.click()}));row(T('repeat'),loop,()=>{loop=!loop;storeLocal('loop',loop?'1':'0');paint()})}else row(T('repeat'),auto,toggleLoop);
       row(T('shuffle'),shuffled,toggleMix);
       if(screen.on&&!pk())row(T('soundOn'),!still(),toggleSound)
     }
     if(!pk())box.append(Volume.bar('menuItem',hear));
     // 휴대폰: 머리줄에서 비켜난 트리의 일과 신고도 여기에 모은다
     if(pk()&&!Pk.lie)treeRows(box);else if(pk())box.append(LT.button('menuItem',T('pt_ask'),()=>{closeMore();Ask51.open('small')}));      // 눕힌 화면은 트리의 일이 머리줄에 있다
     const flag=$('safeMoment');if((wide()||pk()&&Pk.lie)&&flag&&!flag.hidden)box.append(LT.button('menuItem',T('sfReport_moment'),()=>{closeMore();flag.click()}));
   }
   // 설정을 열 수 없는 손님은 낮은 가로 화면에서도 같은 트리와 순간으로 간다. 휴대폰의 트리 화면에는 내 메뉴가 없어 회원도 여기서 간다.
   if(!Store.nick||pk()){
     // 가로로 돌린 직후 뜬 전체 화면 안내만 닫는다. 다른 알림은 유지한다.
     const hint=$('toast');
     if(turned&&hint.firstChild?.textContent===T('landscapeFull'))hint.hidePopover?.();
     const link=LT.el('a','menuItem',T('to41go'));
     link.href=LT.to41();
     link.ariaLabel=T('to41goLabel');
     link.dataset.to41='';
     link.dataset.go41='';
     box.append(link)
   }
   // 전체 화면에서는 그 안의 것만 보인다 — 메뉴도 함께 들어가야 단추가 살아 있다.
   (fs?$('see'):$('myhome')).append(box);
   placeMenu();
   enterList(box,menuBy(),closeMore);
   pushMenuHistory()
 }
 // #2995: 옮기기 판은 목록을 불러오는 동안 '불러오는 중', 실패하면 '다시 시도'를 보여 준다.
 let chooserRun=0, moveBusy=false, moveNameDraft='';
 // #3379: 메뉴를 열면 기록에 한 칸을 둔다 — 휴대폰의 뒤로 가기로 메뉴만 닫는다. 닫을 때는 그 칸을 거둔다.
 let menuHistory=false, ignorePop=0;
 // 거두는 뒤로 가기가 아직 가는 중이면 칸을 지금 더하지 않는다(그 뒤로 가기가 새 칸을 지나쳐 버린다). 돌아온 뒤 menuBack 이 더한다
 const pushMenuHistory=()=>{if(menuHistory||ignorePop)return;try{history.state?.momentMenu||history.pushState({...(history.state||{}),inside:true,momentMenu:true},'',location.href);menuHistory=true}catch{}};
 // 메뉴의 일이 바로 다른 화면이나 창으로 옮겼으면(기록의 맨 위가 메뉴가 아니면) 거두지 않는다 — 늦게 온 뒤로 가기가 새 화면을 되돌리지 않는다.
 const dropMenuHistory=()=>{if(!menuHistory)return;menuHistory=false;setTimeout(()=>{if(menuHistory||!history.state?.momentMenu)return;ignorePop++;try{history.back()}catch{ignorePop--}},0)};
 function menuBack(){
  if(ignorePop>0){if(!--ignorePop&&!$('momentMenu').hidden)pushMenuHistory();return true}
  const box=$('momentMenu');
  if(!box.hidden&&menuHistory){menuHistory=false;closeMore(true);return true}
  menuHistory=false;return false
 }
 function renderChooser(box,t,key,run,state){
   if(run!==chooserRun||box.hidden||box.dataset.mode!=='chooser'||!tree||tree.key!==t.key||now().momentKey!==key)return false;
   box.classList.add('withList');
   box.replaceChildren(LT.el('b','menuHead',T('chooseTreeToMove')));
   if(state==='loading')box.append(LT.el('span','menuNote',T('loadingDots')));
   else if(state==='failed'){
     box.append(LT.el('span','menuNote',T('cantLoadList')));
     box.append(LT.button('menuItem retry',T('tryAgain'),()=>{void treeChooser()}));
   }else{
     if(t.moments.length<2)box.append(LT.el('span','menuNote',T('lastMomentMoveWarns')));
     const others=Store.trees.filter(x=>x.key&&x.key!==t.key);
     if(!others.length)box.append(LT.el('span','menuNote',T('noOtherTreeToMove')));
     let find=null;
     if(others.length>12){
       find=LT.el('input','menuFind');find.type='search';find.placeholder=T('findTreeName');find.ariaLabel=T('findTreeName');find.autocomplete='off';
       box.append(find);
     }
     const scroll=LT.el('div','menuScroll');
     scroll.append(LT.button('menuItem newTree',T('newTreePlus'),()=>{renderNewTree(box,t,key,run)}));
     others.forEach(x=>{const b=LT.button('menuItem',x.name,()=>{closeMore();moveTo(x)});b.dataset.tree=x.key;scroll.append(b)});
     if(find)find.oninput=()=>{const q=find.value.trim().toLowerCase();scroll.querySelectorAll('[data-tree]').forEach(b=>{b.hidden=!!q&&!b.textContent.toLowerCase().includes(q)})};
     box.append(scroll);
   }
   box.append(LT.button('menuItem back',T('goBackArrow'),()=>{closeMore(true);momentMenu()}));
   placeMenu();
   enterList(box,menuBy(),closeMore);
   Reach.say(box.querySelector('.menuNote')?.textContent||T('chooseTreeToMove'));
   return true;
 }
 // #3379: [+ 새 트리] — 그 자리에서 이름을 적으면 그 순간으로 새 트리를 만들어 옮긴다(한 번의 작업 기록 저장).
 function renderNewTree(box,t,key,run){
   if(run!==chooserRun||box.hidden||box.dataset.mode!=='chooser'||!tree||tree.key!==t.key||now().momentKey!==key)return false;
   box.dataset.mode='new';box.classList.remove('withList');
   box.replaceChildren(LT.el('b','menuHead',T('newTreePlus')));
   const wrap=LT.el('div','menuNew');
   const inp=LT.el('input','menuName');inp.type='text';inp.maxLength=60;inp.placeholder=T('treeName');inp.ariaLabel=T('treeName');inp.autocomplete='off';inp.value=moveNameDraft||'';
   const go=LT.button('menuItem newTreeGo',T('make'),()=>{void submit()});
   wrap.append(inp,go);
   box.append(wrap,LT.button('menuItem back',T('goBackArrow'),()=>{box.dataset.mode='chooser';renderChooser(box,t,key,run,'ready')}));
   const submit=async()=>{
     if(moveBusy)return;
     const name=inp.value.replace(/\s+/g,' ').trim()||Store.freeName();
     if(t.moments.length<2){
       const ok=await LT.ask(T('lastMomentMoveWarns'),{title:T('moveToOtherTree'),okLabel:T('moveToOtherTree'),cancelLabel:T('cancel')});
       if(!ok)return
     }
     if(moveBusy)return;
     moveBusy=true;go.disabled=true;inp.disabled=true;
     const m=now(),spot=at,wasOn=screen.playing(),fromId=t.key;
     let made;
     try{made=await account.moveToNewTree(fromId,m.momentKey,name)}
     catch{moveBusy=false;go.disabled=false;inp.disabled=false;if(box.isConnected)inp.focus();LT.toast(T('moveFailed'));return}
     moveBusy=false;moveNameDraft='';
     closeMore();
     Store.load().catch(()=>{});
     const target={key:made.key,name:made.name||name};
     if(t.moments.length<2){
       LT.go('/tree?t='+encodeURIComponent(target.key));
       LT.toast(T('movedToX',{x:target.name}));
       return
     }
     t.moments.splice(spot,1);frame();pick(Math.min(spot,t.moments.length-1),wasOn);
     LT.toast(T('movedToX',{x:target.name}),[T('undo'),async()=>{
       if(tree!==t||t.moments.some(x=>x.momentKey===m.momentKey))return;
       const keys=t.moments.map(x=>x.momentKey),back=Math.max(0,Math.min(spot,keys.length));
       try{await account.move(target.key,m.momentKey,fromId)}catch{LT.toast(T('couldntUndo'));return}
       let ordered=true;
       try{await account.order(fromId,[...keys.slice(0,back),m.momentKey,...keys.slice(back)])}catch{ordered=false}
       Store.load().catch(()=>{});
       if(ordered){t.moments.splice(back,0,m);frame();pick(back,false)}
       else{t.moments.push(m);frame();pick(t.moments.length-1,false);LT.toast(T('couldntRestoreOrder'))}
     }])
   };
   inp.oninput=()=>{moveNameDraft=inp.value};
   inp.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'){e.preventDefault();void submit()}};
   placeMenu();
   enterList(box,menuBy(),closeMore);
   inp.focus({preventScroll:true});
   Reach.say(T('newTreePlus'));
   return true;
 }
 async function treeChooser(){
   const box=$('momentMenu');if(!box||!tree)return;
   const t=tree,key=now().momentKey,run=++chooserRun;
   box.hidden=false;box.dataset.mode='chooser';
   renderChooser(box,t,key,run,'loading');
   let failed=false;
   try{await Store.load();if(!Store.nick)failed=true}catch{failed=true}
   renderChooser(box,t,key,run,failed?'failed':'ready');
 }
 // 옮기기: 4.1 순간 옮기기와 같은 서버 길(account.move). 옮긴 뒤 번호를 다시 그리고, 되돌리기를 안내한다.
 async function moveTo(target){
   const m=now(),spot=at,t=tree,from=t.key,wasOn=screen.playing();
   if(!from||!target?.key)return;
   // #3135: 마지막 순간을 옮기면 원래 트리(이름·모양·공개 범위)가 서버에서 사라져 안전하게 되돌릴 수 없다 — 옮기기 전에 묻는다.
   if(t.moments.length<2){
     const ok=await LT.ask(T('lastMomentMoveWarns'),{title:T('moveToOtherTree'),okLabel:T('moveToOtherTree'),cancelLabel:T('cancel')});
     if(!ok)return
   }
   try{await account.move(from,m.momentKey,target.key)}
   catch{LT.toast(T('moveFailed'));return}
   Store.load().catch(()=>{});
   if(t.moments.length<2){   // 원래 트리가 비면 4.1 규칙대로 사라진다 — 옮긴 트리로 따라간다.
     LT.go('/tree?t='+encodeURIComponent(target.key));
     LT.toast(T('movedToX',{x:target.name}));
     return
   }
   t.moments.splice(spot,1);frame();pick(Math.min(spot,t.moments.length-1),wasOn);
   LT.toast(T('movedToX',{x:target.name}),[T('undo'),async()=>{
     if(tree!==t||t.moments.some(x=>x.momentKey===m.momentKey))return;
     // #2978: 되돌리기는 옮겼던 자리(spot)로 돌려놓는다 — 서버 옮기기는 맨 끝에 붙이므로 이어서 원래 차례로 다시 세운다.
     const keys=t.moments.map(x=>x.momentKey),back=Math.max(0,Math.min(spot,keys.length));
     try{await account.move(target.key,m.momentKey,from)}catch{LT.toast(T('couldntUndo'));return}
     let ordered=true;
     try{await account.order(from,[...keys.slice(0,back),m.momentKey,...keys.slice(back)])}catch{ordered=false}
     Store.load().catch(()=>{});
     if(ordered){t.moments.splice(back,0,m);frame();pick(back,false)}
     else{t.moments.push(m);frame();pick(t.moments.length-1,false);LT.toast(T('couldntRestoreOrder'))}
   }])
 }
 $('seeMenu').onclick=e=>{e.stopPropagation();momentMenu()};
 // #3075: 재생·멈춤을 우리 단추 하나로 다룬다(유튜브 재생기 대신). 이전·다음은 seePrev·seeNext, 닫기는 treeBack(전체 보기는 seeBig·Esc).
 function paintPlay(){
   const b=$('seePlay');if(!b)return;
   const on=screen.on,playing=on&&screen.playing();
   b.textContent=playing?'❚❚':'▶';
   const label=playing?T('pause'):T('play2');
   b.setAttribute('aria-label',label);b.title=label;b.setAttribute('aria-pressed',String(playing));
   const m=tree?now():null,playable=!m||!m.kind||m.kind==='youtube'||m.kind==='video'||TikTok51.is(m);
   b.disabled=!playable||(!on&&(!tree||!m||!!m.out));
 }
 // #791 디자인 v7.12 의 세로 영상 자리: 틀의 높이는 트리마다 하나라 순간을 넘겨도 바뀌지 않는다. 사라진 영상은 남아 있는 것을 보여 준다.
 function tikStage(m){
   const stage=$('seeStage'),ms=tree.moments,tik=ms.some(x=>TikTok51.is(x)),tall=ms.filter(x=>x.vertical).length;
   stage.classList.toggle('tik',TikTok51.is(m));stage.classList.toggle('tikAll',tik&&tall===ms.length);stage.classList.toggle('tikMix',tik&&tall<ms.length);
   const gone=!!m.gone;let g=$('seeGone');if(g)g.hidden=!gone;
   if(gone){
     if(!g){g=LT.el('div');g.id='seeGone';g.innerHTML='<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 58V30M32 40c-14 0-19-9-19-21 12 0 19 7 19 21ZM32 31c0-13 7-19 19-19 0 13-7 20-19 20M22 58h20"/></svg><b></b><small></small><p></p>';stage.append(g)}
     g.querySelector('b').textContent=T([101,150,153].includes(m.gone)?'thisVideoCantPlayHere':'videoGoneMomentStays');g.querySelector('small').textContent=LT.list(m.at?new Date(m.at).toLocaleDateString(document.documentElement.lang||undefined,{year:'numeric',month:'long',day:'numeric'}):'',LT.time(m));g.querySelector('p').textContent=m.note||''
   }
   if(!popBox)return;let b=popBox.querySelector('.bpGone');if(b)b.hidden=!gone;
   if(gone){
     if(!b){b=LT.el('div','bpGone');popBox.querySelector('.bpBox').append(b)}
     const i=LT.el('img'),a=LT.el('a','yes',T('seeOnSite'));i.alt='';i.src=LT.lemon('sleep');a.href=m.openUrl||m.url;a.target='_blank';a.rel='noopener noreferrer';b.replaceChildren(i,LT.el('b','',T([101,150,153].includes(m.gone)?'thisVideoCantPlayHere':'videoGoneMomentStays')),LT.el('p','',m.note||m.videoTitle||''),a);b.hidden=false
   }
 }
 {const still=$('seeStill').firstElementChild;still.addEventListener('load',()=>{if($('seeStage').classList.contains('tik')||wide())$('seeStage').style.setProperty('--glow','url("'+still.src.replace(/"/g,'%22')+'")')})}
 // 디자인 v7.12: 막 연 트리는 그림(seeStill)만 있고, 그림을 누르면 '누르면 틀어요' 가 나온다. ‹ › 로 넘어온 틱톡은 바로 그 모습으로 기다린다. 틱톡에는 아무것도 보내지 않는다.
 function rest(){if(!tree||screen.on||popped||painting||!TikTok51.is(now())||now().out||screen.slot!==$('seeSlot')||!$('seeStage').offsetHeight)return;const m=now();queueMicrotask(()=>{if(tree&&!screen.on&&!popped&&now()===m&&!m.out)roll()})}
 function paint(rolls=false){
   const on=screen.on,hold=held(),wasHeld=$('treePage').classList.contains('held');$('treePage').classList.toggle('held',hold);if(hold&&!wasHeld&&!on&&!popped)setTimeout(glide,0);      // 회전 카드 [전체 보기] 에 들어가면 카드 안에서 소리 없이 돈다
   stageOn(big&&!hold);if(popped&&!popWanted())queueMicrotask(()=>{if(popped&&!popWanted())popUp(false)});
   Pk?.paint();
   const m=now(),n=tree.moments.length,live=!!spot(m),said=m.comments||0;
   LT.pic($('seeStill').firstElementChild,m,true);tikStage(m);
   const line=LT.line(m),see=$('seeLine');
   see.textContent=line||T(wide()?'momentNo':'momentsN',at+1);see.classList.toggle('longRead',Array.from(line||'').length>160);
   $('seeSub').textContent=LT.list(tree.mix?m.home.name:'',!wide()&&m.videoTitle!==line?m.videoTitle:'');
   $('seeAt').textContent=(at+1)+' / '+n;$('seeAt').ariaLabel=T('atPosition',{a:at+1,b:n});
   if(both()){const s=seen(),p=s.indexOf(at);$('seeAt').textContent=(p<0?at+1:p+1)+' / '+(p<0?n:s.length);$('seePrev').disabled=beside(-1)<0;$('seeNext').disabled=beside(1)<0}
   else $('seePrev').disabled=$('seeNext').disabled=n<2;
   if(!atBox.hidden)atBox.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===at)));
   Newly.paint(tree,at,i=>choose(i));      // 오늘 담은 것: 내 트리에만(newly.js)
   if(Store.nick&&m.liked===undefined&&onShelf(m))void import('/v51/hearts51.js').then(h=>h.fill(spot(m),m,()=>{if(tree)paint()}),()=>{});
   if(wide()&&TreeWide.old)$('seeLike').replaceChildren(T('heart2'),LT.el('b','n',m.likes?String(m.likes):''));else if(wide()){const h=LT.el('span');h.innerHTML=icon('heart');$('seeLike').replaceChildren(h.firstElementChild,LT.el('span','',Lang.now==='ko'?'공감':T('heart2')),LT.el('b','n',m.likes?String(m.likes):''))}else $('seeLike').textContent=T('heart2')+(m.likes?' '+m.likes:'');$('seeLike').setAttribute('aria-pressed',!!m.liked);
   $('seeTalk').textContent=T('comment')+(said?' '+said:'');$('seeTalk').ariaLabel=T('talkSeeMoment')+(said?' '+said:'');$('seeTalk').setAttribute('aria-pressed',side==='talk');
   $('seeLoop').setAttribute('aria-pressed',String(auto));$('seeMix').setAttribute('aria-pressed',String(shuffled));paintOrder(m,n);$('treePage').classList.toggle('folded',noteFolded()&&strip==='memo');
   const outUrl=m.kind&&m.kind!=='youtube'?((['link','tiktok','vimeo','video'].includes(m.kind)&&/^https?:\/\//i.test(m.openUrl||''))?m.openUrl:''):(m.out?'https://www.youtube.com/watch?v='+m.id:'');
   $('seeOut').hidden=!outUrl;if(outUrl){$('seeOut').href=outUrl;$('seeOut').textContent=T(m.kind&&m.kind!=='youtube'?'openOriginalSite':'watchOnYoutube')}
   $('seeCount').textContent=tree.mix?T('momentsN',n):cleanOn()?T('itemsN',n):LT.count(n);
   $('seeCount').disabled=!tree.mine||!!tree.mix||cleanOn()||tree.draft;
   soundKey();paintPlay();paintFlow(said);
   TreeWide.paint(tree,m,{side,auto,span,out:!m.kind||m.kind==='youtube'?'https://www.youtube.com/watch?v='+encodeURIComponent(m.id)+(m.whole||!(m.start>0)?'':'&t='+Math.floor(m.start)+'s'):outUrl});
   $('seeSays').textContent=live&&!tree.mix?LT.talks(Store.total(tree)):'';
   $('segTrack').dataset.k='';drawSeg(screen.on?screen.time:0,screen.on?screen.length():0);
   BigWide.buttons(tree);BigWide.draw(tree,m,$('treePage').matches('.bigStage,.held'));TalkWide.draw(tree);drawStrip();drawSide();if(typeof Safe==='object'){Safe.tree(tree);Safe.moment(tree,m)}
   if(!Memo.carrying)Detail.draw(tree,at,{pick:choose,order:orderWay(),...(Detail.wide&&ownTree()?{cut(i){pick(i,false);void cutMoment()},memo:true,feel}:{cut:null,memo:false}),route:()=>Order51.sort(tree,route()),seen,ways:at=>Order51.ways(at),whole:big&&mapped(),full,shape:()=>menu(),step:d=>turnBy(d,true),seat(){if(popped||!tree)return;const k=screen.on?{t:screen.time,id:screen.clip?.id}:null;if(seat()&&k)roll(k)}});      // #3063 M4a-2: 전체 지도
    scenes();
    const keepT=screen.on?{t:screen.time,id:screen.clip?.id}:null;painting=true;shape();painting=false;
   if(seat()&&on&&!rolls)roll(keepT);
   restill();Order51.paint(tree,m,tried);warmSoon()
 }
 // 공용 asTree 는 감정(shape)을 넘기지 않는다 — 컴퓨터 화면(폭 761px 이상이고 높이 551px 이상: views/common.js 의 wide 와 같다)에서는 모든 모양에 붙이고(디자인 v7.12), 그 밖(폭 760px 이하 · 눕힌 휴대폰)에서는 전처럼 보드와 길에만 붙인다.
 const withFeel=t=>{if(globalThis.Shape51?.wide()||pk()||['board','path'].includes(skin()))t.items.forEach((x,i)=>{x.shape=tree.moments[i]?.shape||''});return t};
 // 11판 그루 번호: 서른 칸·나무·마인드맵·보드는 고른 순간을 바꾸지 않는다.
 const groveBox=LT.el('div','groveNumbers');groveBox.id='seeGroves';groveBox.hidden=true;$('seeTop').after(groveBox);
 const groveWhole=host=>['cells','love','mind','board'].includes(host.dataset.shape)&&!!host.grove;
 function grovePicture(ms){const spot=i=>{const r=Math.sqrt((i+.5)/30)*15.5,a=i*2.39996;return [24+Math.cos(a)*r*1.08,19+Math.sin(a)*r*.92]};return '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M22 46c1-6 1-10 0-16h4c-1 6-1 10 0 16Z" fill="#9a7350"/><ellipse cx="24" cy="19" rx="19.5" ry="17" fill="#7dbb6a"/>'+ms.map((m,i)=>{const [x,y]=spot(i),k=Feel51.mood(m);return '<circle cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="2.3" fill="'+(k<5?Feel51.tints[k]:'#fff3cf')+'"/>'}).join('')+'</svg>'}
 function groves(){
   const host=$('treeShape'),n=tree?.moments.length||0,last=Math.ceil(n/30)-1,whole=groveWhole(host),g=clamp(whole?host.grove.g:Math.floor(at/30),0,Math.max(0,last));
   groveBox.hidden=last<1||!!side||host.dataset.shape==='path';if(groveBox.hidden){groveBox.replaceChildren();return}
   const go=k=>{if(k===g)return;if(whole){host.grove.g=k;host.again();groves()}else pick(Math.min(n-1,k*30),false)};
   const focused=groveBox.contains(document.activeElement)?document.activeElement.dataset.g:null,scroll=groveBox.scrollLeft,keys=[];
   const fresh=new Set(Newly.of(tree).map(i=>Math.floor(i/30)));
   if(g>0){const b=LT.button('groveTree','',()=>go(g-1),T('groveN',g));b.innerHTML=grovePicture(tree.moments.slice((g-1)*30,g*30));keys.push(b)}
   for(let k=0;k<=last;k++){const b=LT.button('groveDot','',()=>go(k),T('groveN',k+1));b.dataset.g=k;b.title=T('groveN',k+1);b.classList.toggle('hasNew',fresh.has(k));b.append(LT.el('span','',String(k+1)));b.setAttribute('aria-pressed',String(k===g));keys.push(b)}
   groveBox.replaceChildren(...keys);groveBox.scrollLeft=scroll;if(focused!=null)groveBox.querySelector('[data-g="'+focused+'"]')?.focus({preventScroll:true})
 }
 // 공용 서른 칸의 끌어서 옮기기와 이전·다음 단추는 그대로 둔다.
 $('treeShape').addEventListener('click',e=>{if(e.target.closest?.('.groves button'))queueMicrotask(()=>{if(tree)groves()})});
 function shape(){
   if(!Memo.carrying)drawShape($('treeShape'),withFeel(asTree({...tree,skin:displaySkin()})),{...ways(big||pk()&&!Pk.lie?'full':'small'),seat(){if(painting||!tree)return;const k=screen.on?{t:screen.time,id:screen.clip?.id}:null;if(seat())roll(k)}});
   groves();Memo.tray(tree);NoteWide.tray();paintOrder(now(),tree.moments.length)
 }
 // #3000: 2판 '순서' — 7차처럼 끌어서 바꾸는 모양(마인드맵 · 나무 · 서른 칸 · 보드 · 재생목록 · 그림책 · 서재)과 달력에는 두지 않는다(수정목록 ⑤).
 const SELF_ORDER=['mind','love','cells','board','list','book','shelf','calendar','path'];      // #3063 M4b: 길도 그 자리에서 끌어 바꾼다
 const skinNow=()=>shapeOf(trial||(tree?Order51.skin(tree):'love'));
 const orderable=()=>!!tree&&!tree.mix&&!side&&tree.moments.length>1&&!SELF_ORDER.includes(skinNow())&&!(big&&skinNow()==='lp');      // LP 의 전체 화면에는 제 [순서 바꾸기] 가 있다
 function paintOrder(m,n){
  $('seeOrder').hidden=!orderable();
  $('seeOrder').setAttribute('aria-pressed',String(filmOn));
  const box=$('film'),show=filmOn&&orderable();
  box.hidden=!show;if(!show){box.replaceChildren();return}
  const row=LT.el('div','reelRow');
  row.append(...tree.moments.map((x,i)=>{
   const b=LT.button('shot','',()=>{if(!Memo.carrying)pick(i)},LT.line(x)||T('momentNo',i+1));
   const img=LT.pic(LT.el('img'),{...x,thumb:true});img.alt='';b.append(img,LT.el('u','',String(i+1)));b.dataset.i=String(i);b.setAttribute('aria-pressed',String(i===at));return b
  }));
  box.replaceChildren(row);
  sortable(row,{kids:'.shot',done(a,b){if(a===b)return;const keys=tree.moments.map(x=>x.momentKey),[k]=keys.splice(a,1);keys.splice(b,0,k);orderWay()?.(keys)}});
  row.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'center'})
 }
 $('seeOrder').onclick=()=>{filmOn=!filmOn;paint()};
 // 막대를 누르면 두 자리가 바뀐다(순서는 모양 · 이어 보기 · 그루가 모두 따른다).
 $('film').addEventListener('click',e=>{
  const shot=e.target.closest('.shot');if(!shot||!tree)return;
  if(e.altKey||e.shiftKey){const i=+shot.dataset.i;if(i<=0)return;const keys=tree.moments.map(x=>x.momentKey);[keys[i-1],keys[i]]=[keys[i],keys[i-1]];orderWay()?.(keys);filmOn=true;paint()}
  else pick(+shot.dataset.i)
 });
 // 영상 아래 띠: 쪽지(메모) 또는 흐르는 댓글
 let stripTick=null;
 const noteViewOf=t=>['stick','letter','sub'].includes(t.looks?.memoView)?t.looks.memoView:'letter';
 const noteFolded=()=>tree?.looks?.memoFold==='off';
 // 남의 트리는 공개한 메모만 보이고 쓰지 못한다(서버도 memoOpen 이 아니면 메모를 빼고 준다).
 const noteCanWrite=()=>!!tree&&!tree.mix&&!tree.workKey&&(tree.mine||!tree.key);
 function drawStrip(){
   if(wide()&&tree){drawWide();return}NoteWide.out();
   const flow=(strip==='flow'||!!tree&&TreeWide.noMemo(tree))&&!!spot();
   $('band').hidden=!flow;$('paperSlot').hidden=flow;
   $('say').querySelectorAll('[data-strip]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.strip==='flow')===(flow||strip==='flow')));
   // 메모와 함께 받은 트리에서는 누구의 메모인지 적는다(디자인 v7.12 ease.js)
   if(!wide()){const b=$('say').querySelector('[data-strip=memo]'),who=Lang.now==='ko'&&theirs(tree)&&tree.moments.some(m=>m.memo)&&tree.who||'';b.textContent=who?T('memoOf',{x:who.length>7?who.slice(0,6)+'…':who}):T('note')}
   $('seeSound').classList.toggle('given',theirs(tree)||still());
   $('treePage').classList.toggle('folded',noteFolded()&&!flow);
   stripTick=null;
   if(flow||!tree)return;
   const m=now();
   const wrap=Memo.panel({tree,m,canWrite:noteCanWrite(),time:()=>screen.on?screen.time:null,
     onView:v=>{look({memoView:v});paint()},
     onFold:v=>{look({memoFold:v});paint()},
     onSeek:t=>{if(screen.on&&t>m.start&&t<(m.end||1e9)+.5)screen.seek(t)},
     onAdd:(text,t)=>noteAdd(text,t)});
   stripTick=wrap?wrap._tick:null;
   $('paperSlot').replaceChildren(wrap)
 }
 // 넓은 화면(확정 디자인 v7.12): 메모 종이 한 장이나 흐르는 댓글. 그리기는 notewide.js 가 한다.
 // 그림책은 책장 안에서 메모를 읽는다. 댓글이 없는 임시 트리에는 메모 탭을 남긴다.
 const onlyFlow=()=>TreeWide.noMemo(tree)||(skin()==='book'&&!!spot());
 function drawWide(){
   const commentsOnly=onlyFlow();
   const flow=(strip==='flow'||commentsOnly)&&!!spot();
   $('see').querySelector('[data-strip=memo]').hidden=commentsOnly;
   $('band').hidden=!flow;$('paperSlot').hidden=flow;$('treePage').classList.remove('folded');
   NoteWide.draw(tree,now(),!flow);stripTick=flow?null:NoteWide.live;
   $('see').querySelectorAll('[data-strip]').forEach(b=>{b.setAttribute('aria-pressed',String((b.dataset.strip==='flow')===flow));if(b.dataset.strip==='flow')b.hidden=!spot()})
 }
 // 쪽지에 한 줄 더하기(지금 초에 남긴다). 줄마다 초를 ticks 에 적는다.
 async function noteAdd(text,t){
   if(!tree)return false;const m=now(),old=String(m.memo||'').replace(/\s+$/,'');
   const line=old?old.split('\n').length:0,memo=(old?old+'\n':'')+text;
   if(memo.length>2000){LT.toast(T('memoIsFull'));return false}
   const ticks=[...(Array.isArray(m.ticks)?m.ticks:[]).filter(k=>k.line<line),{line,t:Math.max(0,Math.round(Number(t)*10)/10)}];
   const ok=await Memo.put(tree,m,memo,ticks);
   if(ok){
     paint();
     Reach.say(T('settingsSaved'))
   }
   return !!ok
 }
 // 기념일(수정목록 ⑤): 달력의 '좋아한 지 N일째' 기준 날. 없으면 트리 전용 값에 저장한다.
 async function setAnniversary(date){
   if(!tree||!canAdd())return;
   const v=typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)?date:null;
   const t=tree,was=t.anniversaryDate;t.anniversaryDate=v;paint();
   if(t.key){try{await account.saveTreeExtras(t.key,{anniversaryDate:v})}catch(e){t.anniversaryDate=was;if(tree===t)paint();if(!isSanctionError(e)&&!['saveTreeExtras'].includes(String(e?.code||'')))LT.toast(T('pleaseTryAgain'))}}
   else Store.edit(t,d=>{d.anniversaryDate=v})
 }
 // #2953: 댓글 머리줄 — 4.1 commentHead(역할 표시·공개 아이디·주인 칩)를 그대로 쓴다. v5 에는 4.1 사람 페이지가 없어 링크는 글자만 남긴다.
function commentHeadFor(r){
   // 사전을 기다리느라 본문을 가리지 않는다. 답글·수정 칸은 그대로 두고 이름만 바꾼다.
   const fallback=()=>LT.el('small','',(whoLabel(r)||T('comment'))+(r.edited?T('commentEdited'):''));
   if(!commentHead){
     const name=fallback();
     commentHeadLoad?.then(head=>{if(head&&name.isConnected)name.replaceWith(commentHeadFor(r))});
     return name
   }
   try{
     const when=Date.parse(r.createdAt||'')||0;
     const tail=(when?' · '+LT.ago(when):'')+(r.edited?T('commentEdited'):'');
     const h=commentHead(r,{tail,ownerHandle:''});
     h.querySelectorAll('a').forEach(a=>{const sp=document.createElement('span');sp.className=a.className;sp.textContent=a.textContent;a.replaceWith(sp)});
     return h
   }catch{return fallback()}
 }
 // #1846: 댓글 한 단계 답글 묶음 — 4.1 commentThreads 와 같은 규칙(부모 순서, 답글은 오래된 순, 숨긴 부모의 답글은 함께 숨김).
 // 넓은 화면의 [댓글] 칸에는 이 트리의 댓글 수를 붙인다
 const allSaid=()=>tree.mix?now().comments||0:Store.total(tree)+TalkWide.said(tree);
 const paintFlow=()=>{if(!wide()||!flowBtn)return;const n=allSaid();flowBtn.textContent=T('comment')+(n?' '+n:'')};
 // 넓은 화면의 목록에는 다른 순간과 트리에 단 댓글도 섞여 있다. 어느 순간의 것인지 찾아 그 자리에 답하고 고친다(null 은 트리에 단 것).
 const momentOf=r=>both()&&typeof r?.momentId==='string'?tree.moments.find(x=>x.momentKey===r.momentId)||null:now();
 const listOf=m=>{if(m===now())return rows;const k=m?m.momentKey:'';if(!others.has(k))others.set(k,[]);return others.get(k)};
 const saidMore=(m,d)=>{if(m)m.comments=Math.max(0,(m.comments||0)+d);else TalkWide.said(tree,TalkWide.said(tree)+d);paintTalkCount()};
 const sameTalk=(t,m)=>!!tree&&(both()?tree.key===t.key:now()===m);
 function paintTalkCount(){
   const m=now();if(!m)return;
   const n=Number(m.comments)||0;paintFlow(n);
   $('seeTalk').textContent=T('comment')+(n?' '+n:'');$('seeTalk').ariaLabel=T('talkSeeMoment')+(n?' '+n:'')
 }
 function talkThreads(list){
   const rows0=Array.isArray(list)?list:[];
   const visible=new Map();
   for(const r of rows0){if(!r||!r.id)continue;if(typeof Safe==='object'&&Safe.hidesComment(r.id))continue;visible.set(r.id,r)}
   const tops=[],byParent=new Map();
   for(const r of rows0){
     if(!r||!visible.has(r.id))continue;
     if(r.parentId){
       const parent=visible.get(r.parentId);
       if(!parent||parent.parentId)continue;
       if(!byParent.has(parent.id))byParent.set(parent.id,[]);
       byParent.get(parent.id).push(r);
     }else tops.push(r);
   }
   return tops.slice().reverse().map(parent=>({parent,replies:byParent.get(parent.id)||[]}))
 }
 function talkVisible(list){
   const out=[];
   for(const t of talkThreads(list))out.push(t.parent,...t.replies);
   return out
 }
 function talkActButton(text,fn,cls='talkAct'){
   const b=LT.button(cls,text,fn);b.type='button';return b
 }
 function talkNote(box,text){
   let n=box.querySelector('.talkErr');
   if(!n){n=LT.el('p','talkErr','');n.setAttribute('role','status');box.append(n)}
   n.textContent=text||'';n.hidden=!text;
 }
 function toggleReply(li,parent){
   if(!Store.nick){LT.login();return}
   const next=li.nextElementSibling;
   if(next&&next.classList?.contains('talkReplyForm')&&next.dataset.for===parent.id){
     next.remove();li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','false');return
   }
   li.parentElement?.querySelectorAll(':scope > .talkReplyForm').forEach(n=>n.remove());
   const slot=LT.el('li','talkReplyForm');slot.dataset.for=parent.id;
   const form=LT.el('form','talkForm');form.dataset.for=parent.id;
   const input=LT.el('textarea','talkInput');input.maxLength=1000;input.required=true;input.placeholder=T('replyPlaceholder');input.setAttribute('aria-label',T('replyInput'));
   const submit=LT.el('button','yes small',T('replySubmit'));submit.type='submit';
   const cancel=talkActButton(T('cancel'),()=>{slot.remove();li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','false')},'line small');
   const note=LT.el('p','talkErr','');note.hidden=true;note.setAttribute('role','status');
   form.append(input,submit,cancel,note);
   form.onsubmit=async e=>{
     e.preventDefault();
     const text=input.value.trim();if(!text){talkNote(form,T('commentRequired'));input.focus();return}
     const m=momentOf(parent),t=tree,key=m?spot(m):t?.key;if(!key||!tree)return;
     submit.disabled=true;
     try{
       const got=m?await account.comment(key,m.momentKey,text,parent.id):await TalkWide.post(t,text,parent.id);
       if(!sameTalk(t,m))return;
       Reach.say(T('settingsSaved'));
       saidMore(m,1);if(both())replyOpen.add(parent.id);
       const row={...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:parent.id,deleted:false,
         who:got?.who||Store.nick,text:got?.text||text,mine:true,edited:false,
         canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||new Date().toISOString(),
         authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,
         shareId:got?.shareId||tree.key,momentId:m?m.momentKey:''};
       if(m)Object.assign(row,CommentSec.saidOf(row));
       if(row.id)listOf(m).push(row);
       Band.fill(talkVisible(rows).filter(r=>!r.deleted),now()?.start||0);
       drawSide();
     }catch(err){
       submit.disabled=false;
       if(!isSanctionError(err)){const said=T(String(err?.message)==='503'?'saveUnsure':'pleaseTryAgain');talkNote(form,said);LT.toast(said)}
     }
   };
   slot.append(form);li.after(slot);li.querySelector('.talkReplyOpen')?.setAttribute('aria-expanded','true');input.focus()
 }
 function startEdit(li,r){
   if(!tree||li.dataset.editing==='1')return;
   li.dataset.editing='1';
   const original=r.text||'';
   li.replaceChildren();
   const form=LT.el('form','talkEditForm');form.dataset.for=r.id;
   const input=LT.el('textarea','talkInput');input.maxLength=1000;input.required=true;input.value=original;input.setAttribute('aria-label',T('commentEditInput'));
   const save=LT.el('button','yes small',T('commentSave'));save.type='submit';
   const cancel=talkActButton(T('cancel'),()=>{delete li.dataset.editing;if(tree&&side==='talk')drawSide()},'line small');
   const note=LT.el('p','talkErr','');note.hidden=true;note.setAttribute('role','status');
   form.append(input,save,cancel,note);
   form.onsubmit=async e=>{
     e.preventDefault();
     const text=input.value.trim();if(!text){talkNote(form,T('commentRequired'));input.focus();return}
     const m=momentOf(r),t=tree;save.disabled=true;
     try{
       const idx0=listOf(m).findIndex(x=>x.id===r.id),prev0=idx0>=0?listOf(m)[idx0]:null,old=prev0&&m&&prev0.secInText?saidNum(prev0):null;
        const body=old!=null?CommentSec.stamp(old,text):text;
        const got=m?await account.editComment(spot(m),m.momentKey,r.id,body):await TalkWide.edit(r.id,text);
       if(!sameTalk(t,m))return;
       const list=listOf(m),idx=list.findIndex(x=>x.id===r.id);
       if(idx>=0){
         const prev=list[idx],merged={...prev,...(got||{}),who:got?.who||prev.who,text,edited:true,canEdit:true};
         if(saidNum(prev)!=null)merged.sec=saidNum(prev);list[idx]=merged;
       }
       Band.fill(talkVisible(rows).filter(x=>!x.deleted),now()?.start||0);
       drawSide();
     }catch(err){
       save.disabled=false;
       if(!isSanctionError(err)){talkNote(form,T('pleaseTryAgain'));LT.toast(T('pleaseTryAgain'))}
     }
   };
   li.append(form);input.focus()
 }
 async function restoreRow(r,btn){
   if(btn)btn.disabled=true;
   try{await account.restoreComment(r.id);if(tree&&side==='talk'){if(both()&&momentOf(r)!==now()){others.delete(r.momentId||'');void moreTalks()}else await talks()}}
   catch(err){if(btn)btn.disabled=false;if(!isSanctionError(err))LT.toast(T('commentRestoreFailed'))}
 }
 // #2953·#2972: '번역 보기' — 4.1 과 같은 서버 번역 창구(POST /api/text-translations). 응답은 {status:'ok', translated_text, …} 이고
 // ok:true 는 4.1 화면 쪽 래퍼가 붙이던 값이라 서버 본문에는 없다. 실패하면 단추를 없애지 않고 '번역하지 못했어요 · 다시'로 남긴다.
 function translateButton(r,p){
   let badge=null;
   const b=LT.button('xlate',T('translateView'),async()=>{
     if(b.dataset.on==='1'){delete b.dataset.on;b.textContent=T('translateView');p.textContent=r.text;if(badge){badge.remove();badge=null}return}
     b.disabled=true;b.textContent=T('translating');
     const retry=msg=>{b.disabled=false;b.textContent=T('translateFailed');if(msg)LT.toast(msg)};
     try{
       const got=await account.translateComment(r.id,r.shareId);
       if(got&&(got.status==='ok'||got.ok===true)&&typeof got.translated_text==='string'&&got.translated_text){
         b.disabled=false;b.dataset.on='1';b.textContent=T('seeOriginal');
         p.textContent=got.translated_text;
         badge=LT.el('span','xlateBadge',T('aiTranslation'));p.before(badge)
       }else retry()
     }catch(e){
       retry(String(e?.code||'')==='translation_limit'?T('translationLimitToday'):'')
     }
   });
   b.type='button';
   return b
 }
 // 오른쪽 칸: 트리 모양 대신 이 순간의 댓글이나 메모 모음을 편다.
 function drawSide(){
   if(!spot()&&side!=='days')side='';
   $('treeShape').hidden=!!side;$('sidePanel').hidden=!side;$('seeMore').hidden=!!side;
   if(!side)return;
   if(side==='days'){TreeWide.daysPanel($('sidePanel'),tree,at,{pick:choose,shut(){side='';paint();$('seeGauge').focus({preventScroll:true})},calendar:tree.mix?null:()=>{side='';void wear('calendar')}});return}
   void loadCommentHead();
   if(both()){drawTalkWide();return}
   const threads=talkThreads(rows),flat=talkVisible(rows),visibleCount=flat.filter(r=>!r.deleted).length;
   const head=LT.el('header'),shut=LT.button('plain',T('close'),()=>{side='';paint()});
   head.append(LT.el('h3','',T('talkThisMoment',{x:LT.talks(visibleCount)||T('comment')})),shut);
   if(side==='talk'&&xlateOn===null&&!xlatePending)void translationOn().then(()=>{if(xlateOn&&side==='talk'&&tree)drawSide()});
   const list=LT.el('ul','talks');
   const rowLi=(r,isReply)=>{
     const li=LT.el('li',(isReply?'talkReply':'talkTop')+(r.deleted?' talkDeleted':''));
     li.dataset.commentId=r.id||'';
     if(r.deleted){
       li.append(LT.el('p','talkGone',T('commentDeleted')));
       if(r.canRestore===true)li.append(talkActButton(T('commentRestore'),()=>restoreRow(r,li.querySelector('.talkRestore')),'line small talkRestore'));
       return li
     }
     li.append(commentHeadFor(r));
     const p=LT.el('p','',r.text);li.append(p);
     const acts=LT.el('div','talkActs');
     if(!isReply){
       const reply=talkActButton(T('replyAction'),()=>toggleReply(li,r),'talkAct talkReplyOpen');
       reply.setAttribute('aria-expanded','false');acts.append(reply)
     }
     if(r.canEdit===true||(r.mine&&r.canEdit!==false))acts.append(talkActButton(T('editWord'),()=>startEdit(li,r),'talkAct talkEdit'));
     if(r.canDelete===true||(r.mine&&r.canDelete!==false))acts.append(LT.button('plain',T('delete'),()=>erase(r)));
     if(acts.children.length)li.append(acts);
     if(typeof Safe==='object')Safe.comment(li,{...r,shareId:r.shareId||tree.key,momentId:now().momentKey},()=>typeof tree.who==='string'&&tree.who&&!tree.mine&&Safe.hidesWho(tree.who)?LT.go('/'):talks());
     if(side==='talk'&&xlateOn===true&&!r.mine&&r.id&&r.shareId&&offersTranslation?.(r.text,Lang.now))li.append(translateButton(r,p));
     return li
   };
   for(const {parent,replies} of threads){
     list.append(rowLi(parent,false));
     const expanded=replyOpen.has(parent.id),shown=expanded?replies:replies.slice(0,3);
     for(const rep of shown)list.append(rowLi(rep,true));
     if(replies.length>shown.length){
       const more=LT.el('li','talkMore');
       const b=talkActButton(T('moreReplies',{n:replies.length-shown.length}),()=>{replyOpen.add(parent.id);drawSide()},'line small talkMoreBtn');
       b.setAttribute('aria-expanded','false');more.append(b);list.append(more)
     }
   }
   const wantFocus=talkFocus||talkFocused;
   if(wantFocus){
     const target=[...list.children].find(x=>x.dataset.commentId===wantFocus);
     if(target){
       target.classList.add('talkFocus');
       if(talkFocus&&!talkFocusScrolled){talkFocused=wantFocus;talkFocusScrolled=true;talkFocus='';try{target.scrollIntoView({block:'center',inline:'nearest'})}catch{}}
     }else if(talkFocus&&!talkLoading&&!talkFailed&&rows.length)talkFocus='';
   }
   const wordRows=tree&&typeof Words==='object'?Words.rowsFor(tree.given||tree.key,now().momentKey):[];   // #3185: 추천 트리의 화면 자료 줄 — 수에는 섞지 않는다
   list.append(...wordRows.map(r=>Words.li(r)));
   if(!threads.length&&!wordRows.length){
     if(talkLoading)list.append(LT.el('li','nothing',T('loadingDots')));
     else if(talkFailed){
       const li=LT.el('li','nothing');li.style.cssText='display:flex;flex-direction:column;align-items:center;gap:8px';
       li.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>talks()));list.append(li)
     }else list.append(LT.el('li','nothing',T('noCommentsYet')))
   }else if(talkFailed){
     const li=LT.el('li','nothing');li.style.cssText='display:flex;flex-direction:column;align-items:center;gap:8px';
     li.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>talks()));list.append(li)
   }
   const keepUndo=[...$('sidePanel').children].filter(n=>n.classList?.contains('community-comment-undo'));
   $('sidePanel').replaceChildren(head,list,...keepUndo)
 }
 // ---------- 넓은 화면의 댓글 목록(확정 디자인 v7.12): 트리에 달린 댓글을 모두 모아 [이 트리 전체 · 몇 번 순간 · 이 영상 · 쇼츠]로 거른다 ----------
 // 답글 · 고치기 · 삭제 · 되살리기 · 신고 · 번역은 좁은 화면의 것과 같은 함수를 쓴다.
 async function moreTalks(){
   if(!both()||!tree||tree.mix||!spot())return;const t=tree,run=++moreRun,need=[null,...t.moments.filter(m=>m!==now()&&m.comments)].filter(m=>!others.has(m?m.momentKey:''));
   if(!need.length){moreBusy=false;return}
   moreBusy=true;moreBad=false;let next=0;
   const worker=async()=>{while(next<need.length){const m=need[next++];try{
     const got=m?await Talk.rows(spot(m),m.momentKey):await TalkWide.read(t);if(run!==moreRun)return;const list=(Array.isArray(got)?got:[]).filter(r=>r&&r.id);
     if(m!==now()){others.set(m?m.momentKey:'',list);const n=talkVisible(list).filter(r=>!r.deleted).length;if(m){if(list.length<100)m.comments=n}else TalkWide.said(t,n)}
   }catch(e){if(run!==moreRun)return;if(!(m===null&&e?.status===404))moreBad=true}}};
   await Promise.all([worker(),worker(),worker()]);
   if(run!==moreRun||tree?.key!==t.key)return;moreBusy=false;paintTalkCount();if(side==='talk')drawSide()
 }
 function drawTalkWide(){
   const all=TalkWide.aim==='tree'&&!tree.mix,only=TalkWide.only,ms=tree.moments,mine=now(),count=list=>talkVisible(list).filter(r=>!r.deleted).length;
   if(all&&!moreBusy&&!moreBad&&[null,...ms.filter(m=>m!==mine&&m.comments)].some(m=>!others.has(m?m.momentKey:'')))void moreTalks();
   const head=LT.el('header'),shut=LT.button('plain',T('close'),()=>{side='';TalkWay.closed();paint();(wide()?$('twGo'):flowBtn)?.focus({preventScroll:true})});head.append(LT.el('h3','',T('comment')),shut);
   if(xlateOn===null&&!xlatePending)void translationOn().then(()=>{if(xlateOn&&side==='talk'&&tree)drawSide()});
   const tall=new Set(ms.filter(m=>m.vertical).map(m=>m.momentKey)),film=new Set(ms.filter(m=>m.id===mine.id).map(m=>m.momentKey)),every=[...rows,...[...others].filter(([k])=>k!==mine.momentKey).flatMap(([,l])=>l)].sort(TalkWide.byTime);
   const chips=LT.el('div','chips twChips'),chip=(k,text,n,on,f)=>{const b=LT.button('chip',text+(n?' '+n:''),f);b.type='button';b.dataset.chip=k;b.setAttribute('aria-pressed',String(on));chips.append(b)};
   const goAll=v=>()=>{TalkWide.aim='tree';TalkWide.only=v;paint();$('sidePanel').querySelector('[data-chip="'+(v||'all')+'"]')?.focus({preventScroll:true})};
   if(!tree.mix){
     chip('all',T('wholeTree2'),allSaid(),all&&!only,goAll(''));
     ms.forEach((m,i)=>{if(i===at||m.comments&&!pk())chip('m'+i,pk()?T('thisMoment'):T('momentNth',i+1),i===at&&!talkLoading?count(rows):m.comments||0,!all&&i===at,()=>{TalkWide.aim='now';TalkWide.only='';if(i===at)paint();else pick(i,screen.playing());$('sidePanel').querySelector('[data-chip=m'+i+']')?.focus({preventScroll:true})})});
     const said=every.filter(r=>film.has(r.momentId));if(film.size>1&&said.length&&!pk())chip('film',T('thisVideo'),count(said),all&&only==='film',goAll('film'));
     if(pk())chips.append(chips.firstChild);      // 휴대폰은 [이 순간]이 먼저다
     if(tall.size&&tall.size<ms.length&&!pk())chip('shorts',T('shorts'),count(every.filter(r=>tall.has(r.momentId))),all&&only==='shorts',goAll('shorts'))
   }
   const show=!all?rows:only==='film'?every.filter(r=>film.has(r.momentId)):only==='shorts'?every.filter(r=>tall.has(r.momentId)):every,threads=talkThreads(show),list=LT.el('ul','talks wideTalks');
   const wantFocus=talkFocus||talkFocused;if(wantFocus){const r=show.find(x=>x.id===wantFocus);if(r?.parentId)replyOpen.add(r.parentId)}
   // #3376: 초 단추를 누르면 그 순간으로 가고(다른 순간이면 900ms 뒤) 그 초-2 로 간다. 구간 앞은 구간 시작으로(디자인 11판 tree.js 593~594).
   const goSpot=(i,sec)=>{const m=ms[i];if(!m)return;if(i!==at)pick(i,true);else if(!screen.on)roll();if(sec!=null)setTimeout(()=>{if(tree&&now()===m)screen.seek(Math.max(Number(m.start)||0,sec-2))},i===at?0:900)};
   const one=(r,replies=null)=>{
     const li=LT.el('li',(replies?'talkTop':'talkReply')+(r.deleted?' talkDeleted':''));li.dataset.commentId=r.id||'';
     if(r.deleted){const box=LT.el('div');box.append(LT.el('p','talkGone',T('commentDeleted')));if(r.canRestore===true)box.append(talkActButton(T('commentRestore'),()=>restoreRow(r,li.querySelector('.talkRestore')),'line small talkRestore'));li.append(box)}
     else{
       const box=LT.el('div'),top=LT.el('div','talkHead'),p=LT.el('p','',r.text),i=ms.findIndex(m=>m.momentKey===r.momentId),sec=i<0?null:saidNum(r);p.dir='auto';top.append(commentHeadFor(r));
       if(replies){
         if(all){
           if(i<0)top.append(LT.el('small','talkWhere',T('thisTree')));
           else{const label=LT.list(T('momentNth',i+1),sec!=null?cutTime(Math.floor(sec)):''),b=LT.button('spot',label,()=>goSpot(i,sec));b.type='button';top.append(b)}
         }else if(sec!=null){const label=cutTime(Math.floor(sec)),b=LT.button('spot',label,()=>goSpot(i,sec));b.type='button';top.append(b)}
       }
       box.append(top,p);li.append(TalkWide.face(r),box);
       if(xlateOn===true&&!r.mine&&r.id&&r.shareId&&offersTranslation?.(r.text,Lang.now))box.append(translateButton(r,p));
       if(r.mine&&r.canDelete!==false){const b=LT.button('plain talkCut',T('delete'),()=>erase(r));b.type='button';li.append(b)}
       else if(typeof Safe==='object'){
         const again=()=>typeof tree.who==='string'&&tree.who&&!tree.mine&&Safe.hidesWho(tree.who)?LT.go('/'):talks();
         Safe.comment(li,{...r,shareId:r.shareId||tree.key},again);
       }
     }
     const foot=LT.el('div','talkFoot');
     if(replies?.length){const b=talkActButton(T('repliesN',replies.length),()=>{replyOpen.has(r.id)?replyOpen.delete(r.id):replyOpen.add(r.id);drawSide();$('sidePanel').querySelector('[data-comment-id="'+CSS.escape(r.id)+'"] .talkMoreBtn')?.focus({preventScroll:true})},'talkMoreBtn');b.setAttribute('aria-expanded',String(replyOpen.has(r.id)));foot.append(b)}
     if(replies&&!r.deleted){const b=talkActButton(T('replyAction'),()=>toggleReply(li,r),'talkAct talkReplyOpen');b.setAttribute('aria-expanded','false');foot.append(b)}
     if(!r.deleted&&(r.canEdit===true||(r.mine&&r.canEdit!==false)))foot.append(talkActButton(T('editWord'),()=>startEdit(li,r),'talkAct talkEdit'));
     if(!r.deleted&&!r.mine&&r.canDelete===true)foot.append(talkActButton(T('delete'),()=>erase(r),'talkAct talkCutOther'));      // 주인은 내 트리에 달린 남의 댓글도 삭제할 수 있다
     if(foot.firstChild)li.querySelector(':scope>div').append(foot);return li
   };
   for(const {parent,replies} of threads){list.append(one(parent,replies));if(replyOpen.has(parent.id))list.append(...replies.map(r=>one(r)))}
   const words=typeof Words==='object'&&!all?Words.rowsFor(tree.given||tree.key,mine.momentKey):[];list.append(...words.map(r=>Words.li(r)));      // 추천 트리의 화면 자료 줄. 수에는 섞지 않는다
   const busyNow=all?moreBusy||talkLoading:talkLoading,bad=all?moreBad||talkFailed:talkFailed;
   if(bad){const li=LT.el('li','nothing talkFail');li.append(LT.el('span','',T('listLoadFailed')),LT.button('line small',T('loadFailedRetry'),()=>{moreBad=false;if(talkFailed)void talks();if(all)void moreTalks()}));list.append(li)}
   else if(busyNow&&!threads.length)list.append(LT.el('li','nothing',T('loadingDots')));
   else if(!threads.length&&!words.length)list.append(LT.el('li','nothing',T('noCommentsYet')));
   const was=$('sidePanel').querySelector('.wideTalks')?.scrollTop||0,keepUndo=[...$('sidePanel').children].filter(n=>n.classList?.contains('community-comment-undo'));$('sidePanel').replaceChildren(head,chips,list,...keepUndo);list.scrollTop=was;
   if(wide())TalkWay.side(list,talkVisible(show).filter(r=>!r.deleted).sort(TalkWide.byTime),tree.key+mine.momentKey+(all?'*':'')+only);      // [쌓이게]면 목록 자리에 하나씩 올라온다
   chips.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'});
   if(wantFocus){const target=[...list.children].find(x=>x.dataset.commentId===wantFocus);if(target){target.classList.add('talkFocus');if(talkFocus&&!talkFocusScrolled){talkFocused=wantFocus;talkFocusScrolled=true;talkFocus='';try{target.scrollIntoView({block:'center',inline:'nearest'})}catch{}}}else if(talkFocus&&!busyNow&&!bad&&rows.length)talkFocus=''}
 }
 const shownTalk=()=>talkVisible(rows).filter(r=>!r.deleted);
 let talkRev=0;
 async function talks(){
   const key=spot(),moment=now().momentKey;
   if(!key)return;
   // 방금 차단했으면 새 목록이 오기 전에도 그 사람의 댓글을 그리지 않는다(이름 없는 사람은 누구인지 몰라 함께 비운다).
   if(typeof Safe==='object'&&talkRev!==Safe.rev){talkRev=Safe.rev;others.clear();rows=rows.filter(r=>r.mine||r.authorHandle&&!Safe.hidesWho(r.authorHandle));Band.clear()}
   talkLoading=true;talkFailed=false;if(side==='talk')drawSide();
   try{
     const got=await Talk.rows(key,moment);
     if(!tree||now().momentKey!==moment)return;
     const m=now();talkLoading=false;talkFailed=false;
     rows=(Array.isArray(got)?got:[]).filter(r=>r&&r.id);rowsAt=moment;
     const flat=talkVisible(rows),visible=flat.filter(r=>!r.deleted);
     if(rows.length<100)m.comments=visible.length;
     Band.fill(visible,now().start||0);
     paintTalkCount();if(side==='talk')drawSide();Pk?.talk(visible)
   }catch{talkLoading=false;if(tree&&now().momentKey===moment){talkFailed=true;if(side==='talk')drawSide()}}
 }
 function pick(i,play=true,chain=false){
   flushTrim();
   rolls++;clearTimeout(jump);if(!chain)jumped=0;chained=chain;longer=false;span='cut';bound=0;$('segGo').hidden=true;
   if(!talkFocus){talkFocused='';talkFocusScrolled=false;replyOpen.clear()}
  if(play&&!chain&&popWanted())popUp(true);
   closeMore();
   if(both()&&rowsAt&&rowsAt===now()?.momentKey)others.set(rowsAt,rows);rowsAt='';
   if(i!==at)say.value='';at=i;markStay();others.delete(now().momentKey);rows=[];Band.clear();toggleAt(false);if(pk()&&Pk.on){Pk.saidIt();Pk.talk([]);if(play&&!now().out)Pk.start()}paint(true);if(play&&!popped&&!now().out&&tight()){popUp(true);if(!chain)loud=true}talks();
   if(now().out){screen.drop();if(play)pass()}
   else if(play){jumped=chain?jumped:0;roll()}else if(popped&&TikTok51.is(now()))roll();else{screen.drop();warmSoon()}      // 틀던 중에 틀지 않고 옮겨도 새 순간을 미리 준비한다
   // 다음 순간은 그림과 댓글만 미리 받는다.
   const next=tree.moments[Order51.way(tree)==='put'&&!both()?at+1:beside(1)];
   if(next){LT.pic(new Image(),next);if(spot(next))Talk.ready(spot(next),next.momentKey)}
  if(popped&&play&&!chain)screen.sound(!still());
  if(popped&&popBox){const n=tree.moments.length,m=now();popBox.querySelector('.bpPrev').disabled=n<2||beside(-1)<0;popBox.querySelector('.bpNext').disabled=n<2||beside(1)<0;popBox.classList.toggle('tik',TikTok51.is(m));popBox.querySelector('.bpBox').classList.toggle('tall',!!m.vertical);popBox.querySelector('.bpWords b').textContent=m.note||m.videoTitle||'';popBox.querySelector('.bpWords small').textContent=(at+1)+' / '+n}
 }

 // 번호로 바로 가기: 작은 번호 판(#2951).
 function paintAt(){
   if(!tree)return;
   atBox.replaceChildren(...tree.moments.map((m,i)=>{
     const b=LT.button('',String(i+1),()=>{toggleAt(false);pick(i)},T('momentNo',i+1)+(LT.line(m)?' — '+LT.line(m):''));
     b.setAttribute('aria-pressed',String(i===at));return b
   }))
 }
 function toggleAt(open){
   if(open===undefined)open=atBox.hidden;
   if(open&&(!tree||!tree.moments.length))return;
   if(!open){hideList(atBox,$('seeAt'));return}
   atBox.hidden=false;
   if(wide())atBox.style.bottom=$('see').clientHeight-$('seeFoot').offsetTop+6+'px';else atBox.style.bottom='';
   paintAt();
   enterList(atBox,$('seeAt'),()=>toggleAt(false))
 }
 // 영상 보기: 보통 · 넓게 · 영상만(#2955). 고른 보기는 이 기기에 기억한다.
 function paintView(){
   const solo=view==='solo';
   $('seeViewNormal').setAttribute('aria-pressed',String(view==='normal'));
   $('seeViewWide').setAttribute('aria-pressed',String(view==='wide'));
   $('seeViewSolo').setAttribute('aria-pressed',String(solo));
   $('seeViewSolo').title=solo?T('vSoloBack'):T('vSoloLabel');
   $('seeViewSolo').ariaLabel=solo?T('vSoloBackLabel'):T('vSoloLabel');
   $('seeFs').setAttribute('aria-pressed',String(fs));$('seeFs').ariaLabel=fs?T('vFullExit'):T('vFullLabel');$('seeFs').title=fs?T('vFullExitEsc'):T('vFullLabel')
 }
 function applyView(){
   const page=$('treePage'),wide=view==='wide'&&!narrow();
   page.classList.toggle('wide',wide);page.classList.toggle('solo',view==='solo'&&!pk());
   paintView()
 }
 function setView(v){
   if(v==='solo'){
     if(view!=='solo')beforeSolo=view;
     view='solo'
   }else if(v==='normal')view='normal';
   else if(v==='wide')view=beforeSolo='wide';
   if(view==='solo'&&big){big=false;$('treePage').classList.remove('big');$('seeBig').textContent=T('bigger')}
   storeLocal('treeView',view);applyView()
 }
 function setFs(on){
   fs=!!on;$('see').classList.toggle('fs',fs);paintView()
 }
 async function toggleFs(){
   const see=$('see');
   if(fs){
     if(document.fullscreenElement===see){try{await document.exitFullscreen()}catch{}}
     setFs(false);return
   }
   try{
     if(!see.requestFullscreen)throw Error();
     await see.requestFullscreen();setFs(true)
   }catch{setFs(true)}
 }
 // 폰을 가로로 돌리면 전체 화면을 한 번 제안한다(#2955).
 function suggestLandscape(){
   if(turned||fs||!tree||pk()||!(innerWidth>innerHeight&&innerHeight<=550&&innerWidth<=900))return;
   turned=true;LT.toast(T('landscapeFull'),[T('fullscreen'),toggleFs])
 }
 function exitFs(){
   const see=$('see');
   if(document.fullscreenElement===see){try{document.exitFullscreen().catch(()=>{})}catch{}}
   if(fs)setFs(false)
 }

 // 크게 보기: 넓은 모양과 그 안의 재생기. 재생기는 옮겨 심지 않으므로 보던 자리에서 그대로 이어진다.
 function setBig(v){
   big=v;$('seeBig').textContent=v?'✕':T(TreeWide.old?'fullView':'bigger');$('seeBig').classList.toggle('shutX',v);if(v)$('seeBig').ariaLabel=T('close');else $('seeBig').removeAttribute('aria-label');      // [전체 보기] ↔ [✕]
   if(v){side='';$('treePage').scrollTop=0}
 }
 function toggleBig(){
   if(big){if(history.state?.big)history.back();else{setBig(false);paint()}return}
   if(Detail.wide&&mapped()&&!Detail.open){history.pushState({inside:true,big:true,map:true},'',location.pathname+location.search);setBig(true);Detail.show(true);paint();return}      // 폭 761px 이상: 마인드맵의 [전체 보기]는 바로 큰 지도다(디자인 v7.12). 기록에는 전체 보기(big)로도 남아, 폭 760px 이하와 새로 고침에서는 전과 같다
   history.pushState({inside:true,big:true},'',location.pathname+location.search);setBig(true);paint()
 }
 function choose(i){if(!Memo.carrying){if(hush&&!screen.on)hush=false;pick(i)}}
 const can=()=>({edit:!!tree?.mine,tray:!!tree?.mine&&!tree.mix});

 // 보기 바꾸기(#2972): 오른쪽 칸을 '이 순간 댓글'로 바꾸거나 트리 모양을 고른다. 메뉴는 화면 안에 뜬다.
 function showTalk(){
   closeShape();
   if(side==='talk')return;
   side='talk';paint();
   if(innerWidth<innerHeight)$('sidePanel').scrollIntoView({block:'nearest'})
 }
 function placeShapeMenu(){
   if(pk()&&!Pk.lie){for(const k of ['left','top','width','right','maxHeight'])$('shapeMenu').style[k]='';unveil();unveil=Pk.veil($('shapeMenu'));return}
   if(wide()&&!Detail.open){      // 디자인 v7.12: 단추 바로 아래에 오른쪽을 맞춘다. 왼쪽의 재생기는 덮지 않는다
     const box=$('shapeMenu'),r=$('seeTop').getBoundingClientRect(),s=$('seeStage').getBoundingClientRect(),room=s.width&&s.right<r.right?r.right-s.right-6:innerWidth-16;
     box.style.width=Math.min(342,Math.max(200,room))+'px';box.style.left='auto';box.style.right=Math.max(8,innerWidth-r.right)+'px';box.style.top=r.bottom+4+'px';box.style.maxHeight=Math.max(160,innerHeight-r.bottom-12)+'px';return
   }
   for(const k of ['width','right','maxHeight'])$('shapeMenu').style[k]='';
   const box=$('shapeMenu'),r=$('seeShape').getBoundingClientRect(),w=box.offsetWidth,h=box.offsetHeight;
   box.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
   box.style.top=(r.bottom+6+h<=innerHeight-8?r.bottom+6:Math.max(8,r.top-h-6))+'px'
 }
 function menu(){
   const box=$('shapeMenu');
   if(!box.hidden){fold();return}
   commitNote();
   const rows=Object.entries(SHAPES).filter(([,s])=>s).map(([id,s])=>{
     const b=LT.button('','',()=>wear(id));b.innerHTML=iconOf(id);b.append(wide()&&id==='path'?T('tw_road'):s.name);b.setAttribute('aria-pressed',String(id===shapeOf(displaySkin())&&side!=='talk'));return b
   });
   const here=now()&&now().comments||0;
   const talk=LT.button('talk',T('talkSeeMoment')+(here?' '+here:''),showTalk);talk.setAttribute('aria-pressed',String(side==='talk'));
   box.replaceChildren(...(both()||$('seeTalk').hidden||!spot()?rows:[talk,...rows]));
   box.hidden=false;
   placeShapeMenu();
   if(Detail.open)Reach.put(box.querySelector('[aria-pressed=true]')||box.firstElementChild);
   else enterList(box,shapeBy(),fold);
   // 고르는 동안 재생기를 덮지 않게, 모양 안에서 틀던 것은 잠깐 거두고 그림만 보인다.
   const c=cast();if(c&&!c.pocket){screen.pause();c.lit(false)}
 }
 // 쓰던 쪽지를 먼저 남긴다(모양 메뉴 · 모양 바꾸기가 입력값을 잃지 않게 — 수정목록 ②). 저장을 기다린 뒤 바뀐다.
 async function commitNote(){
   // 아직 안 남긴 쪽지 입력이 있으면 먼저 남긴다(초점이 단추로 옮겨 갔어도 값이 있으면).
   if(wide())await NoteWide.commit();
   const inp=$('paperSlot').querySelector('#noteForm input');
   if(inp&&inp.value.trim()&&typeof inp._commit==='function')await inp._commit();
   else{const a=document.activeElement;if(a?.closest?.('.paper.writer'))a.blur()}
 }
 // 모양은 누르는 즉시 바뀌고, 저장은 뒤따른다.
 async function wear(id){
   await commitNote();
   const t=tree,was=t.skin,free=t.skinFree;fold();side='';
    if(Detail.open&&id!=='mind')full(false);      // #3063 M4a-2: 전체 지도에서 다른 모양을 고르면 지도를 닫고 그 모양으로
   if(cleanOn()&&typeof Clean!=='undefined'){Clean.keep(t,id);paint();return}
   if(t.key==='ex'||!t.draft&&!(t.mine&&t.key)){trial=id;paint();return}
   trial='';t.skin=id;t.skinFree=false;paint();
   if(t.draft){Store.edit(t,d=>{d.skin=id;d.skinFree=false});return}
   try{await account.look(t.key,id);await Store.load()}
   catch{t.skin=was;t.skinFree=free;if(tree===t)paint();LT.toast(T('pleaseTryAgain'))}
 }
 $('seeShape').onclick=()=>whenReady(menu);Reach.row($('shapeMenu'));
 document.addEventListener('pointerdown',e=>{
   if(!$('shapeMenu').contains(e.target)&&e.target!==$('seeShape')&&!e.target.closest?.('#pkBar [data-k=shape]'))fold();
   const box=$('momentMenu');
   if(!box.hidden&&!box.contains(e.target)&&e.target!==$('seeMenu')&&!e.target.closest?.('#pkMore,#tdMore')){
     // #3379: 새 트리 이름을 적던 글이 있으면 바깥 누름으로 닫거나 잃지 않는다.
     const typing=box.dataset.mode==='new'&&box.querySelector('.menuName')?.value.trim();
     if(!typing)closeMore()
   }
   if(!atBox.contains(e.target)&&e.target!==$('seeAt'))toggleAt(false)
 });
 // #3379: 재생기 안의 누름은 우리 화면에 오지 않는다 — 초점이 재생기로 가는 것으로 알아내 메뉴를 닫는다. 재생기 위에 막을 올리지 않는다.
 const menuByPlayer=()=>{const box=$('momentMenu');if(!box||box.hidden)return;const a=document.activeElement;if(a&&a.tagName==='IFRAME')closeMore()};
 window.addEventListener('blur',()=>setTimeout(menuByPlayer,0));
 document.addEventListener('focusin',e=>{if(e.target&&e.target.tagName==='IFRAME')menuByPlayer()});
 document.addEventListener('fullscreenchange',()=>{if(document.fullscreenElement!==$('see')&&fs&&!document.fullscreenElement)setFs(false);else if(document.fullscreenElement===$('see'))setFs(true)});
 window.addEventListener('resize',()=>{applyView();suggestLandscape()});

 // 폭이 760 을 넘나들면 ⋯ 만 맞춘다 — 다시 그리지 않으므로 재생과 쓰던 글이 그대로 남는다.
 // 넓은 화면과 좁은 화면은 자리가 달라 그것만 다시 놓는다. 쓰던 한마디가 있으면 메모 칸은 그대로 둔다.
 TalkWide.use(()=>{if(tree)paint();say.focus({preventScroll:true})});
 TreeWide.use({said(t){if(tree?.key===t.key)paintTalkCount()},make:()=>more(),whole:wholeFilm,auto:toggleLoop,sound:toggleSound,quiet:still,screenOn:()=>screen.on,days(){if(!tree)return;side=side==='days'?'':'days';paint()},
   jot:()=>jotNow(),feel,cut:()=>void cutMoment(),scissors:()=>{screen.pause();void Cut51.scissors(tree,at)},sorter:()=>Pk?.sorter(),move(){if($('momentMenu').hidden){momentMenu();$('momentMenu').dataset.mode='';void treeChooser()}},
   only(k){if(!tree)return;if(k!==-1&&Feel51.mood(now())!==k)turnBy(1);else paint()}});
 // 순간 단추 줄(39)과 전체 보기의 아래 줄: 누르면 하는 일은 지금까지의 길 그대로다. 영상 바꾸기는 ease51.js 의 swapFilm 이다(유튜브 영상인 내 순간만)
 const jotNow=()=>{if(ownTree()&&tree.key){const t=tree,m=now();void import('/v51/folkpick.js').then(f=>f.jot(t,m),()=>LT.toast(T('pleaseTryAgain')))}};
 BigWide.use({talk:()=>wideBar?.querySelector('.wTalk').click(),seeJot:jotNow,seeCut:cutMoment,seeSwap:()=>{if(ownTree())TreeWide.ease?.swapFilm(tree,now())},seeScissor:()=>{screen.pause();void Cut51.scissors(tree,at)}});
 // 폭이 넘나들 때: 쓰던 메모 글은 떠나는 쪽의 칸에서 새 칸으로 옮긴다. 쓰던 글이 없으면 댓글 · 메모 고르기는 그 폭의 것으로 돌아간다(넓은 화면이 먼저 골라 준 메모가 좁은 화면에 남지 않는다).
 TreeWide.fit();NoteWide.fit();let wasWide=wide();TreeWide.watch(()=>{
   const same=wasWide===wide(),slot=()=>Pk?.word()||$('paperSlot').querySelector('#noteForm input')?.value||'';wasWide=wide();      // same: 세운 휴대폰과 눕힌 휴대폰 사이
   const word=wide()||same?slot():NoteWide.word(),typed=!!word.trim();
   NoteWide.fit();TreeWide.fit();if(same);else if(typed)stripWas=null;else if(stripWas!=null)[strip,stripWas]=[stripWas,strip];
   fold();closeMore();toggleAt(false);if(!tree)return;
   if(side==='days')side='';frame();if(!tree)return;paint();if(!typed)return;
   if(wide()){NoteWide.word(word);Pk?.word('');return}
   void pocket().then(()=>{      // 휴대폰의 트리 화면이면 속마음 칸에 얹어 보인다
     if(!tree||wide())return;if(pk()){Pk.word(word);NoteWide.word('');return}
     const pen=$('paperSlot').querySelector('#noteForm input');if(pen){pen.value=word;pen.dispatchEvent(new Event('input'));NoteWide.word('')}
   })
 });
 // ← → 로 한 순간씩(넓은 화면). 글 쓰는 칸 · 창 · 작은 목록 안에서는 그쪽이 쓴다.
 document.addEventListener('keydown',e=>{
   const d={ArrowRight:1,ArrowLeft:-1}[e.key];if(!d||!wide()||!tree||$('treePage').hidden||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||Composer.on||Planting.on||globalThis.Arcade?.on||document.querySelector('dialog[open]')||Detail.open)return;
   if(e.composedPath().some(x=>x instanceof Element&&x.matches('input,textarea,select,[contenteditable=true],[role=slider],[role=radiogroup],[role=tablist],.odMenu,#shapeMenu,#momentMenu,#atMenu,#film,#treeShape,#segTrack')))return;      // 모양 안에서는 그 모양의 글쇠가 넘긴다
   e.preventDefault();turnBy(d)
 });
 slim.addEventListener('change',()=>{if(!tree)return;$('seeMenu').hidden=!!Store.nick&&!ownTree()&&!slim.matches&&!wide();closeMore()});

 const ask=()=>{wants=true;LT.login()};
 say.onclick=()=>{if(!Store.nick)ask()};
 // #3376 넓은 화면의 새 댓글 초 칩(디자인 11판 tree.js 729 · timememo.js): 쓰기 시작한 초에 멈추고, ✕ 로 빼면 초 없이 단다. 휴대폰은 pocket51.js 의 #pkSec 가 맡는다.
 const saySec=CommentSec.secondChip(say,{time:()=>screen.time,can:()=>wide()&&screen.on&&TalkWide.aim!=='tree'});
 function mountSaySec(on){if(on){const slot=$('saySec');if(slot)slot.replaceChildren(saySec.el);else if(!saySec.el.isConnected)$('say').querySelector('.sayRow').insertBefore(saySec.el,say);saySec.start()}else{saySec.stop();saySec.el.remove()}}
 $('say').onsubmit=async e=>{
   e.preventDefault();
   if(loading||!tree){if(say.value.trim())waiting.push(()=>$('say').requestSubmit());return}
   if(!Store.nick){ask();return}
   const said=say.value.trim(),m=now(),key=spot(m);
   if(!said||busy)return;
   busy=true;
   try{
     if(both()&&TalkWide.aim==='tree'){      // 이 트리 전체에 단다
       const t=tree,r=await TalkWide.post(t,said);if(tree?.key!==t.key)return;
       Reach.say(T('settingsSaved'));
       say.value='';listOf(null).push(r);saidMore(null,1);Band.add(r);strip='flow';if(pk())Pk.saidIt(true);else if(wide()&&saySec)saySec.clear();paint();return
     }
     const rawSec=pk()?Pk.saySec():(wide()?saySec.peek():null),sec=typeof rawSec==='number'&&Number.isFinite(rawSec)&&rawSec>=0?rawSec:null;
     const got=await account.comment(key,m.momentKey,said,{sec});
     if(tree&&now()===m)Reach.say(T('settingsSaved'));
     m.comments=(m.comments||0)+1;
     if(tree&&now()===m){say.value='';const base={...(got&&typeof got==='object'?got:{}),id:got?.id||'',parentId:'',deleted:false,who:got?.who||Store.nick,text:got?.text||said,mine:true,edited:false,canEdit:true,canDelete:true,canRestore:false,createdAt:got?.createdAt||new Date().toISOString(),authorHandle:got?.authorHandle||'',authorLabel:got?.authorLabel||'',aiTester:got?.aiTester===true,isOwner:got?.isOwner===true,shareId:tree.key,momentId:m.momentKey,sec:saidNum(got)??sec},r=saidRow(base);rows.push(r);Band.add(r);strip='flow';if(pk()){Pk.saidIt(true);Pk.talk(shownTalk())}else if(wide()&&saySec)saySec.clear();paint()}
   }catch(e){if(!isSanctionError(e))LT.toast(String(e&&e.message||'')==='404'?T('commentsOnlyPublic'):String(e&&e.message)==='503'?T('saveUnsure'):T('pleaseTryAgain'))}finally{busy=false}
 };
 async function erase(r){
   const m=momentOf(r),t=tree;
   try{
     await account.uncomment(r.id);if(m)m.comments=Math.max(0,(m.comments||1)-1);else TalkWide.said(t,TalkWide.said(t)-1);
     if(sameTalk(t,m)){
       paintTalkCount();const list=listOf(m),idx=list.findIndex(x=>x.id===r.id);
       if(idx>=0){const prev=list[idx];list[idx]={...prev,deleted:true,text:'',mine:false,canEdit:false,canDelete:false,canRestore:true}}
       Band.fill(shownTalk(),now()?.start||0);Pk?.talk(shownTalk());
       paint();
       // #3135: 4.1 과 같은 띠 — 누르면 서버의 되살리기 길로 돌아오고, 실패하면 알린다.
       CommentUndo.show($('sidePanel'),async()=>{await account.restoreComment(r.id);return {ok:true}},()=>{if(!sameTalk(t,m))return;if(both()&&m!==now()){others.delete(m?m.momentKey:'');saidMore(m,1);return moreTalks()}return talks()});
     }
   }catch(e){if(!isSanctionError(e))LT.toast(T('pleaseTryAgain'))}
 }
 // #3075: 누르면 바로 화면에 반영하고(느린 망에서도 '무반응'으로 보이지 않게), 서버가 거절하면 이유를 알린다.
 let likeBusy=false;
 $('seeLike').onclick=async()=>{
   if(loading||!tree){waiting.push(()=>$('seeLike').click());return}
   if(!Store.nick){LT.login();return}
   if(likeBusy)return;
   const m=now(),wasLiked=!!m.liked,wasLikes=Number(m.likes)||0,on=!wasLiked;
   likeBusy=true;
   m.liked=on;m.likes=onShelf(m)?0:Math.max(0,wasLikes+(on?1:-1));      // 친구 · 추천 트리는 수를 셀 수 없어 적지 않는다
   if(tree)paint();
   $('seeLike').setAttribute('aria-busy','true');
   try{
     const got=await account.like(spot(m),m.momentKey,on);
     if(Number.isFinite(got?.likes))m.likes=got.likes;
     m.liked=on;
   }catch(e){
     m.liked=wasLiked;m.likes=wasLikes;
     const code=String(e?.status??e?.message??'');
     if(!isSanctionError(e))LT.toast(code==='401'?T('pleaseLogInAgain'):code==='403'?T('likeNotAllowed'):code==='404'?T('likeNotFound'):code==='429'?T('likeTooFast'):T('likeFailed'));
   }finally{
     likeBusy=false;
     const b=$('seeLike');if(b)b.removeAttribute('aria-busy');
     if(tree)paint();
   }
 };
 $('seeTalk').onclick=()=>{if(loading||!tree){waiting.push(()=>$('seeTalk').click());return}side=side==='talk'?'':'talk';paint();if(side&&innerWidth<innerHeight)$('sidePanel').scrollIntoView({block:'nearest'})};
 function toggleLoop(){auto=!auto;storeLocal('auto',auto?'1':'0');if(!auto)clearTimeout(jump);paint()}
 function toggleMix(){shuffled=!shuffled;storeLocal('shuffle',shuffled?'1':'0');deal=null;paint()}
 function toggleSound(){const on=still();if(wide())storeLocal('voice',on?'1':'0');hush=!on&&!wide();loud=on;screen.sound(on);paint()}
 // 설정의 [영상 소리]나 소리 크기를 올리면, 여기서 꺼 둔 소리도 함께 켠다
 let sndGuard=false;
 document.addEventListener('ltvolume',()=>{if(sndGuard||!voiceOff()||!(Volume.now>0))return;storeLocal('voice','1');if(tree){screen.sound(true);paint()}});
 $('seeLoop').onclick=toggleLoop;
 $('seeMix').onclick=toggleMix;
 // #2972: 켜진 칸을 다시 누르면 끈다(흐르는 댓글 ↔ 메모). 고른 값은 이 기기에 기억한다.
 // 글을 쓴 뒤 탭을 누르는 중에 대상 줄이 접히면 손을 뗄 때 탭이 다른 곳에 있다.
 $('say').addEventListener('pointerdown',e=>{
   if(wide()&&e.target.closest('[data-strip]')&&$('say').querySelector('.sayRow:focus-within'))e.preventDefault();
 });
 $('say').querySelectorAll('[data-strip]').forEach(b=>b.onclick=()=>{
   if(loading||!tree){waiting.push(()=>b.click());return}
   const pick=b.dataset.strip;
   if(wide()){      // 디자인 v7.12: [댓글]을 한 번 더 누르면 댓글 목록이 열린다
     const again=pick===strip||TreeWide.noMemo(tree);
     strip=pick;
     stripWas=null;
     storeLocal('strip',strip);
     if(pick==='flow'&&again||pick==='memo'&&side==='talk')$('seeTalk').click();
     else{
       paint();
       if(pick==='flow'&&skin()==='book')say.focus({preventScroll:true});
     }
     return
   }
   strip=pick===strip?(pick==='flow'?'memo':'flow'):pick;
   storeLocal('strip',strip);paint()
 });
 // #3075: 재생·멈춤 단추 — 재생 중이면 멈추고 멈춰 있으면 이어서, 아직 안 틀었으면 이 순간을 처음부터.
 $('seePlay').onclick=()=>{
   if(loading||!tree){waiting.push(()=>$('seePlay').click());return}
   if(!now())return;
   if(screen.on&&screen.playing()){screen.pause();paintPlay();return}
   if(screen.press()){paintPlay();return}
   if(screen.on){screen.resume();paintPlay();return}
   if(!now().out){pick(at);screen.press()}      // 이 단추도 ▶ 라서 틱톡도 한 번에 튼다
 };
 $('seePrev').onclick=()=>turnBy(-1);
 $('seeNext').onclick=()=>turnBy(1);
 $('seeAt').onclick=()=>toggleAt();
 $('seeViewNormal').onclick=()=>setView('normal');
 $('seeViewWide').onclick=()=>setView(view==='wide'?'normal':'wide');
 $('seeViewSolo').onclick=()=>setView(view==='solo'?beforeSolo:'solo');
 $('seeFs').onclick=toggleFs;
 $('seeStill').onclick=()=>{if(!now().out)pick(at)};
 $('seeSound').onclick=()=>{if(wide()){toggleSound();return}hush=false;loud=true;screen.sound(true);paint()};
 $('seeBig').onclick=toggleBig;$('seeAdd').onclick=()=>more();
 $('treeBack').onclick=()=>{
  if(big)return toggleBig();
  // #2917: 결과 화면은 어디서 들어왔는지에 따라 홈 또는 놀이 목록으로 돌아간다.
  const from=history.state?.from;
  if(/^\/v51?\/result$/.test(location.pathname)){
   if(from==='home')return LT.swap('/');
   if(from==='list')return LT.swap('/door',{part:'friends'});
  }
  const back=()=>void import('/v51/goback.js').then(m=>m.filmBack(Store.nick?'/space':'/'));
  if(!history.state?.inside&&leaving(back))return;
  back()
 };
 // #3000 묶음 F: [보내기]는 공유 창(축하 모양 고르기·미리보기·주소 복사). 공유 창이 없으면 예전처럼 주소만 복사한다.
 $('treeSend').onclick=()=>{if(loading||!tree){waiting.push(()=>$('treeSend').click());return}if((tree.shelf||tree.workKey)&&!tree.key){void sendShelf(tree);return}if(typeof Share!=='undefined')Share.open(tree,{skin:displaySkin(),at:now().momentKey});else LT.send(tree.key)};
 $('seeCount').onclick=()=>{if(!tree||!tree.mine||tree.mix||cleanOn()||tree.draft)return;if(typeof Cheer!=='undefined')Cheer.open(tree)};
 $('treePlant').onclick=()=>LT.plant(tree);
 $('treeOpen').onclick=()=>Share.showRanges(tree);
 $('treeOwn').onclick=()=>Arcade.own(tree);
 $('treeAgain').onclick=()=>{screen.pause();if(tree.mine)Limone.replay(tree);else Limone.dare(tree)};
 // #3034 2): 도전 링크는 공유 번호로. 이미 공개(공유 있음)와 놀이 공개면 그대로 복사하고,
 // 비공개 트리·비공개 놀이 결과는 한 번의 확인 창(4.1 공유 만들기의 확인과 같은 방식)을 거쳐 공개로 바꾼 뒤 링크를 만든다.
 $('treeDare').onclick=()=>{
   const t=tree,mark=turn;
   return Share.dare(t,()=>tree===t&&turn===mark)
 };
 // 이 순간을 카드와 함께 반짝인다(알림에서 왔을 때).
 const twinkle=()=>setTimeout(()=>{
   const card=$('treeShape').querySelector('[data-pick][aria-pressed=true]')||$('treeShape').lime?.el.querySelector('[data-pick][aria-pressed=true]');
   card?.animate([{filter:'brightness(1)',scale:1},{filter:'brightness(1.7)',scale:1.12},{filter:'brightness(1)',scale:1}],{duration:620,iterations:3,easing:'ease-in-out'})
 },700);
 // 휴대폰의 트리 화면(pocket51.js)이 쓰는 손잡이
 const hand={get tree(){return tree},get at(){return at},get now(){return tree?now():null},screen,skin,beside,pick,choose,feel,still,autoOff,glide,label:whoLabel,get side(){return side},set side(v){side=v},order:keys=>orderWay()?.(keys),repaint(){if(tree)paint()},sound:toggleSound,halt(){rolls++;screen.drop();hush=false;loud=false},
   shapes:()=>menu(),menu:()=>momentMenu(),add:()=>more(),cut(){screen.pause();void Cut51.scissors(tree,at)},rows:()=>shownTalk(),wrap(){loop=!loop;storeLocal('loop',loop?'1':'0');paint()},talked:()=>!talkLoading&&!talkFailed&&!!rowsAt};
 import('/v51/playbar51.js').then(f=>f.setup(hand),()=>{});
 // 열린 트리를 화면과 기억에서 비운다.
 function wipe(){
   watchSay.disconnect();
   mountSaySec(false);flushTrim();Pk?.off();
   if(LT.here()===src){clearTimeout(stayDue?.timer);stayDue=null}else sendStay();      // 같은 주소에서 비우는 것은 로그아웃이다. 앞사람의 것을 더 적지 않는다
   BigWide.drop();NoteWide.drop();TalkWide.drop();others.clear();rowsAt='';moreRun++;moreBusy=moreBad=false;tried=false;span='cut';bound=0;TreeWide.drop();Order51.shut();stillGo?.remove();Detail.drop();endScene();flush();Memo.shut();src='';tree=null;rows=[];wants=false;side='';talkFocus='';talkFocused='';talkFocusScrolled=false;replyOpen.clear();if(popped){popped=false;popBox.hidden=true;document.documentElement.classList.remove('popOn')}loud=false;$('treePage').classList.remove('held','bigStage','wTalk','wMemo');setBig(false);toggleAt(false);exitFs();clearTimeout(jump);clearTimeout(heat);makePlayer.cool();screen.drop();Band.clear();$('momentMenu').hidden=true;$('shapeMenu').hidden=true;filmOn=false;$('film').hidden=true}
 // 댓글 보기(talkwide.js 의 TalkWay)에서 고른 대로 오른쪽 댓글 칸을 펴고 접는다
 const talkSide=v=>{if(!tree||!spot())return;if(v){strip='flow';if(side!=='talk'){$('seeTalk').click();return}}else if(side==='talk')side='';paint()};
 return {open,refresh,can,change,look,talkSide,feel,twinkle,play:(key,quiet=false)=>{const i=index(key);if(i<0)return;if(quiet){hush=true;loud=false;jumped=0}pick(i,true,quiet)},playAt:(key,t)=>{const i=index(key);if(i<0)return;atFrom=t;pick(i,true,false)},get quiet(){return !!tree&&screen.on&&still()},repaint:()=>{if(tree)paint()},      // play 의 quiet: 저절로 시작하는 재생 — 앞서 소리를 켰어도 소리 없이, 가운데 창을 띄우지 않고 그 자리에서 튼다. quiet: 지금 소리 없이 도는 중인가(모양 안의 소리 단추가 읽는다)
   rest:()=>screen.pause(),resume(){if(screen.on)screen.resume();return screen.on},show:key=>{const i=index(key);if(i>=0){pick(i,false);rest()}},get tried(){return tried},get src(){return src},carry,leaving,
   drop(){++turn;loading=0;waiting=[];hold('');leaveTree()},
   menuBack,get menuDue(){return ignorePop>0},peek:id=>{if(tree?.key==='ex'&&SHAPES[id]){fold();side='';trial=id;paint()}},   escape(){if(popped)popUp(false,true);else if(!$('momentMenu').hidden)closeMore();else if(!$('shapeMenu').hidden)fold();else if(Detail.open&&Pk?.mode!=='film')full(false);else if(pk()&&Pk.escape());else if(!atBox.hidden)toggleAt(false);else if(fs)toggleFs();else if(cast()?.grown)cast().grow(false);else if($('treeShape').lime?.box.isConnected&&$('treeShape').lime.el.esc?.());else if(big)toggleBig()},
   learn:()=>pk()&&Pk.learn(),      // [이 화면 안내]: 휴대폰의 트리 화면은 제 단추를 짚어 준다
   find:key=>tree?.moments.find(m=>m.momentKey===key)||null,
   spot:key=>{const m=tree?.moments.find(x=>x.momentKey===key);return m?spot(m):''},seek:t=>{if(screen.on)screen.seek(Math.max(0,t))},hear,setAnniversary,get time(){return screen.time},get on(){return screen.on},
   get tree(){return tree},get at(){return at},get now(){return tree?now():null},get playing(){return screen.playing()}}
})();
