// #3213 기록 창의 '러비들 사이에서 나는': 공개한 순간만 세는 길(/api/community/person-fans)과 사람을 알아보는 규칙.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startV5Server } from './helpers/v5-server-2840.mjs';
import { createPersonFans } from '../server/person-fans.js';
import { personTest } from '../server/person-names.js';
import { build, OUT } from '../tools/person-names.mjs';

const ROOT = new URL('../public', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'), DAY = 864e5, NOW = Date.now();

test('#3213 사람을 알아보는 규칙은 화면의 이름 책과 같은 벌이다(다르면 node tools/person-names.mjs)', () => {
  assert.equal(readFileSync(new URL('../' + OUT, import.meta.url), 'utf8').replace(/\r\n/g, '\n') === build(), true, '이름 책이 바뀌었다. node tools/person-names.mjs 로 다시 만든다');
  for (const [id, text, want] of [['yeosang', '에이티즈 여상 직캠', true], ['yeosang', '수여상 시상식', false], ['san', 'ATEEZ SAN', true], ['san', 'San Francisco', false], ['u:에이티즈', 'ATEEZ WOOYOUNG FANCAM', true], ['iu', '아이유 라이브', true]]) assert.equal(personTest(id)(text), want, id + ' ' + text);
  for (const id of ['ian', 'u:우리 언니', '', null, '__proto__']) assert.equal(personTest(id), null, String(id));
});

test('#3213 센 것은 트리에 묶어 두어 다시 세지 않고, 같은 자리는 한 번만 세며, 서른 개가 모인 날을 안다', () => {
  let asked = 0; const is = (s) => { asked += 1; return /여상/.test(s); }, m = (i, back, more = {}) => ({ videoId: 'v' + i, moment: { id: 'm' + i, title: '여상 ' + i, startSeconds: 1, createdAt: new Date(NOW - back * DAY).toISOString(), note: i % 2 ? '글' : '', ...more } });
  const entry = { moments: [...Array.from({ length: 31 }, (_, i) => m(i, 40 - i)), m(3, 1), m(90, 100, { title: '다른 사람' })] }, fans = createPersonFans(), list = [{ share: { shareId: 's' }, entry }], hearts = new Map([['s\0m1', 2], ['s\0m90', 9]]);
  assert.deepEqual(fans.sum(list, 'yeosang', is, hearts, NOW), { n: 31, days: 41, grow: 30, notes: 15, likes: 2 });
  assert.equal(asked, 33); fans.sum(list, 'yeosang', is, hearts, NOW); assert.equal(asked, 33, '바뀌지 않은 트리는 다시 세지 않는다');
  assert.equal(fans.sum([{ share: { shareId: 's' }, entry: null }], 'yeosang', is, hearts, NOW), null);
});

// 한 사람의 순간 n 개를 담은 트리를 심고, open 이면 공개한다. 두 시험이 함께 쓴다.
const planter = (server) => async (x, n, { open = true, title = '에이티즈 여상 직캠', memo = '' } = {}) => {
  const id = 'subject-' + x, treeId = 'tree-' + x + (open ? '' : '-shut'), had = (await server.workspace(id))?.revision || 0;
  const moments = Array.from({ length: n }, (_, i) => ({ id: x + (open ? 'o' : 's') + i, url: 'https://www.youtube.com/watch?v=' + ('v' + x + i).padEnd(11, 'a'), title, startSeconds: 1, endSeconds: 9, note: i ? '' : '한마디' + memo, emotion: '설렘', date: '2026-12-20', relation: '', links: [], createdAt: new Date(NOW - (n - i) * DAY).toISOString(), parentId: i ? x + (open ? 'o' : 's') + 0 : null }));
  const res = await fetch(server.origin + '/api/workspace', { method: 'PATCH', headers: { cookie: 'lt5test=' + id, origin: server.origin, 'content-type': 'application/json' }, body: JSON.stringify({ expectedRevision: had, clientKey: 'seed-' + treeId, expectedSubject: id, trees: { upsert: [{ id: treeId, subject: '나', title: '트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments }], remove: [] } }) });
  assert.equal(res.status, 200, await res.clone().text()); if (open) await server.publish({ subjectId: id, treeId, shareId: 'share' + treeId.replace(/\W/g, '').padEnd(20, 'x') });
};

test('#3213 러비들 사이에서 나는: 공개한 순간의 수만, 별명은 넷에만, 나만 보기 · 차단 · 제재는 빠지고 둘이 모이기 전에는 수가 없다', async (t) => {
  const ids = 'abcdefgh'.split(''), server = await startV5Server({ root: ROOT, handles: Object.fromEntries(ids.map((x) => ['subject-' + x, 'tester_' + x])) }); t.after(() => server.close());
  const ask = async (who, person = 'yeosang') => { const res = await fetch(server.origin + '/api/community/person-fans?person=' + encodeURIComponent(person), { headers: who ? { cookie: 'lt5test=subject-' + who } : {} }); return { status: res.status, cache: res.headers.get('cache-control'), body: await res.json() }; };
  const plant = planter(server);
  assert.equal((await ask('')).status, 401); assert.equal((await ask('a', 'u:우리 언니')).status, 404, '직접 적은 이름은 세지 않는다');
  assert.deepEqual((await ask('a')).body, { others: 0, rows: null, me: null, top: [] });
  await plant('a', 3); await plant('a', 9, { open: false }); await plant('b', 5); assert.deepEqual((await ask('a')).body, { others: 1, rows: null, me: null, top: [] }, '한 명뿐이면 그 사람의 수를 주지 않는다');
  await plant('b', 7, { open: false, memo: '비밀' }); await plant('c', 4); await plant('d', 2); await plant('e', 6); await plant('f', 8); await plant('g', 9, { title: '아이유 라이브' });
  const { cache, body } = await ask('a'); assert.match(cache, /no-store/);
  assert.deepEqual(body.rows.n, [8, 6, 5, 4, 2], '공개한 순간만 센다(나만 보기 일곱은 없다)'); assert.equal(body.others, 5);
  assert.deepEqual(body.top, [['tester_f', 8], ['tester_e', 6], ['tester_b', 5], ['tester_c', 4]].map(([handle, n]) => ({ handle, n })));
  assert.deepEqual([body.rows.days, body.rows.notes, body.rows.grow, body.me], [[9, 7, 6, 5, 3], [1, 1, 1, 1, 1], [], { likes: 0, fans: 0 }]);
  assert.doesNotMatch(JSON.stringify(body), /subject-|비밀|한마디|설렘|tree-|share/, '번호와 글이 없다');
  assert.deepEqual((await ask('f')).body.top.at(-1), { handle: 'tester_a', n: 3 }, '남에게는 내 공개한 순간만 보인다');
  await server.visibilityRepo.set({ productId: 'lovetree', subjectId: 'subject-f', treeId: 'tree-f', visibility: 'private' });
  await server.communityRepo.blockOwner({ productId: 'lovetree', blockerSubjectId: 'subject-e', blockedSubjectId: 'subject-a' });
  await server.communityRepo.applySanction({ productId: 'lovetree', subjectId: 'subject-d', kind: 'suspend_permanent', actorSubjectId: 'mod' });
  assert.deepEqual((await ask('a')).body.rows.n, [5, 4], '나만 보기 · 차단 · 제재는 다음 물음부터 바로 빠진다');
});

// #3135: 기록 창의 내 팔로워 수는 순위가 쓰는 전체 기간의 수다. 사람 화면 · 러비 목록과 같은 사람을 센다.
test('#3135 기록 창의 내 팔로워 수는 사람 화면 · 러비 목록의 수와 같다 — 공개 아이디가 없는 팔로워와 시험 계정은 세지 않는다', async (t) => {
  const server = await startV5Server({ root: ROOT, handles: Object.fromEntries('abct'.split('').map((x) => ['subject-' + x, 'tester_' + x])), roles: { 'subject-t': 'tester' } }); t.after(() => server.close());
  const get = async (who, path) => { const res = await fetch(server.origin + path, { headers: { cookie: 'lt5test=subject-' + who } }); assert.equal(res.status, 200, path); const text = await res.text(); assert.doesNotMatch(text, /subject-/, path + ': 내부 번호는 싣지 않는다'); return JSON.parse(text); };
  // a · b · c 가 같은 사람의 순간을 공개한다(둘이 넘게 모여야 수를 준다).
  const plant = planter(server); for (const x of ['a', 'b', 'c']) await plant(x, 2);
  // a 를 팔로우하는 사람: b · c, 그리고 세지 않을 둘 — 시험 계정 t 와 공개 아이디가 없는 g.
  for (const who of ['b', 'c', 't', 'g']) server.followRepo.seed({ productId: 'lovetree', followerSubjectId: 'subject-' + who, followeeSubjectId: 'subject-a' });
  const fans = (await get('a', '/api/community/person-fans?person=yeosang')).me.fans;
  const page = (await get('b', '/api/public/people/tester_a')).person.followerCount;
  const list = (await get('b', '/api/v5/lovees')).lovees.find((row) => row.handle === 'tester_a').followers;
  assert.deepEqual({ fans, page, list }, { fans: 2, page: 2, list: 2 });
});
