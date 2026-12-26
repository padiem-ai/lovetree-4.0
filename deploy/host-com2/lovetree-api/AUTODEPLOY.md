# COM2 러브트리 API 자동 배포

`main`에 머지된 API 변경을 COM2(WSL Ubuntu)가 10분마다 확인해 자동 설치한다.
실패하면 방금 백업으로 되돌린다. **운영 DB에는 쓰지 않는다** — migration/`schema.sql` 변경은 자동 설치하지 않고 사람에게 넘긴다.

## 파일

실제 고객이 생긴 뒤에는 API 서비스 환경에 `LOVETREE_HAS_REAL_CUSTOMERS=1`을 설정하고 서비스를 재시작한다. 기본은 꺼짐이며 `true`도 켜짐으로 인식한다. 이 설정은 트리와 무대의 주간 득표에서 AI 명예회원 표를 제외하고 인기 목록에서 명예회원 소유 트리를 제외한다. 설정 전환은 기존 표를 다시 쓰지 않는다.

| 저장소 | 설치 위치 (COM2) |
| --- | --- |
| `deploy/host-com2/lovetree-api/autodeploy.sh` | `/usr/local/sbin/lovetree-api-autodeploy` |
| `deploy/host-com2/lovetree-api/lovetree-api-autodeploy.service` | `/etc/systemd/system/lovetree-api-autodeploy.service` |
| `deploy/host-com2/lovetree-api/lovetree-api-autodeploy.timer` | `/etc/systemd/system/lovetree-api-autodeploy.timer` |

상태·백업·저장소 사본은 `/var/lib/lovetree-api-autodeploy/`에 있다.
잠금 파일은 `/run/lock/padiem-com2-deploy.lock` 하나이며 수동 `install.sh`도 같은 파일을 쓴다. 컴2 공용 잠금이라 Chat 배포도 같은 파일을 기다리며 잡는다(Chat #9894).

API 설치는 설치 허용 표시가 있는 main SHA만 한다(12-13 대표 승인). CTO가 CGI CI 통과를 확인하고 병합한 뒤 `/usr/local/sbin/lovetree-api-autodeploy approve <40자 SHA>`로 표시한다. 표시가 없으면 `AUTODEPLOY=SKIPPED reason=not_approved`를 남기고 설치하지 않는다. 표시는 `/var/lib/lovetree-api-autodeploy/approved/<SHA>`에 남는다.

**autodeploy.sh 를 고치면 컴2의 `/usr/local/sbin` 사본도 같이 갱신한다** — 자동 설치는 이 파일 자체를 옮기지 않는다(설치 스크립트라서). 사본이 옛 판정을 쓰면 새 규칙(tools 판독기 설치 목록 등)이 무시된다(2026-11-14 실측 — ee8172a 가 skipped 로 지나가 수동 설치로 회복). 갱신 방법 한 줄:

```bash
git -C /var/lib/lovetree-api-autodeploy/repo fetch origin && git -C /var/lib/lovetree-api-autodeploy/repo checkout --force --detach origin/main && install -m 0755 /var/lib/lovetree-api-autodeploy/repo/deploy/host-com2/lovetree-api/autodeploy.sh /usr/local/sbin/lovetree-api-autodeploy
```

## 한 번 돌 때의 판정

1. `flock`으로 잠근다. 이미 돌고 있으면 `SKIPPED reason=locked`.
2. `origin/main`을 받아 상태 파일의 `installed_sha`와 비교한다.
3. 같으면 `NOOP reason=same_sha`.
4. `server/db/migrations/` 또는 `server/db/schema.sql`이 바뀌었으면 `needs_manual_migration` — 설치하지 않는다.
5. API 설치와 무관한 파일만 바뀌었으면 `skipped` — `installed_sha`만 갱신한다.
6. 그 외: 백업 tar(최근 5개 보존) → `install.sh --dry-run` → 서비스 정지 → `install.sh --apply`
   (내부에서 `preflight_imports` 사전 점검) → 기동 → 확인
   (active, NRestarts 증가 없음, `GET /api/community/shares` 200, 60초 오류 로그 0).
7. 확인 실패: 백업을 풀고 재기동한 뒤 `rolled_back`과 실패 단계를 기록한다.
   **같은 SHA로는 다시 시도하지 않는다** — 다음 SHA가 올 때까지 기다린다.

API 설치 대상(6번으로 넘어가는 변경): `server/**`, `src/domain.js`, `package.json`, `package-lock.json`,
`scripts/generic-smoke.mjs`, `install.sh`, `check_config.mjs`, `preflight_imports.mjs`.

`scripts/generic-smoke.mjs`(AI 일반 창구 점검)는 설치본의 `/opt/padiem/lovetree-api/scripts/generic-smoke.mjs`로 함께 깔린다.
이 스크립트가 import 하는 `../server/*`·`../public/v41/*`(검증 규칙 `public/v41/domain.mjs` 등)는 이미 서버 설치 목록에 들어간다.
서버에서 점검할 때는 별도 `ops/generic-smoke.mjs` 복사본 대신 설치본에서 직접 돌린다(서버 환경변수가 들어 있는 셸에서 실행).

```bash
cd /opt/padiem/lovetree-api && node scripts/generic-smoke.mjs
```

## 상태 파일

`/var/lib/lovetree-api-autodeploy/state.json`

```json
{
  "last_checked_at": "2026-11-04T14:00:00Z",
  "checked_sha": "…",
  "target_sha": "…",
  "installed_sha": "…",
  "result": "installed|skipped|needs_manual_migration|rolled_back",
  "failed_stage": null,
  "attempted_sha": "…"
}
```

## 설치·운영

```bash
# 최초 설치(머지된 SHA에서)
install -m 0755 deploy/host-com2/lovetree-api/autodeploy.sh /usr/local/sbin/lovetree-api-autodeploy
install -m 0644 deploy/host-com2/lovetree-api/lovetree-api-autodeploy.service /etc/systemd/system/
install -m 0644 deploy/host-com2/lovetree-api/lovetree-api-autodeploy.timer /etc/systemd/system/
systemctl daemon-reload

# 상태 파일 시작점: 지금 운영 중인 API SHA
mkdir -p /var/lib/lovetree-api-autodeploy
printf '%s\n' '{"last_checked_at":null,"checked_sha":"<SHA>","target_sha":null,"installed_sha":"<SHA>","result":"installed","failed_stage":null,"attempted_sha":null}' \
  > /var/lib/lovetree-api-autodeploy/state.json

# 타이머 전에 수동 1회
/usr/local/sbin/lovetree-api-autodeploy run

# 타이머 켜기 / 상태 / 로그
systemctl enable --now lovetree-api-autodeploy.timer
/usr/local/sbin/lovetree-api-autodeploy status
journalctl -u lovetree-api-autodeploy.service -n 50 --no-pager

# 되돌리는 법(자동 배포 중지) — 한 줄
systemctl disable --now lovetree-api-autodeploy.timer
```

## 실제 DB 구성(2026-11-11 실측)과 migration 수동 적용 한 흐름

컴2의 러브트리 Postgres는 **컨테이너가 아니라 WSL Ubuntu 안 네이티브 PostgreSQL 16**이다.
Docker 데몬은 꺼져 있고 `postgres.compose.yml`의 `lovetree-postgres`(127.0.0.1:5433) 컨테이너는 없다.
API가 부르는 DB는 `/opt/padiem/lovetree-api/.env`의 `LOVETREE_DATABASE_URL`이 가리키는
WSL 내부 `127.0.0.1:5432`의 `lovetree` DB이고, 표 소유자·앱 역할은 `lovetree_owner` 하나다.
이 절의 명령은 모두 컴2 WSL Ubuntu에서 root로 실행한다. 값·비밀번호·접속 문자열은 어디에도 적지 않는다.

```bash
# 1) 상태 확인(읽기만) — needs_manual_migration이면 아래로 계속한다.
/usr/local/sbin/lovetree-api-autodeploy status

# 2) 대상 표 확인(적용 전) — 대상 표가 없고, 기존 러브트리 표가 이 DB에 있는지 본다.
sudo -u postgres psql -d lovetree -Atc "SELECT to_regclass('lovetree_account_emails');"
sudo -u postgres psql -d lovetree -Atc "SELECT tableowner FROM pg_tables WHERE tablename='lovetree_workspaces';"

# 3) migration 파일을 컴2로 옮긴다(main의 server/db/migrations/<파일>.sql을 그대로 —
#    원본과 byte 동일해야 한다. md5sum으로 저장소 파일과 비교한다).
md5sum /tmp/<파일>.sql

# 4) 적용(1회, 재실행 안전 — 마이그레이션 파일이 IF NOT EXISTS로만 쓴다).
#    표 소유자를 앱 역할과 같게 하려고 SET ROLE로 실행한다. psql은 WSL 안에서 돈다.
sudo -u postgres psql -d lovetree -v ON_ERROR_STOP=1 -c "SET ROLE lovetree_owner;" -f /tmp/<파일>.sql

# 5) 적용 확인 — 열 4개·소유자 lovetree_owner여야 한다.
sudo -u postgres psql -d lovetree -Atc "SELECT column_name FROM information_schema.columns WHERE table_name='lovetree_account_emails' ORDER BY ordinal_position;"
sudo -u postgres psql -d lovetree -Atc "SELECT tableowner FROM pg_tables WHERE tablename='lovetree_account_emails';"

# 6) accept-migrations 1회(위의 사람 확인이 선행 조건) — result=installed와 설치 SHA를 본다.
AUTODEPLOY_ACCEPT_MIGRATIONS=<target_sha> /usr/local/sbin/lovetree-api-autodeploy run
/usr/local/sbin/lovetree-api-autodeploy status
```

2026-11-11 실제 적용 기록: `account-emails-261111.sql`을 이 흐름으로 적용하고
`--accept-migrations` 1회로 `1b23ed68` 설치가 끝났다(로그인 이메일 저장 전 구간 동작 확인).

## migration 보류를 푸는 법

`needs_manual_migration`은 DB 변경을 자동 적용하지 않았다는 뜻이다.
사람이 이 SHA의 migration을 적용한 것을 확인한 뒤 **한 번만** 다음을 실행한다. `<target_sha>`는 `NEEDS_MANUAL_MIGRATION` 줄의 `sha=`(또는 `status`의 `target_sha`) 40자다.
허용 값은 **그 SHA 하나에만 묶인다.** 실행 때 main이 더 새 커밋으로 바뀌었으면 `ACCEPT_MISMATCH`로 멈추고 설치하지 않는다(새 커밋의 migration은 확인하지 않았으므로). `1`처럼 SHA가 없는 값은 거부된다(2026-12-03부터).

```bash
AUTODEPLOY_ACCEPT_MIGRATIONS=<target_sha> /usr/local/sbin/lovetree-api-autodeploy run
```

`--accept-migrations=<target_sha>` 인자로도 같다. 이 실행은 확인(migration 적용)을 대신하지 않는다 — 사람의 확인이 선행 조건이다.

## 되돌림

- 자동: 확인 실패 시 그 실행의 백업 tar로 되돌리고 서비스를 다시 켠다. 같은 SHA는 재시도하지 않는다.
- 수동: `state.json`의 `installed_sha`를 이전 SHA로 되돌리고(또는 그대로 두고) `install.sh --apply`로 설치하거나,
  `/var/lib/lovetree-api-autodeploy/backups/`의 tar를 풀고 `npm ci --omit=dev` 후 재기동한다.
- 백업은 최근 5개만 남는다. 수동 백업(`/opt/padiem/lovetree-api/backups/`)은 지우지 않는다.

## 매일 DB 덤프

운영 서버에 매일 04:00 KST에 DB를 읽기만 하는 덤프(`pg_dump -Fc`)를 뜬다. 파일은 `lovetree-<UTC 시각>.dump` 이름으로 `/opt/padiem/lovetree-api/backups/daily/`에 쌓이고, 바깥 보관은 이 폴더의 새 파일을 읽는다.

정리: 새 덤프가 최종 이름으로 바뀐 뒤에만 지운다. 대상은 이름이 정확히 `lovetree-YYYYMMDDTHHMMSSZ.dump`인 파일뿐이고, 이름순으로 가장 새 30개만 남긴다. 남길 개수는 `LOVETREE_BACKUP_KEEP`으로 바꿀 수 있고, 숫자가 아니거나 7보다 작으면 30으로 본다. `.partial` 파일, 다른 이름의 파일, 다른 폴더는 지우지 않는다. 덤프가 실패하면 아무것도 지우지 않는다.

파일 세 개(저장소 원본 → 운영 설치 위치)
- `db-daily-backup.sh` → `/usr/local/sbin/lovetree-db-daily-backup` (실행 권한 0755)
- `lovetree-db-daily-backup.service` → `/etc/systemd/system/`
- `lovetree-db-daily-backup.timer` → `/etc/systemd/system/`

설치(운영 서버에서 한 번, 관리자 권한. 저장소를 받은 폴더에서 실행한다)

```bash
install -m 0755 deploy/host-com2/lovetree-api/db-daily-backup.sh /usr/local/sbin/lovetree-db-daily-backup
install -m 0644 deploy/host-com2/lovetree-api/lovetree-db-daily-backup.service /etc/systemd/system/
install -m 0644 deploy/host-com2/lovetree-api/lovetree-db-daily-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now lovetree-db-daily-backup.timer
```

확인(타이머 상태와 폴더의 새 파일)

```bash
systemctl list-timers lovetree-db-daily-backup.timer --no-pager
systemctl status lovetree-db-daily-backup.service --no-pager
ls -l /opt/padiem/lovetree-api/backups/daily/ | tail -n 5
journalctl -u lovetree-db-daily-backup.service -n 20 --no-pager
```

정상이면 로그에 `LOVETREE_DB_BACKUP=OK file=lovetree-….dump`가 남는다. 덤프 뒤에 정리가 돌았으면 `LOVETREE_DB_BACKUP_PRUNED=<지운 개수> kept=<남긴 개수>`가 함께 남는다.

되살리기(시험 DB에 풀어 보는 순서. 운영 DB `lovetree`에는 풀지 않는다)

```bash
F=/opt/padiem/lovetree-api/backups/daily/lovetree-<UTC 시각>.dump
pg_restore --list "$F" > /dev/null
runuser -u postgres -- createdb lovetree_restore_check
runuser -u postgres -- pg_restore --no-owner -d lovetree_restore_check "$F"
runuser -u postgres -- psql -d lovetree_restore_check -c "select count(*) from information_schema.tables where table_schema = 'public';"
runuser -u postgres -- dropdb lovetree_restore_check
```

시험 DB 확인이 끝나면 `dropdb`로 지운다. 운영 DB를 되살려야 하는 일은 이 절차가 아니라 CTO 지시를 따른다.

끄는 법: `systemctl disable --now lovetree-db-daily-backup.timer`. 끄면 새 덤프가 멈춘다. 이미 있는 덤프는 자동으로 지우지 않는다.

실패하면 `LOVETREE_DB_BACKUP=FAIL`을 남기고 기존 운영 알림 문(`/opt/padiem/lovetree-api/.env`의 `LOVETREE_OPS_NOTIFY_URL`·`LOVETREE_OPS_NOTIFY_KEY`, `tools/ops-notify.mjs`)으로 한 줄 알린다. 알림 도구는 API 설치(`install.sh`)가 `/opt/padiem/lovetree-api/tools/ops-notify.mjs`에 함께 깐다.

## 내 채널 하루 알림

알림을 켠 회원의 채널만 하루에 한 번 읽는다. 유닛 파일은 설치할 때 복사만 하고, 타이머는 켜지 않는다. 켜는 일은 운영 DB에 표 네 개(`lovetree_channels`, `lovetree_channel_follows`, `lovetree_channel_videos`, `lovetree_channel_alerts`)를 반영한 뒤 CTO가 한다.

스크립트는 `LT_CHANNEL_DAILY=1` 이 아니면 유튜브를 읽지 않고 끝난다. 이 값은 운영 환경 파일에만 둔다. 주소와 열쇠는 출력하지 않는다.

```bash
install -m 0644 deploy/host-com2/lovetree-api/lovetree-channel-daily.service /etc/systemd/system/
install -m 0644 deploy/host-com2/lovetree-api/lovetree-channel-daily.timer /etc/systemd/system/
systemctl daemon-reload
```

켜기(표 반영과 `LT_CHANNEL_DAILY=1` 다음):

```bash
systemctl enable --now lovetree-channel-daily.timer
```

끄기: `systemctl disable --now lovetree-channel-daily.timer`.

## 월 1회 DB 되살리기 시험(#2845)

매월 1일 03:40 KST(매일 04:00 덤프와 겹치지 않게)에 가장 새 일일 덤프를 임시 DB `lovetree_restore_check`에 풀어 `lovetree_workspaces`·`lovetree_shares`·`lovetree_product_roles` 세 표가 있고 행 수가 0이 아닌지 확인한 뒤 임시 DB를 지운다. 운영 DB `lovetree`는 읽지도 쓰지도 않는다.

파일 세 개(저장소 원본 → 운영 설치 위치)
- `db-restore-check.sh` → `/usr/local/sbin/lovetree-db-restore-check` (실행 권한 0755)
- `lovetree-db-restore-check.service` → `/etc/systemd/system/`
- `lovetree-db-restore-check.timer` → `/etc/systemd/system/`

설치(운영 서버에서 한 번, 관리자 권한)

```bash
install -m 0755 deploy/host-com2/lovetree-api/db-restore-check.sh /usr/local/sbin/lovetree-db-restore-check
install -m 0644 deploy/host-com2/lovetree-api/lovetree-db-restore-check.service /etc/systemd/system/
install -m 0644 deploy/host-com2/lovetree-api/lovetree-db-restore-check.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now lovetree-db-restore-check.timer
```

확인

```bash
systemctl list-timers lovetree-db-restore-check.timer --no-pager
systemctl start lovetree-db-restore-check.service   # 지금 한 번 돌려 보기
journalctl -u lovetree-db-restore-check.service -n 20 --no-pager
```

정상이면 로그에 `LOVETREE_DB_RESTORE_CHECK=OK file=lovetree-….dump bytes=… tables=3`가 남는다. 실패하면 `LOVETREE_DB_RESTORE_CHECK=FAIL reason=…`를 남기고 같은 운영 알림 문(`restore_check_failed` — 제목 `[운영] DB 되살리기 시험 실패`)으로 한 줄 알린다.

끄는 법: `systemctl disable --now lovetree-db-restore-check.timer`.
