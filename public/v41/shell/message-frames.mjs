import { MSG } from '../frame-messages.mjs';
import {isCurrentViewMessage} from './view-ready.mjs';
import {normalizeTreeOpenView} from '../tree-open-view.mjs';
import {report} from '../report.mjs';
import {visitSelectionRoute} from '../selection-location.mjs';
import {memberPrefs} from '../member-session.mjs';
import { handleMapConnect } from './map-connect.mjs';
import { handleMapLayout } from './map-layout-save.mjs';
import { handleMapFlyStyle } from './map-fly-style-save.mjs';

// 261118 대표 지적 2차 5: 서재 화면이 알려 준 '마지막에 본 트리'(가운데 책의 트리).
// 서재 화면에서 콕·보드·지도 탭을 누르면 이 트리로 열린다(shell.mjs의 data-view 눌림에서 쓴다).
let shelfTreeId = '';
const viewStateMessages = new Set([
  MSG.selection, MSG.select, MSG.choose, MSG.navigate, MSG.openBook, MSG.openView,
  MSG.openNetwork, MSG.boardDetail, MSG.viewer
]);
export function lastShelfTreeId() { return shelfTreeId; }
// #2910: 트리를 고르면(choose) 서재 가운데 책도 그 트리로 바뀐다 — 머리줄 트리 단추가 옛 서재 트리 이름을
// 붙들지 않도록 알려진 서재 트리를 바로 맞춘다. 서재가 가운데 책을 다시 알려 오면 같은 값이라 아무 일도 없다.
export function rememberShelfTreeId(treeId) { shelfTreeId = String(treeId || ''); }

export function watchFrameMessages(deps, openSharePanel) {
  const {$} = deps;
  const getCurrent = deps.getCurrent;
  const setCurrent = deps.setCurrent;
  const getModel = deps.getModel;
  const getSource = deps.getSource;
  const getMember = deps.getMember;

  const notify = deps.notify;
  const show = deps.show;
  const links = deps.links;
  const writeLocation = deps.writeLocation;
  const choose = deps.choose;
  const openTreeManager = deps.openTreeManager;
  const openNewTree = deps.openNewTree || (() => {});
  const openEditor = deps.openEditor;
  // 이슈 671: 새로 추가(new·add)는 입구와 상관없이 같은 쓰기 창(openWrite)으로 연다 — 대표 결정(2026-11-12).
  const openWriteEntry = deps.openWriteEntry || (() => {});
  const focusTitleInput = deps.focusTitleInput;
  const openLoginStart = deps.openLoginStart;
  const requireLogin = deps.requireLogin || (intent => openLoginStart(intent || 'first'));
  const openAccountMenu = deps.openAccountMenu;
  const openCleanup = deps.openCleanup;
  // #627 PR B: 꼬리표 저장 한 곳(셸 tag-save.mjs) — 화면의 lt41-tags가 부른다.
  const saveTags = deps.saveTags || (() => ({ ok: false, error: 'notfound' }));
  // #644 1: 상세의 옮기기는 트리 목록(셸 cleanup 모듈의 openMove)으로 바로 연다 — 트리가 하나뿐이면
  // 그 모듈이 기존 정리 창('새 트리 만들어 옮기기')을 연다. 셸이 넘겨 주지 않으면 예전 동작(정리 창)으로라도 연다.
  const openMovePicker = deps.openMovePicker || openCleanup;
  // #1443 2단계: 방문 목록에서 다음 트리를 선택하는 경로도 같은 모듈이 맡는다.
  const ownerVisitScreen = deps.ownerVisitScreen;
  const sample = deps.sample;
  const applyTheme = deps.applyTheme;
  const paintThemeControls = deps.paintThemeControls;

  const exampleTree = deps.exampleTree;
  const journey = deps.journey;

  // 화면(iframe)이 보내는 lt41-* 메시지는 이 한 곳에서만 받는다. 처리 순서·조건은 shell.mjs 그대로다.
  // 들어오는 화면은 교대 전에도 자기 문서의 초기 선택을 보낼 수 있다.
  addEventListener('message', event => {
    if (event.origin !== location.origin) return;
    const frame = [$('view'), $('view-next')].find(item => item && item.contentWindow === event.source);
    if (!frame) return;
    const data = event.data;
    if (viewStateMessages.has(data?.type) && !isCurrentViewMessage(frame, data.transitionToken)) return;
    // #1093: 서재 도구 줄의 토글이 예전 저장 경로를 그대로 쓴다.
    if (data?.type === MSG.setShelfView) { deps.setShelfView?.(data.value); return; }
    if (data?.type === MSG.setShelfOpenMode) { deps.setShelfOpenMode?.(data.value); return; }
    if (data?.type === MSG.viewer) { document.body.classList.toggle('lt-viewer-open', data.open === true); return; }
    // 4.1 기억 보드 저장: 화면이 만든 순간·연결·배치를 기존 워크스페이스 저장 경로로 보낸다.
    if (data?.type === MSG.boardSync) {
      const reply = (ok, error) => { try { event.source?.postMessage({type:MSG.boardSaved, ok, error, ...(typeof data.requestId === 'string' ? {requestId:data.requestId} : {})}, location.origin); } catch {} };
      if (getSource() !== 'server' || !getMember()?.snapshot().writable) { reply(false, '서버 편집 연결이 없어 저장하지 않았어요.'); return; }
      try { getMember().apply('boardSync', {moments: data.moments}, {treeId: data.treeId}); reply(true); }
      catch (error) { report(error, '보드 저장'); reply(false, error?.message || '저장하지 못했어요.'); }
      return;
    }
    if (data?.type === MSG.openTags) {
      // #2236: 서재 책의 ⋯ 메뉴는 그 책의 트리로 꼬리표 정리를 연다(트리 번호를 함께 보내면 먼저 고른다).
      if (data.treeId && getSource() === 'server' && getModel()?.trees.some(t => t.id === data.treeId) && window.LT41?.tree?.id !== data.treeId) choose(data.treeId);
      deps.openTagManager?.({ suggest: data.suggest === true });
      return;
    }
    // #627 PR B: 화면의 꼬리표 줄이 확인한 것 — keywords만 기존 저장 경로(shellTags → boardSync)로 바꾼다.
    // 답(lt41-tags-saved)을 보낸 화면에만 돌려 화면 사본이 칩을 다시 맞추게 한다. iframe을 다시 그리지 않는다.
    if (data?.type === MSG.tags) {
      const reply = (ok, keywords, error, dismissedTagSuggestions) => { try { event.source?.postMessage({type:MSG.tagsSaved, ok, momentId: data.momentId, keywords, error, dismissedTagSuggestions}, location.origin); } catch {} };
      if (getSource() !== 'server' || !getMember()?.snapshot().writable) { reply(false, null, '읽어 보는 화면에서는 태그를 바꿀 수 없어요.'); return; }
      const saved = saveTags({ treeId: data.treeId, momentId: data.momentId, keywords: data.keywords, dismissedTagSuggestions: data.dismissedTagSuggestions, quiet: true });
      // 결함 ③(tags-sync): 저장이 실제로 바뀌었으면 tag-save가 열린 프레임 모두(부낸 화면 포함)에 알렸다 —
      // 같은 답을 두 번 보내지 않게 여기서는 실패·변화 없음일 때만 돌려준다.
      if (!saved.ok || !saved.changed) reply(saved.ok, saved.ok ? saved.keywords : null, saved.error, saved.dismissedTagSuggestions);
      return;
    }
    // #2237 단계 3: 길 저장·삭제. 내 트리(쓰기 가능)에서만 받고, 저장은 기존 작업 공간 길(member.apply)로 한다.
    // 모델 전용 갱신({tree:true})이라 트리 화면을 다시 띄우지 않는다. 한도(20개)·검증은 도메인이 한 곳에서 거절한다.
    if (data?.type === MSG.pathSave || data?.type === MSG.pathDelete) {
      const saving = data.type === MSG.pathSave;
      const treeId = typeof data.treeId === 'string' ? data.treeId : '';
      const pathId = typeof data.pathId === 'string' ? data.pathId : '';
      const reply = (ok, extra = {}) => { try { event.source?.postMessage(saving ? {type:MSG.pathSaved, ok, treeId, error:'', ...extra} : {type:MSG.pathDeleted, ok, treeId, pathId, error:'', ...extra}, location.origin); } catch {} };
      const member = getMember();
      if (getSource() !== 'server' || !member?.snapshot().writable || window.LT41?.visitReadOnly === true) { reply(false, {error:'읽기 전용 화면에서는 길을 저장할 수 없어요.', code:'readonly'}); return; }
      if (!getModel()?.trees?.some(item => item.id === treeId)) { reply(false, {error:'트리를 찾지 못했어요.', code:'notfound'}); return; }
      try {
        if (saving) {
          const text = value => typeof value === 'string' ? value.trim() : '';
          const made = member.apply('pathCreate', {
            momentIds: Array.isArray(data.momentIds) ? data.momentIds.filter(id => typeof id === 'string') : [],
            title: text(data.title), reflection: text(data.reflection), emotion: text(data.emotion)
          }, {treeId}, {tree:true});
          const path = getModel()?.trees?.find(item => item.id === treeId)?.paths?.find(item => item.id === made.pathId) || window.LT41?.tree?.paths?.find(item => item.id === made.pathId) || null;
          reply(true, {path});
        } else {
          member.apply('pathRemove', {pathId}, {treeId}, {tree:true});
          reply(true);
        }
      } catch (error) { reply(false, {error:error?.message || '저장하지 못했어요.', code:/길은 \d+개까지/.test(error?.message || '') ? 'limit' : 'failed'}); }
      return;
    }
    if (data?.type === MSG.storySave) {
      const treeId = typeof data.treeId === 'string' ? data.treeId : '';
      const fromMomentId = typeof data.fromMomentId === 'string' ? data.fromMomentId : '';
      const momentId = typeof data.momentId === 'string' ? data.momentId : '';
      const relation = typeof data.relation === 'string' ? data.relation.trim() : null;
      const reply = (ok, error) => { try { event.source?.postMessage({type:MSG.storySaved, ok, treeId, fromMomentId, momentId, relation: relation ?? '', error}, location.origin); } catch {} };
      const member = getMember();
      const tree = getModel()?.trees?.find(item => item.id === treeId);
      const parent = tree?.moments?.find(item => item.id === fromMomentId);
      const child = tree?.moments?.find(item => item.id === momentId);
      if (getSource() !== 'server' || !member?.snapshot().writable) { reply(false, '읽기 전용 화면에서는 한마디를 저장할 수 없어요.'); return; }
      if (!tree || !parent || !child || child.parentId !== fromMomentId) { reply(false, '이어진 순간을 찾지 못했어요.'); return; }
      if (relation === null || relation.length > 100) { reply(false, '한마디는 100자까지 적을 수 있어요.'); return; }
      try {
        member.apply('edit', {
          ...child,
          note: child.note ?? '',
          relation
        }, {treeId, momentId}, {moment:true, story:true});
        reply(true, '');
      } catch (error) { reply(false, error?.message || '저장하지 못했어요.'); }
      return;
    }
    // #2631: 순간 자세히 판의 마음 한마디 바로 저장 — 기존 순간 수정 길(member edit)로 note만 바꾼다(storySave와 같은 결).
    if (data?.type === MSG.momentNoteSave) {
      const treeId = typeof data.treeId === 'string' ? data.treeId : '';
      const momentId = typeof data.momentId === 'string' ? data.momentId : '';
      const note = typeof data.note === 'string' ? data.note : null;
      const reply = (ok, error, savedNote) => { try { event.source?.postMessage({type:MSG.momentNoteSaved, ok, treeId, momentId, note: savedNote ?? '', error}, location.origin); } catch {} };
      const member = getMember();
      const tree = getModel()?.trees?.find(item => item.id === treeId);
      const moment = tree?.moments?.find(item => item.id === momentId);
      if (getSource() !== 'server' || !member?.snapshot().writable || window.LT41?.visitReadOnly === true) { reply(false, '읽기 전용 화면에서는 마음 한마디를 저장할 수 없어요.'); return; }
      if (!tree || !moment) { reply(false, '순간을 찾지 못했어요.'); return; }
      if (note === null || note.trim().length === 0) { reply(false, '마음 한마디를 적어 주세요.'); return; }
      if (note.length > 500) { reply(false, '마음 한마디는 500자까지 적을 수 있어요.'); return; }
      try {
        member.apply('edit', { ...moment, note: note.trim() }, {treeId, momentId}, {moment:true});
        reply(true, '', note.trim());
      } catch (error) { reply(false, error?.message || '저장하지 못했어요.'); }
      return;
    }
    // #1096: 지도 '잇기' — 점을 끌어 옮기기·잇기·끊기(되돌리기 포함)를 기존 저장 길로 한 번 저장한다.
    if (data?.type === MSG.mapConnect) { handleMapConnect({ data, event, frame, deps }); return; }
    // #2622: 지도 배치 저장 — 도우미가 옮긴 자리를 트리 작업 공간 문서에 담는다(보드 '내 배치'와 같은 길, 새 표 없음).
    if (data?.type === MSG.mapLayout) { handleMapLayout({ data, event, frame, deps }); return; }
    if (data?.type === MSG.mapFlyStyle) { handleMapFlyStyle({ data, event, frame, deps }); return; }
    if (data?.type === MSG.theme) { applyTheme(); paintThemeControls(); }
    if (data?.type === MSG.journeyStep) { journey.noteJourneyStep(data.step); return; }
    if (data?.type === MSG.journeySave) { if (getSource() === 'share') return; journey.saveFirstJourney(data.draft); return; }
    if (data?.type === MSG.journeyTitle) { if (getSource() === 'share') return; journey.fillJourneyTitle(data); return; }
    if (data?.type === MSG.journeyOpenBook) { journey.openJourneyBook(data); return; }
    if (data?.type === MSG.journeyClose) { journey.closeFirstJourney(); return; }
    if (data?.type === MSG.mediaMetadata && getSource() === 'server' && getMember()?.snapshot().owned) {
      const tree = window.LT41?.tree, moment = tree?.moments.find(m => m.id === data.momentId && m.url === data.url);
      if (moment) try {
        getMember().apply('cacheMediaMetadata', {url: data.url, mediaMetadata: data.mediaMetadata}, {treeId: tree.id, momentId: moment.id});
      } catch (error) { report(error, '미디어 정보 저장'); }
    }
    const visit = window.LT41?.visitReadOnly === true ? window.LT41 : null;
    if (data?.type === MSG.shelfTree && getModel()?.trees?.some(t => t.id === data.treeId)) {
      // #2910: 서재에서 ›(다음 책)로 책을 돌리면 머리줄 트리 단추 이름도 그 책의 트리를 따른다 — 바뀐 이름으로 다시 그린다.
      if (!visit && shelfTreeId !== data.treeId) {
        shelfTreeId = data.treeId;
        deps.flowNavigation?.();
      }
      return;
    }
    if (data?.type === MSG.navigate) {
      if (visit && data.visitShareId) {
        const item = visit.visitShelf?.find(tree => tree.shareId === data.visitShareId);
        if (item && getCurrent() === 'track32-bookshelf.html') {
          if (ownerVisitScreen?.isOpen?.()) return ownerVisitScreen.openShare(item.shareId,item.openView);
          location.hash = visitSelectionRoute(item.shareId, item.openView);
        }
        return;
      }
      if (visit && data.view === 'track32-bookshelf.html') { show(data.view); return; }
      if (data.view === 'track32-bookshelf.html' && !getMember()?.snapshot().owned) { openLoginStart('shelf'); return; }
      // 첫 화면 숫자판 오른쪽 둘 줄: 서재 전체 / 공개만(#1446). 화면이 읽기 전에 값을 먼저 둔다.
      if (data.view === 'track32-bookshelf.html') {
        const filter = data.filter === 'public' ? 'public' : 'all';
        // LT41은 화면 이동마다 다시 만들어지므로 값은 기기 저장소에 한 번만 건네고 서재가 읽을 때 지운다.
        try { localStorage.setItem('lt41.shelfFilter', filter); } catch {}
        show(data.view);
        try { $('view').contentWindow?.postMessage({type:MSG.shelfFilter,value:filter},location.origin); } catch {}
        return;
      }
      show(data.view);
    }
    if ((data?.type === MSG.selection || data?.type === MSG.select) && window.LT41?.tree.moments.some(m => m.id === data.id)) {
      // #1333: 트리 보기에서 고른 순간은 현재 순간으로만 반영하고 방문 기록은 늘리지 않는다.
      // 서재로 돌아올 때 기존 순간의 선택 알림이 늦게 와도 뒤로 가기 이력을 다시 쌓지 않는다.
      if (getCurrent() === 'track32-bookshelf.html' && data.type === MSG.selection && window.LT41.momentId === data.id) return;
      window.LT41.momentId = data.id; links();
      // #1365: an in-flight book selection can arrive after Explore opens. Keep the selection, never replace #explore.
      const exploreHash = location.hash === '#explore' || location.hash.startsWith('#explore/');
      const exploreOpen = exploreHash || document.body?.classList?.contains?.('community-screen') === true;
      if (!exploreOpen) writeLocation(data.noHistory || data.boardState?.noHistory ? 'replace' : 'push', data.boardState);
    }
    if (data?.type === MSG.boardDetail) { writeLocation('replace'); return; }
    // 상세 창이 실제 열린 뒤 셸 주소에도 detail=1을 기록한다. 초기 선택 알림은 창 열기보다 먼저 올 수 있다.
    if (data?.type === MSG.treeDetail && getCurrent() === 'track61-tree.html') { links(); writeLocation('replace'); return; }
    // #315: 공유 감상(share)은 읽기 전용이다. 안쪽 화면의 버튼 정리를 통과한 쓰기 메시지가 남아도 여기서 막는다(이중).
    if (data?.type === MSG.newTree) { if (getSource() !== 'share') openNewTree(); return; }
    if (data?.type === MSG.write && getSource() === 'share') return;
    if (data?.type === MSG.deleteMoment && getSource() === 'server' && data.momentId) {
      const targetTree = data.treeId
        ? getModel()?.trees.find(t => t.id === data.treeId && t.moments.some(m => m.id === data.momentId))
        : (window.LT41?.tree?.moments.some(m => m.id === data.momentId) ? window.LT41.tree : getModel()?.trees.find(t => t.moments.some(m => m.id === data.momentId)));
      if (!targetTree) return;
      if (window.LT41?.tree?.id !== targetTree.id) choose(targetTree.id, data.momentId);
      deps.deleteMoment({ treeId: targetTree.id, momentId: data.momentId });
      return;
    }
    if (data?.type === MSG.write && data.mode === 'edit' && data.momentId) {
      const targetTree = data.treeId
        ? getModel()?.trees.find(t => t.id === data.treeId && t.moments.some(m => m.id === data.momentId))
        : (window.LT41?.tree?.moments.some(m => m.id === data.momentId) ? window.LT41.tree : getModel()?.trees.find(t => t.moments.some(m => m.id === data.momentId)));
      if (targetTree) {
        if (window.LT41?.tree?.id !== targetTree.id) choose(targetTree.id, data.momentId);
        else { window.LT41.momentId = data.momentId; links(); writeLocation(); }
      }
    }
    // 이슈 671: 고치기(edit)는 지금처럼 편집기로, 새로 추가(new·add)는 같은 쓰기 창으로 보낸다.
    // 목적지(트리·이어질 순간)가 오면 쓰기 창에 넘겨 그 트리·그 순간 다음에 담는다(#647 고른 트리 우선 재사용).
    if (data?.type === MSG.write && data.mode === 'edit') openEditor(data.mode, data.parentId);
    else if (data?.type === MSG.write) openWriteEntry({ treeId: data.treeId || '', parentId: data.parentId || '', ...(typeof data.url === 'string' && data.url ? { url: data.url } : {}) });
    if (data?.type === MSG.write && data.focusTitle) focusTitleInput?.();
    // #327 2부: 순간 상세의 '다른 트리로 옮기기'. 공유·예시 화면에서는 보내지 않고, 여기서도 한 번 더 막는다.
    if (data?.type === MSG.move && getSource() === 'server') openMovePicker({ momentId: data.momentId });
    // 순간 목록에서의 옮기기(2026-11-17, 대표 결정): 골라 온 순간들을 한 트리로 옮긴다 — 기존
    // member.apply('moveMoment') 한 길(cleanup.mjs와 같다). 옮긴 뒤에는 지금 보기를 다시 그려 목록을
    // 열어 둔다(LT41_MOMENTS_OPEN을 되살려 목록이 다시 뜰 때 같은 목록·되돌리기 안내를 받게 한다).
    if (data?.type === MSG.moveMoments && getSource() === 'server') {
      // 되돌리기: 옮기기 때 기록한 record로 통째로 되돌린다(새 옮기기로 만들지 않는다).
      if (data.undoMove) {
        const records = Array.isArray(data.records) ? data.records : [];
        if (!records.length) return;
        try {
          for (const record of [...records].reverse()) getMember().apply('undoOrganize', { record }, { treeId: record.fromTreeId });
        } catch (error) { notify(error?.message || '되돌리지 못했어요.'); return; }
        notify(data.noticeText || '원래 트리로 되돌렸어요.');
        window.LT41_MOMENTS_OPEN = { treeId: String(data.keepTreeId || 'all'), notice: { text: String(data.noticeText || ''), undo: null } };
        show(getCurrent());
        return;
      }
      const wanted = Array.isArray(data.pairs) && data.pairs.length
        ? data.pairs.map(p => ({ id: String(p?.id || ''), fromTreeId: String(p?.fromTreeId || ''), toTreeId: String(p?.toTreeId || data.toTreeId || '') })).filter(p => p.id && p.toTreeId)
        : (Array.isArray(data.momentIds) ? data.momentIds.map(id => ({ id: String(id || ''), fromTreeId: String(data.fromTreeId || ''), toTreeId: String(data.toTreeId || '') })).filter(p => p.id && p.toTreeId) : []);
      if (!wanted.length) return;
      // 각 순간이 실제로 있는 트리를 출발로 잡고(출발==도착은 뺀다), 출발·도착 쌍으로 묶어 한 번씩 옮긴다.
      // 되돌리기 기록(record)도 쌍마다 남긴다 — 되돌리면 원래 트리·원래 자리로 정확히 돌아간다.
      const seen = new Set();
      const groups = new Map();
      for (const item of wanted) {
        const model = getModel();
        const from = (item.fromTreeId && model?.trees.find(t => t.id === item.fromTreeId && t.moments.some(m => m.id === item.id)))
          || model?.trees.find(t => t.moments.some(m => m.id === item.id));
        if (!from) continue;
        const toTree = model?.trees.find(t => t.id === item.toTreeId);
        if (!toTree || from.id === toTree.id) continue;
        const once = from.id + '|' + toTree.id + '|' + item.id;
        if (seen.has(once)) continue;
        seen.add(once);
        const key = from.id + '|' + toTree.id;
        if (!groups.has(key)) groups.set(key, { fromTreeId: from.id, toTreeId: toTree.id, momentIds: [] });
        groups.get(key).momentIds.push(item.id);
      }
      if (!groups.size) return;
      const records = [];
      try {
        for (const group of groups.values()) {
          const result = getMember().apply('organizeMoments', { mode: 'move', momentIds: group.momentIds, toTreeIds: [group.toTreeId] }, { treeId: group.fromTreeId });
          if (result?.record) records.push(result.record);
        }
      } catch (error) { notify(error?.message || '옮기지 못했어요. 다시 시도해 주세요.'); return; }
      if (!records.length) return;
      notify(data.noticeText || '옮겼어요.');
      window.LT41_MOMENTS_OPEN = {
        treeId: String(data.keepTreeId || 'all'),
        notice: { text: String(data.noticeText || ''), undo: { records } }
      };
      show(getCurrent());
      return;
    }
    // 트리 칩 순서(2026-11-17, 대표 결정): 계정 설정 칸(state.prefs.treeChipOrder)에 저장 — 기존 setPrefs 한 길.
    if (data?.type === MSG.prefs && (data.patch?.treeChipOrder || data.patch?.bookDisplay === 'book' || data.patch?.bookDisplay === 'list') && getSource() === 'server') {
      try {
        const patch = {};
        if (data.patch.treeChipOrder) patch.treeChipOrder = data.patch.treeChipOrder;
        if (data.patch.bookDisplay === 'book' || data.patch.bookDisplay === 'list') patch.bookDisplay = data.patch.bookDisplay;
        getMember().apply('setPrefs', patch);
        if (window.LT41) window.LT41.prefs = memberPrefs(getMember());
        if (patch.bookDisplay) try { localStorage.setItem('lt41.bookDisplay', patch.bookDisplay); } catch {}
      } catch (error) { notify(error?.message || '순서를 저장하지 못했어요.'); }
      return;
    }
    // 261117 고객 의견: 첫 화면 둘째 줄 '모아둔 순간 N개 정리하기' — 모아둔 순간 정리 창을 연다(옮기기와 별개).
    if (data?.type === MSG.cleanup && getSource() === 'server') {
      // #2236: 서재 책의 ⋯ 메뉴는 그 책의 트리로 순간 정리를 연다(트리 번호를 함께 보내면 먼저 고른다).
      if (data.treeId && getModel()?.trees.some(t => t.id === data.treeId) && window.LT41?.tree?.id !== data.treeId) choose(data.treeId);
      openCleanup({});
      return;
    }
    if (data?.type === MSG.openBook && getModel()?.trees.some(t => t.id === data.treeId && t.moments.some(m => m.id === data.id))) {
      setCurrent('track59-sketchbook.html'); choose(data.treeId, data.id); writeLocation();
    }
    if (data?.type === MSG.openTree && getSource() === 'server') {
      const tree = getModel()?.trees.find(t => t.id === data.treeId);
      const validMoment = !data.id || tree?.moments.some(m => m.id === data.id);
      if (tree && validMoment) {
        const files = {tree:'track61-tree.html',board:'track58-pinboard.html',book:'track59-sketchbook.html',network:'track56-network.html'};
        setCurrent(files[normalizeTreeOpenView(tree.openView)]);
        choose(tree.id, data.id || '');
        writeLocation();
      }
    }
    if (data?.type === MSG.share && getSource() === 'server' && getMember()?.snapshot().owned) {
      const tree = getModel()?.trees.find(t => t.id === data.treeId && t.moments.some(m => m.id === data.id));
      if (tree) {
        if (window.LT41?.tree?.id !== tree.id) choose(tree.id, data.id);
        else window.LT41.momentId = data.id;
        void openSharePanel();
      }
    }
    // #810: 서재 ⋯ — 그 트리로 고른 뒤 기존 트리 관리 창을 연다(새 창 만들지 않음). 없는 트리는 무시한다.
    // #2017: 표지 고르기. 내 트리(서버 기록·내 계정)에서만 연다 — 방문·공유·예시에서는 받지 않는다. 창은 처음 열 때 불러온다.
    if (data?.type === MSG.coverPick && getSource() === 'server' && getMember()?.snapshot().owned && getModel()?.trees.some(t => t.id === data.treeId)) {
      void import('./cover-picker.mjs').then(picker => picker.openCoverPicker({
        treeId: data.treeId, momentId: typeof data.momentId === 'string' ? data.momentId : '',
        getModel, getMember, notify
      })).catch(error => globalThis.LT41Report?.report?.(error, '표지 고르기 창'));
      return;
    }
    if (data?.type === MSG.manageTree && getSource() === 'server' && getModel()?.trees.some(t => t.id === data.treeId)) {
      // #984: 이미 고른 트리라면 화면을 다시 띄우지 않는다 — 서재가 깜빡이며 프레임이 바뀌면 저장 직후 표지·이름 알림이 유실된다.
      if (window.LT41?.tree?.id !== data.treeId) choose(data.treeId);
      openTreeManager?.();
    }
    // #1495: 서재 카드의 '둘러보기에 보임' — 그 트리로 고른 뒤(화면은 다시 띄우지 않는다) 공유 판을 연다.
    if (data?.type === MSG.openShare && getSource() === 'server' && getModel()?.trees.some(t => t.id === data.treeId)) {
      if (window.LT41?.tree?.id !== data.treeId) choose(data.treeId, '', true);
      void openSharePanel();
      return;
    }
    // #2711: 서재 책 아래 새 반응 — 그 트리 소식만 거른 내 소식 창을 연다(목록 읽기는 기존 전역 읽음 길).
    if (data?.type === MSG.myNewsTree && getSource() === 'server' && getMember()?.snapshot().owned && getModel()?.trees.some(t => t.id === data.treeId)) {
      deps.openMyNews?.({ treeId: data.treeId });
      return;
    }
    // #582: 보드 상세의 '지도에서 관계 보기' — 지도→책 이동과 같은 셸 방식(LT41.momentId로 그 순간을 연다).
    // 지도 파일은 건드리지 않는다. 지도는 뜰 때 LTDEMO.get()(=LT41.momentId)의 순간을 선택한다.
    if (data?.type === MSG.openNetwork) {
      const treeId = data.treeId || window.LT41?.tree?.id;
      if (getModel()?.trees.some(t => t.id === treeId && t.moments.some(m => m.id === data.momentId))) {
        setCurrent('track56-network.html'); choose(treeId, data.momentId); writeLocation();
      }
    }
    // #417: 보드·지도 화면의 트리 ▾ — 다른 트리를 같은 보기로 열 때 쓴다. 책(lt41-open-book)과 같은 규칙이고,
    // 보기는 board·network만 허용하며(그 밖은 무시), 없는 트리도 무시한다.
    if (data?.type === MSG.openView && ['board', 'network'].includes(data.view) && getModel()?.trees.some(t => t.id === data.treeId)) {
      setCurrent(data.view === 'board' ? 'track58-pinboard.html' : 'track56-network.html'); choose(data.treeId); writeLocation();
    }
    // #394: 첫 화면이 순간 목록을 열었다(시작 트리 전달 완료) — 요청 플래그를 치워 다음 화면 이동에 되풀이하지 않게 한다.
    // 되돌리기 안내는 홈에서 10초 동안 관리한다. 만료·닫기 신호가 올 때만 열기 요청과 기록을 거둬
    // 목록 갱신·다른 화면을 거쳐 같은 홈을 다시 그려도 그사이에는 복원한다.
    if (data?.type === MSG.momentsOpened && data.noticeDone) delete window.LT41_MOMENTS_OPEN;
    if (data?.type === MSG.start) { requireLogin('first'); return; }
    if (data?.type === MSG.account) {
      if (getMember()?.snapshot().owned) openAccountMenu(); else $('account-entry').click();
    }
    if (data?.type === MSG.community) {
      // 첫 화면 숫자판: 가운데 두 줄은 각각 둘러보기의 트리·순간 보기로 연다(#1446).
      const tab = data.tab === 'moments' ? 'moments' : 'trees';
      const want = tab === 'moments' ? '#explore/moments' : '#explore';
      if (location.hash !== want) location.hash = want;
      $('community-menu').click();
      return;
    }
    if (data?.type === MSG.example && exampleTree?.moments?.some(m => m.id === data.momentId) && ['track59-sketchbook.html', 'track58-pinboard.html'].includes(data.view)) {
      sample({treeId: exampleTree.id, momentId: data.momentId}, data.view);
    }
    // #2347: 상세 판의 그 순간 댓글 — 셸의 방문 댓글 창을 그 순간으로 연다(community-panel이 받는다).
    if (data?.type === MSG.momentComments && typeof data.shareId === 'string' && typeof data.momentId === 'string') {
      const detail = { shareId: data.shareId, momentId: data.momentId };
      if (typeof data.treeId === 'string' && data.treeId) detail.treeId = data.treeId;
      document.dispatchEvent(new CustomEvent('lt41-visit-community', { detail }));
      return;
    }
    if (data?.type === MSG.choose) { links(); if (!document.body.classList.contains('community-screen')) writeLocation(); }
  });
}
