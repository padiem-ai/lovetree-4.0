// #1316 1단계(대표 11-26 방향 바꿈): 긴 영상에서 담을 장면 후보 — 다른 팬들이 담은 장면(공개 순간의 시작 초 묶음)과
// 영상 설명 챕터(원래 순서 그대로). 유튜브 댓글 시간 집계는 정책(YouTube 개발자 정책 E.4.h·E.2.a) 때문에 하지 않는다 —
// 핸들러가 commentThreads를 부르지 않는 것까지 지킨다. 외부 호출 없이 가짜 클라이언트·가짜 문서로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFanScenes, momentStartSeconds, SCENE_FAN_WINDOW_SECONDS, SCENE_MIN_FANS, SCENE_FAN_LIMIT } from '../server/scene-fan-picks.js';
import {
  parseDescriptionChapters,
  createSceneCandidatesHandler,
  cleanFanScenes,
  CHAPTER_LIMIT,
  SCENE_FEATURE_DAILY_UNIT_CAP,
  SCENE_MEMBER_DAILY_LIMIT,
  SCENE_MIN_DURATION_SECONDS
} from '../server/youtube-scene-candidates.js';
import { createRateLimiter } from '../server/rate-limit.js';
import { createUnlimitedResolver } from '../server/member-tier.js';
import { ApiError } from '../server/errors.js';
import { CHAPTER_COLLAPSE_MIN, cleanScenePicks, createScenePicks, fetchScenePicks, isShortsUrl, renderScenePicks } from '../public/v41/scene-picks.mjs';
import { createScoutDraft } from '../public/v41/shell/scout-draft.mjs';
import { fakeDocument, fakeEl, fakeFind, fakeText } from './helpers/fake-dom.mjs';
import '../public/v41/media-rules.js';

const at = (subjectId, startSeconds) => ({ subjectId, startSeconds });

// ---- 묶기·기준 숫자 ----

test('기준 숫자: 8초 안 묶기·3명 이상·최대 5개·10분 이상 영상', () => {
  assert.equal(SCENE_FAN_WINDOW_SECONDS, 8);
  assert.equal(SCENE_MIN_FANS, 3);
  assert.equal(SCENE_FAN_LIMIT, 5);
  assert.equal(SCENE_MIN_DURATION_SECONDS, 600);
});

test('묶기 경계: 첫 초 + 8초까지(양 끝 포함)는 한 묶음, 9초 뒤는 다음 묶음, 사슬로 잇지 않는다', () => {
  assert.deepEqual(groupFanScenes([at('a', 100), at('b', 104), at('c', 108)]), [{ startSeconds: 104, fanCount: 3 }], '8초 안');
  assert.deepEqual(groupFanScenes([at('a', 100), at('b', 104), at('c', 109)]), [], '9초는 밖 — 2명·1명으로 나뉜다');
  assert.deepEqual(groupFanScenes([at('a', 100), at('b', 108), at('c', 116)]), [], '0·8·16초를 한 묶음으로 잇지 않는다');
  assert.deepEqual(groupFanScenes([at('a', 120), at('b', 126), at('c', 128)]), [{ startSeconds: 126, fanCount: 3 }]);
  assert.deepEqual(groupFanScenes([at('a', 120), at('b', 128), at('c', 136)]), [], '120~128 두 명, 136 한 명');
});

test('같은 사람은 한 묶음에서 한 번(가장 이른 초)만 세고, 대표 초는 실제로 담은 초의 중앙값이다', () => {
  const entries = [at('가', 132), at('가', 133), at('나', 133), at('다', 138)];
  assert.deepEqual(groupFanScenes(entries), [{ startSeconds: 133, fanCount: 3 }]);
  assert.deepEqual(groupFanScenes([...entries].reverse()), [{ startSeconds: 133, fanCount: 3 }], '입력 순서가 달라도 같다');
  assert.deepEqual(groupFanScenes([at('가', 100), at('가', 101), at('가', 102), at('나', 103)]), [], '한 사람이 여러 번 담아도 3명이 아니다');
  // 짝수면 앞쪽 값: 100·102·104·106 → 102
  assert.deepEqual(groupFanScenes([at('a', 100), at('b', 102), at('c', 104), at('d', 106)]), [{ startSeconds: 102, fanCount: 4 }]);
  // 같은 세 사람이 다른 장면에도 담으면 그 장면도 따로 3명이다.
  const twoScenes = [...entries, at('가', 389), at('나', 390), at('다', 393)];
  assert.deepEqual(groupFanScenes(twoScenes), [{ startSeconds: 133, fanCount: 3 }, { startSeconds: 390, fanCount: 3 }]);
});

test('3명 기준: 서로 다른 두 사람은 후보가 아니고 세 사람부터 보인다', () => {
  assert.deepEqual(groupFanScenes([at('a', 200), at('b', 201)]), []);
  assert.deepEqual(groupFanScenes([at('a', 200), at('b', 201), at('c', 202)]), [{ startSeconds: 201, fanCount: 3 }]);
});

test('내 순간은 묶기 전에 빼서 경계·대표 초·사람 수에 영향을 주지 않는다', () => {
  const entries = [at('me', 100), at('a', 105), at('b', 108), at('c', 110)];
  assert.deepEqual(groupFanScenes(entries), [{ startSeconds: 105, fanCount: 3 }], '나를 세면 100~108 묶음');
  assert.deepEqual(groupFanScenes(entries, { excludeSubjectId: 'me' }), [{ startSeconds: 108, fanCount: 3 }], '나를 빼면 105~113 묶음');
  assert.deepEqual(groupFanScenes([at('가', 132), at('나', 133), at('다', 138)], { excludeSubjectId: '가' }), [], '본인이 보면 다른 사람 2명');
});

test('최대 5개, 사람 수 많은 순 → 같으면 이른 시각 순', () => {
  const crowd = (start, count) => Array.from({ length: count }, (_, i) => at(`p${start}-${i}`, start + (i % 3)));
  const entries = [...crowd(100, 3), ...crowd(200, 4), ...crowd(300, 3), ...crowd(400, 5), ...crowd(500, 3), ...crowd(600, 3)];
  const out = groupFanScenes(entries);
  assert.equal(out.length, 5, '여섯 묶음 중 다섯');
  assert.deepEqual(out.map((scene) => scene.fanCount), [5, 4, 3, 3, 3]);
  assert.deepEqual(out.map((scene) => Math.floor(scene.startSeconds / 100) * 100), [400, 200, 100, 300, 500], '600초 묶음이 여섯 번째로 빠진다');
});

test('0초·음수·소수·12시간 초과·영상 길이 이상·주인 없는 값은 재료가 아니다', () => {
  const junk = [at('a', 0), at('b', -3), at('c', 12.5), at('d', 43201), at('', 300), { startSeconds: 300 }, null];
  assert.deepEqual(groupFanScenes([...junk, at('x', 300), at('y', 301)]), []);
  const tail = [at('a', 590), at('b', 592), at('c', 595)];
  assert.deepEqual(groupFanScenes(tail, { durationSeconds: 600 }), [{ startSeconds: 592, fanCount: 3 }]);
  assert.deepEqual(groupFanScenes(tail, { durationSeconds: 593 }), [], '길이 이상인 초는 뺀다');
  assert.deepEqual(groupFanScenes(null), []);
});

test('순간의 시작 초: 저장한 시작(0 포함)이 먼저, 시간 칸 없는 옛 기록만 주소의 t, 0초는 재료가 아니다', () => {
  assert.equal(momentStartSeconds({ startSeconds: 133, url: 'https://youtu.be/abcdefghijk?t=15' }), 133);
  assert.equal(momentStartSeconds({ startSeconds: 0, url: 'https://youtu.be/abcdefghijk?t=15' }), null, '명시한 0초가 주소보다 먼저');
  assert.equal(momentStartSeconds({ startSeconds: 0, endSeconds: 30, url: 'https://youtu.be/abcdefghijk' }), null, '끝만 지정');
  assert.equal(momentStartSeconds({ url: 'https://youtu.be/abcdefghijk?t=95' }), 95, '옛 기록은 주소의 t');
  assert.equal(momentStartSeconds({ url: 'https://youtu.be/abcdefghijk' }), null, '시간 없음');
  assert.equal(momentStartSeconds({ startSeconds: '2:13' }), 133);
  assert.equal(momentStartSeconds(null), null);
});

// ---- 챕터 ----

test('챕터는 원래 순서 그대로, 유튜브 챕터 규칙(0:00 시작·오름차순·3개 이상·10초 이상)을 지킬 때만', () => {
  const description = [
    '긴 영상의 설명입니다. 12:00에 올렸어요.',
    '0:00 도입부',
    '2:13 - 핵심 장면',
    '12:05 후반부',
    '1:02:13 · 마무리'
  ].join('\n');
  assert.deepEqual(parseDescriptionChapters(description), [
    { startSeconds: 0, title: '도입부' },
    { startSeconds: 133, title: '핵심 장면' },
    { startSeconds: 725, title: '후반부' },
    { startSeconds: 3733, title: '마무리' }
  ]);
  assert.deepEqual(parseDescriptionChapters(description, { durationSeconds: 3800 }).length, 4);
});

test('형식이 틀린 설명은 통째로 무시한다(빈 목록)', () => {
  const bad = {
    '0:00으로 시작하지 않음': '0:10 도입\n2:00 중간\n5:00 끝',
    '3개 미만': '0:00 도입\n2:00 끝',
    '순서가 거꾸로': '0:00 도입\n5:00 중간\n3:21 거꾸로\n8:00 끝',
    '10초 미만 간격': '0:00 도입\n0:05 너무 짧음\n5:00 끝',
    '잘못된 시간': '0:00 도입\n1:60 틀린 시간\n5:00 끝',
    '틀린 줄 하나가 섞임(나머지만으로는 3개 이상)': '0:00 도입\n1:00 중간\n1:60 틀린 시간\n5:00 끝',
    '챕터 없음': '그냥 설명',
    '빈 값': ''
  };
  for (const [name, text] of Object.entries(bad)) assert.deepEqual(parseDescriptionChapters(text), [], name);
  assert.deepEqual(parseDescriptionChapters('0:00 a\n1:00 b\n9:55 c', { durationSeconds: 600 }), [], '마지막 장도 10초 이상');
  assert.deepEqual(parseDescriptionChapters(null), []);
});

// ---- 서버 핸들러 ----

const authenticate = async (request) => (request?.memberId ? { productId: 'lovetree', subjectId: request.memberId } : null);
const sceneRequest = (id, memberId = 'member1', method = 'GET', path = '/api/youtube/scene-candidates') => ({
  path, method, query: new URLSearchParams(`v=${id}`), memberId
});
const CHAPTERS = '0:00 시작\n2:13 핵심 장면\n10:00 후반\n설명원문표시12345';

function fakeDataClient({ durationSeconds = 3600, description = CHAPTERS, videoError = null, unitsPerVideo = 1, blocked = false } = {}) {
  const calls = { videos: 0, commentThreads: 0 };
  let units = 0;
  return {
    calls,
    async videos(ids) {
      calls.videos += 1;
      units += unitsPerVideo;
      if (videoError) throw videoError;
      return ids.map((id) => ({ videoId: id, durationSeconds, description }));
    },
    async commentThreads() { calls.commentThreads += 1; units += 1; return { items: [], nextPageToken: '' }; },
    usage() { return { totalUnits: units }; },
    quota() { return { blocked }; }
  };
}

function fakeFans(items = [{ startSeconds: 133, fanCount: 3 }]) {
  const calls = [];
  return { calls, fn: async (input) => { calls.push(input); return { items }; } };
}

test('로그인·주소·방법·경로를 확인한다', async () => {
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient(), fanScenes: fakeFans().fn });
  assert.equal((await handler(sceneRequest('abcdefghijk', ''))).status, 401);
  assert.equal((await handler(sceneRequest('짧다'))).status, 400);
  assert.equal((await handler(sceneRequest('abcdefghijk', 'member1', 'POST'))).status, 405);
  assert.equal((await handler(sceneRequest('abcdefghijk', 'member1', 'GET', '/api/youtube/scene-other'))).status, 404);
});

test('긴 영상: 팬 장면과 챕터를 주고, 댓글은 부르지 않으며 원문·담은 사람은 응답에 없다', async () => {
  const client = fakeDataClient();
  const fans = { calls: [], fn: async (input) => { fans.calls.push(input); return { items: [{ startSeconds: 133, fanCount: 3, subjectId: 'sub_secret', handle: 'who' }] }; } };
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fans.fn });
  const answer = await handler(sceneRequest('abcdefghijk'));
  assert.equal(answer.status, 200);
  assert.equal(answer.headers['cache-control'], 'private, no-store', '보는 사람마다 다른 답이라 저장하지 않는다');
  assert.deepEqual(Object.keys(answer.body).sort(), ['chapters', 'chaptersTruncated', 'durationSeconds', 'fanScenes', 'videoId']);
  assert.equal(answer.body.chaptersTruncated, false, '챕터 3개는 잘리지 않았다');
  assert.deepEqual(answer.body.fanScenes, [{ startSeconds: 133, fanCount: 3 }]);
  assert.deepEqual(answer.body.chapters.map((chapter) => chapter.startSeconds), [0, 133, 600], '원래 순서');
  assert.deepEqual(fans.calls[0], { videoId: 'abcdefghijk', viewerSubjectId: 'member1', includeAi: false, durationSeconds: 3600 });
  assert.equal(client.calls.commentThreads, 0, '댓글 시간 집계는 하지 않는다');
  const raw = JSON.stringify(answer.body);
  for (const secret of ['설명원문표시12345', 'sub_secret', '"who"', 'subjectId', 'handle']) assert.ok(!raw.includes(secret), secret);
  await handler(sceneRequest('abcdefghijk'));
  assert.equal(client.calls.videos, 1, '챕터는 캐시 — 다시 부르지 않는다');
  assert.equal(fans.calls.length, 2, '팬 장면은 매번 새로 센다(공개 철회·차단 즉시 반영)');
});

test('짧은 영상(10분 미만)은 후보가 없고 팬 장면도 세지 않는다', async () => {
  const fans = fakeFans();
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient({ durationSeconds: 599 }), fanScenes: fans.fn });
  const answer = await handler(sceneRequest('abcdefghijk'));
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body.fanScenes, []);
  assert.deepEqual(answer.body.chapters, []);
  assert.equal(answer.body.chaptersTruncated, false, '짧은 영상도 잘림 표시는 거짓이다');
  assert.equal(fans.calls.length, 0);
});

const chapterDescription = (count) => Array.from({ length: count }, (_, i) => {
  const seconds = i * 600;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  const stamp = hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
  return `${stamp} 챕터${i + 1}`;
}).join('\n');

test('#2620 챕터가 30개를 넘으면 서버는 30개까지만 주고 잘림을 표시하며 상한 숫자는 그대로다', async () => {
  assert.equal(CHAPTER_LIMIT, 30, '상한 숫자는 바꾸지 않는다');
  for (const [count, expectedLength, expectedTruncated] of [[3, 3, false], [25, 25, false], [30, 30, false], [31, 30, true], [32, 30, true]]) {
    const client = fakeDataClient({ durationSeconds: count * 600, description: chapterDescription(count) });
    const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fakeFans().fn });
    const answer = await handler(sceneRequest('abcdefghijk'));
    assert.equal(answer.status, 200, `${count}개`);
    assert.equal(answer.body.chapters.length, expectedLength, `${count}개 설명`);
    assert.equal(answer.body.chaptersTruncated, expectedTruncated, `${count}개 설명`);
    const again = await handler(sceneRequest('abcdefghijk'));
    assert.equal(again.body.chaptersTruncated, expectedTruncated, `${count}개 캐시에서도 표시를 지킨다`);
    assert.equal(client.calls.videos, 1, `${count}개: 캐시`);
  }
});

test('유튜브가 실패·키 없음·한도면 챕터만 비우고 팬 장면과 담기 흐름(200)은 그대로다', async () => {
  const cases = {
    '호출 실패': fakeDataClient({ videoError: new ApiError(503, 'youtube_unavailable', '지금은 불러올 수 없어요.', { reason: 'unreachable' }) }),
    '알 수 없는 오류': fakeDataClient({ videoError: new Error('boom') }),
    '한도 막힘': fakeDataClient({ blocked: true }),
    '키 없음(클라이언트 없음)': null
  };
  for (const [name, client] of Object.entries(cases)) {
    const fans = fakeFans();
    const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fans.fn });
    const answer = await handler(sceneRequest('abcdefghijk'));
    assert.equal(answer.status, 200, name);
    assert.deepEqual(answer.body.chapters, [], name);
    assert.equal(answer.body.durationSeconds, null, name);
    assert.deepEqual(answer.body.fanScenes, [{ startSeconds: 133, fanCount: 3 }], name + ': 팬 장면은 키 없이 된다');
  }
  const broken = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient(), fanScenes: async () => { throw new Error('db down'); } });
  const answer = await broken(sceneRequest('abcdefghijk'));
  assert.equal(answer.status, 200, '팬 장면 실패도 담기 흐름을 막지 않는다');
  assert.deepEqual(answer.body.fanScenes, []);
  assert.equal(answer.body.chapters.length, 3);
});

test('AI 명예회원 포함 여부는 설정값을 그대로 넘긴다(기본 꺼짐)', async () => {
  const fans = fakeFans();
  await createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: null, fanScenes: fans.fn })(sceneRequest('abcdefghijk'));
  await createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: null, fanScenes: fans.fn, includeAi: true })(sceneRequest('abcdefghijk'));
  await createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: null, fanScenes: fans.fn, includeAi: '1' })(sceneRequest('abcdefghijk'));
  assert.deepEqual(fans.calls.map((call) => call.includeAi), [false, true, false], '참(true)일 때만 켠다');
});

test('캐시 없는 영상은 회원당 하루 20개까지 챕터를 읽고, 넘으면 챕터만 비운다', async () => {
  assert.equal(SCENE_MEMBER_DAILY_LIMIT, 20);
  let clock = Date.parse('2026-12-09T12:00:00Z');
  const client = fakeDataClient();
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fakeFans().fn, now: () => clock });
  const idOf = (n) => String(n).padStart(11, '0');
  for (let i = 1; i <= 20; i += 1) assert.equal((await handler(sceneRequest(idOf(i)))).body.chapters.length, 3, `${i}번째 영상`);
  const over = await handler(sceneRequest(idOf(21)));
  assert.equal(over.status, 200);
  assert.deepEqual(over.body.chapters, []);
  assert.equal(over.body.fanScenes.length, 1, '팬 장면은 남는다');
  assert.equal((await handler(sceneRequest(idOf(21), 'member2'))).body.chapters.length, 3, '다른 회원은 자기 몫이 있다');
  clock += 36 * 60 * 60 * 1000;
  assert.equal((await handler(sceneRequest(idOf(22)))).body.chapters.length, 3, '태평양 날짜가 바뀌면 다시 된다');
});

test('장면 후보 기능 전체는 하루 3000단위까지만 쓰고 넘으면 호출부를 부르지 않는다', async () => {
  assert.equal(SCENE_FEATURE_DAILY_UNIT_CAP, 3000);
  const client = fakeDataClient({ unitsPerVideo: 1500 });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fakeFans().fn });
  assert.equal((await handler(sceneRequest('00000000001'))).body.chapters.length, 3);
  assert.equal((await handler(sceneRequest('00000000002'))).body.chapters.length, 3);
  const over = await handler(sceneRequest('00000000003'));
  assert.equal(over.status, 200);
  assert.deepEqual(over.body.chapters, []);
  assert.equal(client.calls.videos, 2);
});

test('회원당 요청 제한 10초 10회를 넘기면 429로 막는다', async () => {
  const fixed = Date.parse('2026-12-09T00:00:00Z');
  const handler = createSceneCandidatesHandler({
    authenticate, productId: 'lovetree', client: fakeDataClient(), fanScenes: fakeFans().fn,
    limiter: createRateLimiter({ now: () => fixed }), now: () => fixed
  });
  for (let i = 0; i < 10; i += 1) assert.equal((await handler(sceneRequest('abcdefghijk'))).status, 200, `${i + 1}번째 요청`);
  const over = await handler(sceneRequest('abcdefghijk'));
  assert.equal(over.status, 429);
  assert.equal(over.body.error.code, 'rate_limited');
});

test('서비스가 엉뚱한 칸을 실어 보내도 시작 초·사람 수만 남고 5개까지다', () => {
  const many = Array.from({ length: 7 }, (_, i) => ({ startSeconds: 100 + i * 20, fanCount: 3, owners: ['x'] }));
  assert.equal(cleanFanScenes({ items: many }).length, 5);
  assert.deepEqual(Object.keys(cleanFanScenes({ items: many })[0]).sort(), ['fanCount', 'startSeconds']);
  assert.deepEqual(cleanFanScenes([{ startSeconds: 0, fanCount: 3 }, { startSeconds: 5, fanCount: 0 }, null]), []);
});

// ---- 화면: 후보 줄 ----

const PICKS = {
  fanScenes: [{ startSeconds: 133, fanCount: 3 }, { startSeconds: 390, fanCount: 4 }],
  chapters: [{ startSeconds: 0, title: '도입' }, { startSeconds: 600, title: '후반' }]
};
const okJson = (body) => ({ ok: true, status: 200, async json() { return body; } });
const buttonsOf = (host) => fakeFind(host, (node) => node.tagName === 'BUTTON');

test('후보 줄: 팬 장면은 사람 수만, 챕터는 원래 순서 그대로 보인다', () => {
  const doc = fakeDocument();
  const host = doc.createElement('div');
  host.hidden = true;
  const picked = [];
  const shown = renderScenePicks(host, PICKS, { doc, onPick: (seconds, kind) => picked.push([seconds, kind]) });
  assert.equal(shown, 4);
  assert.equal(host.hidden, false);
  const text = fakeText(host);
  assert.ok(text.includes('다른 팬들이 담은 장면'));
  assert.ok(text.includes('영상 챕터'));
  assert.deepEqual(buttonsOf(host).map((button) => button.textContent), [
    '다른 팬 3명이 2:13부터 담았어요', '다른 팬 4명이 6:30부터 담았어요', '0:00 도입', '10:00 후반'
  ]);
  buttonsOf(host)[3].click();
  assert.deepEqual(picked, [[600, 'chapter']]);
  assert.equal(renderScenePicks(host, { fanScenes: [], chapters: [] }, { doc }), 0);
  assert.equal(host.hidden, true, '후보가 없으면 줄을 숨긴다');
  for (const bad of [/undefined/, /null/, /NaN/]) assert.ok(!bad.test(text));
});

test('응답 정리·쇼츠 판정·실패는 빈 후보', async () => {
  assert.deepEqual(cleanScenePicks({ fanScenes: [{ startSeconds: 133, fanCount: 3, subjectId: 'x' }, { startSeconds: 0, fanCount: 3 }], chapters: [{ startSeconds: 5, title: ' ' }] }), {
    fanScenes: [{ startSeconds: 133, fanCount: 3 }], chapters: [], chaptersTruncated: false
  });
  assert.equal(isShortsUrl('https://www.youtube.com/shorts/abcdefghijk'), true);
  assert.equal(isShortsUrl('https://www.youtube.com/watch?v=abcdefghijk'), false);
  const urls = [];
  assert.deepEqual(await fetchScenePicks('abcdefghijk', async (url) => { urls.push(url); return okJson(PICKS); }), cleanScenePicks(PICKS));
  assert.deepEqual(urls, ['/api/youtube/scene-candidates?v=abcdefghijk']);
  assert.deepEqual(await fetchScenePicks('abcdefghijk', async () => ({ ok: false, status: 503, async json() { return {}; } })), { fanScenes: [], chapters: [], chaptersTruncated: false });
  assert.deepEqual(await fetchScenePicks('abcdefghijk', async () => { throw new Error('offline'); }), { fanScenes: [], chapters: [], chaptersTruncated: false });
  assert.deepEqual(await fetchScenePicks('bad', async () => okJson(PICKS)), { fanScenes: [], chapters: [], chaptersTruncated: false });
});

test('후보를 누르면 시작 칸만 채우고, 늦은 답·실패·쇼츠는 줄을 비운 채 둔다', async () => {
  const doc = fakeDocument();
  const host = doc.createElement('div');
  const start = fakeEl({ value: '' });
  const end = fakeEl({ value: '1:00' });
  let release;
  const slow = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  const picks = createScenePicks({ host, startField: start, doc, fetchImpl: async () => { calls += 1; return calls === 1 ? slow : okJson(PICKS); } });
  const first = picks.load('https://www.youtube.com/watch?v=aaaaaaaaaaa', 'aaaaaaaaaaa');
  assert.equal(await picks.load('https://www.youtube.com/watch?v=abcdefghijk', 'abcdefghijk'), 4);
  release(okJson({ fanScenes: [{ startSeconds: 999, fanCount: 9 }], chapters: [] }));
  assert.equal(await first, 0, '앞 주소의 늦은 답은 버린다');
  assert.equal(buttonsOf(host).length, 4);
  buttonsOf(host)[0].click();
  assert.equal(start.value, '2:13', '시작 칸을 그 초로');
  assert.equal(end.value, '1:00', '끝은 사용자가 정한다 — 건드리지 않는다');

  const failedHost = doc.createElement('div');
  const failedStart = fakeEl({ value: '' });
  const failed = createScenePicks({ host: failedHost, startField: failedStart, doc, fetchImpl: async () => ({ ok: false, status: 503, async json() { return {}; } }) });
  assert.equal(await failed.load('https://www.youtube.com/watch?v=abcdefghijk', 'abcdefghijk'), 0);
  assert.equal(failedHost.hidden, true);
  assert.equal(failedStart.value, '');

  let shortsCalls = 0;
  const shorts = createScenePicks({ host: doc.createElement('div'), startField: fakeEl({ value: '' }), doc, fetchImpl: async () => { shortsCalls += 1; return okJson(PICKS); } });
  assert.equal(await shorts.load('https://www.youtube.com/shorts/abcdefghijk', 'abcdefghijk'), 0);
  assert.equal(shortsCalls, 0, '쇼츠는 묻지 않는다');
});

const CHAPTERS3 = [0, 600, 1200].map((startSeconds, i) => ({ startSeconds, title: `챕터${i + 1}` }));
const pickButtonsOf = (host) => buttonsOf(host).filter((button) => button.className === 'scene-pick');

test('#2620 챕터를 고르면 끝 칸에 다음 챕터 시작이 들어가고 마지막 챕터는 끝을 비우며 고친 끝은 다음 선택까지 남는다', async () => {
  const doc = fakeDocument();
  const host = doc.createElement('div');
  const start = fakeEl({ value: '' });
  const end = fakeEl({ value: '1:00' });
  const picks = createScenePicks({
    host, startField: start, endField: end, doc,
    fetchImpl: async () => okJson({ fanScenes: [{ startSeconds: 133, fanCount: 3 }], chapters: CHAPTERS3 })
  });
  assert.equal(await picks.load('https://www.youtube.com/watch?v=abcdefghijk', 'abcdefghijk'), 4);
  const buttons = pickButtonsOf(host);
  assert.equal(buttons.length, 4);
  buttons[1].click();
  assert.equal(start.value, '0:00', '첫 챕터 시작');
  assert.equal(end.value, '10:00', '끝 칸에 다음 챕터 시작');
  end.value = '12:34';
  assert.equal(end.value, '12:34', '넣은 뒤에도 끝 칸을 고칠 수 있다');
  buttons[2].click();
  assert.equal(start.value, '10:00', '다른 챕터를 다시 고르면 시작도 새 값으로');
  assert.equal(end.value, '20:00', '끝도 새 값으로 바뀐다');
  buttons[3].click();
  assert.equal(start.value, '20:00', '마지막 챕터 시작');
  assert.equal(end.value, '', '마지막 챕터는 끝 칸을 비운다(영상 끝까지)');
  end.value = '25:00';
  buttons[0].click();
  assert.equal(start.value, '2:13', '팬 장면도 시작 칸은 채운다');
  assert.equal(end.value, '25:00', '팬 장면은 끝 칸을 건드리지 않는다');
});

test('#2620 챕터가 많으면 모두 보기/접기 단추가 붙고 팬 장면 줄은 접지 않으며 챕터가 적으면 단추가 없다', () => {
  assert.equal(CHAPTER_COLLAPSE_MIN, 9);
  const doc = fakeDocument();
  const host = doc.createElement('div');
  const chapters25 = Array.from({ length: 25 }, (_, i) => ({ startSeconds: i * 600, title: `챕터${i + 1}` }));
  const shown = renderScenePicks(host, { fanScenes: [{ startSeconds: 133, fanCount: 3 }], chapters: chapters25 }, { doc });
  assert.equal(shown, 26, '접기 단추는 후보 수에 세지 않는다');
  const toggles = buttonsOf(host).filter((button) => button.className === 'scene-picks-toggle');
  assert.equal(toggles.length, 1, '단추는 챕터 줄 하나뿐이다');
  assert.equal(toggles[0].textContent, '챕터 25개 모두 보기');
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'false');
  const lists = fakeFind(host, (node) => node.className === 'scene-picks-list');
  assert.equal(lists.length, 2);
  assert.equal(lists[0].classList.contains('is-collapsed'), false, '팬 장면 목록은 접지 않는다');
  assert.equal(lists[1].classList.contains('is-collapsed'), true, '챕터 목록은 처음 접힌다');
  toggles[0].click();
  assert.equal(toggles[0].textContent, '접기');
  assert.equal(toggles[0].getAttribute('aria-expanded'), 'true');
  assert.equal(lists[1].classList.contains('is-collapsed'), false, '펼치면 전부 보인다');
  toggles[0].click();
  assert.equal(toggles[0].textContent, '챕터 25개 모두 보기');
  assert.equal(lists[1].classList.contains('is-collapsed'), true, '다시 접힌다');

  const fewHost = doc.createElement('div');
  assert.equal(renderScenePicks(fewHost, { fanScenes: [], chapters: CHAPTERS3 }, { doc }), 3);
  assert.equal(buttonsOf(fewHost).filter((button) => button.className === 'scene-picks-toggle').length, 0, '챕터 3개는 단추가 없다');
});

test('#2620 잘림 표시: 응답 정리와 화면의 앞 30개만 보여요 줄', () => {
  const chapters32 = Array.from({ length: 32 }, (_, i) => ({ startSeconds: i * 600, title: `챕터${i + 1}` }));
  assert.equal(cleanScenePicks({ fanScenes: [], chapters: chapters32, chaptersTruncated: true }).chapters.length, 30, '화면 정리도 30개까지만 남긴다');
  assert.equal(cleanScenePicks({ fanScenes: [], chapters: chapters32, chaptersTruncated: true }).chaptersTruncated, true);
  assert.equal(cleanScenePicks({ fanScenes: [], chapters: CHAPTERS3 }).chaptersTruncated, false, '표시가 없으면 거짓이다');
  assert.equal(cleanScenePicks({ fanScenes: [], chapters: CHAPTERS3, chaptersTruncated: 'yes' }).chaptersTruncated, false, '참이 아닌 값은 거짓으로 본다');

  const doc = fakeDocument();
  const host = doc.createElement('div');
  renderScenePicks(host, { fanScenes: [], chapters: chapters32, chaptersTruncated: true }, { doc });
  assert.ok(fakeText(host).includes('앞 30개만 보여요'), fakeText(host));
  assert.equal(fakeFind(host, (node) => node.className === 'scene-picks-notice').length, 1);

  const plainHost = doc.createElement('div');
  renderScenePicks(plainHost, { fanScenes: [], chapters: chapters32 }, { doc });
  assert.ok(!fakeText(plainHost).includes('앞 30개만 보여요'), '잘리지 않았으면 안내 줄이 없다');
});

// ---- 화면: 담기 확인 창(shell/scout-draft.mjs)에 실제로 이어졌는지 ----

function scoutHarness(sceneAnswer) {
  const doc = fakeDocument();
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
    'scout-tree', 'scout-connect', 'scout-connection-mode', 'scout-note', 'scout-error', 'scout-duplicate',
    'scout-first-line', 'assist-box', 'assist-open', 'assist-chat', 'assist-messages', 'assist-waiting',
    'assist-cancel', 'assist-notice', 'assist-input', 'assist-send', 'assist-apply',
    'scout-form', 'scout-cancel', 'scout-ai-cancel', 'scout-panel', 'scout-ai-row', 'scout-ai-status',
    'scout-ai-tags', 'scout-ai-emotions', 'scout-new-tags-wrap', 'scout-new-tags', 'scout-ai-notice',
    'scout-ai-waiting', 'scout-ai-elapsed', 'scout-title-error', 'scout-connection-mode-row', 'write-panel', 'scout-scenes'
  ]) make(id);
  els.get('scout-scenes').hidden = true;
  const sceneUrls = [];
  const fetchImpl = async (url) => {
    const u = String(url);
    if (u.startsWith('/api/youtube/scene-candidates')) { sceneUrls.push(u); return sceneAnswer(); }
    if (u.includes('/api/youtube/oembed')) return okJson({ title: '긴 공연 영상', authorName: '', thumbnailUrl: '' });
    return { ok: false, status: 404, async json() { return {}; } };
  };
  const describe = (url) => {
    const link = globalThis.LTMediaRules.parseMomentLink(url);
    if (!link.openUrl) return { ...link, kind: link.kind === 'none' ? 'none' : 'invalid', loadUrl: '' };
    return { ...link, loadUrl: link.loadUrl || '' };
  };
  const api = createScoutDraft({
    $: (id) => els.get(id) || null, document: doc, describe, fetchImpl,
    listTrees: () => [],
    getMember: () => ({ snapshot: () => ({ writable: true }) }),
    getSource: () => 'server',
    notify: () => {},
    panel: () => { els.get('scout-panel').open = true; },
    requestClose: () => {}
  });
  return { api, els, sceneUrls };
}

async function settle(check) {
  for (let i = 0; i < 200 && !check(); i += 1) await new Promise((resolve) => setTimeout(resolve, 5));
}

test('담기 확인 창: 긴 영상 주소면 후보가 보이고, 누르면 시작 칸이 그 초로 채워지며 끝은 비운 채 둔다', async () => {
  const h = scoutHarness(() => okJson(PICKS));
  assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  const host = h.els.get('scout-scenes');
  await settle(() => host.hidden === false);
  assert.deepEqual(h.sceneUrls, ['/api/youtube/scene-candidates?v=abcdefghijk']);
  assert.equal(buttonsOf(host).length, 4);
  assert.equal(h.els.get('scout-start').value, '', '후보가 도착해도 칸을 바꾸지 않는다');
  buttonsOf(host)[1].click();
  assert.equal(h.els.get('scout-start').value, '6:30');
  assert.equal(h.els.get('scout-end').value, '', '끝 시간은 사용자가 정한다');
  h.els.get('scout-start').value = '7:00';
  assert.equal(h.els.get('scout-start').value, '7:00', '후보를 고른 뒤에도 직접 고칠 수 있다');
  h.els.get('scout-panel').dispatch('close', {}); // 실제 dialog.close()가 보내는 close 귀
  assert.equal(host.hidden, true, '창을 닫으면 줄을 비운다');
  assert.equal(host.children.length, 0);
});

test('#2620 담기 확인 창: 챕터를 고르면 끝 칸에 다음 챕터 시작이 들어가고 마지막 챕터는 끝을 비운다', async () => {
  const h = scoutHarness(() => okJson({ fanScenes: [], chapters: CHAPTERS3 }));
  assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk' }), true);
  const host = h.els.get('scout-scenes');
  await settle(() => host.hidden === false);
  const buttons = pickButtonsOf(host);
  assert.equal(buttons.length, 3);
  buttons[0].click();
  assert.equal(h.els.get('scout-start').value, '0:00');
  assert.equal(h.els.get('scout-end').value, '10:00', '다음 챕터 시작이 끝 칸에 들어간다');
  h.els.get('scout-end').value = '11:11';
  assert.equal(h.els.get('scout-end').value, '11:11', '고친 끝 값은 그대로 둘 수 있다');
  buttons[2].click();
  assert.equal(h.els.get('scout-start').value, '20:00', '다시 고르면 시작도 바뀐다');
  assert.equal(h.els.get('scout-end').value, '', '마지막 챕터는 끝 칸을 비운다');
});

test('담기 확인 창: 후보 조회가 실패하거나 비어도 창은 열리고 칸은 그대로다', async () => {
  for (const answer of [
    () => ({ ok: false, status: 503, async json() { return {}; } }),
    () => okJson({ fanScenes: [], chapters: [] }),
    () => { throw new Error('offline'); }
  ]) {
    const h = scoutHarness(answer);
    assert.equal(h.api.open({ url: 'https://www.youtube.com/watch?v=abcdefghijk&t=95' }), true);
    await settle(() => h.sceneUrls.length > 0);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(h.els.get('scout-scenes').hidden, true);
    assert.equal(h.els.get('scout-start').value, '1:35', '주소의 시작 초 채움은 그대로');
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

test('#2528 장면 후보: 일반 회원은 하루 횟수에서 챕터만 막히고 관리자·AI 고객·옛 beta 행(Max로 읽음) 회원은 같은 지점을 지나간다', async () => {
  for (const [who, passes] of [['member1', false], ['rootA', true], ['robotB', true], ['betaC', true]]) {
    const client = fakeDataClient();
    const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fakeFans().fn, unlimited: standingResolver(), memberDailyLimit: 3 });
    const chapterCounts = [];
    for (let i = 0; i < 5; i += 1) chapterCounts.push((await handler(sceneRequest(sceneIdOf(300 + i), who))).body.chapters.length);
    assert.deepEqual(chapterCounts, passes ? [3, 3, 3, 3, 3] : [3, 3, 3, 0, 0], who);
    assert.equal(client.calls.videos, passes ? 5 : 3, who + ': 막힌 요청은 호출부를 부르지 않는다');
  }
  const noResolver = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient(), fanScenes: fakeFans().fn, memberDailyLimit: 1 });
  assert.equal((await noResolver(sceneRequest(sceneIdOf(310), 'rootA'))).body.chapters.length, 3);
  assert.deepEqual((await noResolver(sceneRequest(sceneIdOf(311), 'rootA'))).body.chapters, [], '판정 도구가 없으면 모두 일반 회원처럼 센다');
});

test('#2528 장면 후보: 기능 전체 단위 상한과 요청 속도 제한은 세 그룹에도 그대로 걸린다', async () => {
  const client = fakeDataClient({ unitsPerVideo: 1500 });
  const handler = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client, fanScenes: fakeFans().fn, unlimited: standingResolver() });
  assert.equal((await handler(sceneRequest(sceneIdOf(320), 'rootA'))).body.chapters.length, 3);
  assert.equal((await handler(sceneRequest(sceneIdOf(321), 'robotB'))).body.chapters.length, 3);
  assert.deepEqual((await handler(sceneRequest(sceneIdOf(322), 'betaC'))).body.chapters, [], '3000단위를 넘으면 무제한 회원도 챕터를 못 읽는다');
  assert.equal(client.calls.videos, 2, '호출부를 더 부르지 않는다');
  const fixed = Date.parse('2026-12-09T00:00:00Z');
  const fast = createSceneCandidatesHandler({ authenticate, productId: 'lovetree', client: fakeDataClient(), fanScenes: fakeFans().fn, unlimited: standingResolver(), limiter: createRateLimiter({ now: () => fixed }), now: () => fixed });
  for (let i = 0; i < 10; i += 1) assert.equal((await fast(sceneRequest('abcdefghijk', 'rootA'))).status, 200);
  assert.equal((await fast(sceneRequest('abcdefghijk', 'rootA'))).status, 429, '속도 제한은 관리자에게도 걸린다');
});
