import { ApiError } from './errors.js';
import { privateCard } from '../public/v41/assist/screen-context.mjs';
import { createUserTierSupport, rejectsUserTier } from './b14-user-tier.js';
import { parsePrincipal } from './principal.js';
import { logServerError } from './error-log.js';
import { ASSIST_PANEL_RATE_PER_MINUTE, assistPanelRateKey, assistUserHash } from './ai-assist.js';
import { ASSIST_GENERIC_TIMEOUT_MS, requestGenericAssistJson } from './ai-assist-json-generic.js';
import { runWithGenericFallback } from './generic-endpoint.js';
import { rateRequest, REQUEST_RATE_LIMITS } from './rate-limit.js';
import { YOUTUBE_VIDEO_ID, createYoutubeOembedClient, youtubeVideoId } from './youtube-oembed.js';

// #2501 AI 도우미 2단계: 트리 정리(tree_tidy)·소개글(intro). 브라우저 → 러브트리 서버 → 공용 AI 창구(B14, lovetree_assistant).
// 브라우저는 tree_id만 보낸다. 순간 목록은 서버가 로그인한 본인의 작업 공간 문서에서 골라 보낸다(다른 사람 자료는 읽지 않는다).
// 두 창구 모드는 스트림이 아닌 JSON 한 번으로 답한다. 이 파일은 제안만 만들고 저장하지 않는다 — 저장은 늘 사용자가 확인한 뒤 화면이 한다.
// 대화·순간 글은 서버에 저장하지 않고 로그에도 남기지 않는다(로그에는 모드·상태·개수·밀리초만).
export const TIDY_PATH = '/api/ai-assist/tree-tidy';
export const INTRO_PATH = '/api/ai-assist/intro';
export const IMPORT_PATH = '/api/ai-assist/import-sort';
export const FIND_PATH = '/api/ai-assist/find';
// #2521 2단계 A: 분류 점검(tree_review) — Chat B14에 아직 없는 모드라 별도 스위치(LT_ASSIST_REVIEW_ENABLED)가 켜졌을 때만 연다(기본 꺼짐).
export const REVIEW_PATH = '/api/ai-assist/tree-review';
export const REVIEW_MOMENT_LIMIT = 40;
export const REVIEW_BRANCH_LIMIT = 20;
export const REVIEW_TITLE_MAX = 100;
export const REVIEW_TAGS_PER_MOMENT = 3;
export const REVIEW_TAG_MAX_CHARS = 24;
export const REVIEW_REASON_MAX = 120;
export const REVIEW_FINDINGS_LIMIT = 20;
export const REVIEW_PROPOSALS_LIMIT = 40;
export const REVIEW_KINDS = Object.freeze(['mixed_branch', 'scattered_moments', 'tag_mismatch']);
// #2502: 말로 찾기 — 창구 예산 25초(넘으면 partial). 우리 쪽 호출은 그보다 조금 길게 기다린다.
export const FIND_LANE_BUDGET_MS = 30_000;
// #2903: 말로 찾기는 일반 검색(YouTube Data)을 먼저/함께 써서 빠르게 답한다.
//  · FIND_TOTAL_BUDGET_MS: 검색·창구 대기·확인을 합친 이 답의 전체 상한. 넘으면 그때까지 얻은 것만 돌려준다.
//  · FIND_SEARCH_BUDGET_MS: 일반 검색만 따로 기다리는 상한.
//  · FIND_LANE_GRACE_MS: 일반 검색 결과가 이미 있으면 AI 창구를 조금만 더 기다린다(늦으면 검색 결과만).
export const FIND_TOTAL_BUDGET_MS = 8_000;
export const FIND_SEARCH_BUDGET_MS = 5_000;
export const FIND_LANE_GRACE_MS = 1_500;
export const FIND_QUERY_MAX = 300;
export const FIND_MAX_RESULTS = 8;
export const FIND_EXCLUDE_LIMIT = 50;
export const FIND_WHY_MAX = 80;
export const FIND_RATE_PER_MINUTE = REQUEST_RATE_LIMITS.aiAssistFind.account[0].limit;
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
  intro: Object.freeze({ ok: 'assist_intro', failed: 'assist_intro_failed', unavailable: 'assist_intro_unavailable', limited: 'assist_intro_limit' }),
  find: Object.freeze({ ok: 'assist_find', failed: 'assist_find_failed', unavailable: 'assist_find_unavailable', limited: 'assist_find_limit' }),
  tree_review: Object.freeze({ ok: 'assist_tree_review', failed: 'assist_tree_review_failed', unavailable: 'assist_tree_review_unavailable', limited: 'assist_tree_review_limit' })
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

// #2646: 버린 이유별 개수 — 태그 원문·순간 id 값은 남기지 않고 개수만 센다.
function bumpDropped(droppedByReason, reason) {
  droppedByReason[reason] = (droppedByReason[reason] || 0) + 1;
}

// 제안 태그: 창구와 같이 24자를 넘는 태그는 잘라 쓰지 않고 버린다(자른 태그는 뜻이 바뀐다). 중복은 하나만.
// 상한을 넘겨 버리는 태그도 이유(tag_over_limit)로 센다 — 출력 태그는 종전과 같다.
function proposalTags(value, limit, maxChars, droppedByReason = {}) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const tag = typeof raw === 'string' ? raw.replace(CONTROL_CHARS, ' ').trim() : '';
    if (!tag) { bumpDropped(droppedByReason, 'empty_tag'); continue; }
    if (Array.from(tag).length > maxChars) { bumpDropped(droppedByReason, 'tag_too_long'); continue; }
    if (out.includes(tag)) { bumpDropped(droppedByReason, 'duplicate_tag'); continue; }
    if (out.length >= limit) { bumpDropped(droppedByReason, 'tag_over_limit'); continue; }
    out.push(tag);
  }
  return out;
}

// #2646: 창구가 숫자로 돌려준 id·앞뒤 공백·대소문자만 다르게 돌려준 id를 같은 순간으로 본다.
// 요청에 보낸 id 집합에 정확히 하나만 대응할 때만 통과한다(모호하면 버린다). 접두사 등은 맞추지 않는다.
function tidySentId(rawId, sent, sentByLower) {
  let candidate = '';
  if (typeof rawId === 'string') candidate = rawId.trim();
  else if (typeof rawId === 'number' && Number.isFinite(rawId)) candidate = String(rawId).trim();
  else return '';
  if (!candidate) return '';
  if (sent.has(candidate)) return candidate;
  return sentByLower.get(candidate.toLowerCase()) || '';
}

/** 창구 답을 다시 검사한다 — 요청에 없는 순간·길이를 넘는 태그는 버리고, 이미 있던 태그는 빼며, 한 순간에 TIDY_TAGS_PER_MOMENT개까지.
 * #2646: 버린 개수(dropped)와 이유별 개수(droppedByReason: unknown_id·duplicate_moment·no_valid_tags·empty_tag·tag_too_long·duplicate_tag·tag_over_limit)를 돌려준다.
 * trimmed는 종전대로 제안 자체를 버릴 때만 켠다(태그만 버려서 제안이 남으면 켜지 않는다). */
export function normalizeTidyAnswer(raw, request) {
  const sent = new Set((Array.isArray(request?.sentIds) ? request.sentIds : []).map((id) => String(id)));
  const sentByLower = new Map();
  for (const id of sent) {
    const key = id.toLowerCase();
    if (sentByLower.has(key) && sentByLower.get(key) !== id) sentByLower.set(key, null);
    else if (!sentByLower.has(key)) sentByLower.set(key, id);
  }
  const droppedByReason = {};
  const proposals = [];
  const seen = new Set();
  let trimmed = false;
  for (const entry of Array.isArray(raw?.tag_proposals) ? raw.tag_proposals : []) {
    const id = tidySentId(entry?.moment_id, sent, sentByLower);
    if (!id) { trimmed = true; bumpDropped(droppedByReason, 'unknown_id'); continue; }
    if (seen.has(id)) { trimmed = true; bumpDropped(droppedByReason, 'duplicate_moment'); continue; }
    const tags = proposalTags(entry.tags, TIDY_TAGS_PER_MOMENT, TIDY_TAG_MAX_CHARS, droppedByReason);
    if (!tags.length) { trimmed = true; bumpDropped(droppedByReason, 'no_valid_tags'); continue; }
    seen.add(id);
    proposals.push({ moment_id: id, tags });
  }
  const dropped = Object.values(droppedByReason).reduce((sum, count) => sum + count, 0);
  return { proposals, trimmed, dropped, droppedByReason };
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

/** 순간이 속한 가지의 시작 순간 id(부모가 시작 순간인 순간). 화면 점검(tree-check)과 같은 규칙이다. */
function branchRootOf(moment, byId, roots) {
  let node = moment;
  const seen = new Set();
  while (node && !roots.has(node.id) && !seen.has(node.id)) {
    seen.add(node.id);
    const parent = byId.get(node.parentId);
    if (!parent || roots.has(parent.id)) return node.id;
    node = parent;
  }
  return node?.id || moment.id;
}

/** tree_review 요청 본문. 순간 최대 40개(처음·마지막 포함 고르게), 가지 목록은 시작 순간 아래 가지들. 순간이 없으면 null. */
export function buildReviewRequest({ subjectId, tree, locale = 'ko', userHashSecret = '' } = {}) {
  const all = validMoments(tree).sort(byTime);
  if (!all.length) return null;
  const byId = new Map(all.map((moment) => [moment.id, moment]));
  const roots = new Set(all.filter((moment) => !moment.parentId || !byId.has(moment.parentId)).map((moment) => moment.id));
  const picked = pickIntroMoments(tree, REVIEW_MOMENT_LIMIT);
  const branches = all
    .filter((moment) => moment.parentId && roots.has(moment.parentId))
    .slice(0, REVIEW_BRANCH_LIMIT)
    .map((moment) => ({ id: String(moment.id), name: clip(moment.title, REVIEW_TITLE_MAX) || '가지' }));
  const currentTags = new Map();
  const currentBranch = new Map();
  const moments = picked.map((moment) => {
    const tags = tagList(keywordsOf(moment), 10, 100);
    const branchId = branchRootOf(moment, byId, roots);
    currentTags.set(moment.id, tags);
    currentBranch.set(moment.id, branchId);
    return { id: String(moment.id), title: clip(moment.title, REVIEW_TITLE_MAX) || '순간', tags, branch_id: branchId };
  });
  return {
    body: {
      mode: 'tree_review',
      user_hash: assistUserHash(subjectId, userHashSecret),
      locale: locale === 'en' || locale === 'ja' ? locale : 'ko',
      review: {
        tree: { id: String(tree.id), name: clip(tree.title || tree.subject, 200) || '트리' },
        branches,
        moments,
        limits: { max_moments: REVIEW_MOMENT_LIMIT, max_tags_per_moment: REVIEW_TAGS_PER_MOMENT, tag_max_chars: REVIEW_TAG_MAX_CHARS }
      }
    },
    sentIds: moments.map((moment) => moment.id),
    sentBranchIds: branches.map((branch) => branch.id),
    currentTags,
    currentBranch,
    parentOf: new Map(all.map((moment) => [moment.id, moment.parentId ? String(moment.parentId) : ''])),
    considered: moments.length,
    remaining: all.length - moments.length
  };
}

// #2646 tidySentId와 같은 맞추기 — 보낸 id 집합을 대소문자 겹침까지 미리 색인한다.
function sentIdIndex(ids) {
  const sent = new Set((Array.isArray(ids) ? ids : []).map((id) => String(id)));
  const sentByLower = new Map();
  for (const id of sent) {
    const key = id.toLowerCase();
    if (sentByLower.has(key) && sentByLower.get(key) !== id) sentByLower.set(key, null);
    else if (!sentByLower.has(key)) sentByLower.set(key, id);
  }
  return { sent, sentByLower };
}

// #2694: 창구는 가지 이동 목적을 to_branch_id로 돌려준다 — 기존 branch_id와 함께 받는다.
const branchTargetOf = (entry) => entry?.to_branch_id ?? entry?.branch_id ?? null;
const isMissingBranchTarget = (raw) => raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');

/** 창구 답을 다시 검사한다 — 요청에 없는 순간·가지, 한도를 넘는 태그, 지금과 같은 제안, 순환이 되는 가지 이동은 버린다.
 * id는 tidy(#2646)와 같이 숫자·앞뒤 공백·대소문자만 다르게 와도 보낸 id로 맞춘다(모호하면 버린다). 빈 reason은 버리지 않는다.
 * 가지 목적은 branch_id와 to_branch_id(#2694) 양쪽으로 받는다.
 * 버린 이유별 개수는 droppedByReason(drop_reasons와 같은 객체)으로 돌려준다 — id 값·글 내용은 싣지 않는다. */
export function normalizeReviewAnswer(raw, request) {
  const moments = sentIdIndex(request?.sentIds);
  const branches = sentIdIndex(request?.sentBranchIds);
  const droppedByReason = {};
  const drop = (reason) => bumpDropped(droppedByReason, reason);
  const findings = [];
  for (const entry of Array.isArray(raw?.findings) ? raw.findings : []) {
    if (findings.length >= REVIEW_FINDINGS_LIMIT) { drop('findings_over_limit'); continue; }
    const kind = typeof entry?.kind === 'string' ? entry.kind : '';
    if (!REVIEW_KINDS.includes(kind)) { drop('unknown_kind'); continue; }
    if (Object.hasOwn(entry ?? {}, 'branch_ids')) { drop('branch_ids_present'); continue; }
    const rawBranchId = branchTargetOf(entry);
    let branchId = null;
    if (!isMissingBranchTarget(rawBranchId)) {
      branchId = tidySentId(rawBranchId, branches.sent, branches.sentByLower);
      if (!branchId) { drop('not_sent_branch'); continue; }
    } else if (kind !== 'tag_mismatch') { drop('missing_branch'); continue; }
    const momentIds = [];
    for (const rawId of Array.isArray(entry?.moment_ids) ? entry.moment_ids : []) {
      const id = tidySentId(rawId, moments.sent, moments.sentByLower);
      if (!id) { drop('unknown_moment'); continue; }
      if (momentIds.includes(id)) { drop('duplicate_moment_id'); continue; }
      momentIds.push(id);
    }
    if (!momentIds.length) { drop('no_valid_moments'); continue; }
    const reason = clip(entry?.reason, REVIEW_REASON_MAX);
    if (typeof entry?.reason === 'string' && Array.from(entry.reason.trim()).length > REVIEW_REASON_MAX) drop('reason_too_long');
    findings.push({ kind, moment_ids: momentIds, branch_id: branchId, reason });
  }
  const createsCycle = (momentId, branchId) => {
    let node = branchId;
    const seen = new Set();
    while (node && !seen.has(node)) {
      if (node === momentId) return true;
      seen.add(node);
      node = request.parentOf.get(node) || '';
    }
    return false;
  };
  const proposals = [];
  const seenProposals = new Set();
  for (const entry of Array.isArray(raw?.proposals) ? raw.proposals : []) {
    if (proposals.length >= REVIEW_PROPOSALS_LIMIT) { drop('proposals_over_limit'); continue; }
    const type = typeof entry?.type === 'string' ? entry.type : '';
    const momentId = tidySentId(entry?.moment_id, moments.sent, moments.sentByLower);
    if (!momentId) { drop('unknown_moment'); continue; }
    if (seenProposals.has(momentId)) { drop('duplicate_moment'); continue; }
    if (type === 'tag_change') {
      const tags = proposalTags(entry.tags, REVIEW_TAGS_PER_MOMENT, REVIEW_TAG_MAX_CHARS, droppedByReason);
      if (!tags.length) { drop('no_valid_tags'); continue; }
      const current = request.currentTags.get(momentId) || [];
      const unchanged = tags.length === current.length && tags.every((tag, i) => tag === current[i]);
      if (unchanged) { drop('unchanged_proposal'); continue; }
      seenProposals.add(momentId);
      proposals.push({ type, moment_id: momentId, tags });
    } else if (type === 'branch_move') {
      const rawTarget = branchTargetOf(entry);
      if (isMissingBranchTarget(rawTarget)) { drop('missing_branch'); continue; }
      const branchId = tidySentId(rawTarget, branches.sent, branches.sentByLower);
      if (!branchId) { drop('not_sent_branch'); continue; }
      if (branchId === request.currentBranch.get(momentId)) { drop('same_branch'); continue; }
      if (createsCycle(momentId, branchId)) { drop('branch_cycle'); continue; }
      seenProposals.add(momentId);
      proposals.push({ type, moment_id: momentId, branch_id: branchId });
    } else {
      drop('unknown_type');
      continue;
    }
  }
  const dropped = Object.values(droppedByReason).reduce((sum, count) => sum + count, 0);
  return { findings, proposals, trimmed: dropped > 0, dropped, droppedByReason, drop_reasons: droppedByReason };
}

// #2502 말로 찾기: 주소는 watch·youtu.be·shorts만 영상 주소로 본다(재생목록·live·embed·맨 id는 버린다).
const FIND_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be']);
export function findVideoIdFromUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw.startsWith('https://')) return null;
  let parsed;
  try { parsed = new URL(raw); } catch { return null; }
  if (parsed.username || parsed.password || !FIND_HOSTS.has(parsed.hostname)) return null;
  if (parsed.hostname === 'youtu.be') {
    const [id] = parsed.pathname.split('/').filter(Boolean);
    return id && YOUTUBE_VIDEO_ID.test(id) ? id : null;
  }
  if (parsed.pathname === '/watch') {
    const id = parsed.searchParams.get('v');
    return id && YOUTUBE_VIDEO_ID.test(id) ? id : null;
  }
  const shorts = parsed.pathname.match(/^\/shorts\/([^/?#]+)/);
  return shorts && YOUTUBE_VIDEO_ID.test(shorts[1]) ? shorts[1] : null;
}

/** 이 사용자가 이미 담은 영상 id(최근 것부터 FIND_EXCLUDE_LIMIT개) — 창구에 '이건 빼 줘'로 보낸다. */
export function collectExcludeVideoIds(trees, limit = FIND_EXCLUDE_LIMIT) {
  const all = [];
  for (const tree of Array.isArray(trees) ? trees : []) {
    for (const moment of Array.isArray(tree?.moments) ? tree.moments : []) {
      const id = youtubeVideoId(moment?.url) || youtubeVideoId(moment?.mediaMetadata?.url);
      if (id) all.push({ id, time: String(moment?.date || moment?.createdAt || ''), order: Number(moment?.createdOrder) || 0 });
    }
  }
  all.sort((a, b) => b.time.localeCompare(a.time) || b.order - a.order);
  const out = [];
  for (const entry of all) {
    if (!out.includes(entry.id)) out.push(entry.id);
    if (out.length >= limit) break;
  }
  return out;
}

/** 브라우저가 보낸 제외 영상 id(순간 자세히 보기의 '새 무대 찾기' — 이 순간의 영상과 1단계 카드) — 실제 영상 id만, 중복·상한을 지킨다. */
export function clientExcludeVideoIds(value, limit = FIND_EXCLUDE_LIMIT) {
  const out = [];
  for (const raw of Array.isArray(value) ? value : []) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!YOUTUBE_VIDEO_ID.test(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

/** 브라우저가 보낸 제외(이 순간·1단계 카드) + 이 사용자가 이미 담은 영상 — 겹치지 않게 합쳐 상한까지. */
export function mergeExcludeVideoIds(client = [], owned = [], limit = FIND_EXCLUDE_LIMIT) {
  const out = [];
  for (const id of [...client, ...owned]) {
    if (!out.includes(id)) out.push(id);
    if (out.length >= limit) break;
  }
  return out;
}

/** find 요청 본문(Chat 계약 mode=find). moment는 순간 화면에서 연 때만 서버가 찾은 것만 실린다. */
export function buildFindRequest({ subjectId, query = '', locale = 'ko', tree = null, moment = null, excludeVideoIds = [], userHashSecret = '' } = {}) {
  const context = {};
  if (tree) context.tree = { name: clip(tree.title || tree.subject, 200) || '트리', top_tags: topVocabulary([tree], INTRO_TOP_TAGS) };
  if (moment) {
    const media = mediaOf(moment);
    context.moment = { title: clip(moment.title, 200), video_title: media.video_title, channel: media.channel, tags: tagList(keywordsOf(moment), 50, 100) };
  }
  return {
    mode: 'find',
    user_hash: assistUserHash(subjectId, userHashSecret),
    find: {
      query: clip(query, FIND_QUERY_MAX),
      locale: locale === 'en' || locale === 'ja' ? locale : 'ko',
      context,
      exclude_video_ids: (Array.isArray(excludeVideoIds) ? excludeVideoIds : []).slice(0, FIND_EXCLUDE_LIMIT),
      limits: { max_results: FIND_MAX_RESULTS }
    }
  };
}

/** 창구 결과를 다시 검사한다: 영상 주소만, 중복·이미 담은 것은 빼고, oEmbed로 실제 있는 것만 남긴다(제목·채널·썸네일은 oEmbed 값). */
export async function resolveFindItems(results, { excludeVideoIds = [], oembedClient = null, max = FIND_MAX_RESULTS } = {}) {
  const exclude = new Set(excludeVideoIds);
  const seen = new Set();
  const candidates = [];
  let dropped = 0;
  for (const raw of Array.isArray(results) ? results : []) {
    const videoId = findVideoIdFromUrl(raw?.url);
    if (!videoId || seen.has(videoId) || exclude.has(videoId)) { dropped += 1; continue; }
    seen.add(videoId);
    // #2957: /shorts/ 주소로 온 결과는 길이를 몰라도 쇼츠로 표시한다.
    let isShorts = false;
    try { isShorts = new URL(String(raw.url).trim()).pathname.startsWith('/shorts/'); } catch { isShorts = false; }
    candidates.push({ videoId, why: clip(raw?.why, FIND_WHY_MAX), isShorts });
    if (candidates.length >= max) break;
  }
  const settled = await Promise.all(candidates.map(async (candidate) => {
    try { return { ok: true, meta: await oembedClient.metadata(candidate.videoId) }; }
    catch { return { ok: false }; }
  }));
  const items = [];
  settled.forEach((result, i) => {
    if (!result.ok) { dropped += 1; return; }
    const candidate = candidates[i];
    const item = {
      url: `https://www.youtube.com/watch?v=${candidate.videoId}`,
      videoId: candidate.videoId,
      title: clip(result.meta?.title, 200),
      channel: clip(result.meta?.authorName, 120),
      thumbnail: typeof result.meta?.thumbnailUrl === 'string' ? result.meta.thumbnailUrl : '',
      why: candidate.why
    };
    if (candidate.isShorts) item.isShorts = true;
    item.kind = findItemKind(item);
    delete item.isShorts;
    items.push(item);
  });
  return { items, dropped };
}

// #2903 말로 찾기: AI 창구가 지어낸 엉뚱한 영상(제목·채널이 요청 낱말과 안 맞는 것)을 거르고,
// 일반 검색(YouTube Data, 같은 요청 낱말)을 먼저 써서 빠르게 답한다.
//  · 낱말 맞춤은 제목·채널만 본다 — 창구가 쓴 why(이유)는 근거로 세지 않는다(엉뚱한 영상에도 그럴듯한 이유를 붙였다).
//  · 한국어·영어 낱말이 서로 맞도록 적은 별칭 표를 둔다(예: 봄날↔Spring Day, 직캠↔Fancam, 콘서트↔Concert).
const FIND_MATCH_ALIASES = Object.freeze([
  ['bts', '방탄소년단', '방탄'],
  ['봄날', 'spring day'],
  ['콘서트', 'concert'],
  ['직캠', 'fancam'],
  ['무대', 'stage'],
  ['라이브', 'live'],
  ['스트레이 키즈', 'stray kids', '스키즈', '스트레이', 'stray'],
  ['에스파', 'aespa'],
  ['블랙핑크', 'blackpink', '블핑'],
  ['트와이스', 'twice'],
  ['세븐틴', 'seventeen'],
  ['엔시티', 'nct'],
  ['아이유', 'iu'],
  ['레드벨벳', 'red velvet'],
  ['뉴진스', 'newjeans', 'new jeans'],
  ['라이즈', 'riize'],
  ['아이브', 'ive'],
  ['르세라핌', 'le sserafim', 'lesserafim'],
  ['하츠투하츠', 'hearts2hearts', '하투'],
  ['엔하이픈', 'enhypen'],
  ['있지', 'itzy'],
  ['엑소', 'exo'],
  ['샤이니', 'shinee'],
  ['소녀시대', 'snsd', '소시'],
  ['슈퍼주니어', 'super junior', '슈주'],
  ['엔믹스', 'nmixx'],
  ['베이비몬스터', 'babymonster'],
  ['마마무', 'mamamoo'],
  ['악뮤', 'akmu', '악동뮤지션'],
  ['태연', 'taeyeon'],
  ['지코', 'zico'],
  ['싸이', 'psy'],
  ['화사', 'hwasa'],
  ['청하', 'chungha'],
  ['선미', 'sunmi'],
  ['다이너마이트', 'dynamite'],
  ['하입보이', 'hype boy', 'hypeboy'],
  ['슈퍼노바', 'supernova'],
  ['디토', 'ditto'],
  ['밤편지', 'through the night'],
  ['벚꽃엔딩', 'cherry blossom ending'],
  ['손오공', 'super'],
  ['뮤직비디오', 'music video', 'mv'],
  ['앨범', 'album'],
  ['데뷔', 'debut']
]);
const FIND_QUERY_STOPWORDS = new Set([
  '찾아', '찾아줘', '찾아주세요', '찾아주시겠어요', '찾아줄래', '찾아봐', '찾아봐요', '찾는', '찾기',
  '주세요', '주시겠어요', '주실래요', '줄래', '줄래요', '볼래', '볼래요', '봐', '봐요', '보여줘', '보여주세요',
  '검색', '검색해', '검색해줘', '검색해주세요', '해', '해줘', '해주세요', '줘', '주라', '좀', '그', '이', '저', '것', '수', '거', '때', '더', '잘', '제발',
  '영상', '동영상', '클립', '비디오', '하는', '했던', '부른', '부르는', '나온', '나오는', '있었던', '장면', '모습',
  'please', 'find', 'search', 'look', 'for', 'me', 'show', 'video', 'videos', 'clip', 'clips',
  'the', 'a', 'an', 'of', 'in', 'on', 'at', 'to', 'from', 'with', 'and', 'or', 's'
]);
// 두 글자 이상 조사만 낱말에서 뗀다(이름 끝 한 글자까지 떼면 '스트레이'가 '스트레'가 된다).
// 한 글자 조사는 맞춤(별칭)에서만 같이 본다(아래 findAliasesOf).
const FIND_TOKEN_PARTICLES = Object.freeze(['에서도', '에서', '부터', '까지', '으로', '처럼', '하고', '에는', '에도', '로는']);
const FIND_TRAILING_PARTICLES = Object.freeze(['을', '를', '이', '가', '은', '는', '의', '에', '와', '과', '도', '만', '로']);

function normalizeFindText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
const compactFindText = (value) => normalizeFindText(value).replace(/\s+/g, '');
function trimFindParticle(token) {
  for (const particle of FIND_TOKEN_PARTICLES) {
    if (token.length - particle.length >= 2 && token.endsWith(particle)) return token.slice(0, -particle.length);
  }
  return token;
}

/** 요청 문장에서 맞춤에 쓸 낱말만 고른다(찾아 줘·영상 같은 안내 말과 조사를 뺀다). */
export function findQueryTokens(query) {
  const raw = normalizeFindText(query).split(' ').filter(Boolean);
  const out = [];
  for (const word of raw) {
    if (FIND_QUERY_STOPWORDS.has(word)) continue;
    const stem = trimFindParticle(word);
    if (!stem || FIND_QUERY_STOPWORDS.has(stem)) continue;
    if (!out.includes(stem)) out.push(stem);
  }
  return out.length ? out : [...new Set(raw)];
}

function findClueTokens(query) {
  const raw = normalizeFindText(query).split(' ').filter(Boolean);
  const out = [];
  for (const word of raw) {
    if (FIND_QUERY_STOPWORDS.has(word)) continue;
    const stem = trimFindParticle(word);
    if (!stem || FIND_QUERY_STOPWORDS.has(stem)) continue;
    if (!out.includes(stem)) out.push(stem);
  }
  return out;
}

function findAliasesOf(token) {
  const out = [compactFindText(token)];
  const add = (value) => { const compact = compactFindText(value); if (compact && !out.includes(compact)) out.push(compact); };
  for (const particle of FIND_TRAILING_PARTICLES) {
    if (token.length - particle.length >= 2 && token.endsWith(particle)) { add(token.slice(0, -particle.length)); break; }
  }
  for (const group of FIND_MATCH_ALIASES) {
    const compactGroup = group.map(compactFindText).filter(Boolean);
    if (compactGroup.some((word) => out.includes(word))) for (const word of compactGroup) add(word);
  }
  return out;
}

/** 제목·채널에 요청 낱말이 몇 개나 맞는지(별칭 포함, why 는 보지 않음). */
export function findRelevanceScore(query, item = {}) {
  const tokens = findQueryTokens(query);
  if (!tokens.length) return 0;
  const hay = compactFindText([item?.title, item?.channel, item?.channelTitle].filter(Boolean).join(' '));
  if (!hay) return 0;
  let score = 0;
  for (const token of tokens) if (findAliasesOf(token).some((alias) => alias && hay.includes(alias))) score += 1;
  return score;
}

/** 제목·채널이 요청 낱말과 맞는가. strict=true(AI 창구 결과)는 낱말이 둘 이상이면 두 개 이상 맞아야 한다. */
export function isRelevantFindItem(query, item = {}, { strict = false } = {}) {
  const tokens = findQueryTokens(query);
  if (!tokens.length) return true; // 문맥만 있는 요청은 거를 낱말이 없다
  const need = strict && tokens.length > 1 ? 2 : 1;
  return findRelevanceScore(query, item) >= need;
}

// #2936: '그때 그 무대'처럼 가수·곡·무대를 특정할 단서가 없는 말만 있으면 검색해도 무관한 영상이 섞인다.
// 조사·부탁 말을 뺀 낱말이 전부 이런 일반 낱말이면 결과를 보여 주지 않고 더 자세히 알려 달라고 안내한다.
const FIND_VAGUE_TOKENS = new Set([
  '그때', '그때가', '그때의', '그시절', '시절', '예전', '옛날', '옛', '그', '이', '저', '거', '것', '그거', '그것', '이거', '저거',
  '아무', '아무거나', '어떤', '뭐', '뭔가', '무대', '무대들', '영상', '영상들', '동영상', '클립', '비디오', '노래', '노래들',
  '곡', '음악', '콘서트', '콘서트들', '공연', '라이브', '직캠', '직캠들', '팬캠', '캠', '장면', '모습', '순간', '사진', '틱톡', '쇼츠',
  '방송', '예능', '아이돌', '가수', '그룹', '걸그룹', '보이그룹', '케이팝', 'kpop', 'k-pop', '인기', '유명', '최신', '최근',
  '좋아하는', '좋아하', '좋았던', '멋진', '멋있는', '감동', '감동적인', '재밌는', '재미있는', '신나는', '신나', '슬픈', '슬퍼', '행복한',
  '잔잔한', '잔잔하', '편안한', '조용한', '밝은', '어두운', '청량한', '달달한', '달콤한', '아련한', '그리운', '예쁜', '귀여운', '웃긴',
  '추천', '좋은', '베스트', 'best', '명곡', '가요', '팝송', '발라드', '댄스', '힙합',
  'video', 'videos', 'song', 'songs', 'music', 'track', 'tracks', 'stage', 'stages', 'concert', 'concerts', 'live', 'fancam', 'fancams', 'clip', 'clips',
  'performance', 'performances', 'idol', 'group', 'boygroup', 'girlgroup', 'band', 'singer', 'artist', 'kpop', 'k-pop',
  'popular', 'famous', 'recent', 'new', 'latest', 'recommend', 'recommended', 'good', 'nice', 'great', 'cool', 'amazing', 'awesome',
  'beautiful', 'pretty', 'cute', 'relaxing', 'calm', 'soft', 'quiet', 'happy', 'sad', 'exciting', 'fun', 'funny', 'favorite', 'favourite',
  'thing', 'things', 'something', 'anything', 'stuff', 'that', 'this', 'those', 'these', 'some', 'any', 'old', 'then', 'time'
]);
function findCoreToken(token) {
  for (const particle of FIND_TRAILING_PARTICLES) {
    if (token.length - particle.length >= 2 && token.endsWith(particle)) return token.slice(0, -particle.length);
  }
  return token;
}
function isVagueFindToken(token) {
  if (!token) return true;
  const normalized = normalizeFindText(token);
  if (!normalized) return true;
  if (FIND_VAGUE_TOKENS.has(token) || FIND_VAGUE_TOKENS.has(normalized)) return true;
  const stem = trimFindParticle(normalized);
  if (stem !== normalized && FIND_VAGUE_TOKENS.has(stem)) return true;
  const core = findCoreToken(normalized);
  return core !== normalized && FIND_VAGUE_TOKENS.has(core);
}
// #2946: 조사가 붙은 이름(라이즈가·라이브로)과 형용사(신나는)를 가르고, 가수·곡처럼 특정할 낱말만 고른다.
function findSpecificTokens(query) {
  const out = [];
  for (const token of findClueTokens(query)) {
    if (isVagueFindToken(token)) continue;
    const hasNameAlias = findAliasesOf(token).some((alias) => alias && !isVagueFindToken(alias));
    if (hasNameAlias && !out.includes(token)) out.push(token);
  }
  return out;
}
/** 제목·채널이 요청의 특정 단서(가수·곡 등)와 몇 개나 맞는지. */
export function findSpecificMatchScore(query, item = {}) {
  const tokens = findSpecificTokens(query);
  if (!tokens.length) return 0;
  const hay = compactFindText([item?.title, item?.channel, item?.channelTitle].filter(Boolean).join(' '));
  if (!hay) return 0;
  let score = 0;
  for (const token of tokens) if (findAliasesOf(token).some((alias) => alias && hay.includes(alias))) score += 1;
  return score;
}

/** #2936/#2946: 요청에 가수·곡처럼 특정할 단서가 하나라도 있는가. '그때 그 무대'·'영상 찾아 줘'는 false. */
export function findHasSpecificClue(query) {
  return findSpecificTokens(query).length > 0;
}

/** #2936: 안내에 보여 줄 예시 가수 — 내 순간의 '가수:' 태그를 먼저, 없으면 내 트리 이름 하나. */
export function findExampleArtist(trees) {
  for (const tree of Array.isArray(trees) ? trees : []) {
    for (const moment of validMoments(tree)) {
      for (const tag of keywordsOf(moment)) {
        const match = /^\s*가수\s*[:：]\s*(.+)$/u.exec(String(tag));
        const name = match ? clip(match[1], 40) : '';
        if (name) return name;
      }
    }
  }
  for (const tree of Array.isArray(trees) ? trees : []) {
    const title = clip(tree?.title || tree?.subject, 40);
    if (title && !/^(?:모아둔\s*순간|collected\s*moments?)$/i.test(title)) return title;
  }
  return '';
}

export function findClarifyExample(trees, locale = 'ko') {
  const artist = findExampleArtist(trees);
  if (!artist) return { artist: '', example: '' };
  return { artist, example: locale === 'en' ? `${artist} concert fancam` : locale === 'ja' ? `${artist} のコンサート ファンカム` : `${artist} 콘서트 직캠` };
}

/** 말로 찾기 문장에서 일반 검색에 보낼 낱말 — 끝의 부탁 말('영상 찾아 줘' 같은)만 떼어 낸다. */
export function buildFindSearchQuery({ query = '', tree = null, moment = null } = {}) {
  const strip = (value) => {
    let text = String(value ?? '').replace(/\s+/g, ' ').trim();
    const tail = /\s*(?:(?:영상|동영상|클립)\s*)?(?:좀\s*)?(?:찾아|검색해)\s*(?:줘|주세요|주시겠어요|주실래요|줄래|줄래요|볼래|봐|봐요)\s*[.!?~]*$/u;
    for (let i = 0; i < 3; i++) { const next = text.replace(tail, '').trim(); if (next === text) break; text = next; }
    return text;
  };
  const cleaned = clip(strip(query), 200);
  if (cleaned) return cleaned;
  const momentTitle = clip(strip(moment?.title), 200);
  if (momentTitle) return momentTitle;
  return clip(tree?.title || tree?.subject || '', 200);
}

// #2957: 말로 찾기 결과 카드의 짧은 표시 — 제목·채널·길이로 무엇인지 가른다(화면은 이 값을 i18n 이름으로 보여 준다).
//  shorts: 쇼츠 표시(#shorts·Shorts·쇼츠)가 있거나 60초 이하 · fancam: 직캠·팬캠 표시 · stage: 무대·음악방송·라이브·콘서트 표시
//  clip: 위에 해당하지 않는 3분 이하 영상 · '': 보통 영상(표시 없음)
export const FIND_SHORT_CLIP_SECONDS = 60;
export const FIND_CLIP_MAX_SECONDS = 180;
const FIND_SHORTS_TEXT = /(?:#\s*shorts?\b|\bshorts?\b|쇼츠|숏츠)/i;
const FIND_FANCAM_TEXT = /(?:직캠|팬캠|facecam|fancam|focus\s*cam)/i;
const FIND_STAGE_TEXT = /(?:무대|\bstage\b|음악방송|뮤직뱅크|인기가요|엠카운트다운|음악중심|컴백|라이브|\blive\b|페스티벌|festival|performance)/i;
const FIND_CONCERT_TEXT = /(?:concert|콘서트|공연)/i;
export function findItemKind(item = {}) {
  const title = String(item?.title ?? '');
  const channel = String(item?.channel ?? item?.channelTitle ?? '');
  const text = title + ' ' + channel;
  const duration = Number.isFinite(item?.durationSeconds) && item.durationSeconds > 0 ? Math.round(item.durationSeconds) : 0;
  if (item?.isShorts === true || (duration > 0 && duration <= FIND_SHORT_CLIP_SECONDS) || FIND_SHORTS_TEXT.test(text)) return 'shorts';
  if (FIND_FANCAM_TEXT.test(text)) return 'fancam';
  if (FIND_STAGE_TEXT.test(text)) return 'stage';
  // 길이를 알면 3분 이하는 '짧은 클립' — 제목에 콘서트 같은 말만 있어도 무대라 하지 않는다.
  if (duration > 0 && duration <= FIND_CLIP_MAX_SECONDS) return 'clip';
  if (FIND_CONCERT_TEXT.test(text)) return 'stage';
  return '';
}

/** 무대·직캠처럼 긴 영상을 찾는 요청에서 뒤로 밀 항목(쇼츠·짧은 클립)인가. */
export function isShortFindItem(item = {}) {
  const duration = Number.isFinite(item?.durationSeconds) && item.durationSeconds > 0 ? Math.round(item.durationSeconds) : 0;
  return item?.kind === 'shorts' || item?.kind === 'clip' || (duration > 0 && duration <= FIND_SHORT_CLIP_SECONDS);
}
/** 요청에 무대·직캠 같은 말이 있는가 — 있으면 쇼츠·짧은 클립을 뒤로 보낸다. */
export function findPrefersLongStage(query = '') {
  const text = normalizeFindText(query);
  return /(?:무대|직캠|팬캠|공연|라이브|음악방송|페스티벌|stage|fancam|facecam|performance|festival|\blive\b)/i.test(text);
}
/** 결과 차례: 요청이 무대·직캠을 바란 것이면 긴 영상(무대·직캠)을 앞에, 쇼츠·짧은 클립을 뒤에 둔다(각각의 차례는 그대로). */
export function orderFindItemsForQuery(items = [], query = '') {
  const list = Array.isArray(items) ? items : [];
  if (!findPrefersLongStage(query)) return list;
  const long = [], short = [];
  for (const item of list) (isShortFindItem(item) ? short : long).push(item);
  return [...long, ...short];
}

/** 일반 검색 결과를 말로 찾기 항목 모양으로 옮기고, 제외·중복·요청 낱말과 안 맞는 것을 버린다. */
export function mapSearchFindResults(items, { excludeVideoIds = [], query = '', max = FIND_MAX_RESULTS } = {}) {
  const exclude = new Set(excludeVideoIds);
  const seen = new Set();
  const out = [];
  let dropped = 0;
  let irrelevant = 0;
  for (const raw of Array.isArray(items) ? items : []) {
    const videoId = typeof raw?.videoId === 'string' && YOUTUBE_VIDEO_ID.test(raw.videoId) ? raw.videoId : findVideoIdFromUrl(raw?.url);
    if (!videoId || seen.has(videoId) || exclude.has(videoId)) { dropped += 1; continue; }
    const durationSeconds = Number.isFinite(raw?.durationSeconds) && raw.durationSeconds >= 0 ? Math.round(raw.durationSeconds) : null;
    const item = {
      url: `https://www.youtube.com/watch?v=${videoId}`,
      videoId,
      title: clip(raw?.title, 200),
      channel: clip(raw?.channelTitle ?? raw?.channel, 120),
      thumbnail: typeof raw?.thumbnailUrl === 'string' && raw.thumbnailUrl.startsWith('https://') ? raw.thumbnailUrl : '',
      why: ''
    };
    if (durationSeconds !== null) item.durationSeconds = durationSeconds;
    item.kind = findItemKind(item);
    if (!isRelevantFindItem(query, item)) { dropped += 1; irrelevant += 1; continue; }
    seen.add(videoId);
    out.push(item);
    if (out.length >= max) break;
  }
  return { items: out, dropped, irrelevant };
}

/** 한 시한 안에 끝난 것만 받는다(늦거나 실패하면 timedOut/error 로 알린다 — 호출자를 붙잡지 않는다). */
function settleWithin(promise, ms) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; resolve({ timedOut: true }); } }, Math.max(0, ms));
    Promise.resolve(promise).then(
      (value) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ value }); } },
      (error) => { if (!settled) { settled = true; clearTimeout(timer); resolve({ error }); } }
    );
  });
}

class LaneError extends Error {
  // reason(#2646): 서버 기록용 한 단어 — upstream_400·timeout·unreachable·shape·upstream_<상태>. 글 내용은 싣지 않는다.
  constructor(code, status, fields = [], reason = '') { super(code); this.code = code; this.httpStatus = status; this.fields = fields; this.reason = reason; }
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
    throw new LaneError(controller.signal.aborted ? 'assist_timeout' : 'assist_unreachable', controller.signal.aborted ? 504 : 502, [], controller.signal.aborted ? 'timeout' : 'unreachable');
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
    throw new LaneError('assist_request_invalid', 502, fields, 'upstream_400');
  }
  if (!response.ok) throw new LaneError('assist_unreachable', 502, [], `upstream_${response.status}`);
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > JSON_LANE_RESPONSE_MAX_BYTES) throw new LaneError('assist_invalid_response', 502, [], 'shape');
  let data;
  try { data = JSON.parse(raw); } catch { throw new LaneError('assist_invalid_response', 502, [], 'shape'); }
  if (!data || typeof data !== 'object' || !['ok', 'partial', 'unavailable', 'limited'].includes(data.status)) throw new LaneError('assist_invalid_response', 502, [], 'shape');
  return data;
}

/** find 창구 호출 — 계약 답(ok·results·partial)만 받는다. 글 내용은 로그에 남기지 않는다. */
export async function callFindLane({ url, key, body, fetchImpl = (...args) => fetch(...args), timeoutMs = FIND_LANE_BUDGET_MS, tierSupport } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch { /* 무시 */ } }, Math.max(1, timeoutMs));
  let response;
  let raw;
  try {
    const send = (payload) => fetchImpl(url, {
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
    throw new LaneError('find_unavailable', 503);
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 400) {
    let code = '';
    try { code = String(JSON.parse(raw)?.error ?? ''); } catch { code = ''; }
    if (code === 'find_invalid_request') throw new LaneError('find_invalid_request', 400);
    throw new LaneError('find_unavailable', 503);
  }
  if (!response.ok) throw new LaneError('find_unavailable', 503);
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > JSON_LANE_RESPONSE_MAX_BYTES) throw new LaneError('find_unavailable', 503);
  let data;
  try { data = JSON.parse(raw); } catch { throw new LaneError('find_unavailable', 503); }
  if (!data || typeof data !== 'object' || data.ok !== true) {
    if (data?.error === 'find_invalid_request') throw new LaneError('find_invalid_request', 400);
    throw new LaneError('find_unavailable', 503);
  }
  return { results: Array.isArray(data.results) ? data.results : [], partial: data.partial === true };
}

const FAILURE_MESSAGES = Object.freeze({
  assist_unreachable: '지금은 제안을 만들 수 없어요.',
  assist_invalid_response: '지금은 제안을 만들 수 없어요.',
  assist_request_invalid: '이 트리로는 제안을 만들 수 없어요.',
  assist_timeout: '제안이 오래 걸려요. 잠시 뒤 다시 시도해 주세요.'
});

// 지도에서는 본인 문서와 현재 공개 사본을 대조한다. 숨김·비공개가 섞였으면 묶음도 쓰지 않는다.
async function publicMapReview(tree, map, viewer, readMapTree) {
  const id = map?.share_id;
  const denied = () => new ApiError(404, 'tree_not_found', '공개 상태인 내 지도를 확인해 주세요.');
  if (!readMapTree || typeof id !== 'string' || !/^[\w-]{20,64}$/.test(id) ||
      typeof map.check_only !== 'boolean' || Object.keys(map).length !== 2 || privateCard(tree) ||
      !tree.moments?.length || tree.moments.some(privateCard)) throw denied();
  const { share, tree: view } = await readMapTree(id, viewer) || {};
  if (share?.subjectId !== viewer || share.treeId !== tree.id || share.shareId !== id ||
      view?.id !== id || privateCard(view) || view.moments?.length !== tree.moments.length) throw denied();
  const ids = new Set(tree.moments.map(m => m.id));
  if (view.moments.some(m => privateCard(m) || !ids.delete(m.id)) || ids.size) throw denied();
  return { ...view, id: tree.id };
}

export function createAssistJsonHandler({
  unlimited, tierSupport = createUserTierSupport(),
  authenticate, productId, assistUrl = '', assistKey = '', enabled = false, loadTrees, userHashSecret = '',
  // #2502: 말로 찾기는 별도 스위치(LT_ASSIST_FIND_ENABLED)가 켜졌을 때만 열린다. 기본 꺼짐.
  findEnabled = false, findTimeoutMs = FIND_LANE_BUDGET_MS, oembedClient = null,
  // #2903: 일반 검색(YouTube Data searchVideos)을 말로 찾기에 함께 쓴다. 없으면 예전처럼 창구 답만 받는다.
  // findTotalBudgetMs 이 답 전체의 상한, findSearchBudgetMs 는 검색만 기다리는 상한, findLaneGraceMs 는 검색 결과가 있을 때 창구를 더 기다리는 시간.
  youtubeClient = null, findTotalBudgetMs = FIND_TOTAL_BUDGET_MS, findSearchBudgetMs = FIND_SEARCH_BUDGET_MS, findLaneGraceMs = FIND_LANE_GRACE_MS,
  // #2521 2단계 A: 분류 점검은 별도 스위치(LT_ASSIST_REVIEW_ENABLED)가 켜졌을 때만 열린다. 기본 꺼짐.
  reviewEnabled = false, readMapTree = null,
  // #2709: 네 JSON 모드를 일반 창구(POST /v1/tasks/generic)로 보내는 스위치(LT_ASSIST_JSON_GENERIC_ENABLED) — 기본 꺼짐이며
  // 꺼져 있으면 지금 B14 전용 모드 경로가 그대로 돈다. reasoning_effort·first_content_ms 는 러브트리가 정해 보낸다.
  genericEnabled = false, genericUrl = '', genericKey = '', genericReasoningEffort = '', genericFirstContentMs = '',
  genericTimeoutMs = ASSIST_GENERIC_TIMEOUT_MS,
  fetchImpl = (...args) => fetch(...args), timeoutMs = JSON_LANE_BUDGET_MS, rateLimiter = null, onUsage = null,
  log = (record) => console.warn('[lovetree-assist-json]', JSON.stringify(record)), now = () => Date.now()
} = {}) {
  // #2709: 일반 창구로 갈 때는 일반 창구 주소·키만 있으면 되고, B14 전용 창구 설정은 필요 없다(선례 #2745·#2760·#2764와 같다).
  const genericUsable = () => genericEnabled === true && Boolean(genericUrl) && Boolean(genericKey);
  const b14Usable = () => enabled === true && Boolean(assistUrl) && Boolean(assistKey);
  const isEnabled = () => b14Usable() || genericUsable();
  const isFindEnabled = () => findEnabled === true && isEnabled();
  const isReviewEnabled = () => reviewEnabled === true && isEnabled();

  const resolvedOembed = oembedClient ?? createYoutubeOembedClient();
  const emit = (metric) => { try { onUsage?.(metric); } catch { /* 무시 */ } };
  const reply = (status, body) => ({ status, body, headers: NO_STORE });

  // #2709: 요청 만드는 일은 지금 그대로 두고 창구만 고른다 — 스위치가 켜져 있으면 일반 창구, 아니면 지금 B14 전용 모드 경로.
  const genericFailure = (result) => {
    if (result.kind === 'timeout') return new LaneError('assist_timeout', 504, [], 'timeout');
    if (result.kind === 'invalid_request') return new LaneError('assist_request_invalid', 502, result.fields || [], 'upstream_400');
    if (result.kind === 'invalid_response') return new LaneError('assist_invalid_response', 502, [], 'shape');
    return new LaneError('assist_unreachable', 502, [], result.reason || 'unreachable');
  };
  const genericRequest = (genericLane, payload) => requestGenericAssistJson({
    lane: genericLane, url: genericUrl, key: genericKey, payload, fetchImpl,
    timeoutMs: genericTimeoutMs, reasoningEffort: genericReasoningEffort, firstContentMs: genericFirstContentMs, tierSupport
  });
  // 일반 창구 실패를 옛 길로 되돌릴지: 5xx·연결 실패·시간 초과만. 4xx·한도·모양 오류·요청 오류는 되돌리지 않는다.
  const genericFallbackDecision = (result) => {
    if (!result || result.kind === 'ok') return { fallback: false };
    if (result.kind === 'timeout') return { fallback: true, reason: 'timeout' };
    if (result.kind !== 'unavailable') return { fallback: false, reason: result.kind };
    const reason = result.reason || 'unavailable';
    if (reason === 'unreachable') return { fallback: true, reason: 'unreachable' };
    const match = /^upstream_(\d{3})$/.exec(reason);
    if (match) {
      const status = Number(match[1]);
      return { fallback: status >= 500 && status <= 599, reason: `http_${status}` };
    }
    return { fallback: false, reason };
  };
  // tree_tidy·intro·tree_review: callJsonLane 과 같은 답 모양과 같은 실패 코드를 쓴다.
  const callModeLane = async (modeLane, payload) => {
    if (!genericUsable()) return callJsonLane({ url: assistUrl, key: assistKey, body: payload, fetchImpl, timeoutMs, tierSupport });
    const settled = await runWithGenericFallback({
      feature: 'assist_json',
      generic: () => genericRequest(modeLane, payload),
      fallback: async () => ({ kind: 'ok', answer: await callJsonLane({ url: assistUrl, key: assistKey, body: payload, fetchImpl, timeoutMs, tierSupport }) }),
      fallbackAvailable: b14Usable(),
      classify: ({ value }) => genericFallbackDecision(value)
    });
    if (settled.kind === 'ok') return settled.answer;
    // 한도는 부르는 쪽의 limited 처리(200·status limited)로 그대로 전달한다.
    if (settled.kind === 'limited') return { status: 'limited' };
    throw genericFailure(settled);
  };
  // find: callFindLane 과 같은 오류 코드(400 find_invalid_request·503 find_unavailable)를 쓴다.
  const callFindMode = async (payload) => {
    if (!genericUsable()) return callFindLane({ url: assistUrl, key: assistKey, body: payload, fetchImpl, timeoutMs: findTimeoutMs, tierSupport });
    const settled = await runWithGenericFallback({
      feature: 'assist_json',
      generic: async () => {
        const result = await genericRequest('find', payload);
        return result.kind === 'ok'
          ? { kind: 'ok', answer: { results: result.answer.results, partial: result.answer.partial === true } }
          : result;
      },
      fallback: async () => {
        const answer = await callFindLane({ url: assistUrl, key: assistKey, body: payload, fetchImpl, timeoutMs: findTimeoutMs, tierSupport });
        return { kind: 'ok', answer: { results: answer.results, partial: answer.partial === true } };
      },
      fallbackAvailable: b14Usable(),
      classify: ({ value }) => genericFallbackDecision(value)
    });
    if (settled.kind === 'ok') return settled.answer;
    if (settled.kind === 'invalid_request') throw new LaneError('find_invalid_request', 400);
    throw new LaneError('find_unavailable', 503);
  };

  return async function request(req) {
    const path = String(req?.path ?? '');
    const lane = path === FIND_PATH ? 'find' : path === REVIEW_PATH ? 'tree_review' : path === IMPORT_PATH ? 'import_sort' : path === TIDY_PATH ? 'tree_tidy' : path === INTRO_PATH ? 'intro' : '';
    try {
      if (!lane) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
      if ((req?.method ?? 'GET') !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const principal = parsePrincipal(await authenticate(req ?? {}), productId);
      if (!isEnabled() && lane !== 'find' && lane !== 'tree_review') return reply(503, { error: { code: 'assist_off', message: 'AI 도우미는 지금 켜져 있지 않아요.' } });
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
          if (error instanceof LaneError) { log({ lane, result: error.code, reason: error.reason || 'unreachable' }); return reply(error.httpStatus, { status: 'unavailable' }); }
          throw error;
        }
      }
      if (lane === 'find') {
        if (!isFindEnabled()) { log({ lane: 'find', result: 'find_unavailable', reason: 'off' }); return reply(503, { error: { code: 'find_unavailable', message: '지금은 말로 찾을 수 없어요. 주소를 붙여 넣어 주세요.' } }); }
        const query = clip(body?.query, FIND_QUERY_MAX);
        const locale = body?.locale === 'en' || body?.locale === 'ja' ? body.locale : 'ko';
        const findTreeId = typeof body?.tree_id === 'string' ? body.tree_id : '';
        const findMomentId = typeof body?.moment_id === 'string' ? body.moment_id : '';
        if ((findTreeId && !ID_RE.test(findTreeId)) || (findMomentId && !ID_RE.test(findMomentId))) throw new ApiError(400, 'find_invalid_request', '찾을 내용을 확인해 주세요.');
        await rateLimiter?.rate(assistPanelRateKey(productId, principal.subjectId), FIND_RATE_PER_MINUTE);
        // 문맥은 서버가 본인 문서에서 고른다 — 브라우저가 보낸 순간 정보는 받지 않는다(다른 사람 자료 방지).
        const trees = await loadTrees({ productId, subjectId: principal.subjectId });
        const treeList = Array.isArray(trees) ? trees : [];
        let tree = null;
        let moment = null;
        if (findTreeId) {
          tree = treeList.find((item) => item?.id === findTreeId) || null;
          if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
        }
        if (findMomentId) {
          for (const host of tree ? [tree] : treeList) {
            const found = validMoments(host).find((item) => String(item.id) === findMomentId);
            if (found) { moment = found; tree = host; break; }
          }
          if (!moment) throw new ApiError(404, 'moment_not_found', '순간을 찾을 수 없어요.');
        }
        if (!query && !tree && !moment) throw new ApiError(400, 'find_invalid_request', '찾을 문장이나 트리가 필요해요.');
        // #2368 2단계: 브라우저가 보낸 제외(이 순간의 영상 + 1단계 '같은 노래 다른 무대' 카드)를 내가 이미 담은 영상과 합친다.
        const excludeVideoIds = mergeExcludeVideoIds(clientExcludeVideoIds(body?.exclude_video_ids), collectExcludeVideoIds(treeList));
        const started = now();
        const clarifyExample = findClarifyExample(treeList, locale);
        const replyClarify = (reason) => {
          log({ lane: 'find', result: 'clarify', reason, ms: now() - started });
          return reply(200, { status: 'clarify', clarify: true, items: [], partial: false, dropped: 0, example: clarifyExample.example, exampleArtist: clarifyExample.artist });
        };
        // #2936: '그때 그 무대'처럼 가수·곡 단서가 없는 요청은 검색하지 않고 더 자세히 알려 달라고 안내한다.
        // 순간 문맥(다른 무대 찾기)만으로 찾는 요청은 문맥 제목을 쓰므로 그대로 둔다.
        if (query && !moment && !findHasSpecificClue(query)) return replyClarify('no_clue');
        const payload = buildFindRequest({ subjectId: principal.subjectId, query, locale, tree, moment, excludeVideoIds, userHashSecret });
        // #2528: import_sort·캡처 상담과 같은 등급 싣기 — 없으면 창구가 free로 보고 하루 20번에 거른다.
        if (unlimited && tierSupport.shouldSend()) {
          try { payload.user_tier = await unlimited.userTier(principal.subjectId); } catch { payload.user_tier = 'free'; }
        }
        const metrics = JSON_LANE_METRICS.find;
        const searchClient = youtubeClient && typeof youtubeClient.searchVideos === 'function' ? youtubeClient : null;
        if (!searchClient) {
          // 예전 길(일반 검색 클라이언트가 없을 때): 창구 답만 받아 확인·제외한다 — 기존 계약 그대로.
          let answer;
          try {
            answer = await callFindMode(payload);
          } catch (error) {
            const code = error instanceof LaneError ? error.code : 'find_unavailable';
            log({ lane, result: code, ms: now() - started });
            emit(metrics.failed);
            if (error instanceof LaneError) return reply(error.httpStatus, { error: { code, message: code === 'find_invalid_request' ? '찾을 내용을 확인해 주세요.' : '지금은 찾을 수 없어요. 주소를 붙여 넣어 주세요.' } });
            throw error;
          }
          const { items, dropped } = await resolveFindItems(answer.results, { excludeVideoIds, oembedClient: resolvedOembed });
          emit(metrics.ok);
          log({ lane, result: 'ok', ms: now() - started, results: items.length, dropped });
          return reply(200, { items, partial: answer.partial, dropped });
        }
        // #2903: 일반 검색과 AI 창구를 함께 돌린다. 검색이 먼저 오면 빠르게 답하고, 창구는 짧게만 더 기다린다.
        // 창구 결과는 제목·채널이 요청 낱말과 맞는 것만 남긴다(엉뚱한 영상·그럴듯한 why 를 거른다).
        const searchQuery = buildFindSearchQuery({ query, tree, moment });
        const lanePromise = callFindMode(payload).then((value) => ({ kind: 'ok', value }), (error) => ({ kind: 'error', error }));
        const searchPromise = searchQuery
          ? Promise.resolve().then(() => searchClient.searchVideos(searchQuery)).then((items) => ({ kind: 'ok', items: Array.isArray(items) ? items : [] }), (error) => ({ kind: 'error', error }))
          : Promise.resolve({ kind: 'ok', items: [] });
        const budget = Math.max(1, Number.isFinite(findTotalBudgetMs) ? findTotalBudgetMs : FIND_TOTAL_BUDGET_MS);
        const searchBudget = Math.max(0, Math.min(Number.isFinite(findSearchBudgetMs) ? findSearchBudgetMs : FIND_SEARCH_BUDGET_MS, budget));
        const grace = Math.max(0, Number.isFinite(findLaneGraceMs) ? findLaneGraceMs : FIND_LANE_GRACE_MS);
        const deadline = started + budget;
        const remaining = () => Math.max(0, deadline - now());

        let searchSettled = false;
        let searchOk = false;
        let searchFailed = false;
        let searchTimedOut = false;
        let searchMs = 0;
        let searchItems = [];
        let searchDropped = 0;
        let searchIrrelevant = 0;
        const takeSearch = (outcome) => {
          searchSettled = true;
          searchTimedOut = false;
          searchMs = now() - started;
          if (outcome && outcome.kind === 'ok') {
            searchOk = true;
            const mapped = mapSearchFindResults(outcome.items, { excludeVideoIds, query });
            searchItems = mapped.items;
            searchDropped = mapped.dropped;
            searchIrrelevant = mapped.irrelevant || 0;
          } else {
            searchFailed = true;
          }
        };
        let laneSettled = false;
        let laneTimedOut = false;
        let laneAnswer = null;
        let laneError = null;
        const takeLane = (outcome) => {
          laneSettled = true;
          if (!outcome) return;
          if (outcome.kind === 'ok') laneAnswer = outcome.value;
          else laneError = outcome.error;
        };
        const waitLane = async (ms) => {
          if (laneSettled) return;
          const outcome = await settleWithin(lanePromise, Math.max(0, ms));
          if (outcome && outcome.timedOut) laneTimedOut = true;
          else takeLane(outcome?.value);
        };

        const initial = await settleWithin(searchPromise, Math.min(searchBudget, remaining()));
        if (initial && initial.timedOut) searchTimedOut = true;
        else takeSearch(initial?.value);
        if (searchItems.length) {
          // 검색 결과가 이미 있으면 창구는 짧게만 더 기다린다.
          await waitLane(Math.min(grace, remaining()));
        } else if (searchSettled) {
          await waitLane(remaining());
        } else {
          // #2923: 일반 검색이 searchBudget 안에 끝나지 않았을 때 검색을 버리지 않는다.
          // 창구와 검색 가운데 먼저 답하는 쪽을 전체 상한 안에서 기다린다.
          const raced = await settleWithin(Promise.race([
            searchPromise.then((outcome) => ({ via: 'search', outcome })),
            lanePromise.then((outcome) => ({ via: 'lane', outcome }))
          ]), remaining());
          if (!raced || raced.timedOut) {
            searchTimedOut = true;
            laneTimedOut = !laneSettled;
          } else if (raced.value.via === 'search') {
            takeSearch(raced.value.outcome);
            if (!searchItems.length) await waitLane(remaining());
          } else {
            takeLane(raced.value.outcome);
          }
        }
        let laneItems = [];
        let laneDropped = 0;
        let laneUsed = false;
        if (laneAnswer) {
          laneUsed = true;
          const resolved = await resolveFindItems(laneAnswer.results, { excludeVideoIds, oembedClient: resolvedOembed });
          laneDropped += resolved.dropped;
          const seen = new Set(searchItems.map((item) => item.videoId));
          for (const item of resolved.items) {
            if (seen.has(item.videoId) || !isRelevantFindItem(query, item, { strict: true })) { laneDropped += 1; continue; }
            seen.add(item.videoId);
            laneItems.push(item);
            if (laneItems.length >= FIND_MAX_RESULTS) break;
          }
        }
        // #2923: 창구가 빈 결과·안 맞는 결과만 냈고 검색이 아직 오는 중이면, 남은 상한까지 일반 검색을 기다린다.
        if (!searchSettled && !searchItems.length && !laneItems.length) {
          const late = await settleWithin(searchPromise, remaining());
          if (late && late.timedOut) searchTimedOut = true;
          else takeSearch(late?.value);
        }
        if (laneItems.length && searchItems.length) {
          const laneIds = new Set(laneItems.map((item) => item.videoId));
          const filtered = searchItems.filter((item) => !laneIds.has(item.videoId));
          searchDropped += searchItems.length - filtered.length;
          searchItems = filtered;
        }
        // #2957: 무대·직캠을 찾는 요청이면 쇼츠·짧은 클립을 뒤로 — 앞의 결과가 긴 무대·직캠이 되게 한다.
        const merged = orderFindItemsForQuery([...laneItems, ...searchItems], query).slice(0, FIND_MAX_RESULTS);
        let dropped = searchDropped + laneDropped;
        if (merged.length === 0 && !searchOk) {
          // 검색도 창구도 쓸 만한 결과를 내지 못했다 — 예전과 같은 오류(400·503)로 알린다.
          const error = laneError || new LaneError('find_unavailable', 503);
          const code = error instanceof LaneError ? error.code : 'find_unavailable';
          log({ lane, result: code, ms: now() - started, search: searchTimedOut ? 'timeout' : 'failed', lane: laneTimedOut ? 'timeout' : 'failed' });
          emit(metrics.failed);
          if (error instanceof LaneError) return reply(error.httpStatus, { error: { code, message: code === 'find_invalid_request' ? '찾을 내용을 확인해 주세요.' : '지금은 찾을 수 없어요. 주소를 붙여 넣어 주세요.' } });
          throw error;
        }
        // #2936: 검색 결과가 요청 낱말과 거의 안 맞으면(거르기에서 모두 빠졌거나 한 낱말만 맞으면) 결과 대신 더 자세히 묻는다.
        const queryTokens = query ? findQueryTokens(query) : [];
        const specificTokens = query ? findSpecificTokens(query) : [];
        const strongNeed = Math.min(2, (specificTokens.length ? specificTokens : queryTokens).length);
        // #2946: 일반 낱말(라이브·무대)만 맞춘 결과가 아니라 특정 단서(가수·곡)를 하나 이상 맞춘 결과만 남긴다.
        const strongItems = queryTokens.length
          ? merged.filter((item) => findRelevanceScore(query, item) >= strongNeed && (!specificTokens.length || findSpecificMatchScore(query, item) >= 1))
          : merged;
        if (query && searchOk && strongItems.length === 0 && (searchIrrelevant > 0 || merged.length > 0)) return replyClarify('weak_results');
        dropped += merged.length - strongItems.length;
        const partial = (laneUsed && laneAnswer.partial === true) || ((!laneUsed || laneItems.length === 0) && strongItems.length > 0 && strongItems.length < FIND_MAX_RESULTS);
        emit(metrics.ok);
        log({ lane, result: 'ok', ms: now() - started, results: strongItems.length, dropped, search: searchOk ? { ms: searchMs, results: searchItems.length } : (searchTimedOut ? 'timeout' : (searchFailed ? 'failed' : 'pending')), lane: laneUsed ? 'used' : 'skipped' });
        return reply(200, { items: strongItems, partial, dropped });
      }
      // #2521 2단계 A: 스위치가 꺼져 있으면 트리도 읽지 않고 창구도 부르지 않는다(말로 찾기와 같은 방식).
      if (lane === 'tree_review' && !isReviewEnabled()) return reply(503, { error: { code: 'review_off', message: '지금은 분류 점검을 쓸 수 없어요.' } });
      const treeId = typeof body?.tree_id === 'string' ? body.tree_id : '';
      if (!ID_RE.test(treeId)) throw new ApiError(400, 'tree_id_invalid', '트리를 확인해 주세요.');
      const mapReview = lane === 'tree_review' && Object.hasOwn(body, 'map');
      const mapCheckOnly = mapReview && body.map?.check_only === true;
      if (mapCheckOnly) {
        await rateRequest(rateLimiter, {
          productId, scope: 'assist-map-check', subjectId: principal.subjectId, ...REQUEST_RATE_LIMITS.visitRead
        });
      } else if (rateLimiter) {
        await rateLimiter.rate(assistPanelRateKey(productId, principal.subjectId), JSON_LANE_RATE_PER_MINUTE);
      }
      // 순간 목록은 서버가 본인 문서에서 고른다. 다른 사람의 트리 번호를 보내도 본인 문서에 없으므로 찾지 못한다.
      const trees = await loadTrees({ productId, subjectId: principal.subjectId });
      let tree = (Array.isArray(trees) ? trees : []).find((item) => item?.id === treeId);
      if (!tree) throw new ApiError(404, 'tree_not_found', '트리를 찾을 수 없어요.');
      if (mapReview) {
        tree = await publicMapReview(tree, body.map, principal.subjectId, readMapTree);
        if (mapCheckOnly) return reply(200, { status: 'ok', map_ready: true });
      }
      const built = lane === 'tree_tidy'
        ? buildTidyRequest({ subjectId: principal.subjectId, tree, trees, userHashSecret })
        : lane === 'tree_review'
          ? buildReviewRequest({ subjectId: principal.subjectId, tree, locale: body?.locale, userHashSecret })
          : buildIntroRequest({ subjectId: principal.subjectId, tree, userHashSecret });
      // 보낼 순간이 없으면 창구를 부르지 않는다(횟수도 쓰지 않는다).
      if (!built) return reply(200, { status: 'nothing', ...(lane === 'tree_review' ? { findings: [] } : {}), proposals: [], considered: 0, remaining: 0 });
      // #2528: import_sort와 같은 등급 싣기 — 지금까지는 이 길만 등급을 빼서, 페르소나·Max도 free로 읽혀 하루 20번에 걸렸다.
      if (unlimited && tierSupport.shouldSend()) {
        try { built.body.user_tier = await unlimited.userTier(principal.subjectId); } catch { built.body.user_tier = 'free'; }
      }
      const metrics = JSON_LANE_METRICS[lane];
      const started = now();
      let answer;
      try {
        answer = await callModeLane(lane, built.body);
      } catch (error) {
        const code = error instanceof LaneError ? error.code : 'assist_unreachable';
        const reason = error instanceof LaneError && error.reason ? error.reason : 'unreachable';
        log(lane === 'tree_review'
          ? { lane, result: code, reason, dropped: 0, drop_reasons: {} }
          : { lane, result: code, reason, ms: now() - started, moments: built.considered, ...(lane === 'tree_tidy' ? { dropped: {} } : {}), ...(error?.fields?.length ? { invalid: error.fields } : {}) });
        emit(metrics.failed);
        if (error instanceof LaneError) return reply(error.httpStatus, { error: { code, message: FAILURE_MESSAGES[code] || FAILURE_MESSAGES.assist_unreachable } });
        throw error;
      }
      if (answer.status === 'limited') { emit(metrics.limited); log(lane === 'tree_review' ? { lane, result: 'limited', reason: 'upstream_limited', dropped: 0, drop_reasons: {} } : { lane, result: 'limited', ms: now() - started, ...(lane === 'tree_tidy' ? { dropped: {} } : {}) }); return reply(200, { status: 'limited', ...(lane === 'tree_review' ? { findings: [] } : {}), proposals: [] }); }
      if (lane === 'tree_review') {
        const normalized = normalizeReviewAnswer(answer, built);
        if (answer.status === 'unavailable') {
          emit(metrics.unavailable); log({ lane, result: 'unavailable', reason: 'upstream_unavailable', dropped: normalized.dropped, drop_reasons: normalized.droppedByReason }); return reply(200, { status: 'unavailable', findings: [], proposals: [] });
        }
        if (!normalized.findings.length && !normalized.proposals.length) {
          // 전부 버려졌거나 창구가 빈 답을 줬으면 실패가 아니라 빈 결과로 알린다(화면: 고칠 곳을 찾지 못했어요).
          // 두 칸 모두 배열이 아니면 모양이 깨진 답으로 보고 종전대로 unavailable/shape을 쓴다.
          if (!Array.isArray(answer.findings) && !Array.isArray(answer.proposals)) {
            emit(metrics.unavailable); log({ lane, result: 'unavailable', reason: 'shape', dropped: normalized.dropped, drop_reasons: normalized.droppedByReason }); return reply(200, { status: 'unavailable', findings: [], proposals: [] });
          }
          emit(metrics.unavailable); log({ lane, result: 'unavailable', reason: 'empty', dropped: normalized.dropped, drop_reasons: normalized.droppedByReason }); return reply(200, { status: 'nothing', findings: [], proposals: [], considered: built.considered, remaining: built.remaining ?? 0 });
        }
        const status = answer.status === 'partial' || normalized.trimmed ? 'partial' : 'ok';
        emit(metrics.ok);
        log({ lane, result: status, reason: normalized.trimmed ? 'filtered' : answer.status === 'partial' ? 'upstream_partial' : 'ok', dropped: normalized.dropped, drop_reasons: normalized.droppedByReason });
        return reply(200, { status, findings: normalized.findings, proposals: normalized.proposals, considered: built.considered, remaining: built.remaining ?? 0 });
      }
      const normalized = lane === 'tree_tidy' ? normalizeTidyAnswer(answer, built) : normalizeIntroAnswer(answer, built);
      if (answer.status === 'unavailable' || !normalized.proposals.length) {
        // reason(#2646): 창구가 unavailable로 답했는지(upstream_unavailable), 제안 칸 모양이 아닌지(shape), 검사 뒤 제안이 0개인지(empty)를 가른다.
        const reason = answer.status === 'unavailable' ? 'upstream_unavailable' : !Array.isArray(lane === 'tree_tidy' ? answer.tag_proposals : answer.blurb_proposals) ? 'shape' : 'empty';
        // #2983: tree_tidy 는 정상 답(배열)인데 검사 뒤 붙일 태그가 하나도 없으면 실패가 아니라 정리할 곳 없음(nothing)으로 알린다.
        //        창구 실패(unavailable)·모양 깨짐(shape)은 지금처럼 unavailable 로 남긴다. 기록·장부는 tree_review 빈 결과와 같다.
        if (lane === 'tree_tidy' && reason === 'empty') {
          emit(metrics.unavailable); log({ lane, result: 'unavailable', reason, ms: now() - started, moments: built.considered, dropped: normalized.droppedByReason });
          return reply(200, { status: 'nothing', proposals: [], considered: built.considered, remaining: built.remaining ?? 0 });
        }
        // #2646: 버린 이유별 개수는 개수만 남긴다(태그 원문·순간 id 값 없음). tree_review의 dropped와 같은 자리다.
        emit(metrics.unavailable); log({ lane, result: 'unavailable', reason, ms: now() - started, moments: built.considered, ...(lane === 'tree_tidy' ? { dropped: normalized.droppedByReason } : {}) }); return reply(200, { status: 'unavailable', proposals: [] });
      }
      const status = answer.status === 'partial' || normalized.trimmed ? 'partial' : 'ok';
      emit(metrics.ok);
      log({ lane, result: status, ms: now() - started, moments: built.considered, proposals: normalized.proposals.length, ...(lane === 'tree_tidy' ? { dropped: normalized.droppedByReason } : {}) });
      return reply(200, {
        status, proposals: normalized.proposals, considered: built.considered, remaining: built.remaining ?? 0,
        ...(lane === 'intro' ? { kinds: built.kinds } : {})
      });
    } catch (error) {
      if (error instanceof ApiError) { if (lane === 'find') log({ lane: 'find', result: error.code }); return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: NO_STORE }; }
      if (lane === 'tree_review') log({ lane, result: 'assist_unreachable', reason: 'internal', dropped: 0, drop_reasons: {} });
      else logServerError(error, 'lovetree-assist-json');
      return reply(502, { error: { code: 'assist_unreachable', message: '지금은 제안을 만들 수 없어요.' } });
    }
  };
}
