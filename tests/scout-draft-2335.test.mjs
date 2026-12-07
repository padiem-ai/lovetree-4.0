// #2335: 스카우트 AI 초안 서버 길 + 가짜 창구 다섯 경우.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createScoutDraftHandler, scoutTagCandidateList, sanitizeScoutDraft } from '../server/scout-draft.js';
import { createFakeScoutDraftFetch } from '../server/testing/fake-scout-draft.js';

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
