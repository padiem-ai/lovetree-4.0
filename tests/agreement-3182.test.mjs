// #3182 약관 동의 기록: 켜고 끄기 · 본인 것만 · 만 14세 이상 · 지금 판만 · 더하기만 · 표가 없을 때.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { agreementSettingsFromEnv, createAgreementHandler, createAgreementService } from '../server/agreement-service.js';
import { createMemoryAgreementsRepo } from '../server/testing/memory-agreements-repo.js';
import { createAgreementsRepo } from '../server/db/agreements-postgres.js';
import { createAccountService } from '../server/account-service.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';

const productId = 'lovetree', ORIGIN = 'https://love.example';
const NOW = { terms: '2026-12-01', privacy: '2026-12-02' };
const FIRST = { ...NOW, news: false, age14: true };
function setup({ repo = createMemoryAgreementsRepo(), enabled = true, now = NOW } = {}) {
  const service = createAgreementService({ repo, productId, enabled, ...now });
  const handler = createAgreementHandler({
    service, productId, allowedOrigins: [ORIGIN],
    authenticate: async (request) => request.headers.who ? { productId, subjectId: request.headers.who } : null
  });
  const call = (method, who, body, headers = {}) => handler({
    path: '/api/agreement', method, body: body === undefined ? '' : JSON.stringify(body),
    headers: { ...(who ? { who } : {}), origin: ORIGIN, 'content-type': 'application/json', ...headers }
  });
  return { repo, call };
}

test('#3182 처음 값은 꺼짐: 스위치와 두 판이 모두 있어야 켜진다', () => {
  assert.equal(agreementSettingsFromEnv({}).enabled, false);
  assert.equal(agreementSettingsFromEnv({}).misconfigured, false);
  const versions = { LT_AGREEMENT_TERMS_VERSION: '2026-12-01', LT_AGREEMENT_PRIVACY_VERSION: '2026-12-02' };
  assert.equal(agreementSettingsFromEnv(versions).enabled, false, '판만 적으면 켜지지 않는다');
  for (const env of [{}, { LT_AGREEMENT_TERMS_VERSION: '2026-12-01' }, { ...versions, LT_AGREEMENT_PRIVACY_VERSION: '빈 칸 있음' }]) {
    const got = agreementSettingsFromEnv({ LT_AGREEMENT_ENABLED: '1', ...env });
    assert.deepEqual([got.enabled, got.misconfigured], [false, true]);
  }
  assert.deepEqual(agreementSettingsFromEnv({ LT_AGREEMENT_ENABLED: '1', ...versions }), { enabled: true, misconfigured: false, ...NOW });
});

test('#3182 꺼져 있거나 표가 없으면 묻지 않는다고 답하고 저장하지 않는다', async () => {
  const off = setup({ enabled: false });
  assert.deepEqual((await off.call('GET', 'a')).body, { on: false });
  assert.equal((await off.call('POST', 'a', FIRST)).status, 503);
  const bare = setup();
  bare.repo.missing = true;
  assert.deepEqual((await bare.call('GET', 'a')).body, { on: false });
  assert.equal((await bare.call('POST', 'a', FIRST)).status, 503);
  assert.equal(off.repo.all().length + bare.repo.all().length, 0);
  // 실제 저장소도 표가 없다는 오류만 '없음'으로 읽고, 다른 오류는 숨기지 않는다.
  const throwing = (error) => createAgreementsRepo({ query: async () => { throw error; } });
  const gone = Object.assign(new Error('relation "lovetree_agreements" does not exist'), { code: '42P01' });
  assert.equal((await throwing(gone).latest({ productId, subjectId: 'a' })).missing, true);
  await assert.rejects(throwing(new Error('down')).latest({ productId, subjectId: 'a' }), /down/);
});

test('#3182 계정 응답은 켜져 있을 때만 한 칸이 늘어난다', async () => {
  const repo = { deleteAll: async () => {}, isDeleted: async () => false };
  const who = { productId, subjectId: 'a' };
  const off = await createAccountService({ repo, productId }).describe(who);
  const on = await createAccountService({ repo, productId, agreement: true }).describe(who);
  assert.equal('agreement' in off, false);
  assert.deepEqual(on, { ...off, agreement: true });
});

test('#3182 로그인한 본인 것만 읽고 쓴다', async () => {
  const { repo, call } = setup();
  assert.equal((await call('GET', '')).status, 401);
  assert.equal((await call('POST', '', FIRST)).status, 401);
  assert.equal((await call('POST', 'a', FIRST, { origin: 'https://other.example' })).status, 403);
  assert.equal((await call('POST', 'a', FIRST, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await call('DELETE', 'a')).status, 405);
  assert.equal((await call('POST', 'a', { ...FIRST, subjectId: 'b' })).status, 400, '남의 번호를 실을 수 없다');
  assert.equal(repo.all().length, 0);
  const got = await call('POST', 'a', { ...FIRST, news: true });
  assert.equal(got.status, 200);
  assert.match(got.headers['cache-control'], /no-store/);
  const { at, ...mine } = got.body.mine;
  assert.ok(Number.isFinite(Date.parse(at)));
  assert.deepEqual([got.body.needed, mine], [false, { ...NOW, news: true, age14: true }]);
  assert.deepEqual((await call('GET', 'b')).body, { on: true, needed: true, ...NOW, mine: null }, '다른 사람은 그대로 비어 있다');
  assert.equal(JSON.stringify(got.body).includes('"a"'), false, '계정 번호를 돌려주지 않는다');
});

test('#3182 만 14세 이상이라고 확인해야 하고, 처음에는 새 소식 받기를 고른 값이 있어야 한다', async () => {
  const { repo, call } = setup();
  const young = await call('POST', 'a', { ...FIRST, age14: false });
  assert.deepEqual([young.status, young.body.error.code], [403, 'age_under_14']);
  for (const body of [{ ...NOW, news: false }, { ...NOW, age14: true }, { ...FIRST, age14: 'yes' }, { ...FIRST, news: 1 }, { ...FIRST, birth: '2000-01-01' }, [], null]) {
    assert.equal((await call('POST', 'a', body)).status, 400, JSON.stringify(body));
  }
  assert.equal(repo.all().length, 0, '아무것도 남기지 않는다');
});

test('#3182 서버가 정한 지금 판만 받고, 판이 바뀌면 다시 묻고, 줄은 더하기만 한다', async () => {
  const repo = createMemoryAgreementsRepo(), old = setup({ repo });
  for (const wrong of [{ terms: '2025-01-01' }, { privacy: '2099-01-01' }]) {
    const got = await old.call('POST', 'a', { ...FIRST, ...wrong });
    assert.deepEqual([got.status, got.body.error.code], [409, 'agreement_version_changed']);
  }
  await old.call('POST', 'a', { ...FIRST, news: true });
  await old.call('POST', 'a', { ...FIRST, news: true });
  assert.equal(repo.all().length, 1, '같은 내용을 두 번 눌러도 한 줄');

  const next = { terms: '2027-01-01', privacy: NOW.privacy }, fresh = setup({ repo, now: next });
  const asked = (await fresh.call('GET', 'a')).body;
  assert.deepEqual([asked.needed, asked.mine.terms], [true, NOW.terms]);
  assert.equal((await fresh.call('POST', 'a', { ...NOW })).status, 409, '옛 판은 받지 않는다');
  const again = await fresh.call('POST', 'a', next);
  assert.deepEqual([again.status, again.body.needed, again.body.mine.news], [200, false, true], '나이와 새 소식 받기는 다시 묻지 않고 잇는다');
  assert.equal((await fresh.call('POST', 'a', { ...next, news: false })).body.mine.news, false, '새 소식 받기를 그만둘 수 있다');
  assert.deepEqual(repo.all().map((row) => [row.terms, row.news]), [[NOW.terms, true], [next.terms, true], [next.terms, false]], '앞줄은 그대로 있다');
});

test('#3182 표 초안: 스키마와 같고, 탈퇴 정리에 들어 있고, 나이나 생년월일 칸과 고치는 문장이 없다', () => {
  const read = (path) => readFileSync(new URL('../server/db/' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
  const migration = read('migrations/agreements-261224.sql'), table = migration.slice(migration.indexOf('CREATE TABLE'));
  assert.ok(read('schema.sql').includes(table), 'schema.sql 과 같은 내용');
  assert.match(read('rollbacks/agreements-261224-rollback.sql'), /DROP TABLE IF EXISTS lovetree_agreements;/);
  assert.ok(ACCOUNT_USER_TABLES.some((entry) => entry.table === 'lovetree_agreements' && entry.where === 'subject_id = $2'));
  assert.equal(/birth|email|\bip\b/i.test(table.replace(/COMMENT ON[\s\S]*/, '')), false);
  assert.equal(/\b(?:UPDATE|DELETE)\b/.test(read('agreements-postgres.js')), false);
});
