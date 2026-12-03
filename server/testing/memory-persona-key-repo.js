/** 페르소나 키 저장소 계약(server/db/persona-keys-postgres.js)을 그대로 닮은 시험 전용 메모리 모형. */
export function createMemoryPersonaKeyRepo() {
  const keys = new Map();
  const sessions = new Map();
  const logins = [];
  const publicRow = ({ keyHash, ...row }) => ({ ...row });
  const time = (value) => Date.parse(value);

  return {
    // 시험이 저장된 값을 통째로 들여다볼 수 있게 내보낸다(키 원문이 없는지 확인).
    dump: () => ({ keys: [...keys.values()].map((row) => ({ ...row })), sessions: [...sessions.entries()].map(([sessionHash, row]) => ({ sessionHash, ...row })), logins: logins.map((row) => ({ ...row })) }),
    logins,

    async insertKey({ keyId, productId, subjectId, keyHash, keyPrefix, createdBy = null, at }) {
      if (keys.has(keyId) || [...keys.values()].some((row) => row.keyHash === keyHash)) throw new Error('duplicate persona key');
      const row = { keyId, productId, subjectId, keyHash, keyPrefix, createdBy, createdAt: at, revokedBy: null, revokedAt: null, lastUsedAt: null };
      keys.set(keyId, row);
      return publicRow(row);
    },
    async listKeys({ productId, subjectId = null }) {
      return [...keys.values()].filter((row) => row.productId === productId && (subjectId === null || row.subjectId === subjectId))
        .sort((a, b) => time(b.createdAt) - time(a.createdAt) || a.keyId.localeCompare(b.keyId)).map(publicRow);
    },
    async findKey({ productId, keyId }) {
      const row = keys.get(keyId);
      return row && row.productId === productId ? { ...row } : null;
    },
    async touchKey({ productId, keyId, at }) {
      const row = keys.get(keyId);
      if (row && row.productId === productId) row.lastUsedAt = at;
    },
    async revokeKey({ productId, keyId, revokedBy = null, at }) {
      const row = keys.get(keyId);
      if (!row || row.productId !== productId) return null;
      if (!row.revokedAt) { row.revokedAt = at; row.revokedBy = revokedBy; }
      let sessionsEnded = 0;
      for (const [hash, session] of sessions) if (session.productId === productId && session.keyId === keyId) { sessions.delete(hash); sessionsEnded += 1; }
      return { row: publicRow(row), sessionsEnded };
    },
    async createSession({ sessionHash, productId, subjectId, keyId, expiresAt, at }) {
      for (const [hash, session] of sessions) if (session.productId === productId && time(session.expiresAt) <= time(at)) sessions.delete(hash);
      sessions.set(sessionHash, { productId, subjectId, keyId, createdAt: at, expiresAt });
    },
    async findSession({ productId, sessionHash, at }) {
      const session = sessions.get(sessionHash);
      if (!session || session.productId !== productId || time(session.expiresAt) <= time(at)) return null;
      const key = keys.get(session.keyId);
      if (!key || key.productId !== productId || key.subjectId !== session.subjectId || key.revokedAt) return null;
      return { subjectId: session.subjectId, keyId: session.keyId, expiresAt: session.expiresAt };
    },
    async recordLogin({ productId, keyId = null, subjectId = null, outcome, reason, sourceHash, at }) {
      logins.push({ productId, keyId, subjectId, outcome, reason, sourceHash, loggedAt: at });
    },
    async recentFailureTimes({ productId, sourceHash, since, limit }) {
      return logins.filter((row) => row.productId === productId && row.sourceHash === sourceHash && row.outcome === 'failure' && time(row.loggedAt) > time(since))
        .map((row) => row.loggedAt).sort((a, b) => time(b) - time(a)).slice(0, limit);
    }
  };
}
