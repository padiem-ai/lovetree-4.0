import {el} from './community-moment-dom.mjs';
import {t} from './i18n/index.mjs';

export function createMomentScopeControl(){
 const scopeChips=el('div','moments-scope-control');
 const scopeTrigger=el('button','moments-scope-trigger',t('explore.scopeTriggerInitial'));
 scopeTrigger.type='button';scopeTrigger.setAttribute('aria-haspopup','true');scopeTrigger.setAttribute('aria-expanded','false');
 const scopeMenu=el('div','moments-scope-menu');scopeMenu.hidden=true;
 const scopeSummary=el('span','moments-scope-summary');scopeSummary.hidden=true;
 const scopeReset=el('button','moments-scope-reset','×');scopeReset.type='button';scopeReset.hidden=true;scopeReset.setAttribute('aria-label',t('explore.scopeResetAria'));
 scopeChips.append(scopeTrigger,scopeMenu,scopeSummary,scopeReset);
 const treePicker=el('div','moments-tree-picker');treePicker.hidden=true;treePicker.setAttribute('role','dialog');treePicker.setAttribute('aria-label',t('explore.pickPublicTree'));
 const treePickerSearch=el('input','moments-tree-picker-search');treePickerSearch.type='search';treePickerSearch.placeholder=t('explore.pickPublicTreeSearch');treePickerSearch.setAttribute('aria-label',t('explore.pickPublicTreeSearch'));
 const treePickerOptions=el('div','moments-tree-picker-options');
 const treePickerClose=el('button','moments-tree-picker-close','×');treePickerClose.type='button';treePickerClose.setAttribute('aria-label',t('explore.closeTreePicker'));treePickerClose.onclick=()=>treePicker.hidden=true;
   treePicker.append(treePickerClose,treePickerSearch,treePickerOptions);
  // #1770: 목록 판은 Esc로도 닫고 초점을 연 단추로 돌려준다(바깥 누르기는 아래 document 규칙이 맡는다).
  treePicker.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();treePicker.hidden=true;scopeTrigger.focus();}});
 return {scopeChips,scopeTrigger,scopeMenu,scopeSummary,scopeReset,treePicker,treePickerSearch,treePickerOptions};
}

export function createMomentOwnerMenu(){
 const ownerMenu=el('div','moments-owner-menu');ownerMenu.hidden=true;
 ownerMenu.id='moments-owner-menu';
 // #1443: 주인 메뉴 맨 위 — 그 사람의 개인 페이지. 영상 위에 새 단추를 올리지 않고 이미 있는 주인 메뉴에 한 줄만 더한다.
 const ownerPage=el('a','moments-owner-action moments-owner-page');
 // #1443 3단계: 트리 이름·주인 아이디로 연 메뉴 맨 위 — 옛 미리보기 창 대신 이 트리를 방문한다(트리 보기, 이 순간까지 길 켜짐).
 const ownerVisit=el('a','moments-owner-action moments-owner-visit',t('explore.visitThisTree'));
 const ownerOnly=el('button','moments-owner-only',t('explore.onlyThisTreeMoments'));ownerOnly.type='button';
 const ownerMoments=el('button','moments-owner-action',t('explore.onlyThisPersonMoments'));ownerMoments.type='button';
 const followButton=el('button','moments-owner-action');followButton.type='button';followButton.hidden=true;
 const followNotice=el('span','moments-follow-notice');followNotice.setAttribute('role','status');
 const hideTree=el('button','moments-owner-hide',t('explore.hideThisTree'));hideTree.type='button';
 const hideMoment=el('button','moments-owner-hide',t('explore.hideThisMoment'));hideMoment.type='button';
 // #1864: 같은 메뉴에 한 줄만 더한다 — 이 기록자의 모든 트리·순간을 이 기기에서 뺀다.
 const hideOwner=el('button','moments-owner-hide',t('explore.hidePerson'));hideOwner.type='button';
 // #2351 2단계: 남의 순간만 신고한다 — 내 순간에는 만들지 않고, 신고 칸은 트리 신고와 같은 모양으로 그 아래에 편다.
 const reportMoment=el('button','moments-owner-action',t('explore.reportThisMoment'));reportMoment.type='button';
 const reportForm=el('form','community-report-form');reportForm.hidden=true;
 const reportInput=el('input','');reportInput.maxLength=500;reportInput.required=true;reportInput.placeholder=t('explore.reportReason');reportInput.setAttribute('aria-label',t('explore.reportReason'));
 const reportButton=el('button','community-link',t('explore.reportButton'));reportButton.type='submit';
 reportForm.append(reportInput,reportButton);
 ownerMenu.append(ownerVisit,ownerPage,ownerOnly,ownerMoments,followButton,followNotice,hideTree,hideMoment,hideOwner,reportMoment,reportForm);
 return {ownerMenu,ownerPage,ownerVisit,ownerOnly,ownerMoments,followButton,followNotice,hideTree,hideMoment,hideOwner,reportMoment,reportForm,reportInput};
}
