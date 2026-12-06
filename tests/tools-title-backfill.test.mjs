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