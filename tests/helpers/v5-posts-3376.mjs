// #3376 회원이 모두에게 보이는 짧은 글의 시험이 함께 쓰는 것: 메모리 저장소 위의 문지기 · 신고 · 요청 받기.
import { createMemoryCommunityRepo } from '../../server/testing/memory-community-repo.js';
import { createMemberGate, createPostReporter } from '../../server/v5-member-post.js';
import { createProxy } from '../../functions/_lib/proxy.js';
import { ApiError } from '../../server/errors.js';

export const PRODUCT = 'lovetree-posts-test';
export const ORIGIN = 'https://lovetree.example';
export const FUTURE = '2099-01-01T00:00:00.000Z';
export const PEOPLE = Object.freeze({ alice: 'alice_h', bob: 'bob_h', carol: 'carol_h', tess: 'tess_h', ai: 'ai_h', admin: 'admin_h' });

/** 로그인은 머리말 account 하나로 흉내 낸다. */
export const authenticate = async request => {
  const subjectId = request.headers?.account;
  if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
  return { productId: PRODUCT, subjectId };
};
export function people({ roles = {} } = {}) {
  const communityRepo = createMemoryCommunityRepo();
  const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter(id => PEOPLE[id]).map(id => [id, { handle: PEOPLE[id], characterId: id === 'bob' ? 'wave' : null }])) };
  const all = { tess: 'tester', ai: 'ai_customer', admin: 'admin', ...roles };
  const admin = { roleFor: async ({ subjectId }) => { if (all[subjectId] === '__error__') throw new Error('role read failed'); return all[subjectId] || null; } };
  const gate = createMemberGate({ communityRepo, handleRepo, admin, productId: PRODUCT });
  const reporterWith = extra => createPostReporter({ communityRepo, admin, productId: PRODUCT, ...extra });
  const sanction = (subjectId, kind, endsAt = null) => communityRepo.applySanction({ productId: PRODUCT, subjectId, kind, reason: '시험', endsAt, actorSubjectId: 'admin', at: new Date().toISOString() });
  const block = (from, to) => communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: from, blockedSubjectId: to });
  const unblock = (from, to) => communityRepo.unblockOwner({ productId: PRODUCT, blockerSubjectId: from, blockedSubjectId: to });
  return { communityRepo, handleRepo, admin, gate, reporterWith, sanction, block, unblock };
}
/** 처리기 하나를 부른다. address 는 물음표 뒤까지 적은 주소. */
export const caller = handler => async (account, method, address, body, { origin = ORIGIN } = {}) => {
  const url = new URL(address, ORIGIN);
  return handler({ method, path: url.pathname, query: url.searchParams, body: body === undefined ? '' : JSON.stringify(body),
    headers: { ...(account ? { account } : {}), ...(origin ? { origin } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) } });
};
/** 중계가 이 주소를 서버로 넘기는가: 넘기면 200, 아니면 중계가 답한 수. */
export async function relayed(method, address) {
  const proxy = createProxy({ fetcher: async () => Response.json({}) });
  const body = method === 'GET' || method === 'DELETE' ? {} : { body: '{}' };
  return (await proxy({ request: new Request(ORIGIN + address, { method, headers: { 'content-type': 'application/json' }, ...body }), env: { LOVETREE_API_ORIGIN: 'https://api.lovetree.example' } })).status;
}
/** 파일의 SQL 을 한 문장씩 돌린다($$ 안의 ; 는 나누지 않는다). */
export async function runSql(pool, sql) {
  const text = sql.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
  let buf = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    if (text.startsWith('$$', i)) { quoted = !quoted; buf += '$$'; i += 1; continue; }
    if (text[i] === ';' && !quoted) { if (buf.trim()) await pool.query(buf); buf = ''; } else buf += text[i];
  }
  if (buf.trim()) await pool.query(buf);
}
