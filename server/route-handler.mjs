// 서버 진입 분기 판정 — 프록시가 넘기는 경로가 어느 핸들러로 가는지 한 곳에서 정한다(#1047).
export function handlerForPath(path) {
 const p = String(path ?? '');
 if (p === '/internal/account/delete' || p === '/internal/account/email') return 'trusted';
 if (p.startsWith('/auth/')) return 'auth';
 // #2010: AI 고객 페르소나 키 — 키 로그인과 운영자 발급·목록·끊기.
 // #2247: 키 로그인 도구가 먼저 보는 상태 읽기(GET)도 같은 핸들러가 맡는다.
 if (p === '/api/auth/persona-key' || p === '/api/auth/status' || p === '/api/admin/persona-keys' || p.startsWith('/api/admin/persona-keys/')) return 'personaKey';
 if (p.startsWith('/api/media')) return 'media';
 // #2884 ①단계: 러브트리 5(/v5/) 혼자 놀이 기록 — 5 전용 표(lovetree_v5_plays). 4.1 경로를 받지 않는다.
 if (p === '/api/v5/plays') return 'v5Play';
 // #3000 묶음 D: 러브트리 5 사람 모으기·빠졌다·러비 목록 — 5 전용 표·집계(4.1 경로를 받지 않는다).
 if (p === '/api/v5/lovees' || p === '/api/v5/people' || p === '/api/v5/collects' || p === '/api/v5/falls') return 'v5People';
 if (p.startsWith('/api/shares') || p.startsWith('/api/public/shares/') || p.startsWith('/api/public/visits/') || p.startsWith('/api/visits/') || p.startsWith('/api/trees/')) return 'share';
 // #3063: 공개 순간 글자 찾기도 커뮤니티 핸들러가 받는다.
 if (p === '/api/public/moment-search') return 'community';
 // #3063: 공개 순위(순간 마음·트리 표·러비 팔로워)도 커뮤니티 핸들러가 받는다.
 if (p === '/api/community/ranks' || p === '/api/community/person-fans') return 'community';
 // 공개 읽기는 로그인 없이도 커뮤니티 핸들러로 — tag-moments(#627)와 moments(#1025)와 같은 길.
 if (p.startsWith('/api/community/') || p === '/api/public/tag-moments' || p === '/api/public/moments' || p.startsWith('/api/public/people/') || p.startsWith('/api/public/youtube-thumb/')) return 'community';
 if (p === '/api/feedback' || p === '/api/ops-feedback/ingest' || p.startsWith('/api/admin/feedback') || p.startsWith('/api/admin/journals') || p === '/api/board' || p.startsWith('/api/board/') || p.startsWith('/api/admin/persona/')) return 'feedback';
  // #2528: 운영센터 '등급 정하기'는 읽기 전용인 고객 정보 핸들러와 따로 둔다.
  if (/^\/api\/admin\/customers\/sub_[A-Za-z0-9_-]{1,128}\/tier$/.test(p)) return 'adminTier';
  if (p.startsWith('/api/admin/customers')) return 'adminCustomers';
  if (p === '/api/notices' || p.startsWith('/api/notices/') || p.startsWith('/api/admin/notices')) return 'notice';
  // #2251 3단계 B: 재생목록 보내기 — 유튜브 읽기 핸들러와 따로 둔다(회원 토큰을 받고 아무것도 저장하지 않는다).
 if (p.startsWith('/api/youtube/playlist-export/')) return 'youtubePlaylistExport';
 if (p === '/api/youtube/oembed' || p === '/api/youtube/scene-candidates' || p === '/api/youtube/playlist' || p === '/api/youtube/search') return 'youtube';
  if (p === '/api/tiktok/oembed') return 'tiktok';
  if (p === '/api/vimeo/oembed') return 'vimeo';
  if (p === '/api/scout/draft') return 'scout';
  if (p === '/api/video-auto-tags') return 'videoAutoTags';
  if (p === '/api/ai-assist' || p === '/api/ai-assist/status' || p === '/api/ai-assist/ask') return 'assist';
  // #2501: AI 도우미 2단계(트리 정리·소개글) — 같은 창구의 JSON 모드. 제안만 하고 저장하지 않는다.
  if (p === '/api/ai-assist/tree-tidy' || p === '/api/ai-assist/intro' || p === '/api/ai-assist/import-sort' || p === '/api/ai-assist/find' || p === '/api/ai-assist/tree-review') return 'assistJson';
  // #2521 2단계 B: 추가할 만한 영상 찾기 — AI 창구 없는 로컬 규칙이라 별도 핸들러로 둔다.
  if (p === '/api/ai-assist/more-videos') return 'moreVideos';
  // #2441: 사용자 글 AI 번역(공개 글 한정, 기본 꺼짐) — 켜져 있는지 읽기(GET)와 번역 요청(POST).
  if (p === '/api/text-translations' || p === '/api/text-translations/status') return 'translate';
  // #3000 묶음 C: 러브트리 5 트리 전용 값 — 읽기(GET treeId·shareId)·쓰기(PUT)·기기 값 첫 이전(POST import).
  if (p === '/api/v5/tree-extras' || p === '/api/v5/tree-extras/import') return 'v5Extras';
  // #3000 묶음 E·F: 놀이 수(GET 공개·POST 기록)·2인 방(POST)·축하 공유 상태(GET 공개·PUT 주인).
  // #3021: 러브트리 5 발견 게시물(뭐야, 이 사람?·뭐야, 이거?)과 반응 — 5 전용 표(4.1 경로를 받지 않는다).
 if (p === '/api/v5/discoveries' || p.startsWith('/api/v5/discoveries/')) return 'v5Discovery';
 // #3021 6번(취향 월드컵 작품): 5 전용 표(lovetree_v5_cups·lovetree_v5_cup_plays) — 월드컵과 참여 기록.
 if (p === '/api/v5/cups' || p.startsWith('/api/v5/cups/')) return 'v5Cup';
 // #3063: 이야기책 사본 — 보내기·목록·열기·없애기·신고. 5 전용 표(4.1 경로를 받지 않는다).
 if (p === '/api/v5/story-books' || p.startsWith('/api/v5/story-books/')) return 'v5Story';
 // #3376: 공연 속마음 — 모두에게 보이기를 켠 것만. 5 전용 표.
 if (p === '/api/v5/show-says' || p.startsWith('/api/v5/show-says/')) return 'v5Say';
 // #3376 작은 것들: 투표 · 단짝 · 즐겨찾기, 공연 요청, 직캠 추천(운영센터 확인 포함), 러비들이 멈춘 초.
 if (p === '/api/v5/next-votes' || p === '/api/v5/pals' || p === '/api/v5/stars') return 'v5Picks';
 if (p === '/api/v5/show-asks' || p.startsWith('/api/v5/show-asks/') || p === '/api/admin/show-asks') return 'v5Ask';
 if (p === '/api/v5/fan-seats' || p.startsWith('/api/v5/fan-seats/') || p === '/api/admin/fan-seats') return 'v5Seat';
 if (p === '/api/v5/stops') return 'v5Stops';
 // #3376 내 편집과 방송국, #3404 내 춤.
 if (p === '/api/v5/edits' || p.startsWith('/api/v5/edits/') || p === '/api/v5/casts' || p.startsWith('/api/v5/casts/')) return 'v5Edit';
 if (p === '/api/v5/dances' || p.startsWith('/api/v5/dances/')) return 'v5Dance';
 // #3021 5·7번: 계정별 동의 — 나라 공개 동의와 닮은 러비 매칭 참여 동의(5 전용 표).
 if (p === '/api/agreement') return 'agreement';   // #3182
 if (p === '/api/v5/country-consent' || p === '/api/v5/match-prefs' || p === '/api/v5/kin') return 'v5Consent';
 if (p === '/api/v5/character') return 'v5Character';   // #3213 회원이 고른 캐릭터
 if (p === '/api/v5/cover') return 'v5Cover';
 if (p === '/api/v5/keep') return 'v5Keep';   // #3213 체험 기록(다가가기 · 이해하기 · 따라 하기)
 if (p === '/api/v5/channels') return 'v5Channel';   // #3213 내 채널
 if (p === '/api/v5/play-counts') return 'v5Count';
  if (p === '/api/v5/rooms') return 'v5Room';
  // #3213 80-3: 세계 첫눈 반한 초(11판 taps) — 5 전용, 손님도 보낸다.
  if (p === '/api/taps') return 'v5Taps';
  if (p === '/api/v5/share-state') return 'v5ShareState';
  // #3135: 공유로 온 흐름 합계. 받기와 운영센터 읽기는 같은 핸들러다.
  if (p === '/api/share-flow' || p === '/api/admin/share-flow') return 'shareFlow';
 return 'storage';
}
