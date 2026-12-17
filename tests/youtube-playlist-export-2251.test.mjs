// #2251 3단계 B: 내 트리를 내 유튜브 재생목록으로 보내기 — 순수 계산 + 서버 핸들러(가짜 구글/유튜브 API).
// 스위치는 기본 꺼짐이고, 서버는 토큰을 표에 저장하지 않는다(이번 보내기 한 번, 끝나면 버린다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  playlistExportPlan, playlistExportAvailable, defaultPlaylistExportTitle, privacyLabel,
  playlistExportPrivacy, playlistExportDescription, playlistExportUrl, excludedSummaryText,
  playlistExportErrorText, progressLineText, PLAYLIST_EXPORT_MAX, PLAYLIST_EXPORT_DEFAULT_PRIVACY,
  fetchPlaylistExportStatus, startPlaylistExport, exchangePlaylistExport, runPlaylistExport, cancelPlaylistExport
} from '../public/v41/playlist-export.mjs';
import {
  createYoutubePlaylistExportHandler, youtubePlaylistExportReady, youtubeAuthorizeUrl,
  YT_EXPORT_SCOPES, YT_EXPORT_STATUS_PATH, YT_EXPORT_START_PATH, YT_EXPORT_EXCHANGE_PATH,
  YT_EXPORT_RUN_PATH, YT_EXPORT_CANCEL_PATH, YT_EXPORT_ENABLED_ENV, YT_OAUTH_CLIENT_ID_ENV,
  YT_OAUTH_CLIENT_SECRET_ENV, YT_OAUTH_REDIRECT_URI_ENV, YT_EXPORT_MAX_VIDEOS
} from '../server/youtube-playlist-export.js';
import { ApiError } from '../server/errors.js';
import { setLang } from '../public/v41/i18n/index.mjs';

const PRODUCT = 'lovetree';
const TREE_URL = 'https://lovetree.padiem.net/t/share-abcdefghijklmnopqrstuvwx';
const TREE = {
  id: 'tree-a', subject: '밤', title: '밤의 트리',
  moments: [
    { id: 'm1', parentId: null, date: '2026-12-01', createdAt: '2026-12-01T00:00:00.000Z', title: '첫 영상', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', startSeconds: 12, endSeconds: 30 },
    { id: 'm2', parentId: 'm1', date: '2026-12-02', createdAt: '2026-12-02T00:00:00.000Z', title: '같은 영상 다시', url: 'https://youtu.be/aaaaaaaaaaa' },
    { id: 'm3', parentId: 'm1', date: '2026-12-03', createdAt: '2026-12-03T00:00:00.000Z', title: '사진 순간', url: 'https://example.com/photo.jpg' },
    { id: 'm4', parentId: 'm3', date: '2026-12-04', createdAt: '2026-12-04T00:00:00.000Z', title: '비공개 순간', url: 'https://www.youtube.com/watch?v=bbbbbbbbbbb', visibility: 'private' },
    { id: 'm5', parentId: 'm1', date: '2026-12-05', createdAt: '2026-12-05T00:00:00.000Z', title: '둘째 영상', url: 'https://www.youtube.com/watch?v=ccccccccccc' }
  ]
};

test('#2251 3B 보낼 영상 고르기: 트리 순서, 같은 영상 한 번만, 유튜브 밖·비공개 제외', () => {
  const plan = playlistExportPlan(TREE);
  assert.deepEqual(plan.videos.map((video) => video.videoId), ['aaaaaaaaaaa', 'ccccccccccc'], '순서를 지키고 같은 영상은 한 번만 담는다');
  assert.deepEqual(plan.excluded, { private: 1, notYoutube: 1, duplicate: 1, limit: 0 });
  assert.equal(plan.total, 5);
  setLang('ko');
  assert.equal(excludedSummaryText(plan.excluded), '유튜브 영상이 아닌 순간 1개, 비공개 순간 1개, 같은 영상 1개는 뺐어요.');
  assert.equal(excludedSummaryText({}), '');
  setLang('en');
  assert.equal(excludedSummaryText(plan.excluded), 'Left out: 1 moment not from YouTube, 1 private moment, 1 repeated video.');
  setLang('ko');
});

test('#2251 3B 보낼 영상 고르기: 한 번에 보낼 수 있는 수를 넘으면 나머지는 limit으로 센다', () => {
  const many = { id: 'tree-many', title: '많은 트리', moments: [] };
  for (let i = 0; i < PLAYLIST_EXPORT_MAX + 3; i += 1) {
    const suffix = String(i).padStart(8, '0');
    many.moments.push({ id: `m${i}`, parentId: i === 0 ? null : 'm0', date: '2026-12-01', createdAt: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}.000Z`, createdOrder: i + 1, title: `영상 ${i}`, url: `https://www.youtube.com/watch?v=vid${suffix}` });
  }
  const plan = playlistExportPlan(many);
  assert.equal(plan.videos.length, PLAYLIST_EXPORT_MAX);
  assert.equal(plan.excluded.limit, 3);
  assert.match(excludedSummaryText(plan.excluded), new RegExp(`한 번에 ${PLAYLIST_EXPORT_MAX}개까지 보낼 수 있어 남은 3개는 뺐어요`));
});

test('#2251 3B 입구 판정: 스위치가 켜졌고 내 트리(서버 기록·쓰기 가능)일 때만', () => {
  const base = { source: 'server', owned: true, writable: true, tree: TREE, enabled: true };
  assert.equal(playlistExportAvailable(base), true, '켜진 내 트리에는 입구가 있다');
  assert.equal(playlistExportAvailable({ ...base, enabled: false }), false, '스위치가 꺼져 있으면 없다');
  assert.equal(playlistExportAvailable({ ...base, enabled: undefined }), false, '켜짐을 모르면 없다');
  assert.equal(playlistExportAvailable({ ...base, source: 'share', owned: false, writable: false }), false, '공유 화면에는 없다');
  assert.equal(playlistExportAvailable({ ...base, source: 'example', owned: false, writable: false }), false, '예시 화면에는 없다');
  assert.equal(playlistExportAvailable({ ...base, writable: false }), false, '읽기 전용에는 없다');
  assert.equal(playlistExportAvailable({ ...base, owned: false }), false, '남의 기록에는 없다');
  assert.equal(playlistExportAvailable({ ...base, tree: null }), false, '트리가 없으면 없다');
});

test('#2251 3B 이름·공개 범위·설명란: 기본 비공개, 설명란에 러브트리 링크', () => {
  assert.equal(defaultPlaylistExportTitle(TREE), '밤의 트리');
  assert.equal(defaultPlaylistExportTitle({}), '러브트리 재생목록');
  assert.equal(playlistExportPrivacy(undefined), PLAYLIST_EXPORT_DEFAULT_PRIVACY);
  assert.equal(playlistExportPrivacy('public'), 'public');
  assert.equal(playlistExportPrivacy('whatever'), 'private');
  setLang('ko');
  assert.equal(privacyLabel('private'), '비공개');
  assert.equal(privacyLabel('unlisted'), '일부 공개');
  assert.equal(privacyLabel('public'), '공개');
  const description = playlistExportDescription({ count: 2, treeUrl: TREE_URL });
  assert.equal(description, `러브트리에서 모은 순간 2개를 순서대로 담았어요.\n${TREE_URL}`);
  setLang('en');
  assert.equal(privacyLabel('private'), 'Private');
  assert.match(playlistExportDescription({ count: 2, treeUrl: TREE_URL }), /^2 moments from Lovetree, added in order\.\nhttps:/);
  setLang('ko');
  assert.equal(playlistExportUrl('PLabcdefghijk'), 'https://www.youtube.com/playlist?list=PLabcdefghijk');
  assert.equal(playlistExportUrl(''), '');
});

test('#2251 3B 안내 문구: 실패 사유·진행 표시를 한국어·영어로 보여 준다', () => {
  setLang('ko');
  assert.match(playlistExportErrorText('login_cancelled'), /취소/);
  assert.match(playlistExportErrorText('quota'), /할당량/);
  assert.match(playlistExportErrorText('youtube_export_session'), /다시/);
  assert.match(playlistExportErrorText('unknown-code'), /보내지 못했어요/);
  assert.equal(progressLineText({ added: 3, total: 7 }), '총 7개 가운데 3개까지 넣었어요.');
  setLang('en');
  assert.match(playlistExportErrorText('login_cancelled'), /cancelled/i);
  assert.match(playlistExportErrorText('quota'), /quota/i);
  assert.equal(progressLineText({ added: 3, total: 7 }), '3 of 7 videos were added.');
  setLang('ko');
});

// ---- 서버 핸들러: 가짜 구글/유튜브 API ----
const ENABLED_ENV = {
  [YT_EXPORT_ENABLED_ENV]: '1',
  [YT_OAUTH_CLIENT_ID_ENV]: 'client-id-test.apps.googleusercontent.com',
  [YT_OAUTH_CLIENT_SECRET_ENV]: 'client-secret-test-value',
  [YT_OAUTH_REDIRECT_URI_ENV]: 'https://lovetree.padiem.net/v41/yt-export-callback.html'
};
const SECRETS = [ENABLED_ENV[YT_OAUTH_CLIENT_SECRET_ENV], 'token-secret-abc123'];
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function makeWorld({ config = ENABLED_ENV, subject = 'sub_tester', nowRef = { at: 1_790_000_000_000 } } = {}) {
  const calls = [];
  let nextSubject = subject;
  let handler = null;
  const fetchImpl = async (url, options = {}) => {
    const text = String(url);
    const body = typeof options.body === 'string' ? options.body : (options.body === undefined || options.body === null ? '' : String(options.body));
    calls.push({ url: text, method: options.method || 'GET', body, headers: options.headers || {} });
    if (text === 'https://oauth2.googleapis.com/token') {
      return json({ access_token: 'token-secret-abc123', expires_in: 3600, token_type: 'Bearer', scope: YT_EXPORT_SCOPES[0] });
    }
    if (text.startsWith('https://www.googleapis.com/youtube/v3/playlists')) {
      return json({ id: 'PLabcdefghijk', snippet: { title: 'x' } });
    }
    if (text.startsWith('https://www.googleapis.com/youtube/v3/playlistItems')) {
      return json({ id: `item-${calls.length}` });
    }
    return json({ error: { code: 500 } }, 500);
  };
  const authenticate = async (req) => {
    const value = req?.headers?.account;
    if (!value) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT, subjectId: value === 'auto' ? nextSubject : value };
  };
  handler = createYoutubePlaylistExportHandler({
    authenticate, productId: PRODUCT, config, fetchImpl, now: () => nowRef.at
  });
  const get = (path, account = 'sub_tester') => handler({ method: 'GET', path, headers: account ? { account } : {} });
  const post = (path, body = {}, account = 'sub_tester') => handler({
    method: 'POST', path,
    headers: { 'content-type': 'application/json', ...(account ? { account } : {}) },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
  return {
    calls, handler, get, post, nowRef,
    setSubject: (value) => { nextSubject = value; },
    google: {
      tokenCalls: () => calls.filter((call) => call.url === 'https://oauth2.googleapis.com/token'),
      playlistInserts: () => calls.filter((call) => call.url.startsWith('https://www.googleapis.com/youtube/v3/playlists')),
      itemInserts: () => calls.filter((call) => call.url.startsWith('https://www.googleapis.com/youtube/v3/playlistItems'))
    }
  };
}

async function authorize(world, account = 'sub_tester') {
  const start = await world.post(YT_EXPORT_START_PATH, {}, account);
  assert.equal(start.status, 200, JSON.stringify(start.body));
  const exchanged = await world.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state }, account);
  assert.equal(exchanged.status, 200, JSON.stringify(exchanged.body));
  return { start, exchanged, session: exchanged.body.session, state: start.body.state };
}

test('#2251 3B 스위치: 기본 꺼짐, 환경값이 다 있을 때만 켜진다', async () => {
  assert.equal(youtubePlaylistExportReady({}), false, '환경값이 없으면 꺼짐');
  assert.equal(youtubePlaylistExportReady({ ...ENABLED_ENV, [YT_EXPORT_ENABLED_ENV]: '0' }), false, '스위치 0이면 꺼짐');
  assert.equal(youtubePlaylistExportReady({ ...ENABLED_ENV, [YT_OAUTH_CLIENT_SECRET_ENV]: '' }), false, '클라이언트 비밀값이 없으면 꺼짐');
  assert.equal(youtubePlaylistExportReady(ENABLED_ENV), true);

  const offWorld = makeWorld({ config: {} });
  assert.deepEqual((await offWorld.get(YT_EXPORT_STATUS_PATH, '')).body, { ok: true, enabled: false });
  const offStart = await offWorld.post(YT_EXPORT_START_PATH, {});
  assert.equal(offStart.status, 503);
  assert.equal(offStart.body.error.code, 'youtube_export_off');
  const offRun = await offWorld.post(YT_EXPORT_RUN_PATH, {});
  assert.equal(offRun.status, 503);
  assert.equal(offWorld.calls.length, 0, '꺼져 있으면 구글을 부르지 않는다');

  const onWorld = makeWorld();
  assert.deepEqual((await onWorld.get(YT_EXPORT_STATUS_PATH, '')).body, { ok: true, enabled: true });
});

test('#2251 3B 허락 주소: 재생목록 넣기에 필요한 범위 하나만 요청한다', () => {
  const url = new URL(youtubeAuthorizeUrl({ clientId: 'cid', redirectUri: 'https://lovetree.padiem.net/v41/yt-export-callback.html', state: 'a'.repeat(48) }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), 'cid');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://lovetree.padiem.net/v41/yt-export-callback.html');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');
  assert.deepEqual([...YT_EXPORT_SCOPES], ['https://www.googleapis.com/auth/youtube']);
  assert.equal(url.searchParams.get('access_type'), 'online', '오프라인 토큰을 받지 않는다');

  const w = makeWorld();
  return authorize(w).then(({ start }) => {
    const opened = new URL(start.body.authorizeUrl);
    assert.equal(opened.searchParams.get('scope'), 'https://www.googleapis.com/auth/youtube');
    assert.equal(opened.searchParams.get('state'), start.body.state);
    assert.match(start.body.state, /^[a-f0-9]{48}$/);
  });
});

test('#2251 3B 정상 흐름: 로그인 허락 → 재생목록 생성 → 순서대로 영상 추가 → 토큰 버림', async () => {
  const w = makeWorld();
  const start = await w.post(YT_EXPORT_START_PATH, {});
  assert.equal(start.status, 200);
  assert.equal(start.body.ok, true);
  assert.ok(start.body.authorizeUrl.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'));
  assert.equal(w.google.tokenCalls().length, 0, '허락 시작만으로는 토큰을 바꾸지 않는다');

  const exchanged = await w.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state });
  assert.equal(exchanged.status, 200);
  assert.match(exchanged.body.session, /^[a-f0-9]{48}$/);
  const tokenCall = w.google.tokenCalls()[0];
  assert.equal(tokenCall.method, 'POST');
  assert.match(tokenCall.body, /grant_type=authorization_code/);
  assert.match(tokenCall.body, /code=code-1/);
  assert.match(tokenCall.body, /redirect_uri=https%3A%2F%2Flovetree\.padiem\.net%2Fv41%2Fyt-export-callback\.html/);
  assert.equal(exchanged.body.session.includes('token'), false);

  const run = await w.post(YT_EXPORT_RUN_PATH, {
    session: exchanged.body.session,
    title: '밤의 트리',
    privacyStatus: 'private',
    treeUrl: TREE_URL,
    description: playlistExportDescription({ count: 2, treeUrl: TREE_URL }),
    videoIds: ['aaaaaaaaaaa', 'ccccccccccc']
  });
  assert.equal(run.status, 200, JSON.stringify(run.body));
  assert.deepEqual(run.body, {
    ok: true, playlistId: 'PLabcdefghijk',
    playlistUrl: 'https://www.youtube.com/playlist?list=PLabcdefghijk', added: 2, total: 2
  });

  const inserts = w.google.playlistInserts();
  assert.equal(inserts.length, 1);
  assert.match(inserts[0].url, /\/playlists\?part=snippet,status$/);
  assert.equal(inserts[0].headers.authorization, 'Bearer token-secret-abc123');
  const playlistBody = JSON.parse(inserts[0].body);
  assert.equal(playlistBody.snippet.title, '밤의 트리');
  assert.equal(playlistBody.status.privacyStatus, 'private');
  assert.ok(playlistBody.snippet.description.includes(TREE_URL), '설명란에 러브트리 트리 링크가 들어간다');
  assert.equal(playlistBody.snippet.description.split('\n')[1], TREE_URL);

  const items = w.google.itemInserts();
  assert.equal(items.length, 2);
  assert.deepEqual(items.map((call) => JSON.parse(call.body).snippet.resourceId.videoId), ['aaaaaaaaaaa', 'ccccccccccc'], '트리 순서대로 넣는다');
  for (const call of items) {
    assert.match(call.url, /\/playlistItems\?part=snippet$/);
    const snippet = JSON.parse(call.body).snippet;
    assert.equal(snippet.playlistId, 'PLabcdefghijk');
    assert.equal(snippet.resourceId.kind, 'youtube#video');
  }
  assert.deepEqual(w.handler.debugCounts(), { pending: 0, sessions: 0 }, '보내기가 끝나면 토큰을 버린다');
  const responseText = JSON.stringify([start, exchanged, run].map((r) => r.body));
  for (const secret of SECRETS) assert.equal(responseText.includes(secret), false, '응답에 비밀값·토큰이 없다');
});

test('#2251 3B 같은 영상은 한 번만 — 요청에 겹쳐 와도 서버가 한 번만 넣는다', async () => {
  const w = makeWorld();
  const { session } = await authorize(w);
  const run = await w.post(YT_EXPORT_RUN_PATH, {
    session, title: '밤의 트리', privacyStatus: 'unlisted', treeUrl: TREE_URL,
    description: playlistExportDescription({ count: 2, treeUrl: TREE_URL }),
    videoIds: ['aaaaaaaaaaa', 'aaaaaaaaaaa', 'ccccccccccc']
  });
  assert.equal(run.status, 200);
  assert.equal(run.body.added, 2);
  assert.deepEqual(w.google.itemInserts().map((call) => JSON.parse(call.body).snippet.resourceId.videoId), ['aaaaaaaaaaa', 'ccccccccccc']);
  assert.equal(JSON.parse(w.google.playlistInserts()[0].body).status.privacyStatus, 'unlisted');
});

test('#2251 3B 할당량 초과: 재생목록 만들기 전에 만나면 아무것도 만들지 않고 사유를 알린다', async () => {
  const w = makeWorld();
  const { session } = await authorize(w);
  w.calls.length = 0;
  const original = w.handler;
  assert.ok(original);
  // playlists.insert 가 403 quotaExceeded 로 답하도록 fetch를 바꿔 끼운다.
  const calls = [];
  const handler = createYoutubePlaylistExportHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'sub_tester' }),
    productId: PRODUCT, config: ENABLED_ENV,
    fetchImpl: async (url, options = {}) => {
      calls.push({ url: String(url), body: String(options.body || '') });
      if (String(url) === 'https://oauth2.googleapis.com/token') return json({ access_token: 'token-secret-abc123', expires_in: 3600 });
      return json({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }, 403);
    }
  });
  const start = await handler({ method: 'POST', path: YT_EXPORT_START_PATH, headers: { 'content-type': 'application/json', account: 'sub_tester' }, body: '{}' });
  const exchanged = await handler({ method: 'POST', path: YT_EXPORT_EXCHANGE_PATH, headers: { 'content-type': 'application/json', account: 'sub_tester' }, body: JSON.stringify({ code: 'code-1', state: start.body.state }) });
  const run = await handler({
    method: 'POST', path: YT_EXPORT_RUN_PATH, headers: { 'content-type': 'application/json', account: 'sub_tester' },
    body: JSON.stringify({ session: exchanged.body.session, title: '밤의 트리', privacyStatus: 'private', treeUrl: TREE_URL, description: playlistExportDescription({ count: 1, treeUrl: TREE_URL }), videoIds: ['aaaaaaaaaaa'] })
  });
  assert.equal(run.status, 429);
  assert.equal(run.body.error.code, 'quota');
  assert.match(run.body.error.message, /할당량/);
  assert.equal(calls.some((call) => call.url.includes('/playlistItems')), false, '재생목록을 못 만들었으니 영상도 넣지 않는다');
  assert.equal(JSON.stringify(run.body).includes('token-secret-abc123'), false);
  assert.deepEqual(handler.debugCounts(), { pending: 0, sessions: 0 }, '실패해도 토큰을 버린다');
});

test('#2251 3B 중간 실패: 어디까지 넣었는지와 재생목록 링크를 돌려준다', async () => {
  let itemCount = 0;
  const calls = [];
  const handler = createYoutubePlaylistExportHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'sub_tester' }),
    productId: PRODUCT, config: ENABLED_ENV,
    fetchImpl: async (url, options = {}) => {
      const text = String(url);
      calls.push({ url: text, body: String(options.body || '') });
      if (text === 'https://oauth2.googleapis.com/token') return json({ access_token: 'token-secret-abc123', expires_in: 3600 });
      if (text.includes('/playlists')) return json({ id: 'PLabcdefghijk' });
      if (text.includes('/playlistItems')) {
        itemCount += 1;
        if (itemCount === 2) return json({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }, 403);
        return json({ id: `item-${itemCount}` });
      }
      return json({}, 500);
    }
  });
  const post = (path, body) => handler({ method: 'POST', path, headers: { 'content-type': 'application/json', account: 'sub_tester' }, body: JSON.stringify(body) });
  const start = await post(YT_EXPORT_START_PATH, {});
  const exchanged = await post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state });
  const run = await post(YT_EXPORT_RUN_PATH, {
    session: exchanged.body.session, title: '밤의 트리', privacyStatus: 'private', treeUrl: TREE_URL,
    description: playlistExportDescription({ count: 3, treeUrl: TREE_URL }),
    videoIds: ['aaaaaaaaaaa', 'bbbbbbbbbbb', 'ccccccccccc']
  });
  assert.equal(run.status, 200);
  assert.equal(run.body.ok, false);
  assert.equal(run.body.code, 'quota');
  assert.equal(run.body.added, 1);
  assert.equal(run.body.total, 3);
  assert.equal(run.body.failedVideoId, 'bbbbbbbbbbb');
  assert.equal(run.body.playlistId, 'PLabcdefghijk');
  assert.equal(run.body.playlistUrl, 'https://www.youtube.com/playlist?list=PLabcdefghijk');
  assert.match(run.body.message, /할당량/);
  assert.equal(calls.filter((call) => call.url.includes('/playlistItems')).length, 2, '실패한 영상에서 멈춘다');
  assert.deepEqual(handler.debugCounts(), { pending: 0, sessions: 0 });
});

test('#2251 3B 로그인 취소·코드 실패: 허락 대기·세션을 남기지 않는다', async () => {
  const w = makeWorld();
  // 취소는 브라우저가 돌아온 코드 없이 알린다. 서버에는 아무 요청도 오지 않았고 남은 대기가 없어야 한다.
  const unknown = await w.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-x', state: 'f'.repeat(48) });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.error.code, 'youtube_export_state');
  assert.equal(w.google.tokenCalls().length, 0);

  const start = await w.post(YT_EXPORT_START_PATH, {});
  const wrongSubject = await w.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state }, 'sub_other');
  assert.equal(wrongSubject.status, 400, '다른 회원의 허락 대기는 쓸 수 없다');
  assert.equal(wrongSubject.body.error.code, 'youtube_export_state');

  // 같은 state는 한 번만 쓸 수 있다.
  const first = await w.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state });
  assert.equal(first.status, 200);
  const reused = await w.post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-1', state: start.body.state });
  assert.equal(reused.status, 400);

  // 구글이 코드를 거절하면(사용자가 허락을 누르지 않고 창을 닫은 경우 등) 세션을 만들지 않는다.
  const rejecting = createYoutubePlaylistExportHandler({
    authenticate: async () => ({ productId: PRODUCT, subjectId: 'sub_tester' }),
    productId: PRODUCT, config: ENABLED_ENV,
    fetchImpl: async (url) => (String(url) === 'https://oauth2.googleapis.com/token'
      ? json({ error: 'invalid_grant', error_description: 'Bad Request' }, 400)
      : json({}, 500))
  });
  const post = (path, body) => rejecting({ method: 'POST', path, headers: { 'content-type': 'application/json', account: 'sub_tester' }, body: JSON.stringify(body) });
  const s2 = await post(YT_EXPORT_START_PATH, {});
  const failed = await post(YT_EXPORT_EXCHANGE_PATH, { code: 'code-bad', state: s2.body.state });
  assert.equal(failed.status, 400);
  assert.equal(failed.body.error.code, 'youtube_oauth_failed');
  assert.match(failed.body.error.message, /로그인/);
  assert.deepEqual(rejecting.debugCounts(), { pending: 0, sessions: 0 });
  assert.equal(JSON.stringify(failed.body).includes('invalid_grant'), false, '구글 응답 본문을 그대로 옮기지 않는다');
});

test('#2251 3B 토큰은 한 번만 — 다시 보내기·취소·만료 뒤에는 세션이 없다', async () => {
  const w = makeWorld();
  const first = await authorize(w);
  const session = first.session;
  assert.deepEqual(w.handler.debugCounts(), { pending: 0, sessions: 1 });
  const body = {
    session, title: '밤의 트리', privacyStatus: 'private', treeUrl: TREE_URL,
    description: playlistExportDescription({ count: 1, treeUrl: TREE_URL }), videoIds: ['aaaaaaaaaaa']
  };
  assert.equal((await w.post(YT_EXPORT_RUN_PATH, body)).status, 200);
  const again = await w.post(YT_EXPORT_RUN_PATH, body);
  assert.equal(again.status, 400, '같은 세션으로 두 번 보낼 수 없다');
  assert.equal(again.body.error.code, 'youtube_export_session');

  const second = await authorize(w);
  const cancel = await w.post(YT_EXPORT_CANCEL_PATH, { session: second.session });
  assert.equal(cancel.status, 200);
  assert.deepEqual(w.handler.debugCounts(), { pending: 0, sessions: 0 }, '취소하면 토큰을 바로 버린다');
  assert.equal((await w.post(YT_EXPORT_RUN_PATH, { ...body, session: second.session })).status, 400);

  const third = await authorize(w);
  w.nowRef.at += 61 * 60 * 1000;
  const expired = await w.post(YT_EXPORT_RUN_PATH, { ...body, session: third.session });
  assert.equal(expired.status, 400);
  assert.deepEqual(w.handler.debugCounts(), { pending: 0, sessions: 0 }, '만료된 토큰도 버린다');
});

test('#2251 3B 남의 세션·로그인 없음·잘못된 입력은 거절한다', async () => {
  const w = makeWorld();
  assert.equal((await w.post(YT_EXPORT_START_PATH, {}, '')).status, 401, '로그인 없이는 시작하지 않는다');
  const { session } = await authorize(w);
  const other = await w.post(YT_EXPORT_RUN_PATH, { session, title: 't', privacyStatus: 'private', treeUrl: TREE_URL, description: playlistExportDescription({ count: 1, treeUrl: TREE_URL }), videoIds: ['aaaaaaaaaaa'] }, 'sub_other');
  assert.equal(other.status, 400, '남의 세션으로는 보내지 못한다');
  assert.equal(other.body.error.code, 'youtube_export_session');

  const baseBody = { title: '밤의 트리', privacyStatus: 'private', treeUrl: TREE_URL, description: playlistExportDescription({ count: 1, treeUrl: TREE_URL }), videoIds: ['aaaaaaaaaaa'] };
  const cases = [
    [{ title: '' }, 'youtube_export_title'],
    [{ title: 'x'.repeat(151) }, 'youtube_export_title'],
    [{ privacyStatus: 'secret' }, 'youtube_export_privacy'],
    [{ treeUrl: 'http://insecure.example/t/x', description: 'no link' }, 'youtube_export_tree'],
    [{ description: '러브트리 링크 없음' }, 'youtube_export_tree'],
    [{ videoIds: [] }, 'youtube_export_empty'],
    [{ videoIds: ['short'] }, 'youtube_export_empty'],
    [{ videoIds: Array.from({ length: YT_EXPORT_MAX_VIDEOS + 1 }, (_, i) => `vid${String(i).padStart(8, '0')}`) }, 'youtube_export_empty']
  ];
  for (const [partial, code] of cases) {
    const fresh = await authorize(w);
    const answer = await w.post(YT_EXPORT_RUN_PATH, { ...baseBody, ...partial, session: fresh.session });
    assert.equal(answer.status, 400, code);
    assert.equal(answer.body.error.code, code);
  }
  assert.equal(w.google.playlistInserts().length, 0, '잘못된 입력으로는 유튜브를 부르지 않는다');
});

test('#2251 3B 화면 클라이언트 호출: 상태·시작·교환·보내기·취소를 서버 계약대로 부른다', async () => {
  const asked = [];
  const fetchImpl = async (url, options = {}) => {
    asked.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/youtube/playlist-export/status') return json({ ok: true, enabled: true });
    if (url === '/api/youtube/playlist-export/start') return json({ ok: true, state: 's'.repeat(48), authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth?state=' + 's'.repeat(48) });
    if (url === '/api/youtube/playlist-export/exchange') return json({ ok: true, session: 'q'.repeat(48) });
    if (url === '/api/youtube/playlist-export/run') return json({ ok: true, playlistId: 'PLabcdefghijk', playlistUrl: 'https://www.youtube.com/playlist?list=PLabcdefghijk', added: 1, total: 1 });
    if (url === '/api/youtube/playlist-export/cancel') return json({ ok: true });
    return json({ error: { code: 'not_found' } }, 404);
  };
  assert.equal(await fetchPlaylistExportStatus(fetchImpl), true);
  const started = await startPlaylistExport(fetchImpl);
  assert.equal(started.ok, true);
  assert.equal(started.state, 's'.repeat(48));
  const exchanged = await exchangePlaylistExport({ code: 'c1', state: started.state, fetchImpl });
  assert.equal(exchanged.session, 'q'.repeat(48));
  const run = await runPlaylistExport({ session: exchanged.session, title: '밤의 트리', privacyStatus: 'private', treeUrl: TREE_URL, description: playlistExportDescription({ count: 1, treeUrl: TREE_URL }), videoIds: ['aaaaaaaaaaa'], fetchImpl });
  assert.equal(run.ok, true);
  assert.equal(run.playlistUrl, 'https://www.youtube.com/playlist?list=PLabcdefghijk');
  await cancelPlaylistExport({ session: exchanged.session, fetchImpl });
  assert.deepEqual(asked.map((call) => `${call.method} ${call.url}`), [
    'GET /api/youtube/playlist-export/status',
    'POST /api/youtube/playlist-export/start',
    'POST /api/youtube/playlist-export/exchange',
    'POST /api/youtube/playlist-export/run',
    'POST /api/youtube/playlist-export/cancel'
  ]);
  assert.equal(asked[2].body.code, 'c1');
  assert.equal(asked[2].body.state, 's'.repeat(48));

  const off = async () => json({ ok: true, enabled: false });
  assert.equal(await fetchPlaylistExportStatus(off), false, '꺼져 있으면 false');
  assert.equal(await fetchPlaylistExportStatus(async () => { throw new Error('offline'); }), false, '연결 실패도 false');
  const failed = await startPlaylistExport(async () => json({ error: { code: 'youtube_export_off' } }, 503));
  assert.deepEqual(failed, { ok: false, code: 'youtube_export_off' });
});
