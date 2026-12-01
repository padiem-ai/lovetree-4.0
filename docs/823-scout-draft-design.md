# #823 스카우트 1단계 — 확인 후 저장 설계

## 현재 기능과 재사용 경계

- `shell/quick-add.mjs`: 쉬운 추가의 URL 판정·미리보기·서버 oEmbed 제목 조회·대상 트리 선택·중복 감지·저장은 독립 동작으로 보존한다.
- `shell/panels.mjs`: 자세한 추가의 제목·감정·마음·구간 입력과 기존 순간 연결 규칙을 재사용한다.
- `video-title.mjs`: 서버에 이미 있는 `/api/youtube/oembed`로만 제목을 조회한다. 새 API를 만들지 않는다.
- `tags.mjs`: `suggestTagsFromTitle`, `makeTag`, `normalizeTags`, `parseTag`, `tagKey`를 제안·수정·저장에 재사용한다.
- `quick-intake.mjs`: 영상 ID와 구간을 비교하는 `findSameVideoInTree`, `isSameVideoMoment`를 재사용한다.
- `domain.mjs`: `fillStartFromUrl`, `latestMomentId`, `addMoment`, `createTree`를 기존 회원의 `apply('add'|'new')`를 통해서만 호출한다. 초안 중에는 `member.apply`와 저장 API가 호출되지 않는다.
- #627은 제목 기반 꼬리표, #792는 URL 시작 시각, #818은 추천을 고객 기록에 넣기 전 확인을 요구한다. #1841의 마음 한마디 첫 문장 후보는 #823의 AI 단계로 합쳐졌으며 1단계에는 채우지 않는다.

## 초안 흐름

기존 쉬운 추가 안에 `초안으로 보기` 버튼만 더한다. 클릭하면 별도 초안 창 하나에서 URL·제목·가수/노래/무대 꼬리표·URL 시작 초·감정(기본 빈칸)·트리·이전 순간(최대 3개)·마음 한마디를 고칠 수 있다. AI 제안 슬롯은 숨긴 채 둔다.

트리 추천은 제목에서 제안한 가수 꼬리표가 이미 있는 트리를 우선하고, 없으면 최근에 수정한 트리 순이다. 이어 볼 순간은 같은 노래, 그다음 같은 가수 순이며 기존 순간 중 선택한 순간이 속한 트리에만 이어 저장한다. 직접 트리를 바꾸면 연결 후보도 다시 맞춘다. 고르지 않으면 해당 트리의 최신 순간 뒤로 잇는다.

동일 영상 및 구간 판정은 `quick-intake.mjs`의 기존 함수를 사용한다. 초안 위에 경고하되 자동 저장하지 않는다. 저장 버튼은 명시적으로 눌렀을 때만 기존 회원 `apply` 저장 길을 한 번 쓴다. 닫기/취소는 초안을 버린다.

AI가 추가될 때 쓰는 순수 함수 자리: `getScoutSuggestions(draft, {trees}) -> {firstLine, connectCandidates, treeCandidates}`. 1단계의 `firstLine`은 빈 문자열이고 서버 호출·AI 키가 없다. 이어질 후보와 트리 후보만 현재 규칙으로 계산한다.

## 제외 및 안전

AI 호출·새 API·DB 구조·운영 DB·새 CI 파일 변경 없음. 기존 쉬운 추가·자세한 추가 동작, 시험 기준·대기시간을 유지한다. 390×844 휴대폰에서는 전체 창 안에서 스크롤, 버튼 누름 영역 44px 이상, 밤·정원 테마만 사용한다. #818도 같은 확인 후 저장 경계를 재사용할 수 있다.
