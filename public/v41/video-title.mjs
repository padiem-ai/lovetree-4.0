// 영상 제목 조회 한 벌(#344, 2026-11-10). 서버 oEmbed 프록시(/api/youtube/oembed)만 쓴다.
// 빠른 추가·자세한 추가가 미리보기 때 받아 둔 영상 제목을 저장 시 mediaMetadata.title로 함께 넘기는 데 쓴다.
// 실패(응답 실패·모양 틀림·시간 초과)는 조용히 null — 자동 제목은 기존 도메인 규칙(suggestMomentTitle)으로 물러난다.
// #2911: 제목을 못 받으면 잠깐 쉬었다가 다시 받아 본다. 일시적인 oEmbed 실패(네트워크·5xx·429·빈 제목)를
// 몇 번 더 시도해, 미리보기나 저장 직후에 제목이 늦게라도 채워지게 한다. 400·401·403·404는 다시 부르지 않는다.
export const VIDEO_METADATA_ATTEMPTS = 3;
export const VIDEO_METADATA_RETRY_MS = 300;

function waitRetry(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function retryableMetadataStatus(status) {
  const code = Number(status);
  if (!Number.isFinite(code) || code === 0) return true;
  return code === 429 || code >= 500;
}

async function readVideoMetadata(id, fetchImpl) {
  try {
    const answer = await fetchImpl('/api/youtube/oembed?v=' + encodeURIComponent(id), { headers: { accept: 'application/json' } });
    if (!answer?.ok) return { retry: retryableMetadataStatus(answer?.status), meta: null };
    const data = await answer.json();
    const title = typeof data?.title === 'string' ? data.title.trim() : '';
    const channel = typeof data?.authorName === 'string' ? data.authorName.trim() : '';
    const thumbnail = typeof data?.thumbnailUrl === 'string' ? data.thumbnailUrl.trim() : '';
    if (!title && !channel && !thumbnail) return { retry: true, meta: null };
    return { retry: !title, meta: { title, channel, thumbnail } };
  } catch {
    return { retry: true, meta: null };
  }
}

export async function fetchVideoMetadata(videoId, fetchImpl = (...args) => globalThis.fetch(...args), options = {}) {
  const id = String(videoId ?? '').trim();
  if (!id) return null;
  const requested = Number.isFinite(options?.attempts) ? Math.floor(options.attempts) : VIDEO_METADATA_ATTEMPTS;
  const attempts = Math.max(1, Math.min(5, requested));
  const retryMs = Math.max(0, Number.isFinite(options?.retryMs) ? options.retryMs : VIDEO_METADATA_RETRY_MS);
  const wait = typeof options?.wait === 'function' ? options.wait : waitRetry;
  let last = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const outcome = await readVideoMetadata(id, fetchImpl);
    if (outcome.meta) last = outcome.meta;
    if (outcome.meta?.title || !outcome.retry) return outcome.meta;
    if (attempt < attempts - 1) await wait(retryMs);
  }
  return last;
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

// #791 2단계: 비메오 영상 정보 — 서버 비메오 oEmbed 프록시(/api/vimeo/oembed)만 쓴다.
// 비공개·암호 영상은 서버가 vimeo_private/vimeo_embed_forbidden 코드로 돌려주고, 그때는 {blocked:true}를 준다 —
// 부르는 쪽은 담지 않고 '공개 영상만 담을 수 있어요'로 안내한다. 그 밖의 실패는 null이라 주소만으로 담고 링크 상자로 보인다.
export async function fetchVimeoMetadata(url, fetchImpl = (...args) => globalThis.fetch(...args)) {
  const value = String(url ?? '').trim();
  if (!value) return null;
  try {
    const answer = await fetchImpl('/api/vimeo/oembed?url=' + encodeURIComponent(value), { headers: { accept: 'application/json' } });
    if (!answer?.ok) {
      let code = '';
      try { code = String((await answer.json())?.error?.code || ''); } catch {}
      return code === 'vimeo_private' || code === 'vimeo_embed_forbidden' ? { blocked: true } : null;
    }
    const data = await answer.json();
    const videoId = typeof data?.videoId === 'string' && /^\d{1,15}$/.test(data.videoId) ? data.videoId : '';
    if (!videoId) return null;
    const text = (field) => (typeof data[field] === 'string' ? data[field].trim() : '');
    return { videoId, title: text('title'), channel: text('authorName'), thumbnail: text('thumbnailUrl'), canonicalUrl: text('canonicalUrl') };
  } catch {
    return null;
  }
}

/**
 * fetchVimeoMetadata 결과 → 순간 저장 입력에 얹을 칸. 없으면 빈 객체.
 * 비메오는 가로 영상이라 vertical을 적지 않는다. 정식 주소(canonicalUrl)는 미등록 공개 주소의 해시를 잃지 않게 url로 주지 않는다.
 */
export function vimeoSaveFields(meta) {
  if (!meta?.videoId) return {};
  const mediaMetadata = {};
  if (meta.title) mediaMetadata.title = meta.title;
  if (meta.channel) mediaMetadata.channel = meta.channel;
  if (meta.thumbnail) mediaMetadata.thumbnail = meta.thumbnail;
  return { platform: 'vimeo', videoId: meta.videoId, mediaMetadata };
}

export async function fetchVideoTitle(videoId, fetchImpl = (...args) => globalThis.fetch(...args), options = {}) {
  const meta = await fetchVideoMetadata(videoId, fetchImpl, options);
  return meta?.title || '';
}
