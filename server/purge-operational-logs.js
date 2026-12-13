import { createPool } from './db/postgres.js';
import { deleteExpiredWorkspaceTrash } from './db/trash-retention-postgres.js';
import {
  deleteExpiredAccessLogs,
  deleteExpiredAccountDeletionRecords,
  deleteExpiredGuestFeedback,
  deleteExpiredModerationAudits,
  deleteExpiredSanctions,
  deleteExpiredWithdrawalEmailHashes,
  listExpiredForceWithdrawSubjects
} from './db/access-log-retention-postgres.js';
import { createAccountRepo } from './db/account-postgres.js';
import { createAccountService } from './account-service.js';
import { createPrivateMediaStore } from './private-media.js';

const databaseUrl = process.env.LOVETREE_DATABASE_URL;
const productId = process.env.LOVETREE_PRODUCT_ID || '';
if (!databaseUrl || !productId) {
  console.error('LOVETREE_LOG_RETENTION=CONFIG_MISSING');
  process.exitCode = 1;
} else {
  const pool = await createPool(databaseUrl, { max: 1, connectionTimeoutMillis: 10_000 });
  try {
    const trashRetention = await deleteExpiredWorkspaceTrash(pool, { productId });
    const result = await deleteExpiredAccessLogs(pool);
    // 2026-11-16 대표 결정: 로그인 없이 보낸 의견 6개월(183일)·탈퇴 처리 기록 90일 — 보관 최소화(GDPR).
    const guestFeedback = await deleteExpiredGuestFeedback(pool);
    const accountDeletions = await deleteExpiredAccountDeletionRecords(pool);
    // #2351 3단계 보완(대표 결정): 강제 탈퇴 자료는 90일 보관 뒤 이 작업이 지운다(미디어 포함).
    // 해제한 회원은 고르지 않는다 — 가장 최근 제재 행이 강제 탈퇴인 사람만 고른다. 로그에는 건수만 남긴다.
    const accountService = createAccountService({
      repo: createAccountRepo(pool),
      productId,
      admin: null,
      mediaStore: process.env.LOVETREE_MEDIA_DIR ? createPrivateMediaStore({ directory: process.env.LOVETREE_MEDIA_DIR }) : null
    });
    const expiredForceWithdrawals = await listExpiredForceWithdrawSubjects(pool, { productId });
    let deletedForceWithdrawals = 0;
    for (const { subjectId } of expiredForceWithdrawals) {
      await accountService.forceDeleteSubject({ subjectId });
      deletedForceWithdrawals += 1;
    }
    // #2382: 일반 탈퇴 대기 30일이 지난 회원은 기존 삭제 경로로 지운다. 연결 해제가 실패하면 대기 행을 남겨 다음 날 다시 시도한다.
    const accountRepoForPurge = createAccountRepo(pool);
    const expiredPending = typeof accountRepoForPurge.listExpiredPendingDeletions === 'function'
      ? await accountRepoForPurge.listExpiredPendingDeletions({ productId })
      : [];
    let deletedPending = 0;
    for (const { subjectId } of expiredPending) {
      if (!subjectId) continue;
      await accountService.forceDeleteSubject({ subjectId });
      deletedPending += 1;
    }
    // #2351 대표 결정 D1(12-13): 처리 기록은 90일 보관 뒤 지운다.
    const expiredAudits = await deleteExpiredModerationAudits(pool);
    // 제재 행·차단 이메일 행은 1년 보관 뒤 지운다(위 강제 탈퇴 정리 뒤라 기록이 먼저 사라지지 않는다).
    const expiredSanctions = await deleteExpiredSanctions(pool);
    // #2382: 일반 탈퇴 이메일 해시는 90일 보관 뒤 지운다(해시만 남고 원문은 없다).
    const expiredWithdrawalHashes = await deleteExpiredWithdrawalEmailHashes(pool);
    console.log(JSON.stringify({
      event: 'lovetree_operational_log_retention',
      cutoff: result.cutoff,
      deleted: result.deleted,
      workspaceTrash: trashRetention,
      // 건수만 남긴다 — 의견 내용·subject_hash 같은 값은 저널에 적지 않는다.
      guestFeedback: { replies: guestFeedback.deletedReplies, posts: guestFeedback.deletedPosts },
      accountDeletions: accountDeletions.deleted,
      forceWithdrawals: { deleted: deletedForceWithdrawals },
      pendingDeletions: { deleted: deletedPending },
      moderationAudits: { deleted: expiredAudits.deleted },
      sanctions: { deletedSanctions: expiredSanctions.deletedSanctions, deletedEmails: expiredSanctions.deletedEmails, deletedAppeals: expiredSanctions.deletedAppeals ?? 0 },
      withdrawalEmailHashes: { deleted: expiredWithdrawalHashes.deleted }
    }));
  } catch {
    // Keep connection strings and driver details out of the journal.
    console.error('LOVETREE_LOG_RETENTION=FAILED');
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}
