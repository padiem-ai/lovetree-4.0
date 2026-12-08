import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { createAccountService, subjectHash, DELETE_PENDING_RETENTION_DAYS } from '../server/account-service.js';
import { createTrustedAccountDeleteHandler } from '../server/shared-account-deletion.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { emailHashOf } from '../server/member-sanctions.js';
import { createAdminCustomersService } from '../server/admin-customers.js';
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

// ---- #2382 남은 두 가지: 재가입 남용 세기(이메일 해시 90일) ----

const EMAIL = 'repeat2382@example.com';

async function withdrawalCount(repo, atIso) {
  const since = new Date(Date.parse(atIso) - 90 * 24 * 60 * 60 * 1000).toISOString();
  const counts = await repo.withdrawalEmailHashCounts({ productId: PRODUCT, emailHashes: [emailHashOf(EMAIL)], since });
  return counts.get(emailHashOf(EMAIL)) || 0;
}

async function withdrawEpisode(repo, subjectId, atIso) {
  await repo.upsertEmail({ productId: PRODUCT, subjectId, email: EMAIL, at: atIso });
  const account = createAccountService({ repo, productId: PRODUCT, now: () => new Date(atIso) });
  const result = await account.deleteAccount({ productId: PRODUCT, subjectId }, { confirm: EMAIL });
  assert.equal(result.pendingDeletion, true);
  await account.finalizeExpiredPendingSubject({ subjectId });
  return account;
}

test('#2382 일반 탈퇴하면 이메일 해시만 남고 같은 이메일 재가입은 막히지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  const account = await withdrawEpisode(repo, USER, CLOCK);
  const rows = repo.withdrawalHashRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].emailHash, emailHashOf(EMAIL), '해시는 제재 차단 해시와 같은 방식이다');
  assert.equal(JSON.stringify(rows).includes(EMAIL), false, '이메일 원문은 남지 않는다');
  assert.equal(await repo.isSanctionedEmail({ productId: PRODUCT, emailHash: emailHashOf(EMAIL) }), false, '세기 표는 차단 표가 아니다');
  // 재가입: 새 계정(subject)도 같은 이메일로 맡을 수 있다.
  const rejoined = 'sub_repeat2382new1';
  await repo.upsertEmail({ productId: PRODUCT, subjectId: rejoined, email: EMAIL, at: CLOCK });
  assert.equal(await repo.emailFor({ productId: PRODUCT, subjectId: rejoined }), EMAIL);
  assert.equal(await account.isDeleted({ productId: PRODUCT, subjectId: rejoined }), false);
  assert.equal(await withdrawalCount(repo, CLOCK), 1);
});

test('#2382 탈퇴 대기 중 다시 눌러도 한 번만 세고 되살린 뒤 다시 탈퇴하면 또 센다', async () => {
  const repo = createMemoryAccountRepo();
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: EMAIL, at: CLOCK });
  const account = build(repo);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER, email: EMAIL }, { confirm: EMAIL });
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER, email: EMAIL }, { confirm: EMAIL });
  assert.equal(await withdrawalCount(repo, CLOCK), 1, '대기 중 재클릭은 중복으로 세지 않는다');
  assert.equal(await account.restorePending({ productId: PRODUCT, subjectId: USER }), true);
  await account.deleteAccount({ productId: PRODUCT, subjectId: USER, email: EMAIL }, { confirm: EMAIL });
  assert.equal(await withdrawalCount(repo, CLOCK), 2, '되살린 뒤 새 탈퇴는 또 센다');
});

test('#2382 90일 안에 3번이면 운영센터에 표시되고 2번이면 표시되지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  await withdrawEpisode(repo, 'sub_repeat2382a1', '2026-11-20T10:00:00.000Z');
  await withdrawEpisode(repo, 'sub_repeat2382b2', '2026-12-01T10:00:00.000Z');
  assert.equal(await withdrawalCount(repo, CLOCK), 2);
  const customers = createAdminCustomersService({
    repo: {
      list: async () => [{ subjectId: 'sub_repeat2382c3', email: EMAIL }],
      detail: async () => ({ subjectId: 'sub_repeat2382c3', email: EMAIL }),
      recordView: async () => {}
    },
    feedbackRepo: { listBySubject: async () => [] },
    productId: PRODUCT,
    admin: { roleFor: async () => 'admin' },
    withdrawalRepo: repo,
    now: () => new Date(CLOCK)
  });
  const principal = { subjectId: 'sub_admin2382aa1' };
  assert.equal((await customers.list(principal))[0].rejoinRepeat, false, '2번이면 표시하지 않는다');
  await withdrawEpisode(repo, 'sub_repeat2382c3', CLOCK);
  assert.equal(await withdrawalCount(repo, CLOCK), 3);
  assert.equal((await customers.list(principal))[0].rejoinRepeat, true, '3번이면 표시한다');
  const detail = await customers.detail(principal, 'sub_repeat2382c3');
  assert.equal(detail.rejoinRepeat, true, '자세히 판에도 표시한다');
});

test('#2382 Chat 내부 탈퇴도 세되 응답은 정확히 그대로이고 대기 탈퇴와 중복으로 세지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: EMAIL, at: CLOCK });
  const account = build(repo);
  const handler = createTrustedAccountDeleteHandler({
    account, productId: PRODUCT, secret: RPC_SECRET,
    claimServiceRequest: async () => true,
    now: () => Math.floor(Date.parse(CLOCK) / 1000)
  });
  const first = await handler(signedIncomingDelete());
  assert.deepEqual(first.body, { ok: true, deleted: true });
  assert.equal(await withdrawalCount(repo, CLOCK), 1, '내부 탈퇴를 한 번 센다');
  assert.equal(repo.withdrawalHashRows()[0].emailHash, emailHashOf(EMAIL));
  // 일반 탈퇴 대기로 이미 센 탈퇴에 내부 탈퇴가 오면 두 번 세지 않는다.
  const pendingUser = 'sub_repeat2382d4';
  await repo.upsertEmail({ productId: PRODUCT, subjectId: pendingUser, email: 'pending2382@example.com', at: CLOCK });
  await account.deleteAccount({ productId: PRODUCT, subjectId: pendingUser, email: 'pending2382@example.com' }, { confirm: 'pending2382@example.com' });
  const second = await handler(signedIncomingDelete(pendingUser));
  assert.deepEqual(second.body, { ok: true, deleted: true });
  const pendingCounts = await repo.withdrawalEmailHashCounts({
    productId: PRODUCT, emailHashes: [emailHashOf('pending2382@example.com')],
    since: new Date(Date.parse(CLOCK) - 90 * 24 * 60 * 60 * 1000).toISOString()
  });
  assert.equal(pendingCounts.get(emailHashOf('pending2382@example.com')) || 0, 1, '같은 탈퇴를 두 번 세지 않는다');
});

test('#2382 강제 삭제 경로는 재가입 세기에 넣지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: EMAIL, at: CLOCK });
  const account = build(repo);
  await account.forceDeleteSubject({ subjectId: USER });
  assert.equal(repo.withdrawalHashRows().length, 0, '강제 탈퇴는 제재 차단 표가 맡는다');
});
