// #3213 취향 닮은 러비 찾기의 길(/api/v5/kin): 로그인 · 참여 동의 · 저장되지 않는 응답 · 횟수. 빠져야 할 사람은 v5-kin-3213-postgres 시험이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { stoppedAt } from '../server/v5-kin-service.js';
import { ALLOWED_PATHS } from '../functions/_lib/proxy.js';

const ROOT = new URL('../public', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c', 'subject-d': 'tester_d', 'subject-e': 'tester_e', 'subject-f': 'tester_f' };
const moment = (id, video, at) => ({ id, url: 'https://www.youtube.com/watch?v=' + video, title: '영상', startSeconds: at, endSeconds: at + 8, note: '한마디', emotion: '설렘', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: null });
const V = ['dQw4w9WgXcQ', 'abcdef12345', 'zyxwv987654'];

test('#3213 닮은 러비: 켠 사람끼리만 넷까지, 끄거나 나만 보기로 돌리면 바로 빠지고, 응답은 저장되지 않으며 정한 칸만 있다', async (t) => {
  const server = await startV5Server({ root: ROOT, handles: HANDLES }); t.after(() => server.close());
  const as = (subject, path = '/api/v5/kin', init = {}) => fetch(server.origin + path, { ...init, headers: { cookie: 'lt5test=' + subject, origin: server.origin, 'content-type': 'application/json', ...(init.headers || {}) } });
  const set = (subject, body) => as(subject, '/api/v5/match-prefs', { method: 'PUT', body: JSON.stringify(body) });
  const kin = async (subject) => (await as(subject)).json();
  const plant = async (subject, stops) => {
    const treeId = 'tree-' + subject;
    const tree = { id: treeId, subject: '나', title: '트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments: stops.map(([v, at], i) => ({ ...moment(subject + '-m' + i, V[v], at), parentId: i ? subject + '-m0' : null })) };
    const res = await as(subject, '/api/workspace', { method: 'PATCH', body: JSON.stringify({ expectedRevision: 0, clientKey: 'seed-' + subject, expectedSubject: subject, trees: { upsert: [tree], remove: [] } }) });
    assert.equal(res.status, 200, await res.text()); await server.publish({ subjectId: subject, treeId, shareId: 'share' + subject.replace(/\W/g, '').padEnd(20, 'x') }); return treeId;
  };
  for (const [subject, stops] of [['subject-a', [[0, 10], [1, 20], [2, 30]]], ['subject-b', [[0, 11], [1, 20], [2, 30]]], ['subject-c', [[0, 13], [1, 21], [2, 99]]], ['subject-d', [[0, 7], [1, 99], [2, 99]]], ['subject-e', [[0, 10], [1, 99], [2, 99]]], ['subject-f', [[0, 9], [1, 99], [2, 99]]]]) await plant(subject, stops);
  assert.deepEqual([...ALLOWED_PATHS.get('/api/v5/kin')], ['GET'], '앞단은 읽기만 넘긴다');
  assert.equal((await fetch(server.origin + '/api/v5/kin')).status, 401, '손님');
  assert.equal((await as('subject-a', '/api/v5/kin', { method: 'POST', body: '{}' })).status, 405);
  assert.deepEqual(await kin('subject-a'), { on: false, trees: 0, people: [] }, '처음은 꺼짐');
  for (const subject of Object.keys(HANDLES).slice(1)) await set(subject, { matchOn: true, treeIds: ['tree-' + subject] });
  assert.deepEqual(await kin('subject-a'), { on: false, trees: 0, people: [] }, '내가 켜지 않으면 볼 수 없다');
  assert.equal((await kin('subject-b')).people.some((p) => p.handle === 'tester_a'), false, '켜지 않은 사람은 남에게도 보이지 않는다');
  await set('subject-a', { matchOn: true, treeIds: ['tree-subject-a'] });
  const res = await as('subject-a'), got = await res.json();
  assert.match(res.headers.get('cache-control'), /no-store/);
  assert.deepEqual(got.people.map((p) => [p.handle, p.count]), [['tester_b', 3], ['tester_c', 2], ['tester_d', 1], ['tester_e', 1]], '겹친 수가 많은 차례로 넷까지');
  assert.deepEqual(Object.keys(got), ['on', 'trees', 'people']);
  assert.doesNotMatch(JSON.stringify(got), /subject-|한마디|설렘|tree-/, '내부 번호 · 한마디 · 느낌이 없다');
  // 고른 캐릭터는 별명 곁에만 나가고, 고르지 않은 러비는 칸이 없다. 나머지는 전과 같다.
  assert.equal(JSON.stringify(got).includes('characterId'), false, '아무도 고르지 않았으면 칸이 없다');
  for (const [subject, characterId] of [['subject-b', 'heart'], ['subject-d', 'rewind'], ['subject-f', 'wave']]) assert.equal((await as(subject, '/api/v5/character', { method: 'PUT', body: JSON.stringify({ characterId }) })).status, 200);
  const faced = await kin('subject-a');
  assert.deepEqual(faced.people.map((p) => [p.handle, p.characterId]), [['tester_b', 'heart'], ['tester_c', undefined], ['tester_d', 'rewind'], ['tester_e', undefined]]);
  assert.deepEqual(faced.people.map((p) => 'characterId' in p), [true, false, true, false]);
  assert.deepEqual(faced.people.map(({ characterId, ...rest }) => rest), got.people);
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-b', treeId: 'tree-subject-b', visibility: 'private' });
  await set('subject-c', { matchOn: false });
  assert.deepEqual((await kin('subject-a')).people.map((p) => p.handle), ['tester_d', 'tester_e', 'tester_f'], '나만 보기와 참여 끄기가 바로 듣는다');
  let last; for (let i = 0; i < 13; i += 1) last = await as('subject-f');
  assert.equal(last.status, 429, '한꺼번에 여러 번은 막는다'); assert.match(last.headers.get('cache-control'), /no-store/);
});

test('#3213 멈춘 초: 5 에서 정한 초가 기록과 맞으면 그것을, 아니면 구간의 처음을 쓰고, 영상 전체와 빼 둔 순간은 멈춘 곳이 아니다', () => {
  const m = { startSeconds: 10, endSeconds: 20 };
  assert.equal(stoppedAt(m, null), 10);
  assert.equal(stoppedAt(m, { start: 10.4, hit: 13.2, end: 19.6 }), 13.2);
  assert.equal(stoppedAt(m, { start: 10.4, hit: 25, end: 19.6 }), 10.4);
  assert.equal(stoppedAt(m, { start: 40, hit: 44, end: 50 }), 10, '기록이 바뀌었으면 기록을 따른다');
  assert.equal(stoppedAt(m, { out: true }), null);
  assert.equal(stoppedAt({ startSeconds: null, endSeconds: null }, { whole: true, start: 0, hit: 0, end: 0 }), null);
  assert.equal(stoppedAt({ startSeconds: null, endSeconds: 8 }, null), 0);
});
