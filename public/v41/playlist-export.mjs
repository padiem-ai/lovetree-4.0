// #2251 3단계 B: 내 트리를 내 유튜브 재생목록으로 보내기 — 순수 계산과 서버 호출.
// 서버(server/youtube-playlist-export.js)가 유튜브 공식 기능(playlists.insert·playlistItems.insert)만 부르고,
// 이 파일은 보낼 영상 고르기·안내 문구·요청 보내기만 맡는다. 토큰·비밀값은 브라우저로 오지 않는다.
import { t } from './i18n/index.mjs';
import { youtubeIdFrom } from './youtube-id.mjs';
import { blueprintMoments } from './export-blueprint.mjs';
import { isPrivateMoment } from './youtube-continue.mjs';
import { displayTreeTitle } from './tree-name.mjs';

export const PLAYLIST_EXPORT_MAX = 50;
export const PLAYLIST_EXPORT_TITLE_MAX = 150;
export const PLAYLIST_EXPORT_PRIVACY = Object.freeze(['private', 'unlisted', 'public']);
export const PLAYLIST_EXPORT_DEFAULT_PRIVACY = 'private';
export const PLAYLIST_EXPORT_STATUS_PATH = '/api/youtube/playlist-export/status';
export const PLAYLIST_EXPORT_START_PATH = '/api/youtube/playlist-export/start';
export const PLAYLIST_EXPORT_EXCHANGE_PATH = '/api/youtube/playlist-export/exchange';
export const PLAYLIST_EXPORT_RUN_PATH = '/api/youtube/playlist-export/run';
export const PLAYLIST_EXPORT_CANCEL_PATH = '/api/youtube/playlist-export/cancel';
export const PLAYLIST_EXPORT_CALLBACK_PAGE = '/v41/yt-export-callback.html';
export const PLAYLIST_EXPORT_CALLBACK_MESSAGE = 'lt41-yt-playlist-export';

/**
 * 트리 순간을 유튜브 재생목록에 담을 영상 목록으로 바꾼다.
 * 순서는 편집 설계도(#2779)와 같은 가지 순서이고, 비공개 순간·유튜브 밖 주소·같은 영상은 뺀다.
 * 한 번에 보낼 수 있는 수(PLAYLIST_EXPORT_MAX)를 넘은 나머지도 세어 몇 개를 뺐는지 알린다.
 */
export function playlistExportPlan(tree) {
  const rows = blueprintMoments(tree);
  const byId = new Map((Array.isArray(tree?.moments) ? tree.moments : []).filter(Boolean).map((moment) => [moment.id, moment]));
  const videos = [];
  const excluded = { private: 0, notYoutube: 0, duplicate: 0, limit: 0 };
  const seen = new Set();
  let treeTitle = '';
  for (const row of rows) {
    const moment = byId.get(row.id) || null;
    if (!treeTitle) treeTitle = String(moment?.title || '').trim();
    if (isPrivateMoment(moment)) { excluded.private += 1; continue; }
    const videoId = youtubeIdFrom(String(moment?.url || ''), { allowThumbnail: false });
    if (!videoId) { excluded.notYoutube += 1; continue; }
    if (seen.has(videoId)) { excluded.duplicate += 1; continue; }
    seen.add(videoId);
    if (videos.length >= PLAYLIST_EXPORT_MAX) { excluded.limit += 1; continue; }
    videos.push({ videoId, title: row.title || '', momentId: row.id, url: `https://www.youtube.com/watch?v=${videoId}` });
  }
  return { videos, total: rows.length, excluded };
}

/** 내 트리(서버 기록·쓰기 가능)이고 스위치가 켜진 때에만 입구를 연다. 남의 트리·읽기 전용에는 없다. */
export function playlistExportAvailable({ source, owned, writable, tree, enabled } = {}) {
  return enabled === true && source === 'server' && owned === true && writable === true && !!tree;
}

/** 트리 이름 그대로가 기본 재생목록 이름이다. */
export function defaultPlaylistExportTitle(tree) {
  const name = displayTreeTitle(String(tree?.title || tree?.subject || ''));
  return (name || t('ytExport.defaultTitle')).slice(0, PLAYLIST_EXPORT_TITLE_MAX);
}

export function playlistExportPrivacy(value) {
  return PLAYLIST_EXPORT_PRIVACY.includes(value) ? value : PLAYLIST_EXPORT_DEFAULT_PRIVACY;
}

export function privacyLabel(value) {
  return t(`ytExport.privacy.${playlistExportPrivacy(value)}`);
}

/** 설명란: 한 줄 안내 + 러브트리 트리 링크. 링크는 서버가 설명에 들어 있는지 확인한다. */
export function playlistExportDescription({ count, treeUrl }) {
  const url = String(treeUrl || '').trim();
  const line = t('ytExport.descriptionLine', { count: Math.max(0, Math.floor(Number(count) || 0)) });
  return url ? `${line}\n${url}` : line;
}

export function playlistExportUrl(playlistId) {
  const id = String(playlistId || '').trim();
  return id ? `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}` : '';
}

/** 뺀 순간 안내 한 줄. 뺀 것이 없으면 빈 글자다. */
export function excludedSummaryText(excluded = {}) {
  const parts = [];
  const count = (value) => Math.max(0, Math.floor(Number(value) || 0));
  if (count(excluded.notYoutube)) parts.push(t('ytExport.excludedNotYoutube', { count: count(excluded.notYoutube) }));
  if (count(excluded.private)) parts.push(t('ytExport.excludedPrivate', { count: count(excluded.private) }));
  if (count(excluded.duplicate)) parts.push(t('ytExport.excludedDuplicate', { count: count(excluded.duplicate) }));
  const head = parts.length ? t('ytExport.excludedLine', { parts: parts.join(', ') }) : '';
  const limit = count(excluded.limit) ? t('ytExport.excludedLimit', { count: count(excluded.limit), max: PLAYLIST_EXPORT_MAX }) : '';
  return [head, limit].filter(Boolean).join(' ');
}

/** 실패 사유 코드(error.code 또는 서버 error.code)에 맞는 안내 한 줄. */
export function playlistExportErrorText(code) {
  const key = code === 'login_cancelled' ? 'ytExport.error.cancelled'
    : code === 'quota' ? 'ytExport.error.quota'
    : code === 'unauthorized' ? 'ytExport.error.unauthorized'
    : code === 'forbidden' ? 'ytExport.error.forbidden'
    : code === 'popup_blocked' ? 'ytExport.error.popupBlocked'
    : (code === 'youtube_export_session' || code === 'youtube_export_state') ? 'ytExport.error.session'
    : code === 'youtube_export_empty' ? 'ytExport.error.nothingToSend'
    : 'ytExport.error.failed';
  return t(key);
}

/** 중간에 멈췄을 때 어디까지 넣었는지 알리는 한 줄. */
export function progressLineText({ added = 0, total = 0 } = {}) {
  return t('ytExport.progressLine', { added: Math.max(0, Math.floor(Number(added) || 0)), total: Math.max(0, Math.floor(Number(total) || 0)) });
}

function jsonHeaders() {
  return { 'content-type': 'application/json', accept: 'application/json' };
}

function errorCodeOf(data) {
  return typeof data?.error?.code === 'string' ? data.error.code : '';
}

/** 스위치가 켜져 있는지만 읽는다. 실패·꺼짐은 false — 입구를 보이지 않는다. */
export async function fetchPlaylistExportStatus(fetchImpl = (...args) => globalThis.fetch(...args)) {
  try {
    const answer = await fetchImpl(PLAYLIST_EXPORT_STATUS_PATH, { headers: { accept: 'application/json' } });
    if (!answer?.ok) return false;
    const data = await answer.json().catch(() => null);
    return data?.enabled === true;
  } catch {
    return false;
  }
}

/** 유튜브 로그인 허락 창 주소를 받는다. */
export async function startPlaylistExport(fetchImpl = (...args) => globalThis.fetch(...args)) {
  try {
    const answer = await fetchImpl(PLAYLIST_EXPORT_START_PATH, { method: 'POST', headers: jsonHeaders(), body: '{}' });
    const data = await answer?.json?.().catch(() => null);
    if (!answer?.ok) return { ok: false, code: errorCodeOf(data) || 'failed' };
    if (typeof data?.authorizeUrl !== 'string' || typeof data?.state !== 'string') return { ok: false, code: 'failed' };
    return { ok: true, authorizeUrl: data.authorizeUrl, state: data.state };
  } catch {
    return { ok: false, code: 'failed' };
  }
}

/** 허락 창이 돌려준 코드를 이번 보내기 세션으로 바꾼다. */
export async function exchangePlaylistExport({ code, state, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  try {
    const answer = await fetchImpl(PLAYLIST_EXPORT_EXCHANGE_PATH, {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ code, state })
    });
    const data = await answer?.json?.().catch(() => null);
    if (!answer?.ok) return { ok: false, code: errorCodeOf(data) || 'failed' };
    if (typeof data?.session !== 'string' || !data.session) return { ok: false, code: 'failed' };
    return { ok: true, session: data.session };
  } catch {
    return { ok: false, code: 'failed' };
  }
}

/** 재생목록을 만들고 영상을 순서대로 넣는다. 중간에 멈추면 어디까지 넣었는지를 같이 돌려준다. */
export async function runPlaylistExport({ session, title, privacyStatus, treeUrl, description, videoIds, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  const body = JSON.stringify({
    session,
    title,
    privacyStatus: playlistExportPrivacy(privacyStatus),
    treeUrl,
    description,
    videoIds: Array.isArray(videoIds) ? videoIds : []
  });
  try {
    const answer = await fetchImpl(PLAYLIST_EXPORT_RUN_PATH, { method: 'POST', headers: jsonHeaders(), body });
    const data = await answer?.json?.().catch(() => null);
    if (!answer?.ok) return { ok: false, code: errorCodeOf(data) || 'failed', added: 0, total: 0 };
    return {
      ok: data?.ok === true,
      code: data?.ok === true ? '' : String(data?.code || 'failed'),
      playlistId: typeof data?.playlistId === 'string' ? data.playlistId : '',
      playlistUrl: typeof data?.playlistUrl === 'string' ? data.playlistUrl : '',
      added: Math.max(0, Math.floor(Number(data?.added) || 0)),
      total: Math.max(0, Math.floor(Number(data?.total) || 0))
    };
  } catch {
    return { ok: false, code: 'failed', added: 0, total: 0 };
  }
}

/** 남은 세션(토큰)을 버린다. 실패해도 흐름을 막지 않는다. */
export async function cancelPlaylistExport({ session, fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  if (!session) return;
  try {
    await fetchImpl(PLAYLIST_EXPORT_CANCEL_PATH, { method: 'POST', headers: jsonHeaders(), body: JSON.stringify({ session }) });
  } catch { /* 버리기 실패는 알리지 않는다 */ }
}
