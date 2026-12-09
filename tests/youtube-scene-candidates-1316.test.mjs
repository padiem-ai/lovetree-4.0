// #1316 1단계: 댓글 시간 표시·근처 묶음·설명 챕터를 글만으로 후보로 만든다.
// 외부 호출 없이 입력 글만으로 계약(초 변환·묶음 순서·챕터·엉뚱한 글 거부)을 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCommentTimes,
  clusterTimes,
  parseDescriptionChapters,
  buildSceneCandidates
} from '../server/youtube-scene-candidates.js';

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

test('후보에는 시간 집계만 있고 댓글 원문·작성자는 없다', () => {
  const candidates = buildSceneCandidates({
    commentTexts: ['2:13 닉네임처럼 보이는 글'],
    description: '0:00 시작\n2:13 핵심'
  });
  for (const candidate of candidates) {
    assert.deepEqual(Object.keys(candidate).sort(), ['lastSeconds', 'mentions', 'sources', 'startSeconds', 'title']);
  }
});
