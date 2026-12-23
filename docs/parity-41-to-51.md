# 4.1 기능을 5.1 에서 찾아본 표 (Refs #3115)

- 본 기준: `origin/main` 8ca2dd39 (2026-12-23, #3159·#3154·#3161 포함).
- 목적: 5.1 을 기본 판으로 바꾸기 전에 4.1 에만 있는 기능을 빠짐없이 찾아 정한다.
- 범위: 4.1 `public/v41/index.html`, `public/v41/shell/*.mjs`, `public/v41/views/`, `public/v41/views/*/*`, 관련 `public/v41/*.mjs` 와 5.1 `public/v51/`, 공용 `public/v5/`(5.1 이 함께 부르는 것).
- 표의 의견은 `이미 있음`, `다른 기능이 대신함`, `옮겨야 함`, `옮기지 않아도 됨` 가운데 하나다. 실제로 부르는 줄을 확인하지 못한 것은 `모름`이라고 적었다.
- 5.1 은 `public/v51/index.html` 이 화면 뼈대이고, `public/v51/app.js` 가 `/`, `/door`, `/space`, `/tree`, `/moments`, `/reel`, `/trees`, `/lovees`, `/rank`, `/lovee`, `/story`, `/p/<이름>` 을 고른다(`public/v51/app.js:95-103`, `:136-155`).

## 1. 머리줄·메뉴

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 첫 화면(홈) | `public/v41/index.html:46`, `public/v41/shell/navigation.mjs:8` | `public/v51/index.html:31-31`, `public/v51/home.js:109-112` | `/api/workspace`, `/api/account`, `/api/community/me/follows` | 이미 있음. 5.1 홈은 내 트리·최근 담은 순간·팔로우한 트리·추천 줄을 그린다. |
| 둘러보기(트리·순간) | `public/v41/index.html:47`, `public/v41/panel-templates/community.mjs:3-7`, `public/v41/community-panel.mjs:49` | 트리 `/v51/trees`: `public/v51/browse.js:62-183`; 순간 `/v51/moments`: `public/v51/moments.js:20-112`; 릴 `/v51/reel`: `public/v51/reel.js:25-116` | `/api/community/shares`, `/api/community/regions`, `/api/community/people`, `/api/public/moments`, `/api/community/me/favorites`, `/api/community/shares/:id/favorite` | 이미 있음. 4.1 의 한 창 둘러보기가 5.1 에서는 트리·순간·릴 화면으로 나뉘었다. |
| 트리 고르기와 보기 전환(서재·트리·보드·책·지도) | `public/v41/index.html:47`, `public/v41/shell/tree-menu.mjs:86-112`, `public/v41/views/view-registry.js` | `public/v51/tree.js:797-815`(모양 바꾸기), `public/v51/limone/shapes.js:11-24,37`, `public/v51/limone/views/*.js`(book, shelf, board, mind, calendar, lp, path, list, bloom, scenes 등) | `/api/v5/tree-extras`, `/api/workspace` | 다른 기능이 대신함. 보기 이름과 수는 다르지만 트리 모양 바꾸기와 여러 모양이 5.1 에 있다. |
| 새 트리 만들기·첫 여정 | `public/v41/shell/tree-menu.mjs:117`, `public/v41/shell/journey.mjs:31-124`, `public/v41/views/first-journey.html:6` | `public/v51/space51.js:68-72`, `public/v51/limone/views/...`, `public/v5/compose/compose.js:58-70`, `public/v5/store.js` | `/api/workspace` PATCH/PUT, `/api/v5/tree-extras` | 다른 기능이 대신함. 5.1 은 빈 공간의 [새 트리]와 담기 창으로 새 트리를 만든다. |
| 판 고르기(4.1·5·5.1) | `public/v41/index.html:48`, `public/v41/shell/version-pick.mjs:1-10` | `public/v51/index.html:33`(to41), `public/v51/mymenu.js:50-59`, `public/v5/lang.js` 의 Ver, `public/v51/app.js:414-416` | 없음(화면 이동만) | 이미 있음. 5.1 머리줄·내 메뉴에 4.1 과 5 로 가는 길이 있다. |
| 도우미 단추와 대화 창 | `public/v41/index.html:49`, `public/v41/shell/assist-runtime.mjs:1`, `public/v41/assist/assist-boot.mjs` | `public/v51/index.html:190`, `public/v51/ask.js:310-403`, `:456-541` | `/api/ai-assist/status`, `/api/ai-assist/ask` | 이미 있음(대화만). 4.1 도우미의 도구 기능은 아래 도우미 표에서 따로 적는다. |
| 화면 언어 고르기(손님·회원) | `public/v41/index.html:49,113`, `public/v41/shell/guest-language.mjs:1-2` | `public/v51/index.html:16-20`, `public/v51/index.html:33`, `public/v51/mymenu.js:49,59` | 없음(정적 문구·저장) | 이미 있음. 5.1 내 메뉴와 머리줄 언어 단추에서 여섯 언어를 고른다. |
| 밝게·어둡게(테마) | `public/v41/index.html:49,111`, `public/v41/shell/theme.mjs:1-3` | `public/v51/mymenu.js:58`, `public/v51/app.js:80-84`, `public/v51/index.html:33` | 없음(기기 저장) | 이미 있음. |
| ＋ 순간 추가(머리줄·휴대폰) | `public/v41/index.html:49,74`, `public/v41/shell/quick-add.mjs:106-124` | `public/v51/index.html:32,132-166`, `public/v5/compose/compose.js:58-70` | `/api/workspace`, `/api/v5/tree-extras` | 이미 있음. |
| 로그인·계정 머리줄 | `public/v41/index.html:49-74`, `public/v41/shell/auth.mjs:1-3` | `public/v51/index.html:31-33,182-189`, `public/v51/app.js:191-222`, `public/v51/mymenu.js:82-90` | `/auth/login`, `/auth/logout`, `/api/account`, `/api/subject` | 이미 있음. 5.1 은 내 얼굴을 누르면 내 메뉴를 연다. |
| 내 글 반응(내 소식) | `public/v41/index.html:51,231`, `public/v41/my-news.mjs:1-5` | `public/v51/news.js:34-90`, `public/v51/index.html:33`(bell), `public/v5/server-api.js:965-987` | `/api/community/my-news`, `/api/community/my-news/unread-count` | 이미 있음. 5.1 종 아이콘과 전체·공지 두 칸으로 읽는다. |
| 내 의견·운영 답변 보기 | `public/v41/index.html:52,223`, `public/v41/shell/settings-boot.mjs:141-150`, `public/v41/feedback-board.mjs:1` | 없음(보내기만 `public/v51/mydata.js:116-132`) | 4.1: `/api/board`, `/api/board/mine`, `/api/board/mine/:id/followup` | 옮겨야 함(자주 쓰는 것). 5.1 은 의견 보내기만 있고 보낸 의견·답변 목록이 없다. |
| 러브트리 새 소식·공지(업데이트 노트) | `public/v41/index.html:55,226`, `public/v41/updates.mjs:1-5`, `public/v41/notices.mjs:1` | `public/v51/mymenu.js:5-35`, `public/v51/news.js:56-61` | 없음(`/v41/updates.json` 정적 파일) | 이미 있음. |
| 운영 공지(서버 공지)와 띠 | `public/v41/index.html:78,91`, `public/v41/notices.mjs:1` | 없음(5.1 공지는 업데이트 노트만 `public/v51/mymenu.js:8`) | 4.1: `/api/notices`, `/api/notices/active`, `/api/notices/:id/seen|dismiss|click` | 옮겨야 함(자주 쓰는 것). 운영이 올린 공지가 5.1 이용자에게 보이지 않는다. |
| 도움말 | `public/v41/index.html:57`, `public/v41/shell/navigation-menu.mjs:159-165` | `public/v51/mymenu.js:59,64,75`(사용법) | 없음 | 다른 기능이 대신함. 5.1 은 내 메뉴의 [사용법]으로 안내한다. |
| 의견 보내기 | `public/v41/index.html:58,238`, `public/v41/shell/settings-boot.mjs:55-80` | `public/v51/mydata.js:116-132`, `:537-548` | `/api/feedback` | 이미 있음. |
| 설정(내 메뉴) | `public/v41/index.html:61,103`, `public/v41/shell/settings.mjs:1-18` | `public/v51/mymenu.js:58-59`, `public/v51/mydata.js:537-568` | 없음(화면) | 이미 있음(항목은 아래 설정 표). |
| 운영센터 링크 | `public/v41/index.html:64,199-200` | 없음(`public/v51/mymenu.js:50-59` 에 운영 링크 없음) | 없음(`/admin.html` 새 창) | 옮기지 않아도 됨. 운영자 전용이고 4.1·운영센터에서 계속 쓸 수 있다. |
| 시험 보기 스위치(?try=) | `public/v41/index.html:65`, `public/v41/try-flags.mjs:1-5` | 없음 | 없음(기기 저장·화면 실험) | 옮기지 않아도 됨. 4.1 개발 시제품 스위치다. |
| 내 메뉴의 오늘 사용 일지 | `public/v41/index.html:68,211`, `public/v41/shell/header.mjs:528`, `public/v41/shell/settings-boot.mjs:142,150` | 없음 | 4.1: `/api/board/journal/today` | 옮기지 않아도 됨. 관리자·AI 시험 계정 중심의 사용 일지다. |
| 첫 화면 링크(새 소식·공지·의견·약관) | `public/v41/index.html:88` | `public/v51/mydata.js:561-568`(손님 하단 의견·약관), `public/v51/news.js:56-61`(공지·소식) | `/api/feedback` | 이미 있음(손님 하단은 의견·약관, 공지·소식은 종·내 메뉴). |

## 2. 설정(4.1 설정 창의 탭별 항목)

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 테마 | `public/v41/index.html:111` | `public/v51/mymenu.js:58`, `public/v51/app.js:82-84` | 없음 | 이미 있음. |
| 순간 정리 방식 | `public/v41/index.html:111` | 없음 | 없음 | 모름(5.1 대응 설정을 찾지 못했다). |
| 책 보기 방식·서재 기본 보기 | `public/v41/index.html:111` | 없음(모양별 보기로 대체: `public/v51/limone/shapes.js:11-24`) | `/api/workspace` prefs(4.1), `/api/v5/tree-extras`(5.1) | 다른 기능이 대신함. 5.1 은 트리마다 모양을 고르고 모양 안에서 보기를 바꾼다. |
| 처음 보여 줄 곳 | `public/v41/index.html:115`, `public/v41/shell/settings.mjs:326-331` | 없음 | `/api/workspace` prefs(4.1) | 옮기지 않아도 됨. 5.1 은 홈·대문 흐름 하나로 시작한다. |
| 첫 화면 카드와 카드 고르기 | `public/v41/index.html:116-117`, `public/v41/shell/settings.mjs:486-523` | 없음(고정 줄: `public/v51/home.js:109-142`) | `/api/workspace` prefs(4.1) | 옮기지 않아도 됨. 5.1 홈 줄 구성을 고정했다. |
| 보드·지도 판 테마 | `public/v41/index.html:119` | 부분: 보드 도구 안 바탕·줄 종이 색(`public/v51/limone/views/board.js:2-4`) | `/api/v5/tree-extras` | 다른 기능이 대신함. 전역 설정 대신 트리 보드 안에서 고른다. |
| 관계 지도 기본 보기 | `public/v41/index.html:120` | `public/v51/detail.js:27-30`(전체 지도 안 보기 고르기: 둥글게·감정별·차례로) | 없음(기기 저장) | 다른 기능이 대신함. 5.1 은 지도 안에서 보기를 고른다. |
| 페이지 넘김 | `public/v41/index.html:121` | 없음 | 없음(기기 저장) | 옮기지 않아도 됨. 5.1 책 모양이 자체 넘김과 움직임 줄이기를 따른다. |
| 날짜 표기 | `public/v41/index.html:122` | 없음(화면 언어별 표기만) | `/api/workspace` prefs(4.1) | 옮기지 않아도 됨. 5.1 은 날짜 표기를 언어·모양에 맡긴다. |
| 제목 표시(내 제목·영상 제목) | `public/v41/index.html:123`, `public/v41/shell/view-preferences.mjs:23-44` | 없음(제목과 영상 제목을 함께 보여 줌: `public/v51/limone/views/list.js:6`) | `/api/workspace` prefs(4.1) | 옮기지 않아도 됨. |
| 고급 기능 보기(보드 도구) | `public/v41/index.html:124` | 보드 도구 상시 제공: `public/v51/limone/views/board.js:2-4` | `/api/v5/tree-extras` | 다른 기능이 대신함. 5.1 보드는 도구를 따로 켜지 않는다. |
| 앱으로 설치(PWA) | `public/v41/index.html:126`, `public/v41/shell/install-prompt.mjs:1-5`, `public/v41/index.html:94`(설치 줄) | 없음(5.1 `public/v51/index.html` 에 manifest·설치 단추 없음) | 없음 | 옮겨야 함(자주 쓰는 것). 휴대폰에서 홈 화면에 추가하는 길이 5.1 에 없다. |
| 표시 이름·동그라미 색 | `public/v41/index.html:129-135` | 없음(대신 레몬 친구 고르기: `public/v51/index.html:189`, `public/v51/app.js:317-325`) | `/api/account`(4.1 표시 설정) | 다른 기능이 대신함. 5.1 은 레몬 친구 얼굴로 본인을 표시한다. |
| 공개 아이디 변경 | `public/v41/index.html:136-146`, `public/v41/shell/settings.mjs:409-436` | 일부: 공개 글이 처음 올라갈 때 자동 생성(`public/v5/limone/arcade.js:345-349`, `public/v5/cup-ui.js:329-340`); 변경 화면 없음 | `/api/account/handle` | 옮겨야 함(자주 쓰는 것). 5.1 에서는 공개 아이디를 직접 바꿀 수 없다. |
| 내 프로필(한마디·대표 트리) | `public/v41/index.html:148`, `public/v41/shell/people-profile-settings.mjs:1-4` | 표시만: `public/v51/lovee.js:82`; 편집 없음 | 4.1: `/api/community/me/profile`(GET·PUT) | 옮겨야 함(자주 쓰는 것). 5.1 러비 화면은 한마디를 보여 주지만 쓸 곳이 없다. |
| 쉬운 추가로 담을 곳(늘 같은 트리) | `public/v41/index.html:150`, `public/v41/shell/quick-add.mjs:307-320` | 담기 창에서 이어 담기 트리 고르기: `public/v5/compose/compose.js:88-95` | `/api/workspace` prefs(4.1) | 다른 기능이 대신함. 5.1 은 담기 창에서 트리를 고른다. |
| 안 보기로 한 것 목록·되돌리기 | `public/v41/index.html:152`, `public/v41/shell/viewer-hide-settings.mjs:1` | `public/v51/rights.js:260-314`, `public/v51/safe.js:59-66,135-145` | `/api/community/me/viewer-hides`(GET·PUT·DELETE) | 이미 있음. |
| 숨긴 기록자(차단 목록·풀기) | `public/v41/index.html:154`, `public/v41/shell/blocked-settings.mjs:1-3` | `public/v51/safe.js:253-271`, `public/v51/mymenu.js:58` | `/api/community/me/blocks`, `/api/community/me/blocks/:id`(DELETE) | 이미 있음. |
| 팔로우한 사람 목록·끊기 | `public/v41/index.html:156`, `public/v41/shell/follow-settings.mjs:1-4` | `public/v5/space.js:15`, `public/v51/space51.js:28-49`, `public/v51/browse.js:21-31` | `/api/community/me/follows`, `/api/community/follows/:handle`(PUT·DELETE) | 이미 있음. |
| 순간 추가 먼저 보일 탭(쉬움·자세함) | `public/v41/index.html:158-159` | 담기 창 하나: `public/v5/compose/compose.js:58-70` | 없음 | 다른 기능이 대신함. 5.1 은 담기 창 하나로 시작한다. |
| 공유 처음 열 보기(책·보드·지도) | `public/v41/index.html:161`, `public/v41/shell/message-share.mjs:167` | 공유 그림이 트리 모양을 따름: `public/v51/share.js:17-61` | `/api/shares`, `/api/v5/share-state` | 다른 기능이 대신함. |
| 내 나라·지역 설정 | `public/v41/index.html:162` | `public/v51/app.js:265-286`, `public/v51/mymenu.js:48-59`(내 얼굴→내 러비) | `GET/PUT /api/v5/country-consent`, `GET/PUT /api/v5/match-prefs`, `PATCH /api/workspace`(prefs.country) | 이미 있음. 5.1 은 나라 공개 동의·취향 매칭 동의까지 함께 받는다. |
| 트리별 공개/나만 보기 | `public/v41/index.html:163` | `public/v51/tree.js:339,940-941`, `public/v51/share.js:17-76` | `GET/PUT /api/trees/:id/visibility`, `PUT /api/trees/:id/discover`, `/api/shares` | 이미 있음. 트리 화면의 공개 단추와 공유 창으로 바꾼다. |
| AI 회원의 반응 받기·범위 | `public/v41/index.html:171-172`, `public/v41/shell/settings.mjs` | `public/v51/rights.js:208-257`, `:324-331` | `GET/PUT /api/community/me/ai-reactions` | 이미 있음. |
| 개인정보 처리방침·이용약관 | `public/v41/index.html:72,173` | `public/v51/mydata.js:551-558`, `:561-568` | 없음(바깥 링크) | 이미 있음. |
| 최근 삭제(휴지통) | `public/v41/index.html:174,266`, `public/v41/shell/panels.mjs:111,125` | 없음(순간 삭제 10초 되돌리기만: `public/v51/tree.js:424-433`; 댓글 10초: `public/v51/safe.js:289-314`) | `/api/workspace` 의 휴지통 칸(PATCH/PUT), 4.1 `/api/media/trash` | 옮겨야 함(기록을 지키는 것). 5.1 에는 30일 휴지통 화면이 없다. |
| 번역 언어 설정 | `public/v41/index.html:176-177` | 없음(화면 언어로 번역: `public/v51/tree.js:638-657`) | `/api/text-translations`, `/api/text-translations/status` | 다른 기능이 대신함. 5.1 은 지금 화면 언어로 댓글을 번역한다. |
| 기록 백업(내보내기) | `public/v41/index.html:180`, `public/v41/shell/settings.mjs:537-548` | `public/v51/mydata.js:143-194`, `:537-545` | `/api/workspace`, `/api/v5/tree-extras` | 이미 있음. 4.1 백업과 같은 `backup-file.mjs` 모양을 쓴다. |
| 기록 가져오기 | `public/v41/index.html:185`, `public/v41/shell/settings.mjs:549` | `public/v51/mydata.js:374-530` | `/api/workspace`, `/api/v5/tree-extras/import` | 이미 있음. |
| 화면 비우기·예시로 돌아가기 | `public/v41/index.html:185` | 없음 | `/api/workspace`(4.1) | 옮기지 않아도 됨. 4.1 전환용 기기 비우기·예시 보기다. |
| 새 소식 보기 | `public/v41/index.html:187-188` | `public/v51/mymenu.js:50-59`, `public/v51/news.js:56-61` | 없음(`/v41/updates.json`) | 이미 있음. |
| 계정 탈퇴·되살리기 | `public/v41/index.html:192-198`, `public/v41/shell/settings.mjs` | `public/v51/mydata.js:211-370`, `:551-558` | `GET /api/account`, `POST /api/account/delete`, `POST /api/account/restore` | 이미 있음. |
| 내가 올린 사진·영상 보관함 | `public/v41/index.html:100-102,168`, `public/v41/shell/settings-boot.mjs` | 없음 | 4.1: `/api/media`, `/api/media/trash` | 옮겨야 함(기록을 지키는 것). 아래 '유튜브가 아닌 순간'과 함께 본다. |
| 운영센터 | `public/v41/index.html:199-200` | 없음 | 없음(`/admin.html`) | 옮기지 않아도 됨(운영자 전용). |

## 3. 순간 창·담기·기록

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 쉬운 추가(링크 붙여넣기·미리보기·담기) | `public/v41/index.html:94`, `public/v41/shell/quick-add.mjs:459-124` | `public/v51/index.html:132-166`, `public/v5/compose/compose.js:58-302` | `/api/workspace` PATCH, `/api/v5/tree-extras` | 이미 있음. |
| 붙여넣기·공유 시트로 바로 담기 | `public/v41/shell/quick-intake.mjs:1-5,187-191` | `public/v51/index.html:49`(빈 화면 붙여넣기), `public/v51/app.js:329-334` | 없음(화면 입력) | 이미 있음(빈 화면·링크 입력). |
| 자세한 추가(제목·한마디·감정·날짜·구간·카드/핀 모양) | `public/v41/index.html:95`, `public/v41/shell/panels.mjs:591` | 새로 담을 때 한마디·메모·느낌·구간: `public/v51/index.html:149-161`, `public/v5/compose/compose.js:208-302`, `public/v51/capfeel.js:7-17`; 이미 담은 순간의 제목·날짜·꼬리표 고치기는 없음 | `/api/workspace` PATCH, `/api/v5/tree-extras` | 부분: 새로 담기는 이미 있음. 이미 담은 순간 고치기는 옮겨야 함(기록을 지키는 것). |
| 유튜브가 아닌 순간 보기(사진·글·틱톡·비메오) | `public/v41/index.html:95`, `public/v41/moment-source.mjs:1-5`, `public/v41/tiktok-player.mjs:1-4`, `public/v41/vimeo-player.mjs:1-4` | 없음(공개 순간·트리 그림은 유튜브만: `public/v5/limone/views/kit.js:19-23`, `public/v5/server-api.js:461-473`, `public/v51/reel.js:20,31,162`) | 4.1: `/api/tiktok/oembed`, `/api/vimeo/oembed`, `/api/youtube/oembed`, `/api/media` | 옮겨야 함(기록을 지키는 것, 가장 먼저). 4.1 에 담긴 사진·글·틱톡·비메오 순간이 5.1 에서 보이지 않는다. |
| 사진·영상 파일 올려 담기·표지 사진 올리기 | `public/v41/index.html:92,95`, `public/v41/private-upload.mjs:1-4` | 없음(담기 창은 유튜브 주소만: `public/v5/compose/compose.js:11-27`) | 4.1: `/api/media`, `/api/media/trash` | 옮겨야 함(기록을 지키는 것). 기존 사진 순간과 직접 올린 파일을 5.1 에서 이어 쓸 수 없다. |
| 찾아서 추가(유튜브 검색) | `public/v41/index.html:94`, `public/v41/shell/find-add-panel.mjs:1-3`, `public/v41/shell/youtube-search.mjs:1` | 없음(바깥 유튜브 찾기 링크만: `public/v51/index.html:149-151`) | 4.1: `/api/youtube/search`, `/api/youtube/oembed` | 옮겨야 함(자주 쓰는 것). |
| 장면 후보(다른 팬이 담은 장면·영상 챕터) | `public/v41/scene-picks.mjs:1-8`, `public/v41/index.html:95` | 없음(구간 막대만: `public/v5/compose/range.js`) | 4.1: `/api/youtube/scene-candidates` | 옮겨야 함(자주 쓰는 것). |
| 같은 영상 중복 경고 | `public/v41/index.html:97`, `public/v41/shell/video-dup.mjs:1-5` | 일부: 통째 중복은 저장 거절(`public/v5/compose/compose.js:256`), 다른 구간 중복 경고 없음 | 없음 | 다른 기능이 대신함(통째 중복만 막음). |
| 모아둔 순간 정리(중복 정리·옮기기·복사·되돌리기) | `public/v41/index.html:206`, `public/v41/shell/cleanup.mjs:1-8` | 순간 하나 옮기기·지우기·되돌리기·차례 바꾸기: `public/v51/tree.js:424-511`; 여러 개 한꺼번에 정리 없음 | `/api/workspace` PATCH | 옮겨야 함(자주 쓰는 것). |
| 꼬리표 정리(이름 바꾸기·합치기·제안) | `public/v41/index.html:207`, `public/v41/shell/tag-manager.mjs:1-5` | 없음(꼬리표 줄 표시·거르기만: `public/v41/tag-line.mjs`; 5.1 People/Taste 는 자동 분류) | `/api/workspace` PATCH(4.1) | 옮겨야 함(자주 쓰는 것). |
| 순간 옮기기 창 | `public/v41/index.html:208`, `public/v41/shell/cleanup.mjs:1` | `public/v51/tree.js:467-511`(다른 트리로 옮기기·되돌리기) | `/api/workspace` PATCH | 이미 있음. |
| 순간 연결 패널(직접 이어진 순간) | `public/v41/index.html:93`, `public/v41/shell/connections.mjs:1-5` | 전체 지도에서 이은 선 보기·순서: `public/v51/detail.js:14-16,58`; 직접 잇기 편집은 확인 못 함 | `/api/workspace` PATCH | 모름(보기는 있으나 편집 줄 미확인). |
| 북마크 파일 가져오기 | `public/v41/shell/bookmark-import.mjs:1-4` | `public/v51/bring.js:29-74`, `public/v51/bring-model.mjs:5-25` | 없음(브라우저 파일 읽기), `/api/workspace` PATCH | 이미 있음. 5.1 은 북마크 파일과 주소 여러 줄을 받는다. |
| 유튜브 재생목록에서 가져오기 | `public/v41/shell/playlist-import.mjs:1-5` | 없음 | 4.1: `/api/youtube/playlist` | 옮겨야 함(기록을 지키는 것). |
| 유튜브 재생목록으로 내보내기(#2251, 시험 스위치) | `public/v41/shell/playlist-export.mjs:1-9`, `public/v41/shell/tree-menu.mjs:103` | 없음 | 4.1: `/api/youtube/playlist-export/status|start|exchange|run|cancel` | 옮기지 않아도 됨. 4.1 에서도 기본 꺼진 시험 기능이고 기록 백업·내보내기는 5.1 에 있다. |
| 편집 설계도 CSV/JSON 내보내기 | `public/v41/shell/tree-menu.mjs:104-113`, `public/v41/export-blueprint.mjs:1` | 없음 | 없음(브라우저 파일 생성) | 옮기지 않아도 됨. 편집용 설계도 파일이고 기록 백업과 다른 보조 기능이다. |
| 결산 영상·그래픽(시험판) | `public/v41/index.html:90`, `public/v41/recap-studio.mjs:1-3` | 없음 | 없음(브라우저 그림) | 옮기지 않아도 됨. 4.1 에서도 `?try=recap-trial` 시험 기능이다. |
| 이야기책 보내기·받기 | 없음(4.1 에 없는 새 기능) | `public/v51/storybook.js:4-397`, `public/v51/index.html:198`(모듈), `public/v51/app.js:123,146`(`/story`) | `/api/v5/story-books`, `/api/v5/story-books/:id`, `/share-flow` | 5.1 에만 있음(참고). |

## 4. 트리 관리·공유·방문

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 트리 이름 바꾸기 | `public/v41/index.html:92`, `public/v41/shell/tree-menu.mjs` | `public/v51/tree.js:408-421` | `/api/workspace` PATCH | 이미 있음. |
| 트리 삭제 | `public/v41/index.html:92`(이 트리 삭제), `public/v41/shell/settings.mjs` | 없음(순간 삭제만 있고 트리 자체 삭제 없음: `public/v51/tree.js:424-452`, `public/v51/space51.js`) | `/api/workspace` PATCH(remove) | 옮겨야 함(기록을 지키는 것). 5.1 에서는 마지막 순간도 지울 수 없어 트리를 없앨 수 없다. |
| 트리 관리(좋아하는 대상·처음 보일 화면·표지·디자인·사진 표지) | `public/v41/index.html:92`, `public/v41/shell/settings.mjs:261-270` | 이름·공개 여부만: `public/v51/tree.js:408-421,940-941`; 대상·표지·열 때 화면 편집 없음 | `/api/workspace` PATCH | 옮겨야 함(기록을 지키는 것). 기존 트리의 대상·표지·처음 보기 화면을 5.1 에서 고칠 수 없다. |
| 트리 표지 고르기(순간에서·장면) | `public/v41/shell/cover-picker.mjs:1-5` | 없음(모양이 표지를 자동으로 그림: `public/v51/limone/views/index.js:29`) | `/api/v5/tree-extras`(4.1 문서 cover 필드) | 옮기지 않아도 됨(모양이 표지를 대신 그림) 또는 위 트리 관리에 포함. |
| 공유 링크 만들기·복사·취소 | `public/v41/index.html:98`, `public/v41/shell/message-share.mjs:13-405`, `public/v41/share-api.mjs:19-24` | `public/v51/share.js:17-132`, `public/v5/server-api.js:1124-1169` | `/api/shares/preview`, `/api/shares`, `/api/shares/:id`(DELETE), `/api/trees/:id/visibility`, `/api/v5/share-state` | 이미 있음. |
| 공유 링크 여러 개 관리(보기별 링크) | `public/v41/shell/message-share.mjs:167-235` | 한 트리에 현재 링크 중심: `public/v51/share.js:17-76` | `/api/shares` | 다른 기능이 대신함. 5.1 은 공유 그림이 보기를 대신하고 링크 관리가 단순하다. |
| 공유 영상만·메모 함께 | `public/v41/shell/message-share.mjs`(공유 모드) | `public/v51/share.js:22-50`, `public/v51/index.html:172` | `/api/shares`(mode=video), `/api/v5/tree-extras`(memoOpen) | 이미 있음. |
| 공유 이미지 저장·카카오·엑스·텔레그램·페북·스레드·라인·이메일 | `public/v41/index.html:94`(공유 패널), `public/v41/shell/message-share.mjs:104-119` | `public/v51/share.js:99-118`, `public/v51/index.html:175-177` | 없음(브라우저 공유) | 이미 있음. |
| 방문 화면(공유 트리 감상·댓글·반응) | `public/v41/shell/owner-visit-screen.mjs:7`, `public/v41/shell/message-share.mjs` | `public/v51/tree.js:285-365`, `public/v51/reel.js:55-150`, `public/v51/tree.js:592-698` | `/api/public/shares/:id`, `/api/community/shares/:id/...`, `/api/public/moments` | 이미 있음. 5.1 은 받은 트리를 `/tree?t=` 로 열고 공개 트리는 안의 반응·댓글·심기를 지원한다. |
| 방문자가 내 트리에 담기(트리째·순간 하나) | `public/v41/share-api.mjs:31-34`, `public/v41/visit-tree-save-ui.mjs:41` | `public/v51/reel.js:143-160`, `public/v5/server-api.js:990-1010` | `POST /api/visits/:shareId/tree/save`, `POST /api/visits/:shareId/moments/:id/save` | 이미 있음. |
| 방문 분위기 시험(`?try=visit-mood`) | `public/v41/visit-mood.mjs:1-4` | 없음 | 없음 | 옮기지 않아도 됨(4.1 시험 기능). |

## 5. 소식·반응·댓글·사람 화면

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 내 소식(공감·댓글·답글·담기·팔로우 알림) | `public/v41/index.html:231`, `public/v41/my-news.mjs:1-5` | `public/v51/news.js:34-90`, `public/v5/server-api.js:965-987` | `/api/community/my-news`, `/api/community/my-news/unread-count` | 이미 있음. |
| 알림 읽음·하루 한 번 표시 | `public/v41/my-news.mjs` | `public/v51/news.js:41-53,68-70` | `/api/community/my-news`(열면 읽음), `/api/community/my-news/unread-count` | 이미 있음. |
| 선택한 알림만 읽음 | `public/v41/my-news.mjs` | `public/v51/news.js:51-53,56-63` | `/api/community/my-news` | 이미 있음. |
| 공개 무대 한 표·이번 주 인기 무대 | `public/v41/community-api.mjs:22-39`, `public/v41/community-panel.mjs:561-572,1782-1818` | 없음 | 4.1: `/api/community/stages/popular`, `/api/community/stages/:id`, `/api/community/stages/:id/vote` | 옮기지 않아도 됨(5.1 순위·놀이판이 인기 표현을 맡음). |
| 같은 노래를 담은 다른 팬 보기 | `public/v41/community-api.mjs`(tag-moments 호출), `public/v41/community-moment-trees.mjs` | 없음(`/api/public/tag-moments` 호출이 `public/v51`·`public/v5` 에 없음) | `/api/public/tag-moments` | 옮겨야 함(자주 쓰는 것). 이슈 #3115 의 '이미 찾은 것' 항목이다. |
| 같은 순간 다른 트리 보기 | `public/v41/same-moment-appeal.mjs:14,115-168` | 없음 | `/api/community/shares/:id/moments/:mid/same-moment`, `.../same-moment/trees` | 옮기지 않아도 됨(또는 나머지 후순위). 4.1 공개 순간 상세의 보조 기능이다. |
| 공개 댓글 쓰기·삭제 | `public/v41/community-panel.mjs:651-746` | `public/v51/tree.js:660-698,848-874`, `public/v51/reel.js:108-119` | `/api/community/shares/:id/comments`, `/api/community/comments/:id` | 이미 있음. |
| 공개 댓글 수정 | `public/v41/community-panel.mjs:737-749` | 없음(내 댓글 삭제·복구만: `public/v51/safe.js:289-314`, `public/v51/reel.js:113`) | 4.1: `PATCH /api/community/comments/:id`(또는 순간 범위 경로) | 옮겨야 함(자주 쓰는 것). |
| 댓글 답글(한 단계) | `public/v41/community-comment-thread.mjs:1-5`, `public/v41/community-panel.mjs:6-8` | 없음(댓글은 한 줄 목록: `public/v51/tree.js:660-674`, `public/v51/reel.js:108-114`) | 4.1 댓글 parentId / 답글 경로 | 옮겨야 함(자주 쓰는 것). |
| 댓글 삭제 되돌리기(10초) | `public/v41/comment-undo.mjs:1-4` | `public/v51/safe.js:289-314`, `public/v51/reel.js:113` | `/api/community/comments/:id`(DELETE), `/api/community/comments/:id/restore`(POST) | 이미 있음(릴·댓글). 트리 댓글 복구 줄은 확인 못 함(모름). |
| 순간 마음(♡)·댓글 | `public/v41/community-moment-list.mjs:1-4`, `public/v41/detail-reactions.mjs:1-4` | `public/v51/tree.js:876-893`, `public/v51/reel.js:192-197`, `public/v51/safe.js:224-232` | `/api/community/shares/:id/moments/:mid/reaction`, `.../comments` | 이미 있음. |
| 트리 반응 7종(좋아요·사랑·웃음·놀람·슬픔·화남) | `public/v41/community-panel.mjs:594-640` | 없음(트리 즐겨찾기·마음만: `public/v51/pool.js:88-89`, `public/v51/browse.js:33-39`) | 4.1: `/api/community/shares/:id/reaction`(kind) | 옮기지 않아도 됨. 5.1 은 즐겨찾기·순간 마음 중심으로 단순화했다. |
| 신고·차단·가리기(트리·순간·댓글·러비) | `public/v41/report.mjs:1`, `public/v41/community-viewer-hide.mjs:1-3` | `public/v51/safe.js:100-189,253-282` | `/api/community/shares/:id/report`, `.../moments/:mid/report`, `.../comments/:id/report`, `/api/community/.../block`, `/api/community/me/viewer-hides` | 이미 있음. |
| 글 번역 보기(댓글) | `public/v41/text-translation.mjs:1-5` | `public/v51/tree.js:638-657` | `/api/text-translations`, `/api/text-translations/status` | 이미 있음. |
| 글 번역 보기(트리 제목 등 공개 글) | `public/v41/text-translation.mjs:1-5` | 없음(댓글 번역만 확인) | `/api/text-translations` | 옮겨야 함(자주 쓰는 것) 또는 나머지. 5.1 은 댓글만 번역한다. |
| 제재 안내·이의 신청 | `public/v41/sanction-notice.mjs:1-4`, `public/v41/shell/settings.mjs` | `public/v51/rights.js:72-205`, `:324-331` | `GET /api/community/me/sanction`, `POST /api/community/me/sanction/appeal` | 이미 있음. |
| 사람 화면(한 사람의 공개 트리·순간·팔로우) | `public/v41/person-page.mjs:1-30`, `public/v41/shell/person-route.mjs` | `/lovee?n=<공개 아이디>`: `public/v51/lovee.js:17-105`; `/p/<이름>`은 `public/v51/people.js:244-347` | `/api/public/people/:handle`, `/api/public/moments?owner=`, `/api/community/me/follows`, `/api/community/follows/:handle` | 이미 있음. 5.1 러비 화면이 공개 아이디별 사람 화면이다. |
| 사람 화면의 '순간 모두 보기'(쪽 나눔) | `public/v41/person-page.mjs:1-30`, `/api/public/people/:handle/moments` | 없음(`public/v51/lovee.js:28` 은 공개 순간 `limit=30` 한 번만 읽음) | `/api/public/people/:handle/moments` | 옮겨야 함(자주 쓰는 것). 30개를 넘는 공개 순간을 이어 볼 길이 없다. |
| 사람 화면의 팔로워 목록 | `public/v41/person-page.mjs` + `public/v41/shell/follow-settings.mjs` | 내 팔로워·팔로우 목록은 `public/v51/space51.js:28-49`; 사람 화면의 팔로워 목록은 없음 | `/api/public/people/:handle` | 옮기지 않아도 됨(내 목록은 있음). 또는 나머지. |
| 5.1 만의 사람·러비 목록과 모으기·빠졌어 | 없음(4.1 에 없는 새 기능) | `public/v51/people.js:1-356`, `public/v51/index.html:106-124` | `/api/v5/people`, `/api/v5/collects`, `/api/v5/falls`, `/api/v5/lovees`, `/api/public/people/:handle` | 5.1 에만 있음(참고). |

## 6. 도우미

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| AI 대화(말로 묻기) | `public/v41/index.html:49`, `public/v41/ai-assist.mjs:1-3` | `public/v51/ask.js:334-404,456-541` | `/api/ai-assist/status`, `/api/ai-assist/ask` | 이미 있음. |
| AI 이름 제안 카드 | `public/v41/assist/assist-features.mjs` | `public/v51/ask.js:196-212,407-455` | `/api/ai-assist/ask` | 이미 있음. |
| AI 도우미로 트리 정리·소개글·가져오기 정렬·찾기·검토·추천 영상 | `public/v41/assist/assist-features.mjs:75,127,239`, `public/v41/assist/map-layout-tool.mjs:78`, `public/v41/ai-assist.mjs:21,94` | 없음(`public/v51/ask.js` 는 `/ask`·`/status` 만 부름) | `/api/ai-assist/tree-tidy`, `/api/ai-assist/intro`, `/api/ai-assist/import-sort`, `/api/ai-assist/find`, `/api/ai-assist/more-videos`, `/api/ai-assist/tree-review` | 옮겨야 함(자주 쓰는 것). 5.1 대화는 있지만 도우미 도구들이 없다. |
| AI 도우미 제안 승인 카드·작업 되돌리기 | `public/v41/assist/tool-approval.mjs:1`, `public/v41/assist/tool-card.mjs:1` | 없음 | `/api/ai-assist/ask`(도구 승인 왕복) | 옮겨야 함(자주 쓰는 것). 위 도구와 함께 본다. |

## 7. 공개 둘러보기·검색·공개 규칙

| 기능 | 4.1 의 자리 | 5.1 에 있는지 | 쓰는 서버 길 | 의견 |
|---|---|---|---|---|
| 공개 트리 목록·검색·정렬(최신·많이 담긴) | `public/v41/panel-templates/community.mjs:4-5`, `public/v41/community-panel.mjs:1356-1818` | `public/v51/browse.js:62-183`(인기·새로·다시 피어난, 말 검색, 나라, 팔로우·즐겨찾기) | `/api/community/shares`, `/api/community/regions`, `/api/community/people`, `/api/community/me/favorites` | 이미 있음. |
| 공개 트리 카드 보기(표지·서재·보드·지도·돌려 보기) | `public/v41/community-discover-views.mjs:229-312` | `public/v51/browse.js:112-183`, `public/v51/sift.js` | 없음(화면) | 이미 있음. |
| 공개 트리 사람 모아 보기·본 사람 진행 | `public/v41/community-panel.mjs:1095-1129`, `public/v41/community-people.mjs:1-4` | `public/v51/people.js:102-240`(러비 목록 분리) | `/api/community/people`, `/api/v5/lovees` | 다른 기능이 대신함. 5.1 은 트리 목록과 러비 목록을 나눴다. |
| 공개 트리 즐겨찾기·팔로우 | `public/v41/community-panel.mjs:1729-1754`, `public/v41/community-follows.mjs:1` | `public/v51/pool.js:86-90`, `public/v51/browse.js:21-31,95-99` | `/api/community/me/favorites`, `/api/community/shares/:id/favorite`, `/api/community/me/follows`, `/api/community/follows/:handle` | 이미 있음. |
| 좋아하는 나라·지역 검색 필터 | `public/v41/community-panel.mjs:154-229` | 나라 거르기: `public/v51/browse.js:94-99,154-163`; 좋아하는 나라 즐겨찾기 목록은 없음 | `/api/community/regions`, `/api/workspace`(4.1 prefs) | 다른 기능이 대신함(지역 거르기와 내 나라 설정으로 대체). |
| 공개 순간(쇼츠) 보기·좋아요·댓글·담기 | `public/v41/community-moments.mjs:1-1219`, `public/v41/community-panel.mjs` | `public/v51/moments.js:20-112`, `public/v51/reel.js:25-236` | `/api/public/moments`, `/api/community/me/favorites`, `/api/community/shares/:id/favorite`, `/api/community/shares/:id/moments/:mid/reaction|comments`, `/api/visits/.../save` | 이미 있음. |
| 공개 순간 필터(전체·팔로우·내가 담은·작가·사람·트리) | `public/v41/community-moments.mjs:812-1050` | `public/v51/moments.js:32-60`(전체·팔로우·좋아요, 검색·나라·트리 순), `public/v51/people.js`(사람 이름표) | 없음(화면) | 이미 있음(일부 간소화). |
| 같은 노래 다른 팬 보기 | `public/v41/community-moment-trees.mjs` | 없음 | `/api/public/tag-moments` | 옮겨야 함(자주 쓰는 것). 위 5장과 같은 항목. |
| 공개 무대 투표·인기 무대 | `public/v41/community-stages.mjs:1-42` | 없음 | `/api/community/stages/...` | 옮기지 않아도 됨(5.1 순위·놀이판으로 대체). |
| 공개 목록·순간의 신고·차단·가리기 | `public/v41/community-viewer-hide.mjs:1-3`, `public/v41/report.mjs:1` | `public/v51/safe.js:100-189,253-282`, `public/v51/moments.js:92-97`, `public/v51/reel.js:62-70` | `/api/community/me/viewer-hides`, `/api/community/shares/:id/block|report`, `/api/community/.../report`, `/api/community/me/blocks` | 이미 있음. |
| 공개 순간을 내 트리에 복사·담기 | `public/v41/moments-copy.mjs:1-4`, `public/v41/shell/message-community.mjs:47` | `public/v51/reel.js:143-160`, `public/v5/server-api.js:990-1010` | `/api/visits/:shareId/tree/save`, `/api/visits/:shareId/moments/:momentId/save`, `/api/workspace` | 이미 있음. |
| 공개 순간이 2개 미만인 트리 숨김·소개 켬·공개 상태 규칙 | `public/v41/first-tree-guide.mjs:9`, `public/v41/community-panel.mjs` | 서버 공개 규칙 그대로: `public/v51/pool.js:3-4`, `public/v51/browse.js:62`, `public/v51/moments.js:17-22` | `/api/community/shares`, `/api/public/moments` | 이미 있음(서버가 거른 결과를 씀). |

## 8. 서버 길·주소 견줌

### 4.1 화면이 쓰는데 5.1 화면(`public/v51`·`public/v5` 공용 포함)에서 호출을 찾지 못한 서버 길

| 서버 길 | 4.1 화면의 쓰임 | 5.1 판정 |
|---|---|---|
| `/api/media`, `/api/media/trash` | 사진·영상 업로드, 내가 올린 보관함, 휴지통 | 없음. 사진·영상 순간 보기/만들기와 함께 옮겨야 함(기록). |
| `/api/notices`, `/api/notices/active`, `/api/notices/:id/(seen|dismiss|click)` | 운영 공지 띠·공지 창 | 없음. 운영 공지가 5.1 에 보이지 않는다(옮겨야 함). |
| `/api/board`, `/api/board/mine`, `/api/board/mine/:id/followup`, `/api/board/journal/today` | 내 의견·운영 답변, 오늘 사용 일지 | 없음(의견 보내기 `/api/feedback`만 있음). 내 의견 보기는 옮겨야 함, 사용 일지는 4.1에 남김. |
| `/api/community/me/profile` | 한마디·대표 트리 저장 | 없음(읽기 표시는 러비 화면에 있음). 편집을 옮겨야 함. |
| `/api/community/me/moments` | 내 순간 목록 | 없음(5.1 은 작업 공간을 직접 읽음). 다른 길이 대신함. |
| `/api/community/my-news/tree-counts` | 트리별 새 반응 수 | 없음(5.1 은 unread-count 만 씀). 옮기지 않아도 됨. |
| `/api/community/me/public-trees` | 내 공개 트리 목록 | 일부 공용 `public/v5/server-api.js`에서 호출(5.1 화면 직접 호출은 확인 못 함). 모름. |
| `/api/community/stages/popular`, `/api/community/stages/:id`, `/api/community/stages/:id/vote` | 공개 무대 한 표·인기 무대 | 없음. 5.1 순위·놀이판으로 대체(옮기지 않아도 됨). |
| `/api/public/tag-moments` | 같은 노래를 담은 다른 팬 | 없음(옮겨야 함). |
| `/api/community/shares/:id/moments/:mid/same-moment`, `.../same-moment/trees` | 같은 순간 다른 트리 | 없음(나머지 후순위 또는 옮기지 않아도 됨). |
| `/api/youtube/oembed`, `/api/tiktok/oembed`, `/api/vimeo/oembed` | 유튜브·틱톡·비메오 제목/그림 | 5.1 은 유튜브 그림을 주소로 바로 읽고(`public/v5/limone/views/kit.js:19-23`), 틱톡·비메오는 없음. 유튜브가 아닌 순간과 함께 옮겨야 함. |
| `/api/youtube/search`, `/api/youtube/scene-candidates`, `/api/youtube/playlist` | 찾아서 추가, 장면 후보, 재생목록 가져오기 | 없음. 각각 옮겨야 함(찾기·장면 후보·재생목록 가져오기). |
| `/api/video-auto-tags` | 영상 자동 태그 | 5.1 은 자동 분류(Taste/People)를 화면에서 함. 옮기지 않아도 됨. |
| `/api/youtube/playlist-export/status|start|exchange|run|cancel` | 유튜브 재생목록 내보내기 | 없음. 4.1 시험 스위치 기능이라 옮기지 않아도 됨. |
| `/api/ai-assist/tree-tidy`, `intro`, `import-sort`, `find`, `more-videos`, `tree-review` | 도우미 도구 | 5.1 은 `/status`·`/ask` 만 호출. 도구를 옮겨야 함. |
| `/api/usage/views` | 화면 열기 합계 | 없음. 내부 사용량 집계라 옮기지 않아도 됨. |
| `/api/account/handle` | 공개 아이디 변경 화면 | 5.1 은 공개 글이 처음 올라갈 때 자동 생성만 함. 변경을 옮겨야 함. |

### 함께 쓰는 길
- `/api/account`, `/api/account/delete`, `/api/account/restore`, `/api/workspace`, `/api/shares`, `/api/trees/:id/visibility`, `/api/trees/:id/discover`, `/api/visits/.../save`, `/api/community/shares`, `/api/community/shares/:id/...`, `/api/community/people`, `/api/community/regions`, `/api/community/me/favorites`, `/api/community/me/follows`, `/api/community/follows/:handle`, `/api/community/me/viewer-hides`, `/api/community/me/blocks`, `/api/community/me/sanction`, `/api/community/me/sanction/appeal`, `/api/community/me/ai-reactions`, `/api/community/my-news`, `/api/community/my-news/unread-count`, `/api/public/moments`, `/api/public/people/:handle`, `/api/public/shares/:id`, `/api/feedback`, `/api/text-translations`, `/api/text-translations/status`, `/api/v5/tree-extras`, `/api/v5/tree-extras/import`, `/api/v5/plays`, `/api/v5/lovees`, `/api/v5/people`, `/api/v5/collects`, `/api/v5/falls`, `/api/v5/discoveries`, `/api/v5/cups`, `/api/v5/country-consent`, `/api/v5/match-prefs`, `/api/v5/share-state`, `/api/v5/story-books`, `/api/share-flow`, `/api/subject` 는 양쪽 또는 5.1 공용 코드에서 실제 호출을 확인했다.
- 4.1 만 쓰는 주소 모양: `#home`, `#my/shelf|tree|book|board|network|map|graph`, `#explore`, `#explore/moments`, `#share/<id>/<보기>`, `#visit/<id>/<보기>`, `#u/<아이디>`, `#journey/NN`. 5.1 주소: `/`, `/door`, `/space`, `/tree?t=<id>`, `/tree?g=...`, `/moments`, `/reel`, `/trees`, `/lovees`, `/rank`, `/lovee?n=<아이디>`, `/story?b=...`, `/p/<이름>`, `/v41/`(4.1 이동). 공유·방문의 `shareId` 값은 같은 서버 행을 쓰지만 4.1 해시 주소와 5.1 경로 주소가 다르다.

## 9. `옮겨야 함` 우선 차례

### 기록을 지키는 것 (먼저)
1. **유튜브가 아닌 순간 보기(사진·글·틱톡·비메오)** — 4.1 에 담긴 기록이 5.1 에서 열리지 않는다. (#3115 먼저 옮길 것 3번째)
2. **사진·영상 파일 올려 담기·표지 사진·내가 올린 사진·영상 보관함** — 위와 같은 자료 길이며 5.1 에는 올리기·보기가 없다.
3. **최근 삭제(휴지통) 복원** — 5.1 은 순간 하나의 10초 되돌리기만 있고 30일 휴지통이 없다.
4. **트리 삭제** — 5.1 은 마지막 순간을 지울 수 없어 트리 자체를 없앨 방법이 없다.
5. **트리 관리(좋아하는 대상·처음 보일 화면·표지·디자인 편집)** — 5.1 은 이름·공개만 바꾼다.
6. **이미 담은 순간 고치기(제목·한마디·감정·무대 날짜·꼬리표·카드 모양)** — 5.1 은 새로 담을 때만 그 칸을 받는다.
7. **유튜브 재생목록에서 가져오기** — 4.1 가져오기 길 한 갈래가 5.1 에 없다.

### 권리(내보내기·탈퇴·동의·신고·차단·알림 끄기)
- 4.1 과 5.1 모두에서 확인한 것: 기록 내보내기(`public/v51/mydata.js:143-194`), 계정 탈퇴·되살리기(`:211-370`), 기록 가져오기(`:374-530`), 약관(`:551-558`), 제재 안내·이의 신청(`public/v51/rights.js:72-205`), AI 회원 반응 끄기(`:208-257`), 안 보기 목록(`:260-314`), 신고·차단(`public/v51/safe.js:100-189,253-282`), 알림 시점(지금/하루 한 번: `public/v51/news.js:68-70`)은 5.1 에 있다.
- 이 묶음에서 새로 옮길 것은 확인되지 않았다. 4.1 에 있던 '알림 끄기'라는 별도 설정은 찾지 못했고(모름), 5.1 에는 만지는 소리 끄기(`public/v51/sound.js:8-10`, `public/v51/mymenu.js:56`)와 알림 읽음·시점 조절이 있다.

### 자주 쓰는 것
8. **같은 노래를 담은 다른 팬 보기(`/api/public/tag-moments`)** — 공개 순간에서 다른 팬의 같은 노래 순간을 찾는 길이 5.1 에 없다. (#3115 이미 찾은 것)
9. **공개 아이디 변경** — 5.1 은 공개 글이 처음 올라갈 때만 만들고 바꾸는 화면이 없다.
10. **내 프로필(한마디·대표 트리) 편집** — 5.1 러비 화면은 보여 주기만 한다.
11. **도우미 도구(트리 정리·소개글·가져오기 정렬·찾기·더 찾기·검토·제안 승인)** — 5.1 대화 창은 있지만 도구들이 없다.
12. **댓글 답글(한 단계)과 댓글 수정** — 5.1 댓글은 한 줄 목록이고 쓰기·삭제·복구만 있다.
13. **모아둔 순간 정리(중복 정리·여러 개 옮기기/복사)** — 5.1 은 순간 하나 단위 이동·삭제만 있다.
14. **꼬리표(태그) 정리·편집** — 5.1 은 자동 분류만 있고 사용자가 꼬리표를 고치는 화면이 없다.
15. **찾아서 추가(유튜브 검색)** 와 **장면 후보(다른 팬 장면·챕터)** — 유튜브 링크를 직접 찾고 구간을 고르는 길이 5.1 담기 창에 없다.
16. **사람 화면의 '순간 모두 보기'(쪽 나눔)** — 5.1 러비 화면은 공개 순간을 30개 한 번만 읽는다.
17. **운영 공지(`/api/notices/active`)** — 운영 공지가 5.1 이용자에게 보이지 않는다.
18. **내 의견·운영 답변 보기** — 5.1 은 의견 보내기만 있고 답변 목록이 없다.
19. **앱으로 설치(PWA)** — 5.1 에 설치 안내·manifest 연결이 없다.
20. **공개 글(트리 제목 등) 번역 보기** — 5.1 은 댓글만 번역 단추가 있다.

### 나머지
21. 같은 순간 다른 트리 보기(`same-moment`) — 4.1 공개 순간의 보조 기능. 필요하면 뒤에 옮긴다.
22. 공개 무대 한 표·인기 무대 — 5.1 순위·놀이판으로 대신한다고 보았으나, 무대 단위 투표를 꼭 유지할지는 결정이 필요하다(현재 표에는 옮기지 않아도 됨으로 적음).
23. 유튜브 재생목록 내보내기·편집 설계도 내보내기·결산 영상/그래픽·방문 분위기 — 4.1 시험 기능이거나 보조 기능이라 옮기지 않아도 됨으로 두었다.

## 10. 모름으로 남긴 것
- 5.1 의 순간 연결(직접 잇기) 편집 줄은 확인하지 못했다(보기·이동은 있음).
- 5.1 트리 댓글의 10초 삭제 복구 줄은 릴 댓글과 달리 확인하지 못했다.
- 4.1 의 '순간 정리 방식' 설정에 대응하는 5.1 설정을 찾지 못했다.
- `public/v41/index.html:100-102` 의 '내가 올린 사진·영상'은 5.1 에서 같은 기능을 찾지 못했으나, 서버 `/api/media` 공개 읽기 경로와의 관계는 따로 확인하지 않았다.
