# 러브트리 5.1 서버 기능: 화면에서 부를 주소와 모양

5.1 화면이 새로 이을 길만 적습니다(#3376). 화면 파일은 아직 이 길을 부르지 않습니다.

## 함께 지키는 것
- 쓰기(PUT · POST · DELETE)는 로그인한 회원만 됩니다. 아니면 401 입니다. 보내는 값은 JSON 입니다.
- 약속하지 않은 칸을 함께 보내면 400 으로 거절합니다.
- 오류의 모양은 `{ "error": { "code": "...", "message": "..." } }` 입니다. 429 에는 `retry-after` 머리말이 있습니다.
- **표가 아직 없는 때**: 읽기는 `"on": false` 와 빈 목록, 쓰기는 503 입니다. 화면은 `on` 이 `false` 이면 그 기능의 단추를 보이지 않으면 됩니다.
- 기록을 한 번도 저장하지 않은 회원이 쓰면 409 `workspace_required` 입니다. 화면이 기록 저장(`/api/workspace`)을 한 번 마친 뒤 다시 보내면 됩니다.
- 쓰기 제한 중인 회원에게는 403 `member_write_restricted` 입니다. 삭제, 공감 거두기, 신고는 제한 중에도 됩니다.
- 볼 수 없는 글(차단, 정지, 탈퇴 대기, 가려진 글, 없는 글)은 모두 같은 404 입니다. 까닭을 말하지 않습니다.
- 서버가 주는 글은 HTML 이 아닙니다. 화면은 글자로만 넣어야 합니다.

## 공연 속마음
[모두에게 보이기]를 켠 것만 보냅니다. **[나만 보기] 속마음은 보내지 않습니다.** [모두에게 보이기]를 끄면 삭제(DELETE)를 부릅니다.

공연 이름표 `show` 는 `노래|방송|날짜` 이고 200자까지입니다. 주소에 넣을 때는 인코딩합니다.

| 하는 일 | 부르는 길 | 보내는 것 | 받는 것 |
| --- | --- | --- | --- |
| 한 공연의 속마음 읽기 | `GET /api/v5/show-says?show=…` | 없음 | `{ on, mine, says }` |
| 내 속마음 보이기 · 고치기 | `PUT /api/v5/show-says` | `{ show, text, feel }` | `{ mine }` |
| 내 속마음 삭제 | `DELETE /api/v5/show-says?show=…` | 없음 | `{ removed }` |
| 공감 켜기 · 거두기 | `PUT /api/v5/show-says/<번호>/heart` | `{ on }` | `{ id, on, hearts }` |
| 신고 | `POST /api/v5/show-says/<번호>/reports` | `{ why, detail }` | `{ id, status, createdAt }` (201) |

```json
{
  "on": true,
  "mine": { "id": "sy.…", "text": "내 글", "feel": "설렘", "at": "2026-12-28T00:00:00.000Z", "hearts": 2 },
  "says": [
    { "id": "sy.…", "from": "member", "handle": "별명", "characterId": "wave", "text": "글", "feel": "", "at": "2026-12-28T00:00:00.000Z", "hearts": 1, "hearted": false }
  ]
}
```

- 공연 하나에 회원마다 한 줄입니다. 다시 보내면 고쳐집니다. `text` 는 1~300자, `feel` 은 `설렘 · 웃음 · 뭉클 · 멋짐 · 귀여움` 또는 빈 글입니다.
- `says` 는 새 글부터 300개까지이고 내 글은 들어 있지 않습니다. 내 글은 `mine` 입니다.
- **회원과 캐릭터를 나눕니다.** 서버가 주는 것은 모두 회원의 글이고 `from` 이 `member` 입니다. 캐릭터의 속마음은 화면 파일에만 있으므로, 화면은 둘을 다르게 보여야 합니다. `aiTester` 가 `true` 이면 명예회원 표시를 붙입니다.
- 로그인하지 않으면 `says` 는 빈 목록입니다.
- `mine.hidden` 이 `true` 이면 운영에서 가린 글입니다. 고칠 수 없고(409 `say_hidden`) 삭제는 됩니다.
- 신고 까닭 `why`: `rude · adult · private · spam · copy · etc`. `detail` 은 없어도 되고 400자까지입니다. 신고한 글은 신고한 사람에게 더 보이지 않습니다.
- 한도: 읽기 1분 120번, 저장 10초 20번 · 한 시간 120번, 공감과 삭제 10초 20번 · 1분 60번, 신고 1분 6번. 저절로 저장하는 화면은 글이 멈춘 뒤 한 번만 보내 주세요.

## 다음 공연 투표 · 단짝 · 추천 트리 즐겨찾기
| 하는 일 | 부르는 길 | 보내는 것 | 받는 것 |
| --- | --- | --- | --- |
| 표 읽기 | `GET /api/v5/next-votes?what=이름,이름…` | 없음 | `{ on, votes, mine }` |
| 투표 · 거두기 | `PUT /api/v5/next-votes` | `{ what, on }` | `{ on, votes, mine }` |
| 단짝 읽기 | `GET /api/v5/pals` | 없음 | `{ on, mine, total, pals }` |
| 단짝 고르기 · 거두기 | `PUT /api/v5/pals` | `{ pal }` (`null` 이면 거두기) | `{ on, mine, total, pals }` |
| 즐겨찾기 읽기(로그인) | `GET /api/v5/stars` | 없음 | `{ on, stars }` |
| 즐겨찾기 켜기 · 끄기 | `PUT /api/v5/stars` | `{ key, on }` | `{ key, on }` |

- **투표**: 회원마다 세 개까지입니다. 넘으면 409 `too_many_picks` 입니다. `what` 은 띄어 쓰지 않은 24자까지의 이름입니다. 읽을 때 60개까지 묻고, **물은 이름의 수만** 돌려줍니다. 서버는 목록을 모르므로 화면이 후보의 이름을 보냅니다.
- **단짝**: `wave · heart · sleep · laugh · glasses · phones · rewind` 가운데 하나입니다. 고른 사람이 다섯이 되기 전에는 `pals` 가 `null` 입니다. 몇 사람뿐이면 누가 골랐는지 짐작할 수 있어서입니다. 화면은 `total` 만 보이면 됩니다.
- **즐겨찾기**: 화면 파일에 든 추천 트리에만 씁니다. `key` 는 영어와 숫자와 `_` `-` 로 64자까지이고 500개까지입니다. 지금 화면의 열쇠 `s0`, `s1` 은 차례로 붙인 것이라 목록의 차례가 바뀌면 다른 트리를 가리킵니다. **트리마다 바뀌지 않는 이름을 정해 보내 주세요.** 회원의 공개 트리는 있던 길(`/api/community/me/favorites`)을 그대로 씁니다.

## 공연 요청
쓴 회원과 운영자만 봅니다. 다른 회원에게 보이지 않습니다.

| 하는 일 | 부르는 길 | 보내는 것 | 받는 것 |
| --- | --- | --- | --- |
| 내 요청 읽기 | `GET /api/v5/show-asks` | 없음 | `{ on, asks }` |
| 요청 보내기 | `POST /api/v5/show-asks` | `{ kind, what }` | `{ ask }` (201) |
| 내 요청 삭제 | `DELETE /api/v5/show-asks/<번호>` | 없음 | `{ removed }` |
| 운영자: 읽기 | `GET /api/admin/show-asks?state=wait` | 없음 | `{ on, asks }` (별명 `handle` 이 붙음) |
| 운영자: 처리 | `PUT /api/admin/show-asks` | `{ id, state }` | `{ id, state }` |

- `kind`: `open` 은 공연을 열어 달라는 것, `sync` 는 소리가 맞지 않는 자리입니다. `what` 은 2~200자입니다.
- 요청 하나는 `{ id, kind, what, state, at }` 이고 `state` 는 `wait` 또는 `ok` 입니다.
- 같은 요청을 다시 보내면 먼저 보낸 것을 돌려줍니다. 하루 60개, 모두 500개를 넘으면 429 `too_many_asks` 입니다.

## 직캠 추천
회원이 보내고 **운영자가 확인한 것만** 남에게 보입니다.

| 하는 일 | 부르는 길 | 보내는 것 | 받는 것 |
| --- | --- | --- | --- |
| 읽기 | `GET /api/v5/fan-seats?stage=<공연 영상>` | 없음 | `{ on, seats, mine }` |
| 보내기 | `POST /api/v5/fan-seats` | `{ stage, video, title, song, gap, own }` | `{ state, id }` (201) |
| 내 것 삭제 | `DELETE /api/v5/fan-seats/<번호>` | 없음 | `{ removed }` |
| 신고 | `POST /api/v5/fan-seats/<번호>/reports` | `{ why, detail }` | `{ id, status, createdAt }` (201) |
| 운영자: 읽기 | `GET /api/admin/fan-seats?state=wait` | 없음 | `{ on, seats }` |
| 운영자: 확인 | `PUT /api/admin/fan-seats` | `{ id, state }` | `{ id, state }` |

- `stage` 와 `video` 는 유튜브 영상 번호 11자입니다. `title` 은 14자, `song` 은 60자까지입니다. `gap` 은 두 영상의 시간 차이(초), `own` 은 내가 찍은 것인지입니다. `stage` 와 `video` 말고는 없어도 됩니다.
- `stage` 없이 읽으면 모든 공연의 것을 300개까지 줍니다.
- `seats` 의 하나: `{ id, stage, video, title, song, gap, own, at, handle, characterId }`. 로그인하지 않으면 `handle` 과 `characterId` 가 없습니다.
- `mine` 은 내가 보낸 것이고 `state` 가 붙습니다: `wait` 확인 전, `ok` 보임, `no` 보이지 않음. 운영에서 가린 것은 `hidden` 이 `true` 입니다.
- 이미 있는 직캠이면 `{ state, had: true }` 를 줍니다. 번호는 주지 않습니다.
- 확인을 기다리는 것이 20개이거나 모두 300개이면 429 `too_many_seats` 입니다.

## 러비들이 멈춘 초
`GET /api/v5/stops?videos=<영상>:<차이>,<영상>:<차이>…` → `{ "on": true, "spots": [{ "at": 42.5, "n": 3 }] }`

- 공개하고 둘러보기에 소개한 트리의 순간에서 셉니다. 앞뒤 3초를 한 자리로 모아 **많이 멈춘 자리 셋까지** 줍니다. 새 표는 없습니다.
- 같은 공연을 찍은 영상을 60개까지 함께 보냅니다. `차이` 는 그 영상의 초에서 뺄 값입니다. 없으면 0 입니다. `at` 은 뺀 뒤의 초입니다.
- 초와 사람 수만 줍니다. 누구인지, 한마디, 메모는 주지 않습니다. 나만 보기, 숨김, 정지, 차단한 사이의 것은 세지 않습니다.
- 첫눈 놀이의 `/api/taps`(누른 초)와는 다른 자료입니다.
- 한도: 10초 20번, 1분 60번. 공연을 열 때 한 번만 불러 주세요. 같은 물음의 재료는 1분 동안 담아 둡니다.
