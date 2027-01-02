// #3376 공연 요청: 공연을 열어 달라고 하기(open) · 소리가 안 맞는 자리 알리기(sync).
// 쓴 회원과 운영만 본다. 남에게 보이지 않으므로 신고와 공감이 없다.
import { ApiError } from './errors.js';
import { assertAdmin, cleanText, createV5RouteHandler, makePostId, onlyKeys, workspaceRequired } from './v5-member-post.js';

export const V5_ASK_LIMITS = Object.freeze({ text: 200, perDay: 60, perMember: 500, list: 500 });
const STATES = ['wait', 'ok'];
const unavailable = () => new ApiError(503, 'v5_asks_unavailable', '아직 요청을 받을 수 없어요.');
const notFound = () => new ApiError(404, 'ask_not_found', '요청을 찾을 수 없어요.');
const shown = ({ id, kind, what, state, createdAt }) => ({ id, kind, what, state, at: createdAt });

export function createV5ShowAskService({ repo, handleRepo = null, admin = null, productId, makeId = () => makePostId('ak.') }) {
  if (!repo) throw new Error('v5 show asks repo is required');
  return {
    async list({ subjectId }) {
      const got = await repo.mine({ productId, subjectId, limit: V5_ASK_LIMITS.list });
      return got.missing ? { on: false, asks: [] } : { on: true, asks: got.rows.map(shown) };
    },
    async add({ subjectId, body }) {
      const { kind, what } = onlyKeys(body, ['kind', 'what'], 'invalid_ask'), text = cleanText(what, V5_ASK_LIMITS.text, { code: 'invalid_ask', what: '요청' });
      if (!['open', 'sync', 'cover', 'play'].includes(kind) || text.length < 2) throw new ApiError(400, 'invalid_ask', '요청을 확인해 주세요.');
      const got = await repo.add({ productId, id: makeId(), subjectId, kind, what: text, perDay: V5_ASK_LIMITS.perDay, most: V5_ASK_LIMITS.perMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.full) throw new ApiError(429, 'too_many_asks', '오늘 보낼 수 있는 요청을 다 보냈어요.');
      return { ask: shown(got.row) };
    },
    async remove({ subjectId, id }) {
      const got = await repo.remove({ productId, subjectId, id });
      if (got.missing) throw unavailable();
      return { removed: got.removed };
    },
    async all({ principal, state }) {
      await assertAdmin(admin, principal);
      if (!STATES.includes(state)) throw new ApiError(400, 'invalid_ask', '상태를 확인해 주세요.');
      const got = await repo.all({ productId, state, limit: V5_ASK_LIMITS.list });
      if (got.missing) return { on: false, asks: [] };
      const handles = await handleRepo?.handlesFor?.({ productId, subjectIds: [...new Set(got.rows.map(row => row.subjectId))] }) || new Map();
      return { on: true, asks: got.rows.map(row => ({ ...shown(row), handle: handles.get(row.subjectId)?.handle || '' })) };
    },
    async judge({ principal, body }) {
      await assertAdmin(admin, principal);
      const { id, state } = onlyKeys(body, ['id', 'state'], 'invalid_ask');
      if (typeof id !== 'string' || !STATES.includes(state)) throw new ApiError(400, 'invalid_ask', '보낸 값을 확인해 주세요.');
      const got = await repo.judge({ productId, id, state });
      if (got.missing) throw unavailable();
      if (!got.found) throw notFound();
      return { id, state };
    }
  };
}

export function createV5ShowAskHandler({ service, ...options }) {
  return createV5RouteHandler({ ...options, name: 'v5-show-ask', routes: [
    { method: 'GET', path: /^\/api\/v5\/show-asks$/, limit: 'v5PostRead', run: service.list },
    { method: 'POST', path: /^\/api\/v5\/show-asks$/, limit: 'v5PostWrite', status: 201, run: service.add },
    { method: 'DELETE', path: /^\/api\/v5\/show-asks\/(ak\.[A-Za-z0-9_-]{24})$/, limit: 'v5PostWrite', run: ({ subjectId, params }) => service.remove({ subjectId, id: params[0] }) },
    { method: 'GET', path: /^\/api\/admin\/show-asks$/, limit: 'v5PostRead', run: ({ principal, query }) => service.all({ principal, state: query('state') || 'wait' }) },
    { method: 'PUT', path: /^\/api\/admin\/show-asks$/, limit: 'v5PostWrite', run: service.judge }
  ] });
}
