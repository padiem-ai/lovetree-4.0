import { normalizeTreeOpenView } from '../tree-open-view.mjs';
import { MSG } from '../frame-messages.mjs';
import { inboxCountLabel } from '../inbox-model.mjs';
import { quickTreeName } from '../quick-add.mjs';
import { t } from '../i18n/index.mjs';
import { blueprintToCsv, blueprintToJson, blueprintFileName, blueprintMoments, exportBlueprintAvailable } from '../export-blueprint.mjs';
// #2251 4·5단계 C·D 시험판: 결산 영상·그래픽 입구(스위치 ?try=recap-trial, 기본 꺼짐).
import { openRecapStudio, recapEntryAvailable } from '../recap-studio.mjs';
import { playlistExportAvailable } from '../playlist-export.mjs';
// createTreeMenu — shell.mjs에서 코드 위치만 옮긴 모듈(#886 PR 2). 동작은 그대로다.
export function createTreeMenu(deps){
const { $, document, window, location, treePopover, treeTrigger, thumbnailCandidates, coverFallbackAttrs, coverModeOf, normalizeCoverDesign, displayTreeTitle, cleanupAvailable, writeLocation, renderAccount, flowNavigation, choose, show, openEditor, openLoginStart } = deps;
const escHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// #2879: 모든 트리 고르기 칸의 이름 한 벌 — 기본 이름 inbox만 번역어('모아둔 순간')를 쓰고, 바꾼 이름(BTS)은 그대로 쓴다.
const treeLabel=(tree,fallback=t('shell.tree'))=>displayTreeTitle(quickTreeName(tree,fallback));
function treeMomentThumb(m){return thumbnailCandidates(m,{autoLoad:true})[0]||''}
function treeCoverMarkup(tree){
 // #380 5번: 드롭다운 표지도 같은 판정(coverModeOf)을 따른다 — 디자인을 고른 트리는 사진 대신 디자인 보지를 보여 준다.
 const mode=coverModeOf(tree);
 if(mode==='design'){
  const design=normalizeCoverDesign(tree?.coverDesign);
  if(design)return `<span class="tree-cover" data-cover-design="${escHTML(design)}" aria-hidden="true"></span>`;
 }
 const moments=Array.isArray(tree?.moments)?[...tree.moments].sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||''))):[];
 const cover=mode!=='design'&&tree?.coverMomentId?moments.find(m=>m.id===tree.coverMomentId):null;
 const chosen=cover||moments[0]||null;
 const thumb=chosen?treeMomentThumb(chosen):'';
 const initial=escHTML(Array.from(treeLabel(tree,'트리'))[0]||'트');
 const fallback=chosen?coverFallbackAttrs(chosen):'';
 return `<span class="tree-cover" aria-hidden="true">${thumb?`<img src="${escHTML(thumb)}"${fallback} alt="" loading="lazy" referrerpolicy="no-referrer">`:''}<span class="tree-cover-letter">${initial}</span></span>`;
}
function renderTreeMenu(){
 if(!treePopover)return;
 const trees=Array.isArray(deps.model?.trees)?[...deps.model.trees]:[];
 const ordered=trees.sort((a,b)=>Number(b?.inbox===true)-Number(a?.inbox===true));
 // #1028·#1079: 모든 폭에서 목록 칸을 감싸고, 트리가 8개 이상이면 이름 거르는 칸을 맨 위에 둔다.
 const currentId=window.LT41?.tree?.id||'';
 const rows=ordered.map(tree=>{
  const active=tree.id===currentId;
  // #2234: 숫자 말투는 모두 'N개'로 같게 쓴다.
  const count=`${tree.moments?.length||0}개`;
  const treeName=treeLabel(tree);
  return `<button type="button" role="menuitemradio" class="tree-item" data-tree-id="${escHTML(tree.id)}" aria-checked="${active}">${treeCoverMarkup(tree)}<span class="tree-name">${escHTML(treeName)}</span><span class="tree-count">${count}</span>${active?'<span class="tree-check" aria-hidden="true">✓</span>':''}</button>`;
 }).join('');
 // #380 5번: '정리하기' 입구는 여기 한 곳(지금 트리가 모아둔 순간일 때 '모아둔 순간 N' 바로 아래)뿐이다.
 const currentTree=window.LT41?.tree||null;
 const cleanupRow=cleanupAvailable({source:deps.source,owned:!!deps.member?.snapshot().owned,tree:currentTree})&&deps.member?.snapshot().writable
  ? `<button type="button" role="menuitem" class="tree-item tree-cleanup" data-tree-action="cleanup"><span class="tree-name">${inboxCountLabel(currentTree?.moments?.length||0)}개 정리하기</span></button>` : '';
 // #627 PR B: 기존 '정리' 옆에 두는 꼬리표 정리 입구(내 기록·쓸 수 있을 때만).
 const tagsRow=deps.source==='server'&&deps.member?.snapshot().owned&&deps.member.snapshot().writable
  ? '<button type="button" role="menuitem" class="tree-item tree-tags" data-tree-action="tags"><span class="tree-name">태그 정리</span></button>' : '';
 const manage=deps.source==='server'&&window.LT41&&deps.member?.snapshot().owned&&deps.member.snapshot().writable;
 // #394: 트리 드롭다운 맨 아래 "내 순간 전체 보기"(#380의 "내 트리 전체 보기" 자리 옆). 내 기록(서버)에서만 보인다.
 const momentsEntry=deps.source==='server'&&window.LT41?'<button type="button" role="menuitem" data-tree-action="moments">내 순간 전체 보기</button>':'';
 // #380 2번: 맨 아래 "내 트리 전체 보기" — 지금의 책장 화면(모든 트리의 책장)을 연다. 로그인 상태에서만 보인다.
 const shelfEntry=deps.member?.snapshot().owned?'<button type="button" role="menuitem" data-tree-action="shelf">서재 전체 보기</button>':'';
 // 261119 대표 결정: 목록 아래 메뉴 순서는 ＋ 새 트리 → 이 트리 관리 → 이 트리 공유 → 꼬리표 정리.
 // '모아둔 순간 N개 정리하기'는 #380 5번대로 목록 바로 아래(맨 앞)에 둔다.
 const searchBox=ordered.length>=8?'<div class="tree-search" role="none"><input type="search" data-tree-search placeholder="트리 찾기" aria-label="트리 찾기" autocomplete="off" /></div>':'';
 // #2234: '＋ 새 트리'는 목록 맨 끝 줄 — 점선 썸네일 자리에 ＋를 둔다.
 const newRow='<button type="button" role="menuitem" class="tree-item tree-new" data-tree-action="new"><span class="tree-cover tree-cover-new" aria-hidden="true">＋</span><span class="tree-name">새 트리</span></button>';
 const list=`${searchBox}<div class="tree-list" role="none">${rows}${newRow}</div>`;
 // #2234: 아래는 작은 회색 제목 '<트리 이름>에서' + 아이콘 4칸(2×2), 맨 아래 모두 보기 한 줄. 말은 #2236과 같다.
 // 순간 정리는 정리할 순간이 0이면 숫자를 빼고, 경고색은 쓰지 않는다.
 const treeName=escHTML(treeLabel(currentTree,'이 트리'));
 const cleanCount=currentTree?.moments?.length||0;
 const actions='<div class="tree-actions" role="group" aria-label="'+treeName+'에서">'
  +'<button type="button" role="menuitem" data-tree-action="manage"><span class="tree-action-icon" aria-hidden="true">✎</span>이름·표지 바꾸기</button>'
  +'<button type="button" role="menuitem" data-tree-action="share"><span class="tree-action-icon" aria-hidden="true">↗</span>공유하기</button>'
  +'<button type="button" role="menuitem" data-tree-action="tags"><span class="tree-action-icon" aria-hidden="true">#</span>태그 정리</button>'
  +'<button type="button" role="menuitem" data-tree-action="cleanup"><span class="tree-action-icon" aria-hidden="true">✦</span>순간 정리'+(cleanCount>0?' ('+cleanCount+')':'')+'</button>'
  +'</div>';
 // #2501: AI 도우미 입구 — 내 트리(쓰기 가능)에서만. 도우미 판을 열고 그 제안 단추에 초점을 둔다(요청은 사용자가 단추를 눌러야 시작한다).
 const assistLinks=deps.source==='server'&&deps.member?.snapshot().owned&&deps.member.snapshot().writable&&currentTree
  ? '<div class="tree-assist-links" role="group" aria-label="'+escHTML(t('assist.title'))+'"><button type="button" role="menuitem" data-tree-action="assist-tidy"><span aria-hidden="true">✦</span> '+escHTML(t('assist.entry.tidy'))+'</button><span class="tree-views-sep" aria-hidden="true">·</span><button type="button" role="menuitem" data-tree-action="assist-intro"><span aria-hidden="true">✦</span> '+escHTML(t('assist.entry.intro'))+'</button></div>' : '';
 const viewsLinks='<div class="tree-views-links" role="group" aria-label="모두 보기"><button type="button" role="menuitem" data-tree-action="shelf">서재</button><span class="tree-views-sep" aria-hidden="true">·</span><button type="button" role="menuitem" data-tree-action="moments">내 모든 순간</button></div>';
 // #2251 1단계: 편집 설계도 내보내기 — 내 트리(서버 기록·쓰기 가능)에서만. 브라우저에서 파일 생성(영상·썸네일 없음).
 const exportLinks=exportBlueprintAvailable({source:deps.source,owned:deps.member?.snapshot().owned,writable:deps.member?.snapshot().writable,tree:currentTree})
  ? '<div class="tree-export-links" role="group" aria-label="편집 설계도 내보내기"><button type="button" role="menuitem" data-tree-action="export-csv">편집 설계도 CSV</button><span class="tree-views-sep" aria-hidden="true">·</span><button type="button" role="menuitem" data-tree-action="export-json">편집 설계도 JSON</button></div>' : '';
 // #2251 4·5단계 C·D 시험판: 내 트리(서버 기록·쓰기 가능) + 시험 스위치가 켜졌을 때만. 꺼져 있으면 이 줄 자체가 없다.
 const recapLinks=recapEntryAvailable({source:deps.source,owned:deps.member?.snapshot().owned,writable:deps.member?.snapshot().writable,tree:currentTree,win:window})
  ? '<div class="tree-export-links recap-links" role="group" aria-label="'+escHTML(t('recap.groupAria'))+'"><button type="button" role="menuitem" data-tree-action="recap-video">'+escHTML(t('recap.entryVideo'))+'</button><span class="tree-views-sep" aria-hidden="true">·</span><button type="button" role="menuitem" data-tree-action="recap-graphic">'+escHTML(t('recap.entryGraphic'))+'</button><span class="recap-trial-badge">'+escHTML(t('recap.trialBadge'))+'</span></div>' : '';
 // #2251 3단계 B: 내 트리를 내 유튜브 재생목록으로 보내기 — 스위치가 켜졌고 내 트리(서버 기록·쓰기 가능)일 때만 입구를 연다.
 const playlistExportLink=playlistExportAvailable({source:deps.source,owned:deps.member?.snapshot().owned,writable:deps.member?.snapshot().writable,tree:currentTree,enabled:deps.playlistExportEnabled===true})
  ? '<div class="tree-export-links" role="group" aria-label="'+escHTML(t('ytExport.menu'))+'"><button type="button" role="menuitem" data-tree-action="playlist-export">'+escHTML(t('ytExport.menu'))+'</button></div>' : '';
  treePopover.innerHTML = '<div class="lt-tree-picker-heading"><strong>&#53944;&#47532;&#32;&#44256;&#47476;&#44592;</strong><button type="button" data-tree-close aria-label="&#53944;&#47532;&#32;&#47785;&#47197;&#32;&#45803;&#44592;">&times;</button></div>' + list + `<div class="tree-foot" role="none"><p class="tree-foot-heading">${treeName}에서</p>${actions}${assistLinks}${exportLinks}${playlistExportLink}${recapLinks}${viewsLinks}</div>`;
 treePopover.querySelector('[data-tree-close]')?.addEventListener('click',()=>closeTreeMenu(true));
 const search=treePopover.querySelector('[data-tree-search]');
 search?.addEventListener('input',()=>{
  const q=search.value.trim().toLowerCase();
  treePopover.querySelectorAll('[data-tree-id]').forEach(b=>{ const name=b.querySelector('.tree-name')?.textContent||''; b.hidden=!!q && !name.toLowerCase().includes(q); });
  const active=treePopover.querySelector('[data-tree-id][aria-checked="true"]');
  if(active&&!active.hidden)scrollTreeItemIntoView(active);
 });
  // 트리를 누르면 그 트리로 이동한다: #2134 — 서재·트리·책·보드·지도를 보던 중에는 같은 화면을 그대로 두고
  // 트리만 바꾼다(책이면 새 트리의 책을 첫 장에서 연다 — choose가 뿌리 순간을 고른다). 그 밖(첫 화면 등)에서는
  // 그 트리가 정한 열 화면(#1367)을 연다. 주소도 따라오게 남긴다.
  const OPEN_FILES={tree:'track61-tree.html',board:'track58-pinboard.html',book:'track59-sketchbook.html',network:'track56-network.html',shelf:'track32-bookshelf.html'};
  treePopover.querySelectorAll('[data-tree-id]').forEach(b=>b.onclick=()=>{
    const id=b.dataset.treeId;
    if(!id || deps.source!=='server' || !deps.member?.snapshot().owned || !deps.member?.snapshot().writable)return;
    const tree=deps.model?.trees?.find(t=>t.id===id);
    if(!tree)return;
    closeTreeMenu();
    if(id===window.LT41?.tree?.id)return;
    choose(id,'',true);
    const stay=Object.values(OPEN_FILES).includes(deps.current)?deps.current:'';
    show(stay||OPEN_FILES[normalizeTreeOpenView(tree.openView)],false,id);
    flowNavigation();
    writeLocation();
    focusChoiceOnReady();
  });
 treePopover.querySelector('[data-tree-action="new"]')?.addEventListener('click',()=>{closeTreeMenu();if(deps.member?.snapshot().writable)openEditor('new');else openLoginStart('new-tree');});
 treePopover.querySelector('[data-tree-action="cleanup"]')?.addEventListener('click',()=>{closeTreeMenu();deps.shellCleanup.open({});});
 // #627 PR B: 기존 '정리' 옆의 두 번째 입구 — 꼬리표 정리(이름 바꾸기·합치기·제안).
 treePopover.querySelector('[data-tree-action="tags"]')?.addEventListener('click',()=>{closeTreeMenu();deps.shellTagManager.open();});
 treePopover.querySelector('[data-tree-action="manage"]')?.addEventListener('click',()=>{deps.shellPanels.openTreeManager();closeTreeMenu();});
 for(const [action,feature] of [['assist-tidy','tree_tidy'],['assist-intro','intro']])treePopover.querySelector('[data-tree-action="'+action+'"]')?.addEventListener('click',()=>{closeTreeMenu();window.dispatchEvent(new CustomEvent('lt41-assist-open',{detail:{feature,from:document.getElementById('record-menu')}}));});
 treePopover.querySelector('[data-tree-action="share"]')?.addEventListener('click',()=>{closeTreeMenu();$('share-menu').click();});
 // #394: 첫 화면 순간 목록을 지금 트리가 골라진 상태로 연다. 화면을 다시 불러오므로 요청을 전역 플래그로 남긴다.
 treePopover.querySelector('[data-tree-action="moments"]')?.addEventListener('click',()=>{closeTreeMenu();window.LT41_MOMENTS_OPEN={treeId:window.LT41?.tree?.id||''};show('src064-orbit.html');});
 // #380 2번: 드롭다운 맨 아래 "내 트리 전체 보기" → 책장 화면. 로그인 상태에서만 이 버튼이 그려진다.
 treePopover.querySelector('[data-tree-action="shelf"]')?.addEventListener('click',()=>{closeTreeMenu();show('track32-bookshelf.html');});
 // #2251 1단계: 편집 설계도 파일 내려받기 — 브라우저에서 Blob으로 만들고, 순간이 없으면 안내만 남긴다(파일 없음).
 function downloadBlueprint(format){
   const tree=window.LT41?.tree||null;
   if(!exportBlueprintAvailable({source:deps.source,owned:deps.member?.snapshot().owned,writable:deps.member?.snapshot().writable,tree})){deps.notify?.('내 기록에서만 편집 설계도를 내보낼 수 있어요.');return;}
   if(!blueprintMoments(tree).length){deps.notify?.('내보낼 순간이 아직 없어요.');return;}
   const text=format==='json'?blueprintToJson(tree):blueprintToCsv(tree);
   const type=format==='json'?'application/json;charset=utf-8':'text/csv;charset=utf-8';
   const url=URL.createObjectURL(new Blob([text],{type}));
   const a=document.createElement('a');
   a.href=url;a.download=blueprintFileName(tree,format);
   document.body.appendChild(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),0);
   deps.notify?.('편집 설계도를 내려받았어요.');
 }
 treePopover.querySelector('[data-tree-action="export-csv"]')?.addEventListener('click',()=>{closeTreeMenu();downloadBlueprint('csv');});
 treePopover.querySelector('[data-tree-action="export-json"]')?.addEventListener('click',()=>{closeTreeMenu();downloadBlueprint('json');});
 // #2251 4·5단계 C·D 시험판: 결산 영상·그래픽 창을 연다(스위치가 꺼져 있으면 단추가 없다).
 treePopover.querySelector('[data-tree-action="recap-video"]')?.addEventListener('click',()=>{closeTreeMenu();openRecapStudio({mode:'video',win:window});});
 treePopover.querySelector('[data-tree-action="recap-graphic"]')?.addEventListener('click',()=>{closeTreeMenu();openRecapStudio({mode:'graphic',win:window});});
 // #2251 3단계 B: 재생목록 보내기 창 — 로그인 확인은 창 안에서 한다(스위치 꺼짐이면 단추 자체가 없다).
 treePopover.querySelector('[data-tree-action="playlist-export"]')?.addEventListener('click',()=>{closeTreeMenu();deps.openPlaylistExport?.();});
}
// #1028: 목록 칸만 스크롤해 고른 줄이 보이게 한다(페이지 전체 스크롤은 건드리지 않는다).
function scrollTreeItemIntoView(item){
 const list=item.closest('.tree-list');if(!list||list.scrollHeight<=list.clientHeight)return;
 const a=item.getBoundingClientRect(),box=list.getBoundingClientRect();
 if(a.bottom>box.bottom)list.scrollTop+=a.bottom-box.bottom+4;
 else if(a.top<box.top)list.scrollTop-=box.top-a.top+4;
}
let activeFrame=null;
function activeViewFrame(){
 return ['view','view-next'].map(id=>document.getElementById(id)).find(f=>f?.contentWindow && !f.hidden && f.getClientRects().length>0) || document.getElementById('view');
}
function tellFrame(open, focus=false){
 const frame=activeFrame;
 if(!frame?.contentWindow)return;
 // #1582: 메뉴와 열림 표시를 같은 호출에서 바꾼다. 상태 메시지가 뒤늦게 도착해 둘이 어긋나지 않게 한다.
 try{
  const choice=frame.contentDocument?.querySelector('button.lt-toolbar-tree-choice');
  if(choice){
   choice.setAttribute('aria-expanded',String(open));
   if(focus)choice.focus();
   return;
  }
 }catch{}
 // 문서 또는 단추를 아직 읽을 수 없는 경우에만 기존 메시지 경로를 쓴다.
 frame.contentWindow.postMessage({type:MSG.toolbarTreePickerState,open,focus},location.origin);
}
function focusChoiceOnReady(){
 const frame=activeViewFrame();
 frame?.addEventListener('load',()=>{frame.contentWindow?.postMessage({type:MSG.toolbarTreePickerState,open:false,focus:true},location.origin);},{once:true});
}
function openTreeMenu(via='keyboard',rect=null,frame=null){
 if(!treePopover || deps.source!=='server' || !deps.member?.snapshot().owned || !deps.member?.snapshot().writable)return;
 activeFrame=frame||activeViewFrame();
 // Bind the currently visible frame after every swap, before a click can reach its controls.
 bindFrame(activeFrame);
 renderTreeMenu();
 treePopover.dataset.ltOpenedBy=via;
 treePopover.hidden=false;
 treePopover.setAttribute('role','dialog');
 treePopover.setAttribute('aria-label','\uD2B8\uB9AC \uACE0\uB974\uAE30');
 treePopover.classList.add('lt-toolbar-picker');
 treePopover.style.setProperty('--lt-picker-left',Math.round(rect?.left||24)+'px');
 treePopover.style.setProperty('--lt-picker-top',Math.round((rect?.bottom||60)+6)+'px');
 tellFrame(true);
 const active=treePopover.querySelector('[data-tree-id][aria-checked="true"]');
 (active||treePopover.querySelector('[data-tree-close]'))?.focus({preventScroll:true});
 if(active)scrollTreeItemIntoView(active);
}
function closeTreeMenu(focus=false){
 if(!treePopover || treePopover.hidden)return;
 treePopover.hidden=true;
 tellFrame(false,focus);
 activeFrame=null;
}
 function receiveTreePicker(source,data){
  const frame=activeViewFrame();
  if(!frame || source!==frame.contentWindow || frame.hidden || frame.inert || !treePopover || deps.source!=='server' || !deps.member?.snapshot().owned || !deps.member?.snapshot().writable || !window.LT41?.tree)return;
  if(source?.frameElement!==frame)return;
  if(!['track32-bookshelf.html','track59-sketchbook.html','track58-pinboard.html','track56-network.html','track61-tree.html'].includes(deps.current))return;
  if(!data || typeof data!=='object' || Array.isArray(data) || data.type!==MSG.toolbarTreePicker)return;
  const r=data.rect;
  if(!r || typeof r!=='object' || Array.isArray(r) || ![r.left,r.top,r.right,r.bottom].every(Number.isFinite) || r.right<r.left || r.bottom<r.top)return;
  if(data.via!=='mouse' && data.via!=='keyboard')return;
  if(!treePopover.hidden){closeTreeMenu(true);return;}
  const fr=frame.getBoundingClientRect();
  openTreeMenu(data.via,{left:Math.max(0,Math.min(innerWidth-44,fr.left+r.left)),bottom:fr.top+r.bottom},frame);
 }
 // 같은 출처의 실제 활성 화면에서 누른 입력은 프레임 교대 전에 처리한다.
 window.LT41_OPEN_TREE_PICKER=(source,data)=>receiveTreePicker(source,data);
 window.addEventListener('message',event=>{
  if(event.origin!==location.origin || event.data?.type!==MSG.toolbarTreePicker)return;
  receiveTreePicker(event.source,event.data);
 });
 function syncTreePickerFrame(){
  if(!treePopover||treePopover.hidden)return;
  const frame=activeViewFrame();
  if(!frame||frame===activeFrame)return;
  tellFrame(false);
  activeFrame=frame;
  bindFrame(frame);
  tellFrame(true);
 }
 window.addEventListener('lt41-frame-revealed',syncTreePickerFrame);
if(treePopover)treePopover.addEventListener('keydown',event=>{
 const items=[...treePopover.querySelectorAll('button')].filter(b=>!b.hidden && b.getClientRects().length);
 const at=items.indexOf(document.activeElement);
 if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();const next=event.key==='ArrowDown'?(at+1)%items.length:(at-1+items.length)%items.length;items[next]?.focus();}
 else if(event.key==='Home'){event.preventDefault();items[0]?.focus();}
 else if(event.key==='End'){event.preventDefault();items.at(-1)?.focus();}
 else if(event.key==='Tab' && matchMedia('(max-width:900px)').matches){
  if(event.shiftKey && at===0){event.preventDefault();items.at(-1)?.focus();}
  else if(!event.shiftKey && at===items.length-1){event.preventDefault();items[0]?.focus();}
 }
});
// The closing pointer press must not also activate a control underneath the picker.
// Keep the paired click in its source document, including clicks inside the view iframe.
let pendingOutsideClick=null;
function shellPointerPosition(event){
 const current=event.currentTarget;
 const doc=current?.document||current;
 const frame=doc===document?null:[...document.querySelectorAll('iframe')].find(f=>f.contentDocument===doc);
 const rect=frame?.getBoundingClientRect();
 return {x:event.clientX+(rect?.left||0),y:event.clientY+(rect?.top||0)};
}
function outsidePointerDown(event){
 pendingOutsideClick=null;
 if(!treePopover||treePopover.hidden||treePopover.contains(event.target))return;
 pendingOutsideClick=shellPointerPosition(event);
 event.preventDefault();event.stopImmediatePropagation();
 closeTreeMenu(true);
}
function outsideClick(event){
 const pending=pendingOutsideClick;
 if(pending){
  pendingOutsideClick=null;
  const point=shellPointerPosition(event);
  if(Math.abs(point.x-pending.x)<=8 && Math.abs(point.y-pending.y)<=8){
   event.preventDefault();event.stopImmediatePropagation();return;
  }
 }
 if(!treePopover||treePopover.hidden||treePopover.contains(event.target))return;
 event.preventDefault();event.stopImmediatePropagation();closeTreeMenu(true);
}
function escKey(event){
 if(event.key==='Escape'&&treePopover&&!treePopover.hidden){event.preventDefault();event.stopPropagation();closeTreeMenu(true);}
}
document.addEventListener('pointerdown',outsidePointerDown,true);
document.addEventListener('click',outsideClick,true);
document.addEventListener('keydown',escKey,true);
const boundFrameDocuments=new WeakSet();
function bindFrame(frame){
 try{
  const doc=frame.contentDocument,win=frame.contentWindow;
  if(!doc||!win||boundFrameDocuments.has(doc))return;
  boundFrameDocuments.add(doc);
  // ?? ???? ?? iframe ?? ?? ???? ?? ??? ????.
  win.addEventListener('pointerdown',outsidePointerDown,true);
  win.addEventListener('click',outsideClick,true);
  doc.addEventListener('pointerdown',outsidePointerDown,true);
  doc.addEventListener('click',outsideClick,true);
  doc.addEventListener('keydown',escKey,true);
 }catch{}
}
for(const frame of document.querySelectorAll('iframe')){
 frame.addEventListener('load',()=>bindFrame(frame),true);
 bindFrame(frame);
}
return { escHTML, treeMomentThumb, treeCoverMarkup, renderTreeMenu, scrollTreeItemIntoView, openTreeMenu, closeTreeMenu };
}
