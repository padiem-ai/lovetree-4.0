# #1443 방문하기 1단계 — 개인 페이지 설계 메모

기준: main `a617ab20`, 이슈 #1443의 2026-12-02 대표 결정 댓글. 새 디자인을 기다리지 않고 지금 화면 틀(고정 머리줄 + 가운데 칸, 밤·정원)로 만든다.

## 1. 그대로 쓰는 것

| 필요한 것 | 이미 있는 것 | 위치 |
| --- | --- | --- |
| 공개 아이디 → 계정(서버 안에서만) | `handleRepo.subjectForHandle` | `server/db/handles-postgres.js` |
| 주인의 공개 트리 목록·수(#1873) | `communityService.discover({ownerHandle})` — 공개·소개 켬·순간 3개 이상·운영 숨김·나만 보기·양쪽 차단·시험 계정 거름이 이미 들어 있다 | `server/community-service.js`, `server/db/discover-postgres.js` |
| 공개 트리 사본(허용 목록) | `projectSharedTreeFromScan` → `projectPublicTree` | `server/share-service.js`, `server/public-projection.js` |
| 표지 그림 | 둘러보기 카드 표지(`buildDiscoverSummary`) | `server/discover-card.js` |
| 팔로우(#1889, #1901) | `communityFollows.bind` — 내 아이디면 숨김, 로그아웃이면 공통 로그인 안내 | `public/v41/community-follows.mjs` |
| 공개 트리 감상 | `#share/<공유 id>/<보기>` (둘러보기 카드가 여는 주소와 같다) | `public/v41/shell/messages.mjs` |
| 서재의 책 표지 | `visitShelfBooks`·`coverStyle`(방문 서재가 쓰는 것) + 표지 디자인 질감 | `public/v41/views/shelf/shelf-model.mjs`, `identity.css` |
| 쇼츠에서 갔다 오기 | 주인 메뉴 '이 사람의 다른 트리'가 쓰는 재생 위치 기억(#1843) | `public/v41/community-moments.mjs` |
| 이 사람 순간만 이어 보기(#1878) | 쇼츠 주인 메뉴 — 이번에 바꾸지 않는다 | 같은 파일 |
| 주소 복사 실패 안내 | `SHARE_COPY_FAILURE` | `public/v41/share-link.mjs` |

## 2. 새로 만드는 것

- 서버 `GET /api/public/people/:handle` 하나(로그인 없이 읽음, 쓰기 없음).
- Pages 함수 `/u/<공개 아이디>` — `/t/<id>`와 같은 방식(사람은 앱 주소로 넘기고, 링크 미리보기 봇에는 카드).
- 화면 `public/v41/person-page.mjs`·`person-page.css`, `index.html`의 화면 칸 하나, 셸 주소 배선.
- 입구 4곳(6번 표).
- **DB 표는 만들지 않는다.** 필요한 판단은 모두 기존 표로 된다.

## 3. 주소 규칙

| 쓰임 | 주소 | 맞춘 기존 규칙 |
| --- | --- | --- |
| 앱 안 | `#u/<공개 아이디>` | `#share/<공유 id>/<보기>`, `#visit/<공유 id>/<보기>` |
| 복사·공유 | `https://<호스트>/u/<공개 아이디>` | `/t/<공유 id>` — 사람은 `/v41/#u/<아이디>`(운영 주소는 `/#u/<아이디>`)로 넘어간다 |

- 대문자로 와도 소문자로 맞춘다. 새로고침·공유해도 같은 페이지가 열린다.
- 형식이 틀린 아이디, 없는 아이디, 공개 트리 0개, 차단(어느 쪽이든), 바뀌기 전 옛 아이디, 시험 계정은 모두 같은 '없는 페이지'다.
- 2단계 방문하기는 `#u/<아이디>/<보기>`로 넓힐 수 있게 `#u/<아이디>` 뒤를 비워 둔다.

## 4. 서버 응답

`GET /api/public/people/:handle`

```json
{
  "person": { "handle": "gardener-4821", "treeCount": 8, "lastMomentDate": "2026-11-30", "aiTester": true },
  "trees": [ { "shareId": "…", "title": "…", "subject": "…", "momentCount": 12, "view": "book",
               "cover": { "thumbnailUrl": "…", "type": "youtube", "vertical": false } } ],
  "moments": [ { "shareId": "…", "title": "…", "treeTitle": "…", "date": "2025-06-01", "thumbnail": "…", "vertical": true } ]
}
```

없는 페이지는 언제나 같은 404: `{"error":{"code":"person_not_found","message":"없는 페이지예요."}}`, 머리말도 같다(`no-store`).

| 들어가는 것 | 빠지는 것 |
| --- | --- |
| 공개 아이디, 공개 트리 수, 마지막 공개 순간 날짜(날짜만), AI 명예회원 한 비트 | 계정 내부 id, 트리·순간 내부 id, 이메일, 표시 이름(실명) |
| 공개 트리: 공유 주소 id·제목·좋아하는 대상·순간 수·처음 보기·표지 그림 | 메모(공개 메모도 넣지 않는다), 꼬리표, 길, 보드 배치 |
| 최근 공개 순간 6개: 공유 주소 id·제목·트리 제목·날짜·그림 | 나만 보기·운영 숨김·소개 끈·순간 2개 이하 트리와 그 순간, 그 개수 |
| | 팔로워 수, 방문자 수, 반응 숫자 |

- 응답은 허용 목록으로만 만든다. 서버 시험이 칸 이름 목록과 '응답 글자에 없어야 하는 것'을 함께 고정한다.
- '공개 트리'는 둘러보기에 소개한 공개 트리(순간 3개 이상)다. 링크로만 준 트리는 목록에 없다(11-27 결정 3번과 같다).
- 보는 사람마다 차단 결과가 다르므로 `no-store`. 읽기 횟수 제한은 공개 읽기와 같은 `visitRead`. 방문 기록은 남기지 않는다.

## 5. 차단·공개 판단이 지금 이뤄지는 곳

- 트리 공개: `lovetree_tree_visibility`(public 행이 있어야 공개, #1813), 공유 행 active, 소개 켬, 순간 3개 이상, 운영 숨김 — `discover-postgres.js` `filters`, `community-postgres.js` `listDiscoverableSummaries`, `social-visibility-sql.js`.
- 차단: `lovetree_community_blocks` 양방향 — 둘러보기 목록 SQL(보는 사람 기준), `communityRepo.isBlocked`, 팔로우 저장소.
- 시험 계정·역할 모름: `ranking-policy-sql.js`(목록) / `hiddenOwnerLookup`(대체 경로).
- 공유 주소 직접 읽기(`loadPublicShare`, `/api/public/shares`·`/api/public/visits`)는 차단을 보지 않는다. 개인 페이지는 둘러보기 목록 경로를 쓰므로 차단을 지킨다. 공유 주소 읽기의 차단은 2단계 과제로 남긴다.

## 6. @아이디가 나오는 곳

| 곳 | 지금 | 이번 |
| --- | --- | --- |
| 쇼츠 순간 카드 주인 줄(`community-moments.mjs`) | 누르면 주인 메뉴 | 주인 메뉴 맨 위에 '@아이디 페이지'. 영상 위 새 단추 없음, 영상 크기 그대로. 갈 때 보던 순간·재생 위치를 기억한다 |
| 공개 트리 감상 머리(`shell/header.mjs`) | '@아이디 · 공개 트리 N개' 글자 | @아이디를 개인 페이지 연결로 |
| 둘러보기 주인 거름 줄(`community-panel.mjs`) | '@아이디의 공개 트리 · N개' 글자 | @아이디를 개인 페이지 연결로 |
| 댓글(트리·순간·쇼츠) | '기록한 사람'·'나' + 주인 표시, 아이디 없음 | 트리 주인이 쓴 댓글만 '@아이디'(이미 공개된 주인 아이디) 연결 |
| 내 소식 | 아이디 없음(누가 했는지 내려주지 않는 규칙) | 남의 트리에서 받은 답글 줄에만 그 트리 주인 '@아이디' 연결 |
| 쇼츠 트리 고르기 목록, 설정의 내 아이디 | 글자 | 그대로 |

판단: 댓글 쓴 사람과 내 소식의 행위자 아이디는 지금 공개 응답에 없다. 새로 내보내면 공개 범위가 바뀌므로 이번에는 이미 공개된 트리 주인 아이디만 잇는다. 넓히려면 대표 결정이 필요하다.

## 7. 화면

- 둘러보기처럼 머리줄 아래를 채우는 화면(비모달 칸), 가운데 칸 최대 960px, 보는 사람의 테마.
- 위: 돌아가기, (AI 명예회원 표시) @아이디, '공개 트리 N개 · 마지막 순간 11월 30일', 단추 [팔로우] [주소 복사] [방문하기].
- 공개 트리: 서재 책 표지 + 제목 + '순간 N개'. 누르면 그 트리의 공개 감상.
- 최근 순간: 그림·제목·트리 이름·날짜. 누르면 그 트리의 공개 감상.
- 방문하기: 이번에는 첫 공개 트리의 공개 감상을 연다(띠·읽기 전용은 2단계).
- 없는 페이지: '없는 페이지예요' + 둘러보기로 가기.
- 로그아웃: 그대로 보인다. 팔로우는 공통 로그인 안내. 내 페이지에서는 팔로우 단추가 없다(기존 팔로우 부품 규칙).
- 키보드: 연결에서 Enter로 열기, 돌아가기 단추·Esc로 닫기, 열리면 이름 제목으로 초점.

## 8. 시험

- 서버(`tests/community-service.test.mjs`): 공개만 내려옴, 비공개·숨김·소개 끈 트리와 그 순간·메모 없음, 차단 양쪽, 없는 아이디·형식 틀림·공개 0개·옛 아이디·시험 계정이 모두 같은 404, 로그아웃 200, 칸 이름 고정.
- 경로: `tests/pages-proxy.test.mjs`, `tests/server-route-handler-1047.test.mjs`, `/u/` 함수는 `tests/pages-search-preview.test.mjs`.
- 화면(브라우저): 개인 페이지·없는 페이지·로그아웃·누름 영역 44px·가로 넘침 0·키보드 열고 닫기, 쇼츠 → 개인 페이지 → 뒤로 = 같은 순간·같은 재생 위치.
