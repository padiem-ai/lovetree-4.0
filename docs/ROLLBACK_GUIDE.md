# 되돌리기 안내

문제가 생겼을 때 처음 보는 사람도 그대로 따라 할 수 있게 적은 안내다. 근거는 `deploy/host-com2/lovetree-api/AUTODEPLOY.md`, `server/db/migrations/`, `server/db/rollbacks/`, `public/v41/deploy-recovery.js`, `functions/_lib/proxy.js` 이다. 운영 사이트·서버·DB 에는 접속하지도 바꾸지도 않았다. 운영에서만 확인할 수 있는 항목은 **확인하지 못함** 으로 적었다. 운영 절차의 명령은 이 저장소에서 실행하지 않았고, 이 문서 끝에 실제로 실행한 명령을 따로 적었다. 비밀 값과 접속 문자열은 적지 않는다.

---

## 여는 날 한 쪽 점검표

### 무엇이 보이면 되돌린다

- 첫 화면이 비거나, 오류 글자·빈 기록이 보인다.
- 로그인이 안 되거나, 로그인 뒤 다시 돌아온 자리가 비어 있다.
- 담기·저장이 안 되거나, 저장한 것이 사라졌다.
- 트리 열기·공유 열기·이야기책·알림·신고 가운데 하나가 계속 되지 않는다.
- 공유 링크를 손님이 열었을 때 카드가 비거나 열리지 않는다.
- 서버 배포 뒤 상태가 `rolled_back` 이거나 `needs_manual_migration` 에서 멈춰 있다.
- 새 화면인데 서버는 앞 판이거나, 그 반대여서 한 기능만 갑자기 안 된다.

### 처음 5분에 할 일

1. **증상을 한 줄로 적는다.** 어느 판(4.1 / 5.1), 어떤 동작, 어떤 글자가 떴는지, 몇 시부터인지 적는다. 새로 고침해도 같은지, 다른 창에서도 같은지 본다.
2. **화면 문제인지 서버 문제인지 가른다.** 화면만 이상하면 아래 1길(화면만), 저장·로그인·목록이 안 되면 2길(서버만) 또는 3길(둘 다)을 본다. 표 구조가 바뀐 배포 직후면 4길(표까지)을 함께 본다.
3. **판을 맞춘다.** 화면은 `main` 병합 뒤 저절로 바뀌고, 서버는 따로 배포된다. 화면과 서버의 판이 다를 수 있으므로 둘이 어느 조합인지 먼저 확인한다. 새 화면이 새 서버의 값을 쓰면 **화면을 먼저** 되돌린다.
4. **되돌릴 범위를 정하고 백업을 확인한다.** 서버는 배포 전에 백업을 뜨고, 매일 새벽에 DB 덤프를 뜬다. 표를 건드리려면 먼저 백업이 있는지 보고, 운영 DB 되살리는 일은 대표 지시를 받는다.
5. **되돌린 뒤 여덟 가지를 확인한다.** 아래 목록을 순서대로 돈다. 하나라도 안 되면 범위를 한 걸음 더 넓혀 다시 되돌린다.

### 되돌린 뒤 확인할 여덟 가지

| # | 확인 | 어떻게 보는지 |
|---|------|----------------|
| 1 | 첫 화면 | 루트와 5.1 첫 화면이 열리고, 비어 있거나 `undefined`·`NaN` 글자가 없다 |
| 2 | 로그인 | 로그인 뒤 내 이름과 공간이 보이고, 새로 고침해도 유지된다 |
| 3 | 담기 | 순간을 담아 저장되고, 내 목록에서 다시 열린다 |
| 4 | 트리 열기 | 트리 제목·순간·댓글 칸이 보이고 페이지 오류가 없다 |
| 5 | 공유 열기 | 공유 링크를 손님 창에서 열고, 공유 카드 제목이 보인다 |
| 6 | 이야기책 | 엮어서 보내고, 받은 링크를 손님 창에서 연다 |
| 7 | 알림 | 종을 열어 목록이 뜨고, 새 소식이 있으면 보인다 |
| 8 | 신고 | 신고를 넣으면 접수되고, 처리 결과가 알림에 보인다 |

> 이 여덟 가지는 이 저장소의 시험 서버와 화면 없는 브라우저로 실제로 돌려 본 항목이다. 운영 사이트에서의 확인은 **확인하지 못함**.

---

## 1. 되돌리는 네 가지 길

| 길 | 언제 쓰는지 | 누가 하는지 | 걸리는 시간 | 잃는 것 | 끝난 뒤 확인할 것 |
|----|-------------|-------------|-------------|---------|-------------------|
| **화면만** (`public/`·`functions/`) | 화면 그림·글·이동·대시보드만 이상하고 저장·로그인·목록은 될 때 | 되돌리는 커밋은 PR을 넣을 수 있는 사람, 관리 화면 되돌리기는 그 화면에 들어갈 수 있는 사람 | 커밋 길은 검사 포함 수 분, 관리 화면 길은 1~2분(운영 실측 **확인하지 못함**) | 없음(서버·DB 손대지 않음) | 위 여덟 가지 + 열어 둔 화면 새로 고침 |
| **서버만** (`server/`) | 저장·로그인·공유·신고 같은 서버 동작만 안 되고 표 구조는 그대로일 때 | 자동 배포 관리 권한이 있는 사람(설치 승인 표시 필요) | 자동 배포 주기 10분 + 확인 60초(운영 실측 **확인하지 못함**) | 새 서버 코드만(DB는 그대로) | 상태 `installed`·서비스 재기동 없음·공유 목록 200·오류 로그 0 + 여덟 가지 |
| **둘 다** | 화면과 서버가 같이 바뀐 배포에서, 새 화면이 새 서버 값을 쓰거나 그 반대일 때 | 위 두 길을 순서대로 | 두 길의 합 | 코드만(표 손대지 않음) | 화면·서버 판이 맞는지 + 여덟 가지 |
| **표까지** (migration + rollback) | 표 칸·제약·새 표가 서버 코드와 맞지 않아 저장이 깨지거나, 표 변경이 원인일 때 | 대표 지시를 받은 운영 담당자 | 수동(백업 확인·실행·재적용 포함, 운영 실측 **확인하지 못함**) | 되돌리기 SQL이 없애는 표·칸·행(파일마다 다름, 3절 표 참고) | 표 모양·행 수·제약 확인 + 서버를 그 표에 맞는 판으로 되돌린 뒤 여덟 가지 |

> **차례 원칙**: 새 화면이 새 서버의 새 경로·새 값을 쓰면 화면을 먼저 되돌린다. 표를 되돌릴 때는 그 표를 읽고 쓰는 **화면·서버 코드를 먼저** 앞 판으로 되돌린 뒤 되돌리기 SQL 을 실행한다. 순서가 거꾸로면 저장이 계속 실패한다.

### 화면만 되돌리기: 두 길 견주기

| | 되돌리는 커밋을 `main` 에 올리는 길 | 배포한 곳의 관리 화면에서 앞 배포로 바꾸는 길 |
|---|---|---|
| 하는 일 | 문제 커밋을 `git revert` 로 되돌리는 PR 을 만들어 검사 뒤 `main` 에 병합 | Pages 관리 화면의 배포 목록에서 앞의 배포를 골라 되돌림 |
| 기록 | `main` 이력에 되돌린 기록이 남고, 다음 사람이 다시 그커밋을 되돌리지 않는 한 유지 | `main` 은 그대로이고, 배포만 앞 판을 가리킴 |
| 권한 | PR 병합 권한 | 관리 화면 접근 권한(메뉴 이름·자세한 조작 **확인하지 못함**) |
| 다음 병합 때 | `main` 자체가 되돌려져 있으므로 다음 병합도 그 위에 쌓이며 되돌림이 유지 | **다음 `main` 병합이 들어가면 다시 `main` 의 새 화면이 올라간다** — 임시 대응일 뿐이므로 뒤에 커밋 되돌리기를 꼭 따라야 한다 |
| 추천 | 기본길 | 급할 때 먼저 막고, 곧 커밋 되돌리기로 정리할 때 |

`public/` · `functions/` 는 `main` 병합이 곧 배포이므로, 두 길 모두 서버와 DB 는 바꾸지 않는다. 서버와 함께 바뀐 PR 이면 3길로 넘어가 화면·서버 차례를 정한다.

### 서버만 되돌리기

자동 배포부터 멈춘다(`AUTODEPLOY.md` 설치·운영).

```bash
systemctl disable --now lovetree-api-autodeploy.timer
```

수동으로 되돌리는 두 길이 있다(`AUTODEPLOY.md` 되돌림).

1. `state.json` 의 `installed_sha` 를 앞 판 SHA 로 되돌리고(또는 그대로 두고) `install.sh --apply` 로 설치한다.
2. `/var/lib/lovetree-api-autodeploy/backups/` 의 백업 tar 를 풀고 `npm ci --omit=dev` 후 서비스를 재기동한다.

참고로 자동 배포는 확인 실패 시 그 실행의 백업 tar 로 자동 되돌리고 서비스를 다시 켠다. 같은 SHA 로는 다시 시도하지 않는다. 백업은 최근 5개만 남고, 수동 백업(`/opt/padiem/lovetree-api/backups/`)은 삭제하지 않는다.

`server/db/migrations/` 또는 `server/db/schema.sql` 이 바뀐 커밋은 자동 배포가 `needs_manual_migration` 에서 멈춘다. 사람이 표를 적용하고 `AUTODEPLOY_ACCEPT_MIGRATIONS=<target_sha>` 로 풀어야 설치된다. 이때 서버만 앞 판으로 되돌려도 표는 그대로이므로, 표까지 되돌릴지 함께 판단한다.

### 표까지 되돌리기

- 마이그레이션은 자동으로 되돌아가지 않는다. 되돌리기 SQL 은 수동으로 실행한다.
- 대응 파일은 주로 `server/db/rollbacks/<마이그레이션 이름>-rollback.sql` 이다. 하나는 `server/db/migrations/usage-daily-261210.rollback.sql` 로 같은 폴더에 있다.
- **먼저 화면·서버 코드를 앞 판으로 되돌린 뒤**, 파일 머리말에 적힌 순서대로 확인 `SELECT` 와 변경 SQL 을 실행한다. 쌓인 기록이 함께 사라지는 파괴적인 파일이 많으므로 백업을 먼저 확인한다.
- 근거 문서에 적힌 수동 적용 명령 형식은 다음과 같다. 실행 권한과 역할은 각 파일 머리말과 함께 **확인하지 못함**.

```bash
sudo -u postgres psql -d lovetree -v ON_ERROR_STOP=1 -c "SET ROLE lovetree_owner;" -f /tmp/<파일>.sql
```

### 백업으로 DB 되살리기

매일 04:00 KST 에 `pg_dump -Fc` 덤프를 `/opt/padiem/lovetree-api/backups/daily/` 에 `lovetree-<UTC 시각>.dump` 이름으로 쌓는다(`AUTODEPLOY.md` 매일 DB 덤프). 먼저 시험 DB 에 풀어 확인한다. 운영 DB `lovetree` 에는 풀지 않는다.

```bash
F=/opt/padiem/lovetree-api/backups/daily/lovetree-<UTC 시각>.dump
pg_restore --list "$F" > /dev/null
runuser -u postgres -- createdb lovetree_restore_check
runuser -u postgres -- pg_restore --no-owner -d lovetree_restore_check "$F"
runuser -u postgres -- psql -d lovetree_restore_check -c "select count(*) from information_schema.tables where table_schema = 'public';"
runuser -u postgres -- dropdb lovetree_restore_check
```

월 1회 같은 덤프를 임시 DB `lovetree_restore_check` 에 풀어 `lovetree_workspaces`·`lovetree_shares`·`lovetree_product_roles` 세 표의 행 수가 0이 아닌지 확인하고 임시 DB 를 삭제한다. 운영 DB 를 실제로 되살리는 절차와 명령은 이 근거에 없다 — `AUTODEPLOY.md` 는 "대표 지시를 따른다"고 적고 있다. 운영 DB 되살리기는 **확인하지 못함**.

---

## 2. 최근 두 주 서버·표 변경 커밋을 짝 맞춰 확인

최근 두 주에 서버나 표를 바꾼 커밋 네 쌍을 골라, **새 화면 + 앞 서버** 와 **앞 화면 + 새 서버** 를 이 컴퓨터의 시험 서버와 화면 없는 브라우저로 실제로 띄워 여덟 가지를 돌렸다. 앞 판은 작업 폴더 안에 따로 풀어(`git worktree`) 빌드했다. 운영 사이트·서버·DB 는 건드리지 않았다.

| 짝 | 경계 커밋(앞 → 새) | 바뀐 것 |
|----|--------------------|---------|
| 1·공유 | `c6faa3e2` → `8ca2dd39` | 공유 방식·이야기책 보내기, 표 2개 + 되돌리기, 프록시, 서버 28개, 화면 62개 |
| 2·이야기책 | `a8902796` → `2b292014` | 트리 없이 짝으로 엮어 보내기, 서버 3개, 화면 59개(표·프록시 변경 없음) |
| 3·캐릭터 | `3feb6037` → `edb2ee77` | 회원 캐릭터 칸(`account-handles-character-261225`) + 되돌리기, 프록시, 서버 20개, 화면 6개 |
| 4·신고·알림 | `5ab3108f` → `9f1878db` | 신고·제재 알림 결과 줄, 서버 10개, 화면 13개(표·프록시 변경 없음) |

### 짝마다 여덟 가지 결과

`OK` = 통과, `NG` = 실패. `맞춤 앞` / `맞춤 새` 는 화면·서버 판이 같은 기준 조합이다.

| 짝 | 조합 | 첫 화면 | 로그인 | 담기 | 트리 열기 | 공유 열기 | 이야기책 | 알림 | 신고 |
|----|------|---------|--------|------|-----------|-----------|----------|------|------|
| 1 | 맞춤 앞 | OK | OK | OK | OK | OK | NG※ | OK | OK |
| 1 | 새 화면 + 앞 서버 | OK | OK | OK | OK | OK | **NG** | OK | OK |
| 1 | 앞 화면 + 새 서버 | OK | OK | OK | OK | OK | NG※ | OK | OK |
| 1 | 맞춤 새 | OK | OK | OK | OK | OK | OK | OK | OK |
| 2 | 맞춤 앞 | OK | OK | OK | OK | OK | OK | OK | OK |
| 2 | 새 화면 + 앞 서버 | OK | OK | OK | OK | OK | **NG** | OK | OK |
| 2 | 앞 화면 + 새 서버 | OK | OK | OK | OK | OK | OK | OK | OK |
| 2 | 맞춤 새 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 맞춤 앞 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 새 화면 + 앞 서버 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 앞 화면 + 새 서버 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 맞춤 새 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 새 화면 + 새 서버 + 칸 없음 | OK | OK | OK | OK | OK | OK | OK | OK |
| 3 | 맞춤 앞 + 칸 없음 | OK | OK | OK | OK | OK | OK | OK | OK |
| 4 | 맞춤 앞 | OK | OK | OK | OK | OK | OK | OK | OK |
| 4 | 새 화면 + 앞 서버 | OK | OK | OK | OK | OK | OK | OK | OK |
| 4 | 앞 화면 + 새 서버 | OK | OK | OK | OK | OK | OK | OK | OK |
| 4 | 맞춤 새 | OK | OK | OK | OK | OK | OK | OK | OK |

※ 짝 1의 앞 화면에는 이야기책 화면 자체가 아직 없다. 새 기능이 없어서 안 되는 것이지 섞인 판 때문에 깨진 것이 아니다.

### 섞였을 때 깨지는 것 (심한 순서)

| 심함 | 짝·조합 | 증상 | 되풀이하는 방법 | 원인 파일·줄 |
|------|---------|------|------------------|---------------|
| 1 (높음) | 짝 2, **새 화면 + 앞 서버** | 이야기책을 엮어 보내면 "트리가 그사이 바뀌어 보내지 못했어요" 뜨고 링크가 만들어지지 않는다 | 새 화면에서 트리 하나를 담고 이야기책 → 친구에게 보내기 → 영상만 보내기. 새 화면은 `{moments, title, who, art}` 를 보내고, 앞 서버는 그 키를 받지 못해 `400 invalid_story` 를 낸다 | 새 화면 `public/v51/storybook.js` 171줄 / 앞 서버 `server/v5-story-book-service.js` 224줄 (`checkKeys`) |
| 2 (높음) | 짝 1, **새 화면 + 앞 서버** | 같은 증상으로 이야기책 링크가 만들어지지 않는다 | 새 화면에서 트리 고르기 → 미리 보기 → 보낼 링크 만들기. `{treeId, momentIds}` 를 보내지만 앞 서버는 `['treeId','memoIds']` 만 허용해 `400 invalid_story` | 새 화면 `public/v51/storybook.js` 176줄 / 앞 서버 `server/v5-story-book-service.js` 212줄 (`checkKeys`) |
| 3 (중간) | 짝 3, **새 화면 + 앞 서버** | 여덟 가지는 모두 되지만 캐릭터 저장·읽기 경로가 `404 not_found` | 새 화면에서 `GET·PUT /api/v5/character`. 앞 프록시는 경로를 넘기지만 앞 서버에 그 경로가 없다 | 새 프록시 `functions/_lib/proxy.js` / 앞 서버 `server/index.js`(경로 없음) |
| 4 (낮음) | 짝 3, **앞 화면 + 새 서버** | `GET /api/v5/character` 가 `404 not_proxied`. 앞 화면은 캐릭터를 부르지 않으므로 여덟 가지에는 영향 없음 | 앞 화면에서 같은 경로를 부르면 프록시 허용 목록에 없어 서버까지 가지 않음 | 앞 프록시 `functions/_lib/proxy.js` |
| 5 (낮음) | 짝 3, **새 화면 + 새 서버 + 칸 없음** | `PUT /api/v5/character` 가 `503 v5_character_unavailable`, `GET` 은 빈 값. 저장은 막히지만 화면은 죽지 않고 여덟 가지 모두 통과 | 표 되돌림 뒤 새 화면·새 서버로 캐릭터 저장 시도 | `server/v5-character-service.js` 15줄 |

**recommendation**: 위 1·2번처럼 **새 화면 + 앞 서버** 에서 이야기책 생성이 깨진다. 화면과 서버가 같이 바뀐 배포를 되돌릴 때는 **화면을 먼저** 앞 판으로 되돌려 "새 화면 + 앞 서버" 조합을 오래 두지 않는다. 표까지 되돌릴 때(짝 3 칸 없음)는 화면과 서버를 먼저 맞춘 뒤 SQL 을 실행하면 여덟 가지가 모두 유지된다.

> 공유 방식(`share-video-mode`)은 새 화면이 `video` 를 골라도 앞 서버에는 그 칸이 없어 기본 방식으로 남지만, 손님이 공유를 여는 데는 지장이 없었다. 프론트 함수 오류(`frontFnErrors`)는 모든 조합에서 0건이었다.

---

## 3. 되돌리는 파일 점검표

대상: `server/db/rollbacks/` 47개 + `server/db/migrations/usage-daily-261210.rollback.sql` 1개 = **48개**.

- **짝**: `server/db/rollbacks/` 47개는 모두 같은 이름의 마이그레이션 파일과 짝이 맞다. 마이그레이션 67개 중 **19개는 되돌리기 파일이 없다**(아래 참고). `usage-daily-261210` 은 짝이 `server/db/migrations/` 안에 `.rollback.sql` 로 있다.
- **두 번 돌려도 되는지**: 48개 모두 `IF EXISTS` / `IF NOT EXISTS` 또는 정의로 판정하는 방식이라 두 번 실행해도 오류가 없다(자동 시험으로 확인).
- **필요한 서버 판**: 표를 되돌릴 때는 그 표를 도입한 커밋의 **앞 커밋** 이하로 화면·서버 코드를 먼저 되돌려야 한다. 아래 '앞 판' 은 각 마이그레이션을 도입한 커밋의 부모 SHA 다.
- **자동 시험**: 이미 되돌리기 SQL 을 돌리는 시험 이름을 적었다. 없는 15개는 `tests/migrations-postgres.test.mjs` 에 두 번 실행 시험을 더했다.

| 되돌리기 파일 | 짝 | 되돌리면 잃는 것 | 앞 판 | 자동 시험 |
|---------------|----|------------------|-------|-----------|
| `account-delete-email-hash-261209` | 있음 | 탈퇴 이메일 해시 표(합계 기록) | `c0dd1e97` | `migrations-postgres.test.mjs` |
| `account-delete-pending-261208` | 있음 | 탈퇴 30일 복구 대기 행(파괴적) | `52ed04c5` | `migrations-postgres.test.mjs` (추가) |
| `account-handles-261130` | 있음 | 공개 아이디 표 | `b3ade4ca` | `migrations-postgres.test.mjs` |
| `account-handles-character-261225` | 있음 | 회원 캐릭터 칸 | `3feb6037` | `v5-character-3213-postgres.test.mjs` |
| `account-seen-261205` | 있음 | 계정 관측 시각 표 | `954d3645` | `migrations-postgres.test.mjs` (추가) |
| `agreements-261224` | 있음 | 약관 동의 기록 표 | `48b6929a` | `agreement-3182-postgres.test.mjs` |
| `ai-reaction-scope-261210` | 있음 | 받는 범위 칸(모두 받기로 복귀) | `1f584a83` | `migrations-postgres.test.mjs` (추가) |
| `ai-reactions-261208` | 있음 | 회원별 AI 반응 받기 설정 표(파괴적) | `5a3279a0` | `migrations-postgres.test.mjs` (추가) |
| `community-comment-deleter-role-261215` | 있음 | 삭제한 사람 칸 | `c2fa73b5` | `community-repo-parity-postgres.test.mjs` |
| `community-comment-replies-261201` | 있음 | 답글 부모 칸(행은 일반 댓글로 남음) | `1f9b6a5b` | `migrations-postgres.test.mjs` (추가) |
| `community-comments-legacy-unique-261122` | 있음 | 대상 5칸 유일 제약(옛 3칸으로 복귀) | `f7f48f67` | `migrations-postgres.test.mjs` (추가) |
| `community-follows-261202` | 있음 | 조용한 팔로우 표 | `526dc397` | `community-follows-postgres.test.mjs` |
| `community-moment-targets-261122` | 있음 | 순간 단위 반응·댓글 행, 대상 칸·제약 | `f7f48f67` | `migrations-postgres.test.mjs` (추가) |
| `community-my-news-reads-261122` | 있음 | 내 소식 읽음 표 | `2727bd9a` | `migrations-postgres.test.mjs` |
| `community-votes-counted-261203` | 있음 | 표 집계 여부 칸(7일 미만 표 다시 셈) | `1cf5715b` | `migrations-postgres.test.mjs` (추가) |
| `discover-min-two-261210` | 있음 | 둘러보기 최소 순간 수 색인(3개로 복귀) | `37b8c5e3` | `migrations-postgres.test.mjs` (추가) |
| `discover-projection-261202` | 있음 | 둘러보기 요약 표·정렬 색인 | `474fff68` | `migrations-postgres.test.mjs` |
| `feedback-outbox-261122` | 있음 | 의견 보내기 줄 표 | `a06e334a` | `migrations-postgres.test.mjs` (추가) |
| `member-sanctions-261208` | 있음 | 회원 제재 표·제약 | `f2303535` | `migrations-postgres.test.mjs` |
| `member-sanctions-appeals-261210` | 있음 | 제재 이의 신청 표·제약 | `6320a874` | `migrations-postgres.test.mjs` |
| `member-tiers-261209` | 있음 | 회원 등급 표 | `e02b58b7` | `migrations-postgres.test.mjs` |
| `member-tiers-plus-pro-max-261211` | 있음 | 등급 CHECK 허용 값(plus·pro·max 제거) | `6ef2bdbf` | `migrations-postgres.test.mjs` |
| `moderation-moment-hide-261208` | 있음 | 관리자 숨기기 표·칸·제약 | `795d93fa` | `migrations-postgres.test.mjs` |
| `moment-report-261208` | 있음 | 순간 신고 칸·색인 | `49a0f1fc` | `migrations-postgres.test.mjs` |
| `notices-261130` | 있음 | 공지 표 | `119dc2c5` | `migrations-postgres.test.mjs` |
| `people-profiles-261218` | 있음 | 사람 프로필 표·제약 | `b1e850a7` | `people-profile-2824-postgres.test.mjs` |
| `persona-keys-261203` | 있음 | 페르소나 키 표 | `a1253c08` | `persona-key-postgres.test.mjs` |
| `share-flow-261223` | 있음 | 공유 흐름 합계 표 | `61c2a93a` | `migrations-postgres.test.mjs` (추가) |
| `share-owner-country-261210` | 있음 | 공유 주인 나라 칸·색인 | `eb159343` | `migrations-postgres.test.mjs` |
| `share-show-pending-261122` | 있음 | 보임 동기화 표식 표 | `bf15d03f` | `migrations-postgres.test.mjs` |
| `share-video-mode-261223` | 있음 | 공유 방식 칸·제약·색인 | `f248db74` | `v5-share-video-3063-postgres.test.mjs` |
| `share-visits-261127` | 있음 | 방문 집계 표 둘 | `261fff2d` | `migrations-postgres.test.mjs` (추가) |
| `text-translations-261210` | 있음 | 번역 표 셋 | `6d30740c` | `migrations-postgres.test.mjs` |
| `usage-daily-261210.rollback.sql` | 있음(같은 폴더) | 날짜별 사용량 표(합계만 있어 개인 기록 없음) | `24452664` | `migrations-postgres.test.mjs` (추가) |
| `v5-cups-261221` | 있음 | 5 월드컵 표 | `5f66f9da` | `v5-cups-3021.test.mjs` |
| `v5-discovery-261221` | 있음 | 5 발견 게시물 표·칸 | `1a31ae97` | `v5-discovery-3021.test.mjs` |
| `v5-first-sight-261221` | 있음 | 5 첫눈 표·칸 | `5f66f9da` | `v5-discovery-3021.test.mjs` |
| `v5-match-261221` | 있음 | 5 닮은 러비 매칭 표 | `5f66f9da` | `v5-match-3021.test.mjs` |
| `v5-people-261220` | 있음 | 모으기·빠졌다 표 둘(파괴적) | `de2e1b31` | `migrations-postgres.test.mjs` (추가) |
| `v5-plays-261218` | 있음 | 혼자 놀이 기록 표 | `18277522` | `v5-plays-2884-postgres.test.mjs` |
| `v5-plays-share-v2-261220` | 있음 | 놀이 확장 칸·표 | `3d879982` | `v5-plays-2884-postgres.test.mjs` |
| `v5-story-books-261223` | 있음 | 이야기책 사본 표 | `6d8bc67d` | `v5-story-3063-postgres.test.mjs` |
| `v5-tree-extras-261220` | 있음 | 트리 전용 값 표 | `1d37997e` | `v5-plays-2884-postgres.test.mjs` |
| `v5-tree-extras-skin-path-261220` | 있음 | 트리 전용 값 경로 제약 | `fc070908` | `v5-plays-2884-postgres.test.mjs` |
| `v5-tree-extras-skin-scenes-261222` | 있음 | 트리 전용 값 장면 제약 | `7459b991` | `v5-plays-2884-postgres.test.mjs` |
| `video-auto-tags-261209` | 있음 | 영상 자동 태그 표 | `8e7a5ba2` | `migrations-postgres.test.mjs` |
| `viewer-hides-261203` | 있음 | 그만 보기 목록 표(파괴적) | `1cf5715b` | `migrations-postgres.test.mjs` (추가) |
| `viewer-hides-comment-261223` | 있음 | 댓글 가림 제약(댓글 행이 있으면 거부) | `ae8b12bc` | `migrations-postgres.test.mjs` |

**되돌리기 파일이 없는 마이그레이션 19개** (되돌리려면 표를 다시 손으로 정리하거나 백업 되살리기를 써야 한다):
`account-emails-261111`, `account-emails-created-at-261115`, `admin-customer-views-261116`, `board-261114`, `community-comments-enhance-261104`, `community-reaction-kinds-261104`, `community-votes-261118`, `feedback-261114`, `feedback-body-8000-261114`, `feedback-closed-261114`, `feedback-ingest-261123`, `feedback-replies-status-261115`, `request-limits-261128`, `stage-schema-261119`, `tester-role-261115`, `tree-discover-optin-261116`, `tree-private-default-261130`, `tree-save-counts-261205`, `tree-visibility-261114`. (`usage-daily-261210` 은 맞춤 위치에 짝이 있으므로 여기서 뺐다.)

---

## 4. 배포가 바뀐 뒤 열어 둔 화면

### 4.1 — `deploy-recovery.js` 가 새 배포를 알린다

`public/v41/index.html` 은 첫머리에 `/v41/deploy-recovery.js` 를 싣는다. 빌드할 때 문서에 `<meta name="lt-build-revision" content="<SHA>">` 를 넣고 `/v41/build-revision.json` 을 함께 만든다. 열어 둔 화면은 1분 뒤부터 1분에 한 번씩 캐시를 안 타고(`cache: 'no-store'`) 그 파일을 본다.

- 자기 SHA 와 다르면 `keep()` 으로 셸에 입력 보관을 먼저 맡기고, 지킬 수 없으면 "새 버전이 나왔어요 / 다시 불러오기" 알림(`#lt-deploy-recovery`)을 띄운다.
- 새 셸에 옛 안쪽 화면이 붙는 것을 막기 위해 `navigate()` 로 이동을 제어하고, 셸과 안쪽 화면이 다 준비됐을 때만 `ready()` 가 표식을 정리한다.
- 저장 중 다른 곳이 먼저 바꿨으면 `409 revision_conflict` 를 받아 최신 값을 다시 읽고 덮어쓰지 않는다(`public/v41/sync-controller.mjs`).

### 5.1 — 다른 창이 고치는 중이라 보기만 한다

5.1 은 `deploy-recovery.js` 를 싣지 않는다. `public/v51/index.html` 이 등록하는 `/v51/sw.js` 는 설치할 때 `skipWaiting`, 활성화할 때 `clients.claim` 만 하고 **`fetch` 처리기가 없다** — 오프라인 캐시로 옛 화면을 붙들어 두지 않는다. 화면 안 이동은 `history.pushState` 로 이뤄져 새로 고침 없이 이어진다.

배포가 바뀌어 옛 화면을 열어 둔 사람이 저장이나 이동을 하면:

- 쓰기는 모두 `expectedRevision` 을 실어 `/api/workspace` `PATCH` 로 보낸다(`public/v5/server-api.js`).
- 다른 창이나 다른 판이 먼저 저장해 개정이 어긋나면 서버가 `409 revision_conflict` 를 준다. 화면은 최신 문서를 다시 읽은 뒤(**다른 창이 고치는 중이라 보기만** 하고) 바뀐 칸만 얹어 한 번 더 시도하거나, 최신 값을 받아들인다. 옛 값으로 함부로 덮어쓰지 않는다.
- 서버가 `/api/account` 에 제대로 답하지 못하면 `showLoadFail()` 이 다시 시도·로그인 안내를 띄운다.
- 이야기책을 보낼 때 트리가 바뀌어 있으면 `400`·`404` 에 "트리가 그사이 바뀌어 보내지 못했어요. 다시 읽어 주세요." 를 보이고 링크를 만들지 않는다.
- 새 배포를 알리는 별도 알림은 5.1 에 없으므로, 옛 화면을 오래 열어 둔 사람은 직접 새로 고침하는 수밖에 없다(**운영 확인 **확인하지 못함**).

---

## 5. 이 문서에서 실행한 명령

| 명령 | 실행 여부 | 결과 |
|------|-----------|------|
| `npm ci` | 실행함 | 의존성 설치, 취약점 0 |
| `node --test tests/ci-test-coverage.test.mjs` | 실행함 | 23 통과 / 0 실패 |
| `npm run build` | 실행함 | 성공 |
| `node --check tests/migrations-postgres.test.mjs` | 실행함 | 문법 이상 없음 |
| 짝 확인용 시험 서버·화면 없는 브라우저 | 실행함 | 작업 폴더 안에서만, 운영 접속 없음 |
| `systemctl disable --now lovetree-api-autodeploy.timer` | **실행하지 않음** | 운영 절차 인용 |
| `install.sh --apply` / 백업 tar 풀기 / 재기동 | **실행하지 않음** | 운영 절차 인용 |
| `sudo -u postgres psql ... -f <되돌리기>.sql` | **실행하지 않음** | 이 컴퓨터에서 PostgreSQL 을 켜지 않음(`AGENTS.md`). 정의상 두 번 실행 안전은 코드 검사와 시험 추가로 확인 |
| `pg_restore` / `createdb` / `dropdb` 되살리기 시험 | **실행하지 않음** | 운영 절차 인용 |
| `AUTODEPLOY_ACCEPT_MIGRATIONS=<sha>` | **실행하지 않음** | 운영 절차 인용 |
| Cloudflare 관리 화면에서 앞 배포로 바꾸기 | **실행하지 않음** | 메뉴·동작 확인 **확인하지 못함** |
| 운영 사이트·서버·DB 접속 및 여덟 가지 실측 | **실행하지 않음** | **확인하지 못함** |
