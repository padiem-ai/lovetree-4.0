// #2010: AI 고객 페르소나 키 로그인 — 기준 구현의 시험 목록(docs/PERSONA_KEY_LOGIN.md 의 ①~⑥).
// 서버 조립(server/index.js)과 같은 사슬로 돌린다: 공용 접근 쿠키 인증 → (없으면) 키 세션 인증 → 막는 셋 가드 → 탈퇴 계정 가드.
// 키는 모두 이 시험 안에서 만든 것이다. 저장소는 메모리 모형이고, 실제 PostgreSQL 은 tests/persona-key-postgres.test.mjs 가 CI 에서 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createAccountService } from '../server/account-service.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { createAdminRoleService, ROLE_ADMIN, ROLE_AI_CUSTOMER, ROLE_TESTER } from '../server/admin-roles.js';
import { createModelAdminRoleStore } from '../server/testing/model-admin-role-store.js';
import { createSharedAccessAuth } from '../server/padiem-access-auth.mjs';
import { createMemoryPersonaKeyRepo } from '../server/testing/memory-persona-key-repo.js';
import {
  createPersonaKeyService, createPersonaKeyHandler, createPersonaSessionAuth, withPersonaGuard, personaBlockedAction,
  PERSONA_SESSION_BLOCKED, PERSONA_SESSION_COOKIE, PERSONA_SESSION_TTL_SECONDS, PERSONA_KEY_FAILURE_LIMIT, PERSONA_KEY_FAILURE_WINDOW_MS,
  PERSONA_KEY_LOGIN_PATH, PERSONA_KEY_ADMIN_PATH, PERSONA_STATUS_PATH
} from '../server/persona-key.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { ApiError } from '../server/errors.js';
import { createTree } from '../src/domain.js';
import { parsePersonaKeyArgs, runPersonaKeyCommand, keyFileTarget, writeKeyFile } from '../tools/persona-key.mjs';
import { parsePersonaLoginArgs, runPersonaLogin, storageStateFrom, sessionFileTarget } from '../tools/persona-login.mjs';
import { createServer } from 'node:http';
import { createNodeHandler } from '../server/http.js';
import { listenOnSafePort } from './helpers/safe-port.mjs';

const PRODUCT = 'lovetree-4-0';
const ORIGIN = 'https://lovetree.test';
const AI = 'sub_' + 'a1'.repeat(8);
const AI_TWO = 'sub_' + 'a2'.repeat(8);
const MEMBER = 'sub_' + 'b2'.repeat(8);
const ADMIN = 'sub_' + 'c3'.repeat(8);
const TESTER = 'sub_' + 'd4'.repeat(8);
const START = Date.parse('2026-12-03T00:00:00.000Z');
const sha = (text) => createHash('sha256').update(String(text), 'utf8').digest('hex');

function world() {
  let nowMs = START;
  const now = () => new Date(nowMs);
  const roles = createModelAdminRoleStore();
  const admin = createAdminRoleService({ store: roles, productId: PRODUCT });
  const setRole = (subjectId, role) => role
    ? roles.assign({ productId: PRODUCT, subjectId, role, grantedBy: 'operator:test' })
    : roles.revoke({ productId: PRODUCT, subjectId, revokedBy: 'operator:test' });
  const repo = createMemoryPersonaKeyRepo();
  const service = createPersonaKeyService({ repo, admin, productId: PRODUCT, now });
  // 일반 회원 세션: 공용 접근 쿠키. 시험에서는 'member.<계정>' 꼴 토큰을 받는 가짜 검증기를 쓴다.
  const verifier = async (token) => {
    const subject = /^member\.(sub_[0-9a-f]{16})$/.exec(token)?.[1];
    if (!subject) throw new Error('invalid_token');
    return { accountId: subject };
  };
  const authenticate = withPersonaGuard(createSharedAccessAuth({ enabled: true, legacy: createPersonaSessionAuth({ service, productId: PRODUCT }), verifier }));
  const accountRepo = createMemoryAccountRepo();
  const account = createAccountService({ repo: accountRepo, productId: PRODUCT, admin, now });
  const guarded = createDeletedAccountGuard({ authenticate, account, productId: PRODUCT });
  const storage = createApiHandler({
    authenticate: guarded, accountDeleteAuthenticate: authenticate,
    service: createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT }),
    productId: PRODUCT, admin, account, allowedOrigins: [ORIGIN]
  });
  const persona = createPersonaKeyHandler({ authenticate: guarded, service, admin, productId: PRODUCT, clientIpTrusted: () => true });
  // server/index.js 와 같은 분기: 경로 표가 고른 핸들러로 보낸다.
  const dispatch = (request) => (handlerForPath(request.path) === 'personaKey' ? persona(request) : storage(request));
  return { roles, admin, setRole, repo, service, authenticate, account, dispatch, advance: (ms) => { nowMs += ms; }, now };
}

const memberCookie = (subject) => '__Host-lovetree-access=member.' + subject;
const cookieFrom = (response) => (response.headers?.['set-cookie'] ?? []).map((line) => line.split(';')[0]).join('; ');
const tokenFrom = (response) => (response.headers?.['set-cookie'] ?? []).find((line) => line.startsWith(PERSONA_SESSION_COOKIE + '='))?.split(';')[0].slice(PERSONA_SESSION_COOKIE.length + 1) ?? '';
const json = (cookie) => ({ 'content-type': 'application/json', ...(cookie ? { cookie } : {}) });

const issueKey = (w, account, cookie = memberCookie(ADMIN)) => w.dispatch({ method: 'POST', path: PERSONA_KEY_ADMIN_PATH, headers: json(cookie), body: JSON.stringify({ account }) });
const listKeys = (w, cookie = memberCookie(ADMIN)) => w.dispatch({ method: 'GET', path: PERSONA_KEY_ADMIN_PATH, headers: { cookie } });
const revokeKey = (w, keyId, cookie = memberCookie(ADMIN)) => w.dispatch({ method: 'POST', path: PERSONA_KEY_ADMIN_PATH + '/' + keyId + '/revoke', headers: json(cookie), body: '{}' });
const login = (w, key, ip = '203.0.113.7') => w.dispatch({ method: 'POST', path: PERSONA_KEY_LOGIN_PATH, headers: { ...json(), 'x-lovetree-client-ip': ip }, body: JSON.stringify({ key }) });
const readWorkspace = (w, cookie) => w.dispatch({ method: 'GET', path: '/api/workspace', headers: { cookie } });
const deleteAccount = (w, cookie) => w.dispatch({ method: 'POST', path: '/api/account/delete', headers: { ...json(cookie), origin: ORIGIN }, body: JSON.stringify({ confirm: '탈퇴합니다' }) });
// 같은 키 id 에 비밀 부분만 다른 키(틀린 키)와, 아예 없는 키 id 의 키.
const wrongSecret = (key) => key.slice(0, 21) + (key[21] === 'A' ? 'B' : 'A') + key.slice(22);
const unknownKey = () => 'ppk_' + 'f'.repeat(16) + '_' + 'Z'.repeat(43);

async function ready() {
  const w = world();
  await w.setRole(ADMIN, ROLE_ADMIN);
  await w.setRole(AI, ROLE_AI_CUSTOMER);
  await w.setRole(TESTER, ROLE_TESTER);
  const issued = await issueKey(w, AI);
  assert.equal(issued.status, 201);
  return { w, issued, key: issued.body.plainKey, keyId: issued.body.key.id };
}

function captureConsole(t) {
  const lines = [];
  const original = { log: console.log, warn: console.warn, error: console.error };
  for (const name of Object.keys(original)) console[name] = (...args) => { lines.push(args.map(String).join(' ')); };
  t.after(() => { Object.assign(console, original); });
  return lines;
}

test('① AI 고객이 아닌 계정(일반 회원·운영자·시험 계정)은 발급도 로그인도 거절한다', async () => {
  const { w, key, keyId } = await ready();
  // 발급: AI 고객 역할 계정에만.
  for (const target of [MEMBER, ADMIN, TESTER, 'not-a-subject', '']) {
    const refused = await issueKey(w, target);
    assert.equal(refused.status, 400, '발급 거절: ' + target);
    assert.equal(refused.body.error.code, 'persona_key_account_not_allowed');
    assert.equal('plainKey' in refused.body, false);
  }
  assert.equal(w.repo.dump().keys.length, 1, 'AI 고객의 키 하나만 있다');
  // 발급·목록·끊기는 운영자만: 일반 회원·시험 계정·AI 고객·로그인 없음은 거절.
  for (const cookie of [memberCookie(MEMBER), memberCookie(TESTER), memberCookie(AI)]) {
    assert.equal((await issueKey(w, AI, cookie)).status, 403);
    assert.equal((await listKeys(w, cookie)).status, 403);
    assert.equal((await revokeKey(w, keyId, cookie)).status, 403);
  }
  assert.equal((await issueKey(w, AI, '')).status, 401);
  assert.equal((await listKeys(w, '')).status, 401);
  assert.equal(w.repo.dump().keys.length, 1);
  assert.equal(w.repo.dump().keys[0].revokedAt, null, '거절된 끊기는 아무것도 바꾸지 않는다');
  // 로그인: 키가 맞아도 계정이 AI 고객이 아니게 되면 거절(역할 없음·운영자·시험 계정).
  const first = await login(w, key);
  assert.equal(first.status, 200);
  const session = cookieFrom(first);
  assert.equal((await readWorkspace(w, session)).status, 200);
  for (const role of [null, ROLE_ADMIN, ROLE_TESTER]) {
    await w.setRole(AI, role);
    const refused = await login(w, key, '198.51.100.' + (role ? role.length : 1));
    assert.equal(refused.status, 401, '로그인 거절: ' + role);
    assert.equal(refused.body.error.code, 'persona_key_invalid');
    assert.equal(refused.headers['set-cookie'], undefined);
    assert.equal((await readWorkspace(w, session)).status, 401, '이미 받은 세션도 거절: ' + role);
  }
  assert.equal(w.repo.logins.filter((row) => row.reason === 'not_ai_customer').length, 3, '기록에 이유가 남는다');
  await w.setRole(AI, ROLE_AI_CUSTOMER);
  assert.equal((await login(w, key, '198.51.100.99')).status, 200, 'AI 고객으로 돌아오면 다시 된다');
});

test('② 키 세션에서 막은 셋(비밀번호 바꾸기·탈퇴·결제)은 거절되고 다른 기능은 일반 회원과 같다', async () => {
  const { w, key, keyId } = await ready();
  const signed = await login(w, key);
  assert.equal(signed.status, 200);
  assert.deepEqual(Object.keys(signed.body).sort(), ['key', 'ok', 'session']);
  assert.deepEqual(signed.body.key, { id: keyId, prefix: key.slice(0, 12) });
  assert.equal(signed.body.session.expiresAt, new Date(START + PERSONA_SESSION_TTL_SECONDS * 1000).toISOString(), '세션 만료는 일반 회원 로그인 유지 기간과 같다');
  const session = cookieFrom(signed);
  const cookieLine = signed.headers['set-cookie'].find((line) => line.startsWith(PERSONA_SESSION_COOKIE + '='));
  for (const attribute of ['Path=/', 'Max-Age=' + PERSONA_SESSION_TTL_SECONDS, 'HttpOnly', 'Secure', 'SameSite=Lax']) assert.ok(cookieLine.includes(attribute), '세션 쿠키 속성: ' + attribute);
  // 세션에는 어느 키로 들어왔는지 남는다.
  const verified = await w.authenticate({ method: 'GET', path: '/api/workspace', headers: { cookie: session } });
  assert.deepEqual({ ...verified }, { productId: PRODUCT, subjectId: AI, personaKeyId: keyId });
  // 다른 기능: 읽기·쓰기·계정 정보가 일반 회원과 같이 된다.
  const empty = await readWorkspace(w, session);
  assert.equal(empty.status, 200);
  const tree = createTree({ subject: '윤슬', title: '첫 목소리', note: '', emotion: '설렘', date: '2026-12-03', url: '' }, '2026-12-03T00:00:00.000Z');
  const saved = await w.dispatch({ method: 'PUT', path: '/api/workspace', headers: json(session), body: JSON.stringify({ state: { version: 1, trees: [tree] }, expectedRevision: empty.body.revision, clientKey: 'persona-1', expectedSubject: AI }) });
  assert.equal(saved.status, 200);
  assert.equal((await readWorkspace(w, session)).body.state.trees.length, 1);
  assert.equal((await w.dispatch({ method: 'GET', path: '/api/account', headers: { cookie: session } })).status, 200);
  // 막는 셋 ① 탈퇴(러브트리에 있는 경로): 키 세션은 403 이고 아무것도 지워지지 않는다.
  const blocked = await deleteAccount(w, session);
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.error.code, 'persona_session_forbidden');
  assert.equal(blocked.body.error.action, 'account_delete');
  assert.equal(await w.account.isDeleted({ productId: PRODUCT, subjectId: AI }), false);
  assert.equal((await readWorkspace(w, session)).body.state.trees.length, 1);
  // 막는 셋 전체: 가드 목록 한 곳이 정한다. 러브트리에 아직 없는 경로(비밀번호 바꾸기·결제)도 같은 가드로 닫힌다.
  assert.deepEqual(PERSONA_SESSION_BLOCKED.map((entry) => entry.name).sort(), ['account_delete', 'password_change', 'payment'], '막는 것은 셋뿐이다');
  const personaAuth = withPersonaGuard(async () => ({ productId: PRODUCT, subjectId: AI, personaKeyId: keyId }));
  const memberAuth = withPersonaGuard(async () => ({ productId: PRODUCT, subjectId: AI }));
  for (const entry of PERSONA_SESSION_BLOCKED) {
    for (const base of entry.paths) {
      for (const path of [base, base + '/confirm']) {
        for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
          await assert.rejects(() => personaAuth({ method, path, headers: {} }), (error) => error instanceof ApiError && error.status === 403 && error.code === 'persona_session_forbidden' && error.details.action === entry.name, entry.name + ' ' + method + ' ' + path);
          assert.equal((await memberAuth({ method, path, headers: {} })).subjectId, AI, '일반 회원 세션은 지나간다: ' + path);
        }
      }
    }
  }
  for (const path of ['/api/workspace', '/api/account', '/api/account/handle', '/api/account/deleted', '/api/media', '/api/shares', '/api/community/shares', '/api/board', '/api/feedback', '/api/notices', '/api/paymentsx']) {
    assert.equal(personaBlockedAction(path), null, '막지 않는 경로: ' + path);
    assert.equal((await personaAuth({ method: 'POST', path, headers: {} })).personaKeyId, keyId);
  }
  // 쓰는 양에 상한이 없다: 같은 곳에서 성공한 로그인과 읽기를 거듭해도 막히지 않는다.
  for (let i = 0; i < 40; i += 1) assert.equal((await login(w, key)).status, 200, '성공한 로그인 ' + i);
  for (let i = 0; i < 100; i += 1) assert.equal((await readWorkspace(w, session)).status, 200, '읽기 ' + i);
  // 같은 계정이라도 일반 로그인 세션에서는 탈퇴가 된다 — 막는 것은 키 세션뿐이다. 탈퇴 뒤에는 키 세션도 닫힌다.
  const member = await deleteAccount(w, memberCookie(AI));
  assert.equal(member.status, 200);
  assert.equal(member.body.pendingDeletion, true, '일반 탈퇴는 대기로 남긴다');
  assert.equal((await readWorkspace(w, session)).status, 403, '대기 중에는 키 세션도 403이다');
});

test('③ 끊은 키와 그 키로 만든 세션은 다음 요청부터 거절한다(키 자체에는 만료가 없다)', async () => {
  const { w, key, keyId } = await ready();
  const second = await issueKey(w, AI);
  const sessionA = cookieFrom(await login(w, key));
  const sessionB = cookieFrom(await login(w, second.body.plainKey));
  assert.equal((await readWorkspace(w, sessionA)).status, 200);
  assert.equal((await readWorkspace(w, sessionB)).status, 200);
  w.advance(60_000);
  const revoked = await revokeKey(w, keyId);
  assert.equal(revoked.status, 200);
  assert.equal(revoked.body.sessionsEnded, 1);
  assert.equal(revoked.body.key.revokedAt, new Date(START + 60_000).toISOString());
  assert.equal((await readWorkspace(w, sessionA)).status, 401, '끊은 키의 세션은 바로 거절');
  const refused = await login(w, key);
  assert.equal(refused.status, 401);
  assert.equal(refused.body.error.code, 'persona_key_invalid');
  assert.equal(w.repo.logins.at(-1).reason, 'revoked');
  assert.equal((await readWorkspace(w, sessionB)).status, 200, '같은 계정의 다른 키와 그 세션은 그대로다');
  // 세션 행이 남아 있더라도(지우기가 빠졌더라도) 끊은 키의 세션은 인증에서 빠진다.
  const stray = 'S'.repeat(43);
  await w.repo.createSession({ sessionHash: sha(stray), productId: PRODUCT, subjectId: AI, keyId, expiresAt: new Date(START + 86_400_000).toISOString(), at: w.now().toISOString() });
  assert.equal(await w.service.sessionFor(stray), null);
  assert.equal((await readWorkspace(w, PERSONA_SESSION_COOKIE + '=' + stray)).status, 401);
  // 다시 끊어도 처음 끊은 때가 그대로다. 없는 키는 404.
  w.advance(60_000);
  const again = await revokeKey(w, keyId);
  assert.equal(again.status, 200);
  assert.equal(again.body.key.revokedAt, revoked.body.key.revokedAt);
  assert.equal(again.body.sessionsEnded, 1, '남아 있던 세션 행도 함께 치운다');
  assert.equal((await revokeKey(w, keyId)).body.sessionsEnded, 0);
  assert.equal((await revokeKey(w, 'pk_' + '0'.repeat(16))).status, 404);
  const listed = await listKeys(w);
  assert.deepEqual(listed.body.keys.map((row) => [row.id, row.revokedAt !== null]).sort(), [[keyId, true], [second.body.key.id, false]].sort());
  // 세션은 만료된다. 키에는 만료가 없어 한참 뒤에도 같은 키로 다시 받는다.
  w.advance(PERSONA_SESSION_TTL_SECONDS * 1000);
  assert.equal((await readWorkspace(w, sessionB)).status, 401, '만료된 세션');
  w.advance(400 * 86_400_000);
  const later = await login(w, second.body.plainKey);
  assert.equal(later.status, 200);
  assert.equal((await readWorkspace(w, cookieFrom(later))).status, 200);
  assert.equal((await listKeys(w)).body.keys.find((row) => row.id === second.body.key.id).lastUsedAt, w.now().toISOString(), '마지막으로 쓴 때가 남는다');
});

test('④ 키 원문은 DB·로그·응답 어디에도 다시 나오지 않는다(발급 응답에 한 번만)', async (t) => {
  const printed = captureConsole(t);
  const { w, issued, key, keyId } = await ready();
  assert.match(key, /^ppk_[0-9a-f]{16}_[A-Za-z0-9_-]{43}$/, '키는 256비트 무작위 값을 담는다');
  assert.notEqual((await issueKey(w, AI)).body.plainKey, key, '발급할 때마다 다른 키');
  const secretPart = key.slice(21);
  const responses = [];
  const signed = await login(w, key);
  const token = tokenFrom(signed);
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  responses.push(signed.body, (await listKeys(w)).body);
  responses.push((await login(w, wrongSecret(key), '198.51.100.1')).body, (await login(w, unknownKey(), '198.51.100.2')).body, (await login(w, 'not a key ' + key, '198.51.100.3')).body);
  responses.push((await w.dispatch({ method: 'POST', path: PERSONA_KEY_LOGIN_PATH, headers: json(), body: '{"key":' })).body);
  responses.push((await w.dispatch({ method: 'POST', path: PERSONA_KEY_LOGIN_PATH, headers: { 'content-type': 'text/plain' }, body: key })).body);
  // 서버 안에서 오류가 나도(500) 응답과 기록에 키가 없다.
  const createSession = w.repo.createSession;
  w.repo.createSession = async () => { throw new Error('storage exploded'); };
  const failed = await login(w, key, '198.51.100.4');
  w.repo.createSession = createSession;
  assert.equal(failed.status, 500);
  assert.deepEqual(failed.body, { error: { code: 'internal_error', message: '서버에서 처리하지 못했어요.' } });
  responses.push(failed.body, (await revokeKey(w, keyId)).body, (await listKeys(w)).body);
  const answered = JSON.stringify(responses);
  const stored = JSON.stringify(w.repo.dump());
  const logged = printed.join('\n');
  for (const [where, text] of [['응답', answered], ['DB', stored], ['로그', logged]]) {
    assert.equal(text.includes(key), false, where + '에 키 원문이 있다');
    assert.equal(text.includes(secretPart), false, where + '에 키의 비밀 부분이 있다');
    assert.equal(text.includes(token), false, where + '에 세션 토큰이 있다');
  }
  assert.equal(answered.includes('keyHash') || answered.includes(sha(key)), false, '응답에 해시도 싣지 않는다');
  assert.ok(logged.includes('server_500'), '오류는 원인만 기록된다');
  // 원문은 발급 응답의 plainKey 한 곳뿐이다. DB 에는 해시와 앞 글자만 있다.
  assert.deepEqual(Object.keys(issued.body).sort(), ['key', 'ok', 'plainKey']);
  assert.deepEqual(Object.keys(issued.body.key).sort(), ['account', 'createdAt', 'id', 'lastUsedAt', 'prefix', 'revokedAt']);
  const row = w.repo.dump().keys.find((entry) => entry.keyId === keyId);
  assert.equal(row.keyHash, sha(key));
  assert.equal(row.keyPrefix, key.slice(0, 12));
  assert.equal(key.slice(0, 12), 'ppk_' + keyId.slice(3, 11), '앞 글자는 비밀이 아닌 키 id 부분뿐이다');
  assert.ok(w.repo.dump().sessions.every((entry) => /^[0-9a-f]{64}$/.test(entry.sessionHash)), '세션도 해시만 둔다');
  // 로그인 기록: 언제, 어느 키, 어느 계정, 성공·실패.
  const success = w.repo.logins.find((entry) => entry.outcome === 'success');
  assert.deepEqual({ keyId: success.keyId, subjectId: success.subjectId, reason: success.reason, loggedAt: success.loggedAt }, { keyId, subjectId: AI, reason: 'ok', loggedAt: new Date(START).toISOString() });
  assert.deepEqual(w.repo.logins.filter((entry) => entry.outcome === 'failure').map((entry) => entry.reason), ['wrong_key', 'unknown_key', 'malformed']);
  assert.ok(w.repo.logins.every((entry) => !entry.sourceHash.includes('198.51.100') && !entry.sourceHash.includes('203.0.113')), '보낸 곳은 IP 원문이 아니라 해시다');
});

test('⑤ 틀린 키를 반복해서 보내면 잠깐 막는다(성공한 로그인은 세지 않는다)', async () => {
  const { w, key } = await ready();
  const ip = '203.0.113.50';
  for (let i = 0; i < 30; i += 1) assert.equal((await login(w, key, ip)).status, 200, '성공은 세지 않는다');
  for (let i = 0; i < PERSONA_KEY_FAILURE_LIMIT; i += 1) {
    w.advance(1000);
    const refused = await login(w, i % 2 ? wrongSecret(key) : unknownKey(), ip);
    assert.equal(refused.status, 401, '틀린 키 ' + (i + 1));
  }
  const failuresBefore = w.repo.logins.filter((row) => row.outcome === 'failure').length;
  assert.equal(failuresBefore, PERSONA_KEY_FAILURE_LIMIT);
  // 막힌 동안에는 맞는 키도 그곳에서는 거절한다. 막힌 시도는 기록을 늘리지 않는다.
  for (const attempt of [wrongSecret(key), key]) {
    const blocked = await login(w, attempt, ip);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'persona_key_blocked');
    assert.equal(blocked.headers['retry-after'], String(PERSONA_KEY_FAILURE_WINDOW_MS / 1000 - (PERSONA_KEY_FAILURE_LIMIT - 1)), '첫 실패가 창을 벗어날 때까지');
    assert.equal(blocked.headers['set-cookie'], undefined);
  }
  assert.equal(w.repo.logins.filter((row) => row.outcome === 'failure').length, failuresBefore);
  // 다른 곳에서 온 맞는 키는 그대로 된다(남의 실패로 막히지 않는다).
  assert.equal((await login(w, key, '203.0.113.51')).status, 200);
  // 창이 지나면 풀린다.
  w.advance(PERSONA_KEY_FAILURE_WINDOW_MS);
  assert.equal((await login(w, key, ip)).status, 200);
  // 보낸 곳을 모르면(프록시 확인 없음) 한 묶음으로 센다 — 열린 방향으로 실패하지 않는다.
  const unknownSource = (candidate) => w.dispatch({ method: 'POST', path: PERSONA_KEY_LOGIN_PATH, headers: json(), body: JSON.stringify({ key: candidate }) });
  for (let i = 0; i < PERSONA_KEY_FAILURE_LIMIT; i += 1) assert.equal((await unknownSource(unknownKey())).status, 401);
  assert.equal((await unknownSource(key)).status, 429);
});

test('#2247 GET /api/auth/status: 로그아웃·키 세션·일반 로그인 세션 세 모양을 200으로 답한다', async () => {
  const { w, key, keyId } = await ready();
  const status = (cookie) => w.dispatch({ method: 'GET', path: PERSONA_STATUS_PATH, headers: cookie ? { cookie } : {} });
  // 로그아웃: 200 + authenticated false, 캐시 금지, 쿠키를 심지 않는다.
  const guest = await status('');
  assert.equal(guest.status, 200);
  assert.deepEqual(guest.body, { authenticated: false });
  assert.match(guest.headers['cache-control'], /no-store/);
  assert.equal(guest.headers['set-cookie'], undefined);
  // 키 세션: 200 + authenticated true + 그 세션을 만든 키 id. 키 원문·해시·이메일·계정 식별자는 없다.
  const signed = await login(w, key);
  const session = cookieFrom(signed);
  const keyStatus = await status(session);
  assert.equal(keyStatus.status, 200);
  assert.deepEqual(keyStatus.body, { authenticated: true, persona_key_id: keyId });
  assert.notEqual(keyStatus.body.persona_key_id, key, '키 원본이 아니라 키 id 다');
  const keyText = JSON.stringify(keyStatus.body);
  assert.equal(keyText.includes(key.slice(21)), false, '키의 비밀 부분이 응답에 없다');
  assert.equal(keyText.includes(sha(key)), false, '키 해시가 응답에 없다');
  assert.equal(keyText.includes(AI), false, '계정 식별자가 응답에 없다');
  // 일반(비밀번호·메일) 로그인 세션: 200 + authenticated true, persona_key_id 는 없다.
  const member = await status(memberCookie(MEMBER));
  assert.equal(member.status, 200);
  assert.deepEqual(member.body, { authenticated: true });
  // 끊은 키의 세션은 다음 조회부터 로그아웃 모양이다.
  await revokeKey(w, keyId);
  assert.deepEqual((await status(session)).body, { authenticated: false });
  // 메서드는 GET 만 받는다.
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const refused = await w.dispatch({ method, path: PERSONA_STATUS_PATH, headers: json(), body: '{}' });
    assert.equal(refused.status, 405, method);
  }
});

test('#2247 상태 응답: 인증 신원의 이메일을 싣지 않고, 인증을 확인하지 못해도 200 로그아웃 모양이다', async () => {
  const { w, keyId } = await ready();
  const withEmail = createPersonaKeyHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: AI, personaKeyId: keyId, email: 'persona@test.dev' }),
    service: w.service, admin: w.admin, productId: PRODUCT
  });
  const answer = await withEmail({ method: 'GET', path: PERSONA_STATUS_PATH, headers: {} });
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, { authenticated: true, persona_key_id: keyId });
  assert.equal(JSON.stringify(answer.body).includes('@'), false);
  assert.equal(JSON.stringify(answer.body).includes(AI), false);
  const unavailable = createPersonaKeyHandler({
    authenticate: async () => { throw new ApiError(503, 'auth_unavailable', '로그인 확인을 하지 못했어요.'); },
    service: w.service, admin: w.admin, productId: PRODUCT
  });
  const degraded = await unavailable({ method: 'GET', path: PERSONA_STATUS_PATH, headers: {} });
  assert.equal(degraded.status, 200);
  assert.deepEqual(degraded.body, { authenticated: false });
});

test('경로 분기와 메서드: 키 로그인은 POST 만, 운영자 경로는 정해진 메서드만 받는다', async () => {
  const { w, key, keyId } = await ready();
  for (const path of [PERSONA_KEY_LOGIN_PATH, PERSONA_STATUS_PATH, PERSONA_KEY_ADMIN_PATH, PERSONA_KEY_ADMIN_PATH + '/' + keyId + '/revoke']) assert.equal(handlerForPath(path), 'personaKey', path);
  assert.equal(handlerForPath('/api/admin/persona/' + AI), 'feedback', '기존 페르소나 소개 경로는 그대로다');
  for (const method of ['GET', 'PUT', 'DELETE', 'PATCH']) {
    const refused = await w.dispatch({ method, path: PERSONA_KEY_LOGIN_PATH, headers: json(), body: JSON.stringify({ key }) });
    assert.equal(refused.status, 405, method);
    assert.equal(refused.headers['set-cookie'], undefined);
  }
  assert.equal((await w.dispatch({ method: 'DELETE', path: PERSONA_KEY_ADMIN_PATH, headers: { cookie: memberCookie(ADMIN) } })).status, 405);
  assert.equal((await w.dispatch({ method: 'GET', path: PERSONA_KEY_ADMIN_PATH + '/' + keyId + '/revoke', headers: { cookie: memberCookie(ADMIN) } })).status, 405);
  assert.equal((await w.dispatch({ method: 'GET', path: PERSONA_KEY_ADMIN_PATH + '/' + keyId, headers: { cookie: memberCookie(ADMIN) } })).status, 404);
  // 키 세션은 운영자 일을 하지 못한다.
  const session = cookieFrom(await login(w, key));
  assert.equal((await listKeys(w, session)).status, 403);
  assert.equal((await issueKey(w, AI, session)).status, 403);
  // 접근 쿠키와 키 세션 쿠키가 함께 오면 접근 쿠키가 정한다(틀린 접근 쿠키는 키 세션으로 넘어가지 않는다).
  assert.equal((await readWorkspace(w, '__Host-lovetree-access=broken; ' + session)).status, 401);
  assert.equal((await readWorkspace(w, session + '; ' + session)).status, 401, '키 세션 쿠키가 둘이면 거절');
});

test('실제 소켓에서도 로그인 응답이 세션 쿠키 둘을 내주고, 그 쿠키로 일반 회원처럼 읽는다', async () => {
  const { w, key } = await ready();
  const server = createServer(createNodeHandler(w.dispatch));
  await listenOnSafePort(server, '127.0.0.1');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    const signed = await fetch(origin + PERSONA_KEY_LOGIN_PATH, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ key }) });
    assert.equal(signed.status, 200);
    assert.match(signed.headers.get('cache-control'), /no-store/);
    const cookies = signed.headers.getSetCookie();
    assert.deepEqual(cookies.map((line) => line.split('=')[0]), [PERSONA_SESSION_COOKIE, '__Host-lovetree-shared']);
    const body = await signed.json();
    assert.equal(JSON.stringify(body).includes(key), false);
    const read = await fetch(origin + '/api/workspace', { headers: { cookie: cookies.map((line) => line.split(';')[0]).join('; '), connection: 'close' } });
    assert.equal(read.status, 200);
    const refused = await fetch(origin + PERSONA_KEY_LOGIN_PATH, { method: 'POST', headers: { 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ key: wrongSecret(key) }) });
    assert.equal(refused.status, 401);
    assert.equal(refused.headers.getSetCookie().length, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('운영 도구(tools/persona-key.mjs): 키 원문은 화면에 찍지 않고 저장소 밖 파일에만 쓴다', async () => {
  const { w } = await ready();
  await w.setRole(AI_TWO, ROLE_AI_CUSTOMER);
  const dir = await mkdtemp(join(tmpdir(), 'persona-key-test-'));
  const printed = [];
  const run = (argv, extra = {}) => runPersonaKeyCommand({
    args: parsePersonaKeyArgs(argv), service: w.service, print: (line) => printed.push(line), appRoot: join(dir, 'app'),
    accountByEmail: async (email) => (email === 'ai-two@test.dev' ? AI_TWO : null), ...extra
  });
  const out = join(dir, 'ai-two.key');
  assert.equal(await run(['issue', '--email', 'ai-two@test.dev', '--out', out]), 0);
  const fileText = await readFile(out, 'utf8');
  const stored = w.repo.dump().keys.find((row) => row.subjectId === AI_TWO);
  assert.equal(sha(fileText.trim()), stored.keyHash, '파일에 쓴 것이 발급한 키다');
  assert.equal(stored.createdBy, 'operator:persona-key-tool');
  if (process.platform !== 'win32') assert.equal((await stat(out)).mode & 0o077, 0, '키 파일은 주인만 읽는다');
  const screen = () => printed.join('\n');
  assert.equal(screen().includes(fileText.trim()) || screen().includes(fileText.trim().slice(21)), false, '화면에 키 원문이 없다');
  assert.ok(screen().includes(stored.keyId) && screen().includes(stored.keyPrefix), '화면에는 키 id 와 앞 글자가 보인다');
  assert.equal(screen().includes(AI_TWO) || screen().includes('ai-two@test.dev'), false, '계정 식별자·이메일은 가려서 보인다');
  // 운영자 API 와 같은 함수다: 도구로 만든 키로 로그인이 된다.
  assert.equal((await login(w, fileText.trim())).status, 200);
  // 이미 있는 파일은 덮어쓰지 않고, 쓰지 못한 키는 바로 끊는다.
  assert.equal(await run(['issue', '--account', AI_TWO, '--out', out]), 2);
  assert.equal(await readFile(out, 'utf8'), fileText);
  assert.equal(w.repo.dump().keys.filter((row) => row.subjectId === AI_TWO && !row.revokedAt).length, 1, '쓰지 못한 키는 끊겼다');
  // 저장소 안에는 쓰지 않는다(키도 만들지 않는다). AI 고객이 아닌 계정·없는 이메일은 거절.
  const before = w.repo.dump().keys.length;
  assert.equal(await run(['issue', '--account', AI_TWO, '--out', join(dir, 'app', 'inside.key')]), 2);
  assert.throws(() => keyFileTarget(join(dir, 'app', 'tools', 'x.key'), join(dir, 'app')), /저장소/);
  assert.equal(await run(['issue', '--account', MEMBER, '--out', join(dir, 'member.key')]), 4);
  assert.equal(await run(['issue', '--email', 'nobody@test.dev', '--out', join(dir, 'nobody.key')]), 3);
  assert.equal(w.repo.dump().keys.length, before);
  // 목록과 끊기.
  assert.equal(await run(['list', '--account', AI_TWO]), 0);
  assert.equal(await run(['revoke', '--key', stored.keyId]), 0);
  assert.equal((await login(w, fileText.trim(), '198.51.100.9')).status, 401);
  assert.equal(await run(['revoke', '--key', 'pk_' + '0'.repeat(16)]), 4);
  assert.equal(screen().includes(fileText.trim()), false);
  assert.throws(() => parsePersonaKeyArgs(['issue', '--account', AI_TWO]), /--out/);
  assert.throws(() => parsePersonaKeyArgs(['revoke', '--key', 'nope']), /키 id/);
  assert.throws(() => parsePersonaKeyArgs(['rotate']), /명령/);
  await assert.rejects(() => writeKeyFile(out, 'x'), { code: 'EEXIST' });
});

test('페르소나 스크립트 예시(tools/persona-login.mjs): 키 파일만 받아 세션 파일을 쓰고 키·세션을 찍지 않는다', async () => {
  const { w, key } = await ready();
  const printed = [];
  let sessionText = '';
  // 사이트를 흉내 낸다: 요청을 서버 분기로 넘기고 응답을 HTTP 모양으로 돌려준다.
  const fetcher = async (url, init) => {
    const target = new URL(url);
    const answer = await w.dispatch({ method: init.method, path: target.pathname, headers: { ...init.headers, 'x-lovetree-client-ip': '203.0.113.80' }, body: init.body });
    const headers = new Headers();
    for (const [name, value] of Object.entries(answer.headers ?? {})) for (const item of [].concat(value)) headers.append(name, item);
    headers.set('content-type', 'application/json');
    return new Response(JSON.stringify(answer.body), { status: answer.status, headers });
  };
  const run = (keyText) => runPersonaLogin({
    args: parsePersonaLoginArgs(['--key-file', '/keys/ai.key', '--origin', 'https://lovetree.test', '--out', '/sessions/ai.json']),
    fetcher, readKey: async () => keyText + '\n', saveSession: async (_target, text) => { sessionText = text; }, print: (line) => printed.push(line), appRoot: '/repo', now: () => START
  });
  assert.equal(await run(key), 0);
  const state = JSON.parse(sessionText);
  assert.deepEqual(state.origins, []);
  const cookie = state.cookies.find((entry) => entry.name === PERSONA_SESSION_COOKIE);
  assert.deepEqual({ ...cookie, value: 'x' }, { name: PERSONA_SESSION_COOKIE, value: 'x', domain: 'lovetree.test', path: '/', expires: START / 1000 + PERSONA_SESSION_TTL_SECONDS, httpOnly: true, secure: true, sameSite: 'Lax' });
  assert.ok(state.cookies.some((entry) => entry.name === '__Host-lovetree-shared' && entry.value === '1'), '화면이 로그인 상태로 시작하는 표식');
  // 그 세션 파일의 쿠키로 일반 회원처럼 쓴다.
  assert.equal((await readWorkspace(w, state.cookies.map((entry) => entry.name + '=' + entry.value).join('; '))).status, 200);
  const screen = printed.join('\n');
  assert.equal(screen.includes(key) || screen.includes(key.slice(21)) || screen.includes(cookie.value), false, '화면에 키·세션 값이 없다');
  assert.match(screen, /세션 파일을 썼어요: 쿠키 2개/);
  // 틀린 키는 거절(3)이고 세션 파일을 쓰지 않는다.
  sessionText = '';
  assert.equal(await run(wrongSecret(key)), 3);
  assert.equal(sessionText, '');
  assert.match(printed.at(-1), /로그인 거절: 401 persona_key_invalid/);
  assert.equal(await run(''), 2);
  assert.throws(() => parsePersonaLoginArgs(['--key-file', 'k', '--origin', 'http://lovetree.test', '--out', 'o']), /https/);
  assert.throws(() => parsePersonaLoginArgs(['--key-file', 'k', '--origin', 'https://lovetree.test/v41/', '--out', 'o']), /호스트/);
  assert.throws(() => sessionFileTarget('/repo/session.json', '/repo'), /저장소/);
  assert.deepEqual(storageStateFrom(['a=1; Path=/; Max-Age=10; HttpOnly', 'broken', 'b=; Path=/'], 'https://x.test', 5000).cookies, [{ name: 'a', value: '1', domain: 'x.test', path: '/', expires: 15, httpOnly: true, secure: false, sameSite: 'Lax' }]);
});
