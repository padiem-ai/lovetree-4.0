// #3213 취향 닮은 러비 찾기(5.1): 같은 영상의 앞뒤 3초에 멈춘 러비를 겹친 수가 많은 차례로 넷까지.
// · 참여를 켠 러비끼리만 견준다. 나도 켜야 본다. 끄면 다음 물음부터 바로 빠진다(결과를 따로 두지 않는다).
// · 볼 수 있는 트리는 공개 목록과 같은 질의(listPublicTagShares)가 정한다: 나만 보기 · 소개를 끈 트리 · 거둔 공유 · 운영 숨김 ·
//   제재 · 탈퇴 대기 · 양쪽 차단이 빠지고, 내가 가린 트리 · 순간 · 사람도 뺀다.
// · 메모와 느낌은 읽지도 주지도 않는다. 응답은 별명 · 공유 번호 · 영상 · 두 사람이 멈춘 초뿐이다.
import { ApiError } from './errors.js';
import { ROLE_AI_CUSTOMER, ROLE_TESTER, ROLE_UNKNOWN } from './admin-roles.js';
import { publicTreeKey as keyOf } from './public-trees.js';
import { characterField } from './handles.js';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';

export const V5_KIN_LIMITS = Object.freeze({ people: 4, within: 3, shown: 8, spots: 1000, owners: 16, trees: 40, perTree: 200, rows: 20000, myTrees: 50 });

// 화면(server-api.js 의 rangeOf)과 같은 규칙: 5 에서 정한 소수점 구간이 기록과 맞으면 그 멈춘 초를, 아니면 구간의 처음을 쓴다.
// 정한 초가 없는 영상 전체는 멈춘 곳이 아니라서 null 이다.
export function stoppedAt(moment, mark) {
  const s = Number.isInteger(moment?.startSeconds) ? moment.startSeconds : null, e = Number.isInteger(moment?.endSeconds) ? moment.endSeconds : null;
  if (mark?.out === true || (s === null && e === null)) return null;
  const { start, hit, end } = mark || {};
  const same = Number.isFinite(start) && Number.isFinite(end) && mark.whole !== true
    && Math.floor(start) === (s ?? 0) && Math.max(Math.floor(start) + 1, Math.ceil(end)) === e;
  if (!same) return s ?? 0;
  return Number.isFinite(hit) && hit >= start && hit < end ? hit : start;
}

export function createV5KinService({ repo, consentsRepo, communityRepo, handleRepo, admin = null, productId, limits = V5_KIN_LIMITS }) {
  if (!repo || !consentsRepo || !communityRepo) throw new Error('v5 kin repos are required');

  // 트리마다 [{ videoId, second }]. 같은 영상의 같은 초는 한 번만 센다.
  async function stopsOf(shares, idsOf = () => null) {
    const out = new Map(shares.map(share => [keyOf(share), new Map()])), away = new Map(shares.map(share => [keyOf(share), new Set(share.viewerHiddenMoments || [])]));
    for (const row of await repo.stops({ productId, trees: shares.map(share => ({ subjectId: share.subjectId, treeId: share.treeId, momentIds: idsOf(share) })) })) {
      const key = keyOf(row), videoId = youtubeIdFrom(row.url || ''), second = videoId ? stoppedAt(row, row.mark) : null;
      if (second !== null && !away.get(key).has(row.momentId)) out.get(key).set(videoId + ' ' + second, { videoId, second });
    }
    return out;
  }
  // 시험 계정 · AI 회원 · 역할을 읽지 못한 계정은 러비로 세지 않는다.
  async function realOwners(ids) {
    if (!admin) return new Set(ids);
    let roles;
    try {
      roles = typeof admin.rolesFor === 'function' ? await admin.rolesFor({ productId, subjectIds: ids }, { unknownOnFailure: true })
        : new Map(await Promise.all(ids.map(async id => [id, await admin.roleFor({ productId, subjectId: id }, { unknownOnFailure: true })])));
    } catch { return new Set(); }
    return new Set(ids.filter(id => roles.has(id) && ![ROLE_TESTER, ROLE_AI_CUSTOMER, ROLE_UNKNOWN].includes(roles.get(id))));
  }

  return {
    async kin({ subjectId }) {
      if (!subjectId) throw new ApiError(401, 'auth_required', '로그인이 필요해요.');
      const prefs = await consentsRepo.getMatchPrefs({ productId, subjectId });
      if (prefs.matchOn !== true) return { on: false, trees: 0, people: [] };
      const picked = new Set(prefs.treeIds || []);
      const own = !picked.size ? [] : (await communityRepo.listPublicTagShares({ productId, viewerSubjectId: null, ownerSubjectId: subjectId, limit: 400 }))
        .filter(share => share.subjectId === subjectId && picked.has(share.treeId)).slice(0, limits.myTrees);
      if (!own.length) return { on: true, trees: 0, people: [] };
      const mine = new Map();
      for (const list of (await stopsOf(own)).values()) for (const spot of list.values()) if (mine.size < limits.spots) mine.set(spot.videoId + ' ' + spot.second, spot);
      const nobody = { on: true, trees: own.length, people: [] };
      if (!mine.size) return nobody;
      const found = await repo.candidates({ productId, subjectId, spots: [...mine.values()], owners: limits.owners, trees: limits.trees, rows: limits.rows, perTree: limits.perTree });
      if (!found.length) return nobody;
      const asked = new Map(found.map(row => [keyOf(row), row.momentIds]));
      const shares = (await communityRepo.listPublicTagShares({ productId, viewerSubjectId: subjectId, treeShareIds: found.map(row => row.shareId), limit: limits.trees }))
        .filter(share => asked.has(keyOf(share)) && share.subjectId !== subjectId && !share.viewerHiddenTree && !share.viewerHiddenOwner);
      if (!shares.length) return nobody;
      const ids = [...new Set(shares.map(share => share.subjectId))];
      const [stops, real, handles] = await Promise.all([stopsOf(shares, share => asked.get(keyOf(share))), realOwners(ids), handleRepo.handlesFor({ productId, subjectIds: ids })]);
      const away = new Set(shares.flatMap(share => share.viewerHiddenOwnerItems || []).map(item => String(item).toLowerCase()));      // 시험용 저장소는 가린 사람을 별명으로 준다
      const byVideo = new Map();
      for (const spot of mine.values()) { if (!byVideo.has(spot.videoId)) byVideo.set(spot.videoId, []); byVideo.get(spot.videoId).push(spot.second); }
      const people = new Map(), faces = new Map();      // 고른 캐릭터는 별명 곁에만, 고르지 않았으면 칸이 없다
      for (const share of shares) {
        const handle = handles.get(share.subjectId)?.handle || '';
        if (!handle || !real.has(share.subjectId) || away.has(handle.toLowerCase()) || away.has(share.subjectId.toLowerCase())) continue;
        for (const { videoId, second } of stops.get(keyOf(share)).values()) for (const at of byVideo.get(videoId) || []) {
          const gap = Math.abs(at - second);
          if (gap > limits.within) continue;
          // 내 순간 하나는 한 번만 센다. 그 러비가 가까이에 여럿 멈췄으면 가장 가까운 초를 보인다.
          if (!people.has(handle)) { people.set(handle, new Map()); faces.set(handle, characterField(handles.get(share.subjectId)?.characterId)); }
          const met = people.get(handle), key = videoId + ' ' + at, old = met.get(key);
          if (!old || gap < old.gap) met.set(key, { gap, moment: { videoId, mine: at, theirs: second, shareId: share.shareId } });
        }
      }
      return { on: true, trees: own.length, people: [...people]
        .map(([handle, met]) => ({ handle, ...faces.get(handle), count: met.size, moments: [...met.values()].sort((a, b) => a.gap - b.gap).slice(0, limits.shown).map(x => x.moment) }))
        .sort((a, b) => b.count - a.count || (a.handle < b.handle ? -1 : 1)).slice(0, limits.people) };
    }
  };
}
