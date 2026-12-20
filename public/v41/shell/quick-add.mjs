// 빠른 추가 화면 (#빠른 추가 ②, 2026-11-09 · 디자인 #343, 2026-11-10).
// 판정·문구·추출은 ../quick-add.mjs의 순수 함수가 맡고, 이 파일은 DOM만 만진다(docs/TESTING.md).
// 저장은 로컬1 계약(member.apply('quickAdd', {url}))을 그대로 부른다 — 화면은 이름만 쓴다.
import {displayGeneratedMomentTitle} from '../i18n/generated-moment-title.mjs';
import {fetchVideoMetadata, fetchTiktokMetadata, tiktokSaveFields, fetchVimeoMetadata, vimeoSaveFields, VIDEO_METADATA_ATTEMPTS, VIDEO_METADATA_RETRY_MS} from '../video-title.mjs';
import {safeTiktokThumbnail, safeVimeoThumbnail} from '../public-thumbnail.mjs';
import {t} from '../i18n/index.mjs';
import {isVisitMode} from '../visit-mode.mjs';
import {suggestMomentTitle} from '../domain.mjs';
import {displayTreeTitle} from '../tree-name.mjs';
import {extractDropUrl, hasDropPayload, firstImageFile, parseQuickUrl, dropRoute, previewState, previewTag, savedNoticeText, savedTreeCardText, notVideoText, quickTreeName, quickDuplicateDate, quickTreeAfterText, quickSavedTreeText, QUICK_EMPTY_ERROR, QUICK_INVALID_ERROR, DROP_LOGIN_NOTICE, DROP_READONLY_NOTICE, QUICK_PASTE_LABEL, QUICK_CLEAR_LABEL, QUICK_EMPTY_PREVIEW, QUICK_INVALID_PREVIEW, QUICK_PASTE_EMPTY, QUICK_PASTE_ERROR, SHARE_DEMO_NOTICE, SHARE_DEMO_SUBMIT_NOTICE, SHARE_NOT_FOUND_NOTICE, INSTALL_HINT_KEY, INSTALL_HINT_TEXT, installHintWanted} from '../quick-add.mjs';
import {uploadsEnabled} from '../private-upload.mjs';
// #876: 같은 영상 판정(quick-intake 한 벌)과 안내 창 날짜 표기(book-usability 한 벌) — 새 규칙을 만들지 않는다.
import {findSameVideoInTree, treesWithSameVideo, sameMomentNoun} from '../quick-intake.mjs';
// #627 PR B: 담은 직후 안내에 붙는 꼬리표 줄 — 그리기·누르기는 tag-line.mjs 한 벌, 규칙은 tag-model.mjs 한 벌.
// 저장은 deps.saveTags(셸 tag-save.mjs)가 기존 경로로 keywords만 바꾼다. 쓰기 창 자체 흐름은 바꾸지 않는다.
import {renderTagLine} from '../tag-line.mjs';
import {createFindAddPanel} from './find-add-panel.mjs';
// #2788 후속: '어디에 담을까요?' 칩은 자세한 추가와 같은 부품이다.
import {placeRows, renderPlaceChips, INBOX_PLACE, NEW_PLACE, readLastPlace, rememberPlace, readLastPlaceOrigin, rememberPlaceOrigin} from './place-chips.mjs';

export function createQuickAdd(deps) {
  const $ = deps.$;
  const doc = deps.document || globalThis.document;
  const describe = deps.describe || (url => globalThis.LTMedia.describe(url));
  const fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  const attachFiles = deps.attachFiles || defaultAttachFiles;
  const savedTimerBox = {timer: null};
  let titleCache = new Map();
  const channelCache = new Map();
  let youtubeSearchLoader = null;
  let youtubeSearchBar = null;
  let findPicked = null;
  let findPanel = null;
  let restoreQuickActions = [];
  let previewToken = 0;
  let quickTagLine = null;
  // #739: 담은 직후 꼬리표 줄 인스턴스는 한 개만 살아 있는다 — 다시 그릴 때(연속 담기)·안내를 비울 때
  // destroy로 거둔다. destroy는 이 줄의 눌러 듣는 귀까지 지우므로(tag-line.mjs #739) 옛 줄이 옛 순간에
  // 저장하거나 해제하는 일이 없다(하은 1회차 실측: 연속 담기 뒤 칩 두 번 누름 → 세 순간 모두 keywords []).
  // #638: 담을 트리(고른 트리 우선)와, 저장 뒤에 도착한 영상 제목을 채울 대상 한 개.
  let quickTreeId = '';
  let lastQuickTreeId = '';
  let lastQuickOriginTreeId = '';
  let pendingTitleFill = null;
  let pendingSave = null;
  // #2958: 저장 확인이 오래 걸리면 단추 글자('담는 중…')는 그대로 두고 이유·다시 시도 안내를 한 줄 보여 준다.
  const slowSaveMs = Number.isFinite(deps.slowSaveMs) ? Math.max(0, deps.slowSaveMs) : 8000;
  let slowSaveTimer = null;
  const inflightTitles = new Map();
  const titleWaiting = new Set();
  // #791: 틱톡 영상 정보(제목·올린 사람·썸네일·번호). 받은 것만 주소별로 두고(tiktokMeta), 받아 본 적 있는 주소는 tiktokTried에 적는다.
  // 실패한 주소는 미리보기를 다시 그릴 때 한 번 더 받아 본다. 저장은 받은 만큼으로 하고, 못 받았으면 주소만 담고 제목을 적어 달라고 알린다.
  const tiktokMeta = new Map();
  const tiktokTried = new Set();
  const inflightTiktok = new Map();
  const tiktokSaving = new Set();
  const tiktokWaitMs = Number.isFinite(deps.tiktokWaitMs) ? deps.tiktokWaitMs : 3500;
  // #791 2단계: 비메오 영상 정보도 같은 방식으로 받는다. 비공개면 받은 값에 blocked를 적어 두고 저장에서 막는다.
  const vimeoMeta = new Map();
  const vimeoTried = new Set();
  const inflightVimeo = new Map();
  const vimeoSaving = new Set();
  const vimeoWaitMs = Number.isFinite(deps.vimeoWaitMs) ? deps.vimeoWaitMs : tiktokWaitMs;
  // #2911: 유튜브 제목 조회(oEmbed)는 실패하면 잠깐 쉬었다가 다시 받아 본다(미리보기·저장 뒤 모두).
  const titleAttempts = Number.isFinite(deps.titleAttempts) ? Math.max(1, Math.floor(deps.titleAttempts)) : VIDEO_METADATA_ATTEMPTS;
  const titleRetryMs = Number.isFinite(deps.titleRetryMs) ? Math.max(0, deps.titleRetryMs) : VIDEO_METADATA_RETRY_MS;
  const savedTitleRetryMs = Number.isFinite(deps.savedTitleRetryMs) ? Math.max(0, deps.savedTitleRetryMs) : titleRetryMs;
  // #2931: 제목을 받는 중이면 담기 단추에 안내를 보이고 이만큼(최대 2초) 기다렸다 저장한다.
  const titleWaitMs = Number.isFinite(deps.titleWaitMs) ? Math.max(0, Math.min(2000, deps.titleWaitMs)) : 2000;
  // 이슈 671: '그 순간 다음에 담기' 목적지 — 책의 '다음 순간 추가'가 lt41-write로 넘긴 {treeId, parentId}.
  // 창을 새로 열 때마다 다시 정하고(없으면 지운다), 저장 뒤에도 지운다.
  let quickTarget = null;
  // #788: 미리보기 체험으로 연 창에서는 값을 보여주기만 하고 저장하지 않는다.
  let demoMode = false;
  // #2945/#2949: 담은 뒤 결과 카드 상태(어느 트리에 담았는지·제목·안내 꼬리말)와 찾아서 추가 안내 줄.
  let savedState = null;
  let findGuideLine = null;

  function snapshot() { return deps.getMember()?.snapshot() || {}; }

  // 진입 가드는 기존 openEditor와 같은 문구·같은 순서다(예시 → 로그인, 읽기 전용 → 안내+설정 "내 데이터").
  function ensureWritable() {
    // #1443 2단계: 방문 읽기 전용 신호 — 끌어다 놓기·붙여넣기 입구도 담지 않는다.
    if (isVisitMode()) { deps.notify(t('quickAdd.visitReadOnly')); return false; }
    const member = deps.getMember();
    if (!member?.snapshot().owned) { deps.openLoginStart('new-tree'); return false; }
    // #453 A: 예시를 둘러보는 중이면 내 기록으로 돌아와 같은 창을 열어 준다.
    if (deps.getSource() !== 'server') { deps.resumeMember?.('write'); return false; }
    if (!member.snapshot().writable) { deps.notify(DROP_READONLY_NOTICE); deps.openSettingsData?.(); return false; }
    return true;
  }

  // #425: 입구는 하나다 — 같은 창(write-panel)을 열고, 먼저 보일 탭은 설정값(없으면 쉬운 추가)이 정한다.
  // 이슈 671: 목적지(treeId·parentId)가 오면 그 트리·그 순간 다음에 담기로 준비한다. 먼저 보일 탭이
  // '자세한 추가'면 편집기의 이어 담기 규칙(setEditorMode('add', parentId))을 그대로 쓴다.
  function openWrite(target = {}) {
    demoMode = false;
    const demoNote = $('quick-demo-note');
    if (demoNote) demoNote.hidden = true;
    if (!ensureWritable()) return;
    deps.resetEditorBaseline?.();
    // #2368 2단계: '새 무대 찾기' 카드의 '순간으로 담기' — 찾은 주소를 채운 쉬운 추가 확인을 연다(저장은 사용자가 '담기'를 누를 때만).
    if (typeof target.url === 'string' && target.url) {
      setQuickValue(target.url);
      deps.writePanel?.open?.('easy');
      renderTreeLine();
      return;
    }
    const parent = validTargetParent(target);
    if (parent) {
      deps.prepareAddParent?.(parent.id);
      // open()은 설정된 '먼저 보일 탭'으로 열고 그 탭을 돌려준다.
      const opened = deps.writePanel.open();
      if (opened === 'detailed') { quickTarget = null; deps.openEditor?.('add', parent.id); return; }
      quickTarget = parent;
      quickTreeId = parent.treeId;
    } else {
      quickTarget = null;
      // 하은 2회차 ③(261116): 창을 새로 열 때마다 담을 트리를 설정에 맞춰 다시 읽는다 — '지금 보고 있는
      // 트리'면 지금 보는 트리로. 예전에는 첫 열 때 정한 quickTreeId가 유효한 한 설정을 다시 읽지 않아
      // 다른 트리를 보고 열어도 '모아둔 순간'에 머물렀다(2·3번째가 옛 트리에 오담). 이미 열린 창(연속 담기)
      // 에서 손으로 고른 트리는 다시 열 때까지 유지한다.
      if (!$('write-panel').open) quickTreeId = resolveQuickTreeId(treeChoices());
      deps.writePanel.open();
    }
    renderTreeLine();
  }

  // 이슈 671: 목적지 순간이 실제로 있는지 확인하고 {treeId, id, title}로 돌려준다(없으면 null — 오래된 화면·지워진 순간).
  function validTargetParent(target) {
    const parentId = String(target?.parentId || '');
    if (!parentId) return null;
    const trees = deps.listTrees?.() || [];
    const tree = (target.treeId ? trees.find(t => t.id === target.treeId) : null)
      || trees.find(t => (t.moments || []).some(m => m.id === parentId));
    const moment = tree?.moments?.find(m => m.id === parentId);
    if (!tree || !moment) return null;
    return { treeId: tree.id, id: moment.id, title: deps.momentTitle?.(moment) || moment.title || '' };
  }
  // #788: 설치 안내는 안드로이드 크롬·설치 전·처음 세 번만, 쉬운 추가 창 아래 한 줄로 띄운다.
  const hintStore = deps.hintStorage || globalThis.localStorage;
  function installHintCount() {
    try { return Number(hintStore?.getItem(INSTALL_HINT_KEY) || 0) || 0; } catch { return 0; }
  }
  function maybeShowInstallHint() {
    const line = $('quick-install-hint');
    if (!line) return;
    // #2553: 설치 단추 줄이 보이면 같은 뜻의 글 한 줄 안내는 띄우지 않는다(횟수도 세지 않는다).
    if (deps.installRowVisible?.()) { line.hidden = true; return; }
    const agent = deps.userAgent || globalThis.navigator?.userAgent || '';
    const standalone = deps.standalone === undefined
      ? !!globalThis.matchMedia?.('(display-mode: standalone)').matches || globalThis.navigator?.standalone === true
      : deps.standalone === true;
    const wanted = installHintWanted({ userAgent: agent, standalone, count: installHintCount() });
    line.hidden = !wanted;
    if (!wanted) return;
    line.textContent = t('install.rowText');
    try { hintStore?.setItem(INSTALL_HINT_KEY, String(installHintCount() + 1)); } catch { /* 저장 못 해도 안내는 띄운다 */ }
  }

  // 쉬운 추가 탭으로 연다(끌어다 놓기·'지금 다듬기'처럼 쉬운 추가로 되돌아오는 길).
  // #788: 공유로 들어온 주소를 받으면 그 값을 칸에 채운 채 연다(체험 모드에서는 저장하지 않는다).
  function openQuick(url = '', options = {}) {
    demoMode = options.demo === true;
    const note = $('quick-demo-note');
    // #788: 주소 없이 공유로 열렸으면 기존 안내 줄에 그 사실을 알린다(새 창·새 모양 없음).
    // 부팅 직후에는 세션 확인이 끝나기 전이라 ensureWritable이 로그인으로 보낸다 —
    // 이때는 안내만 남기고, 세션이 확정되면 flush가 같은 창을 다시 연다.
    const shareNotFound = options.shareNotFound === true;
    if (note) {
      note.hidden = !demoMode && !shareNotFound;
      note.textContent = demoMode ? SHARE_DEMO_NOTICE : (shareNotFound ? SHARE_NOT_FOUND_NOTICE : '');
    }
    if (shareNotFound && !demoMode) {
      const snap = deps.getMember?.()?.snapshot?.() || {};
      if (!snap.owned || deps.getSource?.() !== 'server') return;
    }
    if (!demoMode && !ensureWritable()) return;
    const fresh = !$('write-panel').open;
    deps.resetEditorBaseline?.();
    quickTarget = null; // 끌어다 놓기·붙여넣기 입구에는 '그 순간 다음' 목적지가 없다(이슈 671).
    deps.writePanel.open('easy');
    // 하은 2회차 ③: 창을 새로 열 때만 설정('지금 보고 있는 트리'·'늘 같은 트리')을 다시 읽는다 —
    // 이미 열린 창에 끌어다 놓을 때는 손으로 고른 트리를 유지한다.
    if (fresh) quickTreeId = resolveQuickTreeId(treeChoices());
    renderTreeLine();
    if (!url && fresh) renderPreview();
    if (url) {
      // 부팅 직후 화면 다시 그리기가 창을 닫으며 저장 확인을 묻지 않게 잠시 붙잡는다(#978 규칙 재사용).
      deps.holdPanel?.('write-panel', true);
      setTimeout(() => deps.holdPanel?.('write-panel', false), 1200);
      setQuickValue(url);
    }
    if (demoMode) {
      const hint = $('quick-install-hint');
      if (hint) hint.hidden = true;
    } else {
      deps.installPromptRefresh?.();
      maybeShowInstallHint();
    }
  }
  function resetQuick() {
    $('quick-url').value = '';
    findPicked = null;
    findPanel?.hide();
    placeQuickActions();
    renderPreview();
    youtubeSearchBar?.reset?.();
  }

  // 담은 뒤 안내 줄은 한 곳에서만 비운다(새 입력 시작·모달 열기). 지난 안내가 남던 문제(#343)를 여기서 막는다.
  function clearSavedNotice() {
    $('quick-notice').textContent = '';
    $('quick-notice').hidden = true;
    const refineButton = $('quick-refine');
    refineButton.hidden = true;
    refineButton.dataset.treeId = '';
    refineButton.dataset.momentId = '';
    // #627: 지난 안내의 꼬리표 줄도 함께 치운다. #739: 옛 줄 인스턴스도 거둔다(귀까지).
    if (quickTagLine) { quickTagLine.destroy(); quickTagLine = null; }
    $('quick-tagline')?.replaceChildren();
    // #37: 확정 때 띄운 '담았어요 · 지금 다듬기 →' 강조도 함께 거둔다.
    $('quick-notice-row')?.classList.remove('is-lit');
  }

  // #37(AI 고객 37회차): 꼬리표를 확정해도 눈에 보이는 변화가 없어 '지금 다듬기'를 따로 눌러야 한다고
  // 느꼈다 — 확정이 저장되면 '✓ 담았어요 · 지금 다듬기 →' 안내를 눈앞에 데려오고 도드라지게 띄운다.
  function lightSavedNotice(result) {
    if (!$('write-panel')?.open) return;
    const notice = $('quick-notice');
    if (!notice) return;
    if (savedState?.failureText) { savedState.failureText = ''; paintSavedCardStatus(); }
    if (!notice.textContent) notice.textContent = savedState ? savedStatusText() : savedNoticeText('');
    notice.hidden = false;
    setRefineTarget($('quick-refine'), result);
    const row = $('quick-notice-row');
    if (savedState) row?.classList?.add?.('is-saved-in-card');
    row?.scrollIntoView?.({ block: 'nearest' });
    row?.classList.add('is-lit');
  }

  // #627: 담은 직후 안내에 꼬리표 줄을 붙인다(창 안 #quick-tagline·떠 있는 안내 #quick-saved-tags 두 모양 같은 한 벌).
  // 방금 담은 순간은 꼬리표가 아직 없으므로 제목 해석 제안(재사용 먼저)이 흐린 칩으로 보인다. 눌러 확인한 것만 저장된다.
  function renderQuickTagline(host, result, savedTitle) {
    if (!host) return;
    // #739: 같은 host에 줄을 다시 그리기 전에 옛 줄을 거둔다 — 귀가 쌓이면 옛 순간에 저장된다.
    if (quickTagLine) { quickTagLine.destroy(); quickTagLine = null; }
    if (!deps.saveTags || !result?.treeId || !result?.momentId) { host.replaceChildren(); return; }
    const knownTags = [];
    for (const m of deps.listTrees?.().find(t => t.id === result.treeId)?.moments || []) {
      for (const k of Array.isArray(m.keywords) ? m.keywords : []) if (!knownTags.includes(k)) knownTags.push(k);
    }
    quickTagLine = renderTagLine({
      host,
      doc,
      moment: { id: result.momentId, title: savedTitle || '', keywords: [] },
      knownTags,
      writable: true,
      errorReserve: 100, // 쉬운 추가 창의 고정 단추(sticky 52px+아래 여백=72px) 위로 문구를 데려오고, 단추 그림자(10px)와 숨을 18px 남긴다(하은 2회차 손질 ①)
      onCommit: (keywords, momentId, dismissedTagSuggestions) => {
        // 하은 2회차 ④(261116): 안내판이 기억한 treeId는 '담을 때의 자리'다 — 누르는 시점에 지금 자리를
        // 다시 찾는다. 옮겨졌으면(옮기기는 순간 id를 지키는 길이다) 새 트리에 저장하고, 지워졌으면 저장을
        // 부르지 않고 실패를 돌려준다(꼬리표 줄이 칩을 꺼진 모양으로 되돌리고 다시 시도 안내를 보인다).
        const trees = deps.listTrees?.();
        const tree = trees ? trees.find((t) => (t.moments || []).some((m) => m.id === momentId)) : null;
        if (trees && !tree) return tagSaveFailure({ ok: false, error: t('quickAdd.tagMissing') });
        const saved = deps.saveTags({ treeId: (tree || trees?.find((t) => t.id === result.treeId))?.id || result.treeId, momentId, keywords, dismissedTagSuggestions });
        if (saved?.ok === false) {
          return tagSaveFailure({ ...saved, error: saved.error === 'readonly' ? t('quickAdd.tagReadOnly')
            : saved.error === 'notfound' ? t('quickAdd.tagMissing')
            : t('quickAdd.tagSaveError') });
        }
        lightSavedNotice(result);
        return saved;
      }
    });

    // 하은 2회차 손질 ②(261116): 꼬리표 저장이 실패하면 '✓ 담았어요' 안내가 성공을 말하면 안 된다 —
    // 창 안 안내·떠 있는 안내 두 모양 다 실패를 말한다.
    function tagSaveFailure(saved) {
      const text = t('quickAdd.tagFailed');
      if ($('write-panel').open) {
        $('quick-notice-row')?.classList?.remove?.('is-saved-in-card');
        if (savedState) { savedState.failureText = text; paintSavedCardStatus(); }
        else {
          const notice = $('quick-notice');
          if (notice) { notice.textContent = text; notice.hidden = false; }
        }
      } else {
        const savedText = $('quick-saved-text');
        if (savedText) savedText.textContent = text;
      }
      return saved;
    }
  }

  function fallbackTitle(url) {
    try { return suggestMomentTitle({url}, displayGeneratedMomentTitle) || ''; } catch { return ''; }
  }

  // ---- 어디에 담을까요?(#638 고른 트리 우선 → #2788 후속: 자세한 추가와 같은 칩 부품) ----
  // 트리 목록은 트리 메뉴(renderTreeMenu)와 같은 재료(LT41.trees)와 같은 이름 규칙(displayTreeTitle)을 쓴다.
  // treeChoices는 AI 입구 문맥(아래 #2567 2번)도 쓴다.
  function treeChoices() {
    const trees = deps.listTrees?.() || [];
    return trees.map(tree => ({ id: String(tree?.id || ''), name: displayTreeTitle(quickTreeName(tree)), inbox: tree?.inbox === true, count: Array.isArray(tree?.moments) ? tree.moments.length : 0 })).filter(tree => tree.id);
  }
  // 설정 '늘 같은 트리'로 정한 트리 — 없으면 빈 값.
  function starredTreeId() {
    const pref = deps.quickTargetPreference?.() || null;
    return pref?.mode === 'fixed' && pref.treeId ? String(pref.treeId) : '';
  }
  // #2924: 지금 화면이 트리 화면이면 그 트리, 첫 화면이면 빈 값(첫 화면 복귀는 다른 트리로 옮겨 간 것이 아니다).
  function screenTreeId() {
    if (String(deps.getCurrent?.() || '') === 'src064-orbit.html') return '';
    return String(deps.currentTreeId?.() || '');
  }
  // 처음 고르는 곳: 설정의 '늘 같은 트리' → 지난번 담은 곳 → 모아둔 순간 → 지금 보고 있는 트리 → 첫 트리.
  function resolveQuickTreeId(choices) {
    const starred = starredTreeId();
    if (starred && choices.some(tree => tree.id === starred)) return starred;
    // #2924: 마지막으로 담은 트리를 기기 저장에서 읽고, 저장소가 막혔거나 비었으면 이번에 담은 트리를 기억한다.
    const last = readLastPlace(deps.placeStorage) || lastQuickTreeId;
    const lastValid = Boolean(last) && choices.some(tree => tree.id === last);
    // #2924: 담을 때 보던 화면 트리도 기기 저장에서 읽는다 — 새로고침 뒤에도 같은 판단을 한다.
    // 저장소를 못 읽을 때만(null) 이번 화면의 기억을 쓴다. 빈 값은 첫 화면에서 담았다는 뜻이다.
    const storedOrigin = readLastPlaceOrigin(deps.placeStorage);
    const origin = storedOrigin === null ? lastQuickOriginTreeId : storedOrigin;
    const current = screenTreeId();
    const currentValid = Boolean(current) && choices.some(tree => tree.id === current);
    // #2924: 저장된 마지막 담은 트리가 먼저다. 담은 뒤 사용자가 다른 트리 화면으로 옮겨 간 경우에만
    // (지금 화면 트리가 담을 때 보던 트리와 다름) 그 화면 트리를 고른다.
    // 현재 트리가 담을 때 보던 트리 그대로면(예: A 화면에서 B에 담음) 이동하지 않은 것이다.
    if (lastValid) return currentValid && current !== origin ? current : last;
    // 모아둔 순간이 있으면 그곳(#2626 2 대표 결정). 아직 없으면 예전처럼 지금 트리(없으면 첫 트리)에 담고,
    // 트리가 하나도 없을 때만 모아둔 순간을 새로 만든다.
    const inbox = choices.find(tree => tree.inbox);
    if (inbox) return inbox.id;
    if (currentValid) return current;
    return choices[0]?.id || INBOX_PLACE;
  }
  function validPlace(id, choices = treeChoices()) {
    return id === NEW_PLACE || (id === INBOX_PLACE && !choices.some(tree => tree.inbox)) || choices.some(tree => tree.id === id);
  }
  function chosenTree(choices = treeChoices()) { return choices.find(tree => tree.id === quickTreeId) || null; }
  function selectedTreeName() {
    if (quickTreeId === NEW_PLACE) return newTreeName() || t('quickAdd.inbox');
    return chosenTree()?.name || t('quickAdd.inbox');
  }
  // #2945: 안내는 실제로 담긴 트리(result.treeId)의 이름을 쓴다 — 고른 트리가 없을 때만 '모아둔 순간'이다.
  function savedTreeNameFor(result) {
    if (result?.treeId) {
      const tree = (deps.listTrees?.() || []).find(item => item.id === result.treeId);
      if (tree) return displayTreeTitle(quickTreeName(tree, t('shell.tree')));
    }
    return selectedTreeName();
  }
  // #2830: 기본 이름 그대로인 inbox 트리만 '모아둔 순간' 안내·단추를 쓴다. 이름을 바꾼 inbox 트리(BTS)는
  // 사용자 이름으로 안내·단추·저장 줄을 맞춘다(자세한 추가 저장 줄과 같은 이름).
  function plainInbox(tree) { return Boolean(tree?.inbox) && tree.name === t('quickAdd.inbox'); }
  function newTreeName() { return String($('quick-new-tree-name')?.value || '').trim(); }
  let showAllPlaces = false;
  function findPickedActive() { return Boolean(findPicked && deps.writePanel?.tab?.() === 'find'); }
  function pickPlace(id) {
    if (!id) return;
    quickTreeId = id;
    quickTarget = null;
    $('quick-error').textContent = '';
    renderTreeLine();
    const target = id === NEW_PLACE ? $('quick-new-tree-name') : $('quick-place-chips')?.querySelector?.(`[data-place-id="${id}"]`);
    target?.focus?.();
  }
  function placeNote(choices) {
    const tree = chosenTree(choices);
    if (quickTreeId === NEW_PLACE) return t('quickAdd.placeNoteNew');
    // 이슈 671: '그 순간 다음에 담기'로 열렸으면 어느 순간 다음인지 알려 준다.
    if (quickTarget && tree) return quickTreeAfterText(quickTarget.title, tree.name);
    if (!tree) return choices.length ? t('quickAdd.placeNoteInbox') : t('quickAdd.placeNoteFirst');
    if (plainInbox(tree)) return t('quickAdd.placeNoteInbox');
    return t('quickAdd.placeNoteTree', { name: tree.name });
  }
  function baseSubmitText(choices) {
    if (findPickedActive()) return t('findAdd.submit');
    if (quickTreeId === NEW_PLACE) return t('quickAdd.submitNew');
    const tree = chosenTree(choices);
    return tree && !plainInbox(tree) ? t('quickAdd.submitTree', { name: tree.name }) : t('quickAdd.submitInbox');
  }
  // #2949: 담기 단추 글자가 저장 상태를 말한다('담는 중…' → 끝나면 '다음 영상 담기').
  function submitLabel(choices = treeChoices()) {
    if (!findPickedActive()) {
      if (savedState) return t('quickAdd.nextSubmit');
      if (pendingSave) {
        const status = pendingSave.status || {};
        const failures = ['offline', 'rejected', 'conflict', 'login'];
        if (failures.includes(status?.phase)) {
          const retry = ['offline', 'rejected'].includes(status.phase) && status.actions?.some(action => action.name === 'retry');
          return retry ? t('quickAdd.retrySave') : baseSubmitText(choices);
        }
        if (status?.phase === 'throttled') return t('header.unsavedPending');
        return t('quickAdd.saving');
      }
    }
    return baseSubmitText(choices);
  }
  function renderTreeLine() {
    const choices = treeChoices();
    if (!quickTreeId || !validPlace(quickTreeId, choices)) quickTreeId = resolveQuickTreeId(choices);
    // 이슈 671: 목적지 순간이 지금 고른 트리에 없으면(고르기를 바꿈) 목적지를 지운다.
    if (quickTarget && quickTarget.treeId !== quickTreeId) quickTarget = null;
    const { rows, folded } = placeRows(choices, { chosen: quickTreeId, showAll: showAllPlaces, withInbox: true });
    renderPlaceChips($('quick-place-chips'), {
      doc, rows, folded, chosen: quickTreeId,
      labels: { inbox: t('quickAdd.inbox'), inboxMarked: t('momentAdd.inboxMarked'), more: t('momentAdd.moreTrees'), newTree: t('momentAdd.newTreeChip') },
      onPick: pickPlace,
      onMore: () => { showAllPlaces = true; renderTreeLine(); }
    });
    const note = $('quick-place-note');
    if (note) note.textContent = placeNote(choices);
    const box = $('quick-new-tree');
    if (box) box.hidden = quickTreeId !== NEW_PLACE;
    const submit = $('quick-submit');
    if (submit) submit.textContent = submitLabel(choices);
  }

  // '▶ 크게 보기': 기존 크게 보기 창(LTMedia.openLightbox) 한 벌을 쓴다.
  function openLarge(url, title) {
    const open = deps.openLightbox || ((u, t) => globalThis.LTMedia?.openLightbox?.(u, t));
    try { void open(url, title || ''); } catch { /* 크게 보기를 못 열면 작은 줄 그대로 둔다 */ }
  }
  // 미리보기 카드: 상태 판정은 previewState, 꼬리표는 previewTag가 정한다(순수 함수).
  // 높이는 CSS가 고정하므로 상태가 바뀌어도 아래 버튼 자리가 움직이지 않는다.
  // #2949: 담은 결과 카드(미리보기 자리)와 그 아래 꼬리표 줄. 새 주소를 넣으면 기본 미리보기로 돌아간다.
  function savedStatusText() {
    if (!savedState) return '';
    if (savedState.failureText) return savedState.failureText;
    return savedTreeCardText(savedState.treeName) + (savedState.titleNote || '');
  }
  function paintSavedCardStatus() {
    const text = savedStatusText();
    const notice = $('quick-notice');
    if (notice) { notice.textContent = text; notice.hidden = !text; }
    const status = savedState?.statusEl || $('quick-preview')?.querySelector?.('.quick-saved-status');
    if (status) status.textContent = text;
  }
  function clearSavedState() {
    savedState = null;
    $('write-panel')?.classList?.remove?.('is-saved-card');
    $('quick-notice-row')?.classList?.remove?.('is-saved-in-card');
    const hint = $('quick-hint');
    if (hint) hint.textContent = t('quickAdd.dropHint');
    if (findGuideLine) findGuideLine.hidden = false;
  }
  // 담은 뒤에도 미리보기 칸에는 방금 담은 영상 카드가 남는다 — 썸네일·제목·'트리에서 보기'.
  function renderSavedCard(item, statusText) {
    const preview = $('quick-preview');
    if (!preview) return;
    const parsed = parseQuickUrl(item.url, describe);
    const isVideo = parsed.kind === 'youtube' || parsed.kind === 'tiktok' || parsed.kind === 'vimeo';
    const shownThumb = preview.querySelector?.('.quick-preview-media img')?.getAttribute?.('src')
      || preview.querySelector?.('.quick-preview-media img')?.src || '';
    const thumb = parsed.thumb || shownThumb;
    preview.dataset.state = 'saved';
    if (isVideo) preview.dataset.video = 'yes'; else delete preview.dataset.video;
    preview.dataset.media = thumb ? 'yes' : 'no';
    delete preview.dataset.source;
    const children = [];
    if (thumb) {
      const media = doc.createElement('div');
      media.className = 'quick-preview-media';
      const image = doc.createElement('img');
      image.alt = '';
      image.src = thumb;
      if (image.setAttribute) image.setAttribute('referrerpolicy', 'no-referrer');
      image.addEventListener?.('error', () => {
        media.remove?.();
        preview.dataset.media = 'no';
      }, { once: true });
      media.append(image);
      children.push(media);
    }
    const meta = doc.createElement('div');
    meta.className = 'quick-preview-meta';
    const title = doc.createElement('p');
    title.className = 'quick-preview-title';
    title.textContent = item.title || '';
    const status = doc.createElement('p');
    status.className = 'quick-saved-status';
    status.textContent = statusText;
    if (savedState) savedState.statusEl = status;
    const actions = doc.createElement('div');
    actions.className = 'quick-saved-actions';
    const view = doc.createElement('button');
    view.type = 'button';
    view.className = 'quick-preview-expand quick-saved-view';
    view.textContent = t('quickAdd.viewTree');
    view.addEventListener?.('click', () => viewSaved(item.result));
    actions.append(view);
    if (savedState) savedState.titleEl = title;
    meta.append(title, status, actions);
    children.push(meta);
    preview.replaceChildren();
    preview.append(...children);
  }
  // '트리에서 보기': 담은 트리로 이동한다(그 순간이 있으면 그 순간으로).
  function viewSaved(result) {
    if (!result?.treeId) return;
    if ($('write-panel')?.open) deps.requestClose?.('write-panel');
    const saved = $('quick-saved');
    if (saved) saved.hidden = true;
    deps.choose?.(result.treeId, result.momentId || '');
  }
  function renderPreview() {
    const input = $('quick-url');
    const parsed = parseQuickUrl(input.value, describe);
    const token = ++previewToken;
    const preview = $('quick-preview');
    const state = previewState(parsed);
    // #2949: 새 주소를 넣기 시작하면 담김 카드를 거두고 기본 안내·단추 글로 돌아간다.
    clearSavedState();
    renderTreeLine();
    preview.replaceChildren();
    preview.dataset.state = state;
    preview.dataset.media = 'no';
    delete preview.dataset.video;
    $('quick-paste').textContent = String(input.value ?? '').trim() ? QUICK_CLEAR_LABEL : QUICK_PASTE_LABEL;
    // 레거시 규칙 그대로: 담기 버튼은 저장 가능한 주소일 때만 눌린다(빈 칸·지원 안 함은 흐림).
    $('quick-submit').disabled = state !== 'youtube' && state !== 'link' && state !== 'tiktok' && state !== 'vimeo';
    clearSavedNotice();
    $('quick-error').textContent = '';
    if (pendingSave) paintSaveStatus(pendingSave.status);
    if (state === 'empty') {
      const empty = doc.createElement('p');
      empty.className = 'quick-preview-empty';
      empty.textContent = QUICK_EMPTY_PREVIEW;
      preview.append(empty);
      return;
    }
    if (state === 'invalid' || state === 'notvideo') {
      const guide = doc.createElement('p');
      guide.className = 'quick-preview-invalid';
      guide.textContent = state === 'notvideo' ? notVideoText(parsed) : QUICK_INVALID_PREVIEW;
      preview.append(guide);
      return;
    }
    if (parsed.thumb) {
      const media = doc.createElement('div');
      media.className = 'quick-preview-media';
      const image = doc.createElement('img');
      image.alt = ''; image.referrerPolicy = 'no-referrer'; image.src = parsed.thumb;
      // #2553(CTO 검토): 썸네일을 못 불러오면 깨진 그림 대신 빈 자리만 남긴다(틱톡 미리보기와 같은 처리).
      image.addEventListener('error', () => { media.remove(); preview.dataset.media = 'no'; }, {once: true});
      media.append(image);
      preview.append(media);
      preview.dataset.media = 'yes';
    }
    const meta = doc.createElement('div');
    meta.className = 'quick-preview-meta';
    const title = doc.createElement('p');
    title.className = 'quick-preview-title';
    title.textContent = fallbackTitle(parsed.value);
    // #2788 후속: 영상은 작은 한 줄 — 썸네일 + 제목(두 줄) + 채널 + '▶ 크게 보기'(누르면 크게 본다).
    if (state === 'youtube' || state === 'tiktok' || state === 'vimeo') {
      const channel = doc.createElement('p');
      channel.className = 'quick-preview-channel';
      channel.textContent = state === 'youtube' ? channelCache.get(parsed.videoId) || '' : '';
      const expand = doc.createElement('button');
      expand.type = 'button';
      expand.className = 'quick-preview-expand';
      expand.textContent = t('momentAdd.expand');
      expand.addEventListener?.('click', () => { openLarge(parsed.value, title.textContent); });
      meta.append(title, channel, expand);
      preview.dataset.video = 'yes';
    } else {
      const tag = doc.createElement('span');
      tag.className = 'quick-preview-tag';
      tag.textContent = previewTag(parsed.value, parsed.kind);
      meta.append(tag, title);
      delete preview.dataset.video;
    }
    preview.append(meta);
    if (state === 'youtube') void loadYouTubeTitle(parsed.videoId, title, token);
    if (state === 'tiktok') {
      preview.dataset.source = 'tiktok';
      if (!inflightTiktok.has(parsed.value) && !tiktokMeta.has(parsed.value)) tiktokTried.delete(parsed.value);
      void loadTiktokPreview(parsed.value, token);
    } else if (state === 'vimeo') {
      preview.dataset.source = 'vimeo';
      if (!inflightVimeo.has(parsed.value) && !vimeoMeta.has(parsed.value)) vimeoTried.delete(parsed.value);
      void loadVimeoPreview(parsed.value, token);
    } else delete preview.dataset.source;
  }
  // #791: 틱톡 영상 정보는 서버 oEmbed 프록시(/api/tiktok/oembed)로만 받는다 — 같은 주소 요청은 한 번만 보낸다.
  function loadTiktokMeta(url) {
    if (tiktokMeta.has(url)) return Promise.resolve(tiktokMeta.get(url));
    let running = inflightTiktok.get(url);
    if (!running) {
      running = fetchTiktokMetadata(url, fetchImpl).then(meta => {
        inflightTiktok.delete(url);
        tiktokTried.add(url);
        if (meta) tiktokMeta.set(url, meta);
        return meta;
      });
      inflightTiktok.set(url, running);
    }
    return running;
  }
  function tiktokSettled(url) { return tiktokMeta.has(url) || tiktokTried.has(url); }
  // 담기 직전에 받아 둔 정보가 없으면 상한까지만 기다린다. 넘기거나 실패해도 막지 않는다.
  function settleTiktok(url) {
    if (tiktokSettled(url)) return Promise.resolve();
    let timer = null;
    const timedOut = new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, tiktokWaitMs)); });
    return Promise.race([loadTiktokMeta(url), timedOut]).then(() => {}, () => {}).finally(() => clearTimeout(timer));
  }
  // 미리보기: 받은 제목을 보이고, 썸네일(허용 호스트만)을 세로 그림으로 얹는다. 못 받았으면 제목을 적어 달라는 안내를 보인다.
  async function loadTiktokPreview(url, token) {
    const meta = await loadTiktokMeta(url);
    if (token !== previewToken) return;
    const preview = $('quick-preview');
    const title = preview.querySelector('.quick-preview-title');
    if (!meta) {
      preview.dataset.tiktokTitle = 'needed';
      if (title) title.textContent = t('tiktok.titleNeeded');
      return;
    }
    delete preview.dataset.tiktokTitle;
    if (title && meta.title) title.textContent = meta.title;
    const tiktokChannel = preview.querySelector('.quick-preview-channel');
    if (tiktokChannel && meta.channel) tiktokChannel.textContent = meta.channel;
    const thumb = safeTiktokThumbnail(meta.thumbnail);
    if (thumb && !preview.querySelector('.quick-preview-media')) {
      const media = doc.createElement('div');
      media.className = 'quick-preview-media';
      const image = doc.createElement('img');
      image.alt = ''; image.referrerPolicy = 'no-referrer'; image.src = thumb;
      image.addEventListener('error', () => { media.remove(); preview.dataset.media = 'no'; }, {once: true});
      media.append(image);
      preview.prepend(media);
      preview.dataset.media = 'yes';
    }
  }
  // #791 2단계: 비메오 영상 정보는 서버 비메오 oEmbed 프록시(/api/vimeo/oembed)로만 받는다 — 같은 주소 요청은 한 번만 보낸다.
  function loadVimeoMeta(url) {
    if (vimeoMeta.has(url)) return Promise.resolve(vimeoMeta.get(url));
    let running = inflightVimeo.get(url);
    if (!running) {
      running = fetchVimeoMetadata(url, fetchImpl).then(meta => {
        inflightVimeo.delete(url);
        vimeoTried.add(url);
        if (meta) vimeoMeta.set(url, meta);
        return meta;
      }).catch(() => {
        inflightVimeo.delete(url);
        vimeoTried.add(url);
        return null;
      });
      inflightVimeo.set(url, running);
    }
    return running;
  }
  function vimeoSettled(url) { return vimeoMeta.has(url) || vimeoTried.has(url); }
  // 담기 직전에 받아 둔 정보가 없으면 상한까지만 기다린다. 넘기거나 실패해도 막지 않는다(비공개 판정만 막는다).
  function settleVimeo(url) {
    if (vimeoSettled(url)) return Promise.resolve();
    let timer = null;
    const timedOut = new Promise(resolve => { timer = setTimeout(resolve, Math.max(0, vimeoWaitMs)); });
    return Promise.race([loadVimeoMeta(url), timedOut]).then(() => {}, () => {}).finally(() => clearTimeout(timer));
  }
  // 미리보기: 받은 제목을 보이고, 썸네일(허용 호스트만)을 얹는다. 비공개면 안내를 보이고 담기 단추를 막는다.
  // 못 받았으면 제목을 적어 달라는 안내를 보인다(틱톡과 같은 규칙).
  async function loadVimeoPreview(url, token) {
    const meta = await loadVimeoMeta(url);
    if (token !== previewToken) return;
    const preview = $('quick-preview');
    const title = preview.querySelector('.quick-preview-title');
    if (meta?.blocked) {
      preview.dataset.vimeoBlocked = 'yes';
      if (title) title.textContent = t('vimeo.privateNotice');
      const submit = $('quick-submit');
      if (submit) submit.disabled = true;
      return;
    }
    if (!meta) {
      preview.dataset.vimeoTitle = 'needed';
      if (title) title.textContent = t('vimeo.titleNeeded');
      return;
    }
    delete preview.dataset.vimeoTitle;
    if (title && meta.title) title.textContent = meta.title;
    const vimeoChannel = preview.querySelector('.quick-preview-channel');
    if (vimeoChannel && meta.channel) vimeoChannel.textContent = meta.channel;
    const thumb = safeVimeoThumbnail(meta.thumbnail);
    if (thumb && !preview.querySelector('.quick-preview-media')) {
      const media = doc.createElement('div');
      media.className = 'quick-preview-media';
      const image = doc.createElement('img');
      image.alt = ''; image.referrerPolicy = 'no-referrer'; image.src = thumb;
      image.addEventListener('error', () => { media.remove(); preview.dataset.media = 'no'; }, {once: true});
      media.append(image);
      preview.prepend(media);
      preview.dataset.media = 'yes';
    }
  }
  // 제목은 기존 서버 oEmbed 프록시에서만 받는다(썸네일이 200이어도 없는 영상일 수 있어 실패는 조용히 넘긴다).
  // 받아 둔 제목은 titleCache에 남고, 저장 시(#344) mediaMetadata.title로 함께 넘어가 자동 제목이 된다.
  // 미리보기 제목과 저장 제목은 같은 값이다 — 못 받았으면 둘 다 기존 규칙(fallbackTitle)으로 물러난다.
  // #638: 같은 영상 제목 요청은 한 번만 보낸다(저장 뒤 채움과 미리보기가 경합해도). 노드가 없는 부름(저장 뒤 채움)도 받는다.
  async function loadYouTubeTitle(videoId, node, token) {
    if (!videoId) return '';
    if (titleCache.has(videoId)) {
      const cached = titleCache.get(videoId);
      fillPendingTitle(videoId, cached);
      if (node) node.textContent = cached;
      return cached;
    }
    let running = inflightTitles.get(videoId);
    if (!running) {
      running = fetchVideoMetadata(videoId, fetchImpl, { attempts: titleAttempts, retryMs: titleRetryMs }).then(meta => {
        const title = meta?.title || '';
        if (meta?.channel) channelCache.set(videoId, meta.channel);
        inflightTitles.delete(videoId);
        if (title) {
          titleCache.set(videoId, title);
          fillPendingTitle(videoId, title);
        }
        return title;
      }).catch(() => {
        inflightTitles.delete(videoId);
        return '';
      });
      inflightTitles.set(videoId, running);
    }
    const title = await running;
    if (!title) return '';
    if (node && token === previewToken && node.isConnected !== false) {
      node.textContent = title;
      const channel = $('quick-preview')?.querySelector?.('.quick-preview-channel');
      if (channel && channelCache.has(videoId)) channel.textContent = channelCache.get(videoId);
    }
    return title;
  }

  // #638 제목 경합: 제목이 도착하기 전에 담았으면 저장한 순간을 기록해 두었다가, 제목이 도착하면
  // 그 순간의 영상 제목을 채운다. backfillTitles(#347 후속 B)의 적용은 자동 제목('<도메인>에서
  // 간직한 순간' — 담기 때 기본 문구로 저장된 것)까지 영상 제목으로 바로잡고(#678 후속), 사용자가
  // 직접 쓴 제목은 덮이지 않는다. 이 화면에서 방금 담은 순간만 채운다(이미 저장된 다른 순간은
  // 자동으로 고치지 않는다 — 그 길은 기존 title-backfill이 맡는다).
  function fillPendingTitle(videoId, title) {
    const pending = pendingTitleFill;
    if (!pending || pending.videoId !== videoId || !title) return;
    pendingTitleFill = null;
    try {
      deps.getMember().apply('backfillTitles', { items: [{ treeId: pending.treeId, momentId: pending.momentId, url: pending.url, mediaMetadata: { title } }] });
    } catch { return; /* 저장 연결이 끊겼으면 조용히 둔다 — 다음 불러오기 때 title-backfill이 채운다 */ }
    // #2931: 저장 확인이 끝나기 전에 제목이 도착했으면, 뒤에 그려질 담은 안내도 실제 제목을 쓰게 한다.
    if (pendingSave && pendingSave.result?.treeId === pending.treeId && pendingSave.result?.momentId === pending.momentId) {
      pendingSave.titleInput = { ...pendingSave.titleInput, url: pending.url, mediaMetadata: { ...pendingSave.titleInput?.mediaMetadata, title } };
      pendingSave.savedTitle = savedTitleFor(pendingSave.titleInput, displayGeneratedMomentTitle);
      pendingSave.titleNeeded = false;
    }
    refreshSavedNoticeAfterTitle(pending, title);
  }
  // #2911: 저장 뒤 제목이 도착하면 그 순간을 가리키던 임시 제목·고치기 안내도 실제 제목으로 바꾼다.
  function refreshSavedNoticeAfterTitle(pending, title) {
    if (savedState && savedState.result?.treeId === pending.treeId && savedState.result?.momentId === pending.momentId) {
      savedState.savedTitle = title;
      const titleEl = savedState.titleEl || $('quick-preview')?.querySelector?.('.quick-preview-title');
      if (titleEl) titleEl.textContent = title;
    }
    const refine = $('quick-refine');
    if ($('write-panel')?.open && refine?.dataset?.momentId === pending.momentId && refine?.dataset?.treeId === pending.treeId) return;
    const savedRefine = $('quick-saved-refine');
    if (!$('write-panel')?.open && !$('quick-saved')?.hidden && savedRefine?.dataset?.momentId === pending.momentId && savedRefine?.dataset?.treeId === pending.treeId) {
      const savedText = $('quick-saved-text');
      if (savedText) savedText.textContent = quickSavedTreeText(savedTreeNameFor(savedState?.result || { treeId: pending.treeId })) + (savedState?.titleNote || '');
    }
  }
  // #2931: 제목을 끝내 받지 못했을 때만 '제목을 불러오지 못했어요' 안내를 붙인다.
  function markPendingTitleFailed(videoId) {
    const pending = pendingTitleFill;
    if (!pending || pending.videoId !== videoId || titleCache.has(videoId)) return;
    pendingTitleFill = null;
    if (pendingSave && pendingSave.result?.treeId === pending.treeId && pendingSave.result?.momentId === pending.momentId) pendingSave.titleNeeded = true;
    const note = ' ' + t('youtube.titleNeeded');
    const fallback = savedTitleFor({ url: pending.url }, displayGeneratedMomentTitle);
    if (savedState && savedState.result?.treeId === pending.treeId && savedState.result?.momentId === pending.momentId) {
      savedState.titleNote = note;
      if ($('write-panel')?.open) paintSavedCardStatus();
    }
    const refine = $('quick-refine');
    if ($('write-panel')?.open && refine?.dataset?.momentId === pending.momentId && refine?.dataset?.treeId === pending.treeId) {
      if (!savedState) {
        const notice = $('quick-notice');
        if (notice) { notice.textContent = savedNoticeText(fallback) + note; notice.hidden = false; }
      }
      return;
    }
    const savedRefine = $('quick-saved-refine');
    if (!$('write-panel')?.open && !$('quick-saved')?.hidden && savedRefine?.dataset?.momentId === pending.momentId && savedRefine?.dataset?.treeId === pending.treeId) {
      const savedText = $('quick-saved-text');
      if (savedText) savedText.textContent = quickSavedTreeText(savedTreeNameFor(savedState?.result || { treeId: pending.treeId })) + note;
    }
  }
  // #2911: 저장한 뒤에도 제목을 한 번 더 받아 본다 — 미리보기 요청이 실패한 뒤에 담아도 늦게라도 제목을 채운다.
  async function fillSavedYouTubeTitle(videoId) {
    const title = await loadYouTubeTitle(videoId, null, -1);
    if (title || pendingTitleFill?.videoId !== videoId || titleCache.has(videoId)) return;
    await new Promise(resolve => setTimeout(resolve, savedTitleRetryMs));
    if (pendingTitleFill?.videoId !== videoId || titleCache.has(videoId)) return;
    const again = await loadYouTubeTitle(videoId, null, -1);
    if (again || pendingTitleFill?.videoId !== videoId || titleCache.has(videoId)) return;
    markPendingTitleFailed(videoId);
  }
  // #2931: 제목 요청이 이미 떠 있으면 단추에 '제목 받는 중…'을 보이고 최대 titleWaitMs(2초)만 기다린다.
  // 기다리는 동안 같은 주소로 다시 눌러도 한 번만 저장한다. 시간이 지나면 제목 없이 저장하고, 뒤에 오면 채운다.
  function setTitleWaitingButton() {
    const button = $('quick-submit');
    if (!button) return;
    button.disabled = true;
    button.textContent = t('quickAdd.titleWaiting');
  }
  function restoreSubmitAfterTitleWait() {
    renderTreeLine();
    const button = $('quick-submit');
    if (!button) return;
    const state = previewState(parseQuickUrl($('quick-url').value, describe));
    button.disabled = !(state === 'youtube' || state === 'link' || state === 'tiktok' || state === 'vimeo');
  }
  async function waitForYouTubeTitleThenSave(parsed, url, options) {
    let timer = null;
    try {
      const running = loadYouTubeTitle(parsed.videoId, null, -1).catch(() => '');
      const timedOut = new Promise(resolve => { timer = setTimeout(() => resolve('__timeout__'), titleWaitMs); });
      await Promise.race([running, timedOut]);
    } finally {
      clearTimeout(timer);
      titleWaiting.delete(parsed.videoId);
      restoreSubmitAfterTitleWait();
    }
    if ($('write-panel')?.open && parseQuickUrl($('quick-url').value, describe).value !== url) return;
    saveUrl(url, { ...options, titleSettled: true });
  }

  // 붙여넣기/지우기 알약: 값이 있으면 지우기, 비었으면 클립보드에서 주소를 읽어 넣는다.
  function readClipboardText() {
    if (deps.readClipboard) return Promise.resolve().then(() => deps.readClipboard());
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard?.readText) return Promise.reject(new Error('no-clipboard'));
    return clipboard.readText();
  }
  async function togglePaste() {
    const input = $('quick-url');
    if (String(input.value ?? '').trim()) {
      input.value = '';
      renderPreview();
      input.focus();
      return;
    }
    try {
      const text = String((await readClipboardText()) ?? '').trim();
      if (!text) { deps.notify(QUICK_PASTE_EMPTY); input.focus(); return; }
      input.value = text;
      renderPreview();
      focusUrlStart();
    } catch {
      deps.notify(QUICK_PASTE_ERROR);
      input.focus();
    }
  }

  function submitQuick(event) {
    event?.preventDefault?.();
    if (demoMode) { deps.notify?.(SHARE_DEMO_SUBMIT_NOTICE); return; }
    const parsed = parseQuickUrl($('quick-url').value, describe);
    if (parsed.status !== 'ok') {
      $('quick-error').textContent = parsed.status === 'empty' ? QUICK_EMPTY_ERROR
        : parsed.status === 'notvideo' ? notVideoText(parsed) : QUICK_INVALID_ERROR;
      $('quick-url').focus();
      return;
    }
    saveUrl(parsed.value);
  }

  // 미리보기 때 받아 둔 영상 제목을 저장 입력에 붙인다(#344). 못 받았으면(늦은 응답·oEmbed 실패) 붙이지 않고
  // 기존 도메인 규칙(suggestMomentTitle의 마음 한마디·링크 규칙)으로 물러난다.
  function quickMediaTitle(url) {
    const parsed = parseQuickUrl(url, describe);
    if (parsed.status === 'ok' && parsed.kind === 'tiktok') {
      // #791: platform·videoId·영상 정보를 한 묶음으로 넘긴다. 긴 주소는 사용자가 넣은 그대로 두고, 짧은 주소(번호 없음)만 정식 주소로 바꿔 담는다.
      const fields = tiktokSaveFields(tiktokMeta.get(parsed.value));
      if (parsed.videoId) delete fields.url;
      return fields;
    }
    if (parsed.status === 'ok' && parsed.kind === 'vimeo') {
      // #791 2단계: 비메오도 platform·videoId·영상 정보를 한 묶음으로 넘긴다. 주소는 넣은 그대로 둔다(미등록 공개 해시 보존).
      return vimeoSaveFields(vimeoMeta.get(parsed.value));
    }
    if (parsed.status !== 'ok' || parsed.kind !== 'youtube' || !parsed.videoId) return {};
    const title = titleCache.get(parsed.videoId) || '';
    return title ? { mediaMetadata: { title } } : {};
  }

  // 꼬리표 제안에는 저장 제목을 쓰고, 안내 줄에서만 자동 생성 문구를 번역한다.
  function savedTitleFor(input, formatGenerated) {
    try { return suggestMomentTitle(input, formatGenerated) || ''; } catch { return ''; }
  }

  // 저장 한 번 = member.apply('quickAdd', {url, treeId?, mediaMetadata?}). #638: 지금 고른 트리(quickTreeId)에 담는다 —
  // 트리가 0개거나 고르지 못했으면 treeId를 빼 기존 규칙(기본 트리 생성·inbox)으로 물러난다. 성공하면 칸을 비우고
  // 초점을 유지해 연속 추가가 된다. 칸을 비울 때 renderPreview가 지난 안내를 먼저 지우므로, 안내는 저장 직후 값으로 다시 세운다.
  // #876(규칙 1): 같은 트리에 같은 영상·같은 장면이 이미 있으면 막지 말고 담기 전에 한 번 알려 준다 —
  // [그래도 담기]를 누르면(force) 이 판정을 다시 보지 않고 담는다. [그 순간 보기]·닫기는 아무것도 담지 않는다.
  // #876(규칙 3): 다른 트리에 같은 영상이 있으면 막지 않고 담은 뒤 한 줄 알린다.
  function sameVideoNotice(trees, treeId, url) {
    const others = treesWithSameVideo(trees, { excludeTreeId: treeId, url });
    if (!others.length) return '';
    const names = others.map(tree => displayTreeTitle(quickTreeName(tree)));
    return names.length === 1 ? t('quickAdd.alsoOne', {name: names[0]}) : t('quickAdd.alsoSeveral', {name: names[0], count: names.length - 1});
  }
  const retryAllowed = (status) => ['offline', 'rejected'].includes(status?.phase) && status.actions?.some(a => a.name === 'retry');
  const failedSave = (status) => ['offline', 'rejected', 'conflict', 'login'].includes(status?.phase);
  function clearSlowSave() {
    if (slowSaveTimer) { clearTimeout(slowSaveTimer); slowSaveTimer = null; }
  }
  function armSlowSave(item) {
    clearSlowSave();
    if (!(slowSaveMs > 0)) return;
    slowSaveTimer = setTimeout(() => {
      slowSaveTimer = null;
      if (pendingSave !== item) return;
      const status = item.status || {};
      if (failedSave(status)) return;
      item.slowShown = true;
      if (!$('write-panel')?.open) return;
      const notice = $('quick-notice');
      if (notice) { notice.textContent = t('quickAdd.saveSlow'); notice.hidden = false; }
    }, slowSaveMs);
  }
  function paintSaveStatus(status) {
    if (!$('write-panel').open) return;
    const retry = retryAllowed(status) && parseQuickUrl($('quick-url').value, describe).value === pendingSave?.url;
    const notice = $('quick-notice');
    const button = $('quick-submit');
    if (failedSave(status)) {
      notice.textContent = t(retry ? 'quickAdd.saveRetryPrompt' : 'header.unsavedFailed');
      notice.hidden = false;
      $('quick-notice-row')?.classList?.remove?.('is-saved-in-card');
      button.disabled = !retry;
    } else {
      // #2949: 저장 중에는 새 줄을 끼우지 않는다 — 단추 글자('담는 중…')가 알린다.
      // #2958: 오래 걸리는 저장은 이유·다시 시도 안내를 한 줄 보여 준다(보통 저장은 그대로 숨김).
      notice.textContent = pendingSave?.slowShown ? t('quickAdd.saveSlow') : '';
      notice.hidden = !pendingSave?.slowShown;
      $('quick-notice-row')?.classList?.remove?.('is-saved-in-card');
      button.disabled = true;
    }
    button.textContent = submitLabel();
  }
  function onSaveStatus(status) {
    const item = pendingSave;
    if (!item) return;
    if (deps.getMember() !== item.member) { clearSlowSave(); pendingSave = null; return; }
    item.status = status;
    if (status?.phase !== 'synced' || status.dirty) { paintSaveStatus(status); return; }
    clearSlowSave();
    pendingSave = null;
    if (deps.getSource() !== 'server' || isVisitMode()) return;
    const { member, url, result } = item;
    if (item.makePublic && result?.treeId) {
      Promise.resolve().then(() => deps.setTreeVisibility?.(result.treeId, 'public'))
        .catch(() => deps.notify?.(t('quickAdd.publicFailed')));
    }
    if (!canRefine(result) || (member.hasMoment && !member.hasMoment(result.treeId, result.momentId))) {
      renderPreview();
      if ($('write-panel').open) $('quick-error').textContent = t('header.unsavedFailed');
      else deps.notify?.(t('header.unsavedFailed'));
      return;
    }
    let nextTyped = false;
    if ($('write-panel').open) {
      const typed = parseQuickUrl($('quick-url').value, describe).value;
      nextTyped = !!typed && typed !== url;
      if (!nextTyped && typed === url) {
        $('quick-url').value = '';
        renderPreview();
        if (doc.activeElement === $('quick-submit') || doc.activeElement === doc.body) $('quick-url').focus();
      } else renderPreview();
    }
    // 저장을 기다리는 동안 다음 주소를 이미 넣었으면 그 미리보기·담기 단추를 담김 카드로 덮지 않는다.
    if (!nextTyped) showSaved(item);
    const otherTreeNotice = sameVideoNotice(deps.listTrees?.() || [], result.treeId, url);
    if (otherTreeNotice) deps.notify?.(otherTreeNotice);
    deps.installPromptRefresh?.();
  }
  function saveUrl(url, options = {}) {
    const member = deps.getMember();
    if (pendingSave && pendingSave.member !== member) { clearSlowSave(); pendingSave = null; }
    if (pendingSave) {
      // 다시 담기는 기존 미저장 순간을 전송한다. 새 순간이나 새 요청 키를 만들지 않는다.
      if (pendingSave.url === url && retryAllowed(pendingSave.status)) void member.act('retry');
      return false;
    }
    const parsed = parseQuickUrl(url, describe);
    // #791: 틱톡은 영상 정보를 받은 뒤에 담아야 platform·videoId가 같이 저장된다. 이미 받았거나 받아 본 주소는 바로,
    // 아니면 상한까지만 기다렸다 담는다(실패해도 막지 않고 주소만 담는다). 기다리는 중 같은 주소를 다시 눌러도 한 번만 담는다.
    if (parsed.status === 'ok' && parsed.kind === 'tiktok' && !options.settled && !tiktokSettled(parsed.value)) {
      if (tiktokSaving.has(parsed.value)) return true;
      tiktokSaving.add(parsed.value);
      void settleTiktok(parsed.value).then(() => { tiktokSaving.delete(parsed.value); saveUrl(url, { ...options, settled: true }); });
      return true;
    }
    // #791 2단계: 비메오도 영상 정보를 받은 뒤에 담는다. 기다리는 중 다시 눌러도 한 번만 담는다.
    // 비공개로 판정됐으면 담지 않고 안내한다(공개 영상만 담기).
    if (parsed.status === 'ok' && parsed.kind === 'vimeo' && !options.settled && !vimeoSettled(parsed.value)) {
      if (vimeoSaving.has(parsed.value)) return true;
      vimeoSaving.add(parsed.value);
      void settleVimeo(parsed.value).then(() => { vimeoSaving.delete(parsed.value); saveUrl(url, { ...options, settled: true }); });
      return true;
    }
    if (parsed.status === 'ok' && parsed.kind === 'vimeo' && vimeoMeta.get(parsed.value)?.blocked) {
      deps.notify?.(t('vimeo.privateNotice'));
      return false;
    }
    // #2949: 영상 주소가 아닌 유튜브 주소(피드·채널·검색·재생목록만 등)는 담지 않는다.
    if (parsed.status === 'notvideo') {
      const message = notVideoText(parsed);
      if ($('write-panel')?.open) { $('quick-error').textContent = message; $('quick-url').focus?.(); }
      else deps.notify?.(message);
      return false;
    }
    // #2931: 미리보기의 YouTube 제목 요청이 아직 떠 있으면 단추에 '제목 받는 중…'을 보이고 최대 2초 기다린다.
    if (parsed.status === 'ok' && parsed.kind === 'youtube' && parsed.videoId && !options.titleSettled && titleWaitMs > 0
      && !titleCache.has(parsed.videoId) && inflightTitles.has(parsed.videoId)) {
      if (titleWaiting.has(parsed.videoId)) return true;
      titleWaiting.add(parsed.videoId);
      setTitleWaitingButton();
      void waitForYouTubeTitleThenSave(parsed, url, options);
      return true;
    }
    $('quick-saved').hidden = true;
    // #638: 담을 트리는 저장 시점에 정한다 — 창을 열지 않고 끌어다 놓기로 바로 담는 길에서도 지금 고른 트리에 담긴다.
    // 새 트리는 열린 창에서 이름을 받을 때만 고를 수 있다(창 없이 끌어다 놓아 담으면 처음 고르는 곳으로).
    if (!quickTreeId || !validPlace(quickTreeId) || (quickTreeId === NEW_PLACE && !$('write-panel')?.open)) quickTreeId = resolveQuickTreeId(treeChoices());
    if (quickTreeId === NEW_PLACE) return saveNewTree(url, parsed, member);
    // 이슈 671: '그 순간 다음에 담기' 목적지가 지금 고른 트리에 유효하면 저장에 함께 넘긴다.
    if (quickTarget && quickTarget.treeId !== quickTreeId) quickTarget = null;
    const targetParent = quickTarget?.treeId === quickTreeId ? quickTarget.id : '';
    // #876 규칙 1: 담기 전에 같은 영상·같은 장면을 한 번 알려 준다(막지 않는다). 판정은 quick-intake 한 벌.
    if (!options.force) {
      const trees = deps.listTrees?.() || [];
      const targetTree = trees.find(tree => tree.id === quickTreeId) || null;
      const dup = targetTree ? findSameVideoInTree(targetTree, url) : null;
      if (dup) {
        deps.videoDup?.open({
          treeId: quickTreeId,
          momentId: dup.id,
          treeName: selectedTreeName(),
          dateText: quickDuplicateDate(dup.date),
          noun: sameMomentNoun({ url }),
          onContinue: () => { saveUrl(url, { force: true }); },
          // #2958: 건너뛰면 담지 않고 주소 칸을 비운다 — ×를 눌러도 '저장하지 않고 닫을까요?'가 다시 뜨지 않는다.
          onSkip: () => {
            $('quick-url').value = '';
            renderPreview();
            $('quick-url').focus?.();
          },
        });
        return false;
      }
    }
    const realTreeId = quickTreeId === INBOX_PLACE ? '' : quickTreeId;
    const mediaInput = quickMediaTitle(url);
    const input = { url, ...(realTreeId ? { treeId: realTreeId } : {}), ...(targetParent ? { parentId: targetParent } : {}), ...mediaInput };
    // #2985: 제목을 받지 못한 영상의 기본 저장 제목은 화면 언어로 남긴다(한국어 기본 제목은 도메인 규칙 그대로 두어 기존 저장 모양을 바꾸지 않는다).
    if (parsed.status === 'ok' && !mediaInput.mediaMetadata?.title) {
      const generated = fallbackTitle(url);
      let defaultTitle = '';
      try { defaultTitle = suggestMomentTitle({url}) || ''; } catch { defaultTitle = ''; }
      if (generated && generated !== defaultTitle) input.title = generated;
    }
    let result = null;
    // #978: 저장은 동기화 끝에 화면을 다시 그리며 열린 창을 닫으려 한다(choose → show → closePanels). 지금
    // 담는 중인 창은 '아직 안 넣은 것'이 아니므로 물음 없이 열어 둔다 — 저장이 끝나면 바로 푼다.
    let held = false;
    // #1001 마지막: 고른 트리가 있으면 그 트리 안 변경 — (3)의 meta 모델 전용 길로 화면을 다시 띄우지 않는다.
    // 트리를 못 골랐으면(inbox 신규 생성) 재적재를 유지한다.
    try { deps.holdPanel?.('write-panel', true); held = true; result = member.apply('quickAdd', input, undefined, input.treeId ? {moment:true} : undefined) || null; }
    catch (error) { if (held) deps.holdPanel?.('write-panel', false); $('quick-error').textContent = error.message; return false; }
    if (held) deps.holdPanel?.('write-panel', false);
    quickTarget = null;
    // #638 제목 경합: 제목을 못 받은 채 담았으면(저장 제목이 기본 문구로 떨어짐) 저장한 순간을 기록해 두고,
    // 제목이 도착하면 그 순간의 영상 제목을 채운다. 미리보기 때 요청이 이미 달리고 있으면 그 응답이 채운다.
    armPendingTitleFill(parsed, url, result);
    return startPending(member, url, parsed, input, result);
  }
  function armPendingTitleFill(parsed, url, result) {
    if (parsed.status === 'ok' && parsed.kind === 'youtube' && parsed.videoId && !titleCache.has(parsed.videoId) && result?.treeId && result?.momentId) {
      pendingTitleFill = { treeId: result.treeId, momentId: result.momentId, videoId: parsed.videoId, url };
      void fillSavedYouTubeTitle(parsed.videoId);
    }
  }
  function startPending(member, url, parsed, input, result, extra = {}) {
    const titleInput = { url, mediaMetadata: input.mediaMetadata };
    const savedTitle = savedTitleFor(titleInput, displayGeneratedMomentTitle);
    // #791: 틱톡·비메오 제목을 못 받았으면 담은 뒤 안내에 고치기 안내를 붙인다.
    // #2931: 유튜브는 저장 뒤 제목이 도착할 수 있으므로 끝내 못 받았을 때만(markPendingTitleFailed) 붙인다.
    const titleNeeded = parsed.status === 'ok' && (parsed.kind === 'tiktok' || parsed.kind === 'vimeo') && !input.mediaMetadata?.title;
    // 지난번 담은 곳 — 다음에 열 때 이 칩이 골라져 있다(자세한 추가와 같은 칸).
    if (result?.treeId) {
      lastQuickTreeId = String(result.treeId);
      lastQuickOriginTreeId = screenTreeId();
      rememberPlace(result.treeId, deps.placeStorage);
      // #2924: 담을 때 보던 화면 트리도 기기 저장에 남겨 새로고침 뒤에도 '옮겨 감'을 가린다.
      rememberPlaceOrigin(lastQuickOriginTreeId, deps.placeStorage);
    }
    // apply는 기기에 먼저 반영한다. 서버가 같은 기록을 확인하기 전에는 성공 안내를 그리지 않는다.
    pendingSave = { member, url, result, titleInput, savedTitle, titleNeeded, ...extra };
    armSlowSave(pendingSave);
    onSaveStatus(member.status());
    return true;
  }
  // #2788 후속: '+ 새 트리 만들기' — 이 순간이 새 트리의 시작 순간이 된다(자세한 추가와 같은 member.apply('new')).
  // 이름이 비면 담지 않고 이유를 보인다. '공개'를 켰으면 서버가 저장을 확인한 뒤 공개로 바꾼다(기본은 나만 보기).
  function saveNewTree(url, parsed, member) {
    const name = newTreeName();
    if (!name) {
      $('quick-error').textContent = t('momentAdd.newTreeNeeded');
      $('quick-new-tree-name')?.focus?.();
      return false;
    }
    const mediaInput = quickMediaTitle(url);
    const input = { ...mediaInput, url, relation: '', subject: name };
    if (parsed.status === 'ok' && !mediaInput.mediaMetadata?.title) {
      const generated = fallbackTitle(url);
      let defaultTitle = '';
      try { defaultTitle = suggestMomentTitle({url}) || ''; } catch { defaultTitle = ''; }
      if (generated && generated !== defaultTitle) input.title = generated;
    }
    const makePublic = $('quick-new-tree-public')?.checked === true;
    let result = null;
    let held = false;
    try { deps.holdPanel?.('write-panel', true); held = true; result = member.apply('new', input) || null; }
    catch (error) { if (held) deps.holdPanel?.('write-panel', false); $('quick-error').textContent = error.message; return false; }
    if (held) deps.holdPanel?.('write-panel', false);
    quickTarget = null;
    // 다음 담기는 방금 만든 트리에 — 이름 칸·공개 표시는 비운다.
    if (result?.treeId) quickTreeId = result.treeId;
    const nameField = $('quick-new-tree-name');
    if (nameField) nameField.value = '';
    const publicBox = $('quick-new-tree-public');
    if (publicBox) publicBox.checked = false;
    armPendingTitleFill(parsed, url, result);
    return startPending(member, url, parsed, input, result, { makePublic });
  }

  function canRefine(result) { return !!(result && result.treeId && result.momentId); }
  function setRefineTarget(button, result) {
    button.hidden = !canRefine(result);
    button.dataset.treeId = result?.treeId || '';
    button.dataset.momentId = result?.momentId || '';
  }
  function showSaved({url, result, titleInput, savedTitle, titleNeeded}) {
    const parsed = parseQuickUrl(url, describe);
    const preview = $('quick-preview');
    const shownThumb = preview?.querySelector?.('.quick-preview-media img')?.getAttribute?.('src')
      || preview?.querySelector?.('.quick-preview-media img')?.src || '';
    const thumb = (parsed.status === 'ok' && parsed.thumb) || shownThumb;
    // #791 2단계: 제목 안내 문구는 플랫폼별로 고른다(#2911: 유튜브 포함).
    const titleNeededKey = parsed.kind === 'vimeo' ? 'vimeo.titleNeeded' : parsed.kind === 'youtube' ? 'youtube.titleNeeded' : 'tiktok.titleNeeded';
    const titleNote = titleNeeded ? ' ' + t(titleNeededKey) : '';
    const treeName = savedTreeNameFor(result);
    const cardTitle = savedTitleFor(titleInput, displayGeneratedMomentTitle) || savedTitle || fallbackTitle(url);
    const statusText = savedTreeCardText(treeName) + titleNote;
    savedState = { url, result, treeName, titleInput, savedTitle: cardTitle, titleNote, parsed };
    if ($('write-panel').open) {
      const notice = $('quick-notice');
      if (notice) { notice.textContent = statusText; notice.hidden = false; }
      setRefineTarget($('quick-refine'), result);
      renderQuickTagline($('quick-tagline'), result, savedTitle);
      $('write-panel')?.classList?.add?.('is-saved-card');
      $('quick-notice-row')?.classList?.add?.('is-saved-in-card');
      const hint = $('quick-hint');
      if (hint) hint.textContent = t('quickAdd.nextHint');
      if (findGuideLine) findGuideLine.hidden = true;
      renderSavedCard({ url, result, title: cardTitle }, statusText);
      const submit = $('quick-submit');
      if (submit) { submit.disabled = true; submit.textContent = submitLabel(); }
      return;
    }
    const image = $('quick-saved-thumb');
    if (thumb) { image.src = thumb; image.hidden = false; }
    else { image.removeAttribute('src'); image.hidden = true; }
    // #638/#2945: 담은 트리 이름을 따라 안내한다(실제 저장된 트리 우선). 이름을 못 찾으면 '모아둔 순간'.
    $('quick-saved-text').textContent = quickSavedTreeText(treeName) + titleNote;
    $('quick-saved').hidden = false;
    setRefineTarget($('quick-saved-refine'), result);
    renderQuickTagline($('quick-saved-tags'), result, savedTitle);
    clearTimeout(savedTimerBox.timer);
    savedTimerBox.timer = setTimeout(() => { $('quick-saved').hidden = true; }, 20000);
  }

  function refine(button) {
    const momentId = button.dataset.momentId;
    // 하은 2회차 ④(261116): '지금 다듬기'도 낡은 자리로 보내지 않게 — 지금 자리를 다시 찾는다.
    // 옮겨졌으면 새 트리로 열고, 지워졌으면(자리가 없으면) 기존 안내로 돌린다. 트리 목록을 못 받는
    // 옛 부름(시험 하네스 등)은 예전처럼 안내판에 적힌 트리를 쓴다.
    const trees = deps.listTrees?.();
    const tree = trees ? trees.find((t) => (t.moments || []).some((m) => m.id === momentId)) : null;
    const treeId = tree ? tree.id : (trees ? '' : button.dataset.treeId);
    if ($('write-panel').open) deps.requestClose?.('write-panel');
    $('quick-saved').hidden = true;
    if (!treeId || !momentId) { deps.notify(t('quickAdd.openInInbox')); return; }
    deps.choose(treeId, momentId);
    deps.openEditor('edit');
  }

  // #425 2번: 쉬운 추가 탭에는 사진 올리기가 없다(자세한 추가의 업로더만 쓴다).

  // ---- 끌어다 놓기 (데스크톱 pointer:fine) ----
  const isFinePointer = deps.isFinePointer || (() => globalThis.matchMedia?.('(pointer:fine)').matches === true);
  let veilDepth = 0;
  function routeFor(image) {
    return dropRoute({
      source: deps.getSource(), owned: !!snapshot().owned, writable: !!snapshot().writable,
      quickOpen: !!$('write-panel').open && !$('write-easy').hidden, editorOpen: !!$('write-panel').open && $('write-easy').hidden === true, image
    });
  }
  function showVeil(text) {
    const veil = $('drop-veil');
    if (!text) { veil.hidden = true; return; }
    $('drop-veil-text').textContent = text;
    veil.hidden = false;
  }
  function mountDrop(target) {
    // #894: 같은 화면(셸 문서) 안에서 시작한 끌기는 안내 판을 띄우지 않는다 — 바깥에서 끌어 온 것만.
    // 보드 안의 카드 끌기는 보드 쪽에서 draggable=false·user-select:none으로 아예 시작되지 않게 막았다.
    let innerDrag = false;
    target.addEventListener('dragstart', () => { innerDrag = true; }, true);
    target.addEventListener('dragend', () => { innerDrag = false; }, true);
    target.addEventListener('drop', () => { innerDrag = false; }, true);
    target.addEventListener('dragenter', event => {
      if (innerDrag || !hasDropPayload(event.dataTransfer)) return;
      event.preventDefault();
      veilDepth += 1;
      showVeil(routeFor(uploadsEnabled() && !!firstImageFile(event.dataTransfer)).veil);
    });
    target.addEventListener('dragover', event => {
      if (innerDrag || !hasDropPayload(event.dataTransfer)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      if ($('drop-veil').hidden) showVeil(routeFor(uploadsEnabled() && !!firstImageFile(event.dataTransfer)).veil);
    });
    target.addEventListener('dragleave', () => {
      veilDepth = Math.max(0, veilDepth - 1);
      if (!veilDepth) showVeil('');
    });
    target.addEventListener('drop', event => {
      veilDepth = 0;
      showVeil('');
      handleDrop(event);
    });
  }
  function editorField() { return $('moment-form')?.elements?.url || null; }
  function feedFiles(input, file) {
    if (!input || !file) return false;
    return attachFiles(input, file);
  }
  function fillEditor(url) {
    const field = editorField();
    if (!field) return;
    field.value = url;
    field.dispatchEvent(new Event('input', {bubbles: true}));
    field.focus?.();
  }
  // #2788 후속: 쉬운 추가 → 자세한 추가. 주소와 고른 곳(트리·모아둔 순간·새 트리와 그 이름)을 그대로 넘긴다.
  async function openDetailedFromQuick() {
    const url = String($('quick-url')?.value || '').trim();
    const place = quickTreeId;
    const name = newTreeName();
    // 자세한 추가 탭을 먼저 열어 빈 편집기의 기준을 잡는다(안 그러면 빈 칸도 '바뀐 입력'으로 보여 비울지 묻는다).
    deps.writePanel?.choose?.('detailed');
    await deps.openEditor?.('add');
    // 편집기를 열면 창이 기본 탭으로 돌아갈 수 있어 자세한 추가 탭을 다시 고른다.
    deps.writePanel?.choose?.('detailed');
    if (deps.writePanel?.tab?.() && deps.writePanel.tab() !== 'detailed') return;
    deps.prepareAddPlace?.({ treeId: [INBOX_PLACE, NEW_PLACE].includes(place) ? '' : place, newTree: place === NEW_PLACE, newTreeName: name });
    if (url) fillEditor(url);
  }
  // #2553(CTO 검토): 채워 넣은 긴 주소가 가운데부터 잘려 보이지 않게, 초점은 앞부분에 둔다.
  // 선택만으로는 글자 스크롤이 돌아오지 않아 scrollLeft도 직접 되돌린다(실측).
  // 초점이 풀릴 때도 blur 리스너가 맨 앞으로 되돌린다(아래 배선).
  function focusUrlStart() {
    const input = $('quick-url');
    input.focus();
    try { input.setSelectionRange?.(0, 0); } catch { /* 선택을 못 잡는 환경에서는 그대로 둔다 */ }
    input.scrollLeft = 0;
  }
  function setQuickValue(url, {focus = true} = {}) {
    $('quick-url').value = url;
    renderPreview();
    if (focus) focusUrlStart();
  }
  function handleDrop(event) {
    const dataTransfer = event?.dataTransfer || null;
    const image = firstImageFile(dataTransfer);
    const route = routeFor(!!image);
    // 공유 모드도 기본 동작(브라우저가 링크를 열어 버리는 것)은 막는다 — 받지는 않는다.
    event?.preventDefault?.();
    if (route.kind === 'ignore') return;
    if (route.kind === 'login') { deps.notify(DROP_LOGIN_NOTICE); return; }
    if (route.kind === 'readonly') { deps.notify(DROP_READONLY_NOTICE); return; }
    if (route.kind === 'photo') {
      // #2022: 파일 올리기를 막으면 끌어다 놓은 사진도 받지 않는다(링크 받기는 그대로).
      if (!uploadsEnabled()) return;
      // #425 2번: 올린 사진은 자세한 추가에서만 받는다 — 쉬운 추가 탭이 열려 있어도 자세한 추가로 옮긴다.
      deps.openEditor?.('add');
      feedFiles($('moment-form')?.querySelector?.('[data-media-file]'), image);
      return;
    }
    const url = extractDropUrl(dataTransfer);
    if (!url) { deps.notify(QUICK_INVALID_ERROR); return; }
    if (route.kind === 'editor') { fillEditor(url); return; }
    if (route.kind === 'modal') { setQuickValue(url); return; }
    saveUrl(url);
  }

  // #2566: 앱 안 검색칸 — 주소 칸 아래에 처음 한 번만 얹는다. 후보를 고르면 setQuickValue로 미리보기 흐름에 그대로 탄다.
  // #2626 1: 결과를 고륵면 검색 결과만 접고, 기존 quick URL 값과 quickAdd 저장을 작은 미리보기와 연결한다.
  function placeQuickActions() {
    if (findPickedActive() && findPanel && restoreQuickActions.length) {
      for (const id of ['quick-tree-row', 'quick-notice-row', 'quick-submit']) findPanel.actions.append($(id));
    } else for (const restore of restoreQuickActions) restore();
    renderTreeLine();
  }
  function prepareQuickActionHomes() {
    if (restoreQuickActions.length || !doc.createComment) return;
    for (const id of ['quick-tree-row', 'quick-notice-row', 'quick-submit']) {
      const el = $(id);
      const marker = doc.createComment(id + '-home');
      el?.before?.(marker);
      restoreQuickActions.push(() => marker.after(el));
    }
    $('quick-submit')?.setAttribute?.('form', 'quick-form');
  }
  function pickFindResult(url, item = {}) {
    findPicked = {...item, url};
    setQuickValue(url, {focus: false});
    findPanel?.show?.(findPicked);
    youtubeSearchBar?.collapseResults?.();
    placeQuickActions();
    const button = findPanel?.actions?.querySelector?.('#quick-place-chips [aria-checked="true"]');
    const target = button && button.getClientRects?.().length ? button : $('quick-submit');
    target?.focus?.({preventScroll: true});
  }
  function showOtherResults() {
    findPicked = null;
    findPanel?.hide?.();
    placeQuickActions();
    youtubeSearchBar?.expandResults?.();
    const card = [...(youtubeSearchBar?.root?.querySelectorAll?.('.quick-search-card') || [])]
      .find(el => el.getClientRects?.().length);
    card?.focus?.({preventScroll: true});
  }
  async function mountYoutubeSearch(){
    const host = $('write-find');
    if (!host || host.querySelector?.('#quick-search')) return;
    prepareQuickActionHomes();
    findPanel = createFindAddPanel({document: doc, host, onOtherResults: showOtherResults});
    if(!youtubeSearchLoader)youtubeSearchLoader=import('./youtube-search.mjs')
      .then(module=>module.createYoutubeSearch({document:doc,fetchImpl,ensureWritable:()=>ensureWritable(),onPick:pickFindResult,findContext:()=>({tree_id:[INBOX_PLACE,NEW_PLACE].includes(quickTreeId)?undefined:quickTreeId||undefined}),findStatusReady:()=>{const s=deps.getMember?.()?.snapshot?.()||{};return deps.getSource?.()==='server'&&!!s.owned;}}));
    try{
      youtubeSearchBar=await youtubeSearchLoader;
      youtubeSearchBar.mount(host);
    }catch(error){
      youtubeSearchLoader=null;
    }
    deps.writePanel?.addTabListener?.(placeQuickActions);
    placeQuickActions();
  }
  // 쉬운 추가에는 주소 입력과 미리보기만 남기고, 검색 탭으로 가는 안내 한 줄을 둔다.
  {
    // #2788 후속: 주소 안내와 한 줄로 — '… 놓아도 돼요. 영상을 찾아야 하면 '찾아서 추가'.'
    const line = doc.createElement('span');
    line.id = 'quick-find-guide';
    line.className = 'quick-find-guide';
    const lead = doc.createElement('span');
    lead.textContent = t('findAdd.guideLead') + ' ';
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'quick-refine';
    button.textContent = t('findAdd.guideTab');
    button.addEventListener?.('click', () => { deps.writePanel?.choose?.('find'); doc.getElementById?.('quick-search-input')?.focus?.({preventScroll: true}); });
    line.append(' ', lead, button, '.');
    findGuideLine = line;
    const hint = $('quick-hint');
    if (hint?.after) hint.after(line);
    else doc.querySelector?.('.quick-input-row')?.after?.(line);
  }
  void mountYoutubeSearch();
  // #2794: 도우미 화면 문맥은 보이는 DOM이 아니라 이 창의 상태값이다 — 적어 둔 주소·제목·메모·장면·이음을 지금 값으로 읽는다.
  function assistState() {
    const form = $('moment-form');
    const field = (name) => String(form?.querySelector?.(`[name="${name}"]`)?.value ?? '').trim();
    const previewTitle = $('quick-preview')?.querySelector?.('.quick-preview-title')?.textContent?.trim() || '';
    return {
      open: !!$('write-panel')?.open,
      tab: deps.writePanel?.tab?.() || '',
      url: String($('quick-url')?.value || '').trim(),
      title: previewTitle || field('title'),
      memo: field('note'),
      startSeconds: field('startSeconds'),
      endSeconds: field('endSeconds'),
      treeId: quickTreeId || '',
      parentId: quickTarget?.treeId === quickTreeId ? (quickTarget.id || '') : ''
    };
  }
  // #2567 2번: 쉬운 추가 창 제목 줄에 AI 입구 — 주소·제목·메모와 내 트리 이름을 문맥으로 담아 판을 연다(설정과 같은 자리 규칙).
  {
    const heading = $('write-panel')?.querySelector?.('.panel-heading');
    const closeButton = heading?.querySelector?.('[data-close="write-panel"]');
    if (heading && closeButton && !heading.querySelector('.lt-assist-entry-head')) {
      const row = doc.createElement('div'); row.className = 'lt-assist-entry-head'; closeButton.before(row);
      void import('../assist-entry.mjs').then((loaded) => loaded.attachAssistEntry(row, {
        screen: 'quickadd',
        readState: assistState,
        // 판을 여는 동안만 덮을 뿐 기록은 그대로 둔다 — 닫기 확인(저장하지 않고 닫을까요?)을 띄우지 않는다.
        makeContent: () => {
          const none = t('assist.quickadd.none');
          const form = $('moment-form');
          const url = $('quick-url')?.value?.trim() || none;
          const previewTitle = $('quick-preview')?.querySelector?.('.quick-preview-title')?.textContent?.trim() || '';
          const title = previewTitle || form?.querySelector?.('input[name="title"]')?.value?.trim() || none;
          const memo = form?.querySelector?.('textarea[name="note"]')?.value?.trim() || none;
          const trees = treeChoices().map((tree) => tree.name).filter(Boolean).join(', ') || none;
          return { type: 'quickadd', id: 'quickadd', title: t('assist.entry.quickTitle'), text: t('assist.quickadd.context', { url, title, memo, trees }) };
        },
      })).catch(() => { row.remove(); });
    }
  }
  // 판에서 후보를 고르면 주소 칸에 넣고 창을 다시 열어 미리보기→담기로 잇는다(저장은 사용자가 담기 버튼을 눌러야 한다).
  globalThis.addEventListener?.('lt41-quickadd-pick', (event) => {
    const url = String(event.detail?.url || '');
    if (!url || !ensureWritable()) return;
    // #2647: 다른 입구(openWrite·openQuick)와 같은 순서로 편집기 기준을 먼저 되돌린다.
    // 직전 수정 상태나 마크업 기본값이 남은 채로 열리면 자세한 추가에 삭제 단추가 보였다.
    deps.resetEditorBaseline?.();
    setQuickValue(url);
    deps.writePanel?.open?.('easy');
  });
  $('quick-form').onsubmit = submitQuick;
  $('quick-url').addEventListener('input', renderPreview);
  // #2553(CTO 검토): 초점이 풀리면 긴 주소도 앞부분부터 보인다(반쯤 잘린 채로 두지 않는다).
  $('quick-url').addEventListener('blur', () => { const input = $('quick-url'); if (input) input.scrollLeft = 0; });
  $('quick-paste').onclick = () => { void togglePaste(); };
  // #2788 후속: 새 트리 이름을 쓰면 담기 단추·안내가 따라 바뀐다. 이름이 비어 막혔던 이유 줄도 지운다.
  $('quick-new-tree-name')?.addEventListener?.('input', () => { $('quick-error').textContent = ''; renderTreeLine(); });
  // '→ 자세한 추가': 같은 주소·고른 곳을 들고 자세한 추가 탭으로 간다(제목·마음 한마디·장면을 쓰는 길).
  $('quick-to-detailed')?.addEventListener?.('click', () => { void openDetailedFromQuick(); });
  $('quick-refine').onclick = () => refine($('quick-refine'));
  $('quick-saved-refine').onclick = () => refine($('quick-saved-refine'));
  // 닫기는 공통 틀(shell/dialogs.mjs)이 초점까지 되돌린다 — 여기서는 따로 만지지 않는다.
  if (isFinePointer()) mountDrop(doc);
  // #462: 끌어다 놓기를 받지 않는 기기(휴대폰·터치)에서는 "여기로 끌어다 놓아도 돼요"를 보이지도 읽어 주지도 않는다.
  else {
    const hint = $('quick-hint');
    if (hint) hint.hidden = true;
    $('quick-url').removeAttribute?.('aria-describedby');
  }

  return {
    openWrite,
    openQuick,
    // #2372: 첫 트리 안내의 '휴대폰 공유로 담기' 줄이 부른다 — 기존 설치 안내(#788 판정 한 벌)를 그대로 보인다.
    showInstallHint: maybeShowInstallHint,
    submitQuick,
    renderPreview,
    renderTreeLine,
    handleDrop,
    togglePaste,
    mountFrame: doc => { if (isFinePointer()) mountDrop(doc); },
    saveUrl,
    onSaveStatus,
    refine,
    reset: resetQuick,
    state: () => ({ savedTimer: savedTimerBox.timer, titleCache: titleCache.size, quickTreeId })
  };
}

function defaultAttachFiles(input, file) {
  try {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', {bubbles: true}));
    return true;
  } catch { return false; }
}
