// #2351 1단계: 관리자가 숨긴 순간 판정 — 공개 읽기가 같은 기준을 쓰게 한다(hidden-share.js와 한 벌).
// 판정 표(lovetree_community_hidden_moments)를 읽는 쪽이 트리 단위로 id 집합을 넘긴다.
// 저장 문서에는 표식을 넣지 않으므로 주인 저장과 상관없다. 표가 아직 없는 배포 구간에서는
// 저장소 메서드가 빈 집합을 돌려줘 숨김 없음으로 동작한다(읽기 쪽 안전망은 각 저장소가 맡는다).

async function callHidden(repo, method, input) {
  if (!repo || typeof repo[method] !== 'function') return null;
  try { return await repo[method](input); }
  catch (error) {
    // 마이그레이션 적용 전 구간(42P01 표 없음·42703 칸 없음)에서는 숨김 없음으로 본다.
    if (error && (error.code === '42P01' || error.code === '42703')) return null;
    throw error;
  }
}

const idSet = value => new Set((Array.isArray(value) ? value : []).filter(id => typeof id === 'string'));

// 트리 하나의 숨긴 순간 id 집합 {subjectId}이나 (subjectId+treeId) 목록으로 한 번에 읽는다.
// 여러 트리를 다루는 곳은 이 함수 하나로 묶어 트리마다 조회하지 않는다.
export async function hiddenMomentIdsForTrees(communityRepo, { productId, trees }) {
  const wanted = (Array.isArray(trees) ? trees : [])
    .filter(tree => tree && typeof tree.subjectId === 'string' && typeof tree.treeId === 'string');
  if (!wanted.length) return new Map();
  const rows = await callHidden(communityRepo, 'listHiddenMoments', { productId, trees: wanted });
  const byTree = new Map();
  for (const tree of wanted) byTree.set(`${tree.subjectId}\0${tree.treeId}`, new Set());
  for (const row of Array.isArray(rows) ? rows : []) {
    const set = byTree.get(`${row.subjectId}\0${row.treeId}`);
    if (set && typeof row.momentId === 'string') set.add(row.momentId);
  }
  return byTree;
}

export async function hiddenMomentIds(communityRepo, { productId, subjectId, treeId }) {
  const rows = await callHidden(communityRepo, 'listHiddenMoments', { productId, trees: [{ subjectId, treeId }] });
  return idSet((Array.isArray(rows) ? rows : []).map(row => row.momentId));
}

// 주인 본인 화면용 — 트리 전체의 숨김 안내(트리 숨김·숨긴 순간 수)를 한 번에 읽는다.
export async function hiddenStatusForTrees(communityRepo, { productId, subjectId, treeIds }) {
  const ids = [...new Set((Array.isArray(treeIds) ? treeIds : []).filter(id => typeof id === 'string'))];
  const status = new Map(ids.map(id => [id, { treeId: id, hidden: false, hiddenMomentCount: 0 }]));
  if (!communityRepo) return status;
  if (typeof communityRepo.listHiddenMomentCounts === 'function') {
    try {
      const rows = await communityRepo.listHiddenMomentCounts({ productId, subjectId, treeIds: ids });
      for (const row of Array.isArray(rows) ? rows : []) {
        const entry = status.get(row.treeId);
        if (entry && Number.isFinite(Number(row.count))) entry.hiddenMomentCount = Number(row.count);
      }
    } catch (error) {
      if (!(error && (error.code === '42P01' || error.code === '42703'))) throw error;
    }
  }
  return status;
}
