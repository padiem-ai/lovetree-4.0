# 4.1 · 5 · 5.1 링크가 계속 열리는지 (이슈 #3115)

앞으로 5.1(`/v51/`)을 기본 판으로 바꿀 때, 이미 나눈 공유 링크와 즐겨찾기 주소가 그대로 열려야 합니다. 지금 열리는 주소의 꼴을 모두 찾아 "지금 어디로 가는지"와 "그것을 보는 시험"을 적은 표입니다.

- 기준: 이 저장소 main `7419d77a`(2026-12-25)
- 찾은 곳: `public/_redirects`, `public/_routes.json`, `functions/`(index·v41·v51/door·t·u), 화면 코드(`public/v41/selection-location.mjs`, `public/v41/person-route.mjs`, `public/v41/home-route.js`, `public/v5/app.js`, `public/v51/app.js`), 링크 미리보기(`functions/_lib/tree-preview.mjs`, `person-link.mjs`, `play-preview.mjs`, `search-meta.mjs`)
- 판 세 개: 4.1(지금 기본 주소), 5(`/v5/`), 5.1(`/v51/`)

## 1. 4.1 — 주소가 해시에 있다

4.1 문서는 운영 주소 루트(`https://lovetree.padiem.net/`, `functions/index.js`)와 `/v41/`이 엽니다. 화면은 해시로 고릅니다.

| 주소 꼴 | 지금 어디로 가는지 | 보는 시험 |
| --- | --- | --- |
| `/` (운영 주소 루트) | 4.1 앱 문서(`/v41/` 문서에 `<base href="/v41/">`). 판을 고른 기억(`lt72.ver`)이 5·5.1 이고 해시가 없으며 검색 값이 `lang` 말고 없을 때만 그 판으로 바꾼다. 고른 판이 없으면 한국어를 쓰는 사람은 5.1, 그 밖은 4.1 이다(되돌리기: `functions/index.js` 의 `DEFAULT_EDITION` 을 `41` 로) | `tests/domain-routing.test.mjs` 의 `every root serves 4.1 without redirect; pages.dev root no longer shows 4.0`, `tests/links-41-to-51-3115.test.mjs` 의 `루트(/)는 4.1 문서를 열고, 판을 고른 기억이 있고 해시 없는 주소만 그 판으로 보낸다`, `기본 판이 51 이면 고른 판이 없는 첫 주소는 5.1 을 연다. 한국어가 아니면 4.1 에 두고, 옛 주소와 4.1 을 고른 사람은 그대로다`, `기본 판이 41 이거나 모르는 값이면 고른 판이 없는 첫 주소는 4.1 이다(되돌리기). 저장이 막힌 브라우저는 두 값 모두 4.1 이다` |
| `/auth/login`(돌아갈 곳 없음) | 로그인한 뒤 `/` — 첫 주소와 같은 규칙으로 판을 고른다. 돌아갈 곳이 적혀 있으면 그대로, 받을 수 없는 값이면 그 판의 첫 화면 | `tests/shared-auth-pages.test.mjs` 의 `validNext는 첫 화면 경로와 의도(intent) 하나만 허용하고 나머지는 그 판의 첫 화면이나 첫 주소로 보낸다` |
| `/v41/` | 4.1 앱 문서(개발 주소에는 `X-Robots-Tag: noindex`) | `tests/pages-search-preview.test.mjs` 의 `검색을 열기 전에는 개발·운영 주소 문서 모두 X-Robots-Tag noindex(#541)` |
| `/#share/<공유 번호>/<보기>`, `/v41/#share/<공유 번호>/<보기>` | 4.1 안에서 그 보기를 연다(보기: `home`·`shelf`·`tree`·`book`·`board`·`network`·`map`, 모르면 `book`). 공유 링크의 기본 꼴 | `tests/v41-selection-location.test.mjs` 의 `owner routes keep view/tree/moment while public routes stay a separate scope`·`#map은 지도 별칭이다 — #network와 같은 화면을 가리킨다` |
| `#share/<공유 번호>/<보기>?reel=1` | 4.1 의 릴 | `tests/pages-search-preview.test.mjs` 의 `#2251 릴 공유 주소(?reel=1)는 책 릴 주소로 302 를 보내고 봇 카드에도 릴 표시를 남긴다` |
| `#visit/<공유 번호>`, `#visit/<공유 번호>/<보기>?moment=<순간 번호>&reel=1` | 4.1 의 방문(보기를 비우면 주인이 정한 첫 보기). 방문 링크의 꼴 | `tests/v41-selection-location.test.mjs` 의 `visit routes reuse share validation and keep a safe public view` |
| `#my/<보기>?tree=<트리 번호>&moment=<순간 번호>&detail=1` | 4.1 의 내 기록(트리·순간) | `tests/v41-selection-location.test.mjs` 의 `owner routes keep view/tree/moment while public routes stay a separate scope` |
| `#u/<공개 아이디>`, `#u/<공개 아이디>/<보기>` | 4.1 의 사람 화면(두 번째 꼴은 그 사람의 보기로 들어가는 방문) | `tests/v41-community.test.mjs` 의 `#1443 개인 페이지 주소 한 벌: #u/<아이디>, 공유 /u/<아이디>, 형식이 틀리면 빈 아이디` |
| `/v41/views/track*.html`, `/v41/views/graph/track60-graph.html` | 정적 화면 파일(배포는 `.html` 없는 주소로 308) | `tests/v41-merge-bookshelf.test.mjs` 의 `design/views/에 화면 사본이 없다(한 벌만 남았다)` |
| `/v41/design/views/*` (옛 주소) | `/v41/views/:splat` 로 301 | `tests/links-41-to-51-3115.test.mjs` 의 `옛 화면 사본 주소 /v41/design/views/* 는 한 벌 화면 /v41/views/ 로 301 넘긴다` |
| `/u/<공개 아이디>` | `/#u/<아이디>`(운영 주소) 또는 `/v41/#u/<아이디>`(그 밖)로 302. 봇에는 기본 카드(noindex) | `tests/pages-search-preview.test.mjs` 의 `#1443 /u/<공개 아이디>는 사람을 앱 주소 #u/<아이디>로 넘기고, 봇에는 아이디 없는 기본 카드(noindex)만 준다` |

## 2. 옛 공유 주소에서 넘겨 주는 것

| 주소 꼴 | 지금 어디로 가는지 | 보는 시험 |
| --- | --- | --- |
| `/t/<공유 번호>` | `/#share/<번호>/<보기>`(운영) 또는 `/v41/#share/<번호>/<보기>`(그 밖)로 302. 봇에는 미리보기 카드 | `tests/pages-search-preview.test.mjs` 의 `사람에게는 지금 공유 주소 형식(#share/<id>/<view>)으로 302 를 보낸다` |
| `/t/<공유 번호>?reel=1` | `#share/<번호>/book?reel=1` 로 302 | `tests/pages-search-preview.test.mjs` 의 `#2251 릴 공유 주소(?reel=1)는 책 릴 주소로 302 를 보내고 봇 카드에도 릴 표시를 남긴다` |
| `/t/<공유 번호>?v=51` | `/v51/tree?t=<번호>` 로 302 | `tests/pages-search-preview.test.mjs` 의 `#3063 5.1 이 보낸 주소(?v=51)는 5.1 의 그 트리로 가고, 카드 설명은 보낸 사람의 한마디다(없거나 못 읽으면 전과 같다)` |
| `/t/*`, `/u/*`, `/v51/door`, `/`, `/v41/` | `public/_routes.json` 이 함수로 보낸다 | `tests/pages-search-preview.test.mjs` 의 `_routes.json 이 새 경로를 함수로 보낸다` |

## 3. 5 — `/v5/` 한 쪽이 경로로 화면을 고른다

`public/_redirects` 가 아래 경로를 모두 `/v5/` 로 200 다시 쓰기 한다. 5 의 주소는 화면 코드가 경로로 고릅니다(보기: `/door`·`/room`·`/space`·`/tree`·`/new`·`/result`·`/mix`·`/moments`·`/trees`·`/lovees`, 사람은 `/p/<공개 아이디>`).

| 주소 꼴 | 지금 어디로 가는지 | 보는 시험 |
| --- | --- | --- |
| `/v5/` | `/v5/index.html` | `tests/links-41-to-51-3115.test.mjs` 의 `5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다` |
| `/v5/door`, `/v5/space`, `/v5/tree`, `/v5/new`, `/v5/result`, `/v5/room`, `/v5/mix`, `/v5/moments`, `/v5/trees`, `/v5/lovees`, `/v5/p/<공개 아이디>` | `/v5/` 한 쪽(200 다시 쓰기) | `tests/v5-port-2840.test.mjs` 의 `배포 규칙: /v5/ 안의 화면 주소는 모두 /v5/ 한 쪽으로 다시 쓰고 검색에서 뺀다`, `tests/links-41-to-51-3115.test.mjs` 의 `5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다` |
| `/v5/tree?t=<공유 번호>` | 5 의 공유 링크. `/v5/tree` 화면이 그 공유를 연다 | `tests/v5-server-browser-2840-sharesafe.test.mjs`(브라우저 시험) |
| `/v5/tree?g=<트리 열쇠>` | 5 의 남의 공개 트리 감상 | `tests/v5-server-browser-2840-frame.test.mjs`(브라우저 시험) |

## 4. 5.1 — `/v51/` 한 쪽이 경로로 화면을 고른다

| 주소 꼴 | 지금 어디로 가는지 | 보는 시험 |
| --- | --- | --- |
| `/v51/` | `/v51/index.html` | `tests/links-41-to-51-3115.test.mjs` 의 `5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다` |
| `/v51/space`, `/v51/tree`, `/v51/new`, `/v51/result`, `/v51/room`, `/v51/mix`, `/v51/moments`, `/v51/reel`, `/v51/trees`, `/v51/lovees`, `/v51/rank`, `/v51/find`, `/v51/play`, `/v51/lovee`, `/v51/story`, `/v51/p/<공개 아이디>` | `/v51/` 한 쪽(200 다시 쓰기) | `tests/v5-port-2840.test.mjs` 의 `#3063 M0 배포 규칙: /v51/ 미리 보기도 /v5/ 와 같은 방식으로 한 쪽에 모으고 검색에서 뺀다`, `tests/links-41-to-51-3115.test.mjs` 의 `5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다` |
| `/v51/door` | 함수(`functions/v51/door.js`). 사람에게는 `/v51/` 앱 문서, 봇에게는 미리보기 카드 | `tests/pages-search-preview.test.mjs` 의 `#3135 /v51/door 사람·HEAD·다른 방법: 사람에게는 카드 없이 /v51/ 앱 문서만 주고 서버를 부르지 않는다` |
| `/v51/door?p=<편>&g=<놀이>&who=<그룹>` | 5.1 의 놀이의 편 링크. 앱이 그 편을 연다(봇 카드는 편·놀이·그룹 제목) | `tests/pages-search-preview.test.mjs` 의 `#3135 /v51/door 미리보기: 편·놀이·그룹 제목과 첫 장면 그림을 정적 자료로 만들고 모르는 번호는 기본 카드다` |
| `/v51/tree?t=<공유 번호>` | 5.1 의 공유 링크. `/v51/tree` 화면이 그 공유를 연다 | `tests/links-41-to-51-3115.test.mjs`(다시 쓰기), `tests/v5-server-browser-2840-sharesafe.test.mjs`(브라우저 시험) |
| `/v51/story?b=<이야기책 번호>` | 5.1 의 이야기책 사본(받은 책). 앱이 그 책을 연다 | `tests/v5-server-browser-2840-storybook.test.mjs`(브라우저 시험) |
| `/v51/lovee?n=<공개 아이디>` | 5.1 의 러비 한 사람 | `tests/v5-server-browser-2840-folks.test.mjs`(브라우저 시험) |
| `/v51/p/<공개 아이디>` | 5.1 의 사람 화면(손님도 연다) | `tests/links-41-to-51-3115.test.mjs`(다시 쓰기) |
| `/v51/room?k=<방 열쇠>`, `/v51/result?play=<놀이>` | 둘이 하는 방, 다른 기기의 놀이 결과 | `tests/v5-server-browser-2840-play.test.mjs`(브라우저 시험) |

## 5. 지금 막힌 곳

- 없음. 표의 주소 꼴은 모두 어디로든 간다(테스트 `5 와 5.1 의 화면 주소는 모두 그 판의 앱 문서 하나로 간다` 가 확인).
- 5 의 화면 코드가 미리 적어 둔 `/v5/reel`·`/v5/rank`·`/v5/find`·`/v5/lovee`·`/v5/story`·`/v5/play` 와 5.1 의 `/v51/shorts` 는 지금 화면이 없는 이름이라 다시 쓰기 규칙이 없다. 링크를 만드는 곳도 없다.

## 6. 5.1 을 기본 판으로 바꿀 때 지켜야 할 것 (지금 코드는 아직 안 바꿈)

- `/` 는 지금 4.1 문서를 연다(`functions/index.js`). 기본 판을 5.1 로 바꾸면 루트 문서가 5.1 이 된다. 그때도 **해시가 있는 루트 주소(`/#share/…`, `/#visit/…`, `/#u/…`, `/#my/…`)는 4.1 문서로 가야 한다** — 지금 판 고르기 스크립트가 "해시가 있으면 옮기지 않는다"로 그 길을 지킨다. 이 규칙은 `tests/links-41-to-51-3115.test.mjs` 의 `이미 나눈 4.1 공유·방문·사람 주소는 루트에 판 기억이 있어도 4.1 에서 열린다` 가 지킨다.
- `/t/<공유 번호>` 는 지금 `/#share/…`(4.1)로 보낸다(`functions/_lib/search-meta.mjs` 의 `appShareUrl`). 5.1 을 기본으로 바꾼 뒤에도 `/t/<번호>` 는 4.1 이나 5.1 중 하나로 **반드시 열려야 한다**. 지금은 `?v=51` 이 붙은 것만 5.1 로 보낸다.
- `/v41/`·`/v5/`·`/v51/` 주소는 기본 판을 바꾸는 일과 상관없이 그대로 둔다.
