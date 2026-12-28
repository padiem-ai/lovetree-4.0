// #3376 내 편집과 방송국, #3404 내 춤: 남의 것 · 나만 보기 · 차단이 새지 않는지, 표가 없을 때, 신고와 자동 검사, 춤 묶음의 검사.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createMemoryV5EditsRepo } from '../server/testing/memory-v5-edits-repo.js';
import { createMemoryV5DancesRepo } from '../server/testing/memory-v5-dances-repo.js';
import { createV5EditHandler, createV5EditService, V5_CUT } from '../server/v5-edit-service.js';
import { createV5DanceHandler, createV5DanceService } from '../server/v5-dance-service.js';
import { readDance, V5_DANCE_LIMITS } from '../server/v5-dance-pack.js';
import { createCommunityService } from '../server/community-service.js';
import { createAutoModerator } from '../server/ai-auto-moderation.js';
import { ACCOUNT_USER_TABLES } from '../server/db/account-postgres.js';
import { FUTURE, ORIGIN, PRODUCT, authenticate, caller, people, relayed } from './helpers/v5-posts-3376.mjs';
import { dancePack } from './helpers/v5-dance-3404.mjs';

const EDITS = '/api/v5/edits', CASTS = '/api/v5/casts', DANCES = '/api/v5/dances', STAGE = 'stage000001', CUT = '0~stage000001.120~fancam00001.300';
const codeOf = res => [res.status, res.body.error?.code];
function world({ missing = false, hasWorkspace, moderation = null } = {}) {
  let clock = Date.parse('2026-12-20T00:00:00Z');
  const who = people(), now = () => new Date(clock += 1000), edits = createMemoryV5EditsRepo({ missing, hasWorkspace, now }), dances = createMemoryV5DancesRepo({ missing, hasWorkspace, now });
  const postStores = { edit: edits, dance: dances }, autoModeration = moderation?.({ ...who, postStores }) || null;
  const on = { authenticate, productId: PRODUCT, allowedOrigins: [ORIGIN] }, deps = { gate: who.gate, report: who.reporterWith({ autoModeration }), autoModeration, productId: PRODUCT };
  const edit = createV5EditHandler({ ...on, service: createV5EditService({ repo: edits, ...deps }) }), dance = createV5DanceHandler({ ...on, service: createV5DanceService({ repo: dances, ...deps }) });
  const call = caller(request => request.path.startsWith(DANCES) ? dance(request) : edit(request));
  const ops = createCommunityService({ communityRepo: who.communityRepo, shareRepo: {}, workspaceRepo: {}, productId: PRODUCT, admin: who.admin, postStores });
  const save = async (account, more = {}) => call(account, 'PUT', EDITS, { stage: STAGE, title: '내 최애 컷', song: '노래', cut: CUT, open: true, ...more });
  const send = async (account, more = {}) => call(account, 'POST', DANCES, { name: '첫 춤', video: STAGE, open: true, z: dancePack(), ...more });
  const casts = async account => (await call(account, 'GET', CASTS)).body.casts.map(row => row.title);
  return { ...who, edits, dances, call, ops, save, send, casts };
}

test('편집: 나만 보기로 두면 나만 보고, 열면 방송국에 나온다. 고치고 닫고 삭제한다', async () => {
  const w = world(), made = await w.save('bob', { open: false });
  assert.equal(made.status, 200);
  const { id } = made.body.edit;
  assert.deepEqual(made.body.edit, { id, stage: STAGE, title: '내 최애 컷', song: '노래', cut: CUT, at: made.body.edit.at, hearts: 0, open: false });
  assert.deepEqual([await w.casts('alice'), await w.casts('bob')], [[], []]);
  assert.deepEqual((await w.call('alice', 'GET', EDITS)).body, { on: true, edits: [] });
  assert.equal((await w.save('bob', { id, title: '', open: true })).body.edit.title, '노래', '이름이 없으면 노래 이름을 쓴다');
  const [cast] = (await w.call('alice', 'GET', CASTS + '?stage=' + STAGE)).body.casts;
  assert.deepEqual(cast, { id, stage: STAGE, title: '노래', song: '노래', cut: CUT, at: cast.at, hearts: 0, handle: 'bob_h', characterId: 'wave', mine: false, hearted: false });
  assert.deepEqual([(await w.call('bob', 'GET', CASTS)).body.casts[0].mine, (await w.call('', 'GET', CASTS)).body], [true, { on: true, casts: [] }]);
  await w.save('bob', { id, open: false });
  assert.deepEqual(await w.casts('alice'), []);
  assert.deepEqual((await w.call('bob', 'DELETE', EDITS + '/' + id)).body, { removed: true });
  assert.deepEqual((await w.call('bob', 'GET', EDITS)).body.edits, []);
});

test('편집: 남의 것은 고치지도 삭제하지도 못하고, 모양이 다르면 받지 않는다', async () => {
  const w = world(), { id } = (await w.save('bob')).body.edit;
  assert.deepEqual(codeOf(await w.save('alice', { id, title: '덮기' })), [404, 'edit_not_found']);
  assert.deepEqual((await w.call('alice', 'DELETE', EDITS + '/' + id)).body, { removed: false });
  assert.deepEqual(await w.casts('carol'), ['내 최애 컷']);
  for (const more of [{ stage: 'x' }, { cut: '0~stage000001' }, { cut: '<b>' }, { cut: Array.from({ length: 81 }, (_, i) => i + '~stage000001').join('.') + '.99' }, { open: 1 }, { title: '가'.repeat(31) }, { id: 3 }, { who: 'alice' }]) assert.deepEqual(codeOf(await w.save('bob', more)), [400, 'invalid_edit'], JSON.stringify(more).slice(0, 50));
  assert.ok(V5_CUT.test(CUT));
  for (let i = 0; i < 199; i += 1) await w.save('bob', { open: false });
  assert.deepEqual(codeOf(await w.save('bob')), [409, 'too_many_edits']);
  assert.equal((await w.save('bob', { id })).status, 200, '다 채워도 있던 것은 고친다');
});

test('방송국: 차단 · 정지 · 탈퇴 대기 · 나만 보기면 보이지 않고, 공감과 신고도 같은 404 다', async () => {
  const w = world(), { id } = (await w.save('bob')).body.edit, heart = (account, on = true) => w.call(account, 'PUT', CASTS + '/' + id + '/heart', { on });
  assert.deepEqual((await heart('alice')).body, { id, on: true, hearts: 1 });
  assert.deepEqual((await heart('carol')).body.hearts, 2);
  assert.deepEqual(codeOf(await heart('bob')), [400, 'cannot_heart_own_edit']);
  const closed = async why => {
    assert.deepEqual(await w.casts('alice'), [], why);
    assert.deepEqual(codeOf(await heart('alice')), [404, 'edit_not_found'], why);
    assert.deepEqual(codeOf(await w.call('alice', 'POST', CASTS + '/' + id + '/reports', { why: 'rude' })), [404, 'edit_not_found'], why);
  };
  await w.block('bob', 'alice'); await closed('차단');
  assert.deepEqual((await heart('alice', false)).body, { id, on: false, hearts: 0 }, '거둘 수 있지만 남은 수는 주지 않는다');
  await w.unblock('bob', 'alice');
  await w.sanction('bob', 'suspend', FUTURE); await closed('정지'); await w.sanction('bob', 'lift');
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: true }); await closed('탈퇴 대기');
  w.communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'bob', pending: false });
  await w.save('bob', { id, open: false }); await closed('나만 보기');
});

test('편집: 신고하면 신고한 사람에게 사라지고, 운영이 가리면 모두에게 사라지며 고쳐서 되살릴 수 없다', async () => {
  const w = world(), { id } = (await w.save('bob')).body.edit, report = await w.call('alice', 'POST', CASTS + '/' + id + '/reports', { why: 'rude' });
  assert.equal(report.status, 201);
  assert.deepEqual([await w.casts('alice'), await w.casts('carol')], [[], ['내 최애 컷']]);
  const row = (await w.ops.reports({ subjectId: 'admin' })).find(item => item.id === report.body.id);
  assert.deepEqual([row.targetKind, row.post], ['edit', { missing: false, text: '내 최애 컷 · 노래' }]);
  assert.equal((await w.ops.moderate({ subjectId: 'admin' }, report.body.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
  assert.deepEqual(await w.casts('carol'), []);
  assert.deepEqual(codeOf(await w.save('bob', { id })), [409, 'edit_hidden']);
  assert.equal((await w.call('bob', 'GET', EDITS)).body.edits[0].hidden, true);
});

test('춤: 나만 보는 춤은 나만 열고, 연 춤은 번호를 아는 사람이 연다. 남의 춤을 모은 목록은 없다', async () => {
  const w = world(), made = await w.send('bob', { open: false });
  assert.equal(made.status, 201);
  const { id, bytes } = made.body.dance, at = DANCES + '/' + id, open = account => w.call(account, 'GET', at);
  assert.deepEqual(made.body.dance, { id, name: '첫 춤', video: STAGE, people: 1, at: made.body.dance.at, open: false, bytes });
  for (const account of ['alice', '']) assert.deepEqual(codeOf(await open(account)), [404, 'dance_not_found'], account);
  assert.equal((await open('bob')).body.dance.mine, true);
  for (const [method, body] of [['PUT', { name: '덮기' }], ['PUT', { open: true }]]) assert.deepEqual(codeOf(await w.call('alice', method, at, body)), [404, 'dance_not_found']);
  assert.deepEqual((await w.call('alice', 'DELETE', at)).body, { removed: false });
  assert.equal((await w.call('bob', 'PUT', at, { open: true })).body.dance.open, true);
  const got = (await open('alice')).body;
  assert.deepEqual([got.dance.handle, got.dance.mine, Object.hasOwn(got.dance, 'bytes')], ['bob_h', false, false]);
  assert.deepEqual(Object.keys((await open('')).body.dance), ['id', 'name', 'video', 'people', 'at', 'mine'], '손님에게는 누가 보냈는지 주지 않는다');
  assert.deepEqual((await w.call('alice', 'GET', DANCES)).body, { on: true, dances: [], used: 0, room: V5_DANCE_LIMITS.bytesPerMember });
  await w.block('alice', 'bob'); assert.equal((await open('alice')).status, 404); await w.unblock('alice', 'bob');
  await w.sanction('bob', 'suspend', FUTURE); assert.deepEqual([(await open('alice')).status, (await open('')).status], [404, 404]); await w.sanction('bob', 'lift');
  const report = await w.call('carol', 'POST', at + '/reports', { why: 'copy' });
  assert.equal(report.status, 201);
  assert.equal((await w.ops.moderate({ subjectId: 'admin' }, report.body.id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
  assert.deepEqual([(await open('alice')).status, (await open('bob')).status], [404, 200]);
  assert.deepEqual(codeOf(await w.call('bob', 'PUT', at, { open: true })), [409, 'dance_hidden']);
  assert.deepEqual(codeOf(await w.send('bob')), [409, 'dance_hidden'], '같은 춤을 다시 보내 되살릴 수 없다');
});

test('춤: 같은 춤은 한 자리이고, 스무 개까지다', async () => {
  const w = world(), first = (await w.send('bob')).body.dance, again = (await w.send('bob', { name: '고친 이름', open: false })).body.dance;
  assert.deepEqual([again.id, again.name, again.open], [first.id, '고친 이름', false]);
  for (let i = 1; i < V5_DANCE_LIMITS.perMember; i += 1) assert.equal((await w.send('bob', { z: dancePack({ T: 10 + i }) })).status, 201);
  assert.deepEqual(codeOf(await w.send('bob', { z: dancePack({ T: 99 }) })), [409, 'too_many_dances']);
  assert.equal((await w.send('alice')).status, 201);
});

test('춤 묶음: 움직임 숫자 · 캐릭터 · 영상 번호만 남는다. 숫자의 길이가 앞머리와 다르거나 문장이 들었으면 받지 않는다', async () => {
  const read = (options, more = {}) => readDance({ z: dancePack(options), name: '춤', video: STAGE, ...more }), rejects = (work, code = 'invalid_dance') => assert.rejects(work, error => error.code === code);
  const two = await read({ people: 2, hands: true, head: { cast: { one: 'wave' }, looks: [{ id: 'my1', name: '내가 지은 이름', icon: 'data:image/png;base64,AAAA', look: { base: 'sky', hair: '#ff00aa' } }], secret: '버려질 글' } });
  assert.equal(two.people, 2);
  const raw = gunzipSync(two.packed), size = raw.readUInt32BE(0), head = JSON.parse(raw.toString('utf8', 4, 4 + size));
  assert.deepEqual([Object.keys(head), head.name, head.yt, head.cast, head.looks], [['v', 'name', 'yt', 'cast', 'looks', 'all'], '춤', STAGE, { one: 'wave' }, [{ id: 'my1', look: { base: 'sky', hair: '#ff00aa' } }]]);
  assert.deepEqual(raw.subarray(4 + size), gunzipSync(Buffer.from(dancePack({ people: 2, hands: true }), 'base64')).subarray(-(2 * 10 * (3 * 6 + 42))), '숫자는 그대로다');
  await rejects(() => read({ extra: Buffer.from('소리 파일') }));
  await rejects(() => read({ people: 9 }));
  await rejects(() => read({ meta: { fps: 1000 } }));
  await rejects(() => read({ meta: { who: '긴 문장은 이름표가 아니다' } }));
  await rejects(() => read({ head: { v: 2 } }));
  await rejects(() => read({ head: { cast: { one: 'https://a.b/c' } } }));
  await rejects(() => read({}, { video: 'https://youtu.be/x' }));
  await rejects(() => read({}, { z: 'AAAA' }));
  await rejects(() => read({}, { z: '글자' }));
  await rejects(() => read({}, { z: gzipSync(Buffer.alloc(V5_DANCE_LIMITS.open + 1)).toString('base64') }), 'dance_too_large');
  await rejects(() => read({}, { z: 'A'.repeat(Math.ceil(V5_DANCE_LIMITS.packed / 3) * 4 + 4) }), 'dance_too_large');
  assert.equal((await read({}, { video: '' })).people, 1, '내 영상으로 배운 춤은 주소가 없다');
});

const WRITES = [['PUT', EDITS, () => ({ stage: STAGE, cut: CUT, open: true })], ['POST', DANCES, () => ({ open: true, z: dancePack() })]];
test('쓰기는 로그인한 회원만, 우리 화면에서만. 쓰기 제한 중에는 여는 것만 막힌다', async () => {
  const w = world(), { id } = (await w.save('bob')).body.edit, dance = (await w.send('bob')).body.dance;
  for (const [method, path, body] of WRITES) {
    assert.equal((await w.call('', method, path, body())).status, 401, path);
    assert.deepEqual(codeOf(await w.call('bob', method, path, body(), { origin: 'https://other.example' })), [403, 'origin_forbidden'], path);
  }
  await w.sanction('bob', 'restrict_write', FUTURE);
  for (const [method, path, body] of WRITES) assert.deepEqual(codeOf(await w.call('bob', method, path, body())), [403, 'member_write_restricted'], path);
  assert.deepEqual(codeOf(await w.call('bob', 'PUT', DANCES + '/' + dance.id, { name: '새 이름' })), [403, 'member_write_restricted']);
  assert.equal((await w.save('bob', { id, open: false })).status, 200);
  assert.equal((await w.call('bob', 'PUT', DANCES + '/' + dance.id, { open: false })).status, 200);
});

test('표가 아직 없으면 읽기는 꺼짐, 쓰기는 503 이다. 기록을 저장한 적 없는 회원은 409 다', async () => {
  const w = world({ missing: true }), read = async path => (await w.call('bob', 'GET', path)).body;
  assert.deepEqual([await read(EDITS), await read(CASTS), await read(DANCES)], [{ on: false, edits: [] }, { on: false, casts: [] }, { on: false, dances: [], used: 0, room: 0 }]);
  assert.deepEqual([(await w.call('', 'GET', CASTS)).body, (await world().call('', 'GET', CASTS)).body], [{ on: false, casts: [] }, { on: true, casts: [] }], '손님에게는 켜졌는지만 답한다');
  assert.deepEqual([codeOf(await w.save('bob')), codeOf(await w.send('bob'))], [[503, 'v5_edits_unavailable'], [503, 'v5_dances_unavailable']]);
  assert.equal((await w.call('bob', 'GET', DANCES + '/dn.' + 'a'.repeat(24))).status, 404);
  const fresh = world({ hasWorkspace: () => false });
  assert.deepEqual([codeOf(await fresh.save('bob')), codeOf(await fresh.send('bob'))], [[409, 'workspace_required'], [409, 'workspace_required']]);
});

test('자동 검사: 연 것의 이름만 살피고, 나만 보는 것은 보내지 않는다', async () => {
  const sent = [], moderation = ({ communityRepo, postStores }) => createAutoModerator({ communityRepo, shareRepo: { load: async () => null, list: async () => [] }, workspaceRepo: {}, postStores, postSettleMs: 5, productId: PRODUCT, enabled: true, autoHide: true,
    judge: async payload => { sent.push(payload.target.text); const bad = payload.target.text.includes('나쁜'); return { status: 'ok', decision: { target_id: payload.target.target_id, verdict: bad ? 'hide' : 'allow', category: bad ? 'hate' : 'none', confidence: 0.99 } }; } });
  const w = world({ moderation }), wait = ms => new Promise(done => setTimeout(done, ms));
  await w.save('bob', { title: '비밀 편집', open: false });
  const shut = (await w.save('bob', { title: '열었다 닫은 편집' })).body.edit;
  await w.save('bob', { id: shut.id, title: '열었다 닫은 편집', open: false });
  await w.send('carol', { name: '나쁜 이름' });
  for (let i = 0; i < 200 && (await w.call('carol', 'GET', DANCES)).body.dances[0].hidden !== true; i += 1) await wait(5);
  assert.equal((await w.call('carol', 'GET', DANCES)).body.dances[0].hidden, true);
  await wait(30);
  assert.deepEqual(sent, ['나쁜 이름']);
});

test('중계는 약속한 길과 방법만 넘기고, 새 표 셋은 계정 삭제 목록에서 공감 · 편집 · 기록 차례다', async () => {
  const edit = '/ed.' + 'a'.repeat(24), dance = DANCES + '/dn.' + 'a'.repeat(24);
  for (const [method, path, status] of [['GET', EDITS, 200], ['PUT', EDITS, 200], ['POST', EDITS, 405], ['DELETE', EDITS + edit, 200], ['GET', EDITS + edit, 405], ['GET', CASTS, 200], ['PUT', CASTS, 405], ['PUT', CASTS + edit + '/heart', 200], ['POST', CASTS + edit + '/reports', 200],
    ['GET', DANCES, 200], ['POST', DANCES, 200], ['GET', dance, 200], ['PUT', dance, 200], ['DELETE', dance, 200], ['POST', dance, 405], ['POST', dance + '/reports', 200], ['GET', DANCES + '/abc', 404]]) assert.equal(await relayed(method, path), status, method + ' ' + path);
  const order = ['lovetree_v5_edit_hearts', 'lovetree_v5_edits', 'lovetree_workspaces'].map(name => ACCOUNT_USER_TABLES.findIndex(row => row.table === name)), dances = ACCOUNT_USER_TABLES.findIndex(row => row.table === 'lovetree_v5_dances');
  assert.ok(order[0] >= 0 && order[0] < order[1] && order[1] < order[2] && dances >= 0 && dances < order[2], order.join());
});
