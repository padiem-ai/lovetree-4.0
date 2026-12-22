/**
 * PostgreSQL CAS·클레임 계약을 그대로 닮은 메모리 모형. 테스트 전용이다.
 * 실제 DB의 동시 잠금이 아니라 함수 본문이 끝나기 전까지 다른 호출이 끼어들 수 없는
 * 단일 스레드 직렬화로 원자성을 모형화하므로, 이 모형 통과 = PostgreSQL 검증 완료가 아니다.
 */
export function createMemoryWorkspaceRepo({ now = Date.UTC(2026, 9, 27) } = {}) {
  const docs = new Map();
  const claims = new Map();
  const treeSaveCounts = new Map();
  let tick = 0;
  const stamp = () => new Date(now + (tick += 1)).toISOString();
  const docKey = (productId, subjectId) => `${productId}\u0000${subjectId}`;

  return {
    // 시험·집계용 읽기(#655 2차). 저장 계약에는 없고, 숫자 세기가 같은 문서를 보게 한다.
    async documents({ productId }) {
      return [...docs.entries()]
        .filter(([key]) => key.startsWith(`${productId}\u0000`))
        .map(([key, row]) => ({ subjectId: key.slice(productId.length + 1), revision: row.revision, savedAt: row.savedAt, doc: structuredClone(row.doc) }));
    },

    async load({ productId, subjectId }) {
      const row = docs.get(docKey(productId, subjectId));
      return row ? { revision: row.revision, savedAt: row.savedAt, doc: structuredClone(row.doc) } : null;
    },

    async pruneTrash({ productId, subjectId, revision, previous, keptIndices }) {
      const row = docs.get(docKey(productId, subjectId));
      if (row?.revision !== revision || JSON.stringify(row.doc.trash) !== JSON.stringify(previous)) return { rowCount: 0 };
      row.doc.trash = keptIndices.map(index => row.doc.trash[index]);
      return { rowCount: 1 };
    },

    async findClaim({ productId, subjectId, clientKey }) {
      return claims.get(`${docKey(productId, subjectId)}\u0000${clientKey}`) ?? null;
    },

    async loadMany({ productId, subjectIds }) {
      const out = new Map();
      for (const subjectId of new Set(subjectIds)) {
        const row = docs.get(docKey(productId, subjectId));
        if (row) out.set(subjectId, { revision: row.revision, savedAt: row.savedAt, doc: structuredClone(row.doc) });
      }
      return out;
    },

    async getTreeSaveCount({ productId, subjectId, treeId }) {
      return treeSaveCounts.get(JSON.stringify([productId, subjectId, treeId]))?.count ?? 0;
    },

    // #1323: 목록 한 번에 내려 보내는 묶음 읽기 — PostgreSQL 목록 질의가 횟수를 한 번에 묶는 것과 같은 동작이다.
    async getTreeSaveCountsForTrees({ productId, keys }) {
      const out = new Map();
      for (const { subjectId, treeId } of keys || []) {
        out.set(`${subjectId}\u0000${treeId}`, treeSaveCounts.get(JSON.stringify([productId, subjectId, treeId]))?.count ?? 0);
      }
      return out;
    },

    async commit({ productId, subjectId, doc, expectedRevision, clientKey, requestHash, treeSaveCount = null, alongside = null }) {
      const key = `${docKey(productId, subjectId)}\u0000${clientKey}`;
      const existing = claims.get(key);
      if (existing) {
        if (existing.requestHash !== requestHash) return { status: 'keyConflict' };
        return { status: 'replayed', revision: existing.revision, savedAt: existing.savedAt };
      }
      const id = docKey(productId, subjectId);
      const current = docs.get(id);
      const currentRevision = current ? current.revision : 0;
      if (currentRevision !== expectedRevision) return { status: 'revisionConflict', currentRevision };
      const savedAt = stamp();
      const row = { revision: expectedRevision + 1, savedAt, doc: structuredClone(doc) };
      docs.set(id, row);
      claims.set(key, { requestHash, revision: row.revision, savedAt });
      try {
        // 같은 저장이 실패하면 작업 기록과 함께 되돌린다. 되묻기와 판 충돌은 여기까지 오지 않는다.
        // 이 모형은 함수가 끝나는 동안 다른 저장이 끼어들지 않는다. 따라서 곁들이는 일은 그 안에서 끝나야 한다.
        if (typeof alongside === 'function') {
          const pending = alongside();
          if (pending && typeof pending.then === 'function') {
            throw new Error('메모리 저장의 곁들이는 일은 같은 차례에 끝나야 한다');
          }
        }
        if (treeSaveCount) {
          const source = JSON.stringify([productId, treeSaveCount.subjectId, treeSaveCount.treeId]);
          const before = treeSaveCounts.get(source)?.count ?? 0;
          treeSaveCounts.set(source, { count: before + 1, updatedAt: savedAt });
        }
      } catch (error) {
        if (current) docs.set(id, current);
        else docs.delete(id);
        claims.delete(key);
        throw error;
      }
      return { status: 'saved', revision: row.revision, savedAt };
    }
  };
}
