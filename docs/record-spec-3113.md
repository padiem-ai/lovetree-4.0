# 기록 기준표

4.1, 5, 5.1 은 화면만 다르고 같은 기록을 함께 쓴다. 이 표는 트리와 순간의 칸을 하나씩 적는다. 기준은 가장 많이 적는 쪽이다. 모르는 칸은 건드리지 않고, 바꾼 칸만 저장하고, 글자 수는 가장 긴 쪽에 맞춘다.

저장이 세 곳이다.

- 작업 기록: 계정 문서. 4.1 이 통째로 저장하고, 5 가 바뀐 트리만 고친다.
- tree-extras: 트리 전용 값. 5 와 5.1 이 바꾼 칸만 보낸다. 5.1 은 5 와 같은 저장 코드를 쓴다.
- 기기: 이 브라우저에만 있는 값. 서버 표로 보내지 않는다.
- 공개 상태: 트리 문서 밖. 트리를 남에게 열었는지는 여기가 기준이다.

읽고 고치나 칸은 `4.1 / 5 / 5.1` 순이다. `같음` 은 5 와 같은 저장이다. `없음` 은 적는 길이 없다.

남에게 보이는지: 공개 트리에서 보이는 칸, 주인만 보는 칸, 메모를 연 뒤에야 보이는 칸, 기기에만 있는 칸을 구분한다.

둘러보기 카드의 한마디는 보여 줄 때만 160자로 줄인다. 저장값은 자르지 않는다.

| 이름 | 뜻 | 두는 곳 | 꼴과 한도 | 4.1 / 5 / 5.1 | 남에게 | 근거 |
| --- | --- | --- | --- | --- | --- | --- |
| `tree.id` | 트리 번호 | 작업 기록 | 영문 숫자와 밑줄, 붙임표. 1자에서 80자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `id: tree.id` |
| `tree.subject` | 좋아하는 대상 | 작업 기록 | 글. 1자에서 60자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `requireText(tree.subject` |
| `tree.title` | 트리 이름 | 작업 기록 | 글. 100자까지가 기준. 5 화면은 64자까지 보여 준다. 다시 저장할 때 그 64자가 원래 이름의 앞부분이면 긴 이름을 그대로 둔다 | 읽고 고침 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `requireText(tree.title` |
| `tree.openView` | 트리를 열 때 첫 화면 | 작업 기록 | tree, board, book, network 중 하나. 모르면 tree | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeTreeOpenView` |
| `tree.coverMomentId` | 표지로 쓸 순간 | 작업 기록 | 그 트리의 순간 번호 또는 빈 값 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `coverMomentId` |
| `tree.coverDesign` | 디자인 표지 | 작업 기록 | texture-1 부터 texture-6. 모르면 빈 값 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeCoverDesign` |
| `tree.coverMode` | 표지를 고른 방법 | 작업 기록 | basic, moment, design, photo. 빈 값이면 적지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeCoverMode` |
| `tree.coverScene` | 표지 영상 장면 | 작업 기록 | 1, 2, 3. 0 이면 적지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeCoverScene` |
| `tree.inbox` | 받은 나무를 담는 자리인지 | 작업 기록 | 참 또는 거짓. 계정에 하나 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `tree.inbox` |
| `tree.createdAt` | 트리를 만든 시각 | 작업 기록 | 시각 글. 40자 안 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `tree.createdAt` |
| `tree.updatedAt` | 트리나 길을 고친 시각. tree-extras 줄의 시각도 같은 이름이다 | 작업 기록 · tree-extras | 시각 글 | 읽고 고침 / 읽고 고침 / 같음 | 주인만 | `public/v41/domain.mjs` `tree.updatedAt` |
| `tree.intro` | 트리 소개 | 작업 기록 | 글. 300자. 비면 칸을 두지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `intro: 300` |
| `tree.bookOpening` | 책 첫 장 글 | 작업 기록 | 글. 600자. 비면 칸을 두지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `bookOpening: 600` |
| `tree.shareLine` | 공유 한 줄 | 작업 기록 | 글. 80자. 줄바꿈 없이. 비면 칸을 두지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `shareLine: 80` |
| `tree.paths` | 길이 담긴 목록 | 작업 기록 | 배열 | 읽고 고침 / 읽음 / 같음 | 길의 공개 값을 따른다 | `public/v41/domain.mjs` `normalizePaths` |
| `tree.mapLayout` | 지도에서 순간을 놓은 자리 | 작업 기록 | 보기별 비율 좌표 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeMapLayout` |
| `tree.flyStyle` | 지도에서 날아가는 방식 | 작업 기록 | map 또는 timeline. 빈 값이면 적지 않는다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeFlyStyle` |
| `tree.visitSource` | 어떤 공유에서 이 트리를 가져왔는지. 한 번 적히면 보통 저장은 그 값을 유지한다 | 작업 기록 | 공유 번호, 손잡이, 제목 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `out.visitSource` |
| `tree.moments` | 트리에 담긴 순간 목록 | 작업 기록 | 배열 | 읽고 고침 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `tree.moments` |
| `tree.visibility` | 트리를 남에게 열었는지 | 공개 상태 | public 또는 private. 문서 안에는 적지 않는다 | 읽고 고침 / 읽고 고침 / 같음 | 공개면 트리가 열린다 | `public/v5/server-api.js` `visibility==='public'` |
| `moment.id` | 순간 번호 | 작업 기록 | 영문 숫자와 밑줄, 붙임표. 1자에서 80자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `m.id` |
| `moment.parentId` | 이전 순간 | 작업 기록 | 순간 번호 또는 없음. 시작 순간은 하나 | 읽고 고침 / 가지가 있으면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `parentId` |
| `moment.links` | 서로 이은 순간 | 작업 기록 | 순간 번호 배열 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `rawLinks` |
| `moment.createdAt` | 순간을 만든 시각 | 작업 기록 | 시각 글. 40자 안 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `m.createdAt` |
| `moment.title` | 사람이 적은 순간 제목 | 작업 기록 | 글. 80자. 영상 제목과 다른 칸 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `순간 제목` |
| `moment.note` | 마음 한마디 | 작업 기록 | 글. 저장은 500자(UTF-16). 둘러보기는 보여 줄 때만 160자 | 읽고 고침 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `optionalText(input.note` |
| `moment.emotion` | 순간의 느낌 | 작업 기록 | 기본 느낌 또는 12자 안 글. 5 의 고치기 목록에는 없다 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeEmotion` |
| `moment.date` | 순간의 날 | 작업 기록 | 년-월-일 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `input.date` |
| `moment.relation` | 이전 순간과 이은 이유 | 작업 기록 | 글. 100자. 시작 순간은 빈 값 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `연결 이유` |
| `moment.url` | 영상 또는 링크 주소 | 작업 기록 | http 또는 https. 2048자 안 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `safeUrl(input.url` |
| `moment.startSeconds` | 구간의 시작 초 | 작업 기록 | 0 이상의 정수. 비면 칸을 두지 않는다 | 읽고 고침 / 정수로 맞춤 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `startSeconds` |
| `moment.endSeconds` | 구간의 끝 초 | 작업 기록 | 시작보다 큰 정수. 비면 칸을 두지 않는다 | 읽고 고침 / 정수로 맞춤 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `endSeconds` |
| `moment.platform` | 유튜브가 아닌 영상의 출처 | 작업 기록 | tiktok 또는 vimeo. 주소와 맞을 때만 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `platform === 'vimeo'` |
| `moment.videoId` | 그 출처의 영상 번호 | 작업 기록 | 출처 규칙에 맞는 숫자 글 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `videoId` |
| `moment.mediaMetadata` | 영상에서 받은 정보 묶음. 같은 영상이고 아직 없으면 5 가 저장할 때 만들지 않는다 | 작업 기록 | 아래 칸만 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeStoredMediaMetadata` |
| `media.title` | 영상 제목 | 작업 기록 | 글. 240자. 순간 제목과 다른 칸 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `['title', 240]` |
| `media.channel` | 영상 채널 | 작업 기록 | 글. 160자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `['channel', 160]` |
| `media.source` | 정보를 받은 곳 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `['source', 2048]` |
| `media.thumbnail` | 작은 그림 주소 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 응답에서 거른다 | `public/v41/domain.mjs` `'thumbnail'` |
| `media.thumbnailUrl` | 작은 그림의 다른 주소 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 응답에서 거른다 | `public/v41/domain.mjs` `'thumbnailUrl'` |
| `media.poster` | 포스터 주소 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 응답에서 거른다 | `public/v41/domain.mjs` `'poster'` |
| `media.image` | 그림 주소 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 응답에서 거른다 | `public/v41/domain.mjs` `'image', 'authorName'` |
| `media.authorName` | 올린 사람 표시 | 작업 기록 | 글. 2048자 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 응답에서 거른다 | `public/v41/domain.mjs` `'authorName'` |
| `media.vertical` | 영상이 세로인지 | 작업 기록 | 참 또는 거짓 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeVerticalMedia` |
| `media.width` | 영상 가로 | 작업 기록 | 0 이상 100000 이하 수 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `['width', 'height']` |
| `media.height` | 영상 세로 | 작업 기록 | 0 이상 100000 이하 수 | 읽고 고침 / 같은 영상이면 유지 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `'height'` |
| `moment.importedFrom` | 어디서 가져왔는지 | 작업 기록 | bookmark, backup, playlist | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `importedFrom` |
| `moment.scoutDraft` | 초안에서 무엇을 고쳤는지 | 작업 기록 | 고친 칸 이름과 상태. 글 본문은 넣지 않는다 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `normalizeScoutDraftRecord` |
| `scout.editedFields` | 초안에서 고친 칸 | 작업 기록 | title, tags, emotion, tree 중에서 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `editedFields` |
| `scout.draftStatus` | 초안 상태 | 작업 기록 | ok, partial, unavailable, timeout, cancelled | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `draftStatus` |
| `moment.x` | 4.1 보드에서 카드의 가로 | 작업 기록 | -10000 에서 10000. 정수로 반올림 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `finite(m.x` |
| `moment.y` | 4.1 보드에서 카드의 세로 | 작업 기록 | -10000 에서 10000. 정수로 반올림 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `finite(m.y` |
| `moment.rot` | 4.1 보드 카드의 기울기 | 작업 기록 | -360 에서 360 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `m.rot` |
| `moment.pinStyle` | 4.1 보드 핀 모양 | 작업 기록 | 영문 숫자. 1자에서 24자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `pinStyle` |
| `moment.cardStyle` | 4.1 보드 카드 모양 | 작업 기록 | 영문 숫자. 1자에서 24자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `cardStyle` |
| `moment.color` | 4.1 보드 카드 색 | 작업 기록 | 영문 숫자. 1자에서 24자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `m.color` |
| `moment.keywords` | 4.1 보드 꼬리표 | 작업 기록 | 24자 안 글. 20개 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `keywords` |
| `moment.dismissedTagSuggestions` | 거절한 꼬리표 제안 | 작업 기록 | 24자 안 글. 100개 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `dismissedTagSuggestions` |
| `moment.copiedFrom` | 복사해 온 원래 순간 | 작업 기록 | 순간 번호. 자기 자신은 안 된다 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `copiedFrom` |
| `moment.visitSource` | 공유에서 이 순간을 봤는지 | 작업 기록 | 공유 번호와 순간 번호 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `source.shareId` |
| `visit.shareId` | 다녀간 공유 번호 | 작업 기록 | 20자에서 64자 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `shareId` |
| `visit.momentId` | 다녀간 순간 번호 | 작업 기록 | 순간 번호 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `source.momentId` |
| `visit.label` | 다녀간 표시 문장 | 작업 기록 | 저장할 때 한 문장으로 고정 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `한 팬의 러브트리` |
| `visit.handle` | 다녀간 트리의 손잡이 | 작업 기록 | 3자에서 20자. 비면 빈 값 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `provenance.handle` |
| `visit.title` | 다녀간 트리의 제목 | 작업 기록 | 글. 100자 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `provenance.title` |
| `moment.memoryNotes` | 나중에 다시 적은 마음 | 작업 기록 | 배열. 최근 100개 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `normalizeMemoryNotes` |
| `memory.date` | 다시 적은 날 | 작업 기록 | 년-월-일 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `item?.date` |
| `memory.text` | 다시 적은 글 | 작업 기록 | 글. 500자 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `item?.text` |
| `moment.visibility` | 이 순간만 비공개인지 | 작업 기록 | private 일 때만 칸을 둔다 | 읽고 고침 / 읽음 / 같음 | 공개 읽기에서 가린다 | `public/v41/domain.mjs` `visibility === 'private'` |
| `moment.public` | 이 순간을 닫아 두는지 | 작업 기록 | false 일 때만 칸을 둔다 | 읽고 고침 / 읽음 / 같음 | 공개 읽기에서 가린다 | `public/v41/domain.mjs` `m.public === false` |
| `moment.private` | 비공개 표시 | 작업 기록 | true 일 때만 칸을 둔다 | 읽고 고침 / 읽음 / 같음 | 공개 읽기에서 가린다 | `public/v41/domain.mjs` `m.private === true` |
| `path.id` | 길 번호 | 작업 기록 | 영문 숫자와 밑줄, 붙임표. 1자에서 80자 | 읽고 고침 / 읽음 / 같음 | 길을 열었으면 보임 | `public/v41/domain.mjs` `길 식별자` |
| `path.title` | 길 제목 | 작업 기록 | 글. 100자 | 읽고 고침 / 읽음 / 같음 | 길을 열었으면 보임 | `public/v41/domain.mjs` `길 제목` |
| `path.reflection` | 길 감상 | 작업 기록 | 글. 500자 | 읽고 고침 / 읽음 / 같음 | 길을 열었으면 보임 | `public/v41/domain.mjs` `길 감상` |
| `path.emotion` | 길에 붙인 느낌 | 작업 기록 | 기본 느낌 또는 12자 안. 비면 칸을 두지 않는다. 순간의 느낌과 다른 칸 | 읽고 고침 / 읽음 / 같음 | 길을 열었으면 보임 | `public/v41/domain.mjs` `길 감정` |
| `path.momentIds` | 길에 올린 순간 차례 | 작업 기록 | 같은 트리의 순간 번호. 중복 없음 | 읽고 고침 / 읽음 / 같음 | 길을 열었으면 보임 | `public/v41/domain.mjs` `momentIds` |
| `path.createdAt` | 길을 만든 시각 | 작업 기록 | 시각 글 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `value.createdAt` |
| `path.updatedAt` | 길을 고친 시각 | 작업 기록 | 시각 글 | 읽고 고침 / 읽음 / 같음 | 주인만 | `public/v41/domain.mjs` `value.updatedAt` |
| `path.public` | 길을 열었는지 | 작업 기록 | 참 또는 거짓 | 읽고 고침 / 읽음 / 같음 | 참이면 길이 보인다 | `public/v41/domain.mjs` `value.public` |
| `map.views` | 지도 보기 묶음 | 작업 기록 | network 와 tag | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `value.views` |
| `map.network` | 연결 지도 | 작업 기록 | 순간 자리와 모둠 자리 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `'network', 'tag'` |
| `map.tag` | 꼬리표 지도 | 작업 기록 | 순간 자리와 모둠 자리 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `'network', 'tag'` |
| `map.points` | 지도 위 순간 자리 | 작업 기록 | 순간 번호마다 비율 두 수. -1 에서 2 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `entry.points` |
| `map.hubs` | 지도 위 모둠 자리 | 작업 기록 | 모둠 번호마다 비율 두 수 | 읽고 고침 / 읽음 / 같음 | 공개 트리에서 보임 | `public/v41/domain.mjs` `entry.hubs` |
| `extras.treeId` | 이 줄의 트리 번호 | tree-extras | 트리 번호 | 없음 / 읽음 / 같음 | 주인만 | `server/v5-tree-extras-service.js` `treeId: row.treeId` |
| `extras.skin` | 트리 모양 | tree-extras | 정해 둔 모양 이름 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `V5_TREE_SKINS` |
| `extras.genre` | 트리 배경 갈래 | tree-extras | night, romance, thriller, comedy, fantasy, music 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `V5_TREE_GENRES` |
| `extras.memoOpen` | 메모를 남에게 여는지 | tree-extras | 참 또는 거짓 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 이 값이 보여 주는 범위를 정한다 | `server/v5-tree-extras-service.js` `memoOpen` |
| `extras.memoTake` | 연 메모를 담아가게 두는지 | tree-extras | 참 또는 거짓. 메모를 열었을 때만 참으로 남는다 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `memoTake` |
| `extras.anniversaryDate` | 기념일 | tree-extras | 년-월-일. 1900-01-01 에서 2100-12-31. 빈 값 가능 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `anniversaryDate` |
| `extras.stayMomentKey` | 머무는 순간 | tree-extras | 그 트리의 순간 번호 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 주인만. 공개 읽기에서는 빼 준다 | `server/v5-tree-extras-service.js` `stayMomentKey` |
| `extras.kind` | 트리 종류 | tree-extras | basic, play, mix | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `V5_TREE_KINDS` |
| `extras.play` | 트리에 붙인 놀이 | tree-extras | 이름 있는 객체. 글자 수 20000 안. 없으면 없음 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `cleanPlay` |
| `play.name` | 놀이 이름 | tree-extras | 글. 1자에서 40자 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `tidyLine(value.name, 40)` |
| `play.genre` | 놀이 갈래 | tree-extras | 트리 갈래와 같은 목록 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `value.genre` |
| `extras.looks` | 보는 방식 묶음 | tree-extras | 객체. 120000자 안 | 없음 / 읽고 고침 / 같음 | 메모를 닫으면 메모성 칸을 빼 준다 | `server/v5-tree-extras-service.js` `cleanLooks` |
| `prefs.playlists` | 내 재생목록 | 계정 설정(`state.prefs`) | 목록 20개, 목록마다 순간 200개, 이름 40자, 모두 12KB 안. 순간은 번호만 가리킨다 | 그대로 둠 / 없음 / 읽고 고침 | 주인만. 공개 화면으로 나가는 설정에 없다 | `public/v51/playlist-model.mjs` `prefs.playlists` |
| `looks.seeOrder` | 보는 순서 | tree-extras | put, day, feel 중 하나. 저장된 차례는 바꾸지 않는다 | 없음 / 없음 / 읽고 고침 | 공개 트리에서 보임 | `public/v51/order.js` `seeOrder` |
| `looks.shown` | 가지가 있을 때 보여 주는 차례 | tree-extras | 순간 번호 배열 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/server-api.js` `looks.shown` |
| `looks.shownFrom` | 그 차례를 적을 때의 기록 차례 | tree-extras | 순간 번호 배열. 지금 차례와 다르면 옛 차례를 따르지 않는다 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/server-api.js` `looks.shownFrom` |
| `looks.fold` | 접어 둔 순간 | tree-extras | 순간 번호에서 표시로 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `delete out.fold` |
| `looks.pins` | 보기에서 꽂아 둔 핀 | tree-extras | 순간 번호에서 핀 번호로 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `delete out.pins` |
| `looks.whys` | 보기에서 적은 까닭 | tree-extras | 글 배열 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `delete out.whys` |
| `looks.board` | 5 와 5.1 의 보드 묶음 | tree-extras | 아래 칸 | 없음 / 읽고 고침 / 같음 | 글과 실 까닭은 메모를 연 트리만 | `public/v5/limone/views/board.js` `tree.board` |
| `board.spots` | 보드에서 카드 자리 | tree-extras | 순간 번호마다 가로, 세로, 겹침 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.spots` |
| `board.words` | 보드에 붙인 글 | tree-extras | 글 객체 배열 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `save.words` |
| `word.text` | 보드 글의 내용 | tree-extras | 글 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `w.text` |
| `word.x` | 보드 글의 가로 | tree-extras | 수 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `w.x` |
| `word.y` | 보드 글의 세로 | tree-extras | 수 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `w.y` |
| `word.z` | 보드 글의 겹침 | tree-extras | 수 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `w.z` |
| `word.k` | 보드 글이 메모지인지 | tree-extras | 수. 0 이면 글, 그 외는 메모지 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `w.k` |
| `board.pins` | 보드 핀 | tree-extras | 순간 번호에서 핀 번호로 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.pins` |
| `board.kinds` | 보드 카드 종류 | tree-extras | 순간 번호에서 종류 번호로 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.kinds` |
| `board.ties` | 보드에서 이은 실 | tree-extras | 두 순간과 까닭 | 없음 / 읽고 고침 / 같음 | 까닭은 메모를 연 트리만 | `public/v5/limone/views/board.js` `save.ties` |
| `tie.a` | 실의 시작 순간 | tree-extras | 순간 번호 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `t.a` |
| `tie.b` | 실의 끝 순간 | tree-extras | 순간 번호 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `t.b` |
| `tie.why` | 실을 이은 까닭 | tree-extras | 글 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `public/v5/limone/views/board.js` `t.why` |
| `board.cut` | 자동으로 잇지 않은 쌍 | tree-extras | `시작>끝` 글 배열 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.cut` |
| `board.paper` | 보드 바탕 | tree-extras | 수. 5 는 0 에서 5 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.paper` |
| `board.tone` | 5.1 보드 바탕 | tree-extras | 수. 6 이상은 5.1 만의 바탕. 5 가 바탕을 고르면 0 이 된다 | 없음 / 읽음 / 읽고 고침 | 공개 트리에서 보임 | `public/v51/limone/views/board.js` `had.tone` |
| `board.yarn` | 실의 색과 굵기 | tree-extras | 수이거나 색, 굵기, 점선의 묶음 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.yarn` |
| `yarn.c` | 실 색 | tree-extras | 수 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `public/v5/limone/views/board.js` `save.yarn.c` |
| `yarn.w` | 실 굵기 | tree-extras | 수 | 없음 / 읽음 / 읽고 고침 | 공개 트리에서 보임 | `public/v51/limone/views/board.js` `save.yarn.w` |
| `yarn.dash` | 실을 점선으로 둘지 | tree-extras | 참 또는 거짓 | 없음 / 읽음 / 읽고 고침 | 공개 트리에서 보임 | `public/v51/limone/views/board.js` `save.yarn.dash` |
| `board.lines` | 보드 줄 무늬 | tree-extras | 수 | 없음 / 읽음 / 읽고 고침 | 공개 트리에서 보임 | `public/v51/limone/views/board.js` `save.lines` |
| `extras.loose` | 카드에서 떼어 둔 메모 | tree-extras | 배열. 200개 안. 공개 읽기에서는 빼 준다 | 없음 / 읽고 고침 / 같음 | 주인만 | `server/v5-tree-extras-service.js` `cleanLoose` |
| `loose.memoKey` | 떼어 둔 메모 번호 | tree-extras | 1자에서 80자 | 없음 / 읽고 고침 / 같음 | 주인만 | `server/v5-tree-extras-service.js` `memoKey` |
| `loose.text` | 떼어 둔 메모 글 | tree-extras | 글. 2000자 | 없음 / 읽고 고침 / 같음 | 주인만 | `server/v5-tree-extras-service.js` `raw.text` |
| `loose.from` | 메모를 떼어 낸 순간 | tree-extras | 순간 번호 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 주인만 | `server/v5-tree-extras-service.js` `raw.from` |
| `extras.moments` | 순간별 5 값 | tree-extras | 순간 번호에서 아래 칸으로. 5 저장 때 그 트리에 없는 번호는 빠진다. 작업 기록이 다른 트리로 옮기면 그 순간의 값은 받는 트리로 간다. 원래 트리가 메모를 열지 않았고 받는 트리가 열었으면 메모와 줄 시각은 빼고, 메모는 원래 트리의 떼어 둔 메모에 순간 번호와 함께 남긴다 | 없음 / 읽고 고침 / 같음 | 아래 칸을 따른다 | `server/v5-tree-extras-service.js` `MOMENT_KEYS` |
| `moment.start` | 소수 구간 시작 | tree-extras | 0 이상 수. 소수 둘째 자리. 끝은 360000 안 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'start', 'hit', 'end'` |
| `moment.hit` | 멈추는 지점 | tree-extras | 시작과 끝 사이. 작업 기록에는 없다 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'start', 'hit', 'end'` |
| `moment.end` | 소수 구간 끝 | tree-extras | 시작보다 큼. 통째이면 0 일 수 있다 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'start', 'hit', 'end'` |
| `moment.whole` | 구간 없이 통째로인지 | tree-extras | 참 또는 거짓 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'whole', 'out', 'vertical'` |
| `moment.out` | 안에서 재생하지 못하는 영상인지 | tree-extras | 참 또는 거짓 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'whole', 'out', 'vertical'` |
| `moment.memo` | 순간 메모. 한마디와 다른 글 | tree-extras | 글. 2000자 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `'memo'` |
| `moment.ticks` | 메모 줄마다의 시각 | tree-extras | 60개 안 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `cleanTicks` |
| `tick.line` | 시각이 가리키는 줄 | tree-extras | 0 이상의 정수. 메모 줄 수 안 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `raw.line` |
| `tick.t` | 그 줄의 영상 시각 | tree-extras | 0 에서 360000. 소수 한 자리 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `raw.t` |
| `tick.who` | 그 시각을 단 사람 | tree-extras | 글. 24자. 그 순간을 고칠 때도 남긴다 | 없음 / 읽고 고침 / 같음 | 메모를 연 트리만 | `server/v5-tree-extras-service.js` `raw.who` |
| `moment.shape` | 순간 표식 | tree-extras | 하트, 별, 물방울, 멋짐, 귀여움 또는 빈 값 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `V5_MOMENT_SHAPES` |
| `moment.vertical` | 5 에서 정한 세로 여부 | tree-extras | 참 또는 거짓. 있으면 영상 정보의 세로보다 우선 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `'whole', 'out', 'vertical'` |
| `moment.people` | 함께한 사람 | tree-extras | 글 6개. 각 24자 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `people` |
| `moment.year` | 그 순간의 해 | tree-extras | 1900 에서 2100 정수 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `raw.year` |
| `moment.at` | 담은 시각 | tree-extras | 밀리초 정수. 1500000000000 보다 크고 4102444800000 이하 | 없음 / 읽고 고침 / 같음 | 공개 트리에서 보임 | `server/v5-tree-extras-service.js` `raw.at` |
| `moment.put` | 더 담은 때 | tree-extras | 밀리초 정수. 1500000000000 보다 크고 4102444800000 이하. 지금보다 120초를 넘는 미래는 거절한다. 요청에 put 이 없고 저장된 값도 없으면 그 순간 값을 처음 만들 때 작업 기록의 createdAt 을 쓴다. createdAt 이 없거나 허용 범위 밖이면 칸을 두지 않고 지금 시각으로 채우지 않는다. 이미 있는 순간 값은 그대로 둔다. 말이 안 되는 값, 빈 값, 글은 거절하고 그 칸을 비우지 않는다 | 없음 / 읽고 고침 / 같음 | 주인만. 다른 사람이 열면 메모를 열었어도 빼 준다 | `server/v5-tree-extras-service.js` `put` |
| `story.bookId` | 이야기책 주소 | story-books | sb. 뒤에 43자. 짐작할 수 없는 임의 값 | 없음 / 읽음 / 같음 | 링크를 아는 사람. 회원 번호와 이메일은 없다 | `server/v5-story-book-service.js` `bookId` |
| `story.title` | 보낸 때의 책 제목 | story-books | 글. 100자. 보내는 사람이 엮은 제목을 함께 보내면 그 제목(트리 제목과 같은 검사), 아니면 트리 제목. 보낸 뒤에 트리를 고쳐도 바뀌지 않는다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `title` |
| `story.who` | 누구의 이야기인지 | story-books | 글. 24자. 보내는 사람이 함께 보낸 책에만 있다. 받은 책이 자주 쓴 말을 고를 때 이 이름으로 시작하는 낱말을 뺀다 | 없음 / 읽음 / 같음 | 링크를 아는 사람. 신고된 책은 운영자도 제목 · 순간과 함께 본다 | `server/v5-story-book-service.js` `book.who`, `server/community-service.js` `attachStoryReports` |
| `story.sentAt` | 보낸 때 | story-books | 시각 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `sentAt` |
| `story.cover` | 표지로 고른 순간 | story-books | 책에 담긴 영상 순간의 번호. 표지(art)에 사진이 있으면 그 첫 순간. 고르지 않은 책과 전에 보낸 책에는 없다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `book.cover` |
| `story.art` | 표지 모양과 사진 | story-books | 모양 번호 0 에서 3, 사진으로 고른 순간 번호 3개까지(책에 담긴 영상 순간만). 그림은 두지 않고 받는 기기가 다시 그린다. 보내는 사람이 함께 보낸 책에만 있다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `book.art` |
| `story.moments` | 보낸 때의 순간 목록 | story-books | 200개 안. 고른 차례대로, 고르지 않으면 트리 차례. 여러 트리(서른까지)의 순간을 한 권에 담으면 책 안 번호를 m1, m2 로 새로 매긴다. 재생하지 못한다고 표시한 순간은 뺀다. 유튜브 구간과 링크. 그림·영상 파일은 없다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `moments` |
| `story.moment.videoId` | 유튜브 영상 번호 | story-books | 번호만. 파일은 없다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `videoId` |
| `story.moment.start` | 구간 시작 | story-books | 초. 0 이상 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `start` |
| `story.moment.end` | 구간 끝 | story-books | 초. 시작보다 작으면 시작과 같게 둔다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `end` |
| `story.moment.links` | 함께 보낸 링크 | story-books | http 주소. 그림·영상 파일 주소와 data 주소는 빼 둔다 | 없음 / 읽음 / 같음 | 링크를 아는 사람 | `server/v5-story-book-service.js` `links` |
| `story.moment.note` | 고른 한마디 | story-books | 글. 500 UTF-16. 작업 기록의 note. 고른 순간 가운데 메모가 없는 순간만. 메모가 있는 순간은 메모만 싣는다. 메모와 같은 글이면 한마디 한 칸에만 남긴다 | 없음 / 읽음 / 같음 | 고른 것만 책에 남는다 | `server/v5-story-book-service.js` `note` |
| `story.moment.memo` | 고른 메모 | story-books | 글. 2000자. 보내는 사람이 고른 순간만. 메모를 실은 순간에는 한마디를 싣지 않는다. 한마디와 같은 글이면 두지 않는다(한마디 칸에 남는다) | 없음 / 읽음 / 같음 | 고른 것만 책에 남는다 | `server/v5-story-book-service.js` `memo` |
| `story.moment.shape` | 순간의 느낌 | story-books | 하트, 별, 물방울, 멋짐, 귀여움 가운데 하나. (트리 번호, 순간 번호) 짝으로 만든 책에만 둔다(트리 번호 하나로 보내는 전의 요청의 책에는 없다). 보낸 사람의 트리 전용 값에서 읽는다(요청으로는 받지 않는다). 없으면 칸을 두지 않는다 | 없음 / 읽음 / 같음 | 링크를 아는 사람. 메모를 고르지 않아도 들어간다 | `server/v5-story-book-service.js` `item.shape` |
| `story.moment.vertical` | 세로 영상 | story-books | 참일 때만 둔다. (트리 번호, 순간 번호) 짝으로 만든 책에만 둔다. 틱톡은 늘 참, 그 밖에는 5 에서 정한 값이 먼저이고 없으면 영상 정보의 세로와 쇼츠 주소. 요청으로는 받지 않는다 | 없음 / 읽음 / 같음 | 링크를 아는 사람. 메모를 고르지 않아도 들어간다 | `server/v5-story-book-service.js` `item.vertical` |
| `story.moment.at` | 담은 날 | story-books | 밀리초 정수. (트리 번호, 순간 번호) 짝으로 만든 책에만 둔다. 보낸 사람의 트리 전용 값(담은 시각)을 그대로. 적어 둔 것이 없으면 칸을 두지 않고 지어내지 않는다. 요청으로는 받지 않는다 | 없음 / 읽음 / 같음 | 링크를 아는 사람. 메모를 고르지 않아도 들어간다 | `server/v5-story-book-service.js` `item.at` |
| `story.operatorHidden` | 운영자가 내린 책 | story-books | 참 또는 거짓. 참이면 링크는 누구에게도 열리지 않는다 | 없음 / 읽음 / 같음 | 보낸 사람의 목록만 | `server/v5-story-book-service.js` `operatorHidden` |
| `story.treeId` | 어느 트리에서 보냈는지 | story-books | 트리 번호. 여러 트리의 순간을 담은 책은 첫 순간의 트리. 책 본문에는 넣지 않는다 | 없음 / 읽음 / 같음 | 보낸 사람의 목록만 | `server/v5-story-book-service.js` `treeId` |
| `moment.liked` | 이 기기에서 누른 내 마음 | 기기 | 참 또는 없음. 서버로 보내지 않는다. 다른 칸을 고칠 때 끄지 않는다 | 없음 / 읽고 고침 / 같음 | 기기만 | `public/v5/server-api.js` `liked:!!e.liked` |
| `tree.open` | 이 기기가 기억하는 공개 | 기기 | 참 또는 거짓. 기준은 공개 상태 | 없음 / 읽고 고침 / 같음 | 기기만 | `public/v5/server-api.js` `open:on` |

번호로만 된 묶음은 칸 이름이 아니다. 지도의 점, 모둠, 보드의 자리와 핀과 종류, 접기, 그리고 tree-extras 의 순간 묶음이 그렇다. 작업 기록의 순간 목록은 배열이라 그 안의 칸 이름을 검사한다.

이 표에 없는 것.

- 축하로 공유한 상태(lovetree_v5_share_state)는 트리 기록이 아니다. form, n, days, template, skin, play, bare, playData, at, room, looks 는 그 공유의 사본이다. 트리 값을 이 사본으로 덮지 않는다.
- 기기의 저장 차례(rev), 아직 보내지 못한 묶음(unsent), 고른 캐릭터, 가져오기 완료 표시는 기록이 아니다.
- 기기의 stay 는 stayMomentKey 와 같은 값의 별명이다.
- 5.1 보드의 느낌 거르기는 보는 동안에만 있고 저장하지 않는다. 저장되는 느낌은 순간의 emotion 이다.
- 계정 설정(prefs)과 휴지통은 트리 칸이 아니다. 트리만 고칠 때 설정을 바꾸지 않는다.

## 두 곳에 있는 칸

이번엔 합치거나 옮기지 않는다. 어느 쪽을 기준으로 볼지만 적는다.

보드 자리. 4.1 은 순간의 x, y, rot, pinStyle, cardStyle, color, keywords 에 둔다. 5 와 5.1 은 looks.board 의 spots, words, pins, kinds, ties, cut, paper, tone, yarn, lines 에 둔다. 화면이 다르므로 각 저장이 그 화면의 기준이다. 한 화면의 자리를 다른 화면 위에 덮어 쓰지 않는다. 5 가 바탕(paper)을 고르면 5.1 바탕(tone)을 0 으로 비운다. 자리만 옮길 때는 tone, lines, 실의 묶음을 그대로 둔다. 지도의 mapLayout 은 비율 자리라 보드와 다른 칸이다.

한마디와 메모. 다른 글이다. 한마디의 기준은 작업 기록 500자(UTF-16)다. 5 도 500자까지 받지만 셈이 코드 포인트라, 이모지가 있으면 UTF-16 으로 500 을 넘어 4.1 저장이 거절될 수 있다. 그래서 함께 남는 길이는 500 UTF-16 이다. 메모의 기준은 tree-extras 2000자다. 4.1 에는 메모를 적는 길이 없다. 한마디를 메모로, 메모를 한마디로 복사하지 않는다.

순서. 구조의 기준은 parentId 와 순간 배열의 차례다. looks.shown 과 looks.shownFrom 은 가지가 있는 트리에서 보여 주는 차례다. shownFrom 이 지금 작업 기록의 걸음과 다르면 그 shown 은 따르지 않는다. shown 으로 parentId 를 다시 쓰지 않는다. 가지가 없는 한 줄은 5 에서 차례를 바꾸면 이전 순간도 그 줄에 맞춘다.

구간. 소수 시작, 멈춤, 끝이 작업 기록의 정수와 아직 맞으면 tree-extras 가 기준이다. 맞다는 것은 시작의 내림이 정수 시작과 같고, 끝의 올림이 정수 끝과 맞는 것이다. 그때 소수를 정수로 덮지 않는다. 4.1 이 정수를 바꾸면 그 다음 5 저장부터는 정수를 따른다. 멈춤 지점은 tree-extras 에만 있다.

순간을 다른 트리로 옮기기. 작업 기록을 저장할 때 같은 순간 번호가 한 트리에서 빠지고 다른 한 트리에 생기며 만든 시각이 같으면, 그 순간의 값만 같은 저장 안에서 받는 트리로 옮긴다. 받는 트리에 그 번호가 이미 있으면 덮지 않고 원래 트리의 값만 뺀다. 만든 시각이 다르면 삭제하고 같은 번호로 다시 만든 것으로 보아 옮기지 않는다. 원래 트리가 메모를 열지 않았고 받는 트리가 메모를 열었으면 메모와 줄 시각은 받는 트리로 가지 않고, 메모는 원래 트리의 떼어 둔 메모에 순간 번호와 함께 남긴다. 떼어 둔 메모가 200개이거나 글이 2000자를 넘으면 그 메모는 원래 순간 값에 그대로 남는다. 원래 트리가 이 저장에서 사라지고, 떼어 둔 메모가 200개이거나 글이 2000자를 넘어 남길 곳이 없으면 그 저장은 거절된다. 두 트리가 모두 메모를 열었거나 받는 트리가 메모를 열지 않았으면 메모도 함께 옮긴다. 트리 공개 여부는 보지 않는다. looks 의 순간 번호, stayMomentKey, 이미 있던 loose.from 은 원래 트리에 둔다. 순간만 삭제하면 값은 줄에 남고, 되돌리면 다시 보인다.

제목. 사람이 적은 제목의 기준은 moment.title 80자다. 영상 제목의 기준은 media.title 240자다. 5 의 videoTitle 은 그중 64자만 보여 주는 값이고 서버에 세 번째로 저장하지 않는다. 트리 이름의 기준은 tree.title 100자다. 5 의 화면 이름 64자가 더 긴 이름을 덮어 쓰지 않는다.

공개. 기준은 서버의 트리 공개 상태다. 기기의 open 은 그 값의 사본이다. 순간의 visibility, public, private 는 순간마다의 표시로 작업 기록에 남긴다. 트리 공개를 작업 기록 안에 넣지 않는다.

세로. 5 에서 참 또는 거짓으로 적어 둔 moment.vertical 이 있으면 그것이 우선이다. 없으면 영상 정보의 vertical 또는 쇼츠 주소를 본다. 두 칸을 하나로 지우지 않는다.

머무는 순간. 기준은 stayMomentKey 다. 기기의 stay 는 그 별명이다.

## 내보내기

백업 파일 이름은 lovetree-draft.json 이다. 4.1 의 백업과 5.1 의 기록 내보내기는 같은 함수로 같은 파일을 만든다. 작업 기록(version, trees, prefs, 있으면 trash)은 그대로 두고, 루트 옆에 선택 묶음 v5 를 더한다. 묶음은 트리 번호에서 그 트리의 tree-extras 로 간다. 더 담은 때(moment.put)는 주인 묶음에 담는다. 다른 사람이 여는 응답에는 넣지 않는다. 내 기록만 담는다. 이메일, 토큰, 회원 번호, 다른 사람의 글은 넣지 않는다. 떼어 둔 메모와 비공개 메모는 내 것이므로 담는다. 파일을 받기 전에 비공개 메모가 들어 있으면 알린다. 최근 삭제에 있는 트리와 순간의 값은 묶음에 담지 않는다. 일부 트리의 값을 읽지 못하면 그 트리는 묶음에서 빠지고, 몇 개를 못 담았는지 알린다. 값이 없는 트리는 실패가 아니다.

작업 기록의 version 은 1 만 받는다. 다른 값이면 가져오기가 거절된다. 모르는 루트 키는 가져올 때 버려지고 version, trees, prefs, 그리고 있으면 trash 만 남는다. 옛 파일에는 이 묶음이 없어도 4.1 가져오기가 그대로 된다.

묶음이 있으면 4.1 가져오기가 작업 기록을 저장한 뒤에 넣는다. 지금 있는 /api/v5/tree-extras/import 를 쓴다. 서버에 그 트리 값이 이미 있으면 덮지 않는다. 합치며 가져오기로 트리 번호와 순간 번호가 새로 생기면, 묶음 안의 순간 번호, stayMomentKey, looks 의 번호(spots, pins, kinds, fold, shown, shownFrom, cut, ties), loose.from 을 같은 대응으로 바꾼다. 작업 기록의 정수는 그대로 둔다. memoOpen 은 옮기지 않는다. 가져온 트리는 메모 공개가 꺼진 채로 들어온다. 메모 2000자, looks 120000자 한도도 그대로다. 새 표는 만들지 않는다. 같은 파일을 다시 넣으면 이미 들어간 트리와 값은 다시 들어가지 않는다. 중간에 끊기면 어디까지 들어갔는지 알린다.

기기의 내 마음, 기기의 공개 사본, 축하 공유 상태, 5.1 테마, 레몬 친구는 이 백업에 넣지 않는다.

이야기책(보낸 때의 사본)은 트리 백업에 넣지 않는다. 보낸 뒤 트리를 고쳐도 책은 바뀌지 않고, 백업으로 책을 다시 만들지 않는다. 다른 사람이 여는 응답에는 회원 번호와 이메일을 넣지 않는다.
