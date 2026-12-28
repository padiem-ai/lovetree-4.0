// #3376 #3404 내 춤 저장과 공유: 움직임 숫자 · 캐릭터 · 영상 번호만. 영상과 소리는 저장하지 않는다(v5-dance-pack.js 가 확인한다).
// 열어 둔 춤은 번호를 아는 사람이 연다. 남의 춤을 모아 보여 주는 목록은 없다.
import { ApiError } from './errors.js';
import { cleanText, createV5RouteHandler, makePostId, onlyKeys, workspaceRequired } from './v5-member-post.js';
import { readDance, V5_DANCE_LIMITS } from './v5-dance-pack.js';

const unavailable = () => new ApiError(503, 'v5_dances_unavailable', '아직 춤을 저장할 수 없어요.');
const notFound = () => new ApiError(404, 'dance_not_found', '춤을 찾을 수 없어요.');
const bad = () => new ApiError(400, 'invalid_dance', '보낸 값을 확인해 주세요.');
const shown = ({ id, name, video, people, createdAt }) => ({ id, name, video, people, at: createdAt });
const mineOf = row => ({ ...shown(row), open: row.open, bytes: row.bytes, ...(row.hiddenAt ? { hidden: true } : {}) });

export function createV5DanceService({ repo, gate, report, autoModeration = null, productId, makeId = () => makePostId('dn.') }) {
  if (!repo || !gate) throw new Error('v5 dances repo and gate are required');
  const nameOf = value => cleanText(value, V5_DANCE_LIMITS.name, { code: 'invalid_dance', what: '이름' }) || '춤';
  const kept = got => {
    if (got.missing) throw unavailable();
    if (got.noWorkspace) throw workspaceRequired();
    if (got.gone) throw notFound();
    if (got.hidden) throw new ApiError(409, 'dance_hidden', '운영에서 가린 춤은 고칠 수 없어요.');
    if (got.full) throw new ApiError(409, 'too_many_dances', '저장할 수 있는 춤을 다 채웠어요. 안 보는 춤을 먼저 삭제해 주세요.');
    if (got.row.open) autoModeration?.reviewPost(got.row.id);
    return { dance: mineOf(got.row) };
  };
  return {
    async mine({ subjectId }) {
      const got = await repo.mine({ productId, subjectId, limit: V5_DANCE_LIMITS.perMember });
      if (got.missing) return { on: false, dances: [], used: 0, room: 0 };
      return { on: true, dances: got.rows.map(mineOf), used: got.rows.reduce((sum, row) => sum + row.bytes, 0), room: V5_DANCE_LIMITS.bytesPerMember };
    },
    async add({ subjectId, body }) {
      const { name = '', video = '', open = false, z } = onlyKeys(body, ['name', 'video', 'open', 'z'], 'invalid_dance');
      if (typeof open !== 'boolean') throw bad();
      const label = nameOf(name);
      if (open) await gate.assertCanWrite(subjectId);
      const { packed, people, digest } = await readDance({ z, name: label, video });
      return kept(await repo.add({ productId, id: makeId(), subjectId, name: label, video, people, open, pack: packed, digest, most: V5_DANCE_LIMITS.perMember, mostBytes: V5_DANCE_LIMITS.bytesPerMember }));
    },
    async change({ subjectId, id, body }) {
      const { name, open } = onlyKeys(body, ['name', 'open'], 'invalid_dance');
      if ((name === undefined && open === undefined) || (open !== undefined && typeof open !== 'boolean')) throw bad();
      const label = name === undefined ? null : nameOf(name);
      // 나만 보기로 돌리는 것 말고는 남에게 보이는 글이 바뀔 수 있다.
      if (open !== false) await gate.assertCanWrite(subjectId);
      return kept(await repo.change({ productId, id, subjectId, name: label, open: open ?? null }));
    },
    async remove({ subjectId, id }) {
      const got = await repo.remove({ productId, subjectId, id });
      if (got.missing) throw unavailable();
      return { removed: got.removed };
    },
    // 받은 춤 열기. 손님도 열 수 있지만 누가 보냈는지는 주지 않는다(이야기책과 같은 규칙).
    async open({ subjectId, id }) {
      const row = await repo.find({ productId, id }), mine = !!row && row.subjectId === subjectId;
      let person = null;
      if (!mine) {
        if (!row?.open || row.hiddenAt) throw notFound();
        const { people, hiddenPosts } = await gate.look(subjectId, [row.subjectId]);
        person = people.get(row.subjectId);
        if (!person || hiddenPosts.has(id)) throw notFound();
      }
      const pack = await repo.pack({ productId, id });
      if (!pack) throw notFound();
      return { dance: { ...(mine ? mineOf(row) : shown(row)), mine, ...(subjectId && person ? person : {}) }, z: Buffer.from(pack).toString('base64') };
    },
    async report({ subjectId, id, body }) {
      const row = await repo.find({ productId, id });
      if (row?.subjectId === subjectId) throw new ApiError(400, 'cannot_report_own_dance', '내 춤은 신고할 수 없어요.');
      if (!row?.open || !await gate.canSee(subjectId, row)) throw notFound();
      return report({ subjectId, row, body });
    }
  };
}

export function createV5DanceHandler({ service, ...options }) {
  const one = ({ subjectId, params, body }) => ({ subjectId, id: params[0], body }), ITEM = /^\/api\/v5\/dances\/(dn\.[A-Za-z0-9_-]{24})$/;
  // 춤 묶음은 base64 로 온다: 정한 크기의 4/3 과 이름 · 영상의 자리.
  const bodyBytes = Math.ceil(V5_DANCE_LIMITS.packed / 3) * 4 + 4096;
  return createV5RouteHandler({ ...options, bodyBytes, name: 'v5-dance', routes: [
    { method: 'GET', path: /^\/api\/v5\/dances$/, limit: 'v5PostRead', run: service.mine },
    { method: 'POST', path: /^\/api\/v5\/dances$/, limit: 'v5DanceSave', status: 201, run: service.add },
    { method: 'GET', path: ITEM, guest: true, limit: 'v5DanceRead', run: input => service.open(one(input)) },
    { method: 'PUT', path: ITEM, limit: 'v5PostWrite', run: input => service.change(one(input)) },
    { method: 'DELETE', path: ITEM, limit: 'v5PostWrite', run: input => service.remove(one(input)) },
    { method: 'POST', path: /^\/api\/v5\/dances\/(dn\.[A-Za-z0-9_-]{24})\/reports$/, limit: 'v5PostReport', status: 201, run: input => service.report(one(input)) }
  ] });
}
