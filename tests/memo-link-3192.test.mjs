// #3192: 메모도 함께 보내기는 그 링크를 받은 사람에게만. 비밀 글을 심은 트리를 만들고 공개 읽기 길을 모두 불러
// 답 전체에서 그 글을 찾는다. 메모를 담은 링크의 열쇠로 온 전용 값 읽기 말고 한 곳이라도 나오면 실패다.
// 4.1 · 5 · 5.1 은 프록시(functions/_lib/proxy.js) 하나로 서버에 닿으므로, 그 길 목록과 견주어 새 길이 시험에서 빠지지 않게 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ALLOWED_PATHS } from '../functions/_lib/proxy.js';
import { createTreePreview, previewText } from '../functions/_lib/tree-preview.mjs';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createSocialAccess } from '../server/social-access.js';
import { buildDiscoverSummary, buildDiscoverViews } from '../server/discover-card.js';
import { readStoredDocument } from '../server/workspace-service.js';
import { isMemoHead } from '../server/memo-heads.js';
import { createTree, addMoment } from '../src/domain.js';
import { koreaWeek } from '../server/rank-spans.js';
import { startV5Server, ROOT, VIDEO } from './helpers/v5-server-2840.mjs';

const P = 'lovetree', CLOCK = '2026-12-01T00:00:00.000Z', URL_OF = 'https://www.youtube.com/watch?v=' + VIDEO;
const S = {
  memo: '비밀메모하나', headNote: '비밀머리말이야', headTitle: '비밀제목이야', headLong: '비밀긴머리말은스무글자를훌쩍넘어서이어지는글',
  word: '비밀보드글', why: '비밀실까닭', day: '비밀날짜메모', tick: '비밀붙인초', loose: '비밀떼어둔글', looseHead: '비밀떼어둔머리'
};
const ALL = Object.values(S), LINK_ONLY = ['memo', 'word', 'why', 'tick'].map((k) => S[k]);
const found = (text) => ALL.filter((word) => text.includes(word));

function plant() {
  let tree = createTree({ subject: '공개 대상', title: '공개 첫 제목', note: '공개 한마디', emotion: '설렘', date: '2026-12-01', url: URL_OF, mediaMetadata: { title: '공개 영상' } }, CLOCK);
  const root = tree.moments[0].id, more = [
    { title: '공개 둘째', note: S.headNote }, { title: S.headTitle, note: '' }, { title: '공개 넷째', note: S.headLong }, { title: '공개 다섯째', note: S.looseHead }
  ];
  more.forEach((x, i) => { tree = addMoment(tree, { emotion: '설렘', date: '2026-12-0' + (i + 2), url: URL_OF, keywords: ['노래: 공개노래'], ...x }, root, CLOCK); });
  return { ...tree, title: '공개 트리' };
}

async function setUp(t, moreHandles = {}, roles = {}, checkDiscover = false) {
  const handles = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c', ...moreHandles };
  const server = await startV5Server({ root: ROOT + 'public', handles, realFeed: true, roles, checkDiscover });
  t.after(() => server.close());
  const tree = plant(), ids = tree.moments.map((m) => m.id), writer = createWorkspaceService({ repo: server.repo, productId: P });
  await writer.write({ productId: P, subjectId: 'subject-a' }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-a' });
  const ask = async (who, path, { method = 'GET', body, headers = {} } = {}) => {
    server.rateLimiter.hits.clear();
    const res = await fetch(server.origin + path, { method, headers: { accept: 'application/json', origin: server.origin, ...(who ? { cookie: 'lt5test=' + who } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: res.status, text, json, cache: res.headers.get('cache-control') || '' };
  };
  const extras = {
    moments: {
      [ids[0]]: { memo: S.memo + '\n둘째 줄', ticks: [{ line: 0, t: 1, who: S.tick }] },
      [ids[1]]: { memo: S.headNote + '. 뒤에 이어지는 글' }, [ids[2]]: { memo: S.headTitle + '\n다음 줄' }, [ids[3]]: { memo: S.headLong + ' 그리고 더 있다' }
    },
    loose: [{ memoKey: 'loose-0001', text: S.loose, from: '' }, { memoKey: 'loose-0002', text: S.looseHead, from: ids[4] }],
    looks: { board: { words: [{ text: S.word, x: 1, y: 2 }], ties: [{ a: ids[0], b: ids[1], why: S.why }] }, dayNotes: { '2026-12-01': [{ t: S.day, c: 0 }] } }
  };
  const saved = await ask('subject-a', '/api/v5/tree-extras', { method: 'PUT', body: { treeId: tree.id, extras } });
  assert.equal(saved.status, 200, saved.text);
  // 메모 없는 링크 · 영상만 링크 · 메모를 담은 링크를 한 트리에 따로 둔다.
  const plain = (await server.publish({ subjectId: 'subject-a', treeId: tree.id })).shareId;
  const make = async (mode) => {
    const body = { treeId: tree.id, view: 'book', ...(mode ? { mode } : {}) };
    const { preview } = (await ask('subject-a', '/api/shares/preview', { method: 'POST', body })).json;
    const got = await ask('subject-a', '/api/shares', { method: 'POST', body: { ...body, previewToken: preview.previewToken } });
    assert.equal(got.status, 201, got.text);
    return got.json.share.id;
  };
  const video = await make('video'), memo = await make('');
  const looks = { board: { words: [{ text: S.word }], ties: [{ a: ids[0], b: ids[1], why: S.why }] }, whys: [S.why], dayNotes: { '2026-12-01': [{ t: S.day, c: 0 }] } };
  for (const shareId of [plain, video]) assert.equal((await ask('subject-a', '/api/v5/share-state', { method: 'PUT', body: { shareId, state: { bare: false, looks } } })).status, 200);
  const granted = await ask('subject-a', '/api/v5/share-state', { method: 'PUT', body: { shareId: memo, state: { bare: false, looks }, memo: true } });
  assert.equal(granted.status, 200, granted.text);
  const key = granted.json.shareState.memoKey;
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  // 새 링크도 공개 목록이 고를 수 있게 시험 저장소의 공유 목록을 맞춘다.
  server.communityRepo.seedShares((await server.shareRepo.list({ productId: P, subjectId: 'subject-a', activeOnly: true })).map((row) => ({ ...row, ...(row.shareId === memo ? { withMemo: true } : {}) })));
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-c' });
  return { server, tree, ids, ask, plain, video, memo, key, writer };
}

const READS = ({ plain, video, memo, ids, bookId, discoveryId, cupId, stage }) => {
  const each = (path) => [plain, video, memo].map((id) => path.replace('{share}', id).replace('{moment}', ids[1]));
  return {
    '/api/shares': 'own', '/api/trees/visibility': 'own', '/api/workspace': 'own', '/api/community/me/moments': 'own', '/api/community/me/public-trees': 'own',
    '/api/community/shares': ['/api/community/shares', '/api/community/shares?view=board', '/api/community/shares?q=' + encodeURIComponent(S.headNote)],
    '/api/community/person-fans': ['/api/community/person-fans?person=yeosang'],
    '/api/community/ranks': ['/api/community/ranks', '/api/community/ranks?kind=moments&span=week', '/api/community/ranks?kind=trees&span=today', '/api/community/ranks?kind=lovees&span=week'],
    '/api/community/people': ['/api/community/people', '/api/community/people?limit=12'],
    '/api/community/moment-stats': ['/api/community/moment-stats?shareIds=' + [plain, video, memo].join(',')],
    '/api/community/stats': ['/api/community/stats'], '/api/community/regions': ['/api/community/regions'],
    '/api/community/me/favorites': ['/api/community/me/favorites'], '/api/community/me/follows': ['/api/community/me/follows'], '/api/community/me/profile': ['/api/community/me/profile'],
    '/api/community/my-news': ['/api/community/my-news'], '/api/community/my-news/unread-count': ['/api/community/my-news/unread-count', '/api/community/my-news/unread-count?kinds=1'],
    '/api/community/me/acts': ['/api/community/me/acts'], '/api/community/me/acts/liked': ['/api/community/me/acts/liked'], '/api/community/me/acts/said': ['/api/community/me/acts/said'], '/api/community/me/planted': ['/api/community/me/planted'],
    '/api/community/me/ai-reactions': ['/api/community/me/ai-reactions'], '/api/community/me/sanction': ['/api/community/me/sanction'],
    '/api/public/tag-moments': ['/api/public/tag-moments?tag=' + encodeURIComponent('노래: 공개노래')],
    '/api/public/moments': ['/api/public/moments?limit=30', '/api/public/moments?limit=30&orientation=landscape', '/api/public/moments?limit=30&orientation=all', ...each('/api/public/moments?shareId={share}'), '/api/public/moments?orientation=all&shareIds=' + [plain, video, memo].join(',')],
    '/api/public/moment-search': [{ method: 'POST', path: '/api/public/moment-search', body: { words: ['공개'] } }, ...[S.headNote, S.headTitle, S.memo, S.word].map((q) => ({ method: 'POST', path: '/api/public/moment-search', body: { words: [q] }, empty: true }))],
    '/api/v5/plays': ['/api/v5/plays?scope=public'], '/api/v5/lovees': ['/api/v5/lovees'], '/api/v5/people': ['/api/v5/people?person=' + encodeURIComponent('공개 대상')],
    '/api/v5/collects': ['/api/v5/collects'], '/api/v5/falls': ['/api/v5/falls'],
    '/api/v5/tree-extras': each('/api/v5/tree-extras?shareId={share}'), '/api/v5/share-state': each('/api/v5/share-state?shareId={share}'),
    '/api/v5/play-counts': ['/api/v5/play-counts'], '/api/v5/rooms': ['/api/v5/rooms'],
    '/api/v5/discoveries': ['/api/v5/discoveries'], '/api/v5/discoveries/countries': ['/api/v5/discoveries/countries'],
    '/api/v5/cups': ['/api/v5/cups'], '/api/v5/story-books': ['/api/v5/story-books'],
    '/api/v5/country-consent': ['/api/v5/country-consent'], '/api/v5/match-prefs': ['/api/v5/match-prefs'], '/api/v5/kin': ['/api/v5/kin'], '/api/v5/character': ['/api/v5/character'],
    TREE_VISIBILITY: 'own', TREE_DISCOVER: 'own',
    PUBLIC_SHARE_ITEM: each('/api/public/shares/{share}'), PUBLIC_VISIT_ITEM: each('/api/public/visits/{share}'),
    PUBLIC_PERSON_ITEM: ['/api/public/people/tester_a', '/api/public/people/tester_a/visit', '/api/public/people/tester_a/moments'],
    COMMUNITY_SHARE_ACTION: each('/api/community/shares/{share}/stats').concat(each('/api/community/shares/{share}/comments')),
    MOMENT_COMMUNITY: each('/api/community/shares/{share}/moments/{moment}').concat(each('/api/community/shares/{share}/moments/{moment}/comments')),
    MOMENT_STATS_LIST: each('/api/community/shares/{share}/moments'), MOMENT_STAGE: each('/api/community/shares/{share}/moments/{moment}/stage'),
    MOMENT_SAME: each('/api/community/shares/{share}/moments/{moment}/same-moment').concat(each('/api/community/shares/{share}/moments/{moment}/same-moment/trees')),
    STAGE_DETAIL: ['/api/community/stages/' + stage, '/api/community/stages/popular'],
    V5_DISCOVERY_ITEM: ['/api/v5/discoveries/' + discoveryId], V5_CUP_ITEM: ['/api/v5/cups/' + cupId], V5_STORY_ITEM: ['/api/v5/story-books/' + bookId],
    '^\\/api\\/community\\/follows\\/[A-Za-z0-9_-]{3,20}$': ['/api/community/follows/tester_a'],
    '/api/community/me/blocks': ['/api/community/me/blocks'], '/api/community/me/viewer-hides': ['/api/community/me/viewer-hides']
  };
};
// 트리의 글을 읽어 내보내지 않는 길. 새 길을 여기에 적으려면 그 답에 회원의 글이 실리지 않는지 먼저 본다.
const NOT_TREE_TEXT = [
  // 쓰기 전용이거나 답에 번호·숫자만 있다
  '/api/shares/preview', '/api/share-flow', '/api/usage/views', '/api/community/me/sanction/appeal', '/api/community/my-news/tree-counts', '/api/v5/tree-extras/import',
  'SHARE_ITEM', 'SHARE_DISCOVERY', 'V5_CUP_PLAYS', 'V5_DISCOVERY_REACTIONS', 'V5_STORY_REPORT', 'COMMUNITY_COMMENT_ITEM', 'SCOPED_COMMENT_ITEM', 'COMMUNITY_COMMENT_RESTORE', 'SCOPED_COMMENT_RESTORE', 'STAGE_VOTE',
  '^\\/api\\/community\\/comments\\/[A-Za-z0-9_-]{1,80}\\/block$', '^\\/api\\/community\\/people\\/[A-Za-z0-9_-]{3,20}\\/block$', '^\\/api\\/community\\/me\\/blocks\\/[^/]{1,64}$',
  // 트리 댓글 신고는 접수 번호·상태·시각만, 개인 가림 설정과 해제는 성공 여부만 돌려준다.
  '^\\/api\\/community\\/shares\\/[A-Za-z0-9_-]{20,64}\\/comments\\/[A-Za-z0-9_-]{1,80}\\/report$',
  '^\\/api\\/community\\/me\\/viewer-hides\\/(?:tree|moment|owner|comment)\\/[^/]{1,300}$',
  // 담기: 아래 담기 시험이 따로 본다
  'VISIT_MOMENT_SAVE', 'VISIT_TREE_SAVE',
  // 계정 · 로그인 · 파일 · 공지 · 의견 · 약관
  '/api/account', '/api/subject', '/api/account/handle', '/api/account/delete', '/api/account/restore', '/api/agreement', '/api/auth/persona-key', '/api/auth/status', '/auth/login', '/auth/callback', '/auth/logout',
  '/api/media', '/api/media/trash', 'MEDIA_ITEM', 'MEDIA_TRASH_ITEM', '/api/notices', '/api/notices/active', 'NOTICE_RECEIPT', '/api/feedback', '/api/ops-feedback/ingest', '/api/board', '/api/board/mine', '/api/board/journal/today', 'MY_POST_FOLLOWUP', 'MY_POST_FOLLOWUP_ITEM',
  // 영상 정보만 읽는다
  '/api/youtube/oembed', '/api/youtube/scene-candidates', '/api/youtube/playlist', '/api/youtube/search', '/api/youtube/playlist-export/status', '/api/youtube/playlist-export/start', '/api/youtube/playlist-export/exchange', '/api/youtube/playlist-export/run', '/api/youtube/playlist-export/cancel',
  '/api/tiktok/oembed', '/api/vimeo/oembed', '/api/scout/draft', '/api/video-auto-tags', 'YOUTUBE_THUMB_ITEM',
  // 도우미와 번역: 읽는 문서를 아래 도우미 시험이 따로 본다
  '/api/ai-assist/ask', '/api/ai-assist/status', '/api/ai-assist/tree-tidy', '/api/ai-assist/tree-review', '/api/ai-assist/intro', '/api/ai-assist/import-sort', '/api/ai-assist/find', '/api/ai-assist/more-videos', '/api/text-translations', '/api/text-translations/status',
  // 체험 기록은 회원 본인의 것만 준다(남의 것은 읽지 못한다). 나무 글을 담지 않는 길이라 여기에 둔다.
  '/api/v5/keep',
  // 나의 공간 배경은 본인 영상 번호와 높이만 주며 공개에는 검증된 순간만 쓰는 별도 칸이다.
  '/api/v5/cover',
  // 내 채널: 그 회원이 따라가는 유튜브 목록이다. 트리에 적은 글은 없고, 다른 회원은 볼 수 없다.
  '/api/v5/channels',
  // 세계 첫눈 반한 초: 손님이 보낸 영상 초와 기기 번호만 받고, 돌려주는 것은 세계 최다 초와 나라별 수다. 회원의 글은 없다.
  '/api/taps',
  // 공연 속마음: 트리에 적은 글이 아니라 회원이 그 공연에 [모두에게 보이기]로 남긴 글만 준다. 트리를 읽지 않는다.
  '/api/v5/show-says', 'V5_SAY_HEART', 'V5_SAY_REPORT',
  // 투표와 단짝은 수만, 즐겨찾기와 공연 요청은 내 것만, 직캠 추천은 그 길로 보낸 이름과 영상 번호만 준다. 트리를 읽지 않는다.
  '/api/v5/next-votes', '/api/v5/pals', '/api/v5/stars', '/api/v5/show-asks', 'V5_ASK_ITEM', '/api/v5/fan-seats', 'V5_SEAT_ITEM', 'V5_SEAT_REPORT',
  // 러비들이 멈춘 초는 공개 트리에서 초와 사람 수만 준다. 한마디와 메모는 읽지도 주지도 않는다(v5-small-3376 시험이 답의 칸을 못 박는다).
  '/api/v5/stops',
  // 내 편집과 방송국은 카메라 차례와 그 길로 보낸 이름만, 내 춤은 움직임 숫자와 이름만 준다. 트리를 읽지 않는다.
  '/api/v5/edits', 'V5_EDIT_ITEM', '/api/v5/casts', 'V5_CAST_HEART', 'V5_CAST_REPORT', '/api/v5/dances', 'V5_DANCE_ITEM', 'V5_DANCE_REPORT'
];
// 운영센터는 관리자만 읽는다. 같은 공개 사본(openRepo)을 쓴다.
const ADMIN = /^(?:\/api\/admin\/|\/api\/community\/admin\/|ADMIN_|COMMUNITY_REPORT_ITEM$|\^\\\/api\\\/community\\\/admin\\\/)/;

// 프록시 파일에서 넘기는 길을 모두 뽑는다: 적힌 주소와 정규식(이름이 있으면 이름).
async function proxyRoutes() {
  const src = (await readFile(ROOT + 'functions/_lib/proxy.js', 'utf8')).split('const LOOPBACK')[0], out = new Set(ALLOWED_PATHS.keys());
  for (const [, name] of src.matchAll(/^const ([A-Z0-9_]+) = \/\^/gm)) out.add(name);
  const body = src.replace(/^const [A-Z0-9_]+ = \/\^.*$/gm, '');
  for (const [, re] of body.matchAll(/\/(\^\\\/(?:api|auth)\\\/.*?\$)\/\.test\(/g)) out.add(re);
  for (const [, path] of body.matchAll(/path===?'(\/(?:api|auth)\/[^']+)'/g)) out.add(path);
  return [...out];
}

async function seedCreations({ tree, ids, ask, plain }) {
  const need = (got, ...ok) => { assert.ok(ok.includes(got.status), got.status + ' ' + got.text); return got.json; };
  // 놀이: 내 순간의 한마디(메모에서 옮겨 간 글)를 실어 보내도 서버가 뺀다.
  need(await ask('subject-a', '/api/v5/plays', { method: 'POST', body: { clientKey: 'play-key-3192', game: 'laugh', version: 1, treeId: tree.id, result: S.headNote, visibility: 'public', turns: [{ at: 0, choice: '참았다', note: S.headNote }, { at: 1, choice: '웃었다', note: '공개 한마디' }], say: S.headTitle } }), 200, 201);
  const cup = need(await ask('subject-a', '/api/v5/cups', { method: 'POST', body: { title: '공개 월드컵', topic: '', field: 'all', visibility: 'public', candidates: ids.slice(0, 4).map((momentId) => ({ kind: 'moment', treeId: tree.id, momentId })) } }), 200, 201);
  const found = need(await ask('subject-a', '/api/v5/discoveries', { method: 'POST', body: { source: 'moment', treeId: tree.id, momentId: ids[1], title: '공개 발견', subjectName: '', subjectType: 'etc', reason: '', visibility: 'public', targetCountry: '' } }), 200, 201);
  // 이야기책: 메모를 고르지 않은 책
  const book = need(await ask('subject-a', '/api/v5/story-books', { method: 'POST', body: { treeId: tree.id, memoIds: [] } }), 200, 201);
  await ask('subject-b', '/api/community/follows/tester_a', { method: 'PUT' });
  // 순위와 새 소식에 실리게 옮겨 간 글이 있는 순간에 마음과 댓글을 남긴다.
  need(await ask('subject-b', '/api/community/shares/' + plain + '/moments/' + ids[1] + '/reaction', { method: 'PUT', body: { kind: 'heart' } }), 200, 204);
  need(await ask('subject-b', '/api/community/shares/' + plain + '/moments/' + ids[1] + '/comments', { method: 'POST', body: { body: '공개 댓글' }, headers: { 'idempotency-key': 'comment-3192' } }), 200, 201);
  return { cupId: cup.cup?.cupId || cup.cupId, discoveryId: found.discovery?.discoveryId || found.discovery?.id || found.discoveryId, bookId: book.book?.bookId || book.bookId, stage: 'youtube-' + VIDEO };
}

test('#3192 시험하는 길 목록이 프록시가 넘기는 길과 같다', async () => {
  const known = new Set([...Object.keys(READS({ plain: 'p', video: 'v', memo: 'm', ids: ['1', '2'] })), ...NOT_TREE_TEXT]);
  const routes = await proxyRoutes();
  assert.ok(routes.length > 120, '길을 제대로 뽑았다: ' + routes.length);
  assert.deepEqual(routes.filter((route) => !known.has(route) && !ADMIN.test(route)).sort(), [], '새 길이 생겼다. READS 에 부르는 주소를 적거나, 회원의 글이 실리지 않으면 NOT_TREE_TEXT 에 까닭과 함께 적는다');
  assert.deepEqual([...known].filter((route) => !routes.includes(route)).sort(), [], '없어진 길');
});

test('#3192 비밀 글은 메모를 담은 링크의 열쇠로만 보인다: 손님 · 다른 회원 · 차단한 사람 · 메모 없는 링크', async (t) => {
  const ctx = await setUp(t), { server, ask, memo, plain, video, key, tree } = ctx;
  const made = await seedCreations(ctx), reads = READS({ ...ctx, ...made });
  // 무대와 같은 순간 답은 SQL 이 만든다. 메모리 서버에는 없으므로 memo-link-3192-postgres 가 같은 비밀 글로 본다.
  const sqlOnly = new Set(['MOMENT_STAGE', 'MOMENT_SAME', 'STAGE_DETAIL']);
  let answered = 0; const opened = new Map();
  for (const [who, label] of [[null, '손님'], ['subject-b', '다른 회원'], ['subject-c', '차단한 사람']]) {
    for (const [route, list] of Object.entries(reads)) {
      if (list === 'own' || sqlOnly.has(route)) continue;
      for (const one of list) {
        const { path, method = 'GET', body, empty } = typeof one === 'string' ? { path: one } : one;
        for (const memoKey of ['', 'x'.repeat(43), key]) {
          const got = await ask(who, path, { method, body, headers: memoKey ? { 'x-lt-memo-key': memoKey } : {} });
          const right = route === '/api/v5/tree-extras' && path.endsWith(memo) && memoKey === key && who !== 'subject-c';
          const say = [label, path, memoKey === key ? '맞는 열쇠' : memoKey ? '틀린 열쇠' : '열쇠 없음', got.status].join(' · ');
          assert.ok(got.status < 500, say + ' ' + got.text.slice(0, 200));
          assert.equal(got.text.includes(key), false, say + ': 열쇠는 주인에게만 준다');
          if (right) { assert.deepEqual(found(got.text).sort(), [...LINK_ONLY, S.headNote, S.headTitle, S.headLong].sort(), say); assert.match(got.cache, /no-store/); }
          else assert.deepEqual(found(got.text), [], say);
          if (empty) assert.deepEqual([got.status, got.json.items], [200, []], say + ': 비밀 글로는 찾아지지 않는다');
          if (got.status === 200 && who !== 'subject-c') { answered += 1; opened.set(route, (opened.get(route) || 0) + (/공개/.test(got.text) ? 1 : 0)); }
        }
      }
    }
  }
  // 비어서 조용한 것이 아니라 심은 트리의 공개 글이 실제로 실린 답에서 본 것임을 확인한다.
  for (const route of ['/api/community/shares', '/api/community/people', '/api/public/moments', '/api/public/moment-search', '/api/public/tag-moments', '/api/v5/plays', '/api/v5/cups', '/api/v5/discoveries', 'PUBLIC_SHARE_ITEM', 'PUBLIC_VISIT_ITEM', 'PUBLIC_PERSON_ITEM', 'V5_CUP_ITEM', 'V5_DISCOVERY_ITEM', 'V5_STORY_ITEM', 'MOMENT_COMMUNITY']) assert.ok(opened.get(route) > 0, route + ' 의 답에 심은 트리가 실렸다');
  assert.ok(answered > 200, '답한 읽기 ' + answered);
  // 순위의 답은 번호와 수뿐이다. 옮겨 간 글이 있는 순간이 실린 채로 보았는지 번호로 확인한다.
  const rank = await ask(null, '/api/community/ranks');
  assert.deepEqual(rank.json.items.map((item) => [item.shareId, item.momentId]), [[plain, ctx.ids[1]]], '메모를 담은 새 링크가 생겨도 대표 주소와 쌓인 마음은 그대로다');
  assert.deepEqual((await ask('subject-a', '/api/community/me/public-trees')).json.trees.map((row) => row.shareId), [plain]);
  assert.match((await ask(null, '/api/public/shares/' + plain)).text, /공개 한마디/, '가리지 않아야 할 한마디는 그대로 나온다');
  // 차단한 사람은 맞는 열쇠가 있어도 볼 수 없다.
  assert.equal((await ask('subject-c', '/api/v5/tree-extras?shareId=' + memo, { headers: { 'x-lt-memo-key': key } })).status, 404);
  // 트리의 메모 공개는 켜지지 않았다. 주인의 한마디와 메모는 그대로다.
  const own = await ask('subject-a', '/api/v5/tree-extras?treeId=' + tree.id);
  assert.equal(own.json.extras.memoOpen, false);
  assert.equal(own.json.extras.moments[ctx.ids[0]].memo, S.memo + '\n둘째 줄');
  assert.equal((await ask('subject-a', '/api/workspace')).text.includes(S.headNote), true, '주인이 읽는 기록은 바꾸지 않는다');
  // 둘러보기에 저장하는 요약도 같은 문서로 만든다.
  const scan = readStoredDocument((await server.openRepo.load({ productId: P, subjectId: 'subject-a' })).doc);
  for (const shareId of [plain, video, memo]) {
    const row = await server.shareRepo.load({ productId: P, shareId });
    assert.deepEqual(found(JSON.stringify([buildDiscoverSummary(scan, row, { view: 'board' }), buildDiscoverViews(scan, row)])), []);
  }
});

test('#3192 링크 미리보기 카드와 도우미가 읽는 문서에도 비밀 글이 없다', async (t) => {
  const { server, memo, plain, key, tree } = await setUp(t);
  const onRequest = createTreePreview({ fetcher: (url, init) => { server.rateLimiter.hits.clear(); return fetch(url, init); } });
  for (const [id, agent] of [[memo, 'kakaotalk-scrap/1.0'], [plain, 'Twitterbot/1.0']]) {
    const res = await onRequest({ request: new Request('https://lovetree-4-0.pages.dev/t/' + id + '?v=51', { headers: { 'user-agent': agent } }), env: { LOVETREE_API_ORIGIN: server.origin } });
    const html = await res.text();
    assert.equal(res.status, 200); assert.match(html, /공개 트리/); assert.deepEqual(found(html), []); assert.equal(html.includes(key), false);
  }
  const access = createSocialAccess({ shareRepo: server.shareRepo, communityRepo: server.communityRepo, visibilityRepo: server.visibilityRepo, workspaceRepo: server.openRepo, productId: P });
  for (const [viewer, id] of [['subject-b', memo], ['subject-b', plain], ['subject-a', tree.id]]) {
    const got = await access.publicTreeForAssist(id, viewer).catch((error) => error);
    assert.deepEqual(found(JSON.stringify(got)), [], viewer);
  }
  assert.deepEqual(found(JSON.stringify((await server.openRepo.load({ productId: P, subjectId: 'subject-a' })).doc)), [], '트리 정리 · 소개글이 읽는 내 문서');
  // 운영 조립도 도우미와 남이 읽는 길에 감싼 저장소를 넘긴다.
  const index = await readFile(ROOT + 'server/index.js', 'utf8');
  const raw = [...index.matchAll(/(\w+)\(\{(?:(?!\}\);)[\s\S])*?workspaceRepo: ?repo\b/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(raw)].sort(), ['createV5ConsentService', 'createV5CoverService', 'createV5PlayService', 'createV5ShareStateService', 'createV5StoryBookService', 'createV5TreeExtrasService'], '감싸지 않은 저장소를 읽는 서비스');
  assert.equal(/loadTrees: [^\n]*await repo\.load/.test(index), false);
});

test('#3192 받은 사람이 담아 가거나 다시 보내면 메모는 빠지고, 메모는 주인만 담을 수 있다', async (t) => {
  const { server, ask, memo, key, ids, plain } = await setUp(t), head = { 'x-lt-memo-key': key };
  const whole = await ask('subject-b', '/api/visits/' + memo + '/tree/save', { method: 'POST', body: { expectedSubject: 'subject-b', expectedRevision: 0, allowDuplicate: true }, headers: { ...head, 'idempotency-key': 'take-tree-3192' } });
  assert.equal(whole.status, 200, whole.text);
  const one = await ask('subject-b', '/api/visits/' + memo + '/moments/' + ids[1] + '/save', { method: 'POST', body: { expectedSubject: 'subject-b', expectedRevision: whole.json.revision, treeId: whole.json.treeId, allowDuplicate: true }, headers: { ...head, 'idempotency-key': 'take-one-3192' } });
  assert.equal(one.status, 200, one.text);
  const kept = await server.repo.load({ productId: P, subjectId: 'subject-b' });
  assert.equal(kept.doc.trees.length, 1);
  assert.deepEqual(found(JSON.stringify(kept.doc)), [], '담아 간 트리와 순간');
  assert.equal((await ask('subject-b', '/api/v5/tree-extras?treeId=' + whole.json.treeId)).json.extras, null);
  // 받은 사람 · 손님은 메모를 담거나 빼지 못한다.
  for (const [who, status] of [['subject-b', 403], [null, 401]]) assert.equal((await ask(who, '/api/v5/share-state', { method: 'PUT', body: { shareId: plain, state: {}, memo: true }, headers: head })).status, status);
  assert.equal((await ask('subject-a', '/api/v5/share-state', { method: 'PUT', body: { shareId: plain, state: {}, memo: 'yes' } })).status, 400);
});

test('#3192 내 링크 목록에서 메모를 담은 것을 알아보고, 거두면 바로 볼 수 없다. 다른 링크는 그대로다', async (t) => {
  const { ask, memo, key, plain, video, tree, ids } = await setUp(t), head = { 'x-lt-memo-key': key }, read = (id) => ask(null, '/api/v5/tree-extras?shareId=' + id, { headers: head });
  const list = (await ask('subject-a', '/api/shares')).json.shares;
  assert.deepEqual(Object.fromEntries(list.map((row) => [row.id, row.withMemo === true])), { [plain]: false, [video]: false, [memo]: true });
  assert.equal(JSON.stringify(list).includes(key), false);
  assert.equal((await ask('subject-a', '/api/v5/share-state', { method: 'PUT', body: { shareId: video, state: {}, memo: true } })).status, 400, '영상만 링크에는 담지 못한다');
  // 모양만 고쳐 저장해도, 다시 담아도 열쇠는 하나 그대로다.
  for (const more of [{}, { memo: true }]) assert.equal((await ask('subject-a', '/api/v5/share-state', { method: 'PUT', body: { shareId: memo, state: { template: 'book' }, ...more } })).json.shareState.memoKey, key);
  assert.equal((await ask('subject-a', '/api/v5/share-state?shareId=' + memo)).json.shareState.memoKey, key, '주인은 같은 주소를 다시 만들 수 있다');
  // 메모를 고치면 링크에도 고친 글이 보인다.
  await ask('subject-a', '/api/v5/tree-extras', { method: 'PUT', body: { treeId: tree.id, extras: { moments: { [ids[0]]: { memo: '고친 메모' } } } } });
  const now = await read(memo);
  assert.equal(now.json.extras.moments[ids[0]].memo, '고친 메모'); assert.deepEqual([now.json.extras.memoOpen, now.json.extras.linkMemo, now.json.extras.loose], [false, true, undefined]);
  assert.equal((await ask('subject-a', '/api/shares/' + memo, { method: 'DELETE' })).status, 200);
  const gone = await read(memo);
  assert.equal(gone.status, 410); assert.deepEqual(found(gone.text), []); assert.match(gone.cache, /no-store/);
  assert.equal((await read(plain)).status, 200);
});

for (const [who, role] of [[null, '손님'], ['subject-d', '모르는 회원'], ['subject-b', '팔로워']]) {
  test(`#3213 주소까지 거두면 ${role}에게 본문·순간·댓글·카드·열쇠로 읽던 글이 남지 않는다`, async (t) => {
    const { server, ask, tree, ids, plain, video, memo, key } = await setUp(t, { 'subject-d': 'tester_d' }, {}, true);
    const links = { plain, video, memo }, owner = 'subject-a', follow = '/api/community/follows/tester_a';
    const visibility = (body) => ask(owner, `/api/trees/${tree.id}/visibility`, { method: 'PUT', body });
    const followState = async () => {
      const got = await ask(who, follow);
      assert.equal(got.status, who ? 200 : 401);
      if (who) assert.equal(got.json.following, who === 'subject-b');
    };
    assert.equal((await ask('subject-b', follow, { method: 'PUT' })).json.following, true);
    await followState();
    // #2729: 공개만 내린 동안에는 활성 주소로 본문과 방문이 계속 열린다.
    const privateOnly = await visibility({ visibility: 'private' });
    assert.deepEqual([privateOnly.status, privateOnly.json.visibility, privateOnly.json.discover], [200, 'private', true]);
    for (const id of Object.values(links)) for (const route of ['shares', 'visits']) {
      const got = await ask(who, `/api/public/${route}/${id}`);
      assert.equal(got.status, 200, route);
      assert.equal(got.json.tree.title, tree.title);
    }
    assert.equal((await visibility({ visibility: 'public' })).status, 200);

    const about = '함께보던카드한마디', comments = ['트리에남긴댓글', '순간에남긴댓글'];
    const state = { playData: { about } };
    assert.equal((await ask(owner, '/api/v5/share-state', { method: 'PUT', body: { shareId: memo, state } })).status, 200);
    const base = '/api/community/shares/' + plain, moment = base + '/moments/' + ids[0];
    for (const [i, path] of [base, moment].entries()) {
      const got = await ask('subject-b', path + '/comments', { method: 'POST', body: { body: comments[i] }, headers: { 'idempotency-key': 'reply-3213-' + i } });
      assert.equal(got.status, 201, path);
    }
    const original = async () => {
      const workspace = await ask(owner, '/api/workspace'), extra = await ask(owner, '/api/v5/tree-extras?treeId=' + tree.id);
      assert.deepEqual([workspace.status, extra.status], [200, 200]);
      const source = workspace.json.state.trees.find(row => row.id === tree.id);
      assert.deepEqual(source.moments.map(m => m.id), ids);
      assert.equal(source.moments[0].note, '공개 한마디');
      assert.equal(extra.json.extras.moments[ids[0]].memo, S.memo + '\n둘째 줄');
      return [source, extra.json.extras];
    };
    const before = await original();
    const preview = createTreePreview();
    const card = async (id) => {
      const headers = { 'user-agent': 'kakaotalk-scrap/1.0', ...(who ? { cookie: 'lt5test=' + who } : {}) };
      const request = new Request(`https://lovetree-4-0.pages.dev/t/${id}?v=51&lang=ko`, { headers });
      const response = await preview({ request, env: { LOVETREE_API_ORIGIN: server.origin } });
      assert.equal(response.status, 200);
      return { html: await response.text(), cache: response.headers.get('cache-control') };
    };
    // 각 길마다 같은 주소·같은 사람·같은 열쇠로 먼저 실제 자료를 읽는다.
    const paths = [
      [base + '/comments', data => data.comments.some(row => row.body === comments[0])],
      [moment + '/comments', data => data.comments.some(row => row.body === comments[1])],
      [moment, data => data.comments === 1],
      [base + '/moments', data => data.stats.some(row => row.momentId === ids[0] && row.comments === 1)],
      ['/api/v5/tree-extras?shareId=' + memo, data => data.extras.linkMemo && data.extras.moments[ids[0]].memo === S.memo + '\n둘째 줄',
        { headers: { 'x-lt-memo-key': key } }]
    ];
    for (const id of Object.values(links)) {
      const hasTree = data => data.tree.title === tree.title && data.tree.moments.some(row =>
        row.id === ids[0] && row.url.includes(VIDEO) && row.note === (id === video ? '' : '공개 한마디'));
      paths.push(['/api/public/shares/' + id, hasTree], ['/api/public/visits/' + id, hasTree],
        ['/api/v5/share-state?shareId=' + id, data => data.shareState.shareId === id && (id !== memo || data.shareState.playData.about === about)]);
      const { html } = await card(id);
      assert.ok(html.includes(`property="og:title" content="${tree.title}"`));
      assert.match(html, new RegExp(`property="og:image" content="[^"]*${VIDEO}`));
      if (id === memo) assert.ok(html.includes(`property="og:description" content="${about}"`));
      assert.equal(html.includes(key), false);
      assert.deepEqual(found(html), []);
    }
    for (const [path, present, options] of paths) {
      const got = await ask(who, path, options);
      assert.equal(got.status, 200, path);
      assert.ok(present(got.json), path);
      assert.equal(got.text.includes(key), false, path);
    }
    const feeds = ['shareId=' + plain, 'shareIds=' + Object.values(links).join(',')].map(q => '/api/public/moments?orientation=all&' + q);
    for (const feed of feeds) {
      const shown = await ask(who, feed);
      assert.equal(shown.status, 200);
      assert.ok(shown.json.items.some(item => item.id === ids[0] && item.note === '공개 한마디'));
    }

    const closed = await visibility({ visibility: 'private', closeLinks: true });
    assert.equal(closed.status, 200);
    await followState();
    assert.deepEqual(await original(), before, '주인의 원본과 비밀 글은 바뀌지 않는다');
    const marks = [tree.id, tree.title, tree.subject, '공개 한마디', ...tree.moments.map(m => m.title), VIDEO, about, ...comments, ...ids, ...ALL, key];
    const leaks = (text) => marks.some(mark => text.includes(mark));
    const failures = [];
    const checkClosed = async (phase) => {
      for (const feed of feeds) {
        const hidden = await ask(who, feed);
        assert.deepEqual([hidden.status, hidden.json.items, leaks(hidden.text)], [200, [], false], phase);
      }
      for (const [path, , options] of paths) {
        const got = await ask(who, path, options);
        // 기본 응답의 no-store만으로 통과하지 않고 실제 처리기의 지시까지 확인한다.
        if (path.startsWith('/api/public/')) assert.equal(got.cache, 'no-store, max-age=0', phase);
        const code = got.json?.error?.code, exposed = leaks(got.text) || Object.values(links).some(id => got.text.includes(id));
        if (got.status !== 410 || code !== 'share_revoked' || Object.keys(got.json).length !== 1 || exposed || !got.cache.includes('no-store'))
          failures.push({ phase, path, status: got.status, code, exposed });
      }
      for (const [kind, id] of Object.entries(links)) {
        const { html, cache } = await card(id);
        if (leaks(html) || !html.includes(`property="og:title" content="${previewText('ko').canceledTitle}"`) || !cache.includes('no-store'))
          failures.push({ phase, card: kind, exposed: leaks(html) });
      }
    };
    await checkClosed('거둔 직후');
    // 다시 공개해도 옛 주소와 그 열쇠의 권한이 살아나지 않는다.
    const reopened = await visibility({ visibility: 'public' });
    assert.deepEqual([reopened.status, reopened.json.visibility], [200, 'public']);
    await checkClosed('다시 공개');
    // 새 주소와 옛 주소가 한 트리를 가리켜도 새 주소로만 순간을 볼 수 있다.
    const grant = await ask(owner, '/api/trees/' + tree.id + '/discover', { method: 'PUT', body: { discover: true } });
    assert.equal(grant.status, 200);
    // 커뮤니티의 메모리 모형에도 취소 행까지 포함해 공유 저장소와 같은 행을 준다.
    const rows = await server.shareRepo.allForProduct({ productId: P });
    server.communityRepo.seedShares(rows);
    const active = rows.filter(row => row.treeId === tree.id && row.status === 'active');
    assert.equal(active.length, 1);
    const fresh = active[0].shareId;
    assert.ok(!Object.values(links).includes(fresh));
    const feed = '/api/public/moments?orientation=all&';
    const next = await ask(who, feed + 'shareId=' + fresh);
    assert.equal(next.status, 200);
    assert.ok(next.json.items.some(item => item.id === ids[0] && item.shareId === fresh));
    assert.deepEqual(await server.communityRepo.listPublicTagShares({ productId: P, treeShareId: plain }), []);
    await checkClosed('새 주소로 소개');
    const mixed = await ask(who, feed + 'shareIds=' + [...Object.values(links), fresh].join(','));
    assert.equal(mixed.status, 200);
    assert.deepEqual(mixed.json.items, next.json.items, '옛 주소가 섞여 있어도 새 주소의 순간만 한 번 보인다');
    assert.deepEqual(failures, [], '주소가 취소되고 응답 전체에서 자료가 사라져야 한다');
    assert.deepEqual(closed.json, { treeId: tree.id, visibility: 'private', discover: false, closedLinks: 3 });
  });
}

test('#3192 방식 칸을 다른 저장소가 먼저 확인했어도 메모 링크를 뒤로 두는 차례가 켜진다', async () => {
  const { primeShareModeOrder, rememberShareModeColumn } = await import('../server/db/share-mode-sql.js?memo-order');
  const asked = [], db = { totalCount: 1, query: async (sql) => { asked.push(sql); return { rows: [] }; } };
  rememberShareModeColumn(true);
  assert.match(await primeShareModeOrder(db), /s\.mode[\s\S]*memoKey/);
  await primeShareModeOrder(db);
  assert.deepEqual(asked, ['SELECT state FROM lovetree_v5_share_state WHERE false'], '한 번만 확인한다');
});

test('#3192 메모에서 옮겨 간 글을 알아보는 규칙', () => {
  const memo = '오늘 정말 좋았어. 내일도 또 보고 싶다\n둘째 줄이야';
  for (const text of [memo, '오늘 정말 좋았어', '오늘  정말 좋았어.', '오늘 정말 좋았어. 내일도 또 보고 싶다', '오늘 정말 좋았어. 내일도 또 보고 …']) assert.equal(isMemoHead(text, memo), true, text);
  for (const text of ['', '오늘', '정말 좋았어', '내일도 또 보고 싶다', '전혀 다른 한마디']) assert.equal(isMemoHead(text, memo), false, text);
  assert.equal(isMemoHead('한마디', ''), false);
});

test('#3135 탈퇴 대기인 회원의 것은 어느 공개 읽기 길에도 나오지 않고, 탈퇴를 취소하면 처음처럼 다시 나온다', async (t) => {
  const ctx = await setUp(t), { server, ask, plain, video, memo, ids } = ctx;
  const reads = READS({ ...ctx, ...await seedCreations(ctx) }), sqlOnly = new Set(['MOMENT_STAGE', 'MOMENT_SAME', 'STAGE_DETAIL']);
  // 이 회원의 것임을 알 수 있는 글과 번호
  const MARKS = ['tester_a', '공개 트리', '공개 한마디', '공개 월드컵', '공개 발견', '공개 둘째', '공개 다섯째', '공개 댓글', '"hearts"', plain, video, memo, ...ids];
  const look = async () => {
    const seen = new Map();
    for (const who of [null, 'subject-b']) for (const [route, list] of Object.entries(reads)) {
      if (list === 'own' || sqlOnly.has(route)) continue;
      for (const one of list) {
        const { path, method = 'GET', body } = typeof one === 'string' ? { path: one } : one, got = await ask(who, path, { method, body });
        assert.ok(got.status < 500, path + ' ' + got.text.slice(0, 200));
        seen.set([route, who || '손님', path, ...(body ? [JSON.stringify(body)] : [])].join(' '), [got.status, MARKS.filter((mark) => got.text.includes(mark))]);
      }
    }
    return seen;
  };
  const before = await look();
  const shown = new Set([...before].filter(([, [, marks]]) => marks.length).map(([key]) => key.split(' ')[0]));
  for (const route of ['/api/community/shares', '/api/community/ranks', '/api/community/people', '/api/public/moments', '/api/public/moment-search', '/api/v5/plays', '/api/v5/cups', '/api/v5/discoveries', 'PUBLIC_SHARE_ITEM', 'PUBLIC_VISIT_ITEM', 'PUBLIC_PERSON_ITEM', 'V5_CUP_ITEM', 'V5_DISCOVERY_ITEM', 'V5_STORY_ITEM', 'MOMENT_COMMUNITY', 'MOMENT_STATS_LIST'])
    assert.ok(shown.has(route), route + ' 에 이 회원의 것이 있어야 가려지는지 볼 수 있다');
  const leaks = async () => [...await look()].filter(([, [, marks]]) => marks.length);
  const set = (pending) => server.communityRepo.setPendingDeletion({ productId: P, subjectId: 'subject-a', pending });
  set(true);
  if (process.env.LT_LEAK_LIST) console.log([...new Set((await leaks()).map(([key, [status]]) => 'LEAK ' + key.split(' ')[0] + ' ' + status))].join('\n'));
  assert.deepEqual((await leaks()).map(([key]) => key), []);
  for (const path of ['/api/public/shares/' + plain, '/api/community/shares/' + plain + '/moments/' + ids[1], '/api/community/shares/' + plain + '/moments/' + ids[1] + '/comments'])
    { const got = await ask(null, path); assert.deepEqual([got.status, got.json.error.code], [404, 'share_not_found'], '없는 주소와 같게 답한다: ' + path); }
  const card = createTreePreview({ fetcher: (url, init) => { server.rateLimiter.hits.clear(); return fetch(url, init); } });
  const preview = async () => (await card({ request: new Request('https://lovetree-4-0.pages.dev/t/' + plain + '?v=51', { headers: { 'user-agent': 'kakaotalk-scrap/1.0' } }), env: { LOVETREE_API_ORIGIN: server.origin } })).text();
  assert.doesNotMatch(await preview(), /공개 트리|공개 한마디|tester_a/, '링크 미리보기 카드');
  set(false);
  assert.deepEqual([...await look()], [...before], '취소하면 모든 길이 처음과 같다');
  assert.match(await preview(), /공개 트리/);
});

test('#3135 탈퇴 대기인 회원이 남에게 남긴 것: 내 소식의 줄 · 팔로우 목록의 아이디 · 댓글은 가리고 수는 그대로 두며, 취소하면 처음과 같다', async (t) => {
  const ctx = await setUp(t), { server, ask, plain, ids } = ctx;
  // b 가 a 를 팔로우하고 a 의 순간에 마음과 댓글('공개 댓글')을 남긴다.
  await seedCreations(ctx);
  const moment = '/api/community/shares/' + plain + '/moments/' + ids[1];
  const say = async (who, body, parentId) => { const got = await ask(who, moment + '/comments', { method: 'POST', body: { body, ...(parentId ? { parentId } : {}) }, headers: { 'idempotency-key': 'trace-' + who + '-' + body.length } }); assert.ok(got.status < 300, got.text); return got.json.comment.id; };
  // d 는 지나가던 다른 회원. b 가 d 의 댓글에 답글을 단다. a 는 b 를 맞팔로우한다. e 는 b 를 차단했다.
  const other = await say('subject-d', '다른 회원 댓글'); await say('subject-b', '떠나는 사람의 답글', other);
  assert.ok((await ask('subject-a', '/api/community/follows/tester_b', { method: 'PUT' })).status < 300);
  await server.communityRepo.blockOwner({ productId: P, blockerSubjectId: 'subject-e', blockedSubjectId: 'subject-b' });
  const read = async (who, path) => { const got = await ask(who, path); assert.equal(got.status, 200, path + ' ' + got.text.slice(0, 120)); assert.equal(got.text.includes('subject-'), false, path + ': 내부 번호는 싣지 않는다'); return got.json; };
  // 안 읽은 수는 목록을 열기 전에 묻는다(목록을 열면 읽음이 된다).
  const unread = async () => [(await read('subject-a', '/api/community/my-news/unread-count')).unreadCount, (await read('subject-d', '/api/community/my-news/unread-count')).unreadCount];
  const news = async (who) => (await read(who, '/api/community/my-news')).lines.map((line) => [line.kind, line.count, (line.actorHandles || []).join(), line.lastBody || '']).sort();
  const talks = async () => { const out = {}; for (const who of [null, 'subject-d', 'subject-a', 'subject-e']) out[who || '손님'] = (await read(who, moment + '/comments')).comments.map((c) => [c.authorHandle, c.body, c.edited]).sort((x, y) => x[1].localeCompare(y[1])); return out; };
  const counts = async () => { const s = await read(null, moment); return [s.hearts, s.comments]; };
  const follows = async () => (await read('subject-a', '/api/community/me/follows')).items.map((item) => item.handle);
  const set = (pending) => server.communityRepo.setPendingDeletion({ productId: P, subjectId: 'subject-b', pending });
  const gone = (value) => assert.doesNotMatch(JSON.stringify(value), /tester_b|공개 댓글|떠나는 사람/);

  const before = { unread: await unread(), talks: await talks(), counts: await counts(), follows: await follows() };
  assert.deepEqual([before.unread, before.follows, before.counts], [[3, 1], ['tester_b'], [1, 3]], '마음 · 댓글 · 팔로우 세 줄과 답글 한 줄');
  for (const who of ['손님', 'subject-d', 'subject-a']) assert.deepEqual(before.talks[who].map((row) => row[1]), ['공개 댓글', '다른 회원 댓글', '떠나는 사람의 답글'], who);
  assert.deepEqual(before.talks['subject-e'].map((row) => row[1]), ['다른 회원 댓글'], '차단한 회원은 처음부터 보지 않는다');
  assert.ok(Object.values(before.talks).flat().every((row) => row[2] === false), '고치지 않은 댓글에 "수정됨"이 붙지 않는다');

  set(true);
  const during = { unread: await unread(), talks: await talks(), counts: await counts(), follows: await follows() };
  assert.deepEqual([during.unread, during.follows], [[1, 0], []], 'a 에게는 d 의 댓글 한 줄만 남고, d 의 답글 소식은 없다');
  assert.deepEqual(during.counts, before.counts, '마음과 댓글의 수는 그대로다');
  for (const who of Object.keys(during.talks)) assert.deepEqual(during.talks[who].map((row) => row[1]), ['다른 회원 댓글'], who);
  gone([during.talks, during.follows]);
  // 가린 줄과 안 읽은 수가 어긋나지 않는다
  const [linesA, linesD] = [await news('subject-a'), await news('subject-d')];
  assert.deepEqual([linesA.length, linesD.length], during.unread); gone([linesA, linesD]);
  assert.deepEqual(linesA, [['comment', 1, '', '다른 회원 댓글']]);

  set(false);
  const [backA, backD] = [await news('subject-a'), await news('subject-d')];
  assert.deepEqual([backA.length, backD.length], before.unread, '취소하면 줄이 돌아온다');
  assert.deepEqual(backA.map((line) => [line[0], line[1], line[2]]), [['comment', 3, 'tester_b'], ['follow', 1, 'tester_b'], ['heart', 1, 'tester_b']], '댓글 줄은 댓글 둘과 답글 하나');
  assert.deepEqual(backD, [['reply', 1, 'tester_b', '떠나는 사람의 답글']]);
  assert.deepEqual({ talks: await talks(), counts: await counts(), follows: await follows() }, { talks: before.talks, counts: before.counts, follows: before.follows }, '취소하면 처음과 같다');
});

test('#3135 정지 · 영구 정지 · 강제 탈퇴 중인 회원은 내 팔로우 목록에서 빠지고 풀리면 돌아오며, 팔로워 수는 사람 화면 · 러비 목록 · 순위에서 같다', async (t) => {
  const ctx = await setUp(t, { 'subject-d': 'tester_d', 'subject-e': 'tester_e', 'subject-t': 'tester_t' }, { 'subject-t': 'tester' }), { server, ask } = ctx;
  await seedCreations(ctx);   // b 가 a 를 팔로우한다
  // e 도 a 를 팔로우하고, a 는 b 를 맞팔로우한다. 세지 않을 팔로워도 둔다: g 는 공개 아이디가 없고, t 는 시험 계정이다(목록에 나오지 않으니 수에도 세지 않는다).
  for (const [who, handle] of [['subject-e', 'tester_a'], ['subject-a', 'tester_b']]) assert.ok((await ask(who, '/api/community/follows/' + handle, { method: 'PUT' })).status < 300, who);
  for (const who of ['subject-g', 'subject-t']) server.followRepo.seed({ productId: P, followerSubjectId: who, followeeSubjectId: 'subject-a' });
  // 순위는 이번 주에 생긴 팔로우만 센다. 모두 방금 팔로우했으니 이번 주의 수가 전체와 같다 — 시험 도중에 주가 바뀌면(월요일 0시) 그 칸은 견주지 않는다.
  const week = () => koreaWeek(Date.now()).since, born = week();
  const read = async (who, path) => { const got = await ask(who, path); assert.equal(got.status, 200, path + ' ' + got.text.slice(0, 120)); assert.equal(got.text.includes('subject-'), false, path + ': 내부 번호는 싣지 않는다'); return got.json; };
  const look = async () => {
    const out = { mine: (await read('subject-a', '/api/community/me/follows')).items.map((item) => item.handle).sort(), page: {}, list: {}, rank: {} };
    // 사람 화면의 팔로워 수와 목록: 손님 · 다른 회원 · 팔로우한 회원
    for (const who of [null, 'subject-d', 'subject-e']) { const person = (await read(who, '/api/public/people/tester_a')).person; out.page[who || '손님'] = [person.followerCount, [...person.followers].sort()]; }
    // 러비 목록의 팔로워 수(회원에게만 준다)
    for (const who of ['subject-d', 'subject-e']) out.list[who] = (await read(who, '/api/v5/lovees')).lovees.find((row) => row.handle === 'tester_a')?.followers;
    // 순위의 팔로워 수(회원에게만 준다)
    for (const who of ['subject-d', 'subject-e']) out.rank[who] = (await read(who, '/api/community/ranks?kind=lovees&span=week')).items.find((row) => row.handle === 'tester_a')?.followers;
    // 차단한 사이(a 가 c 를 차단했다): 사람 화면도 러비 목록도 a 를 주지 않는다.
    out.blocked = [(await ask('subject-c', '/api/public/people/tester_a')).status, (await read('subject-c', '/api/v5/lovees')).lovees.some((row) => row.handle === 'tester_a')];
    return out;
  };
  const both = [2, ['tester_b', 'tester_e']], one = [1, ['tester_e']];
  const shown = { mine: ['tester_b'], page: { 손님: both, 'subject-d': both, 'subject-e': both }, list: { 'subject-d': 2, 'subject-e': 2 }, rank: { 'subject-d': 2, 'subject-e': 2 }, blocked: [404, false] };
  const hidden = { mine: [], page: { 손님: one, 'subject-d': one, 'subject-e': one }, list: { 'subject-d': 1, 'subject-e': 1 }, rank: { 'subject-d': 1, 'subject-e': 1 }, blocked: [404, false] };
  const same = async (want, label) => { const got = await look(), kept = week() === born; assert.deepEqual(kept ? got : { ...got, rank: null }, kept ? want : { ...want, rank: null }, label); };
  const apply = (kind, endsAt = null) => server.communityRepo.applySanction({ productId: P, subjectId: 'subject-b', kind, reason: '시험', endsAt, actorSubjectId: 'admin', at: new Date().toISOString() });
  const soon = () => new Date(Date.now() + 86400000).toISOString();
  await same(shown, '처음: 공개 아이디가 없는 팔로워와 시험 계정은 어느 수에도 세지 않는다');
  await apply('warn'); await same(shown, '경고는 가리지 않는다');
  for (const [kind, endsAt] of [['suspend', soon()], ['suspend_permanent', null], ['force_withdraw', null]]) {
    await apply('lift'); await apply(kind, endsAt);
    await same(hidden, kind);
  }
  await apply('lift');
  await same(shown, '풀리면 처음과 같다');
});
