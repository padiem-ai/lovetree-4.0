import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createAccountService, subjectHash, DELETE_PENDING_RETENTION_DAYS } from '../server/account-service.js';
import { createTrustedAccountDeleteHandler } from '../server/shared-account-deletion.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { ApiError } from '../server/errors.js';
import { publicUnhiddenTreeSql } from '../server/db/social-visibility-sql.js';

const PRODUCT = 'lovetree-4-0';
const USER = 'sub_pending0001';
const CLOCK = '2026-12-08T10:00:00.000Z';
const PHRASE = '탈퇴합니다';

function build(repo) {
  return createAccountService({ repo, productId: PRODUCT, now: () => new Date(CLOCK) });
}

test('#2382 탈퇴 직후 자료는 남고 대기 행만 생긴다', async () => {
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [USER] });
  const account = build(repo);
  const result = await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  assert.equal(result.pendingDeletion, true);
  assert.equal(result.deleted, false);
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1);
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), false);
  const pending = await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) });
  assert.ok(pending?.requestedAt?.startsWith('2026-12-08'));
});

test('#2382 되살리면 대기 행이 풀리고 자료와 공개가 돌아온다', async () => {
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [USER] });
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  assert.equal(await account.restorePending({ productId: PRODUCT, subjectId: USER }), true);
  assert.equal(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }), null);
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1);
  const guard = createDeletedAccountGuard({ authenticate: async () => ({ productId: PRODUCT, subjectId: USER }), account, productId: PRODUCT });
  assert.equal((await guard({})).subjectId, USER);
});

test('#2382 대기 중에는 다른 API가 403이다', async () => {
  const repo = createMemoryAccountRepo();
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  const guard = createDeletedAccountGuard({ authenticate: async () => ({ productId: PRODUCT, subjectId: USER }), account, productId: PRODUCT });
  await assert.rejects(() => guard({}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 403);
    assert.equal(error.code, 'account_delete_pending');
    return true;
  });
});

test('#2382 29일에는 남고 31일에는 지워진다', async () => {
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [USER] });
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  const at29 = new Date(Date.parse(CLOCK) + 29 * 24 * 60 * 60 * 1000);
  const at31 = new Date(Date.parse(CLOCK) + 31 * 24 * 60 * 60 * 1000);
  assert.deepEqual(await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: at29, retentionDays: DELETE_PENDING_RETENTION_DAYS }), []);
  const expired = await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: at31, retentionDays: DELETE_PENDING_RETENTION_DAYS });
  assert.equal(expired.length, 1);
  assert.equal(expired[0].subjectId, USER);
});

test('#2382 되살린 회원은 31일이 지나도 지우지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  await account.restorePending({ productId: PRODUCT, subjectId: USER });
  const at31 = new Date(Date.parse(CLOCK) + 31 * 24 * 60 * 60 * 1000);
  assert.deepEqual(await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: at31, retentionDays: DELETE_PENDING_RETENTION_DAYS }), []);
});

test('#2382 실제 삭제가 끝나면 대기 행이 사라진다', async () => {
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [USER] });
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
  assert.equal(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }), null);
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), true);
});

test('#2382 공개 거름에 탈퇴 대기가 들어 있다', () => {
  assert.ok(publicUnhiddenTreeSql.includes('lovetree_account_delete_pending'), '공개 트리 거름에 탈퇴 대기 판정이 있다');
});

const RPC_SECRET = 'lovetree-account-deletion-test-secret-value-32';
function signedIncomingDelete(subjectId = USER) {
  const path = '/internal/account/delete';
  const at = Math.floor(Date.parse(CLOCK) / 1000);
  const serviceId = randomUUID();
  const body = Buffer.from(JSON.stringify({ canonical_subject_id: subjectId, product_id: PRODUCT }));
  const canonical = Buffer.concat([
    Buffer.from('v2'), Buffer.from([10]), Buffer.from('POST'), Buffer.from([10]),
    Buffer.from(path), Buffer.from([10]), Buffer.from(String(at)), Buffer.from([10]),
    Buffer.from(serviceId), Buffer.from([10]), body
  ]);
  const proof = 'v2=' + createHmac('sha256', RPC_SECRET).update(canonical).digest('hex');
  return {
    method: 'POST',
    path,
    headers: {
      'content-type': 'application/json',
      'x-padiem-service-at': String(at),
      'x-padiem-service-id': serviceId,
      'x-padiem-service-proof': proof
    },
    body: body.toString('utf8')
  };
}

test('#2382 내부 탈퇴 요청은 탈퇴 대기 중인 계정도 바로 지우고 응답 모양이 정확하다', async () => {
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_workspaces', { productId: PRODUCT, subjects: [USER] });
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE });
  assert.ok(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }));
  const handler = createTrustedAccountDeleteHandler({
    account, productId: PRODUCT, secret: RPC_SECRET,
    claimServiceRequest: async () => true,
    now: () => Math.floor(Date.parse(CLOCK) / 1000)
  });
  const response = await handler(signedIncomingDelete());
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { ok: true, deleted: true });
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 0, '보관 중인 자료도 바로 지워진다');
  assert.equal(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }), null, '대기 행도 지워진다');
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), true);
  const at31 = new Date(Date.parse(CLOCK) + 31 * 24 * 60 * 60 * 1000);
  assert.deepEqual(await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: at31, retentionDays: DELETE_PENDING_RETENTION_DAYS }), [], '정리 작업이 같은 계정을 다시 고르지 않는다');
  await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
});

test('#2382 관리자 탈퇴 차단은 그대로다', async () => {
  const repo = createMemoryAccountRepo();
  const admin = { roleFor: async () => 'admin' };
  const account = createAccountService({ repo, productId: PRODUCT, admin, now: () => new Date(CLOCK) });
  await assert.rejects(
    () => account.deleteAccount({ productId: PRODUCT, subjectId: USER }, { confirm: PHRASE }),
    (error) => error.status === 403 && error.code === 'account_delete_admin_blocked'
  );
  assert.equal(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }), null);
});
