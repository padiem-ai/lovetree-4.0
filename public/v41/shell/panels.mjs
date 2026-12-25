// 셸의 순간 패널·편집기·책 정보 (#231 1-B ③-2).
// 2026-11-08 리팩터링: 동작·문구·디자인·저장 계약 변경 0.
// shell.mjs에서 조건·조회 방식·인자 형태를 바꾸지 않고 그대로 옮겼다(원칙 7).
// 셸은 자기 상태(member·source·window.LT41·업로드)를 읽기 함수로 넘기고, 이 파일은 패널만 만진다.
import {parentCandidates, coverModeOf, latestMomentId, validateRange, startFromUrl, fillStartFromUrl, formatTimecode, parseTimecode, normalizeCustomEmotions} from '../domain.mjs';
import {autoTitleFor} from '../auto-title.mjs';
import {mountEmotionSelect} from '../emotion-select.mjs';
import {mountStageDateInput} from '../stage-date-input.mjs';
import {memberPrefs} from '../member-session.mjs';
// #876: 같은 영상 판정(quick-intake 한 벌)과 안내 창 날짜 표기(book-usability 한 벌) — 새 규칙을 만들지 않는다.
import {findSameVideoInTree, treesWithSameVideo, sameMomentNoun} from '../quick-intake.mjs';
import {formatDisplayDate} from '../book-usability.mjs';
import {localDateOnly} from '../local-date.mjs';
import {displayTreeTitle} from '../tree-name.mjs';
import {mountPrivateUpload, uploadsEnabled, notifyPrivateAssetChanged} from '../private-upload.mjs';
import {fetchVideoMetadata, fetchVideoTitle, fetchTiktokMetadata, tiktokSaveFields, fetchVimeoMetadata, vimeoSaveFields} from '../video-title.mjs';
import {openOnText} from '../moment-source.mjs';
import {safeTiktokThumbnail, safeVimeoThumbnail} from '../public-thumbnail.mjs';
import {t} from '../i18n/index.mjs';
import {displayGeneratedMomentTitle} from '../i18n/generated-moment-title.mjs';
import {loadYouTubeIframeApi, createSegmentCapture} from '../segment-capture.mjs';
import {askAppConfirm} from '../confirm.mjs';
import {createMomentDraft} from './moment-draft.mjs';
import {isVisitMode} from '../visit-mode.mjs';
import {createWorkspaceApi} from '../api.mjs';
import {placeRows, renderPlaceChips, NEW_PLACE, readLastPlace, rememberPlace, rememberPlaceOrigin} from './place-chips.mjs';
import {quickTreeName} from '../quick-add.mjs';

// #934: 링크 칸에 열 수 없는 주소가 남았을 때의 안내 — 미리보기 경고('링크를 열 수 없어요')와
// 저장 판정이 같은 뜻을 말하도록 한 문장으로 둔다. 칸을 비우면 링크 없이 저장하는 길을 알려 준다.
export const LINK_FORMAT_ERROR = '링크 칸의 주소를 열 수 없어요. 주소를 고치거나 칸을 비우면 링크 없이 저장돼요.';

export function createPanels(deps) {
  const {$} = deps;
  const getMember = deps.getMember;
  const getCurrent = deps.getCurrent;
  const getSource = deps.getSource;
  const getUploads = deps.getUploads;
  const notify = deps.notify;
  // #876 규칙 3의 한 줄: 다른 트리 이름으로 알린다. 여러 트리면 첫 이름과 나머지 개수로(토스트 한 줄 계약).
  function otherTreesLine(others) {
    const names = (Array.isArray(others) ? others : []).map(tree => displayTreeTitle(String(tree?.title || tree?.subject || '') || '트리'));
    if (!names.length) return '';
    return names.length === 1 ? `'${names[0]}' 트리에도 있어요` : `'${names[0]}' 외 ${names.length - 1}개 트리에도 있어요`;
  }
  const panel = deps.panel;
  // #368: 읽기 전용 안내는 설정 "내 데이터" 묶음으로 연다(옛 내 기록 창 자리).
  const openSettingsData = deps.openSettingsData;
  const requestClose = deps.requestClose;
  const show = deps.show;
  const selection = deps.selection;
  const openFirstJourney = deps.openFirstJourney;
  const openLoginStart = deps.openLoginStart;
  // #425: 순간 추가 한 창의 탭(쉬운 추가·자세한 추가)은 shell/write-panel.mjs가 맡는다.
  const dwrite = deps.writePanel;

  let trashBusy=false, newestDeletion=null;
  const mediaTrashApi=deps.mediaTrashApi??createWorkspaceApi();
  let mediaTrash=[], mediaTrashRequest=0, mediaTrashSubject=null;
  const trashSubject=()=>getSource()==='server'&&getMember()?.snapshot().writable ? getMember().snapshot().subject : null;
  function trashTitle(entry) {
    return (entry.kind==='tree' ? displayTreeTitle(entry.title) : entry.title) || t('trash.untitled');
  }
  function trashMessage(result, action) {
    if(result.ok) {
      if(action==='trashPurge')return t('trash.purged');
      if(result.restoreNotice==='parent_missing')return t('trash.parentMissing');
      if(result.restoreNotice==='path_moments_missing')return t('trash.pathMomentsMissing');
      if(result.restoreNotice==='tree_restored')return t('trash.treeRestored');
      return t('trash.restored');
    }
    const labels=new Map([['trash_not_found','notFound'],['trash_save_pending','savePending'],['revision_conflict','revisionConflict'],['trash_restore_conflict','restoreConflict']]);
    return t(`trash.${labels.get(result.code)||'failed'}`);
  }
  async function changeTrash(member, action, input) {
    if(trashBusy||member!==getMember()||!member?.snapshot().writable) return;
    const subject=trashSubject(), generation=mediaTrashRequest;
    if(input.mediaId&&!subject)return;
    trashBusy=true;
    const list=$('trash-list'), dialog=$('trash-dialog');
    list.setAttribute('aria-busy','true');
    for(const button of list.querySelectorAll('button')) button.disabled=true;
    let result;
    try {
      if(input.mediaId){
        result=await mediaTrashApi.changeMediaTrash(input.mediaId,subject,action==='trashPurge');
        if(result.ok&&result.media?.subject!==subject)result={ok:false};
      }else result=await member.apply(action,input);
    }
    catch { result={ok:false}; }
    finally { trashBusy=false; list.removeAttribute('aria-busy'); }
    if(member!==getMember()||subject!==trashSubject())return;
    const message=trashMessage(result.code==='media_not_found'?{code:'trash_not_found'}:result,action);
    if(input.mediaId&&result.ok&&action==='trashRestore')notifyPrivateAssetChanged(input.mediaName,true);
    if(input.mediaId&&(result.ok||result.code==='media_not_found'))mediaTrash=mediaTrash.filter(entry=>entry.id!==input.mediaId);
    if(dialog.open) {
      renderTrash(message);
      (list.querySelector('button')||dialog.querySelector('[data-close]'))?.focus();
      if(input.mediaId&&generation!==mediaTrashRequest&&subject)void loadMediaTrash(member,subject,++mediaTrashRequest,dialog,message);
    }
    else notify(message,{hold:true});
  }
  function showDeleteUndo(member,deleted) {
    const token={}; newestDeletion=token;
    let clicked=false;
    notify(t('trash.pending'),{hold:true,action:{label:t('trash.undo'),placement:'strip',run:()=>{
      clicked=true;
      void changeTrash(member,'trashRestore',{deleted});
    }}});
    void member.flushPending().then(saved=>{
      const strip=$('undo-feedback');
      if(clicked||newestDeletion!==token||member!==getMember()||!strip||strip.hidden)return;
      if(saved&&member.hasTrashDeletion(deleted)) $('undo-message').textContent=t('trash.deleted');
      else {
        strip.hidden=true;
        notify(t(saved?'trash.notRetained':'trash.savePending'),{hold:true});
      }
    });
  }
  function renderTrash(message='') {
    const list = $('trash-list');
    const entries = [...(getMember()?.state?.()?.trash || []),...(trashSubject()===mediaTrashSubject?mediaTrash:[])];
    list.replaceChildren();
    $('trash-empty').hidden = entries.length > 0;
    $('trash-feedback').textContent=message;
    for (const entry of entries) {
      const row = document.createElement('li');
      const info = document.createElement('span');
      const date = new Date(entry.deletedAt);
      const expires=entry.expiresAt ? Date.parse(entry.expiresAt) : date.getTime()+30*86400000;
      const remaining = Math.max(0, Math.ceil((expires - Date.now()) / 86400000));
      const details = Number.isFinite(date.getTime()) ? `${date.toLocaleDateString()} · ${t('trash.remaining', {days: remaining})}` : '';
      const kindKey = entry.media ? `trash.${entry.kind}` : entry.kind === 'tree' ? 'trash.tree' : entry.kind === 'path' ? 'trash.path' : 'trash.moment';
      info.textContent = `${trashTitle(entry)} · ${t(kindKey)} · ${details}`;
      const input=entry.media?{mediaId:entry.id,mediaName:entry.name}:{trashId:entry.id};
      const restore = document.createElement('button');
      restore.type = 'button'; restore.textContent = t('trash.restore');
      const owner=getMember(), ownerSubject=trashSubject();
      restore.disabled=trashBusy||entry.damaged===true;
      restore.onclick = () => { if(ownerSubject===trashSubject())return changeTrash(owner,'trashRestore',input); };
      const purge = document.createElement('button');
      purge.type = 'button'; purge.textContent = t('trash.purge');
      purge.onclick = async () => {
        const dialog=$('trash-dialog'), opening=mediaTrashRequest;
        if (!(await askAppConfirm(t('trash.purgeConfirm', {title:trashTitle(entry)})))) return;
        if(dialog.open&&opening===mediaTrashRequest&&ownerSubject===trashSubject())await changeTrash(owner,'trashPurge',input);
      };
      purge.disabled=trashBusy;
      row.append(info, restore, purge); list.append(row);
    }
  }
  async function openTrash() {
    const member=getMember();
    if(!member?.snapshot().writable)return;
    const generation=++mediaTrashRequest,subject=trashSubject(),dialog=$('trash-dialog');
    mediaTrash=[];
    mediaTrashSubject=subject;
    renderTrash(subject?t('trash.mediaLoading'):'');
    if(subject)$('trash-empty').hidden=true;
    dialog.showModal();
    if(!subject)return;
    await loadMediaTrash(member,subject,generation,dialog);
  }
  async function loadMediaTrash(member,subject,generation,dialog,message='') {
    const result=await mediaTrashApi.listMediaTrash();
    if(generation!==mediaTrashRequest||member!==getMember()||subject!==trashSubject()||!dialog.open)return;
    if(!result.ok||result.media?.subject!==subject||!Array.isArray(result.media.items)){
      renderTrash(t('trash.mediaFailed'));
      $('trash-empty').hidden=true;
      return;
    }
    mediaTrash=result.media.items.map(item=>({id:item.trashId,media:true,damaged:item.damaged,
      kind:item.damaged?'damagedMedia':item.mime?.startsWith('image/')?'photo':'video',
      name:item.name,title:item.label,deletedAt:item.deletedAt,expiresAt:item.expiresAt}));
    renderTrash(message);
  }
  $('trash-open').onclick = openTrash;

  // 편집기 모드와 폼 기준값은 이 파일이 들고 있는다(셸은 formDirty·treeDirty만 묻는다).
  let editorMode = 'add';
  let restoreEditor = false;
  let formBaseline = '';
  let initializingEditor = false;
  const draftSubject = () => getSource() === 'server' && getMember()?.snapshot().writable ? getMember().snapshot().subject : null;
  const draft = createMomentDraft({form: $('moment-form'), dialog: $('write-panel'), subject: draftSubject, sync: () => { syncEmotionSelect(); updateMediaPreview(); }, notify});
  function beginDraft() {
    const c = window.LT41;
    draft.begin(draftSubject(), c?.tree?.id, editorMode, editorMode === 'edit' ? c?.momentId : parentChoice);
  }
  let parentBaseline = '';
  let treeBaseline = '';
  // #1700: 사진 표지 저장의 비동기 서버 실패는 폼 값이 같아도 닫기 전 확인한다.
  let coverSavePending = false;

  // #1097: 이어짐(이전 순간·새로 이어진 이유·관련 연결)은 저장하기 한 번에 함께 저장한다.
  // 의도 상태: 이전 순간 select 값 + 이유 + 칩으로 고른 관련 연결. 저장이 끝나면 기준값이 된다.
  let intendedLinks = new Set();
  let baselineLinks = [];
  let baselineParentId = '';
  let baselineRelation = '';
  function parentValue() {
    return new URLSearchParams({
      targetId: $('parent-target').value,
      relation: $('parent-relation').value,
      links: [...intendedLinks].sort().join(',')
    }).toString();
  }
  // 닫을 때 물을지 — 열었을 때(마지막 저장)보다 이어짐(이전 순간·이유·관련)이 바뀌었으면 변경으로 본다.
  function parentDirty() {
    if ($('moment-management').hidden) return false;
    const wantLinks = [...intendedLinks].sort().join(',');
    const savedLinks = [...baselineLinks].sort().join(',');
    return $('parent-target').value !== baselineParentId
      || $('parent-relation').value !== baselineRelation
      || wantLinks !== savedLinks;
  }
  // #1097: 머리 한 줄 — 트리 이름 · 담은 날(순간의 날짜). add 모드는 기존 문구를 그대로 둔다.
  function editorContextLine(mode, m) {
    if (mode !== 'edit') return m ? t('momentForm.continueContext', { title: m.title }) : '';
    const treeTitle = displayTreeTitle(String(window.LT41?.tree?.title || window.LT41?.tree?.subject || '') || '트리');
    let dateText = '';
    try { dateText = formatDisplayDate(m.date, memberPrefs(getMember())?.dateStyle) || ''; } catch { dateText = ''; }
    return `${treeTitle} · ${dateText || m.date || ''}`.replace(/ · $/, '');
  }
  // #1097: 이전 순간 썸네일 — YouTube는 썸네일, 사진은 그 주소, 그 밖은 빈 칸(색 사각형은 호출 쪽이 그린다).
  function thumbForMoment(moment) {
    if (!moment?.url || !window.LTMedia?.describe) return '';
    try {
      const info = LTMedia.describe(moment.url);
      if (info.kind === 'youtube' && info.videoId && LTMedia.youtubeThumbUrl) return LTMedia.youtubeThumbUrl(info.videoId, !!info.vertical);
      if (info.kind === 'photo') return moment.url;
    } catch {}
    return '';
  }
  function updateParentPreview() {
    const c = window.LT41;
    const target = c?.tree?.moments.find(moment => moment.id === $('parent-target').value);
    const preview = $('parent-preview');
    preview.replaceChildren();
    const src = thumbForMoment(target);
    if (src) {
      const img = document.createElement('img');
      img.src = src; img.alt = '';
      preview.append(img);
    } else if (target) {
      const mark = document.createElement('span');
      mark.textContent = (target.emotion || target.title || '·').slice(0, 1);
      preview.append(mark);
    }
  }
  // #1097: '이어짐 · 이전 순간 N · 관련 N' — 접힌 칸에서도 지금 연결 상태를 한 줄로 읽힌다.
  function renderContinueSummary() {
    const c = window.LT41;
    const m = c?.tree?.moments.find(moment => moment.id === c?.momentId);
    if (!m || editorMode !== 'edit') { $('continue-summary').textContent = t('momentForm.continueCollapsed'); return; }
    $('continue-summary').textContent = t('momentForm.continueSummary', { prev: m.parentId ? 1 : 0, related: intendedLinks.size });
  }
  function renderRelatedChips() {
    const c = window.LT41;
    const host = $('related-chips');
    host.replaceChildren();
    for (const id of intendedLinks) {
      const moment = c?.tree?.moments.find(item => item.id === id);
      if (!moment) continue;
      const chip = document.createElement('span');
      chip.className = 'related-chip';
      chip.textContent = moment.title;
      const cut = document.createElement('button');
      cut.type = 'button';
      cut.className = 'related-chip-cut';
      cut.setAttribute('aria-label', t('momentForm.unlinkAria', { title: moment.title }));
      cut.textContent = '×';
      cut.onclick = () => { intendedLinks.delete(id); renderRelatedChips(); renderContinueSummary(); };
      chip.append(cut);
      host.append(chip);
    }
    if (!intendedLinks.size) {
      const empty = document.createElement('span');
      empty.className = 'related-chip-empty';
      empty.textContent = t('momentForm.relatedEmpty');
      host.append(empty);
    }
  }
  function fillRelatedOptions() {
    const c = window.LT41;
    const select = $('related-target');
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('momentForm.pick');
    select.append(placeholder);
    for (const other of c?.tree.moments || []) {
      if (other.id === c?.momentId || intendedLinks.has(other.id)) continue;
      const o = document.createElement('option');
      o.value = other.id;
      o.textContent = other.title;
      select.append(o);
    }
  }
  // #425: 더러움은 한 창 두 구역을 모두 본다 — 자세한 추가(폼·연결)와 쉬운 추가(주소를 적고 아직 담지 않음).
  // #453 B: ＋ 순간 추가(쉬운 추가)로 연 창은 자세한 폼의 기준값이 없었다. 탭을 처음 보일 때 기본값을 한 번 채우고
  // 그 상태를 기준값으로 삼아, 아무것도 안 바꿨으면 닫을 때 묻지 않는다.
  function resetDraftForQuick() { draft.end(); resetToAdd(); }
  function startQuickSession() {
    // #462: ＋ 순간 추가는 늘 새 순간이다. 직전에 '이 순간 수정'으로 연 상태(제목 '순간 수정'·그 순간의 값·
    // 수정 전용 묶음)가 남아, 자세한 추가에서 저장하면 그 순간을 고쳐 버리던 것을 여기서 비운다.
    parentChoice = '';
    if (!$('write-panel').open || editorMode === 'edit') resetDraftForQuick();
    formBaseline = '';
    parentBaseline = parentValue();
  }
  function resetToAdd() {
    editorMode = 'add';
    parentChoice = '';
    getUploads()?.reset?.();
    $('moment-form').reset();
    $('editor-board-styles').hidden = true;
    $('editor-restore').hidden = true;
    for (const key of ['cardStyle', 'pinStyle']) if ($('moment-form').elements[key]) $('moment-form').elements[key].disabled = true;
    $('write-panel-title').textContent = t('quickAdd.heading');
    $('write-eyebrow').textContent = t('quickAdd.heading');
    $('relation-label').hidden = false;
    $('relation-hint').hidden = false;
    $('delete-moment').hidden = true;
    $('moment-management').hidden = true;
    intendedLinks = new Set(); baselineLinks = []; baselineParentId = '';
    paintEditorContext('');
    resetAddChoice();
    $('form-error').textContent = '';
    updateMediaPreview();
    paintAddSections();
  }
  // #2626 12: 감정은 드롭메뉴 한 벌(emotion-select.mjs) — 값은 히든 칸 emotion에 둔다.
  // 사용자 감정은 계정 설정(prefs.customEmotions)에 저장돼 다음부터 함께 보인다.
  // #3209: 느낌을 고르지 않은 순간을 고칠 때만 '아직 고르지 않음'이 한 줄 보인다. 추가 창은 지금 그대로다.
  let emotionUnpicked = false;
  const emotionMenu = mountEmotionSelect({
    emptyLabel: () => emotionUnpicked ? t('emotion.unpicked') : '',
    select: $('emotion-select'),
    getCustomEmotions: () => { try { return memberPrefs(getMember())?.customEmotions || []; } catch { return []; } },
    addCustomEmotion: (name) => {
      const member = getMember();
      if (!member?.apply) throw new Error(t('emotion.cannotSave'));
      const next = normalizeCustomEmotions([...(memberPrefs(member)?.customEmotions || []), name]);
      member.apply('setPrefs', {customEmotions: next});
      if (window.LT41) window.LT41.prefs = memberPrefs(member);
    },
    getValue: () => $('moment-form')?.elements?.emotion?.value || '',
    setValue: (value) => {
      const input = $('moment-form')?.elements?.emotion;
      if (input) input.value = value;
      draft.capture();
    },
  });
  const stageDate = mountStageDateInput($('moment-form')?.elements?.date, {
    getDateStyle: () => { try { return memberPrefs(getMember())?.dateStyle || 'dot'; } catch { return 'dot'; } },
  });
  function syncEmotionSelect() { emotionMenu.refresh(); stageDate.sync(); }
  function onWriteTab(tab) {
    if (tab !== 'detailed' || formBaseline) return;
    if (initializingEditor) return;
    const form = $('moment-form');
    if (!form.elements.date.value) { form.elements.date.value = localDateOnly(); $('stage-date-hint').hidden = false; } // #547: 기기의 오늘(UTC 아님); #627: 자동으로 채운 무대 날짜에는 안내를 붙인다
    if (!form.elements.emotion.value) form.elements.emotion.value = '설렘';
    stageDate.sync();
    formBaseline = new URLSearchParams(new FormData(form)).toString();
    parentBaseline = parentValue();
    // #2788: 이어짐 칸은 '이어서 추가'로 고른 앞 순간이 있을 때만 보인다. 위 단추로 연 창에는 지난 이어짐을 보이지 않는다.
    if (!addTreeId) addTreeId = defaultAddTreeId();
    paintAddSections();
    if ($('write-panel').open) beginDraft();
  }
  function detailedDirty() {
    return $('write-panel').open && $('write-easy').hidden
      && (new URLSearchParams(new FormData($('moment-form'))).toString() !== formBaseline || parentDirty());
  }
  function formDirty() {
    return $('write-panel').open
      && (new URLSearchParams(new FormData($('moment-form'))).toString() !== formBaseline || parentDirty());
  }
  function treeDirty() {
    if (!$('tree-manager').open) return false;
    const formChanged = new URLSearchParams(new FormData($('tree-form'))).toString() !== treeBaseline;
    const sync = getMember()?.snapshot?.();
    const coverNotSaved = coverSavePending && sync?.dirty === true &&
      ['offline','rejected','conflict','throttled','login'].includes(sync.phase);
    return formChanged || coverNotSaved;
  }

  // 2026-11-08 책 오른쪽 페이지 '다음 순간 추가': 부모가 될 순간을 지정해 편집기를 연다.
  // 선택 순간을 부모로 쓰는 기존 경로(선택 순간 + '순간 추가')와 같은 저장 계약이며, 부모만 명시한다.
  let parentChoice = '';
  // '가' 결정(2026-11-15, 지도 #601): 자세한 추가에서 사용자가 이전 순간을 고르지 않으면(책의 '다음 순간 추가'처럼
  // 부모를 정해 열지 않았으면) 첫 순간이 아니라 가장 최근 순간 다음에 잇는다. 고른 이전 순간은 그대로다.
  // #2788: 저장할 트리는 '어느 트리에 넣을까요?' 칩이 정한다(처음 값은 지난번에 넣은 트리). 이어짐을 고르지 않으면
  //  화면에는 이어짐을 보이지 않고, 저장은 도메인 규칙(트리마다 시작 순간 하나)대로 그 트리의 가장 최근 순간 뒤에 둔다.
  function addParentMomentId() {
    const c = window.LT41;
    const tree = addTree();
    if (parentChoice && tree?.moments?.some(moment => moment.id === parentChoice)) return parentChoice;
    return (tree && latestMomentId(tree)) || (tree && tree === c?.tree ? c?.momentId : '') || '';
  }
  let addTreeId = '';
  let addNewTree = false;
  let showAllTrees = false;
  function addTrees() {
    let trees = [];
    try { trees = (getMember()?.state?.()?.trees || []).filter(tree => tree?.id); } catch { trees = []; }
    const current = window.LT41?.tree;
    if (current?.id && !trees.some(tree => tree.id === current.id)) trees = [current, ...trees];
    return trees;
  }
  function addTree() {
    const current = window.LT41?.tree || null;
    if (!addTreeId || addTreeId === current?.id) return current;
    return addTrees().find(tree => tree.id === addTreeId) || current;
  }
  // #2830: 쉬운 추가와 같은 이름 규칙(기본 이름 '모아둔 순간'만 번역, 사용자가 바꾼 이름은 그대로).
  // #2945/#2883: 트리를 고르지 않았을 때만 분류 이름 '모아둔 순간'을 쓴다.
  function addTreeName(tree) { return tree ? displayTreeTitle(quickTreeName(tree, t('shell.tree'))) : t('quickAdd.inbox'); }
  function defaultAddTreeId() {
    const current = window.LT41?.tree?.id || '';
    if (parentChoice) return current;
    const last = readLastPlace();
    const trees = addTrees();
    if (last && trees.some(tree => tree.id === last)) return last;
    return current || trees[0]?.id || '';
  }
  function rememberAddTree(treeId) {
    rememberPlace(treeId);
    // #2924: 담을 때 보던 화면 트리도 함께 남긴다 — 쉬운 추가가 새로고침 뒤에도 '옮겨 감'을 가릴 수 있게.
    rememberPlaceOrigin(getCurrent?.() === 'src064-orbit.html' ? '' : (window.LT41?.tree?.id || ''));
  }
  // 창을 닫거나 저장하면 이어짐·고른 트리를 지운다 — 다음 열림이 지난 '이어서' 정보를 들고 오지 않게.
  function resetAddChoice() {
    parentChoice = '';
    addTreeId = '';
    addNewTree = false;
    showAllTrees = false;
    const name = $('editor-new-tree-name');
    if (name) name.value = '';
  }
  function parentMoment() {
    if (editorMode !== 'add' || !parentChoice) return null;
    return addTree()?.moments?.find(moment => moment.id === parentChoice) || null;
  }
  function paintContinue() {
    const parent = parentMoment();
    const box = $('editor-continue');
    if (box) box.hidden = !parent;
    paintEditorParentSummary(parent);
  }
  function removeContinue() {
    parentChoice = '';
    const relation = $('moment-form').elements.relation;
    if (relation) relation.value = '';
    paintAddSections();
    draft.capture();
  }
  // #2788 후속: 칩은 쉬운 추가·찾아서 추가와 같은 부품(place-chips.mjs)으로 그린다. 모아둔 순간이 있으면 맨 앞이다.
  function renderTreeChips() {
    const box = $('editor-tree-pick');
    if (!box) return;
    box.hidden = editorMode !== 'add';
    if (box.hidden) return;
    const trees = addTrees().map(tree => ({ id: tree.id, inbox: tree.inbox === true, name: addTreeName(tree), count: tree.moments?.length || 0 }));
    const chosen = addNewTree ? NEW_PLACE : addTree()?.id || '';
    const { rows, folded } = placeRows(trees, { chosen, showAll: showAllTrees, withInbox: false });
    renderPlaceChips($('editor-tree-chips'), {
      doc: document, rows, folded, chosen,
      labels: { inbox: t('quickAdd.inbox'), inboxMarked: t('momentAdd.inboxMarked'), more: t('momentAdd.moreTrees'), newTree: t('momentAdd.newTreeChip') },
      onPick: id => pickAddTree(id === NEW_PLACE ? '' : id),
      onMore: () => { showAllTrees = true; renderTreeChips(); }
    });
    $('editor-new-tree').hidden = !addNewTree;
  }
  function pickAddTree(id) {
    if (!id) { addNewTree = true; if (parentChoice) removeContinue(); }
    else {
      addNewTree = false;
      if (id !== addTree()?.id && parentChoice) removeContinue();
      addTreeId = id;
    }
    paintAddSections();
    const target = addNewTree ? $('editor-new-tree-name') : document.querySelector?.(`#editor-tree-chips [data-place-id="${CSS.escape(id)}"]`);
    target?.focus?.();
  }
  function renderLinkPrev() {
    const box = $('editor-link-prev');
    if (!box) return;
    const tree = addTree();
    const moments = tree?.moments || [];
    box.hidden = editorMode !== 'add' || !!parentChoice || addNewTree || tree?.inbox === true || !moments.length; // #2788: 모아둔 순간은 잇지 않는다
    if (box.hidden) { box.open = false; return; }
    const select = $('editor-link-prev-select');
    select.replaceChildren();
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('momentAdd.linkPrevPick');
    select.append(placeholder);
    for (const moment of [...moments].reverse()) {
      const option = document.createElement('option');
      option.value = moment.id;
      option.textContent = moment.title || t('trash.untitled');
      select.append(option);
    }
  }
  function rangeText(seconds) { return formatTimecode(seconds); }
  function currentRange() {
    const form = $('moment-form');
    const startText = String(form.elements.startSeconds?.value || '').trim();
    const endText = String(form.elements.endSeconds?.value || '').trim();
    const start = startText ? parseTimecode(startText) : 0;
    const end = endText ? parseTimecode(endText) : null;
    return {startText, start, end};
  }
  function renderSceneSummary() {
    const line = $('segment-summary');
    if (!line) return;
    const {startText, start, end} = currentRange();
    if (start === null || (end !== null && !(end > start))) { line.textContent = ''; return; }
    if (end !== null) line.textContent = t('momentAdd.summaryRange', {start: rangeText(start), length: end - start, end: rangeText(end)});
    else if (startText) line.textContent = t('momentAdd.summaryFrom', {start: rangeText(start)});
    else line.textContent = t('momentAdd.summaryWhole');
  }
  function renderSaveSummary() {
    const line = $('editor-save-summary');
    if (!line) return;
    line.hidden = editorMode !== 'add';
    if (line.hidden) return;
    const name = addNewTree ? String($('editor-new-tree-name')?.value || '').trim() : addTreeName(addTree());
    if (addNewTree) { line.textContent = name ? t('momentAdd.saveLineNewTree', {tree: name}) : t('momentAdd.newTreeNeeded'); return; }
    const {startText, start, end} = currentRange();
    const ranged = !$('range-fields')?.hidden && start !== null;
    if (ranged && end !== null && end > start) line.textContent = t('momentAdd.saveLineRange', {tree: name, start: rangeText(start), length: end - start});
    else if (ranged && startText) line.textContent = t('momentAdd.saveLineFrom', {tree: name, start: rangeText(start)});
    else line.textContent = t('momentAdd.saveLine', {tree: name});
  }
  function paintAddSections() {
    if (editorMode === 'add' && !addTreeId) addTreeId = defaultAddTreeId();
    renderTreeChips();
    paintContinue();
    renderLinkPrev();
    renderSceneSummary();
    renderSaveSummary();
  }
  // #2788 후속: 쉬운 추가의 '→ 자세한 추가'가 고른 곳을 그대로 넘긴다(기존 트리 id·모아둔 순간·새 트리와 그 이름).
  function prepareAddPlace({ treeId = '', newTree = false, newTreeName = '' } = {}) {
    if (editorMode !== 'add') return;
    parentChoice = '';
    if (newTree) {
      addNewTree = true;
      const name = $('editor-new-tree-name');
      if (name) name.value = String(newTreeName || '');
    } else if (treeId && addTrees().some(tree => tree.id === treeId)) {
      addNewTree = false;
      addTreeId = treeId;
    }
    paintAddSections();
    draft.capture();
  }
  function prepareAddParent(parentId = '') {
    const c = window.LT41;
    parentChoice = parentId && c?.tree?.moments.some(moment => moment.id === parentId) ? parentId : '';
  }
  function applyEditorMode(mode, parentId = '') {
    const uploads = getUploads();
    if (uploads.busy) {
      notify('파일 전송을 마치거나 취소한 뒤 작업을 바꿔 주세요.');
      return;
    }
    draft.capture();
    uploads.reset();
    const c = window.LT41;
    prepareAddParent(mode === 'add' ? parentId : '');
    if (mode === 'add') { addTreeId = ''; addNewTree = false; showAllTrees = false; addTreeId = defaultAddTreeId(); }
    const m = mode === 'add'
      ? addTree()?.moments?.find(moment => moment.id === addParentMomentId())
      : c?.tree.moments.find(moment => moment.id === c.momentId);
    if (!m && !(mode === 'add' && addTree()?.moments?.length === 0)) {
      notify(t('momentForm.selectMomentFirst'));
      return;
    }
    draft.end();
    editorMode = mode;
    // #425: 같은 창이다. 더하기는 위쪽 탭 [쉬운 추가 | 자세한 추가]가 있고, 수정은 탭 없이 제목만 '순간 수정'.
    $('write-panel-title').textContent = mode === 'edit' ? t('momentForm.titleEdit') : t('quickAdd.heading');
    $('write-eyebrow').textContent = mode === 'edit' ? t('momentForm.eyebrowEdit') : t('quickAdd.heading');
    dwrite.setTabsVisible(mode !== 'edit');
    initializingEditor = true;
    try { if (mode !== 'edit') dwrite.show('detailed'); } finally { initializingEditor = false; }
    const form = $('moment-form');
    form.reset();
    $('editor-board-styles').hidden = mode !== 'edit';
    $('editor-restore').hidden = mode !== 'edit';
    for (const key of ['cardStyle', 'pinStyle']) {
      const field = form.elements[key];
      if (!field) continue;
      field.disabled = mode !== 'edit';
      for (const option of [...field.options]) if (option.dataset.legacy) option.remove();
      const value = mode === 'edit' ? m[key] || '' : '';
      if (value && ![...field.options].some(option => option.value === value)) {
        const option = document.createElement('option'); option.textContent = value; option.value = value; option.dataset.legacy = '1'; field.add(option);
      }
      field.value = value;
    }
    $('relation-label').hidden = mode !== 'add';
    $('relation-hint').hidden = mode !== 'add';
    $('delete-moment').hidden = mode !== 'edit';
    for (const name of ['title', 'note', 'emotion', 'date', 'url', 'relation']) form.elements[name].value = mode === 'edit' ? m[name] || '' : name === 'emotion' ? '설렘' : name === 'date' ? localDateOnly() : ''; // #547: 기기의 오늘
    emotionUnpicked = mode === 'edit' && !m.emotion;
    syncEmotionSelect();
    // #792: 시작·끝 구간 칸 — 고치기는 저장된 초를 시간 표기로 되돌려 채우고, 추가는 빈 칸(주소의 t=는 미리보기에서 채운다).
    if (form.elements.startSeconds) form.elements.startSeconds.value = mode === 'edit' && m.startSeconds !== undefined && m.startSeconds !== null ? formatTimecode(m.startSeconds) : '';
    if (form.elements.endSeconds) form.elements.endSeconds.value = mode === 'edit' && m.endSeconds !== undefined && m.endSeconds !== null ? formatTimecode(m.endSeconds) : '';
    // #627: 추가 모드는 날짜를 자동으로 채워 두므로 무대 날짜 안내를 보인다; 수정 모드의 날짜는 이미 정해진 값이다.
    $('stage-date-hint').hidden = mode !== 'add';
    // #1097: 제목은 접지 않는다 — 제목·감정·무대 날짜가 항상 보인다(#638의 접힘 불편을 그대로 없앤다).
    paintEditorContext(mode === 'edit' ? editorContextLine(mode, m) : '');
    $('form-error').textContent = '';
    $('moment-management').hidden = mode !== 'edit';
    // #1097: 이어짐은 390에서는 접힌 칸으로, 그보다 큰 화면에서는 열린 상태로 연다.
    try { $('moment-management').open = !(window.matchMedia && window.matchMedia('(max-width: 780px)').matches); } catch { $('moment-management').open = true; }
    const parent = mode === 'edit' && m.parentId ? c.tree.moments.find(moment => moment.id === m.parentId) : null;
    const reparenting = mode === 'edit' && m.parentId !== null;
    $('parent-current').textContent = mode !== 'edit' ? '' : parent ? t('momentForm.parentCurrent', { title: parent.title }) : t('momentForm.treeStart');
    $('parent-target').replaceChildren();
    $('parent-target').disabled = !reparenting;
    $('parent-relation').disabled = !reparenting;
    if (reparenting) {
      for (const other of parentCandidates(c.tree, m.id)) {
        const o = document.createElement('option');
        o.value = other.id; o.textContent = other.title;
        $('parent-target').append(o);
      }
      $('parent-target').value = m.parentId; $('parent-relation').value = m.relation || '';
    } else $('parent-relation').value = '';
    baselineParentId = mode === 'edit' ? (m.parentId || '') : '';
    baselineRelation = mode === 'edit' ? (m.relation || '') : '';
    baselineLinks = mode === 'edit' ? [...(m.links || [])] : [];
    intendedLinks = new Set(baselineLinks);
    renderRelatedChips();
    fillRelatedOptions();
    updateParentPreview();
    renderContinueSummary();
    updateMediaPreview();
    paintAddSections();
    formBaseline = new URLSearchParams(new FormData(form)).toString();
    parentBaseline = parentValue();
    return true;
  }

  function setEditorMode(mode, parentId = '') {
    if (formDirty() && !restoreEditor) return false;
    if (applyEditorMode(mode, parentId) && $('write-panel').open) beginDraft();
    return true;
  }

  async function openEditor(requestedMode, parentId = '') {
    // #1443 2단계: 방문 읽기 전용 신호 하나로 모든 편집 시작을 막는다(화면마다 숨기지 않는다).
    if (isVisitMode()) { notify('방문 중에는 기록을 읽기만 할 수 있어요.'); return; }
    // #1922 21: 창을 닫았다 같은 주소로 다시 열어도 지난 미리보기를 그대로 쓰지 않는다.
    previewUrl = null;
    if (!getMember()?.snapshot().owned) {
      openLoginStart('new-tree'); return;
    }
    // #453 A: 예시를 둘러보는 중이면 로그인 화면 대신 내 기록으로 돌아와 같은 동작을 이어 간다.
    if (getSource() !== 'server') { deps.resumeMember?.(requestedMode === 'edit' ? 'write' : requestedMode || 'write'); return; }
    if (!getMember().snapshot().writable) {
      notify('서버 편집 연결이 아직 준비되지 않았어요. 기록은 안전하게 읽을 수 있습니다.'); openSettingsData?.(); return;
    }
    const mode = ['new', 'add', 'edit'].includes(requestedMode) ? requestedMode : window.LT41 ? 'add' : 'new';
    if (mode === 'new') { openFirstJourney(); return; }
    if (formDirty() && !restoreEditor && !(await askAppConfirm('현재 입력을 비우고 작업을 바꿀까요?'))) return;
    const applied = applyEditorMode(mode, parentId);
    // 열 때마다 보이는 화면을 다시 읽는다 — 주소창·키보드 상태가 바뀌어도 창 위끝이 어긋나지 않게.
    dwrite?.syncViewport?.();
    panel('write-panel');
    if (applied) beginDraft();
    // #898: 창을 열 때는 맨 위부터 — 쉬운 추가에서 내용을 읽다가 '지금 다듬기'로 넘어오면 스크롤이 중간에 남고,
    // 초점을 노트 칸으로 옮기는 것만으로도 창이 스크롤된다. 초점을 준 뒤에 맨 위로 되돌린다.
    queueMicrotask(() => { if (draft.canSubmit()) $('moment-form').elements.note.focus(); $('write-panel').scrollTop = 0; });
  }

  // #380 5번: 표지를 정하는 방법은 한 줄에서 하나만 고른다(첫 순간(기본)·순간에서·디자인·사진).
  // 고른 방법의 내용만 아래에 보이고, 저장에는 고른 방법(coverMode)을 함께 넘긴다.
  function treeCoverMode() {
    const form = $('tree-form');
    const value = form.elements.coverMode?.value || 'basic';
    return ['basic', 'moment', 'design', 'photo'].includes(value) ? value : 'basic';
  }
  function firstMomentId(tree) {
    const moments = [...(tree?.moments || [])].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    return moments[0]?.id || '';
  }
  // #2956: 표지를 디자인에서 다른 방법으로 바꾸면 고른 디자인도 기본(빈 값)으로 돌린다(저장 값·화면 둘 다).
  function resetTreeCoverDesign() {
    for (const radio of $('tree-form').elements.coverDesign || []) radio.checked = radio.value === '';
  }
  function changeTreeCoverMethod() {
    showTreeCoverMethod();
    if (treeCoverMode() !== 'design') { resetTreeCoverDesign(); updateTreeCoverHint(); }
  }
  function showTreeCoverMethod() {
    const mode = treeCoverMode();
    $('tree-cover-moment-box').hidden = !(mode === 'moment' || mode === 'photo');
    $('tree-design').hidden = mode !== 'design';
    // #2022: 올리기가 꺼져 있으면 사진 표지 트리를 열어도 '사진 올려서 만들기' 칸은 펼치지 않는다.
 $('tree-cover-upload').hidden = mode !== 'photo' || !uploadsEnabled();
    updateTreeCoverHint();
  }
  function updateTreeCoverHint() {
    const c = window.LT41, mode = treeCoverMode(), tree = c?.tree;
    const selected = tree?.moments.find(m => m.id === $('tree-cover').value);
    // 디자인 줄은 disabled로 막지 않는다 — 막으면 라디오가 전송에서 빠져 저장할 때 고른 디자인이 지워진다.
    const photoCover = !!selected && LTMedia.describe(selected.url || '').kind === 'photo';
    $('tree-photo-cover').hidden = !((mode === 'photo' || mode === 'moment') && photoCover);
    if (mode === 'basic') {
      const first = tree?.moments.find(m => m.id === firstMomentId(tree));
      $('tree-cover-hint').textContent = first
        ? t('treeManager.hintBasicFirst', { title: first.title })
        : t('treeManager.hintBasicEmpty');
      return;
    }
    if (mode === 'design') {
      const design = $('tree-form').elements.coverDesign?.value || '';
      $('tree-cover-hint').textContent = design ? t('treeManager.hintDesignPick') : t('treeManager.hintDesignDefault');
      return;
    }
    if (mode === 'photo') {
      // #2022: 올리기가 꺼져 있으면 올리기 안내 없이, 지금 표지로 쓰는 사진만 알린다.
      $('tree-cover-hint').textContent = !uploadsEnabled() ? (photoCover ? t('treeManager.hintPhotoMoment') : '') : (photoCover ? t('treeManager.hintPhotoUploaded') : t('treeManager.hintPhotoUpload'));
      return;
    }
    if (!selected) {
      $('tree-cover-hint').textContent = t('treeManager.hintMomentPick');
      return;
    }
    const media = LTMedia.describe(selected.url || '');
    $('tree-cover-hint').textContent = media.kind === 'photo' ? t('treeManager.hintMomentPhoto', { title: selected.title }) : t('treeManager.hintMomentText', { title: selected.title });
  }
  function fillTreeCoverOptions(tree) {
    // #256-3 2단계: 책 표지 선택지는 이 함수 한 곳에서 채운다(창 열기·새 사진 표지 만들기 뒤 다시 채우기 공용).
    $('tree-cover').replaceChildren();
    const fallback = document.createElement('option');
    fallback.value = ''; fallback.textContent = t('treeManager.coverMomentNone');
    $('tree-cover').append(fallback);
    for (const moment of tree.moments) {
      const option = document.createElement('option'), media = LTMedia.describe(moment.url || '');
      option.value = moment.id;
      option.textContent = `${moment.title} · ${media.kind === 'photo' ? t('label.type.photo') : media.kind === 'video' ? t('label.type.video') : media.kind === 'youtube' ? 'YouTube' : media.kind === 'link' ? t('label.type.link') : t('home.mediaKindRecord')}`;
      $('tree-cover').append(option);
    }
  }
  function openTreeManager() {
    if (getSource() !== 'server' || !getMember()?.snapshot().owned || !getMember().snapshot().writable || !window.LT41) {
      notify(t('treeManager.needLoad')); return;
    }
    const tree = window.LT41.tree, form = $('tree-form');
    form.elements.title.value = tree.title;
    if(form.elements.openView)form.elements.openView.value = tree.openView || 'tree';
    form.elements.subject.value = tree.subject === '모아둔 순간' ? '' : tree.subject;
    fillTreeCoverOptions(tree);
    $('tree-cover').value = tree.coverMomentId || firstMomentId(tree);
    // #256-3 2단계: 새 사진 표지 만들기는 로그인·서버 기록에서만 보인다(방법 '사진'을 골랐을 때만 보인다).
    // #314: 이전 책에서 고르던 파일·전송 결과 안내가 새 책 창에 남지 않게 업로드 상태를 비운다.
    coverUploads.reset();
    $('tree-cover-title').value = '';
    // #314: RadioNodeList.value = ''는 이전에 체크된 라디오를 해제하지 않는다(Chrome 실측).
    // 모르는 값은 도메인 규칙에 정리되므로, 저장값(없으면 지금 규칙)과 같은 라디오만 checked로 둔다.
    const mode = coverModeOf(tree);
    for (const radio of form.elements.coverMode || []) radio.checked = radio.value === mode;
    const design = tree.coverDesign || '';
    for (const radio of form.elements.coverDesign || []) radio.checked = radio.value === design;
    $('tree-form-error').textContent = '';
    showTreeCoverMethod();
    treeBaseline = new URLSearchParams(new FormData(form)).toString();
    coverSavePending = false;
    panel('tree-manager');
    queueMicrotask(() => form.elements.title.focus());
  }

  // 편집기가 미리보기에서 받아 둔 영상 제목(#344). videoTitleCache는 같은 영상을 다시 열 때 요청을 줄인다.
  const videoTitleCache = new Map();
  let editorVideoTitle = '';
  let editorVideoUrl = '';
  // #2672: 자동으로 채운 제목을 기억한다 — 사용자가 직접 쓴 제목은 덮지 않고, 자동으로 채운 것만 다음 주소에서 바꾼다.
  let editorAutoTitle = '', editorLastUrl = '';
  // #791: 틱톡 주소를 넣으면 서버 oEmbed 프록시로 영상 정보(제목·번호·썸네일)를 받아 둔다. 저장 때 platform·videoId·영상 정보로 함께 넘긴다.
  let editorTiktokMeta = null;
  let editorTiktokUrl = '';
  // #791 2단계: 비메오도 같은 방식으로 받는다. 비공개면 blocked를 적어 두고 저장에서 막는다.
  let editorVimeoMeta = null;
  let editorVimeoUrl = '';
  // #792 2단계: 영상을 보다가 지금 위치를 담는 재생기 연결. 주소·제목이 바뀌면 끊고 새로 잇는다.
  let segmentToken = 0, segmentPlayer = null, segmentCapture = null;
  function hideSegmentCapture() {
    segmentToken += 1;
    try { segmentCapture?.destroy?.(); } catch {}
    segmentCapture = null;
    const block = $('segment-capture');
    if (block) block.hidden = true;
    paintChapters(0, false);
    const status = $('segment-status');
    if (status) { status.hidden = true; status.textContent = ''; }
  }
  function segmentChanged() { renderSceneSummary(); renderSaveSummary(); draft.capture(); }
  // #2788: 영상 챕터(와 다른 팬이 고른 장면)는 접어 둔다 — '영상 챕터에서 시작 시간 고르기 (N개)'.
  function paintChapters(count = 0, chapters = false) {
    const box = $('segment-chapters');
    if (!box) return;
    box.hidden = !count;
    if (!count) { box.open = false; return; }
    $('segment-chapters-summary').textContent = t(chapters ? 'momentAdd.chapters' : 'momentAdd.scenes', {count});
  }
  function resetSegmentCapture() {
    hideSegmentCapture();
    try { segmentPlayer?.destroy?.(); } catch {}
    segmentPlayer = null;
  }
  async function attachSegmentPlayer(frame) {
    resetSegmentCapture();
    const token = segmentToken;
    const block = $('segment-capture');
    if (block) block.dataset.segmentState = 'loading';
    try {
      const YT = await loadYouTubeIframeApi();
      if (token !== segmentToken || !frame?.isConnected) return;
      const player = new YT.Player(frame, {
        events: {
          onReady: () => {
            if (token !== segmentToken || !frame.isConnected) return;
            segmentPlayer = player;
            try { videoLength = Number(player.getDuration?.()) || 0; } catch { videoLength = 0; }
            paintVideoRow();
            segmentCapture = createSegmentCapture({player, form: $('moment-form'), scope: document, onChange: segmentChanged, onScenes: paintChapters, videoId: player.getVideoData?.().video_id || ''});
            if (block) { block.hidden = !segmentCapture; block.dataset.segmentState = segmentCapture ? 'ready' : 'no-ui'; }
          },
          // 재생할 수 없는 영상(권한·삭제·오류 153 등)은 단추를 숨기고 글자 입력만 남긴다.
          onError: (event) => {
            if (token !== segmentToken) return;
            if (block) block.dataset.segmentState = 'error:' + (event?.data ?? 'unknown');
            const mediaStatus = $('url-media-preview').querySelector('.lt-media-status') || $('moment-media-status');
            if (mediaStatus) mediaStatus.textContent = t('momentForm.videoNoPlay');
            hideSegmentCapture();
          }
        }
      });
      segmentPlayer = player;
    } catch (error) {
      if (token === segmentToken) {
        if (block) block.dataset.segmentState = 'catch:' + String(error?.message || error).slice(0, 120);
        const mediaStatus = $('url-media-preview').querySelector('.lt-media-status') || $('moment-media-status');
        if (mediaStatus) mediaStatus.textContent = t('momentForm.videoNoPlay');
        hideSegmentCapture();
      }
    }
  }
  $('url-media-preview').addEventListener('lt41:media-playing', (event) => {
    const frame = event.detail?.frame;
    if (frame) void attachSegmentPlayer(frame);
  });
  // #1097: '영상 바꾸기'는 눌렀을 때만 링크·올리기·보관 파일 선택을 펼친다(닫힌 상태가 기본).
  // #1580: 입력 위에서 이어지는 순간의 작은 영상 표지·제목을 한 줄로 보여 준다.
  // #2626 9: 안내 줄은 한 줄 고정 — 넘치면 CSS가 '…'로 자르고 전체는 title에 둔다.
  function paintEditorContext(text) {
    const el = $('editor-context');
    if (!el) return;
    el.textContent = text;
    if (text) el.title = text; else el.removeAttribute?.('title');
  }
  // #2788: 이어짐 칸의 앞 순간 — 작은 표지·제목·트리·날짜 한 줄.
  function paintEditorParentSummary(parent) {
    const box = $('editor-parent-summary');
    if (!box) return;
    box.hidden = !parent;
    if (!parent) return;
    const title = $('editor-parent-title');
    if (title) title.textContent = parent.title || t('trash.untitled');
    let dateText = '';
    try { dateText = formatDisplayDate(parent.date, memberPrefs(getMember())?.dateStyle) || parent.date || ''; } catch { dateText = parent.date || ''; }
    const meta = $('editor-parent-meta');
    if (meta) meta.textContent = [addTreeName(addTree()), dateText].filter(Boolean).join(' · ');
    let image = '';
    try { image = parent.url ? LTMedia.describe(parent.url)?.loadUrl || '' : ''; } catch {}
    const thumb = $('editor-parent-thumb'), fallback = $('editor-parent-fallback');
    if (thumb) { thumb.hidden = !image; thumb.src = image; }
    if (fallback) { fallback.hidden = !!image; fallback.textContent = (parent.title || t('label.type.moment')).slice(0, 1); }
  }
  // #2788 후속: 자세한 추가의 영상은 작은 한 줄로 연다 — 썸네일 + 제목(두 줄 말줄임) + 채널 + '▶ 크게 보기'.
  // 큰 재생기·'▶ 재생'·원본 열기 줄은 '크게 보기'를 눌렀을 때만 펼친다(1280×800 첫 화면에서 담을 곳이 보이게).
  // 길이는 받아 온 정보에 없어서, 재생기를 펼쳐 길이를 알게 된 뒤에만 붙인다.
  let videoMetaUrl = '';
  let videoExpanded = false;
  let videoMeta = null;
  let videoLength = 0;
  const VIDEO_KINDS = new Set(['youtube', 'tiktok', 'vimeo', 'video']);
  function compactVideo(info, url) { return editorMode === 'add' && !!url && VIDEO_KINDS.has(info?.kind); }
  function lengthText(seconds) {
    const total = Math.round(Number(seconds) || 0);
    return total > 0 ? formatTimecode(total) : '';
  }
  function paintVideoMeta(url, meta) {
    videoMetaUrl = url;
    videoMeta = meta || null;
    paintVideoRow();
  }
  function paintVideoRow() {
    const row = $('editor-video-row');
    const large = $('editor-video-large');
    if (!row || !large) return;
    const url = $('moment-form').elements.url.value;
    let info = null;
    try { info = LTMedia.describe(url); } catch { info = null; }
    const compact = compactVideo(info, url);
    row.hidden = !compact;
    large.hidden = compact && !videoExpanded;
    const expand = $('editor-video-expand');
    if (expand) {
      expand.setAttribute('aria-expanded', String(videoExpanded));
      expand.textContent = t(videoExpanded ? 'momentAdd.collapse' : 'momentAdd.expand');
    }
    if (!compact) return;
    const meta = videoMetaUrl === url ? videoMeta : null;
    const title = String(meta?.title || '').trim() || info?.label || '';
    $('editor-video-title').textContent = title;
    $('editor-video-title').title = title;
    $('editor-video-channel').textContent = [String(meta?.channel || '').trim(), lengthText(videoLength)].filter(Boolean).join(' · ');
    const thumb = $('editor-video-thumb');
    const image = info?.kind === 'youtube' ? info.loadUrl || '' : String(meta?.thumbnail || '');
    if (thumb) {
      if (image && thumb.getAttribute('src') !== image) thumb.src = image;
      thumb.hidden = !image;
    }
  }
  function toggleVideoLarge() {
    videoExpanded = !videoExpanded;
    paintVideoRow();
    if (videoExpanded) $('editor-video-large')?.scrollIntoView?.({block: 'nearest'});
  }
  // #1097: 영상 아래 한 줄 — 크게 보기·YouTube에서 열기(원본 링크는 맞는 이름으로). 영상 안의 중복 단추는 없다.
  function renderMediaActions(info, url, title) {
    const host = $('moment-media-open');
    host.replaceChildren();
    if (!url || info.kind === 'none' || info.kind === 'invalid') return;
    if (!compactVideo(info, url) && (info.kind === 'youtube' || info.kind === 'video' || info.kind === 'tiktok' || info.kind === 'vimeo')) {
      const expand = document.createElement('button');
      expand.type = 'button';
      expand.className = 'moment-media-expand';
      expand.textContent = t('momentAdd.expand');
      expand.onclick = () => { try { window.LTMedia?.openLightbox?.(url, title || ''); } catch {} };
      host.append(expand);
    }
    if (info.openUrl) {
      const open = document.createElement('a');
      open.href = info.openUrl;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      open.referrerPolicy = 'no-referrer';
      open.textContent = (info.kind === 'youtube' ? t('momentForm.openYoutube') : info.kind === 'tiktok' ? openOnText('tiktok') : info.kind === 'vimeo' ? openOnText('vimeo') : t('momentForm.openOriginal')) + ' ↗';
      host.append(open);
    }
  }
  // #1922 21: 미리보기는 주소가 바뀔 때만 새로 만든다. 제목을 한 글자 칠 때마다 다시 만들면
  // 그 안에서 틀어 둔 영상이 끊긴다(같은 주소면 같은 미리보기다).
  let previewUrl = null;
  // #2672: 받아 둔 영상 제목을 제목 칸이 비었을 때만 채운다(사용자가 쓴 제목은 그대로 둔다).
  function localizedGeneratedTitle(url) {
    try {
      const raw = autoTitleFor(url);
      const host = new URL(url).hostname.replace(/^www\./, '');
      return displayGeneratedMomentTitle(raw, 'link', host);
    } catch { return ''; }
  }
  function fillEditorTitle(title) {
    const text = String(title || '').trim().slice(0, 80);
    if (!text) return;
    const input = $('moment-form').elements.title;
    if (!input) return;
    if (!input.value.trim() || input.value === editorAutoTitle) { input.value = text; editorAutoTitle = text; }
  }
  function updateMediaPreview() {
    resetSegmentCapture();
    const form = $('moment-form'), url = form.elements.url.value, info = LTMedia.describe(url);
    if (url !== editorLastUrl) {
      editorLastUrl = url;
      videoExpanded = false;
      videoLength = 0;
      // 지난 영상의 자동 제목이 칸에 남아 있으면 지운다 — 새 주소의 제목으로 채우기 전 옛 제목으로 저장되지 않게.
      const titleInput = form.elements.title;
      if (titleInput && editorAutoTitle && titleInput.value === editorAutoTitle) titleInput.value = '';
    }
    // #462: 주소가 비었을 때의 긴 안내는 칸 이름·파일 고르기와 같은 말이라 비운다(주소를 넣으면 종류·형식만 알린다).
    $('url-media-hint').textContent = info.kind === 'none' ? '' : info.kind === 'invalid' ? t('momentForm.linkInvalid') : info.label;
    // #1097: 영상은 미리보기 본문(compact)만 — 크게 보기·열기는 아래 한 줄(renderMediaActions)로 옮긴다.
    if (url !== previewUrl) {
      $('url-media-preview').innerHTML = url ? LTMedia.markup(url, form.elements.title.value, null, '', null, null, {compact: true}) : '';
      previewUrl = url;
    }
    renderMediaActions(info, url, form.elements.title.value);
    $('editor-photo-clear').hidden = editorMode !== 'edit' || info.kind !== 'photo';
    // #792: 시작·끝 구간 칸은 YouTube 주소일 때만 보인다. 주소에 t=·start=가 있으면 빈 시작 칸을 채운다(이미 적은 값은 그대로).
    const rangeFields = $('range-fields');
    // #791: 틱톡도 같은 시작·끝 칸을 쓴다(초 단위, 같은 저장 칸 startSeconds·endSeconds). 구간 칩(5/10/15초)은 YouTube 재생기가 있어야 해서 YouTube만.
    if (rangeFields) rangeFields.hidden = info.kind !== 'youtube' && info.kind !== 'tiktok' && info.kind !== 'vimeo';
    if ($('editor-scene')) $('editor-scene').hidden = !!rangeFields?.hidden;
    if ((info.kind === 'youtube' || info.kind === 'vimeo') && form.elements.startSeconds) {
      const fill = fillStartFromUrl(url, form.elements.startSeconds.value);
      if (fill !== null) form.elements.startSeconds.value = formatTimecode(fill);
    }
    const rangeError = $('range-error');
    if (rangeError) { rangeError.hidden = true; rangeError.textContent = ''; }
    // #1097: 구간 칩(5/10/15초·끝까지·반복 미리보기)은 재생을 누르기 전부터 보인다 — 재생기가 없이도 칸을 채운다.
    if (info.kind === 'youtube' && !segmentCapture) {
      try {
        segmentCapture = createSegmentCapture({form: $('moment-form'), scope: document, onChange: segmentChanged, onScenes: paintChapters, videoId: info.videoId || ''});
        const block = $('segment-capture');
        if (block) block.hidden = !segmentCapture;
      } catch { segmentCapture = null; }
    }
    // #344: 미리보기 때 서버 oEmbed 프록시로 영상 제목을 받아 둔다(실패는 조용히). 저장 시 mediaMetadata.title로 함께 넘긴다.
    editorVideoTitle = '';
    editorVideoUrl = info.kind === 'youtube' && info.videoId ? url : '';
    loadEditorTiktok(info, url);
    loadEditorVimeo(info, url);
    if (url !== videoMetaUrl) paintVideoMeta(url, null);
    else paintVideoRow();
    if (editorVideoUrl) {
      const videoId = info.videoId;
      void fetchVideoMetadata(videoId).then(meta => {
        if (editorVideoUrl !== url) return;
        paintVideoMeta(url, meta);
        const title = meta?.title || '';
        if (title) { editorVideoTitle = title; videoTitleCache.set(videoId, title); fillEditorTitle(title); }
      }).catch(() => {});
    }
    renderSceneSummary();
    renderSaveSummary();
  }
  function loadEditorTiktok(info, url) {
    // 같은 주소면 다시 받지 않는다(제목을 칠 때마다 미리보기를 다시 부르기 때문).
    if (info.kind === 'tiktok' && editorTiktokUrl === url) return;
    editorTiktokMeta = null;
    editorTiktokUrl = info.kind === 'tiktok' ? url : '';
    if (!editorTiktokUrl) return;
    void fetchTiktokMetadata(url).then(meta => {
      if (editorTiktokUrl !== url) return;
      editorTiktokMeta = meta;
      paintVideoMeta(url, meta ? {...meta, thumbnail: safeTiktokThumbnail(meta.thumbnail) || ''} : null);
      // #2672: 제목을 받으면 칸을 채우고, 못 받으면 읽을 수 있는 기본 제목을 채운다(사용자가 고칠 수 있다).
      if (meta?.title) fillEditorTitle(meta.title); else fillEditorTitle(localizedGeneratedTitle(url));
      const hint = $('url-media-hint');
      if (!hint) return;
      hint.textContent = meta?.title ? info.label + ' · ' + meta.title : info.label + ' · ' + t('tiktok.titleNeeded');
    });
  }
  function loadEditorVimeo(info, url) {
    if (info.kind === 'vimeo' && editorVimeoUrl === url) return;
    editorVimeoMeta = null;
    editorVimeoUrl = info.kind === 'vimeo' ? url : '';
    if (!editorVimeoUrl) return;
    void fetchVimeoMetadata(url).then(meta => {
      if (editorVimeoUrl !== url) return;
      editorVimeoMeta = meta;
      paintVideoMeta(url, meta && !meta.blocked ? {...meta, thumbnail: safeVimeoThumbnail(meta.thumbnail) || ''} : null);
      // #2672: 비공개는 제목을 지어내지 않고, 그 밖에는 제목 또는 기본 제목으로 칸을 채운다.
      if (meta?.title) fillEditorTitle(meta.title);
      else if (!meta?.blocked) fillEditorTitle(localizedGeneratedTitle(url));
      const hint = $('url-media-hint');
      if (!hint) return;
      hint.textContent = meta?.blocked ? t('vimeo.privateNotice') : meta?.title ? info.label + ' · ' + meta.title : info.label + ' · ' + t('vimeo.titleNeeded');
    }).catch(() => {});
  }
  function editorMediaTitle() {
    if (editorVimeoUrl) {
      const typed = $('moment-form').elements.url.value.trim();
      if (typed !== editorVimeoUrl) return {};
      // 비공개면 저장하지 않으므로 빈 칸을 준다 — 막는 일은 저장 처리에서 한다(안내를 보여준다).
      if (editorVimeoMeta?.blocked) return {};
      return vimeoSaveFields(editorVimeoMeta);
    }
    if (editorTiktokUrl) {
      const typed = $('moment-form').elements.url.value.trim();
      if (typed !== editorTiktokUrl || !editorTiktokMeta) return {};
      const fields = tiktokSaveFields(editorTiktokMeta);
      // 긴 주소는 넣은 그대로 두고, 짧은 주소(번호 없음)만 정식 주소로 바꿔 담는다.
      if (LTMedia.describe(typed).videoId) delete fields.url;
      return fields;
    }
    if (!editorVideoUrl) return {};
    const url = $('moment-form').elements.url.value.trim();
    if (url !== editorVideoUrl) return {};
    return editorVideoTitle ? { mediaMetadata: { title: editorVideoTitle } } : {};
  }
  // 계정 메뉴·편집기 버튼은 셸이 열고, 이 파일은 폼 상태만 본다.
  // #481 L15: #manage-tree는 index.html에 없는 죽은 가드였다 — 열기 버튼은 셸이 직접 openTreeManager를 부른다.
  $('tree-cover').onchange = updateTreeCoverHint;
  for (const radio of $('tree-form').elements.coverMode || []) radio.onchange = changeTreeCoverMethod;
  for (const radio of $('tree-form').elements.coverDesign || []) radio.onchange = updateTreeCoverHint;
  // #256-3: 사진 표지를 빼면 첫 순간(기본) 으로 돌아간다. 순간 자체는 지우지 않는다.
  $('tree-photo-clear').onclick = () => {
    for (const radio of $('tree-form').elements.coverMode || []) radio.checked = radio.value === 'basic';
    showTreeCoverMethod();
    resetTreeCoverDesign();
    updateTreeCoverHint();
  };
  // #256-3 2단계: 창에서 새 사진을 올려 표지로 만든다. 순간 폼의 업로드와 같은 제한·문구를 쓰고(onUploaded 옵션),
  // 성공 뒤 두 번 저장한다 — 순간 추가(루트 아래) → 표지 지정. 한쪽이 실패하면 어디까지 됐는지 상태 칸에 알린다.
  function coverUploadStatus() { return $('tree-form').querySelector('[data-upload-status]'); }
  async function makeCoverFromUpload(url) {
    const tree = window.LT41?.tree;
    if (!tree) throw Error(t('treeManager.uploadNeedTree'));
    const root = tree.moments.find(moment => moment.parentId === null);
    const title = $('tree-cover-title').value.trim();
    let added;
    deps.holdPanel?.('tree-manager', true);
    try {
      try {
        added = getMember().apply('add', { url, ...(title ? { title } : {}) }, { treeId: tree.id, momentId: root.id });
      } catch (error) { throw Error(t('treeManager.uploadPhotoKept', { error: error.message })); }
      try {
        getMember().apply('editTree', { title: tree.title, subject: tree.subject, coverMomentId: added.momentId, coverDesign: '', coverMode: 'photo' }, { treeId: tree.id });
      } catch (error) {
        fillTreeCoverOptions(window.LT41?.tree || tree);
        throw Error(t('treeManager.uploadCoverFailed', { error: error.message }));
      }
    } finally {
      deps.holdPanel?.('tree-manager', false);
    }
    const updated = window.LT41?.tree;
    if (updated && updated.id === tree.id) { fillTreeCoverOptions(updated); $('tree-cover').value = added.momentId; }
    for (const radio of $('tree-form').elements.coverMode || []) radio.checked = radio.value === 'photo';
    showTreeCoverMethod();
    $('tree-cover-title').value = '';
    treeBaseline = new URLSearchParams(new FormData($('tree-form'))).toString();
    coverSavePending = true;
    if (coverUploadStatus()) coverUploadStatus().textContent = t('treeManager.uploadCoverDoneStatus');
    notify(t('treeManager.uploadCoverDoneNotify'));
  }
  const coverUploads = mountPrivateUpload({
    form: $('tree-form'), assets: null, imagesOnly: true,
    getSubject: () => getSource() === 'server' && getMember()?.snapshot().writable ? getMember().snapshot().subject : null,
    getState: () => getMember()?.state() || null,
    onChange: () => {},
    onUploaded: url => makeCoverFromUpload(url)
  });
  $('tree-form').onsubmit = e => {
    e.preventDefault();
    try {
      // #380 5번: 고른 방법 하나만 표지가 된다. 고르지 않은 곳의 저장값(사진 표지 순간·디자인)은 지우지 않는다.
      // #2956: 다만 표지를 '디자인'이 아닌 방법(첫 순간(기본)·순간에서·사진)으로 고르면 디자인 값은 비운다.
      const tree = window.LT41?.tree, mode = treeCoverMode();
      const values = Object.fromEntries(new FormData(e.target));
      if (!values.subject) values.subject = tree?.subject || '모아둔 순간';
      values.coverMode = mode;
      values.coverDesign = mode === 'design' ? (values.coverDesign || '') : '';
      // 고르지 않은 방법의 저장값은 덮어쓰지 않는다 — 첫 순간(기본)·디자인은 저장해 둔 표지 순간을 그대로 두고,
      // 순간에서·사진만 지금 고른 순간으로 바꾼다(되돌리면 그대로 다시 보인다).
      values.coverMomentId = (mode === 'basic' || mode === 'design') ? (tree?.coverMomentId || '') : ($('tree-cover').value || '');
      // #978: 기준값을 저장 전에 맞춘다 — apply 가 화면을 다시 그리며 창을 닫으려 할 때(treeDirty)
      // '저장하지 않고 닫을까요?'를 잘못 묻지 않게 한다. 저장 실패 때는 옛 기준값으로 되돌린다.
      const prevBaseline = treeBaseline;
      treeBaseline = new URLSearchParams(new FormData(e.target)).toString();
      try {
        getMember().apply('editTree', values, selection());
      } catch (error) { treeBaseline = prevBaseline; throw error; }
      if(typeof dispatchEvent==='function')dispatchEvent(new Event('lt41-trees-changed'));
      $('tree-manager').close();
      // #905: 저장 진행·성공은 알리지 않는다 — apply 는 동기이라 1초 안에 끝나고, 실패는 폼 오류 줄로 알린다.
    } catch (error) { $('tree-form-error').textContent = error.message; }
  };
  $('tree-delete').onclick = async () => {
    const member=getMember(), tree = window.LT41?.tree;
    if (!tree || !(await askAppConfirm(t('trash.treeConfirm', {title: displayTreeTitle(tree.title), count: tree.moments.length})))) return;
    try {
      if(member!==getMember()||!member||!(await member.flushPending()))throw Error(t('trash.savePending'));
      if(member!==getMember())return;
      member.apply('deleteTree', {}, {treeId:tree.id});
      treeBaseline = '';
      if(typeof dispatchEvent==='function')dispatchEvent(new Event('lt41-trees-changed'));
      $('tree-manager').close();
      showDeleteUndo(member,{treeId:tree.id});
    } catch (error) { $('tree-form-error').textContent = error.message; }
  };
  // #380 4: 트리 관리 Esc·바깥 클릭 닫기와 "저장하지 않고 닫을까요?" 확인은 shell/dialogs.mjs 공통 틀이 맡는다.
  // × 버튼(data-close)은 shell.mjs의 기존 규칙(바쁠 때·바뀐 값이 있으면 확인)을 그대로 쓴다.
  // '순간 추가'는 이제 shell/quick-add.mjs가 고르기 창을 연다(#빠른 추가 ②). 이 파일은 편집기만 맡는다.

  for (const name of ['title', 'note', 'url']) $('moment-form').elements[name].addEventListener('input', () => { if (name === 'url' || name === 'title') updateMediaPreview(); });
  syncEmotionSelect();
  // #627: 사용자가 무대 날짜를 직접 고치면 자동 채움 안내를 감춘다.
  $('moment-form').elements.date.addEventListener('input', () => { $('stage-date-hint').hidden = true; });
  // #876(규칙 1·4): 자세한 추가도 쉬운 추가와 같은 규칙 — 같은 트리에 같은 영상·같은 장면이 이미 있으면
  // 막지 말고 담기 전에 한 번 알려 준다. [그래도 담기]는 이 판정을 다시 보지 않고(requestSubmit에
  // editorDupBypass 표시) 원래 저장을 그대로 한다. 수정('edit')은 이미 담긴 순간을 고치는 길이라 보지 않는다.
  let editorDupBypass = false;
  function editorDupCheck() {
    if (editorMode !== 'add' || editorDupBypass) return null;
    const url = $('moment-form').elements.url.value.trim();
    if (!url) return null;
    if (addNewTree) return null;
    const treeId = String(addTree()?.id || selection()?.treeId || '');
    const trees = getMember()?.state?.()?.trees || [];
    const targetTree = trees.find(tree => tree.id === treeId) || null;
    const dup = targetTree ? findSameVideoInTree(targetTree, url) : null;
    return dup ? { dup, treeId, treeName: displayTreeTitle(String(targetTree?.title || targetTree?.subject || '') || '트리') } : null;
  }
  // #934: 링크 칸에 열 수 없는 값이 남아 있으면 저장하지 않는다.
  //  전에는 미리보기만 '링크를 열 수 없어요'를 띄우고 저장은 그대로 됐다 — 경고와 결과가 어긋났다.
  //  판정은 미리보기가 경고를 띄우는 그 함수(LTMedia.describe의 kind==='invalid')를 그대로 쓴다.
  //  그래서 '경고가 뜨면 저장도 막힌다'가 한 곳에서 정해진다(쉬운 추가와도 같은 답 — v41-934 시험).
  //  칸을 비우면 링크 없이 저장하는 길은 그대로 열어 둔다.
  function linkFieldError() {
    const field = $('moment-form').elements.url;
    const value = String(field?.value ?? '').trim();
    if (!value) return '';
    let info = null;
    try { info = LTMedia.describe(value); } catch { info = null; }
    // 판정을 못 받았으면(미리보기가 아직 없는 화면) 막지 않는다 — 막는 쪽은 'invalid'라는 분명한 답이 있을 때만.
    if (!info || info.kind !== 'invalid') return '';
    return t('momentForm.urlOpenFailed');
  }
  $('moment-form').onsubmit = e => {
    e.preventDefault();
    if (getUploads().busy || !draft.canSubmit()) return;
    const linkError = linkFieldError();
    if (linkError) {
      $('form-error').textContent = linkError;
      $('moment-form').elements.url.focus?.();
      return;
    }
    // #1097: 이어짐은 아래 '저장하기' 한 번에 함께 저장한다(별도 버튼으로 먼저 저장하라고 막지 않는다).
    // #792: 시작·끝 구간 검사 — 틀리면 칸 아래에 validateRange의 문구 그대로 알리고 저장하지 않는다.
    const rangeForm = $('moment-form');
    const rangeStart = rangeForm.elements.startSeconds, rangeEnd = rangeForm.elements.endSeconds;
    if (rangeStart || rangeEnd) {
      try {
        validateRange({ startSeconds: rangeStart?.value ?? '', endSeconds: rangeEnd?.value ?? '' }, rangeForm.elements.url.value.trim());
        const rangeError = $('range-error');
        if (rangeError) { rangeError.hidden = true; rangeError.textContent = ''; }
      } catch (error) {
        const rangeError = $('range-error');
        if (rangeError) { rangeError.textContent = error.message; rangeError.hidden = false; }
        rangeStart?.focus?.();
        return;
      }
    }
    // #876 규칙 1: 담기 전에 같은 영상·같은 장면을 한 번 알려 준다(막지 않는다). 창의 [그래도 담기]가
    // requestSubmit으로 돌아오면 editorDupBypass 때문에 이 판정을 다시 보지 않고 저장한다.
    const dupInfo = editorDupCheck();
    if (dupInfo) {
      deps.videoDup?.open({
        treeId: dupInfo.treeId,
        momentId: dupInfo.dup.id,
        treeName: dupInfo.treeName,
        dateText: formatDisplayDate(dupInfo.dup.date, 'long'),
        noun: sameMomentNoun(dupInfo.dup),
        onContinue: () => { editorDupBypass = true; try { $('moment-form').requestSubmit(); } finally { editorDupBypass = false; } },
      });
      return;
    }
    try {
      // #344: 미리보기 때 받아 둔 영상 제목을 저장 입력에 함께 넘긴다(사용자 입력 제목이 항상 우선 — 도메인 판정).
      // '가' 결정: 자세한 추가의 부모는 편집기를 열 때 정한 이전 순간(고르지 않았으면 가장 최근 순간)이다.
      // #1097: 수정 저장은 내용(edit) → 이전 순간(reparent) → 관련 연결(link·unlink) 순서로 한 번에 한다.
      //  각 단계는 member-session의 meta 모델 전용 길(재적재 0)을 그대로 쓴다. 한 단계가 실패하면
      //  성공한 단계의 기준값만 갱신하고, 무엇이 안 됐는지 폼 오류 줄로 알린다(#905: 성공 진행 안내는 띄우지 않는다).
      const sel = editorMode === 'add' ? { ...selection(), treeId: addTree()?.id || selection()?.treeId, momentId: addParentMomentId() } : selection();
      const newTreeName = editorMode === 'add' && addNewTree ? String($('editor-new-tree-name')?.value || '').trim() : '';
      if (editorMode === 'add' && addNewTree && !newTreeName) { $('form-error').textContent = t('momentAdd.newTreeNeeded'); $('editor-new-tree-name')?.focus?.(); return; }
      // #791 2단계: 비공개 비메오 영상은 담지 않고 안내한다(공개 영상만 담기).
      if (editorVimeoMeta?.blocked && $('moment-form').elements.url.value.trim() === editorVimeoUrl) {
        $('form-error').textContent = t('vimeo.privateNotice');
        return;
      }
      const input = {...Object.fromEntries(new FormData(e.target)), ...editorMediaTitle()};
      // #2985: 제목을 받지 못한 영상의 기본 저장 제목은 화면 언어로 남긴다(기존 저장분은 바꾸지 않는다).
      if (editorMode === 'add' && !String(input.title || '').trim() && !String(input.note || '').trim() && input.url && !input.mediaMetadata?.title) {
        const generated = localizedGeneratedTitle(input.url);
        if (generated) input.title = generated;
      }
      // #2788: 이어짐을 고르지 않은 새 순간(위 단추·모아둔 순간)은 이유 없이 가장 최근 순간 뒤로 둔다 — 쉬운 추가와 같다.
      if (editorMode === 'add' && !parentChoice) input.relation = '';
      if (newTreeName) getMember().apply('new', {...input, relation: '', subject: newTreeName}, sel);
      else getMember().apply(editorMode, input, sel, editorMode === 'add' ? {moment:true} : undefined);
      if (editorMode === 'add' && !newTreeName) rememberAddTree(sel.treeId);
      draft.clear();
      draft.end();
      formBaseline = new URLSearchParams(new FormData(e.target)).toString();
      const failedNotes = [];
      if (editorMode === 'edit') {
        const c = window.LT41?.tree;
        const wantParent = $('parent-target').value;
        const wantRelation = $('parent-relation').value;
        const wantLinks = [...intendedLinks];
        // 이전 순간 바꾸기: 시작 순간은 도메인에서 못 바꾸므로 선택지가 비활성이다. 이전 순간이나 이유가 바뀌었을 때만 보낸다.
        if (baselineParentId && (wantParent !== baselineParentId || wantRelation !== baselineRelation)) {
          try {
            getMember().apply('reparent', {targetId: wantParent, relation: wantRelation}, sel);
            baselineParentId = wantParent; baselineRelation = wantRelation;
          } catch (error) { failedNotes.push(`이전 순간 변경은 안 됐어요 — ${error.message}`); }
        }
        // 관련 연결: 끊긴 것(unlink)을 먼저, 새로 잇는 것(link)을 다음으로 차례로 보낸다.
        const removed = baselineLinks.filter(id => !intendedLinks.has(id));
        const added = wantLinks.filter(id => !baselineLinks.includes(id));
        for (const id of removed) {
          const title = c?.moments.find(moment => moment.id === id)?.title || '관련 순간';
          try { getMember().apply('unlink', {targetId: id}, sel); baselineLinks = baselineLinks.filter(link => link !== id); }
          catch (error) { failedNotes.push(`${title} 연결 해제는 안 됐어요 — ${error.message}`); }
        }
        for (const id of added) {
          const title = c?.moments.find(moment => moment.id === id)?.title || '관련 순간';
          try { getMember().apply('link', {targetId: id}, sel); baselineLinks = [...baselineLinks, id]; }
          catch (error) { failedNotes.push(`${title} 연결은 안 됐어요 — ${error.message}`); }
        }
        parentBaseline = parentValue();
        renderContinueSummary();
        if (failedNotes.length) {
          // 내용(edit)은 이미 저장됐다 — 안 된 부분만 이름으로 알리고 창은 연 채로 둔다.
          $('form-error').textContent = `내용은 저장됐어요. ${failedNotes.join(' · ')}`;
          return;
        }
      }
      if (editorMode === 'add') resetAddChoice();
      $('write-panel').close();
      if (editorMode === 'new') show('track59-sketchbook.html');
      // #876 규칙 3: 다른 트리에 같은 영상이 있으면 담은 뒤 한 줄 알린다(막지 않는다).
      // #905: 저장 자체의 진행·성공 안내는 띄우지 않는다 — 같은 영상이 있을 때만 한 줄 알린다.
      const url = $('moment-form').elements.url.value.trim();
      const others = treesWithSameVideo(getMember()?.state?.()?.trees || [], { excludeTreeId: String(selection()?.treeId || ''), url });
      const otherLine = others.length ? otherTreesLine(others) : '';
      if (otherLine) notify(`담은 영상이 ${otherLine}`);
    } catch (error) { $('form-error').textContent = error.message; }
  };
  // #380 4 2차: Esc·바깥 클릭·× 닫기와 "저장하지 않고 닫을까요?" 확인은 shell/dialogs.mjs 공통 틀이 맡는다
  // (트리 관리와 같은 규칙). 편집기만의 규칙은 공통 틀보다 우선한다 — 업로드 중이면 닫지 않는다.
  $('editor-photo-clear').onclick = () => {
    if (getUploads()?.busy) return;
    getUploads()?.reset?.();
    const form = $('moment-form');
    form.elements.url.value = '';
    form.elements.startSeconds.value = '';
    form.elements.endSeconds.value = '';
    updateMediaPreview();
    draft.capture();
  };
  $('editor-restore').onclick = () => {
    if (editorMode !== 'edit' || getUploads()?.busy) return;
    draft.clear();
    draft.end();
    restoreEditor = true;
    try { setEditorMode('edit'); } finally { restoreEditor = false; }
  };
  $('editor-cancel').onclick = () => { requestClose?.('write-panel'); };
  // #2788: '다른 영상'은 주소만 지우고 그 칸에 커서를 둔다(제목·기록은 그대로). 주소 칸은 늘 보인다.
  $('media-change-toggle').onclick = () => {
    if (getUploads()?.busy) return;
    const form = $('moment-form');
    form.elements.url.value = '';
    updateMediaPreview();
    draft.capture();
    form.elements.url.focus();
  };
  $('editor-continue-remove').onclick = () => { removeContinue(); $('moment-form').elements.url.focus(); };
  $('editor-link-prev-select').onchange = () => {
    const id = $('editor-link-prev-select').value;
    if (!id) return;
    parentChoice = id;
    $('editor-link-prev').open = false;
    paintAddSections();
    draft.capture();
    $('moment-form').elements.relation?.focus?.();
  };
  $('editor-new-tree-name').addEventListener('input', renderSaveSummary);
  for (const name of ['startSeconds', 'endSeconds']) $('moment-form').elements[name]?.addEventListener('input', () => {
    // #2788: 추가에서 시작 시간을 적으면 고른 길이(5·10·15초)로 끝 칸을 맞춘다. '끝까지'면 끝을 비운다.
    if (name === 'startSeconds' && editorMode === 'add') {
      const form = $('moment-form');
      const pressed = document.querySelector?.('#segment-capture [data-segment-duration][aria-pressed="true"]')?.dataset?.segmentDuration || '';
      const start = parseTimecode(form.elements.startSeconds.value);
      if (!$('segment-capture').hidden && start !== null && pressed) form.elements.endSeconds.value = pressed === 'none' ? '' : formatTimecode(start + Number(pressed));
    }
    renderSceneSummary();
    renderSaveSummary();
  });
  $('editor-video-expand')?.addEventListener('click', toggleVideoLarge);
  $('segment-preview-play').onclick = () => {
    if (segmentCapture?.preview?.()) return;
    const form = $('moment-form'), url = form.elements.url.value.trim();
    if (!url) return;
    // 재생기가 아직 없으면 크게 보기로 시작 지점부터 연다(끝은 저장 뒤 다시 볼 때 지켜진다).
    const {start} = currentRange();
    let target = url;
    try { const next = new URL(url); if (start) next.searchParams.set('t', String(start)); else next.searchParams.delete('t'); target = next.toString(); } catch {}
    try { window.LTMedia?.openLightbox?.(target, form.elements.title.value || ''); } catch {}
  };
  $('write-panel').addEventListener('close', () => { if (editorMode === 'add') resetAddChoice(); });
  $('parent-target').onchange = () => updateParentPreview();
  // #1097: '+ 연결 추가'를 고르면 칩으로 얹힌다 — 실제 저장은 '저장하기' 한 번에 나타난다.
  $('related-target').onchange = () => {
    const id = $('related-target').value;
    if (id && !intendedLinks.has(id)) {
      intendedLinks.add(id);
      renderRelatedChips();
      fillRelatedOptions();
      renderContinueSummary();
    }
  };
  async function deleteMoment({ treeId = '', momentId = '' } = {}) {
    const member=getMember(), tree = member?.state?.().trees.find(item => item.id === treeId);
    if (!tree?.moments.some(moment => moment.id === momentId)) {
      notify('이 순간을 찾을 수 없어요.');
      return;
    }
    // #1940: 제목 하나와 쉬운 설명. '자식 순간'·'해제' 같은 말은 쓰지 않는다.
    if (!(await askAppConfirm(t('trash.momentConfirm', {title: tree.moments.find(moment => moment.id === momentId)?.title || t('trash.untitled')}), { title: t('trash.momentTitle'), okLabel: t('trash.delete') }))) return;
    try {
      if(member!==getMember()||!(await member.flushPending()))throw Error(t('trash.savePending'));
      if(member!==getMember())return;
      member.apply('delete', {}, { treeId: tree.id, momentId });
      draft.clear();
      draft.end();
      $('write-panel').close();
      showDeleteUndo(member,{treeId:tree.id,momentId});
    } catch (error) { notify(error.message); }
  }
  $('delete-moment').onclick = () => {
    void deleteMoment(selection());
  };

  // 업로드 모듈이 파일을 바꾼 뒤 미리보기·자동 제목 안내를 다시 그린다.
  function uploadsChanged() {
    updateMediaPreview();
    draft.capture();
  }

  function focusTitleInput() {
    // #1097: 제목은 접히지 않아 항상 보인다 — 바로 초점을 준다.
    queueMicrotask(() => {
      const titleInput = $('moment-form')?.elements?.title;
      titleInput?.focus?.();
      titleInput?.select?.();
    });
  }

  // #1907: 새 판으로 다시 열기 전에 쓰기 창 입력을 기기에 담는다. 쓰던 입력이 없으면 null, 담지 못했으면 false,
  // 담았으면 다시 열 자리(트리·순간·모드·이어 붙일 순간·탭)를 돌려준다.
  function keepEditorForReload() {
    if (!$('write-panel').open) return null;
    const kept = draft.keep();
    if (kept === null && !formDirty()) return null;
    if (kept !== true) return false;
    const c = window.LT41;
    return {treeId: c?.tree?.id || '', momentId: c?.momentId || '', mode: editorMode, parentId: editorMode === 'add' ? parentChoice : '', tab: dwrite.tab?.() || ''};
  }
  // #1907: 새 판으로 다시 연 뒤 쓰기 창을 같은 자리로 다시 열고, 담아 둔 입력을 묻지 않고 되살린다. 되살렸으면 참.
  async function reopenEditorAfterReload(info, note = '') {
    if (!['add', 'edit'].includes(info?.mode)) return false;
    await openEditor(info.mode, info.mode === 'add' ? info.parentId || '' : '');
    if (!$('write-panel').open) return false;
    if (info.mode !== 'edit' && ['easy', 'detailed'].includes(info.tab)) dwrite.show(info.tab);
    return draft.resumeSaved(note);
  }

  return {
    setEditorMode,
    openEditor,
    keepEditorForReload,
    reopenEditorAfterReload,
    deleteMoment,
    focusTitleInput,
    openTreeManager,
    updateTreeCoverHint,
    updateMediaPreview,
    uploadsChanged,
    formDirty,
    detailedDirty,
    startQuickSession,
    prepareAddParent,
    prepareAddPlace,
    onWriteTab,
    treeDirty,
    editorMode: () => editorMode
  };
}
