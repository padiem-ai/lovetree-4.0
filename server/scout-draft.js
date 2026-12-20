import { createHash } from 'node:crypto';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { REQUEST_RATE_LIMITS, rateRequest, retryAfterHeaders } from './rate-limit.js';
import { EMOTIONS } from '../public/v41/domain.mjs';
import { parseTag, tagKey, isKnownArtistName, isGenericTagCandidate, suggestTagsFromTitle } from '../public/v41/tags.mjs';
import { assistUserHash } from './ai-assist.js';
import { requestGenericScoutDraft } from './scout-draft-generic.js';
import { runWithGenericFallback, shouldFallbackGeneric } from './generic-endpoint.js';
export { requestGenericScoutDraft } from './scout-draft-generic.js';

// #2335: 스카우트 초안 — 브라우저 → 러브트리 API 서버 → 공용 AI 창구.
// 브라우저가 창구를 직접 부르지 않는다. 주소와 키는 환경값 이름으로만 읽고 값은 다루지 않는다.
// #823: 창구는 이제 최대 40초까지 기다릴 수 있어 서버 대기를 45초로 맞춘다(한 곳에서만 정한다).
export const SCOUT_TIMEOUT_MS = 45000;
export const SCOUT_MAX_CANDIDATES = 50;
// #2988 다시 열림·남은 오답: 해시태그 코너 이름·일반 무대 낱말·공연 뒤 따옴표에 더해,
// 사람 이름(멤버·가수)을 노래로 권하지 않고 그룹 멤버를 가수로 올리지 않는 규칙이 바뀌어
// 기존 자동 태그 행(잘못 붙은 후보 포함)을 다음 밤 배치에서 다시 만들도록 판을 올린다.
export const SCOUT_CATALOG_VERSION = 'tags-5';
const CANDIDATE_KINDS = new Set(['artist', 'song', 'stage']);
const KIND_LABEL = { artist: '가수', song: '노래', stage: '무대' };
// #823: 창구(B14) 계약 — type은 singer·song·stage, key는 영문·숫자만 받는다. 한글 type·key는 422로 거절된다.
const B14_TYPE = { '가수': 'singer', '노래': 'song', '무대': 'stage', singer: 'singer', song: 'song', stage: 'stage' };
const B14_KIND_TYPE = { artist: 'singer', song: 'song', stage: 'stage' };

function cleanText(value, max) {
  const text = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return text ? text.slice(0, max) : '';
}

// #2450: 제목의 대문자 낱말은 그 자체로 가수라는 근거가 되지 않는다.
// 실제 가수 표기가 많은 '가수 - 곡'·한글 병기·따옴표 곡명·채널 일치만 제목 해석 근거로 인정한다.
const foldedWords = (value) => ' ' + tagKey(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
const containsWholeName = (text, name) => foldedWords(text).includes(foldedWords(name));

// 괄호 안 설명만으로 된 일반 낱말 — 가수 병기가 아니다('SONOROUS (모음)'·'JELLO (커버)').
const GENERIC_PAREN_WORDS = new Set([
  '모음', '모음집', '커버', '직캠', '팬캠', '라이브', '교차편집', '편집', '영상', '무대', '공연',
  '콘서트', '하이라이트', '실황', '방송', '클립', '퍼포먼스', '댄스', '연습', '안무',
  'live', 'cover', 'fancam', 'stage', 'concert', 'performance', 'dance', 'practice', 'choreography'
]);
const isGenericParen = (inner) => {
  const words = tagKey(inner).split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => GENERIC_PAREN_WORDS.has(w));
};

// 후보와 붙은 병기만 근거로 본다: 'BTS (방탄소년단)'·'RESCENE(리센느)'처럼 후보 바로 뒤 한글 괄호,
// 또는 '아이유 (IU)'·'뉴진스 (NewJeans)'처럼 한글 바로 뒤 괄호 안 후보. 설명 괄호가 멀리 있어도 근거가 아니다.
function hasPairedParenEvidence(text, name) {
  for (const m of text.matchAll(/\(([^()]*)\)/g)) {
    const inner = m[1];
    if (!inner.trim() || isGenericParen(inner)) continue;
    const before = text.slice(0, m.index);
    const nameFolded = foldedWords(name);
    if (/[가-힣]/.test(inner) && foldedWords(before).endsWith(nameFolded)) return true;
    if (foldedWords(inner) === nameFolded && /[가-힣]\s*$/.test(before)
      && !/(직캠|팬캠)\s*$/.test(before)) return true;
  }
  return false;
}

function hasArtistEvidence(title, channel, name) {
  if (containsWholeName(channel, name)) return true;
  const text = cleanText(title, 300);
  const dash = /\s[-–—]\s+/.exec(text);
  if (dash && text.slice(dash.index + dash[0].length).trim()
    && containsWholeName(text.slice(0, dash.index), name)) return true;
  const quoteAt = text.search(/['‘“"]/);
  if (quoteAt >= 0 && containsWholeName(text.slice(0, quoteAt), name)) return true;
  return hasPairedParenEvidence(text, name);
}

/** 제목·채널로 기존 태그에서 후보를 좁힌다(가수·노래·무대만, 최대 50개). */
export function scoutTagCandidateList({ title = '', channel = '', knownTags = [] } = {}) {
  const titleText = cleanText(title, 300);
  const channelText = cleanText(channel, 120);
  // #2958: 제목 해석은 제목만 본다 — 업로더 채널 이름(RARP 같은 직캠 채널)을 제목 낱말처럼 붙여 가수로 오인하지 않는다.
  // 이미 가진 꼬리표(knownTags)가 채널 이름과 맞는 재사용만 채널에서도 찾는다.
  const proposals = titleText ? suggestTagsFromTitle(titleText, { knownTags }).proposals : [];
  if (channelText && knownTags.length) {
    const have = new Set(proposals.map((p) => (p.kindId || 'plain') + '|' + tagKey(p.value)));
    for (const p of suggestTagsFromTitle(channelText, { knownTags }).proposals) {
      const key = (p.kindId || 'plain') + '|' + tagKey(p.value);
      if (p.how === 'reuse' && !have.has(key)) { proposals.push(p); have.add(key); }
    }
  }
  const seen = new Set();
  const out = [];
  for (const p of proposals) {
    // #823: 너무 긴 값(tooLong)은 raw가 없는 제안이다 — 원래 key가 없으면 변환에서 빠지므로 후보에도 넣지 않는다.
    if (!CANDIDATE_KINDS.has(p.kindId) || p.tooLong || !p.raw) continue;
    if (p.kindId === 'artist' && p.how !== 'reuse' && !isKnownArtistName(p.value) && !hasArtistEvidence(titleText, channelText, p.value)) continue;
    if (isGenericTagCandidate(p.kindId, p.value)) continue;
    const key = p.kindId + '|' + tagKey(p.value);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key: p.raw, type: KIND_LABEL[p.kindId], label: p.value });
    if (out.length >= SCOUT_MAX_CANDIDATES) break;
  }
  return out;
}

const SITE_TAG_KIND = { '가수': '가수', '노래': '노래', singer: '가수', song: '노래' };

/**
 * #823: 사이트 전체 가수·노래 태그 중 그 영상 제목·채널에 이름이 들어 있는 것을 후보로 더한다.
 * rows는 {key,type,label} 모양만 받는다(태그 이름만 — 회원 정보는 넣지 않는다).
 * 회원 자기 후보와 겹치면 회원 후보를 먼저 두고 사이트 후보를 버린다. 가수·노래만 본다.
 */
export function siteTagCandidatesFromRows(rows, title = '', channel = '', ownCandidates = []) {
  const hay = [cleanText(title, 300), cleanText(channel, 120)].filter(Boolean).join(' ').toLowerCase();
  if (!hay || !Array.isArray(rows)) return [];
  const seen = new Set((Array.isArray(ownCandidates) ? ownCandidates : [])
    .map((c) => String(c?.type ?? '') + '|' + tagKey(String(c?.label ?? ''))));
  const out = [];
  for (const row of rows) {
    const type = SITE_TAG_KIND[String(row?.type ?? '')];
    if (!type) continue;
    const label = cleanText(typeof row?.label === 'string' ? row.label : '', 200);
    if (!label || label.length < 2 || label.length > 24) continue;
    if (isGenericTagCandidate(type === '가수' ? 'artist' : 'song', label)) continue;
    if (!hay.includes(label.toLowerCase())) continue;
    const key = String(row?.key ?? '').trim() || type + ':' + label;
    const seenKey = type + '|' + tagKey(label);
    if (seen.has(seenKey)) continue;
    seen.add(seenKey);
    out.push({ key, type, label });
    if (out.length >= SCOUT_MAX_CANDIDATES) break;
  }
  return out;
}

/**
 * #823: 보내는 key는 후보 순번이 아니라 후보 내용으로 정한다 — type + ':h' + 원래 key SHA-256 앞 10자리.
 * 창구가 영상별로 저장해 재사용해도 같은 후보는 누구에게나 같은 key고, 다른 후보는 다른 key다.
 */
export function b14WireKey(type, originalKey) {
  const digest = createHash('sha256').update(String(originalKey)).digest('hex').slice(0, 10);
  return type + ':h' + digest;
}

/**
 * #823: 보내기 직전 변환 — 후보마다 영문 type과 내용 해시 key를 만들고 원래 key와의 대응표를 돌려준다.
 * 보내는 칸은 key·type·label 세 개뿐이고, label은 원래 이름(한글 가능), 200자 이하로 자른다.
 * 한 요청 안에서 해시 key가 겹치면 뒤의 것을 버린다(중복 key 금지 계약).
 */
export function toB14TagCandidates(candidates) {
  const wire = [];
  const byWireKey = new Map();
  const list = Array.isArray(candidates) ? candidates : [];
  list.slice(0, SCOUT_MAX_CANDIDATES).forEach((candidate) => {
    const originalKey = typeof candidate?.key === 'string' ? candidate.key.trim() : '';
    if (!originalKey) return;
    const parsed = parseTag(originalKey);
    const type = B14_TYPE[String(candidate?.type ?? '')]
      || B14_KIND_TYPE[candidate?.kindId]
      || (parsed ? B14_KIND_TYPE[parsed.kindId] : null);
    if (!type) return;
    const labelText = typeof candidate?.label === 'string' && candidate.label.trim()
      ? candidate.label.trim()
      : (parsed?.value || '');
    const label = labelText.replace(/\s+/g, ' ').slice(0, 200);
    if (!label) return;
    const wireKey = b14WireKey(type, originalKey);
    if (byWireKey.has(wireKey)) return;
    wire.push({ key: wireKey, type, label });
    byWireKey.set(wireKey, originalKey);
  });
  return { wire, byWireKey };
}

function safeFailureText(value) {
  return String(value ?? '').replace(/[^\w.-]/g, '').slice(0, 80);
}

function failureFieldName(item) {
  if (typeof item === 'string') return safeFailureText(item);
  if (!item || typeof item !== 'object') return '';
  const raw = item.field ?? item.path ?? item.name ?? item.param
    ?? (Array.isArray(item.loc) ? item.loc.join('.') : '');
  return safeFailureText(raw);
}

/** #823: 실패 기록용 정보 — 상태 코드, 창구 오류 코드, details의 칸 이름만 뽑는다(값·제목·키는 넣지 않는다). */
export function describeScoutFailure(data, httpStatus = null) {
  const errorObject = data?.error && typeof data.error === 'object' ? data.error : null;
  const codeRaw = errorObject?.code ?? data?.code ?? data?.error_code
    ?? (typeof data?.error === 'string' ? data.error : '')
    ?? (typeof data?.status === 'string' ? data.status : '');
  const details = []
    .concat(errorObject?.details ?? [], data?.details ?? [], errorObject?.errors ?? [], data?.errors ?? []);
  const fields = [];
  for (const item of details) {
    const name = failureFieldName(item);
    if (name && !fields.includes(name)) fields.push(name);
    if (fields.length >= 10) break;
  }
  return {
    event: 'scout_draft_failed',
    httpStatus: Number.isInteger(httpStatus) ? httpStatus : null,
    code: safeFailureText(codeRaw) || '-',
    fields
  };
}

function logScoutFailure(data, httpStatus = null) {
  try {
    console.error(JSON.stringify(describeScoutFailure(data, httpStatus)));
  } catch { /* 기록 실패가 초안을 막지 않는다 */ }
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
export async function requestScoutDraft({ url, key, timeoutMs = SCOUT_TIMEOUT_MS, fetchImpl = (...a) => fetch(...a), payload = {} }) {
  if (!url || !key) return emptyDraft('unavailable');
  // #823: 보내기 직전에 계약 모양으로 바꾸고 대응표를 요청마다 만든다. 답의 key는 이 표로 원래 태그로 되돌린다.
  const originalCandidates = Array.isArray(payload?.tag_candidates) ? payload.tag_candidates : [];
  const { wire, byWireKey } = toB14TagCandidates(originalCandidates);
  const wirePayload = { ...payload, tag_candidates: wire };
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
      body: JSON.stringify(wirePayload),
      signal: controller.signal,
      redirect: 'error'
    });
    if (!res?.ok) {
      let errorData = null;
      try { errorData = await res?.json?.(); } catch { /* 본문이 없어도 상태 코드만 남긴다 */ }
      logScoutFailure(errorData, Number.isInteger(res?.status) ? res.status : null);
      return emptyDraft('unavailable');
    }
    let data;
    try { data = await res.json(); } catch {
      logScoutFailure({ error: { code: timedOut ? 'timeout' : 'invalid_response' } }, Number.isInteger(res?.status) ? res.status : null);
      return emptyDraft(timedOut ? 'timeout' : 'unavailable');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      logScoutFailure({ error: { code: 'invalid_response' } }, Number.isInteger(res?.status) ? res.status : null);
      return emptyDraft('unavailable');
    }
    if (!['ok', 'partial', 'unavailable'].includes(data.status)) {
      logScoutFailure(data, Number.isInteger(res?.status) ? res.status : null);
      return emptyDraft('unavailable');
    }
    if (data.status === 'unavailable') {
      logScoutFailure(data, Number.isInteger(res?.status) ? res.status : null);
      return emptyDraft('unavailable');
    }
    const restoredTags = (Array.isArray(data.tags) ? data.tags : []).map((item) => {
      if (typeof item === 'string') return byWireKey.get(item.trim()) || item;
      if (item && typeof item === 'object' && typeof item.key === 'string') {
        return { ...item, key: byWireKey.get(item.key.trim()) || item.key };
      }
      return item;
    });
    return sanitizeScoutDraft({ ...data, tags: restoredTags }, originalCandidates);
  } catch (error) {
    logScoutFailure({ error: { code: timedOut ? 'timeout' : 'network_error' } }, null);
    return emptyDraft(timedOut ? 'timeout' : 'unavailable');
  } finally {
    clearTimeout(timer);
  }
}

/** 일반 창구 스카우트 초안 — 5xx·연결 실패·시간 초과면 옛 길 설정이 있을 때만 한 번 되돌린다. */
export async function requestScoutDraftWithFallback({ genericEnabled = false, genericUrl = '', genericKey = '', userHash = '', genericTimeoutMs, fetchImpl, payload = {}, draftUrl = '', draftKey = '', timeoutMs = SCOUT_TIMEOUT_MS } = {}) {
  const legacy = () => requestScoutDraft({ url: draftUrl, key: draftKey, timeoutMs, fetchImpl, payload });
  if (!genericEnabled) return legacy();
  let failureReason = '';
  return runWithGenericFallback({
    feature: 'scout_draft',
    generic: () => requestGenericScoutDraft({
      url: genericUrl, key: genericKey, userHash, timeoutMs: genericTimeoutMs, fetchImpl, payload,
      onFailure: (reason) => { failureReason = reason; }
    }),
    fallback: legacy,
    fallbackAvailable: Boolean(draftUrl && draftKey),
    classify: ({ value }) => {
      if (value?.status === 'ok' || value?.status === 'partial') return { fallback: false };
      return { fallback: shouldFallbackGeneric(failureReason), reason: failureReason || 'unavailable' };
    }
  });
}

export function createScoutDraftHandler({ authenticate, productId, draftUrl = '', draftKey = '', timeoutMs = SCOUT_TIMEOUT_MS, fetchImpl, client, siteTagsProvider, onUsage = null, genericEnabled = false, genericUrl = '', genericKey = '', userHashSecret = '', genericTimeoutMs, rateLimiter = null } = {}) {
  const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
  // #2407 3단계: 초안 결과 개수만 넘긴다(제목·후보·키 원문은 넘기지 않는다). 실패해도 초안을 막지 않는다.
  const emitUsage = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  const SCOUT_METRIC = { ok: 'scout_ok', partial: 'scout_partial', unavailable: 'scout_unavailable', timeout: 'scout_timeout' };
  return async function request(req) {
    try {
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      if (String(req?.path ?? '') !== '/api/scout/draft') throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const body = readBody(req);
      await rateRequest(rateLimiter, { productId, scope: 'scoutDraft', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.scoutDraft });
      const video = body?.video && typeof body.video === 'object' ? body.video : {};
      const title = cleanText(video.title, 300);
      let channel = cleanText(video.channel, 120);
      const videoId = cleanText(video.id, 32);
      // 채널이 비면 넘겨받은 공용 클라이언트의 영상 정보(캐시 포함)로 한 번만 채운다. 못 채우면 빈 문자열 그대로 둔다.
      if (!channel && client && videoId) {
        try {
          const metas = await client.videos([videoId]);
          const found = cleanText(metas?.[0]?.channelTitle, 120);
          if (found) channel = found;
        } catch { /* 채우지 못해도 초안 흐름을 막지 않는다 */ }
      }
      const knownTags = Array.isArray(body?.known_tags) ? body.known_tags.filter(t => typeof t === 'string').slice(0, 500) : [];
      const ownCandidates = scoutTagCandidateList({ title, channel, knownTags });
      // #823: 회원 후보가 비어도 사이트 전체 가수·노래 태그가 후보가 된다. 못 불러오면 회원 후보만 쓴다.
      let siteRows = [];
      if (typeof siteTagsProvider === 'function') {
        try { siteRows = await siteTagsProvider(); } catch { siteRows = []; }
      }
      const candidates = [...ownCandidates, ...siteTagCandidatesFromRows(siteRows, title, channel, ownCandidates)]
        .slice(0, SCOUT_MAX_CANDIDATES);
      const payload = {
        video: { id: videoId, title, channel },
        tag_candidates: candidates,
        tag_catalog_version: SCOUT_CATALOG_VERSION,
        emotion_choices: [...EMOTIONS],
        locale: typeof body?.locale === 'string' && body.locale.trim() ? body.locale.trim().slice(0, 16) : 'ko'
      };
      const draft = await requestScoutDraftWithFallback({
        genericEnabled, genericUrl, genericKey,
        userHash: userHashSecret ? assistUserHash(principal.subjectId, userHashSecret) : '',
        genericTimeoutMs, fetchImpl, payload,
        draftUrl, draftKey, timeoutMs
      });
      emitUsage(SCOUT_METRIC[draft?.status] || 'scout_unavailable');
      return { status: 200, body: draft, headers };
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message } }, headers: retryAfterHeaders(headers, error) };
      emitUsage('scout_failed');
      logServerError(error, 'lovetree-scout');
      return { status: 502, body: { error: { code: 'scout_unreachable', message: '초안을 불러오지 못했어요.' } }, headers };
    }
  };
}
