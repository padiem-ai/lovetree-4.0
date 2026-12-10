// #1316 1단계: 댓글 시간 표시·근처 묶음·설명 챕터를 글만으로 후보로 만든다.
// 외부 호출 없이 입력 글만으로 계약(초 변환·묶음 순서·챕터·엉뚱한 글 거부)을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCommentTimes,
  clusterTimes,
  parseDescriptionChapters,
  buildSceneCandidates,
  createSceneCandidatesHandler,
  SCENE_FEATURE_DAILY_UNIT_CAP,
  SCENE_MEMBER_DAILY_LIMIT
} from '../server/youtube-scene-candidates.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { createUnlimitedResolver } from '../server/member-tier.js';
import { ApiError } from '../server/errors.js';

test('댓글 글에서 시간 표시를 순서대로 초로 뽑는다', () => {
  assert.deepEqual(extractCommentTimes('2:13 여기 최고'), [133]);
  assert.deepEqual(extractCommentTimes('처음엔 0:07, 나중에 1:02:13 꼭 봐'), [7, 3733]);
  assert.deepEqual(extractCommentTimes('(12:05)부터 다시'), [725]);
  assert.deepEqual(extractCommentTimes('12:00:00 끝'), [43200]);
});

test('시간 표시가 엉뚱한 글은 후보가 되지 않는다', () => {
  assert.deepEqual(extractCommentTimes('16:9 영상이랑 4:3 비교'), []);
  assert.deepEqual(extractCommentTimes('2026:12:09에 올라온 영상'), []);
  assert.deepEqual(extractCommentTimes('1:60초나 12:00:01은 잘못된 표시'), []);
  assert.deepEqual(extractCommentTimes('1:2:3:4는 형식이 아니다'), []);
  assert.deepEqual(extractCommentTimes('시간 없는 평범한 댓글'), []);
  assert.deepEqual(extractCommentTimes(''), []);
  assert.deepEqual(extractCommentTimes(null), []);
  assert.deepEqual(extractCommentTimes(undefined), []);
  assert.deepEqual(extractCommentTimes(133), []);
});

test('가까운 시간은 한 묶음이 되고 많이 언급된 순서로 정렬된다', () => {
  const candidates = clusterTimes([600, 133, 140, 605, 150, 900]);
  assert.deepEqual(candidates, [
    { startSeconds: 133, lastSeconds: 150, mentions: 3 },
    { startSeconds: 600, lastSeconds: 605, mentions: 2 },
    { startSeconds: 900, lastSeconds: 900, mentions: 1 }
  ]);
});

test('묶음 기준 너머는 새 묶음이 되고 기준과 횟수·길이를 줄 수 있다', () => {
  assert.deepEqual(clusterTimes([100, 130, 161]), [
    { startSeconds: 100, lastSeconds: 130, mentions: 2 },
    { startSeconds: 161, lastSeconds: 161, mentions: 1 }
  ]);
  assert.deepEqual(clusterTimes([100, 130, 161], { minMentions: 2 }), [
    { startSeconds: 100, lastSeconds: 130, mentions: 2 }
  ]);
  assert.equal(clusterTimes([100, 130, 161], { limit: 1 }).length, 1);
  assert.deepEqual(clusterTimes(null), []);
  assert.deepEqual(clusterTimes(['133', -1, 12.5]), []);
});

test('설명에서 챕터 목록을 뽑고 순서가 거꾸로인 줄은 건너뛴다', () => {
  const description = [
    '긴 영상의 설명입니다.',
    '0:00 도입부',
    '2:13 - 핵심 장면',
    '12:05 후반부',
    '3:21 순서가 거꾸로인 줄',
    '13:40 · 마무리'
  ].join('\n');
  assert.deepEqual(parseDescriptionChapters(description), [
    { startSeconds: 0, title: '도입부' },
    { startSeconds: 133, title: '핵심 장면' },
    { startSeconds: 725, title: '후반부' },
    { startSeconds: 820, title: '마무리' }
  ]);
  assert.deepEqual(parseDescriptionChapters('챕터 없는 설명'), []);
  assert.deepEqual(parseDescriptionChapters(null), []);
});

test('댓글이 많은 영상: 묶음 후보가 언급 횟수 순으로 온다', () => {
  const candidates = buildSceneCandidates({
    commentTexts: [
      '2:13 여기 진짜 최고',
      '2:20 이 구간 또 보고 싶다',
      '10:00부터 시작!',
      '10:05 명장면',
      '2:14 동의합니다',
      '시간 없는 댓글'
    ],
    description: '0:00 도입\n2:13 핵심 장면\n10:00 후반부'
  });
  assert.deepEqual(candidates, [
    { startSeconds: 133, mentions: 3, lastSeconds: 140, sources: ['comments', 'chapters'], title: '핵심 장면' },
    { startSeconds: 600, mentions: 2, lastSeconds: 605, sources: ['comments', 'chapters'], title: '후반부' },
    { startSeconds: 0, mentions: 0, lastSeconds: 0, sources: ['chapters'], title: '도입' }
  ]);
});

test('댓글이 적은 영상: 한 댓글의 시간도 후보가 된다', () => {
  assert.deepEqual(buildSceneCandidates({ commentTexts: ['1:30 여기'] }), [
    { startSeconds: 90, mentions: 1, lastSeconds: 90, sources: ['comments'], title: '' }
  ]);
  assert.deepEqual(buildSceneCandidates({}), []);
  assert.deepEqual(buildSceneCandidates({ commentTexts: '시간만 있는 문자열' }), []);
});

test('챕터만 있는 영상: 설명 챕터가 후보가 된다', () => {
  const candidates = buildSceneCandidates({
    commentTexts: [],
    description: '0:00 시작\n5:00 중간\n20:00 끝부분'
  });
  assert.deepEqual(candidates, [
    { startSeconds: 0, mentions: 0, lastSeconds: 0, sources: ['chapters'], title: '시작' },
    { startSeconds: 300, mentions: 0, lastSeconds: 300, sources: ['chapters'], title: '중간' },
    { startSeconds: 1200, mentions: 0, lastSeconds: 1200, sources: ['chapters'], title: '끝부분' }
  ]);
});

test('영상 길이를 알면 그 뒤의 표시는 후보에서 빠진다', () => {
  const candidates = buildSceneCandidates({
    commentTexts: ['9:59 마지막 장면', '10:00 정확히 끝', '11:00 넘어간다'],
    description: '0:00 시작\n9:59 마지막\n11:00 넘어간다',
    durationSeconds: 600
  });
  assert.deepEqual(candidates.map((candidate) => candidate.startSeconds), [599, 0]);
});

// ---- 2단계 핸들러: 공용 클라이언트를 받아 후보를 만들고 상한을 지킨다 ----

const authenticate = async (request) => (request?.memberId ? { productId: 'lovetree', subjectId: request.memberId } : null);
const sceneRequest = (id, memberId = 'member1') => ({
  path: '/api/youtube/scene-candidates',
  method: 'GET',
  query: new URLSearchParams(`v=${id}`),
  memberId
});

function fakeDataClient({ durationSeconds = 900, description = '', commentTexts = [], commentError = null, unitsPerVideo = 1 } = {}) {
  const calls = { videos: 0, commentThreads: 0 };
  let units = 0;
  return {
    calls,
    async videos(ids) {
      calls.videos += 1;
      units += unitsPerVideo;
      return ids.map((id) => ({ videoId: id, durationSeconds, description }));
    },
    async commentThreads() {
      calls.commentThreads += 1;
      units += 1;
      if (commentError) throw commentError;
      return { items: commentTexts.map((text) => ({ text })), nextPageToken: '' };
    },
    usage() { return { totalUnits: units }; },
    quota() { return { blocked: false }; }
  };
}

test('핸들러는 로그인이 필요하고 긴 영상 후보만 돌려주며 원문은 응답에 없다', async () => {
  const client = fakeDataClient({
    description: '0:00 시작\n2:13 핵심 장면\n설명원문표시12345',
    commentTexts: ['2:13 댓글원문표시67890', '2:20 동의']
  });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client });
  assert.equal((await handler(sceneRequest('abcdefghijk', ''))).status, 401);
  assert.equal((await handler(sceneRequest('짧다'))).status, 400);

  const first = await handler(sceneRequest('abcdefghijk'));
  assert.equal(first.status, 200);
  assert.deepEqual(Object.keys(first.body).sort(), ['cached', 'candidates', 'durationSeconds', 'videoId']);
  assert.equal(first.body.cached, false);
  assert.deepEqual(first.body.candidates[0], {
    startSeconds: 133, mentions: 2, lastSeconds: 140, sources: ['comments', 'chapters'], title: '핵심 장면'
  });
  const serialized = JSON.stringify(first.body);
  assert.ok(!serialized.includes('설명원문표시12345'), '설명 원문은 응답에 없다');
  assert.ok(!serialized.includes('댓글원문표시67890'), '댓글 원문은 응답에 없다');

  const second = await handler(sceneRequest('abcdefghijk'));
  assert.equal(second.body.cached, true);
  assert.equal(client.calls.videos, 1, '캐시 적중은 다시 부르지 않는다');
});

test('댓글은 최대 3쪽까지만 보고 짧은 영상에서는 댓글을 부르지 않는다', async () => {
  const pages = { '': 'p2', p2: 'p3', p3: 'p4', p4: 'p5', p5: '' };
  const calls = { commentThreads: 0 };
  let units = 0;
  const pagedClient = {
    async videos(ids) { units += 1; return ids.map((id) => ({ videoId: id, durationSeconds: 900, description: '' })); },
    async commentThreads({ pageToken = '' }) {
      calls.commentThreads += 1;
      units += 1;
      return { items: [{ text: '1:00 첫 쪽' }], nextPageToken: pages[pageToken] || '' };
    },
    usage() { return { totalUnits: units }; },
    quota() { return { blocked: false }; }
  };
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: pagedClient });
  assert.equal((await handler(sceneRequest('abcdefghijk'))).status, 200);
  assert.equal(calls.commentThreads, 3, '최대 3쪽');

  const shortClient = fakeDataClient({ durationSeconds: 45, description: '0:00 시작\n0:10 다음' });
  const shortHandler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: shortClient });
  const short = await shortHandler(sceneRequest('12345678901'));
  assert.equal(short.status, 200);
  assert.deepEqual(short.body.candidates, [], '쇼츠급 영상은 후보가 없다');
  assert.equal(shortClient.calls.commentThreads, 0, '짧은 영상은 댓글을 부르지 않는다');
});

test('댓글 호출이 실패해도 챕터로 후보를 만들고, 둘 다 없으면 안내로 끝낸다', async () => {
  const client = fakeDataClient({
    description: '0:00 시작\n2:13 핵심 장면',
    commentError: new ApiError(503, 'youtube_unavailable', '지금은 불러올 수 없어요.')
  });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client });
  const answer = await handler(sceneRequest('abcdefghijk'));
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body.candidates.map((candidate) => [candidate.startSeconds, candidate.sources]), [
    [0, ['chapters']],
    [133, ['chapters']]
  ]);

  const noClient = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: null });
  const unavailable = await noClient(sceneRequest('abcdefghijk'));
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.body.error.message, '지금은 불러올 수 없어요.');
});

test('캐시 없는 영상은 회원당 하루 20개까지이고 다른 회원·다음 날에는 다시 된다', async () => {
  assert.equal(SCENE_MEMBER_DAILY_LIMIT, 20);
  let clock = Date.parse('2026-12-09T12:00:00Z');
  const client = fakeDataClient({ durationSeconds: 100, description: '' });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, now: () => clock });
  const idOf = (n) => String(n).padStart(11, '0');
  for (let i = 1; i <= 20; i += 1) {
    assert.equal((await handler(sceneRequest(idOf(i)))).status, 200, `${i}번째 영상`);
  }
  const over = await handler(sceneRequest(idOf(21)));
  assert.equal(over.status, 503);
  assert.equal(over.body.error.message, '지금은 불러올 수 없어요.');
  assert.equal((await handler(sceneRequest(idOf(21), 'member2'))).status, 200, '다른 회원은 자기 몫이 있다');
  clock += 36 * 60 * 60 * 1000;
  assert.equal((await handler(sceneRequest(idOf(22)))).status, 200, '태평양 날짜가 바뀌면 다시 된다');
});

test('장면 후보 기능 전체는 하루 3000단위까지만 쓴다', async () => {
  assert.equal(SCENE_FEATURE_DAILY_UNIT_CAP, 3000);
  const client = fakeDataClient({ durationSeconds: 100, description: '', unitsPerVideo: 1500 });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client });
  assert.equal((await handler(sceneRequest('00000000001'))).status, 200);
  assert.equal((await handler(sceneRequest('00000000002'))).status, 200);
  const over = await handler(sceneRequest('00000000003'));
  assert.equal(over.status, 503);
  assert.equal(over.body.error.message, '지금은 불러올 수 없어요.');
  assert.equal(client.calls.videos, 2, '한도를 넘는 요청은 호출부를 부르지 않는다');
});

test('회원당 요청 제한 10초 10회를 넘기면 429로 막는다', async () => {
  const fixed = Date.parse('2026-12-09T00:00:00Z');
  const client = fakeDataClient({ durationSeconds: 900, description: '0:00 시작' });
  const handler = createSceneCandidatesHandler({
    authenticate,
    productId: 'lovetree',
    client,
    limiter: createRateLimiter({ now: () => fixed }),
    now: () => fixed
  });
  for (let i = 0; i < 10; i += 1) {
    assert.equal((await handler(sceneRequest('abcdefghijk'))).status, 200, `${i + 1}번째 요청`);
  }
  const over = await handler(sceneRequest('abcdefghijk'));
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'rate_limited');
});

test('후보에는 시간 집계만 있고 댓글 원문·작성자는 없다', () => {
  const candidates = buildSceneCandidates({
    commentTexts: ['2:13 닉네임처럼 보이는 글'],
    description: '0:00 시작\n2:13 핵심'
  });
  for (const candidate of candidates) {
    assert.deepEqual(Object.keys(candidate).sort(), ['lastSeconds', 'mentions', 'sources', 'startSeconds', 'title']);
  }
});

const sceneIdOf = (n) => String(n).padStart(11, '0');
// #2528: 하루 횟수(회원 20회)는 일반 회원에게만 걸린다. 기능 전체 단위 상한(공급처 보호)과 요청 속도 제한은 모두에게 그대로다.
const standingOf = { rootA: ['admin', null], robotB: ['ai_customer', null], betaC: [null, 'beta'] };
const standingResolver = () => createUnlimitedResolver({
  admin: { roleFor: async ({ subjectId }) => standingOf[subjectId]?.[0] ?? null },
  tierRepo: { tierFor: async ({ subjectId }) => (standingOf[subjectId]?.[1] ? { tier: standingOf[subjectId][1], expiresAt: null } : null) },
  productId: 'lovetree'
});

test('#2528 장면 후보: 일반 회원은 하루 횟수에서 막히고 관리자·AI 고객·베타 표시 회원은 같은 지점을 지나간다', async () => {
  for (const [who, passes] of [['member1', false], ['rootA', true], ['robotB', true], ['betaC', true]]) {
    const client = fakeDataClient({ durationSeconds: 100, description: '' });
    const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, unlimited: standingResolver(), memberDailyLimit: 3 });
    const statuses = [];
    for (let i = 0; i < 5; i += 1) statuses.push((await handler(sceneRequest(sceneIdOf(300 + i), who))).status);
    assert.deepEqual(statuses, passes ? [200, 200, 200, 200, 200] : [200, 200, 200, 503, 503], who);
    if (!passes) assert.equal(client.calls.videos, 3, '막힌 요청은 호출부를 부르지 않는다');
  }
  const noResolver = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient({ durationSeconds: 100 }), memberDailyLimit: 1 });
  assert.equal((await noResolver(sceneRequest(sceneIdOf(310), 'rootA'))).status, 200);
  assert.equal((await noResolver(sceneRequest(sceneIdOf(311), 'rootA'))).status, 503, '판정 도구가 없으면 모두 일반 회원처럼 센다');
});

test('#2528 장면 후보: 기능 전체 단위 상한과 요청 속도 제한은 세 그룹에도 그대로 걸린다', async () => {
  const client = fakeDataClient({ durationSeconds: 100, description: '', unitsPerVideo: 1500 });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, unlimited: standingResolver() });
  assert.equal((await handler(sceneRequest(sceneIdOf(320), 'rootA'))).status, 200);
  assert.equal((await handler(sceneRequest(sceneIdOf(321), 'robotB'))).status, 200);
  const over = await handler(sceneRequest(sceneIdOf(322), 'betaC'));
  assert.equal(over.status, 503, '3000단위를 넘으면 무제한 회원도 막힌다');
  assert.equal(over.body.error.message, '지금은 불러올 수 없어요.');
  const fixed = Date.parse('2026-12-09T00:00:00Z');
  const fast = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient({ durationSeconds: 900, description: '0:00 시작' }), unlimited: standingResolver(), limiter: createRateLimiter({ now: () => fixed }), now: () => fixed });
  for (let i = 0; i < 10; i += 1) assert.equal((await fast(sceneRequest('abcdefghijk', 'rootA'))).status, 200);
  assert.equal((await fast(sceneRequest('abcdefghijk', 'rootA'))).status, 429, '속도 제한은 관리자에게도 걸린다');
});
