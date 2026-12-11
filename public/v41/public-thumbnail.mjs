// 대표 결정 11-27: 유튜브(ytimg.com)만 허용하고, 틱톡·인스타를 담을 때 그 그림 호스트를 더한다.
// #791: 틱톡 oEmbed 썸네일의 그림 호스트(tiktokcdn 계열)를 더한다. 인스타는 아직 없다.
// #791 2단계: 비메오 oEmbed 썸네일의 그림 호스트(i.vimeocdn.com)를 더한다.
export const TIKTOK_THUMBNAIL_HOSTS = ['tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com'];
export const VIMEO_THUMBNAIL_HOSTS = ['i.vimeocdn.com'];
const PUBLIC_THUMBNAIL_HOSTS = ['ytimg.com', ...TIKTOK_THUMBNAIL_HOSTS, ...VIMEO_THUMBNAIL_HOSTS];

function checkedThumbnail(value, hosts) {
  if (typeof value !== 'string' || !value || value.length > 2048) return '';
  const raw = value.trim();
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); }
  catch { return ''; }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return '';
  if (parsed.pathname.startsWith('/api/media/')) return '';
  if (!hosts.some(host => parsed.hostname === host || parsed.hostname.endsWith('.' + host))) return '';
  return parsed.href;
}

export function safePublicThumbnail(value) {
  return checkedThumbnail(value, PUBLIC_THUMBNAIL_HOSTS);
}

/** 틱톡 썸네일(oEmbed)만 — 카드·상세가 저장된 틱톡 그림을 고를 때 쓴다. */
export function safeTiktokThumbnail(value) {
  return checkedThumbnail(value, TIKTOK_THUMBNAIL_HOSTS);
}

/** 비메오 썸네일(oEmbed)만 — 카드·상세가 저장된 비메오 그림을 고를 때 쓴다. */
export function safeVimeoThumbnail(value) {
  return checkedThumbnail(value, VIMEO_THUMBNAIL_HOSTS);
}
