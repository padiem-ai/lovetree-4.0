// #3376 회원이 모두에게 보이는 짧은 글(공연 속마음 등)이 함께 쓰는 것: 글 다듬기, 누가 볼 수 있나, 신고, 요청 받기.
// 규칙은 댓글과 같다: 쓰기는 로그인한 회원만, 양쪽 차단 · 그만 보기 · 정지 · 탈퇴 대기 · 시험 계정 · 역할 모름은 서로 보이지 않는다.
// 회원의 글은 서버 기록에 남기지 않는다(기록에는 길과 방법만 적는다).
import { randomBytes, randomUUID } from 'node:crypto';
import { ApiError } from './errors.js';
import { ROLE_ADMIN, ROLE_TESTER, ROLE_UNKNOWN, isAiTesterRole } from './admin-roles.js';
import { characterField } from './handles.js';
import { assertCanWrite, publicSanctionHidden } from './member-sanctions.js';
import { createReportNotifier } from './ops-notify.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';

const NO_STORE = Object.freeze({ 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' });
const UNPRINTABLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]/u;
export const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
export const makePostId = prefix => prefix + randomBytes(18).toString('base64url');

/** 보이지 않는 글자를 빼고 앞뒤 빈칸을 없앤다. 정한 길이를 넘으면 자르지 않고 거절한다. lines 가 아니면 한 줄로 둔다. */
export function cleanText(value, most, { lines = false, code = 'invalid_text', what = '글' } = {}) {
  if (typeof value !== 'string') throw new ApiError(400, code, `${what}을 확인해 주세요.`);
  if (value.length > most * 4) throw new ApiError(400, code, `${what}은 ${most}자까지예요.`);
  const flat = lines ? value.replace(/\r\n?/g, '\n') : value.replace(/[\t\r\n]+/g, ' ');
  const text = Array.from(flat).filter(ch => ch === '\n' || ch === '\u200d' || !UNPRINTABLE.test(ch)).join('').trim().normalize('NFC');
  if (text.length > most) throw new ApiError(400, code, `${what}은 ${most}자까지예요.`);
  return text;
}
/** 약속한 칸만 받는다. */
export function onlyKeys(body, keys, code = 'invalid_request') {
  if (!isPlainObject(body) || Object.keys(body).some(key => !keys.includes(key))) throw new ApiError(400, code, '보낸 값을 확인해 주세요.');
  return body;
}
export const switchOn = (body, code = 'invalid_request') => {
  if (typeof onlyKeys(body, ['on'], code).on !== 'boolean') throw new ApiError(400, code, '보낸 값을 확인해 주세요.');
  return body.on;
};
/** 운영센터 길: 관리자만. */
export async function assertAdmin(admin, principal) {
  if (typeof admin?.roleFor !== 'function') throw new ApiError(503, 'admin_roles_unavailable', '역할 확인을 아직 켜지 않았어요.');
  if (await admin.roleFor(principal) !== ROLE_ADMIN) throw new ApiError(403, 'admin_forbidden', '관리자만 볼 수 있어요.');
}
export const workspaceRequired = () => new ApiError(409, 'workspace_required', '기록을 한 번 저장한 뒤에 쓸 수 있어요.');

/** 누가 볼 수 있나. visibleRepo 가 있으면 차단 · 정지 · 탈퇴 대기를 한 번에 묻고, 없으면 한 사람씩 묻는다. */
export function createMemberGate({ communityRepo = null, handleRepo = null, admin = null, visibleRepo = null, productId, now = () => Date.now() }) {
  const at = () => new Date(now()).getTime();
  async function openTo(viewer, ids) {
    const found = visibleRepo ? await visibleRepo.visible({ productId, viewerSubjectId: viewer, subjectIds: ids }) : null;
    if (found) return found;
    const open = new Set();
    for (const id of ids) {
      if (viewer && viewer !== id && communityRepo?.isBlocked) {
        if (await communityRepo.isBlocked({ productId, blockerSubjectId: viewer, blockedSubjectId: id })) continue;
        if (await communityRepo.isBlocked({ productId, blockerSubjectId: id, blockedSubjectId: viewer })) continue;
      }
      if (!await publicSanctionHidden(communityRepo, { productId, subjectId: id, at: at() })) open.add(id);
    }
    return open;
  }
  async function rolesOf(ids) {
    if (!admin) return new Map(ids.map(id => [id, null]));
    try {
      if (typeof admin.rolesFor === 'function') return await admin.rolesFor({ productId, subjectIds: ids }, { unknownOnFailure: true });
      return new Map(await Promise.all(ids.map(async id => [id, await admin.roleFor({ productId, subjectId: id }, { unknownOnFailure: true })])));
    } catch { return new Map(); }
  }
  return {
    assertCanWrite: subjectId => assertCanWrite(communityRepo, { productId, subjectId, at: at() }),
    /** people: 보이는 회원 → { handle, characterId?, aiTester? }. hiddenPosts: 내가 신고했거나 그만 보기로 한 글 번호. */
    async look(viewer, subjectIds) {
      const ids = [...new Set(subjectIds.filter(Boolean))], people = new Map();
      const hides = viewer && communityRepo?.listViewerHides ? await communityRepo.listViewerHides({ productId, subjectId: viewer }) || [] : [];
      const hiddenPosts = new Set(hides.filter(row => row.kind === 'comment').map(row => String(row.id)));
      if (!ids.length) return { people, hiddenPosts };
      const away = new Set(hides.filter(row => row.kind === 'owner').map(row => String(row.id).toLowerCase()));
      const [open, roles, handles] = await Promise.all([openTo(viewer, ids), rolesOf(ids), handleRepo?.handlesFor ? handleRepo.handlesFor({ productId, subjectIds: ids }) : new Map()]);
      for (const id of ids) {
        const row = handles.get(id), role = roles.has(id) ? roles.get(id) : ROLE_UNKNOWN;
        if (!row?.handle || !open.has(id) || role === ROLE_TESTER || role === ROLE_UNKNOWN) continue;
        if (id !== viewer && (away.has(String(row.handle).toLowerCase()) || away.has(id.toLowerCase()))) continue;
        people.set(id, { handle: row.handle, ...characterField(row.characterId), ...(isAiTesterRole(role) ? { aiTester: true } : {}) });
      }
      return { people, hiddenPosts };
    },
    /** 남의 글 하나를 볼 수 있나. 볼 수 없으면 까닭을 말하지 않는다. */
    async canSee(viewer, row) {
      if (!row || row.hiddenAt) return false;
      if (viewer && row.subjectId === viewer) return true;
      const { people, hiddenPosts } = await this.look(viewer, [row.subjectId]);
      return people.has(row.subjectId) && !hiddenPosts.has(row.id);
    }
  };
}

// 화면의 신고 까닭 이름 → 순간 신고와 같은 이름. 운영센터가 이미 이 이름을 읽는다.
const REPORT_REASONS = Object.freeze({ rude: 'hate', adult: 'sexual', private: 'privacy', spam: 'spam', copy: 'copyright', etc: 'other',
  hate: 'hate', sexual: 'sexual', privacy: 'privacy', copyright: 'copyright', other: 'other' });

/** 신고: 트리 · 댓글 신고와 같은 표에 넣고, 신고한 사람에게는 그 글을 더 보이지 않는다. 같은 글은 한 사람이 한 번만 센다. */
export function createPostReporter({ communityRepo, admin = null, opsNotify = null, autoModeration = null, productId, now = () => Date.now(), makeId = randomUUID }) {
  const notify = createReportNotifier({ opsNotify, admin, productId });
  return async ({ subjectId, row, body }) => {
    onlyKeys(body, ['why', 'detail'], 'report_reason_invalid');
    const code = typeof body.why === 'string' && Object.hasOwn(REPORT_REASONS, body.why) ? REPORT_REASONS[body.why] : '';
    if (!code) throw new ApiError(400, 'report_reason_invalid', '신고 이유를 골라 주세요.');
    const detail = body.detail === undefined ? '' : cleanText(body.detail, 400, { lines: true, code: 'report_reason_invalid', what: '신고 설명' });
    if (!communityRepo?.createReport) throw new ApiError(503, 'report_unavailable', '신고를 잠시 받을 수 없어요.');
    const reportId = makeId();
    const saved = await communityRepo.createReport({ productId, reportId, shareId: row.id, subjectId, clientKey: 'post:' + row.id,
      reason: 'moment-report:v1:' + code + (detail ? '\n' + detail : '') });
    // 글은 옮겨 적지 않는다. 번호만 둔다.
    await communityRepo.upsertViewerHide?.({ productId, subjectId, kind: 'comment', itemId: row.id, title: '', hiddenAt: new Date(now()).toISOString() });
    if (saved.id === reportId) { notify(subjectId, saved.id); autoModeration?.reviewReport(saved); }
    return { id: saved.id, status: saved.status, createdAt: saved.createdAt };
  };
}

/**
 * 길 목록 하나로 요청을 받는다. routes: [{ method, path(정규식), limit(한도 이름들), guest(손님도 되는가), status, run }].
 * run({ subjectId, params, query, body, principal }) 의 답이 본문이다. 읽기가 아니면 로그인 · 출처 · 한도를 모두 본다.
 */
export function createV5RouteHandler({ name, routes, authenticate, productId, rateLimiter = null, allowedOrigins = [], clientIpTrusted = false, bodyBytes = 8 * 1024 }) {
  async function principalOf(request, required) {
    try {
      const who = await authenticate(request);
      if (!who && !required) return null;
      return parsePrincipal(who, productId);
    } catch (error) {
      if (!required && error instanceof ApiError && error.status === 401) return null;
      if (error instanceof ApiError) throw error;
      throw new ApiError(503, 'auth_unavailable', '로그인 연결에 문제가 생겼어요.');
    }
  }
  function requireOrigin(request) {
    const origin = String(request?.headers?.origin || '');
    const allowed = typeof allowedOrigins === 'function' ? allowedOrigins(origin) === true : Array.isArray(allowedOrigins) && allowedOrigins.includes(origin);
    if (!origin || !allowed) throw new ApiError(403, 'origin_forbidden', '허용되지 않은 요청 출처예요.');
  }
  function bodyOf(request) {
    if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
    const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
    if (Buffer.byteLength(raw, 'utf8') > bodyBytes) throw new ApiError(413, 'request_too_large', '보내는 값이 너무 커요.');
    try { return JSON.parse(raw); } catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
  }
  async function handle(request) {
    const path = String(request?.path || ''), method = String(request?.method || 'GET').toUpperCase();
    const here = routes.map(route => ({ route, match: route.path.exec(path) })).filter(item => item.match);
    if (!here.length) throw new ApiError(404, 'not_found', '요청을 찾을 수 없어요.');
    const found = here.find(item => item.route.method === method);
    if (!found) throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    const { route, match } = found, reading = method === 'GET';
    const principal = await principalOf(request, !route.guest);
    if (!reading) requireOrigin(request);
    const subjectId = principal?.subjectId ?? null;
    for (const scope of [].concat(route.limit)) await rateRequest(rateLimiter, { productId, scope, subjectId, clientIp: trustedClientIp(request, clientIpTrusted), ...REQUEST_RATE_LIMITS[scope] });
    const query = key => String(request?.query?.get?.(key) ?? '');
    const body = await route.run({ subjectId, principal, params: match.slice(1), query, body: reading || method === 'DELETE' ? null : bodyOf(request) });
    return { status: route.status || 200, body, headers: NO_STORE };
  }
  return async request => {
    try { return await handle(request); }
    catch (error) {
      if (error instanceof ApiError) {
        return { status: error.status, body: { error: { code: error.code, message: error.message, ...(error.details || {}) } }, headers: retryAfterHeaders(NO_STORE, error) };
      }
      console.error(`[lovetree-${name}] request failed`, { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
