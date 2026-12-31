// #3021 — 러브트리 5(/v5/) 발견 게시물 '뭐야, 이 사람? / 뭐야, 이거?'(표 lovetree_v5_discoveries)의 규칙과 핸들러.
// · 게시물 하나 = 트리 순간 참조(source='moment') 또는 영상 링크+구간(source='link').
//   칸: 제목·대상 이름(빈칸 가능)·대상 종류(person|ai|study|music|game|etc)·추천 이유·올린 사람(subject_id)·공개 범위(private|link|public)·만든 때.
// · 5번(세계 첫눈): 대상 나라(target_country — ISO 3166-1 alpha-2 소문자 두 글자, 빈칸 가능, 올린 사람이 고르는 선택 입력).
//   이용자 위치로 추측하지 않는다. 반응한 사람의 나라는 본인 공개 동의(lovetree_v5_country_consents)가 있을 때만 저장하고
//   동의가 없으면 빈칸으로 두며 응답에도 싣지 않는다. '반했어'(fell) 시점은 반응 줄의 sec 칸에 남긴다.
//   지도용 공개 집계(GET /api/v5/discoveries/countries)는 공개 게시물만, 나라별 수(빈 나라는 빼고 채워 넣지 않는다).
// · 쓰기(만들기·고치기·지우기·반응)는 로그인+Origin+한도. 고치기·지우기는 올린 사람만(남 403). 기본은 비공개(private).
// · 읽기: 공개('public') 목록만 목록에 나오고 'link' 는 링크(번호)로만 연다. 4.x 공개 규칙 그대로 —
//   공개 아이디가 있는 회원만·차단(양쪽)·그만 보기·제재·시험 계정은 빠진다. 응답에는 공개 아이디(handle)만 싣는다.
// · 반응: 공감('fell' = 나도 빠졌어)·저장('saved') 한 사람 한 번. 수는 실제로 남은 줄만 센다(지어낸 수 금지). 자기 글 반응은 알림 없음.
// · 표가 아직 없는 구간에는 읽기는 빈 목록, 쓰기는 503으로 알린다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { firstSaveError } from './first-save.js';
import { ownerHiddenBy } from './viewer-hides.js';
import { readStoredDocument } from './workspace-service.js';
import { normalizeCountry } from '../public/v41/domain.mjs';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { ROLE_TESTER, ROLE_UNKNOWN, isAiTesterRole } from './admin-roles.js';
import { assertCanWrite, publicSanctionHidden } from './member-sanctions.js';

export const V5_DISCOVERIES_TABLE = 'lovetree_v5_discoveries';
export const V5_DISCOVERY_REACTIONS_TABLE = 'lovetree_v5_discovery_reactions';
export const V5_DISCOVERY_VISIBILITIES = Object.freeze(['private', 'link', 'public']);
export const V5_DISCOVERY_SOURCES = Object.freeze(['moment', 'link']);
export const V5_DISCOVERY_SUBJECT_TYPES = Object.freeze(['person', 'ai', 'study', 'music', 'game', 'etc']);
export const V5_DISCOVERY_REACTIONS = Object.freeze(['fell', 'saved']);
export const V5_DISCOVERY_LIMITS = Object.freeze({
  title: 80, subjectName: 24, reason: 200, list: 30, mine: 100, perAccount: 200,
  startMax: 12 * 60 * 60, endMax: 12 * 60 * 60, bodyBytes: 8 * 1024
});
const DISCOVERY_ID = /^[A-Za-z0-9_-]{16,40}$/;
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MOMENT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

function tidy(value, most) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  return Array.from(kept).slice(0, most).join('');
}
// 유튜브 영상 번호 하나만 받는다(주소든 번호든). 다른 주소는 받지 않는다.
export function youtubeIdOf(value) {
  const text = String(value ?? '').trim();
  if (VIDEO_ID.test(text)) return text;
  const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,20})/.exec(text);
  return m ? m[1] : '';
}

const invalid = (message = '발견을 확인해 주세요.') => new ApiError(400, 'invalid_discovery', message);
// 대상 나라: ISO 3166-1 alpha-2 두 글자(소문자로 맞춰 저장 — 4.x owner_country_code 와 같은 규격). 빈칸은 고르지 않은 것.
export function cleanTargetCountry(value) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw invalid('대상 나라를 확인해 주세요.');
  const raw = value.trim();
  if (!raw) return '';
  const code = normalizeCountry(raw.toLowerCase());
  if (!code) throw invalid('대상 나라는 두 글자 나라 코드예요.');
  return code;
}
function cleanFellSec(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > V5_DISCOVERY_LIMITS.endMax) throw invalid('반했어 시점을 확인해 주세요.');
  return Math.round(n);
}
const unavailable = () => new ApiError(503, 'v5_discoveries_unavailable', '발견을 잠시 저장할 수 없어요.');
const notFound = () => new ApiError(404, 'discovery_not_found', '발견을 찾을 수 없어요.');
const forbidden = () => new ApiError(403, 'discovery_forbidden', '올린 사람만 할 수 있어요.');
const tooMany = () => new ApiError(409, 'too_many_discoveries', '올릴 수 있는 발견 수를 넘었어요.');

export function cleanVisibility(value, fallback = 'private') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || !V5_DISCOVERY_VISIBILITIES.includes(value)) throw invalid('공개 범위를 확인해 주세요.');
  return value;
}
function cleanSubjectType(value) {
  if (value === undefined || value === null || value === '') return 'etc';
  if (typeof value !== 'string' || !V5_DISCOVERY_SUBJECT_TYPES.includes(value)) throw invalid('대상 종류를 확인해 주세요.');
  return value;
}
function cleanSeconds(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > V5_DISCOVERY_LIMITS.endMax) throw invalid(name + ' 구간을 확인해 주세요.');
  return Math.round(n * 100) / 100;
}
// #3043: 표의 구간 칸(start_sec·end_sec)은 정수 초(integer)다. 놀이 화면은 영상 시각을 소수 초로 보내므로(53.7~61.7)
// 저장 전에 시작은 내림·끝은 올림해 구간을 자르지 않고 정수 초로 담는다(53.7~61.7 → 53~62). 정수로 오면 그대로다.
export function wholeSecondsRange(source) {
  const start = Math.max(0, Math.floor(Number(source.start) || 0));
  const end = Math.max(start, Math.ceil(Number(source.end) || 0));
  return { ...source, start, end };
}
// 제목·대상·이유·공개 범위·대상 종류 — 만들기와 고치기가 같은 규칙을 쓴다.
export function cleanDiscoveryFields(body, base = null) {
  if (!isPlainObject(body)) throw invalid();
  const title = tidy(body.title === undefined && base ? base.title : body.title, V5_DISCOVERY_LIMITS.title);
  if (!title) throw invalid('제목을 적어 주세요.');
  const subjectName = tidy(body.subjectName === undefined && base ? base.subjectName : body.subjectName, V5_DISCOVERY_LIMITS.subjectName);
  const reason = tidy(body.reason === undefined && base ? base.reason : body.reason, V5_DISCOVERY_LIMITS.reason);
  const subjectType = cleanSubjectType(body.subjectType === undefined ? (base ? base.subjectType : 'etc') : body.subjectType);
  const visibility = cleanVisibility(body.visibility, base ? base.visibility : 'private');
  const targetCountry = cleanTargetCountry(body.targetCountry === undefined ? (base ? base.targetCountry : '') : body.targetCountry);
  return { title, subjectName, subjectType, reason, visibility, targetCountry };
}

function publicItem(row, { handle, counts, reacted, mine, ai }) {
  return {
    discoveryId: row.discoveryId,
    source: row.source,
    videoId: row.videoId,
    start: row.start,
    end: row.end,
    title: row.title,
    subjectName: row.subjectName,
    subjectType: row.subjectType,
    reason: row.reason,
    visibility: row.visibility,
    targetCountry: row.targetCountry || '',
    owner: { handle: handle || '' },
    ...(ai === true ? { aiTester: true } : {}),
    counts: { fell: counts?.fell || 0, saved: counts?.saved || 0 },
    reacted: { fell: reacted?.fell === true, saved: reacted?.saved === true },
    mine: mine === true,
    createdAt: row.createdAt
  };
}
// 올린 사람만 보는 내 목록 항목 — 트리·순간 참조와 공개 범위를 함께 준다.
function ownItem(row, { counts, reacted }) {
  return {
    ...publicItem(row, { handle: '', counts, reacted, mine: true }),
    treeId: row.treeId || '',
    momentId: row.momentId || ''
  };
}

export function createV5DiscoveryService({
  repo, workspaceRepo = null, communityRepo = null, handleRepo = null, admin = null, productId,
  consentRepo = null, makeId = () => randomBytes(16).toString('base64url'), now = () => new Date()
} = {}) {
  if (!repo) throw new Error('v5 discoveries repo is required');

  // 반응한 사람의 나라 — 본인 공개 동의가 있을 때만 저장한다. 동의 칸이 없으면(저장소 미주입·표 없음) 저장하지 않는다.
  async function countryPublic(subjectId) {
    if (!consentRepo?.countryPublicFor) return false;
    try { return (await consentRepo.countryPublicFor({ productId, subjectId })) === true; } catch { return false; }
  }
  async function ownCountry(subjectId) {
    if (!workspaceRepo?.load) return '';
    try {
      const stored = await workspaceRepo.load({ productId, subjectId });
      return normalizeCountry(readStoredDocument(stored?.doc)?.state?.prefs?.country);
    } catch { return ''; }
  }

  // 차단은 양쪽 다 본다: 내가 막은 사람도, 나를 막은 사람도 목록에서 빠진다.
  async function blockedWith(viewerSubjectId, subjectId) {
    if (!viewerSubjectId || viewerSubjectId === subjectId || !communityRepo?.isBlocked) return false;
    if (await communityRepo.isBlocked({ productId, blockerSubjectId: viewerSubjectId, blockedSubjectId: subjectId })) return true;
    return !!(await communityRepo.isBlocked({ productId, blockerSubjectId: subjectId, blockedSubjectId: viewerSubjectId }));
  }
  const hiddenByViewer = (viewerSubjectId, subjectId, handle) => ownerHiddenBy(communityRepo, { productId, viewerSubjectId, subjectId, handle });
  // #3045: 4.1 둘러보기(listedRole)와 같은 규칙 — 역할을 못 읽으면 '모름'으로 닫고, 시험 계정(tester)·모름만 빼고 AI 고객은 'AI' 표시와 함께 보인다.
  async function roleOf(subjectId) {
    if (!admin?.roleFor) return null;
    let role;
    try { role = await admin.roleFor({ productId, subjectId }, { unknownOnFailure: true }); } catch { role = ROLE_UNKNOWN; }
    return role === undefined ? ROLE_UNKNOWN : role;
  }
  async function handleOf(subjectId) {
    if (!handleRepo?.handlesFor) return '';
    try { return String((await handleRepo.handlesFor({ productId, subjectIds: [subjectId] }))?.get?.(subjectId)?.handle || ''); } catch { return ''; }
  }
  // 공개 읽기 규칙(4.x 둘러보기와 같게): 공개 아이디가 있고, 차단(양쪽)·그만 보기·제재·시험 계정(tester)·역할 모름이 아닌 올린 사람만 보인다.
  // #3045: AI 고객(ai_customer)은 빼지 않고 'AI' 표시 비트(ai)와 함께 보인다(4.1 둘러보기의 AI 명예회원 규칙과 같음).
  async function visibleOwner(subjectId, viewerSubjectId) {
    const handle = await handleOf(subjectId);
    if (!handle) return null;
    if (await blockedWith(viewerSubjectId, subjectId)) return null;
    if (await hiddenByViewer(viewerSubjectId, subjectId, handle)) return null;
    if (await publicSanctionHidden(communityRepo, { productId, subjectId, at: new Date(now()).getTime() })) return null;
    const role = await roleOf(subjectId);
    if (role === ROLE_TESTER || role === ROLE_UNKNOWN) return null;
    return { handle, ai: isAiTesterRole(role) };
  }

  // 한 게시물을 볼 수 있는지: 올린 사람이면 언제든, 남은 public 또는 link(번호를 아는 사람)만 — 그리고 올린 사람이 공개 규칙을 통과해야 한다.
  async function readable(row, viewerSubjectId) {
    if (!row) return null;
    if (viewerSubjectId && viewerSubjectId === row.subjectId) return { owner: true, handle: await handleOf(row.subjectId), ai: false };
    if (row.visibility === 'private') return null;
    const owner = await visibleOwner(row.subjectId, viewerSubjectId);
    return owner ? { owner: false, handle: owner.handle, ai: owner.ai } : null;
  }
  // #3135: 고치기와 삭제는 주인만 한다. 읽을 수 없는 것은 없는 번호와 같은 답을 주고, 읽을 수 있는 남의 것은 403이다.
  async function assertOwner(row, subjectId) {
    if (row && row.subjectId === subjectId) return;
    throw await readable(row, subjectId) ? forbidden() : notFound();
  }

  // 트리 순간 참조를 확인한다 — 내 트리(내 워크스페이스 문서)의 순간이어야 하고, 영상 순간이어야 한다.
  async function resolveMoment(subjectId, treeId, momentId) {
    if (typeof treeId !== 'string' || !TREE_ID.test(treeId)) throw invalid('트리를 확인해 주세요.');
    if (typeof momentId !== 'string' || !MOMENT_ID.test(momentId)) throw invalid('순간을 확인해 주세요.');
    if (!workspaceRepo?.load) throw invalid('순간을 확인할 수 없어요.');
    const stored = await workspaceRepo.load({ productId, subjectId });
    const state = stored ? readStoredDocument(stored.doc)?.state : null;
    const tree = Array.isArray(state?.trees) ? state.trees.find(item => item && item.id === treeId) : null;
    const moment = Array.isArray(tree?.moments) ? tree.moments.find(item => item && item.id === momentId) : null;
    if (!tree || !moment) throw invalid('내 트리의 순간만 올릴 수 있어요.');
    const videoId = youtubeIdOf(moment.url || '');
    if (!videoId) throw invalid('영상 순간만 올릴 수 있어요.');
    const start = Math.max(0, Number(moment.startSeconds) || 0);
    const rawEnd = Number(moment.endSeconds);
    const end = Number.isFinite(rawEnd) && rawEnd >= start && rawEnd <= V5_DISCOVERY_LIMITS.endMax ? rawEnd : start;
    return { source: 'moment', treeId, momentId, videoId, start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 };
  }
  function resolveLink(body) {
    const videoId = youtubeIdOf(body.videoId ?? body.url ?? '');
    if (!videoId) throw invalid('영상 주소나 번호를 확인해 주세요.');
    const start = cleanSeconds(body.start ?? 0, '시작');
    const end = body.end === undefined || body.end === null ? start : cleanSeconds(body.end, '끝');
    if (end < start) throw invalid('구간을 확인해 주세요.');
    return { source: 'link', treeId: '', momentId: '', videoId, start, end };
  }
  async function sourceOf(subjectId, body, base = null) {
    const source = body.source === undefined ? (base ? base.source : 'link') : body.source;
    if (!V5_DISCOVERY_SOURCES.includes(source)) throw invalid('출처를 확인해 주세요.');
    if (source === 'moment') {
      if (base && base.source === 'moment' && body.treeId === undefined && body.momentId === undefined) {
        return { source: 'moment', treeId: base.treeId, momentId: base.momentId, videoId: base.videoId, start: base.start, end: base.end };
      }
      return resolveMoment(subjectId, body.treeId ?? base?.treeId, body.momentId ?? base?.momentId);
    }
    if (base && base.source === 'link' && body.videoId === undefined && body.url === undefined && body.start === undefined && body.end === undefined) {
      return { source: 'link', treeId: '', momentId: '', videoId: base.videoId, start: base.start, end: base.end };
    }
    return resolveLink(body);
  }

  return {
    // 공개 목록: 'public' 만, 4.x 공개 규칙을 통과한 올린 사람의 것만. 최신순.
    // #3021 5번: country(두 글자 나라 코드)를 주면 그 대상 나라의 공개 발견만 고른다(빈칸·틀린 값은 400).
    async listPublic({ viewerSubjectId = null, limit = V5_DISCOVERY_LIMITS.list, country = null } = {}) {
      const take = Math.min(Math.max(1, Number(limit) || V5_DISCOVERY_LIMITS.list), V5_DISCOVERY_LIMITS.list);
      const want = typeof country === 'string' && country.trim() ? cleanTargetCountry(country) : '';
      const pool = await repo.listByVisibility({ productId, visibility: 'public', limit: want ? V5_DISCOVERY_LIMITS.mine * 10 : V5_DISCOVERY_LIMITS.list * 3 });
      const candidates = want ? pool.filter(row => normalizeCountry(row?.targetCountry || '') === want) : pool;
      const visible = [];
      for (const row of candidates) {
        const owner = await visibleOwner(row.subjectId, viewerSubjectId);
        if (owner) visible.push({ row, handle: owner.handle, ai: owner.ai });
        if (visible.length >= take) break;
      }
      const ids = visible.map(item => item.row.discoveryId);
      const counts = await repo.reactionCounts({ productId, discoveryIds: ids });
      const reacted = await repo.reactionState({ productId, discoveryIds: ids, subjectId: viewerSubjectId });
      return {
        discoveries: visible.map(({ row, handle, ai }) => publicItem(row, {
          handle, counts: counts.get(row.discoveryId), reacted: reacted.get(row.discoveryId),
          mine: viewerSubjectId === row.subjectId, ai
        }))
      };
    },
    // 내 목록: 내가 올린 것 전부(비공개 포함). 반응 수·내 반응 상태와 함께.
    async listMine({ subjectId }) {
      let rows = [];
      if (typeof repo.listByOwner === 'function') rows = await repo.listByOwner({ productId, subjectId, limit: V5_DISCOVERY_LIMITS.mine });
      const ids = rows.map(row => row.discoveryId);
      const counts = await repo.reactionCounts({ productId, discoveryIds: ids });
      const reacted = await repo.reactionState({ productId, discoveryIds: ids, subjectId });
      return { discoveries: rows.map(row => ownItem(row, { counts: counts.get(row.discoveryId), reacted: reacted.get(row.discoveryId) })) };
    },
    async readOne({ discoveryId, viewerSubjectId = null }) {
      if (typeof discoveryId !== 'string' || !DISCOVERY_ID.test(discoveryId)) throw notFound();
      const row = await repo.find({ productId, discoveryId });
      const access = await readable(row, viewerSubjectId);
      if (!row || !access) throw notFound();
      const ids = [row.discoveryId];
      const counts = await repo.reactionCounts({ productId, discoveryIds: ids });
      const reacted = await repo.reactionState({ productId, discoveryIds: ids, subjectId: viewerSubjectId });
      const base = access.owner
        ? ownItem(row, { counts: counts.get(row.discoveryId), reacted: reacted.get(row.discoveryId) })
        : publicItem(row, { handle: access.handle, counts: counts.get(row.discoveryId), reacted: reacted.get(row.discoveryId), mine: false, ai: access.ai });
      return { discovery: base };
    },
    async create({ subjectId, body }) {
      const fields = cleanDiscoveryFields(body);
      const source = await sourceOf(subjectId, body);
      const count = typeof repo.countByOwner === 'function' ? await repo.countByOwner({ productId, subjectId }) : 0;
      if (count >= V5_DISCOVERY_LIMITS.perAccount) throw tooMany();
      const discoveryId = makeId();
      if (typeof discoveryId !== 'string' || !DISCOVERY_ID.test(discoveryId)) throw unavailable();
      const saved = await repo.create({ productId, discovery: { discoveryId, subjectId, ...wholeSecondsRange(source), ...fields } });
      if (saved.missing) throw unavailable();
      const row = saved.discovery;
      return { discovery: ownItem(row, { counts: { fell: 0, saved: 0 }, reacted: { fell: false, saved: false } }) };
    },
    async update({ subjectId, discoveryId, body }) {
      if (typeof discoveryId !== 'string' || !DISCOVERY_ID.test(discoveryId)) throw notFound();
      const row = await repo.find({ productId, discoveryId });
      await assertOwner(row, subjectId);
      const fields = cleanDiscoveryFields(body, row);
      // 이미 공개(link·public)된 글은 내용만 보내면 고치는지 본문만으로 알 수 없다 — 공개된 글 고치기는 제재 경계에서 막는다.
      if (row.visibility !== 'private' && fields.visibility !== 'private') {
        await assertCanWrite(communityRepo, { productId, subjectId, at: new Date(now()).getTime() });
      }
      const source = await sourceOf(subjectId, body, row);
      const saved = await repo.update({ productId, discoveryId, patch: { ...wholeSecondsRange(source), ...fields } });
      if (saved.missing) throw unavailable();
      if (!saved.discovery) throw notFound();
      try { communityRepo?.updateDiscoveryNews?.({ productId, discoveryId, title: saved.discovery.title || '', videoId: saved.discovery.videoId || '', source: saved.discovery.source || 'link', treeId: saved.discovery.treeId || '', momentId: saved.discovery.momentId || '' }); } catch {}
      const counts = await repo.reactionCounts({ productId, discoveryIds: [discoveryId] });
      const reacted = await repo.reactionState({ productId, discoveryIds: [discoveryId], subjectId });
      return { discovery: ownItem(saved.discovery, { counts: counts.get(discoveryId), reacted: reacted.get(discoveryId) }) };
    },
    async remove({ subjectId, discoveryId }) {
      if (typeof discoveryId !== 'string' || !DISCOVERY_ID.test(discoveryId)) throw notFound();
      const row = await repo.find({ productId, discoveryId });
      await assertOwner(row, subjectId);
      await repo.remove({ productId, discoveryId });
      try { communityRepo?.removeDiscoveryNews?.({ productId, discoveryId }); } catch {}
      return { removed: true };
    },
    // 반응 넣기·빼기: 한 사람 한 번. 볼 수 있는 게시물에만. 자기 글에도 남길 수 있지만 알림은 없다(서비스 밖 소식 규칙이 actor=owner 를 뺀다).
    // 시점(sec)은 선택 — '반했어' 시점(초)을 반응 줄에 남긴다. 나라는 본인 공개 동의가 있을 때만 저장한다.
    async react({ subjectId, discoveryId, body }) {
      if (typeof discoveryId !== 'string' || !DISCOVERY_ID.test(discoveryId)) throw notFound();
      if (!isPlainObject(body)) throw invalid();
      const kind = body.kind;
      if (typeof kind !== 'string' || !V5_DISCOVERY_REACTIONS.includes(kind)) throw invalid('반응을 확인해 주세요.');
      const on = body.on !== false;
      const sec = on ? cleanFellSec(body.sec) : null;
      const row = await repo.find({ productId, discoveryId });
      const access = await readable(row, subjectId);
      if (!row || !access) throw notFound();
      // 넣기만 다른 반응·댓글과 같이 막는다. 거두기(on 이 거짓)는 그대로 둔다.
      if (on) await assertCanWrite(communityRepo, { productId, subjectId, at: new Date(now()).getTime() });
      let result;
      if (on) {
        const country = kind === 'fell' && await countryPublic(subjectId) ? await ownCountry(subjectId) : '';
        result = await repo.addReaction({ productId, discoveryId, subjectId, kind, sec, country });
      } else {
        result = await repo.removeReaction({ productId, discoveryId, subjectId, kind });
      }
      if (result.missing) throw unavailable();
      // #3021: 반응하면 올린 사람에게 소식 한 줄 — 기존 4.x 내 소식(NEWS_SOURCES·메모리 대응)이 이 기록을 읽는다. 자기 글·같은 사람 한 번은 소식 규칙이 뺀다.
      try {
        if (on && kind === 'fell' && communityRepo?.noteDiscoveryNews) communityRepo.noteDiscoveryNews({ productId, actor: subjectId, owner: row.subjectId, discoveryId, kind, createdAt: new Date(now()).toISOString(), title: row.title || '', videoId: row.videoId || '', source: row.source || 'link', treeId: row.treeId || '', momentId: row.momentId || '' });
        if (!on && communityRepo?.removeDiscoveryNews) communityRepo.removeDiscoveryNews({ productId, actor: subjectId, discoveryId });
      } catch {}
      const ids = [discoveryId];
      const counts = await repo.reactionCounts({ productId, discoveryIds: ids });
      const reacted = await repo.reactionState({ productId, discoveryIds: ids, subjectId });
      return {
        discoveryId,
        counts: { fell: counts.get(discoveryId)?.fell || 0, saved: counts.get(discoveryId)?.saved || 0 },
        reacted: { fell: reacted.get(discoveryId)?.fell === true, saved: reacted.get(discoveryId)?.saved === true },
        sec
      };
    },
    // 지도용 공개 집계(5번 세계 첫눈): 공개 게시물만, 나라별 수. 빈 나라는 빼고 채워 넣지 않는다. 수는 실제 공개 게시물 수.
    async countries({ viewerSubjectId = null } = {}) {
      const rows = typeof repo.countryRows === 'function' ? await repo.countryRows({ productId, limit: 1000 }) : [];
      const ownerOk = new Map();
      const counts = new Map();
      for (const row of rows) {
        const country = normalizeCountry(row?.targetCountry || '');
        if (!country) continue;
        const subjectId = row?.subjectId;
        if (typeof subjectId !== 'string' || !subjectId) continue;
        if (!ownerOk.has(subjectId)) ownerOk.set(subjectId, !!(await visibleOwner(subjectId, viewerSubjectId)));
        if (!ownerOk.get(subjectId)) continue;
        counts.set(country, (counts.get(country) || 0) + 1);
      }
      const countries = [...counts.entries()].map(([code, count]) => ({ code, count }))
        .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));
      return { countries, total: countries.reduce((sum, item) => sum + item.count, 0) };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > V5_DISCOVERY_LIMITS.bodyBytes) throw new ApiError(413, 'discovery_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/discoveries · /api/v5/discoveries/<id> · /api/v5/discoveries/<id>/reactions 만 맡는 핸들러.
export function createV5DiscoveryHandler({
  authenticate, service, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false
}) {
  async function principal(request, required = true) {
    try { return parsePrincipal(await authenticate(request), productId); }
    catch (error) {
      if (!required && error instanceof ApiError && error.status === 401) return null;
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function'
      ? allowedOrigins(origin) === true
      : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  const ipOf = request => trustedClientIp(request, clientIpTrusted);
  const query = (request, name) => String(request?.query?.get?.(name) ?? '').trim();

  async function handle(request) {
    const path = String(request?.path || '');
    const method = String(request?.method || 'GET').toUpperCase();
    if (path !== '/api/v5/discoveries' && !path.startsWith('/api/v5/discoveries/')) return null;

    // 5번 세계 첫눈: 지도용 공개 집계(공개 게시물만, 나라별 수). 'countries' 는 게시물 번호가 아니라 이 길이다.
    if (path === '/api/v5/discoveries/countries') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, false);
      await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryRead });
      // #3060 A-1: 손님에게는 발견 공개 집계(지도)도 주지 않는다 — 빈 집계 200.
      if (!who) return { status: 200, body: { countries: [], total: 0 }, headers: NO_STORE };
      return { status: 200, body: await service.countries({ viewerSubjectId: who.subjectId }), headers: NO_STORE };
    }

    if (path === '/api/v5/discoveries') {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryRead });
        if (query(request, 'scope') === 'mine') {
          if (!who) return { status: 200, body: { discoveries: [] }, headers: NO_STORE };
          return { status: 200, body: await service.listMine({ subjectId: who.subjectId }), headers: NO_STORE };
        }
        // #3060 A-1: 손님에게는 발견 공개 목록을 주지 않는다 — 빈 목록 200.
        if (!who) return { status: 200, body: { discoveries: [] }, headers: NO_STORE };
        const limit = Number(query(request, 'limit')) || undefined;
        const country = query(request, 'country');
        return { status: 200, body: await service.listPublic({ viewerSubjectId: who.subjectId, limit, ...(country ? { country } : {}) }), headers: NO_STORE };
      }
      if (method === 'POST') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryWrite });
        return { status: 201, body: await service.create({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }

    const rest = path.slice('/api/v5/discoveries/'.length).split('/');
    const discoveryId = decodeURIComponent(rest[0] || '');
    if (rest.length === 1) {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryRead });
        return { status: 200, body: await service.readOne({ discoveryId, viewerSubjectId: who?.subjectId ?? null }), headers: NO_STORE };
      }
      if (method === 'PUT' || method === 'PATCH') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryWrite });
        return { status: 200, body: await service.update({ subjectId: who.subjectId, discoveryId, body: jsonBody(request) }), headers: NO_STORE };
      }
      if (method === 'DELETE') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryWrite });
        return { status: 200, body: await service.remove({ subjectId: who.subjectId, discoveryId }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    if (rest.length === 2 && rest[1] === 'reactions') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, true);
      requireOrigin(request);
      await rateRequest(rateLimiter, { productId, scope: 'v5DiscoveryWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5DiscoveryWrite });
      return { status: 200, body: await service.react({ subjectId: who.subjectId, discoveryId, body: jsonBody(request) }), headers: NO_STORE };
    }
    throw notFound();
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (caught) {
      const error = firstSaveError(caught);
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-discovery] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
