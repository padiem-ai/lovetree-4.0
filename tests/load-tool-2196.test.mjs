// #2196: 부하 측정 도구(tools/lovetree-2196-load.mjs)가 짧은 시험에서 요청별 표를 내는지 본다.
// 손님 2명·1초로 끝낸다 — 메모리 저장소 서버를 포트 0으로 띄우므로 운영·로컬 DB를 건드리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { databaseUrl, isLocalHost, localDatabaseUrl } from '../tools/load/local.mjs';
import { memberOf, socialOf } from '../tools/load/data.mjs';
import { SCENARIOS } from '../tools/load/people.mjs';
import { slowDisk } from '../tools/load/disk.mjs';
import { readStoredDocument } from '../server/workspace-service.js';
import { createAdminRoleService } from '../server/admin-roles.js';

const TOOL = fileURLToPath(new URL('../tools/lovetree-2196-load.mjs', import.meta.url));

test('2196 부하 도구 — 손님 2명 짧은 시험에서 요청별 지연 표를 낸다', () => {
  const run = spawnSync(process.execPath, [
    TOOL, '--customers', '2', '--seconds', '1', '--warmup', '0', '--owners', '4'
  ], { encoding: 'utf8', timeout: 120_000, windowsHide: true });
  assert.equal(run.status, 0, `도구가 실패했다:\n${(run.stderr || '').slice(0, 600)}`);
  const out = run.stdout;
  // 표 형식 — 머리글과 요청 일곱 줄(#2824: 사람 목록, 운영 점검: 도우미 상태 추가), 서버 상태 줄이 나와야 한다.
  assert.match(out, /손님 2명/);
  assert.match(out, /\| 요청 \| 건수 \| 실패율 \| p50 \| p95 \| p99 \|/);
  for (const label of ['읽기(작업공간)', '저장(순간 PUT)', '둘러보기 목록', '사람 목록', '도우미 상태', '방문 화면', '공감']) {
    assert.ok(out.includes(`| ${label} |`), `표에 ${label} 줄이 있어야 한다`);
  }
  assert.match(out, /서버: RSS 평균/);
  assert.match(out, /이벤트 루프 지연/);
});

test('3135 부하 도구 — 이 컴퓨터의 lt_load_ DB 만 받는다', async () => {
  assert.equal(localDatabaseUrl('postgres://postgres@127.0.0.1:55439/lt_load_100').hostname, '127.0.0.1');
  assert.equal(databaseUrl('postgres://postgres@localhost:55439', 'lt_load_x'), 'postgres://postgres@localhost:55439/lt_load_x');
  for (const wrong of [
    '', 'postgres://postgres@10.0.0.5/lt_load_100', 'postgres://postgres@db.example.com/lt_load_100', 'postgres://postgres@127.0.0.1.example.com/lt_load_100',
    'postgres://postgres@127.0.0.1/lovetree', 'postgres://postgres@127.0.0.1/lt_load_1?host=db.example.com', 'http://127.0.0.1/lt_load_1'
  ]) assert.throws(() => localDatabaseUrl(wrong), Error, wrong || '빈 주소');
  for (const [name, ms] of [['lovetree', 90], ['lovetree_test_ci', 90], ['lt_load_1; DROP', 90], ['lt_load_1', 0], ['lt_load_1', 101]])
    await assert.rejects(slowDisk({ query() { assert.fail('물음을 보내면 안 된다'); } }, name, ms), Error, name + ' ' + ms);
  assert.equal(isLocalHost('[::1]'), true);
  assert.equal(isLocalHost('lovetree.example'), false);
});

test('3135 부하 도구 — 잠근 프로세스는 밖으로 나가는 연결을 열기 전에 막고 이 컴퓨터 연결은 연다', () => {
  const lock = new URL('../tools/load/local.mjs', import.meta.url).href;
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import http from 'node:http'; import net from 'node:net';
    const { lockToThisComputer } = await import(${JSON.stringify(lock)});
    lockToThisComputer();
    const server = http.createServer((_, res) => res.end('ok')).listen(0, '127.0.0.1', async () => {
      const port = server.address().port, seen = [];
      seen.push(await new Promise(done => http.get({ host: '127.0.0.1', port }, res => { res.resume(); done('local ' + res.statusCode); })));
      for (const open of [() => net.connect(443, 'example.com'), () => net.connect({ host: '192.0.2.1', port: 80 }), () => http.get('http://example.com/')])
        seen.push(await new Promise(done => { try { open().on('error', () => done('blocked')); } catch { done('blocked'); } }));
      await fetch('http://example.com/').then(() => seen.push('open'), () => seen.push('blocked'));
      console.log(seen.join(',')); process.exit(0);
    });`], { encoding: 'utf8', timeout: 30_000, windowsHide: true });
  assert.equal(run.stdout.trim(), 'local 200,blocked,blocked,blocked,blocked', run.stderr);
});

test('3135 부하 도구 — 같은 씨앗이면 같은 자료이고 서버가 받는 모양이다', async () => {
  const options = { seed: '시험', baseDate: '2026-12-24' }, make = seed => Array.from({ length: 60 }, (_, i) => memberOf(i, { ...options, seed }));
  const people = make('시험');
  assert.deepEqual(make('시험'), people);
  assert.notDeepEqual(make('다른 씨앗'), people);
  // 큰 회원은 순간 1,000개 트리를 여럿 갖고, 절반쯤은 작다.
  assert.ok(people[0].trees.length >= 3 && people[0].trees.every(tree => tree.moments.length === 1000));
  assert.ok(people.filter(one => one.kind === 'small').length > 20);
  for (const one of people.slice(1)) {
    const scan = readStoredDocument(one.doc);
    assert.equal(scan.quarantined.length, 0, '서버가 읽지 못하는 트리가 있으면 안 된다');
    assert.equal(scan.state.trees.length, one.trees.length);
  }
  // 번호 모양이 다르면 서버가 '역할 모름'으로 공개 목록에서 모두 빼서 거짓으로 빠른 값이 나온다.
  const roles = await createAdminRoleService({ productId: 'p', store: { list: async () => [], roleFor: async () => null, rolesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, null])) } })
    .rolesFor({ productId: 'p', subjectIds: people.map(one => one.subjectId) }, { unknownOnFailure: true });
  assert.ok([...roles.values()].every(role => role === null));
  const mine = people.map(one => ({ subjectId: one.subjectId, handle: one.handle, shares: one.shares.map(share => ({ ...share, momentIds: one.trees.find(tree => tree.id === share.treeId).moments.slice(0, 60).map(moment => moment.id) })) }));
  const social = socialOf(mine, options);
  assert.deepEqual(socialOf(mine, options), social);
  for (const kind of ['hearts', 'comments', 'votes', 'follows', 'blocks', 'hides']) assert.ok(social[kind].length > 0, kind);
});

test('3135 부하 도구 — 섞은 흐름은 대문 30 · 공유 25 · 둘러보기 20 · 내 기록 15 · 댓글과 마음 10', () => {
  const count = {};
  for (let i = 0; i < 100; i += 1) { const flow = SCENARIOS.mixed.of(i); count[flow] = (count[flow] || 0) + 1; }
  assert.deepEqual(count, { door: 30, share: 25, browse: 20, member: 15, social: 10 });
});
