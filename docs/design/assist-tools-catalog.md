# AI 도우미 도구 목록 — 1단계 설계

1단계 범위는 아래 「1단계 확정 목록」이다. 뒤의 전체 동작 후보는 후속 조사 자료이며 1단계 선언이나 전수 완료 주장으로 쓰지 않는다. 1단계도 대표 확인 후 구현한다. 기준: 하네스가 포함된 main `b4bed14e44eb23386f4cb38dc7d2de5d262aa930`.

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
| 다른 트리로 이동 | `public/v41/shell/cleanup.mjs:509` → `organizeMoments` | 화면에서 순간 이동 |
| 순간 묶음 정리 | `public/v41/domain.mjs:1012` `organizeMoments`; `public/v41/shell/cleanup.mjs:125` | 만들기·이동·복사 |
| 순간 연결·연결 해제 | `public/v41/domain.mjs:1201`, `:1213` | 관련 순간 관계 |
| 길 생성·제거·순서·항목 제거 | `public/v41/domain.mjs:445`, `:455` | 현재 화면의 길 생성·삭제; 제거는 휴지통 연계 필요 |
| 트리 생성·편집 | `public/v41/domain.mjs:717`, `:738`, `:752` | 트리와 소개 편집 |
| 트리 삭제 | `public/v41/shell/panels.mjs:791` | 현재 삭제 경로; 휴지통 연계 필요 |
| 설정 변경 | `public/v41/domain.mjs:368` `updatePrefs`; `public/v41/shell/settings.mjs:311` | 설정 변경 |

서버의 작업 공간 경로는 `server/http.js:286`, 프록시 허용 목록은 `functions/_lib/proxy.js:119`이다. 별도 커뮤니티·공유 경로와 각 동작의 실제 저장 방식을 계속 확인해야 한다.

## 2단계 이후 남은 조사

- 화면·메뉴·판·설정·단축키와 서버·프록시를 계속 대조해 빠진 2단계 동작과 대응 함수를 확인한다.
- 2단계 후보의 JSON Schema, 사용 화면, 위험도와 실제 복원 방식을 검증한다.
- 1단계 범위 밖의 묶음과 실행 정책을 별도로 확정한다.

## 전체 동작 조사 자료 — 1단계 선언 아님

아래는 확인한 일부 동작만 적은 것으로 전체 목록이 아니다. 인자는 개념 초안이며 실제 서버 형식·상한·필수 여부와 완전한 화면 연결은 미검증이다. 경로가 `server/`로 시작하지 않으면 `public/v41/` 아래다. 공통 저장 경로는 `server/http.js:286`, `functions/_lib/proxy.js:119`이다. ② 확인 한 번+되돌리기, ③ 미리보기+두 번 확인, ④ 안내만. 삭제는 현재 구현과 무관하게 향후 휴지통 연계가 선행되어야 한다.

| 묶음 | 제안 이름·하는 일 | 현재 함수·경로 | 인자 JSON Schema 초안 | 화면 | 대상 허용 | 위험·확인 |
|---|---|---|---|---|---|---|
| 담기 | `add_moment` — 순간 담기 | `domain.mjs:773; shell/panels.mjs:890` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"title":{"type":"string"},"parent":{"enum":["selected","__visible_alias__"]}},"required":["target","title","parent"],"additionalProperties":false}` | 트리·순간 | 선택·현재 트리·공개 별칭 | 2 |
| 담기 | `quick_add` — 빠른 담기 | `domain.mjs:923; shell/quick-add.mjs:20` | `{"type":"object","properties":{"url":{"type":"string"},"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["url","target"],"additionalProperties":false}` | 첫 화면·트리 | 선택·현재 트리·공개 별칭 | 2 |
| 담기 | `import_bookmarks` — 북마크 영상 가져오기 | `bookmark-import.mjs:458; shell/bookmark-import.mjs:885` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 가져오기 | 선택·현재 트리·공개 별칭 | 2 |
| 순간 | `edit_moment` — 제목·메모·감정·영상·구간 수정 | `domain.mjs:780; shell/panels.mjs:890` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"patch":{"type":"object","properties":{"title":{"type":"string","maxLength":80},"note":{"type":"string","maxLength":500},"emotion":{"type":"string","maxLength":12},"date":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},"url":{"type":"string","maxLength":2048},"startSeconds":{"type":["number","null"],"minimum":0},"endSeconds":{"type":["number","null"],"minimum":0}},"minProperties":1,"additionalProperties":false}},"required":["tree","target","patch"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `reparent_moment` — 이전 순간·관계 변경 | `domain.mjs:845; shell/panels.mjs:903` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"parent":{"enum":["selected","__visible_alias__"]},"relation":{"type":"string","maxLength":100}},"required":["tree","target","parent"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `move_moment` — 다른 트리로 이동 | `shell/cleanup.mjs:509; domain.mjs:1012` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간·정리 | 선택·공개 별칭 | 2 |
| 순간 | `link_moments` — 관련 순간 잇기 | `domain.mjs:1201; shell/panels.mjs:917` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `unlink_moments` — 관련 순간 연결 해제 | `domain.mjs:1213; shell/panels.mjs:912` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]},"destination":{"enum":["selected","__visible_alias__"]}},"required":["tree","target","destination"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `trash_moment` — 순간을 휴지통으로 | `domain.mjs:859; shell/panels.mjs:971` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]}},"required":["tree","target"],"additionalProperties":false}` | 순간 자세히 | 선택·공개 별칭 | 2 |
| 순간 | `undo_moment_delete` — 순간 삭제 되돌리기 | `domain.mjs:875; shell/panels.mjs:993` | `{"type":"object","properties":{"tree":{"enum":["selected","current_tree","__visible_alias__"]},"target":{"enum":["selected","__visible_alias__"]}},"required":["tree","target"],"additionalProperties":false}` | 삭제 안내 | 선택·공개 별칭 | 2 |
| 트리 | `edit_tree` — 트리 이름·대상 변경(표지·보기 별도) | `domain.mjs:752; shell/panels.mjs:784` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"patch":{"type":"object","properties":{"title":{"type":"string","minLength":1,"maxLength":100},"subject":{"type":"string","minLength":1,"maxLength":60}},"minProperties":1,"additionalProperties":false}},"required":["target","patch"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `edit_tree_blurbs` — 소개글·책 첫 글·공유 한 줄 수정 | `domain.mjs:738` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"patch":{"type":"object","properties":{"intro":{"type":"string","maxLength":300},"bookOpening":{"type":"string","maxLength":600},"shareLine":{"type":"string","maxLength":80}},"minProperties":1,"additionalProperties":false}},"required":["target","patch"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `trash_tree` — 트리를 휴지통으로 | `shell/panels.mjs:791` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 트리 | `organize_moments` — 순간 묶음 이동·복사·새 트리로 정리 | `domain.mjs:1012; shell/cleanup.mjs:125` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"moments":{"type":"array","items":{"enum":["selected","__visible_alias__"]},"minItems":1,"uniqueItems":true},"mode":{"enum":["move","copy"]},"destination":{"enum":["selected","current_tree","__visible_alias__"]},"newTreeName":{"type":"string","maxLength":100}},"required":["target","moments","mode"],"additionalProperties":false}` | 정리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `create_path` — 길 만들기 | `domain.mjs:445; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"title":{"type":"string"},"reflection":{"type":"string"},"emotion":{"type":"string"}},"required":["target"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 길 | `trash_path` — 길을 휴지통으로 | `domain.mjs:455; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","__visible_alias__"]}},"required":["target","path"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 2 |
| 찾기 | `search_my_moments` — 내 순간 검색 | `shelf-moment-search.mjs:74` | `{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}` | 서재 | 없음 | 1 |
| 찾기 | `play_path` — 길 재생 | `views/tree/tree-path-player.mjs:14` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"path":{"enum":["selected","__visible_alias__"]}},"required":["target","path"],"additionalProperties":false}` | 트리 | 선택·현재 트리·공개 별칭 | 1 |
| 공개 | `preview_share` — 공유 미리보기 | `share-api.mjs:19; server/share-service.js:614` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 | 선택·현재 트리·공개 별칭 | 1 |
| 공개 | `create_share` — 공유 링크 만들기 | `share-api.mjs:20; server/share-service.js:618` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 | 선택·현재 트리·공개 별칭 | 3 |
| 공개 | `set_tree_visibility` — 트리 공개·비공개 변경 | `share-api.mjs:46; shell/settings.mjs:258` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"visibility":{"enum":["public","private"]}},"required":["target","visibility"],"additionalProperties":false}` | 트리 관리 | 선택·현재 트리·공개 별칭 | 3 |
| 공개 | `set_tree_discover` — 둘러보기 표시 변경 | `share-api.mjs:23` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 공유 설정 | 선택·현재 트리·공개 별칭 | 3 |
| 반응 | `favorite_tree` — 공개 트리 즐겨찾기 또는 해제 | `community-api.mjs:52; community-panel.mjs:550` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `react_tree` — 공개 트리 반응 또는 취소 | `community-api.mjs:53; community-panel.mjs:579` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"},"kind":{"type":"string"}},"required":["target","enabled","kind"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `react_moment` — 공개 순간 마음 또는 취소 | `community-api.mjs:87` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 3 |
| 반응 | `follow_person` — 공개자 팔로우 또는 취소 | `community-api.mjs:44` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"enabled":{"type":"boolean"}},"required":["target","enabled"],"additionalProperties":false}` | 공개자 | 선택·공개 별칭 | 3 |
| 반응 | `add_comment` — 공개 댓글·답글 작성 | `community-api.mjs:57` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"body":{"type":"string"}},"required":["target","body"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `edit_comment` — 내 댓글 수정 | `community-api.mjs:90` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"body":{"type":"string"}},"required":["target","body"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `trash_comment` — 내 댓글을 휴지통으로 | `community-api.mjs:58; community-panel.mjs:645` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 안내 | `report_share` — 공개 트리 신고 | `community-api.mjs:94` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"reason":{"type":"string"}},"required":["target","reason"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 안내 | `report_moment` — 공개 순간 신고 | `community-api.mjs:96` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"reason":{"oneOf":[{"type":"string"},{"type":"object","properties":{"code":{"type":"string"},"detail":{"type":"string"}},"required":["code"],"additionalProperties":false}]}},"required":["target","reason"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 3 |
| 안내 | `send_feedback` — 의견 보내기 | `feedback.mjs:17; server/feedback-service.js:517` | `{"type":"object","properties":{"body":{"type":"string","minLength":1},"category":{"enum":["bug","inconvenient","feature","other"]}},"required":["category","body"],"additionalProperties":false}` | 의견 판 | 없음 | 3 |
| 설정 | `update_preferences` — 표시·홈 등 내 설정 변경 | `domain.mjs:368; shell/settings.mjs:311` | `{"type":"object","properties":{"patch":{"type":"object"}},"required":["patch"],"additionalProperties":false}` | 설정 | 없음 | 2 |
| 계정 | `account_delete` — 계정 탈퇴 안내만 | `server/http.js:131; functions/_lib/proxy.js:115` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |
| 이동 | `open_screen` — 첫 화면·둘러보기·서재·트리·보드·책·지도 열기 | `shell/navigation-menu.mjs:90; shell/navigation-menu.mjs:105` | `{"type":"object","properties":{"screen":{"type":"string","enum":["home","explore","shelf","tree","board","book","map"]}},"required":["screen"],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_guide` — 사용법 안내 열기 | `shell/settings-boot.mjs:77; shell/navigation-menu.mjs:162` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_feedback` — 의견 입력판 열기(전송 아님) | `shell/settings-boot.mjs:186` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 1 |
| 안내 | `open_my_posts` — 내가 보낸 의견 판 열기 | `shell/settings-boot.mjs:140; feedback-board.mjs:175` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공통 | 없음 | 3 |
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
| 보기 | `control_book_playback` — 책 재생에서 앞·뒤로 이동하거나 닫기 | `views/book/book-playback.mjs:697` | `{"type":"object","properties":{"action":{"type":"string","enum":["open","previous","next","toggle","restart","retry","close"]}},"required":["action"],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `move_tree_view` — 트리 이동·확대·축소·시작점으로 이동 | `views/tree/tree.js:755` | `{"type":"object","properties":{"action":{"type":"string","enum":["left","right","up","down","zoom_in","zoom_out","home","fit"]}},"required":["action"],"additionalProperties":false}` | 트리 | 없음 | 1 |
| 보기 | `control_path_playback` — 길 재생 일시정지·이전·다음·처음·다시 시도 | `views/tree/tree-path-ui.mjs:458` | `{"type":"object","properties":{"action":{"enum":["close","previous","next","toggle","restart","retry"]}},"required":["action"],"additionalProperties":false}` | 트리 | 없음 | 1 |
| 보기 | `set_explore_moment_playback` — 둘러보기 순간 자동 넘김 또는 소리 조정 | `community-moments.mjs:82; community-moments.mjs:142` | `{"type":"object","properties":{"action":{"enum":["auto_next","sound"]}},"required":["action"],"additionalProperties":false}` | 둘러보기 순간 | 없음 | 1 |
| 보기 | `set_explore_moment_scope` — 둘러보기 순간 범위 선택 | `community-moments.mjs:392` | `{"type":"object","properties":{"scope":{"enum":["all","follow","tree","mine"]}},"required":["scope"],"additionalProperties":false}` | 둘러보기 순간 | 없음 | 1 |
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
| 보기 | `set_fullscreen` — 트리·보드·지도 전체 화면 전환 | `views/tree/tree.js:806; views/board/board.js:258; views/network/network.js:515` | `{"type":"object","properties":{"enabled":{"type":"boolean"}},"required":["enabled"],"additionalProperties":false}` | 트리·보드·지도 | 없음 | 1 |
| 설정 | `set_theme` — 밤·정원 등 화면 테마 선택 | `shell/settings-boot.mjs:39; shell/theme.mjs:21` | `{"type":"object","properties":{"theme":{"enum":["night","garden"]}},"required":["theme"],"additionalProperties":false}` | 설정 | 없음 | 2 |
| 반응 | `hide_viewer_content` — 둘러보기 트리·순간·사용자 그만 보기 | `community-moments.mjs:782; community-api.mjs:103` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"kind":{"enum":["tree","moment","owner"]}},"required":["target","kind"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 2 |
| 반응 | `clear_viewer_hides` — 그만 보기 목록 지우기 | `community-moments.mjs:400; community-api.mjs:105` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 둘러보기·설정 | 없음 | 2 |
| 공개 | `revoke_share` — 기존 공유 링크 비활성화 | `shell/message-share.mjs:183; share-api.mjs:24` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 공유 판 | 선택·공개 별칭 | 3 |
| 안내 | `open_my_journal` — 나의 오늘 기록 판 열기 | `shell/settings-boot.mjs:139; feedback-board.mjs:75` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 메뉴 | 없음 | 1 |
| 계정 | `logout` — 로그아웃 안내만 | `shell/settings-boot.mjs:319` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 메뉴 | 없음 | 4 |
| 자료 | `export_backup` — 기록 백업 내려받기 안내만 | `shell/settings.mjs:537` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |
| 자료 | `import_backup` — 파일에서 기록 가져오기 안내만 | `shell/settings.mjs:549` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 4 |
| 트리 | `create_tree` — 새 트리와 첫 순간 만들기 | `shell/tree-menu.mjs:97; domain.mjs:717` | `{"type":"object","properties":{"subject":{"type":"string","minLength":1,"maxLength":60},"title":{"type":"string","minLength":1,"maxLength":80},"note":{"type":"string","minLength":1,"maxLength":500},"url":{"type":"string","minLength":1,"maxLength":2048}},"required":["subject"],"additionalProperties":false,"anyOf":[{"required":["title"]},{"required":["note"]},{"required":["url"]}]}` | 트리 메뉴·서재 | 없음 | 2 |
| 정리 | `undo_organize` — 가장 최근 정리 되돌리기 | `shell/cleanup.mjs:413; domain.mjs:1132` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 정리 결과 | 없음 | 2 |
| 태그 | `rename_tag` — 고른 태그 이름 바꾸기 | `shell/tag-manager.mjs:106; shell/tag-save.mjs:69` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]},"new_name":{"type":"string","maxLength":24}},"required":["target","new_name"],"additionalProperties":false}` | 트리 태그 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 태그 | `merge_tag` — 태그 합치기 | `shell/tag-manager.mjs:140; shell/tag-save.mjs:69` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리 태그 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 태그 | `suggest_local_tags` — 제목에서 태그 제안을 만들고 선택해 저장 | `shell/tag-manager.mjs:154; shell/tag-manager.mjs:211` | `{"type":"object","properties":{"target":{"enum":["selected","current_tree","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리 태그 관리 | 선택·현재 트리·공개 별칭 | 2 |
| 보기 | `set_board_order` — 보드 카드 순서·배치 정렬 및 초기화 | `views/board/board-order.js:264; views/board/board-order.js:393; views/board/board-data.js:168` | `{"type":"object","properties":{"action":{"enum":["date","mine","reset"]}},"required":["action"],"additionalProperties":false}` | 보드 | 없음 | 2 |
| 보기 | `undo_board_change` — 보드 순서 변경 실행 취소 또는 다시 실행 | `views/board/board-order.js:394` | `{"type":"object","properties":{"action":{"enum":["undo","redo"]}},"required":["action"],"additionalProperties":false}` | 보드 | 없음 | 2 |
| 순간 | `set_board_style` — 선택한 순간의 핀·카드 모양 변경 | `views/board/board-extras.js:640; views/board/board-data.js:168` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"style":{"type":"string","maxLength":40}},"required":["target","style"],"additionalProperties":false}` | 보드 | 선택·공개 별칭 | 2 |
| 순간 | `set_board_feeling` — 선택한 순간의 마음 기록 | `views/board/board-extras.js:555; views/board/board-data.js:168` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"text":{"type":"string","maxLength":500}},"required":["target","text"],"additionalProperties":false}` | 보드 | 선택·공개 별칭 | 2 |
| 보기 | `control_board_playback` — 보드 재생 시작·이전·다음·일시정지·처음·끝 | `views/board/board-cinema.js:266` | `{"type":"object","properties":{"action":{"enum":["start","previous","next","toggle","restart","close"]}},"required":["action"],"additionalProperties":false}` | 보드 | 없음 | 1 |
| 보기 | `filter_board` — 보드 매체·꼬리표 거르기 | `views/board/board-wiring.js:34` | `{"type":"object","properties":{"filter":{"type":"string","maxLength":100}},"required":["filter"],"additionalProperties":false}` | 보드 | 없음 | 1 |
| 순간 | `write_story_relation` — 연결된 순간 사이의 한마디 저장 | `views/book/book-extra.js:692; shell/message-frames.mjs:118` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"text":{"type":"string","maxLength":100}},"required":["target","text"],"additionalProperties":false}` | 책 | 선택·공개 별칭 | 2 |
| 순간 | `undo_map_connect` — 지도에서 직전 연결 변경 되돌리기 | `views/network/network-connect.js:321; shell/map-connect.mjs:7` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 지도 | 없음 | 2 |
| 공개 | `save_visit_tree` — 방문한 공개 트리를 내 트리에 담기 | `share-api.mjs:31; server/share-service.js:582` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 방문 | 선택·공개 별칭 | 2 |
| 공개 | `save_visit_moment` — 방문한 공개 순간을 내 트리에 담기 | `share-api.mjs:34; server/share-service.js:582` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 방문 | 선택·공개 별칭 | 2 |
| 설정 | `edit_profile` — 프로필 이름·색 변경 | `shell/settings.mjs:361; shell/settings.mjs:375` | `{"type":"object","properties":{"name":{"type":"string","maxLength":100},"color":{"type":"string","maxLength":32}},"required":[],"additionalProperties":false}` | 설정 | 없음 | 2 |
| 설정 | `edit_public_handle` — 공개 아이디 변경 | `shell/settings.mjs:390; server/http.js:151` | `{"type":"object","properties":{"handle":{"type":"string","maxLength":20}},"required":["handle"],"additionalProperties":false}` | 설정 | 없음 | 3 |
| 설정 | `set_ai_reaction_scope` — AI 반응 받기와 댓글 범위 설정 | `shell/settings.mjs:551; community-api.mjs:107` | `{"type":"object","properties":{"receiveAi":{"type":"boolean"},"scope":{"enum":["all","no_comments"]}},"required":[],"additionalProperties":false,"minProperties":1}` | 설정 | 없음 | 2 |
| 안내 | `open_my_news` — 내 소식 열기(읽음 처리 포함) | `shell/settings-boot.mjs:183; server/my-news-service.js:151` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 메뉴 | 없음 | 3 |
| 자료 | `select_import_items` — 가져올 영상 선택·해제 | `shell/bookmark-import.mjs:315; shell/playlist-import.mjs:200` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 가져오기 판 | 없음 | 1 |
| 자료 | `retry_import` — 담지 못한 가져오기 항목 재시도 | `shell/bookmark-import.mjs:911; shell/playlist-import.mjs:476` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 가져오기 판 | 없음 | 2 |
| 안내 | `followup_feedback` — 내 의견에 덧붙임 쓰기·수정·삭제(대상 선택 필요) | `feedback-board.mjs:248; server/feedback-service.js:327` | `{"type":"object","properties":{"text":{"type":"string","maxLength":2000},"action":{"enum":["create","edit","delete"]}},"required":["action"],"additionalProperties":false}` | 내 의견 | 없음 | 3 |
| 태그 | `add_moment_tags` — 선택한 순간에 사용자가 말한 태그 추가 | `shell/tag-save.mjs:48; tags.mjs:15` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"tags":{"type":"array","items":{"type":"string","minLength":1,"maxLength":24},"minItems":1,"maxItems":20,"uniqueItems":true}},"required":["target","tags"],"additionalProperties":false}` | 순간·태그 판 | 선택·공개 별칭 | 2 |
| 담기 | `import_playlist` — 재생목록 읽기·영상 선택·대상 선택 후 담기 | `shell/write-panel.mjs:61; shell/playlist-import.mjs:461` | `{"type":"object","properties":{"url":{"type":"string","maxLength":2048}},"required":["url"],"additionalProperties":false}` | 재생목록 가져오기 | 없음 | 2 |
| 담기 | `start_journey` — 첫 여정 판을 열어 트리와 순간 만들기 | `shell/journey.mjs:76; shell/journey.mjs:117` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 첫 화면 | 없음 | 2 |
| 담기 | `start_scout` — 스카우트 초안으로 찾고 담기 | `shell/scout-draft.mjs:583; shell/scout-draft.mjs:671` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 쓰기 판 | 없음 | 2 |
| 담기 | `restore_moment_draft` — 이 기기에 남은 순간 입력 초안 이어쓰기 | `shell/moment-draft.mjs:43` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 쓰기 판 | 없음 | 2 |
| 담기 | `discard_moment_draft` — 이 기기에 남은 순간 입력 초안 버리기 | `shell/moment-draft.mjs:48` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 쓰기 판 | 없음 | 2 |
| 설정 | `sync_recovery` — 저장 충돌의 다시 받기·덮어쓰기·백업 안내 | `shell/member-runtime.mjs:70` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 저장 상태 | 없음 | 4 |
| 찾기 | `search_explore` — 둘러보기 검색어·조건으로 공개 목록 찾기 | `community-panel.mjs:1119; community-api.mjs:40` | `{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}` | 둘러보기 | 없음 | 1 |
| 공개 | `list_shares` — 내 공유 링크 목록 보기 | `shell/message-share.mjs:213; share-api.mjs:21` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 공유 판 | 없음 | 1 |
| 공개 | `open_public_visit` — 선택한 공개 트리의 방문 화면 열기 | `shell/owner-visit-screen.mjs:74; share-api.mjs:25` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 1 |
| 반응 | `block_owner` — 공개자 차단 | `community-panel.mjs:754; community-api.mjs:97` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 3 |
| 반응 | `unblock_owner` — 차단한 공개자 목록에서 해제 | `shell/blocked-settings.mjs:35; community-api.mjs:99` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 없음 | 3 |
| 반응 | `unhide_viewer_content` — 그만 보기 목록에서 선택 항목 해제 | `community-viewer-hide.mjs:151; community-api.mjs:104` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 그만 보기 설정 | 없음 | 2 |
| 반응 | `vote_stage` — 무대 투표 또는 취소 | `community-stages.mjs:41; community-api.mjs:39` | `{"type":"object","properties":{"enabled":{"type":"boolean"}},"required":["enabled"],"additionalProperties":false}` | 무대 | 없음 | 3 |
| 찾기 | `open_same_moment` — 같은 순간과 관련 트리 보기 | `same-moment-appeal.mjs:14; community-api.mjs:30` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 순간 | 선택·공개 별칭 | 1 |
| 찾기 | `read_comments` — 선택한 공개 트리 또는 순간의 댓글 목록 보기 | `community-api.mjs:55; community-api.mjs:88` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 둘러보기 | 선택·공개 별칭 | 1 |
| 안내 | `appeal_sanction` — 본인 제재 이의 신청 | `sanction-notice.mjs:116; server/community-service.js:1713` | `{"type":"object","properties":{"text":{"type":"string","minLength":1}},"required":["text"],"additionalProperties":false}` | 제재 안내 | 없음 | 3 |
| 안내 | `save_journal` — 오늘 사용 일지 작성·수정 | `feedback-board.mjs:152; server/feedback-service.js:270` | `{"type":"object","properties":{"title":{"type":"string","minLength":1},"body":{"type":"string","minLength":1},"score":{"type":"integer","minimum":1,"maximum":5}},"required":["title","body","score"],"additionalProperties":false}` | 오늘 기록 | 없음 | 3 |
| 보기 | `select_tree` — 다른 트리 선택 | `views/tree-title.mjs:63; shell/tree-menu.mjs:83` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리 제목·메뉴 | 선택·공개 별칭 | 1 |
| 보기 | `toggle_tree_branch` — 트리의 가지를 펼치거나 접기 | `views/tree/tree.js:714` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]},"expanded":{"type":"boolean"}},"required":["target","expanded"],"additionalProperties":false}` | 트리 | 선택·공개 별칭 | 1 |
| 보기 | `open_selected_moment` — 고른 순간 자세히 보기 | `views/tree/tree.js:1193; views/board/board-focus.js:95; views/network/network-detail.js:297` | `{"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false}` | 트리·보드·지도 | 선택·공개 별칭 | 1 |
| 보기 | `select_path` — 저장된 길 선택·고정 또는 해제 | `views/tree/tree-path-ui.mjs:161; views/tree/tree-path-ui.mjs:174` | `{"type":"object","properties":{"action":{"enum":["select","unpin"]}},"required":["action"],"additionalProperties":false}` | 트리 | 없음 | 1 |
| 보기 | `select_book_chapter` — 서재 또는 책 목차의 항목 선택 | `views/shelf/shelf-reader.js:70; views/book/book.js:495` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 서재·책 | 없음 | 1 |
| 보기 | `select_book_branch` — 책의 가지 선택 | `views/book/book.js:514; views/book/book.js:519` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `set_book_toc_view` — 책 목차를 흐름·쪽별로 표시 | `views/book/book-extra.js:834` | `{"type":"object","properties":{"view":{"enum":["flow","spreads"]}},"required":["view"],"additionalProperties":false}` | 책 | 없음 | 1 |
| 보기 | `select_map_group` — 지도의 태그·군집 선택 | `views/network/network-selection.js:17` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `choose_map_play_branch` — 지도 재생 중 가지 선택 | `views/network/network-playback.js:120` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `set_board_background` — 보드 배경 선택 | `views/board/board-appearance.js:67` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 보드 | 없음 | 2 |
| 보기 | `focus_map_first` — 지도에서 첫 순간 선택 | `views/network/network.js:526` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 지도 | 없음 | 1 |
| 보기 | `open_connections` — 이어진 순간 목록 열기 | `shell/connections.mjs:17; shell/connections.mjs:56` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 트리 | 없음 | 1 |

위 추가 항목의 스키마는 설계 초안이다. 태그·의견 답글·무대·공개자 차단·길·책 목차·지도 군집처럼 현재 허용 참조로 세부 항목을 식별할 수 없는 작업은 사람의 화면 선택 또는 추가 정책 결정 전 실행하지 않는다. `undo_organize`·`undo_map_connect`의 복구 기록은 모델 인자가 아니라 러브트리 측에서 보관하고 현재 상태와 대조한다. 내 소식은 읽음 상태를 바꾸므로 단순 읽기와 분리했다. 덧붙임 삭제는 휴지통 지원 전 실행하지 않고, 제재 이의·의견과 일지 전송은 실제 외부 전달 전에 내용과 수신 범위를 두 번 확인한다.

### 추가 대조에서 확인한 연결과 미완료 사항

- 순간 이동의 화면 경로는 `shell/cleanup.mjs:509` → `organizeMoments`이며, `domain.mjs:958`만으로 현재 버튼 경로라고 단정하지 않는다. 정리는 중복 처리와 이동 전후 기록이 필요하며 되돌리기에는 실제 실행 기록이 필요하다(`shell/cleanup.mjs:409`, `:436`).
- `reorder_path`와 `remove_path_moment`는 도메인 함수(`domain.mjs:459`, `:468`)는 있으나 실제 화면 연결을 찾지 못해 사용자 동작 수와 선언에서 뺐다. 길 만들기는 선택 순간의 부모 사슬을 사용하고 제목·감상·감정은 선택값이다(`views/tree/tree-path-ui.mjs:145`, `:182`).
- 순간·트리 삭제의 ②는 휴지통과 복원·되돌리기가 구현된 뒤의 목표다. 현행 트리는 영구 삭제 안내이고, 순간 되돌리기는 삭제 전후 기록과 일치 검사가 필요하다(`shell/panels.mjs:791`, `:979`; `domain.mjs:875`). 경로·댓글·입력 초안 등 미지원 삭제는 자동 실행하지 않는다.
- 순간 편집·이전 순간 변경·연결 저장은 순차 실행이며 일부 성공 뒤 다른 단계가 실패할 수 있다(`shell/panels.mjs:878`–`:925`). 부분 편집의 기존값 병합·검증은 러브트리 측에서 하고 모델에는 기존값을 반환하지 않는다. `edit_tree`의 표지·보기는 표의 제한된 이름·대상 변경 스키마에 포함되지 않는다.
- 같은 `selected`를 다른 두 대상에 중복 사용할 수 없으며, 부모·다른 순간·길·공유 링크·댓글처럼 현재 허용 별칭으로 식별할 수 없는 대상은 **대화로 안내하고 사용자가 화면에서 고를 때까지 실행하지 않는다**. 공유·순간의 부모 공유 정보는 서버가 권한 확인 뒤 계산한다. 추가 대상 범위 확대는 별도 결정 전 금지다.
- 새 공유 생성은 링크만 만드는 것이 아니라 트리를 공개로 전환할 수 있다(`server/share-service.js:325`–`:358`). 미리보기와 두 번 확인에 그 영향을 표시해야 한다. 실제 공유 회수는 공유 ID가 필요하므로 현재 트리 별칭만으로 특정하지 않는다(`share-api.mjs:21`–`:24`).
- 현재 `server/ai-assist.js:61`–`:79`에는 기존 `item`·대화 이력이 실릴 수 있다. 위 비공개 제외·별칭 바인딩은 **새 설계의 목표**이며 현행 코드의 보장이나 구현 완료가 아니다. 기존 기능의 자료 전송은 하네스의 별도 확인 조건을 따른다.
- 내 의견·내 소식 열기는 읽음 표시를 남길 수 있어 되돌리기 어려운 ③으로 분류한다(`feedback-board.mjs:175`–`:190`; `server/my-news-service.js:151`). 내용 미리보기·두 번 확인을 생략하지 않는다. 공통 묶음에 표시된 숫자는 실제 사용 가능 수가 아닌 보수적인 선언 수 상한이다.
- 화면 코드 전체·동적으로 만들어지는 메뉴·서버 모든 경로를 대조 완료했다고 볼 근거는 아직 없다. 기존 `patch` 및 여러 참조의 실제 요청 변환·입력 제한을 더 검증해야 하므로 위 스키마를 완성된 실행 계약으로 사용하지 않는다.

### 살펴본 파일 범위와 남은 검증

- `public/v41/shell` 71파일과 `public/v41/views`의 HTML·JS·MJS 70파일을 정적 역할별로 분류했다. 내부 렌더링·공통 닫기·초점 처리는 별도 도구로 중복 집계하지 않았다. 트리·서재·보드·책·지도와 화면 단축키는 각 표의 파일:줄에서 확인한다. 분류는 버튼별 모든 조건·끝까지의 저장 검증과 같지 않다.
- 검색·공개·커뮤니티·의견의 UI와 클라이언트·서버·프록시 핵심 경로를 대조했다. 운영자 전용 경로와 UI 연결을 찾지 못한 서버 경로는 사용자 동작으로 단정하지 않았다. 다만 동적 메뉴 전체와 모든 프록시 경로의 1:1 대응은 미완료다.
- 조건부 그래프·트리 미리보기의 실제 제품 노출은 미확인이며, 실제 배포 구성·운영 계정·DB로 검증하지 않았다. 특히 모든 도구의 실제 서버 입력·되돌리기 수단과 별칭 매핑이 검증되기 전까지는 이 문서를 실행 계약이나 완전 전수 목록으로 쓰지 않는다.

## 1단계 확정 목록 — 대표 확인 필요

아래 20종만 이번 범위다. 공통 12종은 선언 후보의 상한이며, 실제 전송은 로그인·화면·기능 스위치 및 권한을 통과한 것만 한다. ①은 확인 없이 화면 읽기·이동만 한다. ②는 제안 카드 확인 후 기존 선택판을 열고, 사용자가 직접 값을 고르고 확인해야 저장한다. 러브트리는 저장 전 원래 설정을 본인 기기에서 보관해 **되돌리기**를 제공하고, 설정이 바뀌었거나 복원할 수 없으면 저장하지 않는다. 이는 구현 요구사항이지 현재 제품의 일반 되돌리기 보장이라는 뜻이 아니다.

공통 원칙: `selected`, `current_tree`는 내용 없는 선택 참조다. 카드 별칭은 서버가 공개 여부를 확인한 **실제 화면에 보이는 카드**만 쓴다. 비공개 트리·제목·태그·개수와 화면 밖 카드는 외부에 보내지 않는다. 검색 결과와 일지의 비공개 내용도 판에만 보여 주고 응답으로 되돌리지 않는다. 원본 식별자, 저장 값, 주소를 도구 인자에 넣지 않는다. 값 변경은 사용자가 기존 화면에서 직접 한다. `find`와 내 순간 찾기의 `query`만 사용자가 말한 검색어이며 공백 제거 후 1~300자로 제한한다.

### 공통 12종

대상 `없음`은 항목 참조를 모델에서 받지 않는다는 뜻이며, 권한 확인이나 사용자 선택을 생략한다는 뜻이 아니다. 모두 ①이고 확인 불필요·되돌리기 해당 없음이다.

| 이름 | 대상 | 인자 | 확인 | 되돌리기 | 기존 화면 함수 |
|---|---|---|---|---|---|
| `open_screen` | 없음 | `screen`: `home/explore/shelf/tree/board/book/map` | 불필요 | 해당 없음 | `public/v41/shell/navigation-menu.mjs:90`, `:129` |
| `open_guide` | 없음 | `{}` | 불필요 | 해당 없음 | `public/v41/shell/settings-boot.mjs:77` |
| `open_feedback` | 없음 | `{}`; 판만 열고 전송 안 함 | 불필요 | 해당 없음 | `public/v41/shell/settings-boot.mjs:186` |
| `open_my_journal` | 없음 | `{}`; 본인만, 결과 외부 미전송 | 불필요 | 해당 없음 | `public/v41/feedback-board.mjs:135` |
| `search_explore` | 없음 | `query`: 사용자 검색어 | 불필요 | 해당 없음 | `public/v41/community-panel.mjs:1119` |
| `read_comments` | `selected` 또는 보이는 공개 카드 별칭 | `target`; 화면에만 표시, 내용 외부 미전송 | 불필요 | 해당 없음 | `public/v41/community-panel.mjs:617`, `:688`; `public/v41/community-moment-list.mjs:150` |
| `open_settings` | 없음 | `{}`; 본인 및 화면 조건 확인 | 불필요 | 해당 없음 | `public/v41/shell/settings-boot.mjs:42` |
| `open_favorites` | 없음 | `{}`; 입구가 가능한 경우 | 불필요 | 해당 없음 | `public/v41/community-panel.mjs:1443` |
| `open_assist` | 없음 | `{}` | 불필요 | 해당 없음 | `public/v41/shell/assist-runtime.mjs:116` |
| `open_search` | 없음 | `{}`; 둘러보기 입구가 가능한 경우 | 불필요 | 해당 없음 | `public/v41/community-panel.mjs:1307` |
| `find` | 없음 | `query`: 사용자 검색어 | 불필요; 찾기 허용일 때 | 해당 없음 | `public/v41/assist/assist-features.mjs:177` |
| `search_my_moments` | 없음 | `query`: 사용자 검색어; 결과 외부 미전송 | 불필요 | 해당 없음 | `public/v41/shelf-moment-search.mjs:74` |

### 화면별 추가 8종

| 이름 | 대상 | 인자 | 확인 | 되돌리기 | 기존 화면 함수 |
|---|---|---|---|---|---|
| `tree_check` | `current_tree`; 내 트리만 화면 안에서 점검 | `{}`; 비공개 결과 외부 미전송 | ① 불필요 | 해당 없음 | `public/v41/assist/tree-check.mjs:166` |
| `turn_book_page` | 없음 | `direction`: `previous/next` | ① 불필요 | 해당 없음 | `public/v41/views/book/book.js:389` |
| `move_tree_view` | 없음 | `action`: `left/right/up/down/zoom_in/zoom_out/home/fit` | ① 불필요 | 해당 없음 | `public/v41/views/tree/tree.js:755` |
| `control_map_flight` | 없음 | `action`: `start/previous/next/finish/pause` | ① 불필요 | 해당 없음 | `public/v41/views/network/network-flight.js:296` |
| `bookmark_import` | 없음 | `{}`; 판만 열고 파일 선택·담기는 사용자 | ① 불필요 | 해당 없음 | `public/v41/shell/bookmark-import.mjs:820` |
| `set_theme` | 없음 | `{}`; 기존 화면에서 사용자가 값 선택 | ② 카드 확인과 사용자 선택 | 이전 테마를 기기에서 복원 | `public/v41/shell/settings-boot.mjs:39`, `public/v41/shell/theme.mjs:21` |
| `change_book_spread` | 없음 | `{}`; 기존 화면에서 사용자가 값 선택 | ② 카드 확인과 사용자 선택 | 이전 쪽 보기를 기기에서 복원 | `public/v41/views/book/book.js:540` |
| `set_map_view` | 없음 | `{}`; 기존 화면에서 사용자가 값 선택 | ② 카드 확인과 사용자 선택 | 이전 지도 보기를 기기에서 복원 | `public/v41/views/network/network.js:527` |

1단계에서 선언에 포함되지 않는 기존 기능은 직접 화면에서 쓰도록 안내한다. 기존 8종 가운데 `find`, `tree_check`, `bookmark_import`만 포함한다. `tree_tidy`, `tree_review`, `intro`, `more_videos`, `import_sort`는 기록 변경 또는 외부 자료 전송 범위와 복원 방법을 검증하는 다음 단계로 둔다. 지우기·공개 전환·공유 생성·댓글·신고·팔로우, 복원이 보장되지 않은 트리·순간 편집도 다음 단계다. 기존 기능 자체를 끄거나 2단계 목록의 동작을 이미 안전하게 실행할 수 있다고 뜻하지 않는다.

### 1단계 인자 Schema

아래 여덟 도구 외의 12종은 모두 `{"type":"object","properties":{},"required":[],"additionalProperties":false}`다. `tree_check`의 현재 트리는 모델 인자가 아니라 화면에서 확인한다. `__visible_alias__`는 예시 표식이며, 실제 선언 때 화면에 보이는 공개 카드의 요청별 별칭으로만 바꾸고 표식은 제거한다. 해당 화면이나 공개 대상이 없으면 도구를 선언하지 않는다. 화면별 값과 사용자 선택으로 받는 설정 값은 외부 도구 인자가 아니다. 조사 자료 표의 이전 스키마가 아래와 다르면 **이 1단계 스키마가 우선**이다.

```json
{
  "open_screen": {"type":"object","properties":{"screen":{"enum":["home","explore","shelf","tree","board","book","map"]}},"required":["screen"],"additionalProperties":false},
  "find": {"type":"object","properties":{"query":{"type":"string","minLength":1,"maxLength":300}},"required":["query"],"additionalProperties":false},
  "search_explore": {"type":"object","properties":{"query":{"type":"string","minLength":1,"maxLength":300}},"required":["query"],"additionalProperties":false},
  "read_comments": {"type":"object","properties":{"target":{"enum":["selected","__visible_alias__"]}},"required":["target"],"additionalProperties":false},
  "search_my_moments": {"type":"object","properties":{"query":{"type":"string","minLength":1,"maxLength":300}},"required":["query"],"additionalProperties":false},
  "turn_book_page": {"type":"object","properties":{"direction":{"enum":["previous","next"]}},"required":["direction"],"additionalProperties":false},
  "move_tree_view": {"type":"object","properties":{"action":{"enum":["left","right","up","down","zoom_in","zoom_out","home","fit"]}},"required":["action"],"additionalProperties":false},
  "control_map_flight": {"type":"object","properties":{"action":{"enum":["start","previous","next","finish","pause"]}},"required":["action"],"additionalProperties":false}
}
```

`pause`는 기존 재생 단추의 멈춤·계속 전환이다. 검색어는 사용자가 말한 값만 받고 기기 내 검색 결과를 외부에 반환하지 않는다.

### 화면별 선언 상한

각 값은 공통 12개와 화면별 추가를 합친 **최대 선언 수**다. 실제로는 조건에 맞지 않는 선언을 빼므로 더 적다. 다른 기존 도구 5종은 위에서 제외했으므로 몰래 더하지 않는다. 둘 이상의 화면을 합쳐 보내지 않고, 위에 열린 판 하나를 우선한다.

| 화면 | 추가 선언 | 합계 상한 |
|---|---|---:|
| 첫 화면 | `bookmark_import` | 13 |
| 둘러보기 트리 | 없음 | 12 |
| 둘러보기 순간 | 없음 | 12 |
| 서재 | `bookmark_import` | 13 |
| 트리 | `tree_check`, `move_tree_view`, `bookmark_import` | 15 |
| 보드 | `tree_check` | 13 |
| 책 | `tree_check`, `turn_book_page`, `change_book_spread` | 15 |
| 지도 | `tree_check`, `control_map_flight`, `set_map_view` | 15 |
| 순간 자세히 | `tree_check` | 13 |
| 설정 | `set_theme` | 13 |

요청당 32개를 넘기지 않으며 중복 이름은 한 번만 센다. 선언 조건이 불확실한 경우 해당 선언을 빼고 안내한다. 확인된 설정 복원 수단과 서버의 소유권·판 번호 검증이 없으면 ② 동작을 활성화하지 않는다.

### 하네스·개인정보 경계

하네스의 [화면 문맥과 도구 계약](assist-harness.md)을 기준으로 한다. 응답 `tool_call`은 0~1개이며 `profile_version`은 `lovetree.assist.v1`이다. 다른 버전·중복 호출·선언 밖 도구·잘못된 인자는 실행하지 않는다. 유효한 제안도 실행 직전 화면·대상·소유권을 재확인한다. 화면에 보인다는 사실만으로 비공개 트리의 내용을 외부에 보낼 수 없다. 도구 출력은 화면 동작의 성공·실패만 제한적으로 전달하고 비공개 내용이나 수량을 포함하지 않는다.

## 공유 생성과 공개 상태 확인

**판정: 맞음.** 인증된 공유 생성 요청은 `server/share-service.js:620`에서 생성 함수로 간다. 함수는 요청자의 작업공간에서 트리를 투영하고(`:249`–`:255`) 미리보기 토큰을 검증한 다음(`:325`–`:350`), 결과가 `created`이고 공개 설정 저장소가 주입된 경우 트리 공개 상태를 `public`으로 바꾼다(`:351`–`:354`). `replayed` 분기에서는 그 쓰기를 다시 하지 않는다. 서버는 `201`과 `share`·`preview`를 반환하지만(`:358`, `:620`), `shareSummary`와 공개 트리 투영에는 트리 공개 상태 필드가 없다(`:84`–`:85`, `server/public-projection.js:152`–`:166`). `discoverable`은 별도의 공유 소개 표시로 트리의 공개 상태와 같지 않다. 이는 정적 코드 확인이며 실제 운영 계정·DB에는 접근하지 않았다.

비공개 트리의 공유 의도와 공개 전환 영향은 별도 확인이 필요하다. [별도 이슈 초안](share-visibility-issue-draft.md)을 작성했으며 실제 이슈를 게시한 것은 아니다.
