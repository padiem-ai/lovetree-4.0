#!/usr/bin/env bash
# #2845 db-restore-check.sh 시험 — 가짜 pg_restore·createdb·dropdb·psql·runuser 로 돈다(db-daily-backup.test.sh 와 같은 방식).
# 운영 DB·운영 서비스·운영 폴더에는 접속하지 않는다. 지우는 것은 이 시험이 mktemp 로 만든 임시 폴더 안뿐이다.
# CI의 ubuntu 잡(API 자동 배포 판정 시험)에서 불린다.
#
# 시나리오: 성공(가장 새 덤프만, 임시 DB 하나만, 끝나면 지움, 알림 없음) /
#           pg_restore 실패 → 알림 1회 + 임시 DB 정리 / 표 행 수 0 → 알림 1회 + 정리 /
#           덤프 없음 → 알림 1회 / pg_restore --list 실패 → 알림 1회
set -euo pipefail

repo_root=$(cd -- "$(dirname -- "$BASH_SOURCE")/.." && pwd)
script=$repo_root/deploy/host-com2/lovetree-api/db-restore-check.sh
[[ -f "$script" ]] || { echo "DB_RESTORE_TEST=FAIL script_missing" >&2; exit 1; }
bash -n "$script" || { echo "DB_RESTORE_TEST=FAIL bash_n" >&2; exit 1; }
bash -n "$repo_root/deploy/host-com2/lovetree-api/db-daily-backup.sh" || { echo "DB_RESTORE_TEST=FAIL bash_n_backup" >&2; exit 1; }

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
fail() { echo "DB_RESTORE_TEST=FAIL $*" >&2; exit 1; }
pass() { echo "DB_RESTORE_TEST=OK $*"; }
assert_eq() {
  local expected=$1 actual=$2 label=$3
  [[ "$expected" == "$actual" ]] || fail "$label expected=[$expected] actual=[$actual]"
}

node_bin=$(command -v node || true)
[[ -n "$node_bin" ]] || fail "node_missing"

fakebin=$root/fakebin
mkdir -p "$fakebin"
CALL_LOG="$root/calls.log"
FAKE_ALERT_LOG="$root/alerts.log"
: > "$CALL_LOG"
: > "$FAKE_ALERT_LOG"

# 가짜 명령: 부른 인자를 CALL_LOG 에 한 줄씩 남긴다. 동작은 FAKE_* 환경 변수로 바꾼다.
cat > "$fakebin/runuser" <<'FAKE'
#!/usr/bin/env bash
while [[ $# -gt 0 && "$1" != -- ]]; do shift; done
shift
# #2859 후속: runuser 로 넘어간 명령은 postgres 사용자처럼 군다(파일 직접 열기 금지 신호).
export FAKE_AS_POSTGRES=1
exec "$@"
FAKE
cat > "$fakebin/pg_restore" <<'FAKE'
#!/usr/bin/env bash
echo "pg_restore $*" >> "$CALL_LOG"
if [[ " $* " == *" --list "* ]]; then
  # --list 는 root(스크립트)가 직접 파일을 연다 — runuser 안이면 안 된다.
  if [[ "$FAKE_AS_POSTGRES" == 1 ]]; then echo "pg_restore --list must not run as postgres" >&2; exit 12; fi
  if [[ "$FAKE_LIST_FAIL" == 1 ]]; then echo "bad dump" >&2; exit 1; fi
  file=""; for arg in "$@"; do file=$arg; done
  [[ -s "$file" ]]
  exit 0
fi
if [[ "$FAKE_RESTORE_FAIL" == 1 ]]; then echo "fake restore failure" >&2; exit 1; fi
# #2859 후속: 파일은 root 600 이라 postgres 사용자가 열 수 없다 — 복원 모드에서 파일 경로 인자를 받으면 실패한다.
for arg in "$@"; do
  if [[ "$arg" == *.dump || -f "$arg" ]]; then echo "pg_restore: error: could not open input file \"$arg\": Permission denied" >&2; exit 13; fi
done
# -d 다음 이름이 운영 DB(lovetree)면 시험은 실패다.
db=""; prev=""
for arg in "$@"; do [[ "$prev" == "-d" ]] && db=$arg; prev=$arg; done
[[ "$db" == "lovetree_restore_check" ]] || { echo "wrong restore db: $db" >&2; exit 9; }
# 표준입력으로 덤프가 들어와야 한다(빈 입력이면 실패).
stdin_data=$(cat)
[[ -n "$stdin_data" ]] || { echo "pg_restore: error: empty stdin" >&2; exit 14; }
echo PGRESTORE-FAKE
FAKE
cat > "$fakebin/createdb" <<'FAKE'
#!/usr/bin/env bash
echo "createdb $*" >> "$CALL_LOG"
[[ "$1" == "lovetree_restore_check" ]] || { echo "wrong createdb: $*" >&2; exit 9; }
FAKE
cat > "$fakebin/dropdb" <<'FAKE'
#!/usr/bin/env bash
echo "dropdb $*" >> "$CALL_LOG"
FAKE
cat > "$fakebin/psql" <<'FAKE'
#!/usr/bin/env bash
echo "psql $*" >> "$CALL_LOG"
if [[ "$*" == *"public.lovetree_shares"* && "$FAKE_ZERO_TABLE" == "lovetree_shares" ]]; then echo 0; exit 0; fi
echo 5
FAKE
chmod +x "$fakebin/runuser" "$fakebin/pg_restore" "$fakebin/createdb" "$fakebin/dropdb" "$fakebin/psql"

# 알림 도구는 가짜 .mjs 로 바꿔 부른 인자만 남긴다(진짜 .env·키는 건드리지 않는다).
notify_tool=$root/fake-notify.mjs
cat > "$notify_tool" <<'JS'
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.FAKE_ALERT_LOG, JSON.stringify(process.argv.slice(2)) + '\n');
JS
: > "$root/fake.env"

seed() {
  local dir=$1
  mkdir -p "$dir"
  echo "old dump" > "$dir/lovetree-20000101T000001Z.dump"
  echo "newest dump" > "$dir/lovetree-20261201T000000Z.dump"
  : > "$dir/lovetree-manual.dump"
}

run_check() {
  local dir=$1
  shift
  : > "$CALL_LOG"
  : > "$FAKE_ALERT_LOG"
  env PATH="$fakebin:$PATH" LOVETREE_BACKUP_DIR="$dir" \
    CALL_LOG="$CALL_LOG" FAKE_ALERT_LOG="$FAKE_ALERT_LOG" \
    LOVETREE_OPS_NOTIFY_TOOL="$notify_tool" LOVETREE_NODE_BIN="$node_bin" LOVETREE_ENV_FILE="$root/fake.env" \
    "$@" bash "$script" > "$root/last.log" 2>&1
}
alert_count() { wc -l < "$FAKE_ALERT_LOG" | tr -d ' '; }

# 1) 성공: 가장 새 덤프 하나만, 임시 DB 하나에만 풀고, 표 3개를 세고, 임시 DB를 지운다. 알림 없음.
d=$root/s1
seed "$d"
run_check "$d" || fail "s1 check failed: $(cat "$root/last.log")"
grep -q '^LOVETREE_DB_RESTORE_CHECK=OK file=lovetree-20261201T000000Z.dump bytes=' "$root/last.log" || fail "s1 ok line: $(cat "$root/last.log")"
grep -q 'tables=3' "$root/last.log" || fail "s1 tables line: $(cat "$root/last.log")"
assert_eq 0 "$(alert_count)" "s1 alert count"
grep -q '^createdb lovetree_restore_check$' "$CALL_LOG" || fail "s1 createdb: $(cat "$CALL_LOG")"
# #2859 후속: pg_restore 에는 덤프 파일 경로를 넘기지 않는다(postgres 사용자가 root 600 파일을 열 수 없다) — 표준입력으로 넘긴다.
grep -q '^pg_restore --no-owner -d lovetree_restore_check$' "$CALL_LOG" || fail "s1 restore call: $(cat "$CALL_LOG")"
if grep -q '^pg_restore --no-owner .*lovetree-2026.*\.dump' "$CALL_LOG"; then fail "s1 restore passed file path: $(cat "$CALL_LOG")"; fi
grep -q '^dropdb lovetree_restore_check$' "$CALL_LOG" || fail "s1 dropdb call: $(cat "$CALL_LOG")"
assert_eq 3 "$(grep -c '^psql -d lovetree_restore_check -tAc select count(\*) from public.' "$CALL_LOG")" "s1 table count queries"
if grep -Eq -- '(^|[[:space:]])lovetree($|[[:space:]])' "$CALL_LOG"; then fail "s1 touched prod db name: $(cat "$CALL_LOG")"; fi
[[ "$(tail -n 1 "$CALL_LOG")" == "dropdb lovetree_restore_check" ]] || fail "s1 dropdb not last: $(cat "$CALL_LOG")"

# 2) pg_restore 실패: 실패로 끝나고, 알림 1회(restore_check_failed), 임시 DB를 지운다.
d=$root/s2
seed "$d"
rc=0
run_check "$d" FAKE_RESTORE_FAIL=1 || rc=$?
[[ "$rc" -ne 0 ]] || fail "s2 restore failure did not fail the run"
assert_eq 1 "$(alert_count)" "s2 alert count"
[[ "$(cat "$FAKE_ALERT_LOG")" == *'"--kind","restore_check_failed"'* ]] || fail "s2 alert kind: $(cat "$FAKE_ALERT_LOG")"
grep -q '^dropdb --if-exists lovetree_restore_check$' "$CALL_LOG" || fail "s2 cleanup dropdb missing: $(cat "$CALL_LOG")"
grep -q 'LOVETREE_DB_RESTORE_CHECK=FAIL' "$root/last.log" || fail "s2 fail line missing"

# 3) 표 행 수가 0이면 실패 + 알림 1회 + 정리.
d=$root/s3
seed "$d"
rc=0
run_check "$d" FAKE_ZERO_TABLE=lovetree_shares || rc=$?
[[ "$rc" -ne 0 ]] || fail "s3 zero row did not fail the run"
assert_eq 1 "$(alert_count)" "s3 alert count"
[[ "$(cat "$FAKE_ALERT_LOG")" == *'"--kind","restore_check_failed"'* ]] || fail "s3 alert kind: $(cat "$FAKE_ALERT_LOG")"
grep -q 'table=lovetree_shares count=0' "$root/last.log" || fail "s3 zero row line: $(cat "$root/last.log")"
grep -q '^dropdb --if-exists lovetree_restore_check$' "$CALL_LOG" || fail "s3 cleanup dropdb missing: $(cat "$CALL_LOG")"

# 4) 덤프가 없으면 실패 + 알림 1회, 임시 DB는 만들지 않는다.
d=$root/s4
mkdir -p "$d"
rc=0
run_check "$d" || rc=$?
[[ "$rc" -ne 0 ]] || fail "s4 no dump did not fail the run"
assert_eq 1 "$(alert_count)" "s4 alert count"
[[ "$(cat "$FAKE_ALERT_LOG")" == *'"--kind","restore_check_failed"'* ]] || fail "s4 alert kind: $(cat "$FAKE_ALERT_LOG")"
grep -q 'reason=no_dump' "$root/last.log" || fail "s4 reason line: $(cat "$root/last.log")"
if grep -q '^createdb' "$CALL_LOG"; then fail "s4 created db without dump: $(cat "$CALL_LOG")"; fi

# 5) pg_restore --list 가 실패해도 실패 + 알림 1회, 임시 DB는 만들지 않는다.
d=$root/s5
seed "$d"
rc=0
run_check "$d" FAKE_LIST_FAIL=1 || rc=$?
[[ "$rc" -ne 0 ]] || fail "s5 list failure did not fail the run"
assert_eq 1 "$(alert_count)" "s5 alert count"
if grep -q '^createdb' "$CALL_LOG"; then fail "s5 created db after bad dump: $(cat "$CALL_LOG")"; fi

# 6) #2859 후속: 덤프 파일이 root 전용(600)이어도 통과한다 — postgres 쪽(runuser)은 파일 경로를 직접 열지 않는다.
d=$root/s6
seed "$d"
chmod 600 "$d/lovetree-20261201T000000Z.dump"
run_check "$d" || fail "s6 root-only dump failed: $(cat "$root/last.log")"
grep -q '^LOVETREE_DB_RESTORE_CHECK=OK file=lovetree-20261201T000000Z.dump bytes=' "$root/last.log" || fail "s6 ok line: $(cat "$root/last.log")"
assert_eq 0 "$(alert_count)" "s6 alert count"
# runuser 안에서는 파일 경로를 아예 넘기지 않는다(가짜 pg_restore 가 경로 인자를 받으면 Permission denied 로 죽는다).
assert_eq 1 "$(grep -c '^pg_restore --no-owner -d lovetree_restore_check$' "$CALL_LOG")" "s6 restore call"
if grep -q '\.dump' <(grep '^pg_restore --no-owner ' "$CALL_LOG"); then fail "s6 restore opened path as postgres: $(cat "$CALL_LOG")"; fi
# --list 는 root(스크립트)가 파일을 직접 연다 — 가짜 pg_restore 가 runuser 안이면 실패한다.
grep -q '^pg_restore --list ' "$CALL_LOG" || fail "s6 list call missing: $(cat "$CALL_LOG")"
# 파일 권한은 그대로 600 이다(리눅스 CI 에서만 권한 숫자를 확인한다 — git bash 는 chmod 를 흔내지 않는다).
if [[ "$(uname -s)" == Linux ]]; then
  assert_eq 600 "$(stat -c %a "$d/lovetree-20261201T000000Z.dump")" "s6 dump mode"
fi

pass "6개 시나리오 통과(성공, 되살리기 실패, 표 0행, 덤프 없음, 덤프 읽기 실패, root 전용 덤프 — 알림 호출 여부 포함)"
