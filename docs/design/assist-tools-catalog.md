# AI 도우미 도구 목록 — 조사 중

이 문서는 조사 초안이며 전체 목록이 아니다. 화면별 동작, 서버 경로, JSON Schema와 위험도 확인을 마친 뒤에만 구현 기준으로 사용한다. 기준: 새로 받은 main `b4bed14e44eb23386f4cb38dc7d2de5d262aa930`.

## 확인 원칙

- ① 읽기·이동은 바로, ② 되돌릴 수 있는 내 자료 변경은 한 번 확인과 되돌리기, ③ 되돌리기 어렵거나 남에게 보이는 변경은 내용 미리보기와 두 번 확인, ④ 탈퇴·결제·계정 보안은 도우미가 실행하지 않고 안내만 한다.
- 삭제 도구는 #2703 휴지통 설계와 연계하며 영구 삭제를 실행하지 않는다. #2703은 아직 병합 여부를 확인해야 한다.
- 도구는 기존 화면·서버 권한과 판 번호 검사를 우회하지 않는다. 제안 이름과 인자는 계약이 아니라 검토 초안이다.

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

| 묶음 | 제안 이름·하는 일 | 현재 함수·경로 | 인자 JSON Schema 초안 | 화면 | 위험·확인 |
|---|---|---|---|---|---|
| 담기 | `add_moment` — 순간 담기 | `domain.mjs:773; shell/panels.mjs:890` | `{"type":"object","properties":{"tree":{"type":"string"},"title":{"type":"string"}},"required":["tree","title"],"additionalProperties":false}` | 트리·순간 | 2 |
| 담기 | `quick_add` — 빠른 담기 | `domain.mjs:923; shell/quick-add.mjs:20` | `{"type":"object","properties":{"url":{"type":"string"},"tree":{"type":"string"}},"required":["url","tree"],"additionalProperties":false}` | 첫 화면·트리 | 2 |
| 담기 | `import_bookmarks` — 북마크 영상 가져오기 | `bookmark-import.mjs:458; shell/bookmark-import.mjs:885` | `{"type":"object","properties":{"tree":{"type":"string"}},"required":["tree"],"additionalProperties":false}` | 가져오기 | 2 |
| 순간 | `edit_moment` — 제목·메모·감정·태그·영상·구간 수정 | `domain.mjs:780; shell/panels.mjs:890` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"},"patch":{"type":"object"}},"required":["tree","moment","patch"],"additionalProperties":false}` | 순간 자세히 | 2 |
| 순간 | `reparent_moment` — 이전 순간·관계 변경 | `domain.mjs:845; shell/panels.mjs:903` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"},"parent":{"type":"string"}},"required":["tree","moment","parent"],"additionalProperties":false}` | 순간 자세히 | 2 |
| 순간 | `move_moment` — 다른 트리로 이동 | `domain.mjs:958; shell/cleanup.mjs:504` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"},"target":{"type":"string"}},"required":["tree","moment","target"],"additionalProperties":false}` | 순간·정리 | 2 |
| 순간 | `link_moments` — 관련 순간 잇기 | `domain.mjs:1201; shell/panels.mjs:917` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"},"target":{"type":"string"}},"required":["tree","moment","target"],"additionalProperties":false}` | 순간 자세히 | 2 |
| 순간 | `unlink_moments` — 관련 순간 연결 해제 | `domain.mjs:1213; shell/panels.mjs:912` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"},"target":{"type":"string"}},"required":["tree","moment","target"],"additionalProperties":false}` | 순간 자세히 | 2 |
| 순간 | `trash_moment` — 순간을 휴지통으로 | `domain.mjs:859; shell/panels.mjs:971` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"}},"required":["tree","moment"],"additionalProperties":false}` | 순간 자세히 | 2 |
| 순간 | `undo_moment_delete` — 순간 삭제 되돌리기 | `domain.mjs:875; shell/panels.mjs:993` | `{"type":"object","properties":{"tree":{"type":"string"},"moment":{"type":"string"}},"required":["tree","moment"],"additionalProperties":false}` | 삭제 안내 | 2 |
| 트리 | `edit_tree` — 트리 이름·대상·표지·기본 보기 변경 | `domain.mjs:752; shell/panels.mjs:784` | `{"type":"object","properties":{"tree":{"type":"string"},"patch":{"type":"object"}},"required":["tree","patch"],"additionalProperties":false}` | 트리 관리 | 2 |
| 트리 | `edit_tree_blurbs` — 소개글·책 첫 글·공유 한 줄 수정 | `domain.mjs:738` | `{"type":"object","properties":{"tree":{"type":"string"},"patch":{"type":"object"}},"required":["tree","patch"],"additionalProperties":false}` | 트리 | 2 |
| 트리 | `trash_tree` — 트리를 휴지통으로 | `shell/panels.mjs:791` | `{"type":"object","properties":{"tree":{"type":"string"}},"required":["tree"],"additionalProperties":false}` | 트리 관리 | 2 |
| 트리 | `organize_moments` — 순간 묶음 이동·복사·새 트리로 정리 | `domain.mjs:1012; shell/cleanup.mjs:125` | `{"type":"object","properties":{"tree":{"type":"string"},"moments":{"type":"array","items":{"type":"string"}},"mode":{"type":"string"}},"required":["tree","moments","mode"],"additionalProperties":false}` | 정리 | 2 |
| 길 | `create_path` — 길 만들기 | `domain.mjs:445; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"tree":{"type":"string"},"title":{"type":"string"},"moments":{"type":"array","items":{"type":"string"}}},"required":["tree","title","moments"],"additionalProperties":false}` | 트리 | 2 |
| 길 | `trash_path` — 길을 휴지통으로 | `domain.mjs:455; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"tree":{"type":"string"},"path":{"type":"string"}},"required":["tree","path"],"additionalProperties":false}` | 트리 | 2 |
| 길 | `reorder_path` — 길의 순간 순서 바꾸기 | `domain.mjs:459; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"tree":{"type":"string"},"path":{"type":"string"},"moments":{"type":"array","items":{"type":"string"}}},"required":["tree","path","moments"],"additionalProperties":false}` | 트리 | 2 |
| 길 | `remove_path_moment` — 길에서 순간 빼기 | `domain.mjs:468; views/tree/tree-path-ui.mjs:12` | `{"type":"object","properties":{"tree":{"type":"string"},"path":{"type":"string"},"moment":{"type":"string"}},"required":["tree","path","moment"],"additionalProperties":false}` | 트리 | 2 |
| 찾기 | `search_my_moments` — 내 순간 검색 | `shelf-moment-search.mjs:74` | `{"type":"object","properties":{"query":{"type":"string"}},"required":["query"],"additionalProperties":false}` | 서재 | 1 |
| 찾기 | `play_path` — 길 재생 | `views/tree/tree-path-player.mjs:14` | `{"type":"object","properties":{"tree":{"type":"string"},"path":{"type":"string"}},"required":["tree","path"],"additionalProperties":false}` | 트리 | 1 |
| 공개 | `preview_share` — 공유 미리보기 | `share-api.mjs:19; server/share-service.js:614` | `{"type":"object","properties":{"tree":{"type":"string"}},"required":["tree"],"additionalProperties":false}` | 공유 | 1 |
| 공개 | `create_share` — 공유 링크 만들기 | `share-api.mjs:20; server/share-service.js:618` | `{"type":"object","properties":{"tree":{"type":"string"}},"required":["tree"],"additionalProperties":false}` | 공유 | 3 |
| 공개 | `set_tree_visibility` — 트리 공개·비공개 변경 | `share-api.mjs:46; shell/settings.mjs:258` | `{"type":"object","properties":{"tree":{"type":"string"},"visibility":{"type":"string"}},"required":["tree","visibility"],"additionalProperties":false}` | 트리 관리 | 3 |
| 공개 | `set_tree_discover` — 둘러보기 표시 변경 | `share-api.mjs:23` | `{"type":"object","properties":{"tree":{"type":"string"},"enabled":{"type":"boolean"}},"required":["tree","enabled"],"additionalProperties":false}` | 공유 설정 | 3 |
| 반응 | `favorite_tree` — 공개 트리 즐겨찾기 또는 해제 | `community-api.mjs:52; community-panel.mjs:550` | `{"type":"object","properties":{"share":{"type":"string"},"enabled":{"type":"boolean"}},"required":["share","enabled"],"additionalProperties":false}` | 둘러보기 | 3 |
| 반응 | `react_tree` — 공개 트리 반응 또는 취소 | `community-api.mjs:53; community-panel.mjs:579` | `{"type":"object","properties":{"share":{"type":"string"},"enabled":{"type":"boolean"},"kind":{"type":"string"}},"required":["share","enabled","kind"],"additionalProperties":false}` | 둘러보기 | 3 |
| 반응 | `react_moment` — 공개 순간 마음 또는 취소 | `community-api.mjs:87` | `{"type":"object","properties":{"share":{"type":"string"},"moment":{"type":"string"},"enabled":{"type":"boolean"}},"required":["share","moment","enabled"],"additionalProperties":false}` | 둘러보기 순간 | 3 |
| 반응 | `follow_person` — 공개자 팔로우 또는 취소 | `community-api.mjs:44` | `{"type":"object","properties":{"person":{"type":"string"},"enabled":{"type":"boolean"}},"required":["person","enabled"],"additionalProperties":false}` | 공개자 | 3 |
| 반응 | `add_comment` — 공개 댓글·답글 작성 | `community-api.mjs:57` | `{"type":"object","properties":{"share":{"type":"string"},"body":{"type":"string"}},"required":["share","body"],"additionalProperties":false}` | 둘러보기 | 3 |
| 반응 | `edit_comment` — 내 댓글 수정 | `community-api.mjs:90` | `{"type":"object","properties":{"comment":{"type":"string"},"body":{"type":"string"}},"required":["comment","body"],"additionalProperties":false}` | 둘러보기 | 3 |
| 반응 | `trash_comment` — 내 댓글을 휴지통으로 | `community-api.mjs:58; community-panel.mjs:645` | `{"type":"object","properties":{"comment":{"type":"string"}},"required":["comment"],"additionalProperties":false}` | 둘러보기 | 3 |
| 안내 | `report_share` — 공개 트리 신고 | `community-api.mjs:94` | `{"type":"object","properties":{"share":{"type":"string"},"reason":{"type":"string"}},"required":["share","reason"],"additionalProperties":false}` | 둘러보기 | 3 |
| 안내 | `report_moment` — 공개 순간 신고 | `community-api.mjs:96` | `{"type":"object","properties":{"share":{"type":"string"},"moment":{"type":"string"},"reason":{"type":"string"}},"required":["share","moment","reason"],"additionalProperties":false}` | 둘러보기 순간 | 3 |
| 안내 | `send_feedback` — 의견 보내기 | `feedback.mjs:17; server/feedback-service.js:517` | `{"type":"object","properties":{"body":{"type":"string"}},"required":["body"],"additionalProperties":false}` | 의견 판 | 3 |
| 설정 | `update_preferences` — 표시·홈 등 내 설정 변경 | `domain.mjs:368; shell/settings.mjs:311` | `{"type":"object","properties":{"patch":{"type":"object"}},"required":["patch"],"additionalProperties":false}` | 설정 | 2 |
| 계정 | `account_delete` — 계정 탈퇴 안내만 | `server/http.js:131; functions/_lib/proxy.js:115` | `{"type":"object","properties":{},"required":[],"additionalProperties":false}` | 설정 | 4 |

## 1단계 후보 (임시)

자주 찾고 내용을 고치는 흐름을 우선해 `search_my_moments`, `play_path`, `preview_share`, `add_moment`, `quick_add`, `edit_moment`, `reparent_moment`, `move_moment`, `link_moments`, `unlink_moments`, `edit_tree`, `edit_tree_blurbs`, `organize_moments`, `create_path`, `reorder_path`, `undo_moment_delete` 16개를 후보로 둔다. 편집·되돌리기 경계와 실제 화면·권한을 확인한 뒤 확정한다. 삭제는 휴지통 연결을 확인할 때까지 실행하지 않는다.

## 화면별 전달 묶음 (임시)

각 묶음은 현재 조사된 후보에서만 고른 임시안이다. 추가 조사로 바뀔 수 있으며 기존 하네스의 여덟 기능을 대체하지 않는다. 실제 전달 전 여덟 기능을 합쳐 중복 제거한 선언 수가 32개 이하인지 검증하고, 소유권·상태·공개 여부를 다시 검사한다. 사용할 수 없는 도구는 빼며 32개를 넘으면 우선순위 정책이 확정되기 전 전송을 막는다.

| 화면 | 화면별 후보 |
|---|---|
| 첫 화면 | `quick_add` |
| 둘러보기 트리 | `preview_share`, `favorite_tree`, `react_tree`, `follow_person`, `add_comment`, `report_share` |
| 둘러보기 순간 | `react_moment`, `follow_person`, `add_comment`, `report_moment` |
| 서재 | `search_my_moments`, `quick_add` |
| 트리 | `add_moment`, `search_my_moments`, `edit_tree`, `edit_tree_blurbs`, `create_path`, `reorder_path`, `play_path`, `organize_moments`, `preview_share` |
| 보드 | `add_moment`, `search_my_moments`, `organize_moments` |
| 책 | `add_moment`, `search_my_moments`, `edit_tree_blurbs` |
| 지도 | `add_moment`, `search_my_moments` |
| 순간 자세히 | `edit_moment`, `reparent_moment`, `move_moment`, `link_moments`, `unlink_moments` |
| 설정 | `update_preferences`, `account_delete`(안내만) |

## 결정이 필요한 사항

- 대표: 비공개 원문을 외부 모델에 보내지 않는 현행 원칙을 유지하면서, 보이는 대상의 별칭과 사용자가 명시한 변경값을 어느 범위까지 도구 인자로 허용할지.
- 대표: 공개·댓글·팔로우처럼 외부에 영향을 미치는 작업의 두 번 확인을 각 동작마다 강제할지, 관련된 여러 작업을 한 묶음으로 확인할지.
- Chat: 한 요청의 32개 제한에 기존 8개와 화면별 도구를 어떻게 합치고, 초과 시 기능을 감추지 않으면서 우선순위를 어떤 방식으로 적용할지.
- Chat: 도구 인자에 비공개 데이터·원본 ID를 싣지 않고 별칭을 로컬 대상에 바인딩하며, 재시도·중복 실행을 차단할 실행 계약을 어떻게 검증할지.

**검토 쟁점:** 삭제는 #2703에 순간·트리 등이 들어가더라도 모든 종류가 동시에 휴지통 지원되는 것은 아니다. 미지원 대상은 자동 삭제를 열지 않는다. 또한 `assist-harness.md` 2절은 내 비공개 내용도 자동 전송하지 않는다. 대화형 편집을 위해 원본 ID나 비공개 내용을 B14에 직접 보내는 것은 이 원칙의 예외 승인이 아니며, 러브트리 측 로컬 실행·승인·서버 권한 검증 설계가 필요하다.
