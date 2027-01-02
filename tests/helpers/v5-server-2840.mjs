// #2840 (2 연결): 러브트리 5(/v5/)를 4.x 서버 규칙 그대로 돌려 보는 시험 서버.
// 워크스페이스·공유·커뮤니티(댓글·마음·팔로우)는 실제 서버 코드와 메모리 저장소가 답한다.
// 로그인은 쿠키 하나로 흉내 낸다(/auth/login → 쿠키를 세우고 next 로 돌려보냄, /auth/logout → 지움).
// 공개 순간·사람 목록·공개 링크는 시험이 넘긴 고정 자료로 답한다(서버가 이미 비공개를 걸러 준 결과라는 가정).
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, sep } from 'node:path';
import { createApiHandler } from '../../server/http.js';
import { createWorkspaceService } from '../../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../../server/testing/memory-tree-visibility-repo.js';
import { createMemoryTreeDiscoverRepo } from '../../server/testing/memory-tree-discover-repo.js';
import { createMemoryFollowRepo } from '../../server/testing/memory-follow-repo.js';
import { createShareHandler, createShareService } from '../../server/share-service.js';
import { createCommunityHandler, createCommunityService } from '../../server/community-service.js';
import { createMomentCommunityHandler, createMomentCommunityService } from '../../server/moment-community-service.js';
import { createMyNewsHandler, createMyNewsService } from '../../server/my-news-service.js';
import { createMyActsHandler, createMyActsService } from '../../server/my-acts-service.js';
import { createRateLimiter } from '../../server/rate-limit.js';
import { handlerForPath } from '../../server/route-handler.mjs';
import { createMemoryV5PlaysRepo } from '../../server/testing/memory-v5-play-repo.js';
import { createV5PlayService, createV5PlayHandler, projectSharePlay } from '../../server/v5-play-service.js';
import { createMemoryV5PeopleRepo } from '../../server/testing/memory-v5-people-repo.js';
import { createV5PeopleService, createV5PeopleHandler } from '../../server/v5-people-service.js';
import { createMemoryV5TreeExtrasRepo } from '../../server/testing/memory-v5-tree-extras-repo.js';
import { openWorkspaceRepo } from '../../server/memo-heads.js';
import { createV5TreeExtrasService, createV5TreeExtrasHandler } from '../../server/v5-tree-extras-service.js';
import { createMemoryV5PlayCountsRepo } from '../../server/testing/memory-v5-play-counts-repo.js';
import { createMemoryV5RoomsRepo } from '../../server/testing/memory-v5-rooms-repo.js';
import { createMemoryV5TapsRepo } from '../../server/testing/memory-v5-taps-repo.js';
import { createMemoryV5ShareStateRepo } from '../../server/testing/memory-v5-share-state-repo.js';
import {
  createV5PlayCountService, createV5PlayCountHandler, createV5RoomService, createV5RoomHandler
} from '../../server/v5-play-social-service.js';
import { createV5TapsService, createV5TapsHandler } from '../../server/v5-taps-service.js';
import { createV5ShareStateService, createV5ShareStateHandler } from '../../server/v5-share-state-service.js';
import { createMemoryV5DiscoveriesRepo } from '../../server/testing/memory-v5-discoveries-repo.js';
import { createV5DiscoveryService, createV5DiscoveryHandler } from '../../server/v5-discovery-service.js';
import { createMemoryV5CupsRepo } from '../../server/testing/memory-v5-cups-repo.js';
import { createV5CupService, createV5CupHandler } from '../../server/v5-cup-service.js';
import { createMemoryV5StoryBooksRepo } from '../../server/testing/memory-v5-story-books-repo.js';
import { createV5StoryBookService, createV5StoryBookHandler } from '../../server/v5-story-book-service.js';
import { createMemoryV5ShowSaysRepo } from '../../server/testing/memory-v5-show-says-repo.js';
import { createV5ShowSayService, createV5ShowSayHandler } from '../../server/v5-show-say-service.js';
import { createMemoryV5PicksRepo } from '../../server/testing/memory-v5-picks-repo.js';
import { createV5PicksService, createV5PicksHandler } from '../../server/v5-picks-service.js';
import { createMemoryV5ShowAsksRepo } from '../../server/testing/memory-v5-show-asks-repo.js';
import { createV5ShowAskService, createV5ShowAskHandler } from '../../server/v5-show-ask-service.js';
import { createMemoryV5FanSeatsRepo } from '../../server/testing/memory-v5-fan-seats-repo.js';
import { createV5FanSeatService, createV5FanSeatHandler } from '../../server/v5-fan-seat-service.js';
import { createV5StopsService, createV5StopsHandler } from '../../server/v5-stops-service.js';
import { createMemoryV5EditsRepo } from '../../server/testing/memory-v5-edits-repo.js';
import { createV5EditService, createV5EditHandler } from '../../server/v5-edit-service.js';
import { createMemoryV5DancesRepo } from '../../server/testing/memory-v5-dances-repo.js';
import { createV5DanceService, createV5DanceHandler } from '../../server/v5-dance-service.js';
import { createMemberGate, createPostReporter } from '../../server/v5-member-post.js';
import { createMemoryV5ConsentsRepo } from '../../server/testing/memory-v5-consents-repo.js';
import { createV5ConsentService, createV5ConsentHandler } from '../../server/v5-consent-service.js';
import { createV5CharacterService, createV5CharacterHandler } from '../../server/v5-character-service.js';
import {createV5CoverService,createV5CoverHandler} from '../../server/v5-cover-service.js';
import {createMemoryV5CoversRepo} from '../../server/testing/memory-v5-covers-repo.js';
import { createV5KeepService, createV5KeepHandler } from '../../server/v5-keep-service.js';
import { createMemoryV5KeepsRepo } from '../../server/testing/memory-v5-keeps-repo.js';
import { createMemoryChannelRepo } from '../../server/testing/memory-channel-repo.js';
import { createYouTubeReader } from '../../server/channel-feed.js';
import { createChannelService, createChannelHandler } from '../../server/channel-service.js';
import { characterField } from '../../server/handles.js';
import { createV5KinService } from '../../server/v5-kin-service.js';
import { createMemoryV5KinRepo } from '../../server/testing/memory-v5-kin-repo.js';
import { createMemoryAgreementsRepo } from '../../server/testing/memory-agreements-repo.js';
import { createAgreementService, createAgreementHandler } from '../../server/agreement-service.js';

const PRODUCT = 'lovetree';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.jpg': 'image/jpeg' };
// #3063 M0: 5.1 미리 보기(/v51/)도 /v5/ 와 같은 쪽(index.html)과 화면 주소 규칙을 쓴다.
const V5_PAGES = /^\/(?:v5|v51)\/(door|space|tree|new|result|room|mix|moments|reel|trees|lovees|rank|find|play|lovee|story)\/?$|^\/(?:v5|v51)\/p\/[^/]{1,240}\/?$/;      // 사람 화면: public/_redirects 의 /v51/p/* 와 같다(이름 책의 사람은 번호에 한글이 있다)
// 시험 서버 주소는 Chromium 이 막는 포트(6000·6665~6669·10080 등)를 피해 연다 — Windows 동적 포트가 그 사이에 걸리면 ERR_UNSAFE_PORT 가 난다.
const SAFE_PORT_MIN = 41000;
const SAFE_PORT_MAX = 49999;
async function listenSafe(server) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const port = SAFE_PORT_MIN + Math.floor(Math.random() * (SAFE_PORT_MAX - SAFE_PORT_MIN + 1));
    try {
      await new Promise((resolve, reject) => {
        const onError = (error) => { server.off('listening', onListening); reject(error); };
        const onListening = () => { server.off('error', onError); resolve(); };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(port, '127.0.0.1');
      });
      return;
    } catch (error) {
      // Windows에서 이미 쓰는 포트를 고르면 EACCES로도 거절된다. 마지막 오류는 그대로 알린다.
      const denied = process.platform === 'win32' && error?.syscall === 'listen' && error.code === 'EACCES';
      if (attempt === 29 || (error?.code !== 'EADDRINUSE' && !denied)) throw error;
    }
  }
  throw new Error('no free port in safe range');
}

const CHANNEL_TEST_ID = 'UC' + 'a'.repeat(22);
function channelTestFetch(url) {
  const target = new URL(url);
  const xml = '<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"><title>Sample Channel</title><entry><yt:videoId>aaaaaaaaaaa</yt:videoId><title>First video</title><published>2026-12-20T00:00:00Z</published><link rel="alternate" href="https://www.youtube.com/watch?v=aaaaaaaaaaa"/></entry><entry><yt:videoId>bbbbbbbbbbb</yt:videoId><title>Second video</title><published>2026-12-21T00:00:00Z</published><link rel="alternate" href="https://www.youtube.com/shorts/bbbbbbbbbbb"/></entry></feed>';
  const page = '<html><link rel="canonical" href="https://www.youtube.com/channel/' + CHANNEL_TEST_ID + '"></html>';
  let status = 200, body = page;
  if (target.pathname === '/feeds/videos.xml') body = xml;
  else if (target.pathname === '/oembed') body = JSON.stringify({ author_url: 'https://www.youtube.com/channel/' + CHANNEL_TEST_ID, title: 'Sample' });
  else if (target.pathname === '/missing') status = 404;
  return Promise.resolve({ status, headers: { get: () => null }, arrayBuffer: async () => Buffer.from(body) });
}
export async function startV5Server({ root, loginAs = 'subject-a', handles = { 'subject-a': 'tester_a', 'subject-b': 'tester_b' }, moments = [], shares = {}, people = null, roles = {}, delay = null, fail = null, now = () => new Date(), oembed = null, agreement = null, realFeed = false, checkDiscover = false, characters = {}, characterColumn = true, channelFetch = channelTestFetch, needsRecord = false, noTables = false } = {}) {
  const repo = createMemoryWorkspaceRepo();
  // #3376: 운영의 표처럼 기록 줄이 없는 회원의 저장을 막는다(needsRecord). 메모리 저장소에는 외래키가 없다.
  const bound = (box, table, names) => { if (needsRecord) for (const name of names) { const work = box[name].bind(box); box[name] = async (input) => { if (!await repo.load({ productId: PRODUCT, subjectId: input.subjectId })) throw Object.assign(new Error('foreign key'), { code: '23503', constraint: table + '_workspace_fk' }); return work(input); }; } return box; };
  // #2884 ①: 5 놀이 기록(메모리 저장소) — 워크스페이스 트리를 지우면 그 트리의 판도 지운다(onCommit 훅).
  const playRepo = createMemoryV5PlaysRepo();
  // #3021: 공개 범위(listPublic)용 저장소 의존은 아래(communityRepo·handleRepo·admin)에서 채운다.
  let playServiceRef = null;
  // #3000 묶음 C: 5 전용 트리 값(메모리 저장소) — 지운 트리의 값도 onCommit 훅에서 정리한다.
  const extrasRepo = createMemoryV5TreeExtrasRepo();
  // #3192: 운영 server/index.js 와 같이, 남에게 가는 길은 메모에서 옮겨 간 글을 비운 저장소로 읽는다.
  const openRepo = openWorkspaceRepo(repo, extrasRepo);
  const shareStateRepo = createMemoryV5ShareStateRepo({ now });
  let extrasService = null;
  const service = createWorkspaceService({ repo, productId: PRODUCT, treeExtras: extrasRepo, onCommit: async ({ subjectId, doc }) => {
    await playService.afterWorkspaceCommit({ subjectId, doc });
    if (extrasService) await extrasService.afterWorkspaceCommit({ subjectId, doc });
    // 운영 server/workspace-after-commit.js 와 같이, 사라진 트리의 공유 링크와 둘러보기 소개를 바로 내린다.
    await shareService.hideStaleForSave(subjectId);
  }, onTrashGone: ({ subjectId }) => {
    // 운영과 같이 완전히 삭제하거나 기한이 지난 것의 5 값을 정리한다(메모리 저장소라 곧바로 돈다).
    void playService.afterWorkspaceCommit({ subjectId, doc: { partial: true } });
    void extrasService?.afterWorkspaceCommit({ subjectId, doc: { partial: true } });
  } });
  const cookieOf = (req) => /(?:^|;\s*)lt5test=([\w-]+)/.exec(req.headers.cookie || '')?.[1] || '';
  const authenticate = async (request) => { const subjectId = cookieOf({ headers: request.headers || {} }); return subjectId ? { productId: PRODUCT, subjectId } : null; };
  const api = createApiHandler({ authenticate, service, productId: PRODUCT });
  // 4.1 과 같은 공유·커뮤니티 처리기 — 5 가 부르는 댓글·마음·팔로우 경로가 운영 서버와 같은 코드로 답한다.
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const discoverRepo = createMemoryTreeDiscoverRepo();
  const handleToSubject = new Map(Object.entries(handles).map(([subject, handle]) => [handle, subject]));
  const handleRepo = {
    // #3213: 고른 캐릭터(characters). characterColumn 이 false 면 칸이 아직 없는 구간(마이그레이션 전)을 흉내 낸다.
    get: async ({ subjectId }) => handles[subjectId] ? { handle: handles[subjectId], source: 'auto', changedAt: null, ...characterField(characterColumn && characters[subjectId]) } : null,
    handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter((id) => handles[id]).map((id) => [id, { handle: handles[id], source: 'auto', changedAt: null, ...characterField(characterColumn && characters[id]) }])),
    setCharacter: async ({ subjectId, characterId }) => { if (!characterColumn) return { missing: true, found: false }; if (!handles[subjectId]) return { missing: false, found: false }; characters[subjectId] = characterId; return { missing: false, found: true, characterId }; },
    subjectForHandle: async ({ handle }) => handleToSubject.get(String(handle || '').toLowerCase()) || null
  };
  // #2953: 시험이 역할(ai_customer 등)을 정해 줄 수 있다 — 기본은 역할 없음.
  // #3045: 역할 저장소를 못 읽은 자리(모름)를 흉내 내려면 roles[subjectId]='__error__'로 둔다.
  const admin = { roleFor: async ({ subjectId } = {}) => { const v = roles[subjectId]; if (v === '__error__') throw new Error('role read failed'); return v || null; } };
  // 주입한 시계가 있으면 한도 창도 그 시계로 센다 — 자정·10초 경계에서 시험이 흔들리지 않게.
  const rateLimiter = createRateLimiter({ now: () => { const value = now(); return value instanceof Date ? value.getTime() : Number(value); } });
  let idSeq = 0;
  const makeId = () => String(++idSeq).padStart(24, 'v');
  const communityRepo = createMemoryCommunityRepo({ roleFor: admin.roleFor, isPrivateTree: visibilityRepo.isPrivate,
    ...(checkDiscover ? { isDiscoverOn: discoverRepo.isOn } : {}),
    isFollowed: (p, follower, followee) => followRepo.isFollowing({ productId: p, followerSubjectId: follower, followeeSubjectId: followee }) });      // #3213 종의 [팔로우]
  const playService = createV5PlayService({ repo: playRepo, extrasRepo, shareRepo, workspaceRepo: repo, communityRepo, handleRepo, admin, productId: PRODUCT });
  playServiceRef = playService;
  const followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => new Date().toISOString() });
  const v5TreeExtrasService = createV5TreeExtrasService({
    repo: extrasRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, shareStateRepo, productId: PRODUCT
  });
  extrasService = v5TreeExtrasService;
  // #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태(메모리 저장소).
  const playCountRepo = createMemoryV5PlayCountsRepo({ now });
  const playCountService = createV5PlayCountService({ repo: playCountRepo, playRepo, admin, productId: PRODUCT, now });
  const roomRepo = createMemoryV5RoomsRepo({ now });
  const roomService = createV5RoomService({ repo: roomRepo, communityRepo, productId: PRODUCT, now });
  const shareStateService = createV5ShareStateService({
    repo: shareStateRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, extrasRepo, productId: PRODUCT
  });
  let origin = '';
  const v5TreeExtrasHandler = createV5TreeExtrasHandler({
    authenticate, service: v5TreeExtrasService, productId: PRODUCT, rateLimiter,
    allowedOrigins: candidate => !!origin && candidate === origin
  });
  const allowedOrigins = candidate => !!origin && candidate === origin;
  const v5PlayCountHandler = createV5PlayCountHandler({ authenticate, service: playCountService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const v5RoomHandler = createV5RoomHandler({ authenticate, service: roomService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const tapsRepo = createMemoryV5TapsRepo(), tapsService = createV5TapsService({ repo: tapsRepo, productId: PRODUCT });
  const tapsHandler = createV5TapsHandler({ service: tapsService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const v5ShareStateHandler = createV5ShareStateHandler({ authenticate, service: shareStateService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3021: 발견 게시물·반응(메모리 저장소) + 계정별 동의(나라 공개·닮은 러비 매칭).
  const consentsRepo = createMemoryV5ConsentsRepo({ now });
  const consentService = createV5ConsentService({ repo: consentsRepo, workspaceRepo: repo, visibilityRepo, productId: PRODUCT });
  const characterHandler = createV5CharacterHandler({ authenticate, service: createV5CharacterService({ handleRepo, communityRepo, productId: PRODUCT }), productId: PRODUCT, rateLimiter, allowedOrigins });      // #3213
  const coverService=createV5CoverService({repo:createMemoryV5CoversRepo({missing:noTables}),workspaceRepo:repo,extrasRepo,communityRepo,productId:PRODUCT});
  const coverHandler=createV5CoverHandler({authenticate,service:coverService,productId:PRODUCT,rateLimiter,allowedOrigins});
  const keepHandler = createV5KeepHandler({ authenticate, service: createV5KeepService({ repo: bound(createMemoryV5KeepsRepo({ now }), 'lovetree_v5_keeps', ['save']), productId: PRODUCT }), productId: PRODUCT, rateLimiter, allowedOrigins });      // #3213
  const kinService = createV5KinService({ repo: createMemoryV5KinRepo({ consentsRepo, shareRepo, workspaceRepo: repo, extrasRepo, communityRepo }), consentsRepo, communityRepo, handleRepo, admin, productId: PRODUCT });      // #3213
  const consentHandler = createV5ConsentHandler({ authenticate, service: consentService, kinService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3182: 약관 동의. 시험이 지금 판({ terms, privacy })을 넘길 때만 켜진다. 기본은 운영과 같이 꺼짐이다.
  const agreementsRepo = createMemoryAgreementsRepo({ now });
  const agreementHandler = (request) => createAgreementHandler({ authenticate, productId: PRODUCT, rateLimiter, allowedOrigins,
    service: createAgreementService({ repo: agreementsRepo, productId: PRODUCT, enabled: !!agreement, ...(agreement || {}) }) })(request);
  const discoveriesRepo = createMemoryV5DiscoveriesRepo({ now });
  const discoveryService = createV5DiscoveryService({ repo: discoveriesRepo, workspaceRepo: openRepo, communityRepo, handleRepo, admin, consentRepo: consentsRepo, productId: PRODUCT });
  const discoveryHandler = createV5DiscoveryHandler({ authenticate, service: discoveryService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3021 6번(취향 월드컵 작품): 월드컵·참여 기록(메모리 저장소).
  const cupRepo = createMemoryV5CupsRepo({ now });
  const cupService = createV5CupService({ repo: cupRepo, workspaceRepo: openRepo, communityRepo, handleRepo, admin, productId: PRODUCT, oembed });
  const cupHandler = createV5CupHandler({ authenticate, service: cupService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const storyRepo = createMemoryV5StoryBooksRepo({ now });
  const storyService = createV5StoryBookService({ repo: storyRepo, workspaceRepo: repo, extrasRepo, communityRepo, productId: PRODUCT });
  const storyHandler = createV5StoryBookHandler({ authenticate, service: storyService, productId: PRODUCT, rateLimiter, allowedOrigins });
  // #3376: 회원이 모두에게 보이는 짧은 글(메모리 저장소).
  const saysRepo = createMemoryV5ShowSaysRepo({ now, missing: noTables }), seatsRepo = createMemoryV5FanSeatsRepo({ now, missing: noTables }), editsRepo = createMemoryV5EditsRepo({ now, missing: noTables }), dancesRepo = createMemoryV5DancesRepo({ now, missing: noTables }), postStores = { say: saysRepo, seat: seatsRepo, edit: editsRepo, dance: dancesRepo };
  const memberGate = createMemberGate({ communityRepo, handleRepo, admin, productId: PRODUCT, now }), postReport = createPostReporter({ communityRepo, admin, productId: PRODUCT });
  // #3404 내 춤: 기록 줄이 없는 회원의 첫 저장을 막는다(needsRecord)
  if (needsRecord) { const add = dancesRepo.add.bind(dancesRepo); dancesRepo.add = async (input) => (await repo.load({ productId: PRODUCT, subjectId: input.subjectId }) ? add(input) : { noWorkspace: true }); }
  const showSayHandler = createV5ShowSayHandler({ authenticate, service: createV5ShowSayService({ repo: saysRepo, gate: memberGate, report: postReport, productId: PRODUCT }), productId: PRODUCT, rateLimiter, allowedOrigins });
  const small = { authenticate, productId: PRODUCT, rateLimiter, allowedOrigins }, picksRepo = createMemoryV5PicksRepo({ missing: noTables }), asksRepo = createMemoryV5ShowAsksRepo({ now, missing: noTables });
  // 멈춘 초의 후보: 메모리에서는 공개한 공유를 모두 준다. 볼 수 있는지는 서비스가 공개 목록으로 다시 거른다.
  const stopsRepo = { stops: createMemoryV5KinRepo({ consentsRepo, shareRepo, workspaceRepo: repo, extrasRepo, communityRepo }).stops,
    candidates: async ({ trees }) => (communityRepo.shares || []).filter((share) => share.status === 'active').slice(0, trees).map((share) => ({ subjectId: share.subjectId, treeId: share.treeId, shareId: share.shareId, momentIds: null })) };
  const smallHandlers = {
    v5Cover: coverHandler,
    v5Say: showSayHandler,
    v5Picks: createV5PicksHandler({ ...small, service: createV5PicksService({ repo: picksRepo, gate: memberGate, productId: PRODUCT }) }),
    v5Ask: createV5ShowAskHandler({ ...small, service: createV5ShowAskService({ repo: asksRepo, handleRepo, admin, productId: PRODUCT }) }),
    v5Seat: createV5FanSeatHandler({ ...small, service: createV5FanSeatService({ repo: seatsRepo, gate: memberGate, report: postReport, handleRepo, admin, productId: PRODUCT }) }),
    v5Edit: createV5EditHandler({ ...small, service: createV5EditService({ repo: editsRepo, gate: memberGate, report: postReport, productId: PRODUCT }) }),
    v5Dance: createV5DanceHandler({ ...small, service: createV5DanceService({ repo: dancesRepo, gate: memberGate, report: postReport, productId: PRODUCT }) }),
    v5Stops: createV5StopsHandler({ ...small, service: createV5StopsService({ repo: stopsRepo, communityRepo, productId: PRODUCT }) })
  };
  const shareService = createShareService({ shareStateRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, discoverRepo, communityRepo, productId: PRODUCT, admin, makeId, rateLimiter, handleRepo, playForShare: async (subjectId, treeId) => { try { const rows = await playRepo.list({ productId: PRODUCT, subjectId, treeId, limit: 1 }); return projectSharePlay(rows[0]); } catch { return null; } } });
  const treeService = createCommunityService({ communityRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, productId: PRODUCT, admin, makeId, handleRepo, followRepo, rateLimiter, coverService, storyBooksRepo: storyRepo, shareStateRepo, postStores, ...(realFeed ? { readVisit: (input) => shareService.readVisit(input.shareId, input.visitor) } : {}) });
  const momentService = createMomentCommunityService({ communityRepo, shareRepo, workspaceRepo: openRepo, visibilityRepo, productId: PRODUCT, admin, handleRepo, makeId, rateLimiter });
  // 내 소식 → 순간 → 트리 커뮤니티 순서의 처리기 사슬(운영 server/index.js 와 같은 차례).
  const channelService = createChannelService({ repo: createMemoryChannelRepo(), reader: createYouTubeReader({ fetch: channelFetch }), productId: PRODUCT, now: () => { const v = now(); return v instanceof Date ? v.getTime() : Number(v) || Date.now(); } });
  const channelHandler = createChannelHandler({ authenticate, service: channelService, productId: PRODUCT, rateLimiter, allowedOrigins });
  const newsService = createMyNewsService({ communityRepo, workspaceRepo: openRepo, productId: PRODUCT, shareRepo, handleRepo });
  const shareHandler = createShareHandler({ authenticate, service: shareService, workspace: service, productId: PRODUCT, visitProxyTrusted: () => true, proxyProofTrusted: () => true });
  const communityHandler = createMyActsHandler({ authenticate, productId: PRODUCT, rateLimiter, service: createMyActsService({ communityRepo, viewableTrees: momentService.viewableTrees, handleRepo, productId: PRODUCT }), fallback: createMyNewsHandler({ authenticate, service: newsService, productId: PRODUCT, fallback: createMomentCommunityHandler({ authenticate, service: momentService, productId: PRODUCT, fallback: createCommunityHandler({ authenticate, service: treeService, productId: PRODUCT, rateLimiter }) }) }) });
  // #3000 묶음 D: 5 사람 모으기·빠졌다·러비 목록(메모리 저장소). Origin 검사는 이 시험 서버 주소만 허용한다.
  const peopleRepo = bound(createMemoryV5PeopleRepo(), 'lovetree_v5_collects', ['addCollect']);
  const peopleService = createV5PeopleService({ repo: peopleRepo, followRepo, communityRepo, handleRepo, admin, productId: PRODUCT });
  const peopleHandler = createV5PeopleHandler({ authenticate, service: peopleService, productId: PRODUCT, rateLimiter, allowedOrigins: (origin) => /^http:\/\/127\.0\.0\.1:\d+$/.test(String(origin || '')) });
  const playHandler = createV5PlayHandler({ authenticate, service: playService, productId: PRODUCT, rateLimiter });
  const calls = [];
  // #3063 묶음 ㅁ: AI 도우미 시험 대역 — 진짜 모델을 부르지 않고 /api/ai-assist/status·ask 만 흉내 낸다.
  const assist = { enabled: true, mode: 'ok', chunks: [], gap: 0, asked: [], screen: false };
  // #3115: 의견 보내기 대역 — 진짜 /api/feedback 을 부르지 않고 요청 본문만 모은다. mode: ok·fail·limited·auth·bad, wait(ms).
  const feedback = { mode: 'ok', wait: 0, id: 1, sent: [] };
  const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(body === undefined ? '' : JSON.stringify(body)); };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;
    const subject = cookieOf(req);
    try {
      // #2995: 지연·실패를 흉내 내는 시험 문 — 기본값은 둘 다 없다.
      // #3063: 객체 { status, code } 를 돌려주면 제재 거절 코드(member_write_restricted 등)를 그대로 보낸다.
      const failRule = typeof fail === 'function' ? fail(path, req.method) : null;
      const failStatus = Number(failRule && typeof failRule === 'object' ? failRule.status : failRule) || 0;
      const failCode = failRule && typeof failRule === 'object' && failRule.code ? String(failRule.code) : 'test_failure';
      if (failStatus) { calls.push({ path, method: req.method, failed: true }); return send(res, failStatus, { error: { code: failCode } }); }
      const waitMs = typeof delay === 'function' ? Number(delay(path, req.method)) || 0 : 0;
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      if (path === '/auth/login') {
        const next = url.searchParams.get('next') || '/v41/';
        // 시험 편의: ?as=subject-b 로 다른 사람의 쿠키를 세운다(기본은 loginAs).
        const who = url.searchParams.get('as') || loginAs;
        calls.push({ path, next });
        res.writeHead(302, { location: next, 'set-cookie': `lt5test=${who}; Path=/; SameSite=Lax` }); res.end(); return;
      }
      if (path === '/auth/logout' && req.method === 'POST') { calls.push({ path }); res.writeHead(204, { 'set-cookie': 'lt5test=; Path=/; Max-Age=0' }); res.end(); return; }
      if (path === '/auth/refresh' && req.method === 'POST') { res.writeHead(subject ? 204 : 401); res.end(); return; }
      // 4.x 와 같은 '누구의 접속인가' 길(server/http.js) — 회원 번호만 준다.
      if (path === '/api/subject') return subject ? send(res, 200, { subject }) : send(res, 401, { error: { code: 'unauthenticated' } });
      if (path === '/api/account') return subject ? send(res, 200, { confirmKind: 'none', aiCustomer: false, admin: false, tier: 'free', unlimited: false, deleted: false, ...(agreement ? { agreement: true } : {}) }) : send(res, 401, { error: { code: 'unauthenticated' } });
      // #3021: 공개 아이디 만들기(4.x 와 같은 길) — PUT 이면 그 아이디로 세운다.
      if (path === '/api/account/handle' && req.method === 'PUT') {
        if (!subject) return send(res, 401, { error: { code: 'unauthenticated' } });
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        let handle = ''; try { handle = String(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}').handle || '').trim().toLowerCase(); } catch {}
        if (!/^[a-z0-9][a-z0-9_]{2,19}$/.test(handle)) return send(res, 400, { error: { code: 'handle_invalid' } });
        handles[subject] = handle; handleToSubject.set(handle, subject);
        return send(res, 200, { handle, source: 'chosen', changedAt: new Date().toISOString() });
      }
      if (path === '/api/account/handle') return subject ? send(res, 200, { handle: handles[subject] || '', source: 'auto', changedAt: null, ...characterField(characterColumn && characters[subject]) }) : send(res, 401, { error: { code: 'unauthenticated' } });
      // #3115: 5.1 내 메뉴의 운영 공지·내 의견·프로필 기본 대역(빈 목록·빈 프로필). 개별 시험은 페이지 경로에서 직접 흉내 낸다.
      if (path === '/api/notices' && req.method === 'GET') return send(res, 200, { items: [], unreadCount: 0 });
      if (path === '/api/notices/active' && req.method === 'GET') return send(res, 200, { items: [] });
      if (/^\/api\/notices\/[A-Za-z0-9_-]{1,128}\/(seen|dismiss|click)$/.test(path) && req.method === 'POST') return send(res, 200, { ok: true });
      if (path === '/api/board/mine' && req.method === 'GET') return subject ? send(res, 200, { posts: [] }) : send(res, 401, { error: { code: 'unauthenticated' } });
      if (/^\/api\/board\/mine\/[0-9]{1,20}\/followup(\/[0-9]{1,20})?$/.test(path)) return subject ? send(res, 200, { ok: true, id: 1, followup: { id: 1, status: 'received' } }) : send(res, 401, { error: { code: 'unauthenticated' } });
      if (path === '/api/community/me/profile') {
        if (!subject) return send(res, 401, { error: { code: 'unauthenticated' } });
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        let body = {}; try { body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
        if (req.method === 'GET') return send(res, 200, { profile: { bio: null, bioHidden: false, representativeTreeId: null, representativeActive: false, choices: [] } });
        if (req.method === 'PUT') return send(res, 200, { profile: { bio: body?.bio ?? null, bioHidden: false, representativeTreeId: body?.representativeTreeId ?? null, representativeActive: Boolean(body?.representativeTreeId), choices: [] } });
        return send(res, 405, { error: { code: 'method_not_allowed' } });
      }
      // #3063 묶음 ㅁ: AI 도우미 시험 대역. mode: ok(조각을 gap 간격으로 흘려보냄) · cut(중간에 끊김) · hang(답 없이 붙잡음) · limited(하루 한도).
      if (path === '/api/feedback' && req.method === 'POST') {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const raw = Buffer.concat(chunks).toString('utf8');
        let body = null; try { body = JSON.parse(raw || '{}'); } catch {}
        calls.push({ path, method: req.method, subject });
        feedback.sent.push({ subject, body, raw, headers: { ...req.headers } });
        if (feedback.wait > 0) await new Promise((resolve) => setTimeout(resolve, feedback.wait));
        if (feedback.mode === 'fail') return send(res, 500, { error: { code: 'server_error', message: 'internal error 500' } });
        if (feedback.mode === 'limited') return send(res, 429, { error: { code: 'rate_limited', message: 'too many' } });
        if (feedback.mode === 'auth') return send(res, 401, { error: { code: 'unauthenticated', message: 'login' } });
        if (feedback.mode === 'bad') return send(res, 400, { error: { code: 'invalid_request', message: 'bad' } });
        return send(res, 200, { ok: true, id: feedback.id++, kind: 'opinion', status: 'received', createdAt: new Date().toISOString() });
      }
      if (path === '/api/ai-assist/status') { calls.push({ path }); return send(res, 200, { ok: true, enabled: assist.enabled !== false, findEnabled: false, reviewEnabled: false, ...(assist.screen ? { screenContextEnabled: true } : {}) }); }
      if (path === '/api/ai-assist/ask' && req.method === 'POST') {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        let asked = {}; try { asked = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch {}
        calls.push({ path, method: req.method });
        assist.asked.push({ question: String(asked?.question || ''), history: Array.isArray(asked?.history) ? asked.history : [], item: asked?.item || null, locale: String(asked?.locale || ''), subject, body: asked });
        if (assist.enabled === false) return send(res, 503, { error: { code: 'assist_off' } });
        if (assist.mode === 'limited') return send(res, 429, { error: { code: 'assist_limited' } });
        if (assist.mode === 'rate') return send(res, 429, { error: { code: 'rate_limited' } });
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform' });
        res.write(': ping\n\n');
        const parts = Array.isArray(assist.chunks) ? assist.chunks.slice() : [];
        const gapMs = Math.max(0, Number(assist.gap) || 0);
        for (const part of parts) {
          if (gapMs) await new Promise((resolve) => setTimeout(resolve, gapMs));
          if (res.writableEnded || res.destroyed) return;
          res.write('event: delta\ndata: ' + JSON.stringify({ delta: String(part) }) + '\n\n');
        }
        if (assist.mode === 'cut') { res.end(); return; }
        if (assist.mode === 'hang') return;
        res.write('event: complete\ndata: ' + JSON.stringify({ status: 'ok' }) + '\n\n');
        res.end(); return;
      }
      // #3192: realFeed 면 고정 자료 대신 운영과 같은 커뮤니티 처리기가 공개 순간·사람 목록에도 답한다.
      if (path === '/api/public/moments' && !realFeed) {
        // 4.x 처럼 shareId 를 주면 그 공개 트리의 순간만 준다.
        const only = url.searchParams.get('shareId');
        const many = url.searchParams.get('shareIds')?.split(',');
        const items = many ? many.flatMap((id) => moments.filter((m) => m.shareId === id)) : only ? moments.filter((m) => m.shareId === only) : moments.filter((m) => !m.feedHidden);
        calls.push({ path, shareId: only || '', ...(many ? { shareIds: many } : {}) });
        return send(res, 200, many ? { items, each: Number(url.searchParams.get('each')) } : { items, total: items.length, groups: [] });
      }
      // #2828 사람 목록: 넘긴 고정 목록을 그대로 준다(null 이면 이 길이 없는 옛 서버처럼 404).
      if (path === '/api/community/people' && !realFeed) return people ? send(res, 200, { items: people, nextCursor: null, counts: { people: people.length } }) : send(res, 404, { error: { code: 'not_found' } });
      const share = /^\/api\/public\/shares\/([A-Za-z0-9_-]{20,64})$/.exec(path);
      if (share && shares[share[1]]) return send(res, 200, shares[share[1]]);
      // 화면에서 만든 주소는 공유 처리기의 상태·본문을 그대로 보낸다.
      if (share) {
        // 차단 판정·활성 링크 검사·공개 투영은 운영과 같은 shareHandler 를 그대로 거친다(차단이 먼저 404 share_unviewable 로 답한다).
        calls.push({ path, method: req.method, subject });
        const out = await shareHandler({ method: req.method, path, query: url.searchParams, headers: req.headers, body: '' });
        return send(res, out.status, out.body, out.headers || {});
      }
      if (path.startsWith('/api/')) {
        const chunks = []; for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString('utf8');
        calls.push({ path, method: req.method });
        const request = { method: req.method, path, query: url.searchParams, headers: req.headers, body };
        const kind = handlerForPath(path);
        const out = kind === 'share' ? await shareHandler(request) : kind === 'community' ? await communityHandler(request) : kind === 'v5Play' ? await playHandler(request) : kind === 'v5Extras' ? await v5TreeExtrasHandler(request) : kind === 'v5People' ? await peopleHandler(request) : kind === 'v5Count' ? await v5PlayCountHandler(request) : kind === 'v5Room' ? await v5RoomHandler(request) : kind === 'v5Taps' ? await tapsHandler(request) : kind === 'v5ShareState' ? await v5ShareStateHandler(request) : kind === 'v5Discovery' ? await discoveryHandler(request) : kind === 'v5Cup' ? await cupHandler(request) : kind === 'v5Consent' ? await consentHandler(request) : kind === 'v5Character' ? await characterHandler(request) : kind === 'v5Keep' ? await keepHandler(request) : kind === 'v5Channel' ? await channelHandler(request) : kind === 'agreement' ? await agreementHandler(request) : kind === 'v5Story' ? await storyHandler(request) : smallHandlers[kind] ? await smallHandlers[kind](request) : await api(request);
        return send(res, out.status, out.body, out.headers || {});
      }
      // #3063 M0: 정적 경로는 먼저 풀어 본 뒤 '..'·NUL·루트 밖을 막는다(경로 이탈 403).
      let decoded;
      try { decoded = decodeURIComponent(path); } catch { return send(res, 400, {}); }
      if (decoded.includes('\0') || decoded.split(/[\\/]/).includes('..')) return send(res, 403, {});
      const page = V5_PAGES.test(decoded) || decoded === '/v5/' || decoded === '/v5' || decoded === '/v51/' || decoded === '/v51';
      const file = page ? (decoded === '/v51' || decoded.startsWith('/v51/') ? '/v51/index.html' : '/v5/index.html') : decoded.endsWith('/') ? decoded + 'index.html' : decoded;
      const full = normalize(join(root, file));
      const baseDir = normalize(root);
      if (full !== baseDir && !full.startsWith(baseDir.endsWith(sep) ? baseDir : baseDir + sep)) return send(res, 403, {});
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': TYPES[extname(full)] || 'application/octet-stream' }); res.end(data);
    } catch {
      if (res.headersSent) return;
      // 화면 주소로 잘못 들어온 것이면 운영과 같이 404 쪽을 준다. 자료를 달라는 요청에는 짧게 번호만
      const wantsHtml = /text\/html/.test(String(req.headers.accept || ''));
      if (wantsHtml && !path.startsWith('/api/')) {
        const lost = await readFile(join(root, '404.html')).catch(() => null);
        if (lost) { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end(lost); return; }
      }
      send(res, 404, { error: { code: 'not_found' } });
    }
  });
  await listenSafe(server);
  origin = `http://127.0.0.1:${server.address().port}`;
  const workspace = async (subjectId) => (await repo.documents({ productId: PRODUCT })).find((row) => row.subjectId === subjectId) || null;
  const seeded = [];
  // 트리 하나를 4.1 처럼 공개한다(공유 행 + 공개 상태 + 둘러보기 소개). 댓글·마음은 공개 트리의 공개 주소로만 오간다.
  const publish = async ({ subjectId = loginAs, treeId, shareId, entryMomentId = '', discoverable = true } = {}) => {
    const row = await workspace(subjectId);
    const tree = row?.doc?.trees?.find((t) => t.id === treeId);
    if (!tree) throw new Error('publish: no tree ' + treeId);
    const id = shareId || makeId();
    let created = await shareRepo.create({ productId: PRODUCT, shareId: id, subjectId, treeId, entryMomentId: entryMomentId || tree.moments[0]?.id || '', view: 'book', momentCount: tree.moments.length });
    if (!created) throw new Error('publish: share exists ' + id);
    if (discoverable) created = await shareRepo.setDiscoverable({ productId: PRODUCT, subjectId, shareId: id, discoverable: true });
    await visibilityRepo.set({ productId: PRODUCT, subjectId, treeId, visibility: 'public' });
    await discoverRepo.set({ productId: PRODUCT, subjectId, treeId, discover: discoverable !== false });
    seeded.push(created);
    communityRepo.seedShares(seeded);
    return { shareId: id, treeId, subjectId };
  };
  return { origin, openRepo, handleRepo, admin, calls, assist, feedback, rateLimiter, repo, playRepo, playService, shareService, extrasRepo, extrasService: v5TreeExtrasService, peopleRepo, peopleService,
    playCountRepo, playCountService, roomRepo, roomService, tapsRepo, tapsService, shareStateRepo, shareStateService,
    agreementsRepo, discoveriesRepo, discoveryService, consentsRepo, consentService, cupRepo, cupService, storyRepo, saysRepo, seatsRepo, picksRepo, asksRepo, stopsRepo, editsRepo, dancesRepo, postStores,
    workspace, shareRepo, visibilityRepo, discoverRepo, communityRepo, followRepo, characters, publish, close: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); }) };
}


export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

// 빌드한 것이 있으면 배포와 같은 dist 로, 없으면 public 으로 돈다(/v5/ 는 어느 쪽이든 같은 파일이다).
export const SITE = existsSync(ROOT + 'dist/v5/index.html') ? ROOT + 'dist' : ROOT + 'public';

export const VIDEO = 'dQw4w9WgXcQ';

export const REQUIRE = process.env.LT_2840_REQUIRE === '1';

export async function page(browser, origin, { width = 1440, theme = 'dark', lang = 'ko' } = {}) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  // #3000: 화면이 다섯 언어로 바뀌어, 기존 시험은 한국어 화면으로 고정한다(브라우저 기본 말이 영어라도).
  await ctx.addInitScript(({ theme, lang }) => { try { localStorage.setItem('lt72.theme', theme); localStorage.setItem('lt72.lang', lang); } catch {} }, { theme, lang });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}

export const nick = (p) => p.evaluate(() => Store.nick);

// 새 기기처럼 빈 저장소에서 4.x 로그인으로 /v5/ 에 들어간다(#2896·#2897·#2898 화면 시험).
export async function device(browser, origin, { width = 1280, as = 'subject-a' } = {}) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
    // #3000: 다섯 언어 화면 — 기존 시험은 한국어로 고정한다.
    // #3063 내 취향: 5.1 홈은 처음 한 번 취향을 묻는 창을 연다. 다른 시험은 이미 답한 사람으로 둔다(묻는 창은 door 파일의 시험이 따로 본다).
    await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); if (!localStorage.getItem('lt72.taste51')) localStorage.setItem('lt72.taste51', JSON.stringify({ tester_a: { asked: true }, tester_b: { asked: true } })); } catch {} });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F' + (as === 'subject-b' ? '&as=subject-b' : ''), { waitUntil: 'load' });
  await p.waitForFunction((want) => typeof Store === 'object' && Store.nick === want, as === 'subject-b' ? 'tester_b' : 'tester_a', { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}

// ---------- #3000 다섯 언어와 4.1 언어 고르기 잇기 ----------
export const LANGS5 = ['ko', 'en', 'ja', 'es', 'pt', 'th'];

// #3000: 화면의 한글을 두 가지로 가른다.
//   · left    — 열쇠 없이 코드에 박혀 나온 한글(시험이 실패로 본다)
//   · pending — 사전 열쇠로 찾았지만 고른 말·en 에 없어 ko 로 대신 보인 글(번역 대기, 보고만)
// lang.js T() 가 대신 쓴 글을 LT_LANG_FALLBACK_USED 에 남긴다. 그 글과 같은 글 노드는 번역 대기로 센다.
export async function hangulLeft(p) {
  return p.evaluate(() => {
    const nodes = [];
    const visit = (n) => {
      if (n.nodeType === 3) { nodes.push(String(n.nodeValue || '')); return; }
      if (n.nodeType !== 1) return;
      if (n.shadowRoot) visit(n.shadowRoot);
      for (const c of n.childNodes) visit(c);
    };
    visit(document.body);
    const used = new Set((globalThis.LT_LANG_FALLBACK_USED || []).map((x) => String(x).trim()));
    const left = [], pending = [];
    for (const raw of nodes) {
      const text = raw.trim();
      if (!/[가-힣]/.test(text)) continue;
      (used.has(text) ? pending : left).push(...(text.match(/[가-힣]+/g) || []));
    }
    return { left: [...new Set(left)], pending: [...new Set(pending)] };
  });
}

export async function langPage(browser, origin, lang) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'ko-KR' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F%3Flang%3D' + lang, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && Store.nick === 'tester_a', null, { timeout: 20000 });
  return { ctx, p, errors, go: (path) => p.goto(origin + path, { waitUntil: 'load' }) };
}

// ================= #3000 묶음 C: 2판 트리 화면 · 보기 15종 · 쪽지(#2815 v5 쪽) · 수정목록 ①·②·⑤·⑥ · 누름 칸 44px(#2929) ==========
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
export const MOMENTS = [
  { momentKey: 'c4-moment-00001', id: VIDEO, start: 1, hit: 2, end: 5, whole: false, out: false, note: '첫 순간', memo: '', shape: '하트', vertical: false, videoTitle: '첫 영상' },
  { momentKey: 'c4-moment-00002', id: VIDEO, start: 6, hit: 7, end: 9, whole: false, out: false, note: '둘째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '둘째 영상' },
  { momentKey: 'c4-moment-00003', id: VIDEO, start: 11, hit: 12, end: 15, whole: false, out: false, note: '셋째 순간', memo: '', shape: '하트', vertical: false, videoTitle: '셋째 영상' }
];

export async function saveTree(dev, extra = {}) {
  return dev.p.evaluate(async ({ MOMENTS, extra }) => (await account.save({ name: extra.name || '2판 트리', skin: extra.skin || 'mind', moments: MOMENTS.map((m) => ({ ...m, ...(extra.memo ? { memo: extra.memo, ticks: extra.ticks || [] } : {}) })) })).key, { MOMENTS, extra });
}

export async function openTree(dev, key) {
  await dev.go('/v5/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(250);
}

// 보이는 누름 칸: 네모 + ::after 로 넓힌 칸. 44×44 미만을 찾는다.
export const tightOn = (p) => p.evaluate(() => {
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, t = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) t = Math.min(t, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rr - l, h: b - t };
  };
  const vis = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none';
  return [...document.getElementById('treePage').querySelectorAll('button, a, input, [role=button]')]
    .filter((e) => vis(e) && !e.closest('[hidden]') && e.type !== 'date')
    .map((e) => ({ id: e.id || e.dataset.noteStyle || e.dataset.strip || e.dataset.tool || (e.className || '').slice(0, 14) + ':' + e.textContent.trim().slice(0, 5), ...hit(e) }))
    .filter((b) => b.w < 43.6 || b.h < 43.6).map((b) => b.id + ' ' + b.w.toFixed(1) + 'x' + b.h.toFixed(1));
});

// #3000 묶음 E 화면: 2판 새 놀이 7종·놀이별 안내(수정목록 ④)·도전·2인 방(만료·닫힘·남·차단 안내)을 헤드리스로 본다.
export const PLAY7 = ['whothis', 'first', 'faces', 'cup', 'kin', 'past', 'person'];

export const arcade = (p, fn) => p.evaluate(fn);

export async function playMe(browser, origin, as, width = 1366) {
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390 });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); localStorage.setItem('lt72.theme', 'dark'); } catch {} });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + '/auth/login?next=%2Fv5%2F&as=' + as, { waitUntil: 'load' });
  await p.waitForFunction(() => typeof Store === 'object' && !!Store.nick, null, { timeout: 20000 });
  return { ctx, p, errors };
}

export const skipTour = async (p) => { const b = p.locator('#arcade').locator('.gtour .gskip'); if (await b.count()) await b.first().click({ timeout: 3000 }).catch(() => {}); };

// 놀이 창 안의 글자·누름 칸·넘침을 숫자로 잰다(그림자 뿌리 안).
export const arcadeAudit = (p) => p.evaluate(() => {
  const root = document.getElementById('arcade').shadowRoot, modal = root.querySelector('#modal'), panel = root.querySelector('#panel');
  if (!modal || !modal.open || !panel) return { open: false };
  const text = panel.textContent || '';
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const pseudo of ['::before', '::after']) {
      const a = getComputedStyle(el, pseudo); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: rr - l, h: b - tp };
  };
  const buttons = [...panel.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[hidden]')).map((e) => ({ name: (e.id || e.dataset.a || e.dataset.pick || e.textContent.trim().slice(0, 8)), ...hit(e) }));
  const small = buttons.filter((b) => b.w < 43.5 || b.h < 43.5).map((b) => b.name + ' ' + Math.round(b.w) + 'x' + Math.round(b.h));
  const mr = modal.getBoundingClientRect();
  const outside = buttons.filter((b) => b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 400).length;
  return { open: true, title: root.querySelector('#dialogTitle')?.textContent || '', text, bad: /undefined|\bnull\b|NaN/.test(text), small, outside, overflow: document.documentElement.scrollWidth - innerWidth, modal: { left: Math.round(mr.left), right: Math.round(mr.right), w: Math.round(mr.width) }, tour: !!root.querySelector('.gtour') };
});

// ================= #3000 묶음 F: 깔끔하게 · 감정의 길/축하 · 공유 ==========
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
export const F_MOMENTS = (VIDEO) => Array.from({ length: 31 }, (_, i) => ({
  momentKey: 'f-moment-' + String(i).padStart(4, '0'), id: VIDEO, start: i + 1, hit: i + 2, end: i + 4,
  whole: false, out: false, note: '순간 ' + (i + 1), memo: i === 0 ? '첫 메모' : '', shape: '하트', vertical: false, videoTitle: '영상 ' + (i + 1)
}));

export async function fOpenTree(dev, key) {
  await dev.go('/v5/tree?t=' + encodeURIComponent(key));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree, null, { timeout: 20000 });
  await dev.p.waitForTimeout(300);
}

export async function fGuest(browser, origin, width, url) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390, locale: 'ko-KR' });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(url, { waitUntil: 'load' });
  return { ctx, p, errors };
}

// ================= #3000 묶음 B 나머지: 게스트 홈 hero =================
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일 끝에 붙인다.)
export async function heroGuest(browser, origin, width, path = '/v5/') {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce', deviceScaleFactor: 1, isMobile: width === 390, hasTouch: width === 390, locale: 'ko-KR' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lt72.lang', 'ko'); } catch {} });
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(origin + path, { waitUntil: 'load' });
  // #3063: 5.1 의 손님 첫 화면은 배너 홈이 아니라 대문이다.
  if (path.startsWith('/v51/')) await p.waitForFunction(() => { const d = document.getElementById('door'); return !d.hidden && d.classList.contains('front') && !!d.shadowRoot?.querySelector('#piles .pile'); }, null, { timeout: 25000 });
  else await p.waitForFunction(() => { const h = document.querySelector('#todayHero h1'); return h && h.textContent.trim().length > 0 && !document.getElementById('heroSlot').hidden && !document.getElementById('todayHero').hidden; }, null, { timeout: 25000 });
  await p.waitForTimeout(250);
  return { ctx, p, errors };
}

export const heroHead = (p) => p.evaluate(() => {
  const hero = document.getElementById('todayHero'), h = hero.querySelector('h1'), cs = getComputedStyle(h);
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, t = r.top, rt = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rt = Math.max(rt, r.right - R);
      if (!isNaN(T)) t = Math.min(t, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rt - l, h: b - t };
  };
  const btns = [...hero.querySelectorAll('button, a')].filter((e) => e.getClientRects().length && !e.hidden);
  return {
    fontB: hero.classList.contains('fontB'), h1: h.textContent.trim(), size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight),
    kicker: hero.querySelector('.kicker span').textContent,
    primary: hero.querySelector('.primary').textContent, door: hero.querySelector('.heroDoor').textContent,
    dots: [...hero.querySelectorAll('.heroDots button')].map((d) => ({ sel: d.getAttribute('aria-selected'), label: d.ariaLabel })),
    tight: btns.map((e) => ({ cls: e.className || 'dot', ...hit(e) })).filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.cls + ' ' + x.w.toFixed(0) + 'x' + x.h.toFixed(0)),
    overflow: document.documentElement.scrollWidth - innerWidth, text: hero.innerText.replace(/\s+/g, ' ').trim(),
    digits: /[0-9]/.test(hero.innerText), heroBottom: hero.getBoundingClientRect().bottom,
    nextTop: (() => { const n = document.getElementById('lanePlay'); return n && !n.hidden ? n.getBoundingClientRect().top : null; })(),
    lanePlayHead: document.querySelector('#lanePlay h2')?.textContent || '', plays: [...document.querySelectorAll('#lanePlay .plays button')].map((b) => b.textContent.trim()),
    examples: typeof Arcade === 'object' && typeof Arcade.examples === 'function' ? Arcade.examples().map((x) => ({ id: x.id, title: x.title, clip: x.clip.id })) : null
  };
});

// #3022: v5 메뉴 읽기 이름은 고른 말의 사전 열쇠(menu)를 쓰고, 대문의 영문 장식·지어낸 한글 샘플 문장은 빼며 예시에는 러브트리 추천 표시를 단다.
// #3029: 회차에서 나온 고침(2~6) — 390 쪽지 접기·결과 쪽지 줄·댓글 자리 셋 이름·보기 4종 겹침/누름 칸·'세계 최다' 이름표.
// 보기 4종의 글자 겹침과 누름 칸은 그림자 뿌리 안까지 본다(화면 시험의 tightOn 은 빛 문서만 본다).
export const V4 = ['회전 카드', '달력', '그림책', '기억조각상'];

export function shapeAudit() {
  const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox'), root = box && box.shadowRoot, scope = root || host;
  const hr = host.getBoundingClientRect();
  const hit = (el) => {
    const r = el.getBoundingClientRect(); let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const off = (v, dim) => (v === 'auto' || v === '' ? NaN : String(v).endsWith('%') ? (dim * parseFloat(v)) / 100 : parseFloat(v));
      const L = off(a.left, r.width), R = off(a.right, r.width), T = off(a.top, r.height), B = off(a.bottom, r.height);
      if (!isNaN(L)) l = Math.min(l, r.left + L); if (!isNaN(R)) rr = Math.max(rr, r.right - R);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T); if (!isNaN(B)) b = Math.max(b, r.bottom - B);
    }
    return { w: rr - l, h: b - tp };
  };
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const all = [...scope.querySelectorAll('*')].filter((e) => e.tagName !== 'STYLE' && vis(e));
  const texts = all.filter((e) => { let t = ''; for (const n of e.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim().length > 0; });
  const overlaps = [];
  for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
    const a = texts[i], b = texts[j]; if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 2 && oy > 2) overlaps.push((a.textContent || '').trim().slice(0, 12) + ' × ' + (b.textContent || '').trim().slice(0, 12) + ' ' + Math.round(ox) + '×' + Math.round(oy));
  }
  const small = all.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'A' || e.getAttribute('role') === 'button').map((e) => ({ n: (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 12), ...hit(e) })).filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.n + ' ' + x.w.toFixed(1) + '×' + x.h.toFixed(1));
  const clipped = texts.filter((e) => { const r = e.getBoundingClientRect(); return r.right > hr.right + 2 || r.left < hr.left - 2 || r.bottom > hr.bottom + 2 || r.top < hr.top - 2; }).length;
  return { overlaps, small, clipped, shape: host.dataset.shape || '' };
}

// #3029 후속: 보기 나머지 — 15종 모두 1366·390 에서 누름 칸 44px 이상 · 글자 겹침 0 · 잘림 0 · 가로 넘침 0 · 화면 오류 0.
// (새 브라우저 시험 파일을 따로 두면 CI 워크플로 경로를 고쳐야 하고(.github 워크플로 건드리지 않음) ci-test-coverage 가 막으므로 이 파일에 붙인다.)
export const V15 = ['나무', '꽃 나무', '밤 덩굴', '재생목록', '마인드맵', '회전 카드', '서른 칸', '보드', '달력', 'LP', '그림책', '서재', '기억조각상', '영상 벽', '길'];

// 보기 칸(그림자 뿌리 안)을 잰다. 누름 칸은 ::before·::after 로 넓힌 몫까지 보되, 판이 변형(scale·rotate)으로 줄어든 만큼을 곱해 화면 기준으로 잰다.
export function shapeAudit15(sel) {
  const host = document.getElementById('treeShape'), box = host.querySelector('.limeBox'), root = box && box.shadowRoot, base = root || host, scope = (sel && base.querySelector(sel)) || base;
  const hr = host.getBoundingClientRect();
  const rectOf = (el) => {
    const r = el.getBoundingClientRect(), zx = el.offsetWidth ? r.width / el.offsetWidth : 1, zy = el.offsetHeight ? r.height / el.offsetHeight : 1;
    let l = r.left, tp = r.top, rr = r.right, b = r.bottom;
    for (const ps of ['::before', '::after']) {
      const a = getComputedStyle(el, ps); if (!a || a.content === 'none' || a.position !== 'absolute') continue;
      const px = (v) => (v === 'auto' || v === '' ? NaN : parseFloat(v));
      const L = px(a.left), R = px(a.right), T = px(a.top), B = px(a.bottom);
      if (!isNaN(L)) l = Math.min(l, r.left + L * zx); if (!isNaN(R)) rr = Math.max(rr, r.right - R * zx);
      if (!isNaN(T)) tp = Math.min(tp, r.top + T * zy); if (!isNaN(B)) b = Math.max(b, r.bottom - B * zy);
    }
    return { w: rr - l, h: b - tp };
  };
  const vis = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  const all = [...scope.querySelectorAll('*')].filter((e) => e.tagName !== 'STYLE' && vis(e));
  const texts = all.filter((e) => { let t = ''; for (const n of e.childNodes) if (n.nodeType === 3) t += n.textContent; return t.trim().length > 0; });
  const overlaps = [];
  for (let i = 0; i < texts.length; i += 1) for (let j = i + 1; j < texts.length; j += 1) {
    const a = texts[i], b = texts[j]; if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const ox = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), oy = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    if (ox > 2 && oy > 2) overlaps.push((a.textContent || '').trim().slice(0, 12) + ' × ' + (b.textContent || '').trim().slice(0, 12) + ' ' + Math.round(ox) + '×' + Math.round(oy));
  }
  const small = all.filter((e) => e.tagName === 'BUTTON' || e.tagName === 'A' || e.tagName === 'INPUT' || e.getAttribute('role') === 'button')
    .map((e) => ({ n: (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 12), ...rectOf(e) }))
    .filter((x) => x.w < 43.6 || x.h < 43.6).map((x) => x.n + ' ' + x.w.toFixed(1) + '×' + x.h.toFixed(1));
  // 보기 칸 밖으로 나간 글자. 끌어 옮기는 넓은 판(.field·.endless)과 스크롤 상자 안의 글자는 사용자가 끌어 볼 수 있으므로 빼고 센다.
  const inSurface = (e) => { for (let n = e; n && n !== scope; n = n.parentElement) { if (n.classList && (n.classList.contains('field') || n.classList.contains('endless'))) return true; const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowX) || /(auto|scroll)/.test(s.overflowY)) return true; } return false; };
  const clipped = texts.filter((e) => { if (inSurface(e)) return false; const r = e.getBoundingClientRect(); return r.right > hr.right + 2 || r.left < hr.left - 2 || r.bottom > hr.bottom + 2 || r.top < hr.top - 2; }).map((e) => (e.textContent || '').trim().slice(0, 14));
  return { overlaps, small, clipped: clipped.length, clippedSample: clipped.slice(0, 4), overflow: document.documentElement.scrollWidth - innerWidth };
}

// #3021 6번: 취향 월드컵 작품 화면 — 만들기(4~64개·공개 아이디 왕복)·하기(대진·우승·기록)·목록(분야별·내 것·러브트리 추천)·공개 범위.

// #3041 취향 월드컵 화면 언어 점검: 문서·패널 가로 넘침, 단추 글자 잘림, undefined/null/NaN.
export const cupLangAudit = (p) => p.evaluate(() => {
  const d = document.getElementById('cupBox');
  if (!d || !d.open) return { open: false };
  const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
  const clipped = [...d.querySelectorAll('button')].filter(vis)
    .filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)
    .map((b) => (b.id || String(b.className).slice(0, 16)) + ' "' + (b.textContent || '').trim().slice(0, 20) + '" ' + b.scrollWidth + '>' + b.clientWidth);
  const body = d.querySelector('#cupBody');
  return {
    open: true,
    overflow: document.documentElement.scrollWidth - innerWidth,
    bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0,
    clipped,
    bad: /undefined|\bnull\b|NaN/.test(d.textContent || '')
  };
});

// #3045 언어 점검(화면 감사): 문서·판 가로 넘침, 단추 글자 잘림, undefined/null/NaN.
// host: 'arcade' = 놀이 그림자 뿌리(#panel) · 'me' = 동의 설정 창(#me) · null = 문서 전체.
export const langSurfaceAudit = (p, host = null) => p.evaluate((host) => {
  const root = host === 'arcade' ? (document.getElementById('arcade')?.shadowRoot || null) : host === 'me' ? document.getElementById('me') : null;
  const box = host === 'arcade' ? (root?.querySelector('#panel') || root) : (root || document.body);
  if (!box) return { ready: false };
  const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
  const clipped = [...box.querySelectorAll('button')].filter(vis)
    .filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)
    .map((b) => (b.id || String(b.className).slice(0, 16)) + ' "' + (b.textContent || '').trim().slice(0, 20) + '" ' + b.scrollWidth + '>' + b.clientWidth);
  const text = box.textContent || '';
  return {
    ready: true,
    overflow: document.documentElement.scrollWidth - innerWidth,
    bodyOverflow: box.scrollWidth - box.clientWidth,
    clipped,
    bad: /undefined|\bnull\b|NaN/.test(text)
  };
}, host);

// #3045 언어 점검: 글꼴이 없는 기기 흉내 — 넓은 대체 글자(monospace + 자간·낱말 간격)를 잠시 씌운다.
// host: 'arcade' = 놀이 그림자 뿌리 · 'me' = 동의 설정 창(#me) · 기본 = #cupBox.
export const wideFont = (p, host, on) => p.evaluate(({ host, on }) => {
  const where = host === 'arcade' ? document.getElementById('arcade')?.shadowRoot : document.head;
  if (!where) return false;
  for (const old of where.querySelectorAll('style.ltWideFont')) old.remove();
  if (!on) return true;
  const scope = host === 'arcade' ? '*' : host === 'me' ? '#me, #me *' : '#cupBox, #cupBox *';
  const st = document.createElement('style');
  st.className = 'ltWideFont';
  st.textContent = scope + '{font-family:monospace !important;letter-spacing:.26em;word-spacing:.3em}';
  where.append(st);
  return true;
}, { host, on });

export const cupAudit = (p) => p.evaluate(() => {
  const d = document.getElementById('cupBox');
  if (!d || !d.open) return { open: false };
  const vis = (el) => el.getClientRects().length && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
  const btns = [...d.querySelectorAll('button')].filter(vis).map((b) => { const r = b.getBoundingClientRect(); return { id: b.id || String(b.className).slice(0, 18), w: Math.round(r.width), h: Math.round(r.height) }; });
  const small = btns.filter((b) => b.w < 43.5 || b.h < 43.5).map((b) => b.id + ' ' + b.w + 'x' + b.h);
  const rect = d.getBoundingClientRect();
  const body = d.querySelector('#cupBody');
  return {
    open: true, small,
    overflow: document.documentElement.scrollWidth - innerWidth,
    bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0,
    inside: rect.left >= -1 && rect.right <= innerWidth + 1 && rect.top >= -1 && rect.bottom <= innerHeight + 1,
    bad: /undefined|\bnull\b|NaN/.test(d.textContent || '')
  };
});

// #3045·#3043: 러브트리 5 화면 '누름 칸 주인' 확인 도우미. page.evaluate(auditHitOwners, { within }) 로 페이지 안에서 돈다(바깥 값 없이 스스로 서는 함수).
// · 화면에 보이는 단추·링크·입력·고르개를 찾아, 보이는 사각형에 ::before/::after 의 absolute 확장(pointer-events 가 none 이 아닌 것)을 합친
//   '누름 칸'을 잡고, 가운데와 네 가장자리 안쪽 점을 elementFromPoint 로 찍어 그 요소(또는 그 안의 요소)가 잡히는지 본다.
// · 다른 요소가 잡히면 무엇이 덮었는지(태그#아이디.클래스 + 읽기 이름)를 적는다.
// · v5 는 열린 그림자 뿌리(#door·#arcade·#treeShape 안 .limeBox 등)를 쓰므로 열린 그림자 뿌리 안까지 같은 방식으로 잰다.
// · 숨은 것(display·visibility·opacity 0, [hidden]·[inert] 안, pointer-events none)과 화면 밖은 뺀다. '화면 밖'은 뷰포트 밖이거나
//   스크롤·overflow 상자 안에서 잘려 나가 가운데가 보이지 않는 것까지다(그 상자들의 보이는 사각형과 겹쳐서 잰다).
// · 모달 창(dialog:modal)이 열려 있으면 그 창 안의 것만 센다(뒤 화면은 그때 누를 수 없다). within 을 주면 그 안의 것만 센다(열린 시트·판).
// · radio·checkbox 입력은 감싼 label 이 누름 칸이므로 label 안에 있으면 따로 세지 않는다.
// · 이웃 누름 칸이 겹치는 쌍(기하 사각형, 겹침 폭·높이 모두 0.75px 초과)도 함께 적는다(서로 품는 관계는 뺀다).
export function auditHitOwners({ only = '', within = '', skip = '' } = {}) {      // skip: 세지 않을 것(디자인 크기 그대로 두기로 정한 것만 넘긴다)
  const SEL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="option"]';
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const len = (v, dim) => { const s = String(v == null ? '' : v); return s.endsWith('%') ? (dim * parseFloat(s)) / 100 : px(s); };
  const roots = [];
  const seen = new Set();
  const addRoot = (root) => {
    if (!root || seen.has(root)) return;
    seen.add(root); roots.push(root);
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) addRoot(el.shadowRoot);
  };
  addRoot(document);
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const nameOf = (el) => clean(el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.textContent || el.value || '').slice(0, 26);
  const describe = (node) => {
    if (!node) return '(없음)';
    if (node === document || node === document.documentElement) return 'document';
    if (!node.tagName) return String(node.nodeName || 'node');
    const id = node.id ? '#' + node.id : '';
    const cls = typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    const label = clean(node.getAttribute && (node.getAttribute('aria-label') || node.textContent || '')).slice(0, 18);
    return node.tagName.toLowerCase() + id + cls + (label ? ' "' + label + '"' : '');
  };
  const composedParent = (n) => (n && n.parentNode) ? n.parentNode : (n && n.host ? n.host : null);
  const composedContains = (outer, inner) => { for (let n = inner; n; n = composedParent(n)) if (n === outer) return true; return false; };
  // 뒤집힌 면(backface-visibility:hidden 인 자신·조상의 변환이 90도 넘게 돌아 뒤를 보이면)은 화면에 안 보인다 — 숨은 것으로 친다.
  const matOfT = (str) => {
    if (!str || str === 'none') return null;
    const m3 = /matrix3d(([^)]+))/.exec(str), m2 = /matrix(([^)]+))/.exec(str);
    if (m3) return m3[1].split(',').map(Number);
    if (m2) { const v = m2[1].split(',').map(Number); return [v[0], v[1], 0, 0, v[2], v[3], 0, 0, 0, 0, 1, 0, v[4], v[5], 0, 1]; }
    return null;
  };
  const mulT = (A, B) => { const R = new Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) { let v = 0; for (let k = 0; k < 4; k += 1) v += A[k * 4 + r] * B[c * 4 + k]; R[c * 4 + r] = v; } return R; };
  const backHidden = (el) => {
    const chain = [];
    for (let x = el; x && x.nodeType === 1; x = composedParent(x)) chain.push(x);
    let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const cs = getComputedStyle(chain[i]);
      const t = matOfT(cs.transform); if (t) M = mulT(M, t);
      if (cs.backfaceVisibility === 'hidden' && M[10] <= 0.01) return true;
    }
    return false;
  };
  const innermostAt = (x, y) => {
    let top = document.elementsFromPoint(x, y).find((e) => !e.closest('#limoBall')) || null;      // #3213 구석의 친구는 디자인대로 늘 같은 자리에 떠 있고 끌어 옮길 수 있다 — 그 밑의 누름 칸을 본다
    while (top && top.shadowRoot) {
      const sr = top.shadowRoot;
      const inner = typeof sr.elementFromPoint === 'function' ? sr.elementFromPoint(x, y) : null;
      if (!inner || inner === top) break;
      top = inner;
    }
    return top;
  };
  // 누름 칸: 보이는 사각형 + ::before/::after absolute 확장(inset·width·height·translate).
  // 보기 칸이 scale 로 줄어든 판(트리 보기 --z)에서는 의사 요소 inset(로컬 px)을 화면 배율만큼 곱해 더한다.
  const hitOf = (el, r) => {
    const s = getComputedStyle(el);
    const zx = el.offsetWidth ? r.width / el.offsetWidth : 1, zy = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const scaled = (v, dim, z) => { const str = String(v == null ? '' : v); return str.endsWith('%') ? (dim * parseFloat(str)) / 100 : px(str) * z; };
    const bl = px(s.borderLeftWidth), bt = px(s.borderTopWidth), br = px(s.borderRightWidth), bb = px(s.borderBottomWidth);
    const pL = r.left + bl * zx, pR = r.right - br * zx, pT = r.top + bt * zy, pB = r.bottom - bb * zy;
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (const ps of ['::before', '::after']) {
      const cs = getComputedStyle(el, ps);
      if (!cs || cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') continue;
      if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
      if (cs.pointerEvents === 'none') continue;
      if (cs.left === 'auto' && cs.right === 'auto' && cs.top === 'auto' && cs.bottom === 'auto') continue;
      const wRaw = cs.width, hRaw = cs.height;
      const w = (wRaw === 'auto' || wRaw === '') ? null : scaled(wRaw, pR - pL, zx);
      const h = (hRaw === 'auto' || hRaw === '') ? null : scaled(hRaw, pB - pT, zy);
      const lf = cs.left === 'auto' ? null : scaled(cs.left, pR - pL, zx), rt = cs.right === 'auto' ? null : scaled(cs.right, pR - pL, zx);
      const tp = cs.top === 'auto' ? null : scaled(cs.top, pB - pT, zy), bt2 = cs.bottom === 'auto' ? null : scaled(cs.bottom, pB - pT, zy);
      // 크기(width/height)가 있으면 그 값과 left/top 이 이긴다(CSS: 양쪽이 다 정해지면 left·top·width 우선) — 없을 때만 left+right / top+bottom 으로 늘린다.
      let l, rr, t, b;
      if (w !== null) { if (lf !== null) { l = pL + lf; rr = l + w; } else if (rt !== null) { rr = pR - rt; l = rr - w; } else { l = pL; rr = l + w; } }
      else { l = lf !== null ? pL + lf : pL; rr = rt !== null ? pR - rt : pR; }
      if (h !== null) { if (tp !== null) { t = pT + tp; b = t + h; } else if (bt2 !== null) { b = pB - bt2; t = b - h; } else { t = pT; b = t + h; } }
      else { t = tp !== null ? pT + tp : pT; b = bt2 !== null ? pB - bt2 : pB; }
      if (cs.transform && cs.transform !== 'none') {
        const m = /matrix\(([^)]+)\)/.exec(cs.transform);
        if (m) { const n = m[1].split(',').map(Number); const tx = (n[4] || 0) * zx, ty = (n[5] || 0) * zy; l += tx; rr += tx; t += ty; b += ty; }
      }
      // 누름 확장으로 보는 것은 요소만큼 넓고(폭 75% 이상) 높이도 절반 이상인 것만이다 — 화살표·밑줄 같은 작은 장식 의사 요소는 뺀다.
      if (rr > l && b > t && (rr - l) >= r.width * 0.75 && (b - t) >= r.height * 0.5) { L = Math.min(L, l); T = Math.min(T, t); R = Math.max(R, rr); B = Math.max(B, b); }
    }
    return [L, T, R - L, B - T];
  };
  // 보이는 창: 뷰포트 ∩ (스크롤·overflow 로 잘라 내는 조상들의 보이는 사각형). position:fixed 요소는 transform 조상이 아닌 한 그 위 조상에 안 잘린다.
  const clipOf = (el) => {
    let L = 0, T = 0, R = innerWidth, B = innerHeight, fixed = false;
    let n = el;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n);
      if (cs.position === 'fixed') fixed = true;
      const parent = composedParent(n);
      if (!parent || parent.nodeType !== 1) break;
      const ps = getComputedStyle(parent);
      const clipX = ps.overflowX !== 'visible', clipY = ps.overflowY !== 'visible';
      const fixedBox = ps.transform !== 'none' || ps.filter !== 'none' || ps.perspective !== 'none' || /paint|layout|strict|content/.test(ps.contain || '') || /transform|filter|perspective/.test(ps.willChange || '');
      if ((clipX || clipY) && (!fixed || fixedBox)) {
        const pr = parent.getBoundingClientRect();
        if (clipX) { L = Math.max(L, pr.left + px(ps.borderLeftWidth)); R = Math.min(R, pr.right - px(ps.borderRightWidth)); }
        if (clipY) { T = Math.max(T, pr.top + px(ps.borderTopWidth)); B = Math.min(B, pr.bottom - px(ps.borderBottomWidth)); }
      }
      if (ps.position === 'fixed' && !clipX && !clipY) fixed = true;
      n = parent;
    }
    return { L, T, R, B };
  };
  // 모달 창이 열려 있으면 그 안만 센다.
  let modal = null;
  for (const root of roots) {
    for (const dlg of root.querySelectorAll('dialog')) {
      if (!dlg.open) continue;
      try { if (dlg.matches(':modal')) modal = dlg; } catch { }
    }
  }
  const rows = [];
  for (const root of roots) {
    for (const el of root.querySelectorAll(SEL)) {
      if (el.id === 'limoBall') continue;      // 떠 있는 친구 자신도 세지 않는다(자리는 limo 시험이 본다)
      if (only && !el.matches(only)) continue;
      if (skip && el.matches(skip)) continue;
      if (within && !el.closest(within)) continue;
      if (modal && !composedContains(modal, el)) continue;
      const type = String(el.type || '').toLowerCase();
      if ((type === 'radio' || type === 'checkbox') && el.closest('label')) continue;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || Number(cs.opacity) === 0 || cs.pointerEvents === 'none') continue;
      if (backHidden(el)) continue;
      if (r.width < 1 || r.height < 1) continue;
      if (el.closest('[hidden], [inert]')) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const clip = clipOf(el);
      if (cx <= clip.L || cx >= clip.R || cy <= clip.T || cy >= clip.B) continue; // 화면 밖이거나 잘려 안 보인다
      const hit = hitOf(el, r);
      const L = hit[0], T = hit[1], R = L + hit[2], B = T + hit[3];
      const near = Math.min(1.5, hit[2] / 4, hit[3] / 4);
      const pts = { center: [cx, cy], top: [(L + R) / 2, T + near], bottom: [(L + R) / 2, B - near], left: [L + near, cy], right: [R - near, cy] };
      const miss = [];
      for (const [at, [x, y]] of Object.entries(pts)) {
        if (!(x > clip.L && x < clip.R && y > clip.T && y < clip.B)) continue; // 잘려 나간 가장자리는 재지 않는다
        const top = innermostAt(x, y);
        if (!top && (y > innerHeight - 1 || x > innerWidth - 1)) continue; // 화면 끝 1px 안(843.6 같은 자리)은 반올림되어 화면 밖으로 읽힌다 — 아무것도 잡히지 않는다
        if (!composedContains(el, top)) miss.push({ at, x: Math.round(x), y: Math.round(y), cover: describe(top) });
      }
      rows.push({
        name: (el.id ? '#' + el.id : '') + (nameOf(el) ? ' ' + nameOf(el) : ''),
        head: !!el.closest('#homeTop'), tag: el.tagName.toLowerCase(), root: root === document ? 'doc' : (root.host ? describe(root.host).split(' ')[0] : 'shadow'),
        rect: [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 10) / 10),
        hit: [L, T, hit[2], hit[3]].map((v) => Math.round(v * 10) / 10),
        clipBox: [Math.max(L, clip.L), Math.max(T, clip.T), Math.min(L + hit[2], clip.R), Math.min(T + hit[3], clip.B)],
        hitW: Math.round(hit[2] * 10) / 10, hitH: Math.round(hit[3] * 10) / 10,
        visW: Math.round(r.width * 10) / 10, visH: Math.round(r.height * 10) / 10,
        miss
      });
    }
  }
  // 이웃 누름 칸 겹침(서로 품는 관계는 뺀다).
  const overlaps = [];
  for (let i = 0; i < rows.length; i += 1) for (let j = i + 1; j < rows.length; j += 1) {
    const a = rows[i], b = rows[j];
    const ax = [a.clipBox[0], a.clipBox[2]], ay = [a.clipBox[1], a.clipBox[3]];
    const bx = [b.clipBox[0], b.clipBox[2]], by = [b.clipBox[1], b.clipBox[3]];
    const ox = Math.min(ax[1], bx[1]) - Math.max(ax[0], bx[0]);
    const oy = Math.min(ay[1], by[1]) - Math.max(ay[0], by[0]);
    if (ox > 0.75 && oy > 0.75) {
      const aInB = ax[0] >= bx[0] - 0.5 && ax[1] <= bx[1] + 0.5 && ay[0] >= by[0] - 0.5 && ay[1] <= by[1] + 0.5;
      const bInA = bx[0] >= ax[0] - 0.5 && bx[1] <= ax[1] + 0.5 && by[0] >= ay[0] - 0.5 && by[1] <= ay[1] + 0.5;
      if (!aInB && !bInA) overlaps.push({ a: a.name, b: b.name, w: Math.round(ox * 10) / 10, h: Math.round(oy * 10) / 10 });
    }
  }
  // 머리줄(확정 디자인 v7.12): 보이는 크기는 디자인 그대로다. 높이는 44 를 지키고, 너비는 양옆 단추와 맞닿아 가운데에서 나눈 칸만 44 보다 좁을 수 있다.
  const meets = (r, gap) => rows.some((o) => o !== r && o.head && Math.abs(gap(o.hit)) <= 1.25);
  const split = (r) => r.head && r.hitH >= 43.5 && meets(r, (o) => r.hit[0] - o[0] - o[2]) && meets(r, (o) => o[0] - r.hit[0] - r.hit[2]);
  const small = rows.filter((r) => (r.hitW < 43.5 || r.hitH < 43.5) && !split(r)).map((r) => r.name + ' ' + r.hitW.toFixed(1) + '×' + r.hitH.toFixed(1));
  const misses = rows.filter((r) => r.miss.length).map((r) => ({ name: r.name, miss: r.miss }));
  return { count: rows.length, misses, small, overlaps, overflowX: document.documentElement.scrollWidth - innerWidth, rows };
}

// #3045 겹침 허용 화면(보기: 부채꼴 표지·카드 위 핀 등 일부러 겹쳐 그리는 화면)용 '보이는 대로 눌림' 검사.
// page.evaluate(auditOverlapOwners) 로 페이지 안에서 돈다. 규칙:
//  1) 각 항목의 보이는 사각형 안을 격자로 찍어 elementFromPoint(가장 안쪽 그림자 뿌리까지)로 본다.
//     - 그 항목(또는 그 안 요소)이 맨 위에 잡히면 그 항목이 눌린다(owned).
//     - 다른 항목이 잡혔는데 그 점이 그 항목의 '보이는 사각형' 안이면 → 겹쳐 그린 디자인(covered).
//     - 다른 항목이 잡혔는데 그 항목의 보이는 사각형 밖이면 → 투명한 누름 칸(::after/::before 확장)이 이웃을 덮음(padSteal) → 실패.
//     - 어느 항목도 아닌 요소가 맨 위이면 → 그 요소가 다른 항목(단추)을 품은 판/도구 줄이면 덮인 것(covered), 아니면 가로챔(blocked) → 실패.
//  2) 모든 항목은 눌리는 점이 하나 이상 있어야 한다(unreachable = 0).
//  3) 44px 누름 칸 규칙은 앞에 나온(다른 항목에 보이는 사각형으로 가리지 않은) 항목에만 건다(front).
export function auditOverlapOwners({ within = '' } = {}) {
  const SEL = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="link"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="option"]';
  const px = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const roots = [];
  const seen = new Set();
  const addRoot = (root) => { if (!root || seen.has(root)) return; seen.add(root); roots.push(root); for (const el of root.querySelectorAll('*')) if (el.shadowRoot) addRoot(el.shadowRoot); };
  addRoot(document);
  const describe = (node) => {
    if (!node) return '(없음)';
    if (!node.tagName) return String(node.nodeName || 'node');
    const id = node.id ? '#' + node.id : '';
    const cls = typeof node.className === 'string' && node.className.trim() ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.') : '';
    return node.tagName.toLowerCase() + id + cls;
  };
  const composedParent = (n) => (n && n.parentNode) ? n.parentNode : (n && n.host ? n.host : null);
  const composedContains = (outer, inner) => { for (let n = inner; n; n = composedParent(n)) if (n === outer) return true; return false; };
  // 뒤집힌 면(backface-visibility:hidden 인 자신·조상의 변환이 90도 넘게 돌아 뒤를 보이면)은 화면에 안 보인다 — 숨은 것으로 친다.
  const matOfT = (str) => {
    if (!str || str === 'none') return null;
    const m3 = /matrix3d(([^)]+))/.exec(str), m2 = /matrix(([^)]+))/.exec(str);
    if (m3) return m3[1].split(',').map(Number);
    if (m2) { const v = m2[1].split(',').map(Number); return [v[0], v[1], 0, 0, v[2], v[3], 0, 0, 0, 0, 1, 0, v[4], v[5], 0, 1]; }
    return null;
  };
  const mulT = (A, B) => { const R = new Array(16); for (let c = 0; c < 4; c += 1) for (let r = 0; r < 4; r += 1) { let v = 0; for (let k = 0; k < 4; k += 1) v += A[k * 4 + r] * B[c * 4 + k]; R[c * 4 + r] = v; } return R; };
  const backHidden = (el) => {
    const chain = [];
    for (let x = el; x && x.nodeType === 1; x = composedParent(x)) chain.push(x);
    let M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const cs = getComputedStyle(chain[i]);
      const t = matOfT(cs.transform); if (t) M = mulT(M, t);
      if (cs.backfaceVisibility === 'hidden' && M[10] <= 0.01) return true;
    }
    return false;
  };
  const clipOf = (el) => {
    let L = 0, T = 0, R = innerWidth, B = innerHeight, fixed = false, n = el;
    while (n && n.nodeType === 1) {
      const cs = getComputedStyle(n); if (cs.position === 'fixed') fixed = true;
      const parent = composedParent(n); if (!parent || parent.nodeType !== 1) break;
      const ps = getComputedStyle(parent);
      const clipX = ps.overflowX !== 'visible', clipY = ps.overflowY !== 'visible';
      const fixedBox = ps.transform !== 'none' || ps.filter !== 'none' || ps.perspective !== 'none' || /paint|layout|strict|content/.test(ps.contain || '') || /transform|filter|perspective/.test(ps.willChange || '');
      if ((clipX || clipY) && (!fixed || fixedBox)) {
        const pr = parent.getBoundingClientRect();
        if (clipX) { L = Math.max(L, pr.left + px(ps.borderLeftWidth)); R = Math.min(R, pr.right - px(ps.borderRightWidth)); }
        if (clipY) { T = Math.max(T, pr.top + px(ps.borderTopWidth)); B = Math.min(B, pr.bottom - px(ps.borderBottomWidth)); }
      }
      if (ps.position === 'fixed' && !clipX && !clipY) fixed = true;
      n = parent;
    }
    return { L, T, R, B };
  };
  const hitOf = (el, r) => {
    const s = getComputedStyle(el);
    const zx = el.offsetWidth ? r.width / el.offsetWidth : 1, zy = el.offsetHeight ? r.height / el.offsetHeight : 1;
    const scaled = (v, dim, z) => { const str = String(v == null ? '' : v); return str.endsWith('%') ? (dim * parseFloat(str)) / 100 : px(str) * z; };
    const bl = px(s.borderLeftWidth) * zx, bt = px(s.borderTopWidth) * zy, br = px(s.borderRightWidth) * zx, bb = px(s.borderBottomWidth) * zy;
    const pL = r.left + bl, pR = r.right - br, pT = r.top + bt, pB = r.bottom - bb;
    let L = r.left, T = r.top, R = r.right, B = r.bottom;
    for (const ps of ['::before', '::after']) {
      const cs = getComputedStyle(el, ps);
      if (!cs || cs.content === 'none' || cs.content === 'normal' || cs.display === 'none') continue;
      if (cs.position !== 'absolute' && cs.position !== 'fixed') continue;
      if (cs.pointerEvents === 'none') continue;
      if (cs.left === 'auto' && cs.right === 'auto' && cs.top === 'auto' && cs.bottom === 'auto') continue;
      const wRaw = cs.width, hRaw = cs.height;
      const w = (wRaw === 'auto' || wRaw === '') ? null : scaled(wRaw, pR - pL, zx);
      const h = (hRaw === 'auto' || hRaw === '') ? null : scaled(hRaw, pB - pT, zy);
      const lf = cs.left === 'auto' ? null : scaled(cs.left, pR - pL, zx), rt = cs.right === 'auto' ? null : scaled(cs.right, pR - pL, zx);
      const tp = cs.top === 'auto' ? null : scaled(cs.top, pB - pT, zy), bt2 = cs.bottom === 'auto' ? null : scaled(cs.bottom, pB - pT, zy);
      // 크기(width/height)가 있으면 그 값과 left/top 이 이긴다(CSS: 양쪽이 다 정해지면 left·top·width 우선) — 없을 때만 left+right / top+bottom 으로 늘린다.
      let l, rr, t, b;
      if (w !== null) { if (lf !== null) { l = pL + lf; rr = l + w; } else if (rt !== null) { rr = pR - rt; l = rr - w; } else { l = pL; rr = l + w; } }
      else { l = lf !== null ? pL + lf : pL; rr = rt !== null ? pR - rt : pR; }
      if (h !== null) { if (tp !== null) { t = pT + tp; b = t + h; } else if (bt2 !== null) { b = pB - bt2; t = b - h; } else { t = pT; b = t + h; } }
      else { t = tp !== null ? pT + tp : pT; b = bt2 !== null ? pB - bt2 : pB; }
      if (cs.transform && cs.transform !== 'none') {
        const m = /matrix\(([^)]+)\)/.exec(cs.transform);
        if (m) { const n = m[1].split(',').map(Number); const tx = (n[4] || 0) * zx, ty = (n[5] || 0) * zy; l += tx; rr += tx; t += ty; b += ty; }
      }
      if (rr > l && b > t && (rr - l) >= r.width * 0.75 && (b - t) >= r.height * 0.5) { L = Math.min(L, l); T = Math.min(T, t); R = Math.max(R, rr); B = Math.max(B, b); }
    }
    return [L, T, R - L, B - T];
  };
  const stackAt = (x, y) => {
    let st = document.elementsFromPoint(x, y).filter((e) => !e.closest('#limoBall'));      // #3213 위와 같다
    for (let guard = 0; guard < 8 && st[0] && st[0].shadowRoot; guard += 1) {
      const inner = st[0].shadowRoot.elementsFromPoint(x, y);
      if (!inner || !inner.length) break;
      st = inner;
    }
    return st;
  };
  // 항목 모으기
  let modal = null;
  for (const root of roots) for (const dlg of root.querySelectorAll('dialog')) { if (!dlg.open) continue; try { if (dlg.matches(':modal')) modal = dlg; } catch { } }
  const controls = [];
  for (const root of roots) {
    for (const el of root.querySelectorAll(SEL)) {
      if (el.id === 'limoBall') continue;      // 떠 있는 친구 자신도 세지 않는다(자리는 limo 시험이 본다)
      if (within && !el.closest(within)) continue;
      if (modal && !composedContains(modal, el)) continue;
      const type = String(el.type || '').toLowerCase();
      if ((type === 'radio' || type === 'checkbox') && el.closest('label')) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse' || Number(cs.opacity) === 0 || cs.pointerEvents === 'none') continue;
      if (backHidden(el)) continue;
      if (r.width < 1 || r.height < 1) continue;
      if (el.closest('[hidden], [inert]')) continue;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const clip = clipOf(el);
      if (cx <= clip.L || cx >= clip.R || cy <= clip.T || cy >= clip.B) continue;
      controls.push({ el, root, r, clip, rect: [r.left, r.top, r.width, r.height], name: (el.id ? '#' + el.id : '') + (clean(el.getAttribute('aria-label') || el.textContent || '').slice(0, 22)) });
    }
  }
  // 누른 자리에 맨 위로 잡힌 요소가 어느 '누를 수 있는 것'에 속하는지 — 화면 밖·가려서 목록에서 뺀 것도 주인 판정에는 넣는다.
  const interactiveEls = new Set();
  for (const root of roots) for (const el of root.querySelectorAll(SEL)) interactiveEls.add(el);
  const ownerElOf = (node) => {
    if (!node || !node.tagName) return null;
    for (let n = node; n; n = composedParent(n)) { if (n.nodeType === 1 && interactiveEls.has(n)) return n; }
    return null;
  };
  const rectOfEl = (el) => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
  const inRect = (r, x, y) => x >= r[0] - 0.5 && x <= r[0] + r[2] + 0.5 && y >= r[1] - 0.5 && y <= r[1] + r[3] + 0.5;
  const hasControlInside = (node) => { if (!node || !node.querySelectorAll) return false; if (node.querySelector(SEL)) return true; for (const el of node.querySelectorAll('*')) if (el.shadowRoot && el.shadowRoot.querySelector(SEL)) return true; return false; };
  for (const c of controls) {
    const { el, r } = c; const hit = hitOf(el, r);
    c.hit = hit; c.hitW = Math.round(hit[2] * 10) / 10; c.hitH = Math.round(hit[3] * 10) / 10;
    const cols = Math.max(3, Math.min(7, Math.round(r.width / 12))), rowz = Math.max(3, Math.min(7, Math.round(r.height / 12)));
    const insetX = Math.min(2.5, r.width / 6), insetY = Math.min(2.5, r.height / 6);
    const x0 = r.left + insetX, x1 = r.right - insetX, y0 = r.top + insetY, y1 = r.bottom - insetY;
    c.owned = 0; c.covered = 0; c.padSteal = []; c.blocked = []; c.coveredBy = new Set();
    for (let i = 0; i < cols; i += 1) for (let j = 0; j < rowz; j += 1) {
      const x = cols === 1 ? (x0 + x1) / 2 : x0 + (x1 - x0) * (i / (cols - 1));
      const y = rowz === 1 ? (y0 + y1) / 2 : y0 + (y1 - y0) * (j / (rowz - 1));
      if (x <= c.clip.L || x >= c.clip.R || y <= c.clip.T || y >= c.clip.B) continue; // 넘침 상자 밖으로 잘린 점은 보이지 않는다
      const st = stackAt(x, y);
      if (!st.length) continue;
      const top = st[0];
      const ownerEl = ownerElOf(top);
      if (ownerEl === el) { c.owned += 1; continue; }
      if (ownerEl) {
        const label = (ownerEl.id ? '#' + ownerEl.id : '') + clean(ownerEl.getAttribute('aria-label') || ownerEl.textContent || '').slice(0, 16);
        // 다른 항목의 보이는 사각형 안이면 겹쳐 그린 디자인. 사각형 밖이라도 그 요소의 *자식*이 보이게 튀어나온 것(쪽지 꼬리표 등)이면 디자인으로 덮인 것.
        // 사각형 밖에서 맨 위가 그 항목 자신(투명한 ::after/::before 누름 칸)이면 이웃을 가로챈 것(padSteal).
        const opaquePanel = (() => { for (let a2 = ownerEl; a2 && a2.nodeType === 1; a2 = composedParent(a2)) { const cs2 = getComputedStyle(a2); const bg = cs2.backgroundColor || ''; const m = /rgba?(([^)]+))/.exec(bg); const alpha = m ? (m[1].split(',').length > 3 ? Number(m[1].split(',')[3]) : 1) : 0; const painted = alpha > 0.05 || (cs2.backgroundImage && cs2.backgroundImage !== 'none'); if (!painted) continue; const pr = rectOfEl(a2); if (x >= pr[0] - 0.5 && x <= pr[0] + pr[2] + 0.5 && y >= pr[1] - 0.5 && y <= pr[1] + pr[3] + 0.5) return a2; } return null; })();
        // 다른 항목 자신의 누름 칸이 사각형 밖으로 나온 경우라도, 그 요소가 불투명한 떠 있는 판(예: 변형 고르개 판) 안에 있으면 판이 위에 그려진 것이라 디자인 겹침이다.
        if (inRect(rectOfEl(ownerEl), x, y) || top !== ownerEl || opaquePanel) { c.covered += 1; c.coveredBy.add(label); }
        else c.padSteal.push({ at: [Math.round(x), Math.round(y)], by: describe(top) + ' "' + label + '"' });
        continue;
      }
      if (top.closest && top.closest('svg')) { c.covered += 1; c.coveredBy.add('svg:' + describe(top)); continue; } // 실 같은 svg 장식은 보이게 위에 그린 것 */

      if (hasControlInside(top)) { c.covered += 1; c.coveredBy.add(describe(top) + '(판)'); continue; }
      c.blocked.push({ at: [Math.round(x), Math.round(y)], by: describe(top) });
    }
    c.front = c.covered === 0;
  }
  // 머리줄에서 양옆 단추와 맞닿아 나눈 칸(auditHitOwners 와 같은 규칙)
  const line = controls.filter((c) => c.el.closest('#homeTop')), meets = (c, gap) => line.some((o) => o !== c && Math.abs(gap(o.hit)) <= 1.25);
  const split = (c) => line.includes(c) && c.hitH >= 43.5 && meets(c, (o) => c.hit[0] - o[0] - o[2]) && meets(c, (o) => o[0] - c.hit[0] - c.hit[2]);
  const rows = controls.map((c) => ({ name: c.name, owned: c.owned, covered: c.covered, padSteal: c.padSteal.length, blocked: c.blocked.length, front: c.front, hitW: c.hitW, hitH: c.hitH, visW: Math.round(c.rect[2] * 10) / 10, visH: Math.round(c.rect[3] * 10) / 10, rect: c.rect.map((v) => Math.round(v * 10) / 10) }));
  return {
    count: controls.length,
    rows,
    padSteal: controls.filter((c) => c.padSteal.length).map((c) => ({ name: c.name, by: [...new Set(c.padSteal.map((s) => s.by))].slice(0, 3), n: c.padSteal.length })),
    blocked: controls.filter((c) => c.blocked.length).map((c) => ({ name: c.name, by: [...new Set(c.blocked.map((s) => s.by))].slice(0, 3), n: c.blocked.length })),
    unreachable: controls.filter((c) => c.owned === 0).map((c) => c.name + (c.coveredBy.size ? ' ← 가림: ' + [...c.coveredBy].slice(0, 2).join(',') : '')),
    smallFront: controls.filter((c) => c.front && (c.hitW < 43.5 || c.hitH < 43.5) && !split(c)).map((c) => c.name + ' ' + c.hitW.toFixed(1) + '×' + c.hitH.toFixed(1))
  };
}

// ---- 화면 시험 기본값: 유튜브 대역 (#3051) ----
// 실제 유튜브를 부르지 않게 해 로컬과 CI 가 같은 조건이 된다(CI 의 127.0.0.1 출처에서는 유튜브가 임베드를 거절한다).
// v5 화면 시험 기본값: 외부 유튜브(IFrame API·임베드·썸네일)를 실제로 부르지 않고 대역을 쓴다.
// 그래야 로컬과 CI 가 같은 조건이 된다 — 실제 유튜브는 127.0.0.1 같은 출처에서 임베드를 거절(onError)해 CI 에서만 재생 오류가 났다.
// 대역은 공식 IFrame API 와 같은 이름만 흉내 낸다:
//   YT.Player(events: onReady·onStateChange·onError), playVideo·pauseVideo·mute·unMute·seekTo·loadVideoById·
//   getPlayerState·getCurrentTime·getDuration·getIframe·destroy.
// 재생 오류 조건: window.__yt.fail = true | '*' | [영상 번호...] 이면 재생기가 onError({data: window.__yt.failCode || 150}) 를 보낸다.
// window.__yt.hold = true 면 준비만 되고 재생(시각 진행)은 하지 않는다.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');

function fakeYouTubeApi() {
  const reg = window.__yt = window.__yt || {};
  reg.players = reg.players || [];
  reg.loads = reg.loads || [];
  const failing = (videoId) => {
    const f = reg.fail;
    if (f === true || f === '*') return true;
    if (Array.isArray(f)) return f.indexOf(videoId) >= 0;
    return false;
  };
  class Player {
    constructor(el, opts) {
      this.opts = opts || {};
      const pv = this.opts.playerVars || {};
      this.video = this.opts.videoId || '';
      this.state = -1;
      this.offset = Number(pv.start) || 0;
      this.endAt = pv.end !== undefined && pv.end !== null ? Number(pv.end) : null;
      this.t0 = 0;
      this.destroyed = false;
      const iframe = document.createElement('iframe');
      iframe.src = 'about:blank';
      iframe.title = 'YouTube';
      iframe.dataset.video = this.video;
      // 공식 재생기처럼 준 자리의 이름(id·class)을 틀로 옮긴다 — 앱이 그 이름으로 재생기를 찾는다.
      try { if (el && el.replaceWith) { if (el.id) iframe.id = el.id; if (el.className) iframe.className = el.className; el.replaceWith(iframe); } } catch (e) {}
      this.iframe = iframe;
      reg.players.push(this);
      reg.loads.push({ video: this.video, start: this.offset, end: this.endAt });
      const failNow = failing(this.video);
      setTimeout(() => {
        if (this.destroyed) return;
        if (this.opts.events && this.opts.events.onReady) this.opts.events.onReady({ target: this });
        if (failNow) setTimeout(() => {
          if (this.destroyed) return;
          if (this.opts.events && this.opts.events.onError) this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this });
        }, 0);
      }, 0);
    }
    _set(state) {
      if (this.destroyed) return;
      this.state = state;
      if (this.opts.events && this.opts.events.onStateChange) this.opts.events.onStateChange({ data: state, target: this });
    }
    playVideo() {
      if (this.destroyed || this.state === 1) return;
      if (failing(this.video)) return;
      if (reg.hold) { this._set(2); return; }
      if (this.state === 0) this.offset = Number(this.opts.playerVars && this.opts.playerVars.start) || 0;
      this.t0 = Date.now();
      this._set(1);
    }
    pauseVideo() {
      if (this.destroyed || this.state !== 1) return;
      this.offset = this.getCurrentTime();
      this._set(2);
    }
    mute() {}
    unMute() {}
    setVolume() {}
    seekTo(sec) { this.offset = Number(sec) || 0; this.t0 = Date.now(); }
    loadVideoById(arg) {
      if (this.destroyed) return;
      const a = arg || {};
      this.video = a.videoId || this.video;
      this.offset = Number(a.startSeconds) || 0;
      this.endAt = a.endSeconds !== undefined && a.endSeconds !== null ? Number(a.endSeconds) : null;
      this.iframe.dataset.video = this.video;
      reg.loads.push({ video: this.video, start: this.offset, end: this.endAt });
      if (failing(this.video)) {
        this.state = -1;
        setTimeout(() => {
          if (this.destroyed) return;
          if (this.opts.events && this.opts.events.onError) this.opts.events.onError({ data: Number(reg.failCode) || 150, target: this });
        }, 0);
        return;
      }
      if (reg.hold) { this._set(2); return; }
      this.t0 = Date.now();
      this._set(1);
    }
    getPlaylist() {
      const list = this.opts.playerVars && this.opts.playerVars.list;
      return list ? ['pastVid0001', 'pastVid0002'] : [];
    }
    getIframe() { return this.iframe; }
    getPlayerState() { return this.state; }
    getAvailablePlaybackRates() { return window.__yt.rates || [0.5, 1, 1.5, 2]; }
    getPlaybackRate() { return this.speed || 1; }
    setPlaybackRate(v) { this.speed = v; }
    getCurrentTime() { return this.state === 1 ? this.offset + (Date.now() - this.t0) / 1000 : this.offset; }
    getDuration() { return 60; }
    destroy() { this.destroyed = true; try { this.iframe.remove(); } catch (e) {} }
  }
  window.YT = { Player };
  setTimeout(() => { try { if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady(); } catch (e) {} }, 0);
}

// 재생 오류 조건 문서: window.__yt.fail = true | '*' | [영상 번호...], window.__yt.failCode 기본 150(임베드 거절).
const FAKE_YT_SOURCE = '(' + fakeYouTubeApi.toString() + ')();';
const FAKE_YT_EMBED_HTML = '<!doctype html><title>YouTube</title>';

// 한 브라우저 문맥에 유튜브 대역을 건다. fail·code 로 재생 오류 조건을 미리 정할 수 있고, 뒤에 page.evaluate 로 window.__yt.fail 을 바꿔도 된다.
async function installYouTubeFake(context, { fail = null, code = 150 } = {}) {
  await context.addInitScript(({ fail, code }) => {
    const yt = (window.__yt = window.__yt || {});
    if (fail !== null) yt.fail = fail;
    yt.failCode = code;
  }, { fail, code });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*(youtube\.com|youtube-nocookie\.com)(\/|$)/i, (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'www.youtube.com' && url.pathname === '/iframe_api') {
      return route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: FAKE_YT_SOURCE });
    }
    return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FAKE_YT_EMBED_HTML });
  });
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*ytimg\.com(\/|$)/i, (route) => route.fulfill({ status: 200, contentType: 'image/png', body: PNG }));
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*googlevideo\.com(\/|$)/i, (route) => route.abort());
  await context.route(/^https?:\/\/([a-z0-9-]+\.)*ggpht\.com(\/|$)/i, (route) => route.abort());
}

// 브라우저를 띄우고, 문맥마다 유튜브 대역을 기본으로 건다 — 여섯 화면 시험 파일이 이 런처로 브라우저를 시작한다.
// 브라우저를 띄우는 한 줄은 시험 파일이 넘기고(openBrowser), 이 도우미에는 브라우저를 띄우는 낱말을 두지 않는다(#1925 브라우저 도우미로 잡히지 않게).
// 디자인 11판에 없어 화면에서 내린 단추(⋯ 안의 기능 · 트리 고치기 · 정리 · 재생목록 …)는 코드가 남아 있다. 그 기능의 시험은 파일 앞에서 Down.show = true 로 스위치(lt72.more)를 켜고 전의 모습에서 돈다.
export const Down = { show: false };
export async function launchV5BrowserWithYouTubeFake(openBrowser) {
  const browser = await openBrowser();
  const nativeNewContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await nativeNewContext(options);
    await installYouTubeFake(context);
    // 5.1은 OS 대신 같은 의도의 앱 설정을 사용한다. 5와 4.1의 native media는 유지한다.
    if (options?.reducedMotion === 'reduce') await context.addInitScript(() => {
      try { if (localStorage.getItem('lt72.calm') === null) localStorage.setItem('lt72.calm', '1'); } catch {}
    });
    context.on('page', (page) => {
      const emulate = page.emulateMedia.bind(page); let sequence = 0;
      page.emulateMedia = async (media) => {
        await emulate(media);
        if (!['reduce', 'no-preference'].includes(media?.reducedMotion)) return;
        const value = media.reducedMotion === 'reduce' ? '1' : '0', serial = ++sequence;
        // about:blank에서도 다음 문서가 설정을 먼저 읽도록 한다. 이후의 직접 설정 변경은 보존한다.
        const seed = ({ value, serial }) => {
          try {
            if (Number(sessionStorage.getItem('lt.test.motion.seq') || 0) >= serial) return;
            localStorage.setItem('lt72.calm', value); sessionStorage.setItem('lt.test.motion.seq', String(serial));
            globalThis.Motion?.set(value === '1');
          } catch {}
        };
        await page.addInitScript(seed, { value, serial });
        await page.evaluate(seed, { value, serial });
      };
    });
    if (Down.show) await context.addInitScript(() => { try { localStorage.setItem('lt72.more', '1'); } catch {} });
    // 13판 로고: 5.1 홈은 그날 처음 한 번 첫 인사가 화면을 덮는다. 다른 시험은 오늘 이미 본 사람으로 둔다(logo13 파일의 시험이 '0' 으로 바꿔 따로 본다).
    await context.addInitScript(() => { try { if (localStorage.getItem('lt72.hello13') === null) localStorage.setItem('lt72.hello13', new Date().toLocaleDateString('sv')); } catch {} });
    // #3063 처음 안내: 5.1 은 처음 한 번 말풍선과 시범을 저절로 보인다. 다른 시험은 모두 본 사람으로 둔다(limo · sound 파일의 시험이 '0' 으로 바꿔 따로 본다).
    await context.addInitScript(() => { try { if (localStorage.getItem('lt72.how.all') === null) localStorage.setItem('lt72.how.all', '1'); } catch {} });
    return context;
  };
  return browser;
}

// #3094 북마크 가져오기 시험이 함께 쓰는 것(놀이 파일과 짧은 파일).
// 지어낸 북마크 파일(세 브라우저 모양). folders: [[이름 길 …], 영상 번호 …]
export const bookmarkFile = (kind, folders, extra = '') => {
  const root = { chrome: ['북마크바', ' PERSONAL_TOOLBAR_FOLDER="true"'], edge: ['즐겨찾기 모음', ' PERSONAL_TOOLBAR_FOLDER="true"'], firefox: ['북마크 도구 모음', ' PERSONAL_TOOLBAR_FOLDER="true"'] }[kind];
  const link = (n) => '<DT><A HREF="https://www.youtube.com/watch?v=' + bringId(n) + '" ADD_DATE="' + (1700000000 + n * 86400) + '"' + (kind === 'firefox' ? ' LAST_MODIFIED="1700000000"' : ' ICON="data:image/png;base64,AAAA"') + '>지어낸 장면 ' + n + ' - YouTube</A>\n';
  const body = folders.map(([path, ...ns]) => path.map((p) => '<DT><H3 ADD_DATE="1700000000">' + p + '</H3>\n<DL><p>\n').join('') + ns.map(link).join('') + path.map(() => '</DL><p>\n').join('')).join('');
  const html = '<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Bookmarks</TITLE>\n<H1>Bookmarks</H1>\n<DL><p>\n<DT><H3' + root[1] + '>' + root[0] + '</H3>\n<DL><p>\n' + body + extra + '</DL><p>\n</DL><p>\n';
  return { name: 'bookmarks_' + kind + '.html', mimeType: 'text/html', buffer: Buffer.from(html, 'utf8') };
};
export const bringId = (n) => 'fakeB' + String(n).padStart(6, '0');
export const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
export const bringAudit = (p) => p.evaluate(() => {
  const box = document.getElementById('bring'), b = box.getBoundingClientRect(), bad = [];
  const seen = (e) => e.getClientRects().length > 0 && !e.closest('[hidden]');
  for (const e of box.querySelectorAll('button,input')) { if (!seen(e)) continue; const r = e.getBoundingClientRect(); if (r.width < 43.6 || r.height < 43.6) bad.push('small ' + e.className + ' ' + r.width.toFixed(0) + 'x' + r.height.toFixed(0)); }
  for (const e of box.querySelectorAll('*')) { if (!seen(e) || e.closest('svg,.brStack,.brYears')) continue; const r = e.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1) bad.push('out ' + e.tagName + '.' + e.className); }
  if (box.scrollWidth > box.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth) bad.push('overflow');
  if (/undefined|\bnull\b|NaN|\{[a-z]\}/.test(box.innerText)) bad.push('text ' + box.innerText.slice(0, 80));
  return [...new Set(bad)];
});
export async function bringPage(browser, server, { width = 1366 } = {}) {
  const dev = await device(browser, server.origin, { width });
  dev.p.on('console', (m) => { if (m.type() === 'error') dev.errors.push(m.text()); });
  await dev.go('/v51/space');
  await dev.p.waitForFunction(() => Store.nick && !document.getElementById('space').hidden);
  return dev;
}
export const giveFile = async (p, f) => { await p.locator('#spMore').click(); await p.locator('#bringGo').click(); await p.locator('#bring input[type=file]').setInputFiles(f); await p.locator('#bring :is(.brGo,.brWhy:not([hidden]))').first().waitFor(); };
export const bringText = (p) => p.evaluate(() => document.getElementById('bring').innerText);
export const serverTrees = async (server) => (await (await fetch(server.origin + '/api/workspace?features=bound-writes,delta-writes', { headers: { cookie: 'lt5test=subject-a' } })).json()).state?.trees || [];

// 태국어 글꼴이 없는 기기를 만든다: 태국어 글자마다 폭 0.8em 빈 상자를 그리는 작은 글꼴을 화면 글꼴에 얹는다(글자를 새로 그리지 않으므로 줄바꿈 규칙은 그대로다).
const NO_THAI = 'd09GMgABAAAAAAFMAAsAAAAAA3wAAAECAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGhQGYACBagpQVAE2AiQDBgsGAAQgBVcHKhuyAgCeB2Vcj7FSsTxn5NcNo/Hw/P3+W/vc8zMwBapAq1Igx+wJD4+1Dr/kKQCtjP78b40x2/HukUbj6RR3Phh5MWdROO5SCBOX9IZtDyWlyemX1wjUA0IIoSh64k2FzI1AE0Mao3GluNxOCv8A9PCEAu2/z0C77DsqZSE1DjeulNEYjRNlIFR6RMQxSCAjoxntgAySlNnVVTTk7Ybq9WS09KN0r4uvbB8IBN9M9G40+V9dFL/g52RH1JA6UgmFBIK9yB6jkVOHAI/p0qhAUi2B0njWLwC5BkmVrBC5RqhW17dJo7bZi/27u1j3MOvCvjvT9hy4c2rLtaRE8p5ubl88AgA=';
export const noThaiFont = (p, data = NO_THAI) => p.addInitScript((data) => {
  for (const family of ['Pretendard Variable', 'Pretendard']) document.fonts.add(new FontFace(family, 'url(data:font/woff2;base64,' + data + ')', { unicodeRange: 'U+E00-E7F,U+3000-30FF,U+4E00-9FFF,U+FF00-FFEF', weight: '45 920' }));
}, data);

// ---------- #3063 v51 배치: 단추가 단추를 덮는 것 · 화면 밖 단추 · 잘린 글자 0 ----------
const LAY_NOTES = Array.from({ length: 6 }, (_, i) => '오래 기억하고 싶은 아주 긴 순간의 제목 글 ' + (i + 1));
export const layTree = (p, skin = 'mind') => p.evaluate(async ({ notes, base, skin }) => (await account.save({ name: '배치 트리', skin, moments: notes.map((note, i) => ({ ...base, momentKey: 'lay-moment-' + String(i + 1).padStart(5, '0'), note, videoTitle: '영상 ' + (i + 1) })) })).key, { notes: LAY_NOTES, base: MOMENTS[0], skin });
export const layOpen = async (dev, key, lang = 'ko') => {
  await dev.go('/v51/tree?t=' + encodeURIComponent(key) + (lang ? '&lang=' + lang : ''));
  await dev.p.waitForFunction(() => typeof TreePage === 'object' && !!TreePage.tree && document.documentElement.classList.contains('up'), null, { timeout: 20000 });
};
export const laySize = async (p, width, height) => { await p.setViewportSize({ width, height }); await p.waitForTimeout(150); };
// where: 고르개, 또는 'door' 면 대문 머리줄. 가로로 미는 칸 안의 것은 세지 않는다.
export const layBad = (p, where) => p.evaluate((where) => {
  const root = where === 'door' ? document.getElementById('door').shadowRoot.getElementById('mast') : document.querySelector(where), bad = [];
  const slides = (e) => { for (let n = e.parentElement; n; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 1) return true; return false; };
  const list = [...root.querySelectorAll('button,a,input')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && !slides(e)).map((e) => ({ e, n: e.id || e.dataset.do || e.dataset.go || e.dataset.ver || e.className || e.textContent.trim(), r: e.getBoundingClientRect() }));
  // 누름 칸을 보이지 않게 넓힌 단추는 scrollWidth 에 그 칸이 들어간다 — 글이 단추 밖으로 나갔는지를 바로 잰다.
  // 다만 단추 안의 칸이 말줄임(…)으로 가린 글은 그려지지 않으므로 그 칸의 테두리까지만 센다. 글의 범위를 통째로 재면 가려진 부분까지 들어가,
  // 이름이 길어 말줄임이 된 실행만 '잘림'으로 떨어졌다. 그 밖은 전과 같다 — 말줄임 없이 가리기만 한 글, 단추 자신이 가린 글, 단추 밖으로 나온 칸은 잘림이다.
  const dots = (a) => { const s = getComputedStyle(a); return s.textOverflow === 'ellipsis' && s.overflowX !== 'visible'; };
  const outside = (r, left, right) => right > left && (left < r.left - 1 || right > r.right + 1);
  // 잘렸으면 실제로 견준 값을 돌려준다(아니면 빈 글).
  const cut = (e, r) => {
    if (getComputedStyle(e, '::after').position !== 'absolute') return e.scrollWidth > e.clientWidth + 1 ? e.scrollWidth + '>' + e.clientWidth : '';
    const whole = document.createRange(); whole.selectNodeContents(e);
    const t = whole.getBoundingClientRect();
    if (!outside(r, t.left, t.right)) return '';
    // 넘친 것으로 나왔을 때만 다시 잰다. 범위가 재는 것과 같은 것을 하나씩 더한다: 단추 바로 안의 칸은 테두리째, 글은 조각마다 —
    // 말줄임 칸 안의 글만 그 칸의 테두리까지로 줄인다.
    let left = Infinity, right = -Infinity;
    const add = (l, r2) => { if (r2 > l) { left = Math.min(left, l); right = Math.max(right, r2); } };
    for (const k of e.children) { const c = k.getBoundingClientRect(); add(c.left, c.right); }
    const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const g = document.createRange(); g.selectNodeContents(n);
      let { left: l, right: r2 } = g.getBoundingClientRect();
      for (let a = n.parentElement; a && a !== e; a = a.parentElement) if (dots(a)) { const c = a.getBoundingClientRect(); l = Math.max(l, c.left); r2 = Math.min(r2, c.right); }
      add(l, r2);
    }
    return outside(r, left, right) ? '글 ' + left.toFixed(1) + '~' + right.toFixed(1) + ' 단추 ' + r.left.toFixed(1) + '~' + r.right.toFixed(1) : '';
  };
  list.forEach((a, i) => {
    if (a.r.left < -0.5 || a.r.right > innerWidth + 0.5) bad.push('밖 ' + a.n + ' ' + a.r.left.toFixed(0) + '~' + a.r.right.toFixed(0));
    const over = where !== 'door' && a.e.tagName !== 'INPUT' && a.e.textContent.trim() && parseFloat(getComputedStyle(a.e).fontSize) > 0 ? cut(a.e, a.r) : '';
    if (over) bad.push('잘림 ' + a.n + ' ' + over);
    for (const b of list.slice(i + 1)) {
      if (a.e.id === 'seeStill' || b.e.id === 'seeStill' || a.e.contains(b.e) || b.e.contains(a.e)) continue;      // 영상 위에 뜨는 보기 단추는 뜻한 겹침
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x > 0.5 && y > 0.5) bad.push('겹침 ' + a.n + '/' + b.n + ' ' + x.toFixed(0) + '×' + y.toFixed(0));
    }
  });
  return bad;
}, where);
// 넓은 대체 글꼴: 화면이 다 선 뒤에(폭은 그대로) 글자만 넓어진다 — 글꼴이 늦게 오는 기기와 같다.
export const layWide = (p, where) => p.evaluate((where) => {
  const s = Object.assign(document.createElement('style'), { id: 'layWide' }), id = where === 'door' ? '#mast' : '#homeTop';
  s.textContent = id + ',' + id + ' *{font-family:monospace !important;letter-spacing:.2em}';
  (where === 'door' ? document.getElementById('door').shadowRoot : document.head).append(s);
}, where);
// 북마크로 트리 하나가 다 담기면 그 트리로 바로 간다(11판). 그 뒤 나의 공간으로 돌아와 다음 단계를 잇는다.
export const bringToSpace = async (p) => { await p.waitForURL(/\/tree\?t=/, { timeout: 30000 }); await p.goto(new URL('/v51/space', p.url()).href); await p.waitForFunction(() => Store.nick && !document.getElementById('space').hidden); };
