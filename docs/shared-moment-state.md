# 순간·트리 상태 한 곳에서 관리하기 (설계안, #2286)

## 1. 지금의 상태 지도 — 화면별 표

셸(바깥 문서)이 원본을 들고 있다. 셸은 `window.LT41 = {tree, trees, momentId, prefs, source, writable, readOnly, shareId, visitShelf?}`를 만들고(`shell/workspace-runtime.mjs`의 `choose()`), 저장 뒤에는 제자리에서 고친다(`shell/member-runtime.mjs` 199행·237행). 프레임 화면은 부팅 때 `parent.LT41`을 읽어 자기 사본을 만들고(예: `LTDEMO.library`·`LTDEMO.moments` — `view-navigation.js`가 부모 값을 지연 사영으로 만든다), 이후 각자 다른 알림만 듣는다.

| 화면 | 어디서 읽는가(파일·함수) | 어디에 들고 있는가(변수) | 무엇이 바뀌면 다시 그리는가(신호) |
| --- | --- | --- | --- |
| 첫 화면(트리 보기) | `views/tree/tree.js` `load()` — 부팅 때 부모 값·`LTDEMO` | 화면 모델 `data`, 그리기 캐시 | `momentsSaved` 또는 `treesSaved(background)` → `data.refresh()`+`load()`(tree.js 792행) |
| 순간 자세히 창 | 셸 같은 문서(셸 판) — `window.LT41`·셸 모델을 직접 읽음 | 셸 모델 자체(사본 없음) | 저장 경로가 셸 모델을 고치므로 대체로 즉시 반영 |
| 책 | `views/book/book.js` 부팅 — `LTDEMO`·부모 값 | `recent`(최근 본 5개) 사본, `SPREADS`에서 만든 `allMoments()` | `momentsSaved`·`treesSaved(background)`(book.js 520행) — `recent`는 #2276이 `knownMomentIds`로 부분 수선. `book-extra.js` 769행은 `treesSaved`로 `LTDEMO.refreshLibrary` |
| 보드 | `views/board/board.js` 부팅 — `board-data.js` `projectBoardMoments()`(부모 `LT41.tree.id` 사용) | `moments`·`momentOrder` 사본 | `board-extras.js` 697행 — `treesSaved(background)`·`momentsSaved`. 저장은 화면→셸 `boardSync`, 답은 `boardSaved` |
| 지도 | `views/network/network.js` 부팅 — `LTDEMO.moments` | `TAG_DATA`·`TAG_GROUPS`·`TAG_INDEX`·화면 상태 | `momentsSaved`만(network.js 731행). `treesSaved(background)`·`tagsSaved`는 못 받음 |
| 서재 | `views/shelf/shelf.js` 부팅 — `LTDEMO.library`(부모 값을 지연 사영) → `buildShelf` | `books` 사본(공개 여부 표시를 책마다 덧붙임) | `treesSaved`(532행 — background면 통째로 다시 만들고, 아니면 트리별로 덧패치, 길이가 다르면 `location.reload()`), `treesRenamed`, `shelfFilter`·`shelfSelectTree`. **`momentsSaved`는 못 받음** |
| 방문(서재·책) | 같은 화면을 `readOnly`로 열고 방문 자료는 `model.visitShelf` | 같은 사본 | 방문은 쓰기가 없어 부팅 값이면 대부분 충분 |
| 꼬리표 | 순간의 `keywords`(트리 데이터 안) — `shell/tag-save.mjs`가 `boardSync` 저장 경로로 keywords만 저장 | 각 화면의 순간 사본 안 | `tagsSaved`(모든 열린 프레임에 알림 — `tag-save.mjs` `announce`)을 받는 곳은 `tag-line.mjs`·`views/graph/graph.js`뿐 |

iframe 사이 메시지는 `frame-messages.js` 표 한 벌(`lt41-*`)로 오간다. 셸→화면 알림 중 상태와 직결된 것: `momentsSaved`·`treesSaved`·`tagsSaved`·`treesRenamed`·`discoverState`·`boardSaved`·`storySaved`. 화면→셸: `boardSync`(저장)·`tags`·`deleteMoment`·`moveMoments`·`prefs` 등.

## 2. 재발 사례가 왜 났는지(표에서 짚은 것)

- **책 보다 트리 바꾸기(#26→#67)**: 책은 부팅 때 만든 `SPREADS`·`recent` 사본을 계속 쓴다. 트리 바꾸기는 셸이 프레임을 갈아 끼우는 길이라 대체로 새로 읽히지만, 사본을 고쳐 나가는 길(`book-extra.js` 760·770행)과 섞여 어긋난다.
- **꼬리표 변경(#56→#60→#69)**: `tagsSaved`를 받는 화면이 꼬리표 줄·그래프뿐이라 책·보드·지도·서재의 칩이 자기 사본에 남는다.
- **담은 직후 책 목록(#2248)**: 책 `recent`는 착륙·상세 열기 때만 갱신하고 `momentsSaved`를 목록에 반영하지 않았다 → #2276이 `knownMomentIds`로 책 쪽만 수선(화면마다 한쪽씩 막는 방식). 같은 갈래에서 **서재가 열린 채 담으면 서재 카드도 `momentsSaved`를 듣지 않아 순간 수·마지막 날짜가 뒤처진다**(순간 저장은 199행 분기에서 `momentsSaved`만 보낸다).
- **고친 감정·한마디 반영(#2230)**: 저장 알림은 가지만, 각 화면이 알림을 받아도 자기 사본을 제각각 다시 계산하거나 아예 다시 계산하지 않아 반영 범위가 화면마다 다르다.

공통 원인: 원본은 셸에 있지만, 화면마다 '부팅 때 찍은 사본 + 제각각의 알림 구독 목록 + 사본이 어긋났을 때의 임시 수선(덧패치·reload)'을 둔다.

## 3. 설계안 — 공용 저장소 모듈 한 벌

### 원칙
1. **원본은 셸 하나**(기존 작업공간 모델·sync-controller 그대로). 서버 API·저장 모양은 바꾸지 않는다.
2. **프레임은 사본을 두지 않는다.** 새 공용 모듈 `public/v41/moment-store.js`(일반 스크립트, `frame-messages.js`와 같은 싣는 방식)가 `globalThis.LT41MomentStore` 하나를 노출한다.
   - 읽기: `snapshot()`이 `parent.LT41`에서 그때그때 `{trees, tree, momentId, source, writable, readOnly, visitShelf}`를 읽어 돌려준다(캐시 없음). 편의 읽기 `trees()`·`tree()`·`moments()`·`moment(id)`·`tags(id)`.
   - 신호: `subscribe(fn)` 하나. 내부에서 셸 알림(`momentsSaved`·`treesSaved`·`tagsSaved`·`treesRenamed`)을 한 콜백으로 합쳐 `{reason, version}`으로 알린다. 이후 단계에서 셸이 `lt41-store-changed` 한 메시지로 모아 보내게 좁혀 간다(옛 알림은 화면 호환을 위해 유지).
   - `version()`은 신호마다 올라가는 수로, 화면이 '다시 계산이 필요한지'를 값 하나로 판단하게 한다.
3. **화면은 한 신호만 받아 자기 다시 그리기를 부른다.** 부팅 때 찍어 둔 파생 사본(`books`·`recent`·`moments`·`TAG_*`)은 신호 때마다 store 스냅샷에서 다시 계산한다. 책·보드·서재는 이미 순수 계산을 모델 파일 한 벌(`book-model.js`·`board-data.js`·`shelf-model.mjs`)로 분리해 두어, 화면 껍데기(디자인)를 갈아 끼워도 store·모델은 그대로 쓴다.
4. **store는 DOM·디자인을 모른다.** 데이터 읽기·버전·구독만 한다. 방문(읽기 전용)도 같은 store를 쓴다(`readOnly`·`visitShelf` 포함).

### 옮기는 순서(한 PR에 한 화면)와 각 단계 시험
1. **서재(이 PR)** — store를 만들고 서재가 읽게 한다. 시험: 화면 간 시험(서재가 열린 채 셸 글쓰기 판으로 순간을 담으면 서재 카드의 순간 수가 새로 고침 없이 늘어난다, 되돌리면 실패) + 서재 기존 시험.
2. **책** — `recent`·펼침면을 store 신호로 다시 계산(#2276의 `knownMomentIds` 부분 수선을 store 방식으로 대체). 시험: 책이 열린 채 다른 트리에서 담기·고치기 → 목록·문구 즉시 반영.
3. **보드** — `moments` 사본을 store 신호로 다시 계산. 시험: 보드가 열린 채 담기·꼬리표 바꾸기 → 칩·카드 즉시 반영.
4. **지도** — `TAG_*`를 store 신호로 다시 계산하고 `tagsSaved`도 store가 알려 주어 꼬리표 반영 구멍을 막는다. 시험: 지도가 열린 채 꼬리표 바꾸기 → 묶음·이름표 즉시 반영.
5. **첫 화면** — 오늘의 무작위·최근 순간을 store 값으로 판정. 시험: 첫 화면이 열린 채 담기 → 카드 즉시 반영.

각 단계의 공통 규칙: 되돌림 실패 1회(옮긴 부분을 빼면 화면 간 시험이 실패한다), 단언 약화·skip 금지, 새 시험 파일은 CI 고르기 표 네 곳 등록(docs/TESTING.md).
