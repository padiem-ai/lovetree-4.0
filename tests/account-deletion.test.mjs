import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ApiError } from '../server/errors.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createAccountService, subjectHash } from '../server/account-service.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { ACCOUNT_USER_TABLES, ACCOUNT_PRESERVED_TABLES } from '../server/db/account-postgres.js';
import { createTree, addMoment } from '../src/domain.js';
import { createTrustedAccountDeleteHandler, createSharedAccountDeletionWorkflow } from '../server/shared-account-deletion.js';

const PRODUCT = 'lovetree-4-0';
const PRODUCT_MISMATCH = 'other-product';
const ORIGIN = 'https://lovetree.test';
const USER = 'sub_tester0001';
const OTHER = 'sub_other00002';
const ADMIN = 'sub_admin00003';
const CLOCK = '2026-11-03T10:00:00.000Z';
const PHRASE = '탈퇴합니다';

const base = { subject: '윤슬', note: '남기고 싶은 마음', emotion: '설렘', date: '2026-11-03', url: '' };

function seedAll(repo) {
  for (const entry of ACCOUNT_USER_TABLES) {
    repo.seed(entry.table, { productId: PRODUCT, subjects: [USER], note: 'user' });
    repo.seed(entry.table, { productId: PRODUCT, subjects: [OTHER], note: 'other' });
  }
}

function build({ verified = { productId: PRODUCT, subjectId: USER }, repo = createMemoryAccountRepo(), workspaceRepo = createMemoryWorkspaceRepo(), admin = null, mediaStore = null, accountDeleteWorkflow = null, accountDeleteAuthenticate = null, allowedOrigins = [ORIGIN], authenticate: authenticateOverride = null } = {}) {
  const service = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const account = createAccountService({ repo, productId: PRODUCT, admin, mediaStore, now: () => new Date(CLOCK) });
  const authenticate = authenticateOverride || (async () => verified);
  const handle = createApiHandler({ authenticate, accountDeleteAuthenticate, accountDeleteWorkflow, service, productId: PRODUCT, admin, account, allowedOrigins });
  return { handle, account, repo, workspaceRepo, service };
}

const post = (handle, body, headers = {}) => handle({
  method: 'POST', path: '/api/account/delete',
  headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
  body: JSON.stringify(body)
});
const getAccount = (handle) => handle({ method: 'GET', path: '/api/account', headers: {} });

function sampleState(title = '첫 목소리') {
  const tree = createTree({ ...base, title }, CLOCK);
  const grown = addMoment(tree, { ...base, title: '이어진 순간', relation: '기억나서' }, tree.moments[0].id, CLOCK);
  return { version: 1, trees: [grown] };
}

test('정상 탈퇴는 대기로 두고, 30일 뒤 실제 삭제에서 모든 표가 지워진다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const media = { calls: 0, async removeAccount() { this.calls += 1; } };
  const { handle, account } = build({ repo, mediaStore: media });

  const response = await post(handle, { confirm: PHRASE });
  assert.equal(response.status, 200);
  assert.equal(response.body.pendingDeletion, true);
  assert.equal(response.body.deleted, false);
  assert.equal(media.calls, 0, '대기 중에는 파일을 지우지 않는다');
  for (const entry of ACCOUNT_USER_TABLES) {
    assert.equal(repo.rowCount(entry.table, USER), 1, entry.table + ' 대기 중 자료가 남아야 한다');
    assert.equal(repo.rowCount(entry.table, OTHER), 1, entry.table + ' 의 다른 사용자 행이 지워졌다');
  }
  assert.equal(await account.isDeleted({ productId: PRODUCT, subjectId: USER }), false);
  assert.ok(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: subjectHash(USER) }));

  const expired = await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: new Date(Date.parse(CLOCK) + 31 * 24 * 60 * 60 * 1000) });
  assert.equal(expired.length, 1);
  assert.equal(expired[0].subjectId, USER);
  const finalized = await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(finalized.deleted, true);
  assert.equal(media.calls, 1, '실제 삭제 뒤 파일 정리를 한 번 호출한다');

  for (const entry of ACCOUNT_USER_TABLES) {
    assert.equal(repo.rowCount(entry.table, USER), 0, entry.table + ' 에 탈퇴자 행이 남았다');
    assert.equal(repo.rowCount(entry.table, OTHER), 1, entry.table + ' 의 다른 사용자 행이 지워졌다');
  }
  assert.equal(await account.isDeleted({ productId: PRODUCT, subjectId: USER }), true);
  const hash = subjectHash(USER);
  assert.equal(hash.length, 64);
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: hash }), true);
  assert.equal(await repo.pendingDeletion({ productId: PRODUCT, subjectHash: hash }), null);
});

test('확인 값 불일치는 400이고 아무것도 지워지지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const media = { calls: 0, async removeAccount() { this.calls += 1; } };
  const { handle } = build({ repo, mediaStore: media });
  const before = JSON.stringify([...repo.snapshot().tables]);

  const response = await post(handle, { confirm: 'not-my-account@example.test' });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'account_delete_confirm_mismatch');
  assert.equal(JSON.stringify([...repo.snapshot().tables]), before);
  assert.equal(media.calls, 0);
});

test('로그인 없음은 401, 다른 출처는 403이며 아무것도 지워지지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const anonymous = build({ repo });
  anonymous.handle = createApiHandler({
    authenticate: async () => null,
    service: anonymous.service,
    productId: PRODUCT,
    account: anonymous.account,
    allowedOrigins: [ORIGIN]
  });
  const unauth = await post(anonymous.handle, { confirm: PHRASE });
  assert.equal(unauth.status, 401);

  const { handle } = build({ repo });
  const before = JSON.stringify([...repo.snapshot().tables]);
  const wrongOrigin = await post(handle, { confirm: PHRASE }, { origin: 'https://evil.test' });
  assert.equal(wrongOrigin.status, 403);
  assert.equal(wrongOrigin.body.error.code, 'account_origin');
  assert.equal(JSON.stringify([...repo.snapshot().tables]), before);
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), false);
});

test('중간 실패는 503이고 전부 되돌아간다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const before = JSON.stringify([...repo.snapshot().tables]);
  const media = { calls: 0, async removeAccount() { this.calls += 1; } };
  const { handle, account } = build({ repo, mediaStore: media });
  await post(handle, { confirm: PHRASE });
  repo.failNext('delete failed halfway');
  await assert.rejects(() => account.finalizeExpiredPendingSubject({ subjectId: USER }), (error) => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 'account_delete_failed');
    return true;
  });
  assert.equal(JSON.stringify([...repo.snapshot().tables]), before, '실패한 삭제가 일부 표에만 적용됐다');
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), false);
  assert.equal(media.calls, 0, 'DB 삭제가 실패하면 파일도 지우지 않는다');
});

test('탈퇴한 계정의 옛 세션은 인증 경계에서 거부된다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const account = createAccountService({ repo, productId: PRODUCT });
  const guard = createDeletedAccountGuard({ authenticate: async () => ({ productId: PRODUCT, subjectId: USER }), account, productId: PRODUCT });
  assert.equal((await guard({})).subjectId, USER);

  await post(build({ repo }).handle, { confirm: PHRASE });
  await assert.rejects(() => guard({}), (error) => {
    assert.equal(error.status, 403);
    assert.equal(error.code, 'account_delete_pending');
    return true;
  });
  await account.finalizeExpiredPendingSubject({ subjectId: USER });

  await assert.rejects(() => guard({}), (error) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 401);
    assert.equal(error.code, 'account_deleted');
    return true;
  });
});

test('관리자 계정은 403으로 거부되고 아무것도 지워지지 않는다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const before = JSON.stringify([...repo.snapshot().tables]);
  const admin = { roleFor: async (principal) => (principal.subjectId === ADMIN ? 'admin' : null) };
  const { handle } = build({ repo, admin, verified: { productId: PRODUCT, subjectId: ADMIN } });

  const response = await post(handle, { confirm: PHRASE });
  assert.equal(response.status, 403);
  assert.equal(response.body.error.code, 'account_delete_admin_blocked');
  assert.equal(JSON.stringify([...repo.snapshot().tables]), before);
});

test('이메일을 아는 배포에서는 이메일이 확인 값이 되고 고정 문구는 거부된다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const { handle } = build({ repo, verified: { productId: PRODUCT, subjectId: USER, email: 'Owner@Example.test' } });

  const byPhrase = await post(handle, { confirm: PHRASE });
  assert.equal(byPhrase.status, 400);

  const described = await getAccount(handle);
  assert.equal(described.body.confirmKind, 'email');
  assert.equal(described.body.email, 'Owner@Example.test');
  assert.equal('subject' in described.body, false);

  // 이메일은 대소문자와 앞뒤 공백 차이만 인정한다.
  const byEmail = await post(handle, { confirm: '  owner@example.test ' });
  assert.equal(byEmail.status, 200);
});

test('이메일 없는 토큰은 "탈퇴합니다"가 정확히 일치할 때만 탈퇴한다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const { handle } = build({ repo });

  const described = await getAccount(handle);
  assert.equal(described.body.confirmKind, 'phrase');
  assert.equal('email' in described.body, false);

  for (const wrong of ['탈퇴', '탈퇴합니다.', '탈퇴 합니다', USER, '']) {
    const refused = await post(handle, { confirm: wrong });
    assert.equal(refused.status, 400, JSON.stringify(wrong));
    assert.equal(refused.body.error.code, 'account_delete_confirm_mismatch');
  }
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), false, '거부된 시도가 탈퇴 기록을 남겼다');
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1, '거부된 시도가 데이터를 지웠다');

  const ok = await post(handle, { confirm: PHRASE });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.pendingDeletion, true);
  assert.equal(ok.body.deleted, false);
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1);
  assert.equal(repo.rowCount('lovetree_workspaces', OTHER), 1);
});

test('이메일 없는 토큰은 영어 고정 문구도 대소문자와 앞뒤 공백 차이만 인정한다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const { handle } = build({ repo });

  // 속이 빈 영어 문구·안을 바꾼 값·한글 문구에 글자를 붙인 값은 모두 400이고 아무것도 지워지지 않는다(500이 아니다).
  for (const wrong of ['DELETE MY ACCOUN', 'DELETE  MY ACCOUNT', 'DELETE MY ACCOUNT.', 'DELETE\tMY ACCOUNT', '탈퇴합니다x', 'delete my account!']) {
    const refused = await post(handle, { confirm: wrong });
    assert.equal(refused.status, 400, JSON.stringify(wrong));
    assert.equal(refused.body.error.code, 'account_delete_confirm_mismatch');
    assert.match(refused.body.error.message, /아무것도 지워지지 않았습니다/);
  }
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: subjectHash(USER) }), false, '거부된 시도가 탈퇴 기록을 남겼다');
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1, '거부된 시도가 데이터를 지웠다');

  const ok = await post(handle, { confirm: '  delete my account ' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.pendingDeletion, true);
  assert.equal(ok.body.deleted, false);
});

test('이메일을 아는 배포에서는 영어 고정 문구도 거부되고 이메일 경로는 그대로다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const { handle } = build({ repo, verified: { productId: PRODUCT, subjectId: USER, email: 'Owner@Example.test' } });

  const byPhrase = await post(handle, { confirm: 'DELETE MY ACCOUNT' });
  assert.equal(byPhrase.status, 400);
  assert.equal(byPhrase.body.error.code, 'account_delete_confirm_mismatch');

  const byEmail = await post(handle, { confirm: '  owner@example.test ' });
  assert.equal(byEmail.status, 200);
  assert.equal(byEmail.body.pendingDeletion, true);
});

test('저장된 이메일이 확인 값이 되고, 삭제하면 함께 지워진다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: 'Owner@Example.test' });
  const { handle } = build({ repo, verified: { productId: PRODUCT, subjectId: USER } });

  const described = await getAccount(handle);
  assert.equal(described.status, 200);
  assert.equal(described.body.confirmKind, 'email');
  assert.equal(described.body.email, 'Owner@Example.test');
  assert.equal('subject' in described.body, false);

  // 대소문자·앞뒤 공백 차이만 인정한다.
  const ok = await post(handle, { confirm: '  owner@example.TEST ' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.pendingDeletion, true);
  assert.equal(await repo.emailFor({ productId: PRODUCT, subjectId: USER }), 'Owner@Example.test', '대기 중에는 이메일도 남는다');
  const finalized = build({ repo }).account;
  await finalized.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(await repo.emailFor({ productId: PRODUCT, subjectId: USER }), null, '실제 삭제 시 저장된 이메일도 지운다');
});

test('GET /api/account는 확인 방식만 알려 주고 사용자 식별자를 내보내지 않는다', async () => {
  const { handle } = build({});
  const described = await getAccount(handle);
  assert.equal(described.status, 200);
  assert.equal(described.body.confirmKind, 'phrase');
  assert.equal('subject' in described.body, false);
  assert.equal('email' in described.body, false);
  assert.equal(JSON.stringify(described.body).includes(USER), false, '응답에 subject 값이 실렸다');
});

test('#1548 GET /api/account: 미로그인과 세션이 끊긴 뒤에는 401이다', async () => {
  const denied = async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); };
  const anon = await getAccount(build({ authenticate: denied }).handle);
  assert.equal(anon.status, 401);
  assert.equal(anon.body.error.code, 'unauthenticated');
  let live = true;
  const authenticate = async () => {
    if (!live) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT, subjectId: USER };
  };
  const { handle } = build({ authenticate });
  const ok = await getAccount(handle);
  assert.equal(ok.status, 200);
  live = false;
  const expired = await getAccount(handle);
  assert.equal(expired.status, 401);
  assert.equal(expired.body.error.code, 'unauthenticated');
});

test('사용자 키가 있는 표를 빠짐없이 지운다 (스키마 누락 검사)', () => {
  const schema = readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8');
  const declared = [...schema.matchAll(/CREATE TABLE IF NOT EXISTS\s+(\w+)\s*\(([\s\S]*?)\n\);/g)]
    .map((match) => ({ table: match[1], body: match[2] }));
  const keys = /(?:^|\s)(\w*subject_id|hidden_by)\s+text/;
  const userKeyed = declared.filter((entry) => keys.test(entry.body)).map((entry) => entry.table);
  const covered = new Set([...ACCOUNT_USER_TABLES.map((entry) => entry.table), ...ACCOUNT_PRESERVED_TABLES]);
  const missing = userKeyed.filter((table) => !covered.has(table));
  assert.deepEqual(missing, [], '탈퇴 경로가 지우지 않는 사용자 키 표가 있다: ' + missing.join(', '));
  const listed = new Set(ACCOUNT_USER_TABLES.map((entry) => entry.table));
  for (const table of listed) assert.ok(declared.some((entry) => entry.table === table), '경로에만 있고 스키마에 없는 표: ' + table);
});


const RPC_SECRET = 'lovetree-account-deletion-test-secret-value-32';
const IDENTITY_SECRET = 'control-plane-ingress-test-secret-value-32';
function signedIncomingDelete(
  subjectId = USER,
  productId = PRODUCT,
  serviceId = randomUUID(),
  at = Math.floor(Date.parse(CLOCK) / 1000)
) {
  const path = '/internal/account/delete';
  const body = Buffer.from(JSON.stringify({ canonical_subject_id: subjectId, product_id: productId }));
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

test('signed internal delete removes only LoveTree data, is idempotent, and rejects replay', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const account = createAccountService({ repo, productId: PRODUCT, now: () => new Date(CLOCK) });
  const claimed = new Set();
  const handler = createTrustedAccountDeleteHandler({
    account, productId: PRODUCT, secret: RPC_SECRET,
    claimServiceRequest: async ({ serviceId }) => {
      if (claimed.has(serviceId)) return false;
      claimed.add(serviceId);
      return true;
    },
    now: () => Math.floor(Date.parse(CLOCK) / 1000)
  });
  const request = signedIncomingDelete();
  const response = await handler(request);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { ok: true, deleted: true });
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
  assert.equal(repo.rowCount('lovetree_workspaces', OTHER), 1);
  assert.equal((await handler(request)).status, 409);
  assert.equal(claimed.size, 1);
});

test('signed internal delete refuses invalid or stale proof and LoveTree admins before touching data', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const admin = { roleFor: async principal => principal.subjectId === USER ? 'admin' : null };
  const account = createAccountService({ repo, productId: PRODUCT, admin });
  let claims = 0;
  const handler = createTrustedAccountDeleteHandler({
    account, productId: PRODUCT, secret: RPC_SECRET,
    claimServiceRequest: async () => { claims++; return true; },
    now: () => Math.floor(Date.parse(CLOCK) / 1000)
  });
  const invalid = signedIncomingDelete();
  invalid.headers['x-padiem-service-proof'] = 'v2=' + '0'.repeat(64);
  assert.equal((await handler(invalid)).status, 401);
  const stale = signedIncomingDelete(USER, PRODUCT, randomUUID(), Math.floor(Date.parse(CLOCK) / 1000) - 301);
  assert.equal((await handler(stale)).status, 401);
  assert.equal(claims, 0, 'invalid signatures and stale timestamps must not claim replay IDs');
  assert.equal((await handler(signedIncomingDelete())).status, 403);
  assert.equal(claims, 1);
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1);
});

function verifyOutboundSignature(url, init, secret) {
  const path = new URL(url).pathname;
  const at = init.headers['x-padiem-service-at'];
  const serviceId = init.headers['x-padiem-service-id'];
  const body = Buffer.from(init.body);
  const canonical = Buffer.concat([
    Buffer.from('v2'), Buffer.from([10]), Buffer.from('POST'), Buffer.from([10]),
    Buffer.from(path), Buffer.from([10]), Buffer.from(at), Buffer.from([10]),
    Buffer.from(serviceId), Buffer.from([10]), body
  ]);
  assert.equal(init.headers['x-padiem-service-proof'], 'v2=' + createHmac('sha256', secret).update(canonical).digest('hex'));
  return JSON.parse(body.toString('utf8'));
}

test('service unlink keeps other links; last-link unlink revokes Auth first and only then removes the common link', async () => {
  const calls = [];
  const workflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: async (url, init) => {
      const path = new URL(url).pathname;
      const secret = path.startsWith('/internal/rpc/') ? IDENTITY_SECRET : RPC_SECRET;
      const payload = verifyOutboundSignature(url, init, secret);
      calls.push({ path, payload });
      if (path.endsWith('/list_active_product_links_for_subject')) {
        return Response.json({ ok: true, links: [
          { product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' },
          { product_id: 'b62', product_user_id: 'usr_chat', state: 'active' }
        ] });
      }
      if (path.endsWith('/remove_product_link')) {
        return Response.json({ ok: true, removed: true, remaining_links: 1, common_account_deleted: false, revoked_sessions: 2, already_deleted: false });
      }
      throw new Error('unexpected endpoint');
    }
  });
  const plan = await workflow.prepare({ subjectId: USER }, { alreadyDeleted: false });
  assert.equal(plan.lastLink, false);
  const result = await workflow.complete({ subjectId: USER }, plan);
  assert.deepEqual(result, { commonAccountDeleted: false });
  assert.deepEqual(calls.map(x => x.path), [
    '/internal/rpc/list_active_product_links_for_subject',
    '/internal/rpc/remove_product_link'
  ]);

  calls.length = 0;
  const lastLinkWorkflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: async (url, init) => {
      const path = new URL(url).pathname;
      const secret = path.startsWith('/internal/rpc/') ? IDENTITY_SECRET : RPC_SECRET;
      const payload = verifyOutboundSignature(url, init, secret);
      calls.push({ path, payload });
      if (path.endsWith('/list_active_product_links_for_subject')) {
        return Response.json({ ok: true, links: [{ product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' }] });
      }
      if (path === '/internal/account-delete/prepare') return Response.json({ ok: true, prepared: true, revoked_sessions: 4 });
      if (path.endsWith('/remove_product_link')) {
        return Response.json({ ok: true, removed: true, remaining_links: 0, common_account_deleted: true, revoked_sessions: 3, already_deleted: false });
      }
      if (path === '/internal/account-delete/complete') return Response.json({ ok: true, deleted: true });
      throw new Error('unexpected endpoint');
    }
  });
  const lastPlan = await lastLinkWorkflow.prepare({ subjectId: USER }, { alreadyDeleted: false });
  assert.equal(lastPlan.lastLink, true);
  assert.deepEqual(await lastLinkWorkflow.complete({ subjectId: USER }, lastPlan), { commonAccountDeleted: true });
  assert.deepEqual(calls.map(x => x.path), [
    '/internal/rpc/list_active_product_links_for_subject',
    '/internal/account-delete/prepare',
    '/internal/rpc/remove_product_link',
    '/internal/account-delete/complete'
  ]);
  assert.equal(calls[1].payload.account_id, USER);
  assert.match(calls[1].payload.operation_id, /^[0-9a-f-]{36}$/);
  assert.deepEqual(calls[3].payload, calls[1].payload);
});

test('failed shared unlink leaves the common link untouched and a deleted product can retry', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  let completions = 0;
  const workflow = {
    async prepare(_verified, { alreadyDeleted }) { return { alreadyDeleted }; },
    async complete(_verified, plan) {
      completions++;
      if (completions === 1) throw new ApiError(503, 'shared_account_unavailable', 'retry');
      return { commonAccountDeleted: true };
    }
  };
  const verified = { productId: PRODUCT, subjectId: USER };
  const rawAuth = async () => verified;
  const guard = createDeletedAccountGuard({
    authenticate: rawAuth,
    account: createAccountService({ repo, productId: PRODUCT }),
    productId: PRODUCT
  });
  const service = createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT });
  const account = createAccountService({ repo, productId: PRODUCT, now: () => new Date(CLOCK) });
  const handle = createApiHandler({
    authenticate: guard,
    accountDeleteAuthenticate: rawAuth,
    accountDeleteWorkflow: workflow,
    service, productId: PRODUCT, account, allowedOrigins: [ORIGIN]
  });
  const first = await post(handle, { confirm: PHRASE });
  assert.equal(first.status, 200);
  assert.equal(first.body.pendingDeletion, true);
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 1);
  await assert.rejects(() => guard({}), error => error.code === 'account_delete_pending');
  await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
  await assert.rejects(() => guard({}), error => error.code === 'account_deleted');
  const failed = await post(handle, { confirm: PHRASE });
  assert.equal(failed.status, 503);
  assert.equal(failed.body.error.code, 'shared_account_unavailable');

  const retry = await post(handle, { confirm: PHRASE });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.commonAccountDeleted, true);
  assert.equal(retry.body.alreadyDeleted, true);
  assert.equal(completions, 2);
});


test('failed last-link unlink aborts the Auth lock and keeps the common link retryable', async () => {
  const calls = [];
  const workflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: async (url, init) => {
      const path = new URL(url).pathname;
      const secret = path.startsWith('/internal/rpc/') ? IDENTITY_SECRET : RPC_SECRET;
      const payload = verifyOutboundSignature(url, init, secret);
      calls.push({ path, payload });
      if (path.endsWith('/list_active_product_links_for_subject')) {
        return Response.json({ ok: true, links: [{ product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' }] });
      }
      if (path === '/internal/account-delete/prepare') {
        return Response.json({ ok: true, prepared: true, revoked_sessions: 1 });
      }
      if (path.endsWith('/remove_product_link')) {
        return Response.json({ ok: false }, { status: 503 });
      }
      if (path === '/internal/account-delete/abort') {
        return Response.json({ ok: true, aborted: true });
      }
      throw new Error('unexpected endpoint');
    }
  });
  const plan = await workflow.prepare({ subjectId: USER }, { alreadyDeleted: false });
  await assert.rejects(() => workflow.complete({ subjectId: USER }, plan), { code: 'shared_account_unavailable' });
  assert.deepEqual(calls.map(x => x.path), [
    '/internal/rpc/list_active_product_links_for_subject',
    '/internal/account-delete/prepare',
    '/internal/rpc/remove_product_link',
    '/internal/account-delete/abort'
  ]);
  assert.deepEqual(calls[3].payload, calls[1].payload);
});

// #1977: 연결 해제가 실패한 뒤 설정 창을 닫았다 열면 탈퇴를 이어서 끝낼 수 있어야 한다.
// 실제 요청 경로(index.js와 같은 조립: 옛 세션 가드 + 탈퇴 전용 인증)로 잰다. 연결 해제 쪽 Identity는 가짜 응답이다.
function fakeIdentity({ failRemoveTimes = 0, listFails = false } = {}) {
  const state = {
    links: [
      { product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' },
      { product_id: 'other-service', product_user_id: 'usr_other', state: 'active' }
    ],
    failRemoveTimes, listFails, removeCalls: 0
  };
  state.fetch = async (url) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/list_active_product_links_for_subject')) {
      if (state.listFails) return Response.json({ ok: false }, { status: 503 });
      return Response.json({ ok: true, links: state.links.filter(link => link.state === 'active') });
    }
    if (path.endsWith('/remove_product_link')) {
      state.removeCalls += 1;
      if (state.failRemoveTimes > 0) { state.failRemoveTimes -= 1; return Response.json({ ok: false }, { status: 503 }); }
      state.links = state.links.filter(link => link.product_id !== PRODUCT);
      return Response.json({ ok: true, removed: true, common_account_deleted: false, already_deleted: false, remaining_links: state.links.length, revoked_sessions: 0 });
    }
    throw new Error('unexpected identity call: ' + path);
  };
  return state;
}

function buildWithIdentity(fake, { authenticate = null } = {}) {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  let deleteAllCalls = 0;
  const original = repo.deleteAll.bind(repo);
  repo.deleteAll = async (...args) => { deleteAllCalls += 1; return original(...args); };
  const verified = { productId: PRODUCT, subjectId: USER };
  const rawAuth = authenticate || (async () => verified);
  const account = createAccountService({ repo, productId: PRODUCT, now: () => new Date(CLOCK) });
  const guard = createDeletedAccountGuard({ authenticate: rawAuth, account, productId: PRODUCT });
  const workflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: fake.fetch
  });
  const handle = createApiHandler({
    authenticate: guard,
    accountDeleteAuthenticate: rawAuth,
    accountDeleteWorkflow: workflow,
    service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
    productId: PRODUCT, account, allowedOrigins: [ORIGIN]
  });
  return { repo, handle, deleteAllCalls: () => deleteAllCalls, account };
}

// #2382: 일반 탈퇴는 대기 행부터 남긴다. 실제 삭제 뒤 연결 해제 시험은 여기서 실제 삭제까지 끝낸다.
async function finalizePending(account) {
  return account.finalizeExpiredPendingSubject({ subjectId: USER });
}

test('#1977 연결 해제가 실패한 뒤 설정을 다시 열면 GET /api/account가 이어서 할 탈퇴를 알려 준다', async () => {
  const fake = fakeIdentity({ failRemoveTimes: 1 });
  const { handle, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  const first = await post(handle, { confirm: PHRASE });
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, 'shared_account_unavailable');
  // 닫았다 다시 연 설정 창은 GET을 한 번 더 부른다. 탈퇴 기록이 있어도 연결이 남았으면 401이 아니다.
  const reopened = await getAccount(handle);
  assert.equal(reopened.status, 200, '연결이 남아 있으면 옛 세션 가드가 막지 않는다');
  assert.equal(reopened.body.pendingUnlink, true);
  assert.equal(reopened.body.deleted, true);
  assert.equal(reopened.body.confirmKind, 'phrase');
  assert.equal(JSON.stringify(reopened.body).includes(USER), false, '응답에 subject 값이 실렸다');
});

test('#1977 이어서 하기: 끝난 자료 삭제는 다시 하지 않고 연결 해제 단계부터 다시 한다', async () => {
  const fake = fakeIdentity({ failRemoveTimes: 1 });
  const { handle, deleteAllCalls, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, { confirm: PHRASE })).status, 503);
  assert.equal(deleteAllCalls(), 1);
  const retry = await post(handle, { confirm: PHRASE });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.alreadyDeleted, true, '자료는 이미 지워졌다고 알려 준다');
  assert.equal(deleteAllCalls(), 1, '자료 삭제는 한 번만 한다');
  assert.equal(fake.removeCalls, 2, '연결 해제는 실패한 단계부터 다시 시도한다');
  assert.equal(fake.links.some(link => link.product_id === PRODUCT), false, '이 제품 연결이 풀렸다');
  assert.equal(fake.links.some(link => link.product_id === 'other-service'), true, '다른 서비스 연결은 그대로다');
  // 끝나고 나면 다시 열어도 이어서 할 것이 없으므로 옛 세션은 401이다.
  const done = await getAccount(handle);
  assert.equal(done.status, 401);
  assert.equal(done.body.error.code, 'account_deleted');
});

test('#1977 연결까지 모두 풀린 탈퇴는 GET /api/account가 401이다', async () => {
  const fake = fakeIdentity();
  const { handle, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, { confirm: PHRASE })).status, 200);
  const after = await getAccount(handle);
  assert.equal(after.status, 401);
  assert.equal(after.body.error.code, 'account_deleted');
});

test('#1977 연결 상태를 확인하지 못하면 GET /api/account는 503이다(없는 것으로 치지 않는다)', async () => {
  const fake = fakeIdentity({ failRemoveTimes: 1 });
  const { handle, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, { confirm: PHRASE })).status, 503);
  fake.listFails = true;
  const unknown = await getAccount(handle);
  assert.equal(unknown.status, 503);
  assert.equal(unknown.body.error.code, 'account_state_unavailable');
});

// #1977 두 번째 항목: 이 제품의 마지막 연결을 끊은 뒤 공통 계정 최종 파기(Auth /internal/account-delete/complete)가 실패하면.
// 가짜 공통 계정 — Identity(제품 연결·공통 계정)와 Auth(로그인 매핑·5분 잠금)를 한 곳에서 흉내 낸다. 응답은 정본 코드
// (skerishKang/ai-revenue-lab: packages/padiem-control-plane/identity_authority_durable.py remove_product_link·
// list_active_product_links_for_subject, apps/padiem-auth/worker.mjs·state.mjs account-delete)의 답과 같은 모양이다.
// - Identity: 마지막 연결 해제가 공통 계정을 파기한다. 파기된 계정의 연결 목록은 비어 있고, 다시 해제를 부르면 '이미 없음'
//   (removed:false, already_deleted:true, common_account_deleted:true)으로 답한다.
// - Auth: prepare 가 잠금(operation_id)을 걸고, complete 는 그 잠금이 있을 때만 로그인 매핑을 지운다(없으면 409).
//   이미 파기된 계정도 새 잠금으로 complete 를 다시 부르면 같은 성공으로 답한다(#7648). abort 는 잠금을 푼다.
// 실제 운영 Identity·Auth에는 요청하지 않는다.
const TIMEOUT = () => new DOMException('The operation was aborted due to timeout', 'TimeoutError');
function fakeCommonAccount({ completeFailures = [], removeFailures = 0 } = {}) {
  const state = {
    links: [{ product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' }],
    identitySubject: 'active',
    authAccount: 'active',
    authLock: null,
    calls: []
  };
  const failures = [...completeFailures];
  state.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    const payload = JSON.parse(Buffer.from(init.body).toString('utf8'));
    state.calls.push(path);
    if (path.endsWith('/list_active_product_links_for_subject')) {
      return Response.json({ ok: true, links: state.identitySubject === 'active' ? state.links : [] });
    }
    if (path.endsWith('/remove_product_link')) {
      if (removeFailures > 0) { removeFailures -= 1; return Response.json({ ok: false }, { status: 503 }); }
      if (state.identitySubject === 'deleted') {
        return Response.json({ ok: true, removed: false, remaining_links: 0, common_account_deleted: true, revoked_sessions: 0, already_deleted: true });
      }
      const before = state.links.length;
      state.links = state.links.filter(link => link.product_id !== PRODUCT);
      if (state.links.length === 0 && payload.account_deletion_operation_id === null) return Response.json({ ok: false }, { status: 409 });
      const last = state.links.length === 0;
      if (last) state.identitySubject = 'deleted';
      return Response.json({ ok: true, removed: state.links.length < before, remaining_links: state.links.length, common_account_deleted: last, revoked_sessions: 1, already_deleted: false });
    }
    if (path === '/internal/account-delete/prepare') {
      if (state.authLock && state.authLock !== payload.operation_id) return Response.json({ error: 'account_deletion_busy' }, { status: 409 });
      state.authLock = payload.operation_id;
      return Response.json({ ok: true, prepared: true, revoked_sessions: state.authAccount === 'active' ? 1 : 0 });
    }
    if (path === '/internal/account-delete/complete') {
      const failure = failures.shift() ?? null;
      if (failure === 'error') return Response.json({ error: 'account_deletion_unavailable' }, { status: 503 });
      if (failure === 'timeout') throw TIMEOUT();
      if (state.authLock !== payload.operation_id) return Response.json({ error: 'account_deletion_lock_missing' }, { status: 409 });
      state.authAccount = 'deleted';
      state.authLock = null;
      if (failure === 'timeout-after-done') throw TIMEOUT();
      return Response.json({ ok: true, deleted: true });
    }
    if (path === '/internal/account-delete/abort') {
      if (state.authLock !== payload.operation_id) return Response.json({ error: 'account_deletion_lock_missing' }, { status: 409 });
      state.authLock = null;
      return Response.json({ ok: true, aborted: true });
    }
    throw new Error('unexpected common-account call: ' + path);
  };
  return state;
}

const LIST = '/internal/rpc/list_active_product_links_for_subject';
const REMOVE = '/internal/rpc/remove_product_link';
const AUTH_PREPARE = '/internal/account-delete/prepare';
const AUTH_COMPLETE = '/internal/account-delete/complete';
const AUTH_ABORT = '/internal/account-delete/abort';

for (const [mode, label] of [['error', '오류(503)'], ['timeout', '시간 초과'], ['timeout-after-done', '시간 초과(Auth 는 이미 파기)']]) {
  test('#1977-2 마지막 연결을 끊은 뒤 최종 파기가 ' + label + '로 실패하면 자료 삭제·연결 해제는 다시 하지 않고 마지막 정리만 다시 한다', async () => {
    const fake = fakeCommonAccount({ completeFailures: [mode] });
    const { repo, handle, deleteAllCalls, account } = buildWithIdentity(fake);
    assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
    await finalizePending(account);
    const first = await post(handle, { confirm: PHRASE });
    assert.equal(first.status, 503);
    assert.equal(first.body.error.code, 'shared_account_final_pending');
    assert.match(first.body.error.message, /탈퇴가 거의 끝났어요/);
    assert.match(first.body.error.message, /마지막 정리를 다시 해 주세요/);
    assert.deepEqual(fake.calls, [LIST, AUTH_PREPARE, REMOVE, AUTH_COMPLETE, AUTH_ABORT]);
    // 남는 것: 러브트리 자료·연결·Identity 공통 계정은 지워졌다. Auth 로그인 매핑은 실패 모양에 따라 남거나 이미 지워졌다.
    assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
    assert.equal(fake.links.length, 0);
    assert.equal(fake.identitySubject, 'deleted');
    assert.equal(fake.authAccount, mode === 'timeout-after-done' ? 'deleted' : 'active');
    assert.equal(fake.authLock, null, '실패 뒤 Auth 잠금은 풀려 있어 다시 시도가 바로 새 잠금을 건다');
    // 옛 세션은 그대로 러브트리 API에서 막힌다.
    const workspace = await handle({ method: 'GET', path: '/api/workspace', headers: {} });
    assert.equal(workspace.status, 401);
    assert.equal(workspace.body.error.code, 'account_deleted');
    // 설정 창을 다시 열면 '마지막 정리'가 남았다고 알려 준다(#1986 의 이어서 하기와 같은 방식).
    const reopened = await getAccount(handle);
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.pendingFinal, true);
    assert.equal(reopened.body.pendingUnlink, undefined);
    assert.equal(reopened.body.deleted, true);
    assert.equal(reopened.body.confirmKind, 'phrase');
    assert.equal(JSON.stringify(reopened.body).includes(USER), false, '응답에 subject 값이 실렸다');
    // 같은 확인으로 다시 누르면 Auth 최종 파기만 새 잠금으로 다시 한다.
    fake.calls.length = 0;
    const retry = await post(handle, { confirm: PHRASE });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.alreadyDeleted, true);
    assert.equal(retry.body.commonAccountDeleted, true);
    assert.deepEqual(fake.calls, [LIST, AUTH_PREPARE, AUTH_COMPLETE], '연결 해제를 다시 부르지 않는다');
    assert.equal(deleteAllCalls(), 1, '자료 삭제는 한 번만 한다');
    assert.equal(fake.authAccount, 'deleted', 'Auth 로그인 매핑까지 지워졌다');
    assert.equal(fake.authLock, null);
  });
}

test('#1977-2 마지막 정리를 다시 해도 실패하면 503 으로 남고, 그다음 시도에서 끝낸다', async () => {
  const fake = fakeCommonAccount({ completeFailures: ['error', 'timeout'] });
  const { handle, deleteAllCalls, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, { confirm: PHRASE })).status, 503);
  fake.calls.length = 0;
  const again = await post(handle, { confirm: PHRASE });
  assert.equal(again.status, 503);
  assert.equal(again.body.error.code, 'shared_account_final_pending');
  assert.deepEqual(fake.calls, [LIST, AUTH_PREPARE, AUTH_COMPLETE, AUTH_ABORT]);
  assert.equal(fake.authLock, null);
  assert.equal((await getAccount(handle)).body.pendingFinal, true);
  const done = await post(handle, { confirm: PHRASE });
  assert.equal(done.status, 200);
  assert.equal(done.body.commonAccountDeleted, true);
  assert.equal(fake.authAccount, 'deleted');
  assert.equal(deleteAllCalls(), 1);
});

test('#1977-2 Identity 가 공통 계정이 이미 없다(already_deleted)고 답하면 성공으로 보고 최종 파기를 마친다', async () => {
  const fake = fakeCommonAccount();
  // 연결 목록을 읽은 뒤 해제 전에 다른 쪽(전체 탈퇴)이 공통 계정을 먼저 파기한 경우.
  const listed = fake.fetch;
  fake.fetch = async (url, init) => {
    const response = await listed(url, init);
    if (new URL(url).pathname.endsWith('/list_active_product_links_for_subject')) fake.identitySubject = 'deleted';
    return response;
  };
  const { handle, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  const response = await post(handle, { confirm: PHRASE });
  assert.equal(response.status, 200);
  assert.equal(response.body.commonAccountDeleted, true);
  assert.deepEqual(fake.calls, [LIST, AUTH_PREPARE, REMOVE, AUTH_COMPLETE]);
  assert.equal(fake.authAccount, 'deleted');
});

test('#1977-2 다른 제품 연결이 남아 있으면 다시 눌러도 공통 계정은 지우지 않는다', async () => {
  const fake = fakeIdentity();
  const { handle, account } = buildWithIdentity(fake);
  assert.equal((await post(handle, { confirm: PHRASE })).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, { confirm: PHRASE })).status, 200);
  // fakeIdentity 는 Auth 호출을 받지 않는다(받으면 실패). 다시 눌러도 Auth 최종 파기를 부르지 않아야 200 이다.
  const again = await post(handle, { confirm: PHRASE });
  assert.equal(again.status, 200);
  assert.equal(again.body.commonAccountDeleted, false);
  assert.equal(fake.links.some(link => link.product_id === 'other-service'), true);
});

// #1977: 탈퇴가 연결 해제(#1986 상태)나 최종 파기(#2009 상태)에서 멈춘 뒤 세션이 끝나 다시 로그인한 경우.
// 가짜 Auth 세션: Auth 준비(prepare)가 이 계정의 세션을 모두 끊는다. 다시 로그인은 로그인 매핑이 남아 있고 잠금이 없을 때만 된다.
// 다시 로그인한 새 세션으로도 작업공간은 탈퇴 기록 때문에 401 이고, GET /api/account 는 남은 단계를 알려 주며,
// 같은 확인으로 남은 단계만 끝낼 수 있어야 한다. (서버는 고치지 않았다 — 이 동작을 지킨다. 화면 쪽은 tests/v41-account-settings.test.mjs.)
function withSessions(fake) {
  const sessions = new Set();
  let next = 0;
  const fetchCommon = fake.fetch;
  fake.fetch = async (url, init) => {
    if (new URL(url).pathname === '/internal/account-delete/prepare') sessions.clear();
    return fetchCommon(url, init);
  };
  return {
    login() {
      if (fake.authAccount !== 'active' || fake.authLock) return null;
      const id = 'sess_' + (++next);
      sessions.add(id);
      return id;
    },
    authenticate: async (request) => {
      const id = String(request?.headers?.cookie ?? '').replace(/^session=/, '');
      if (!sessions.has(id)) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
      return { productId: PRODUCT, subjectId: USER };
    }
  };
}
const as = (session, request) => ({ ...request, headers: { ...(request.headers || {}), cookie: 'session=' + session } });

for (const [mode, label, options, pendingKey] of [
  ['unlink', '연결 해제 실패(#1986 상태)', { removeFailures: 1 }, 'pendingUnlink'],
  ['final', '최종 파기 실패(#2009 상태)', { completeFailures: ['error'] }, 'pendingFinal']
]) {
  test('#1977 ' + label + ' 뒤 세션이 끝나 다시 로그인해도 남은 단계를 알려 주고 같은 확인으로 그 단계만 끝낸다', async () => {
    const fake = fakeCommonAccount(options);
    const auth = withSessions(fake);
    const { repo, handle, deleteAllCalls, account: accountService } = buildWithIdentity(fake, { authenticate: auth.authenticate });
    const first = auth.login();
    assert.ok(first, '처음 로그인');
    assert.equal((await handle(as(first, { method: 'POST', path: '/api/account/delete', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ confirm: PHRASE }) }))).body.pendingDeletion, true);
    await finalizePending(accountService);
    const failed = await handle(as(first, { method: 'POST', path: '/api/account/delete', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ confirm: PHRASE }) }));
    assert.equal(failed.status, 503);
    assert.equal(failed.body.error.code, mode === 'unlink' ? 'shared_account_unavailable' : 'shared_account_final_pending');
    // Auth 준비가 세션을 끊었다 — 옛 세션은 더 쓸 수 없다(15분 뒤 새로 고침도 안 된다).
    assert.equal((await handle(as(first, { method: 'GET', path: '/api/account', headers: {} }))).status, 401);
    // 실패 뒤 잠금이 풀려 로그인 매핑으로 다시 로그인된다.
    const again = auth.login();
    assert.ok(again, '다시 로그인된다');
    const workspace = await handle(as(again, { method: 'GET', path: '/api/workspace', headers: {} }));
    assert.equal(workspace.status, 401);
    assert.equal(workspace.body.error.code, 'account_deleted', '화면이 이 코드를 보고 남은 단계를 묻는다');
    const account = await handle(as(again, { method: 'GET', path: '/api/account', headers: {} }));
    assert.equal(account.status, 200);
    assert.equal(account.body[pendingKey], true);
    assert.equal(account.body.confirmKind, 'phrase');
    assert.equal(JSON.stringify(account.body).includes(USER), false, '응답에 subject 값이 실렸다');
    fake.calls.length = 0;
    const finished = await handle(as(again, { method: 'POST', path: '/api/account/delete', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ confirm: PHRASE }) }));
    assert.equal(finished.status, 200);
    assert.equal(finished.body.alreadyDeleted, true);
    assert.equal(finished.body.commonAccountDeleted, true);
    assert.deepEqual(fake.calls, mode === 'unlink' ? [LIST, AUTH_PREPARE, REMOVE, AUTH_COMPLETE] : [LIST, AUTH_PREPARE, AUTH_COMPLETE], '이미 끝난 단계는 다시 하지 않는다');
    assert.equal(deleteAllCalls(), 1, '자료 삭제는 한 번만 한다');
    assert.equal(repo.rowCount('lovetree_workspaces', USER), 0);
    assert.equal(fake.authAccount, 'deleted');
    assert.equal(auth.login(), null, '끝나면 다시 로그인할 수 없다');
  });
}

test('#2441 번역 표 3개는 탈퇴 때 함께 지우는 목록에 있다 — 글쓴이 키 두 표와 요청자 요약값 횟수 표', () => {
  const byTable = new Map(ACCOUNT_USER_TABLES.map((entry) => [entry.table, entry.where]));
  assert.equal(byTable.get('lovetree_text_translations'), 'author_subject_id = $2');
  assert.equal(byTable.get('lovetree_text_language_detections'), 'author_subject_id = $2');
  assert.match(byTable.get('lovetree_translation_daily_usage'), /subject_hash = encode\(sha256\(convert_to\(\$2, 'UTF8'\)\), 'hex'\)/, '계정 번호의 SHA-256 요약값(subjectHash 와 같은 계산)으로 찾는다');
  assert.equal(subjectHash(USER).length, 64);
});

test('#3067 새 계정(메일 행·역할·등급 없음) GET /api/account 는 200 이고 JSON 으로 답한다', async () => {
  const repo = createMemoryAccountRepo();
  const { handle } = build({ repo });
  const response = await getAccount(handle);
  assert.equal(response.status, 200);
  assert.equal(response.body.confirmKind, 'phrase', '메일 행이 없으면 고정 문구 확인 방식이다');
  assert.equal(response.body.tier, 'free');
  assert.equal(response.body.unlimited, false);
  assert.equal(response.body.deleted, false);
  assert.equal(JSON.stringify(response.body).includes(USER), false, '응답에 subject 식별자가 실리지 않는다');
  // 메일 행이 있는 새 계정(가입 직후)도 같다.
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: 'new@example.com' });
  const withMail = await getAccount(handle);
  assert.equal(withMail.status, 200);
  assert.equal(withMail.body.confirmKind, 'email');
  assert.equal(withMail.body.email, 'new@example.com');
});

test('#3067 등급·PADIEM 읽기가 끝없이 응답하지 않아도 /api/account 는 기한 안에 200 JSON 이다', async () => {
  const repo = createMemoryAccountRepo();
  await repo.upsertEmail({ productId: PRODUCT, subjectId: USER, email: 'new@example.com' });
  const never = () => new Promise(() => {});
  // 화면이 늘 부르는 /api/account — 한 곁가지 읽기(등급·PADIEM 창구)가 멈춰도 응답은 멈추면 안 된다(#3067).
  const account = createAccountService({
    repo, productId: PRODUCT, now: () => new Date(CLOCK),
    unlimited: { describeTier: never, isUnlimited: never }
  });
  const authenticate = async () => ({ productId: PRODUCT, subjectId: USER });
  const service = createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT });
  const handle = createApiHandler({ authenticate, accountDeleteAuthenticate: authenticate, service, productId: PRODUCT, account, allowedOrigins: [] });
  const started = Date.now();
  const response = await getAccount(handle);
  const elapsed = Date.now() - started;
  assert.equal(response.status, 200, '멈추지 않고 200 이다');
  assert.equal(response.body.confirmKind, 'email');
  assert.equal(response.body.tier, 'free', '기한이 지나면 무료로 닫는다');
  assert.equal(response.body.unlimited, false, '무제한으로 열지 않는다');
  assert.equal(response.body.deleted, false);
  assert.ok(elapsed < 5000, `기한(약 2.5초) 안에 끝나야 한다 — ${elapsed}ms`);
});

test('#3135 댓글 안 보기 기록도 계정 탈퇴 때 함께 삭제된다', async () => {
  const byTable = new Map(ACCOUNT_USER_TABLES.map((entry) => [entry.table, entry.where]));
  assert.equal(byTable.get('lovetree_viewer_hides'), 'subject_id = $2', '안 보기 기록은 계정 키로 삭제 대상에 있다');
  const repo = createMemoryAccountRepo();
  repo.seed('lovetree_viewer_hides', { productId: PRODUCT, subjects: [USER], kind: 'comment', itemId: 'comment-hide-3135', title: '신고한 댓글' });
  repo.seed('lovetree_viewer_hides', { productId: PRODUCT, subjects: [OTHER], kind: 'comment', itemId: 'other-hide-3135', title: '다른 사람 댓글' });
  const media = { async removeAccount() {} };
  const { handle, account } = build({ repo, mediaStore: media });
  assert.equal((await post(handle, { confirm: PHRASE })).status, 200);
  const expired = await repo.listExpiredPendingDeletions({ productId: PRODUCT, now: new Date(Date.parse(CLOCK) + 31 * 24 * 60 * 60 * 1000) });
  assert.equal(expired.length, 1);
  const finalized = await account.finalizeExpiredPendingSubject({ subjectId: USER });
  assert.equal(finalized.deleted, true);
  assert.equal(repo.rowCount('lovetree_viewer_hides', USER), 0, '탈퇴한 계정의 댓글 안 보기 기록이 함께 삭제된다');
  assert.equal(repo.rowCount('lovetree_viewer_hides', OTHER), 1, '다른 계정의 안 보기 기록은 남는다');
});
