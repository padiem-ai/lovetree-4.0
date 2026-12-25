# 되돌리기 안내

문제가 생겼을 때 따라 하는 짧은 안내다. 근거는 `deploy/host-com2/lovetree-api/AUTODEPLOY.md` 와 `server/db/rollbacks/` 이며, 거기에 없는 절차와 명령은 "확인 필요"로 적었다. 이 문서의 명령은 적기만 했고 실행하지 않았다. 비밀 값과 접속 문자열은 적지 않는다.

## 1. 화면만 되돌리기

- 화면은 Cloudflare Pages가 `main`을 받아 자동으로 올린다. 병합하면 1~2분 안에 바뀐다.
- 되돌리는 길 하나: 문제가 된 병합 커밋을 `git revert`로 되돌리는 PR을 만들어 `main`에 넣는다. 기록이 남아 이 길을 먼저 쓴다.
- 급할 때: Cloudflare 대시보드의 이 Pages 프로젝트 배포 목록에서 앞의 배포를 골라 되돌린다. 대시보드에 들어갈 수 있는 사람만 할 수 있고, 다음 병합이 들어가면 다시 `main`의 화면이 올라간다. 메뉴 이름은 **확인 필요**로 둔다.
- 서버와 함께 바뀐 PR은 화면과 서버의 되돌리는 차례를 정해야 한다. 새 화면이 새 서버의 값을 쓰면 화면을 먼저 되돌린다.

## 2. 서버를 앞 버전으로 되돌리기

자동 배포부터 멈춘다(AUTODEPLOY.md 설치·운영).

```bash
systemctl disable --now lovetree-api-autodeploy.timer
```

수동으로 되돌리는 두 가지 길이 있다(AUTODEPLOY.md 되돌림).

1. `state.json`의 `installed_sha`를 이전 버전 SHA로 되돌리고 `install.sh --apply`로 설치한다.
2. `/var/lib/lovetree-api-autodeploy/backups/`의 백업 tar를 풀고 `npm ci --omit=dev` 후 서비스를 재기동한다.

참고로 자동 배포는 확인 실패 시 그 실행의 백업 tar로 자동 되돌리고 서비스를 다시 켠다. 같은 SHA로는 다시 시도하지 않는다. 백업은 최근 5개만 남고, 수동 백업(`/opt/padiem/lovetree-api/backups/`)은 삭제하지 않는다.

## 3. 마이그레이션 되돌리기

- 마이그레이션은 자동으로 되돌아가지 않는다. 되돌리기 SQL은 수동으로 실행한다.
- 대응 파일은 주로 `server/db/rollbacks/<마이그레이션 이름>-rollback.sql` 이다. 일부는 `server/db/migrations/` 안에 `.rollback.sql` 로 함께 있다(예: `usage-daily-261210.rollback.sql`).
- 파일 머리말에 적힌 순서를 따른다. 화면·서버 코드를 먼저 이전 버전으로 되돌린 뒤 실행하는 파일이 많고, 쌓인 기록이 함께 사라지는 파괴적인 되돌리기도 있으니 백업을 먼저 확인한다.
- 파일 안의 확인 SELECT 와 변경 SQL 을 순서대로 psql에서 실행한다. 근거 문서에 있는 수동 적용 명령 형식은 다음과 같으며, 실행할 파일을 해당 되돌리기 SQL로 바꿔 쓴다. 실행 권한과 역할은 각 파일 머리말과 함께 **확인 필요**.

```bash
sudo -u postgres psql -d lovetree -v ON_ERROR_STOP=1 -c "SET ROLE lovetree_owner;" -f /tmp/<파일>.sql
```

## 4. 백업으로 DB 되살리기

매일 04:00 KST에 `pg_dump -Fc` 덤프를 `/opt/padiem/lovetree-api/backups/daily/`에 `lovetree-<UTC 시각>.dump` 이름으로 쌓는다(AUTODEPLOY.md 매일 DB 덤프).

먼저 시험 DB에 풀어 확인한다. 운영 DB `lovetree`에는 풀지 않는다(AUTODEPLOY.md).

```bash
F=/opt/padiem/lovetree-api/backups/daily/lovetree-<UTC 시각>.dump
pg_restore --list "$F" > /dev/null
runuser -u postgres -- createdb lovetree_restore_check
runuser -u postgres -- pg_restore --no-owner -d lovetree_restore_check "$F"
runuser -u postgres -- psql -d lovetree_restore_check -c "select count(*) from information_schema.tables where table_schema = 'public';"
runuser -u postgres -- dropdb lovetree_restore_check
```

운영 DB를 실제로 되살리는 절차와 명령은 이 근거에 없다. AUTODEPLOY.md 는 "운영 DB를 되살려야 하는 일은 이 절차가 아니라 CTO 지시를 따른다"고 적고 있다. 운영 DB 되살리기는 **확인 필요**.
