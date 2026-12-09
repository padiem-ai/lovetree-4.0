// #2369: 영상별 자동 태그 읽기 — 서버(/api/video-auto-tags)에서 끝난 행만 받는다.
// 세션 안에서만 기억한다(새로고침하면 다시 묻는다). 실패하면 빈 목록으로 두고 화면은 사용자 태그만 보인다.
import { tagKey } from './tags.mjs';

const VIDEO_ID_11 = /^[A-Za-z0-9_-]{11}$/;
const AUTO_TYPES = new Set(['singer', 'song', 'stage']);
const sessionCache = new Map();

export function cleanAutoTags(tags) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(tags) ? tags : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    if (Object.keys(item).sort().join(',') !== 'key,label,type') continue;
    const type = typeof item.type === 'string' ? item.type : '';
    const key = typeof item.key === 'string' ? item.key.trim() : '';
    const label = typeof item.label === 'string' ? item.label.trim().replace(/\s+/g, ' ') : '';
    if (!AUTO_TYPES.has(type) || !new RegExp('^' + type + ':h[0-9a-f]{10}$').test(key)) continue;
    if (!label || label.length > 200 || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, type, label });
  }
  return out;
}

// #2369 후속: 같은 노래 묶음 자격 — 정규화한 곡명이 영상 제목(정규화 뒤)에 낱말로 들어 있을 때만 묶는다.
// 장르·일반 단어만으로 된 이름은 제목에 있어도 묶지 않는다. 단 이름은 정규화한 값과 정확히 같을 때만
// 목록으로 보고, 'POP!'처럼 표기까지 다른 실제 곡명은 목록에 걸리지 않아 제목 조건으로 판단한다.
// 저장된 태그는 고치지 않는다 — 묶을 때(읽는 쪽)에서만 거른다.
export const GENERIC_SONG_LABELS = new Set([
  'pop', 'k-pop', 'kpop', '케이팝', '팝',
  'mv', 'm/v', 'official', 'official mv', 'official video', 'music video', 'video', '비디오', '뮤직비디오',
  'live', '라이브', 'music', '음악', 'song', '노래'
]);

const isWordChar = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch);

function containsPhrase(titleNorm, phrase) {
  let at = titleNorm.indexOf(phrase);
  while (at !== -1) {
    const before = at > 0 ? titleNorm.charAt(at - 1) : '';
    const end = at + phrase.length;
    const after = end < titleNorm.length ? titleNorm.charAt(end) : '';
    if (!isWordChar(before) && !isWordChar(after)) return true;
    at = titleNorm.indexOf(phrase, at + 1);
  }
  return false;
}

/** 노래 자동 태그 하나가 같은 노래 묶음에 들 자격이 있는지 — 곡명 정규화본이 영상 제목에 낱말로 들어 있을 때만. */
export function songTagGroupable(label, videoTitle) {
  const song = tagKey(label);
  if (!song || GENERIC_SONG_LABELS.has(song)) return false;
  const title = tagKey(videoTitle);
  if (!title) return false;
  return containsPhrase(title, song);
}

/** 묶음 계산에 쓸 자동 태그만 남긴다 — 노래는 위 자격을 본다. 가수·무대는 그대로 둔다. */
export function groupableAutoTags(tags, videoTitle) {
  return (Array.isArray(tags) ? tags : []).filter((item) =>
    !!item && typeof item === 'object' && (item.type !== 'song' || songTagGroupable(item.label, videoTitle)));
}

export function cachedVideoAutoTags(videoId) {
  return sessionCache.has(videoId) ? sessionCache.get(videoId) : null;
}

export function clearVideoAutoTagsCache() {
  sessionCache.clear();
}

/** 없는 영상만 한 번에 묻는다(50개씩). 실패한 영상은 빈 목록으로 기억해 이 세션에서 다시 묻지 않는다. */
export async function fetchVideoAutoTags(videoIds, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const wanted = [...new Set((Array.isArray(videoIds) ? videoIds : [])
    .filter((id) => typeof id === 'string' && VIDEO_ID_11.test(id)))];
  const missing = wanted.filter((id) => !sessionCache.has(id));
  for (let i = 0; i < missing.length; i += 50) {
    const chunk = missing.slice(i, i + 50);
    let tagsById = {};
    try {
      const res = await fetchImpl('/api/video-auto-tags', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ video_ids: chunk })
      });
      if (res?.ok) {
        const data = await res.json();
        if (data && typeof data === 'object' && data.tags && typeof data.tags === 'object') tagsById = data.tags;
      }
    } catch { tagsById = {}; }
    for (const id of chunk) sessionCache.set(id, cleanAutoTags(tagsById[id]));
  }
  return new Map(wanted.filter((id) => sessionCache.has(id)).map((id) => [id, sessionCache.get(id)]));
}
