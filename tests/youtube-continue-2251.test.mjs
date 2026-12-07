import test from 'node:test';
import assert from 'node:assert/strict';
import { youtubeContinueFromMoments, isPrivateMoment, YOUTUBE_CONTINUE_BASE } from '../public/v41/youtube-continue.mjs';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';

const A = 'dQw4w9WgXcQ';
const B = '9bZkp7q19f0';
const C = 'kJQP7kiw5Fk';
const yt = (id) => `https://www.youtube.com/watch?v=${id}`;
const short = (id) => `https://youtu.be/${id}`;

test('#2251 함수: 화면 순서를 그대로 잇는다', () => {
  const input = [{ url: yt(B) }, { url: short(A) }, { externalUrl: yt(C) }];
  const result = youtubeContinueFromMoments(input);
  assert.equal(result.url, YOUTUBE_CONTINUE_BASE + [B, A, C].join(','));
  assert.equal(result.truncated, false);
  assert.equal(result.count, 3);
});

test('#2251 함수: 같은 id는 처음 것만 남긴다', () => {
  const input = [{ url: yt(A) }, { url: short(A) }, { url: yt(B) }, { videoId: A }];
  const result = youtubeContinueFromMoments(input);
  assert.equal(result.url, YOUTUBE_CONTINUE_BASE + [A, B].join(','));
  assert.equal(result.count, 2);
});

test('#2251 함수: 잘못된 id와 영상이 아닌 순간은 뺀다', () => {
  const input = [
    { url: 'https://example.com/a.jpg' },
    { url: 'https://www.youtube.com/watch?v=short' },
    { url: 'https://www.youtube.com/watch?v=toolongid1234' },
    { url: 'https://www.youtube.com/playlist?list=PL123' },
    { url: '' },
    {},
    null,
    { url: yt(A) },
  ];
  const result = youtubeContinueFromMoments(input);
  assert.equal(result.url, YOUTUBE_CONTINUE_BASE + A);
  assert.equal(result.count, 1);
});

test('#2251 함수: 기존 추출 함수와 같은 판정이다', () => {
  for (const url of [yt(A), short(B), `https://www.youtube.com/shorts/${C}`, 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg']) {
    const fromFn = youtubeContinueFromMoments([{ url }]);
    const want = youtubeIdFrom(url, { allowThumbnail: false });
    if (want) assert.equal(fromFn.url, YOUTUBE_CONTINUE_BASE + want, url);
    else assert.equal(fromFn.url, null, url);
  }
});

test('#2251 함수: 50개를 넘으면 앞의 50개만 쓰고 잘렸다고 표시한다', () => {
  const many = Array.from({ length: 55 }, (_, i) => ({ url: yt(String(i).padStart(11, '0')) }));
  const result = youtubeContinueFromMoments(many);
  assert.equal(result.count, 50);
  assert.equal(result.truncated, true);
  assert.equal(result.url, YOUTUBE_CONTINUE_BASE + many.slice(0, 50).map((m) => youtubeIdFrom(m.url)).join(','));
});

test('#2251 함수: 정확히 50개면 잘리지 않았다', () => {
  const fifty = Array.from({ length: 50 }, (_, i) => ({ url: yt(String(i).padStart(11, '0')) }));
  const result = youtubeContinueFromMoments(fifty);
  assert.equal(result.count, 50);
  assert.equal(result.truncated, false);
});

test('#2251 함수: 남는 id가 0개면 null이다', () => {
  assert.deepEqual(youtubeContinueFromMoments([]), { url: null, truncated: false, count: 0 });
  assert.deepEqual(youtubeContinueFromMoments([{ url: 'https://example.com/x.jpg' }]), { url: null, truncated: false, count: 0 });
  assert.deepEqual(youtubeContinueFromMoments(null), { url: null, truncated: false, count: 0 });
  assert.deepEqual(youtubeContinueFromMoments(undefined), { url: null, truncated: false, count: 0 });
});

test('#2251 함수: 비공개 표식이 있는 순간은 화면 표시와 상관없이 뺀다', () => {
  const input = [
    { url: yt(A), visibility: 'private' },
    { url: yt(B), public: false },
    { url: yt(C), private: true },
    { url: yt('JGwWNGJdvx8') },
  ];
  const result = youtubeContinueFromMoments(input);
  assert.equal(result.url, YOUTUBE_CONTINUE_BASE + 'JGwWNGJdvx8');
  assert.equal(isPrivateMoment(input[0]), true);
  assert.equal(isPrivateMoment(input[3]), false);
});
