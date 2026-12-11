import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT_SEEN_DAY_MS, createAccountEmailMonitor, createAccountSeenAuth } from '../server/account-seen.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { createAdminCustomersHandler, createAdminCustomersService } from '../server/admin-customers.js';
import { createOpsNotifier } from '../server/ops-notify.js';
import { createMemoryAccountSeenRepo } from '../server/testing/memory-account-seen-repo.js';
import { createMemoryAdminCustomersRepo } from '../server/testing/memory-admin-customers-repo.js';
import { createMemoryStatsRepo } from '../server/testing/memory-stats-repo.js';
import { customerRows } from '../src/admin-view.js';
import { parseAccountsRecentArgs, runAccountsRecent } from '../tools/accounts-recent.mjs';
import { parsePersonaKeyArgs, runPersonaKeyCommand } from '../tools/persona-key.mjs';

const productId = 'test-lovetree';
const subjectId = 'sub_1234567890abcdef';
const linkedId = 'sub_876543210fedcba9';
const firstSeenAt = '2026-12-04T03:00:00.000Z';
const linkedAt = '2026-12-03T03:00:00.000Z';
const email = ['demo.user', 'example.test'].join('@');
const linkedEmail = { productId, subjectId: linkedId, email, createdAt: linkedAt, updatedAt: linkedAt };
const principal = { productId, subjectId };

test('#2166 인증된 첫 요청을 기록하고 같은 계정은 24시간에 한 번만 쓴다', async () => {
  const repo = createMemoryAccountSeenRepo();
  const recordSeen = repo.recordSeen;
  let writes = 0;
  let now = Date.parse(firstSeenAt);
  let deleted = false;
  repo.recordSeen = async entry => {
    writes += 1;
    return recordSeen(entry);
  };
  const guarded = createDeletedAccountGuard({
    authenticate: async request => request.principal ?? null,
    account: { isDeleted: async () => deleted },
    productId
  });
  const authenticate = createAccountSeenAuth({ authenticate: guarded, repo, productId, now: () => now });

  assert.equal(await authenticate({ path: '/api/workspace' }), null);
  assert.equal(await authenticate({ path: '/v41/', principal }), principal);
  await assert.rejects(
    () => authenticate({ path: '/api/workspace', principal: { ...principal, productId: 'another-product' } }),
    { code: 'product_mismatch' }
  );
  assert.equal(writes, 0);

  const request = { path: '/api/workspace', principal };
  assert.deepEqual(await Promise.all([authenticate(request), authenticate(request)]), [principal, principal]);
  assert.equal(writes, 1);
  now += ACCOUNT_SEEN_DAY_MS - 1;
  await authenticate(request);
  assert.equal(writes, 1);
  const [first] = await repo.listRecent({ productId });
  assert.equal(first.firstSeenAt, firstSeenAt);
  assert.equal(first.lastSeenAt, firstSeenAt);
  assert.equal(await recordSeen({ ...principal, seenAt: new Date(now) }), firstSeenAt, '다른 서버의 요청도 같은 간격을 따른다');

  now += 1;
  await authenticate(request);
  const [again] = await repo.listRecent({ productId });
  assert.equal(writes, 2);
  assert.equal(again.firstSeenAt, firstSeenAt);
  assert.equal(again.lastSeenAt, new Date(now).toISOString());
  assert.deepEqual(await repo.listRecent({ productId: 'another-product' }), []);

  now += ACCOUNT_SEEN_DAY_MS;
  deleted = true;
  await assert.rejects(() => authenticate(request), { code: 'account_deleted' });
  assert.equal(writes, 2);
});

test('#2166 운영 도구는 새 계정을 찾아 앞 12자와 가린 메일을 보여 준다', async () => {
  const repo = createMemoryAccountSeenRepo({
    emails: [linkedEmail],
    handles: [{ ...principal, handle: 'garden_01' }],
    roles: [{ ...principal, role: 'tester' }]
  });
  await repo.recordSeen({ ...principal, seenAt: new Date(firstSeenAt) });
  const screen = [];
  const print = line => screen.push(line);
  await runAccountsRecent({ args: parseAccountsRecentArgs(['--limit', '1', '--since', '2026-12-04']), repo, productId, print });
  assert.equal(screen.length, 2);
  assert.equal(screen[1], 'sub_12345678 · garden_01 · 없음 · 시험 계정 · ' + firstSeenAt + ' · ' + firstSeenAt);

  const found = [];
  await runAccountsRecent({
    args: parseAccountsRecentArgs(['--email', email.toUpperCase()]), repo, productId, print: line => found.push(line)
  });
  assert.equal(found[1], 'sub_87654321 · 없음 · d…@example.test · 일반 · ' + linkedAt + ' · ' + linkedAt);
  assert.ok(!found.join('\n').includes(email));
  assert.ok(!found.join('\n').includes(linkedId));
  assert.throws(() => parseAccountsRecentArgs(['--since', '2026-02-31']), /--since/);
  assert.throws(() => parseAccountsRecentArgs(['--limit', '0']), /--limit/);
});

test('#2166 키 도구는 메일 연결이 없어도 앞 12자로 한 계정을 찾는다', async () => {
  const repo = createMemoryAccountSeenRepo();
  await repo.recordSeen({ ...principal, seenAt: new Date(firstSeenAt) });
  const listed = [];
  const printed = [];
  const run = argv => runPersonaKeyCommand({
    args: parsePersonaKeyArgs(argv),
    service: { list: async ({ subjectId: target }) => { listed.push(target); return []; } },
    accountByEmail: async () => null,
    subjectsForPrefix: prefix => repo.subjectsForPrefix({ productId, prefix }),
    print: line => printed.push(line)
  });
  assert.equal(await run(['list', '--email', email]), 3);
  assert.ok(printed.some(line => line.includes('--account')));
  assert.ok(!printed.join('\n').includes(email));
  const prefix = subjectId.slice(0, 12);
  assert.equal(await run(['list', '--account', prefix]), 0);
  assert.deepEqual(listed, [subjectId]);

  await repo.recordSeen({ productId, subjectId: prefix + 'ffff0000', seenAt: new Date(firstSeenAt) });
  assert.equal(await run(['list', '--account', prefix]), 3);
  assert.equal(await run(['list', '--account', subjectId]), 0);
  assert.deepEqual(listed, [subjectId, subjectId]);
});

test('#2166 관리자 목록과 집계에 메일이 없는 계정이 나오고 목록 위 경고를 만든다', async () => {
  const accountSeen = createMemoryAccountSeenRepo({ emails: [linkedEmail] });
  await accountSeen.recordSeen({ ...principal, seenAt: new Date(firstSeenAt) });
  const adminService = createAdminCustomersService({
    repo: createMemoryAdminCustomersRepo({ accountSeen }),
    feedbackRepo: { listBySubject: async () => [] },
    productId,
    admin: { roleFor: async () => 'admin' }
  });
  const handle = createAdminCustomersHandler({
    authenticate: async () => ({ productId, subjectId: 'admin' }),
    service: adminService,
    productId
  });

  const response = await handle({ path: '/api/admin/customers' });
  assert.equal(response.body.missingEmailCount, 1);
  assert.deepEqual(response.body.customers.map(row => [row.subjectId, row.hasEmail, row.firstSeenAt]), [
    [subjectId, false, firstSeenAt],
    [linkedId, true, linkedAt]
  ]);
  assert.ok(!JSON.stringify(response.body).includes(email));
  assert.equal(customerRows({ ok: true, payload: response.body }).emailWarning, '메일 연결이 안 된 계정 1개');
  const detail = await handle({ path: '/api/admin/customers/' + subjectId });
  assert.equal(detail.body.customer.lastSeenAt, firstSeenAt);
  assert.equal(detail.body.customer.hasEmail, false);

  const stats = createMemoryStatsRepo({
    accountSeen,
    workspaceRepo: { documents: async () => [] },
    shareRepo: { allForProduct: async () => [] }
  });
  const totals = await stats.aggregate({ productId, since: firstSeenAt });
  assert.equal(totals.accountsReal, 2);
  assert.equal(totals.accountsNewReal, 1);
});

test('#2166 한국 시각으로 지난 하루에 새 계정만 있고 메일 기록이 없으면 운영 알림을 한 번 보낸다', async () => {
  const emails = [];
  const repo = createMemoryAccountSeenRepo({ emails });
  const posts = [];
  const makeMonitor = () => createAccountEmailMonitor({ repo, productId, notifier, now: () => now });
  const notifier = createOpsNotifier({
    url: 'https://ops.example.test/notice',
    key: 'fake',
    fetchImpl: async (_url, options) => {
      posts.push(JSON.parse(options.body));
      return { status: 200 };
    }
  });
  let now = Date.parse('2026-12-04T14:59:59.000Z');
  try {
    await repo.recordSeen({ ...principal, seenAt: new Date(firstSeenAt) });
    assert.deepEqual(await makeMonitor()(), { newAccounts: 0, emailWrites: 0 });
    assert.equal(posts.length, 0, '진행 중인 한국 날짜는 아직 확인하지 않는다');
    now += 1000;
    emails.push({ ...linkedEmail, updatedAt: firstSeenAt });
    assert.deepEqual(await makeMonitor()(), { newAccounts: 1, emailWrites: 1 });
    assert.equal(posts.length, 0, '그날 기존 계정의 메일 기록이 갱신됐으면 보내지 않는다');

    emails.pop();
    const check = makeMonitor();
    assert.deepEqual(await check(), { newAccounts: 1, emailWrites: 0 });
    assert.equal(await check(), null);
    assert.deepEqual(posts, [{
      site: 'lovetree', kind: 'feedback_new', audience: 'real',
      title: '[계정] 새 계정 확인 · 메일 기록 0건', source_id: 'account-email-gap-2026-12-04'
    }]);
  } finally {
    notifier.close();
  }
});

// #2407 3단계: 접속 기록이 실제로 쓰인 요청만 방문자 일별 개수로 넘긴다. id는 넘기지 않고
// 세기가 던져도 인증 결과는 그대로다.
test('#2407 3단계 방문자 계측: 실제 쓴 기록만 1씩 오르고 세기 실패를 삼킨다', async () => {
  const repo = createMemoryAccountSeenRepo();
  const recorded = [];
  let now = Date.parse(firstSeenAt);
  const authenticate = createAccountSeenAuth({
    authenticate: async () => principal,
    repo, productId, now: () => now,
    onUsage: (metric) => recorded.push(metric)
  });
  const request = { path: '/api/workspace' };
  assert.deepEqual(await authenticate(request), principal);
  assert.deepEqual(recorded, ['visitors'], '처음 쓴 기록을 센다');
  await authenticate(request);
  assert.deepEqual(recorded, ['visitors'], '캐시 안의 재요청은 세지 않는다');
  now += ACCOUNT_SEEN_DAY_MS;
  await authenticate(request);
  assert.deepEqual(recorded, ['visitors', 'visitors'], '24시간 뒤 다시 쓴 기록을 센다');
  assert.ok(!recorded.join(',').includes(subjectId), '계정 id가 세기에 실렸다');

  const throwing = createAccountSeenAuth({
    authenticate: async () => principal,
    repo: createMemoryAccountSeenRepo(), productId, now: () => now,
    onUsage: () => { throw new Error('counter down'); }
  });
  assert.deepEqual(await throwing(request), principal, '세기 실패가 인증을 막지 않는다');
});
