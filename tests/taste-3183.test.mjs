// #3183 내 취향의 저장 모양 · 한도 · 공개 응답과 AI 요청에 나가지 않는 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/v51/taste-data.js';
import '../public/v51/taste-model.js';
import { MAX_UNKNOWN_PREF_BYTES, normalizePrefs } from '../public/v41/domain.mjs';
import { LIMITS as LIST_LIMITS } from '../public/v51/playlist-model.mjs';
import { projectPublicVisitPrefs } from '../server/public-projection.js';
import { backupFileFromRead, readBackupDocument } from '../public/v41/backup-file.mjs';
import { createAiAssistHandler } from '../server/ai-assist.js';
import { createAssistJsonHandler } from '../server/ai-assist-json.js';

const { clean, fit, edit, LIMITS } = globalThis.TasteModel;
const FULL = { friend: 'heart', tone: 'chic', on: ['p:karina', 'f:kpop'], off: ['m:1'], forget: ['p:가온'], memo: true, shelf: 'mine', asked: true };

test('#3183 저장 모양: 모르는 값과 어긋난 값은 버리고, 메모 허락의 처음 값은 안 됨이다', () => {
  assert.deepEqual(clean(FULL), FULL);
  assert.deepEqual(clean(null), {});
  assert.deepEqual(clean({ friend: 'nobody', tone: 'x', on: ['p:', 'z:a', 3, 'p:a\u0000b', 'p:karina', 'p:karina'], off: 'p:a', memo: 'yes', asked: 1, country: 'kr' }), { on: ['p:karina'] });
  for (const memo of [undefined, false, 1, 'true']) assert.equal('memo' in clean({ memo }), false);
  assert.equal(clean({ friend: '' }).friend, '', '[랜덤]도 고른 것이다');
  assert.deepEqual(edit(['a', 'b'], ['c', 'b'], ['a']), ['b', 'c']);
});

test('#3183 한도: 개수와 길이를 넘으면 자르지 않고 알리고, 재생목록과 함께 써도 서버가 버리지 않는다', () => {
  const many = (n, size = 4) => Array.from({ length: n }, (_, i) => 'p:' + String(i).padStart(size, 'x'));
  assert.equal(fit({ on: many(LIMITS.on) }).on.length, LIMITS.on);
  for (const bad of [{ on: many(LIMITS.on + 1) }, { off: many(LIMITS.off + 1) }, { forget: many(LIMITS.forget + 1) }, { on: many(40, 60), forget: many(40, 60) }]) assert.throws(() => fit(bad), { code: 'taste_full' });
  assert.deepEqual(clean({ on: ['p:' + 'a'.repeat(LIMITS.key)] }), {}, '긴 것은 받지 않는다');
  assert.ok(LIST_LIMITS.bytes + LIMITS.bytes + 200 <= MAX_UNKNOWN_PREF_BYTES);
  const playlists = [{ id: 'l1', name: 'x'.repeat(LIST_LIMITS.bytes - 40), moments: [] }], taste = fit({ on: many(40, 40), off: many(24, 40) });
  const kept = normalizePrefs({ playlists, taste });
  assert.deepEqual([kept.taste, kept.playlists], [taste, playlists]);
});

test('#3183 질문의 차례와 이름 목록은 자료로만 정한다', () => {
  assert.deepEqual([...new Set(TASTE_DATA.steps)], TASTE_DATA.steps);
  for (const friend of TASTE_DATA.friends) assert.equal(clean({ friend }).friend, friend);
  for (const tone of TASTE_DATA.tones) assert.equal(clean({ tone }).tone, tone);
});

test('#3183 공개로 나가는 설정에는 없고, 내보낸 파일에는 있다', () => {
  assert.equal(JSON.stringify(projectPublicVisitPrefs({ taste: FULL, country: 'kr' }, new Map())).includes('karina'), false);
  const state = { version: 1, trees: [], prefs: normalizePrefs({ taste: FULL }) };
  const file = backupFileFromRead(state, { extras: {} });
  assert.deepEqual(file.prefs.taste, FULL);
  assert.deepEqual(readBackupDocument(JSON.parse(JSON.stringify(file))).prefs.taste, FULL);
});

test('#3183 AI 도우미: 메모를 허락했든 안 했든 나만 보기 메모와 취향은 창구로 나가지 않는다', async () => {
  const SECRET = '나만보기-비밀-메모', moment = (id, more) => ({ id, parentId: null, links: [], title: '제목', note: '한마디', emotion: '', date: '2026-12-01', relation: '', createdAt: '2026-12-01T00:00:00.000Z', url: 'https://youtu.be/dQw4w9WgXcQ', memo: SECRET, ...more });
  for (const memo of [undefined, false, true]) {
    const sent = [], fetchImpl = async (url, init) => { sent.push(String(init?.body || '')); return new Response('{}', { status: 500 }); };
    // 작업 공간 트리에 잘못 섞여 들어온 메모까지 넣어 본다. 5 전용 메모 표는 도우미가 받지 않는다.
    const common = { authenticate: async () => ({ productId: 'lovetree', subjectId: 'a' }), productId: 'lovetree', enabled: true, fetchImpl,
      loadTrees: async () => [{ id: 'tree1', subject: '가수', title: '트리', moments: [moment('m1'), moment('m2', { parentId: 'm1' })], prefs: { taste: { ...FULL, memo } } }] };
    const ask = createAiAssistHandler({ ...common, screenContextEnabled: true, askGenericUrl: 'https://assist.example.invalid/v1/tasks/generic', askGenericKey: 'test' });
    await ask({ path: '/api/ai-assist/ask', method: 'POST', headers: {}, body: JSON.stringify({ question: '안녕', memo: SECRET, taste: FULL, history: [], screen_context: { screen: 'home', items: [{ id: 't1', type: 'tree', title: '트리', memo: SECRET }] }, screen_refs: [{ id: 't1', type: 'tree', treeId: 'tree1' }] }) });
    const json = createAssistJsonHandler({ ...common, genericUrl: 'https://assist.example.invalid/v1/tasks/generic', genericKey: 'test' });
    for (const path of ['tree-tidy', 'intro']) await json({ path: '/api/ai-assist/' + path, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tree_id: 'tree1', treeId: 'tree1' }) });
    assert.ok(sent.length >= 2, '창구까지 간 요청이 있다: ' + sent.length);
    assert.ok(sent.some((body) => body.includes('한마디')), '트리를 정리해 달라고 한 요청에는 한마디가 간다');
    for (const body of sent) assert.equal(body.includes(SECRET) || body.includes('karina'), false);
  }
});
