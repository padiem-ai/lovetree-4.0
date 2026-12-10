// #790: 한국어 원본 사전. 키의 기준이다. en에 없는 키는 이 문구로 대체된다.
// 문구를 옮기는 화면마다 여기에 키를 더한다(화면 접두: common.·header.·shelf.·board. …).
export default {
  // 운영센터 사용량(#2407) — 새 문구는 t()로만 넣는다.
  'admin.usage.activeToday': '오늘 접속자',
  'admin.usage.activeWindow': '최근 {days}일 접속자',
  'admin.usage.withdrawalsRequested': '탈퇴 신청',
  'admin.usage.withdrawalsCompleted': '탈퇴 완료',
  'admin.usage.withdrawals': '탈퇴 신청 {requested} · 완료 {completed}',
  'admin.usage.youtube': 'YouTube API 오늘 사용량',
  'admin.usage.youtubeDetail': '상한 {cap} 중 {used} 사용',
  'admin.usage.youtubeHalf': '상한의 절반을 넘었어요',
  'admin.usage.youtubeEighty': '상한의 80%를 넘었어요',
  'admin.usage.youtubeBlocked': '오늘 한도를 다 썼어요',
  'admin.usage.unavailable': '사용량을 불러오지 못했어요',
  'admin.usage.notTracked': '아직 세지 않아요',
  'admin.usage.members': '전체 회원',
  'admin.usage.membersToday': '오늘 가입 {today}',
  'admin.usage.aiAutoModeration': 'AI 자동 검토 오늘',
  'admin.usage.aiAssist': '도우미 오늘',
  'admin.usage.aiLimit': '상한 {limit}',
  'admin.usage.searches': '검색 오늘',
  // 공통
  'common.login': '로그인',
  'common.myAccount': '내 계정',
  'common.loginPrompt': '로그인하면 이 기능을 사용할 수 있어요.',
  'common.loginNotice': '로그인이 끊겼어요. 다시 로그인해 주세요.',
  'common.loginAgain': '다시 로그인',
  'common.shareCopyFailed': '복사하지 못했어요. 열어 보기로 주소를 확인해 주세요.',
  'common.emailMasked': '가림',
  'common.momentLimit': '한 트리에는 {limit}개의 순간까지 담을 수 있어요.',
  'common.revisionCheckFailed': '저장 번호를 확인할 수 없어요.',
  // 설정 테마(theme.mjs)
  'settings.themeSessionOnly': '저장할 수 없어 이번 접속에서만 적용해요.',
  // 패널(video-dup.mjs)
  'panel.videoDupView': '그 순간 보기',
  'panel.videoDupSkip': '건너뛰기',
  'panel.videoDupContinue': '그래도 넣기',
  // 보드(board-wiring.js)
  'board.themeChanged': '{name} 테마로 바꿨어요.',
  // 책 유튜브 안내(book-youtube-availability.mjs)
  'book.youtubeUnavailable': '이 영상은 여기서 재생할 수 없습니다.',
  'book.watchOnYoutube': 'YouTube에서 보기',
  // 셸(navigation-runtime.mjs)
  'shell.navigationRuntime.uploadBlocked': '파일 전송을 마치거나 취소해 주세요.',
  // 보드 안내(board-layout.js·board-plus.js)
  'board.moreHintScroll': '아래에도 순간이 있어요. 스크롤해 보세요.',
  'board.moreHintDrag': '아래에도 순간이 있어요. 빈 판을 끌어 보세요.',
  // 보드 카드·상세(board-card-window.js·board-cards.js·board-detail.js)
  'board.untitledMoment': '이름 없는 순간',
  'board.dropHereHint': '순간을 끌어 여기에 놓아 보세요',
  'board.dragToMove': '끌어서 자리 옮기기',
  'board.firstMoment': '첫 순간',
  'board.enterValidYoutubeUrl': '유효한 YouTube URL을 입력하세요',
  'board.youtubePreview': 'YouTube 미리보기',
  'board.watchVideoLarge': '영상 크게 보기',
  // 한국어 문법 글자 — 다른 언어 사전에는 없다(각 언어가 자기 문장 틀에서 처리).
  'grammar.ro': '로',
  'grammar.euro': '으로',

  // 공통 머리글(header-state.mjs)
  'header.accountMenuAria': '내 계정 메뉴, {who}{particle} 로그인됨',
  'header.emptyInitial': '나',
  'header.treePicker': '트리 고르기',
  'header.treeNone': '트리 없음',
  'header.treePrefix': '트리: {title}',
  'header.treePickerAria': '{text}, 트리 바꾸기',
  'header.unsavedDraft': '저장 안 된 기록',
  'header.unsavedShort': '저장 안 됨',
  'header.unsavedSyncing': '바뀐 내용을 서버에 저장하고 있어요. 잠시 뒤 저절로 저장돼요.',
  'header.unsavedThrottled': '저장 요청이 잠시 많아요. 잠시 뒤 자동으로 다시 저장합니다.',
  'header.unsavedFailed': '서버에 저장하지 못했어요. 저장 안내를 확인해 주세요.',
  'header.writeStart': '처음 시작하기',
  'header.writeNewTree': '새 트리 만들기',
  'header.writeAddMoment': '순간 추가',
  'header.homeFirstMoment': '＋ 첫 순간 추가',
  'header.homeMoments': '순간 목록',
  'header.homeBrowse': '둘러보기',
  'header.homeShelf': '서재',
  'header.homeGuide': '어떻게 쓰나요',
  'header.tipRenameTitle': '트리 이름은 지금 바꿀 수 있어요',
  'header.tipRenameBody': "'모아둔 순간'으로 자동 지었어요. 마음에 드는 이름으로 바꿔 보세요.",
  'header.tipViewsTitle': '책·보드·지도로 다르게 봐요',
  'header.tipViewsBody': '같은 기록을 책처럼, 카드처럼, 이어진 선처럼 볼 수 있어요.',
  'header.themeSwitchAria': '{label} 테마로 바꾸기',
  'header.bookList': '목록',
  'header.book': '책',
  'header.bookListAria': '목록으로 보기',
  'header.bookAria': '책으로 보기',
  'header.shelfCarousel': '회전',
  'header.shelf': '선반',
  'header.shelfCarouselAria': '회전 서재 보기',
  // 구간 장면 후보(segment-capture.mjs, #1316)
  'segment.scenesTitle': '이 장면 담기',
  'segment.scenesUnavailable': '지금은 불러올 수 없어요.',
  'header.shelfAria': '선반 보기',

  // 태그(tag-line.mjs) — #2369 자동 태그 배지
  'tag.autoBadge': '자동',

  // #2440 둘러보기 지역·나라 고르기
  'discover.world': '전 세계',
  'discover.myCountry': '내 나라',
  'discover.pickCountry': '설정에서 나라를 골라 주세요. 내 나라로 둘러보려면 나라가 필요해요.',
  'discover.openSettings': '설정 열기',
  'settings.country': '내 나라',
  'settings.countryDesc': '내 나라 둘러보기에만 쓰여요. 공개 화면에는 보이지 않아요.',
  'country.none': '선택 안 함',
  'country.kr': '대한민국',
  'country.us': '미국',
  'country.jp': '일본',
  'country.th': '태국',
  'country.ph': '필리핀',
  'country.id': '인도네시아',
  'country.vn': '베트남',
  'country.tw': '대만',
  'settings.countrySaved': '나라를 저장했어요. 내 나라 둘러보기에 반영돼요.',
  'settings.countryFailed': '나라를 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',

  // 스카우트 초안(shell/scout-draft.mjs) — 후보에서 태그가 없을 때 새 태그 제안 예고 (#823)
  'scout.newTags': '새 태그 제안',
  // 첫 트리 안내(v41/home-first-tree-guide.js) — 좁은·낮은 화면의 한 줄 안내
  'firstTree.smallLine': '첫 순간을 담아 보세요',
  'firstTree.makeFirst': '첫 트리 만들기',
  'scout.assistOpen': 'AI 도우미에게 묻기',

  // 재생목록 가져오기(playlist-import.mjs, #822) — 서버 이유 코드별 실패 안내
  'playlist.unavailable': '지금은 불러올 수 없어요.',
  'playlist.notPublic': '공개 재생목록이 아닌 것 같아요. 주소를 확인해 주세요.',
  'playlist.mixUnsupported': '믹스 목록은 불러올 수 없어요. 재생목록 주소(list=…)를 넣어 주세요.',
};
