// #2251 3단계 B: 내 트리를 내 유튜브 재생목록으로 보내기 — 서버 쪽.
//
// - 유튜브 공식 기능(YouTube Data API v3 playlists.insert·playlistItems.insert)만 쓴다.
//   영상 파일을 내려받거나 다시 올리지 않는다. 사용자 유튜브 계정에 재생목록만 만든다.
// - Google OAuth 2.0 허락 코드 흐름: 브라우저가 허락 창을 열고, 돌아온 코드를 서버가 토큰으로 바꾼다.
//   클라이언트 비밀값은 서버 환경값에만 둔다.
// - 토큰은 이 한 번의 보내기에만 쓰고 버린다. 표에 저장하지 않고(새 마이그레이션 없음) 메모리에도
//   보내기가 끝나거나 취소되면 바로 지운다. 남은 것은 짧은 수명(TOKEN_TTL)이 지나면 버린다.
// - 기본 꺼짐 스위치: LT_YT_PLAYLIST_EXPORT_ENABLED=1 이고 OAuth 클라이언트 세 값이 모두 설정된 때만 켜진다.
//   꺼져 있으면 status가 enabled:false 이고 다른 요청은 503 youtube_export_off 로 끝난다.
// - 응답·오류·로그에 토큰·클라이언트 비밀값·구글 응답 본문을 넣지 않는다. 남기는 것은 사유 낱말뿐이다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { logServerError } from './error-log.js';
import { parsePrincipal } from './principal.js';

export const YT_EXPORT_ENABLED_ENV = 'LT_YT_PLAYLIST_EXPORT_ENABLED';
export const YT_OAUTH_CLIENT_ID_ENV = 'LT_YT_OAUTH_CLIENT_ID';
export const YT_OAUTH_CLIENT_SECRET_ENV = 'LT_YT_OAUTH_CLIENT_SECRET';
export const YT_OAUTH_REDIRECT_URI_ENV = 'LT_YT_OAUTH_REDIRECT_URI';

export const YT_EXPORT_STATUS_PATH = '/api/youtube/playlist-export/status';
export const YT_EXPORT_START_PATH = '/api/youtube/playlist-export/start';
export const YT_EXPORT_EXCHANGE_PATH = '/api/youtube/playlist-export/exchange';
export const YT_EXPORT_RUN_PATH = '/api/youtube/playlist-export/run';
export const YT_EXPORT_CANCEL_PATH = '/api/youtube/playlist-export/cancel';

// playlists.insert·playlistItems.insert 에 Google 이 문서로 안내하는 범위 하나만 요청한다.
// 이메일·프로필·다른 서비스 범위는 요청하지 않는다.
export const YT_EXPORT_SCOPES = Object.freeze(['https://www.googleapis.com/auth/youtube']);

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';

export const YT_EXPORT_MAX_VIDEOS = 50;
export const YT_EXPORT_TITLE_MAX = 150;
export const YT_EXPORT_DESCRIPTION_MAX = 1500;
export const YT_EXPORT_TREE_URL_MAX = 300;
export const YT_EXPORT_STATE_TTL_MS = 15 * 60 * 1000;
export const YT_EXPORT_TOKEN_TTL_MS = 60 * 60 * 1000;
// 응답 하나를 기다리는 기한. 유튜브·구글 호출은 이 시간 안에 끝난다.
export const YT_EXPORT_CALL_TIMEOUT_MS = 15_000;

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^[A-Za-z0-9_-]{8,128}$/;
const STATE = /^[a-f0-9]{32,128}$/;
const SESSION = /^[a-f0-9]{32,128}$/;
const CODE = /^[\x21-\x7E]{1,1024}$/;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const PRIVACY = new Set(['private', 'unlisted', 'public']);
const NO_STORE = Object.freeze({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });

/** 환경값에서 여는 스위치와 OAuth 클라이언트 설정을 읽는다. 값은 여기 밖으로 내보내지 않는다. */
export function youtubePlaylistExportConfig(config = process.env) {
  const read = (name) => {
    const value = config?.[name];
    return typeof value === 'string' ? value.trim() : '';
  };
  return Object.freeze({
    enabled: read(YT_EXPORT_ENABLED_ENV) === '1',
    clientId: read(YT_OAUTH_CLIENT_ID_ENV),
    clientSecret: read(YT_OAUTH_CLIENT_SECRET_ENV),
    redirectUri: read(YT_OAUTH_REDIRECT_URI_ENV)
  });
}

export function youtubePlaylistExportReady(config = process.env) {
  const settings = youtubePlaylistExportConfig(config);
  return settings.enabled && !!settings.clientId && !!settings.clientSecret && !!settings.redirectUri;
}

/** Google 허락 창 주소를 만든다. 범위는 재생목록 넣기에 필요한 하나뿐이다. */
export function youtubeAuthorizeUrl({ clientId, redirectUri, state }) {
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', YT_EXPORT_SCOPES.join(' '));
  url.searchParams.set('access_type', 'online');
  url.searchParams.set('include_granted_scopes', 'false');
  url.searchParams.set('state', state);
  return url.href;
}

export function youtubePlaylistUrl(playlistId) {
  return `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
}

function jsonBody(request) {
  const type = String(request?.headers?.['content-type'] || '').toLowerCase();
  if (!type.startsWith('application/json')) throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  try {
    const value = JSON.parse(typeof request.body === 'string' ? request.body : String(request.body || ''));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.');
  }
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\r\n/g, '\n').trim();
  if (!text || text.length > max || CONTROL_CHARS.test(text)) return '';
  return text;
}

function httpsUrl(value, max) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw || raw.length > max) return '';
  let url;
  try { url = new URL(raw); } catch { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password) return '';
  return url.href;
}

function videoIdsOf(value) {
  if (!Array.isArray(value)) return null;
  if (value.length === 0 || value.length > YT_EXPORT_MAX_VIDEOS) return null;
  const seen = new Set();
  const ids = [];
  for (const item of value) {
    const id = typeof item === 'string' ? item.trim() : '';
    if (!VIDEO_ID.test(id)) return null;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids.length ? ids : null;
}

/** 구글 오류 응답(상태·본문)에서 사유 낱말만 뽑는다. 본문·토큰은 밖으로 내보내지 않는다. */
export function youtubeErrorReason(status, body) {
  const error = body && typeof body === 'object' ? body.error : null;
  const list = Array.isArray(error?.errors) ? error.errors : [];
  const reasons = list.map((item) => String(item?.reason || ''));
  if (Array.isArray(error?.details)) {
    for (const detail of error.details) {
      const reason = String(detail?.reason || '');
      if (reason) reasons.push(reason);
    }
  }
  if (reasons.includes('quotaExceeded') || reasons.includes('dailyLimitExceeded') || reasons.includes('RATE_LIMIT_EXCEEDED')) return 'quota';
  if (status === 401) return 'unauthorized';
  if (reasons.includes('insufficientPermissions') || reasons.includes('youtubeSignupRequired') || reasons.includes('forbidden')) return 'forbidden';
  return 'failed';
}

function exportError(code, message, details) {
  const status = code === 'quota' ? 429 : code === 'unauthorized' ? 401 : code === 'forbidden' ? 403 : 502;
  return new ApiError(status, code, message, details);
}

const EXPORT_ERROR_MESSAGES = Object.freeze({
  quota: '유튜브 할당량을 다 썼어요. 내일 다시 시도해 주세요.',
  unauthorized: '유튜브 로그인이 만료됐어요. 다시 로그인해 주세요.',
  forbidden: '이 유튜브 계정으로는 재생목록을 만들 수 없어요. 채널이 있는 계정인지 확인해 주세요.',
  failed: '유튜브에 보내지 못했어요. 잠시 뒤에 다시 시도해 주세요.'
});

export function createYoutubePlaylistExportHandler({
  authenticate,
  productId,
  config = process.env,
  fetchImpl = (...args) => globalThis.fetch(...args),
  now = () => Date.now(),
  recordUsage = null
} = {}) {
  // 허락 대기(state)와 이번 보내기 세션(토큰)은 메모리에만 둔다. 표에 저장하지 않는다.
  const pending = new Map();
  const sessions = new Map();
  const emitUsage = (metric) => { try { recordUsage?.(metric); } catch { /* 세기 실패가 흐름을 막지 않는다 */ } };

  function purge() {
    const at = now();
    for (const [key, entry] of pending) if (at - entry.createdAt > YT_EXPORT_STATE_TTL_MS) pending.delete(key);
    for (const [key, entry] of sessions) if (at >= entry.expiresAt) sessions.delete(key);
  }

  function ready() {
    const settings = youtubePlaylistExportConfig(config);
    return settings.enabled && !!settings.clientId && !!settings.clientSecret && !!settings.redirectUri ? settings : null;
  }

  function dropSubjectPending(subjectId) {
    let count = 0;
    for (const [key, entry] of pending) if (entry.subjectId === subjectId) { pending.delete(key); count += 1; }
    // 한 사람이 쌓아 둘 수 있는 허락 대기 수를 제한한다(오래된 것부터 버린다).
    if (count > 10) {
      const mine = [...pending.entries()].filter(([, entry]) => entry.subjectId === subjectId).sort((a, b) => a[1].createdAt - b[1].createdAt);
      for (const [key] of mine.slice(0, mine.length - 10)) pending.delete(key);
    }
  }

  async function callGoogle(url, options) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), YT_EXPORT_CALL_TIMEOUT_MS);
    timer.unref?.();
    try {
      return await fetchImpl(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function readJson(response) {
    try { return await response?.json?.(); } catch { return null; }
  }

  async function exchangeCode(settings, code) {
    const body = new URLSearchParams({
      code,
      client_id: settings.clientId,
      client_secret: settings.clientSecret,
      redirect_uri: settings.redirectUri,
      grant_type: 'authorization_code'
    });
    const response = await callGoogle(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body
    });
    const data = await readJson(response);
    const token = typeof data?.access_token === 'string' ? data.access_token.trim() : '';
    if (!response?.ok || !token) return null;
    const seconds = Number.isFinite(Number(data?.expires_in)) && Number(data.expires_in) > 0 ? Number(data.expires_in) : 3600;
    return { token, expiresInSeconds: Math.min(seconds, YT_EXPORT_TOKEN_TTL_MS / 1000) };
  }

  async function insertPlaylist({ token, title, description, privacyStatus }) {
    const response = await callGoogle(`${YOUTUBE_API_BASE}/playlists?part=snippet,status`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ snippet: { title, description }, status: { privacyStatus } })
    });
    const data = await readJson(response);
    if (!response?.ok) return { ok: false, reason: youtubeErrorReason(response?.status, data) };
    const playlistId = typeof data?.id === 'string' ? data.id.trim() : '';
    if (!PLAYLIST_ID.test(playlistId)) return { ok: false, reason: 'failed' };
    return { ok: true, playlistId };
  }

  async function insertPlaylistItem({ token, playlistId, videoId }) {
    const response = await callGoogle(`${YOUTUBE_API_BASE}/playlistItems?part=snippet`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } })
    });
    if (response?.ok) return { ok: true };
    const data = await readJson(response);
    return { ok: false, reason: youtubeErrorReason(response?.status, data) };
  }

  async function handle(request) {
    purge();
    const path = String(request?.path ?? '');
    const method = request?.method ?? 'GET';

    // 켜져 있는지만 알려 주는 읽기 — 화면이 꺼진 기능에는 입구를 보이지 않는다.
    if (path === YT_EXPORT_STATUS_PATH) {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      return { status: 200, body: { ok: true, enabled: !!ready() }, headers: NO_STORE };
    }

    const known = [YT_EXPORT_START_PATH, YT_EXPORT_EXCHANGE_PATH, YT_EXPORT_RUN_PATH, YT_EXPORT_CANCEL_PATH];
    if (!known.includes(path)) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');

    const settings = ready();
    if (!settings) {
      emitUsage('youtube_playlist_export_off');
      throw new ApiError(503, 'youtube_export_off', '유튜브 재생목록 보내기는 지금 켜져 있지 않아요.');
    }
    const principal = parsePrincipal(await authenticate(request ?? {}), productId);

    if (path === YT_EXPORT_START_PATH) {
      dropSubjectPending(principal.subjectId);
      const state = randomBytes(24).toString('hex');
      pending.set(state, { subjectId: principal.subjectId, createdAt: now() });
      emitUsage('youtube_playlist_export_start');
      return {
        status: 200,
        body: { ok: true, state, authorizeUrl: youtubeAuthorizeUrl({ clientId: settings.clientId, redirectUri: settings.redirectUri, state }) },
        headers: NO_STORE
      };
    }

    const body = jsonBody(request);

    if (path === YT_EXPORT_EXCHANGE_PATH) {
      const code = typeof body.code === 'string' ? body.code.trim() : '';
      const state = typeof body.state === 'string' ? body.state.trim() : '';
      const waiting = STATE.test(state) ? pending.get(state) : null;
      if (!waiting || waiting.subjectId !== principal.subjectId || now() - waiting.createdAt > YT_EXPORT_STATE_TTL_MS) {
        throw new ApiError(400, 'youtube_export_state', '유튜브 로그인 연결이 끊겼어요. 처음부터 다시 시도해 주세요.');
      }
      pending.delete(state);
      if (!CODE.test(code)) throw new ApiError(400, 'youtube_export_code', '유튜브 로그인을 마치지 못했어요. 다시 시도해 주세요.');
      const exchanged = await exchangeCode(settings, code).catch(() => null);
      if (!exchanged) {
        emitUsage('youtube_playlist_export_auth_failed');
        throw new ApiError(400, 'youtube_oauth_failed', '유튜브 로그인을 마치지 못했어요. 다시 시도해 주세요.');
      }
      const session = randomBytes(24).toString('hex');
      sessions.set(session, {
        subjectId: principal.subjectId,
        token: exchanged.token,
        expiresAt: now() + exchanged.expiresInSeconds * 1000,
        createdAt: now()
      });
      return { status: 200, body: { ok: true, session, expiresInSeconds: exchanged.expiresInSeconds }, headers: NO_STORE };
    }

    if (path === YT_EXPORT_CANCEL_PATH) {
      const session = typeof body.session === 'string' ? body.session.trim() : '';
      const entry = SESSION.test(session) ? sessions.get(session) : null;
      if (entry && entry.subjectId === principal.subjectId) sessions.delete(session);
      return { status: 200, body: { ok: true }, headers: NO_STORE };
    }

    // YT_EXPORT_RUN_PATH — 토큰은 여기서 한 번만 쓰고, 이 요청이 시작될 때 세션에서 바로 지운다.
    const session = typeof body.session === 'string' ? body.session.trim() : '';
    const entry = SESSION.test(session) ? sessions.get(session) : null;
    if (!entry || entry.subjectId !== principal.subjectId || now() >= entry.expiresAt) {
      if (entry && entry.subjectId === principal.subjectId) sessions.delete(session);
      throw new ApiError(400, 'youtube_export_session', '유튜브 로그인 연결이 오래됐어요. 다시 로그인해 주세요.');
    }
    sessions.delete(session);
    const token = entry.token;

    const title = cleanText(body.title, YT_EXPORT_TITLE_MAX);
    const privacyStatus = PRIVACY.has(body.privacyStatus) ? body.privacyStatus : '';
    const treeUrl = httpsUrl(body.treeUrl, YT_EXPORT_TREE_URL_MAX);
    const description = cleanText(body.description, YT_EXPORT_DESCRIPTION_MAX);
    const videoIds = videoIdsOf(body.videoIds);
    if (!title) throw new ApiError(400, 'youtube_export_title', '재생목록 이름을 150자 안으로 넣어 주세요.');
    if (!privacyStatus) throw new ApiError(400, 'youtube_export_privacy', '공개 범위를 골라 주세요.');
    if (!treeUrl || !description.includes(treeUrl)) throw new ApiError(400, 'youtube_export_tree', '트리 링크가 설명란에 들어가야 해요.');
    if (!videoIds) throw new ApiError(400, 'youtube_export_empty', '보낼 유튜브 영상이 없어요.');

    let created;
    try {
      created = await insertPlaylist({ token, title, description, privacyStatus });
    } catch (error) {
      logServerError(error, 'lovetree-yt-playlist-export');
      throw exportError('failed', EXPORT_ERROR_MESSAGES.failed);
    }
    if (!created.ok) {
      emitUsage('youtube_playlist_export_failed');
      throw exportError(created.reason, EXPORT_ERROR_MESSAGES[created.reason] || EXPORT_ERROR_MESSAGES.failed);
    }

    const playlistId = created.playlistId;
    let added = 0;
    for (const videoId of videoIds) {
      let result;
      try {
        result = await insertPlaylistItem({ token, playlistId, videoId });
      } catch (error) {
        logServerError(error, 'lovetree-yt-playlist-export');
        result = { ok: false, reason: 'failed' };
      }
      if (!result.ok) {
        emitUsage(result.reason === 'quota' ? 'youtube_playlist_export_quota' : 'youtube_playlist_export_partial');
        return {
          status: 200,
          body: {
            ok: false,
            code: result.reason,
            message: EXPORT_ERROR_MESSAGES[result.reason] || EXPORT_ERROR_MESSAGES.failed,
            playlistId,
            playlistUrl: youtubePlaylistUrl(playlistId),
            added,
            total: videoIds.length,
            failedVideoId: videoId
          },
          headers: NO_STORE
        };
      }
      added += 1;
    }
    emitUsage('youtube_playlist_export_ok');
    return {
      status: 200,
      body: { ok: true, playlistId, playlistUrl: youtubePlaylistUrl(playlistId), added, total: videoIds.length },
      headers: NO_STORE
    };
  }

  async function request(req) {
    try {
      return await handle(req);
    } catch (error) {
      if (error instanceof ApiError) {
        return {
          status: error.status,
          body: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
          headers: NO_STORE
        };
      }
      logServerError(error, 'lovetree-yt-playlist-export');
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  }

  // 시험이 남은 세션(토큰)을 들여다보지 않고 개수만 확인할 수 있게 열어 둔다.
  request.debugCounts = () => ({ pending: pending.size, sessions: sessions.size });
  return request;
}
