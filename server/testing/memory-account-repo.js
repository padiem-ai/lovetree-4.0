import { DELETED_COMMENT_BODY, DELETED_COMMENT_SUBJECT } from '../db/account-postgres.js';

/** 계정 탈퇴 저장소 계약을 그대로 닮은 테스트 전용 메모리 모형. */
const COMMENTS_TABLE = 'lovetree_community_comments';

export function createMemoryAccountRepo({ rows = null, failOn = null } = {}) {
  // rows: Map<table, Array<{productId, subjects: string[]}>> — 사용자 키가 여러 개인 표도 subjects로 표현한다.
  const tables = rows ?? new Map();
  const deletions = new Set();
  const deletionTimes = new Map();
  // 이메일은 계정 하나당 한 값. 중복 없이 마지막 로그인 값이 남는다.
  // 2026-11-15 (#655 2차): createdAt = 첫 로그인 시각(가입일). 두 번째 로그인부터는 updatedAt 만 바뀐다.
  const emails = new Map();
  const sanctionedEmails = new Map();
  const pending = new Map();
  const withdrawalHashes = [];
  let tick = 0;
  const stamp = () => new Date(Date.UTC(2026, 10, 15) + (tick += 1) * 1000).toISOString();
  let fail = failOn;
  const clone = () => new Map([...tables].map(([name, list]) => [name, list.map((row) => ({ ...row, subjects: [...row.subjects] }))]));

  return {
    seed(table, entry) {
      if (!tables.has(table)) tables.set(table, []);
      tables.get(table).push({ subjects: [], ...entry });
    },
    failNext(value) { fail = value; },
    snapshot() { return { tables: clone(), deletions: new Set(deletions) }; },
    rowCount(table, subjectId) {
      return (tables.get(table) || []).filter((row) => row.subjects.includes(subjectId)).length;
    },
    async isDeleted({ productId, subjectHash }) {
      return deletions.has(productId + '\u0000' + subjectHash);
    },
    // #2407 시험용: 탈퇴 신청·실삭제 행을 시각과 함께 내놓는다(집계 시험이 같은 뜻으로 센다).
    async pendingRows({ productId }) {
      const prefix = productId + '\u0000';
      return [...pending.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, row]) => ({ subjectHash: key.slice(prefix.length), requestedAt: row.requestedAt }));
    },
    async deletionRows({ productId }) {
      const prefix = productId + '\u0000';
      return [...deletionTimes.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, deletedAt]) => ({ subjectHash: key.slice(prefix.length), deletedAt }));
    },
    async pendingDeletion({ productId, subjectHash }) {
      const row = pending.get(productId + '\u0000' + subjectHash);
      return row ? { requestedAt: row.requestedAt } : null;
    },
    async requestPendingDeletion({ productId, subjectId, subjectHash, at = null }) {
      const key = productId + '\u0000' + subjectHash;
      const created = !pending.has(key);
      if (created) pending.set(key, { subjectId, requestedAt: at ? String(at) : stamp() });
      const row = await this.pendingDeletion({ productId, subjectHash });
      return row ? { ...row, created } : null;
    },
    async cancelPendingDeletion({ productId, subjectHash }) {
      return pending.delete(productId + '\u0000' + subjectHash);
    },
    async listExpiredPendingDeletions({ productId, now = new Date(), retentionDays = 30, limit = 100 } = {}) {
      const cutoff = now instanceof Date ? now.getTime() - retentionDays * 24 * 60 * 60 * 1000 : Date.parse(now) - retentionDays * 24 * 60 * 60 * 1000;
      const prefix = productId + '\u0000';
      return [...pending.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, row]) => ({ subjectId: row.subjectId, subjectHash: key.slice(prefix.length), requestedAt: row.requestedAt }))
        .filter((row) => Date.parse(row.requestedAt) <= cutoff)
        .sort((a, b) => String(a.requestedAt).localeCompare(String(b.requestedAt)))
        .slice(0, limit);
    },
    async emailFor({ productId, subjectId }) {
      if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId) return null;
      const row = emails.get(productId + '\u0000' + subjectId);
      return row ? row.email : null;
    },
    async upsertEmail({ productId, subjectId, email, at = null }) {
      if (typeof productId !== 'string' || !productId || typeof subjectId !== 'string' || !subjectId
        || typeof email !== 'string' || !email.trim() || email.trim().length > 320) return null;
      const key = productId + '\u0000' + subjectId;
      const now = at ? String(at) : stamp();
      const previous = emails.get(key);
      // 첫 로그인에서만 createdAt 이 찍힌다(PG 의 ON CONFLICT DO UPDATE 에서 created_at 이 빠진 것과 같다).
      emails.set(key, { email: email.trim(), createdAt: previous ? previous.createdAt : now, updatedAt: now });
      return email.trim();
    },
    async isSanctionedEmail({ productId, emailHash }) {
      const row = sanctionedEmails.get(productId + '\u0000' + emailHash);
      return !!row && !row.liftedAt;
    },
    async blockSanctionedEmail({ productId, emailHash, blockedBy, at = null }) {
      if (!productId || !emailHash || !blockedBy) return;
      sanctionedEmails.set(productId + '\u0000' + emailHash, { blockedBy, blockedAt: at ? String(at) : stamp(), liftedAt: null, liftedBy: null });
    },
    async liftSanctionedEmail({ productId, emailHash, liftedBy, at = null }) {
      const row = sanctionedEmails.get(productId + '\u0000' + emailHash);
      if (!row || row.liftedAt) return;
      row.liftedAt = at ? String(at) : stamp();
      row.liftedBy = liftedBy || null;
    },
    // #2382: 일반 탈퇴 이메일 해시 기록 대역. 원문은 받지 않고 해시만 쌓는다.
    async recordWithdrawalEmailHash({ productId, emailHash, at = null }) {
      if (!productId || !/^[a-f0-9]{64}$/.test(emailHash ?? '')) return;
      withdrawalHashes.push({ productId, emailHash, requestedAt: at ? String(at) : stamp() });
    },
    async withdrawalEmailHashCounts({ productId, emailHashes, since }) {
      const counts = new Map();
      if (!productId || !Array.isArray(emailHashes) || !since) return counts;
      const wanted = new Set(emailHashes);
      const sinceMs = Date.parse(since);
      for (const row of withdrawalHashes) {
        if (row.productId !== productId || !wanted.has(row.emailHash)) continue;
        if (!(Date.parse(row.requestedAt) > sinceMs)) continue;
        counts.set(row.emailHash, (counts.get(row.emailHash) || 0) + 1);
      }
      return counts;
    },
    withdrawalHashRows() {
      return withdrawalHashes.map((row) => ({ ...row }));
    },
    /** 가입일 확인·집계용(#655 2차). 로그인한 적 있는 계정만 들어 있다. */
    async accounts({ productId }) {
      return [...emails.entries()]
        .filter(([key]) => key.startsWith(productId + '\u0000'))
        .map(([key, row]) => ({ subjectId: key.slice(productId.length + 1), createdAt: row.createdAt, updatedAt: row.updatedAt }))
        .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    },
    async accountCreatedAt({ productId, subjectId }) {
      const row = emails.get(productId + '\u0000' + subjectId);
      return row ? row.createdAt : null;
    },
    async deleteAll({ productId, subjectId, subjectHash, at }) {
      const before = clone();
      try {
        if (fail) throw new Error(fail);
        const counts = {};
        const mine = (row) => row.productId === productId && row.subjects.includes(subjectId);
        for (const [table, list] of tables) {
          // #1915 27번: PostgreSQL 은 부모 참조 제약 때문에 남의 답글이 달린 댓글 행을 지우지 못한다. 같은 결과가 나오도록
          // 그런 댓글(id·parentId 가 있는 행)은 글쓴이 연결·본문을 지운 '지워진 댓글' 자리로 남긴다(account-postgres.js 와 같은 규칙).
          let kept = 0;
          let current = list;
          if (table === COMMENTS_TABLE) {
            const referenced = new Set(list.filter((row) => row.parentId && row.productId === productId && !row.subjects.includes(subjectId)).map((row) => row.parentId));
            current = list.map((row) => {
              if (!(mine(row) && row.id && referenced.has(row.id))) return row;
              kept += 1;
              return { ...row, subjects: [DELETED_COMMENT_SUBJECT], status: 'deleted', body: DELETED_COMMENT_BODY };
            });
          }
          const keep = current.filter((row) => !mine(row));
          counts[table] = list.length - keep.length + kept;
          tables.set(table, keep);
        }
        // 이메일도 사용자 키 표로 함께 지운다(ACCOUNT_USER_TABLES와 동일 계약).
        emails.delete(productId + '\u0000' + subjectId);
        deletions.add(productId + '\u0000' + subjectHash);
        deletionTimes.set(productId + '\u0000' + subjectHash, at ? String(at) : stamp());
        return { deleted: true, deletedAt: at, tables: counts };
      } catch (error) {
        tables.clear();
        for (const [name, list] of before) tables.set(name, list);
        throw error;
      }
    }
  };
}
