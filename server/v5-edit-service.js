// #3376 내 편집과 방송국(디자인 11판 vip/edit.js · onair.js): 고른 카메라 차례를 이름 붙여 저장하고, 열어 둔 것을 방송국에 보인다.
// 영상도 소리도 저장하지 않는다. "노래 몇 초에 어느 영상"의 차례뿐이다.
import { ApiError } from './errors.js';
import { cleanText, createV5RouteHandler, makePostId, onlyKeys, switchOn, workspaceRequired } from './v5-member-post.js';

export const V5_EDIT_LIMITS = Object.freeze({ title: 30, song: 60, perMember: 200, list: 200, stageList: 60, heartsPerMember: 5000 });
const VIDEO = /^[A-Za-z0-9_-]{11}$/, ID = /^ed\.[A-Za-z0-9_-]{24}$/;
// 0.1초 단위의 자리~영상 을 점으로 잇고, 끝나는 자리로 맺는다. 컷은 여든 개까지다.
export const V5_CUT = /^\d{1,5}~[A-Za-z0-9_-]{11}(?:\.\d{1,5}~[A-Za-z0-9_-]{11}){0,79}\.\d{1,5}$/;
const unavailable = () => new ApiError(503, 'v5_edits_unavailable', '아직 편집을 저장할 수 없어요.');
const notFound = () => new ApiError(404, 'edit_not_found', '편집을 찾을 수 없어요.');
const bad = (message = '보낸 값을 확인해 주세요.') => new ApiError(400, 'invalid_edit', message);
const shown = ({ id, stage, title, song, cut, updatedAt, hearts }) => ({ id, stage, title, song, cut, at: updatedAt, hearts });
const mineOf = row => ({ ...shown(row), open: row.open, ...(row.hiddenAt ? { hidden: true } : {}) });

export function createV5EditService({ repo, gate, report, autoModeration = null, productId, makeId = () => makePostId('ed.') }) {
  if (!repo || !gate) throw new Error('v5 edits repo and gate are required');
  const stageOf = stage => { if (stage && !VIDEO.test(stage)) throw bad('공연 영상을 확인해 주세요.'); return stage || null; };
  return {
    async mine({ subjectId, stage }) {
      const got = await repo.mine({ productId, subjectId, stage: stageOf(stage), limit: V5_EDIT_LIMITS.list });
      return got.missing ? { on: false, edits: [] } : { on: true, edits: got.rows.map(mineOf) };
    },
    // 손님에게는 회원의 글을 주지 않는다(발견 목록과 같은 규칙). 켜졌는지만 답한다.
    async casts({ subjectId, stage }) {
      const which = stageOf(stage);
      const got = await repo.casts({ productId, viewerSubjectId: subjectId, stage: which, limit: !subjectId ? 1 : which ? V5_EDIT_LIMITS.stageList : V5_EDIT_LIMITS.list });
      if (got.missing) return { on: false, casts: [] };
      if (!subjectId) return { on: true, casts: [] };
      const { people, hiddenPosts } = await gate.look(subjectId, got.rows.map(row => row.subjectId));
      return { on: true, casts: got.rows.filter(row => people.has(row.subjectId) && !hiddenPosts.has(row.id))
        .map(row => ({ ...shown(row), ...people.get(row.subjectId), mine: row.subjectId === subjectId, hearted: row.hearted })) };
    },
    // id 가 있으면 내 것을 고친다(이름 · 차례 · 열기). 없으면 새로 둔다.
    async save({ subjectId, body }) {
      const { id = null, stage, title = '', song = '', cut, open } = onlyKeys(body, ['id', 'stage', 'title', 'song', 'cut', 'open'], 'invalid_edit');
      if (id !== null && (typeof id !== 'string' || !ID.test(id))) throw bad();
      if (typeof stage !== 'string' || !VIDEO.test(stage) || typeof cut !== 'string' || !V5_CUT.test(cut) || typeof open !== 'boolean') throw bad();
      const name = cleanText(song, V5_EDIT_LIMITS.song, { code: 'invalid_edit', what: '노래 이름' }), label = cleanText(title, V5_EDIT_LIMITS.title, { code: 'invalid_edit', what: '이름' });
      const row = { title: label || Array.from(name).slice(0, V5_EDIT_LIMITS.title).join('').slice(0, V5_EDIT_LIMITS.title), cut, open };
      if (open) await gate.assertCanWrite(subjectId);
      const got = id ? await repo.change({ productId, id, subjectId, ...row }) : await repo.add({ productId, id: makeId(), subjectId, stage, song: name, ...row, most: V5_EDIT_LIMITS.perMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.gone) throw notFound();
      if (got.hidden) throw new ApiError(409, 'edit_hidden', '운영에서 가린 편집은 고칠 수 없어요.');
      if (got.full) throw new ApiError(409, 'too_many_edits', '저장할 수 있는 편집 수를 넘었어요.');
      if (got.row.open) autoModeration?.reviewPost(got.row.id);
      return { edit: mineOf(got.row) };
    },
    async remove({ subjectId, id }) {
      const got = await repo.remove({ productId, subjectId, id });
      if (got.missing) throw unavailable();
      return { removed: got.removed };
    },
    async heart({ subjectId, id, body }) {
      const on = switchOn(body), row = await repo.find({ productId, id });
      // 거두기는 볼 수 없게 된 것에서도 된다. 수는 볼 수 있을 때만 준다.
      const seen = !!row?.open && await gate.canSee(subjectId, row);
      if (!row || (on && !seen)) throw notFound();
      if (row.subjectId === subjectId) throw new ApiError(400, 'cannot_heart_own_edit', '내 방송에는 공감할 수 없어요.');
      if (on) await gate.assertCanWrite(subjectId);
      const got = await repo.heart({ productId, id, subjectId, on, most: V5_EDIT_LIMITS.heartsPerMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.gone) throw notFound();
      if (got.full) throw new ApiError(409, 'too_many_hearts', '공감할 수 있는 수를 넘었어요.');
      return { id, on, hearts: seen ? got.hearts : 0 };
    },
    async report({ subjectId, id, body }) {
      const row = await repo.find({ productId, id });
      if (!row?.open || !await gate.canSee(subjectId, row)) throw notFound();
      if (row.subjectId === subjectId) throw new ApiError(400, 'cannot_report_own_edit', '내 방송은 신고할 수 없어요.');
      return report({ subjectId, row, body });
    }
  };
}

// /api/v5/edits 내 것 · /api/v5/casts 방송국
export function createV5EditHandler({ service, ...options }) {
  const one = ({ subjectId, params, body }) => ({ subjectId, id: params[0], body });
  return createV5RouteHandler({ ...options, name: 'v5-edit', routes: [
    { method: 'GET', path: /^\/api\/v5\/edits$/, limit: 'v5PostRead', run: ({ subjectId, query }) => service.mine({ subjectId, stage: query('stage') }) },
    { method: 'PUT', path: /^\/api\/v5\/edits$/, limit: 'v5PostWrite', run: service.save },
    { method: 'DELETE', path: /^\/api\/v5\/edits\/(ed\.[A-Za-z0-9_-]{24})$/, limit: 'v5PostWrite', run: input => service.remove(one(input)) },
    { method: 'GET', path: /^\/api\/v5\/casts$/, guest: true, limit: 'v5PostRead', run: ({ subjectId, query }) => service.casts({ subjectId, stage: query('stage') }) },
    { method: 'PUT', path: /^\/api\/v5\/casts\/(ed\.[A-Za-z0-9_-]{24})\/heart$/, limit: 'v5PostWrite', run: input => service.heart(one(input)) },
    { method: 'POST', path: /^\/api\/v5\/casts\/(ed\.[A-Za-z0-9_-]{24})\/reports$/, limit: 'v5PostReport', status: 201, run: input => service.report(one(input)) }
  ] });
}
