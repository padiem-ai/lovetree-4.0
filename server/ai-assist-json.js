import { ApiError } from './errors.js';
import { createUserTierSupport, rejectsUserTier } from './b14-user-tier.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { ASSIST_PANEL_RATE_PER_MINUTE, assistPanelRateKey, assistUserHash } from './ai-assist.js';

// #2501 AI 도우미 2단계: 트리 정리(tree_tidy)·소개글(intro). 브라우저 → 러브트리 서버 → 공용 AI 창구(B14, lovetree_assistant).
// 브라우저는 tree_id만 보낸다. 순간 목록은 서버가 로그인한 본인의 작업 공간 문서에서 골라 보낸다(다른 사람 자료는 읽지 않는다).
// 두 창구 모드는 스트림이 아닌 JSON 한 번으로 답한다. 이 파일은 제안만 만들고 저장하지 않는다 — 저장은 늘 사용자가 확인한 뒤 화면이 한다.
// 대화·순간 글은 서버에 저장하지 않고 로그에도 남기지 않는다(로그에는 모드·상태·개수·밀리초만).
export const TIDY_PATH = '/api/ai-assist/tree-tidy';
export const INTRO_PATH = '/api/ai-assist/intro';
export const IMPORT_PATH = '/api/ai-assist/import-sort';
// 창구의 서버 시간 예산이 60초다(Chat 계약). 이 호출은 그보다 조금 길게 기다려 창구의 답(unavailable 포함)을 받는다.
export const JSON_LANE_BUDGET_MS = 62_000;
export const JSON_LANE_RESPONSE_MAX_BYTES = 64 * 1024;
// Chat 계약 상한(release 554). 넘는 것은 보내기 전에 서버가 고르거나 자른다.
export const TIDY_MOMENT_LIMIT = 40;
export const TIDY_TITLE_MAX = 100;
export const TIDY_NOTE_MAX = 300;
export const TIDY_VOCAB_LIMIT = 30;
export const TIDY_TAGS_PER_MOMENT = 3; // 창구 상한은 순간당 5개다. 한 번에 너무 많이 고르지 않게 3개를 요청한다.
export const TIDY_TAG_MAX_CHARS = 24;
export const INTRO_MOMENT_LIMIT = 20;
export const INTRO_TITLE_MAX = 100;
export const INTRO_NOTE_MAX = 300;
export const INTRO_TOP_TAGS = 10;
export const BLURB_LIMITS = Object.freeze({ tree_intro: 300, book_opening: 600, share_line: 80 });
export const INTRO_KINDS = Object.freeze(Object.keys(BLURB_LIMITS));
export const JSON_LANE_METRICS = Object.freeze({
  tree_tidy: Object.freeze({ ok: 'assist_tree_tidy', failed: 'assist_tree_tidy_failed', unavailable: 'assist_tree_tidy_unavailable', limited: 'assist_tree_tidy_limit' }),
  intro: Object.freeze({ ok: 'assist_intro', failed: 'assist_intro_failed', unavailable: 'assist_intro_unavailable', limited: 'assist_intro_limit' })
});
export const JSON_LANE_RATE_PER_MINUTE = ASSIST_PANEL_RATE_PER_MINUTE;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const NO_STORE = Object.freeze({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });

// 창구는 글자 수를 코드 포인트로 센다 — 같은 방식으로 자른다(이모지가 반으로 잘리지 않게).
function clip(value, max) {
  const text = typeof value === 'string' ? value.replace(CONTROL_CHARS, ' ').trim() : '';
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('').trim() : text;
}
function tagList(value, limit, maxChars) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const tag = clip(raw, maxChars);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= limit) break;
  }
  return out;
}
const keywordsOf = (moment) => (Array.isArray(moment?.keywords) ? moment.keywords.filter((tag) => typeof tag === 'string' && tag.trim()) : []);
const timeOf = (moment) => String(moment?.date || moment?.createdAt || '');
const byTime = (a, b) => timeOf(a).localeCompare(timeOf(b)) || (Number(a?.createdOrder) || 0) - (Number(b?.createdOrder) || 0);
const validMoments = (tree) => (Array.isArray(tree?.moments) ? tree.moments : []).filter((moment) => moment && typeof moment === 'object' && ID_RE.test(String(moment.id ?? '')));

/** 회원의 모든 트리에서 자주 쓴 태그 상위 N개(이 회원 자신의 말만). 태그 정리가 같은 말을 쓰게 하는 vocab이다. */
export function topVocabulary(trees, limit = TIDY_VOCAB_LIMIT) {
  const counts = new Map();
  for (const tree of Array.isArray(trees) ? trees : []) {
    for (const moment of Array.isArray(tree?.moments) ? tree.moments : []) {
      for (const tag of keywordsOf(moment)) {
        const key = clip(tag, 100);
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([tag]) => tag);
}

function mediaOf(moment) {
  const meta = moment?.mediaMetadata && typeof moment.mediaMetadata === 'object' ? moment.mediaMetadata : {};
  return { video_title: clip(meta.title, 200), channel: clip(meta.channel, 200) };
}

/** tree_tidy 요청 본문. 태그 없는 순간 40개 이하(오래된 순). 순간이 없으면 null(창구를 부르지 않는다). */
export function buildTidyRequest({ subjectId, tree, trees = [], userHashSecret = '' } = {}) {
  const untagged = validMoments(tree).filter((moment) => keywordsOf(moment).length === 0).sort(byTime);
  if (!untagged.length) return null;
  const picked = untagged.slice(0, TIDY_MOMENT_LIMIT);
  const moments = picked.map((moment) => {
    const out = {
      id: String(moment.id),
      title: clip(moment.title, TIDY_TITLE_MAX) || '순간',
      note: clip(moment.note, TIDY_NOTE_MAX),
      tags: []
    };
    const emotion = clip(moment.emotion, 100);
    if (emotion) out.emotion = emotion;
    const date = clip(moment.date, 32);
    if (date) out.date = date;
    const media = mediaOf(moment);
    if (media.video_title) out.video_title = media.video_title;
    if (media.channel) out.channel = media.channel;
    return out;
  });
  return {
    body: {
      mode: 'tree_tidy',
      user_hash: assistUserHash(subjectId, userHashSecret),
      tidy: {
        tree: { id: String(tree.id), name: clip(tree.title || tree.subject, 200) || '트리' },
        moments,
        vocab: topVocabulary(trees.length ? trees : [tree]),
        limits: { max_tags_per_moment: TIDY_TAGS_PER_MOMENT, tag_max_chars: TIDY_TAG_MAX_CHARS }
      }
    },
    sentIds: moments.map((moment) => moment.id),
    considered: moments.length,
    remaining: untagged.length - moments.length
  };
}

/** 소개글에 쓸 대표 순간 20개 이하: 처음·마지막 순간, 글이 많은 순간, 나머지는 시간 순으로 고르게. */
export function pickIntroMoments(tree, limit = INTRO_MOMENT_LIMIT) {
  const all = validMoments(tree).sort(byTime);
  if (all.length <= limit) return all;
  const chosen = new Set([all[0], all[all.length - 1]]);
  const rich = [...all].filter((moment) => !chosen.has(moment))
    .sort((a, b) => (Array.from(String(b.note || '')).length + 20 * keywordsOf(b).length) - (Array.from(String(a.note || '')).length + 20 * keywordsOf(a).length) || byTime(a, b));
  for (const moment of rich.slice(0, Math.floor((limit - chosen.size) / 2))) chosen.add(moment);
  const rest = all.filter((moment) => !chosen.has(moment));
  const need = limit - chosen.size;
  for (let i = 0; i < need && rest.length; i += 1) chosen.add(rest[Math.min(rest.length - 1, Math.floor(((i + 0.5) * rest.length) / need))]);
  return all.filter((moment) => chosen.has(moment));
}

/** intro 요청 본문. 순간이 하나도 없으면 null. */
export function buildIntroRequest({ subjectId, tree, kinds = INTRO_KINDS, userHashSecret = '' } = {}) {
  const all = validMoments(tree);
  if (!all.length) return null;
  const wanted = INTRO_KINDS.filter((kind) => (Array.isArray(kinds) ? kinds : INTRO_KINDS).includes(kind));
  if (!wanted.length) return null;
  const moments = pickIntroMoments(tree).map((moment) => {
    const out = { id: String(moment.id), title: clip(moment.title, INTRO_TITLE_MAX) || '순간', note: clip(moment.note, INTRO_NOTE_MAX), tags: tagList(keywordsOf(moment), 50, 100) };
    const date = clip(moment.date, 32);
    if (date) out.date = date;
    return out;
  });
  return {
    body: {
      mode: 'intro',
      user_hash: assistUserHash(subjectId, userHashSecret),
      intro: {
        kinds: wanted,
        tree: { id: String(tree.id), name: clip(tree.title || tree.subject, 200) || '트리', moment_count: Math.min(all.length, 1_000_000), top_tags: topVocabulary([tree], INTRO_TOP_TAGS) },
        moments
      }
    },
    kinds: wanted,
    considered: moments.length
  };
}

// 제안 태그: 창구와 같이 24자를 넘는 태그는 잘라 쓰지 않고 버린다(자른 태그는 뜻이 바뀐다). 중복은 하나만.
function proposalTags(value, limit, maxChars) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const tag = typeof raw === 'string' ? raw.replace(CONTROL_CHARS, ' ').trim() : '';
    if (!tag || Array.from(tag).length > maxChars || out.includes(tag)) continue;
    out.push(tag);
    if (out.length >= limit) break;
  }
  return out;
}

/** 창구 답을 다시 검사한다 — 요청에 없는 순간·길이를 넘는 태그는 버리고, 이미 있던 태그는 빼며, 한 순간에 TIDY_TAGS_PER_MOMENT개까지. */
export function normalizeTidyAnswer(raw, request) {
  const sent = new Set(request.sentIds);
  const proposals = [];
  const seen = new Set();
  let trimmed = false;
  for (const entry of Array.isArray(raw?.tag_proposals) ? raw.tag_proposals : []) {
    const id = typeof entry?.moment_id === 'string' ? entry.moment_id : '';
    if (!sent.has(id) || seen.has(id)) { trimmed = true; continue; }
    const tags = proposalTags(entry.tags, TIDY_TAGS_PER_MOMENT, TIDY_TAG_MAX_CHARS);
    if (!tags.length) { trimmed = true; continue; }
    seen.add(id);
    proposals.push({ moment_id: id, tags });
  }
  return { proposals, trimmed };
}
export function normalizeIntroAnswer(raw, request) {
  const proposals = [];
  const seen = new Set();
  let trimmed = false;
  for (const entry of Array.isArray(raw?.blurb_proposals) ? raw.blurb_proposals : []) {
    const kind = typeof entry?.kind === 'string' ? entry.kind : '';
    if (!request.kinds.includes(kind) || seen.has(kind)) { trimmed = true; continue; }
    const text = clip(entry.text, BLURB_LIMITS[kind]);
    if (!text) { trimmed = true; continue; }
    if (Array.from(String(entry.text).trim()).length > BLURB_LIMITS[kind]) trimmed = true;
    seen.add(kind);
    proposals.push({ kind, text });
  }
  return { proposals, trimmed };
}

class LaneError extends Error {
  constructor(code, status, fields = []) { super(code); this.code = code; this.httpStatus = status; this.fields = fields; }
}

/** 창구 호출 — 요청 모양과 응답 검사를 이 함수 한 곳에 둔다(user_tier 같은 필드를 더할 때도 payload 쪽 한 곳). */
export async function callJsonLane({ url, key, body, fetchImpl = (...args) => fetch(...args), timeoutMs = JSON_LANE_BUDGET_MS, tierSupport }) {
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(1, timeoutMs));
  let response;
  let raw;
  try {
    const send = payload => fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', 'x-padiem-app-id': 'lovetree', 'x-padiem-app-key': String(key) },
      body: JSON.stringify(payload),
      signal: controller.signal,
      redirect: 'error'
    });
    response = await send(body);
    raw = await response.text();
    if (tierSupport && body.user_tier && rejectsUserTier(response.status, raw)) {
      tierSupport.markUnsupported();
      const { user_tier, ...legacy } = body;
      response = await send(legacy);
      raw = await response.text();
    }
  } catch {
    throw new LaneError(controller.signal.aborted ? 'assist_timeout' : 'assist_unreachable', controller.signal.aborted ? 504 : 502);
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 400) {
    // 어느 칸이 왜 틀렸는지만 남긴다(글 내용은 남기지 않는다).
    let fields = [];
    try {
      const details = JSON.parse(raw)?.error?.details;
      fields = (Array.isArray(details) ? details : []).slice(0, 5).map((d) => String(d?.field ?? '').replace(/[^\w.\[\]-]/g, '').slice(0, 60) + ':' + String(d?.reason ?? '').replace(/[^\w.-]/g, '').slice(0, 40));
    } catch { /* 무시 */ }
    throw new LaneError('assist_request_invalid', 502, fields);
  }
  if (!response.ok) throw new LaneError('assist_unreachable', 502);
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > JSON_LANE_RESPONSE_MAX_BYTES) throw new LaneError('assist_invalid_response', 502);
  let data;
  try { data = JSON.parse(raw); } catch { throw new LaneError('assist_invalid_response', 502); }
  if (!data || typeof data !== 'object' || !['ok', 'partial', 'unavailable', 'limited'].includes(data.status)) throw new LaneError('assist_invalid_response', 502);
  return data;
}

const FAILURE_MESSAGES = Object.freeze({
  assist_unreachable: '지금은 제안을 만들 수 없어요.',
  assist_invalid_response: '지금은 제안을 만들 수 없어요.',
  assist_request_invalid: '이 트리로는 제안을 만들 수 없어요.',
  assist_timeout: '제안이 오래 걸려요. 잠시 뒤 다시 시도해 주세요.'
});

export function createAssistJsonHandler({
  unlimited, tierSupport = createUserTierSupport(),
  authenticate, productId, assistUrl = '', assistKey = '', enabled = false, loadTrees, userHashSecret = '',
  fetchImpl = (...args) => fetch(...args), timeoutMs = JSON_LANE_BUDGET_MS, rateLimiter = null, onUsage = null,
  log = (record) => console.warn('[lovetree-assist-json]', JSON.stringify(record)), now = () => Date.now()
} = {}) {
  const isEnabled = () => enabled === true && Boolean(assistUrl) && Boolean(assistKey);
  const emit = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  const reply = (status, body) => ({ status, body, headers: NO_STORE });

  return async function request(req) {
    const path = String(req?.path ?? '');
    const lane = path === IMPORT_PATH ? 'import_sort' : path === TIDY_PATH ? 'tree_tidy' : path === INTRO_PATH ? 'intro' : '';
    try {
      if (!lane) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      if (!isEnabled()) return reply(503, { error: { code: 'assist_off', message: 'AI 도우미는 지금 켜져 있지 않아요.' } });
      let body;
      try { body = JSON.parse(typeof req?.body === 'string' && req.body ? req.body : '{}'); } catch { throw new ApiError(400, 'invalid_body', '요청 형식을 확인해 주세요.'); }
      if (lane === 'import_sort') {
        const items = body?.items;
        if (!Array.isArray(items) || !items.length || items.length > 100 || items.some((item, i) => item?.key !== `v${i}` || !clip(item.title, 200))) {
          throw new ApiError(400, 'invalid_items', '영상 목록을 확인해 주세요.');
        }
        await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), JSON_LANE_RATE_PER_MINUTE);
        const payload = {
          mode: lane, user_hash: assistUserHash(principal.subjectId, userHashSecret),
          import: {
            items: items.map(({ key, title, channel, folder }) => ({ key, title: clip(title, 200),
              channel: clip(channel, 80) || undefined, folder: clip(folder, 80) || undefined })),
            existing_trees: [], instruction: '가수나 주제별 트리, 노래나 연도별 가지와 영상별 태그를 제안해 주세요.'
          }
        };
        if (unlimited && tierSupport.shouldSend()) {
          try { payload.user_tier = await unlimited.userTier(principal.subjectId); } catch { payload.user_tier = 'free'; }
        }
        try {
          const { status, trees, tag_suggestions, repaired } = await callJsonLane({ url: assistUrl, key: assistKey, body: payload, fetchImpl, timeoutMs, tierSupport });
          return reply(200, { status, trees, tag_suggestions, repaired });
        } catch (error) {
          if (error instanceof LaneError) return reply(error.httpStatus, { status: 'unavailable' });
          throw error;
        }
      }
      const treeId = typeof body?.tree_id === 'string' ? body.tree_id : '';
      if (!ID_RE.test(treeId)) throw new ApiError(400, 'tree_id_invalid', '트리를 확인해 주세요.');
      if (rateLimiter) await rateLimiter.rate(assistPanelRateKey(productId, principal.subjectId), JSON_LANE_RATE_PER_MINUTE);
      // 순간 목록은 서버가 본인 문서에서 고른다. 다른 사람의 트리 번호를 보내도 본인 문서에 없으므로 찾지 못한다.
      const trees = await loadTrees({ productId, subjectId: principal.subjectId });
      const tree = (Array.isArray(trees) ? trees : []).find((item) => item?.id === treeId);
      if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      const built = lane === 'tree_tidy'
        ? buildTidyRequest({ subjectId: principal.subjectId, tree, trees, userHashSecret })
        : buildIntroRequest({ subjectId: principal.subjectId, tree, userHashSecret });
      // 보낼 순간이 없으면 창구를 부르지 않는다(횟수도 쓰지 않는다).
      if (!built) return reply(200, { status: 'nothing', proposals: [], considered: 0, remaining: 0 });
      const metrics = JSON_LANE_METRICS[lane];
      const started = now();
      let answer;
      try {
        answer = await callJsonLane({ url: assistUrl, key: assistKey, body: built.body, fetchImpl, timeoutMs });
      } catch (error) {
        const code = error instanceof LaneError ? error.code : 'assist_unreachable';
        log({ lane, result: code, ms: now() - started, moments: built.considered, ...(error?.fields?.length ? { invalid: error.fields } : {}) });
        emit(metrics.failed);
        if (error instanceof LaneError) return reply(error.httpStatus, { error: { code, message: FAILURE_MESSAGES[code] || FAILURE_MESSAGES.assist_unreachable } });
        throw error;
      }
      if (answer.status === 'limited') { emit(metrics.limited); log({ lane, result: 'limited', ms: now() - started }); return reply(200, { status: 'limited', proposals: [] }); }
      const normalized = lane === 'tree_tidy' ? normalizeTidyAnswer(answer, built) : normalizeIntroAnswer(answer, built);
      if (answer.status === 'unavailable' || !normalized.proposals.length) { emit(metrics.unavailable); log({ lane, result: 'unavailable', ms: now() - started, moments: built.considered }); return reply(200, { status: 'unavailable', proposals: [] }); }
      const status = answer.status === 'partial' || normalized.trimmed ? 'partial' : 'ok';
      emit(metrics.ok);
      log({ lane, result: status, ms: now() - started, moments: built.considered, proposals: normalized.proposals.length });
      return reply(200, {
        status, proposals: normalized.proposals, considered: built.considered, remaining: built.remaining ?? 0,
        ...(lane === 'intro' ? { kinds: built.kinds } : {})
      });
    } catch (error) {
      if (error instanceof ApiError) return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: NO_STORE };
      logServerError(error, 'lovetree-assist-json');
      return reply(502, { error: { code: 'assist_unreachable', message: '지금은 제안을 만들 수 없어요.' } });
    }
  };
}
