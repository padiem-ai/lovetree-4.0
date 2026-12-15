// #2335: 스카우트 AI 초안 서버 길 + 가짜 창구 다섯 경우.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createScoutDraftHandler, scoutTagCandidateList, siteTagCandidatesFromRows, sanitizeScoutDraft, toB14TagCandidates, b14WireKey, describeScoutFailure, requestScoutDraft } from '../server/scout-draft.js';
import { createYoutubeDataClient } from '../server/youtube-data.js';
import { createFakeScoutDraftFetch, validateB14TagCandidates } from '../server/testing/fake-scout-draft.js';
import { sanitizeVideoAutoTags, VIDEO_AUTO_TAG_RETRY_MS } from '../server/db/video-auto-tags-postgres.js';
import { collectVideoIdsFromDoc, parseNightlyMax, runVideoAutoTagsBatch } from '../server/video-auto-tags-batch.js';
import { createVideoAutoTagsReadHandler, validVideoIds } from '../server/video-auto-tags-read.js';
import { fetchVideoAutoTags, cachedVideoAutoTags, clearVideoAutoTagsCache, cleanAutoTags, songTagGroupable, groupableAutoTags } from '../public/v41/video-auto-tags.mjs';
import { createRateLimiter, REQUEST_RATE_LIMITS } from '../server/rate-limit.js';
import { PUBLIC_MOMENT_FIELDS, cleanPublicAutoTags, loadAutoTagsForMoments, projectPublicMoment, projectPublicTree } from '../server/public-projection.js';
import { scoutDefaultTreeId, getScoutSuggestions, visibleScoutSuggestions } from '../public/v41/scout-draft.mjs';
import { fetchScoutAiDraft, SCOUT_UNSUPPORTED_LINK_NOTICE } from '../public/v41/scout-ai-draft.mjs';
import { normalizeScoutDraftRecord, validateState, validateMomentInput, createTree } from '../public/v41/domain.mjs';
import { createScoutDraft } from '../public/v41/shell/scout-draft.mjs';
import { fakeDocument, fakeEl } from './helpers/fake-dom.mjs';
import { parseQuickUrl } from '../public/v41/quick-add.mjs';
import { youtubeVideoId } from '../server/youtube-oembed.js';
import '../public/v41/media-rules.js';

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

// #2407 3단계: 스카우트 결과 나누기가 이름만으로 오른다. 제목·채널·영상 id는 넘기지 않고,
// 세기가 던져도 초안은 그대로 온다.
test('#2407 3단계 스카우트 계측: ok·partial·unavailable·timeout·failed가 1씩 오른다', async () => {
  const recorded = [];
  const onUsage = (metric) => recorded.push(metric);
  const mk = (fetchImpl, extra = {}) => createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, onUsage, ...extra });
  assert.equal((await mk(createFakeScoutDraftFetch({ mode: 'ok' }))(req(VIDEO))).body.status, 'ok');
  assert.equal((await mk(createFakeScoutDraftFetch({ mode: 'partial' }))(req(VIDEO))).body.status, 'partial');
  assert.equal((await mk(createFakeScoutDraftFetch({ mode: 'unavailable' }))(req(VIDEO))).body.status, 'unavailable');
  assert.equal((await mk(createFakeScoutDraftFetch({ mode: 'slow', delayMs: 300 }), { timeoutMs: 50 })(req(VIDEO))).body.status, 'timeout');
  const failed = await createScoutDraftHandler({
    authenticate: async () => { throw new Error('auth down'); },
    productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', onUsage
  })(req(VIDEO));
  assert.equal(failed.status, 502);
  assert.deepEqual(recorded, ['scout_ok', 'scout_partial', 'scout_unavailable', 'scout_timeout', 'scout_failed']);
  const joined = recorded.join(',');
  assert.ok(!joined.includes('뉴진스') && !joined.includes('abcdefghijk'), '제목·영상 id가 세기에 실렸다');
  const throwing = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k',
    fetchImpl: createFakeScoutDraftFetch({ mode: 'ok' }),
    onUsage: () => { throw new Error('counter down'); }
  });
  const r = await throwing(req(VIDEO));
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'ok', '세기 실패가 초안을 막지 않는다');
});

test('#2335 partial: 후보 밖·80자 초과·목록 밖·개수 초과는 버려진다', async () => {
  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'partial' }) });
  const r = await h(req(VIDEO));
  assert.equal(r.body.status, 'partial');
  assert.ok(r.body.title.length <= 80);
  assert.ok(!r.body.tags.includes('후보밖:없는태그'));
  assert.ok(!r.body.emotions.includes('목록밖감정'));
  assert.ok(r.body.new_tag_suggestions.length <= 3);
  assert.ok(r.body.emotions.length <= 2);
});

test('#2335 unavailable: 창구 없음·5xx·형식 틀림은 unavailable, 느림은 timeout이다', async () => {
  const h1 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: '', draftKey: '' });
  assert.equal((await h1(req(VIDEO))).body.status, 'unavailable');
  const h2 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'unavailable' }) });
  assert.equal((await h2(req(VIDEO))).body.status, 'unavailable');
  const h3 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'malformed' }) });
  assert.equal((await h3(req(VIDEO))).body.status, 'unavailable');
  const h4 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', timeoutMs: 50, fetchImpl: createFakeScoutDraftFetch({ mode: 'slow', delayMs: 300 }) });
  assert.equal((await h4(req(VIDEO))).body.status, 'timeout');
});

test('#2335 sanitize는 후보 밖 태그를 화면에 내지 않는다', () => {
  const out = sanitizeScoutDraft({ title: '가'.repeat(90), tags: ['a', 'b'], new_tag_suggestions: [], emotions: ['없는감정'], status: 'ok' }, [{ key: 'a' }]);
  assert.deepEqual(out.tags, ['a']);
  assert.equal(out.status, 'partial');
  assert.equal(out.title.length, 80);
});

// #823 후속: 미리 고를 트리 ① — 순간 날짜가 아니라 마지막으로 담은 시각(createdAt) 기준이다.
test('#823 트리 규칙 ① 담은 시각이 가장 최근인 트리가 골라진다(날짜 최신보다 먼저)', () => {
  const a = { id: 'tree-A', moments: [{ id: 'a1', date: '2020-01-01', createdAt: '2026-12-01T00:00:00Z' }] };
  const b = { id: 'tree-B', moments: [{ id: 'b1', date: '2026-11-01', createdAt: '2026-11-01T00:00:00Z' }] };
  assert.equal(scoutDefaultTreeId({ keywords: [] }, { trees: [a, b] }), 'tree-A');
  assert.equal(scoutDefaultTreeId({ keywords: [] }, { trees: [b, a] }), 'tree-A');
});

test('#823 트리 규칙 ① 만든 시각이 읽히지 않거나 없으면 날짜로 대신 고르지 않는다', () => {
  // 만든 시각이 아예 없는 순간만 있으면 ①은 비어 ②·③으로 넘어간다.
  const noCreated = { id: 'no-created', moments: [{ id: 'n1', date: '2026-12-01' }] };
  const withCreated = { id: 'with-created', moments: [{ id: 'w1', date: '2020-01-01', createdAt: '2026-11-01T00:00:00Z' }] };
  assert.equal(scoutDefaultTreeId({ keywords: [] }, { trees: [noCreated, withCreated] }), 'with-created');
  // 만든 시각 형식이 깨진 값은 무시한다.
  const broken = { id: 'broken', moments: [{ id: 'x1', date: '2026-12-01', createdAt: '방금-아님' }] };
  assert.equal(scoutDefaultTreeId({ keywords: [] }, { trees: [broken, withCreated] }), 'with-created');
});

// #2335 후속: 담을 트리 미리 고르기 — ① 가장 최근에 순간을 담은 트리 ② 없으면 같은 가수 태그가 가장 많은 트리 ③ 둘 다 없으면 기본값.
test('#2335 트리 규칙 ① 가장 최근에 순간을 담은 트리가 먼저다', () => {
  // 순간을 담은 시각이 최근인 트리가, 같은 가수 태그가 더 많은 트리보다 먼저다.
  const artistTree = { id: 'artist-tree', updatedAt: '2026-11-01T00:00:00Z', moments: [
    { id: 'a1', createdAt: '2026-11-01T00:00:00Z', keywords: ['가수:BTS'] },
    { id: 'a2', createdAt: '2026-11-02T00:00:00Z', keywords: ['가수:BTS'] },
  ]};
  const recentTree = { id: 'recent-tree', updatedAt: '2026-12-01T00:00:00Z', moments: [
    { id: 'b1', createdAt: '2026-12-01T00:00:00Z', keywords: ['가수:NewJeans'] },
  ]};
  assert.equal(scoutDefaultTreeId({ keywords: ['가수:BTS'] }, { trees: [artistTree, recentTree] }), 'recent-tree');
});

test('#2335 트리 규칙 ② 담은 순간이 없으면 같은 가수 태그가 가장 많은 트리다', () => {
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
test('#2335 화면 fetchScoutAiDraft는 후보 밖 태그를 화면에 내지 않는다', async () => {
  const trees = [{ id: 't1', moments: [{ id: 'm1', keywords: ['가수:뉴진스', '노래:Super Shy', '무대:인기가요'] }] }];
  const fake = async () => ({ ok: true, async json() { return { title: '초안', tags: ['가수:뉴진스', '후보밖:없는태그'], new_tag_suggestions: [], emotions: ['설렘', '목록밖감정'], status: 'ok' }; } });
  const out = await fetchScoutAiDraft({ video: { id: 'x', title: '뉴진스 Super Shy 인기가요 무대', channel: '' }, knownTags: [], trees }, fake);
  assert.ok(!out.tags.includes('후보밖:없는태그'), out.tags.join(','));
  assert.ok(!out.emotions.includes('목록밖감정'), out.emotions.join(','));
  assert.equal(out.status, 'partial');
});

// #823 후속: Chat 창구 계약 — 헤더 두 개, status 세 가지, 이상한 응답, 45초 제한, 키가 새지 않음.
test('#823 창구 헤더는 앱 이름과 키 두 개만 보내고 트리 이름은 보내지 않는다', async () => {
  let seen = null;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return { ok: true, status: 200, async json() { return { title: '초안 제목', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } };
  };
  const h = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree',
    draftUrl: 'https://draft.example/api/pilot/v1/tasks/scout_draft', draftKey: '시험키-1234',
    fetchImpl
  });
  const r = await h(req({ video: { id: 'abcdefghijk', title: '뉴진스 Super Shy 인기가요 무대', channel: '뉴진스 공식' }, known_tags: ['가수:뉴진스'] }));
  assert.equal(r.body.status, 'ok');
  assert.equal(seen.url, 'https://draft.example/api/pilot/v1/tasks/scout_draft');
  assert.equal(seen.init.headers['x-padiem-app-id'], 'lovetree');
  assert.equal(seen.init.headers['x-padiem-app-key'], '시험키-1234');
  assert.equal(seen.init.headers.authorization, undefined, 'Bearer 헤더는 보내지 않는다');
  const sent = JSON.stringify(JSON.parse(seen.init.body));
  assert.ok(!sent.includes('트리'), '트리 이름은 창구에 넣지 않는다: ' + sent);
  assert.ok(!JSON.stringify(r.body).includes('시험키-1234'), '응답에 키가 없다');
});

test('#823 창구 status 세 가지를 처리한다(unavailable·이상한 값·형식 틀림)', async () => {
  const mk = (fetchImpl) => createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl });
  // unavailable 상태로 답하면 초안 없이 unavailable이다.
  const unavail = await mk(async () => ({ ok: true, status: 200, async json() { return { title: 'x', tags: [], new_tag_suggestions: [], emotions: [], status: 'unavailable' }; } }))(req(VIDEO));
  assert.equal(unavail.body.status, 'unavailable');
  assert.equal(unavail.body.title, '');
  // 계약에 없는 status 값은 unavailable로 본다.
  const weird = await mk(async () => ({ ok: true, status: 200, async json() { return { title: 'x', tags: [], new_tag_suggestions: [], emotions: [], status: 'ready' }; } }))(req(VIDEO));
  assert.equal(weird.body.status, 'unavailable');
  // 응답이 객체가 아니면 unavailable이다.
  const scalar = await mk(async () => ({ ok: true, status: 200, async json() { return '문자열'; } }))(req(VIDEO));
  assert.equal(scalar.body.status, 'unavailable');
  // partial은 온 칸만 남는다(기존 가짜 창구 partial).
  const partial = await createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: createFakeScoutDraftFetch({ mode: 'partial' }) })(req(VIDEO));
  assert.equal(partial.body.status, 'partial');
  assert.ok(partial.body.tags.length >= 1);
});

test('#823 창구 제한 시간을 넘으면 기다리지 않고 timeout으로 둔다(키가 응답에 없다)', async () => {
  const h = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: '시험키-9999',
    timeoutMs: 60, fetchImpl: createFakeScoutDraftFetch({ mode: 'slow', delayMs: 400 })
  });
  const started = performance.now(); // 경과 시간은 단조 시계로 잰다(벽시계는 실행기에서 뛴다)
  const r = await h(req(VIDEO));
  assert.equal(r.body.status, 'timeout');
  assert.ok(performance.now() - started < 400, '제한 시간 안에 돌아온다');
  assert.ok(!JSON.stringify(r.body).includes('시험키-9999'));
});

test('#823 화면 초안은 창구 timeout·이상한 응답을 unavailable로 이어 간다', async () => {
  const trees = [{ id: 't1', moments: [{ id: 'm1', keywords: ['가수:뉴진스'] }] }];
  const slow = async (url, init) => new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve({ ok: true, async json() { return { title: '늦은 제목', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } }), 300);
    init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
  });
  const out = await fetchScoutAiDraft({ video: { id: 'x', title: '뉴진스 무대', channel: '' }, knownTags: [], trees, timeoutMs: 50 }, slow);
  assert.equal(out.status, 'timeout');
  const weird = async () => ({ ok: true, async json() { return { title: 'x', status: '모름' }; } });
  const out2 = await fetchScoutAiDraft({ video: { id: 'x', title: '뉴진스 무대', channel: '' }, knownTags: [], trees }, weird);
  assert.equal(out2.status, 'unavailable');
});

// #823 후속: 고친 칸 기록 — 칸 이름과 상태만 남고 글 내용은 들어가지 않는다.
test('#823 고친 칸 기록은 칸 이름과 상태만 남는다(글 내용 없음)', () => {
  assert.deepEqual(normalizeScoutDraftRecord({ editedFields: ['title', 'note', 'tags', 'title'], draftStatus: 'partial' }),
    { editedFields: ['title', 'tags'], draftStatus: 'partial' });
  assert.deepEqual(normalizeScoutDraftRecord({ editedFields: 'title', draftStatus: '모름' }),
    { editedFields: [], draftStatus: 'unavailable' });
  assert.equal(normalizeScoutDraftRecord(null), null);
  const input = validateMomentInput({
    title: '시험 순간', note: '감상 글', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/abc12345678',
    scoutDraft: { editedFields: ['title', 'emotion'], draftStatus: 'ok' }
  });
  assert.deepEqual(input.scoutDraft, { editedFields: ['title', 'emotion'], draftStatus: 'ok' });
  assert.ok(!JSON.stringify(input.scoutDraft).includes('감상 글'), '글 내용은 기록에 없다');
});

test('#823 고친 칸 기록은 저장본 검증에서 살아남고 공개 투영에는 나오지 않는다', () => {
  const tree = createTree({ subject: '시험', title: '시험 트리', note: '', emotion: '설렘', date: '2026-12-01', url: 'https://youtu.be/abc12345678' }, '2026-12-01T00:00:00Z');
  tree.moments[0].scoutDraft = { editedFields: ['tags'], draftStatus: 'partial' };
  const checked = validateState({ version: 1, trees: [tree], prefs: {} });
  assert.deepEqual(checked.trees[0].moments[0].scoutDraft, { editedFields: ['tags'], draftStatus: 'partial' });
  const pub = projectPublicMoment(checked.trees[0].moments[0], new Set([checked.trees[0].moments[0].id]));
  assert.equal('scoutDraft' in pub, false, '공개 응답에 초안 기록을 넣지 않는다');
});


test('#823 서버 대기는 45초다', async () => {
  const { SCOUT_TIMEOUT_MS } = await import('../server/scout-draft.js');
  assert.equal(SCOUT_TIMEOUT_MS, 45000);
});

test('#823 화면 대기는 서버와 프록시 응답을 기다린다', async () => {
  const { SCOUT_CLIENT_TIMEOUT_MS } = await import('../public/v41/scout-ai-draft.mjs');
  assert.equal(SCOUT_CLIENT_TIMEOUT_MS, 70000);
});

test('#823 30초 지연 가짜 창구는 제한 안에 ok이고 50초는 timeout이다', async () => {
  const h30 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', timeoutMs: 45000, fetchImpl: createFakeScoutDraftFetch({ mode: 'slow', delayMs: 30 }) });
  assert.equal((await h30(req(VIDEO))).body.status, 'ok');
  const h50 = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', timeoutMs: 45, fetchImpl: createFakeScoutDraftFetch({ mode: 'slow', delayMs: 50000 }) });
  assert.equal((await h50(req(VIDEO))).body.status, 'timeout');
});

test('#823 취소 신호는 cancelled로 남는다', async () => {
  const controller = new AbortController();
  const slow = async (url, init) => new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve({ ok: true, async json() { return { title: '늦은 제목', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } }), 300);
    init?.signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); });
  });
  const pending = fetchScoutAiDraft({ video: { id: 'x', title: '뉴진스 무대', channel: '' }, knownTags: [], trees: [], signal: controller.signal }, slow);
  controller.abort();
  const out = await pending;
  assert.equal(out.status, 'cancelled');
});

test('#823 프록시 스카우트 대기는 서버 제한보다 길다', async () => {
  const { SCOUT_PROXY_TIMEOUT_MS } = await import('../functions/_lib/proxy.js');
  assert.equal(SCOUT_PROXY_TIMEOUT_MS, 65000);
});

// #823: 창구 계약 변환 — 한글 후보가 영문 type·내용 해시 key가 되고 이름은 label로 간다.
test('#823 변환은 한글 후보를 영문 계약 모양으로 바꾼다(칸·허용 글자·길이)', () => {
  const candidates = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '가수:뉴진스', type: '가수', label: '뉴진스' },
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' },
    { key: '무대:인기가요 240524', type: '무대', label: '인기가요 240524' }
  ];
  const { wire, byWireKey } = toB14TagCandidates(candidates);
  assert.equal(wire.length, 4);
  assert.deepEqual(wire.map(w => w.type), ['singer', 'singer', 'song', 'stage']);
  assert.deepEqual(wire.map(w => w.label), ['ILLIT', '뉴진스', 'Super Shy', '인기가요 240524']);
  for (const w of wire) {
    assert.deepEqual(Object.keys(w).sort(), ['key', 'label', 'type']);
    assert.match(w.key, /^[A-Za-z0-9][A-Za-z0-9._:/@+\-]*$/);
    assert.match(w.key, /^(singer|song|stage):h[0-9a-f]{10}$/);
    assert.ok(w.key.length <= 96);
    assert.ok(w.label.length >= 1 && w.label.length <= 200);
  }
  // key는 원래 후보 내용의 SHA-256 앞 10자리로 정한다(시험에서 따로 계산한 값과 대조).
  candidates.forEach((candidate, i) => {
    const expected = wire[i].type + ':h' + createHash('sha256').update(candidate.key).digest('hex').slice(0, 10);
    assert.equal(wire[i].key, expected);
    assert.equal(b14WireKey(wire[i].type, candidate.key), expected);
  });
  assert.equal(new Set(wire.map(w => w.key)).size, wire.length, '보낸 key는 후보 안에서 중복이 없다');
  assert.equal(byWireKey.get(wire[0].key), '가수:ILLIT');
  assert.equal(byWireKey.get(wire[3].key), '무대:인기가요 240524');
  assert.deepEqual(validateB14TagCandidates(wire), []);
  const longLabel = toB14TagCandidates([{ key: '노래:긴제목', type: '노래', label: '가'.repeat(250) }]).wire;
  assert.equal(longLabel[0].label.length, 200);
  assert.deepEqual(validateB14TagCandidates(longLabel), []);
});

// #823: 같은 후보는 누가 어떤 순서로 보내도 같은 key고, 다른 후보는 다른 key다. 겹치면 뒤를 버린다.
test('#823 같은 후보는 순서가 달라도 같은 key고 다른 후보는 다른 key다(겹치면 뒤를 버린다)', () => {
  const a = { key: '가수:ILLIT', type: '가수', label: 'ILLIT' };
  const b = { key: '가수:뉴진스', type: '가수', label: '뉴진스' };
  const c = { key: '노래:Super Shy', type: '노래', label: 'Super Shy' };
  const first = toB14TagCandidates([a, b, c]).wire;
  const second = toB14TagCandidates([c, a, b]).wire;
  const keyOf = (wire, label) => wire.find(w => w.label === label)?.key;
  assert.equal(keyOf(first, 'ILLIT'), keyOf(second, 'ILLIT'), '순서가 달라도 같은 가수는 같은 key');
  assert.equal(keyOf(first, '뉴진스'), keyOf(second, '뉴진스'));
  assert.equal(keyOf(first, 'Super Shy'), keyOf(second, 'Super Shy'));
  assert.equal(new Set(first.map(w => w.key)).size, 3, '후보마다 key가 다르다');
  assert.notEqual(keyOf(first, 'ILLIT'), keyOf(first, '뉴진스'));
  assert.deepEqual(validateB14TagCandidates(second), []);
  const duplicated = toB14TagCandidates([a, a, b]).wire;
  assert.equal(duplicated.length, 2, '해시 key가 겹치면 뒤의 것을 버린다');
  assert.equal(new Set(duplicated.map(w => w.key)).size, duplicated.length);
  assert.deepEqual(validateB14TagCandidates(duplicated), []);
});

// #823: 계약 가짜 창구 — 변환된 요청은 통과하고 옛 한글 모양은 422다. 되돌림까지 확인한다(변환을 빼면 실패).
test('#823 계약대로 검사하는 가짜 창구를 통과하고 원래 태그로 되돌린다', async () => {
  const fake = createFakeScoutDraftFetch({ mode: 'b14' });
  const oldShape = await fake('https://draft.example/', { body: JSON.stringify({ tag_candidates: [{ key: '가수:ILLIT', type: '가수', label: 'ILLIT' }] }) });
  assert.equal(oldShape.ok, false);
  assert.equal(oldShape.status, 422);
  const oldBody = await oldShape.json();
  assert.equal(oldBody.error.code, 'invalid_tag_candidates');
  assert.ok(oldBody.error.details.length >= 1);
  assert.ok(oldBody.error.details.every(d => typeof d.field === 'string' && !('value' in d)));

  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: fake });
  const r = await h(req(VIDEO));
  assert.equal(r.body.status, 'ok');
  assert.ok(r.body.tags.length >= 1, JSON.stringify(r.body));
  assert.ok(r.body.tags.every(t => /^(가수|노래|무대):/.test(t)), '답의 영문 key를 원래 태그로 되돌린다: ' + r.body.tags.join(','));
});

// #823: 되돌림 — 대응표에 없는 key는 버리고, 아는 key만 원래 태그가 된다.
test('#823 답의 모르는 key는 버리고 아는 key만 원래 태그로 되돌린다', async () => {
  const payload = {
    video: { id: 'x', title: '뉴진스 무대', channel: '' },
    tag_candidates: [
      { key: '가수:뉴진스', type: '가수', label: '뉴진스' },
      { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }
    ]
  };
  const knownKey = toB14TagCandidates(payload.tag_candidates).wire[0].key;
  const fetchImpl = async () => ({ ok: true, status: 200, async json() { return { title: '초안', tags: [knownKey, 'singer:h0000000000', '가수:지어낸태그'], new_tag_suggestions: [], emotions: [], status: 'ok' }; } });
  const out = await requestScoutDraft({ url: 'https://draft.example/', key: 'k', fetchImpl, payload });
  assert.deepEqual(out.tags, ['가수:뉴진스']);
});

// #823: 저장된 답 재사용 — 지금 후보에 없는 key(다른 사람 후보의 key)가 오면 그대로 버린다.
test('#823 저장된 답에 지금 후보에 없는 key가 오면 버린다', async () => {
  const payload = {
    video: { id: 'x', title: '뉴진스 무대', channel: '' },
    tag_candidates: [
      { key: '가수:뉴진스', type: '가수', label: '뉴진스' },
      { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }
    ]
  };
  const mine = toB14TagCandidates(payload.tag_candidates).wire.map(w => w.key);
  const others = toB14TagCandidates([{ key: '가수:다른가수', type: '가수', label: '다른가수' }]).wire.map(w => w.key);
  const fetchImpl = async () => ({ ok: true, status: 200, async json() { return { title: '초안', tags: [...others, mine[1]], new_tag_suggestions: [], emotions: [], status: 'ok' }; } });
  const out = await requestScoutDraft({ url: 'https://draft.example/', key: 'k', fetchImpl, payload });
  assert.deepEqual(out.tags, ['노래:Super Shy'], '지금 후보에 없는 key는 오답 태그가 되지 않는다');
});

// #823: 실패 기록 — 상태 코드·창구 오류 코드·칸 이름만 남고 제목·키는 들어가지 않는다.
test('#823 실패 기록은 코드와 칸 이름만 남긴다(제목·키 없음)', async () => {
  assert.deepEqual(
    describeScoutFailure({ error: { code: 'invalid_tag_candidates', details: [{ field: 'tag_candidates.0.key', message: '비밀제목' }] } }, 422),
    { event: 'scout_draft_failed', httpStatus: 422, code: 'invalid_tag_candidates', fields: ['tag_candidates.0.key'] }
  );
  const originalError = console.error;
  const lines = [];
  console.error = (...args) => { lines.push(args.join(' ')); };
  try {
    const fetchImpl = async () => ({ ok: false, status: 422, async json() { return { error: { code: 'invalid_tag_candidates', details: [{ field: 'tag_candidates.0.type', message: '비밀제목이 들어간 설명' }] } }; } });
    const out = await requestScoutDraft({ url: 'https://draft.example/', key: '비밀키-1234', fetchImpl, payload: { tag_candidates: [{ key: '가수:뉴진스', type: '가수', label: '뉴진스' }] } });
    assert.equal(out.status, 'unavailable');
  } finally {
    console.error = originalError;
  }
  assert.equal(lines.length, 1, lines.join('\n'));
  const parsed = JSON.parse(lines[0]);
  assert.deepEqual(parsed, { event: 'scout_draft_failed', httpStatus: 422, code: 'invalid_tag_candidates', fields: ['tag_candidates.0.type'] });
  assert.ok(!lines[0].includes('비밀제목'), '영상 제목·설명은 기록에 없다');
  assert.ok(!lines[0].includes('비밀키'), '키는 기록에 없다');
  assert.ok(!lines[0].includes('뉴진스'), '후보 키·이름은 기록에 없다');
});

// #823: AI를 부르지 않는 링크 안내 문구.
test('#823 지원하지 않는 링크 안내 문구가 정해져 있다', () => {
  assert.equal(SCOUT_UNSUPPORTED_LINK_NOTICE, '이 링크는 AI 초안을 지원하지 않아요. 직접 채워 주세요.');
});

// #2369 1단계: 가짜 창구 답을 영상별 자동 태그 저장 모양({key,type,label})으로만 남긴다.
test('#2369 창구 답은 해시 key 모양으로만 저장되고 계약 밖은 버려진다', async () => {
  const candidates = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '노래:Magnetic', type: '노래', label: 'Magnetic' }
  ];
  const { wire } = toB14TagCandidates(candidates);
  const fake = createFakeScoutDraftFetch({ mode: 'b14' });
  const res = await fake('https://draft.example/', { body: JSON.stringify({ tag_candidates: wire }) });
  assert.equal(res.ok, true, '해시 key 후보는 계약 검사를 통과한다');
  const data = await res.json();
  const stored = sanitizeVideoAutoTags(data.tags.map(key => wire.find(w => w.key === key)));
  assert.deepEqual(stored, wire.slice(0, 2).map(w => ({ key: w.key, type: w.type, label: w.label })));
  for (const item of stored) assert.match(item.key, /^(singer|song|stage):h[0-9a-f]{10}$/);
  const mixed = sanitizeVideoAutoTags([
    wire[0],
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' },
    { key: wire[1].key, type: 'singer', label: '타입이 어긋남' },
    { ...wire[1], extra: '칸' },
    wire[0],
    { key: wire[1].key, type: wire[1].type, label: '가'.repeat(201) }
  ]);
  assert.deepEqual(mixed, [wire[0]], '한글 key·타입 불일치·추가 칸·중복·긴 label은 버려진다');
  assert.equal(VIDEO_AUTO_TAG_RETRY_MS, 60000, '실패 뒤 재시도는 1분 뒤다');
});

// #2369 (가): 밤 일괄 처리 — 가짜 저장소와 가짜 창구로 흐름만 확인한다(운영 DB·실제 창구 없음).
function fakeAutoTagRepo(seed = []) {
  const version = 'tags-1';
  const rows = new Map(seed.map((row) => [row.videoId, {
    tags: [], status: 'pending', attempts: 0, catalogVersion: version, nextAttemptAt: null,
    checkedAt: null, updatedAt: null, ...row
  }]));
  return {
    rows,
    async ensurePending(videoId, { catalogVersion = version, now = new Date() } = {}) {
      let row = rows.get(videoId);
      if (!row) {
        row = { videoId, tags: [], status: 'pending', attempts: 0, catalogVersion, nextAttemptAt: null, checkedAt: null, updatedAt: now.toISOString() };
        rows.set(videoId, row);
        return { ...row };
      }
      if (row.catalogVersion !== catalogVersion) {
        row = { ...row, status: 'pending', tags: [], attempts: 0, catalogVersion, nextAttemptAt: null, updatedAt: now.toISOString() };
        rows.set(videoId, row);
      }
      return { ...row };
    },
    async listDue({ now = new Date(), limit = 1, catalogVersion = version } = {}) {
      const at = new Date(now).getTime();
      return [...rows.values()]
        .filter((row) => row.catalogVersion !== catalogVersion
          || row.status === 'pending'
          || (row.status === 'unavailable' && row.attempts <= 3 && row.nextAttemptAt && new Date(row.nextAttemptAt).getTime() <= at))
        .slice(0, limit)
        .map((row) => ({ ...row }));
    },
    async saveResult({ videoId, tags, catalogVersion = version, now = new Date() } = {}) {
      const row = { ...(rows.get(videoId) || {}), videoId, tags, status: 'done', catalogVersion, nextAttemptAt: null, checkedAt: now.toISOString(), updatedAt: now.toISOString() };
      rows.set(videoId, row);
      return { ...row };
    },
    async recordFailure({ videoId, catalogVersion = version, now = new Date(), retryAfterMs = VIDEO_AUTO_TAG_RETRY_MS } = {}) {
      const prev = rows.get(videoId) || { attempts: 0 };
      const row = {
        ...prev, videoId, status: 'unavailable', attempts: (prev.attempts || 0) + 1, catalogVersion,
        nextAttemptAt: new Date(new Date(now).getTime() + retryAfterMs).toISOString(), updatedAt: new Date(now).toISOString()
      };
      rows.set(videoId, row);
      return { ...row };
    }
  };
}

test('#2369 밤 배치: 문서에서는 영상 id만 뽑고 상한·원제목만 보낸다', async () => {
  const doc = {
    trees: [{
      id: 'tree-secret-name',
      title: '비밀 트리 이름',
      moments: [
        { id: 'm1', url: 'https://youtu.be/vidA0000001', title: '내가 고친 제목', note: '비밀 글' },
        { id: 'm2', url: 'https://www.youtube.com/watch?v=vidB0000002', title: '다른 고친 제목' },
        { id: 'm3', url: 'https://example.com/not-video' }
      ]
    }]
  };
  const ids = collectVideoIdsFromDoc(doc);
  assert.deepEqual([...ids].sort(), ['vidA0000001', 'vidB0000002']);
  assert.ok(!JSON.stringify([...ids]).includes('비밀'), '문서에서 제목·글·트리 이름은 뽑지 않는다');

  const titles = {
    vidA0000001: { title: '뉴진스 Super Shy 인기가요 무대', channelTitle: '원채널A' },
    vidB0000002: { title: '뉴진스 Super Shy 인기가요 무대', channelTitle: '원채널B' },
    vidC0000003: { title: '뉴진스 Super Shy 인기가요 무대', channelTitle: '원채널C' }
  };
  const sentBodies = [];
  const b14 = createFakeScoutDraftFetch({ mode: 'b14' });
  const fetchImpl = async (url, init) => {
    sentBodies.push(JSON.parse(init.body));
    return b14(url, init);
  };
  const repo = fakeAutoTagRepo();
  const now = new Date('2026-12-09T02:30:00.000Z');
  const result = await runVideoAutoTagsBatch({
    enabled: true,
    videoIds: ['vidA0000001', 'vidB0000002', 'vidC0000003'],
    repo, draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl,
    youtubeVideos: async (idsArg) => idsArg.map((id) => ({ videoId: id, ...titles[id] })),
    nightlyMax: 2, now: () => now
  });
  assert.equal(result.disabled, false);
  assert.equal(result.enqueued, 3);
  assert.equal(result.asked, 2, '하룻밤 상한 2개에서 멈춘다');
  assert.equal(result.saved, 2);
  assert.equal(sentBodies.length, 2);
  for (const body of sentBodies) {
    assert.equal(body.video.title, titles[body.video.id].title, 'AI에는 videos.list 원제목만 간다');
    assert.equal(body.video.channel, titles[body.video.id].channelTitle);
    const wireJson = JSON.stringify(body);
    assert.ok(!wireJson.includes('비밀 트리 이름'), '트리 이름은 보내지 않는다');
    assert.ok(!wireJson.includes('내가 고친 제목'), '회원이 고친 제목은 보내지 않는다');
    assert.ok(!wireJson.includes('subject'), '회원 id는 보내지 않는다');
  }
  assert.equal(repo.rows.get('vidC0000003').status, 'pending', '상한에 걸린 셋째 영상은 묻지 않았다');
  assert.ok(repo.rows.get('vidA0000001').tags.every((t) => /^(singer|song|stage):h[0-9a-f]{10}$/.test(t.key)));
});

test('#2369 밤 배치: 스위치가 꺼져 있으면 묻지 않고 attempts가 넘으면 다시 묻지 않는다', async () => {
  const past = new Date('2026-12-09T00:00:00.000Z').toISOString();
  const repo = fakeAutoTagRepo([
    { videoId: 'vidOld00001', status: 'unavailable', attempts: 4, nextAttemptAt: past }
  ]);
  let asks = 0;
  const fetchImpl = async () => { asks += 1; throw new Error('불러서는 안 된다'); };
  const youtubeVideos = async () => { asks += 1; throw new Error('불러서는 안 된다'); };
  const off = await runVideoAutoTagsBatch({
    enabled: false, videoIds: ['vidOld00001'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos
  });
  assert.equal(off.disabled, true);
  assert.equal(asks, 0, '스위치가 꺼져 있으면 아무것도 묻지 않는다');
  const on = await runVideoAutoTagsBatch({
    enabled: true, videoIds: ['vidOld00001'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos,
    now: () => new Date('2026-12-09T02:30:00.000Z')
  });
  assert.equal(on.asked, 0, 'attempts가 3을 넘은 행은 다시 묻지 않는다');
  assert.equal(asks, 0);
});

test('#2369 밤 배치: 실패하면 1분 뒤로 미루고 원제목이 없으면 묻지 않는다', async () => {
  const now = new Date('2026-12-09T02:30:00.000Z');
  const repo = fakeAutoTagRepo();
  let draftCalls = 0;
  const fetchImpl = async () => {
    draftCalls += 1;
    return createFakeScoutDraftFetch({ mode: 'unavailable' })();
  };
  const titles = { vidA0000001: { title: '뉴진스 Super Shy 인기가요 무대', channelTitle: '원채널A' } };
  const result = await runVideoAutoTagsBatch({
    enabled: true, videoIds: ['vidA0000001', 'vidX0000009'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl,
    youtubeVideos: async (idsArg) => idsArg.filter((id) => titles[id]).map((id) => ({ videoId: id, ...titles[id] })),
    nightlyMax: 10, now: () => now
  });
  assert.equal(result.failed, 2);
  assert.equal(result.noTitle, 1, '원제목이 없는 영상은 스카우트에 묻지 않는다');
  assert.equal(draftCalls, 1);
  const failedRow = repo.rows.get('vidA0000001');
  assert.equal(failedRow.status, 'unavailable');
  assert.equal(failedRow.attempts, 1);
  assert.equal(failedRow.nextAttemptAt, new Date(+now + VIDEO_AUTO_TAG_RETRY_MS).toISOString(), '실패하면 1분 뒤로 미룬다');
  assert.equal(parseNightlyMax(undefined), 30);
  assert.equal(parseNightlyMax('2'), 2);
  assert.equal(parseNightlyMax('0'), 30);
  assert.equal(parseNightlyMax('abc'), 30);
});

// #2369 (가): 가짜 창구로 계속 실패시켜도 네 번째 실패 뒤에는 다섯 번째로 묻지 않는다.
test('#2369 밤 배치: 실패를 거듭하면 attempts가 3을 넘어 다시 묻지 않는다', async () => {
  const repo = fakeAutoTagRepo();
  let draftCalls = 0;
  const fetchImpl = async () => {
    draftCalls += 1;
    return createFakeScoutDraftFetch({ mode: 'unavailable' })();
  };
  const youtubeVideos = async (idsArg) => idsArg.map((id) => ({
    videoId: id, title: '뉴진스 Super Shy 인기가요 무대', channelTitle: '원채널A'
  }));
  const base = new Date('2026-12-09T02:30:00.000Z');
  for (let round = 0; round < 4; round += 1) {
    const result = await runVideoAutoTagsBatch({
      enabled: true, videoIds: ['vidA0000001'], repo,
      draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos,
      nightlyMax: 10, now: () => new Date(+base + round * (VIDEO_AUTO_TAG_RETRY_MS + 1000))
    });
    assert.equal(result.asked, 1, round + 1 + '번째 밤에는 묻는다');
    assert.equal(result.failed, 1);
  }
  assert.equal(repo.rows.get('vidA0000001').attempts, 4);
  assert.equal(draftCalls, 4);
  const fifth = await runVideoAutoTagsBatch({
    enabled: true, videoIds: ['vidA0000001'], repo,
    draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl, youtubeVideos,
    nightlyMax: 10, now: () => new Date(+base + 10 * (VIDEO_AUTO_TAG_RETRY_MS + 1000))
  });
  assert.equal(fifth.asked, 0, 'attempts가 3을 넘으면 다섯 번째로 묻지 않는다');
  assert.equal(draftCalls, 4, '가짜 창구를 더 부르지 않는다');
});

// ---- 화면이 초안·상담 요청에 넣는 채널 (가짜 창구로 본문만 본다) ----

function scoutShellHarness(authorName, options = {}) {
  const doc = fakeDocument();
  if (options.docLang !== undefined) doc.documentElement = { lang: options.docLang };
  const els = new Map();
  const make = (id) => {
    const el = fakeEl({
      id, value: '', children: [],
      append(...kids) { for (const kid of kids) { if (kid && typeof kid === 'object') kid.parentNode = el; el.children.push(kid); } },
      replaceChildren(...kids) { el.children = []; el.append(...kids); },
      scrollIntoView() {}
    });
    els.set(id, el);
    return el;
  };
  for (const id of [
    'scout-url', 'scout-title-input', 'scout-tags', 'scout-start', 'scout-end', 'scout-emotion', 'scout-date',
    'scout-tree', 'scout-connect', 'scout-connection-mode', 'scout-note', 'scout-error', 'scout-duplicate', 'scout-duplicate-open',
    'scout-first-line', 'assist-box', 'assist-open', 'assist-chat', 'assist-messages', 'assist-waiting',
    'assist-cancel', 'assist-notice', 'assist-input', 'assist-send', 'assist-apply',
    'scout-form', 'scout-cancel', 'scout-ai-cancel', 'scout-panel', 'scout-ai-row', 'scout-ai-status',
    'scout-ai-tags', 'scout-ai-emotions', 'scout-new-tags-wrap', 'scout-new-tags', 'scout-ai-notice',
    'scout-ai-waiting', 'scout-ai-elapsed', 'scout-title-error', 'scout-connection-mode-row', 'write-panel'
  ]) make(id);
  const bodies = { draft: null, assist: null };
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes('/api/youtube/oembed')) {
      return { ok: true, json: async () => ({ title: '영상 제목', authorName, thumbnailUrl: '' }) };
    }
    if (u.includes('/api/vimeo/oembed')) {
      return { ok: true, json: async () => ({ videoId: '123456789', title: '비메오 영상 제목', authorName: '비메오 작가', thumbnailUrl: '', canonicalUrl: 'https://vimeo.com/123456789' }) };
    }
    if (u.includes('/api/tiktok/oembed')) {
      if (options.tiktokFail) return { ok: false, json: async () => ({ error: { code: 'tiktok_not_found' } }) };
      return { ok: true, json: async () => ({ videoId: '1234567890123456789', title: '틱톡 영상 제목', authorName: '틱톡 작가', thumbnailUrl: '' }) };
    }
    if (u.includes('/api/scout/draft')) {
      bodies.draft = JSON.parse(init.body);
      return { ok: true, json: async () => ({ status: 'ok', title: '', tags: [], new_tag_suggestions: [], emotions: [] }) };
    }
    if (u.endsWith('/api/ai-assist') && init?.body) {
      bodies.assist = JSON.parse(init.body);
      return { ok: false, json: async () => ({}) };
    }
    return { ok: false, json: async () => ({}) };
  };
  // 실제 LTMedia.describe와 같은 계약으로 푼다(media-rules 정본 한 벌).
  const describe = (url) => {
    const link = globalThis.LTMediaRules.parseMomentLink(url);
    if (!link.openUrl) return { ...link, kind: link.kind === 'none' ? 'none' : 'invalid', loadUrl: '' };
    return { ...link, loadUrl: link.loadUrl || '' };
  };
  const chosen = [];
  const openedEditor = [];
  const closedPanels = [];
  const applied = [];
  const api = createScoutDraft({
    $: (id) => els.get(id) || null,
    document: doc,
    describe,
    fetchImpl,
    listTrees: () => options.trees || [],
    getMember: () => ({ snapshot: () => ({ writable: true }), state: () => ({ trees: options.trees || [] }), apply: (...args) => { applied.push(args); return { treeId: args[2]?.treeId || 't1', momentId: 'm-new' }; } }),
    getSource: () => 'server',
    notify: () => {},
    panel: () => { els.get('scout-panel').open = true; },
    requestClose: (id) => { closedPanels.push(id); },
    choose: (treeId, momentId) => { chosen.push(treeId + ':' + momentId); },
    openEditor: (mode) => { openedEditor.push(mode); }
  });
  return { api, els, bodies, doc, chosen, openedEditor, closedPanels, applied };
}

async function waitForBody(getBody) {
  for (let i = 0; i < 300 && !getBody(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
}

test('스카우트 초안·상담 요청에 가져온 채널이 들어가고 없으면 빈 문자열이다', async () => {
  const withChannel = scoutShellHarness('테스트 채널');
  assert.equal(withChannel.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  await waitForBody(() => withChannel.bodies.draft);
  assert.equal(withChannel.bodies.draft?.video?.channel, '테스트 채널');
  assert.equal(withChannel.bodies.draft?.video?.title, '영상 제목');

  withChannel.els.get('assist-input').value = '이 영상 어때요?';
  withChannel.els.get('assist-send').dispatch('click', {});
  await waitForBody(() => withChannel.bodies.assist);
  assert.equal(withChannel.bodies.assist?.video?.channel, '테스트 채널');

  const noChannel = scoutShellHarness('');
  assert.equal(noChannel.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  await waitForBody(() => noChannel.bodies.draft);
  assert.equal(noChannel.bodies.draft?.video?.channel, '');
});

// #2645: 비메오 주소로 확인 창을 열면 서버 oEmbed 제목이 제목 칸에 채워진다. 허용 목록 밖 주소는 열리지 않는다.
test('#2645 비메오 확인 창은 oEmbed 제목을 채우고 허용 밖 주소는 막는다', async () => {
  const h = scoutShellHarness('테스트 채널');
  assert.equal(h.api.open({ url: 'https://vimeo.com/123456789' }), true);
  const titleEl = h.els.get('scout-title-input');
  for (let i = 0; i < 300 && !titleEl.value; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(titleEl.value, '비메오 영상 제목', '비메오 제목이 확인 창 제목 칸에 채워진다');
  assert.equal(h.els.get('scout-ai-notice').hidden, true, '제목을 받았으면 지원하지 않는다는 안내를 보이지 않는다');
  // 허용 목록 밖 주소(vimeo.com 사칭)는 oEmbed 제목으로 채워지지 않는다 — 서버 허용 목록 차단은 tests/vimeo-oembed.test.mjs가 본다.
  assert.equal(h.api.open({ url: 'https://vimeo.com.evil.example/123456789' }), true, '일반 링크로는 확인 창이 열린다');
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.equal(titleEl.value, '', '허용 목록 밖 주소는 비메오 제목으로 채워지지 않는다');
  assert.equal(h.els.get('scout-ai-notice').hidden, false, '못 받는 링크는 직접 채우라는 안내를 보인다');
});

// #2660: 틱톡 주소로 확인 창을 열면 서버 oEmbed 제목이 제목 칸에 채워진다. 못 받으면 지금처럼 안내를 보인다.
test('#2660 틱톡 확인 창은 oEmbed 제목을 채우고 못 받으면 안내를 보인다', async () => {
  const url = 'https://www.tiktok.com/@tester/video/1234567890123456789';
  const h = scoutShellHarness('테스트 채널');
  assert.equal(h.api.open({ url }), true);
  const titleEl = h.els.get('scout-title-input');
  for (let i = 0; i < 300 && !titleEl.value; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(titleEl.value, '틱톡 영상 제목', '틱톡 제목이 확인 창 제목 칸에 채워진다');
  assert.equal(h.els.get('scout-ai-notice').hidden, true, '제목을 받았으면 안내를 보이지 않는다');

  const failing = scoutShellHarness('테스트 채널', { tiktokFail: true });
  assert.equal(failing.api.open({ url }), true);
  const failTitle = failing.els.get('scout-title-input');
  for (let i = 0; i < 300 && failing.els.get('scout-ai-notice').hidden; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(failTitle.value, '틱톡 영상', '못 받으면 주소 대신 읽을 수 있는 기본 제목을 채운다(#2672)');
  assert.equal(failing.els.get('scout-ai-notice').hidden, false, '못 받으면 직접 채우라는 안내를 보인다');
});

// #2672: 확인 창에서 주소를 직접 바꾸면(change까지 기다리지 않고) 제목을 받아 채우고, 저장할 때 조회 중이면 기다린다.
// 비메오로 저장하면 빠른 추가와 같은 저장 칸(platform·videoId·표지 정보)이 실린다.
test('#2672 확인 창 수동 입력은 제목을 채우고 저장은 조회 완료를 기다린다', async () => {
  const h = scoutShellHarness('테스트 채널');
  assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  const titleEl = h.els.get('scout-title-input');
  for (let i = 0; i < 300 && !titleEl.value; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(titleEl.value, '영상 제목');
  const urlEl = h.els.get('scout-url');
  urlEl.value = 'https://vimeo.com/123456789';
  urlEl.dispatch('input', {});
  for (let i = 0; i < 400 && titleEl.value !== '비메오 영상 제목'; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(titleEl.value, '비메오 영상 제목', 'change 없이 input만으로 제목을 받아 채운다');
  // 조회가 막 시작된 직후 저장을 눌러도 기다리고 나서 저장한다.
  urlEl.value = 'https://www.tiktok.com/@tester/video/1234567890123456789';
  urlEl.dispatch('change', {});
  h.els.get('scout-form').dispatch('submit', {});
  for (let i = 0; i < 400 && !h.applied.length; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(h.applied.length, 1, '조회가 끝나면 저장된다');
  const raw = h.applied[0][1];
  assert.equal(raw.title, '틱톡 영상 제목', '기다린 제목이 저장 제목으로 실린다');
  assert.deepEqual([raw.platform, raw.videoId], ['tiktok', '1234567890123456789'], '틱톡 저장 칸이 실린다');
  assert.equal(raw.mediaMetadata?.title, '틱톡 영상 제목');
});

test('#2380 상담 locale은 저장된 사전 언어·?lang·문서 lang 순이고 허용 밖이면 보이지 않는다', async () => {
  const savedLocation = globalThis.location;
  const savedStorage = globalThis.localStorage;
  const setGlobals = ({ query = '', stored } = {}) => {
    globalThis.location = { search: query };
    if (stored === undefined) {
      try { delete globalThis.localStorage; } catch { globalThis.localStorage = undefined; }
    } else {
      globalThis.localStorage = { getItem: () => stored };
    }
  };
  const askAssist = async (options) => {
    const h = scoutShellHarness('테스트 채널', options);
    assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
    await waitForBody(() => h.bodies.draft);
    h.els.get('assist-input').value = '이 영상 어때요?';
    h.els.get('assist-send').dispatch('click', {});
    await waitForBody(() => h.bodies.assist);
    return h.bodies.assist;
  };
  try {
    setGlobals({ stored: undefined, query: '' });
    assert.equal((await askAssist({ docLang: 'ko' }))?.locale, 'ko');

    setGlobals({ stored: 'en-US', query: '?lang=ja' });
    assert.equal((await askAssist({ docLang: 'ko' }))?.locale, 'en', '저장된 사전 언어가 ?lang보다 먼저다');

    setGlobals({ stored: undefined, query: '?lang=ja-JP' });
    assert.equal((await askAssist({ docLang: 'ko' }))?.locale, 'ja');

    setGlobals({ stored: undefined, query: '' });
    assert.equal((await askAssist({ docLang: 'th-TH' }))?.locale, 'th');

    setGlobals({ stored: undefined, query: '?lang=fr' });
    const outside = await askAssist({ docLang: 'fr' });
    assert.equal('locale' in outside, false, 'ko·en·ja·th 밖이면 locale을 보내지 않는다');
  } finally {
    if (savedLocation === undefined) { try { delete globalThis.location; } catch { globalThis.location = undefined; } }
    else globalThis.location = savedLocation;
    if (savedStorage === undefined) { try { delete globalThis.localStorage; } catch { globalThis.localStorage = undefined; } }
    else globalThis.localStorage = savedStorage;
  }
});

// #823 운영 관측: 쇼츠 주소 세 모양도 같은 길로 가고 지원하지 않는 링크 안내가 뜨지 않는다.
test('#823 쇼츠 주소 세 모양은 스카우트 초안 길로 가고 안내가 뜨지 않는다', async () => {
  const realDescribe = (url) => {
    const link = globalThis.LTMediaRules.parseMomentLink(url);
    if (!link.openUrl) return { ...link, kind: link.kind === 'none' ? 'none' : 'invalid', loadUrl: '' };
    return { ...link, loadUrl: link.loadUrl || '' };
  };
  for (const url of [
    'https://www.youtube.com/shorts/abcdefghijk',
    'https://m.youtube.com/shorts/abcdefghijk',
    'https://youtu.be/abcdefghijk'
  ]) {
    const parsed = parseQuickUrl(url, realDescribe);
    assert.equal(parsed.status, 'ok', url);
    assert.equal(parsed.kind, 'youtube', url);
    assert.equal(parsed.videoId, 'abcdefghijk', url);
    assert.equal(youtubeVideoId(url), 'abcdefghijk', url);

    const h = scoutShellHarness('테스트 채널');
    assert.equal(h.api.open({ url }), true, url);
    await waitForBody(() => h.bodies.draft);
    assert.equal(h.bodies.draft?.video?.id, 'abcdefghijk', url);
    assert.equal(h.bodies.draft?.video?.title, '영상 제목', url);
    assert.equal(h.bodies.draft?.video?.channel, '테스트 채널', url);
    assert.equal(h.els.get('scout-ai-notice').hidden, true, url);
  }
});

// #2369 PR1: 자동 태그 읽기 API — 로그인·11자 id·done 행만·빈 표는 빈 목록·제한 10초 10회.
test('#2369 자동 태그 읽기는 done 행만 돌려주고 형식이 아닌 id는 버린다', async () => {
  const wire = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const repo = {
    async getMany(ids) {
      const out = new Map();
      if (ids.includes('vidA0000001')) out.set('vidA0000001', { status: 'done', tags: [wire, { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }] });
      if (ids.includes('vidB0000002')) out.set('vidB0000002', { status: 'pending', tags: [wire] });
      return out;
    }
  };
  const h = createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo });
  const r = await h({
    path: '/api/video-auto-tags', method: 'POST',
    body: JSON.stringify({ video_ids: ['vidA0000001', 'vidB0000002', '짧음', 'vidA0000001', 42, 'vidA0000001x'] })
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { tags: { vidA0000001: [wire] } }, 'pending 행과 계약 밖 id는 없다');
  const empty = await createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo: null })({
    path: '/api/video-auto-tags', method: 'POST', body: JSON.stringify({ video_ids: ['vidA0000001'] })
  });
  assert.deepEqual(empty.body, { tags: {} }, '저장소가 없으면 빈 목록이고 오류가 아니다');
  assert.deepEqual(validVideoIds(['vidA0000001', 'a'.repeat(11), 'vidA0000001']), ['vidA0000001', 'a'.repeat(11)]);
  assert.equal(validVideoIds(Array.from({ length: 60 }, (_, i) => 'v' + String(i).padStart(10, '0'))).length, 50, '50개에서 자른다');
  assert.deepEqual(REQUEST_RATE_LIMITS.videoAutoTagsRead.account, [
    { limit: 10, windowMs: 10_000 }, { limit: 30, windowMs: 60_000 }
  ]);
});

test('#2369 자동 태그 읽기 제한: 10초에 10회를 넘으면 429다', async () => {
  const rateLimiter = createRateLimiter({ now: () => 1700000000000 });
  const h = createVideoAutoTagsReadHandler({ authenticate: auth, productId: 'lovetree', repo: null, rateLimiter });
  const call = () => h({ path: '/api/video-auto-tags', method: 'POST', body: JSON.stringify({ video_ids: [] }) });
  for (let i = 0; i < 10; i += 1) assert.equal((await call()).status, 200);
  const limited = await call();
  assert.equal(limited.status, 429);
  assert.equal(limited.body.error.code, 'rate_limited');
  assert.ok(Number(limited.headers['retry-after']) >= 1);
});

// #2369 PR1: 공개 투영 — 자동 태그는 세 칸만 붙고 회원 정보·내부 id는 새지 않는다.
test('#2369 공개 투영은 자동 태그만 붙이고 회원 정보는 내지 않는다', async () => {
  const wire = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const secret = {
    id: 'm1', parentId: null, title: '공개 순간', url: 'https://youtu.be/vidA0000001',
    keywords: ['가수:ILLIT'], subjectId: 'secret-subject-1', email: 'secret@example.test',
    scoutDraft: { editedFields: ['tags'], draftStatus: 'partial' }
  };
  const out = projectPublicMoment(secret, new Set(['m1']), [
    wire,
    { key: 'song:h0000000000', type: 'song', label: '가짜', extra: '버려짐' },
    { key: '노래:Super Shy', type: '노래', label: 'Super Shy' }
  ]);
  assert.deepEqual(out.autoTags, [wire]);
  assert.deepEqual(Object.keys(out.autoTags[0]).sort(), ['key', 'label', 'type']);
  assert.ok(Object.keys(out).every((key) => PUBLIC_MOMENT_FIELDS.includes(key)), '허용 칸만 나간다: ' + Object.keys(out).join(','));
  const serialized = JSON.stringify(out);
  assert.ok(!serialized.includes('secret-subject'), '회원 id가 없다');
  assert.ok(!serialized.includes('example.test'), '이메일이 없다');
  assert.ok(!serialized.includes('editedFields'), '초안 기록이 없다');
  assert.ok(!('autoTags' in projectPublicMoment(secret, new Set(['m1']))), '자동 태그를 넘기지 않으면 칸이 없다');

  const repo = {
    async getMany() {
      return new Map([
        ['vidA0000001', { status: 'done', tags: [wire] }],
        ['vidB0000002', { status: 'unavailable', tags: [wire] }]
      ]);
    }
  };
  const tree = {
    id: 't1', subject: '시험 트리', moments: [
      secret,
      { ...secret, id: 'm2', url: 'https://youtu.be/vidB0000002', keywords: [] }
    ]
  };
  const autoTags = await loadAutoTagsForMoments(repo, tree.moments);
  const projected = projectPublicTree(tree, null, autoTags);
  assert.deepEqual(projected.moments[0].autoTags, [wire]);
  assert.equal('autoTags' in projected.moments[1], false, '끝나지 않은 행은 붙지 않는다');
  assert.deepEqual(cleanPublicAutoTags([{ ...wire, subjectId: 'x' }]), [], '추가 칸이 있는 항목은 버려진다');
});

// #2369 PR2: 화면 가져오기 — 세션 캐시, 실패는 빈 목록, 잘못된 모양은 버린다.
test('#2369 화면 가져오기는 세션 캐시를 쓰고 실패하면 빈 목록이다', async () => {
  clearVideoAutoTagsCache();
  const wire = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  let calls = 0;
  const fakeFetch = async (url, init) => {
    calls += 1;
    assert.equal(url, '/api/video-auto-tags');
    assert.deepEqual(JSON.parse(init.body), { video_ids: ['vidA0000001', 'vidB0000002'] });
    return { ok: true, async json() { return { tags: { vidA0000001: [wire, { key: 'bad', type: 'song', label: '나쁨' }] } }; } };
  };
  const first = await fetchVideoAutoTags(['vidA0000001', 'vidB0000002', '짧음'], fakeFetch);
  assert.equal(calls, 1, '없는 영상만 한 번에 묻는다');
  assert.deepEqual(first.get('vidA0000001'), [wire]);
  assert.deepEqual(first.get('vidB0000002'), []);
  assert.deepEqual(cachedVideoAutoTags('vidA0000001'), [wire]);
  await fetchVideoAutoTags(['vidA0000001'], fakeFetch);
  assert.equal(calls, 1, '세션 안에서 다시 묻지 않는다');
  const failed = await fetchVideoAutoTags(['vidC0000003'], async () => ({ ok: false, status: 503, async json() { return {}; } }));
  assert.deepEqual(failed.get('vidC0000003'), [], '실패하면 빈 목록(자동 칩 없음)이다');
  assert.deepEqual(cleanAutoTags([wire, { ...wire, extra: 1 }]), [wire]);
  clearVideoAutoTagsCache();
});

// #2369 후속: 노래 태그가 같은 노래 묶음 자격을 얻는 조건 — 제목(정규화 뒤)에 곡명이 들어 있을 때만,
// 장르·일반 단어(POP·K-POP·MV·Live)는 제목에 있어도 묶지 않고, 'POP!'처럼 표기까지 제목에 있는 곡명은 살린다.
// 저장된 태그는 바꾸지 않는다(읽는 쪽에서 거른다).
test('#2369 노래 태그는 제목에 들어 있을 때만 같은 노래 묶음 자격이 된다', () => {
  assert.equal(songTagGroupable('Super Shy', 'NewJeans Super Shy Official MV'), true, '제목에 곡명이 그대로 있다');
  assert.equal(songTagGroupable('super shy.', '뉴진스 SUPER SHY 무대'), true, '표기 차이(대문자·마침표)는 정규화로 같다');
  assert.equal(songTagGroupable('Magnetic', 'ILLIT 무대 모음'), false, '제목에 없는 곡명은 묶지 않는다');
  assert.equal(songTagGroupable('POP', 'K-POP 댄스 메들리 POP'), false, '장르 단어 POP은 제목에 있어도 묶지 않는다');
  assert.equal(songTagGroupable('K-POP', 'K-POP 무대'), false, '장르 단어 K-POP은 묶지 않는다');
  assert.equal(songTagGroupable('MV', 'Super Shy MV'), false, '영상 표시 MV는 묶지 않는다');
  assert.equal(songTagGroupable('Live', '콘서트 Live 실황'), false, '일반 단어 Live는 묶지 않는다');
  assert.equal(songTagGroupable('Official', 'Official Video'), false, '일반 단어 Official은 묶지 않는다');
  assert.equal(songTagGroupable('POP!', '방탄소년단 POP! 무대'), true, 'POP!은 제목 표기까지 같으면 실제 곡명으로 산다');
  assert.equal(songTagGroupable('POP!', 'POP 메들리'), false, 'POP!은 제목에 POP!으로 없으면 묶지 않는다');
  assert.equal(songTagGroupable('Sup', 'Super Shy 무대'), false, '낱말 일부만 제목에 있어도 묶지 않는다');
  assert.equal(songTagGroupable('슈퍼', '슈퍼샤이 무대'), false, '한글 낱말 일부만 있어도 묶지 않는다');
  assert.equal(songTagGroupable('Super Shy', ''), false, '영상 제목이 없으면 자격을 판단할 수 없어 묶지 않는다');
  assert.equal(songTagGroupable('', 'Super Shy 무대'), false, '빈 곡명은 묶지 않는다');
});

test('#2369 묶음 걸름은 노래만 제목으로 거르고 가수·무대 태그는 그대로 둔다', () => {
  const singer = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const song = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  const pop = { key: b14WireKey('song', '노래:POP'), type: 'song', label: 'POP' };
  const stage = { key: b14WireKey('stage', '무대:인기가요'), type: 'stage', label: '인기가요' };
  assert.deepEqual(
    groupableAutoTags([singer, song, pop, stage], 'ILLIT Magnetic 인기가요 무대'),
    [singer, song, stage],
    '제목에 있는 Magnetic은 살고 장르 단어 POP은 빠진다'
  );
  assert.deepEqual(groupableAutoTags([singer, song], ''), [singer], '제목이 없어도 가수는 남고 노래는 빠진다');
  assert.deepEqual(groupableAutoTags(null, 'Magnetic'), [], '목록이 없으면 빈 목록이다');
});

test('#2369 공개 읽기는 자격 없는 노래 태그를 거르고 저장값은 그대로 둔다', async () => {
  const singer = { key: b14WireKey('singer', '가수:ILLIT'), type: 'singer', label: 'ILLIT' };
  const pop = { key: b14WireKey('song', '노래:POP'), type: 'song', label: 'POP' };
  const song = { key: b14WireKey('song', '노래:Magnetic'), type: 'song', label: 'Magnetic' };
  const stored = [singer, pop, song];
  const repo = {
    async getMany() {
      return new Map([
        ['vidA0000001', { status: 'done', tags: stored }]
      ]);
    }
  };
  const moments = [{
    id: 'm1', url: 'https://youtu.be/vidA0000001', title: '내가 고친 제목',
    mediaMetadata: { title: 'ILLIT Magnetic K-POP 무대' }
  }];
  const autoTags = await loadAutoTagsForMoments(repo, moments);
  assert.deepEqual(autoTags.get('vidA0000001'), [singer, song], '영상 제목으로 거르면 POP만 빠진다');
  assert.deepEqual(stored, [singer, pop, song], '저장된 자동 태그는 바뀌지 않는다');
});

// ---- 채널이 빈 요청은 서버가 넘겨받은 공용 클라이언트로 채운다(없으면 빈 문자열 그대로) ----

test('채널이 비면 채워서 창구에 보내고, 있으면 유튜브를 부르지 않는다', async () => {
  const sent = [];
  const upstream = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, async json() { return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } };
  };
  let videoCalls = 0;
  const fakeClient = {
    videos: async (ids) => {
      videoCalls += 1;
      assert.deepEqual(ids, ['abcdefghijk']);
      return [{ channelTitle: '채워진 채널' }];
    }
  };
  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: upstream, client: fakeClient });
  const empty = { video: { id: 'abcdefghijk', title: '뉴진스 Super Shy 인기가요 무대', channel: '' }, known_tags: [] };
  assert.equal((await h(req(empty))).body.status, 'ok');
  assert.equal(videoCalls, 1);
  assert.equal(sent[0].video.channel, '채워진 채널');
  const filled = { video: { ...empty.video, channel: '이미 있는 채널' }, known_tags: [] };
  assert.equal((await h(req(filled))).body.status, 'ok');
  assert.equal(videoCalls, 1, '채널이 있으면 유튜브를 부르지 않는다');
  assert.equal(sent[1].video.channel, '이미 있는 채널');
});

test('캐시 적중이면 유튜브 단위를 쓰지 않고, 채우지 못하면 빈 문자열 안내로 끝난다', async () => {
  let googleCalls = 0;
  const googleFetch = async () => {
    googleCalls += 1;
    return {
      ok: true, status: 200,
      async json() {
        return { items: [{ id: 'abcdefghijk', snippet: { title: '제목', channelTitle: '실제 채널', publishedAt: '2024-01-01T00:00:00Z', thumbnails: {} }, contentDetails: { duration: 'PT1M' } }] };
      }
    };
  };
  const client = createYoutubeDataClient({ fetchImpl: googleFetch, apiKey: '시험키' });
  const upstream = async () => ({ ok: true, status: 200, async json() { return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } });
  const h = createScoutDraftHandler({ authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k', fetchImpl: upstream, client });
  const body = { video: { id: 'abcdefghijk', title: '제목', channel: '' }, known_tags: [] };
  assert.equal((await h(req(body))).body.status, 'ok');
  assert.equal(client.usage().kinds.videos.units, 1, '빈 채널은 1단위만 쓴다');
  assert.equal(googleCalls, 1);
  assert.equal((await h(req(body))).body.status, 'ok');
  assert.equal(client.usage().kinds.videos.units, 1, '캐시 적중이면 단위를 쓰지 않는다');
  assert.equal(client.usage().kinds.videos.cacheHits, 1);
  assert.equal(googleCalls, 1);

  // 채우기 실패 + 창구 거절이면 지금과 같은 unavailable 안내로 끝난다(흐름을 막지 않는다).
  const failing = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k',
    fetchImpl: async () => ({ ok: false, status: 422, async json() { return { error: { code: 'scout_request_invalid', errors: [{ field: 'video.channel' }] } }; } }),
    client: { videos: async () => { throw new Error('down'); } }
  });
  assert.equal((await failing(req(body))).body.status, 'unavailable');
});

// ---- #823: 후보 보강 — tooLong 유령 후보 제외와 사이트 전체 가수·노래 후보 ----

test('#823: 너무 긴 제목 제안은 raw가 없어 후보에 넣지 않는다', () => {
  const longTitle = '가나다라마바사아자차카타파하거너더러머버서어저처커터퍼허';
  const list = scoutTagCandidateList({ title: longTitle, channel: '', knownTags: [] });
  assert.ok(list.every((c) => typeof c.key === 'string' && c.key.length > 0), '빈 key 후보가 없어야 한다');
  assert.equal(list.length, 0);
});

test('#823: 사이트 태그는 제목·채널에 이름이 든 가수·노래만 후보가 된다', () => {
  const rows = [
    { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
    { key: '노래:마그네틱', type: '노래', label: '마그네틱' },
    { key: '가수:다른가수', type: '가수', label: '다른가수' },
    { key: '무대:뮤직뱅크', type: '무대', label: '뮤직뱅크' },
    { key: '가수:ILLIT', type: 'singer', label: 'illit' },
  ];
  const out = siteTagCandidatesFromRows(rows, 'ILLIT 마그네틱 뮤직비디오', '');
  assert.deepEqual(out.map((c) => c.key), ['가수:ILLIT', '노래:마그네틱']);
  const own = [{ key: '가수:ILLIT', type: '가수', label: 'ILLIT' }];
  assert.deepEqual(siteTagCandidatesFromRows(rows, 'ILLIT 마그네틱', '', own).map((c) => c.key), ['노래:마그네틱']);
});

test('#823: 회원 후보가 없어도 사이트 태그로 후보가 생겨 창구 답이 원래 태그로 돌아온다', async () => {
  const sent = [];
  const upstream = async (url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    const illit = body.tag_candidates.find((c) => c.label === 'ILLIT');
    return {
      ok: true, status: 200,
      async json() {
        return {
          title: '', emotions: [], status: 'ok',
          tags: illit ? [{ key: illit.key, type: illit.type, label: 'ILLIT' }] : [],
          new_tag_suggestions: [],
        };
      },
    };
  };
  const h = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k',
    fetchImpl: upstream,
    siteTagsProvider: async () => [
      { key: '가수:ILLIT', type: '가수', label: 'ILLIT' },
      { key: '노래:마그네틱', type: '노래', label: '마그네틱' },
    ],
  });
  const res = await h(req({ video: { id: 'abcdefghijk', title: 'ILLIT 마그네틱 뮤직비디오', channel: '채널' }, known_tags: [] }));
  assert.equal(res.body.status, 'ok');
  assert.ok(sent[0].tag_candidates.some((c) => c.label === 'ILLIT' && /^singer:h[0-9a-f]{10}$/.test(c.key)), '사이트 가수가 해시 key 후보로 간다');
  assert.ok(res.body.tags.includes('가수:ILLIT'), JSON.stringify(res.body.tags));

  // 사이트 태그를 못 불러와도 회원 후보 흐름은 막히지 않는다.
  const broken = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k',
    fetchImpl: upstream,
    siteTagsProvider: async () => { throw new Error('down'); },
  });
  assert.equal((await broken(req({ video: { id: 'abcdefghijk', title: '제목만 있는 영상', channel: '' }, known_tags: [] }))).status, 200);
});

test('#823: 이미 태그 후보 칸에 있는 태그는 새 태그 제안에서 빠진다', () => {
  const tagsText = '가수:ILLIT\n노래:마그네틱';
  assert.deepEqual(visibleScoutSuggestions(['ILLIT', '마그네틱', '새노래'], tagsText), ['새노래']);
  assert.deepEqual(visibleScoutSuggestions(['가수:ILLIT', 'newJeans'], tagsText), ['newJeans']);
  assert.deepEqual(visibleScoutSuggestions(['ILLIT', 'illit'], ''), ['ILLIT']);
  assert.deepEqual(visibleScoutSuggestions([], tagsText), []);
});

// ---- #2450: 제목의 대문자 일반 단어는 근거 없이 가수 후보로 단정하지 않는다 ----

test('#2450 일반 영어 단어는 빼고 근거 있는 실제 가수는 후보에 남긴다', () => {
  for (const word of ['SONOROUS', 'JELLO']) {
    const out = scoutTagCandidateList({ title: word + ' #shorts', channel: '영상 모음', knownTags: [] });
    assert.equal(out.some((c) => c.type === '가수' && c.label === word), false, word);
  }
  const cases = [
    { title: 'BTS - Dynamite', artist: 'BTS' },
    { title: 'IVE - LOVE DIVE', artist: 'IVE' },
    { title: 'ILLIT - Magnetic', artist: 'ILLIT' },
    { title: 'aespa - Drama', artist: 'aespa', knownTags: ['가수:aespa'] },
    { title: 'BTS (방탄소년단) FIRE Official MV', artist: 'BTS' },
  ];
  for (const { title, artist, knownTags = [] } of cases) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags });
    assert.ok(out.some((c) => c.type === '가수' && c.label === artist), title + ': ' + JSON.stringify(out));
  }
});

test('#2450 괄호 설명은 가수 근거가 아니고 실제 병기만 근거다', () => {
  for (const [title, word] of [
    ['SONOROUS (모음) #shorts', 'SONOROUS'],
    ['JELLO (커버)', 'JELLO'],
    ['SONOROUS (직캠)', 'SONOROUS'],
    ['JELLO (라이브)', 'JELLO'],
    ['SONOROUS (교차편집)', 'SONOROUS'],
  ]) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    assert.equal(out.some((c) => c.type === '가수' && c.label === word), false, title + ': ' + JSON.stringify(out));
  }
  for (const [title, artist] of [
    ['BTS (방탄소년단) FIRE Official MV', 'BTS'],
    ['방탄소년단(BTS) FIRE Official MV', 'BTS'],
    ['아이유 (IU) 좋은날', 'IU'],
    ['IU (아이유) 좋은날', 'IU'],
    ['뉴진스 (NewJeans) How Sweet', 'NewJeans'],
  ]) {
    const out = scoutTagCandidateList({ title, channel: '', knownTags: [] });
    assert.ok(out.some((c) => c.type === '가수' && c.label === artist), title + ': ' + JSON.stringify(out));
  }
});

// ---- #2450 쇼츠: 해시태그 곡명에서 노래 후보를 뽑고 일반 해시태그는 곡으로 치지 않는다 ----

test('#2450 쇼츠 해시태그 곡명이 노래 후보가 되고 가수·일반 해시태그는 곡이 아니다', () => {
  const pick = (title, knownTags = []) => scoutTagCandidateList({ title, channel: '', knownTags });
  const songsOf = (list) => list.filter((c) => c.type === '노래').map((c) => c.label);

  assert.deepEqual(songsOf(pick('#Supernova #aespa')), ['Supernova']);
  assert.deepEqual(songsOf(pick('카리나 직캠 #슈퍼노바')), ['슈퍼노바']);
  assert.deepEqual(songsOf(pick('#Supernova #shorts #직캠 #fancam #챌린지 #POP #Live')), ['Supernova']);
  assert.deepEqual(songsOf(pick('#ILLIT #Magnetic')), ['Magnetic'], '가수 해시태그는 곡이 아니다');
  assert.ok(!songsOf(pick('#aespa')).includes('aespa'), '가수 이름 해시태그는 곡으로 치지 않는다');
});

test('#2450 쇼츠 챌린지 꼬리말은 곡명에 섞이지 않고 곡이 없으면 만들지 않는다', () => {
  const songsOf = (list) => list.filter((c) => c.type === '노래').map((c) => c.label);
  const challenge = scoutTagCandidateList({ title: 'ILLIT 마그네틱 챌린지 #shorts', channel: '', knownTags: [] });
  assert.deepEqual(songsOf(challenge), ['마그네틱']);
  const noSong = scoutTagCandidateList({ title: '오늘의 카리나 #shorts', channel: '', knownTags: [] });
  assert.deepEqual(songsOf(noSong), [], '곡명이 없으면 노래 태그를 만들지 않는다');
});

test('#2450 사이트에 있는 노래 태그와 맞는 해시태그는 노래 후보로 우선한다', async () => {
  const rows = [
    { key: '노래:Supernova', type: '노래', label: 'Supernova' },
    { key: '가수:aespa', type: '가수', label: 'aespa' },
  ];
  const fromSite = siteTagCandidatesFromRows(rows, '#Supernova #aespa', '');
  assert.ok(fromSite.some((c) => c.type === '노래' && c.label === 'Supernova'), JSON.stringify(fromSite));

  const sent = [];
  const upstream = async (url, init) => {
    sent.push(JSON.parse(init.body));
    return { ok: true, status: 200, async json() { return { title: '', tags: [], new_tag_suggestions: [], emotions: [], status: 'ok' }; } };
  };
  const h = createScoutDraftHandler({
    authenticate: auth, productId: 'lovetree', draftUrl: 'https://draft.example/', draftKey: 'k',
    fetchImpl: upstream,
    siteTagsProvider: async () => rows,
  });
  const res = await h(req({ video: { id: 'abcdefghijk', title: '#Supernova #aespa', channel: '' }, known_tags: [] }));
  assert.equal(res.body.status, 'ok');
  const supernovaSongs = sent[0].tag_candidates.filter((c) => c.type === 'song' && c.label === 'Supernova');
  assert.equal(supernovaSongs.length, 1, '해시태그 곡 후보가 중복 없이 하나만 간다: ' + JSON.stringify(sent[0].tag_candidates));
});

test('#2450 AI의 새 가수 말은 자동 태그가 아니라 새 태그 제안으로만 남는다', () => {
  const out = sanitizeScoutDraft({ title: 'JELLO', tags: ['가수:JELLO'], new_tag_suggestions: ['JELLO'], emotions: [], status: 'ok' }, []);
  assert.deepEqual(out.tags, [], '후보 밖 가수 태그는 확정하지 않는다');
  assert.deepEqual(out.new_tag_suggestions, ['JELLO']);
  assert.deepEqual(visibleScoutSuggestions(out.new_tag_suggestions, ''), ['JELLO'], '새 태그는 눌러서 고르는 제안으로 보인다');
});

test('#2535 B7: 겹치는 순간이 있으면 하나 더 생긴다고 적고 기존 순간 열기 단추가 보인다', async () => {
  const trees = [{ id: 'tree-1', title: '시험 트리', moments: [{ id: 'moment-1', title: '기존 순간', url: 'https://www.youtube.com/watch?v=abcdefghijk' }] }];
  const h = scoutShellHarness('테스트 채널', { trees });
  assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  await waitForBody(() => h.bodies.draft);
  for (let i = 0; i < 100 && h.els.get('scout-duplicate').hidden; i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(h.els.get('scout-duplicate').hidden, false, '겹침 안내가 보인다');
  assert.match(h.els.get('scout-duplicate').textContent, /하나 더 생겨요/, '그대로 담으면 하나 더 생긴다고 분명히 적는다');
  const openBtn = h.els.get('scout-duplicate-open');
  assert.equal(openBtn.hidden, false, '기존 순간 열기 단추가 보인다');
  openBtn.dispatch('click', {});
  assert.deepEqual(h.chosen, ['tree-1:moment-1'], '기존 순간을 연다');
  assert.deepEqual(h.openedEditor, ['edit']);
  assert.deepEqual(h.closedPanels, ['scout-panel', 'write-panel']);
});

