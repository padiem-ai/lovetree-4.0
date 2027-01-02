import { createPrivateMediaStore, createMediaHandler, startMediaTrashCleanup } from './private-media.js';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createPool, createWorkspaceRepo } from './db/postgres.js';
import { SERVER_DB_QUERY_TIMEOUT_MS } from './request-timeouts.js';
import { createShareRepo } from './db/shares-postgres.js';
import { createShareVisitsRepo } from './db/share-visits-postgres.js';
import { createShareVisitsService } from './share-visits-service.js';
import { createShareShowPendingRepo } from './db/share-show-pending-postgres.js';
import { createStageIndexRepo } from './db/stage-index-postgres.js';
import { createTreeVisibilityRepo } from './db/tree-visibility-postgres.js';
import { createTreeDiscoverRepo } from './db/tree-discover-postgres.js';
import { createCommunityRepo } from './db/community-postgres.js';
import { createDiscoverListing } from './db/discover-postgres.js';
import { createDiscoverProjectionRepo } from './db/discover-projection-postgres.js';
import { createFollowRepo } from './db/follows-postgres.js';
import { createPeopleProfileRepo } from './db/people-profiles-postgres.js';
import { createV5PlaysRepo } from './db/v5-plays-postgres.js';
import { createV5PlayService, createV5PlayHandler, projectSharePlay } from './v5-play-service.js';
import { createV5PeopleRepo } from './db/v5-people-postgres.js';
import { createV5PeopleService, createV5PeopleHandler } from './v5-people-service.js';
import { createV5TreeExtrasRepo } from './db/v5-tree-extras-postgres.js';
import { openWorkspaceRepo } from './memo-heads.js';
import { createOpenTrees } from './public-trees.js';
import { createCrowd, keepRoomForOwners } from './crowd.js';
import { createV5TreeExtrasService, createV5TreeExtrasHandler } from './v5-tree-extras-service.js';
import { createV5PlayCountsRepo } from './db/v5-play-counts-postgres.js';
import { createV5RoomsRepo } from './db/v5-rooms-postgres.js';
import { createV5TapsRepo } from './db/v5-taps-postgres.js';
import { createV5DiscoveriesRepo } from './db/v5-discoveries-postgres.js';
import { createV5DiscoveryService, createV5DiscoveryHandler } from './v5-discovery-service.js';
import { createV5CupsRepo } from './db/v5-cups-postgres.js';
import { createV5CupService, createV5CupHandler } from './v5-cup-service.js';
import { createV5StoryBooksRepo } from './db/v5-story-books-postgres.js';
import { createV5StoryBookService, createV5StoryBookHandler } from './v5-story-book-service.js';
import { createV5ConsentsRepo } from './db/v5-consents-postgres.js';
import { createV5ConsentService, createV5ConsentHandler } from './v5-consent-service.js';
import { createV5CharacterService, createV5CharacterHandler } from './v5-character-service.js';
import { createV5CoverService,createV5CoverHandler } from './v5-cover-service.js';
import { createV5CoversRepo } from './db/v5-covers-postgres.js';
import { createV5KeepService, createV5KeepHandler } from './v5-keep-service.js';
import { createV5KeepsRepo } from './db/v5-keeps-postgres.js';
import { createChannelRepo } from './db/channel-postgres.js';
import { createYouTubeReader } from './channel-feed.js';
import { createChannelService, createChannelHandler } from './channel-service.js';
import { createV5KinRepo } from './db/v5-kin-postgres.js';
import { createV5KinService } from './v5-kin-service.js';
import { createAgreementsRepo } from './db/agreements-postgres.js';
import { agreementSettingsFromEnv, createAgreementService, createAgreementHandler } from './agreement-service.js';
import { createV5ShareStateRepo } from './db/v5-share-state-postgres.js';
import {
  createV5PlayCountService, createV5PlayCountHandler, createV5RoomService, createV5RoomHandler
} from './v5-play-social-service.js';
import { createV5TapsService, createV5TapsHandler } from './v5-taps-service.js';
import { createV5ShareStateService, createV5ShareStateHandler } from './v5-share-state-service.js';
import { hasRealCustomersFromEnv } from './db/ranking-policy-sql.js';
import { createStageVoteRepo } from './db/stage-votes-postgres.js';
import { createSameMomentRepo } from './db/same-moment-postgres.js';
import { createAdminRoleRepo } from './db/admin-roles-postgres.js';
import { createAdminRoleService } from './admin-roles.js';
import { createAdminStatsService } from './admin-stats.js';
import { createAdminUsageService } from './admin-usage.js';
import { createUsageDailyRepo } from './db/usage-daily-postgres.js';
import { createUsageCounter } from './usage-daily.js';
import { createStatsRepo } from './db/stats-postgres.js';
import { resolveListen } from './listen-config.js';
import { retiredLogin } from './retired-login.js';
import { createApiHandler, createNodeHandler } from './http.js';
import { createWorkspaceService, readStoredDocument } from './workspace-service.js';
import { createWorkspaceAfterCommit } from './workspace-after-commit.js';
import { createShareService, createShareHandler } from './share-service.js';
import { createShareFlowRepo } from './db/share-flow-postgres.js';
import { createShareFlowService, createShareFlowHandler } from './share-flow-service.js';
import { createMemberGate, createPostReporter } from './v5-member-post.js';
import { createV5MemberGateRepo } from './db/v5-member-gate-postgres.js';
import { createV5ShowSaysRepo } from './db/v5-show-says-postgres.js';
import { createV5ShowSayService, createV5ShowSayHandler } from './v5-show-say-service.js';
import { createV5PicksRepo } from './db/v5-picks-postgres.js';
import { createV5PicksService, createV5PicksHandler } from './v5-picks-service.js';
import { createV5ShowAsksRepo } from './db/v5-show-asks-postgres.js';
import { createV5ShowAskService, createV5ShowAskHandler } from './v5-show-ask-service.js';
import { createV5FanSeatsRepo } from './db/v5-fan-seats-postgres.js';
import { createV5FanSeatService, createV5FanSeatHandler } from './v5-fan-seat-service.js';
import { createV5StopsRepo } from './db/v5-stops-postgres.js';
import { createV5StopsService, createV5StopsHandler } from './v5-stops-service.js';
import { createV5EditsRepo } from './db/v5-edits-postgres.js';
import { createV5EditService, createV5EditHandler } from './v5-edit-service.js';
import { createV5DancesRepo } from './db/v5-dances-postgres.js';
import { createV5DanceService, createV5DanceHandler } from './v5-dance-service.js';
import { createCommunityService, createCommunityHandler } from './community-service.js';
import { createMomentCommunityService, createMomentCommunityHandler } from './moment-community-service.js';
import { createMomentCommunityRepo } from './db/moment-community-postgres.js';
import { createMyNewsService, createMyNewsHandler } from './my-news-service.js';
import { createMyNewsRepo } from './db/my-news-postgres.js';
import { createMyActsRepo } from './db/my-acts-postgres.js';
import { createMyActsService, createMyActsHandler } from './my-acts-service.js';
import { createFeedbackRepo } from './db/feedback-postgres.js';
import { createFeedbackOutboxRepo } from './db/feedback-outbox-postgres.js';
import { createFeedbackOutboxDispatcher } from './feedback-outbox-dispatcher.js';
import { createAdminCustomersRepo } from './db/admin-customers-postgres.js';
import { createAdminCustomersService, createAdminCustomersHandler } from './admin-customers.js';
import { createAdminTierHandler, createAdminTierService } from './admin-tier.js';
import { createMemberTierRepo } from './db/member-tiers-postgres.js';
import { createUnlimitedResolver } from './member-tier.js';
import { padiemTierReaderFromEnv } from './padiem-tier-read.js';
import { createFeedbackService, createFeedbackHandler } from './feedback-service.js';
import { createOpsNotifier } from './ops-notify.js';
import { createYoutubeOembedClient, createYoutubeOembedHandler } from './youtube-oembed.js';
import { createYoutubePlaylistHandler } from './youtube-playlist.js';
import { createYoutubeDataClient } from './youtube-data.js';
import { createSceneCandidatesHandler } from './youtube-scene-candidates.js';
import { createYoutubeSearchHandler } from './youtube-search.js';
import { createYoutubePlaylistExportHandler } from './youtube-playlist-export.js';
import { createTiktokOembedHandler } from './tiktok-oembed.js';
import { createVimeoOembedHandler } from './vimeo-oembed.js';
import { createScoutDraftHandler } from './scout-draft.js';
import { createVideoAutoTagsRepo, loadSiteTagRows } from './db/video-auto-tags-postgres.js';
import { createVideoAutoTagsReadHandler } from './video-auto-tags-read.js';
import { createSocialAccess } from './social-access.js';
import { createAiAssistHandler } from './ai-assist.js';
import { createAssistJsonHandler } from './ai-assist-json.js';
import { createMoreVideosHandler } from './ai-assist-more-videos.js';
import { createTextTranslationHandler, createTextTranslationService } from './text-translation.js';
import { createTranslationRepo } from './db/translations-postgres.js';
import { createAiReactionSettingsReader } from './ai-reaction-settings.js';
import { createAutoModerator, readAiModerationSettings } from './ai-auto-moderation.js';
import { createSharedAccessAuth } from './padiem-access-auth.mjs';
import { createAccountRepo } from './db/account-postgres.js';
import { createHandleRepo } from './db/handles-postgres.js';
import { createHandleService, HANDLE_CHANGE_DAYS_NOW } from './handles.js';
import { createAccountDeleteRpcRepo } from './db/account-delete-rpc-postgres.js';
import { createAccountService } from './account-service.js';
import { createAccountEmailStore } from './account-email-store.js';
import { createAccountSeenRepo } from './db/account-seen-postgres.js';
import { createAccountSeenAuth, createAccountEmailMonitor } from './account-seen.js';
import { handlerForPath } from './route-handler.mjs';
import { verifyProxyProof, logProxyProofStartup, createProxyProofMismatchLogger, OPS_INGEST_PATH } from './proxy-proof.js';
import { withLocalHealthz } from './healthz.js';
import { createDeletedAccountGuard } from './account-guard.js';
import { createTrustedAccountDeleteHandler, createSharedAccountDeletionWorkflow } from './shared-account-deletion.js';
import { createVerifier } from './padiem-access-verify.mjs';
import { createRateLimiter } from './rate-limit.js';
import { createRateLimitRepo } from './db/rate-limit-postgres.js';
import { createNoticeRepo } from './db/notice-postgres.js';
import { createNoticeService, createNoticeHandler } from './notice-service.js';
import { createPersonaKeyRepo } from './db/persona-keys-postgres.js';
import { createPersonaKeyService, createPersonaKeyHandler, createPersonaSessionAuth, withPersonaGuard } from './persona-key.js';

const {
  LOVETREE_DATABASE_URL = '',
  LOVETREE_PRODUCT_ID = '',
  LOVETREE_MAX_BODY_BYTES = '',
  LOVETREE_PROXY_SECRET = '',
  LOVETREE_PROXY_ENFORCE = '',
  LOVETREE_ACCOUNT_DELETE_RPC_SECRET = '',
  LOVETREE_IDENTITY_RPC_URL = '',
  LOVETREE_IDENTITY_RPC_SECRET = '',
 LOVETREE_FEEDBACK_OUTBOX_URL = '',
 LOVETREE_FEEDBACK_OUTBOX_SECRET = '',
 LOVETREE_FEEDBACK_OUTBOX_SEND_NAME = '',
 // #2880: 옛 B14 길(LT_AI_DRAFT_*·LT_AI_ASSIST_*·LT_AI_TRANSLATE_*)과 일반 창구 스위치(LT_*_GENERIC_ENABLED)는 걷어 냈다.
 LT_SCOUT_DRAFT_GENERIC_URL = '',
 LT_SCOUT_DRAFT_GENERIC_KEY = '',
 LT_AI_ASSIST_ENABLED = '',
 LT_ASSIST_FIND_ENABLED = '',
 LT_ASSIST_REVIEW_ENABLED = '',
 LT_ASSIST_SCREEN_CONTEXT_ENABLED = '',
 LT_ASSIST_JSON_GENERIC_URL = '',
 LT_ASSIST_JSON_GENERIC_KEY = '',
 LT_ASSIST_JSON_GENERIC_REASONING_EFFORT = '',
 LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS = '',
 LT_ASSIST_TOOL_EXECUTION_ENABLED = '',
 LT_TRANSLATE_GENERIC_URL = '',
 LT_TRANSLATE_GENERIC_KEY = '',
 PADIEM_TIER_READ_KEY = '',
 PADIEM_TIER_READ_URL = '',
  PORT = ''
} = process.env;

if (!LOVETREE_PRODUCT_ID) throw new Error('LOVETREE_PRODUCT_ID가 필요합니다. 인증 권위의 제품 ID와 같은 값을 씁니다.');
if (!LOVETREE_DATABASE_URL) throw new Error('LOVETREE_DATABASE_URL가 필요합니다. 없는 상태에서는 저장을 시작하지 않습니다.');

// #7944(대표 결정 11-24): 옛 로그인 경로(lovetree-auth-caller·lovetree-authority-caller)를 걷어 냈다.
// 로그인·세션은 공용 로그인(auth.padiem.net)과 Pages 콜백(functions/_lib/shared-auth.mjs)만 쓴다.
// 공용 접근 쿠키가 없는 요청은 옛 경로로 넘기지 않는다. 그 자리는 AI 고객 페르소나 키 세션(#2010)만 받고,
// 키 세션 쿠키도 없으면 예전처럼 로그인 필요로 닫는다(createPersonaSessionAuth).
const maxBodyBytes = Number(LOVETREE_MAX_BODY_BYTES || 0) || undefined;
const pool = await createPool(LOVETREE_DATABASE_URL, {
  // 느린 SQL도 서버 요청 기한을 넘어 계속 남지 않게 한다.
  query_timeout: SERVER_DB_QUERY_TIMEOUT_MS,
  statement_timeout: SERVER_DB_QUERY_TIMEOUT_MS
});
// #3135: 공개 읽기가 연결을 모두 차지하지 못하게 내 기록과 쓰기의 자리를 남긴다.
keepRoomForOwners(pool);
const admit = createCrowd();
// 2026-11-30 공개 아이디(핸들) — 공유·커뮤니티 서비스가 공개 응답에 owner.handle 로 쓴다.
const handleRepo = createHandleRepo(pool);
const handleService = createHandleService({ repo: handleRepo, productId: LOVETREE_PRODUCT_ID, changeDays: HANDLE_CHANGE_DAYS_NOW });
const repo = createWorkspaceRepo(pool);
// #3192: 메모의 첫머리가 옮겨 간 한마디·제목을 비운 읽기 저장소. 남에게 가거나 도우미에 넘기는 길은 모두 이것으로 읽는다.
// 주인이 자기 기록을 읽고 저장하는 길과 이야기책(주인이 메모를 하나씩 고른다)만 repo 를 그대로 쓴다.
const v5TreeExtrasRepo = createV5TreeExtrasRepo(pool);
const v5ShareStateRepo = createV5ShareStateRepo(pool);
const openRepo = openWorkspaceRepo(repo, v5TreeExtrasRepo);
// #3135: 공개로 나가는 트리 한 벌. 기록이나 메모가 바뀐 사람만 다시 읽고, 볼 수 있는지는 쓰는 쪽이 매번 확인한다.
const openTrees = createOpenTrees({ workspaceRepo: openRepo, productId: LOVETREE_PRODUCT_ID });
const rateLimitStore = createRateLimitRepo(pool, { productId: LOVETREE_PRODUCT_ID });
const rateLimiter = createRateLimiter({ store: rateLimitStore, secret: LOVETREE_PROXY_SECRET });
// #1813 새 트리는 나만 보기: 공유 행과 공개 행이 있어야 트리가 보인다. 저장 성공 뒤 같은 훅에서 공유 행의 순간 수만 맞춘다(자동 공유 행은 만들지 않는다).
// moment_count 를 동기화하고, 둘러보기 SQL 은 moment_count>=최소 순간 수(DISCOVER_MIN_MOMENTS)로 거른다.
// 비공개는 누구나 무료로 바꿀 수 있다 — 본인 트리만 바꿀 수 있다(#830).
const shareRepo = createShareRepo(pool);
const stageIndex = createStageIndexRepo(pool);
const visibilityRepo = createTreeVisibilityRepo(pool);
// 둘러보기 소개 표시(2026-11-16 대표 결정 — 기본 꺼짐, 고객이 켠다. 무료). 켠 트리만 행이 쌓인다.
const discoverRepo = createTreeDiscoverRepo(pool);
// #67 제품 역할. 표가 아직 없거나 저장이 망가진 자리에서는 역할 없음으로 닫힌다(fail-closed).
const rankingPolicy = { hasRealCustomers: hasRealCustomersFromEnv(process.env) };
const discoverListing = createDiscoverListing(pool, rankingPolicy);
const discoverProjection = createDiscoverProjectionRepo(pool, { onCommitted: discoverListing.invalidateCounts });
const admin = createAdminRoleService({ store: createAdminRoleRepo(pool, { stageIndex, discoverProjection }), productId: LOVETREE_PRODUCT_ID });
// #2528: 무제한 판정(관리자·AI 고객·베타 표시)은 member-tier.js 의 isUnlimited 한 곳이다. 한도를 세는 서비스는 모두 이 읽기 도구를 받는다.
// #2592: 등급의 원본은 PADIEM이다. 키가 없거나 미리보기 환경이면 아예 부르지 않고 러브트리 기록을 쓴다(끄는 법은 키 빼기).
const memberTierRepo = createMemberTierRepo(pool);
const padiemTierReader = padiemTierReaderFromEnv(process.env);
const unlimited = createUnlimitedResolver({ admin, tierRepo: memberTierRepo, padiemTierReader, productId: LOVETREE_PRODUCT_ID });
// #655 2차 운영센터 전체 숫자. 집계는 저장소 안에서 한 번에 끝내고(전체 행을 읽어 오지 않는다)
// 서비스는 숫자만 다듬는다. 이 자리는 운영센터 화면만 부르며 권한은 storageHandler 가 판정한다.
// #2407: YouTube 하루 사용량은 youtubeDataClient(아래 선언)의 메모리 집계만 읽으며,
// 인스턴스는 새로 만들지 않는다. 생성이 섦으므로 adminStats 선언은 클라이언트 선언 뒤에 둔다.
const communityRepo = createMyActsRepo(createMyNewsRepo(createMomentCommunityRepo(createCommunityRepo(pool, { ...rankingPolicy, discoverProjection }), pool), pool), pool);
// #2249: AI 반응 받기 설정 읽기(만료 포함) 한 벌 — 트리·순간·담기 서비스가 나눠 쓰고, 저장하면 한 번에 비운다.
const aiReactionSettings = createAiReactionSettingsReader({ communityRepo, productId: LOVETREE_PRODUCT_ID });
const followRepo = createFollowRepo(pool);
const peopleProfileRepo = createPeopleProfileRepo(pool);
const shareShowPending = createShareShowPendingRepo(pool);
const visitCounts = createShareVisitsService({ repo: createShareVisitsRepo(pool), shareRepo, visibilityRepo, communityRepo, productId: LOVETREE_PRODUCT_ID, secret: LOVETREE_PROXY_SECRET });
void visitCounts.prune().catch(() => {});
const visitRetentionTimer = setInterval(() => { void visitCounts.prune().catch(() => {}); }, 15 * 60 * 1000);
visitRetentionTimer.unref?.();
void rateLimitStore.prune().catch(() => {});
void shareRepo.prunePreviews().catch(() => {});
const requestLimitRetentionTimer = setInterval(() => {
  void rateLimitStore.prune().catch(() => {});
  void shareRepo.prunePreviews().catch(() => {});
  // #2884 ①단계: 안 심은 놀이 기록(30일 지난 것)도 같은 주기로 정리한다.
  void v5PlayService.prune().catch(() => {});
  // #3000 묶음 E: 7일 넘게 만료된 2인 방도 같은 주기로 정리한다.
  void v5RoomService.prune().catch(() => {});
}, 15 * 60 * 1000);
requestLimitRetentionTimer.unref?.();
// #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록(5 전용 표 lovetree_v5_plays). 안 심은 판 30일 정리·계정당 100개는 서비스가 맡는다.
const v5PlaysRepo = createV5PlaysRepo(pool);
const v5PlayService = createV5PlayService({ repo: v5PlaysRepo, extrasRepo: v5TreeExtrasRepo, shareRepo, workspaceRepo: repo, communityRepo, handleRepo, admin, productId: LOVETREE_PRODUCT_ID });
void v5PlayService.prune().catch(() => {});
// #3000 묶음 D: 5 전용 사람 모으기·빠졌다 표(lovetree_v5_collects·lovetree_v5_falls). 쓰기는 주인만, 읽기는 공개 규칙으로 거른다.
const v5PeopleRepo = createV5PeopleRepo(pool);
const v5PeopleService = createV5PeopleService({
  repo: v5PeopleRepo, followRepo, communityRepo, handleRepo, admin, productId: LOVETREE_PRODUCT_ID
});
// #3000 묶음 C: 5 전용 트리 값 표(lovetree_v5_tree_extras). 읽기는 4.x 공개 규칙, 쓰기는 주인만.
const v5TreeExtrasService = createV5TreeExtrasService({
  repo: v5TreeExtrasRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, shareStateRepo: v5ShareStateRepo, productId: LOVETREE_PRODUCT_ID, openTrees,
  onMemoHeads: async ({ subjectId, treeId }) => {
    try { await discoverProjection.refreshSubject({ productId: LOVETREE_PRODUCT_ID, subjectId, treeId }); }
    catch { console.warn('[lovetree-discover] 공개 트리 요약 갱신 실패'); }
  }
});
// #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태(5 전용 표 세 개).
const v5PlayCountsRepo = createV5PlayCountsRepo(pool);
const v5PlayCountService = createV5PlayCountService({ repo: v5PlayCountsRepo, playRepo: v5PlaysRepo, admin, productId: LOVETREE_PRODUCT_ID });
const v5RoomsRepo = createV5RoomsRepo(pool);
const v5RoomService = createV5RoomService({ repo: v5RoomsRepo, communityRepo, productId: LOVETREE_PRODUCT_ID });
void v5RoomService.prune().catch(() => {});
// #3213 80-3: 세계 첫눈 반한 초(표 lovetree_v5_taps) — 손님도 보내고, 서버가 센 세계 최다 초만 돌려준다.
const v5TapsRepo = createV5TapsRepo(pool);
const v5TapsService = createV5TapsService({ repo: v5TapsRepo, productId: LOVETREE_PRODUCT_ID });
const v5ShareStateService = createV5ShareStateService({
  repo: v5ShareStateRepo, workspaceRepo: repo, shareRepo, visibilityRepo, communityRepo, extrasRepo: v5TreeExtrasRepo, productId: LOVETREE_PRODUCT_ID
});
// #3021: 5 전용 발견 게시물·반응(표 lovetree_v5_discoveries·lovetree_v5_discovery_reactions). 쓰기는 올린 사람만, 읽기는 4.x 공개 규칙.
// 5번(세계 첫눈): 대상 나라·반했어 시점·반응한 사람 나라 공개 동의(표 lovetree_v5_country_consents).
const v5ConsentsRepo = createV5ConsentsRepo(pool);
const v5DiscoveriesRepo = createV5DiscoveriesRepo(pool);
const v5DiscoveryService = createV5DiscoveryService({
  repo: v5DiscoveriesRepo, workspaceRepo: openRepo, communityRepo, handleRepo, admin, consentRepo: v5ConsentsRepo, productId: LOVETREE_PRODUCT_ID
});
// #3021 6번(취향 월드컵 작품): 5 전용 표(lovetree_v5_cups·lovetree_v5_cup_plays). 쓰기는 만든 사람만, 읽기는 4.x 공개 규칙.
const v5CupsRepo = createV5CupsRepo(pool);
// #3045 4): 링크 후보 이름을 비우면 기존 YouTube oEmbed 클라이언트로 영상 제목을 채운다(모듈 뒤에서 만들어지는 클라이언트를 늦게 부른다).
const v5CupService = createV5CupService({
  repo: v5CupsRepo, workspaceRepo: openRepo, communityRepo, handleRepo, admin, productId: LOVETREE_PRODUCT_ID,
  oembed: { metadata: (...args) => youtubeOembedClient.metadata(...args) }
});
// #2039: 이야기책과 커뮤니티 신고, 의견에 같은 운영 알림 송신기를 쓴다.
const opsNotify = createOpsNotifier();
// #3063: 이야기책 사본. 보낸 때의 책만 보관한다. 화면은 나중에 잇는다.
const v5StoryBooksRepo = createV5StoryBooksRepo(pool);
const v5StoryBookService = createV5StoryBookService({
  repo: v5StoryBooksRepo, workspaceRepo: repo, extrasRepo: v5TreeExtrasRepo, communityRepo, productId: LOVETREE_PRODUCT_ID, admin, opsNotify
});
// #3021 5·7번: 계정별 동의(나라 공개·닮은 러비 매칭 참여와 고른 트리).
const v5ConsentService = createV5ConsentService({
  repo: v5ConsentsRepo, workspaceRepo: repo, visibilityRepo, productId: LOVETREE_PRODUCT_ID
});
// #3213: 회원이 고른 캐릭터. 공개 아이디 줄의 칸 하나를 쓴다.
const v5CharacterService = createV5CharacterService({ handleRepo, handleService, communityRepo, productId: LOVETREE_PRODUCT_ID });
// #3213: 체험 기록(다가가기 · 이해하기 · 따라 하기)을 계정에 둔다.
const v5CoverService=createV5CoverService({repo:createV5CoversRepo(pool),workspaceRepo:repo,extrasRepo:v5TreeExtrasRepo,communityRepo,productId:LOVETREE_PRODUCT_ID});
const v5KeepService = createV5KeepService({ repo: createV5KeepsRepo(pool), productId: LOVETREE_PRODUCT_ID });
// #3213: 닮은 러비 찾기. 새 표 없이 참여 동의와 공개 순간 색인을 읽는다.
const v5KinService = createV5KinService({
  repo: createV5KinRepo(pool), consentsRepo: v5ConsentsRepo, communityRepo, handleRepo, admin, productId: LOVETREE_PRODUCT_ID
});
// #3182: 약관 동의 기록. 처음 값은 꺼짐이고, 스위치와 지금 두 판이 모두 있어야 켜진다.
const agreementSettings = agreementSettingsFromEnv(process.env);
if (agreementSettings.misconfigured) console.warn('[lovetree-agreement] 약관 판이나 처리방침 판이 없어 동의 묻기를 켜지 않았어요.');
const agreementService = createAgreementService({ repo: createAgreementsRepo(pool), productId: LOVETREE_PRODUCT_ID, ...agreementSettings });
const videoAutoTagsRepo = createVideoAutoTagsRepo(pool);
// #2407 2단계: 날짜별 사용량 합계만 쌓는다(개인 단위 기록 없음). 세기 실패는 화면·기능에 영향을 주지 않는다.
const usageDailyRepo = createUsageDailyRepo(pool);
const usageCounter = createUsageCounter({
  repo: usageDailyRepo,
  productId: LOVETREE_PRODUCT_ID,
  onFlushError: () => { console.warn('[lovetree-usage] 사용량 내보내기 실패'); }
});
// #2407 3단계: 호출 지점은 개수 이름만 넘긴다. 세기 실패는 원래 기능을 막지 않는다.
const recordUsage = (metric, count = 1) => { try { usageCounter.record(metric, count); } catch { /* 무시 */ } };
// #3376: 회원이 모두에게 보이는 짧은 글. 신고 처리와 자동 검사가 이 저장소들을 함께 쓴다.
const v5ShowSaysRepo = createV5ShowSaysRepo(pool);
const v5FanSeatsRepo = createV5FanSeatsRepo(pool);
const v5EditsRepo = createV5EditsRepo(pool), v5DancesRepo = createV5DancesRepo(pool);
const postStores = { say: v5ShowSaysRepo, seat: v5FanSeatsRepo, edit: v5EditsRepo, dance: v5DancesRepo };
const aiModerationSettings = readAiModerationSettings(process.env);
const autoModeration = createAutoModerator({
  postStores,
  communityRepo,
  shareRepo,
  workspaceRepo: openRepo,
  visibilityRepo,
  stageIndex,
  discoverProjection,
  productId: LOVETREE_PRODUCT_ID,
  enabled: aiModerationSettings.enabled,
  autoHide: aiModerationSettings.autoHide,
  genericUrl: aiModerationSettings.genericUrl,
  genericKey: aiModerationSettings.genericKey,
  userHashSecret: LOVETREE_PROXY_SECRET,
  timeoutMs: aiModerationSettings.timeoutMs,
  dailyLimit: aiModerationSettings.dailyLimit,
  onUsage: recordUsage
});
const v5MemberGate = createMemberGate({ communityRepo, handleRepo, admin, visibleRepo: createV5MemberGateRepo(pool), productId: LOVETREE_PRODUCT_ID });
const v5PostReport = createPostReporter({ communityRepo, admin, opsNotify, autoModeration, productId: LOVETREE_PRODUCT_ID });
const v5ShowSayService = createV5ShowSayService({ repo: v5ShowSaysRepo, gate: v5MemberGate, report: v5PostReport, autoModeration, productId: LOVETREE_PRODUCT_ID });
const shareService = createShareService({
  openTrees,
  shareStateRepo: v5ShareStateRepo,
  visitCounts,
  aiReactionSettings,
  shareRepo,
  communityRepo,
  stageIndex,
  workspaceRepo: openRepo,
  visibilityRepo,
  discoverRepo,
  discoverProjection,
  pendingShowSync: shareShowPending,
  productId: LOVETREE_PRODUCT_ID,
  admin,
  handleRepo,
  followRepo,
  rateLimiter,
  videoAutoTagsRepo,
  autoModeration,
  onVisibilityPublic: () => usageCounter.record('visibility_public'),
  // #2990: 서재의 '둘러보기에 보임' 표시는 둘러보기 목록(communityService.discover)과 같은 판정으로만 그린다.
  exploreListed: input => communityService.discoverListed(input),
  // #3034 3): 공유 주소로 여는 트리에 붙은 놀이 결과 — 놀이 공개 범위가 public·link 일 때만 싣는다.
  playForShare: async (subjectId, treeId) => {
    try {
      const rows = await v5PlaysRepo.list({ productId: LOVETREE_PRODUCT_ID, subjectId, treeId, limit: 1 });
      return projectSharePlay(rows[0]);
    } catch { return null; }
  }
});
// #2441: 사용자 글 AI 번역 — 스위치 기본 꺼짐(꺼져 있으면 503 translate_off). 공개 글만, 요청에 글쓴이 정보를 넣지 않는다.
// 새 표(lovetree_text_*)는 대표 승인 뒤 운영 DB에 반영된다 — 그 전에는 켜지 않는다.
const translationRepo = createTranslationRepo(pool);
const translationService = createTextTranslationService({
  repo: translationRepo,
  shareRepo,
  communityRepo,
  workspaceRepo: openRepo,
  visibilityRepo,
  productId: LOVETREE_PRODUCT_ID,
  admin,
  rateLimiter,
  unlimited,
  // user_hash 는 도우미 창구와 같은 HMAC(비밀값은 프록시 비밀) 방식이다 — 글쓴이가 아니라 번역을 요청한 사람의 요약값이다.
  // #2880: 번역 창구는 일반 창구 하나뿐이다(LT_TRANSLATE_GENERIC_* — 옛 LT_AI_TRANSLATE_* 길과 스위치는 걷어 냈다).
  gateway: {
    userHashSecret: LOVETREE_PROXY_SECRET, 
    genericUrl: LT_TRANSLATE_GENERIC_URL, genericKey: LT_TRANSLATE_GENERIC_KEY
  }
});
// #2975: 저장 응답 전에는 공유 숨김(필요하면 무대 색인 숨김)만 하고 나머지 정리는 응답 뒤 계정별 차례 줄로 미룬다.
const workspaceAfterCommit = createWorkspaceAfterCommit({ translationService, v5PlayService, v5TreeExtrasService, shareService });
const service = createWorkspaceService({
  repo,
  productId: LOVETREE_PRODUCT_ID,
  onCommit: workspaceAfterCommit.onCommit,
  onAccess: workspaceAfterCommit.onAccess,
  onTrashGone: workspaceAfterCommit.onTrashGone,
  rateLimiter,
  treeExtras: v5TreeExtrasRepo,
  // #2407 2단계: 새로 담긴 순간 수만 센다(수정·삭제는 세지 않는다).
  onMomentsAdded: (count) => usageCounter.record('moment_add', count)
});
// #2010: AI 고객 페르소나 키. 키 세션은 일반 회원과 같은 인증 사슬을 지나고, 막는 셋(비밀번호 바꾸기·탈퇴·결제)은
// withPersonaGuard 한 곳에서 닫는다 — 탈퇴 전용 인증(accountDeleteAuthenticate)도 같은 함수라 함께 막힌다.
const personaKeys = createPersonaKeyService({ repo: createPersonaKeyRepo(pool), admin, productId: LOVETREE_PRODUCT_ID });
const authenticate = withPersonaGuard(createSharedAccessAuth({ enabled: true, legacy: createPersonaSessionAuth({ service: personaKeys, productId: LOVETREE_PRODUCT_ID }) }));
// 계정 탈퇴 (2026-11-03). 파일 저장소는 미디어 경로와 같은 인스턴스를 쓴다 — 삭제가 같은 폴더를 정리한다.
const mediaStore = process.env.LOVETREE_MEDIA_DIR ? createPrivateMediaStore({ directory: process.env.LOVETREE_MEDIA_DIR }) : null;
const accountRepo = createAccountRepo(pool, { discoverProjection });
const accountSeenRepo = createAccountSeenRepo(pool);
// #2351 3단계: 재가입 막기 이메일 해시는 서버 비밀값 HMAC(대표 결정 12-10) — AI 상담 user_hash와 같은 LOVETREE_PROXY_SECRET을 쓴다.
// 비밀값이 비어 있으면 옛 SHA-256으로 남는다 — 조용히 약해지지 않게 시작할 때 한 줄 알린다(값은 적지 않는다).
if (!LOVETREE_PROXY_SECRET) console.warn('[lovetree-sanction-email] LOVETREE_PROXY_SECRET 없음 — 재가입 막기 해시가 옛 SHA-256으로 남아요.');
const accountService = createAccountService({ repo: accountRepo, productId: LOVETREE_PRODUCT_ID, admin, mediaStore, emailHashSecret: LOVETREE_PROXY_SECRET, tierFor: (args) => translationRepo.tierFor(args), unlimited, agreement: agreementSettings.enabled });
const accountDeleteRpcRepo = createAccountDeleteRpcRepo(pool);
const accountDeletionWorkflow = createSharedAccountDeletionWorkflow({
  productId: LOVETREE_PRODUCT_ID,
  identityRpcUrl: LOVETREE_IDENTITY_RPC_URL,
  identityRpcSecret: LOVETREE_IDENTITY_RPC_SECRET,
  accountDeleteRpcSecret: LOVETREE_ACCOUNT_DELETE_RPC_SECRET
});
const trustedAccountDelete = createTrustedAccountDeleteHandler({
  account: accountService,
  productId: LOVETREE_PRODUCT_ID,
  secret: LOVETREE_ACCOUNT_DELETE_RPC_SECRET,
  claimServiceRequest: (entry) => accountDeleteRpcRepo.claimServiceRequest(entry)
});
const trustedAccountEmail = createAccountEmailStore({
  repo: accountRepo,
  productId: LOVETREE_PRODUCT_ID,
  verify: createVerifier({ audience: LOVETREE_PRODUCT_ID }),
  emailHashSecret: LOVETREE_PROXY_SECRET,
  // 2026-11-30: 첫 로그인 때 공개 아이디가 없으면 랜덤으로 만든다(실패해도 로그인은 그대로).
  onAccountSeen: ({ subjectId }) => handleService.ensureHandle(subjectId)
});
void accountDeleteRpcRepo.pruneExpiredAccountDeletionAudits().catch(() => {});
const accountDeletionRetentionTimer = setInterval(() => {
  void accountDeleteRpcRepo.pruneExpiredAccountDeletionAudits().catch(() => {});
}, 24 * 60 * 60 * 1000);
accountDeletionRetentionTimer.unref?.();
// 탈퇴한 계정의 옛 자격 증명은 계정 탈퇴 외 모든 API 경계에서 거부한다.
const guardedAuthenticate = createAccountSeenAuth({
  authenticate: createDeletedAccountGuard({ authenticate, account: accountService, productId: LOVETREE_PRODUCT_ID, sanctions: communityRepo }),
  repo: accountSeenRepo, productId: LOVETREE_PRODUCT_ID,
  onError: () => console.warn('[lovetree-account-seen] 계정 관측 시각을 남기지 못했어요.'),
  onUsage: recordUsage
});
const publicOrigins = [process.env.LOVETREE_PUBLIC_ORIGIN, ...(process.env.LOVETREE_ADDITIONAL_PUBLIC_ORIGINS || '').split(',')]
  .map((origin) => String(origin || '').trim()).filter(Boolean);
const proxyProofTrusted = request => verifyProxyProof(request, { secret: LOVETREE_PROXY_SECRET, enforce: true }).reason === 'valid';
// #3135: 횟수 제한에 쓰는 IP 는 메모리에만 잠깐 둔다. 계정 번호는 키로 쓰지 않는다.
const shareFlowHandler = createShareFlowHandler({
  authenticate: guardedAuthenticate,
  service: createShareFlowService({
    repo: createShareFlowRepo(pool),
    shareRepo,
    communityRepo,
    visibilityRepo,
    workspaceRepo: openRepo,
    admin,
    firstSeenAtFor: (input) => accountSeenRepo.firstSeenAt(input),
    productId: LOVETREE_PRODUCT_ID
  }),
  productId: LOVETREE_PRODUCT_ID,
  clientIpTrusted: proxyProofTrusted,
  admin,
  answerFirst: true
});
const storageHandler = createApiHandler({
  authenticate: guardedAuthenticate,
  accountDeleteAuthenticate: authenticate,
  accountDeleteWorkflow: accountDeletionWorkflow,
  service,
  productId: LOVETREE_PRODUCT_ID,
  maxBodyBytes,
  admin,
  account: accountService,
  handleService,
  allowedOrigins: publicOrigins,
  proxyProofTrusted,
  getAdminStats: () => adminStats,
  getAdminUsage: () => adminUsage,
  // #2407 2단계: 화면 열기 세기.
  usageCounter,
  rateLimiter
});
const personaKeyHandler = createPersonaKeyHandler({
  authenticate: guardedAuthenticate,
  service: personaKeys,
  admin,
  productId: LOVETREE_PRODUCT_ID,
  clientIpTrusted: proxyProofTrusted
});
const shareHandler = createShareHandler({
  visitProxyTrusted: proxyProofTrusted,
  proxyProofTrusted,
 authenticate: guardedAuthenticate,
 service: shareService,
 workspace: service,
 productId: LOVETREE_PRODUCT_ID
});
// #1098 2·3단계 — 순간 단위 ♡·댓글과 내 소식. 반응·댓글·신고 저장소에 순간 메서드·내 소식 메서드를 덧붙인 한 벌을
// 세 서비스가 같이 쓰고, 내 소식 경로는 새 핸들러가, 순간 경로는 moment 핸들러가, 나머지 커뮤니티 경로는 기존
// 핸들러가 그대로 맡는다(fallback — 분기는 각 핸들러 안에서).
const checkAccountEmail = createAccountEmailMonitor({ repo: accountSeenRepo, productId: LOVETREE_PRODUCT_ID, notifier: opsNotify });
// #1316: 장면 후보(팬 장면)도 둘러보기와 같은 공개 판정을 쓰도록 커뮤니티 서비스 한 벌을 이름으로 둔다.
const communityService = createCommunityService({
  openTrees,
  rateLimiter, communityRepo, aiReactionSettings, discoverListing, stageVoteRepo: createStageVoteRepo(pool, rankingPolicy),
  sameMomentRepo: createSameMomentRepo(pool),
  shareRepo, workspaceRepo: openRepo, visibilityRepo, stageIndex,
  productId: LOVETREE_PRODUCT_ID, admin, accountService, handleRepo, followRepo, profileRepo: peopleProfileRepo, opsNotify, autoModeration, videoAutoTagsRepo, unlimited, coverService:v5CoverService, storyBooksRepo: v5StoryBooksRepo, shareStateRepo: v5ShareStateRepo, postStores,
  hasRealCustomers: rankingPolicy.hasRealCustomers,
  // 방문 모드(#1443 2단계) — 기존 공개 방문 읽기를 재사용하되 이 서비스의 주인 공개·차단 규칙을 먼저 적용.
  readVisit: input => shareService.readVisit(input.shareId, input.visitor),
  // 가입일(첫 로그인 시각) — 담기 투표의 7일 게이트(#824 대표 결정)가 쓴다.
  signupAtFor: ({productId: p, subjectId: s}) => accountRepo.createdAtFor({productId: p, subjectId: s})
});
const momentCommunityService = createMomentCommunityService({
 rateLimiter, communityRepo, aiReactionSettings, handleRepo, openTrees,
 shareRepo, workspaceRepo: openRepo, visibilityRepo,
 productId: LOVETREE_PRODUCT_ID, admin, opsNotify, autoModeration
});
// 내 메뉴의 마음 · 댓글과 팔로우한 러비의 새 트리(#3213) → 내 소식 → 순간 → 트리 차례로 받는다.
const communityHandler = createMyActsHandler({
 authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, rateLimiter,
 service: createMyActsService({ communityRepo, viewableTrees: momentCommunityService.viewableTrees, handleRepo, productId: LOVETREE_PRODUCT_ID }),
 fallback: request => myNewsHandler(request)
});
const channelRepo = createChannelRepo(pool);
const channelService = createChannelService({ repo: channelRepo, reader: createYouTubeReader(), productId: LOVETREE_PRODUCT_ID });
const channelHandler = createChannelHandler({
  authenticate: guardedAuthenticate, service: channelService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const myNewsHandler = createMyNewsHandler({
 authenticate: guardedAuthenticate,
 service: createMyNewsService({communityRepo, workspaceRepo:openRepo, productId: LOVETREE_PRODUCT_ID, shareRepo, handleRepo}),
 productId: LOVETREE_PRODUCT_ID,
 fallback: createMomentCommunityHandler({
  authenticate: guardedAuthenticate,
  service: momentCommunityService,
  productId: LOVETREE_PRODUCT_ID,
  rateLimiter, clientIpTrusted: proxyProofTrusted,
  fallback: createCommunityHandler({
   rateLimiter, clientIpTrusted: proxyProofTrusted, onUsage: recordUsage,
   authenticate: guardedAuthenticate,
   service: communityService,
   productId: LOVETREE_PRODUCT_ID
  })
 })
});
// #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 — 로그인한 본인 것만 읽고 쓴다(/api/v5/plays 하나).
const v5PlayHandler = createV5PlayHandler({
  authenticate: guardedAuthenticate, service: v5PlayService, productId: LOVETREE_PRODUCT_ID, rateLimiter
});
const v5PeopleHandler = createV5PeopleHandler({
  authenticate: guardedAuthenticate, service: v5PeopleService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5TreeExtrasHandler = createV5TreeExtrasHandler({
  authenticate: guardedAuthenticate, service: v5TreeExtrasService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5PlayCountHandler = createV5PlayCountHandler({
  authenticate: guardedAuthenticate, service: v5PlayCountService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5RoomHandler = createV5RoomHandler({
  authenticate: guardedAuthenticate, service: v5RoomService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5TapsHandler = createV5TapsHandler({
  service: v5TapsService, productId: LOVETREE_PRODUCT_ID, rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5ShareStateHandler = createV5ShareStateHandler({
  authenticate: guardedAuthenticate, service: v5ShareStateService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5DiscoveryHandler = createV5DiscoveryHandler({
  authenticate: guardedAuthenticate, service: v5DiscoveryService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5CupHandler = createV5CupHandler({
  authenticate: guardedAuthenticate, service: v5CupService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5StoryBookHandler = createV5StoryBookHandler({
  authenticate: guardedAuthenticate, service: v5StoryBookService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5ShowSayHandler = createV5ShowSayHandler({
  authenticate: guardedAuthenticate, service: v5ShowSayService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
// #3376 작은 것들. 멈춘 초는 새 표 없이 공개 순간 색인을 읽는다.
const v5SmallOptions = { authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted };
const v5PicksHandler = createV5PicksHandler({ ...v5SmallOptions, service: createV5PicksService({ repo: createV5PicksRepo(pool), gate: v5MemberGate, productId: LOVETREE_PRODUCT_ID }) });
const v5ShowAskHandler = createV5ShowAskHandler({ ...v5SmallOptions, service: createV5ShowAskService({ repo: createV5ShowAsksRepo(pool), handleRepo, admin, productId: LOVETREE_PRODUCT_ID }) });
const v5FanSeatHandler = createV5FanSeatHandler({ ...v5SmallOptions, service: createV5FanSeatService({ repo: v5FanSeatsRepo, gate: v5MemberGate, report: v5PostReport, handleRepo, admin, productId: LOVETREE_PRODUCT_ID }) });
// 내 편집과 방송국, 내 춤.
const v5EditHandler = createV5EditHandler({ ...v5SmallOptions, service: createV5EditService({ repo: v5EditsRepo, gate: v5MemberGate, report: v5PostReport, autoModeration, productId: LOVETREE_PRODUCT_ID }) });
const v5DanceHandler = createV5DanceHandler({ ...v5SmallOptions, service: createV5DanceService({ repo: v5DancesRepo, gate: v5MemberGate, report: v5PostReport, autoModeration, productId: LOVETREE_PRODUCT_ID }) });
const v5StopsHandler = createV5StopsHandler({ ...v5SmallOptions, service: createV5StopsService({ repo: createV5StopsRepo(pool), communityRepo, productId: LOVETREE_PRODUCT_ID }) });
const v5ConsentHandler = createV5ConsentHandler({
  authenticate: guardedAuthenticate, service: v5ConsentService, kinService: v5KinService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5CharacterHandler = createV5CharacterHandler({
  authenticate: guardedAuthenticate, service: v5CharacterService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const v5CoverHandler=createV5CoverHandler({authenticate:guardedAuthenticate,service:v5CoverService,productId:LOVETREE_PRODUCT_ID,rateLimiter,allowedOrigins:publicOrigins,clientIpTrusted:proxyProofTrusted});
const v5KeepHandler = createV5KeepHandler({
  authenticate: guardedAuthenticate, service: v5KeepService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
const agreementHandler = createAgreementHandler({
  authenticate: guardedAuthenticate, service: agreementService, productId: LOVETREE_PRODUCT_ID,
  rateLimiter, allowedOrigins: publicOrigins, clientIpTrusted: proxyProofTrusted
});
// 고객 의견 창구 (#540). 로그인·로그아웃 모두 받는다 — 그래서 인증 경계는 guardedAuthenticate를 그대로 쓰되,
// 핸들러가 401을 '로그아웃'으로 받아들인다.
const feedbackRepo = createFeedbackRepo(pool);
const adminCustomersRepoForNames = createAdminCustomersRepo(pool);
const feedbackOutbox = createFeedbackOutboxRepo(pool);
const feedbackOutboxDispatcher = createFeedbackOutboxDispatcher({
  outbox: feedbackOutbox,
  receiverUrl: LOVETREE_FEEDBACK_OUTBOX_URL,
  secret: LOVETREE_FEEDBACK_OUTBOX_SECRET,
  // #1917 47번: 다섯 번 실패해 포기한 줄은 서버 로그에 남긴다(값은 이미 한 줄·가림 처리된 글자).
  log: (entry) => console.error('[lovetree-outbox]', entry)
});
const feedbackHandler = createFeedbackHandler({
 authenticate: guardedAuthenticate,
 service: createFeedbackService({
  feedbackRepo, handleRepo, productId: LOVETREE_PRODUCT_ID, admin, opsNotify, outbox: feedbackOutbox, proxyProofTrusted,
  // 받는 운영센터가 보낸 사람 닉네임 항목을 받을 수 있게 된 뒤에만 켠다(받는 쪽은 모르는 항목을 거절한다).
  nameOf: LOVETREE_FEEDBACK_OUTBOX_SEND_NAME === '1'
   ? (subjectId) => adminCustomersRepoForNames.displayNameOf({ productId: LOVETREE_PRODUCT_ID, subjectId })
   : null
 }),
 productId: LOVETREE_PRODUCT_ID
});
// 운영센터 고객 정보(261116 대표 결정) — 읽기만 한다. 자세히 판을 열 때 열람 기록을 남기고,
// 올린 사진은 관리자 인증으로만 내려받는다(mediaStore 를 같이 쓴다).
const adminCustomersHandler = createAdminCustomersHandler({
 authenticate: guardedAuthenticate,
 service: createAdminCustomersService({
  repo: createAdminCustomersRepo(pool),
  feedbackRepo,
  productId: LOVETREE_PRODUCT_ID,
  admin,
  mediaStore,
  communityRepo,
  withdrawalRepo: accountRepo,
  tierRepo: memberTierRepo,
  unlimited
 }),
 productId: LOVETREE_PRODUCT_ID
});
// #2528: 운영센터 '등급 정하기' — 관리자만 정하며, 기록은 등급 이력 표에 남는다(새 표 없음).
const adminTierHandler = createAdminTierHandler({
 authenticate: guardedAuthenticate,
 service: createAdminTierService({ repo: memberTierRepo, customersRepo: createAdminCustomersRepo(pool), productId: LOVETREE_PRODUCT_ID, admin }),
 productId: LOVETREE_PRODUCT_ID
});
const noticeRepo = createNoticeRepo(pool);
const noticeService = createNoticeService({
  repo: noticeRepo,
  productId: LOVETREE_PRODUCT_ID,
  admin,
  createdAtFor: ({ productId: p, subjectId: s }) => accountRepo.createdAtFor({ productId: p, subjectId: s }),
  handleSourceFor: async ({ productId: p, subjectId: s }) => (await handleRepo.get({ productId: p, subjectId: s }))?.source || null
});
const noticeHandler = createNoticeHandler({ authenticate: guardedAuthenticate, service: noticeService, productId: LOVETREE_PRODUCT_ID, admin, rateLimiter });
const youtubeOembedClient = createYoutubeOembedClient();
// 보안 점검 2026-12-18: 링크 미리보기(oEmbed)도 로그인 사용자 계정 기준 분당 한도를 둔다.
const youtubeOembedHandler = createYoutubeOembedHandler({ authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, client: youtubeOembedClient, rateLimiter });
// 유튜브 데이터 클라이언트는 하나만 만든다 — 핸들러마다 새로 만들면 하루 상한이 갈라져 구글 한도를 넘을 수 있다.
const youtubeDataClient = createYoutubeDataClient({ onUsage: recordUsage });
// #822 1단계: 재생목록 미리보기. 장면 후보·자동 태그 핸들러도 이 인스턴스를 받는다.
const youtubePlaylistHandler = createYoutubePlaylistHandler({ authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, client: youtubeDataClient, onUsage: recordUsage, rateLimiter });
// #655 2차·#2407: 운영센터 전체 숫자. YouTube 사용량은 위 클라이언트의 usage()·quota()만 읽는다.
const adminStats = createAdminStatsService({ repo: createStatsRepo(pool), productId: LOVETREE_PRODUCT_ID, youtubeClient: youtubeDataClient });
// #2407 1단계: 사용량 엔드포인트는 같은 집계 저장소와 공용 클라이언트, 자동 검토 예약 카운터만 읽는다.
// #2407 2단계: 날짜별 사용량 표도 함께 읽는다(없으면 days 구간은 빈 배열로 둔다).
const adminUsage = createAdminUsageService({ repo: createStatsRepo(pool), productId: LOVETREE_PRODUCT_ID, youtubeClient: youtubeDataClient, communityRepo, aiModerationLimit: aiModerationSettings.dailyLimit, usageRepo: usageDailyRepo });
// #1316: 장면 후보 — 챕터는 같은 공용 인스턴스(캐시·하루 상한)로, 팬 장면은 커뮤니티 공개 판정으로 만든다.
// AI 명예회원 순간은 기본으로 세지 않는다. LT_SCENE_PICKS_INCLUDE_AI=1은 시험·확인용으로만 켠다.
const youtubeSceneCandidatesHandler = createSceneCandidatesHandler({
  authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, client: youtubeDataClient, limiter: rateLimiter, unlimited,
  fanScenes: (input) => communityService.sceneFanPicks(input),
  includeAi: process.env.LT_SCENE_PICKS_INCLUDE_AI === '1'
});
// #2566: 쉬운 추가 앱 안 검색 — 공용 클라이언트(search.list 100단위) 하나를 받고, 회원 하루 횟수는 등급 표로 센다.
const youtubeSearchHandler = createYoutubeSearchHandler({
  authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, client: youtubeDataClient, limiter: rateLimiter, unlimited,
  recordUsage
});
// #2251 3단계 B: 내 트리를 유튜브 재생목록으로 보내기 — 스위치·OAuth 클라이언트 환경값이 모두 있을 때만 켜진다(기본 꺼짐).
const youtubePlaylistExportHandler = createYoutubePlaylistExportHandler({
  authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, config: process.env, recordUsage
});
const tiktokOembedHandler = createTiktokOembedHandler({ authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, rateLimiter });
const vimeoOembedHandler = createVimeoOembedHandler({ authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, rateLimiter });
// #2335: 스카우트 초안 — 주소·키가 없으면 unavailable로 둔다(값은 환경값으로만 읽는다).
// #823: 후보가 부족하면 사이트 전체 가수·노래 태그 이름만 후보로 더한다(회원 정보 없음).
// #2880: 옛 LT_AI_DRAFT_* 길과 스위치는 걷어 냈다 — 일반 창구(LT_SCOUT_DRAFT_GENERIC_*) 하나뿐이다.
const scoutDraftHandler = createScoutDraftHandler({ authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID, client: youtubeDataClient, siteTagsProvider: () => loadSiteTagRows(pool), onUsage: recordUsage, genericUrl: LT_SCOUT_DRAFT_GENERIC_URL, genericKey: LT_SCOUT_DRAFT_GENERIC_KEY, userHashSecret: LOVETREE_PROXY_SECRET, rateLimiter });
// #2369: 영상별 자동 태그 읽기 — 로그인 필요, 끝난 행만 돌려준다.
const videoAutoTagsReadHandler = createVideoAutoTagsReadHandler({
  authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID,
  repo: videoAutoTagsRepo, rateLimiter, clientIpTrusted: proxyProofTrusted
});
// #2380: AI 상담 — 스위치 기본 꺼짐. 트리 요약은 서버가 본인 문서에서 만든다(브라우저가 보낸 요약은 받지 않는다).
const readAssistPublicTree = createSocialAccess({ shareRepo, communityRepo, visibilityRepo, workspaceRepo: openRepo, productId: LOVETREE_PRODUCT_ID }).publicTreeForAssist;
const aiAssistHandler = createAiAssistHandler({
  authenticate: guardedAuthenticate,
  productId: LOVETREE_PRODUCT_ID,
  enabled: LT_AI_ASSIST_ENABLED === '1',
  findEnabled: LT_ASSIST_FIND_ENABLED === '1',
  reviewEnabled: LT_ASSIST_REVIEW_ENABLED === '1',
  screenContextEnabled: LT_ASSIST_SCREEN_CONTEXT_ENABLED === '1',
  toolExecutionEnabled: LT_ASSIST_TOOL_EXECUTION_ENABLED === '1',
  readPublicTree: readAssistPublicTree,
  loadTrees: async ({ productId, subjectId }) => (await openRepo.load({ productId, subjectId }))?.doc?.trees ?? [],
  userHashSecret: LOVETREE_PROXY_SECRET,
  onUsage: recordUsage,
  rateLimiter,
  unlimited,
  // #2880: 대화(ask)는 일반 창구 스트리밍 하나뿐이다(옛 LT_AI_ASSIST_* 길·스위치 걷어 냄). 주소·키는 도우미 JSON 일반 창구와 같은 환경값을 쓴다.
  askGenericUrl: LT_ASSIST_JSON_GENERIC_URL,
  askGenericKey: LT_ASSIST_JSON_GENERIC_KEY,
  askGenericReasoningEffort: LT_ASSIST_JSON_GENERIC_REASONING_EFFORT,
  askGenericFirstContentMs: LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS
});
// #2501: AI 도우미 2단계(트리 정리·소개글) — 같은 창구·같은 스위치의 JSON 모드. 제안만 만들고 저장하지 않는다. 순간 목록은 서버가 본인 문서에서 고른다.
const aiAssistJsonHandler = createAssistJsonHandler({
  readMapTree: LT_ASSIST_SCREEN_CONTEXT_ENABLED === '1' && LT_ASSIST_TOOL_EXECUTION_ENABLED === '1'
    ? readAssistPublicTree : null,
  unlimited,
  authenticate: guardedAuthenticate,
  productId: LOVETREE_PRODUCT_ID,
  // #2502: 말로 찾기는 별도 스위치(LT_ASSIST_FIND_ENABLED)가 '1'일 때만 연다(기본 꺼짐). oEmbed 확인은 공용 클라이언트 하나로.
  findEnabled: LT_ASSIST_FIND_ENABLED === '1',
  // #2521 2단계 A: 분류 점검은 별도 스위치(LT_ASSIST_REVIEW_ENABLED)가 '1'일 때만 연다(기본 꺼짐). Chat 모드가 준비되기 전에는 켜지 않는다.
  reviewEnabled: LT_ASSIST_REVIEW_ENABLED === '1',
  // #2709: 네 JSON 모드를 일반 창구(POST /v1/tasks/generic)로 보낸다(#2880: 옛 B14 길·스위치 걷어 냄).
  // reasoning_effort·first_content_ms 는 러브트리가 정해 보낸다(기본 low·10초, 환경값으로 바꾼다).
  genericUrl: LT_ASSIST_JSON_GENERIC_URL,
  genericKey: LT_ASSIST_JSON_GENERIC_KEY,
  genericReasoningEffort: LT_ASSIST_JSON_GENERIC_REASONING_EFFORT,
  genericFirstContentMs: LT_ASSIST_JSON_GENERIC_FIRST_CONTENT_MS,
  // #2903: 말로 찾기에 일반 검색(YouTube Data)을 함께 쓴다 — 공용 클라이언트 하나를 그대로 받는다.
  youtubeClient: youtubeDataClient,
  oembedClient: youtubeOembedClient,
  loadTrees: async ({ productId, subjectId }) => (await openRepo.load({ productId, subjectId }))?.doc?.trees ?? [],
  userHashSecret: LOVETREE_PROXY_SECRET,
  rateLimiter,
  onUsage: (metric) => { try { usageCounter.record(metric); } catch { /* 무시 */ } }
});
// #2521 2단계 B: 추가할 만한 영상 찾기 — AI 창구를 부르지 않고 커뮤니티 서비스의 공개 자료 규칙으로만 고른다.
// 로그인과 도우미 판과 같은 공용 카운터(분당 키·호출당 1회)만 지킨다. 말로 찾기 스위치는 카드 안내 표시용으로만 넘긴다.
const moreVideosHandler = createMoreVideosHandler({
  authenticate: guardedAuthenticate,
  productId: LOVETREE_PRODUCT_ID,
  service: communityService,
  rateLimiter,
  findEnabled: LT_ASSIST_FIND_ENABLED === '1',
  onUsage: (metric) => { try { usageCounter.record(metric); } catch { /* 무시 */ } }
});
const textTranslationHandler = createTextTranslationHandler({
  authenticate: guardedAuthenticate,
  productId: LOVETREE_PRODUCT_ID,
  service: translationService,
  onUsage: recordUsage
});
// 오래된 번역·지난 날 횟수 줄 정리 — 표가 아직 없으면 조용히 건너뛴다.
void translationService.prune().catch(() => {});
const translationRetentionTimer = setInterval(() => { void translationService.prune().catch(() => {}); }, 60 * 60 * 1000);
translationRetentionTimer.unref?.();
const mediaHandler = createMediaHandler({
 authenticate: guardedAuthenticate, productId: LOVETREE_PRODUCT_ID,
 store: mediaStore,
 // #2022: 기본 꺼짐. 운영 설정을 건드리지 않아도 새 업로드는 막힌다.
 uploadsEnabled: process.env.LOVETREE_UPLOADS_ENABLED === '1',
 unlimited,
 publicOrigin: process.env.LOVETREE_PUBLIC_ORIGIN,
 additionalPublicOrigins: (process.env.LOVETREE_ADDITIONAL_PUBLIC_ORIGINS || '').split(',').map(x=>x.trim()).filter(Boolean)
});

// 분기는 route-handler.mjs 한 곳에 둔다 — 프록시 허용 경로 표와 같은 함수로 검사한다(#1047).
const handlers = {
  trusted: (request) => request.path === '/internal/account/delete' ? trustedAccountDelete(request) : trustedAccountEmail(request),
  auth: () => retiredLogin(),
  personaKey: (request) => personaKeyHandler(request),
  media: (request) => mediaHandler(request),
  // #2407 2단계: 성공한 요청만 세고, 세는 실패는 응답 흐름에 영향을 주지 않는다.
  share: async (request) => {
    const result = await shareHandler(request);
    try { if (request?.method === 'POST' && request?.path === '/api/shares' && result?.status === 201) usageCounter.record('share_create'); } catch { /* 무시 */ }
    return result;
  },
  shareFlow: (request) => shareFlowHandler(request),
  // #2407 3단계: 검색 세기는 커뮤니티 핸들러의 onUsage 한곳에서 맡는다(래퍼 중복 계측 없음).
  community: (request) => communityHandler(request),
  v5Play: (request) => v5PlayHandler(request),
  v5People: (request) => v5PeopleHandler(request),
  v5Extras: (request) => v5TreeExtrasHandler(request),
  v5Count: (request) => v5PlayCountHandler(request),
  v5Room: (request) => v5RoomHandler(request),
  v5Taps: (request) => v5TapsHandler(request),
  v5ShareState: (request) => v5ShareStateHandler(request),
  v5Discovery: (request) => v5DiscoveryHandler(request),
  v5Cup: (request) => v5CupHandler(request),
  v5Story: (request) => v5StoryBookHandler(request),
  v5Say: (request) => v5ShowSayHandler(request),
  v5Picks: (request) => v5PicksHandler(request),
  v5Ask: (request) => v5ShowAskHandler(request),
  v5Seat: (request) => v5FanSeatHandler(request),
  v5Stops: (request) => v5StopsHandler(request),
  v5Edit: (request) => v5EditHandler(request),
  v5Dance: (request) => v5DanceHandler(request),
  v5Consent: (request) => v5ConsentHandler(request),
  v5Character: (request) => v5CharacterHandler(request),
  v5Cover:request=>v5CoverHandler(request),
  v5Keep: (request) => v5KeepHandler(request),
  v5Channel: (request) => channelHandler(request),
  agreement: (request) => agreementHandler(request),
  feedback: (request) => feedbackHandler(request),
  adminCustomers: (request) => adminCustomersHandler(request),
  adminTier: (request) => adminTierHandler(request),
  notice: (request) => noticeHandler(request),
  youtube: (request) => request?.path === '/api/youtube/playlist' ? youtubePlaylistHandler(request) : request?.path === '/api/youtube/scene-candidates' ? youtubeSceneCandidatesHandler(request) : request?.path === '/api/youtube/search' ? youtubeSearchHandler(request) : youtubeOembedHandler(request),
  tiktok: (request) => tiktokOembedHandler(request),
  vimeo: (request) => vimeoOembedHandler(request),
  // #2251 3단계 B: 재생목록 보내기 — 상태 읽기·허락 시작·코드 교환·보내기·취소.
  youtubePlaylistExport: (request) => youtubePlaylistExportHandler(request),
  scout: (request) => scoutDraftHandler(request),
  videoAutoTags: (request) => videoAutoTagsReadHandler(request),
  // #2407 3단계: 도우미 세기는 ai-assist 핸들러의 onUsage 한곳에서 맡는다(래퍼 중복 계측 없음).
  assist: (request) => aiAssistHandler(request),
  // #2501: 트리 정리·소개글 제안(JSON 모드).
  assistJson: (request) => aiAssistJsonHandler(request),
  moreVideos: (request) => moreVideosHandler(request),
  translate: (request) => textTranslationHandler(request),
  storage: (request) => storageHandler(request)
};
const proxyProofLog = entry => console.warn('[lovetree-proxy-proof]', JSON.stringify(entry));
const recordProxyProofMismatch = createProxyProofMismatchLogger({ log: proxyProofLog });
logProxyProofStartup({ secret: LOVETREE_PROXY_SECRET, enforce: LOVETREE_PROXY_ENFORCE === '1', log: proxyProofLog });

const proxyProtectedRequestHandler = async (request) => {
  const proof = verifyProxyProof(request, {
    secret: LOVETREE_PROXY_SECRET,
    enforce: LOVETREE_PROXY_ENFORCE === '1'
  });
  if (proof.reason === 'mismatch') recordProxyProofMismatch(request, LOVETREE_PROXY_SECRET);
  if (!proof.ok && request.path === OPS_INGEST_PATH) return {status:proof.reason==='unavailable'?503:401,body:{error:{code:'proxy_proof_required',message:'운영센터 요청을 확인할 수 없어요.'}}};
  if (!proof.ok) return { status: 403, body: { error: { code: 'proxy_proof_required', message: '요청 출처를 확인할 수 없어요.' } } };
  return admit(request, handlers[handlerForPath(request.path)]);
};
const requestHandler = withLocalHealthz(proxyProtectedRequestHandler, { query: statement => pool.query(statement) });

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { host, port } = resolveListen({ env: process.env });
  const nodeHandler = createNodeHandler(requestHandler, {
    maxBodyBytes,
    // #1190: 응답을 돌려준 뒤 남은 보낼 줄을 처리한다(새 데몬 없이 기존 요청 흐름 사용).
    afterResponse: () => feedbackOutboxDispatcher.drain()
  });
  const server = createServer(nodeHandler);
  const stopMediaTrashCleanup = mediaStore ? startMediaTrashCleanup(mediaStore) : null;
  let stopping = false;
  const checkMail = () => {
    void checkAccountEmail().catch(() => console.warn('[lovetree-account-seen] 메일 연결 감시를 하지 못했어요.'));
  };
  const accountEmailTimer = opsNotify.enabled ? setInterval(checkMail, 60 * 60 * 1000) : null;
  accountEmailTimer?.unref?.();
  async function stop() {
    if (stopping) return;
    stopping = true;
    clearInterval(visitRetentionTimer);
    clearInterval(requestLimitRetentionTimer);
    clearInterval(translationRetentionTimer);
    clearInterval(accountEmailTimer);
    const closed = new Promise(resolve => server.close(resolve));
    // 회원의 것을 먼저 마치고, 더 들어올 것이 없을 때 남은 방문과 공유 흐름을 마저 센다.
    await workspaceAfterCommit.waitForIdle();
    await closed;
    await workspaceAfterCommit.waitForIdle();
    await Promise.all([nodeHandler.closeAfterResponse(), shareFlowHandler.waitForIdle()]);
    await stopMediaTrashCleanup?.();
    await pool.end();
  }
  server.listen(port, host, () => {
    const onStop = () => { void stop().catch(error => { console.error('[lovetree-storage] 종료 정리 실패', error); process.exitCode = 1; }); };
    process.once('SIGTERM', onStop);
    process.once('SIGINT', onStop);
    // 서버를 다시 띄울 때도 남은 줄을 한 번 확인한다.
    void feedbackOutboxDispatcher.drain();
    if (opsNotify.enabled) checkMail();
    void communityService.warmUp().catch(() => console.warn('[lovetree-community] 공개 트리를 미리 읽지 못했어요. 처음 물을 때 읽어요.'));
    console.log(`lovetree storage api ${host}:${port}`);
  });
}
