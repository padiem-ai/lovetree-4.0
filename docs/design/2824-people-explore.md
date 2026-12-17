# #2824 사람 중심 둘러보기 — 1단계 설계안

- 상태: **설계안(구현 전)**. 대표 확인 뒤 단계별로 구현한다. 이 PR은 문서·시안·캡처만 담고 제품 코드(`public/`, `server/`)와 `server/db/migrations` 는 바꾸지 않는다.
- 기준: `padiem-ai/lovetree-4.0` `origin/main` `3f0c13968459f77ca9cf4703625f54d490a8c55e` (2026-12-17 읽음).
- 읽은 이슈: #2824(본문), 닫힌 #2270(카드 대표 그림), 닫힌 #2273.
- 시안·캡처·SQL 초안: [`docs/design/2824-people-explore/`](2824-people-explore/) (맨 아래 "시안 파일과 캡처" 참고).

## 한눈에 보기

지금 둘러보기는 **트리 한 그루가 카드 한 장**이고 최근 활동순이라, 트리를 여러 그루 공개한 사람이 화면을 줄줄이 차지한다. 이 설계안은 둘러보기의 기본 단위를 **사람 한 명 = 카드 한 장(대표 트리)** 으로 바꾸고, 이미 있는 사람 페이지(`#u/핸들`)와 조용한 팔로우를 그대로 살려 넓힌다.

- 새로 만드는 것은 적다. 사람 페이지·팔로우 표·팔로우 범위·차단·숨김·신고는 이미 있다.
- 첫 두 단계(서버 A, 화면 B)는 **DB를 바꾸지 않고** 낼 수 있다. 대표 트리 고르기·한마디는 그다음 단계(C·D)에서 표 하나를 더한다.
- 대표가 정할 것은 9가지다(맨 아래 표). 그중 1~4번이 먼저 정해져야 A·B를 시작할 수 있다.

## 0. 지금 코드가 하는 일 (조사 결과)

### 0.1 둘러보기 카드를 고르고 정렬하는 방식

| 구간 | 지금 동작 | 위치 |
| --- | --- | --- |
| 화면 | 둘러보기는 `#community-panel` 대화상자. 탭(트리·순간), 범위(전체 트리·팔로우), 검색, 정렬(최신·많이 담긴), 카드 목록, "다음 공개 트리 보기" | `public/v41/panel-templates/community.mjs`, `public/v41/community-panel.mjs`, `public/v41/community-explore.css`(둘러보기를 열 때 불러옴) |
| 카드 | 표지 그림 + 배지(순간 수) + 제목 + `@핸들`(사람 페이지로 감) + 한 줄 이야기 + 감정·날짜 + ♥·댓글·담기 수. 카드 그림 모양은 **보는 사람**이 고른다(#2270 최종: 썸네일·트리·서재·보드·지도) | `community-panel.mjs` 카드 그리기 구간 |
| 격자 | 1440에서 4칸(더 넓으면 5·6칸), 900 이하 3칸, 780 이하 2칸 | `community-explore.css` |
| API | `GET /api/community/shares` — `q`, `emotion`, `artist`, `cursor`, `limit`(기본 12), `sort`(`latest`·`popular`), `owner`, `scope=follow`, `view`, `region` | `server/community-service.js` |
| 목록 자료 | `lovetree_discover_projection`: **공개 + 소개를 켠 트리 한 그루당 한 줄**(그 트리의 가장 최근 살아 있는 공유). 순간이 2개 이상이어야 나온다 | `server/db/discover-postgres.js`, `server/db/discover-projection-postgres.js` |
| 최신 정렬 | `activity_at DESC, created_at DESC, share_id DESC`. 활동 시각 = 보이는 최근 댓글 시각, 없으면 공유를 만든 시각 | 같은 파일 |
| 많이 담긴 | 이번 주 표 수(`lovetree_discover_week_rank`) | 같은 파일 |
| 걸러내는 것 | 시험 계정, 운영센터가 숨긴 트리, 이용 정지된 주인, 탈퇴 대기, 서로 차단(양방향), 보는 사람이 가린 것 | 같은 파일 |
| 색인 | `lovetree_discover_latest_idx (product_id, activity_at DESC, created_at DESC, share_id DESC)`, `lovetree_discover_owner_idx (product_id, subject_id, activity_at DESC, created_at DESC, share_id DESC)` | `server/db/schema.sql` |

### 0.2 한 사람 트리가 줄줄이 나오는 이유

1. 목록의 단위가 **트리**다. 사람당 몇 장까지라는 제한이나 묶기가 없다.
2. 정렬 기준이 **최근 활동 시각**인데, 한 사람이 트리 여러 그루를 한꺼번에 공개하거나 소개를 켜면 활동 시각이 거의 같아 나란히 붙는다.
3. 그 사람의 트리 여러 곳에 댓글이 달려도 같은 일이 생긴다.
4. 다음 쪽으로 넘어가는 기준(커서)도 트리 단위라, 한 사람이 12장을 넘기면 다음 쪽까지 이어진다.

### 0.3 지금 있는 사람 관련 자료

| 항목 | 지금 상태 |
| --- | --- |
| 표시 이름 | 개인 작업 문서의 `prefs.displayName` 뿐이다. **공개 응답에는 나가지 않고** 운영센터 고객 목록만 읽는다. 실명일 수 있다. 공개로 쓰는 이름은 `@핸들`(`lovetree_account_handles`) 하나다 |
| 한마디 | 사람 단위 칸이 **없다**. 순간에만 메모가 있다. 사람 페이지의 소개 줄은 공개 트리 주제로 자동으로 만든 글이다 |
| 대표 트리 | 칸이 **없다** |
| 공개 트리 목록 · 사람 페이지 | 있다(#1443/#2504). `#u/핸들`, `GET /api/public/people/:handle` · `/moments` · `/visit`. 로그아웃도 읽는다. 차단은 양방향 적용, 없는 사람·막힌 사람은 똑같이 404 |
| 방문 화면 | 있다. 공유 방문(서재·트리·보드·책·지도) |
| 반응(♥) · 댓글 · 담기 | 있다. `lovetree_community_reactions`, `lovetree_community_comments`, `lovetree_community_favorites`, `lovetree_community_votes` |
| 팔로우 | 있다(#1426 조용한 팔로우). 표 `lovetree_community_follows`, `GET /api/community/me/follows`, `GET·PUT·DELETE /api/community/follows/:handle`. **팔로워 수·알림 없음, 목록은 본인만 봄.** 차단하면 팔로우가 지워진다. 둘러보기의 "팔로우" 범위와 설정의 "팔로우한 사람"이 이미 있다 |
| 차단 | 있다. `lovetree_community_blocks`, `me/blocks` |
| 보는 사람 가리기 | 있다. `lovetree_viewer_hides`(종류: 트리·순간·사람) |
| 신고 | 있다. `lovetree_community_reports`(트리·순간·댓글 대상). **사람(프로필) 대상 신고는 없다** |
| 숨김(운영센터) | 있다. `lovetree_community_hidden_shares`, `lovetree_community_hidden_moments`, 감사 기록 `lovetree_community_moderation_audit` |
| 이용 제한 | 있다. `lovetree_community_member_sanctions`, `…_sanctioned_emails`, `…_sanction_appeals` |
| 관리자 화면 | `/admin.html` 운영센터(신고, AI 검토, 공유·순간·댓글 숨김, 제재, 고객 목록) |

### 0.4 관련 DB 표와 칸 (이름만, `server/db/schema.sql` 에서 읽음 — 회원 자료는 보지 않음)

| 표 | 칸 |
| --- | --- |
| `lovetree_discover_projection` | product_id, share_id, subject_id, tree_id, workspace_revision, visibility_at, discover_at, created_at, activity_at, card_json, search_text, emotions, artist_keys, artist_names |
| `lovetree_discover_week_rank` | product_id, share_id, week_start, votes, votes_without_ai, activity_at, created_at |
| `lovetree_discover_ready` | product_id |
| `lovetree_tree_visibility` | product_id, subject_id, tree_id, visibility, updated_at |
| `lovetree_tree_discover` | product_id, subject_id, tree_id, discover, updated_at |
| `lovetree_tree_save_counts` | product_id, subject_id, tree_id, save_count, updated_at |
| `lovetree_share_visits` | product_id, share_id, visits |
| `lovetree_account_handles` | product_id, subject_id, handle, source, created_at, changed_at |
| `lovetree_account_emails` | product_id, subject_id, email, updated_at, created_at |
| `lovetree_account_seen` | product_id, subject_id, first_seen_at, last_seen_at |
| `lovetree_account_delete_pending` | product_id, subject_id, subject_hash, requested_at |
| `lovetree_account_deletions` | product_id, subject_hash, deleted_at |
| `lovetree_community_follows` | product_id, follower_subject_id, followee_subject_id, created_at |
| `lovetree_community_blocks` | product_id, blocker_subject_id, blocked_subject_id, created_at |
| `lovetree_viewer_hides` | product_id, subject_id, kind, item_id, title, hidden_at |
| `lovetree_community_favorites` | product_id, share_id, subject_id, created_at |
| `lovetree_community_reactions` | product_id, share_id, subject_id, kind, target_kind, moment_id, created_at |
| `lovetree_community_votes` | product_id, target_kind, target_id, subject_id, voted_at, counted |
| `lovetree_community_comments` | product_id, comment_id, share_id, subject_id, body, client_key, status, deleted_by_role, target_kind, moment_id, parent_id, created_at, updated_at, edited_at |
| `lovetree_community_reports` | product_id, report_id, share_id, reporter_subject_id, reason, client_key, status, comment_id, moment_id, created_at, resolved_at, resolved_by |
| `lovetree_community_hidden_shares` | product_id, share_id, report_id, hidden_by, hidden_at |
| `lovetree_community_hidden_moments` | product_id, subject_id, tree_id, moment_id, hidden_by, hidden_at |
| `lovetree_community_moderation_audit` | id, product_id, report_id, target_type, target_id, action, actor_subject_id, reason, changed_at |
| `lovetree_community_member_sanctions` | id, product_id, subject_id, kind, reason, ends_at, email_hash, created_by, created_at |
| `lovetree_community_sanctioned_emails` | product_id, email_hash, blocked_by, blocked_at, lifted_at, lifted_by |
| `lovetree_community_sanction_appeals` | id, product_id, subject_id, sanction_id, body, status, decision_reason, decided_by, decided_at, created_at |
| `lovetree_product_roles` | product_id, subject_id, role, granted_by, created_at, updated_at |
| `lovetree_product_tiers` | product_id, subject_id, tier, granted_by, expires_at, created_at, updated_at |

### 0.5 #2270 과 겹치는 점 (대표 결정 1)

#2270 의 마지막 결정은 "카드 그림 모양은 **보는 사람**이 고른다"였다. #2824 본문의 "주인이 고른 보기 모양"과 부딪친다. 이 설계안은 둘을 나눈다.

- **주인이 고르는 것**: 여러 공개 트리 중 **어느 트리**를 내 대표로 낼지.
- **보는 사람이 고르는 것**: 카드 그림 **모양**(썸네일·트리·서재·보드·지도) — #2270 그대로.

## 1. 화면

시안은 실제 4.1 CSS(`public/v41/shell.css`, `community.css`, `community-explore.css`, `person-page.css`, `identity.css`, `topmenu.css`, `account-menu.css`)를 그대로 읽고, 새 부분만 `--lt-*` 토큰으로 얹었다. 데이터는 모두 지어낸 것이고 사진 대신 토큰 색으로 그린 그림을 쓴다.

### 1.1 둘러보기의 사람 카드 — `explore-people.html`

- 지금 트리 카드의 틀을 그대로 쓴다(표지·제목·이야기·수치). 달라지는 것은 세 가지다.
  1. **사람 줄**: 동그란 머리글자 + `@핸들` + "트리 N개". 누르면 사람 페이지(`#u/핸들`).
  2. **겹친 종이 가장자리**: 공개 트리가 2그루 이상이면 카드 뒤에 한 겹이 보인다("이 사람 트리가 더 있다").
  3. **"새로 온 사람" 표시**: 둘러보기에 처음 나온 지 14일 안인 사람.
- 표지를 누르면 그 대표 트리 방문 화면으로 간다(지금과 같음).
- 목록 아래 단추는 "다음 사람 보기".
- 검색·가수·감정으로 좁히면 찾는 것이 트리이므로 **트리 카드로 돌아간다**(2.3).

### 1.2 사람 프로필 — `profile.html` (지금 있는 `#u/핸들` 을 넓힘)

위에서부터:

1. 뒤로 · 머리글자 · **이름(= `@핸들`)** · 공개 트리 수 · 순간 수 · 마지막 순간
2. **한마디**(새로, 60자, 본인이 쓴 경우만. 없으면 지금처럼 자동 소개 줄)
3. **팔로우 단추**(지금 것 그대로) · 주소 복사
4. **대표 트리** 큰 카드(새로) — 주인이 고른 트리, 없으면 최근 활동 트리
5. **다른 공개 트리**(지금 목록에서 대표 트리를 뺀 것)
6. **최근 순간**(지금 그대로)

### 1.3 팔로우한 사람 모아 보기 입구 — `explore-people.html` 의 띠, `explore-follow.html`

- **입구 1**: 둘러보기 "전체" 범위 맨 위에 **"팔로우한 사람들" 띠**(로그인했고 팔로우가 1명 이상일 때만). 사람 칩을 가로로 밀어 보고, 칩을 누르면 그 사람 페이지로 간다. 한꺼번에 모아 보는 화면은 입구 2다.
- **입구 2**: 지금 있는 범위 단추 "팔로우"(그대로).
- **팔로우 범위 화면**: 사람별 한 줄(머리글자·핸들·한마디·공개 트리 최대 4그루) + 아래에 그 사람들의 카드.
- 로그아웃 상태에서는 띠가 없고, "팔로우" 범위를 누르면 지금처럼 공통 로그인 안내가 뜬다.
- 시안의 칩에 찍힌 새 순간 점(안 본 새 순간 표시)은 미리 보기용이고 **1단계 구현에서는 뺀다**(읽음 시각 칸이 필요 — 6장 "나중").

### 1.4 화면 규칙 확인(숫자)

캡처를 찍을 때 12장 모두 아래를 쟀고 걸린 것이 없었다(`tools/shoot.mjs`).

| 항목 | 기준 | 결과 |
| --- | --- | --- |
| 가로 넘침 | 화면 폭 밖으로 나간 요소 0 | 0 (가로로 미는 줄 2곳 제외: 팔로우 띠, 좁은 화면의 사람 페이지 트리 줄 — 실제 화면과 같은 방식) |
| 글자 크기 | 12px 이상 | 12px 미만 0 |
| 누름 영역 | 44×44 이상 | 미만 0 |
| 글자 대비 | 4.5:1 이상 | 미만 0 (글자 요소 전부 잼) |
| 글자 겹침 | 0 | 0 |
| 외부 요청 | 0 | 0 |
| 밤·정원 | 바탕색이 서로 다름 | 밤 `#040407`, 정원 `#f7f0e8` |

한계: 캡처는 숫자로만 확인했고 **사람 눈으로 그림을 보지는 않았다.** 대표가 캡처를 볼 때 어색한 곳이 있으면 구현 전에 고친다. 머리줄은 실제 마크업을 줄여 옮긴 것이라 메뉴 단추 수가 실제보다 적다.

## 2. 섞기 규칙 (숫자)

### 2.1 최신 정렬, 검색·필터 없음 (기본 화면)

| 규칙 | 숫자 |
| --- | --- |
| 한 사람이 차지하는 카드 | **1장**(대표 트리). 같은 사람이 연달아 나오는 일이 없다 |
| 카드 그림 | 주인이 고른 대표 트리 → 없거나 지금 보일 수 없으면 **가장 최근 활동한 보이는 트리** |
| 사람 순서 | 그 사람의 보이는 트리 중 가장 최근 활동 시각, 최신순 |
| 한 쪽 | 12장(지금과 같음) |
| 새 사람 칸 | 한 쪽 12장 중 **4칸**: 1·4·7·10번째 |
| 새 사람 | 둘러보기에 **처음 나온 지 14일 이내**. 새 사람끼리는 처음 나온 시각 최신순 |
| 나머지 8칸 | 새 사람이 아닌 사람, 최근 활동순 |
| 한쪽이 모자랄 때 | 새 사람이 4명보다 적으면 나머지 흐름이 채운다(반대도 같음). 남는 새 사람은 다음 쪽 새 사람 칸으로 넘어간다 |
| 다음 쪽 | 두 흐름의 위치를 함께 담은 커서. 앞쪽에서 본 사람은 다시 나오지 않는다 |
| AI 명예회원 | 한 쪽 12장 중 **최대 4장**(대표 결정 7). 넘치면 다음 쪽으로 미룬다 |

### 2.2 그 밖의 정렬·범위

| 경우 | 규칙 |
| --- | --- |
| 많이 담긴 | 사람당 1장 = 그 사람 트리 중 **이번 주 표가 가장 많은 트리**. 순서는 그 표 수. 새 사람 칸 없음 (대표 결정 8) |
| 팔로우 범위 | 사람당 1장, 최근 활동순. 새 사람 칸 없음 |
| 순간 탭 | 이번 범위 밖(지금 그대로) |

### 2.3 검색·가수·감정으로 좁혔을 때

찾는 것이 트리이므로 **트리 단위를 유지**하되 한 사람이 몰리지 않게 한다.

| 규칙 | 숫자 |
| --- | --- |
| 같은 사람 연달아 | **최대 2장** |
| 한 쪽 12장 중 같은 사람 | **최대 3장** |
| 넘친 카드 | 버리지 않고 뒤로 미룬다(다음 쪽에서 나온다) |

### 2.4 알아 둘 점

- 쪽을 넘기는 사이에 누가 새로 활동하면 순서가 조금 달라질 수 있다(지금 목록도 같다). 같은 사람이 두 번 보이지 않게 화면에서 한 번 더 걸러 낸다.
- A단계(DB 변경 없음)에서 "처음 나온 시각"은 그 사람의 보이는 트리 중 `discover_at` 이 가장 이른 값으로 계산한다. 예전 트리의 소개를 껐다 켜면 새 사람으로 다시 잡힐 수 있어, 정확한 값은 E단계의 사람 요약 표(`first_discover_at`)에서 고정한다.

## 3. 서버 API 초안

### 3.1 새 엔드포인트

| 메서드·경로 | 용도 | 권한 |
| --- | --- | --- |
| `GET /api/community/people` | 사람 카드 목록 | **로그아웃 가능**(전체 범위). `scope=follow` 는 로그인 필요 |
| `GET /api/community/me/profile` | 내 한마디·대표 트리 읽기 | 로그인 |
| `PUT /api/community/me/profile` | 내 한마디·대표 트리 저장 | 로그인. 글쓰기 제한 중이면 거절 |
| `PUT /api/community/admin/people/:subjectId/profile-visibility` | 운영센터가 한마디 숨김·되살림 | 운영 역할. 감사 기록 남김 |

넓히는 것: `GET /api/public/people/:handle` 응답에 `bio`, `representativeShareId` 를 더한다(없으면 `null`). 팔로우 API는 **그대로** 쓴다.

### 3.2 `GET /api/community/people`

요청: `cursor`, `limit`(기본 12, 최대 24), `scope`(`all`·`follow`), `sort`(`latest`·`popular`), `view`, `region` — `view`·`region` 은 지금 목록과 같은 뜻.

응답 모양:

```json
{
  "items": [
    {
      "owner": {"handle": "sol_archive", "aiTester": false},
      "bio": "좋아하는 노래를 계절별로 모아요",
      "treeCount": 3,
      "lastActivityAt": "2026-12-16T11:20:00.000Z",
      "fresh": true,
      "following": false,
      "representative": "owner",
      "card": {"…": "지금 GET /api/community/shares 의 카드 한 장과 같은 모양"}
    }
  ],
  "nextCursor": "…",
  "counts": {"people": 128}
}
```

- 주인은 **`owner.handle` 만** 내보낸다(저장소 규칙). 이름·이메일·내부 계정 번호는 응답에 없다.
- `bio` 는 본인이 썼고 숨김 처리되지 않았을 때만. C단계 전에는 항상 `null`.
- `following` 은 로그인했을 때만 들어간다. 팔로워 수는 어디에도 없다.
- `representative`: `owner`(주인이 고름) · `auto`(자동).
- `no-store`. 요청 제한은 지금 목록과 같은 통을 쓴다.

### 3.3 공개 규칙

지금 트리 목록의 거름 규칙을 **그대로 사람 단위에 적용**한다. 한 사람의 "보이는 트리"가 0그루가 되면 그 사람은 목록·띠·팔로우 화면에서 사라진다.

- 비공개 트리, 소개를 끈 트리, 순간 2개 미만 트리 → 안 보임
- 시험 계정, 이용 정지, 탈퇴 대기 → 사람째 안 보임
- 서로 차단(어느 쪽이 했든) → 사람째 안 보임, 사람 페이지는 지금처럼 404
- 운영센터가 숨긴 트리 → 대표가 될 수 없음(자동으로 다음 트리)
- 보는 사람이 가린 사람·트리 → 그 사람에게만 안 보임
- 로그아웃 방문: 전체 범위 목록과 사람 페이지를 읽을 수 있다. 팔로우·가리기·신고는 로그인 안내

### 3.4 `PUT /api/community/me/profile`

- 본문: `{"bio": "…", "representativeTreeId": "…"}` (둘 다 선택, `null` 이면 지움)
- 한마디: 60자 이내, 줄바꿈 없음, **웹 주소·이메일·전화번호 모양이면 거절**, 앞뒤 공백 정리
- 대표 트리: 내 트리이고 **공개 + 소개 켬 + 지금 둘러보기에 나오는 트리**여야 함
- 요청 제한: 분당 저장 횟수 제한(팔로우 쓰기와 같은 수준)
- 대표로 고른 트리를 나중에 비공개로 돌리거나 지우면 자동 대표로 돌아간다(저장값은 남겨 두고 읽을 때 검사)

### 3.5 속도 — 목록 쿼리와 색인

- **A단계(표 추가 없음)**: `lovetree_discover_projection` 에서 지금 거름 조건을 건 뒤 사람별로 가장 최근 줄 하나만 남기고(`DISTINCT ON (subject_id)` 또는 `row_number()`), 활동 시각순으로 13줄을 읽는다. 사람별 트리 찾기는 `lovetree_discover_owner_idx` 를 탄다. 사람 수(`counts.people`)는 지금 목록처럼 60초 캐시.
  - 목표: 지금 트리 목록과 같은 수준(#2224 부하 시험에서 목록 p95 약 2초, 손님 200명). 구현 PR에서 같은 시험으로 잰다.
  - 이 쿼리는 공개 트리 줄 수에 비례해 느려진다. **목록 p95 가 지금 트리 목록의 1.2배를 넘으면 E단계로 간다.**
- **E단계(필요할 때)**: 사람 요약 표 `lovetree_people_projection` 을 두고, 트리를 저장할 때 도는 기존 `refreshSubject` 에서 같이 고친다. 목록은 색인 `(product_id, activity_at DESC, subject_id DESC)` 와 `(product_id, first_discover_at DESC, subject_id DESC)` 두 개를 키셋으로 읽고, 카드 한 장은 사람별로 `lovetree_discover_owner_idx` 에서 맨 위 한 줄을 가져온다.
- 대표 트리(C단계) 붙이기는 `lovetree_people_profiles` 기본 키 `(product_id, subject_id)` 로 12줄만 읽는다.

## 4. DB 변경 초안

SQL 초안: [`2824-people-explore/migration-draft.sql`](2824-people-explore/migration-draft.sql), 되돌리기: [`2824-people-explore/rollback-draft.sql`](2824-people-explore/rollback-draft.sql). **초안이며 적용하지 않았다.** `server/db/migrations` 에는 넣지 않았다.

| 변경 | 내용 | 단계 |
| --- | --- | --- |
| 팔로우 표 | **새로 만들지 않는다.** `lovetree_community_follows` 가 이미 있다(#1426) | — |
| `lovetree_people_profiles` (새 표) | `product_id`, `subject_id`, `rep_tree_id`, `bio`(60자), `text_hidden_at`, `text_hidden_by`, `updated_at`. 기본 키 `(product_id, subject_id)` | C |
| `public_name` 칸 | 대표 결정 2에서 "공개 이름 칸"을 승인할 때만(20자) | C(선택) |
| `lovetree_people_projection` (새 표) | 사람 요약: `activity_at`, `first_discover_at`, `tree_count` + 색인 2개 | E(필요할 때) |
| `lovetree_community_follows.seen_at` | 새 순간 점용 읽음 시각 | 나중 |

구현 PR에서 함께 내야 하는 것(저장소 규칙): 마이그레이션 + 되돌리기 SQL + `server/db/schema.sql` + 시험 + **계정 삭제 표 목록**(`server/db/account-postgres.js`)에 새 표 추가. 적용은 대표 승인 뒤 CTO가 한다.

되돌리기: 새 표는 `DROP TABLE`, 새 칸은 `DROP COLUMN`. 화면·서버는 표가 비어 있어도 자동 대표·자동 소개로 돌아가므로, 표를 지워도 A·B단계 기능은 그대로 돈다(C·D 코드를 먼저 되돌린 뒤 표를 지운다).

## 5. 안전

| 걱정 | 설계 |
| --- | --- |
| 차단한 사람 | 카드·띠·팔로우 화면·사람 페이지 어디에도 안 나온다(양방향). 차단하면 팔로우도 지워진다(지금 동작) |
| 숨김 처리된 사람·트리 | 운영센터가 숨긴 트리는 대표가 될 수 없고 목록에 없다. 보이는 트리가 0이면 사람이 사라진다. 이용 정지·탈퇴 대기도 같다 |
| 비공개 | 공개 + 소개 켬 트리만 재료다. 비공개 트리는 수·제목·그림 어디에도 안 섞인다(`treeCount` 도 보이는 트리만 센다) |
| 팔로우 목록 공개 여부 | **비공개 유지를 권한다.** 본인만 본다. 팔로워 수·"누가 나를 팔로우했는지"·알림도 없다(지금과 같음). 누가 누구를 따라보는지가 드러나면 괴롭힘·줄 세우기에 쓰일 수 있고, 조용한 팔로우(#1426)의 약속과도 맞는다 |
| 실명·이메일 노출 0 | 공개 응답의 사람 정보는 `owner.handle` 뿐. `prefs.displayName` 은 **자동으로 공개하지 않는다**(실명일 수 있음). 응답 키 허용 목록 시험을 넣어 이름·이메일·내부 번호가 섞이면 시험이 깨지게 한다 |
| 한마디 악용 | 60자, 주소·이메일·전화번호 모양 거절, 글쓰기 제한 중 저장 불가, 운영센터 숨김 + 감사 기록. 신고는 1단계에서 표를 바꾸지 않고 기존 신고(그 사람의 대표 트리 대상, 사유 "프로필 글")로 받는다 |
| 스팸 팔로우 | 팔로우해도 상대에게 **보이는 것이 없다**(수·알림·목록 없음) → 스팸으로 얻을 것이 없다. 지금도 쓰기 제한(`quiet-follow-write`)과 "공개 트리가 있는 사람만 팔로우 가능" 규칙이 있다. 더할 것: **하루 200명** 상한, 총 팔로우 상한을 지금 100000에서 **5000**으로 낮추기(대표 결정 6) |
| 대표 트리로 낚기 | 대표 트리도 일반 트리와 같은 신고·숨김 대상이다. 숨겨지면 즉시 자동 대표로 바뀐다 |
| 아이·민감 정보 | 새로 받는 글은 한마디 60자뿐이다. 나이·지역·연락처 칸은 만들지 않는다 |

## 6. 단계 나누기

| 단계 | PR | 내용 | DB | 시험 | 그 전에 대표가 정할 것 |
| --- | --- | --- | --- | --- | --- |
| A | 서버 | `GET /api/community/people`: 사람 묶기, 자동 대표, 섞기 규칙, 공개 규칙 | 없음 | 묶기·섞기 숫자, 차단·숨김·정지·비공개 제외, 로그아웃 읽기, 응답 키 허용 목록, 부하 시험 | 1, 4, 7, 8, 9 |
| B | 화면 | 둘러보기 사람 카드, "팔로우한 사람들" 띠, 팔로우 범위 사람 줄. 검색 때는 트리 카드 | 없음 | 화면 시험, 1440·390 × 밤·정원 캡처, 다국어 문구 | 5 |
| C | DB + 서버 | `lovetree_people_profiles`, `me/profile`, 사람 페이지 응답 확장, 운영센터 숨김 API | **있음** — 대표 승인 뒤 CTO 적용 | 마이그레이션·되돌리기, 계정 삭제, 입력 검사, 권한 | 2, 3 |
| D | 화면 | 설정에 프로필(한마디·대표 트리 고르기), 사람 페이지의 대표 트리 큰 카드, 운영센터 숨김 단추 | 없음 | 화면 시험, 캡처 | — |
| E | DB + 서버 | 사람 요약 표(속도). A단계 수치가 기준을 넘을 때만 | 있음 | 부하 시험 전후 비교 | 필요할 때 |
| 나중 | — | 새 순간 점, 팔로우 알림, 사람 검색 | — | — | 별도 이슈 |

A·B만 내도 "한 사람이 줄줄이" 문제는 풀린다. C·D는 주인이 대표 트리와 한마디를 고르게 하는 단계다.

### 대표가 정할 것

| # | 정할 것 | 제안 | 다른 선택 |
| --- | --- | --- | --- |
| 1 | 주인이 고르는 범위 (#2270 과 겹침) | 주인은 **어느 트리**를 대표로 낼지만 고른다. 그림 모양은 지금처럼 보는 사람이 고른다 | 주인이 그림 모양까지 고름(#2270 결정을 뒤집음) |
| 2 | 사람 이름 | 1단계는 **`@핸들`만** 쓴다 | 공개용 이름 칸(20자)을 새로 받음. 지금의 표시 이름은 실명일 수 있어 자동 공개는 권하지 않음 |
| 3 | 한마디 | 받는다. 60자, 본인이 쓸 때만 보임, 운영센터 숨김 가능 | 안 받는다(지금처럼 자동 소개 줄만) |
| 4 | 섞기 숫자 | 사람당 1장, 새 사람 = 14일, 12장 중 새 사람 4칸, 검색 때 연달아 2장·한 쪽 3장 | 숫자 조정 |
| 5 | 팔로우 공개 범위 | 목록은 본인만, 팔로워 수·알림 없음(지금 그대로) | 팔로워 수만 본인에게 보여 주기 등 |
| 6 | 팔로우 상한 | 하루 200명, 총 5000명 | 지금 그대로(총 100000, 하루 상한 없음) |
| 7 | AI 명예회원 비중 | 한 쪽 12장 중 최대 4장 | 제한 없음 / 다른 숫자 |
| 8 | "많이 담긴" 정렬 | 여기도 사람당 1장 | 이 정렬만 트리 단위 유지 |
| 9 | 순서 | DB 변경 없는 A·B 먼저, 그다음 C·D | C·D까지 한 번에 |

## 시안 파일과 캡처

| 파일 | 내용 |
| --- | --- |
| `2824-people-explore/explore-people.html` | 둘러보기: 사람 카드 + "팔로우한 사람들" 띠 |
| `2824-people-explore/explore-follow.html` | 팔로우 범위: 팔로우한 사람 모아 보기 |
| `2824-people-explore/profile.html` | 사람 프로필 |
| `2824-people-explore/people-explore.css` | 시안에서 새로 얹은 모양(`--lt-*` 토큰만 씀) |
| `2824-people-explore/people-mock.js` | 가짜 데이터와 그리기(지어낸 핸들 12개, 사진 없음) |
| `2824-people-explore/tools/shoot.mjs` | 캡처 12장 + 화면 규칙 숫자 확인 |
| `2824-people-explore/screenshots/*.png` | `<화면>-<night|garden>-<1440|390>.png` 12장 |
| `2824-people-explore/migration-draft.sql`, `rollback-draft.sql` | DB 초안(적용 안 함) |

- 여는 법: 저장소를 받은 폴더에서 HTML을 브라우저로 바로 연다. 정원 테마는 주소 끝에 `?theme=garden`.
- 다시 찍기: `node docs/design/2824-people-explore/tools/shoot.mjs` (headless, 끝에 `EXTERNAL=0`, `BROWSER_LEFT=0` 을 찍는다). 설치된 playwright 와 받아 둔 브라우저 판이 안 맞으면 `PW_EXECUTABLE` 로 실행 파일을 지정한다.
- 시안의 `pe-` 로 시작하는 이름은 시안 전용이다. 구현할 때는 `public/v41` 의 이름 규칙과 문구 사전(i18n)에 맞춰 다시 짓는다.
