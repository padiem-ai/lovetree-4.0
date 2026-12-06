// 순간·트리 상태의 공용 저장소 대리자(#2286). 셸(window.LT41)이 원본을 들고 있고,
// 각 화면 문서는 이 모듈을 통해 읽고 한 신호로 다시 그린다. DOM·디자인을 모른다.
// frame-messages.js와 같은 일반 스크립트로 싣는다(셸·프레임 어느 문서에서도 같은 계약).
(() => {
  if (globalThis.LT41MomentStore) return;
  const MSG = globalThis.LT41_MSG || {};
  // 셸의 상태 변경 알림 가지. 순간 저장(momentsSaved)·기록 갱신(treesSaved)·꼬리표(tagsSaved)·이름(treesRenamed)이
  // 지금은 제각각 흘러서 화면마다 듣는 목록이 달랐다(#2248·#2230 재발의 원인). store는 이 가지를 한 콜백으로 합친다.
  const REASONS = {
    [MSG.momentsSaved]: 'moments',
    [MSG.treesSaved]: 'trees',
    [MSG.tagsSaved]: 'tags',
    // 이름 바꾸기·표지 고르기는 저장 전 로컬 값이라 확인된 저장(trees)과 따로 간다(#984 표지 롤백).
    [MSG.treesRenamed]: 'renamed',
  };
  let version = 0;
  const listeners = new Set();
  let watching = false;

  function watch() {
    if (watching || typeof addEventListener !== 'function') return;
    watching = true;
    addEventListener('message', (event) => {
      const type = event?.data?.type;
      const reason = REASONS[type];
      if (!reason) return;
      // 같은 출처·부모에서 온 셸 알림만 받는다(frame-messages.js의 판정과 같은 기준).
      if (globalThis.LT41_isShellMessage && !globalThis.LT41_isShellMessage(event)) return;
      version += 1;
      const detail = { reason, version: version, event: event.data };
      for (const listener of [...listeners]) {
        try { listener(detail); } catch { /* 한 화면의 다시 그리기가 실패해도 다른 화면은 받는다 */ }
      }
    });
  }

  function parentState() {
    try { return globalThis.window?.parent?.LT41 || null; } catch { return null; }
  }

  const store = {
    // 원본을 그때그때 읽는다 — 화면이 부팅 때 찍어 둔 사본을 대신한다.
    snapshot() {
      const state = parentState();
      if (!state) return null;
      return {
        trees: Array.isArray(state.trees) ? state.trees : (state.tree ? [state.tree] : []),
        tree: state.tree || null,
        momentId: state.momentId ?? null,
        source: state.source || '',
        writable: state.writable === true,
        readOnly: state.readOnly === true,
        visitShelf: Array.isArray(state.visitShelf) ? state.visitShelf : null,
        version: version,
      };
    },
    trees() { return store.snapshot()?.trees || []; },
    tree() { return store.snapshot()?.tree || null; },
    moments(treeId) {
      const state = store.snapshot();
      const tree = treeId ? (state?.trees || []).find(t => t.id === treeId) : state?.tree;
      return Array.isArray(tree?.moments) ? tree.moments : [];
    },
    moment(id) { return store.moments().find(m => m.id === id) || null; },
    tags(id) { return store.moment(id)?.keywords || []; },
    version() { return version; },
    // 화면이 듣는 신호는 이 하나다. 되돌려 주는 함수로 구독을 끊는다.
    subscribe(listener) {
      watch();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  globalThis.LT41MomentStore = store;
})();
