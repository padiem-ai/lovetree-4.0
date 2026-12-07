import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTitleBackfillArgs, runTitleBackfill, formatTitleBackfillReport } from '../tools/title-backfill.mjs';

const doc = () => ({ version: 1, prefs: {}, trees: [{ id: 'tree1', moments: [
  { id: 'old', title: 'youtu.be에서 간직한 순간', note: '', url: 'https://youtu.be/abc123DEF45', mediaMetadata: { channel: '채널' } },
  { id: 'user', title: '내가 쓴 제목', note: '', url: 'https://youtu.be/abc123DEF45' },
  { id: 'bad', title: 'youtube.com에서 간직한 순간', note: '', url: 'https://youtu.be/zzzzzzzzzzz' }
] }] });
function memory() {
  const docs = new Map([['account-12345678-private', doc()]]), writes = [];
  const service = {
    read: async ({ subjectId }) => ({ state: structuredClone(docs.get(subjectId)), revision: 7 }),
    write: async ({ subjectId }, payload) => { writes.push({ subjectId, payload }); docs.set(subjectId, structuredClone(payload.state)); }
  };
  return { docs, writes, service };
}

test('운영 도구는 명시적 --apply만 허용하고 기본은 dry-run', () => {
  assert.equal(parseTitleBackfillArgs([]).apply, false);
  assert.equal(parseTitleBackfillArgs(['--apply']).apply, true);
  assert.equal(parseTitleBackfillArgs(['--origin', 'https://api.example.test']).origin, 'https://api.example.test');
  assert.throws(() => parseTitleBackfillArgs(['--unknown']));
});

test('dry-run: 제목 후보를 보여도 가짜 저장소를 전혀 쓰지 않고 원본을 유지한다', async () => {
  const { docs, writes, service } = memory();
  const before = structuredClone(docs.get('account-12345678-private'));
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service, productId: 'fake', fetchTitle: async () => '실제 영상 제목' });
  assert.equal(result.applied, false);
  assert.equal(result.changes.length, 2);
  assert.equal(result.changes[0].accountPrefix, 'account-');
  assert.equal(writes.length, 0);
  assert.deepEqual(docs.get('account-12345678-private'), before);
  assert.match(formatTitleBackfillReport(result), /DRY_RUN/);
  assert.doesNotMatch(formatTitleBackfillReport(result), /account-12345678-private/);
});

test('--apply: 가짜 저장소만 쓰고 자동 제목·mediaMetadata를 함께 갱신, 직접 쓴 제목은 보존', async () => {
  const { docs, writes, service } = memory();
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service, productId: 'fake', apply: true, makeClientKey: () => 'fake-key', fetchTitle: async id => id === 'abc123DEF45' ? '실제 영상 제목' : '' });
  assert.equal(result.applied, true);
  assert.equal(result.changes.length, 1);
  assert.equal(result.appliedAccounts, 1);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].payload.expectedRevision, 7);
  assert.equal(writes[0].payload.clientKey, 'fake-key');
  const saved = docs.get('account-12345678-private').trees[0].moments;
  assert.equal(saved.find(m => m.id === 'old').title, '실제 영상 제목');
  assert.deepEqual(saved.find(m => m.id === 'old').mediaMetadata, { channel: '채널', title: '실제 영상 제목' });
  assert.equal(saved.find(m => m.id === 'user').title, '내가 쓴 제목');
  assert.equal(saved.find(m => m.id === 'bad').title, 'youtube.com에서 간직한 순간');
  assert.match(formatTitleBackfillReport(result), /APPLY/);
});

test('제목 조회 실패는 건너뛰고 저장하지 않는다', async () => {
  const { writes, service } = memory();
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service, productId: 'fake', apply: true, fetchTitle: async () => { throw new Error('offline'); } });
  assert.equal(result.changes.length, 0);
  assert.equal(result.appliedAccounts, 0);
  assert.equal(writes.length, 0);
});
// #2256: 운영 확인(12-06)에서 대체 제목 'youtube.com에서 간직한 순간'이 든 작업공간 2곳이 있었는데
// 도구는 후보 0개를 냈다. 운영과 같은 모양으로 다시 만들어, 후보로 잡히는지와 조회 실패가 숨지 않는지 본다.
const productionDoc = () => ({ version: 1, prefs: {}, trees: [{ id: 'tree-y', moments: [
  { id: 'gone', title: 'youtube.com에서 간직한 순간', note: '', url: 'https://www.youtube.com/watch?v=gone1234567', mediaMetadata: { channel: '채널', thumbnail: 'https://i.ytimg.com/vi/gone1234567/mqdefault.jpg' } }
] }] });
function productionMemory() {
  const docs = new Map([['account-87654321-private', productionDoc()]]), writes = [];
  const service = {
    read: async ({ subjectId }) => ({ state: structuredClone(docs.get(subjectId)), revision: 3 }),
    write: async ({ subjectId }, payload) => { writes.push({ subjectId, payload }); docs.set(subjectId, structuredClone(payload.state)); }
  };
  return { docs, writes, service };
}

test('#2256 운영 모양: youtube.com 대체 제목도 후보로 잡고, 조회 실패는 후보와 따로 센다', async () => {
  const { titleBackfillTargets } = await import('../public/v41/title-backfill.mjs');
  assert.equal(titleBackfillTargets(productionDoc()).length, 1, 'youtube.com에서 간직한 순간도 후보');
  const { writes, service } = productionMemory();
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-87654321-private' }], service, productId: 'fake', apply: true, makeClientKey: () => 'k', fetchTitle: async () => { throw new Error('oembed gone'); } });
  assert.equal(result.changes.length, 0);
  assert.equal(result.failures.length, 1, '조회 실패를 따로 센다');
  assert.match(result.failures[0].reason, /제목 조회 실패/);
  assert.equal(writes.length, 0, '조회 실패만으로 저장하지 않는다');
  const report = formatTitleBackfillReport(result);
  assert.match(report, /후보 0개/);
  assert.match(report, /제목 조회 실패 1개/);
  assert.match(report, /moment=gone/);
  assert.doesNotMatch(report, /account-87654321-private/);
});

test('#2256 작은 줄(영상 제목)에만 대체 제목이 남아도 채우고, 사람이 쓴 큰 제목은 그대로 둔다', async () => {
  const docs = new Map([['account-13572468-x', { version: 1, trees: [{ id: 't', moments: [
    { id: 'm', title: '내가 쓴 제목', url: 'https://youtu.be/abc123DEF45', mediaMetadata: { title: 'youtube.com에서 간직한 순간' } }
  ] }] }]]), writes = [];
  const service = {
    read: async () => ({ state: structuredClone(docs.get('account-13572468-x')), revision: 1 }),
    write: async ({ subjectId }, payload) => { writes.push(payload); docs.set(subjectId, structuredClone(payload.state)); }
  };
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-13572468-x' }], service, productId: 'fake', apply: true, makeClientKey: () => 'k', fetchTitle: async () => '실제 영상 제목' });
  assert.equal(result.changes.length, 1);
  assert.equal(writes.length, 1);
  const saved = docs.get('account-13572468-x').trees[0].moments[0];
  assert.equal(saved.title, '내가 쓴 제목', '사람이 쓴 큰 제목은 그대로');
  assert.equal(saved.mediaMetadata.title, '실제 영상 제목', '작은 줄만 바로잡는다');
});

test('#2256 둘러보기: 적용한 계정만 기존 공유 갱신 경로로 다시 만들고, 시험 실행에서는 부르지 않는다', async () => {
  const calls = [];
  const dry = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service: memory().service, productId: 'fake', fetchTitle: async () => '실제 영상 제목', refreshProjection: async p => { calls.push(p); } });
  assert.equal(calls.length, 0, '시험 실행은 둘러보기를 건드리지 않는다');
  assert.match(formatTitleBackfillReport(dry), /둘러보기 공유 카드 갱신 예정 1곳/);
  const applied = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service: memory().service, productId: 'fake', apply: true, makeClientKey: () => 'k', fetchTitle: async () => '실제 영상 제목', refreshProjection: async p => { calls.push(p); } });
  assert.deepEqual(calls, [{ productId: 'fake', subjectId: 'account-12345678-private' }], '적용한 계정 하나만');
  assert.equal(applied.projection.refreshed, 1);
  assert.match(formatTitleBackfillReport(applied), /둘러보기 공유 카드 갱신 1곳 \(실패 0곳\)/);
  const broken = await runTitleBackfill({ records: [{ subjectId: 'account-12345678-private' }], service: memory().service, productId: 'fake', apply: true, makeClientKey: () => 'k', fetchTitle: async () => '실제 영상 제목', refreshProjection: async () => { throw new Error('no table'); } });
  assert.equal(broken.projection.failed, 1, '둘러보기 갱신이 실패해도 저장은 남긴다');
  assert.match(formatTitleBackfillReport(broken), /실패 1곳/);
});

test('#2256 기록 읽기 실패도 조용히 지나가지 않고 실패로 센다', async () => {
  const service = { read: async () => { throw new Error('invalid doc'); }, write: async () => { throw new Error('쓰면 안 됨'); } };
  const result = await runTitleBackfill({ records: [{ subjectId: 'account-99998888-x' }], service, productId: 'fake', apply: true, fetchTitle: async () => '제목' });
  assert.equal(result.changes.length, 0);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0].reason, /기록 읽기 실패/);
  assert.match(formatTitleBackfillReport(result), /제목 조회 실패 1개/);
});
