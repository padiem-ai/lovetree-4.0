// 기록에서 카드와 연결을 만들고 저장을 주고받는 일. 상태와 시작 순서는 board.js가 맡는다.
// 기억 보드는 예시 판본과, 서버 기록을 쓰기 가능한 계정으로 연 경우에 편집할 수 있다.
// 공유 감상(share)은 읽기 전용이다. 서버 쓰기 가능 여부는 셸이 LT41.writable로 넘긴다.
function boardSaveEnabled() {
  try {
    return (
      window.parent !== window &&
      window.parent.LT41?.source === 'server' &&
      window.parent.LT41?.writable === true &&
      !LTDEMO.readOnly
    );
  } catch {
    return false;
  }
}

function projectBoardMoments() {
  // #2656: '첫 순간' 이름표는 뿌리 순간 하나만 붙인다 — 트리(tree-layout.mjs buildHierarchy의 lead)와 같은 기준이다.
  // 부모 없는 순간이 여럿이어도 목록에서 처음 만난 하나만 뿌리로 본다. 예전엔 runtime.js가 parentId===null인 순간마다 first를 줘 이름표가 여럿 붙었다.
  const lead = LTDEMO.moments.find(m => m.parentId == null) || LTDEMO.moments[0];
  return LTDEMO.moments.map((m, i) => {
    const saved = Number.isFinite(m.x) && Number.isFinite(m.y) && LT58Model.isPinboardSlot(m.x);
    return {
      id: m.id,
      type: m.type === 'memo' ? 'note' : 'photo',
      originalType: m.type === 'memo' ? 'note' : m.type,
      createdOrder: i + 1,
      title: m.title,
      emotion: m.emotion,
      date: m.date,
      source: m.source || '예시 기록',
      mediaMetadata: m.mediaMetadata || null,
      memo: m.memo || '',
      cardMemo: m.memo || m.whyNext || '',
      x: saved ? m.x : 0,
      y: saved ? m.y : 0,
      rot: saved ? (Number.isFinite(m.rot) ? m.rot : 0) : 0,
      savedPos: saved,
      savedXY: saved ? { x: m.x, y: m.y, rot: Number.isFinite(m.rot) ? m.rot : 0 } : null,
      pinStyle: m.pinStyle,
      cardStyle: m.cardStyle,
      keywords: Array.isArray(m.keywords) ? m.keywords : [],
      color: m.color || ['rose', 'violet', 'cyan', 'amber'][i % 4],
      asset: m.image,
      url: m.externalUrl || '',
      first: !!lead && m.id === lead.id
    };
  });
}

function projectBoardConnections() {
  return LTDEMO.edges.map((e, i) => ({
    id: 'c' + i,
    kind: e.kind,
    a: e.from,
    b: e.to,
    why: e.kind === 'related' ? '관련 순간' : e.reason || '',
    color:
      e.kind === 'related'
        ? 'cyan'
        : canEditBoard
          ? ['rose', 'violet', 'cyan', 'amber'][
              Math.max(
                0,
                moments.findIndex(m => m.id === e.from)
              ) % 4
            ]
          : 'rose'
  }));
}

// 보드 저장(#372 후속): 바뀐 순간·연결을 셸에 넘겨 기존 워크스페이스 저장 경로(PUT /api/workspace)로 보낸다.
// 예시·공유는 보내지 않는다. 셸이 저장하지 못하면 토스트로 알린다.
function domainDateText(v) {
  const s = String(v || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/(\d{4})\.(\d{2})\.(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? LTLocalDate.localDateOnly() : LTLocalDate.localDateOnly(d);
}

function boardPayload() {
  // #2356: 보드 저장은 불러온 뒤 보드 자신이 바꾼 칸만 보낸다. 제목·감정·날짜·주소·구간·연결·태그는
  // 보드 사본이 낡아도 서버 값을 되돌리지 않게 싣지 않는다(받는 쪽 병합이 실린 칸만 바꾼다).
  // 새로 추가한 순간(_boardKnown 없음)은 전체 칸으로 보내 새 순간이 온전히 저장되게 한다.
  const parentOf = id => {
    const c = connections.find(c => c.kind === 'parent' && c.b === id);
    return c ? c.a : null;
  };
  const relatedOf = id => [
    ...new Set(
      connections
        .filter(c => c.kind === 'related' && (c.a === id || c.b === id))
        .map(c => (c.a === id ? c.b : c.a))
    )
  ];
  return moments.map(m => {
    const pc = connections.find(c => c.kind === 'parent' && c.b === m.id);
    if (!m._boardKnown) {
      return {
        id: m.id,
        parentId: parentOf(m.id),
        relation: pc ? pc.why || '' : '',
        links: relatedOf(m.id),
        title: m.title,
        note: m.memo || '',
        emotion: m.emotion || '설렘',
        date: domainDateText(m.date),
        url: m.url || '',
        ...(m.mediaMetadata ? { mediaMetadata: m.mediaMetadata } : {}),
        createdAt: m.createdAt || new Date().toISOString(),
        ...orderPayload(m),
        pinStyle: m.pinStyle,
        cardStyle: m.cardStyle,
        keywords: m.keywords || [],
        color: m.color
      };
    }
    // 기존 순간: 불러온 기준(_boardLoaded)과 달라진 칸만 싣는다.
    // 자리(순서)는 불러온 값과 견주지 않고 지금 순서(orderPayload)와 견줘 — 순서로 저장한 트리에서는
    // 순위가 곧 자리이므로 지금 순위를 그대로 싣는다(#619-6). 초기화(clearSavedBoardOrder)도 지금 값을 싣는다.
    const loaded = m._boardLoaded || {};
    const out = { id: m.id };
    const ord = orderPayload(m);
    if (clearSavedBoardOrder || hasSavedBoardOrder) {
      out.x = ord.x; out.y = ord.y; out.rot = ord.rot;
    } else if (ord.x !== loaded.x || ord.y !== loaded.y || (ord.rot || 0) !== (loaded.rot || 0)) {
      out.x = ord.x; out.y = ord.y; out.rot = ord.rot;
    }
    const memo = m.memo || '';
    if (memo !== (loaded.memo || '')) out.note = memo;
    if (m.pinStyle !== loaded.pinStyle) out.pinStyle = m.pinStyle;
    if (m.cardStyle !== loaded.cardStyle) out.cardStyle = m.cardStyle;
    if (m.color !== loaded.color) out.color = m.color;
    const nowParent = parentOf(m.id);
    const nowLinks = relatedOf(m.id);
    const linksKey = v => [...v].sort().join('\u0000');
    if (nowParent !== loaded.parentId || linksKey(nowLinks) !== linksKey(loaded.links || [])) {
      out.parentId = nowParent;
      out.relation = pc ? pc.why || '' : '';
      out.links = nowLinks;
    }
    return out;
  });
}

// #619-6: 순서로 저장한다 — y에 순위를 실어 보내고, x·rot는 옛 자리를 보존한다(server 보드 검증이 y를 그대로 통과시킨다 — 서버·DB 변경 없음).
// 순서 값이 없는 트리(아직 순서로 저장한 적 없는)는 예전처럼 좌표를 보낸다('날짜순'에서는 꽂은 자리를 그대로).
function orderPayload(m) {
  const rank = orderRank(m.id);
  if (clearSavedBoardOrder) return { x: null, y: null, rot: 0 };
  if (hasSavedBoardOrder && rank >= 0)
    return { x: m.savedXY ? m.savedXY.x : m.x, y: LT58Model.ORDER_Y_BASE + rank, rot: m.rot };
  return m.savedPos && m.savedXY && boardMode === 'date'
    ? { x: m.savedXY.x, y: m.savedXY.y, rot: m.savedXY.rot }
    : { x: m.x, y: m.y, rot: m.rot };
}

function newBoardId() {
  let id;
  do {
    id = 'm' + Math.random().toString(36).slice(2, 10);
  } while (moments.some(m => m.id === id));
  return id;
}

// #2956: 저장이 성공하면 보낸 값을 새 기준(_boardLoaded)으로 적는다 — 되돌리기로 처음 값(불러온 값)으로 돌아갈 때도 그 칸이 다시 전해지게.
const pendingBoardMoments = new Map();
function stampBoardSent(sent) {
  for (const row of sent || []) {
    const m = moments.find((x) => x.id === row.id);
    if (!m) continue;
    if (!m._boardKnown) { m._boardKnown = true; m._boardLoaded = {}; }
    const loaded = m._boardLoaded || (m._boardLoaded = {});
    if ('note' in row) loaded.memo = row.note;
    if ('x' in row) loaded.x = row.x;
    if ('y' in row) loaded.y = row.y;
    if ('rot' in row) loaded.rot = row.rot || 0;
    if ('pinStyle' in row) loaded.pinStyle = row.pinStyle;
    if ('cardStyle' in row) loaded.cardStyle = row.cardStyle;
    if ('color' in row) loaded.color = row.color;
    if ('parentId' in row) loaded.parentId = row.parentId ?? null;
    if ('links' in row) loaded.links = [...(row.links || [])];
  }
}

function persistBoard({ onSettled } = {}) {
  const settle = typeof onSettled === 'function' ? onSettled : null;
  if (!boardSaveEnabled()) {
    settle?.({ ok: false, error: window.LT41_I18N?.t('board.noSavableConnection') ?? '저장할 수 있는 연결이 없어요.' });
    return null;
  }
  const requestId = settle ? `board-${++boardSaveSequence}` : null;
  if (requestId) pendingBoardSaves.set(requestId, settle);
  try {
    const treeId = window.parent.LT41.tree.id;
    const sentMoments = boardPayload();
    if (requestId) pendingBoardMoments.set(requestId, sentMoments);
    window.parent.postMessage(
      {
        type: globalThis.LT41_MSG.boardSync,
        treeId,
        moments: sentMoments,
        ...(requestId ? { requestId } : {})
      },
      location.origin
    );
    return requestId;
  } catch (error) {
    if (requestId) pendingBoardSaves.delete(requestId);
    if (requestId) pendingBoardMoments.delete(requestId);
    globalThis.LT41Report?.report(error, '보드 저장 보내기');
    if (settle) settle({ ok: false, error: error?.message || (window.LT41_I18N?.t('board.saveFailedShort') ?? '보드 저장에 실패했어요.') });
    else failNotice(window.LT41_I18N?.t('board.saveFailed') ?? '보드 저장에 실패했어요. 잠시 뒤 다시 시도해 주세요.');
  }
}

// #1058: 저장 실패 알림 — 카드보다 위 층(z 9999), 불투명 바탕, 화면 아래 가운데, 최소 5초.
function failNotice(t) {
  let el = $('#saveFail');
  if (!el) return;
  el.textContent = t;
  el.classList.add('show');
  hideToast();
  clearTimeout(failNotice.t);
  failNotice.t = setTimeout(() => el.classList.remove('show'), 6000);
}

function projectReplayPath() {
  const ids = [],
    seen = new Set();
  // #1871: 다음 순간은 id로 한 번 모아 두고 찾는다(순간마다 목록을 훑으면 순간 수의 제곱이 든다).
  const byId = new Map();
  for (const item of LTDEMO.moments) if (!byId.has(item.id)) byId.set(item.id, item);
  let m = LTDEMO.moments[0];
  while (m && !seen.has(m.id)) {
    ids.push(m.id);
    seen.add(m.id);
    m = byId.get(m.next);
  }
  return ids;
}

function addMoment(m, connectFrom = null) {
  snapshot();
  moments.push(m);
  renderCards();
  let el = cardLayer.querySelector(`[data-id="${m.id}"]`);
  el.classList.add('landing');
  el.querySelector('.pin').classList.add('pinImpact');
  setTimeout(() => {
    el.classList.remove('landing');
    el.querySelector('.pin').classList.remove('pinImpact');
  }, 1000);
  selectMoment(m.id, true);
  toast(window.LT41_I18N?.t('board.momentAdded') ?? '순간이 추가되었어요.');
  if (connectFrom) {
    /* #582: '이어진 이유' 창은 없앴다 — 이어 주기는 순간 추가의 이전 순간 고르기와 지도에서 한다 */
  }
}

function bindBoardSaveReplies() {
  window.addEventListener('message', e => {
    if (e.origin !== location.origin) return;
    if (e.data?.type !== globalThis.LT41_MSG.boardSaved) return;
    const requestId = typeof e.data.requestId === 'string' ? e.data.requestId : '';
    const settle = requestId ? pendingBoardSaves.get(requestId) : null;
    if (settle) {
      pendingBoardSaves.delete(requestId);
      const sent = pendingBoardMoments.get(requestId);
      pendingBoardMoments.delete(requestId);
      if (e.data.ok === true && sent) stampBoardSent(sent);
      try {
        settle({ ok: e.data.ok === true, error: e.data.error || '' });
      } catch (error) {
        globalThis.LT41Report?.report(error, '보드 저장 응답');
      }
      return;
    }
    if (e.data.ok === false)
      toast(e.data.error || (window.LT41_I18N?.t('board.serverSaveFailed') ?? '서버에 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
  }, { signal: boardScope.signal });
}
