// #2824 C단계: 사람 프로필 저장소의 메모리 대역(시험·로컬용). 운영 저장소(server/db/people-profiles-postgres.js)와 같은 모양이다.
export function createMemoryPeopleProfileRepo({ now = () => new Date().toISOString() } = {}) {
  const rows = new Map();
  const audits = [];
  const key = (productId, subjectId) => JSON.stringify([productId, subjectId]);
  const copy = row => row ? { subjectId: row.subjectId, repTreeId: row.repTreeId || null, bio: row.bio || null, textHiddenAt: row.textHiddenAt || null, updatedAt: row.updatedAt } : null;
  return {
    async get({ productId, subjectId }) { return copy(rows.get(key(productId, subjectId))); },
    async loadMany({ productId, subjectIds }) {
      const found = new Map();
      for (const id of new Set(subjectIds || [])) {
        const row = rows.get(key(productId, id));
        if (row) found.set(id, copy(row));
      }
      return found;
    },
    async save({ productId, subjectId, bio, repTreeId }) {
      if (bio !== undefined && bio !== null && [...bio].length > 60) throw Object.assign(new Error('bio too long'), { code: '23514' });
      const row = rows.get(key(productId, subjectId)) || { subjectId, repTreeId: null, bio: null, textHiddenAt: null, textHiddenBy: null };
      if (bio !== undefined) row.bio = bio;
      if (repTreeId !== undefined) row.repTreeId = repTreeId;
      row.updatedAt = now();
      rows.set(key(productId, subjectId), row);
      return copy(row);
    },
    async setTextHidden({ productId, subjectId, hidden, actorSubjectId, reason = null }) {
      const row = rows.get(key(productId, subjectId));
      if (!row) return { found: false };
      const was = !!row.textHiddenAt;
      if (was !== hidden) {
        row.textHiddenAt = hidden ? now() : null;
        row.textHiddenBy = hidden ? actorSubjectId : null;
        audits.push({ productId, targetType: 'member', targetId: subjectId, action: hidden ? 'hide_profile_text' : 'restore_profile_text', actorSubjectId, reason: reason || null });
      }
      return { found: true, changed: was !== hidden };
    },
    auditRows() { return audits.map(row => ({ ...row })); },
    deleteSubject({ productId, subjectId }) { rows.delete(key(productId, subjectId)); }
  };
}
