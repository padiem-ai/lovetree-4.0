// 영상 제목 조회 한 벌(#344, 2026-11-10). 서버 oEmbed 프록시(/api/youtube/oembed)만 쓴다.
// 빠른 추가·자세한 추가가 미리보기 때 받아 둔 영상 제목을 저장 시 mediaMetadata.title로 함께 넘기는 데 쓴다.
// 실패(응답 실패·모양 틀림)는 조용히 '' — 자동 제목은 기존 도메인 규칙(suggestMomentTitle)으로 물러난다.
export async function fetchVideoMetadata(videoId, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const id = String(videoId ?? '').trim();
  if (!id) return null;
  try {
    const answer = await fetchImpl('/api/youtube/oembed?v=' + encodeURIComponent(id), { headers: { accept: 'application/json' } });
    if (!answer?.ok) return null;
    const data = await answer.json();
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    const channel = typeof data?.authorName === 'string' ? data.authorName.trim() : '';
    const thumbnail = typeof data?.thumbnailUrl === 'string' ? data.thumbnailUrl.trim() : '';
    if (!title && !channel && !thumbnail) return null;
    return { title, channel, thumbnail };
  } catch {
    return null;
  }
}

// #791: 틱톡 영상 정보(제목·올린 사람·썸네일·영상 번호) — 서버 틱톡 oEmbed 프록시(/api/tiktok/oembed)만 쓴다.
// 긴 주소와 짧은 주소(vm·vt) 모두 받는다. 실패는 조용히 null — 부르는 쪽이 주소만으로 담고 '제목을 적어 주세요'로 안내한다.
// 받은 값은 순간의 영상 정보 칸(mediaMetadata)에 같이 넣는다: 제목 → title, 올린 사람 → channel, 썸네일 → thumbnail, 세로 영상 → vertical.
export async function fetchTiktokMetadata(url, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const value = String(url ?? '').trim();
  if (!value) return null;
  try {
    const answer = await fetchImpl('/api/tiktok/oembed?url=' + encodeURIComponent(value), { headers: { accept: 'application/json' } });
    if (!answer?.ok) return null;
    const data = await answer.json();
    const videoId = typeof data?.videoId === 'string' && /^\d{19}$/.test(data.videoId) ? data.videoId : '';
    if (!videoId) return null;
    const text = (field) => (typeof data[field] === 'string' ? data[field].trim() : '');
    return { videoId, title: text('title'), channel: text('authorName'), thumbnail: text('thumbnailUrl'), canonicalUrl: text('canonicalUrl') };
  } catch {
    return null;
  }
}

/**
 * fetchTiktokMetadata 결과 → 순간 저장 입력에 얹을 칸. 없으면 빈 객체.
 * platform·videoId·mediaMetadata(제목·올린 사람·썸네일·세로 영상)를 주고, 서버가 풀어 준 정식 주소(canonicalUrl)가 있으면
 * url로도 준다 — 짧은 주소를 담아도 순간에는 실제 주소가 저장된다.
 */
export function tiktokSaveFields(meta) {
  if (!meta?.videoId) return {};
  const mediaMetadata = { vertical: true };
  if (meta.title) mediaMetadata.title = meta.title;
  if (meta.channel) mediaMetadata.channel = meta.channel;
  if (meta.thumbnail) mediaMetadata.thumbnail = meta.thumbnail;
  return { platform: 'tiktok', videoId: meta.videoId, mediaMetadata, ...(meta.canonicalUrl ? { url: meta.canonicalUrl } : {}) };
}

export async function fetchVideoTitle(videoId, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const meta = await fetchVideoMetadata(videoId, fetchImpl);
  return meta?.title || '';
}
