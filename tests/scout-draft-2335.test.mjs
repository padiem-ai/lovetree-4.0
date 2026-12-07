// #2335: 스카우트 AI 초안 서버 길 + 가짜 창구 다섯 경우.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createScoutDraftHandler, scoutTagCandidateList, sanitizeScoutDraft } from '../server/scout-draft.js';
import { createFakeScoutDraftFetch } from '../server/testing/fake-scout-draft.js';
import { scoutDefaultTreeId, getScoutSuggestions } from '../public/v41/scout-draft.mjs';
import { fetchScoutAiDraft } from '../public/v41/scout-ai-draft.mjs';

const auth = async () => ({ productId: 'lovetree', subjectId: 'user-1' });
const req = (body) => ({ path: '/api/scout/draft', method: 'POST', body: JSON.stringify(body) });
const VIDEO = { video: { id: 'abcdefghijk', title: '뉴진스 Super Shy 인기가요 무대', channel: '뉴진스 공식' }, known_tags: ['가수:뉴진스', '노래:Super Shy', '무대:인기가요 240524'] };

test('#2335 후보는 제목·채널로 좁혀 최대 50개까지만 나온다', () => {
  const c = scoutTagCandidateList({ title: VIDEO.video.title, channel: VIDEO.video.channel, knownTags: VIDEO.known_tags });
  assert.ok(c.length >= 1 && c.length <= 50, JSON.stringify(c));
  assert.ok(c.every(x => ['가수', '노래', '무대'].includes(x.type)));
});

test('#2335 ok: 후보 안에서만 제안하고 상태가 ok다', async () => {
  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'ok' }) });
  const r = await h(req(VIDEO));
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok');
  assert.ok(r.body.title.length <= 80);
  assert.ok(r.body.tags.length >= 1);
});

test('#2335 partial: 후보 밖·80자 초과·목록 밖·개수 초과는 버려진다', async () => {
  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'partial' }) });
  const r = await h(req(VIDEO));
  assert.equal(r.body.status, 'partial');
  assert.ok(r.body.title.length <= 80);
  assert.ok(!r.body.tags.includes('후보밖:없는꼬리표'));
  assert.ok(!r.body.emotions.includes('목록밖감정'));
  assert.ok(r.body.new_tag_suggestions.length <= 3);
  assert.ok(r.body.emotions.length <= 2);
});

test('#2335 unavailable: 창구 없음·5xx·형식 틀림·느림은 unavailable이다', async () => {
  const h1 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: '', draftKey: '' });
  assert.equal((await h1(req(VIDEO))).body.status, 'unavailable');
  const h2 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'unavailable' }) });
  assert.equal((await h2(req(VIDEO))).body.status, 'unavailable');
  const h3 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'malformed' }) });
  assert.equal((await h3(req(VIDEO))).body.status, 'unavailable');
  const h4 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', timeoutMs: 50, fetchImpl: createFakeScoutDraftFetch({ mode: 'slow', delayMs: 300 }) });
  assert.equal((await h4(req(VIDEO))).body.status, 'unavailable');
});

test('#2335 sanitize는 후보 밖 꼬리표를 화면에 내지 않는다', () => {
  const out = sanitizeScoutDraft({ title: '가'.repeat(90), tags: ['a', 'b'], new_tag_suggestions: [], emotions: ['없는감정'], status: 'ok' }, [{ key: 'a' }]);
  assert.deepEqual(out.tags, ['a']);
  assert.equal(out.status, 'partial');
  assert.equal(out.title.length, 80);
});

// #2335 후속: 담을 트리 미리 고르기 — ① 가장 최근에 순간을 담은 트리 ② 없으면 같은 가수 꼬리표가 가장 많은 트리 ③ 둘 다 없으면 기본값.
test('#2335 트리 규칙 ① 가장 최근에 순간을 담은 트리가 먼저다', () => {
  // 순간을 담은 시각이 최근인 트리가, 같은 가수 꼬리표가 더 많은 트리보다 먼저다.
  const artistTree = { id: 'artist-tree', updatedAt: '2026-11-01T00:00:00Z', moments: [
    { id: 'a1', createdAt: '2026-11-01T00:00:00Z', keywords: ['가수:BTS'] },
    { id: 'a2', createdAt: '2026-11-02T00:00:00Z', keywords: ['가수:BTS'] },
  ]};
  const recentTree = { id: 'recent-tree', updatedAt: '2026-12-01T00:00:00Z', moments: [
    { id: 'b1', createdAt: '2026-12-01T00:00:00Z', keywords: ['가수:NewJeans'] },
  ]};
  assert.equal(scoutDefaultTreeId({ keywords: ['가수:BTS'] }, { trees: [artistTree, recentTree] }), 'recent-tree');
});

test('#2335 트리 규칙 ② 담은 순간이 없으면 같은 가수 꼬리표가 가장 많은 트리다', () => {
  const few = { id: 'few', moments: [{ id: 'f1', keywords: ['가수:BTS'] }] };
  const many = { id: 'many', moments: [
    { id: 'm1', keywords: ['가수:BTS'] },
    { id: 'm2', keywords: ['가수:BTS'] },
    { id: 'm3', keywords: ['가수:다른가수'] },
  ]};
  // 날짜가 있으면 ①이 먼저 걸리므로, 날짜 없는 자료로 ②만 본다.
  assert.equal(scoutDefaultTreeId({ keywords: ['가수:BTS'] }, { trees: [few, many] }), 'many');
});

test('#2335 트리 규칙 ③ 둘 다 없으면 기본값(목록 첫째)이고 빈 목록은 빈 값이다', () => {
  const a = { id: 'first-tree', moments: [] };
  const b = { id: 'second-tree', moments: [] };
  assert.equal(scoutDefaultTreeId({ keywords: ['가수:없음'] }, { trees: [a, b] }), 'first-tree');
  assert.equal(scoutDefaultTreeId({ keywords: [] }, { trees: [] }), '');
});

// #2335 되돌림 검사 대상: 화면 쪽 후보 거름 — 서버가 후보 밖을 흘려도 화면이 막는다.
test('#2335 화면 fetchScoutAiDraft는 후보 밖 꼬리표를 화면에 내지 않는다', async () => {
  const trees = [{ id: 't1', moments: [{ id: 'm1', keywords: ['가수:뉴진스', '노래:Super Shy', '무대:인기가요'] }] }];
  const fake = async () => ({ ok: true, async json() { return { title: '초안', tags: ['가수:뉴진스', '후보밖:없는꼬리표'], new_tag_suggestions: [], emotions: ['설렘', '목록밖감정'], status: 'ok' }; } });
  const out = await fetchScoutAiDraft({ video: { id: 'x', title: '뉴진스 Super Shy 인기가요 무대', channel: '' }, knownTags: [], trees }, fake);
  assert.ok(!out.tags.includes('후보밖:없는꼬리표'), out.tags.join(','));
  assert.ok(!out.emotions.includes('목록밖감정'), out.emotions.join(','));
  assert.equal(out.status, 'partial');
});
