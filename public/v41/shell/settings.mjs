// 설정 창(누를 때 불러오는 모듈) — 부팅 몫(머리줄·계정 메뉴·공개 주소)은 shell/settings-boot.mjs가 맡는다(#1924 59번 3차).
// 이 모듈은 설정 창(#account-settings)을 열 때만 쓰는 부분을 맡고, 부팅 판정 값은 boot 인자로 받는다.
import { MSG } from '../frame-messages.mjs';
import {askAppConfirm} from '../confirm.mjs';
import {uploadsEnabled} from '../private-upload.mjs';
import {mediaUsageText} from '../media-limits.mjs';
import {readViewPreference,writeViewPreference} from './view-preference-cache.mjs';
import {HOME_CARD_MODES,normalizeCountry,normalizeTranslationLang} from '../domain.mjs';
import {TRANSLATION_LANG_PRESETS,createTranslationLangPicker,translationLangLabel} from '../text-translation.mjs';
import {t,getLang,onLangChange,intlLocale} from '../i18n/index.mjs';
import {paintDisplayLangChoices} from '../display-lang-choices.mjs';
import {isVisitMode} from '../visit-mode.mjs';
import {memberPrefs} from '../member-session.mjs';
// #2194: 설정 창의 화면 전용 모양은 창을 열 때 붙인다(main에서 온 델타).
import {lazyPanelStyle} from './lazy-panel.mjs';
export function createSettingsDialog({deps, boot}){
const { $, notify, setTitleDisplay, openLoginStart, links, screenForView, choose, panel, show, frames, frameLoaded, hideFrames, closeAccountMenu, openAccountMenu, renderAccount, updateAccountControls, openAssets, openEditor, sample, backup, clear, startMember, leaveMember, pauseMember, openFallbackShell, writeLocation, load, flowNavigation, closePanels, renderTreeMenu, requestBoardOpen, lastShelfTreeId, shellHeader, shellDialogs,  shareApi, accountApi, myNewsApi, readTheme, writeTheme, normalizeAccentColor, normalizeDateStyle, normalizeStartPlace, normalizeShareView, normalizeHomeMoment,  readPageTurn, writePageTurn, readShelfView, frameMessage, displayTreeTitle, accountPresentation, createFeedbackDialog, createFeedbackBoard, mountUpdates, mountMyNews, readWriteTab, writeWriteTab, clearCachedWorkspace, forgetLoginSubject, createWorkspaceApi, paintThemeControls, applyTheme, toggleTheme, paintBookDisplayControls, setShelfView } = deps;
const { applyAdvanced, readAdvanced, advancedKey, currentDateStyle, currentPageTurn, currentStartPlace, currentNetworkView, currentShareView, currentBoardTheme, applyDateStyleToFrame, applyPageTurnToFrame, applyNetworkViewToFrame, applyBoardThemeToFrame, sendToFrame, mountLists, quickAddTargetMode, quickAddFixedTreeId, QUICK_TARGET_KEY, QUICK_TARGET_TREE_KEY, NETWORK_VIEW_KEY, NETWORK_VIEW_NAMES } = boot;
const $on=(id,fn)=>{const el=$(id);if(el)el.onclick=fn;};
const loadSettingsStyle=lazyPanelStyle($('lt-settings-style-source'));
// #368: 옛 내 기록 창을 여던 입구(읽기 전용 안내·빈 화면)의 공통 행선지. 로그아웃이면 로그인으로 보낸다.
function openAccountData(intent='first'){
 if(!deps.member?.snapshot().owned){openLoginStart(intent);return;}
 void openAccountSettings({section:'data'});
}
// #1977 두 번째 항목: 공통 계정 마지막 정리만 남은 탈퇴의 단추 이름(설정을 다시 열 때·같은 창에서 실패했을 때 같은 이름).
const ACCOUNT_FINAL_BUTTON=()=>t('settings.finalButton');
// 탈퇴 확인 문장 앞뒤 글자(가운데 굵은 글자는 계정 이메일/확인 문구로 바뀐다 — 영어 어순에 맞춰 앞뒤를 나눴다).
function paintDeleteConfirmLead(){
 const input=$('account-confirm');const label=input?.closest?.('label')||input?.parentElement;if(!label)return;
 const nodes=[...label.childNodes];
 const before=nodes.find(n=>n.nodeType===3&&n.textContent.trim());
 const strong=nodes.find(n=>n.nodeType===1&&n.tagName==='STRONG');
 if(before)before.textContent=t('settings.deleteConfirmBefore');
 if(strong){const after=nodes[nodes.indexOf(strong)+1];if(after&&after.nodeType===3)after.textContent=t('settings.deleteConfirmAfter');}
}
async function openAccountSettings({section=''}={}){
 if(isVisitMode())return;
 accountExpected=null;$('account-delete-status').textContent='';
 // #453 C2: 지난번에 뜬 '내 기록을 불러왔어요.' 같은 안내가 창 안에 남지 않는다.
 if($('settings-feedback'))$('settings-feedback').textContent='';
 clearTimeout(backupFeedbackTimer);
 if($('settings-backup-feedback')){$('settings-backup-feedback').hidden=true;$('settings-backup-feedback').textContent='';}
 $('account-confirm').value='';$('account-delete').disabled=true;$('account-delete').textContent=t('settings.deleteRunBtn');$('account-confirm-hint').textContent='';paintDeleteConfirmLead();
 // #1977: 탈퇴가 끝나지 않은 채 다시 로그인한 계정은 회원 기록을 열 수 없다(작업공간 401). 알림의 '이어서 하기'는
 // 계정 탭의 탈퇴만 열어 남은 단계를 끝내게 한다. 다른 탭과 기록을 읽는 칸은 열지 않는다.
 const withdrawalOnly=section==='withdraw';
 // 로그아웃·공유·예시 상태에서는 설정 입구가 없다(기존 규칙). 여기서도 열지 않는다.
 if(!deps.member?.snapshot().owned&&!withdrawalOnly){notify(t('settings.needLoginSettings'));return;}
 const loadingStyle=loadSettingsStyle();
 if(loadingStyle){
  const hash=location.hash;
  try{await loadingStyle;}
  catch{notify(t('settings.styleLoadFailed'));return;}
  if(location.hash!==hash||isVisitMode()||(!withdrawalOnly&&!deps.member?.snapshot().owned))return;
 }
 for(const[t]of SETTINGS_TABS)if(t!=='settings-tab-account'){const tab=$(t);if(tab)tab.hidden=withdrawalOnly;}
 if(!withdrawalOnly){
 paintSettingsProfile();
 fillProfileForm();
 paintDateStyleControls();paintBookDisplayControls();paintSettingsShelfView();paintStartPlaceControls();paintNetworkViewControls();paintShareControls();paintQuickTargetControls();paintCountryControls();paintTranslationLang();paintDisplayLang();
 void mountLists().then(refresh=>{
  if($('account-settings').open&&deps.member?.snapshot().owned)for(const update of refresh)void update();
 }).catch(()=>{
  if($('account-settings').open)notify(t('settings.listsLoadFailed'));
 });
 void paintSettingsUsage();void loadTreeVisibility();
 }
 if(section==='handle')void loadHandle();
 panel('account-settings');
 focusSettingsSection(withdrawalOnly?'data':section);
 if(withdrawalOnly){const fold=$('account-settings-delete');if(fold)fold.open=true;}
 // #540 마무리: '운영' 묶음은 관리자 계정에만 보인다(서버가 알려 준 역할). 열림 때마다 다시 판정한다.
 const opsSection=$('account-settings-ops');if(opsSection)opsSection.hidden=true;
 const answer=await accountApi.account();
 if(opsSection)opsSection.hidden=!(answer.ok&&answer.admin);
 if(!answer.ok){$('account-confirm-hint').textContent=t('settings.accountInfoFailed');return;}
 // 그사이 남은 단계가 끝났으면 다시 탈퇴를 보내지 않는다.
 if(withdrawalOnly&&answer.pendingUnlink!==true&&answer.pendingFinal!==true&&answer.pendingDeletion!==true){$('account-confirm-hint').textContent=t('settings.alreadyWithdrawn');return;}
 if(answer.email)paintSettingsProfile(answer.email);
 const byEmail=answer.confirmKind==='email';
 accountExpected=byEmail?{kind:'email',value:String(answer.email||'').trim().toLowerCase()}:{kind:'phrase',value:accountDeletePhrase()};
 $('account-confirm-label').textContent=byEmail?t('settings.confirmKindEmail'):t('settings.confirmKindPhrase');
 // #1977: 연결 해제가 실패해 탈퇴가 끝나지 않은 채 닫았던 창이다. 지워진 자료는 그대로 두고 남은 연결만 끊는다.
 // #1977 두 번째 항목: 연결까지 끊은 뒤 공통 계정 마지막 정리만 실패한 창이다. 그 정리만 다시 한다.
 const pending=answer.pendingUnlink===true,finalOnly=!pending&&answer.pendingFinal===true,pendingDeletion=answer.pendingDeletion===true;
 const restoreBtn=$('account-restore');
 if(restoreBtn)restoreBtn.hidden=!pendingDeletion;
 $('account-delete').textContent=finalOnly?ACCOUNT_FINAL_BUTTON():pending?t('settings.deleteContinue'):pendingDeletion?t('settings.deleteCancelPending'):t('settings.deleteRunBtn');
 if(finalOnly)$('account-delete-status').textContent=t('settings.deleteAlmostDone');
 else if(pending)$('account-delete-status').textContent=t('settings.deleteNotDoneContinue');
 else if(pendingDeletion)$('account-delete-status').textContent=t('settings.deletePendingRestore');
 $('account-confirm-hint').textContent=finalOnly
  ?(byEmail?t('settings.finalHintEmail'):t('settings.finalHintPhrase'))
  :pending
  ?(byEmail?t('settings.pendingHintEmail'):t('settings.pendingHintPhrase'))
  :pendingDeletion
  ?t('settings.pendingHint')
  :(byEmail?t('settings.deleteHintEmail'):t('settings.deleteHintPhrase'));
}
$('account-confirm').oninput=()=>{$('account-delete').disabled=!accountConfirmMatches();};
$('account-form').onsubmit=async event=>{
 event.preventDefault();
 const value=$('account-confirm').value.trim();
 if(!value||!accountConfirmMatches())return;
 if(!(await askAppConfirm(t('settings.deleteConfirmBody'))))return;
 const button=$('account-delete');
 button.disabled=true;
 $('account-delete-status').textContent=t('settings.deleting');
 const answer=await accountApi.deleteAccount(value);
 if(!answer.ok){
  $('account-delete-status').textContent=answer.message||t('settings.deleteFailed');
  // #1977 두 번째 항목: 마지막 정리만 남았으면 같은 단추가 그 정리만 다시 한다는 것을 이름으로 알린다.
  if(answer.code==='shared_account_final_pending')button.textContent=ACCOUNT_FINAL_BUTTON();
  button.disabled=false;
  return;
 }
 if(answer.pendingDeletion===true){
  notify(t('settings.withdrawPendingNotify'),{hold:true});
  try{deps.member?.dispose?.();}catch{}
  deps.member=null;deps.source='example';clear();$('account-settings').close();updateAccountControls();
  return;
 }
 try{deps.member?.dispose?.();}catch{}
 deps.member=null;deps.source='example';clear();$('account-settings').close();updateAccountControls();
 // 방금 누른 탈퇴의 결과 안내다(hold) — 앞서 뜬 '이어서 하기' 안내 같은 다른 안내에 막히지 않는다(#1977).
 notify(answer.commonAccountDeleted
  ? t('settings.withdrawnCommon')
  : t('settings.withdrawnKept'),{hold:true});
};
// #2382: 탈퇴 대기 중 되살리기 — 대기 행만 풉니다. 자료는 그대로 돌아옵니다.
const restoreButton=$('account-restore');
if(restoreButton)restoreButton.onclick=async()=>{
 const button=$('account-delete');
 button.disabled=true;restoreButton.disabled=true;
 $('account-delete-status').textContent=t('settings.restoring');
 const answer=await accountApi.restoreAccount?.().catch(()=>null);
 if(!answer?.ok||answer.restored!==true){
  $('account-delete-status').textContent=answer?.message||t('settings.restoreFailed');
  restoreButton.disabled=false;button.disabled=false;return;
 }
 restoreButton.hidden=true;
 notify(t('settings.restoredNotify'),{hold:true});
 try{await deps.startMember?.();}catch{}
 if($('account-settings')?.open)$('account-settings').close();
 updateAccountControls();
};
for(const b of document.querySelectorAll('[data-page-turn]'))b.onclick=()=>{
 const next=writePageTurn(localStorage,b.dataset.pageTurn);
 paintPageTurnControls();
 for(const f of frames())applyPageTurnToFrame(f);
 notify(t(next==='smooth'?'settings.pageTurnSmoothNotify':'settings.pageTurnPaperNotify'));
};
paintPageTurnControls();
// 보관 파일 용량 보기 — 보관 파일 창과 같은 값(/api/media)을 같은 형식으로 보여 준다. 새 API 없음.
async function paintSettingsUsage(){
 const el=$('settings-usage');if(!el||!uploadsEnabled())return;
 el.hidden=false;el.textContent=t('settings.usageLoading');
 const answer=await accountApi.listMedia().catch(()=>null);
 if(!$('settings-usage'))return;
 const data=answer?.media;
 // 2026-11-16: 값이 온전할 때만 채운다(숫자·목록이 비면 NaN·undefined 글자가 화면에 남는다 — 흔적 값 넷 기준선).
 const bounded=typeof data?.quotaBytes==='number'&&typeof data?.maxItems==='number',open=data?.unlimited===true&&data.quotaBytes===null&&data.maxItems===null;
 if(!answer?.ok||!data||typeof data.usedBytes!=='number'||!(bounded||open)||!Array.isArray(data.items)){el.hidden=true;el.textContent='';return;}
 el.textContent=mediaUsageText(data.usedBytes,data.quotaBytes,data.items.length,data.maxItems);
}
// #538: 트리 공개는 트리마다 고른다(전 트리 일괄 변경은 실수 위험이라 하지 않는다 — #830 후속).
// 각 줄: 트리 이름 | [공개][나만 보기]. 2026-11-30(#1813): 공개 행이 없으면 나만 보기다. 서버 상태를 같은 API로 읽고 쓴다.
// #1916: 서버에서 읽은 값만 선택으로 보인다. 아직 읽기 전이거나 못 읽은 트리는 어느 쪽도 선택돼 보이지 않는다 —
// 못 읽은 것을 '나만 보기'로 보이면 공개 트리를 비공개로 믿게 된다.
const visibilityByTreeId=new Map();
const visibilityLookupFailed=new Set();
// #2351 1단계: 주인 본인만 아는 운영 숨김 상태. 서버가 본인 응답에만 실어 준다(공개 응답에는 없음).
const moderationHiddenByTreeId=new Map();
const hiddenMomentCountByTreeId=new Map();
function escapeTreeName(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function paintTreeVisibilityList(){
 const box=$('settings-tree-visibility-list');if(!box)return;
 const trees=Array.isArray(deps.model?.trees)?deps.model.trees:[];
 if(!trees.length){box.replaceChildren();const p=document.createElement('p');p.className='panel-note';p.textContent=t('settings.noTreesToChange');box.append(p);return;}
 box.replaceChildren();
 for(const tree of trees){
  const linked=linkedTreeIds.has(tree.id);
  const visibility=linked?'link':visibilityByTreeId.get(tree.id)||'';
  const failed=visibilityLookupFailed.has(tree.id);
  const moderationHidden=moderationHiddenByTreeId.get(tree.id)===true;
  const hiddenMomentCount=hiddenMomentCountByTreeId.get(tree.id)||0;
  const row=document.createElement('div');
  row.className='settings-row';
  row.setAttribute('role','group');
  row.setAttribute('aria-label', t('settings.treePublicAria',{name:tree.title||''}));
  row.dataset.treeId=tree.id;
  const count=Array.isArray(tree.moments)?tree.moments.length:0;
  const hiddenNote=moderationHidden
    ? t('settings.hiddenByPolicyDot')
    : hiddenMomentCount>0 ? t('settings.hiddenMomentsDot',{count:hiddenMomentCount}) : '';
  row.innerHTML='<span class="settings-label">'+escapeTreeName(tree.title||t('settings.untitledTree'))+' <small>'+escapeTreeName(t('settings.momentCount',{count}))+(failed?escapeTreeName(t('settings.visibilityLoadFailedDot')):'')+(linked?escapeTreeName(t('settings.linkOnlyDot')):'')+(hiddenNote?'<span class="lt-state-strip" role="status">'+escapeTreeName(hiddenNote)+'</span>':'')+'</small></span><div class="settings-choice">'+
   '<button type="button" role="radio" data-tree-visibility-tree="'+escapeTreeName(tree.id)+'" data-tree-visibility-value="public" aria-checked="'+String(visibility==='public')+'">'+escapeTreeName(t('settings.publicBtn'))+'</button>'+
   '<button type="button" role="radio" data-tree-visibility-tree="'+escapeTreeName(tree.id)+'" data-tree-visibility-value="private" aria-checked="'+String(visibility==='private')+'">'+escapeTreeName(t('settings.privateBtn'))+'</button></div>';
  box.append(row);
 }
 for(const b of box.querySelectorAll('[data-tree-visibility-value]'))b.onclick=()=>setTreeVisibility(b.dataset.treeVisibilityTree,b.dataset.treeVisibilityValue);
}
// 트리 관리 창(#810): 같은 선택, 같은 값. 창이 열릴 때마다 서버에서 읽고, 바꾸면 이 표시도 함께 바뀐다(#1916 1번).
// 이전 조회·저장 응답으로 다른 트리나 새 선택을 덮지 않는다.
const visibilityReads=new Map(),visibilityWrites=new Map();
// 나만 보기여도 열린 링크가 있으면 5.1 처럼 '링크로만 공유'로 보인다.
const linkedTreeIds=new Set();
function paintTreeManagerChoice(state,note=''){
 for(const b of document.querySelectorAll('[data-tree-manager-public]'))b.setAttribute('aria-checked',String(state==='public'));
 for(const b of document.querySelectorAll('[data-tree-manager-private]'))b.setAttribute('aria-checked',String(state==='private'));
 const line=$('tree-manager-visibility-note');
 if(line){line.textContent=note;line.hidden=!note;}
}
async function setTreeVisibility(treeId,visibility){
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginVisibility'));return;}
 const closing=visibility==='private',write=Symbol();
 visibilityWrites.set(treeId,write);
 const answer=await shareApi.setTreeVisibility(treeId,visibility,{closeLinks:closing}).catch(()=>({ok:false}));
 if(answer?.ok||closing)void import('../same-moment-appeal.mjs').then(m=>m.forgetMyPublicShares(window)).catch(()=>{});
 // #3213: 닫혔는데 응답만 끊겼거나 응답 전에 이미 다시 공개했을 수 있다.
 if(closing)await readVisibility(treeId,{manager:treeId===window.LT41?.tree?.id,afterClose:true});
 if(visibilityWrites.get(treeId)!==write)return;
 if(!answer?.ok){notify(t('settings.visibilityChangeFailed'));return;}
 if(closing){
  if(visibilityByTreeId.get(treeId)==='private'&&!linkedTreeIds.has(treeId))notify(t('settings.nowPrivate'));
  return;
 }
 visibilityReads.delete(treeId);
 visibilityByTreeId.set(treeId,visibility);visibilityLookupFailed.delete(treeId);linkedTreeIds.delete(treeId);
 paintTreeVisibilityList();
 if(treeId===window.LT41?.tree?.id)paintTreeManagerChoice(visibility);
 notify(t('settings.nowPublic'));
}
async function readVisibility(treeId,{manager=false,afterClose=false}={}){
 if(manager)paintTreeManagerChoice('');
 const visibilityRead=shareApi.getTreeVisibility(treeId).catch(()=>null);
 visibilityReads.set(treeId,visibilityRead);
 const pending=[visibilityRead];
 if(afterClose){
  // 설정과 공유 창에서 같은 공개 여부 조회를 쓰고, 소개·목록도 갱신한 뒤 끝낸다.
  const detail={treeId,visibilityRead,waitUntil:task=>pending.push(task)};
  globalThis.dispatchEvent?.(new CustomEvent('lt41-tree-links-refresh',{detail}));
 }
 const [answer]=await Promise.all(pending);
 if(visibilityReads.get(treeId)!==visibilityRead)return;
 const access=answer?.ok&&answer.visibility==='private'?await shareApi.getTreeAccess(treeId).catch(()=>null):null;
 if(visibilityReads.get(treeId)!==visibilityRead)return;
 const linked=!!(access?.ok&&access.visibility==='private'&&access.activeShares?.length);
 if(linked)linkedTreeIds.add(treeId);else linkedTreeIds.delete(treeId);
 const visibility=answer?.ok?answer.visibility:null;
 if(visibility==='private'||visibility==='public'){
  visibilityByTreeId.set(treeId,visibility);visibilityLookupFailed.delete(treeId);
 }else{visibilityByTreeId.delete(treeId);visibilityLookupFailed.add(treeId);}
 moderationHiddenByTreeId.set(treeId,answer?.moderationHidden===true);
 hiddenMomentCountByTreeId.set(treeId,Number.isFinite(answer?.hiddenMomentCount)?answer.hiddenMomentCount:0);
 if(manager&&treeId===window.LT41?.tree?.id){
  const hiddenNote=answer?.moderationHidden===true
    ? t('settings.hiddenByPolicy')
    : (Number.isFinite(answer?.hiddenMomentCount)&&answer.hiddenMomentCount>0 ? t('settings.hiddenMoments',{count:answer.hiddenMomentCount}) : '');
  if(visibilityLookupFailed.has(treeId))paintTreeManagerChoice('',t('settings.visibilityNowFailed'));
  else paintTreeManagerChoice(linked?'link':visibility,[linked?t('treeManager.linkOnly'):'',hiddenNote].filter(Boolean).join(' '));
 }
 if(manager||afterClose)paintTreeVisibilityList();
}
async function loadTreeVisibility(onlyTreeId){
 const trees=Array.isArray(deps.model?.trees)?deps.model.trees:[];
 for(const tree of trees){
  if(onlyTreeId&&tree.id!==onlyTreeId)continue;
  await readVisibility(tree.id);
 }
 paintTreeVisibilityList();
}
// #2134: 창이 닫혀 있을 때는 나무 공개 줄을 미리 그리지 않는다. 이 모듈은 누를 때(한가할 때 미리 받기로 더 일찍) 불러지므로
// 모듈 수준 즉시 그리기를 하면 닫힌 설정 창에 data-tree-id 줄이 생기고, 화면 도구 줄의 트리 고르기 목록보다 DOM에서 앞서
// 첫 누름 대상이 되어 시험·사용자 누름이 목적지를 잃는다. 줄은 창을 열 때 openAccountSettings→loadTreeVisibility가 그린다.
async function paintTreeManagerVisibility(){
 const treeId=window.LT41?.tree?.id;if(!treeId)return;
 await readVisibility(treeId,{manager:true});
}
for(const b of document.querySelectorAll('[data-tree-manager-public]'))b.onclick=()=>{const id=window.LT41?.tree?.id;if(id)return setTreeVisibility(id,'public');};
for(const b of document.querySelectorAll('[data-tree-manager-private]'))b.onclick=()=>{const id=window.LT41?.tree?.id;if(id)return setTreeVisibility(id,'private');};
const treeManagerShare=$('tree-manager-share-link');
if(treeManagerShare)treeManagerShare.onclick=()=>{
  if(deps.source!=='server'||!deps.member?.snapshot().owned||!window.LT41?.tree)return;
  // 변경한 이름·표지를 버리지 않도록 기존 관리 창 닫기 검사를 그대로 사용한다.
  if(!shellDialogs.requestClose('tree-manager'))return;
  // 닫은 창의 초점 반환이 끝난 뒤 이미 있는 공유 창 진입점을 사용한다.
  setTimeout(()=>$('share-menu')?.click(),0);
};
// <dialog>는 'open' 이벤트를 쏘지 않는다 — 열림 표시(open 속성)가 켜질 때마다 서버 상태를 읽는다(#1916 1��).
try{const manager=$('tree-manager');if(manager)new MutationObserver(()=>{if(manager.open)void paintTreeManagerVisibility();}).observe(manager,{attributes:true,attributeFilter:['open']});}catch{}
paintShareControls();
// #2440: 나라 고르기 — prefs.country(ISO 두 자리 소문자 또는 없음)에 저장한다. 저장하면 서버가 active 공유 행도 맞춘다.
const COUNTRY_OPTIONS=['','kr','us','jp','th','ph','id','vn','tw'];
function paintCountryControls(){
 const host=$('set-country-choice');if(!host)return;
 const label=$('settings-country-label');if(label)label.textContent=t('settings.country');
 const desc=$('settings-country-desc');if(desc)desc.textContent=t('settings.countryDesc');
 const current=normalizeCountry(savedPrefs().country);
 host.replaceChildren(...COUNTRY_OPTIONS.map(code=>{
  const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');
  b.setAttribute('aria-checked',String(code===current));b.dataset.country=code;
  b.textContent=code?t(`country.${code}`):t('country.none');
  b.onclick=()=>{
   if(!deps.member?.snapshot().owned){notify(t('settings.needLoginCountry'));paintCountryControls();return;}
   try{deps.member.apply('setPrefs',{country:normalizeCountry(code)});}catch(e){notify(t('settings.countryFailed'));paintCountryControls();return;}
   paintCountryControls();notify(t('settings.countrySaved'));
  };
  return b;
 }));
}
paintCountryControls();
function paintShareControls(){
 const view=currentShareView();
 for(const b of document.querySelectorAll('[data-share-view]'))b.setAttribute('aria-checked',String(b.dataset.shareView===view));
}
for(const b of document.querySelectorAll('[data-share-view]'))b.onclick=()=>{
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginShareDefault'));return;}
 try{deps.member.apply('setPrefs',{shareView:b.dataset.shareView});}catch(e){notify(t('settings.shareDefaultFailed'));return;}
 paintShareControls();notify(t('settings.shareDefaultNotify'));
};
function paintQuickTargetControls(){
  const mode=quickAddTargetMode();
  for(const b of document.querySelectorAll("[data-quick-target]"))b.setAttribute("aria-checked",String(b.dataset.quickTarget===mode));
  const sel=$("quick-target-tree");
  if(!sel)return;
  const trees=deps.model?.trees||[];
  sel.replaceChildren(...trees.map(tree=>{const o=document.createElement("option");o.value=tree.id;o.textContent=displayTreeTitle(tree.title||tree.subject||t('shell.tree'));return o}));
  sel.hidden=mode!=="fixed"||!trees.length;
  const wanted=quickAddFixedTreeId();
  sel.value=trees.some(t=>t.id===wanted)?wanted:(trees[0]?.id||"");
}
for(const b of document.querySelectorAll("[data-quick-target]"))b.onclick=()=>{
  try{localStorage.setItem(QUICK_TARGET_KEY,b.dataset.quickTarget)}catch{}
  if(b.dataset.quickTarget==="fixed"){const wanted=quickAddFixedTreeId();const trees=deps.model?.trees||[];const keep=trees.some(t=>t.id===wanted)?wanted:(trees[0]?.id||"");if(keep)try{localStorage.setItem(QUICK_TARGET_TREE_KEY,keep)}catch{}}
  paintQuickTargetControls();notify(t(b.dataset.quickTarget==="fixed"?'settings.quickFixedNotify':'settings.quickCurrentNotify'));
};
$("quick-target-tree")?.addEventListener("change",()=>{try{localStorage.setItem(QUICK_TARGET_TREE_KEY,$("quick-target-tree").value)}catch{};paintQuickTargetControls();notify(t('settings.quickThisNotify'))});
paintQuickTargetControls();
for(const b of document.querySelectorAll('[data-network-view]'))b.onclick=()=>{
 try{localStorage.setItem(NETWORK_VIEW_KEY,b.dataset.networkView)}catch{}
 paintNetworkViewControls();for(const f of frames())applyNetworkViewToFrame(f);
 notify(t('settings.mapViewNotify',{view:t({network:'settings.mapViewNetwork',tag:'settings.mapViewTag',time:'settings.mapViewTime'}[currentNetworkView()]||'settings.mapViewNetwork')}));
};
paintNetworkViewControls();
function paintNetworkViewControls(){const value=currentNetworkView();for(const b of document.querySelectorAll('[data-network-view]'))b.setAttribute('aria-checked',String(b.dataset.networkView===value));}
function paintStartPlaceControls(){const value=currentStartPlace();for(const b of document.querySelectorAll('[data-start-place]'))b.setAttribute('aria-checked',String(b.dataset.startPlace===value));}
for(const b of document.querySelectorAll('[data-start-place]'))b.onclick=()=>{
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginStartPlace'));return;}
 try{deps.member.apply('setPrefs',{startPlace:b.dataset.startPlace});}catch(e){notify(t('settings.startPlaceFailed'));return;}
 paintStartPlaceControls();
 notify(t('settings.startPlaceSaved'));
};
paintStartPlaceControls();
function paintDateStyleControls(){const value=currentDateStyle();for(const b of document.querySelectorAll('[data-date-style]'))b.setAttribute('aria-checked',String(b.dataset.dateStyle===value));}
for(const b of document.querySelectorAll('[data-date-style]'))b.onclick=()=>{
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginDateStyle'));return;}
 try{writeViewPreference(deps.member,localStorage,'dateStyle',b.dataset.dateStyle);}catch(e){notify(t('settings.dateStyleFailed'));return;}
 paintDateStyleControls();for(const f of frames())applyDateStyleToFrame(f);
 notify(t(b.dataset.dateStyle==='long'?'settings.dateShownLong':b.dataset.dateStyle==='dash'?'settings.dateShownDash':'settings.dateShownDot'));
};
paintDateStyleControls();
// #368 3차: 날짜 표기·처음 보여 줄 곳·공유 기본값은 계정(state.prefs), 관계 지도 기본 보기는 이 기기(lt41.network.view — network.js와 같은 키).
// 날짜 표기는 책·보드·지도·첫 화면이 같은 한 벌(formatDisplayDate)로 따르고, 셸은 프레임 속성+lt41-date-style 메시지로 알린다.
// #1435: 서재 기본 보기는 #1418의 저장 값을 그대로 쓴다(새 키 없음).
function paintSettingsShelfView(){const value=readShelfView(localStorage)||'carousel';for(const b of document.querySelectorAll('[data-settings-shelf-view]'))b.setAttribute('aria-checked',String(b.dataset.settingsShelfView===value));}
for(const b of document.querySelectorAll('[data-settings-shelf-view]'))b.onclick=()=>{
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginShelfView'));return;}
 setShelfView(b.dataset.settingsShelfView);paintSettingsShelfView();
 notify(t(b.dataset.settingsShelfView==='shelf'?'settings.shelfNowShelf':'settings.shelfNowCarousel'));
};
paintSettingsShelfView();
function paintPageTurnControls(){const value=currentPageTurn();for(const b of document.querySelectorAll('[data-page-turn]'))b.setAttribute('aria-checked',String(b.dataset.pageTurn===value));}
function savedPrefs(){try{return memberPrefs(deps.member)||{}}catch{return {}}}
function paintSettingsProfile(email=shellHeader.currentAccountEmail()){
 const prefs=savedPrefs();
 const view=accountPresentation({owned:!!deps.member?.snapshot().owned,email,name:prefs.displayName});
 const accent=normalizeAccentColor(prefs.accentColor);
 const initial=$('settings-profile-initial');if(initial){initial.textContent=view.initial;initial.dataset.accent=accent;}
 const name=$('settings-profile-name');if(name)name.textContent=(typeof prefs.displayName==='string'&&prefs.displayName.trim())?prefs.displayName.trim():(email?t('settings.noName'):t('common.myAccount'));
 const mail=$('settings-profile-email');if(mail){mail.textContent=email||'';mail.hidden=!email;}
}
// #368 2차: 프로필 편집 — 계정 기록의 설정 칸(state.prefs)에 저장한다(새 API 없음, setPrefs 재사용).
// 쓰다 만 입력이 있으면 공통 틀(shell/dialogs.mjs PANEL_DIRTY)이 "저장하지 않고 닫을까요?"를 한 번 묻는다.
let profileBaseline='';
function profileFormValue(){return JSON.stringify({name:$('profile-name')?.value??'',color:$('profile-color')?.querySelector('[aria-checked="true"]')?.dataset.accentColor??''});}
function profileDirty(){if(!$('account-settings').open)return false;if(!profileBaseline)return false;return profileFormValue()!==profileBaseline;}
function fillProfileForm(){
 const prefs=savedPrefs();
 if($('profile-name'))$('profile-name').value=typeof prefs.displayName==='string'?prefs.displayName:'';
 for(const b of document.querySelectorAll('[data-accent-color]'))b.setAttribute('aria-checked',String(b.dataset.accentColor===normalizeAccentColor(prefs.accentColor)));
 profileBaseline=profileFormValue();
 if($('profile-error'))$('profile-error').textContent='';
}
$('profile-color')?.addEventListener('click',event=>{const b=event.target.closest('[data-accent-color]');if(!b)return;for(const x of document.querySelectorAll('[data-accent-color]'))x.setAttribute('aria-checked',String(x===b));});
$('profile-reset').onclick=()=>{fillProfileForm();};
$('profile-form').onsubmit=event=>{
 event.preventDefault();
 if(!deps.member?.snapshot().owned){notify(t('settings.needLoginProfile'));return;}
 const submit=$('profile-form').querySelector('button[type="submit"]');
 const patch={displayName:$('profile-name').value,accentColor:$('profile-color').querySelector('[aria-checked="true"]')?.dataset.accentColor||''};
 if(submit)submit.disabled=true;
 let saved=null;
 try{saved=deps.member.apply('setPrefs',patch);}catch(e){saved=null;}
 if(submit)submit.disabled=false;
 if(!saved){$('profile-error').textContent=t('settings.profileSaveFailed');return;}
 renderAccount();
 paintSettingsProfile();
 fillProfileForm();
 notify(t('settings.profileSaved'));
};
// #1768: 공개 아이디 — 서버가 준 값과 규칙을 그대로 보여 주고 바꾼다(자기 것만, 로그인 필요).
async function loadHandle(){
 const current=$('settings-handle-current'),input=$('settings-handle-input'),error=$('settings-handle-error');
 if(!current||typeof deps.accountApi?.handle!=='function')return;
 if(!deps.member?.snapshot().owned){current.textContent=t('settings.handleNeedLoginView');return;}
 const answer=await deps.accountApi.handle();
 if(!answer.ok){current.textContent=t('settings.handleLoadFailed');if(error)error.textContent=answer.message||'';return;}
 current.textContent=answer.handle?`@${answer.handle}`:t('settings.handleNone');
 if(input)input.value=answer.handle||'';
 if(error)error.textContent='';
 const suggestions=$('settings-handle-suggestions');if(suggestions){suggestions.replaceChildren();suggestions.hidden=true;}
 const next=$('settings-handle-next');if(next)next.hidden=true;
}
const suggestionsBox=$('settings-handle-suggestions');
if(suggestionsBox)suggestionsBox.addEventListener('click',event=>{
 const button=event.target?.closest?.('[data-handle-suggestion]');if(!button)return;
 const input=$('settings-handle-input');if(input)input.value=button.dataset.handleSuggestion||'';
 input?.focus();
});
$('handle-form')?.addEventListener('submit',async event=>{
 event.preventDefault();
 const submit=event.currentTarget?.querySelector('button[type="submit"]');
 const input=$('settings-handle-input'),error=$('settings-handle-error');
 if(!deps.member?.snapshot().owned){if(error)error.textContent=t('settings.handleNeedLoginChange');return;}
 if(submit)submit.disabled=true;
 const answer=await deps.accountApi?.setHandle?.(input?.value||'');
 if(submit)submit.disabled=false;
 const suggestions=$('settings-handle-suggestions'),next=$('settings-handle-next');
 if(suggestions){suggestions.replaceChildren();suggestions.hidden=true;}
 if(next)next.hidden=true;
 if(answer?.ok){await loadHandle();notify(t('settings.handleSaved'));if(error)error.textContent='';return;}
 if(error)error.textContent=answer?.message||t('settings.handleChangeFailed');
 if(answer?.status===409&&Array.isArray(answer.suggestions)&&answer.suggestions.length&&suggestions){
  for(const value of answer.suggestions){
   const button=document.createElement('button');
   button.type='button';button.dataset.handleSuggestion=value;button.textContent='@'+value;
   suggestions.append(button);
  }
  suggestions.hidden=false;
 }
 if(answer?.status===429&&answer.nextChangeAt&&next){
  next.textContent=t('settings.handleNextChange',{when:new Date(answer.nextChangeAt).toLocaleString(intlLocale(getLang()),{dateStyle:'medium',timeStyle:'short'})});
  next.hidden=false;
 }
});
// #368 2차: 페이지 넘김 — 이 기기에만 저장한다(localStorage lt41.pageTurn). 기본은 종이처럼이고,
// 시스템 움직임 줄이기가 켜져 있으면 기억책이 고른 값과 상관없이 부드럽게로 읽는다. 전달은 테마와 같은 방식
// #368 + 2026-11-16 탭 정리: 설정은 탭 넷(화면·프로필·기록 보기·계정·개인정보)이다. 입구는 탭 이름으로 열고
// 해당 탭으로 초점과 스크롤을 옮긴다. 접힘 안의 묶음(내 데이터·공유·순간 추가)은 행선지로 열 때 접힘도 펼친다.
const SETTINGS_TABS=[['settings-tab-screen','account-settings-screen'],['settings-tab-profile','account-settings-profile'],['settings-tab-records','account-settings-records'],['settings-tab-account','account-settings-account']];
function paintSettingsTab(tabId){for(const[t,p]of SETTINGS_TABS){const tab=$(t),panel=$(p);if(!tab||!panel)continue;const on=t===tabId;tab.setAttribute('aria-selected',String(on));tab.tabIndex=on?0:-1;panel.hidden=!on;}}
for(const[t]of SETTINGS_TABS){const tab=$(t);if(tab)tab.onclick=()=>paintSettingsTab(t);}
// 탭 목록에서 좌우(좁은 화면의 가로 탭은 위·아래) 화살표·Home·End로 탭을 옮긴다(tablist 관례).
const settingsTabList=document.querySelector('.settings-tabs');
if(settingsTabList)settingsTabList.addEventListener('keydown',event=>{const ids=SETTINGS_TABS.map(([t])=>t).filter(id=>!$(id)?.hidden);const at=ids.indexOf(document.activeElement?.id);if(at<0)return;let next=-1;if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(at+1)%ids.length;else if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(at-1+ids.length)%ids.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=ids.length-1;if(next<0)return;event.preventDefault();paintSettingsTab(ids[next]);$(ids[next])?.focus();});
// #2567: 설정 제목 줄에 AI 입구 한 곳 — 지금 보고 있는 설정 칸 이름을 문맥으로 담아 판을 연다(손님 안내는 판 공용 처리).
// 제목 줄은 닫기 단추 높이(44px)를 이미 쓰므로 여기에 두면 아래 배치(탭 자리·큰 화면 비율)가 밀리지 않는다.
{
 const heading=document.querySelector('#account-settings .panel-heading');
 const closeButton=heading?.querySelector('[data-close="account-settings"]');
 if(heading&&closeButton&&!document.querySelector('#account-settings .lt-assist-entry-head')){
  const row=document.createElement('div');row.className='lt-assist-entry-head';closeButton.before(row);
  void import('../assist-entry.mjs').then((loaded)=>loaded.attachAssistEntry(row,{
   screen:'settings',
   makeContent:()=>{
    const tab=document.querySelector('#account-settings [role=tab][aria-selected="true"]');
    return {type:'help',id:'settings',section:tab?.id.replace(/^settings-tab-/,''),title:t('assist.entry.usageTitle'),text:t('assist.entry.settingsContext',{tab:tab?.textContent.trim()||t('account.settings')})};
   },
  })).catch(()=>{row.remove();});
 }
}
function focusSettingsSection(section=''){
 const box=$('account-settings');if(!box?.open)return;
 // #453 C1: 기본은 첫 탭(화면)에서 연다. 입구가 구역을 지정했을 때만 그 탭으로 옮긴다.
 if(!section){paintSettingsTab('settings-tab-screen');return;}
 const tabFor={screen:'settings-tab-screen',profile:'settings-tab-profile',handle:'settings-tab-profile',records:'settings-tab-records',data:'settings-tab-account',account:'settings-tab-account'};
 const tabId=tabFor[section];if(!tabId)return;
 paintSettingsTab(tabId);
 const foldFor={data:'account-settings-more',records:'account-settings-records-more',write:'account-settings-records-more',share:'account-settings-records-more',look:'account-settings-screen-more'};
 const fold=$(foldFor[section]||'');if(fold)fold.open=true;
 // #1636: 중복 제목 대신 탭으로 이름 붙인 본문 자체에 초점을 옮긴다.
 queueMicrotask(()=>{const target=$( {data:'settings-data-title',profile:'account-settings-profile',handle:'account-settings-handle',screen:'account-settings-screen',records:'account-settings-records',account:'account-settings-account'}[section]||'');if(target){target.scrollIntoView({block:'start'});target.focus({preventScroll:true});}});
}
const ACCOUNT_DELETE_PHRASE='탈퇴합니다';
const accountDeletePhrase=()=>getLang()==='en'?'DELETE MY ACCOUNT':getLang()==='ja'?'退会します':getLang()==='es'?'BORRAR MI CUENTA':getLang()==='pt'?'APAGAR MINHA CONTA':getLang()==='th'?'ลบบัญชีของฉัน':ACCOUNT_DELETE_PHRASE;
let accountExpected=null;
function accountConfirmMatches(){
 const typed=$('account-confirm').value.trim();
 if(!accountExpected||!typed)return false;
 if(accountExpected.kind==='email')return typed.toLowerCase()===accountExpected.value;
 const phrase=accountDeletePhrase();
 return (getLang()==='en'||getLang()==='es'||getLang()==='pt')?typed.toLowerCase()===phrase.toLowerCase():typed===phrase;
}
 // #380 5번: '보기 ◐' 메뉴(테마·움직임·카드 출처)를 설정 창의 '화면' 묶음으로 옮겼다.
 // 저장 키(lt41.theme·lt41.homeCards)와 기본값은 그대로다.
 function readHomeCardsMode(){return readViewPreference(deps.member,localStorage,'homeCards')}
 function paintScreenControls(){
  const mode=readHomeCardsMode();
  for(const b of document.querySelectorAll('[data-home-cards]'))b.setAttribute('aria-checked',String(b.dataset.homeCards===mode));
  // #425: '순간 추가 먼저 보일 탭' — 저장값이 없으면 쉬운 추가가 켜져 있다.
  const tab=readWriteTab(localStorage);
  for(const b of document.querySelectorAll('[data-write-tab]'))b.setAttribute('aria-checked',String(b.dataset.writeTab===tab));
  const motion=$('settings-motion');
  // #465 2: 움직임은 켬/끔 스위치(role=switch) — 켬(기본, aria-checked=true)·끔(멈춤)으로 상태가 보인다.
 if(motion){motion.setAttribute('aria-checked',String(!deps.motionPaused));motion.textContent=t(deps.motionPaused?'settings.motionOff':'settings.motionOn');}
  paintHomeMomentChoice();
 }
 const HOME_MOMENT_MODES=[['last','settings.homeMomentLast'],['pin','settings.homeMomentPin'],['day','settings.homeMomentDay'],['random','settings.homeMomentRandom']];
 function readHomeMomentValue(){return readViewPreference(deps.member,localStorage,'homeMoment')}
 function paintHomeMomentChoice(){
  const box=$('settings-card-pick');if(!box)return;
  const cur=readHomeMomentValue();box.replaceChildren();
  const add=(label,mode,treeId)=>{
   const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');b.textContent=treeId?label:t(label);
   b.dataset.homeMoment=mode;if(treeId)b.dataset.homeMomentTree=treeId;
   b.setAttribute('aria-checked',String(treeId?cur.mode==='tree'&&cur.treeId===treeId:cur.mode===mode&&cur.mode!=='tree'));
   b.onclick=()=>{
    const value=treeId?{mode:'tree',treeId}:{mode};
    try{writeViewPreference(deps.member,localStorage,'homeMoment',value);if(deps.member?.snapshot().owned&&window.LT41)window.LT41.prefs=memberPrefs(deps.member)}catch{notify(t('settings.homeMomentSaveFailed'));return;}
    paintHomeMomentChoice();
    try{$('view').contentWindow.postMessage({type:MSG.homeMomentSet,value},location.origin)}catch{}
    notify(t('settings.homeCardChanged'));
   };
   box.append(b);
  };
  for(const [mode,label] of HOME_MOMENT_MODES)add(label,mode);
  for(const tree of (window.LT41?.trees||[]))add(tree.title||tree.subject||t('shell.tree'),'tree',tree.id);
 }
 for(const b of document.querySelectorAll('[data-home-cards]'))b.onclick=()=>{
  if(!HOME_CARD_MODES.includes(b.dataset.homeCards))return;
  try{writeViewPreference(deps.member,localStorage,'homeCards',b.dataset.homeCards);if(deps.member?.snapshot().owned&&window.LT41)window.LT41.prefs=memberPrefs(deps.member)}catch{return;}
  paintScreenControls();
  try{$('view').contentWindow.postMessage({type:MSG.homeCards,mode:b.dataset.homeCards},location.origin)}catch{}
  notify(t('settings.homeCardChangedBack'));
 };
 for(const b of document.querySelectorAll('[data-write-tab]'))b.onclick=()=>{
  const tab=writeWriteTab(localStorage,b.dataset.writeTab);
  paintScreenControls();
  notify(t(tab==='detailed'?'settings.writeTabDetailedNotify':'settings.writeTabEasyNotify'));
 };
 $on('settings-motion',()=>{deps.motionPaused=!deps.motionPaused;paintScreenControls();try{$('view').contentWindow.postMessage({type:MSG.motion,paused:deps.motionPaused},location.origin)}catch{};
  // #894: 보드·지도 같은 안쪽 화면에도 움직임 끄기를 알린다 — 끌기 미리 보기 등 화면 움직임이 즉시(전환 없이) 따라 바뀐다.
  for(const f of frames()){try{f.contentWindow.postMessage({type:MSG.motion,paused:deps.motionPaused},location.origin)}catch{}}
  notify(t(deps.motionPaused?'settings.motionPausedNotify':'settings.motionResumedNotify'));});
 paintScreenControls();
 let backupFeedbackTimer=null;
 $('advanced-backup').onclick=async()=>{
  if(await backup()!==true)return;
  const retained=$('settings-unreadable-trees'),feedback=$('settings-backup-feedback');
  if(!feedback||!retained||retained.hidden)return;
  feedback.textContent=t('settings.backupDownloaded',{retained:retained.textContent});
  feedback.hidden=false;
  clearTimeout(backupFeedbackTimer);
  backupFeedbackTimer=setTimeout(()=>{feedback.hidden=true;feedback.textContent='';},6000);
 };
 // #368: 기록 가져오기는 JSON 선택 input을 연다. input은 창 밖에 숨겨 두어 설정이 닫혀 있어도(빈 화면의 백업 파일 열기) 열린다.
 // CTO 결정(2026-11-12): 설정에는 "기록 가져오기" 하나만 둔다 — "백업 파일 열기"는 같은 선택 창이라 중복이고,
 // 로그아웃 빈 화면의 "백업 파일 열기"(#empty-file)는 계정 없이 쓰는 입구로 남긴다.
 $('advanced-import').onclick=()=>$('file').click();
 $('settings-advanced').onclick=()=>{const next=!readAdvanced();try{localStorage.setItem(advancedKey(),next?'1':'0')}catch{}applyAdvanced();};
 // #2246·#2249: AI 회원 반응 받기 — 서버 저장(기본 받음·모두 받기). 끄면 서버가 AI 고객의 공감·댓글·담기를 거절합니다.
 // 받음일 때만 범위(모두 받기 / 댓글은 빼기)를 고른다. 댓글은 빼기면 공감·담기만 받고 AI 댓글은 서버가 거절합니다.
 const AI_SCOPES=['all','no_comments'];
 let aiScope='all';
 function paintAiScope(){
  const host=$('set-ai-scope-choice');if(!host)return;
  const label=$('settings-ai-scope-label');if(label)label.textContent=t('settings.aiScope');
  const desc=$('settings-ai-scope-desc');if(desc)desc.textContent=t('settings.aiScopeDesc');
  host.replaceChildren(...AI_SCOPES.map(scope=>{
   const b=document.createElement('button');b.type='button';b.setAttribute('role','radio');
   b.setAttribute('aria-checked',String(scope===aiScope));b.dataset.aiScope=scope;
   b.textContent=t(scope==='all'?'settings.aiScopeAll':'settings.aiScopeNoComments');
   b.onclick=()=>void chooseAiScope(scope);
   return b;
  }));
 }
 async function chooseAiScope(scope){
  const err=$('settings-ai-reactions-error');
  if(scope===aiScope||!deps.myNewsApi?.setAiReactionScope)return;
  try{
   const answer=await deps.myNewsApi.setAiReactionScope(scope);
   if(!answer?.ok){if(err)err.textContent=answer?.message||t('settings.aiScopeFailed');return;}
   aiScope=AI_SCOPES.includes(answer.scope)?answer.scope:'all';
   paintAiScope();
   if(err)err.textContent='';
   notify(t(aiScope==='all'?'settings.aiScopeSavedAll':'settings.aiScopeSavedNoComments'));
  }catch{if(err)err.textContent=t('settings.aiScopeFailed');}
 }
 function paintAiReactions(receive,scope){
  const btn=$('settings-ai-reactions');if(!btn)return;
  const on=receive!==false;
  btn.setAttribute('aria-checked',String(on));btn.textContent=t(on?'settings.aiReceiveOn':'settings.aiReceiveOff');
  if(scope!==undefined)aiScope=AI_SCOPES.includes(scope)?scope:'all';
  const box=$('settings-ai-scope');if(box)box.hidden=!on;
  paintAiScope();
 }
 async function loadAiReactions(){
  if(!deps.myNewsApi?.aiReactions)return;
  try{const answer=await deps.myNewsApi.aiReactions();if(answer?.ok)paintAiReactions(answer.receiveAi!==false,answer.scope);}catch{}
 }
 $on('settings-ai-reactions',async()=>{
  const btn=$('settings-ai-reactions');if(!btn||!deps.myNewsApi?.setAiReactions)return;
  const next=btn.getAttribute('aria-checked')!=='true';
  const err=$('settings-ai-reactions-error');
  try{
   const answer=await deps.myNewsApi.setAiReactions(next);
   if(!answer?.ok){if(err)err.textContent=answer?.message||t('settings.aiChangeFailed');return;}
   paintAiReactions(answer.receiveAi!==false,answer.scope);
   if(err)err.textContent='';
   notify(t(answer.receiveAi===false?'settings.aiOffNotify':'settings.aiOnNotify'));
  }catch{if(err)err.textContent=t('settings.aiChangeFailed');}
 });
 // #2530/#2532: 번역 언어는 글 옆 목록과 같은 세로 목록 부품으로 고른다 — 자주 쓰는 언어 + '다른 언어 직접 쓰기…'(저장 자리는 그대로).
// #790: 화면 언어 고르기 — 여섯 언어를 각 나라 글자로 보여 주고, 고르면 기기에 저장하고 화면을 그 언어로 다시 그린다.
// #3075: 목록·저장 길은 display-lang-choices.mjs 한 벌로 옮겨 첫 화면(손님) 고르기와 함께 쓴다.
function paintDisplayLang(){paintDisplayLangChoices($('settings-display-lang-choices'))}
let translationLangPicker=null;
function effectiveTranslationLang(){
 const isPreset=(v)=>TRANSLATION_LANG_PRESETS.some(p=>p.code===v);
 const current=readViewPreference(deps.member,localStorage,'translationLang');
 const screen=getLang();
 const customNow=Boolean(current)&&!isPreset(current);
 return {current,customNow,value:customNow?current:(isPreset(current)?current:(isPreset(screen)?screen:TRANSLATION_LANG_PRESETS[0].code))};
}
function paintTranslationLang(){
 const trigger=$('settings-translation-lang-picker');if(!trigger)return;
 const host=$('settings-translation-lang-menu-host');
 if(!translationLangPicker&&host){
  translationLangPicker=createTranslationLangPicker({
   trigger,
   container:host,
   insideOf:host.closest?.('.settings-item')||host.parentElement||host,
   getCurrent:()=>effectiveTranslationLang().value,
   onChoose:(code)=>chooseTranslationLang(code),
   onCustom:()=>{
    const row=$('settings-translation-lang-custom-row');if(row)row.hidden=false;
    const input=$('settings-translation-lang-custom');try{input?.focus();}catch{}
    if(translationLangPicker)translationLangPicker.menu.scrollTop=0;
   },
  });
  const input=$('settings-translation-lang-custom'),apply=$('settings-translation-lang-apply');
  if(apply)apply.onclick=()=>{translationLangPicker?.close();chooseTranslationLang(input?.value||'');};
  if(input)input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();translationLangPicker?.close();chooseTranslationLang(input.value);}};
 }
 const {current,customNow,value}=effectiveTranslationLang();
 translationLangPicker?.paint();
 const label=$('settings-translation-lang-picker-label');
 if(label)label.textContent=translationLangLabel(customNow?current:value)||value;
 if(/^[a-z]{2,3}$/.test(value))trigger.setAttribute('lang',value);else trigger.removeAttribute('lang');
 const row=$('settings-translation-lang-custom-row');if(row)row.hidden=!customNow;
 const input=$('settings-translation-lang-custom');
 if(input&&document.activeElement!==input)input.value=customNow?current:'';
 const title=$('settings-translation-lang-title');if(title)title.textContent=t('translation.settingsTitle');
 const desc=$('settings-translation-lang-desc');if(desc)desc.textContent=t('translation.settingsDesc');
 if(input)input.setAttribute('aria-label',t('translation.customLanguage'));
 if(input)input.placeholder=t('translation.customPlaceholder');
 const apply=$('settings-translation-lang-apply');if(apply)apply.textContent=t('translation.apply');
}
function chooseTranslationLang(value){
 const err=$('settings-translation-lang-error');
 const next=normalizeTranslationLang(value);
 if(!next){if(err)err.textContent=t('translation.unknownLanguage');return;}
 try{writeViewPreference(deps.member,localStorage,'translationLang',next);}catch{if(err)err.textContent=t('translation.unknownLanguage');return;}
 if(deps.member?.snapshot().owned&&window.LT41)window.LT41.prefs=memberPrefs(deps.member);
 if(err)err.textContent='';
 paintTranslationLang();
 notify(`${t('translation.settingsTitle')}: ${translationLangLabel(next)}`);
}
try{onLangChange(()=>{paintDeleteConfirmLead();paintScreenControls();paintCountryControls();paintTranslationLang();paintAiScope();paintTreeVisibilityList();paintSettingsProfile();paintDisplayLang();})
// 넓은 대체 글자에서 고정 폭(116px)보다 긴 선택 단추 글자만 단추 안에서 줄을 바꾼다(보통 글자는 한 줄 그대로).
const fitChoiceButtons=()=>{
 const panelEl=$('account-settings'); if(!panelEl) return;
 for(const b of panelEl.querySelectorAll('.settings-choice > button')){
  if(b.hasAttribute('data-accent-color')) continue;
  b.classList.toggle('lt-choice-wrap', b.scrollWidth > b.clientWidth + 1);
 }
};
try{
 const panelEl=$('account-settings');
 if(panelEl){
  new MutationObserver(()=>{ if(panelEl.open) requestAnimationFrame(fitChoiceButtons); }).observe(panelEl,{attributes:true,attributeFilter:['open']});
  panelEl.addEventListener('click',e=>{ if(e.target.closest?.('[role=tab],summary')) requestAnimationFrame(fitChoiceButtons); });
 }
 window.addEventListener('resize',()=>requestAnimationFrame(fitChoiceButtons));
 if(document.fonts?.ready) document.fonts.ready.then(fitChoiceButtons).catch(()=>{});
 requestAnimationFrame(fitChoiceButtons);
}catch{}
;}catch{}
void loadAiReactions();
return { profileDirty, paintSettingsProfile, accountConfirmMatches, openAccountData, openAccountSettings, paintDateStyleControls, paintSettingsShelfView, paintStartPlaceControls, paintShareControls, paintQuickTargetControls, paintNetworkViewControls, paintPageTurnControls, paintTreeVisibilityList, paintSettingsUsage, loadTreeVisibility, paintTreeManagerVisibility, paintSettingsTab, focusSettingsSection, fillProfileForm, paintScreenControls };
}
