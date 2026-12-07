// #2335: 서버 초안 길(/api/scout/draft)만 부른다. 실패하면 unavailable로 두고 화면은 손으로 채운다.
import { EMOTIONS } from './domain.mjs';
import { scoutTagCandidates } from './scout-draft.mjs';

export async function fetchScoutAiDraft({ video, knownTags = [], trees = [] }, fetchImpl = (...args) => globalThis.fetch(...args)) {
  try {
    const res = await fetchImpl('/api/scout/draft', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ video, known_tags: knownTags, locale: 'ko' })
    });
    if (!res?.ok) return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'unavailable' };
    const data = await res.json();
    const status = ['ok', 'partial', 'unavailable'].includes(data?.status) ? data.status : 'unavailable';
    // 후보 밖 꼬리표는 화면에 내지 않는다 — 제목·채널로 좁힌 후보와 대조한다(서버 검사가 먼저지만 이중으로 막는다).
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
    return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'unavailable' };
  }
}
