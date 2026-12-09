// #2369: 영상별 자동 태그 읽기 — 서버(/api/video-auto-tags)에서 끝난 행만 받는다.
// 세션 안에서만 기억한다(새로고침하면 다시 묻는다). 실패하면 빈 목록으로 두고 화면은 사용자 태그만 보인다.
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
