'use strict';
// #3000 묶음 F: 공유(2판 share.js 를 우리 v5 에 맞춰 새로 짬).
// 4.1 공유 행(lovetree_shares) 하나를 그대로 쓴다 — 새 공유 체계를 만들지 않는다(같은 shareId).
//   공유 창: 축하 모양(하트·별·나무) 고르기 · 미리보기 · 주소 복사 · 공유 취소.
//   공유 주소: /v5/tree?t=<shareId> — 받는 사람은 같은 주소로 연다(로그인 없이도 본다).
//   축하 모양은 서버 표 lovetree_v5_share_state 에 얹는다(form·n·days·template·skin·bare·at·looks …).
//   bare(메모 빼고 공유)면 메모성 값(보드 글·실 까닭·접기·핀)을 뺀 사본만 보낸다(서버도 한 번 더 거른다).
const Share=(()=>{
 const box=$('share'),dead=$('shareDead');
 let now=null,mark=0,shareId='';
 const urlOf=id=>location.origin+'/v5/tree?t='+id;
 const enc=encodeURIComponent;
 const sanctionErr=e=>{const code=String(e?.code||'');if(code!=='member_write_restricted'&&code!=='account_suspended')return false;if(!e.signaled&&typeof ServerApi==='object'&&ServerApi&&typeof ServerApi.notifySanction==='function')ServerApi.notifySanction(code,e?.status||403);return true};
 // 메모성 값(보드 글 · 실 까닭 · 접기 · 핀)을 뺀 사본
 const withoutDayNotes=looks=>{const a=looks&&typeof looks==='object'?looks:{};const {dayNotes,...rest}=a;return rest};
 const plainLooks=looks=>{const a=withoutDayNotes(looks);const {fold,pins,whys,...rest}=a;if(!rest.board)return rest;const b={...rest.board,words:[],ties:(rest.board.ties||[]).map(t=>({...t,why:''}))};return {...rest,board:b}};
 // 축하 모양이 아닐 때의 미리보기 그림: 어두운 바탕에 이름과 순간 수.
 function card(tree,name){
  const cv=document.createElement('canvas'),p=cv.getContext('2d');cv.width=1200;cv.height=630;
  p.fillStyle='#17181d';p.fillRect(0,0,1200,630);
  const items=tree.moments.filter(m=>!m.out).slice(0,6);items.forEach((m,i)=>{p.fillStyle=['#ffd93d','#ff8fb0','#8fb8ff','#7fe0c8','#ffb35c','#b9a8ff'][i%6];p.globalAlpha=.85;p.beginPath();p.arc(150+i*170,250+(i%2)*70,34,0,7);p.fill()});p.globalAlpha=1;
  p.fillStyle='#fff';p.textAlign='center';p.textBaseline='middle';p.font='800 64px "Pretendard Variable",Pretendard,sans-serif';
  const line=Array.from(String(name||''));while(line.length&&p.measureText(line.join('')).width>1040)line.pop();p.fillText(line.join('')+(line.length<String(name||'').length?'…':''),600,470);
  p.fillStyle='#a2a2a2';p.font='600 30px "Pretendard Variable",Pretendard,sans-serif';p.fillText(T('momentsN',tree.moments.length),600,545);
  return cv
 }
 async function open(tree,{skin='',at='',form='',bare=null}={}){
  if(!tree?.moments?.length||!tree.moments.some(m=>!m.out)){LT.toast(T('noPlayableMoments'));return}
  const id=++mark,items=tree.moments.filter(m=>!m.out),canShape=Cheer.sends(tree)||!!form;
  const f=form&&Cheer.marks(tree).at(-1)?form:'';
  const done=f?Cheer.marks(tree).at(-1):null,line=done?T('inNDays2',{n:done.k,d:done.days}):'',name=line||tree.name;
  if(bare==null)bare=!!(tree.moments.some(m=>m.memo)&&!tree.memoOpen);
  $('shareName').textContent=name;$('sharePic').removeAttribute('src');
  $('shareForms').hidden=!canShape;$('formPick').hidden=!canShape;
  $('formPick').querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.value===f));b.onclick=()=>{if(b.value!==f)open(tree,{skin,at,form:b.value,bare})}});
  $('shareMore').hidden=true;box.querySelector('[data-share=more]').setAttribute('aria-expanded','false');
  box.querySelector('[data-share=revoke]').hidden=true;
  box.classList.add('busy');if(!box.open)box.showModal();
  now={tree,skin,at,form:f,name,line,bare,url:'',pic:null};shareId='';
  try{
   const cv=f?await Cheer.picture(tree,f,done?done.k:items.length,line||T('momentsN',items.length),1200,630):card(tree,name);
   if(id!==mark)return;
   now.pic=cv;$('sharePic').src=cv.toDataURL('image/jpeg',.86);
   // 4.1 공유 행(이미 있으면 그 shareId) + 축하 공유 상태 저장
   const sid=await account.shareTree(tree.key);
   if(id!==mark)return;
   const st={template:skin||tree.skin||'mind',skin:skin||tree.skin||'mind',bare:!!bare,looks:bare?plainLooks(tree.looks):withoutDayNotes(tree.looks)};
   if(f&&done){st.form=f;st.n=done.k;st.days=done.days}
   if(at)st.at=at;
   await account.saveShareState(sid,st);
   if(id!==mark)return;
   shareId=sid;now.url=urlOf(sid);box.querySelector('[data-share=revoke]').hidden=false;box.classList.remove('busy')
  }catch(e){if(id===mark){box.classList.remove('busy');box.close();if(sanctionErr(e))return;LT.toast(T('pleaseTryAgain'))}}
 }
 // 주인이 공유를 취소한다(4.1 공유 취소와 같은 길). 취소한 주소로 들어오면 안내가 뜬다.
 async function revoke(){
  if(!shareId)return;
  try{await account.revokeShare(shareId);shareId='';if(now)now.url='';box.close();LT.toast(T('shareRevoked'))}
  catch(e){if(!sanctionErr(e))LT.toast(T('pleaseTryAgain'))}
 }
 const out=url=>window.open(url,'_blank','noopener,noreferrer');
 const acts={
  link:()=>{if(now?.url)LT.copy(now.url)},
  more:b=>{const m=$('shareMore');m.hidden=!m.hidden;b.setAttribute('aria-expanded',String(!m.hidden))},
  x:()=>{if(now?.url)out('https://x.com/intent/post?text='+enc(now.name)+'&url='+enc(now.url))},
  facebook:()=>{if(now?.url)out('https://www.facebook.com/sharer/sharer.php?u='+enc(now.url))},
  threads:()=>{if(now?.url)out('https://www.threads.net/intent/post?text='+enc(now.name+'\n'+now.url))},
  revoke:()=>revoke(),
  async image(b){
   if(!now?.pic)return;b.disabled=true;
   try{
    const blob=await new Promise(r=>now.pic.toBlob(r,'image/png')),a=LT.el('a');
    a.href=URL.createObjectURL(blob);a.download=String(now.name||'lovetree').replace(/[\\/:*?"<>|]/g,' ').trim()+'.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
    if(now.url)LT.copy(now.url);else LT.toast(T('imageSavedLinkCopied'))
   }catch{LT.toast(T('couldntMakeTheImage'))}finally{b.disabled=false}
  }
 };
 box.querySelectorAll('[data-share]').forEach(b=>{if(b.dataset.share==='revoke')b.hidden=true;b.onclick=()=>acts[b.dataset.share]?.(b)});
 box.addEventListener('close',()=>{if(!box.hidden)$('shareMore').hidden=true;box.querySelector('[data-share=more]').setAttribute('aria-expanded','false')});
 // 받은 쪽: 공유 상태를 읽어 축하 모양이면 Cheer.receive 로 연다(로그인 없이도 읽는다 — 4.x 공개 규칙).
 async function view(tree,shareKey,pick){
  if(!tree||!shareKey)return null;
  let row=null;try{row=await account.shareState(shareKey)}catch{return null}
  if(row&&row.form)Cheer.receive(tree,row,m=>{const i=tree.moments.findIndex(x=>x.momentKey===m.momentKey);if(i>=0)pick(i)});
  return row
 }
 // 취소·비공개 등으로 볼 수 없을 때 안내
 function notice(title,line){
  $('shareDead').querySelector('b').textContent=title||T('shareRevoked');
  $('shareDead').querySelector('p').textContent=line||T('shareRevokedNote');
  if(!dead.open)dead.showModal()
 }
 $('shareDeadGo').onclick=()=>{dead.close();if(typeof LT.swap==='function')LT.swap('/');else location.href='/v5/'};
 return {open,revoke,view,notice,urlOf,plainLooks,get url(){return now?.url||''},get shareId(){return shareId}}
})();
