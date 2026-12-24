// #3063 순위·목록 시험 자료: 공개 목록 길(공개 트리·나라·사람·순간·순간별 수·즐겨찾기)을 고정 자료로 답한다.
// 서버가 비공개·숨김·차단·제재를 이미 뺀 결과라는 가정이다. 나머지 길(로그인·팔로우·가림)은 시험 서버가 그대로 답한다.
const key = (n) => 'share' + String(n).padStart(20, '0');
const video = (n) => 'vid' + String(n).padStart(8, '0');
export const LAND_POINTS = ['KR', 'JP', 'TW', 'CN', 'HK', 'VN', 'TH', 'PH', 'MY', 'SG', 'ID', 'US', 'MX', 'BR', 'FR', 'DE', 'GB', 'ES', 'IT', 'NL'];
const NOTES = ['카리나 무대에서 웃는 순간', '고양이가 창밖을 보는 장면', '야구 끝내기 홈런', '라이브 마지막 후렴', '드라마 마지막 장면', '정국 직캠 첫 소절', '여행 첫날 바다', '피아노 연주 도입부'];
// 트리 열둘: 앞의 다섯은 한 사람(tester_b)의 것이다. hearts 는 순간마다 받은 마음.
export function listData({ trees = 12, hearts = true, perTree = 5 } = {}) {
  return Array.from({ length: trees }, (_, i) => {
    const who = i < 5 ? 'tester_b' : 'lovee_' + String(i).padStart(2, '0');
    return {
      key: key(i), who, name: ['무대 모음', '하루의 고양이', '끝내기 모음', '라이브 모음', '드라마 명장면', '직캠 모음'][i % 6] + ' ' + (i + 1), land: LAND_POINTS[i % LAND_POINTS.length],
      week: hearts ? Math.max(0, 9 - i) : 0, at: new Date(Date.UTC(2026, 11, 20 - i)).toISOString(),
      moments: Array.from({ length: perTree }, (_, j) => ({ id: 'mo-' + i + '-' + j, videoId: video(i * 10 + j), note: NOTES[(i + j) % NOTES.length], start: 5 + j * 7, hearts: hearts && j < 2 ? Math.max(0, 40 - i * 3 - j) : 0 , at: new Date(Date.UTC(2026, 11, 20 - i, 9 - j)).toISOString()}))
    };
  });
}
const momentOf = (t, m) => ({ id: m.id, videoId: m.videoId, shareId: t.key, treeTitle: t.name, title: '영상 ' + m.videoId, ...(m.tall ? { thumbnail: 'https://i.ytimg.com/vi/' + m.videoId + '/oardefault.jpg' } : {}), note: m.note, startSeconds: m.start, endSeconds: m.start + 8, owner: { handle: t.who }, createdAt: m.at });
const cardOf = (t) => ({
  shareId: t.key, title: t.name, subject: '', momentCount: t.moments.length, lastActivityAt: t.at, owner: { handle: t.who },
  cover: { momentId: t.moments[0].id, title: '', url: 'https://www.youtube.com/watch?v=' + t.moments[0].videoId }, stats: { favorites: t.week, hearts: 0, comments: 0, weeklyFavorites: t.week }
});
// ctx 의 모든 쪽에 답을 건다. state.fail 이 참이면 공개 목록 길이 500 으로 답한다. state.calls 에 물은 길을 적는다.
export async function mockLists(ctx, data) {
  const state = { fail: false, calls: [], stars: new Set(), data };
  const counts = () => { const n = new Map(); for (const t of state.data) n.set(t.land, (n.get(t.land) || 0) + 1); return n; };
  await ctx.route(/\/api\/(community\/(shares|moment-stats|regions|people|me\/favorites|ranks)|public\/moments|v5\/lovees)([/?]|$)/, async (r) => {
    const req = r.request(), url = new URL(req.url()), path = url.pathname, q = url.searchParams;
    const send = (body, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    state.calls.push(req.method() + ' ' + path + url.search);
    if (state.fail) return send({ error: { code: 'test_failure' } }, 500);
    const region = String(q.get('region') || '').toUpperCase(), rows = state.data.filter((t) => !region || t.land === region);
    const order = q.get('sort') === 'popular' ? (a, b) => b.week - a.week : (a, b) => (a.at < b.at ? 1 : -1);
    // #3063 서버 순위 수: 순간의 마음(전체·오늘·이번 주) · 트리의 오늘 표 · 러비의 기간별 팔로워. 옛 서버(404)는 state.noRanks 로 흉내 낸다.
    if (path === '/api/community/ranks') {
      if (state.noRanks) return send({ error: { code: 'not_found' } }, 404);
      const kind = q.get('kind') || 'moments', k = q.get('span') || 'all';
      const pick = (m) => k === 'all' ? m.hearts : k === 'today' ? Math.floor(m.hearts / 4) : Math.floor(m.hearts / 2);
      if (kind === 'moments') return send({ items: state.data.flatMap((t) => t.moments.map((m) => ({ shareId: t.key, momentId: m.id, hearts: pick(m), handle: t.who }))).filter((x) => x.hearts > 0).sort((a, b) => b.hearts - a.hearts || (a.shareId < b.shareId ? -1 : 1) || (a.momentId < b.momentId ? -1 : 1)) });
      if (kind === 'trees') return send({ items: state.data.filter((t) => t.week > 0).map((t) => ({ shareId: t.key, votes: Math.max(0, t.week - 1) })).filter((x) => x.votes > 0).sort((a, b) => b.votes - a.votes) });
      const who = [...new Set(state.data.map((t) => t.who))].map((w, i) => ({ handle: w, followers: Math.max(0, k === 'today' ? 6 - i - 1 : 6 - i), trees: state.data.filter((t) => t.who === w).length })).filter((x) => x.followers > 0);
      return send({ items: who.sort((a, b) => b.followers - a.followers || b.trees - a.trees || String(a.handle).localeCompare(String(b.handle))) });
    }
    if (path === '/api/community/regions') return send({ countries: [...counts()].map(([code, count]) => ({ code: code.toLowerCase(), count })), totalTrees: state.data.length });
    if (path === '/api/community/me/favorites') return send({ shareIds: [...state.stars] });
    if (path === '/api/v5/lovees') return send({ lovees: [...new Set(state.data.map((t) => t.who))].map((who, i) => ({ handle: who, followers: Math.max(0, 6 - i), trees: state.data.filter((t) => t.who === who).length })) });
    if (path === '/api/community/people') return send({ items: [...new Map(rows.slice().sort(order).map((t) => [t.who, t])).values()].map((t) => ({ owner: { handle: t.who }, card: cardOf(t) })), nextCursor: null });
    if (path === '/api/public/moments') {
      const only = q.get('shareId'), owner = q.get('owner'), many = q.get('shareIds')?.split(','), each = Number(q.get('each'));
      if (many) return send({ items: many.flatMap((id) => rows.filter((t) => t.key === id).flatMap((t) => t.moments.slice(0, each).map((m) => momentOf(t, m)))), each });
      return send({ items: rows.filter((t) => (!only || t.key === only) && (!owner || t.who === owner)).flatMap((t) => t.moments.map((m) => momentOf(t, m))).slice(0, Number(q.get('limit')) || 30) });
    }
    const statsOf = (t) => t.moments.map((m) => ({ momentId: m.id, hearts: m.hearts, comments: 0, hearted: false }));
    if (path === '/api/community/moment-stats') { const ids = q.get('shareIds').split(','); return send({ shares: Object.fromEntries(state.data.filter((t) => ids.includes(t.key)).map((t) => [t.key, statsOf(t)])) }); }
    const one = /^\/api\/community\/shares\/([^/]+)\/(moments|favorite)$/.exec(path);
    if (one && one[2] === 'favorite') { req.method() === 'PUT' ? state.stars.add(one[1]) : state.stars.delete(one[1]); return send({ stats: { favorites: 1 } }); }
    if (one) return send({ stats: statsOf(state.data.find((t) => t.key === one[1]) || { moments: [] }) });
    if (path === '/api/community/shares') return send({ items: rows.slice().sort(order).slice(0, 24).map(cardOf), nextCursor: null, totalVisible: rows.length });
    return r.fallback();
  });
  return state;
}
