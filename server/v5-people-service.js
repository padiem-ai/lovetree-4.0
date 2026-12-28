// #3000 묶음 D — 러브트리 5(/v5/) 사람 모으기·빠졌다·러비 목록의 서버 규칙과 핸들러.
// · 표 둘: lovetree_v5_collects(사람 모으기) · lovetree_v5_falls(하루 한 번 빠졌다). 둘 다 5 전용, 주인만 쓴다(로그인 필수·Origin 검사).
// · 공개 읽기(대표 결정 12-20): 팔로워 총계·러비 순위·수집가(모으는 사람) 목록을 공개한다.
//   단 공개 아이디가 있는 회원만, 차단(양쪽)·숨김(그만 보기)·제재·탈퇴(아이디 없음)는 빠진다. 응답에는 공개 아이디(handle)만 싣는다.
// · 빠졌다 수는 사람별 합계만 공개한다(누가 눌렀는지는 저장하지도 내보내지도 않는다).
// · 표가 아직 없는 구간에는 읽기는 빈 값, 쓰기는 503으로 알린다.
import { createHash } from 'node:crypto';
import { ApiError } from './errors.js';
import { parsePrincipal } from './principal.js';
import { rateRequest, retryAfterHeaders, REQUEST_RATE_LIMITS, trustedClientIp } from './rate-limit.js';
import { ROLE_TESTER, ROLE_UNKNOWN, isAiTesterRole } from './admin-roles.js';
import { publicSanctionHidden } from './member-sanctions.js';
import { characterField } from './handles.js';
import { PERSON_BOOK } from './person-names.js';

// 처음부터 있던 21명의 이름표. 그 밖의 사람과 그룹은 이름 책(person-names.js)에 있는 것만 받는다. 둘 다 아니면 받지 않는다.
export const V5_PEOPLE_IDS = Object.freeze([
  'karina', 'woni', 'minami', 'wonyoung', 'wonhee', 'sullyoon', 'ian', 'wonbin', 'yeosang', 'san',
  'jungkook', 'v', 'suga', 'jimin', 'rm', 'iu', 'dicaprio', 'werner', 'delon', 'phoenix', 'pitt'
]);
// 이름 책의 번호는 한글이 든 'u:이름' 꼴이라 표가 받는 꼴(소문자 · 숫자 24자)로 바꾸어 담고, 내보낼 때 되돌린다. 표와 제약은 그대로다.
const codeOf = id => 'u-' + createHash('sha256').update(id).digest('hex').slice(0, 20);
const CODES = new Map(PERSON_BOOK.filter(id => !V5_PEOPLE_IDS.includes(id)).map(id => [id, codeOf(id)])), NAMES = new Map([...CODES].map(([id, code]) => [code, id]));
// 담긴 번호 → 화면의 번호. 이름 책에서 빠진 사람은 빈 글
export const personOf = code => (V5_PEOPLE_IDS.includes(code) ? code : NAMES.get(code) || '');
export const V5_PEOPLE_LIMITS = Object.freeze({ collectsPerAccount: 200, collectors: 200, fallsTop: 5, loveesList: 60 });
const PERSON_ID = /^[a-z0-9_-]{1,24}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NO_STORE = { 'cache-control': 'no-store, max-age=0', pragma: 'no-cache', 'x-content-type-options': 'nosniff' };

const invalidPerson = () => new ApiError(400, 'invalid_person', '사람 이름을 확인해 주세요.');
const unknownPerson = () => new ApiError(404, 'person_not_found', '사람을 찾을 수 없어요.');
const unavailable = () => new ApiError(503, 'v5_people_unavailable', '잠시 저장할 수 없어요.');
const tooMany = () => new ApiError(409, 'too_many_collects', '모으는 사람이 너무 많아요.');

const isPlainObject = value => !!value && typeof value === 'object' && !Array.isArray(value);

export function cleanPersonId(value) {
  if (typeof value !== 'string') throw invalidPerson();
  const said = CODES.get(value.trim());
  if (said) return said;
  const id = value.trim().toLowerCase();
  if (!PERSON_ID.test(id)) throw invalidPerson();
  if (!V5_PEOPLE_IDS.includes(id)) throw unknownPerson();
  return id;
}
export function dayOf(nowMs) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function createV5PeopleService({
  repo, followRepo = null, communityRepo = null, handleRepo = null, admin = null, productId, now = () => Date.now()
} = {}) {
  if (!repo) throw new Error('v5 people repo is required');

  // 차단은 양쪽 다 본다: 내가 막은 사람도, 나를 막은 사람도 목록·수집가에서 빠진다.
  async function blockedWith(viewerSubjectId, subjectId) {
    if (!viewerSubjectId || viewerSubjectId === subjectId || !communityRepo?.isBlocked) return false;
    const a = await communityRepo.isBlocked({ productId, blockerSubjectId: viewerSubjectId, blockedSubjectId: subjectId });
    if (a) return true;
    return !!(await communityRepo.isBlocked({ productId, blockerSubjectId: subjectId, blockedSubjectId: viewerSubjectId }));
  }
  async function hiddenByViewer(viewerSubjectId, subjectId) {
    if (!viewerSubjectId || !communityRepo?.listViewerHides) return false;
    try {
      const rows = await communityRepo.listViewerHides({ productId, subjectId: viewerSubjectId });
      return (Array.isArray(rows) ? rows : []).some(row => row && row.kind === 'owner' && String(row.itemId || '') === subjectId);
    } catch { return false; }
  }
  const testerRole = async subjectId => {
    if (!admin?.roleFor) return false;
    try {
      const role = await admin.roleFor({ productId, subjectId });
      return role === ROLE_TESTER || role === ROLE_UNKNOWN || isAiTesterRole(role);
    } catch { return false; }
  };

  // 사람 한 명을 볼 수 있는지: 공개 아이디가 있고, 차단·그만 보기·제재·시험 계정이 아닌가.
  // faces 를 주면 같은 물음에서 읽은 캐릭터를 거기에 적는다(#3213).
  async function visibleHandle(subjectId, viewerSubjectId, faces = null) {
    if (!handleRepo?.handlesFor) return '';
    let handle = '', row = null;
    try { row = (await handleRepo.handlesFor({ productId, subjectIds: [subjectId] }))?.get?.(subjectId) || null; handle = String(row?.handle || ''); } catch { handle = ''; }
    if (!handle) return '';
    if (await blockedWith(viewerSubjectId, subjectId)) return '';
    if (await hiddenByViewer(viewerSubjectId, subjectId)) return '';
    if (await publicSanctionHidden(communityRepo, { productId, subjectId, at: now() })) return '';
    if (await testerRole(subjectId)) return '';
    faces?.set(subjectId, characterField(row?.characterId));
    return handle;
  }

  return {
    // 러비 목록: 공개한 트리가 있는 회원만(공개 아이디가 있는 계정만), 사람별 공개 트리 수와 팔로워 총계.
    async lovees({ viewerSubjectId = null } = {}) {
      if (!communityRepo?.listDiscoverable) return { lovees: [] };
      let rows = [];
      try { rows = await communityRepo.listDiscoverable({ productId, viewerSubjectId }); } catch { rows = []; }
      const trees = new Map();
      for (const row of Array.isArray(rows) ? rows : []) {
        const subjectId = row?.subjectId;
        if (typeof subjectId !== 'string' || !subjectId) continue;
        trees.set(subjectId, (trees.get(subjectId) || 0) + 1);
      }
      let counts = new Map();
      if (followRepo?.countsByFollowee) {
        try { counts = await followRepo.countsByFollowee({ productId }); } catch { counts = new Map(); }
      }
      const out = [], faces = new Map();
      for (const [subjectId, treeCount] of trees) {
        if (out.length >= V5_PEOPLE_LIMITS.loveesList) break;
        const handle = await visibleHandle(subjectId, viewerSubjectId, faces);
        if (!handle) continue;
        out.push({ handle, followers: Number(counts.get(subjectId) || 0), trees: treeCount, ...faces.get(subjectId) });
      }
      out.sort((a, b) => b.followers - a.followers || b.trees - a.trees || a.handle.localeCompare(b.handle));
      return { lovees: out };
    },

    // 사람 화면: 이 사람을 모으는 러비(공개 아이디만) · 오늘 빠졌다 수 · 내가 모으는지.
    async person({ personId, viewerSubjectId = null } = {}) {
      const id = cleanPersonId(personId);
      const day = dayOf(now());
      const rows = await repo.collectorsOf({ productId, personId: id, limit: V5_PEOPLE_LIMITS.collectors });
      const subjectIds = rows.map(row => row.subjectId).filter(Boolean);
      const handles = subjectIds.length && handleRepo?.handlesFor
        ? await handleRepo.handlesFor({ productId, subjectIds }).catch(() => new Map())
        : new Map();
      const collectors = [];
      for (const row of rows) {
        const handle = String(handles?.get?.(row.subjectId)?.handle || '');
        if (!handle) continue;
        if (await blockedWith(viewerSubjectId, row.subjectId)) continue;
        if (await hiddenByViewer(viewerSubjectId, row.subjectId)) continue;
        if (await publicSanctionHidden(communityRepo, { productId, subjectId: row.subjectId, at: now() })) continue;
        if (await testerRole(row.subjectId)) continue;
        collectors.push({ handle, ...characterField(handles?.get?.(row.subjectId)?.characterId) });
      }
      let on = false;
      if (viewerSubjectId) {
        try { on = (await repo.listCollects({ productId, subjectId: viewerSubjectId })).includes(id); } catch { on = false; }
      }
      const fallsToday = await repo.fallCount({ productId, personId: id, day });
      return { person: personOf(id), on, fallsToday, collectors };
    },

    async collectList({ subjectId }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      const people = await repo.listCollects({ productId, subjectId });
      return { people: people.map(personOf).filter(Boolean) };
    },

    // 모으기 켜기·끄기: 주인(로그인)만, 사람 이름표는 정해진 목록만.
    async setCollect({ subjectId, body }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      if (!isPlainObject(body)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      const on = body.on === true;
      if (typeof body.on !== 'boolean') throw invalidPerson();
      const personId = cleanPersonId(body.person);
      if (on) {
        const before = await repo.listCollects({ productId, subjectId });
        if (!before.includes(personId) && before.length >= V5_PEOPLE_LIMITS.collectsPerAccount) throw tooMany();
        const saved = await repo.addCollect({ productId, subjectId, personId });
        if (saved.missing) throw unavailable();
      } else {
        const saved = await repo.removeCollect({ productId, subjectId, personId });
        if (saved.missing) throw unavailable();
      }
      return { person: personOf(personId), on, people: (await repo.listCollects({ productId, subjectId })).map(personOf).filter(Boolean) };
    },

    // [빠졌다]: 로그인한 주인만, 사람마다 하루 한 번.
    async fall({ subjectId, body }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      if (!isPlainObject(body)) throw new ApiError(400, 'invalid_request', '요청을 확인해 주세요.');
      const personId = cleanPersonId(body.person);
      const day = dayOf(now());
      const saved = await repo.addFall({ productId, subjectId, personId, day });
      if (saved.missing) throw unavailable();
      return { person: personOf(personId), n: await repo.fallCount({ productId, personId, day }), created: saved.created === true };
    },

    // 오늘 많이 빠진 사람(합계만).
    async fallsToday() {
      const day = dayOf(now());
      const rows = await repo.fallsOn({ productId, day, limit: V5_PEOPLE_LIMITS.fallsTop });
      return { day, rows: rows.map(row => ({ ...row, personId: personOf(row.personId) })).filter(row => row.personId && row.n > 0) };
    }
  };
}

function jsonBody(request, maxBytes = 4096) {
  if (!String(request?.headers?.['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'JSON 요청만 사용할 수 있어요.');
  }
  const raw = typeof request.body === 'string' ? request.body : String(request.body || '');
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new ApiError(413, 'request_too_large', '요청이 너무 커요.');
  try { return JSON.parse(raw); }
  catch { throw new ApiError(400, 'invalid_json', '요청 형식을 읽을 수 없어요.'); }
}

const PATHS = new Set(['/api/v5/lovees', '/api/v5/people', '/api/v5/collects', '/api/v5/falls']);

// /api/v5/lovees · /api/v5/people · /api/v5/collects · /api/v5/falls 만 맡는 핸들러. 다른 경로는 null 을 돌려 준다.
export function createV5PeopleHandler({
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
    if (!PATHS.has(path)) return null;

    if (path === '/api/v5/lovees') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, false);
      await rateRequest(rateLimiter, { productId, scope: 'v5PeopleRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleRead });
      // #3060 A-1: 손님(로그인 안 한 사람)에게는 다른 러비 목록을 주지 않는다 — 빈 목록 200.
      if (!who) return { status: 200, body: { lovees: [] }, headers: NO_STORE };
      return { status: 200, body: await service.lovees({ viewerSubjectId: who.subjectId }), headers: NO_STORE };
    }

    if (path === '/api/v5/people') {
      if (method !== 'GET') throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
      const who = await principal(request, false);
      await rateRequest(rateLimiter, { productId, scope: 'v5PeopleRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleRead });
      // #3060 A-1: 손님에게는 사람 화면(수집가·빠졌다 수)도 주지 않는다 — 빈 모양 200.
      if (!who) {
        const id = cleanPersonId(query(request, 'person'));
        return { status: 200, body: { person: personOf(id), on: false, fallsToday: 0, collectors: [] }, headers: NO_STORE };
      }
      const out = await service.person({ personId: query(request, 'person'), viewerSubjectId: who.subjectId });
      return { status: 200, body: out, headers: NO_STORE };
    }

    if (path === '/api/v5/collects') {
      const who = await principal(request, method === 'GET' ? false : true);
      if (method === 'GET') {
        if (!who) return { status: 200, body: { people: [] }, headers: NO_STORE };
        await rateRequest(rateLimiter, { productId, scope: 'v5PeopleRead', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleRead });
        return { status: 200, body: await service.collectList({ subjectId: who.subjectId }), headers: NO_STORE };
      }
      if (method === 'PUT' || method === 'POST') {
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5PeopleWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleWrite });
        const body = jsonBody(request);
        return { status: 200, body: await service.setCollect({ subjectId: who.subjectId, body }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }

    if (path === '/api/v5/falls') {
      if (method === 'GET') {
        const who = await principal(request, false);
        await rateRequest(rateLimiter, { productId, scope: 'v5PeopleRead', subjectId: who?.subjectId ?? null, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleRead });
        // #3060 A-1: 손님에게는 오늘 빠졌다 순위를 주지 않는다 — 빈 목록 200.
        if (!who) return { status: 200, body: { day: '', rows: [] }, headers: NO_STORE };
        return { status: 200, body: await service.fallsToday(), headers: NO_STORE };
      }
      if (method === 'POST') {
        const who = await principal(request, true);
        requireOrigin(request);
        await rateRequest(rateLimiter, { productId, scope: 'v5PeopleWrite', subjectId: who.subjectId, clientIp: ipOf(request), ...REQUEST_RATE_LIMITS.v5PeopleWrite });
        const body = jsonBody(request);
        return { status: 200, body: await service.fall({ subjectId: who.subjectId, body }), headers: NO_STORE };
      }
      throw new ApiError(405, 'method_not_allowed', '이 요청은 지원하지 않아요.');
    }
    return null;
  }

  return async (request) => {
    try {
      const mine = await handle(request);
      if (mine) return mine;
      return { status: 404, body: { error: { code: 'not_found', message: '요청을 찾을 수 없어요.' } }, headers: NO_STORE };
    } catch (error) {
      if (error instanceof ApiError) {
        return {
          status: error.status,
          body: { error: { code: error.code, message: error.message, ...(error.details || {}) } },
          headers: retryAfterHeaders(NO_STORE, error)
        };
      }
      console.error('[lovetree-v5-people] request failed', { path: request?.path, method: request?.method });
      return { status: 500, body: { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } }, headers: NO_STORE };
    }
  };
}
