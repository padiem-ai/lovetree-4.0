// #2562 후속: 화면 글은 공용 사전(book.* 등)을 따른다. 사전이 없으면 한국어 문구 그대로.
const bt=(key,ko,params)=>{try{const api=globalThis.LT41_I18N;const v=api?.t?.(key,params);if(typeof v==='string'&&v&&v!==key)return v;}catch{} let s=ko; if(params)for(const [k,val] of Object.entries(params))s=s.split('{'+k+'}').join(String(val??'')); return s;};
const emotionText=value=>{const text=String(value??'');return text?bt(text,text):bt('emotion.unpicked','아직 고르지 않음');};
const firstMoment=LTDEMO.moments.find(m=>m.first)||LTDEMO.moments[0]||null;
/* #2811: 마지막 펼침면이 꽉 찬(순간이 짝수인) 내 책에도 '다음 순간 추가' 칸이 늘 보이도록,
   마지막 순간 뒤에 그 칸만 담은 펼침면 하나를 덧붙인다(entry 표시). 왼쪽은 기존 동반 쪽, 오른쪽은 book-extra가 다음 순간 칸으로 그린다.
   읽기 전용(감상·예시)에는 붙이지 않는다. 이 펼침면은 기존 합성 동반 쪽과 같은 취급이라
   장 수·카드 수(total)·목차·이야기 끝 자리에는 세지 않고(bookSpreadCount), 넘기기로만 맨 끝 쪽에 닿는다. */
function bookSpreads(moments){
 const spreads=LT59Model.buildSpreads(moments);
 const lastMoment=moments[moments.length-1];
 if(!LTDEMO.readOnly&&spreads.length&&lastMoment&&!spreads[spreads.length-1].right?.synthetic){
  const companion={kind:'companion',synthetic:true,id:lastMoment.id,title:bt('book.companionTitle','다음 순간을 기다리며'),note:bt('book.companionNote','상단에서 이 순간을 이어 쓸 수 있어요.'),date:'',emotion:'',keywords:[],source:''};
  spreads.push({entry:true,eyebrow:'',why:'',left:{...companion},right:{...companion,id:lastMoment.id+'-next'},branch:null});
 }
 return spreads;
}
const SPREADS=firstMoment?bookSpreads(LTDEMO.moments):[];
const knownMomentIds=new Set(LTDEMO.moments.map(m=>m.id));
if(!firstMoment){const note=document.createElement('p');note.className='book-empty';note.textContent=bt('book.emptyTree','이 트리에 아직 순간이 없어요.');const host=document.querySelector('#book');if(host)host.after(note);else document.body.append(note);}
const shelfBack=document.getElementById('shelfBackBtn');if(shelfBack){if(LT59Model.shelfReturn({source:parent.LT41?.source,embedded:parent!==window})==='shelf'){shelfBack.addEventListener('click',()=>globalThis.LT41_postViewMessage({type:globalThis.LT41_MSG.navigate,view:'track32-bookshelf.html'}))}else{shelfBack.hidden=true}}
const DEMO_VIDEO='data:video/mp4;base64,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';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
/* #519: 닫힌 창(opacity 0) 안의 입력칸이 Tab 초점을 받던 문제 — open일 때만 inert를 뺀다.
   책의 닫힌 창(상세·크게 보기·링크·갈림길·목차·이어진 순간)은 처음부터 inert다. */
// #1291: 창과 판 열기, 목록에서 이동은 방문 기록을 한 번만 남긴다.
let bookHistoryRestoring=false,bookHistoryTransferring=false;
try{history.scrollRestoration='manual'}catch{}
const bookState=()=>({...(history.state||{}),ltBookPage:current,ltBookMoment:LTDEMO.get()||null,ltBookScrollY:window.scrollY,ltBookInnerScroll:['mobileContent','leftPage','rightPage','detailSide'].map(id=>document.getElementById(id)?.scrollTop||0)});
function recordBookOpen(id){
 if(bookHistoryRestoring||bookHistoryTransferring||history.state?.ltBookOverlay===id)return;
 if(!history.state?.ltBookOverlay)history.replaceState(bookState(),'',location.href);
 history.pushState({...bookState(),ltBookOverlay:id},'',location.href);
}
function closeBookHistory(id){
 if(!bookHistoryRestoring&&!bookHistoryTransferring&&history.state?.ltBookOverlay===id)history.back();
}
function completeBookJump(id,page){
 const fromList=history.state?.ltBookOverlay==='archivePanel';
 const state={...history.state,ltBookOverlay:null,ltBookMoment:id,ltBookPage:page,ltBookScrollY:window.scrollY};
 // 목록을 펼친 채 고른 책장은 새 방문 기록이다. 뒤로 가면 원래 목록으로 돌아온다.
 if(fromList)history.pushState(state,'',location.href);
 else history.replaceState(state,'',location.href);
}
const bookDialogs=[]; /* 열린 창 스택 — Esc는 맨 위 창 하나만 닫는다(공통 창 닫기 규칙과 같은 방식). */
function setBookOpen(el, open){if(!el)return;if(open&&!el.classList.contains('open'))recordBookOpen(el.id);if(!open&&el.classList.contains('open'))closeBookHistory(el.id);el.classList.toggle('open',!!open);if(el.id==='viewer'&&!open)$('#viewerMedia')?.replaceChildren();const i=bookDialogs.indexOf(el);if(i>=0)bookDialogs.splice(i,1);if(open){el.removeAttribute('inert');bookDialogs.push(el)}else el.setAttribute('inert','')}
const topBookDialog=()=>bookDialogs[bookDialogs.length-1]||null;
const bookWrap=$('#bookWrap'),book=$('#book'),leftPage=$('#leftPage'),rightPage=$('#rightPage'),mobilePage=$('#mobilePage'),mobileContent=$('#mobileContent');
let current=0,recent=[],lastMoment=null,selectedMomentId=null,lensOn=true,machineState='IDLE',turn=null,turnAnim=null,focusAfter=null;
let customConnections=[];
let lastFinalizeRenderMs=0;
/* #1468: 넘기는 동안 들어온 '다시 그리기' 요청(셸 메시지·뒤로 가기·상세 닫기)과 넘김 입력은 각각 한 자리에 미둔다 — 여러 번이면 마지막 것만 남는다. */
let spreadAfterTurn=null,queuedTurn=null;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
/* #368 2차: 페이지 넘김 — '종이처럼'(기본)은 #411 종이 넘김, '부드럽게'는 움직임 줄이기와 같은 0.2초 교차 페이드.
   설정은 이 기기에만 저장된다(lt41.pageTurn, 아래 한 장/두 장 보기(VIEW_KEY)와 같은 읽기). 시스템 움직임 줄이기가
   켜져 있으면 고른 값과 상관없이 부드럽게다. 설정을 바꾸면 셸이 lt41-page-turn 메시지로 알려 주고
   book-extra.js가 setPageTurnMode로 받는다(새로고침 없이 다음 넘김부터 적용). */
const PAGE_TURN_KEY='lt41.pageTurn';
let pageTurn='paper';try{pageTurn=localStorage.getItem(PAGE_TURN_KEY)==='smooth'?'smooth':'paper'}catch{}
function smoothTurn(){return reduced||pageTurn==='smooth'}
function setPageTurnMode(value){pageTurn=value==='smooth'?'smooth':'paper'}
window.setPageTurnMode=setPageTurnMode;
/* #393 4: 한 장/두 장 보기 — 폭으로 자동 정하지 않고 사용자가 고른다. 고른 값은 localStorage가 기억하고
   읽지 못하면 기본값(컴퓨터 두 장·좁은 화면 한 장)으로 동작한다. 폰 폭(600px 미만)에서는 두 장을 쓰지 않는다. */
const VIEW_KEY='lt41-book-view';
function storedView(){try{const v=localStorage.getItem(VIEW_KEY);return v==='single'||v==='double'?v:null}catch{return null}}
/* #1358: 셸이 화면을 드러내기 전에는 안쪽 폭이 0이라 기본 보기가 한 장으로 잡힌다.
   부모 창 폭을 대신 보면 첫 그리기에서 최종 쪽 수가 정해진다. */
function layoutWidth(){return innerWidth>0?innerWidth:(()=>{try{return parent!==window?parent.innerWidth:0}catch{return 0}})()}
function defaultView(){const w=layoutWidth();return w>0&&w<=820?'single':'double'}
let viewChoice=storedView();
/* #537: 폰 폭(600px 미만)은 화면 모양이 휴대폰(스크롤 흐름)이고, 넓은 화면의 한 장은 두 장 책의 한 쪽을 크게 보여 준다. */
function narrow(){return innerWidth<600}
function phoneSession(){try{if(parent!==window)return Math.min(parent.innerWidth,parent.innerHeight)<600}catch{}return narrow()||(matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<600)}
let mobileDoubleActive=false;
let mobileSpreadHistory=false;
function single(){return phoneSession()?!mobileDoubleActive:(viewChoice??defaultView())==='single'}
// 내 기록을 셸에서 읽을 때만 떠 있는 ＋ 단추의 자리를 확보한다.
// #1871: 첫 열기 미리보기(서버가 주인을 확인하고 내준 기록, ownerVerified)는 아직 쓰기 잠금이지만 자리는 미리 비운다 —
// 전체 문서가 와서 ＋ 단추가 뜰 때 이동 줄·책 높이가 밀리지 않게(셸의 lt-fab-space와 같은 기준).
function syncBookAddSpace(){
 let ownerPreview=false;try{ownerPreview=parent!==window&&parent.LT41?.ownerVerified===true&&parent.LT41?.source==='server';}catch{}
 document.documentElement.toggleAttribute('data-book-add-space',parent!==window&&(LTDEMO.writable||ownerPreview)&&!LTDEMO.readOnly);
}
function applyViewAttr(){
 syncBookAddSpace();
 document.documentElement.toggleAttribute('data-book-public',LTDEMO.source==='share'||LTDEMO.visitReadOnly===true);
 document.documentElement.dataset.bookView=single()?'single':'double';
 document.documentElement.dataset.bookShape=phoneSession()&&!mobileDoubleActive?'phone':'wide';
 document.documentElement.classList.toggle('book-mobile-spread',mobileDoubleActive);
 syncViewButtons();
}
function syncViewButtons(){
 const s=single(),one=$('#singleViewBtn'),two=$('#doubleViewBtn');
 if(one)one.setAttribute('aria-pressed',String(s));
 if(two){two.setAttribute('aria-pressed',String(!s));two.hidden=false;two.disabled=false;two.setAttribute('aria-label',bt('book.doubleViewAria','2장 — 펼친 책처럼 두 쪽 보기'))}
}
function mobileSpreadExitControl(){
 let control=document.getElementById('mobile-spread-exit');
 if(!control){
  control=document.createElement('button');
  control.id='mobile-spread-exit';control.type='button';control.textContent=bt('book.onePage','1장');
  control.setAttribute('aria-label',bt('book.backToSingleAria','한 장 보기로 돌아가기'));
  control.addEventListener('click',()=>setViewChoice('single'));
  bookWrap.append(control);
 }
 control.hidden=!mobileDoubleActive;
}
function spreadOrientationNotice(show){
 let hint=document.getElementById('book-rotate-hint');
 if(!hint){hint=document.createElement('div');hint.id='book-rotate-hint';hint.setAttribute('role','status');hint.textContent=bt('book.rotatePhone','휴대폰을 가로로 돌려 주세요');bookWrap.append(hint)}
 hint.hidden=!show;
}
function finishMobileSpread(){
 if(!mobileDoubleActive)return;
 mobileDoubleActive=false;
 mobileSpreadExitControl();
 spreadOrientationNotice(false);
 try{screen.orientation?.unlock?.()}catch{}
 if(document.fullscreenElement===bookWrap)document.exitFullscreen?.().catch(()=>{});
 applyViewAttr();const focus=LTDEMO.get()||null;renderSpread(posOfMoment(focus),focus,false);
}
async function beginMobileSpread(){
 if(mobileDoubleActive)return;
 mobileDoubleActive=true;
 mobileSpreadExitControl();
 if(!mobileSpreadHistory){
  history.pushState({...history.state,ltBookSpread:true},'',location.href);
  mobileSpreadHistory=true;
 }
 applyViewAttr();const focus=LTDEMO.get()||null;renderSpread(posOfMoment(focus),focus,false);
 try{await bookWrap.requestFullscreen?.()}catch{}
 try{await screen.orientation?.lock?.('landscape')}catch{}
 spreadOrientationNotice(innerWidth<innerHeight);
}
bookScope.on(window, 'popstate',event=>{if(mobileDoubleActive&&!event.state?.ltBookSpread){mobileSpreadHistory=false;finishMobileSpread()}});
bookScope.on(window, 'popstate',event=>{
 const target=event.state?.ltBookOverlay||null;
 bookHistoryRestoring=true;
 try{
  for(const id of ['viewer','detail','branchModal']){
   const panel=$('#'+id);
   if(panel?.classList.contains('open')&&target!==id){
    if(id==='branchModal')closeBranch();
    else setBookOpen(panel,false);
   }
  }
  if($('#archivePanel')?.classList.contains('open')&&target!=='archivePanel')closeArchive();
  if(target==='archivePanel'&&!$('#archivePanel')?.classList.contains('open')){
   archiveByDisplay=true;
   paintInlineBookDisplay('list');
   openArchive();
  }
  if($('#playback')?.classList.contains('open')&&target!=='playback')window.__TRACK59__?.closePlayback?.();
  if(target!=='lightbox'&&document.querySelector('.lt-lightbox'))LTMedia.closeLightbox();
  if(!['detailSide','viewer','lightbox','playback'].includes(target)&&(document.querySelector('.page-detail')||($('#detailSide')&&!$('#detailSide').hidden)))window.__BOOK_USABILITY__?.closeDetail?.();
  const state=event.state||{};
  if(Number.isInteger(state.ltBookPage)&&state.ltBookMoment&&
     (state.ltBookPage!==current||state.ltBookMoment!==LTDEMO.get())){
   renderSpread(posOfMoment(state.ltBookMoment),state.ltBookMoment,false);
  }
  if(Number.isFinite(state.ltBookScrollY))window.scrollTo(0,state.ltBookScrollY);
  if(Array.isArray(state.ltBookInnerScroll))['mobileContent','leftPage','rightPage','detailSide'].forEach((id,i)=>{const el=document.getElementById(id);if(el&&Number.isFinite(state.ltBookInnerScroll[i])){el.scrollTop=state.ltBookInnerScroll[i];requestAnimationFrame(()=>{if(history.state===event.state)el.scrollTop=state.ltBookInnerScroll[i]})}});
 }finally{bookHistoryRestoring=false}
});

bookScope.on(document, 'lt-media-lightbox-open',()=>recordBookOpen('lightbox'));
bookScope.on(document, 'lt-media-lightbox-close',event=>{if(!event.detail?.replacing)closeBookHistory('lightbox')});

function setViewChoice(v){
 if(machineState!=='IDLE'){setTimeout(()=>setViewChoice(v),120);return}
 if(phoneSession()){
  if(v==='double'){beginMobileSpread();return}
  if(mobileDoubleActive){if(mobileSpreadHistory){history.back()}else finishMobileSpread();return}
  return;
 }
 const focus=LTDEMO.get()||'';
 viewChoice=v;try{localStorage.setItem(VIEW_KEY,v)}catch{}
 applyViewAttr();renderSpread(posOfMoment(focus),focus||null,false);
}
const allMoments=()=>SPREADS.flatMap((s,i)=>[{...s.left,spread:i,side:'left'},{...s.right,spread:i,side:'right'}]).filter(m=>!m.synthetic);
const esc=globalThis.LTEscapeHtml; // A-15: 글자 막기 정본(html-escape.js) 한 벌
function titleMainOf(m){try{const v=window.__BOOK_USABILITY__?.titleView?.(m);return v?.main||m?.title||''}catch{return m?.title||''}}
// #1759: 목차는 다른 화면처럼 자동 제목('…에서 간직한 순간')을 거른다 — titleView가 비면 마음 한마디, 그것도 없으면 '제목 없음'.
function tocTitleOf(m){try{const v=window.__BOOK_USABILITY__?.tocTitle?.(m);return v||titleMainOf(m)||bt('tree.untitled','제목 없음')}catch{return titleMainOf(m)||bt('tree.untitled','제목 없음')}}
function titleSubOf(m){try{return window.__BOOK_USABILITY__?.titleView?.(m)?.sub||''}catch{return ''}}
function dateOf(v){try{return window.__BOOK_USABILITY__?.date?.(v)||v||''}catch{return v||''}}
function momentContent(m,compact=false){const mark=m.first?'<span class="first-mark">'+bt('shelf.firstMoment','첫 순간')+'</span>':'';let v='';
 if(m.url){const media=LTMedia.markup(m.url,m.title,m.mediaMetadata,m.id,null,null,{bookPage:true});const vertical=window.LTMedia?.verticalVideo?.(m.url,m.mediaMetadata);v=`<div class="clipping moment" data-moment="${m.id}">${vertical?media+`<h2>${esc(titleMainOf(m))}</h2><p>${esc(m.note)}</p>`:`<h2>${esc(titleMainOf(m))}</h2>`+media+`<p>${esc(m.note)}</p>`}</div>`}
 else if(m.kind==='photo')v=`<div class="photo-piece moment" data-moment="${m.id}">${mark}<img src="${m.image}" alt=""><span class="photo-caption">${esc(emotionText(m.emotion)||"")}</span></div>`;
 else if(m.kind==='video')v=`<div class="film-piece moment" data-moment="${m.id}"><img src="${m.image}" alt=""><span class="example-video-label">${bt('book.exampleVideoImage','영상 예시 이미지')}</span></div>`;
 else if(m.kind==='note')v=`<div class="note-piece moment" data-moment="${m.id}"><h2>${esc(titleMainOf(m))}</h2><p>${esc(m.note)}</p></div>`;
 else if(m.kind==='link'){const thumb=m.image?`<img class="link-thumb" src="${m.image}" ${m.fallbackImage?`onerror="this.onerror=null;this.src='${m.fallbackImage}'"`:''} alt="">`:'';v=`<div class="clipping moment" data-moment="${m.id}">${thumb}<div class="link-domain">${esc(m.domain||m.source)}</div><h2>${esc(titleMainOf(m))}</h2><p>${esc(m.note)}</p><div class="link-url">${esc(m.url||'')}</div><p class="quote">${m.url?bt('book.linkQuoteWithUrl','“다음 순간을 찾게 만든 링크.”'):bt('book.linkQuoteNoUrl','링크 예시 · 원본 주소 없음')}</p></div>`;}
 else if(m.kind==='companion')v=`<div class="connection-note"><b>${esc(m.title||bt('book.connectedHeartFallback','이어진 마음'))}</b><p>${esc(m.note)}</p></div>`;
 else if(m.kind==='collage')v=`<div class="collage moment" data-moment="${m.id}"><div class="big"><img src="${m.image}" alt=""></div><div class="stamp">SPRING<br>MEMORY</div><div class="ticket"><b>18:08</b>CHERRY ROUTE<br>PLAYLIST 04</div></div>`;
 else if(m.kind==='text')v=`<div class="letter moment" data-moment="${m.id}"><h2>${esc(titleMainOf(m))}</h2><p>${esc(m.note)}<br><br>${bt('book.letterTail','한 페이지를 넘길 때마다 이유가 하나씩 선명해졌다.')}</p><div class="sign">${bt('book.letterSign','— 그날의 나')}</div></div>`;
 else v=`<div class="archive-piece moment" data-moment="${m.id}"><h2>${esc(titleMainOf(m))}</h2><p>${esc(m.note)}</p><div class="archive-stat"><div><b>07</b><span>${bt('shelf.momentFallback','순간')}</span></div><div><b>06</b><span>CONNECTIONS</span></div><div><b>03</b><span>EMOTIONS</span></div><div><b>01</b><span>${bt('book.archiveStatBranch','갈림길')}</span></div></div></div>`;
 if(m.synthetic)return v;
 // #627: 카드(책 페이지)에 확정된 꼬리표를 1~3개만 작게 보인다(노래 → 멤버 → 무대 순서, LTTagLine 한 벌).
 // 꼬리표가 없으면 원본 모양(감정 칩)을 그대로 둔다. 모듈이 늦으면 lt41-tagline-ready에서 한 번 다시 그린다.
 const _ltSrc=rawBookMoment(m.id);
 const _ltTags=(window.LTTagLine&&_ltSrc)?window.LTTagLine.cardTags(_ltSrc.keywords):null;
 const _chips=_ltTags&&_ltTags.length?_ltTags.map(k=>`<span class="chip lt-tag-chip">${esc(k.value)}</span>`).join(''):m.keywords.map(k=>`<span class="chip">#${esc(k)}</span>`).join('');
 const _memoryNotes=(Array.isArray(m.memoryNotes)&&m.memoryNotes.length?m.memoryNotes:Array.isArray(_ltSrc?.memoryNotes)?_ltSrc.memoryNotes:[]).filter(item=>item?.date&&String(item.text||'').trim()).slice(-3);
 const _memoryHtml=_memoryNotes.length?`<div class="memory-notes"><p class="memory-notes-title">${esc(bt('book.memoryNotes','다시 남긴 마음'))}</p><ul>${_memoryNotes.map(item=>`<li><time datetime="${esc(item.date)}">${esc(dateOf(item.date))}</time>${esc(String(item.text).trim())}</li>`).join('')}</ul></div>`:'';
 const info=`<div class="moment-title">${!m.url&&["photo","video","collage"].includes(m.kind)?`<h3>${esc(titleMainOf(m))}</h3>`:""}<p>${esc(dateOf(m.date))} · ${esc(emotionText(m.emotion))} · ${esc(m.source)}</p><div class="chips">${_chips}</div>${_memoryHtml}</div>`;return v+info}
function pageFace(m,side){return `<div class="page-content">${momentContent(m)}</div><div class="folio ${side==='left'?'folio-left':'folio-right'}">${LT59Model.folioLabel(m.spread,side)}</div>`}
// #295: 순간 내용이 페이지보다 길면 그 페이지만 안에서 스크롤해 끝까지 읽게 한다(여유 4px = book-usability.mjs pageOverflows).
// 짧은 순간은 넘침이 없어 클래스가 붙지 않고 화면이 그대로다. 모바일은 현재 쪽이 넘칠 때만 book-wrap이 세로 터치 스크롤을 허용해
// 좌우 스와이프 넘기기는 그대로다(세로로 끌면 브라우저가 스크롤을 가져가고 pointercancel로 터치 상태가 정리된다).
// 보완(같은 날): 판정을 렌더 때만 하면 사진·영상 썸네일이 늦게 로드되어 페이지가 나중에 넘치게 될 때 다시 잘린다 —
// 이미지 load·창 크기 변경·페이지 크기 변화(ResizeObserver) 뒤에도 다시 판정한다. book.js는 클래식 스크립트라
// createOverflowRejudge(book-usability.mjs)를 못 불러 오므로 book-extra.js가 연결하고, 여기서는 관찰 대상만 넘긴다.
function storyEndExcludedFromFit(page){
 const end=page.querySelector('.story-end');
 // 공개 영상 쪽에서 본문에 이어 그리는 끝 안내는 실제 스크롤 높이에 포함한다.
 return end?.classList.contains('story-end-bar')&&getComputedStyle(end).position==='static'?null:end;
}
/* 이슈 584: 넓은 화면 두 장 모드에서 내용이 넘치면 스크롤 대신 영상 틀을 줄여 맞춘다.
   390 한 장 모드(휴대폰 모양)는 #537 대로 스크롤을 쓰므로 건드리지 않는다. 글자는 줄이지 않는다(#548 기준선). */
function fitPageMedia(el){
 if(document.documentElement.dataset.bookView!=='double')return;
 const frames=[...el.querySelectorAll('.yt-play,.yt-frame')].filter(f=>!f.closest('.lt-fallback-card'));
 if(!frames.length)return;
 frames.forEach(f=>{f.style.height='';delete f.dataset.ltFit}); // 지난 번에 줄인 높이를 지우고 자연 크기에서 다시 잰다
 let excess=el.scrollHeight-el.clientHeight;
 /* #2348: 이야기 끝 표시를 감춘 상태로 넘침을 재고 줄이는 동안에도 감춘 채로 둔다. */
 const end=storyEndExcludedFromFit(el);
 const storyDisplay=end?.style.display;
 if(end)end.style.display='none';
 try{
 excess=el.scrollHeight-el.clientHeight;
 if(excess<=4)return;
 for(const f of frames){
  if(excess<=4)break;
  const h=f.getBoundingClientRect().height;
  const min=f.classList.contains('is-vertical')?220:180; // 이 밑으로는 줄이지 않는다(글자 기준선은 그대로)
  const next=Math.max(min,h-excess-8);
  f.style.height=next+'px';f.dataset.ltFit='min';
  excess=el.scrollHeight-el.clientHeight;
 }
 }finally{
  if(end)end.style.display=storyDisplay;
 }
}
function pageOverflowsExcludingStoryEnd(el){
 /* #2348: 이야기 끝 표시는 페이지 아래 여백에 들어가므로 넘침으로 보지 않는다. */
 const se=el.classList.contains('page-content')?storyEndExcludedFromFit(el):null;
 if(!se)return el.scrollHeight-el.clientHeight>4;
 const d=se.style.display;se.style.display='none';const over=el.scrollHeight-el.clientHeight>4;se.style.display=d;return over;
}
function markOverflowPages(root){const els=(root||document).querySelectorAll('.page-content,.mobile-content');let mobileOverflows=false;els.forEach(el=>{if(!el.classList.contains('mobile-content'))fitPageMedia(el);const over=pageOverflowsExcludingStoryEnd(el);el.classList.toggle('lt-overflow',over);if(over&&el.classList.contains('mobile-content')&&el.closest('#mobilePage'))mobileOverflows=true});bookWrap.classList.toggle('lt-page-scroll',mobileOverflows);window.__TRACK59__?.overflowRejudge?.observe(els)}
function connectionSummary(id){return LT59Model.connectionSummary(id,LTDEMO.moments,LTDEMO.edges)} function updateConnectionSummary(id){$('#whyMargin').innerHTML=`<span>${bt('book.connectionActual','연결 이유 · 실제 연결')}</span>${esc(connectionSummary(id))}`} function metadataFor(id){const at=stepIndex().get(id);if(at===undefined)return undefined;const step=pageSteps()[at];return {...SPREADS[step.spread][step.side],spread:step.spread,side:step.side}}function metaWhy(m){const c=customConnections.find(c=>c.targetMomentId===m.id);const source=LTDEMO.moments.find(x=>x.id===m.id);return c?.why||source?.whyNext||bt('book.noNextDescription','다음 순간에 대한 설명이 없습니다.')}
/* #537: 보기 모드(한 장/두 장)와 화면 모양(휴대폰/넓은 화면)은 따로 정한다 — 폰 폭에서만 휴대폰 모양이다.
   넘기는 단위도 모드를 따른다: 한 장은 순간 하나(1/26 … 26/26), 두 장은 펼침면 하나(1/13 … 13/13).
   그래서 위치(current)의 뜻은 한 장이면 '순간 순번', 두 장이면 '펼침면 순번'이다. 변환은 LT59Model이 맡는다. */
/* #1871: 쪽 순서(pageSteps)와 '순간 → 자리' 색인은 SPREADS를 다시 만들 때(spreadsVersion이 오를 때)만 새로 만든다.
   쪽을 그릴 때마다 순간 수만큼 새로 펴던 것을 한 번으로 줄였다. 값은 LT59Model의 pageSteps·spreadOfPos·posOfMoment와 같다. */
let spreadsVersion=0,stepsMemo=null,stepsMemoVersion=-1,stepIndexMemo=null;
const pageSteps=()=>{if(stepsMemo&&stepsMemoVersion===spreadsVersion)return stepsMemo;stepsMemo=LT59Model.pageSteps(SPREADS);stepsMemoVersion=spreadsVersion;stepIndexMemo=null;return stepsMemo};
const stepIndex=()=>{const steps=pageSteps();if(!stepIndexMemo){stepIndexMemo=new Map();steps.forEach((step,i)=>{if(!stepIndexMemo.has(step.id))stepIndexMemo.set(step.id,i)})}return stepIndexMemo};
let rawMomentsById,rawMomentsVersion=-1;
function rawBookMoments(){
 if(rawMomentsVersion!==spreadsVersion){
  rawMomentsById=new Map();
  for(const moment of LTDEMO.moments)if(!rawMomentsById.has(moment.id))rawMomentsById.set(moment.id,moment);
  rawMomentsVersion=spreadsVersion;
 }
 return rawMomentsById;
}
const rawBookMoment=id=>rawBookMoments().get(id);
const pageCount=()=>single()?pageSteps().length:SPREADS.length;
/* #2811: 장 수·카드 수·목차에 세는 펼침면 수 — 끝에 덧붙인 '다음 순간 추가' 입구 펼침면(entry)은 뺀다. */
const bookSpreadCount=()=>SPREADS.length-(SPREADS.length&&SPREADS[SPREADS.length-1].entry?1:0);
/* 화면에 세는 쪽 수: 한 장은 실제 순간 수(pageSteps), 두 장은 덧붙인 입구 펼침면을 뺀 장 수. */
const pageTotal=()=>single()?pageSteps().length:bookSpreadCount();
const spreadOfPos=pos=>{if(!single())return pos;const step=pageSteps()[pos];return step?step.spread:0};
const posOfMoment=id=>{const at=stepIndex().get(id);if(at===undefined)return 0;return single()?at:pageSteps()[at].spread};
const currentSpread=()=>SPREADS[spreadOfPos(current)];
const momentAtPos=pos=>{if(!single())return SPREADS[pos]?.left||null;const step=pageSteps()[pos];return step?SPREADS[step.spread]?.[step.side]||null:null};
const pad2=v=>String(v).padStart(2,'0');
/* 한 장 페이지: 휴대폰은 지금 모양 그대로(스크롤 흐름), 넓은 화면은 두 장 책의 한 쪽과 같은 종이·글씨 크기로
   오른쪽 페이지(#rightPage)에 그린다. book-extra.js가 이 함수를 감싸 제목·다음 순간 안내를 덧그린다. */
function singlePageContent(m,pos,total){const kicker=`${pad2(pos+1)} · ${dateOf(m.date)}`;return `<div class="mobile-kicker"><span>${esc(kicker)}</span><span>${pad2(pos+1)} / ${pad2(total)}</span></div>${momentContent(m)}`}
function singleFaceMarkup(m,pos,phone){if(phone)return `<div class="mobile-content">${singlePageContent(m,pos,pageCount())}</div>`;return `<div class="page-content">${momentContent(m)}</div><div class="folio folio-right">${pad2(pos+1)}</div>`}
/* #1468: 넘기는 동안에는 펼침면을 다시 그리지 않는다. 넘김 중에 셸 메시지(날짜 표기·제목 보기)·뒤로 가기·상세 닫기가 여기를 부르면
   넘김 면 아래 페이지가 바뀌고 상태가 IDLE 로 돌아가, 아직 살아 있는 넘김 고리 옆에 다음 넘김이 겹치게 된다
   (먼저 끝난 고리가 turn을 비우고, 남은 고리가 비어 자리에 progress를 쓰다 예외). 넘김 중 요청은 한 자리에 미루고
   settleTurn이 넘김이 끝난 뒤 처리한다. 넘김 중에는 false를 돌려준다 — book-extra.js의 덧그리기도 함께 건너뛴다. */
/* #1468: '지금 쪽 다시 그리기' 요청인가 — 요청할 때의 쪽·선택이 그대로인 요청(날짜 표기·제목 보기 변경, 상세 닫기). */
const samePageAsk=ask=>ask.idx===ask.page&&(ask.focusId==null||ask.focusId===ask.selected);
function renderSpread(idx,focusId=null,land=true){
 if(!LTDEMO.moments.length||!SPREADS.length)return false;
 if(turn){const ask={idx,focusId,land,page:current,selected:LTDEMO.get()};/* 다른 쪽으로 가려던 요청이 이미 미뤄져 있으면 '지금 쪽 다시 그리기'는 그 자리를 덮지 않는다 — 그 그리기가 최신 쪽·설정으로 그린다. */if(!(spreadAfterTurn&&!samePageAsk(spreadAfterTurn)&&samePageAsk(ask)))spreadAfterTurn=ask;return false}
 const total=pageCount();if(!total)return;
 const previous=current;
 current=Math.max(0,Math.min(total-1,idx));
 const si=spreadOfPos(current),s=SPREADS[si],phone=phoneSession(),one=single()?momentAtPos(current):null; /* #1778: css 화면 모양과 같은 판정 — 짧은 가로 화면은 폭이 넓어도 폰 쪽에 그린다 */
 if(single()){if(land||focusId)LTDEMO.select(focusId||(one?one.id:SPREADS[si].left.id))}
 else if(land||focusId)LTDEMO.select(focusId||SPREADS[si].left.id);
 if(one){/* 한 장: 이 순간 하나가 한 쪽 전체다(작은 줄 없음) */
  if(phone)mobileContent.innerHTML=singlePageContent(one,current,total);
  else{rightPage.innerHTML=momentContent({...one,spread:si});mobileContent.innerHTML=''}
 }else{leftPage.innerHTML=momentContent({...s.left,spread:si});rightPage.innerHTML=momentContent({...s.right,spread:si})}
 const importText=one&&(one.importedFrom==='bookmark'||one.importedFrom==='backup')?(' · '+bt(one.importedFrom==='bookmark'?'book.fromBookmark':'book.fromBackup',one.importedFrom==='bookmark'?'북마크에서 가져옴':'백업에서 가져옴')):'';
 $('#eyebrow').textContent=single()?(one?`${dateOf(one.date)}${one.emotion?' · '+emotionText(one.emotion):''}${importText}`:''):s.eyebrow;
 /* #2811: 덧붙인 입구 펼침면은 장 수에 세지 않으므로 쪽번호도 마지막 장 것을 그대로 이어 쓴다(3001·3002 같은 번호를 만들지 않는다). */
 const folioSi=Math.min(si,Math.max(0,bookSpreadCount()-1));
 $('#leftFolio').textContent=pad2(folioSi*2+1);$('#rightFolio').textContent=single()?pad2(current+1):pad2(folioSi*2+2);
 updateConnectionSummary(focusId||(one?one.id:s.left.id));
 /* #2811: 쪽 표시는 넘기는 자리 기준(덧붙인 입구 쪽까지 포함) — 장 수·카드 수·목차에는 세지 않는다. */
 $('#pageLabel').textContent=`${pad2(current+1)} / ${pad2(total)}`;
 $('#prevBtn').disabled=current<=0;$('#nextBtn').disabled=current>=total-1;
 const branchButton=$('#branchTab');
 branchButton.hidden=!s.branch;
 if(s.branch){
  const count=LTDEMO.edges.filter(e=>e.kind==='parent'&&e.from===s.branch.source).length;
  const publicBook=document.documentElement.hasAttribute('data-book-public')&&!mobileDoubleActive;
  const label=publicBook?bt('book.branchPathsView','이어지는 길 {count}개 보기',{count}):bt('book.branchPointsView','갈림길 {count}곳 보기',{count});
  branchButton.innerHTML=`<span class="branch-icon" aria-hidden="true">⑂</span> ${label}`;
  branchButton.title=s.branch.label;
  branchButton.setAttribute('aria-label',bt('book.branchFromAria','이 순간에서 {label}',{label}));
  branchButton.dataset.to=String(posOfMoment(s.branch.moment));
  branchButton.dataset.focus=s.branch.moment;
 }
 const seen=focusId||(one?one.id:s.left.id);if(land||focusId){recent=recent.filter(id=>id!==seen);recent.push(seen);recent=recent.slice(-5)}
 setTimeout(()=>{if(focusId){document.querySelector(`[data-moment="${focusId}"]`)?.classList.add('focused')}if(land){(document.querySelector(`[data-moment="${focusId||(one?one.id:s.left.id)}"]`)||document.querySelector('.moment'))?.classList.add('landed')}},35);
 if($('#archivePanel').classList.contains('open'))renderArchive();
 syncLensClone();markOverflowPages();machineState='IDLE';bookWrap.classList.remove('turning');
 if(phone&&(land||current!==previous))mobileContent.scrollTop=0;
 if(phone&&(land||focusId))window.scrollTo({top:0,behavior:'auto'});
 return true;
}
function toast(t){const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(toast._t);toast._t=setTimeout(()=>e.classList.remove('show'),1200)}
function hideLens(){overBook=false;$('#lens').classList.remove('active');$('#lensHandle').classList.remove('active');$('#lensMeta').classList.remove('active');$('#mobileInspect').classList.remove('active');if(machineState==='INSPECTING')machineState='IDLE'}
/* #393 3: 넘김 동안 매 프레임 하는 일은 transform·opacity뿐이다. 아래 페이지 그림·clip-path·drop-shadow는
   prepareTurn에서 한 번 끝내고, 그림자·어둠·광은 미리 만든 층의 opacity로만 움직인다(innerHTML·filter·clip-path 재계산 없음). */
/* #635 PR B: 책장 넘기기 힌트 상자(.turn-why)는 쪽 가운데 글 위에 떠 있다(390 감상에서 특히). 감상 화면에서는 아예 내지 않는다 — 내 트리는 넘기는 동안의 힌트로 그대로 둔다. */
function setTurnProgress(p){if(!turn)return;p=Math.max(0,Math.min(1,p));turn.progress=p;const sh=$('#flipSheet'),dir=turn.dir;$('#turnWhy').classList.toggle('show',p>.16&&!LTDEMO.readOnly);if(turn.target>=pageTotal()-1)$('#turnWhy').classList.remove('show');/*#2348 마지막 위치로 넘기는 동안에는 안내를 띄우지 않는다*/bookWrap.classList.toggle('turning',p>.04);if(smoothTurn()){sh.style.opacity=(1-p).toFixed(3);return}const {deg,bend}=LT59Model.turnAngle(p,dir);sh.style.transform=`rotateY(${deg}deg) rotateZ(${dir==='next'?-bend:bend}deg)`;sh.classList.toggle('curl',p>.05&&p<.95);if(turn.frontFace)turn.frontFace.style.opacity=(1-p*.92).toFixed(3);if(turn.backFace)turn.backFace.style.opacity=(.08+p*.92).toFixed(3);if(turn.shadowLayer)turn.shadowLayer.style.opacity=(.18+.5*Math.sin(Math.PI*p)).toFixed(3);if(turn.shadeLayer)turn.shadeLayer.style.opacity=p.toFixed(3);if(turn.sheenLayer)turn.sheenLayer.style.opacity=(1-p).toFixed(3)}
/* #1468: 넘김 중(책 가장자리 끌기·넘기는 중·착지 그리기)인가 — prepareTurn이 막는 상태와 같다. */
const midTurn=()=>machineState==='PAGE_DRAGGING'||machineState==='PAGE_COMMITTING'||machineState==='LANDING';
function prepareTurn(dir,target=null,whyOverride=null){if(midTurn())return false;hideLens();const total=pageCount();const t=target??(dir==='next'?(single()?current+1:(SPREADS[current].nextOverride??current+1)):(single()?current-1:(SPREADS[current].prevOverride??current-1)));if(t<0||t>=total)return false;machineState='PAGE_DRAGGING';turn={dir,target:t,progress:0,startX:0,lastX:0,moved:false,drag:false};const sh=$('#flipSheet'),front=$('#flipFront'),back=$('#flipBack');sh.className=`flip-sheet active ${dir}${smoothTurn()?' reduced':''}`;sh.style.opacity='';const phone=phoneSession(),curPos=current,cur=SPREADS[spreadOfPos(curPos)],tar=SPREADS[spreadOfPos(t)],curM=single()?momentAtPos(curPos):null,tarM=single()?momentAtPos(t):null;
/* #393 3: 재생 중인 영상은 넘기는 동안 썸네일로 대체된다(넘김 면을 새로 그리므로) — 살아 있는 페이지의 video는 잠깐 멈춘다. */
for(const v of book.querySelectorAll('video'))try{v.pause()}catch{}
if(smoothTurn()){/* 부드럽게(움직임 줄이기와 같은 속도): 종이 넘김 대신 0.2초 교차 페이드 — 낡은 펼침 면을 얇게 덮고 서서히 걷는다. */
 front.innerHTML=single()?singleFaceMarkup(curM,curPos,phone):`<div class="reduced-faces">${pageFace({...cur.left,spread:curPos},'left')}${pageFace({...cur.right,spread:curPos},'right')}</div>`;back.innerHTML=''}
else if(single()){front.innerHTML=singleFaceMarkup(curM,curPos,phone);back.innerHTML=singleFaceMarkup(tarM,t,phone)}
else{front.innerHTML=dir==='next'?pageFace({...cur.right,spread:curPos},'right'):pageFace({...cur.left,spread:curPos},'left');back.innerHTML=dir==='next'?pageFace({...tar.left,spread:t},'left'):pageFace({...tar.right,spread:t},'right')}
/* #393 3: 아래 페이지는 여기 한 번만 그린다 — 넘기는 동안에는 다시 그리지 않는다. 덮인 쪽 표 번호도 미리 바꾼다. */
if(!single()){if(smoothTurn()){leftPage.innerHTML=momentContent({...tar.left,spread:t});rightPage.innerHTML=momentContent({...tar.right,spread:t});$('#leftFolio').textContent=pad2(t*2+1);$('#rightFolio').textContent=pad2(t*2+2)}else if(dir==='next'){rightPage.innerHTML=momentContent({...tar.right,spread:t});$('#rightFolio').textContent=pad2(t*2+2)}else{leftPage.innerHTML=momentContent({...tar.left,spread:t});$('#leftFolio').textContent=pad2(t*2+1)}}
else if(phone){mobileContent.innerHTML=singlePageContent(tarM,t,total)}
else{rightPage.innerHTML=momentContent({...tarM,spread:spreadOfPos(t)});$('#rightFolio').textContent=pad2(t+1)}
markOverflowPages();turn.frontFace=front;turn.backFace=back;turn.shadowLayer=sh.querySelector('.flip-shadow');turn.shadeLayer=sh.querySelector('.flip-shade');turn.sheenLayer=sh.querySelector('.flip-sheen');$('#turnWhy').querySelector('span').textContent=whyOverride||bt('book.turnByOrder','책의 순서대로 페이지를 넘깁니다.');setTurnProgress(0);return true}
function finishTurn(commit){
 if(!turn)return;
 turn.held=false;
 cancelAnimationFrame(turnAnim);
 machineState=commit?'PAGE_COMMITTING':'PAGE_DRAGGING';
 const mine=turn,from=mine.progress,to=commit?1:0;
 const dur=smoothTurn()?200:(mine.drag?Math.min(300,Math.max(220,650*Math.abs(to-from))):260);
 const finalize=()=>{
  if(turn!==mine)return;
  const target=mine.target;
  $('#turnWhy').classList.remove('show');
  turn=null;
  try{
   if(commit){machineState='LANDING';const landingFocus=focusAfter||(single()?momentAtPos(target)?.id:SPREADS[target].left.id)||'';focusAfter=null;const renderStart=performance.now();renderSpread(target,landingFocus,true);lastFinalizeRenderMs=performance.now()-renderStart}
   else{machineState='IDLE';renderSpread(current,LTDEMO.get(),false)}
  }finally{settleTurn()}
 };
 // 시스템에서 움직임 줄이기를 켜면 종이 회전이나 페이드 없이 즉시 해당 장으로 간다.
 if(reduced){finalize();return}
 const start=performance.now();
 function step(now){
  if(turn!==mine)return;
  const q=Math.min(1,(now-start)/dur);
  const ease=smoothTurn()?q:(q<.5?2*q*q:1-Math.pow(-2*q+2,2)/2);
  setTurnProgress(from+(to-from)*ease);
  if(q<1){turnAnim=requestAnimationFrame(step);return}
  // 끌기로 넘길 때는 마지막 종이 프레임을 한 번 보여 준 뒤 확정한다.
  // 단추·키보드는 그 한 프레임을 기다리지 않고 같은 프레임에서 확정한다(#1772).
  if(mine.drag)turnAnim=requestAnimationFrame(finalize);else finalize();
 }
 turnAnim=requestAnimationFrame(step);
}
/* #1468: 넘김 정리 — 종이·상태를 대기로 돌리고, 넘기는 동안 미뤄 둔 것을 처리한다. '지금 쪽 다시 그리기'(요청할 때의 쪽·선택이
   그대로인 요청: 날짜 표기·제목 보기 변경, 상세 닫기)는 끝난 뒤의 쪽·선택으로 바꿔 그려 넘어간 쪽으로 되돌아가지 않게 하고,
   다른 쪽으로 가려던 요청(뒤로 가기·건너뛰기)은 그대로 따른다. 그다음 미뤄 둔 넘김 입력 한 번을 이어 간다.
   처리하는 동안 새로 미뤄질 수 있으므로 자리부터 비운다. */
function settleTurn(){
 turn=null;turnAnim=0;machineState='IDLE';bookWrap.classList.remove('turning');
 const sh=$('#flipSheet');sh.className='flip-sheet';sh.style.transform='';sh.style.opacity='';$('#turnWhy').classList.remove('show');
 const again=spreadAfterTurn;spreadAfterTurn=null;
 if(again){const repaint=samePageAsk(again);renderSpread(repaint?current:again.idx,repaint?LTDEMO.get():again.focusId,again.land)}
 const next=queuedTurn;queuedTurn=null;
 if(next){if(next.target===current)renderSpread(current,next.focus,false);else autoTurn(next.dir,next.target,next.focus,next.why)}
}
/* #1468: 목차·갈림길·이어진 순간에서 쪽을 고르는 한 길. 같은 쪽이면 초점만 다시 그리고, 다른 쪽이면 넘긴다.
   넘기는 중에 고르면 넘김 입력과 같은 자리에 미뤄, 넘김이 끝난 뒤 그때의 쪽 기준으로 처리한다. */
function goTo(target,focus){if(midTurn()){queuedTurn={dir:target>current?'next':'prev',target,focus,why:null};return}if(target===current)renderSpread(target,focus,false);else autoTurn(target>current?'next':'prev',target,focus)}
/* #1468: 넘기는 동안 온 넘김 입력(단추·키보드·목차)은 한 번 줄 세운다 — 한 자리라 여러 번이면 마지막 것만 남는다.
   넘김이 끝나면 settleTurn이 바로 이어 간다. 책 가장자리 끌기·스와이프는 줄 세우지 않는다(손을 뗀 뒤의 끌기는 입력이 아니다). */
function autoTurn(dir,target=null,focus=null,whyOverride=null){if(midTurn()){queuedTurn={dir,target,focus,why:whyOverride};return}if(!prepareTurn(dir,target,whyOverride))return;focusAfter=focus;machineState='PAGE_COMMITTING';finishTurn(true)}
function startEdgeDrag(e,dir){if(e.button!==undefined&&e.button!==0)return;if(!prepareTurn(dir))return;turn.drag=true;turn.held=true;turn.startX=e.clientX;turn.lastX=e.clientX;try{e.currentTarget.setPointerCapture(e.pointerId)}catch{};e.currentTarget.classList.add('hot');e.preventDefault()}
function moveEdgeDrag(e){if(!turn||machineState!=='PAGE_DRAGGING'||!turn.startX)return;const dx=e.clientX-turn.startX;turn.lastX=e.clientX;turn.moved=turn.moved||Math.abs(dx)>5;const denom=Math.max(220,bookWrap.getBoundingClientRect().width*.40);const p=turn.dir==='next'?-dx/denom:dx/denom;setTurnProgress(p)}
/* #1468: 끌기 처리기는 자기가 잡은 넘김(turn.held)만 끝낸다 — 넘기는 중에 가장자리 위에서 손을 뗀 것이면 건너뛴다. */
function endEdgeDrag(e){if(!turn?.held)return;e.currentTarget?.classList?.remove('hot');const click=!turn.moved;const commit=click||turn.progress>=.38;finishTurn(commit)}
['prev','next'].forEach(dir=>{const el=$(`#${dir}Edge`);el.addEventListener('pointerdown',e=>startEdgeDrag(e,dir));el.addEventListener('pointermove',moveEdgeDrag);el.addEventListener('pointerup',endEdgeDrag);const cancelEdgeDrag=()=>{if(turn?.held)finishTurn(false)};el.addEventListener('pointercancel',cancelEdgeDrag);el.addEventListener('lostpointercapture',cancelEdgeDrag)});
$('#prevBtn').onclick=()=>autoTurn('prev');$('#nextBtn').onclick=()=>autoTurn('next');bookScope.on(document, 'keydown',e=>{if($('#archivePanel').classList.contains('open')||document.querySelector('.lt-lightbox')||e.target.closest('input,textarea,select,[contenteditable=true]'))return;if(e.key==='ArrowRight')autoTurn('next');if(e.key==='ArrowLeft')autoTurn('prev')});
/* Desktop magnifier — exact DOM clone + 1.95x actual zoom */
const lens=$('#lens'),lensStage=$('#lensStage'),lensHandle=$('#lensHandle'),lensMeta=$('#lensMeta');let tx=0,ty=0,lx=0,ly=0,overBook=false,hoverMoment=null;
function cloneForLens(source) {
  const clone = source.cloneNode(true);
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach(node => node.removeAttribute('id'));
  // 돋보기 사본에 iframe을 붙이면 원본과 별개로 영상이 다시 시작된다.
  clone.querySelectorAll('iframe').forEach(frame => frame.remove());
  return clone;
}
function syncLensClone() {
  if (machineState === 'PAGE_DRAGGING' || machineState === 'PAGE_COMMITTING') return;
  const clone = cloneForLens(book);
  clone.querySelectorAll('.flip-sheet,.binding-light').forEach(node => node.remove());
  clone.style.width = bookWrap.clientWidth + 'px';
  clone.style.height = bookWrap.clientHeight + 'px';
  lensStage.replaceChildren(clone);
  $('#mobileLensStage').replaceChildren(cloneForLens(mobilePage));
}
function updateLensTarget(ev){if(ev.target.closest?.('.lt-media')){overBook=false;hideLens();return;}if(narrow()||!lensOn||!['IDLE','INSPECTING'].includes(machineState))return;const r=bookWrap.getBoundingClientRect();overBook=ev.clientX>=r.left&&ev.clientX<=r.right&&ev.clientY>=r.top&&ev.clientY<=r.bottom;if(!overBook){hideLens();return}machineState='INSPECTING';tx=ev.clientX;ty=ev.clientY;kickLensLoop();if(!lens.classList.contains('active')){lx=tx;ly=ty}hoverMoment=ev.target.closest?.('[data-moment]')?.dataset.moment||null;lens.classList.add('active');lensHandle.classList.add('active');if(hoverMoment){const m=metadataFor(hoverMoment);lensMeta.innerHTML=`<b>${esc(titleMainOf(m))}</b><div class="meta-line">${esc(m.source)} · ${esc(dateOf(m.date))} · ${esc(emotionText(m.emotion))}<br>${m.keywords.map(k=>'#'+esc(k)).join(' ')}</div><div class="meta-why">${esc(bt('book.whyPrefix','연결 이유 · {why}',{why:metaWhy(m)}))}</div>`;lensMeta.classList.add('active')}else lensMeta.classList.remove('active')}
function lensLoop(){lx+=(tx-lx)*.7;ly+=(ty-ly)*.7;if(overBook&&lensOn&&!narrow()&&machineState==='INSPECTING'){const size=238,half=size/2,left=Math.max(8,Math.min(innerWidth-size-8,lx-half)),top=Math.max(76,Math.min(innerHeight-size-8,ly-half));lens.style.left=left+'px';lens.style.top=top+'px';lensHandle.style.left=(left+size-28)+'px';lensHandle.style.top=(top+size-22)+'px';const r=bookWrap.getBoundingClientRect(),px=Math.max(0,Math.min(r.width,lx-r.left)),py=Math.max(0,Math.min(r.height,ly-r.top)),scale=1.95;lensStage.style.width=r.width+'px';lensStage.style.height=r.height+'px';lensStage.style.transform=`translate(${size/2-px*scale}px,${size/2-py*scale}px) scale(${scale})`;const ml=(left+size+282<innerWidth)?left+size+12:Math.max(8,left-282);lensMeta.style.left=ml+'px';lensMeta.style.top=Math.max(76,Math.min(innerHeight-160,top+40))+'px'}}
/* 재측정(책 유휴 5초 rAF 600회, #346 보드와 같은 원칙): 렌즈가 실제로 움직이는 동안에만 다음 프레임을 예약한다.
   게이트는 위 그리기 조건과 같은 식이라 화면 결과는 그대로이고, 감춰져 있을 때는 예약하지 않는다.
   다시 움직일 때는 pointermove(updateLensTarget)가 깨운다. */
function lensActive(){return overBook&&lensOn&&!narrow()&&machineState==='INSPECTING'}
let lensFrame=0;function lensLoopTick(){lensLoop();lensFrame=lensActive()?requestAnimationFrame(lensLoopTick):0}function kickLensLoop(){if(!lensFrame&&lensActive())lensFrame=requestAnimationFrame(lensLoopTick)}
bookScope.on(document, 'pointermove',updateLensTarget);
/* Mobile gesture arbitration: tap / long press / horizontal swipe / vertical scroll */
let touch=null,pressTimer=null;const mobileLens=$('#mobileInspect'),mobileLensStage=$('#mobileLensStage');
function positionMobileLens(x,y){const size=150,left=Math.max(8,Math.min(innerWidth-size-8,x-size/2)),top=Math.max(66,Math.min(innerHeight-size-12,y-size-178));mobileLens.style.left=left+'px';mobileLens.style.top=top+'px';const r=mobilePage.getBoundingClientRect(),px=Math.max(0,Math.min(r.width,x-r.left)),py=Math.max(0,Math.min(r.height,y-r.top)),scale=2.1;mobileLensStage.style.width=r.width+'px';mobileLensStage.style.height=r.height+'px';mobileLensStage.style.transform=`translate(${size/2-px*scale}px,${size/2-py*scale}px) scale(${scale})`}
bookWrap.addEventListener('pointerdown',e=>{if(!narrow()||e.pointerType==='mouse')return;if(machineState!=='IDLE')return;const m=e.target.closest('[data-moment]');touch={id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,mode:'pending'};if(m){pressTimer=setTimeout(()=>{if(!touch||touch.mode!=='pending'||machineState!=='IDLE')return;touch.mode='inspect';machineState='INSPECTING';mobileLens.classList.add('active');positionMobileLens(touch.lastX,touch.lastY)},420)}/* 이슈 638: 고치기 손잡이 위 손끝은 가두지 않는다 — 가두면 탭 뒤 click이 bookWrap으로 가서 '✎ 고치기'의 수정 창이 열리지 않았다(마우스는 애초에 가두지 않아 열렸다). */;if(!(e.target.closest&&e.target.closest('[data-title-edit],[data-note-edit]'))){try{bookWrap.setPointerCapture(e.pointerId)}catch{}}});
bookWrap.addEventListener('pointermove',e=>{if(!narrow()||!touch||e.pointerId!==touch.id)return;touch.lastX=e.clientX;touch.lastY=e.clientY;const dx=e.clientX-touch.x,dy=e.clientY-touch.y;if(touch.mode==='inspect'){positionMobileLens(e.clientX,e.clientY);return}if(touch.mode==='pending'){if(Math.abs(dx)>12||Math.abs(dy)>12)clearTimeout(pressTimer);if(Math.abs(dx)>32&&Math.abs(dx)>Math.abs(dy)*1.25){clearTimeout(pressTimer);const dir=dx<0?'next':'prev';if(prepareTurn(dir)){touch.mode='swipe';turn.drag=true;turn.startX=touch.x;turn.lastX=e.clientX;const denom=Math.max(180,bookWrap.clientWidth*.72);setTurnProgress(Math.abs(dx)/denom)}}else if(Math.abs(dy)>18&&Math.abs(dy)>Math.abs(dx)*1.1){touch.mode='vertical';clearTimeout(pressTimer)}}else if(touch.mode==='swipe'&&turn){const dx2=e.clientX-touch.x;const denom=Math.max(180,bookWrap.clientWidth*.72);setTurnProgress(Math.abs(dx2)/denom)}});
function mobileEnd(e,cancel=false){if(!narrow()||!touch||e.pointerId!==touch.id)return;clearTimeout(pressTimer);const dx=e.clientX-touch.x,dy=e.clientY-touch.y,mode=touch.mode;touch=null;if(mode==='inspect'){mobileLens.classList.remove('active');if(!turn)machineState='IDLE';return}if(mode==='swipe'&&turn){finishTurn(!cancel&&turn.progress>=.34);return}if(mode==='pending'&&Math.abs(dx)>18&&Math.abs(dx)<32){toast(bt('book.toastShortSwipe','짧은 스와이프 · 페이지 유지'))}if(!turn)machineState='IDLE'}bookWrap.addEventListener('pointerup',e=>mobileEnd(e,false));bookWrap.addEventListener('pointercancel',e=>mobileEnd(e,true));
/* Detail + viewer */
function showDetail(id){LTDEMO.select(id);recent=recent.filter(item=>item!==id);recent.push(id);recent=recent.slice(-5);updateConnectionSummary(id);const m=metadataFor(id);if(!m)return;lastMoment=m;selectedMomentId=id;$('#detailTag').textContent=`${bt('label.type.'+m.kind,LTLabels.type(m.kind))} · ${dateOf(m.date)} · ${emotionText(m.emotion)}`;$('#detailTitle').textContent=titleMainOf(m);$('#detailBody').textContent=`${m.note} · ${bt('media.sourceLabel','출처: {source}',{source:m.source})}`;$('#detailChips').innerHTML=m.keywords.map(k=>`<span class="chip">#${esc(k)}</span>`).join('');$('#detailWhy').textContent=bt('book.whyPrefix','연결 이유 · {why}',{why:metaWhy(m)});const a=$('#detailOriginalLinkBtn');if(m.kind==='link'&&m.url){a.href=m.url;a.textContent=isYouTubeUrl(m.url)?bt('media.openYouTube','YouTube에서 열기')+' ↗':bt('tree.panel.source','원본 링크 열기')+' ↗';a.hidden=false}else{a.hidden=true;a.removeAttribute('href')}setBookOpen($('#detail'),true)}
function openViewer(opener=null){if(!lastMoment)return;const m=lastMoment;$('#viewerTitle').textContent=titleMainOf(m);$('#viewerText').textContent=`${titleSubOf(m)?'▶ '+titleSubOf(m)+' · ':''}${m.note} · ${dateOf(m.date)} · ${emotionText(m.emotion)}`;const a=$('#viewerOriginalLinkBtn');a.hidden=true;a.removeAttribute('href');if(m.url)$('#viewerMedia').innerHTML=LTMedia.markup(m.url,m.title,m.mediaMetadata,m.id,null,{emotion:m.emotion,date:m.date,note:m.note});else if(m.kind==='video')$('#viewerMedia').innerHTML=`<img src="${m.image}" alt=""><p class="viewer-note">${bt('book.exampleVideoNote','영상 예시 이미지 · 재생할 원본 영상은 없습니다.')}</p>`;else if(m.kind==='link'){const thumb=m.image?`<img src="${m.image}" ${m.fallbackImage?`onerror="this.onerror=null;this.src='${m.fallbackImage}'"`:''} alt="">`:'';$('#viewerMedia').innerHTML=thumb||`<div class="viewer-link-card">${esc(titleMainOf(m))}<br><small class="viewer-link-meta">${esc(m.domain||m.source)}<br>${esc(m.url||'')}</small></div>`;if(m.url){a.href=m.url;a.textContent=isYouTubeUrl(m.url)?bt('media.openYouTube','YouTube에서 열기')+' ↗':bt('tree.panel.source','원본 링크 열기')+' ↗';a.hidden=false}}else if(m.image)$('#viewerMedia').innerHTML=`<img src="${m.image}" alt="${esc(m.title)}">`;else $('#viewerMedia').innerHTML=`<div class="viewer-text-card">${esc(m.note)}</div>`;setBookOpen($('#viewer'),true);/* #2087: 연 단추를 초점 규칙에 직접 넘긴다. 상세 판이 막 열려 초점이 아직 몸통에 있을 때 눌러도 닫으면 그 단추로 돌아온다. */if(opener)document.dispatchEvent(new CustomEvent('lt:view-overlay-opening',{detail:{overlay:$('#viewer'),opener}}));window.LTSameMomentBookViewer?.(m)}
// Moment cards are reading surfaces; only their explicit controls open editors or media.
$('#detailClose').onclick=()=>setBookOpen($('#detail'),false);$('#openViewerBtn').onclick=()=>openViewer($('#openViewerBtn'));$('#viewerClose').onclick=()=>setBookOpen($('#viewer'),false);$('#viewer').addEventListener('click',e=>{if(e.target===$('#viewer'))setBookOpen($('#viewer'),false)});

/* V1.1 · Real Link 순간 input */
function normalizeHttpUrl(raw){let v=String(raw||'').trim();if(!v)return null;if(!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(v))v='https://'+v;try{const u=new URL(v);if(!['http:','https:'].includes(u.protocol))return null;return u.href}catch{return null}}
// #1059: 사본을 걷어내고 정본(youtube-id.mjs → globalThis.LTYouTubeId)을 부른다. 전역 스크립트 화면은 LTMedia를 거친다.
function youtubeId(raw){const n=normalizeHttpUrl(raw);if(!n)return null;try{const direct=globalThis.LTYouTubeId?.youtubeIdFrom;if(direct)return direct(n, {allowThumbnail:false})||null;
const d=(window.LTMedia&&typeof window.LTMedia.describe==='function')?window.LTMedia.describe(n):null;
return (d&&d.kind==='youtube')?d.videoId||null:null}catch{return null}}
function isYouTubeUrl(raw){return !!youtubeId(raw)}

/* Index */
function renderArchive(){
 const order=stepIndex();
 // #2288: 목차 창이 떠 있는 동안 다시 그리면(쪽 넘김·창 크기·한마디 도착) 최근 줄이 통째로 바뀌어 초점이 몸통으로 빠진다 —
 // 초점이 있던 줄을 같은 순간 id로 기억했다가 다시 그린 뒤 그 줄로 돌려준다.
 const panel=$('#archivePanel'),active=document.activeElement;
 const keepFocus=panel?.classList.contains('open')&&active&&panel.contains(active)?(active.closest('#recentList button[data-focus]')?.dataset.focus||''):'';
 $('#recentList').innerHTML=[...recent].reverse().map(id=>metadataFor(id)).filter(Boolean).map(m=>{
  const n=(order.get(m.id)??-1)+1;
  const tone=window.LT59Model?LT59Model.emotionTone(m.emotion):1;
  const thumb=branchThumb(m);
  return `<button type="button" class="journey-item${m.id===LTDEMO.get()?' current':''}" data-jump="${posOfMoment(m.id)}" data-focus="${esc(m.id)}"><span class="journey-thumb" data-tone="${tone}">${thumb==='?'?'':thumb}</span><span class="journey-node" aria-hidden="true"></span><span class="journey-text"><span class="journey-date">${n?bt('book.momentOrdinalPrefix','순간 {n} · ',{n}):''}${esc(dateOf(m.date))}</span><span class="journey-title-row"><span class="journey-title">${esc(tocTitleOf(m))}</span></span>${m.emotion?`<span class="journey-emotion"><span class="emotion-dot" data-tone="${tone}" aria-hidden="true"></span>${esc(emotionText(m.emotion))}</span>`:''}</span></button>`;
 }).join('');
 if(keepFocus){const again=[...$('#recentList').querySelectorAll('button[data-focus]')].find(b=>b.dataset.focus===keepFocus);if(again&&document.activeElement!==again)again.focus({preventScroll:true})}
}
let archiveOpener=null,archiveByDisplay=false;
function paintInlineBookDisplay(mode){
 const toggle=$('#book-display-inline');
 toggle?.querySelectorAll('[data-book-display]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.bookDisplay===mode)));
}
function closeArchive(){if(archiveByDisplay){
 archiveByDisplay=false;
 paintInlineBookDisplay('book');
 try{localStorage.setItem('lt41.bookDisplay','book')}catch{}
 try{parent.postMessage({type:globalThis.LT41_MSG.prefs,patch:{bookDisplay:'book'}},location.origin)}catch{}
 }
const panel=$('#archivePanel');if(panel.classList.contains('open'))closeBookHistory(panel.id);panel.classList.remove('open');panel.inert=true;
window.__BOOK_USABILITY__?.clearToc?.();
const opener=archiveOpener;archiveOpener=null;
if(opener?.isConnected)requestAnimationFrame(()=>opener.focus({preventScroll:true}))}function openArchive(){archiveOpener=document.activeElement;renderArchive();const panel=$('#archivePanel');if(!panel.classList.contains('open'))recordBookOpen(panel.id);
// #1757: 이어진 순간 창과 같은 경로로 연 단추를 알려 주면 닫을 때 그 단추로 초점이 돌아온다.
document.dispatchEvent(new CustomEvent('lt:view-overlay-opening',{detail:{overlay:panel,opener:archiveOpener}}));
panel.inert=false;panel.classList.add('open');window.__BOOK_USABILITY__?.renderToc?.();
// 목차 아래의 닫기 단추에 초점을 주더라도 낮은 화면에서 목차 첫머리를 가리지 않는다.
const card=panel.querySelector('.overview-card');if(card)card.scrollTop=0;
 const close=$('#archiveClose');
 const focusArchive=()=>{
  if(panel.contains(document.activeElement))return true;
  close?.focus({preventScroll:true});
  return panel.contains(document.activeElement);
 };
 if(!focusArchive()){
  let tries=0;
  const focusTimer=setInterval(()=>{
   if(!panel.classList.contains('open')||tries++>30||focusArchive())clearInterval(focusTimer);
  },100);
 }
}
$('#book-display-inline')?.addEventListener('click',e=>{
 const choice=e.target.closest('[data-book-display]')?.dataset.bookDisplay;
 if(!choice)return;
 paintInlineBookDisplay(choice);
 if(choice==='list'){archiveByDisplay=true;openArchive()}
 else if($('#archivePanel').classList.contains('open'))closeArchive();
});$('#archiveClose').onclick=closeArchive;
// #1757: Esc는 초점이 판 밖에 있어도 닫힌다. 다른 창이 열려 있으면 그 창을 방해하지 않는다.
bookScope.on(document, 'keydown',e=>{if(e.key!=='Escape'||!$('#archivePanel').classList.contains('open'))return;e.preventDefault();e.stopPropagation();const opener=archiveOpener;closeArchive();if(opener?.isConnected)setTimeout(()=>opener.focus({preventScroll:true}),0)});
bookScope.on(document, 'click',e=>{const p=$('#archivePanel');if(!p.classList.contains('open')||p.contains(e.target)||e.target.closest('#bookDisplayList'))return;closeArchive()});
$('#archivePanel').addEventListener('click',e=>{const b=e.target.closest('[data-jump]');if(!b){if(e.target===$('#archivePanel'))closeArchive();return;}const target=+b.dataset.jump,focus=b.dataset.focus||(momentAtPos(target)?.id||'');bookHistoryTransferring=true;try{closeArchive();completeBookJump(focus,target)}finally{bookHistoryTransferring=false}goTo(target,focus)});$('#detailIndexBtn').onclick=()=>{bookHistoryTransferring=true;try{setBookOpen($('#detail'),false);history.replaceState({...history.state,ltBookOverlay:'archivePanel'},'',location.href);openArchive()}finally{bookHistoryTransferring=false}};
/* Branch chooser */
/* 갈림길 고르는 창 — 맨 위 창 하나만 닫고, 초점은 연 책갈피로 돌려 준다. */
let branchOpener=null,branchTargets=[],branchCurrentId='',branchExpanded=false,branchQuery='';
function branchPathCount(id){const seen=new Set();const walk=x=>{for(const e of LTDEMO.edges){if(e.kind==='parent'&&e.from===x&&!seen.has(e.to)){seen.add(e.to);walk(e.to)}}};walk(id);return seen.size}
// #1060: ytimg 주소는 정본(youtube-id.mjs)에 크기 옵션만 넘겨 만든다(책 모델·media-preview와 같은 값).
function branchThumb(m){
 const fallback=globalThis.LTThumbFallback;
 const candidates=fallback?.thumbnailCandidates?.(m,{autoLoad:true})||[];
 const src=candidates[0]||m.image||'';
 if(src){const attrs=fallback?.thumbFallbackAttrs?.(m,{candidates:candidates.length?candidates:[src],mode:'thumb-slot'})||'';
  return `<img src="${esc(src)}"${attrs} referrerpolicy="no-referrer" alt="" loading="lazy">`;}
 return '?';
}
function branchCardMarkup(m){const tone=window.LT59Model?LT59Model.emotionTone(m.emotion):1;const main=m.id===branchCurrentId;const cnt=branchPathCount(m.id);const countLine=cnt?`<span class="branch-count">${bt('book.branchMomentCount','순간 {count}개가 이어짐',{count:cnt})}</span>`:'';return `<button class="choice${main?' current-path':''}" data-branch-target="${posOfMoment(m.id)}" data-focus="${esc(m.id)}"><span class="branch-thumb" aria-hidden="true">${branchThumb(m)}</span><span class="branch-info"><span class="branch-kind">${main?bt('book.branchCurrentPath','현재 경로 계속'):bt('book.branchOtherPath','다른 경로')}</span><b>${esc(titleMainOf(m))}</b><span class="branch-meta"><span class="emotion-dot" data-tone="${tone}" aria-hidden="true"></span>${esc(emotionText(m.emotion)||bt('book.recordWord','기록'))} · ${esc(dateOf(m.date))}</span>${countLine}</span></button>`}
function renderBranchChoices(){const box=$('#branchChoices');const q=branchQuery.trim().toLowerCase();const shown=q?branchTargets.filter(m=>titleMainOf(m).toLowerCase().includes(q)):branchTargets;const list=branchExpanded||q?shown:shown.slice(0,6);box.innerHTML=list.length?list.map(branchCardMarkup).join(''):`<p class="branch-empty">${bt('book.branchEmpty','제목이 일치하는 길이 없어요.')}</p>`;const more=$('#branchMore');if(more){more.hidden=!(shown.length>6&&!q);more.textContent=bt('book.branchMoreCount','더 보기 · {count}개',{count:shown.length-6})}}
function openBranch(){const s=currentSpread();if(!s.branch)return;const source=LTDEMO.moments.find(m=>m.id===s.branch.source);if(!source)return;const raw=LTDEMO.edges.filter(e=>e.kind==='parent'&&e.from===source.id).map(e=>LTDEMO.moments.find(m=>m.id===e.to)).filter(Boolean);if(!raw.length)return;branchTargets=[raw[0],...raw.slice(1).sort((a,b)=>String(a.date||'').localeCompare(String(b.date||'')))];branchCurrentId=raw[0].id;branchOpener=document.activeElement;branchExpanded=false;branchQuery='';$('#branchSearch').value='';$('#branchTitle').textContent=bt('book.branchTitle','{title}에서 이어진 길 {count}개',{title:titleMainOf(source),count:branchTargets.length});$('#branchSearchWrap').hidden=branchTargets.length<7;renderBranchChoices();setBookOpen($('#branchModal'),true);if(document.documentElement.dataset.ltA11y!=='on')$('#branchClose').focus()}
function closeBranch(){if(!$('#branchModal').classList.contains('open'))return;setBookOpen($('#branchModal'),false);const opener=branchOpener;branchOpener=null;if(opener&&opener.isConnected)opener.focus();else $('#branchTab').focus()}
$('#branchTab').setAttribute('aria-haspopup','dialog');
$('#branchTab').onclick=openBranch;
$('#branchClose').onclick=closeBranch;
$('#branchModal').addEventListener('click',e=>{if(e.target===$('#branchModal'))closeBranch()});
$('#branchSearch').addEventListener('input',e=>{branchQuery=e.target.value;renderBranchChoices()});
$('#branchMore').onclick=()=>{branchExpanded=true;renderBranchChoices();$('#branchChoices').scrollTop=0};
$('#branchChoices').onclick=e=>{if(e.target.closest('#branchMore'))return;const b=e.target.closest('[data-branch-target]');if(!b)return;const t=+b.dataset.branchTarget;bookHistoryTransferring=true;try{closeBranch();completeBookJump(b.dataset.focus,t)}finally{bookHistoryTransferring=false}goTo(t,b.dataset.focus)};
bookScope.on(document, 'keydown',e=>{
 if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('.lt-lightbox,#playback.open,#archivePanel.open'))return;
 const current=topBookDialog();
 if(current?.id!=='branchModal'&&current?.id!=='viewer')return;
 e.preventDefault();e.stopPropagation();
 if(current.id==='branchModal')closeBranch();else setBookOpen(current,false);
},true);
$('#lensBtn').onclick=()=>{lensOn=!lensOn;$('#lensBtn').classList.toggle('active',lensOn);if(!lensOn)hideLens()};
/* #642: 전체 화면 단추로도 resize 가 일어난다. 그때 renderSpread 가 장을 처음부터 다시 그려
   재생 중이던 iframe 을 지우므로 재생이 끊기고 썸네일로 되돌아갔다. 그래서 ① 전체 화면 중
   (document.fullscreenElement)과 fullscreenchange 직후의 resize 는 장을 다시 그리지 않고
   ② 책 안에서 재생 중(그 자리 iframe · 재생 중 video)일 때도 창 크기가 바뀌어도
   배치 속성(applyViewAttr)만 바꾼다. 재생하지 않는 상태에서는 창 크기에 맞춰 다시
   배치된다(기존 동작). 휴대폰 세로↔가로 돌리기도 같은 resize 경로다. */
let fullscreenGuardUntil=0,fullscreenRecheck=0;
bookScope.on(document, 'fullscreenchange',()=>{fullscreenGuardUntil=Date.now()+800;clearTimeout(fullscreenRecheck);fullscreenRecheck=setTimeout(()=>{fullscreenGuardUntil=0;if(machineState==='IDLE'&&!document.fullscreenElement&&!playingInBook())renderSpread(current,null,false)},850)});
const playingInBook=()=>book.querySelector('.yt-frame,.lt-yt-frame')||[...book.querySelectorAll('video.lt-user-video')].some(v=>!v.paused);
bookScope.on(window, 'resize',()=>{if(mobileDoubleActive)spreadOrientationNotice(innerWidth<innerHeight);applyViewAttr();if(machineState!=='IDLE')return;if(document.fullscreenElement||Date.now()<fullscreenGuardUntil||playingInBook())return;renderSpread(current,null,false);setTimeout(syncLensClone,70)});
/* #393 4: 한 장/두 장 보기 단추 — 고른 값은 기억되고, 지금 보던 순간은 그대로 둔다. 첫 그림 전에 속성부터 정한다. */
applyViewAttr();
$('#singleViewBtn').onclick=()=>setViewChoice('single');
$('#doubleViewBtn').onclick=()=>setViewChoice('double');
renderSpread(posOfMoment(LTDEMO.get()),LTDEMO.get(),true);setTimeout(syncLensClone,120);
// #627: 꼬리표 칩 규칙(tag-line.mjs)이 클래식 스크립트 뒤에 도착한다 — 페이지를 한 번 다시 그려 칩을 붙인다.
bookScope.on(window, 'lt41-tagline-ready',()=>{if(machineState==='IDLE'&&!document.fullscreenElement)renderSpread(current,null,false)});
window.__TRACK59__={playbackMoments:()=>allMoments(),getState:()=>({current,machineState,lensOn,recent:[...recent],detail:$('#detail').classList.contains('open'),viewer:$('#viewer').classList.contains('open'),archive:$('#archivePanel').classList.contains('open'),branch:$('#branchModal').classList.contains('open'),page:current,total:pageTotal(),pageIds:pageSteps().map(x=>x.id),shape:narrow()?'phone':'wide',mobile:single(),view:single()?'single':'double',queued:!!queuedTurn,finalizeRenderMs:Math.round(lastFinalizeRenderMs*10)/10}),turnNext:()=>autoTurn('next'),turnPrev:()=>autoTurn('prev'),jump:(i,id)=>renderSpread(i,id,false),jumpToMoment:id=>renderSpread(posOfMoment(id),id,false),pageSteps,pageCount,posOfMoment,momentAtPos,currentSpread,spreadOfPos,setView:setViewChoice,showDetail,openArchive,openBranch,closeBranch,meta:metadataFor,normalizeHttpUrl,youtubeId,rejudgeOverflow:()=>markOverflowPages()};
/* #1001 (3): 같은 트리 안 순간 변경(고치기·삭제·이전 순간 바꾸기·연결·해제)은 셸이 모델만 갱신하고
   lt41-moments-saved로 알린다 — 화면을 다시 띄우지 않고 지금 펼침면·고른 순간·열린 상세·스크롤을 그대로 다시 그린다.
   boardSync·editTree(#997)와 같은 방식: 알림을 받아 화면이 자기 상태를 다시 그린다. 재적재 0.
   #2286: 담기·저장·꼬리표·이름 신호는 공용 저장소(LT41MomentStore)의 한 구독으로 받는다. 셸 원본에서
   사영을 새로 만들고(기존 새로고침 계약 유지), 최근본·펼침면을 그 값으로 다시 계산한다. 트리 자체가
   바뀐 신호(treesSaved·treesRenamed)는 공용 저장소 한 신호로 합쳐지므로 낡은 트리 사본을 그대로 두지 않는다. */
function rebuildBookFromStore(change){
 if(!globalThis.LT41MomentStore?.snapshot?.())return;
 if(typeof LTDEMO.refresh!=='function'||!LTDEMO.refresh())return;
 syncBookAddSpace();
 /* #2248: 새로 담은 순간은 착륙 여부와 상관없이 '최근 본' 목록 맨 뒤에 올려 책 목록에 바로 보이게 한다. */
 for(const m of LTDEMO.moments)if(!knownMomentIds.has(m.id)){knownMomentIds.add(m.id);recent=recent.filter(id=>id!==m.id);recent.push(m.id)}
 recent=recent.slice(-5);
 LTDEMO.refreshLibrary?.();
 const fm=LTDEMO.moments.find(m=>m.first)||LTDEMO.moments[0]||null;
 const next=fm?bookSpreads(LTDEMO.moments):[];
 SPREADS.length=0;for(const sp of next)SPREADS.push(sp);spreadsVersion++;
 let sel=LTDEMO.get();
 if(!LTDEMO.moments.some(m=>m.id===sel)){sel=change?.event?.momentId||change?.event?.data?.momentId||globalThis.LT41MomentStore?.snapshot?.()?.momentId||fm?.id||'';if(sel)LTDEMO.select(sel);}
 if(machineState!=='IDLE')return;
 // 책의 실제 상세 판은 book-extra.js가 오른쪽 페이지(.page-detail)나 옆 패널(#detailSide)에 배치한다(#detail은 닫힘).
 const detailWasOpen=!!selectedMomentId&&(!!document.querySelector('.page-detail')||($('#detailSide')&&!$('#detailSide').hidden));
 renderSpread(current,null,false);
 if(sel)document.querySelector(`[data-moment="${sel}"]`)?.classList.add('focused');
 if(detailWasOpen){if(LTDEMO.moments.some(m=>m.id===selectedMomentId))showDetail(selectedMomentId);else{const side=$('#detailSide');if(side)side.hidden=true;}}
}
globalThis.LT41MomentStore?.subscribe?.(rebuildBookFromStore);

