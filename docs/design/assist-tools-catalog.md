# 러브트리 4.1 도우미 도구 목록 — 전체 화면 동작

#2720의 2026-12-15 결정을 기준으로, 사용자가 4.1 화면에서 할 수 있는 일을 단위로 정리했다. 기존 후보의 이름을 유지하고, 메뉴를 여는 일과 실제로 저장·공개하는 일을 나눴다. 이 표는 화면 연결과 안전 조건을 정한 설계 자료다. 모든 행이 구현됐거나 한 요청에서 동시에 노출된다는 뜻은 아니다.

## 표를 읽는 법

- **화면**은 원래 조작이 있는 곳이다. 같은 결과를 내는 단추·터치·끌기·자판 조작은 함께 적었다. 공통 메뉴라도 현재 열린 판, 좁은 화면의 더보기, 로그인·소유·방문 상태에 따라 실제 입구가 달라진다. 조건부·예시·숨김 항목은 화면에서 실제로 쓸 수 있을 때만 후보가 된다.
- **함수(파일:줄)**는 저장소 루트 기준이다. 이름 없는 처리기는 `onclick`, `click`, `keydown`, `submit` 등 이벤트나 콜백으로, 고정 링크는 `href`로 표시한다. 여러 위치는 입구·처리·저장 또는 각 화면의 대체 경로다. 해당 함수 전체를 무조건 호출하거나 접근 제한을 건너뛰라는 뜻이 아니다. ④의 위치는 사용자 안내 근거일 뿐이다.
- **대상**의 빗금은 택일이다. `selected`는 사용자가 지금 선택한 한 건, `current_tree`는 명시적으로 열어 둔 내 트리 한 건이다. 둘 다 기기 안에서만 실제 대상을 찾는다. **보이는 별칭**은 이번 요청의 공개 화면 문맥에 포함된 해당 종류의 항목만 가리킨다. **없음**이면 대상 속성 자체를 받지 않는다.
- 여러 항목·부모·도착 트리·상대 순간·길·댓글·공유 건은 화면에서 사용자가 직접 고른다. 같은 선택을 두 대상에 중복 대입하거나 트리에서 임의의 링크·순간을 추정하지 않는다. 별칭은 요청 종료와 함께 폐기한다. 예약어 충돌 시 재발급하고, 선택이 없거나 범위·순서·소유자·판이 달라지면 멈춰 다시 고르게 한다.

### 인자와 개인정보 경계

- 공통 인자는 닫힌 객체다. 대상 없음의 기본형은 `{"type":"object","properties":{},"required":[],"additionalProperties":false}`다. 대상이 있으면 `target` 하나를 필수 문자열로 추가한다. 예를 들어 열린 내 트리만 받는 형식은 `{"type":"object","properties":{"target":{"type":"string","enum":["current_tree"]}},"required":["target"],"additionalProperties":false}`다.
- `target.enum`은 행에서 허용한 참조만 사용한다. 별칭 자리에는 이번 요청에서 검증된 실제 별칭만 넣는다. ‘보이는 별칭’이라는 설명이나 임시 표식을 그대로 보내지 않는다. 쓸 수 있는 참조가 없으면 호출하지 않는다. 비공개 선택 여부와 저장값은 선언이나 오류 내용으로도 드러내지 않는다.
- **인자**의 `로컬:` 뒤는 사용자가 화면에서 고르거나 입력·검토하는 값이다. 도구가 받을 자유 입력 필드가 아니다. `없음`은 대상 이외 추가 입력이 없다는 뜻이다. 묶음별로 명시한 화면·방향·동작 같은 고정 선택값만 열거형으로 허용한다. 알려지지 않은 속성, 임의 변경 객체, 원본 ID, 실행 경로, 파일 경로, 좌표, 주소, 확인 완료 표시는 받지 않는다.
- 제목·메모·감상·꼬리표·검색어·링크·파일·초안·댓글·목록·비공개 개수·이전 대화를 자동 전송하지 않는다. 새 값은 로컬 입력판에서 받고, 부분 수정은 로컬에서 원래 값과 합친다. 후보·검색 결과·실패 상세는 사용자 화면에서만 보여 준다. 외부 조회·번역·제안은 보내려는 항목과 수신처를 보여 주고 사용자가 정한 범위만 별도 동의 후 보낸다. 기기에서 자료를 읽거나 다른 곳에 복사하는 권한도 대신 수락하지 않는다.
- [도우미 하네스](assist-harness.md)의 요청별 선언 상한과 응답당 한 번 이하의 선택을 지킨다. 해당 화면·권한의 후보만 선언하고 실제 열린 판과 세부 입구는 실행 전에 다시 확인한다. 이름·버전·인자·호출 수를 검증하고, 여러 단계로 이어지는 동작도 다음 승인 없이 연쇄 실행하지 않는다.

### 안전 등급

- **① 바로** — 조회·이동·재생·입력판 준비만 한다. 읽음 표시, 선호 저장, 입력 폐기, 공개 전환이 딸려 오면 그 부분은 분리한다. 분리할 수 없으면 바로 실행하지 않는다.
- **② 확인 + 되돌리기** — 바뀔 대상·범위·전후 차이를 기기에서 확인 카드로 보여 준다. 본인이 확인한 뒤에만 저장하고, 저장 결과와 되돌리는 방법을 안내한다. 설정은 이전 값과 미설정 여부, 편집은 바뀐 원래 값, 정리는 실행 기록, 새 기록은 생성된 범위를 확보한다. 복구 가능성을 입증하지 못하면 중단한다.
- **③ 미리보기 + 두 번 확인** — 남에게 보이는 변경, 공유·복사·게시·발송·반응·신고와 취소, 되돌리기 어려운 처리가 해당한다. 보이는 내용·상대·범위·회수 한계를 미리 보고 **내용 확인 → 최종 실행 확인**을 각각 받는다. 취소·변경 시 두 확인을 모두 무효화한다. 전송된 사본까지 회수할 수 있다고 안내하지 않는다.
- **④ 안내만** — 탈퇴·복구·로그인·결제·계정 보안은 위치와 절차만 설명한다. 복구 수단이 없는 삭제나 영구 삭제도 실행하지 않는다. ④는 실행 도구가 아니다.
- **지우기는 30일 휴지통으로만** 처리한다. 변경 대상이 공개 중이거나 공개 결과에 영향을 주면 ②라도 ③을 추가 적용한다. ③을 받았더라도 휴지통·권한·복원 제한은 해제되지 않는다. 공개 범위나 복구 여부가 불명확하면 실행하지 않는다.
- 실행 직전에 현재 회원·소유권·쓰기 가능 여부·기록 버전·선택·영향 범위를 재검사한다. 방문·예시 화면에서 원본을 고치지 않는다. 담기는 공개 원본을 고치지 않고 내 트리에만 저장한다. 일부만 저장됐으면 완료 범위와 실패 범위를 구분하고, 결과를 확인하기 전 재시도하지 않는다.

## 첫 묶음과 다음 단계

기초표의 **467개**는 서로 다른 화면 동작이다. 한 도구가 `action` 등으로 여러 동작에 연결되므로 선언 이름과 구분한다. 첫 묶음은 **89개 선언**(① 이동·열기·조회 82개, ② 쓰기 6개, ④ 안내 1개)이다. 쓰기는 공개 중인 트리에서 ③으로 올리고, 다른 트리로 옮길 때는 목적지가 공개일 수 있어 항상 ③으로 다룬다. 공개 전환·공유 링크 발행 자체는 포함하지 않는다.

- 첫 묶음과 대응하는 후보 205개: ① 입구·목록 이동 포함 198개, ② 쓰기 6개, ④ `account_help` 1개. 같은 입구를 여러 곳에서 열어도 후보는 한 번만 센다. 나머지는 다음 단계 242개와 별도 안내 전용 20개다. 안내 전용은 차기 실행 수에 넣지 않는다.
- ①은 제안에서 사용자가 해당 입구를 누르면 실행한다. 한 건을 고르지 않은 목록은 초점만 옮긴다. 읽음·저장·공개·복사·전송·입력 폐기·외부 이동·기기 권한이 따라오는 단추는 그 동작을 대신 누르지 않는다. 예를 들어 내 소식·공유·원본·첫 여정 제출·전체 화면은 해당 단추까지 안내한다. 숨김, 모달 뒤, 다른 화면, 대상 없음은 실패로 돌려 다시 고르게 한다. 새 값이나 대상 선택을 대신하는 기능까지 구현했다는 뜻은 아니다.
- ②는 사용자 기기에서 제목·메모, 목적지, 링크·부모, 상대 순간, 길 제목·순서를 받는다. 길은 비공개로 만들며 감상·감정은 기존 편집 판에서 다룬다. 저장 직전 재검사하고 서버 확인 뒤에만 되돌리기를 표시한다. 공용 알림은 10초 이상 표시하며 포인터와 초점이 모두 벗어나야 다시 흐른다. 지우기는 마지막 순간·복구 충돌·휴지통 용량 부족을 미리 막고 서버 보관분으로만 복원한다. 링크 담기와 길 만들기도 취소에 필요한 보관 공간을 먼저 계산하고, 되돌리기 직전 저장된 새 식별자와 회원 원본으로 다시 검사한다.
- 설정은 기존 `LT_ASSIST_SCREEN_CONTEXT_ENABLED=1`과 새 `LT_ASSIST_TOOL_EXECUTION_ENABLED=1`을 함께 사용한다. 새 설정은 기본 꺼짐이다. 화면·서버·프록시를 함께 배포하며 새 자료 구조 이관은 없다. `lovetree.assist.v1`의 자유 질문 한 번에 선언 32개 이하, 완료 응답의 `tool_call`은 0~1개다. 서버는 공개 자료에서 다시 만든 문맥과 등록표로만 선언한다. 브라우저에서 보낸 임의 스키마나 제안문은 실행 근거가 아니다.

### 화면별 선언 상한

각 행은 소유·쓰기 권한을 모두 가진 경우의 상한이다. 아래 선언표의 화면 열에서 해당 코드를 포함한 행 전체가 그 묶음이다. 둘러보기는 트리·순간에 같은 묶음을 보내며 대상 종류와 실제 열린 탭을 다시 대조한다. 부속 보기는 기본 화면 묶음에 더하지 않고 **대체**한다. 설정이 꺼졌거나 문맥·버전 검증 실패, 크기 초과 시 실행하지 않는다.

| 화면 | 코드 | 선언 수 |
|---|---|---:|
| 첫화면 | `home` | 18 |
| 둘러보기 | `explore` | 17 |
| 서재 | `shelf` | 20 |
| 트리 | `tree` | 31 |
| 보드 | `board` | 24 |
| 책 | `book` | 27 |
| 지도 | `map` | 29 |
| 순간상세 | `moment` | 29 |
| 설정 | `settings` | 17 |
| 조건부 그래프 | `graph` | 3 |
| 첫 여정 | `journey` | 3 |

### 선언명 → 화면 동작

모든 인자는 위의 닫힌 객체 규칙을 따른다. 인자 열의 각 키는 필수 문자열이고 괄호 안은 가능한 값 전부다. `별칭`은 해당 종류의 보이는 공개 항목만 대입한다. `본인`은 소유권이 있어야 하며 쓰기는 편집 권한도 필요하다. `—`는 빈 객체다. 이 표는 실제 호출 규격이며, 아래 기초표의 대상·로컬 입력은 각 화면에서 최종적으로 선택해야 하는 값이다. 도구 인자가 없는 입구는 현재 판의 선택을 쓰거나 직접 선택할 위치로 이동한다. 각 후보의 기존 함수와 줄은 기초표에서 같은 이름을 찾는다.

| 선언 | 화면 | 권한 | 등급 | 인자 | 대응 후보 |
|---|---|---|---|---|---|
| `edit_moment` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(selected, moment 별칭) | `edit_moment` |
| `move_moment` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(selected, moment 별칭) | `move_moment` |
| `add_moment` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(current_tree) | `add_moment` |
| `link_moments` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(selected, moment 별칭) | `link_moments` |
| `create_path` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(current_tree) | `create_path` |
| `trash_moment` | tree, board, book, map, moment | 본인·편집 | ②→③ | target(selected, moment 별칭) | `trash_moment` |
| `account_help` | settings | 기본 | ④ | topic(withdraw, billing, security) | `account_help` |
| `open_screen` | home, explore, shelf, tree, board, book, map, moment, settings, graph, journey | 기본 | ① | screen(home, explore, shelf, tree, board, book, map) | `open_screen` |
| `select_explore_tab` | explore | 기본 | ① | tab(trees, moments) | `select_explore_tab` |
| `open_search` | explore | 기본 | ① | — | `open_search` |
| `search_explore` | explore | 기본 | ① | — | `search_explore` |
| `open_favorites` | explore | 기본 | ① | — | `open_favorites` |
| `open_public_visit` | explore | 기본 | ① | target(selected, tree 별칭) | `open_public_visit`, `open_tree_preview` |
| `open_public_owner` | explore | 기본 | ① | target(selected, tree 별칭) | `open_public_owner`, `open_person_shelf` |
| `read_comments` | explore | 기본 | ① | target(selected, tree 별칭) | `read_comments` |
| `read_moment_comments` | explore | 기본 | ① | target(selected, moment 별칭) | `read_moment_comments` |
| `set_explore_sort` | explore | 기본 | ① | sort(newest, popular) | `set_explore_sort` |
| `open_explore_panel` | explore | 기본 | ① | action(more, stages, scope, region, display, all_trees, following, favorite_trees, artist_list, tree_picker, owner, visit, person, size, info, restart, menu) | `open_explore_panel`, `open_moment_tree_picker`, `open_moment_owner_menu`, `restart_explore_moments`, `load_more_trees`, `switch_favorite_tab`, `set_tree_feed_scope`, `resize_explore_moment` |
| `step_explore_moment` | explore | 기본 | ① | direction(previous, next) | `step_explore_moment` |
| `set_explore_moment_playback` | explore | 기본 | ① | action(auto_next, sound) | `set_explore_moment_playback` |
| `open_explore_moment` | explore | 기본 | ① | target(selected, moment 별칭) | `open_explore_moment` |
| `open_same_moment` | explore | 기본 | ① | target(selected, moment 별칭) | `open_same_moment` |
| `open_guide` | home, settings | 기본 | ① | — | `open_guide` |
| `open_feedback` | home, settings | 기본 | ① | — | `open_feedback` |
| `open_notices` | home, settings | 기본 | ① | — | `open_notices` |
| `open_assist` | home, settings | 기본 | ① | — | `open_assist` |
| `open_shell_menu` | home, settings | 본인 | ① | menu(account, more) | `open_menu` |
| `open_settings` | home, explore, shelf, tree, board, book, map, moment, settings | 본인 | ① | — | `open_settings` |
| `open_settings_section` | home, settings | 본인 | ① | section(screen, profile, handle, records, account, data, write, share, blocked, hidden, follows, translation, usage, advanced, reactions, policy) | `open_settings_section`, `open_policies`, `open_follows`, `open_blocks`, `open_viewer_hides`, `view_storage_usage` |
| `open_my_journal` | home, settings | 본인 | ① | — | `open_my_journal` |
| `open_my_posts` | home, settings | 본인 | ① | — | `open_my_posts` |
| `open_updates` | home, settings | 기본 | ① | — | `open_updates` |
| `list_shares` | shelf, tree, board, book, map | 본인 | ① | — | `list_shares` |
| `open_my_news` | home, settings | 본인 | ① | — | `open_my_news` |
| `open_assets` | settings | 본인 | ① | — | `open_assets` |
| `open_trash` | settings | 본인 | ① | — | `open_trash` |
| `bookmark_import` | home, shelf, tree | 본인 | ① | — | `bookmark_import` |
| `open_playlist_import` | home, shelf, tree | 본인 | ① | — | `open_playlist_import` |
| `open_write` | home, shelf, tree, board, book, map, moment | 본인 | ① | — | `open_write` |
| `open_write_tab` | shelf, tree, settings | 본인 | ① | tab(easy, find, detailed) | `open_write` |
| `select_tree` | shelf, tree, board, book, map | 본인 | ① | target(selected, tree 별칭) | `select_tree` |
| `open_tree_panel` | shelf, tree, board, book, map | 본인 | ① | action(picker, manage, cleanup, tags, moments) | `open_tree_panel`, `open_tree_menu`, `open_tree_manager`, `open_cleanup`, `open_tag_manager`, `open_home_moments` |
| `search_my_moments` | shelf | 본인 | ① | — | `search_my_moments`, `open_moment_search` |
| `open_connections` | tree, map, moment | 기본 | ① | — | `open_connections` |
| `open_first_journey` | home, shelf | 본인 | ① | — | `open_first_journey` |
| `move_map_view` | map | 기본 | ① | action(zoom_in, zoom_out, overview, previous, next, last) | `move_map_view` |
| `focus_map_first` | map | 기본 | ① | — | `focus_map_first` |
| `select_map_group` | map | 기본 | ① | — | `select_map_group` |
| `play_map_path` | map, moment | 기본 | ① | — | `play_map_example` |
| `choose_map_play_branch` | map | 기본 | ① | — | `choose_map_play_branch` |
| `control_map_flight` | map | 기본 | ① | action(start, previous, next, finish, pause, open) | `control_map_flight`, `open_flight_moment` |
| `move_board_view` | board | 기본 | ① | action(zoom_in, zoom_out, fit) | `move_board_view` |
| `control_board_playback` | board, moment | 기본 | ① | action(start, from_selected, previous, next, toggle, restart, open, close) | `control_board_playback`, `enter_board_scene` |
| `move_tree_view` | tree | 기본 | ① | action(left, right, up, down, zoom_in, zoom_out, home, fit) | `move_tree_view` |
| `step_tree_moment` | tree, moment | 기본 | ① | direction(previous, next) | `step_tree_relation` |
| `toggle_tree_branch` | tree, moment | 기본 | ① | target(selected, moment 별칭); action(expand, collapse) | `toggle_tree_branch` |
| `focus_frame_moments` | board, map | 기본 | ① | — | `open_wide_moment`, `choose_mobile_moment` |
| `open_selected_moment` | tree, board, map | 기본 | ① | target(selected, moment 별칭) | `open_selected_moment`, `focus_map_node` |
| `select_path` | tree, moment | 기본 | ① | action(select, unpin, previous, next) | `select_path`, `scroll_paths` |
| `play_path` | tree, moment | 기본 | ① | — | `play_path` |
| `control_path_playback` | tree, moment | 기본 | ① | action(close, previous, next, toggle, restart, retry, select) | `control_path_playback`, `jump_path_moment` |
| `move_shelf` | shelf | 기본 | ① | direction(previous, next) | `move_shelf` |
| `open_shelf_book` | shelf | 기본 | ① | action(focus, open, close, back) | `open_shelf_book`, `return_to_shelf` |
| `select_shelf_recent` | shelf | 기본 | ① | — | `open_recent_shelf_moment` |
| `turn_shelf_page` | shelf | 기본 | ① | direction(previous, next) | `turn_shelf_page` |
| `open_book_index` | book | 기본 | ① | — | `open_book_index` |
| `open_book_branch` | book | 기본 | ① | — | `open_book_branch` |
| `select_book_chapter` | book, shelf | 기본 | ① | — | `select_book_chapter` |
| `select_book_branch` | book | 기본 | ① | — | `select_book_branch` |
| `control_book_playback` | book | 기본 | ① | action(open, reel, previous, next, toggle, restart, retry, select, close) | `control_book_playback`, `start_book_playback`, `start_book_reel`, `jump_book_playback` |
| `open_book_first` | book | 기본 | ① | — | `jump_book_start` |
| `turn_book_page` | book | 기본 | ① | direction(previous, next) | `turn_book_page` |
| `open_frame_entry` | tree, board, book, map, moment, shelf | 기본 | ① | action(title, tag, back, wide, mobile, fullscreen, cards, expand, seek, choose, photo_previous, photo_next) | `open_title_editor`, `open_tag_input`, `return_from_tree_title`, `open_wide_moment`, `choose_mobile_moment`, `seek_board_playback`, `step_media`, `focus_accessible_card`, `set_fullscreen`, `expand_media` |
| `open_check_finding` | tree, board, book, map, moment | 본인 | ① | target(selected, moment 별칭); action(moment, cleanup, move) | `open_check_finding` |
| `open_home_control` | home, moment | 기본 | ① | action(moments, recent, floating, choose, previous, next, tree, book, board, map, more, stages, guide, first, start, explore) | `open_home_moments`, `open_home_card`, `choose_home_card`, `step_home_moment`, `open_home_connection`, `open_home_view`, `open_home_more`, `open_other_stage`, `show_first_tree_guide`, `open_guide_action` |
| `open_shelf_control` | shelf | 기본 | ① | action(new_tree, manage, recent, search, more) | `open_new_tree`, `open_shelf_menu`, `open_recent_shelf_moment`, `search_shelf`, `more_my_moments` |
| `open_tree_control` | tree, moment | 기본 | ① | action(book, board, map, reflection, why, gift, ornament, story, segment, source, path, paths) | `open_tree_detail_view`, `open_story_editor`, `open_path_form`, `open_path_segment_editor`, `open_source`, `select_path`, `expand_path_reflection`, `expand_tree_relation`, `expand_tree_gift`, `focus_preview_tree` |
| `open_board_control` | board, moment | 기본 | ① | action(tools, more, previous, next, map, viewer, connections) | `open_board_tools`, `open_board_more`, `open_board_route`, `open_board_map`, `open_board_viewer`, `open_board_connection` |
| `open_book_control` | book, moment | 기본 | ① | action(flow, spreads, branch_search, more, edit, viewer, next, other, note, video) | `open_book_moment_menu`, `open_book_editor`, `open_book_viewer`, `open_next_moment`, `open_book_tree`, `expand_book_text`, `expand_embedded_video`, `set_book_toc_view`, `search_book_branch` |
| `open_map_control` | map, moment | 기본 | ① | action(connect, pair, help, detail_help, title, groups, more, viewer, book, connections) | `open_map_help`, `open_map_more`, `open_map_book`, `open_map_connection`, `open_map_viewer`, `open_map_groups`, `expand_map_title`, `toggle_map_connect`, `select_map_pair` |
| `navigate_graph` | graph | 기본 | ① | action(walk, more, filter, hub, moment) | `walk_graph`, `more_graph_fans`, `filter_graph`, `select_graph_hub`, `select_graph_moment` |
| `step_journey` | journey | 기본 | ① | action(back, next, skip, steps) | `step_journey` |
| `open_graph_tag_suggestions` | graph | 기본 | ① | — | `open_graph_tag_suggestions` |
| `open_journey_book` | journey | 기본 | ① | — | `open_journey_book` |
| `open_toolbar_more` | tree, board, book, map, moment, shelf | 기본 | ① | — | `open_toolbar_more` |
| `open_move_picker` | tree, board, book, map, moment | 본인 | ① | target(selected, moment 별칭) | `open_move_picker` |
| `open_moment_editor` | tree, board, book, map, moment | 본인 | ① | target(selected, moment 별칭) | `open_moment_editor` |
| `open_panel_entry` | home, explore, settings, shelf, tree, board, book, map, moment | 기본 | ① | action(media, refine, new_share, asset, news, duplicate, scout, imported, share, share_link, visit_tree, visit_moment, reply, related, reaction, feed_add, feed_tree, find, scenes, parent, record, resize, suggestions, fold, owner_all, connection, results, editor_expand, updates_back, updates_page, updates_expand, share_past, shares_more, import_more, exit, person_more, owner_back, favorite_more, comments_more, note, clear_news, read_more) | `open_asset`, `open_news_target`, `open_duplicate`, `open_scout_duplicate`, `open_imported_book`, `open_share`, `open_share_link`, `open_visit_save`, `open_reply`, `open_related_tree`, `open_reaction_choices`, `open_feed_add`, `open_moment_tree`, `open_assist_find`, `jump_connection`, `change_editor_media`, `refine_quick_add`, `start_new_share`, `return_video_results`, `browse_updates`, `expand_past_shares`, `more_shares`, `resume_import`, `leave_visit`, `more_person_moments`, `filter_owner_moments`, `more_favorite_trees`, `more_comments`, `expand_moment_note`, `clear_news_filter`, `expand_editor_media`, `pick_scene`, `preview_moment_parent`, `record_from_preview`, `resize_assist`, `toggle_assist_suggestions`, `clear_owner_filter` |
| `open_cover_picker` | tree, board, book, map, moment | 본인 | ① | target(current_tree) | `open_cover_picker` |

### 다음 단계로 미룬 후보

목록 안의 고르기·입력·필터·재생 등 나머지 ①, 이후 편집 ②와 외부 노출 ③을 화면별로 정리했다. 각 화면에서 해당 메뉴나 판이 열릴 때만 기존 묶음을 교체하고 32개를 넘는 묶음은 내보내지 않는다. 일괄 정리·기록 전달은 [모아둔 순간 배치 계약](assist-batch-collected.md)을 따른다.

- 공통 이동·메뉴와 첫 화면(15): `close_panel`, `retry_screen`, `play_home_media`, `pin_home_moment`, `save_home_note`, `save_memory_note`, `hide_memory_day`, `reroll_home_card`, `snooze_first_tree_guide`, `filter_home_moments`, `reorder_tree_chips`, `select_home_moments`, `move_home_moments`, `undo_home_move`, `dismiss_tree_tips`
- 설정·내 파일·최근 지운 항목과 계정(36): `update_preferences`, `set_theme`, `set_cleanup_view`, `set_book_display`, `set_shelf_view`, `set_shelf_open_mode`, `set_home_motion`, `set_start_place`, `set_home_cards`, `set_home_moment`, `set_board_theme`, `set_network_default`, `set_page_turn`, `set_date_style`, `set_title_display`, `set_advanced`, `dismiss_install`, `edit_profile`, `reset_profile_form`, `edit_public_handle`, `set_quick_target`, `set_write_default`, `set_share_view`, `set_country`, `set_ai_reaction_scope`, `set_translation_language`, `filter_assets`, `attach_asset`, `upload_asset`, `cancel_upload`, `trash_asset`, `restore_trash`, `load_member_records`, `load_example`, `toggle_try_view`, `choose_handle_suggestion`
- 공지·새 소식·내 소식·의견(13): `read_notice`, `follow_notice_link`, `dismiss_notice`, `read_update_version`, `dismiss_update`, `open_sanction`, `appeal_sanction`, `send_feedback`, `followup_feedback`, `save_journal`, `mark_my_news_read`, `mark_my_posts_read`, `mark_updates_seen`
- 트리 관리·기록과 정리(31): `create_tree`, `edit_tree`, `set_tree_open_view`, `set_tree_cover`, `upload_tree_cover`, `pick_cover_scene`, `edit_tree_blurbs`, `trash_tree`, `undo_tree_delete`, `select_write_tab`, `reparent_moment`, `undo_moment_delete`, `restore_moment_draft`, `clear_moment_photo`, `capture_segment`, `set_segment_duration`, `loop_segment`, `add_custom_emotion`, `choose_cleanup_items`, `organize_moments`, `make_tree_from_moments`, `undo_organize`, `undo_move_moment`, `rename_tag`, `merge_tag`, `suggest_local_tags`, `add_moment_tags`, `edit_moment_fields`, `select_emotion`, `stage_moment_link`, `select_tag_suggestions`
- 첫 여정·쉬운 추가·검색과 초안(20): `resume_journey`, `start_journey`, `quick_add`, `paste_quick_link`, `intake_link`, `choose_quick_tree`, `star_quick_tree`, `search_videos`, `choose_video_result`, `skip_duplicate`, `continue_duplicate`, `open_scout`, `select_scout_suggestions`, `cancel_scout_draft`, `ask_scout`, `cancel_scout_question`, `apply_scout_answer`, `start_scout`, `retry_quick_save`, `select_scout_connection`
- 가져오기·도우미 판(24): `preview_bookmarks`, `preview_playlist`, `select_import_items`, `choose_import_target`, `set_import_grouping`, `edit_import_group`, `import_sort`, `import_bookmarks`, `import_playlist`, `retry_import`, `restart_import`, `ask_assist`, `stop_assist`, `retry_assist`, `cancel_assist_card`, `find`, `pick_assist_video`, `tree_check`, `tree_tidy`, `tree_review`, `intro`, `more_videos`, `select_assist_offer`, `search_from_assist`
- 공개와 공유(11): `set_share_entry`, `edit_share_line`, `preview_share`, `create_share`, `make_public_copy`, `set_tree_visibility`, `set_tree_discover`, `copy_share_link`, `copy_share_line`, `revoke_share`, `share_home_card`
- 둘러보기·검색·즐겨찾기(12): `clear_explore_search`, `set_explore_display`, `rotate_explore_cards`, `search_region`, `set_explore_region`, `favorite_country`, `retry_explore_feed`, `retry_tree_art`, `search_artist`, `favorite_artist`, `filter_by_artist`, `favorite_tree`
- 둘러보기 순간·사람·방문(13): `set_explore_moment_scope`, `set_moment_orientation`, `include_still_moments`, `toggle_moment_info`, `toggle_moment_preview`, `retry_person`, `copy_person_link`, `select_visit_items`, `save_visit_tree`, `save_visit_moment`, `save_feed_moment`, `copy_moment_share`, `set_moment_auto_next`
- 반응·댓글·번역·관계와 신고(20): `react_tree`, `react_moment`, `vote_stage`, `add_comment`, `edit_comment`, `translate_text`, `show_original_text`, `choose_translation_target`, `ask_translation`, `follow_person`, `unfollow_from_settings`, `undo_unfollow`, `block_owner`, `unblock_owner`, `hide_viewer_content`, `undo_viewer_hide`, `unhide_viewer_content`, `clear_viewer_hides`, `report_share`, `report_moment`
- 서재·책장과 책 미리보기(8): `filter_shelf`, `reset_shelf`, `open_shelf_news`, `resume_shelf`, `play_shelf_video`, `open_shelf_result`, `select_shelf_cover`, `show_shelf_manage`
- 트리·길·연결 이야기(7): `trash_path`, `peek_tree_moment`, `write_story_relation`, `pin_tree_chain`, `set_preview_tree_shape`, `set_preview_tree_top`, `remember_tree_view`
- 책·목차와 재생(5): `change_book_spread`, `set_book_magnifier`, `dismiss_story_tip`, `play_book_inline`, `open_video_playlist`
- 보드·카드·감상(11): `set_board_background`, `change_board_mode`, `dismiss_board_guide`, `set_board_order`, `move_board_card`, `undo_board_change`, `filter_board`, `preview_board_theme`, `choose_default_board_style`, `set_board_style`, `set_board_feeling`
- 지도·잇기와 조건부 그래프(10): `set_map_view`, `set_map_background`, `read_map_edge`, `clear_map_selection`, `inspect_map_edge`, `cancel_map_pair`, `reparent_on_map`, `link_on_map`, `undo_map_connect`, `return_to_map`
- 여러 화면에서 쓰는 상세·도구 줄과 입력(6): `play_media`, `retry_photo`, `undo_tag_toggle`, `dismiss_home_guide`, `set_assist_dock`, `adjust_assist_layout`

### 별도 안내 전용 후보

- 공통 이동·메뉴와 첫 화면(1): `reload_app`
- 설정·내 파일·최근 지운 항목과 계정(11): `install_app`, `purge_trash`, `export_backup`, `import_backup`, `clear_workspace_view`, `sync_recovery`, `login`, `logout`, `account_delete`, `account_restore`, `open_operations`
- 공지·새 소식·내 소식·의견(1): `trash_followup`
- 트리 관리·기록과 정리(3): `unlink_moments`, `discard_moment_draft`, `reset_moment_form`
- 첫 여정·쉬운 추가·검색과 초안(1): `discard_journey`
- 반응·댓글·번역·관계와 신고(1): `trash_comment`
- 지도·잇기와 조건부 그래프(1): `unlink_on_map`
- 여러 화면에서 쓰는 상세·도구 줄과 입력(1): `remove_moment_tag`

## 화면별 동작 기초표

### 공통 이동·메뉴와 첫 화면

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_screen` | 첫 화면·둘러보기·서재·트리·보드·책·지도 이동 | 공통 | 없음 | 로컬: 화면 선택 | ① | `add(public/v41/shell/navigation-menu.mjs:90)` · `show(public/v41/shell/navigation-menu.mjs:129)` · `goHome(public/v41/shell/home-link.mjs:27)` |
| `open_menu` | 더보기·계정 메뉴 펼치기 | 공통 | 없음 | 로컬: 메뉴 선택 | ① | `buildFoldMenu(public/v41/shell/navigation-menu.mjs:26)` · `openAccountMenu(public/v41/shell/header.mjs:430)` |
| `open_tree_menu` | 트리 목록 열기·탐색(↑·↓·Esc, 공통 메뉴는 Home·End 지원) | 트리·보드·책·지도 | 없음 | 없음 | ① | `openTreeMenu(public/v41/shell/tree-menu.mjs:139)` · `keydown(public/v41/views/tree-title.mjs:103)` · `keydown(public/v41/views/book/book-extra.js:762)` |
| `select_tree` | 트리 바꾸기, 현재 또는 지정 보기 유지 | 트리 메뉴·제목 | selected / 보이는 별칭 | 없음 | ① | `choose(public/v41/shell/tree-menu.mjs:90)` · `postViewMessage(public/v41/views/tree-title.mjs:97)` · `openBook(public/v41/views/book/book-extra.js:759)` |
| `close_panel` | 맨 위 판 닫기·Esc, 미저장 입력이 있으면 폐기하지 않고 중지 | 공통 | 없음 | 없음 | ① | `requestPanelClose(public/v41/shell/dialogs.mjs:199)` |
| `open_guide` | 사용법·첫 순간 안내 열기 | 공통·첫 화면 | 없음 | 없음 | ① | `openGuideFromMenu(public/v41/shell/settings-boot.mjs:71)` · `openGuide(v41/home.js:601)` |
| `open_policies` | 약관·개인정보 처리방침 열기 | 계정 메뉴·설정 | 없음 | 로컬: 고정 링크 선택 | ① | `href(public/v41/index.html:188)` · `addCopy(public/v41/shell/navigation-menu.mjs:175)` |
| `retry_screen` | 실패한 목록 다시 받기, 쓰기 재시도 제외 | 불러오기 오류 | 없음 | 없음 | ① | `onClick(public/v41/shell/stage-loading.mjs:92)` |
| `reload_app` | 새로 고침 안내, 미저장 내용 확인 | 불러오기 지연 | 없음 | 없음 | ④ | `onclick(public/v41/shell/stage-loading.mjs:130)` |
| `open_home_moments` | 순간 목록 열기, 메뉴에서는 현재 트리로 좁힘 | 첫 화면·트리 메뉴 | 없음 | 없음 | ① | `index(v41/home.js:574)` · `moments(public/v41/shell/tree-menu.mjs:105)` |
| `open_home_card` | 최근·떠 있는 카드 자세히 열기 | 첫 화면 | selected / 보이는 별칭 | 없음 | ① | `openHomeViewer(v41/home.js:476)` |
| `step_home_moment` | 앞뒤 이동(←·→), 아래 띠에서 골라 보기 | 첫 화면 자세히·순간 목록 | 없음 | 로컬: 방향 또는 카드 | ① | `stepHomeDetail(v41/home.js:486)` · `stepDetail(src/views/orbit.js:633)` |
| `play_home_media` | 미디어 재생 시작 | 첫 화면 자세히 | selected | 없음 | ① | `startEmbed(v41/home.js:468)` |
| `open_home_connection` | 이어진 순간으로 이동 | 첫 화면 자세히 | selected / 보이는 별칭 | 없음 | ① | `click(v41/home.js:493)` |
| `open_other_stage` | 같은 노래의 다른 무대 방문 | 첫 화면 자세히 | selected / 보이는 별칭 | 없음 | ① | `onclick(v41/home.js:401)` |
| `open_home_view` | 해당 순간의 책·보드·지도 또는 트리 열기 | 첫 화면 자세히 | selected / 보이는 별칭 | 로컬: 보기 선택 | ① | `openBook(v41/home.js:357)` · `onclick(v41/home.js:364)` · `onclick(v41/home.js:491)` |
| `open_home_more` | 원본·편집·담기·공유 등 더보기 열기 | 첫 화면 자세히·목록 | selected | 없음 | ① | `renderMoreMenu(v41/home.js:294)` · `onclick(src/views/orbit.js:760)` |
| `pin_home_moment` | 내 순간을 첫 화면에 걸기·내리기 | 첫 화면 자세히·목록 | selected / 보이는 별칭 | 로컬: 고정 여부 | ② | `toggle(v41/home.js:302)` · `toggle(src/views/orbit.js:726)` |
| `save_home_note` | 마음 한마디 바로 저장 | 순간 목록 자세히 | selected / 보이는 별칭 | 로컬: 메모 | ② | `saveMomentNote(src/views/orbit.js:791)` · `saveMomentNote(v41/home-actions.js:22)` |
| `save_memory_note` | 다시 본 소감 덧붙이기 | 첫 화면 기념 카드 | selected | 로컬: 소감 | ② | `saveMemoryNote(v41/home.js:189)` |
| `hide_memory_day` | 오늘의 기억 닫고 표시 선택 바꾸기 | 첫 화면 기념 카드 | selected | 없음 | ② | `dismissMemoryDay(v41/home.js:225)` |
| `choose_home_card` | 대표 카드 고르기 판 열기 | 첫 화면 | 없음 | 없음 | ① | `openRecentMenu(v41/home.js:667)` |
| `reroll_home_card` | 다른 카드 뽑기, 무작위 방식으로 바뀔 수 있음 | 첫 화면 | 없음 | 없음 | ② | `rerollHomeCard(v41/home.js:705)` |
| `show_first_tree_guide` | 접힌 안내 펼치기·입구 보기 | 첫 화면 첫 트리 안내 | 없음 | 없음 | ① | `click(v41/home-first-tree-guide.js:200)` |
| `snooze_first_tree_guide` | 나중에 보기 | 첫 화면 첫 트리 안내 | 없음 | 없음 | ② | `click(v41/home-first-tree-guide.js:178)` |
| `filter_home_moments` | 트리·꼬리표로 좁히기, 더 보기·해제·초기화 | 순간 목록 | 없음 | 로컬: 트리·꼬리표 선택 | ① | `onclick(src/views/orbit.js:973)` · `onclick(src/views/orbit.js:1078)` · `click(src/views/orbit.js:1081)` |
| `reorder_tree_chips` | 트리 필터 끌어 순서 바꾸기 | 순간 목록 | 없음 | 로컬: 칩 순서 | ② | `saveTreeChipOrder(src/views/orbit.js:1058)` |
| `select_home_moments` | 여러 개 고르기 모드와 개별 선택·해제 | 순간 목록 | 없음 | 로컬: 목록에서 선택 | ① | `onclick(src/views/orbit.js:975)` · `onclick(src/views/orbit.js:976)` |
| `move_home_moments` | 한 개·여러 개 이동(길게 누르기·끌기 포함) | 순간 목록·자세히 | selected | 로컬: 도착 트리 선택 | ② | `moveMoments(src/views/orbit.js:988)` · `moveMoments(src/views/orbit.js:1071)` |
| `undo_home_move` | 직전 이동 기록으로 출발 트리 복귀 | 순간 목록 | selected | 로컬: 직전 기록 대조 | ② | `moveMoments(src/views/orbit.js:996)` |
| `open_guide_action` | 새 기록 입력 또는 둘러보기 열기, 로그인은 사용자만 | 첫 화면 안내 | 없음 | 로컬: 입구 선택 | ① | `requestMoment(v41/home.js:617)` · `community(v41/home.js:618)` |
| `dismiss_tree_tips` | 첫 트리 안내 닫음 기록, 관리 판을 여는 것과 구별 | 첫 트리 도움말 | 없음 | 없음 | ② | `closeTreeTips(public/v41/shell/tree-tips.mjs:24)` · `writeTipsSeen(public/v41/shell/tree-tips.mjs:26)` |

### 설정·내 파일·최근 지운 항목과 계정

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_settings` | 설정 판 열기, 현재 선택값을 외부로 돌려보내지 않음 | 공통 | 없음 | 없음 | ① | `openAccountSettings(public/v41/shell/settings.mjs:36)` · `paintSettingsTab(public/v41/shell/settings.mjs:440)` |
| `update_preferences` | 표시 또는 쓰기 기본값 한 항목 변경, 임의 속성 묶음 금지 | 화면·기록 설정 | 없음 | 로컬: 아래 해당 설정 한 가지 | ② | `onclick(public/v41/shell/settings.mjs:519)` · `onclick(public/v41/shell/settings.mjs:526)` |
| `set_theme` | 테마 전환·선택 | 머리줄·화면 설정 | 없음 | 로컬: 표시된 테마 | ② | `toggleTheme(public/v41/shell/theme.mjs:82)` · `setTheme(public/v41/shell/settings-boot.mjs:39)` |
| `set_cleanup_view` | 정리 판 모양 | 화면 설정 | 없음 | 로컬: 카드·목록 | ② | `writeCleanupView(public/v41/shell/theme.mjs:22)` |
| `set_book_display` | 책과 목록 전환, 목록으로 열었다 닫으면 책 보기 저장 주의 | 화면 설정·책 안쪽 | 없음 | 로컬: 책·목록 | ② | `setBookDisplay(public/v41/shell/settings-runtime.mjs:62)` · `paintInlineBookDisplay(public/v41/views/book/book.js:488)` · `setItem(public/v41/views/book/book.js:460)` |
| `set_shelf_view` | 서재 배치 선택 | 화면 설정·서재 | 없음 | 로컬: 책장·회전식 | ② | `setShelfView(public/v41/shell/settings.mjs:347)` · `setShelfView(public/v41/shell/settings-runtime.mjs:67)` |
| `set_shelf_open_mode` | 서재 책을 누를 때 동작 | 화면 설정 | 없음 | 로컬: 미리보기·바로 열기 | ② | `setShelfOpenMode(public/v41/shell/settings-runtime.mjs:70)` |
| `set_home_motion` | 첫 화면 움직임 정지·재개 | 화면 설정 | 없음 | 로컬: 정지 여부 | ② | `paintScreenControls(public/v41/shell/settings.mjs:531)` |
| `set_start_place` | 시작 위치 정하기 | 화면 설정 | 없음 | 로컬: 이어 보기·첫 화면·서재 | ② | `onclick(public/v41/shell/settings.mjs:326)` |
| `set_home_cards` | 첫 화면의 카드 출처 변경 | 화면 설정 | 없음 | 로컬: 예시·인기·내 것·섞기 | ② | `onclick(public/v41/shell/settings.mjs:519)` |
| `set_home_moment` | 대표 카드 방식 바꾸기 | 화면 설정·첫 화면 | 없음 | 로컬: 최근·고정·오늘·무작위·직접 고른 트리 | ② | `onclick(public/v41/shell/settings.mjs:507)` · `setHomeMoment(v41/home.js:641)` |
| `set_board_theme` | 보드 기본 테마 | 화면 설정 | 없음 | 로컬: 자동·종이·밤 | ② | `saveBoardTheme(public/v41/shell/settings-boot.mjs:279)` |
| `set_network_default` | 지도 기본 보기 | 화면 설정 | 없음 | 로컬: 연결·태그·시간 | ② | `onclick(public/v41/shell/settings.mjs:318)` |
| `set_page_turn` | 책장 넘김 효과 | 화면 설정 | 없음 | 로컬: 종이·부드럽게 | ② | `onclick(public/v41/shell/settings.mjs:147)` |
| `set_date_style` | 날짜 표시 | 화면 설정 | 없음 | 로컬: 점·붙임표·긴 형식 | ② | `onclick(public/v41/shell/settings.mjs:334)` |
| `set_title_display` | 제목 표시 | 화면 설정 | 없음 | 로컬: 둘 다·내 제목·영상 제목 | ② | `setTitleDisplay(public/v41/shell/settings-boot.mjs:195)` |
| `set_advanced` | 고급 기능 표시 전환 | 화면 설정 | 없음 | 로컬: 켜기·끄기 | ② | `applyAdvanced(public/v41/shell/settings.mjs:550)` |
| `install_app` | 앱 설치·홈 화면 추가는 기기에서 직접 진행 | 설정·쉬운 추가 | 없음 | 없음 | ④ | `promptInstall(public/v41/shell/install-prompt.mjs:72)` |
| `dismiss_install` | 설치 권유 숨기기 | 쉬운 추가 | 없음 | 없음 | ② | `dismiss(public/v41/shell/install-prompt.mjs:82)` |
| `edit_profile` | 개인 표시 이름·색 저장, 공개 정보와 분리 | 프로필 설정 | 없음 | 로컬: 표시 이름·색 | ② | `onsubmit(public/v41/shell/settings.mjs:375)` |
| `reset_profile_form` | 기존 값 확인, 미저장 변경이 있으면 취소하지 않고 중단 | 프로필 설정 | 없음 | 없음 | ① | `fillProfileForm(public/v41/shell/settings.mjs:374)` |
| `edit_public_handle` | 공개 아이디 변경·추천 중 선택 | 프로필 설정 | 없음 | 로컬: 새 공개 아이디 직접 입력 | ③ | `setHandle(public/v41/shell/settings.mjs:415)` · `submit(public/v41/shell/settings.mjs:409)` |
| `set_quick_target` | 쉬운 추가 기본 도착지 | 기록 설정 | 없음 | 로컬: 현재·고정 및 내 트리 선택 | ② | `onclick(public/v41/shell/settings.mjs:311)` · `change(public/v41/shell/settings.mjs:316)` |
| `set_write_default` | 처음 열 쓰기 탭 | 기록 설정 | 없음 | 로컬: 쉬운 추가·자세히 | ② | `onclick(public/v41/shell/settings.mjs:526)` |
| `set_share_view` | 새 공유의 기본 보기 지정, 기존 공유에는 미적용 | 기록 설정 | 없음 | 로컬: 책·보드·지도 | ② | `onclick(public/v41/shell/settings.mjs:295)` |
| `set_country` | 나라 선택·해제, 기존 활성 공유에도 영향 | 기록 설정 | 없음 | 로컬: 표시된 나라·없음 | ③ | `setPrefs(public/v41/shell/settings.mjs:284)` |
| `set_ai_reaction_scope` | 자동 반응 수신 여부·댓글 제외 범위 변경, 새 공개 반응은 제외 | 계정 설정 | 없음 | 로컬: 수신 여부·전체 또는 댓글 제외 | ② | `chooseAiScope(public/v41/shell/settings.mjs:567)` · `setAiReactions(public/v41/shell/settings.mjs:596)` |
| `set_translation_language` | 번역 도착 언어 바꾸기 | 계정 설정 | 없음 | 로컬: 목록 또는 직접 입력 | ② | `chooseTranslationLang(public/v41/shell/settings.mjs:646)` |
| `view_storage_usage` | 자료·파일 사용량을 기기 화면에서만 확인 | 계정 설정 | 없음 | 없음 | ① | `paintSettingsUsage(public/v41/shell/settings.mjs:155)` |
| `open_assets` | 내가 올린 사진·영상 판 열기 | 계정 설정·순간 편집 | 없음 | 없음 | ① | `openAssets(public/v41/shell/boot-runtime.mjs:25)` |
| `filter_assets` | 전체·사진·영상·미사용 보기 및 새로고침 | 내 파일 | 없음 | 로컬: 분류 선택 | ① | `onclick(public/v41/private-upload.mjs:173)` · `refresh(public/v41/private-upload.mjs:159)` |
| `open_asset` | 내 파일과 이 파일을 쓰는 순간 확인 | 내 파일 | selected | 없음 | ① | `showAssetDetail(public/v41/private-upload.mjs:110)` |
| `attach_asset` | 선택 파일 편집기에 붙이기, 저장 별도 | 내 파일 | selected | 없음 | ① | `usePrivateAsset(public/v41/shell/boot-runtime.mjs:27)` · `onclick(public/v41/private-upload.mjs:121)` |
| `upload_asset` | 기기 파일 올리기, 선택 즉시 전송 주의 | 내 파일·편집기 | 없음 | 로컬: 파일 직접 선택 | ② | `upload(public/v41/private-upload.mjs:66)` · `uploadFromAssets(public/v41/private-upload.mjs:147)` |
| `cancel_upload` | 진행 중인 파일 전송 중지, 이미 저장된 파일은 지우지 않음 | 편집기 | 없음 | 없음 | ① | `abort(public/v41/private-upload.mjs:96)` |
| `trash_asset` | 사진·영상 원본을 30일 파일 휴지통으로, 참조가 남는 순간 안내 | 내 파일 | selected | 로컬: 원본 및 사용 중인 순간 확인 | ② | `onclick(public/v41/private-upload.mjs:123)` |
| `open_trash` | 최근 지운 트리·순간·길·파일 목록과 남은 날 확인 | 계정 설정 | 없음 | 없음 | ① | `renderTrash(public/v41/shell/panels.mjs:116)` · `openTrash(public/v41/shell/panels.mjs:148)` · `onclick(public/v41/shell/panels.mjs:173)` |
| `restore_trash` | 내 트리·순간·길·파일 복구, 부모 트리 동반 여부 및 공개 상태 재확인 | 최근 지운 항목 | selected | 로컬: 선택한 삭제 건 대조 | ② | `changeTrash(public/v41/shell/panels.mjs:71)` · `onclick(public/v41/shell/panels.mjs:136)` |
| `purge_trash` | 영구 삭제는 도우미가 실행하지 않음, 복구 경로만 안내 | 최근 지운 항목 | selected | 없음 | ④ | `onclick(public/v41/shell/panels.mjs:139)` |
| `export_backup` | 내 자료 백업 내려받기 안내만 | 고급 설정 | 없음 | 없음 | ④ | `onclick(public/v41/shell/settings.mjs:537)` |
| `import_backup` | 기기 백업 파일 읽기 안내만 | 고급 설정·빈 화면 | 없음 | 없음 | ④ | `onchange(public/v41/shell/settings-boot.mjs:320)` |
| `load_member_records` | 내 저장 기록 불러오기, 미저장이 있으면 중단 | 설정·빈 화면 | 없음 | 없음 | ① | `startMember(public/v41/shell/settings-boot.mjs:222)` · `onclick(public/v41/shell/settings-boot.mjs:211)` |
| `load_example` | 예시 보기, 작업 교체·미저장 손실 시 중지 | 설정·빈 화면 | 없음 | 없음 | ① | `sample(public/v41/shell/settings-boot.mjs:220)` |
| `clear_workspace_view` | 열린 작업 비우기는 직접 확인 안내만 | 고급 설정 | 없음 | 없음 | ④ | `clear(public/v41/shell/settings-boot.mjs:221)` |
| `sync_recovery` | 다시 받기·강제 저장·백업·실패 재시도 안내 | 저장 상태 | 없음 | 없음 | ④ | `onclick(public/v41/shell/member-runtime.mjs:70)` · `act(public/v41/shell/member-runtime.mjs:86)` |
| `toggle_try_view` | 조건부 시험 보기 전환 | 계정 메뉴·더보기 | 없음 | 로컬: 사용 여부 | ② | `onclick(public/v41/shell/settings-boot.mjs:197)` |
| `login` | 로그인·다시 인증은 사용자만 | 공통 | 없음 | 없음 | ④ | `openLoginStart(public/v41/shell/auth.mjs:37)` |
| `logout` | 로그아웃은 사용자만 | 계정 메뉴·설정 | 없음 | 없음 | ④ | `onclick(public/v41/shell/settings-boot.mjs:319)` |
| `account_delete` | 탈퇴 신청 안내만 | 계정 설정 | 없음 | 없음 | ④ | `deleteAccount(public/v41/shell/settings.mjs:109)` |
| `account_restore` | 탈퇴 대기 취소·계정 복구 안내만 | 계정 설정·로그인 | 없음 | 없음 | ④ | `restoreAccount(public/v41/shell/settings.mjs:136)` · `offerWithdrawalResume(public/v41/shell/member-runtime.mjs:29)` |
| `open_operations` | 운영센터 링크 안내만, 운영자 조치 제외 | 권한별 메뉴 | 없음 | 없음 | ④ | `addCopy(public/v41/shell/navigation-menu.mjs:168)` |
| `account_help` | 탈퇴·결제·계정 보안 안내만, 결제·보안 실행 입구 생성 금지 | 설정 | 없음 | 로컬: 주제 선택 | ④ | `openAccountSettings(public/v41/shell/settings.mjs:36)` |
| `open_settings_section` | 화면·프로필·공개 아이디·기록·계정·내 자료 이동(방향·Home·End) | 첫 화면·설정 | 없음 | 로컬: 구역 선택 | ① | `focusSettingsSection(public/v41/shell/settings.mjs:462)` · `paintSettingsTab(public/v41/shell/settings.mjs:440)` |
| `choose_handle_suggestion` | 중복 때 제시된 후보로 입력칸만 채우기, 저장은 분리 | 공개 아이디 설정 | 없음 | 로컬: 화면 후보 한 개 | ① | `click(public/v41/shell/settings.mjs:404)` · `handleSuggestion(public/v41/shell/settings.mjs:406)` |

### 공지·새 소식·내 소식·의견

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_notices` | 공지 목록만 열기 | 공통 | 없음 | 없음 | ① | `open(public/v41/notices.mjs:156)` |
| `read_notice` | 본문 펼치기와 읽음 기록 | 공지 | selected | 없음 | ③ | `record(public/v41/notices.mjs:104)` |
| `follow_notice_link` | 연결 화면으로 이동, 클릭 기록 전송 | 공지·띠 안내 | selected | 로컬: 고정 연결 확인 | ③ | `onclick(public/v41/notices.mjs:95)` · `record(public/v41/notices.mjs:165)` |
| `dismiss_notice` | 공지 닫음 기록 | 띠 안내 | selected | 없음 | ③ | `record(public/v41/notices.mjs:169)` |
| `open_updates` | 새 소식만 조회, 읽은 버전은 바꾸지 않음 | 공통·내 의견 | 없음 | 없음 | ① | `ensure(public/v41/updates.mjs:361)` · `paintVersion(public/v41/updates.mjs:378)` |
| `browse_updates` | 목록 복귀·쪽 이동·묶음 펼치기·시기별 보기 | 새 소식 | 없음 | 로컬: 목록 선택 | ① | `wireList(public/v41/updates.mjs:402)` · `openEras(public/v41/updates.mjs:312)` |
| `read_update_version` | 선택 버전 열기와 읽은 버전 변경 | 새 소식 | selected | 없음 | ② | `markCurrent(public/v41/updates.mjs:443)` |
| `dismiss_update` | 새 소식 카드 닫고 최신 판 확인 표시 | 첫 화면 | 없음 | 없음 | ② | `markSeen(public/v41/updates.mjs:460)` |
| `open_my_news` | 내 소식 단추에 초점만 이동, 읽은 시각은 바꾸지 않음 | 계정 메뉴 | 없음 | 없음 | ① | `newsItem(public/v41/shell/settings-boot.mjs:120)` · `newsItem(public/v41/shell/navigation-menu.mjs:137)` |
| `clear_news_filter` | 특정 트리 필터 풀기 | 내 소식 | 없음 | 없음 | ① | `render(public/v41/my-news.mjs:218)` |
| `open_news_target` | 해당 트리·순간·댓글로 이동(Enter·공백) | 내 소식 | selected | 없음 | ① | `onOpenLine(public/v41/my-news.mjs:240)` |
| `open_sanction` | 제재 안내와 이의 신청 입구 열기, 확인 상태 저장 시에만 변경 | 내 소식·제재 판 | selected | 없음 | ② | `onAppeal(public/v41/my-news.mjs:225)` · `show(public/v41/sanction-notice.mjs:96)` |
| `appeal_sanction` | 본인 제재 이의 신청 | 제재 안내 | selected | 로컬: 사유 | ③ | `sendAppeal(public/v41/sanction-notice.mjs:108)` |
| `open_feedback` | 의견 판만 열기 | 공통·내 의견 | 없음 | 없음 | ① | `open(public/v41/feedback.mjs:98)` · `open(public/v41/shell/settings-boot.mjs:56)` |
| `send_feedback` | 의견 보내기, 첨부할 화면·오류 정보 별도 확인 | 의견 판 | 없음 | 로컬: 분류·내용·체크 항목 | ③ | `send(public/v41/feedback.mjs:117)` · `selectedContext(public/v41/feedback.mjs:66)` |
| `open_my_posts` | 내 의견과 답글만 조회, 읽음 표시는 분리 | 계정 메뉴·설정·의견 판 | 없음 | 없음 | ① | `call(public/v41/feedback-board.mjs:181)` · `mergePosts(public/v41/feedback-board.mjs:188)` |
| `followup_feedback` | 내 덧붙임 쓰기·수정, 삭제는 분리 | 내 의견 | selected | 로컬: 원글 또는 답변 선택·내용 | ③ | `submit(public/v41/feedback-board.mjs:243)` · `submit(public/v41/feedback-board.mjs:275)` |
| `trash_followup` | 내 덧붙임 지우기 안내만, 30일 복구 지원 후에도 외부 영향은 별도 이중 확인 | 내 의견 | selected | 없음 | ④ | `click(public/v41/feedback-board.mjs:289)` |
| `open_my_journal` | 나의 오늘 기록 판 열기 | 계정 메뉴·설정 | 없음 | 없음 | ① | `openJournal(public/v41/feedback-board.mjs:135)` |
| `save_journal` | 사용 일지 작성·수정 | 오늘 기록 | 없음 | 로컬: 제목·본문·점수 | ③ | `submit(public/v41/feedback-board.mjs:152)` |
| `mark_my_news_read` | 목록을 실제 열어 읽은 시각 기록 | 내 소식 | 없음 | 로컬: 영향 확인 | ③ | `open(public/v41/shell/settings-boot.mjs:183)` · `load(public/v41/my-news.mjs:258)` |
| `mark_my_posts_read` | 원래 내 의견 판을 열어 답글 확인 상태 기록 | 내 의견 | 없음 | 로컬: 영향 확인 | ③ | `openMyPosts(public/v41/feedback-board.mjs:175)` · `writeSeenReplies(public/v41/feedback-board.mjs:193)` |
| `mark_updates_seen` | 원래 판에서 최신 소식을 읽었다고 기록 | 새 소식 | 없음 | 로컬: 확인한 판 | ② | `openUpdates(public/v41/updates.mjs:360)` · `markCurrent(public/v41/updates.mjs:390)` |

### 트리 관리·기록과 정리

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_tree_manager` | 트리 관리 판 열기, 첫 안내의 이름 바꾸기도 같은 판 | 트리 메뉴·서재·도움말 | selected / current_tree / 보이는 별칭 | 없음 | ① | `openTreeManager(public/v41/shell/panels.mjs:578)` · `openTreeManager(public/v41/shell/tree-tips.mjs:84)` |
| `create_tree` | 새 트리와 첫 순간 만들기 | 트리 메뉴·서재·쓰기 | 없음 | 로컬: 트리 주제·첫 순간 입력 | ② | `new(public/v41/shell/tree-menu.mjs:97)` · `apply(public/v41/shell/panels.mjs:1015)` · `createTree(public/v41/domain.mjs:717)` |
| `edit_tree` | 이름·대상 수정 | 트리 관리 | selected / current_tree / 보이는 별칭 | 로컬: 바꿀 이름·주제, 표지와 보기는 별도 | ② | `onsubmit(public/v41/shell/panels.mjs:891)` · `apply(public/v41/shell/panels.mjs:907)` |
| `set_tree_open_view` | 기본으로 열 보기 설정 | 트리 관리 | selected / current_tree / 보이는 별칭 | 로컬: 트리·보드·책·지도 | ② | `apply(public/v41/shell/panels.mjs:907)` |
| `set_tree_cover` | 기본·순간·무늬·사진 선택, 사진 해제 시 첫 순간으로 복귀 | 트리 관리 | selected / current_tree / 보이는 별칭 | 로컬: 방식·표지 선택, 새 파일은 별도 | ② | `showTreeCoverMethod(public/v41/shell/panels.mjs:527)` · `onsubmit(public/v41/shell/panels.mjs:891)` · `onclick(public/v41/shell/panels.mjs:847)` |
| `upload_tree_cover` | 파일로 표지 만들기, 순간 추가와 표지 저장이 분리됨 | 트리 관리 | selected / current_tree / 보이는 별칭 | 로컬: 사진·제목 | ② | `makeCoverFromUpload(public/v41/shell/panels.mjs:854)` |
| `open_cover_picker` | 표지 순간·영상 장면 선택 판 열기 | 서재·책 조건부 | selected / current_tree / 보이는 별칭 | 없음 | ① | `openCoverPicker(public/v41/shell/cover-picker.mjs:97)` |
| `pick_cover_scene` | 순간·영상 장면 지정 또는 처음대로 | 표지 선택 판 | selected / current_tree / 보이는 별칭 | 로컬: 순간·장면 또는 초기화 | ② | `save(public/v41/shell/cover-picker.mjs:80)` |
| `edit_tree_blurbs` | 비공개 소개글·책 첫 글 저장, 공유용 한 줄은 별도 이중 확인 | 내 트리 도우미 결과 | selected / current_tree / 보이는 별칭 | 로컬: 비공개 글 종류·직접 편집한 글 | ② | `saveBlurbs(public/v41/assist/assist-features.mjs:163)` · `editTreeBlurbs(public/v41/domain.mjs:738)` |
| `trash_tree` | 내 트리 전체를 30일 휴지통으로 | 트리 관리 | selected / current_tree / 보이는 별칭 | 로컬: 범위 확인 | ② | `apply(public/v41/shell/panels.mjs:920)` |
| `undo_tree_delete` | 방금 지운 트리 되살리기 | 삭제 안내 | selected | 로컬: 직전 삭제 대조 | ② | `showDeleteUndo(public/v41/shell/panels.mjs:99)` |
| `open_write` | 새 순간 입력 판만 열기 | 첫 화면·서재·내 트리 보기·상세 | 없음 | 없음 | ① | `openWrite(public/v41/shell/quick-add.mjs:80)` · `openEditor(public/v41/shell/panels.mjs:490)` · `postMessage(public/v41/views/board/board-extras.js:658)` · `onclick(public/v41/shell/writing-runtime.mjs:258)` |
| `select_write_tab` | 쉬운 추가·찾기·자세히 탭 변경(←·→·Home·End), 선호 저장 주의 | 쓰기 판 | 없음 | 로컬: 탭 선택 | ② | `choose(public/v41/shell/write-panel.mjs:202)` |
| `open_moment_editor` | 선택 순간 편집 판 열기, 새 값은 직접 입력 | 내 순간 상세·보드·지도·목록·책 | selected / 보이는 별칭 | 없음 | ① | `openEditor(public/v41/shell/panels.mjs:490)` |
| `add_moment` | 링크로 순간 하나 추가, 파일과 여러 건 가져오기는 분리 | 내 트리·쓰기 판 | current_tree | 로컬: 링크·선택 항목 | ② | `apply(public/v41/shell/panels.mjs:1015)` · `addMoment(public/v41/domain.mjs:773)` |
| `edit_moment` | 선택 순간 제목·메모 수정, 다른 속성은 원래 편집 판 | 내 순간 편집 | selected / 보이는 별칭 | 로컬: 제목·메모 중 바꿀 항목 | ② | `apply(public/v41/shell/panels.mjs:1015)` · `editMoment(public/v41/domain.mjs:780)` |
| `reparent_moment` | 이전 순간·이어진 이유 바꾸기 | 내 순간 편집 | selected / 보이는 별칭 | 로컬: 다른 부모와 관계 글 | ② | `apply(public/v41/shell/panels.mjs:1028)` · `reparentMoment(public/v41/domain.mjs:845)` |
| `link_moments` | 다른 순간을 관련 순간으로 잇기 | 내 순간 편집 | selected / 보이는 별칭 | 로컬: 같은 트리의 두 번째 순간 | ② | `apply(public/v41/shell/panels.mjs:1042)` · `linkMoments(public/v41/domain.mjs:1201)` |
| `unlink_moments` | 연결 끊기, 관계 원본 복구 미지원 | 내 순간 편집 | selected / 보이는 별칭 | 없음 | ④ | `apply(public/v41/shell/panels.mjs:1037)` · `unlinkMoments(public/v41/domain.mjs:1213)` |
| `trash_moment` | 내 순간을 30일 휴지통으로 | 내 트리·보드·책·지도·순간 상세 | selected / 보이는 별칭 | 로컬: 선택 및 영향 확인 | ② | `deleteMoment(public/v41/shell/panels.mjs:1096)` · `apply(public/v41/shell/panels.mjs:1107)` · `removeMoment(public/v41/domain.mjs:859)` |
| `undo_moment_delete` | 방금 지운 순간 되살리기 | 삭제 안내 | selected | 로컬: 직전 삭제 대조 | ② | `changeTrash(public/v41/shell/panels.mjs:104)` |
| `restore_moment_draft` | 기기에 남은 순간 초안 이어쓰기 | 쓰기 판 | 없음 | 로컬: 해당 초안 선택 | ② | `resolve(public/v41/shell/moment-draft.mjs:48)` |
| `discard_moment_draft` | 초안 버리기는 복구 미지원 | 쓰기 판 | 없음 | 없음 | ④ | `resolve(public/v41/shell/moment-draft.mjs:43)` |
| `reset_moment_form` | 저장된 값으로 되돌려 입력 분량 버리기 안내 | 내 순간 편집 | selected | 없음 | ④ | `onclick(public/v41/shell/panels.mjs:1075)` |
| `change_editor_media` | 사진·영상 교체 입력칸 열기, 저장 별도 | 순간 편집 | selected | 없음 | ① | `setMediaChangeOpen(public/v41/shell/panels.mjs:703)` |
| `clear_moment_photo` | 사진·구간 참조만 빼기, 파일 삭제 아님 | 순간 편집 | selected | 로컬: 새 입력 검토 | ② | `onclick(public/v41/shell/panels.mjs:1065)` |
| `expand_editor_media` | 미디어 크게 보기 | 순간 편집 | 없음 | 없음 | ① | `openLightbox(public/v41/shell/panels.mjs:718)` |
| `capture_segment` | 재생 중인 시점으로 시작 잡기, 저장 별도 | 구간 잡기 | 없음 | 로컬: 재생 시점 | ① | `click(public/v41/segment-capture.mjs:133)` |
| `set_segment_duration` | 끝 위치 정하기·비우기 | 구간 잡기 | 없음 | 로컬: 5·10·15초 또는 시작만 | ① | `click(public/v41/segment-capture.mjs:144)` |
| `loop_segment` | 구간 반복 미리듣기 | 구간 잡기 | 없음 | 로컬: 반복 여부 | ① | `change(public/v41/segment-capture.mjs:162)` |
| `pick_scene` | 장면 목록 펼치고 구간으로 채우기 | 쓰기·초안 | 없음 | 로컬: 장면 선택 | ① | `click(public/v41/scene-picks.mjs:92)` · `click(public/v41/scene-picks.mjs:113)` |
| `add_custom_emotion` | 사용자 감정 저장(Enter, Esc로 취소) | 감정 선택 판 | 없음 | 로컬: 새 감정 | ② | `addCustomEmotion(public/v41/emotion-select.mjs:88)` · `apply(public/v41/shell/scout-draft.mjs:49)` · `submitAdd(public/v41/emotion-select.mjs:67)` |
| `open_connections` | 현재 순간의 이어진 순간 목록 보기 | 트리·지도·순간 상세 | 없음 | 없음 | ① | `mountConnectionTool(public/v41/shell/connections.mjs:10)` · `onclick(public/v41/shell/connections.mjs:17)` |
| `jump_connection` | 이전·다음·관련 순간으로 이동 | 이어진 순간 판 | selected / 보이는 별칭 | 없음 | ① | `onclick(public/v41/shell/connections.mjs:56)` |
| `open_cleanup` | 선택 트리 또는 모아둔 순간 정리 판 열기 | 트리 메뉴·서재·첫 화면 | 없음 | 없음 | ① | `open(public/v41/shell/cleanup.mjs:118)` |
| `choose_cleanup_items` | 정리할 순간과 도착지 고르기 | 정리 판 | 없음 | 로컬: 순간·내 트리 선택 | ① | `change(public/v41/shell/cleanup.mjs:163)` · `change(public/v41/shell/cleanup.mjs:253)` |
| `organize_moments` | 묶음 이동·복사·새 트리로 정리, 중복 여부 확인 | 정리 판 | selected / current_tree | 로컬: 고른 순간·도착지·방식·중복 처리 | ② | `onOrganize(public/v41/shell/cleanup.mjs:377)` · `apply(public/v41/shell/cleanup.mjs:409)` |
| `make_tree_from_moments` | 고른 순간으로 새 트리 분리 | 정리 판 | selected / current_tree | 로컬: 고른 순간·새 이름 | ② | `onCreate(public/v41/shell/cleanup.mjs:350)` · `apply(public/v41/shell/cleanup.mjs:356)` |
| `undo_organize` | 가장 최근 묶음 정리 되돌리기 | 정리 결과 | selected | 로컬: 실행 기록 대조 | ② | `onUndoOrganize(public/v41/shell/cleanup.mjs:428)` · `apply(public/v41/shell/cleanup.mjs:436)` |
| `open_move_picker` | 도착 트리 선택 판만 열기 | 내 순간·보드·지도 | selected / 보이는 별칭 | 없음 | ① | `openMove(public/v41/shell/cleanup.mjs:481)` |
| `move_moment` | 선택 순간을 다른 내 트리로 옮기기 | 내 순간·정리 | selected / 보이는 별칭 | 로컬: 도착 트리 선택 | ② | `moveNow(public/v41/shell/cleanup.mjs:509)` · `organizeMoments(public/v41/domain.mjs:1012)` · `apply(public/v41/shell/cleanup.mjs:512)` |
| `undo_move_moment` | 방금 옮긴 순간 되돌리기 | 이동 결과 | selected | 로컬: 실행 기록 대조 | ② | `onUndoMove(public/v41/shell/cleanup.mjs:531)` |
| `open_tag_manager` | 꼬리표 관리 판 열기 | 트리 메뉴·서재·지도 | selected / current_tree / 보이는 별칭 | 없음 | ① | `open(public/v41/shell/tag-manager.mjs:31)` |
| `rename_tag` | 같은 트리 전체에서 이름 바꾸기(Enter) | 꼬리표 관리 | selected / current_tree | 로컬: 원래 꼬리표 선택·새 이름 | ② | `apply(public/v41/shell/tag-manager.mjs:105)` · `saveMoments(public/v41/shell/tag-save.mjs:58)` · `keydown(public/v41/shell/tag-manager.mjs:114)` |
| `merge_tag` | 두 꼬리표 합치기 | 꼬리표 관리 | selected / current_tree | 로컬: 출발·도착 꼬리표 | ② | `mergedMoments(public/v41/shell/tag-manager.mjs:142)` · `saveMoments(public/v41/shell/tag-save.mjs:58)` |
| `suggest_local_tags` | 기기에서 제목 기반 제안, 고른 항목만 저장 | 꼬리표 관리 | selected / current_tree | 로컬: 체크한 제안 | ② | `onSuggest(public/v41/shell/tag-manager.mjs:155)` · `onSavePicks(public/v41/shell/tag-manager.mjs:194)` |
| `add_moment_tags` | 선택 순간에 꼬리표 추가(직접 입력은 Enter) | 순간·꼬리표 줄 | selected / 보이는 별칭 | 로컬: 꼬리표 목록 | ② | `save(public/v41/shell/tag-save.mjs:29)` · `apply(public/v41/shell/tag-save.mjs:48)` |
| `open_tree_panel` | 선택·관리·순간 정리·꼬리표·내 순간 중 입력판만 열기 | 서재·내 트리 보기 | 없음 | 로컬: 판 선택 | ① | `openTreeMenu(public/v41/shell/tree-menu.mjs:139)` · `openTreeManager(public/v41/shell/panels.mjs:578)` |
| `edit_moment_fields` | 기타 순간 정보 수정, 관계 변경·공개 영향은 분리 | 순간 편집 | selected / 보이는 별칭 | 로컬: 날짜·감정·사진·시작·끝·핀·카드 등 변경할 항목 | ② | `apply(public/v41/shell/panels.mjs:1015)` · `editMoment(public/v41/domain.mjs:780)` |
| `open_new_tree` | 서재 빈칸·새 트리 단추로 입력 시작, 생성은 분리 | 트리 메뉴·서재 | 없음 | 없음 | ① | `openNewTree(public/v41/views/shelf/shelf.js:517)` · `newTree(public/v41/views/shelf/shelf-views.mjs:61)` · `click(public/v41/shell/tree-menu.mjs:97)` |
| `select_emotion` | 기존 감정 선택(↑·↓·Home·End·Enter·공백), 새 감정 저장과 분리 | 쓰기·초안 감정 목록 | 없음 | 로컬: 목록에서 선택 | ① | `choose(public/v41/emotion-select.mjs:111)` · `keydown(public/v41/emotion-select.mjs:189)` |
| `preview_moment_parent` | 이전 순간 후보와 관계를 미리 보기, 저장 전까지 원본 유지 | 순간 편집 | selected | 로컬: 부모 직접 선택 | ① | `updateParentPreview(public/v41/shell/panels.mjs:1085)` |
| `stage_moment_link` | 연결 후보를 임시 목록에 올리기, 연결·해제 저장은 분리 | 순간 편집 | selected | 로컬: 같은 트리에서 다른 순간 선택 | ① | `onchange(public/v41/shell/panels.mjs:1087)` · `renderRelatedChips(public/v41/shell/panels.mjs:1091)` |
| `select_tag_suggestions` | 추천 꼬리표 선택·해제만, 저장은 분리 | 꼬리표 정리 | 없음 | 로컬: 추천 항목 직접 선택 | ① | `change(public/v41/shell/tag-manager.mjs:182)` |

### 첫 여정·쉬운 추가·검색과 초안

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_first_journey` | 첫 여정 시작 판 열기 | 첫 화면 | 없음 | 없음 | ① | `openFirstJourney(public/v41/shell/journey.mjs:76)` |
| `step_journey` | 앞뒤·건너뛰기·단계 선택, 완료 제외 | 첫 여정 | 없음 | 로컬: 단계 선택 | ① | `goToStep(public/v41/views/journey/journey-page.mjs:266)` · `onclick(public/v41/views/journey/journey-page.mjs:449)` · `onclick(public/v41/views/journey/journey-page.mjs:460)` |
| `resume_journey` | 남은 여정 초안 이어쓰기 | 첫 여정 | 없음 | 로컬: 저장된 초안 확인 | ② | `restoreDraft(public/v41/views/journey/journey-page.mjs:503)` |
| `discard_journey` | 기존 여정을 버리고 새로 시작하기 안내 | 첫 여정 | 없음 | 없음 | ④ | `onclick(public/v41/views/journey/journey-page.mjs:545)` · `onclick(public/v41/views/journey/journey-page.mjs:547)` |
| `start_journey` | 새 트리·첫 순간과 선택한 둘째 순간 만들기 | 첫 여정 | 없음 | 로컬: 대상·주소·감정·기록·연결 | ② | `saveFirstJourney(public/v41/shell/journey.mjs:117)` · `requestSave(public/v41/views/journey/journey-page.mjs:381)` |
| `open_journey_book` | 저장한 여정의 책 열기 | 여정 완료 | selected | 없음 | ① | `openJourneyBook(public/v41/shell/journey.mjs:140)` |
| `quick_add` | 선택 트리 또는 모아둔 순간에 빠르게 담기 | 첫 화면·쉬운 추가·찾기 | 없음 | 로컬: 직접 입력한 링크·도착지 | ② | `submitQuick(public/v41/shell/quick-add.mjs:664)` · `saveUrl(public/v41/shell/quick-add.mjs:750)` |
| `paste_quick_link` | 사용자가 직접 붙여 넣거나 입력 비우기, 도우미의 클립보드 읽기 금지 | 쉬운 추가 | 없음 | 로컬: 본인 붙여 넣기 | ① | `togglePaste(public/v41/shell/quick-add.mjs:644)` |
| `intake_link` | 공유로 받기·바깥 붙여넣기·끌어놓기, 즉시 저장 경로 주의 | 공통 | 없음 | 로컬: 사용자가 건넨 링크 또는 파일 | ② | `intakeSave(public/v41/shell/quick-intake.mjs:51)` · `handleDrop(public/v41/shell/quick-add.mjs:945)` |
| `choose_quick_tree` | 이번에 담을 트리 고르기(↑·↓·Home·End·Enter·공백) | 쉬운 추가·찾기 | 없음 | 로컬: 내 트리 선택 | ① | `pickTree(public/v41/shell/quick-add.mjs:314)` |
| `star_quick_tree` | 도착 트리 별표 고정·해제 | 쉬운 추가·찾기 | selected / 보이는 별칭 | 로컬: 고정 여부 | ② | `setStarred(public/v41/shell/quick-add.mjs:305)` |
| `refine_quick_add` | 방금 담은 순간 자세히 고치기 판만 열기 | 빠른 담기 결과 | selected | 없음 | ① | `refine(public/v41/shell/quick-add.mjs:858)` · `refine(public/v41/shell/quick-add.mjs:1142)` |
| `search_videos` | 직접 입력한 검색어로 영상 찾기(Enter) | 찾기 탭 | 없음 | 로컬: 검색어 | ① | `run(public/v41/shell/youtube-search.mjs:149)` |
| `choose_video_result` | 후보 선택 후 담기 입력 판으로 | 찾기 탭 | selected | 없음 | ① | `pickFindResult(public/v41/shell/quick-add.mjs:1001)` |
| `return_video_results` | 다른 검색 결과로 돌아가기 | 찾기 탭 | 없음 | 없음 | ① | `showOtherResults(public/v41/shell/quick-add.mjs:1011)` |
| `open_duplicate` | 이미 담은 순간 열기, 미저장 폐기는 중지 | 중복 안내 | selected | 없음 | ① | `onclick(public/v41/shell/video-dup.mjs:40)` |
| `skip_duplicate` | 중복 후보 건너뛰기 | 중복 안내 | 없음 | 없음 | ① | `onSkip(public/v41/shell/video-dup.mjs:38)` |
| `continue_duplicate` | 중복을 확인하고도 담기 | 중복 안내 | selected | 로컬: 원래 입력 재확인 | ② | `onContinue(public/v41/shell/video-dup.mjs:33)` |
| `open_scout` | 초안 판 열기, 자동 제안 요청은 사전 동의 전 차단 | 쉬운 추가 | 없음 | 로컬: 링크·전송 범위 | ② | `openScoutFromQuick(public/v41/shell/quick-add.mjs:969)` · `readAiDraft(public/v41/shell/scout-draft.mjs:282)` |
| `select_scout_suggestions` | 제안 꼬리표·감정·새 꼬리표를 초안에 반영 | 초안 판 | 없음 | 로컬: 제안 선택 | ① | `click(public/v41/shell/scout-draft.mjs:235)` · `click(public/v41/shell/scout-draft.mjs:246)` · `click(public/v41/shell/scout-draft.mjs:258)` |
| `cancel_scout_draft` | 초안 생성 대기 취소 | 초안 판 | 없음 | 없음 | ① | `click(public/v41/shell/scout-draft.mjs:682)` |
| `open_scout_duplicate` | 중복으로 잡힌 순간 열기 | 초안 판 | selected | 없음 | ① | `click(public/v41/shell/scout-draft.mjs:674)` |
| `ask_scout` | 대화 열고 직접 질문, 전송 필드 확인 필수 | 초안 대화 | 없음 | 로컬: 질문·전송할 자료 | ② | `askAssist(public/v41/shell/scout-draft.mjs:414)` · `assistPayload(public/v41/shell/scout-draft.mjs:386)` |
| `cancel_scout_question` | 답변 중지 | 초안 대화 | 없음 | 없음 | ① | `abort(public/v41/shell/scout-draft.mjs:694)` |
| `apply_scout_answer` | 답변을 초안 입력에 반영 | 초안 대화 | 없음 | 로컬: 선택한 답 검토 | ② | `applyAssist(public/v41/shell/scout-draft.mjs:461)` |
| `start_scout` | 초안 수정 후 담기·선택한 연결 추가 | 초안 판 | 없음 | 로컬: 주소·제목·구간·감정·날짜·꼬리표·메모·트리·연결 | ② | `save(public/v41/shell/scout-draft.mjs:519)` · `apply(public/v41/shell/scout-draft.mjs:583)` |
| `retry_quick_save` | 원래 대기 중인 동일 저장 실패 건만 재시도 | 쉬운 추가 | 없음 | 로컬: 직전 입력·실패 상태 확인 | ② | `act(public/v41/shell/quick-add.mjs:755)` |
| `select_scout_connection` | 도착 트리·이어질 순간 선택, 서로 안 맞으면 다시 고르기 | 초안 판 | 없음 | 로컬: 트리·순간·연결 방식 | ① | `change(public/v41/shell/scout-draft.mjs:658)` · `change(public/v41/shell/scout-draft.mjs:665)` |

### 가져오기·도우미 판

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `bookmark_import` | 북마크 가져오기 판만 열기 | 첫 화면·서재·쓰기 | 없음 | 없음 | ① | `open(public/v41/shell/bookmark-import.mjs:820)` |
| `preview_bookmarks` | 텍스트 붙여넣기(Ctrl·Cmd+Enter)·파일·끌어놓기 미리보기, 제목 조회 범위 확인 | 북마크 가져오기 | 없음 | 로컬: 사용자가 선택한 입력 | ② | `readPaste(public/v41/shell/bookmark-import.mjs:770)` · `readFile(public/v41/shell/bookmark-import.mjs:781)` |
| `open_playlist_import` | 재생목록 가져오기 판만 열기 | 쓰기 | 없음 | 없음 | ① | `open(public/v41/shell/playlist-import.mjs:439)` |
| `preview_playlist` | 직접 넣은 재생목록 미리보기(Enter) | 재생목록 가져오기 | 없음 | 로컬: 목록 링크·조회 확인 | ① | `readUrl(public/v41/shell/playlist-import.mjs:398)` |
| `select_import_items` | 개별·폴더별·전체 선택과 해제 | 두 가져오기 판 | 없음 | 로컬: 표시된 영상 선택 | ① | `togglePick(public/v41/shell/bookmark-import.mjs:480)` · `toggleScope(public/v41/shell/bookmark-import.mjs:487)` · `toggleScope(public/v41/shell/playlist-import.mjs:237)` |
| `choose_import_target` | 기존 또는 새 트리 지정 | 두 가져오기 판 | 없음 | 로컬: 도착 트리 또는 새 이름 | ① | `change(public/v41/shell/bookmark-import.mjs:877)` · `change(public/v41/shell/playlist-import.mjs:467)` |
| `set_import_grouping` | 한 트리·개수별·폴더별 담기 선택 | 북마크 미리보기 | 없음 | 로컬: 방식·트리당 수 | ① | `change(public/v41/shell/bookmark-import.mjs:887)` · `change(public/v41/shell/bookmark-import.mjs:901)` |
| `edit_import_group` | 이름 수정·이전 묶음과 합치기·묶음 선택 해제 | 북마크 미리보기 | selected | 로컬: 새 이름 또는 인접 묶음 | ① | `renderGroupsEditor(public/v41/shell/bookmark-import.mjs:418)` |
| `import_sort` | 새 영상 전체 분류 제안·다시 묶기, 담기 별도 | 북마크 미리보기 | 없음 | 로컬: 전송 범위 확인 | ② | `requestSort(public/v41/shell/bookmark-import.mjs:378)` |
| `import_bookmarks` | 선택한 영상만 묶음별 담기 | 북마크 미리보기 | 없음 | 로컬: 고른 영상·트리 및 분류 검토 | ② | `startSave(public/v41/shell/bookmark-import.mjs:658)` · `runSaveGroups(public/v41/shell/bookmark-import.mjs:630)` |
| `import_playlist` | 선택한 영상 담기(새 이름 칸 Enter 포함) | 재생목록 미리보기 | 없음 | 로컬: 고른 영상·트리 | ② | `startSave(public/v41/shell/playlist-import.mjs:341)` · `runSave(public/v41/shell/playlist-import.mjs:309)` · `keydown(public/v41/shell/playlist-import.mjs:474)` |
| `retry_import` | 실패한 항목만 다시 담기 | 가져오기 결과 | 없음 | 로컬: 남은 실패분 확인 | ② | `retryFailed(public/v41/shell/bookmark-import.mjs:709)` · `retryFailed(public/v41/shell/playlist-import.mjs:359)` |
| `resume_import` | 더 담기 위해 미리보기 복귀 | 가져오기 결과 | 없음 | 없음 | ① | `backToPreview(public/v41/shell/bookmark-import.mjs:760)` · `backToPreview(public/v41/shell/playlist-import.mjs:389)` |
| `restart_import` | 다른 파일·목록 선택 단계로, 미저장 선택 폐기는 사용자만 | 가져오기 판 | 없음 | 없음 | ① | `showStart(public/v41/shell/bookmark-import.mjs:800)` · `showStart(public/v41/shell/playlist-import.mjs:426)` |
| `open_imported_book` | 담은 트리를 책으로 보기 | 가져오기 결과 | selected | 없음 | ① | `openBook(public/v41/shell/bookmark-import.mjs:918)` · `openBook(public/v41/shell/playlist-import.mjs:483)` |
| `open_assist` | 도우미 판·작은 창 열기 | 공통·기록 판 | 없음 | 로컬: 입구 선택 | ① | `openPanel(public/v41/assist/assist-ui.mjs:719)` · `openMini(public/v41/assist/assist-ui.mjs:807)` |
| `resize_assist` | 작은 창을 펼치거나 판 크기 전환 | 도우미 | 없음 | 로컬: 보기 선택 | ① | `expandMini(public/v41/assist/assist-ui.mjs:833)` · `click(public/v41/assist/assist-ui.mjs:325)` |
| `toggle_assist_suggestions` | 추천 접기·펼치기·나중에 보기 | 도우미 | 없음 | 로컬: 표시 선택 | ① | `foldSuggest(public/v41/assist/assist-ui.mjs:538)` · `render(public/v41/assist/assist-ui.mjs:358)` |
| `ask_assist` | 본인이 입력하거나 고른 질문 전송(Enter, Shift+Enter 줄바꿈) | 도우미 | 없음 | 로컬: 보낼 질문 직접 확인 | ① | `ask(public/v41/assist/assist-ui.mjs:178)` · `ask(public/v41/assist/assist-ui.mjs:332)` |
| `stop_assist` | 답변·기능 실행 대기 중지 | 도우미 | 없음 | 없음 | ① | `cancel(public/v41/assist/assist-ui.mjs:401)` |
| `retry_assist` | 실패한 질문을 화면에서 직접 재전송, 이전 동의 재사용 금지 | 도우미 | selected | 로컬: 보낼 내용 재확인 | ① | `ask(public/v41/assist/assist-ui.mjs:389)` |
| `cancel_assist_card` | 제안 취소, 저장하지 않음 | 결과 카드 | selected | 없음 | ① | `act(public/v41/assist/assist-engine.mjs:191)` |
| `open_check_finding` | 고른 순간·이동 판·정리 판 열기 | 점검 결과 | selected | 로컬: 판 선택 | ① | `act(public/v41/assist/assist-engine.mjs:201)` |
| `find` | 말로 영상 후보 찾기 | 도우미·찾기 탭 | 없음 | 로컬: 직접 입력한 검색어 | ① | `runFindSpeech(public/v41/assist/assist-ui.mjs:214)` · `runFind(public/v41/shell/youtube-search.mjs:113)` |
| `pick_assist_video` | 선택한 후보를 쉬운 추가로 보내기, 저장 별도 | 도우미 후보 | selected | 없음 | ① | `dispatchEvent(public/v41/assist/assist-ui.mjs:405)` |
| `tree_check` | 기기에서 누락 태그·긴 가지·흩어진 노래·중복 구간 점검 | 내 트리·보드·책·지도·상세 | current_tree | 없음 | ① | `createTreeCheckFeature(public/v41/assist/tree-check.mjs:166)` |
| `tree_tidy` | 태그 제안과 선택 반영 | 내 트리·모아둔 순간 | selected / current_tree | 로컬: 범위·전송 동의·체크한 태그 | ② | `createTidyFeature(public/v41/assist/assist-features.mjs:61)` · `saveTags(public/v41/assist/assist-features.mjs:106)` |
| `tree_review` | 태그·가지 분류 점검과 선택 반영 | 내 트리·모아둔 순간 | selected / current_tree | 로컬: 범위·전송 동의·선택한 안 | ② | `createTreeReviewFeature(public/v41/assist/tree-review.mjs:98)` · `apply(public/v41/assist/tree-review.mjs:177)` |
| `intro` | 소개글·책 첫 글·공유 한 줄 초안 만들기, 반영은 별도 | 내 트리·책·공유 판 | current_tree | 로컬: 전송 동의·종류 | ② | `createIntroFeature(public/v41/assist/assist-features.mjs:113)` |
| `more_videos` | 추천 후보 확인 후 고른 영상만 담기 | 내 트리 | current_tree | 로컬: 선택한 영상 | ② | `createMoreVideosFeature(public/v41/assist/assist-features.mjs:201)` · `addVideos(public/v41/assist/assist-features.mjs:274)` |
| `open_assist_find` | 말로 찾기 입력으로 전환하거나 검색어 입력칸으로 이동 | 도우미·쉬운 추가 | 없음 | 로컬: 입구 선택 | ① | `setFindMode(public/v41/assist/assist-ui.mjs:346)` · `focus(public/v41/assist/assist-ui.mjs:330)` |
| `select_assist_offer` | 추천·다음 제안의 대상과 기능만 확인, 다음 동작 자동 실행 금지 | 도우미 추천·다음 제안 | 없음 | 로컬: 기능 선택·대상 확인 | ① | `suggestions(public/v41/assist/assist-ui.mjs:152)` · `nextAction(public/v41/assist/assist-ui.mjs:372)` |
| `search_from_assist` | 직접 입력한 말로 영상 찾기, 저장 안 함 | 쉬운 추가의 도우미 | 없음 | 로컬: 검색어 직접 입력 | ① | `runQuickaddSearch(public/v41/assist/assist-ui.mjs:188)` |

### 공개와 공유

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_share` | 공유 판만 열기(책은 공백으로도 열기), 공개·복사는 분리 | 내 트리·관리·서재·순간·책 | selected / current_tree / 보이는 별칭 | 없음 | ① | `openSharePanel(public/v41/shell/message-share.mjs:248)` · `postViewMessage(public/v41/views/book/book-extra.js:27)` · `requestClose(public/v41/shell/settings.mjs:264)` |
| `list_shares` | 현재 내 트리의 기존 공유 주소만 조회, 새 공개 제안 제외 | 공유 판 | 없음 | 없음 | ① | `loadShareList(public/v41/shell/message-share.mjs:211)` · `onclick(public/v41/shell/message-share.mjs:143)` |
| `start_new_share` | 새 링크 준비 화면으로 이동 | 공유 판 | current_tree | 없음 | ① | `onclick(public/v41/shell/message-share.mjs:107)` |
| `set_share_entry` | 첫 순간 또는 시작 보기 바꾸고 기존 미리보기 무효화 | 공유 판 | current_tree | 로컬: 순간·책·보드·지도 | ① | `invalidateSharePreview(public/v41/shell/message-share.mjs:240)` |
| `edit_share_line` | 공유용 한 줄을 변경하고 저장 | 공유 판·소개글 결과 | current_tree | 로컬: 새 문장 | ③ | `saveShareLine(public/v41/shell/message-share.mjs:84)` · `saveBlurbs(public/v41/assist/assist-features.mjs:163)` |
| `preview_share` | 공개될 트리와 순간 미리보기, 발급 아님 | 공유 판 | selected / current_tree / 보이는 별칭 | 로컬: 첫 순간·보기 | ① | `preview(public/v41/shell/message-share.mjs:316)` |
| `create_share` | 미리본 조건으로만 공유 링크 생성 | 공유 판 | selected / current_tree / 보이는 별칭 | 로컬: 미리본 첫 순간·보기 재확인 | ③ | `create(public/v41/shell/message-share.mjs:339)` |
| `make_public_copy` | 공개로 바꾼 뒤 기존 활성 링크가 있으면 복사 | 비공개 트리 공유 판 | current_tree | 로컬: 공개 영향·복사 대상 | ③ | `askMakePublic(public/v41/shell/message-share.mjs:294)` |
| `set_tree_visibility` | 공개·비공개 바꾸기 | 트리 관리·기록 설정·공유 판 | selected / current_tree / 보이는 별칭 | 로컬: 공개 또는 비공개와 그 영향 | ③ | `setTreeVisibility(public/v41/shell/settings.mjs:211)` · `setTreeVisibility(public/v41/shell/message-share.mjs:412)` |
| `set_tree_discover` | 둘러보기 소개 켜기·끄기, 공개 여부와 별개 | 공유 판·내 소식 | selected / current_tree / 보이는 별칭 | 로컬: 소개 여부 | ③ | `setDiscover(public/v41/shell/message-share.mjs:386)` · `handleDiscover(public/v41/my-news.mjs:171)` |
| `copy_share_link` | 현재·기존·새 공유 주소 직접 복사 | 공유 판 | selected | 로컬: 실제 공유 건 선택 | ③ | `onclick(public/v41/shell/message-share.mjs:101)` · `onclick(public/v41/shell/message-share.mjs:173)` · `onclick(public/v41/shell/message-share.mjs:359)` |
| `copy_share_line` | 한 줄 저장 후 주소와 함께 복사 | 공유 판 | selected | 로컬: 글·공유 건 확인 | ③ | `onclick(public/v41/shell/message-share.mjs:93)` |
| `open_share_link` | 선택한 공유 주소를 직접 열어 보기, 복사·전달 제외 | 공유 판 | selected | 없음 | ① | `href(public/v41/shell/message-share.mjs:62)` · `href(public/v41/shell/message-share.mjs:345)` |
| `revoke_share` | 특정 공유 회수, 소개에서도 내려감 | 공유 목록 | selected | 로컬: 활성 공유 건 재확인 | ③ | `revoke(public/v41/shell/message-share.mjs:187)` |
| `share_home_card` | 기기 공유 또는 복사 | 첫 화면 공개 카드 | selected / 보이는 별칭 | 로컬: 공유 범위와 전달 방식 | ③ | `share(v41/home.js:306)` |
| `expand_past_shares` | 지난 주소 묶음을 열거나 접기, 취소한 주소는 다시 쓰지 않음 | 공유 목록 | current_tree | 로컬: 표시 여부 | ① | `renderShareList(public/v41/shell/message-share.mjs:112)` · `sharePastRow(public/v41/shell/message-share.mjs:135)` |
| `more_shares` | 내 공유 주소 다음 목록 불러오기 | 공유 목록 | current_tree | 없음 | ① | `loadShareList(public/v41/shell/message-share.mjs:145)` |

### 둘러보기·검색·즐겨찾기

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `select_explore_tab` | 트리·순간 탭 전환, 좁은 화면 메뉴 포함 | 둘러보기 | 없음 | 로컬: 탭 선택 | ① | `selectTab(public/v41/community-panel.mjs:1254)` |
| `open_search` | 검색 창 열기 | 둘러보기 트리 | 없음 | 없음 | ① | `onclick(public/v41/community-panel.mjs:1431)` |
| `search_explore` | 공개 트리 검색·자동완성 선택(↑·↓·Enter) | 둘러보기 트리 | 없음 | 로컬: 직접 입력한 검색어·제안 선택 | ① | `load(public/v41/community-panel.mjs:1184)` · `onsubmit(public/v41/community-panel.mjs:1441)` |
| `clear_explore_search` | 검색어 지우기·검색 닫기 | 둘러보기 트리 | 없음 | 없음 | ① | `onclick(public/v41/community-panel.mjs:1412)` · `closeSearch(public/v41/community-panel.mjs:1423)` |
| `set_explore_display` | 공개 카드 표시 방식 저장(↑·↓·Home·End·Enter·공백) | 둘러보기 트리 | 없음 | 로컬: 표지·서재·보드·지도 | ② | `choose(public/v41/community-discover-views.mjs:79)` · `onkeydown(public/v41/community-discover-views.mjs:113)` |
| `rotate_explore_cards` | 카드 보기 자동 순환 전환 | 둘러보기 트리 | 없음 | 로컬: 켜기·끄기 | ② | `setRotate(public/v41/community-discover-views.mjs:87)` |
| `set_explore_sort` | 목록 정렬(↑·↓·Enter) | 둘러보기 트리 | 없음 | 로컬: 최신·인기 | ① | `chooseSort(public/v41/community-panel.mjs:228)` |
| `set_tree_feed_scope` | 전체·팔로우 트리 전환 | 둘러보기 트리 | 없음 | 로컬: 범위 선택 | ① | `onclick(public/v41/community-panel.mjs:326)` |
| `search_region` | 나라 찾기 | 둘러보기 지역 메뉴 | 없음 | 로컬: 나라 검색어 | ① | `paintRegionSearchResults(public/v41/community-panel.mjs:394)` |
| `set_explore_region` | 전 세계·내 나라·다른 나라로 보기 | 둘러보기 트리 | 없음 | 로컬: 지역 선택 | ② | `regionPicked(public/v41/community-panel.mjs:369)` |
| `favorite_country` | 나라 즐겨찾기 추가·해제 | 둘러보기 지역 메뉴 | 없음 | 로컬: 나라·여부 | ② | `toggleFavoriteCountry(public/v41/community-panel.mjs:357)` |
| `clear_owner_filter` | 특정 공개자 필터 지우기 | 둘러보기 트리 | 없음 | 없음 | ① | `onclick(public/v41/community-panel.mjs:491)` |
| `load_more_trees` | 다음 공개 트리 묶음 불러오기 | 둘러보기 트리 | 없음 | 없음 | ① | `load(public/v41/community-panel.mjs:1234)` |
| `retry_explore_feed` | 피드 읽기 다시 시도 | 둘러보기 | 없음 | 없음 | ① | `load(public/v41/community-panel.mjs:1222)` · `onclick(public/v41/community-moments.mjs:238)` |
| `retry_tree_art` | 표지 보기 불러오기 재시도 | 둘러보기 카드 | selected / 보이는 별칭 | 없음 | ① | `again(public/v41/community-panel.mjs:1015)` |
| `open_tree_preview` | 미리보기 입구가 있을 때 상세·반응 판 열기 | 둘러보기·방문 | selected / 보이는 별칭 | 없음 | ① | `openPreview(public/v41/community-panel.mjs:979)` |
| `record_from_preview` | 같은 주제로 새 기록 입력 시작, 저장 별도 | 트리 미리보기 | selected / 보이는 별칭 | 로컬: 주제 사용 확인 | ① | `onStartRecord(public/v41/community-panel.mjs:886)` |
| `open_favorites` | 즐겨찾기 판 열기 | 둘러보기 | 없음 | 없음 | ① | `openFavorites(public/v41/community-panel.mjs:1568)` |
| `switch_favorite_tab` | 가수·트리·가수 추가 목록 전환 | 즐겨찾기 | 없음 | 로컬: 탭 선택 | ① | `showFavorites(public/v41/community-panel.mjs:1543)` |
| `search_artist` | 가수 목록 검색 | 가수 추가 | 없음 | 로컬: 검색어 | ① | `paintCatalog(public/v41/community-panel.mjs:1478)` · `oninput(public/v41/community-panel.mjs:1580)` |
| `favorite_artist` | 기기에 가수 즐겨찾기 저장·해제 | 가수 추가 | selected | 로컬: 선택한 가수·여부 | ② | `saveArtist(public/v41/community-panel.mjs:1470)` |
| `filter_by_artist` | 가수별 필터 선택·해제, 순간은 기억함 | 즐겨찾기·둘러보기 순간 | selected | 로컬: 가수 선택 또는 전체 | ② | `selectTreeArtist(public/v41/community-panel.mjs:1561)` · `selectFavoriteArtist(public/v41/community-moments.mjs:535)` |
| `more_favorite_trees` | 다음 트리 묶음 보기 | 즐겨찾기 트리 | 없음 | 없음 | ① | `appendTrees(public/v41/community-panel.mjs:1521)` |
| `favorite_tree` | 공개 트리 즐겨찾기·해제 | 둘러보기·방문 | selected / 보이는 별칭 | 로컬: 원하는 상태 | ③ | `favorite(public/v41/community-panel.mjs:559)` |
| `open_explore_panel` | 더 보기·인기 무대·범위·지역·모양·공개자·방문·크기·정보·다시 보기 입구 | 둘러보기 | 없음 | 로컬: 현재 탭의 판 선택 | ① | `selectTab(public/v41/community-panel.mjs:1254)` · `renderPopularStages(public/v41/community-panel.mjs:1602)` |

### 둘러보기 순간·사람·방문

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `set_explore_moment_playback` | 소리 전환 또는 자동 넘김 단추로 이동, 선호 변경은 분리 | 둘러보기 순간 | 없음 | 로컬: 자동 넘김 입구·소리 | ① | `setAutoNext(public/v41/community-moments.mjs:82)` · `toggleSound(public/v41/community-moments.mjs:1162)` |
| `set_explore_moment_scope` | 전체·내 순간·특정 트리·팔로우로 전환 및 범위 초기화 | 둘러보기 순간 | 없음 | 로컬: 범위·필요한 트리 선택 | ② | `applyScope(public/v41/community-moments.mjs:653)` · `rememberScope(public/v41/community-moments.mjs:632)` |
| `open_moment_tree_picker` | 볼 트리 선택 판 열기·검색 | 둘러보기 순간 | 없음 | 로컬: 검색어 선택 입력 | ① | `openTreePicker(public/v41/community-moments.mjs:591)` · `paintTreeChoices(public/v41/community-moments.mjs:601)` |
| `set_moment_orientation` | 영상 방향 필터 저장 | 둘러보기 순간 | 없음 | 로컬: 전체·세로·가로 | ② | `rememberMomentOrientation(public/v41/community-moments.mjs:159)` |
| `include_still_moments` | 정지 이미지 포함 여부 저장 | 둘러보기 순간 | 없음 | 로컬: 포함 여부 | ② | `rememberIncludeStill(public/v41/community-moments.mjs:471)` |
| `step_explore_moment` | 이전·다음 이동(↑·↓·쓸기·휠), 입력·댓글·담기 중 제외 | 둘러보기 순간 | 없음 | 로컬: 방향 | ① | `bindMomentInput(public/v41/community-moment-input.mjs:7)` · `step(public/v41/community-moment-input.mjs:13)` · `step(public/v41/community-moments.mjs:1088)` |
| `open_explore_moment` | 옆 미리보기의 순간으로 이동 | 둘러보기 순간 | selected / 보이는 별칭 | 없음 | ① | `onclick(public/v41/community-moments.mjs:342)` |
| `restart_explore_moments` | 해당 목록 처음부터 다시 보기 | 순간 마지막 | 없음 | 없음 | ① | `onclick(public/v41/community-moments.mjs:802)` |
| `expand_moment_note` | 메모 펼치기·접기 | 둘러보기 순간 | selected | 로컬: 표시 여부 | ① | `onclick(public/v41/community-moments.mjs:74)` |
| `toggle_moment_info` | 정보 판 열기·접기, 상태 기억 | 둘러보기 순간 | 없음 | 로컬: 표시 여부 | ② | `onclick(public/v41/community-moments.mjs:393)` |
| `toggle_moment_preview` | 옆 미리보기 열기·접기, 상태 기억 | 둘러보기 순간 | 없음 | 로컬: 표시 여부 | ② | `onclick(public/v41/community-moment-preview.mjs:36)` |
| `resize_explore_moment` | 큰 화면·보통 화면 전환 | 둘러보기 순간 | 없음 | 로컬: 크기 선택 | ① | `onclick(public/v41/community-moments.mjs:415)` |
| `open_moment_owner_menu` | 트리·공개자 메뉴 열기 | 둘러보기 순간 | selected | 없음 | ① | `onclick(public/v41/community-moments.mjs:860)` |
| `filter_owner_moments` | 이 사람의 순간만 보기·복귀 | 둘러보기 순간 | selected / 보이는 별칭 | 로컬: 범위 선택 | ① | `changeOwnerScope(public/v41/community-moments.mjs:507)` · `onclick(public/v41/community-moments.mjs:896)` |
| `open_moment_tree` | 현재 순간을 공개 방문 또는 내 트리에서 열기 | 둘러보기 순간 | selected / 보이는 별칭 | 없음 | ① | `action(public/v41/community-moments.mjs:174)` · `onOpenOwnMoment(public/v41/shell/message-community.mjs:52)` |
| `open_related_tree` | 같은 영상·가수·인기·같은 사람의 다른 트리 보기 | 둘러보기 순간 | selected / 보이는 별칭 | 없음 | ① | `onclick(public/v41/community-moment-trees.mjs:120)` · `onclick(public/v41/community-moments.mjs:124)` |
| `open_same_moment` | 같은 순간이 담긴 공개 트리 목록 보기·재시도 | 같은 순간 안내 | selected / 보이는 별칭 | 없음 | ① | `loadTrees(public/v41/same-moment-appeal.mjs:162)` |
| `open_public_owner` | 선택한 공개 카드의 만든 사람 또는 보이는 공개자 페이지 열기 | 내 소식·댓글·둘러보기·첫 화면 | selected / 보이는 별칭 | 없음 | ① | `openRoute(public/v41/person-page.mjs:246)` |
| `more_person_moments` | 공개 순간 더 보기 | 사람 페이지 | selected | 없음 | ① | `personMoments(public/v41/person-page.mjs:205)` |
| `retry_person` | 공개 기록 다시 받기 | 사람 페이지 | selected | 없음 | ① | `load(public/v41/person-page.mjs:98)` |
| `copy_person_link` | 사람 페이지 주소 복사 | 사람 페이지 | selected | 로컬: 공유 대상 확인 | ③ | `copyAddress(public/v41/person-page.mjs:102)` |
| `open_person_shelf` | 공개자의 서재 방문 | 사람 페이지·방문 | selected / 보이는 별칭 | 없음 | ① | `openRoute(public/v41/shell/owner-visit-screen.mjs:79)` |
| `open_public_visit` | 선택한 공개 트리·순간 방문 | 둘러보기·사람·즐겨찾기 | selected / 보이는 별칭 | 없음 | ① | `onVisitTree(public/v41/community-panel.mjs:1145)` · `openShare(public/v41/shell/owner-visit-screen.mjs:71)` |
| `leave_visit` | 방문 마치고 원래 화면으로 | 방문·사람 페이지 | 없음 | 없음 | ① | `leave(public/v41/shell/owner-visit-screen.mjs:30)` · `goBack(public/v41/person-page.mjs:67)` |
| `open_visit_save` | 트리·순간 담기 판 열기 | 방문 | selected / 보이는 별칭 | 로컬: 트리·순간 | ① | `open(public/v41/visit-tree-save-ui.mjs:114)` |
| `select_visit_items` | 후보 더 보기·고르기·도착지 중복 점검 | 방문 담기 | 없음 | 로컬: 순간·도착 트리 | ① | `addBatch(public/v41/visit-tree-save-ui.mjs:174)` · `collectDuplicate(public/v41/visit-tree-save-ui.mjs:155)` |
| `save_visit_tree` | 공개 트리 중 고른 순간을 내 서재에 저장 | 방문 담기 | selected / 보이는 별칭 | 로컬: 도착지·선택 순간·중복·순서 | ② | `saveVisitTree(public/v41/visit-tree-save-ui.mjs:212)` |
| `save_visit_moment` | 공개 순간 하나를 내 트리에 담기 | 방문·미리보기 | selected / 보이는 별칭 | 로컬: 내 트리·중복 허용 여부 | ② | `saveVisitMoment(public/v41/visit-tree-save-ui.mjs:213)` · `save(public/v41/community-panel.mjs:816)` |
| `open_feed_add` | 담을 내 트리 목록 보기 | 둘러보기 순간 | selected | 없음 | ① | `openAddDialog(public/v41/community-moment-dialogs.mjs:25)` |
| `save_feed_moment` | 내 트리에 공개 순간을 복사, 방문 담기와 다른 저장 경로 | 둘러보기 순간 | selected / 보이는 별칭 | 로컬: 기존 내 트리 선택 | ② | `onAddToTree(public/v41/community-moment-dialogs.mjs:41)` · `apply(public/v41/shell/message-community.mjs:47)` |
| `copy_moment_share` | 공개 순간 공유 주소 복사 | 둘러보기 순간 | selected / 보이는 별칭 | 로컬: 실제 공유 건 확인 | ③ | `copyShare(public/v41/community-moment-dialogs.mjs:172)` |
| `set_moment_auto_next` | 영상 끝에서 다음 순간으로 자동 이동하도록 설정 | 둘러보기 순간 | 없음 | 로컬: 켜기·끄기 | ② | `setAutoNext(public/v41/community-moments.mjs:82)` |

### 반응·댓글·번역·관계와 신고

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_reaction_choices` | 길게 누르거나 우클릭·Enter·공백 길게 눌러 반응 펼치기 | 공개 트리 | selected / 보이는 별칭 | 없음 | ① | `reveal(public/v41/community-panel.mjs:601)` |
| `react_tree` | 공개 트리 하트·다른 반응 남기기 또는 취소 | 둘러보기·방문 | selected / 보이는 별칭 | 로컬: 반응·원하는 상태 | ③ | `react(public/v41/community-panel.mjs:588)` · `react(public/v41/community-panel.mjs:612)` |
| `react_moment` | 공개 순간 마음 또는 취소 | 공개 순간·트리의 순간 목록 | selected / 보이는 별칭 | 로컬: 원하는 상태 | ③ | `toggleHeart(public/v41/community-moment-reactions.mjs:31)` · `momentReact(public/v41/community-moment-list.mjs:88)` · `onclick(public/v41/detail-reactions.mjs:97)` |
| `vote_stage` | 해당 무대 투표·취소 | 공개 트리·책 상세 | selected | 로컬: 투표 여부 | ③ | `toggleStage(public/v41/community-stages.mjs:41)` · `onclick(public/v41/community-panel.mjs:546)` · `toggleStage(public/v41/views/book/book-extra.js:207)` |
| `read_comments` | 선택한 공개 트리의 댓글 보기 | 둘러보기·방문 | selected / 보이는 별칭 | 없음 | ① | `comments(public/v41/community-panel.mjs:686)` |
| `more_comments` | 접힌 댓글·답글 펼치기와 이전 댓글 더 보기 | 댓글 판 | selected | 로컬: 범위 선택 | ① | `comments(public/v41/community-panel.mjs:686)` · `onclick(public/v41/community-comment-thread.mjs:52)` |
| `open_reply` | 선택한 댓글 아래 답글 입력 열기 | 댓글 판 | selected | 없음 | ① | `onclick(public/v41/community-comment-thread.mjs:78)` |
| `add_comment` | 공개 댓글·답글 작성 | 트리·순간 댓글 | selected / 보이는 별칭 | 로컬: 부모 댓글 선택 여부·본문 | ③ | `comment(public/v41/community-panel.mjs:666)` · `momentComment(public/v41/community-moment-dialogs.mjs:157)` · `momentComment(public/v41/community-moment-list.mjs:138)` |
| `edit_comment` | 수정 단추가 있는 내 댓글 수정 | 트리 댓글 | selected | 로컬: 수정한 본문 | ③ | `editComment(public/v41/community-panel.mjs:718)` |
| `trash_comment` | 내 댓글 지우기 안내만, 30일 복구 지원 후에도 공개 영향은 별도 이중 확인 | 트리·순간 댓글 | selected | 없음 | ④ | `removeComment(public/v41/community-panel.mjs:654)` · `removeComment(public/v41/community-moment-list.mjs:121)` · `removeComment(public/v41/community-moment-dialogs.mjs:89)` |
| `translate_text` | 원문을 명시적으로 확인한 경우만 번역 | 공개 글·댓글 | selected | 로컬: 언어·보낼 글 확인 | ② | `runTranslation(public/v41/text-translation.mjs:513)` |
| `show_original_text` | 원문·이미 받은 번역 간 전환 | 번역 결과 | selected | 로컬: 표시 선택 | ① | `restore(public/v41/text-translation.mjs:481)` |
| `choose_translation_target` | 번역 언어 선택(↑·↓·Esc), 추가 번역 요청은 분리 | 번역 언어 메뉴 | 없음 | 로컬: 표시된 언어 | ② | `keydown(public/v41/text-translation.mjs:383)` · `chooseLang(public/v41/text-translation.mjs:543)` |
| `ask_translation` | 직접 지정한 글의 번역 질문 판 열기, 원문 자동 전송 금지 | 번역 메뉴 | selected | 로컬: 전송할 자료 확인 | ② | `askAi(public/v41/text-translation.mjs:428)` |
| `follow_person` | 팔로우·취소 | 공개자·방문·사람·순간 | selected / 보이는 별칭 | 로컬: 원하는 상태 | ③ | `bind(public/v41/community-follows.mjs:66)` · `follow(public/v41/community-follows.mjs:89)` |
| `open_follows` | 팔로우 목록과 사람 페이지 입구 보기 | 기록 설정 | 없음 | 없음 | ① | `load(public/v41/shell/follow-settings.mjs:105)` |
| `unfollow_from_settings` | 선택한 사람 팔로우 끊기 | 팔로우 목록 | selected | 로컬: 사람 확인 | ③ | `unfollow(public/v41/shell/follow-settings.mjs:80)` |
| `undo_unfollow` | 직전 취소 되돌리기, 재팔로우에 해당 | 팔로우 목록 | selected | 로컬: 사람 재확인 | ③ | `restore(public/v41/shell/follow-settings.mjs:94)` |
| `block_owner` | 공개자 차단 | 공개 트리 더보기 | selected / 보이는 별칭 | 로컬: 해당 트리의 공개자 확인 | ③ | `block(public/v41/community-panel.mjs:768)` |
| `open_blocks` | 차단한 공개자 목록 보기 | 기록 설정 | 없음 | 없음 | ① | `load(public/v41/shell/blocked-settings.mjs:47)` |
| `unblock_owner` | 선택한 공개자 차단 해제 | 차단 목록 | selected | 로컬: 사람 확인 | ③ | `unblockOwner(public/v41/shell/blocked-settings.mjs:37)` |
| `hide_viewer_content` | 순간·트리·사람 그만 보기 | 둘러보기·순간 | selected / 보이는 별칭 | 로컬: 범위 선택 | ② | `hide(public/v41/community-viewer-hide.mjs:134)` · `onclick(public/v41/community-moments.mjs:856)` · `hide(public/v41/community-panel.mjs:788)` |
| `undo_viewer_hide` | 방금 숨긴 항목 다시 보기 | 숨김 알림 | selected | 로컬: 직전 숨김 확인 | ② | `undo(public/v41/community-moments.mjs:754)` · `undo(public/v41/community-panel.mjs:790)` |
| `open_viewer_hides` | 그만 보기 목록 확인 | 기록 설정 | 없음 | 없음 | ① | `paint(public/v41/shell/viewer-hide-settings.mjs:20)` |
| `unhide_viewer_content` | 선택한 항목 숨김 해제 | 그만 보기 설정 | selected | 로컬: 항목 확인 | ② | `forget(public/v41/community-viewer-hide.mjs:161)` · `onclick(public/v41/shell/viewer-hide-settings.mjs:43)` |
| `clear_viewer_hides` | 숨김을 모두 해제, 이전 목록 복구 전제 | 둘러보기·기록 설정 | 없음 | 로컬: 해제 범위 확인 | ② | `clear(public/v41/community-viewer-hide.mjs:168)` · `onclick(public/v41/community-moments.mjs:474)` · `onclick(public/v41/shell/viewer-hide-settings.mjs:53)` |
| `report_share` | 트리 신고 | 공개 트리 더보기 | selected / 보이는 별칭 | 로컬: 신고 사유 | ③ | `report(public/v41/community-panel.mjs:761)` |
| `report_moment` | 순간 신고 | 공개 순간 더보기 | selected / 보이는 별칭 | 로컬: 신고 분류·기타면 상세 필수 | ③ | `reportMoment(public/v41/community-moments.mjs:229)` |
| `read_moment_comments` | 선택한 공개 순간 댓글 보기 | 둘러보기 순간·공개 트리의 순간 | selected / 보이는 별칭 | 없음 | ① | `openComments(public/v41/community-moment-dialogs.mjs:130)` · `paintComments(public/v41/community-moment-list.mjs:145)` · `onclick(public/v41/detail-reactions.mjs:112)` |

### 서재·책장과 책 미리보기

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `search_shelf` | 서재 책 찾기 | 서재 | 없음 | 로컬: 검색어 | ① | `input(public/v41/views/shelf/shelf.js:570)` |
| `filter_shelf` | 전체·공개 트리로 거르기 | 서재 | 없음 | 로컬: 범위 선택 | ① | `click(public/v41/views/shelf/shelf.js:571)` |
| `reset_shelf` | 검색·필터 풀고 책장으로 이동 | 서재 | 없음 | 없음 | ② | `click(public/v41/views/shelf/shelf.js:569)` |
| `move_shelf` | 이전·다음 책 이동(←·→·끌기) | 서재 | 없음 | 로컬: 방향 | ① | `bindCarouselMoves(public/v41/views/shelf/shelf.js:574)` · `keydown(public/v41/views/shelf/shelf.js:618)` |
| `open_shelf_menu` | 책별 관리·공유·꼬리표·정리 메뉴 열기, 조건부 | 서재 | selected / 보이는 별칭 | 없음 | ① | `openBookMenu(public/v41/views/shelf/shelf.js:521)` · `openManageTree(public/v41/views/shelf/shelf.js:550)` |
| `open_shelf_news` | 해당 트리의 내 소식 열고 확인 표시 | 서재 | selected / 보이는 별칭 | 없음 | ③ | `recordNewsSeen(public/v41/views/shelf/shelf.js:122)` · `click(public/v41/views/shelf/shelf.js:560)` |
| `resume_shelf` | 보던 순간의 책·목록 이어 보기, 빈 서재는 새 기록 판 | 서재 | selected | 없음 | ② | `onclick(public/v41/views/shelf/shelf.js:385)` |
| `open_recent_shelf_moment` | 최근 추가한 순간 재생 판 열기 | 서재 | selected / 보이는 별칭 | 없음 | ① | `openRecentMoment(public/v41/views/shelf/shelf.js:394)` |
| `open_shelf_book` | 현재 책 안에서 펼치기·닫기(Esc)·서재 복귀, 다른 표지 선택은 분리 | 서재 | 없음 | 로컬: 열기·닫기·서재 복귀 | ① | `openBook(public/v41/views/shelf/shelf-reader.js:240)` · `closeBook(public/v41/views/shelf/shelf-reader.js:252)` |
| `return_to_shelf` | 서재로 돌아가기 | 책 미리보기·서재에서 연 책 | 없음 | 없음 | ① | `backToShelf(public/v41/views/shelf/shelf.js:608)` · `click(public/v41/views/book/book.js:7)` |
| `turn_shelf_page` | 앞뒤 넘기기(←·→·끌기) | 서재 책 미리보기 | 없음 | 로컬: 방향 | ① | `turnPage(public/v41/views/shelf/shelf-reader.js:260)` · `bindBookDrag(public/v41/views/shelf/shelf-reader.js:295)` |
| `play_shelf_video` | 오른쪽 쪽의 영상 재생 | 서재 책 미리보기 | selected | 없음 | ① | `mountVideo(public/v41/views/shelf/shelf.js:616)` |
| `open_moment_search` | 내 순간 찾기 판 표시·숨김 | 내 서재 | 없음 | 없음 | ① | `setOpen(public/v41/views/shelf/shelf-moment-search.js:102)` |
| `search_my_moments` | 내 순간 찾기, Esc로 검색어 지운 뒤 닫기 | 내 서재 | 없음 | 로컬: 직접 입력한 검색어 | ① | `render(public/v41/views/shelf/shelf-moment-search.js:200)` · `keydown(public/v41/views/shelf/shelf-moment-search.js:201)` |
| `more_my_moments` | 검색 결과 더 보기 | 내 서재 검색 | 없음 | 없음 | ① | `click(public/v41/views/shelf/shelf-moment-search.js:217)` |
| `open_shelf_result` | 내 순간 검색 결과 열기, 트리 확인 상태 변경 여부 대조 | 내 서재 검색 | selected / 보이는 별칭 | 없음 | ② | `openMoment(public/v41/views/shelf/shelf-moment-search.js:168)` · `openMomentInShelf(public/v41/views/shelf/shelf.js:593)` |
| `select_shelf_cover` | 다른 책 표지로 진입, 트리별 소식 확인 시각 기록 주의 | 서재 | selected / 보이는 별칭 | 로컬: 직접 고른 표지 | ② | `openReader(public/v41/views/shelf/shelf-reader.js:178)` · `recordNewsSeen(public/v41/views/shelf/shelf.js:510)` |
| `show_shelf_manage` | 표지를 길게 눌러 관리 단추 표시 | 서재 | selected / 보이는 별칭 | 없음 | ① | `onDown(public/v41/views/shelf/shelf-views.mjs:82)` · `add(public/v41/views/shelf/shelf-views.mjs:90)` |

### 트리·길·연결 이야기

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `move_tree_view` | 이동·확대·축소·처음·맞춤(방향·더하기·등호·빼기·Home), 위치 저장 제외 | 트리 | 없음 | 로컬: 동작 선택 | ① | `keydown(public/v41/views/tree/tree.js:755)` · `fitAll(public/v41/views/tree/tree.js:800)` |
| `toggle_tree_branch` | 가지 묶음 펼치기·접기, 위치 저장 제외 | 트리 | selected / 보이는 별칭 | 로컬: 표시 여부 | ① | `click(public/v41/views/tree/tree.js:714)` · `draw(public/v41/views/tree/tree.js:746)` |
| `peek_tree_moment` | 길게 눌러 순간을 미리 보고 Esc로 닫기 | 트리 | selected / 보이는 별칭 | 없음 | ① | `showPeek(public/v41/views/tree/tree.js:434)` |
| `expand_tree_relation` | 가지 위 연결 이유 펼치기·접기 | 트리 | selected | 로컬: 표시 여부 | ① | `toggle(public/v41/views/tree/tree.js:724)` |
| `open_tree_detail_view` | 선택 순간의 책·보드·지도 열기 | 트리 상세 | selected / 보이는 별칭 | 로컬: 보기 선택 | ① | `openBook(public/v41/views/tree/tree.js:1194)` · `openIn(public/v41/views/tree/tree.js:1197)` |
| `step_tree_relation` | 이전·다음 가지로 이동해 재생 | 트리 상세 | selected / 보이는 별칭 | 로컬: 방향·가지 선택 | ① | `goToMoment(public/v41/views/tree/tree.js:1213)` |
| `open_story_editor` | 이어진 두 순간의 한마디 입력 열기 | 트리 상세·책 | selected / 보이는 별칭 | 로컬: 다른 끝점 선택 | ① | `openWhyEditor(public/v41/views/tree/tree.js:943)` · `openStoryEditor(public/v41/views/book/book-extra.js:675)` |
| `write_story_relation` | 부모와 자식 사이의 한마디 저장, 관계 삭제 제외 | 트리 상세·책 | selected / 보이는 별칭 | 로컬: 두 끝점 대조·관계 글 | ② | `postMessage(public/v41/views/tree/tree.js:966)` · `postMessage(public/v41/views/book/book-extra.js:702)` · `apply(public/v41/shell/message-frames.mjs:132)` |
| `pin_tree_chain` | 선택 순간까지의 부모 사슬 임시 고정, 길 저장 안 함 | 읽기 전용 트리 상세 | selected / 보이는 별칭 | 없음 | ① | `onPin(public/v41/views/tree/tree-path-ui.mjs:411)` · `pinTransient(public/v41/views/tree/tree-path-ui.mjs:155)` · `pinTransient(public/v41/views/tree/tree-path-ui.mjs:414)` |
| `create_path` | 길 저장, 원래 트리 화면은 선택한 순간까지의 부모 사슬 사용 | 내 트리 | current_tree | 로컬: 순간 순서 확인·선택 입력(제목·감상·감정) | ② | `submitForm(public/v41/views/tree/tree-path-ui.mjs:187)` · `apply(public/v41/shell/message-frames.mjs:105)` · `createPath(public/v41/domain.mjs:445)` |
| `select_path` | 저장한 길 직접 선택·고정 풀기, 이름 줄 앞뒤 이동 | 트리 길 목록 | 없음 | 로컬: 길 직접 선택 | ① | `pinSaved(public/v41/views/tree/tree-path-ui.mjs:161)` · `unpin(public/v41/views/tree/tree-path-ui.mjs:174)` |
| `scroll_paths` | 이전·다음 길 이름 묶음 보기 | 트리 길 목록 | 없음 | 로컬: 방향 | ① | `stepChips(public/v41/views/tree/tree-path-ui.mjs:446)` |
| `expand_path_reflection` | 감상 펼치기·접기 | 트리 길 | selected | 로컬: 표시 여부 | ① | `click(public/v41/views/tree/tree-path-ui.mjs:422)` |
| `trash_path` | 길 원본을 30일 휴지통으로, 순간은 유지 | 트리 길 | selected | 로컬: 대상 길과 공개 상태 확인 | ② | `confirmDelete(public/v41/views/tree/tree-path-ui.mjs:220)` · `apply(public/v41/shell/message-frames.mjs:112)` |
| `play_path` | 현재 고정한 길 재생 | 트리 길 | 없음 | 없음 | ① | `openPlay(public/v41/views/tree/tree-path-ui.mjs:291)` |
| `control_path_playback` | 이전·다음·멈춤·계속·처음·재시도·닫기 | 길 재생 | 없음 | 로컬: 조작 선택 | ① | `closePlay(public/v41/views/tree/tree-path-ui.mjs:458)` · `toggle(public/v41/views/tree/tree-path-ui.mjs:461)` · `retry(public/v41/views/tree/tree-path-ui.mjs:463)` |
| `jump_path_moment` | 목록의 지정 순간부터 보기 | 길 재생 | selected | 로컬: 순간 선택 | ① | `jump(public/v41/views/tree/tree-path-ui.mjs:474)` |
| `open_path_segment_editor` | 끝 시간이 없는 영상의 구간 편집 판 열기 | 길 재생 | selected | 없음 | ① | `postMessage(public/v41/views/tree/tree-path-ui.mjs:470)` |
| `set_preview_tree_shape` | 나무 모양 전환 | 조건부 트리 미리보기 | 없음 | 로컬: 기본·장식 | ① | `onChange(public/v41/views/tree/xmas-preview.mjs:76)` |
| `set_preview_tree_top` | 꼭대기 별에 놓을 순간 바꾸기 | 조건부 트리 미리보기 | 없음 | 로컬: 첫 순간·최근 순간 | ① | `onChange(public/v41/views/tree/xmas-preview.mjs:77)` |
| `expand_tree_gift` | 선물 묶음 펼침·접기, 방향으로 장식 이동 | 조건부 장식 트리 | selected | 로컬: 묶음 선택 | ① | `onGift(public/v41/views/tree/xmas-ornament-view.mjs:336)` |
| `open_path_form` | 선택 순간까지의 경로를 고정하고 길의 제목·감상·감정 입력 시작 | 내 트리 | selected / 보이는 별칭 | 없음 | ① | `beginForm(public/v41/views/tree/tree-path-ui.mjs:146)` · `chainIds(public/v41/views/tree/tree-path-ui.mjs:147)` · `beginForm(public/v41/views/tree/tree-path-ui.mjs:415)` |
| `focus_preview_tree` | 장식 사이로 이동하거나 첫 순간에 맞추기(방향·Home) | 조건부 트리 미리보기 | 없음 | 로컬: 방향 또는 처음 | ① | `onKey(public/v41/views/tree/xmas-ornament-view.mjs:306)` · `goRoot(public/v41/views/tree/xmas-tree.mjs:238)` |
| `remember_tree_view` | 장면 이동·가지 펼침 뒤 마지막 위치와 배율 기억 | 내 트리 보기 | current_tree | 로컬: 현재 보기 확인 | ② | `rememberView(public/v41/views/tree/tree.js:557)` · `setItem(public/v41/views/tree/tree.js:567)` · `rememberView(public/v41/views/tree/tree.js:752)` · `rememberView(public/v41/views/tree/tree.js:764)` |

### 책·목차와 재생

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `turn_book_page` | 앞뒤로 쪽 넘기기(←·→·가장자리 끌기) | 책 | 없음 | 로컬: 방향 | ① | `autoTurn(public/v41/views/book/book.js:389)` |
| `change_book_spread` | 한 쪽·두 쪽 보기 저장 | 책 | 없음 | 로컬: 표시 선택 | ② | `setViewChoice(public/v41/views/book/book.js:157)` |
| `set_book_magnifier` | 돋보기 켜기·끄기 | 책 | 없음 | 로컬: 표시 여부 | ② | `onclick(public/v41/views/book/book-extra.js:838)` |
| `open_book_index` | 목차·최근·여정 목록 열기 | 책 | 없음 | 없음 | ① | `openArchive(public/v41/views/book/book.js:466)` |
| `set_book_toc_view` | 흐름·쪽별 표시 전환 | 책 목차 | 없음 | 로컬: 보기 선택 | ① | `renderToc(public/v41/views/book/book-extra.js:834)` |
| `select_book_chapter` | 목차에서 직접 장·쪽을 골라 이동 | 책·서재의 목차 | 없음 | 로컬: 목차 항목 | ① | `click(public/v41/views/shelf/shelf-reader.js:70)` · `click(public/v41/views/book/book.js:495)` |
| `open_book_branch` | 가지 선택 판 열기 | 책 | 없음 | 없음 | ① | `openBranch(public/v41/views/book/book.js:511)` |
| `search_book_branch` | 가지 검색·더 보기 | 책 가지 판 | 없음 | 로컬: 검색어 또는 더 보기 | ① | `input(public/v41/views/book/book.js:517)` · `onclick(public/v41/views/book/book.js:518)` |
| `select_book_branch` | 갈림길에서 고른 가지로 이동 | 책 가지 판 | 없음 | 로컬: 갈림길 항목 | ① | `onclick(public/v41/views/book/book.js:519)` |
| `open_book_moment_menu` | 순간 더보기·표지 선택 입구 열기 | 책 | selected / 보이는 별칭 | 없음 | ① | `openMomentMenu(public/v41/views/book/book-extra.js:283)` |
| `expand_book_text` | 긴 제목·메모 펼치기·접기 | 책 | selected | 로컬: 항목 선택 | ① | `toggle(public/v41/views/book/book-extra.js:373)` · `toggle(public/v41/views/book/book-extra.js:406)` |
| `open_book_editor` | 제목·메모에서 해당 순간 고치기 판 열기 | 내 책 | selected / 보이는 별칭 | 없음 | ① | `postMessage(public/v41/views/book/book-extra.js:414)` |
| `open_book_viewer` | 미디어 크게 보기, Esc로 닫기 | 책 상세 | selected | 없음 | ① | `openViewer(public/v41/views/book/book.js:425)` |
| `open_book_tree` | 책 끝에서 다른 트리의 책 열기 | 책 끝 | selected / 보이는 별칭 | 없음 | ① | `openBook(public/v41/views/book/book-extra.js:385)` |
| `open_next_moment` | 이 순간 다음에 이어 쓸 입력 판 | 내 책 | selected / 보이는 별칭 | 없음 | ① | `requestNextMoment(public/v41/views/book/book-extra.js:382)` |
| `jump_book_start` | 첫 순간으로 돌아가기 | 책 끝 | 없음 | 없음 | ① | `goTo(public/v41/views/book/book-extra.js:380)` |
| `dismiss_story_tip` | 연결 이야기 도움말 다시 보지 않기 | 책 | 없음 | 없음 | ② | `setItem(public/v41/views/book/book-extra.js:686)` |
| `play_book_inline` | 쪽 안 영상 재생·처음부터 보기 | 책 | selected / 보이는 별칭 | 로컬: 재생 시작 방식 | ① | `playInline(public/v41/views/book/book-extra.js:295)` · `playTiktokInlineBook(public/v41/views/book/book-extra.js:313)` |
| `start_book_playback` | 전체 이어 보기 시작 | 책 | 없음 | 없음 | ① | `openPlayback(public/v41/views/book/book-playback.mjs:344)` |
| `start_book_reel` | 릴로 보기 시작 | 책 더보기 | 없음 | 없음 | ① | `openPlayback(public/v41/views/book/book-playback.mjs:534)` |
| `open_video_playlist` | 외부 재생목록에서 이어 보기, 보낼 영상 목록 확인 | 책 더보기 | 없음 | 로컬: 대상 영상 확인 | ③ | `href(public/v41/views/book/book-playback.mjs:503)` |
| `control_book_playback` | 이어 보기·릴·목록·앞뒤·멈춤·계속·처음·재시도·닫기(←·→·공백·Esc) | 책 재생·릴 | 없음 | 로컬: 조작 선택 | ① | `togglePlay(public/v41/views/book/book-playback.mjs:463)` · `click(public/v41/views/book/book-playback.mjs:656)` · `keydown(public/v41/views/book/book-playback.mjs:697)` |
| `jump_book_playback` | 재생 목록의 볼 수 있는 순간으로 이동 | 책 재생 | selected / 보이는 별칭 | 없음 | ① | `goTo(public/v41/views/book/book-playback.mjs:89)` |

### 보드·카드·감상

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `move_board_view` | 화면 끌기·확대·축소·전체 맞춤 | 보드 | 없음 | 로컬: 동작 선택 | ① | `fitAllByUser(public/v41/views/board/board.js:257)` · `zoomAtCenter(public/v41/views/board/board.js:264)` · `bindBoardPointerInput(public/v41/views/board/board-input.js:83)` |
| `set_board_background` | 배경 바꾸기, 지도와 같은 설정 | 보드 | 없음 | 로컬: 자동·종이·밤 | ② | `bindBoardBackgroundMenu(public/v41/views/board/board-appearance.js:67)` · `setBoardTheme(public/v41/views/board/board-appearance.js:104)` |
| `change_board_mode` | 날짜순·내 배치 전환 | 보드 | 없음 | 로컬: 보기 선택 | ② | `setBoardMode(public/v41/views/board/board-order.js:62)` |
| `dismiss_board_guide` | 내 배치 안내 닫음 기록 | 보드 내 배치 | 없음 | 없음 | ② | `setItem(public/v41/views/board/board-order.js:52)` |
| `set_board_order` | 표시 순서·배치를 초기화하고 날짜순으로 전환 | 내 보드 | current_tree | 로컬: 대상 판 확인 | ② | `resetBoardOrder(public/v41/views/board/board-order.js:209)` · `saveBoardLayout(public/v41/views/board/board-order.js:273)` |
| `move_board_card` | 카드 끌어놓기·앞뒤 한 칸 옮기기 | 내 보드 | selected / 보이는 별칭 | 로컬: 직접 잡은 위치 또는 방향 | ② | `commitInsert(public/v41/views/board/board-order.js:176)` · `moveCardOrder(public/v41/views/board/board-order.js:200)` |
| `undo_board_change` | 배치 변경 취소·다시 실행(Ctrl+Z·Ctrl+Shift+Z) | 내 보드 | current_tree | 로컬: 방향·이력 대조 | ② | `undo(public/v41/views/board/board-order.js:317)` · `redo(public/v41/views/board/board-order.js:321)` · `keydown(public/v41/views/board/board-order.js:397)` |
| `open_board_tools` | 왼쪽 도구 펼치기·접기 | 보드 도구가 보일 때 | 없음 | 로컬: 표시 여부 | ① | `click(public/v41/views/board/board-wiring.js:46)` |
| `filter_board` | 매체·첫 순간·미연결·꼬리표로 거르기 | 보드 도구 | 없음 | 로컬: 분류·꼬리표 | ① | `applyFilters(public/v41/views/board/board-filters.js:83)` · `change(public/v41/views/board/board-wiring.js:34)` |
| `preview_board_theme` | 현재 판에서 테마 견본 적용 | 보드 도구 노출 시 | 없음 | 로컬: 표시된 테마 | ① | `click(public/v41/views/board/board-wiring.js:36)` |
| `choose_default_board_style` | 새 카드 핀·모양 기본 선택, 표시되지 않으면 선언 금지 | 보드 도구·기본 숨김 | 없음 | 로컬: 핀·카드 선택 | ① | `change(public/v41/views/board/board-wiring.js:44)` · `change(public/v41/views/board/board-wiring.js:45)` |
| `open_board_more` | 편집·삭제·지도·이동 더보기 열기 | 보드 상세 | selected | 없음 | ① | `onclick(public/v41/views/board/board-extras.js:520)` |
| `set_board_style` | 선택한 카드의 핀 또는 모양 한 단계 변경 | 보드 상세·고급 표시 | selected / 보이는 별칭 | 로컬: 핀·카드 중 하나 | ② | `onclick(public/v41/views/board/board-extras.js:640)` · `onclick(public/v41/views/board/board-extras.js:648)` |
| `set_board_feeling` | 마음 한마디 저장, 기존 메모 교체 | 보드 상세 | selected / 보이는 별칭 | 로컬: 비어 있지 않은 한마디, 최대 500자 | ② | `onclick(public/v41/views/board/board-extras.js:555)` · `persistBoard(public/v41/views/board/board-extras.js:570)` |
| `open_board_connection` | 이어진 카드로 이동·다음 길 고르기 | 보드 상세·갈림길 | selected / 보이는 별칭 | 로컬: 연결 선택 | ① | `moveViaConnection(public/v41/views/board/board-wiring.js:15)` · `click(public/v41/views/board/board-wiring.js:22)` |
| `open_board_map` | 그 순간을 지도에서 보기 | 보드 상세 | selected / 보이는 별칭 | 없음 | ① | `click(public/v41/views/board/board-selection.js:229)` |
| `open_board_viewer` | 썸네일 또는 크게 보기로 감상 판 열기 | 보드·상세 | selected / 보이는 별칭 | 없음 | ① | `openViewer(public/v41/views/board/board-focus.js:95)` · `openViewer(public/v41/views/board/board-detail.js:95)` |
| `control_board_playback` | 처음·선택 카드부터 재생, 이전·다음·일시정지·계속·다시 걷기·종료(Esc) | 보드 감상 | 없음 | 로컬: 조작 선택 | ① | `startCinemaV11(public/v41/views/board/board-cinema.js:266)` · `setCinemaPosition(public/v41/views/board/board-cinema.js:273)` · `dismissCinemaV11(public/v41/views/board/board-cinema.js:276)` |
| `seek_board_playback` | 진행 막대에서 장면으로 이동 | 보드 감상 | 없음 | 로컬: 직접 고른 위치 | ① | `setCinemaPosition(public/v41/views/board/board-cinema.js:285)` |
| `enter_board_scene` | 지금 장면의 카드로 이동 또는 마지막 순간 크게 보기 | 보드 감상·끝 카드 | selected | 로컬: 동작 선택 | ① | `focusBoardMoment(public/v41/views/board/board-cinema.js:291)` · `openViewer(public/v41/views/board/board-cinema.js:303)` |
| `open_board_route` | 앞뒤 순간으로 이동하거나 갈림길 목록 열기(Esc로 닫기) | 보드 상세 | selected | 로컬: 이전·다음 | ① | `connRow(public/v41/views/board/board-selection.js:139)` · `connRow(public/v41/views/board/board-selection.js:141)` · `focusBoardMoment(public/v41/views/board/board-extras.js:573)` |

### 지도·잇기와 조건부 그래프

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `set_map_view` | 연결·꼬리표·시간 보기 전환 | 지도 | 없음 | 로컬: 보기 선택 | ② | `setView(public/v41/views/network/network-layout.js:438)` · `onclick(public/v41/views/network/network.js:536)` |
| `set_map_background` | 배경 바꾸기, 보드와 같은 저장값 | 지도 | 없음 | 로컬: 자동·종이·밤 | ② | `postMessage(public/v41/views/network/network.js:115)` |
| `open_map_help` | 점·선 조작 도움말 보기 | 지도 배경·상세 더보기 | 없음 | 없음 | ① | `toast(public/v41/views/network/network.js:110)` · `onclick(public/v41/views/network/network-detail.js:318)` |
| `move_map_view` | 확대·축소·전체·이전·다음·마지막 초점, 직접 끌기·휠 이동 | 지도 | 없음 | 로컬: 조작 선택 | ① | `zoomAt(public/v41/views/network/network.js:514)` · `overview(public/v41/views/network/network.js:521)` · `wheel(public/v41/views/network/network-input.js:295)` |
| `focus_map_first` | 첫 순간으로 초점 이동 | 지도 | 없음 | 없음 | ① | `selectMoment(public/v41/views/network/network.js:535)` |
| `focus_map_node` | 방향·Home·End로 점 이동, Enter·공백으로 선택, Esc로 해제 | 지도 | 없음 | 로컬: 방향 선택 | ① | `kbHighlight(public/v41/views/network/network-input.js:292)` |
| `select_map_group` | 군집·꼬리표 선택 | 지도 | 없음 | 로컬: 현재 보이는 묶음 | ① | `selectCluster(public/v41/views/network/network-selection.js:167)` · `selectTagCluster(public/v41/views/network/network-selection.js:242)` |
| `open_map_groups` | 군집 더보기 펼치기·Esc로 닫기 | 모바일 지도 | 없음 | 없음 | ① | `onclick(public/v41/views/network/network-selection.js:53)` |
| `read_map_edge` | 선을 눌러 연결 이유 보기 | 지도 | selected | 로컬: 선 직접 선택 | ① | `paintEdgeTip(public/v41/views/network/network-input.js:194)` |
| `clear_map_selection` | 선택한 순간과 이유 표시 해제 | 지도 | 없음 | 없음 | ① | `clearSelection(public/v41/views/network/network-input.js:269)` |
| `open_map_more` | 추가 도구 메뉴 열기 | 지도 상세 | selected | 없음 | ① | `onclick(public/v41/views/network/network-detail.js:309)` |
| `expand_map_title` | 긴 제목 펼치기·접기 | 지도 상세 | selected | 로컬: 표시 여부 | ① | `onclick(public/v41/views/network/network-detail.js:291)` |
| `open_map_viewer` | 순간 크게 보기 | 지도 상세 | selected | 없음 | ① | `openViewer(public/v41/views/network/network-detail.js:137)` |
| `open_map_book` | 지도 상세에서 책으로 전환 | 지도 상세 | selected | 없음 | ① | `show(public/v41/shell/navigation-runtime.mjs:276)` |
| `open_map_connection` | 이어진 순간으로 이동 | 지도 상세 | selected / 보이는 별칭 | 없음 | ① | `selectMoment(public/v41/views/network/network-detail.js:330)` |
| `control_map_flight` | 따라가기 시작·이전·다음·멈춤·계속·끝(←·→·공백·Esc) | 지도 | 없음 | 로컬: 조작 선택 | ① | `start(public/v41/views/network/network-flight.js:298)` · `step(public/v41/views/network/network-flight.js:299)` · `setPaused(public/v41/views/network/network-flight.js:302)` · `keydown(public/v41/views/network/network-flight.js:312)` |
| `open_flight_moment` | 멈추고 도착한 순간 크게 보기 | 지도 따라가기 | selected | 없음 | ① | `openViewer(public/v41/views/network/network-flight.js:306)` |
| `play_map_example` | 예시 경로 재생, 실제 기록에서는 따라가기 사용 | 예시 지도 | 없음 | 없음 | ① | `startPlayback(public/v41/views/network/network-playback.js:23)` · `onclick(public/v41/views/network/network.js:495)` |
| `choose_map_play_branch` | 주경로 계속 또는 분기 선택 | 예시 지도 재생 | 없음 | 로컬: 보이는 경로 선택 | ① | `openBranchChooser(public/v41/views/network/network-playback.js:115)` · `chooseBranch(public/v41/views/network/network-playback.js:150)` |
| `toggle_map_connect` | 잇기 모드 시작·종료 | 내 지도 | 없음 | 로컬: 켜기·끄기 | ① | `turnOn(public/v41/views/network/network-connect.js:135)` · `turnOff(public/v41/views/network/network-connect.js:150)` |
| `select_map_pair` | 출발·도착 순간 선택(끌기·Enter·공백) 후 변경 판 열기 | 지도 잇기 | selected / 보이는 별칭 | 로컬: 서로 다른 두 번째 순간 | ① | `openCard(public/v41/views/network/network-connect.js:256)` · `keyDown(public/v41/views/network/network-connect.js:424)` |
| `inspect_map_edge` | 기존 관계 확인, 부모와 관련 선 구분 | 지도 잇기 | selected | 로컬: 선 직접 선택 | ① | `openEdge(public/v41/views/network/network-connect.js:268)` |
| `cancel_map_pair` | 선택·변경 판 취소(Esc) | 지도 잇기 | 없음 | 없음 | ① | `cancelAll(public/v41/views/network/network-connect.js:228)` |
| `reparent_on_map` | 순간을 다른 부모 밑으로 옮기거나 이유 수정 | 지도 잇기 | selected / 보이는 별칭 | 로컬: 다른 부모·관계 글 | ② | `send(public/v41/views/network/network-connect.js:352)` · `handleMapConnect(public/v41/shell/map-connect.mjs:27)` |
| `link_on_map` | 두 순간을 관련 선으로 잇기 | 지도 잇기 | selected / 보이는 별칭 | 로컬: 두 번째 순간 | ② | `send(public/v41/views/network/network-connect.js:353)` · `handleMapConnect(public/v41/shell/map-connect.mjs:27)` |
| `unlink_on_map` | 관련 선 끊기는 관계 보관 전 안내만 | 지도 잇기 | selected | 없음 | ④ | `send(public/v41/views/network/network-connect.js:354)` |
| `undo_map_connect` | 직전 연결 변경 되돌리기, 관계 소실 시 차단 | 지도 잇기 결과 | selected | 로컬: 변경 기록 재대조 | ② | `undoStillHolds(public/v41/views/network/network-connect.js:321)` · `send(public/v41/views/network/network-connect.js:355)` |
| `select_graph_hub` | 중심점 선택(Enter·공백) | 조건부 그래프 | selected | 로컬: 중심점 직접 선택 | ① | `activateHub(public/v41/views/graph/graph.js:348)` |
| `select_graph_moment` | 순간 또는 연결된 점 선택 | 조건부 그래프 | selected / 보이는 별칭 | 없음 | ① | `activateMoment(public/v41/views/graph/graph.js:413)` · `click(public/v41/views/graph/graph.js:517)` |
| `filter_graph` | 특정 중심점으로 좁히기·전체 복귀 | 조건부 그래프 | 없음 | 로컬: 표시 범위 | ① | `click(public/v41/views/graph/graph.js:468)` · `click(public/v41/views/graph/graph.js:475)` |
| `more_graph_fans` | 중심점 아래 목록 더 보기 | 조건부 그래프 | selected | 없음 | ① | `click(public/v41/views/graph/graph.js:593)` |
| `open_graph_tag_suggestions` | 태그 제안 판 열기 | 조건부 그래프 | current_tree | 없음 | ① | `showSuggestions(public/v41/views/graph/graph.js:660)` |
| `walk_graph` | 시간순 발자취 걷기·멈추기 | 조건부 그래프 | 없음 | 로컬: 시작·멈춤 | ① | `click(public/v41/views/graph/graph.js:706)` · `stopWalk(public/v41/views/graph/graph.js:700)` |
| `return_to_map` | 지도 보기(연결·꼬리표·시간)를 기억하고 돌아가기 | 조건부 그래프 | 없음 | 로컬: 보기 선택 | ② | `goMapWithView(public/v41/views/graph/graph.js:651)` · `setItem(public/v41/views/graph/graph.js:652)` |

### 여러 화면에서 쓰는 상세·도구 줄과 입력

| 이름 | 동작 | 화면 | 대상 | 인자 | 등급 | 함수(파일:줄) |
|---|---|---|---|---|---|---|
| `open_selected_moment` | 선택한 순간 자세히 보기 | 트리·보드·지도 | selected / 보이는 별칭 | 없음 | ① | `showDetail(public/v41/views/tree/tree.js:1098)` · `selectMoment(public/v41/views/board/board-selection.js:67)` · `selectMoment(public/v41/views/network/network-selection.js:276)` |
| `open_wide_moment` | 보조 목록에서 순간 열기 | 넓은 보드·지도 | selected / 보이는 별칭 | 없음 | ① | `dispatchEvent(public/v41/wide-info-panel.js:50)` |
| `choose_mobile_moment` | 목록에서 순간 고르고 열기 | 좁은 보드·지도 | selected / 보이는 별칭 | 없음 | ① | `onchange(public/v41/mobile-moments.js:19)` · `onOpen(public/v41/mobile-moments.js:20)` |
| `open_toolbar_more` | 도구 줄에 다 들어가지 않은 메뉴 펼치기 | 안쪽 화면 | 없음 | 없음 | ① | `click(public/v41/screen-toolbar.mjs:419)` |
| `set_fullscreen` | 전체 화면 켜기·끄기, 사용자 동작 필요 | 트리·보드·지도 | 없음 | 로컬: 전체 화면 여부 | ① | `click(public/v41/views/tree/tree.js:806)` · `onclick(public/v41/views/board/board.js:258)` · `click(public/v41/views/network/network.js:524)` |
| `open_title_editor` | 미입력 제목 고치기 판 열기(Enter·공백) | 제목 대체 표시 | selected / 보이는 별칭 | 없음 | ① | `onClick(public/v41/thumb-fallback.mjs:745)` · `onKeyDown(public/v41/thumb-fallback.mjs:751)` |
| `open_source` | 직접 고른 원본만 외부에서 열기, 주소를 도구 인자로 받지 않음 | 순간 상세·책·보드·지도 | selected / 보이는 별칭 | 로컬: 원본 열기 확인 | ① | `open(src/views/orbit.js:722)` · `href(public/v41/views/tree/tree.js:1018)` |
| `play_media` | 직접 불러오기·구간 재생·처음부터 재생 | 공통 미디어 | selected | 로컬: 재생 방법 | ① | `playInPlace(public/v41/media-preview.js:902)` |
| `expand_media` | 사진·영상 크게 보기, Esc로 닫기 | 공통 미디어 | selected | 없음 | ① | `openLightbox(public/v41/media-preview.js:902)` |
| `step_media` | 같은 목록에서 이전·다음 이동(←·→) | 미디어 확대 | 없음 | 로컬: 방향 | ① | `lightboxKey(public/v41/media-preview.js:533)` |
| `retry_photo` | 실패한 사진 다시 불러오기 | 미디어 확대 | selected | 없음 | ① | `loadPhoto(public/v41/media-preview.js:744)` |
| `open_tag_input` | 꼬리표 입력 펼치기·분류 선택, Enter로 추가 시 별도 확인 | 순간 꼬리표 줄 | selected | 로컬: 분류 선택 | ① | `click(public/v41/tag-line.mjs:214)` · `change(public/v41/tag-line.mjs:224)` |
| `remove_moment_tag` | 이미 붙은 꼬리표 빼기, 단기 취소와 휴지통은 다름 | 순간 꼬리표 줄 | selected | 없음 | ④ | `commit(public/v41/tag-line.mjs:192)` |
| `undo_tag_toggle` | 직전 꼬리표 빼기 복원, 삭제 방향은 차단 | 순간 꼬리표 줄 | selected | 로컬: 직전 변경 확인 | ② | `commit(public/v41/tag-line.mjs:201)` |
| `dismiss_home_guide` | 첫 안내를 닫고 확인한 상태 기록 | 첫 화면 | 없음 | 없음 | ② | `setItem(v41/home-first-guide.js:63)` |
| `set_assist_dock` | 왼쪽·오른쪽 붙이기 또는 띄우기 | 넓은 도우미 판 | 없음 | 로컬: 위치·모드 선택 | ② | `saveLayout(public/v41/shell/assist-runtime.mjs:262)` · `saveLayout(public/v41/shell/assist-runtime.mjs:267)` |
| `adjust_assist_layout` | 폭·크기 조절, 띄운 판 이동(←·→·Home·End) | 넓은 도우미 판 | 없음 | 로컬: 기기에서 직접 조절 | ② | `keydown(public/v41/shell/assist-runtime.mjs:291)` · `dragWith(public/v41/shell/assist-runtime.mjs:316)` · `dragWith(public/v41/shell/assist-runtime.mjs:328)` |
| `focus_accessible_card` | 방향·Home·End로 초점 이동, Enter·공백으로 선택 | 카드 또는 그림판 탐색 지원 화면 | 없음 | 로컬: 방향·선택 | ① | `keydown(public/v41/view-a11y.mjs:146)` · `keydown(public/v41/view-a11y.mjs:180)` · `nodeStep(public/v41/view-a11y.mjs:190)` |
| `expand_embedded_video` | 재생 중인 영상 넓히기·원래 크기 복귀 | 확장 단추가 있는 영상 | selected | 로컬: 펼치기·접기 | ① | `mountExpandControls(public/v41/yt-expand.mjs:42)` · `setExpanded(public/v41/yt-expand.mjs:109)` |
| `return_from_tree_title` | 내 서재로 돌아가기, 방문 중 숨겨진 입구는 제외 | 트리·보드·지도 제목 줄 | 없음 | 없음 | ① | `postViewMessage(public/v41/views/tree-title.mjs:72)` |

## 구현 대조와 실행을 막아야 하는 경우

### 열기와 저장이 겹치는 곳

- 보드의 확대·축소는 `noteUserView(public/v41/views/board/board-layout.js:417)`에서 저장을 예약하고, 맞춤은 `fitAllByUser(public/v41/views/board/board-layout.js:608)`에서 기억한 보기를 지운다. 도우미 이동은 두 동작을 화면에만 반영한다. 앞뒤로 갈 때는 현재 상세의 연결 단추와 출발·도착 순간을 대조하고, 늦게 실행될 애니메이션 대신 기존 도착 함수를 바로 쓴다. 보드의 마음이나 트리의 연결 한마디·길을 쓰는 중에는 이동하지 않는다. 둘러보기의 범위 복귀는 선호 저장을 피하도록 초점만 옮긴다.

- 내 의견은 `public/v41/feedback-board.mjs:181`의 조회와 `public/v41/feedback-board.mjs:193`의 답글 확인 기록이 다르다. 새 소식도 `public/v41/updates.mjs:361`의 자료 읽기와 `public/v41/updates.mjs:390`의 읽은 버전 저장을 나눈다. 내 소식은 목록 조회로도 `server/my-news-service.js:111`에서 읽은 시각을 기록하므로 ①은 단추에 초점을 주는 데서 멈춘다.
- 서재의 다른 책 열기는 `public/v41/views/shelf/shelf-reader.js:182`에서 `public/v41/views/shelf/shelf.js:510`으로 이어져 소식 확인 시각을 쓴다. 책 목록을 닫을 때도 `public/v41/views/book/book.js:460`에서 보기 설정이 바뀔 수 있다. 원래 판의 닫기·열기를 무조건 ①로 호출하지 않는다.
- 트리 이동과 가지 펼침은 `public/v41/views/tree/tree.js:752`, `public/v41/views/tree/tree.js:764`에서 위치 저장을 예약한다. 저장까지 하면 `remember_tree_view`의 ②를 적용한다. 보드 배치·그래프에서 지도로 돌아가기·도우미 창 배치도 이전 설정을 되살릴 수 있어야 한다.
- 도우미에서 추천을 누르면 `public/v41/assist/assist-ui.mjs:383`처럼 다음 기능으로 넘어갈 수 있다. 제안 열기나 짧은 긍정 답변은 원문 전송·수정·외부 공개에 대한 승인이 아니다. 최초 화면 문맥은 `public/v41/assist/screen-context.mjs:69`의 공개 범위를 넘기지 않는다.

### 기록·관계·가져오기

- 순간 편집은 `public/v41/shell/panels.mjs:1015`에서 본문을 저장한 뒤 `public/v41/shell/panels.mjs:1028`의 부모 변경, `public/v41/shell/panels.mjs:1037`의 연결 해제, `public/v41/shell/panels.mjs:1042`의 연결 추가가 이어질 수 있다. 제목만 고칠 때는 관계를 바꾸지 않는다. 연결 해제를 끼워 넣지 않고 각 단계의 저장 결과를 확인한다.
- 사진 표지는 `public/v41/shell/panels.mjs:863`의 순간 추가와 `public/v41/shell/panels.mjs:866`의 표지 저장이 별개다. 뒤 단계가 실패해도 앞서 만든 순간이나 올린 파일을 지우지 않는다. 사진 표지 해제는 `public/v41/shell/panels.mjs:847`에서 기본 표지로 바꾸는 조작이다.
- 다른 트리로 이동은 `public/v41/shell/cleanup.mjs:509`에서 `public/v41/shell/cleanup.mjs:512`의 묶음 정리로 이어진다. 나간 트리·도착 트리·부모·자식·연결·중복·빈 트리 변화까지 확인하고, 실행 기록이 현재 상태와 맞을 때만 `public/v41/shell/cleanup.mjs:436`의 복구를 쓴다. 복사·가져오기는 생성한 항목과 건너뛴 항목을 분리한다. 일괄 복구를 가정하지 않는다.
- 길 만들기는 `public/v41/views/tree/tree-path-ui.mjs:147`의 부모 사슬과 선택 입력을 사용하고 `public/v41/shell/message-frames.mjs:105`에서 새 길을 만든다. `reorderPath`와 `removePathMoment`는 `public/v41/domain.mjs:459`, `public/v41/domain.mjs:468`에 있지만 별도 조작 입구를 확인하지 못했다. 길 재생 순서 이동을 원본 순서 편집으로 세지 않았다.
- 작업공간 저장 경계는 `functions/_lib/proxy.js:121`, `server/http.js:319`, `server/workspace-service.js:539`이다. 원본 자료를 별칭으로 바꾸는 것만으로는 권한이 생기지 않는다. 회원이 바뀌거나 다른 곳에서 먼저 저장했으면 다시 읽고 새 확인을 받는다.

### 휴지통과 외부 노출

- [휴지통 설계](trash.md)와 `server/workspace-service.js:404`, `server/workspace-service.js:527`에서 트리·순간·길의 전체 저장과 부분 저장을 구분한다. `server/workspace-trash.js:10`, `server/workspace-trash.js:31` 기준으로 삭제 후 30일이 되면 복원할 수 없다. 새 보관 항목 한 건은 4 MiB, 전체는 16 MiB가 상한이며 오래된 항목이 더 일찍 밀려날 수 있다. **기존 건이나 새 건의 30일 보관이 깨질 수 있으면 삭제를 보류**한다. 읽기·쓰기 때의 만료 처리가 정기 물리 삭제를 뜻하지 않는다.
- `public/v41/shell/panels.mjs:136`의 트리·순간·길 복구는 `server/workspace-service.js:477`에서 처리한다. 순간의 원래 트리까지 지운 경우 `server/workspace-trash.js:228`에서 보관 중인 트리도 함께 되살릴 수 있다. 원본 트리 보관분이 없으면 남은 정보로 트리 틀과 요청한 순간을 복구하는 경우를 구분한다. 충돌·만료 시 중지한다. `public/v41/shell/panels.mjs:139`의 영구 삭제 단추는 사용하지 않는다.
- 길과 올린 파일은 30일 복원이 생겨 후속 ②로 옮겼다. 길은 `server/workspace-trash.js:125`에서 별도로 보관한다. 파일은 `public/v41/shell/panels.mjs:161`에서 따로 불러오며 `public/v41/shell/panels.mjs:82`에서 파일 전용 요청으로 복원한다. 두 종류 모두 이번 묶음에서 기존 자료를 지우는 도구는 제공하지 않는다. 공개 결과에 영향을 주면 ③이다.
- 관계·초안·꼬리표 제거는 지속 복구를 확인하기 전에는 실행하지 않는다. `server/community-service.js:1126`의 댓글과 `server/feedback-service.js:381`의 덧붙임도 삭제 표시가 남는 것만으로 사용자 복구를 보장하지 않는다. 복구 지원 뒤에도 다른 사람에게 보이는 변경이면 ③이다. 숨김·반응 같은 상태 전환을 원문 삭제에 대신 쓰지 않는다.
- 공유 판을 열면 비공개 트리에서 `public/v41/shell/message-share.mjs:292`의 공개 질문이 이어질 수 있다. 수락하면 `public/v41/shell/message-share.mjs:297`에서 공개한 뒤 기존 주소가 있을 때 `public/v41/shell/message-share.mjs:304`에서 복사한다. **복사 실패가 공개 실패는 아니다.** 공유 판 열기, 공개 전환, 주소 발급, 복사, 회수, 둘러보기 소개를 같은 승인으로 묶지 않는다.
- 미리보기와 발급은 `public/v41/shell/message-share.mjs:316`, `public/v41/shell/message-share.mjs:339`로 나뉜다. `server/share-service.js:340`의 발급과 `server/db/shares-postgres.js:65`의 소유자·만료·요청 일치 검사를 거쳐 `server/share-service.js:356`에서 공개 상태를 돌려준다. 종전 조사와 달리 이 코드에서 발급 자체가 곧 공개 전환이라고 단정하지 않는다. 공개 상태 쓰기는 `server/share-service.js:529`, 둘러보기 소개는 `server/share-service.js:565`, 특정 링크 회수는 `server/share-service.js:389`에서 각각 확인한다.

### 조사 범위와 남은 검증

- #2720의 후보 원문 기준은 `a56fe3f22d85d4b60c53aa64335c72001a071c31`이다. 4.1 원본 화면은 첫 화면과 궤도·기념 카드, 공통 머리줄·접힌 메뉴·설정·안내 판, 첫 여정, 쓰기·정리·가져오기·도우미, 둘러보기·방문·공유·반응, 서재·트리·책·보드·지도의 HTML과 동적 메뉴·이벤트·자판 조작을 정적으로 대조했다. 같은 동작을 호출하는 다른 입구는 독립 기능으로 부풀리지 않았다.
- 그래프는 `public/v41/shell/screens.mjs:306`에 따라 지도 안의 조건부 보기다. 장식 트리는 `public/v41/views/tree/xmas-preview-gate.mjs:2`의 노출 조건을 지킨다. `public/v41/views/track58-pinboard.html:25`와 `public/v41/views/track58-pinboard.html:26`의 보드 기본 모양 선택은 숨김 상태다. `public/v41/views/board/board-composer.js:190`에서 찾는 별도 추가 단추는 원본 보드 틀에 없어 별도 실행 대상으로 세지 않았다. 빈 보드의 실제 쓰기 입구는 `public/v41/views/board/board-extras.js:658`이다.
- 운영자 전용 조작, 화면 입구가 확인되지 않은 내부 함수, 원본 플레이어·기기 권한 창의 자체 조작은 일반 사용자 도구에서 제외한다. 기기별 실제 노출, 조건부 화면의 접근성, 저장과 복구의 전체 왕복, 모든 요청의 입력 제한·선언 조합은 실행 검증과 구분한다. 기초표는 코드 대조 결과다. 별도 화면 시험은 로컬 가상 자료를 썼고 운영 계정·운영 자료는 쓰지 않았다.
