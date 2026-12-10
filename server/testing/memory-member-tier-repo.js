// 테스트·개발 전용 회원 등급 저장소 모형. 실제 배포에서는 server/db/member-tiers-postgres.js 가 이 자리에 온다.
// 등급 정하기는 등급 표 행을 바꾸고, 바꾼 기록은 이 저장소의 audit 배열에 남는다.
// 옛 beta 행은 그대로 두고 코드가 max로 읽는다.
export function createMemoryMemberTierRepo({ now = () => Date.now() } = {}) {
  const rows = new Map();
  const audit = [];
  const key = (productId, subjectId) => productId + '\u0000' + subjectId;
  const stamp = () => new Date(now()).toISOString();
  const copy = (row) => (row ? { ...row } : null);
  const storedName = (tier) => (tier === 'beta' ? 'max' : tier);
  const effectiveOf = (row) => (!row ? 'free' : row.expiresAt !== null && row.expiresAt !== undefined && Date.parse(row.expiresAt) <= now() ? 'free' : storedName(row.tier));

  return {
    rows,
    audit,
    seed({ productId, subjectId, tier, expiresAt = null, grantedBy = null }) {
      rows.set(key(productId, subjectId), { tier, expiresAt, grantedBy, updatedAt: stamp() });
    },
    async tierFor({ productId, subjectId }) { return copy(rows.get(key(productId, subjectId))); },
    async setTier({ productId, subjectId, tier, actorSubjectId, reason = null }) {
      const existing = rows.get(key(productId, subjectId)) ?? null;
      const previousTier = existing?.tier ?? null;
      if (effectiveOf(existing) === tier) return { ok: true, changed: false, previousTier };
      const at = stamp();
      if (tier === 'free') {
        rows.delete(key(productId, subjectId));
        audit.push({ productId, subjectId, action: 'revoke', previousTier, tier: null, actorSubjectId, reason, changedAt: at });
      } else {
        rows.set(key(productId, subjectId), { tier, expiresAt: null, grantedBy: actorSubjectId, updatedAt: at });
        audit.push({ productId, subjectId, action: 'assign', previousTier, tier, actorSubjectId, reason, changedAt: at });
      }
      return { ok: true, changed: true, previousTier };
    },
    async historyOf({ productId, subjectId, limit = 10 }) {
      return audit.filter((row) => row.productId === productId && row.subjectId === subjectId).slice().reverse().slice(0, limit).map((row) => ({ ...row }));
    }
  };
}
