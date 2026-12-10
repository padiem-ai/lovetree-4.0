// 테스트·개발 전용 회원 등급 저장소 모형. 실제 배포에서는 server/db/member-tiers-postgres.js 가 이 자리에 온다.
// 베타 표시는 등급 표(lovetree_product_tiers)의 beta 행이고, 붙이고 뗀 기록은 이력 표(lovetree_product_tier_audit)에 남는다.
export function createMemoryMemberTierRepo({ now = () => Date.now() } = {}) {
  const rows = new Map();
  const audit = [];
  const key = (productId, subjectId) => productId + '\u0000' + subjectId;
  const stamp = () => new Date(now()).toISOString();
  const copy = (row) => (row ? { ...row } : null);

  return {
    rows,
    audit,
    seed({ productId, subjectId, tier, expiresAt = null, grantedBy = null }) {
      rows.set(key(productId, subjectId), { tier, expiresAt, grantedBy, updatedAt: stamp() });
    },
    async tierFor({ productId, subjectId }) { return copy(rows.get(key(productId, subjectId))); },
    async assignBeta({ productId, subjectId, actorSubjectId, reason = null }) {
      const existing = rows.get(key(productId, subjectId)) ?? null;
      if (existing && existing.tier !== 'beta') return { ok: false, conflict: existing.tier };
      if (existing && existing.expiresAt === null) return { ok: true, changed: false };
      const at = stamp();
      rows.set(key(productId, subjectId), { tier: 'beta', expiresAt: null, grantedBy: actorSubjectId, updatedAt: at });
      audit.push({ productId, subjectId, action: 'assign', previousTier: existing?.tier ?? null, tier: 'beta', actorSubjectId, reason, changedAt: at });
      return { ok: true, changed: true };
    },
    async revokeBeta({ productId, subjectId, actorSubjectId, reason = null }) {
      const existing = rows.get(key(productId, subjectId)) ?? null;
      if (!existing) return { ok: true, changed: false };
      if (existing.tier !== 'beta') return { ok: false, conflict: existing.tier };
      rows.delete(key(productId, subjectId));
      audit.push({ productId, subjectId, action: 'revoke', previousTier: 'beta', tier: null, actorSubjectId, reason, changedAt: stamp() });
      return { ok: true, changed: true };
    },
    async historyOf({ productId, subjectId, limit = 10 }) {
      return audit.filter((row) => row.productId === productId && row.subjectId === subjectId).slice().reverse().slice(0, limit).map((row) => ({ ...row }));
    }
  };
}
