// #3376 러비들이 멈춘 초: 같은 공연을 찍은 영상들에서 러비들이 가장 많이 멈춘 자리 셋.
// · 공개하고 둘러보기에 소개한 트리의 순간만 센다. 나만 보기 · 숨김 · 제재 · 탈퇴 대기 · 차단 · 내가 가린 것은 빠진다.
// · 몇 초인지와 몇 사람인지만 준다. 누구인지, 한마디, 메모는 주지 않는다.
// · v5_taps(첫눈 놀이에서 누른 초)와는 다른 것이다. 여기는 트리에 담은 순간이다.
import { ApiError } from './errors.js';
import { publicTreeKey as keyOf } from './public-trees.js';
import { stoppedAt } from './v5-kin-service.js';
import { createV5RouteHandler } from './v5-member-post.js';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';

export const V5_STOPS_LIMITS = Object.freeze({ videos: 60, within: 3, shown: 3, trees: 60, rows: 20000, perTree: 100, keepMs: 60_000, kept: 200 });
const VIDEO = /^[A-Za-z0-9_-]{11}$/;

/** 영상:차이,영상:차이 … 차이는 그 영상의 초에서 뺄 값(노래의 처음을 맞추는 값)이다. */
export function readVideos(value, most = V5_STOPS_LIMITS.videos) {
  const out = new Map();
  for (const part of String(value || '').split(',')) {
    const [id, gap = '0', more] = part.split(':');
    if (!VIDEO.test(id) || more !== undefined || !/^-?\d{1,5}(?:\.\d{1,3})?$/.test(gap)) throw new ApiError(400, 'invalid_videos', '영상을 확인해 주세요.');
    out.set(id, Number(gap));
  }
  if (out.size > most) throw new ApiError(400, 'invalid_videos', `영상은 ${most}개까지예요.`);
  return out;
}
/** [{ at, who }] 를 앞뒤 3초씩 모아 사람이 많은 자리부터 most 개 준다. 차례로 한 번씩만 훑어, 순간이 많아도 느려지지 않는다. */
export function gatherStops(rows, { within = V5_STOPS_LIMITS.within, most = V5_STOPS_LIMITS.shown } = {}) {
  const out = [];
  let left = [...rows].sort((a, b) => a.at - b.at);
  while (left.length && out.length < most) {
    const met = new Map();
    let best = { n: 0 }, from = 0, to = 0;
    for (const row of left) {
      for (; to < left.length && left[to].at - row.at <= within; to += 1) met.set(left[to].who, (met.get(left[to].who) || 0) + 1);
      for (; row.at - left[from].at > within; from += 1) {
        const n = met.get(left[from].who) - 1;
        if (n) met.set(left[from].who, n); else met.delete(left[from].who);
      }
      if (met.size > best.n) best = { n: met.size, at: row.at, from, to };
    }
    out.push({ at: Math.round(best.at * 10) / 10, n: best.n });
    left = [...left.slice(0, best.from), ...left.slice(best.to)];
  }
  return out;
}

export function createV5StopsService({ repo, communityRepo, productId, now = () => Date.now(), limits = V5_STOPS_LIMITS }) {
  if (!repo || !communityRepo) throw new Error('v5 stops repos are required');
  const kept = new Map();
  // 누가 묻든 같은 재료는 1분 동안 한 번만 읽는다. 볼 수 있는지는 물을 때마다 다시 본다.
  function material(videoIds) {
    const key = [...videoIds].sort().join(), at = new Date(now()).getTime(), had = kept.get(key);
    if (had && at - had.at < limits.keepMs) return had.work;
    const work = (async () => {
      const trees = await repo.candidates({ productId, videoIds, trees: limits.trees, rows: limits.rows, perTree: limits.perTree });
      const rows = trees.length ? await repo.stops({ productId, trees }) : [], wanted = new Set(videoIds), stops = new Map();
      for (const row of rows) {
        const videoId = youtubeIdFrom(row.url || ''), second = wanted.has(videoId) && row.mark?.whole !== true ? stoppedAt(row, row.mark) : null;
        if (second === null || second < 1) continue;
        const tree = keyOf(row);
        if (!stops.has(tree)) stops.set(tree, []);
        stops.get(tree).push({ momentId: row.momentId, videoId, second });
      }
      return { shareIds: trees.map(tree => tree.shareId), stops };
    })();
    if (kept.size >= limits.kept) kept.delete(kept.keys().next().value);
    kept.delete(key);
    kept.set(key, { at, work });
    work.catch(() => kept.delete(key));
    return work;
  }
  return {
    async stops({ subjectId, videos }) {
      const gaps = readVideos(videos, limits.videos), { shareIds, stops } = await material([...gaps.keys()]);
      if (!stops.size) return { on: true, spots: [] };
      const shares = await communityRepo.listPublicTagShares({ productId, viewerSubjectId: subjectId, treeShareIds: shareIds, limit: limits.trees }), rows = [];
      for (const share of shares) {
        if (share.viewerHiddenTree || share.viewerHiddenOwner) continue;
        const away = new Set([...(share.hiddenMomentIds || []), ...(share.viewerHiddenMoments || [])]);
        for (const stop of stops.get(keyOf(share)) || []) {
          const at = stop.second - gaps.get(stop.videoId);
          if (!away.has(stop.momentId)) rows.push({ at, who: share.subjectId });
        }
      }
      return { on: true, spots: gatherStops(rows, { within: limits.within, most: limits.shown }) };
    }
  };
}

export function createV5StopsHandler({ service, ...options }) {
  return createV5RouteHandler({ ...options, name: 'v5-stops', routes: [
    { method: 'GET', path: /^\/api\/v5\/stops$/, guest: true, limit: 'v5StopsRead', run: ({ subjectId, query }) => service.stops({ subjectId, videos: query('videos') }) }
  ] });
}