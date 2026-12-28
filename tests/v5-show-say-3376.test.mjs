// #3376 공연 속마음: 저장 · 고치기 · 삭제 · 공감 · 신고, 남의 것 · 차단 · 비공개, 표가 없을 때, 운영 처리와 자동 검사.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryV5ShowSaysRepo } from '../server/testing/memory-v5-show-says-repo.js';
import { createV5ShowSayHandler, createV5ShowSayService, V5_SAY_LIMITS } from '../server/v5-show-say-service.js';
import { createCommunityService } from '../server/community-service.js';
import { createAutoModerator } from '../server/ai-auto-moderation.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { FUTURE, ORIGIN, PRODUCT, authenticate, caller, people, relayed } from './helpers/v5-posts-3376.mjs';

const SHOW = '노래|방송|2026-12-20', AT = '/api/v5/show-says', OF = AT + '?show=' + encodeURIComponent(SHOW);
function world({ missing = false, roles, hasWorkspace, moderation = null, rateLimiter = null } = {}) {
  const who = people({ roles }), repo = createMemoryV5ShowSaysRepo({ missing, hasWorkspace }), postStores = { say: repo };
  const autoModeration = moderation?.({ ...who, postStores }) || null;
  const service = createV5ShowSayService({ repo, gate: who.gate, report: who.reporterWith({ autoModeration }), autoModeration, productId: PRODUCT });
  const call = caller(createV5ShowSayHandler({ service, authenticate, productId: PRODUCT, allowedOrigins: [ORIGIN], rateLimiter }));
  const ops = createCommunityService({ communityRepo: who.communityRepo, shareRepo: {}, workspaceRepo: {}, productId: PRODUCT, admin: who.admin, postStores, autoModeration });
  const say = async (account, text, more = {}) => (await call(account, 'PUT', AT, { show: SHOW, text, ...more })).body.mine;
  const texts = async account => (await call(account, 'GET', OF)).body.says.map(row => row.text);
  return { ...who, repo, service, call, ops, say, texts, autoModeration };
}
const codeOf = res => [res.status, res.body.error?.code];

test('공연마다 회원 한 줄: 저장하면 남에게 보이고, 다시 쓰면 고쳐지며, 삭제하면 사라진다', async () => {
  const w = world();
  const first = await w.call('bob', 'PUT', AT, { show: SHOW, text: '  첫 줄\n둘째 줄\u200b ', feel: '설렘' });
  assert.equal(first.status, 200);
  assert.deepEqual([first.body.mine.text, first.body.mine.feel, first.body.mine.hearts], ['첫 줄\n둘째 줄', '설렘', 0]);
  const seen = (await w.call('alice', 'GET', OF)).body;
  assert.equal(seen.on, true);
  assert.equal(seen.mine, null);
  assert.deepEqual(seen.says, [{ id: first.body.mine.id, from: 'member', handle: 'bob_h', characterId: 'wave', text: '첫 줄\n둘째 줄', feel: '설렘', at: first.body.mine.at, hearts: 0, hearted: false }]);
  const again = await w.say('bob', '고친 글');
  assert.equal(again.id, first.body.mine.id, '같은 공연의 글은 한 줄이다');
  assert.deepEqual(await w.texts('alice'), ['고친 글']);
  const own = (await w.call('bob', 'GET', OF)).body;
  assert.deepEqual([own.says, own.mine.text], [[], '고친 글']);
  assert.deepEqual((await w.call('bob', 'DELETE', OF)).body, { removed: true });
  assert.deepEqual(await w.texts('alice'), []);
  assert.deepEqual((await w.call('bob', 'DELETE', OF)).body, { removed: false });
});

test('나만 보기는 받지 않는다: 약속한 칸 밖의 값, 빈 글, 긴 글, 모르는 느낌, 이상한 공연 이름은 거절한다', async () => {
  const w = world();
  for (const body of [
    { show: SHOW, text: '글', open: false }, { show: SHOW, text: '글', private: true }, { show: SHOW, text: ' \u200b ' }, { show: SHOW, text: '가'.repeat(V5_SAY_LIMITS.text + 1) },
    { show: SHOW, text: '글', feel: '모름' }, { show: SHOW, text: 3 }, { show: SHOW }, []
  ]) assert.deepEqual(codeOf(await w.call('bob', 'PUT', AT, body)), [400, 'invalid_say'], JSON.stringify(body).slice(0, 60));
  for (const show of ['', '노래만', '|방송|날짜', '가|나|' + '다'.repeat(200)]) assert.deepEqual(codeOf(await w.call('bob', 'PUT', AT, { show, text: '글' })), [400, 'invalid_show']);
  assert.equal((await w.say('bob', '가'.repeat(V5_SAY_LIMITS.text))).text.length, V5_SAY_LIMITS.text);
});

test('쓰기는 로그인한 회원만, 우리 화면에서만. 손님에게는 회원의 글을 주지 않는다', async () => {
  const w = world(), { id } = await w.say('bob', '회원 글');
  assert.deepEqual((await w.call('', 'GET', OF)).body, { on: true, says: [], mine: null });
  for (const [method, path, body] of [['PUT', AT, { show: SHOW, text: '글' }], ['DELETE', OF], ['PUT', AT + '/' + id + '/heart', { on: true }], ['POST', AT + '/' + id + '/reports', { why: 'rude' }]]) {
    assert.equal((await w.call('', method, path, body)).status, 401, method + ' ' + path);
    assert.deepEqual(codeOf(await w.call('alice', method, path, body, { origin: 'https://other.example' })), [403, 'origin_forbidden']);
  }
  assert.equal((await w.call('alice', 'PATCH', AT, {})).status, 405);
  assert.equal((await w.call('alice', 'GET', AT + '/' + id)).status, 404);
});

test('남의 글은 고치지도 삭제하지도 못한다: 번호를 받는 길이 없고 언제나 내 것만 바뀐다', async () => {
  const w = world();
  await w.say('bob', '밥의 글');
  await w.say('alice', '앨리스의 글');
  assert.equal((await w.call('alice', 'DELETE', OF)).body.removed, true);
  assert.deepEqual(await w.texts('carol'), ['밥의 글']);
  assert.deepEqual(codeOf(await w.call('alice', 'PUT', AT, { show: SHOW, text: '덮기', id: 'sy.' + 'a'.repeat(24) })), [400, 'invalid_say']);
});

test('차단 · 정지 · 탈퇴 대기 · 시험 계정 · 역할 모름 · 그만 보기: 글이 보이지 않고 공감과 신고도 404 다', async () => {
  const w = world();
  const { id } = await w.say('bob', '밥의 글');
  const closed = async why => {
    assert.deepEqual(await w.texts('alice'), [], why);
    assert.deepEqual(codeOf(await w.call('alice', 'PUT', AT + '/' + id + '/heart', { on: true })), [404, 'say_not_found'], why);
    assert.deepEqual(codeOf(await w.call('alice', 'POST', AT + '/' + id + '/reports', { why: 'rude' })), [404, 'say_not_found'], why);
  };
  const open = async why => assert.deepEqual(await w.texts('alice'), ['밥의 글'], why);
  await w.block('alice', 'bob'); await closed('내가 차단'); await w.unblock('alice', 'bob'); await open('차단 풀기');
  await w.block('bob', 'alice'); await closed('나를 차단'); assert.deepEqual(await w.texts('carol'), ['밥의 글']); await w.unblock('bob', 'alice');
  for (const kind of ['suspend', 'suspend_permanent', 'force_withdraw']) { await w.sanction('bob', kind, kind === 'suspend' ? FUTURE : null); await closed(kind); await w.sanction('bob', 'lift'); }
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: true }); await closed('탈퇴 대기');
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: false }); await open('되살림');
  await w.communityRepo.upsertViewerHide({ productId: PRODUCT, subjectId: 'alice', kind: 'owner', itemId: 'bob_h', title: '', hiddenAt: new Date().toISOString() }); await closed('그만 보기');
  await w.say('tess', '시험 계정 글');
  await w.say('ai', '명예회원 글');
  assert.deepEqual((await w.call('carol', 'GET', OF)).body.says.map(row => [row.text, row.aiTester === true]), [['명예회원 글', true], ['밥의 글', false]]);
  const unknown = world({ roles: { bob: '__error__' } });
  await unknown.say('bob', '역할을 못 읽은 글');
  assert.deepEqual(await unknown.texts('alice'), []);
});

test('공감: 한 사람 한 번, 내 글에는 못 하고, 볼 수 없게 된 글에서도 거둘 수 있다', async () => {
  const w = world(), { id } = await w.say('bob', '밥의 글'), heart = (account, on) => w.call(account, 'PUT', AT + '/' + id + '/heart', { on });
  assert.deepEqual((await heart('alice', true)).body, { id, on: true, hearts: 1 });
  assert.deepEqual((await heart('alice', true)).body.hearts, 1);
  assert.deepEqual((await heart('carol', true)).body.hearts, 2);
  const row = (await w.call('alice', 'GET', OF)).body.says[0];
  assert.deepEqual([row.hearts, row.hearted], [2, true]);
  assert.deepEqual(codeOf(await heart('bob', true)), [400, 'cannot_heart_own_say']);
  assert.equal((await w.call('alice', 'PUT', AT + '/' + id + '/heart', { on: 1 })).status, 400);
  await w.block('bob', 'alice');
  assert.deepEqual((await heart('alice', false)).body, { id, on: false, hearts: 1 });
  assert.equal((await w.call('alice', 'PUT', AT + '/sy.' + 'z'.repeat(24) + '/heart', { on: true })).status, 404);
});

test('쓰기 제한 중에는 보이기와 공감을 막고, 삭제 · 공감 거두기 · 신고는 된다', async () => {
  const w = world(), { id } = await w.say('bob', '밥의 글');
  await w.say('alice', '앨리스의 글');
  await w.call('alice', 'PUT', AT + '/' + id + '/heart', { on: true });
  await w.sanction('alice', 'restrict_write', FUTURE);
  assert.deepEqual(codeOf(await w.call('alice', 'PUT', AT, { show: SHOW, text: '글' })), [403, 'member_write_restricted']);
  assert.deepEqual(codeOf(await w.call('alice', 'PUT', AT + '/' + id + '/heart', { on: true })), [403, 'member_write_restricted']);
  assert.equal((await w.call('alice', 'PUT', AT + '/' + id + '/heart', { on: false })).status, 200);
  assert.equal((await w.call('alice', 'DELETE', OF)).body.removed, true);
  assert.equal((await w.call('alice', 'POST', AT + '/' + id + '/reports', { why: 'rude' })).status, 201);
});

test('표가 아직 없으면 읽기는 꺼짐, 쓰기는 503 이다. 기록을 저장한 적 없는 회원은 409 다', async () => {
  const w = world({ missing: true });
  for (const who of ['alice', '']) assert.deepEqual((await w.call(who, 'GET', OF)).body, { on: false, says: [], mine: null }, '회원과 손님 모두');
  assert.deepEqual(codeOf(await w.call('alice', 'PUT', AT, { show: SHOW, text: '글' })), [503, 'v5_says_unavailable']);
  assert.deepEqual(codeOf(await w.call('alice', 'DELETE', OF)), [503, 'v5_says_unavailable']);
  assert.equal((await w.call('alice', 'PUT', AT + '/sy.' + 'a'.repeat(24) + '/heart', { on: true })).status, 404);
  assert.deepEqual(codeOf(await world({ hasWorkspace: () => false }).call('alice', 'PUT', AT, { show: SHOW, text: '글' })), [409, 'workspace_required']);
});

test('신고: 신고한 사람에게는 더 보이지 않고, 운영이 글을 보고 가리거나 되돌린다. 가린 글은 고쳐 되살릴 수 없다', async () => {
  const w = world(), { id } = await w.say('bob', '밥의 글');
  const report = (account, body) => w.call(account, 'POST', AT + '/' + id + '/reports', body);
  assert.deepEqual(codeOf(await report('alice', { why: '모름' })), [400, 'report_reason_invalid']);
  assert.deepEqual(codeOf(await report('bob', { why: 'rude' })), [400, 'cannot_report_own_say']);
  const got = await report('alice', { why: 'rude', detail: '설명' });
  assert.equal(got.status, 201);
  assert.deepEqual(await w.texts('alice'), [], '신고한 사람에게는 보이지 않는다');
  assert.deepEqual(await w.texts('carol'), ['밥의 글'], '신고만으로 남에게서 사라지지 않는다');
  const row = (await w.ops.reports({ subjectId: 'admin' })).find(item => item.id === got.body.id);
  assert.deepEqual([row.targetKind, row.reportReasonCode, row.hidden, row.post], ['say', 'hate', false, { missing: false, text: '밥의 글' }]);
  await assert.rejects(() => w.ops.reports({ subjectId: 'alice' }), error => error.status === 403);
  const hidden = await w.ops.moderate({ subjectId: 'admin' }, got.body.id, { status: 'resolved', visibility: 'hidden', reason: '내림' });
  assert.deepEqual([hidden.status, hidden.hidden], ['resolved', true]);
  assert.deepEqual(await w.texts('carol'), []);
  assert.equal((await w.call('bob', 'GET', OF)).body.mine.hidden, true, '쓴 사람은 가려진 것을 안다');
  assert.deepEqual(codeOf(await w.call('bob', 'PUT', AT, { show: SHOW, text: '고쳐 쓰기' })), [409, 'say_hidden']);
  assert.deepEqual(w.communityRepo.auditRows().filter(item => item.targetId === id).map(item => [item.targetType, item.action]), [['comment', 'hide_comment']]);
  assert.equal(w.communityRepo.inspect().hiddenShares.length, 0, '공유 숨김으로 넘어가지 않는다');
  assert.equal((await w.ops.moderate({ subjectId: 'admin' }, got.body.id, { status: 'dismissed', visibility: 'visible' })).hidden, false);
  assert.deepEqual(await w.texts('carol'), ['밥의 글']);
});

test('자동 검사: 저장한 글과 신고된 글을 살펴 규칙을 어기면 가리고, 사람이 되돌릴 수 있다. 글쓴이는 넘기지 않는다', async () => {
  const sent = [];
  const moderation = ({ communityRepo, postStores }) => createAutoModerator({ communityRepo, shareRepo: { load: async () => null, list: async () => [] }, workspaceRepo: {}, postStores, postSettleMs: 5,
    productId: PRODUCT, enabled: true, autoHide: true,
    judge: async payload => { sent.push(payload); const bad = payload.target.text.includes('나쁜'); return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: bad ? 'hide' : 'allow', category: bad ? 'hate' : 'none', confidence: 0.99 } }; } });
  const w = world({ moderation }), until = async check => { for (let i = 0; i < 200 && !await check(); i += 1) await new Promise(done => setTimeout(done, 5)); assert.ok(await check()); };
  const fine = await w.say('carol', '좋은 글');
  await w.say('bob', '나');
  const bad = await w.say('bob', '나쁜 글');
  await until(async () => (await w.repo.find({ productId: PRODUCT, id: bad.id })).hiddenAt);
  await until(() => sent.length === 2);
  assert.deepEqual(sent.map(payload => payload.target.text).sort(), ['나쁜 글', '좋은 글'], '쓰는 동안의 글은 보내지 않고 마지막 글만 한 번 본다');
  assert.equal(JSON.stringify(sent).includes('bob'), false);
  assert.deepEqual(await w.texts('alice'), ['좋은 글']);
  await until(async () => (await w.autoModeration.listReviews()).some(row => row.targetId === bad.id && row.state === 'auto_hidden'));
  assert.ok(await w.autoModeration.resolveReview({ targetType: 'comment', targetId: bad.id, actorSubjectId: 'admin', action: 'restore' }));
  assert.equal((await w.repo.find({ productId: PRODUCT, id: bad.id })).hiddenAt, null);
  assert.equal((await w.call('alice', 'POST', AT + '/' + fine.id + '/reports', { why: 'spam' })).status, 201);
});

test('횟수 제한: 저장은 한 시간 120번, 신고는 1분 6번까지다', async () => {
  let at = Date.parse('2026-12-20T00:00:00Z');
  const w = world({ rateLimiter: createRateLimiter({ now: () => at }) }), { id } = await w.say('bob', '밥의 글');
  let last;
  for (let i = 0; i < 121; i += 1) { at += 11_000; last = await w.call('alice', 'PUT', AT, { show: SHOW, text: '글 ' + i }); }
  assert.equal(last.status, 429);
  for (let i = 0; i < 6; i += 1) assert.notEqual((await w.call('carol', 'POST', AT + '/' + id + '/reports', { why: 'rude' })).status, 429);
  assert.equal((await w.call('carol', 'POST', AT + '/' + id + '/reports', { why: 'rude' })).status, 429);
});

test('회원의 글은 서버 기록에 남지 않는다', async t => {
  const lines = [];
  for (const name of ['log', 'warn', 'error', 'info']) t.mock.method(console, name, (...args) => lines.push(JSON.stringify(args)));
  const w = world();
  await w.say('bob', '새면 안 되는 글');
  w.repo.save = async () => { throw new Error('새면 안 되는 글'); };
  assert.equal((await w.call('bob', 'PUT', AT, { show: SHOW, text: '새면 안 되는 글' })).status, 500);
  assert.ok(lines.length > 0);
  assert.equal(lines.join('').includes('새면'), false);
});

test('중계는 약속한 길과 방법만 넘기고, 계정 삭제 목록은 공감 · 글 · 기록 차례다', async () => {
  const one = AT + '/sy.' + 'a'.repeat(24);
  for (const [method, path, status] of [['GET', OF, 200], ['PUT', AT, 200], ['DELETE', OF, 200], ['POST', AT, 405], ['PUT', one + '/heart', 200], ['POST', one + '/reports', 200],
    ['GET', one, 404], ['DELETE', one, 404], ['PUT', AT + '/abc/heart', 404], ['POST', '/api/community/admin/ai-reviews/comment/sy.' + 'a'.repeat(24) + '/resolve', 200]]) assert.equal(await relayed(method, path), status, method + ' ' + path);
  const order = ['lovetree_v5_show_say_hearts', 'lovetree_v5_show_says', 'lovetree_workspaces'].map(name => ACCOUNT_USER_TABLES.findIndex(row => row.table === name));
  assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2], order.join());
});
