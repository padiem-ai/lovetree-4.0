# 시험 작성 원칙 (LoveTree 4.0)

> **동작은 함수 호출로, 마크업·CSS 값만 글자 검사.**
> 새 시험을 쓸 때 소스 파일을 읽어 정규식으로 확인하는 것은 **마크업 구조·CSS 값·문구 자체**를 고정할 때만 쓴다.
> "이 코드가 이렇게 동작한다"를 확인하려면 **그 함수를 직접 불러 결과를 본다.**

## 왜

2026-11-08 셸 리팩터링(#231)에서 `shell.mjs`를 모듈로 옮기는 동안, 소스 글자만 보던 시험들이 **전부 통과했는데도 운영에서 '순간 남기기'가 무반응**이었다(#245 → #252). 글자 시험은 함수가 실제로 불리지 않아도, 연결이 빠져도, 조건이 뒤집혀도 통과한다.

그래서 옮긴 함수마다 **직접 호출 시험**을 붙이고(#241·#245·#250), 글자 시험을 하나씩 함수 시험으로 바꿔 왔다(#268·#270·#271·#273·이번).

## 공용 도우미

| 파일 | 쓰임 |
| --- | --- |
| `tests/helpers/fake-dom.mjs` | `fakeEl`·`fakeNav`·`fakeTabButton`·`createHeaderHarness` — 셸·헤더 시험용 최소 가짜 DOM |
| `tests/v41-journey-flow.test.mjs` | `createJourney` 하네스(가짜 history/location/iframe) |
| `tests/v41-panels-flow.test.mjs` | `createPanels` 하네스(편집기 폼·업로드·모드 표) |
| `tests/v41-view-a11y-flow.test.mjs` | `applyViewAccessibility` 하네스(가짜 문서 + keydown 실제 전송) |
| `tests/helpers/fake-dom.mjs` `fakeBrowser()` | 가짜 `location`·`history`(push/replace/go) + `popstate`·`hashchange` 실제 발생 |
| `tests/v41-shell-dialogs.test.mjs` · `v41-shell-location.test.mjs` | Tab 순환·Esc·포커스 복귀·주소 처리 |

## 글자 검사 최종 분류 (2026-11-09 7차, 101건 / 22파일)

> 이 절부터 '소스 글자 검사 줄이기 1차' 앞까지는 2026-11-09~11 당시의 기록이다(건수·합계도 그때 값). 그 뒤 화면을 정리하며 없어진 파일이 있다 — 보기 메뉴(`public/v41/home-view-menu.mjs`, 그 시험 `tests/v41-home-view-menu-flow.test.mjs`)는 2026-11-12 #380에서 설정으로 옮기며 지웠고, 책등 목차 시험(`tests/v41-shelf-spines.test.mjs`)은 2026-11-18 #839에서 책등 줄과 함께 지웠다. `auth-entry` 시험은 2026-12-03 #1975에서 4.0 보관 코드만 보던 시험과 함께 정리했다. 지금 있는 시험은 `tests/` 목록이 기준이다(#1924 60번).

기준: `assert.match(<소스 변수>, /…/)` 로 **파일 글자를 보는 줄**의 수. 7차까지 47건을 함수 시험으로 바꿨다(148 → 101).

### 1) 유지 — 마크업·CSS 값·문구 (85건)

| 파일 | 건수 | 무엇을 보나 |
| --- | --- | --- |
| `v41-theme-ab.test.mjs` | 11 | 테마 색 토큰·대비(색 값 자체가 요구사항) |
| `test_mobile_text_floor_261102.test.mjs` | 7 | 글자 크기 하한 |
| `v41-journey-night`(29)·`v41-journey-garden`(9) | 38 | 밤·정원 여정의 색·버튼 규격·대비 |
| `v41-first-journey`(11)·`v41-moment-panel`(7)·`v41-header-tabs-mobile`(1)·`v41-header-ia`(7)·`auth-entry`(7)·`v41-shell-tree-title`(11)·`v41-header-states`(2)·`v41-workspace-model`(2)·`v41-share-api`(2)·`v41-a11y-views`(3)·`v41-journey-history`(8) | 61 | 화면 마크업·토큰·정렬·`data-*` 훅·인라인 스크립트 문자열 |
| `v41-shelf-unify`(4)·`v41-community`(3)·`v41-auth-skin`(3)·`v41-asset-reattach`(5)·`v41-media-preview`(1)·`v41-refresh-gate`(1)·`domain-routing`(1)·`shared-auth-pages`(1)·`cross-repo-chain`(1) | 20 | 구조·엔드포인트·파일 배치 같은 계약 문자열 |

### 2) 2026-11-11에 해소된 항목 — 보기 메뉴(16 → 1)

`v41/home.js`의 인라인 메뉴 로직을 `public/v41/home-view-menu.mjs` `createViewMenu(deps)`로 옮겨 **15건을 함수 시험으로 전환**했다(`tests/v41-home-view-menu-flow.test.mjs` 8건). 남은 1건은 "첫 화면은 모듈을 연결만 한다"는 구조 검사다.

### 3) 2026-11-09에 해소 — 첫 여정 인라인 스크립트(8 → 0)

`views/first-journey.html`의 인라인 모듈을 `public/v41/views/journey/journey-page.mjs` `createJourneyPage(env)`로 옮겨 **8건을 함수 시험으로 전환**했다(`tests/v41-journey-page.test.mjs` 9건). HTML은 연결 3줄만 남았다.

### 4) 2026-11-09에 해소 — 내 책장 인라인 스크립트(계산·읽기 동작)

`views/shelf/shelf.js`(421줄 IIFE)를 **`views/shelf/shelf-model.mjs`(137줄, 순수 계산)** + **`views/shelf/shelf-reader.js`(256줄, `createReader(deps)`)** + `shelf.js`(172줄, 배선)로 나눴다(`tests/v41-shelf-flow.test.mjs` 11건). 표지 색·정보 줄·검색·카드 배치·페이지 넘김 범위는 **표로** 확인하고, 첫/마지막 장 안내와 책 열기(셸에 기록 id 전달)는 `createReader`를 가짜 DOM으로 직접 부른다. 옛 글자 검사 4건은 옮긴 파일을 **합쳐서** 보도록 갱신(같은 규칙 유지).

→ **"제품 코드 필요" 0건. "지금 바꿀 수 있는 동작 검사" 0건 — 시험 전환 작업 완료.** 남은 글자 검사는 모두 **마크업·CSS 값·문구·구조**라 유지 사유가 있다(위 1번 표).

- **기억 보드 계산 전부 한 벌(2026-11-09)**: 기억 보드의 순수 계산(카드 자리·실·맞춤 배율·경로 수집·시네마 비트·필터 판정 등)은 `views/board/board-model.js`의 `window.LT58Model` 한 벌만 쓰고, 화면(`board.js`·`board-extras.js`)은 DOM 반영만 한다. 시험은 같은 파일을 `await import`해 `globalThis.LT58Model`을 검사하며, 옛 계산이 화면에 남아 있지 않은지도 함께 본다(`tests/v41-board-model.test.mjs`).

- **관계 지도 계산 전부 한 벌(2026-11-09)**: 관계 지도의 순수 계산(갈래 점·묶음 나누기·화면 상자·묶음 칸·그물/동심원 배치·이름표 자리·연결선 조절점·경로 순서 — #461부터 화면 좌표로 상자에 맞춘다)은 `views/network/network-model.js`의 `window.LT56Model` 한 벌만 쓰고, 화면(`network.js`)은 그리기·상태 반영만 한다. 시험은 같은 파일을 `await import`해 `globalThis.LT56Model`을 검사하고 옛 계산 부재도 함께 본다(`tests/v41-network-model.test.mjs`).

- **기억책 계산 전부 한 벌(2026-11-09)**: 기억책의 순수 계산(펼침면·쪽번호·넘김 각도·연결 요약·다음 순간)은 `views/book/book-model.js`의 `window.LT59Model` 한 벌만 쓰고, 표시 규칙은 `book-usability.mjs`(`tapIntent`·`pageOverflows` 포함)가 계속 맡는다. 시험은 같은 파일을 `await import`해 `globalThis.LT59Model`을 검사하고 옛 계산 부재도 함께 본다(`tests/v41-book-model.test.mjs`).
- **여섯 화면 계산 모두 화면이 쓰는 한 벌(2026-11-09)**: 홈·책장·기억책·기억 보드·관계 지도·계정의 순수 계산은 각 화면이 실제로 부르는 모델 파일(보드 `LT58Model`·지도 `LT56Model`·기억책 `LT59Model`)에만 있고, 화면에는 그리기·상태 반영만 남는다.
- **내 책장 모듈(2026-11-09)**: `views/shelf/shelf-model.mjs`(순수 계산) + `views/shelf/shelf-reader.js`(`createReader(deps)`)로 나누고 `tests/v41-shelf-flow.test.mjs` **11건**(카드 배치·페이지·넘김 범위는 표, 첫/마지막 장 안내·책 열기는 가짜 DOM으로 직접 호출). 글자 검사 4건은 옮긴 파일을 합쳐 보도록 갱신.
- **책등 목차 계산 한 벌(#256 2번, 2026-11-09)**: 책이 3권부터 책등을 목차처럼 한 줄로 세운다. 보일지 말지(`spineVisible`)·책등 목록(`spineItems`·`spineStyle`)·누른 책 → 넘기기 위치(`spineTargetIndex`)·목차 줄 가로 위치(`spineScrollLeft`, scrollIntoView 대신 줄의 scrollTo만 쓴다)는 `views/shelf/shelf-model.mjs` 한 벌만 쓰고, 화면(`shelf.js`)은 렌더·이벤트만 한다. 시험은 `tests/v41-shelf-spines.test.mjs` **7건**(0·1·2·3·12권과 스크롤 위치 계산을 함수 호출로, 화면 연결·누르는 영역 46×118px·가로 넘김 규격은 글자).
- **기억책 좁은 화면 탭 판정(#296, 2026-11-09)**: `public/v41/book-usability.mjs`의 **`tapIntent`**로 모아 `tests/v41-book-usability.test.mjs`에 **10행 표**(390·360 → 상세 / 431·1440 → 돋보기만 / 끌기·카드 밖·취소 → 없음).
- **배포 직후 검사 브라우저**: `tools/postdeploy/postdeploy.mjs`는 `--auto-login`을 포함해 기본 헤드리스이며, 수동 로그인은 `--login --headed`로 실행합니다. 화면이 필요한 경우에만 `--headed`를 지정합니다.
- **레인별 시험 계정(#300, 2026-11-09)**: `tools/postdeploy/accounts.mjs` — `tests/postdeploy-accounts.test.mjs` **5건**(배정 표·번호 정규화·비밀값 키·저장소 밖 대장 읽기·프로필 분리). 2026-11-09 밤 대표 결정으로 03 삭제·04 신설(로컬2 → 04, 03은 `normaliseAccount`가 거부).
- **커밋 금지 경로 검사(2026-11-09)**: `tests/forbidden-paths.test.mjs` **1건** — `git ls-files`에 브라우저 프로필(`tools/postdeploy/.profile*`)·`.tmp-*`·`out/`이 트래킹되면 CI를 실패시킨다(프로필 노출 건 재발 방지).
- **책 바꿔 열기 회귀(#314, 2026-11-09)**: 라디오 묶음은 `tests/helpers/fake-dom.mjs`의 **`fakeRadioGroup`**을 쓴다. Chromium 1254 실측대로 **빈 값·없는 값 대입은 무시**하고 있는 값만 체크하므로, 옛 `RadioNodeList.value = ''` 방식이면 시험이 실제로 실패한다. `v41-panels-flow` +2(A→B→A 연속 열기, 사진 표지 뒤 저장), `v41-shell-panels` +1(업로드→저장 전체 경로).
- **2026-11-10 당시** `npm test` 합계: **874건 / 837 pass / 0 fail / 37 skip**(자동 제목·영상 제목 시험 6건(#344) 추가). **최신 합계로 쓰지 않는다.** 지금 기준은 `tests/` 목록과 CI 결과다. 글자 검사 분류 수치도 위 1~3절(2026-11-09 7차 기준)에서 그대로 유지된다(책등 목차 7건은 함수 호출 5건 + 연결·규격 글자 검사 2건).
- **빠른 추가(#327 ②, 2026-11-09)**: 판정·추출·분기·문구는 `tests/v41-quick-add.test.mjs` 8건(함수 직접 호출 + 정원 대비 CSS 값 1건), 연결은 `tests/v41-quick-add-flow.test.mjs` 12건(`createQuickAdd`를 가짜 DOM으로 직접 호출). '순간 남기기' 연결이 panels.mjs → shell.mjs(shell/quick-add.mjs)로 옮겨진 것도 두 기존 시험을 새 계약으로 갱신해 고정했다(#245 전례 — 연결 누락 방지).

## 소스 글자 검사 줄이기 1차 — 셸 메뉴·운영센터·서버 범위 (2026-11-15)

범위(운영센터 admin* · 서버 server/** · 셸 메뉴 header-ia 등)의 소스 글자 검사 단정을 세 갈래로 나눠 정리했다. **소스 글자 검사 단정 120 → 97건(-23)**:
- **지움 12** — 같은 내용을 이미 동작 시험이 지킨다: hashchange 배선(`v41-shell-location`의 createLocation 표), `openLoginStart` 배선(`v41-shell-auth`의 직접 호출). 중복 제거 10: 접기 메뉴 항목·순서는 `v41-topmenu` 순서 검사 한 벌로, 트리 클릭 배선 조각도 같은 줄 검사 한 벌로.
- **바꿈 11** — 화면 목록·말풍선 제목은 `navigation.mjs` screens·`header-state.mjs` FIRST_TREE_TIPS **데이터 직접 확인**; aria-current 표시·빈 화면 해제(`v41-shell-screens`), 직전 동그라미 글자 저장소 계약(`v41-shell-header` store)은 **함수 직접 호출 시험**. 강도 증명: screens.mjs aria-current 줄과 header.mjs rememberLetter 저장을 일부러 깨서 실패 확인하고 되돌림.
- **남김 97** — 마크업·CSS 값·문구·schema 계약과 **페이지 스크립트(shell.mjs·src/admin.js) 배선**: 내보내기가 없어 함수 시험으로 바꾸려면 제품 코드 변경이 필요하다(docs/TESTING.md 기준 §6).
- **2차 후보**: `v41-shell-tree-title`의 messages·panels·community 호출점 검사(createMessages·createPanels·mountCommunity가 내보내기는 있으나 하네스가 무거움), `v41-cto-453-cde` 전체(셸 배선 글자 검사), `v41-shell-notice` 배선.

## 소스 글자 검사 줄이기 2차 — 트리 이름 호출점 (2026-11-15)

1차가 적어 둔 2차 후보 중 `v41-shell-tree-title`(11건)과 `v41-cto-453-cde`의 community 검사(D1·D3)를 정리했다. **소스 글자 검사 단정 42 → 32건(-10)**(집계 스크립트 전체 기준 1367 → 1357):
- **바꿈 9** — 호출점을 직접 띄워 본다. 공유 미리보기 요약은 `createMessages` 하네스(`v41-date-style-one-piece`와 같은 모양), 둘러보기 카드·미리보기 제목은 `mountCommunity` + 가짜 fetch, 트리 삭제 확인 문구·책 정보 편집 입력 원본 보존은 `v41-panels-flow` 하네스에 confirm 기록을 얹어, 둘러보기 닫을 때 탭 표시 복구(빈 화면 여부 2행)·빈 결과 미리보기 칸 숨김(빈 결과·결과 있음·불러오는 중 3행)은 `v41-cto-453-cde`의 community 하네스로.
- **지움 1** — community-panel.mjs의 `displayTreeTitle` import 검사: 동작 시험이 모듈을 실제로 import해 띄우므로 같은 내용을 지킨다.
- **남김 32** — `v41-shell-tree-title`의 shell.mjs 드롭다운 2건(페이지 스크립트 배선, 내보내기 없음 — 규칙 6)과 CSS 값 3건, `v41-cto-453-cde`의 shell 배선·CSS. topmenu·header-states·shell-notice는 이번에 손대지 않았다(1차와 같은 남김 사유).
- **강도 증명**: messages.mjs 미리보기 요약·panels.mjs 삭제 확인 문구·편집 입력·community-panel.mjs 카드 제목·닫기 복구·미리보기 숨김 6곳을 한 줄씩 깨서 새 시험이 모두 빨강이 되는지 확인하고 되돌렸다.

## 새 시험을 쓸 때

1. 확인하려는 것이 **동작**(분기·호출·응답·포커스 이동)이면 → 그 함수를 `import`해 직접 부르고 인자·반환·부수효과를 본다.
2. 확인하려는 것이 **마크업·CSS 값·문구**면 → 소스 글자 검사로 둔다(이때도 `assert.match`에 **이유**를 적는다).
3. 상태가 여러 개면 **표로 묶는다**(예: `v41-header-flow` 상태 4 × 화면 5, `v41-panels-flow` openEditor 6행, `v41-home-view-menu` 로그인 × 테마 × 멈춤 × 카드 8행).
4. 새 시험을 붙였으면 **한 곳을 일부러 깨뜨려 실패하는지** 확인하고 되돌린다(강도 증명). 통과하면 그 시험은 약하다.
5. 가짜 DOM은 `tests/helpers/fake-dom.mjs`를 늘려 쓴다 — 파일마다 새로 만들지 않는다.
6. **페이지 스크립트에만 있는 동작**은 글자 검사에 남기고, 그 줄 수를 이 문서에 적는다(지금 16건).
7. 페이지 스크립트를 모듈로 뺄 때는 **CSS import·최상위 DOM 생성 없이** `create...(deps)` 형태로 내보낸다(보기 메뉴가 그 예).
- **겉모습 비교(2026-11-08)**: `미리보기 검사`가 **PR 기준 커밋(merge-base)의 Cloudflare Pages 배포본(before)** vs **PR 미리보기(after)** 24장을 비교해 체크 요약에 장별 차이 %를 표로 남긴다. 기준 커밋 배포 주소를 못 찾으면 운영으로 대체하고 "차이에 다른 PR 변경이 섞였을 수 있음"을 표시한다. **알림만** 하고 실패로 만들지 않는다(기준 초과는 "확인 필요"). diff 이미지는 artifact. 저장해 둔 사진과 비교하는 것이 아니라 매번 기준 커밋 배포본을 새로 찍는다. 배포 후 검사가 실패하면 겉모습 비교는 건너뛴다.
- **배포 후 검사 주소(#1745, 2026-11-30)**: 배포 대상 PR은 미리보기 주소를 기다린 뒤에도 못 찾으면 배포 후 검사를 실패로 남긴다(전에는 건너뛰고 초록이 됐다 — Pages 연결이 끊긴 이틀 동안 아무도 몰랐다). 시험·문서·CI만 바꾼 PR은 건너뛰고 사유를 요약에 남긴다. 화면 결과 집계는 주소와 실제 배포 후 판정이 둘 다 있어야 통과시킨다.
- **안쪽 화면 판 모양 판정(#1746, 2026-11-30)**: 배포 후 검사의 visual-book·board·network·shelf는 금테가 아니라 판 테두리·모서리·그림자·무대 바깥 여백이 0이고 화면이 머리줄 아래 끝까지 붙는지를 숫자로 본다(`tools/postdeploy/flat-frame.mjs`, #1365).

## 화면 판 모양 기준선 다시 뽑기 (#1469)

화면 감사 시험은 화면·주제별 9개 파일 `tests/v41-screen-audit-<주제>.test.mjs`로 나뉘어 있다(#1961 — 주제: home·share-window·common·shell-header·shelf-book·tabs·board·map-media·touch). 공통 도우미는 `tests/helpers/screen-audit-fixtures.mjs`, 17 상태 단계는 `tests/helpers/screen-audit-657-*.mjs`에 있다. 그중 `tests/v41-screen-audit-common.test.mjs`의 `#657 화면 공통 검사기: 아홉 화면 둘레·스크롤 주인 관측 기반선(390·1440 × 밤·정원)` 시험이 아홉 화면의 판 모양(여백·테두리·모서리·그림자·배경·무대 높이·스크롤 주인)을 `tests/fixtures/frame-observation-baseline.json`과 정확히 비교한다. **화면을 의도적으로 바꿔 그 값이 달라졌을 때만** 다시 뽑는다.

```
npm run baseline:frames
```

- **하는 일**: CI와 같은 빌드(`vite build`) 뒤 전체 36조건(9화면 × 390·1440 × 밤·정원)을 헤드리스로 두 번 관측한다. 두 관측값 파일의 SHA-256이 같을 때만 이전 기준선과 비교하고, 바뀐 값이 있으면 기준선 파일을 갱신한 뒤 바뀐 항목 표(항목 · 이전 값 · 새 값)를 찍는다.
- **선택**: `--screen`에는 `home`, `shelf`, `book`, `board`, `map`, `tree`, `explore`, `settings`, `share-guest`를, `--width`에는 `390` 또는 `1440`을 쓴다. 선택한 화면·폭에 해당하는 값만 갱신하고 나머지는 유지한다.
- **결과 위치**: 기본은 `test-results/v41-frame-observation/regen-1·2/`다. `--out`으로 다른 저장 위치를 정할 수 있다. 포트는 기본이 자동(OS가 빈 포트를 준다)이며 `--port`를 주면 4520~4529만 허용한다.
- **비교 모드**: `--check`는 기준선 파일을 쓰지 않고 차이만 출력한다. 차이가 있으면 종료 코드 1, 없으면 0이다.
- **파일을 쓰지 않는 경우**: 두 관측이 다를 때(실패), 바뀐 값이 없을 때(기준 커밋도 그대로), 기준선 구조(키·길이)가 달라져 값을 바꿔 끼울 수 없을 때(실패). 두 관측이 다르면 원인(그리기 흔들림·시험 데이터)을 먼저 잡고 다시 돌린다.
- **순서**: 화면 변경을 먼저 커밋한다. 기준 커밋(`basis`)에는 돌린 시점의 HEAD가 적힌다. 커밋하지 않은 변경이 있으면 경고를 찍는다. 바뀐 항목 표와 항목마다 이유 PR 번호를 PR 본문에 적고, 갱신된 기준선 파일을 화면 변경과 같은 PR에 넣는다.
- **기준값**: 기준선 값은 **손으로 고치지 않는다**.

```
npm run baseline:frames -- --screen home --width 1440 --out test-results/home-1440
npm run baseline:frames -- --check
```

판정 도구는 `tools/baseline-frames.mjs`, 판단 시험은 `tests/baseline-frames.test.mjs`다.

## 고정 포트 시험 (#1542)

`LT_TEST_PORT=4770 node --test tests/v41-home-screen-952.test.mjs`처럼 `LT_TEST_PORT`를 주면 시험 서버의 고정 포트를 바꿀 수 있다(없으면 OS가 빈 포트를 준다. 이 PC처럼 4407~4506·4526~4625가 막힌 곳에서도 시험이 열린다).

## PR과 CI 흐름 (2026-12-05)

PR을 열고 검사가 도는 동안의 규칙이다. 세부 값은 워크플로(`.github/workflows/preview-check.yml`)와 도구가 기준이고, 여기에는 흐름만 적는다.

- **PR은 다 됐을 때 연다.** 초안(draft)으로 열면 화면 시험이 건너뛰어지고, '검토 준비'로 바꾸면 화면 시험이 한 번 돈다(#2152). 아직 병합 전이므로 병합되면 적용된다 — 병합 전까지는 초안·준비가 지금과 같이 돈다.
- **화면 시험 고르기**: 바뀐 파일로 화면 잡을 고른다(`tools/ci/screen-owners.mjs`의 소유 표가 기준이다). `public/v41/shell/` 디렉토리(예: `shell/messages.mjs`)·`public/v41/shell.css`·`public/v41/frame-messages.js`는 공용 출처로 화면 잡 전부를 고르고, `index.html`·패키지·이 워크플로 자체도 전부다(`tools/ci/screen-changes.mjs`). 이 공용 파일들은 지금 역할별로 나누는 중이라 목록이 짧아질 수 있다. 서버·Pages 함수·시험 도우미·일반 도구(`tools/`)·문서처럼 시험을 돌리는 쪽에서만 읽는 파일은 그 파일을 불러 쓰는 화면 시험이 든 잡만 고른다 — 공통 잡도 같고, 불러 쓰는 시험이 없으면 화면 잡이 돌지 않는다. 러브트리 5·5.1 전용 파일만 바뀌어도 4.1 화면 잡은 돌지 않는다.
- **실행기 배정**: 화면 잡은 먼저 자체 실행기(CGI)에 채우고 넘치는 잡은 GitHub 실행기로 보낸다(#2141, `tools/ci/pick-runners.mjs`). 자체 실행기에서 통과해 본 적 없는 잡은 GitHub에서만 돈다.
- **새 브라우저 시험 파일**: 이름을 `tests/v41-…test.mjs`로 짓고 워크플로 단계에 등록한다(건너뜀 조건인 `…_REQUIRE` 환경 값을 그 단계의 `env`에 붙인다 — 빠지면 #2302 검사가 실패한다). 그다음 소유 표(`tools/ci/screen-owners.mjs`)에 한 줄을 더하고 `node tools/ci/screen-commands.mjs --write`로 기준 파일(`tools/ci/screen-commands.baseline.json`)을 다시 쓴다. 기준 파일은 등록 한 건당 한 줄이고 도구가 쓴다. 러브트리 5 화면 시험(`tests/v5-server-browser-2840-…test.mjs`)은 파일만 더하면 돈다 — 워크플로(`v5-server-2840.yml`)와 묶음 표(`tools/ci/v5-batches.json`)를 고치지 않는다. 표에 없는 새 파일은 `tools/ci/v5-batches.mjs`가 가장 가벼운 묶음에 넣고, 묶음이 4분을 넘으면 검사 요약이 알린다(그때 표에서 묶음을 옮긴다). `public/v51/v5-sync.json`에는 `public/v5/`에 같은 이름의 파일이 있는 사본만 적는다(이름순) — 새 5.1 전용 파일은 적지 않는다. `tests/ci-screen-common.test.mjs`에는 손으로 적는 값이 없다 — 실행 수·파일 목록·서명은 워크플로와 소유 표에서 계산해 비교한다. 한 곳이라도 빠지면 고르기 검사가 실패한다. `npm test`는 크롬을 띄우지 않는다.
- **흔들리는 시험**: 내 PR과 관계없는지 잡 로그로 먼저 확인한다. 관계없으면 이슈 번호를 적고 그대로 둔다 — 다시 돌리기와 병합 순서는 관리자가 정하고, 취소된 검사를 다시 걸지 않는다.
- **병합 조건**: '미리보기 postdeploy(로그아웃)'가 필수 검사라서 화면 잡이 하나라도 실패하면 병합할 수 없다(모음 잡이 모든 화면 잡과 배포 검사의 결과를 모아 판정한다).

