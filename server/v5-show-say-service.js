// #3376 공연 속마음(디자인 11판 vip/says9.js): 공연 하나에 회원마다 한마디. [모두에게 보이기]를 켠 것만 온다.
// · [나만 보기] 속마음은 받지 않는다. 약속한 칸(show · text · feel)이 아니면 거절한다. 나만 보기로 돌리면 화면이 삭제를 부른다.
// · 캐릭터의 속마음은 화면의 파일에만 있다. 여기서 주는 것은 모두 회원의 것이고 from 이 'member' 다.
// · 표가 아직 없으면 읽기는 { on: false }, 쓰기는 503 이다.
import { ApiError } from './errors.js';
import { cleanText, createV5RouteHandler, makePostId, onlyKeys, switchOn, workspaceRequired } from './v5-member-post.js';

export const V5_SAY_FEELS = Object.freeze(['설렘', '웃음', '뭉클', '멋짐', '귀여움']);
export const V5_SAY_LIMITS = Object.freeze({ text: 300, show: 200, list: 300, perMember: 1000, heartsPerMember: 5000 });
const unavailable = () => new ApiError(503, 'v5_says_unavailable', '아직 속마음을 보일 수 없어요.');
const notFound = () => new ApiError(404, 'say_not_found', '속마음을 찾을 수 없어요.');

/** 공연의 이름표: 노래|방송|날짜. */
export function cleanShow(value) {
  const show = cleanText(value, V5_SAY_LIMITS.show, { code: 'invalid_show', what: '공연 이름' });
  const parts = show.split('|');
  if (show.length < 3 || parts.length < 3 || !parts[0].trim()) throw new ApiError(400, 'invalid_show', '공연을 확인해 주세요.');
  return show;
}

export function createV5ShowSayService({ repo, gate, report, autoModeration = null, productId, makeId = () => makePostId('sy.') }) {
  if (!repo || !gate) throw new Error('v5 show say repo and gate are required');
  const mineOf = row => row ? { id: row.id, text: row.text, feel: row.feel, at: row.createdAt, edited: row.updatedAt, hearts: row.hearts || 0, ...(row.hiddenAt ? { hidden: true } : {}) } : null;
  return {
    async list({ subjectId, show }) {
      const showKey = cleanShow(show);
      const got = await repo.list({ productId, showKey, viewerSubjectId: subjectId, limit: subjectId ? V5_SAY_LIMITS.list : 1 });
      if (got.missing) return { on: false, says: [], mine: null };
      // 손님에게는 회원의 글을 주지 않는다(발견 목록과 같은 규칙). 켜졌는지만 답한다.
      if (!subjectId) return { on: true, says: [], mine: null };
      const others = got.rows.filter(row => row.subjectId !== subjectId);
      const { people, hiddenPosts } = await gate.look(subjectId, others.map(row => row.subjectId));
      return {
        on: true,
        mine: mineOf(got.mine),
        says: others.filter(row => people.has(row.subjectId) && !hiddenPosts.has(row.id)).map(row => ({
          id: row.id, from: 'member', ...people.get(row.subjectId), text: row.text, feel: row.feel, at: row.createdAt, hearts: row.hearts, hearted: row.hearted
        }))
      };
    },
    async save({ subjectId, body }) {
      onlyKeys(body, ['show', 'text', 'feel'], 'invalid_say');
      const showKey = cleanShow(body.show);
      const text = cleanText(body.text, V5_SAY_LIMITS.text, { lines: true, code: 'invalid_say', what: '속마음' });
      if (!text) throw new ApiError(400, 'invalid_say', '속마음을 한 줄 적어 주세요.');
      const feel = body.feel ?? '';
      if (feel !== '' && !V5_SAY_FEELS.includes(feel)) throw new ApiError(400, 'invalid_say', '느낌을 확인해 주세요.');
      await gate.assertCanWrite(subjectId);
      const got = await repo.save({ productId, id: makeId(), subjectId, showKey, text, feel, most: V5_SAY_LIMITS.perMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.hidden) throw new ApiError(409, 'say_hidden', '운영에서 가린 속마음은 고칠 수 없어요.');
      if (got.full) throw new ApiError(409, 'too_many_says', '보일 수 있는 속마음 수를 넘었어요.');
      autoModeration?.reviewPost(got.row.id);
      return { mine: mineOf(got.row) };
    },
    async remove({ subjectId, show }) {
      const got = await repo.remove({ productId, subjectId, showKey: cleanShow(show) });
      if (got.missing) throw unavailable();
      return { removed: got.removed };
    },
    async heart({ subjectId, id, body }) {
      const on = switchOn(body), row = await repo.find({ productId, id });
      // 거두기는 볼 수 없게 된 글에서도 된다.
      if (!row || (on && !await gate.canSee(subjectId, row))) throw notFound();
      if (row.subjectId === subjectId) throw new ApiError(400, 'cannot_heart_own_say', '내 속마음에는 공감할 수 없어요.');
      if (on) await gate.assertCanWrite(subjectId);
      const got = await repo.heart({ productId, id, subjectId, on, most: V5_SAY_LIMITS.heartsPerMember });
      if (got.missing) throw unavailable();
      if (got.noWorkspace) throw workspaceRequired();
      if (got.gone) throw notFound();
      if (got.full) throw new ApiError(409, 'too_many_hearts', '공감할 수 있는 수를 넘었어요.');
      return { id, on, hearts: got.hearts };
    },
    async report({ subjectId, id, body }) {
      const row = await repo.find({ productId, id });
      if (!row || !await gate.canSee(subjectId, row)) throw notFound();
      if (row.subjectId === subjectId) throw new ApiError(400, 'cannot_report_own_say', '내 속마음은 신고할 수 없어요.');
      return report({ subjectId, row, body });
    }
  };
}

// /api/v5/show-says · /<번호>/heart · /<번호>/reports
export function createV5ShowSayHandler({ service, ...options }) {
  return createV5RouteHandler({ ...options, name: 'v5-show-say', routes: [
    { method: 'GET', path: /^\/api\/v5\/show-says$/, guest: true, limit: 'v5PostRead', run: ({ subjectId, query }) => service.list({ subjectId, show: query('show') }) },
    { method: 'PUT', path: /^\/api\/v5\/show-says$/, limit: 'v5SaySave', run: ({ subjectId, body }) => service.save({ subjectId, body }) },
    { method: 'DELETE', path: /^\/api\/v5\/show-says$/, limit: 'v5PostWrite', run: ({ subjectId, query }) => service.remove({ subjectId, show: query('show') }) },
    { method: 'PUT', path: /^\/api\/v5\/show-says\/(sy\.[A-Za-z0-9_-]{24})\/heart$/, limit: 'v5PostWrite', run: ({ subjectId, params, body }) => service.heart({ subjectId, id: params[0], body }) },
    { method: 'POST', path: /^\/api\/v5\/show-says\/(sy\.[A-Za-z0-9_-]{24})\/reports$/, limit: 'v5PostReport', status: 201, run: ({ subjectId, params, body }) => service.report({ subjectId, id: params[0], body }) }
  ] });
}
