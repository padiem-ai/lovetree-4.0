import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createYoutubeDataClient,
  exposedVideo,
  youtubePlaylistId,
  YOUTUBE_UNAVAILABLE_MESSAGE
} from '../server/youtube-data.js';
import { ApiError } from '../server/errors.js';
import { createYoutubePlaylistHandler } from '../server/youtube-playlist.js';
import { createYoutubeSearchHandler, YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE, YOUTUBE_SEARCH_LIMIT_MESSAGE } from '../server/youtube-search.js';
import { createUnlimitedResolver, SEARCH_TIER_LIMITS } from '../server/member-tier.js';

const FAKE_KEY = 'fake-test-key-do-not-print';
process.env.LT_YOUTUBE_API_KEY = FAKE_KEY;

const pacificToday = (t = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(t);

const VID1 = 'abcdefghijk';
const VID2 = '12345678901';
const VID3 = 'xyzXYZ123-_';
const PLAYLIST = 'PL1234567890abcdefghijklmnopqrstuv';

const jsonResponse = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, async json() { return data; } });

function videoItem(id, extra = {}) {
  return {
    id,
    snippet: {
      title: `영상 ${id}`,
      channelTitle: '채널',
      publishedAt: '2024-03-05T12:34:56Z',
      categoryId: '10',
      tags: ['노래', '라이브'],
      thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
      ...extra.snippet
    },
    contentDetails: { duration: 'PT3M25S', ...extra.contentDetails }
  };
}

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    const parsed = new URL(url);
    const handler = routes[parsed.pathname];
    if (!handler) return jsonResponse({}, 404);
    return handler(parsed, init);
  };
  return { calls, fetchImpl };
}

function assertUnavailable(error) {
  assert.ok(error instanceof ApiError);
  assert.equal(error.status, 503);
  assert.equal(error.code, 'youtube_unavailable');
  assert.equal(error.message, YOUTUBE_UNAVAILABLE_MESSAGE);
  assert.ok(!JSON.stringify([error.code, error.message, error.details]).includes(FAKE_KEY));
  return true;
}

test('재생목록 주소에서 id만 뽑고, 닮은 호스트·영상 주소는 막는다', () => {
  assert.equal(youtubePlaylistId(`https://www.youtube.com/playlist?list=${PLAYLIST}`), PLAYLIST);
  assert.equal(youtubePlaylistId(`https://www.youtube.com/watch?v=${VID1}&list=${PLAYLIST}`), PLAYLIST);
  assert.equal(youtubePlaylistId(`https://music.youtube.com/playlist?list=${PLAYLIST}`), PLAYLIST);
  assert.equal(youtubePlaylistId(PLAYLIST), PLAYLIST);
  for (const bad of [
    '',
    `https://www.youtube.com/watch?v=${VID1}`,
    `https://youtube.com.evil.example/playlist?list=${PLAYLIST}`,
    `http://www.youtube.com/playlist?list=${PLAYLIST}`,
    'https://www.youtube.com/playlist?list=bad id!',
    VID1
  ]) {
    assert.equal(youtubePlaylistId(bad), null, bad);
  }
});

test('videos.list는 모아 부르고 제목·채널·업로드 날짜·길이·설명만 남긴다', async () => {
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => {
      const ids = url.searchParams.get('id').split(',');
      return jsonResponse({ items: ids.map((id) => videoItem(id)) });
    }
  });
  const client = createYoutubeDataClient({ fetchImpl });
  const [first] = await client.videos([VID1, VID2]);
  assert.deepEqual(first, {
    videoId: VID1,
    title: `영상 ${VID1}`,
    channelTitle: '채널',
    publishedAt: '2024-03-05T12:34:56Z',
    uploadDate: '2024-03-05',
    thumbnailUrl: `https://i.ytimg.com/vi/${VID1}/hqdefault.jpg`,
    durationSeconds: 205,
    categoryId: '10',
    tags: ['노래', '라이브'],
    description: '',
    cached: false
  });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).pathname, '/youtube/v3/videos');
  assert.equal(new URL(calls[0].url).searchParams.get('id'), `${VID1},${VID2}`);
  assert.equal(calls[0].init.headers['x-goog-api-key'], FAKE_KEY);
  assert.ok(!calls[0].url.includes(FAKE_KEY));
  const quota = client.quota();
  assert.equal(quota.date, pacificToday());
  assert.equal(quota.used, 1);
  assert.equal(quota.cap, 9000);
  assert.equal(quota.remaining, 8999);
  assert.equal(quota.blocked, false);
  assert.match(quota.resetsAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
});

test('#1316 설명은 5000자까지만 남기고 나머지는 버린다', () => {
  const withDescription = exposedVideo(videoItem(VID1, { snippet: { description: '0:00 시작\n2:13 핵심' } }));
  assert.equal(withDescription.description, '0:00 시작\n2:13 핵심');
  const long = exposedVideo(videoItem(VID1, { snippet: { description: '가'.repeat(6000) } }));
  assert.equal(long.description.length, 5000);
  assert.equal(exposedVideo(videoItem(VID1)).description, '');
});

test('영상 정보는 id별로 캐시되고, 캐시 만료 뒤에는 다시 부른다', async () => {
  let clock = Date.parse('2026-12-09T00:00:00Z');
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
  });
  const client = createYoutubeDataClient({ fetchImpl, ttlMs: 1000, now: () => clock });
  assert.equal((await client.videos([VID1]))[0].cached, false);
  assert.equal((await client.videos([VID1]))[0].cached, true);
  assert.equal(calls.length, 1);
  assert.equal(client.quota().used, 1);
  clock += 2000;
  assert.equal((await client.videos([VID1]))[0].cached, false);
  assert.equal(calls.length, 2);
  assert.deepEqual(await client.videos([]), []);
  assert.deepEqual(await client.videos(['bad-id']), []);
  assert.equal(calls.length, 2);
});

test('키가 없으면 호출하지 않고 같은 안내로 끝낸다', async () => {
  const saved = process.env.LT_YOUTUBE_API_KEY;
  delete process.env.LT_YOUTUBE_API_KEY;
  try {
    const { calls, fetchImpl } = fakeFetch({ '/youtube/v3/videos': () => jsonResponse({ items: [] }) });
    const client = createYoutubeDataClient({ fetchImpl });
    await assert.rejects(() => client.videos([VID1]), assertUnavailable);
    assert.equal(calls.length, 0);
    assert.equal(client.quota().used, 0);
  } finally {
    process.env.LT_YOUTUBE_API_KEY = saved;
  }
});

test('하루 상한에 닿으면 더 부르지 않고, 날짜가 바뀌면 다시 쓸 수 있다', async () => {
  let clock = Date.parse('2026-12-09T07:00:00Z');
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
  });
  const client = createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 1, now: () => clock });
  await client.videos([VID1]);
  await assert.rejects(() => client.videos([VID2]), assertUnavailable);
  assert.equal(calls.length, 1);
  clock = Date.parse('2026-12-09T08:00:01Z');
  await client.videos([VID2]);
  assert.equal(calls.length, 2);
  assert.equal(client.quota().used, 1);
});

test('위쪽 실패·연결 실패는 캐시하지 않고 같은 안내로 끝낸다', async () => {
  let fail = true;
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': () => (fail ? jsonResponse({ error: { message: 'boom' } }, 500) : jsonResponse({ items: [videoItem(VID1)] }))
  });
  const client = createYoutubeDataClient({ fetchImpl });
  await assert.rejects(() => client.videos([VID1]), assertUnavailable);
  fail = false;
  assert.equal((await client.videos([VID1]))[0].videoId, VID1);
  assert.equal(calls.length, 2);
  assert.equal(client.size(), 1);

  const broken = createYoutubeDataClient({ fetchImpl: async () => { throw new Error('down'); } });
  await assert.rejects(() => broken.videos([VID1]), assertUnavailable);
});

test('썸네일은 https ytimg만 남기고, 잘못된 길이는 null로 둔다', () => {
  const bad = exposedVideo({
    id: VID1,
    snippet: { title: 'x', publishedAt: 'not-a-date', thumbnails: { high: { url: 'http://i.ytimg.com/vi/x/hq.jpg' }, maxres: { url: 'https://evil.example/x.jpg' } } },
    contentDetails: { duration: 'P1D' }
  });
  assert.equal(bad.thumbnailUrl, '');
  assert.equal(bad.uploadDate, '');
  assert.equal(bad.durationSeconds, null);
  assert.equal(exposedVideo(videoItem(VID2, { contentDetails: { duration: 'PT1H2M3S' } })).durationSeconds, 3723);
  assert.equal(exposedVideo({ id: 'bad', snippet: {} }), null);
});

function playlistItem(videoId, title, position) {
  return {
    snippet: {
      title,
      position,
      resourceId: { videoId },
      thumbnails: { high: { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` } }
    },
    contentDetails: { videoId }
  };
}

test('playlistItems.list는 페이지를 넘겨 모두 모으고 지운·비공개 항목은 건너뛴다', async () => {
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/playlistItems': (url) => {
      assert.equal(url.searchParams.get('playlistId'), PLAYLIST);
      if (!url.searchParams.get('pageToken')) {
        return jsonResponse({
          pageInfo: { totalResults: 3 },
          nextPageToken: 'PAGE2',
          items: [playlistItem(VID1, '첫 영상', 0), playlistItem(VID3, 'Deleted video', 1)]
        });
      }
      return jsonResponse({ pageInfo: { totalResults: 3 }, items: [playlistItem(VID2, '둘째 영상', 2)] });
    }
  });
  const client = createYoutubeDataClient({ fetchImpl });
  const result = await client.playlistItems({ playlistId: `https://www.youtube.com/playlist?list=${PLAYLIST}` });
  assert.deepEqual(result.items.map((item) => item.videoId), [VID1, VID2]);
  assert.equal(result.items[0].title, '첫 영상');
  assert.equal(result.skipped, 1);
  assert.equal(result.totalResults, 3);
  assert.equal(result.truncated, false);
  assert.equal(calls.length, 2);
  assert.equal(client.quota().used, 2);
  await assert.rejects(
    () => client.playlistItemsPage({ playlistId: `https://www.youtube.com/watch?v=${VID1}` }),
    (error) => error instanceof ApiError && error.status === 400 && error.code === 'youtube_playlist'
  );
  assert.equal(calls.length, 2);
});

test('commentThreads.list는 본문·좋아요·시간만 남기고 작성자는 남기지 않는다', async () => {
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/commentThreads': (url) => {
      assert.equal(url.searchParams.get('videoId'), VID1);
      assert.equal(url.searchParams.get('order'), 'time');
      return jsonResponse({
        pageInfo: { totalResults: 1 },
        items: [{
          id: 'thread1',
          snippet: {
            totalReplyCount: 2,
            topLevelComment: {
              id: 'comment1',
              snippet: {
                textOriginal: '2:13 여기 좋아요',
                textDisplay: '2:13 여기 좋아요',
                authorDisplayName: '누군가',
                likeCount: 7,
                publishedAt: '2024-03-06T00:00:00Z',
                updatedAt: '2024-03-06T00:00:00Z'
              }
            }
          }
        }]
      });
    }
  });
  const client = createYoutubeDataClient({ fetchImpl });
  const result = await client.commentThreads({ videoId: `https://www.youtube.com/watch?v=${VID1}`, order: 'time' });
  assert.equal(result.items.length, 1);
  assert.deepEqual(Object.keys(result.items[0]).sort(), ['commentId', 'likeCount', 'publishedAt', 'text', 'totalReplyCount', 'updatedAt']);
  assert.equal(result.items[0].text, '2:13 여기 좋아요');
  assert.equal(result.items[0].likeCount, 7);
  assert.equal(result.items[0].totalReplyCount, 2);
  assert.ok(!JSON.stringify(result).includes('누군가'));
  assert.equal(calls.length, 1);
  await assert.rejects(
    () => client.commentThreads({ videoId: 'bad' }),
    (error) => error instanceof ApiError && error.status === 400 && error.code === 'youtube_id'
  );
  assert.equal(calls.length, 1);
});

test('실제로 부르는 경로는 세 가지뿐이다', async () => {
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) }),
    '/youtube/v3/playlistItems': () => jsonResponse({ pageInfo: { totalResults: 0 }, items: [] }),
    '/youtube/v3/commentThreads': () => jsonResponse({ pageInfo: { totalResults: 0 }, items: [] })
  });
  const client = createYoutubeDataClient({ fetchImpl });
  await client.videos([VID1]);
  await client.playlistItemsPage({ playlistId: PLAYLIST });
  await client.commentThreads({ videoId: VID1 });
  const paths = new Set(calls.map((call) => new URL(call.url).pathname));
  assert.deepEqual([...paths].sort(), ['/youtube/v3/commentThreads', '/youtube/v3/playlistItems', '/youtube/v3/videos']);
  for (const call of calls) assert.ok(!call.url.includes(FAKE_KEY));
});
// ---- 재생목록 미리보기 핸들러(#822 1단계) — 클라이언트는 가짜로만 세운다 ----

function playlistHandler(client, authenticate) {
  return createYoutubePlaylistHandler({
    productId: 'lovetree-test',
    client,
    authenticate: authenticate ?? (async () => ({ productId: 'lovetree-test', subjectId: 'bob' }))
  });
}

const playlistRequest = (url) => ({ path: '/api/youtube/playlist', method: 'GET', query: new URLSearchParams({ url }) });

test('미리보기는 목록과 영상 정보를 합치고, 날짜 없는 영상은 missing으로 센다', async () => {
  const seen = [];
  const client = {
    async playlistItems({ playlistId }) {
      seen.push(['playlistItems', playlistId]);
      return {
        items: [
          { videoId: VID1, title: '목록의 제목', thumbnailUrl: 'https://i.ytimg.com/vi/x/list.jpg', position: 0 },
          { videoId: VID2, title: '둘째', thumbnailUrl: '', position: 1 },
          { videoId: VID3, title: '셋째', thumbnailUrl: '', position: 2 }
        ],
        skipped: 2,
        totalResults: 5,
        truncated: false
      };
    },
    async videos(ids) {
      seen.push(['videos', ids]);
      return [
        { videoId: VID1, title: '영상 제목', channelTitle: '채널', thumbnailUrl: 'https://i.ytimg.com/vi/x/hq.jpg', uploadDate: '2024-03-05' },
        { videoId: VID2, title: '날짜 없음', channelTitle: '', thumbnailUrl: '', uploadDate: '' }
      ];
    }
  };
  const answer = await playlistHandler(client)(playlistRequest(`https://www.youtube.com/playlist?list=${PLAYLIST}`));
  assert.equal(answer.status, 200);
  assert.equal(answer.body.playlistId, PLAYLIST);
  assert.equal(answer.body.totalResults, 5);
  assert.equal(answer.body.skipped, 2);
  assert.equal(answer.body.missing, 2);
  assert.deepEqual(answer.body.items, [{
    videoId: VID1,
    title: '영상 제목',
    channelTitle: '채널',
    thumbnailUrl: 'https://i.ytimg.com/vi/x/hq.jpg',
    uploadDate: '2024-03-05'
  }]);
  assert.deepEqual(seen, [['playlistItems', PLAYLIST], ['videos', [VID1, VID2, VID3]]]);
});

test('미리보기는 잘못된 주소면 부르지 않고, 공통 실패는 같은 안내로 전한다', async () => {
  let calls = 0;
  const client = {
    async playlistItems() { calls += 1; throw new ApiError(503, 'youtube_unavailable', YOUTUBE_UNAVAILABLE_MESSAGE, { reason: 'quota' }); },
    async videos() { calls += 1; return []; }
  };
  const bad = await playlistHandler(client)(playlistRequest(`https://www.youtube.com/watch?v=${VID1}`));
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, 'youtube_playlist');
  assert.equal(calls, 0);

  const limited = await playlistHandler(client)(playlistRequest(`https://www.youtube.com/playlist?list=${PLAYLIST}`));
  assert.equal(limited.status, 503);
  assert.deepEqual(limited.body, { error: { code: 'youtube_unavailable', message: YOUTUBE_UNAVAILABLE_MESSAGE, details: { reason: 'quota' } } });
  assert.equal(calls, 1);

  const loggedOut = await playlistHandler(client, async () => { throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.'); })(playlistRequest(`https://www.youtube.com/playlist?list=${PLAYLIST}`));
  assert.equal(loggedOut.status, 401);
  assert.equal(calls, 1);
});

// #822: 공개로 읽을 수 없는 재생목록은 이유 코드로 나눈다(가짜 구글 답 — 본문에 키·글을 넣어 새지 않는지 본다).
const MIX = `RD${VID1}`;
const googleError = (status, reason) => jsonResponse({ error: { code: status, message: `google said ${FAKE_KEY}`, errors: [{ reason, message: 'google detail' }] } }, status);

test('#822 재생목록을 읽을 수 없다는 구글 답은 not_found·mix로 나누고, 그 밖은 지금처럼 공통 실패로 둔다', async () => {
  const rows = [
    [PLAYLIST, googleError(404, 'playlistNotFound'), 404, 'youtube_playlist', 'not_found'],
    [PLAYLIST, googleError(400, 'invalid'), 404, 'youtube_playlist', 'not_found'],
    [PLAYLIST, googleError(403, 'playlistItemsNotAccessible'), 404, 'youtube_playlist', 'not_found'],
    [MIX, googleError(404, 'playlistNotFound'), 404, 'youtube_playlist', 'mix'],
    [MIX, googleError(400, 'invalid'), 404, 'youtube_playlist', 'mix'],
    [PLAYLIST, googleError(400, 'keyInvalid'), 503, 'youtube_unavailable', 'upstream'],
    [PLAYLIST, googleError(500, 'backendError'), 503, 'youtube_unavailable', 'upstream'],
    [MIX, googleError(403, 'quotaExceeded'), 503, 'youtube_unavailable', 'quota'],
  ];
  for (const [playlistId, answer, status, code, reason] of rows) {
    const client = createYoutubeDataClient({ fetchImpl: async () => answer });
    await assert.rejects(() => client.playlistItemsPage({ playlistId }), (error) => {
      assert.ok(error instanceof ApiError);
      assert.deepEqual([error.status, error.code, error.details], [status, code, { reason }], `${playlistId} ${answer.status}`);
      const printed = JSON.stringify([error.message, error.details]);
      assert.ok(!printed.includes(FAKE_KEY) && !printed.includes('google'), printed);
      return true;
    });
  }
  // 같은 404라도 영상 읽기는 재생목록 안내로 바꾸지 않는다.
  const videosOnly = createYoutubeDataClient({ fetchImpl: async () => googleError(404, 'videoNotFound') });
  await assert.rejects(() => videosOnly.videos([VID1]), (error) => assertUnavailable(error) && error.details.reason === 'upstream');
});

test('#822 미리보기 실패 응답에는 이유 코드만 싣고 구글 본문·키는 싣지 않는다', async () => {
  const rows = [
    [`https://www.youtube.com/playlist?list=${PLAYLIST}`, googleError(404, 'playlistNotFound'), 404, 'youtube_playlist', 'not_found'],
    [`https://www.youtube.com/watch?v=${VID1}&list=${MIX}&start_radio=1`, googleError(404, 'playlistNotFound'), 404, 'youtube_playlist', 'mix'],
    [`https://www.youtube.com/playlist?list=${PLAYLIST}`, googleError(500, 'backendError'), 503, 'youtube_unavailable', 'upstream'],
  ];
  for (const [address, answer, status, code, reason] of rows) {
    const response = await playlistHandler(createYoutubeDataClient({ fetchImpl: async () => answer }))(playlistRequest(address));
    assert.equal(response.status, status, address);
    assert.deepEqual(Object.keys(response.body.error).sort(), ['code', 'details', 'message']);
    assert.equal(response.body.error.code, code);
    assert.deepEqual(response.body.error.details, { reason });
    const printed = JSON.stringify(response.body);
    assert.ok(!printed.includes(FAKE_KEY) && !printed.includes('google'), printed);
  }
});

// ---- 사용량 집계(#2407 읽기 함수) — 건수만 세고 내용은 남기지 않는다 ----

test('호출 종류별 요청·호출·단위·캐시 적중을 하루 집계로 읽는다', async () => {
  const { fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) }),
    '/youtube/v3/playlistItems': (url) => (url.searchParams.get('pageToken')
      ? jsonResponse({ pageInfo: { totalResults: 2 }, items: [playlistItem(VID2, '둘째 영상', 1)] })
      : jsonResponse({ pageInfo: { totalResults: 2 }, nextPageToken: 'PAGE2', items: [playlistItem(VID1, '첫 영상', 0)] })),
    '/youtube/v3/commentThreads': () => jsonResponse({
      pageInfo: { totalResults: 1 },
      items: [{
        id: 'thread1',
        snippet: {
          totalReplyCount: 0,
          topLevelComment: { id: 'comment1', snippet: { textOriginal: '2:13 여기 좋아요', likeCount: 3, publishedAt: '2024-03-06T00:00:00Z', updatedAt: '2024-03-06T00:00:00Z' } }
        }
      }]
    })
  });
  const client = createYoutubeDataClient({ fetchImpl });
  await client.videos([VID1, VID2]);
  await client.videos([VID1, VID3]);
  await client.playlistItems({ playlistId: PLAYLIST });
  await client.commentThreads({ videoId: VID1 });

  const usage = client.usage();
  assert.equal(usage.date, pacificToday());
  assert.equal(usage.totalUnits, 5);
  assert.equal(usage.totalUnits, client.quota().used);
  assert.deepEqual(usage.kinds.videos, { requests: 2, calls: 2, units: 2, cacheHits: 1 });
  assert.deepEqual(usage.kinds.playlistItems, { requests: 2, calls: 2, units: 2, cacheHits: 0 });
  assert.deepEqual(usage.kinds.commentThreads, { requests: 1, calls: 1, units: 1, cacheHits: 0 });
  const printed = JSON.stringify(usage);
  assert.ok(!printed.includes('영상'));
  assert.ok(!printed.includes('2:13'));
  usage.kinds.videos.calls = 999;
  assert.equal(client.usage().kinds.videos.calls, 2);
});

// #2407 3단계: 호출 지점에서 날짜별 합계 이름이 1씩 오른다. 제목·댓글 원문은 넘기지 않고,
// 세기가 던져도 호출 결과는 그대로다.
test('#2407 3단계 유튜브 계측: 단위·종류별·캐시 적중이 이름만으로 오른다', async () => {
  const recorded = [];
  const { fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) }),
    '/youtube/v3/playlistItems': () => jsonResponse({ pageInfo: { totalResults: 1 }, items: [playlistItem(VID1, '첫 영상', 0)] }),
    '/youtube/v3/commentThreads': () => jsonResponse({ pageInfo: { totalResults: 0 }, items: [] })
  });
  const client = createYoutubeDataClient({ fetchImpl, onUsage: (metric) => recorded.push(metric) });
  await client.videos([VID1]);
  await client.videos([VID1]); // 캐시 적중 — 단위는 안 오른다
  await client.playlistItems({ playlistId: PLAYLIST });
  await client.commentThreads({ videoId: VID1 });
  const count = (metric) => recorded.filter((name) => name === metric).length;
  assert.equal(count('youtube_units'), 3, '실제 호출 3번만 단위로 센다');
  assert.equal(count('youtube_units_videos'), 1);
  assert.equal(count('youtube_units_playlist'), 1);
  assert.equal(count('youtube_units_comments'), 1);
  assert.equal(count('youtube_cache_hits'), 1);
  assert.equal(count('youtube_quota'), 0);
  assert.equal(count('youtube_failed'), 0);
  const joined = recorded.join(',');
  assert.ok(!joined.includes('영상') && !joined.includes(VID1), '영상 제목·id가 세기에 실렸다');
});

test('#2407 3단계 유튜브 계측: 한도 걸림과 실패를 나누고 세기 실패를 삼킨다', async () => {
  const recorded = [];
  const { fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ error: { code: 500, errors: [{ reason: 'backendError' }] } }, 500)
  });
  const client = createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 1, onUsage: (metric) => recorded.push(metric) });
  await assert.rejects(() => client.videos([VID1]), assertUnavailable);
  assert.equal(recorded.filter((m) => m === 'youtube_failed').length, 1, '상위 실패는 실패로 센다');
  assert.equal(recorded.filter((m) => m === 'youtube_units').length, 1, '호출한 단위는 실패해도 센다');
  // 상한에 걸린 다음 호출은 단위를 안 쓰고 한도로만 센다.
  recorded.length = 0;
  await assert.rejects(() => client.videos([VID2]), assertUnavailable);
  assert.deepEqual(recorded, ['youtube_quota']);
  // 구글이 한도 초과로 답하면 blocked와 함께 한도로 센다.
  const recorded2 = [];
  const quotaFetch = async () => jsonResponse({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }, 403);
  const blockedClient = createYoutubeDataClient({ fetchImpl: quotaFetch, onUsage: (metric) => recorded2.push(metric) });
  await assert.rejects(() => blockedClient.videos([VID1]), assertUnavailable);
  assert.ok(recorded2.includes('youtube_quota') && !recorded2.includes('youtube_failed'), '구글 한도 답은 한도로만 센다');
  // 세기가 던져도 호출 결과는 그대로다.
  const throwing = createYoutubeDataClient({
    fetchImpl: async () => jsonResponse({ items: [videoItem(VID1)] }),
    onUsage: () => { throw new Error('counter down'); }
  });
  const found = await throwing.videos([VID1]);
  assert.equal(found.length, 1);
  assert.equal(found[0].videoId, VID1);
});

// #2407 3단계: 재생목록 가져오기 성공·실패. 주소가 틀려 시도 전 거부는 세지 않고, 세기 실패를 삼킨다.
test('#2407 3단계 가져오기 계측: 성공 1·실패 1, 시도 전 거부는 안 셈', async () => {
  const recorded = [];
  const okClient = {
    async playlistItems() { return { items: [], skipped: 0, totalResults: 0, truncated: false }; },
    async videos() { return []; }
  };
  const handler = createYoutubePlaylistHandler({
    authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }),
    productId: 'lovetree-test', client: okClient, onUsage: (metric) => recorded.push(metric)
  });
  const request = (url) => ({ path: '/api/youtube/playlist', method: 'GET', query: new URLSearchParams({ url }) });
  assert.equal((await handler(request(`https://www.youtube.com/playlist?list=${PLAYLIST}`))).status, 200);
  assert.deepEqual(recorded, ['playlist_import']);
  assert.equal((await handler(request('https://www.youtube.com/watch?v=abc'))).status, 400);
  assert.deepEqual(recorded, ['playlist_import'], '주소가 틀려 부르지 않은 시도는 세지 않는다');

  const failing = createYoutubePlaylistHandler({
    authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }),
    productId: 'lovetree-test',
    client: {
      async playlistItems() { throw new ApiError(503, 'youtube_unavailable', YOUTUBE_UNAVAILABLE_MESSAGE, { reason: 'quota' }); },
      async videos() { return []; }
    },
    onUsage: (metric) => recorded.push(metric)
  });
  assert.equal((await failing(request(`https://www.youtube.com/playlist?list=${PLAYLIST}`))).status, 503);
  assert.deepEqual(recorded, ['playlist_import', 'playlist_import_failed']);
  // 세기가 던져도 가져오기는 성공으로 끝난다.
  const throwing = createYoutubePlaylistHandler({
    authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }),
    productId: 'lovetree-test', client: okClient,
    onUsage: () => { throw new Error('counter down'); }
  });
  assert.equal((await throwing(request(`https://www.youtube.com/playlist?list=${PLAYLIST}`))).status, 200);
  assert.ok(!recorded.join(',').includes(PLAYLIST), '목록 주소가 세기에 실렸다');
});

test('한도에 막힌 요청은 단위에 안 세고, 날짜가 바뀌면 집계도 다시 시작한다', async () => {
  let clock = Date.parse('2026-12-09T07:30:00Z');
  const { fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
  });
  const client = createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 1, now: () => clock });
  await client.videos([VID1]);
  await assert.rejects(() => client.videos([VID2]), assertUnavailable);
  assert.deepEqual(client.usage().kinds.videos, { requests: 2, calls: 1, units: 1, cacheHits: 0 });
  assert.equal(client.usage().totalUnits, 1);
  clock = Date.parse('2026-12-09T08:30:00Z');
  const nextDay = client.usage();
  assert.equal(nextDay.date, '2026-12-09');
  assert.deepEqual(nextDay.kinds.videos, { requests: 0, calls: 0, units: 0, cacheHits: 0 });
  assert.equal(nextDay.totalUnits, 0);
});

// ---- 태평양 시간 하루 기준·기본 상한·한도 잠금 ----

test('기본 상한은 9000이고 환경 변수로 조정하며 직접 준 값이 먼저다', () => {
  const saved = process.env.LT_YOUTUBE_DAILY_CAP;
  const fetchImpl = async () => jsonResponse({ items: [] });
  try {
    delete process.env.LT_YOUTUBE_DAILY_CAP;
    assert.equal(createYoutubeDataClient({ fetchImpl }).quota().cap, 9000);
    process.env.LT_YOUTUBE_DAILY_CAP = '2';
    assert.equal(createYoutubeDataClient({ fetchImpl }).quota().cap, 2);
    assert.equal(createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 5 }).quota().cap, 5);
    process.env.LT_YOUTUBE_DAILY_CAP = 'abc';
    assert.equal(createYoutubeDataClient({ fetchImpl }).quota().cap, 9000);
    process.env.LT_YOUTUBE_DAILY_CAP = '0';
    assert.equal(createYoutubeDataClient({ fetchImpl }).quota().cap, 9000);
  } finally {
    if (saved === undefined) delete process.env.LT_YOUTUBE_DAILY_CAP;
    else process.env.LT_YOUTUBE_DAILY_CAP = saved;
  }
});

test('하루는 태평양 자정으로 바뀌고 UTC 날짜만 바뀌어서는 바뀌지 않는다', async () => {
  const videosRoute = (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) });
  let summerClock = Date.parse('2026-07-01T06:30:00Z');
  const summer = fakeFetch({ '/youtube/v3/videos': videosRoute });
  const summerClient = createYoutubeDataClient({ fetchImpl: summer.fetchImpl, dailyQuotaCap: 1, now: () => summerClock });
  await summerClient.videos([VID1]);
  summerClock = Date.parse('2026-07-01T07:30:00Z');
  await summerClient.videos([VID2]);
  assert.equal(summer.calls.length, 2);
  assert.equal(summerClient.quota().date, '2026-07-01');

  let winterClock = Date.parse('2026-12-09T23:00:00Z');
  const winter = fakeFetch({ '/youtube/v3/videos': videosRoute });
  const winterClient = createYoutubeDataClient({ fetchImpl: winter.fetchImpl, dailyQuotaCap: 1, now: () => winterClock });
  await winterClient.videos([VID1]);
  winterClock = Date.parse('2026-12-10T01:00:00Z');
  await assert.rejects(() => winterClient.videos([VID2]), assertUnavailable);
  assert.equal(winter.calls.length, 1);
  assert.equal(winterClient.quota().date, '2026-12-09');
});

test('다음 리셋 시각은 겨울·여름 태평양 자정을 ISO 시각으로 돌려준다', () => {
  const fetchImpl = async () => jsonResponse({ items: [] });
  const winter = createYoutubeDataClient({ fetchImpl, now: () => Date.parse('2026-12-09T20:00:00Z') });
  assert.equal(winter.quota().date, '2026-12-09');
  assert.equal(winter.quota().resetsAt, '2026-12-10T08:00:00.000Z');
  assert.equal(winter.usage().resetsAt, '2026-12-10T08:00:00.000Z');
  const summer = createYoutubeDataClient({ fetchImpl, now: () => Date.parse('2026-07-01T19:00:00Z') });
  assert.equal(summer.quota().date, '2026-07-01');
  assert.equal(summer.quota().resetsAt, '2026-07-02T07:00:00.000Z');
  assert.equal(summer.usage().resetsAt, '2026-07-02T07:00:00.000Z');
});

test('구글 한도 초과 답을 받으면 그날은 더 부르지 않고 다음 태평양 날에 푼다', async () => {
  let clock = Date.parse('2026-12-09T20:00:00Z');
  let limited = true;
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/videos': (url) => (limited
      ? jsonResponse({ error: { code: 403, message: 'upstream body must not leak', errors: [{ domain: 'youtube.quota', reason: 'quotaExceeded', message: 'quota' }] } }, 403)
      : jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) }))
  });
  const client = createYoutubeDataClient({ fetchImpl, now: () => clock });
  await assert.rejects(() => client.videos([VID1]), (error) => {
    assertUnavailable(error);
    assert.equal(error.details.reason, 'quota');
    assert.ok(!JSON.stringify([error.code, error.message, error.details]).includes('upstream body'));
    return true;
  });
  assert.equal(calls.length, 1);
  assert.equal(client.quota().blocked, true);
  assert.equal(client.quota().remaining, 0);
  assert.equal(client.usage().blocked, true);
  limited = false;
  await assert.rejects(() => client.videos([VID2]), assertUnavailable);
  assert.equal(calls.length, 1);
  clock = Date.parse('2026-12-10T08:00:01Z');
  assert.equal((await client.videos([VID2]))[0].videoId, VID2);
  assert.equal(calls.length, 2);
  assert.equal(client.quota().blocked, false);
});

test('한도 초과가 아닌 403은 잠그지 않고 429는 한도 초과로 잠근다', async () => {
  const forbidden = fakeFetch({
    '/youtube/v3/videos': () => jsonResponse({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, 403)
  });
  const first = createYoutubeDataClient({ fetchImpl: forbidden.fetchImpl });
  await assert.rejects(() => first.videos([VID1]), assertUnavailable);
  await assert.rejects(() => first.videos([VID1]), assertUnavailable);
  assert.equal(forbidden.calls.length, 2);
  assert.equal(first.quota().blocked, false);

  const throttled = fakeFetch({
    '/youtube/v3/videos': () => jsonResponse({ error: { code: 429, errors: [{ reason: 'quotaExceeded' }] } }, 429)
  });
  const second = createYoutubeDataClient({ fetchImpl: throttled.fetchImpl });
  await assert.rejects(() => second.videos([VID1]), assertUnavailable);
  await assert.rejects(() => second.videos([VID2]), assertUnavailable);
  assert.equal(throttled.calls.length, 1);
  assert.equal(second.usage().blocked, true);
});

test('두 미리보기 핸들러가 클라이언트 하나를 나눠 쓰면 사용량과 상한을 함께 본다', async () => {
  assert.throws(
    () => createYoutubePlaylistHandler({ authenticate: async () => ({ productId: 'lovetree-test', subjectId: 'bob' }), productId: 'lovetree-test' }),
    /youtube client가 필요합니다/
  );
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/playlistItems': () => jsonResponse({ pageInfo: { totalResults: 1 }, items: [playlistItem(VID1, '첫 영상', 0)] }),
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) }),
    // #3193: 목록 이름을 읽는 playlists.list 도 같은 하루 한도에 1단위로 센다.
    '/youtube/v3/playlists': () => jsonResponse({ items: [{ id: PLAYLIST, snippet: { title: '공유 목록' } }] })
  });
  const shared = createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 5 });
  const first = playlistHandler(shared);
  const second = playlistHandler(shared);
  const address = `https://www.youtube.com/playlist?list=${PLAYLIST}`;

  const one = await first(playlistRequest(address));
  assert.equal(one.status, 200);
  assert.equal(one.body.title, '공유 목록');
  assert.equal(shared.usage().totalUnits, 3, '목록 1 + 영상 1 + 이름 1');
  assert.equal(shared.usage().kinds.playlistItems.units, 1);
  assert.equal(shared.usage().kinds.videos.units, 1);
  assert.equal(shared.usage().kinds.playlists.units, 1);

  assert.equal((await second(playlistRequest(address))).status, 200);
  assert.equal(shared.usage().totalUnits, 5, '둘째는 목록 1 + 이름 1, 영상은 캐시');
  assert.equal(shared.usage().kinds.playlistItems.units, 2);
  assert.equal(shared.usage().kinds.videos.cacheHits, 1);
  assert.equal(shared.usage().kinds.playlists.units, 2);
  assert.equal(calls.length, 5);

  const blocked = await second(playlistRequest(address));
  assert.equal(blocked.status, 503);
  assert.equal(blocked.body.error.message, YOUTUBE_UNAVAILABLE_MESSAGE);
  assert.equal(shared.usage().totalUnits, 5);
  assert.equal(calls.length, 5);
});

// #2566: search.list는 100단위, 길이는 videos.list 한 번으로 채운다. 같은 낱말은 캐시에서 돌려준다.
test('#2566 검색: search.list 100단위 + videos.list 길이 채움, 같은 낱말 캐시', async () => {
  const recorded = [];
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/search': () => jsonResponse({
      items: [
        { id: { kind: 'youtube#video', videoId: VID1 }, snippet: { title: '검색 제목 1', channelTitle: '채널1', thumbnails: { high: { url: `https://i.ytimg.com/vi/${VID1}/hqdefault.jpg` } } } },
        { id: { kind: 'youtube#video', videoId: VID2 }, snippet: { title: '검색 제목 2', channelTitle: '채널2', thumbnails: { high: { url: `https://i.ytimg.com/vi/${VID2}/hqdefault.jpg` } } } },
        { id: { kind: 'youtube#channel', channelId: 'UC123' }, snippet: { title: '채널 결과는 빼야 한다' } },
        { id: { kind: 'youtube#video', videoId: VID1 }, snippet: { title: '중복 id는 하나만' } }
      ]
    }),
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
  });
  const client = createYoutubeDataClient({ fetchImpl, onUsage: (metric, count = 1) => recorded.push([metric, count]) });
  const items = await client.searchVideos('  아이유   무대 ');
  assert.equal(items.length, 2);
  assert.deepEqual(items[0], {
    videoId: VID1,
    title: `영상 ${VID1}`,
    channelTitle: '채널',
    thumbnailUrl: `https://i.ytimg.com/vi/${VID1}/hqdefault.jpg`,
    durationSeconds: 205,
    url: `https://www.youtube.com/watch?v=${VID1}`
  });
  assert.equal(items[1].durationSeconds, 205);
  const searchCall = calls.find((call) => new URL(call.url).pathname === '/youtube/v3/search');
  const params = new URL(searchCall.url).searchParams;
  assert.equal(params.get('part'), 'snippet');
  assert.equal(params.get('type'), 'video');
  assert.equal(params.get('maxResults'), '25');
  assert.equal(params.get('q'), '아이유 무대');
  assert.equal(searchCall.init.headers['x-goog-api-key'], FAKE_KEY);
  assert.ok(!searchCall.url.includes(FAKE_KEY), '키가 주소에 없다');
  assert.ok(!JSON.stringify(items).includes(FAKE_KEY), '키가 응답에 없다');
  const videosCalls = calls.filter((call) => new URL(call.url).pathname === '/youtube/v3/videos');
  assert.equal(videosCalls.length, 1, '길이는 videos.list 한 번으로 채운다');
  assert.equal(new URL(videosCalls[0].url).searchParams.get('id'), `${VID1},${VID2}`);
  assert.equal(client.quota().used, 101, 'search 100단위 + videos 1단위');
  assert.deepEqual(client.usage().kinds.search, { requests: 1, calls: 1, units: 100, cacheHits: 0 });
  assert.equal(client.usage().kinds.videos.units, 1, '기존 videos.list 셈은 그대로 1단위');
  const sum = (metric) => recorded.filter(([name]) => name === metric).reduce((acc, [, count]) => acc + count, 0);
  assert.equal(sum('youtube_units'), 101);
  assert.equal(sum('youtube_units_search'), 100);
  assert.equal(sum('youtube_units_videos'), 1);
  // 같은 낱말(공백을 다듬어 같아진 낱말)은 캐시에서 돌려주고 구글을 다시 부르지 않는다.
  const again = await client.searchVideos('아이유 무대');
  assert.deepEqual(again, items);
  assert.equal(calls.filter((call) => new URL(call.url).pathname === '/youtube/v3/search').length, 1, 'search.list를 다시 부르지 않는다');
  assert.equal(calls.filter((call) => new URL(call.url).pathname === '/youtube/v3/videos').length, 1, 'videos.list도 다시 부르지 않는다');
  assert.equal(client.quota().used, 101, '캐시 적중은 단위를 쓰지 않는다');
  assert.deepEqual(client.usage().kinds.search, { requests: 2, calls: 1, units: 100, cacheHits: 1 });
  assert.equal(sum('youtube_cache_hits'), 1);
});

test('#3184 검색: 스물다섯을 받아도 쓰는 양은 하나를 받을 때와 같다(100 + 1단위, 길이는 한 번에)', async () => {
  const idOf = (i) => 'search25' + String(i).padStart(3, '0'), ask = async (n) => {
    const { calls, fetchImpl } = fakeFetch({
      '/youtube/v3/search': () => jsonResponse({ items: Array.from({ length: n }, (_, i) => ({ id: { videoId: idOf(i) }, snippet: { title: 't' + i, channelTitle: 'c', thumbnails: {} } })) }),
      '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
    });
    const client = createYoutubeDataClient({ fetchImpl }), items = await client.searchVideos('무대');
    return { got: items.length, calls: calls.length, used: client.quota().used };
  };
  assert.deepEqual(await ask(1), { got: 1, calls: 2, used: 101 });
  assert.deepEqual(await ask(25), { got: 25, calls: 2, used: 101 });
  assert.equal((await ask(40)).got, 25, '더 와도 스물다섯까지');
});

test('#2566 검색: 빈 낱말 거부, 키 없음과 하루 상한은 부르지 않고 셈을 넘지 않는다', async () => {
  const { calls, fetchImpl } = fakeFetch({
    '/youtube/v3/search': () => jsonResponse({ items: [] }),
    '/youtube/v3/videos': () => jsonResponse({ items: [] })
  });
  const client = createYoutubeDataClient({ fetchImpl });
  await assert.rejects(() => client.searchVideos('   '), (error) => {
    assert.equal(error.status, 400);
    assert.equal(error.code, 'youtube_search_query');
    return true;
  });
  assert.equal(calls.length, 0, '빈 낱말은 구글을 부르지 않는다');

  const noKey = createYoutubeDataClient({ fetchImpl, apiKey: '' });
  await assert.rejects(() => noKey.searchVideos('아이유'), (error) => {
    assertUnavailable(error);
    assert.equal(error.details.reason, 'no_key');
    return true;
  });
  assert.equal(calls.length, 0, '키가 없으면 구글을 부르지 않는다');

  // 상한 99단위에서는 search.list(100단위)를 부를 수 없다.
  const tight = createYoutubeDataClient({ fetchImpl, dailyQuotaCap: 99 });
  await assert.rejects(() => tight.searchVideos('아이유'), (error) => {
    assertUnavailable(error);
    assert.equal(error.details.reason, 'quota');
    return true;
  });
  assert.equal(calls.length, 0, '상한을 넘으면 구글을 부르지 않는다');
  assert.equal(tight.quota().used, 0);

  // 상한 150단위: 첫 검색(100+1)은 되고, 다른 낱말 검색은 상한을 넘어 부르지 않는다.
  const fetch2 = fakeFetch({
    '/youtube/v3/search': () => jsonResponse({ items: [{ id: { videoId: VID1 }, snippet: { title: 't', channelTitle: 'c', thumbnails: {} } }] }),
    '/youtube/v3/videos': (url) => jsonResponse({ items: url.searchParams.get('id').split(',').map((id) => videoItem(id)) })
  });
  const capped = createYoutubeDataClient({ fetchImpl: fetch2.fetchImpl, dailyQuotaCap: 150 });
  assert.equal((await capped.searchVideos('첫 낱말')).length, 1);
  assert.equal(capped.quota().used, 101);
  const before = fetch2.calls.length;
  await assert.rejects(() => capped.searchVideos('다른 낱말'), assertUnavailable);
  assert.equal(fetch2.calls.length, before, '상한을 넘은 검색은 구글을 부르지 않는다');
});

// #2566 검색 핸들러: 회원만, 등급별 하루 횟수, 한도·키 없음 안내는 같은 문구로 끝난다.
const searchStanding = {
  rootA: ['admin', null],
  robotB: ['ai_customer', null],
  betaC: [null, 'beta'],
  plusD: [null, 'plus']
};
const searchResolver = () => createUnlimitedResolver({
  admin: { roleFor: async ({ subjectId }) => searchStanding[subjectId]?.[0] ?? null },
  tierRepo: { tierFor: async ({ subjectId }) => (searchStanding[subjectId]?.[1] ? { tier: searchStanding[subjectId][1], expiresAt: null } : null) },
  productId: 'lovetree-test'
});
const searchAuthenticate = async (request) => (request?.memberId ? { productId: 'lovetree-test', subjectId: request.memberId } : null);
const searchRequest = (q, memberId = 'member1', method = 'GET', path = '/api/youtube/search') => ({
  path, method, query: new URLSearchParams(q === null ? '' : `q=${encodeURIComponent(q)}`), memberId
});

test('#2566 검색 핸들러: 회원만 쓰고, 빈 낱말·방식·경로를 막고 검색 횟수를 센다', async () => {
  const recorded = [];
  let searchCalls = 0;
  const client = {
    async searchVideos(query) {
      searchCalls += 1;
      return [{ videoId: VID1, title: 't', channelTitle: 'c', thumbnailUrl: '', durationSeconds: 205, url: `https://www.youtube.com/watch?v=${VID1}` }];
    }
  };
  const handler = createYoutubeSearchHandler({ authenticate: searchAuthenticate, productId: 'lovetree-test', client, recordUsage: (metric) => recorded.push(metric) });
  assert.equal((await handler(searchRequest('아이유', ''))).status, 401, '손님은 로그인 안내(401)');
  assert.equal(searchCalls, 0, '손님 요청은 검색하지 않는다');
  assert.equal((await handler(searchRequest('   '))).status, 400, '빈 낱말');
  assert.equal((await handler(searchRequest('아이유', 'member1', 'POST'))).status, 405, 'GET만');
  assert.equal((await handler(searchRequest('아이유', 'member1', 'GET', '/api/youtube/search-other'))).status, 404, '다른 경로');
  const answer = await handler(searchRequest('  아이유   무대 '));
  assert.equal(answer.status, 200);
  assert.deepEqual(answer.body, {
    query: '아이유 무대',
    items: [{ videoId: VID1, title: 't', channelTitle: 'c', thumbnailUrl: '', durationSeconds: 205, url: `https://www.youtube.com/watch?v=${VID1}` }]
  });
  assert.equal(answer.headers['cache-control'], 'private, no-store');
  assert.deepEqual(recorded, ['youtube_search'], '검색 횟수 하나만 센다');
  assert.ok(!JSON.stringify(answer.body).includes(FAKE_KEY), '키가 응답에 없다');
});

test('#2566 검색 핸들러: 등급별 하루 상한과 무제한 등급', async () => {
  assert.deepEqual(SEARCH_TIER_LIMITS, { free: 5, plus: 20, pro: 50, max: null });
  for (const [who, passes] of [['member1', false], ['plusD', true], ['rootA', true], ['robotB', true], ['betaC', true]]) {
    let calls = 0;
    const client = { async searchVideos() { calls += 1; return []; } };
    const handler = createYoutubeSearchHandler({ authenticate: searchAuthenticate, productId: 'lovetree-test', client, unlimited: searchResolver() });
    const statuses = [];
    for (let i = 0; i < 7; i += 1) statuses.push((await handler(searchRequest(`낱말${i}`, who))).status);
    if (passes) {
      assert.deepEqual(statuses, [200, 200, 200, 200, 200, 200, 200], `${who}는 상한이 남아 7번째도 된다`);
      assert.equal(calls, 7, who);
    } else {
      assert.deepEqual(statuses, [200, 200, 200, 200, 200, 429, 429], 'free는 하루 5번까지');
      assert.equal(calls, 5, '상한 뒤로는 검색하지 않는다');
    }
  }
  // 상한 안내 문구와 코드.
  const handler = createYoutubeSearchHandler({
    authenticate: searchAuthenticate, productId: 'lovetree-test',
    client: { async searchVideos() { return []; } }, unlimited: searchResolver()
  });
  for (let i = 0; i < 5; i += 1) await handler(searchRequest(`낱말${i}`));
  const over = await handler(searchRequest('낱말6'));
  assert.equal(over.status, 429);
  assert.deepEqual(over.body, { error: { code: 'youtube_search_limit', message: YOUTUBE_SEARCH_LIMIT_MESSAGE } });
});

test('#2566 검색 핸들러: 키 없음·구글 한도·실패는 같은 안내로 끝난다', async () => {
  for (const reason of ['no_key', 'quota', 'upstream']) {
    const client = {
      async searchVideos() { throw new ApiError(503, 'youtube_unavailable', YOUTUBE_UNAVAILABLE_MESSAGE, { reason }); }
    };
    const handler = createYoutubeSearchHandler({ authenticate: searchAuthenticate, productId: 'lovetree-test', client });
    const answer = await handler(searchRequest('아이유'));
    assert.equal(answer.status, 503, reason);
    assert.deepEqual(answer.body, { error: { code: 'youtube_search_unavailable', message: YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE } }, reason);
    assert.ok(!JSON.stringify(answer.body).includes(FAKE_KEY), '키가 응답에 없다');
  }
  const noClient = createYoutubeSearchHandler({ authenticate: searchAuthenticate, productId: 'lovetree-test', client: null });
  const answer = await noClient(searchRequest('아이유'));
  assert.equal(answer.status, 503);
  assert.equal(answer.body.error.message, YOUTUBE_SEARCH_UNAVAILABLE_MESSAGE, '클라이언트가 없어도 같은 안내');
});

test('보안 점검 2026-12-18: 재생목록 미리보기는 로그인 계정 기준 분당 20회로 제한한다', async () => {
  const { createRateLimiter } = await import('../server/rate-limit.js');
  const limiter = createRateLimiter({ now: () => 1000 });
  let subject = 'bob';
  let calls = 0;
  const client = {
    async playlistItems() { calls += 1; return { items: [], skipped: 0, totalResults: 0, truncated: false }; },
    async videos() { return []; }
  };
  const handler = createYoutubePlaylistHandler({
    productId: 'lovetree-test', client, rateLimiter: limiter,
    authenticate: async () => ({ productId: 'lovetree-test', subjectId: subject })
  });
  const url = 'https://www.youtube.com/playlist?list=' + PLAYLIST;
  for (let i = 0; i < 20; i += 1) assert.equal((await handler(playlistRequest(url))).status, 200);
  const blocked = await handler(playlistRequest(url));
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'rate_limited');
  assert.ok(Number(blocked.headers['retry-after']) > 0);
  assert.equal(calls, 20, '한도가 넘은 요청은 업스트림을 부르지 않는다');
  subject = 'carol';
  assert.equal((await handler(playlistRequest(url))).status, 200, '다른 사람 한도와 섞이지 않는다');
});
