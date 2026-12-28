// #3376 추천 트리의 즐겨찾기 열쇠: 목록의 번호가 아니라 자료에 적힌 이름표에서 나온다. 차례가 바뀌어도 같은 트리를 가리킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

globalThis.window ??= globalThis;
const { crewKey, siteKey } = await import('../public/v51/shelf-star.js');
const DATA = JSON.parse(readFileSync(new URL('../public/v51/crew/trees.json', import.meta.url), 'utf8')), SERVER = /^[A-Za-z0-9_-]{1,64}$/;
const REST = JSON.parse(readFileSync(new URL('../public/v51/crew/rest.json', import.meta.url), 'utf8'));

test('추천 트리의 열쇠: 서로 다르고, 서버가 받는 글자와 길이이며, 두 묶음이 겹치지 않는다', () => {
  const ids = REST.trees.filter(Boolean).map((r) => r[0]), keys = ids.map(crewKey);
  assert.ok(ids.length > 100); assert.equal(new Set(keys).size, new Set(ids).size); assert.equal(new Set(ids).size, ids.length, '자료의 이름표가 겹치지 않는다');
  assert.deepEqual(keys.filter((k) => !SERVER.test(k)), []);
  assert.notEqual(crewKey('a'), siteKey({ boardId: 'a' })); assert.notEqual(crewKey('a.b'), crewKey('a_b')); assert.notEqual(crewKey('가'), crewKey('나')); assert.match(siteKey({ boardId: '가 나/1' }), SERVER);
  const bare = (k) => siteKey({ moments: [{ momentKey: k }] }); assert.notEqual(bare('s-cortis000'), bare('s-deny00000'), '이름표가 없는 트리도 서로 다르다');
});

test('추천 트리의 열쇠: 목록의 차례가 바뀌어 번호가 달라져도 같은 트리의 열쇠는 그대로다', async () => {
  const real = globalThis.fetch, read = async (trees, tag) => {
    globalThis.fetch = async (u) => ({ ok: true, json: async () => (u.endsWith('/rest.json') ? { trees: trees.map((i) => REST.trees[i]) } : { ...DATA, trees: trees.map((i) => DATA.trees[i]) }) });
    try { return await (await import('../public/v51/crew51.js?' + tag)).load(); } finally { globalThis.fetch = real; }
  };
  const some = DATA.trees.flatMap((t, i) => (t ? [i] : [])).slice(0, 80), a = await read(some, 'a'), b = await read([...some].reverse(), 'b'), of = (list, k) => new Map(list.map((t) => [t.moments.map((m) => m.momentKey).join() + t.name, t[k]]));
  assert.equal(a.length, 80); assert.deepEqual(Object.fromEntries(of(b, 'starKey')), Object.fromEntries(of(a, 'starKey')));
  assert.notDeepEqual(Object.fromEntries(of(b, 'key')), Object.fromEntries(of(a, 'key')), '번호는 자리라서 바뀐다');
});

test('친구들의 트리: 찾는 글만 받고 채운 순간은 모두 읽은 것과 같고, 묶음 파일은 나머지와 같다', async () => {
  const real = globalThis.fetch, file = (n) => readFileSync(new URL('../public/v51/crew/' + n, import.meta.url), 'utf8'), asked = [];
  globalThis.fetch = async (u) => { asked.push(u.split('/').at(-1)); return { ok: true, json: async () => JSON.parse(file(u.split('/').at(-1))) }; };
  try {
    const search = await import('../public/v51/crew51.js?lines'), lines = await search.lines(), picked = lines.filter((_, i) => i % 97 === 0);
    assert.deepEqual(asked, ['trees.json'], '찾을 때는 찾는 글만 받는다');
    const got = await search.fill(picked); assert.ok(asked.slice(1).every((n) => /^rest-\d\d\.json$/.test(n)), '채울 때는 묶음만 받는다');
    const all = await (await import('../public/v51/crew51.js?all')).load(), flat = all.flatMap((t) => t.moments.map((m) => ({ m, t })));
    assert.deepEqual(lines.map((r) => [r.t.name, r.m.videoTitle, r.m.memo, r.m.note]), flat.map((r) => [r.t.name, r.m.videoTitle, r.m.memo, r.m.note]));
    assert.deepEqual(got, flat.filter((_, i) => i % 97 === 0));
    const parts = Array.from({ length: Math.ceil(REST.trees.length / 32) }, (_, i) => JSON.parse(file('rest-' + String(i).padStart(2, '0') + '.json')));
    assert.deepEqual(parts.flat(), REST.trees); assert.equal(REST.trees.length, DATA.trees.length);
  } finally { globalThis.fetch = real; }
});
