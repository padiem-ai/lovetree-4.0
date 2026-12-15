// #2335: 서버 초안 길(/api/scout/draft)만 부른다. 실패하면 unavailable로 두고 화면은 손으로 채운다.
// 서버의 일반 창구 60초 제한과 프록시 처리 여유를 기다린다. 취소는 호출자 신호를 그대로 넘긴다.
import { EMOTIONS } from './domain.mjs';
import { scoutTagCandidates } from './scout-draft.mjs';

export const SCOUT_CLIENT_TIMEOUT_MS = 70000;
// #823: AI 초안을 부르지 않는 링크(틱톡·일반 링크)에서 보이는 안내 한 줄.
export const SCOUT_UNSUPPORTED_LINK_NOTICE = '이 링크는 AI 초안을 지원하지 않아요. 직접 채워 주세요.';

export async function fetchScoutAiDraft({ video, knownTags = [], trees = [], timeoutMs = SCOUT_CLIENT_TIMEOUT_MS, signal: callerSignal = null }, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timedOut = false;
  let cancelled = false;
  const forwardAbort = () => { cancelled = true; controller?.abort(); };
  if (callerSignal) {
    if (callerSignal.aborted) cancelled = true;
    else callerSignal.addEventListener?.('abort', forwardAbort, { once: true });
  }
  const timer = controller ? setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1, timeoutMs)) : null;
  try {
    const res = await fetchImpl('/api/scout/draft', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ video, known_tags: knownTags, locale: 'ko' }),
      ...(controller ? { signal: controller.signal } : (callerSignal ? { signal: callerSignal } : {}))
    });
    if (!res?.ok) return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: timedOut ? 'timeout' : 'unavailable' };
    const data = await res.json();
    const status = ['ok', 'partial', 'unavailable', 'timeout'].includes(data?.status) ? data.status : 'unavailable';
    if (status === 'unavailable' || status === 'timeout') return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status };
    // 후보 밖 태그는 화면에 내지 않는다 — 제목·채널로 좁힌 후보와 대조한다(서버 검사가 먼저지만 이중으로 막는다).
    const allowed = new Set(scoutTagCandidates([video?.title, video?.channel].filter(Boolean).join(' '), trees));
    const rawTags = Array.isArray(data?.tags) ? data.tags.filter(t => typeof t === 'string') : [];
    const tags = allowed.size ? rawTags.filter(t => allowed.has(t)) : rawTags;
    const emotions = (Array.isArray(data?.emotions) ? data.emotions.filter(t => typeof t === 'string' && EMOTIONS.includes(t)) : []).slice(0, 2);
    return {
      title: typeof data?.title === 'string' ? data.title.slice(0, 80) : '',
      tags,
      new_tag_suggestions: Array.isArray(data?.new_tag_suggestions) ? data.new_tag_suggestions.filter(t => typeof t === 'string').slice(0, 3) : [],
      emotions,
      status: (tags.length !== rawTags.length || emotions.length !== (Array.isArray(data?.emotions) ? data.emotions.length : 0)) && status === 'ok' ? 'partial' : status
    };
  } catch {
    if (cancelled) return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'cancelled' };
    return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: timedOut ? 'timeout' : 'unavailable' };
  } finally {
    if (timer) clearTimeout(timer);
    if (callerSignal) callerSignal.removeEventListener?.('abort', forwardAbort);
  }
}
