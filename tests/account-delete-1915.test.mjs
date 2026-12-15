import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiError } from '../server/errors.js';
import { createApiHandler } from '../server/http.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createAccountService } from '../server/account-service.js';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import * as accountPostgres from '../server/db/account-postgres.js';
import { createSharedAccountDeletionWorkflow } from '../server/shared-account-deletion.js';
import { commentThreads, threadNodes } from '../public/v41/community-comment-thread.mjs';

// #1915 (코드 리뷰 27·32) — 탈퇴가 답글 달린 댓글 앞에서 멈추던 것, 중간에 실패한 탈퇴를 다시 시도하지 못하던 것.
// 메모리 대역과 단위 시험이다. 실제 PostgreSQL 경우는 account-delete-1915-postgres.test.mjs 가 맡는다.

const { ACCOUNT_USER_TABLES, DELETED_COMMENT_SUBJECT, DELETED_COMMENT_BODY } = accountPostgres;
const PRODUCT = 'lovetree-4-0';
const ORIGIN = 'https://lovetree.test';
const COMMENTS = 'lovetree_community_comments';
const A = 'sub_leaver00001'; // 탈퇴하는 사람
const B = 'sub_replier0002'; // A 의 댓글에 답글을 단 사람
const C = 'sub_bystander03';
const CLOCK = '2026-12-02T10:00:00.000Z';
const PHRASE = '탈퇴합니다';
const EMAIL = 'Owner@Example.test';
const IDENTITY_SECRET = 'i'.repeat(40);
const RPC_SECRET = 'r'.repeat(40);

function seedAll(repo, subject = A, other = C) {
  for (const entry of ACCOUNT_USER_TABLES) {
    repo.seed(entry.table, { productId: PRODUCT, subjects: [subject], note: 'user' });
    repo.seed(entry.table, { productId: PRODUCT, subjects: [other], note: 'other' });
  }
}

// 댓글 한 줄. parentId 가 있으면 답글이다(한 단계).
function comment(repo, id, subject, parentId = '', extra = {}) {
  repo.seed(COMMENTS, { productId: PRODUCT, subjects: [subject], id, parentId, status: 'visible', body: subject + ' 의 ' + id, ...extra });
}
function seedComments(repo) {
  comment(repo, 'a-replied', A);                               // A 의 댓글 — B 의 답글이 달렸다
  comment(repo, 'b-reply', B, 'a-replied');                    // B 의 답글(보인다)
  comment(repo, 'a-alone', A);                                 // A 의 댓글 — 답글 없음
  comment(repo, 'a-self', A);                                  // A 의 댓글 — A 자신의 답글만 있다
  comment(repo, 'a-self-reply', A, 'a-self');
  comment(repo, 'b-top', B);                                   // B 의 댓글
  comment(repo, 'a-on-b', A, 'b-top');                         // A 가 B 의 댓글에 단 답글
  comment(repo, 'a-hidden', A, '', { status: 'hidden' });      // 운영자가 숨긴 A 의 댓글 — B 가 지운 답글만 달려 있다
  comment(repo, 'b-reply-gone', B, 'a-hidden', { status: 'deleted' });
  comment(repo, 'c-top', C);
}
const commentRows = (repo) => repo.snapshot().tables.get(COMMENTS) ?? [];

function build({ repo = createMemoryAccountRepo(), verified = { productId: PRODUCT, subjectId: A }, workflow = null, mediaStore = null } = {}) {
  const raw = async () => verified;
  const account = createAccountService({ repo, productId: PRODUCT, mediaStore, now: () => new Date(CLOCK) });
  const guard = createDeletedAccountGuard({ authenticate: raw, account, productId: PRODUCT });
  const service = createWorkspaceService({ repo: createMemoryWorkspaceRepo(), productId: PRODUCT });
  const handle = createApiHandler({
    authenticate: guard, accountDeleteAuthenticate: raw, accountDeleteWorkflow: workflow,
    service, productId: PRODUCT, account, allowedOrigins: [ORIGIN]
  });
  return { handle, account, guard, repo };
}
const post = (handle, confirm) => handle({
  method: 'POST', path: '/api/account/delete',
  headers: { 'content-type': 'application/json', origin: ORIGIN },
  body: JSON.stringify({ confirm })
});
async function finalizePending(account, subject = A) { return account.finalizeExpiredPendingSubject({ subjectId: subject }); }
const postRestore = (handle) => handle({ method: 'POST', path: '/api/account/restore', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({}) });
// 지우기 호출 횟수를 센다 — 이미 지운 것은 다시 지우지 않는다는 것을 숫자로 본다.
function countDeletes(repo) {
  const original = repo.deleteAll.bind(repo);
  const counter = { calls: 0 };
  repo.deleteAll = async (...args) => { counter.calls += 1; return original(...args); };
  return counter;
}

// ---------- 27번 ----------

test('27번(메모리 대역): 남의 답글이 달린 댓글을 쓴 사람도 탈퇴하고, 문서가 지운다는 표마다 그 사람의 자료는 0이다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  seedComments(repo);
  const { handle, account } = build({ repo });

  const pending = await post(handle, PHRASE);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.pendingDeletion, true);
  assert.equal(repo.rowCount('lovetree_workspaces', A), 1, '대기 중에는 자료가 남는다');
  const response = await account.finalizeExpiredPendingSubject({ subjectId: A });
  assert.equal(response.deleted, true);

  for (const entry of ACCOUNT_USER_TABLES) {
    assert.equal(repo.rowCount(entry.table, A), 0, entry.table + ' 에 탈퇴자의 자료가 남았다');
    assert.ok(repo.rowCount(entry.table, C) >= 1, entry.table + ' 의 다른 사람 자료가 지워졌다');
  }
  const ids = commentRows(repo).filter((row) => row.id).map((row) => row.id).sort();
  // A 의 댓글 중 남의 답글이 달린 둘(a-replied, a-hidden)만 '지워진 댓글' 자리로 남고, 나머지 A 의 것은 모두 지워진다.
  assert.deepEqual(ids, ['a-hidden', 'a-replied', 'b-reply', 'b-reply-gone', 'b-top', 'c-top']);
});

test('27번: 남은 자리는 글쓴이 연결·본문이 없는 지워진 댓글이고, B 의 답글은 그대로이며 부모를 잃은 답글이 없다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  seedComments(repo);
  const built = build({ repo });
  await post(built.handle, PHRASE);
  await built.account.finalizeExpiredPendingSubject({ subjectId: A });

  const rows = new Map(commentRows(repo).filter((row) => row.id).map((row) => [row.id, row]));
  for (const id of ['a-replied', 'a-hidden']) {
    const place = rows.get(id);
    assert.deepEqual(place.subjects, [DELETED_COMMENT_SUBJECT], id + ' 에 글쓴이 연결이 남았다');
    assert.equal(place.status, 'deleted', id);
    assert.equal(place.body, DELETED_COMMENT_BODY, id + ' 에 본문이 남았다');
    assert.equal(place.parentId, '', id + ' 는 일반 댓글 자리다');
    assert.ok(!JSON.stringify(place).includes(A), id + ' 에 탈퇴자 식별자가 남았다');
  }
  const reply = rows.get('b-reply');
  assert.deepEqual(reply.subjects, [B]);
  assert.equal(reply.status, 'visible');
  assert.equal(reply.parentId, 'a-replied');
  assert.equal(reply.body, B + ' 의 b-reply', 'B 의 답글 본문이 그대로다');
  for (const row of rows.values()) {
    if (row.parentId) assert.ok(rows.has(row.parentId), row.id + ' 의 부모 댓글이 없어졌다(PostgreSQL 이면 23503)');
  }
  assert.equal(rows.get('b-top').parentId, '');
  assert.equal(rows.has('a-on-b'), false, 'A 가 남의 댓글에 단 답글은 A 의 자료라 지워진다');
});

test('27번: 지운 뒤 서버가 내리는 모양대로 화면은 지워진 댓글 자리 아래에 B 의 답글을 그린다', () => {
  // 서버(publicComment)가 지워진 부모에게 내리는 모양: deleted=true, 본문·글쓴이 이름·권한 없음.
  const rows = [
    { id: 'a-replied', parentId: '', deleted: true, body: '', authorLabel: '', mine: false, canDelete: false, canEdit: false },
    { id: 'b-reply', parentId: 'a-replied', deleted: false, body: '고마워요, 저도 좋았어요', authorLabel: '기록한 사람', mine: false },
    { id: 'c-top', parentId: '', deleted: false, body: '다른 댓글', authorLabel: '기록한 사람', mine: false }
  ];
  const threads = commentThreads(rows);
  assert.deepEqual(threads.map((thread) => thread.comment.id), ['a-replied', 'c-top']);
  assert.deepEqual(threads[0].replies.map((row) => row.id), ['b-reply']);

  // 가짜 문서로 실제 그리는 함수를 돌려 화면에 나오는 글을 모은다.
  const real = globalThis.document;
  const make = (tag) => ({
    tag, className: '', textContent: '', children: [], hidden: false,
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    setAttribute() {}, querySelector() { return null; }
  });
  globalThis.document = { createElement: make };
  try {
    const nodes = threadNodes({
      threads,
      rowFor: (row) => { const node = make('article'); node.textContent = row.body; return node; },
      formFor: () => make('form')
    });
    const texts = [];
    const walk = (node) => { if (node.textContent) texts.push(node.textContent); (node.children || []).forEach(walk); };
    nodes.forEach(walk);
    assert.equal(texts[0], '지워진 댓글이에요.', '부모 자리는 쉬운 말로 알린다');
    assert.ok(texts.includes('고마워요, 저도 좋았어요'), 'B 의 답글은 그 아래에 그대로 보인다');
    assert.ok(texts.indexOf('지워진 댓글이에요.') < texts.indexOf('고마워요, 저도 좋았어요'));
    assert.ok(!texts.some((text) => text.includes(A)), '탈퇴자 식별자는 화면에 없다');
  } finally {
    if (real === undefined) delete globalThis.document; else globalThis.document = real;
  }
});

test('지워진 댓글 자리의 되살리기 단추는 서버가 허용한 사람에게만 보인다', () => {
  const real=globalThis.document;
  const make=tag=>({tag,className:'',textContent:'',children:[],append(...nodes){this.children.push(...nodes);},setAttribute(){},querySelector(){return null;}});
  globalThis.document={createElement:make};
  try{
    const restored=[];
    const render=canRestore=>threadNodes({threads:[{comment:{id:'legacy',deleted:true,canRestore},replies:[]}],rowFor:()=>make('article'),formFor:()=>make('form'),onRestore:comment=>restored.push(comment.id)})[0];
    const noButton=render(false);
    assert.equal(noButton.children.length,1);
    const allowed=render(true);
    assert.equal(allowed.children.length,2);
    const button=allowed.children[1].children[0];
    assert.equal(button.textContent,'되살리기');
    button.onclick();
    assert.deepEqual(restored,['legacy']);
  }finally{if(real===undefined)delete globalThis.document;else globalThis.document=real;}
});

test('27번: PostgreSQL 저장소는 댓글을 지우기 전에 남의 답글이 달린 것부터 지워진 댓글 자리로 바꾼다', async () => {
  const statements = [];
  const client = {
    async query(sql, params) { statements.push({ sql: String(sql).replace(/\s+/g, ' ').trim(), params }); return { rowCount: 0, rows: [] }; },
    release() {}
  };
  const pool = { async query() { return { rowCount: 0, rows: [] }; }, async connect() { return client; } };
  const projection = { orderFor: async () => null, invalidateCounts() {} };
  const repo = accountPostgres.createAccountRepo(pool, { discoverProjection: projection });
  await repo.deleteAll({ productId: PRODUCT, subjectId: A, subjectHash: 'h'.repeat(64) });

  const place = statements.findIndex((s) => s.sql.startsWith('UPDATE ' + COMMENTS));
  const erase = statements.findIndex((s) => s.sql.startsWith('DELETE FROM ' + COMMENTS));
  const record = statements.findIndex((s) => s.sql.startsWith('INSERT INTO lovetree_account_deletions'));
  assert.ok(place >= 0, '지워진 댓글 자리로 바꾸는 문장이 없다');
  assert.ok(place < erase && erase < record, '자리로 바꾸기 → 댓글 지우기 → 탈퇴 기록 순서여야 한다');
  assert.deepEqual(statements[place].params, [PRODUCT, A, DELETED_COMMENT_SUBJECT, DELETED_COMMENT_BODY]);
  assert.match(statements[place].sql, /r\.parent_id = c\.comment_id AND r\.subject_id <> \$2/, '남(탈퇴자가 아닌 사람)의 답글이 달린 댓글만 바꾼다');
  assert.deepEqual(statements[erase].params, [PRODUCT, A]);
  assert.deepEqual(statements.map((s) => s.sql).filter((sql) => /^(BEGIN|COMMIT|ROLLBACK)/.test(sql)), ['BEGIN', 'COMMIT']);
});

// ---------- 32번 ----------

// 연결 해제(complete)가 처음 failComplete 번 실패하고 그다음부터는 성공하는 대역.
function flakyWorkflow({ failComplete = 1 } = {}) {
  const state = { prepares: 0, completes: 0 };
  return {
    state,
    async prepare(_verified, { alreadyDeleted }) {
      state.prepares += 1;
      return { alreadyDeleted };
    },
    async complete() {
      state.completes += 1;
      if (state.completes <= failComplete) throw new ApiError(503, 'shared_account_unavailable', '공통 계정 연결을 처리할 수 없습니다.');
      return { commonAccountDeleted: true };
    }
  };
}

test('32번: 이메일로 확인한 탈퇴가 연결 해제에서 멈춰도, 같은 이메일로 다시 시도하면 이어서 끝까지 간다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: A, email: EMAIL });
  const deletes = countDeletes(repo);
  const workflow = flakyWorkflow();
  const { handle, guard, account } = build({ repo, workflow });

  assert.equal((await post(handle, '  owner@example.test ')).body.pendingDeletion, true);
  await finalizePending(account);
  const first = await post(handle, '  owner@example.test ');
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, 'shared_account_unavailable');
  assert.match(first.body.error.message, /다시/, '다시 시도하라고 쉬운 말로 알린다');
  assert.match(first.body.error.message, /이미 지/, '기록은 이미 지워졌다는 것도 알린다');
  assert.equal(repo.rowCount('lovetree_workspaces', A), 0, '첫 시도에서 자료는 이미 지워졌다');
  assert.equal(await repo.emailFor({ productId: PRODUCT, subjectId: A }), null, '이메일 행도 함께 지워져 확인 방식이 바뀌는 상황이다');
  await assert.rejects(() => guard({}), (error) => error.code === 'account_deleted');

  const retry = await post(handle, '  owner@example.test ');
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.deleted, true);
  assert.equal(retry.body.alreadyDeleted, true);
  assert.equal(retry.body.commonAccountDeleted, true);
  assert.equal(workflow.state.completes, 2);
  assert.equal(deletes.calls, 1, '이미 지운 자료는 다시 지우지 않고 건너뛴다');
});

test('32번: 다시 시도할 때 화면이 새로 받은 확인 방식(고정 문구)으로 보내도 이어서 끝까지 간다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: A, email: EMAIL });
  const workflow = flakyWorkflow();
  const { handle, account } = build({ repo, workflow });

  assert.equal((await post(handle, EMAIL)).body.pendingDeletion, true);
  await finalizePending(account);
  assert.equal((await post(handle, EMAIL)).status, 503);
  const retry = await post(handle, PHRASE);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.commonAccountDeleted, true);
});

test('확인 값이 틀리면 글자 수가 같아도 400이다(한글 3바이트·영문 1바이트 비교가 500을 내지 않는다)', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const { handle } = build({ repo });
  for (const wrong of ['wrong', 'abcde', '탈퇴합니당']) {
    const refused = await post(handle, wrong);
    assert.equal(refused.status, 400, JSON.stringify(wrong));
    assert.equal(refused.body.error.code, 'account_delete_confirm_mismatch');
  }
  assert.equal(repo.rowCount('lovetree_workspaces', A), 1, '틀린 값은 아무것도 지우지 않는다');
  assert.equal((await post(handle, '  ' + PHRASE + ' ')).status, 200, '앞뒤 공백만 다른 정확한 문구는 지금처럼 받아들인다');
});

test('32번: 이미 지워진 뒤의 재시도도 빈 확인 값은 받지 않고, 처음 시도의 확인은 그대로 엄격하다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: A, email: EMAIL });
  const workflow = flakyWorkflow();
  const { handle } = build({ repo, workflow });

  // 처음 시도: 틀린 값은 400이고 아무것도 지워지지 않는다(이메일 방식).
  for (const wrong of [PHRASE, 'other@example.test', '']) {
    const refused = await post(handle, wrong);
    assert.equal(refused.status, 400, JSON.stringify(wrong));
    assert.equal(refused.body.error.code, 'account_delete_confirm_mismatch');
  }
  assert.equal(repo.rowCount('lovetree_workspaces', A), 1, '거부된 시도가 자료를 지웠다');
  assert.equal(await repo.isDeleted({ productId: PRODUCT, subjectHash: (await import('../server/account-service.js')).subjectHash(A) }), false);

  assert.equal((await post(handle, EMAIL)).body.pendingDeletion, true);
  const builtAccount = build({ repo }).account;
  await builtAccount.finalizeExpiredPendingSubject({ subjectId: A });
  assert.equal((await post(handle, EMAIL)).status, 503); // 자료는 지워지고 연결 해제에서 멈춘다
  const empty = await post(handle, '');
  assert.equal(empty.status, 400);
  assert.doesNotMatch(empty.body.error.message, /아무것도 지워지지 않았/, '이미 지워진 뒤에 아무것도 지워지지 않았다고 알리면 틀린 말이다');
  assert.equal(workflow.state.completes, 1, '빈 값은 연결 해제까지 가지 않는다');
  assert.equal((await post(handle, EMAIL)).status, 200);
});

test('32번: 연결 해제 전(prepare) 실패는 아무것도 지우지 않고, 다시 시도하면 확인을 거쳐 끝까지 간다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  const deletes = countDeletes(repo);
  let lookups = 0;
  const workflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: async (url) => {
      const path = new URL(url).pathname;
      if (path.endsWith('/list_active_product_links_for_subject')) {
        lookups += 1;
        if (lookups === 1) return Response.json({ ok: false }, { status: 503 });
        return Response.json({ ok: true, links: [{ product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' }] });
      }
      if (path === '/internal/account-delete/prepare') return Response.json({ ok: true, prepared: true, revoked_sessions: 1 });
      if (path.endsWith('/remove_product_link')) return Response.json({ ok: true, removed: true, remaining_links: 0, common_account_deleted: true, revoked_sessions: 1, already_deleted: false });
      if (path === '/internal/account-delete/complete') return Response.json({ ok: true, deleted: true });
      throw new Error('unexpected endpoint ' + path);
    }
  });
  const { handle } = build({ repo, workflow });

  assert.equal((await post(handle, PHRASE)).body.pendingDeletion, true);
  assert.equal(deletes.calls, 0, '대기만 남기고 자료는 지우지 않는다');
  const builtAccount2 = build({ repo }).account;
  await builtAccount2.finalizeExpiredPendingSubject({ subjectId: A });
  assert.equal(deletes.calls, 1);
  const first = await post(handle, PHRASE);
  assert.equal(first.status, 503);
  assert.match(first.body.error.message, /다시 시도해 주세요/);
  assert.equal(repo.rowCount('lovetree_workspaces', A), 0, '실제 삭제 뒤라 준비 실패로 되돌아가지 않는다');
  assert.equal(deletes.calls, 1);

  assert.equal((await post(handle, 'wrong')).status, 200, '실제 삭제 뒤 재시도는 확인 값을 다시 대조하지 않는다');
  const retry = await post(handle, PHRASE);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.alreadyDeleted, true);
  assert.equal(retry.body.commonAccountDeleted, true);
  assert.equal(deletes.calls, 1);
});

test('32번: 파일 정리가 실패해도 쉬운 말로 알리고, 다시 시도하면 자료를 다시 지우지 않고 이어서 끝낸다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: A, email: EMAIL });
  const deletes = countDeletes(repo);
  const media = { calls: 0, async removeAccount() { this.calls += 1; if (this.calls === 1) throw new Error('disk busy'); } };
  const workflow = flakyWorkflow({ failComplete: 0 });
  const { handle } = build({ repo, workflow, mediaStore: media });

  assert.equal((await post(handle, EMAIL)).body.pendingDeletion, true);
  assert.equal(media.calls, 0);
  await assert.rejects(() => build({ repo, workflow, mediaStore: media }).account.finalizeExpiredPendingSubject({ subjectId: A }), { code: 'account_delete_media_failed' });
  assert.equal(media.calls, 1);
  const first = await post(handle, EMAIL);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.mediaCleaned, true);
  assert.equal(first.body.alreadyDeleted, true);

  const retry = await post(handle, EMAIL);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.mediaCleaned, true);
  assert.equal(retry.body.alreadyDeleted, true);
  assert.equal(deletes.calls, 1, '자료는 한 번만 지운다');
  assert.equal(media.calls, 3, '파일 정리는 실제 삭제 시도와 재시도에서 다시 한다');
});

test('32번: 실제 연결 해제 흐름이 한 번 실패한 뒤에도 같은 이메일로 다시 시도하면 연결을 끊는다', async () => {
  const repo = createMemoryAccountRepo();
  seedAll(repo);
  await repo.upsertEmail({ productId: PRODUCT, subjectId: A, email: EMAIL });
  const calls = [];
  let removeFails = true;
  const workflow = createSharedAccountDeletionWorkflow({
    productId: PRODUCT,
    identityRpcUrl: 'https://identity.example',
    identityRpcSecret: IDENTITY_SECRET,
    accountDeleteRpcSecret: RPC_SECRET,
    now: () => Math.floor(Date.parse(CLOCK) / 1000),
    fetcher: async (url) => {
      const path = new URL(url).pathname;
      calls.push(path);
      if (path.endsWith('/list_active_product_links_for_subject')) {
        return Response.json({ ok: true, links: [
          { product_id: PRODUCT, product_user_id: 'usr_lovetree', state: 'active' },
          { product_id: 'b62', product_user_id: 'usr_chat', state: 'active' }
        ] });
      }
      if (path.endsWith('/remove_product_link')) {
        if (removeFails) { removeFails = false; return Response.json({ ok: false }, { status: 503 }); }
        return Response.json({ ok: true, removed: true, remaining_links: 1, common_account_deleted: false, revoked_sessions: 1, already_deleted: false });
      }
      throw new Error('unexpected endpoint ' + path);
    }
  });
  const verified = { productId: PRODUCT, subjectId: A };
  const { handle } = build({ repo, workflow, verified });

  assert.equal((await post(handle, EMAIL)).body.pendingDeletion, true);
  await build({ repo, workflow, verified }).account.finalizeExpiredPendingSubject({ subjectId: A });
  const first = await post(handle, EMAIL);
  assert.equal(first.status, 503);
  assert.equal(first.body.error.code, 'shared_account_unavailable');
  assert.equal(repo.rowCount('lovetree_workspaces', A), 0);
  const retry = await post(handle, EMAIL);
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.commonAccountDeleted, false, '다른 서비스 연결이 남아 있어 공통 계정은 유지된다');
  assert.equal(calls.filter((path) => path.endsWith('/remove_product_link')).length, 2);
});
