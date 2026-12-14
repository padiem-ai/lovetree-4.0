# AI 도우미 도구 목록 — 조사 중

이 문서는 조사 초안이며 전체 목록이 아니다. 화면별 동작, 서버 경로, JSON Schema와 위험도 확인을 마친 뒤에만 구현 기준으로 사용한다. 기준: 새로 받은 main `b4bed14e44eb23386f4cb38dc7d2de5d262aa930`.

## 확인 원칙

- ① 읽기·이동은 바로, ② 되돌릴 수 있는 내 자료 변경은 한 번 확인과 되돌리기, ③ 되돌리기 어렵거나 남에게 보이는 변경은 내용 미리보기와 두 번 확인, ④ 탈퇴·결제·계정 보안은 도우미가 실행하지 않고 안내만 한다.
- 삭제 도구는 #2703 휴지통 설계와 연계하며 영구 삭제를 실행하지 않는다. #2703은 아직 병합 여부를 확인해야 한다.
- 도구는 기존 화면·서버 권한과 판 번호 검사를 우회하지 않는다. 제안 이름과 인자는 계약이 아니라 검토 초안이다.

## 대상 지정 — CTO 결정

- 화면 문맥은 `assist-harness.md` 2절 그대로다. 내 비공개 항목의 제목·태그·개수는 자동으로 모델에 보내지 않는다.
- 대상 참조 `target`은 `selected`(지금 열거나 고른 순간·트리), `current_tree`(지금 열린 내 트리), 또는 `screen_context.items`의 해당 요청에서 공개되고 실제로 보이는 별칭만 허용한다. 원본 식별자와 비공개 대상의 기존 내용은 모델에 보내거나 되돌려주지 않는다.
- 다음 표의 참조에는 `선택`, `현재 트리`, `공개 별칭`, `없음`을 도구마다 표시한다. 단, 대상 종류와 화면·권한이 일치하는 참조만 허용한다. 대상을 해석할 수 없거나 조건이 바뀌면 실행하지 않고 사용자에게 다시 고르게 한다.
- 아래 JSON Schema의 `__visible_alias__`는 실제 모델에 보내는 값이 아니라 생성 시점 표식이다. 매 요청에 실제 보이는 공개 별칭만 `enum`에 넣고 표식은 제거한다. 선택이나 현재 트리도 해당 대상 종류가 실제로 선택·열려 있을 때만 남긴다. 별칭·선택·소유권과 공개 여부를 러브트리 화면과 서버에서 다시 대조한다. 예약어와 별칭이 충돌하면 별칭을 재발급한다.
- `parent`, `destination`, `moment`, `path` 등 추가 대상도 같은 참조 규칙을 따른다. 하나의 `selected`가 서로 다른 대상을 뜻하지 않는다. 보이지 않는 두 번째 비공개 대상을 참조할 방법이 없다면 추가 선택을 요청하고 실행하지 않는다.
- 새 이름·새 꼬리표 같은 새 값은 사용자가 말한 값만 사용한다. 기존 비공개 값을 모델로 읽어 와 보완하거나 추정하지 않는다. 기존 값을 보존해야 하는 부분 편집은 모델이 아니라 권한을 확인한 러브트리 실행기가 처리한다. 내 자료 검색 결과도 사용자 화면에만 표시하며, 비공개 결과의 제목·태그·개수를 모델에 반환하지 않는다.

## 먼저 확인한 자료 변경

아래 함수는 실제 화면 연결과 저장·서버 경로를 더 확인해야 한다. 한 함수가 여러 화면 동작을 묶을 수 있으므로 아직 동작 수에 포함하지 않는다.

| 후보 | 함수 근거 | 의미 |
|---|---|---|
| 순간 생성 | `public/v41/domain.mjs:773` `addMoment` | 트리에 순간 추가 |
| 순간 편집 | `public/v41/domain.mjs:780` `editMoment` | 순간 속성 변경 |
| 부모 변경 | `public/v41/domain.mjs:845` `reparentMoment` | 부모·관계 변경 |
| 순간 삭제 | `public/v41/domain.mjs:859` `removeMoment`; `public/v41/shell/panels.mjs:1000` | 현재 제거 경로; 휴지통 연계 필요 |
| 순간 복원 | `public/v41/domain.mjs:875` `undoMomentDelete` | 현행 실행 취소; #2703의 지속 휴지통과 구분 |
| 다른 트리로 이동 | `public/v41/domain.mjs:958` `moveMoment` | 순간 이동 |
| 순간 묶음 정리 | `public/v41/domain.mjs:1012` `organizeMoments`; `public/v41/shell/cleanup.mjs:125` | 만들기·이동·복사 |
| 순간 연결·연결 해제 | `public/v41/domain.mjs:1201`, `:1213` | 관련 순간 관계 |
| 길 생성·제거·순서·항목 제거 | `public/v41/domain.mjs:445`, `:455`, `:459`, `:468` | 길 편집; 제거는 휴지통 연계 필요 |
| 트리 생성·편집 | `public/v41/domain.mjs:717`, `:738`, `:752` | 트리와 소개 편집 |
| 트리 삭제 | `public/v41/shell/panels.mjs:791` | 현재 삭제 경로; 휴지통 연계 필요 |
| 설정 변경 | `public/v41/domain.mjs:368` `updatePrefs`; `public/v41/shell/settings.mjs:311` | 설정 변경 |

서버의 작업 공간 경로는 `server/http.js:286`, 프록시 허용 목록은 `functions/_lib/proxy.js:119`이다. 별도 커뮤니티·공유 경로와 각 동작의 실제 저장 방식을 계속 확인해야 한다.

## 남은 조사

- 화면·메뉴·판·설정·단축키와 서버·프록시를 모두 대조해 빠진 동작과 대응 함수를 확인한다.
- 동작마다 영문 이름, JSON Schema, 사용 화면, 위험도와 확인 방식을 적는다.
- 10개 화면별 32개 이내 묶음과 1단계 15~25개, 대표·Chat 질의를 확정한다.

## 동작별 조사 초안

아래는 확인한 일부 동작만 적은 것으로 전체 목록이 아니다. 인자는 개념 초안이며 실제 서버 형식·상한·필수 여부와 완전한 화면 연결은 미검증이다. 경로가 `server/`로 시작하지 않으면 `public/v41/` 아래다. 공통 저장 경로는 `server/http.js:286`, `functions/_lib/proxy.js:119`이다. ② 확인 한 번+되돌리기, ③ 미리보기+두 번 확인, ④ 안내만. 삭제는 현재 구현과 무관하게 향후 휴지통 연계가 선행되어야 한다.

| 묶음 | 제안 이름·하는 일 | 현재 함수·경로 | 인자 JSON Schema 초안 | 화면 | 대상 허용 | 위험·확인 |
|---|---|---|---|---|---|---|
| 담기 | `add_moment` — 순간 담기 | `domain.mjs:773; shell/panels.mjs:890` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"title":{"type":"string"}},"required":["target","title"],"additionalProperties":false}` | 트리·순간 | 선택·현재 트리·공개 별칭 | 2 |
| 담기 | `quick_add` — 빠른 담기 | `domain.mjs:923; shell/quick-add.mjs:20` | `{"type":"object","properties":{"url":{"type":"string"},"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["url","target"],"additionalProperties":false}` | 첫 화면·트리 | 선택·현재 트리·공개 별칭 | 2 |
| 담기 | `import_bookmarks` — 북마크 영상 가져오기 | `bookmark-import.mjs:458; shell/bookmark-import.mjs:885` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 가져오기 | 선택·현재 트리·공개 별칭 | 2 |
| 순간 | `edit_moment` — 제목·메모·감정·태그·영상·구간 수정 | `domain.mjs:780; shell/panels.mjs:890` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"patch":{"type":"object"}},"required":["tree","target","patch"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `reparent_moment` — 이전 순간·관계 변경 | `domain.mjs:845; shell/panels.mjs:903` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"parent":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["tree","target","parent"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `move_moment` — 다른 트리로 이동 | `domain.mjs:958; shell/cleanup.mjs:504` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간·정리 | 선택·공개 별칭 | 2 |
| 순간 | `link_moments` — 관련 순간 잇기 | `domain.mjs:1201; shell/panels.mjs:917` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `unlink_moments` — 관련 순간 연결 해제 | `domain.mjs:1213; shell/panels.mjs:912` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `trash_moment` — 순간을 휴지통으로 | `domain.mjs:859; shell/panels.mjs:971` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]}},"required":["tree","target"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `undo_moment_delete` — 순간 삭제 되돌리기 | `domain.mjs:875; shell/panels.mjs:993` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]}},"required":["tree","target"],"additionalProperties":false}` | 삭제 안내 | 선택·공개 별칭 | 2 |
| 트리 | `edit_tree` — 트리 이름·대상·표지·기본 보기 변경 | `domain.mjs:752; shell/panels.mjs:784` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"patch":{"type":"object"}},"required":["target","patch"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `edit_tree_blurbs` — 소개글·책 첫 글·공유 한 줄 수정 | `domain.mjs:738` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"patch":{"type":"object"}},"required":["target","patch"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `trash_tree` — 트리를 휴지통으로 | `shell/panels.mjs:791` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `organize_moments` — 순간 묶음 이동·복사·새 트리로 정리 | `domain.mjs:1012; shell/cleanup.mjs:125` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"moments":{"type":"array","items":{"enum":["selected","current_tree","__visible_alias__"]},"minItems":1,"uniqueItems":true},"mode":{"type":"string"}},"required":["target","moments","mode"],"additionalProperties":false}` | 정리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `create_path` — 길 만들기 | `domain.mjs:445; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"title":{"type":"string"},"moments":{"type":"array","items":{"enum":["selected","current_tree","__visible_alias__"]},"minItems":1,"uniqueItems":true}},"required":["target","title","moments"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `trash_path` — 길을 휴지통으로 | `domain.mjs:455; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target","path"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `reorder_path` — 길의 순간 순서 바꾸기 | `domain.mjs:459; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","current_tree","__visible_alias__"]},"moments":{"type":"array","items":{"enum":["selected","current_tree","__visible_alias__"]},"minItems":1,"uniqueItems":true}},"required":["target","path","moments"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `remove_path_moment` — 길에서 순간 빼기 | `domain.mjs:468; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","current_tree","__visible_alias__"]},"moment":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target","path","moment"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 찾기 | `search_my_moments` — 내 순간 검색 | `shelf-moment-search.mjs:74` | `{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 찾기 | `play_path` — 길 재생 | `views/tree/tree-path-player.mjs:14` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target","path"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 1 |
| 공개 | `preview_share` — 공유 미리보기 | `share-api.mjs:19; server/share-service.js:614` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 | 선택·현재 트리·공개 별칭 | 1 |
| 공개 | `create_share` — 공유 링크 만들기 | `share-api.mjs:20; server/share-service.js:618` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 | 선택·현재 트리·공개 별칭 | 3 |
| 공개 | `set_tree_visibility` — 트리 공개·비공개 변경 | `share-api.mjs:46; shell/settings.mjs:258` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"visibility":{"type":"string"}},"required":["target","visibility"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 3 |
| 공개 | `set_tree_discover` — 둘러보기 표시 변경 | `share-api.mjs:23` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 공유 설정 | 선택·현재 트리·공개 별칭 | 3 |
| 반응 | `favorite_tree` — 공개 트리 즐겨찾기 또는 해제 | `community-api.mjs:52; community-panel.mjs:550` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `react_tree` — 공개 트리 반응 또는 취소 | `community-api.mjs:53; community-panel.mjs:579` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"},"kind":{"type":"string"}},"required":["target","enabled","kind"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `react_moment` — 공개 순간 마음 또는 취소 | `community-api.mjs:87` | `{"type":"object","properties":{"share":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["share","target","enabled"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 3 |
| 반응 | `follow_person` — 공개자 팔로우 또는 취소 | `community-api.mjs:44` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 공개자 | 선택·공개 별칭 | 3 |
| 반응 | `add_comment` — 공개 댓글·답글 작성 | `community-api.mjs:57` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"body":{"type":"string"}},"required":["target","body"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `edit_comment` — 내 댓글 수정 | `community-api.mjs:90` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"body":{"type":"string"}},"required":["target","body"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `trash_comment` — 내 댓글을 휴지통으로 | `community-api.mjs:58; community-panel.mjs:645` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 안내 | `report_share` — 공개 트리 신고 | `community-api.mjs:94` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"reason":{"type":"string"}},"required":["target","reason"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 안내 | `report_moment` — 공개 순간 신고 | `community-api.mjs:96` | `{"type":"object","properties":{"share":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"reason":{"type":"string"}},"required":["share","target","reason"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 3 |
| 안내 | `send_feedback` — 의견 보내기 | `feedback.mjs:17; server/feedback-service.js:517` | `{"type":"object","properties":{"body":{"type":"string"}},"required":["body"],"additionalProperties":false}` | 의견 판 | 없음 | 3 |
| 설정 | `update_preferences` — 표시·홈 등 내 설정 변경 | `domain.mjs:368; shell/settings.mjs:311` | `{"type":"object","properties":{"patch":{"type":"object"}},"required":["patch"],"additionalProperties":false}` | 설정 | 없음 | 2 |
| 계정 | `account_delete` — 계정 탈퇴 안내만 | `server/http.js:131; functions/_lib/proxy.js:115` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |

| 이동 | `open_screen` — 첫 화면·둘러보기·서재·트리·보드·책·지도 열기 | `shell/navigation-menu.mjs:90; shell/navigation-menu.mjs:105` | `{"type":"object","properties":{"screen":{"type":"string","enum":["home","explore","shelf","tree","board","book","map"]}},"required":["screen"],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_guide` — 사용법 안내 열기 | `shell/settings-boot.mjs:77; shell/navigation-menu.mjs:162` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_feedback` — 의견 입력판 열기(전송 아님) | `shell/settings-boot.mjs:186` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_my_posts` — 내가 보낸 의견 판 열기 | `shell/settings-boot.mjs:140; feedback-board.mjs:175` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_updates` — 업데이트 내용 열기 | `shell/settings-boot.mjs:184; updates.mjs:360` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_notices` — 공지 열기 | `shell/navigation-menu.mjs:158` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 설정 | `open_settings` — 설정 판 열기 | `shell/settings-boot.mjs:42` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 찾기 | `open_favorites` — 즐겨찾기 판 열기 | `community-panel.mjs:1443; community-panel.mjs:1451` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 둘러보기 | 없음 | 1 |
| 안내 | `open_assist` — 도우미 판 열기 | `assist/assist-ui.mjs:609; shell/assist-runtime.mjs:116` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 찾기 | `open_search` — 둘러보기 검색 창 열기 | `community-panel.mjs:1307` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 둘러보기 | 없음 | 1 |
| 기존 AI | `find` — 말로 영상 후보 찾기 | `assist/assist-features.mjs:177` | `{"type":"object","properties":{"query":{"type":"string","minLength":1,"maxLength":300}},"required":["query"],"additionalProperties":false}` | 첫 화면·둘러보기·내 트리 | 없음 | 1 |
| 기존 AI | `tree_tidy` — 태그 없는 순간의 태그 제안 | `assist/assist-features.mjs:61` | `{"type":"object","properties":{"scope":{"type":"string","enum":["tree","collected"]}},"required":["scope"],"additionalProperties":false}` | 내 트리·서재 | 없음 | 2 |
| 기존 AI | `tree_review` — 태그·가지 분류 제안 | `assist/tree-review.mjs:98` | `{"type":"object","properties":{"scope":{"type":"string","enum":["tree","collected"]}},"required":["scope"],"additionalProperties":false}` | 내 트리·서재 | 없음 | 2 |
| 기존 AI | `intro` — 소개글 초안 제안 | `assist/assist-features.mjs:113` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 내 트리 | 없음 | 2 |
| 기존 AI | `tree_check` — 태그·가지·중복 규칙 점검 | `assist/tree-check.mjs:166` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 내 트리 | 없음 | 1 |
| 기존 AI | `more_videos` — 추가 영상 후보 제안 | `assist/assist-features.mjs:201; server/ai-assist-more-videos.js:20` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 내 트리 | 없음 | 1 |
| 기존 AI | `bookmark_import` — 북마크 가져오기 판 열기 | `shell/bookmark-import.mjs:820` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 첫 화면·서재·내 트리 | 없음 | 1 |
| 기존 AI | `import_sort` — 가져오기 영상 분류 제안 | `shell/bookmark-import.mjs:378; bookmark-sort.mjs:4` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 가져오기 미리보기 | 없음 | 2 |
| 보기 | `turn_book_page` — 책의 앞·뒤 페이지로 이동 | `views/book/book.js:389` | `{"type":"object","properties":{"direction":{"type":"string","enum":["previous","next"]}},"required":["direction"],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `control_book_playback` — 책 재생에서 앞·뒤로 이동하거나 닫기 | `views/book/book-playback.mjs:697` | `{"type":"object","properties":{"action":{"type":"string","enum":["previous","next","close"]}},"required":["action"],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `move_tree_view` — 트리 이동·확대·축소·시작점으로 이동 | `views/tree/tree.js:755` | `{"type":"object","properties":{"action":{"type":"string","enum":["left","right","up","down","zoom_in","zoom_out","home"]}},"required":["action"],"additionalProperties":false}` | 트리 | 없음 | 1 |

| 보기 | `control_path_playback` — 길 재생 일시정지·이전·다음·처음·다시 시도 | `views/tree/tree-path-ui.mjs:458` | `{"type":"object","properties":{"action":{"enum":["close","previous","next","toggle","restart","retry"]}},"required":["action"],"additionalProperties":false}` | 트리 | 없음 | 1 |
| 보기 | `set_explore_moment_playback` — 둘러보기 순간 자동 넘김 또는 소리 조정 | `community-moments.mjs:82; community-moments.mjs:142` | `{"type":"object","properties":{"action":{"enum":["auto_next","sound"]}},"required":["action"],"additionalProperties":false}` | 둘러보기 순간 | 없음 | 1 |
| 보기 | `set_explore_moment_scope` — 둘러보기 순간 범위 선택 | `community-moments.mjs:392` | `{"type":"object","properties":{"scope":{"enum":["all","follow","tree"]}},"required":["scope"],"additionalProperties":false}` | 둘러보기 순간 | 없음 | 1 |
| 보기 | `step_explore_moment` — 둘러보기 순간 앞뒤 이동 | `community-moment-input.mjs:2` | `{"type":"object","properties":{"direction":{"enum":["previous","next"]}},"required":["direction"],"additionalProperties":false}` | 둘러보기 순간 | 없음 | 1 |
| 보기 | `set_explore_display` — 둘러보기 표시 형태 선택 | `community-discover-views.mjs:30` | `{"type":"object","properties":{"view":{"type":"string"}},"required":["view"],"additionalProperties":false}` | 둘러보기 | 없음 | 1 |
| 보기 | `set_explore_sort` — 둘러보기 정렬 선택 | `community-panel.mjs:213` | `{"type":"object","properties":{"sort":{"type":"string"}},"required":["sort"],"additionalProperties":false}` | 둘러보기 트리 | 없음 | 1 |
| 보기 | `filter_shelf` — 서재의 전체·공개 필터 | `views/shelf/shelf.js:458` | `{"type":"object","properties":{"filter":{"enum":["all","public"]}},"required":["filter"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 보기 | `move_shelf` — 서재에서 이전·다음 이동 | `views/shelf/shelf.js:462` | `{"type":"object","properties":{"direction":{"enum":["previous","next"]}},"required":["direction"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 보기 | `open_shelf_book` — 선택한 책 열기·닫기 | `views/shelf/shelf.js:499` | `{"type":"object","properties":{"action":{"enum":["open","close"]}},"required":["action"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 보기 | `turn_shelf_page` — 서재의 열린 책 페이지 넘기기 | `views/shelf/shelf.js:501` | `{"type":"object","properties":{"direction":{"enum":["previous","next"]}},"required":["direction"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 보기 | `change_book_spread` — 책을 한 쪽·두 쪽으로 보기 | `views/book/book.js:540` | `{"type":"object","properties":{"view":{"enum":["single","double"]}},"required":["view"],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `set_book_magnifier` — 책 돋보기 켜기·끄기 | `views/book/book-extra.js:838` | `{"type":"object","properties":{"enabled":{"type":"boolean"}},"required":["enabled"],"additionalProperties":false}` | 책 | 없음 | 2 |
| 보기 | `open_book_index` — 책의 목차 열기 | `views/book/book.js:495` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `open_book_branch` — 책의 가지 선택 판 열기 | `views/book/book.js:514` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `control_map_flight` — 지도 따라가기 시작·이전·다음·끝·일시정지 | `views/network/network-flight.js:296` | `{"type":"object","properties":{"action":{"enum":["start","previous","next","finish","pause"]}},"required":["action"],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `set_map_view` — 지도 모양을 연결·태그·시간으로 바꾸기 | `views/network/network.js:527` | `{"type":"object","properties":{"view":{"enum":["network","tag","time"]}},"required":["view"],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `move_map_view` — 지도 확대·축소·전체 보기 | `views/network/network.js:504` | `{"type":"object","properties":{"action":{"enum":["zoom_in","zoom_out","overview"]}},"required":["action"],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `move_board_view` — 보드 확대·축소·전체 보기 | `views/board/board.js:257` | `{"type":"object","properties":{"action":{"enum":["zoom_in","zoom_out","fit"]}},"required":["action"],"additionalProperties":false}` | 보드 | 없음 | 1 |
| 보기 | `set_fullscreen` — 트리·보드·지도 전체 화면 전환 | `views/tree/tree.js:806; views/board/board.js:258; views/network/network.js:515` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 트리·보드·지도 | 없음 | 1 |
| 설정 | `set_theme` — 밤·정원 등 화면 테마 선택 | `shell/settings-boot.mjs:39; shell/theme.mjs:21` | `{"type":"object","properties":{"theme":{"type":"string"}},"required":["theme"],"additionalProperties":false}` | 설정 | 없음 | 2 |
| 반응 | `hide_viewer_content` — 둘러보기 트리·순간·사용자 그만 보기 | `community-moments.mjs:782; community-api.mjs:103` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"kind":{"enum":["tree","moment","owner"]}},"required":["target","kind"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 2 |
| 반응 | `clear_viewer_hides` — 그만 보기 목록 지우기 | `community-moments.mjs:400; community-api.mjs:105` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 둘러보기·설정 | 없음 | 2 |
| 공개 | `revoke_share` — 기존 공유 링크 비활성화 | `shell/message-share.mjs:183; share-api.mjs:24` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 판 | 선택·공개 별칭 | 3 |
| 안내 | `open_my_journal` — 나의 오늘 기록 판 열기 | `shell/settings-boot.mjs:139; feedback-board.mjs:75` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 메뉴 | 없음 | 1 |
| 계정 | `logout` — 로그아웃 안내만 | `shell/settings-boot.mjs:319` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 메뉴 | 없음 | 4 |
| 자료 | `export_backup` — 기록 백업 내려받기 안내만 | `shell/settings.mjs:537` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |
| 자료 | `import_backup` — 파일에서 기록 가져오기 안내만 | `shell/settings.mjs:549` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |

## 1단계 후보 (임시)

자주 찾고 화면을 이동하며 내 기록을 고치는 20개를 우선 후보로 둔다: `open_screen`, `open_guide`, `open_feedback`, `open_settings`, `open_search`, `search_my_moments`, `find`, `tree_check`, `add_moment`, `quick_add`, `edit_moment`, `reparent_moment`, `move_moment`, `link_moments`, `unlink_moments`, `edit_tree`, `edit_tree_blurbs`, `create_path`, `reorder_path`, `play_path`. 읽기·이동은 ①, 내 자료 변경은 ②로, 이름을 지을 때 기존 비공개 내용을 모델로 보내지 않고 사용자가 지정한 새 값만 받는다. ②는 확인과 실제 되돌리기 수단이 준비되기 전에는 실행하지 않는다. 삭제는 휴지통 연결을 확인할 때까지 실행하지 않는다. 화면 접근·권한과 함수 인자는 아직 검증 중이므로 확정 목록은 아니다.

## 화면별 전달 묶음 (임시)

CTO 결정: 공통 묶음과 화면별 추가를 합해 중복을 없앤다. **기존 8종도 한도에 포함**하고, 32개를 넘으면 위험도 ③ 중 사용 빈도가 낮은 것부터 빼고 대화 안내만 한다. 아래는 공통 12개를 모두 보낸다고 가정한 설계상 최대치다. 실제 선언은 기존 하네스의 화면·로그인·기능 활성·쓰기 권한 조건을 통과한 도구만 포함한다. 전수 조사 전이므로 이 묶음이 모든 화면 동작을 포괄한다고 볼 수 없다.

공통 12개: `open_screen`, `open_guide`, `open_feedback`, `open_my_posts`, `open_updates`, `open_notices`, `open_settings`, `open_favorites`, `open_assist`, `open_search`, `find`, `search_my_moments`. `open_favorites`·`open_search`는 둘러보기 기능이므로 화면 전환 경로와 실제 사용 가능 여부를 검증하기 전에는 선언에서 뺀다. `find` 역시 기능 활성 조건이 필요하다. 목록 열기와 실제 쓰기는 별개다.

| 화면 | 화면별 추가 | 공통+추가 최대 |
|---|---|---:|
| 첫 화면 | `quick_add`, `bookmark_import` | 14 |
| 둘러보기 트리 | `favorite_tree`, `react_tree`, `follow_person`, `add_comment`, `report_share` | 17 |
| 둘러보기 순간 | `react_moment`, `follow_person`, `add_comment`, `report_moment` | 16 |
| 서재 | `quick_add`, `bookmark_import`, `tree_tidy`, `tree_review` | 16 |
| 트리 | `add_moment`, `edit_tree`, `edit_tree_blurbs`, `create_path`, `reorder_path`, `play_path`, `organize_moments`, `preview_share`, `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos`, `bookmark_import`, `move_tree_view` | 27 |
| 보드 | `add_moment`, `organize_moments`, `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos` | 19 |
| 책 | `add_moment`, `edit_tree_blurbs`, `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos`, `turn_book_page`, `control_book_playback` | 21 |
| 지도 | `add_moment`, `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos` | 18 |
| 순간 자세히 | `edit_moment`, `reparent_moment`, `move_moment`, `link_moments`, `unlink_moments`, `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos` | 22 |
| 설정 | `update_preferences` | 13 |

가져오기 미리보기가 화면 위에 열리면 `import_sort` 하나를 추가한다. 가장 큰 트리 묶음에도 더해 28개다. 기존 8종은 `find`(공통), `tree_tidy`, `tree_review`, `intro`, `tree_check`, `more_videos`, `bookmark_import`, `import_sort`이며, 위 화면·판 조건에서만 켠다. 별도 판과 배경 화면의 중복은 제거한다. 위 묶음에 없는 나머지 후보는 아직 선언하지 않고 대화로 안내만 한다.

## 결정이 필요한 사항

- 대표: 공개·댓글·팔로우처럼 외부에 영향을 미치는 작업의 두 번 확인을 각 동작마다 강제할지, 관련된 여러 작업을 한 묶음으로 확인할지.
- Chat: 도구 인자에 비공개 데이터·원본 ID를 싣지 않고 별칭을 로컬 대상에 바인딩하며, 재시도·중복 실행을 차단할 실행 계약을 어떻게 검증할지.

**검토 쟁점:** 삭제는 #2703에 순간·트리 등이 들어가더라도 모든 종류가 동시에 휴지통 지원되는 것은 아니다. 미지원 대상은 자동 삭제를 열지 않는다. 또한 `assist-harness.md` 2절은 내 비공개 내용도 자동 전송하지 않는다. CTO의 대상 지정 결정은 원본 ID나 비공개 내용을 B14에 직접 보내는 예외가 아니다. 러브트리 측 실행·승인·서버 권한 검증 설계가 필요하다.
