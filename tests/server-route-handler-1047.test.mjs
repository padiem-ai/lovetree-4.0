// #1047: 프록시가 넘기는 모든 경로가 서버 진입 분기에서 실제 핸들러를 갖는지 표로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALLOWED_PATHS } from '../functions/_lib/proxy.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { retiredLogin } from '../server/retired-login.js';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryTreeDiscoverRepo } from '../server/testing/memory-tree-discover-repo.js';
import { createCommunityService, createCommunityHandler } from '../server/community-service.js';
import { ApiError } from '../server/errors.js';

const EXPECTED = new Map([
  ['/api/account', 'storage'], ['/api/subject', 'storage'], ['/api/account/handle', 'storage'], ['/api/account/delete', 'storage'], ['/api/account/restore', 'storage'], ['/api/media', 'media'],
  ['/api/media/trash', 'media'],
  ['/api/workspace', 'storage'], ['/api/shares', 'share'], ['/api/shares/preview', 'share'],
  ['/api/community/shares', 'community'], ['/api/community/stats', 'community'], ['/api/community/regions', 'community'],
  ['/api/community/shares', 'community'], ['/api/community/stats', 'community'], ['/api/community/moment-stats', 'community'],
  // #3063: 공개 순위도 커뮤니티 핸들러가 받는다.
  ['/api/community/ranks', 'community'], ['/api/community/person-fans', 'community'],
  // #2824 A: 둘러보기 사람 목록도 커뮤니티 핸들러가 받는다.
  ['/api/community/people', 'community'],
  ['/api/community/me/favorites', 'community'], ['/api/community/me/follows', 'community'], ['/api/community/me/acts', 'community'], ['/api/community/me/acts/liked', 'community'], ['/api/community/me/acts/said', 'community'], ['/api/community/me/planted', 'community'], ['/api/community/me/moments', 'community'], ['/api/community/me/public-trees', 'community'], ['/api/community/me/ai-reactions', 'community'], ['/api/community/admin/reports', 'community'], ['/api/community/admin/ai-reviews', 'community'],
  // #2351 3단계 보완: 제재 탭 목록·내 제재 보기·이의 신청도 커뮤니티 핸들러가 받는다.
  ['/api/community/admin/sanctions', 'community'], ['/api/community/me/sanction', 'community'], ['/api/community/me/sanction/appeal', 'community'],
  // #2824 C: 내 프로필(한마디·대표 트리)도 커뮤니티 핸들러가 받는다.
  ['/api/community/me/profile', 'community'],
  // #2884 ①단계: 러브트리 5 혼자 놀이 기록은 5 전용 핸들러가 받는다.
  ['/api/v5/plays', 'v5Play'],
  // #3000 묶음 D: 러브트리 5 사람 모으기·빠졌다·러비 목록.
  ['/api/v5/lovees', 'v5People'], ['/api/v5/people', 'v5People'], ['/api/v5/collects', 'v5People'], ['/api/v5/falls', 'v5People'],
  ['/api/community/my-news', 'community'], ['/api/community/my-news/unread-count', 'community'], ['/api/community/my-news/tree-counts', 'community'],
  ['/api/public/tag-moments', 'community'], ['/api/public/moments', 'community'], ['/api/public/moment-search', 'community'], ['/api/public/youtube-thumb/abcdefghijk', 'community'],
  ['/api/feedback', 'feedback'], ['/api/ops-feedback/ingest', 'feedback'], ['/api/board', 'feedback'], ['/api/board/mine', 'feedback'],
  ['/api/board/journal/today', 'feedback'], ['/api/admin/feedback', 'feedback'],
  ['/api/admin/journals', 'feedback'], ['/api/admin/stats', 'storage'], ['/api/admin/usage', 'storage'], ['/api/usage/views', 'storage'],
  ['/api/youtube/oembed', 'youtube'], ['/api/youtube/scene-candidates', 'youtube'], ['/api/youtube/playlist', 'youtube'], ['/api/youtube/search', 'youtube'],
  // #2251 3단계 B: 재생목록 보내기 다섯 길(상태·시작·코드 교환·보내기·취소).
  ['/api/youtube/playlist-export/status', 'youtubePlaylistExport'], ['/api/youtube/playlist-export/start', 'youtubePlaylistExport'], ['/api/youtube/playlist-export/exchange', 'youtubePlaylistExport'], ['/api/youtube/playlist-export/run', 'youtubePlaylistExport'], ['/api/youtube/playlist-export/cancel', 'youtubePlaylistExport'], ['/api/tiktok/oembed', 'tiktok'], ['/api/vimeo/oembed', 'vimeo'], ['/api/scout/draft', 'scout'], ['/api/video-auto-tags', 'videoAutoTags'], ['/api/ai-assist', 'assist'], ['/api/ai-assist/status', 'assist'], ['/api/ai-assist/tree-tidy', 'assistJson'], ['/api/ai-assist/intro', 'assistJson'], ['/api/text-translations', 'translate'], ['/api/text-translations/status', 'translate'],   ['/api/notices', 'notice'], ['/api/notices/active', 'notice'], ['/api/admin/notices', 'notice'], ['/api/admin/session', 'storage'], ['/api/admin/roles', 'storage'],
  // #3000 묶음 C: 러브트리 5 트리 전용 값(읽기·쓰기·기기 값 첫 이전).
  ['/api/v5/tree-extras', 'v5Extras'], ['/api/v5/tree-extras/import', 'v5Extras'],
  // #3000 묶음 E·F: 놀이 수·2인 방·축하 공유 상태.
  ['/api/v5/play-counts', 'v5Count'], ['/api/v5/rooms', 'v5Room'], ['/api/v5/share-state', 'v5ShareState'],
  // #3213 80-3: 세계 첫눈 반한 초.
  ['/api/taps', 'v5Taps'],
  // #3021: 러브트리 5 발견 게시물·나라 집계, 취향 월드컵 작품, 계정별 동의(나라 공개·닮은 러비 매칭).
  ['/api/v5/discoveries', 'v5Discovery'], ['/api/v5/discoveries/countries', 'v5Discovery'], ['/api/v5/cups', 'v5Cup'],
  ['/api/v5/country-consent', 'v5Consent'], ['/api/v5/match-prefs', 'v5Consent'], ['/api/v5/kin', 'v5Consent'], ['/api/v5/character', 'v5Character'], ['/api/v5/channels', 'v5Channel'], ['/api/v5/keep', 'v5Keep'], ['/api/v5/cover', 'v5Cover'],
  ['/api/agreement', 'agreement'],
  // #3063: 이야기책 보내기·목록.
  ['/api/v5/story-books', 'v5Story'],
  // #3376: 공연 속마음.
  ['/api/v5/show-says', 'v5Say'],
  ['/api/v5/next-votes', 'v5Picks'], ['/api/v5/pals', 'v5Picks'], ['/api/v5/stars', 'v5Picks'], ['/api/v5/show-asks', 'v5Ask'], ['/api/admin/show-asks', 'v5Ask'],
  ['/api/v5/fan-seats', 'v5Seat'], ['/api/admin/fan-seats', 'v5Seat'], ['/api/v5/stops', 'v5Stops'],
  ['/api/v5/edits', 'v5Edit'], ['/api/v5/casts', 'v5Edit'], ['/api/v5/dances', 'v5Dance'],
  // #3135: 공유로 온 흐름 합계와 운영센터 읽기.
  ['/api/share-flow', 'shareFlow'], ['/api/admin/share-flow', 'shareFlow'],
  // #3135: 내 트리 공개 상태 일괄 읽기도 공유 핸들러가 받는다.
  ['/api/trees/visibility', 'share'],

  ['/api/ai-assist/ask', 'assist'], ['/api/ai-assist/import-sort', 'assistJson'], ['/api/ai-assist/find', 'assistJson'], ['/api/ai-assist/tree-review', 'assistJson'], ['/api/ai-assist/more-videos', 'moreVideos'],
  ['/api/admin/customers', 'adminCustomers'], ['/api/admin/customers/views', 'adminCustomers'], ['/api/admin/customers/ai-reactions', 'adminCustomers'],
  ['/api/auth/persona-key', 'personaKey'], ['/api/auth/status', 'personaKey'],
  ['/auth/login', 'auth'], ['/auth/callback', 'auth'], ['/auth/logout', 'auth']
]);

test('프록시 허용 경로 전체가 기대한 핸들러로 간다(빠진 경로 0)', () => {
  const rows = [...ALLOWED_PATHS.keys()].map(path => ({ path, expected: EXPECTED.get(path) ?? null, actual: handlerForPath(path) }));
  const bad = rows.filter(row => row.expected === null || row.expected !== row.actual);
  console.log('ROUTE_TABLE', JSON.stringify(rows));
  assert.deepEqual(bad, [], '핸들러가 없거나 어긋난 경로: ' + JSON.stringify(bad));
  assert.equal(handlerForPath('/api/public/moments'), 'community', '공개 순간 조회는 커뮤니티 핸들러로');
 assert.equal(handlerForPath('/api/public/visits/' + 'v'.repeat(24)), 'share', '방문 공개 조회는 공유 핸들러로');
 assert.equal(handlerForPath('/api/public/people/tree_keeper'), 'community', '#1443 개인 페이지 공개 조회는 커뮤니티 핸들러로');
 // #3021: 발견 게시물 하나·반응과 취향 월드컵 하나·참여 기록도 각 핸들러로 간다.
 assert.equal(handlerForPath('/api/v5/discoveries/' + 'd'.repeat(24)), 'v5Discovery');
 assert.equal(handlerForPath('/api/v5/discoveries/' + 'd'.repeat(24) + '/reactions'), 'v5Discovery');
 assert.equal(handlerForPath('/api/v5/cups/' + 'c'.repeat(24)), 'v5Cup');
 assert.equal(handlerForPath('/api/v5/cups/' + 'c'.repeat(24) + '/plays'), 'v5Cup');
 assert.equal(handlerForPath('/api/v5/show-says/sy.' + 'a'.repeat(24) + '/heart'), 'v5Say');
 const storyId = 'sb.' + 'a'.repeat(43);
 assert.equal(handlerForPath('/api/v5/story-books'), 'v5Story');
 assert.equal(handlerForPath('/api/v5/story-books/' + storyId), 'v5Story');
 assert.equal(handlerForPath('/api/v5/story-books/' + storyId + '/reports'), 'v5Story');
});

test('#1548 후속 서버 /auth/*는 모든 메서드·하위 경로에서 같은 410을 돌려준다', () => {
  const paths = ['/auth/login', '/auth/callback', '/auth/logout', '/auth/legacy', '/auth/'];
  for (const path of paths) {
    assert.equal(handlerForPath(path), 'auth', path + '는 옛 로그인 핸들러로 간다');
    for (const method of ['GET', 'POST']) {
      const response = retiredLogin({ method, path, headers: {}, body: '' });
      assert.equal(response.status, 410, method + ' ' + path);
      assert.deepEqual(Object.keys(response), ['status', 'body'], '응답 머리말을 붙이지 않는다');
      assert.deepEqual(response.body, { error: { code: 'auth_moved', message: '로그인은 공용 로그인으로 옮겼어요.' } });
      const text = JSON.stringify(response);
      for (const forbidden of ['set-cookie', 'cookie', 'token', 'location', '/internal/', 'postgres']) {
        assert.equal(text.includes(forbidden), false, forbidden + '가 응답에 없다');
      }
    }
  }
  assert.equal(paths.length * 2, 10, '다섯 경로와 두 메서드를 확인했다');
});

test('로그아웃 GET /api/public/moments?limit=1 → 200과 items 배열', async () => {
  const productId='lovetree-test', principal=s=>({productId,subjectId:s});
  const workspaceRepo=createMemoryWorkspaceRepo(),workspace=createWorkspaceService({repo:workspaceRepo,productId});
  const url='https://www.youtube.com/shorts/aaaa1111111';
  let tree=createTree({subject:'아이유',title:'쇼츠 트리',note:'',emotion:'설렘',date:'2026-11-21',url},'2026-11-21T00:00:00.000Z');
  while(tree.moments.length<3)tree=addMoment(tree,{title:'담은 순간',note:'',emotion:'설렘',date:'2026-11-21',url:''},tree.moments[0].id,'2026-11-21T00:00:00.000Z');
  await workspace.write(principal('singer'),{state:{version:1,trees:[tree]},expectedRevision:0,clientKey:'seed'});
  const shareRepo=createMemoryShareRepo();
  const share=await shareRepo.create({productId,shareId:'s'.repeat(24),subjectId:'singer',treeId:tree.id,entryMomentId:tree.moments[0].id,view:'book',momentCount:tree.moments.length});
  const discoverRepo=createMemoryTreeDiscoverRepo();
  await discoverRepo.set({productId,subjectId:'singer',treeId:tree.id,discover:true});
  const communityRepo=createMemoryCommunityRepo({isDiscoverOn:(p,s,t)=>discoverRepo.isOn(p,s,t)});
  communityRepo.seedShares([share]);
  const service=createCommunityService({communityRepo,shareRepo,workspaceRepo,productId,admin:{roleFor:async()=>null}});
  const handle=createCommunityHandler({authenticate:async()=>{throw new ApiError(401,'unauthenticated','로그아웃');},service,productId});
  const response=await handle({method:'GET',path:'/api/public/moments',query:new URLSearchParams('limit=1'),headers:{}});
  assert.equal(response.status,200);
  assert.ok(Array.isArray(response.body.items),'items 배열');
  assert.equal(response.body.items.length,1);
  assert.equal(response.body.items[0].videoId,'aaaa1111111');
});
