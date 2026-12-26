// 트리 공개 상태 메모리 저장소 (2026-11-30 #1813: 행이 없으면 나만 보기). 공개 트리만 Set 에 쌓인다.
export function createMemoryTreeVisibilityRepo() {
  const publicKeys = new Map();
  let version = 0;
  const key = (productId, subjectId, treeId) => [productId, subjectId, treeId].join('\0');
  function publication({ productId, subjectId, treeId }) {
    const current = publicKeys.get(key(productId, subjectId, treeId));
    return current ? { visibility: 'public', version: current } : { visibility: 'private' };
  }
  return {
    async get({ productId, subjectId, treeId }) {
      return publicKeys.has(key(productId, subjectId, treeId)) ? { visibility: 'public', updatedAt: null } : { visibility: 'private', updatedAt: null };
    },
    // 공유 저장소는 마지막 검사와 반영 사이에 다른 쓰기가 끼지 않도록 동기 판정을 쓴다.
    publication,
    async getForModeration(input) { return publication(input); },
    async publicTreeIds({ productId, subjectId, treeIds }) {
      return new Set(treeIds.filter(treeId => publicKeys.has(key(productId, subjectId, treeId))));
    },
    async set({ productId, subjectId, treeId, visibility }, stage = write => write()) {
      const k = key(productId, subjectId, treeId);
      stage(() => {
        if (visibility === 'public') publicKeys.set(k, ++version); else publicKeys.delete(k);
      });
      return visibility;
    },
    // 시험·집계용 읽기(#655 2차). 공개 행이 있는 트리만 돌려준다.
    async publicTrees({ productId }) {
      return [...publicKeys.keys()].map((k) => k.split('\0')).filter(([p]) => p === productId).map(([, subjectId, treeId]) => ({ subjectId, treeId }));
    },
    // 메모리 커뮤니티 저장소의 둘러보기 필터에 쓰는 동기 판정: 공개 행이 없으면(나만 보기면) 참.
    isPrivate(productId, subjectId, treeId) { return !publicKeys.has(key(productId, subjectId, treeId)); }
  };
}
