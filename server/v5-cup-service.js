// #3021 6번(동생 데이터 변경 목록 v1 — 취향 월드컵 작품) — 러브트리 5(/v5/) 월드컵(표 lovetree_v5_cups)과
// 참여 기록(표 lovetree_v5_cup_plays)의 규칙과 핸들러.
// 값 목록(고정):
//   · 분야(field): all(전체) · person(인물) · music(음악) · work(작품) · game(게임) · learn(배움) · life(생활여행) · etc(기타)
//   · 공개 범위(visibility): private(기본) · link(링크를 아는 사람) · public(목록·공개 읽기)
//   · 후보 종류(kind): moment(내 트리 순간 참조) · link(영상 링크+구간) — 후보는 4개 이상 64개 이하
//   · '러브트리 추천'(recommended): 운영만 켤 수 있다(일반 사용자는 403). 지어낸 수·예시는 넣지 않는다.
//   · 후보 열쇠(key): c1..c64(순서대로 서버가 붙인다) — 참여 기록의 우승(winner)·선택 경로(path)가 이 열쇠를 가리킨다.
// · 쓰기(만들기·고치기·지우기)는 로그인+Origin+한도, 만든 사람만(남 403). 참여 기록은 로그인한 사람 누구나(볼 수 있는 월드컵에만).
// · 읽기: 목록에는 공개('public')만, 'link' 는 번호를 아는 사람이 하나 읽기로 연다. 4.x 공개 규칙 그대로 —
//   공개 아이디가 있는 회원만·차단(양쪽)·그만 보기·제재·시험 계정은 빠진다. 응답에는 공개 아이디(handle)만 싣는다.
//   남에게는 트리·순간 참조를 싣지 않는다(영상·구간만).
// · 참여 수는 실제로 남은 줄만 센다(지어낸 수 금지). 참여해도 월드컵 원본 대진(candidates)은 바뀌지 않는다.
// · 표가 아직 없는 구간에는 읽기는 빈 목록, 쓰기는 503으로 알린다.
import { randomBytes } from 'node:crypto';
import { ApiError } from './errors.js';
import { readStoredDocument } from './workspace-service.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { ROLE_ADMIN, ROLE_TESTER, ROLE_UNKNOWN, isAiTesterRole } from './admin-roles.js';
import { assertCanWrite, publicSanctionHidden } from './member-sanctions.js';
import { youtubeIdOf } from './v5-discovery-service.js';

export const V5_CUPS_TABLE = 'lovetree_v5_cups';
export const V5_CUP_PLAYS_TABLE = 'lovetree_v5_cup_plays';
export const V5_CUP_FIELDS = Object.freeze(['all', 'person', 'music', 'work', 'game', 'learn', 'life', 'etc']);
export const V5_CUP_VISIBILITIES = Object.freeze(['private', 'link', 'public']);
export const V5_CUP_CANDIDATE_KINDS = Object.freeze(['moment', 'link']);
export const V5_CUP_LIMITS = Object.freeze({
  title: 80, topic: 80, name: 80, candidatesMin: 4, candidatesMax: 64,
  list: 30, mine: 100, perAccount: 100, path: 128,
  startMax: 12 * 60 * 60, endMax: 12 * 60 * 60, bodyBytes: 32 * 1024
});
const CUP_ID = /^[A-Za-z0-9_-]{16,40}$/;
const TREE_ID = /^[A-Za-z0-9_-]{1,80}$/;
const MOMENT_ID = /^[A-Za-z0-9_-]{1,120}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;
const CANDIDATE_KEY = /^c[0-9]{1,2}$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]|(?! )\p{Zs}/u;
const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function tidy(value, most) {
  if (typeof value !== 'string') return '';
  const kept = Array.from(value).filter(ch => ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim();
  return Array.from(kept).slice(0, most).join('');
}

const invalid = (message = '월드컵을 확인해 주세요.') => new ApiError(400, 'invalid_cup', message);
const unavailable = () => new ApiError(503, 'v5_cups_unavailable', '월드컵을 잠시 저장할 수 없어요.');
const notFound = () => new ApiError(404, 'cup_not_found', '월드컵을 찾을 수 없어요.');
const forbidden = () => new ApiError(403, 'cup_forbidden', '만든 사람만 할 수 있어요.');
const recommendForbidden = () => new ApiError(403, 'cup_recommend_forbidden', '러브트리 추천은 운영만 켤 수 있어요.');
const tooMany = () => new ApiError(409, 'too_many_cups', '만들 수 있는 월드컵 수를 넘었어요.');

export function cleanCupField(value, fallback = 'all') {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !V5_CUP_FIELDS.includes(value)) throw invalid('분야를 확인해 주세요.');
  return value;
}
export function cleanCupVisibility(value, fallback = 'private') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'string' || !V5_CUP_VISIBILITIES.includes(value)) throw invalid('공개 범위를 확인해 주세요.');
  return value;
}
function cleanSeconds(value, name) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > V5_CUP_LIMITS.endMax) throw invalid(name + ' 구간을 확인해 주세요.');
  return Math.round(n * 100) / 100;
}

export function createV5CupService({
  repo, workspaceRepo = null, communityRepo = null, handleRepo = null, admin = null, productId, oembed = null,
  makeId = () => randomBytes(16).toString('base64url'), now = () => new Date()
} = {}) {
  if (!repo) throw new Error('v5 cups repo is required');

  async function blockedWith(viewerSubjectId, subjectId) {
    if (!viewerSubjectId || viewerSubjectId === subjectId || !communityRepo?.isBlocked) return false;
    if (await communityRepo.isBlocked({ productId, blockerSubjectId: viewerSubjectId, blockedSubjectId: subjectId })) return true;
    return !!(await communityRepo.isBlocked({ productId, blockerSubjectId: subjectId, blockedSubjectId: viewerSubjectId }));
  }
  async function hiddenByViewer(viewerSubjectId, subjectId) {
    if (!viewerSubjectId || !communityRepo?.listViewerHides) return false;
    try {
      const rows = await communityRepo.listViewerHides({ productId, subjectId: viewerSubjectId });
      return (Array.isArray(rows) ? rows : []).some(row => row && row.kind === 'owner' && String(row.itemId || '') === subjectId);
    } catch { return false; }
  }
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
  // 공개 읽기 규칙(4.x 둘러보기와 같게): 공개 아이디가 있고, 차단(양쪽)·그만 보기·제재·시험 계정(tester)·역할 모름이 아닌 만든 사람만 보인다.
  // #3045: AI 고객(ai_customer)은 빼지 않고 'AI' 표시 비트(ai)와 함께 보인다(4.1 둘러보기의 AI 명예회원 규칙과 같음).
  async function visibleOwner(subjectId, viewerSubjectId) {
    const handle = await handleOf(subjectId);
    if (!handle) return null;
    if (await blockedWith(viewerSubjectId, subjectId)) return null;
    if (await hiddenByViewer(viewerSubjectId, subjectId)) return null;
    if (await publicSanctionHidden(communityRepo, { productId, subjectId, at: new Date(now()).getTime() })) return null;
    const role = await roleOf(subjectId);
    if (role === ROLE_TESTER || role === ROLE_UNKNOWN) return null;
    return { handle, ai: isAiTesterRole(role) };
  }
  // 볼 수 있는지: 만든 사람이면 언제든, 남은 public 또는 link(번호를 아는 사람)만 — 만든 사람이 공개 규칙을 통과해야 한다.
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

  // 후보 하나 — 트리 순간 참조(moment) 또는 영상 링크+구간(link). 열쇠는 순서대로 c1..c64.
  async function cleanCandidates(subjectId, raw) {
    if (!Array.isArray(raw)) throw invalid('후보 목록을 확인해 주세요.');
    if (raw.length < V5_CUP_LIMITS.candidatesMin) throw invalid('후보는 4개 이상이어야 해요.');
    if (raw.length > V5_CUP_LIMITS.candidatesMax) throw invalid('후보는 64개까지 넣을 수 있어요.');
    const out = [];
    for (let index = 0; index < raw.length; index += 1) {
      const item = raw[index];
      if (!isPlainObject(item)) throw invalid('후보를 확인해 주세요.');
      const key = 'c' + (index + 1);
      const kind = item.kind === undefined || item.kind === null || item.kind === ''
        ? (item.momentId || item.treeId ? 'moment' : 'link') : item.kind;
      if (typeof kind !== 'string' || !V5_CUP_CANDIDATE_KINDS.includes(kind)) throw invalid('후보 종류를 확인해 주세요.');
      if (kind === 'moment') {
        const treeId = item.treeId, momentId = item.momentId;
        if (typeof treeId !== 'string' || !TREE_ID.test(treeId)) throw invalid('후보 트리를 확인해 주세요.');
        if (typeof momentId !== 'string' || !MOMENT_ID.test(momentId)) throw invalid('후보 순간을 확인해 주세요.');
        const stored = workspaceRepo?.load ? await workspaceRepo.load({ productId, subjectId }) : null;
        let state = null;
        try { state = stored ? readStoredDocument(stored.doc)?.state : null; } catch { state = null; }
        const tree = Array.isArray(state?.trees) ? state.trees.find(one => one && one.id === treeId) : null;
        const moment = Array.isArray(tree?.moments) ? tree.moments.find(one => one && one.id === momentId) : null;
        if (!tree || !moment) throw invalid('내 트리의 순간만 후보로 넣을 수 있어요.');
        const videoId = youtubeIdOf(moment.url || '');
        if (!videoId) throw invalid('영상 순간만 후보로 넣을 수 있어요.');
        const start = Math.max(0, Number(moment.startSeconds) || 0);
        const rawEnd = Number(moment.endSeconds);
        const end = Number.isFinite(rawEnd) && rawEnd >= start && rawEnd <= V5_CUP_LIMITS.endMax ? rawEnd : start;
        // #3045 4): 순간 후보도 보여 줄 이름을 함께 담는다(다른 사람에게는 이름만 가고 트리·순간 참조는 가지 않는다).
        out.push({ key, kind: 'moment', treeId, momentId, videoId, name: tidy(moment.note || moment.title || '', V5_CUP_LIMITS.name), start: Math.round(start * 100) / 100, end: Math.round(end * 100) / 100 });
        continue;
      }
      const videoId = youtubeIdOf(item.videoId ?? item.url ?? '');
      if (!videoId) throw invalid('후보 영상 주소나 번호를 확인해 주세요.');
      const start = cleanSeconds(item.start ?? 0, '시작');
      const end = item.end === undefined || item.end === null ? start : cleanSeconds(item.end, '끝');
      if (end < start) throw invalid('후보 구간을 확인해 주세요.');
      // #3045 4): 이름을 받고(선택), 비면 서버의 기존 YouTube oEmbed로 영상 제목을 채운다. 못 채우면 빈 이름(화면이 '영상 N' 순번으로 보여 준다).
      let name = tidy(item.name ?? item.label ?? '', V5_CUP_LIMITS.name);
      if (!name && typeof oembed?.metadata === 'function') {
        try { name = tidy(String((await oembed.metadata(videoId))?.title || ''), V5_CUP_LIMITS.name); } catch { /* 제목을 못 가져오면 이름을 비워 둔다 */ }
      }
      out.push({ key, kind: 'link', treeId: '', momentId: '', videoId, name, start, end });
    }
    return out;
  }

  // 제목·주제·분야·공개 범위·추천 구분·후보 — 만들기와 고치기가 같은 규칙을 쓴다.
  async function cleanCupFields(subjectId, body, base = null) {
    if (!isPlainObject(body)) throw invalid();
    const title = tidy(body.title === undefined && base ? base.title : body.title, V5_CUP_LIMITS.title);
    if (!title) throw invalid('제목을 적어 주세요.');
    const topic = tidy(body.topic === undefined && base ? base.topic : body.topic, V5_CUP_LIMITS.topic);
    const field = cleanCupField(body.field === undefined ? (base ? base.field : 'all') : body.field);
    const visibility = cleanCupVisibility(body.visibility, base ? base.visibility : 'private');
    let recommended = base ? base.recommended === true : false;
    if (has(body, 'recommended')) {
      if (typeof body.recommended !== 'boolean') throw invalid('추천 구분 값을 확인해 주세요.');
      if (body.recommended === true && (await roleOf(subjectId)) !== ROLE_ADMIN) throw recommendForbidden();
      recommended = body.recommended;
    }
    // 후보를 안 보내면 이미 저장된 대진을 그대로 둔다(트리를 나중에 지워도 제목·공개 범위는 고칠 수 있게).
    const candidates = body.candidates === undefined && base && Array.isArray(base.candidates)
      ? base.candidates.map(c => ownCandidate(c))
      : await cleanCandidates(subjectId, body.candidates);
    return { title, topic, field, visibility, recommended, candidates };
  }

  // 남에게는 영상·구간만 싣는다(트리·순간 참조 없음). 만든 사람에게는 참조까지.
  const publicCandidate = c => ({ key: c.key, videoId: c.videoId, name: c.name || '', start: c.start, end: c.end });
  const ownCandidate = c => ({ key: c.key, kind: c.kind || 'link', treeId: c.treeId || '', momentId: c.momentId || '', videoId: c.videoId, name: c.name || '', start: c.start, end: c.end });
  function publicItem(row, { handle, plays, mine, ai }) {
    return {
      cupId: row.cupId, title: row.title, topic: row.topic || '', field: row.field || 'all',
      candidates: (row.candidates || []).map(publicCandidate), visibility: row.visibility, recommended: row.recommended === true,
      owner: { handle: handle || '' }, ...(ai === true ? { aiTester: true } : {}), counts: { plays: plays || 0 }, mine: mine === true, createdAt: row.createdAt
    };
  }
  function ownItem(row, { plays }) {
    return {
      cupId: row.cupId, title: row.title, topic: row.topic || '', field: row.field || 'all',
      candidates: (row.candidates || []).map(ownCandidate), visibility: row.visibility, recommended: row.recommended === true,
      owner: { handle: '' }, counts: { plays: plays || 0 }, mine: true, createdAt: row.createdAt
    };
  }

  return {
    async listPublic({ viewerSubjectId = null, limit = V5_CUP_LIMITS.list, field = null, recommendedOnly = false } = {}) {
      const take = Math.min(Math.max(1, Number(limit) || V5_CUP_LIMITS.list), V5_CUP_LIMITS.list);
      // #3021 6번: 분야별 목록 — field 를 주면 그 분야 월드컵만 고른다(값 목록 밖은 400).
      const wanted = field === null || field === undefined || field === '' ? null : cleanCupField(field);
      const candidates = await repo.listByVisibility({ productId, visibility: 'public', limit: V5_CUP_LIMITS.list * 3 });
      const visible = [];
      for (const row of candidates) {
        if (wanted && row.field !== wanted) continue;
        // #3060 A-1: 손님에게는 '러브트리 추천'(운영 예시)만 보인다.
        if (recommendedOnly && row.recommended !== true) continue;
        const owner = await visibleOwner(row.subjectId, viewerSubjectId);
        if (owner) visible.push({ row, handle: owner.handle, ai: owner.ai });
        if (visible.length >= take) break;
      }
      const ids = visible.map(item => item.row.cupId);
      const plays = await repo.playCounts({ productId, cupIds: ids });
      return {
        cups: visible.map(({ row, handle, ai }) => publicItem(row, {
          handle, plays: plays.get(row.cupId) || 0, mine: viewerSubjectId === row.subjectId, ai
        }))
      };
    },
    async listMine({ subjectId }) {
      let rows = [];
      if (typeof repo.listByOwner === 'function') rows = await repo.listByOwner({ productId, subjectId, limit: V5_CUP_LIMITS.mine });
      const ids = rows.map(row => row.cupId);
      const plays = await repo.playCounts({ productId, cupIds: ids });
      return { cups: rows.map(row => ownItem(row, { plays: plays.get(row.cupId) || 0 })) };
    },
    async readOne({ cupId, viewerSubjectId = null }) {
      if (typeof cupId !== 'string' || !CUP_ID.test(cupId)) throw notFound();
      const row = await repo.find({ productId, cupId });
      const access = await readable(row, viewerSubjectId);
      if (!row || !access) throw notFound();
      const plays = await repo.playCounts({ productId, cupIds: [cupId] });
      const cup = access.owner
        ? ownItem(row, { plays: plays.get(cupId) || 0 })
        : publicItem(row, { handle: access.handle, plays: plays.get(cupId) || 0, mine: false, ai: access.ai });
      return { cup };
    },
    async create({ subjectId, body }) {
      const fields = await cleanCupFields(subjectId, body);
      const count = typeof repo.countByOwner === 'function' ? await repo.countByOwner({ productId, subjectId }) : 0;
      if (count >= V5_CUP_LIMITS.perAccount) throw tooMany();
      const cupId = makeId();
      if (typeof cupId !== 'string' || !CUP_ID.test(cupId)) throw unavailable();
      const saved = await repo.create({ productId, cup: { cupId, subjectId, ...fields } });
      if (saved.missing) throw unavailable();
      return { cup: ownItem(saved.cup, { plays: 0 }) };
    },
    async update({ subjectId, cupId, body }) {
      if (typeof cupId !== 'string' || !CUP_ID.test(cupId)) throw notFound();
      const row = await repo.find({ productId, cupId });
      await assertOwner(row, subjectId);
      const fields = await cleanCupFields(subjectId, body, row);
      // 이미 공개(link·public)된 월드컵은 내용만 보내면 고치는지 본문만으로 알 수 없다 — 공개된 것 고치기는 제재 경계에서 막는다.
      if (row.visibility !== 'private' && fields.visibility !== 'private') {
        await assertCanWrite(communityRepo, { productId, subjectId, at: new Date(now()).getTime() });
      }
      const saved = await repo.update({ productId, cupId, patch: fields });
      if (saved.missing) throw unavailable();
      if (!saved.cup) throw notFound();
      const plays = await repo.playCounts({ productId, cupIds: [cupId] });
      return { cup: ownItem(saved.cup, { plays: plays.get(cupId) || 0 }) };
    },
    async remove({ subjectId, cupId }) {
      if (typeof cupId !== 'string' || !CUP_ID.test(cupId)) throw notFound();
      const row = await repo.find({ productId, cupId });
      await assertOwner(row, subjectId);
      await repo.remove({ productId, cupId });
      return { removed: true };
    },
    // 참여 기록: 로그인한 사람 누구나, 볼 수 있는 월드컵에만. 우승과 선택 경로는 그 월드컵의 후보 열쇠여야 한다.
    async play({ subjectId, cupId, body }) {
      if (typeof cupId !== 'string' || !CUP_ID.test(cupId)) throw notFound();
      if (!isPlainObject(body)) throw invalid();
      const row = await repo.find({ productId, cupId });
      const access = await readable(row, subjectId);
      if (!row || !access) throw notFound();
      const keys = new Set((row.candidates || []).map(c => c && c.key).filter(Boolean));
      const winner = body.winner;
      if (typeof winner !== 'string' || !CANDIDATE_KEY.test(winner) || !keys.has(winner)) throw invalid('우승 후보를 확인해 주세요.');
      const rawPath = body.path === undefined || body.path === null ? [winner] : body.path;
      if (!Array.isArray(rawPath) || rawPath.length > V5_CUP_LIMITS.path) throw invalid('선택 경로를 확인해 주세요.');
      const path = [];
      for (const key of rawPath) {
        if (typeof key !== 'string' || !CANDIDATE_KEY.test(key) || !keys.has(key)) throw invalid('선택 경로를 확인해 주세요.');
        path.push(key);
      }
      if (!path.length) path.push(winner);
      const saved = await repo.savePlay({ productId, cupId, subjectId, winner, path });
      if (saved.missing) throw unavailable();
      const plays = await repo.playCounts({ productId, cupIds: [cupId] });
      return { cupId, winner, path, counts: { plays: plays.get(cupId) || 0 } };
    }
  };
}

function jsonBody(request) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > V5_CUP_LIMITS.bodyBytes) throw new ApiError(413, 'cup_too_large', '보내는 값이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

// /api/v5/cups · /api/v5/cups/<id> · /api/v5/cups/<id>/plays 만 맡는 핸들러.
export function createV5CupHandler({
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
    if (path !== '/api/v5/cups' && !path.startsWith('/api/v5/cups/')) return null;

    if (path === '/api/v5/cups') {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5CupRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupRead });
        if (query(request, 'scope') === 'mine') {
          if (!who) return { status: 200, body: { cups: [] }, headers: NO_STORE };
          return { status: 200, body: await service.listMine({ subjectId: who.subjectId }), headers: NO_STORE };
        }
        const limit = Number(query(request, 'limit')) || undefined;
        // #3021 6번: 분야별 공개 목록(field=music 등). 비우면 전체.
        // #3060 A-1: 손님에게는 '러브트리 추천'만 보인다.
        return { status: 200, body: await service.listPublic({ viewerSubjectId: who?.subjectId ?? null, limit, field: query(request, 'field') || null, recommendedOnly: !who }), headers: NO_STORE };
      }
      if (method === 'POST') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5CupWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupWrite });
        return { status: 201, body: await service.create({ subjectId: who.subjectId, body: jsonBody(request) }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }

    const rest = path.slice('/api/v5/cups/'.length).split('/');
    const cupId = decodeURIComponent(rest[0] || '');
    if (rest.length === 1) {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5CupRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupRead });
        return { status: 200, body: await service.readOne({ cupId, viewerSubjectId: who?.subjectId ?? null }), headers: NO_STORE };
      }
      if (method === 'PUT' || method === 'PATCH') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5CupWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupWrite });
        return { status: 200, body: await service.update({ subjectId: who.subjectId, cupId, body: jsonBody(request) }), headers: NO_STORE };
      }
      if (method === 'DELETE') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5CupWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupWrite });
        return { status: 200, body: await service.remove({ subjectId: who.subjectId, cupId }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    if (rest.length === 2 && rest[1] === 'plays') {
      if (method !== 'POST') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, true);
      requireOrigin(request);
      await rateRequest(rateLimiter, { productId, scope: 'v5CupWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5CupWrite });
      return { status: 200, body: await service.play({ subjectId: who.subjectId, cupId, body: jsonBody(request) }), headers: NO_STORE };
    }
    throw notFound();
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error('[lovetree-v5-cup] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
