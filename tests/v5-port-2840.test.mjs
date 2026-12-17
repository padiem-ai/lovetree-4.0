// #2840 러브트리 5 (1 이식): /v5/ 주소가 배포에서 한 쪽으로 모이고, 쪽이 부르는 파일이 모두 있으며,
// /api/ 대신 답하는 샘플 층이 실행본 서버와 같은 약속(성공은 JSON, 실패는 Error(상태 번호))을 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';

const root = new URL('../public/', import.meta.url);
const PAGES = ['door', 'space', 'tree', 'new', 'result', 'room', 'mix', 'moments'];

test('배포 규칙: /v5/ 안의 화면 주소는 모두 /v5/ 한 쪽으로 다시 쓰고 검색에서 뺀다', async () => {
  const rules = (await readFile(new URL('_redirects', root), 'utf8')).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  for (const page of PAGES) {
    assert.ok(rules.some(([from, to, code]) => from === '/v5/' + page && to === '/v5/' && code === '200'), page + ' 다시 쓰기');
  }
  const headers = await readFile(new URL('_headers', root), 'utf8');
  assert.match(headers, /^\/v5\/\*\n\s+X-Robots-Tag: noindex$/m, '/v5/ 는 검색에 올리지 않는다');
  const routes = JSON.parse(await readFile(new URL('_routes.json', root), 'utf8'));
  assert.equal(routes.include.some((p) => p.startsWith('/v5')), false, '/v5/ 는 함수 없이 정적 파일로만 간다');
});

test('/v5/index.html 이 부르는 파일은 모두 public 안에 있다', async () => {
  const html = await readFile(new URL('v5/index.html', root), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/[^"#?]+)"/g)].map((m) => m[1]).filter((p) => p.includes('.'));
  assert.ok(refs.length >= 20, '쪽이 부르는 파일 수: ' + refs.length);
  for (const ref of refs) await access(new URL('.' + ref, root));
});

async function sampleApi() {
  const store = new Map();
  const context = vm.createContext({
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    crypto: globalThis.crypto, btoa: globalThis.btoa
  });
  vm.runInContext(await readFile(new URL('v5/sample-api.js', root), 'utf8') + ';globalThis.api=SampleApi;', context);
  return { call: context.api.call, store };
}

test('샘플 층: 들어오기 전에는 저장하지 못하고, 들어오면 만든 트리가 내 목록에 보인다', async () => {
  const { call, store } = await sampleApi();
  assert.equal(await call('current'), null);
  await assert.rejects(call('save', { tree: { name: '첫 트리', moments: [] } }), { message: '401' });
  assert.deepEqual({ ...(await call('enter', { name: '  러비 ' })) }, { name: '러비', characterId: 'wave' });
  const moment = { id: 'dQw4w9WgXcQ', start: 0, hit: 5, end: 10, note: '처음' };
  const { key } = await call('save', { tree: { name: '첫 트리', moments: [moment] } });
  assert.match(key, /^[\w-]{11}$/);
  const list = await call('list');
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '첫 트리');
  assert.equal(list[0].moments[0].note, '처음');
  assert.ok([...store.keys()].every((k) => k.startsWith('lt5.sample.')), '이 기기 저장소의 lt5.sample.* 에만 적는다');
  await assert.rejects(call('nothing'), { message: '404' });
  await call('leave');
  assert.equal(await call('current'), null);
});

test('샘플 층: 순간 구간이 맞지 않으면 400 이고 아무것도 남기지 않는다', async () => {
  const { call } = await sampleApi();
  await call('enter', { name: '러비' });
  await assert.rejects(call('save', { tree: { name: '트리', moments: [{ id: 'dQw4w9WgXcQ', start: 9, hit: 5, end: 10 }] } }), { message: '400' });
  assert.deepEqual([...(await call('list'))], []);
});
