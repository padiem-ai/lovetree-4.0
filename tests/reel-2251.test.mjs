import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReelItems, orderReelMoments, REEL_FALLBACK_SECONDS } from '../public/v41/reel.mjs';
import { parseSelectionRoute, visitEntryRoute } from '../public/v41/selection-location.mjs';
import { FALLBACK_SECONDS } from '../public/v41/playback-core.mjs';

// #2251 2단계: 릴 목록 순수 함수 — 책 순서, 구간 규칙, 비공개 표식 제외.
const describe = (url) => /youtu/.test(url || '')
  ? { kind: 'youtube', videoId: (/v=([A-Za-z0-9_-]{6,})/.exec(url)?.[1] || /youtu\.be\/([A-Za-z0-9_-]{6,})/.exec(url)?.[1] || '영상아이디1') }
  : { kind: 'none' };
const titleOf = (m) => m.title || '순간';
const dateOf = (m) => m.date || '';
const yt = (id, extra = {}) => ({ id, title: '순간 ' + id, date: '2026-11-01', note: '한마디 ' + id, url: 'https://www.youtube.com/watch?v=영상' + id, ...extra });

test('#2251 릴 목록: 책 순서대로 구간만 담고 구간이 없으면 30초', () => {
  assert.equal(REEL_FALLBACK_SECONDS, 30);
  assert.equal(REEL_FALLBACK_SECONDS, FALLBACK_SECONDS);
  const items = buildReelItems([
    yt('가', { startSeconds: 90, endSeconds: 100 }),
    yt('나'),
    yt('다', { startSeconds: 42 }),
    yt('라', { startSeconds: 10, endSeconds: 10 }),
  ], describe, titleOf, dateOf);
  assert.deepEqual(items.map((i) => i.id), ['가', '나', '다', '라']);
  assert.deepEqual(
    items.map((i) => [i.start, i.end]),
    [[90, 100], [0, 30], [42, 72], [10, 40]],
  );
  assert.equal(items[1].fallback, true);
  assert.equal(items[0].fallback, false);
  assert.equal(items[0].note, '한마디 가');
  assert.equal(items[2].note, '한마디 다');
});

test('#2251 릴 목록: 비공개 표식 순간은 세 모양 모두 뺀다', () => {
  const items = buildReelItems([
    yt('가', { visibility: 'private' }),
    yt('나', { public: false }),
    yt('다', { private: true }),
    yt('라'),
  ], describe, titleOf, dateOf);
  assert.deepEqual(items.map((i) => i.id), ['라']);
});

test('#2251 릴 목록: 영상 아닌 순간과 잘못된 입력은 뺀다', () => {
  const items = buildReelItems([
    { id: '사진', title: '사진', url: 'https://example.com/photo.jpg' },
    yt('가'),
    null,
    { id: '빈것', title: '빈것' },
  ], describe, titleOf, dateOf);
  assert.deepEqual(items.map((i) => i.id), ['가']);
  assert.deepEqual(buildReelItems(null, describe), []);
  assert.deepEqual(buildReelItems(undefined, describe), []);
  assert.deepEqual(buildReelItems([], describe), []);
});

test('#2251 릴 목록: 같은 영상이라도 순간마다 구간을 각각 담는다', () => {
  const items = buildReelItems([
    yt('가', { startSeconds: 5, endSeconds: 15 }),
    yt('나', { startSeconds: 50, endSeconds: 60 }),
  ], describe, titleOf, dateOf);
  assert.equal(items.length, 2);
  assert.equal(items[0].videoId, items[1].videoId);
  assert.deepEqual(items.map((i) => [i.start, i.end]), [[5, 15], [50, 60]]);
});

test('#2251 릴 구간: 시작·끝이 없는 순간과 끝이 시작보다 앞인 순간도 30초로 계산한다', () => {
  const items = buildReelItems([
    yt('없음'),
    yt('끝만', { endSeconds: 12 }),
    yt('거꾸로', { startSeconds: 20, endSeconds: 10 }),
    yt('같음', { startSeconds: 5, endSeconds: 5 }),
    yt('음수', { startSeconds: 7, endSeconds: -3 }),
  ], describe, titleOf, dateOf);
  assert.deepEqual(items.map((i) => [i.id, i.start, i.end, i.fallback]), [
    ['없음', 0, 30, true],
    ['끝만', 0, 12, false],
    ['거꾸로', 20, 50, true],
    ['같음', 5, 35, true],
    ['음수', 7, 37, true],
  ]);
});

test('#2251 릴 순서: 보드에 저장된 순서(순위 y)가 있으면 그 순서를 따르고 없으면 책 순서다', () => {
  const base = [yt('가'), yt('나'), yt('다'), yt('라')];
  assert.deepEqual(orderReelMoments(base).map((m) => m.id), ['가', '나', '다', '라'], '저장 순서가 없으면 들어온 책 순서');
  const ranked = [
    { ...base[0], y: -10000 + 2 },
    { ...base[1], y: -10000 + 0 },
    { ...base[2], y: -10000 + 1 },
    { ...base[3] },
  ];
  assert.deepEqual(buildReelItems(ranked, describe, titleOf, dateOf).map((i) => i.id), ['나', '다', '가', '라']);
  const slots = [
    { ...base[0], x: 450, y: 150 },
    { ...base[1], x: 150, y: 500 },
    { ...base[2], x: 750, y: 150 },
  ];
  assert.deepEqual(orderReelMoments(slots).map((m) => m.id), ['가', '다', '나'], '옛 핀보드 자리도 위→아래·왼쪽→오른쪽이다');
});

test('#2251 릴은 유튜브 순간만 담는다', () => {
  const items = buildReelItems([
    yt('유튜브'),
    { ...yt('틱톡'), url: 'https://www.tiktok.com/@x/video/1234567890123456789', platform: 'tiktok', videoId: '1234567890123456789' },
    { ...yt('비메오'), url: 'https://vimeo.com/123456', platform: 'vimeo', videoId: '123456' },
  ], describe, titleOf, dateOf);
  assert.deepEqual(items.map((i) => i.id), ['유튜브']);
});

test('#2251 공유 릴 주소: 받은 사람도 같은 릴 주소로 들어온다', () => {
  assert.deepEqual(parseSelectionRoute('#share/public-token/book?reel=1'), {
    scope: 'public', shareId: 'public-token', view: 'book', reel: true, explicit: true,
  });
  assert.equal(visitEntryRoute('public-token', { view: 'book', reel: true }), '#visit/public-token/book?reel=1');
  assert.equal(visitEntryRoute('public-token', { view: 'board', reel: true }), '#visit/public-token/board?reel=1');
});
