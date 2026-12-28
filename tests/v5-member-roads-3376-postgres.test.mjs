// #3376 회원이 쓰는 새 길 여섯(공연 속마음 · 내 방송 · 내 춤 · 공연 요청 · 직캠 추천 · 투표와 단짝과 즐겨찾기)을 주소로 부른다.
// 저장한 뒤 연결을 새로 맺어 다시 읽고, 양쪽 차단 · 그만 보기 · 신고와 가림 · 되살리기 · 탈퇴까지 같은 흐름으로 본다.
// 실제 표는 격리 PostgreSQL 에서만(CI), 같은 흐름을 메모리 저장소에서도 돌려 흐름 자체를 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemberGate, createPostReporter } from '../server/v5-member-post.js';
import { createV5ShowSayService, createV5ShowSayHandler } from '../server/v5-show-say-service.js';
import { createV5EditService, createV5EditHandler } from '../server/v5-edit-service.js';
import { createV5DanceService, createV5DanceHandler } from '../server/v5-dance-service.js';
import { createV5ShowAskService, createV5ShowAskHandler } from '../server/v5-show-ask-service.js';
import { createV5FanSeatService, createV5FanSeatHandler } from '../server/v5-fan-seat-service.js';
import { createV5PicksService, createV5PicksHandler } from '../server/v5-picks-service.js';
import { createCommunityService } from '../server/community-service.js';
import { ApiError } from '../server/errors.js';
import { ORIGIN, caller, runSql } from './helpers/v5-posts-3376.mjs';
import { dancePack } from './helpers/v5-dance-3404.mjs';

const DATABASE_URL = process.env.LOVETREE_TEST_DATABASE_URL ?? '', skip = DATABASE_URL ? false : 'isolated PostgreSQL unavailable';
const STAGE = 'stage000001', SHOW = '노래|방송|2026-12-20', CUT = '0~stage000001.120~fancam00001.300';

/** repos() 는 부를 때마다 새 연결의 저장소를 준다. */
async function walk({ repos, productId, names: [alice, bob, carol], ops, leave = null }) {
  const admin = { roleFor: async ({ subjectId }) => subjectId === ops ? 'admin' : null };
  const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, { handle: id.slice(0, 12), characterId: null }])) };
  const authenticate = async request => { const subjectId = request.headers?.account; if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); return { productId, subjectId }; };
  const open = async () => {
    const r = await repos(), { communityRepo } = r, gate = createMemberGate({ communityRepo, handleRepo, admin, visibleRepo: r.visibleRepo, productId }), report = createPostReporter({ communityRepo, admin, productId });
    const base = { authenticate, productId, allowedOrigins: [ORIGIN] }, deps = { gate, report, handleRepo, admin, productId };
    const list = [[/show-says/, createV5ShowSayHandler({ ...base, service: createV5ShowSayService({ repo: r.says, ...deps }) })], [/\/(edits|casts)/, createV5EditHandler({ ...base, service: createV5EditService({ repo: r.edits, ...deps }) })],
      [/dances/, createV5DanceHandler({ ...base, bodyBytes: 4e6, service: createV5DanceService({ repo: r.dances, ...deps }) })], [/show-asks/, createV5ShowAskHandler({ ...base, service: createV5ShowAskService({ repo: r.asks, ...deps }) })],
      [/fan-seats/, createV5FanSeatHandler({ ...base, service: createV5FanSeatService({ repo: r.seats, ...deps }) })], [/next-votes|pals|stars/, createV5PicksHandler({ ...base, service: createV5PicksService({ repo: r.picks, ...deps }) })]];
    const community = createCommunityService({ communityRepo, shareRepo: {}, workspaceRepo: {}, productId, admin, postStores: { say: r.says, seat: r.seats, edit: r.edits, dance: r.dances } });
    const call = async (who, method, address, body) => { const got = await caller(list.find(([path]) => path.test(address))[1])(who, method, address, body); return { ...got.body, status: got.status }; };
    return { call, community, communityRepo };
  };
  let app = await open();
  const ok = async (...a) => { const got = await app.call(...a); assert.ok(got.status < 300, a.slice(1, 3).join(' ') + ' ' + JSON.stringify(got)); return got; };
  const ids = {
    say: (await ok(bob, 'PUT', '/api/v5/show-says', { show: SHOW, text: '밥의 글', feel: '뭉클' })).mine.id,
    edit: (await ok(bob, 'PUT', '/api/v5/edits', { stage: STAGE, title: '내 컷', song: '노래', cut: CUT, open: true })).edit.id,
    dance: (await ok(bob, 'POST', '/api/v5/dances', { name: '첫 춤', video: STAGE, open: true, z: dancePack() })).dance.id,
    seat: (await ok(bob, 'POST', '/api/v5/fan-seats', { stage: STAGE, video: 'fancam00001', title: '왼쪽 자리', song: '노래', gap: 1.25 })).id,
    ask: (await ok(bob, 'POST', '/api/v5/show-asks', { kind: 'open', what: '그 노래' })).ask.id
  };
  await ok(ops, 'PUT', '/api/admin/fan-seats', { id: ids.seat, state: 'ok' });
  await ok(bob, 'PUT', '/api/v5/next-votes', { what: 'nx1', on: true }); await ok(bob, 'PUT', '/api/v5/pals', { pal: 'wave' }); await ok(bob, 'PUT', '/api/v5/stars', { key: 's1', on: true });
  const list = '/api/v5/show-says?show=' + encodeURIComponent(SHOW), seats = '/api/v5/fan-seats?stage=' + STAGE, dance = '/api/v5/dances/' + ids.dance;
  // 남에게 보이는 네 가지가 이 사람에게 보이나
  const sees = async who => [(await app.call(who, 'GET', list)).says.length, (await app.call(who, 'GET', '/api/v5/casts?stage=' + STAGE)).casts.length, (await app.call(who, 'GET', dance)).status === 200 ? 1 : 0, (await app.call(who, 'GET', seats)).seats.length].join('');
  const mine = async who => ({ say: (await app.call(who, 'GET', list)).mine?.text || '', edits: (await app.call(who, 'GET', '/api/v5/edits?stage=' + STAGE)).edits.map(x => x.title), dances: (await app.call(who, 'GET', '/api/v5/dances')).dances.map(x => x.name), asks: (await app.call(who, 'GET', '/api/v5/show-asks')).asks.map(x => x.what),
    seats: (await app.call(who, 'GET', seats)).mine.map(x => x.title), votes: (await app.call(who, 'GET', '/api/v5/next-votes?what=nx1')).mine, pal: (await app.call(who, 'GET', '/api/v5/pals')).mine, stars: (await app.call(who, 'GET', '/api/v5/stars')).stars });
  const full = { say: '밥의 글', edits: ['내 컷'], dances: ['첫 춤'], asks: ['그 노래'], seats: ['왼쪽 자리'], votes: ['nx1'], pal: 'wave', stars: ['s1'] }, none = { say: '', edits: [], dances: [], asks: [], seats: [], votes: [], pal: null, stars: [] };

  app = await open();      // 새 연결
  assert.deepEqual(await mine(bob), full, '저장한 것이 그대로 다시 읽힌다'); assert.deepEqual(await mine(alice), none, '내 것 칸에 남의 것이 없다'); assert.equal(await sees(alice), '1111');
  for (const [method, address] of [['PUT', '/api/v5/show-says'], ['PUT', '/api/v5/edits'], ['POST', '/api/v5/dances'], ['POST', '/api/v5/show-asks'], ['POST', '/api/v5/fan-seats'], ['PUT', '/api/v5/stars']]) assert.equal((await app.call(null, method, address, {})).status, 401, '손님은 쓰지 못한다 ' + address);

  // 차단은 어느 쪽이 해도 서로 안 보이고, 다른 회원에게는 그대로다
  for (const [from, to] of [[alice, bob], [bob, alice]]) {
    const pair = { productId, blockerSubjectId: from, blockedSubjectId: to }; await app.communityRepo.blockOwner(pair);
    assert.deepEqual([await sees(alice), await sees(carol)], ['0000', '1111'], '차단'); await app.communityRepo.unblockOwner(pair);
  }
  assert.equal(await sees(alice), '1111', '차단을 풀면 다시 보인다');
  // 그만 보기: 사람과 글 하나. 그 회원에게만 안 보이고, 연결을 새로 맺어도 남는다
  await app.community.setViewerHide(alice, 'owner', bob.slice(0, 12)); app = await open(); assert.deepEqual([await sees(alice), await sees(carol)], ['0000', '1111'], '이 사람 그만 보기');
  await app.community.removeViewerHide(alice, 'owner', bob.slice(0, 12)); assert.equal(await sees(alice), '1111');
  for (const id of [ids.say, ids.edit, ids.dance, ids.seat]) await app.community.setViewerHide(alice, 'comment', id);
  assert.deepEqual([await sees(alice), await sees(carol)], ['0000', '1111'], '이 글 그만 보기'); for (const id of [ids.say, ids.edit, ids.dance, ids.seat]) await app.community.removeViewerHide(alice, 'comment', id);

  // 신고하면 신고한 사람에게 먼저 안 보이고, 운영에서 가리면 모두에게 안 보이며, 되살리면 돌아온다
  const roads = { say: 'show-says', edit: 'casts', dance: 'dances', seat: 'fan-seats' }, reports = [];
  for (const [kind, road] of Object.entries(roads)) reports.push((await ok(alice, 'POST', '/api/v5/' + road + '/' + ids[kind] + '/reports', { why: 'rude' })).id);
  assert.deepEqual([await sees(alice), await sees(carol)], ['0000', '1111'], '신고한 사람에게만');
  for (const id of reports) assert.equal((await app.community.moderate({ subjectId: ops }, id, { status: 'resolved', visibility: 'hidden' })).hidden, true);
  app = await open(); assert.equal(await sees(carol), '0000', '운영에서 가림');
  for (const id of reports) await app.community.moderate({ subjectId: ops }, id, { status: 'resolved', visibility: 'visible' });
  assert.deepEqual([await sees(alice), await sees(carol)], ['0000', '1111'], '되살려도 신고한 사람에게는 안 보인다');

  if (!leave) return;
  await ok(carol, 'PUT', '/api/v5/next-votes', { what: 'nx1', on: true }); await leave(bob); app = await open();
  assert.deepEqual([await mine(bob), await sees(carol)], [none, '0000'], '탈퇴하면 모두 없어진다'); assert.equal((await app.call(alice, 'GET', '/api/v5/next-votes?what=nx1')).votes.nx1, 1, '남은 회원의 표만 센다');
}

test('#3376 새 길 여섯의 흐름(메모리): 저장 · 다시 읽기 · 차단 · 그만 보기 · 신고와 가림', async () => {
  const [{ createMemoryCommunityRepo }, says, edits, dances, asks, seats, picks] = await Promise.all(['community', 'v5-show-says', 'v5-edits', 'v5-dances', 'v5-show-asks', 'v5-fan-seats', 'v5-picks'].map(name => import('../server/testing/memory-' + name + '-repo.js')));
  const kept = { communityRepo: createMemoryCommunityRepo(), visibleRepo: null, says: says.createMemoryV5ShowSaysRepo(), edits: edits.createMemoryV5EditsRepo(), dances: dances.createMemoryV5DancesRepo(), asks: asks.createMemoryV5ShowAsksRepo(), seats: seats.createMemoryV5FanSeatsRepo(), picks: picks.createMemoryV5PicksRepo() };
  await walk({ repos: async () => kept, productId: 'lt-roads-memory', names: ['alice-roads', 'bob-roads', 'carol-roads'], ops: 'ops' });
});

test('PostgreSQL: 새 길 여섯을 주소로 — 저장 · 새 연결로 다시 읽기 · 차단 · 그만 보기 · 신고와 가림 · 탈퇴', { skip }, async () => {
  const { assertIsolatedTestDatabase } = await import('../server/testing/isolated-test-database.js'); assertIsolatedTestDatabase(DATABASE_URL);
  const { readFile } = await import('node:fs/promises'), db = name => import('../server/db/' + name + '-postgres.js'), { applySchema, createPool } = await import('../server/db/postgres.js');
  const [community, moments, account, gateRepo, says, edits, dances, asks, seats, picks] = await Promise.all(['community', 'moment-community', 'account', 'v5-member-gate', 'v5-show-says', 'v5-edits', 'v5-dances', 'v5-show-asks', 'v5-fan-seats', 'v5-picks'].map(db));
  const { subjectHash } = await import('../server/account-service.js');
  const pool = await createPool(DATABASE_URL, { max: 4 }), pools = [pool], tag = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), productId = 'lt-roads-' + tag, names = ['al', 'bo', 'ca'].map(name => name + tag);
  try {
    await applySchema(pool);
    for (const name of ['v5-show-says', 'v5-edits-dances', 'v5-small']) await runSql(pool, await readFile(new URL('../server/db/migrations/' + name + '-261228.sql', import.meta.url), 'utf8'));
    for (const subjectId of names) await pool.query("INSERT INTO lovetree_workspaces(product_id,subject_id,doc) VALUES($1,$2,'{\"version\":1,\"trees\":[]}'::jsonb)", [productId, subjectId]);
    const repos = async () => { const p = await createPool(DATABASE_URL, { max: 3 }); pools.push(p); return { communityRepo: moments.createMomentCommunityRepo(community.createCommunityRepo(p), p), visibleRepo: gateRepo.createV5MemberGateRepo(p), says: says.createV5ShowSaysRepo(p), edits: edits.createV5EditsRepo(p), dances: dances.createV5DancesRepo(p), asks: asks.createV5ShowAsksRepo(p), seats: seats.createV5FanSeatsRepo(p), picks: picks.createV5PicksRepo(p) }; };
    await walk({ repos, productId, names, ops: 'ops', leave: subjectId => account.createAccountRepo(pool).deleteAll({ productId, subjectId, subjectHash: subjectHash(subjectId) }) });
  } finally {
    for (const table of ['lovetree_community_moderation_audit', 'lovetree_community_reports', 'lovetree_community_blocks', 'lovetree_viewer_hides', 'lovetree_workspaces', 'lovetree_account_deletions']) await pool.query('DELETE FROM ' + table + ' WHERE product_id=$1', [productId]).catch(() => {});
    for (const p of pools) await p.end().catch(() => {});
  }
});
