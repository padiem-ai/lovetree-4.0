// 닮은 러비 찾기 저장소의 메모리 대역(server/db/v5-kin-postgres.js 와 같은 계약). 참여를 켠 러비가 고른 트리의 공유를 모두 후보로 준다.
import { readStoredDocument } from '../workspace-service.js';
import { isPrivateMoment } from '../public-projection.js';
import { hiddenMomentIds } from '../hidden-moments.js';

export function createMemoryV5KinRepo({ consentsRepo, shareRepo, workspaceRepo, extrasRepo, communityRepo }) {
  return {
    async candidates({ productId, subjectId, trees }) {
      const out = [];
      for (const row of await consentsRepo.listMatchable({ productId })) {
        if (row.subjectId === subjectId) continue;
        for (const share of await shareRepo.list({ productId, subjectId: row.subjectId, activeOnly: true }))
          if (row.treeIds.includes(share.treeId)) out.push({ subjectId: row.subjectId, treeId: share.treeId, shareId: share.shareId, momentIds: null });
      }
      return out.slice(0, trees);
    },
    async stops({ productId, trees }) {
      const out = [];
      for (const { subjectId, treeId, momentIds } of trees) {
        const doc = readStoredDocument((await workspaceRepo.load({ productId, subjectId }))?.doc)?.state, tree = doc?.trees?.find(t => t.id === treeId);
        const marks = (await extrasRepo.get({ productId, subjectId, treeId }))?.moments || {};
        const hidden = await hiddenMomentIds(communityRepo, { productId, subjectId, treeId }) || new Set();
        for (const m of tree?.moments || []) {
          if ((momentIds && !momentIds.includes(m.id)) || isPrivateMoment(m) || hidden.has(m.id)) continue;
          const { start, hit, end, whole, out: gone } = marks[m.id] || {};
          out.push({ subjectId, treeId, momentId: m.id, url: m.url, startSeconds: m.startSeconds, endSeconds: m.endSeconds, mark: { start, hit, end, whole, out: gone } });
        }
      }
      return out;
    }
  };
}
