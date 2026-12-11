import { MSG } from '../frame-messages.mjs';
// #627 PR B: 꼬리표 저장 한 곳 — 기존 워크스페이스 저장 경로로 keywords만 바꾼다(새 저장 경로·서버 변경 없음).
// 저장 경로는 기존 순간 수정 경로 가운데 keywords를 이미 받는 boardSync(4.1 기억 보드 저장)를 쓴다.
// boardSync는 셸이 iframe을 다시 그리지 않는 길이라 상세를 연 채로 칩이 바뀐다 — 화면 사본은 lt41-tags-saved
// 답과 lt41-tags-changed 이벤트로 각자 바꾼다. 서버는 같은 문서 규칙(validateState)으로 받는다.
import { normalizeTags } from '../tags.mjs';
import { normalizeScoutDraftRecord } from '../domain.mjs';
import { momentsWithKeywords } from '../tag-model.mjs';

export function createTagSave(deps) {
  const getMember = deps.getMember;
  const getModel = deps.getModel;
  const notify = deps.notify;
  // #627 결함 ③(tags-sync): 정리 창처럼 셸이 직접 저장하는 길은 열린 화면(iframe)에 답이 없었다 —
  // boardSync는 iframe을 다시 그리지 않으므로 꼬리표 줄·카드 칩이 옛 값을 계속 보인다. 저장이 끝나면
  // 열린 프레임 모두에 lt41-tags-saved(화면이 이미 알아듣는 답 모양)를 알린다(tag-line.mjs가 받아 다시 그린다).
  const frames = deps.frames || (() => []);
  function announce(momentId, keywords, dismissedTagSuggestions) {
    const origin = globalThis.location?.origin;
    for (const win of frames()) {
      try { win.postMessage({ type: MSG.tagsSaved, ok: true, momentId, keywords, dismissedTagSuggestions }, origin); } catch { /* 닫힌 프레임은 건너뛴다 */ }
    }
  }

  // {treeId, momentId, keywords} → 바뀐 부분만 저장. 바뀐 것이 없으면 저장하지 않는다(조용히 같은 값).
  // 돌려주는 값: {ok, keywords, changed, error?} — 화면은 keywords로 칩을 다시 맞춘다.
  // #905: 자동 저장 성공은 알리지 않는다 — 기본 notice 는 없고, 꼬리표 관리 창처럼 직접 누른
  // 동작만 자기 문구를 넘겨 알린다. 실패는 저장하지 못했어요 답으로 알린다.
  function save({ treeId, momentId, keywords, dismissedTagSuggestions, notice = '', quiet = false } = {}) {
    const member = getMember();
    if (!member?.snapshot().owned || !member.snapshot().writable) return { ok: false, error: 'readonly' };
    const tree = (getModel()?.trees || []).find((t) => t.id === treeId);
    const moment = tree?.moments.find((m) => m.id === momentId);
    if (!tree || !moment) return { ok: false, error: 'notfound' };
    const { tags } = normalizeTags(keywords);
    const current = Array.isArray(moment.keywords) ? moment.keywords : [];
    const same = current.length === tags.length && current.every((v, i) => v === tags[i]);
    // #2548: 지운 제안 기억도 같은 저장 패치에 싣는다 — 키워드가 같아도 기억이 바뀌면 저장한다.
    const hasDismissed = Array.isArray(dismissedTagSuggestions);
    const nextDismissed = hasDismissed ? normalizeTags(dismissedTagSuggestions).tags.filter((v) => typeof v === 'string') : null;
    const currentDismissed = Array.isArray(moment.dismissedTagSuggestions) ? moment.dismissedTagSuggestions : [];
    const sameDismissed = !hasDismissed || (currentDismissed.length === nextDismissed.length && currentDismissed.every((v, i) => v === nextDismissed[i]));
    if (same && sameDismissed) return { ok: true, keywords: current, dismissedTagSuggestions: currentDismissed, changed: false };
    try {
      // #2356: 태그 저장은 바뀐 순간의 keywords만 실어 보낸다(나머지 순간·칸은 보내지 않는다).
      const patch = { id: momentId, keywords: tags };
      if (hasDismissed) patch.dismissedTagSuggestions = nextDismissed;
      member.apply('boardSync', { moments: [patch] }, { treeId });
    } catch (error) {
      return { ok: false, error: error?.message || '저장하지 못했어요.' };
    }
    if (!quiet && notice) notify(notice);
    announce(momentId, tags, hasDismissed ? nextDismissed : currentDismissed);
    return { ok: true, keywords: tags, dismissedTagSuggestions: hasDismissed ? nextDismissed : currentDismissed, changed: true };
  }

  // 여러 순간을 한 번에 바꾼다(이름 바꾸기·합치기·제안 한 번에 저장). 이미 계산된 moments 배열을 넘긴다.
  function saveMoments({ treeId, moments, notice = '' } = {}) {
    const member = getMember();
    if (!member?.snapshot().owned || !member.snapshot().writable) return { ok: false, error: 'readonly' };
    const tree = (getModel()?.trees || []).find((t) => t.id === treeId);
    if (!tree) return { ok: false, error: 'notfound' };
    if (!Array.isArray(moments) || !moments.length) return { ok: false, error: 'empty' };
    // 바뀐 순간만 알린다(이름 바꾸기·합치기는 순간 전체를 넘겨도 꼬리표가 바뀐 것만 화면에 도달한다).
    const before = new Map(tree.moments.map((m) => [m.id, (Array.isArray(m.keywords) ? m.keywords.join('\u0000') : '') + '\u0001' + (Array.isArray(m.dismissedTagSuggestions) ? m.dismissedTagSuggestions.join('\u0000') : '')]));
    try {
      // #2356: 태그 저장은 바뀐 순간들의 keywords만 실어 보낸다(나머지 칸은 보내지 않는다).
      // #2548: 지운 제안 기억이 함께 바뀐 순간은 그 칸도 싣는다.
      member.apply('boardSync', { moments: moments.filter((m) => before.get(m.id) !== ((Array.isArray(m?.keywords) ? m.keywords.join('\u0000') : '') + '\u0001' + (Array.isArray(m?.dismissedTagSuggestions) ? m.dismissedTagSuggestions.join('\u0000') : ''))).map((m) => {
        const patch = { id: m.id, keywords: m.keywords };
        if (Array.isArray(m.dismissedTagSuggestions)) patch.dismissedTagSuggestions = m.dismissedTagSuggestions;
        return patch;
      }) }, { treeId });
    } catch (error) {
      return { ok: false, error: error?.message || '저장하지 못했어요.' };
    }
    if (notice) notify(notice);
    for (const m of moments) {
      const fresh = Array.isArray(m?.keywords) ? m.keywords : [];
      const nowKey = fresh.join('\u0000') + '\u0001' + (Array.isArray(m?.dismissedTagSuggestions) ? m.dismissedTagSuggestions.join('\u0000') : '');
      if (before.get(m.id) !== nowKey) announce(m.id, fresh, Array.isArray(m?.dismissedTagSuggestions) ? m.dismissedTagSuggestions : []);
    }
    return { ok: true, changed: true };
  }

  // #823 후속: 초안에서 고친 칸 이름과 초안 상태를 순간 메타(scoutDraft)에 남긴다 — 글 내용은 넣지 않는다.
  function recordScoutDraft({ treeId, momentId, editedFields, draftStatus } = {}) {
    const scoutDraft = normalizeScoutDraftRecord({ editedFields, draftStatus });
    if (!scoutDraft) return { ok: false, error: 'invalid' };
    const member = getMember();
    if (!member?.snapshot().owned || !member.snapshot().writable) return { ok: false, error: 'readonly' };
    const tree = (getModel()?.trees || []).find((t) => t.id === treeId);
    const moment = tree?.moments.find((m) => m.id === momentId);
    if (!tree || !moment) return { ok: false, error: 'notfound' };
    if (JSON.stringify(moment.scoutDraft || null) === JSON.stringify(scoutDraft)) return { ok: true, changed: false };
    const moments = tree.moments.map((m) => (m.id === momentId ? { ...m, scoutDraft } : m));
    try {
      member.apply('boardSync', { moments }, { treeId });
    } catch (error) {
      return { ok: false, error: error?.message || '기록하지 못했어요.' };
    }
    return { ok: true, changed: true, scoutDraft };
  }

  return { save, saveMoments, recordScoutDraft };
}
