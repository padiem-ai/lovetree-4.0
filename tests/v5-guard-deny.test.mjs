import { createDeletedAccountGuard } from '../server/account-guard.js';
import { createV5StoryBookHandler, createV5StoryBookService } from '../server/v5-story-book-service.js';
import { createV5TreeExtrasHandler } from '../server/v5-tree-extras-service.js';
import { createV5PlayHandler } from '../server/v5-play-service.js';
import { createV5DiscoveryHandler } from '../server/v5-discovery-service.js';
import { createV5CupHandler } from '../server/v5-cup-service.js';
import { createV5ConsentHandler } from '../server/v5-consent-service.js';
import { createV5CharacterHandler, createV5CharacterService } from '../server/v5-character-service.js';
import { createShareFlowHandler } from '../server/share-flow-service.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { ROOT, startV5Server } from './helpers/v5-server-2840.mjs';

const marker = '별빛안쪽714';
const owner = 'subject-a';
const other = 'subject-b';
const productId = 'lovetree';
const treeId = 'private-tree-01';
const workspace = '/api/workspace';
const stories = '/api/v5/story-books';
const extras = '/api/v5/tree-extras';
const plays = '/api/v5/plays';
const discoveries = '/api/v5/discoveries';
const cups = '/api/v5/cups';
const country = '/api/v5/country-consent';
const prefs = '/api/v5/match-prefs';
const character = '/api/v5/character';

async function client(origin, subject) {
  const headers = { origin, 'content-type': 'application/json' };
  if (subject) {
    const login = await fetch(origin + '/auth/login?next=%2Fv5%2F&as=' + subject, { redirect: 'manual' });
    headers.cookie = login.headers.getSetCookie().map(line => line.split(';')[0]).join('; ');
    assert.ok(headers.cookie);
  }
  return async (path, method = 'GET', body) => {
    const response = await fetch(origin + path, { headers, method, body: JSON.stringify(body), redirect: 'error' });
    return { status: response.status, body: await response.json() };
  };
}

async function seed(a) {
  const save = async (path, method, body, status = 200) => {
    const out = await a(path, method, body);
    assert.equal(out.status, status, `준비 ${path} ${out.status} ${out.body.error?.code || ''}`);
    return out.body;
  };
  const createdAt = '2026-12-20T00:00:00.000Z';
  const moments = ['firstscene1', 'nextscene22'].map((id, i) => ({
    id, url: 'https://www.youtube.com/watch?v=' + id, startSeconds: 3, endSeconds: 9,
    title: marker, note: marker, emotion: '', date: '2026-12-20', relation: '', links: [], createdAt,
    parentId: i ? 'firstscene1' : null
  }));
  const tree = { id: treeId, subject: '나', title: marker, openView: 'book', coverMomentId: '',
    coverDesign: '', inbox: false, createdAt, updatedAt: createdAt, moments };
  await save(workspace, 'PATCH', { expectedRevision: 0, clientKey: 'guard-tree-01', expectedSubject: owner,
    trees: { upsert: [tree], remove: [] } });
  const story = { treeId, momentIds: [moments[0].id], memoIds: [] };
  const { book } = await save(stories, 'POST', story, 201);
  await save(extras, 'PUT', { treeId, extras: { skin: 'board', looks: { board: { words: [marker] } } } });
  const playBody = { game: 'laugh', clientKey: 'guard-play-01', version: 1, mode: 'solo', result: marker };
  const { play } = await save(plays, 'POST', playBody, 201);
  const entry = { source: 'link', videoId: moments[0].id, title: marker };
  const { discovery } = await save(discoveries, 'POST', entry, 201);
  const candidates = [1, 2, 3, 4].map(n => ({ kind: 'link', videoId: 'roundscene' + n, label: '후보 ' + n, start: n, end: n + 5 }));
  const { cup } = await save(cups, 'POST', { title: marker, candidates, field: 'all' }, 201);
  for (const record of [play, discovery, cup]) assert.equal(record.visibility, 'private');
  await save(country, 'PUT', { on: true });
  await save(prefs, 'PUT', { matchOn: true, treeIds: [] });
  await save(character, 'PUT', { characterId: 'heart' });
  return { story, book: stories + '/' + book.bookId, playId: play.playId, entry, candidates,
    item: discoveries + '/' + discovery.discoveryId, round: cups + '/' + cup.cupId };
}

function cases({ story, book, playId, entry, candidates, item, round }) {
  const board = extras + '?treeId=' + treeId;
  const change = { visibility: 'public' };
  const edit = { title: '바꾼 제목' };
  const report = { reason: '시험 신고' };
  // 요청 방식, 주소, 보낼 값, 주인이 다시 읽을 주소, 다른 회원, 손님, 차단 양쪽.
  // 본인 전용 목록은 요청자가 자기 것만 받으며, 가져오기는 남의 트리를 제외한다.
  return [
    ['GET', stories, null, stories, 200, 401, 200],
    ['POST', stories, story, stories, null, 401],
    ['GET', book, null, book, null, null, 404],
    ['DELETE', book, null, book, 403, 401, 403],
    ['POST', book + '/reports', report, book, null, 401, 404],
    ['GET', board, null, board, 403, 401, 403],
    ['PUT', extras, { treeId, extras: { skin: 'mind' } }, board, 403, 401, 403],
    ['POST', extras + '/import', { trees: { [treeId]: { skin: 'mind' } } }, board, 200, 401, 200],
    ['GET', plays, null, plays, 200, 401, 200],
    ['POST', plays, { game: 'laugh', clientKey: 'guest-round-01', version: 1, mode: 'solo', result: '다른 판' }, plays, null, 401],
    ['PATCH', plays, { playId, ...change }, plays, 403, 401, 403],
    ['POST', discoveries, { ...entry, ...edit }, item, null, 401],
    ['GET', item, null, item, 404, 404, 404],
    ['PUT', item, edit, item, 403, 401, 403],
    ['PATCH', item, change, item, 403, 401, 403],
    ['DELETE', item, null, item, 403, 401, 403],
    ['POST', item + '/reactions', { kind: 'fell', on: true }, item, 404, 401, 404],
    ['POST', cups, { ...edit, candidates, field: 'all' }, round, null, 401],
    ['GET', round, null, round, 404, 404, 404],
    ['PUT', round, edit, round, 403, 401, 403],
    ['PATCH', round, change, round, 403, 401, 403],
    ['DELETE', round, null, round, 403, 401, 403],
    ['POST', round + '/plays', { winner: 'c1', path: ['c1'] }, round, 404, 401, 404],
    ['GET', country, null, workspace, 200, 401, 200],
    ['PUT', country, { on: false }, workspace, 200, 401, 200],
    ['GET', prefs, null, workspace, 200, 401, 200],
    ['PUT', prefs, { matchOn: false, treeIds: [] }, workspace, 200, 401, 200],
    ['GET', character, null, workspace, 200, 401, 200],
    ['PUT', character, { characterId: 'wave' }, workspace, 200, 401, 200],
    ['GET', discoveries, null, item, 200, 200, 200],
    ['GET', cups, null, round, 200, 200, 200]
  ];
}

async function read(a, path) {
  const result = await a(path);
  assert.equal(result.status, 200, '주인 재조회 ' + path.split('?')[0]);
  return result.body;
}

async function verify(t, a, actor, role, row, status) {
  const [method, path, body, source] = row;
  const before = await read(a, source);
  assert.ok(JSON.stringify(before).includes(marker), '표시 글 준비 ' + source.split('?')[0]);
  const personal = [country, prefs, character].includes(path);
  const selection = personal ? await read(a, path) : null;
  const out = await actor(path, method, body ?? undefined);
  assert.equal(JSON.stringify(out.body).includes(marker), false, '표시 글 제외');
  assert.deepEqual(await read(a, source), before, '원본 보존');
  assert.equal(out.status, status, `${role} ${method} ${path} ${out.status} ${out.body.error?.code || ''}`);
  if (personal) {
    assert.deepEqual(await read(a, path), selection);
    if (status === 200) assert.notDeepEqual(out.body, selection);
  }
  if (path === extras + '/import' && status === 200) assert.deepEqual(out.body.ignored, [treeId]);
  if (path === stories && status === 200) assert.deepEqual(out.body.books, []);
  const route = path.split('?')[0].replace(/\/(story-books|discoveries|cups|shares|trees)\/[^/]+/, '/$1/:id');
  t.diagnostic(`${role} ${method} ${route} ${status}`);
}

test('#3135 비공개 자료의 응답과 원본을 회원별로 확인한다', async t => {
  // 관계마다 새 저장소와 횟수 제한기를 쓴다. 앞 관계의 요청이 다음 관계의 한도를 쓰지 않는다.
  for (const [role, subject, column, blocker, blocked] of [
    ['다른회원', other, 4], ['손님', null, 5], ['막힌회원', other, 6, owner, other], ['막은회원', other, 6, other, owner]
  ]) {
    const server = await startV5Server({ root: ROOT + 'public', realFeed: true });
    try {
      const a = await client(server.origin, owner);
      const actor = await client(server.origin, subject);
      const data = await seed(a);
      if (blocker) await server.communityRepo.blockOwner({ productId, blockerSubjectId: blocker, blockedSubjectId: blocked });
      for (const row of cases(data)) {
        if (row[column]) await verify(t, a, actor, role, row, row[column]);
      }
    } finally {
      await server.close();
    }
  }
});
// 시험 서버 기본 로그인에는 계정 검사가 없어서 같은 저장소의 실제 처리기에 계정 검사를 연결한다.
function guarded(server, pending) {
  const authenticate = createDeletedAccountGuard({
    authenticate: async () => ({ subjectId: other, productId }), productId,
    account: { isDeleted: async () => false, pendingDeletion: async () => pending ? { pending: true } : null },
    sanctions: server.communityRepo
  });
  const options = { authenticate, productId, allowedOrigins: origin => origin === server.origin };
  const storyService = createV5StoryBookService({ productId, repo: server.storyRepo, workspaceRepo: server.repo,
    extrasRepo: server.extrasRepo, communityRepo: server.communityRepo });
  const avatar = createV5CharacterService({ productId, handleRepo: server.handleRepo, communityRepo: server.communityRepo });
  const handlers = new Map([
    [stories, createV5StoryBookHandler({ ...options, service: storyService })],
    [extras, createV5TreeExtrasHandler({ ...options, service: server.extrasService })],
    [plays, createV5PlayHandler({ ...options, service: server.playService })],
    [discoveries, createV5DiscoveryHandler({ ...options, service: server.discoveryService })],
    [cups, createV5CupHandler({ ...options, service: server.cupService })],
    [country, createV5ConsentHandler({ ...options, service: server.consentService })],
    [prefs, createV5ConsentHandler({ ...options, service: server.consentService })],
    [character, createV5CharacterHandler({ ...options, service: avatar })]
  ]);
  return async (url, method, body) => {
    const { pathname: path, searchParams: query } = new URL(url, server.origin);
    const handle = handlers.get(path.split('/').slice(0, 4).join('/'));
    const out = await handle({ method, path, query, body: JSON.stringify(body) || '',
      headers: { origin: server.origin, 'content-type': 'application/json' } });
    assert.equal(out.body.error?.code, pending ? 'account_delete_pending' : 'member_write_restricted', method + ' ' + path);
    return out;
  };
}

test('#3135 정지 중 쓰기와 탈퇴 대기 중 본인 전용 요청을 구별한다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await client(server.origin, owner);
  const rows = cases(await seed(a));
  const sanction = { productId, subjectId: other, reason: '시험', actorSubjectId: 'admin', at: new Date().toISOString() };
  await server.communityRepo.applySanction({ ...sanction, kind: 'suspend', endsAt: new Date(Date.now() + 86400000).toISOString() });
  const suspended = guarded(server, false);
  for (const row of rows) {
    if (row[0] !== 'GET') await verify(t, a, suspended, '정지', row, 403);
  }
  await server.communityRepo.applySanction({ ...sanction, kind: 'lift', endsAt: null });
  const pending = guarded(server, true);
  for (const row of rows) {
    if (row[5] === 401) await verify(t, a, pending, '탈퇴대기', row, 403);
  }
});

test('#3135 운영 집계는 일반 회원이나 손님에게 열리지 않는다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await client(server.origin, owner);
  await seed(a);
  for (const [role, subjectId, status] of [['다른회원', other, 403], ['손님', null, 401]]) {
    const handle = createShareFlowHandler({ productId, admin: server.admin,
      authenticate: async () => subjectId ? { productId, subjectId } : null,
      service: { overview: async () => assert.fail('집계에 접근하지 않는다') } });
    const actor = (path, method) => handle({ method, path, query: new URLSearchParams(), headers: {}, body: '' });
    await verify(t, a, actor, role, ['GET', '/api/admin/share-flow', null, workspace], status);
  }
});

test('#3135 공개를 되돌린 자료와 취소한 주소를 다시 확인한다', async t => {
  const server = await startV5Server({ root: ROOT + 'public', realFeed: true });
  t.after(() => server.close());
  const a = await client(server.origin, owner);
  const b = await client(server.origin, other);
  const guest = await client(server.origin);
  const { item, round } = await seed(a);
  for (const path of [item, round]) {
    assert.equal((await a(path, 'PUT', { visibility: 'link' })).status, 200);
    assert.ok(JSON.stringify(await read(b, path)).includes(marker));
    assert.equal((await a(path, 'PUT', { visibility: 'private' })).status, 200);
    await verify(t, a, b, '되돌림', ['GET', path, null, path], 404);
  }
  const { shareId } = await server.publish({ treeId, discoverable: true });
  const link = '/api/shares/' + shareId;
  const visibility = '/api/trees/' + treeId + '/visibility';
  const discover = '/api/trees/' + treeId + '/discover';
  const state = '/api/v5/share-state';
  const card = state + '?shareId=' + shareId;
  const publicLink = '/api/public/shares/' + shareId;
  const design = { shareId, state: { form: 'heart', n: 30, days: 12 } };
  assert.equal((await a(state, 'PUT', design)).status, 200);
  assert.equal((await b(card)).status, 200);
  assert.equal((await b(publicLink)).status, 200);
  assert.equal((await a(visibility, 'PUT', { visibility: 'private' })).status, 200);
  await verify(t, a, b, '되돌림', ['GET', card, null, workspace], 403);
  const rows = [
    ['PUT', state, { shareId, state: { form: 'star', n: 100, days: 20 } }, workspace, 403],
    ['DELETE', link, null, workspace, 403],
    ['PUT', link + '/discovery', null, workspace, 403],
    ['DELETE', link + '/discovery', null, workspace, 403],
    ['PUT', visibility, { visibility: 'public' }, workspace, 404],
    ['PUT', discover, { discover: true }, workspace, 404]
  ];
  const snapshot = async () => [await read(a, visibility), await read(a, discover), await read(a, '/api/shares'),
    await server.shareStateRepo.get({ productId, shareId })];
  const forward = { productId, blockerSubjectId: owner, blockedSubjectId: other };
  const reverse = { productId, blockerSubjectId: other, blockedSubjectId: owner };
  for (const [role, actor, block] of [['다른회원', b], ['손님', guest], ['막힌회원', b, forward], ['막은회원', b, reverse]]) {
    if (block) await server.communityRepo.blockOwner(block);
    for (const row of rows) {
      const before = await snapshot();
      await verify(t, a, actor, role, row, actor === guest ? 401 : row[4]);
      assert.deepEqual(await snapshot(), before);
    }
    if (block) await server.communityRepo.unblockOwner(block);
  }
  for (const [method, url, payload] of [
    ['GET', '/api/public/moments'], ['POST', '/api/public/moment-search', { words: ['별빛안쪽'] }],
    ['GET', '/api/community/ranks?kind=trees&span=today'], ['GET', '/api/community/sitemap-shares']
  ]) {
    const before = await read(a, workspace);
    assert.ok(JSON.stringify(before).includes(marker));
    const out = await b(url, method, payload);
    assert.equal(out.status, 200, url + ' ' + out.status);
    assert.equal(JSON.stringify(out.body).includes(marker), false);
    assert.equal(JSON.stringify(out.body).includes(shareId), false);
    assert.deepEqual(await read(a, workspace), before);
    t.diagnostic('목록 ' + method + ' ' + url + ' 200');
  }
  // 일반 주소 자체는 취소한 뒤에 닫힌다.
  assert.equal((await a(link, 'DELETE')).status, 200);
  for (const actor of [b, guest]) {
    await verify(t, a, actor, '취소', ['GET', publicLink, null, workspace], 410);
    await verify(t, a, actor, '취소', ['GET', card, null, workspace], 410);
  }
});

test('#3135 차단 방향과 반복에 관계없이 놀이 횟수는 유지되고 참가 요청은 거절된다', async t => {
  const server = await startV5Server({ root: ROOT + 'public' });
  t.after(() => server.close());
  const a = await client(server.origin, owner);
  const b = await client(server.origin, other);
  const guest = await client(server.origin);
  await seed(a);
  const counts = '/api/v5/play-counts';
  const rooms = '/api/v5/rooms';
  for (const who of [a, b]) assert.equal((await who(counts, 'POST', { game: 'cup' })).status, 201);
  const totals = await read(b, counts);
  assert.equal(totals.games.find(game => game.game === 'cup').total, 2);
  const room = await a(rooms, 'POST', { game: 'talk' });
  assert.equal(room.status, 200);
  const join = { key: room.body.room.key };
  const peek = rooms + '?key=' + join.key;
  assert.deepEqual(await read(guest, peek), { room: { state: 'open' } });
  await verify(t, a, guest, '손님', ['POST', rooms, join, workspace], 401);
  await verify(t, a, guest, '손님', ['POST', counts, { game: 'duo' }, workspace], 401);
  assert.deepEqual(await read(b, counts), totals);
  const forward = { productId, blockerSubjectId: owner, blockedSubjectId: other };
  const reverse = { productId, blockerSubjectId: other, blockedSubjectId: owner };
  const repo = server.communityRepo;
  for (const [role, block] of [['막힌회원', forward], ['막은회원', reverse]]) {
    await repo.blockOwner(block);
    await repo.blockOwner(block);
    if (block === reverse) await repo.unblockOwner(forward);
    assert.equal(await repo.isBlocked(block), true);
    await verify(t, a, b, role, ['POST', rooms, join, workspace], 403);
    assert.deepEqual(await read(guest, peek), { room: { state: 'open' } });
    await verify(t, a, b, role, ['GET', counts, null, workspace], 200);
    assert.deepEqual(await read(b, counts), totals);
  }
  await repo.unblockOwner(reverse);
  assert.equal((await b(rooms, 'POST', join)).status, 200);
});
