// 셸과 화면 사이에 보내는 type과 본문 필드. ?는 요청이나 응답에 따라 생략할 수 있는 필드다.
// 일반 스크립트 화면과 모듈이 같은 문서에 들어와도 두 표의 객체는 하나만 만든다.
(() => {
  function fromShell(name, payload) {
    return Object.freeze({ name, from: '셸', to: '화면', payload });
  }

  function fromView(name, payload) {
    return Object.freeze({ name, from: '화면', to: '셸', payload });
  }

  const messages = Object.freeze({
    // #2251 3단계 B: 유튜브 로그인 허락 창(yt-export-callback.html)이 연 창으로 code·state·error 만 넘긴다.
    ytPlaylistExport: Object.freeze({ name: 'lt41-yt-playlist-export', from: '허락 창', to: '셸', payload: 'code, state, error' }),

    selection: fromView('lt-selection', 'id, boardState? (noHistory: 기록 없이 현재 순간만 갱신)'),
    account: fromView('lt41-account', '없음'),
    advanced: fromShell('lt41-advanced', 'value'),
    boardSaved: fromShell('lt41-board-saved', 'ok, error?'),
    boardDetail: fromShell('lt41-board-detail', 'open'),
    boardPanel: fromView('lt41-board-panel', 'state'),
    treeDetail: fromView('lt41-tree-detail', 'open'),
    boardRestore: fromShell('lt41-board-restore', 'momentId, detailOpen, view?, scroll?, panel?, cinemaIndex?'),
    boardSync: fromView('lt41-board-sync', 'treeId, moments (바뀐 칸만 실어 보내도 병합이 기존 값을 지킨다)'),
    // 셸은 옛 화면에서 같은 이름으로 보낸 판 선택도 받는다.
    boardTheme: Object.freeze({ name: 'lt41-board-theme', from: '셸·화면', to: '화면·셸', payload: 'value' }),
    boardThemeChoice: fromView('lt41-board-theme-choice', 'value'),
    // 옛 화면에서 선택을 알릴 때 받던 이름이다.
    choose: fromView('lt41-choose', '없음'),
    cleanup: fromView('lt41-cleanup', 'treeId?'),
    community: fromView('lt41-community', 'tab? (trees|moments)'),
    dateStyle: fromShell('lt41-date-style', 'value'),
    deleteMoment: fromView('lt41-delete-moment', 'treeId?, momentId'),
    // #1495: 둘러보기에 소개된 내 트리 목록(소개된 트리 id → true). 서재 카드 표시가 읽는다.
    discoverState: fromShell('lt41-discover-state', 'trees'),
    example: fromView('lt41-example', 'view, momentId'),
    homeCards: fromShell('lt41-home-cards', 'mode'),
    // #2372: 처음 온 팬 안내 — 셸이 판정(wanted·momentCount·target·snoozed·candidateTreeId)을 보내고, 첫 화면은 준비와 입구 열기를 돌려준다.
    firstTreeGuide: fromShell('lt41-first-tree-guide', 'wanted, momentCount, target, snoozed, candidateTreeId?'),
    firstTreeGuideOpen: fromView('lt41-first-tree-guide-open', 'act'),
    firstTreeGuideReady: fromView('lt41-first-tree-guide-ready', '없음'),
    homeMoment: fromView('lt41-home-moment', 'value'),
    homeMomentSet: fromShell('lt41-home-moment-set', 'value'),
    journeyClose: fromView('lt41-journey-close', '없음'),
    journeyGoto: fromShell('lt41-journey-goto', 'step'),
    journeyOpenBook: fromView('lt41-journey-open-book', 'treeId, firstMomentId'),
    // 성공하면 트리와 순간 식별값 및 연결 여부, 실패하면 안내 글을 보낸다.
    journeyResult: fromShell('lt41-journey-result', 'ok, treeId?, firstMomentId?, momentId?, connected?, message?'),
    journeySave: fromView('lt41-journey-save', 'draft'),
    // #2995: 저장 뒤 늦게 받은 영상 제목으로 저장된 순간의 자동 제목·영상 정보를 채운다.
    journeyTitle: fromView('lt41-journey-title', 'treeId, momentId, url, mediaMetadata'),
    journeyStep: fromView('lt41-journey-step', 'step'),
    manageTree: fromView('lt41-manage-tree', 'treeId'),
    // #1096: 지도 '잇기' — 점을 끌어 옮기기(reparent)·관련 연결 잇기(link)·끊기(unlink)를 셸이 기존 저장 길로 한 번 저장한다. 되돌리기도 같은 길의 반대 일이다.
    mapConnect: fromView('lt41-map-connect', 'requestId, treeId, action (reparent|link|unlink), momentId, targetId, relation?'),
    mapConnectResult: fromShell('lt41-map-connect-result', 'requestId, ok, code?'),
    // #2622: 지도에서 옮긴 자리(보기별 비율 좌표)를 트리 작업 공간 문서에 저장한다. layout이 null이면 자동 배치로 되돌린다.
    mapLayout: fromView('lt41-map-layout', 'requestId, treeId, layout'),
    mapLayoutSaved: fromShell('lt41-map-layout-saved', 'requestId, ok, layout?, error?'),
    // #3016: 지도 '날아가며 보기' 스타일(지도 날기·시간 줄)을 트리 문서에 저장한다(새 표 없음).
    mapFlyStyle: fromView('lt41-map-fly-style', 'requestId, treeId, style'),
    mapFlyStyleSaved: fromShell('lt41-map-fly-style-saved', 'requestId, ok, style?, error?'),
    // #2017: 표지 고르기 창을 연다(서재 ⋯ '표지 바꾸기' · 책 ⋯ '이 순간을 표지로'). momentId가 있으면 그 순간을 표지로 고른 채 연다.
    coverPick: fromView('lt41-cover-pick', 'treeId, momentId?'),
    mediaMetadata: fromView('lt41-media-metadata', 'momentId, url, mediaMetadata'),
    // #2347: 상세 판의 그 순간 댓글 열기 — 셸이 방문·공개 댓글 창을 그 순간으로 연다.
    momentComments: fromView('lt41-moment-comments', 'shareId, momentId'),
    // #2631: 순간 자세히 판의 마음 한마디 바로 저장 — 셸이 기존 순간 수정 길(member edit)로 note만 바꾼다.
    momentNoteSave: fromView('lt41-moment-note-save', 'treeId, momentId, note'),
    momentNoteSaved: fromShell('lt41-moment-note-saved', 'ok, treeId, momentId, note?, error?'),
    // 셸에서 쓴 순간 댓글·반응 수를 상세 판 칩에 알린다(댓글을 쓴 뒤 칩 수가 낡지 않게).
    momentStats: fromShell('lt41-moment-stats', 'shareId, momentId, comments, hearts?, hearted?'),
    momentsOpened: fromView('lt41-moments-opened', '없음'),
    momentsSaved: fromShell('lt41-moments-saved', 'treeId, momentId'),
    motion: fromShell('lt41-motion', 'paused'),
    move: fromView('lt41-move', 'momentId'),
    // pairs의 항목에는 id와 출발·도착 트리 식별값을 담는다.
    moveMoments: fromView('lt41-move-moments', 'momentIds, pairs, fromTreeId, toTreeId, targetLabel, noticeText, keepTreeId?'),
    navigate: fromView('lt41-navigate', 'view, filter? (all|public)'),
    networkView: fromShell('lt41-network-view', 'value'),
    newTree: fromView('lt41-new-tree', '없음'),
    openBook: fromView('lt41-open-book', 'treeId, id'),
    openGuide: fromShell('lt41-open-guide', '없음'),
    openNetwork: fromView('lt41-open-network', 'momentId, treeId?'),
    // #1495: 서재 카드의 '둘러보기에 보임' — 그 트리 공유 판을 연다.
    openShare: fromView('lt41-open-share', 'treeId'),
    // #2711: 서재 책 아래 새 반응 — 그 트리 소식만 거른 내 소식 창을 연다.
    myNewsTree: fromView('lt41-my-news-tree', 'treeId'),
    openTags: fromView('lt41-open-tags', 'suggest, treeId?'),
    openTree: fromView('lt41-open-tree', 'treeId, id?'),
    openView: fromView('lt41-open-view', 'treeId, view'),
    toolbarTreePicker: fromView('lt41-toolbar-tree-picker', 'rect, via'),
    toolbarTreePickerState: fromShell('lt41-toolbar-tree-picker-state', 'open, focus'),
    pageTurn: fromShell('lt41-page-turn', 'value'),
    // patch.treeChipOrder는 새 순서대로 정렬한 트리 식별값 배열이다.
    prefs: fromView('lt41-prefs', 'patch'),
    report: fromView('lt41-report', 'message, where, at'),
    select: fromView('lt41-select', 'id'),
    share: fromView('lt41-share', 'treeId, id'),
    setShelfView: fromView('lt41-set-shelf-view', 'value'),
    setShelfOpenMode: fromView('lt41-set-shelf-open-mode', 'value'),
    shelfFilter: fromShell('lt41-shelf-filter', 'value'),
    shelfSelectTree: fromShell('lt41-shelf-select-tree', 'treeId'),
    shelfTree: fromView('lt41-shelf-tree', 'treeId'),
    shelfView: fromShell('lt41-shelf-view', 'value'),
    start: fromView('lt41-start', '없음'),
    // #2237 단계 3: 길 저장·삭제. 트리 화면은 셸에 부탁만 하고, 저장은 기존 작업 공간 길(member.apply)로 한다.
    pathSave: fromView('lt41-path-save', 'treeId, momentIds, title, reflection, emotion'),
    pathSaved: fromShell('lt41-path-saved', 'ok, treeId, path?, error'),
    pathDelete: fromView('lt41-path-delete', 'treeId, pathId'),
    pathDeleted: fromShell('lt41-path-deleted', 'ok, treeId, pathId, error'),
    storySave: fromView('lt41-story-save', 'treeId, fromMomentId, momentId, relation'),
    // 성공일 때도 error를 빈 문자열로 함께 보낸다.
    storySaved: fromShell('lt41-story-saved', 'ok, treeId, fromMomentId, momentId, relation, error'),
    tags: fromView('lt41-tags', 'treeId, momentId, keywords, dismissedTagSuggestions?'),
    tagsSaved: fromShell('lt41-tags-saved', 'ok, momentId, keywords, error?, dismissedTagSuggestions?'),
    // 옛 화면의 테마 변경 알림은 기존 기기 설정을 다시 읽는 계기가 된다.
    theme: fromView('lt41-theme', '없음'),
    titleDisplay: fromShell('lt41-title-display', 'value'),
    treesRenamed: fromShell('lt41-trees-renamed', 'titles'),
    treesSaved: fromShell('lt41-trees-saved', 'background?, treeId?, momentId?'),
    viewReady: fromView('lt41-view-ready', 'transitionToken, documentId, view, screen, shareId'),
    viewer: fromView('lt41-viewer', 'open'),
    // #2368 2단계: url이 있으면 그 주소를 채운 쉬운 추가 확인을 연다(순간 자세히 보기의 '새 무대 찾기' → '순간으로 담기').
    write: fromView('lt41-write', 'mode, treeId?, momentId?, parentId?, focusTitle?, url?'),
  });

  // 화면이 받는 셸→화면 메시지인지 보는 공통 확인 (#1161).
  // 받은 메시지가 표에 있는 이름이고 방향이 셸→화면이며, 같은 출처이고 부모 창에서 온 경우에만 참이다.
  function isShellMessage(event) {
    const type = event?.data?.type;
    if (typeof type !== 'string') return false;
    const entry = Object.values(messages).find(item => item.name === type);
    if (!entry || !entry.from.includes('셸') || !entry.to.includes('화면')) return false;
    if (event.origin !== globalThis.location?.origin) return false;
    if (event.source !== globalThis.window?.parent) return false;
    return true;
  }

  if (globalThis.LT41_FRAME_MESSAGES && globalThis.LT41_MSG && globalThis.LT41_isShellMessage) return;

  globalThis.LT41_FRAME_MESSAGES = messages;
  globalThis.LT41_MSG = Object.freeze(Object.fromEntries(
    Object.entries(messages).map(([key, entry]) => [key, entry.name])
  ));
  globalThis.LT41_isShellMessage = isShellMessage;

  // 책·보드의 화면 상태 알림에는 발신 문서의 전환 토큰을 함께 보낸다.
  globalThis.LT41_postViewMessage = message => {
    const view = globalThis.document?.documentElement?.dataset?.v41Screen;
    const claim = globalThis.frameElement?.lt41TransitionToken;
    if ((view === 'book' || view === 'board') && claim) {
      const transitionToken = claim(document);
      if (transitionToken === undefined) return false;
      message = {...message, transitionToken};
    }
    (globalThis.window?.parent ?? globalThis.parent).postMessage(message, location.origin);
    return true;
  };

  // 전환마다 새 문서를 싣지만 설정·캐시 갱신은 같은 문서를 다시 그릴 수 있다.
  const visible = (selector, root = document) => [...root.querySelectorAll(selector)].some(el => {
    if (!el.getBoundingClientRect().width) return false;
    if (el.checkVisibility) return el.checkVisibility({opacityProperty:true, visibilityProperty:true});
    for (let node = el; node; node = node.parentElement || node.getRootNode().host) {
      const style = getComputedStyle(node);
      if (style.visibility !== 'visible' || Number(style.opacity) === 0) return false;
    }
    return true;
  });
  let sent = false, pending = false, probe;
  globalThis.LT41_viewPainted = (view, painted = () => true) => {
    const claim = globalThis.frameElement?.lt41ReadyTicket;
    if (sent || !claim) return;
    probe = painted;
    if (pending) return;
    pending = true;
    const documentId = Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
    const check = () => {
      if (frameElement?.lt41ReadyTicket !== claim) { pending = false; return; }
      if (!probe(visible)) { requestAnimationFrame(check); return; }
      const ticket = claim(document, documentId, view);
      if (!ticket) { pending = false; return; }
      sent = true;
      parent.postMessage({type: messages.viewReady.name, documentId, ...ticket}, location.origin);
    };
    requestAnimationFrame(() => requestAnimationFrame(check));
  };
})();
