// #3193 재생목록 미리보기 서버: 영상 길이(durationSeconds)와 목록 이름(title), 이름 실패, 하루 한도, 옛 칸 유지.
// 진짜 유튜브는 부르지 않는다 — fetchImpl 대역만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createYoutubeDataClient } from '../server/youtube-data.js';
import { createYoutubePlaylistHandler } from '../server/youtube-playlist.js';
import { ApiError } from '../server/errors.js';

const playlistId = 'PL3193testlist0000000000000000000001';
const VID1 = 'dQw4w9WgXcQ';
const VID2 = 'aaaaaaaaaaa';
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const request = (url) => ({ path: '/api/youtube/playlist', method: 'GET', query: new URLSearchParams({ url }) });
const handlerOf = (client, extra = {}) => createYoutubePlaylistHandler({
  authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }),
  productId: 'lovetree-test', client, ...extra
});
const playlistItem = (videoId, title, position) => ({
  snippet: { resourceId: { videoId }, title, position, thumbnails: { medium: { url: 'https://i.ytimg.com/vi/' + videoId + '/mqdefault.jpg' } } }
});
const videoItem = (videoId, title, duration) => ({
  id: videoId,
  snippet: { title, channelTitle: '채널 ' + videoId, publishedAt: '2024-03-05T01:02:03Z', thumbnails: { high: { url: 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' } } },
  ...(duration === undefined ? {} : { contentDetails: { duration } })
});
function fakeYoutube({ pages, videos, playlistAnswer }) {
  const calls = [];
  const fetchImpl = async (input) => {
    const url = new URL(input);
    calls.push(url);
    if (url.pathname.endsWith('/youtube/v3/playlistItems')) {
      const token = url.searchParams.get('pageToken') || '';
      const page = token ? Number(token.replace(/^P/, '')) : 1;
      return jsonResponse((pages[page - 1] || pages[0])());
    }
    if (url.pathname.endsWith('/youtube/v3/videos')) return jsonResponse(videos());
    if (url.pathname.endsWith('/youtube/v3/playlists')) return playlistAnswer();
    throw new Error('unexpected path ' + url.pathname);
  };
  return { calls, fetchImpl };
}

test('#3193 서버: 답에 영상 길이와 목록 이름을 더하고, 옛 칸은 그대로 둔다', async () => {
  const recorded = [];
  const fake = fakeYoutube({
    pages: [() => ({ pageInfo: { totalResults: 2 }, items: [playlistItem(VID1, '첫 영상', 0), playlistItem(VID2, '둘째 영상', 1)] })],
    videos: () => ({ items: [videoItem(VID1, '첫 영상 제목', 'PT1H2M3S'), videoItem(VID2, '둘째 영상 제목', 'PT45S')] }),
    playlistAnswer: () => jsonResponse({ items: [{ id: playlistId, snippet: { title: '내 재생목록' } }] })
  });
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: fake.fetchImpl, onUsage: (metric) => recorded.push(metric) });
  const answer = await handlerOf(client, { onUsage: (metric) => recorded.push(metric) })(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.playlistId, playlistId);
  assert.equal(answer.body.title, '내 재생목록', '목록 이름');
  assert.equal(answer.body.totalResults, 2);
  assert.equal(answer.body.skipped, 0);
  assert.equal(answer.body.missing, 0);
  assert.equal(answer.body.truncated, false);
  assert.deepEqual(answer.body.items, [
    { videoId: VID1, title: '첫 영상 제목', channelTitle: '채널 ' + VID1, thumbnailUrl: 'https://i.ytimg.com/vi/' + VID1 + '/hqdefault.jpg', uploadDate: '2024-03-05', durationSeconds: 3723 },
    { videoId: VID2, title: '둘째 영상 제목', channelTitle: '채널 ' + VID2, thumbnailUrl: 'https://i.ytimg.com/vi/' + VID2 + '/hqdefault.jpg', uploadDate: '2024-03-05', durationSeconds: 45 }
  ]);
  for (const item of answer.body.items) {
    for (const old of ['videoId', 'title', 'channelTitle', 'thumbnailUrl', 'uploadDate']) assert.ok(old in item, '옛 칸 ' + old);
  }
  const titleCall = fake.calls.find((url) => url.pathname.endsWith('/youtube/v3/playlists'));
  assert.equal(titleCall.searchParams.get('id'), playlistId);
  assert.equal(titleCall.searchParams.get('part'), 'snippet');
  assert.deepEqual(fake.calls.map((url) => url.pathname.split('/').pop()), ['playlistItems', 'videos', 'playlists']);
  // 목록 한 쪽(1) + 영상 한 번(1) + 이름 한 번(1) = 하루 한도 3단위
  assert.equal(client.usage().totalUnits, 3);
  assert.equal(client.quota().used, 3);
  assert.deepEqual(client.usage().kinds.playlists, { requests: 1, calls: 1, units: 1, cacheHits: 0 });
  assert.equal(recorded.filter((m) => m === 'youtube_units_playlist').length, 2, '목록 쪽과 이름 쪽 모두 재생목록 단위로 센다');
  assert.equal(recorded.filter((m) => m === 'youtube_units').length, 3);
  assert.equal(recorded.filter((m) => m === 'playlist_import').length, 1);
});

test('#3193 서버: 길이를 모르는 영상은 null 로 두고 날짜 없는 영상은 여전히 missing 으로 뺀다', async () => {
  const fake = fakeYoutube({
    pages: [() => ({ pageInfo: { totalResults: 2 }, items: [playlistItem(VID1, '길이 모름', 0), playlistItem(VID2, '날짜 없음', 1)] })],
    videos: () => ({ items: [videoItem(VID1, '길이 모름'), { id: VID2, snippet: { title: '날짜 없음', channelTitle: '' }, contentDetails: { duration: 'PT9S' } }] }),
    playlistAnswer: () => jsonResponse({ items: [] })
  });
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: fake.fetchImpl });
  const answer = await handlerOf(client)(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.missing, 1);
  assert.equal(answer.body.title, '', '이름을 못 받으면 빈 글');
  assert.equal(answer.body.items.length, 1);
  assert.equal(answer.body.items[0].videoId, VID1);
  assert.equal(answer.body.items[0].durationSeconds, null);
});

test('#3193 서버: 이름을 못 읽어도 목록은 나오고, 이름 호출도 하루 한도에 센다', async () => {
  const failing = fakeYoutube({
    pages: [() => ({ pageInfo: { totalResults: 1 }, items: [playlistItem(VID1, '영상', 0)] })],
    videos: () => ({ items: [videoItem(VID1, '영상', 'PT30S')] }),
    playlistAnswer: () => jsonResponse({ error: { code: 500, errors: [{ reason: 'backendError' }] } }, 500)
  });
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: failing.fetchImpl });
  const answer = await handlerOf(client)(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.title, '');
  assert.equal(answer.body.items.length, 1);
  assert.equal(answer.body.items[0].durationSeconds, 30);
  assert.equal(client.usage().totalUnits, 3, '실패한 이름 호출도 1단위를 쓴다');
  assert.equal(client.usage().kinds.playlists.units, 1);

  // 하루 한도가 2단위: 목록(1) + 영상(1) 뒤 이름(1)은 한도에 막히지만 목록은 그대로 돌아온다.
  const recorded = [];
  const tight = fakeYoutube({
    pages: [() => ({ pageInfo: { totalResults: 1 }, items: [playlistItem(VID1, '영상', 0)] })],
    videos: () => ({ items: [videoItem(VID1, '영상', 'PT30S')] }),
    playlistAnswer: () => jsonResponse({ items: [{ id: playlistId, snippet: { title: '한도 밖 이름' } }] })
  });
  const capped = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: tight.fetchImpl, dailyQuotaCap: 2, onUsage: (m) => recorded.push(m) });
  const got = await handlerOf(capped, { onUsage: (m) => recorded.push(m) })(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(got.status, 200);
  assert.equal(got.body.title, '');
  assert.equal(got.body.items.length, 1);
  assert.equal(capped.usage().totalUnits, 2);
  assert.equal(capped.quota().used, 2);
  assert.equal(recorded.filter((m) => m === 'youtube_quota').length, 1, '이름 호출이 한도에 막힌 것을 센다');
  assert.equal(recorded.filter((m) => m === 'playlist_import').length, 1);

  // 이름을 부를 길이 없는 옛 가짜 클라이언트도 그대로 돈다 — title 은 빈 글.
  const legacy = await handlerOf({
    async playlistItems() { return { items: [{ videoId: VID1, title: '옛', thumbnailUrl: '', position: 0 }], skipped: 0, totalResults: 1, truncated: false }; },
    async videos() { return [{ videoId: VID1, title: '옛 제목', channelTitle: '옛 채널', thumbnailUrl: '', uploadDate: '2024-03-05', durationSeconds: 12 }]; }
  })(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(legacy.status, 200);
  assert.equal(legacy.body.title, '');
  assert.equal(legacy.body.items[0].durationSeconds, 12);
});

test('#3193 서버: 하루 한도가 끝나면 목록도 503 한도 안내로 끝난다', async () => {
  const quotaAnswer = () => jsonResponse({ error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } }, 403);
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: async () => quotaAnswer() });
  const answer = await handlerOf(client)(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 503);
  assert.equal(answer.body.error.code, 'youtube_unavailable');
  assert.deepEqual(answer.body.error.details, { reason: 'quota' });
  assert.equal(client.quota().blocked, true);

  const fake = await handlerOf({
    async playlistItems() { throw new ApiError(503, 'youtube_unavailable', '지금은 불러올 수 없어요.', { reason: 'quota' }); },
    async videos() { return []; }
  })(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(fake.status, 503);
  assert.deepEqual(fake.body.error.details, { reason: 'quota' });
});

test('#3193 서버: 여러 쪽 목록은 쪽마다 1단위, 영상 묶음과 이름까지 모두 한도에 함께 센다', async () => {
  const fake = fakeYoutube({
    pages: [
      () => ({ pageInfo: { totalResults: 2 }, nextPageToken: 'P2', items: [playlistItem(VID1, '첫', 0)] }),
      () => ({ pageInfo: { totalResults: 2 }, items: [playlistItem(VID2, '둘째', 1)] })
    ],
    videos: () => ({ items: [videoItem(VID1, '첫', 'PT10S'), videoItem(VID2, '둘째', 'PT20S')] }),
    playlistAnswer: () => jsonResponse({ items: [{ id: playlistId, snippet: { title: '두 쪽 목록' } }] })
  });
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: fake.fetchImpl });
  const answer = await handlerOf(client)(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.items.length, 2);
  assert.equal(answer.body.title, '두 쪽 목록');
  assert.deepEqual(fake.calls.map((url) => url.pathname.split('/').pop()), ['playlistItems', 'playlistItems', 'videos', 'playlists']);
  assert.equal(client.usage().totalUnits, 4, '목록 두 쪽(2) + 영상(1) + 이름(1)');
  assert.equal(client.quota().used, 4);
  assert.equal(client.usage().kinds.playlistItems.units, 2);
  assert.equal(client.usage().kinds.videos.units, 1);
  assert.equal(client.usage().kinds.playlists.units, 1);
});

test('#3193 서버: 200개 재생목록 한 번에 9단위 — 목록 네 쪽(4) + 영상 네 묶음(4) + 이름(1)', async () => {
  const ids = Array.from({ length: 200 }, (_, i) => 'v' + String(i + 1).padStart(10, '0'));
  const pages = [0, 1, 2, 3].map(p => () => ({
    pageInfo: { totalResults: 200 },
    ...(p < 3 ? { nextPageToken: 'P' + (p + 2) } : {}),
    items: ids.slice(p * 50, p * 50 + 50).map((id, i) => playlistItem(id, '영상 ' + (p * 50 + i), p * 50 + i))
  }));
  const fake = fakeYoutube({
    pages,
    videos: () => ({ items: ids.map((id, i) => videoItem(id, '영상 ' + i, 'PT' + (10 + i) + 'S')) }),
    playlistAnswer: () => jsonResponse({ items: [{ id: playlistId, snippet: { title: '200개 목록' } }] })
  });
  const client = createYoutubeDataClient({ apiKey: 'test-key-3193', fetchImpl: fake.fetchImpl });
  const answer = await handlerOf(client)(request(`https://www.youtube.com/playlist?list=${playlistId}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.title, '200개 목록');
  assert.equal(answer.body.items.length, 200);
  assert.equal(answer.body.items[0].durationSeconds, 10);
  assert.equal(answer.body.items[199].durationSeconds, 209);
  assert.deepEqual(fake.calls.map(url => url.pathname.split('/').pop()), ['playlistItems', 'playlistItems', 'playlistItems', 'playlistItems', 'videos', 'videos', 'videos', 'videos', 'playlists']);
  assert.equal(client.usage().totalUnits, 9);
  assert.equal(client.quota().used, 9);
  assert.deepEqual({
    playlistItems: client.usage().kinds.playlistItems.units,
    videos: client.usage().kinds.videos.units,
    playlists: client.usage().kinds.playlists.units
  }, { playlistItems: 4, videos: 4, playlists: 1 });
});
