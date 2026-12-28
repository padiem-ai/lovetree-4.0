// #3376 회원이 고른 것 셋: 다음 공연 투표(세 개까지) · 단짝(하나) · 추천 트리 즐겨찾기(내 것만).
// 투표는 묻는 항목의 수만 답한다. 회원이 지어낸 글자가 남에게 보이는 길이 되지 않게 한다.
import { ApiError } from './errors.js';
import { createV5RouteHandler, onlyKeys, workspaceRequired } from './v5-member-post.js';

export const V5_PALS = Object.freeze(['wave', 'heart', 'sleep', 'laugh', 'glasses', 'phones', 'rewind']);
export const V5_PICK_LIMITS = Object.freeze({ next: 3, star: 500, asked: 60, palFrom: 5 });
const NEXT = /^[\p{L}\p{N}_-]{1,24}$/u, STAR = /^[A-Za-z0-9_-]{1,64}$/;
const unavailable = () => new ApiError(503, 'v5_picks_unavailable', '아직 고를 수 없어요.');
const bad = () => new ApiError(400, 'invalid_pick', '고른 것을 확인해 주세요.');

export function createV5PicksService({ repo, gate, productId }) {
  if (!repo || !gate) throw new Error('v5 picks repo and gate are required');
  const saved = got => {
    if (got.missing) throw unavailable();
    if (got.noWorkspace) throw workspaceRequired();
    if (got.full) throw new ApiError(409, 'too_many_picks', '고를 수 있는 수를 넘었어요.');
  };
  const mineOf = async (subjectId, kind) => subjectId ? await repo.mine({ productId, subjectId, kind }) : { items: [] };
  async function votes({ subjectId, what }) {
    const items = [...new Set(String(what || '').normalize('NFC').split(',').filter(Boolean))];
    if (items.length > V5_PICK_LIMITS.asked || items.some(item => !NEXT.test(item))) throw bad();
    const [got, mine] = await Promise.all([repo.counts({ productId, kind: 'next', items }), mineOf(subjectId, 'next')]);
    if (got.missing) return { on: false, votes: {}, mine: [] };
    return { on: true, votes: Object.fromEntries(items.map(item => [item, got.counts.get(item) || 0])), mine: mine.items || [] };
  }
  async function pals({ subjectId }) {
    const [got, mine] = await Promise.all([repo.counts({ productId, kind: 'pal', items: V5_PALS }), mineOf(subjectId, 'pal')]);
    if (got.missing) return { on: false, mine: null, total: 0, pals: null };
    const total = [...got.counts.values()].reduce((sum, n) => sum + n, 0);
    // 몇 사람뿐일 때는 누가 골랐는지 짐작할 수 있어 나눈 수를 주지 않는다.
    return { on: true, mine: mine.items?.[0] || null, total, pals: total < V5_PICK_LIMITS.palFrom ? null : Object.fromEntries(V5_PALS.map(pal => [pal, got.counts.get(pal) || 0])) };
  }
  async function stars({ subjectId }) {
    const got = await repo.mine({ productId, subjectId, kind: 'star' });
    return got.missing ? { on: false, stars: [] } : { on: true, stars: got.items };
  }
  const flip = async ({ subjectId, kind, item, on, most }) => saved(on ? await repo.add({ productId, subjectId, kind, item, most }) : await repo.drop({ productId, subjectId, kind, item }));
  return {
    votes, pals, stars,
    async vote({ subjectId, body }) {
      const { what, on } = onlyKeys(body, ['what', 'on'], 'invalid_pick'), item = typeof what === 'string' ? what.normalize('NFC') : '';
      if (!NEXT.test(item) || typeof on !== 'boolean') throw bad();
      if (on) await gate.assertCanWrite(subjectId);
      await flip({ subjectId, kind: 'next', item, on, most: V5_PICK_LIMITS.next });
      return votes({ subjectId, what: item });
    },
    async pickPal({ subjectId, body }) {
      const { pal } = onlyKeys(body, ['pal'], 'invalid_pick');
      if (pal !== null && !V5_PALS.includes(pal)) throw bad();
      if (pal) await gate.assertCanWrite(subjectId);
      saved(pal ? await repo.add({ productId, subjectId, kind: 'pal', item: pal, most: 1, only: true }) : await repo.drop({ productId, subjectId, kind: 'pal' }));
      return pals({ subjectId });
    },
    async star({ subjectId, body }) {
      const { key, on } = onlyKeys(body, ['key', 'on'], 'invalid_pick');
      if (typeof key !== 'string' || !STAR.test(key) || typeof on !== 'boolean') throw bad();
      await flip({ subjectId, kind: 'star', item: key, on, most: V5_PICK_LIMITS.star });
      return { key, on };
    }
  };
}

export function createV5PicksHandler({ service, ...options }) {
  const read = { method: 'GET', limit: 'v5PostRead' }, write = { method: 'PUT', limit: 'v5PostWrite' };
  return createV5RouteHandler({ ...options, name: 'v5-picks', routes: [
    { ...read, path: /^\/api\/v5\/next-votes$/, guest: true, run: ({ subjectId, query }) => service.votes({ subjectId, what: query('what') }) },
    { ...write, path: /^\/api\/v5\/next-votes$/, run: service.vote },
    { ...read, path: /^\/api\/v5\/pals$/, guest: true, run: service.pals },
    { ...write, path: /^\/api\/v5\/pals$/, run: service.pickPal },
    { ...read, path: /^\/api\/v5\/stars$/, run: service.stars },
    { ...write, path: /^\/api\/v5\/stars$/, run: service.star }
  ] });
}
