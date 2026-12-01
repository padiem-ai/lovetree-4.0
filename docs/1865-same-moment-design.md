# #1865 같은 순간 공감 — 1단계 현황과 설계

## 현황 조사

- `src/stage-key.js`: 유튜브 영상 ID를 기준으로 `whole`, `bookmark`, `range`를 구분한다. 구간은 겹침 길이 / 합집합 길이(IoU)가 0.5 이상일 때 기존 고정 무대 기준에 배정된다. 종류가 다르면 합치지 않고, 전체 영상·책갈피는 시작 시점이 같을 때만 묶는다. 최다 겹침을 우선하고 동률은 기준 등록 순으로 정한다. 이미 배정한 무대는 재배정하지 않는다.
- `server/db/stage-index-postgres.js`, `server/stage-index-refresh.js`: 공개 원본 문서를 투영하고, 원본 저장 버전을 동반한 순간 소속을 저장·대조한다. 소개 동의·공개 여부 변경 시 사용자별 색인을 갱신하며, 실패한 갱신은 전체 대조로 복구할 수 있다.
- `server/db/migrations/stage-schema-261119.sql`: `lovetree_stages`는 변하지 않는 기준, `lovetree_stage_assignments`는 입력 키에서 무대 ID로의 변하지 않는 배정, `lovetree_stage_moments`는 현재 공개 소속과 문서 버전을 저장한다. `lovetree_stage_saves`는 사용자가 무대를 담은 상태다.
- `server/db/stage-visibility-sql.js`: 현재 `active` 공유, 순간 3개 이상, `discover=true`, 공개 트리, 같은 트리의 숨김 공유 없음, 차단(양방향), 공개 원본 유효성과 저장 버전 일치를 재확인한다. 주인·트리당 최신 공유 하나만 채택하며, 시험 계정은 랭킹 규칙에 따라 제외한다. `ai_tester`는 별도 역할 표시로 전달한다.
- `server/db/stage-votes-postgres.js`: 무대 ID를 찾거나 현재 보이는 소속의 대표 공개 트리, 주간 표, 담기 여부를 돌려준다. `publicTreeCount`는 트리 수이고 `weeklyVoters`는 표 수라서 **서로 겹친 구간에 반한 서로 다른 사람 수를 뜻하지 않는다**. 공개 수치는 3 미만일 때 `null`을 쓴다.
- 현재 읽기 API: `GET /api/community/shares/:shareId/moments/:momentId/stage` → `{stageId}`; `GET /api/community/stages/:stageId` → 제목·종류·대표 트리 최대 12개·다음 커서·주간 표·공개 트리 수·담기/표 여부; `GET /api/community/stages/popular` → 주간 인기 상위 10개. 무대 표 쓰기는 별도 `PUT/DELETE /api/community/stages/:stageId/vote`.
- 기존 화면: `public/v41/community-stages.mjs`의 무대 목록과 공개 무대 상세; `public/v41/same-stage.mjs`의 같은 영상·동일 꼬리표 무대/노래/날짜 묶기는 **한 화면 내부의 순수 표시 규칙**이다. 여러 계정의 구간 IoU 기반 인원 집계와는 다르다.

## 분리해야 할 규칙

동일 무대 ID는 같은 **고정 기준**에 각각 겹친 입력을 모은 것이므로, 서로 다른 두 순간이 직접 IoU 0.5 이상인 것을 보장하지 않는다. 따라서 새 공감 집계는 무대별 표 수 대신 같은 영상의 **두 실제 구간을 직접 비교**해야 한다. 원천의 공개 소속 및 개인별 차단 조건은 모든 읽기에서 재확인한다.

## 설계와 시험

후속 설계 문서 보완에서 공개 집계 정책·겹침 기준 대안·공용 집계 계약·API 시제품·화면 위치·성능 한도를 확정한다.
