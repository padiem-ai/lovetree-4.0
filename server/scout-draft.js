import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { EMOTIONS } from '../public/v41/domain.mjs';
import { parseTag, tagKey } from '../public/v41/tags.mjs';
import { suggestTagsFromTitle } from '../public/v41/tags.mjs';

// #2335: 스카우트 초안 — 브라우저 → 러브트리 API 서버 → 공용 AI 창구.
// 브라우저가 창구를 직접 부르지 않는다. 주소와 키는 환경값 이름으로만 읽고 값은 다루지 않는다.
// #823: 창구는 이제 최대 40초까지 기다릴 수 있어 서버 대기를 45초로 맞춘다(한 곳에서만 정한다).
export const SCOUT_TIMEOUT_MS = 45000;
export const SCOUT_MAX_CANDIDATES = 50;
export const SCOUT_CATALOG_VERSION = 'tags-1';
const CANDIDATE_KINDS = new Set(['artist', 'song', 'stage']);
const KIND_LABEL = { artist: '가수', song: '노래', stage: '무대' };

function cleanText(value, max) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return text ? text.slice(0, max) : '';
}

/** 제목·채널로 기존 태그에서 후보를 좁힌다(가수·노래·무대만, 최대 50개). */
export function scoutTagCandidateList({ title = '', channel = '', knownTags = [] } = {}) {
  const text = [cleanText(title, 300), cleanText(channel, 120)].filter(Boolean).join(' ');
  const proposals = text ? suggestTagsFromTitle(text, { knownTags }).proposals : [];
  const seen = new Set();
  const out = [];
  for (const p of proposals) {
    if (!CANDIDATE_KINDS.has(p.kindId)) continue;
    const key = p.kindId + '|' + tagKey(p.value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key: p.raw, type: KIND_LABEL[p.kindId], label: p.value });
    if (out.length >= SCOUT_MAX_CANDIDATES) break;
  }
  return out;
}

function readBody(request) {
  const raw = typeof request?.body === 'string' ? request.body : '';
  try { return JSON.parse(raw || '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
}

/** 창구 응답을 계약대로 검사한다. 후보 밖·길이 초과·목록 밖은 버리고 partial로 표시한다. */
export function sanitizeScoutDraft(raw, candidates) {
  const allowed = new Set(candidates.map(c => c.key));
  const dropped = [];
  let title = typeof raw?.title === 'string' ? raw.title.trim() : '';
  if (title.length > 80) { title = title.slice(0, 80); dropped.push('title'); }
  const tags = [];
  for (const item of Array.isArray(raw?.tags) ? raw.tags : []) {
    const key = typeof item === 'string' ? item.trim() : (typeof item?.key === 'string' ? item.key.trim() : '');
    if (!key) continue;
    if (!allowed.has(key)) { dropped.push('tag:' + key); continue; }
    if (tags.includes(key)) continue;
    tags.push(key);
  }
  const suggestions = [];
  for (const item of Array.isArray(raw?.new_tag_suggestions) ? raw.new_tag_suggestions : []) {
    const text = typeof item === 'string' ? item.trim() : (typeof item?.label === 'string' ? item.label.trim() : '');
    if (!text || text.length > 24) { if (text) dropped.push('suggestion'); continue; }
    if (!suggestions.includes(text)) suggestions.push(text);
  }
  if (suggestions.length > 3) { dropped.push('suggestions'); suggestions.length = 3; }
  const emotions = [];
  for (const e of Array.isArray(raw?.emotions) ? raw.emotions : []) {
    if (typeof e !== 'string' || !EMOTIONS.includes(e)) { dropped.push('emotion'); continue; }
    if (!emotions.includes(e)) emotions.push(e);
  }
  if (emotions.length > 2) { dropped.push('emotions'); emotions.length = 2; }
  const status = dropped.length ? 'partial' : (raw?.status === 'partial' ? 'partial' : 'ok');
  return { title, tags, new_tag_suggestions: suggestions, emotions, status };
}

const emptyDraft = (status) => ({ title: '', tags: [], new_tag_suggestions: [], emotions: [], status });

/**
 * 공용 창구를 부른다. 주소·키가 없으면 unavailable, 답이 제한 시간 안에 오지 않으면 timeout이다.
 * 응답 status는 ok·partial·unavailable만 계약으로 받고 그 밖의 값은 unavailable로 본다.
 */
export async function requestScoutDraft({ url, key, timeoutMs = SCOUT_TIMEOUT_MS, fetchImpl = (...a) => fetch(...a), payload }) {
  if (!url || !key) return emptyDraft('unavailable');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1, timeoutMs));
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-padiem-app-id': 'lovetree',
        'x-padiem-app-key': String(key)
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'error'
    });
    if (!res?.ok) return emptyDraft('unavailable');
    let data;
    try { data = await res.json(); } catch { return emptyDraft(timedOut ? 'timeout' : 'unavailable'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return emptyDraft('unavailable');
    if (!['ok', 'partial', 'unavailable'].includes(data.status)) return emptyDraft('unavailable');
    if (data.status === 'unavailable') return emptyDraft('unavailable');
    return sanitizeScoutDraft(data, payload.tag_candidates);
  } catch {
    return emptyDraft(timedOut ? 'timeout' : 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export function createScoutDraftHandler({ authenticate, productId, draftUrl = '', draftKey = '', timeoutMs = SCOUT_TIMEOUT_MS, fetchImpl } = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  return async function request(req) {
    try {
      parsePrincipal(await authenticate(req ?? {}), productId);
      if (String(req?.path ?? '') !== '/api/scout/draft') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const body = readBody(req);
      const video = body?.video && typeof body.video === 'object' ? body.video : {};
      const title = cleanText(video.title, 300);
      const channel = cleanText(video.channel, 120);
      const videoId = cleanText(video.id, 32);
      const knownTags = Array.isArray(body?.known_tags) ? body.known_tags.filter(t => typeof t === 'string').slice(0, 500) : [];
      const candidates = scoutTagCandidateList({ title, channel, knownTags });
      const payload = {
        video: { id: videoId, title, channel },
        tag_candidates: candidates,
        tag_catalog_version: SCOUT_CATALOG_VERSION,
        emotion_choices: [...EMOTIONS],
        locale: typeof body?.locale === 'string' && body.locale.trim() ? body.locale.trim().slice(0, 16) : 'ko'
      };
      const draft = await requestScoutDraft({ url: draftUrl, key: draftKey, timeoutMs, fetchImpl, payload });
      return { status: 200, body: draft, headers };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers };
      logServerError(error, 'lovetree-scout');
      return { status: 502, body: { error: { code: 'scout_unreachable', message: '초안을 불러오지 못했어요.' } }, headers };
    }
  };
}
