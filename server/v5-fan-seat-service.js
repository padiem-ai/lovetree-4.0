// #3376 직캠 추천: 공연 영상 옆에 앉힐 직캠을 회원이 보내고, 운영이 확인한 것만 남에게 보인다.
// 영상은 번호만 둔다. 영상 파일도 채널 이름도 저장하지 않는다.
import { ApiError } from './errors.js';
import { assertAdmin, cleanText, createV5RouteHandler, makePostId, onlyKeys, workspaceRequired } from './v5-member-post.js';

export const V5_SEAT_LIMITS = Object.freeze({ title: 14, song: 60, waiting: 20, perMember: 300, list: 300, gapFrom: -7200, gapTo: 14400 });
const VIDEO = /^[A-Za-z0-9_-]{11}$/, STATES = ['wait', 'ok', 'no'];
const unavailable = () => new ApiError(503, 'v5_seats_unavailable', '아직 직캠을 추천할 수 없어요.');
const notFound = () => new ApiError(404, 'seat_not_found', '직캠을 찾을 수 없어요.');
const bad = (message = '보낸 값을 확인해 주세요.') => new ApiError(400, 'invalid_seat', message);
const shown = ({ id, stage, video, title, song, gap, own, createdAt }) => ({ id, stage, video, title, song, gap, own, at: createdAt });

export function createV5FanSeatService({ repo, gate, report, handleRepo = null, admin = null, productId, makeId = () => makePostId('fs.') }) {
  if (!repo || !gate) throw new Error('v5 fan seats repo and gate are required');
  return {
    // 손님에게는 누가 보냈는지 주지 않는다.
    async list({ subjectId, stage }) {
      if (stage && !VIDEO.test(stage)) throw bad('공연 영상을 확인해 주세요.');
      const got = await repo.list({ productId, stage: stage || null, viewerSubjectId: subjectId, limit: V5_SEAT_LIMITS.list });
      if (got.missing) return { on: false, seats: [], mine: [] };
      const { people, hiddenPosts } = await gate.look(subjectId, got.rows.map(row => row.subjectId));
      return {
        on: true,
        mine: got.mine.map(row => ({ ...shown(row), state: row.state, ...(row.hiddenAt ? { hidden: true } : {}) })),
        seats: got.rows.filter(row => people.has(row.subjectId) && !hiddenPosts.has(row.id)).map(row => ({ ...shown(row), ...(subjectId ? people.get(row.subjectId) : {}) }))
      };
    },
    async add({ subjectId, body }) {
      const { stage, video, title = '', song = '', gap = 0, own = false } = onlyKeys(body, ['stage', 'video', 'title', 'song', 'gap', 'own'], 'invalid_seat');
      if (![stage, video].every(id => typeof id === 'string' && VIDEO.test(id)) || stage === video) throw bad('영상을 확인해 주세요.');
      if (typeof gap !== 'number' || !(gap > V5_SEAT_LIMITS.gapFrom && gap < V5_SEAT_LIMITS.gapTo) || typeof own !== 'boolean') throw bad();
      const text = (value, most, what) => cleanText(value, most, { code: 'invalid_seat', what });
      const row = { title: text(title, V5_SEAT_LIMITS.title, '자리 이름'), song: text(song, V5_SEAT_LIMITS.song, '노래 이름') };
      await gate.assertCanWrite(subjectId);
      const got = await repo.add({ productId, id: makeId(), subjectId, stage, video, ...row, gap: Math.round(gap * 100) / 100, own, waiting: V5_SEAT_LIMITS.waiting, most: V5_SEAT_LIMITS.perMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.full) throw new ApiError(429, 'too_many_seats', '확인을 기다리는 직캠이 많아요. 조금 뒤에 다시 보내 주세요.');
      return got.had ? { state: got.had, had: true } : { state: got.row.state, id: got.row.id };
    },
    async remove({ subjectId, id }) {
      const got = await repo.remove({ productId, subjectId, id });
      if (got.missing) throw unavailable();
      return { removed: got.removed };
    },
    async report({ subjectId, id, body }) {
      const row = await repo.find({ productId, id });
      if (row?.subjectId === subjectId) throw new ApiError(400, 'cannot_report_own_seat', '내가 보낸 직캠은 신고할 수 없어요.');
      if (row?.state !== 'ok' || !await gate.canSee(subjectId, row)) throw notFound();
      return report({ subjectId, row, body });
    },
    async all({ principal, state }) {
      await assertAdmin(admin, principal);
      if (!STATES.includes(state)) throw bad();
      const got = await repo.all({ productId, state, limit: V5_SEAT_LIMITS.list });
      if (got.missing) return { on: false, seats: [] };
      const handles = await handleRepo?.handlesFor?.({ productId, subjectIds: [...new Set(got.rows.map(row => row.subjectId))] }) || new Map();
      return { on: true, seats: got.rows.map(row => ({ ...shown(row), state: row.state, hidden: !!row.hiddenAt, handle: handles.get(row.subjectId)?.handle || '' })) };
    },
    async judge({ principal, body }) {
      await assertAdmin(admin, principal);
      const { id, state } = onlyKeys(body, ['id', 'state'], 'invalid_seat');
      if (typeof id !== 'string' || !STATES.includes(state)) throw bad();
      const got = await repo.judge({ productId, id, state });
      if (got.missing) throw unavailable();
      if (!got.found) throw notFound();
      return { id, state };
    }
  };
}

export function createV5FanSeatHandler({ service, ...options }) {
  const one = ({ subjectId, params, body }) => ({ subjectId, id: params[0], body });
  return createV5RouteHandler({ ...options, name: 'v5-fan-seat', routes: [
    { method: 'GET', path: /^\/api\/v5\/fan-seats$/, guest: true, limit: 'v5PostRead', run: ({ subjectId, query }) => service.list({ subjectId, stage: query('stage') }) },
    { method: 'POST', path: /^\/api\/v5\/fan-seats$/, limit: 'v5PostWrite', status: 201, run: service.add },
    { method: 'DELETE', path: /^\/api\/v5\/fan-seats\/(fs\.[A-Za-z0-9_-]{24})$/, limit: 'v5PostWrite', run: input => service.remove(one(input)) },
    { method: 'POST', path: /^\/api\/v5\/fan-seats\/(fs\.[A-Za-z0-9_-]{24})\/reports$/, limit: 'v5PostReport', status: 201, run: input => service.report(one(input)) },
    { method: 'GET', path: /^\/api\/admin\/fan-seats$/, limit: 'v5PostRead', run: ({ principal, query }) => service.all({ principal, state: query('state') || 'wait' }) },
    { method: 'PUT', path: /^\/api\/admin\/fan-seats$/, limit: 'v5PostWrite', run: service.judge }
  ] });
}
