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
 const row=(c,shareId)=>{const gone=c?.deleted===true,mine=!gone&&c?.mine===true;return {id:c?.id||'',parentId:String(c?.parentId||''),deleted:gone,who:gone?'':c?.authorHandle||(mine?Store.nick||T('me'):String(c?.authorLabel||'').replace(/^@/,'')),text:typeof c?.body==='string'?c.body:'',mine,edited:!gone&&c?.edited===true,canEdit:!gone&&c?.canEdit===true,canDelete:!gone&&c?.canDelete===true,canRestore:c?.canRestore===true,authorHandle:c?.authorHandle||'',authorLabel:c?.authorLabel||'',aiTester:c?.aiTester===true,isOwner:c?.isOwner===true,createdAt:c?.createdAt||'',updatedAt:c?.updatedAt||'',shareId,momentId:''}};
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
 const face=r=>{const d=el('i','face dotFace');d.setAttribute('aria-hidden','true');d.style.background=hue(r.who);return d};
 return {draw,said,read,post,edit,face,byTime,use(f){hear=f},get aim(){return aim},set aim(v){aim=v},get only(){return only},set only(v){only=v},drop(){aim='now';only=''}}
})();
