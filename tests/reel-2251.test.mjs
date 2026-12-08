import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReelItems, REEL_FALLBACK_SECONDS } from '../public/v41/reel.mjs';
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
